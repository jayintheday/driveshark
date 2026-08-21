// BulkRecord.swift — the getattrlistbulk record parse.
//
// THIS FILE IS THE ONLY PLACE IN THE PACKAGE WHERE RAW BUFFER ARITHMETIC
// LIVES. Everything else receives parsed `BulkRecord` values. That is a
// containment boundary, not an organisational preference: the buffer here is
// written by the kernel at offsets the kernel chose, and a mistake in it is a
// crash inside somebody's scan rather than a wrong number on a chart.
//
// The layout rules below are hard-won measurements from
// FILESYSTEM-SEMANTICS.md §5 ("Practical notes on getattrlistbulk", marked
// [M, learned the hard way]) and from tools/walkbench.swift, which is a working
// parse. They are the specification for this file:
//
//   1. Returned attributes appear in ASCENDING BIT ORDER, not the order you
//      listed them. ATTR_CMN_ERROR is 0x20000000 and lands after
//      ATTR_CMN_OBJTYPE (0x8). "Mis-ordering your parse causes a segfault, not
//      a wrong answer."
//   2. ATTR_CMN_RETURNED_ATTRS is always emitted FIRST, despite being the
//      highest bit (0x80000000). Use it to know which fields are actually
//      present — directories do not return fileattr fields at all.
//   3. attrreference_t.attr_dataoffset is relative to THE ADDRESS OF THE
//      ATTRREFERENCE ITSELF, not to the start of the record.
//   4. Use a large buffer (256 KB) and loop until the call returns 0.
//
// And one rule of this file's own, which walkbench did not need and a product
// scanner does: EVERY READ IS BOUNDS-CHECKED, against both the buffer and the
// record's own declared length. A truncated or malformed buffer must throw.
// It must never crash, and it must never read past the end. The fuzz test in
// DriveSharkCoreTests exists to hold this file to that.
//
// Attribute sizes and the absence of alignment padding are not assumed: xnu
// packs attribute values contiguously, and `test_bulk_matches_lstat` proves the
// cursor arithmetic against lstat's answers on a real directory every run.

import Foundation

// MARK: - Errors

/// Why a buffer could not be parsed. Every case carries the offset it failed
/// at, because the useful question about a malformed record is always "how far
/// in", and a crash answers it with a core file instead.
public enum BulkParseError: Error, Equatable, CustomStringConvertible {
    /// The record claims a length that runs past the end of the data the kernel
    /// said it wrote, or is too short to hold even its own header.
    case recordLengthOutOfRange(offset: Int, length: UInt32, available: Int)
    /// A fixed-width attribute would have been read past the end of the record
    /// or the buffer.
    case fieldOutOfBounds(offset: Int, needed: Int, available: Int)
    /// An attrreference pointed outside the buffer. This is the one that
    /// segfaults if it is not checked, because the offset is attacker-shaped
    /// data as far as this parser is concerned.
    case referenceOutOfBounds(offset: Int, dataOffset: Int32, length: UInt32)
    /// The kernel said there were more entries than the buffer contains.
    case truncatedBatch(parsed: Int, expected: Int)

    public var description: String {
        switch self {
        case .recordLengthOutOfRange(let offset, let length, let available):
            return "record at \(offset) declares length \(length) with only \(available) bytes available"
        case .fieldOutOfBounds(let offset, let needed, let available):
            return "field at \(offset) needs \(needed) bytes, \(available) available"
        case .referenceOutOfBounds(let offset, let dataOffset, let length):
            return "attrreference at \(offset) points to +\(dataOffset) for \(length) bytes, outside the buffer"
        case .truncatedBatch(let parsed, let expected):
            return "parsed \(parsed) of \(expected) records before the buffer ran out"
        }
    }
}

// MARK: - The parsed record

/// Which attributes the kernel actually returned for one entry.
///
/// Presence is not a formality. Directories return no fileattr fields, so
/// `allocatedSize` on a directory record is absent rather than zero — and code
/// that cannot tell those apart is code that silently attributes zero bytes to
/// something it failed to measure.
public struct BulkPresence: Equatable {
    public var name = false
    public var deviceID = false
    public var objectType = false
    public var fileFlags = false
    public var fileID = false
    public var error = false
    public var linkCount = false
    public var apparentSize = false
    public var allocatedSize = false
}

public struct BulkRecord {
    /// The name as RAW BYTES. snapshot-format.md requires names to round-trip
    /// byte-exact: an NFC name and its NFD spelling are different byte
    /// sequences and both are legal, and Swift's String compares them EQUAL
    /// under canonical equivalence. So the bytes are the value and the String
    /// is a view of it — never the other way round.
    public var nameBytes: [UInt8] = []

    /// Lossy on purpose: invalid UTF-8 becomes U+FFFD. For display and logging.
    /// Anything that must be exact uses `nameBytes`.
    public var name: String { String(decoding: nameBytes, as: UTF8.self) }

    /// ATTR_CMN_DEVID. The device this entry lives on — half the hardlink key,
    /// and the mount-crossing backstop: a child whose device differs from its
    /// parent's begins a different volume (§1).
    public var deviceID: Int32 = 0

    /// VDIR, VREG, VLNK and friends, from ATTR_CMN_OBJTYPE.
    public var objectType: UInt32 = 0

    /// st_flags: SF_FIRMLINK (skip it, §1), SF_DATALESS (never materialize it,
    /// §2), SF_IMMUTABLE and SF_RESTRICTED (refuse deletion, §7).
    public var fileFlags: UInt32 = 0

    public var fileID: UInt64 = 0

    /// ATTR_CMN_ERROR. Non-zero means the kernel could not gather this entry's
    /// attributes; the other fields are then not to be trusted.
    public var errorCode: Int32 = 0

    public var linkCount: UInt32 = 0

    /// ATTR_FILE_TOTALSIZE. The number that over-reports a sparse file by 10x.
    /// Per-file detail only, clearly labelled — never summed into a chart (§2).
    public var apparentSize: Int64 = 0

    /// ATTR_FILE_ALLOCSIZE. THE number the visualisation draws (§2).
    public var allocatedSize: Int64 = 0

    public var present = BulkPresence()

    public var isDirectory: Bool { present.objectType && objectType == UInt32(VDIR.rawValue) }
    public var isSymlink: Bool { present.objectType && objectType == UInt32(VLNK.rawValue) }
    public var isRegularFile: Bool { present.objectType && objectType == UInt32(VREG.rawValue) }

    /// FILESYSTEM-SEMANTICS.md §1: walking both `/` and the Data volume counts
    /// the same bytes twice, so a firmlink is skipped.
    public var isFirmlink: Bool { present.fileFlags && (fileFlags & UInt32(SF_FIRMLINK)) != 0 }

    /// §2: contents evicted to iCloud. Near-zero local blocks against a real
    /// apparent size, and it must never be materialized.
    public var isDataless: Bool { present.fileFlags && (fileFlags & UInt32(SF_DATALESS)) != 0 }

    public var isHardlinked: Bool { present.linkCount && linkCount > 1 }

    public init() {}
}

// MARK: - The attribute request

/// The attrlist this package asks for, in one place so the request and the
/// parse cannot drift apart. If an attribute is added here it MUST also be
/// added to the parse below, at its ascending-bit-order position — that is the
/// coupling the containment rule exists to keep visible.
public enum BulkAttributes {
    // Common attributes, listed here in ascending bit order so this block reads
    // in the same order the parse does.
    //   ATTR_CMN_NAME     0x00000001
    //   ATTR_CMN_DEVID    0x00000002
    //   ATTR_CMN_OBJTYPE  0x00000008
    //   ATTR_CMN_FLAGS    0x00040000
    //   ATTR_CMN_FILEID   0x02000000
    //   ATTR_CMN_ERROR    0x20000000
    //   ATTR_CMN_RETURNED_ATTRS 0x80000000  (emitted first regardless)
    //
    // DEVID is not decoration. The contract requires an st_dev-change backstop
    // behind the firmlink skip — "a child whose st_dev differs from its parent's
    // is a mount crossing and stops the walk" — and it is half of the (dev, ino)
    // hardlink key. Without it the concurrent walker would have to lstat every
    // entry to learn either, which is the syscall getattrlistbulk exists to
    // avoid.
    public static let commonAttributes: attrgroup_t =
        attrgroup_t(ATTR_CMN_RETURNED_ATTRS)
        | attrgroup_t(ATTR_CMN_NAME)
        | attrgroup_t(ATTR_CMN_DEVID)
        | attrgroup_t(ATTR_CMN_OBJTYPE)
        | attrgroup_t(ATTR_CMN_FLAGS)
        | attrgroup_t(ATTR_CMN_FILEID)
        | attrgroup_t(ATTR_CMN_ERROR)

    // File attributes, likewise ascending:
    //   ATTR_FILE_LINKCOUNT 0x00000001
    //   ATTR_FILE_TOTALSIZE 0x00000002
    //   ATTR_FILE_ALLOCSIZE 0x00000004
    //
    // TOTALSIZE is requested although the chart never draws it: it is what the
    // `apparentExceedsAllocated` flag is computed from, and the inspector needs
    // it to explain a surprising number without a second stat (per the flag's
    // own definition in snapshot-format.md).
    public static let fileAttributes: attrgroup_t =
        attrgroup_t(ATTR_FILE_LINKCOUNT)
        | attrgroup_t(ATTR_FILE_TOTALSIZE)
        | attrgroup_t(ATTR_FILE_ALLOCSIZE)

    public static func makeAttributeList() -> attrlist {
        var list = attrlist()
        list.bitmapcount = u_short(ATTR_BIT_MAP_COUNT)
        list.commonattr = commonAttributes
        list.fileattr = fileAttributes
        return list
    }
}

// MARK: - The parse

public enum BulkParser {
    /// Size of the fixed part every record begins with: a u32 length, then the
    /// returned-attributes set.
    static let recordHeaderSize = MemoryLayout<UInt32>.size + MemoryLayout<attribute_set_t>.size

    /// Parse one batch, calling `body` once per record.
    ///
    /// `entryCount` is what getattrlistbulk returned. It is treated as a claim
    /// to be checked, not a fact: if the buffer runs out first this throws
    /// rather than reading whatever follows it in the address space.
    public static func forEachRecord(
        in buffer: UnsafeRawBufferPointer,
        entryCount: Int,
        _ body: (BulkRecord) throws -> Void
    ) throws {
        var offset = 0
        var parsed = 0
        while parsed < entryCount {
            guard offset + MemoryLayout<UInt32>.size <= buffer.count else {
                throw BulkParseError.truncatedBatch(parsed: parsed, expected: entryCount)
            }
            let (record, length) = try parseRecord(in: buffer, at: offset)
            try body(record)
            offset += Int(length)
            parsed += 1
        }
    }

    /// Convenience for tests and for code that is not on the hot path.
    public static func parseBatch(in buffer: UnsafeRawBufferPointer, entryCount: Int) throws -> [BulkRecord] {
        var records: [BulkRecord] = []
        records.reserveCapacity(entryCount)
        try forEachRecord(in: buffer, entryCount: entryCount) { records.append($0) }
        return records
    }

    /// Parse the record beginning at `start`, returning it and its declared
    /// length so the caller can advance.
    ///
    /// The advance is BY THE DECLARED LENGTH FROM THE RECORD'S START, never by
    /// however far the field cursor happened to reach. Variable-length data
    /// (the name) lives after the fixed fields, and a record may carry padding
    /// the parse never looks at.
    static func parseRecord(in buffer: UnsafeRawBufferPointer, at start: Int) throws -> (BulkRecord, UInt32) {
        var cursor = Cursor(buffer: buffer, offset: start, limit: buffer.count)

        let declaredLength: UInt32 = try cursor.take(UInt32.self)
        let length = Int(declaredLength)
        // A zero or absurd length would loop forever or walk off the end. Both
        // are the kernel telling us something we do not understand, and the
        // only safe response is to stop.
        guard length >= recordHeaderSize, start <= buffer.count - length else {
            throw BulkParseError.recordLengthOutOfRange(
                offset: start, length: declaredLength, available: buffer.count - start
            )
        }
        // From here on the record is its own limit: a field may not be read out
        // of the next record even though that memory is inside the buffer.
        cursor.limit = start + length

        let returned: attribute_set_t = try cursor.take(attribute_set_t.self)

        var record = BulkRecord()

        // --- common attributes, ASCENDING BIT ORDER ---------------------------
        // Order is the whole game here. See the header comment: getting it wrong
        // is a segfault, not a wrong answer.

        // ATTR_CMN_NAME (0x00000001)
        if returned.commonattr & attrgroup_t(ATTR_CMN_NAME) != 0 {
            record.nameBytes = try cursor.takeReferencedBytes()
            record.present.name = true
        }

        // ATTR_CMN_DEVID (0x00000002)
        //
        // dev_t is a 32-bit signed integer on Darwin, and it is read as one
        // here rather than widened, because it is compared against
        // `stat.st_dev` which has the same type.
        if returned.commonattr & attrgroup_t(ATTR_CMN_DEVID) != 0 {
            record.deviceID = Int32(bitPattern: try cursor.take(UInt32.self))
            record.present.deviceID = true
        }

        // ATTR_CMN_OBJTYPE (0x00000008)
        //
        // Read as a bare UInt32, which fsobj_type_t is. Converting through
        // Int32 to get at a `rawValue` TRAPS on any value above Int32.max, and
        // a corrupted or unexpected objtype is data, not a programming error —
        // the fuzz test found this by feeding the parser random bytes and
        // taking the whole process down with "Not enough bits to represent the
        // passed value". A parser whose input is written by the kernel must not
        // have a single arithmetic trap in it.
        if returned.commonattr & attrgroup_t(ATTR_CMN_OBJTYPE) != 0 {
            record.objectType = try cursor.take(UInt32.self)
            record.present.objectType = true
        }

        // ATTR_CMN_FLAGS (0x00040000)
        if returned.commonattr & attrgroup_t(ATTR_CMN_FLAGS) != 0 {
            record.fileFlags = try cursor.take(UInt32.self)
            record.present.fileFlags = true
        }

        // ATTR_CMN_FILEID (0x02000000)
        if returned.commonattr & attrgroup_t(ATTR_CMN_FILEID) != 0 {
            record.fileID = try cursor.take(UInt64.self)
            record.present.fileID = true
        }

        // ATTR_CMN_ERROR (0x20000000)
        if returned.commonattr & attrgroup_t(ATTR_CMN_ERROR) != 0 {
            record.errorCode = Int32(bitPattern: try cursor.take(UInt32.self))
            record.present.error = true
        }

        // --- file attributes, ASCENDING BIT ORDER ----------------------------
        // Absent entirely for directories, which is why presence is tracked
        // rather than defaulted.

        // ATTR_FILE_LINKCOUNT (0x00000001)
        if returned.fileattr & attrgroup_t(ATTR_FILE_LINKCOUNT) != 0 {
            record.linkCount = try cursor.take(UInt32.self)
            record.present.linkCount = true
        }

        // ATTR_FILE_TOTALSIZE (0x00000002)
        if returned.fileattr & attrgroup_t(ATTR_FILE_TOTALSIZE) != 0 {
            record.apparentSize = Int64(try cursor.take(off_t.self))
            record.present.apparentSize = true
        }

        // ATTR_FILE_ALLOCSIZE (0x00000004)
        if returned.fileattr & attrgroup_t(ATTR_FILE_ALLOCSIZE) != 0 {
            record.allocatedSize = Int64(try cursor.take(off_t.self))
            record.present.allocatedSize = true
        }

        return (record, declaredLength)
    }

    /// A bounds-checked read head over the kernel's buffer.
    ///
    /// Every read goes through `take`, and `take` is the only place in the
    /// package that turns an offset into a value. There is deliberately no
    /// unchecked variant to reach for on the hot path: the cost is one compare
    /// per field against a crash in a process holding somebody's whole scan,
    /// and Package.swift refuses `-Ounchecked` for the same reason.
    struct Cursor {
        let buffer: UnsafeRawBufferPointer
        var offset: Int
        var limit: Int

        mutating func take<T>(_ type: T.Type) throws -> T {
            let size = MemoryLayout<T>.size
            guard offset >= 0, size <= limit - offset else {
                throw BulkParseError.fieldOutOfBounds(
                    offset: offset, needed: size, available: max(0, limit - offset)
                )
            }
            // loadUnaligned because the kernel packs attribute values
            // contiguously with no alignment padding, so an off_t routinely
            // lands on a 4-byte boundary. A plain load would be undefined
            // behaviour on exactly the records that matter most.
            let value = buffer.loadUnaligned(fromByteOffset: offset, as: T.self)
            offset += size
            return value
        }

        /// Read an attrreference_t and return the bytes it points at, with the
        /// trailing NUL stripped.
        ///
        /// THE OFFSET IS RELATIVE TO THE ADDRESS OF THE ATTRREFERENCE ITSELF
        /// (FILESYSTEM-SEMANTICS.md §5), which is why the reference's own
        /// position is captured before it is consumed.
        mutating func takeReferencedBytes() throws -> [UInt8] {
            let referencePosition = offset
            let reference = try take(attrreference_t.self)

            let dataStart = referencePosition + Int(reference.attr_dataoffset)
            let dataLength = Int(reference.attr_length)

            // Checked against the WHOLE BUFFER rather than the record, because
            // the referenced data is allowed to sit outside the fixed section,
            // and checked for overflow because attr_dataoffset is a signed
            // 32-bit value that arrives as data.
            guard dataLength >= 0,
                  dataStart >= 0,
                  dataStart <= buffer.count,
                  dataLength <= buffer.count - dataStart else {
                throw BulkParseError.referenceOutOfBounds(
                    offset: referencePosition,
                    dataOffset: reference.attr_dataoffset,
                    length: reference.attr_length
                )
            }

            guard dataLength > 0 else { return [] }

            // attr_length counts the terminating NUL for a name. Strip exactly
            // one, and only if it is actually there — a name is arbitrary bytes
            // and the length is what bounds it, never a scan for a terminator.
            var end = dataStart + dataLength
            if buffer[end - 1] == 0 { end -= 1 }
            guard end > dataStart else { return [] }
            return Array(buffer[dataStart..<end])
        }
    }
}

// MARK: - The enumerator

/// One directory's entries, read through getattrlistbulk.
///
/// Owns the 256 KB buffer (FILESYSTEM-SEMANTICS.md §5: "use a large buffer
/// (256 KB worked well) and loop until the call returns 0"), which is also the
/// cancellation quantum — the contract checks the SIGTERM flag BETWEEN batches,
/// so a cancelled scan is bounded by one batch rather than by the size of the
/// volume.
public final class BulkEnumerator {
    private let buffer: UnsafeMutableRawPointer
    private let bufferSize: Int
    private var attributeList = BulkAttributes.makeAttributeList()

    public init(bufferSize: Int = WalkTuning.BULK_BUFFER_BYTES) {
        self.bufferSize = bufferSize
        self.buffer = UnsafeMutableRawPointer.allocate(byteCount: bufferSize, alignment: 8)
    }

    deinit {
        buffer.deallocate()
    }

    /// The raw batch, for tests that want to look at the kernel's bytes rather
    /// than at parsed records. Returns the entry count and a view of the buffer;
    /// the view is only valid until the next call.
    public func nextBatch(fileDescriptor: Int32) throws -> (entryCount: Int, bytes: UnsafeRawBufferPointer)? {
        var count: Int32 = 0
        while true {
            count = Int32(getattrlistbulk(fileDescriptor, &attributeList, buffer, bufferSize, 0))
            if count >= 0 { break }
            if errno == EINTR { continue }
            throw DirectoryOpenError(path: "", code: errno)
        }
        // Zero is end-of-directory, not an error: loop until the call returns 0.
        guard count > 0 else { return nil }
        return (Int(count), UnsafeRawBufferPointer(start: buffer, count: bufferSize))
    }

    /// Every entry in one directory, parsed.
    public func forEachEntry(
        fileDescriptor: Int32,
        _ body: (BulkRecord) throws -> Void
    ) throws {
        while let batch = try nextBatch(fileDescriptor: fileDescriptor) {
            try BulkParser.forEachRecord(in: batch.bytes, entryCount: batch.entryCount, body)
        }
    }
}
