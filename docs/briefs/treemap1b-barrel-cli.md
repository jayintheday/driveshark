# Brief: Treemap P1b-E3 — barrel exports + the CLI `treemap` command

Runs AFTER E1 and E2 have landed (their modules exist on this branch).

**Agent scope (exclusive):** `packages/engine/src/index.ts` (add exports
only — delete nothing), `packages/cli/src/**` (currently a scaffold),
`packages/cli/test/cli-treemap.test.ts`, and `packages/cli/tsconfig.test.json`
only if it is missing (verify first — Gotcha 2). **No other files.** No npm
install. Commits pathspec-limited naming files, forward only, never `--amend`.

## Read first
`docs/briefs/treemap-context.md`, AGENTS.md in full, the landed
`packages/engine/src/layout/{treemap,rect-hittest,rect-transition,kind}.ts`
(export exactly what they export — reconcile E2's local structural `Cell`
against E1's canonical one by importing E1's type there if trivial, or leave
the structural twin with a comment if not), `packages/engine/src/index.ts`
(the barrel's grouping/comment style), `src/node.ts` (openSnapshotFile —
the CLI reads real snapshots through the node entry), `packages/cli/src/
index.ts` (the stub you are growing), `test/engine-boundaries.test.ts` (the
structural rules your barrel additions must not break).

## The design (settled)
- **Barrel**: export from the four new layout modules in the existing layout
  section's style: `layoutTreemap`, `labelMode`, types `Cell`,
  `TreemapLayout`, `TreemapOptions`; `hitTestTreemap`, `cellsInRect`,
  `nearestCell`, `NavDirection`; `matchCells`, `interpolateCells`,
  `cubicBezier`, `DEFAULT_ZOOM_MS`, types `CellPairing`, `InterpolatedCell`;
  `classifyName`, `computeKindIndex`, `regenerates`, `KIND_ORDER`, types
  `KindClass`, `KindIndex`. The pure barrel stays pure — `engine-boundaries`
  enforces it.
- **CLI**: `driveshark treemap <snapshot.dsks> [--root <id>] [--width N]
  [--height N] [--depth N] [--min-tile N] [--expand-smaller] [--json]`.
  Defaults: 1600×1000, depth 3, min-tile 3, root = snapshot root. Opens the
  snapshot via `@driveshark/engine/node`, lays out via the pure entry, prints
  one row per cell: index, depth, nodeId, kind, x/y/w/h (one decimal),
  size via the engine's `formatBytes`, branch, name. `--json` prints the
  TSV's data as JSON lines instead. Errors (missing file, bad snapshot, bad
  root id) exit non-zero with one plain sentence on stderr — no emoji, no
  stack trace. Keep the stub's existing `--help` behaviour and register the
  new command in it. This is the debugging front door AGENTS.md promises
  ("works in the CLI, fails in the app" narrows to the Electron layer), so
  the output must be diff-stable: deterministic ordering is guaranteed by the
  layout; do not add timestamps.
- **Tests** (`cli-treemap.test.ts`, vitest): build a snapshot fixture in-memory
  or via the engine's mock builders written to a temp file with the node
  entry's own writer if one exists — otherwise construct a `MemoryByteSource`
  view and test the CLI's pure formatting/arg-parsing layer directly (split
  the command into a pure `runTreemapCommand(view, opts) → lines` function so
  the test does not need a file at all; keep the thin fs wrapper untested or
  smoke-tested via a temp file). Assert: row shape, deterministic repeat,
  `--json` round-trips, bad-args exits. Confirm `tsconfig.test.json` exists or
  copy the engine's pattern (Gotcha 2: a NEW package must copy it or its tests
  are silently unchecked).

## Done means
Gate green (all four legs). `node packages/cli/bin/driveshark.js treemap
--help` works `[verified: run]` and a real dump against a mock-built snapshot
is shown in the report. Report: exact barrel additions, CLI usage text, any
reconciliation done between E1/E2 shapes, verified-vs-inferred.
