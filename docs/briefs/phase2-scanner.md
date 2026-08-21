# Brief: Phase 2-Sc — the product scanner: concurrent walker, arena, writer, scan/stat/volumes

**Agent scope (exclusive):** `packages/scanner/**`, `scripts/build-scanner.sh`, `scripts/gate-scanner.sh` (new). Five other agents are working elsewhere (engine, renderer views x3, app main). Never touch their trees, root configs, AGENTS.md, or docs. No npm install.
**Commits:** pathspec-limited, forward only — **never `--amend`** (AGENTS.md Gotcha 1). Gate: `swift test --package-path packages/scanner` green, plus the root vitest suite untouched.

## Read first
Your own M0 code; `docs/scanner-contract.md` and `docs/snapshot-format.md` **as amended after M0** — five orchestrator rulings landed post-M0 (developer subcommands, cancelled/error payloads, O_NOFOLLOW, directory-zero, magic bytes) and three more after the engine review (**root node name is empty; the manifest schema is frozen — four groups mirroring the NDJSON messages; hidden space**). Re-read both docs fully; they have changed since you last saw them. Also the internal filesystem-semantics research, §5 (concurrency shape) and §9 (memory budget).

## Obligations from the rulings (do these first)
1. `DirectoryHandle` opens with `O_RDONLY | O_DIRECTORY | O_NOFOLLOW` — update the grep test to assert the third flag.
2. `ReferenceWalker` counts **zero** bytes for a directory's own metadata, on every filesystem, so oracle ≡ walker by definition. Update its tests accordingly.
3. Root node name is empty; `manifest.volume.root` is the only spelling of the mount root.
4. The manifest emits exactly the frozen four-group schema.

## Deliverables (M1 + M2)

### 1. `FSWalker` — the concurrent walk
Fixed pool of `Thread`s over a shared work stack guarded by `NSCondition` (LIFO for depth locality; steal from the other end). Pool size: clamp(activeProcessorCount, 4, 8) as the starting point, and **measure** — this machine is 6P+6E; report the number that wins. NOT Swift Concurrency (getattrlistbulk blocks; the cooperative pool starves — say so in a comment). Per directory: one `getattrlistbulk` loop (256 KiB buffer) through `BulkRecord`; `NodeArena.allocateChildren(count)` takes the arena lock ONCE per directory and returns a contiguous block; all field writes are lock-free into disjoint indices. Firmlink skip + st_dev backstop; hardlink dedup by (dev,ino) in a lock-striped set; EPERM → accessDenied flag + aggregated warn; ENOENT mid-scan → skip. Cancellation: atomic flag between batches. Iterative, never recursive.

### 2. `NodeArena` — SoA, UInt32 indices
Preallocated growable columns (size, firstChild, childCount, parent, nameOffset, descendants, nameLength, depth, flags) + append-only name blob. Post-order roll-up after the walk (sizes + descendants), single linear pass exploiting parent-before-child once BFS-remapped — or roll up pre-remap with an explicit traversal; your call, tested either way.

### 3. `SnapshotWriter`
Walk-order arena → sort children size-descending → BFS remap (u32 index map) → stream 32-byte records + name blob + manifest per the frozen format. Zeroed header first, single pwrite rewrite on close. Unlink on cancel/error. Free-space check before writing; below threshold, engage `--compact` (files under 64 KiB fold into per-directory aggregate nodes, exact totals preserved, header flag set) — also engaged by explicit `--compact`. **Measure and report serializeMs separately** (the research flagged the tail as a risk; if the sort dominates, parallelize per-directory sorts).

### 4. `Accounting` + `ContainerInfo`
Allocated sizes; container numbers via `diskutil info -plist` (PropertyListSerialization) with statfs-on-Data fallback, source recorded; free vs purgeable via both statfs and the volume resource values route if needed; `hidden = containerUsed − Σattributed`, never clamped — negative goes to the wire and fails debug assertions loudly.

### 5. Subcommands: `scan`, `stat`, `volumes`
- `scan <path> [--out F] [--compact] [--json]`: full NDJSON lifecycle per the contract (hello → volume → progress ≤10Hz + top → done|cancelled|error). `scan --root <subtree>` for subtree rescans. Exit codes per contract.
- `stat <path…>`: per path — exists, (dev,ino), allocated size, st_flags (SF_IMMUTABLE/UF_IMMUTABLE/SF_RESTRICTED/SF_DATALESS), mount point?, still-a-directory?. NDJSON out. This is the pre-deletion re-stat the app calls.
- `volumes [--json]`: mounted volumes with capacities, container membership, capabilities, FDA state.

### 6. Self-measured exit criteria + `scripts/gate-scanner.sh`
`done` carries peakRssBytes (getrusage), walkMs, serializeMs. `--cancel-after <ms>` prints observed cancel latency. `gate-scanner.sh` runs the M1/M2 gates against a real volume: full `/System/Volumes/Data` scan < 60 s wall, peak RSS < 600 MB, cancel < 200 ms, two consecutive scans byte-identical totals, and `driveshark reconcile`-style residual check (compute here in the script from the done line: containerUsed − attributed − hidden == 0 exactly). **Run it on this machine and put the real numbers in your report** `[verified: run]` — these are THE M1 exit criteria.

### 7. Tests
Concurrent-vs-oracle byte-exact equality on the fixture tree AND on a real directory (e.g. /Applications, tolerating churn by re-running on mismatch once); writer round-trip (write → Swift SnapshotReader → assert invariants: contiguity, descending sort, BFS, root name empty, manifest schema keys); determinism (totals only — per-path hardlink attribution is documented unstable); cancel leaves no file behind; compact preserves totals exactly.

## Notes
- The engine's TS reader will consume your files — `packages/engine/test/` has format tests; after your writer lands, run `npx vitest run` once to confirm nothing broke cross-language, and report the result (their protocol-lockstep test greps your Protocol.swift — any new constants keep the bare-literal style).
- Report your measured pool-size sweet spot, walk/serialize split, and RSS so the orchestrator can update docs/tasks.md targets with observed numbers.
- U+26A0 allowed in comments; zero emoji in any output string.

## Done means
`swift test` green; `gate-scanner.sh` green on this machine with real numbers reported; root vitest still green; committed forward-only pathspec-limited.
