// FixtureCommand.swift — the `fixture` subcommand.
//
// Builds and removes the known-answer tree from DriveSharkFixtures. It exists
// so that the tree the tests assert against and the tree a human can walk with
// `du`, `ls -l` and `stat` are the SAME tree, produced by the same generator.
// A fixture only the test suite can see proves whatever the test suite already
// believed.
//
// AGENTS.md, Data safety: write paths are exercised only against generated
// fixture trees and hdiutil scratch images, never against the user's real disk.
// `clean` refuses any directory without the generator's marker file, so a
// mistyped path costs an error message.

import Foundation
import DriveSharkCore
import DriveSharkFixtures

func runFixture(operands: [String]) -> Int32 {
    guard let action = operands.first else {
        Log.error("fixture needs an action: make or clean")
        return Int32(ExitCode.EXIT_ERROR)
    }
    guard operands.count > 1 else {
        Log.error("fixture \(action) needs a directory")
        return Int32(ExitCode.EXIT_ERROR)
    }
    let directory = operands[1]

    switch action {
    case "make":
        do {
            let started = monotonicSeconds()
            let manifest = try FixtureTree.make(at: directory)
            let elapsed = monotonicSeconds() - started

            Log.line("fixture tree at \(manifest.root)  (seed \(manifest.seed), \(String(format: "%.2f", elapsed))s)")
            Log.line("  \(manifest.sparseFile)  \(manifest.sparseApparentBytes) apparent, \(manifest.sparseWrittenBytes) written")
            Log.line("  \(manifest.hardlinkFirst) + \(manifest.hardlinkSecond)  one inode, two names, \(manifest.hardlinkBytes) bytes counted once")
            if manifest.cloneSucceeded {
                Log.line("  \(manifest.cloneCopy)  clonefile succeeded; both paths report full allocated size")
            } else {
                Log.line("  \(manifest.cloneCopy)  clonefile FAILED (errno \(manifest.cloneErrno)) — recorded, not fatal")
            }
            Log.line("  \(manifest.symlink)  symlink to the 1 GiB sparse file; counts as the link")
            Log.line("  \(manifest.deniedDirectory)  mode 000, hiding \(manifest.deniedChildBytes) bytes")
            Log.line("  \(manifest.unicodeNFCFile)  NFC, \(manifest.unicodeNFCNameBytes.count) bytes")
            Log.line("  \(manifest.unicodeNFDFile)  NFD, \(manifest.unicodeNFDNameBytes.count) bytes (separate directory: APFS collides the two spellings)")
            Log.line("  \(manifest.deepLeaf)  \(manifest.deepLevels) levels deep")
            Log.line("  \(manifest.flatDirectory)/  \(manifest.flatEntryCount) entries")
            Log.line("  small/  \(manifest.smallFiles.count) files where allocated exceeds apparent")

            NDJSON.emit("fixture", [
                ("action", .string("make")),
                ("root", .string(manifest.root)),
                ("seed", .uint64(manifest.seed)),
                ("cloneErrno", .int(Int(manifest.cloneErrno))),
                ("flatEntryCount", .int(manifest.flatEntryCount)),
                ("deepLevels", .int(manifest.deepLevels)),
                ("elapsedSeconds", .double(elapsed)),
            ])
            return Int32(ExitCode.EXIT_OK)
        } catch {
            NDJSON.error(code: "fixtureFailed", message: "\(error)")
            Log.error("could not build the fixture tree: \(error)")
            return Int32(ExitCode.EXIT_ERROR)
        }

    case "clean":
        do {
            try FixtureTree.clean(at: directory)
            Log.line("removed \(directory)")
            NDJSON.emit("fixture", [
                ("action", .string("clean")),
                ("root", .string(directory)),
            ])
            return Int32(ExitCode.EXIT_OK)
        } catch {
            NDJSON.error(code: "fixtureCleanFailed", message: "\(error)")
            Log.error("\(error)")
            return Int32(ExitCode.EXIT_ERROR)
        }

    default:
        Log.error("unknown fixture action: \(action). Use make or clean.")
        return Int32(ExitCode.EXIT_ERROR)
    }
}
