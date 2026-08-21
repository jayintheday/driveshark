// StatAndVolumes.swift — the `stat` and `volumes` subcommands.
//
// `stat` is THE PRE-DELETION RE-STAT, and it is the reason it exists as its own
// one-shot invocation rather than as a flag on something else:
//
//   "A snapshot can be minutes old by the time the user empties the collector,
//    and a file may have moved, grown or gone. So deletion re-stats immediately
//    beforehand — and it does so through a NEW one-shot process, not through a
//    scanner kept alive since the scan."
//
// Everything it reports is something the deletion guard must check before
// offering to remove a path: that it still exists, that it is still the same
// inode, that it is not immutable or SIP-protected, that it is not a mount
// point, and that a thing the snapshot called a directory is still one.

import Foundation
import DriveSharkCore

func runStat(paths: [String]) -> Int32 {
    guard !paths.isEmpty else {
        NDJSON.error(code: "noPaths", message: "stat needs at least one path")
        Log.error("stat needs at least one path")
        return Int32(ExitCode.EXIT_ERROR)
    }

    // Inspected ONCE per path, and the same value feeds both streams. The
    // earlier version lstat'ed a second time to build the human summary, which
    // is a second point in time — a file deleted between the two loops was
    // reported present on stdout and gone on stderr for one invocation.
    let reports = paths.map(StatReport.inspect)

    NDJSON.emit("stat", [
        ("entries", .array(reports.map { .object($0.jsonFields()) })),
    ])

    for report in reports {
        Log.line(report.humanSummary)
    }

    return Int32(ExitCode.EXIT_OK)
}

/// `volumes` — what is mounted, how big it is, and what it can do.
///
/// The startup volume's entry is the one that matters and the one most likely to
/// be misread: `/` is a sealed read-only snapshot whose own figures are
/// meaningless as disk usage, and the user's bytes are on `/System/Volumes/Data`
/// (§1). Both appear here, with the container numbers attached to each, so the
/// difference is visible rather than something a caller has to know.
func runVolumes(jsonOnly: Bool) -> Int32 {
    var buffer: UnsafeMutablePointer<statfs>?
    let count = getmntinfo(&buffer, MNT_NOWAIT)
    guard count > 0, let mounts = buffer else {
        NDJSON.error(code: "noVolumes", message: "getmntinfo returned nothing")
        Log.error("getmntinfo returned nothing")
        return Int32(ExitCode.EXIT_ERROR)
    }

    let permissions = Permissions.probeFullDiskAccess()
    var values: [JSONValue] = []

    for index in 0..<Int(count) {
        let mount = mounts[index]
        let mountPoint = withUnsafeBytes(of: mount.f_mntonname) { raw in
            String(decoding: raw.prefix { $0 != 0 }.map { UInt8($0) }, as: UTF8.self)
        }
        let device = withUnsafeBytes(of: mount.f_mntfromname) { raw in
            String(decoding: raw.prefix { $0 != 0 }.map { UInt8($0) }, as: UTF8.self)
        }
        let fileSystem = withUnsafeBytes(of: mount.f_fstypename) { raw in
            String(decoding: raw.prefix { $0 != 0 }.map { UInt8($0) }, as: UTF8.self)
        }

        let blockSize = Int64(mount.f_bsize)
        let total = Int64(mount.f_blocks) * blockSize
        let available = Int64(mount.f_bfree) * blockSize
        let capabilities = VolumeCapabilities.query(path: mountPoint)
        let container = Accounting.containerInfo(for: mountPoint)

        var fields: [(String, JSONValue)] = []
        fields.append(("mountPoint", .string(mountPoint)))
        fields.append(("device", .string(device)))
        fields.append(("fileSystem", .string(fileSystem)))
        fields.append(("volumeSize", .int64(total)))
        fields.append(("volumeFree", .int64(available)))
        fields.append(("readOnly", .bool(mount.f_flags & UInt32(MNT_RDONLY) != 0)))
        fields.append(("local", .bool(mount.f_flags & UInt32(MNT_LOCAL) != 0)))
        // Beside readOnly and local, because those three are what the picker
        // filters on and a consumer should not have to hunt for the third.
        // OMITTED, not defaulted, when the volume did not say: `sealed` below
        // carries the tri-state for anyone who needs it.
        if let sealedSnapshot = capabilities.sealedSnapshot {
            fields.append(("sealedSnapshot", .bool(sealedSnapshot)))
        }
        fields.append(("container", .string(container.container)))
        fields.append(("containerUsed", .int64(container.containerUsed)))
        fields.append(("free", .int64(container.free)))
        fields.append(("freePurgeable", .int64(container.freePurgeable)))
        fields.append(("source", .string(container.source)))
        fields.append(("cloneMapping", .string(capabilities.cloneMapping.rawValue)))
        fields.append(("sealed", .string(capabilities.sealed.rawValue)))
        fields.append(("sparseFiles", .string(capabilities.sparseFiles.rawValue)))
        fields.append(("hardlinks", .string(capabilities.hardlinks.rawValue)))
        values.append(.object(fields))
    }

    NDJSON.emit("volumes", [
        ("volumes", .array(values)),
        ("fullDiskAccess", .string(permissions.fullDiskAccess)),
    ])

    if !jsonOnly {
        Log.line("== mounted volumes ==")
        for index in 0..<Int(count) {
            let mount = mounts[index]
            let mountPoint = withUnsafeBytes(of: mount.f_mntonname) { raw in
                String(decoding: raw.prefix { $0 != 0 }.map { UInt8($0) }, as: UTF8.self)
            }
            let fileSystem = withUnsafeBytes(of: mount.f_fstypename) { raw in
                String(decoding: raw.prefix { $0 != 0 }.map { UInt8($0) }, as: UTF8.self)
            }
            let blockSize = Int64(mount.f_bsize)
            let total = Int64(mount.f_blocks) * blockSize
            let readOnly = mount.f_flags & UInt32(MNT_RDONLY) != 0 ? " (read-only)" : ""
            let sealed = VolumeCapabilities.query(path: mountPoint).sealedSnapshot == true
                ? "  [sealed snapshot: not a scan target]" : ""
            Log.line("  \(mountPoint)  \(fileSystem)  \(total) bytes\(readOnly)\(sealed)")
        }
        Log.line("full disk access: \(permissions.fullDiskAccess)")
        Log.line("")
        Log.line("Note: / is a sealed read-only snapshot and its own figures are not disk usage.")
        Log.line("The user's bytes are on /System/Volumes/Data, which is what a scan should target.")
    }

    return Int32(ExitCode.EXIT_OK)
}
