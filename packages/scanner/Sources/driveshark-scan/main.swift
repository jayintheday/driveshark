// main.swift — driveshark-scan, M0.
//
// One shot: spawned, does one thing, exits (docs/scanner-contract.md, "The
// process model"). There is no resident scanner, no daemon, no socket. Every
// invocation crashes independently, is cancelled by a signal, and cannot leak
// state into the next one.
//
// M0 ships the harness subcommands only: `probe`, `fixture`, `bench` and
// `version`. `scan`, `stat` and `volumes` are the product and land in Phase 2;
// they are present here as explicit refusals rather than absences, so the
// spawn path fails with a sentence instead of an argument-parser error.
//
// EVERY SUBCOMMAND EMITS `hello` FIRST, and everything a human reads goes to
// stderr. That combination is forced, not chosen: the contract says stdout is
// strict NDJSON and a non-JSON line on it is a protocol violation, so once
// `hello` is on stdout there is no room left there for prose. See the Phase 1-Sc
// report — this is the one place M0 had to interpret the frozen contract rather
// than implement it.

import Foundation
import MachO
import DriveSharkCore
import DriveSharkFixtures

// MARK: - Entry

let arguments = Array(CommandLine.arguments.dropFirst())

guard let subcommand = arguments.first else {
    printUsage()
    exit(Int32(ExitCode.EXIT_ERROR))
}
let operands = Array(arguments.dropFirst())

switch subcommand {
case "probe":
    emitHello(targetPath: operands.first ?? "/")
    exit(runProbe(paths: operands))

case "fixture":
    emitHello(targetPath: operands.count > 1 ? operands[1] : "/")
    exit(runFixture(operands: operands))

case "bench":
    let target = operands.first(where: { !$0.hasPrefix("--") }) ?? "/"
    emitHello(targetPath: target)
    exit(runBench(operands: operands))

case "version":
    emitHello(targetPath: "/")
    // The line scripts/build-scanner.sh greps. All three versions on one line,
    // because the failure it detects is a build shipping a scanner that speaks
    // a different protocol than the engine it was packaged with, and that is
    // only visible when the three are read together.
    NDJSON.emit(Wire.MSG_VERSION, [
        ("scannerVersion", .string(Build.SCANNER_VERSION)),
        ("protocolVersion", .int(Wire.PROTOCOL_VERSION)),
        ("snapshotFormatVersion", .int(Snapshot.SNAPSHOT_FORMAT_VERSION)),
        ("recordSize", .int(Snapshot.RECORD_SIZE)),
        ("binary", .string(executablePath())),
    ])
    Log.line("driveshark-scan \(Build.SCANNER_VERSION)  protocol \(Wire.PROTOCOL_VERSION)  snapshot format \(Snapshot.SNAPSHOT_FORMAT_VERSION)")
    exit(Int32(ExitCode.EXIT_OK))

case "scan":
    // The target is the first bare operand, or whatever follows --root. Both
    // spellings exist because the contract gives `scan --root <path>` verbatim
    // for a subtree rescan and the plain form follows from it.
    var scanTarget = operands.first(where: { !$0.hasPrefix("--") })
    if scanTarget == nil, let rootFlag = operands.firstIndex(of: "--root"), rootFlag + 1 < operands.count {
        scanTarget = operands[rootFlag + 1]
    }
    emitHello(targetPath: scanTarget ?? "/")
    exit(runScan(operands: operands))

case "stat":
    emitHello(targetPath: operands.first ?? "/")
    exit(runStat(paths: operands.filter { !$0.hasPrefix("--") }))

case "volumes":
    emitHello(targetPath: "/")
    exit(runVolumes(jsonOnly: operands.contains("--json")))

case "-h", "--help", "help":
    printUsage()
    exit(Int32(ExitCode.EXIT_OK))

default:
    Log.error("unknown subcommand: \(subcommand)")
    printUsage()
    exit(Int32(ExitCode.EXIT_ERROR))
}

// MARK: - hello

/// The first line of every invocation, before the filesystem is touched for any
/// other purpose.
func emitHello(targetPath: String) {
    let capabilities = VolumeCapabilities.query(path: targetPath)
    let permissions = Permissions.probeFullDiskAccess()
    NDJSON.hello(
        binary: executablePath(),
        pid: getpid(),
        // Measured, not assumed. The research read CLONE_MAPPING = no on both
        // `/` and the Data volume, which is why clone imprecision has to be
        // disclosed in the UI rather than corrected for
        // (FILESYSTEM-SEMANTICS.md §3).
        cloneMapping: capabilities.cloneMapping == .yes,
        fullDiskAccess: permissions.fullDiskAccess
    )
}

/// The absolute path of the executable that is ACTUALLY RUNNING.
///
/// From `_NSGetExecutablePath`, then `realpath`, deliberately not from
/// `CommandLine.arguments[0]`. argv[0] is whatever the parent chose to pass, and
/// it is exactly the value that would hide the failure this field exists to
/// catch: a stale development build reports the name it was invoked by, not the
/// file that was loaded (docs/scanner-contract.md, "Binary resolution").
func executablePath() -> String {
    var size = UInt32(PATH_MAX)
    var raw = [CChar](repeating: 0, count: Int(PATH_MAX) + 1)
    guard _NSGetExecutablePath(&raw, &size) == 0 else {
        return CommandLine.arguments.first ?? "driveshark-scan"
    }
    var resolved = [CChar](repeating: 0, count: Int(PATH_MAX) + 1)
    if realpath(raw, &resolved) != nil {
        return stringFromCCharBuffer(resolved)
    }
    return stringFromCCharBuffer(raw)
}

/// A NUL-terminated C buffer as a Swift String, without the deprecated
/// `String(cString:)` overload for arrays.
func stringFromCCharBuffer(_ buffer: [CChar]) -> String {
    let bytes = buffer.prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }
    return String(decoding: bytes, as: UTF8.self)
}

func printUsage() {
    Log.line("""
        driveshark-scan \(Build.SCANNER_VERSION) — the DriveShark native scanner (M0 harness)

        USAGE
          driveshark-scan scan <path> [options]    walk a volume and write a .dsks snapshot
          driveshark-scan stat <path...>           the pre-deletion re-stat
          driveshark-scan volumes [--json]         mounted volumes, capacities, capabilities
          driveshark-scan probe <path...>          volume capabilities and per-file size attributes
          driveshark-scan fixture make <dir>       build the known-answer fixture tree
          driveshark-scan fixture clean <dir>      remove a fixture tree built by this tool
          driveshark-scan bench <path> [options]   readdir+lstat against getattrlistbulk
          driveshark-scan version                  binary, protocol and snapshot format versions

        SCAN OPTIONS
          --root <path>             the subtree to walk, for a subtree rescan
          --out <file>              where to write the snapshot
                                    (default ~/Library/Caches/co.driveshark.app/snapshots)
          --compact                 fold files under 64 KiB into per-directory aggregate
                                    nodes. Exact totals are preserved; individual small
                                    files can no longer be named.
          --threads <n>             walker pool size (default clamp(cores, 4, 8))
          --cancel-after <ms>       request cancellation after n ms and report the latency
          --json                    suppress the human summary on stderr

        BENCH OPTIONS
          --json                    suppress the human summary on stderr; stdout is NDJSON regardless
          --min-throughput <n>      exit non-zero if getattrlistbulk manages fewer than n entries/s

        OUTPUT
          stdout is strict NDJSON, one object per line, every line carrying v and t.
          stderr is human text and is never parsed. This message is on stderr.

        EXIT CODES
          \(ExitCode.EXIT_OK)   ok
          \(ExitCode.EXIT_ERROR)   error
          \(ExitCode.EXIT_REFUSED)   refused (version mismatch)
          \(ExitCode.EXIT_RECONCILIATION_DRIFT)   reconciliation drift
          \(ExitCode.EXIT_CANCELLED) cancelled
        """)
}
