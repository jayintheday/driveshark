# Brief: Phase 3-A — the Collector, the context menu, the preview, the confirm

**Agent scope (exclusive):** `packages/app/src/renderer/views/{collector,context-menu,preview,confirm}.ts` (new files), `packages/app/src/renderer/lib/collector-copy.ts`, `packages/app/src/main/**` EXCEPT `main/ipc.ts` (the orchestrator wires new handler registrations — propose the diff), `packages/app/src/shared/ipc.ts` (extend, keeping every existing contract-test invariant green), `packages/app/test/app-*.test.ts` + `test/renderer-collector-copy.test.ts` (new). Two other agents are active: the chart agent in `views/chart*.ts` + `lib/{canvas,motion}.ts` and the scanner agent in `packages/scanner/**` — never touch their files, the frozen five, index.html, or styles. No npm install. Named-file pathspec commits, forward only, never `--amend` (Gotchas 1 and 5).

## Read first
`AGENTS.md` (Status + all 7 gotchas), `docs/scanner-contract.md` (as amended — `stat` is real now), `main/collector.ts` + `main/actions.ts` + `main/scan-service.ts` as shipped (you extend, not rewrite), `views/context-menu` precedent in the teardown notes inside `docs/design.md`, `packages/engine/src/guard/guard-path.ts` (the pure guard — main re-runs it), the shipped inspector/picker views for the view-factory idiom, and `styles/components.css` §7 (the collector strip classes exist and the strip is currently hidden — your report lists the unhide + any new classes for the styles pass).

## Rulings baked in (do not relitigate)
- **`tree:details` performs a LIVE `lstat`** for `apparentBytes` and `modifiedAt` (the 32-byte record carries neither; fresh beats stale anyway). Nullable when the stat fails; the preview says "unreadable" rather than inventing. Implement in main with an injected stat capability.
- **Post-delete semantics: mark stale, offer rescan.** The snapshot file is immutable; do NOT attempt arena surgery. After a delete job, `scan:ready`'s held summary gains `stale: true` (field exists), the UI offers a quiet rescan, and every number on screen stays exactly what was scanned — honest staleness beats invented freshness.
- **No `fs.rm` anywhere, ever. `shell.trashItem` only** (injected). No permanent delete in v1.
- **Mock scans refuse the entire flow** (`isMock` already refuses reveal/terminal — extend to collector add and delete).

## Deliverables

### 1. The Collector strip (`views/collector.ts`)
The persistent bottom band (markup landmarks exist: `#collector-tray`, `#collector-count`, `#collector-total`): staged rows with display path + per-item size + per-row remove, running total, `Delete…` and `Clear` buttons (three-tier button rules), drop target for drags from the chart/inspector (Phase 3 keeps in-app staging only — `collector:addDropped` from Finder is wired main-side already; accept it if free). Rows come from `collector:changed`. Refused items render as refusals with their reason (refusals-as-data already flow). Unhide the strip only when the result screen is up AND it has items OR a drag is in progress — propose the exact rule in your report for the styles pass.

### 2. The context menu (`views/context-menu.ts`)
Exactly five items (teardown parity): Expand smaller objects (DISABLED with a "Phase 3+" note — the re-root-into-fold design is deferred; do not fake it), Preview (Space), Show in Finder, Open in Terminal, Move to Collector (⌘⌫). Portalled to body root, `role="menu"`, full keyboard operation, opened by contextmenu on chart (needs the hit result — the chart exposes hover state via the store's `hoverId`; use that) and on inspector rows. Greyed states from the arc's `canCollect`/protected flags where present; main re-checks authoritatively regardless.

### 3. The preview panel (`views/preview.ts`)
The app's own floating dark panel (never Quick Look): icon via `driveshark-icon://`, name, kind, **apparent** size + item count (from live-lstat details — clearly labelled apparent, per the teardown's Docker.raw lesson), modified date, close button. Opens on Space (the inspector's keymap already dispatches `preview(nodeId)` through its extras bag — your report proposes the main.ts wiring that makes `isPreviewOpen`/`closePreview` real so Escape's ordered chain works). Focus-trapped while open; Escape closes it first.

### 4. The confirm sheet (`views/confirm.ts`)
Two-stage commit: `Delete…` opens a sheet whose buttons NAME outcomes ("Move 3 items to Trash" / "Keep them" — never OK/Cancel), stating item count, total bytes, that the Trash can put them back, and **which volume's Trash per group** (main knows; put `trashVolume` on the collector state per item). `--destructive` is label colour only. `aria-modal`, focus-trapped, initial focus on "Keep them".

### 5. Main-side: the delete job, end to end
`collector:delete` (channel exists) becomes real: kind `'delete'`, honest per-item progress. Per item, in order: (a) **re-stat via one `driveshark-scan stat <paths…>` spawn for the whole batch** (parse its NDJSON; the subcommand is live — check its real output shape first and flag surprises); missing → `gone`, materially changed (size or (dev,ino)) → `skipped-changed`, immutable/SIP flags → `refused`; (b) re-run `guardPath`; (c) `shell.trashItem`. Item states: `pending|running|trashed|skipped-changed|gone|refused|failed` — a terminal state never describes a write that did not happen. After the job: `stale: true` on the held summary, push updated ready + collector:changed. The assertive announcer line for the outcome is the feedback view's job — emit the data it needs.

### 6. Tests
Delete-job state machine with a fake stat/trash (every item state reachable; trash NEVER called after a failed re-stat or re-guard); collector add refusals (mock scan, protected, ancestor-descendant overlap); details live-lstat nullability; contract test extensions for any new channels/fields (keep the paths-rule grep green — display paths on collector rows are one of the two allowed surfaces); collector-copy vocabulary test (port the pattern, mutation-test it).

## Done means
Four-leg gate green; a full stage→review→confirm→trash flow drives end to end in a test against fakes AND `[verified: launching]` against a DISPOSABLE fixture tree (make one with `driveshark-scan fixture make` in a temp dir, scan it as a folder scan, stage a fixture file, delete it, verify it landed in the Trash — NEVER a real user file; AGENTS.md Data safety). Report: main.ts/ipc.ts wiring diffs proposed not applied, new CSS classes for the styles pass, surprises in `stat`'s real output, verified-vs-inferred marked.
