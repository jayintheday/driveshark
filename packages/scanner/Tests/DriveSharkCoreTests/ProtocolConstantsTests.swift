// ProtocolConstantsTests.swift — the Swift side of the lockstep pair, checked
// against docs/snapshot-format.md.
//
// The TypeScript half of this job is protocol-lockstep.test.ts, which greps
// Protocol.swift and asserts the two files agree. That test can only prove the
// two sides MATCH. These tests prove this side is INTERNALLY CONSISTENT with
// the frozen document — that the offsets do not overlap, that the masks are
// the bits they claim to be, that the record is the size it says it is.
//
// Both halves matter. Two files that agree on a wrong number are still wrong.

import Testing
import Foundation
@testable import DriveSharkCore

@Suite("Protocol constants")
struct ProtocolConstantsTests {

    @Test("the versions and the record stride are what the frozen documents say")
    func frozenValues() {
        #expect(Wire.PROTOCOL_VERSION == 1)
        #expect(Snapshot.SNAPSHOT_FORMAT_VERSION == 1)
        #expect(Snapshot.RECORD_SIZE == 32)
        #expect(Snapshot.HEADER_SIZE == 128)
        #expect(Snapshot.ROOT_INDEX == 0)
        #expect(Snapshot.NODES_OFFSET == 128)
        #expect(Snapshot.NAME_MAX == 255)
        #expect(Wire.MAX_LINE_BYTES == 1048576)
        #expect(WalkTuning.BULK_BUFFER_BYTES == 262144)
    }

    @Test("the magic is the ASCII bytes DKS1 read little-endian")
    func magicSpellsDKS1() {
        // snapshot-format.md gives the magic as u32 'DKS1' and says the format
        // is little-endian throughout. That fixes the value: the file begins
        // with 'D' 'K' 'S' '1', so a little-endian u32 read of those four bytes
        // is 0x31534B44. Anything else means one side is writing the tag
        // reversed, which produces a file that fails its own magic check.
        let bytes: [UInt8] = [0x44, 0x4B, 0x53, 0x31]   // D K S 1
        let asLittleEndian = bytes.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self) }
        #expect(UInt32(Snapshot.MAGIC_U32_LE) == asLittleEndian)
        // The two spellings of the same four bytes must agree, or a writer that
        // assembled the word the other way round would produce a file that
        // hexdumps as "1SKD" and still passes its own magic check.
        #expect(String(decoding: bytes, as: UTF8.self) == Snapshot.MAGIC_BYTES)
        #expect(Array(Snapshot.MAGIC_BYTES.utf8) == bytes)
        #expect(Snapshot.SECTION_ALIGNMENT == 8)
        #expect(Snapshot.HEADER_SIZE % Snapshot.SECTION_ALIGNMENT == 0)
        #expect(Snapshot.RECORD_SIZE % Snapshot.SECTION_ALIGNMENT == 0)
    }

    @Test("header fields tile the header without overlapping or running past it")
    func headerLayout() {
        // (offset, width) in document order.
        let fields: [(String, Int, Int)] = [
            ("magic", Snapshot.HEADER_OFFSET_MAGIC, 4),
            ("formatVersion", Snapshot.HEADER_OFFSET_FORMAT_VERSION, 4),
            ("headerSize", Snapshot.HEADER_OFFSET_HEADER_SIZE, 4),
            ("flags", Snapshot.HEADER_OFFSET_FLAGS, 4),
            ("nodeCount", Snapshot.HEADER_OFFSET_NODE_COUNT, 4),
            ("rootIndex", Snapshot.HEADER_OFFSET_ROOT_INDEX, 4),
            ("nodesOffset", Snapshot.HEADER_OFFSET_NODES_OFFSET, 8),
            ("namesOffset", Snapshot.HEADER_OFFSET_NAMES_OFFSET, 8),
            ("namesLength", Snapshot.HEADER_OFFSET_NAMES_LENGTH, 8),
            ("manifestOffset", Snapshot.HEADER_OFFSET_MANIFEST_OFFSET, 8),
            ("manifestLength", Snapshot.HEADER_OFFSET_MANIFEST_LENGTH, 8),
            ("scanIdLo", Snapshot.HEADER_OFFSET_SCAN_ID_LO, 8),
            ("scanIdHi", Snapshot.HEADER_OFFSET_SCAN_ID_HI, 8),
            ("startedAtMs", Snapshot.HEADER_OFFSET_STARTED_AT_MS, 8),
            ("finishedAtMs", Snapshot.HEADER_OFFSET_FINISHED_AT_MS, 8),
        ]

        var cursor = 0
        for (name, offset, width) in fields {
            #expect(offset == cursor, "\(name) should start at \(cursor), not \(offset)")
            // "Every multi-byte field lands on its natural alignment, so a
            // reader may map the header as a struct rather than parsing it
            // field by field." That promise is only true if it is checked.
            #expect(offset % width == 0, "\(name) at \(offset) is not \(width)-byte aligned")
            cursor += width
        }
        #expect(cursor == Snapshot.HEADER_OFFSET_RESERVED)
        #expect(Snapshot.HEADER_OFFSET_RESERVED + 32 == Snapshot.HEADER_SIZE)
    }

    @Test("node record fields tile exactly 32 bytes")
    func nodeRecordLayout() {
        let fields: [(String, Int, Int)] = [
            ("size", Snapshot.NODE_OFFSET_SIZE, 8),
            ("firstChild", Snapshot.NODE_OFFSET_FIRST_CHILD, 4),
            ("childCount", Snapshot.NODE_OFFSET_CHILD_COUNT, 4),
            ("parent", Snapshot.NODE_OFFSET_PARENT, 4),
            ("nameOffset", Snapshot.NODE_OFFSET_NAME_OFFSET, 4),
            ("descendants", Snapshot.NODE_OFFSET_DESCENDANTS, 4),
            ("nameLength", Snapshot.NODE_OFFSET_NAME_LENGTH, 1),
            ("depth", Snapshot.NODE_OFFSET_DEPTH, 1),
            ("flags", Snapshot.NODE_OFFSET_FLAGS, 2),
        ]

        var cursor = 0
        for (name, offset, width) in fields {
            #expect(offset == cursor, "\(name) should start at \(cursor), not \(offset)")
            #expect(offset % width == 0, "\(name) at \(offset) is not \(width)-byte aligned")
            cursor += width
        }
        // "no padding, no pointers" — the fields must account for every byte,
        // because the stride is what makes nodes[i] an index rather than a scan.
        #expect(cursor == Snapshot.RECORD_SIZE)
    }

    @Test("every flag mask is one shifted by its own bit position")
    func flagMasksMatchBits() {
        // Protocol.swift declares both families as bare literals, because the
        // lockstep grep on the far side reads text and cannot evaluate `1 << 3`.
        // Which means nothing in the file itself proves 512 is bit 9 — this does.
        let pairs: [(String, Int, Int)] = [
            ("directory", NodeFlag.FLAG_DIRECTORY_BIT, NodeFlag.FLAG_DIRECTORY),
            ("symlink", NodeFlag.FLAG_SYMLINK_BIT, NodeFlag.FLAG_SYMLINK),
            ("dataless", NodeFlag.FLAG_DATALESS_BIT, NodeFlag.FLAG_DATALESS),
            ("package", NodeFlag.FLAG_PACKAGE_BIT, NodeFlag.FLAG_PACKAGE),
            ("hardlinkDeduped", NodeFlag.FLAG_HARDLINK_DEDUPED_BIT, NodeFlag.FLAG_HARDLINK_DEDUPED),
            ("apparentExceedsAllocated", NodeFlag.FLAG_APPARENT_EXCEEDS_ALLOCATED_BIT, NodeFlag.FLAG_APPARENT_EXCEEDS_ALLOCATED),
            ("accessDenied", NodeFlag.FLAG_ACCESS_DENIED_BIT, NodeFlag.FLAG_ACCESS_DENIED),
            ("mountPoint", NodeFlag.FLAG_MOUNT_POINT_BIT, NodeFlag.FLAG_MOUNT_POINT),
            ("firmlinkSkipped", NodeFlag.FLAG_FIRMLINK_SKIPPED_BIT, NodeFlag.FLAG_FIRMLINK_SKIPPED),
            ("aggregate", NodeFlag.FLAG_AGGREGATE_BIT, NodeFlag.FLAG_AGGREGATE),
            ("truncated", NodeFlag.FLAG_TRUNCATED_BIT, NodeFlag.FLAG_TRUNCATED),
            ("protected", NodeFlag.FLAG_PROTECTED_BIT, NodeFlag.FLAG_PROTECTED),
        ]

        for (index, entry) in pairs.enumerated() {
            let (name, bit, mask) = entry
            // Document order IS bit order: "directory is bit 0, protected is
            // bit 11".
            #expect(bit == index, "\(name) should be bit \(index)")
            #expect(mask == 1 << bit, "\(name) mask \(mask) does not match bit \(bit)")
        }

        // Bits 12 to 15 are reserved and written as zero.
        #expect(NodeFlag.FLAG_RESERVED_MASK == 0xF000)
        let assigned = pairs.reduce(0) { $0 | $1.2 }
        #expect(assigned & NodeFlag.FLAG_RESERVED_MASK == 0)
        #expect(assigned | NodeFlag.FLAG_RESERVED_MASK == 0xFFFF)

        #expect(HeaderFlag.HEADER_FLAG_COMPACT_BIT == 0)
        #expect(HeaderFlag.HEADER_FLAG_COMPACT == 1 << HeaderFlag.HEADER_FLAG_COMPACT_BIT)
    }

    @Test("the flags fit the u16 the record gives them")
    func flagsFitTheField() {
        // nameLength is u8 and flags is u16; a thirteenth flag is fine, a
        // seventeenth is a format change.
        #expect(NodeFlag.FLAG_PROTECTED <= 0xFFFF)
        #expect(Snapshot.NAME_MAX <= Int(UInt8.max))
    }

    @Test("exit codes are the five the contract names")
    func exitCodes() {
        #expect(ExitCode.EXIT_OK == 0)
        #expect(ExitCode.EXIT_ERROR == 1)
        #expect(ExitCode.EXIT_REFUSED == 2)
        #expect(ExitCode.EXIT_RECONCILIATION_DRIFT == 3)
        // 128 + SIGINT, even though cancellation arrives as SIGTERM.
        #expect(ExitCode.EXIT_CANCELLED == 130)
        #expect(ExitCode.EXIT_CANCELLED == 128 + Int(SIGINT))
    }

    @Test("Protocol.swift stays greppable from TypeScript")
    func lockstepFileShape() throws {
        // protocol-lockstep.test.ts reads this file as TEXT. Two things would
        // silently break it, and neither is visible in Swift: a value that is an
        // expression rather than a literal, and a numeric underscore separator,
        // which JavaScript's Number() turns into NaN rather than an error.
        let path = coreSourcesDirectory() + "/Protocol.swift"
        let source = try String(contentsOfFile: path, encoding: .utf8)

        var declarations = 0
        for rawLine in source.split(separator: "\n", omittingEmptySubsequences: false) {
            let line = rawLine.trimmingCharacters(in: .whitespaces)
            guard line.hasPrefix("public static let ") else { continue }
            declarations += 1

            let parts = line.dropFirst("public static let ".count).split(separator: "=", maxSplits: 1)
            #expect(parts.count == 2, "not a simple NAME = value declaration: \(line)")
            guard parts.count == 2 else { continue }

            let name = parts[0].trimmingCharacters(in: .whitespaces)
            let value = parts[1].trimmingCharacters(in: .whitespaces)

            // No type annotations: the pattern must be uniform for a text scan.
            #expect(!name.contains(":"), "\(name) carries a type annotation, which the far-side grep does not expect")
            #expect(!value.contains("_"), "\(name) uses a numeric underscore separator; JavaScript Number() returns NaN for it")

            let isStringLiteral = value.hasPrefix("\"") && value.hasSuffix("\"")
            let isNumericLiteral = Int(value) != nil
                || (value.hasPrefix("0x") && Int(value.dropFirst(2), radix: 16) != nil)
            #expect(
                isStringLiteral || isNumericLiteral,
                "\(name) = \(value) is not a bare literal; the far side reads text and cannot evaluate expressions"
            )
        }

        // A sanity floor, so a refactor that empties the file cannot pass this
        // test by having nothing to check.
        #expect(declarations >= 50, "only \(declarations) lockstep declarations found")
    }
}
