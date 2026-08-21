# Brief: Phase 2-C — the sunburst: two canvases, the rAF hover, the base cache

**Agent scope (exclusive):** `packages/app/src/renderer/views/chart.ts`, `views/chart-overlay.ts`, `renderer/lib/canvas.ts`, `renderer/lib/motion.ts`, `packages/app/test/renderer-chart.test.ts` (pure parts only — no DOM in tests). Five other agents work elsewhere; never touch their files, the frozen five (`store.ts`, `main.ts`, `views/contracts.ts`, `views/dom.ts`, `element-ids.ts`), `index.html`, styles, or main-process files. No npm install. Commits pathspec-limited, forward only (never `--amend` — AGENTS.md Gotcha 1).

## Read first
`views/contracts.ts` (View/renderHover/AppActions — your factory signature), `store.ts` (AppState shape, hoverId/focusId), `main.ts` (how views are mounted and the HoverFrame you receive — note the orchestrator wires your view into the array at wave close; export `createChartView(deps): View & { hitTester(): HitTester }`), `@driveshark/engine` barrel (layoutSunburst Arc shape, hitTest signature, hueFor params), `packages/app/src/shared/ipc.ts` (LayoutSnapshotWire — the wire arc shape you actually receive), `docs/design.md` (dv tokens, two-greys rule), `styles/tokens.css` (the `--dv-*` and `--chart-*` values), and the internal teardown research on the paid incumbent, §4–5.

## The design (settled)
- **Two stacked canvases you create at mount** inside the `#chart` well (the static `#chart-canvas` in index.html is a Phase 1 leftover — do not use it; propose its removal in your report). Base canvas: full arc repaint only on layout change, resize, DPR change. Overlay canvas: per-changed-frame `clearRect` + the hovered arc's ancestor path lift (`--dv-lift` wash + `--dv-lift-edge` 1.5px stroke on the hovered arc) and the non-ancestor veil (`--dv-veil`) — the veil composites over the base so the base is never repainted on hover.
- Geometry from tokens via `getComputedStyle` at mount + on resize: `--chart-inner-r`, `--chart-ring-w`, `--chart-rings`; center label (root total, Space Mono via CSS class on a DOM element overlaying the hub — the `#chart` well already has landmark children; build your own subtree).
- **DPR**: backing store w×dpr, CSS size w, setTransform; re-created on ResizeObserver AND a `matchMedia('(resolution: Ndppx)')` change listener (monitor-drag fires no resize).
- **Hue**: compute per arc via the engine's `hueFor` with params read from `--dv-*` tokens. `kind:'smaller'` arcs fill `--dv-smaller`; **`kind:'hidden'` arcs fill `--dv-hidden`** (a ruling landed after Phase 1: the engine emits a hidden-space arc at ring 1 under a volume root — draw it like any node arc, oxblood). Arc stroke `--dv-stroke` at `--dv-stroke-w`. The wheel does not fill 360° — the empty remainder is the well's own background (`--dv-backdrop`), painted by CSS, not by you.
- **The hover path allocates nothing.** `renderHover(state, frame)` receives the frame main.ts built (or null = reset). Your job per frame: if `frame.arcIndex` changed since last frame, repaint the overlay (walk the ancestor chain via the wire arcs' `parentArc` into a preallocated Uint32Array, ≤ rings entries). No array methods, no object literals, no string building in the frame path. The center label on hover shows the hovered subtree's size — one memoized formatBytes call ONLY when arcIndex changed (the formatter caches its last pair).
- `hitTester()`: returns a bound closure over the engine's `hitTest` + current geometry, for main.ts to install into its seam (the orchestrator wires it). Off-chart → null is already main.ts's job via pointerleave; your hit tester returns null for backdrop radius.
- `lib/motion.ts`: `prefersReducedMotion()` over matchMedia with a change listener — the morph (Phase 3) and any canvas animation must consult it; the CSS blanket switch cannot reach a rAF loop.
- `lib/canvas.ts`: the pure-ish helpers (DPR setup, annulus-sector path builder taking cx/cy/r0/r1/θ0/θ1). Keep the arc drawing loop tight: one beginPath per arc, fill, optional stroke.

## Accessibility (acceptance criteria, not a later pass)
Canvas elements get `role="img"` and one sentence `aria-label` updated on layout change ("Sunburst of <root name>, <total>. Use the list beside it to explore."). No per-arc AX (recorded divergence — the tree is the AX surface). Focus never lands on the canvases.

## Tests (pure only — no DOM in the suite)
Ancestor-chain walk over a hand-built wire arc table; geometry math (token px parsing, DPR transform values); hue param parsing from a style string; reduced-motion state machine. The 60fps/flat-heap criterion is verified by launching at wave close (orchestrator runs it with you in Phase 2 review) — state what you could and could not verify.

## Done means
Gate green (four legs); your view factory exports exactly `createChartView`; report: proposed main.ts wiring diff (do NOT apply it), proposed element-ids/index.html changes if any, what is verified vs inferred.
