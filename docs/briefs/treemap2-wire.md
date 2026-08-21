# Brief: Treemap P2-A1 — the wire, the main adapter, the kind cache

Runs AFTER P1b (the engine barrel exports the treemap surface).

**Agent scope (exclusive):** `packages/app/src/shared/ipc.ts` (**additive
only** — delete nothing, move nothing), `packages/app/src/main/scan-service.ts`,
`packages/app/src/main/handlers.ts`, `packages/app/src/main/prefs.ts`,
`packages/app/src/preload/index.ts`, `packages/app/test/app-ipc-contract.test.ts`,
`packages/app/test/app-scan-service.test.ts`. **No renderer files, none of the
frozen five** (`store.ts`, `main.ts`, `views/contracts.ts`, `views/dom.ts`,
`element-ids.ts`) — you PROPOSE their diffs in your report. No npm install.
Commits pathspec-limited naming files, forward only, never `--amend`.

## Read first
`docs/briefs/treemap-context.md` (the CellWire/TreemapWire/TreemapParams
contract — normative), AGENTS.md in full, `shared/ipc.ts` (the whole file —
its comment discipline, the REQ table, LayoutParams/ArcWire you are twinning,
Prefs, ScanProgress, the paths rule: no absolute path crosses to the
renderer), `main/handlers.ts` (the `[REQ.layout]` pattern at :157-181 — knobs
clamped through the prefs normaliser, and why), `main/prefs.ts` (`normalise`
owns all bounds, in one place), `main/scan-service.ts` (`layout()` :471-540,
`#toWire` :1041-1065, `HeldScan`, `MAX_WIRE_ARCS` :223 and its refusal, how
scanner `top`/`progress` events flow to the renderer), `preload/index.ts`,
both test files you own, and the landed engine barrel surface
(`layoutTreemap`, `computeKindIndex`, `KIND_ORDER`, `labelMode`).

## The design (settled)
- **ipc.ts, additive**: `CellWire`, `TreemapWire`, `TreemapParams` exactly as
  the context doc declares (same nodeId capability rule as ArcWire — -1 for
  synthetic cells, commented with the same reasoning); `REQ.treemap =
  'tree:treemap'` + RequestMap entry; `Prefs` gains OPTIONAL `depth?`,
  `minTilePx?`, `colourMode?: 'size' | 'kind'` ('age' deliberately absent from
  the union — comment why: adding it is a future format-revision decision);
  `ScanProgress` gains OPTIONAL `tops?: ReadonlyArray<{name: string; bytes:
  number}>` (names cross freely; paths never — same rule, restate it at the
  field).
- **prefs.ts**: `normalise` gains the new bounds — depth default 3 clamp 2–6,
  minTilePx default 3 clamp 2–8, colourMode default 'size' (unknown strings →
  'size'). Old `rings`/`minSweepDeg` behaviour unchanged (they die at the cut
  phase, not now). Unknown keys keep being dropped on write — that IS the
  migration story (a recorded ruling).
- **handlers.ts**: `[REQ.treemap]` following the `[REQ.layout]` pattern:
  scanId/rootId validated the same way; depth/minTilePx/expandSmaller clamped
  through the prefs normaliser exactly as the three sunburst knobs are (same
  one-place-owns-the-bounds argument — keep the warning comment's spirit);
  width/height are viewport numbers — clamp to [64, 16384] locally with a
  comment (they are not prefs; they are what the well measured).
- **scan-service.ts**: `treemap(scanId, rootId, depth, minTilePx, width,
  height, expandSmaller)` beside `layout()`: resolve the held scan the same
  way, call `layoutTreemap`, map through a new `#cellToWire` (twin of
  `#toWire`: nodeId narrowing for synthetic cells, `name` for node cells the
  same way arc names are resolved, `labelForKind`-style naming for
  smaller/hidden). Per-cell `kindClass`/`kindShare` from a **lazily computed,
  HeldScan-cached** `computeKindIndex(view)` (compute on first treemap
  request, keep the Uint8Arrays on the held scan, drop with it; synthetic
  cells get `'other'`/0). Guard: `MAX_WIRE_CELLS = 20_000` with the same
  refusal sentence style as MAX_WIRE_ARCS (do not rename or touch the old
  constant). `TreemapWire.hiddenBytes` from the manifest, `rootName` by the
  same empty-root-name substitution `layout()` uses.
- **tops forwarding**: wherever scan-service consumes the scanner's `top`
  protocol event today, carry the latest tops array into the `ScanProgress`
  it emits (throttling unchanged — tops piggyback on the existing progress
  cadence, no new event).
- **preload/index.ts**: expose `treemap(params: TreemapParams)` exactly as
  `layout` is exposed.
- **Tests**: `app-ipc-contract.test.ts` — the handler↔channel bijection now
  includes `tree:treemap`; payload readers refuse rather than coerce
  (scanId/rootId), clamp knobs (depth/minTilePx/width/height); no absolute
  path crosses (cells carry names only). `app-scan-service.test.ts` — treemap
  handler happy path on the mock scan (cell count, depthOffsets integrity,
  conservation of sizeBytes vs root, hiddenBytes present), kind fields
  populated and cached (second call does not recompute — assert via timing or
  a counter seam, your choice), the 20k refusal, unknown-scan refusal.

## Proposals to return (do NOT edit these files)
Exact unified diffs for: `store.ts` — prefs defaults gaining the three new
fields; new state `treemap: TreemapWire | null` (the additive twin of
`layout`, replaced wholesale, resets both cursors exactly as `setLayout` does,
with a `setTreemap` method — `layout` stays until the cut phase); new state
`selectedIds: ReadonlyArray<number>` (empty default) + `filter: string` (''
default) + methods `setSelection`, `clearSelection`, `setFilter`, with
selection cleared inside `applyScanReady` (arena renumbers — same reason the
morph cuts) and a comment saying so. `views/contracts.ts` —
`HoverFrame.arcIndex` → `cellIndex` (mechanical rename), `AppActions` gains
`setColourMode(mode)`, `setFilter(text)`, `setDepth(depth)`, `select(nodeIds)`,
`toggleSelect(nodeId)`, `clearSelection()`. `element-ids.ts` — `toolbar`,
`statusBar`, `filterField`, `colourMode`, `depthControl`. Keep each diff
minimal and self-explaining; the orchestrator applies them verbatim.

## Done means
Gate green (all four legs). Old sunburst path untouched and still green.
Report: what landed, the proposals above, verified-vs-inferred, measured
kind-index cost on the mock scan `[verified: run]`.
