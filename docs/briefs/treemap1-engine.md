# Brief: Treemap P1-E1 — squarified layout, fold, hidden tile, rect hit test

**Agent scope (exclusive):** `packages/engine/src/layout/treemap.ts`,
`packages/engine/src/layout/rect-hittest.ts`,
`packages/engine/test/engine-treemap.test.ts`,
`packages/engine/test/engine-treemap-perf.test.ts`,
`packages/engine/test/engine-rect-hittest.test.ts`.
Another agent works in `layout/rect-transition.ts` + `layout/kind.ts`
concurrently; a later serial agent owns `src/index.ts` (the barrel) — **do not
touch the barrel or any other file**. Import between your two modules and from
sibling engine modules by relative path; your tests import your modules by
relative path (match the existing engine tests' import style). No npm install.
Commits pathspec-limited naming your five files, forward only, never
`--amend`.

## Read first
`docs/briefs/treemap-context.md` (the contract you implement — exact exported
shapes), then AGENTS.md in full, then `packages/engine/src/layout/sunburst.ts`
**including every header comment** (the fold, conservation, hidden-space and
basis rules you are porting), `layout/hittest.ts` (the zero-allocation
discipline and the arcContains-style inverse used only for the property test),
`src/snapshot/view.ts` (SnapshotView, NodeRecord, manifest fields),
`src/mock/fixture-tree.ts` + `test/engine-layout.test.ts` +
`test/engine-layout-perf.test.ts` (the mock builders, the property-test style,
the perf-test harness you are mirroring), `docs/snapshot-format.md` §"Ordering
and the invariants" (BFS order, contiguous children, size-descending — the
guarantees your code may rely on).

## The design (settled — contracts in treemap-context.md are normative)
- **Squarified treemap** (Bruls/Huizing/van Wijk 2000): children sorted
  size-descending already (frozen format — never sort); greedily fill a row
  while the worst aspect ratio improves; lay the row along the shorter edge of
  the remaining rect. Lay out each parent independently; recurse only into
  kept tiles above the floor and above `maxDepth`.
- **Geometry**: all rects in CSS px in the given viewport. Per-depth gaps
  (4px, 3px below depth 3) and padding (14/12/8) per the context table. A
  parent with `labelMode(w,h) !== 'none'` reserves a header strip (export the
  strip-height constants) before the children's inner rect.
- **The fold ports exactly** (sunburst.ts is the reference): kept children are
  a prefix; the cut is an area floor derived from `minTilePx` (pick the
  constant so kept tiles keep a ≥ ~3px short edge under squarify's near-square
  aspect; document the derivation in a comment); the `'smaller'` cell is one
  subtraction `parent.size − Σkept`, emitted whenever non-zero even if its
  rect degenerates to zero area (conservation is a layout property, not a
  rendering nicety); `foldedCount`/`foldedBytes` exact. `expandSmaller` drops
  the threshold, nothing else.
- **Hidden tile**: volume root only (`scanKind` absent ⇒ volume), size from
  `manifest.totals.hiddenBytes` read never derived, basis widening at the root
  as in `hiddenBytesFor`/`descend`. Placed last among the root's children.
- **`branch`**: depth-1 kept cells get `i % 5` in layout order; descendants
  inherit; root and synthetic cells get -1.
- **Emission depth-major** (port `regroupByRing` → depth slices), children of
  one parent contiguous within a slice, `parentCell` remapped, `depthOffsets`
  length `maxDepth + 2`. cells[0] is the root cell covering the viewport.
- **`maxCells` guard**: hard budget 20 000 (assert in tests at maximal
  settings, never assume).
- **rect-hittest.ts**: `hitTestTreemap` descends from the root using
  contiguous child ranges — deepest cell containing the point, zero allocation,
  degenerate (w<=0||h<=0) cells never match; a point in a gap or padding
  answers the deepest cell whose rect contains it (the parent). `cellsInRect`
  fills a caller-allocated Uint32Array with every SELECTABLE cell (kind
  'node', nodeId >= 0) fully or partially inside the rect, deepest-wins rules
  documented by your tests; returns the count. `nearestCell` moves between
  siblings (same parentCell) by nearest centre in the given direction,
  half-plane test first; document ties in tests.
- Determinism: identical inputs → byte-identical layout. No Date.now, no
  Math.random anywhere.

## Tests (the load-bearing ones — mirror the sunburst suite's rigour)
- **Conservation in bigint** at every parent, on the 200k mock and adversarial
  fixtures (0-byte children, single giant child, >65k flat dir, denied
  subtrees).
- Prefix-fold property; fold exactness; no fold where nothing folded;
  expandSmaller semantics.
- Hidden tile: exactly one, only under a volume root, exact size, none when
  re-rooted, none for folder scans, absent-scanKind-means-volume.
- Depth-major grouping + contiguous-children + parentCell integrity +
  depthOffsets slicing; determinism (deep-equal on repeat).
- **Hit-test property test**: ≥10 000 random points over random layouts vs a
  brute-force deepest-containment scan; boundary cases (shared edges, gap
  points, viewport edges, degenerate cells); cellsInRect vs brute force;
  nearestCell direction/symmetry properties.
- **Perf** (`engine-treemap-perf.test.ts`, mirror the existing harness):
  layout of the 200k mock median < 8 ms (record the actual number in the test
  comment); fold flatness (20× nodes → ~constant time); a full pointer sweep
  hit-tested inside one frame budget.

## Done means
Gate green (`npx tsc -b && npm run typecheck -w packages/app && npx vitest run`
and `swift test --package-path packages/scanner` — Swift is a sentinel, you
touch nothing it covers). Commits land your five files only. Report: exported
surface as implemented (any deviation from the contract flagged loudly), the
area-floor derivation, measured perf numbers marked `[verified: run]`, and
anything the barrel agent must export.
