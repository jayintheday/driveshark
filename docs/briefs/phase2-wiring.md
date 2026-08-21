# Brief: Phase 2-W — main-process integration: real scanner, direct engine imports, honest progress

**Agent scope (exclusive):** `packages/app/src/main/**`, `packages/app/src/shared/ipc.ts`, `packages/app/src/preload/index.ts`, `packages/app/test/app-*.test.ts`. Five other agents work elsewhere (scanner Swift, engine, three renderer-views agents); never touch renderer files, the frozen five, index.html, styles, root configs, AGENTS.md, or docs. No npm install. Commits pathspec-limited, forward only (never `--amend` — AGENTS.md Gotcha 1, which was learned on YOUR predecessor's commit).

## Read first
The Phase 1 main-process code (you are evolving it, not rewriting), `docs/scanner-contract.md` + `docs/snapshot-format.md` **as amended** (rulings landed after Phase 1: manifest schema frozen, root name empty, hidden-space arc, developer-subcommand rules), the engine barrel (real imports now — `SnapshotView`, `openSnapshotFile`, `layoutSunburst`, `hitTest`, `matchArcs`, `startScan`, `openMockSnapshot`, `mockVolumes`, `guardPath`, `formatBytes`, `parseScannerLine` — read `packages/engine/src/index.ts` for the exact surface), and `scan-service.ts`'s own comments about what Phase 2 must replace.

## Deliverables

### 1. Retire the probing and the duplicate mock
Delete `src/main/engine-surface.ts` (its own comment says so: "a permanent capability check is a permanent invitation to ship a build with half the engine missing") — import the engine directly and let the typechecker be the contract. Delete `src/main/mock-tree.ts`; the mock path becomes the engine's `openMockSnapshot()` + `mockVolumes()` behind the same `DRIVESHARK_MOCK=1` / no-binary-in-dev conditions, with the mock reason string preserved on VolumeSummary (the UI's honesty notice keys off it — do not break that).

### 2. Real scan wiring
`scan-service.ts`: when the scanner binary resolves, `scan:start` spawns via the engine's `startScan` → stream events → jobs + EVT pushes → on `done`, open the snapshot file (`openSnapshotFile`), hold the `SnapshotView` keyed by scanId, emit `scan:ready` from the manifest (fields per the frozen schema; `cloneMappingUnsupported` from capabilities). `tree:layout` runs `layoutSunburst` over the held view and serializes to `LayoutSnapshotWire` (your existing bytes.ts narrowing; **`Arc.kind` gains `'hidden'`** — pass it through, don't filter). `tree:details` walks the real view (path via the engine's root-substitution — manifest.volume.root replaces the root's empty name). `tree:ancestors` real. Cancellation → engine cancel → SIGTERM path. Snapshot lifecycle: previous view closed (fd!) when replaced; all closed on quit; the fd-leak-on-throw class was already found once in the engine — audit your open/close pairing.
Keep the mock path fully working — `npm run dev` with no binary must behave exactly as Phase 1 did (labelled), and with `vendor/scanner/arm64/driveshark-scan` present a real scan of a REAL FOLDER (never the whole volume in tests) must work end to end. The Sc agent is landing `scan` concurrently — structure so binary-present is runtime-detected; if it hasn't landed by your gate time, verify the real path against a snapshot you cannot yet produce by unit-testing the seam with a hand-built .dsks from the engine's `buildMockSnapshot` written to disk, and say so.

### 3. Honest-progress split (ruling)
Volume scans have a known denominator: put `bytesExpected` (containerUsed) on the scan job/progress for volume targets; folder scans omit it. `HAS_HONEST_PROGRESS` becomes per-instance rather than per-kind, or keep the kind table and add the field — your call, tested. The picker agent (P) is building the UI both ways (fraction when `bytesExpected` present, indeterminate otherwise).

### 4. `scan:rescan` subtree form
When `nodeId` is given: resolve the node's real path from the held view, spawn `scan --root <path>`, and on completion **replace the whole held snapshot** (v1 semantics: a subtree rescan produces a fresh full layout of that subtree as the new scan root, breadcrumbed back via a rescan boundary — simplest honest v1; do NOT attempt in-place arena surgery). If that proves wrong mid-implementation, narrow openly and report.

### 5. FDA + volumes real
`volumes.ts`: real volume enumeration — spawn `driveshark-scan volumes` when the binary exists (parse its NDJSON), else mock. `fda.ts` (may be inside volumes/scan-service currently): probe via the scanner's hello capabilities on any spawn, cache with probedAt.

### 6. Tests
Update the contract/scan-service tests for all of the above; add: snapshot-lifecycle (open/close/replace never leaks — assert via injected fs fake or fd tracking), hidden-arc passthrough, bytesExpected presence rules, rescan-replaces semantics, the parse of `volumes` NDJSON. Keep the paths-rule grep green (`collector:addDropped` stays the only path-bearing param).

## Done means
Four-leg gate green; `npm run dev` mock path verified launching AND (if the Sc binary landed in time) a real folder scan verified launching — describe both; report proposed main.ts-renderer wiring needs if any surfaced, verified-vs-inferred marked.
