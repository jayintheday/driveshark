// StatReport.swift — the pre-deletion re-stat, as a value.
//
// docs/scanner-contract.md: "A snapshot can be minutes old by the time the user
// empties the collector, and a file may have moved, grown or gone. So deletion
// re-stats immediately beforehand — and it does so through a NEW one-shot
// process."
//
// In DriveSharkCore rather than in the subcommand because this is the highest
// stakes code in the product: everything it reports is something the deletion
// guard checks before offering to remove a path. AGENTS.md is explicit that the
// write path is the most dangerous surface and the one a green suite is least
// able to vouch for — so it lives where a test can reach it.
//
// It also inspects each path EXACTLY ONCE. The subcommand used to lstat every
// path a second time to build its human summary, which is a second point in
// time: a file deleted between the two loops would be reported as present on
// stdout and gone on stderr, for the same invocation.

import Foundation

public struct StatReport {
    public let path: String
    public let exists: Bool
    /// errno from the failed lstat; 0 when the path exists.
    public let errorCode: Int32

    public let device: Int32
    public let inode: UInt64
    /// Allocated, never apparent — the same number the chart drew.
    public let allocatedBytes: Int64
    public let apparentBytes: Int64
    public let linkCount: UInt64
    public let isDirectory: Bool
    public let isSymlink: Bool
    public let isMountPoint: Bool
    public let fileFlags: UInt32
    public let immutable: Bool
    public let restricted: Bool
    public let dataless: Bool
    /// Advisory only, and deliberately does not consider `dataless`.
    public let deletable: Bool

    /// THE INODE AS A DECIMAL STRING, and the field a caller deciding what to
    /// delete should actually compare.
    ///
    /// `inode` crosses the wire as a JSON number, and JSON numbers are IEEE
    /// doubles on the far side: past 2^53 two distinct inodes can parse to the
    /// same value. That is not theoretical here — an ordinary file on this
    /// machine reports 1152921500312571449, which is over 128 times 2^53, and
    /// JavaScript rounds it on the way in. Two files comparing equal inside the
    /// function that decides what to remove is the worst failure this product
    /// has available to it.
    ///
    /// `inode` is kept for compatibility, per the ruling. A decimal string
    /// closes the hazard outright, and a consumer that wants arithmetic can
    /// reach for BigInt.
    public var inodeString: String { String(inode) }

    /// Inspect a path. Never throws: a path that has gone is a normal answer to
    /// this question, and the caller needs to be told rather than rescued.
    public static func inspect(_ path: String) -> StatReport {
        var status = stat()
        // lstat, NEVER stat: a symlink is reported as itself. Following one
        // while deciding what to delete is how a utility removes the wrong
        // thing (§7).
        guard lstat(path, &status) == 0 else {
            return StatReport(
                path: path, exists: false, errorCode: errno,
                device: 0, inode: 0, allocatedBytes: 0, apparentBytes: 0,
                linkCount: 0, isDirectory: false, isSymlink: false,
                isMountPoint: false, fileFlags: 0, immutable: false,
                restricted: false, dataless: false, deletable: false
            )
        }

        let mode = status.st_mode & S_IFMT
        let flags = status.st_flags

        // A mount point begins where st_dev changes from the parent's.
        var parentStatus = stat()
        let parentPath = (path as NSString).deletingLastPathComponent
        let isMountPoint = lstat(parentPath.isEmpty ? "/" : parentPath, &parentStatus) == 0
            && parentStatus.st_dev != status.st_dev

        let immutable = flags & (UInt32(SF_IMMUTABLE) | UInt32(UF_IMMUTABLE)) != 0
        let restricted = flags & UInt32(SF_RESTRICTED) != 0
        let dataless = flags & UInt32(SF_DATALESS) != 0

        // Refuse and say why: SIP paths, immutable flags, mount points, volume
        // roots. A refusal the user can see beats one that silently does
        // nothing.
        let deletable = !immutable && !restricted && !isMountPoint && path != "/"

        return StatReport(
            path: path, exists: true, errorCode: 0,
            device: status.st_dev,
            inode: status.st_ino,
            allocatedBytes: Int64(status.st_blocks) * 512,
            apparentBytes: Int64(status.st_size),
            linkCount: UInt64(status.st_nlink),
            isDirectory: mode == S_IFDIR,
            isSymlink: mode == S_IFLNK,
            isMountPoint: isMountPoint,
            fileFlags: flags,
            immutable: immutable,
            restricted: restricted,
            dataless: dataless,
            deletable: deletable
        )
    }

    /// The wire shape. Consumers join results by `path`, never by index.
    public func jsonFields() -> [(String, JSONValue)] {
        guard exists else {
            return [
                ("path", .string(path)),
                ("exists", .bool(false)),
                ("errno", .int(Int(errorCode))),
                ("error", .string(String(cString: strerror(errorCode)))),
            ]
        }
        return [
            ("path", .string(path)),
            ("exists", .bool(true)),
            ("device", .int(Int(device))),
            ("inode", .uint64(inode)),
            ("inodeStr", .string(inodeString)),
            ("allocated", .int64(allocatedBytes)),
            ("apparent", .int64(apparentBytes)),
            ("linkCount", .int(Int(linkCount))),
            ("isDirectory", .bool(isDirectory)),
            ("isSymlink", .bool(isSymlink)),
            ("isMountPoint", .bool(isMountPoint)),
            ("flags", .int(Int(fileFlags))),
            ("immutable", .bool(immutable)),
            ("restricted", .bool(restricted)),
            ("dataless", .bool(dataless)),
            ("deletable", .bool(deletable)),
        ]
    }

    /// The line a person reads on stderr.
    public var humanSummary: String {
        guard exists else {
            return "  \(path): gone (\(String(cString: strerror(errorCode))))"
        }
        let refusal = deletable ? "" : "  [not deletable]"
        return "  \(path): \(allocatedBytes) bytes allocated, inode \(inodeString)\(refusal)"
    }
}
