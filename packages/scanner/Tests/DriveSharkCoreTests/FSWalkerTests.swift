// FSWalkerTests.swift — the concurrent walker against the oracle.
//
// This is the test the whole M0 harness was built to make possible. The
// ReferenceWalker is a single-threaded readdir+lstat walk that is deliberately
// too simple to be wrong; FSWalker is a thread pool over getattrlistbulk with a
// shared arena, a striped hardlink set and lock-free field writes. They must
// agree to the byte.
//
// The one thing they are allowed to disagree about is WHICH PATH a hardlink's
// bytes were attributed to. docs/scanner-contract.md: "Totals are deterministic;
// per-path attribution is documented as unstable under concurrency — whichever
// path is reached first receives the bytes, and with a concurrent walk that is
// not fixed between runs. That is a disclosed limitation, not a bug to be fixed
// by serialising the walk." So the comparison below excludes deduplicated nodes
// from the per-path check and asserts the totals instead — which is exactly the
// guarantee the contract makes, no weaker and no stronger.

import Testing
import Foundation
@testable import DriveSharkCore
import DriveSharkFixtures

/// One node of a walked tree, keyed by path, in whichever walker produced it.
struct FlatNode: Equatable {
    var size: Int64
    var flags: UInt16
    var isDirectory: Bool
    var isDeduped: Bool
}

/// Flatten an arena to path -> node.
///
/// MUST run before `SnapshotWriter` touches the arena: the BFS remap rewrites
/// `parent` and `firstChild` in place to hold new indices, and this walk reads
/// them as old ones.
func flattenArena(_ arena: NodeArena) -> [String: FlatNode] {
    var out: [String: FlatNode] = [:]
    var stack: [(index: UInt32, path: String)] = [(0, "")]
    let blob = arena.nameBlob

    while let (index, path) = stack.popLast() {
        let flags = arena.flags[index]
        out[path] = FlatNode(
            size: arena.size[index],
            flags: flags,
            isDirectory: flags & UInt16(NodeFlag.FLAG_DIRECTORY) != 0,
            isDeduped: flags & UInt16(NodeFlag.FLAG_HARDLINK_DEDUPED) != 0
        )
        let first = arena.firstChild[index]
        let count = arena.childCount[index]
        guard count > 0 else { continue }
        for offset in 0..<count {
            let child = first + offset
            let start = Int(arena.nameOffset[child])
            let length = Int(arena.nameLength[child])
            let name = String(decoding: blob[start..<(start + length)], as: UTF8.self)
            stack.append((child, path.isEmpty ? name : path + "/" + name))
        }
    }
    return out
}

@Suite("Concurrent walker")
struct FSWalkerTests {

    @Test("the concurrent walk agrees with the oracle to the byte on the fixture tree")
    func matchesOracleOnFixture() throws {
        let fixture = SharedFixture.shared

        let oracle = try fixture.walkResult()
        let walker = FSWalker(cancellation: CancellationToken())
        let result = try walker.walk(root: fixture.root)
        let walked = flattenArena(result.arena)

        #expect(!result.cancelled)

        // --- the totals, exactly -------------------------------------------
        // This is the number the chart draws and the number reconciliation
        // rests on. It is not allowed to be approximately right.
        #expect(
            result.counters.attributedBytes == oracle.attributedBytes,
            "walker attributed \(result.counters.attributedBytes), oracle \(oracle.attributedBytes)"
        )
        #expect(result.arena.size[0] == oracle.attributedBytes, "the root's rolled-up size is the total")

        // --- the counters ---------------------------------------------------
        #expect(result.counters.entries == oracle.entries)
        #expect(result.counters.files == oracle.files)
        #expect(result.counters.symlinks == oracle.symlinks)
        #expect(result.counters.denied == oracle.denied)
        #expect(result.counters.hardlinksDeduped == oracle.hardlinksDeduped)
        #expect(result.counters.hardlinkDedupedBytes == oracle.hardlinkDedupedBytes)
        // The oracle counts the root among its directories; the walker's
        // counter only sees entries it enumerated, so the root is the one
        // difference and it is a known constant rather than a fudge.
        #expect(result.counters.directories + 1 == oracle.directories)

        // --- the shape ------------------------------------------------------
        let oraclePaths = Set(oracle.records.map(\.path))
        let walkedPaths = Set(walked.keys)
        let missing = oraclePaths.subtracting(walkedPaths)
        let extra = walkedPaths.subtracting(oraclePaths)
        #expect(missing.isEmpty, "the walker missed \(missing.count): \(missing.sorted().prefix(5))")
        #expect(extra.isEmpty, "the walker invented \(extra.count): \(extra.sorted().prefix(5))")

        // --- per path -------------------------------------------------------
        for record in oracle.records {
            guard let node = walked[record.path] else { continue }
            #expect(node.isDirectory == record.isDirectory, "\(record.path) disagrees about being a directory")

            if node.isDeduped || record.isHardlinkDeduped {
                // The disclosed instability. Both walks must agree that the
                // inode was deduplicated SOMEWHERE, which the counter check
                // above already asserts; which name carries the bytes is not
                // promised.
                continue
            }

            if record.isDirectory {
                // A directory's arena size is its rolled-up subtree, so the
                // oracle's comparable number is its subtree sum.
                let expected = oracle.subtreeAllocatedBytes(under: record.path)
                #expect(node.size == expected, "\(record.path): walker \(node.size), oracle subtree \(expected)")
            } else {
                #expect(node.size == record.allocatedBytes, "\(record.path): walker \(node.size), oracle \(record.allocatedBytes)")
            }
        }
    }

    @Test("the fixture's specific invariants survive the concurrent walk")
    func fixtureInvariantsHoldConcurrently() throws {
        let fixture = SharedFixture.shared
        let result = try FSWalker(cancellation: CancellationToken()).walk(root: fixture.root)
        let walked = flattenArena(result.arena)

        // The same tier-1 list the oracle is held to, re-asserted against the
        // walker, because a concurrency bug is exactly the kind of thing that
        // preserves a total while ruining a particular subtree.
        let sparse = try #require(walked[fixture.manifest.sparseFile])
        #expect(sparse.size < fixture.manifest.sparseApparentBytes / 100)
        #expect(sparse.flags & UInt16(NodeFlag.FLAG_APPARENT_EXCEEDS_ALLOCATED) != 0)

        let symlink = try #require(walked[fixture.manifest.symlink])
        #expect(symlink.flags & UInt16(NodeFlag.FLAG_SYMLINK) != 0)
        #expect(symlink.size < 4096)

        let denied = try #require(walked[fixture.manifest.deniedDirectory])
        if !runningAsRoot {
            #expect(denied.flags & UInt16(NodeFlag.FLAG_ACCESS_DENIED) != 0)
            #expect(denied.size == 0)
            #expect(walked[fixture.manifest.deniedChild] == nil)
        }

        // O_NOFOLLOW plus the symlink classification: the link is present, the
        // subtree behind it is not.
        #expect(walked[fixture.manifest.symlinkToDirectory] != nil)
        #expect(walked[fixture.manifest.symlinkToDirectory + "/d00"] == nil)

        // The hardlink pair contributes one file's bytes, whichever name got
        // them.
        let first = try #require(walked[fixture.manifest.hardlinkFirst])
        let second = try #require(walked[fixture.manifest.hardlinkSecond])
        #expect(first.size + second.size == fixture.manifest.hardlinkBytes)
        #expect(result.counters.hardlinksDeduped == 1)

        // Deep and flat both complete.
        #expect(walked[fixture.manifest.deepLeaf] != nil)
        let flatChildren = walked.keys.filter { $0.hasPrefix(fixture.manifest.flatDirectory + "/") }
        #expect(flatChildren.count == fixture.manifest.flatEntryCount)
    }

    @Test("the concurrent walk agrees with the oracle on a real directory too")
    func matchesOracleOnRealDirectory() throws {
        // A fixture is a tree somebody designed. A real directory is a tree
        // nobody designed, and it is where the cases live that a fixture author
        // did not think of: bundles, resource forks, code signatures, deeply
        // nested frameworks, names in every script.
        //
        // /usr/share rather than /Applications: same realism, a fraction of the
        // runtime, and it is present on every macOS install and readable
        // without Full Disk Access.
        let root = "/usr/share"
        try #require(FileManager.default.fileExists(atPath: root), "\(root) is absent; skipping")

        func compare() throws -> (matched: Bool, detail: String) {
            let oracle = try ReferenceWalker.walk(root: root)
            let walked = try FSWalker(cancellation: CancellationToken()).walk(root: root)
            let flat = flattenArena(walked.arena)

            guard oracle.attributedBytes == walked.counters.attributedBytes,
                  oracle.entries == walked.counters.entries else {
                // Say WHAT differs, not merely that something did. A bare
                // "expected true" on a walk of a million files is a day of
                // somebody's time.
                let oraclePaths = Set(oracle.records.map(\.path))
                let walkedPaths = Set(flat.keys)
                let missing = oraclePaths.subtracting(walkedPaths).sorted().prefix(5)
                let extra = walkedPaths.subtracting(oraclePaths).sorted().prefix(5)
                var sizeDifferences: [String] = []
                for record in oracle.records where !record.isDirectory && !record.isHardlinkDeduped {
                    guard let node = flat[record.path], node.size != record.allocatedBytes,
                          !node.isDeduped, sizeDifferences.count < 5 else { continue }
                    sizeDifferences.append("\(record.path): oracle \(record.allocatedBytes), walker \(node.size)")
                }
                return (false, """
                    bytes:   oracle \(oracle.attributedBytes), walker \(walked.counters.attributedBytes) \
                    (difference \(oracle.attributedBytes - walked.counters.attributedBytes))
                    entries: oracle \(oracle.entries), walker \(walked.counters.entries)
                    denied:  oracle \(oracle.denied), walker \(walked.counters.denied)
                    deduped: oracle \(oracle.hardlinksDeduped), walker \(walked.counters.hardlinksDeduped)
                    missing from walker: \(Array(missing))
                    only in walker:      \(Array(extra))
                    size differences:    \(sizeDifferences)
                    """)
            }
            return (true, "")
        }

        // A live filesystem changes under a walk, so one mismatch is not proof
        // of a bug. Two in a row is: the churn would have to repeat exactly.
        let first = try compare()
        if !first.matched {
            let second = try compare()
            #expect(second.matched, "the walker and the oracle disagreed on \(root) twice running.\n\(second.detail)")
        }
    }

    @Test("the arena's parents always precede their children, which is what the roll-up needs")
    func parentsPrecedeChildren() throws {
        let fixture = SharedFixture.shared
        let result = try FSWalker(cancellation: CancellationToken()).walk(root: fixture.root)

        // rollUp() is one reverse linear pass and is only correct because a
        // directory's children are allocated after the directory itself. That
        // holds by construction under concurrency too — allocation is a single
        // monotonic counter behind the arena lock — but it is cheap to prove and
        // catastrophic to assume.
        #expect(result.arena.parentsPrecedeChildren())
        #expect(result.arena.parent[0] == 0, "the root's parent is itself")
    }

    @Test("the roll-up makes every directory the sum of its children")
    func rollUpSumsSubtrees() throws {
        let fixture = SharedFixture.shared
        let result = try FSWalker(cancellation: CancellationToken()).walk(root: fixture.root)
        let arena = result.arena

        // The engine's reader assumes a parent's size is exactly the sum of its
        // children (a directory contributes zero of its own), and its fold
        // computes the "smaller objects" bucket by subtraction from it. If this
        // is off by anything, every ring of the chart is off by it.
        for index in 0..<arena.count {
            let count = arena.childCount[index]
            guard count > 0 else { continue }
            let first = arena.firstChild[index]
            var sum: Int64 = 0
            for offset in 0..<count { sum += arena.size[first + offset] }
            #expect(arena.size[index] == sum, "node \(index) is \(arena.size[index]) against children summing \(sum)")
        }
    }

    @Test("descendants counts what is beneath each node")
    func descendantsAreCorrect() throws {
        let fixture = SharedFixture.shared
        let result = try FSWalker(cancellation: CancellationToken()).walk(root: fixture.root)
        let arena = result.arena

        // The inspector's "N items" line. Stored rather than computed, because
        // computing it on demand means walking a subtree during a mouse-move.
        #expect(arena.descendants[0] == UInt32(arena.count - 1), "the root's descendants are every other node")

        for index in 0..<arena.count {
            let count = arena.childCount[index]
            guard count > 0 else {
                #expect(arena.descendants[index] == 0, "a leaf has no descendants")
                continue
            }
            let first = arena.firstChild[index]
            var sum: UInt32 = 0
            for offset in 0..<count { sum += 1 + arena.descendants[first + offset] }
            #expect(arena.descendants[index] == sum)
        }
    }

    @Test("two concurrent walks agree on the totals")
    func totalsAreDeterministic() throws {
        let fixture = SharedFixture.shared

        let first = try FSWalker(cancellation: CancellationToken()).walk(root: fixture.root)
        let second = try FSWalker(cancellation: CancellationToken()).walk(root: fixture.root)

        // Totals only, deliberately. The contract promises the total is right
        // every time and that the same file may appear under a different one of
        // its names — so a test demanding identical per-path attribution would
        // be asserting something the design explicitly refuses to provide, and
        // would fail intermittently in a way that looks like a real bug.
        #expect(first.counters.attributedBytes == second.counters.attributedBytes)
        #expect(first.counters.entries == second.counters.entries)
        #expect(first.counters.files == second.counters.files)
        #expect(first.counters.hardlinksDeduped == second.counters.hardlinksDeduped)
        #expect(first.arena.count == second.arena.count)
        #expect(first.arena.size[0] == second.arena.size[0])
    }

    @Test("every pool size from 1 to 8 produces the same totals")
    func poolSizeDoesNotChangeTheAnswer() throws {
        let fixture = SharedFixture.shared

        let single = try FSWalker(options: FSWalkOptions(threadCount: 1), cancellation: CancellationToken()).walk(root: fixture.root)
        for threads in [2, 4, 6, 8] {
            let result = try FSWalker(options: FSWalkOptions(threadCount: threads), cancellation: CancellationToken()).walk(root: fixture.root)
            // If a total moves with the thread count, there is a race, and the
            // number it produces on the developer's machine is not the number it
            // will produce on the user's.
            #expect(
                result.counters.attributedBytes == single.counters.attributedBytes,
                "\(threads) threads attributed \(result.counters.attributedBytes), 1 thread \(single.counters.attributedBytes)"
            )
            #expect(result.counters.entries == single.counters.entries)
            #expect(result.arena.count == single.arena.count)
        }
    }

    @Test("a cancelled walk stops and says so")
    func cancellationStopsTheWalk() throws {
        let fixture = SharedFixture.shared
        // A PRIVATE token. The shared one is process-global, and with tests
        // running in parallel a reset here would silently un-cancel a walk
        // running in another test — which is exactly how the first version of
        // this test passed while walking the entire fixture.
        let token = CancellationToken()
        token.request()

        let result = try FSWalker(cancellation: token).walk(root: fixture.root)
        #expect(result.cancelled)
        // Cancelled before any batch was read, so almost nothing was walked.
        // The point is that it returned at all rather than finishing the tree.
        #expect(result.counters.entries < fixture.manifest.flatEntryCount)
    }

    @Test("compact mode folds small files and preserves the total exactly")
    func compactPreservesTotals() throws {
        let fixture = SharedFixture.shared

        let full = try FSWalker(cancellation: CancellationToken()).walk(root: fixture.root)
        let compact = try FSWalker(
            options: FSWalkOptions(compactBelowBytes: 65536),
            cancellation: CancellationToken()
        ).walk(root: fixture.root)

        // "Exact totals are preserved — the aggregate carries the full byte sum
        // and the descendant count of what it replaced, so every total, every
        // parent's rolled-up size and the reconciliation arithmetic are
        // unchanged. What is lost is the ability to name the individual small
        // files." That is the entire promise of compact mode, and it is the one
        // thing that makes it safe to engage automatically.
        #expect(compact.counters.attributedBytes == full.counters.attributedBytes)
        #expect(compact.arena.size[0] == full.arena.size[0])

        // And it actually folded something, or the assertion above is vacuous.
        #expect(compact.counters.aggregatedFiles > 0)
        #expect(compact.arena.count < full.arena.count)
    }
}
