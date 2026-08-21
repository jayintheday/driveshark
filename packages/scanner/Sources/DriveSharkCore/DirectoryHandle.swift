// DirectoryHandle.swift — THE ONLY FILE IN DriveSharkCore THAT MAY OPEN
// ANYTHING, and it may only ever open a directory.
//
// docs/scanner-contract.md, "Semantics the scanner guarantees":
//
//   The scanner never open()s anything but directories. O_RDONLY | O_DIRECTORY,
//   appearing in exactly one file, enforced by a grep test. That single
//   constraint is the structural proof that no SF_DATALESS file is ever
//   materialized.
//
// The reason is not tidiness. FILESYSTEM-SEMANTICS.md §2: SF_DATALESS marks a
// file whose contents have been evicted to iCloud, and opening one triggers a
// download. A disk scanner with one stray file-opening call can silently pull
// gigabytes over a metered connection while claiming to only be looking.
// Nothing about a code review guarantees this property. A grep over one file
// does — so `test_structural_grep` in DriveSharkCoreTests fails the build if
// any opening primitive appears in DriveSharkCore outside this file.
//
// That is also why the readdir stream lives here rather than in
// ReferenceWalker.swift, where it is used. `fdopendir` is an opening primitive
// too, and a second file allowed to hold one would make the grep a convention
// instead of a proof.

import Foundation

/// Why a directory could not be opened. Carries the raw errno because the walk
/// treats several of them differently: EPERM is counted and survived (it is the
/// number that explains a whole scan without Full Disk Access), ENOENT means
/// the tree changed under us and the entry is skipped, and anything else is a
/// genuine failure.
public struct DirectoryOpenError: Error, CustomStringConvertible {
    public let path: String
    public let code: Int32

    public init(path: String, code: Int32) {
        self.path = path
        self.code = code
    }

    /// EPERM, or EACCES on volumes that report the ordinary permission error
    /// rather than the TCC one.
    public var isPermissionDenied: Bool { code == EPERM || code == EACCES }

    /// The entry vanished between being listed and being descended into, or was
    /// replaced by a symlink in that same window (ELOOP, which is what
    /// O_NOFOLLOW reports). Both are races, not errors: FILESYSTEM-SEMANTICS.md
    /// §8 says treat them as "skip", never abort the walk.
    ///
    /// ELOOP belongs here rather than in a category of its own because the walk
    /// has already decided this entry is a directory. If it is a symlink NOW,
    /// the tree changed, and the honest response is the same as for a file that
    /// was deleted mid-scan.
    public var isVanished: Bool { code == ENOENT || code == ELOOP }

    /// The path turned out not to be a directory. O_DIRECTORY makes the kernel
    /// say so rather than handing back a file descriptor on a file.
    public var isNotADirectory: Bool { code == ENOTDIR }

    public var description: String {
        "\(path): \(String(cString: strerror(code))) (errno \(code))"
    }
}

/// An owned file descriptor on a directory. RAII: the descriptor is released
/// when the handle is deinitialised, so no walk path can leak one, and a scan
/// of eight million nodes cannot run itself out of descriptors by forgetting a
/// branch.
public final class DirectoryHandle {
    public let path: String
    private var descriptor: Int32

    /// -1 once the descriptor has been released or transferred away.
    public var fileDescriptor: Int32 { descriptor }
    public var isOpen: Bool { descriptor >= 0 }

    /// The one call site. `O_RDONLY | O_DIRECTORY | O_NOFOLLOW`, and nothing
    /// else:
    ///
    ///   * O_RDONLY  — the scanner never writes through a descriptor it walks.
    ///   * O_DIRECTORY — the kernel refuses with ENOTDIR if the path is not a
    ///     directory. This is what makes the guarantee structural rather than
    ///     conventional: even a bug that hands this initialiser the path of a
    ///     dataless file cannot cause it to be materialized, because the kernel
    ///     declines before any download is triggered.
    ///   * O_NOFOLLOW — added by orchestrator ruling at the end of Phase 1, from
    ///     this agent's own M0 report. It closes the TOCTOU window in which a
    ///     directory is swapped for a symlink between the `lstat` that
    ///     classified it and the descend that opens it. The cost is nothing,
    ///     because the walk never descends into a symlink anyway: every path
    ///     that reaches here was a directory a moment ago, so ELOOP means the
    ///     tree changed underneath us and the entry is skipped like any other
    ///     race (§8).
    public init(path: String) throws {
        self.path = path
        var fd: Int32 = -1
        while true {
            fd = Darwin.open(path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
            if fd >= 0 { break }
            // A signal arriving mid-call is not a failure to open.
            if errno == EINTR { continue }
            throw DirectoryOpenError(path: path, code: errno)
        }
        self.descriptor = fd
    }

    /// Idempotent. Safe to call before deinit, and safe to call twice.
    public func closeHandle() {
        guard descriptor >= 0 else { return }
        // close(2) failing is not actionable — the descriptor is gone either
        // way, and retrying on EINTR risks closing a descriptor another thread
        // has since been handed.
        _ = Darwin.close(descriptor)
        descriptor = -1
    }

    /// Hand the descriptor to something that will close it itself, notably
    /// `DirectoryStream`. After this the handle owns nothing and will not close
    /// anything, which is what keeps a double close out of the code: closedir()
    /// closes the underlying descriptor, and a second close of a number the
    /// kernel has already reissued to another thread is one of the nastier bugs
    /// available in a process that holds thousands of descriptors.
    public func takeDescriptor() -> Int32 {
        let fd = descriptor
        descriptor = -1
        return fd
    }

    deinit {
        closeHandle()
    }
}

/// A readdir stream over a directory, used by the reference oracle.
///
/// It lives in this file, beside the only permitted directory-opening call,
/// because `fdopendir` is one too. It takes ownership of a `DirectoryHandle`'s
/// descriptor rather than opening its own — so the single-call-site property
/// holds for the whole package, not just for the fast path.
public final class DirectoryStream {
    private var stream: UnsafeMutablePointer<DIR>?
    public let path: String

    public init(handle: DirectoryHandle) throws {
        self.path = handle.path
        let fd = handle.takeDescriptor()
        guard fd >= 0 else {
            throw DirectoryOpenError(path: handle.path, code: EBADF)
        }
        guard let d = fdopendir(fd) else {
            let code = errno
            _ = Darwin.close(fd)
            throw DirectoryOpenError(path: handle.path, code: code)
        }
        self.stream = d
    }

    public convenience init(path: String) throws {
        try self.init(handle: try DirectoryHandle(path: path))
    }

    /// The next entry's name as RAW BYTES, with "." and ".." skipped.
    ///
    /// Bytes rather than a String on purpose. snapshot-format.md: "macOS file
    /// names are arbitrary bytes with few constraints, and every parser that
    /// trusts a separator eventually meets a file named to break it." A name is
    /// also required to round-trip byte-exact — an NFC name and its NFD spelling
    /// are different byte sequences and must stay that way — and converting to
    /// String and back is precisely where that is lost.
    public func nextEntryNameBytes() -> [UInt8]? {
        guard let stream else { return nil }
        while true {
            // readdir returns NULL both at end-of-directory and on error, and
            // distinguishes them by errno, which must be cleared first.
            errno = 0
            guard let entry = readdir(stream) else { return nil }
            let length = Int(entry.pointee.d_namlen)
            // d_namlen is what the kernel says the name is; d_name is a fixed
            // 1024-byte tuple, so trusting the length rather than scanning for
            // a NUL is both faster and correct for a name that contains one.
            let name: [UInt8] = withUnsafeBytes(of: &entry.pointee.d_name) { raw in
                let bound = min(length, raw.count)
                return Array(raw.prefix(bound).map { $0 })
            }
            if name == [0x2E] { continue }              // "."
            if name == [0x2E, 0x2E] { continue }        // ".."
            if name.isEmpty { continue }
            return name
        }
    }

    /// Idempotent. closedir() releases the underlying descriptor too.
    public func closeStream() {
        guard let d = stream else { return }
        _ = closedir(d)
        stream = nil
    }

    deinit {
        closeStream()
    }
}
