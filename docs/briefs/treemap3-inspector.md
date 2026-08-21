# Brief: Treemap P3-R4 — the inspector reads cells, and the voice follows

**Agent scope (exclusive):** `packages/app/src/renderer/views/inspector.ts`,
`packages/app/src/renderer/lib/speech.ts`,
`packages/app/test/renderer-inspector.test.ts` (new),
`packages/app/test/renderer-speech.test.ts` (updates).
Three other agents concurrently own: the treemap view + libs (R1), chrome +
`index.html` (R2), styles (R3). **Never touch their files or the frozen
five.** No npm install. Commits pathspec-limited naming files, forward only,
never `--amend`.

## Read first
`docs/briefs/treemap-context.md` (rulings 1/2/9; the CellWire shape),
AGENTS.md in full, the WHOLE of `views/inspector.ts` (1035 lines — the row
pool, the roving cursor, `fillRows`, `writeRow`, `recomputeStructure`,
`dotColor`, the keyboard handler, `dispatchFocus`; you are converting its two
polar sites and extending it, not rewriting it), `lib/speech.ts` +
`renderer-speech.test.ts`, `views/contracts.ts` + `store.ts` AS LANDED
(`HoverFrame.cellIndex`, `state.treemap: TreemapWire | null`,
`prefs.colourMode`), `docs/accessibility.md` (the tree's semantics — no
`aria-expanded`, every row `aria-level="1"`, drill-down not expand — all of
which SURVIVE unchanged).

## The design (settled)
- **Data source swap**: the inspector reads `state.treemap` (cells,
  depthOffsets) instead of `state.layout`. The conversions, exactly two plus
  their consequences:
  - `fillRows`: children of cell `i` are the contiguous run in depth slice
    `cells[i].depth + 1` with `parentCell === i` (contiguity is a layout
    invariant — binary-search the slice bounds or scan; the slice is
    depth-major exactly as rings were). The synthetic-row logic
    (smaller/hidden/overflow, the hidden-space synthesis when
    `treemap.hiddenBytes > 0` but no hidden cell arrived) ports as-is.
  - `dotColor`: colour mode 'size' → resolve the CSS token
    `--tm-branch-<branch>-d<min(depth,4)>` via getComputedStyle (read ONCE
    per render pass into a small cache keyed branch:depth, not per row);
    'kind' → the class token at the cell's `kindShare` alpha. Synthetic rows
    keep their existing grey/hatch treatment.
  - `recomputeStructure`'s root detection becomes `depth === 0 && parentCell
    === -1 && cells[0]` (the layout guarantees cells[0] is the root).
- **New inspector content** (the spec's panel, rendered with the existing
  pool-and-`setText` discipline — no innerHTML, no per-frame allocation):
  - Badges row: `folder` (directory), `regenerates` (kindClass === 'cache'),
    `unreadable` (the hidden row). Badge elements from a fixed pool of 3,
    toggled by class.
  - Percent lines: "N% of <parent name>" and "M% of disk" (percentOfRoot is
    already in the HoverFrame; percent-of-parent = cell.sizeBytes /
    parent.sizeBytes — read from the cells, guard divide-by-zero).
  - "Largest inside": the first three child cells (they are size-descending
    by format) — three fixed rows, name + size, hidden when childless.
  - "modified N days ago" does NOT appear anywhere — Age data is deferred;
    do not stub it.
- **Keyboard**: the tree's own handler and its arrow semantics are UNCHANGED
  (ruling 1 — the panel keeps ↑↓→← exactly as documented). Return/⌘⌫/etc.
  port mechanically to cell indices. `keySubject`/`keyFocus` become cell
  indices; `dispatchFocus` unchanged in shape (synthetic → `focus(null)`,
  same recorded gap).
- **speech.ts**: row sentences gain percent-of-parent per ruling 9 —
  "Caches, folder, 86.2 gigabytes, 41 percent of Library, 3 of 12 items."
  Keep `spokenFold` ("smaller objects, swallowed N…") and the hidden-space
  sentence; `formatBytesSpoken` is injected as today. Percent is spoken as an
  integer ("41 percent"), omitted when the parent is the root's synthetic
  container or the percent rounds to 0.
- The inspector's hover/focus resolution (`treeFocused && keySubject !== null
  ? keySubject : frame !== null ? frame.cellIndex : (keySubject ?? rootCell)`)
  keeps its exact shape — only the field rename touches it (ruling 2 rests
  on it).

## Tests
`renderer-inspector.test.ts` (new; pure functions and the pool discipline via
jsdom-free table tests where the existing suite style allows): child-range
resolution over hand-built cell tables (contiguity, empty, synthetic rows,
overflow at 26), root detection, badge predicate table, percent arithmetic
guards, largest-inside selection. `renderer-speech.test.ts`: the new sentence
shape, percent omission rules, fold/hidden sentences unchanged.

## Done means
Gate green (all four legs — note the app still RUNS the sunburst this phase;
inspector must keep working against `state.layout` if `state.treemap` is
null: **feature-detect, render from whichever is present, treemap preferred**
— that is the additive-era bridge and it is deleted at the cut). Report:
proposed contracts.ts deltas if HoverFrame needs more fields, what
feature-detection looks like, verified-vs-inferred.
