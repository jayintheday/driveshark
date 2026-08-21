// ReferenceWalkerTests.swift — determinism, and the oracle's own behaviour.
//
// FILESYSTEM-SEMANTICS.md §10, verification strategy item 4: "two consecutive
// scans of a quiet volume must produce identical totals."
//
// For the oracle the bar is higher than totals. It is the reference the Phase 2
// concurrent walker will be diffed against, so it has to be identical
// RECORD BY RECORD — including which of a hardlink's two names received the
// bytes, which is the one thing the concurrent walker is explicitly allowed to
// differ on (docs/scanner-contract.md: "per-path attribution is documented as
// unstable under concurrency"). An oracle that wobbled the same way would make
// that difference impossible to measure.

import Testing
import Foundation
@testable import DriveSharkCore

@Suite("Reference walker")
struct ReferenceWalkerTests {

    @Test("two walks of an unchanged tree are identical, record for record")
    func walksAreDeterministic() throws {
        let fixture = SharedFixture.shared

        // Two independent walks, deliberately not the cached one.
        let first = try ReferenceWalker.walk(root: fixture.root)
        let second = try ReferenceWalker.walk(root: fixture.root)

        #expect(first.attributedBytes == second.attributedBytes)
        #expect(first.entries == second.entries)
        #expect(first.denied == second.denied)
        #expect(first.hardlinksDeduped == second.hardlinksDeduped)
        #expect(first.records.count == second.records.count)

        // The strong form. If this fails but the totals above passed, the
        // difference is in WHICH path got the bytes, which is exactly the class
        // of instability the fixture exists to detect.
        #expect(first == second)

        if first != second {
            for (left, right) in zip(first.records, second.records) where left != right {
                Issue.record("diverged at \(left.path): \(left) vs \(right)")
            }
        }
    }

    @Test("the walk refuses a root that is not a directory")
    func rootMustBeADirectory() throws {
        let fixture = SharedFixture.shared
        #expect(throws: ReferenceWalkError.self) {
            _ = try ReferenceWalker.walk(root: fixture.absolute(fixture.manifest.hardlinkFirst))
        }
    }

    @Test("the walk refuses a root that does not exist")
    func missingRootThrows() {
        #expect(throws: ReferenceWalkError.self) {
            _ = try ReferenceWalker.walk(root: "/nonexistent-\(UUID().uuidString)")
        }
    }

    @Test("skipping record collection changes nothing about the totals")
    func recordCollectionDoesNotAffectAccounting() throws {
        let fixture = SharedFixture.shared
        let withRecords = try fixture.walkResult()
        let withoutRecords = try ReferenceWalker.walk(
            root: fixture.root,
            options: ReferenceWalkOptions(collectRecords: false)
        )

        // `bench` runs with collection off. If that changed the numbers, every
        // benchmark would be measuring a different walk than the tests verify.
        #expect(withoutRecords.attributedBytes == withRecords.attributedBytes)
        #expect(withoutRecords.entries == withRecords.entries)
        #expect(withoutRecords.directories == withRecords.directories)
        #expect(withoutRecords.hardlinksDeduped == withRecords.hardlinksDeduped)
        #expect(withoutRecords.records.isEmpty)
    }

    @Test("a directory stream returns every entry exactly once, and never dot or dot-dot")
    func directoryStreamSkipsDotEntries() throws {
        let fixture = SharedFixture.shared
        let stream = try DirectoryStream(path: fixture.absolute("small"))
        defer { stream.closeStream() }

        var names: [[UInt8]] = []
        while let name = stream.nextEntryNameBytes() { names.append(name) }

        #expect(names.count == fixture.manifest.smallFiles.count)
        #expect(!names.contains(Array(".".utf8)))
        #expect(!names.contains(Array("..".utf8)))
        #expect(Set(names.map { String(decoding: $0, as: UTF8.self) }).count == names.count)
    }

    @Test("a directory handle refuses a regular file")
    func directoryHandleRefusesFiles() throws {
        let fixture = SharedFixture.shared
        // O_DIRECTORY is what makes this fail, and this failing is what proves
        // no dataless file can be materialized by a mistake upstream.
        do {
            let handle = try DirectoryHandle(path: fixture.absolute(fixture.manifest.hardlinkFirst))
            handle.closeHandle()
            Issue.record("a regular file was opened as a directory")
        } catch let error as DirectoryOpenError {
            #expect(error.isNotADirectory, "expected ENOTDIR, got \(error)")
        }
    }

    @Test("a directory handle reports EPERM as a permission error rather than throwing something fatal")
    func directoryHandleReportsPermissionDenied() throws {
        try #require(!runningAsRoot, "mode 000 does not apply to root")
        let fixture = SharedFixture.shared
        do {
            let handle = try DirectoryHandle(path: fixture.absolute(fixture.manifest.deniedDirectory))
            handle.closeHandle()
            Issue.record("a mode 000 directory was opened")
        } catch let error as DirectoryOpenError {
            #expect(error.isPermissionDenied)
            #expect(!error.isVanished)
        }
    }

    @Test("closing a handle twice is safe")
    func closingTwiceIsSafe() throws {
        let fixture = SharedFixture.shared
        let handle = try DirectoryHandle(path: fixture.root)
        #expect(handle.isOpen)
        handle.closeHandle()
        #expect(!handle.isOpen)
        // A double close is how a process that holds thousands of descriptors
        // ends up closing one another thread has just been handed.
        handle.closeHandle()
        #expect(!handle.isOpen)
    }

    @Test("a stream takes the handle's descriptor, so neither closes it twice")
    func streamTakesOwnership() throws {
        let fixture = SharedFixture.shared
        let handle = try DirectoryHandle(path: fixture.absolute("small"))
        let stream = try DirectoryStream(handle: handle)
        #expect(!handle.isOpen, "the handle should have given up its descriptor")
        var count = 0
        while stream.nextEntryNameBytes() != nil { count += 1 }
        #expect(count == fixture.manifest.smallFiles.count)
        stream.closeStream()
        stream.closeStream()
    }
}
