# Treemap redesign — shared context (read before any treemap-* brief)

**Branch `redesign/treemap`. The sunburst is being replaced by a zoomable
treemap**, per a design spec produced outside this repo ("DriveShark UI
alternative directions", direction 1a). The spec was written with no knowledge
of the architecture; this document is its authoritative interpretation, plus
the recorded rulings. Where this document and the spec disagree, this document
wins — each divergence below says why.

Strategy: **additive, then cut.** New engine modules, wire types and views land
beside the sunburst, which keeps running until the final phase deletes it.
Every commit keeps the four-leg gate green. The scanner and the `.dsks` format
are untouched on this branch — if `swift test` ever changes outcome, scope was
violated.

## Decisions (user-confirmed, do not relitigate)

1. Replace the sunburst outright; no dual-view toggle.
2. **Age colour mode deferred** (frozen format has no mtime/lastUsed). Ship
   Size + Kind. The inspector's "modified N days ago" line is deferred with it.
3. Full spec otherwise: click-to-zoom, marquee multi-select, ⌘F filter,
   Quick Look, depth control, provisional scan map.
4. The spec's visual language is adopted wholesale (new surfaces, 5-hue branch
   palette, type ramp). docs/design.md gets a treemap-era revision.
5. **Scanning state is a provisional, non-interactive map.** The frozen scanner
   contract sends counters and per-top-level-dir subtotals only ("a counter,
   never a tree"; no current path). During a scan: depth-1 treemap from `top`
   subtotals + hatched "resolving" remainder + counters/progress in the status
   bar. Full interactivity at `scan:ready`. Deliberate divergence from spec
   state A, including the loss of its "reading <path>" toolbar line.

## The product surface (spec digest)

Every pixel of the canvas is a file or folder; area is size, nesting is
hierarchy, clicking a tile makes it the new root.

- **Hover**: outlines the tile and every ancestor at 2px inset, within 90ms.
  No tooltip — the 320px right-panel inspector is the tooltip. No fill change,
  no scale, no shadow.
- **Zoom** (click): the clicked tile's rect tweens to fill the canvas, 320ms
  `cubic-bezier(.22,.61,.36,1)`. Click ↑ / ⌘↑ / breadcrumb to zoom out.
- **Fold**: sub-threshold siblings merge into one grey "N smaller · X GB" tile
  per parent; clicking it zooms to its parent (where the px floor frees them).
- **Hidden space**: a real hatched tile sized to the shortfall, never dropped;
  status bar states the reconciliation; FDA "Grant access" CTA when relevant.
- **Selection**: ⌘click or marquee; selected tiles outlined in selection teal
  with a ✓ chip; unselected drop to 45% opacity; ⌫/⌥⌫ add/remove bin;
  Esc clears. Bin = the existing collector; the bin is the only path to
  deletion.
- **Confirm**: modal over blurred map; per-item risk annotations
  (`regenerates` amber / `not recoverable elsewhere` rose) from the same rule
  set that classifies tiles; Trash, never unlink; never pre-tick.
- **Colour modes** (toolbar + keys 1/2): Size — hue per top-level branch,
  round-robin over 5 hues, inherited downward, lightness stepping per depth;
  Kind — media/archive/code/cache/document; a folder takes its dominant
  class's colour at opacity = that class's byte share.
- **Labels**: name at ≥88×32px, size line at ≥88×48px, else the tile is silent.
- **Chrome**: toolbar 44px (colour modes, `depth 3 ▾`, ⌘F), status bar 40px
  (breadcrumb / progress / honest-accounting line / bin chips + Delete button),
  inspector 320px fixed.

### Geometry & motion table (AS SPEC'D — see the supersession note)

> ⚠️ **THIS TABLE AND THE TOKEN LIST BELOW ARE THE SOURCE SPEC, NOT THE SHIPPED
> VALUES, AND THEY HAVE BEEN OVERTAKEN THREE TIMES.** They were normative when
> the branch opened and are kept because a decision reads differently once you
> know what it changed *from*. Every geometry and colour number below is stale.
> **Build against `packages/engine/src/layout/treemap.ts` and
> `styles/tokens.css`, which are the contract; a value here that disagrees with
> them is history, not a requirement.** What overtook them:
>
> - **the calm pass** — the read-through, the MEANING floor, depth as a cap;
> - **the design review** — ramps 5×4 → 5×2 (nesting became a 1px inset stroke,
>   not a lightness), gaps 4/3 → 2/2, radii 5/4 → 4/3, padding 14/12/8 →
>   12/10/8, five label modes, the fold tinted into its branch;
> - **the mock-gap pass** — the fold composite inverted to
>   `parentFill over --tm-canvas`, `SLIVER_MIN_PX = 40`,
>   `LABEL_MIN_WIDTH_ROT` 16 → 40, `HOIST_MAX_LINKS` 8 → 3, depth default 3.
>
> The label threshold line is the one most likely to mislead: `name ≥88×32` is
> now five modes, and `LABEL_MIN_WIDTH_NAME` is **88**, not the 40 an earlier
> reading of this table produced — that mistake shipped `Gro...ers` stubs and
> cost a QA round.

| | |
|---|---|
| tile gap | 4px between siblings, 3px below depth 3 |
| tile radius | 5px depth 1–2, 4px depth 3+, 0 below 12px tall |
| tile padding | 14px d1, 12px d2, 8px deeper; label top-left, size beneath |
| label threshold | name ≥88×32, size ≥88×48 |
| min tile | `minTilePx` = 3 (short edge); smaller folds into "smaller objects" |
| zoom | 320ms cubic-bezier(.22,.61,.36,1), rect-interpolated |
| hover | outline in 90ms |
| scan tick | provisional layout diff eased 200ms |
| reduced motion | all become instant cuts; breadcrumb carries the state change |

### Tokens (normative values; names are the `--tm-*` contract)

- Surfaces: app bg `#1A1714`, canvas `#1D1A16`, raised `#201D18`, row hover
  `#262219`; borders `#353128` hairline / `#322E25` internal. Text `#F3EFE7` /
  `#E8E2D6` / `#C9C2B4` / `#9C958A`.
  *(Amended 2026-08-23 by the suite-style pass — the cool neutrals went warm;
  derivations in `docs/briefs/suite-style-context.md` §Derivations. The
  original cool values this section carried: app bg `#08090B`, canvas
  `#0E0F13`, raised `#141519`, row hover `#191B21`, borders `#23252C` /
  `#1C1E24`, text `#E7E8EC` / `#A0A3AD` / `#8B8E99` / `#6F727C`.)*
- Branch palette, 5 hues × 4 depth steps (depths 1–4; deeper keeps step 4):
  Violet `4C3A9E 5B45B5 7A5FD8 8B6FF0` · Teal `265F5A 2F7F78 3D9D94 4FD1C5` ·
  Amber `8F6428 B8843A C99447 E0B355` · Rose `6B3A4E 8A4A63 A85C78 E0708F` ·
  Lime `55692F 6F8A3F 8CB253 A8D16A`.
- Roles: Accent `#8B6FF0` (text on it `#0B0A14`) · Selection `#4FD1C5` (text
  `#04241F`) · Destructive `#E0708F` · Unreadable/pending hatch = 45°
  `#262219`/`#201D18` + 1px dashed `#5A534A`.
  *(Hatch amended 2026-08-23, suite-style pass — the hatch stripes remain
  `--surface-2`/`--surface-1` by construction and moved with them; the edge
  is the warm mirror +3 L*. Previously `#191B21`/`#141519` + `#4A4D57`.
  Accent, selection, destructive and both inks are unchanged.)*
- Type: UI face = Geist; numeric face = Space Mono for every size, count,
  path, %, timestamp; display face = Fredoka for the big moments. All three
  vendored same-origin woff2 with full system tails (`-apple-system` /
  `ui-monospace`), `font-display: swap`. Sizes always "12.4 GB" — one
  decimal, space before unit, never bytes (the existing `formatBytes`
  already does this).
  *(Amended 2026-08-23, suite-style pass, decision D1 — the treemap
  revision's two system faces become the fallback tails rather than the
  faces; `fonts.css` carries the recorded answer to the tombstone.
  Previously: UI = system `-apple-system`/SF Pro, numeric = `ui-monospace`/
  SF Mono.)*
- Contrast rule: tile label white at ≥60% alpha over depth 1–3 fills, `#1B1330`
  over depth-4 fills — computed per fill, never hard-coded.

## Rulings (orchestrator, recorded here once)

1. **Arrows**: the inspector tree keeps its arrows (its handler runs first and
   preventDefaults). Bare arrows reaching the document handler on the result
   screen become spatial `focusId` moves via the engine's `nearestCell`.
   `KeyContext` gains optional `treeHasFocus?`.
2. **Inspector pin**: pinned to hover; `focusId` is the deliberate lock
   (renders `hoverId ?? focusId`). Click cannot lock — click zooms.
3. **Selection**: `selectedIds` lives in the store; survives re-root, cleared
   on rescan (`applyScanReady` — arena indices renumber). The live marquee rect
   never enters the store: it is frame-path state in `lib/pointer.ts`, drawn by
   the overlay; only the committed selection dispatches.
4. **⌘F filter**: `filter: string` in the store; non-matches dim to 20% fill
   alpha; **never relayouts** (branch hue is not positional, so the old
   "filtered chart is a different object" objection dissolves). Esc chain:
   menu → sheet → settings → preview → clear-filter → clear-selection → up →
   picker.
5. **Depth**: `prefs.depth` (default 3, range 2–6) = levels drawn below the
   current zoom root; toolbar control; a layout param (change → re-request).
   ⚠️ AMENDED TWICE, recorded not erased. (a) Fidelity wave 2026-08-17: the
   default moved to 4 (`main/prefs.ts` owns it — a real volume's Users→home
   chain ate two of three levels). (b) Calm pass 2026-08-17: **depth is now a
   CAP, not the drawn depth** — the engine recurses only while a tile's inner
   area can hold two meaningful children (`MIN_CHILD_SLOTS ×
   meaningFloorFor`), so drawn depth varies per branch by design and the
   control's copy is "up to N". The spec's open question ("user control or
   automatic from tile area?") is thereby answered: both — automatic, capped.
   (c) Design review pass 2026-08-17: the copy is now **"Detail: N levels"**
   with a VISIBLE label — "up to N" read as a truncated sentence (finding 10).
   The cap semantics are unchanged, and are now visible in the CLI too: at the
   shipped floor, `--depth 4`, `5` and `6` emit the same rows because the area
   gate stops the map before the cap does.
6. **Scan state**: decision 5 above.
7. **Prefs**: no migration — the loader defaults new fields and drops unknown
   old keys on next write. `minTilePx` rides the wire (CLI parity) but gets no
   Settings control: it is the honesty floor, design-owned, one number.
   ⚠️ REAFFIRMED at the calm pass, with one recorded consequence: the meaning
   floor dominates `areaFloorFor` across the wire's whole 2–8 clamp, so
   `minTilePx` is currently INERT inside the app (an ipc-contract test pins
   the inertness as a tripwire). It stays live for the CLI's larger values and
   under `expandSmaller`. ⚠️ The design review pass widened that margin rather
   than narrowing it: the floor is now **8100 at every depth** (the depth-1
   halving retired), against `areaFloorFor`'s ceiling of 1024 at the clamp's
   top — so `minTilePx` is further from waking, not closer.
8. **Palette vs the firewall**: Accent and Selection land exactly as spec'd.
   The two colliding chart FILLS — Violet depth-4 (`#8B6FF0` = Accent) and
   Teal depth-4 (`#4FD1C5` = Selection) — are nudged to ΔE-distinct
   neighbours (styles agent picks values, measures, logs in token comments).
   The firewall keeps its one-sentence form: **no tile fill is ever the accent
   or the selection colour; hover and selection land on tiles as edges, never
   fills.** Bridge tokens: `--tm-hover-edge`, `--tm-select-edge`.
   ⚠️ CLARIFIED and RE-EVIDENCED at the design review pass. The sentence binds
   **tile fills** — a chrome control is outside it, which is what makes the
   reversal below legal. And the ramps collapsing 5×4 → 5×2 deleted the two
   nudged d4 steps: their ΔE records moved onto `--tm-kind-archive` /
   `--tm-kind-media`, which still carry those exact values and are still
   fills, so the evidence survives its original home. The cut moved the
   surviving fills FURTHER from the role colours (nearest is now ΔE 9.59 to
   the accent, up from 7.29; the ΔE 0.00 collision with `--destructive` is
   gone entirely).
10. **The mode switch, reversed twice — recorded, not erased.** The spec drew
   a segmented control; the fidelity wave shipped quiet underline tabs (D1,
   user decision, arguing that a filled violet pill five pixels from a map
   made of coloured rectangles competes with the data); the design review
   pass **restored the segmented accent-filled control** (finding 10, user
   decision 2026-08-17), left-aligned after the volume name. Both arguments
   stay in the code and in design.md; the live one is the segment.
11. **"Closed by geometry" is RETIRED** (design review, finding 4). Clicking a
   fold used to re-root to its parent, on the argument that the px floor frees
   the folded children at the larger scale. It now locks the inspector on the
   parent instead (`actions.focus`). The honest cost, recorded: the rail lists
   the parent's DRAWN children plus the fold's own row — it does not enumerate
   what is inside the fold, so the deferred rail-children item is now
   load-bearing on the fold's usefulness.
9. **AX surface**: unchanged architecture — the inspector tree is the
   accessibility surface; the canvas is decorative (`role="img"`, one
   sentence). No per-tile AX elements (same Chromium/canvas constraint as the
   recorded sunburst divergence). Row sentences gain percent-of-parent.
12. **A canvas affordance is not a disclosure** (the mock-gap pass,
   2026-08-17, user decision after a reversal). The design mock has no Full
   Disk Access band: it puts the story inside the hidden-space tile as
   `{n} folders unreadable` / `Grant access`. Both were built. The band was
   then suppressed at the scan root, and that suppression was **reversed** on
   two findings that arrived in the wrong order:
   - `hiddenBytesFor` (`layout/treemap.ts`) returns `0n` unless
     `rootId === view.rootIndex`, so **the tile is scan-root-only** and
     vanishes on any zoom. The first plan's premise — "the tile is always
     there, so the disclosure survives" — was simply false, and three
     documents plus `lib/fda-copy.ts` asserted it.
   - Even at the root the two are not interchangeable: the tile is `fillText`
     on a canvas that ruling 9 gives one `role="img"` sentence and no per-tile
     elements; the band is real DOM with a tab stop. Suppressing traded the
     only focusable, persistent disclosure for pixels.

   **The rule, stated once**: the band is unconditional — every root, whenever
   there is a shortfall the user has not dismissed this session. The tile keeps
   its copy; the redundancy at the scan root IS the design, one surface for
   eyes and one for assistive technology. What made this cheap is that the
   band was quietened first (a 37px one-line strip computing identically to the
   status bar, from 81.4px of card with a violet primary button), so the
   decision that looked like fidelity-versus-access at 120px was worth about
   37px by the time it was taken.

## The mock-gap pass — 2026-08-17

The eleven design-review findings all landed, and the build still did not look
like the mock. **Four mechanisms, three of them cases where the letter of a
finding landed and the effect did not.** Recorded because "we implemented it"
and "it works" turned out to be different claims four times in one pass.

1. **The fold's composite ran the wrong way.** Finding 4 asked for "the parent's
   hue at 55%"; the build composited a NEUTRAL at 55% **over** the parent
   instead of the parent **over the canvas**. `--tm-smaller` is L\* 48.51 and
   the ten branch fills run L\* 37.51–68.91, so the grey sat *inside* the
   family: folds advanced out of three branches and receded into seven. **The
   defect's sign depended on which branch it landed in**, which is why it read
   as incoherent rather than merely wrong. Now `compositeOver(parentFill,
   --tm-fold-alpha, --tm-canvas)` — the canvas is below every fill, so the mix
   recedes by construction. Darkest fold measures 7.88× the canvas.
2. **The meaning floor gates AREA; legibility is a function of the SHORT EDGE.**
   `MEANING_FLOOR = 8100` passes a 22×358 tile, `labelMode` returns `'rot-name'`
   and 11px of vertical text goes into a 22px strip. **The repo's own tripwire
   had already recorded the regression** — "it moved the WRONG way when the
   floor went up… worst aspect 15.8:1 against 4.9:1" — and bounded it with
   `expect(shortest).toBeLessThan(40)`, an assertion pinning the defect's
   existence, because it was written as a blow-up guard and read as a quality
   gate. `SLIVER_MIN_PX = 40` now guarantees the short edge by prefix truncation
   and re-squarify; worst aspect 15.8:1 → **4.5:1**, thinnest tile 22.21 →
   **53.57 px**, layout perf flat.
3. **Tiles talked without saying anything** — the third line truncated
   (`372 items, none ov…`) rather than dropping, and an 8-link hoist cap drew
   `Containers › co…ta › vms › 0 ›`, middle-elided *inside* a name, which is
   finding 7's original complaint through a new door.
4. **The chrome's loudest element was a permission notice**, and finding 8(d)
   was reported closed while `.inspector__tree { flex: 1 1 auto }` still pushed
   the action row ~650px below its list. **`margin-top: auto` was one of two
   mechanisms and removing one was pixel-identical.**

### What this pass says about the gates

Five tests were **green while checking nothing**, and that is the transferable
lesson rather than any one constant:

- the styles firewall sweep composited folds in the direction nothing paints;
- a `.status-banner` ordering assertion could never fire, because the docked
  notice is a **child** of that container and the resets landed on the wrapper
  (which is also the real reason a card rendered inside a docked band);
- the sliver tripwire asserted the defect;
- nothing pinned **what the FDA band actually prints**, so a revert to the long
  sentence would have passed the suite *and* the fourteen-step human script;
- `DEFAULT_DEPTH` and `--tm-select-chip-r` were both drifting fallbacks, and
  both fallback font stacks were plausible-but-not-the-product's, so a
  no-stylesheet render measured labels in a face the app never uses.

**Gotcha 12's lesson had only ever been applied to the map it was learned on.**
The fallback enumeration in `views/treemap.ts` is now tested against
`tokens.css` as text, aliases resolved, for every entry.

## Architecture contracts (compile against these, not each other's files)

### Engine (`packages/engine/src/layout/`, pure, no Node built-ins)

```ts
// treemap.ts
export interface TreemapOptions {
  readonly width: number; readonly height: number;  // CSS px viewport
  readonly maxDepth: number;                        // levels below root
  readonly minTilePx: number;                       // the ONE honesty floor
  readonly expandSmaller?: boolean;                 // threshold-drop, app passes false
}
export interface Cell {
  readonly nodeId: number;        // arena index; for 'smaller'|'hidden' the PARENT's id
  readonly parentCell: number;    // index into cells, -1 for root
  readonly depth: number;         // 0 = root cell (full viewport)
  readonly x: number; readonly y: number; readonly w: number; readonly h: number;
  readonly size: bigint;          // bigint so conservation is exact
  readonly kind: 'node' | 'smaller' | 'hidden';
  readonly foldedCount: number; readonly foldedBytes: bigint;
  readonly branch: number;        // palette index 0..4, -1 for root/synthetic
}
export interface TreemapLayout {
  readonly cells: readonly Cell[];       // depth-major; children of a parent contiguous
  readonly depthOffsets: Uint32Array;    // length maxDepth + 2
}
export function layoutTreemap(view: SnapshotView, rootId: number, opts: TreemapOptions): TreemapLayout;
export function labelMode(w: number, h: number): 'none' | 'name' | 'name-size';

// rect-hittest.ts
export function hitTestTreemap(layout: TreemapLayout, x: number, y: number): number | null; // deepest cell
export function cellsInRect(layout: TreemapLayout, x0: number, y0: number, x1: number, y1: number, out: Uint32Array): number;
export type NavDirection = 'up' | 'down' | 'left' | 'right';
export function nearestCell(layout: TreemapLayout, fromCell: number, dir: NavDirection): number | null;

// rect-transition.ts
export interface CellPairing { both: {from: Cell; to: Cell}[]; exiting: Cell[]; entering: Cell[] }
export interface InterpolatedCell { nodeId: number; kind: Cell['kind']; x: number; y: number; w: number; h: number; branch: number; depth: number; alpha: number }
export function matchCells(from: readonly Cell[], to: readonly Cell[]): CellPairing;   // key `${kind}:${nodeId}`
export function interpolateCells(pairing: CellPairing, t: number): InterpolatedCell[]; // exact at t=0 and t=1
export function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number): (t: number) => number;
export const DEFAULT_ZOOM_MS = 320;

// kind.ts
export type KindClass = 'media' | 'archive' | 'code' | 'cache' | 'document' | 'other';
export function classifyName(name: string, isDir: boolean): KindClass | null;  // null = not special
export interface KindIndex { readonly kindOf: Uint8Array; readonly sharePct: Uint8Array }
export function computeKindIndex(view: SnapshotView): KindIndex;   // one pass, O(depth) working memory
export const KIND_ORDER: readonly KindClass[];                     // Uint8 <-> class mapping
export function regenerates(name: string, isDir: boolean): boolean; // the confirm modal's rule, same table

// provisional.ts (later phase)
export function layoutProvisional(tops: readonly {name: string; bytes: number}[], bytesExpected: number, width: number, height: number): TreemapLayout;
```

Settled semantics the code must carry over from the sunburst (see
`layout/sunburst.ts` for the reference implementation and its comments):
- **Conservation**: Σ(kept children) + fold = parent.size, exact in bigint, at
  every parent. The fold is one subtraction, O(1) however many children folded,
  and absorbs residuals (denied subtrees, dir metadata, hardlink dedup). It is
  emitted whenever non-zero, even at degenerate size.
- **Prefix fold**: children are size-descending by frozen format; the first
  child under the floor ends the scan.
- **Hidden tile**: volume root only (`manifest.volume.scanKind`, absent means
  volume), size read from `manifest.totals.hiddenBytes` (never derived), the
  basis for children's shares is `parent.size + hiddenBytes` at the root.
- **Root cell**: cells[0], full viewport rect, parentCell -1, branch -1; the
  renderer paints from depth 1 (the canvas surface is the background).
- **Layout reserves label headers**: a parent whose tile satisfies
  `labelMode(w,h) !== 'none'` reserves a header strip before laying children in
  the remaining inner rect (inset by per-depth padding and sibling gaps per the
  geometry table). Export the header-height constants so renderer and tests
  share them.
- Determinism: identical inputs → byte-identical output. No Date, no random.

### Wire (`packages/app/src/shared/ipc.ts`, additive until the cut)

> ⚠️ This listing is a FLOOR, not a ceiling — fields added after this brief
> was written carry their own doc paragraphs in `ipc.ts` and do not re-open
> it. Post-brief additions so far: `isDir` (fidelity wave), and the calm
> pass's optional trio `CellWire.hoistedNames?`, `TreemapWire.rootChainNames?`,
> `Crumb.hoisted?` (the read-through's display facts; absent on any map that
> does not hoist, so a non-hoisting map serialises byte-identically).

```ts
export interface CellWire {
  nodeId: number;                // -1 for 'smaller'/'hidden' (capability rule)
  parentCell: number; depth: number;
  x: number; y: number; w: number; h: number;
  sizeBytes: number;
  kind: 'node' | 'smaller' | 'hidden';
  foldedCount: number; foldedBytes: number;
  branch: number;
  kindClass: 'media'|'archive'|'code'|'cache'|'document'|'other';
  kindShare: number;             // 0–100
  name: string;                  // a NAME, never a path
}
export interface TreemapWire {
  scanId: string; rootId: number;
  depth: number; width: number; height: number;   // what was laid out, echoed
  cells: CellWire[]; depthOffsets: number[];
  rootName: string; rootSizeBytes: number;
  hiddenBytes: number;           // never folded away
}
export interface TreemapParams {
  scanId: string; rootId: number;
  depth: number; minTilePx: number;
  width: number; height: number;
  expandSmaller: boolean;
}
// channel: treemap: 'tree:treemap' beside tree:layout until the cut
// Prefs gains OPTIONAL depth?, minTilePx?, colourMode?: 'size'|'kind'  ('age' deliberately absent)
// ScanProgress gains OPTIONAL tops?: ReadonlyArray<{name: string; bytes: number}>
```

### Renderer naming contracts

- Token namespace `--tm-*` (branch ramps `--tm-branch-<0..4>-d<1..4>`,
  `--tm-hover-edge`, `--tm-select-edge`, `--tm-smaller`, `--tm-hatch-a/b`,
  `--tm-hatch-edge`, geometry `--tm-gap`, `--tm-gap-deep`, `--tm-pad-1/2/deep`,
  `--tm-radius-1/2/deep`, `--tm-depth`), durations `--dur-zoom`, `--dur-hover`,
  `--dur-scan-tick`.
- View factories: `createTreemapView(deps): View & { pointerCell(): number }`,
  ⚠️ **`hitTester()` is GONE, and the shape of its replacement is the fix.** It
  handed main a bound hit test, which left main converting a client point
  itself — against `#chart`, while the cells live in `.tm-well` 8px inside it.
  Hover therefore resolved 8px down-and-right of the cursor and disagreed with
  the click path at the same pixel, on the product's central promise, for the
  whole branch. The view now owns the pointer listeners and **no coordinate
  crosses the boundary at all** — a cell index does. A point mapper was the
  smaller change and was rejected: it leaves main holding a coordinate in an
  unnamed space, and leaves `pointerleave` on `#chart` so the 8px pad still
  counts as "on the map". Nothing of the old shape may come back;
  `renderer-treemap.test.ts` sweeps every renderer file for a second client
  point conversion and `views/treemap.ts` is the only permitted reader.
  `createToolbarView(...)`, `createStatusBarView(...)`.
- Chrome element ids (added to element-ids.ts by the orchestrator):
  `toolbar`, `statusBar`, `filterField`, `colourMode`, `depthControl`.
- Chrome CSS classes: `.toolbar`, `.toolbar__modes`, `.toolbar__depth`,
  `.toolbar__filter`, `.status-bar`, `.status-bar__crumbs`,
  `.status-bar__summary`, `.status-bar__bin`, `.tm-well` (chart well interior).

## Working rules recap (binding, from AGENTS.md — read it in full)

- Exclusive path scopes; never touch another agent's files or the frozen five
  (`store.ts`, `main.ts`, `views/contracts.ts`, `views/dom.ts`,
  `element-ids.ts`) — propose changes to those in your report.
- Commits pathspec-limited **naming files** (`git commit -m "…" -- <files>`),
  forward only, never `--amend`, gate green first (all four legs). No
  `npm install`. Mark claims `[verified: run|source|launching]` / `[inferred]`.
- Zero emoji in anything user-facing. U+26A0 permitted as a comment callout.
- The hover path allocates nothing; per-frame code takes no object literals,
  no array methods, no string building.
