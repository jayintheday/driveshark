// Accounting.swift — container truth, free space, and the hidden-space residual.
//
// The filesystem-semantics research, §1: your startup "disk" is not one volume.
// A measured container held System 12.0 GB, Preboot 11.0, Recovery 3.0, Data
// 950.0 and VM 4.0 — 980.0 GB in use — while `df /` reported about 12 GB,
// "meaningless as a disk-usage figure". `/` is a sealed read-only snapshot, and
// on this machine `diskutil info -plist /` reports FreeSpace = 0 and
// VolumeSize = 0 for exactly that reason [verified: run].
//
// So the honest headline number is CONTAINER-LEVEL, and it comes from
// `diskutil info -plist` (docs/scanner-contract.md). The statfs fallback exists
// because diskutil can be unavailable, and it UNDER-REPORTS — which is why the
// contract makes `source` a first-class field:
//
//   "An under-reported containerUsed flows straight into
//    containerUsed - sum(attributed) - hidden, so a silent fallback would poison
//    the hidden-space arithmetic and present as a negative residual with no
//    cause attached. Recording the source makes the cause available at the point
//    the number looks wrong."

import Foundation

public struct ContainerInfo {
    /// The mount root that was scanned. The ONLY spelling of it — the snapshot's
    /// root node carries an empty name and this is where its path lives.
    public var root: String
    /// The APFS container reference, e.g. "disk3", or the device for statfs.
    public var container: String
    /// Capacity in use BY VOLUMES, not any single volume's used figure.
    public var containerUsed: Int64
    /// Raw available capacity.
    public var free: Int64
    /// Available including what macOS would evict under pressure. Approximate,
    /// and the UI marks it so — the research notes a 7.5 GB gap with no
    /// snapshots present (§4).
    public var freePurgeable: Int64
    /// "diskutil" or "statfs". Exactly these two strings; the engine's reader
    /// refuses anything else.
    public var source: String

    /// True when the path that was scanned IS the mount root of the volume
    /// these container numbers describe.
    ///
    /// This is the fact hidden space depends on. `containerUsed` always
    /// describes a whole container; `attributed` describes whatever was walked.
    /// Subtracting one from the other is only meaningful when the walk covered
    /// the volume — otherwise the "residual" is just everything that was not
    /// asked for.
    public var targetIsVolumeRoot: Bool

    public var usedFromDiskutil: Bool { source == Wire.VOLUME_SOURCE_DISKUTIL }
}

/// Hidden space, which is a VOLUME-SCAN CONCEPT.
///
/// Orchestrator ruling, Phase 3. Scanning a 425 KB folder used to report about
/// 905 GB of hidden space, because `containerUsed - attributed` was computed
/// whatever the target was. That number is not merely large, it is MEANINGLESS:
/// a folder's residual against its container is the rest of the disk, which the
/// scan never claimed to have looked at.
///
/// Modelled as a sum type rather than an Int64 so that "not applicable" cannot
/// be confused with "zero bytes hidden" by anything downstream, while `.bytes`
/// still hands the wire the 0 the ruling requires.
public enum HiddenSpace: Equatable {
    /// The walk covered a volume root: the residual is real and is reported.
    case volume(Int64)
    /// The walk covered a folder. The reconciliation invariant does not apply.
    case notApplicable

    /// What goes on the wire and into the manifest. Zero for a folder scan.
    public var bytes: Int64 {
        switch self {
        case .volume(let value): return value
        case .notApplicable: return 0
        }
    }

    /// Whether `containerUsed - attributed - hidden == 0` means anything for
    /// this scan, and therefore whether a negative residual is a bug worth
    /// exiting 3 over.
    public var isApplicable: Bool {
        if case .notApplicable = self { return false }
        return true
    }
}

public enum Accounting {

    /// Container numbers for the volume `path` lives on.
    ///
    /// Tries diskutil, falls back to statfs, and says which it used.
    public static func containerInfo(for path: String) -> ContainerInfo {
        let free = availableCapacity(at: path, importantUsage: false)
        let purgeable = availableCapacity(at: path, importantUsage: true)

        // diskutil answers about a VOLUME, not about an arbitrary path: handed
        // `/Applications/Foo` or a directory under /private/tmp it fails, and
        // the failure is silent because the fallback is right there. That would
        // mean every subtree scan quietly used the under-reporting source while
        // reporting `source: statfs` to a UI nobody was reading. So the path is
        // resolved to its mount point first, which is a question statfs always
        // answers.
        let mountPoint = mountPointContaining(path) ?? path
        let isVolumeRoot = canonicalPath(path) == canonicalPath(mountPoint)

        if let plist = diskutilInfo(for: mountPoint),
           let size = plist["APFSContainerSize"] as? NSNumber,
           let containerFree = plist["APFSContainerFree"] as? NSNumber {
            let reference = (plist["APFSContainerReference"] as? String)
                ?? (plist["DeviceIdentifier"] as? String)
                ?? "unknown"
            // Capacity in use by volumes = the container's size less what is not
            // allocated to any volume. This is the 980.0 GB figure the research
            // cross-checked against, not the 12 GB `df /` reports.
            let used = size.int64Value - containerFree.int64Value
            return ContainerInfo(
                root: path,
                container: reference,
                containerUsed: used,
                free: free ?? containerFree.int64Value,
                freePurgeable: purgeable ?? containerFree.int64Value,
                source: Wire.VOLUME_SOURCE_DISKUTIL,
                targetIsVolumeRoot: isVolumeRoot
            )
        }

        // The dangerous path. It under-reports because a single volume's statfs
        // knows nothing about its siblings in the container, and the caller is
        // told so through `source`.
        var stats = statfs()
        guard statfs(path, &stats) == 0 else {
            return ContainerInfo(
                root: path, container: "unknown", containerUsed: 0,
                free: free ?? 0, freePurgeable: purgeable ?? 0,
                source: Wire.VOLUME_SOURCE_STATFS,
                targetIsVolumeRoot: isVolumeRoot
            )
        }
        let blockSize = Int64(stats.f_bsize)
        let total = Int64(stats.f_blocks) * blockSize
        let available = Int64(stats.f_bfree) * blockSize
        let device = withUnsafeBytes(of: stats.f_mntfromname) { raw in
            String(decoding: raw.prefix { $0 != 0 }.map { UInt8($0) }, as: UTF8.self)
        }
        return ContainerInfo(
            root: path,
            container: device,
            containerUsed: total - available,
            free: free ?? available,
            freePurgeable: purgeable ?? available,
            source: Wire.VOLUME_SOURCE_STATFS,
            targetIsVolumeRoot: isVolumeRoot
        )
    }

    /// The mount point of the volume `path` lives on, from `statfs`.
    public static func mountPointContaining(_ path: String) -> String? {
        var stats = statfs()
        guard statfs(path, &stats) == 0 else { return nil }
        return withUnsafeBytes(of: stats.f_mntonname) { raw in
            String(decoding: raw.prefix { $0 != 0 }.map { UInt8($0) }, as: UTF8.self)
        }
    }

    /// realpath, so `/System/Volumes/Data/` and `/System/Volumes/Data` and any
    /// symlinked spelling all compare equal.
    ///
    /// Note that Python's `os.path.ismount` and anything else that compares a
    /// path's st_dev with its parent's gets this WRONG on a firmlink-merged
    /// APFS volume: it reports /System/Volumes/Data as not a mount point.
    /// statfs answers directly and is right.
    public static func canonicalPath(_ path: String) -> String {
        var buffer = [CChar](repeating: 0, count: Int(PATH_MAX) + 1)
        guard realpath(path, &buffer) != nil else { return path }
        return String(decoding: buffer.prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }, as: UTF8.self)
    }

    /// Whether `path` is the mount root of its own volume.
    public static func isVolumeRoot(_ path: String) -> Bool {
        guard let mountPoint = mountPointContaining(path) else { return false }
        return canonicalPath(path) == canonicalPath(mountPoint)
    }

    /// `volumeAvailableCapacityForImportantUsageKey` is purgeable-aware;
    /// `volumeAvailableCapacityKey` is raw. Report both, and mark the purgeable
    /// one approximate (§4).
    public static func availableCapacity(at path: String, importantUsage: Bool) -> Int64? {
        let url = URL(fileURLWithPath: path)
        let key: URLResourceKey = importantUsage
            ? .volumeAvailableCapacityForImportantUsageKey
            : .volumeAvailableCapacityKey
        guard let values = try? url.resourceValues(forKeys: [key]) else { return nil }
        if importantUsage {
            return values.volumeAvailableCapacityForImportantUsage
        }
        return values.volumeAvailableCapacity.map(Int64.init)
    }

    /// `diskutil info -plist <path>`, parsed with PropertyListSerialization.
    ///
    /// Spawning a tool is not elegant and it is what the contract specifies:
    /// diskutil is the container truth, and there is no public API that reports
    /// APFS container capacity directly.
    static func diskutilInfo(for path: String) -> [String: Any]? {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/sbin/diskutil")
        process.arguments = ["info", "-plist", path]
        let output = Pipe()
        process.standardOutput = output
        // diskutil's chatter must not reach either of our streams: stdout is
        // strict NDJSON and stderr is ours to write.
        process.standardError = FileHandle.nullDevice

        do {
            try process.run()
        } catch {
            return nil
        }
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0, !data.isEmpty else { return nil }

        return (try? PropertyListSerialization.propertyList(
            from: data, options: [], format: nil
        )) as? [String: Any]
    }

    /// `hidden = containerUsed - attributed` for a VOLUME scan, and
    /// `.notApplicable` for a folder scan.
    ///
    /// NEVER CLAMPED on the volume path. A negative residual is a double-count
    /// bug and is surfaced loudly rather than clamped to zero (§6). The
    /// incumbent shows what clamping buys: its top-level rows sum to roughly
    /// 17 GB more than its own stated total while `hidden space` reads 0 — the
    /// zero is explained by the clamp, and the over-count is explained by
    /// nothing.
    ///
    /// The signed type matters for the same reason the node record's `size` is
    /// signed: a residual that goes negative must be visible as a negative
    /// number rather than wrapping to an enormous positive one.
    ///
    /// There is deliberately no overload that omits `targetIsVolumeRoot`. The
    /// bug this replaces was a two-argument call that could not have known, and
    /// nothing at the call site looked wrong.
    public static func hiddenSpace(
        containerUsed: Int64,
        attributed: Int64,
        targetIsVolumeRoot: Bool
    ) -> HiddenSpace {
        guard targetIsVolumeRoot else { return .notApplicable }
        return .volume(containerUsed - attributed)
    }
}

/// Peak resident set size, from getrusage. The contract has the scanner
/// self-measure its own exit criteria, so the performance targets are observable
/// from the wire on every real scan rather than only under a benchmark harness.
public func peakResidentBytes() -> Int64 {
    var usage = rusage()
    guard getrusage(RUSAGE_SELF, &usage) == 0 else { return 0 }
    // ru_maxrss is BYTES on Darwin, unlike Linux where it is kilobytes. Getting
    // this wrong reports a 400 MB scan as 400 GB or as 400 KB, and both look
    // like a bug somewhere else.
    return Int64(usage.ru_maxrss)
}

/// Milliseconds since the Unix epoch. Signed, because the format's timestamps
/// are, and a signed millisecond count needs no policy for clocks set before
/// 1970.
public func currentEpochMilliseconds() -> Int64 {
    var time = timeval()
    gettimeofday(&time, nil)
    return Int64(time.tv_sec) * 1000 + Int64(time.tv_usec) / 1000
}
