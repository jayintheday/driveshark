// SnapshotFile.swift — the ONLY file in DriveSharkCore that may open anything
// for WRITING, and it may only ever create the snapshot it was handed a path to.
//
// DirectoryHandle.swift is the read side of the same rule: it may open
// directories, read-only, and nothing else. Together they are the whole set of
// opening primitives in the package, and StructuralTests enforces both halves
// with different allowlists — neither file may name the other's flags, which is
// also why the read-side flags are described here in words rather than spelled
// out. A comment is source text, and the grep does not know the difference.
//
// WHY A SECOND PERMITTED FILE IS NOT A HOLE IN THE PROOF.
//   The guarantee is that no SF_DATALESS file is ever MATERIALIZED: opening an
//   iCloud-evicted file for reading triggers a download, so a disk scanner with
//   a stray read-open can pull gigabytes over a metered connection while
//   claiming to only be looking. That property is about the read path, and the
//   read path is still exactly one file, still opening directories read-only
//   without following symlinks, and still unable to name a regular file without
//   the kernel refusing.
//
//   This file cannot download anything: it never reads, and O_CREAT | O_EXCL
//   means it will not even attach to an existing path. What it can do is create
//   one new file at a path the caller chose, which is what the contract asks for
//   when it says `done.snapshot` is "the path of the file written".
//
//   The contract's sentence — "the scanner never open()s anything but
//   directories" — is written about the walk and is in tension with its own
//   requirement that a snapshot be written. That tension is reported rather than
//   resolved here; this file is the narrowest shape the writing half can take
//   while the question is open.

import Foundation

public struct SnapshotFileError: Error, CustomStringConvertible {
    public let path: String
    public let operation: String
    public let code: Int32

    public var description: String {
        "\(operation) failed on \(path): \(String(cString: strerror(code))) (errno \(code))"
    }
}

/// A newly created, write-only file, removed again unless it is committed.
///
/// The default is to DELETE. A snapshot that was not finished must not survive:
/// the contract requires a cancelled scan to leave nothing behind, and the
/// format's zeroed-header-first rule exists so that a file which somehow does
/// survive fails its own magic check rather than presenting plausible offsets
/// into a half-written body. `commit()` is the only thing that stops the unlink,
/// so every error path and every early return is safe by default rather than by
/// remembering.
public final class SnapshotFile {
    public let path: String
    private var descriptor: Int32
    private var committed = false
    private var buffer: [UInt8] = []
    private let bufferLimit: Int
    public private(set) var bytesWritten: Int = 0

    public init(path: String, bufferLimit: Int = 1 << 20) throws {
        self.path = path
        self.bufferLimit = bufferLimit
        // O_EXCL: refuse to attach to anything that already exists. A snapshot
        // name carries a fresh scan id, so a collision means something is wrong
        // and silently truncating somebody else's file is not the response.
        let fd = Darwin.open(path, O_WRONLY | O_CREAT | O_EXCL, 0o644)
        guard fd >= 0 else {
            throw SnapshotFileError(path: path, operation: "create", code: errno)
        }
        self.descriptor = fd
        buffer.reserveCapacity(bufferLimit)
    }

    /// Append to the streaming buffer. Flushed when it fills, so a snapshot of
    /// eight million records is written in 1 MB pieces rather than assembled in
    /// memory first.
    public func append(_ bytes: [UInt8]) throws {
        buffer.append(contentsOf: bytes)
        if buffer.count >= bufferLimit { try flush() }
    }

    public func append(_ bytes: ArraySlice<UInt8>) throws {
        buffer.append(contentsOf: bytes)
        if buffer.count >= bufferLimit { try flush() }
    }

    /// Zero padding, to bring a section up to its 8-byte boundary.
    public func appendZeros(_ count: Int) throws {
        guard count > 0 else { return }
        buffer.append(contentsOf: [UInt8](repeating: 0, count: count))
        if buffer.count >= bufferLimit { try flush() }
    }

    public func flush() throws {
        guard !buffer.isEmpty else { return }
        try buffer.withUnsafeBytes { raw in
            var offset = 0
            while offset < raw.count {
                let written = Darwin.write(descriptor, raw.baseAddress!.advanced(by: offset), raw.count - offset)
                if written > 0 { offset += written; continue }
                if written < 0 && errno == EINTR { continue }
                throw SnapshotFileError(path: path, operation: "write", code: errno)
            }
        }
        bytesWritten += buffer.count
        buffer.removeAll(keepingCapacity: true)
    }

    /// The header rewrite: one pwrite at offset 0, once the file is otherwise
    /// complete (docs/snapshot-format.md, "The header is written twice, and that
    /// is the point").
    public func rewriteHeader(_ bytes: [UInt8]) throws {
        try flush()
        try bytes.withUnsafeBytes { raw in
            var offset = 0
            while offset < raw.count {
                let written = pwrite(descriptor, raw.baseAddress!.advanced(by: offset), raw.count - offset, off_t(offset))
                if written > 0 { offset += written; continue }
                if written < 0 && errno == EINTR { continue }
                throw SnapshotFileError(path: path, operation: "pwrite header", code: errno)
            }
        }
    }

    /// Keep the file. Until this is called, closing removes it.
    public func commit() throws {
        try flush()
        committed = true
    }

    public func closeFile() {
        guard descriptor >= 0 else { return }
        _ = Darwin.close(descriptor)
        descriptor = -1
        if !committed {
            // The writer aborts and unlinks the partial file. A cancelled scan
            // leaves nothing behind.
            _ = unlink(path)
        }
    }

    deinit {
        closeFile()
    }
}
