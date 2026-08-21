// Scan.swift — the `scan` subcommand: the product path.
//
// The full lifecycle the contract specifies, in order:
//
//   hello -> volume -> (progress, top)* -> warn* -> done | cancelled | error
//
// One shot: spawned, walks, writes the snapshot, exits. No daemon, no socket,
// nothing to keep warm between scans.

import Foundation
import DriveSharkCore

struct ScanArguments {
    var root: String?
    var outputPath: String?
    var compact = false
    var jsonOnly = false
    var cancelAfterMs: Int?
    var threadCount: Int?
}

/// Files at or below this fold into per-directory aggregates in compact mode.
/// 64 KiB is the brief's threshold: small enough that the files it hides are the
/// ones nobody points at on a chart, large enough to collapse the caches and
/// module trees that make an arena enormous.
let compactThresholdBytes: Int64 = 65536

func runScan(operands: [String]) -> Int32 {
    var arguments = ScanArguments()
    var index = 0
    while index < operands.count {
        let operand = operands[index]
        switch operand {
        case "--root":
            index += 1
            guard index < operands.count else {
                Log.error("--root needs a path")
                return Int32(ExitCode.EXIT_ERROR)
            }
            arguments.root = operands[index]
        case "--out":
            index += 1
            guard index < operands.count else {
                Log.error("--out needs a path")
                return Int32(ExitCode.EXIT_ERROR)
            }
            arguments.outputPath = operands[index]
        case "--compact":
            arguments.compact = true
        case "--json":
            arguments.jsonOnly = true
        case "--cancel-after":
            index += 1
            guard index < operands.count, let value = Int(operands[index]) else {
                Log.error("--cancel-after needs a whole number of milliseconds")
                return Int32(ExitCode.EXIT_ERROR)
            }
            arguments.cancelAfterMs = value
        case "--threads":
            index += 1
            guard index < operands.count, let value = Int(operands[index]), value > 0 else {
                Log.error("--threads needs a positive whole number")
                return Int32(ExitCode.EXIT_ERROR)
            }
            arguments.threadCount = value
        default:
            if operand.hasPrefix("--") {
                Log.error("unknown scan option: \(operand)")
                return Int32(ExitCode.EXIT_ERROR)
            }
            arguments.root = operand
        }
        index += 1
    }

    guard let root = arguments.root else {
        NDJSON.error(code: "noRoot", message: "scan needs a path to walk")
        Log.error("scan needs a path: driveshark-scan scan <path>, or scan --root <subtree>")
        return Int32(ExitCode.EXIT_ERROR)
    }

    Cancellation.installHandlers()

    // The container-level truth the whole reconciliation rests on, emitted
    // before the walk so a scan that is cancelled halfway still told the app
    // what disk it was looking at.
    let container = Accounting.containerInfo(for: root)
    NDJSON.volume(
        root: container.root,
        container: container.container,
        containerUsed: container.containerUsed,
        free: container.free,
        freePurgeable: container.freePurgeable,
        source: container.source
    )
    if !container.usedFromDiskutil {
        // Not a warning about a failure — a warning about a NUMBER. statfs
        // under-reports, and the residual it produces would otherwise look like
        // a double-count bug in the walker.
        NDJSON.warn(
            code: "containerSourceFallback",
            count: 1,
            sample: "diskutil was unavailable; container numbers come from statfs and under-report"
        )
        Log.warn("container numbers came from statfs, not diskutil: the hidden-space residual will be off")
    }

    // --cancel-after exists so the gate can measure cancellation latency
    // without racing a shell against the process.
    // A box rather than a captured var: the timer thread writes it and the main
    // thread reads it, which is a data race Swift 6 is right to refuse.
    let cancelClock = CancelClock()
    if let milliseconds = arguments.cancelAfterMs {
        let thread = Thread {
            Thread.sleep(forTimeInterval: Double(milliseconds) / 1000.0)
            cancelClock.markRequested()
            CancellationToken.shared.request()
        }
        thread.start()
    }

    var walkOptions = FSWalkOptions(threadCount: arguments.threadCount)
    if arguments.compact { walkOptions.compactBelowBytes = compactThresholdBytes }

    let startedAtMs = currentEpochMilliseconds()
    let walkStart = monotonicSeconds()

    var progressTicks = 0
    let walkResult: FSWalkResult
    do {
        walkResult = try FSWalker(options: walkOptions).walk(root: root) { counters, topNames, topBytes in
            let elapsed = Int64((monotonicSeconds() - walkStart) * 1000)
            NDJSON.progress(
                entries: counters.entries,
                dirs: counters.directories,
                bytes: counters.attributedBytes,
                denied: counters.denied,
                elapsedMs: elapsed
            )
            // `top` is a preview of the outcome, not a data source, so it does
            // not need the full 10 Hz. Every fifth tick is twice a second,
            // which is faster than a person can read a changing number.
            progressTicks += 1
            if progressTicks % 5 == 0, !topNames.isEmpty {
                let tops = zip(topNames, topBytes)
                    .map { (name: $0.0, bytes: $0.1) }
                    .sorted { $0.bytes > $1.bytes }
                    .prefix(12)
                NDJSON.top(Array(tops))
            }
        }
    } catch {
        NDJSON.error(code: "walkFailed", message: "\(error)")
        Log.error("\(error)")
        return Int32(ExitCode.EXIT_ERROR)
    }
    let walkMs = Int64((monotonicSeconds() - walkStart) * 1000)

    for (code, warning) in walkResult.warnings.sorted(by: { $0.key < $1.key }) {
        NDJSON.warn(code: code, count: warning.count, sample: warning.sample)
    }

    if walkResult.cancelled {
        // The last line after a SIGTERM, then exit 130. Nothing is written, so
        // there is no partial snapshot for a later run to mistake for a whole
        // one.
        NDJSON.cancelled(entries: walkResult.counters.entries, elapsedMs: walkMs)
        if let requestedAt = cancelClock.requestedAt {
            let latencyMs = (monotonicSeconds() - requestedAt) * 1000
            Log.line(String(format: "cancel latency: %.1f ms", latencyMs))
        }
        Log.line("cancelled after \(walkResult.counters.entries) entries; no snapshot was written")
        return Int32(ExitCode.EXIT_CANCELLED)
    }

    // --- serialise ---------------------------------------------------------
    let serializeStart = monotonicSeconds()

    let scanIdLow = UInt64.random(in: 0...UInt64.max)
    let scanIdHigh = UInt64.random(in: 0...UInt64.max)
    let outputPath: String
    do {
        outputPath = try arguments.outputPath ?? defaultSnapshotPath(scanIdLow: scanIdLow, scanIdHigh: scanIdHigh)
    } catch {
        NDJSON.error(code: "snapshotPath", message: "\(error)")
        Log.error("\(error)")
        return Int32(ExitCode.EXIT_ERROR)
    }

    // The free-space check. A scan that runs the disk out of space while
    // measuring it would be a poor joke, so the estimate is made before a byte
    // is written and compact mode is the documented escape hatch.
    let estimated = SnapshotWriter.estimatedBytes(arena: walkResult.arena)
    let availableForOutput = Accounting.availableCapacity(
        at: (outputPath as NSString).deletingLastPathComponent, importantUsage: false
    ) ?? Int64.max
    if Int64(estimated) > availableForOutput - (64 << 20) && !arguments.compact {
        NDJSON.warn(
            code: "lowDiskSpace",
            count: 1,
            sample: "the snapshot needs about \(estimated) bytes and \(availableForOutput) are free; re-run with --compact"
        )
        Log.warn("only \(availableForOutput) bytes free for a snapshot of about \(estimated); consider --compact")
    }

    // Hidden space is a volume-scan concept (orchestrator ruling, Phase 3).
    // For a folder target this is `.notApplicable` and reports 0 rather than
    // the ~905 GB of "residual" that a 425 KB fixture scan used to claim.
    let hidden = Accounting.hiddenSpace(
        containerUsed: container.containerUsed,
        attributed: walkResult.counters.attributedBytes,
        targetIsVolumeRoot: container.targetIsVolumeRoot
    )
    if !hidden.isApplicable {
        // Recorded on the wire through a frozen message type rather than by
        // adding a manifest key, so the schema stays as frozen as it says it
        // is. The app needs to know the difference between "nothing is hidden"
        // and "the question was not asked".
        NDJSON.warn(
            code: "reconciliationNotApplicable",
            count: 1,
            sample: "\(root) is not a volume root; hidden space and the reconciliation invariant do not apply to a folder scan"
        )
    }

    let manifest = SnapshotManifest(
        volume: SnapshotManifest.Volume(
            root: container.root,
            container: container.container,
            containerUsed: container.containerUsed,
            free: container.free,
            freePurgeable: container.freePurgeable,
            source: container.source,
            // The same fact hiddenBytes turns on, written down instead of left
            // for a consumer to re-derive from the root path.
            scanKind: container.targetIsVolumeRoot ? Wire.SCAN_KIND_VOLUME : Wire.SCAN_KIND_FOLDER
        ),
        nodeCount: 0,
        attributedBytes: walkResult.counters.attributedBytes,
        hiddenBytes: hidden.bytes,
        walkMs: walkMs,
        // Filled in below, once the sort and remap are done: serializeMs is
        // measured up to the manifest's own encoding, which excludes only the
        // 128-byte header rewrite that follows it.
        serializeMs: 0,
        peakRssBytes: peakResidentBytes(),
        scannerVersion: Build.SCANNER_VERSION,
        cloneMapping: VolumeCapabilities.query(path: root).cloneMapping == .yes,
        fullDiskAccess: Permissions.probeFullDiskAccess().fullDiskAccess
    )

    let order = SnapshotWriter.remapToBFS(walkResult.arena)

    let written: SnapshotWriteResult
    do {
        written = try SnapshotWriter.write(
            arena: walkResult.arena,
            to: outputPath,
            manifest: manifest,
            flags: arguments.compact ? UInt32(HeaderFlag.HEADER_FLAG_COMPACT) : 0,
            scanIdLow: scanIdLow,
            scanIdHigh: scanIdHigh,
            startedAtMs: startedAtMs,
            finishedAtMs: currentEpochMilliseconds(),
            order: order,
            serializeStartedAt: serializeStart
        )
    } catch {
        NDJSON.error(code: "writeFailed", message: "\(error)")
        Log.error("could not write the snapshot: \(error)")
        return Int32(ExitCode.EXIT_ERROR)
    }
    let serializeMs = Int64((monotonicSeconds() - serializeStart) * 1000)

    NDJSON.done(
        snapshot: written.path,
        nodeCount: written.nodeCount,
        attributedBytes: walkResult.counters.attributedBytes,
        hiddenBytes: hidden.bytes,
        peakRssBytes: peakResidentBytes(),
        walkMs: walkMs,
        serializeMs: serializeMs
    )

    if !arguments.jsonOnly {
        Log.line("scanned \(container.root)")
        Log.line("  nodes        \(written.nodeCount)")
        Log.line("  attributed   \(walkResult.counters.attributedBytes) bytes")
        Log.line("  container    \(container.containerUsed) bytes in use (\(container.source))")
        if hidden.isApplicable {
            Log.line("  hidden       \(hidden.bytes) bytes")
        } else {
            Log.line("  hidden       n/a (folder scan; hidden space is a volume-scan concept)")
        }
        Log.line("  denied       \(walkResult.counters.denied) directories")
        Log.line("  deduped      \(walkResult.counters.hardlinksDeduped) hardlinks, \(walkResult.counters.hardlinkDedupedBytes) bytes not counted twice")
        Log.line("  walk         \(walkMs) ms")
        Log.line("  serialize    \(serializeMs) ms")
        Log.line("  peak RSS     \(peakResidentBytes()) bytes")
        Log.line("  snapshot     \(written.path) (\(written.bytesWritten) bytes)")
    }

    // A NEGATIVE residual is a double-count bug and is surfaced loudly rather
    // than clamped to zero (§6). The incumbent clamps, which explains its zero
    // and explains nothing about its 17 GB over-count.
    if hidden.isApplicable, hidden.bytes < 0 {
        NDJSON.error(
            code: "reconciliationDrift",
            message: "hidden space is negative (\(hidden.bytes)): the walk attributed more bytes than the container holds, which is a double-count"
        )
        Log.error("""
            RECONCILIATION DRIFT: hidden = containerUsed - attributed = \(hidden.bytes), which is negative.
            The walk attributed more bytes than the container reports in use. That is a
            double-count, not a rounding error. Firmlink and hardlink double-counting are
            the leading candidates (FILESYSTEM-SEMANTICS.md section 1).
            """)
        return Int32(ExitCode.EXIT_RECONCILIATION_DRIFT)
    }

    return Int32(ExitCode.EXIT_OK)
}

/// When cancellation was asked for, so the gate can measure how long the walk
/// took to notice. Written by the timer thread, read by the main one.
final class CancelClock: @unchecked Sendable {
    private let lock = NSLock()
    private var value: Double?

    func markRequested() {
        lock.lock(); defer { lock.unlock() }
        if value == nil { value = monotonicSeconds() }
    }

    var requestedAt: Double? {
        lock.lock(); defer { lock.unlock() }
        return value
    }
}

/// `~/Library/Caches/co.driveshark.app/snapshots/<scanId>.dsks`.
///
/// A snapshot is a cache, not a document: the user never names one, never opens
/// one from Finder, and losing the lot costs a rescan and nothing else.
func defaultSnapshotPath(scanIdLow: UInt64, scanIdHigh: UInt64) throws -> String {
    let directory = Permissions.homeDirectory() + "/Library/Caches/co.driveshark.app/snapshots"
    try FileManager.default.createDirectory(
        atPath: directory, withIntermediateDirectories: true, attributes: nil
    )
    let identifier = String(format: "%016llx%016llx", scanIdHigh, scanIdLow)
    return directory + "/" + identifier + ".dsks"
}
