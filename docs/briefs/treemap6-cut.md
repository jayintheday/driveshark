# Brief: Treemap P6-C1 — the sunburst comes out

Runs AFTER P5 lands, alone — no concurrent agents. The gate must be green at
EVERY commit; the whole brief is sequencing, and the orchestrator interleaves
two commits of its own between yours (the frozen five). Never `--amend`; no
npm install; pathspec commits naming files.

## Read first
`docs/briefs/treemap-context.md`, AGENTS.md, then the current state of every
file named below (do not trust this brief's line memories — the branch has
moved). Grep before every deletion: `rg 'sunburst|ArcWire|tree:layout|
LayoutSnapshotWire|layoutSunburst|hueFor|--dv-|--chart-'` and read each hit.

## The interleave (each numbered step is ONE gated commit)

1. **C1**: `views/inspector.ts` goes treemap-only — delete the arc-era bridge
   halves (they are comment-marked "deleted at the cut"), make the `hue` dep
   OPTIONAL (main still passes it until step 2; an excess property on a
   literal is a compile error, so optionality is the bridge), delete every
   `state.layout` read. Prune `renderer-inspector.test.ts`'s bridge cases.
2. **Orchestrator** (not you): `main.ts` — delete `loadLayout` and its call
   sites, the hue bag and the `views/chart.js` imports, switch the context
   menu and menu-key subject resolution from `layout.arcs` to treemap cells
   via the landed `cellForNode`; `store.ts` — delete `layout`/`setLayout`;
   `views/contracts.ts` — nothing expected.
3. **C1**: delete `views/chart.ts`, `views/chart-overlay.ts`,
   `lib/canvas.ts`, `packages/app/test/renderer-chart.test.ts`. Styles:
   delete the `--chart-*` and `--dv-*` families, `--dur-reroot`, the
   `.chart-well__hub/total/label` rules (the well div itself stays — the
   treemap lives in it), and the dv-era `describe` block in
   `renderer-styles.test.ts`; delete the four unreferenced `.woff2` files
   under `renderer/assets/fonts/` and the `fonts.css` tombstone's dead
   references (R3's report locates all of this).
4. **C1**: the wire — `shared/ipc.ts`: delete `ArcWire`,
   `LayoutSnapshotWire`, `LayoutParams`, `REQ.layout`/`tree:layout` and its
   RequestMap/DriveSharkApi entries; make `Prefs.depth/minTilePx/colourMode`
   REQUIRED; leave `rings`/`minSweepDeg` optional-deprecated THIS commit
   (the store literal still carries them). `preload/index.ts`: drop `layout`.
   `main/handlers.ts`: drop `[REQ.layout]` + `readLayoutKnobs`.
   `main/scan-service.ts`: drop `layout()` + `#toWire` + `MAX_WIRE_ARCS`.
   Prune the layout cases from `app-ipc-contract.test.ts` /
   `app-scan-service.test.ts`.
5. **Orchestrator**: `store.ts` prefs literal drops `rings`/`minSweepDeg`.
6. **C1**: `shared/ipc.ts` deletes the deprecated `rings`/`minSweepDeg`
   fields; `main/prefs.ts` drops their normalising (unknown keys already
   drop on write — that IS the migration); `views/settings.ts` should
   already be clean (S2's phase) — verify, do not edit unless a stray
   reference breaks the build, and name it in the report if so.
7. **C1**: the engine — delete `layout/sunburst.ts`, `layout/hittest.ts`,
   `layout/hue.ts`, `layout/transition.ts`; prune the barrel's sunburst
   section; delete `engine-layout.test.ts`, `engine-layout-perf.test.ts`,
   `engine-transition.test.ts`. `engine-boundaries` must stay green (it
   requires every module reachable — deleting modules AND their exports
   together keeps it so).

## Rules
- After every commit: `git show --name-only HEAD` (scope), the four-leg gate.
- If a deletion exposes a dependency this brief did not predict, STOP and
  report rather than improvising a workaround — the orchestrator owns the
  interleave.
- Nothing user-facing changes appearance in this phase; any visual diff is a
  defect. The Swift suite must not change outcome.

## Done means
`rg 'sunburst|ArcWire|tree:layout|minSweepDeg|--dv-|--chart-'` over
`packages/` and `styles/` returns only deliberate historical mentions in
comments that EXPLAIN the treemap (name each survivor in the report and why
it stays). Gate green. Report: the commit list, survivors, anything
unexpected.
