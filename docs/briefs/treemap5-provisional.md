# Brief: Treemap P5-S1 — the provisional map: what a scan looks like

Runs AFTER P4 integration (the treemap view is registered and drawing).

**Agent scope (exclusive):** `packages/engine/src/layout/provisional.ts` (new),
`packages/engine/src/index.ts` (**one barrel line only** — you are the sole
engine toucher this phase), `packages/engine/test/engine-provisional.test.ts`
(new), `packages/app/src/renderer/views/treemap.ts` (sole owner this phase —
the scanning-state rendering that replaces the `paintProvisional` stub),
`packages/app/test/renderer-treemap.test.ts` (extend). Two other agents (S2
settings, S3 docs) run concurrently — disjoint. Never the frozen five; propose
main.ts deltas if any. No npm install. Pathspec commits naming files, never
`--amend`.

## Read first
`docs/briefs/treemap-context.md` (decision 5 and ruling 6 — the provisional
map IS the ruled divergence from the spec's state A), AGENTS.md,
`docs/scanner-contract.md` §`top` (the data you have: per-top-level-dir
`{name, bytes}` subtotals, "a preview of the outcome, not a data source"),
`shared/ipc.ts` `ScanProgress.tops`, `layout/treemap.ts` (the squarify row
logic you reuse — extract-and-share only if it needs NO signature change;
otherwise a small local copy with a comment naming the twin),
`views/treemap.ts` as landed (the `paintProvisional` seam, the scan-tick
duration token `--dur-scan-tick`, `prefersReducedMotion`).

## The design (settled)
- **`layoutProvisional(tops, bytesExpected, width, height): TreemapLayout`** —
  pure, depth-1 only: a root cell plus one cell per top entry (size-descending
  input NOT guaranteed by the contract — sort a copy, ≤ ~50 entries), plus one
  **remainder cell** `bytesExpected − Σtops` (kind `'hidden'`, hatch — the
  spec's "resolving" fill) when positive. `nodeId` is **-1 on every cell** —
  no arena exists yet, and nothing may pretend one does. Same gaps/padding as
  the real layout's depth 1. Conservation: cells sum to
  `max(bytesExpected, Σtops)` exactly.
- **The view renders it when** `state.treemap === null` and
  `state.progress?.tops` is non-empty: paint via the normal base-paint path
  (labels obey the same thresholds; every fill is the hatch except the top
  cells, which take branch colours in layout order). **Non-interactive**: the
  hit tester answers null while provisional (no ids to act on), the overlay
  stays dark, pointer gestures are inert. Between ticks, ease each cell's rect
  over `--dur-scan-tick` (200ms) **pairing by name** — top names are stable
  for a whole scan; entering cells appear at their target rect (no fly-in).
  Reduced motion: cuts.
- At `scan:ready` the real layout **cuts** in (never tweens — different data
  source; the provisional pairing key is a name, the real one is an id).
- The toolbar/status-bar show scan progress already (R2's work) — you change
  nothing there. No "reading <path>" line exists anywhere (decision 5).

## Tests
Engine: conservation, remainder emission rules (positive only), sorting,
nodeId always -1, determinism, ≤ 52 cells. View: provisional-vs-settled
source selection, non-interactivity (hit tester null), name-pairing of the
tick ease, reduced-motion cut. Style as the landed suites.

## Done means
Gate green (all four legs). Report: what the tick ease pairs on and its
allocation profile (the scan path must not allocate per tick beyond the new
layout itself), whether squarify was shared or twinned and why,
verified-vs-inferred.
