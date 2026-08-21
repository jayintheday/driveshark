// Bench.swift — the `bench` subcommand.
//
// Grown from tools/walkbench.swift, which produced the numbers in
// FILESYSTEM-SEMANTICS.md §5 on the research machine:
//
//   readdir + lstat (cold)   12.51 s   63k entries/s
//   readdir + lstat (warm)   12.62 s   62k entries/s
//   getattrlistbulk           8.30 s   94k entries/s
//
// and with them the conclusion this whole design rests on: getattrlistbulk is
// about 1.5x faster, NOT the order of magnitude often claimed. It is worth
// using, and it is not where the performance comes from — parallelism across
// directories is, and that lands in Phase 2. The reason to keep this subcommand
// in the product binary rather than in a scratch tool is that the 1.5x is a
// claim about THIS machine and THIS code, and a claim about a number should be
// re-runnable by whoever doubts it.
//
// A NOTE ON "COLD", because the label is a lie everywhere else it appears:
// nothing here can evict the buffer cache without root (`purge` needs sudo), so
// the first run is merely the first run. It is labelled `run1` and `run2`, and
// the human summary says why. The research's own "cold" row was measured the
// same way, which is visible in its numbers — 12.51 s against 12.62 s, the
// wrong way round for a cache that was actually cold.

import Foundation
import DriveSharkCore

struct BenchRun {
    let label: String
    let entries: Int
    let directories: Int
    let bytes: Int64
    let seconds: Double

    var entriesPerSecond: Double {
        seconds > 0 ? Double(entries + directories) / seconds : 0
    }
}

func runBench(operands: [String]) -> Int32 {
    var path: String?
    var jsonOnly = false
    var minimumThroughput: Double?

    var index = 0
    while index < operands.count {
        let operand = operands[index]
        switch operand {
        case "--json":
            jsonOnly = true
        case "--min-throughput":
            index += 1
            guard index < operands.count, let value = Double(operands[index]) else {
                Log.error("--min-throughput needs a number, in entries per second")
                return Int32(ExitCode.EXIT_ERROR)
            }
            minimumThroughput = value
        default:
            if operand.hasPrefix("--") {
                Log.error("unknown bench option: \(operand)")
                return Int32(ExitCode.EXIT_ERROR)
            }
            path = operand
        }
        index += 1
    }

    guard let root = path else {
        Log.error("bench needs a path to walk")
        return Int32(ExitCode.EXIT_ERROR)
    }

    var runs: [BenchRun] = []

    do {
        // Two identical readdir+lstat passes. Records are not collected: the
        // per-entry array would dominate both time and memory and would be
        // measuring Swift's allocator, not the filesystem.
        let options = ReferenceWalkOptions(collectRecords: false)
        for label in ["readdir+lstat run1", "readdir+lstat run2"] {
            let start = monotonicSeconds()
            let result = try ReferenceWalker.walk(root: root, options: options)
            let elapsed = monotonicSeconds() - start
            runs.append(BenchRun(
                label: label,
                entries: result.entries,
                directories: 0,
                bytes: result.attributedBytes,
                seconds: elapsed
            ))
        }

        let start = monotonicSeconds()
        let bulk = try walkWithBulk(root: root)
        let elapsed = monotonicSeconds() - start
        runs.append(BenchRun(
            label: "getattrlistbulk",
            entries: bulk.entries,
            directories: 0,
            bytes: bulk.bytes,
            seconds: elapsed
        ))
    } catch {
        NDJSON.error(code: "benchFailed", message: "\(error)")
        Log.error("bench failed: \(error)")
        return Int32(ExitCode.EXIT_ERROR)
    }

    let bulkRun = runs.last!
    var usage = rusage()
    getrusage(RUSAGE_SELF, &usage)

    NDJSON.emit(Wire.MSG_BENCH, [
        ("root", .string(root)),
        ("runs", .array(runs.map { run in
            .object([
                ("label", .string(run.label)),
                ("entries", .int(run.entries)),
                ("bytes", .int64(run.bytes)),
                ("seconds", .double(run.seconds)),
                ("entriesPerSecond", .double(run.entriesPerSecond)),
            ])
        })),
        ("peakRssBytes", .int64(Int64(usage.ru_maxrss))),
        ("minThroughput", minimumThroughput.map { JSONValue.double($0) } ?? .null),
    ])

    if !jsonOnly {
        Log.line("root: \(root)")
        for run in runs {
            let label = run.label.padding(toLength: 22, withPad: " ", startingAt: 0)
            let seconds = String(format: "%7.3f", run.seconds)
            let rate = String(format: "%8.0f", run.entriesPerSecond)
            let gigabytes = String(format: "%.2f", Double(run.bytes) / 1e9)
            Log.line("\(label) \(seconds)s  \(run.entries) entries  \(rate) entries/s  \(gigabytes) GB")
        }
        Log.line("")
        Log.line("run1 is not a cold cache: evicting it needs root. Both readdir runs are warm.")
        Log.line("The bulk walk skips firmlinks but does not apply the st_dev backstop, so entry")
        Log.line("counts are only comparable on a root that does not cross a mount.")
        if runs.count == 3, runs[1].entriesPerSecond > 0 {
            let ratio = bulkRun.entriesPerSecond / runs[1].entriesPerSecond
            Log.line(String(format: "getattrlistbulk is %.2fx the warm readdir+lstat rate.", ratio))
        }
    }

    if let minimum = minimumThroughput, bulkRun.entriesPerSecond < minimum {
        Log.error(String(
            format: "getattrlistbulk managed %.0f entries/s, below the required %.0f.",
            bulkRun.entriesPerSecond, minimum
        ))
        return Int32(ExitCode.EXIT_ERROR)
    }

    return Int32(ExitCode.EXIT_OK)
}

/// The getattrlistbulk side of the comparison.
///
/// Deliberately thin: one directory handle at a time, one enumerator, an
/// explicit stack. It measures enumeration and nothing else, which is the only
/// way its number can be compared with the readdir side's.
private func walkWithBulk(root: String) throws -> (entries: Int, bytes: Int64) {
    var entries = 0
    var bytes: Int64 = 0
    var stack = [root]
    let enumerator = BulkEnumerator()

    while let directory = stack.popLast() {
        let handle: DirectoryHandle
        do {
            handle = try DirectoryHandle(path: directory)
        } catch {
            // EPERM and ENOENT are both ordinary during a walk. The oracle
            // counts them; the benchmark only needs to not stop.
            continue
        }
        defer { handle.closeHandle() }

        do {
            try enumerator.forEachEntry(fileDescriptor: handle.fileDescriptor) { record in
                entries += 1
                if record.present.allocatedSize {
                    bytes += record.allocatedSize
                }
                // §1: a firmlink reaches the same bytes by a second name, so
                // descending through one counts the Data volume twice.
                if record.isDirectory && !record.isFirmlink && !record.nameBytes.isEmpty {
                    stack.append(directory + "/" + record.name)
                }
            }
        } catch {
            // A directory that cannot be enumerated is skipped, exactly as in
            // the oracle. A parse error, on the other hand, is worth saying out
            // loud: it means BulkRecord.swift met something it did not expect.
            if let parseError = error as? BulkParseError {
                Log.warn("bulk parse failed under \(directory): \(parseError)")
            }
            continue
        }
    }

    return (entries, bytes)
}

func monotonicSeconds() -> Double {
    var now = timespec()
    clock_gettime(CLOCK_MONOTONIC, &now)
    return Double(now.tv_sec) + Double(now.tv_nsec) / 1e9
}
