// NodeArena.swift — struct-of-arrays tree storage, UInt32 indices.
//
// FILESYSTEM-SEMANTICS.md §9: roughly 8.1M inodes on the Data volume, at 32
// bytes a node plus a name blob averaging ~20 bytes a name, so 400-450 MB peak.
// "Use a struct-of-arrays arena with 32-bit indices rather than class instances
// with pointers — Swift class instances at this count would cost several times
// more and hammer ARC."
//
// THE STORAGE MUST NOT MOVE, and that is the whole design constraint.
//
// The walker allocates one contiguous block of children per directory, taking
// the arena lock ONCE, and then writes every field of those children lock-free
// into disjoint indices. That is only sound if no other thread can reallocate
// the storage underneath the writer. A Swift Array cannot give that: appending
// past capacity moves the buffer, and a thread holding an index into the old
// one writes into freed memory. It would work in every test and corrupt one
// user's scan.
//
// So each column is CHUNKED. Chunks are fixed-size, individually allocated, and
// never moved or freed until the arena dies; growth appends a pointer to a
// fixed-capacity chunk table that is itself allocated once. A thread writing
// index i reads table[i >> chunkShift], which was published under the arena lock
// before that index was handed out — so the lock's release/acquire supplies the
// happens-before edge, and after that the write is a plain store to memory
// nobody else touches.

import Foundation

/// One chunked column of a fixed-width, trivially-copyable element.
///
/// Deliberately not generic over anything clever: every column here holds a
/// number, and the zero value is the correct initial state for all of them.
public final class ArenaColumn<Element> {
    private let chunkShift: Int
    private let chunkMask: Int
    private let chunkCapacity: Int
    private let maximumChunks: Int
    private let zero: Element

    /// Allocated once and never resized, so a concurrent reader of one slot can
    /// never observe the table itself moving.
    private let table: UnsafeMutablePointer<UnsafeMutablePointer<Element>?>
    private var chunkCount = 0

    public init(zero: Element, chunkShift: Int = 16, maximumChunks: Int = 4096) {
        self.chunkShift = chunkShift
        self.chunkCapacity = 1 << chunkShift
        self.chunkMask = chunkCapacity - 1
        self.maximumChunks = maximumChunks
        self.zero = zero
        self.table = UnsafeMutablePointer<UnsafeMutablePointer<Element>?>.allocate(capacity: maximumChunks)
        self.table.initialize(repeating: nil, count: maximumChunks)
    }

    deinit {
        for index in 0..<chunkCount {
            if let chunk = table[index] {
                chunk.deinitialize(count: chunkCapacity)
                chunk.deallocate()
            }
        }
        table.deinitialize(count: maximumChunks)
        table.deallocate()
    }

    /// Make room for `count` elements. MUST be called under the arena lock, and
    /// must complete before any index below `count` is handed to a worker.
    public func reserve(upTo count: Int) {
        let needed = (count + chunkMask) >> chunkShift
        precondition(
            needed <= maximumChunks,
            "arena exceeded \(maximumChunks * chunkCapacity) nodes; raise maximumChunks or engage --compact"
        )
        while chunkCount < needed {
            let chunk = UnsafeMutablePointer<Element>.allocate(capacity: chunkCapacity)
            chunk.initialize(repeating: zero, count: chunkCapacity)
            table[chunkCount] = chunk
            chunkCount += 1
        }
    }

    /// Lock-free once the index has been allocated.
    ///
    /// This is a CLASS, so the setter does not mutate the column value itself —
    /// it stores through a pointer the column merely references. That is
    /// precisely what lets several threads write different indices of the same
    /// column at once without Swift's exclusivity rules having anything to say
    /// about it.
    public subscript(index: Int) -> Element {
        get {
            let chunk = table[index >> chunkShift].unsafelyUnwrapped
            return chunk[index & chunkMask]
        }
        set {
            let chunk = table[index >> chunkShift].unsafelyUnwrapped
            chunk[index & chunkMask] = newValue
        }
    }

    public subscript(index: UInt32) -> Element {
        get { self[Int(index)] }
        set { self[Int(index)] = newValue }
    }
}

public enum ArenaError: Error, CustomStringConvertible {
    case nameBlobTooLarge(bytes: Int)

    public var description: String {
        switch self {
        case .nameBlobTooLarge(let bytes):
            return """
                the name blob reached \(bytes) bytes, past the 4 GiB a u32 nameOffset can address.
                Re-run with --compact, which folds small files and their names into aggregate nodes.
                """
        }
    }
}

/// The tree, as columns.
///
/// Field names and widths mirror the snapshot's 32-byte node record exactly
/// (docs/snapshot-format.md), so the writer is a transcription rather than a
/// translation and there is no second place for a field to be misnamed.
public final class NodeArena {
    public let size = ArenaColumn<Int64>(zero: 0)
    public let firstChild = ArenaColumn<UInt32>(zero: 0)
    public let childCount = ArenaColumn<UInt32>(zero: 0)
    public let parent = ArenaColumn<UInt32>(zero: 0)
    public let nameOffset = ArenaColumn<UInt32>(zero: 0)
    public let descendants = ArenaColumn<UInt32>(zero: 0)
    public let nameLength = ArenaColumn<UInt8>(zero: 0)
    public let depth = ArenaColumn<UInt8>(zero: 0)
    public let flags = ArenaColumn<UInt16>(zero: 0)

    /// One UTF-8 buffer, no terminators (docs/snapshot-format.md, "The name
    /// blob"). Appended under the arena lock; read single-threaded by the
    /// writer afterwards.
    public private(set) var nameBlob: [UInt8] = []

    public private(set) var count: Int = 0

    private let lock = NSLock()

    /// 32 MiB. Big enough that growth happens a handful of times over a
    /// 160 MB blob rather than on every directory, small enough that the
    /// transient it costs is noise against the budget.
    private let nameBlobGrowthIncrement = 32 << 20

    /// The name blob's up-front reservation is deliberately LARGE (256 MiB).
    ///
    /// Reserving capacity allocates address space, not resident memory: pages
    /// that are never written are never resident, so an over-reservation costs
    /// nothing in the peak RSS this scan is measured on. What it buys is the
    /// elimination of the copies — every growth of a 136 MB blob copies the
    /// whole thing and holds both halves while it does, and getrusage counts a
    /// spike that lasts one memcpy exactly as heavily as a permanent
    /// allocation.
    public init(expectedNodes: Int = 1 << 20, expectedNameBytes: Int = 1 << 28) {
        reserveColumns(upTo: expectedNodes)
        nameBlob.reserveCapacity(expectedNameBytes)
    }

    private func reserveColumns(upTo n: Int) {
        size.reserve(upTo: n)
        firstChild.reserve(upTo: n)
        childCount.reserve(upTo: n)
        parent.reserve(upTo: n)
        nameOffset.reserve(upTo: n)
        descendants.reserve(upTo: n)
        nameLength.reserve(upTo: n)
        depth.reserve(upTo: n)
        flags.reserve(upTo: n)
    }

    /// Index 0, the scanned root.
    ///
    /// Its parent is itself, so walking up terminates on `index == parent` with
    /// no sentinel to test for. Its NAME IS EMPTY: the root's absolute path
    /// lives in `manifest.volume.root` and only there, because no single path
    /// component can represent `/System/Volumes/Data` and any convention that
    /// puts one in the name field invites two readers to disagree by one
    /// component (docs/snapshot-format.md, frozen at the end of Phase 1).
    @discardableResult
    public func allocateRoot() -> UInt32 {
        lock.lock()
        defer { lock.unlock() }
        precondition(count == 0, "the root must be the first node allocated")
        reserveColumns(upTo: 1)
        count = 1
        parent[0] = 0
        depth[0] = 0
        nameOffset[0] = 0
        nameLength[0] = 0
        flags[0] = UInt16(NodeFlag.FLAG_DIRECTORY)
        return 0
    }

    /// Reserve `childCount` consecutive node slots and a run of name-blob bytes,
    /// in ONE lock acquisition, and return where both begin.
    ///
    /// One acquisition per DIRECTORY rather than per entry is the whole
    /// concurrency budget of the walk: a directory of 20,000 entries costs the
    /// same lock traffic as one with 3, and every field write afterwards is a
    /// plain store into an index no other thread will touch.
    ///
    /// The name bytes are copied while the lock is held. That is a memcpy of one
    /// directory's names — a few hundred bytes typically — and it is worth it to
    /// keep the blob a single flat buffer the writer can stream from. If it ever
    /// shows up in a profile, the fix is to reserve the range under the lock and
    /// copy outside it, which needs the blob chunked like the columns.
    public func allocateChildren(
        count childCount: Int,
        nameBytes: UnsafeRawBufferPointer
    ) throws -> (firstIndex: UInt32, nameBase: UInt32) {
        lock.lock()
        defer { lock.unlock() }

        let firstIndex = count
        let newCount = count + childCount
        reserveColumns(upTo: newCount)
        count = newCount

        let nameBase = nameBlob.count
        guard nameBase + nameBytes.count <= Int(UInt32.max) else {
            throw ArenaError.nameBlobTooLarge(bytes: nameBase + nameBytes.count)
        }
        if !nameBytes.isEmpty {
            // Grow by a FIXED INCREMENT rather than letting Array double.
            //
            // Doubling a 160 MB blob means holding the old 160 MB and the new
            // 320 MB at once — a 480 MB transient spike at the worst possible
            // moment, on top of a 244 MB arena, against a 600 MB budget. Peak
            // RSS is an exit criterion measured with getrusage, so a spike that
            // lasts one memcpy counts exactly as much as a permanent
            // allocation. Reserving an exact target instead keeps the transient
            // to one increment.
            let required = nameBase + nameBytes.count
            if required > nameBlob.capacity {
                nameBlob.reserveCapacity(required + nameBlobGrowthIncrement)
            }
            nameBlob.append(contentsOf: nameBytes)
        }

        return (UInt32(firstIndex), UInt32(nameBase))
    }

    /// Roll subtree sizes and descendant counts up to the root.
    ///
    /// ONE REVERSE LINEAR PASS, no recursion and no stack, because the walk
    /// guarantees `parent[i] < i` for every node but the root: a directory's
    /// children are allocated after the directory itself, and allocation is
    /// monotonic. So visiting indices from the end backwards visits every child
    /// before its parent, which is the post-order this needs.
    ///
    /// That is the same property BFS order gives the reader
    /// (docs/snapshot-format.md invariant 2), holding here in WALK order —
    /// which is why the roll-up can happen before the BFS remap rather than
    /// after it.
    public func rollUp() {
        guard count > 1 else { return }
        for index in stride(from: count - 1, through: 1, by: -1) {
            let parentIndex = Int(parent[index])
            size[parentIndex] += size[index]
            descendants[parentIndex] += descendants[index] + 1
        }
    }

    /// Debug-only check of the property `rollUp` depends on. Linear, so it is
    /// not run on the hot path — the tests call it.
    public func parentsPrecedeChildren() -> Bool {
        guard count > 0 else { return true }
        if parent[0] != 0 { return false }
        for index in 1..<count where Int(parent[index]) >= index {
            return false
        }
        return true
    }
}
