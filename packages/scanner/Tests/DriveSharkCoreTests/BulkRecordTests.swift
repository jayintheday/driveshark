// BulkRecordTests.swift — the record parser, against a golden buffer, against
// the kernel, and against garbage.
//
// Three kinds of test, because the parser has three ways to be wrong:
//
//   1. A hand-built buffer with known bytes proves the LAYOUT RULES — above all
//      that attr_dataoffset is relative to the attrreference and not to the
//      record, which is the rule most likely to be "fixed" by someone who has
//      not read FILESYSTEM-SEMANTICS.md §5.
//   2. A real buffer from a real directory, checked against lstat, proves the
//      parse agrees with the kernel about actual files — including that
//      directories return no fileattr fields at all.
//   3. Truncated and corrupted buffers prove it FAILS SAFELY. This is the one
//      that matters most in production: the parser's input is written by the
//      kernel at offsets the kernel chose, and a bounds check that is missing
//      is a crash inside somebody's scan rather than a wrong number.

import Testing
import Foundation
@testable import DriveSharkCore

@Suite("Bulk record parser")
struct BulkRecordTests {

    // MARK: - A hand-built golden buffer

    /// Builds one record with every attribute this package requests, laid out
    /// exactly as the kernel lays them out: fixed fields in ascending
    /// attribute-bit order, variable-length name data after them.
    ///
    ///   0   u32               record length
    ///   4   attribute_set_t   returned attributes            (20 bytes)
    ///   24  attrreference_t   ATTR_CMN_NAME                  (8 bytes)
    ///   32  i32               ATTR_CMN_DEVID                 (4)
    ///   36  fsobj_type_t      ATTR_CMN_OBJTYPE               (4)
    ///   40  u32               ATTR_CMN_FLAGS                 (4)
    ///   44  u64               ATTR_CMN_FILEID                (8)
    ///   52  u32               ATTR_CMN_ERROR                 (4)
    ///   56  u32               ATTR_FILE_LINKCOUNT            (4)
    ///   60  i64               ATTR_FILE_TOTALSIZE            (8)
    ///   68  i64               ATTR_FILE_ALLOCSIZE            (8)
    ///   76  name bytes, NUL-terminated
    ///
    /// The offsets are spelled out rather than computed because their whole
    /// purpose is to be an INDEPENDENT statement of the layout. If the parser
    /// and the fixture derived them from the same expression, a shift in one
    /// would move both and the test would keep passing.
    static func makeGoldenRecord(
        name: [UInt8],
        deviceID: Int32 = 0,
        objectType: UInt32,
        fileFlags: UInt32,
        fileID: UInt64,
        errorCode: UInt32,
        linkCount: UInt32,
        apparent: Int64,
        allocated: Int64,
        nameDataOffsetOverride: Int32? = nil,
        includeFileAttributes: Bool = true
    ) -> [UInt8] {
        let fixedSize = includeFileAttributes ? 76 : 56
        let nameOffset = fixedSize
        let totalLength = fixedSize + name.count + 1

        var bytes = [UInt8](repeating: 0, count: totalLength)

        func store<T>(_ value: T, at offset: Int) {
            withUnsafeBytes(of: value) { source in
                for (index, byte) in source.enumerated() { bytes[offset + index] = byte }
            }
        }

        store(UInt32(totalLength), at: 0)

        var returned = attribute_set_t()
        returned.commonattr = attrgroup_t(ATTR_CMN_RETURNED_ATTRS)
            | attrgroup_t(ATTR_CMN_NAME)
            | attrgroup_t(ATTR_CMN_DEVID)
            | attrgroup_t(ATTR_CMN_OBJTYPE)
            | attrgroup_t(ATTR_CMN_FLAGS)
            | attrgroup_t(ATTR_CMN_FILEID)
            | attrgroup_t(ATTR_CMN_ERROR)
        if includeFileAttributes {
            returned.fileattr = attrgroup_t(ATTR_FILE_LINKCOUNT)
                | attrgroup_t(ATTR_FILE_TOTALSIZE)
                | attrgroup_t(ATTR_FILE_ALLOCSIZE)
        }
        store(returned, at: 4)

        // THE RULE UNDER TEST: relative to the attrreference at offset 24, not
        // to the record start.
        var reference = attrreference_t()
        reference.attr_dataoffset = nameDataOffsetOverride ?? Int32(nameOffset - 24)
        reference.attr_length = UInt32(name.count + 1)   // includes the NUL
        store(reference, at: 24)

        store(deviceID, at: 32)
        store(objectType, at: 36)
        store(fileFlags, at: 40)
        store(fileID, at: 44)
        store(errorCode, at: 52)
        if includeFileAttributes {
            store(linkCount, at: 56)
            store(apparent, at: 60)
            store(allocated, at: 68)
        }

        for (index, byte) in name.enumerated() { bytes[nameOffset + index] = byte }
        bytes[nameOffset + name.count] = 0

        return bytes
    }

    @Test("a golden buffer parses to exactly the values that were written into it")
    func goldenBufferRoundTrip() throws {
        let name: [UInt8] = [0x63, 0x61, 0x66, 0xC3, 0xA9]   // café, NFC
        let bytes = Self.makeGoldenRecord(
            name: name,
            deviceID: 0x01020304,
            objectType: UInt32(VREG.rawValue),
            fileFlags: UInt32(SF_DATALESS),
            fileID: 0x0123456789ABCDEF,
            errorCode: 0,
            linkCount: 3,
            apparent: 1099511627776,      // 1 TiB, the sparse Docker.raw case
            allocated: 106829234176       // what it actually occupies
        )

        let records = try bytes.withUnsafeBytes { raw in
            try BulkParser.parseBatch(in: raw, entryCount: 1)
        }

        #expect(records.count == 1)
        let record = try #require(records.first)

        // Bytes, not the String: an NFC name and its NFD spelling compare EQUAL
        // as Swift Strings, so a String assertion here would pass on a parser
        // that normalized the name and destroyed the round-trip.
        #expect(record.nameBytes == name)
        #expect(record.name == "café")
        #expect(record.objectType == UInt32(VREG.rawValue))
        #expect(record.isRegularFile)
        #expect(!record.isDirectory)
        #expect(record.isDataless)
        #expect(record.deviceID == 0x01020304)
        #expect(record.present.deviceID)
        #expect(record.fileID == 0x0123456789ABCDEF)
        #expect(record.errorCode == 0)
        #expect(record.linkCount == 3)
        #expect(record.isHardlinked)
        #expect(record.apparentSize == 1099511627776)
        #expect(record.allocatedSize == 106829234176)
        #expect(record.present.name)
        #expect(record.present.allocatedSize)
    }

    @Test("a name offset measured from the record start is rejected, not silently misread")
    func recordRelativeNameOffsetIsRejected() throws {
        let name: [UInt8] = Array("misread.bin".utf8)
        // 76 is where the name really is measured from the RECORD START; the
        // correct value, measured from the attrreference at offset 24, is 52.
        // This is precisely the mistake §5 warns about, and the parser must
        // refuse rather than paper over it.
        let bytes = Self.makeGoldenRecord(
            name: name, objectType: UInt32(VREG.rawValue), fileFlags: 0, fileID: 1,
            errorCode: 0, linkCount: 1, apparent: 10, allocated: 4096,
            nameDataOffsetOverride: 76
        )

        #expect(throws: BulkParseError.self) {
            _ = try bytes.withUnsafeBytes { raw in
                try BulkParser.parseBatch(in: raw, entryCount: 1)
            }
        }
    }

    @Test("a record without fileattr fields reports them absent rather than zero")
    func directoryRecordHasNoFileAttributes() throws {
        // "directories don't return fileattr fields" (§5). A parser that
        // defaulted them to zero would attribute zero bytes to every directory
        // and never say it had failed to measure them.
        let bytes = Self.makeGoldenRecord(
            name: Array("subdir".utf8), objectType: UInt32(VDIR.rawValue), fileFlags: 0,
            fileID: 42, errorCode: 0, linkCount: 0, apparent: 0, allocated: 0,
            includeFileAttributes: false
        )

        let records = try bytes.withUnsafeBytes { raw in
            try BulkParser.parseBatch(in: raw, entryCount: 1)
        }
        let record = try #require(records.first)

        #expect(record.isDirectory)
        #expect(!record.present.allocatedSize)
        #expect(!record.present.apparentSize)
        #expect(!record.present.linkCount)
    }

    @Test("several records in one buffer are walked by their declared lengths")
    func multipleRecordsInOneBatch() throws {
        var bytes: [UInt8] = []
        let names = [Array("one".utf8), Array("second-name".utf8), Array("3".utf8)]
        for (index, name) in names.enumerated() {
            bytes += Self.makeGoldenRecord(
                name: name, objectType: UInt32(VREG.rawValue), fileFlags: 0,
                fileID: UInt64(index + 1), errorCode: 0, linkCount: 1,
                apparent: Int64(index), allocated: Int64(index) * 4096
            )
        }

        let records = try bytes.withUnsafeBytes { raw in
            try BulkParser.parseBatch(in: raw, entryCount: names.count)
        }
        #expect(records.count == names.count)
        for (index, name) in names.enumerated() {
            #expect(records[index].nameBytes == name)
            #expect(records[index].fileID == UInt64(index + 1))
        }
    }

    // MARK: - Against the kernel

    @Test("every parsed field matches what lstat says about the same file")
    func bulkMatchesLstat() throws {
        let fixture = SharedFixture.shared
        // small/ holds regular files of known sizes; the fixture root holds
        // directories, which exercise the absent-fileattr path in the same run.
        for directory in [fixture.absolute("small"), fixture.root] {
            let captured = try #require(try captureBulkBatch(directory: directory))
            let records = try captured.bytes.withUnsafeBytes { raw in
                try BulkParser.parseBatch(in: raw, entryCount: captured.entryCount)
            }
            #expect(!records.isEmpty)

            for record in records {
                let path = directory + "/" + record.name
                let status = try #require(lstatOf(path), "lstat failed for \(path)")

                #expect(record.errorCode == 0, "kernel reported an error for \(path)")
                #expect(record.fileID == status.st_ino, "fileid mismatch for \(path)")
                #expect(record.fileFlags == status.st_flags, "flags mismatch for \(path)")
                // DEVID is what the mount-crossing backstop and the hardlink key
                // are built on, so it has to be the same number lstat reports.
                #expect(record.present.deviceID, "no DEVID for \(path)")
                #expect(record.deviceID == status.st_dev, "devid mismatch for \(path)")

                let mode = status.st_mode & S_IFMT
                #expect(record.isDirectory == (mode == S_IFDIR), "objtype mismatch for \(path)")
                #expect(record.isSymlink == (mode == S_IFLNK), "objtype mismatch for \(path)")

                if mode == S_IFDIR {
                    // The whole reason presence is tracked.
                    #expect(!record.present.allocatedSize, "\(path) is a directory and should return no fileattr fields")
                } else {
                    #expect(record.present.allocatedSize, "no ALLOCSIZE for \(path)")
                    #expect(record.linkCount == UInt32(status.st_nlink), "linkcount mismatch for \(path)")
                    #expect(record.apparentSize == Int64(status.st_size), "apparent size mismatch for \(path)")
                    // ALLOCSIZE and st_blocks * 512 are the two spellings of the
                    // same number (§2). If they ever disagree, the chart and the
                    // oracle are drawing different disks.
                    #expect(
                        record.allocatedSize == Int64(status.st_blocks) * 512,
                        "ALLOCSIZE \(record.allocatedSize) != st_blocks*512 \(Int64(status.st_blocks) * 512) for \(path)"
                    )
                }
            }
        }
    }

    @Test("a unicode name survives the kernel round-trip byte for byte")
    func namesAreNotNormalized() throws {
        let fixture = SharedFixture.shared
        for (directory, expected) in [
            (fixture.absolute("unicode/nfc"), fixture.manifest.unicodeNFCNameBytes),
            (fixture.absolute("unicode/nfd"), fixture.manifest.unicodeNFDNameBytes),
        ] {
            let captured = try #require(try captureBulkBatch(directory: directory))
            let records = try captured.bytes.withUnsafeBytes { raw in
                try BulkParser.parseBatch(in: raw, entryCount: captured.entryCount)
            }
            let names = records.map(\.nameBytes)
            #expect(names.contains(expected), "\(directory) did not return the exact bytes that were written")
        }
    }

    // MARK: - Against garbage

    @Test("every truncation of a real buffer throws instead of reading past the end")
    func truncatedBuffersThrow() throws {
        let fixture = SharedFixture.shared
        let captured = try #require(try captureBulkBatch(directory: fixture.absolute("small")))
        #expect(captured.bytes.count > 0)

        // The full buffer parses.
        let full = try captured.bytes.withUnsafeBytes { raw in
            try BulkParser.parseBatch(in: raw, entryCount: captured.entryCount)
        }
        #expect(full.count == captured.entryCount)

        // Every shorter prefix must not. There is no length below the real one
        // at which the declared entry count can still be satisfied, so anything
        // other than a thrown error means a read ran past the data.
        for length in 0..<captured.bytes.count {
            let prefix = Array(captured.bytes.prefix(length))
            var threw = false
            do {
                _ = try prefix.withUnsafeBytes { raw in
                    try BulkParser.parseBatch(in: raw, entryCount: captured.entryCount)
                }
            } catch is BulkParseError {
                threw = true
            }
            #expect(threw, "a \(length)-byte prefix of a \(captured.bytes.count)-byte buffer did not throw")
        }
    }

    @Test("corrupted buffers throw or return, and never read out of bounds")
    func corruptedBuffersDoNotCrash() throws {
        let fixture = SharedFixture.shared
        let captured = try #require(try captureBulkBatch(directory: fixture.absolute("small")))

        // Seeded, so a failure is reproducible from the test alone rather than
        // being a flake somebody sees once.
        var state: UInt64 = 0xC0FFEE
        func nextRandom() -> UInt64 {
            state = state &+ 0x9E3779B97F4A7C15
            var z = state
            z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
            z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
            return z ^ (z >> 31)
        }

        // The assertion this test really makes is that the process is still
        // alive at the end of the loop: an unchecked read of a corrupted
        // attr_dataoffset does not return a wrong answer, it takes the process
        // down. Anything it does return is checked for sanity as well.
        for iteration in 0..<2000 {
            var corrupted = captured.bytes
            let flips = 1 + Int(nextRandom() % 8)
            for _ in 0..<flips {
                let index = Int(nextRandom() % UInt64(corrupted.count))
                corrupted[index] = UInt8(nextRandom() % 256)
            }

            do {
                let records = try corrupted.withUnsafeBytes { raw in
                    try BulkParser.parseBatch(in: raw, entryCount: captured.entryCount)
                }
                for record in records {
                    #expect(
                        record.nameBytes.count <= corrupted.count,
                        "iteration \(iteration) produced a name longer than the buffer it came from"
                    )
                }
            } catch is BulkParseError {
                // The expected outcome for most corruptions.
            }
        }
    }

    @Test("a zero-length record is refused rather than looped on forever")
    func zeroLengthRecordThrows() throws {
        // Without the minimum-length check this is an infinite loop, which in a
        // scanner presents as a hang with no error and no progress.
        let bytes = [UInt8](repeating: 0, count: 128)
        #expect(throws: BulkParseError.self) {
            _ = try bytes.withUnsafeBytes { raw in
                try BulkParser.parseBatch(in: raw, entryCount: 1)
            }
        }
    }

    @Test("an entry count larger than the buffer holds throws truncatedBatch")
    func overclaimedEntryCountThrows() throws {
        let fixture = SharedFixture.shared
        let captured = try #require(try captureBulkBatch(directory: fixture.absolute("small")))
        #expect(throws: BulkParseError.self) {
            _ = try captured.bytes.withUnsafeBytes { raw in
                try BulkParser.parseBatch(in: raw, entryCount: captured.entryCount + 5)
            }
        }
    }

    @Test("the attributes requested are exactly the ones the parse knows how to read")
    func requestMatchesParse() {
        // The request and the parse are coupled: an attribute added to one and
        // not the other shifts every field after it, which is a segfault rather
        // than a wrong answer. This is the cheapest possible check that the two
        // lists still describe the same buffer.
        let list = BulkAttributes.makeAttributeList()
        let expectedCommon = attrgroup_t(ATTR_CMN_RETURNED_ATTRS)
            | attrgroup_t(ATTR_CMN_NAME)
            | attrgroup_t(ATTR_CMN_DEVID)
            | attrgroup_t(ATTR_CMN_OBJTYPE)
            | attrgroup_t(ATTR_CMN_FLAGS)
            | attrgroup_t(ATTR_CMN_FILEID)
            | attrgroup_t(ATTR_CMN_ERROR)
        let expectedFile = attrgroup_t(ATTR_FILE_LINKCOUNT)
            | attrgroup_t(ATTR_FILE_TOTALSIZE)
            | attrgroup_t(ATTR_FILE_ALLOCSIZE)

        #expect(list.commonattr == expectedCommon)
        #expect(list.fileattr == expectedFile)
        #expect(list.volattr == 0)
        #expect(list.dirattr == 0)
        #expect(list.forkattr == 0)
        #expect(list.bitmapcount == u_short(ATTR_BIT_MAP_COUNT))
    }

    @Test("the parse order is the kernel's ascending bit order")
    func parseOrderIsAscending() {
        // The order the fields are read in is written into BulkRecord.swift as
        // straight-line code, so nothing at runtime can check it directly. What
        // CAN be checked is the premise it rests on: that these constants really
        // do ascend in the order the parse assumes. If a future SDK renumbers
        // one, this fails here rather than in a crash report.
        let commonOrder: [UInt32] = [
            UInt32(ATTR_CMN_NAME),
            UInt32(ATTR_CMN_DEVID),
            UInt32(ATTR_CMN_OBJTYPE),
            UInt32(ATTR_CMN_FLAGS),
            UInt32(ATTR_CMN_FILEID),
            UInt32(ATTR_CMN_ERROR),
        ]
        #expect(commonOrder == commonOrder.sorted())

        let fileOrder: [UInt32] = [
            UInt32(ATTR_FILE_LINKCOUNT),
            UInt32(ATTR_FILE_TOTALSIZE),
            UInt32(ATTR_FILE_ALLOCSIZE),
        ]
        #expect(fileOrder == fileOrder.sorted())

        // And the exception to the rule: RETURNED_ATTRS is the highest bit of
        // all and is nevertheless emitted first.
        #expect(UInt32(ATTR_CMN_RETURNED_ATTRS) > commonOrder.max()!)
    }
}
