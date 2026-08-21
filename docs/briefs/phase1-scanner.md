# Brief: Phase 1-Sc — Swift package, M0 harness (fixtures, oracle, record parser, bench)

**Agent scope (exclusive):** `packages/scanner/**`, `scripts/build-scanner.sh`. Nothing else. Other agents are working in `packages/engine`, `packages/app` concurrently — do not read-modify-write any shared file (root package.json, tsconfigs, AGENTS.md). No `npm install`.
**Commits:** pathspec-limited (`git commit -- packages/scanner scripts/build-scanner.sh`), conventional prefixes, gate green first: `swift test --package-path packages/scanner` plus the root gate untouched.

## Read first
1. `docs/scanner-contract.md` and `docs/snapshot-format.md` — FROZEN. You implement them; you do not change them. If you find a genuine defect, report it, don't patch it.
2. The internal filesystem-semantics research — the semantics bible (getattrlistbulk gotchas §5 are your segfault list).
3. `walkbench.swift` from the internal research — a WORKING getattrlistbulk record parse. Lift its logic into `BulkRecord.swift`; its hard-won details (ascending-bit-order attributes, `ATTR_CMN_RETURNED_ATTRS` first, attrreference offsets relative to the attrreference itself, directories return no fileattr fields, 256 KB buffer, loop until 0) are the spec.
4. `fsprobe.swift` from the same research — extend into the probe subcommand + fixture asserter.
5. `../castgorilla/scripts/build-ffmpeg.sh` — the hard-gate build-script shape to mirror in `build-scanner.sh`.

## Deliverables (M0 — before any product walker)

### 1. `packages/scanner/Package.swift`
swift-tools 6.x, `platforms: [.macOS(.v14)]`. Targets: library `DriveSharkCore`, library `DriveSharkFixtures`, executable `driveshark-scan`, test target `DriveSharkCoreTests`. No `-Ounchecked` anywhere — the record parser is the segfault zone and bounds checks stay on. Delete the Phase 0 placeholder README content that no longer applies.

### 2. `Sources/DriveSharkCore/` — M0 modules only
- `Protocol.swift` — the lockstep constants: `PROTOCOL_VERSION = 1`, `SNAPSHOT_FORMAT_VERSION = 1`, `RECORD_SIZE = 32`, every field offset from docs/snapshot-format.md, the flags bit assignments, exit codes (0/1/2/3/130). A TS test will grep this file: keep each constant on its own line as `public static let NAME = value`.
- `BulkRecord.swift` — the getattrlistbulk record parse, golden-buffer tested. Requested attrs: returned-attrs, error, name, objtype, fileid/linkcount as needed, alloc size, plus flags. Parse in ascending attribute-bit order. This file must be the only place the raw buffer arithmetic lives.
- `DirectoryHandle.swift` — the ONLY `open(` in the package, `O_RDONLY | O_DIRECTORY` only. RAII close.
- `ReferenceWalker.swift` — single-threaded readdir+lstat oracle, `st_blocks * 512`, explicit stack (no recursion), lstat never follows symlinks, skips firmlinks by `SF_FIRMLINK` + `st_dev`-change backstop, hardlink dedup by `(dev,ino)` Set, EPERM counted not fatal, ENOENT mid-scan skipped. Deliberately simple — this is the correctness oracle the concurrent walker (Phase 2) must match byte-exact.
- `NDJSON.swift` — emit helpers for the contract's message types; stdout only; stderr via a separate log helper.
- `Permissions.swift` — FDA probe: attempt `open(O_RDONLY|O_DIRECTORY)` on `~/Library/Mail`, `~/Library/Safari`, `~/Library/Messages`; EPERM on any ⇒ denied, ENOENT on all ⇒ unknown, else granted.

### 3. `Sources/DriveSharkFixtures/` — the fixture generator (library + used by tests)
Generates a known-answer tree in a given directory: sparse file (ftruncate 1 GiB + one 4 KiB write), hardlink pair (`link(2)`), clone attempt (`clonefile(2)`, tolerate failure and record), symlink to a large file, `chmod 000` directory, NFC/NFD unicode name pair (must round-trip byte-exact, NOT normalized), 64-level deep path, 20,000-entry flat directory, small files that exercise allocated>apparent block rounding. Deterministic given a seed. Also expose teardown.

### 4. `Sources/driveshark-scan/main.swift` — M0 subcommands only
`probe <path…>` (fsprobe's output: volume capabilities incl. CLONE_MAPPING, per-file links/apparent/alloc/flags), `fixture make|clean <dir>`, `bench <path> [--json] [--min-throughput N]` (walkbench's comparison: readdir+lstat cold/warm vs getattrlistbulk, exits non-zero below threshold), `version` (prints binary version + PROTOCOL_VERSION + SNAPSHOT_FORMAT_VERSION — `build-scanner.sh --verify` asserts on this). Emit the `hello` line at start of every subcommand per the contract. `scan`/`stat`/`volumes` come in Phase 2 — stub them to exit 1 with "not implemented" on stderr.

### 5. `Tests/DriveSharkCoreTests/`
- Golden-buffer tests for `BulkRecord` (capture real buffers from a temp fixture dir at test time; assert parsed fields against lstat's answers) + truncation/malformed-buffer fuzz (must throw/return nil, never crash).
- Tier-1 fixture invariants via `ReferenceWalker` over a generated fixture tree: sparse alloc < apparent/100; second hardlink adds exactly 0; symlink to 1 GiB adds < 4096; chmod-000 dir contributes 0 and denied += 1; small-file allocated > apparent; unicode byte-exact; deep path completes; flat-20k completes.
- Compressed-file check against `/bin/zsh` (apparent > allocated), skipped with a message if the file is absent.
- The structural grep test: no `open(` / `FileHandle(` / `fopen(` outside `DirectoryHandle.swift` in `Sources/DriveSharkCore/`.
- Determinism: two ReferenceWalker runs over the fixture tree are identical.

### 6. `scripts/build-scanner.sh`
`swift build -c release --arch arm64 --package-path packages/scanner` → install to `vendor/scanner/arm64/driveshark-scan`. `--verify` gate: `lipo -archs` exactly `arm64`; `otool -L` links only `/usr/lib` + `/System`; `driveshark-scan version` output matches the expected protocol/format versions (grep); `codesign -dv` succeeds or reports ad-hoc (dev). Keep it capable of `--universal` (both arches) behind a flag even though v1 ships arm64. Mirror build-ffmpeg.sh's fail-loud style: every gate failure names what to do.

## House rules
No emoji. Errors to stderr, protocol to stdout, never mixed. Every non-obvious filesystem behavior gets a comment citing FILESYSTEM-SEMANTICS.md by section. Claims in your report marked `[verified: run]` / `[inferred]`.

## Done means
`swift test --package-path packages/scanner` green; `bash scripts/build-scanner.sh --verify` green end-to-end on this machine `[verified: run]`; `driveshark-scan probe /` and `bench` on a small dir produce sane output (include samples in your report); committed pathspec-limited.
