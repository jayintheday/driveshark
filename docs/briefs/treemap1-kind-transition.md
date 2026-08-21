# Brief: Treemap P1-E2 — zoom transition pairing + the Kind classifier

**Agent scope (exclusive):** `packages/engine/src/layout/rect-transition.ts`,
`packages/engine/src/layout/kind.ts`,
`packages/engine/test/engine-rect-transition.test.ts`,
`packages/engine/test/engine-kind.test.ts`.
Another agent works in `layout/treemap.ts` + `layout/rect-hittest.ts`
concurrently; a later serial agent owns `src/index.ts` — **do not touch the
barrel or any other file**. Your modules must not import from the concurrent
agent's files: `rect-transition.ts` defines its inputs against the `Cell`
shape declared in `docs/briefs/treemap-context.md` via a local structural
interface (the barrel agent reconciles; the shapes are identical by contract).
Tests import your modules by relative path. No npm install. Commits
pathspec-limited naming your four files, forward only, never `--amend`.

## Read first
`docs/briefs/treemap-context.md` (exact exported shapes — normative), then
AGENTS.md in full, then `packages/engine/src/layout/transition.ts` including
the header and the `:164-187` wrapped-angles bug note (you are porting the
pairing model and its guards), `src/snapshot/view.ts` (SnapshotView,
NodeRecord.flags, `nodeFlags`, manifest), `docs/snapshot-format.md` §"Node
record"/"Flag bits"/"Ordering and the invariants" (BFS order, contiguous
children, `index == 0 || index > parent[index]` — what makes one explicit-stack
DFS with O(depth) working memory correct), `test/engine-transition.test.ts`
(the exactness-at-endpoints style you mirror).

## The design (settled)
### rect-transition.ts
- `matchCells` keyed `` `${kind}:${nodeId}` `` — same rationale as the
  sunburst's matcher: fold cells carry the parent's nodeId, kind disambiguates;
  never pair a parent with its own fold. Partition is exhaustive:
  both + exiting + entering covers every input cell exactly once.
- `interpolateCells(pairing, t)`: plain lerp on x/y/w/h; **exact equality with
  `from` at t=0 and `to` at t=1** (write the endpoint tests first — the
  sunburst's angle-wrapping bug note is the cautionary tale); entering cells
  fade in (alpha 0→1 in the last 40% of t), exiting fade out (first 40%),
  travelling cells alpha 1. Clamp t to [0,1].
- `cubicBezier(p1x,p1y,p2x,p2y)`: the CSS timing-function algorithm
  (Newton-Raphson + bisection fallback on the x-for-t inversion); test against
  known values of `(.22,.61,.36,1)` and identity/linear cases. No overshoot for
  monotone control points. `DEFAULT_ZOOM_MS = 320`.

### kind.ts
- `classifyName(name, isDir)`: extension table (media / archive / code /
  cache / document) + special directory names that classify their whole
  subtree (`Caches`, `DerivedData`, `node_modules`, `.git`, `Trash`, browser
  cache dirs, …— your table, tested). Returns null when nothing matches
  (leaves inherit context; see rollup). Case-insensitive on extensions;
  exact-match on special dir names.
- `computeKindIndex(view)`: **one explicit-stack DFS** over the arena via
  `firstChild`/`childCount` (never recursion — depth is unbounded). Per-frame
  accumulators: bytes per class (number is fine — 2^53 ≫ any volume) + an
  `unclassified` bucket. Rules:
  - A special-dir match assigns that class to the entire subtree beneath it
    (deeper special dirs override — the stack makes this natural).
  - A file classifies by extension, else by the inherited dir class, else
    `other`.
  - `aggregate` and `truncated` nodes (see flag bits): their unaccounted bytes
    land in `unclassified`, **never guessed**. `accessDenied` likewise.
  - On directory pop: `kindOf[i]` = dominant class by bytes, `sharePct[i]` =
    that class's share of the directory's own `size` (0–100, rounded down);
    unclassified bytes dilute the share — that is the honesty rule.
  - Files: `kindOf` = own class, `sharePct` = 100.
- `regenerates(name, isDir)`: true for the cache class's table rows (the
  confirm modal's risk rule — one table, two consumers).
- `KIND_ORDER`: the Uint8 ↔ class mapping, exported.

## Tests
- Transition: endpoint exactness (deep equality at t=0/t=1 including x/y/w/h),
  exhaustive partition, fold/parent non-collision, alpha ramps, clamping,
  bezier known-value table, easing monotonicity.
- Kind: classification table rows; special-dir subtree override and deeper
  override; dominant + share arithmetic vs a brute-force subtree walk on
  mock fixtures (build with `mock/fixture-tree.ts`); aggregate/truncated/
  denied bytes counted unclassified; sharePct bounds; KIND_ORDER round-trip;
  `regenerates` agrees with the cache table. Budget one perf case:
  `computeKindIndex` over the 200k mock under 500 ms (record actual).

## Done means
Gate green (all four legs — Swift untouched sentinel). Commits land your four
files only. Report: exported surface as implemented (deviations flagged), the
extension/special-dir table for design review, measured kind-index time
`[verified: run]`, and what the barrel agent must export.
