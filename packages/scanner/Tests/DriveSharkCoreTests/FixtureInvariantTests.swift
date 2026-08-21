// FixtureInvariantTests.swift — the tier-1 known-answer assertions.
//
// FILESYSTEM-SEMANTICS.md §10: "Build these before the UI, or you will not know
// your numbers are wrong." Each test here is one specific wrong scanner,
// written down as an assertion that would catch it.
//
// They run against ReferenceWalker, the readdir+lstat oracle. In Phase 2 the
// concurrent getattrlistbulk walker must produce the same answers on the same
// tree, and these are the answers it will be held to.

import Testing
import Foundation
@testable import DriveSharkCore
import DriveSharkFixtures

@Suite("Fixture invariants")
struct FixtureInvariantTests {

    @Test("a sparse file is counted by what it occupies, not by what it claims")
    func sparseFileCountsAllocated() throws {
        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()
        let record = try #require(walk.record(at: fixture.manifest.sparseFile))

        // 1 GiB apparent against one 4 KiB write. §2: Docker.raw reports 1 TiB
        // apparent against 106.8 GB allocated, so a chart summing apparent
        // sizes shows more data on the disk than the disk can hold.
        #expect(record.apparentBytes == fixture.manifest.sparseApparentBytes)
        #expect(
            record.allocatedBytes < record.apparentBytes / 100,
            "sparse file allocated \(record.allocatedBytes) is not far below apparent \(record.apparentBytes)"
        )
        // And the flag that lets the inspector explain the surprise without a
        // second stat.
        #expect(record.flags & UInt16(NodeFlag.FLAG_APPARENT_EXCEEDS_ALLOCATED) != 0)
    }

    @Test("the second name for one inode adds exactly zero bytes")
    func hardlinkAddsNothing() throws {
        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()

        let first = try #require(walk.record(at: fixture.manifest.hardlinkFirst))
        let second = try #require(walk.record(at: fixture.manifest.hardlinkSecond))

        // Exactly zero, not approximately zero. §3: count the blocks the first
        // time you see an inode, zero thereafter.
        #expect(second.allocatedBytes == 0)
        #expect(second.isHardlinkDeduped)
        #expect(second.rawAllocatedBytes == first.allocatedBytes)
        #expect(second.linkCount == 2)

        #expect(first.allocatedBytes == fixture.manifest.hardlinkBytes)
        #expect(!first.isHardlinkDeduped)

        #expect(walk.hardlinksDeduped == 1)
        #expect(walk.hardlinkDedupedBytes == first.allocatedBytes)

        // The whole point, stated as the sum: the pair contributes one file's
        // worth of bytes, not two.
        let pairTotal = first.allocatedBytes + second.allocatedBytes
        #expect(pairTotal == fixture.manifest.hardlinkBytes)
    }

    @Test("a symlink to a 1 GiB file counts as the link, not as the file")
    func symlinkCountsAsItself() throws {
        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()
        let record = try #require(walk.record(at: fixture.manifest.symlink))

        #expect(record.isSymlink)
        // §8: lstat, never follow; count the link itself (~0 bytes). A walker
        // that followed this one would add a gigabyte of apparent size and a
        // second copy of whatever the target's blocks are.
        #expect(record.allocatedBytes < 4096, "symlink contributed \(record.allocatedBytes) bytes")
        #expect(record.apparentBytes < 4096)
    }

    @Test("a directory the walk is refused contributes nothing and is counted as denied")
    func deniedDirectoryIsCountedNotFatal() throws {
        try #require(!runningAsRoot, "mode 000 does not apply to root; this invariant cannot hold in a root test run")

        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()

        // Exactly one denied directory in this tree.
        #expect(walk.denied == 1)

        let directory = try #require(walk.record(at: fixture.manifest.deniedDirectory))
        #expect(directory.isDirectory)
        #expect(directory.isAccessDenied, "the refusal must be recorded on the node, so the UI can explain the gap")

        // The subtree contributes nothing: its child is real and its bytes are
        // unknown. §6: that shortfall is what `hidden space` is made of, and it
        // must be visible rather than silently zero.
        #expect(walk.subtreeAllocatedBytes(under: fixture.manifest.deniedDirectory) == 0)
        #expect(walk.record(at: fixture.manifest.deniedChild) == nil, "the unreachable child must not appear")
        // The bytes that are missing are real, so the test knows what was lost.
        #expect(fixture.manifest.deniedChildBytes > 0)

        // And the walk finished anyway. EPERM is counted, never fatal.
        #expect(walk.entries > 20000)
    }

    @Test("a small file allocates more than it apparently is")
    func smallFilesRoundUpToABlock() throws {
        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()

        #expect(!fixture.manifest.smallFiles.isEmpty)
        for small in fixture.manifest.smallFiles {
            let record = try #require(walk.record(at: small.path))
            #expect(record.apparentBytes == small.apparentBytes)
            // §2, the ~/.zshrc case: 1,009 apparent against 4,096 allocated.
            // "for small files allocated is LARGER than apparent, so neither
            // number dominates" — which is why the scanner cannot pick whichever
            // is bigger or smaller and call it a policy.
            #expect(
                record.allocatedBytes > record.apparentBytes,
                "\(small.path): allocated \(record.allocatedBytes) should exceed apparent \(record.apparentBytes)"
            )
            #expect(record.allocatedBytes % 4096 == 0)
        }
    }

    @Test("unicode names round-trip byte for byte and are not normalized")
    func unicodeNamesAreByteExact() throws {
        let fixture = SharedFixture.shared

        // Read through the raw-bytes API, because that is the only place the
        // property is actually observable: Swift Strings compare NFC and NFD
        // spellings as EQUAL, so a String-level assertion would pass against a
        // scanner that normalized every name it read.
        for (directory, expected) in [
            (fixture.absolute("unicode/nfc"), fixture.manifest.unicodeNFCNameBytes),
            (fixture.absolute("unicode/nfd"), fixture.manifest.unicodeNFDNameBytes),
        ] {
            let stream = try DirectoryStream(path: directory)
            defer { stream.closeStream() }
            var found: [[UInt8]] = []
            while let name = stream.nextEntryNameBytes() { found.append(name) }
            #expect(found == [expected], "\(directory) returned \(found) rather than the bytes that were written")
        }

        // The two spellings really are different byte sequences, so the test
        // above is not comparing something with itself.
        #expect(fixture.manifest.unicodeNFCNameBytes != fixture.manifest.unicodeNFDNameBytes)
        #expect(fixture.manifest.unicodeNFCNameBytes.count == 5)
        #expect(fixture.manifest.unicodeNFDNameBytes.count == 6)
        // And as Swift Strings they are equal, which is the trap this whole
        // test exists to stay clear of.
        #expect(
            String(decoding: fixture.manifest.unicodeNFCNameBytes, as: UTF8.self)
                == String(decoding: fixture.manifest.unicodeNFDNameBytes, as: UTF8.self)
        )
    }

    @Test("a 64-level path is walked to the bottom without recursion")
    func deepPathCompletes() throws {
        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()

        let leaf = try #require(
            walk.record(at: fixture.manifest.deepLeaf),
            "the leaf 64 levels down was never reached"
        )
        // deep/ is depth 1, so the leaf sits at deepLevels + 2.
        #expect(leaf.depth == fixture.manifest.deepLevels + 2)
        #expect(!leaf.isDirectory)
    }

    @Test("a 20,000-entry flat directory is enumerated completely")
    func flatDirectoryCompletes() throws {
        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()

        let flatPrefix = fixture.manifest.flatDirectory + "/"
        let flatRecords = walk.records.filter { $0.path.hasPrefix(flatPrefix) }
        // snapshot-format.md makes childCount a u32 because "flat directories
        // with more than 65,535 entries are ordinary". 20,000 does not reach
        // that ceiling; what it proves is that nothing in the walk paginates,
        // truncates or silently gives up part-way through a large directory.
        #expect(flatRecords.count == fixture.manifest.flatEntryCount)

        // Every name distinct, so no entry was returned twice by a batching bug.
        #expect(Set(flatRecords.map(\.path)).count == fixture.manifest.flatEntryCount)
    }

    @Test("an APFS-compressed file reports a larger apparent size than allocated")
    func compressedFileApparentExceedsAllocated() throws {
        // §2 measured /bin/zsh at 1,361,216 apparent against 753,664
        // allocated. This is the third of the three size failure modes and the
        // only one that cannot be built into a fixture — compression is applied
        // by the system installer, not by a syscall a test can call.
        let path = "/bin/zsh"
        try #require(lstatOf(path) != nil, "\(path) is absent on this machine; skipping the compressed-file check")
        let status = try #require(lstatOf(path))

        let apparent = Int64(status.st_size)
        let allocated = Int64(status.st_blocks) * 512
        #expect(
            apparent > allocated,
            "\(path) reports apparent \(apparent) and allocated \(allocated); it does not look compressed on this machine"
        )
        // And allocated is still the number to draw: the file really does
        // occupy that much of the disk.
        #expect(allocated > 0)
    }

    @Test("a directory contributes zero bytes of its own metadata")
    func directoriesContributeZero() throws {
        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()

        // Orchestrator ruling, end of Phase 1, from this agent's own M0 forward
        // hazard. Before the ruling this held on APFS by COINCIDENCE, because
        // APFS reports st_blocks = 0 for directories. It is a rule now, which
        // means it must hold on a filesystem where directories carry real
        // blocks too — so this asserts the walker's arithmetic, not what this
        // machine's filesystem happens to report.
        let directories = walk.records.filter(\.isDirectory)
        #expect(directories.count > 1, "the fixture should contain many directories")
        for directory in directories {
            #expect(directory.allocatedBytes == 0, "\(directory.path) contributed \(directory.allocatedBytes)")
            #expect(directory.rawAllocatedBytes == 0, "\(directory.path) raw-contributed \(directory.rawAllocatedBytes)")
        }

        // The root is a directory like any other, and it is the one most likely
        // to get special-cased back into counting something.
        let root = try #require(walk.record(at: ""))
        #expect(root.isDirectory)
        #expect(root.allocatedBytes == 0)

        // The same rule stated the other way round: the total is exactly the
        // non-directories.
        let nonDirectoryTotal = walk.records
            .filter { !$0.isDirectory }
            .reduce(Int64(0)) { $0 + $1.allocatedBytes }
        #expect(nonDirectoryTotal == walk.attributedBytes)
    }

    @Test("a symlink to a directory is counted as a link and never descended")
    func symlinkToDirectoryIsNotFollowed() throws {
        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()

        let record = try #require(walk.record(at: fixture.manifest.symlinkToDirectory))
        #expect(record.isSymlink)
        #expect(!record.isDirectory)
        #expect(record.allocatedBytes < 4096)

        // The point of this case: `deep` is 64 levels of real subtree. A walker
        // that followed the link would report all of it a second time under a
        // second name, and no total would look obviously wrong.
        let throughTheLink = walk.records.filter {
            $0.path.hasPrefix(fixture.manifest.symlinkToDirectory + "/")
        }
        #expect(throughTheLink.isEmpty, "the walk descended through a symlink into \(throughTheLink.count) entries")
    }

    @Test("the walk's own totals add up to the sum of its records")
    func totalsReconcileWithRecords() throws {
        let fixture = SharedFixture.shared
        let walk = try fixture.walkResult()

        // The reconciliation habit, at the smallest scale it can be practised.
        // If the running total and the records ever disagree, every larger
        // reconciliation built on this walker is meaningless.
        let summed = walk.records.reduce(Int64(0)) { $0 + $1.allocatedBytes }
        #expect(summed == walk.attributedBytes)

        // Counters against records, likewise.
        #expect(walk.records.count == walk.entries + 1, "records should be every entry plus the root")
        #expect(walk.records.filter(\.isSymlink).count == walk.symlinks)
    }
}
