// ReferenceWalker.swift — the correctness oracle.
//
// A single-threaded readdir + lstat walk. It is deliberately the slowest and
// simplest thing in the package, and it is not the product walker: Phase 2's
// concurrent getattrlistbulk walker must match this one BYTE-EXACT on the
// fixture tree, and when the two disagree this one is right until proven
// otherwise.
//
// That is the whole reason it exists. "getattrlistbulk is ~1.5x faster — not
// the order of magnitude often claimed" (FILESYSTEM-SEMANTICS.md §5), so the
// fast walker's speed comes from concurrency, and concurrency is where
// accounting bugs hide: a hardlink attributed twice, a subtree counted under
// two parents, a denied directory silently contributing zero. None of those
// show up as a crash. They show up as a number that is wrong by an amount
// nobody can explain, which is the exact failure this product exists to not
// have (§1 on the incumbent's unexplained 17 GB).
//
// Every rule below is from FILESYSTEM-SEMANTICS.md and is cited where it acts.
// This walker is simple, not clever, on purpose: an oracle that needed its own
// oracle would be worthless.

import Foundation

/// One entry, as the oracle saw it.
public struct ReferenceRecord: Equatable {
    /// Path relative to the walk root. The root itself is "".
    public var path: String
    /// Bytes attributed to this entry. Zero for a deduplicated hardlink, a
    /// firmlink, a mount point, or a subtree the walk was refused.
    public var allocatedBytes: Int64
    /// What this entry's blocks would have been before dedup. Kept separate so
    /// a test can assert that a second hardlink adds EXACTLY zero while still
    /// seeing what it would have added.
    public var rawAllocatedBytes: Int64
    /// st_size. Per-file detail only — never summed (§2).
    public var apparentBytes: Int64
    /// snapshot-format.md node flag bits.
    public var flags: UInt16
    public var depth: Int
    public var linkCount: UInt64

    public var isDirectory: Bool { flags & UInt16(NodeFlag.FLAG_DIRECTORY) != 0 }
    public var isSymlink: Bool { flags & UInt16(NodeFlag.FLAG_SYMLINK) != 0 }
    public var isAccessDenied: Bool { flags & UInt16(NodeFlag.FLAG_ACCESS_DENIED) != 0 }
    public var isHardlinkDeduped: Bool { flags & UInt16(NodeFlag.FLAG_HARDLINK_DEDUPED) != 0 }
}

public struct ReferenceWalkResult: Equatable {
    public var entries = 0
    public var directories = 0
    public var files = 0
    public var symlinks = 0

    /// The sum of `allocatedBytes` over every record. The number the chart would
    /// draw.
    public var attributedBytes: Int64 = 0

    /// Directories the walk was refused. A first-class counter rather than a
    /// warning: without Full Disk Access it is the number that explains the
    /// entire result (docs/scanner-contract.md, `progress.denied`).
    public var denied = 0

    /// Second and later paths to an inode already counted.
    public var hardlinksDeduped = 0
    /// What those paths would have added had they been counted again. This is
    /// the double-count that did not happen.
    public var hardlinkDedupedBytes: Int64 = 0

    public var firmlinksSkipped = 0
    public var mountPointsSkipped = 0

    /// Entries that vanished between being listed and being stat'ed. A race,
    /// not an error (§8).
    public var vanished = 0

    /// Sorted by path, so two runs of a quiet tree are comparable with `==`.
    /// Empty when the walk was asked not to collect them.
    public var records: [ReferenceRecord] = []

    /// Bytes attributed at or below `path`. The fixture invariants are almost
    /// all of this shape: "this subtree contributes exactly N".
    public func subtreeAllocatedBytes(under path: String) -> Int64 {
        // The root is "", and every path is beneath it. Written as an early
        // return because the prefix form below cannot express it: "" + "/" is
        // "/", which no relative path starts with, so the general branch would
        // match only the root's own record and report the whole volume as zero.
        // That is a real bug this walker shipped with in M0 and the concurrent
        // walker's equality test is what found it.
        if path.isEmpty {
            return records.reduce(Int64(0)) { $0 + $1.allocatedBytes }
        }
        let prefix = path + "/"
        var total: Int64 = 0
        for record in records where record.path == path || record.path.hasPrefix(prefix) {
            total += record.allocatedBytes
        }
        return total
    }

    public func record(at path: String) -> ReferenceRecord? {
        records.first { $0.path == path }
    }
}

/// The firmlink table macOS itself is configured from.
///
/// THIS EXISTS BECAUSE `lstat` CANNOT SEE A FIRMLINK, which is a platform fact
/// that cost this phase an afternoon and that FILESYSTEM-SEMANTICS.md does not
/// record. Measured on this machine [verified: run]:
///
///   /usr/share/snmp   lstat 0x100000        firmlink bit absent
///                     getattrlist 0x100000  firmlink bit absent
///                     getattrlistbulk 0x900000  FIRMLINK SET
///
/// and the same for `/Users`, `/Applications`, `/usr/local` and every other
/// entry in the table: `lstat` and single-file `getattrlist` report only
/// SF_NOUNLINK. It makes sense once seen — resolving the PATH follows the
/// firmlink and returns the target's attributes, while enumerating the PARENT
/// DIRECTORY returns the directory entry, and only the entry carries the flag.
///
/// The consequence is sharp. The concurrent walker uses getattrlistbulk and sees
/// firmlinks correctly. The oracle uses readdir + lstat and CANNOT, so it
/// descended through `/usr/share/snmp` and counted the whole subtree twice —
/// exactly the double-count FILESYSTEM-SEMANTICS.md section 1 warns about, in
/// the walker that exists to catch double-counts.
///
/// The st_dev backstop does not save it either: measured, `/usr/share/snmp` and
/// `/System/Volumes/Data/usr/share/snmp` are the SAME inode on the SAME device,
/// so no device change ever occurs.
///
/// So the oracle reads the table the operating system reads. That keeps it
/// independent of the API under test, which is the whole point of an oracle.
public enum FirmlinkTable {
    public static let systemPath = "/usr/share/firmlinks"

    /// Absolute paths that are firmlinks. Empty when the table is unreadable,
    /// which is a real state on a non-standard system and is reported rather
    /// than guessed at.
    public static func load(from path: String = systemPath) -> Set<String> {
        guard let contents = try? String(contentsOfFile: path, encoding: .utf8) else {
            return []
        }
        var paths = Set<String>()
        for line in contents.split(separator: "\n") {
            // "<absolute path>\t<target relative to the Data volume>"
            let absolute = line.split(separator: "\t").first.map(String.init) ?? String(line)
            let trimmed = absolute.trimmingCharacters(in: .whitespaces)
            if trimmed.hasPrefix("/") { paths.insert(trimmed) }
        }
        return paths
    }
}

public struct ReferenceWalkOptions {
    /// Off for benchmarking, where the per-entry array would dominate both time
    /// and memory and prove nothing about enumeration speed.
    public var collectRecords: Bool = true
    /// Descend through a mount point. False everywhere except when the scan
    /// target IS that volume (§8: "stop at st_dev change unless explicitly
    /// scanning that volume").
    public var crossMountPoints: Bool = false

    /// Absolute paths to treat as firmlinks, because lstat will not say so.
    /// See `FirmlinkTable` for why this is not optional decoration.
    public var firmlinkPaths: Set<String>

    public init(
        collectRecords: Bool = true,
        crossMountPoints: Bool = false,
        firmlinkPaths: Set<String>? = nil
    ) {
        self.collectRecords = collectRecords
        self.crossMountPoints = crossMountPoints
        self.firmlinkPaths = firmlinkPaths ?? FirmlinkTable.load()
    }
}

public enum ReferenceWalkError: Error, CustomStringConvertible {
    case rootUnreadable(path: String, code: Int32)
    case rootNotADirectory(path: String)

    public var description: String {
        switch self {
        case .rootUnreadable(let path, let code):
            return "cannot stat \(path): \(String(cString: strerror(code))) (errno \(code))"
        case .rootNotADirectory(let path):
            return "\(path) is not a directory"
        }
    }
}

public enum ReferenceWalker {
    /// Walk `root` and return everything the oracle knows about it.
    ///
    /// Iterative with an explicit stack, never recursion (§8: "very deep trees:
    /// iterative traversal with an explicit stack"). A 64-level fixture path is
    /// nothing; a pathological tree on a user's disk is a stack overflow, which
    /// is a crash with no diagnosis attached.
    public static func walk(
        root: String,
        options: ReferenceWalkOptions = ReferenceWalkOptions()
    ) throws -> ReferenceWalkResult {
        var result = ReferenceWalkResult()

        var rootStat = stat()
        guard lstat(root, &rootStat) == 0 else {
            throw ReferenceWalkError.rootUnreadable(path: root, code: errno)
        }
        guard (rootStat.st_mode & S_IFMT) == S_IFDIR else {
            throw ReferenceWalkError.rootNotADirectory(path: root)
        }

        let rootDevice = rootStat.st_dev

        // (dev, ino) of every inode whose blocks have already been attributed.
        // Only multiply-linked files go in: a set of every inode on an 8M-node
        // volume is a large hash set to build for a question that only has one
        // answer for a link count of 1 (§3).
        var seenInodes = Set<InodeKey>()

        // Where each collected record sits, so a descend that is refused can go
        // back and mark the directory it was refused on. The alternative —
        // deciding the flag before trying — would mean stat'ing for permission,
        // which is a guess, where attempting is a fact.
        var recordIndexByPath: [String: Int] = [:]

        if options.collectRecords {
            recordIndexByPath[""] = 0
            result.records.append(ReferenceRecord(
                path: "",
                // Zero, by the directory rule below. The root is a directory
                // like any other.
                allocatedBytes: 0,
                rawAllocatedBytes: 0,
                apparentBytes: Int64(rootStat.st_size),
                flags: UInt16(NodeFlag.FLAG_DIRECTORY),
                depth: 0,
                linkCount: UInt64(rootStat.st_nlink)
            ))
        }
        result.directories += 1

        struct PendingDirectory {
            let absolutePath: String
            let relativePath: String
            let depth: Int
            let device: dev_t
        }

        var stack: [PendingDirectory] = [
            PendingDirectory(absolutePath: root, relativePath: "", depth: 0, device: rootDevice)
        ]

        while let current = stack.popLast() {
            let stream: DirectoryStream
            do {
                stream = try DirectoryStream(path: current.absolutePath)
            } catch let error as DirectoryOpenError {
                if error.isPermissionDenied {
                    // EPERM is counted and survived, never fatal. Without Full
                    // Disk Access this fires tens of thousands of times, and
                    // the bytes behind it land in `hidden space` (§6).
                    result.denied += 1
                    if options.collectRecords, let index = recordIndexByPath[current.relativePath] {
                        result.records[index].flags |= UInt16(NodeFlag.FLAG_ACCESS_DENIED)
                    }
                    continue
                }
                if error.isVanished {
                    result.vanished += 1
                    continue
                }
                // Anything else is still not a reason to abandon a whole scan.
                result.denied += 1
                continue
            } catch {
                result.denied += 1
                continue
            }
            defer { stream.closeStream() }

            // Children are sorted by name bytes before anything is done with
            // them. readdir's order is whatever the filesystem feels like, and
            // hardlink attribution depends on WHICH PATH IS SEEN FIRST (§3) —
            // so an unsorted oracle would attribute the same bytes to a
            // different name between two runs of an unchanged tree, and the
            // determinism test would be measuring the filesystem's mood.
            var childNames: [[UInt8]] = []
            while let name = stream.nextEntryNameBytes() {
                childNames.append(name)
            }
            childNames.sort { lhs, rhs in
                lhs.lexicographicallyPrecedes(rhs)
            }

            // Pushed in reverse so they pop in sorted order: the walk is a
            // deterministic depth-first pre-order.
            var childDirectories: [PendingDirectory] = []

            for nameBytes in childNames {
                let name = String(decoding: nameBytes, as: UTF8.self)
                let absolute = current.absolutePath + "/" + name
                let relative = current.relativePath.isEmpty ? name : current.relativePath + "/" + name

                var entryStat = stat()
                // lstat, NEVER stat. A symlink counts as the link itself, near
                // zero bytes, and is never followed — which is also why cyclic
                // symlinks are not a case this walker has to handle (§8).
                guard lstat(absolute, &entryStat) == 0 else {
                    let code = errno
                    if code == ENOENT {
                        result.vanished += 1
                    } else if code == EPERM || code == EACCES {
                        result.denied += 1
                    } else {
                        result.vanished += 1
                    }
                    continue
                }

                result.entries += 1

                let mode = entryStat.st_mode & S_IFMT
                let isDirectory = mode == S_IFDIR
                let isSymlink = mode == S_IFLNK

                // A DIRECTORY CONTRIBUTES ZERO BYTES OF ITS OWN METADATA, on
                // every filesystem. Orchestrator ruling at the end of Phase 1,
                // taken from this agent's own M0 forward hazard.
                //
                // The reason is agreement by definition rather than by luck.
                // getattrlistbulk returns no fileattr fields for directories at
                // all, so the concurrent walker cannot cheaply count them; APFS
                // happens to report st_blocks = 0 for directories, so the oracle
                // and the walker agreed on this machine BY COINCIDENCE. On a
                // filesystem where directories carry real blocks the two would
                // have diverged, and the byte-exact equality Phase 2 is held to
                // would have failed for a reason that is not a bug.
                //
                // Whatever the directory's own blocks actually held lands in the
                // parent's fold residual, which is where unattributed bytes
                // belong (snapshot-format.md, "The fold is a prefix scan").
                let rawBytes = isDirectory ? 0 : Int64(entryStat.st_blocks) * 512
                var attributed = rawBytes
                var flags: UInt16 = 0
                if isDirectory { flags |= UInt16(NodeFlag.FLAG_DIRECTORY) }
                if isSymlink { flags |= UInt16(NodeFlag.FLAG_SYMLINK) }
                if entryStat.st_flags & UInt32(SF_DATALESS) != 0 {
                    flags |= UInt16(NodeFlag.FLAG_DATALESS)
                }
                if entryStat.st_flags & (UInt32(SF_IMMUTABLE) | UInt32(UF_IMMUTABLE) | UInt32(SF_RESTRICTED)) != 0 {
                    flags |= UInt16(NodeFlag.FLAG_PROTECTED)
                }
                if Int64(entryStat.st_size) > rawBytes {
                    flags |= UInt16(NodeFlag.FLAG_APPARENT_EXCEEDS_ALLOCATED)
                }

                var descend = isDirectory

                // A firmlink is the same bytes reached by a second name: the
                // user-visible filesystem is a firmlink merge of System and
                // Data, so walking through one counts the whole Data volume
                // twice (§1).
                // The flag is checked AND the table is consulted, because on
                // this platform only one of them ever fires: lstat does not
                // report SF_FIRMLINK at all (see FirmlinkTable). The flag test
                // stays so that a future macOS which does report it is handled
                // without anyone having to notice.
                if entryStat.st_flags & UInt32(SF_FIRMLINK) != 0
                    || options.firmlinkPaths.contains(absolute) {
                    flags |= UInt16(NodeFlag.FLAG_FIRMLINK_SKIPPED)
                    result.firmlinksSkipped += 1
                    attributed = 0
                    descend = false
                } else if entryStat.st_dev != current.device {
                    // The st_dev backstop. A firmlink that did not carry the
                    // flag, a mounted disk image, a network share: a child on a
                    // different device is a mount crossing, and it stops the
                    // walk unless that volume is the scan target (§1, §8).
                    flags |= UInt16(NodeFlag.FLAG_MOUNT_POINT)
                    if !options.crossMountPoints {
                        result.mountPointsSkipped += 1
                        attributed = 0
                        descend = false
                    }
                }

                // Hardlink dedup, by (dev, ino), only for multiply-linked
                // inodes. The first path to reach an inode gets the blocks;
                // every later one gets zero (§3). The TOTAL is deterministic;
                // WHICH PATH gets the bytes is deterministic here because this
                // walker is ordered, and is documented as unstable under the
                // concurrent walker (docs/scanner-contract.md).
                if !isDirectory && entryStat.st_nlink > 1 && attributed != 0 {
                    let key = InodeKey(device: entryStat.st_dev, inode: entryStat.st_ino)
                    if seenInodes.contains(key) {
                        flags |= UInt16(NodeFlag.FLAG_HARDLINK_DEDUPED)
                        result.hardlinksDeduped += 1
                        result.hardlinkDedupedBytes += attributed
                        attributed = 0
                    } else {
                        seenInodes.insert(key)
                    }
                }

                if isDirectory {
                    result.directories += 1
                } else if isSymlink {
                    result.symlinks += 1
                } else {
                    result.files += 1
                }

                result.attributedBytes += attributed

                if options.collectRecords {
                    recordIndexByPath[relative] = result.records.count
                    result.records.append(ReferenceRecord(
                        path: relative,
                        allocatedBytes: attributed,
                        rawAllocatedBytes: rawBytes,
                        apparentBytes: Int64(entryStat.st_size),
                        flags: flags,
                        depth: current.depth + 1,
                        linkCount: UInt64(entryStat.st_nlink)
                    ))
                }

                if descend {
                    childDirectories.append(PendingDirectory(
                        absolutePath: absolute,
                        relativePath: relative,
                        depth: current.depth + 1,
                        device: entryStat.st_dev
                    ))
                }
            }

            stack.append(contentsOf: childDirectories.reversed())
        }

        // One sort at the end rather than an ordered insert per entry: the
        // records are compared wholesale by the determinism test, and a stable
        // order by path is the only thing that makes `==` meaningful.
        result.records.sort { $0.path < $1.path }
        return result
    }
}

/// A file's machine-wide identity for the duration of one walk. These never
/// reach the snapshot: snapshot-format.md keeps them transient inside Swift
/// because eight million of them is a large hash set, worthless to a reader,
/// and recording a stable identity for every file the user owns is not
/// something a disposable cache should do.
struct InodeKey: Hashable {
    let device: dev_t
    let inode: UInt64
}
