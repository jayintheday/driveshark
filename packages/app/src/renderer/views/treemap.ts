/**
 * views/treemap.ts — the zoomable treemap.
 *
 * ⚠️ THIS VIEW IS THE CHART. It is registered in `main.ts`'s view list and owns
 * the hit-test seam, and it has been since the integration commit; the header
 * carried "THIS VIEW IS NOT REGISTERED YET" while it was landing beside the
 * sunburst, and that sentence is gone because it stopped being true.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  TWO CANVASES, AND THE SPLIT IS THE PERFORMANCE MODEL RATHER THAN A       │
 * │  TIDINESS PREFERENCE.                                                    │
 * │                                                                          │
 * │    BASE     every tile and every label, painted once. Repainted only when │
 * │             the map, the well's size, the device pixel ratio, the colour  │
 * │             mode, the selection or the filter changes — all of which are  │
 * │             human-frequency events.                                      │
 * │    OVERLAY  the hover outline, the selection outlines and the live        │
 * │             marquee, cleared and repainted only on the frames where one   │
 * │             of them actually changed. It composites OVER the base, so     │
 * │             four thousand tiles and several hundred labels are never      │
 * │             redrawn to move a highlight.                                 │
 * │                                                                          │
 * │  `docs/tasks.md` P0.5 requires 60 fps and a FLAT HEAP across ten          │
 * │  continuous seconds of sweep. This is the sunburst's model, ported whole  │
 * │  — and it matters MORE here, because a base repaint now includes text.    │
 * │  `fillText` is the most expensive call in the loop and there are hundreds │
 * │  of them; running that per frame would not be a slow hover, it would be a │
 * │  hover that does not happen.                                             │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ IT IMPORTS NEITHER THE ENGINE NOR THE IPC CONTRACT. `views/contracts.ts`
 * is emphatic about the second and gives the reason for the first: a view that
 * can reach the engine is a view whose tests need it too. So `hitTestTreemap`,
 * `cellsInRect`, `labelMode`, `headerHeight`, `padForDepth`, `matchCells`,
 * `interpolateCells`, `layoutProvisional`, `orderTops` and the easing all
 * arrive as INJECTED dependencies, and `main.ts` owns the one adapter between
 * the engine's `Cell` and the wire's `CellWire`.
 *
 * ⚠️ AND THE SUITE THAT COVERS IT HAS NO DOM, WHICH IS A CONSTRAINT ON THIS
 * FILE RATHER THAN ON THE TEST. Every decision worth checking — the fill, the
 * dim stacking, the label box, the zoom's cut table, the gesture gate, the
 * provisional map's source selection, its pairing key and its ease clock — is
 * an ordinary exported function over numbers and strings. What is left inside
 * the factory is canvas calls and event listeners. Anything that needed a
 * `document` to be tested would be something that had swallowed a decision into
 * a side effect.
 */

import type { AppState } from '../store.js';
import type { HoverFrame, View, ColourMode } from './contracts.js';
import { IDS } from '../element-ids.js';
import { el } from './dom.js';
import {
  compositeOver,
  createDotPattern,
  createHatchPattern,
  cssNumber,
  hexOfRgb,
  parseHex,
  radiusForDepth,
  roundedRectPath,
  sizeCanvas,
  withAlpha,
  LABEL_INK_DARK,
  LABEL_INK_LIGHT_ALPHA,
  type TreemapHatchSpec,
} from '../lib/rects.js';
import {
  cancel as cancelPointer,
  createPointer,
  isMarqueeing,
  move as movePointer,
  press as pressPointer,
  release as releasePointer,
  NO_CELL,
  type Pointer,
  type PointerPhase,
} from '../lib/pointer.js';
import { prefersReducedMotion } from '../lib/motion.js';
// ⚠️ THE PRODUCT'S ONE FOLD VOICE, IMPORTED RATHER THAN RESPELLED. All three of
// these compose a COUNT above a `formatBytes` size, and two thousands separators
// chosen independently is how the same map ends up printing `1,204` in one place
// and `1204` in another — but the words matter as much as the digits now. A fold
// tile, the rail and the spoken sentence all say what a fold is; three spellings
// is how a reader concludes they are three different things. `lib/scan-copy.ts`
// is where the app already decided, plurals and omission rules included.
// (It re-exports the engine's `formatBytes`, so this import reaches the engine's
// PURE entry transitively — exactly as `lib/speech.ts` below already does. The
// header's "imports neither the engine nor the IPC contract" is about the
// ENGINE'S MAP AND LAYOUT API, which is still injected through `TreemapDeps`.)
import {
  closedLeafSubtitle,
  deniedFoldersLine,
  foldContextTitle,
  foldLargestLine,
  foldTitle,
  foldTitleShort,
  offersGrantAccess,
  GRANT_ACCESS_LINE,
  SEPARATOR,
} from '../lib/scan-copy.js';
// ⚠️ TWO NUMBERS FROM THE ENGINE, DIRECTLY, AND THE HEADER'S RULE SURVIVES BOTH.
// `LABEL_NAME_PX_COMPACT` is the type size the `'name'` strip can hold, and it
// is a CONSEQUENCE of `HEADER_HEIGHT_NAME` — which the engine owns, and which
// the engine's own comment says the renderer must take from it rather than
// spelling a second 13 beside `LABEL_NAME_PX`. Two numbers that have to agree
// and are written down twice are two numbers that will not.
//
// `LABEL_MIN_WIDTH_ROT` is the second, and it arrives by the same ruling for a
// sharper reason: it is the WIDTH AT WHICH THE ENGINE PROMISES A ROTATED NAME,
// and this file is what has to draw one in it. The two disagreed — 11px of
// glyph plus 3px of pad either side needs 17, and the gate was 16, so a 16px
// strip drew an 11px name into 10px and clipped it. A renderer that spelled its
// own floor would have gone on being wrong by one pixel in a way no screenshot
// resolves. See `LABEL_ROT_PAD`.
//
// The header's "imports neither the engine nor the IPC contract" is about the
// ENGINE'S MAP AND LAYOUT API — `labelMode`, `headerHeight`, `padForDepth`,
// `hitTestTreemap` — every one of which is still injected through
// `TreemapDeps`, and every one of which would otherwise make this view's tests
// need a layout. A scalar is the same category as `formatBytes`, which the
// `scan-copy` import above already reaches transitively and by the same ruling.
import { LABEL_MIN_WIDTH_ROT, LABEL_NAME_PX_COMPACT } from '@driveshark/engine';
import { speakBytes } from '../lib/speech.js';
import {
  createTreemapOverlay,
  insetBy,
  type TreemapOverlay,
  type TreemapOverlayPalette,
} from './treemap-overlay.js';

/** The map the store holds, without naming the IPC module it came from. */
type Treemap = NonNullable<AppState['treemap']>;
type Cell = Treemap['cells'][number];
/** The counters a scan pushes. `tops` is what the provisional map is built from. */
type Progress = NonNullable<AppState['progress']>;

// --- the engine seam ---------------------------------------------------------

/**
 * The minimum `hitTestTreemap` and `cellsInRect` read out of a map.
 *
 * ⚠️ NARROWER THAN THE ENGINE'S `TreemapLayout` ON PURPOSE, BECAUSE THE WIRE
 * MAP IS NOT ONE. The engine's cells carry `size: bigint` and its
 * `depthOffsets` is a `Uint32Array`; the wire's carry `sizeBytes: number` and a
 * plain array, so the two are not structurally assignable however similar they
 * look. Between them the two functions read `parentCell`, `depth`, the rect,
 * `kind` and `nodeId` [verified: source, layout/rect-hittest.ts] — which is
 * exactly this. The adapter is one cast, it lives in `main.ts` where the
 * contract says the adapter belongs, and nothing here pretends the two shapes
 * are the same.
 */
export interface HitTestMap {
  readonly cells: readonly {
    readonly parentCell: number;
    readonly depth: number;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly kind: string;
    readonly nodeId: number;
  }[];
  readonly depthOffsets: ArrayLike<number>;
}

/** `@driveshark/engine`'s `hitTestTreemap`, adapted by `main.ts`. */
export type RectHitTest = (map: HitTestMap, x: number, y: number) => number | null;

/**
 * `@driveshark/engine`'s `cellsInRect`, adapted by `main.ts`.
 *
 * Writes cell indices into a caller-owned buffer and returns how many. The
 * buffer is allocated once per map here, because a marquee over a big folder
 * can touch hundreds of tiles and a fresh array per drag-release is a fresh
 * array the collector then has to walk.
 */
export type RectMarqueeTest = (
  map: HitTestMap,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  out: Uint32Array,
) => number;

/**
 * What a tile says at this size. `@driveshark/engine`'s `labelMode`.
 *
 * ⚠️ FIVE MEMBERS, AND THE TWO NEW ONES ARE NOT VARIATIONS ON THE OLD THREE.
 * `'rot-name'` draws DOWN the side of a tall sliver and the engine reserves NO
 * header for it; `'prefix-name-size'` is three lines rather than two, for a tile
 * the layout read THROUGH — so a renderer that mapped either onto `'name-size'`
 * would paint into a strip the layout never set aside. The union is repeated
 * here rather than imported for the reason the header states (a view that named
 * the engine's type would be a view whose tests needed the engine), and it is
 * kept in step by `main.ts` assigning the engine's `labelMode` to `TreemapDeps`
 * — a member added there and not here is a type error at that assignment.
 */
export type LabelMode = 'none' | 'rot-name' | 'name' | 'name-size' | 'prefix-name-size';

/**
 * The mode a tile of THIS KIND may actually use. A veto, never a promotion.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ A SYNTHETIC TILE NEVER TURNS ITS LABEL ON ITS SIDE, AND THE ENGINE    │
 * │  CANNOT KNOW THAT BECAUSE `labelMode` IS PURELY GEOMETRIC.                │
 * │                                                                          │
 * │  `labelMode(w, h)` takes two numbers and no kind, so a tall narrow FOLD   │
 * │  resolves to `'rot-name'` exactly as a tall narrow folder does. The       │
 * │  shipped build drew a real `18 smaller items` rotated up the side of a    │
 * │  dotted-hatch rectangle [verified: launching] — and `'rot-name'` prints   │
 * │  ONE line, so the size went with it. What was left was a sideways         │
 * │  sentence about a tile whose whole content is a number, with the number   │
 * │  dropped.                                                                │
 * │                                                                          │
 * │  A rotated NODE is worth it: its name is the thing the reader came for    │
 * │  and it survives alone. A rotated SYNTHETIC is not, because its name is a │
 * │  sentence this app wrote ABOUT the size — `{n} smaller items`,            │
 * │  `hidden space` — and a sentence about a quantity, printed without the    │
 * │  quantity, sideways, at `LABEL_QUIET_ALPHA`, communicates nothing that    │
 * │  the tile's own hatch or dot lattice was not already saying. The hatch is │
 * │  the label at that size.                                                 │
 * │                                                                          │
 * │  ⚠️ IT IS A KIND VETO ON TOP OF THE WIDTH RULE, NOT A CHANGE TO IT. The    │
 * │  engine's `LABEL_MIN_WIDTH_ROT === SLIVER_MIN_PX` rationale says any tile │
 * │  narrow enough to be silent is narrow enough that ONLY a synthetic can be │
 * │  there — a claim about which tiles reach the threshold, and it still      │
 * │  holds. This asks a different question: having reached it, does this      │
 * │  tile have anything to say sideways. Nothing about the thresholds moves,  │
 * │  and no engine signature changes.                                        │
 * │                                                                          │
 * │  ⚠️ THE DOWNGRADE IS `'none'` AND NOT `'name'`, AND THAT IS ARITHMETIC     │
 * │  RATHER THAN A PREFERENCE. `labelMode` reaches `'rot-name'` only after    │
 * │  `w >= LABEL_MIN_WIDTH_NAME && h >= LABEL_MIN_HEIGHT_NAME` (88 and 20)    │
 * │  has already failed, while `'rot-name'` itself requires `h >= 88`. So a   │
 * │  tile holding `'rot-name'` has `w < 88` — never wide enough for `'name'`, │
 * │  whatever its height. A branch offering `'name'` here would be dead code  │
 * │  dressed as a fallback `[verified: source, engine labelMode]`.            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE VETO IS NARROWER SINCE THE VISUAL-TARGET PASS: A FOLD WITH A     │
 * │  COUNT ROTATES. Pin 16 — "no unlabelled tile above 40px on its short      │
 * │  edge ever renders" — and the tiles the document points at are folds this │
 * │  function was silencing.                                                 │
 * │                                                                          │
 * │  ⚠️ THE ORIGINAL CASE CANNOT HAPPEN ANY MORE, WHICH IS WHAT MADE THE      │
 * │  ARGUMENT RE-EXAMINABLE. This was written against "a real `18 smaller     │
 * │  items` rotated up the side of a 22px dotted-hatch rectangle". The        │
 * │  engine's rotation gate is `LABEL_MIN_WIDTH_ROT === SLIVER_MIN_PX` and    │
 * │  that moved 16 -> 40, so a 22px tile does not reach `'rot-name'` at all   │
 * │  now — it is refused upstream `[verified: source, engine labelMode]`. A   │
 * │  rotating tile is 40 to 87px wide and at least 88px tall.                │
 * │                                                                          │
 * │  WHAT SURVIVES IS THE COPY ARGUMENT, AND IT IS THE LINE THIS DRAWS.       │
 * │  `'rot-name'` prints ONE line and the size row goes with it, so the       │
 * │  question is whether the NAME alone is still a true, complete thing to    │
 * │  say about the rectangle:                                                │
 * │                                                                          │
 * │    `{n} smaller items`      IS a quantity. Sideways and alone it still    │
 * │                             states how many things the tile stands for,   │
 * │                             which is the fact the dot lattice does not    │
 * │                             carry. It rotates.                           │
 * │    `hidden space`           is a CATEGORY — see the next box, which is     │
 * │                             where this line changed.                      │
 * │    `unattributed remainder` is a category too — a fold with                │
 * │                             `foldedCount === 0`, pure residual from a     │
 * │                             denied subtree or hardlink dedup. No count,   │
 * │                             no quantity, vetoed with the hatch.           │
 * │                                                                          │
 * │  MEASURED COST OF THE VETO AS IT STOOD, on the mock's own layout at       │
 * │  Detail 3 `[verified: run 2026-08-18]`: 0 silenced folds at 904 x 689,    │
 * │  ONE at 1176 x 778 — an 85.1 x 95.0px rectangle holding 48.9 GB and       │
 * │  saying nothing — and TWO at 1600 x 1000 (41.0 x 119.4 holding 12.6 GB    │
 * │  and 84.1 x 110.3 holding 24.0 GB). `node.silent` is 0 at every viewport, │
 * │  so folds were the whole of the pin.                                     │
 * │                                                                          │
 * │  ⚠️ AND NOTHING INFLATES. Ruling 18 and two refused builds are on record:  │
 * │  a fold can only grow by taking a drawn tile's bytes, so it either        │
 * │  breaks *area IS the bytes* or mislabels. This changes what a fold may    │
 * │  SAY at the size it already has, and no geometry moves.                   │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ AND THE HATCH ROTATES TOO NOW — BUT ONLY FOR A CALLER THAT CAN PUT   │
 * │  THE QUANTITY BACK. Pin 15, and it is the product's core honesty promise.  │
 * │                                                                          │
 * │  AT 980 x 720 — THE APP'S OWN `minWidth`/`minHeight` — THE HIDDEN TILE IS │
 * │  73.9 x 138.1px, HOLDS THE WHOLE SHORTFALL, AND DRAWS NOTHING AT ALL      │
 * │  `[verified: run 2026-08-18]`. `AGENTS.md` says one of the two things     │
 * │  this product does that the incumbent does not is "a visible `hidden      │
 * │  space` residual rather than a silent shortfall", and at the smallest     │
 * │  window a user can make, that residual was a blank grey rectangle.        │
 * │                                                                          │
 * │  ⚠️ THE COPY ARGUMENT ABOVE IS NOT OVERRULED — IT IS GIVEN ITS MISSING     │
 * │  HALF. `hidden space` alone IS a category and still says nothing the      │
 * │  hatch did not. `hidden space · 71.0 GB` is not: it is the category AND   │
 * │  the quantity, and it measures 116.85px in the rotated face against       │
 * │  132.1px of room at that window `[verified: run 2026-08-23, measureText   │
 * │  at `600 11px --font-ui` — vendored Geist]`. So the veto becomes a        │
 * │  question about the LINE rather than about the KIND — and a line's width  │
 * │  is a measurement this function cannot make.                              │
 * │                                                                          │
 * │  ⚠️ 124.09px AT `-apple-system`, the face this stack led with until the    │
 * │  suite-style pass vendored Geist `[verified: run 2026-08-18, and          │
 * │  reproduced on the retired stack 2026-08-23, which is what licenses the   │
 * │  new figure]`. Geist is 5.8% narrower on this string and the ROOM is      │
 * │  geometry, so it did not move: the clause clears its window by 15.25px    │
 * │  where it used to clear it by 8.01px. Both faces recorded rather than     │
 * │  the old one overwritten — the argument is unchanged and only its         │
 * │  margin improved, which is a fact about a font and not about this         │
 * │  function.                                                                │
 * │                                                                          │
 * │  ⚠️⚠️ WHICH IS WHY THIS IS A PROMISE PARAMETER RATHER THAN A NEW RULE.     │
 * │  `recomposes` is the CALLER stating that it runs `fitComposedName` with   │
 * │  the size clause and DROPS THE LABEL when the clause does not survive     │
 * │  (`rotatedLineSaysEnough`, applied in `ensureLabel`). Exactly one call    │
 * │  site passes `true` — the settled paint loop, which is the only one that  │
 * │  re-composes. The two provisional sites pass nothing, and the omission is │
 * │  the claim: `paintProvisional` hands `paintLabel` pre-elided strings and  │
 * │  has no clause to offer, so a rotated remainder there could only ever be  │
 * │  a bare `not counted yet` — a category sideways, which is the case the    │
 * │  box above refuses. The default is `false` so a new caller fails towards  │
 * │  silence.                                                                 │
 * │                                                                          │
 * │  ⚠️ AND `Grant access` IS UNTOUCHED. `'rot-name'` draws one line and has   │
 * │  no fourth row; the route on the canvas is unchanged, the FDA band still  │
 * │  carries it unconditionally at every root (ruling 12), and ⌘, opens the   │
 * │  same panel. Nothing here reverses a ruling — the tile that was blank now │
 * │  names itself and its size, and that is the whole of the change.          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * @param foldedCount `CellWire.foldedCount`. Read only when `kind` is
 *   `'smaller'`, and DEFAULTED TO ZERO so an omission fails towards silence
 *   rather than towards a rotated `unattributed remainder`. The provisional
 *   map's two call sites pass nothing on purpose: a running scan emits one
 *   non-node tile, the remainder, and it is `'hidden'`.
 * @param recomposes Whether the caller re-composes a synthetic tile's label for
 *   the room it has AND drops it when only the bare category fits. Read only
 *   when `kind` is `'hidden'`, and DEFAULTED TO FALSE for the same reason
 *   `foldedCount` is defaulted to zero: an omission must fail towards silence.
 */
export function labelModeForKind(
  mode: LabelMode,
  kind: string,
  foldedCount: number = 0,
  recomposes: boolean = false,
): LabelMode {
  if (mode !== 'rot-name') return mode;
  if (kind === 'node') return mode;
  if (kind === 'hidden') return recomposes ? mode : 'none';
  return kind === 'smaller' && foldedCount > 0 ? mode : 'none';
}

/**
 * May a rotated synthetic keep the line `fitComposedName` gave it?
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE OTHER HALF OF `labelModeForKind`'s `recomposes` PROMISE, AND IT IS │
 * │  THE HALF THAT MEASURES. `'rot-name'` prints ONE line, so a hidden tile    │
 * │  whose room ran out gets `fitComposedName`'s rung 3 — the bare head — and  │
 * │  `hidden space` sideways at `LABEL_QUIET_ALPHA` is a CATEGORY printed over │
 * │  a hatch that already says the same thing. That is exactly what the kind   │
 * │  veto was written to stop, and lifting the veto without this would bring   │
 * │  it back at every window one step smaller than the one the fix was for.    │
 * │                                                                          │
 * │  ⚠️ THE TEST IS AGAINST THE HEAD, NOT AGAINST THE SEPARATOR. A line is     │
 * │  kept when it is longer than the name alone, which is true if and only if  │
 * │  at least one clause survived — and it stays true whatever `lib/scan-      │
 * │  copy.ts` chooses to separate clauses with. Searching for ` · ` would be a │
 * │  second copy of a decision that file owns.                                │
 * │                                                                          │
 * │  ⚠️ THE FALLBACK RUNG IS COVERED BY THE SAME COMPARISON RATHER THAN BY A   │
 * │  SPECIAL CASE, and it costs nothing: `altLeafNames` answers `NO_ALTS` for  │
 * │  every kind but `'smaller'`, so a hidden tile has no rung 4 to reach. If   │
 * │  one is ever written, a shorter SPELLING of the category is still a        │
 * │  category and this refuses it, which is the answer that needs no edit.     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function rotatedLineSaysEnough(fitted: string, head: string): boolean {
  return fitted !== '' && fitted !== head;
}

/**
 * What the zoom reads off a cell, on both sides of a re-root.
 *
 * Narrower than the wire's `CellWire` for the same reason `HitTestMap` is
 * narrower than the map: `matchCells` keys on `kind` and `nodeId`, and
 * `interpolateCells` reads the rect, `branch` and `depth`. Field for field this
 * is the engine's own `TransitionCell` — which is deliberately NOT exported
 * from the barrel — so the engine's functions are assignable to the deps below
 * with no cast at the wiring site.
 */
export interface ZoomCell {
  readonly nodeId: number;
  readonly depth: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly kind: 'node' | 'smaller' | 'hidden';
  readonly branch: number;
}

/** One cell mid-flight. `alpha` runs 0 to 1. */
export interface ZoomFrameCell extends ZoomCell {
  readonly alpha: number;
}

/** The engine's `CellPairing`, structurally. Passed straight back to `interpolateCells`. */
export interface ZoomPairing {
  readonly both: ReadonlyArray<{ readonly from: ZoomCell; readonly to: ZoomCell }>;
  readonly exiting: readonly ZoomCell[];
  readonly entering: readonly ZoomCell[];
}

/**
 * The three engine functions the zoom is built from.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ OPTIONAL, AND THE OPTIONALITY IS AN OWNERSHIP CONSTRAINT RATHER THAN  │
 * │  A DESIGN ONE. `main.ts` is orchestrator-owned; this agent proposes       │
 * │  changes to it and does not make them. A REQUIRED dependency here would   │
 * │  therefore stop `main.ts` compiling the moment this file landed — this    │
 * │  agent turning a gate leg red in somebody else's file, which is exactly   │
 * │  the failure the ownership split exists to prevent.                       │
 * │                                                                          │
 * │  So the map CUTS without them and TWEENS with them, the wiring is a few   │
 * │  lines in this agent's report, and nothing is broken in between.          │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface ZoomDeps {
  /** `@driveshark/engine`'s `matchCells`. */
  matchCells: (from: readonly ZoomCell[], to: readonly ZoomCell[]) => ZoomPairing;
  /** `@driveshark/engine`'s `interpolateCells`. Takes an ALREADY-EASED `t`. */
  interpolateCells: (pairing: ZoomPairing, t: number) => readonly ZoomFrameCell[];
  /**
   * `cubicBezier(.22, .61, .36, 1)`, built ONCE at the wiring site.
   *
   * ⚠️ BUILT ONCE AND NOT PER FRAME. `cubicBezier` returns a closure that
   * Newton-iterates; calling the factory inside the loop would allocate one
   * closure per frame for the whole 320ms, against a criterion that is "the
   * heap is flat".
   */
  ease: (t: number) => number;
}

/**
 * What the map can ask the app to DO.
 *
 * ⚠️ SIX METHODS RATHER THAN `AppActions`, AND THE NARROWING IS STILL THE POINT.
 * The full action surface can start a scan and empty the collector; a canvas
 * that could reach either is a canvas whose pointer handler is one typo from
 * doing so. `AppActions` is structurally assignable to this, so `main.ts` still
 * passes `actions` and gets the narrowing for free.
 *
 * ⚠️ AND `openFdaSettings` IS THE ONE THAT WAS DELIBERATELY OUT AND IS NOW IN.
 * The comment here used to name it as an example of what a canvas must not
 * reach. What changed is that the hidden-space tile absorbed the docked Full
 * Disk Access band — mock, design review — and there is no DOM inside a canvas
 * to put a button in, so the tile IS the link. It is gated twice: only a
 * `kind: 'hidden'` cell reaches it, and only one carrying the `Grant access`
 * line, which is `offersGrantAccess` and the same predicate that prints it.
 */
export interface TreemapActions {
  reroot(nodeId: number): void;
  /**
   * Put the inspector on this node without moving the map.
   *
   * ⚠️ RULING 2'S INSPECTOR LOCK, AND IT IS WHAT A CLICK ON A FOLD NOW DOES.
   * `store.highlightId` is `hoverId ?? focusId` and `resolveSubject` already
   * honours it, so this is not a new mechanism — it is the keyboard cursor,
   * reached with the mouse. `AppActions.focus` takes `number | null`; the
   * narrowing here is the same one the other four get.
   */
  focus(nodeId: number): void;
  select(nodeIds: number[]): void;
  toggleSelect(nodeId: number): void;
  clearSelection(): void;
  /**
   * Open the Full Disk Access list in System Settings.
   *
   * Reached from a click on the hidden-space tile, and from nowhere else on
   * this canvas. `views/settings.ts` and `views/refusal.ts` dispatch the same
   * `open-fda-settings` token behind real focusable buttons; this is the
   * pointer's shortcut to it, never the only door — see `labelAction`.
   */
  openFdaSettings(): void;
}

export interface TreemapDeps {
  hitTest: RectHitTest;
  cellsInRect: RectMarqueeTest;
  /** `@driveshark/engine`'s `formatBytes`. The suite's one byte voice. */
  formatBytes: (bytes: number) => string;
  /**
   * `@driveshark/engine`'s `labelMode`. Never respelled here.
   *
   * ⚠️ THE THIRD ARGUMENT IS NOT OPTIONAL TO THE CALLER, ONLY TO THE SIGNATURE.
   * `hasPrefix` is what lets a tile with a read-through chain ask for the
   * three-line mode, and the engine refuses `'prefix-name-size'` without it — so
   * a paint loop that omitted it would silently draw two lines on every hoisted
   * tile in the map while the LAYOUT had already reserved 56px for three. It is
   * declared optional because the engine declares it so.
   */
  labelMode: (w: number, h: number, hasPrefix?: boolean) => LabelMode;
  /** `@driveshark/engine`'s `headerHeight`. The strip the LAYOUT reserved. */
  headerHeight: (mode: LabelMode) => number;
  /** `@driveshark/engine`'s `padForDepth`. The label's horizontal inset. */
  padForDepth: (depth: number) => number;
  actions: TreemapActions;
  /**
   * The well was resized, so the map it is drawing was laid out for a viewport
   * that no longer exists.
   *
   * ⚠️ THE DEBOUNCE BELONGS TO `main.ts`, NOT HERE. A `ResizeObserver` fires on
   * every frame of a window drag, and each notification here is a `tree:treemap`
   * round trip that lays out a whole volume. The view reports the fact and does
   * not decide the policy — main already owns every other IPC rate decision.
   */
  onViewportChange: (width: number, height: number) => void;
  /** Absent means re-rooting cuts rather than tweens. See `ZoomDeps`. */
  zoom?: ZoomDeps;
  /** Absent means a scan hatches the whole well rather than drawing a map. See `ProvisionalDeps`. */
  provisional?: ProvisionalDeps;
}

/** Reads one custom property. `getComputedStyle` at run time; a fake in a test. */
export type TokenReader = (name: string) => string;

// --- palette -----------------------------------------------------------------

/** The Kind mode's six classes, in the order `KIND_ORDER` fixes. */
export const KIND_CLASSES = [
  'media',
  'archive',
  'code',
  'cache',
  'document',
  'other',
] as const;

/**
 * Every colour the map paints with, resolved once per token read.
 *
 * ⚠️ READ RATHER THAN WRITTEN DOWN, AND THAT INCLUDES THE INCREASED-CONTRAST
 * PALETTE. The stylesheet is free to re-point any of these inside
 * `@media (prefers-contrast: more)`, so a map that reads the token gets the
 * accessibility palette for free and a map that hardcoded the base value would
 * silently ignore it. The fallbacks below are a map, not a design — they exist
 * so a missing token is a wrong colour rather than a blank canvas.
 */
/**
 * One branch's two fills.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ TWO VALUES WHERE THERE WERE FOUR, AND THE CUT IS THE DESIGN REVIEW'S   │
 * │  CENTRAL FINDING RATHER THAN A SIMPLIFICATION.                            │
 * │                                                                          │
 * │  The four-step ramp existed to draw NESTING as lightness: a step per      │
 * │  visible depth, plates of white below that. At the 2px gap the map ships  │
 * │  with, four tones of one hue nested inside each other read as ONE PALE    │
 * │  SLAB — the comparison a treemap is worst at is two adjacent tones across │
 * │  a hairline seam. Nesting moved onto `--tm-tile-edge`, a stroke, which    │
 * │  says "this rectangle is inside that one" at any depth without spending a │
 * │  colour channel.                                                         │
 * │                                                                          │
 * │  What is left for the fill is the one distinction the ramp was always     │
 * │  clearest about, and it is not depth:                                     │
 * │                                                                          │
 * │    base   A CONTAINER — a tile with children drawn inside it.             │
 * │    leaf   A LEAF — a file, or a folder the map chose not to open.         │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface BranchFill {
  /** `--tm-branch-<b>`. A tile with children drawn inside it. */
  readonly base: string;
  /**
   * `--tm-branch-<b>-leaf`. The same hue, lighter, for the end of the road.
   *
   * ⚠️ NOT "+10 L* WITH a* AND b* HELD" ANY MORE — that derivation described the
   * shipped five and now describes two of them. The rule the family is held to
   * is a SEPARATION: ΔE(leaf, container) ≥ 9, measured per hue (ruling 23).
   * See `FALLBACK_BRANCH` for the five values.
   */
  readonly leaf: string;
}

export interface TreemapPalette extends TreemapOverlayPalette {
  /** `--tm-branch-<b>` and `--tm-branch-<b>-leaf`, by branch ordinal. */
  readonly branch: ReadonlyArray<BranchFill>;
  /**
   * `--tm-smaller`. The fold: a REAL, HOVERABLE tile that has no branch.
   *
   * ⚠️ IT IS NO LONGER DARKER THAN THE CANVAS, and that was the review's other
   * finding: folds drawn as BLACK HOLES, so the one object on the map meaning
   * "there is more here" read as an absence.
   *
   * ⚠️ AND IT IS NOW WORN BY AT MOST ONE TILE, AND ONLY AT THE SCAN ROOT: the
   * BRANCHLESS fold, that root's own tail, which is the only fold read against
   * bare canvas. A ZOOMED root's own tail carries the branch the zoom inherited,
   * so on a zoomed map no tile wears this token at all. Every other fold takes
   * its parent's hue mixed toward the canvas and never touches it either — so
   * the token's derivation (L* 48.51, 4.05:1, ΔE 26.82 from the nearest branch
   * fill) is a claim about that one tile. See `foldGround`.
   */
  readonly smaller: string;
  /**
   * `--tm-tile-edge` and `--tm-tile-edge-w`: the hairline that draws nesting.
   *
   * ⚠️ AN ALPHA RATHER THAN A HUE, AND THE FIREWALL IS WHY (ruling 8). An edge
   * that is a colour is an edge that can collide with a fill; an edge that is
   * white at 12% over whatever is beneath it cannot, because it is derived from
   * the fill it is drawn on. `tokens.css` measures it ΔE 5.65–11.92 from all ten
   * branch fills — a seam at every member of the family, nowhere near a second
   * tile — and 14.29 at the closest from any role colour.
   */
  readonly tileEdge: string;
  readonly tileEdgeWidth: number;
  /**
   * `--tm-fold-alpha`, `--tm-fold-dot` and `--tm-fold-dot-gap`: the fold's tint
   * and its lattice. See `foldFill` for the arithmetic and for why the parent's
   * fill is the thing composited rather than the thing composited ONTO — the
   * direction shipped the other way round for a whole branch.
   */
  readonly foldAlpha: number;
  readonly foldDot: string;
  readonly foldDotGap: number;
  /** `--tm-kind-<class>`, by class name. */
  readonly kind: Readonly<Record<string, string>>;
  /**
   * `--tm-canvas`: the colour the map is drawn ON.
   *
   * ⚠️ NO LONGER THE KIND MODE'S GROUND — `kindBase` IS. It was, and a Kind
   * fill composited straight onto the canvas colour meant a low-share folder
   * was very nearly invisible against the canvas it sat on. Kept because it is
   * the canvas, which is what the fold grey and the hatch were chosen against,
   * and because the palette is the one place the view records what it is
   * painting over.
   */
  readonly surface: string;
  /**
   * `--tm-kind-base`: the neutral ground a Kind fill composites over.
   *
   * ⚠️ THE GROUND, NOT THE PARENT TILE. A folder that is 40% media is painted
   * at 40% of the media colour, and the other 60% has to be something — if it
   * were the parent's fill the same folder would be a different colour
   * depending on where it sat, which would make the mode's one claim ("colour
   * is what this IS") false. It is a LIGHTER neutral than `--tm-canvas` so that
   * the low-share end of the scale is still a tile rather than a hole in the
   * map; the depth plate then adds the nesting, at half of Size mode's strength.
   */
  readonly kindBase: string;
  /** `--tm-hatch-*`. Hidden space: the residual made visible. */
  readonly hatch: TreemapHatchSpec;
  /** `--tm-hatch-edge`. The 1px dashed rim that says "not surveyed". */
  readonly hatchEdge: string;
  /** The two label inks, resolved. See `lib/rects.ts`'s contrast box. */
  readonly inkLight: string;
  readonly inkDark: string;
  /**
   * `--accent`. The hidden tile's `Grant access` line, and nothing else.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THIS IS NOT A BREAK IN RULING 8'S FIREWALL, AND THE NEXT READER WILL  │
   * │  THINK IT IS. The firewall says NO TILE FILL is ever the accent or the    │
   * │  selection colour, and its reason is collision: a fill that lands on a    │
   * │  role colour makes a positional rectangle look like a mark. This is INK   │
   * │  ON A HATCH — the one place the map has a call to action, because the     │
   * │  hidden tile absorbed the docked Full Disk Access band and there is no    │
   * │  DOM inside a canvas to put a button in. `docs/design.md`'s "the accent   │
   * │  has exactly three jobs" is what it is spent on here: the thing you can   │
   * │  press. The firewall test sweeps computed FILLS and is unaffected.        │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  readonly accent: string;
  /**
   * `--tm-dim-filter` and `--tm-dim-select`, the two dim alphas.
   *
   * ⚠️ TOKENS RATHER THAN CONSTANTS FOR THE SAME REASON THE COLOURS ARE. The
   * stylesheet re-points both inside `@media (prefers-contrast: more)` — a 20%
   * tile is very nearly the canvas, and the mode that exists to make things
   * distinguishable is exactly the mode that has to raise it. A dim baked into
   * this file would ignore that block silently, and the failure would be a map
   * that looked fine to whoever wrote it.
   */
  readonly dimFilter: number;
  readonly dimSelect: number;
  /** `--font-ui`. The name line. */
  readonly fontUi: string;
  /** `--font-num`. The size line, and every number in this product. */
  readonly fontNum: string;
  /**
   * `--tm-label-size` and `--tm-label-weight`: the name line's face.
   *
   * ⚠️ READ RATHER THAN WRITTEN DOWN SINCE THE STYLE-REFERENCE PASS. Both tokens
   * existed and neither was read for the whole redesign branch, so the
   * stylesheet stated a decision nothing consumed while the canvas painted a
   * literal the stylesheet could not see — either could have moved without the
   * other. See `LABEL_NAME_PX` for the one thing the token does NOT move, which
   * is the layout's reserved header.
   */
  readonly labelSize: number;
  readonly labelWeight: number;
}

/**
 * The five branches' two fills each, when no token resolves.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EVERY VALUE IS THE SHIPPED TOKEN'S, COPIED, AND A TEST COMPARES THEM   │
 * │  AS TEXT. THIS MAP IS GOTCHA 12'S FIRST HALF AND IT CARRIED THE WRONG      │
 * │  NUMBERS FOR A WHOLE BRANCH ONCE ALREADY.                                 │
 * │                                                                          │
 * │  A fallback only fires when there is no stylesheet, which is exactly where │
 * │  no CSS test can see it — so the only safe second copy of a palette is one │
 * │  a test compares against the first. `renderer-treemap.test.ts` parses      │
 * │  `styles/tokens.css` as TEXT and asserts every entry below equals its      │
 * │  token.                                                                   │
 * │                                                                          │
 * │  The ten survive a firewall the four-step ramp barely did: nothing here is │
 * │  `--accent` or `--selection`, and the nearest approach is the TEAL leaf at │
 * │  ΔE 19.42 against `--selection`. It used to be the violet leaf against the │
 * │  accent — 7.29 at the deleted d3 step, 9.59 at `#775DD1` — and the         │
 * │  visual-target pass's `#6B52C4` is 13.54, which is what moved the nearest  │
 * │  approach off violet altogether.                                          │
 * │                                                                          │
 * │  ⚠️ ALL FIVE LEAVES ARE THE STYLE REFERENCE'S NOW, AND THE FAMILY SHARES   │
 * │  NO DERIVATION AT ALL. The original set was "+10 L* with a* and b* held",  │
 * │  ΔE(leaf, container) 9.89-10.04 across all five. The style-reference pass  │
 * │  (ruling 23) took the reference's leaf for the three hues clearing a       │
 * │  ΔE >= 9 separation and kept the shipped one for violet and amber, which   │
 * │  do not; the visual-target pass reversed that for both, by user decision   │
 * │  (`Visual target.dc.html` pin 6), so the spread is now 5.47-17.02 and the  │
 * │  floor is RETIRED rather than met `[verified: run 2026-08-18, CIE76 under  │
 * │  D65]`. Container-versus-leaf is the one question the fill answers, and    │
 * │  ΔE 5.47 across a 1px seam is the comparison a treemap is worst at. That   │
 * │  is the cost, it is on the rows below, and `styles/tokens.css` keeps the   │
 * │  argument that lost — an argument that lost is worth more than a missing   │
 * │  one, and this is the second time somebody has proposed these two hexes.   │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
const FALLBACK_BRANCH: readonly BranchFill[] = [
  // The 2026-08-18 colour-system ruling: every pair drawn from the DARK half of
  // its hue, so white ink clears 4.5:1 on all ten and the dark-ink flip is no
  // longer load-bearing. ΔE(leaf, container) is CIE76 and all five now clear the
  // ΔE 9 floor `BranchFill` states — the two that did not (violet 5.47, amber
  // 6.14) were the reason that floor read as aspirational.
  { base: '#4C3A9E', leaf: '#6B4FC4' }, // violet — ΔE(leaf, container) 12.92; white 8.73 / 5.93
  { base: '#265F5A', leaf: '#2F7F78' }, // teal   — 13.25; white 7.32 / 4.74
  { base: '#74501E', leaf: '#8F6428' }, // amber  — 10.35; white 7.22 / 5.22
  { base: '#6B3A4E', leaf: '#A85C78' }, // rose   — 20.24; white 8.97 / 4.70, the tightest fill on the map
  { base: '#3E4D1B', leaf: '#55692F' }, // lime   — 11.87; white 9.20 / 6.09
];

/** `--tm-smaller`'s value: the grey the fold tint is made of. */
export const FALLBACK_SMALLER = '#78726B';
/** `--tm-tile-edge`'s value. The house spelling, not `rgba()`. */
export const FALLBACK_TILE_EDGE = 'rgb(255 255 255 / 0.12)';
/** `--tm-tile-edge-w`'s value, in px. */
export const FALLBACK_TILE_EDGE_W = 1;
/** `--tm-fold-alpha`'s value. How much of the grey the tint carries. */
export const FALLBACK_FOLD_ALPHA = 0.55;
/** `--tm-fold-dot`'s value. */
export const FALLBACK_FOLD_DOT = 'rgb(255 255 255 / 0.1)';
/** `--tm-fold-dot-gap`'s value, in px. */
export const FALLBACK_FOLD_DOT_GAP = 5;

/** `--accent`. Named here only so the firewall can be asserted against it. */
export const ACCENT_LITERAL = '#8B6FF0';
/** `--selection`. Same. */
export const SELECTION_LITERAL = '#4FD1C5';

/**
 * `--font-ui`'s and `--font-num`'s stacks, when no token resolves.
 *
 * ⚠️ THE SHIPPED STACKS, COPIED, NOT PLAUSIBLE ONES. These were
 * `'system-ui, -apple-system, sans-serif'` and
 * `'ui-monospace, SFMono-Regular, monospace'` — near enough to look right and
 * not the product's, so a no-stylesheet render measured its labels in a face
 * the app never uses, and `truncateToWidth`'s answers would have been computed
 * against the wrong glyph widths. Gotcha 12's shape with no colour in it. Both
 * are compared against `styles/tokens.css` as text in the suite.
 *
 * ⚠️ THEY NOW LEAD WITH A VENDORED FAMILY (suite-style pass, user decision D1),
 * WHICH MAKES THE ENUMERATION TEST MORE LOAD-BEARING RATHER THAN LESS. The
 * comparison is on the token's TEXT, so the quoting has to match tokens.css
 * exactly — `'Geist'` and `'Space Mono'` keep their single quotes here, which is
 * why both constants are double-quoted TS strings. A stack that merely resolves
 * to the same face is not the same string and the pin will say so.
 *
 * ⚠️ AND THE FALLBACK IS A REAL PATH AGAIN, NOT A THEORETICAL ONE. When the two
 * stacks were pure system stacks, a no-stylesheet render and a normal render
 * measured the same glyphs. Now they do not: `--font-num` leads with Space Mono
 * at 6.7320 px/char (11px) and its tail resolves to SF Mono at 6.6226, a 1.65%
 * difference that the label ladder re-chooses against per tile. This constant is
 * the stylesheet-failed case and it is CORRECT for that case — it is the stack
 * the browser would use — but a measurement taken through it is not a
 * measurement of the shipped app.
 */
export const FALLBACK_FONT_UI =
  "'Geist', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
export const FALLBACK_FONT_NUM =
  "'Space Mono', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, monospace";

/**
 * The Kind mode's fallback colours.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EVERY ENTRY IS THE SHIPPED TOKEN'S VALUE, COPIED. THIS MAP WAS THE     │
 * │  SECOND HALF OF GOTCHA 12 AND IT WENT UNCAUGHT FOR THE WHOLE BRANCH.      │
 * │                                                                          │
 * │  It used to be a GUESS — the branch ramp's d3 steps, written before the   │
 * │  styles layer had named `--tm-kind-*` at all — and it was never revisited │
 * │  when that layer minted the real six. So all six were wrong, and `other`  │
 * │  was wrong in the way that actually lies: `#2A2C33` is `--tm-smaller`,    │
 * │  THE FOLD GREY, so on the no-stylesheet path an unclassified tile and a   │
 * │  fold tile were the same colour. `docs/design.md`'s two greys section is  │
 * │  explicit that those are two different statements — "there is more here,  │
 * │  ask me" and "I do not know what this is" — and it measures them ΔE 7.7   │
 * │  apart on purpose.                                                       │
 * │                                                                          │
 * │  Invisible, like the ramp's was, because every CSS test measures the      │
 * │  stylesheet and a fallback only fires when there is none. So it is        │
 * │  ENFORCED now: `renderer-treemap.test.ts` parses `styles/tokens.css` as   │
 * │  TEXT and asserts every entry below equals its token. A fallback is a     │
 * │  second copy of a palette, and the only safe second copy is one a test    │
 * │  compares against the first.                                             │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const FALLBACK_KIND: Readonly<Record<string, string>> = {
  // ⚠️ THE FIRST FIVE ARE A PERMUTATION, NOT FIVE NEW COLOURS (ruling 14). The
  // style reference maps media→violet, code→teal, document→olive, and this file
  // held media→teal, archive→violet, code→lime. The literals did not move; the
  // classes wearing them did, so a diff that looks like five retunes is one
  // relabeling and the min pairwise separation is unchanged at ΔE 36.96.
  // Two of the reference's own pairs were swapped back: `cache` keeps amber
  // BECAUSE amber is the `regenerates` badge, pinned across two surfaces, and a
  // cache is the most recoverable thing on a disk while an archive is the least.
  //
  // ⚠️ AND THE PERMUTATION IS RETIRED. The 2026-08-18 ruling made the five
  // classified rows the BRANCH LEAF values themselves — media = violet leaf,
  // archive = rose leaf, code = teal leaf, cache = amber leaf, document = lime
  // leaf — so the two modes share one palette rather than teaching two mappings
  // off one set of swatches. `cache` still keeps amber, which is what ruling
  // 14's own argument asked for: amber is the `regenerates` badge and a cache is
  // the most recoverable thing on a disk. Copied from the tokens, as always.
  media: '#6B4FC4',
  archive: '#A85C78',
  code: '#2F7F78',
  cache: '#8F6428',
  document: '#55692F',
  // ⚠️ THE UNCLASSIFIED BUCKET, LIFTED TWICE. The calm pass took it off dead
  // navy (`#3A3D45` -> `#4A4E59`); the style reference lifts it again
  // (`#4A4E59` -> `#565A66`, +18.09 L*) because at the 0.55 alpha floor the
  // share-0 tile is the darkest thing the Kind mode draws and it was reading as
  // a hole. Two collisions moved with it, and both are recorded rather than
  // half-quoted: it WINS against the hatch (ΔE 11.32 -> 19.27 from
  // `--tm-hatch-a`, closing a shipped near-collision nothing had recorded) and
  // it WALKS IN against the fold grey (ΔE 15.50 -> 10.59 from `--tm-smaller`).
  //
  // ⚠️ LIFTED A THIRD TIME, AND THIS ONE IS A DARKENING RATHER THAN A LIFT:
  // `#565A66` -> `#3F444F`. It follows the five above it down so the Kind
  // palette keeps one internal logic; at the two-state alpha its flat and
  // composited forms sit ΔE 4.42 apart, which is the narrowest of the six and is
  // recorded at `--tm-kind-other` in `tokens.css` rather than left to be found.
  //
  // ⚠️ AND A FOURTH TIME, WARM: `#3F444F` -> `#494339` (suite-style pass,
  // 2026-08-23). That one is a MIRROR rather than a new decision — L* and a*
  // held, b* negated — so every gap this class was tuned for survives to hex
  // quantisation: ΔE 19.80 from `--tm-smaller` against 19.90 cool, 12.23 from
  // `--tm-kind-base` against 12.19. What did NOT survive is the third lift's own
  // narration two paragraphs up: it describes `#565A66` and was never re-measured
  // when `#3F444F` landed, so read those ΔE 19.27 / 10.59 figures as history of
  // an intermediate value, not as claims about the constant below. The full
  // correction is at `--tm-kind-other` in `tokens.css`.
  // Copied from the token, like the five above it.
  other: '#494339',
};

/**
 * `--tm-kind-base`'s value: the neutral ground a Kind fill composites over.
 *
 * ⚠️ FALLBACK PENDING THE TOKEN. The styles layer is minting `--tm-kind-base`
 * in the same wave as this change, so at the moment this was written the token
 * may not be in `tokens.css` yet. The source-text test below treats it exactly
 * like the six above the moment it appears — which is the point: if the value
 * the styles layer ships differs from this one, the test goes red HERE rather
 * than the two drifting apart in silence for another branch (Gotcha 12).
 */
export const FALLBACK_KIND_BASE = '#2E2820';

/**
 * The selection chip's geometry when the tokens cannot be read.
 *
 * The styles layer owns `--tm-select-chip`, `--tm-select-chip-r` and
 * `--tm-select-chip-inset`; these three are what a test process — and the few
 * milliseconds before the stylesheet has applied — gets instead. They are the
 * agreed values rather than guesses, so a missing token is the right chip
 * rather than an invisible one.
 *
 * ⚠️ THE RADIUS WAS 4 AND THE TOKEN WAS 3 FOR THE WHOLE DESIGN-REVIEW PASS.
 * `--tm-select-chip-r` follows `--tm-radius-deep`, which went 4 -> 3 with the
 * halved gutters, and this copy did not move with it — the same silent drift
 * `DEFAULT_DEPTH` was carrying, found by enumerating every fallback in this
 * file rather than by anybody seeing a wrong corner. All three are now compared
 * against `styles/tokens.css` as text in `renderer-treemap.test.ts`.
 */
export const DEFAULT_SELECT_CHIP_PX = 16;
export const DEFAULT_SELECT_CHIP_RADIUS_PX = 3;
export const DEFAULT_SELECT_CHIP_INSET_PX = 6;
/** `--text-on-selection`'s value. The role token's own on-colour, not a chart one. */
export const DEFAULT_SELECT_CHIP_INK = '#04241F';

/**
 * `--tm-depth`'s value: levels drawn below the current zoom root.
 *
 * ⚠️ IT MUST BE KEPT IN STEP WITH THE PRODUCT'S DEPTH DEFAULT, AND THIS FILE IS
 * THE COPY MOST LIKELY TO BE LEFT BEHIND. `main/prefs.ts`, the toolbar control
 * and the token itself all carry the same number; only this one is a FALLBACK,
 * so a stale value here is invisible until the stylesheet fails to load — and
 * then it silently restores the old default on the one run nobody is watching.
 *
 * ⚠️⚠️ AND THAT IS NOT A HYPOTHETICAL — IT HAPPENED, AND IT IS GOTCHA 12
 * EXACTLY. It moved 3 -> 4 with the Phase-0 launch finding, `--tm-depth` moved
 * 4 -> 3 in the design review, and this copy stayed at 4 with NO TEST BETWEEN
 * THEM. The lesson Gotcha 12 already states — "fallbacks copy the SHIPPED
 * value, and a test must compare them against the tokens file as text" — was
 * written for the branch ramp and applied only to the branch ramp; the ramp got
 * its text comparison and this constant did not, so it drifted the moment the
 * token moved. `renderer-treemap.test.ts` now parses `--tm-depth` out of
 * `styles/tokens.css` and asserts this number against it, alongside the ten
 * branch fills and the six Kind colours.
 *
 * ⚠️ AND THAT TEST HAS NOW EARNED ITS KEEP: the move to 2 (user decision
 * 2026-08-18) went red HERE first, which is exactly the drift it was written to
 * catch and the first time it has caught a live one rather than a historical
 * one. The number below is `--tm-depth`'s value and follows it; `main/prefs.ts`
 * is what actually reaches a layout.
 */
export const DEFAULT_DEPTH = 2;

/**
 * The deepest level a map can actually contain, read off its own `depthOffsets`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE MAP IS THE AUTHORITY ON ITS OWN DEPTH, AND `--tm-depth` IS NOT.   │
 * │  THIS CLOSES A LATENT TRUNCATION THAT ADAPTIVE DEPTH MADE REACHABLE.      │
 * │                                                                          │
 * │  The overlay's ancestor buffer used to be sized from the TOKEN, which is  │
 * │  a fallback for the depth control's DEFAULT — not the depth the user      │
 * │  chose, and not the depth the engine drew. `main/prefs.ts` clamps the     │
 * │  pref between its own min and max, and the read-through walks a dominant  │
 * │  child chain, so the map in front of the reader is routinely deeper than  │
 * │  the number in the stylesheet. A hover on a tile past that number then    │
 * │  outlined only the nearest few ancestors and silently stopped — the       │
 * │  treatment that exists to say WHERE in the tree you are, quietly not      │
 * │  saying it, on exactly the deep tiles where the answer is least obvious.  │
 * │                                                                          │
 * │  `regroupByDepth` builds `depthOffsets` with `maxDepth + 2` entries       │
 * │  `[verified: source, engine layout/treemap.ts]` — one slice per depth 0   │
 * │  through `maxDepth`, plus the closing offset — so the map's own ceiling   │
 * │  is `length - 2`. Adaptive depth leaves the deep slices EMPTY rather than │
 * │  absent, which is what makes the arithmetic still true.                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * @param length `depthOffsets.length`.
 * @returns The deepest depth index the map's slices cover; `0` for anything too
 *   short to describe a level, which asks for no growth at all.
 */
export function mapDepthFromOffsets(length: number): number {
  return length >= 2 ? length - 2 : 0;
}

/** The five branches, a container fill and a leaf fill each. */
export function readBranchFills(read: TokenReader): ReadonlyArray<BranchFill> {
  const fills: BranchFill[] = [];
  for (let b = 0; b < FALLBACK_BRANCH.length; b += 1) {
    const fallback = FALLBACK_BRANCH[b];
    fills.push({
      base: read(`--tm-branch-${b}`).trim() || fallback?.base || FALLBACK_SMALLER,
      leaf: read(`--tm-branch-${b}-leaf`).trim() || fallback?.leaf || FALLBACK_SMALLER,
    });
  }
  return fills;
}

export function readTreemapPalette(read: TokenReader): TreemapPalette {
  const kind: Record<string, string> = {};
  for (const name of KIND_CLASSES) {
    kind[name] = read(`--tm-kind-${name}`).trim() || FALLBACK_KIND[name] || FALLBACK_KIND_BASE;
  }
  const selectEdge = read('--tm-select-edge').trim() || '#4FD1C5';

  return {
    branch: readBranchFills(read),
    smaller: read('--tm-smaller').trim() || FALLBACK_SMALLER,
    tileEdge: read('--tm-tile-edge').trim() || FALLBACK_TILE_EDGE,
    tileEdgeWidth: cssNumber(read('--tm-tile-edge-w'), FALLBACK_TILE_EDGE_W, 'px'),
    foldAlpha: cssNumber(read('--tm-fold-alpha'), FALLBACK_FOLD_ALPHA),
    foldDot: read('--tm-fold-dot').trim() || FALLBACK_FOLD_DOT,
    foldDotGap: cssNumber(read('--tm-fold-dot-gap'), FALLBACK_FOLD_DOT_GAP, 'px'),
    kind,
    surface: read('--tm-canvas').trim() || '#1D1A16',
    kindBase: read('--tm-kind-base').trim() || FALLBACK_KIND_BASE,
    hatch: {
      line: read('--tm-hatch-a').trim() || '#262219',
      ground: read('--tm-hatch-b').trim() || '#201D18',
      // 6 and 6 since the style-reference pass: at a 6px gap a 2px line is a
      // third of the period, which at a distance averages into a flat grey —
      // and a flat grey is the one thing the hatch exists not to be.
      width: cssNumber(read('--tm-hatch-w'), 6, 'px'),
      gap: cssNumber(read('--tm-hatch-gap'), 6, 'px'),
    },
    hatchEdge: read('--tm-hatch-edge').trim() || '#5A534A',
    // ⚠️ NEUTRAL, NOT THE ACCENT, AND THAT IS RULING 8 RATHER THAN A CHOICE.
    // The firewall: no tile fill is ever the accent or the selection colour,
    // and hover and selection land on tiles as EDGES. `--tm-hover-edge` is one
    // of the two sanctioned crossings and it resolves the primary text colour.
    hoverEdge: read('--tm-hover-edge').trim() || '#F3EFE7',
    hoverEdgeWidth: cssNumber(read('--tm-hover-edge-w'), 2, 'px'),
    selectEdge,
    selectEdgeWidth: cssNumber(read('--tm-select-edge-w'), 2, 'px'),
    // 8% of the selection colour. Built from the token rather than written down
    // so a retuned selection colour takes the marquee with it.
    marqueeFill: withAlpha(selectEdge, 0.08),
    marqueeEdgeWidth: cssNumber(read('--tm-marquee-edge-w'), 1, 'px'),
    selectChip: cssNumber(read('--tm-select-chip'), DEFAULT_SELECT_CHIP_PX, 'px'),
    selectChipRadius: cssNumber(read('--tm-select-chip-r'), DEFAULT_SELECT_CHIP_RADIUS_PX, 'px'),
    selectChipInset: cssNumber(read('--tm-select-chip-inset'), DEFAULT_SELECT_CHIP_INSET_PX, 'px'),
    // ⚠️ THE ROLE TOKEN ITSELF, NOT A `--tm-*` BRIDGE TO IT. See the field's
    // comment in `treemap-overlay.ts`: the firewall's third clause caps the
    // crossings at the two named EDGE bridges, and a third one spelled
    // `--tm-select-ink: var(--text-on-selection)` would be the shape it forbids.
    selectChipInk: read('--text-on-selection').trim() || DEFAULT_SELECT_CHIP_INK,
    inkLight: withAlpha('#FFFFFF', LABEL_INK_LIGHT_ALPHA),
    inkDark: read('--tm-label-dark').trim() || LABEL_INK_DARK,
    // ⚠️ THE ONE ROLE COLOUR THIS VIEW READS, AND IT IS NOT A FILL. See the
    // field's comment on `TreemapPalette.accent`: ruling 8's firewall binds
    // what a TILE IS PAINTED, and this is ink on the hatch.
    accent: read('--accent').trim() || ACCENT_LITERAL,
    fontUi: read('--font-ui').trim() || FALLBACK_FONT_UI,
    fontNum: read('--font-num').trim() || FALLBACK_FONT_NUM,
    labelSize: cssNumber(read('--tm-label-size'), LABEL_NAME_PX, 'px'),
    // Unitless: a weight is a number, and `cssNumber` refuses a unit rather than
    // parsing `600px` into a plausible 600.
    labelWeight: cssNumber(read('--tm-label-weight'), LABEL_NAME_WEIGHT),
    dimFilter: cssNumber(read('--tm-dim-filter'), FILTER_DIM_ALPHA),
    dimSelect: cssNumber(read('--tm-dim-select'), SELECTION_DIM_ALPHA),
  };
}

// --- fills -------------------------------------------------------------------

/** What the fill decision reads off a cell. */
export interface FillCell {
  readonly kind: string;
  readonly depth: number;
  readonly branch: number;
  readonly kindClass: string;
  /** 0 to 100. `0` on every synthetic tile — bytes nobody classified. */
  readonly kindShare: number;
}

/** A `FillCell` that also knows where it hangs. What the forward pass chains over. */
export interface ChainedFillCell extends FillCell {
  /** Index into the same cell array of the tile one level out, `-1` at the root. */
  readonly parentCell: number;
}

/* ┌─────────────────────────────────────────────────────────────────────────────┐
   │  ⚠️ SIZE MODE'S SCHEME, AND WHY LIGHTNESS NO LONGER MEANS DEPTH.            │
   │                                                                            │
   │  Two schemes have now been retired here, and the second one is the reason   │
   │  this comment is worth reading before changing anything below it.           │
   │                                                                            │
   │  ONE RAMP STEP PER DEPTH was first, and the first launch QA against a real  │
   │  startup volume showed what it cost: the volume root read as ONE FLAT       │
   │  VIOLET SLAB, because a real disk has a dominant-child chain and every      │
   │  sibling at one depth took the same step.                                   │
   │                                                                            │
   │  RANK-STEPPED HUE PLUS WHITE DEPTH PLATES replaced it, and the design       │
   │  review found that it had moved the problem rather than solved it. Nesting  │
   │  drawn as lightness asks the eye to compare two adjacent tones across a     │
   │  hairline seam — the one comparison a treemap is worst at — so four steps   │
   │  of one hue nested inside each other still read as one pale-on-pale slab,   │
   │  and the plates carried it deeper rather than stopping. Worse, the ramp     │
   │  spent the whole colour channel on a fact (how deep am I) that the map's    │
   │  GEOMETRY already states, and had nothing left for the fact it does not     │
   │  (can I open this).                                                        │
   │                                                                            │
   │  SO NESTING IS A STROKE AND THE FILL IS A KIND OF THING:                    │
   │                                                                            │
   │    `--tm-tile-edge`, a 1px inset hairline, says "this rectangle is inside   │
   │    that one" — at any depth, without spending a colour channel, and         │
   │    without the eye having to judge two tones against each other. It is      │
   │    painted in `paintBase`, not here.                                        │
   │                                                                            │
   │    THE FILL SAYS CONTAINER OR LEAF. `branch.base` for a tile with children  │
   │    drawn inside it, `branch.leaf` (the same hue, lighter by at least        │
   │    ΔE 9 — see `BranchFill`) for the end of the                              │
   │    road — a file, or a folder the map chose not to open. That is a fact a   │
   │    reader cannot get from the geometry, because a closed folder and a file  │
   │    are the same rectangle.                                                 │
   │                                                                            │
   │  ⚠️ AND NO COMPUTED FILL MAY BE THE ACCENT OR THE SELECTION (ruling 8, the  │
   │  firewall), NOR MAY ANY OF THEM BE DARKER THAN THE CANVAS (the review's     │
   │  process note, which the fold used to fail). Both are asserted over the     │
   │  whole computed scheme in `renderer-treemap.test.ts` rather than reasoned   │
   │  about here.                                                               │
   └─────────────────────────────────────────────────────────────────────────────┘ */

/**
 * The share at which a Kind tile stops compositing and wears its class flat.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ ALPHA-AS-SHARE IS RETIRED (the 2026-08-18 colour-system ruling), AND │
 * │  IT IS RETIRED FOR A REASON THAT SURVIVES ANY RETUNE OF THE CONSTANT.     │
 * │                                                                          │
 * │  OPACITY IS THE LEAST COMPARABLE CHANNEL A TREEMAP HAS. Two tiles of the  │
 * │  same class at different alphas sit apart on the canvas, over different   │
 * │  neighbours, at different sizes. Nobody reads a ratio off that — so a     │
 * │  continuous ramp spends a whole channel encoding a magnitude the reader   │
 * │  cannot recover, while the exact number is already a NUMBER, available in │
 * │  the label and in the rail where it can simply be read.                  │
 * │                                                                          │
 * │  ⚠️ THE OLD 0.55 FLOOR WAS THE IMPLEMENTATION ALREADY CONCEDING THIS. It  │
 * │  existed because a real directory runs 30-60% and `share / 100` over a    │
 * │  near-black ground drew a map of holes — i.e. half the encoding's dynamic │
 * │  range had to be spent making the fill VISIBLE, leaving half to carry the │
 * │  datum, and its own recorded cost was that a 5%-media folder read as more │
 * │  classified than it is. A ramp that must be floored to be legible is a    │
 * │  ramp whose bottom half was never readable.                              │
 * │                                                                          │
 * │  ⚠️ AND IT CONTRADICTED THE REASON LEAF LIGHTENING IS SUPPRESSED IN THIS   │
 * │  MODE, WHICH IS THE ARGUMENT THAT ACTUALLY SETTLES IT. `cellFill` declines │
 * │  to lighten a Kind leaf because "the mode's whole claim is that two tiles │
 * │  of the same class look the same". Alpha-as-share broke that claim in the │
 * │  same breath, on every tile, and the two rules sat forty lines apart.     │
 * │                                                                          │
 * │  SO: TWO STATES, NOT A RAMP.                                             │
 * │    share >= 50 ......... flat class colour, no compositing at all.        │
 * │    1 <= share < 50 ..... class colour at `KIND_ALPHA_PARTIAL` over        │
 * │                         `--tm-kind-base`. One fixed value. Reads as       │
 * │                         "this is mostly something else".                  │
 * │    share < 1 ........... no Kind claim; the branch fill. See              │
 * │                         `KIND_SHARE_MIN`, which is unchanged.            │
 * │                                                                          │
 * │  Two states are legible without a legend and survive the neighbour        │
 * │  problem. The DILUTION RULE IS UNTOUCHED — unclassified bytes still count │
 * │  toward the denominator and toward no class's numerator (see              │
 * │  `layout/kind.ts`), they now push a tile across one threshold instead of  │
 * │  sliding it along a ramp.                                                │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const KIND_SHARE_FULL = 50;

/**
 * The one alpha a partially-classified Kind tile wears, over `--tm-kind-base`.
 *
 * ⚠️ A CONSTANT AND NOT A FUNCTION OF THE SHARE. That is the whole point of the
 * two-state rule above; a "slight" reintroduction of share-dependence here is
 * the ramp coming back through a smaller door.
 *
 * ⚠️ AND IT IS NOT MULTIPLIED INTO ANOTHER ALPHA. `LABEL_SECONDARY_ALPHA` was
 * nested inside the ink's own alpha for four passes and painted at 0.6 x 0.62 =
 * 0.372 while claiming 0.62; the lesson recorded there is that nested alphas
 * hide failures, and it applies to this one exactly as much.
 *
 * Measured over the six classes at `--tm-kind-base` `#2E2820`
 * [verified: run 2026-08-18, CIE76; ground re-pointed 2026-08-23]: the flat and
 * composited states separate by ΔE 14.80 (code) to 24.11 (media), except `other`
 * at 4.42 — recorded at `--tm-kind-other` in `tokens.css`. White at 1.00 clears
 * 4.5:1 on all twelve, worst 4.70:1; white at `LABEL_SECONDARY_ALPHA` clears 3:1
 * on all twelve, worst 3.17:1.
 *
 * ⚠️ THE GROUND HEX MOVED AND THE SEPARATIONS DID NOT, WHICH IS THE MIRROR'S
 * WHOLE POINT RATHER THAN AN OVERSIGHT. The suite-style pass took this ground
 * from `#262932` to `#2E2820` by holding L* and a* and negating b*, so distances
 * WITHIN the family are preserved to hex quantisation and the ΔE figures above
 * stand `[verified: run 2026-08-23]`. The painted-ink sweep is likewise
 * unchanged — the fills do not move, so 4.70 / 3.17 are the same twelve numbers.
 * A figure that survives a revaluation is still worth re-checking, and this one
 * was; it is recorded so nobody has to wonder whether it was.
 */
export const KIND_ALPHA_PARTIAL = 0.62;

/**
 * How much of its class's colour a Kind surface wears, from that class's share.
 *
 * ⚠️ EXPORTED SO THE RAIL AND THE TILE CANNOT DISAGREE, WHICH IS `docs/tasks.md`
 * ITEM 11 CLOSING BY ITS OWN NAMED FIX. The rule used to be spelled twice — once
 * inline here and once in `views/inspector.ts` — and held together by a test that
 * read THIS FILE AS SOURCE TEXT and compared the two expressions. That
 * instrument was correct and the comment beside it named the better fix: "an
 * exported helper, proposed rather than reached for across a pathspec". The
 * two-state rewrite is the pass that gets to apply it, so the copy is gone and
 * `inspector.ts` imports this.
 *
 * ⚠️ THE GROUNDS STAY DIFFERENT AND THAT IS STILL DELIBERATE. The tile
 * composites over `--tm-kind-base`; the rail composites over the panel's own
 * near-black and is attenuated again by `--tm-bar-alpha`. What is shared is the
 * ALPHA RULE — the half that encodes the datum — not the pixel.
 *
 * @param kindShare 0 to 100. Clamped, so a malformed wire value cannot produce
 *   an alpha outside the two states.
 */
export function kindAlpha(kindShare: number): number {
  const share = kindShare > 0 ? (kindShare < 100 ? kindShare : 100) : 0;
  return share >= KIND_SHARE_FULL ? 1 : KIND_ALPHA_PARTIAL;
}

/**
 * The least of a tile's bytes a class must hold before the tile is painted in it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ A REFUSAL, NOT A DIMMER, AND THE TWO FAULTS IT SEPARATES ARE         │
 * │  DIFFERENT FAULTS. `kindShare` is the share held by the tile's DOMINANT    │
 * │  class — an argmax — so it can be a class that holds almost none of the    │
 * │  tile. With no gate, a folder whose largest class is 0.4% media was drawn  │
 * │  in media.                                                                │
 * │                                                                          │
 * │  THE FLOOR DOES NOT ANSWER THIS AND RULING 15 MADE IT LOUDER. The floor    │
 * │  answers a LEGIBILITY fault — at `share / 100` that tile was invisible —   │
 * │  and 0.55 fixes it. "This tile is a claim about a class that holds almost  │
 * │  none of it" is a TRUTH fault, and it is worse at 0.55 than it was at      │
 * │  0.25: the same false classification, now painted at over half strength    │
 * │  rather than a quarter. This product's whole argument is that a fill is a  │
 * │  claim about bytes.                                                       │
 * │                                                                          │
 * │  SO IT IS SPELLED AS A GATE AND NOT AS A LOWER ALPHA. A dimmer wrong claim │
 * │  is still a wrong claim, and drawing it faintly re-opens exactly the       │
 * │  legibility fault the floor just closed. Below the gate the tile makes no  │
 * │  Kind claim at all and takes the branch fill — the same answer an          │
 * │  unrecognised class gets, and for the same reason: a colour is not a thing │
 * │  to invent, and where the tile SITS is at least true.                     │
 * │                                                                          │
 * │  ⚠️ THE COST, NAMED RATHER THAN LEFT TO BE FOUND: a reader cannot tell "90 │
 * │  percent files I do not recognise" from "no class reached one percent".    │
 * │  Both come out as the branch hue. Painting `other` for the second would be │
 * │  a different false claim — `--tm-kind-other` means "I looked and could not │
 * │  classify this", and the gate's case is "I classified it and the answer    │
 * │  was not worth saying". `views/inspector.ts` declines to SPEAK `other` for │
 * │  the same reason and records it the same way.                             │
 * │                                                                          │
 * │  ⚠️ IT IS EXPORTED BECAUSE THE RAIL HOLDS THE SAME GATE. `views/inspector. │
 * │  ts` refuses a class fill and the spoken class word below it, and a second │
 * │  spelling of the number is how the rail and the tile came to disagree      │
 * │  about the alpha floor in the first place (deferred item 11).              │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const KIND_SHARE_MIN = 1;

/**
 * Which tiles have no child cells drawn inside them.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ "LEAF" MEANS "NOTHING IS DRAWN INSIDE THIS RECTANGLE", NOT "THIS IS A │
 * │  FILE", AND THE TWO ARE DIFFERENT ON EVERY MAP.                          │
 * │                                                                          │
 * │  Five gates stop the layout's descent — the depth cap, the area gate, a   │
 * │  rect with no room left after its header, the cell budget, and a fold     │
 * │  that would have been the whole interior — and each leaves a FOLDER drawn │
 * │  as a flat rectangle. To a reader that rectangle is the end of the road   │
 * │  in exactly the way a file is, which is what the leaf fill is saying, and │
 * │  `closedCount` is what then tells them it is a folder they could open by  │
 * │  zooming. Asking the wire's `isDir` instead would colour a closed folder  │
 * │  as a container it does not look like.                                   │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * One pass over `parentCell`, which is the shape `views/inspector.ts`'s
 * `childFlags` uses for the same question one surface over: a cell that is
 * somebody's parent has children drawn in it, and every other cell does not.
 *
 * ⚠️ IT IS DERIVED IN `buildFills` RATHER THAN IN `rebuildCells`, WHICH IS A
 * DEVIATION WORTH ITS ONE LINE. `buildZoomFills` builds a whole second map's
 * fills — the zoom's TARGET, which `rebuildCells` has not seen and will not see
 * until the flight lands — so a leaf array computed once per settled map would
 * leave every tile of the target claiming to be a container, and the recolour
 * would land at the exact moment the motion stops.
 *
 * @returns One byte per cell: `1` for a leaf, `0` for a container.
 */
export function leafFlags(
  cells: readonly { readonly parentCell: number }[],
): Uint8Array<ArrayBuffer> {
  const flags = new Uint8Array(cells.length);
  flags.fill(1);
  for (const cell of cells) {
    if (cell.parentCell >= 0 && cell.parentCell < flags.length) flags[cell.parentCell] = 0;
  }
  return flags;
}

/**
 * The fold's fill: its parent's own hue, mixed 55 percent toward the CANVAS.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE COMPOSITE RUNS `parent OVER canvas`, AND IT USED TO RUN THE      │
 * │  OTHER WAY. THIS IS THE INVERSION SOMEBODY TIDYING WILL PUT BACK.         │
 * │                                                                          │
 * │  It shipped as `compositeOver(--tm-smaller, --tm-fold-alpha, parent)` —   │
 * │  a NEUTRAL GREY laid on top of the parent's fill — and its defect was not │
 * │  that it looked wrong on one branch. It was that ITS SIGN DEPENDED ON     │
 * │  WHICH BRANCH IT LANDED IN. `--tm-smaller` is L* 48.51 and the ten branch │
 * │  fills run L* 37.51 to 68.91, so the grey sits INSIDE the family: at 0.55 │
 * │  it came out LIGHTER than the violet container (Y 0.1306 against 0.0982)  │
 * │  and than the rose, level with the violet leaf, and darker than the other │
 * │  seven. A fold therefore ADVANCED out of three branches of ten and        │
 * │  receded into seven, and a treatment that reverses direction depending on │
 * │  where it is drawn is not a treatment. On a real volume `93 smaller items │
 * │  in Users` — the third-largest object on the screen — read as a dead      │
 * │  grey-lilac slab.                                                        │
 * │                                                                          │
 * │  THE NEW DIRECTION CANNOT DO THAT, AND THE REASON IS STRUCTURAL RATHER    │
 * │  THAN TUNED. `--tm-canvas` is L* 4.35, below every fill in the family, so │
 * │  mixing a fill 55 percent of the way towards the canvas lands DARKER than │
 * │  that fill for all ten of them, always. Every fold recedes inside its     │
 * │  parent by construction, not by luck.                                    │
 * │                                                                          │
 * │  ⚠️ AND THE PRICE IS RECORDED RATHER THAN QUIETLY LOST: THE TINT'S        │
 * │  CONTRAST AGAINST THE CANVAS FALLS A LONG WAY. The flat grey managed      │
 * │  4.05:1; these land 1.61:1 (over the violet container) to 3.19:1 (over    │
 * │  the amber leaf) [verified: run 2026-08-17, WCAG]. That is ACCEPTED,      │
 * │  because THE CANVAS IS NOT THE GROUND A FOLD IS READ AGAINST — a fold is  │
 * │  drawn INSIDE its parent's rectangle and its whole job there is to sit    │
 * │  back. Against the parent it is a visible step, 1.68:1 to 2.53:1, and     │
 * │  ΔE 19.57–33.59 away from it; the ΔE carries the separation and the ratio │
 * │  is the honest number. The one fold that IS read against bare canvas is   │
 * │  the branchless one, and that is exactly the case `foldGround` answers    │
 * │  `null` for — it keeps flat `--tm-smaller` at 4.05:1.                     │
 * │                                                                          │
 * │  ⚠️ THE VISUAL GATE STILL HOLDS, and it is the same structural argument   │
 * │  read from the other end: 55 percent of something LIGHTER than the canvas,│
 * │  over the canvas, is lighter than the canvas. Measured over the ten, the  │
 * │  tint is Y 0.0380–0.1248 against the canvas's Y 0.00482, so the darkest   │
 * │  fold the map can draw still sits 7.88x the canvas's luminance and 5.03x  │
 * │  the hatch's [verified: run 2026-08-17]. `renderer-treemap.test.ts`       │
 * │  asserts it rather than trusting this paragraph.                          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * The dot lattice that makes this a texture rather than a shade is a second
 * fill of the same path, in `paintBase` — see `createDotPattern`. It is
 * unchanged by the inversion: white at 10 percent over the tint, on a 5px
 * square lattice, and still with no √2 in it.
 *
 * @param ground The fill whose HUE the fold takes: its parent tile's
 *   already-computed fill, or its own branch base when the map exploded and it
 *   has no painted parent. Never the canvas — see `foldGround`, which answers
 *   `null` rather than handing this function a ground that is not a tile.
 */
export function foldFill(ground: string, palette: TreemapPalette): string {
  return compositeOver(ground, palette.foldAlpha, palette.surface);
}

/**
 * Which fill supplies a fold's hue, or `null` when it has none.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A DEPTH-1 FOLD HAS NO PAINTED PARENT, AND THE EXPLODED ONE IS WHY     │
 * │  THAT MATTERS. `cells[0]` is the root cell: it covers the viewport, it is │
 * │  never painted, and the canvas surface IS the root — so there is no fill  │
 * │  under a depth-1 fold to tint into.                                      │
 * │                                                                          │
 * │  The depth-1 fold at the SCAN root is that root's own tail and carries    │
 * │  `branch: -1`, which is honest: a volume's remainder belongs to no one    │
 * │  branch. AT EVERY OTHER ROOT IT DOES NOT, and launch QA is how that was   │
 * │  learned: the layout root's own tail drew as a 426x468 px flat grey slab, │
 * │  about a third of the canvas, inside a teal branch                        │
 * │  [verified: launching 2026-08-17]. The user zoomed by clicking a tile,    │
 * │  that tile has a hue, and its remainder belongs to it — so the engine's   │
 * │  `ownTailOrdinal` hands the layout root's own tail the branch the zoom    │
 * │  inherited, and `branch: -1` survives at the SCAN root alone.             │
 * │                                                                           │
 * │  And when one directory holds most of the map the engine EXPLODES it —    │
 * │  draws its children beside the root's own, with no frame — and that       │
 * │  folder's tail is a second depth-1 fold carrying the exploded parent's    │
 * │  ordinal. Two grey rectangles side by side standing for two different     │
 * │  halves of the map is exactly the confusion the branch hue is there to    │
 * │  prevent, so that one resolves from its own branch instead. The root's    │
 * │  own tail in an exploded map is the same tile and moves with it.          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ `null` IS A THIRD ANSWER RATHER THAN A MISSING ONE, AND THE INVERTED  │
 * │  COMPOSITE IS WHY IT HAD TO BECOME ONE. It used to answer `--tm-smaller`  │
 * │  here, which was harmless while the grey was the thing laid ON TOP: the   │
 * │  grey over the grey is the grey. Now the ground is what gets mixed        │
 * │  TOWARDS the canvas, so returning the neutral would draw the SCAN root's  │
 * │  own tail at 55 percent of `--tm-smaller` — a dark grey at 2.20:1, on the │
 * │  one fold that genuinely is read against bare canvas.                     │
 * │                                                                           │
 * │  `tokens.css` states the contract this implements: "A fold with no branch │
 * │  — the SCAN root's own tail, `branch: -1` — has no parent fill to take,   │
 * │  and that one alone takes flat `--tm-smaller`." The token's whole         │
 * │  derivation (L* 48.51, 4.05:1 on the canvas, ΔE 26.82 from the nearest    │
 * │  branch fill) is a claim about THAT tile, and it only survives if the     │
 * │  tile wears the token rather than a composite of it. On a ZOOMED map no   │
 * │  tile wears it at all.                                                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function foldGround(
  cell: FillCell,
  palette: TreemapPalette,
  parentFill: string | null,
): string | null {
  if (parentFill !== null) return parentFill;
  return palette.branch[cell.branch]?.base ?? null;
}

/**
 * Every tile's fill, in one forward pass.
 *
 * ⚠️ FORWARD, AND THE DIRECTION IS LOAD-BEARING FOR THE FOLD. A fold's tint is
 * built from its PARENT'S ALREADY-COMPUTED FILL, which the depth-major cell
 * order makes free: a parent's index is always below its children's, so
 * `out[cell.parentCell]` is written by the time the child asks for it. A pass in
 * the other direction, or one that recursed, would either re-derive the whole
 * ancestor chain per tile or read a slot that is still empty. (Which colour is
 * laid over which is `foldFill`'s business and it is not the obvious way round;
 * what this pass owes it is the parent's fill, whichever end it goes on.)
 *
 * ⚠️ AND THE ROOT CELL IS NOT A GROUND. `parent > 0` rather than `parent >= 0`:
 * index 0 is the root cell, which is never painted, so its fill is not a colour
 * anything sits on. A depth-1 fold therefore arrives at `foldGround` with a
 * `null` parent, which is where that function's whole argument happens.
 *
 * `[verified: run 2026-08-17 — node, 4000 chained composites ≈ 1.2ms]`, which is
 * what makes this affordable at map-change, mode-change and zoom-start frequency
 * and nowhere near affordable per frame. The result is cached; see `rebuildFills`.
 *
 * @param out Written in place and resized to `cells.length`. The caller owns it
 *   so a re-fill of the same map allocates nothing.
 */
export function buildFills(
  cells: readonly ChainedFillCell[],
  mode: ColourMode,
  palette: TreemapPalette,
  out: string[],
): void {
  const leaves = leafFlags(cells);
  out.length = cells.length;

  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    if (cell === undefined) {
      out[i] = palette.smaller;
      continue;
    }
    const parent = cell.parentCell;
    // `parent < i` refuses a forward or self reference rather than reading a
    // slot this pass has not filled — the same hazard `ancestorCells` guards,
    // arriving through the same wire.
    const parentFill = parent > 0 && parent < i ? (out[parent] ?? null) : null;
    out[i] = cellFill(cell, mode, palette, leaves[i] === 1, parentFill);
  }
}

/**
 * The fill for one tile.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ `kind` IS SWITCHED ON BEFORE THE MODE, AND AN UNRECOGNISED KIND FALLS │
 * │  THROUGH TO A PLAIN TILE. `shared/ipc.ts` requires exactly that: a        │
 * │  `default:` that skipped unknown kinds "would silently delete the one     │
 * │  number DriveShark exists to show". The fold tint and the hatch are two   │
 * │  different statements — the fold is a real hoverable tile belonging to    │
 * │  the folder above it, and the hatch is the residual the app could not     │
 * │  attribute — so neither may be resolved from a branch fill, in either     │
 * │  mode.                                                                    │
 * │                                                                          │
 * │  ⚠️ THE DARK NEAR-BLACK IS NOW THE HATCH'S ALONE. It used to be the fold's │
 * │  too, and a reader had no way to tell "there is more here, ask me" from   │
 * │  "these bytes were never surveyed" except by hovering. Hidden space keeps │
 * │  it because hidden space is the one thing on the map that genuinely is a  │
 * │  hole in the survey.                                                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * A `branch` of `-1` — the root cell, and anything synthetic that slipped past
 * the two checks above — takes the fold grey rather than branch zero, so a
 * missing branch never reads as "this belongs to the first folder".
 *
 * @param isLeaf Whether the map draws nothing inside this tile. From
 *   `leafFlags`. A caller with no map to derive it from — a hand-built cell in a
 *   test, the provisional map — passes `false` and gets the container fill,
 *   which is the right answer for a tile whose interior is still unknown.
 * @param parentFill The parent tile's ALREADY-COMPUTED fill, or `null` when
 *   there is no painted ancestor. Only the fold reads it; see `foldGround`.
 */
export function cellFill(
  cell: FillCell,
  mode: ColourMode,
  palette: TreemapPalette,
  isLeaf: boolean = false,
  parentFill: string | null = null,
): string {
  if (cell.kind === 'hidden') return palette.hatch.ground;
  if (cell.kind === 'smaller') {
    // ⚠️ NO GROUND MEANS THE FLAT NEUTRAL, NOT A TINT OF IT. A fold with no
    // branch and no painted parent is the SCAN root's own tail — a zoomed
    // root's own tail carries the branch the zoom inherited — and it is read
    // against bare canvas rather than inside anything, the one fold `--tm-
    // smaller`'s 4.05:1 derivation is actually about. See `foldGround`.
    const ground = foldGround(cell, palette, parentFill);
    return ground === null ? palette.smaller : foldFill(ground, palette);
  }

  if (mode === 'kind') {
    const colour = palette.kind[cell.kindClass];
    // An unknown class is not a colour to invent. It falls through to the
    // branch fill, which is at least true about where the tile sits.
    //
    // ⚠️ AND SO DOES A CLASS THAT HOLDS ALMOST NONE OF THE TILE. `kindShare` is
    // an ARGMAX, so a folder whose largest class is 0.4% media was drawn in
    // media — a claim about bytes that are not there. See `KIND_SHARE_MIN`: it
    // is a refusal rather than a fainter fill, because a dimmer wrong claim is
    // still a wrong claim.
    if (colour !== undefined && cell.kindShare >= KIND_SHARE_MIN) {
      // ⚠️ AND THE LEAF LIGHTENING DOES NOT APPLY HERE, WHICH IS THE ONE PLACE
      // THE TWO MODES DELIBERATELY DIVERGE. In Size mode the hue is an identity
      // and lightening it says "this is the end of the road" without touching
      // what the tile IS. In Kind mode the colour is the datum: lightening a
      // `media` leaf would drag it toward a neutral the `media` tiles beside it
      // are not, so "colour is what this IS" would become "colour is what this
      // is, unless the map stopped here". The mode's whole claim is that two
      // tiles of the same class look the same, and container-versus-leaf is
      // already carried by the nesting stroke and by the map's own geometry.
      //
      // ⚠️ AND THAT CLAIM IS WHY THE ALPHA IS TWO STATES RATHER THAN A RAMP —
      // see `KIND_SHARE_FULL`. A share-driven alpha broke the same claim the
      // paragraph above defends, forty lines away from it, on every tile.
      const alpha = kindAlpha(cell.kindShare);
      // ⚠️ AT FULL STRENGTH THE COMPOSITE IS SKIPPED, NOT PASSED 1.0. Rounding
      // through `compositeOver` at alpha 1 is value-identical today, and a fill
      // that is asserted to EQUAL its token — the firewall and the shared-palette
      // tests both do that by string — must not depend on it staying so.
      return alpha >= 1 ? colour : compositeOver(colour, alpha, palette.kindBase);
    }
  }

  const fill = palette.branch[cell.branch];
  if (fill === undefined) return palette.smaller;
  return isLeaf ? fill.leaf : fill.base;
}

/** Non-matching tiles under an active filter. `--tm-dim-filter`'s fallback. */
export const FILTER_DIM_ALPHA = 0.2;
/** Unselected tiles while a selection exists. `--tm-dim-select`'s fallback. */
export const SELECTION_DIM_ALPHA = 0.45;

/**
 * How bright to paint one tile.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE PRECEDENCE LINE IN THE BRIEF IS AN ORDERING OF ALPHAS, AND        │
 * │  READING IT THE OTHER WAY INVERTS THE FEATURE.                           │
 * │                                                                          │
 * │  "filter dim < selection dim < synthetic fills" is `0.20 < 0.45 < 1.00`.  │
 * │  So a tile that is both filtered out AND unselected takes the STRONGER    │
 * │  statement, which is the smaller number — the minimum, not the last rule  │
 * │  to run. Read as "selection overrides filter" it would mean typing into   │
 * │  the filter box makes non-matches BRIGHTER the moment anything is         │
 * │  selected, which is the opposite of what a filter is for.                 │
 * │                                                                          │
 * │  ⚠️ AND SYNTHETIC TILES ARE NEVER DIMMED AT ALL. Hidden space is the      │
 * │  product's central honesty claim and the fold is where the conservation   │
 * │  residual lives; dimming either to 20% because it does not contain the    │
 * │  letters someone typed would fade out the one part of the map that is     │
 * │  there to say "these bytes are real and unaccounted for". "Always         │
 * │  recognisable" is the phrase in the brief and this is what it costs.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE TWO ALPHAS ARE PARAMETERS AND NOT THE CONSTANTS THEY DEFAULT TO. They
 * are `--tm-dim-filter` and `--tm-dim-select`, and the stylesheet re-points
 * both under `prefers-contrast: more` — reading them here would either make
 * this function impure or make it ignore that block. The defaults are the
 * tokens' own fallbacks, so a caller with no palette still gets the design's
 * numbers and the min-wins stacking is unchanged either way.
 */
export function dimAlphaFor(
  cell: Pick<FillCell, 'kind'>,
  filtered: boolean,
  hasSelection: boolean,
  isSelected: boolean,
  filterAlpha: number = FILTER_DIM_ALPHA,
  selectAlpha: number = SELECTION_DIM_ALPHA,
): number {
  if (cell.kind !== 'node') return 1;

  let alpha = 1;
  if (filtered) alpha = filterAlpha;
  if (hasSelection && !isSelected && selectAlpha < alpha) alpha = selectAlpha;
  return alpha;
}

/**
 * Does this name match the filter?
 *
 * Case-insensitive substring, and nothing more — no globbing, no regex, no
 * fuzzy match. ⌘F on this map is a way to find the folder you were looking at,
 * not a query language, and a filter that sometimes matches things the user did
 * not type is a filter whose 20% dim is lying about what is on screen.
 *
 * An empty needle matches everything, which is what "no filter" means.
 */
export function matchesFilter(name: string, needle: string): boolean {
  if (needle === '') return true;
  return name.toLowerCase().includes(needle.toLowerCase());
}

/**
 * The chain separator on a merged tile's name line. U+203A, spaced.
 *
 * ⚠️ NOT A SLASH, BECAUSE A SLASH WOULD MAKE IT A PATH. `shared/ipc.ts` is
 * emphatic that `hoistedNames` is a sequence of NAMES: it starts below this
 * tile rather than at the volume root, so `Users/alex` would be a path that is
 * not one. The angle quote is the same mark the breadcrumb uses for the same
 * relation, and it is punctuation rather than an emoji, so the house rule is
 * untouched.
 */
export const HOIST_SEPARATOR = ' › ';

/**
 * The trailing mark on a prefix line. U+203A with a leading space and no
 * trailing one, because the name is on the NEXT line rather than after it.
 */
export const HOIST_TRAILER = ' ›';

/**
 * How many links of a read-through chain the PREFIX LINE prints.
 *
 * ⚠️ A DRAWING BUDGET, NOT A TRAVERSAL ONE. The engine's `HOIST_MAX_LINKS`
 * bounds how far the layout reads through; this bounds how much of that a tile
 * says out loud. They are different questions and lowering the first to answer
 * the second gives the skipped levels back as identical rectangles. See
 * `labelPrefix` for why it is the LAST two.
 */
export const HOIST_MAX_DRAWN_LINKS = 2;

/**
 * What a tile prints on its name line, as ONE string.
 *
 * ⚠️ THE DRAWN LABEL IS NOT THIS ANY MORE — `labelPrefix` AND `labelLeafName`
 * ARE. This survives as the FILTER's subject, which is a different question and
 * wants a different answer: ⌘F is looking for a tile, the whole chain is what
 * that tile is, and typing `alex` must find the `Users › alex` tile whether
 * the two names are drawn on one line or two.
 *
 * ⚠️ COMPOSED ONCE PER MAP, IN `rebuildCells`. A composition done at paint time
 * would be a string concatenation per labelled tile per repaint, and ⌘F
 * repaints the whole base on every keystroke.
 */
export function displayName(cell: {
  readonly kind: string;
  readonly name: string;
  readonly foldedCount: number;
  readonly hoistedNames?: readonly string[];
  readonly contextName?: string;
}): string {
  // ⚠️ THE PRODUCT'S ONE FOLD VOICE, IMPORTED RATHER THAN RESPELLED.
  // `lib/scan-copy.ts` owns the words and the plural — `1 smaller item` is a
  // real case wherever a parent kept all but its smallest child, and a fold of
  // ZERO is not a fold of nothing but a different tile entirely (pure residual,
  // which it calls `unattributed remainder`). Three surfaces spelling that
  // three ways is how a reader concludes they are three different things.
  //
  // ⚠️ AND THE CONTEXT GOES IN WITH NO BRANCH HERE, WHICH IS WHY THE COMPOSER
  // TAKES IT RATHER THAN THE CALLER TESTING FOR IT. `contextName` is present on
  // exactly ONE cell per exploded map — the promoted folder's tail — and absent
  // everywhere else, where `foldContextTitle` falls back to `foldTitle`
  // exactly. An exploded root WITHOUT it draws two identical "N smaller items"
  // tiles side by side standing for different halves of the map, which is the
  // confusion the field exists to prevent; a renderer that branched on it would
  // be a second opinion about a fallback the composer already owns.
  //
  // ⚠️ THE SPOKEN SENTENCE IS STILL NOT THIS STRING. `lib/speech.ts` and the
  // inspector say the fold their own way, which is right: a canvas label is
  // read at a glance and a sentence is read aloud.
  if (cell.kind === 'smaller') return foldContextTitle(cell.foldedCount, cell.contextName);

  const hoisted = cell.hoistedNames;
  if (hoisted !== undefined && hoisted.length > 0) {
    return cell.name + HOIST_SEPARATOR + hoisted.join(HOIST_SEPARATOR);
  }
  return cell.name;
}

/**
 * The chain ABOVE a read-through tile's own name, or `''`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE SPLIT EXISTS SO THE LEAF NAME CAN SURVIVE ALONE, AND THAT IS THE  │
 * │  WHOLE OF THE ARGUMENT FOR IT.                                           │
 * │                                                                          │
 * │  `Users › alex › Library › Application Support` on one line, ellipsised  │
 * │  to a tile's width, becomes `Users › alex › Lib…` — the chain survives   │
 * │  and the ONE name that identifies the tile is what the ellipsis ate. A    │
 * │  reader looking for a folder they can act on is left with the two         │
 * │  directory names every tile on the map shares.                           │
 * │                                                                          │
 * │  Split in two, the prefix is what drops when only one line fits, and the  │
 * │  leaf name is what is always drawn. The prefix is also drawn quieter and  │
 * │  MIDDLE-elided rather than truncated, because a chain's last link is as   │
 * │  informative as its first and cutting from one end throws that away.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ AT MOST `HOIST_MAX_DRAWN_LINKS` LINKS ARE PRINTED, AND THE FRONT IS   │
 * │  DROPPED WHOLE RATHER THAN THE STRING BEING MIDDLE-ELIDED.                │
 * │                                                                          │
 * │  A five-link chain measured to a tile's width came out                    │
 * │  `Containers › co…ta › vms › 0 ›` — the elision landed INSIDE a name and  │
 * │  destroyed the one thing that identified it, which is finding 7's         │
 * │  original complaint arriving through a new door. Every name this prints   │
 * │  is now whole; what goes is whole LINKS, off the front, marked with one   │
 * │  ellipsis: `… › vms › 0 ›`.                                              │
 * │                                                                          │
 * │  THE LAST LINKS RATHER THAN THE FIRST, because they are the ones nearest  │
 * │  the name below them — the innermost context is what says where this tile │
 * │  sits, and `Containers ›` is shared by everything in that corner of the   │
 * │  map. Two, because the design review's mock never draws more (its deepest │
 * │  is `.cache › models ›`) and because the prefix is context under a     │
 * │  headline: a third link buys a level of ancestry at the price of the line │
 * │  being read at all.                                                      │
 * │                                                                          │
 * │  ⚠️ THIS IS A CAP ON WHAT IS DRAWN, NOT ON WHAT WAS TRAVERSED. The engine │
 * │  reads THROUGH a dominant-child chain because the alternative is four     │
 * │  identical rectangles nested inside each other; shortening that traversal │
 * │  to shorten a label would treat the symptom in the wrong layer and give   │
 * │  the levels back as rectangles. `displayName` — what ⌘F matches — is      │
 * │  deliberately NOT capped, so typing any link in the chain still finds the │
 * │  tile whether or not the tile had room to print it.                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Composed once per map, in `rebuildCells`, for `displayName`'s reason.
 */
export function labelPrefix(cell: {
  readonly kind: string;
  readonly name: string;
  readonly hoistedNames?: readonly string[];
}): string {
  return composePrefix(prefixLinks(cell), HOIST_MAX_DRAWN_LINKS);
}

/** No chain. A shared empty so the common case allocates nothing. */
const NO_LINKS: readonly string[] = [];

/**
 * The chain above the leaf name as WHOLE LINKS, outermost first, uncapped.
 *
 * The tile's own name, then every hoisted link but the last — that one is the
 * leaf name, drawn on the line below. Kept separate from the composition
 * because the drawn line is chosen by MEASURING several lengths of this chain,
 * and a fitter handed a finished string cannot put a link back.
 */
function prefixLinks(cell: {
  readonly kind: string;
  readonly name: string;
  readonly hoistedNames?: readonly string[];
}): readonly string[] {
  if (cell.kind !== 'node') return NO_LINKS;
  const hoisted = cell.hoistedNames;
  if (hoisted === undefined || hoisted.length === 0) return NO_LINKS;

  const links: string[] = [cell.name];
  for (let i = 0; i < hoisted.length - 1; i += 1) links.push(hoisted[i] ?? '');
  return links;
}

/**
 * The last `keep` links as one line, with `…` in front when links were dropped.
 *
 * Every name printed is WHOLE. What goes is whole links, off the front, marked
 * once — the rule the box on `labelPrefix` states, expressed as the one place
 * that builds the string so no caller can spell it a second way.
 */
function composePrefix(links: readonly string[], keep: number): string {
  if (links.length === 0 || keep <= 0) return '';
  const kept = links.slice(-keep);
  const text = kept.join(HOIST_SEPARATOR);
  const dropped = links.length > kept.length;
  return (dropped ? ELLIPSIS + HOIST_SEPARATOR + text : text) + HOIST_TRAILER;
}

/**
 * The one name a tile is identified by: the END of its read-through chain.
 *
 * ⚠️ THE INNERMOST LINK, NOT THE TILE'S OWN `name`. The engine reads THROUGH a
 * dominant-child chain, so the rect labelled `Users` is full of one person's
 * home directory rather than of `Users`'s own children; `alex` is the folder a
 * reader is actually looking at, and `Users ›` above it is the context.
 *
 * The SIZE line stays the cell's own bytes, which are the wrapper's — the rect
 * is the wrapper's, and a size line naming the innermost link's bytes would be
 * a number that did not match the area it was printed in.
 *
 * ⚠️ A FOLD'S TITLE CARRIES ITS CONTEXT HERE TOO, AND THIS IS THE COPY A READER
 * ACTUALLY SEES. `displayName` is what ⌘F matches; this is what is drawn, and
 * the two must agree about the fold or typing what a tile says would fail to
 * find it. See the box on `displayName` for what `contextName` prevents.
 */
export function labelLeafName(cell: {
  readonly kind: string;
  readonly name: string;
  readonly foldedCount: number;
  readonly hoistedNames?: readonly string[];
  readonly contextName?: string;
}): string {
  if (cell.kind === 'smaller') return foldContextTitle(cell.foldedCount, cell.contextName);
  const hoisted = cell.hoistedNames;
  if (hoisted !== undefined && hoisted.length > 0) return hoisted[hoisted.length - 1] ?? cell.name;
  return cell.name;
}

/**
 * The third line a tile can carry, or `''`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ HALF THE DRAWN TILES ON A REAL MAP USED TO SAY NOTHING ABOUT          │
 * │  THEMSELVES, AND THESE ARE THE TWO SENTENCES THAT FIX IT.                 │
 * │                                                                          │
 * │  A FOLD said "1,204 smaller items" over a byte count and stopped, so the  │
 * │  question a reader actually has — is there one big thing in there or a    │
 * │  thousand small ones — went unanswered by the tile that exists to answer  │
 * │  it. `foldLargestName` is the engine's exact measurement of the largest   │
 * │  thing the fold swallowed, and it is NOT the fold's first child: a fold   │
 * │  absorbs every sibling the read-through stepped past, and on the measured │
 * │  startup volume the naive answer was wrong by 37x.                       │
 * │                                                                          │
 * │  A CLOSED TILE — a folder five different gates stopped the layout from    │
 * │  opening — was indistinguishable from a file. `closedCount` says how many │
 * │  items are inside it, which is the only question worth asking about a     │
 * │  rectangle you cannot open.                                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE WORDS COME FROM `lib/scan-copy.ts` AND ARE NEVER RESPELLED HERE. Both
 * composers own a plural, a singular and an omission rule (a fold that named
 * nothing drops the clause rather than printing `largest  28.7 GB`; a closed
 * tile with no size claim says `{n} items` and stops).
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ AND A THIRD SENTENCE JOINED THEM: HIDDEN SPACE SAYS HOW MANY FOLDERS  │
 * │  IT COULD NOT READ.                                                      │
 * │                                                                          │
 * │  The hatched tile used to be a name over a byte count, and the CAUSE of   │
 * │  those bytes lived in a docked band above the map with a violet button on │
 * │  it — the brightest element on a screen that is otherwise a picture of a  │
 * │  disk. The design review's mock has no band: the tile says `hidden        │
 * │  space`, its size, `3 folders unreadable`, and offers `Grant access`.     │
 * │  This is the third of those four lines. See `labelAction` for the fourth. │
 * │                                                                          │
 * │  ⚠️ FOUR LINES IS WHAT THE MOCK GAVE IT AND NOT WHAT IT GETS. The mock    │
 * │  drew a wide hidden tile; the window launch QA ran gave it 76.9 x 250.9px │
 * │  [verified: launching 2026-08-17], which is `'rot-name'` — ONE line, and  │
 * │  a `labelBox` with `showSize`, `showExtra` and `showAction` all false, so │
 * │  this line and the next are composed and never drawn. What the tile can   │
 * │  say at that width is `fitComposedName`'s business and the band is what   │
 * │  actually carries the permission story: ruling 12 made it unconditional   │
 * │  at every root, which is what makes this honest rather than lossy.       │
 * │                                                                          │
 * │  ⚠️ THE COUNT DOES NOT COME OFF THE CELL, AND IT CANNOT. `CellWire` and   │
 * │  the frozen manifest both carry `hiddenBytes` — a QUANTITY — and no       │
 * │  counter; `denied` is a scanner counter that arrives on `scan:progress`   │
 * │  and would have been thrown away at `scan:ready` with the rest of them.   │
 * │  `AppState.deniedCount` retains it for exactly this line, which is why    │
 * │  this function takes an argument the other two branches ignore.           │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * @param formatBytes The suite's one byte voice, injected. Called at most once
 *   per cell per map — see `rebuildCells`.
 * @param deniedCount `AppState.deniedCount`. Read only by the `'hidden'` branch;
 *   `0` (the default) makes that branch silent, which is the honest answer for a
 *   shortfall no permission would recover.
 */
export function labelExtra(
  cell: {
    readonly kind: string;
    readonly foldLargestName?: string;
    readonly foldLargestBytes?: number;
    readonly closedCount?: number;
    readonly closedLargestBytes?: number;
  },
  formatBytes: (bytes: number) => string,
  deniedCount: number = 0,
): string {
  if (cell.kind === 'hidden') return deniedFoldersLine(deniedCount);

  if (cell.kind === 'smaller') {
    // ⚠️ BOTH OR NEITHER, WHICH IS THE WIRE'S OWN RULE AT THIS FIELD. A fold can
    // be pure residual — bytes from a denied subtree or from hardlink dedup —
    // and there is then no single item to point at. Absence is that claim.
    const name = cell.foldLargestName;
    const bytes = cell.foldLargestBytes;
    if (name === undefined || bytes === undefined) return '';
    return foldLargestLine(name, formatBytes(bytes));
  }

  if (cell.kind !== 'node') return '';
  const count = cell.closedCount;
  if (count === undefined) return '';
  const largest = cell.closedLargestBytes;
  return closedLeafSubtitle(count, largest === undefined ? null : formatBytes(largest));
}

/**
 * The third line's SHORTER spelling, or `''` where there is not one.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ ONE OF THE THREE SENTENCES HAS A CLAUSE IT CAN DROP, AND IT IS THE    │
 * │  ONE THAT WAS BEING DROPPED WHOLE. See `fitLongestOrDrop` for the         │
 * │  measurement: `{n} items, none over {size}` needs a tile about 200px      │
 * │  wide and most tiles are not, so 11 of 13 third lines at the shipped map  │
 * │  box were never drawn.                                                   │
 * │                                                                          │
 * │  ⚠️ THE SHORT FORM IS NOT A NEW STRING. `closedLeafSubtitle` ALREADY owns │
 * │  both spellings — it takes a nullable `sizeText` and drops the second     │
 * │  clause when the wire made no size claim — so this asks it for the same   │
 * │  sentence without that claim rather than composing a fourth spelling of   │
 * │  it here. `lib/scan-copy.ts` writes the words; this file picks between    │
 * │  them, which is the same division `altLeafNames` keeps for the name line. │
 * │                                                                          │
 * │  ⚠️ AND A RUNG THAT EQUALS THE ONE ABOVE IT IS NOT OFFERED, which is why  │
 * │  a closed tile with no size claim answers `''` here rather than its own   │
 * │  long form: `fitLongestOrDrop` would measure the identical string twice   │
 * │  to learn what the first measurement already proved. Same rule as         │
 * │  `altLeafNames`.                                                         │
 * │                                                                          │
 * │  ⚠️ THE OTHER TWO HAVE NO SHORTER FORM AND THAT IS A CLAIM, NOT AN        │
 * │  OMISSION. A fold's `largest {name} {size}` is a name and a number, and   │
 * │  dropping either leaves `largest 28.7 GB` (which thing?) or               │
 * │  `largest Xcode.app` (how big?) — both of them a question rather than a   │
 * │  shorter answer. Hidden space's `{n} folders unreadable` is a count and   │
 * │  its noun; without the noun it is a bare number on a hatched rectangle.   │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function labelExtraShort(cell: {
  readonly kind: string;
  readonly closedCount?: number;
  readonly closedLargestBytes?: number;
}): string {
  if (cell.kind !== 'node') return '';
  const count = cell.closedCount;
  if (count === undefined) return '';
  // The long form already IS this string when the wire made no size claim.
  if (cell.closedLargestBytes === undefined) return '';
  return closedLeafSubtitle(count, null);
}

/**
 * The fourth line, which exists on exactly one tile: `Grant access`, or `''`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE TILE IS THE LINK, BECAUSE THERE IS NO DOM INSIDE A CANVAS.      │
 * │                                                                          │
 * │  A docked band could carry a `<button>`; a rectangle painted with         │
 * │  `fillText` cannot. So the route is the tile: this line is what says so,  │
 * │  and `commitGesture` dispatches `openFdaSettings` on a click anywhere in  │
 * │  a `kind: 'hidden'` tile that carries it. The two are driven by ONE       │
 * │  predicate — `offersGrantAccess` in `lib/scan-copy.ts` — so a rectangle   │
 * │  cannot advertise a route it does not have, or open System Settings with  │
 * │  no invitation printed on it.                                            │
 * │                                                                          │
 * │  ⚠️ THE SECOND HALF OF THAT SENTENCE IS NOT TRUE AT EVERY WIDTH, AND      │
 * │  SAYING SO IS CHEAPER THAN A READER FINDING OUT. The predicate decides    │
 * │  whether the line is COMPOSED; geometry decides whether it is DRAWN, and  │
 * │  on the window launch QA ran the hidden tile is `'rot-name'` — one line,  │
 * │  no fourth row [verified: launching 2026-08-17]. The click still opens    │
 * │  System Settings there, with nothing printed to predict it from. It is a  │
 * │  recorded asymmetry rather than a fixed one: withdrawing the route would  │
 * │  make the only pointer door depend on the window's width, and the         │
 * │  unconditional band (ruling 12) plus ⌘, are the doors that do not.        │
 * │                                                                          │
 * │  ⚠️ AND IT IS DRAWN IN `--accent`, WHICH IS NOT A FIREWALL BREAK. Ruling  │
 * │  8 binds what a TILE IS PAINTED — a fill that lands on a role colour is a │
 * │  positional rectangle impersonating a mark. This is INK, on a hatch, and  │
 * │  it is the accent's own third job: the thing you can press. See           │
 * │  `TreemapPalette.accent`.                                                │
 * │                                                                          │
 * │  ⚠️ THE KEYBOARD DOES NOT COME THROUGH HERE AND MUST NOT HAVE TO. The     │
 * │  canvas is `role="img"` with one sentence and no per-tile accessibility   │
 * │  elements (`docs/accessibility.md`, ruling 9), so a route that existed    │
 * │  ONLY here would be a route a VoiceOver user does not have. It does not:  │
 * │  ⌘, opens Settings, whose Full Disk Access panel carries the same         │
 * │  `open-fda-settings` token behind a real focusable button, in the         │
 * │  `denied` and `unmeasured` states both. This line is a shortcut for the   │
 * │  pointer, never the only door.                                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * @param deniedCount `AppState.deniedCount`.
 * @param fdaGranted `state.fda?.granted === true`. Unmeasured is not granted.
 */
export function labelAction(
  cell: { readonly kind: string },
  deniedCount: number,
  fdaGranted: boolean,
): string {
  if (cell.kind !== 'hidden') return '';
  return offersGrantAccess(deniedCount, fdaGranted) ? GRANT_ACCESS_LINE : '';
}

/**
 * Whether this tile asked the LAYOUT for a third line.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT MUST BE EXACTLY WHAT THE ENGINE PASSED, AND `hoistedNames` IS THE  │
 * │  ONLY FIELD ON THE WIRE THAT REPRODUCES IT.                              │
 * │                                                                          │
 * │  `layoutTreemap` calls `labelMode(rw, rh, hoistedNodeId >= 0)` and insets │
 * │  the tile's children by `headerHeight` of the answer                     │
 * │  `[verified: source, engine layout/treemap.ts]`. A renderer that passed a │
 * │  DIFFERENT predicate would get a different mode, and would then draw into │
 * │  a strip the layout never set aside — over the first row of children, or  │
 * │  leaving a band of unexplained emptiness. The two are indistinguishable   │
 * │  from a screenshot, which is why this is a function with a comment rather │
 * │  than an expression at the call site.                                    │
 * │                                                                          │
 * │  `main/scan-service.ts` writes `hoistedNames` if and only if the chain is │
 * │  non-empty, which is if and only if `hoistedNodeId >= 0`                  │
 * │  `[verified: source]` — so this is that same boolean, arriving by the one │
 * │  road the wire leaves open.                                              │
 * │                                                                          │
 * │  ⚠️ AND A FOLD'S THIRD LINE DOES NOT GO THROUGH HERE. It cannot: a fold   │
 * │  has no hoist, so the layout gave it a two-line header — but a fold also  │
 * │  has no INTERIOR, so its label is not competing with children for room.   │
 * │  See `labelBox`'s leaf rule.                                             │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function hasHoistPrefix(cell: { readonly hoistedNames?: readonly string[] }): boolean {
  const hoisted = cell.hoistedNames;
  return hoisted !== undefined && hoisted.length > 0;
}

/**
 * Which byte count a tile's size line prints.
 *
 * The fold's `sizeBytes` IS its `foldedBytes` — the engine builds the tile with
 * `size: tail` and `foldedBytes: tail` from the same value
 * `[verified: source, engine layout/treemap.ts]` — so this changes no pixel. It
 * is spelled out because the spec asks the fold's two lines for the folded
 * count and the folded bytes, and a reader checking that against the code
 * should find the field the spec names rather than have to prove the identity.
 */
export function sizeLineBytes(cell: {
  readonly kind: string;
  readonly foldedCount: number;
  readonly foldedBytes: number;
  readonly sizeBytes: number;
}): number {
  if (cell.kind === 'smaller' && cell.foldedCount > 0) return cell.foldedBytes;
  return cell.sizeBytes;
}

/**
 * A whole line, or none of it. Never part of one.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THREE LINES, THREE RULES, AND EACH HAS ITS OWN REASON. This is the    │
 * │  mechanism the second and third share; the first deliberately does not.   │
 * │                                                                          │
 * │    NAME    ELLIPSISED. A truncated name still identifies its tile —       │
 * │            `Application Sup…` is the folder you were looking for — so     │
 * │            what survives the cut is worth more than the space it costs.   │
 * │                                                                          │
 * │    SIZE    DROPPED, because a truncated number is a WRONG number. `12.…`  │
 * │            is not a number and `1.2…` is one that is wrong by three       │
 * │            orders of magnitude, and this whole product is a claim about   │
 * │            numbers.                                                      │
 * │                                                                          │
 * │    EXTRA   DROPPED, because a truncated sentence is pure NOISE. `372      │
 * │            items, none ov…`, `1,438 items, non…`, `753 items, no…`, `69   │
 * │            items, n…`, `12 items, no…` — seven of them on the shipped     │
 * │            build [verified: launching 2026-08-17], every one of them a    │
 * │            line of grey text saying nothing a reader can use. A cut       │
 * │            sentence is not WRONG the way a cut number is; it is simply    │
 * │            not worth its row, and across a map it is most of why the      │
 * │            build reads busier than the mock at the same information       │
 * │            content. The count and the exact figure are both one hover     │
 * │            away in the rail.                                             │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Measured once per cell per width, inside the label cache — see `ensureLabel`.
 *
 * @param measure `ctx.measureText(s).width`, with THIS LINE'S FONT already set.
 *   The two callers pass different faces and the widths are not interchangeable.
 */
export function fitOrDrop(
  measure: (text: string) => number,
  text: string,
  maxWidth: number,
): string {
  if (text === '') return '';
  return measure(text) <= maxWidth ? text : '';
}

/**
 * The longest of several whole spellings that fits, or none of them.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ `fitOrDrop` ASKS ONE STRING AND THE THIRD LINE HAS MORE THAN ONE, │
 * │  WHICH IS WHY MOST OF THEM WERE NEVER DRAWN.                             │
 * │                                                                          │
 * │  `{n} items, none over {size}` is 26 to 28 characters, and the third      │
 * │  line is set in `--font-num` — MONOSPACE — at `LABEL_EXTRA_PX`, which     │
 * │  advances 6.7320 px per character `[verified: run 2026-08-23, headless    │
 * │  Chrome, the shipped `--font-num` stack — Space Mono, vendored]`. So the  │
 * │  sentence needs 175 to 188.5px of text width, which after `padForDepth`   │
 * │  is a tile about 205px wide — and `fitOrDrop` dropped it whole below      │
 * │  that.                                                                    │
 * │                                                                          │
 * │  ⚠️ THE ADVANCE WAS 6.6226 UNTIL THE SUITE-STYLE PASS, when user decision │
 * │  D1 replaced the `ui-monospace` stack's SF Mono with vendored Space Mono, │
 * │  a constant 1.65% wider. The widths in this paragraph are RE-DERIVED at   │
 * │  the new advance rather than scaled from the old ones — legitimate here   │
 * │  only because both faces are fixed-advance, so a character count times an │
 * │  advance IS the measurement.                                              │
 * │                                                                          │
 * │  ⚠️⚠️ THE CENSUS BELOW IS THE ONE THING THAT MAY NOT BE RE-DERIVED THAT   │
 * │  WAY, SO IT WAS RE-RUN. A tile count is a discrete re-choice of the       │
 * │  clause ladder per tile, not a width times a ratio, and scaling it would  │
 * │  be a different measurement wearing the same units. MEASURED on the       │
 * │  mock's own layout, at three real map boxes and Detail 3, at BOTH faces   │
 * │  — the retired column re-run rather than copied, because a replay that    │
 * │  cannot reproduce the old record is not entitled to publish a new one:    │
 * │                                                                          │
 * │                      tiles with a    drawn / DROPPED ON WIDTH             │
 * │      map box          third line    SF Mono      Space Mono               │
 * │      904 x 689             13        2 / 11       2 / 11                  │
 * │      1176 x 778            16        0 / 16       0 / 16                  │
 * │      1600 x 1000           37        5 / 32       4 / 33                  │
 * │                                                                          │
 * │  `[verified: run 2026-08-18 (SF Mono, reproduced exactly 2026-08-23) and  │
 * │  run 2026-08-23 (Space Mono)]`. The sentence the design mock puts on      │
 * │  four large tiles was reaching two of them.                               │
 * │                                                                          │
 * │  ⚠️ ONE CELL OF THAT TABLE MOVED WITH THE FACE AND FIVE DID NOT, WHICH    │
 * │  IS THE ARGUMENT FOR RE-RUNNING, MADE OUT LOUD. A uniform +1.65% predicts │
 * │  a uniform effect; the effect is one tile at one box, because every       │
 * │  other tile was already comfortably on one side of its own interior.      │
 * │  ⚠️ AND THE COUNTED POPULATION IS `node` AND `hidden` TILES, NOT folds —  │
 * │  a `'smaller'` tile's third line is a different mechanism (its clauses    │
 * │  fold into the NAME when `showSize` is false), and counting it here       │
 * │  would report a number the finding was never about. Gotcha 17's sixth     │
 * │  shape, named rather than left to be rediscovered by the next re-run.     │
 * │                                                                          │
 * │  ⚠️ IT IS NOT A GEOMETRY BUG AND NO `LABEL_MIN_HEIGHT_*` FIXES IT. The     │
 * │  height gate blocks 3, 8 and 5 of those tiles respectively, and every one │
 * │  of those is a `'rot-name'` tile — a mode that draws ONE line by design.  │
 * │  In `'name-size'` the third row fits wherever the second does. WIDTH is   │
 * │  the whole of it `[verified: run 2026-08-18]`.                            │
 * │                                                                          │
 * │  ⚠️ AND THE FIX IS THE ONE `fitComposedName` ALREADY MADE FOR THE NAME    │
 * │  LINE: this is COMPOSED COPY, written by `lib/scan-copy.ts` for this      │
 * │  rectangle, so it can be asked for a SHORTER SPELLING instead of being    │
 * │  cut or dropped. `{n} items` is 8 to 11 characters — 54 to 74px at Space  │
 * │  Mono's 6.7320, 53 to 73px at the SF Mono the census's first column was   │
 * │  taken at, and it fits every one of those tiles either way: the drop      │
 * │  count goes 11 -> 1, 16 -> 1 and 33 -> 0 at the shipped face (32 -> 0 at  │
 * │  SF Mono, the one cell the swap moved) `[verified: run 2026-08-18, re-run │
 * │  2026-08-23]`. ⚠️ THE POST-FIX COLUMN IS THE SAME AT BOTH FACES — 12, 15  │
 * │  and 37 drawn — which is the point of the shorter rung: it fits with so   │
 * │  much room to spare that a 1.65% wider face cannot reach it. The one      │
 * │  that stays silent at the two smaller boxes is the HIDDEN tile, whose     │
 * │  third line (`{n} folders unreadable`) has no shorter spelling — see      │
 * │  `labelExtra`.                                                            │
 * │                                                                          │
 * │  ⚠️ WHY THIS AND NOT `fitComposedName`. That function's last rung         │
 * │  TRUNCATES, because a tile with no name at all has nothing to say. The    │
 * │  third line is the one line this file has always been willing to lose     │
 * │  whole rather than cut — `fitOrDrop`'s EXTRA rule, and the seven          │
 * │  `372 items, none ov…` stubs that argument was written against. So the    │
 * │  rungs are `fitComposedName`'s and the last resort is `fitOrDrop`'s.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * @param measure `ctx.measureText(s).width`, with THIS LINE'S FONT already set.
 * @param forms LONGEST FIRST. Empty entries are skipped, so a caller may pass a
 *   fixed-shape pair with a hole in it — which is what every tile that has only
 *   one spelling of its third line does.
 */
export function fitLongestOrDrop(
  measure: (text: string) => number,
  forms: readonly string[],
  maxWidth: number,
): string {
  for (let i = 0; i < forms.length; i += 1) {
    const form = forms[i] ?? '';
    if (form === '') continue;
    if (measure(form) <= maxWidth) return form;
  }
  return '';
}

/**
 * The size line, or nothing.
 *
 * The name survives as the one the size line's argument is written at — see
 * `fitOrDrop`, which is this function generalised when the third line was given
 * the same rule for its own reason.
 *
 * @param measure `ctx.measureText(s).width`, with the SIZE FONT already set.
 */
export function sizeLineText(
  measure: (text: string) => number,
  text: string,
  maxWidth: number,
): string {
  return fitOrDrop(measure, text, maxWidth);
}

// --- labels ------------------------------------------------------------------

/**
 * The name line's size, when `--tm-label-size` cannot be read.
 *
 * ⚠️ A FALLBACK SINCE THE STYLE-REFERENCE PASS, NOT THE VALUE. `--tm-label-size`
 * and `--tm-label-weight` were declared and UNREAD for the whole redesign branch
 * — Gotcha 12 with the failure pointing the other way, a stylesheet stating a
 * decision nothing consumed while the canvas consumed a literal the stylesheet
 * could not see. `readTreemapPalette` reads both now and these two are what a run
 * with no stylesheet gets; the fallback-vs-tokens enumeration holds them equal as
 * text.
 *
 * ⚠️⚠️ AND THE GEOMETRY DOES NOT FOLLOW THE TOKEN, WHICH IS A LIMIT WORTH
 * STATING RATHER THAN A GAP. `labelBox` lays the lines out against the ENGINE's
 * `HEADER_HEIGHT_*`, which are constants in a package with no stylesheet, so a
 * token retuned upward would paint a bigger glyph into a strip the layout had
 * already reserved at 15. The gate is what stops that: the enumeration pins the
 * token to this constant, and a second row asserts the TOKEN itself still fits
 * `LABEL_PAD_TOP + size <= HEADER_HEIGHT_NAME_SIZE`. A drift is a red suite, not
 * a clipped descender.
 */
export const LABEL_NAME_PX = 15;
/**
 * The weight every semibold face on the canvas takes, when `--tm-label-weight`
 * cannot be read. The name, the compact name, the rotated name and the hidden
 * tile's verb are one decision — see `LabelFonts.action`.
 */
export const LABEL_NAME_WEIGHT = 600;
/**
 * The size line. Numeric face, one step down, so the name leads.
 *
 * ⚠️ AND IT IS DRAWN AT `LABEL_SECONDARY_ALPHA` RATHER THAN AT THE NAME'S,
 * WHICH IS THE OTHER HALF OF "ONE HEADLINE PER TILE". At equal weight a size
 * and a name shout equally, and the design review found the map's numbers
 * competing with the names a reader is scanning for. The size is a detail you
 * look AT once you have found the tile; the name is what you are looking for.
 */
export const LABEL_SIZE_PX = 12;
/** The read-through prefix. Two steps down from the name, and quieter still. */
export const LABEL_PREFIX_PX = 11;
/** The third line: a fold's largest item, or a closed tile's contents. */
export const LABEL_EXTRA_PX = 11;
/** The rotated name on a tall sliver. Small, because the tile is 16px wide. */
export const LABEL_ROT_PX = 11;

/** Top inset inside the header strip, before the name's cap height. */
export const LABEL_PAD_TOP = 6;
/** Baseline-to-baseline between the name and the size, with `textBaseline: 'top'`. */
export const LABEL_NAME_LINE_H = 18;
/** Prefix to name. */
export const LABEL_PREFIX_LINE_H = 14;
/** Size to the third line. */
export const LABEL_SIZE_LINE_H = 15;
/**
 * The rotated name's inset from the tile's bottom edge, and the FLOOR on its
 * inset from the left one.
 *
 * ⚠️⚠️ THE ARITHMETIC THAT JUSTIFIES IT IS `2 * PAD + GLYPH <= THE ENGINE'S
 * WIDTH GATE`, AND THAT INEQUALITY WAS FALSE FOR THE WHOLE BRANCH. It read
 * "three leaves 3 + 11 = 14 inside 16" — counting the pad on ONE side. A glyph
 * box needs clearance at both edges of the strip it runs down, so the
 * requirement is 3 + 11 + 3 = 17, and `LABEL_MIN_WIDTH_ROT` was 16: every
 * rotated name on the map was drawn one pixel wider than the space it had and
 * clipped, on precisely the tiles too narrow for anybody to notice which pixel
 * was missing.
 *
 * ⚠️ IT WAS ALSO "NOT `padForDepth`, and the difference is not a preference",
 * AND THAT ARGUMENT HAS EXPIRED RATHER THAN BEEN OVERTURNED. It ran: the child
 * pad is 8 to 12px, a `'rot-name'` tile can be 16px wide, so 12 + 11 would put
 * most of the name outside the tile. With the gate at 40 the child pad fits
 * (12 + 11 + 12 = 35), so the reason to keep a separate constant is no longer
 * that one — it is that the two answer different questions: `padForDepth` is
 * the room a parent leaves before its CHILDREN, and a `'rot-name'` tile draws
 * over its children by ruling. `labelBox` centres the glyph box in the strip
 * and uses this only as the floor that keeps it off both edges.
 *
 * The engine's gate is the authority and it is `LABEL_MIN_WIDTH_ROT`, IMPORTED
 * rather than restated — `ROT_NAME_MIN_WIDTH` below is this file's half of the
 * same claim, asserted against it by test rather than assumed.
 */
export const LABEL_ROT_PAD = 3;

/**
 * The narrowest strip this file will actually draw a rotated name into.
 *
 * ⚠️ A DERIVED FLOOR, NOT A SECOND OPINION ABOUT THE ENGINE'S. The engine
 * decides WHETHER a tile gets `'rot-name'`; this is the width at which the
 * renderer can honour that answer without clipping, and the two are kept in step
 * by a test asserting `ROT_NAME_MIN_WIDTH <= LABEL_MIN_WIDTH_ROT`. While that
 * holds, the guard in `labelBox` is unreachable and costs one comparison; the
 * day somebody lowers the engine's gate it starts drawing NOTHING rather than
 * drawing a stub, which is the same ruling `LABEL_MIN_WIDTH_NAME`'s 40 -> 88
 * move made for the horizontal case (a tile large enough to demand attention
 * and give none is worse than a silent one).
 */
export const ROT_NAME_MIN_WIDTH = LABEL_ROT_PAD * 2 + LABEL_ROT_PX;

/**
 * How loud a secondary line is, against its tile's own label ink.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ IT MULTIPLIES INTO THE INK'S OWN ALPHA, AND FOR FOUR PASSES NOBODY   │
 * │  MEASURED WHAT THAT PRODUCED. `paintLabel` sets `globalAlpha = dim × this`│
 * │  while `fillStyle` is already translucent, so at the shipped 0.62 with an │
 * │  ink at 0.6 a size line on a light tile painted at 0.372 — and failed the │
 * │  3:1 floor on EVERY fill in the palette, worst 1.95:1                     │
 * │  `[verified: run 2026-08-17]`. The number on the page and the number in   │
 * │  the source were two different quantities, which is why reading the       │
 * │  source never found it.                                                  │
 * │                                                                          │
 * │  IT WAS 0.82, AND 0.82 WAS THE ANSWER TO A FLOOR ON THE OLD PALETTE. With │
 * │  the ink at 1.00 (see `LABEL_INK_LIGHT_ALPHA`) it put the worst size line │
 * │  at 3.37:1 against a 3:1 gate — a margin of 0.37 bought by making the      │
 * │  number 82% as loud as the name it sits under.                            │
 * │                                                                          │
 * │  ⚠️⚠️ THE 2026-08-18 RULING ASKED FOR 0.70 HERE AND IT IS DECLINED, WITH   │
 * │  THE NUMBER THAT DECLINES IT. THERE ARE THREE INK RANKS, NOT TWO, AND     │
 * │  0.70 IS THE FLOOR OF THE WHOLE LADDER RATHER THAN A STEP INSIDE IT.      │
 * │                                                                          │
 * │  Swept over every surface the map can paint — ten branch fills, twelve    │
 * │  Kind states, `--tm-smaller`, and all twenty-three reachable fold grounds │
 * │  — the worst contrast white reaches is `[verified: run 2026-08-18]`:      │
 * │      0.82 -> 3.739     0.75 -> 3.386     0.70 -> 3.166                    │
 * │      0.66 -> 2.996     0.64 -> 2.901     0.62 -> 2.822                    │
 * │  So 3:1 is CROSSED between 0.70 and 0.66. Putting the size line at 0.70   │
 * │  leaves `LABEL_QUIET_ALPHA` — which must be quieter still — with nowhere  │
 * │  legal to stand, and the third rank collapses into the second.            │
 * │                                                                          │
 * │  ⚠️ AND COLLAPSING THEM RE-OPENS A CLOSED FINDING. The design review's     │
 * │  fourth cause was "sizes shouting as loudly as names"; the answer was a   │
 * │  LADDER — name, then quantity, then context. Two ranks drawn at one alpha │
 * │  is that finding coming back one rung lower down.                        │
 * │                                                                          │
 * │  ⚠️ SO THE RULING'S NUMBER IS ADOPTED WHERE IT FITS: 0.70 IS NOW           │
 * │  `LABEL_QUIET_ALPHA` (was 0.75), the rank that had headroom. The ladder   │
 * │  is 1.00 / 0.82 / 0.70, every rung clears 3:1, and the ruling's principle │
 * │  — "exactly one element at full contrast; numbers are always the quieter" │
 * │  — holds with a WIDER gap between the ranks than it had before.          │
 * │                                                                          │
 * │  ⚠️ IT IS STILL THE ONLY MULTIPLICATION LEFT, AND IT SURVIVES BECAUSE THE  │
 * │  INK IS NOW 1.00 BY CONSTRUCTION. `dim × this` where the ink is a         │
 * │  constant 1.00 is `this`. If anything ever makes the ink translucent      │
 * │  again, this becomes a nested alpha and the 0.372 defect above is back.   │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const LABEL_SECONDARY_ALPHA = 0.82;
/**
 * The prefix line and the rotated name: context rather than content.
 *
 * ⚠️ 0.70 SINCE THE 2026-08-18 RULING, AND IT IS THE RULING'S OWN NUMBER LANDED
 * ON THE RANK THAT HAD ROOM FOR IT — see `LABEL_SECONDARY_ALPHA`, which carries
 * the sweep and the reason the size line did not take it.
 *
 * ⚠️ THE MARGIN IS +0.166 AND IT IS THE THINNEST ON THE LADDER, WHICH IS WHY THE
 * SWEEP IS WRITTEN OUT RATHER THAN SUMMARISED. 0.70 puts the worst quiet line at
 * 3.166:1 against a 3:1 gate; 0.66 is 2.996 and fails. There is no lower value,
 * so this rung cannot be made quieter without moving the palette again
 * `[verified: run 2026-08-18]`.
 *
 * ⚠️ IT WAS 0.75 AND THE GAP TO THE RANK ABOVE WAS 0.07. It is now 0.12, so the
 * two ranks are further apart than the pass that argued for two ranks achieved
 * — the darker palette is what paid for that, not a retune.
 */
export const LABEL_QUIET_ALPHA = 0.7;

/** The ellipsis a truncated label ends in. U+2026, one glyph, never three dots. */
export const ELLIPSIS = '…';

/** Is this UTF-16 unit the HIGH half of a surrogate pair? */
function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

/** Is this UTF-16 unit the LOW half of one? */
function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * The longest prefix of `text` that fits `maxWidth`, ellipsised if it had to cut.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS REPLACES `fillText`'s `maxWidth` ARGUMENT, WHICH CONDENSED       │
 * │  RATHER THAN TRUNCATED — AND CONDENSING WAS THE WRONG TRADE.              │
 * │                                                                          │
 * │  The old note here argued that truncating "needs a `measureText` per      │
 * │  candidate prefix, which is a binary search per label in a loop that runs │
 * │  over every labelled tile on a repaint". The premise was right and the    │
 * │  conclusion was wrong: the search does not belong in the repaint. A       │
 * │  label's available width changes when the MAP or the WELL changes and at  │
 * │  no other time, so the answer is cached beside the fill (see              │
 * │  `ensureLabel`) and a filter keystroke — which repaints the whole base —  │
 * │  measures nothing at all.                                                │
 * │                                                                          │
 * │  What condensing actually cost: a long name in a narrow tile was squashed │
 * │  horizontally until it fitted, at any ratio, so a 40-character folder in  │
 * │  a 90px tile rendered as an unreadable smear that still claimed to be its │
 * │  full name. An ellipsis says "there is more of this name" in the one way  │
 * │  a reader already knows how to read.                                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE SEARCH IS OVER UTF-16 CODE UNITS AND THE RESULT IS THE `slice` OF ONE.
 * A file name can end a prefix in the middle of a surrogate pair, which renders
 * as a replacement character. Guarded below by stepping off a lone high
 * surrogate — the alternative, iterating by code point, would make the search
 * linear in the string rather than logarithmic for a case that is one character
 * wide.
 *
 * @param measure `ctx.measureText(s).width`, with the FONT ALREADY SET. Injected
 *   so the search is checkable without a canvas.
 * @returns `text` unchanged when it fits, a prefix plus `…` when it does not,
 *   and `''` when not even `…` fits — a tile that narrow says nothing rather
 *   than printing a lone ellipsis nobody can act on.
 */
export function truncateToWidth(
  measure: (text: string) => number,
  text: string,
  maxWidth: number,
): string {
  if (text === '') return '';
  if (!(maxWidth > 0)) return '';
  if (measure(text) <= maxWidth) return text;
  if (measure(ELLIPSIS) > maxWidth) return '';

  // Invariant: `low` always fits, `high` never does. `low` starts at 0 because
  // the bare ellipsis was just proved to fit.
  let low = 0;
  let high = text.length;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (measure(text.slice(0, mid) + ELLIPSIS) <= maxWidth) low = mid;
    else high = mid;
  }

  // A prefix must not end on the high half of a surrogate pair.
  let cut = low;
  if (cut > 0 && isHighSurrogate(text.charCodeAt(cut - 1))) cut -= 1;
  return text.slice(0, cut) + ELLIPSIS;
}

/**
 * `text` with `keep` code units retained, half from each end, around an ellipsis.
 *
 * Split ceiling-first so an odd budget favours the HEAD, which is where a name
 * usually begins to differ from its siblings.
 */
function elideAt(text: string, keep: number): string {
  if (keep <= 0) return ELLIPSIS;

  let headLen = keep - (keep >> 1);
  let tailLen = keep >> 1;

  // ⚠️ BOTH ENDS, AND THE SECOND ONE IS THE HALF `truncateToWidth` NEVER NEEDED.
  // A head that stops on a high surrogate and a TAIL that starts on a low one
  // are two different ways to split a pair, and a middle elision makes both
  // reachable on the same string. Each renders as a replacement character.
  if (headLen > 0 && isHighSurrogate(text.charCodeAt(headLen - 1))) headLen -= 1;
  let tailStart = text.length - tailLen;
  if (tailLen > 0 && isLowSurrogate(text.charCodeAt(tailStart))) {
    tailStart += 1;
    tailLen -= 1;
  }

  return text.slice(0, headLen) + ELLIPSIS + (tailLen > 0 ? text.slice(tailStart) : '');
}

/**
 * `text` cut from the MIDDLE to fit `maxWidth`, keeping both ends.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ FOR THE LINES WHOSE LAST CHARACTERS CARRY AS MUCH AS THEIR FIRST, AND │
 * │  THERE ARE EXACTLY TWO OF THEM.                                          │
 * │                                                                          │
 * │  A PREFIX is a chain: `Users › alex › Library ›`. Cutting from the end   │
 * │  keeps the outermost folders — the ones every tile on the map shares —    │
 * │  and throws away the link nearest the tile, which is the informative one. │
 * │  `Users › … › Library ›` keeps both.                                     │
 * │                                                                          │
 * │  A COMPACT NAME is a file name, and a file name ends in an extension.     │
 * │  `IMG_20240103_final…` and `IMG_20240103_fin…mov` cost the same pixels    │
 * │  and the second one says what the thing is.                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * The same binary search and the same cost as `truncateToWidth`, over the
 * number of code units KEPT rather than the length of a prefix. Cached in the
 * same place, for the same reason.
 */
export function middleElide(
  measure: (text: string) => number,
  text: string,
  maxWidth: number,
): string {
  if (text === '') return '';
  if (!(maxWidth > 0)) return '';
  if (measure(text) <= maxWidth) return text;
  if (measure(ELLIPSIS) > maxWidth) return '';

  // Invariant: `low` always fits, `high` never does. `low` starts at 0 because
  // the bare ellipsis was just proved to fit; `high` is the full length, which
  // was just proved not to.
  let low = 0;
  let high = text.length;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (measure(elideAt(text, mid)) <= maxWidth) low = mid;
    else high = mid;
  }
  return elideAt(text, low);
}

/**
 * The prefix line, at the longest length of chain that actually FITS.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ `labelPrefix` NEVER CUT A NAME IN HALF AND THE DRAWN LINE DID IT      │
 * │  ANYWAY, BECAUSE THE FIT HAPPENED AFTERWARDS AND IN A DIFFERENT UNIT.     │
 * │                                                                          │
 * │  `labelPrefix` builds a chain of WHOLE links and drops whole ones off the │
 * │  front. Its output then went through `middleElide`, which knows nothing   │
 * │  about links and cuts from the middle of the composed string — so a       │
 * │  perfectly ordinary two-link chain came out                              │
 * │  `… › models › l…io-community ›` [verified: launching], with             │
 * │  `sample-community` cut to `l…io-community`. That is the exact          │
 * │  complaint the box on `labelPrefix` says it fixed, arriving one step      │
 * │  later in the pipeline: the composer's guarantee was real and nothing     │
 * │  carried it as far as the pixels.                                        │
 * │                                                                          │
 * │  So the LADDER is measured, longest first, the same shape                │
 * │  `fitComposedName` uses for composed copy — two links, then one, and the │
 * │  first that fits is drawn. Dropping a link is a shorter TRUE line;       │
 * │  eliding one is a shorter false one, and the fitter now has the chain in │
 * │  its hand rather than a finished string it can only cut.                 │
 * │                                                                          │
 * │  ⚠️ THE LAST RUNG STILL ELIDES, AND IT ELIDES ONE NAME RATHER THAN THE     │
 * │  LINE. A single link too wide for the tile has no shorter true form, so   │
 * │  something has to give; what gives is that ONE name, inside the chain's   │
 * │  punctuation, leaving the `…` marker and the trailer whole so the line    │
 * │  still reads as a chain. `middleElide`'s argument holds within a name —   │
 * │  it was only ever wrong ACROSS them.                                     │
 * │                                                                          │
 * │  ⚠️ AND IT DOES NOT FALL BACK TO `''`. The layout has already reserved     │
 * │  56px for three lines by the time this is asked (`HEADER_HEIGHT_PREFIX`,  │
 * │  and see the note at the `labelMode` call), so an empty prefix is not a   │
 * │  tidier tile — it is the band of unexplained emptiness that comment       │
 * │  exists to prevent. Silence is reached only when not even `…` fits,       │
 * │  which is `elideAt`'s own floor.                                         │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * @param measure `ctx.measureText(s).width`, with THE PREFIX FACE already set.
 */
export function fitPrefix(
  measure: (text: string) => number,
  cell: {
    readonly kind: string;
    readonly name: string;
    readonly hoistedNames?: readonly string[];
  },
  maxWidth: number,
): string {
  const links = prefixLinks(cell);
  if (links.length === 0) return '';
  if (!(maxWidth > 0)) return '';

  const widest = links.length < HOIST_MAX_DRAWN_LINKS ? links.length : HOIST_MAX_DRAWN_LINKS;
  for (let keep = widest; keep >= 1; keep -= 1) {
    const line = composePrefix(links, keep);
    if (measure(line) <= maxWidth) return line;
  }
  return elideInnermostLink(measure, links, maxWidth);
}

/**
 * The innermost link alone, middle-elided INSIDE the chain's punctuation.
 *
 * The same binary search as `middleElide`, over the code units kept of that one
 * name — but every candidate is measured as the WHOLE composed line, so the
 * marker and the trailer are paid for exactly rather than estimated. Text width
 * is not additive across a join, and subtracting the punctuation's width from
 * the budget would be an approximation in the one place this file has already
 * been bitten for measuring a different quantity from the one it promises
 * (Gotcha 14).
 */
function elideInnermostLink(
  measure: (text: string) => number,
  links: readonly string[],
  maxWidth: number,
): string {
  const name = links[links.length - 1] ?? '';
  const marker = links.length > 1 ? ELLIPSIS + HOIST_SEPARATOR : '';
  const compose = (keep: number): string => marker + elideAt(name, keep) + HOIST_TRAILER;

  // `keep = 0` is the bare ellipsis. Not even that fits, so the tile says
  // nothing — `truncateToWidth`'s floor, for its reason.
  if (measure(compose(0)) > maxWidth) return '';

  // Invariant: `low` always fits, `high` never does. `high` is the full name,
  // which the caller's last rung already proved too wide.
  let low = 0;
  let high = name.length;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (measure(compose(mid)) <= maxWidth) low = mid;
    else high = mid;
  }
  return compose(low);
}

/**
 * The name line for a tile whose label is COMPOSED COPY rather than a file name.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ COMPOSED COPY IS SHORTENED. A NAME IS ELIDED. THEY ARE NOT THE SAME    │
 * │  QUESTION AND THE MAP HAS BEEN ANSWERING BOTH THE SAME WAY.               │
 * │                                                                          │
 * │  An ellipsis is a promise that the missing characters exist somewhere —   │
 * │  `Application Sup…` is a folder the reader can go and find, and           │
 * │  `IMG_2024…mov` keeps the extension that says what it is. That is why     │
 * │  `middleElide` exists and why it is right for a file name.                │
 * │                                                                          │
 * │  This product also writes SENTENCES onto tiles, and a sentence cut the    │
 * │  same way is not a shorter sentence — it is a wrong one. The shipped      │
 * │  build printed `108 …ems` for `108 smaller items`                        │
 * │  [verified: launching 2026-08-17]: three characters of "items", middle-   │
 * │  elided as though "ems" identified anything. Nobody wrote that string;    │
 * │  `lib/scan-copy.ts` did, and a composer that owns its own words can be    │
 * │  asked for SHORTER ONES instead of having its output cut.                 │
 * │                                                                          │
 * │  So the forms arrive longest-first and the first that fits is printed.    │
 * │  Truncation is the last resort and it is a PREFIX cut, never a middle     │
 * │  one: the front of composed copy is where its subject is.                 │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * It is the same rule `fitOrDrop` states for the size and third lines — a whole
 * clause or none of it — and since the visual-target pass it is the same rule
 * ALL THE WAY DOWN.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ RUNG 5 USED TO TRUNCATE, AND THE ARGUMENT FOR THAT IS KEPT BECAUSE   │
 * │  IT IS RIGHT ABOUT A NAME AND WRONG ABOUT THIS FUNCTION'S CALLERS.        │
 * │                                                                          │
 * │  It read: "reaching the line that cannot be dropped, because a tile with  │
 * │  no name at all is a rectangle with nothing to say." True of a NODE —     │
 * │  which is why `Application Sup…` is still the folder you were looking     │
 * │  for. But no node comes through here: `ensureLabel` branches on           │
 * │  `cell.kind === 'node'` and sends those to `middleElide` or               │
 * │  `truncateToWidth`. EVERY caller of this function is a SYNTHETIC tile,    │
 * │  whose name is a sentence this app wrote about a quantity — and a cut     │
 * │  sentence is not a shorter sentence, it is noise. That is the whole of    │
 * │  `fitOrDrop`'s EXTRA rule, arriving at the one line that had been exempt  │
 * │  from it.                                                                │
 * │                                                                          │
 * │  AND A SYNTHETIC IS NOT A RECTANGLE WITH NOTHING TO SAY WHEN ITS NAME IS  │
 * │  GONE. It keeps its dot lattice or its hatch — which is what says "fold"  │
 * │  and "blocked" — and in the two-line modes it keeps its size line, which  │
 * │  is the number the sentence was about. The rail enumerates it either way. │
 * │                                                                          │
 * │  ⚠️ IT BECAME REACHABLE IN THE SAME COMMIT THAT MADE IT NECESSARY. `+108` │
 * │  (`foldTitleTiny`, deleted by pin 14) fits anywhere, so while it was the  │
 * │  last rung the ladder never ran out on a fold and rung 5 was effectively  │
 * │  dead. Without it, an 88–100px fold has no whole spelling that fits and   │
 * │  the old rung 5 would have printed `65 smal…` — the exact defect this     │
 * │  function was written to end, coming back through its own floor.          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * The ladder, longest first:
 *
 *   1. `head` and every clause
 *   2. …one fewer clause, down to
 *   3. `head` alone
 *   4. each of `fallbacks` in turn — the same thing said with fewer words,
 *      wherever a composer has shorter spellings of it
 *   5. `''` — nothing at all, which is the rung nobody wants
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ RUNG 4 IS A LADDER RATHER THAN A SINGLE STEP, AND IT USED TO BE ONE    │
 * │  STEP THAT MOST TILES COULD NOT TAKE.                                     │
 * │                                                                          │
 * │  The only composer with a second spelling was the fold's, and only where  │
 * │  it had a CONTEXT clause to drop. A plain `108 smaller items` — every     │
 * │  fold on every map that does not explode — had the same string at rungs 3 │
 * │  and 4, so the ladder ended at its first rung and rung 5 fired on an      │
 * │  ordinary tile: the shipped build drew `108 small…` [verified:            │
 * │  launching]. The rungs were right; there was nothing standing on two of   │
 * │  them. `lib/scan-copy.ts` now writes `108 smaller` and `+108`, so the     │
 * │  fold gets down to a tile's width by SAYING LESS the whole way rather     │
 * │  than by being cut at the end.                                           │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ CLAUSES GO FROM THE END, IN THE TILE'S OWN ROW ORDER. The alternative —
 * keeping whichever clause somebody judges most useful — makes the tile's
 * sentence depend on its width in a way a reader cannot predict, and the reader
 * is comparing it against every other tile on the map, which prints its name,
 * then its size, then its detail, in that order, every time.
 *
 * @param head The name. Printed whole or not at all, like every other rung.
 * @param clauses Joined with `lib/scan-copy.ts`'s separator. Empty entries cost
 *   nothing, so a caller may pass a fixed-shape list with holes.
 * @param fallbacks Shorter spellings of `head`, LONGEST FIRST. Empty entries
 *   are skipped, so a caller may pass a fixed-shape list with holes.
 * @param measure `ctx.measureText(s).width`, with THIS LINE'S FONT already set.
 */
export function fitComposedName(
  measure: (text: string) => number,
  head: string,
  clauses: readonly string[],
  fallbacks: readonly string[],
  maxWidth: number,
): string {
  for (let n = clauses.length; n > 0; n -= 1) {
    let line = head;
    for (let i = 0; i < n; i += 1) {
      const clause = clauses[i] ?? '';
      if (clause !== '') line += ` ${SEPARATOR} ${clause}`;
    }
    // Every clause in this run was empty, so the line IS the head and the rung
    // below measures it.
    if (line === head) continue;
    if (measure(line) <= maxWidth) return line;
  }
  if (head !== '' && measure(head) <= maxWidth) return head;

  for (let i = 0; i < fallbacks.length; i += 1) {
    const fallback = fallbacks[i] ?? '';
    if (fallback === '') continue;
    if (measure(fallback) <= maxWidth) return fallback;
  }
  // ⚠️ NOTHING, AND NOT THE SHORTEST RUNG CUT DOWN. See the block above: every
  // caller is a synthetic tile whose name is a sentence, and a cut sentence is
  // noise rather than a shorter sentence. `truncateToWidth` is still what a
  // NODE's name gets, one branch up in `ensureLabel`.
  return '';
}

/**
 * The name line's shorter forms, longest first, or empty.
 *
 * The one composer with more than one form is the fold's, and it has up to two
 * below its head: `foldContextTitle` adds `in Users` so an exploded root's two
 * folds are not the same sentence twice; `foldTitle` is the same fold without
 * that clause; `foldTitleShort` drops the noun. Every spelling is
 * `lib/scan-copy.ts`'s own — this file picks between them and writes none of
 * them.
 *
 * ⚠️ THERE WAS A THIRD RUNG AND IT WAS `+108`. `Visual target.dc.html` pin 14
 * (user decision, 2026-08-18) rules that a fold says `{n} smaller items` and
 * never a bare count with a mark on it, so `foldTitleTiny` is deleted — the
 * argument for it is kept whole at the hole it left in `lib/scan-copy.ts`. It
 * was also what kept `fitComposedName` from ever reaching its truncation on a
 * fold, which is why that function's last resort moved in the same commit.
 *
 * ⚠️ A RUNG THAT EQUALS THE ONE ABOVE IT IS NOT OFFERED. `fitComposedName`
 * measures each in turn, and a duplicate costs a measurement to learn what the
 * previous rung already proved — which is how a plain fold came to have a
 * one-rung ladder that looked like a two-rung one.
 */
export function altLeafNames(cell: {
  readonly kind: string;
  readonly foldedCount: number;
  readonly contextName?: string;
}): readonly string[] {
  if (cell.kind !== 'smaller') return NO_ALTS;

  const out: string[] = [];
  // The context clause dropped, where there was one to drop. Absent it, this
  // IS the head and offering it again would be a rung that cannot move.
  const full = foldTitle(cell.foldedCount);
  if (foldContextTitle(cell.foldedCount, cell.contextName) !== full) out.push(full);
  // The noun dropped, then everything but the count. Both are `lib/scan-copy`'s
  // words; the guards are because the residual has no count to print and so no
  // narrowest form at all.
  const short = foldTitleShort(cell.foldedCount);
  if (short !== '' && short !== full) out.push(short);
  return out;
}

/** No second spelling. A shared empty, for the tiles that are most of the map. */
const NO_ALTS: readonly string[] = [];

/**
 * Whether a tile folds its other lines into its name line when it has no room
 * for them separately.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE HIDDEN TILE, AND ONLY IT, AND THE REASON IS A MEASUREMENT.        │
 * │                                                                          │
 * │  `'rot-name'` prints ONE line. On the window launch QA ran the hidden     │
 * │  tile was 76.9 x 250.9px [verified: launching 2026-08-17] — too narrow    │
 * │  for a horizontal name (`LABEL_MIN_WIDTH` 88) and tall enough for a       │
 * │  rotated one (`LABEL_MIN_HEIGHT_ROT` 88) — so the tile the design review  │
 * │  credited with four lines drew the words `hidden space` and stopped: no   │
 * │  size, no `{n} folders unreadable`, no `Grant access`. It had 245px of    │
 * │  LENGTH and no width, and one line is a budget rather than a sentence     │
 * │  limit.                                                                   │
 * │                                                                          │
 * │  A rotated NODE gets nothing of the kind. Its name is a file name, its    │
 * │  size is a number the design review found shouting as loudly as the       │
 * │  names, and its rotated line is "annotating a region, not labelling a     │
 * │  rectangle" (`labelBox`). This tile's label is COMPOSED COPY — every word │
 * │  of it written by `lib/scan-copy.ts` for this rectangle — so it can be    │
 * │  re-composed for the room it has, which a user's file name cannot.       │
 * │                                                                          │
 * │  ⚠️ `Grant access` IS DELIBERATELY NOT A CLAUSE. It is the one thing on   │
 * │  this canvas a reader can press and it is drawn in `--accent` for exactly │
 * │  that reason (`labelAction`); folded into a grey rotated sentence at      │
 * │  `LABEL_QUIET_ALPHA` it would read as prose and invite nothing. A hidden  │
 * │  tile too narrow for its own fourth line does not offer the route ON THE  │
 * │  CANVAS — the docked band does, unconditionally at every root (ruling     │
 * │  12), with a real focusable button on it, and ⌘, opens the same panel.   │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function foldsLinesIntoName(cell: { readonly kind: string }): boolean {
  return cell.kind === 'hidden';
}

/**
 * Where a tile's label lines go. All coordinates are WELL pixels.
 *
 * ⚠️ FOUR LINES RATHER THAN TWO, AND NOT ALL OF THEM ON THE SAME TILE. The
 * booleans are the geometry's answer; the caller supplies the text, and an
 * empty string is skipped whatever the box says.
 */
export interface LabelBox {
  /** Which of the five the layout chose. `paintLabel` branches on it. */
  readonly mode: LabelMode;
  /** The left edge of every horizontal line, and the rotated line's origin. */
  readonly nameX: number;
  /** `'rot-name'` only: the BOTTOM the rotated name runs upward from. */
  readonly rotBaseY: number;
  readonly prefixY: number;
  readonly nameY: number;
  readonly sizeY: number;
  readonly extraY: number;
  /**
   * The FIFTH line, and only the hidden tile has one. See `labelAction`.
   *
   * ⚠️ NO TILE CARRIES BOTH A PREFIX AND AN ACTION, so the five rows are at
   * most four deep on any real tile: a prefix belongs to a read-through
   * `'node'` and an action belongs to `'hidden'`, and `hasHoistPrefix` is false
   * on everything that is not a node.
   */
  readonly actionY: number;
  /**
   * The width the text is allowed. What the elision is asked about.
   *
   * ⚠️ IN `'rot-name'` IT IS THE TILE'S HEIGHT, not its width, because the line
   * runs down the tile. Measuring it against the width would let a 16px sliver
   * print two characters of a name it has 300px of room for.
   */
  readonly maxWidth: number;
  /** The name's type size: `LABEL_NAME_PX_COMPACT` in `'name'`, else `LABEL_NAME_PX`. */
  readonly namePx: number;
  readonly showPrefix: boolean;
  readonly showSize: boolean;
  readonly showExtra: boolean;
  readonly showAction: boolean;
}

/**
 * Place a tile's label inside the room the LAYOUT left it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE HEADER IS NOT THIS FILE'S TO CHOOSE. `layoutTreemap` already      │
 * │  inset every child by `headerHeight(labelMode(w, h, hasPrefix))` before   │
 * │  laying it, so the strip this draws into is space the engine SET ASIDE. A │
 * │  renderer that decided its own header would either paint over the first   │
 * │  row of children or leave a band of unexplained emptiness at the top of   │
 * │  every folder — and the two are indistinguishable from a screenshot,      │
 * │  which is why the constants are injected rather than respelled.          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EXCEPT ON A TILE WITH NO INTERIOR, WHERE THE WHOLE HEIGHT IS THE      │
 * │  LABEL'S — AND THAT IS WHAT PAYS FOR THE THIRD LINE.                     │
 * │                                                                          │
 * │  The header exists to protect CHILDREN. A leaf has none: a fold is never  │
 * │  laid into, a file has nothing inside it, and a closed folder is one the  │
 * │  layout stopped at. The engine says so itself where `'name'` reserves     │
 * │  exactly its own 20px threshold — "the tile is left with `ih <= 0`, so    │
 * │  the existing inner-rect gate emits nothing, the tile draws as a labelled │
 * │  leaf". There is nothing to paint over, so a fold's `largest …` line and  │
 * │  a closed tile's `{n} items` line fit where the header alone would refuse │
 * │  them.                                                                   │
 * │                                                                          │
 * │  A CONTAINER is still capped at the header, exactly as before. That is    │
 * │  the invariant, and `isLeaf` is the only thing that lifts it.            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * `null` when the tile says nothing, or when the padding has eaten the whole
 * width.
 *
 * @param header `headerHeight(mode)`, injected.
 * @param pad `padForDepth(depth)`, injected.
 * @param isLeaf Whether the map draws anything inside this tile. From
 *   `leafFlags`, the same flag the leaf FILL is chosen with.
 */
export function labelBox(
  x: number,
  y: number,
  w: number,
  h: number,
  mode: LabelMode,
  header: number,
  pad: number,
  isLeaf: boolean = false,
): LabelBox | null {
  if (mode === 'none') return null;

  if (mode === 'rot-name') {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE ENGINE RESERVES NO HEADER HERE AND THE CHILDREN GET THE FULL │
    // │  BOX, SO THIS LINE IS DRAWN OVER THE FIRST CHILD'S EDGE. That is the │
    // │  ruling rather than an accident: a tile 16px wide has no interior    │
    // │  worth protecting — whatever is laid inside it is a sliver of a      │
    // │  sliver — and the alternative is a tall column of the map that says  │
    // │  nothing at all, which is precisely the silence this mode exists to  │
    // │  end. The name is drawn quiet (`LABEL_QUIET_ALPHA`) for the same     │
    // │  reason: it is annotating a region, not labelling a rectangle.       │
    // └─────────────────────────────────────────────────────────────────────┘
    const maxWidth = h - LABEL_ROT_PAD * 2;
    // ⚠️ THE WIDTH TEST IS `>= ROT_NAME_MIN_WIDTH`, NOT `> LABEL_ROT_PAD`, AND
    // THE OLD ONE IS WHY THE MAP DREW CLIPPED NAMES. `w - 3 > 0` asks whether
    // there is room for the INSET; what has to fit is the inset, the 11px glyph
    // box and the inset on the far side. See `ROT_NAME_MIN_WIDTH`: while the
    // engine's gate is at or above it this never fires, and if it ever does the
    // tile is silent rather than illegible.
    if (!(maxWidth > 0) || !(w >= ROT_NAME_MIN_WIDTH)) return null;
    return {
      mode,
      // ⚠️ CENTRED IN THE STRIP, WITH THE PAD AS A FLOOR RATHER THAN AS THE
      // POSITION, AND THE ENGINE'S 16 -> 40 IS WHAT MADE THAT NECESSARY. At 16
      // the glyph box filled the tile and `x + 3` was the only place it could
      // go. A `'rot-name'` tile is now 40 to 87px wide — 40 because that is
      // `SLIVER_MIN_PX`, 87 because at 88 it takes its name horizontally — so a
      // fixed 3px inset would run an 11px name down the extreme left edge of a
      // tile with up to 76px of empty space beside it, reading as a label that
      // had come off its rectangle. The `max` keeps the old behaviour at the
      // narrowest legal width and never lets the glyph touch an edge.
      nameX: x + Math.max(LABEL_ROT_PAD, Math.round((w - LABEL_ROT_PX) / 2)),
      rotBaseY: y + h - LABEL_ROT_PAD,
      prefixY: 0,
      nameY: 0,
      sizeY: 0,
      extraY: 0,
      actionY: 0,
      maxWidth,
      namePx: LABEL_ROT_PX,
      showPrefix: false,
      showSize: false,
      showExtra: false,
      showAction: false,
    };
  }

  const maxWidth = w - pad * 2;
  if (!(maxWidth > 0)) return null;

  const limit = y + (isLeaf ? h : header);

  const showPrefix = mode === 'prefix-name-size';
  const prefixY = y + LABEL_PAD_TOP;
  const namePx = mode === 'name' ? LABEL_NAME_PX_COMPACT : LABEL_NAME_PX;

  // ⚠️ THE COMPACT LINE IS CENTRED IN ITS STRIP RATHER THAN PADDED INTO IT.
  // `'name'` reserves exactly 20px and draws a 13px line, so a 6px pad would
  // leave 1px under the glyphs and 6 above them — a label visibly stuck to the
  // top of a strip a reader sees as the whole tile. Centred is 3 or 4.
  const nameY =
    mode === 'name'
      ? y + Math.max(0, Math.round((header - namePx) / 2))
      : showPrefix
        ? prefixY + LABEL_PREFIX_LINE_H
        : prefixY;

  const sizeY = nameY + LABEL_NAME_LINE_H;
  const extraY = sizeY + LABEL_SIZE_LINE_H;
  const actionY = extraY + LABEL_SIZE_LINE_H;

  const showSize =
    (mode === 'name-size' || mode === 'prefix-name-size') && sizeY + LABEL_SIZE_PX <= limit;
  const showExtra = showSize && extraY + LABEL_EXTRA_PX <= limit;
  // ⚠️ GEOMETRY ONLY, LIKE THE OTHER THREE. Whether there IS an action is
  // `labelAction`'s question and the caller's string; this says whether a fifth
  // row fits under the fourth. An empty string is skipped whatever this says,
  // which is the contract stated at `LabelBox`.
  const showAction = showExtra && actionY + LABEL_EXTRA_PX <= limit;

  return {
    mode,
    nameX: x + pad,
    rotBaseY: 0,
    prefixY,
    nameY,
    sizeY,
    extraY,
    actionY,
    maxWidth,
    namePx,
    showPrefix,
    showSize,
    showExtra,
    showAction,
  };
}

/**
 * The canvas state a label writes.
 *
 * A `CanvasRenderingContext2D` satisfies it; a recorder in
 * `renderer-treemap.test.ts` satisfies it too, which is the point — see
 * `paintLabel`.
 *
 * ⚠️ `globalAlpha` AND THE TRANSFORM PAIR ARE HERE BECAUSE TWO DECISIONS NEED
 * THEM, AND BOTH ARE DECISIONS RATHER THAN DRAWING. The secondary lines are
 * quieter than the name by a FRACTION of whatever the tile's dim already is —
 * multiplying is the only way to keep both true at once — and the rotated name
 * is a transform. Neither can be pre-baked into the ink string: the ink is an
 * `rgb(… / a)` string, which `withAlpha` cannot compose further.
 *
 * ⚠️⚠️ AND THE MULTIPLICATION IS THE ARITHMETIC THAT HID THE PALETTE'S LARGEST
 * DEFECT FOR FOUR PASSES. `globalAlpha` multiplies the ink's OWN alpha, so the
 * effective alpha of a light size line was `LABEL_INK_LIGHT_ALPHA ×
 * LABEL_SECONDARY_ALPHA` and not the second number alone. Any test about how
 * loud a line is has to derive it that way — asserting the constant is asserting
 * a quantity the canvas never uses.
 */
export interface LabelSink {
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  globalAlpha: number;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
}

/**
 * What a paint pass remembers about `ctx.font`, and NOTHING ELSE.
 *
 * One object per VIEW rather than per pass, so the provisional map's 60 Hz ease
 * allocates nothing. `pen.font = ''` at the start of a pass is the reset.
 */
export interface FontPen {
  font: string;
}

/**
 * The five faces a label pass can need, built ONCE per pass.
 *
 * ⚠️ AN OBJECT PER PASS AND NEVER PER TILE. Assigning `ctx.font` reparses a CSS
 * shorthand; BUILDING the shorthand as well, four thousand times, is a template
 * string per tile in the one loop that is already the most expensive thing this
 * view does. `paintProvisional` runs this loop on every frame of a scan, where
 * the criterion is a flat heap.
 */
export interface LabelFonts {
  readonly prefix: string;
  readonly name: string;
  readonly nameCompact: string;
  readonly rot: string;
  readonly size: string;
  readonly extra: string;
  /**
   * `Grant access`. The UI face at the third line's size, and SEMIBOLD.
   *
   * ⚠️ THE UI FAMILY, NOT THE NUMERIC ONE, and the difference is what the two
   * families mean here: `--font-num` is "this is a measurement" and every byte
   * count in the product wears it. A verb is not a measurement. The weight is
   * the name line's, because this is the second thing on the tile a reader is
   * meant to act on rather than the third thing they are meant to read.
   */
  readonly action: string;
}

/**
 * Build the six faces from a palette's two families, its label size and its
 * label weight.
 *
 * ⚠️ THE SIZE AND WEIGHT ARE PARAMETERS RATHER THAN LITERALS BECAUSE THEY ARE
 * TOKENS — `--tm-label-size` and `--tm-label-weight`, read in
 * `readTreemapPalette`. They are REQUIRED rather than defaulted: a default here
 * would be a second copy of the fallback that fires on any call site that forgot
 * to pass them, which is the one place a token read can be lost with no test
 * able to see it.
 *
 * ⚠️ `LABEL_NAME_PX_COMPACT` IS THE ENGINE'S AND STAYS IMPORTED. It is not a
 * second opinion about the name's size: `HEADER_HEIGHT_NAME` reserves 20px and
 * `6 + 13 = 19` is what fits inside it, so the constraint belongs to whoever
 * owns the header height. The token sizes the FULL name and nothing else.
 */
export function labelFonts(
  fontUi: string,
  fontNum: string,
  namePx: number,
  weight: number,
): LabelFonts {
  return {
    // ⚠️ `fontNum`, AND THE PREFIX IS THE ONE QUIET LINE THAT IS NOT UI TEXT.
    // `tokens.css`'s voice-of-type paragraph gives `--font-num` "every byte
    // count, percentage, item count, PATH, date, tile size line" — and a chain
    // of folder names joined by `›` is a path said in this product's own
    // punctuation. It was set in the UI face for the whole branch, which put
    // the only path on the canvas in the voice reserved for prose while the
    // size line under it was already mono. The alpha is unchanged
    // (`LABEL_QUIET_ALPHA`); this is the face, not the loudness.
    prefix: `${LABEL_PREFIX_PX}px ${fontNum}`,
    name: `${weight} ${namePx}px ${fontUi}`,
    nameCompact: `${weight} ${LABEL_NAME_PX_COMPACT}px ${fontUi}`,
    rot: `${weight} ${LABEL_ROT_PX}px ${fontUi}`,
    size: `${LABEL_SIZE_PX}px ${fontNum}`,
    extra: `${LABEL_EXTRA_PX}px ${fontNum}`,
    action: `${weight} ${LABEL_EXTRA_PX}px ${fontUi}`,
  };
}

/** Set the face through the pen, never around it. */
function setFont(sink: LabelSink, pen: FontPen, font: string): void {
  if (pen.font === font) return;
  pen.font = font;
  sink.font = font;
}

/**
 * Draw one tile's label.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ `fillStyle` IS WRITTEN EVERY TIME AND MUST NEVER BE CACHED ACROSS      │
 * │  TILES. THIS IS A FIXED BUG, NOT A STYLE RULE.                           │
 * │                                                                          │
 * │  Both paint loops set `ctx.fillStyle` to the TILE's fill immediately      │
 * │  before filling its path, so by the time the label is drawn the context   │
 * │  holds the tile colour — not whatever ink the previous label used. The    │
 * │  loops used to keep a `currentInk` and skip the assignment when this      │
 * │  tile's ink matched the last one's, which meant every run of two          │
 * │  consecutive same-ink tiles painted the SECOND one's label IN THE TILE'S  │
 * │  OWN FILL COLOUR. Invisible, at full alpha, on exactly the tiles big      │
 * │  enough to carry a label.                                                │
 * │                                                                          │
 * │  Found by the first launch QA: on a real volume root, `Users` (violet)    │
 * │  and `Library` (amber) and `System` (rose) were labelled and              │
 * │  `Applications` (teal, the second light-ink tile in a row) and `private`  │
 * │  (lime, the fourth) were not. Under ⌘F the "missing" labels reappeared,   │
 * │  because dimming the fill to 20% left the label — painted in that same    │
 * │  fill and composited a second time — brighter than the tile around it.    │
 * │  `[verified: launching 2026-08-16]`                                      │
 * │                                                                          │
 * │  `font` IS cached, and the asymmetry is not an oversight: nothing but a   │
 * │  label ever writes `ctx.font`, so the pen's memory of it stays true for   │
 * │  a whole pass. Assigning `font` reparses a CSS shorthand and there are    │
 * │  hundreds of labels; assigning `fillStyle` is a string store.             │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE ALPHA IS MULTIPLIED INTO WHAT THE CALLER ALREADY SET, AND RESTORED │
 * │  TO IT. `globalAlpha` on the way in is the tile's DIM — 0.45 under a       │
 * │  selection, 0.2 under a filter — so a secondary line that assigned 0.62    │
 * │  outright would make the quiet lines of a dimmed tile BRIGHTER than the    │
 * │  tile they sit on, which is the exact shape of the `currentInk` bug above. │
 * │  It is restored rather than left, because the next tile's fill is drawn    │
 * │  with whatever this leaves behind.                                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ EVERY STRING ARRIVES ALREADY ELIDED, AND NO `fillText` IS GIVEN A
 * `maxWidth`. Passing one would re-introduce the condense as a silent second
 * opinion: the text has been measured against this exact box, so a `maxWidth`
 * here could only ever squash a string that already fits — and if the two ever
 * disagreed, the visible result would be the squash, with the ellipsis still on
 * the end of it.
 */
export function paintLabel(
  sink: LabelSink,
  pen: FontPen,
  box: LabelBox,
  ink: string,
  fonts: LabelFonts,
  prefix: string,
  name: string,
  size: string,
  extra: string,
  /**
   * The hidden tile's `Grant access`, or `''` everywhere else.
   *
   * ⚠️ IT TAKES ITS OWN INK AND IT IS THE ONLY LINE THAT DOES — the accent,
   * because it is the one thing on this canvas a reader can press, and NOT at
   * `LABEL_SECONDARY_ALPHA`, because a call to action drawn quieter than the
   * sentence above it is not a call to action. `actionInk` defaults to the
   * tile's own ink so a caller that has no palette to hand still draws
   * something legible rather than nothing.
   */
  action: string = '',
  actionInk: string = ink,
): void {
  const dim = sink.globalAlpha;
  sink.fillStyle = ink;

  // ┌───────────────────────────────────────────────────────────────────────┐
  // │  ⚠️⚠️ NOTHING IS DRAWN UNDER A NAME THAT WAS NOT. THE ROTATED MODE HAS │
  // │  ALWAYS SAID SO; THE OTHER FOUR DID NOT, AND LAUNCH QA FOUND WHAT      │
  // │  THAT COSTS.                                                          │
  // │                                                                      │
  // │  On the real startup volume the hidden-space tile drew `34.9 GB` and   │
  // │  an accent `Grant access` AND NO NAME — a number and a call to action  │
  // │  on a hatched rectangle, with nothing saying what the 34.9 GB was      │
  // │  `[verified: launching 2026-08-18]`. Every line below the name is      │
  // │  ABOUT the name: the size is its quantity, the third line its detail,  │
  // │  the action its remedy. Without it they are a subject-less number and  │
  // │  a link, and on the one tile that carries this product's core honesty  │
  // │  claim.                                                               │
  // │                                                                      │
  // │  ⚠️ AND THE NAME IS THE LINE MOST LIKELY TO GO, BECAUSE IT IS THE      │
  // │  LONGEST. That is the whole mechanism and it is counter-intuitive      │
  // │  enough to write down: the four lines are fitted INDEPENDENTLY against │
  // │  the same `box.maxWidth`, so the widest one is the first to fail. In   │
  // │  `'name-size'` on the hatch, `hidden space` is 95.77px at              │
  // │  `600 15px --font-ui` against `34.9 GB` at 50.57px and `Grant access`  │
  // │  at 71.58px `[verified: run 2026-08-18, Blink measureText]` — so every │
  // │  tile whose interior lands in [50.57, 95.77) printed its subordinates  │
  // │  and lost its subject. Ranking the drops by importance is not          │
  // │  available: each line is measured alone and cannot see the others.     │
  // │  This is the ranking, applied once, at the only place all of them meet.│
  // │                                                                      │
  // │  ⚠️ IT IS THE CONVERSE OF PIN 8's "never a label over nothing", AND    │
  // │  `renderer-gate.test.ts` ASSERTS ONLY THE FORWARD HALF — that no tile  │
  // │  reserves a row for a sentence it does not have. Nothing asserted that │
  // │  no tile prints a sentence without the row above it, which is why four │
  // │  passes shipped over this. The missing half is now swept in            │
  // │  `renderer-treemap.test.ts`.                                          │
  // │                                                                      │
  // │  ⚠️ HERE RATHER THAN IN `ensureLabel`, AND THE PLACEMENT IS THE POINT. │
  // │  TWO call sites reach this function `[verified: run — grep]` and only  │
  // │  one of them comes through `ensureLabel`; `paintProvisional` fits its  │
  // │  own strings with `truncateTick`, whose `truncateToWidth` ALSO answers │
  // │  `''` when even the ellipsis will not fit. A rule written at the       │
  // │  fitter would have exempted the paint path a running scan uses — and   │
  // │  an exemption in a rule is where the next instance ships (Gotcha 17,   │
  // │  sixth shape).                                                        │
  // │                                                                      │
  // │  ⚠️ THE TILE IS NOT LEFT WITH NOTHING TO SAY, AND THE TWO CARRIERS ARE │
  // │  CHECKED RATHER THAN ASSUMED. It keeps its hatch or its dot lattice —  │
  // │  which is what says "blocked" and "fold" — the docked band states the  │
  // │  shortfall with no input from the map at any root                      │
  // │  (`views/feedback.ts#showFdaBand`), and `views/inspector.ts` builds    │
  // │  the rail's rows by walking `parentCell` WITH NO GEOMETRY TEST AT ALL  │
  // │  (`scanChildren`), so a tile too narrow to name itself is still a row  │
  // │  a reader can see, arrow to and hear spoken `[verified: source]`. That │
  // │  is ruling 9 working as designed: the inspector enumerates, the canvas │
  // │  is drawn to scale.                                                   │
  // └───────────────────────────────────────────────────────────────────────┘
  if (name === '') return;

  if (box.mode === 'rot-name') {
    setFont(sink, pen, fonts.rot);
    sink.globalAlpha = dim * LABEL_QUIET_ALPHA;
    // ⚠️ THE FACE IS SET BEFORE `save`, WHICH IS WHAT KEEPS THE PEN HONEST.
    // `restore` pops the whole state, `font` included; setting it inside would
    // leave the pen believing a face the context no longer has, and the very
    // next tile's name would be drawn in the wrong one.
    sink.save();
    sink.translate(box.nameX, box.rotBaseY);
    sink.rotate(-Math.PI / 2);
    sink.fillText(name, 0, 0);
    sink.restore();
    sink.globalAlpha = dim;
    return;
  }

  if (box.showPrefix && prefix !== '') {
    setFont(sink, pen, fonts.prefix);
    sink.globalAlpha = dim * LABEL_QUIET_ALPHA;
    sink.fillText(prefix, box.nameX, box.prefixY);
    sink.globalAlpha = dim;
  }

  setFont(sink, pen, box.mode === 'name' ? fonts.nameCompact : fonts.name);
  sink.fillText(name, box.nameX, box.nameY);

  // ⚠️ AN EMPTY SECONDARY LINE IS SKIPPED RATHER THAN DRAWN AS AN EMPTY STRING,
  // AND THE SAVING IS THE FONT. `fillText('')` paints nothing, but the
  // assignment above it reparses a CSS shorthand and — worse — leaves the pen
  // holding the numeric face, so the NEXT tile's name pays for a switch back. On
  // a map where most tiles are too narrow for their bytes (see `sizeLineText`)
  // that is two reparses per tile to draw nothing.
  if (box.showSize && size !== '') {
    setFont(sink, pen, fonts.size);
    sink.globalAlpha = dim * LABEL_SECONDARY_ALPHA;
    sink.fillText(size, box.nameX, box.sizeY);
    sink.globalAlpha = dim;
  }

  if (box.showExtra && extra !== '') {
    setFont(sink, pen, fonts.extra);
    sink.globalAlpha = dim * LABEL_SECONDARY_ALPHA;
    sink.fillText(extra, box.nameX, box.extraY);
    sink.globalAlpha = dim;
  }

  if (box.showAction && action !== '') {
    setFont(sink, pen, fonts.action);
    // ⚠️ THE FILL IS SET BACK TO `ink` AFTERWARDS EVEN THOUGH THIS IS THE LAST
    // LINE. `paintBase` sets `fillStyle` per tile before filling its path, so
    // leaving the accent here is harmless today — and `paintLabel`'s own box
    // above records what happened the last time a paint loop was allowed to
    // assume that: two consecutive same-ink tiles, one of them labelled in its
    // own fill colour. Restoring costs a string store.
    sink.fillStyle = actionInk;
    sink.fillText(action, box.nameX, box.actionY);
    sink.fillStyle = ink;
  }
}

/**
 * The canvas's whole accessible sentence.
 *
 * ⚠️ ONE LABEL FOR THE WHOLE MAP, AND THE TILES PUBLISH NOTHING. That is a
 * RECORDED DIVERGENCE from the research rather than an omission
 * (`docs/accessibility.md`, ruling 9): there is no supported way to publish
 * thousands of positioned accessibility elements over a canvas in Chromium, and
 * the approximations either cost the frame budget the sweep depends on or claim
 * a structure the user cannot act on. The inspector tree is the accessibility
 * surface, and the sentence points at it.
 *
 * ⚠️ `total` IS THE SPOKEN BYTE STRING, NOT THE COMPACT ONE. This is the only
 * thing a screen-reader user gets from the map, so it is read aloud every time
 * and never read on screen. Passing the compact `128.5 GB` gets "gee bee".
 */
export function treemapLabel(rootName: string, total: string): string {
  // `rootName` is substituted by main and is not the root node's stored name,
  // which is empty by frozen decision. Guarded anyway: an empty name here would
  // read as "Treemap of , 128.5 gigabytes".
  const name = rootName.trim() === '' ? 'the scanned folder' : rootName;
  return `Treemap of ${name}, ${total}. Use the list beside it to explore.`;
}

// --- the zoom ----------------------------------------------------------------

/** The zoom's duration when `--dur-zoom` cannot be read. The engine's `DEFAULT_ZOOM_MS`. */
export const DEFAULT_ZOOM_MS = 320;

/**
 * The colour-mode cross-fade's duration when `--dur-mode` cannot be read.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT IS NOT THE ZOOM'S 320ms AND IT MUST NOT BECOME IT. A zoom moves     │
 * │  RECTANGLES: the reader has to follow a shape from where it was to where   │
 * │  it is, and 320ms is how long that takes to read. A mode switch moves      │
 * │  nothing — the same rectangles, in different colours — so the only job of  │
 * │  the duration is to say "this is the same map" rather than to be           │
 * │  followed. 180ms is the style reference's `--dur-mode`, and at a longer    │
 * │  one the map spends a third of a second in colours that mean nothing,      │
 * │  because a blend of two palettes is a member of neither.                   │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const DEFAULT_MODE_MS = 180;

/**
 * One frame of a colour cross-fade: where a channel sits at `t`.
 *
 * ⚠️ LINEAR, DELIBERATELY, AND THE ZOOM'S EASE IS NOT REUSED. An ease exists so
 * a MOVING object accelerates and settles the way the eye expects a thing with
 * mass to; a blend has no position and nothing to settle. Easing it would move
 * the midpoint of the transition away from the midpoint of the colour, so the
 * map would sit longer in one palette than the other for no reason a reader
 * could name. The duration is the design decision here and it is a token.
 *
 * Rounded, because the channel is about to be both a hex byte and a luminance
 * table index, and those two must be the SAME number or the ink can be decided
 * for a colour the tile is not painted.
 */
export function fadeChannel(from: number, to: number, t: number): number {
  const clamped = t > 0 ? (t < 1 ? t : 1) : 0;
  return Math.round(from + (to - from) * clamped);
}

/** What the zoom decision needs to know beyond the two maps. */
export interface ZoomConditions {
  /** Whether `main.ts` supplied the engine functions at all. */
  readonly hasZoomDeps: boolean;
  readonly reducedMotion: boolean;
  /** Zero before the well has been given a size. */
  readonly viewportArea: number;
}

/** The minimum a map must carry for the zoom to have somewhere to travel. */
export interface ZoomEnd {
  readonly scanId: string;
  readonly width: number;
  readonly height: number;
  readonly cells: { readonly length: number };
}

/**
 * Should the move from `from` to `to` be animated?
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A RESCAN REPLACES THE MAP; ONLY A RE-ROOT TWEENS INTO IT. THAT IS A   │
 * │  CORRECTNESS RULE, NOT A TASTE ONE, AND IT COMES FROM THE FILE FORMAT.    │
 * │                                                                          │
 * │  `matchCells` pairs cells BY ARENA INDEX. That index is stable within one │
 * │  snapshot — which is exactly the identity a re-root needs, since a        │
 * │  re-root draws the same tree from a different root — and it is            │
 * │  MEANINGLESS ACROSS TWO, because the format stores no inodes and a rescan │
 * │  renumbers every node.                                                   │
 * │                                                                          │
 * │  Tweening across a rescan would therefore pair unrelated directories and  │
 * │  animate one into another. The failure would not look like a bug. It      │
 * │  would look like a transition, and it would assert a relationship between │
 * │  two files that does not exist — on a map whose entire claim is honest    │
 * │  accounting. `scanId` is the guard.                                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND A VIEWPORT CHANGE CUTS, WHICH THE SUNBURST DID NOT HAVE TO SAY. A
 * sunburst was laid out in a unit circle and scaled by the renderer, so a
 * resize never produced a new layout. A treemap's fold threshold is in pixels,
 * so EVERY window resize produces a new map with the same `scanId` and the same
 * root — and tweening those would run a 320ms animation against the user's own
 * drag, while the affine stretch has already shown them the new size. A resize
 * is not a navigation.
 */
export function shouldZoomTween(
  from: ZoomEnd | null,
  to: ZoomEnd | null,
  conditions: ZoomConditions,
): boolean {
  if (!conditions.hasZoomDeps) return false;
  // Nothing to travel between: the first map of a scan, or the return to the
  // picker.
  if (from === null || to === null) return false;
  if (from.scanId !== to.scanId) return false;
  if (from.cells.length === 0 || to.cells.length === 0) return false;
  if (from.width !== to.width || from.height !== to.height) return false;
  // No geometry yet, so there is nowhere to draw the journey.
  if (!(conditions.viewportArea > 0)) return false;
  return !conditions.reducedMotion;
}

/** What `zoomTargetNode` and `foldFocusNode` read off a cell. */
export interface ZoomTargetCell {
  readonly kind: string;
  readonly nodeId: number;
  readonly parentCell: number;
  /**
   * Is this tile a directory? `CellWire.isDir`, narrowed to here.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ ADDED DELIBERATELY, AND THE ADDITION IS A CHANGE OF BEHAVIOUR RATHER  │
   * │  THAN A CONVENIENCE — which is the posture this interface demands of      │
   * │  anything joining it (see the `hoistedNames` argument in                  │
   * │  `zoomTargetNode`'s own tests: a field is absent from this narrowing when │
   * │  reading it would move the gesture).                                     │
   * │                                                                          │
   * │  Reading it MOVES THE GESTURE, on purpose: a click on a FILE used to      │
   * │  re-root the map to that file, which draws an empty canvas — the root     │
   * │  cell is never painted and a file has no children — under a breadcrumb    │
   * │  ending on the file and a status line claiming its bytes are "in view".   │
   * │  It is the same objection this file already records for hidden space one  │
   * │  paragraph down: *a zoom into it would be a blank map claiming to be a    │
   * │  folder.* Drill-down stops at folders.                                    │
   * │                                                                          │
   * │  ⚠️ AND IT IS THE WIRE'S FLAG BIT RATHER THAN "does it have children      │
   * │  drawn under it", for `CellWire.isDir`'s own reason: the deepest drawn    │
   * │  level has none, so an inferred answer would call every folder there a    │
   * │  file — at exactly the depth somebody zoomed in to inspect. `false` on a  │
   * │  `'smaller'` or `'hidden'` tile, both of which already answer `-1` here   │
   * │  by kind.                                                                │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  readonly isDir: boolean;
  /**
   * The folder this fold is the remainder of, when that is NOT the tile it sits
   * in. On the exploded fold and nowhere else.
   *
   * ⚠️ IT IS THE ONLY WAY THE EXPLODED FOLD CAN NAME ITS OWNER. When one
   * directory holds most of the map its frame is not drawn and its children are
   * promoted beside the root's own — so its tail's `parentCell` is the ROOT
   * CELL, and following it would put the inspector on the volume rather than on
   * the folder the fold actually belongs to.
   */
  readonly explodedNodeId?: number;
}

/**
 * Which node a click on this cell re-roots to. `-1` for "nowhere".
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE FOLD NO LONGER RE-ROOTS, AND THAT IS THE DESIGN REVIEW REVERSING  │
 * │  A DECISION THIS FILE USED TO ARGUE FOR AT LENGTH.                       │
 * │                                                                          │
 * │  The old rule sent a click on a fold to the fold's PARENT, on the         │
 * │  reasoning that rooting there gives the folded children the whole         │
 * │  viewport so most of them clear the pixel floor and appear. The mechanism │
 * │  is real. What it costs is that clicking a tile MOVES THE MAP SOMEWHERE   │
 * │  THE READER DID NOT POINT AT: the parent is usually the frame they are    │
 * │  already inside, so the visible result is the whole picture lurching for  │
 * │  a click on a small grey rectangle at the edge of it. A gesture whose     │
 * │  outcome is "the thing you clicked is gone and everything else changed"   │
 * │  is not a gesture a reader repeats.                                      │
 * │                                                                          │
 * │  So the fold answers `-1` here and the gesture path sends `focus` to the  │
 * │  parent instead — ruling 2's inspector lock, which is the keyboard cursor │
 * │  reached with the mouse. The map holds still and the rail answers the     │
 * │  question. See `foldFocusNode` and `commitGesture`.                      │
 * │                                                                          │
 * │  ⚠️ AND HIDDEN SPACE GOES NOWHERE, WHICH IS UNCHANGED. There is nothing   │
 * │  under it to draw: it is the shortfall between what the volume says it is │
 * │  using and what this app was allowed to see. A zoom into it would be a    │
 * │  blank map claiming to be a folder.                                      │
 * │                                                                          │
 * │  ⚠️⚠️ AND NEITHER DOES A FILE, WHICH IS THE SAME SENTENCE ABOUT A REAL    │
 * │  NODE. A file passes every check above — it is `kind: 'node'` with a       │
 * │  perfectly good id — and re-rooting on one produced exactly the state the  │
 * │  hidden-space paragraph refuses: cells[0] is never painted and a file has  │
 * │  no children, so the canvas came up EMPTY, under a breadcrumb whose last   │
 * │  link was the file and a status line reading "108.5 MB in view" over       │
 * │  nothing. A plain click on a file tile is therefore a NO-OP: hover already  │
 * │  inspects it and the rail already offers `Add to bin` and `Reveal`, so     │
 * │  nothing is lost — the ZOOM verb is the one that does not apply, because   │
 * │  a file is not a place. ⌘-click still selects it (`commitGesture`'s        │
 * │  `'toggle'` arm is untouched: staging a file for deletion is the point of  │
 * │  the product).                                                            │
 * │                                                                          │
 * │  ⚠️ AND A NEGATIVE `nodeId` IS REFUSED RATHER THAN PASSED ON. On the wire │
 * │  a nodeId is a CAPABILITY (`shared/ipc.ts`) — `-1` is what a synthetic    │
 * │  tile carries so that a forgotten `kind` check cannot stage a whole       │
 * │  parent directory for deletion. The same check has to happen here.        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function zoomTargetNode(cells: readonly ZoomTargetCell[], index: number): number {
  const cell = cells[index];
  if (cell === undefined) return -1;
  if (cell.kind !== 'node') return -1;
  if (!cell.isDir) return -1;
  return cell.nodeId >= 0 ? cell.nodeId : -1;
}

/**
 * Which node a click on a FOLD puts the inspector on. `-1` for "nowhere".
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE EXPLODED FOLD'S OWNER WINS OVER ITS PARENT CELL, and on an        │
 * │  exploded map the two are different folders. A promoted level puts two    │
 * │  parents' children in one rect, so the second fold's `parentCell` is the  │
 * │  root cell — following it would answer with the volume, which is the one  │
 * │  subject the reader can already see. `explodedNodeId` is the folder that  │
 * │  provably contains every item in that fold, which is exactly the subject  │
 * │  the gesture is asking about.                                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND THE RAIL WILL THEN LIST THE PARENT'S CHILDREN — the tiles that ARE
 * drawn, plus the fold's own row — rather than enumerating what is inside the
 * fold. That is the honest state of the deferred rail-children item, and this
 * gesture is what makes it load-bearing: it is now the ONLY way a reader can
 * ask about a fold's contents, where before the re-root at least made the
 * children appear on the map.
 */
export function foldFocusNode(cells: readonly ZoomTargetCell[], index: number): number {
  const cell = cells[index];
  if (cell === undefined || cell.kind !== 'smaller') return -1;

  const exploded = cell.explodedNodeId;
  if (exploded !== undefined && exploded >= 0) return exploded;

  const parent = cells[cell.parentCell];
  if (parent === undefined || parent.kind !== 'node') return -1;
  return parent.nodeId >= 0 ? parent.nodeId : -1;
}

/** What `largestDirChild` reads off a cell. `ZoomTargetCell` plus the size it ranks by. */
export interface DescendTargetCell {
  readonly kind: string;
  readonly nodeId: number;
  readonly isDir: boolean;
  readonly sizeBytes: number;
}

/**
 * ⌘↓'s target: the largest DIRECTORY among the cells in `[from, to)`. `-1` for
 * "there is nowhere to go", which the caller dispatches nothing for.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT IS NO LONGER "THE SAME MOVE AS CLICKING THE BIGGEST TILE", AND THE │
 * │  DIFFERENCE IS EXACTLY WHEN THE BIGGEST TILE IS A FILE. That framing was  │
 * │  true while a click on any node re-rooted; `zoomTargetNode` now refuses a │
 * │  file, so a key that took the largest child WHATEVER IT WAS would be the  │
 * │  one remaining route into an empty map — and it would be a route with no  │
 * │  tile under the cursor to explain it. A volume whose largest depth-1 item │
 * │  is a single huge disk image is not exotic; it is a laptop.               │
 * │                                                                          │
 * │  So files are SKIPPED rather than terminating the search: the key means   │
 * │  "go one level in", and the largest place you can go in to is still a     │
 * │  place even when something bigger sits beside it. With no directory among │
 * │  them at all the key does nothing, which is the honest answer — every     │
 * │  candidate has been considered and none of them is somewhere to be.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ SCANNED RATHER THAN TAKING `cells[from]`. The fold and the hidden tile are
 * depth-1 cells too, and where they sit in the run is the layout's business — a
 * call site that assumed "first is largest" would one day zoom into hidden
 * space, which is not a place.
 *
 * ⚠️ AND IT ANSWERS A NODE ID RATHER THAN A CELL INDEX, on `zoomTargetNode`'s
 * argument: what the caller does with it is `actions.reroot`, and an index that
 * had to be dereferenced again at the call site is a second lookup that can
 * disagree with this one.
 */
export function largestDirChild(
  cells: readonly DescendTargetCell[],
  from: number,
  to: number,
): number {
  let best = -1;
  let bestBytes = -1;
  for (let i = from; i < to; i += 1) {
    const cell = cells[i];
    if (cell === undefined || cell.kind !== 'node' || cell.nodeId < 0) continue;
    if (!cell.isDir) continue;
    if (cell.sizeBytes > bestBytes) {
      bestBytes = cell.sizeBytes;
      best = cell.nodeId;
    }
  }
  return best;
}

// --- the gesture gate --------------------------------------------------------

/**
 * Whether the release that is coming still counts.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ WITHOUT THIS, ESCAPE MID-DRAG STILL CLEARS THE SELECTION — ON THE     │
 * │  BUTTON RELEASE, A MOMENT LATER, WHICH IS WHY IT WOULD HAVE BEEN READ AS  │
 * │  "THE APP FORGETS THINGS AT RANDOM" RATHER THAN AS AN ESCAPE BUG.        │
 * │                                                                          │
 * │  `lib/pointer.ts`'s `cancel` puts the machine back in `'idle'`, and that  │
 * │  is all it can do — it does not know a `pointerup` is still coming. That  │
 * │  release reaches `commitGesture`, `release` on an idle machine answers    │
 * │  `{type: 'none'}` by contract, and `'none'` is the "clicked bare canvas"  │
 * │  gesture, which CLEARS THE SELECTION. So the user's Escape would abandon  │
 * │  the marquee and then destroy the selection they built before it.        │
 * │                                                                          │
 * │  ⚠️ IT IS ITS OWN OBJECT RATHER THAN A `let` INSIDE THE FACTORY BECAUSE   │
 * │  THE SUITE HAS NO DOM. The bug above is a three-event sequence — press,   │
 * │  Escape, release — and a regression test for it has to be able to run     │
 * │  those three in order against the real machine. A flag closed over by a   │
 * │  factory that appends canvases to `document` is a flag no test in         │
 * │  `renderer-treemap.test.ts` can reach.                                   │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface GestureGate {
  /**
   * A press. Nothing is suppressed from here.
   *
   * ⚠️ ARMED AT `pointerdown` RATHER THAN AT THE RELEASE IT SUPPRESSES, as well
   * as there: a release that never arrives — the window losing the pointer, a
   * capture broken by something else — must not leave the next click
   * suppressed, and the press is the one event guaranteed to start any gesture
   * that could be.
   */
  arm(): void;
  /**
   * Escape. Answers whether a gesture was live.
   *
   * ⚠️ `'pressed'` COUNTS, NOT ONLY `'dragging'`. A press that has not travelled
   * past the slop is still a gesture in flight, and letting it through would
   * mean Escape with the button down abandons nothing and the release then
   * ZOOMS — the map moving under a key the user pressed to make it stop.
   */
  cancel(phase: PointerPhase): boolean;
  /** The pointer capture was lost. Always suppresses whatever follows. */
  interrupt(): void;
  /** A release arrived. `true` means swallow it. Consumes the suppression. */
  consumeRelease(): boolean;
}

export function createGestureGate(): GestureGate {
  let abandoned = false;
  return {
    arm(): void {
      abandoned = false;
    },
    cancel(phase: PointerPhase): boolean {
      const live = phase !== 'idle';
      if (live) abandoned = true;
      return live;
    },
    interrupt(): void {
      abandoned = true;
    },
    consumeRelease(): boolean {
      const swallow = abandoned;
      abandoned = false;
      return swallow;
    },
  };
}

/**
 * Escape's whole effect on the pointer, minus the repaint.
 *
 * The view's `cancelGesture` is this plus `overlayDirty = true`. Written as a
 * function rather than inline so the suite drives the SAME two calls in the same
 * order the view does — a regression test that respelled them would keep passing
 * after somebody reordered the original.
 */
export function abandonGesture(gate: GestureGate, pointer: Pointer): boolean {
  const live = gate.cancel(pointer.phase);
  cancelPointer(pointer);
  return live;
}

/** What `commitGesture` needs beyond the pointer and the gate. */
export interface GestureContext {
  /** The map's cells. A getter at the call site: the table is replaced per map. */
  readonly cells: readonly ZoomTargetCell[];
  readonly actions: TreemapActions;
  /**
   * Resolve a committed marquee to the node ids it caught, or `null` when there
   * is no map to resolve it against. Coordinates are WELL pixels.
   */
  marqueeNodes(x0: number, y0: number, x1: number, y1: number): number[] | null;
  /**
   * Whether the hidden-space tile is currently offering `Grant access`.
   *
   * ⚠️ A BOOLEAN THE VIEW SUPPLIES RATHER THAN A PREDICATE THIS FILE EVALUATES,
   * so the click and the printed line come from ONE evaluation of
   * `offersGrantAccess` per store notification. The alternative — re-deriving
   * it here from a cell — cannot be done at all: neither the refusal count nor
   * the permission is on the wire's `CellWire`, which is exactly why
   * `AppState.deniedCount` exists.
   */
  readonly grantAccessOffered: boolean;
}

/**
 * The button came up: work out what the gesture was and dispatch it.
 *
 * ⚠️ THE SUPPRESSION IS CHECKED BEFORE `release` IS EVEN CALLED, because the
 * machine is already idle by then and an idle release is indistinguishable from
 * a click on bare canvas. There is no way to tell the two apart after the fact,
 * which is why the gate exists at all.
 */
export function commitGesture(
  gate: GestureGate,
  pointer: Pointer,
  ctx: GestureContext,
  x: number,
  y: number,
): void {
  if (gate.consumeRelease()) {
    cancelPointer(pointer);
    return;
  }

  const outcome = releasePointer(pointer, x, y);

  if (outcome.type === 'zoom') {
    const nodeId = zoomTargetNode(ctx.cells, outcome.cell);
    if (nodeId >= 0) {
      ctx.actions.reroot(nodeId);
      return;
    }
    // ⚠️ A FOLD DOES NOT MOVE THE MAP, IT MOVES THE INSPECTOR. Same click, same
    // outcome type, different verb — see `zoomTargetNode` for why the re-root
    // was withdrawn, and `foldFocusNode` for which folder answers.
    const foldOwner = foldFocusNode(ctx.cells, outcome.cell);
    if (foldOwner >= 0) {
      ctx.actions.focus(foldOwner);
      return;
    }
    // ⚠️ AND HIDDEN SPACE NO LONGER FALLS THROUGH TO NOTHING AT ALL. It is the
    // third verb on one outcome type: the tile absorbed the Full Disk Access
    // band, so a click on the hatch is the press on the button the band used to
    // carry. Gated on `grantAccessOffered` — the SAME evaluation that decided
    // whether `Grant access` is printed on it — because a rectangle that opens
    // System Settings with no invitation on it is a click nobody can predict,
    // and one that says `Grant access` and does nothing is worse.
    const hidden = ctx.cells[outcome.cell];
    if (ctx.grantAccessOffered && hidden !== undefined && hidden.kind === 'hidden') {
      ctx.actions.openFdaSettings();
    }
    return;
  }
  if (outcome.type === 'toggle') {
    const cell = ctx.cells[outcome.cell];
    // The wire's capability rule, at its last mile: only a real node has an id,
    // and only a real node can go in the bin.
    if (cell !== undefined && cell.kind === 'node' && cell.nodeId >= 0) {
      ctx.actions.toggleSelect(cell.nodeId);
    }
    return;
  }
  if (outcome.type === 'marquee') {
    const ids = ctx.marqueeNodes(outcome.x0, outcome.y0, outcome.x1, outcome.y1);
    // A drag that caught nothing CLEARS rather than doing nothing: the user
    // dragged across empty canvas, which is the gesture for "never mind". A
    // `null` is a different thing — there was no map — and dispatches nothing.
    if (ids !== null) ctx.actions.select(ids);
    return;
  }
  // A plain click on bare canvas. Esc's job, reachable with the mouse.
  ctx.actions.clearSelection();
}

/**
 * Where a pointer is, in BOTH of the spaces this view uses.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THERE ARE TWO PIXEL SPACES HERE AND THEY ARE THE SAME NUMBER ALMOST   │
 * │  ALL OF THE TIME, WHICH IS WHY MIXING THEM SHIPPED.                      │
 * │                                                                          │
 * │    WELL space   — where the user's hand is. What `move`, `release` and    │
 * │                   `marqueeNodes` all speak.                              │
 * │    LAYOUT space — what the CELLS were laid out in. Well space divided by  │
 * │                   the stretch.                                           │
 * │                                                                          │
 * │  `scaleX`/`scaleY` are 1 whenever the map on screen was laid out at the   │
 * │  size it is being drawn at — which is every moment except the window      │
 * │  between a resize and the 150 ms debounced re-layout, where the view      │
 * │  stretches the cells it has so the picture tracks the drag. During a      │
 * │  drag-resize that window is CONTINUOUS.                                  │
 * │                                                                          │
 * │  The press used to be recorded in LAYOUT space while every later event    │
 * │  spoke WELL space, so in that window `move`'s slop test compared a well   │
 * │  x against a layout x0 and an ordinary click read as travel of hundreds   │
 * │  of pixels. That makes the gesture a MARQUEE, and a marquee that caught   │
 * │  nothing dispatches `select([])` — which CLEARS THE SELECTION the user    │
 * │  just built. Exactly the destructive failure `DRAG_SLOP_PX` exists to     │
 * │  prevent, arriving by the one road the slop cannot see. The committed     │
 * │  rectangle was wrong too: `marqueeNodes` divides all four corners by the  │
 * │  scale, so an origin that had already been divided was divided twice.    │
 * │                                                                          │
 * │  So the press is recorded in WELL space like everything else, and LAYOUT  │
 * │  space is used for the one thing it is for: finding the cell.             │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ AND THERE IS A THIRD SPACE — CLIENT — WHICH IS THE ONE THAT SHIPPED │
 * │  THE WORST BUG ON THIS BRANCH.                                           │
 * │                                                                          │
 * │  A `PointerEvent` carries CLIENT coordinates, measured from the viewport. │
 * │  Turning those into WELL pixels is a subtraction of ONE element's rect —  │
 * │  `.tm-well`'s — and `.tm-well` is NOT `#chart`: it is built by this file  │
 * │  inside the chart and `components.css` gives it `margin: var(            │
 * │  --tm-well-pad)`, which is 8px. `main.ts` had its own `pointermove`       │
 * │  listener that subtracted `#chart`'s rect instead, so HOVER resolved 8px  │
 * │  down and right of the cursor while CLICK — which came through here —     │
 * │  resolved correctly. Click and hover disagreed at the same pixel, on      │
 * │  every tile edge on the map, for the whole branch. It read as correct to  │
 * │  anybody auditing it because the comment above the listener said the      │
 * │  listeners were "attached to the chart's WELL".                          │
 * │                                                                          │
 * │  The fix is not a corrected subtraction in `main.ts`. It is that there is │
 * │  no subtraction in `main.ts` at all: the well is this view's element, so  │
 * │  the pointer listeners are this view's too, `locate()` is the ONE place   │
 * │  a client point is ever converted, and what leaves this file is a CELL    │
 * │  INDEX (`pointerCell`) rather than a coordinate in an unnamed space.     │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ WRITTEN IN PLACE RATHER THAN RETURNED, and that is the flat-heap criterion
 * rather than a style. This is resolved on every `pointermove` AND once per
 * frame from `pointerCell`, so a fresh object here is a garbage object per
 * frame across the ten-second sweep `docs/tasks.md` P0.5 measures.
 */
export interface WellPoint {
  /** The gesture machine's space: raw offset from the well's top-left. */
  wellX: number;
  wellY: number;
  /** The cell table's space, for the hit test and nothing else. */
  layoutX: number;
  layoutY: number;
}

/** One, at mount. See the box on `WellPoint` for why it is not allocated per call. */
export function createWellPoint(): WellPoint {
  return { wellX: 0, wellY: 0, layoutX: 0, layoutY: 0 };
}

/**
 * A client point into the well's two spaces.
 *
 * @param rectLeft `.tm-well`'s `getBoundingClientRect().left`, and NOTHING
 *   ELSE'S. The well is inset from `#chart` by `--tm-well-pad`; passing the
 *   chart's rect is the defect the second box above describes.
 */
export function mapClientPoint(
  out: WellPoint,
  clientX: number,
  clientY: number,
  rectLeft: number,
  rectTop: number,
  scaleX: number,
  scaleY: number,
): void {
  const wellX = clientX - rectLeft;
  const wellY = clientY - rectTop;
  out.wellX = wellX;
  out.wellY = wellY;
  // The same guard the view's own converters carry: a scale of 0 is a map with
  // no width, and dividing by it puts an Infinity into the hit test.
  out.layoutX = wellX / (scaleX > 0 ? scaleX : 1);
  out.layoutY = wellY / (scaleY > 0 ? scaleY : 1);
}

// --- the provisional map -----------------------------------------------------

/**
 * The tick ease's duration when `--dur-scan-tick` cannot be read.
 * `docs/briefs/treemap-context.md`'s motion table: "provisional layout diff
 * eased 200ms".
 */
export const DEFAULT_SCAN_TICK_MS = 200;

/** One top-level entry, as `ScanProgress.tops` carries it. A NAME, never a path. */
export interface ProvisionalTop {
  readonly name: string;
  readonly bytes: number;
}

/**
 * What the scanning map's paint reads off a cell.
 *
 * The engine's `Cell` narrowed to the fields this file touches, for the same
 * reason `HitTestMap` and `ZoomCell` are narrowed: a view that named the
 * engine's type would be a view whose tests needed the engine.
 */
export interface ProvisionalCell {
  readonly depth: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** `bigint`, because the engine conserves in `bigint`. Displayed via `Number`. */
  readonly size: bigint;
  readonly kind: 'node' | 'smaller' | 'hidden';
  readonly branch: number;
}

/** The engine's `TreemapLayout`, structurally, minus what this never reads. */
export interface ProvisionalLayout {
  readonly cells: readonly ProvisionalCell[];
}

/**
 * The two engine functions the scanning map is built from.
 *
 * ⚠️ OPTIONAL, FOR THE SAME OWNERSHIP REASON AS `ZoomDeps`. `main.ts` is
 * orchestrator-owned, so a REQUIRED dependency here would turn a gate leg red in
 * somebody else's file the moment this landed. Absent, the well is hatched edge
 * to edge for the length of the scan — which is exactly what it did before this
 * phase, and is an honest picture rather than a broken one.
 *
 * ⚠️ AND `order` IS NOT A CONVENIENCE. A `Cell` carries no name, and the tick
 * ease pairs its tiles BY NAME, so the view has to be able to say which cell is
 * which top-level entry. The engine guarantees `layout` lays the entries out in
 * exactly `order`'s order; nothing else here relies on how either sorts.
 */
export interface ProvisionalDeps {
  layout(
    tops: readonly ProvisionalTop[],
    bytesExpected: number,
    width: number,
    height: number,
  ): ProvisionalLayout;
  order(tops: readonly ProvisionalTop[]): readonly ProvisionalTop[];
}

/**
 * What the remainder tile calls itself.
 *
 * ⚠️ NOT "hidden space", THOUGH IT CARRIES THE SAME `kind` AND THE SAME HATCH.
 * Hidden space is a FINDING — the settled shortfall between what the container
 * says is in use and what the walk could attribute, and the product's central
 * honesty claim. This is a scan that has not finished. Labelling it "hidden
 * space" would announce a reconciliation failure on every scan of every healthy
 * disk, and the word would mean nothing by the time it was true.
 */
export const PROVISIONAL_REMAINDER_NAME = 'not counted yet';

/**
 * The remainder tile's pairing key.
 *
 * ⚠️ IT CONTAINS A NUL, WHICH IS THE ONE BYTE A POSIX FILE NAME CANNOT. The
 * remainder has no name of its own and has to share a key space with names that
 * came off somebody's disk; a readable sentinel like `'hidden'` is a directory
 * somebody could create, and the collision would pair a real folder's tile with
 * the hatch and ease one into the other.
 */
export const PROVISIONAL_REMAINDER_KEY = '\u0000remainder';

/** What a provisional tile is paired on between ticks. */
export function tickKeyFor(kind: string, name: string): string {
  return kind === 'node' ? name : PROVISIONAL_REMAINDER_KEY;
}

/** Which picture the canvas owes right now. */
export type ProvisionalSource = 'settled' | 'map' | 'hatch' | 'none';

/**
 * Settled map, provisional map, bare hatch, or nothing at all.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ ABSENT IS NOT EMPTY, AND `shared/ipc.ts` IS EMPHATIC ABOUT IT.        │
 * │  `tops` absent means the scanner has not sent a `top` yet (or is a mock,  │
 * │  which never does); `tops` EMPTY would mean it did and the volume has no  │
 * │  top-level entries. Both come out as `'hatch'` here for the same reason:  │
 * │  a depth-1 map built from no entries is one hatched rectangle claiming to │
 * │  be a layout, and the plain hatch says the same thing without the claim.  │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ `'none'` IS "NOTHING IN THE STATE BACKS A PICTURE", WHICH IS NOT THE SAME
 * CLAIM AS "THE CANVAS SHOULD BE EMPTY", AND THE COMMENT HERE SAID THE SECOND
 * ONE FOR THE WHOLE BRANCH. Before a scan and after the picker it is both. But
 * `'none'` is ALSO what every scan ends with, for as long as a `tree:treemap`
 * round trip takes: `scan-service.ts` finishes the JOB before it emits
 * `scan:ready`, so `store.applyJob` has already nulled `progress`, and
 * `applyScanReady` then nulls `treemap` — no map, no counters, and a settled
 * layout still in flight. `[verified: source — scan-service.ts:1171,1233,
 * store.ts:339-340, store.ts:414]` Reading `'none'` as "clear the canvas" is
 * what blanked the window at the end of every scan.
 *
 * So this function answers what the STATE holds, and `holdsLastFrame` below
 * decides whether the frame already on the canvas outlives the answer.
 */
export function provisionalSource(
  hasTreemap: boolean,
  progress: { readonly tops?: ReadonlyArray<unknown> } | null,
  hasLayoutDeps: boolean,
): ProvisionalSource {
  if (hasTreemap) return 'settled';
  if (progress === null) return 'none';
  const tops = progress.tops;
  if (!hasLayoutDeps || tops === undefined || tops.length === 0) return 'hatch';
  return 'map';
}

/**
 * Whether the canvas keeps the frame it has already painted, now that nothing
 * in the state backs it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE DISCRIMINATOR IS JOB IDENTITY, BECAUSE THE TWO CASES ARE          │
 * │  OTHERWISE THE SAME STATE. "This scan has just handed over" and "a        │
 * │  different scan is starting" both read as `treemap === null` with         │
 * │  `progress === null`, and one of them must keep the picture while the     │
 * │  other must not — a map of the volume the user has just left, drawn into  │
 * │  the first frames of the volume they are now scanning, is a lie the       │
 * │  product cannot afford on the one surface whose whole claim is that area  │
 * │  IS the bytes.                                                           │
 * │                                                                          │
 * │  `activeScanJobId === null` is the handoff: `applyJob` nulls it the       │
 * │  moment the watched scan stops running, and `watchScan` is the only       │
 * │  thing that writes a new one. A non-null id that is not the held          │
 * │  picture's owner is therefore a scan somebody started SINCE, and the      │
 * │  picture is discarded on the spot rather than at its first tick.          │
 * │                                                                          │
 * │  `heldForJobId === null` means a picture no scan owns — a settled map,    │
 * │  which arrives after its own job has already ended. It is kept across a   │
 * │  handoff and dropped for any live scan, which is the conservative half    │
 * │  of each choice.                                                         │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function holdsLastFrame(
  hasFrame: boolean,
  heldForJobId: string | null,
  activeScanJobId: string | null,
): boolean {
  if (!hasFrame) return false;
  if (activeScanJobId === null) return true;
  return activeScanJobId === heldForJobId;
}

/**
 * Stable identity for a tile across ticks, keyed by name.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A NAME IS THE ONLY IDENTITY A `top` MESSAGE HAS. There is no arena, no │
 * │  inode, and no index worth trusting — the subtotals are running, so two    │
 * │  entries change places mid-scan and a positional key would ease each of    │
 * │  them into the other. Top-level names are stable for a whole scan, which   │
 * │  is exactly as long as this table has to live.                            │
 * │                                                                          │
 * │  ⚠️ AND SLOTS ARE NEVER REUSED WITHIN A SCAN, which is what lets the ease  │
 * │  arrays be flat `Float64Array`s indexed by slot rather than a map rebuilt  │
 * │  at 10 Hz. `reset` is called when the scan is, not when a tick is.        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface TickSlots {
  /** How many slots exist. A slot at or above the count before a `slotFor` is new. */
  readonly count: number;
  /** The slot for this key, creating one if the key is new. */
  slotFor(key: string): number;
  /** Forget everything. A new scan, not a new tick. */
  reset(): void;
}

export function createTickSlots(): TickSlots {
  let slots = new Map<string, number>();
  return {
    get count(): number {
      return slots.size;
    },
    slotFor(key: string): number {
      const existing = slots.get(key);
      if (existing !== undefined) return existing;
      const slot = slots.size;
      slots.set(key, slot);
      return slot;
    },
    reset(): void {
      slots = new Map<string, number>();
    },
  };
}

/**
 * How far through the tick ease we are: 0 at the start, 1 when it has landed.
 *
 * ⚠️ REDUCED MOTION IS A CUT, NOT A FASTER EASE. `docs/briefs/treemap-context.md`
 * is unambiguous ("all become instant cuts"), and the shape of the answer here
 * is what makes that a single branch rather than a duration nobody notices is
 * still non-zero. A duration of zero — or a token somebody sets to `0ms` — is
 * the same cut by the same line.
 *
 * ⚠️ AND IT IS LINEAR, WHERE THE ZOOM IS A BEZIER. The zoom is a navigation the
 * user asked for and gets an eased arc; this is a number ticking upward ten
 * times a second. An ease-in on a 200ms step that is immediately followed by
 * another one reads as stutter rather than as motion.
 */
export function tickProgress(elapsed: number, durationMs: number, reducedMotion: boolean): number {
  if (reducedMotion) return 1;
  if (!(durationMs > 0)) return 1;
  if (!(elapsed > 0)) return 0;
  return elapsed >= durationMs ? 1 : elapsed / durationMs;
}

// --- the view ----------------------------------------------------------------

/**
 * The hidden tile's dashed rim: 1px on, 3px off.
 *
 * ⚠️ MODULE-SCOPE CONSTANTS RATHER THAN LITERALS AT THE CALL SITE, because
 * `setLineDash` takes an ARRAY and a fresh `[1, 3]` per hidden tile is a fresh
 * array on the paint path. Mutable by the DOM's signature, never mutated here.
 */
const HIDDEN_DASH: number[] = [1, 3];
/** Solid again. The reset, for the same reason. */
const EMPTY_DASH: number[] = [];

/** Shared empties, so clearing the provisional map allocates nothing. */
const EMPTY_TOPS: readonly ProvisionalTop[] = [];
const EMPTY_PROVISIONAL_CELLS: readonly ProvisionalCell[] = [];

/** What the view offers `main.ts` beyond the `View` contract. */
export interface TreemapView extends View {
  /**
   * The cell under the POINTER right now, or `NO_CELL`.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ A CELL INDEX LEAVES THIS VIEW; A COORDINATE NEVER DOES, AND THAT    │
   * │  REPLACES THE `hitTester()` SEAM RATHER THAN WRAPPING IT.                 │
   * │                                                                          │
   * │  The seam handed `main.ts` a function taking WELL pixels, and main was    │
   * │  then the party responsible for producing well pixels from a             │
   * │  `PointerEvent`. It produced them from `#chart`'s rect instead of         │
   * │  `.tm-well`'s — 8px out on both axes — so the HOVER named the neighbour   │
   * │  of the tile the CLICK re-rooted to, at the same pixel, on every tile     │
   * │  edge on the map. See the second box on `WellPoint`.                      │
   * │                                                                          │
   * │  There is no coordinate to get wrong now. The well is this view's         │
   * │  element, so the pointer listeners are this view's, and what crosses the  │
   * │  boundary is an index into the cell table both paths already share.       │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * `NO_CELL` when the pointer is off the well, when a zoom is in flight, or
   * when the point is bare canvas — three different facts with one honest
   * answer, which is that there is no tile to describe.
   *
   * ⚠️ CALL IT IN THE FRAME'S READ PHASE, before any view writes to the DOM. It
   * reads the well's bounding rect; a read after a write forces a reflow.
   */
  pointerCell(): number;
  /**
   * Which cell draws a node, or `-1`.
   *
   * The keyboard cursor's bridge onto the canvas: `focusId` is a node id and
   * the overlay outlines a CELL, so something has to hold the map between them.
   * Rebuilt once per map, never searched per frame.
   */
  cellForNode(nodeId: number): number;
  /**
   * Escape mid-drag. Abandons the gesture without committing it.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ IT ANSWERS WHETHER THERE WAS ONE, AND THE CALLER NEEDS THE ANSWER     │
   * │  RATHER THAN JUST THE EFFECT.                                            │
   * │                                                                          │
   * │  Escape has an ORDERED CHAIN (`lib/keymap.ts`) and abandoning a drag is   │
   * │  not one of its links — it happens before the chain is consulted at all.  │
   * │  A caller that cancelled the gesture and then ran the chain anyway would  │
   * │  make one Escape do two things: drop the marquee AND clear the filter.    │
   * │  `true` means "that press was spent", so `main.ts` can stop there.        │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  cancelGesture(): boolean;
}

export function createTreemapView(deps: TreemapDeps): TreemapView {
  // ⚠️ ITS OWN CONTAINER INSIDE `#chart`, RATHER THAN `#chart` ITSELF. It began
  // as a way to keep two surfaces apart — the sunburst appended straight into
  // the well, and while both existed that would have put four canvases in one
  // element with no way to size or clear one pair without the other. The
  // sunburst is gone and the container stays, because it is still what owns the
  // pair: `.tm-well` is the class the styles layer paints the canvas surface on
  // (`docs/briefs/treemap-context.md`, Chrome CSS classes), and building it here
  // rather than expecting it in the markup means this view depends on no element
  // it does not own.
  const well = document.createElement('div');
  well.className = 'tm-well';
  well.style.position = 'absolute';
  well.style.inset = '0';

  const base = document.createElement('canvas');
  base.setAttribute('role', 'img');
  // Replaced on every map change. Present from mount so the element is never an
  // unlabelled `role="img"`, which is an image a screen reader announces and
  // cannot describe.
  base.setAttribute('aria-label', 'Disk usage treemap');

  // ⚠️ THE OVERLAY IS HIDDEN FROM ACCESSIBILITY. Two images with the same label
  // is one image announced twice, and the second one is a hover treatment that
  // describes nothing on its own. One `role="img"` for the map; the layer over
  // it is decoration.
  const overlay = document.createElement('canvas');
  overlay.setAttribute('aria-hidden', 'true');

  for (const canvas of [base, overlay]) {
    canvas.style.position = 'absolute';
    canvas.style.left = '0';
    canvas.style.top = '0';
  }

  well.append(base, overlay);
  el(IDS.chart).append(well);

  let palette: TreemapPalette = readTreemapPalette(() => '');
  let zoomDurationMs = DEFAULT_ZOOM_MS;
  let modeDurationMs = DEFAULT_MODE_MS;
  let maxDepth = 6;

  let baseCtx: CanvasRenderingContext2D | null = null;
  let overlayCtx: CanvasRenderingContext2D | null = null;
  let cssWidth = 0;
  let cssHeight = 0;
  let dpr = 0;

  let treemap: Treemap | null = null;
  let cells: readonly Cell[] = [];
  /**
   * The stretch from LAYOUT pixels to WELL pixels.
   *
   * ⚠️ NORMALLY EXACTLY 1, AND THE WHOLE REASON IT EXISTS IS THE FEW HUNDRED
   * MILLISECONDS AFTER A RESIZE. `TreemapWire` echoes the viewport it was laid
   * out for precisely so the renderer scales by what it was ANSWERED with
   * rather than by what it asked for. Every pointer point divides by the same
   * factors, in the one place that converts one — see `locate` — so the tile
   * you click is the tile you are pointing at even mid-stretch, and it is also
   * the tile the rail is describing.
   */
  let scaleX = 1;
  let scaleY = 1;

  /**
   * One fill string per cell, rebuilt only when the map, the mode or a token
   * changes.
   *
   * ⚠️ ARRAYS THAT ARE REUSED RATHER THAN REPLACED, and the strings are built
   * HERE rather than in the paint loop — a selection change repaints four
   * thousand tiles, and rebuilding four thousand composites to do it would make
   * command-clicking the most expensive thing in the app.
   */
  const fills: string[] = [];
  /** The ink each label takes, decided from the composited fill. See `lib/rects.ts`. */
  const inks: string[] = [];
  /**
   * What ⌘F matches against: the tile's whole chain as one string.
   *
   * ⚠️ NOT WHAT IS DRAWN. The drawn label is `fitPrefix`'s chain above
   * and a filter that matched only the leaf would fail to find `Users › alex`
   * by typing `Users` — a tile the map is plainly showing you.
   */
  const names: string[] = [];
  /** The one name that identifies the tile. Never dropped. */
  const leafTexts: string[] = [];
  /**
   * The clauses a tile with no size line folds into its name line, longest run
   * first. Refilled per tile; see `foldsLinesIntoName` for the one tile that
   * has any.
   *
   * ⚠️ ONE ARRAY, REFILLED. `ensureLabel` runs per cell per layout rather than
   * per frame, but a fresh pair of strings per synthetic tile per re-root is
   * garbage nobody needs to make.
   */
  const nameClauses: string[] = ['', ''];
  /**
   * The third line's spellings, longest first. Refilled per tile, for the same
   * reason `nameClauses` is one array rather than a pair per tile.
   */
  const extraForms: string[] = ['', ''];
  /**
   * The third line: a fold's largest item, or a closed tile's contents.
   *
   * ⚠️ COMPOSED ONCE PER MAP LIKE THE OTHER TWO, AND IT IS THE ONE THAT COSTS
   * A `formatBytes`. Doing it at paint time would run the formatter over every
   * fold and every closed tile on every ⌘F keystroke.
   */
  const extraTexts: string[] = [];
  /**
   * The third line's SHORTER spelling, where the sentence has one to give.
   *
   * ⚠️ A PARALLEL ARRAY RATHER THAN A PAIR PER CELL, for the reason every other
   * label buffer here is one: `ensureLabel` runs per cell per layout and a pair
   * object per tile would be an allocation per tile on the map's own rebuild
   * path. `''` is "no shorter spelling", which is most tiles — see
   * `labelExtraShort`, which states why the fold's and hidden space's third
   * lines have none.
   */
  const extraShortTexts: string[] = [];
  /**
   * The fourth line: `Grant access`, on the hidden tile and nowhere else.
   *
   * ⚠️ IT DEPENDS ON STATE THAT IS NOT THE MAP, which is why it is rebuilt by
   * `refreshPermissionLines` as well as by `rebuildCells`. The refusal count and
   * the permission both change without the cell table changing — a probe
   * returning after the user has come back from System Settings is exactly that
   * — and a line composed only at map-change would go on offering a route the
   * user has already taken.
   */
  const actionTexts: string[] = [];
  /** Whether each tile has a read-through prefix, which decides its LABEL MODE. */
  let hoistFlags = new Uint8Array(0);
  /** Whether the map draws anything inside each tile. Decides the fill AND the label's room. */
  let leaves = new Uint8Array(0);
  /**
   * The label lines as they will actually be DRAWN — elided to the tile.
   *
   * ⚠️ CACHED PER LAYOUT, NOT PER PAINT, AND THAT IS WHAT MAKES THE ELLIPSIS
   * AFFORDABLE. Truncating is a binary search of `measureText` calls per label;
   * ⌘F repaints the whole base on every keystroke, and a search per label per
   * keystroke would put the filter's responsiveness on the length of the
   * longest folder name in the map. The available width changes only when the
   * map or the well changes, so `labelWidths` records the width each entry was
   * computed for and a repaint that agrees with it measures nothing.
   *
   * `labelSizes` carries the formatted bytes too, so a repaint does not re-run
   * `formatBytes` over every labelled tile either.
   */
  const labelPrefixes: string[] = [];
  const labelNames: string[] = [];
  const labelSizes: string[] = [];
  const labelExtras: string[] = [];
  const labelActions: string[] = [];
  /** The `box.maxWidth` each cached label was elided for. `-1` is "ask again". */
  let labelWidths = new Float64Array(0);
  /**
   * `AppState.deniedCount` and whether Full Disk Access is granted, as the map
   * last heard them.
   *
   * ⚠️ TWO FIELDS OF THE STORE THIS VIEW HAS TO REMEMBER, because the hidden
   * tile's last two lines are the only thing on the canvas that is not a
   * function of the map. `false` for the permission is the correct starting
   * value: unmeasured is not granted (`lib/fda-copy.ts`'s three states over a
   * two-state wire), and `deniedCount` starting at 0 keeps both lines silent
   * until a scan has actually been refused something.
   */
  let deniedCount = 0;
  let fdaGranted = false;
  /** `1` normally; `0.45` or `0.2` under a selection or a filter. */
  let dims = new Float32Array(0);
  /** Cell indices, for the overlay's selection outlines. */
  let selectedCells = new Uint32Array(0);
  let selectedCount = 0;
  /** Scratch for `cellsInRect`, sized with the map so a marquee can never clip. */
  let marqueeBuffer = new Uint32Array(0);
  /** nodeId to cell index. Built once per map; a hover never searches. */
  let cellOfNode = new Map<number, number>();

  let overlayLayer: TreemapOverlay = createTreemapOverlay(maxDepth);
  let overlayDepth = maxDepth;
  /** What the overlay last painted, so a frame where nothing changed does nothing. */
  let paintedCell = NO_CELL;
  let overlayDirty = true;
  /** The KEYBOARD cursor's cell, shown when the pointer has no subject. */
  let focusCell = NO_CELL;

  /** The hidden tile's hatch, rebuilt on a ratio or token change and never per frame. */
  let hatchPattern: CanvasPattern | null = null;
  /** The fold's dot lattice. Same lifetime, same reason — see `createDotPattern`. */
  let dotPattern: CanvasPattern | null = null;

  /**
   * The label pass's memory of `ctx.font`, allocated ONCE.
   *
   * ⚠️ SHARED BY BOTH PAINT LOOPS AND RESET AT THE TOP OF EACH, rather than
   * built per pass: `paintProvisional` runs on every frame of a scan, and the
   * house rule (`AGENTS.md`) is that the repeating path takes no object
   * literals. The two loops never interleave — one owns the base canvas at a
   * time — so one pen is one pass's state.
   */
  const pen: FontPen = { font: '' };

  /**
   * `measureText` against whichever base context is current, allocated ONCE.
   *
   * ⚠️ A STABLE CLOSURE RATHER THAN ONE BUILT PER LABEL. `truncateToWidth` takes
   * its measurer as a parameter so it can be tested without a canvas, and the
   * obvious wiring — `(s) => ctx.measureText(s).width` at the call site — would
   * allocate a closure per labelled tile per layout. This one reads `baseCtx`
   * at call time, so it survives the resize that replaces the context.
   */
  const measureBase = (text: string): number => {
    const ctx = baseCtx;
    return ctx === null ? 0 : ctx.measureText(text).width;
  };

  const pointer: Pointer = createPointer();
  /** Whether the release that is coming still counts. See `GestureGate`. */
  const gate: GestureGate = createGestureGate();

  // What the last render saw, so a notification that changed none of it is free.
  let lastMode: ColourMode = 'size';
  let lastFilter = '';
  let lastSelection: ReadonlyArray<number> | null = null;
  let lastProgress: Progress | null = null;
  /** What `state.activeScanJobId` was when this view last looked. */
  let lastScanJobId: string | null = null;

  // ---- the held frame ------------------------------------------------------
  //
  // ⚠️ THE CANVAS OUTLIVES THE STATE THAT PRODUCED IT, AND THE WINDOW WHERE IT
  // HAS TO IS NOT A CORNER CASE — IT IS EVERY SCAN. See `holdsLastFrame` and
  // the box on `provisionalSource` for the ordering; the short form is that a
  // scan ends in three steps (job done, `scan:ready`, layout) and the middle
  // one leaves the state saying "no map, no scan" while the user is looking at
  // a finished picture. What was already painted is the honest thing to draw.

  /**
   * The last tick that produced a provisional picture. Outlives `state.progress`.
   *
   * ⚠️ IT IS WHAT A RESIZE RE-LAYS FROM, which is the whole reason it is the
   * TICK and not a boolean: the provisional map is laid out AT the well's size
   * (`paintProvisional`: "no scale factor anywhere in here"), so a window
   * dragged during the handoff has to lay the same tops out again rather than
   * stretch pixels. In lockstep with `provisionalCells` — `stopTick` clears
   * both, and nothing else writes either.
   */
  let heldProgress: Progress | null = null;
  /**
   * The base canvas is showing a real picture — a provisional map or a settled
   * one — rather than a bare hatch or nothing.
   *
   * ⚠️ IT CANNOT BE DERIVED FROM THE TABLES, which is the whole reason it is a
   * field. `onMapChanged` empties `cells` the moment the map goes away, so by
   * the time anything asks, the pixels are the only evidence left that there is
   * something worth keeping — and pixels are not a thing this file can query.
   */
  let heldFrame = false;

  // ---- the provisional map -------------------------------------------------
  //
  // ⚠️ IT IS NOT A `Treemap` AND IT NEVER BECOMES ONE. It lives in its own
  // variables rather than being poured into `treemap`, because every consumer of
  // that field — the hit test, the fill cache, the node index, the zoom — is
  // indexed by a wire cell carrying an arena id, and this map's cells carry
  // `-1`. One shared field would make "is this map addressable?" a question each
  // of them had to remember to ask; two fields make it a type.

  let provisionalCells: readonly ProvisionalCell[] = [];
  /** Cell index to ease slot. Rebuilt per tick; grown, never shrunk. */
  let provisionalSlot = new Int32Array(0);
  /** Per slot: the rect the ease starts from, four numbers each. */
  let tickFrom = new Float64Array(0);
  /** Per slot: the rect it ends at. */
  let tickTo = new Float64Array(0);
  /**
   * Per slot: the fill, the ink, the name and the size line.
   *
   * ⚠️ BUILT ONCE PER TICK AND NOT ONCE PER FRAME. A tick arrives ten times a
   * second and each one is eased over 200ms, so the ease loop and the tick rate
   * overlap almost exactly — every frame of the scan is inside an ease. Building
   * fifty composited fill strings and fifty `formatBytes` results per frame
   * would put the scan's whole duration on the allocation path, against a
   * criterion (`docs/tasks.md` P0.5) that is "the heap is flat".
   */
  const tickFills: string[] = [];
  const tickInks: string[] = [];
  const tickNames: string[] = [];
  const tickSizes: string[] = [];
  const tickSlots: TickSlots = createTickSlots();
  let tickStartedAt = 0;
  let tickFrameId = 0;
  let scanTickMs = DEFAULT_SCAN_TICK_MS;
  /**
   * The provisional picture must be rebuilt even though the tick did not change.
   *
   * Set by a resize (the layout is laid out AT the well's size, so there is no
   * stretch to ride) and by a map change (which invalidates it outright).
   */
  let provisionalDirty = false;
  /**
   * The one cell `cellFill` is asked about during a tick, MUTATED rather than
   * rebuilt.
   *
   * A fresh object literal per tile per tick is fifty small objects ten times a
   * second for the whole length of a scan — the house rule (`AGENTS.md`) is
   * that the repeating path takes no object literals, and a scan is the longest
   * repeating path in the product. `kindClass` and `kindShare` never move off
   * their neutral values: there is no snapshot to classify anything against.
   */
  const fillScratch = { kind: 'node', depth: 1, branch: -1, kindClass: '', kindShare: 0 };

  // ---- the zoom ------------------------------------------------------------
  //
  // ⚠️ `treemap` IS THE HIT-TESTABLE TABLE AND IT DOES NOT MOVE UNTIL THE ZOOM
  // LANDS. Mid-flight the tiles on screen are interpolated rects belonging to
  // neither map, so there is no table an index could mean anything against —
  // which is why `pressableCell` answers `NO_CELL` for the duration (for the
  // press AND for the hover) and the swap below is a single assignment at the
  // end.
  let zooming = false;
  let zoomPairing: ZoomPairing | null = null;
  let zoomTarget: Treemap | null = null;
  let zoomStartedAt = 0;
  /**
   * The ONE `requestAnimationFrame` this view owns for its two transitions.
   *
   * ⚠️ ONE HANDLE AND ONE DISPATCHER RATHER THAN A LOOP PER ANIMATION, WHICH IS
   * A CORRECTNESS RULE AND NOT TIDINESS. Two loops can both be live, and both
   * end with a full `clearRect` and a full repaint of the same canvas — so the
   * frame a reader sees is whichever ran second, and the other one's work is a
   * whole map painted and thrown away. They cannot overlap here: `stepFrame`
   * runs exactly one of them, and the zoom wins because a re-root changes which
   * cells exist while a fade only changes their colour. (The tick loop is a
   * third animation and does NOT share this handle — it owns the canvas only
   * while `treemap` is null, which is the one state neither of these can be in.)
   */
  let frameId = 0;
  /**
   * Node id to fill, for the length of one flight.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE FLIGHT CANNOT DERIVE ITS OWN FILLS ANY MORE, AND THAT IS WHAT      │
   * │  THIS EXISTS FOR. A tile's Size fill now depends on its size RANK among   │
   * │  its siblings and on its PARENT'S fill; an `InterpolatedCell` carries     │
   * │  neither — it is a rect, an identity, a branch and a depth, paired across │
   * │  two maps. Recomputing from those four would paint a different colour     │
   * │  from the map the zoom is landing on, and the mismatch would appear as a  │
   * │  recolour at the exact moment the motion stops.                          │
   * │                                                                          │
   * │  So the fills are looked up, and the TARGET's win: the flight ends        │
   * │  exactly on the settled picture, and whatever recolour the re-root        │
   * │  implies happens at t=0 while everything is already moving. A cell the    │
   * │  target does not have — one that is leaving — keeps the source's.         │
   * │                                                                          │
   * │  It also fixes an old inconsistency in passing: the flight used to paint  │
   * │  the branch ramp in BOTH modes, because the Kind fields are not carried   │
   * │  by an interpolated cell either. Now a zoom in Kind mode is Kind          │
   * │  coloured, because the cache it reads was built in the mode on screen.    │
   * │                                                                          │
   * │  Numeric keys, so a per-frame lookup builds no string. The synthetics are │
   * │  deliberately absent: every fold and every hidden tile carries `-1` by    │
   * │  the wire's capability rule, so one entry would answer for all of them —  │
   * │  and their fills are the two greys and the hatch, which need no lookup.   │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  const zoomFillOfNode = new Map<number, string>();
  /** Scratch for the target map's fills at zoom start. Reused, never per frame. */
  const zoomTargetFills: string[] = [];
  /**
   * The fold tint per branch, for the length of one flight.
   *
   * ⚠️ A FOLD HAS NO NODE ID, SO `zoomFillOfNode` CANNOT ANSWER FOR IT — every
   * synthetic tile carries `-1` by the wire's capability rule, and one entry
   * would answer for all of them. The tint depends on the fold's PARENT'S fill,
   * which an interpolated cell does not carry either; what it does carry is
   * `branch`, and `foldGround` already resolves a parentless fold from exactly
   * that. So the six answers (five hues plus the unbranched neutral) are built
   * once at zoom start and indexed per frame, rather than composited per fold
   * per frame against a criterion that is "the heap is flat".
   */
  const zoomFoldFills: string[] = [];

  // ---- the colour-mode cross-fade ------------------------------------------
  //
  // ┌─────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ THE GEOMETRY IS UNTOUCHED, AND THAT IS THE WHOLE POINT OF THE SHARED │
  // │  LAYOUT. Size and Kind are two readings of ONE map: the same cells, the  │
  // │  same rects, the same labels, in different colours. So the fade owns     │
  // │  exactly two arrays — the channels each tile starts from and the ones it │
  // │  ends on — and everything else the paint loop reads is the same object   │
  // │  it was reading before the switch.                                      │
  // │                                                                        │
  // │  ⚠️⚠️ AND THE LABELS ARE NOT SUPPRESSED, WHICH IS THE ONE PLACE THIS      │
  // │  DELIBERATELY DIFFERS FROM THE ZOOM. The zoom hides them because a label │
  // │  travelling and rescaling with its tile is text in motion. Nothing about │
  // │  a label changes across a mode switch — same string, same box, same      │
  // │  position — so hiding it would invent a reflow: the reader would see the │
  // │  words vanish and come back, and read a COLOUR change as a relayout.     │
  // │  The label's INK does not change either, and it used to: it was          │
  // │  re-decided per frame from the interpolated channels. One palette that    │
  // │  never reaches the dark-ink threshold means no frame between two of its   │
  // │  colours can reach it, so the ink is white for the whole flight.          │
  // └─────────────────────────────────────────────────────────────────────────┘
  let fading = false;
  let fadeStartedAt = 0;
  /**
   * Three whole channels per cell, at each end of the fade.
   *
   * ⚠️ TYPED ARRAYS AND NOT TWO STRING ARRAYS, BECAUSE THE FRAME IS THE HOT
   * PATH. A fade frame walks every cell; holding the ends as hexes would mean
   * parsing six characters twice per tile per frame, at 60Hz, for the length of
   * the transition. Parsing happens ONCE, at the start, and the frame does
   * arithmetic. Grown, never shrunk — a map that got smaller and then bigger
   * would otherwise reallocate on every switch.
   */
  let fadeFrom = new Uint8Array(0);
  let fadeTo = new Uint8Array(0);
  /**
   * The settled fills the fade lands on, kept so the last frame is EXACT.
   *
   * ⚠️ THE FLIGHT MUST NOT BE THE THING THAT DECIDES THE FINAL COLOUR. An
   * interpolation at `t = 1` and the real answer agree to a rounding error, and
   * a rounding error in a fill is a tile that is one value off the palette for
   * the rest of the session — invisible, permanent, and impossible to explain
   * later. The landing assigns these strings, which are `buildFills`'s own
   * output for the new mode. Same argument `stepZoom` makes about landing on the
   * real map rather than on `interpolateCells(pairing, 1)`.
   */
  const fadeTargetFills: string[] = [];

  /**
   * Re-read every token off the well.
   *
   * ⚠️ IT DOES NOT REBUILD THE FILLS, AND THE CALLERS DO. Reading a token is
   * cheap; rebuilding four thousand composited fill strings is not, and only
   * two events need both — a contrast change and a colour-mode change. A
   * resize cannot change a token, so it never pays for the rebuild.
   */
  function readTokens(): void {
    const styles = getComputedStyle(well);
    const read: TokenReader = (name) => styles.getPropertyValue(name);
    palette = readTreemapPalette(read);
    // ⚠️ THE DURATION IS A TOKEN AND NOT A CONSTANT. 320ms is the spec's motion
    // table rather than a guess, but it is still a design decision, and a
    // number a designer may want to adjust belongs where the rest of them are.
    zoomDurationMs = cssNumber(read('--dur-zoom'), DEFAULT_ZOOM_MS, 'ms');
    modeDurationMs = cssNumber(read('--dur-mode'), DEFAULT_MODE_MS, 'ms');
    scanTickMs = cssNumber(read('--dur-scan-tick'), DEFAULT_SCAN_TICK_MS, 'ms');

    // Both numbers are the same decision — the fallback and the floor a
    // nonsensical token falls back to — so neither may be spelled as a literal.
    const depth = Math.round(cssNumber(read('--tm-depth'), DEFAULT_DEPTH));
    maxDepth = depth > 0 ? depth : DEFAULT_DEPTH;
    // ⚠️ THE TOKEN IS A FLOOR, NOT THE SIZE. It is the DEFAULT depth's fallback;
    // the map on screen may be deeper (see `mapDepthFromOffsets`), and a token
    // read must never shrink a buffer that a map has already grown.
    ensureOverlayDepth(maxDepth);
  }

  /**
   * Grow the overlay's ancestor buffer to hold a chain this deep.
   *
   * Never shrinks. The buffer is one `Uint32Array` of a handful of entries
   * allocated once per growth, and a map that got deeper and then shallower —
   * a zoom out, a depth control turned down — would otherwise reallocate on
   * every step for no saving anybody could measure.
   */
  function ensureOverlayDepth(want: number): void {
    if (!(want > overlayDepth)) return;
    overlayDepth = want;
    overlayLayer = createTreemapOverlay(want);
  }

  /**
   * Both repeating patterns, rebuilt together.
   *
   * They have the same lifetime for the same two reasons — a pattern is held on
   * the context, so a canvas resize discards it, and both depend on nothing but
   * their tokens and the device pixel ratio — so one function is one place to
   * remember that they must be rebuilt AFTER `sizeCanvas` and never per frame.
   */
  function rebuildPatterns(): void {
    const ctx = baseCtx;
    const ratio = dpr > 0 ? dpr : 1;
    hatchPattern = ctx === null ? null : createHatchPattern(ctx, palette.hatch, ratio);
    dotPattern =
      ctx === null ? null : createDotPattern(ctx, palette.foldDot, palette.foldDotGap, ratio);
  }

  /** Every cached label is stale. Cheap: the next paint recomputes what it draws. */
  function invalidateLabels(): void {
    labelWidths.fill(-1);
  }

  function rebuildFills(mode: ColourMode): void {
    buildFills(cells, mode, palette, fills);

    inks.length = cells.length;
    for (let i = 0; i < cells.length; i += 1) {
      // ⚠️⚠️ WHITE, ALWAYS. THE RUNTIME INK FLIP IS GONE (the 2026-08-18
      // colour-system ruling) AND IT IS NOT A SIMPLIFICATION THAT STANDS ON ITS
      // OWN — IT IS PAID FOR BY THE PALETTE. Read the box on `LABEL_INK_LIGHT_
      // ALPHA` before restoring anything here.
      //
      // What the flip cost: the ink colour changed as you zoomed. A reader
      // seeing dark text on one tile and light text on its neighbour reads that
      // as a STATE — selected, staged, disabled — not as a contrast
      // calculation, because nothing on screen says otherwise. On the shipped
      // palette it fired on ten of sixteen fills, so this was the common case
      // rather than an edge.
      //
      // What replaced it: every fill the map can paint now clears 4.5:1 against
      // white, worst 4.70:1, and the maximum relative luminance across all of
      // them is 0.1734 against a threshold of 0.1992 — so `contrastText` would
      // answer `'light'` for every one of them anyway [verified: run
      // 2026-08-18]. The predicate did not become wrong; it became constant, and
      // a constant is better spelled as one. It is still asserted, over the
      // whole palette, in `renderer-treemap.test.ts`.
      inks[i] = palette.inkLight;
    }
    // A rebuild means the map, the mode or a token moved; the last two can carry
    // a font with them, and the first changes every tile's geometry.
    invalidateLabels();
  }

  /** Everything that is one-per-map: names, buffers, the node index. */
  function rebuildCells(): void {
    const count = cells.length;
    names.length = count;
    leafTexts.length = count;
    extraTexts.length = count;
    extraShortTexts.length = count;
    actionTexts.length = count;
    labelPrefixes.length = count;
    labelNames.length = count;
    labelSizes.length = count;
    labelExtras.length = count;
    labelActions.length = count;
    // ⚠️ THE SAME FLAGS THE FILLS ARE CHOSEN WITH, DERIVED HERE FOR THE LABELS.
    // `buildFills` derives its own (it has a second map to answer for; see
    // `leafFlags`), and this copy is the one the LABEL asks — a tile with no
    // interior may use its whole height rather than only the header strip.
    leaves = leafFlags(cells);
    if (hoistFlags.length !== count) hoistFlags = new Uint8Array(count);
    for (let i = 0; i < count; i += 1) {
      const cell = cells[i];
      if (cell === undefined) {
        names[i] = '';
        leafTexts[i] = '';
        extraTexts[i] = '';
        extraShortTexts[i] = '';
        actionTexts[i] = '';
        hoistFlags[i] = 0;
      } else {
        names[i] = displayName(cell);
        leafTexts[i] = labelLeafName(cell);
        extraTexts[i] = labelExtra(cell, deps.formatBytes, deniedCount);
        extraShortTexts[i] = labelExtraShort(cell);
        actionTexts[i] = labelAction(cell, deniedCount, fdaGranted);
        hoistFlags[i] = hasHoistPrefix(cell) ? 1 : 0;
      }
      labelPrefixes[i] = '';
      labelNames[i] = '';
      labelSizes[i] = '';
      labelExtras[i] = '';
      labelActions[i] = '';
    }
    if (labelWidths.length !== count) labelWidths = new Float64Array(count);
    invalidateLabels();
    if (dims.length !== count) dims = new Float32Array(count);
    dims.fill(1);
    if (marqueeBuffer.length !== count) marqueeBuffer = new Uint32Array(count);
    if (selectedCells.length !== count) selectedCells = new Uint32Array(count);
    selectedCount = 0;

    cellOfNode = new Map<number, number>();
    for (let i = 0; i < count; i += 1) {
      const cell = cells[i];
      // Only real nodes. A synthetic tile carries `-1` by the wire's capability
      // rule, and indexing those would let a lookup for "node -1" answer with
      // whichever fold happened to be last.
      if (cell === undefined || cell.kind !== 'node' || cell.nodeId < 0) continue;
      cellOfNode.set(cell.nodeId, i);
    }
  }

  /**
   * The hidden tile's last two lines, when the permission story moves and the
   * map does not.
   *
   * ⚠️ IT WALKS ONLY `'hidden'` CELLS, AND THERE IS AT MOST ONE. Rebuilding
   * every label would be a `formatBytes` per fold and per closed tile for a
   * change that touches one rectangle; a probe answering after the user comes
   * back from System Settings is a store notification like any other, and this
   * is what keeps that cheap.
   *
   * @returns Whether anything changed, so the caller can skip the repaint.
   */
  function refreshPermissionLines(): boolean {
    let moved = false;
    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i];
      if (cell === undefined || cell.kind !== 'hidden') continue;
      // ⚠️ NO `extraShortTexts` HERE, AND THAT IS A CLAIM RATHER THAN AN
      // OMISSION: `labelExtraShort` answers `''` for every kind but `'node'`,
      // and this loop walks `'hidden'` cells only. A line added there would be
      // a second place the permission story is composed.
      const extra = labelExtra(cell, deps.formatBytes, deniedCount);
      const action = labelAction(cell, deniedCount, fdaGranted);
      if (extra === extraTexts[i] && action === actionTexts[i]) continue;
      extraTexts[i] = extra;
      actionTexts[i] = action;
      // The cached, elided copies were measured from the old strings.
      labelWidths[i] = -1;
      moved = true;
    }
    return moved;
  }

  /** The dim array and the selection outline list, from the current state. */
  function rebuildState(filter: string, selection: ReadonlyArray<number>): void {
    const hasSelection = selection.length > 0;
    // A Set for the membership test: a linear scan per cell would be
    // `cells.length * selection.length`, and a marquee can select hundreds.
    const chosen = hasSelection ? new Set<number>(selection) : null;

    selectedCount = 0;
    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i];
      if (cell === undefined) {
        dims[i] = 1;
        continue;
      }
      const isSelected =
        chosen !== null && cell.kind === 'node' && cell.nodeId >= 0 && chosen.has(cell.nodeId);
      if (isSelected && selectedCount < selectedCells.length) {
        selectedCells[selectedCount] = i;
        selectedCount += 1;
      }
      dims[i] = dimAlphaFor(
        cell,
        !matchesFilter(names[i] ?? cell.name, filter),
        hasSelection,
        isSelected,
        palette.dimFilter,
        palette.dimSelect,
      );
    }
  }

  function measure(): void {
    const rect = well.getBoundingClientRect();
    const nextDpr = globalThis.devicePixelRatio > 0 ? globalThis.devicePixelRatio : 1;
    if (rect.width === cssWidth && rect.height === cssHeight && nextDpr === dpr) return;

    const resized = rect.width !== cssWidth || rect.height !== cssHeight;
    cssWidth = rect.width;
    cssHeight = rect.height;
    dpr = nextDpr;

    baseCtx = sizeCanvas(base, cssWidth, cssHeight, dpr);
    overlayCtx = sizeCanvas(overlay, cssWidth, cssHeight, dpr);
    // ⚠️ AFTER `sizeCanvas`, NOT BEFORE. Setting a canvas's `width` resets its
    // entire context state, and a pattern is held on the context — so a hatch
    // built first would be discarded by the resize that follows it.
    rebuildPatterns();
    recomputeScale();
    // ⚠️ THE LABELS TOO, AND A RESIZE IS THE CASE THAT MAKES THE CACHE'S KEY
    // INSUFFICIENT ON ITS OWN. A window dragged taller changes `scaleY` and
    // not `scaleX`, so every tile's available WIDTH is unchanged while its
    // label MODE can flip from name to name-size — a cache keyed on width
    // alone would keep serving a label with no size line under it.
    invalidateLabels();

    // Mid-zoom the next frame owns the base canvas, and painting the settled
    // map under it flashes the map the zoom is travelling away from.
    if (!zooming) {
      if (treemap === null && provisionalCells.length > 0) {
        // ⚠️ RE-LAID AND CUT, NOT STRETCHED. The settled map rides an affine
        // scale for the few hundred milliseconds a `tree:treemap` round trip
        // takes; the provisional map has no round trip — laying it out again is
        // fifty rectangles of arithmetic — so stretching it would be a worse
        // picture bought with more code. And a resize is not a step in the
        // scan, so it cuts.
        //
        // ⚠️ `heldProgress` RATHER THAN `lastProgress`, AND THE DIFFERENCE IS
        // ONLY VISIBLE INSIDE THE HANDOFF. They are the same object for the
        // whole of a scan; when the scan ends `lastProgress` goes null with the
        // store's counters while the picture stays, and re-laying a held frame
        // needs the tops it was laid from. Passing `lastProgress` here would
        // send a held frame down the branch below and blank it on a resize.
        refreshProvisional(heldProgress, true, lastScanJobId);
      } else {
        // Nothing to hold: either the settled map is about to be repainted, or
        // the well is empty and this clears it. Either way the flag is the
        // truth about the pixels rather than a memory of older ones.
        heldFrame = treemap !== null;
        paintBase(true);
      }
    }
    // The overlay's pixels are gone with the resize and its geometry is stale,
    // so the next frame must repaint rather than believe the cached index.
    if (overlayCtx !== null) overlayLayer.clear(overlayCtx, cssWidth, cssHeight);
    paintedCell = NO_CELL;
    overlayDirty = true;

    // ⚠️ REPORTED AFTER THE STRETCH, NOT INSTEAD OF IT. The affine scale is
    // what the user sees for the round trip; this is what ends it. Reporting
    // without stretching would leave the map the wrong size for as long as the
    // debounce lasts, and stretching without reporting would leave it stretched
    // for good.
    if (resized && cssWidth > 0 && cssHeight > 0) deps.onViewportChange(cssWidth, cssHeight);
  }

  function recomputeScale(): void {
    const map = zooming ? zoomTarget : treemap;
    if (map === null || !(map.width > 0) || !(map.height > 0)) {
      scaleX = 1;
      scaleY = 1;
      return;
    }
    scaleX = cssWidth / map.width;
    scaleY = cssHeight / map.height;
  }

  // ---- painting ------------------------------------------------------------

  /**
   * What a tile wears ON TOP of its fill, by kind.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ IT ASSUMES THE TILE'S ROUNDED PATH IS STILL THE CURRENT PATH, and two │
   * │  of the three branches depend on that. The hatch and the dot lattice are  │
   * │  each a SECOND `fill()` of the same path rather than a save/clip/fillRect/ │
   * │  restore: `fill()` already confines a pattern to the tile, so the obvious │
   * │  version is four calls doing what one does — and it cannot leak outside   │
   * │  the tile, which a bounding-box fill relies on the clip to prevent.       │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE NODE BRANCH IS WHERE NESTING IS NOW DRAWN, AND THE HALF-PIXEL     │
   * │  INSET IS THE WHOLE MECHANISM RATHER THAN A ROUNDING DETAIL.              │
   * │                                                                          │
   * │  A canvas stroke is CENTRED on its path. A 1px stroke of the tile's own   │
   * │  rect therefore puts half its coverage OUTSIDE the tile — over the 2px    │
   * │  gap and onto the neighbour — so it reads as a line between two tiles     │
   * │  rather than as the edge of one, which is the opposite of what nesting    │
   * │  needs to say. Inset by half the width, the stroke lands entirely on the  │
   * │  tile's own outermost row of pixels: a rectangle drawn INSIDE another     │
   * │  rectangle, which is the sentence.                                       │
   * │                                                                          │
   * │  The radius comes in by the same half so the seam stays concentric with   │
   * │  the corner it is drawn inside; `roundedRectPath` refuses a degenerate    │
   * │  rect outright, and `TILE_RADIUS_MIN_HEIGHT` was raised to 14 so the      │
   * │  `r - half` corner is honest wherever a radius survives at all.          │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  function paintTileTexture(
    ctx: CanvasRenderingContext2D,
    kind: string,
    x: number,
    y: number,
    w: number,
    h: number,
    depth: number,
  ): void {
    if (kind === 'hidden') {
      if (hatchPattern !== null) {
        ctx.fillStyle = hatchPattern;
        ctx.fill();
      }
      ctx.strokeStyle = palette.hatchEdge;
      ctx.lineWidth = 1;
      ctx.setLineDash(HIDDEN_DASH);
      ctx.stroke();
      // Reset, because nothing else does: a dash pattern is context state and
      // the next tile's outline would inherit it.
      ctx.setLineDash(EMPTY_DASH);
      return;
    }

    if (kind === 'smaller') {
      // ⚠️ NO NESTING SEAM ON A FOLD, and the lattice is why. A fold has no
      // interior — nothing is ever drawn inside it — so an edge saying "things
      // sit in here" would be a false claim, and the dots already tell the eye
      // this rectangle is a different kind of object from its siblings.
      if (dotPattern !== null) {
        ctx.fillStyle = dotPattern;
        ctx.fill();
      }
      return;
    }

    const width = palette.tileEdgeWidth;
    if (!(width > 0)) return;
    if (!(w - width > 0) || !(h - width > 0)) return;
    // ⚠️ `insetBy`, THE OVERLAY'S OWN FUNCTION, RATHER THAN `x + width / 2`
    // WRITTEN OUT AGAIN. The seam and the hover outline are the same arithmetic
    // for the same reason on two different canvases, and two copies of it are
    // two things a retune has to find. Its comment carries the argument.
    const inner = radiusForDepth(depth, h) - width / 2;
    ctx.beginPath();
    roundedRectPath(
      ctx,
      insetBy(x, width),
      insetBy(y, width),
      w - width,
      h - width,
      inner > 0 ? inner : 0,
    );
    ctx.strokeStyle = palette.tileEdge;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  /** The well hatched edge to edge: a scan with nothing to say about itself yet. */
  function paintBareHatch(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = palette.hatch.ground;
    ctx.fillRect(0, 0, cssWidth, cssHeight);
    if (hatchPattern !== null) {
      ctx.fillStyle = hatchPattern;
      ctx.fillRect(0, 0, cssWidth, cssHeight);
    }
  }

  /**
   * The provisional map: what a scan looks like while it is still counting.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE SAME PAINT AS THE SETTLED MAP, DELIBERATELY, RIGHT DOWN TO THE    │
   * │  LABEL THRESHOLDS. `docs/briefs/treemap-context.md` decision 5 makes the  │
   * │  scanning state a provisional MAP rather than a spinner, and a map that   │
   * │  drew itself with its own rules would be a second visual language the     │
   * │  user has to learn and then unlearn 40 seconds later. The tiles are the   │
   * │  branch ramp at depth 1; the remainder is the hatch; the type is the      │
   * │  type. What changes at `scan:ready` is the DATA, and it should look like  │
   * │  it.                                                                     │
   * │                                                                          │
   * │  ⚠️ AND EVERY RECT IS EASED, PAIRED BY NAME. The subtotals are running,   │
   * │  so tiles change places between ticks; snapping them would flicker ten    │
   * │  times a second, and pairing them positionally would ease two unrelated   │
   * │  folders into each other. Top-level names are stable for a whole scan,    │
   * │  which is the identity `TickSlots` keys on.                              │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ NO SCALE FACTOR ANYWHERE IN HERE. The provisional layout is laid out at
   * the well's own size and re-laid on resize, so layout pixels ARE well pixels.
   * The settled map's `scaleX`/`scaleY` exist for the few hundred milliseconds
   * between a resize and the `tree:treemap` round trip that answers it; there is
   * no round trip here.
   */
  function paintProvisional(): void {
    const ctx = baseCtx;
    if (ctx === null) return;
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    if (!(cssWidth > 0) || !(cssHeight > 0)) return;

    if (provisionalCells.length === 0) {
      paintBareHatch(ctx);
      return;
    }

    const t = tickProgress(performance.now() - tickStartedAt, scanTickMs, prefersReducedMotion());

    const fonts = labelFonts(
      palette.fontUi,
      palette.fontNum,
      palette.labelSize,
      palette.labelWeight,
    );
    pen.font = '';
    ctx.textBaseline = 'top';

    // From 1: cells[0] is the root cell and the canvas surface IS the root.
    for (let i = 1; i < provisionalCells.length; i += 1) {
      const cell = provisionalCells[i];
      if (cell === undefined) continue;
      const slot = provisionalSlot[i] ?? -1;
      if (slot < 0) continue;

      const at = slot * 4;
      const x = ease(tickFrom[at], tickTo[at], t);
      const y = ease(tickFrom[at + 1], tickTo[at + 1], t);
      const w = ease(tickFrom[at + 2], tickTo[at + 2], t);
      const h = ease(tickFrom[at + 3], tickTo[at + 3], t);
      if (!(w > 0) || !(h > 0)) continue;

      ctx.beginPath();
      roundedRectPath(ctx, x, y, w, h, radiusForDepth(cell.depth, h));
      ctx.fillStyle = tickFills[slot] ?? palette.smaller;
      ctx.fill();
      // ⚠️ THE REMAINDER IS THE ONLY NON-NODE A PROVISIONAL MAP EMITS, so the
      // kind is passed straight through rather than tested for `!== 'node'` as
      // it used to be. If `layoutProvisional` ever emits a fold, it gets the
      // fold's treatment here instead of being hatched as unsurveyed space.
      paintTileTexture(ctx, cell.kind, x, y, w, h, cell.depth);

      // ⚠️ NO PREFIX AND NO LEAF, WHICH IS THE TRUTH ABOUT A RUNNING SCAN. A
      // `top` message carries a NAME and a byte total and nothing else — there
      // is no chain to have read through and no interior to have closed — so
      // the provisional map never reaches the three-line mode or the third line,
      // and passing anything but `false` here would reserve room for words it
      // has none of.
      //
      // ⚠️ AND NO `Grant access` EITHER, THOUGH THE REMAINDER TILE CARRIES THE
      // SAME `kind: 'hidden'` AND THE SAME HATCH. It is `not counted yet` — a
      // scan that has not finished, not a finding — and offering a permission
      // route against it would blame Full Disk Access for a walk still in
      // progress, on every scan of every healthy disk. The two `''` arguments
      // below are that decision; see `PROVISIONAL_REMAINDER_NAME` for the same
      // rule applied to the tile's own name.
      // The settled map's kind veto, applied to the map a scan draws. The
      // remainder tile is `kind: 'hidden'` and a rotated `not counted yet` says
      // even less than a rotated fold does — see `labelModeForKind`.
      //
      // ⚠️ NO THIRD ARGUMENT, AND THE OMISSION IS THE CLAIM. Since the
      // visual-target pass a COUNTED fold may rotate; a provisional map emits
      // exactly one non-node tile and it is the remainder, `kind: 'hidden'`
      // (see `paintTileTexture`'s note two blocks up). Passing a count here
      // would be inventing one for a tile that has none.
      const mode = labelModeForKind(deps.labelMode(w, h, false), cell.kind);
      if (mode === 'none') continue;
      const box = labelBox(
        x,
        y,
        w,
        h,
        mode,
        deps.headerHeight(mode),
        deps.padForDepth(cell.depth),
        false,
      );
      if (box === null) continue;

      paintLabel(
        ctx,
        pen,
        box,
        tickInks[slot] ?? palette.inkLight,
        fonts,
        '',
        tickNames[slot] ?? '',
        box.showSize ? (tickSizes[slot] ?? '') : '',
        '',
        '',
      );
    }
  }

  /** One component of the eased rect. `undefined` cannot reach this in practice; guarded anyway. */
  function ease(from: number | undefined, to: number | undefined, t: number): number {
    const a = from ?? 0;
    const b = to ?? 0;
    return a + (b - a) * t;
  }

  /**
   * Room for this many slots. Grown, never shrunk — a scan only gains entries.
   *
   * ⚠️ CALLED WITH THE COUNT AFTER EVERY SLOT IS ASSIGNED, WHICH IS WHY THE
   * TICK IS TWO PASSES. Sizing to an upper bound instead would reallocate both
   * arrays on the second tick of every scan for room nothing ever uses, and
   * "the heap is flat" is a criterion about exactly that.
   */
  function ensureSlotCapacity(slotCount: number): void {
    if (tickFrom.length >= slotCount * 4) return;
    const grownFrom = new Float64Array(slotCount * 4);
    grownFrom.set(tickFrom);
    tickFrom = grownFrom;
    const grownTo = new Float64Array(slotCount * 4);
    grownTo.set(tickTo);
    tickTo = grownTo;
  }

  /**
   * One provisional label line, truncated to the tile the tick is heading for.
   *
   * `''` when the tile will not print that line at all, which is what the paint
   * loop would decide anyway — computing it here means the ease never asks.
   */
  function truncateTick(
    text: string,
    kind: string,
    w: number,
    h: number,
    depth: number,
    isSize: boolean,
  ): string {
    const ctx = baseCtx;
    if (ctx === null) return text;
    // The same two arguments `paintProvisional` passes, and for the same reason:
    // a running scan has no chain and no closed interior.
    //
    // ⚠️ AND THE SAME KIND VETO, because this decides what the tile the tick is
    // heading FOR will print. A mode computed here that disagreed with the one
    // `paintProvisional` computes would truncate against a line that is never
    // drawn — the two must ask exactly the same question, INCLUDING the
    // omitted fold count: both pass none, because a provisional map has no
    // folds to count.
    const mode = labelModeForKind(deps.labelMode(w, h, false), kind);
    if (mode === 'none') return '';
    const box = labelBox(0, 0, w, h, mode, deps.headerHeight(mode), deps.padForDepth(depth), false);
    if (box === null || (isSize && !box.showSize)) return '';

    const fonts = labelFonts(
      palette.fontUi,
      palette.fontNum,
      palette.labelSize,
      palette.labelWeight,
    );
    setFont(
      ctx,
      pen,
      isSize ? fonts.size : box.mode === 'rot-name' ? fonts.rot : box.mode === 'name' ? fonts.nameCompact : fonts.name,
    );
    // The settled map's rule, applied to the map a scan draws: a name that does
    // not fit is cut, a NUMBER that does not fit is dropped. See `sizeLineText`.
    if (isSize) return sizeLineText(measureBase, text, box.maxWidth);
    return box.mode === 'name'
      ? middleElide(measureBase, text, box.maxWidth)
      : truncateToWidth(measureBase, text, box.maxWidth);
  }

  /**
   * A new tick: lay the subtotals out again and ease the difference.
   *
   * ⚠️ THE EASE THAT WAS RUNNING BECOMES THE NEW ONE'S STARTING POINT, RATHER
   * THAN BEING ABANDONED AT ITS TARGET. A `progress` tick arrives ten times a
   * second and each ease lasts 200ms, so ticks overlap by design: almost every
   * one of them lands while the last is still travelling. Restarting from the
   * previous TARGET would snap each tile forward the moment a tick arrived,
   * which is the flicker the ease exists to remove — so the frozen intermediate
   * rect is what the next ease departs from, and the motion bends instead.
   *
   * @param cut Skip the animation and land immediately. A resize, where the map
   *   is a new layout for a new viewport rather than a step in the same one.
   */
  function retargetProvisional(
    tops: readonly ProvisionalTop[],
    bytesExpected: number,
    cut: boolean,
  ): void {
    const provisional = deps.provisional;
    if (provisional === undefined) return;

    const held = tickProgress(
      performance.now() - tickStartedAt,
      scanTickMs,
      prefersReducedMotion(),
    );
    const heldSlots = tickSlots.count;
    for (let s = 0; s < heldSlots; s += 1) {
      const at = s * 4;
      for (let k = 0; k < 4; k += 1) {
        tickFrom[at + k] = ease(tickFrom[at + k], tickTo[at + k], held);
      }
    }

    const layout = provisional.layout(tops, bytesExpected, cssWidth, cssHeight);
    // ⚠️ THE SAME `tops`, SO THE SAME ORDER. The engine guarantees `layout` lays
    // the entries out in exactly `order`'s order, which is the only reason cell
    // `i` can be named by entry `i - 1` — a `Cell` carries no name of its own.
    const order = provisional.order(tops);
    const cells = layout.cells;

    // Pass one: identity. Every tile gets its slot before anything is written,
    // so the arrays are grown once, to the size they actually need.
    if (provisionalSlot.length < cells.length) provisionalSlot = new Int32Array(cells.length);
    for (let i = 1; i < cells.length; i += 1) {
      const cell = cells[i];
      if (cell === undefined) continue;
      const name = cell.kind === 'node' ? (order[i - 1]?.name ?? '') : PROVISIONAL_REMAINDER_NAME;
      provisionalSlot[i] = tickSlots.slotFor(tickKeyFor(cell.kind, name));
    }
    ensureSlotCapacity(tickSlots.count);

    // Pass two: geometry and type. A slot at or above the count this tick
    // STARTED with is one nothing has ever been drawn at — an entering tile.
    for (let i = 1; i < cells.length; i += 1) {
      const cell = cells[i];
      if (cell === undefined) continue;
      const name = cell.kind === 'node' ? (order[i - 1]?.name ?? '') : PROVISIONAL_REMAINDER_NAME;
      const slot = provisionalSlot[i] ?? 0;

      const at = slot * 4;
      // ⚠️ AN ENTERING TILE APPEARS AT ITS TARGET RATHER THAN FLYING IN. It is a
      // folder the scanner has only just reached; animating its arrival from a
      // corner, or growing it from nothing, would assert that it MOVED — and on
      // a map whose only claim is that area is size, a tile that is briefly the
      // wrong size is a tile that is briefly lying.
      if (slot >= heldSlots || cut) {
        tickFrom[at] = cell.x;
        tickFrom[at + 1] = cell.y;
        tickFrom[at + 2] = cell.w;
        tickFrom[at + 3] = cell.h;
      }
      tickTo[at] = cell.x;
      tickTo[at + 1] = cell.y;
      tickTo[at + 2] = cell.w;
      tickTo[at + 3] = cell.h;

      fillScratch.kind = cell.kind;
      fillScratch.depth = cell.depth;
      fillScratch.branch = cell.branch;
      const fill = cellFill(
        fillScratch,
        // ⚠️ ALWAYS SIZE MODE, WHATEVER THE TOOLBAR SAYS. Kind colour is a
        // per-node classification read out of the SNAPSHOT, and there is no
        // snapshot yet — so the Kind mode would paint fifty identical
        // unclassified tiles and call it a colour scheme. The structural colour
        // is true at every tick, and the toolbar's choice takes effect on the
        // map that can honour it.
        'size',
        palette,
        // ⚠️ EVERY PROVISIONAL TILE IS A CONTAINER, WHICH IS THE HONEST ANSWER
        // RATHER THAN THE CONVENIENT ONE. The scan has not looked inside any of
        // these folders yet, so the map cannot say whether one is the end of the
        // road — and the leaf fill is a CLAIM ("nothing more in here") that a
        // running scan is in no position to make. It would also flip to the
        // container fill at `scan:ready` on most of them, which is a recolour of
        // the whole map at the one moment the user is reading it.
        false,
        // No parent to composite over: every provisional tile is at depth 1, and
        // the only thing that reads a parent fill is the fold tint, which
        // resolves a depth-1 fold from its own branch instead.
        null,
      );
      tickFills[slot] = fill;
      // White, always — see `rebuildFills`. A provisional tile is a branch fill
      // like any other, so it is covered by the same palette-wide assertion.
      tickInks[slot] = palette.inkLight;

      // ⚠️ TRUNCATED AGAINST THE TILE THIS TICK IS HEADING FOR, ONCE PER TICK.
      // The same rule the settled map follows — truncate per layout, never per
      // paint — applied to the layout the tick just produced. A tick arrives ten
      // times a second and each rect is then eased for 200ms, so measuring per
      // frame would put a binary search per label on every frame of a scan,
      // against the flat-heap criterion. The cost is that a tile which is
      // SHRINKING carries its target's label for the length of one ease, which
      // can overhang by a few pixels for under 200ms; a tile that is growing is
      // never wrong.
      tickNames[slot] = truncateTick(name, cell.kind, cell.w, cell.h, cell.depth, false);
      tickSizes[slot] = truncateTick(
        deps.formatBytes(Number(cell.size)),
        cell.kind,
        cell.w,
        cell.h,
        cell.depth,
        true,
      );
    }

    provisionalCells = cells;
    tickStartedAt = performance.now();
    paintProvisional();
    if (tickFrameId === 0) tickFrameId = requestAnimationFrame(stepTick);
  }

  /** One frame of the tick ease. Stops itself when the rects have landed. */
  function stepTick(): void {
    tickFrameId = 0;
    if (treemap !== null || zooming || provisionalCells.length === 0) return;
    paintProvisional();
    const t = tickProgress(performance.now() - tickStartedAt, scanTickMs, prefersReducedMotion());
    if (t < 1) tickFrameId = requestAnimationFrame(stepTick);
  }

  /** Drop the provisional map entirely. A new scan, or a settled one arriving. */
  function stopTick(): void {
    if (tickFrameId !== 0) {
      cancelAnimationFrame(tickFrameId);
      tickFrameId = 0;
    }
    provisionalCells = EMPTY_PROVISIONAL_CELLS;
    // In lockstep with the cells: the tick is kept only to re-lay them.
    heldProgress = null;
    tickSlots.reset();
    tickFills.length = 0;
    tickInks.length = 0;
    tickNames.length = 0;
    tickSizes.length = 0;
  }

  /**
   * Draw whatever this tick has earned: a map, a bare hatch, or nothing.
   *
   * ⚠️ AT `scan:ready` THE REAL LAYOUT CUTS IN AND NEVER TWEENS, which is the
   * same correctness rule `shouldZoomTween` states for a rescan, arriving by a
   * different road. The provisional map's tiles are paired BY NAME and the
   * settled map's are paired BY ARENA INDEX; there is no shared identity to
   * interpolate across, so a tween would have to invent one. It would look like
   * a transition and it would assert a relationship that does not exist.
   * `onMapChanged` stops the tick and paints the settled map in the same breath.
   */
  function refreshProvisional(
    progress: Progress | null,
    cut: boolean,
    activeScanJobId: string | null,
  ): void {
    if (
      provisionalSource(false, progress, deps.provisional !== undefined) === 'map' &&
      progress !== null
    ) {
      heldProgress = progress;
      heldFrame = true;
      retargetProvisional(progress.tops ?? EMPTY_TOPS, progress.bytesExpected ?? 0, cut);
      return;
    }
    // ⚠️ AND THIS IS WHERE EVERY SCAN USED TO GO BLANK. The state stops backing
    // the picture one IPC event before the replacement is even asked for, so
    // "nothing to draw" and "nothing to draw YET" arrive here as the same
    // arguments. `holdsLastFrame` separates them by job identity; the frame is
    // left exactly as it was painted, ease landed, and the settled map cuts in
    // over it when it lands.
    if (holdsLastFrame(heldFrame, heldProgress?.jobId ?? null, activeScanJobId)) return;
    heldFrame = false;
    stopTick();
    paintBase(true);
  }

  /**
   * Make sure cell `i`'s two label lines are truncated for THIS box, then leave.
   *
   * ⚠️ IT WRITES `ctx.font` THROUGH THE PEN RATHER THAN AROUND IT. `measureText`
   * answers for whatever face the context is holding, so the name has to be
   * measured in the name font and the size line in the size font — and the pen
   * is the paint loop's memory of that same field. Setting the font behind the
   * pen's back would leave it believing a face the context no longer has, and
   * the very next label would be drawn in the wrong one.
   *
   * The cost is paid once per cell per layout. A repaint whose boxes agree with
   * the cache — a filter keystroke, a selection change, a contrast flip — falls
   * out at the first line.
   */
  function ensureLabel(
    ctx: CanvasRenderingContext2D,
    i: number,
    cell: Cell,
    box: LabelBox,
    fonts: LabelFonts,
  ): void {
    if (labelWidths[i] === box.maxWidth) return;
    labelWidths[i] = box.maxWidth;

    // ⚠️ THE FACE IS SET THROUGH THE PEN, NOT AROUND IT, FOR EVERY LINE.
    // `measureText` answers for whatever face the context is holding, so each
    // line has to be measured in the face it will be DRAWN in — and the pen is
    // the paint loop's memory of that same field. Setting it behind the pen's
    // back would leave it believing a face the context no longer has.
    setFont(ctx, pen, box.mode === 'rot-name' ? fonts.rot : box.mode === 'name' ? fonts.nameCompact : fonts.name);
    const leaf = leafTexts[i] ?? names[i] ?? cell.name;
    if (cell.kind === 'node') {
      // ⚠️ THE LEAF NAME IS MIDDLE-ELIDED IN THE COMPACT MODE AND CUT IN THE
      // ROOMY ONES. A compact tile is a narrow one, and a narrow tile's label is
      // usually a FILE name — whose extension is on the end. The wide modes have
      // room for enough of a name that the front of it identifies the tile.
      labelNames[i] =
        box.mode === 'name'
          ? middleElide(measureBase, leaf, box.maxWidth)
          : truncateToWidth(measureBase, leaf, box.maxWidth);
    } else {
      // ⚠️ A SYNTHETIC TILE'S LABEL IS A SENTENCE THIS APP WROTE, SO IT IS
      // SHORTENED RATHER THAN ELIDED — see `fitComposedName`, which is also why
      // `108 …ems` is gone.
      //
      // ⚠️ THE CLAUSES ARE OFFERED ONLY WHERE THE LINES THEY STAND IN FOR ARE
      // NOT DRAWN. `showSize` false means the geometry refused the size row
      // (and with it the third and fourth), which is exactly the case
      // `foldsLinesIntoName` exists for; where the rows ARE drawn, folding
      // their text into the name too would print the same fact twice.
      const folds = !box.showSize && foldsLinesIntoName(cell);
      nameClauses[0] = folds ? deps.formatBytes(sizeLineBytes(cell)) : '';
      nameClauses[1] = folds ? (extraTexts[i] ?? '') : '';
      // ⚠️ THE LADDER IS DERIVED FROM THE CELL HERE RATHER THAN CACHED PER MAP.
      // This runs once per cell per LAYOUT (the width guard at the top returns
      // on every repaint that agrees), which is exactly when the old cache was
      // read — so the cache bought one array lookup and cost a second place
      // where the fold's spellings were decided. See `altLeafNames`.
      const fitted = fitComposedName(
        measureBase,
        leaf,
        nameClauses,
        altLeafNames(cell),
        box.maxWidth,
      );
      // ┌─────────────────────────────────────────────────────────────────────┐
      // │  ⚠️⚠️ AND THIS IS THE SECOND HALF OF THE `recomposes` PROMISE        │
      // │  `paintBase` MAKES TO `labelModeForKind`, WITHOUT WHICH LIFTING THE  │
      // │  HATCH'S VETO WOULD BE A REGRESSION RATHER THAN A FIX.               │
      // │                                                                    │
      // │  A rotated tile prints ONE line, so when the room runs out           │
      // │  `fitComposedName` falls to its rung 3 — the head alone. On the      │
      // │  hidden tile that head is `hidden space`: a CATEGORY, sideways, at   │
      // │  `LABEL_QUIET_ALPHA`, over a hatch that already says the same thing. │
      // │  That is exactly what the kind veto existed to prevent, and it is    │
      // │  what the tile would degrade to at every window one step below the   │
      // │  one this fix is for. So the line is kept only while a clause        │
      // │  survived it, and the tile is silent otherwise — which is where it   │
      // │  was before, rather than somewhere worse.                            │
      // │                                                                    │
      // │  ⚠️ IT IS SCOPED BY `folds` AND NOT BY MODE ALONE, so a rotated FOLD │
      // │  is untouched: `foldsLinesIntoName` is `'hidden'`-only, a fold's     │
      // │  clauses are therefore empty, and its head `{n} smaller items` IS a  │
      // │  quantity — the distinction `labelModeForKind`'s table draws.        │
      // │                                                                    │
      // │  ⚠️⚠️ AND IT IS ABOUT THE ROTATED MODE ONLY, WHICH IS NARROWER THAN   │
      // │  THIS BOX READS. `fitComposedName` answers `''` in the HORIZONTAL    │
      // │  modes too — that is its rung 5, moved here in this same pass — and  │
      // │  there the size, third and action lines are fitted separately and    │
      // │  drew anyway. Launch QA found the hatch printing `34.9 GB` and       │
      // │  `Grant access` under no name at all. The general rule is one rule   │
      // │  for every mode and every caller, and it lives at `paintLabel`; this │
      // │  guard stays because it is a different question — whether a line     │
      // │  that DID fit says enough to be worth drawing.                       │
      // └─────────────────────────────────────────────────────────────────────┘
      labelNames[i] =
        folds && box.mode === 'rot-name' && !rotatedLineSaysEnough(fitted, leaf) ? '' : fitted;
    }

    if (box.showPrefix) {
      setFont(ctx, pen, fonts.prefix);
      // ⚠️ MEASURED AGAINST THE CHAIN, NOT AGAINST THE COMPOSED STRING. This
      // was `middleElide` over `labelPrefix`'s output, which cut names in half
      // on ordinary two-link chains because the elider could not see the link
      // boundaries the composer had been so careful about. `fitPrefix` holds
      // the links and drops whole ones; the box on it carries the measurement.
      labelPrefixes[i] = fitPrefix(measureBase, cell, box.maxWidth);
    } else {
      labelPrefixes[i] = '';
    }

    if (!box.showSize) {
      labelSizes[i] = '';
      labelExtras[i] = '';
      labelActions[i] = '';
      return;
    }
    setFont(ctx, pen, fonts.size);
    // ⚠️ `sizeLineText`, NOT `truncateToWidth`. A size that does not fit is
    // dropped rather than cut — the reason is on `sizeLineText`, and it is that
    // a truncated number is a wrong number.
    labelSizes[i] = sizeLineText(
      measureBase,
      deps.formatBytes(sizeLineBytes(cell)),
      box.maxWidth,
    );

    if (!box.showExtra) {
      labelExtras[i] = '';
      labelActions[i] = '';
      return;
    }
    setFont(ctx, pen, fonts.extra);
    // ⚠️ THE THIRD LINE IS DROPPED RATHER THAN CUT, AND IT USED TO BE CUT. The
    // old argument was that `largest Xcode.app 28.…` still says what the biggest
    // thing in there is CALLED, which is the half a reader came for — true of
    // the fold's line and false of the closed-leaf line, which is where the
    // width actually runs out. `372 items, none ov…` says nothing at all, and
    // seven tiles on the shipped map were printing exactly that
    // [verified: launching 2026-08-17]. A cut sentence is not wrong the way a
    // cut number is; it is noise, and noise is what the calm passes are for.
    // See `fitOrDrop` for the three lines and their three rules.
    //
    // ⚠️⚠️ AND IT IS ASKED FOR A SHORTER SPELLING BEFORE IT IS DROPPED, WHICH
    // IS WHAT MADE THE RULE AFFORDABLE. `fitOrDrop` on the long form alone was
    // losing 11 of 13 third lines at the shipped map box — the sentence the
    // design mock puts on its four largest tiles, reaching two of them. The
    // rungs are `fitLongestOrDrop`'s and the last resort is still this one's:
    // a whole spelling, or none of it, never part of one.
    extraForms[0] = extraTexts[i] ?? '';
    extraForms[1] = extraShortTexts[i] ?? '';
    labelExtras[i] = fitLongestOrDrop(measureBase, extraForms, box.maxWidth);

    if (!box.showAction) {
      labelActions[i] = '';
      return;
    }
    // ⚠️ DROPPED TOO, AND FOR THE SHARPEST VERSION OF THE REASON. `Grant acc…`
    // on a rectangle that opens System Settings when clicked is a control whose
    // label the reader has to guess at; a hidden tile too narrow for two words
    // simply does not offer the route on the canvas, and ⌘, still does.
    setFont(ctx, pen, fonts.action);
    labelActions[i] = fitOrDrop(measureBase, actionTexts[i] ?? '', box.maxWidth);
  }

  function paintBase(withLabels: boolean): void {
    const ctx = baseCtx;
    if (ctx === null) return;

    if (treemap === null) {
      // ┌─────────────────────────────────────────────────────────────────────┐
      // │  ⚠️ THE HELD SETTLED FRAME IS NEITHER REPAINTED NOR CLEARED, AND    │
      // │  THE GUARD IS HERE RATHER THAN AT THE CALLERS BECAUSE THE CALLERS   │
      // │  ARE NOT THE ONES THAT KNOW.                                       │
      // │                                                                    │
      // │  A rescan nulls `treemap` at `applyScanReady` and `onMapChanged`   │
      // │  empties the cell table with it, so from here there is nothing left │
      // │  to paint the old map FROM — the pixels are the last copy. Every    │
      // │  ordinary repaint would therefore clear and draw nothing: the       │
      // │  selection reset that rides `applyScanReady` (a fresh arena         │
      // │  renumbers ids, so `selectedIds` goes to `NO_SELECTION`) reaches    │
      // │  `paintBase` on the same notification, and one `clearRect` is the   │
      // │  whole blank. A held PROVISIONAL frame falls through instead: its   │
      // │  cells are still here, so it is repainted from them.                │
      // └─────────────────────────────────────────────────────────────────────┘
      if (heldFrame && provisionalCells.length === 0) return;
      ctx.clearRect(0, 0, cssWidth, cssHeight);
      if (lastProgress !== null || provisionalCells.length > 0) paintProvisional();
      return;
    }
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    if (!(cssWidth > 0) || !(cssHeight > 0)) return;

    // ⚠️ THE FONT STRINGS ARE BUILT ONCE PER PASS, NOT PER TILE. Assigning
    // `ctx.font` reparses a CSS shorthand; building the shorthand as well, four
    // thousand times, is a string concatenation per tile in the one loop that
    // is already the most expensive thing this view does.
    const fonts = labelFonts(
      palette.fontUi,
      palette.fontNum,
      palette.labelSize,
      palette.labelWeight,
    );
    pen.font = '';
    ctx.textBaseline = 'top';

    // ⚠️ FROM 1, NOT 0. `cells[0]` is the root cell: it covers the whole
    // viewport and is never painted, because the canvas surface IS the root.
    // Painting it would put an opaque rectangle under every tile and make the
    // 4px gaps read as the root's own colour rather than as space.
    for (let i = 1; i < cells.length; i += 1) {
      const cell = cells[i];
      if (cell === undefined) continue;

      const x = cell.x * scaleX;
      const y = cell.y * scaleY;
      const w = cell.w * scaleX;
      const h = cell.h * scaleY;
      // Conservation emits tiles at zero area whenever the bytes are real and
      // the room is not. They stay in the map — the number is the point — and
      // they are not drawn, because there is nothing to draw.
      if (!(w > 0) || !(h > 0)) continue;

      ctx.globalAlpha = dims[i] ?? 1;
      ctx.beginPath();
      roundedRectPath(ctx, x, y, w, h, radiusForDepth(cell.depth, h));
      ctx.fillStyle = fills[i] ?? palette.smaller;
      ctx.fill();
      paintTileTexture(ctx, cell.kind, x, y, w, h, cell.depth);

      if (!withLabels) continue;

      // ⚠️ THE THIRD ARGUMENT IS WHAT THE LAYOUT WAS ASKED, RESTATED. Omitting
      // it would give a hoisted tile the two-line mode while the layout had
      // already reserved 56px for three — a band of unexplained emptiness at
      // the top of every read-through folder on the map. See `hasHoistPrefix`.
      // ⚠️ THE KIND VETO SITS ON THE ENGINE'S ANSWER, NOT INSIDE IT. See
      // `labelModeForKind`: the engine's `labelMode` takes no kind, so it cannot
      // know that a counted fold has something to say sideways and a bare
      // category does not.
      //
      // ⚠️⚠️ THE FOURTH ARGUMENT IS A PROMISE THIS LOOP KEEPS TWO FUNCTIONS
      // AWAY, AND IT IS THE ONLY `true` IN THE FILE. It says: this caller
      // re-composes a synthetic's label for the room it has and DROPS it when
      // only the bare category fits. `ensureLabel` is where both halves happen —
      // `fitComposedName` with the size clause, then `rotatedLineSaysEnough`.
      // The two provisional call sites pass nothing, because they hand
      // `paintLabel` pre-elided strings and have no clause to put back.
      const mode = labelModeForKind(
        deps.labelMode(w, h, hoistFlags[i] === 1),
        cell.kind,
        cell.foldedCount,
        true,
      );
      if (mode === 'none') continue;
      const box = labelBox(
        x,
        y,
        w,
        h,
        mode,
        deps.headerHeight(mode),
        deps.padForDepth(cell.depth),
        leaves[i] === 1,
      );
      if (box === null) continue;

      ensureLabel(ctx, i, cell, box, fonts);
      paintLabel(
        ctx,
        pen,
        box,
        inks[i] ?? palette.inkLight,
        fonts,
        labelPrefixes[i] ?? '',
        labelNames[i] ?? '',
        labelSizes[i] ?? '',
        labelExtras[i] ?? '',
        labelActions[i] ?? '',
        palette.accent,
      );
    }

    // ⚠️ RESET, BECAUSE NOTHING ELSE SETS IT. `globalAlpha` is context state that
    // survives the frame, and neither the overlay nor the next pass assigns it —
    // so a repaint would inherit whatever the last dimmed tile left here and
    // draw the entire map translucent.
    ctx.globalAlpha = 1;
  }

  /**
   * Paint one frame of the zoom.
   *
   * ⚠️ THE BASE CANVAS IS REPAINTED IN FULL, WHICH IS THE ONE PLACE THE TWO-
   * CANVAS SPLIT DOES NOT HELP. Every tile is at a new rect on every frame, so
   * there is nothing to cache and no overlay trick to play.
   *
   * ⚠️ AND THE LABELS ARE SUPPRESSED FOR THE FLIGHT. `docs/design.md`'s rule
   * that the map's text is never animated: a label travelling and rescaling
   * with its tile is text in motion, and a label that stayed put while its tile
   * left is worse. The accessible sentence has already jumped to the new root —
   * see `startZoom` — so nothing is lost but 320ms of type.
   */
  function paintZoom(frameCells: readonly ZoomFrameCell[]): void {
    const ctx = baseCtx;
    if (ctx === null) return;
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    if (!(cssWidth > 0) || !(cssHeight > 0)) return;

    for (let i = 0; i < frameCells.length; i += 1) {
      const cell = frameCells[i];
      if (cell === undefined) continue;
      if (cell.depth < 1) continue;
      // A fully faded tile still costs a path and a fill. Skipping it is the
      // difference between drawing the union of both maps for the whole
      // transition and drawing it only while it is visible.
      if (cell.alpha <= 0.004) continue;

      const x = cell.x * scaleX;
      const y = cell.y * scaleY;
      const w = cell.w * scaleX;
      const h = cell.h * scaleY;
      if (!(w > 0) || !(h > 0)) continue;

      ctx.globalAlpha = cell.alpha;
      ctx.beginPath();
      roundedRectPath(ctx, x, y, w, h, radiusForDepth(cell.depth, h));
      // Looked up, never derived — see `zoomFillOfNode`. The two synthetics
      // answer for themselves, and the `??` is a colour rather than a crash for
      // a cell that somehow belongs to neither map.
      ctx.fillStyle =
        cell.kind === 'hidden'
          ? palette.hatch.ground
          : cell.kind === 'smaller'
            ? (zoomFoldFills[cell.branch >= 0 ? cell.branch : zoomFoldFills.length - 1] ??
              palette.smaller)
            : (zoomFillOfNode.get(cell.nodeId) ?? palette.smaller);
      ctx.fill();
      // ⚠️ NO NESTING SEAM FOR THE LENGTH OF THE FLIGHT, and it is the same
      // ruling `docs/design.md` makes about the labels: what travels is the
      // SHAPES. A hairline redrawn on four thousand interpolated rects per frame
      // is a second path and a second stroke per tile in the one loop that has
      // nothing to cache — and the seam it draws is a statement about nesting
      // that the tiles are, for 320ms, in the middle of rearranging.
      if (cell.kind === 'hidden' && hatchPattern !== null) {
        ctx.fillStyle = hatchPattern;
        ctx.fill();
      } else if (cell.kind === 'smaller' && dotPattern !== null) {
        ctx.fillStyle = dotPattern;
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }

  function repaintOverlay(): void {
    const ctx = overlayCtx;
    if (ctx === null) return;
    overlayLayer.paint(
      ctx,
      cells,
      paintedCell,
      selectedCells,
      selectedCount,
      isMarqueeing(pointer) ? pointer : null,
      palette,
      cssWidth,
      cssHeight,
      scaleX,
      scaleY,
    );
  }

  function onMapChanged(): void {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ ASKED BEFORE `stopTick`, WHICH CLEARS ONE OF ITS OWN INPUTS.      │
    // │                                                                      │
    // │  "The map went away" is TWO events and this doc comment used to name  │
    // │  one of them. A rescan lands `scan:ready` while the previous scan's   │
    // │  map is still on screen, so `treemap` goes null HERE, and the layout  │
    // │  for the scan that just finished is an IPC round trip behind it —     │
    // │  the same handoff `refreshProvisional` holds through, arriving by the │
    // │  other road. Held, this repaints nothing and the finished picture     │
    // │  stands until the new one cuts in over it.                            │
    // │                                                                      │
    // │  The TABLES still go, and that is the point rather than a compromise: │
    // │  `cells` is emptied, the overlay is cleared and the AX name drops to  │
    // │  the generic one, so nothing on the held frame can be hovered,        │
    // │  focused, staged or spoken. It is a picture of what was there, and    │
    // │  for the length of the round trip that is all it claims to be.        │
    // └───────────────────────────────────────────────────────────────────────┘
    const keep =
      treemap === null && holdsLastFrame(heldFrame, heldProgress?.jobId ?? null, lastScanJobId);

    // Either a settled map has arrived — which the provisional one has nothing
    // to say to, and cuts — or the map went away, in which case the next tick
    // rebuilds the provisional picture from scratch against a fresh scan.
    stopTick();
    // ⚠️ AND THE FADE STOPS DEAD RATHER THAN LANDING. Its two channel buffers
    // are indexed BY CELL, and the cell table is about to be a different one —
    // a landing would write the old map's colours into the new map's slots by
    // position. `rebuildFills` below is what produces the right ones.
    fading = false;
    if (!zooming) cancelFrame();
    provisionalDirty = true;

    if (treemap === null) {
      heldFrame = keep;
      cells = [];
      fills.length = 0;
      inks.length = 0;
      names.length = 0;
      leafTexts.length = 0;
      extraTexts.length = 0;
      extraShortTexts.length = 0;
      actionTexts.length = 0;
      labelPrefixes.length = 0;
      labelNames.length = 0;
      labelSizes.length = 0;
      labelExtras.length = 0;
      labelActions.length = 0;
      hoistFlags = new Uint8Array(0);
      leaves = new Uint8Array(0);
      selectedCount = 0;
      cellOfNode = new Map<number, number>();
      base.setAttribute('aria-label', 'Disk usage treemap');
    } else {
      heldFrame = true;
      cells = treemap.cells;
      // Before anything can hover: the buffer the ancestor walk writes into has
      // to hold THIS map's deepest chain, whatever the depth token says.
      ensureOverlayDepth(mapDepthFromOffsets(treemap.depthOffsets.length));
      rebuildCells();
      rebuildFills(lastMode);
      rebuildState(lastFilter, lastSelection ?? []);
      base.setAttribute(
        'aria-label',
        treemapLabel(treemap.rootName, speakBytes(treemap.rootSizeBytes)),
      );
    }

    recomputeScale();
    // Held, the pixels ARE the picture and there is nothing left to paint them
    // from — see the box at the top. `paintBase` would refuse anyway; not
    // calling it is what says so.
    if (!keep) paintBase(true);
    if (overlayCtx !== null) overlayLayer.clear(overlayCtx, cssWidth, cssHeight);
    paintedCell = NO_CELL;
    focusCell = NO_CELL;
    overlayDirty = true;
  }

  // ---- the one frame loop --------------------------------------------------

  /**
   * Advance whichever transition is live. See `frameId` for why there is one.
   *
   * ⚠️ THE ZOOM WINS WHEN BOTH SOMEHOW ARE. A re-root changes WHICH CELLS EXIST
   * and the fade indexes its two channel buffers by cell — so a fade frame
   * running against a half-swapped table would read another map's colours by
   * position. `startZoom` lands any fade before it begins, so this branch is a
   * belt on top of that rather than the mechanism.
   */
  function stepFrame(now: number): void {
    frameId = 0;
    if (zooming) stepZoom(now);
    else if (fading) stepFade(now);
  }

  /** Ask for a frame, unless one is already coming. */
  function requestFrame(): void {
    if (frameId === 0) frameId = requestAnimationFrame(stepFrame);
  }

  function cancelFrame(): void {
    if (frameId === 0) return;
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  // ---- the zoom lifecycle --------------------------------------------------

  function stopZoom(): void {
    zooming = false;
    // ⚠️ ONLY IF NOTHING ELSE WANTS THE FRAME. The handle is shared, so
    // cancelling it unconditionally here would silently stop a fade that a
    // landing zoom has just uncovered.
    if (!fading) cancelFrame();
    zoomPairing = null;
    // The lookup holds one string per node of two whole maps; a flight that has
    // ended has no reader for them.
    zoomFillOfNode.clear();
    zoomTargetFills.length = 0;
    zoomFoldFills.length = 0;
  }

  /**
   * Land the zoom: adopt the target as the real map and repaint it exactly.
   *
   * ⚠️ THE SWAP IS ONE ASSIGNMENT AND IT IS THE ONLY MOMENT THE CELL TABLE
   * CHANGES. Everything downstream — the hit test, the ancestor walk, the fill
   * cache, the node index — is indexed into `treemap.cells`, so a table that
   * changed halfway through a frame would have the overlay outlining one map's
   * ancestors over another map's tiles.
   */
  function landZoom(): void {
    stopZoom();
    treemap = zoomTarget;
    zoomTarget = null;
    onMapChanged();
  }

  function stepZoom(now: number): void {
    const pairing = zoomPairing;
    const zoom = deps.zoom;
    if (pairing === null || zoom === undefined) {
      landZoom();
      return;
    }

    const elapsed = now - zoomStartedAt;
    if (elapsed >= zoomDurationMs) {
      // ⚠️ THE LAST FRAME IS THE REAL MAP, NOT `interpolateCells(pairing, 1)`.
      // The two agree — the engine asserts it — but only one of them leaves the
      // map in a state the hit test can be run against, and stopping one frame
      // short of that is how a map ends up looking right and hovering wrong.
      landZoom();
      return;
    }

    paintZoom(zoom.interpolateCells(pairing, zoom.ease(elapsed / zoomDurationMs)));
    requestFrame();
  }

  // ---- the colour-mode cross-fade ------------------------------------------

  /** Room for one map's worth of channels at each end. Grown, never shrunk. */
  function ensureFadeCapacity(count: number): void {
    const want = count * 3;
    if (fadeFrom.length >= want) return;
    fadeFrom = new Uint8Array(want);
    fadeTo = new Uint8Array(want);
  }

  /**
   * Land the fade: adopt the target fills exactly and repaint once.
   *
   * @param paint `false` when the caller is about to repaint anyway, so the map
   *   is not drawn twice in one turn.
   */
  function landFade(paint: boolean): void {
    if (!fading) return;
    fading = false;
    if (!zooming) cancelFrame();
    for (let i = 0; i < cells.length; i += 1) {
      const fill = fadeTargetFills[i];
      if (fill === undefined) continue;
      fills[i] = fill;
      // White, always — see `rebuildFills`. Landing must agree with the frames
      // before it, and with `rebuildFills`, or the ink would blink at the join.
      inks[i] = palette.inkLight;
    }
    if (paint && !zooming) paintBase(true);
  }

  function stepFade(now: number): void {
    const count = cells.length;
    const elapsed = now - fadeStartedAt;
    if (!(elapsed < modeDurationMs) || count === 0) {
      landFade(true);
      return;
    }

    const t = elapsed / modeDurationMs;
    for (let i = 0; i < count; i += 1) {
      const at = i * 3;
      const r = fadeChannel(fadeFrom[at] ?? 0, fadeTo[at] ?? 0, t);
      const g = fadeChannel(fadeFrom[at + 1] ?? 0, fadeTo[at + 1] ?? 0, t);
      const b = fadeChannel(fadeFrom[at + 2] ?? 0, fadeTo[at + 2] ?? 0, t);
      fills[i] = hexOfRgb(r, g, b);
      // ⚠️ THE PER-FRAME RE-DECISION IS GONE WITH THE FLIP, AND THE HAZARD IT
      // EXISTED FOR WENT WITH IT. It was there because a tile whose two modes
      // wanted different inks crosses the threshold somewhere INSIDE the
      // transition, so deciding at either end left a label unreadable for half
      // of it. With both modes drawn from one palette that never reaches the
      // threshold, no interpolated frame can either: a linear blend between two
      // colours of luminance <= 0.1734 cannot exceed 0.1734, so there is no
      // crossing to catch. That is arithmetic, not a measurement of the frames.
      inks[i] = palette.inkLight;
    }
    // ⚠️ LABELS DRAWN, NOT SUPPRESSED — see the fade's box above. Nothing about
    // them changes across a mode switch, so hiding them would invent a reflow.
    paintBase(true);
    requestFrame();
  }

  /**
   * Begin a cross-fade from the fills on screen to `mode`'s.
   *
   * ⚠️ IT STARTS FROM WHATEVER IS PAINTED, NOT FROM THE PREVIOUS MODE'S PALETTE.
   * Toggling twice inside 180ms is one gesture a reader will make, and a fade
   * that restarted from the old mode would jump backwards to a colour the map
   * had already left.
   *
   * @returns `false` when the fade was refused, in which case the caller applies
   *   the mode outright — no map, no room, reduced motion, or a zoom that owns
   *   the frame.
   */
  function startFade(mode: ColourMode): boolean {
    const count = cells.length;
    if (treemap === null || count === 0) return false;
    if (zooming) return false;
    if (!(cssWidth > 0) || !(cssHeight > 0)) return false;
    // ⚠️ ASKED PER SWITCH RATHER THAN CACHED AT MOUNT, for `canZoom`'s reason:
    // the preference can be turned on mid-session.
    if (prefersReducedMotion()) return false;

    buildFills(cells, mode, palette, fadeTargetFills);
    ensureFadeCapacity(count);
    for (let i = 0; i < count; i += 1) {
      const from = parseHex(fills[i] ?? '');
      const to = parseHex(fadeTargetFills[i] ?? '');
      // ⚠️ ONE UNPARSEABLE END REFUSES THE WHOLE FADE, RATHER THAN LEAVING THAT
      // TILE OUT OF IT. Every fill the scheme computes is an opaque hex, so this
      // is the case where a token has been retuned into `rgb()` or `color()` —
      // and the alternatives are both worse than not animating: a tile
      // interpolating from a failed parse is 180ms of black, and a per-cell
      // exemption is a second array to keep in step for a case that has never
      // happened. Refusing puts the map straight into the new mode, which is
      // exactly what the reader asked for.
      if (from === null || to === null) return false;
      const at = i * 3;
      fadeFrom[at] = from.r;
      fadeFrom[at + 1] = from.g;
      fadeFrom[at + 2] = from.b;
      fadeTo[at] = to.r;
      fadeTo[at + 1] = to.g;
      fadeTo[at + 2] = to.b;
    }

    fading = true;
    fadeStartedAt = performance.now();
    requestFrame();
    return true;
  }

  /**
   * Fill the flight's lookup: the target's colours, then the source's for
   * whatever the target does not have.
   *
   * Two O(n) passes on a click. The target's pass is the same work `landZoom`
   * will do again through `rebuildFills`, and paying it twice is the price of
   * not threading a half-built cache through the landing — a zoom is a human
   * gesture, and `buildFills` is about a millisecond on a real volume
   * `[verified: run 2026-08-17 — node, 4000 chained composites ≈ 1.2ms]`.
   */
  function buildZoomFills(from: Treemap, to: Treemap): void {
    zoomFillOfNode.clear();
    // The five hues, then the unbranched neutral at the end — see `zoomFoldFills`.
    zoomFoldFills.length = 0;
    for (const branch of palette.branch) zoomFoldFills.push(foldFill(branch.base, palette));
    // ⚠️ FLAT, NOT A TINT OF ITSELF. The branchless fold is the one case
    // `foldGround` answers `null` for, and the settled map paints it as the bare
    // token — a flight that tinted it here would recolour that tile the instant
    // the motion stopped, which is the exact failure `zoomFillOfNode` exists to
    // prevent one line down.
    zoomFoldFills.push(palette.smaller);
    buildFills(to.cells, lastMode, palette, zoomTargetFills);
    for (let i = 0; i < to.cells.length; i += 1) {
      const cell = to.cells[i];
      if (cell === undefined || cell.kind !== 'node' || cell.nodeId < 0) continue;
      zoomFillOfNode.set(cell.nodeId, zoomTargetFills[i] ?? palette.smaller);
    }
    for (let i = 0; i < from.cells.length; i += 1) {
      const cell = from.cells[i];
      if (cell === undefined || cell.kind !== 'node' || cell.nodeId < 0) continue;
      if (zoomFillOfNode.has(cell.nodeId)) continue;
      zoomFillOfNode.set(cell.nodeId, fills[i] ?? palette.smaller);
    }
  }

  function startZoom(from: Treemap, to: Treemap): void {
    const zoom = deps.zoom;
    if (zoom === undefined) return;

    // ⚠️ ANY FADE LANDS FIRST, AND NOT ONLY BECAUSE THEY SHARE A FRAME.
    // `buildZoomFills` reads `fills[i]` for every node the TARGET map does not
    // have, and mid-fade those strings are interpolated colours belonging to
    // neither mode — so a tile leaving the map would fly out in a blend and the
    // flight would end on a palette the settled map never contained. The paint
    // is skipped because `startZoom` repaints on its own first frame.
    landFade(false);
    buildZoomFills(from, to);
    zoomPairing = zoom.matchCells(from.cells, to.cells);
    zoomTarget = to;
    zooming = true;
    zoomStartedAt = performance.now();
    recomputeScale();

    // ⚠️ THE ACCESSIBLE SENTENCE JUMPS TO THE NEW ROOT AT THE START, RATHER
    // THAN AT THE END. It is TEXT, and `docs/design.md`'s rule that the map's
    // text is never animated applies to it: the user clicked a thing to make it
    // the root, and the map should say so immediately rather than 320ms later.
    // The SHAPES are what travel.
    base.setAttribute('aria-label', treemapLabel(to.rootName, speakBytes(to.rootSizeBytes)));

    // The hover treatment belongs to a table that is about to stop existing.
    if (overlayCtx !== null) overlayLayer.clear(overlayCtx, cssWidth, cssHeight);
    paintedCell = NO_CELL;
    focusCell = NO_CELL;
    overlayDirty = true;

    requestFrame();
  }

  function canZoom(from: Treemap | null, to: Treemap | null): boolean {
    return shouldZoomTween(from, to, {
      hasZoomDeps: deps.zoom !== undefined,
      // ⚠️ ASKED PER RE-ROOT RATHER THAN CACHED AT MOUNT. The preference can be
      // turned on mid-session, and a map that read it once would keep animating
      // for the rest of the session.
      reducedMotion: prefersReducedMotion(),
      viewportArea: cssWidth * cssHeight,
    });
  }

  // ---- the size, ratio and contrast watches --------------------------------

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => measure()).observe(well);
  }

  /**
   * The increased-contrast watch.
   *
   * ⚠️ WITHOUT IT THE ACCESSIBILITY PALETTE ONLY ARRIVES ON THE NEXT RESIZE.
   * The stylesheet is free to re-point any `--tm-*` inside
   * `@media (prefers-contrast: more)`, and `readTreemapPalette` picks that up —
   * but only when something asks it to read. Turning Increase Contrast on is
   * not a resize and does not change the device pixel ratio, so nothing else
   * here would notice, and the map would keep the low-contrast palette while
   * every other surface in the app had switched.
   */
  if (typeof globalThis.matchMedia === 'function') {
    globalThis.matchMedia('(prefers-contrast: more)').addEventListener('change', () => {
      readTokens();
      rebuildPatterns();
      // ⚠️ A FADE IN FLIGHT IS ABANDONED RATHER THAN LANDED, BECAUSE THE PALETTE
      // IT WAS FLYING BETWEEN NO LONGER EXISTS. Both of its ends were built from
      // the tokens this listener has just replaced; `rebuildFills` recomputes
      // the mode's fills against the new ones, which is the correct destination
      // and is where the fade was going anyway.
      fading = false;
      if (!zooming) cancelFrame();
      rebuildFills(lastMode);
      if (!zooming) paintBase(true);
      overlayDirty = true;
    });
  }

  /**
   * The device pixel ratio watch.
   *
   * ⚠️ A `ResizeObserver` IS NOT ENOUGH, AND THE CASE IT MISSES IS THE COMMON
   * ONE: dragging the window from a Retina display to an external monitor
   * changes `devicePixelRatio` WITHOUT changing the well's CSS size, so no
   * resize fires and the canvas keeps its old backing store — a map that goes
   * soft, or crunchy, on exactly the machine setup this app is for.
   *
   * The query has to be rebuilt after every change, because it names the ratio
   * it was created for and stops being the interesting question the moment that
   * ratio is the current one.
   */
  let dprQuery: MediaQueryList | null = null;
  function onDprChange(): void {
    measure();
    watchDpr();
  }
  function watchDpr(): void {
    if (typeof globalThis.matchMedia !== 'function') return;
    dprQuery?.removeEventListener('change', onDprChange);
    const ratio = globalThis.devicePixelRatio > 0 ? globalThis.devicePixelRatio : 1;
    dprQuery = globalThis.matchMedia(`(resolution: ${ratio}dppx)`);
    dprQuery.addEventListener('change', onDprChange);
  }

  readTokens();
  watchDpr();
  measure();

  // ---- the pointer ---------------------------------------------------------
  //
  // ⚠️ ON THE WELL, NOT THE WINDOW, AND WITH POINTER CAPTURE. A marquee that
  // leaves the well mid-drag must keep receiving moves — otherwise releasing
  // outside the map leaves the machine in `'dragging'` forever and the next
  // click is swallowed. Capture is what makes the release arrive here whatever
  // it is over.

  /**
   * The cell a pointer can act on, or `NO_CELL`. The root cell is not one.
   *
   * ⚠️ IT IS ALSO THE HOVER'S ANSWER, AND THAT IS THE POINT RATHER THAN A
   * SAVING. Click and hover asking two different functions is how they came to
   * disagree at the same pixel (see `WellPoint`); one function cannot.
   *
   * ⚠️ SUPPRESSED FOR THE WHOLE OF A ZOOM FLIGHT, and refusing is the correct
   * answer rather than a convenient one: mid-zoom the tiles on screen are
   * interpolated rects belonging to neither map, so an index into either table
   * names something that is not under the cursor. `main.ts` turns the `NO_CELL`
   * into `renderHover(state, null)`, so the inspector resets for the duration
   * instead of describing a tile that has moved out from under the pointer.
   *
   * @param x LAYOUT pixels, from `at.layoutX`. Never a client coordinate.
   */
  function pressableCell(x: number, y: number): number {
    if (treemap === null || zooming) return NO_CELL;
    const index = deps.hitTest(treemap, x, y);
    if (index === null || index <= 0) return NO_CELL;
    return index;
  }

  /**
   * Where the pointer was last seen, in CLIENT pixels, and whether it is on the
   * well at all.
   *
   * ⚠️ CLIENT PIXELS ARE THE ONLY SPACE WORTH REMEMBERING BETWEEN EVENTS. A
   * well point goes stale the moment the well moves or the map is re-laid — a
   * band appearing above the chart, or the 150 ms stretch after a resize — and
   * a stale one is a hover answering for a tile that is no longer under the
   * hand. The event's own numbers never go stale; `locate` re-derives the rest
   * from them at the moment somebody asks.
   *
   * Three numbers in view scope rather than an object, for `WellPoint`'s reason.
   */
  let pointerClientX = -1;
  let pointerClientY = -1;
  let pointerOnWell = false;

  /** The resolved point. One, reused. See `WellPoint`. */
  const at = createWellPoint();

  /**
   * ⚠️⚠️ THE ONE CONVERSION FROM A CLIENT POINT TO THIS MAP, AND THE ONLY PLACE
   * IN THE APP THAT MAY READ THE WELL'S RECT FOR A POINT.
   *
   * `measure()` reads the same rect for its SIZE, which is a different question
   * with no origin in it. Everything that asks WHERE — the press, the marquee,
   * the release and the hover — comes through here, so there is exactly one
   * expression in the product that can be wrong about which element the pointer
   * is measured against. It was wrong in `main.ts` for the whole branch; see the
   * second box on `WellPoint`.
   *
   * ⚠️ THE RECT IS READ FRESH EVERY TIME RATHER THAN CACHED AT `measure`. A
   * `ResizeObserver` fires when the well changes SIZE; the well's ORIGIN also
   * moves when something above it does — the status band docking or dismissing
   * is exactly that — and a cached origin would put the whole map back out of
   * step with the cursor in the one situation nobody would think to re-test.
   * From the hover it is one read at the top of a frame, before any view writes
   * to the DOM, which is the read-then-write order that costs no reflow.
   */
  function locate(clientX: number, clientY: number): void {
    const rect = well.getBoundingClientRect();
    mapClientPoint(at, clientX, clientY, rect.left, rect.top, scaleX, scaleY);
  }

  well.addEventListener('pointerdown', (event: PointerEvent) => {
    // Primary button only. A right-click is the context menu's, and a middle
    // click that started a marquee would be a marquee nobody could finish.
    if (event.button !== 0) return;
    // ⚠️ THE PROVISIONAL MAP IS INERT, AND THE REFUSAL IS AT THE PRESS RATHER
    // THAN AT THE COMMIT. Its cells carry no arena id, so there is nothing a
    // gesture could act on — but a press that started the machine anyway would
    // still draw a marquee on the overlay and still commit a "clicked bare
    // canvas" release, which clears a selection. Never starting the gesture is
    // the only version with nothing left to remember.
    if (treemap === null) return;
    gate.arm();
    // ⚠️ THE ORIGIN GOES IN IN WELL PIXELS AND THE CELL IS LOOKED UP IN LAYOUT
    // PIXELS. See `WellPoint` for what happens when those two are swapped —
    // it is not visible until the window is being resized, and then it clears
    // the selection on an ordinary click.
    locate(event.clientX, event.clientY);
    pressPointer(
      pointer,
      at.wellX,
      at.wellY,
      pressableCell(at.layoutX, at.layoutY),
      event.metaKey,
    );
    well.setPointerCapture(event.pointerId);
  });

  well.addEventListener('pointermove', (event: PointerEvent) => {
    // ⚠️ THE HOVER'S RECORD IS THE EVENT'S OWN CLIENT NUMBERS AND NOTHING
    // DERIVED FROM THEM. See `pointerClientX`: a well point remembered here
    // would be a well point the next frame believes after the well has moved.
    pointerClientX = event.clientX;
    pointerClientY = event.clientY;
    pointerOnWell = true;

    // ⚠️ THE MARQUEE IS IN WELL PIXELS, NOT LAYOUT PIXELS, AND SO IS THE PRESS
    // THAT STARTED IT (`WellPoint`). The rectangle is where the user's hand
    // is; the cells it selects are resolved by scaling at release, once, rather
    // than by moving the rectangle away from the pointer sixty times a second.
    locate(event.clientX, event.clientY);
    if (movePointer(pointer, at.wellX, at.wellY)) {
      overlayDirty = true;
    }
  });

  // ⚠️ ON THE WELL RATHER THAN ON `#chart`, AND THE 8px BETWEEN THEM IS THE
  // WHOLE DIFFERENCE. `--tm-well-pad` is canvas-free: there is no tile under it,
  // so a pointer in the pad is a pointer off the map, and the inspector resets
  // exactly as `docs/tasks.md` P0.5 requires. main.ts used to own this listener
  // on the outer element, which made the pad count as "inside" and asked the hit
  // test about a point the map does not cover.
  //
  // ⚠️ NOT FIRED WHILE THE POINTER IS CAPTURED, which is correct rather than a
  // hole: a marquee dragged off the well is still that marquee, and the release
  // — wherever it lands — is what ends it. The implicit release at `pointerup`
  // delivers the leave afterwards if the hand really is outside.
  well.addEventListener('pointerleave', () => {
    pointerOnWell = false;
  });

  /** A committed marquee to the node ids it caught, in WELL pixels. */
  function marqueeNodes(x0: number, y0: number, x1: number, y1: number): number[] | null {
    if (treemap === null) return null;
    const count = deps.cellsInRect(
      treemap,
      x0 / (scaleX > 0 ? scaleX : 1),
      y0 / (scaleY > 0 ? scaleY : 1),
      x1 / (scaleX > 0 ? scaleX : 1),
      y1 / (scaleY > 0 ? scaleY : 1),
      marqueeBuffer,
    );
    const ids: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const cell = cells[marqueeBuffer[i] ?? 0];
      if (cell !== undefined && cell.kind === 'node' && cell.nodeId >= 0) ids.push(cell.nodeId);
    }
    return ids;
  }

  /**
   * What a release is dispatched against.
   *
   * ⚠️ `cells` IS A GETTER RATHER THAN A VALUE, because the cell table is
   * REPLACED on every re-root, resize and depth change. A context built once
   * around the array itself would dispatch a click against the map that was on
   * screen when the view was mounted.
   */
  const gestureCtx: GestureContext = {
    get cells(): readonly ZoomTargetCell[] {
      return cells;
    },
    actions: deps.actions,
    marqueeNodes,
    // A getter for the same reason `cells` is one: the permission and the
    // refusal count both move without this object being rebuilt, and a value
    // captured at mount would answer for a scan that had not happened yet.
    get grantAccessOffered(): boolean {
      return offersGrantAccess(deniedCount, fdaGranted);
    },
  };

  function commit(event: PointerEvent): void {
    locate(event.clientX, event.clientY);
    commitGesture(gate, pointer, gestureCtx, at.wellX, at.wellY);
    overlayDirty = true;
  }

  well.addEventListener('pointerup', commit);
  well.addEventListener('pointercancel', () => {
    // ⚠️ THE GATE IS CLOSED HERE TOO, EVEN THOUGH THE SPECIFICATION SAYS NO
    // `pointerup` FOLLOWS A `pointercancel`. It costs one call, and the cost of
    // being wrong about a browser's event ordering is the selection the user
    // built disappearing on a release nobody expected.
    gate.interrupt();
    cancelPointer(pointer);
    overlayDirty = true;
  });

  return {
    render(state: Readonly<AppState>): void {
      // ⚠️ READ AND RECORDED BEFORE THE MAP BLOCK, BECAUSE `onMapChanged` IS
      // ONE OF ITS READERS. A rescan's `scan:ready` arrives one notification
      // after the job's own "done" — which is what nulls this — and the map
      // block below is where that `scan:ready` lands. Recorded after it, the
      // hold would be decided against the id of a scan that had already
      // finished, and a rescan would blank exactly where a first scan does not.
      const activeScanJobId = state.activeScanJobId;
      const scanChanged = activeScanJobId !== lastScanJobId;
      lastScanJobId = activeScanJobId;

      // Identity, not equality. `store.setTreemap` replaces the object wholesale
      // on every re-root, resize and depth change, and every other notification
      // — a progress tick at 10 Hz — leaves it alone.
      const settled = zooming ? zoomTarget : treemap;
      if (state.treemap !== settled) {
        // ⚠️ A SECOND RE-ROOT MID-FLIGHT LANDS THE FIRST ONE INSTANTLY RATHER
        // THAN BLENDING INTO IT. Blending would mean starting a zoom from a set
        // of interpolated rects, and `matchCells` pairs MAPS — there is no cell
        // table describing a half-finished frame to hand it. Landing first is
        // one assignment, always correct, and reads as a fast double-click
        // rather than as a glitch.
        if (zooming) landZoom();

        const from = treemap;
        const to = state.treemap;
        if (canZoom(from, to) && from !== null && to !== null) {
          startZoom(from, to);
        } else {
          treemap = to;
          onMapChanged();
        }
      }

      // ⚠️ THE REFRESH RUNS AFTER THE MAP BLOCK AND THE FIELDS ARE READ BEFORE
      // IT, WHICH IS ONE ORDERING DOING TWO JOBS AND NOT AN ACCIDENT.
      //
      // `deniedCount` is retained past `scan:ready` by the store and `fda` is
      // re-probed when the user comes back from System Settings, so both can
      // move while the cell table does not — and the hidden tile's last two
      // lines are the only thing on this canvas that is not a function of the
      // map. Read AFTER the map block, a scan landing would compose those lines
      // from the previous scan's numbers and then repaint the whole map a
      // second time to correct them, at the exact moment the user is reading
      // it. Read before, `rebuildCells` composes them right the first time and
      // the refresh below finds nothing to change; the repaint is then spent
      // only on the case it is for, which is the permission moving under a map
      // that did not.
      const nextDenied = state.deniedCount;
      const nextGranted = state.fda?.granted === true;
      const permissionMoved = nextDenied !== deniedCount || nextGranted !== fdaGranted;
      deniedCount = nextDenied;
      fdaGranted = nextGranted;

      // The provisional picture. `store.applyProgress` replaces the object on
      // every tick, so identity is the whole change detection — and `tops` rides
      // that same object (`shared/ipc.ts`: it "piggybacks on the existing
      // cadence rather than arriving as its own event").
      //
      // ⚠️ AND THE WATCHED JOB IS PART OF THE CHANGE DETECTION NOW, WHICH IS
      // THE ONLY SIGNAL THE START OF A SCAN GIVES THIS VIEW. `watchScan` sets
      // an id and nulls the counters in one notification: no map, no progress,
      // no tick yet — identical, field for field, to the handoff a held frame
      // is being kept through. Without this the previous scan's picture would
      // stand into the new scan's first frames and only be replaced when its
      // first tick arrived; with it, `holdsLastFrame` is asked on that exact
      // notification and discards a picture the new job does not own.
      const progress = state.treemap === null ? state.progress : null;
      if (progress !== lastProgress || scanChanged || provisionalDirty) {
        lastProgress = progress;
        provisionalDirty = false;
        if (treemap === null && !zooming) refreshProvisional(progress, false, activeScanJobId);
      }

      const mode = state.prefs.colourMode ?? 'size';
      if (mode !== lastMode) {
        lastMode = mode;
        // ⚠️ THE FADE IS ASKED FIRST AND ANSWERS WHETHER IT TOOK THE JOB. It
        // refuses on no map, no room, a zoom in flight, reduced motion or a
        // palette it cannot interpolate — and every one of those wants the
        // SHIPPED behaviour, which is the mode applied outright. Writing it this
        // way round means the cut is one branch rather than five conditions
        // spelled twice.
        if (!startFade(mode)) {
          rebuildFills(mode);
          if (!zooming) paintBase(true);
        }
      }

      if (state.filter !== lastFilter || state.selectedIds !== lastSelection) {
        lastFilter = state.filter;
        lastSelection = state.selectedIds;
        rebuildState(lastFilter, lastSelection);
        if (!zooming) paintBase(true);
        overlayDirty = true;
      }

      // ⚠️ THE KEYBOARD CURSOR, MADE VISIBLE ON THE MAP FOR THE FIRST TIME.
      // `store.highlightId` is `hoverId ?? focusId`, and this is that expression
      // spread across the two entry points: `renderHover` gets the pointer's
      // subject sixty times a second, and this is the fallback it uses when
      // there is none. Written this way round because `renderHover` is the hot
      // path and must not read the store.
      // The hidden tile's last two lines, when the permission story moved under
      // a map that did not. If the map DID change, `rebuildCells` has already
      // composed them from the values read at the top of this pass, so this
      // walks one cell, finds it unchanged and paints nothing — see the box
      // above the read for why that ordering is the whole point.
      if (permissionMoved && refreshPermissionLines() && !zooming) paintBase(true);

      const next = state.focusId === null ? NO_CELL : (cellOfNode.get(state.focusId) ?? NO_CELL);
      if (next !== focusCell) {
        focusCell = next;
        overlayDirty = true;
      }
    },

    /**
     * ⚠️ THE FRAME PATH. IT ALLOCATES NOTHING.
     *
     * No array method, no object literal, no template string, no closure. The
     * ancestor walk writes into a `Uint32Array` allocated at mount, the colours
     * are strings built at map-change time, and the only branch that does work
     * is the one where the tile under the cursor actually changed.
     */
    renderHover(_state: Readonly<AppState>, frame: HoverFrame | null): void {
      const ctx = overlayCtx;
      if (ctx === null) return;

      // Off the map: the outline falls back to the KEYBOARD cursor rather than
      // disappearing. Two cursors, and the one that is not being moved is the
      // one still worth showing (`store.ts`'s two-cursors box).
      const wanted = frame === null ? focusCell : frame.cellIndex;
      if (wanted === paintedCell && !overlayDirty) return;
      paintedCell = wanted;
      overlayDirty = false;
      repaintOverlay();
    },

    pointerCell(): number {
      if (!pointerOnWell) return NO_CELL;
      // ⚠️ RESOLVED NOW RATHER THAN AT THE LAST `pointermove`. The map under a
      // motionless hand changes on its own — a re-root lands, a resize stretches
      // the cells, the depth control redraws — and an answer computed when the
      // hand last moved would name the tile that USED to be there.
      locate(pointerClientX, pointerClientY);
      return pressableCell(at.layoutX, at.layoutY);
    },

    cellForNode(nodeId: number): number {
      return cellOfNode.get(nodeId) ?? -1;
    },

    cancelGesture(): boolean {
      // The rule that `'pressed'` counts as live, and the suppression of the
      // release that follows, both live in `GestureGate` — where the suite can
      // reach them without a DOM.
      const live = abandonGesture(gate, pointer);
      overlayDirty = true;
      return live;
    },
  };
}
