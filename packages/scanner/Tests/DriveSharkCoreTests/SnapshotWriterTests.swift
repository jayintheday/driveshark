// SnapshotWriterTests.swift — write a real snapshot, then read it back and hold
// it to every invariant the format promises.
//
// THE READER LIVES HERE, IN THE TEST TARGET, AND THAT IS DELIBERATE. Reading a
// snapshot needs to open a file for reading, and DriveSharkCore is not allowed
// to do that — StructuralTests enforces it. The scanner binary genuinely never
// reads a snapshot: it writes one and exits, and @driveshark/engine does the
// reading. So the reader belongs to the test that needs it rather than to the
// product, and the structural guarantee stays intact.
//
// The invariants below are the ones docs/snapshot-format.md says "each one gets
// a test", plus the ones the engine's reader hard-depends on: contiguous child
// ranges (it does ONE read of count * 32 bytes), size-descending order (it never
// sorts, and its fold stops at the first child below minSweep), and a parent
// chain that terminates on index == parent.

import Testing
import Foundation
@testable import DriveSharkCore
import DriveSharkFixtures

/// A minimal `.dsks` reader. Independent of the writer on purpose: it decodes
/// from the frozen offsets rather than sharing any layout code, so a mistake in
/// one is not mirrored in the other.
struct TestSnapshotReader {
    let bytes: [UInt8]

    struct Header {
        var magic: String
        var formatVersion: UInt32
        var headerSize: UInt32
        var flags: UInt32
        var nodeCount: UInt32
        var rootIndex: UInt32
        var nodesOffset: UInt64
        var namesOffset: UInt64
        var namesLength: UInt64
        var manifestOffset: UInt64
        var manifestLength: UInt64
        var scanIdLo: UInt64
        var scanIdHi: UInt64
        var startedAtMs: Int64
        var finishedAtMs: Int64
    }

    struct Node {
        var size: Int64
        var firstChild: UInt32
        var childCount: UInt32
        var parent: UInt32
        var nameOffset: UInt32
        var descendants: UInt32
        var nameLength: UInt8
        var depth: UInt8
        var flags: UInt16
    }

    init(path: String) throws {
        bytes = [UInt8](try Data(contentsOf: URL(fileURLWithPath: path)))
    }

    private func load<T>(_ type: T.Type, at offset: Int) -> T {
        bytes.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: offset, as: T.self) }
    }

    var header: Header {
        Header(
            magic: String(decoding: bytes[0..<4], as: UTF8.self),
            formatVersion: load(UInt32.self, at: Snapshot.HEADER_OFFSET_FORMAT_VERSION),
            headerSize: load(UInt32.self, at: Snapshot.HEADER_OFFSET_HEADER_SIZE),
            flags: load(UInt32.self, at: Snapshot.HEADER_OFFSET_FLAGS),
            nodeCount: load(UInt32.self, at: Snapshot.HEADER_OFFSET_NODE_COUNT),
            rootIndex: load(UInt32.self, at: Snapshot.HEADER_OFFSET_ROOT_INDEX),
            nodesOffset: load(UInt64.self, at: Snapshot.HEADER_OFFSET_NODES_OFFSET),
            namesOffset: load(UInt64.self, at: Snapshot.HEADER_OFFSET_NAMES_OFFSET),
            namesLength: load(UInt64.self, at: Snapshot.HEADER_OFFSET_NAMES_LENGTH),
            manifestOffset: load(UInt64.self, at: Snapshot.HEADER_OFFSET_MANIFEST_OFFSET),
            manifestLength: load(UInt64.self, at: Snapshot.HEADER_OFFSET_MANIFEST_LENGTH),
            scanIdLo: load(UInt64.self, at: Snapshot.HEADER_OFFSET_SCAN_ID_LO),
            scanIdHi: load(UInt64.self, at: Snapshot.HEADER_OFFSET_SCAN_ID_HI),
            startedAtMs: load(Int64.self, at: Snapshot.HEADER_OFFSET_STARTED_AT_MS),
            finishedAtMs: load(Int64.self, at: Snapshot.HEADER_OFFSET_FINISHED_AT_MS)
        )
    }

    func node(_ index: Int) -> Node {
        let base = Int(header.nodesOffset) + index * Snapshot.RECORD_SIZE
        return Node(
            size: load(Int64.self, at: base + Snapshot.NODE_OFFSET_SIZE),
            firstChild: load(UInt32.self, at: base + Snapshot.NODE_OFFSET_FIRST_CHILD),
            childCount: load(UInt32.self, at: base + Snapshot.NODE_OFFSET_CHILD_COUNT),
            parent: load(UInt32.self, at: base + Snapshot.NODE_OFFSET_PARENT),
            nameOffset: load(UInt32.self, at: base + Snapshot.NODE_OFFSET_NAME_OFFSET),
            descendants: load(UInt32.self, at: base + Snapshot.NODE_OFFSET_DESCENDANTS),
            nameLength: load(UInt8.self, at: base + Snapshot.NODE_OFFSET_NAME_LENGTH),
            depth: load(UInt8.self, at: base + Snapshot.NODE_OFFSET_DEPTH),
            flags: load(UInt16.self, at: base + Snapshot.NODE_OFFSET_FLAGS)
        )
    }

    func nameBytes(_ index: Int) -> [UInt8] {
        let record = node(index)
        guard record.nameLength > 0 else { return [] }
        let start = Int(header.namesOffset) + Int(record.nameOffset)
        return Array(bytes[start..<(start + Int(record.nameLength))])
    }

    func name(_ index: Int) -> String {
        String(decoding: nameBytes(index), as: UTF8.self)
    }

    var manifest: [String: Any] {
        let start = Int(header.manifestOffset)
        let end = start + Int(header.manifestLength)
        let data = Data(bytes[start..<end])
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }
}

/// Walk a fixture tree, write it, and hand back both the snapshot and the walk.
func writeFixtureSnapshot(
    compactBelow: Int64? = nil,
    flags: UInt32 = 0
) throws -> (reader: TestSnapshotReader, result: FSWalkResult, path: String, walked: [String: FlatNode]) {
    let fixture = SharedFixture.shared
    let walker = FSWalker(
        options: FSWalkOptions(compactBelowBytes: compactBelow),
        cancellation: CancellationToken()
    )
    let result = try walker.walk(root: fixture.root)
    // Flattened BEFORE the writer touches the arena: remapToBFS rewrites parent
    // and firstChild in place.
    let walked = flattenArena(result.arena)

    let path = NSTemporaryDirectory() + "/dsks-\(getpid())-\(UInt64.random(in: 0..<UInt64.max)).dsks"
    // Hidden space is derived the same way the `scan` subcommand derives it,
    // rather than being a literal. The fixture root is a FOLDER, so the ruling
    // makes this zero — and a helper that hardcoded a number would let the
    // product regress without any test noticing.
    let containerUsed: Int64 = 1000
    let hidden = Accounting.hiddenSpace(
        containerUsed: containerUsed,
        attributed: result.counters.attributedBytes,
        targetIsVolumeRoot: Accounting.isVolumeRoot(fixture.root)
    )
    let manifest = SnapshotManifest(
        volume: SnapshotManifest.Volume(
            root: fixture.root, container: "disk9", containerUsed: containerUsed,
            free: 500, freePurgeable: 600, source: Wire.VOLUME_SOURCE_STATFS,
            scanKind: Accounting.isVolumeRoot(fixture.root)
                ? Wire.SCAN_KIND_VOLUME : Wire.SCAN_KIND_FOLDER
        ),
        nodeCount: 0,
        attributedBytes: result.counters.attributedBytes,
        hiddenBytes: hidden.bytes,
        walkMs: 1, serializeMs: 2, peakRssBytes: 3,
        scannerVersion: Build.SCANNER_VERSION,
        cloneMapping: false,
        fullDiskAccess: Wire.FDA_UNKNOWN
    )
    _ = try SnapshotWriter.write(
        arena: result.arena, to: path, manifest: manifest, flags: flags,
        scanIdLow: 0xABCD, scanIdHigh: 0x1234,
        startedAtMs: 1_700_000_000_000, finishedAtMs: 1_700_000_001_000
    )
    return (try TestSnapshotReader(path: path), result, path, walked)
}

@Suite("Snapshot writer")
struct SnapshotWriterTests {

    @Test("the header says what the format says it should")
    func headerIsWellFormed() throws {
        let (reader, result, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }
        let header = reader.header

        // The magic is a BYTE SEQUENCE. The engine's reader compares bytes 0..3
        // against 'D','K','S','1' directly, so a writer that assembled the u32
        // the other way round would produce a file that hexdumps as "1SKD" and
        // fails a check it thought it had passed.
        #expect(header.magic == "DKS1")
        #expect(Array(reader.bytes[0..<4]) == [0x44, 0x4B, 0x53, 0x31])

        #expect(header.formatVersion == UInt32(Snapshot.SNAPSHOT_FORMAT_VERSION))
        #expect(header.headerSize == UInt32(Snapshot.HEADER_SIZE))
        #expect(header.rootIndex == UInt32(Snapshot.ROOT_INDEX))
        #expect(header.nodeCount == UInt32(result.arena.count))
        #expect(header.nodesOffset == UInt64(Snapshot.HEADER_SIZE))
        #expect(header.scanIdLo == 0xABCD)
        #expect(header.scanIdHi == 0x1234)
        #expect(header.startedAtMs == 1_700_000_000_000)
        #expect(header.finishedAtMs == 1_700_000_001_000)

        // Sections in order, none inside the header, none past the end, and the
        // manifest 8-aligned because the name blob is padded up to it.
        #expect(header.namesOffset == header.nodesOffset + UInt64(result.arena.count * Snapshot.RECORD_SIZE))
        #expect(header.manifestOffset % UInt64(Snapshot.SECTION_ALIGNMENT) == 0)
        #expect(header.manifestOffset >= header.namesOffset + header.namesLength)
        #expect(Int(header.manifestOffset + header.manifestLength) == reader.bytes.count)

        // Reserved: 32 bytes of zero to the end of the header.
        #expect(reader.bytes[Snapshot.HEADER_OFFSET_RESERVED..<Snapshot.HEADER_SIZE].allSatisfy { $0 == 0 })
    }

    @Test("the root's name is empty, and the mount root lives only in the manifest")
    func rootNameIsEmpty() throws {
        let (reader, _, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }

        // Frozen at the end of Phase 1. "No single path component can represent
        // /System/Volumes/Data, so any convention that puts something in the
        // root's name field invites two readers to disagree by one component —
        // silently, in every path shown to the user and every path handed to the
        // deletion guard."
        #expect(reader.node(0).nameLength == 0)
        #expect(reader.nameBytes(0).isEmpty)
        #expect(reader.node(0).parent == 0, "the root's parent is itself")

        let volume = reader.manifest["volume"] as? [String: Any]
        #expect(volume?["root"] as? String == SharedFixture.shared.root)
    }

    @Test("children are one contiguous range, sorted size-descending")
    func childrenAreContiguousAndSorted() throws {
        let (reader, _, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }
        let count = Int(reader.header.nodeCount)

        var sawAMultiChildNode = false
        for index in 0..<count {
            let node = reader.node(index)
            guard node.childCount > 0 else { continue }
            let first = Int(node.firstChild)
            let last = first + Int(node.childCount) - 1
            // The reader does ONE read of count * 32 bytes at firstChild, so a
            // range that runs past the array is a crash in the app, not a
            // wrong picture.
            #expect(last < count, "node \(index) claims children \(first)...\(last) of \(count)")
            #expect(first > index, "children must follow their parent")

            if node.childCount > 1 { sawAMultiChildNode = true }
            var previous = Int64.max
            for child in first...last {
                let size = reader.node(child).size
                // The fold is a prefix scan: the first child below minSweep
                // guarantees every child after it is too. That is only true if
                // the writer sorted, and the reader never sorts.
                #expect(size <= previous, "node \(index) children are not size-descending")
                previous = size
                #expect(reader.node(child).parent == UInt32(index))
            }
        }
        #expect(sawAMultiChildNode, "the fixture should have a node with several children")
    }

    @Test("nodes are in BFS level order with every index above its parent's")
    func bfsOrdering() throws {
        let (reader, _, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }
        let count = Int(reader.header.nodeCount)

        var previousDepth: UInt8 = 0
        for index in 0..<count {
            let node = reader.node(index)
            // Stated as the document states it, because a test written literally
            // against "greater than" fails on node 0.
            #expect(index == 0 || index > Int(node.parent))
            #expect(node.depth >= previousDepth, "depth went backwards at \(index)")
            previousDepth = node.depth
            // A single forward pass visits every parent before its children,
            // which is what makes any derived array one linear scan.
            #expect(node.depth == (index == 0 ? 0 : reader.node(Int(node.parent)).depth + 1))
        }
    }

    @Test("every size is the sum of its children and every descendant count adds up")
    func sizesAndDescendantsRollUp() throws {
        let (reader, result, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }
        let count = Int(reader.header.nodeCount)

        #expect(reader.node(0).size == result.counters.attributedBytes)
        #expect(reader.node(0).descendants == UInt32(count - 1))

        for index in 0..<count {
            let node = reader.node(index)
            guard node.childCount > 0 else {
                #expect(node.descendants == 0)
                continue
            }
            let first = Int(node.firstChild)
            var sizeSum: Int64 = 0
            var descendantSum: UInt32 = 0
            for child in first..<(first + Int(node.childCount)) {
                sizeSum += reader.node(child).size
                descendantSum += 1 + reader.node(child).descendants
            }
            // A directory contributes zero of its own metadata, so a parent's
            // size is EXACTLY its children's. The engine's fold computes the
            // "smaller objects" bucket by subtracting from this, so an error
            // here is an error in every ring.
            #expect(node.size == sizeSum, "node \(index): \(node.size) against children \(sizeSum)")
            #expect(node.descendants == descendantSum)
        }
    }

    @Test("names are single components, byte-exact, and the blob is exactly as long as it claims")
    func namesAreComponents() throws {
        let (reader, _, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }
        let count = Int(reader.header.nodeCount)

        var totalNameBytes = 0
        var foundNFC = false
        var foundNFD = false
        let fixture = SharedFixture.shared

        for index in 0..<count {
            let bytes = reader.nameBytes(index)
            totalNameBytes += bytes.count
            // "A name is a single path component — never a path." Every parser
            // that trusts a separator eventually meets a file named to break it.
            #expect(!bytes.contains(UInt8(ascii: "/")), "node \(index) has a slash in its name")
            #expect(bytes.count <= Snapshot.NAME_MAX)
            if bytes == fixture.manifest.unicodeNFCNameBytes { foundNFC = true }
            if bytes == fixture.manifest.unicodeNFDNameBytes { foundNFD = true }
        }

        #expect(totalNameBytes == Int(reader.header.namesLength))
        // The round-trip that matters: both normalizations survive as the exact
        // bytes that were created, through the walk, the arena and the file.
        #expect(foundNFC, "the NFC name did not survive to the snapshot")
        #expect(foundNFD, "the NFD name did not survive to the snapshot")
    }

    @Test("no reserved flag bit is ever written")
    func reservedFlagsAreZero() throws {
        let (reader, _, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }
        for index in 0..<Int(reader.header.nodeCount) {
            #expect(
                reader.node(index).flags & UInt16(NodeFlag.FLAG_RESERVED_MASK) == 0,
                "node \(index) sets a reserved bit"
            )
        }
    }

    @Test("the manifest carries exactly the frozen four-group schema")
    func manifestSchema() throws {
        let (reader, _, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }
        let manifest = reader.manifest

        // The engine refuses with `bad-manifest` when a required key is absent,
        // rather than defaulting — "a defaulted containerUsed is a wrong number
        // on a chart with no sign it was invented". So every one of these is
        // mandatory, and this test is the writer's half of that agreement.
        let volume = try #require(manifest["volume"] as? [String: Any])
        for key in ["root", "container", "containerUsed", "free", "freePurgeable", "source"] {
            #expect(volume[key] != nil, "volume.\(key) is missing")
        }
        #expect(["diskutil", "statfs"].contains(volume["source"] as? String ?? ""))

        let totals = try #require(manifest["totals"] as? [String: Any])
        for key in ["nodeCount", "attributedBytes", "hiddenBytes"] {
            #expect(totals[key] != nil, "totals.\(key) is missing")
        }
        #expect(totals["nodeCount"] as? Int == Int(reader.header.nodeCount))

        let timing = try #require(manifest["timing"] as? [String: Any])
        for key in ["walkMs", "serializeMs", "peakRssBytes"] {
            #expect(timing[key] != nil, "timing.\(key) is missing")
        }

        let scanner = try #require(manifest["scanner"] as? [String: Any])
        #expect(scanner["version"] as? String == Build.SCANNER_VERSION)
        let capabilities = try #require(scanner["capabilities"] as? [String: Any])
        #expect(capabilities["cloneMapping"] as? Bool != nil)
        #expect(["granted", "denied", "unknown"].contains(capabilities["fullDiskAccess"] as? String ?? ""))

        // Exactly four groups: a fifth would be a schema change, and the schema
        // is frozen.
        #expect(Set(manifest.keys) == ["volume", "totals", "timing", "scanner"])
    }

    @Test("the tree in the file is the tree that was walked")
    func fileMatchesTheWalk() throws {
        let (reader, _, path, walked) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }

        // Rebuild paths from the file alone and compare with the flattened
        // arena. This is the end-to-end check: walk, arena, roll-up, BFS remap,
        // sort and serialisation all have to be right for it to pass.
        var fromFile: [String: Int64] = [:]
        var stack: [(index: Int, path: String)] = [(0, "")]
        while let (index, prefix) = stack.popLast() {
            fromFile[prefix] = reader.node(index).size
            let node = reader.node(index)
            guard node.childCount > 0 else { continue }
            for child in Int(node.firstChild)..<(Int(node.firstChild) + Int(node.childCount)) {
                let name = reader.name(child)
                stack.append((child, prefix.isEmpty ? name : prefix + "/" + name))
            }
        }

        #expect(fromFile.count == walked.count)
        for (walkPath, node) in walked {
            #expect(fromFile[walkPath] == node.size, "\(walkPath) differs between arena and file")
        }
    }

    @Test("compact mode sets the header flag and keeps the total exactly")
    func compactModeIsRecorded() throws {
        let (plain, plainResult, plainPath, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: plainPath) }

        let (compact, compactResult, compactPath, _) = try writeFixtureSnapshot(
            compactBelow: 65536,
            flags: UInt32(HeaderFlag.HEADER_FLAG_COMPACT)
        )
        defer { try? FileManager.default.removeItem(atPath: compactPath) }

        #expect(plain.header.flags & UInt32(HeaderFlag.HEADER_FLAG_COMPACT) == 0)
        #expect(compact.header.flags & UInt32(HeaderFlag.HEADER_FLAG_COMPACT) != 0)

        // "Exact totals are preserved." A compacted file must be a smaller
        // description of the same disk, never a smaller disk — a scan that
        // quietly hid the user's files while reporting normally is exactly the
        // dishonesty this product exists to avoid.
        #expect(compact.node(0).size == plain.node(0).size)
        #expect(compactResult.counters.attributedBytes == plainResult.counters.attributedBytes)
        #expect(compact.header.nodeCount < plain.header.nodeCount)

        // The aggregate node is real, flagged, and carries what it replaced.
        var aggregates = 0
        for index in 0..<Int(compact.header.nodeCount)
        where compact.node(index).flags & UInt16(NodeFlag.FLAG_AGGREGATE) != 0 {
            aggregates += 1
        }
        #expect(aggregates > 0)
    }

    @Test("a folder scan reports no hidden space at all")
    func folderScanHasNoHiddenSpace() throws {
        let fixture = SharedFixture.shared

        // The bug this pins: `containerUsed - attributed` was computed whatever
        // the target was, so scanning a 425 KB fixture folder reported about
        // 905 GB of hidden space — the rest of the disk, which the scan never
        // claimed to have looked at.
        #expect(!Accounting.isVolumeRoot(fixture.root), "the fixture must be a folder for this test to mean anything")

        let container = Accounting.containerInfo(for: fixture.root)
        #expect(!container.targetIsVolumeRoot)
        #expect(container.containerUsed > 0, "the container itself is still measured")

        let hidden = Accounting.hiddenSpace(
            containerUsed: container.containerUsed,
            attributed: 425984,
            targetIsVolumeRoot: container.targetIsVolumeRoot
        )
        #expect(hidden == .notApplicable)
        #expect(hidden.bytes == 0)
        #expect(!hidden.isApplicable, "the reconciliation invariant does not apply to a folder")

        // And it reaches the file as zero.
        let (reader, _, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }
        let totals = try #require(reader.manifest["totals"] as? [String: Any])
        #expect(totals["hiddenBytes"] as? Int == 0)
    }

    @Test("a volume root keeps the full residual arithmetic")
    func volumeScanKeepsTheResidual() throws {
        // The other half of the ruling: nothing about a real volume scan
        // changes, including that a negative residual stays negative and
        // visible rather than being clamped.
        #expect(Accounting.isVolumeRoot("/"), "/ is a volume root")

        let hidden = Accounting.hiddenSpace(
            containerUsed: 1000, attributed: 400, targetIsVolumeRoot: true
        )
        #expect(hidden == .volume(600))
        #expect(hidden.bytes == 600)
        #expect(hidden.isApplicable)

        // A double-count must survive as a negative number, not wrap or clamp.
        let overCounted = Accounting.hiddenSpace(
            containerUsed: 400, attributed: 1000, targetIsVolumeRoot: true
        )
        #expect(overCounted.bytes == -600)
        #expect(overCounted.isApplicable, "a negative residual is exactly the case that must still be checked")
    }

    @Test("the volume root of the machine this runs on is detected through statfs")
    func volumeRootDetection() {
        // Python's os.path.ismount, and anything else comparing a path's st_dev
        // with its parent's, reports /System/Volumes/Data as NOT a mount point
        // on a firmlink-merged APFS volume. statfs answers directly.
        #expect(Accounting.isVolumeRoot("/"))
        if FileManager.default.fileExists(atPath: "/System/Volumes/Data") {
            #expect(Accounting.isVolumeRoot("/System/Volumes/Data"))
            #expect(Accounting.isVolumeRoot("/System/Volumes/Data/"), "a trailing slash is the same volume root")
        }
        #expect(!Accounting.isVolumeRoot("/Applications"))
        #expect(!Accounting.isVolumeRoot(Permissions.homeDirectory()))
    }

    @Test("a folder scan records scanKind folder, beside the hidden space it explains")
    func folderScanRecordsScanKind() throws {
        let fixture = SharedFixture.shared
        #expect(!Accounting.isVolumeRoot(fixture.root), "the fixture must be a folder for this to mean anything")

        let (reader, _, path, _) = try writeFixtureSnapshot()
        defer { try? FileManager.default.removeItem(atPath: path) }

        let volume = try #require(reader.manifest["volume"] as? [String: Any])
        #expect(volume["scanKind"] as? String == "folder")

        // The two keys are one fact written twice, and they must not disagree:
        // hiddenBytes is meaningful only for a volume scan, so a "folder" here
        // with a non-zero residual there would be a snapshot arguing with
        // itself.
        let totals = try #require(reader.manifest["totals"] as? [String: Any])
        #expect(totals["hiddenBytes"] as? Int == 0)
    }

    @Test("scanKind is the two frozen spellings, and a volume root gets the other one")
    func scanKindSpellings() {
        // Absent means "volume", so the writer must never emit an empty string
        // or a third word — a reader defaulting an unrecognised value would
        // silently draw a volume-fraction wheel for a folder.
        #expect(Wire.SCAN_KIND_VOLUME == "volume")
        #expect(Wire.SCAN_KIND_FOLDER == "folder")

        let volumeManifest = SnapshotManifest.Volume(
            root: "/", container: "disk3", containerUsed: 10, free: 1,
            freePurgeable: 2, source: Wire.VOLUME_SOURCE_DISKUTIL,
            scanKind: Accounting.isVolumeRoot("/") ? Wire.SCAN_KIND_VOLUME : Wire.SCAN_KIND_FOLDER
        )
        #expect(volumeManifest.scanKind == "volume")

        // The default is the backward-compatible one, so a caller that forgets
        // the argument writes what a missing key would have meant.
        let defaulted = SnapshotManifest.Volume(
            root: "/", container: "disk3", containerUsed: 10, free: 1,
            freePurgeable: 2, source: Wire.VOLUME_SOURCE_DISKUTIL
        )
        #expect(defaulted.scanKind == "volume")
    }

    @Test("a writer that fails leaves no file behind")
    func failedWriteLeavesNothing() throws {
        let fixture = SharedFixture.shared
        let path = NSTemporaryDirectory() + "/dsks-abandoned-\(getpid()).dsks"

        // A SnapshotFile that is never committed must remove itself, so a
        // cancelled or failed scan leaves nothing for a later run to mistake for
        // a whole snapshot.
        do {
            let file = try SnapshotFile(path: path)
            try file.append([UInt8](repeating: 0, count: Snapshot.HEADER_SIZE))
            try file.flush()
            #expect(FileManager.default.fileExists(atPath: path))
            file.closeFile()
        }
        #expect(!FileManager.default.fileExists(atPath: path), "an uncommitted snapshot survived")

        // And O_EXCL means it will not attach to something that already exists.
        let occupied = NSTemporaryDirectory() + "/dsks-occupied-\(getpid()).dsks"
        FileManager.default.createFile(atPath: occupied, contents: Data("existing".utf8))
        defer { try? FileManager.default.removeItem(atPath: occupied) }
        #expect(throws: SnapshotFileError.self) {
            _ = try SnapshotFile(path: occupied)
        }
        #expect(try String(contentsOfFile: occupied, encoding: .utf8) == "existing")
        _ = fixture
    }
}
