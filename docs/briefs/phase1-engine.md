# Brief: Phase 1-E — engine: snapshot reader, layout, hit test, guard, format, mock

**Agent scope (exclusive):** `packages/engine/**`. Nothing else — other agents are concurrently in `packages/scanner` and `packages/app`. Do not edit root configs, AGENTS.md, or any shared file. **No `npm install`** — the engine is pure TS with zero runtime deps; vitest and typescript are already at the root.
**Commits:** `git commit -- packages/engine`, conventional prefixes, root gate green first (`npx tsc -b && npx vitest run`).

## Read first
1. `docs/snapshot-format.md` + `docs/scanner-contract.md` — FROZEN specs you implement against. Report defects, don't patch them.
2. The internal build-plan research, §"Sunburst layout & hit testing" — the layout algorithm and polar hit test.
3. `../castgorilla/packages/engine/src/index.ts` — the barrel discipline: one public surface, nothing reaches into subpaths.

## Package rules
`@driveshark/engine`, ESM, strict TS (base config), **no Electron imports anywhere, no `node:fs` outside `src/scanner/` and `src/snapshot/file-source.ts`, no `child_process` outside `src/scanner/`** — a boundary grep test (yours to write) enforces all three. Public surface is the barrel `src/index.ts` only.

## Deliverables

### 1. `src/wire/constants.ts` — the lockstep half
`PROTOCOL_VERSION = 1`, `SNAPSHOT_FORMAT_VERSION = 1`, `RECORD_SIZE = 32`, field offsets (size 0, firstChild 8, childCount 12, parent 16, nameOffset 20, descendants 24, nameLength 28, depth 29, flags 30), flags bit assignments (directory, symlink, dataless, package, hardlinkDeduped, apparentExceedsAllocated, accessDenied, mountPoint, firmlinkSkipped, aggregate, truncated, protected — in that bit order from 0), header layout constants, exit codes. Write `test/protocol-lockstep.test.ts`: parse `packages/scanner/Sources/DriveSharkCore/Protocol.swift` textually (it exists or will land this phase — if absent, the test skips with a loud message rather than failing) and assert every shared constant is equal. **If the Swift file is present and disagrees, the TS constants are NOT the ones to change — flag it in your report.**

### 2. `src/snapshot/` — the reader
- `source.ts`: `interface ByteSource { read(offset: number, length: number): Uint8Array; readonly byteLength: number }` — the injected capability.
- `view.ts`: `SnapshotView.open(source)` — validates magic + formatVersion (refusal returns a typed refusal, never throws a bare Error), exposes `header`, `manifest`, `node(index): NodeRecord`, `children(index, limit?)` (ONE contiguous read — children are a contiguous range by format invariant), `name(index)`, `path(index)` (walks parent chain, joins with '/'), `descendants`, flags accessors. All reads through DataView over the ByteSource; little-endian; i64 sizes as `bigint` at the boundary, `number` internally where < 2^53 with an explicit guard.
- `file-source.ts` (impure): fd + pread paged source, 64 KiB pages, LRU cap 512 pages (~32 MiB); plus the adaptive path — if nodes section < 32 MiB, read it fully into one ArrayBuffer behind the same interface.
- `memory-source.ts`: ArrayBuffer-backed source for tests and the mock.

### 3. `src/layout/` — pure math (the heart)
- `sunburst.ts`: `layoutSunburst(view, rootId, opts: {maxDepth, minSweepRadians, expandSmaller?})` → `{arcs: Arc[], ringOffsets: Uint32Array}` with `Arc = {nodeId, parentArc, ring, startAngle, endAngle, size, kind: 'node'|'smaller', foldedCount, foldedBytes, hue}`. Recursive descent; children already size-descending (format invariant) so the fold is a prefix scan stopping at the first child under minSweep; tail = `parent.size − Σkept` (O(1)); arcs grouped by ring, sorted by startAngle within ring. The wheel is NOT 360°: the root's sweep is `used/(used+free)` of the circle when laying out a whole volume root (per manifest volume numbers); free space is simply absent.
- `hue.ts`: positional ramp — hue from angular midpoint mapped over `hueStart + sweep·(θmid/2π)` (parameters passed in, not hardcoded; the app reads CSS `--dv-*` tokens and passes them), lightness/saturation modulated by ring. Pure function `hueFor(θmid, ring, params)`.
- `hittest.ts`: `hitTest(layout, geom: {cx,cy,innerRadius,ringThickness,rings}, x, y): number | null` — `r=hypot`, `θ=atan2` normalized to [0,2π), `r<innerRadius` → root arc index, ring beyond count → null, binary search the ring's startAngle-sorted slice via ringOffsets. Zero allocation: returns an index into `arcs`.
- `transition.ts`: `matchArcs(from, to)` by nodeId → pairing arrays; `interpolate(pairing, t)` — old-only arcs collapse toward center and fade, new-only expand outward (research spec). Allocation allowed here (not the hover path).

### 4. `src/guard/guard-path.ts` — pure deletion guard
`guardPath(path, ctx: {volumeRoots: string[], homeDir: string})` → `null | RefusalKind` where RefusalKind ∈ `'volume-root'|'mount-point'|'system-path'|'home-itself'|'home-standard-folder'|'trash'|'protected'`. Table-driven: volume roots; `/System`,`/bin`,`/sbin`,`/usr` (except `/usr/local` subtree); `/Library` and `~/Library` themselves (contents allowed); `$HOME` itself; the standard home folders themselves (Desktop, Documents, Downloads, Library, Movies, Music, Pictures — contents allowed); `.Trash`/`.Trashes` components. Flag-based refusals (SF_IMMUTABLE etc.) happen main-side with live stat data — out of your scope; say so in the doc comment. Exhaustive unit table test with literal paths.

### 5. `src/format/bytes.ts`
`formatBytes(n: bigint|number)` matching the suite voice: `128.5 GB`, `593.5 MB`, `1,009 bytes`; decimal units (GB not GiB — parity with the paid incumbent and with Finder, note the choice in a comment); one decimal place ≥ MB; `formatBytesSpoken(n)` for AX ("128.5 gigabytes"). Golden-table tested including 0, 1023, exactly 1 GB, 1 TiB-scale bigint.

### 6. `src/protocol/events.ts`
`parseScannerLine(line): ScannerEvent | {t:'violation'; line}` — typed unions for hello/volume/progress/top/warn/done/cancelled/error per the contract; unknown `t` or non-JSON → violation (never throws); 1 MiB line guard.

### 7. `src/mock/fixture-tree.ts`
Deterministic seeded generator producing an in-memory `.dsks` image (via memory-source): ~200k nodes, plausible size distribution (a few huge subtrees, long tails), correct BFS + contiguity + descending-sort invariants, plus a mock volume manifest. This is what unblocks the whole app before the Swift scanner exists. Also `mockVolumes()` for the picker.

### 8. `src/scanner/` (impure)
- `binary.ts`: resolution order `$DRIVESHARK_SCANNER` → `vendor/scanner/arm64/driveshark-scan` → **hard error naming both places checked. No PATH fallback** (comment why: a PATH hit is a stale dev build shipping undetected).
- `process.ts`: `startScan(req, deps)` → `{events: AsyncIterable<ScannerEvent>, done: Promise<ScanOutcome>, cancel(): Promise<void>}` — spawn, line-split stdout through parseScannerLine, SIGTERM on cancel, `'close'` not `'exit'`, an `exited` promise that never rejects. Port the shape (NOT the merged-stdio part — our streams stay separate, the contract says why) from `packages/backend/src/process/supervised-child.ts` in github.com/jayintheday/booksybear, and port `pids.ts` beside it.

### 9. Tests (`packages/engine/test/`)
Beyond the per-module tests above: layout property tests — 10,000 random points: `hitTest` result, when non-null, contains the point (inverse check by polar containment); every layout's arcs within a ring are non-overlapping and sorted; fold conservation: Σ(kept arcs + folded tail) per parent ≡ parent size exactly (bigint). Perf smoke: full layout over the 200k mock in < 8 ms median of 20 runs on this machine `[verified: run]` — record the number in your report, not just pass/fail. Boundary grep test (rule set above).

## Done means
Root gate green (`npx tsc -b && npx vitest run` — engine tests all included); barrel exports exactly the public surface; perf number reported; committed pathspec-limited. Report anything ambiguous instead of improvising.
