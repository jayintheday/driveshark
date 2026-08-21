// swift-tools-version: 6.0
//
// packages/scanner — the native half of DriveShark.
//
// Produces `driveshark-scan`, the one-shot CLI the app spawns per scan
// (docs/scanner-contract.md: no daemon, no socket, no resident process).
//
// NOTE ON OPTIMISATION FLAGS: there is deliberately no `-Ounchecked` anywhere
// in this manifest, and adding one is a decision to take to the orchestrator
// rather than a build tweak. BulkRecord.swift walks a raw kernel buffer with
// offsets the kernel chose, and every bounds check in it is the difference
// between a thrown error on a malformed record and a segfault in a process
// that is holding the user's whole scan. `-Ounchecked` removes exactly those
// checks. Release builds use plain `-c release`, which is `-O`.

import PackageDescription

let package = Package(
    name: "DriveSharkScanner",
    // macOS 14 is the product floor (AGENTS.md, identity constants). The
    // research targeted 13; this product is arm64-only and can take the
    // newer floor.
    platforms: [.macOS(.v14)],
    products: [
        .library(name: "DriveSharkCore", targets: ["DriveSharkCore"]),
        .library(name: "DriveSharkFixtures", targets: ["DriveSharkFixtures"]),
        .executable(name: "driveshark-scan", targets: ["driveshark-scan"]),
    ],
    targets: [
        // No UI, no Foundation on the hot path. This is the half that has to
        // be correct about bytes.
        .target(name: "DriveSharkCore"),

        // The known-answer tree. A library rather than test-only code because
        // `driveshark-scan fixture make` builds one too: the thing the tests
        // assert against and the thing a human can inspect by hand must be the
        // same generator, or the hand-inspection proves nothing.
        .target(name: "DriveSharkFixtures", dependencies: ["DriveSharkCore"]),

        .executableTarget(
            name: "driveshark-scan",
            dependencies: ["DriveSharkCore", "DriveSharkFixtures"]
        ),

        .testTarget(
            name: "DriveSharkCoreTests",
            dependencies: ["DriveSharkCore", "DriveSharkFixtures"]
        ),
    ]
)
