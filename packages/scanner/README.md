# packages/scanner

The native scanner: a Swift package producing `driveshark-scan`, the one-shot
CLI the app spawns to walk a volume and write a `.dsks` snapshot.

**Phase 2, M1/M2.** The product scanner exists and has walked a real volume:
7.6M nodes of `/System/Volumes/Data` in 25 s, 435 MB peak RSS, 25 ms cancel
latency, reconciling to exactly zero (`scripts/gate-scanner.sh`, Full Disk
Access denied). A snapshot it wrote has been opened by the TypeScript reader,
which reconstructed an absolute path that exists on disk.

## What is here

```
packages/scanner/
├── Package.swift
├── Sources/
│   ├── DriveSharkCore/            no UI, no Foundation on the hot path
│   │   ├── Protocol.swift         the Swift half of the lockstep pair
│   │   ├── BulkRecord.swift       the getattrlistbulk parse, bounds-checked
│   │   ├── DirectoryHandle.swift  the only file that may open for READING
│   │   ├── SnapshotFile.swift     the only file that may open for WRITING
│   │   ├── FSWalker.swift         the concurrent walk, a pool of Threads
│   │   ├── NodeArena.swift        chunked struct-of-arrays, UInt32 indices
│   │   ├── SnapshotWriter.swift   BFS remap, sort, stream, header rewrite
│   │   ├── Accounting.swift       container truth, free space, hidden bytes
│   │   ├── Cancellation.swift     SIGTERM, and the token a walk holds
│   │   ├── ReferenceWalker.swift  the readdir+lstat correctness oracle
│   │   ├── NDJSON.swift           stdout protocol, stderr prose
│   │   └── Permissions.swift      the Full Disk Access probe
│   ├── DriveSharkFixtures/
│   │   └── FixtureTree.swift      the known-answer tree
│   └── driveshark-scan/           scan, stat, volumes, probe, fixture,
│                                  bench, version
└── Tests/DriveSharkCoreTests/     74 tests
```

## The two documents this package is written against

- [`docs/scanner-contract.md`](../../docs/scanner-contract.md) — the process
  model, the NDJSON wire protocol, binary resolution, exit codes. Frozen.
- [`docs/snapshot-format.md`](../../docs/snapshot-format.md) — the byte layout
  the writer produces and the engine's reader consumes. Frozen.

Both are frozen: a value in them changes only by an explicit decision recorded
in the same commit as the code, never as a side effect of implementation.

## Three rules that predate the code

1. **Exactly one file may open for reading**, and only ever as
   `O_RDONLY | O_DIRECTORY | O_NOFOLLOW`. `StructuralTests` enforces it over the
   whole of `Sources/DriveSharkCore`, and the forbidden list includes `opendir`
   and `fdopendir` — which is why `DirectoryStream` lives in
   `DirectoryHandle.swift` rather than beside the walker that uses it. That
   single constraint is the structural proof that no `SF_DATALESS` file is ever
   materialized: a scan must never trigger an iCloud download. `SnapshotFile.swift`
   is the one file allowed to open for WRITING, with its own tighter allowlist:
   it creates with `O_EXCL` and may never read.
2. **`Protocol.swift` is half of a lockstep pair.** Its constants are asserted
   against `packages/engine/src/wire/constants.ts` by a TypeScript test that
   greps this source. So every declaration is `public static let NAME = value`
   on one line, with a bare literal, no type annotation and no numeric
   underscore separator — `Number("1_000")` is `NaN` in JavaScript. A test in
   this package enforces that shape, because nothing in Swift would.
3. **No `-Ounchecked`, ever.** `BulkRecord.swift` parses a buffer the kernel
   filled at offsets the kernel chose. Its bounds checks are the difference
   between a thrown error and a segfault inside somebody's scan, and the fuzz
   test has already caught one arithmetic trap that would have taken the process
   down on a corrupted `objtype`.

## Commands

| | |
|---|---|
| Tests | `swift test --package-path packages/scanner` |
| Build the binary | `bash scripts/build-scanner.sh` |
| Verify a build | `bash scripts/build-scanner.sh --verify` |
| The M1 exit criteria | `bash scripts/gate-scanner.sh` |
| Scan a volume | `driveshark-scan scan /System/Volumes/Data` |
| Volume and file attributes | `driveshark-scan probe /bin/zsh` |
| Build a fixture tree | `driveshark-scan fixture make /tmp/dsfix` |
| Compare enumeration APIs | `driveshark-scan bench /Applications` |

`scripts/build-scanner.sh` compiles release arm64 and installs the binary at
`vendor/scanner/arm64/driveshark-scan`, which is where the app looks for it in
development. The directory is tracked; the binary is not.

## Output discipline

**stdout is strict NDJSON on every subcommand**, including the developer ones,
and every line carries `v` and `t`. **Everything a human reads is on stderr** —
`probe`'s tables, `bench`'s summary, usage, errors. That is not a style choice:
the contract requires `hello` on stdout at the start of every subcommand, and a
non-JSON line on stdout is a protocol violation, so there is no room left on
stdout for prose.

## A platform trap worth knowing before you touch the walk

**`lstat` cannot see a firmlink.** Measured here: `/usr/share/snmp` reports
`0x100000` through `lstat` and through single-file `getattrlist`, and `0x900000`
— with `SF_FIRMLINK` set — through `getattrlistbulk` on its parent. The same
holds for `/Users`, `/Applications` and everything else in
`/usr/share/firmlinks`. Resolving a path follows the firmlink and returns the
target's attributes; enumerating the parent returns the directory entry, and
only the entry carries the flag.

The `st_dev` backstop does not cover it either: `/usr/share/snmp` and
`/System/Volumes/Data/usr/share/snmp` are the same inode on the same device.

So the concurrent walker sees firmlinks and the oracle cannot. `ReferenceWalker`
reads `/usr/share/firmlinks` — the table the OS itself is configured from —
which keeps it independent of the API it exists to check.
