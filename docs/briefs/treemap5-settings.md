# Brief: Treemap P5-S2 — settings sheds the sunburst's knobs

Runs AFTER P4 integration.

**Agent scope (exclusive):** `packages/app/src/renderer/views/settings.ts`,
`packages/app/src/renderer/views/about.ts` (only if copy shifts),
`packages/app/test/renderer-copy.test.ts` (the settings clauses). Two other
agents (S1 engine/view, S3 docs) run concurrently — disjoint. Never the
frozen five; propose main.ts deltas if any. No npm install. Pathspec commits
naming files, never `--amend`.

## Read first
`docs/briefs/treemap-context.md` (rulings 5 and 7), AGENTS.md,
`views/settings.ts` in full (what exists: which controls, how they persist,
what `renderer-copy.test.ts` pins), `main/prefs.ts` (what survives the
normaliser), `views/toolbar.ts` as landed (depth and colour mode live THERE).

## The design (settled)
- **Remove the rings and fold-threshold (minSweep) controls** — they
  configure a chart that is leaving. Do not remove the underlying prefs
  fields (the cut phase owns the wire); the sheet just stops offering them.
- **Do not add depth, minTilePx or colour-mode controls.** Depth and colour
  mode are toolbar controls (ruling 5); `minTilePx` is the honesty floor and
  design-owned (ruling 7) — a settings row for it would be "nothing that
  needs explaining" violated.
- What remains in the sheet (expandSmaller if present, FDA panel, the rest)
  stays exactly as it is. If removing the two controls leaves an empty
  section, remove the section header too rather than shipping a heading over
  nothing.
- Copy tests updated to pin the new control inventory (absent means absent —
  a test that the rings row is GONE, in the suite's existing style).

## Done means
Gate green (all four legs). Report: the control inventory before/after, any
copy decisions, verified-vs-inferred.
