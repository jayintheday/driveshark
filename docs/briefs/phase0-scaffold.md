# Brief: Phase 0 — scaffold, docs, frozen specs

**Agent scope:** everything under `./` EXCEPT `docs/briefs/` (orchestrator-owned).
**You may run `npm install` once** (single lockfile write). Commit at sensible gate-green intervals with **pathspec-limited commits**: `git commit -- <paths>` (never a bare `git commit` — it commits the whole index). Conventional prefixes (`feat:`, `docs:`, `chore:`). Never commit real volume names, personal paths, or Apple credentials.

## What DriveShark is

A macOS disk-space visualizer in the class of the paid incumbents: volume picker → sunburst chart with a hover-driven inspector ("explore a whole volume by sweeping the mouse"). A sibling app alongside Cast Gorilla. Pay once via Gumroad for the official signed build; the source is MIT and public. Dark-only warm charcoal + lagoon-cyan accent `#3da8c9`. **Stack: Electron shell + native Swift scanner CLI sidecar.** Differentiators vs the paid incumbent: honest accounting (allocated sizes, visible `hidden space` residual, disclosed APFS-clone imprecision) and real accessibility.

Read before writing anything:
1. `AGENTS.md` in github.com/jayintheday/booksybear — the working-agreement model to adapt (NOT copy: DriveShark has no calibre).
2. The internal build-plan and filesystem-semantics research — the research the specs encode.
3. `../castgorilla/docs/DISTRIBUTION.md` — distribution policy to inherit.
4. The internal design-language notes, §3 — house design DNA (for design.md's summary section).

## Deliverables

### 1. Workspace scaffolding

```
driveshark/
├── package.json            npm workspaces ["packages/*"], type: module, node >=24, private
├── tsconfig.base.json      strict, noUncheckedIndexedAccess, noImplicitOverride, composite, NodeNext
├── tsconfig.json           project references: engine + cli ONLY (packages/app deliberately outside — document why in a comment: DOM + Bundler resolution can't join the graph; the gate is two commands)
├── vitest.config.ts        include packages/*/test/**/*.test.ts
├── .gitignore              vendor/ release/ dist/ node_modules/ NOTES.local.md *.dmg .build/ *.dsks
├── README.md               short: what it is, gate command, packages table
├── CLAUDE.md               exactly one line: "Read @AGENTS.md"
├── AGENTS.md               see deliverable 2
├── scripts/                empty .gitkeep for now (build-scanner.sh comes in Phase 1)
├── vendor/scanner/arm64/   gitignored, .gitkeep
└── packages/
    ├── scanner/            placeholder README.md only (Swift package lands Phase 1)
    ├── engine/             package.json (@driveshark/engine) + tsconfig.json + src/index.ts (empty barrel with header comment: "The CLI and the app import everything from here — nothing reaches into subpaths.") + test/.gitkeep
    ├── cli/                package.json (@driveshark/cli, bin: driveshark) + tsconfig.json + src/index.ts placeholder + test/.gitkeep
    └── app/                package.json (@driveshark/app, version 0.1.0) + tsconfig.json placeholder + src/.gitkeep + test/.gitkeep
```

Gate must run green on the empty skeleton: `npx tsc -b && npx vitest run --passWithNoTests`. (The app-typecheck leg joins the gate in Phase 1 when packages/app has a real tsconfig.)

### 2. AGENTS.md

Adapt BooksyBear's, with this fixed section order (castgorilla's mature ordering): identity/naming → distribution policy → working agreement → testing/gate → layout table → dated Status block → gotchas (empty scaffold for now) → packaging pointers → commands. Must include:

- **Identity constants, never to move**: appId `co.driveshark.app` (it is the TCC identity — moving it orphans the user's Full Disk Access grant); productName `DriveShark`; macOS 14+; arm64-only; signing identity supplied at build time via `CSC_NAME="Intheday Ltd (29UYFH4USR)"`, never committed to electron-builder.yml (bare qualifier for `CSC_NAME`, prefixed for raw codesign — the two tools disagree); keychain profile `driveshark`.
- **Working agreement**: all implementation code by Opus subagents; orchestrator briefs/reviews/verifies; concurrent agents get non-overlapping path scopes stated in the brief; **pathspec-limited commits** (include BooksyBear's whole-index trap explanation and the `git reset --soft HEAD~1` recovery); gate green before every commit; claims marked `[verified: run]` / `[verified: source]` / `[verified: launching]` / `[inferred]`; no `npm install` unless the brief allows it.
- **Five orchestrator-owned frozen files** (once they exist): `renderer/store.ts`, `renderer/main.ts`, `views/contracts.ts`, `views/dom.ts`, `renderer/element-ids.ts` — agents propose changes in reports, orchestrator applies.
- **Data safety**: the user's real disk is never the deletion test subject; write paths are exercised only against generated fixture trees and `hdiutil` scratch images. Deletion goes through `shell.trashItem` only; `fs.rm` is banned from the codebase.
- **Distribution policy**: DMGs to Gumroad only; never GitHub Release assets or public CI; tags with zero assets fine; notary credentials stay in local keychain profile `driveshark`; never commit real volume names/paths/sizes tied to a person's disk (characteristics only).
- **The gate**: `npx tsc -b && npm run typecheck -w packages/app && npx vitest run` plus `swift test --package-path packages/scanner` (note the inherited trap: root `tsc -b` does NOT cover packages/app).
- Status block dated 2026-08-16: Phase 0 scaffolding, nothing proven, everything ahead.

### 3. docs/snapshot-format.md — FROZEN SPEC (verbatim content below; expand prose, do not change values)

The `.dsks` snapshot file: little-endian, 8-byte-aligned sections: header (128 B) · nodes (nodeCount × 32 B, **BFS level order**) · names (UTF-8 blob, no terminators) · manifest (JSON).

Header:
```
u32 magic 'DKS1' | u32 formatVersion=1 | u32 headerSize=128 | u32 flags
u32 nodeCount    | u32 rootIndex(=0)
u64 nodesOffset  | u64 namesOffset | u64 namesLength
u64 manifestOffset | u64 manifestLength
u64 scanIdLo | u64 scanIdHi | i64 startedAtMs | i64 finishedAtMs
(zero-pad to 128)
```
Header is rewritten by pwrite at offset 0 on close (offsets/finishedAt unknown until then).

Node record — exactly 32 bytes, array-of-structs:
```
off sz  field        note
 0   8  size    i64  subtree allocated bytes (file: its own ALLOCSIZE)
 8   4  firstChild u32  valid iff childCount > 0
12   4  childCount u32  (u32 not u16 — >65k-entry flat dirs are real)
16   4  parent   u32  root's parent is itself
20   4  nameOffset u32 into the name blob
24   4  descendants u32 nodes beneath (inspector's "N items")
28   1  nameLength u8  NAME_MAX is 255
29   1  depth    u8
30   2  flags    u16
```
flags bits: directory, symlink, dataless, package, hardlinkDeduped, apparentExceedsAllocated, accessDenied, mountPoint, firmlinkSkipped, aggregate, truncated, protected.

Invariants (each gets a test): children of a node are one contiguous index range; children are **pre-sorted size-descending by the writer**; BFS ordering (a node's index > its parent's); the "smaller objects" fold is therefore a prefix scan with O(1) tail = `parent.size − Σkept` (residuals land visibly in the fold, never silently dropped). Design consequences to state: full layout at 7 rings / 0.5° minSweep touches ≤ ~5,040 records regardless of volume size; the reader holds an fd + page LRU, never the whole file; no inode is stored (hardlink dedup is transient inside Swift; morph matching uses the arena index, stable within one snapshot). formatVersion mismatch ⇒ reader refuses in one sentence and the app rescans — a snapshot is a cache in `~/Library/Caches/co.driveshark.app/snapshots/`, not a document; **no migration path, ever** (say so). `--compact` mode: files under a threshold fold into per-directory `aggregate` nodes (exact totals preserved) — the ENOSPC/memory escape hatch, recorded in header flags.

### 4. docs/scanner-contract.md — FROZEN SPEC (verbatim content below; expand prose, do not change values)

One-shot process model (the ffmpeg pattern, not calibre-server): `driveshark-scan` is spawned per scan, writes the snapshot, exits. No resident scanner. Deletion re-stat is a one-shot `driveshark-scan stat <paths…>`; subtree rescan is a one-shot `scan --root`.

stdout is strict NDJSON, one object per line, every line carries `v:1` and `t`. stderr is human text, never parsed, never merged with stdout (a non-JSON line on stdout is a protocol violation a test asserts on). Message types:
- `hello` — first line, before any work: `{v,t,protocolVersion:1,binary,pid,capabilities:{cloneMapping:bool,fullDiskAccess:"granted"|"denied"|"unknown"}}`. The TS side refuses on protocolVersion mismatch. This is the packaging-regression detector.
- `volume` — `{root,container,containerUsed,free,freePurgeable,source:"diskutil"|"statfs"}` (the fallback source is recorded because a silent statfs under-report would poison hidden-space arithmetic).
- `progress` — `{entries,dirs,bytes,denied,elapsedMs}`, throttled ≤10 Hz, a counter never a tree.
- `top` — `{tops:[{name,bytes}]}` per-top-level-dir subtotals (lets the UI fill in during scan).
- `warn` — aggregated `{code,count,sample}` (never one line per EPERM).
- `done` — `{snapshot,nodeCount,attributedBytes,hiddenBytes,peakRssBytes,walkMs,serializeMs}` — the scanner self-measures its exit criteria (getrusage).
- `cancelled` (exit 130), `error`.
Framing: newline-delimited, 1 MB max-line guard. Cancellation: SIGTERM → atomic flag checked between getattrlistbulk batches (≤256 KB each); writer aborts and unlinks partial file.

Binary resolution order (TS side): `$DRIVESHARK_SCANNER` → `vendor/scanner/arm64/driveshark-scan` (dev) / `Contents/Resources/scanner/driveshark-scan` (packaged) → **hard error. No PATH fallback** (a PATH hit is a stale dev build shipping undetected). Env var set as an import-time side effect in `scanner-paths.ts`, imported first, set-if-unset, no existence check (fail loud, not fall through).

Semantics the scanner guarantees (from the research, cite `FILESYSTEM-SEMANTICS.md`): allocated sizes (`ATTR_FILE_ALLOCSIZE`); walk `/System/Volumes/Data` for the startup volume; skip `SF_FIRMLINK` entries with `st_dev`-change backstop; hardlink dedup by `(dev,ino)` — totals deterministic, per-path attribution documented as unstable under concurrency; NEVER `open()` anything but directories (`O_RDONLY|O_DIRECTORY` in exactly one file, grep-enforced — this is the structural proof no `SF_DATALESS` file is ever materialized); symlinks lstat'd never followed; container-level numbers from `diskutil info -plist`; reconciliation invariant `containerUsed − Σattributed − hidden ≈ 0`, negative residual = double-count bug surfaced loudly in debug.

Lockstep rule: `Sources/DriveSharkCore/Protocol.swift` and `packages/engine/src/wire/constants.ts` both declare PROTOCOL_VERSION, SNAPSHOT_FORMAT_VERSION, RECORD_SIZE and field offsets; `protocol-lockstep.test.ts` greps the Swift file and asserts equality. Exit codes: 0 ok · 1 error · 2 refused (version mismatch) · 3 reconciliation drift · 130 cancelled.

### 5. docs/DISTRIBUTION.md
Adapt castgorilla's: Gumroad only, hard rules, ship checklist skeleton (build-scanner --verify → dist:dmg → three log greps: 0× "skipped macOS notarization", 0× "file source doesn't exist", 1× "notarization successful" → codesign DMG → notarytool submit --keychain-profile driveshark --wait → stapler staple; the order is load-bearing — signing invalidates a ticket).

### 6. docs/design.md (skeleton — the D agent completes it in Phase 1)
Sections with the settled decisions filled in: dark-only warm charcoal (`#1a1714` family, opt-in `data-theme='light'` pairs defined but set by nothing); accent lagoon cyan `#3da8c9` with **exactly three jobs** (selection/cursor · primary action · live/in-progress) and the one documented exception (every picker row gets a filled Scan button — peers, not ranked); focus stays cream, never the accent; `--dv-*` data-viz namespace separate from the accent system (hue-start 152, sweep 330° — stops short of closing so the 12-o'clock seam stays legible; `--dv-hidden` borrows destructive oxblood deliberately); type = Fredoka display (small deliberate role) + Geist UI + Space Mono numerics, self-hosted; motion 110/180/260/420ms + `--dur-reroot: 350ms`, no springs; suite mascot rule (kawaii lives in the brand; the product surface stays quiet, mascot-free, emoji-free); the v2 boundary note (search/filter needs a main-side query channel — do not quietly move the tree into the renderer to ship it).

### 7. docs/tasks.md
P0/P1/P2 board with acceptance criteria, seeded from the phase table in this brief's parent plan: P0 = engine layout/fold/hitTest (200k fixture → ≤4,300 arcs <8ms; property-tested hit test), IPC contract + handler table, tokens cascade + styles test, picker + in-row scan, sunburst + hover (60fps 10s sweep, flat heap); P1 = re-root/breadcrumb/browser-semantics history, collector two-stage delete, keyboard + tree AX; P2 = FDA panel, preview, Terminal/Finder, settings, about. Written to be usable without source-code context.

### 8. docs/accessibility.md (skeleton)
The keyboard map (↑↓ siblings · →← descend/ascend · Return re-root · Space preview · Escape ordered: preview→up→picker · ⌘[ ⌘] browser-semantics history · ⌘↑ enclosing · ⌘⌫ collect · ⌘R rescan · ⌘O scan folder · ⌘, settings); the two-cursors rule (`hoverId` pointer vs `focusId` keyboard, chart highlights `hoverId ?? focusId`); canvas = role="img", the inspector tree IS the AX surface; per-arc AX elements deliberately not attempted (no supported Chromium path; recorded divergence from research BUILD-PLAN §7); one polite debounced announcer, assertive only for deletion outcome; M7 VoiceOver criterion is a human pass.

## Done means

Gate green on the skeleton; all files above exist and read as finished documents (the two frozen specs are complete enough that three agents could build against them without asking questions); committed in sensible pathspec-limited commits on `main`.
