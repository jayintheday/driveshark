// FixtureTree.swift — the known-answer tree.
//
// FILESYSTEM-SEMANTICS.md §10 puts this first, before any UI: "a generated
// directory with known-answer content: a sparse file, a hardlink pair, a clone,
// a symlink, a compressed file, a dataless stub, a deep path, unicode/emoji
// names, a permission-denied dir. Assert exact byte totals." Build these before
// the UI, or you will not know your numbers are wrong.
//
// Every entry here exists to break a specific wrong implementation:
//
//   sparse    a scanner summing apparent sizes reports 1 GiB for 4 KiB of disk
//   hardlink  a scanner not deduplicating by (dev, ino) counts the bytes twice
//   clone     APFS clones share blocks and BOTH paths report full size; this
//             one is a disclosed imprecision rather than a bug to fix
//   symlink   a scanner that follows links counts the 1 GiB target as well
//   denied    a scanner that treats EPERM as fatal never finishes a real disk;
//             one that treats it as zero silently loses the subtree
//   unicode   a scanner that normalizes names cannot round-trip them
//   deep      a recursive scanner overflows its stack
//   flat      a scanner with a u16 child count corrupts at 65,536 entries;
//             20,000 is enough to make the cost of getting it wrong visible
//   small     allocated ROUNDS UP to a block, so it exceeds apparent, and
//             neither number dominates the other
//
// It is a library rather than test-only code because `driveshark-scan fixture
// make` builds one too. The tree a human inspects by hand and the tree the
// tests assert against must come from the same generator, or the hand
// inspection proves nothing about the tests.

import Foundation
import DriveSharkCore

/// A small file, and what it should apparently be.
public struct FixtureSmallFile: Equatable {
    public let path: String
    public let apparentBytes: Int64
}

/// What was built, and what the answers are. Tests assert against this rather
/// than against literals, so a change to the generator cannot leave a test
/// asserting yesterday's tree.
public struct FixtureManifest {
    public let root: String
    public let seed: UInt64

    /// ftruncate'd to `sparseApparentBytes`, with `sparseWrittenBytes` actually
    /// written at offset zero.
    public let sparseFile: String
    public let sparseApparentBytes: Int64
    public let sparseWrittenBytes: Int64

    /// Two names, one inode.
    public let hardlinkFirst: String
    public let hardlinkSecond: String
    public let hardlinkBytes: Int64

    public let cloneSource: String
    public let cloneCopy: String
    /// 0 when clonefile(2) succeeded. Recorded rather than asserted: the
    /// research measured VOL_CAP_FMT_CLONE_MAPPING = no on both `/` and the
    /// Data volume (§3), so what a clone does here is a fact to observe, not a
    /// guarantee to rely on.
    public let cloneErrno: Int32
    public var cloneSucceeded: Bool { cloneErrno == 0 }

    /// A symlink to the 1 GiB sparse file. Counts as the link, not the target.
    public let symlink: String

    /// A symlink to a DIRECTORY, which is a different case from a symlink to a
    /// file and the one that exercises O_NOFOLLOW: without that flag a walker
    /// can open this and descend, counting the target subtree a second time
    /// under a second name. With it the open fails ELOOP.
    public let symlinkToDirectory: String

    /// chmod 000. Contains one file, created before the mode was dropped.
    public let deniedDirectory: String
    public let deniedChild: String
    public let deniedChildBytes: Int64

    /// The same word in two normalizations, in SEPARATE DIRECTORIES — see
    /// `makeUnicodePair` for why they cannot share one.
    public let unicodeNFCFile: String
    public let unicodeNFCNameBytes: [UInt8]
    public let unicodeNFDFile: String
    public let unicodeNFDNameBytes: [UInt8]

    public let deepRoot: String
    public let deepLeaf: String
    public let deepLevels: Int

    public let flatDirectory: String
    public let flatEntryCount: Int

    public let smallFiles: [FixtureSmallFile]

    /// Absolute path for a manifest-relative one.
    public func absolute(_ relativePath: String) -> String {
        relativePath.isEmpty ? root : root + "/" + relativePath
    }
}

public enum FixtureError: Error, CustomStringConvertible {
    case syscallFailed(String, path: String, code: Int32)
    case notAFixtureRoot(String)

    public var description: String {
        switch self {
        case .syscallFailed(let call, let path, let code):
            return "\(call) failed on \(path): \(String(cString: strerror(code))) (errno \(code))"
        case .notAFixtureRoot(let path):
            return """
                refusing to remove \(path): it has no \(FixtureTree.markerFileName) marker.
                Only a directory this generator created can be cleaned by it.
                """
        }
    }
}

public enum FixtureTree {
    /// Written into every fixture root, and checked before anything is removed.
    ///
    /// AGENTS.md, Data safety: "the user's real disk is never the deletion test
    /// subject". This generator is the only thing in the package that deletes a
    /// tree, so the guard belongs here — a mistyped path passed to `clean`
    /// should cost an error message, not somebody's home directory.
    public static let markerFileName = ".driveshark-fixture"

    /// One 4 KiB write into a 1 GiB hole (§2: Docker.raw reports 1 TiB apparent
    /// against 106.8 GB allocated, a 10x over-report).
    public static let sparseApparentBytes: Int64 = 1073741824
    public static let sparseWrittenBytes: Int64 = 4096

    /// "Flat directories with more than 65,535 entries are ordinary: mail
    /// stores, node module caches, sprite dumps" (snapshot-format.md, on why
    /// childCount is u32). 20,000 is under that line and still enough that a
    /// per-entry cost shows up in the test's own runtime.
    public static let flatEntryCount = 20000

    /// 64 nested directories. Deep enough that a recursive walker in a debug
    /// build is on notice, shallow enough to build in milliseconds.
    public static let deepLevels = 64

    public static let smallFileCount = 16

    public static let defaultSeed: UInt64 = 0x0D15EA5E

    // MARK: - make

    /// Build the tree at `root`, creating it if needed.
    ///
    /// Deterministic given `seed`: the same seed produces the same file sizes
    /// and the same bytes inside them, so two runs of the suite compare like
    /// with like and a failure is reproducible from the seed alone.
    @discardableResult
    public static func make(at root: String, seed: UInt64 = defaultSeed) throws -> FixtureManifest {
        var random = SplitMix64(seed: seed)

        try makeDirectory(root)
        try writeFile(root + "/" + markerFileName, bytes: Array("driveshark fixture tree\n".utf8))

        // --- sparse ---------------------------------------------------------
        try makeDirectory(root + "/sparse")
        let sparseRelative = "sparse/sparse.bin"
        try makeSparseFile(root + "/" + sparseRelative)

        // --- hardlink pair ---------------------------------------------------
        try makeDirectory(root + "/hardlink")
        let firstRelative = "hardlink/original.bin"
        let secondRelative = "hardlink/second-name.bin"
        // Big enough that a double count is unmistakable against block noise,
        // small enough to write instantly.
        let hardlinkPayload = randomBytes(count: 65536, using: &random)
        try writeFile(root + "/" + firstRelative, bytes: hardlinkPayload)
        guard link(root + "/" + firstRelative, root + "/" + secondRelative) == 0 else {
            throw FixtureError.syscallFailed("link", path: root + "/" + secondRelative, code: errno)
        }
        let hardlinkBytes = try allocatedBytes(root + "/" + firstRelative)

        // --- clone ------------------------------------------------------------
        try makeDirectory(root + "/clone")
        let cloneSourceRelative = "clone/source.bin"
        let cloneCopyRelative = "clone/copy.bin"
        try writeFile(root + "/" + cloneSourceRelative, bytes: randomBytes(count: 131072, using: &random))
        // Tolerated, not required. A volume without clone support, or a future
        // macOS that declines, must not fail the fixture — the outcome is
        // recorded and the tests that care check `cloneSucceeded` first.
        var cloneErrno: Int32 = 0
        if clonefile(root + "/" + cloneSourceRelative, root + "/" + cloneCopyRelative, 0) != 0 {
            cloneErrno = errno
        }

        // --- symlink to something enormous ------------------------------------
        try makeDirectory(root + "/symlink")
        let symlinkRelative = "symlink/to-sparse"
        // A RELATIVE target, so the tree can be moved without the link dangling
        // in a way that changes what lstat reports about it.
        guard symlink("../sparse/sparse.bin", root + "/" + symlinkRelative) == 0 else {
            throw FixtureError.syscallFailed("symlink", path: root + "/" + symlinkRelative, code: errno)
        }

        // A symlink to a DIRECTORY. Distinct from the one above, and the case
        // that catches a walker which forgot O_NOFOLLOW: `deep` is 64 levels of
        // real subtree, so a walker that follows this link counts all of it a
        // second time under a second name, and the totals silently double for
        // that subtree.
        let symlinkToDirectoryRelative = "symlink/to-directory"
        guard symlink("../deep", root + "/" + symlinkToDirectoryRelative) == 0 else {
            throw FixtureError.syscallFailed("symlink", path: root + "/" + symlinkToDirectoryRelative, code: errno)
        }

        // --- a directory the walk will be refused ------------------------------
        let deniedRelative = "denied"
        let deniedChildRelative = "denied/unreachable.bin"
        try makeDirectory(root + "/" + deniedRelative)
        let deniedPayload = randomBytes(count: 32768, using: &random)
        try writeFile(root + "/" + deniedChildRelative, bytes: deniedPayload)
        let deniedChildBytes = try allocatedBytes(root + "/" + deniedChildRelative)
        // Mode dropped LAST, once the contents exist. Note for anyone reading a
        // failure: root ignores this, so a suite run as root will see no EPERM
        // at all and the denied-subtree invariant cannot hold.
        guard chmod(root + "/" + deniedRelative, 0) == 0 else {
            throw FixtureError.syscallFailed("chmod", path: root + "/" + deniedRelative, code: errno)
        }

        // --- unicode ------------------------------------------------------------
        let unicode = try makeUnicodePair(root: root)

        // --- deep path ------------------------------------------------------------
        try makeDirectory(root + "/deep")
        var deepPath = "deep"
        for level in 0..<deepLevels {
            deepPath += String(format: "/d%02d", level)
            try makeDirectory(root + "/" + deepPath)
        }
        let deepLeafRelative = deepPath + "/leaf.bin"
        try writeFile(root + "/" + deepLeafRelative, bytes: randomBytes(count: 128, using: &random))

        // --- flat directory -----------------------------------------------------
        let flatRelative = "flat"
        try makeDirectory(root + "/" + flatRelative)
        // Zero-length, because the point is the ENTRY COUNT, not the bytes. On
        // APFS these cost no data blocks, so 20,000 of them add nothing to the
        // totals and cannot blur a byte assertion elsewhere in the tree.
        for index in 0..<flatEntryCount {
            let name = String(format: "e%05d", index)
            try writeFile(root + "/" + flatRelative + "/" + name, bytes: [])
        }

        // --- small files, where allocated EXCEEDS apparent ------------------------
        try makeDirectory(root + "/small")
        var smallFiles: [FixtureSmallFile] = []
        for index in 0..<smallFileCount {
            // 1...2048 bytes: always at least one byte, always under one 4 KiB
            // block, so allocated rounds UP past apparent every time (§2, the
            // ~/.zshrc case: 1,009 apparent against 4,096 allocated).
            let size = Int(random.next() % 2048) + 1
            let relative = String(format: "small/s%03d.bin", index)
            try writeFile(root + "/" + relative, bytes: randomBytes(count: size, using: &random))
            smallFiles.append(FixtureSmallFile(path: relative, apparentBytes: Int64(size)))
        }

        return FixtureManifest(
            root: root,
            seed: seed,
            sparseFile: sparseRelative,
            sparseApparentBytes: sparseApparentBytes,
            sparseWrittenBytes: sparseWrittenBytes,
            hardlinkFirst: firstRelative,
            hardlinkSecond: secondRelative,
            hardlinkBytes: hardlinkBytes,
            cloneSource: cloneSourceRelative,
            cloneCopy: cloneCopyRelative,
            cloneErrno: cloneErrno,
            symlink: symlinkRelative,
            symlinkToDirectory: symlinkToDirectoryRelative,
            deniedDirectory: deniedRelative,
            deniedChild: deniedChildRelative,
            deniedChildBytes: deniedChildBytes,
            unicodeNFCFile: unicode.nfcRelative,
            unicodeNFCNameBytes: unicode.nfcNameBytes,
            unicodeNFDFile: unicode.nfdRelative,
            unicodeNFDNameBytes: unicode.nfdNameBytes,
            deepRoot: "deep",
            deepLeaf: deepLeafRelative,
            deepLevels: deepLevels,
            flatDirectory: flatRelative,
            flatEntryCount: flatEntryCount,
            smallFiles: smallFiles
        )
    }

    // MARK: - clean

    /// Remove a fixture tree.
    ///
    /// Restores the mode on the denied directory first: a 000 directory cannot
    /// be emptied, so a teardown that skipped this would leave the tree behind
    /// on every run and the next `make` would meet a half-built one.
    public static func clean(at root: String) throws {
        var marker = stat()
        guard lstat(root + "/" + markerFileName, &marker) == 0 else {
            // Nothing to do if the root does not exist at all; refuse if it
            // exists but was not built here.
            var rootStat = stat()
            if lstat(root, &rootStat) != 0 { return }
            throw FixtureError.notAFixtureRoot(root)
        }

        // Best effort: if the denied directory is missing, the tree was already
        // partly cleaned and that is fine.
        _ = chmod(root + "/denied", 0o755)

        do {
            try FileManager.default.removeItem(atPath: root)
        } catch {
            throw FixtureError.syscallFailed("removeItem", path: root, code: errno)
        }
    }

    // MARK: - pieces

    /// A 1 GiB apparent file holding 4 KiB of data.
    ///
    /// ftruncate first, then one write at offset zero. The hole is what makes
    /// apparent and allocated disagree by three orders of magnitude, which is
    /// the entire point of drawing allocated (§2).
    private static func makeSparseFile(_ path: String) throws {
        let fd = open(path, O_CREAT | O_WRONLY | O_TRUNC, 0o644)
        guard fd >= 0 else { throw FixtureError.syscallFailed("open", path: path, code: errno) }
        defer { close(fd) }
        guard ftruncate(fd, off_t(sparseApparentBytes)) == 0 else {
            throw FixtureError.syscallFailed("ftruncate", path: path, code: errno)
        }
        let block = [UInt8](repeating: 0xA5, count: Int(sparseWrittenBytes))
        try block.withUnsafeBytes { raw in
            guard pwrite(fd, raw.baseAddress, raw.count, 0) == raw.count else {
                throw FixtureError.syscallFailed("pwrite", path: path, code: errno)
            }
        }
    }

    private struct UnicodePair {
        let nfcRelative: String
        let nfcNameBytes: [UInt8]
        let nfdRelative: String
        let nfdNameBytes: [UInt8]
    }

    /// The same word, spelled two ways, IN TWO DIRECTORIES.
    ///
    /// They cannot share one. Measured on this machine [verified: run]: with
    /// "caf\u{00E9}" (NFC) already present, creating "cafe\u{0301}" (NFD) in the
    /// same directory fails with EEXIST — APFS is normalization-INSENSITIVE, so
    /// the two spellings collide as one name.
    ///
    /// It is also normalization-PRESERVING: readdir hands back exactly the bytes
    /// that were written (63 61 66 C3 A9 for the NFC form), not a normalized
    /// version of them. That is the property the scanner must not destroy, and
    /// it is what the byte-exactness test asserts.
    ///
    /// So the fixture proves the round-trip, which is the real requirement,
    /// rather than proving a coexistence the filesystem does not offer.
    private static func makeUnicodePair(root: String) throws -> UnicodePair {
        try makeDirectory(root + "/unicode")
        try makeDirectory(root + "/unicode/nfc")
        try makeDirectory(root + "/unicode/nfd")

        // Built from bytes rather than from Swift string literals on purpose: a
        // literal in a source file is at the mercy of whatever normalization the
        // editor that saved it applied.
        let nfcName: [UInt8] = [0x63, 0x61, 0x66, 0xC3, 0xA9]              // café
        let nfdName: [UInt8] = [0x63, 0x61, 0x66, 0x65, 0xCC, 0x81]        // cafe + combining acute

        let nfcRelative = "unicode/nfc/" + String(decoding: nfcName, as: UTF8.self)
        let nfdRelative = "unicode/nfd/" + String(decoding: nfdName, as: UTF8.self)
        try writeFile(root + "/" + nfcRelative, bytes: Array("nfc\n".utf8))
        try writeFile(root + "/" + nfdRelative, bytes: Array("nfd\n".utf8))

        return UnicodePair(
            nfcRelative: nfcRelative,
            nfcNameBytes: nfcName,
            nfdRelative: nfdRelative,
            nfdNameBytes: nfdName
        )
    }

    private static func makeDirectory(_ path: String) throws {
        if mkdir(path, 0o755) == 0 { return }
        if errno == EEXIST { return }
        throw FixtureError.syscallFailed("mkdir", path: path, code: errno)
    }

    private static func writeFile(_ path: String, bytes: [UInt8]) throws {
        let fd = open(path, O_CREAT | O_WRONLY | O_TRUNC, 0o644)
        guard fd >= 0 else { throw FixtureError.syscallFailed("open", path: path, code: errno) }
        defer { close(fd) }
        guard !bytes.isEmpty else { return }
        try bytes.withUnsafeBytes { raw in
            var written = 0
            while written < raw.count {
                let n = write(fd, raw.baseAddress!.advanced(by: written), raw.count - written)
                if n > 0 { written += n; continue }
                if n < 0 && errno == EINTR { continue }
                throw FixtureError.syscallFailed("write", path: path, code: errno)
            }
        }
    }

    private static func allocatedBytes(_ path: String) throws -> Int64 {
        var st = stat()
        guard lstat(path, &st) == 0 else {
            throw FixtureError.syscallFailed("lstat", path: path, code: errno)
        }
        return Int64(st.st_blocks) * 512
    }

    private static func randomBytes(count: Int, using random: inout SplitMix64) -> [UInt8] {
        var bytes = [UInt8]()
        bytes.reserveCapacity(count)
        while bytes.count < count {
            var word = random.next()
            for _ in 0..<8 where bytes.count < count {
                bytes.append(UInt8(truncatingIfNeeded: word))
                word >>= 8
            }
        }
        return bytes
    }
}

/// SplitMix64. Chosen because it is eight lines long and its output does not
/// depend on a platform library that could change between toolchains — a
/// fixture that is only reproducible on one machine is not reproducible.
struct SplitMix64 {
    private var state: UInt64

    init(seed: UInt64) {
        self.state = seed
    }

    mutating func next() -> UInt64 {
        state = state &+ 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
}
