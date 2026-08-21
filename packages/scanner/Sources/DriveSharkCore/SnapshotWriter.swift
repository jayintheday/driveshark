// SnapshotWriter.swift — walk-order arena to a `.dsks` file.
//
// Four steps, in this order, and the order is the design:
//
//   1. BFS remap. The arena is in walk order; the format is BFS level order.
//   2. Sort each node's children size-descending, which is what makes the
//      reader's fold a prefix scan it can stop early.
//   3. Stream 32-byte records, then the name blob, then the manifest.
//   4. Rewrite the header, once, with a single pwrite at offset 0.
//
// The remap is done IN PLACE, rewriting the arena's `parent` and `firstChild`
// columns to hold new indices as it goes. That is worth the sharp edge — a
// flattened arena must be read before the writer touches it — because the
// alternative is two more UInt32 columns, and at eight million nodes that is
// 64 MB against a 600 MB budget that already holds a 256 MB arena and a 160 MB
// name blob.
//
// The name blob is streamed in BFS order rather than reordered in memory: the
// writer reads scattered from the in-memory blob and writes sequentially to the
// file, so the file gets sibling-adjacent names for the reader's page LRU at no
// memory cost at all.

import Foundation

public struct SnapshotManifest {
    public struct Volume {
        public var root: String
        public var container: String
        public var containerUsed: Int64
        public var free: Int64
        public var freePurgeable: Int64
        /// Exactly "diskutil" or "statfs". The engine's reader refuses anything
        /// else with `bad-manifest`.
        public var source: String
        /// `Wire.SCAN_KIND_VOLUME` or `Wire.SCAN_KIND_FOLDER`. Additive since
        /// Phase 4. Absent means "volume" to a reader of an older snapshot, but
        /// this writer always states it: the scanner already knows which form
        /// ran, and re-deriving it from the root path is a second chance to get
        /// it wrong.
        public var scanKind: String

        public init(
            root: String, container: String, containerUsed: Int64,
            free: Int64, freePurgeable: Int64, source: String,
            scanKind: String = Wire.SCAN_KIND_VOLUME
        ) {
            self.root = root
            self.container = container
            self.containerUsed = containerUsed
            self.free = free
            self.freePurgeable = freePurgeable
            self.source = source
            self.scanKind = scanKind
        }
    }

    public var volume: Volume
    public var nodeCount: Int
    public var attributedBytes: Int64
    /// ZERO for a folder scan, by orchestrator ruling (Phase 3): hidden space
    /// is a volume-scan concept, and a folder's residual against its container
    /// is the rest of the disk rather than anything the scan measured. Build it
    /// from `HiddenSpace.bytes` and the question cannot be got wrong.
    public var hiddenBytes: Int64
    public var walkMs: Int64
    public var serializeMs: Int64
    public var peakRssBytes: Int64
    public var scannerVersion: String
    public var cloneMapping: Bool
    public var fullDiskAccess: String

    public init(
        volume: Volume, nodeCount: Int, attributedBytes: Int64, hiddenBytes: Int64,
        walkMs: Int64, serializeMs: Int64, peakRssBytes: Int64,
        scannerVersion: String, cloneMapping: Bool, fullDiskAccess: String
    ) {
        self.volume = volume
        self.nodeCount = nodeCount
        self.attributedBytes = attributedBytes
        self.hiddenBytes = hiddenBytes
        self.walkMs = walkMs
        self.serializeMs = serializeMs
        self.peakRssBytes = peakRssBytes
        self.scannerVersion = scannerVersion
        self.cloneMapping = cloneMapping
        self.fullDiskAccess = fullDiskAccess
    }

    /// The frozen four-group schema, mirroring the NDJSON messages key for key
    /// so neither side ever invents a name the other lacks
    /// (docs/snapshot-format.md, frozen at the end of Phase 1).
    ///
    /// A missing key makes the reader refuse with `bad-manifest` rather than
    /// default — "a defaulted containerUsed is a wrong number on a chart with no
    /// sign it was invented" — so every key here is mandatory and none may be
    /// omitted when its value happens to be zero.
    public func encoded() -> [UInt8] {
        let value = JSONValue.object([
            ("volume", .object([
                ("root", .string(volume.root)),
                ("container", .string(volume.container)),
                ("containerUsed", .int64(volume.containerUsed)),
                ("free", .int64(volume.free)),
                ("freePurgeable", .int64(volume.freePurgeable)),
                ("source", .string(volume.source)),
                ("scanKind", .string(volume.scanKind)),
            ])),
            ("totals", .object([
                ("nodeCount", .int(nodeCount)),
                ("attributedBytes", .int64(attributedBytes)),
                ("hiddenBytes", .int64(hiddenBytes)),
            ])),
            ("timing", .object([
                ("walkMs", .int64(walkMs)),
                ("serializeMs", .int64(serializeMs)),
                ("peakRssBytes", .int64(peakRssBytes)),
            ])),
            ("scanner", .object([
                ("version", .string(scannerVersion)),
                ("capabilities", .object([
                    ("cloneMapping", .bool(cloneMapping)),
                    ("fullDiskAccess", .string(fullDiskAccess)),
                ])),
            ])),
        ])
        var bytes: [UInt8] = []
        value.encode(into: &bytes)
        return bytes
    }
}

public struct SnapshotWriteResult {
    public let path: String
    public let nodeCount: Int
    public let bytesWritten: Int
}

/// CLOCK_MONOTONIC seconds. Duplicated from the executable's helper because the
/// writer must not depend on the command layer, and a monotonic clock is four
/// lines.
public func monotonicClockSeconds() -> Double {
    var now = timespec()
    clock_gettime(CLOCK_MONOTONIC, &now)
    return Double(now.tv_sec) + Double(now.tv_nsec) / 1e9
}

public enum SnapshotWriter {

    /// Rewrite the arena into BFS level order, sorting each node's children
    /// size-descending, and return the BFS order as old indices.
    ///
    /// MUTATES THE ARENA: `parent` and `firstChild` come out holding NEW
    /// indices. Anything that wants to read the walk-order tree must do so
    /// first.
    public static func remapToBFS(_ arena: NodeArena) -> [UInt32] {
        var order: [UInt32] = []
        order.reserveCapacity(arena.count)
        guard arena.count > 0 else { return order }

        order.append(0)
        arena.parent[0] = 0   // the root's parent is the root

        var scratch: [UInt32] = []
        var head = 0
        while head < order.count {
            let old = order[head]
            let count = arena.childCount[old]
            if count == 0 {
                // firstChild is only valid when childCount > 0; zero it so a
                // reader cannot follow a stale walk-order index.
                arena.firstChild[old] = 0
                head += 1
                continue
            }

            let base = arena.firstChild[old]
            scratch.removeAll(keepingCapacity: true)
            for offset in 0..<count { scratch.append(base + offset) }

            // Size-descending, with the old index as a tiebreak so the sort is
            // total and a run is reproducible given the same walk. The reader
            // never sorts: sorting once here, when the data is already in hand,
            // replaces sorting on every layout, and layout runs on every
            // re-root.
            scratch.sort { left, right in
                let leftSize = arena.size[left]
                let rightSize = arena.size[right]
                if leftSize != rightSize { return leftSize > rightSize }
                return left < right
            }

            // The children's new indices are the positions they are about to
            // occupy in `order`, which is what makes them contiguous — the
            // format's "children occupy one contiguous index range".
            arena.firstChild[old] = UInt32(order.count)
            let parentNewIndex = UInt32(head)
            for child in scratch {
                arena.parent[child] = parentNewIndex
                order.append(child)
            }
            head += 1
        }
        return order
    }

    /// Bytes the file will occupy, for the free-space check.
    public static func estimatedBytes(arena: NodeArena, manifestBytes: Int = 512) -> Int {
        let nodes = arena.count * Snapshot.RECORD_SIZE
        let names = arena.nameBlob.count
        let unpadded = Snapshot.HEADER_SIZE + nodes + names
        let padded = align(unpadded)
        return padded + manifestBytes
    }

    static func align(_ value: Int) -> Int {
        let alignment = Snapshot.SECTION_ALIGNMENT
        let remainder = value % alignment
        return remainder == 0 ? value : value + (alignment - remainder)
    }

    /// Write the snapshot. `manifest` is completed here with the node count.
    public static func write(
        arena: NodeArena,
        to path: String,
        manifest: SnapshotManifest,
        flags: UInt32 = 0,
        scanIdLow: UInt64,
        scanIdHigh: UInt64,
        startedAtMs: Int64,
        finishedAtMs: Int64,
        order precomputedOrder: [UInt32]? = nil,
        serializeStartedAt: Double? = nil
    ) throws -> SnapshotWriteResult {
        let order = precomputedOrder ?? remapToBFS(arena)
        let nodeCount = order.count

        let file = try SnapshotFile(path: path)
        defer { file.closeFile() }

        // 1. A ZEROED header first, because nodeCount, the section offsets and
        //    finishedAtMs are all unknown until the file is otherwise complete —
        //    and because a snapshot whose header was never rewritten then has a
        //    zeroed magic and fails its own check, rather than presenting
        //    plausible offsets into a half-written body.
        try file.append([UInt8](repeating: 0, count: Snapshot.HEADER_SIZE))

        // 2. Node records, in BFS order.
        let nodesOffset = Snapshot.HEADER_SIZE
        var record = [UInt8](repeating: 0, count: Snapshot.RECORD_SIZE)
        var nameCursor: UInt32 = 0
        for newIndex in 0..<nodeCount {
            let old = order[newIndex]
            let length = arena.nameLength[old]

            record.withUnsafeMutableBytes { raw in
                raw.storeBytes(of: arena.size[old].littleEndian, toByteOffset: Snapshot.NODE_OFFSET_SIZE, as: Int64.self)
                raw.storeBytes(of: arena.firstChild[old].littleEndian, toByteOffset: Snapshot.NODE_OFFSET_FIRST_CHILD, as: UInt32.self)
                raw.storeBytes(of: arena.childCount[old].littleEndian, toByteOffset: Snapshot.NODE_OFFSET_CHILD_COUNT, as: UInt32.self)
                raw.storeBytes(of: arena.parent[old].littleEndian, toByteOffset: Snapshot.NODE_OFFSET_PARENT, as: UInt32.self)
                raw.storeBytes(of: nameCursor.littleEndian, toByteOffset: Snapshot.NODE_OFFSET_NAME_OFFSET, as: UInt32.self)
                raw.storeBytes(of: arena.descendants[old].littleEndian, toByteOffset: Snapshot.NODE_OFFSET_DESCENDANTS, as: UInt32.self)
                raw.storeBytes(of: length, toByteOffset: Snapshot.NODE_OFFSET_NAME_LENGTH, as: UInt8.self)
                raw.storeBytes(of: arena.depth[old], toByteOffset: Snapshot.NODE_OFFSET_DEPTH, as: UInt8.self)
                raw.storeBytes(of: arena.flags[old].littleEndian, toByteOffset: Snapshot.NODE_OFFSET_FLAGS, as: UInt16.self)
            }
            try file.append(record)
            nameCursor += UInt32(length)
        }

        // 3. The name blob, in the same BFS order, so siblings' names are
        //    adjacent in the file for the reader's page LRU.
        let namesOffset = nodesOffset + nodeCount * Snapshot.RECORD_SIZE
        let blob = arena.nameBlob
        for newIndex in 0..<nodeCount {
            let old = order[newIndex]
            let length = Int(arena.nameLength[old])
            guard length > 0 else { continue }
            let start = Int(arena.nameOffset[old])
            try file.append(blob[start..<(start + length)])
        }
        let namesLength = Int(nameCursor)

        // 4. Zero-pad the blob up to the manifest's 8-byte boundary.
        let manifestOffset = align(namesOffset + namesLength)
        try file.appendZeros(manifestOffset - (namesOffset + namesLength))

        var completed = manifest
        completed.nodeCount = nodeCount
        // Filled in HERE, at the last moment it can be: the manifest carries
        // its own serialize time, so the number has to be taken immediately
        // before the bytes that contain it are encoded. It therefore covers the
        // BFS remap, the sort, the records and the name blob, and excludes only
        // the 128-byte header rewrite that follows — microseconds.
        //
        // Computing it before `write` was called, which is what the first
        // version did, measured the remap ALONE and under-reported by about
        // 40%. `done.serializeMs` measures to completion, so the two disagreed
        // about the same scan.
        if let serializeStartedAt {
            completed.serializeMs = Int64((monotonicClockSeconds() - serializeStartedAt) * 1000)
        }
        let manifestBytes = completed.encoded()
        try file.append(manifestBytes)

        // 5. The real header, one pwrite at offset 0.
        let header = makeHeader(
            flags: flags,
            nodeCount: nodeCount,
            nodesOffset: nodesOffset,
            namesOffset: namesOffset,
            namesLength: namesLength,
            manifestOffset: manifestOffset,
            manifestLength: manifestBytes.count,
            scanIdLow: scanIdLow,
            scanIdHigh: scanIdHigh,
            startedAtMs: startedAtMs,
            finishedAtMs: finishedAtMs
        )
        try file.rewriteHeader(header)
        try file.commit()

        return SnapshotWriteResult(path: path, nodeCount: nodeCount, bytesWritten: file.bytesWritten)
    }

    static func makeHeader(
        flags: UInt32,
        nodeCount: Int,
        nodesOffset: Int,
        namesOffset: Int,
        namesLength: Int,
        manifestOffset: Int,
        manifestLength: Int,
        scanIdLow: UInt64,
        scanIdHigh: UInt64,
        startedAtMs: Int64,
        finishedAtMs: Int64
    ) -> [UInt8] {
        var header = [UInt8](repeating: 0, count: Snapshot.HEADER_SIZE)
        header.withUnsafeMutableBytes { raw in
            // THE MAGIC IS A BYTE SEQUENCE, not a word. The engine's reader
            // compares bytes 0..3 against 'D','K','S','1' directly, so writing
            // the u32 the other way round would produce a file that hexdumps as
            // "1SKD" and fails a check the writer thought it had passed.
            for (index, character) in Snapshot.MAGIC_BYTES.utf8.enumerated() {
                raw.storeBytes(of: character, toByteOffset: Snapshot.HEADER_OFFSET_MAGIC + index, as: UInt8.self)
            }
            raw.storeBytes(of: UInt32(Snapshot.SNAPSHOT_FORMAT_VERSION).littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_FORMAT_VERSION, as: UInt32.self)
            raw.storeBytes(of: UInt32(Snapshot.HEADER_SIZE).littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_HEADER_SIZE, as: UInt32.self)
            raw.storeBytes(of: flags.littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_FLAGS, as: UInt32.self)
            raw.storeBytes(of: UInt32(nodeCount).littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_NODE_COUNT, as: UInt32.self)
            raw.storeBytes(of: UInt32(Snapshot.ROOT_INDEX).littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_ROOT_INDEX, as: UInt32.self)
            raw.storeBytes(of: UInt64(nodesOffset).littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_NODES_OFFSET, as: UInt64.self)
            raw.storeBytes(of: UInt64(namesOffset).littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_NAMES_OFFSET, as: UInt64.self)
            raw.storeBytes(of: UInt64(namesLength).littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_NAMES_LENGTH, as: UInt64.self)
            raw.storeBytes(of: UInt64(manifestOffset).littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_MANIFEST_OFFSET, as: UInt64.self)
            raw.storeBytes(of: UInt64(manifestLength).littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_MANIFEST_LENGTH, as: UInt64.self)
            raw.storeBytes(of: scanIdLow.littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_SCAN_ID_LO, as: UInt64.self)
            raw.storeBytes(of: scanIdHigh.littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_SCAN_ID_HI, as: UInt64.self)
            raw.storeBytes(of: startedAtMs.littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_STARTED_AT_MS, as: Int64.self)
            raw.storeBytes(of: finishedAtMs.littleEndian, toByteOffset: Snapshot.HEADER_OFFSET_FINISHED_AT_MS, as: Int64.self)
            // Offset 96..127 stays zero: reserved.
        }
        return header
    }
}
