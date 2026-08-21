// FSWalker.swift — the concurrent walk.
//
// FILESYSTEM-SEMANTICS.md §5 is the whole argument for this file. Measured:
// getattrlistbulk is about 1.5x readdir+lstat, not the order of magnitude often
// claimed, and "it is not where your performance comes from". The Data volume
// has ~8.1M inodes; at 94k entries/s single-threaded that is ~86 seconds, and
// the commercial reference does it in ~50, so it must be walking concurrently.
// "Parallelism across directories is the dominant factor; the API choice is a
// 1.5x bonus on top."
//
// WHY THREADS AND NOT SWIFT CONCURRENCY.
//   getattrlistbulk is a blocking syscall. Swift's cooperative thread pool sizes
//   itself to the core count and expects tasks to suspend rather than block; a
//   task that blocks in a syscall occupies a pool thread for the duration. Fill
//   every pool thread with a blocking directory read and the pool starves —
//   there is no thread left to run the continuation that would free one. The
//   documented escape is to not put blocking work on the cooperative pool at
//   all. So: a fixed set of plain Threads, sized by us, blocking as much as they
//   like, and none of the runtime's business.
//
// The shape is §5's "work-stealing queue over directory handles", bounded to
// roughly core count because the work is IO- and lock-bound rather than
// CPU-bound and oversubscribing thrashes.

import Foundation

public struct FSWalkOptions {
    /// Bounded to roughly core count (§5). Measured on the target machine; see
    /// the Phase 2 report for the sweep.
    public var threadCount: Int
    /// Descend through a mount point. False except when the scan target IS that
    /// volume (§8).
    public var crossMountPoints: Bool
    /// Files at or below this size are folded into one `aggregate` node per
    /// directory. nil means keep every file.
    public var compactBelowBytes: Int64?

    public static func defaultThreadCount() -> Int {
        // clamp(activeProcessorCount, 4, 8) — the brief's figure, MEASURED and
        // kept.
        //
        // Swept on a full /System/Volumes/Data scan, 7.6M nodes, on an idle
        // machine (6 performance + 6 efficiency cores). Wall seconds:
        //
        //     4 threads  38.55      10 threads  23.29
        //     6 threads  27.92      12 threads  23.87
        //     8 threads  23.21      16 threads  26.50
        //             ^ best        ^ past the knee, and paying for it
        //
        // 8 and 10 are a tie; 12 is marginally worse and 16 costs 14%. That is
        // §5's rule — "bound concurrency to roughly core count; this is IO- and
        // lock-bound, not CPU-bound, and oversubscribing thrashes" — and the
        // knee sits at the performance-core count rather than at the total.
        //
        // A WARNING FOR WHOEVER TUNES THIS NEXT. An earlier sweep, run while
        // five other build agents were working and the load average was near
        // 45, said 12 threads won by 27% and that 8 was far off the pace. It
        // was measuring contention for stolen CPU, not the walk, and the same
        // size varied 43-94 s between repeats. This default was briefly changed
        // on the strength of it. Measure on an idle machine or do not measure.
        min(max(ProcessInfo.processInfo.activeProcessorCount, 4), 8)
    }

    public init(
        threadCount: Int? = nil,
        crossMountPoints: Bool = false,
        compactBelowBytes: Int64? = nil
    ) {
        self.threadCount = threadCount ?? FSWalkOptions.defaultThreadCount()
        self.crossMountPoints = crossMountPoints
        self.compactBelowBytes = compactBelowBytes
    }
}

/// Counters the contract's `progress` and `done` messages are built from.
public struct WalkCounters: Sendable {
    public var entries = 0
    public var directories = 0
    public var files = 0
    public var symlinks = 0
    public var denied = 0
    public var vanished = 0
    public var firmlinksSkipped = 0
    public var mountPointsSkipped = 0
    public var hardlinksDeduped = 0
    public var hardlinkDedupedBytes: Int64 = 0
    public var aggregatedFiles = 0
    public var attributedBytes: Int64 = 0

    mutating func add(_ other: WalkCounters) {
        entries += other.entries
        directories += other.directories
        files += other.files
        symlinks += other.symlinks
        denied += other.denied
        vanished += other.vanished
        firmlinksSkipped += other.firmlinksSkipped
        mountPointsSkipped += other.mountPointsSkipped
        hardlinksDeduped += other.hardlinksDeduped
        hardlinkDedupedBytes += other.hardlinkDedupedBytes
        aggregatedFiles += other.aggregatedFiles
        attributedBytes += other.attributedBytes
    }
}

/// One aggregated warning. The contract is emphatic: aggregated, never one line
/// per occurrence, because a scan without Full Disk Access produces tens of
/// thousands of EPERMs and one line each would dwarf the real protocol.
public struct WalkWarning {
    public var count = 0
    public var sample = ""
}

public struct FSWalkResult {
    public let arena: NodeArena
    public var counters: WalkCounters
    public var warnings: [String: WalkWarning]
    public var cancelled: Bool
    /// Per-top-level-directory running subtotals, for the `top` message.
    public var topNames: [String]
    public var topBytes: [Int64]
}

public enum FSWalkError: Error, CustomStringConvertible {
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

// MARK: - Hardlink dedup

/// `(dev, ino)` of every multiply-linked inode already counted, striped across
/// many locks.
///
/// One `Set` behind one lock would serialise the walk at exactly the point it is
/// meant to be parallel. Striping by the inode's own hash means two threads
/// meeting different inodes almost never meet the same lock, and the answer for
/// a given inode is still decided exactly once.
final class StripedInodeSet {
    private final class Stripe {
        let lock = NSLock()
        var seen = Set<InodeKey>()
    }

    private let stripes: [Stripe]
    private let mask: Int

    init(stripeCount: Int = 64) {
        var count = 1
        while count < stripeCount { count <<= 1 }
        self.stripes = (0..<count).map { _ in Stripe() }
        self.mask = count - 1
    }

    /// True when this inode had NOT been seen before, i.e. the caller owns its
    /// bytes. §3: count the blocks the first time you see an inode, zero
    /// thereafter.
    func claim(_ key: InodeKey) -> Bool {
        let stripe = stripes[(key.hashValue & 0x7FFFFFFF) & mask]
        stripe.lock.lock()
        defer { stripe.lock.unlock() }
        return stripe.seen.insert(key).inserted
    }
}

// MARK: - The work queue

struct WorkItem {
    let path: String
    let index: UInt32
    let depth: UInt8
    let device: Int32
    /// Which top-level directory this descends from, or -1 for the root itself.
    let topIndex: Int32
}

/// A shared LIFO stack, plus the counters, behind one NSCondition.
///
/// LIFO because depth-first keeps a worker inside one subtree, where the
/// directory it wants next is the one the filesystem just cached. FIFO would
/// spread every worker across the whole volume and turn the buffer cache into a
/// random-access workload.
///
/// The counters live behind this same lock rather than their own, because a
/// worker already takes it once per directory to push that directory's children.
/// Folding the counter update into that acquisition makes it free; a second lock
/// would double the walk's lock traffic to buy nothing.
final class WorkQueue {
    private let cancellation: CancellationToken
    private let condition = NSCondition()
    private var stack: [WorkItem] = []
    private var activeWorkers = 0
    private var finished = false

    private(set) var counters = WalkCounters()
    private(set) var warnings: [String: WalkWarning] = [:]
    private(set) var topBytes: [Int64] = []

    init(cancellation: CancellationToken) {
        self.cancellation = cancellation
    }

    func seed(_ item: WorkItem, topCount: Int) {
        condition.lock()
        stack.append(item)
        topBytes = [Int64](repeating: 0, count: topCount)
        condition.unlock()
    }

    func prepareTops(count: Int) {
        condition.lock()
        if topBytes.count < count {
            topBytes.append(contentsOf: [Int64](repeating: 0, count: count - topBytes.count))
        }
        condition.unlock()
    }

    /// Blocks until there is work, or until every worker is idle and the stack
    /// is empty — which is the only sound termination test, because a worker
    /// that is still running may yet push more.
    func take() -> WorkItem? {
        condition.lock()
        defer { condition.unlock() }
        while true {
            if finished { return nil }
            if cancellation.isRequested {
                finished = true
                condition.broadcast()
                return nil
            }
            if let item = stack.popLast() {
                activeWorkers += 1
                return item
            }
            if activeWorkers == 0 {
                finished = true
                condition.broadcast()
                return nil
            }
            condition.wait()
        }
    }

    /// One acquisition per directory: publish children, counters, warnings and
    /// top subtotals, and retire from the active set.
    func complete(
        pushing children: [WorkItem],
        counters delta: WalkCounters,
        warnings deltaWarnings: [String: WalkWarning],
        topIndex: Int32,
        topDelta: Int64
    ) {
        condition.lock()
        stack.append(contentsOf: children)
        counters.add(delta)
        for (code, warning) in deltaWarnings {
            var existing = warnings[code] ?? WalkWarning()
            existing.count += warning.count
            if existing.sample.isEmpty { existing.sample = warning.sample }
            warnings[code] = existing
        }
        if topIndex >= 0, Int(topIndex) < topBytes.count {
            topBytes[Int(topIndex)] += topDelta
        }
        activeWorkers -= 1
        condition.broadcast()
        condition.unlock()
    }

    /// A snapshot for the 10 Hz progress emitter. Cheap enough at that rate that
    /// nothing clever is warranted.
    func sampleCounters() -> WalkCounters {
        condition.lock()
        defer { condition.unlock() }
        return counters
    }

    func sampleTopBytes() -> [Int64] {
        condition.lock()
        defer { condition.unlock() }
        return topBytes
    }

    var isFinished: Bool {
        condition.lock()
        defer { condition.unlock() }
        return finished
    }

    /// Wake every waiter so they can observe cancellation.
    func wakeAll() {
        condition.lock()
        condition.broadcast()
        condition.unlock()
    }
}

// MARK: - The walker

/// `@unchecked Sendable` is a claim this file has to earn, and it does so in
/// exactly three places: the arena's storage never moves and every worker writes
/// only indices it was handed under the arena lock; the work stack, counters and
/// warnings live behind one NSCondition; and the hardlink set is striped behind
/// its own locks. Nothing else is mutable across threads. `topNames` is the one
/// odd one out and has its own lock because the progress emitter reads it while
/// a worker may be writing it.
public final class FSWalker: @unchecked Sendable {
    private let options: FSWalkOptions
    private let arena: NodeArena
    private let queue: WorkQueue
    private let inodes = StripedInodeSet()
    private let cancellation: CancellationToken
    private var topNames: [String] = []
    private let topNamesLock = NSLock()

    public init(
        options: FSWalkOptions = FSWalkOptions(),
        arena: NodeArena = NodeArena(),
        cancellation: CancellationToken = .shared
    ) {
        self.options = options
        self.arena = arena
        self.cancellation = cancellation
        self.queue = WorkQueue(cancellation: cancellation)
    }

    /// Walk `root`, calling `onProgress` at most 10 times a second.
    public func walk(
        root: String,
        onProgress: ((WalkCounters, [String], [Int64]) -> Void)? = nil
    ) throws -> FSWalkResult {
        var rootStat = stat()
        guard lstat(root, &rootStat) == 0 else {
            throw FSWalkError.rootUnreadable(path: root, code: errno)
        }
        guard (rootStat.st_mode & S_IFMT) == S_IFDIR else {
            throw FSWalkError.rootNotADirectory(path: root)
        }

        arena.allocateRoot()
        queue.seed(
            WorkItem(path: root, index: 0, depth: 0, device: rootStat.st_dev, topIndex: -1),
            topCount: 0
        )

        var threads: [Thread] = []
        for workerIndex in 0..<options.threadCount {
            let thread = Thread { [weak self] in self?.runWorker() }
            thread.name = "driveshark-walk-\(workerIndex)"
            // The default 512 KB is plenty: the walk is iterative, with an
            // explicit stack, precisely so that depth cannot reach the stack
            // (§8, "very deep trees").
            thread.stackSize = 1 << 19
            threads.append(thread)
            thread.start()
        }

        // The calling thread becomes the progress emitter. It must not also take
        // work: a `progress` message that arrives only between directories on a
        // volume with one enormous directory would not arrive at all.
        while !queue.isFinished {
            Thread.sleep(forTimeInterval: 0.1)   // the contract's 10 Hz ceiling
            if queue.isFinished { break }
            if let onProgress {
                topNamesLock.lock()
                let names = topNames
                topNamesLock.unlock()
                onProgress(queue.sampleCounters(), names, queue.sampleTopBytes())
            }
            if cancellation.isRequested { queue.wakeAll() }
        }

        for thread in threads {
            while !thread.isFinished {
                Thread.sleep(forTimeInterval: 0.001)
            }
        }

        arena.rollUp()

        topNamesLock.lock()
        let names = topNames
        topNamesLock.unlock()

        return FSWalkResult(
            arena: arena,
            counters: queue.counters,
            warnings: queue.warnings,
            cancelled: cancellation.isRequested,
            topNames: names,
            topBytes: queue.topBytes
        )
    }

    private func runWorker() {
        // One 256 KB buffer per worker, owned for the worker's whole life
        // (§5: "use a large buffer and loop until the call returns 0"). Eight
        // workers is 2 MB, which is nothing against the arena.
        let enumerator = BulkEnumerator()
        while let item = queue.take() {
            process(item, enumerator: enumerator)
        }
    }

    private func process(_ item: WorkItem, enumerator: BulkEnumerator) {
        var counters = WalkCounters()
        var warnings: [String: WalkWarning] = [:]
        var children: [WorkItem] = []
        var topDelta: Int64 = 0

        func note(_ code: String, _ sample: String) {
            var warning = warnings[code] ?? WalkWarning()
            warning.count += 1
            if warning.sample.isEmpty { warning.sample = sample }
            warnings[code] = warning
        }

        let handle: DirectoryHandle
        do {
            handle = try DirectoryHandle(path: item.path)
        } catch let error as DirectoryOpenError {
            if error.isPermissionDenied {
                // EPERM is counted and survived. Without Full Disk Access this
                // fires tens of thousands of times, and the bytes behind it are
                // what `hidden space` is made of (§6). The flag on the node is
                // how the UI explains a subtree that reads as empty.
                arena.flags[item.index] |= UInt16(NodeFlag.FLAG_ACCESS_DENIED)
                counters.denied += 1
                note("EPERM", item.path)
            } else if error.isVanished {
                counters.vanished += 1
            } else {
                counters.denied += 1
                note("openFailed", "\(error)")
            }
            queue.complete(
                pushing: [], counters: counters, warnings: warnings,
                topIndex: item.topIndex, topDelta: 0
            )
            return
        } catch {
            counters.denied += 1
            queue.complete(
                pushing: [], counters: counters, warnings: warnings,
                topIndex: item.topIndex, topDelta: 0
            )
            return
        }
        defer { handle.closeHandle() }

        // Per-directory scratch, reused nowhere else: these become one arena
        // block in a single lock acquisition below.
        var nameBytes: [UInt8] = []
        var nameLengths: [UInt8] = []
        var sizes: [Int64] = []
        var flagsList: [UInt16] = []
        var descendInto: [(slot: Int, name: String, device: Int32)] = []
        var childNames: [String] = []

        // Compact mode: files at or below the threshold are folded into one
        // aggregate node per directory, and EXACT TOTALS ARE PRESERVED — the
        // aggregate carries the full byte sum and the descendant count of what
        // it replaced (docs/snapshot-format.md, "Compact mode").
        var aggregateBytes: Int64 = 0
        var aggregateCount = 0

        var truncatedByCancel = false
        do {
            while let batch = try enumerator.nextBatch(fileDescriptor: handle.fileDescriptor) {
                // THE CANCELLATION POINT. Between batches, so latency is bounded
                // by one 256 KB read rather than by the size of the volume, and
                // the arena is never left half-updated.
                if cancellation.isRequested { truncatedByCancel = true; break }

                try BulkParser.forEachRecord(in: batch.bytes, entryCount: batch.entryCount) { record in
                    guard record.errorCode == 0 else {
                        counters.vanished += 1
                        note("attrError", item.path)
                        return
                    }
                    guard record.present.name, !record.nameBytes.isEmpty else {
                        counters.vanished += 1
                        return
                    }

                    counters.entries += 1

                    let isDirectory = record.isDirectory
                    let isSymlink = record.isSymlink

                    // A directory contributes ZERO bytes of its own metadata, by
                    // rule (orchestrator, end of Phase 1). getattrlistbulk
                    // returns no fileattr fields for a directory anyway, so this
                    // is the same number either way — but stating it as
                    // arithmetic is what makes the oracle agree by definition
                    // rather than by the filesystem's habits.
                    var allocated: Int64 = 0
                    if !isDirectory, record.present.allocatedSize {
                        allocated = record.allocatedSize
                    }

                    var flags: UInt16 = 0
                    if isDirectory { flags |= UInt16(NodeFlag.FLAG_DIRECTORY) }
                    if isSymlink { flags |= UInt16(NodeFlag.FLAG_SYMLINK) }
                    if record.isDataless { flags |= UInt16(NodeFlag.FLAG_DATALESS) }
                    if record.present.fileFlags,
                       record.fileFlags & (UInt32(SF_IMMUTABLE) | UInt32(UF_IMMUTABLE) | UInt32(SF_RESTRICTED)) != 0 {
                        flags |= UInt16(NodeFlag.FLAG_PROTECTED)
                    }
                    if record.present.apparentSize, record.apparentSize > allocated, !isDirectory {
                        flags |= UInt16(NodeFlag.FLAG_APPARENT_EXCEEDS_ALLOCATED)
                    }

                    var descend = isDirectory

                    if record.isFirmlink {
                        // §1: the user-visible filesystem is a firmlink merge,
                        // so descending here counts the Data volume twice.
                        flags |= UInt16(NodeFlag.FLAG_FIRMLINK_SKIPPED)
                        counters.firmlinksSkipped += 1
                        allocated = 0
                        descend = false
                    } else if record.present.deviceID, record.deviceID != item.device {
                        // The st_dev backstop: a firmlink that did not carry the
                        // flag, a mounted image, a network share.
                        flags |= UInt16(NodeFlag.FLAG_MOUNT_POINT)
                        if !options.crossMountPoints {
                            counters.mountPointsSkipped += 1
                            allocated = 0
                            descend = false
                        }
                    }

                    // Hardlink dedup by (dev, ino), only for multiply-linked
                    // inodes: a set of every inode on an 8M-node volume is a
                    // large hash to build for a question with one answer when
                    // the link count is 1 (§3).
                    if !isDirectory, record.isHardlinked, allocated != 0,
                       record.present.deviceID, record.present.fileID {
                        let key = InodeKey(device: record.deviceID, inode: record.fileID)
                        if !inodes.claim(key) {
                            flags |= UInt16(NodeFlag.FLAG_HARDLINK_DEDUPED)
                            counters.hardlinksDeduped += 1
                            counters.hardlinkDedupedBytes += allocated
                            allocated = 0
                        }
                    }

                    if isDirectory {
                        counters.directories += 1
                    } else if isSymlink {
                        counters.symlinks += 1
                    } else {
                        counters.files += 1
                    }
                    counters.attributedBytes += allocated
                    topDelta += allocated

                    // Compact mode folds only ordinary files: a directory has
                    // children, and a symlink is already near-zero.
                    if let threshold = options.compactBelowBytes,
                       !isDirectory, !isSymlink, allocated <= threshold {
                        aggregateBytes += allocated
                        aggregateCount += 1
                        counters.aggregatedFiles += 1
                        return
                    }

                    let clipped = record.nameBytes.count > Snapshot.NAME_MAX
                        ? Array(record.nameBytes.prefix(Snapshot.NAME_MAX))
                        : record.nameBytes
                    let slot = sizes.count
                    nameBytes.append(contentsOf: clipped)
                    nameLengths.append(UInt8(clipped.count))
                    sizes.append(allocated)
                    flagsList.append(flags)

                    if descend {
                        descendInto.append((slot: slot, name: record.name, device: record.deviceID))
                    }
                    if item.index == 0 {
                        childNames.append(record.name)
                    }
                }
            }
        } catch let error as BulkParseError {
            // The parser met something it did not expect. Not fatal to the scan,
            // but it must be visible: it means BulkRecord.swift has a case to
            // learn, and silence here is how a wrong number gets a reputation
            // for being mysterious.
            note("bulkParse", "\(item.path): \(error)")
            counters.denied += 1
        } catch {
            note("enumerate", "\(item.path)")
            counters.denied += 1
        }

        if truncatedByCancel {
            arena.flags[item.index] |= UInt16(NodeFlag.FLAG_TRUNCATED)
        }

        // One aggregate node standing for everything folded, carrying the exact
        // byte sum and the count of what it replaced.
        var aggregateSlot = -1
        if aggregateCount > 0 {
            aggregateSlot = sizes.count
            let name = Array("(\(aggregateCount) smaller files)".utf8)
            nameBytes.append(contentsOf: name)
            nameLengths.append(UInt8(min(name.count, Snapshot.NAME_MAX)))
            sizes.append(aggregateBytes)
            flagsList.append(UInt16(NodeFlag.FLAG_AGGREGATE))
        }

        let childCount = sizes.count
        guard childCount > 0 else {
            queue.complete(
                pushing: [], counters: counters, warnings: warnings,
                topIndex: item.topIndex, topDelta: topDelta
            )
            return
        }

        let base: UInt32
        let nameBase: UInt32
        do {
            (base, nameBase) = try nameBytes.withUnsafeBytes { raw in
                try arena.allocateChildren(count: childCount, nameBytes: raw)
            }
        } catch {
            note("arenaFull", "\(error)")
            counters.denied += 1
            queue.complete(
                pushing: [], counters: counters, warnings: warnings,
                topIndex: item.topIndex, topDelta: topDelta
            )
            return
        }

        // Lock-free from here: every write below lands in an index this thread
        // was just handed and no other thread will touch.
        let childDepth = item.depth == UInt8.max ? UInt8.max : item.depth + 1
        var nameCursor = nameBase
        for slot in 0..<childCount {
            let index = base + UInt32(slot)
            arena.size[index] = sizes[slot]
            arena.parent[index] = item.index
            arena.depth[index] = childDepth
            arena.nameOffset[index] = nameCursor
            arena.nameLength[index] = nameLengths[slot]
            arena.flags[index] = flagsList[slot]
            nameCursor += UInt32(nameLengths[slot])
        }
        if aggregateSlot >= 0 {
            arena.descendants[base + UInt32(aggregateSlot)] = UInt32(max(0, aggregateCount - 1))
        }
        arena.firstChild[item.index] = base
        arena.childCount[item.index] = UInt32(childCount)

        // The root's children are the top-level directories the `top` message
        // reports, and each carries its own index down so a worker deep in a
        // subtree knows which subtotal to add to.
        if item.index == 0 {
            topNamesLock.lock()
            topNames = childNames
            topNamesLock.unlock()
            queue.prepareTops(count: childCount)
        }

        for entry in descendInto {
            let index = base + UInt32(entry.slot)
            let topIndex: Int32 = item.index == 0 ? Int32(entry.slot) : item.topIndex
            children.append(WorkItem(
                path: item.path + "/" + entry.name,
                index: index,
                depth: childDepth,
                device: entry.device,
                topIndex: topIndex
            ))
        }

        queue.complete(
            pushing: children, counters: counters, warnings: warnings,
            topIndex: item.topIndex, topDelta: topDelta
        )
    }
}
