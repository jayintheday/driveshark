// Probe.swift — the `probe` subcommand.
//
// Grown from tools/fsprobe.swift in the research repo, which is what produced
// the measurements in FILESYSTEM-SEMANTICS.md §2 and §3. Its job here is the
// same: print the numbers the accounting rests on, so a claim about somebody's
// disk can be checked instead of believed.
//
// It is also what `hello` asks for `capabilities.cloneMapping`, so this file is
// on the path of every invocation and not only of `probe`.

import Foundation
import DriveSharkCore

/// Per-file size attributes, the four-numbers-for-one-file problem from §2.
public struct FileAttributeReport {
    public let path: String
    public let linkCount: UInt32?
    public let apparentSize: Int64?
    public let allocatedSize: Int64?
    public let fileFlags: UInt32?
    /// Bytes NOT shared with clones. Only meaningful where CLONE_MAPPING is
    /// advertised, which on the research machine it was not.
    public let privateSize: Int64?
    public let cloneID: UInt64?
    public let cloneRefCount: UInt64?
    public let errorCode: Int32
}

enum FileAttributes {
    // ATTR_CMNEXT_* from sys/attr.h, likewise not exported to Swift (§3).
    static let CMNEXT_PRIVATESIZE: UInt32 = 0x00000008
    static let CMNEXT_LINKID: UInt32 = 0x00000010
    static let CMNEXT_CLONEID: UInt32 = 0x00000100
    static let CMNEXT_CLONE_REFCNT: UInt32 = 0x00001000

    /// Reads with FSOPT_NOFOLLOW, so a symlink reports on itself rather than on
    /// its target. That is the same rule the walk follows and for the same
    /// reason (§8).
    static func query(path: String) -> FileAttributeReport {
        var list = attrlist()
        list.bitmapcount = u_short(ATTR_BIT_MAP_COUNT)
        list.commonattr = attrgroup_t(ATTR_CMN_RETURNED_ATTRS) | attrgroup_t(ATTR_CMN_FLAGS)
        list.fileattr = attrgroup_t(ATTR_FILE_LINKCOUNT)
            | attrgroup_t(ATTR_FILE_TOTALSIZE)
            | attrgroup_t(ATTR_FILE_ALLOCSIZE)
        list.forkattr = attrgroup_t(CMNEXT_PRIVATESIZE | CMNEXT_LINKID | CMNEXT_CLONEID | CMNEXT_CLONE_REFCNT)

        var buffer = [UInt8](repeating: 0, count: 1024)
        let rc = buffer.withUnsafeMutableBytes { raw in
            getattrlist(path, &list, raw.baseAddress, raw.count,
                        UInt32(FSOPT_NOFOLLOW) | UInt32(FSOPT_ATTR_CMN_EXTENDED))
        }
        guard rc == 0 else {
            return FileAttributeReport(
                path: path, linkCount: nil, apparentSize: nil, allocatedSize: nil,
                fileFlags: nil, privateSize: nil, cloneID: nil, cloneRefCount: nil,
                errorCode: errno
            )
        }

        // Same ascending-bit-order rule as the bulk parse, and the same reason
        // for it. Single-record getattrlist rather than getattrlistbulk, so the
        // arithmetic is trivial enough to stay outside BulkRecord.swift.
        var offset = 4
        let returned = buffer.withUnsafeBytes {
            $0.loadUnaligned(fromByteOffset: offset, as: attribute_set_t.self)
        }
        offset += MemoryLayout<attribute_set_t>.size

        func take<T>(_ type: T.Type) -> T {
            let value = buffer.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: offset, as: T.self) }
            offset += MemoryLayout<T>.size
            return value
        }

        var fileFlags: UInt32?
        var linkCount: UInt32?
        var apparent: Int64?
        var allocated: Int64?
        var privateSize: Int64?
        var cloneID: UInt64?
        var cloneRefCount: UInt64?

        if returned.commonattr & attrgroup_t(ATTR_CMN_FLAGS) != 0 { fileFlags = take(UInt32.self) }
        if returned.fileattr & attrgroup_t(ATTR_FILE_LINKCOUNT) != 0 { linkCount = take(UInt32.self) }
        if returned.fileattr & attrgroup_t(ATTR_FILE_TOTALSIZE) != 0 { apparent = Int64(take(off_t.self)) }
        if returned.fileattr & attrgroup_t(ATTR_FILE_ALLOCSIZE) != 0 { allocated = Int64(take(off_t.self)) }
        if returned.forkattr & attrgroup_t(CMNEXT_PRIVATESIZE) != 0 { privateSize = Int64(take(off_t.self)) }
        if returned.forkattr & attrgroup_t(CMNEXT_LINKID) != 0 { _ = take(UInt64.self) }
        if returned.forkattr & attrgroup_t(CMNEXT_CLONEID) != 0 { cloneID = take(UInt64.self) }
        if returned.forkattr & attrgroup_t(CMNEXT_CLONE_REFCNT) != 0 { cloneRefCount = take(UInt64.self) }

        return FileAttributeReport(
            path: path, linkCount: linkCount, apparentSize: apparent, allocatedSize: allocated,
            fileFlags: fileFlags, privateSize: privateSize, cloneID: cloneID,
            cloneRefCount: cloneRefCount, errorCode: 0
        )
    }
}

/// `probe <path...>`
///
/// Always reports on `/` and `/System/Volumes/Data`, because those two are the
/// pair the whole startup-volume story turns on (§1: `/` is a sealed read-only
/// snapshot and the user's bytes are on the Data volume), plus the volume of
/// each path given.
func runProbe(paths: [String]) -> Int32 {
    var volumePaths = ["/", "/System/Volumes/Data"]
    for path in paths where !volumePaths.contains(path) {
        volumePaths.append(path)
    }

    var volumeValues: [JSONValue] = []
    Log.line("== volume capabilities ==")
    for path in volumePaths {
        let report = VolumeCapabilities.query(path: path)
        if report.errorCode != 0 {
            Log.line("  \(path): getattrlist failed: \(String(cString: strerror(report.errorCode)))")
        } else {
            Log.line("  \(path)")
            Log.line("    CLONE_MAPPING=\(report.cloneMapping.rawValue)  VOL_GROUPS=\(report.volumeGroups.rawValue)  SEALED=\(report.sealed.rawValue)  SPARSE_FILES=\(report.sparseFiles.rawValue)  HARDLINKS=\(report.hardlinks.rawValue)")
        }
        volumeValues.append(.object([
            ("path", .string(path)),
            ("cloneMapping", .string(report.cloneMapping.rawValue)),
            ("volumeGroups", .string(report.volumeGroups.rawValue)),
            ("sealed", .string(report.sealed.rawValue)),
            ("sparseFiles", .string(report.sparseFiles.rawValue)),
            ("hardlinks", .string(report.hardlinks.rawValue)),
            ("errno", .int(Int(report.errorCode))),
        ]))
    }

    var fileValues: [JSONValue] = []
    if !paths.isEmpty {
        Log.line("== file size attributes ==")
        for path in paths {
            let report = FileAttributes.query(path: path)
            if report.errorCode != 0 {
                Log.line("  \(path): \(String(cString: strerror(report.errorCode))) (errno \(report.errorCode))")
            } else {
                var parts: [String] = []
                if let value = report.linkCount { parts.append("links=\(value)") }
                if let value = report.apparentSize { parts.append("apparent=\(value)") }
                if let value = report.allocatedSize { parts.append("alloc=\(value)") }
                if let value = report.fileFlags { parts.append(String(format: "flags=0x%08X", value)) }
                if let value = report.privateSize { parts.append("private=\(value)") }
                if let value = report.cloneID { parts.append("cloneid=\(value)") }
                if let value = report.cloneRefCount { parts.append("clone_refcnt=\(value)") }
                Log.line("  \(path): " + (parts.isEmpty ? "no attributes returned" : parts.joined(separator: "  ")))
                if let apparent = report.apparentSize, let allocated = report.allocatedSize {
                    // The three failure modes from §2, named at the point they
                    // are visible, because "apparent > allocated" means
                    // something entirely different for a compressed file than
                    // for a sparse one.
                    if allocated > 0 && apparent > allocated * 4 {
                        Log.line("      sparse or evicted: apparent is \(apparent / max(allocated, 1))x allocated; the chart draws allocated")
                    } else if apparent > allocated {
                        Log.line("      compressed: apparent exceeds allocated; allocated is still the correct figure")
                    } else if allocated > apparent {
                        Log.line("      small file: allocated rounds up to a block, so it exceeds apparent")
                    }
                }
            }
            // Built as an explicitly typed array rather than inline: the
            // optional-map-to-JSONValue chain repeated seven times defeats
            // Swift's type checker, which reports it as a timeout rather than
            // as an error anyone can act on.
            var fields: [(String, JSONValue)] = []
            fields.append(("path", JSONValue.string(path)))
            fields.append(("links", report.linkCount.map { JSONValue.int(Int($0)) } ?? JSONValue.null))
            fields.append(("apparent", report.apparentSize.map { JSONValue.int64($0) } ?? JSONValue.null))
            fields.append(("allocated", report.allocatedSize.map { JSONValue.int64($0) } ?? JSONValue.null))
            fields.append(("flags", report.fileFlags.map { JSONValue.int(Int($0)) } ?? JSONValue.null))
            fields.append(("privateSize", report.privateSize.map { JSONValue.int64($0) } ?? JSONValue.null))
            fields.append(("cloneId", report.cloneID.map { JSONValue.uint64($0) } ?? JSONValue.null))
            fields.append(("cloneRefCount", report.cloneRefCount.map { JSONValue.uint64($0) } ?? JSONValue.null))
            fields.append(("errno", JSONValue.int(Int(report.errorCode))))
            fileValues.append(.object(fields))
        }
    }

    let permissions = Permissions.probeFullDiskAccess()
    Log.line("== full disk access ==")
    Log.line("  verdict: \(permissions.fullDiskAccess)")
    for outcome in permissions.outcomes {
        let description: String
        switch outcome.outcome {
        case .opened: description = "readable"
        case .refused: description = "EPERM (this is TCC, not a mode bit)"
        case .absent: description = "absent (says nothing either way)"
        case .failed(let code): description = "errno \(code): \(String(cString: strerror(code)))"
        }
        Log.line("  \(outcome.path): \(description)")
    }

    NDJSON.emit(Wire.MSG_PROBE, [
        ("volumes", .array(volumeValues)),
        ("files", .array(fileValues)),
        ("fullDiskAccess", .string(permissions.fullDiskAccess)),
    ])
    return Int32(ExitCode.EXIT_OK)
}
