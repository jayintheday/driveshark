# Brief: Treemap P3-R1 — the treemap view, the overlay, rects, and the pointer machine

> ⚠️ **SPENT BRIEF — HISTORY, NOT AN INSTRUCTION.** This describes what one
> agent was asked to build in P3 and is kept because a decision reads
> differently once you know what it replaced. Four passes have overtaken it (the
> cut, the fidelity wave, the calm pass, the design review, the mock-gap pass).
> **Build against the source and `treemap-context.md`, never against this file.**
>
> The one line most likely to do damage is the heading below:
> `createTreemapView(deps): View & { hitTester(): HitTester }`. **That seam is
> deleted.** Handing main a bound hit test left main converting a client point
> itself — against `#chart`, while the cells live in `.tm-well` 8px inside it —
> so hover resolved 8px off the cursor and disagreed with the click path at the
> same pixel, for the whole branch, on the promise the product is built around.
> The view owns the pointer listeners now and answers `pointerCell(): number`;
> no coordinate crosses the boundary. A test sweeps every renderer file to keep
> it that way.

**Agent scope (exclusive):** `packages/app/src/renderer/views/treemap.ts`,
`views/treemap-overlay.ts`, `packages/app/src/renderer/lib/rects.ts`,
`lib/pointer.ts`, `packages/app/test/renderer-treemap.test.ts`.
Three other agents concurrently own: chrome markup + `index.html` (R2), all
`styles/*.css` + the styles test (R3), `views/inspector.ts` + `lib/speech.ts`
(R4). **Never touch their files, the frozen five, `index.html`, styles, main
process, or shared/ipc.ts.** Your view is NOT registered this phase — main.ts
wiring is proposed in your report and applied by the orchestrator at
integration. No npm install. Commits pathspec-limited naming your five files,
forward only, never `--amend`.

## Read first
`docs/briefs/treemap-context.md` (normative — naming contracts, rulings 2/3/4,
geometry/motion table), AGENTS.md in full (especially Gotcha 7 and the
zero-allocation discipline), `views/contracts.ts` AS LANDED on this branch
(HoverFrame now carries `cellIndex`; new AppActions exist), `store.ts` AS
LANDED (`treemap: TreemapWire | null`, `selectedIds`, `filter`, prefs),
`shared/ipc.ts` (`TreemapWire`/`CellWire` — you consume the WIRE shape; you
never import this file — declare local structural twins exactly as
`views/chart.ts` does with `MorphArc`), the whole of `views/chart.ts` +
`views/chart-overlay.ts` + `lib/canvas.ts` (the architecture you are
replacing: two-canvas split, token reading, DPR/resize watching, morph
lifecycle, fill cache, `hitTester()` seam, mount-allocated buffers — port the
discipline, not the geometry), `main.ts` :280-330 and :450-530 (how deps are
injected and hover is broadcast), the engine barrel's treemap section
(`hitTestTreemap`, `matchCells`, `interpolateCells`, `cubicBezier`,
`labelMode`, `headerHeight`, `nearestCell` — you receive ALL engine functions
via injected deps like chart.ts's `ChartDeps`; views import the engine's pure
entry only for TYPES if unavoidable, and prefer structural twins), R3's brief
`treemap3-styles.md` §"The `--tm-*` namespace" (the token names you read).

## The design (settled)
### views/treemap.ts — `createTreemapView(deps): View & { hitTester(): HitTester }`
- **Two canvases in the `#chart` well**, same split and same reasons as
  chart.ts: base = tiles + labels, repainted on treemap-change / resize / DPR /
  selection-change / filter-change / colour-mode-change (all rare); overlay =
  hover outlines + marquee, repainted only on frames where the hovered cell or
  marquee changed. Base canvas `role="img"`, label "Treemap of <root name>,
  <total>. Use the list beside it to explore." relabelled on treemap change;
  overlay + any hub-equivalent `aria-hidden`.
- **Fills** (cache one string per cell, rebuilt on treemap/mode/token change):
  `kind === 'hidden'` → hatch pattern + dashed edge; `kind === 'smaller'` →
  `--tm-smaller`; else Size mode → `--tm-branch-<branch>-d<min(depth,4)>`;
  Kind mode → the class's token at alpha `kindShare/100` over the canvas
  surface (composite the alpha into the cached fill string). Unrecognised
  kind → plain branch fill (the sunburst's forward-compat rule). Selection
  dim: cells NOT in `selectedIds` drop to 45% alpha when a selection exists.
  Filter dim: non-matching cells (case-insensitive name contains) drop to 20%.
  Both are base repaints on state change. Precedence: filter dim < selection
  dim < synthetic fills (hidden/smaller always recognisable).
- **Labels** on settled base paints only: `labelMode(w,h)` via deps; name line
  + size line inside the header strip the LAYOUT reserved (`headerHeight` via
  deps — never respell the constants); contrast per fill via `lib/rects.ts`;
  numeric text in the mono face, name in the UI face (read font tokens once
  per paint pass, not per cell).
- **Zoom tween**: port the morph lifecycle whole — `shouldZoomTween(from, to,
  conditions)` exported and unit-tested (cuts when: no deps, either side null,
  `from.scanId !== to.scanId`, no cells, zero-area viewport, reduced motion);
  `startZoom` (matchCells via deps, stamp start time, jump the aria-label
  immediately, clear overlay), `stepZoom` (interpolateCells + bezier easing,
  base repaint per frame, labels suppressed), `landZoom` (one assignment +
  settled repaint with labels). Duration from `--dur-zoom`, fallback 320.
  A second re-root mid-flight lands the first instantly. `hitTester()` returns
  null for the whole flight and otherwise delegates to deps.hitTest against
  the CURRENT settled layout.
- **Scan-time**: when `state.treemap === null` but `state.progress?.tops`
  exists, paint the provisional picture — this phase, just leave a clearly
  named seam (`paintProvisional(tops, bytesExpected)` stub that paints the
  full-well hatch); the provisional layout arrives in a later phase.
- **Resize/DPR**: port chart.ts's ResizeObserver + matchMedia(resolution)
  rebuild + increased-contrast listener. On well resize: repaint current cells
  affinely scaled (stretch factor only — no re-squarify in the page), and call
  `deps.onViewportChange(w, h)` so main re-requests layout (orchestrator wires
  the debounce in main.ts).
- **nodeId → cellIndex map**: rebuild per treemap (plain object or Map —
  build-time allocation is fine, hover-path allocation is not). Expose
  `cellForNode(nodeId): number` on the view for main.ts and honour
  `highlightId(state)`: when the pointer is outside and `focusId` is set,
  the overlay outlines the focused cell (the keyboard cursor becomes visible
  on the chart for the first time — cream/hover edge, ancestors included).

### views/treemap-overlay.ts
Hover outline: 2px inset stroke (`--tm-hover-edge`) on the hovered cell and
every ancestor (walk `parentCell` into a Uint32Array allocated at mount,
bounded against cycles/self-reference/out-of-range exactly as
chart-overlay.ts:73-96 — the cells arrive over IPC as JSON). Selection
outlines: `--tm-select-edge` 2px inset on each selected cell (only repainted
on selection change — they live on the BASE? No: keep all outlines on the
overlay, repainted when hover OR selection changes; document why in the
header). Marquee: 1px `--tm-select-edge` stroke + 8% fill rect, drawn from
the pointer-machine state passed in by the view, never from the store.

### lib/rects.ts (pure)
`roundedRectPath(path, x, y, w, h, r)` (skip arcs when r === 0);
`radiusForDepth(depth, h)` (5px d1–2, 4px deeper, 0 below 12px tall);
`contrastText(fillHex): 'light' | 'dark'` (relative luminance; light = white
at 60%+, dark = `#1B1330` — the threshold constant exported and tested);
`hatchTilePx`/`createHatchPattern` ported from lib/canvas.ts (same √2 and DPR
reasoning — copy the comment).

### lib/pointer.ts (pure state machine, no DOM)
States: idle → pressed(x, y, cellIndex, cmdKey) → dragging(marquee) →
committed. Transitions as data: `press(x,y,cell,cmd)`, `move(x,y)` (≥4px slop
promotes pressed→dragging UNLESS cmd-press — ⌘click never marquees),
`release(x,y)` → outcome `{type: 'zoom', cell} | {type: 'toggle', cell} |
{type: 'marquee', x0,y0,x1,y1} | {type: 'none'}`, `cancel()` (Esc). Slop
constant exported. Table-test every path.

## Tests (pure functions only, no DOM)
Fill resolution per mode incl. synthetic precedence and dim stacking; label
placement math against injected labelMode/headerHeight; contrastText
threshold cases; roundedRect/radius rules; hatch DPR; `shouldZoomTween` cut
table; pointer machine transition table (slop boundary, cmd branch, cancel);
ancestor-walk bounding (cycle/self/OOB). Mirror renderer-chart.test.ts's
style: exported pure functions, hand-built wire-cell tables.

## Done means
Gate green (all four legs; your view is unregistered so the app still runs the
sunburst). Report: the full `TreemapDeps` shape you settled on, the proposed
main.ts wiring diff (view creation with deps, hover-frame fill from cells,
`onViewportChange` debounce, hitTester seam swap — do NOT apply it), any
`contracts.ts` deltas you need (HoverFrame fields), what is verified vs
inferred.
