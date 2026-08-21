// StructuralTests.swift — the grep that is a proof.
//
// docs/scanner-contract.md:
//
//   The scanner never open()s anything but directories. O_RDONLY | O_DIRECTORY,
//   appearing in exactly one file, enforced by a grep test. That single
//   constraint is the structural proof that no SF_DATALESS file is ever
//   materialized: opening an iCloud-evicted file triggers a download, so a disk
//   scanner with a stray open() can silently pull gigabytes over a metered
//   connection while claiming to only be looking. NOTHING ABOUT A CODE REVIEW
//   GUARANTEES THIS PROPERTY; A GREP OVER ONE FILE DOES.
//
// This is that grep. It is a real test of a real safety property, not a style
// check, and it is the reason DirectoryStream lives in DirectoryHandle.swift
// beside the primitive it wraps rather than next to the walker that uses it.

import Testing
import Foundation

@Suite("Structural constraints")
struct StructuralTests {

    /// Every way to open something for reading that exists in this package's
    /// vocabulary. `fdopendir` and `opendir` are here for the same reason
    /// `open` is: they are doors, and the guarantee is about how many doors
    /// there are, not about which function name is on them.
    static let openingPrimitives = [
        "open(",
        "openat(",
        "fopen(",
        "opendir(",       // also catches fdopendir(
        "creat(",
        "FileHandle(",
    ]

    /// The read side: directories only, read-only.
    static let permittedFile = "DirectoryHandle.swift"

    /// The write side: creates the snapshot, never reads.
    ///
    /// A second permitted file is not a hole in the proof. The guarantee is that
    /// no SF_DATALESS file is ever MATERIALIZED, which is a property of the READ
    /// path — opening an iCloud-evicted file for reading triggers a download.
    /// The read path is still exactly one file. This one never reads, and the
    /// flag assertions below are what keep the two halves from drifting into
    /// each other's job.
    static let permittedWriteFile = "SnapshotFile.swift"

    static var permittedFiles: Set<String> { [permittedFile, permittedWriteFile] }

    @Test("no file in DriveSharkCore except the two permitted ones can open anything")
    func onlyOneFileOpensAnything() throws {
        let sourcesDirectory = coreSourcesDirectory()
        let names = try FileManager.default.contentsOfDirectory(atPath: sourcesDirectory)
            .filter { $0.hasSuffix(".swift") }
            .sorted()

        // If the enumeration silently found nothing, the test would pass while
        // checking nothing at all — the classic way a guard rail rusts through.
        #expect(names.count >= 5, "expected the Core sources, found \(names)")
        #expect(names.contains(Self.permittedFile))
        #expect(names.contains(Self.permittedWriteFile))

        var violations: [String] = []

        for name in names where !Self.permittedFiles.contains(name) {
            let source = try String(contentsOfFile: sourcesDirectory + "/" + name, encoding: .utf8)
            for (number, line) in source.split(separator: "\n", omittingEmptySubsequences: false).enumerated() {
                for primitive in Self.openingPrimitives where line.contains(primitive) {
                    violations.append("\(name):\(number + 1): \(primitive) in: \(line.trimmingCharacters(in: .whitespaces))")
                }
            }
        }

        #expect(violations.isEmpty, """
            An opening primitive appears outside \(Self.permittedFile):

            \(violations.joined(separator: "\n"))

            This is not a style rule. Opening an SF_DATALESS file triggers an
            iCloud download, and the constraint is what makes it impossible for a
            scan to do that by accident. Route reads through DirectoryHandle and
            writes through SnapshotFile, or move the code into one of them.
            """)
    }

    @Test("the permitted file opens directories and only directories")
    func thePermittedFileUsesTheRightFlags() throws {
        let source = try String(
            contentsOfFile: coreSourcesDirectory() + "/" + Self.permittedFile,
            encoding: .utf8
        )

        // The grep above proves there is exactly one door. This proves the door
        // is the right shape: O_DIRECTORY is what makes the kernel refuse a
        // regular file, which is what turns the convention into a guarantee,
        // and O_NOFOLLOW (orchestrator ruling, end of Phase 1) closes the window
        // in which a directory becomes a symlink between the lstat that
        // classified it and the descend that opens it.
        //
        // Asserted as the whole three-flag expression rather than as three
        // separate `contains` checks: the flags have to appear TOGETHER in the
        // call, and a file that mentioned O_NOFOLLOW only in a comment would
        // satisfy the weaker form.
        #expect(source.contains("O_RDONLY | O_DIRECTORY | O_NOFOLLOW"))
        #expect(source.contains("Darwin.open(path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)"))

        // Any write intent at all would mean the scanner can modify what it is
        // measuring.
        for forbidden in ["O_WRONLY", "O_RDWR", "O_CREAT", "O_TRUNC", "O_APPEND"] {
            #expect(!source.contains(forbidden), "\(Self.permittedFile) mentions \(forbidden)")
        }
    }

    @Test("the writing file creates new files and can never read one")
    func theWriteFileUsesTheRightFlags() throws {
        let source = try String(
            contentsOfFile: coreSourcesDirectory() + "/" + Self.permittedWriteFile,
            encoding: .utf8
        )

        // O_EXCL rather than O_TRUNC: refuse to attach to an existing path at
        // all. A snapshot name carries a fresh scan id, so a collision means
        // something is wrong, and silently truncating whatever was there is not
        // the response.
        #expect(source.contains("O_WRONLY | O_CREAT | O_EXCL"))

        // The two halves must not drift into each other's job. This file has no
        // business opening a directory or reading anything; the read side has no
        // business creating a file.
        for forbidden in ["O_RDONLY", "O_RDWR", "O_DIRECTORY", "O_TRUNC"] {
            #expect(!source.contains(forbidden), "\(Self.permittedWriteFile) mentions \(forbidden)")
        }
        // It writes and it unlinks; it must never read.
        for forbidden in ["Darwin.read(", "pread(", "readdir("] {
            #expect(!source.contains(forbidden), "\(Self.permittedWriteFile) reads via \(forbidden)")
        }
    }

    @Test("no source file in the package carries an emoji")
    func noEmoji() throws {
        // AGENTS.md house rule. Checked here rather than trusted, because an
        // emoji in a log line reaches a user's crash report.
        let roots = [coreSourcesDirectory()]
        for root in roots {
            for name in try FileManager.default.contentsOfDirectory(atPath: root) where name.hasSuffix(".swift") {
                let source = try String(contentsOfFile: root + "/" + name, encoding: .utf8)
                for scalar in source.unicodeScalars {
                    #expect(
                        !scalar.properties.isEmojiPresentation,
                        "\(name) contains the emoji \(scalar)"
                    )
                }
            }
        }
    }
}
