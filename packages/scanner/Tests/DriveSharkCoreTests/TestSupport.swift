// TestSupport.swift — the shared fixture tree, and small helpers.
//
// The tree costs about three quarters of a second to build (20,000 flat
// entries and 64 nested directories are the bulk of it), so it is built ONCE
// per test process and shared. Swift Testing runs suites in parallel, and a
// per-test tree would multiply that cost by the number of tests for no isolation
// benefit: nothing in this suite writes to the tree.

import Foundation
import Testing
import DriveSharkCore
import DriveSharkFixtures

/// Set once, read by the atexit handler. A C function pointer cannot capture
/// context, so the path has to live somewhere it can reach.
nonisolated(unsafe) private var fixtureRootAwaitingCleanup: String?

private func removeSharedFixture() {
    guard let root = fixtureRootAwaitingCleanup else { return }
    try? FixtureTree.clean(at: root)
}

/// The one fixture tree this test process uses.
final class SharedFixture: @unchecked Sendable {
    /// `static let` is lazy and thread-safe in Swift, which is the whole
    /// synchronisation this needs.
    static let shared = SharedFixture()

    let root: String
    let manifest: FixtureManifest

    private init() {
        // A crashed run does not clean up after itself: a Swift trap calls
        // abort(), and abort() does not run atexit handlers. That would be
        // untidy for any other fixture, but this one contains a MODE 000
        // DIRECTORY, which the user cannot remove with rm -rf without chmod'ing
        // it first — so a crash would leave an undeletable directory behind
        // every time. The fuzz test caused exactly this while it was finding a
        // real trap in the parser.
        Self.removeAbandonedFixtures()

        // Resolved through realpath, because /tmp is a symlink to /private/tmp
        // and a walk that starts at one and reports paths from the other is
        // confusing in exactly the situation where a test is already failing.
        let unique = "driveshark-fixture-\(getpid())-\(UInt64.random(in: 0..<UInt64.max))"
        let requested = NSTemporaryDirectory() + "/" + unique
        try! FileManager.default.createDirectory(atPath: requested, withIntermediateDirectories: true)
        var resolvedBuffer = [CChar](repeating: 0, count: Int(PATH_MAX) + 1)
        let resolved = realpath(requested, &resolvedBuffer) != nil
            ? String(decoding: resolvedBuffer.prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }, as: UTF8.self)
            : requested

        self.root = resolved
        self.manifest = try! FixtureTree.make(at: resolved)

        fixtureRootAwaitingCleanup = resolved
        // A 000-mode directory cannot be emptied, so leaving the tree behind is
        // not merely untidy — it is a directory the next run cannot remove
        // either. FixtureTree.clean restores the mode first.
        atexit(removeSharedFixture)
    }

    /// Remove fixture trees left by test processes that are no longer running.
    ///
    /// The pid is in the directory name, so liveness is one `kill(pid, 0)`
    /// away. That precision matters: two `swift test` runs at once must not
    /// delete each other's tree, so "old" is never inferred from a timestamp.
    private static func removeAbandonedFixtures() {
        let temporaryDirectory = NSTemporaryDirectory()
        guard let names = try? FileManager.default.contentsOfDirectory(atPath: temporaryDirectory) else { return }

        for name in names where name.hasPrefix("driveshark-fixture-") {
            let parts = name.split(separator: "-")
            guard parts.count >= 3, let pid = pid_t(parts[2]) else { continue }
            // ESRCH means no such process. EPERM means it exists and belongs to
            // somebody else, which is a reason to leave it alone.
            if kill(pid, 0) == 0 || errno != ESRCH { continue }
            try? FixtureTree.clean(at: temporaryDirectory + "/" + name)
        }
    }

    func absolute(_ relativePath: String) -> String { manifest.absolute(relativePath) }

    private let walkLock = NSLock()
    private var cachedWalk: ReferenceWalkResult?

    /// One oracle walk, shared by every invariant that reads it. The tree does
    /// not change during a run, so walking it once per test would be measuring
    /// the same filesystem ten times to reach the same answer.
    ///
    /// The determinism test deliberately does NOT use this — it needs two
    /// independent walks, which is the entire point of it.
    func walkResult() throws -> ReferenceWalkResult {
        walkLock.lock()
        defer { walkLock.unlock() }
        if let cachedWalk { return cachedWalk }
        let result = try ReferenceWalker.walk(root: root)
        cachedWalk = result
        return result
    }
}

/// Running as root defeats every permission-denied assertion in this suite:
/// mode 000 does not apply to uid 0, so the walk succeeds and `denied` stays at
/// zero. Those tests skip rather than fail, and say why.
var runningAsRoot: Bool { getuid() == 0 }

/// The package's own `Sources/DriveSharkCore` directory, found relative to this
/// file rather than to the working directory, which `swift test` does not
/// promise anything about.
func coreSourcesDirectory(from file: String = #filePath) -> String {
    // .../packages/scanner/Tests/DriveSharkCoreTests/TestSupport.swift
    let testFile = URL(fileURLWithPath: file)
    let packageRoot = testFile
        .deletingLastPathComponent()   // DriveSharkCoreTests
        .deletingLastPathComponent()   // Tests
        .deletingLastPathComponent()   // scanner
    return packageRoot.appendingPathComponent("Sources/DriveSharkCore").path
}

/// Total bytes the kernel actually wrote into a bulk buffer, by walking the
/// per-record lengths. Needed by the truncation fuzz, which has to know where
/// the real data ends before it can start cutting it short.
func bulkBufferUsedBytes(_ buffer: UnsafeRawBufferPointer, entryCount: Int) -> Int {
    var offset = 0
    for _ in 0..<entryCount {
        guard offset + 4 <= buffer.count else { return offset }
        let length = Int(buffer.loadUnaligned(fromByteOffset: offset, as: UInt32.self))
        guard length > 0, offset + length <= buffer.count else { return offset }
        offset += length
    }
    return offset
}

/// One batch of real kernel bytes from a real directory, copied out so it
/// outlives the enumerator's buffer.
func captureBulkBatch(directory: String) throws -> (bytes: [UInt8], entryCount: Int)? {
    let handle = try DirectoryHandle(path: directory)
    defer { handle.closeHandle() }
    let enumerator = BulkEnumerator()
    guard let batch = try enumerator.nextBatch(fileDescriptor: handle.fileDescriptor) else {
        return nil
    }
    let used = bulkBufferUsedBytes(batch.bytes, entryCount: batch.entryCount)
    return (Array(batch.bytes.prefix(used)), batch.entryCount)
}

/// lstat, as a value.
func lstatOf(_ path: String) -> stat? {
    var value = stat()
    guard lstat(path, &value) == 0 else { return nil }
    return value
}
