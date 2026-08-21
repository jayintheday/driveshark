// WireTests.swift — the NDJSON encoder, and the permissions probe.
//
// docs/scanner-contract.md: "a non-JSON line on stdout is a protocol violation,
// and a test asserts on it." The test that asserts on the real process's stdout
// belongs to the TypeScript side, which is what actually reads it. What can be
// asserted here is the layer underneath: that the encoder cannot produce a line
// which breaks the framing, whatever it is handed.
//
// The framing is newline-delimited, so the encoder has exactly one catastrophic
// failure mode — a raw newline inside a string value, which splits one message
// into two lines and hands the reader half a message it will parse as garbage.

import Testing
import Foundation
@testable import DriveSharkCore

@Suite("The wire")
struct WireTests {

    /// Encodes a value the way NDJSON.emit does, without writing to stdout.
    private func encode(_ value: JSONValue) -> String {
        var bytes: [UInt8] = []
        value.encode(into: &bytes)
        return String(decoding: bytes, as: UTF8.self)
    }

    @Test("object keys keep the order they were given")
    func objectsAreOrdered() {
        // Byte-stable output makes a captured stream diffable, and a golden
        // test over one possible. Foundation's JSONSerialization promises no
        // ordering at all.
        let value = JSONValue.object([
            ("v", .int(1)),
            ("t", .string("hello")),
            ("z", .int(0)),
            ("a", .int(2)),
        ])
        #expect(encode(value) == #"{"v":1,"t":"hello","z":0,"a":2}"#)
    }

    @Test("control characters are escaped, so no value can break the framing")
    func controlCharactersAreEscaped() {
        // A file named with a newline is legal on macOS. If one reached the wire
        // unescaped it would end the line early and the rest of the message
        // would arrive as a non-JSON line, which is a protocol violation caused
        // by a user's file name.
        let hostile = "line\nbreak\ttab\u{0}nul\u{1B}escape\"quote\\backslash"
        let encoded = encode(.string(hostile))

        #expect(!encoded.dropFirst().dropLast().contains("\n"))
        #expect(encoded.contains("\\n"))
        #expect(encoded.contains("\\t"))
        // NUL and ESC have no shorthand, so they take the six-character
        // \u00XX form. A file name may legally contain either.
        #expect(encoded.contains("\\u0000"))
        #expect(encoded.contains("\\u001b"))
        #expect(encoded.contains("\\\""))
        #expect(encoded.contains("\\\\"))

        // And it is still valid JSON that decodes back to the original.
        let data = Data(("[" + encoded + "]").utf8)
        let decoded = (try? JSONSerialization.jsonObject(with: data)) as? [String]
        #expect(decoded?.first == hostile)
    }

    @Test("non-ASCII text passes through as UTF-8 rather than being escaped")
    func unicodePassesThrough() {
        let encoded = encode(.string("café"))
        #expect(encoded == "\"café\"")
    }

    @Test("a non-finite number becomes null rather than an unparseable line")
    func nonFiniteNumbersDegradeToNull() {
        // Infinity and NaN have no JSON spelling. Emitting one produces a line
        // the reader refuses, which under the strict-stdout rule ends the scan
        // — a worse outcome than a missing number.
        #expect(encode(.double(.infinity)) == "null")
        #expect(encode(.double(.nan)) == "null")
        #expect(encode(.double(1.5)) == "1.5")
        #expect(encode(.double(0)) == "0")
        // No exponent forms, and no seventeen-digit tails.
        #expect(!encode(.double(0.0000001)).contains("e"))
    }

    @Test("every message helper produces valid JSON carrying v and t")
    func messagesCarryVersionAndType() throws {
        // Each contract message type, built through its helper and parsed back.
        // The helpers prepend v and t so no caller can omit them; this proves
        // they actually do.
        let cases: [(String, [(String, JSONValue)])] = [
            (Wire.MSG_HELLO, [("protocolVersion", .int(1))]),
            (Wire.MSG_VOLUME, [("root", .string("/"))]),
            (Wire.MSG_PROGRESS, [("entries", .int(0))]),
            (Wire.MSG_TOP, [("tops", .array([]))]),
            (Wire.MSG_WARN, [("code", .string("EPERM"))]),
            (Wire.MSG_DONE, [("nodeCount", .int(0))]),
            (Wire.MSG_CANCELLED, []),
            (Wire.MSG_ERROR, [("code", .string("boom"))]),
        ]

        for (type, fields) in cases {
            var pairs: [(String, JSONValue)] = [("v", .int(Wire.PROTOCOL_VERSION)), ("t", .string(type))]
            pairs.append(contentsOf: fields)
            let encoded = encode(.object(pairs))

            let parsed = try JSONSerialization.jsonObject(with: Data(encoded.utf8)) as? [String: Any]
            let object = try #require(parsed)
            #expect(object["v"] as? Int == 1)
            #expect(object["t"] as? String == type)
            #expect(!encoded.contains("\n"))
        }
    }

    @Test("the message type names are the ones the contract lists")
    func messageTypeNames() {
        #expect(Wire.MSG_HELLO == "hello")
        #expect(Wire.MSG_VOLUME == "volume")
        #expect(Wire.MSG_PROGRESS == "progress")
        #expect(Wire.MSG_TOP == "top")
        #expect(Wire.MSG_WARN == "warn")
        #expect(Wire.MSG_DONE == "done")
        #expect(Wire.MSG_CANCELLED == "cancelled")
        #expect(Wire.MSG_ERROR == "error")
        #expect(Wire.FDA_GRANTED == "granted")
        #expect(Wire.FDA_DENIED == "denied")
        #expect(Wire.FDA_UNKNOWN == "unknown")
    }

    @Test("the full disk access probe returns one of the three contract states")
    func permissionsProbeReturnsAContractState() {
        // Deliberately does not assert WHICH: the answer depends on whether
        // this machine has granted the test runner Full Disk Access, and a test
        // that demanded one answer would be asserting a fact about the
        // developer's System Settings.
        let report = Permissions.probeFullDiskAccess()
        #expect([Wire.FDA_GRANTED, Wire.FDA_DENIED, Wire.FDA_UNKNOWN].contains(report.fullDiskAccess))
        #expect(report.outcomes.count == 3)

        // The rule, restated against whatever this machine actually returned.
        let refusals = report.outcomes.filter { $0.outcome == .refused }
        let absences = report.outcomes.filter { $0.outcome == .absent }
        if !refusals.isEmpty {
            #expect(report.fullDiskAccess == Wire.FDA_DENIED)
        } else if absences.count == report.outcomes.count {
            #expect(report.fullDiskAccess == Wire.FDA_UNKNOWN)
        }
    }

    @Test("the sealed system root is flagged, and an ordinary volume is not")
    func sealedSnapshotFlag() {
        // The picker filters on this, so that "/ is not a scan target" is a
        // fact travelling beside the data rather than prose somebody has to
        // have read. / is a sealed read-only snapshot reporting about 12 GB,
        // which is meaningless as disk usage; the user's bytes are on
        // /System/Volumes/Data (FILESYSTEM-SEMANTICS.md section 1).
        let root = VolumeCapabilities.query(path: "/")
        #expect(root.sealed == .yes, "/ should advertise VOL_CAP_FMT_SEALED")
        #expect(root.sealedSnapshot == true)

        if FileManager.default.fileExists(atPath: "/System/Volumes/Data") {
            let data = VolumeCapabilities.query(path: "/System/Volumes/Data")
            #expect(data.sealed == .no)
            #expect(data.sealedSnapshot == false, "the Data volume is the scan target, not a sealed snapshot")
        }

        // The two volumes must not both look the same to a picker, or the flag
        // buys nothing.
        #expect(root.sealedSnapshot != VolumeCapabilities.query(path: "/System/Volumes/Data").sealedSnapshot)
    }

    @Test("an unknown sealed capability is nil, never false")
    func sealedSnapshotIsNilWhenUnknown() {
        // "no" and "the volume did not say" are different facts. Collapsing
        // unknown to false is the same mistake as trusting an unadvertised
        // CLONE_MAPPING, and it is why the wire OMITS the key rather than
        // defaulting it. Measured: /dev and an autofs mount both report
        // unknown on this machine.
        let unknown = VolumeCapabilityReport(
            path: "/somewhere", cloneMapping: .unknown, volumeGroups: .unknown,
            sealed: .unknown, sparseFiles: .unknown, hardlinks: .unknown, errorCode: 0
        )
        #expect(unknown.sealedSnapshot == nil)

        let sealed = VolumeCapabilityReport(
            path: "/", cloneMapping: .no, volumeGroups: .yes,
            sealed: .yes, sparseFiles: .yes, hardlinks: .yes, errorCode: 0
        )
        #expect(sealed.sealedSnapshot == true)

        let plain = VolumeCapabilityReport(
            path: "/data", cloneMapping: .no, volumeGroups: .yes,
            sealed: .no, sparseFiles: .yes, hardlinks: .yes, errorCode: 0
        )
        #expect(plain.sealedSnapshot == false)
    }

    @Test("the inode crosses as a decimal string, because a JSON number loses it")
    func inodeStringIsExact() throws {
        // Not a theoretical hazard on this machine. An ordinary system file
        // reports an inode over 128 times 2^53, and a JSON number is an IEEE
        // double on the far side — so two distinct inodes can parse to the same
        // value inside the function that decides what to delete.
        let report = StatReport.inspect("/bin/zsh")
        try #require(report.exists, "/bin/zsh is absent; skipping")

        #expect(report.inodeString == String(report.inode))
        #expect(!report.inodeString.isEmpty)
        #expect(report.inodeString.allSatisfy { $0.isNumber }, "decimal digits only, no 0x and no exponent")

        // The demonstration: round-trip the inode through a Double, which is
        // what a JSON number becomes, and show the string survives where the
        // number does not.
        if report.inode > (1 << 53) {
            let throughDouble = UInt64(Double(report.inode))
            #expect(
                throughDouble != report.inode,
                "expected precision loss above 2^53 for inode \(report.inode)"
            )
            #expect(UInt64(report.inodeString) == report.inode, "the string round-trips exactly")
        }

        // Both fields ship: `inode` is kept for compatibility, `inodeStr` is
        // the one a deletion decision should compare.
        let fields = report.jsonFields()
        let names = fields.map(\.0)
        #expect(names.contains("inode"))
        #expect(names.contains("inodeStr"))
    }

    @Test("two files never look like the same inode once compared as strings")
    func inodeStringsDistinguishFiles() throws {
        let fixture = SharedFixture.shared
        let first = StatReport.inspect(fixture.absolute(fixture.manifest.hardlinkFirst))
        let clone = StatReport.inspect(fixture.absolute(fixture.manifest.cloneSource))
        try #require(first.exists && clone.exists)

        // Different files, therefore different inodes, therefore different
        // strings. The hardlink pair is the control: two NAMES for one inode
        // must compare EQUAL, which is exactly what the deletion guard needs to
        // be able to tell apart.
        #expect(first.inodeString != clone.inodeString)

        let second = StatReport.inspect(fixture.absolute(fixture.manifest.hardlinkSecond))
        #expect(second.inodeString == first.inodeString, "two names for one inode are the same inode")
    }

    @Test("a path that has gone reports itself gone rather than throwing")
    func statOfAMissingPath() {
        // The re-stat exists because the file may be gone. That is a normal
        // answer, and the caller needs to be told rather than rescued.
        let report = StatReport.inspect("/nonexistent-\(UUID().uuidString)")
        #expect(!report.exists)
        #expect(report.errorCode == ENOENT)
        #expect(!report.deletable, "what does not exist is not deletable")
        let names = report.jsonFields().map(\.0)
        #expect(names.contains("errno"))
        #expect(!names.contains("inodeStr"), "a missing path has no inode to report")
    }

    @Test("the volume root itself is never offered for deletion")
    func volumeRootIsNotDeletable() {
        // "Refuse to delete: anything with SF_IMMUTABLE/UF_IMMUTABLE, SIP
        // paths, mount points, and the volume roots themselves" (§7).
        let root = StatReport.inspect("/")
        #expect(root.exists)
        #expect(!root.deletable)
        #expect(root.isDirectory)
    }

    @Test("the probe looks at the account's own Library, not at $HOME")
    func permissionsProbePathsComeFromThePasswordDatabase() {
        // $HOME is inherited from whoever spawned the process and can be
        // anything; the question being asked is about a specific account's
        // TCC-protected folders.
        let paths = Permissions.protectedPaths()
        #expect(paths.count == 3)
        #expect(paths.contains { $0.hasSuffix("/Library/Mail") })
        #expect(paths.contains { $0.hasSuffix("/Library/Safari") })
        #expect(paths.contains { $0.hasSuffix("/Library/Messages") })
        for path in paths {
            #expect(path.hasPrefix("/"))
        }
    }
}
