/**
 * renderer-treemap.test.ts — the treemap's pure half.
 *
 * ⚠️ NO DOM IN THIS SUITE, AND THAT IS A CONSTRAINT ON THE CODE RATHER THAN ON
 * THE TEST. The map's modules are written so that the parts worth checking —
 * the fill resolution, the dim stacking, the label placement, the contrast
 * decision, the rounded path, the zoom's cut table, the pointer machine and the
 * ancestor walk — are ordinary functions over numbers, strings and injected
 * fakes. Anything that needed a `document` to be tested would be something that
 * had swallowed a decision into a side effect.
 *
 * What this suite CANNOT vouch for, stated here rather than left to be assumed:
 * every pixel (the view is not registered in `main.ts` this phase, so nothing
 * below has ever been painted); the 60 fps and flat-heap criterion (P0.5),
 * which needs a launched window and a profiler; and the token NAMES, which are
 * a contract with a concurrently-running styles agent and are exercised here
 * only through their fallbacks.
 *
 * ⚠️ THE LAST DESCRIBE BLOCK IS A COMPILE-TIME PROOF RATHER THAN A RUNTIME ONE.
 * It builds a real `TreemapDeps` out of the real engine exports, so the wiring
 * this agent PROPOSES for `main.ts` is typechecked by the app's own gate leg
 * before anybody applies it. A proposal that does not compile costs a round
 * trip; one that does not compile and looks like it does costs a phase.
 */

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  cellsInRect as engineCellsInRect,
  cubicBezier,
  formatBytes,
  headerHeight as engineHeaderHeight,
  hitTestTreemap,
  interpolateCells,
  labelMode as engineLabelMode,
  layoutProvisional,
  layoutTreemap,
  matchCells,
  openMockSnapshot,
  orderTops,
  type SnapshotView,
  padForDepth as enginePadForDepth,
  HEADER_HEIGHT_NAME,
  HEADER_HEIGHT_NAME_SIZE,
  HEADER_HEIGHT_PREFIX,
  LABEL_MIN_HEIGHT_NAME,
  LABEL_MIN_HEIGHT_NAME_SIZE,
  LABEL_MIN_HEIGHT_PREFIX,
  LABEL_MIN_HEIGHT_ROT,
  LABEL_MIN_WIDTH,
  LABEL_MIN_WIDTH_NAME,
  LABEL_MIN_WIDTH_ROT,
  LABEL_NAME_PX_COMPACT,
  SLIVER_MIN_PX,
  TILE_GAP,
  TILE_GAP_DEEP,
  TILE_PAD_D1,
  TILE_PAD_D2,
  TILE_PAD_DEEP,
  type TreemapLayout,
} from '@driveshark/engine';

import {
  CONTRAST_LUMINANCE_THRESHOLD,
  LABEL_INK_DARK,
  LABEL_INK_LIGHT_ALPHA,
  hexOfRgb,
  inkForLuminance,
  luminanceOfRgb,
  TILE_RADIUS_DEEP,
  TILE_RADIUS_MIN_HEIGHT,
  TILE_RADIUS_SHALLOW,
  checkLineWidth,
  checkmarkPath,
  compositeOver,
  contrastText,
  dotTilePx,
  hatchStripeLines,
  hatchTilePx,
  parseHex,
  radiusForDepth,
  relativeLuminance,
  roundedRectPath,
  withAlpha,
  type RectPathSink,
} from '../src/renderer/lib/rects.js';
import {
  DRAG_SLOP_PX,
  NO_CELL,
  cancel,
  createPointer,
  isMarqueeing,
  move,
  press,
  release,
} from '../src/renderer/lib/pointer.js';
import {
  ancestorCells,
  chipFits,
  insetBy,
  type CellParent,
} from '../src/renderer/views/treemap-overlay.js';
import {
  closedLeafSubtitle,
  deniedFoldersLine,
  foldContextTitle,
  foldLargestLine,
  foldTitle,
  foldTitleShort,
  formatCount,
  offersGrantAccess,
  GRANT_ACCESS_LINE,
} from '../src/renderer/lib/scan-copy.js';
import {
  ACCENT_LITERAL,
  DEFAULT_DEPTH,
  DEFAULT_MODE_MS,
  DEFAULT_SCAN_TICK_MS,
  DEFAULT_ZOOM_MS,
  DEFAULT_SELECT_CHIP_INK,
  DEFAULT_SELECT_CHIP_INSET_PX,
  DEFAULT_SELECT_CHIP_PX,
  DEFAULT_SELECT_CHIP_RADIUS_PX,
  FALLBACK_FOLD_ALPHA,
  FALLBACK_FOLD_DOT,
  FALLBACK_FOLD_DOT_GAP,
  FALLBACK_KIND,
  FALLBACK_KIND_BASE,
  FALLBACK_SMALLER,
  FALLBACK_FONT_NUM,
  FALLBACK_FONT_UI,
  FALLBACK_TILE_EDGE,
  FALLBACK_TILE_EDGE_W,
  ELLIPSIS,
  FILTER_DIM_ALPHA,
  HOIST_MAX_DRAWN_LINKS,
  HOIST_SEPARATOR,
  HOIST_TRAILER,
  KIND_ALPHA_PARTIAL,
  KIND_SHARE_FULL,
  KIND_SHARE_MIN,
  KIND_CLASSES,
  SELECTION_LITERAL,
  LABEL_EXTRA_PX,
  LABEL_NAME_LINE_H,
  LABEL_NAME_PX,
  LABEL_PAD_TOP,
  LABEL_PREFIX_LINE_H,
  LABEL_PREFIX_PX,
  LABEL_QUIET_ALPHA,
  LABEL_ROT_PAD,
  LABEL_ROT_PX,
  LABEL_SECONDARY_ALPHA,
  LABEL_SIZE_LINE_H,
  LABEL_SIZE_PX,
  ROT_NAME_MIN_WIDTH,
  PROVISIONAL_REMAINDER_KEY,
  PROVISIONAL_REMAINDER_NAME,
  SELECTION_DIM_ALPHA,
  abandonGesture,
  altLeafNames,
  buildFills,
  cellFill,
  commitGesture,
  createGestureGate,
  createTickSlots,
  createWellPoint,
  dimAlphaFor,
  displayName,
  fitComposedName,
  fitLongestOrDrop,
  fitOrDrop,
  fadeChannel,
  foldFill,
  foldFocusNode,
  foldGround,
  foldsLinesIntoName,
  hasHoistPrefix,
  labelAction,
  labelBox,
  labelExtra,
  labelExtraShort,
  labelFonts,
  labelModeForKind,
  fitPrefix,
  labelLeafName,
  labelPrefix,
  largestDirChild,
  leafFlags,
  mapClientPoint,
  mapDepthFromOffsets,
  matchesFilter,
  middleElide,
  paintLabel,
  holdsLastFrame,
  provisionalSource,
  readTreemapPalette,
  rotatedLineSaysEnough,
  shouldZoomTween,
  sizeLineBytes,
  sizeLineText,
  tickKeyFor,
  tickProgress,
  treemapLabel,
  truncateToWidth,
  zoomTargetNode,
  type ChainedFillCell,
  type FillCell,
  type FontPen,
  type LabelBox,
  type LabelMode,
  type GestureContext,
  type LabelSink,
  type TokenReader,
  type TreemapActions,
  type TreemapDeps,
  type TreemapPalette,
  type ZoomEnd,
} from '../src/renderer/views/treemap.js';
import { showFdaBand } from '../src/renderer/views/feedback.js';
import {
  scanChildren,
  AGG_HIDDEN,
  AGG_LENGTH,
  AGG_TOTAL,
  type CellLike,
} from '../src/renderer/views/inspector.js';
import type { CellWire, TreemapWire } from '../src/shared/ipc.js';
import { createHarness } from './support/services.js';

// --- helpers -----------------------------------------------------------------

/** A token reader over a plain map, standing in for `getComputedStyle`. */
function tokens(map: Record<string, string>): TokenReader {
  return (name) => map[name] ?? '';
}

/** The palette every fill test resolves against: tokens absent, fallbacks in force. */
const PALETTE: TreemapPalette = readTreemapPalette(tokens({}));

/** A wire cell, hand-built. Only the fields a given test reads matter. */
function cell(over: Partial<FillCell> = {}): FillCell {
  return { kind: 'node', depth: 1, branch: 0, kindClass: 'other', kindShare: 0, ...over };
}

type PathCall = [string, ...number[]];

/** A `RectPathSink` that records rather than draws. */
function recorder(): RectPathSink & { calls: PathCall[] } {
  const calls: PathCall[] = [];
  return {
    calls,
    moveTo(x, y) {
      calls.push(['moveTo', x, y]);
    },
    lineTo(x, y) {
      calls.push(['lineTo', x, y]);
    },
    arcTo(x1, y1, x2, y2, radius) {
      calls.push(['arcTo', x1, y1, x2, y2, radius]);
    },
    closePath() {
      calls.push(['closePath']);
    },
  };
}

function names(calls: PathCall[]): string[] {
  return calls.map((call) => call[0]);
}

/**
 * The WCAG contrast ratio between two opaque colours.
 *
 * ⚠️ IT IS NOT THE RATIO THE FILL GATE USES, and the two have been confused in
 * this repo's own records. This one is `(L1 + 0.05) / (L2 + 0.05)` and answers
 * "can text be read on it"; the fill gate compares RAW relative luminances and
 * answers "is this tile visible against the ground". On the darkest fold the two
 * read 1.61:1 and 7.88x, on the same pair.
 */
function wcag(a: string, b: string): number {
  const la = relativeLuminance(a) ?? 0;
  const lb = relativeLuminance(b) ?? 0;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * The grey with this relative luminance, as a hex.
 *
 * The ink crossover is solved on the grey axis (see
 * `CONTRAST_LUMINANCE_THRESHOLD`), so this is what turns the threshold back into
 * a fill the two inks can be measured against. Bisected on the channel rather
 * than inverting the transfer function by hand: the inverse is the place a
 * transliteration would quietly disagree with `relativeLuminance`, and this
 * cannot, because it calls it.
 */
function greyAtLuminance(target: number): string {
  let lo = 0;
  let hi = 255;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    const hex = `#${Math.round(mid).toString(16).padStart(2, '0').repeat(3)}`;
    if ((relativeLuminance(hex) ?? 0) < target) lo = mid;
    else hi = mid;
  }
  return `#${Math.round((lo + hi) / 2).toString(16).padStart(2, '0').repeat(3)}`;
}

// --- the ancestor walk -------------------------------------------------------

describe('ancestorCells', () => {
  /** Cells for the walk. Only `parentCell` is read. */
  function chainOf(parents: number[]): CellParent[] {
    return parents.map((parentCell) => ({ parentCell }));
  }

  it('walks from a cell to the root, nearest first', () => {
    // 0 is the root cell; 3's chain is 3, 2, 1, 0.
    const out = new Uint32Array(8);
    const count = ancestorCells(chainOf([-1, 0, 1, 2]), 3, out);
    expect(count).toBe(4);
    expect([...out.slice(0, count)]).toEqual([3, 2, 1, 0]);
  });

  it('stops at the root cell rather than running off the end', () => {
    const out = new Uint32Array(8);
    const count = ancestorCells(chainOf([-1]), 0, out);
    expect([...out.slice(0, count)]).toEqual([0]);
  });

  it('refuses an index outside the array', () => {
    const out = new Uint32Array(4);
    expect(ancestorCells(chainOf([-1, 0]), 9, out)).toBe(0);
    expect(ancestorCells(chainOf([-1, 0]), -1, out)).toBe(0);
  });

  it('breaks a self-reference instead of spinning inside a frame callback', () => {
    // The hazard the bound exists for: these cells arrive over IPC as plain
    // JSON, and a `parentCell` pointing at itself would hang the renderer with
    // the window still painted — no throw, no log, no stack.
    const out = new Uint32Array(16);
    const count = ancestorCells(chainOf([-1, 1]), 1, out);
    expect(count).toBe(1);
    expect(out[0]).toBe(1);
  });

  it('breaks a cycle at the buffer bound', () => {
    const out = new Uint32Array(4);
    const count = ancestorCells(chainOf([2, 0, 1]), 0, out);
    expect(count).toBe(4);
  });

  it('breaks an out-of-range parent', () => {
    const out = new Uint32Array(8);
    const count = ancestorCells(chainOf([-1, 99]), 1, out);
    expect(count).toBe(1);
  });

  it('writes nothing into a zero-length buffer', () => {
    expect(ancestorCells(chainOf([-1, 0]), 1, new Uint32Array(0))).toBe(0);
  });
});

describe('the ancestor buffer’s size, which the MAP decides', () => {
  /**
   * ┌─────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE LATENT TRUNCATION THIS CLOSES. The buffer used to be sized from  │
   * │  `--tm-depth` — a fallback for the depth control's DEFAULT, not the      │
   * │  depth the user chose and not the depth the engine drew. A branch deeper │
   * │  than that number had its ancestor outline stop partway up the chain,    │
   * │  silently: the treatment whose whole job is to say WHERE in the tree you │
   * │  are, not saying it, on the deep tiles where the answer is least         │
   * │  obvious. Adaptive depth made a ragged map the normal case rather than   │
   * │  a corner.                                                              │
   * └─────────────────────────────────────────────────────────────────────────┘
   */
  it('reads a map’s ceiling off its own depthOffsets', () => {
    // `regroupByDepth` builds `maxDepth + 2` entries: one slice per depth 0..N
    // plus the closing offset.
    expect(mapDepthFromOffsets(8)).toBe(6);
    expect(mapDepthFromOffsets(6)).toBe(4);
    // Too short to describe a level asks for no growth rather than a negative.
    expect(mapDepthFromOffsets(1)).toBe(0);
    expect(mapDepthFromOffsets(0)).toBe(0);
  });

  it('survives the empty deep slices adaptive depth leaves behind', () => {
    // A map whose deepest branch stops at 3 while the layout was asked for 6
    // still carries seven offsets, the last four equal. The ceiling is the one
    // the ARRAY describes, which is the one a deeper branch could still use.
    const ragged = [0, 1, 4, 9, 11, 11, 11, 11];
    expect(mapDepthFromOffsets(ragged.length)).toBe(6);
  });

  it('never truncates a chain on a map whose deepest branch equals the cap', () => {
    // The exact case the old sizing got wrong: build the buffer the way the
    // view now does, then walk the deepest possible chain in it. `+2` in
    // `createTreemapOverlay` covers the root cell, so a depth-N leaf needs
    // N + 1 entries and gets N + 2.
    for (const depth of [1, 4, 6, 9]) {
      const offsets = new Array<number>(depth + 2).fill(0);
      const parents: number[] = [-1];
      for (let d = 1; d <= depth; d += 1) parents.push(d - 1);

      const chain = new Uint32Array(mapDepthFromOffsets(offsets.length) + 2);
      const out = new Uint32Array(chain.length);
      const count = ancestorCells(
        parents.map((parentCell) => ({ parentCell })),
        depth,
        out,
      );
      // Every level plus the root, and the walk ended on the root's own `-1`
      // rather than on the bound.
      expect(count).toBe(depth + 1);
      expect(out[count - 1]).toBe(0);
      expect(count).toBeLessThan(chain.length + 1);
    }
  });

  it('shows what the TOKEN-sized buffer did on a deeper map', () => {
    // The regression, kept as arithmetic: a map drawn at depth 8 with a buffer
    // sized from a token that says 4 loses the top of every deep chain.
    const parents: number[] = [-1];
    for (let d = 1; d <= 8; d += 1) parents.push(d - 1);
    const cells = parents.map((parentCell) => ({ parentCell }));

    const fromToken = new Uint32Array(DEFAULT_DEPTH + 2);
    expect(ancestorCells(cells, 8, fromToken)).toBe(DEFAULT_DEPTH + 2);
    // ...and it stopped short of the root, which is the visible symptom.
    expect(fromToken[DEFAULT_DEPTH + 1]).not.toBe(0);

    const fromMap = new Uint32Array(mapDepthFromOffsets(8 + 2) + 2);
    expect(ancestorCells(cells, 8, fromMap)).toBe(9);
    expect(fromMap[8]).toBe(0);
  });
});

// --- the rounded tile --------------------------------------------------------

describe('roundedRectPath', () => {
  it('takes the straight route at radius zero — four lines, no arcs', () => {
    const path = recorder();
    roundedRectPath(path, 10, 20, 30, 40, 0);
    expect(names(path.calls)).toEqual(['moveTo', 'lineTo', 'lineTo', 'lineTo', 'closePath']);
    expect(path.calls[0]).toEqual(['moveTo', 10, 20]);
    expect(path.calls[1]).toEqual(['lineTo', 40, 20]);
    expect(path.calls[3]).toEqual(['lineTo', 10, 60]);
  });

  it('draws four arcs when there is a radius', () => {
    const path = recorder();
    roundedRectPath(path, 0, 0, 100, 50, 5);
    expect(names(path.calls)).toEqual(['moveTo', 'arcTo', 'arcTo', 'arcTo', 'arcTo', 'closePath']);
    expect(path.calls[0]).toEqual(['moveTo', 5, 0]);
    // Every corner gets the same radius; a stray one would round three corners.
    for (const call of path.calls.slice(1, 5)) expect(call[5]).toBe(5);
  });

  it('clamps the radius to half the short edge', () => {
    // Larger than half the height: the two corners on one side would otherwise
    // overlap, and `arcTo` resolves that by drawing something nobody designed.
    const path = recorder();
    roundedRectPath(path, 0, 0, 100, 10, 20);
    expect(path.calls[1]?.[5]).toBe(5);
  });

  it('adds nothing for a degenerate rect', () => {
    // Conservation emits tiles at zero area whenever the bytes are real and the
    // room is not. They stay in the map and they are not drawn.
    for (const [w, h] of [
      [0, 10],
      [10, 0],
      [-4, 10],
    ]) {
      const path = recorder();
      roundedRectPath(path, 0, 0, w ?? 0, h ?? 0, 4);
      expect(path.calls).toEqual([]);
    }
  });
});

describe('radiusForDepth', () => {
  it('follows the geometry table: 4px at depth 1, 3px deeper', () => {
    // ⚠️ THE SHALLOW BAND IS DEPTH 1 ALONE SINCE THE DESIGN-REVIEW PASS. It was
    // depths 1-2, which was survivable while the radius was decoration; nesting
    // is now a stroke drawn INSIDE the corner, and the bigger the corner the
    // more of that seam curves away from the edge it is meant to be reading as.
    expect(radiusForDepth(1, 40)).toBe(TILE_RADIUS_SHALLOW);
    expect(radiusForDepth(2, 40)).toBe(TILE_RADIUS_DEEP);
    expect(radiusForDepth(3, 40)).toBe(TILE_RADIUS_DEEP);
    expect(radiusForDepth(6, 40)).toBe(TILE_RADIUS_DEEP);
  });

  it('keeps the two radii one step apart, so they are not a depth signal', () => {
    // The fill says container-or-leaf and the stroke says nesting. A radius that
    // stepped far would be a third, weaker encoding of a fact both already have.
    expect(TILE_RADIUS_SHALLOW - TILE_RADIUS_DEEP).toBe(1);
  });

  it('leaves the inset seam’s own corner honest at the cutoff', () => {
    // ⚠️ WHY THE CUTOFF ROSE 12 -> 14. The nesting stroke is laid inset by half
    // its width, so its corner radius is `r - 0.5` on a rect two half-widths
    // shorter — the number that has to stay drawable is the SEAM's, not the
    // fill's, and the fill's was the only one the old cutoff considered.
    const seamRadius = TILE_RADIUS_SHALLOW - 0.5;
    const seamHeight = TILE_RADIUS_MIN_HEIGHT - 1;
    expect(seamRadius * 2).toBeLessThanOrEqual(seamHeight);
  });

  it('squares the corners below the cutoff, exactly at the boundary', () => {
    expect(radiusForDepth(1, TILE_RADIUS_MIN_HEIGHT)).toBe(TILE_RADIUS_SHALLOW);
    expect(radiusForDepth(1, TILE_RADIUS_MIN_HEIGHT - 0.001)).toBe(0);
    expect(radiusForDepth(1, 0)).toBe(0);
    expect(radiusForDepth(1, Number.NaN)).toBe(0);
  });
});

// --- colour ------------------------------------------------------------------

describe('parseHex', () => {
  it('reads the three forms, with or without the hash', () => {
    expect(parseHex('#8B6FF0')).toEqual({ r: 0x8b, g: 0x6f, b: 0xf0 });
    expect(parseHex('8B6FF0')).toEqual({ r: 0x8b, g: 0x6f, b: 0xf0 });
    expect(parseHex('#abc')).toEqual({ r: 0xaa, g: 0xbb, b: 0xcc });
  });

  it('discards a literal alpha rather than folding it in', () => {
    // The Kind mode's opacity is DATA — a class's byte share — and a parser
    // that silently folded a token's alpha in would make the same fill mean two
    // different numbers depending on how it was written.
    expect(parseHex('#8B6FF080')).toEqual(parseHex('#8B6FF0'));
  });

  it('answers null for anything it cannot read', () => {
    for (const value of ['', 'rgb(1 2 3)', '#12', 'var(--x)', '#gggggg']) {
      expect(parseHex(value)).toBeNull();
    }
  });
});

describe('contrastText', () => {
  it('sits at the crossover for the ink it is actually paired with', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE TWO CONSTANTS ARE ONE DECISION AND THIS IS WHERE THAT IS     │
    // │  PINNED. The crossover is a FUNCTION of the ink's alpha — 0.1371 for   │
    // │  white at 60%, 0.1992 for pure white — so a commit that moves one      │
    // │  without the other picks the WORSE ink on every fill between them.     │
    // │  Each half looks innocent alone, which is exactly why the pairing has  │
    // │  to be asserted rather than remembered.                                │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(LABEL_INK_LIGHT_ALPHA).toBe(1);
    expect(CONTRAST_LUMINANCE_THRESHOLD).toBeCloseTo(0.1992, 4);
    // And the pairing, derived rather than restated: at the crossover the two
    // inks are equally legible, which is what "crossover" means. Solved over
    // greys, so the fill is exactly the threshold's own luminance.
    const fill = greyAtLuminance(CONTRAST_LUMINANCE_THRESHOLD);
    const light = wcag(compositeOver('#FFFFFF', LABEL_INK_LIGHT_ALPHA, fill), fill);
    const dark = wcag(compositeOver(LABEL_INK_DARK, 1, fill), fill);
    expect(light).toBeCloseTo(dark, 1);
    // The negative half: the SHIPPED threshold is no longer the crossover for
    // this ink, and a test that only checked the value would not notice.
    const stale = greyAtLuminance(0.1371);
    expect(
      wcag(compositeOver('#FFFFFF', LABEL_INK_LIGHT_ALPHA, stale), stale),
    ).toBeGreaterThan(wcag(compositeOver(LABEL_INK_DARK, 1, stale), stale) + 1);
  });

  it('decides on each side of the threshold', () => {
    expect(contrastText('#000000')).toBe('light');
    expect(contrastText('#FFFFFF')).toBe('dark');
  });

  it('answers light for every fill the map can actually paint', () => {
    /* ┌───────────────────────────────────────────────────────────────────────┐
       │  ⚠️⚠️ THIS IS THE 2026-08-18 RULING'S §C GATE, AND IT IS THE REASON     │
       │  `contrastText` MAY LEAVE THE RENDER PATH. The predicate is kept; what │
       │  moved is WHERE IT IS ASKED. It used to run per tile, per frame, and   │
       │  the ink changed as the reader zoomed — dark text on one tile beside   │
       │  light text on its neighbour, which reads as a STATE rather than as a  │
       │  contrast calculation.                                                 │
       │                                                                        │
       │  IT USED TO SPLIT, AND THAT IS WHY THIS TEST'S ASSERTION INVERTED. On  │
       │  the pre-ruling palette it fired on TEN of sixteen fills — teal leaf,  │
       │  amber container, amber leaf, lime container, lime leaf, and five of   │
       │  the six Kind classes — so this test previously asserted that amber    │
       │  and the teal leaf took DARK ink, correctly, about a palette that no   │
       │  longer exists. The old spelling is the record of why the flip was     │
       │  needed; this one is the record of why it is not.                      │
       │                                                                        │
       │  ⚠️ THE ORDER IS LOAD-BEARING: THE PALETTE PAYS FOR THE DELETION. Run  │
       │  against the old ten this assertion FAILS, which is the negative       │
       │  control — deleting the flip without darkening the palette first ships │
       │  white ink on five fills that do not clear 4.5:1.                      │
       └───────────────────────────────────────────────────────────────────────┘ */
    for (const { what, fill } of everyFill()) {
      expect(`${what}: ${contrastText(fill)}`).toBe(`${what}: light`);
    }
    // And the fold neutral, which `everyFill` sweeps, plus the hatch ground —
    // the one fill exempt from the gate because it is the absence of a tile.
    expect(contrastText(PALETTE.smaller)).toBe('light');
    expect(contrastText(PALETTE.hatch.ground)).toBe('light');
  });

  it('leaves no fill within reach of the crossover, so no frame can cross it', () => {
    // ⚠️ THE CROSS-FADE USED TO RE-DECIDE THE INK PER FRAME because a tile whose
    // two modes wanted different inks crosses the threshold INSIDE the
    // transition. That mechanism is gone, and this is what replaces it: a linear
    // blend between two colours of luminance <= max cannot exceed max, so if
    // every endpoint is below the threshold every interpolated frame is too.
    // Arithmetic, not a sample of frames — but the premise is measured here.
    let worst = 0;
    for (const { fill } of everyFill()) worst = Math.max(worst, relativeLuminance(fill) ?? 0);
    expect(worst).toBeLessThan(CONTRAST_LUMINANCE_THRESHOLD);
    // The recorded margin, so an erosion is visible rather than merely still-passing.
    expect(worst).toBeCloseTo(0.1734, 4);
  });

  it('answers light for an unparseable fill rather than throwing', () => {
    // A token retuned into `rgb()` or `color()` would otherwise take down a
    // paint loop, and an exception inside rAF is a blank window nobody can
    // explain. Light is safe because every surface in this app is dark.
    expect(contrastText('color(display-p3 1 0 0)')).toBe('light');
    expect(contrastText('')).toBe('light');
  });

  it('keeps the whole branch palette clear of AA-large at the worst case', () => {
    // The floor is the crossover itself, by construction: every fill is further
    // from the crossover than the crossover is. 15px/600 tile labels are large
    // text, which needs 3:1 — and at the pure-white ink the floor is 4.21:1,
    // up from 3.16:1, which is 40% of headroom the palette did not have.
    const darkL = relativeLuminance(LABEL_INK_DARK) ?? 0;
    const at = CONTRAST_LUMINANCE_THRESHOLD;
    expect((at + 0.05) / (darkL + 0.05)).toBeGreaterThanOrEqual(3);
    expect((at + 0.05) / (darkL + 0.05)).toBeGreaterThan(4.2);
  });
});

describe('compositeOver and withAlpha', () => {
  it('composites to an opaque hex', () => {
    expect(compositeOver('#FFFFFF', 1, '#000000')).toBe('#ffffff');
    expect(compositeOver('#FFFFFF', 0, '#000000')).toBe('#000000');
    expect(compositeOver('#FFFFFF', 0.5, '#000000')).toBe('#808080');
  });

  it('clamps an alpha outside 0..1', () => {
    expect(compositeOver('#FFFFFF', 5, '#000000')).toBe('#ffffff');
    expect(compositeOver('#FFFFFF', -3, '#000000')).toBe('#000000');
  });

  it('returns the foreground untouched when either colour is unreadable', () => {
    expect(compositeOver('var(--x)', 0.5, '#000000')).toBe('var(--x)');
    expect(compositeOver('#FFFFFF', 0.5, 'var(--x)')).toBe('#FFFFFF');
  });

  it('writes the space-separated form the stylesheet uses', () => {
    expect(withAlpha('#4FD1C5', 0.08)).toBe('rgb(79 209 197 / 0.08)');
    expect(withAlpha('not a colour', 0.5)).toBe('not a colour');
  });
});

// --- the hatch ---------------------------------------------------------------

describe('hatchTilePx', () => {
  it('multiplies the perpendicular period by root two', () => {
    // A tile of side 12 carrying one diagonal would draw the lines 8.49px apart
    // and quietly ignore the tokens by 30%.
    expect(hatchTilePx(6, 6, 1)).toBe(Math.round(12 * Math.SQRT2));
    expect(hatchTilePx(2, 6, 1)).toBe(Math.round(8 * Math.SQRT2));
  });

  it('is asked in the SHIPPED numbers, which are 6 and 6 since the reference', () => {
    // ⚠️ THE FALLBACK IS PINNED TO `--tm-hatch-w` BY THE ENUMERATION BELOW, so
    // this row is about the tile that gets built rather than about the token: at
    // 6 + 6 the pattern is half stripe and half ground, and the offscreen tile is
    // 17 device pixels at 1x. A stripe that is a third of its period averages
    // into a flat grey at a distance, which is the one thing the hatch exists
    // not to be.
    expect(PALETTE.hatch.width).toBe(6);
    expect(PALETTE.hatch.gap).toBe(6);
    expect(hatchTilePx(PALETTE.hatch.width, PALETTE.hatch.gap, 1)).toBe(17);
  });

  it('scales with the device pixel ratio, because the tile is in device px', () => {
    expect(hatchTilePx(2, 6, 2)).toBe(Math.round(8 * Math.SQRT2 * 2));
    expect(hatchTilePx(2, 6, 1.5)).toBe(Math.round(8 * Math.SQRT2 * 1.5));
  });

  it('survives a nonsense ratio or period', () => {
    expect(hatchTilePx(2, 6, 0)).toBe(Math.round(8 * Math.SQRT2));
    expect(hatchTilePx(2, 6, Number.NaN)).toBe(Math.round(8 * Math.SQRT2));
    expect(hatchTilePx(0, 0, 1)).toBe(2);
    expect(hatchTilePx(Number.NaN, 6, 1)).toBe(2);
  });
});

describe('hatchStripeLines — the angle, and the two corners a single line loses', () => {
  /** `x + y` for one segment, which is what makes it a 135° line rather than a 45° one. */
  const sums = (lines: readonly number[]): number[][] => {
    const out: number[][] = [];
    for (let i = 0; i + 3 < lines.length; i += 4) {
      out.push([(lines[i] ?? 0) + (lines[i + 1] ?? 0), (lines[i + 2] ?? 0) + (lines[i + 3] ?? 0)]);
    }
    return out;
  };

  it('runs every segment at 135°, which is `/` and not `\\`', () => {
    // ⚠️ ASSERTED AS A CONSTANT COORDINATE SUM RATHER THAN AS AN ANGLE, because
    // an angle is not a thing a path carries and both diagonals are "45 degrees"
    // in ordinary speech. `x + y` constant along a segment is `/`; `y - x`
    // constant is `\`, which is what shipped. CSS's own convention agrees: its
    // 135deg gradient axis points down-right and lays its bands `/`.
    for (const [a, b] of sums(hatchStripeLines(17))) {
      expect(a).toBe(b);
    }
    // The negative half: the shipped direction must NOT satisfy it. A `\` line
    // has a constant DIFFERENCE, and a test that only checked "the sums are
    // equal per segment" on a degenerate one-point path would pass on anything.
    const backslash = [0, 0, 17, 17];
    expect(sums(backslash)[0]?.[0]).not.toBe(sums(backslash)[0]?.[1]);
  });

  it('draws THREE stripes, the middle one the diagonal and two at the corners', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE ONE-LINE TILE WAS WRONG AND NOBODY COULD SEE IT AT 2px. A tile │
    // │  of side `period × √2` contains one whole stripe plus a triangular     │
    // │  sliver of the NEXT stripe at each of the two corners the diagonal     │
    // │  misses. Draw the diagonal alone and every stripe is pinched to zero   │
    // │  width wherever it crosses a tile corner. The sliver's legs are        │
    // │  `half-width × √2`: 1.41px at the old 2px stripe, 4.24px at the new    │
    // │  6px one on a 17px tile — a quarter of the tile, which is why the      │
    // │  width change is what made a latent defect visible.                    │
    // └───────────────────────────────────────────────────────────────────────┘
    const side = 17;
    const lines = hatchStripeLines(side);
    expect(lines).toHaveLength(12);
    // c = 0, side, 2*side: the tile's own diagonal with one neighbour on each
    // side of it, which is exactly the set that crosses a tile of this size.
    expect(sums(lines).map(([a]) => a)).toEqual([0, side, 2 * side]);
  });

  it('overhangs the tile at both ends so no end cap lands inside it', () => {
    // A cap that fell on the boundary would leave a notch at every tile edge,
    // which reads as a dotted diagonal rather than a solid one.
    const side = 17;
    const lines = hatchStripeLines(side);
    for (let i = 0; i + 3 < lines.length; i += 4) {
      const xs = [lines[i] ?? 0, lines[i + 2] ?? 0];
      const ys = [lines[i + 1] ?? 0, lines[i + 3] ?? 0];
      // Each segment leaves the box on both axes: one end below 0, one above
      // `side`, on each of x and y.
      expect(Math.min(...xs)).toBeLessThan(0);
      expect(Math.max(...xs)).toBeGreaterThan(side);
      expect(Math.min(...ys)).toBeLessThan(0);
      expect(Math.max(...ys)).toBeGreaterThan(side);
    }
  });

  it('answers with a drawable tile for a nonsense side rather than nothing', () => {
    // `createHatchPattern` is inside a paint path; an empty path there is a
    // hidden tile with no texture, which is the one tile the map must not draw
    // as a plain fill.
    for (const side of [0, -4, Number.NaN]) {
      expect(hatchStripeLines(side)).toHaveLength(12);
    }
  });
});

describe('dotTilePx — the fold’s lattice, and the √2 that must NOT be here', () => {
  it('spaces the dots at exactly the gap, with no diagonal correction', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ `hatchTilePx`'s TRAP READ FROM THE OTHER END, AND THE MISTAKE IS   │
    // │  ENTIRELY PLAUSIBLE BECAUSE THE TWO FUNCTIONS SIT BESIDE EACH OTHER.   │
    // │                                                                      │
    // │  The hatch needs the factor because its mark is a DIAGONAL: lines     │
    // │  repeating at a tile side of `s` sit `s / √2` apart measured           │
    // │  perpendicular to themselves. A dot lattice has no foreshortening —    │
    // │  `--tm-fold-dot-gap` is a centre-to-centre distance along the axes —   │
    // │  so multiplying here would space the dots 41% too far apart while      │
    // │  looking entirely correct next to the function above it.               │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(dotTilePx(5, 1)).toBe(5);
    expect(dotTilePx(5, 1)).not.toBe(Math.round(5 * Math.SQRT2));
    expect(dotTilePx(FALLBACK_FOLD_DOT_GAP, 1)).toBe(FALLBACK_FOLD_DOT_GAP);
  });

  it('scales with the device pixel ratio, because the tile is in device px', () => {
    expect(dotTilePx(5, 2)).toBe(10);
    expect(dotTilePx(5, 1.5)).toBe(8);
  });

  it('survives a nonsense ratio or gap', () => {
    expect(dotTilePx(5, 0)).toBe(5);
    expect(dotTilePx(5, Number.NaN)).toBe(5);
    expect(dotTilePx(0, 1)).toBe(2);
    expect(dotTilePx(Number.NaN, 1)).toBe(2);
    // Never below two device pixels: a one-pixel tile is a solid fill of dots.
    expect(dotTilePx(1, 1)).toBe(2);
  });

  it('still shows two dots across the narrowest tile allowed to carry a fold label', () => {
    // `tokens.css`'s reason for 5px. `LABEL_MIN_WIDTH_NAME` is the width at
    // which a tile stops being silent, and a lattice a reader cannot see twice
    // across a tile does not read as a lattice.
    expect(Math.floor(LABEL_MIN_WIDTH_NAME / FALLBACK_FOLD_DOT_GAP)).toBeGreaterThanOrEqual(2);
  });
});

// --- the palette -------------------------------------------------------------

describe('readTreemapPalette', () => {
  it('falls back to a whole palette when no token resolves', () => {
    expect(PALETTE.branch).toHaveLength(5);
    for (const fill of PALETTE.branch) {
      expect(fill.base).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(fill.leaf).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
    for (const name of KIND_CLASSES) expect(PALETTE.kind[name]).toBeTruthy();
  });

  it('gives every branch a leaf step LIGHTER than its container step', () => {
    // ⚠️ THE DIRECTION IS THE WHOLE SIGNAL. `tokens.css` derives each leaf as
    // +10 L* on its fill with a* and b* held, so the pair reads as one hue with
    // an end-of-the-road step — a leaf DARKER than its container would say the
    // opposite of what the map means by it, and the two values are a hand-copied
    // fallback map, which is exactly where a transposition survives.
    for (const fill of PALETTE.branch) {
      const base = relativeLuminance(fill.base) ?? 0;
      const leaf = relativeLuminance(fill.leaf) ?? 0;
      expect(leaf).toBeGreaterThan(base);
    }
  });

  it('falls back to the nesting stroke and the fold treatment', () => {
    // ⚠️ THE FOLD GREY IS NO LONGER DARKER THAN THE CANVAS, which is the review
    // finding this fallback carries. It used to be `#2A2C33` against a `#0E0F13`
    // canvas — a hole in the map where the one object meaning "there is more
    // here" should have been.
    //
    // ⚠️ THE ASSERTION IS RELATIONAL AND THAT IS WHY IT SURVIVED TWO
    // REVALUATIONS UNEDITED. It compares the two values rather than pinning
    // either, so the design review's lift and the suite-style pass's warm mirror
    // (`#71737B` -> `#78726B`, canvas `#0E0F13` -> `#1D1A16`) both pass through
    // it without a rewrite. The MARGIN did narrow — 4.05:1 to 3.65:1, or 2.35x
    // the canvas by raw luminance `[verified: run 2026-08-23]` — and the margin
    // is pinned separately in the fill-gate suites below, where a number belongs.
    // A relational assertion and a measured pin are two different jobs; this file
    // now does both, in two places, on purpose.
    expect(PALETTE.smaller).toBe(FALLBACK_SMALLER);
    expect(relativeLuminance(PALETTE.smaller) ?? 0).toBeGreaterThan(
      relativeLuminance(PALETTE.surface) ?? 0,
    );

    expect(PALETTE.tileEdge).toBe(FALLBACK_TILE_EDGE);
    expect(PALETTE.tileEdgeWidth).toBe(FALLBACK_TILE_EDGE_W);
    expect(PALETTE.foldAlpha).toBe(FALLBACK_FOLD_ALPHA);
    expect(PALETTE.foldDot).toBe(FALLBACK_FOLD_DOT);
    expect(PALETTE.foldDotGap).toBe(FALLBACK_FOLD_DOT_GAP);
  });

  it('keeps the nesting stroke thinner than either tile MARK', () => {
    // `tokens.css`: 1px because a seam is a boundary rather than a mark, and the
    // two marks on this canvas — hover and selection — are 2px. A seam that
    // matched them would compete with a selection.
    expect(PALETTE.tileEdgeWidth).toBeLessThan(PALETTE.hoverEdgeWidth);
    expect(PALETTE.tileEdgeWidth).toBeLessThan(PALETTE.selectEdgeWidth);
  });

  it('reads the fold and stroke tokens when they are there', () => {
    const p = readTreemapPalette(
      tokens({
        '--tm-tile-edge': ' rgb(255 255 255 / 0.2) ',
        '--tm-tile-edge-w': '2px',
        '--tm-fold-alpha': '0.4',
        '--tm-fold-dot': 'rgb(0 0 0 / 0.3)',
        '--tm-fold-dot-gap': '7px',
      }),
    );
    expect(p.tileEdge).toBe('rgb(255 255 255 / 0.2)');
    expect(p.tileEdgeWidth).toBe(2);
    expect(p.foldAlpha).toBe(0.4);
    expect(p.foldDot).toBe('rgb(0 0 0 / 0.3)');
    expect(p.foldDotGap).toBe(7);
  });

  it('falls back to the Kind ground, which is NOT the canvas', () => {
    // ⚠️ THE TWO WERE ONE TOKEN AND ARE NOW TWO, WHICH IS THE WHOLE OF THE
    // RECOLOUR. A Kind fill composited straight onto `--tm-canvas` put a
    // low-share folder within a couple of per cent of the canvas it sat on;
    // `--tm-kind-base` is a lighter neutral, so the floor of the share scale is
    // still a tile. The palette records both because they now answer different
    // questions.
    expect(PALETTE.kindBase).toBe(FALLBACK_KIND_BASE);
    expect(PALETTE.kindBase).not.toBe(PALETTE.surface);
  });

  it('reads the Kind ground from its own token', () => {
    const p = readTreemapPalette(tokens({ '--tm-kind-base': ' #101418 ' }));
    expect(p.kindBase).toBe('#101418');
  });

  it('reads the tokens when they are there', () => {
    const p = readTreemapPalette(
      tokens({
        '--tm-branch-0': ' #112233 ',
        '--tm-branch-0-leaf': '#445566',
        '--tm-smaller': '#778899',
        '--tm-select-edge': '#4FD1C5',
        '--tm-hover-edge-w': '3px',
        '--dur-zoom': '320ms',
      }),
    );
    expect(p.branch[0]?.base).toBe('#112233');
    expect(p.branch[0]?.leaf).toBe('#445566');
    expect(p.smaller).toBe('#778899');
    expect(p.hoverEdgeWidth).toBe(3);
    // The marquee wash is built FROM the selection token, so a retuned
    // selection colour takes the marquee with it.
    expect(p.marqueeFill).toBe('rgb(79 209 197 / 0.08)');
  });

  it('falls back to the agreed chip geometry and the role’s own on-colour', () => {
    // The styles layer owns the three `--tm-select-chip*` tokens; these are what
    // a test process and the frames before the stylesheet applies get instead.
    expect(PALETTE.selectChip).toBe(DEFAULT_SELECT_CHIP_PX);
    expect(PALETTE.selectChipRadius).toBe(DEFAULT_SELECT_CHIP_RADIUS_PX);
    expect(PALETTE.selectChipInset).toBe(DEFAULT_SELECT_CHIP_INSET_PX);
    expect(PALETTE.selectChipInk).toBe(DEFAULT_SELECT_CHIP_INK);
  });

  it('reads the chip tokens, and the ink from the ROLE token', () => {
    // ⚠️ `--text-on-selection` DIRECTLY, NOT A `--tm-select-ink` BRIDGE TO IT.
    // The firewall caps the chart namespace's crossings at the two named EDGE
    // bridges, and a third would be exactly the shape ruling 8 forbids.
    const p = readTreemapPalette(
      tokens({
        '--tm-select-chip': '20px',
        '--tm-select-chip-r': '6px',
        '--tm-select-chip-inset': '8px',
        '--text-on-selection': ' #04241F ',
      }),
    );
    expect(p.selectChip).toBe(20);
    expect(p.selectChipRadius).toBe(6);
    expect(p.selectChipInset).toBe(8);
    expect(p.selectChipInk).toBe('#04241F');
  });

  it('falls back to the design’s dim alphas and reads them when minted', () => {
    expect(PALETTE.dimFilter).toBe(FILTER_DIM_ALPHA);
    expect(PALETTE.dimSelect).toBe(SELECTION_DIM_ALPHA);

    const p = readTreemapPalette(
      tokens({ '--tm-dim-filter': '0.45', '--tm-dim-select': '0.7' }),
    );
    expect(p.dimFilter).toBe(0.45);
    expect(p.dimSelect).toBe(0.7);
  });

  it('refuses a dim token that arrived with a unit', () => {
    // `cssNumber`'s rule: an unexpected unit takes the fallback rather than
    // silently producing a map at a twentieth of its intended alpha.
    const p = readTreemapPalette(tokens({ '--tm-dim-filter': '20%' }));
    expect(p.dimFilter).toBe(FILTER_DIM_ALPHA);
  });
});

// --- the fallbacks, against the shipped tokens -------------------------------

/**
 * `styles/tokens.css` as TEXT, which is the only way this can be checked.
 *
 * ⚠️ THE FALLBACKS ONLY FIRE WHERE THE STYLESHEET DID NOT, so no CSS test and
 * no palette test can ever see them disagree with it — which is exactly how the
 * ramp's two d4 steps stayed `--accent` and `--selection` for a whole branch
 * (Gotcha 12), and how all six `--tm-kind-*` fallbacks stayed at a guess made
 * before the styles layer had named them.
 *
 * ⚠️ AND IT PARSES RATHER THAN HARDCODING, WHICH IS DELIBERATE. The styles
 * layer owns these values and retunes them; a test that carried its own copy
 * would be a THIRD source of truth, and the whole point is that there be one.
 * If a token moves, this goes red in the renderer's file — where the stale copy
 * actually is.
 */
const TOKENS_CSS = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/renderer/styles/tokens.css'),
  'utf8',
);

/**
 * Two renderer modules as TEXT, for the pointer conversion's structural half.
 *
 * ⚠️ TEXT RATHER THAN BEHAVIOUR, FOR THE REASON `renderer-element-contract.
 * test.ts` STATES: there is no jsdom in this suite, and the question these
 * answer is what the FILES say — how many places convert a client point, and
 * whether `main.ts` is one of them. A conversion in a second file is invisible
 * to every behavioural test that can run here, which is precisely how an 8px
 * offset shipped and survived a whole branch.
 */
const MAIN_SRC = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/renderer/main.ts'),
  'utf8',
);
const TREEMAP_SRC = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/renderer/views/treemap.ts'),
  'utf8',
);
/** The words. Read as text so a DELETED spelling can be asserted gone, not merely unused. */
const SCAN_COPY_SRC = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/renderer/lib/scan-copy.ts'),
  'utf8',
);

/**
 * Source with its comments removed, so prose about a rule is never evidence for
 * it. `renderer-element-contract.test.ts` carries the same two lines.
 */
function strip(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** How many times `needle` appears. Plain text: no regex, no escaping to get wrong. */
function count(haystack: string, needle: string): number {
  let n = 0;
  let from = haystack.indexOf(needle);
  while (from >= 0) {
    n += 1;
    from = haystack.indexOf(needle, from + needle.length);
  }
  return n;
}

/**
 * The FIRST declaration of a custom property in the file.
 *
 * That is the base `:root` block's, which is the one the fallbacks stand in
 * for. `tokens.css` redeclares several of these inside
 * `:root[data-theme='light']` and a `prefers-contrast: more` block further
 * down; a fallback that tracked one of those would be the accessibility palette
 * arriving on a run that has not asked for it.
 */
function tokenValue(name: string): string | null {
  const match = new RegExp(`^\\s*${name}\\s*:\\s*([^;]+);`, 'm').exec(TOKENS_CSS);
  return match === null ? null : (match[1] ?? '').trim();
}

describe('the Kind fallbacks copy the SHIPPED tokens', () => {
  /** Hex is case-insensitive and the two files spell it differently on purpose. */
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

  it('finds the tokens file it is asserting against', () => {
    // A regex that silently matched nothing would make every assertion below
    // vacuous, which is the failure mode a source-text test has and a unit test
    // does not.
    expect(tokenValue('--tm-smaller')).toBe('#78726b');
    expect(tokenValue('--tm-branch-0')).toBe('#4c3a9e');
    expect(tokenValue('--tm-not-a-token')).toBeNull();
  });

  it('matches every class, value for value', () => {
    for (const name of KIND_CLASSES) {
      const token = tokenValue(`--tm-kind-${name}`);
      expect(token, `--tm-kind-${name} must be declared in tokens.css`).not.toBeNull();
      expect(
        same(FALLBACK_KIND[name] ?? '', token ?? ''),
        `FALLBACK_KIND.${name} is ${String(FALLBACK_KIND[name])}; the token is ${String(token)}`,
      ).toBe(true);
    }
  });

  it('keeps `other` off the FOLD GREY, which is the bug this closes', () => {
    // ⚠️ `FALLBACK_KIND.other` WAS `#2A2C33` — `--tm-smaller` EXACTLY. On the
    // no-stylesheet path an unclassified tile and a fold tile were the same
    // colour, and `docs/design.md`'s two-greys section is explicit that they
    // are two different statements measured ΔE 7.7 apart on purpose: "there is
    // more here, ask me" against "I do not know what this is".
    expect(same(FALLBACK_KIND['other'] ?? '', tokenValue('--tm-smaller') ?? '')).toBe(false);
    expect(same(PALETTE.kind['other'] ?? '', PALETTE.smaller)).toBe(false);
  });

  it('holds the Kind GROUND to the same rule the moment its token exists', () => {
    // ⚠️ WRITTEN TO SURVIVE A CONCURRENT AGENT. `--tm-kind-base` is being
    // minted by the styles agent in this same wave, so it may not be in the
    // file yet — and when it lands, this assertion starts firing on its own. If
    // the value that lands differs from the fallback, this test goes red HERE,
    // in the file that holds the stale copy, which is the whole point of
    // Gotcha 12's rule. It is NOT skipped silently: the shape is asserted
    // either way, so a fallback that stopped being a colour is still caught.
    expect(FALLBACK_KIND_BASE).toMatch(/^#[0-9a-fA-F]{6}$/);
    const token = tokenValue('--tm-kind-base');
    if (token !== null) {
      expect(
        same(FALLBACK_KIND_BASE, token),
        `FALLBACK_KIND_BASE is ${FALLBACK_KIND_BASE}; --tm-kind-base is ${token}`,
      ).toBe(true);
    }
  });

  it('keeps both branch fills honest too, every hue', () => {
    // The half of Gotcha 12 that WAS fixed, now enforced the same way rather
    // than by two steps being remembered. Its fallback map is private, so the
    // palette it produces is what gets compared.
    for (let b = 0; b < PALETTE.branch.length; b += 1) {
      for (const [suffix, fallback] of [
        ['', PALETTE.branch[b]?.base ?? ''],
        ['-leaf', PALETTE.branch[b]?.leaf ?? ''],
      ] as const) {
        const name = `--tm-branch-${b}${suffix}`;
        const token = tokenValue(name);
        expect(token, `${name} must be declared`).not.toBeNull();
        expect(same(fallback, token ?? ''), `${name}: fallback ${fallback} vs token ${String(token)}`).toBe(
          true,
        );
      }
    }
  });

  it('keeps the deleted ramp steps DELETED, in both files', () => {
    // ⚠️ A DEAD TOKEN IS GOTCHA 12'S SHAPE, and `tokens.css` says so where it
    // cut d1/d3/d4: an unreferenced fill in a palette file is a second source of
    // truth that only fires where no test can see it. This is the assertion that
    // a tidying pass cannot restore one of them on either side of the seam.
    for (let b = 0; b < 5; b += 1) {
      for (const d of [1, 2, 3, 4]) {
        expect(tokenValue(`--tm-branch-${b}-d${d}`), `--tm-branch-${b}-d${d} is deleted`).toBeNull();
      }
    }
  });

  it('keeps the fold, the stroke and the hatch on their tokens as well', () => {
    for (const [fallback, token] of [
      [PALETTE.smaller, '--tm-smaller'],
      [PALETTE.tileEdge, '--tm-tile-edge'],
      [PALETTE.foldDot, '--tm-fold-dot'],
      [PALETTE.hatch.line, '--tm-hatch-a'],
      [PALETTE.hatch.ground, '--tm-hatch-b'],
      [PALETTE.hatchEdge, '--tm-hatch-edge'],
      [PALETTE.inkDark, '--tm-label-dark'],
    ] as const) {
      const value = tokenValue(token);
      expect(value, `${token} must be declared`).not.toBeNull();
      expect(same(fallback, value ?? ''), `${token}: ${fallback} vs ${String(value)}`).toBe(true);
    }
  });

  it('keeps every NUMERIC fallback on its token too, units included', () => {
    // ⚠️ THE NUMBERS ARE THE SAME HAZARD AS THE COLOURS AND HAVE NEVER BEEN
    // CHECKED. `--tm-fold-alpha` at 0.55 is what makes a fold read as one kind
    // of object across five parent hues; a fallback that drifted from it would
    // paint a different treatment on the one path no CSS test measures.
    for (const [fallback, token, unit] of [
      [PALETTE.tileEdgeWidth, '--tm-tile-edge-w', 'px'],
      [PALETTE.foldAlpha, '--tm-fold-alpha', ''],
      [PALETTE.foldDotGap, '--tm-fold-dot-gap', 'px'],
      // The radius cutoff is `lib/rects.ts`'s constant and the styles layer's
      // token, and the two are one decision written down twice.
      [TILE_RADIUS_MIN_HEIGHT, '--tm-radius-min-h', 'px'],
    ] as const) {
      const value = tokenValue(token);
      expect(value, `${token} must be declared`).not.toBeNull();
      // Anything trailing the number (a comment the declaration carries) is not
      // part of the value; `cssNumber` is the same reader the palette uses.
      expect(cssNumberOfToken(value ?? '', unit), `${token}: ${String(fallback)} vs ${String(value)}`).toBe(
        fallback,
      );
    }
  });
});

/** `cssNumber`'s job on a raw token line, tolerant of a trailing comment. */
function cssNumberOfToken(value: string, unit: '' | 'px' | 'ms'): number | null {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(px|ms)?/i.exec(value.trim());
  if (match === null) return null;
  if ((match[2] ?? '').toLowerCase() !== unit) return null;
  return Number.parseFloat(match[1] ?? '');
}

/**
 * `tokenValue`, following `var(--x)` aliases to the value they resolve to.
 *
 * Three of the map's tokens are aliases rather than literals — `--tm-canvas` is
 * `var(--surface-chart)`, and the two sanctioned edge bridges are `var(--text)`
 * and `var(--selection)` — so a text comparison that stopped at the declaration
 * would be comparing a hex against the string `var(--surface-chart)` and
 * concluding, correctly and uselessly, that they differ.
 */
function resolvedTokenValue(name: string): string | null {
  let value = tokenValue(name);
  for (let hops = 0; hops < 4 && value !== null; hops += 1) {
    const alias = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
    if (alias === null) return value;
    value = tokenValue(alias[1] ?? '');
  }
  return value;
}

describe('EVERY fallback in views/treemap.ts is pinned to its token', () => {
  /* ┌─────────────────────────────────────────────────────────────────────────┐
     │  ⚠️⚠️ GOTCHA 12'S LESSON, APPLIED TO THE WHOLE FILE RATHER THAN TO THE   │
     │  ONE MAP IT WAS LEARNED ON — AND IT CAUGHT TWO LIVE DRIFTS ON THE FIRST  │
     │  RUN, WHICH IS WHY THE ENUMERATION IS THE TEST.                         │
     │                                                                        │
     │  The gotcha reads: "fallbacks copy the SHIPPED value, and a test must   │
     │  compare them against the tokens file as text." That was written for    │
     │  the branch ramp, and only the branch ramp and the Kind six got the     │
     │  test. Everything ELSE this view falls back to went on being a second   │
     │  source of truth that only fires where no CSS test can see it:          │
     │                                                                        │
     │    `DEFAULT_DEPTH`               4  against `--tm-depth: 3`             │
     │    `DEFAULT_SELECT_CHIP_RADIUS`  4  against `--tm-select-chip-r: 3px`   │
     │    the two font stacks           plausible, and not the product's       │
     │                                                                        │
     │  The depth pair drifted the hour the design review moved the token; the │
     │  chip radius had been wrong since `--tm-radius-deep` went 4 -> 3 in the │
     │  same pass. Neither is visible in a running app, which is the point.    │
     │                                                                        │
     │  ⚠️ SO THE UNIT OF THE TEST IS THE ENUMERATION. A pin per constant      │
     │  catches the constants somebody remembered to pin; a sweep of every     │
     │  `read(...)` in `readTreemapPalette` plus every exported `DEFAULT_*`    │
     │  and `FALLBACK_*` is what catches the next one. If a fallback is added  │
     │  to that function without a row here, it is unpinned — and the row is   │
     │  cheaper to write than the branch it otherwise survives.                │
     └─────────────────────────────────────────────────────────────────────────┘ */
  const same = (a: string, b: string): boolean =>
    a.trim().toLowerCase() === b.trim().toLowerCase();

  it('resolves the aliased tokens rather than comparing against `var(...)`', () => {
    // The vacuity guard, again: three of the rows below go through an alias, and
    // a resolver that quietly returned the alias text would make them all fail
    // in a way that reads like a drift.
    expect(tokenValue('--tm-canvas')).toBe('var(--surface-chart)');
    expect(resolvedTokenValue('--tm-canvas')).toBe('#1d1a16');
    expect(resolvedTokenValue('--tm-hover-edge')).toBe('#f3efe7');
    expect(resolvedTokenValue('--tm-select-edge')).toBe('#4fd1c5');
  });

  it('matches every COLOUR and STRING fallback', () => {
    for (const [fallback, token] of [
      [PALETTE.surface, '--tm-canvas'],
      [PALETTE.kindBase, '--tm-kind-base'],
      [PALETTE.hoverEdge, '--tm-hover-edge'],
      [PALETTE.selectEdge, '--tm-select-edge'],
      [PALETTE.selectChipInk, '--text-on-selection'],
      [PALETTE.accent, '--accent'],
      // ⚠️ THE TWO FONT STACKS, WHICH HAD NEVER BEEN COMPARED AND WERE BOTH
      // WRONG. `'system-ui, -apple-system, sans-serif'` is a plausible stack and
      // not the product's, so a no-stylesheet render measured its labels in a
      // face the app never uses — and `truncateToWidth` binary-searches against
      // those measurements. Gotcha 12's shape with no colour in it.
      [PALETTE.fontUi, '--font-ui'],
      [PALETTE.fontNum, '--font-num'],
    ] as const) {
      const value = resolvedTokenValue(token);
      expect(value, `${token} must be declared`).not.toBeNull();
      expect(same(fallback, value ?? ''), `${token}: ${fallback} vs ${String(value)}`).toBe(true);
    }
    expect(PALETTE.fontUi).toBe(FALLBACK_FONT_UI);
    expect(PALETTE.fontNum).toBe(FALLBACK_FONT_NUM);
  });

  it('matches every NUMERIC fallback, units included', () => {
    for (const [fallback, token, unit] of [
      [PALETTE.hoverEdgeWidth, '--tm-hover-edge-w', 'px'],
      [PALETTE.selectEdgeWidth, '--tm-select-edge-w', 'px'],
      [PALETTE.marqueeEdgeWidth, '--tm-marquee-edge-w', 'px'],
      [PALETTE.selectChip, '--tm-select-chip', 'px'],
      [PALETTE.selectChipRadius, '--tm-select-chip-r', 'px'],
      [PALETTE.selectChipInset, '--tm-select-chip-inset', 'px'],
      [PALETTE.dimFilter, '--tm-dim-filter', ''],
      [PALETTE.dimSelect, '--tm-dim-select', ''],
      [PALETTE.hatch.width, '--tm-hatch-w', 'px'],
      [PALETTE.hatch.gap, '--tm-hatch-gap', 'px'],
      // ⚠️ THE TWO TOKENS THAT WERE DECLARED AND UNREAD FOR A WHOLE BRANCH.
      // Gotcha 12 with the failure pointing the other way: the stylesheet stated
      // a decision nothing consumed while the canvas painted a literal the
      // stylesheet could not see, so either could have moved without the other
      // and nothing would have gone red. These two rows are what makes them one
      // decision.
      [PALETTE.labelSize, '--tm-label-size', 'px'],
      [PALETTE.labelWeight, '--tm-label-weight', ''],
      [DEFAULT_ZOOM_MS, '--dur-zoom', 'ms'],
      [DEFAULT_SCAN_TICK_MS, '--dur-scan-tick', 'ms'],
      [DEFAULT_MODE_MS, '--dur-mode', 'ms'],
    ] as const) {
      const value = resolvedTokenValue(token);
      expect(value, `${token} must be declared`).not.toBeNull();
      expect(
        cssNumberOfToken(value ?? '', unit),
        `${token}: ${String(fallback)} vs ${String(value)}`,
      ).toBe(fallback);
    }
  });

  it('holds DEFAULT_DEPTH to `--tm-depth`, which is the pair that drifted', () => {
    // ⚠️ THE ONE THAT WAS ACTUALLY WRONG WHEN THIS TEST WAS WRITTEN. It moved
    // 3 -> 4 with the Phase-0 launch finding, `--tm-depth` moved 4 -> 3 in the
    // design review, and nothing sat between them — so a run with no stylesheet
    // silently restored a depth the product had abandoned. `main/prefs.ts` is
    // what actually reaches a layout; this is only the fallback, which is
    // precisely why it is the copy that goes stale unwatched.
    const value = resolvedTokenValue('--tm-depth');
    expect(value, '--tm-depth must be declared').not.toBeNull();
    expect(cssNumberOfToken(value ?? '', ''), `DEFAULT_DEPTH ${DEFAULT_DEPTH} vs ${String(value)}`).toBe(
      DEFAULT_DEPTH,
    );
  });

  it('holds the WHOLE geometry mirror to the engine, which nothing compared', () => {
    /* ┌─────────────────────────────────────────────────────────────────────┐
       │  ⚠️ A LIVE GOTCHA 12, FOUND BY A SPIKE RATHER THAN BY A FAILURE.     │
       │                                                                    │
       │  `tokens.css` writes `--tm-pad-2: 10px` with a trailing comment     │
       │  naming `TILE_PAD_D2` (not quoted here: a nested comment terminator │
       │  would close this block early, which is Gotcha 13 in a second       │
       │  language). The rule beside it says "THE RULE WHEN                  │
       │  THEY DISAGREE: THE ENGINE WINS", and NO TEST ANYWHERE COMPARED THE │
       │  TWO. CSS could have sat at 10 while the layout drew 8, silently and│
       │  for as long as it took somebody to notice the chrome not lining up │
       │  with the canvas. Every number in that group moved once already,    │
       │  in the design review (gaps 4/3 -> 2/2, pads 14/12 -> 12/10), which │
       │  is exactly the kind of pass that leaves one of eight behind.       │
       │                                                                    │
       │  ⚠️ THE PAD ITSELF DOES NOT MOVE IN THIS PASS. `TILE_PAD_D2: 10 -> 8`│
       │  was a candidate and was REFUSED on measurement (ruling 27): it     │
       │  buys +2 cells at the tests' box and zero at a real window, against │
       │  three fold ratchets and 21.27 GB more bytes in folds too small to  │
       │  say anything. Only the drift-catching is new.                      │
       └─────────────────────────────────────────────────────────────────────┘ */
    for (const [constant, token, owner] of [
      [TILE_GAP, '--tm-gap', 'engine'],
      [TILE_GAP_DEEP, '--tm-gap-deep', 'engine'],
      [TILE_PAD_D1, '--tm-pad-1', 'engine'],
      [TILE_PAD_D2, '--tm-pad-2', 'engine'],
      [TILE_PAD_DEEP, '--tm-pad-deep', 'engine'],
      [TILE_RADIUS_SHALLOW, '--tm-radius-1', 'lib/rects.ts'],
      [TILE_RADIUS_DEEP, '--tm-radius-deep', 'lib/rects.ts'],
      [TILE_RADIUS_MIN_HEIGHT, '--tm-radius-min-h', 'lib/rects.ts'],
    ] as const) {
      const value = resolvedTokenValue(token);
      expect(value, `${token} must be declared`).not.toBeNull();
      expect(
        cssNumberOfToken(value ?? '', 'px'),
        `${token} is ${String(value)}; ${owner} says ${String(constant)}`,
      ).toBe(constant);
    }
    // The vacuity guard the rows above need: two of these are equal by
    // DECISION rather than by accident (`TILE_GAP_DEEP` was 3 and is now 2, and
    // the token group says deleting either would hide a distinction the layout
    // still makes), so a reader must not conclude from a green run that the
    // sweep would notice a swap.
    expect(TILE_GAP).toBe(TILE_GAP_DEEP);
    expect(TILE_PAD_D2).toBe(10);
  });

  it('holds the chip geometry constants to their tokens by name, not by palette', () => {
    // The palette rows above compare what `readTreemapPalette` produced; these
    // compare the exported constants themselves, because a caller with no token
    // reader (`treemap-overlay.ts`'s tests, the frames before the stylesheet
    // applies) gets the constant rather than the palette.
    expect(cssNumberOfToken(resolvedTokenValue('--tm-select-chip') ?? '', 'px')).toBe(
      DEFAULT_SELECT_CHIP_PX,
    );
    expect(cssNumberOfToken(resolvedTokenValue('--tm-select-chip-r') ?? '', 'px')).toBe(
      DEFAULT_SELECT_CHIP_RADIUS_PX,
    );
    expect(cssNumberOfToken(resolvedTokenValue('--tm-select-chip-inset') ?? '', 'px')).toBe(
      DEFAULT_SELECT_CHIP_INSET_PX,
    );
  });
});

// --- the selection chip ------------------------------------------------------

describe('chipFits', () => {
  const CHIP = DEFAULT_SELECT_CHIP_PX;
  const INSET = DEFAULT_SELECT_CHIP_INSET_PX;
  /** 16 + 6 + 6. */
  const NEEDED = CHIP + INSET * 2;

  it('takes the chip plus an inset on BOTH edges', () => {
    expect(chipFits(NEEDED, NEEDED, CHIP, INSET)).toBe(true);
    expect(chipFits(NEEDED - 0.01, NEEDED, CHIP, INSET)).toBe(false);
    expect(chipFits(NEEDED, NEEDED - 0.01, CHIP, INSET)).toBe(false);
  });

  it('refuses a tile that is only wide, or only tall', () => {
    // A chip drawn on a 400 x 12 sliver would cover the tile it annotates.
    expect(chipFits(400, 12, CHIP, INSET)).toBe(false);
    expect(chipFits(12, 400, CHIP, INSET)).toBe(false);
  });

  it('refuses a chip with no size', () => {
    expect(chipFits(400, 400, 0, INSET)).toBe(false);
    expect(chipFits(400, 400, -4, INSET)).toBe(false);
  });

  it('is asked in WELL pixels, which is what the stretch is for', () => {
    // A tile of 30 layout px under a 0.5 stretch is 15 well px and holds
    // nothing. Asking in layout pixels would put a chip on it.
    const layoutW = 30;
    const layoutH = 30;
    const scale = 0.5;
    expect(chipFits(layoutW, layoutH, CHIP, INSET)).toBe(true);
    expect(chipFits(layoutW * scale, layoutH * scale, CHIP, INSET)).toBe(false);
  });
});

describe('the check mark', () => {
  it('is two segments of vector, never a glyph', () => {
    // ⚠️ `fillText('✓')` would put a typographic character on the map, at a size
    // nobody chose, in a product whose house rule is that no user-facing surface
    // carries a decorative glyph.
    const calls: PathCall[] = [];
    checkmarkPath(
      {
        moveTo: (x, y) => calls.push(['moveTo', x, y]),
        lineTo: (x, y) => calls.push(['lineTo', x, y]),
      },
      100,
      200,
      16,
    );
    expect(names(calls)).toEqual(['moveTo', 'lineTo', 'lineTo']);
  });

  it('stays inside the chip it is drawn in', () => {
    const calls: PathCall[] = [];
    const push = (name: string) => (x: number, y: number) => {
      calls.push([name, x, y]);
    };
    checkmarkPath({ moveTo: push('moveTo'), lineTo: push('lineTo') }, 10, 20, 16);
    for (const call of calls) {
      expect(call[1] ?? 0).toBeGreaterThanOrEqual(10);
      expect(call[1] ?? 0).toBeLessThanOrEqual(26);
      expect(call[2] ?? 0).toBeGreaterThanOrEqual(20);
      expect(call[2] ?? 0).toBeLessThanOrEqual(36);
    }
  });

  it('draws the elbow below the long arm, which is what makes it a check', () => {
    const calls: PathCall[] = [];
    const push = (name: string) => (x: number, y: number) => {
      calls.push([name, x, y]);
    };
    checkmarkPath({ moveTo: push('moveTo'), lineTo: push('lineTo') }, 0, 0, 100);
    const [start, elbow, tip] = calls;
    // Left to right...
    expect(start?.[1] ?? 0).toBeLessThan(elbow?.[1] ?? 0);
    expect(elbow?.[1] ?? 0).toBeLessThan(tip?.[1] ?? 0);
    // ...down to the elbow, then up past where it started.
    expect(elbow?.[2] ?? 0).toBeGreaterThan(start?.[2] ?? 0);
    expect(tip?.[2] ?? 0).toBeLessThan(start?.[2] ?? 0);
  });

  it('adds nothing for a chip with no size', () => {
    const calls: PathCall[] = [];
    checkmarkPath(
      {
        moveTo: (x, y) => calls.push(['moveTo', x, y]),
        lineTo: (x, y) => calls.push(['lineTo', x, y]),
      },
      0,
      0,
      0,
    );
    expect(calls).toHaveLength(0);
  });

  it('scales its stroke with the chip and never goes below a pixel', () => {
    expect(checkLineWidth(DEFAULT_SELECT_CHIP_PX)).toBe(2);
    expect(checkLineWidth(32)).toBe(4);
    expect(checkLineWidth(4)).toBe(1);
  });
});

// --- fills -------------------------------------------------------------------

describe('cellFill', () => {
  it('says CONTAINER or LEAF, and says nothing at all about depth', () => {
    // ⚠️ THE DESIGN REVIEW'S CENTRAL FIX, ASSERTED AS AN EQUALITY RATHER THAN AS
    // AN ABSENCE. The old scheme stepped the hue by size rank at depth 1 and
    // laid white plates below it, so the same folder was a different colour
    // depending how deep the map had been zoomed. Nesting is a stroke now, and a
    // tile's fill answers exactly one question.
    const violet = PALETTE.branch[0];
    for (const depth of [1, 2, 3, 4, 9]) {
      expect(cellFill(cell({ branch: 0, depth }), 'size', PALETTE, false)).toBe(violet?.base);
      expect(cellFill(cell({ branch: 0, depth }), 'size', PALETTE, true)).toBe(violet?.leaf);
    }
  });

  it('ignores the parent fill entirely on a node tile', () => {
    // The parent is now read by the FOLD and by nothing else. A node that
    // composited over it would put nesting back on the lightness channel.
    const amber = PALETTE.branch[2];
    expect(cellFill(cell({ branch: 2, depth: 4 }), 'size', PALETTE, false, '#FFFFFF')).toBe(
      amber?.base,
    );
    expect(cellFill(cell({ branch: 2, depth: 4 }), 'size', PALETTE, true, '#000000')).toBe(
      amber?.leaf,
    );
  });

  it('keeps every branch’s two fills inside one hue family', () => {
    // ⚠️ THE DERIVATION CHANGED AND THIS COMMENT USED TO STATE THE OLD ONE. It
    // read "the leaf is +10 L* with a* and b* held", which described the shipped
    // five and describes two of them since ruling 23 took three leaves from the
    // style reference. What survives — and what this asserts — is the WEAKER,
    // truer claim: the leaf is the lighter of the pair and they are not the same
    // colour. The ΔE ≥ 9 separation itself is a token-file measurement, recorded
    // per hue at `FALLBACK_BRANCH`.
    for (const fill of PALETTE.branch) {
      expect(fill.leaf).not.toBe(fill.base);
      expect(relativeLuminance(fill.leaf) ?? 0).toBeGreaterThan(relativeLuminance(fill.base) ?? 0);
    }
  });

  it('gives a branchless tile the fold grey rather than branch zero', () => {
    // `-1` is the root cell and anything synthetic that slipped past the two
    // checks. Branch zero would read as "this belongs to the first folder".
    expect(cellFill(cell({ branch: -1 }), 'size', PALETTE)).toBe(PALETTE.smaller);
    expect(cellFill(cell({ branch: 99 }), 'size', PALETTE)).toBe(PALETTE.smaller);
  });

  it('paints Kind mode in TWO STATES rather than along a ramp', () => {
    /* ┌───────────────────────────────────────────────────────────────────────┐
       │  ⚠️⚠️ ALPHA-AS-SHARE IS RETIRED (2026-08-18 ruling §A). Opacity is the  │
       │  least comparable channel a treemap has — two tiles of one class at    │
       │  different alphas sit apart, over different neighbours, at different   │
       │  sizes — so a ramp spent a channel on a magnitude no reader recovers.  │
       │  The old 0.55 floor was that already being conceded: half the range    │
       │  went on making the fill visible at all.                               │
       │                                                                        │
       │  ⚠️ AND THE RAMP CONTRADICTED THE RULE FORTY LINES BELOW IT — `cellFill`│
       │  declines to lighten a Kind leaf because "two tiles of the same class  │
       │  look the same", which alpha-as-share broke on every tile.             │
       └───────────────────────────────────────────────────────────────────────┘ */
    const media = PALETTE.kind['media'] ?? '';

    // At or above the threshold: the class colour FLAT, no composite at all.
    for (const share of [KIND_SHARE_FULL, 60, 99, 100]) {
      expect(cellFill(cell({ kindClass: 'media', kindShare: share }), 'kind', PALETTE)).toBe(media);
    }
    // Below it: one fixed alpha over the Kind ground. "Mostly something else."
    for (const share of [KIND_SHARE_MIN, 10, 25, KIND_SHARE_FULL - 1]) {
      expect(cellFill(cell({ kindClass: 'media', kindShare: share }), 'kind', PALETTE)).toBe(
        compositeOver(media, KIND_ALPHA_PARTIAL, PALETTE.kindBase),
      );
    }
    // ⚠️ THE NEGATIVE HALF: exactly TWO fills across the whole share range, so a
    // ramp reintroduced through any door fails here rather than merely looking
    // different. 101 shares, two answers.
    const distinct = new Set(
      Array.from({ length: 101 }, (_, share) =>
        cellFill(cell({ kindClass: 'media', kindShare: share }), 'kind', PALETTE),
      ),
    );
    // The third is the branch fill, from the sub-1% refusal below.
    expect(distinct.size).toBe(3);
    expect(KIND_SHARE_FULL).toBe(50);
    expect(KIND_ALPHA_PARTIAL).toBe(0.62);
  });

  it('hands back the class token itself at full strength, not a composite of it', () => {
    // ⚠️ `compositeOver(x, 1, ground)` is value-identical TODAY and this asserts
    // the identity rather than the arithmetic. The firewall and the shared-
    // palette tests both compare fills to tokens BY STRING, so a fill that is
    // supposed to BE its token must not depend on a rounding path staying exact.
    for (const name of KIND_CLASSES) {
      const token = PALETTE.kind[name] ?? '';
      expect(cellFill(cell({ kindClass: name, kindShare: 100 }), 'kind', PALETTE)).toBe(token);
    }
  });

  it('refuses to paint a class that holds almost none of the tile', () => {
    /* ┌───────────────────────────────────────────────────────────────────────┐
       │  ⚠️⚠️ TWO DIFFERENT FAULTS, AND THE FLOOR ONLY ANSWERS ONE. `kindShare`│
       │  is the share held by the tile's DOMINANT class — an argmax — so a     │
       │  folder whose largest class is 0.4% media was painted media. The floor │
       │  answers a LEGIBILITY fault ("at share/100 that tile was invisible")   │
       │  and ruling 15 fixed it; "this tile is a claim about a class that      │
       │  holds almost none of it" is a TRUTH fault, and 0.55 made it WORSE     │
       │  than 0.25 — the same false classification, at over half strength.     │
       │                                                                      │
       │  A REFUSAL, NEVER A FAINTER FILL. Drawing the wrong claim quietly is   │
       │  still drawing it, and it would re-open the legibility fault the floor │
       │  just closed. Below the gate the tile takes the branch fill, which is  │
       │  what an unrecognised class already gets.                             │
       │                                                                      │
       │  ⚠️ THE COST, NAMED: "90% files I do not recognise" and "no class      │
       │  reached 1%" are the same rectangle. `views/inspector.ts` holds the    │
       │  identical gate on the row's fill AND on its spoken class word, so the │
       │  three surfaces cannot disagree about what the evidence supports.      │
       └───────────────────────────────────────────────────────────────────────┘ */
    const branch = PALETTE.branch[0];
    for (const share of [0, 0.4, 0.99]) {
      expect(cellFill(cell({ kindClass: 'media', kindShare: share }), 'kind', PALETTE, false)).toBe(
        branch?.base,
      );
      // And the fall-through is the WHOLE Size-mode answer, leaf step included:
      // a tile that makes no Kind claim is drawn exactly as Size mode draws it,
      // rather than as a third thing that means neither.
      expect(cellFill(cell({ kindClass: 'media', kindShare: share }), 'kind', PALETTE, true)).toBe(
        branch?.leaf,
      );
    }
    // The negative half: at the gate itself the claim IS made, so this is a
    // threshold rather than a blanket refusal of small shares.
    expect(
      cellFill(cell({ kindClass: 'media', kindShare: KIND_SHARE_MIN }), 'kind', PALETTE, false),
    ).not.toBe(branch?.base);
    expect(KIND_SHARE_MIN).toBe(1);
  });

  it('keeps the share WEAKLY monotone, which is what two states allows', () => {
    // ⚠️ THE OLD ASSERTION WAS STRICT (`toBeGreaterThan`) AND IT WAS A CLAIM
    // ABOUT A RAMP. Under two states the map still never gets DARKER as a class
    // takes more of a tile — which is the property a reader actually relies on —
    // but it is flat within each state. Asserting strictness here would be
    // asserting the ramp's existence, which is exactly the mistake gotcha 17
    // records as "the tripwire asserts the DEFECT".
    let last = -1;
    for (const share of [KIND_SHARE_MIN, 10, 25, 49, KIND_SHARE_FULL, 75, 99, 100]) {
      const fill = cellFill(cell({ kindClass: 'code', kindShare: share }), 'kind', PALETTE);
      const lum = relativeLuminance(fill) ?? 0;
      expect(lum).toBeGreaterThanOrEqual(last);
      last = lum;
    }
    // And the step is real rather than a rounding artefact: the two states are
    // separated on every class the mode can paint. `other` is the narrowest at
    // ΔE 4.42 and is recorded at `--tm-kind-other`; nothing is zero.
    for (const name of KIND_CLASSES) {
      const below = cellFill(cell({ kindClass: name, kindShare: 49 }), 'kind', PALETTE);
      const above = cellFill(cell({ kindClass: name, kindShare: 50 }), 'kind', PALETTE);
      expect(below).not.toBe(above);
    }
  });

  it('clamps a share outside 0..100', () => {
    const media = PALETTE.kind['media'] ?? '';
    expect(cellFill(cell({ kindClass: 'media', kindShare: 250 }), 'kind', PALETTE)).toBe(media);
    // ⚠️ A NEGATIVE SHARE IS NOT CLAMPED INTO A CLAIM ANY MORE. It used to land
    // on the floor composite, which meant a wire carrying nonsense produced a
    // confident classification; it is below `KIND_SHARE_MIN`, so it is refused
    // like any other share too small to mean anything.
    expect(cellFill(cell({ kindClass: 'media', kindShare: -40 }), 'kind', PALETTE)).toBe(
      PALETTE.branch[0]?.base,
    );
  });

  it('does NOT lighten a Kind leaf, which is the one place the modes diverge', () => {
    // ⚠️ THE CLASS COLOUR IS THE DATUM HERE, so lightening a `media` leaf would
    // drag it toward a neutral the `media` tiles beside it are not — and the
    // mode's whole claim is that two tiles of the same class look the same.
    // Container-versus-leaf is carried by the nesting stroke and by the map's
    // own geometry, neither of which costs this mode a channel.
    //
    // ⚠️ FROM THE GATE UPWARD. Below `KIND_SHARE_MIN` the tile is not in Kind
    // mode's palette at all — it falls through to the branch fill, where the
    // leaf step is exactly right and is asserted by the refusal test above.
    for (const name of KIND_CLASSES) {
      for (const share of [KIND_SHARE_MIN, 37, 100]) {
        const container = cellFill(cell({ kindClass: name, kindShare: share }), 'kind', PALETTE, false);
        const leaf = cellFill(cell({ kindClass: name, kindShare: share }), 'kind', PALETTE, true);
        expect(leaf).toBe(container);
      }
    }
  });

  it('does not composite a Kind tile over its parent at any depth', () => {
    // The plates are gone from both modes. The parent's fill carries the
    // PARENT's class, so plating onto it would have painted a code folder inside
    // a media folder in media.
    const parent = cellFill(cell({ kindClass: 'media', kindShare: 90 }), 'kind', PALETTE);
    const flat = cellFill(cell({ kindClass: 'code', kindShare: 60, depth: 1 }), 'kind', PALETTE);
    for (const depth of [2, 3, 6, 9]) {
      expect(
        cellFill(cell({ kindClass: 'code', kindShare: 60, depth }), 'kind', PALETTE, false, parent),
      ).toBe(flat);
    }
  });

  it('falls back to the branch fill for a class it does not know', () => {
    // A colour is not a thing to invent. The branch is at least true about where
    // the tile sits.
    expect(cellFill(cell({ kindClass: 'quantum', kindShare: 90 }), 'kind', PALETTE)).toBe(
      PALETTE.branch[0]?.base,
    );
    expect(cellFill(cell({ kindClass: 'quantum', kindShare: 90 }), 'kind', PALETTE, true)).toBe(
      PALETTE.branch[0]?.leaf,
    );
  });

  it('draws an unrecognised kind as a plain tile', () => {
    // `shared/ipc.ts`: a `default:` that skipped unknown kinds "would silently
    // delete the one number DriveShark exists to show".
    expect(cellFill(cell({ kind: 'sparse-clone', branch: 1, depth: 2 }), 'size', PALETTE)).toBe(
      PALETTE.branch[1]?.base,
    );
  });

  it('keeps the DARK hatch for hidden space alone, in both modes', () => {
    // ⚠️ THE FOLD USED TO SHARE THE NEAR-BLACK AND NO LONGER DOES. A reader had
    // no way to tell "there is more here, ask me" from "these bytes were never
    // surveyed" except by hovering. Hidden space keeps it because hidden space
    // genuinely is a hole in the survey.
    for (const mode of ['size', 'kind'] as const) {
      expect(cellFill(cell({ kind: 'hidden', branch: 3 }), mode, PALETTE)).toBe(
        PALETTE.hatch.ground,
      );
      const fold = cellFill(cell({ kind: 'smaller', branch: 3 }), mode, PALETTE);
      expect(fold).not.toBe(PALETTE.hatch.ground);
      expect(relativeLuminance(fold) ?? 0).toBeGreaterThan(
        relativeLuminance(PALETTE.hatch.ground) ?? 0,
      );
    }
  });
});

// --- the fold's tint ---------------------------------------------------------

describe('foldFill and foldGround', () => {
  it('mixes the PARENT’S fill toward the canvas, not a grey toward the parent', () => {
    // ⚠️ THE DIRECTION, ASSERTED, BECAUSE IT SHIPPED THE OTHER WAY ROUND FOR A
    // WHOLE BRANCH AND THE TWO ARE ONE ARGUMENT ORDER APART.
    const parent = PALETTE.branch[2]?.base ?? '';
    expect(foldFill(parent, PALETTE)).toBe(
      compositeOver(parent, PALETTE.foldAlpha, PALETTE.surface),
    );
    expect(foldFill(parent, PALETTE)).not.toBe(
      compositeOver(PALETTE.smaller, PALETTE.foldAlpha, parent),
    );
  });

  it('lands every fold strictly between the canvas and the parent it belongs to', () => {
    // ⚠️ THE CLAUSE THE TREATMENT'S MEANING RESTS ON, AND IT IS NOW A CLAIM
    // ABOUT SIGN RATHER THAN ABOUT IDENTITY. The old scheme laid a neutral grey
    // on the parent, and because that grey sits INSIDE the family's lightness
    // range the composite came out lighter than three of the ten fills and
    // darker than seven — a fold that advanced out of some parents and receded
    // into others. Mixing toward the canvas cannot do that: the canvas is below
    // every fill in the family, so every fold is darker than its parent and
    // lighter than the ground, always, for all ten.
    const canvas = relativeLuminance(PALETTE.surface) ?? 0;
    for (const branch of PALETTE.branch) {
      for (const ground of [branch.base, branch.leaf]) {
        const tint = foldFill(ground, PALETTE);
        const y = relativeLuminance(tint) ?? 0;
        expect(y, `${tint} over ${ground}`).toBeLessThan(relativeLuminance(ground) ?? 0);
        expect(y, `${tint} over canvas`).toBeGreaterThan(canvas);
      }
    }
  });

  it('takes the parent’s fill when there is one', () => {
    const parent = PALETTE.branch[1]?.base ?? '';
    expect(foldGround(cell({ kind: 'smaller', branch: -1 }), PALETTE, parent)).toBe(parent);
  });

  it('resolves a depth-1 fold from its OWN branch when there is no parent', () => {
    // ⚠️ THE EXPLODED FOLD. When one directory holds most of the map the engine
    // draws its children beside the root's own with no frame, so that folder's
    // tail is a second depth-1 fold — and two grey rectangles standing for two
    // different halves of the map is the confusion the branch hue prevents. The
    // engine sets `branch` on it; this is the renderer honouring that.
    expect(foldGround(cell({ kind: 'smaller', branch: 4 }), PALETTE, null)).toBe(
      PALETTE.branch[4]?.base,
    );
    expect(cellFill(cell({ kind: 'smaller', branch: 4 }), 'size', PALETTE, false, null)).toBe(
      foldFill(PALETTE.branch[4]?.base ?? '', PALETTE),
    );
  });

  it('gives the ROOT’s own fold the FLAT neutral, because it belongs to no branch', () => {
    // ⚠️ `null` RATHER THAN THE GREY, AND THE INVERTED COMPOSITE IS WHY IT HAD
    // TO BECOME A THIRD ANSWER. While the grey was the thing laid ON TOP,
    // answering `--tm-smaller` here was harmless — the grey over the grey is the
    // grey. Now the ground is what gets mixed TOWARDS the canvas, so returning
    // the neutral would draw the root's own tail at 55% of `--tm-smaller`: a
    // dark grey at 2.20:1, on the ONE fold that genuinely is read against bare
    // canvas rather than inside a parent. `tokens.css` states the contract —
    // "that one alone takes flat `--tm-smaller`" — and the token's whole
    // derivation (L* 48.51, 4.05:1, ΔE 26.82 from the nearest branch fill) is a
    // claim about this tile.
    expect(foldGround(cell({ kind: 'smaller', branch: -1 }), PALETTE, null)).toBeNull();
    expect(cellFill(cell({ kind: 'smaller', branch: -1 }), 'size', PALETTE)).toBe(PALETTE.smaller);
    // And it is measurably the light grey rather than a tint of it.
    expect(
      relativeLuminance(cellFill(cell({ kind: 'smaller', branch: -1 }), 'size', PALETTE)) ?? 0,
    ).toBeGreaterThan(relativeLuminance(foldFill(PALETTE.smaller, PALETTE)) ?? 1);
  });

  it('paints the same tint in Kind mode, because a fold has no class', () => {
    // `kindShare` is 0 on every synthetic tile by the wire's rule: a fold is
    // bytes nobody classified, and colouring it as something we could classify
    // is the one thing the mode must not do.
    const parent = PALETTE.branch[0]?.base ?? '';
    expect(cellFill(cell({ kind: 'smaller', branch: 0 }), 'kind', PALETTE, false, parent)).toBe(
      foldFill(parent, PALETTE),
    );
  });
});

/* ========================================================================
   THE FILL GATE, EXTENDED — THE THREE FILLS ITS ENUMERATION HAS NO ROW FOR,
   AND THE PALETTE IT HAS NEVER BEEN RUN AGAINST

   ⚠️⚠️ READ THIS BEFORE ADDING ANYTHING HERE: THE RULE ALREADY HAS AN OWNER.
   `the fill gate: nothing on the map is darker than the canvas` (above) is the
   canonical statement of "a tile is a thing, and a thing is lighter than the
   space it is on", it sweeps `everyFill()` — five branches x {container, leaf} x
   nine depths, every fold over a branch fill, the flat branchless fold, and all
   six Kind classes at all 101 shares x {container, leaf} — and it is NOT
   superseded by anything below. This block exists only because the
   `Build fixes.dc.html` review re-proposed the rule as a gate assertion, which
   is a reason to ask WHAT THE EXISTING INSTRUMENT CANNOT SEE rather than a
   reason to write a second copy of it. Three answers, and the third is the one
   that found something:

   1 · IT RUNS ONLY AGAINST `PALETTE`, WHICH IS THE FALLBACKS. That palette is
       `readTreemapPalette(tokens({}))` — every token absent, every fallback in
       force — so the gate has never been asked about the values a user actually
       sees. This is Gotcha 12's exact shape (a fallback ramp carried `--accent`
       for a whole branch, invisible because every CSS test measures the
       stylesheet and the fallback only fires without one), and the fallbacks are
       pinned to the tokens by an enumeration elsewhere in this file — so the two
       agree TODAY and the gate would still not notice the day they stopped.

   2 · THE HATCH IS EXEMPTED, SO NOTHING SWEEPS IT AS A FILL. The exemption is
       correct — hidden space is the absence of a tile — but `--tm-hatch-a`, the
       LINE painted over the ground, is in no enumeration at all, and
       `--tm-kind-base` is swept by the firewall test and not by the gate.

   3 · ⚠️ A FOLD CAN BE DRAWN INSIDE A KIND TILE, AND `everyFill()` FOLDS ONLY
       OVER BRANCH FILLS. `buildFills` hands each fold `out[cell.parentCell]` —
       the parent's ALREADY-COMPUTED fill, in whatever mode is live — so in Kind
       mode a fold's ground is a Kind composite. That family is not in the
       enumeration, which is Gotcha 17's sixth shape: A MEASUREMENT SCOPED TO ONE
       KIND REPORTS THAT KIND'S NUMBER AS THE MAP'S. It is also not academic —
       see the note on the darkest fold below.

   ⚠️ THE UNIT IS RAW RELATIVE LUMINANCE, NOT WCAG CONTRAST, and the two are
   confused in this repo's own records — on the violet fold they read 7.88x and
   1.61:1 ON THE SAME PAIR. Nothing is added to either side below. See `wcag`
   above for the other quantity and for why it is not this one.

   WHY THE RULE HOLDS, so a future edit can tell which changes are free: every
   composite the map builds is mixed TOWARD the canvas (`foldFill`) or toward a
   ground that is itself above it (`kindBase`), and `compositeOver(x, a, ground)`
   cannot land outside `[min(x, ground), max(x, ground)]`. The floor is a
   property of the DIRECTION, not of any constant — which is why compositing a
   fold toward BLACK still clears the canvas, and why only three edits can break
   it: reversing a composite, lowering a ground below the canvas, or raising the
   canvas above a literal.
   ===================================================================== */

/**
 * The palette as the SHIPPED STYLESHEET spells it, to be swept beside `PALETTE`.
 *
 * ⚠️ IT GOES THROUGH `resolvedTokenValue` — THE FILE'S EXISTING ALIAS HOP —
 * RATHER THAN A SECOND COPY OF IT. `--tm-canvas` is declared
 * `var(--surface-chart)`, an alias rather than a second literal, which is
 * `tokens.css`'s own stated pattern; a sweep that read the raw declaration would
 * hand `readTreemapPalette` the string `"var(--surface-chart)"`, take an
 * unparseable canvas, and then measure every fill against a `null` it had
 * quietly defaulted to zero. That looks exactly like a pass, which is why the
 * first test below asserts the resolution reached a hex.
 *
 * ⚠️ TWO PALETTES, BECAUSE THE FALLBACKS ARE A SECOND SOURCE OF TRUTH AND ONLY
 * ONE OF THE TWO IS WHAT A USER SEES. `PALETTE` is
 * `readTreemapPalette(tokens({}))` — every token absent, every fallback in force
 * — so a sweep over it alone is blind to the stylesheet, and a sweep over the
 * stylesheet alone is blind to Gotcha 12's whole failure mode (a fallback ramp
 * carrying `--accent` for a branch, invisible because every CSS test measures
 * the stylesheet and the fallback only fires without one). Both, or neither.
 */
const SHIPPED_PALETTE: TreemapPalette = readTreemapPalette(
  (name) => resolvedTokenValue(name) ?? '',
);

/**
 * Every fill `cellFill` can put on a tile, each labelled with the tile it is.
 *
 * ⚠️ DERIVED THROUGH `cellFill` RATHER THAN RE-DERIVED HERE. Gotcha 17's first
 * shape is a test that models the product instead of measuring it — the styles
 * firewall sweep composited folds in the direction nothing paints, and so
 * measured a colour the app never produces. Every row below is the string the
 * paint path would actually receive.
 */
function everyMapFill(palette: TreemapPalette): { what: string; hex: string }[] {
  const rows: { what: string; hex: string }[] = [];
  const push = (what: string, hex: string): void => {
    rows.push({ what, hex });
  };

  // The fills a tile WITH CHILDREN can wear, which are exactly the fills a fold
  // can be drawn inside. Collected as it goes, so the fold rows below cannot
  // drift out of step with the parent rows they are derived from.
  const parents: { what: string; hex: string }[] = [];
  const parent = (what: string, hex: string): void => {
    parents.push({ what, hex });
    push(what, hex);
  };

  // Size mode. A leaf takes the lightened pair and can never be a fold's ground,
  // because a leaf is the end of the road and has nothing drawn inside it.
  palette.branch.forEach((_, b) => {
    parent(`Size --tm-branch-${b}`, cellFill(cell({ branch: b }), 'size', palette, false));
    push(`Size --tm-branch-${b}-leaf`, cellFill(cell({ branch: b }), 'size', palette, true));
  });

  // Kind mode. `KIND_SHARE_MIN` is the lowest share that gets a class colour at
  // all, so it is the DARKEST a classified tile can be — the end of this scale
  // that a ground below the canvas would drag under. 100 is the other end, and
  // the midpoint is carried so a non-monotone alpha could not hide between them.
  for (const kindClass of KIND_CLASSES) {
    for (const kindShare of [KIND_SHARE_MIN, 50, 100]) {
      parent(
        `Kind ${kindClass} @ share ${kindShare}`,
        cellFill(cell({ kindClass, kindShare }), 'kind', palette),
      );
    }
  }

  // Every fold but one: its parent tile's own fill mixed toward the canvas.
  for (const { what, hex } of parents) {
    push(
      `fold inside ${what}`,
      cellFill(cell({ kind: 'smaller', branch: -1 }), 'size', palette, false, hex),
    );
  }

  // The exploded depth-1 fold: no painted parent, so it resolves from its own
  // branch ordinal. `cells[0]` is never painted, which is why this case exists.
  palette.branch.forEach((_, b) => {
    push(
      `exploded depth-1 fold, branch ${b}`,
      cellFill(cell({ kind: 'smaller', branch: b }), 'size', palette, false, null),
    );
  });

  // The scan root's own tail: the ONE tile that wears the flat neutral, because
  // it is the one fold read against bare canvas rather than inside a parent.
  push(
    '--tm-smaller (the scan root’s own fold)',
    cellFill(cell({ kind: 'smaller', branch: -1 }), 'size', palette, false, null),
  );

  // Hidden space, in both modes. `cellFill` answers the hatch GROUND; the LINE
  // is painted over it by `hatchPattern`, so it is a fill on this map too and
  // the darker of the two is the one that decides this rule.
  for (const mode of ['size', 'kind'] as const) {
    push(`hidden space, ${mode} mode (--tm-hatch-b, the ground)`, cellFill(cell({ kind: 'hidden' }), mode, palette));
  }
  push('--tm-hatch-a (the hatch line)', palette.hatch.line);

  // ⚠️ NOT A DRAWN TILE, AND IT IS HERE ANYWAY — NAMED SO NOBODY READS IT AS
  // ONE. `--tm-kind-base` is the ground every Kind fill composites over, seen
  // through at most 45% of a tile since the alpha floor rose to 0.55. It is the
  // value the whole low-share end of Kind mode is pulled toward, so a ground
  // below the canvas puts tiles below it without any single token being wrong —
  // which is precisely the argument `tokens.css` gives for it not being
  // `--tm-canvas` in the first place.
  push('--tm-kind-base (the ground every Kind fill is mixed toward)', palette.kindBase);

  return rows;
}

describe.each([
  ['the fallbacks', PALETTE],
  ['the shipped tokens', SHIPPED_PALETTE],
])('no fill the map can paint is darker than the canvas — %s', (_label, palette) => {
  it('resolved a canvas it can actually measure against', () => {
    // ⚠️ THE VACUITY GUARD, AND IT IS THE WHOLE REASON THE ALIAS HOP EXISTS. An
    // unparseable canvas makes `relativeLuminance` answer `null`, and a sweep
    // that compares against a defaulted 0 passes on every input there is.
    expect(palette.surface).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(relativeLuminance(palette.surface)).not.toBeNull();
    // Both palettes must be measuring the SAME canvas, or one of the two rules
    // being checked below is a rule about a colour that does not ship.
    expect(palette.surface.toLowerCase()).toBe('#1d1a16');
  });

  it('is looking at every fill it claims to be looking at', () => {
    const rows = everyMapFill(palette);
    // A sweep that found nothing passes silently. So does one that quietly
    // narrowed to the ten Size-mode fills the previous instrument covered.
    expect(rows.length).toBeGreaterThanOrEqual(60);
    expect(palette.branch.length).toBe(5);
    // The rows the OLD sweep did not have, named individually — an enumeration
    // that lost these would still clear the count above.
    const what = rows.map((r) => r.what);
    expect(what).toContain('fold inside Kind media @ share 1');
    expect(what).toContain('fold inside Size --tm-branch-3');
    expect(what).toContain('--tm-hatch-a (the hatch line)');
    expect(what).toContain('--tm-smaller (the scan root’s own fold)');
    // Every row is a colour that parsed. An unparseable fill would otherwise
    // measure 0 and read as the darkest thing on the map, or worse, as fine.
    expect(rows.filter((r) => relativeLuminance(r.hex) === null)).toEqual([]);
  });

  it('clears the canvas on every one of them', () => {
    const canvas = relativeLuminance(palette.surface) ?? 0;
    const offenders = everyMapFill(palette)
      .map((row) => ({ ...row, y: relativeLuminance(row.hex) ?? 0 }))
      .filter((row) => row.y < canvas)
      .map((row) => `${row.what} → ${row.hex} at ${(row.y / canvas).toFixed(2)}x the canvas`);
    expect(offenders).toEqual([]);
  });

  it('records WHICH fold is actually the darkest, which is not the one the gate above pins', () => {
    /* ┌─────────────────────────────────────────────────────────────────────────┐
       │  ⚠️⚠️ THE GATE ABOVE PINS ITS OWN SUBSET'S WORST CASE, NOT THE MAP'S.   │
       │  The darkest fold the map can paint is a fold inside a LOW-SHARE KIND   │
       │  TILE, which that sweep has no row for. Since the suite-style pass     │
       │  (2026-08-23) raised the canvas to `#1D1A16`:                          │
       │                                                                        │
       │    fold inside Kind other @ share 1    #302b24    2.35x the canvas      │
       │    fold over branch 4 (lime container) #2f3619    3.13x   <- the pin    │
       │    fold over branch 0 (violet cont.)   #372c61    3.29x                 │
       │                                                                        │
       │  `[verified: run 2026-08-23 — through cellFill, both palettes]`. The    │
       │  cool figures these replace, for the record: `#24272e` 4.20x,           │
       │  `#283117` 5.62x, `#30275f` 6.03x.                                      │
       │                                                                        │
       │  ⚠️ THE RATIOS ALL FELL AGAIN, TWICE NOW, AND FOR TWO DIFFERENT         │
       │  REASONS. In 2026-08-18 the FILLS darkened (a fold is its parent mixed  │
       │  toward the canvas, so darkening every parent darkens every fold). In   │
       │  2026-08-23 the CANVAS rose instead — the folds barely moved and the    │
       │  denominator did. Same direction, opposite mechanism, and the second    │
       │  one is the one that has a floor: the rule is "above the canvas", so a  │
       │  rising canvas is the only movement that can ever reach it. The RULE is │
       │  unchanged and still holds — 2.35x is well above 1.0x — and the         │
       │  quantity that matters for legibility is still on the right side: the   │
       │  darkest fold's own white label is 14.03:1, against 4.5:1 required.     │
       │                                                                        │
       │  ⚠️ THE UNIT IS RAW RELATIVE LUMINANCE, NOT WCAG CONTRAST. This repo    │
       │  has confused the two on this exact pair before — 7.88x and 1.61:1 were │
       │  published for one fold in one paragraph. Nothing is added to either    │
       │  side of the ratios above.                                              │
       │                                                                        │
       │  ⚠️ AND THE OLD PIN'S POINT SURVIVES ITS VALUE. `#2a2c34`, the previous │
       │  worst case, was ONE BYTE from `#2A2C33` — the colour the fold shipped  │
       │  as for a whole branch, the "hole punched in the map" this gate exists  │
       │  to prevent. The new worst case is further from it, not nearer.         │
       │                                                                        │
       │  Pinned as a RATIO and as the ROW NAME, so that a change which makes    │
       │  some other fold the darkest fails here with a name rather than         │
       │  silently re-pointing the claim.                                        │
       └─────────────────────────────────────────────────────────────────────────┘ */
    const canvas = relativeLuminance(palette.surface) ?? 0;
    const folds = everyMapFill(palette)
      .filter((row) => row.what.startsWith('fold'))
      .map((row) => ({ ...row, y: relativeLuminance(row.hex) ?? 0 }))
      .sort((a, b) => a.y - b.y);

    const darkest = folds[0];
    expect(darkest?.what).toBe('fold inside Kind other @ share 1');
    expect(darkest?.hex).toBe('#302b24');
    // Above the canvas — the rule — with the measured margin recorded so an
    // erosion is a number rather than a still-passing assertion.
    expect((darkest?.y ?? 0) / canvas).toBeGreaterThan(1);
    expect((darkest?.y ?? 0) / canvas).toBeCloseTo(2.35, 1);
    // ⚠️ AND THE HALF THE LUMINANCE RATIO DOES NOT SAY: the darkest fold on the
    // map still carries a legible label, which is the reason the ruling's
    // proposed L* floor for folds was refused as a rule nothing exercises.
    expect(wcag('#ffffff', darkest?.hex ?? '')).toBeGreaterThan(4.5);
  });
});

describe('the shipped-token palette is reading the stylesheet, not the fallbacks', () => {
  it('resolved `--tm-canvas` through its alias rather than defaulting', () => {
    // ⚠️ THE PROVENANCE GUARD, AND IT IS THE ONE THING THE SWEEP ABOVE CANNOT
    // ASSERT ABOUT ITSELF. `readTreemapPalette` answers its own fallback for any
    // token that reads empty, so a `SHIPPED_PALETTE` whose reader silently
    // returned `''` for everything would be a second, identical copy of
    // `PALETTE` — and every assertion over it would pass while measuring the
    // fallbacks twice and the stylesheet never. That is Gotcha 19's shape at the
    // level of a fixture: an experiment that did not run, reporting green.
    expect(tokenValue('--tm-canvas')).toBe('var(--surface-chart)');
    expect(SHIPPED_PALETTE.surface).not.toBe('var(--surface-chart)');
    expect(SHIPPED_PALETTE.surface).toBe(resolvedTokenValue('--surface-chart'));
  });

  it('carries the stylesheet’s own spelling, which the fallbacks do not', () => {
    // The two files spell hex in different cases on purpose, and that difference
    // is free evidence of which source a value came from: `tokens.css` is
    // lowercase throughout, the fallbacks in `views/treemap.ts` are uppercase.
    // A palette that had quietly collapsed onto the fallbacks would fail here.
    // ⚠️ THE PAIR HAS TO CONTAIN A LETTER TO BE EVIDENCE AT ALL, AND WHICH
    // TOKEN QUALIFIES MOVED WITH THE WARM RETINT — SO THE TRAP SWAPPED ENDS
    // RATHER THAN GOING AWAY. The first draft of this test asserted
    // `--tm-hatch-b` `#141519` — six digits, no letters, so its two spellings
    // were byte identical and it could distinguish nothing: a tautology dressed
    // as a check. The suite-style pass took that token to `#201d18`, which now
    // carries a letter, and handed the same defect to `--tm-hatch-a`, which
    // became `#262219`. The second row therefore re-points at `--tm-hatch-edge`
    // `#5a534a` (ruling P7): letters in both spellings, and it stays a hatch
    // token so the row is still evidence about the same group of values.
    expect(SHIPPED_PALETTE.surface).toBe('#1d1a16');
    expect(PALETTE.surface).toBe('#1D1A16');
    expect(SHIPPED_PALETTE.hatchEdge).toBe('#5a534a');
    expect(PALETTE.hatchEdge).toBe('#5A534A');
  });
});

/* ========================================================================
   EVERY TYPE SIZE THE CANVAS DRAWS IS A STEP ON THE NINE-STEP RAMP

   The second of the `Build fixes.dc.html` review's two closing gate assertions.
   The CSS half of the same rule lives in `renderer-styles.test.ts` ('every
   font-size in the cascade is a step on the nine-step ramp'), because that file
   owns the rule parser and this one owns the constants — AND THE SPLIT IS NAMED
   IN BOTH PLACES ON PURPOSE. Gotcha 17: an exemption or a filter in a test is a
   claim that the excluded region is covered by something else, so each half says
   which file covers the other. Neither half is the rule on its own: the canvas
   does not read the cascade, so a `LABEL_*_PX` off the ramp is invisible to
   every CSS test there is.

   ⚠️ THE RAMP IS READ OUT OF `tokens.css`, NOT WRITTEN DOWN HERE. A third copy
   of nine numbers is the thing this file's fallback enumeration exists to
   refuse, and the ramp has already moved once on this branch (the
   style-reference pass rebuilt it: `--fs-lg` 16 -> 18, `--fs-xl` 20 -> 19, three
   steps added and four retired). A test carrying its own spelling of the ramp
   would have had to be edited to stay green through that, which is the same as
   not having had it.
   ===================================================================== */

/** The nine steps, by name, in ramp order. The names are the contract. */
const TYPE_SCALE_TOKENS = [
  '--fs-caps',
  '--fs-xs',
  '--fs-sm',
  '--fs-base',
  '--fs-body',
  '--fs-body-lg',
  '--fs-lg',
  '--fs-xl',
  '--fs-3xl',
] as const;

describe('every type size the canvas draws is a step on the ramp', () => {
  /** The ramp as `tokens.css` declares it: name -> px. */
  const ramp = ((): Map<string, number> => {
    const out = new Map<string, number>();
    for (const name of TYPE_SCALE_TOKENS) {
      const raw = resolvedTokenValue(name);
      if (raw === null) continue;
      const px = /^(\d+(?:\.\d+)?)px$/.exec(raw);
      if (px !== null) out.set(name, Number.parseFloat(px[1] as string));
    }
    return out;
  })();

  /**
   * Every `LABEL_*_PX` this view exports, DISCOVERED rather than listed.
   *
   * ⚠️ DISCOVERED IS THE WHOLE VALUE OF IT. A hand-kept list is a list that a
   * new constant does not join, and the failure is silent in the reassuring
   * direction — the sweep stays green and simply stops looking. Scoped to the
   * `LABEL_` prefix because `DEFAULT_SELECT_CHIP_PX` and its two neighbours are
   * `_PX` too and are chip GEOMETRY, not type: a rule that pulled them in would
   * fail on a correct 16px chip and teach the next reader to widen the filter.
   */
  const drawnSizes = ((): { name: string; px: number }[] => {
    const found: { name: string; px: number }[] = [];
    const re = /^export const (LABEL_[A-Z0-9_]*_PX)\s*=\s*(\d+(?:\.\d+)?);/gm;
    let m: RegExpExecArray | null;
    while ((m = re.exec(strip(TREEMAP_SRC))) !== null) {
      found.push({ name: m[1] as string, px: Number.parseFloat(m[2] as string) });
    }
    // ⚠️ THE ENGINE'S CONSTANT IS ADDED BY HAND AND THE REASON IS NAMED. The
    // `'name'` strip draws at `LABEL_NAME_PX_COMPACT`, which is declared in
    // `packages/engine` and IMPORTED here (`labelFonts` sets `nameCompact` from
    // it), so a source sweep of this file cannot see it — and it is as much a
    // size the canvas draws as the five above.
    found.push({ name: 'LABEL_NAME_PX_COMPACT (engine)', px: LABEL_NAME_PX_COMPACT });
    return found;
  })();

  it('found the ramp and the constants it claims to be checking', () => {
    // Nine steps, all present, all plain px. A ramp that failed to parse would
    // make every membership test below vacuous.
    expect([...ramp.keys()]).toEqual([...TYPE_SCALE_TOKENS]);
    expect([...ramp.values()]).toEqual([11, 11, 12, 13, 13.5, 15, 18, 19, 34]);
    // ⚠️ AND NO TENTH STEP HAS APPEARED WITHOUT JOINING THE LIST. Without this
    // the rule weakens itself: adding `--fs-md: 14` to `tokens.css` would make
    // a 14px constant legal without anyone deciding that it should be.
    const declared = [...TOKENS_CSS.matchAll(/^\s*(--fs-[\w-]+)\s*:/gm)].map((m) => m[1] as string);
    expect([...new Set(declared)].sort()).toEqual([...TYPE_SCALE_TOKENS].sort());

    // The five exported constants plus the engine's one. A regex that silently
    // matched nothing is this instrument's own failure mode.
    expect(drawnSizes.map((d) => d.name).sort()).toEqual([
      'LABEL_EXTRA_PX',
      'LABEL_NAME_PX',
      'LABEL_NAME_PX_COMPACT (engine)',
      'LABEL_PREFIX_PX',
      'LABEL_ROT_PX',
      'LABEL_SIZE_PX',
    ]);
  });

  it('draws nothing at a size the ramp does not name', () => {
    const steps = new Set(ramp.values());
    const offenders = drawnSizes
      .filter((d) => !steps.has(d.px))
      .map((d) => `${d.name} = ${d.px}px is not a step on the ramp`);
    expect(offenders).toEqual([]);
  });

  it('pins the tile label to the ramp through the token as well as the constant', () => {
    // ⚠️ TWO SPELLINGS OF ONE SIZE, WHICH IS WHY BOTH ENDS ARE ASSERTED. The
    // paint path reads `--tm-label-size` and keeps `LABEL_NAME_PX` as its
    // no-stylesheet fallback, so a drift makes the canvas draw one size and the
    // cascade another. `renderer-styles.test.ts` pins the TOKEN to
    // `--fs-body-lg`; this pins the CONSTANT to the same step, and neither
    // statement implies the other.
    expect(PALETTE.labelSize).toBe(LABEL_NAME_PX);
    expect(ramp.get('--fs-body-lg')).toBe(LABEL_NAME_PX);
    expect(SHIPPED_PALETTE.labelSize).toBe(LABEL_NAME_PX);
  });
});

// --- the leaf flags ----------------------------------------------------------

/** A chained cell, hand-built. Everything the fill pass reads. */
function chainedCell(over: Partial<ChainedFillCell> = {}): ChainedFillCell {
  return {
    kind: 'node',
    depth: 1,
    branch: 0,
    kindClass: 'other',
    kindShare: 0,
    parentCell: 0,
    ...over,
  };
}

/** The root cell every hand-built map starts with: full viewport, no branch. */
const ROOT_CELL = chainedCell({ depth: 0, branch: -1, parentCell: -1 });

describe('leafFlags', () => {
  it('calls a cell a leaf when nothing is drawn inside it', () => {
    // Root, two depth-1 children, two children of the first.
    const flags = leafFlags([
      ROOT_CELL,
      chainedCell({ depth: 1, parentCell: 0 }),
      chainedCell({ depth: 1, parentCell: 0 }),
      chainedCell({ depth: 2, parentCell: 1 }),
      chainedCell({ depth: 2, parentCell: 1 }),
    ]);
    expect(Array.from(flags)).toEqual([0, 0, 1, 1, 1]);
  });

  it('counts a synthetic child as a child, because it fills the interior', () => {
    // ⚠️ A FOLD IS DRAWN INSIDE ITS PARENT and takes up room there, so a parent
    // whose only visible child is its fold is NOT the end of the road — zooming
    // it frees the children the floor could not draw. Colouring it as a leaf
    // would say the opposite.
    const flags = leafFlags([
      ROOT_CELL,
      chainedCell({ depth: 1, parentCell: 0 }),
      chainedCell({ depth: 2, parentCell: 1, kind: 'smaller', branch: -1 }),
    ]);
    expect(flags[1]).toBe(0);
    expect(flags[2]).toBe(1);
  });

  it('calls a one-cell map’s root a leaf', () => {
    // The volume whose every child folded: one tile, nothing inside it.
    expect(Array.from(leafFlags([ROOT_CELL]))).toEqual([1]);
  });

  it('ignores a parent reference that points outside the map', () => {
    // The array arrives as JSON. An out-of-range index must not throw and must
    // not silently mark some unrelated cell as a container.
    const flags = leafFlags([ROOT_CELL, chainedCell({ parentCell: 400 }), chainedCell({ parentCell: -3 })]);
    expect(Array.from(flags)).toEqual([1, 1, 1]);
  });
});

describe('buildFills', () => {
  /** Root, three depth-1 violet children, two children of the first, one deeper. */
  const MAP: ChainedFillCell[] = [
    ROOT_CELL,
    chainedCell({ depth: 1, parentCell: 0 }),
    chainedCell({ depth: 1, parentCell: 0 }),
    chainedCell({ depth: 1, parentCell: 0 }),
    chainedCell({ depth: 2, parentCell: 1 }),
    chainedCell({ depth: 2, parentCell: 1 }),
    chainedCell({ depth: 3, parentCell: 4 }),
  ];

  it('fills every container with the base and every leaf with the leaf step', () => {
    const out: string[] = [];
    buildFills(MAP, 'size', PALETTE, out);
    const violet = PALETTE.branch[0];

    expect(out[1]).toBe(violet?.base); // has children
    expect(out[2]).toBe(violet?.leaf); // has none
    expect(out[3]).toBe(violet?.leaf);
    expect(out[4]).toBe(violet?.base); // has a child at depth 3
    expect(out[5]).toBe(violet?.leaf);
    expect(out[6]).toBe(violet?.leaf);
  });

  it('gives two tiles at the SAME depth different fills when one is closed', () => {
    // ⚠️ THE FACT THE OLD SCHEME COULD NOT SAY. A closed folder and an open one
    // are the same rectangle at the same depth; the map's geometry cannot tell
    // them apart, and this is the whole of what the fill channel now buys.
    const out: string[] = [];
    buildFills(MAP, 'size', PALETTE, out);
    expect(out[1]).not.toBe(out[2]);
  });

  it('tints a fold into the fill of the parent it hangs in', () => {
    const out: string[] = [];
    buildFills(
      [
        ROOT_CELL,
        chainedCell({ depth: 1, parentCell: 0 }),
        chainedCell({ depth: 2, parentCell: 1, kind: 'smaller', branch: 0 }),
      ],
      'size',
      PALETTE,
      out,
    );
    expect(out[1]).toBe(PALETTE.branch[0]?.base);
    expect(out[2]).toBe(foldFill(out[1] ?? '', PALETTE));
  });

  it('does NOT treat the root cell as a ground for a depth-1 fold', () => {
    // ⚠️ `cells[0]` COVERS THE VIEWPORT AND IS NEVER PAINTED — the canvas surface
    // IS the root — so its fill is not a colour anything sits on. A depth-1 fold
    // must reach `foldGround` with no parent, which is where the exploded fold's
    // whole argument happens.
    const out: string[] = [];
    buildFills(
      [ROOT_CELL, chainedCell({ depth: 1, parentCell: 0, kind: 'smaller', branch: 3 })],
      'size',
      PALETTE,
      out,
    );
    expect(out[1]).toBe(foldFill(PALETTE.branch[3]?.base ?? '', PALETTE));
    expect(out[1]).not.toBe(foldFill(out[0] ?? '', PALETTE));
  });

  it('gives every tile the light ink, including the fills that used to flip', () => {
    // ⚠️ THE TWO FILLS NAMED HERE ARE THE OLD TEST'S OWN TWO. It asserted that
    // the violet container took light and the amber leaf took dark, and both
    // halves were true of the palette it was written against. Under the ruling
    // palette the amber leaf clears 4.5:1 with white (5.22:1), so the flip has
    // nothing left to catch and the ink is one value.
    expect(contrastText(PALETTE.branch[0]?.base ?? '')).toBe('light');
    expect(contrastText(PALETTE.branch[2]?.leaf ?? '')).toBe('light');
  });

  it('reuses the caller’s array rather than allocating one', () => {
    const out: string[] = ['stale', 'stale', 'stale', 'stale', 'stale', 'stale', 'stale', 'stale'];
    buildFills(MAP, 'size', PALETTE, out);
    expect(out).toHaveLength(MAP.length);
    expect(out).not.toContain('stale');
  });

  it('refuses a parent reference that points forward or at itself', () => {
    // The cell array arrives as JSON. A slot this pass has not filled is not a
    // colour to read; the fold falls back to its own branch instead.
    const out: string[] = [];
    buildFills(
      [ROOT_CELL, chainedCell({ depth: 2, parentCell: 4, kind: 'smaller', branch: 1 })],
      'size',
      PALETTE,
      out,
    );
    expect(out[1]).toBe(foldFill(PALETTE.branch[1]?.base ?? '', PALETTE));
  });

  it('leaves hidden space the hatch at any depth', () => {
    const out: string[] = [];
    buildFills(
      [ROOT_CELL, chainedCell({ depth: 1 }), chainedCell({ depth: 1, kind: 'hidden', branch: -1 })],
      'size',
      PALETTE,
      out,
    );
    expect(out[2]).toBe(PALETTE.hatch.ground);
  });
});

// --- the two gates every computed fill must pass -----------------------------

/**
 * Every fill the scheme can produce, over a plausible map.
 *
 * Five branches x {container, leaf} x {size, kind} x every fold tint x a depth
 * chain — which is the whole space now that nothing composites over a parent
 * except the fold.
 */
function everyFill(): { readonly what: string; readonly fill: string }[] {
  const out: { what: string; fill: string }[] = [];

  for (let branch = 0; branch < PALETTE.branch.length; branch += 1) {
    for (const isLeaf of [false, true]) {
      for (let depth = 1; depth <= 9; depth += 1) {
        out.push({
          what: `size branch ${branch} ${isLeaf ? 'leaf' : 'base'} d${depth}`,
          fill: cellFill(cell({ branch, depth }), 'size', PALETTE, isLeaf),
        });
      }
    }
    // The fold tint at this branch, and the tint over a fold (a fold inside a
    // fold cannot happen, but the composite must still be a colour).
    const base = PALETTE.branch[branch]?.base ?? '';
    out.push({ what: `fold over branch ${branch}`, fill: foldFill(base, PALETTE) });
    out.push({
      what: `fold over branch ${branch} leaf`,
      fill: foldFill(PALETTE.branch[branch]?.leaf ?? '', PALETTE),
    });
  }

  // ⚠️ THE FLOOR CASE IS THE BRANCHLESS FOLD, AND `foldFill(surface)` IS NOT A
  // CASE AT ALL ANY MORE. It used to be swept as "a fold with no parent hue",
  // and under the old direction it was a real colour (a grey over the canvas).
  // Under the new one the ground is what gets mixed toward the canvas, so
  // handing this function the canvas is the identity — a degenerate input
  // `foldGround` cannot produce, because it answers `null` there and `cellFill`
  // paints the flat token. That flat token is the floor case, and it is swept.
  out.push({
    what: 'fold neutral (branchless, flat)',
    fill: cellFill(cell({ kind: 'smaller', branch: -1 }), 'size', PALETTE, false, null),
  });

  for (const name of KIND_CLASSES) {
    for (let share = 0; share <= 100; share += 1) {
      for (const isLeaf of [false, true]) {
        out.push({
          what: `kind ${name} ${share}% ${isLeaf ? 'leaf' : 'base'}`,
          fill: cellFill(cell({ kindClass: name, kindShare: share }), 'kind', PALETTE, isLeaf),
        });
      }
    }
  }

  return out;
}

/**
 * Every ROLE colour `tokens.css` declares, discovered rather than listed.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ RULING 32: THE FIREWALL TEST HAD A HOLE AND IT WAS THE SHAPE OF THE  │
 * │  LIST ITSELF. `forbidden()` compared against `--accent` and `--selection`  │
 * │  by name, and `renderer-styles.test.ts` carried its own separate clause    │
 * │  for `--destructive` — so a ΔE 0.00                                        │
 * │  collision arriving through a NEW role name shipped green. That is not     │
 * │  hypothetical: the style reference proposed `--positive` and `--caution`,  │
 * │  and both ARE map fills byte for byte (`--positive` is the lime Kind fill, │
 * │  `--caution` is `--tm-kind-cache`). Both were declined for other reasons,  │
 * │  and if they had been adopted this suite would have said nothing.          │
 * │                                                                          │
 * │  So the set is READ OUT OF THE FILE. A role token minted tomorrow is in it │
 * │  the moment it is declared, which is the only version of this test that    │
 * │  catches the next one instead of the last one. `--error` was already       │
 * │  missing and nobody had noticed.                                          │
 * │                                                                          │
 * │  ⚠️ THE EXCLUDED PREFIXES ARE AN EXEMPTION AND HERE IS WHAT COVERS THEM.   │
 * │  `--tm-*` is the map's own family — the fills ARE those, so comparing them │
 * │  to themselves is what a firewall is not. `--surface*`, `--text*`,         │
 * │  `--line*`, `--scrim*`, `--shadow*` are grounds and ink: a tile that       │
 * │  landed on a surface colour is a fill gate question, and the fill gate     │
 * │  below asserts exactly that, per fill, against the canvas. What is left is │
 * │  the set that MEANS something — interactive, selected, focused, good,      │
 * │  warning, wrong, dangerous — which is the set ruling 8 is about.           │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
function roleColourTokens(): { readonly name: string; readonly value: string }[] {
  // The BASE `:root` block, which is the one the fallbacks stand in for — the
  // same choice `tokenValue` makes and for the same reason.
  const start = TOKENS_CSS.indexOf(':root');
  const block = TOKENS_CSS.slice(start, TOKENS_CSS.indexOf('}', start));
  const excluded = ['--tm-', '--surface', '--text', '--line', '--scrim', '--shadow'];
  const out: { name: string; value: string }[] = [];
  const seen = new Set<string>();
  const declaration = /^\s*(--[\w-]+)\s*:\s*([^;]+);/gm;
  for (let m = declaration.exec(block); m !== null; m = declaration.exec(block)) {
    const name = m[1] ?? '';
    const value = (m[2] ?? '').trim();
    if (seen.has(name)) continue;
    seen.add(name);
    // Opaque hexes only. A translucent role token is not a colour a tile can
    // BE — it composites over whatever is under it — and the fills this sweeps
    // are all opaque by construction (`cellFill` returns `compositeOver`'s
    // output, never an `rgb(… / a)` string).
    if (!/^#[0-9a-f]{3,8}$/i.test(value)) continue;
    if (excluded.some((prefix) => name.startsWith(prefix))) continue;
    out.push({ name, value });
  }
  return out;
}

describe('the colour firewall, over the whole computed scheme', () => {
  /**
   * ⚠️ RULING 8, ASSERTED RATHER THAN REASONED. "No tile fill is ever the accent
   * or the selection colour." The scheme's arithmetic has changed twice now, and
   * arithmetic is exactly the kind of argument worth checking rather than
   * believing — the composites are floats over nudged tokens, so nothing here
   * can land back on either by accident, and this is what proves it did not.
   *
   * ⚠️ IT ASKS THE WHOLE ROLE FAMILY NOW, NOT TWO NAMES. See
   * `roleColourTokens` for why a hand-written list was the hole rather than the
   * fence.
   */
  const ROLES = roleColourTokens();

  function forbidden(fill: string): string | null {
    const hex = fill.trim().toUpperCase();
    for (const role of ROLES) {
      if (role.value.trim().toUpperCase() === hex) return role.name;
    }
    return null;
  }

  it('finds the role colours it is protecting, which is not a list in this file', () => {
    // The vacuity guard, and it is the whole test: a discovery that matched
    // nothing would make every row below pass on any palette at all.
    const names = ROLES.map((r) => r.name);
    expect(names).toContain('--accent');
    expect(names).toContain('--selection');
    expect(names).toContain('--destructive');
    // ⚠️ AND THE THREE THE OLD TEST NAMED ARE A MINORITY OF WHAT IS THERE.
    // `--error`, `--ok`, `--warn`, `--focus` and the accent's three states were
    // all outside the fence.
    expect(names).toContain('--error');
    expect(names).toContain('--ok');
    expect(names).toContain('--warn');
    expect(names).toContain('--focus');
    expect(ROLES.length).toBeGreaterThanOrEqual(8);
    // The map's own family must NOT be in the set, or the sweep would be
    // comparing the fills against themselves and could never pass.
    expect(names.filter((n) => n.startsWith('--tm-'))).toHaveLength(0);
    // And the literals this file keeps for the two named crossings still agree
    // with the file, which is what makes them safe to keep.
    expect(forbidden(ACCENT_LITERAL)).toBe('--accent');
    expect(forbidden(SELECTION_LITERAL)).toBe('--selection');
  });

  it('never lets a fallback branch fill BE any role colour', () => {
    for (const fill of PALETTE.branch) {
      expect(forbidden(fill.base)).toBeNull();
      expect(forbidden(fill.leaf)).toBeNull();
    }
  });

  it('never lets a KIND fallback colour BE one', () => {
    // Two of the six ARE the ruled nudges — `media` is the nudged violet and
    // `code` the nudged teal — so they carry the argument that moved here when
    // the ramp's d4 steps were deleted. And `document` is `#A8D16A`, which is
    // the reference's proposed `--positive` byte for byte: the day that token is
    // minted, this row is what goes red.
    for (const name of KIND_CLASSES) expect(forbidden(PALETTE.kind[name] ?? '')).toBeNull();
    expect(forbidden(PALETTE.kindBase)).toBeNull();
  });

  it('never lets ANY computed fill land on one', () => {
    for (const { what, fill } of everyFill()) {
      expect(forbidden(fill), `${what} is ${fill}`).toBeNull();
    }
  });
});

describe('the fill gate: nothing on the map is darker than the canvas', () => {
  /**
   * ┌─────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE DESIGN REVIEW'S PROCESS NOTE, TURNED INTO A PERMANENT TEST. The  │
   * │  fold shipped for a whole branch as a rectangle DARKER than the canvas   │
   * │  it sat on — `#2A2C33` on `#0E0F13`, 1.37:1 — so the one object on the   │
   * │  map that means "there is more here" read as a hole in it. Nobody caught  │
   * │  it because no test asked the question: every colour assertion was about │
   * │  what a fill EQUALS, and none was about where it sits against the ground.│
   * │                                                                          │
   * │  A tile is a thing. A thing is lighter than the space it is on. That is  │
   * │  the whole rule, it holds for every fill the scheme can compute, and the │
   * │  one exemption is `kind === 'hidden'` — which is not a tile but the      │
   * │  ABSENCE of one, and is drawn darker on purpose.                        │
   * └─────────────────────────────────────────────────────────────────────────┘
   */
  const CANVAS = relativeLuminance(PALETTE.surface) ?? 0;

  it('resolves the canvas it is measuring against', () => {
    // A gate whose ground failed to parse would pass vacuously at luminance 0.
    expect(PALETTE.surface).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(CANVAS).toBeGreaterThan(0);
  });

  it('holds for every fill the scheme can compute', () => {
    for (const { what, fill } of everyFill()) {
      const lum = relativeLuminance(fill);
      expect(lum, `${what} is ${fill}, which does not parse`).not.toBeNull();
      expect(lum ?? 0, `${what} is ${fill}`).toBeGreaterThan(CANVAS);
    }
  });

  it('exempts hidden space, and ONLY hidden space', () => {
    // ⚠️ THE EXEMPTION IS A PERMISSION, NOT A REQUIREMENT, and the measurement
    // is worth recording because it is not the obvious one: the hatch ground
    // `--tm-hatch-b` is very slightly LIGHTER than the canvas
    // `[verified: run 2026-08-17 — WCAG relative luminance, 0.00755 vs 0.00482]`,
    // so the residual clears the gate anyway. What it must not do is clear it by
    // much: hidden space is the absence of a tile, and it is the darkest thing
    // the map can draw.
    const hatch = relativeLuminance(cellFill(cell({ kind: 'hidden' }), 'size', PALETTE)) ?? 1;
    for (const { what, fill } of everyFill()) {
      expect(relativeLuminance(fill) ?? 0, `${what} is ${fill}`).toBeGreaterThan(hatch);
    }
  });

  it('lifts the FOLD clear of the canvas, which is the finding that started this', () => {
    // The fold used to be `#2A2C33` on a `#0E0F13` canvas — 1.37:1, a hole where
    // "there is more here" should have been. Every tint the treatment can
    // produce is above the ground, including the floor case of a fold with no
    // parent hue at all.
    for (const branch of PALETTE.branch) {
      for (const ground of [branch.base, branch.leaf]) {
        expect(relativeLuminance(foldFill(ground, PALETTE)) ?? 0).toBeGreaterThan(CANVAS);
      }
    }
    expect(
      relativeLuminance(cellFill(cell({ kind: 'smaller', branch: -1 }), 'size', PALETTE)) ?? 0,
    ).toBeGreaterThan(CANVAS);
  });

  it('records WHICH fold comes closest, because the inversion spent the margin', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE GATE HOLDS BY A MARGIN THAT SHRANK, AND A GATE NOBODY HAS    │
    // │  MEASURED THE SLACK IN IS A GATE NOBODY KNOWS IS ABOUT TO FAIL.      │
    // │                                                                     │
    // │  The old direction put every fold at 55% of a LIGHT grey; the new    │
    // │  one puts it at 55% of its parent, so the darkest fold sits under the │
    // │  darkest parent. That used to be the violet container (`#382d6c`,    │
    // │  7.88x). After the 2026-08-18 ruling the darkest fill in the family  │
    // │  is the LIME container, and the worst case in this sweep is          │
    // │  `fold over branch 4` -> `#2F3619`, Y 0.03313, which is 3.13x the    │
    // │  canvas's 0.01058 `[verified: run 2026-08-23]`. (It read `#283117`,  │
    // │  Y 0.02709, 5.62x against the cool canvas's 0.00482.)                │
    // │                                                                     │
    // │  ⚠️ THE MARGIN SHRANK AGAIN AND THAT IS ARITHMETIC, NOT EROSION —    │
    // │  BUT THE ARITHMETIC IS NOT THE SAME ARITHMETIC TWICE. In 2026-08-18  │
    // │  the numerator fell: a fold is its parent mixed toward the canvas,   │
    // │  so darkening every parent darkens every fold by construction. In    │
    // │  2026-08-23 the DENOMINATOR rose: the warm canvas is 2.19x the       │
    // │  luminance of the cool one, and the fold barely moved. Only the      │
    // │  second kind can reach 1.0x, so a future lift of `--surface-chart`   │
    // │  is the movement this gate is actually watching for. The RULE is     │
    // │  what this gate asserts and it holds at 3.13x; the ruling's proposed │
    // │  L* floor for folds was refused because at these values it fires     │
    // │  zero times.                                                        │
    // │                                                                     │
    // │  ⚠️⚠️ LABEL THE UNIT. 7.88x IS A RAW RELATIVE-LUMINANCE RATIO, AND   │
    // │  THE WCAG CONTRAST RATIO ON THE SAME PAIR IS 1.61:1                  │
    // │  `[verified: run 2026-08-17]`. This repo has already confused the    │
    // │  two once, in one paragraph of AGENTS.md. Everything asserted below  │
    // │  is the raw ratio, because the question is "is this tile visible     │
    // │  against the ground", not "can text be read on it".                  │
    // └─────────────────────────────────────────────────────────────────────┘
    const darkest = (
      predicate: (what: string) => boolean,
    ): { what: string; fill: string; y: number } => {
      let best = { what: '', fill: '', y: Number.POSITIVE_INFINITY };
      for (const { what, fill } of everyFill()) {
        if (!predicate(what)) continue;
        const y = relativeLuminance(fill) ?? 0;
        if (y < best.y) best = { what, fill, y };
      }
      return best;
    };

    // The darkest FOLD is the one over the lime container, the darkest fill in
    // the family. `#2F3619`, Y 0.03313 (was `#283117`, Y 0.02709, before the
    // suite-style pass mirrored the canvas warm).
    const fold = darkest((what) => what.startsWith('fold'));
    expect(fold.what).toBe('fold over branch 4');
    expect(fold.fill).toBe('#2f3619');
    expect(fold.y / CANVAS, `${fold.what} is ${fold.fill}`).toBeGreaterThan(3);

    // ⚠️ AND THE FOLD HAS NOW TAKEN THAT TITLE, WHICH IT PREVIOUSLY HAD NOT.
    // The sentence here used to read "the darkest thing on the whole map is not
    // a fold at all: it is the Kind mode's unclassified tile at the 25% alpha
    // floor, `#2f323c`, at 6.66x the canvas — the inversion did NOT take that
    // title." Ruling 15 moved both halves of that tile in one commit: the floor
    // 0.25 -> 0.55 and `--tm-kind-other` `#4A4E59` -> `#565A66`. So the binding
    // constraint is the violet fold, both clauses now name the same tile, and
    // the unclassified tile has gone 6.66x -> 12.01x the canvas.
    //
    // ⚠️⚠️ THE TWO HALVES ARE NOT SYMMETRIC, AND THE BRIEF THAT COMMISSIONED
    // THIS SAID THEY WERE. Measured, all four ways `[verified: run 2026-08-18]`:
    //
    //   floor 0.25, grey #4A4E59   darkest #2f323c   the Kind tile   (shipped)
    //   floor 0.25, grey #565A66   darkest #32353f   the Kind tile
    //   floor 0.55, grey #4A4E59   darkest #382d6c   THE FOLD
    //   floor 0.55, grey #565A66   darkest #382d6c   THE FOLD        (now)
    //
    // Either half alone did fire the OLD pin, which is what the brief's
    // "either half fires it alone" was about. But only the FLOOR takes the title
    // off the unclassified tile: at 0.55 with the old grey it lifts to `#3a3d47`
    // (Y 0.04687), already above the fold's 0.03800, while the new grey at 0.25
    // lands at `#32353f` (Y 0.03583) and stays the darkest thing on the map. The
    // grey is why the tile is legible; the floor is why it is not the floor.
    //
    // ⚠️ AND THE FOLD KEEPS THE TITLE UNDER THE NEW PALETTE, WHICH IS NOT
    // AUTOMATIC. The Kind classes darkened too, so the unclassified tile was a
    // live candidate again; measured, the lime fold is darker than every Kind
    // composite in this sweep. Darkest overall `#2F3619` at 3.13x the canvas as
    // a RAW luminance ratio (`#283117` at 5.62x before the suite-style pass).
    // Both clauses are ONE-WAY RATCHETS stated under the measurement, not at it.
    //
    // ⚠️ THE WARM MIRROR DID NOT CHANGE WHICH ROW WINS, AND THAT IS THE PROPERTY
    // THESE PINS PROTECT. Every ratio fell when the canvas rose, but the row
    // NAMES are identical on both palettes — `fold over branch 4` here, `fold
    // inside Kind other @ share 1` in the sibling gate. A revaluation that
    // re-pointed the worst case at a different object would fail on the name
    // before it failed on the number, which is why the name is asserted first.
    //
    // ⚠️ THIS SWEEP STILL DOES NOT SEE FOLDS INSIDE KIND TILES — the exemption
    // is named in `everyFill`, and the sibling gate that DOES sweep them finds
    // `#302b24` at 2.35x. That is the map's true worst case; this is this
    // sweep's. Naming both is the point of having two.
    const overall = darkest(() => true);
    expect(overall.fill).toBe('#2f3619');
    expect(overall.what).toBe(fold.what);
    expect(overall.y / CANVAS, `${overall.what} is ${overall.fill}`).toBeGreaterThan(3);
  });
});

// --- the label ink, measured as PAINTED ---------------------------------------

/**
 * Every surface a tile label is ever drawn on, through the product's own fills.
 *
 * ⚠️ NOT `everyFill()`. That sweep exists to prove no fill lands on a role colour
 * and none is darker than the canvas, so it deliberately repeats the same fill at
 * nine depths and two leaf states — which would weight this audit toward whatever
 * it happens to repeat. This is the DISTINCT set the reference's assertion 6 is
 * about: the ten branch fills, six Kind classes at every whole share over the
 * alpha floor, the ten fold tints, and the branchless fold. 627 rows.
 */
function everyLabelSurface(): { readonly what: string; readonly fill: string }[] {
  const out: { what: string; fill: string }[] = [];
  for (let b = 0; b < PALETTE.branch.length; b += 1) {
    out.push({ what: `branch ${b} container`, fill: cellFill(cell({ branch: b }), 'size', PALETTE, false) });
    out.push({ what: `branch ${b} leaf`, fill: cellFill(cell({ branch: b }), 'size', PALETTE, true) });
  }
  for (const name of KIND_CLASSES) {
    for (let share = 0; share <= 100; share += 1) {
      out.push({
        what: `kind ${name} ${share}%`,
        fill: cellFill(cell({ kindClass: name, kindShare: share }), 'kind', PALETTE),
      });
    }
  }
  for (let b = 0; b < PALETTE.branch.length; b += 1) {
    out.push({ what: `fold over branch ${b}`, fill: foldFill(PALETTE.branch[b]?.base ?? '', PALETTE) });
    out.push({ what: `fold over branch ${b} leaf`, fill: foldFill(PALETTE.branch[b]?.leaf ?? '', PALETTE) });
  }
  out.push({
    what: 'fold branchless',
    fill: cellFill(cell({ kind: 'smaller', branch: -1 }), 'size', PALETTE, false, null),
  });
  return out;
}

describe('the label ink, measured as PAINTED rather than as declared', () => {
  /* ┌─────────────────────────────────────────────────────────────────────────┐
     │  ⚠️⚠️ THE LARGEST GAP BETWEEN A PROMISE AND ITS PIXELS THIS REPO HAS     │
     │  FOUND, AND IT SURVIVED FOUR PASSES BECAUSE EVERY TEST ASKED THE SOURCE  │
     │  RATHER THAN THE CANVAS.                                                │
     │                                                                        │
     │  `paintLabel` sets `globalAlpha = dim × line alpha` while `fillStyle`   │
     │  is ALREADY translucent, so the two alphas MULTIPLY. A size line on a   │
     │  light tile painted at `0.6 × 0.62 = 0.372`, not at 0.62 — and failed   │
     │  the 3:1 floor on every fill in the palette, worst 1.95:1. The constant │
     │  said 0.62 and the pixels said 0.372, and a test that asserted          │
     │  `LABEL_SECONDARY_ALPHA` would have agreed with the constant forever.   │
     │  That is Gotcha 17's first shape: a test that models the product        │
     │  instead of measuring it.                                              │
     │                                                                        │
     │  SO THIS DRIVES `paintLabel` AND READS WHAT THE SINK WAS HOLDING at     │
     │  each `fillText` — the ink STRING it chose and the `globalAlpha` it     │
     │  chose — and composites those two over the tile. Nothing here restates  │
     │  an alpha; if the multiplication ever stops happening, or an ink stops  │
     │  being translucent, the numbers below move on their own.                │
     │                                                                        │
     │  ⚠️ ONE EXPRESSION IS RESTATED AND IT IS NAMED RATHER THAN HIDDEN: the  │
     │  ink CHOICE, `contrastText(fill) === 'dark' ? inkDark : inkLight`,      │
     │  lives inside `rebuildFills` where a test with no DOM cannot reach it.  │
     │  The source-text row at the bottom of this block is what covers that    │
     │  exclusion — an exemption in a test is a claim that the excluded region │
     │  is covered by something else, and that row is the something else.       │
     └─────────────────────────────────────────────────────────────────────────┘ */

  const FONTS = labelFonts('ui', 'mono', PALETTE.labelSize, PALETTE.labelWeight);

  /** `rebuildFills`'s one line, restated — see the box above, and the pin below. */
  const inkFor = (fill: string): string =>
    contrastText(fill) === 'dark' ? PALETTE.inkDark : PALETTE.inkLight;

  /** `rgb(r g b / a)` or a hex, as a colour and its own alpha. */
  function inkParts(ink: string): { colour: string; alpha: number } {
    const rgb = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\s*\)$/.exec(ink.trim());
    if (rgb === null) return { colour: ink, alpha: 1 };
    const hex = (n: string): string => Number.parseInt(n, 10).toString(16).padStart(2, '0');
    return {
      colour: `#${hex(rgb[1] ?? '0')}${hex(rgb[2] ?? '0')}${hex(rgb[3] ?? '0')}`,
      alpha: Number.parseFloat(rgb[4] ?? '1'),
    };
  }

  /**
   * The three ranks as `paintLabel` actually draws them on this fill.
   *
   * Driven through a real `LabelBox` in the mode that carries all three, so the
   * ranks are whatever the function chose rather than whatever this test thinks
   * it chose.
   */
  function paintedRanks(fill: string): { quiet: string; name: string; size: string } {
    const ink = inkFor(fill);
    const drawn: { alpha: number; fill: string }[] = [];
    const sink: LabelSink = {
      fillStyle: '',
      font: '',
      globalAlpha: 1,
      fillText(): void {
        drawn.push({ alpha: sink.globalAlpha, fill: String(sink.fillStyle) });
      },
      save(): void {},
      restore(): void {},
      translate(): void {},
      rotate(): void {},
    };
    const box = labelBox(
      0,
      0,
      300,
      400,
      'prefix-name-size',
      engineHeaderHeight('prefix-name-size'),
      enginePadForDepth(1),
      false,
    );
    if (box === null) throw new Error('no box');
    paintLabel(sink, { font: '' }, box, ink, FONTS, 'Users ›', 'alex', '256 GB', '');
    const at = (i: number): string => {
      const line = drawn[i];
      if (line === undefined) throw new Error(`no line ${i}`);
      const parts = inkParts(line.fill);
      // THE MULTIPLICATION, which is the canvas's own semantics and the whole
      // point of this file: the ink's alpha times the alpha the line was set to.
      return compositeOver(parts.colour, parts.alpha * line.alpha, fill);
    };
    return { quiet: at(0), name: at(1), size: at(2) };
  }

  const SURFACES = everyLabelSurface();

  it('audits the set the reference’s assertion is about, and it is not vacuous', () => {
    // A sweep that measured nothing would pass every floor below it.
    expect(SURFACES).toHaveLength(627);
    for (const { what, fill } of SURFACES) {
      expect(fill, `${what} does not parse`).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
    // And the parse the multiplication depends on: the light ink is a string
    // with an alpha in it, and reading that alpha as 1 would silently turn this
    // whole block back into the model it exists to replace.
    expect(inkParts(PALETTE.inkLight)).toEqual({ colour: '#ffffff', alpha: LABEL_INK_LIGHT_ALPHA });
    expect(inkParts(PALETTE.inkDark)).toEqual({ colour: LABEL_INK_DARK, alpha: 1 });
  });

  it('clears 3:1 on every line of every surface, which it did not before', () => {
    // ⚠️ THE FLOORS ARE ONE-WAY RATCHETS UNDER THE MEASUREMENT, NOT AT IT.
    // Measured over all 627 `[verified: run 2026-08-23]`:
    //
    //   worst NAME   4.70:1   kind archive 83%, `#b86078`
    //   worst SIZE   3.74:1   the same fill
    //   worst QUIET  3.17:1   the same fill
    //
    // All three worst cases are the SAME surface and it is the crossover fill —
    // the tile where the two inks are equally bad, which is the palette's floor
    // by construction rather than by luck.
    //
    // ⚠️ THE THREE NUMBERS THIS COMMENT CARRIED — 4.21 / 3.37 / 3.08, "was
    // 3.12 / 2.10 / 1.95" — WERE ALREADY STALE BEFORE THE SUITE-STYLE PASS.
    // They are the style-reference pass's figures against the palette the
    // 2026-08-18 ruling then withdrew; the ruling moved every fill into the dark
    // half of its hue, which raised all three, and only the sibling assertion
    // four rows down (`worst 4.70:1, on the rose leaf`) was updated. The
    // assertions never noticed because they are floors — `>4.2` is satisfied by
    // 4.70 just as well as by 4.21 — so a comment and a test can disagree by half
    // a point indefinitely. THAT IS THE COST OF A RATCHET AND IT IS WORTH PAYING:
    // the floor is the promise, the narration is the record, and only the
    // narration needs re-taking when the palette moves.
    //
    // ⚠️ THE SUITE-STYLE PASS ITSELF CHANGED NONE OF THEM, WHICH WAS CHECKED
    // RATHER THAN ASSUMED. The ink is white and the fills do not move — decision
    // D4 froze the ten branch and six Kind hues — so every surface in this sweep
    // is the colour it was. The one row that DID move is the branchless fold
    // (`#71737B` -> `#78726B`), and it is the loudest-ratio row asserted below at
    // 0.8018, unchanged to four places.
    let worstName = Number.POSITIVE_INFINITY;
    let worstSize = Number.POSITIVE_INFINITY;
    let worstQuiet = Number.POSITIVE_INFINITY;
    let where = '';
    for (const { what, fill } of SURFACES) {
      const ranks = paintedRanks(fill);
      const n = wcag(ranks.name, fill);
      const s = wcag(ranks.size, fill);
      const q = wcag(ranks.quiet, fill);
      if (n < worstName) {
        worstName = n;
        where = `${what} ${fill}`;
      }
      worstSize = Math.min(worstSize, s);
      worstQuiet = Math.min(worstQuiet, q);
      expect(s, `size line on ${what} ${fill}`).toBeGreaterThanOrEqual(3);
      expect(q, `quiet line on ${what} ${fill}`).toBeGreaterThanOrEqual(3);
    }
    expect(worstName, where).toBeGreaterThan(4.2);
    expect(worstSize).toBeGreaterThan(3.3);
    // ⚠️ +0.08 OVER THE FLOOR, AND THE THINNESS IS RECORDED RATHER THAN HIDDEN.
    // `LABEL_QUIET_ALPHA` at 0.78 would buy +0.15 and narrow the gap to the
    // secondary rank to 0.04, at which the two stop being two ranks.
    expect(worstQuiet).toBeGreaterThan(3.0);
    expect(worstQuiet).toBeLessThan(3.2);
  });

  it('keeps the NAME the loudest line on every surface', () => {
    // The reference's own one-loud-thing rule, and the reason the ceiling had to
    // move rather than the size alpha: fixing the floor with alpha alone needs
    // α ≈ 0.96, at which the number is 97% as loud as the name. Worst measured
    // ratio **0.8018**, on `fold branchless #78726B`
    // `[verified: run 2026-08-23]`.
    //
    // ⚠️ THE FIGURE AND THE SURFACE RECORDED HERE — 0.8212 on `kind cache 6%` —
    // WERE BOTH ALREADY WRONG BEFORE THE SUITE-STYLE PASS, from the same
    // withdrawn palette as the three floors in the block above. Note that the
    // SURFACE moved as well as the number: a stale ratio is a wrong digit, but a
    // stale surface name sends the next reader to tune a tile that is not the
    // binding one. The row that binds today is the branchless fold — which is
    // also the ONE value in this sweep the suite-style pass moved — so this
    // figure is re-taken after any change to `--tm-smaller`, not assumed to have
    // survived it.
    let loudest = 0;
    let where = '';
    for (const { what, fill } of SURFACES) {
      const ranks = paintedRanks(fill);
      const ratio = wcag(ranks.size, fill) / wcag(ranks.name, fill);
      const quiet = wcag(ranks.quiet, fill) / wcag(ranks.name, fill);
      expect(ratio, `size vs name on ${what}`).toBeLessThan(1);
      expect(quiet, `quiet vs size on ${what}`).toBeLessThan(ratio + 1e-9);
      if (ratio > loudest) {
        loudest = ratio;
        where = `${what} ${fill}`;
      }
    }
    expect(loudest, where).toBeLessThan(0.85);
  });

  it('closes the AA-body known-open, and holds it closed as a ratchet', () => {
    /* ┌───────────────────────────────────────────────────────────────────────┐
       │  ⚠️⚠️ THIS ASSERTION INVERTED, AND THE INVERSION IS THE POINT. Ruling  │
       │  24 recorded a KNOWN-OPEN here: 15px/600 is not WCAG large text, so    │
       │  4.5:1 genuinely applies to the name line, and 63 of 627 surfaces were │
       │  under it — worst 4.21, a shortfall of 0.29. The reason it could not   │
       │  be closed was that the style reference ratified the five container    │
       │  fills byte for byte AND asked for 4.5 against them, which cannot both │
       │  hold. So the row was written as a one-way ratchet on the 564 that did │
       │  clear, with `toBeLessThan(SURFACES.length)` recording that some did   │
       │  not.                                                                  │
       │                                                                        │
       │  THE 2026-08-18 RULING WITHDREW THAT PALETTE, WHICH DISSOLVES THE      │
       │  CONTRADICTION RATHER THAN TRADING IT OFF. Every fill moved into the   │
       │  dark half of its hue, so ALL 627 surfaces now clear 4.5:1 against the │
       │  name line — worst 4.70:1, on the rose leaf. The known-open is closed  │
       │  by the palette, not by lowering the bar.                              │
       │                                                                        │
       │  ⚠️ AND THE RATCHET NOW POINTS THE OTHER WAY. `toBeLessThan(length)`   │
       │  was pinning the DEFECT — gotcha 17's "the tripwire asserts the        │
       │  defect" — and would have gone red the day the map got better, which   │
       │  is exactly what it just did.                                          │
       └───────────────────────────────────────────────────────────────────────┘ */
    const under = SURFACES.filter(({ fill }) => wcag(paintedRanks(fill).name, fill) < 4.5);
    expect(under.map((s) => s.what)).toEqual([]);
    // The measured floor, so an erosion shows as a number rather than as a pass.
    const worst = Math.min(...SURFACES.map(({ fill }) => wcag(paintedRanks(fill).name, fill)));
    expect(worst).toBeGreaterThanOrEqual(4.5);
    expect(worst).toBeCloseTo(4.7, 1);
  });

  it('pins the one expression this block restates, in the file that owns it', () => {
    // ⚠️ THE NAMED COVER FOR THE EXCLUSION ABOVE. `rebuildFills` lives inside a
    // factory that appends canvases to `document`, so no test in this suite can
    // call it; what a suite with no DOM can do is read the file. If the view
    // ever picks its ink some other way, every number in this block becomes a
    // measurement of something the product does not do.
    // ⚠️ THE PINNED EXPRESSION CHANGED WITH THE 2026-08-18 RULING: the ink is
    // one value, so what has to be pinned is that the view TAKES it rather than
    // which way it branches. The negative half is the important one — a
    // reinstated flip must fail here, because every number in this block is
    // measured on the assumption that the ink is white on every tile.
    expect(strip(TREEMAP_SRC)).toContain('inks[i] = palette.inkLight;');
    expect(strip(TREEMAP_SRC)).not.toContain('palette.inkDark : palette.inkLight');
    expect(strip(TREEMAP_SRC)).not.toContain('contrastText(');
  });
});

describe('the colour-mode cross-fade', () => {
  /* ┌─────────────────────────────────────────────────────────────────────────┐
     │  ⚠️ THE ONE GENUINELY NEW MECHANISM IN THIS PASS, AND ITS TWO RULES ARE  │
     │  STRUCTURAL RATHER THAN NUMERIC.                                        │
     │                                                                        │
     │  (1) GEOMETRY IS UNTOUCHED. Size and Kind are two readings of one map,  │
     │  so the fade owns colours and nothing else — no relayout, no second     │
     │  cell table, no label re-measure.                                       │
     │                                                                        │
     │  (2) LABELS ARE NOT SUPPRESSED, which is where it deliberately differs  │
     │  from the zoom. The zoom hides them because text travelling with its    │
     │  tile is text in motion; nothing about a label changes across a mode    │
     │  switch, so hiding it would make a COLOUR change read as a reflow.      │
     │                                                                        │
     │  Both are asserted on the FILE, because the loop needs a browser and    │
     │  this suite has no DOM. That is an exemption and here is what covers    │
     │  it: the arithmetic the loop runs is `fadeChannel`, which is pure and   │
     │  measured below, and the ink it picks is `inkForLuminance`, which is    │
     │  the settled map's own predicate rather than a copy of it.              │
     └─────────────────────────────────────────────────────────────────────────┘ */

  it('is 180ms, and takes it from the token like every other duration', () => {
    expect(DEFAULT_MODE_MS).toBe(180);
    // ⚠️ NOT THE ZOOM'S 320. A zoom moves rectangles and the reader has to
    // follow a shape; a mode switch moves nothing, so the duration only has to
    // say "same map". The enumeration above pins the fallback to `--dur-mode`.
    expect(DEFAULT_MODE_MS).toBeLessThan(DEFAULT_ZOOM_MS);
    expect(cssNumberOfToken(resolvedTokenValue('--dur-mode') ?? '', 'ms')).toBe(DEFAULT_MODE_MS);
  });

  it('lands exactly on both ends, so no tile is left a rounding error off', () => {
    // ⚠️ THE ENDPOINTS ARE THE ASSERTION THAT MATTERS. A blend that arrived one
    // value off the palette would leave every tile subtly wrong for the rest of
    // the session — invisible, permanent, and impossible to explain later.
    for (const [from, to] of [
      [0, 255],
      [91, 47],
      [255, 0],
      [17, 17],
    ] as const) {
      expect(fadeChannel(from, to, 0)).toBe(from);
      expect(fadeChannel(from, to, 1)).toBe(to);
      // And out of range clamps rather than overshooting: a frame that arrives
      // late must not extrapolate past the colour it was going to.
      expect(fadeChannel(from, to, -0.5)).toBe(from);
      expect(fadeChannel(from, to, 4)).toBe(to);
    }
  });

  it('moves monotonically and only ever between the two ends', () => {
    const from = 0x5b;
    const to = 0xd5;
    let last = -1;
    for (let step = 0; step <= 20; step += 1) {
      const v = fadeChannel(from, to, step / 20);
      expect(v).toBeGreaterThanOrEqual(Math.min(from, to));
      expect(v).toBeLessThanOrEqual(Math.max(from, to));
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    // Whole numbers throughout: the channel is about to be BOTH a hex byte and
    // a luminance table index, and those two have to be the same number or the
    // ink is decided for a colour the tile is not painted.
    for (let step = 0; step <= 20; step += 1) {
      expect(Number.isInteger(fadeChannel(from, to, step / 20))).toBe(true);
    }
  });

  it('reproduces the settled fill exactly at t = 1, on the real palette', () => {
    // The two ends of an actual switch: what a violet container is in Size mode
    // and what the same tile is in Kind mode.
    const sizeFill = cellFill(cell({ branch: 0 }), 'size', PALETTE, false);
    const kindFill = cellFill(cell({ kindClass: 'media', kindShare: 40 }), 'kind', PALETTE);
    const a = parseHex(sizeFill);
    const b = parseHex(kindFill);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    const at = (t: number): string =>
      hexOfRgb(
        fadeChannel(a?.r ?? 0, b?.r ?? 0, t),
        fadeChannel(a?.g ?? 0, b?.g ?? 0, t),
        fadeChannel(a?.b ?? 0, b?.b ?? 0, t),
      );
    expect(at(0)).toBe(sizeFill.toLowerCase());
    expect(at(1)).toBe(kindFill.toLowerCase());
    // And the middle is neither, which is what makes it a fade rather than a cut.
    expect(at(0.5)).not.toBe(at(0));
    expect(at(0.5)).not.toBe(at(1));
  });

  it('decides the ink from the interpolated fill, through the settled predicate', () => {
    // ⚠️ A TILE WHOSE TWO MODES WANT DIFFERENT INKS CROSSES THE THRESHOLD
    // SOMEWHERE INSIDE THE TRANSITION. Deciding at either end would leave the
    // label unreadable for half of it, which is the one thing a cross-fade must
    // not do — the map may not be less legible mid-switch than on either side.
    const dark = '#1d1a16';
    const light = '#d59e53';
    expect(contrastText(dark)).toBe('light');
    expect(contrastText(light)).toBe('dark');
    const a = parseHex(dark);
    const b = parseHex(light);
    const inkAt = (t: number): string =>
      inkForLuminance(
        luminanceOfRgb(
          fadeChannel(a?.r ?? 0, b?.r ?? 0, t),
          fadeChannel(a?.g ?? 0, b?.g ?? 0, t),
          fadeChannel(a?.b ?? 0, b?.b ?? 0, t),
        ),
      );
    expect(inkAt(0)).toBe('light');
    expect(inkAt(1)).toBe('dark');
    // It flips ONCE — a label that changed ink twice inside 180ms would read as
    // a flicker rather than as a transition.
    let flips = 0;
    for (let step = 1; step <= 60; step += 1) {
      if (inkAt(step / 60) !== inkAt((step - 1) / 60)) flips += 1;
    }
    expect(flips).toBe(1);
  });

  it('shares ONE requestAnimationFrame with the zoom, and adds no second loop', () => {
    // ⚠️ TWO LOOPS CAN BOTH BE LIVE, AND BOTH END WITH A FULL `clearRect` AND A
    // FULL REPAINT OF THE SAME CANVAS — so the frame a reader sees is whichever
    // ran second and the other one's work is a whole map painted and thrown
    // away. Read off the file, because the loop needs a browser.
    const src = strip(TREEMAP_SRC);
    expect(count(src, 'requestAnimationFrame(stepFrame)')).toBe(1);
    // The zoom no longer drives its own: it asks the shared dispatcher.
    expect(count(src, 'requestAnimationFrame(stepZoom)')).toBe(0);
    // Three call sites in the whole file: the shared handle's one, and the scan
    // tick's two — which is a THIRD animation and deliberately not on this
    // handle, because it owns the canvas only while `treemap` is null, the one
    // state neither of the other two can be in.
    expect(count(src, 'requestAnimationFrame(')).toBe(3);
    expect(count(src, 'requestAnimationFrame(stepTick)')).toBe(2);
  });

  it('paints the fade THROUGH the labelled path, never the zoom’s silent one', () => {
    // ⚠️ THE ONE ASSERTION THAT WOULD CATCH THE FADE BEING GIVEN THE ZOOM'S
    // TREATMENT BY SOMEBODY TIDYING. `paintZoom` exists to draw shapes without
    // text; `paintBase(true)` is the labelled repaint. A fade that used the
    // first would make a colour change look like the map had relaid itself.
    const src = strip(TREEMAP_SRC);
    const start = src.indexOf('function stepFade(');
    expect(start).toBeGreaterThan(0);
    const body = src.slice(start, src.indexOf('\n  function ', start + 1));
    expect(body).toContain('paintBase(true)');
    expect(body).not.toContain('paintZoom(');
    // ⚠️ IT USED TO RE-DECIDE THE INK PER FRAME, and that is what this line
    // pinned. The mechanism existed because a tile whose two modes wanted
    // different inks crosses the threshold INSIDE the transition, so deciding at
    // either end left a label unreadable for half of it. With one palette that
    // never reaches the threshold, no blend between two of its colours can
    // either — see the luminance ratchet in the `contrastText` block, which is
    // what makes this deletion safe rather than merely tidy.
    expect(body).toContain('inks[i] = palette.inkLight;');
    expect(body).not.toContain('inkForLuminance(');
  });

  it('cuts under reduced motion, asked per switch rather than cached', () => {
    // ⚠️ THE SAME RULE `canZoom` FOLLOWS AND FOR THE SAME REASON: the preference
    // can be turned on mid-session, and a view that read it once would keep
    // animating for the rest of it. The refusal path is the shipped behaviour —
    // the mode applied outright — so a cut costs nothing but the transition.
    const src = strip(TREEMAP_SRC);
    const start = src.indexOf('function startFade(');
    expect(start).toBeGreaterThan(0);
    const body = src.slice(start, src.indexOf('\n  function ', start + 1));
    expect(body).toContain('prefersReducedMotion()');
    // ⚠️ FIVE CALL SITES AND NOT ONE CACHED READ, WHICH IS THE POINT. Three
    // animations ask it and the two that run per frame ask it per frame: the
    // scan tick twice (its own two entry points), the zoom once through
    // `canZoom`, the fade once here. A `const reducedMotion = …` at mount would
    // be one call site and the bug.
    expect(count(src, 'prefersReducedMotion()')).toBe(5);
    expect(count(src, 'reducedMotion: prefersReducedMotion()')).toBe(1);
  });
});

describe('luminanceOfRgb and the table behind it', () => {
  it('is the same function `relativeLuminance` runs, at every whole channel', () => {
    // ⚠️ THE TABLE IS AN OPTIMISATION AND MUST NOT BE AN APPROXIMATION. It exists
    // because the fade re-decides every tile's ink per frame — three `Math.pow`s
    // per tile per frame over a map that can hold four thousand — and a channel
    // is a whole number by construction, so the table IS the function at every
    // input it can be given. This is the row that would notice if it stopped
    // being.
    for (const hex of ['#000000', '#ffffff', '#5b45b5', '#3d9d94', '#b86078', '#1d1a16']) {
      const rgb = parseHex(hex);
      expect(rgb).not.toBeNull();
      expect(luminanceOfRgb(rgb?.r ?? 0, rgb?.g ?? 0, rgb?.b ?? 0)).toBe(relativeLuminance(hex));
    }
    // Every channel, on the grey axis, exactly — 256 inputs is the whole domain.
    for (let c = 0; c < 256; c += 1) {
      const hex = `#${c.toString(16).padStart(2, '0').repeat(3)}`;
      expect(luminanceOfRgb(c, c, c)).toBe(relativeLuminance(hex));
    }
  });

  it('decides the same ink `contrastText` does, which is why there is one predicate', () => {
    for (const { fill } of everyLabelSurface()) {
      const rgb = parseHex(fill);
      expect(inkForLuminance(luminanceOfRgb(rgb?.r ?? 0, rgb?.g ?? 0, rgb?.b ?? 0))).toBe(
        contrastText(fill),
      );
    }
  });

  it('writes the same hex `compositeOver` writes, lowercase and padded', () => {
    expect(hexOfRgb(0, 0, 0)).toBe('#000000');
    expect(hexOfRgb(255, 255, 255)).toBe('#ffffff');
    expect(hexOfRgb(1, 2, 3)).toBe('#010203');
    // The output half of `compositeOver`, so a fade's colours and a composite's
    // are the same spelling of the same thing.
    expect(hexOfRgb(128, 128, 128)).toBe(compositeOver('#ffffff', 0.5, '#000000'));
    // Clamped and rounded, because a fade hands it arithmetic rather than bytes.
    expect(hexOfRgb(-5, 300, 127.6)).toBe('#00ff80');
  });
});

describe('dimAlphaFor', () => {
  it('leaves an ordinary tile alone', () => {
    expect(dimAlphaFor({ kind: 'node' }, false, false, false)).toBe(1);
  });

  it('dims non-matches to 20% and unselected tiles to 45%', () => {
    expect(dimAlphaFor({ kind: 'node' }, true, false, false)).toBe(FILTER_DIM_ALPHA);
    expect(dimAlphaFor({ kind: 'node' }, false, true, false)).toBe(SELECTION_DIM_ALPHA);
    expect(dimAlphaFor({ kind: 'node' }, false, true, true)).toBe(1);
  });

  it('stacks to the STRONGER statement, which is the smaller alpha', () => {
    // ⚠️ THE READING THAT MATTERS. "filter dim < selection dim < synthetic
    // fills" is 0.20 < 0.45 < 1.00. Read as "selection overrides filter" it
    // would mean typing into the filter box makes non-matches BRIGHTER the
    // moment anything is selected.
    expect(dimAlphaFor({ kind: 'node' }, true, true, false)).toBe(FILTER_DIM_ALPHA);
    expect(FILTER_DIM_ALPHA).toBeLessThan(SELECTION_DIM_ALPHA);
    // A selected tile that does not match the filter still dims: it is not what
    // the user is looking at, whatever else it is.
    expect(dimAlphaFor({ kind: 'node' }, true, true, true)).toBe(FILTER_DIM_ALPHA);
  });

  it('never dims hidden space or the fold', () => {
    // Hidden space is the product's central honesty claim and the fold is where
    // the conservation residual lives. "Always recognisable" is what that costs.
    for (const kind of ['hidden', 'smaller']) {
      expect(dimAlphaFor({ kind }, true, true, false)).toBe(1);
    }
  });

  it('takes both alphas from its caller, so a contrast block can raise them', () => {
    // `--tm-dim-filter` and `--tm-dim-select`. The stylesheet re-points both
    // under `prefers-contrast: more`, where a 20% tile is very nearly the
    // canvas — reading the tokens here would make the function impure, and
    // baking them in would ignore that block silently.
    expect(dimAlphaFor({ kind: 'node' }, true, false, false, 0.45, 0.7)).toBe(0.45);
    expect(dimAlphaFor({ kind: 'node' }, false, true, false, 0.45, 0.7)).toBe(0.7);
  });

  it('keeps min-wins stacking whatever the two alphas are', () => {
    // Even inverted — a filter dim WEAKER than the selection dim — the rule is
    // still "the stronger statement", which is still the smaller number.
    expect(dimAlphaFor({ kind: 'node' }, true, true, false, 0.6, 0.3)).toBe(0.3);
    expect(dimAlphaFor({ kind: 'node' }, true, true, false, 0.3, 0.6)).toBe(0.3);
  });

  it('still refuses to dim a synthetic tile at any alpha', () => {
    expect(dimAlphaFor({ kind: 'hidden' }, true, true, false, 0.05, 0.05)).toBe(1);
  });
});

// --- the label's truncation --------------------------------------------------

describe('truncateToWidth', () => {
  /** One unit of width per character, so every expectation is a character count. */
  const perChar = (text: string): number => text.length;

  it('leaves a name that fits exactly alone', () => {
    expect(truncateToWidth(perChar, 'Photos', 6)).toBe('Photos');
  });

  it('leaves a name that fits with room to spare alone', () => {
    expect(truncateToWidth(perChar, 'Photos', 40)).toBe('Photos');
  });

  it('cuts to the longest prefix that still leaves room for the ellipsis', () => {
    // Ten units of room, one of them spent on the ellipsis: nine characters.
    expect(truncateToWidth(perChar, 'Application Support', 10)).toBe('Applicati…');
    expect(truncateToWidth(perChar, 'Application Support', 10)).toHaveLength(10);
  });

  it('says nothing at all when not even the ellipsis fits', () => {
    // A lone ellipsis is a mark the reader cannot act on; the tile is silent
    // instead, which is what `labelMode` already does one size up.
    expect(truncateToWidth(perChar, 'Photos', 0.5)).toBe('');
    expect(truncateToWidth(perChar, 'Photos', 0)).toBe('');
    expect(truncateToWidth(perChar, 'Photos', -3)).toBe('');
  });

  it('prints the bare ellipsis when that is exactly what fits', () => {
    expect(truncateToWidth(perChar, 'Photos', 1)).toBe('…');
  });

  it('answers an empty string with an empty string', () => {
    expect(truncateToWidth(perChar, '', 100)).toBe('');
  });

  it('lands on the boundary the binary search must not overshoot', () => {
    // The off-by-one the search is easiest to get wrong: `n` fits, `n + 1` does
    // not, at every width across a range rather than at one sampled point.
    const text = 'abcdefghijklmnopqrst';
    for (let width = 1; width <= text.length; width += 1) {
      const out = truncateToWidth(perChar, text, width);
      expect(perChar(out)).toBeLessThanOrEqual(width);
      if (out !== text) {
        // One more character would have overflowed, which is what "longest
        // prefix" means.
        expect(perChar(out) + 1).toBeGreaterThan(width);
      }
    }
  });

  it('measures with the real string it will draw, ellipsis included', () => {
    // A measurer that charges for the ellipsis: a search that measured only the
    // prefix would hand back something a pixel too wide on every truncation.
    const wide = (text: string): number => text.length + (text.endsWith('…') ? 4 : 0);
    const out = truncateToWidth(wide, 'abcdefghij', 9);
    expect(wide(out)).toBeLessThanOrEqual(9);
    expect(out).toBe('abcd…');
  });

  it('never cuts a surrogate pair in half', () => {
    // A file name can be mostly astral characters, and half a pair renders as a
    // replacement glyph — a name that is wrong rather than short.
    const pairs = '\u{1F600}\u{1F600}\u{1F600}\u{1F600}';
    for (let width = 1; width <= pairs.length + 1; width += 1) {
      const out = truncateToWidth(perChar, pairs, width);
      const body = out.endsWith('…') ? out.slice(0, -1) : out;
      expect(body.length % 2).toBe(0);
    }
  });
});

describe('matchesFilter', () => {
  it('matches everything when there is no filter', () => {
    expect(matchesFilter('anything', '')).toBe(true);
  });

  it('is a case-insensitive substring and nothing more', () => {
    expect(matchesFilter('Xcode.app', 'xcode')).toBe(true);
    expect(matchesFilter('xcode.app', 'CODE')).toBe(true);
    expect(matchesFilter('Xcode.app', 'x*.app')).toBe(false);
    expect(matchesFilter('Photos', 'video')).toBe(false);
  });
});

describe('displayName — what ⌘F matches, which is the WHOLE chain', () => {
  it('gives the fold the app’s one fold voice, count and noun', () => {
    // ⚠️ `lib/scan-copy.ts`'s `foldTitle`, IMPORTED RATHER THAN RESPELLED. The
    // rail, the spoken sentence and this tile all say what a fold is; three
    // spellings is how a reader concludes they are three different things.
    expect(displayName({ kind: 'smaller', name: 'smaller objects', foldedCount: 412 })).toBe(
      foldTitle(412),
    );
    expect(displayName({ kind: 'smaller', name: 'smaller objects', foldedCount: 412 })).toBe(
      '412 smaller items',
    );
  });

  it('groups the count in threes and keeps the singular', () => {
    // The count sits directly above a size line `formatBytes` grouped, and two
    // separators chosen independently is how one tile prints `1,204` above
    // `8.7 GB` in one build and `1204` in the next.
    expect(displayName({ kind: 'smaller', name: 'x', foldedCount: 1204 })).toBe('1,204 smaller items');
    expect(formatCount(1204)).toBe('1,204');
    // A fold of one is common near the bottom of a real map, not exotic.
    expect(displayName({ kind: 'smaller', name: 'x', foldedCount: 1 })).toBe('1 smaller item');
  });

  it('calls a fold of ZERO what it is, which is not a fold at all', () => {
    // ⚠️ A `'smaller'` CELL WITH `foldedCount: 0` IS PURE RESIDUAL — bytes a
    // parent's children do not account for, from a denied subtree or hardlink
    // dedup. The tile must exist (dropping it is the one thing the fold
    // prevents) but there is no item in it to count, and `0 smaller items`
    // reads as a bug in the counter rather than as a fact about the disk.
    expect(displayName({ kind: 'smaller', name: 'smaller objects', foldedCount: 0 })).toBe(
      foldTitle(0),
    );
    expect(displayName({ kind: 'smaller', name: 'smaller objects', foldedCount: 0 })).toBe(
      'unattributed remainder',
    );
  });

  it('has SHORTER spellings of the same fold, and they agree with the long one', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE RUNGS A NARROW FOLD FALLS TO. `fitComposedName` shortens        │
    // │  composed copy rather than cutting it, and a plain fold had nothing to  │
    // │  shorten TO — so `108 smaller items` went straight to `108 small…` on a │
    // │  real tile [verified: launching]. These are the same fold said with     │
    // │  fewer words, in this module's own vocabulary rather than a view's.     │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(foldTitle(108)).toBe('108 smaller items');
    expect(foldTitleShort(108)).toBe('108 smaller');
    // Each rung is strictly shorter than the one above it, or it is not a rung.
    expect(foldTitleShort(108).length).toBeLessThan(foldTitle(108).length);
  });

  it('has NO third rung, and `+108` is gone from the module rather than unused', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ `Visual target.dc.html` PIN 14, A USER DECISION OF 2026-08-18:     │
    // │  one string for a fold, "never a bare count, never a `+`". The map     │
    // │  was spelling one tile four ways at once.                              │
    // │                                                                       │
    // │  ⚠️ READ OFF THE SOURCE, BECAUSE AN UNUSED EXPORT IS NOT A DELETED     │
    // │  ONE. A `foldTitleTiny` left exported and uncalled is the second       │
    // │  source of truth Gotcha 12 is about — a spelling of the fold that no   │
    // │  test can see and the next ladder can quietly pick up again.           │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(count(strip(SCAN_COPY_SRC), 'export function foldTitleTiny')).toBe(0);
    expect(count(strip(TREEMAP_SRC), 'foldTitleTiny')).toBe(0);
    // The argument for it is kept, which is a comment rather than an export.
    expect(SCAN_COPY_SRC).toContain('foldTitleTiny` IS DELETED');
  });

  it('groups the short form’s count the same way, and has no plural to get wrong', () => {
    // ⚠️ ONE THOUSANDS SEPARATOR ACROSS THE TILE. The count sits above a
    // `formatBytes` size on every rung, so a rung that grouped differently would
    // print `1,204` in one width and `1204` in the next.
    expect(foldTitleShort(1204)).toBe('1,204 smaller');
    // `smaller` is an adjective standing in for the noun, so the singular case
    // `foldTitle` special-cases does not arise here at all.
    expect(foldTitleShort(1)).toBe('1 smaller');
  });

  it('gives the residual a shorter noun and refuses it a count form', () => {
    // ⚠️ `+0` IS NOT A NARROWER SPELLING OF `unattributed remainder`, it is a
    // false statement about a tile that swallowed no item at all — the same
    // refusal `foldTitle` makes when it declines to write `0 smaller items`.
    expect(foldTitle(0)).toBe('unattributed remainder');
    expect(foldTitleShort(0)).toBe('remainder');
    for (const n of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(foldTitleShort(n)).toBe('remainder');
    }
  });

  it('leaves every other tile its own name', () => {
    expect(displayName({ kind: 'node', name: 'Photos', foldedCount: 0 })).toBe('Photos');
    expect(displayName({ kind: 'hidden', name: 'hidden space', foldedCount: 0 })).toBe(
      'hidden space',
    );
  });

  it('spells a merged tile’s whole chain out, because that is what ⌘F searches', () => {
    // ⚠️ THE DRAWN LABEL IS SPLIT IN TWO NOW; THIS IS NOT. Typing `Users` must
    // find the `Users › alex` tile — a tile the map is plainly showing you —
    // and a filter that matched only the drawn leaf name would not.
    expect(
      displayName({ kind: 'node', name: 'Users', foldedCount: 0, hoistedNames: ['alex'] }),
    ).toBe('Users › alex');
    expect(
      displayName({
        kind: 'node',
        name: 'alex',
        foldedCount: 0,
        hoistedNames: ['Library', 'Application Support'],
      }),
    ).toBe('alex › Library › Application Support');
  });

  it('uses the angle quote and never a slash, because it is not a path', () => {
    const merged = displayName({
      kind: 'node',
      name: 'Users',
      foldedCount: 0,
      hoistedNames: ['alex'],
    });
    expect(merged).not.toContain('/');
    expect(HOIST_SEPARATOR).toBe(' › ');
    expect(merged.split(HOIST_SEPARATOR)).toEqual(['Users', 'alex']);
  });

  it('treats an ABSENT chain and an empty one alike', () => {
    expect(displayName({ kind: 'node', name: 'Photos', foldedCount: 0 })).toBe('Photos');
    expect(displayName({ kind: 'node', name: 'Photos', foldedCount: 0, hoistedNames: [] })).toBe(
      'Photos',
    );
  });

  it('never hoists a synthetic tile’s name, whatever it carries', () => {
    expect(
      displayName({ kind: 'smaller', name: 'x', foldedCount: 9, hoistedNames: ['nope'] }),
    ).toBe('9 smaller items');
  });

  it('names the folder an EXPLODED fold belongs to, so the two are not one sentence', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ AN EXPLODED ROOT PUTS TWO FOLDS ON ONE LEVEL. When one folder holds │
    // │  70% or more of the map its frame is not drawn and its children are    │
    // │  promoted beside the root's own, so each source parent keeps its own    │
    // │  tail — two grey tiles reading the SAME sentence for different halves   │
    // │  of the picture. `contextName` is on exactly one of them.               │
    // └───────────────────────────────────────────────────────────────────────┘
    const owned = { kind: 'smaller', name: 'x', foldedCount: 1204, contextName: 'Users' } as const;
    expect(displayName(owned)).toBe(foldContextTitle(1204, 'Users'));
    expect(displayName(owned)).toBe('1,204 smaller items in Users');
    expect(labelLeafName(owned)).toBe(displayName(owned));
  });

  it('falls back to the plain title with no branch of its own', () => {
    // ⚠️ THE COMPOSER OWNS THE FALLBACK AND THE CALL SITE HAS NO `if`. Absent,
    // null or blank all come back as `foldTitle` exactly — which is every fold
    // on every map that does not explode, i.e. nearly all of them. A renderer
    // that tested for the field would be a second opinion about that rule.
    // ⚠️ ABSENT AND BLANK ARE SEPARATE CASES, spelled separately because
    // `exactOptionalPropertyTypes` makes them different types — which is the
    // wire's own distinction (an absent key is a claim; `undefined` is not a
    // value it ever sends) arriving as a compiler rule.
    expect(displayName({ kind: 'smaller', name: 'x', foldedCount: 412 })).toBe(foldTitle(412));
    for (const contextName of ['', '   ']) {
      const cell = { kind: 'smaller', name: 'x', foldedCount: 412, contextName } as const;
      expect(displayName(cell)).toBe(foldTitle(412));
      expect(displayName(cell)).toBe('412 smaller items');
    }
  });

  it('carries the context onto the residual and the singular too', () => {
    expect(displayName({ kind: 'smaller', name: 'x', foldedCount: 0, contextName: 'Users' })).toBe(
      'unattributed remainder in Users',
    );
    expect(displayName({ kind: 'smaller', name: 'x', foldedCount: 1, contextName: 'Users' })).toBe(
      '1 smaller item in Users',
    );
  });
});

describe('the drawn label’s two halves', () => {
  const CHAIN = { kind: 'node', name: 'Users', foldedCount: 0, hoistedNames: ['alex'] } as const;
  const LONG = {
    kind: 'node',
    name: 'Users',
    foldedCount: 0,
    hoistedNames: ['alex', 'Library', 'Application Support'],
  } as const;

  it('splits the chain so the LEAF NAME is the line that always survives', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE WHOLE ARGUMENT FOR THE SPLIT. On one line, ellipsised to a     │
    // │  tile's width, `Users › alex › Library › Application Support` becomes │
    // │  `Users › alex › Lib…` — the chain survives and the ONE name that     │
    // │  identifies the tile is what the ellipsis ate. A reader is left with   │
    // │  the two directory names every tile on the map shares.                 │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(labelPrefix(LONG)).toBe('… › alex › Library ›');
    expect(labelLeafName(LONG)).toBe('Application Support');
  });

  it('prints at most two links and drops WHOLE ones off the front', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE COMPLAINT WAS `Containers › co…ta › vms › 0 ›` — an ellipsis   │
    // │  INSIDE a name, which destroys the one part of it that identifies      │
    // │  anything. That is design review finding 7's original problem arriving  │
    // │  through a new door: the whole chain was composed and then middle-      │
    // │  elided as one string.                                                 │
    // │                                                                       │
    // │  Now the cap is on LINKS: at most `HOIST_MAX_DRAWN_LINKS`, taken from  │
    // │  the END (the innermost context is what says where this tile sits;     │
    // │  `Containers ›` is shared by everything in that corner of the map),    │
    // │  and the drop is marked with one ellipsis in the separator's own       │
    // │  vocabulary. Every name printed is whole.                              │
    // └───────────────────────────────────────────────────────────────────────┘
    const deep = {
      kind: 'node',
      name: 'Containers',
      foldedCount: 0,
      hoistedNames: ['com.apple.container', 'vms', '0', 'disk.img'],
    } as const;
    expect(HOIST_MAX_DRAWN_LINKS).toBe(2);
    expect(labelPrefix(deep)).toBe('… › vms › 0 ›');
    expect(labelPrefix(deep)).not.toContain('Containers');
    // The leaf name is untouched by the cap — it is a different line.
    expect(labelLeafName(deep)).toBe('disk.img');
  });

  it('adds no ellipsis when the chain already fits in the cap', () => {
    // The design review's mock never draws more than two: `.cache › models ›`
    // is its deepest prefix, and it carries no ellipsis.
    const two = {
      kind: 'node',
      name: '.cache',
      foldedCount: 0,
      hoistedNames: ['models', 'qwen'],
    } as const;
    expect(labelPrefix(two)).toBe('.cache › models ›');
    expect(labelPrefix(two)).not.toContain(ELLIPSIS);
    expect(labelPrefix(CHAIN)).toBe('Users ›');
    expect(labelPrefix(CHAIN)).not.toContain(ELLIPSIS);
  });

  it('caps what is DRAWN and never what ⌘F matches', () => {
    // ⚠️ THE HALF THAT MUST NOT MOVE. The cap is a drawing budget; shortening
    // the engine's traversal to shorten a label would give the skipped levels
    // back as four identical rectangles, and shortening the FILTER's subject
    // would make a tile unfindable by a name the map had merely run out of room
    // to print.
    const deep = {
      kind: 'node',
      name: 'Containers',
      foldedCount: 0,
      hoistedNames: ['com.apple.container', 'vms', '0', 'disk.img'],
    } as const;
    expect(displayName(deep)).toBe('Containers › com.apple.container › vms › 0 › disk.img');
    expect(matchesFilter(displayName(deep), 'Containers')).toBe(true);
    expect(matchesFilter(displayName(deep), 'com.apple')).toBe(true);
  });

  it('trails the prefix with a bare angle quote, because the name is BELOW it', () => {
    expect(labelPrefix(CHAIN)).toBe('Users ›');
    expect(labelLeafName(CHAIN)).toBe('alex');
    expect(HOIST_TRAILER).toBe(' ›');
  });

  it('gives a tile with no chain no prefix and its own name', () => {
    const plain = { kind: 'node', name: 'Photos', foldedCount: 0 } as const;
    expect(labelPrefix(plain)).toBe('');
    expect(labelLeafName(plain)).toBe('Photos');
    expect(labelPrefix({ ...plain, hoistedNames: [] })).toBe('');
    expect(labelLeafName({ ...plain, hoistedNames: [] })).toBe('Photos');
  });

  it('gives a fold its fold voice and never a prefix', () => {
    const fold = { kind: 'smaller', name: 'x', foldedCount: 88, hoistedNames: ['nope'] } as const;
    expect(labelPrefix(fold)).toBe('');
    expect(labelLeafName(fold)).toBe('88 smaller items');
  });

  it('keeps the two halves recomposable into what the filter sees, up to the cap', () => {
    // Not an implementation detail: it is what makes typing any link of the
    // chain find a tile whose drawn label shows only part of it. ⚠️ IT HOLDS
    // EXACTLY WHILE THE CHAIN FITS IN `HOIST_MAX_DRAWN_LINKS`; past that the
    // prefix says so with an ellipsis, and the filter's subject — which is
    // `displayName`, never the drawn line — is what still carries the rest.
    for (const cell of [CHAIN, LONG]) {
      const prefix = labelPrefix(cell);
      const leaf = labelLeafName(cell);
      const recomposed = prefix.replace(/ ›$/, '') + HOIST_SEPARATOR + leaf;
      const links = 1 + (cell.hoistedNames.length - 1);
      if (links <= HOIST_MAX_DRAWN_LINKS) expect(recomposed).toBe(displayName(cell));
      else expect(displayName(cell)).toContain(recomposed.replace(ELLIPSIS + HOIST_SEPARATOR, ''));
    }
  });
});

describe('fitPrefix — the chain is shortened by LINKS, never cut through a name', () => {
  /** A measurer where every character is one unit wide. */
  const perChar = (text: string): number => text.length;

  // ⚠️ THE LIVE CASE, NOT AN ADVERSARIAL ONE. `sample-community` inside
  // `.cache/models`, on a real disk, at a real tile width
  // [verified: launching]. Three links above the leaf, so the drawn prefix is
  // the last two with the front marked.
  const LMSTUDIO = {
    kind: 'node',
    name: '.cache',
    foldedCount: 0,
    hoistedNames: ['models', 'sample-community', 'example-model-gguf'],
  } as const;

  const TWO_LINK = '… › models › sample-community ›';
  const ONE_LINK = '… › sample-community ›';

  /** A one-link chain and a three-link one, for the sweeps. */
  const SHORT_CHAIN = {
    kind: 'node',
    name: 'Users',
    foldedCount: 0,
    hoistedNames: ['alex'],
  } as const;
  const LONG_CHAIN = {
    kind: 'node',
    name: 'Users',
    foldedCount: 0,
    hoistedNames: ['alex', 'Library', 'Application Support'],
  } as const;

  it('prints the whole two-link chain when it fits', () => {
    expect(labelPrefix(LMSTUDIO)).toBe(TWO_LINK);
    expect(fitPrefix(perChar, LMSTUDIO, 100)).toBe(TWO_LINK);
    expect(fitPrefix(perChar, LMSTUDIO, TWO_LINK.length)).toBe(TWO_LINK);
  });

  it('drops a WHOLE LINK rather than cutting through a name', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE DEFECT, AND ITS OWN NEGATIVE CONTROL ON THE NEXT LINE.       │
    // │                                                                       │
    // │  `labelPrefix` never cut a name in half; the DRAWN line did, because   │
    // │  the fit happened afterwards and in a different unit. The shipped      │
    // │  build printed `… › models › l…io-community ›` — an ordinary two-link  │
    // │  chain on an ordinary folder [verified: launching]. Dropping a link is │
    // │  a shorter TRUE line; eliding one is a shorter false one.              │
    // └───────────────────────────────────────────────────────────────────────┘
    const width = TWO_LINK.length - 1;
    expect(fitPrefix(perChar, LMSTUDIO, width)).toBe(ONE_LINK);
    expect(fitPrefix(perChar, LMSTUDIO, width)).toContain('sample-community');
    // ⚠️ WHAT THE OLD PATH DID AT THE SAME WIDTH, ASSERTED SO THE REGRESSION
    // CANNOT COME BACK QUIETLY: the composed string, middle-elided, loses the
    // middle of the one name that identifies the tile.
    const old = middleElide(perChar, labelPrefix(LMSTUDIO), width);
    expect(old).not.toContain('sample-community');
    expect(old).not.toBe(fitPrefix(perChar, LMSTUDIO, width));
  });

  it('keeps every name whole at every width a whole-link form fits', () => {
    // The promise, swept rather than sampled. Above the one-link form's width
    // the innermost name is always printed in full.
    for (let width = ONE_LINK.length; width <= 60; width += 1) {
      const out = fitPrefix(perChar, LMSTUDIO, width);
      expect(out).toContain('sample-community');
      expect(perChar(out)).toBeLessThanOrEqual(width);
    }
  });

  it('elides ONE name inside the chain’s punctuation as its last resort', () => {
    // A single link too wide has no shorter true form, so something must give:
    // that one name, with the marker and the trailer left whole so the line
    // still reads as a chain.
    const width = ONE_LINK.length - 1;
    const out = fitPrefix(perChar, LMSTUDIO, width);
    expect(perChar(out)).toBeLessThanOrEqual(width);
    expect(out.startsWith(ELLIPSIS + HOIST_SEPARATOR)).toBe(true);
    expect(out.endsWith(HOIST_TRAILER)).toBe(true);
    expect(out).not.toContain('sample-community');
    expect(out).not.toBe('');
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE TWO ASSERTIONS THAT MAKE THIS A TEST. Without them a last      │
    // │  rung that middle-elided the WHOLE two-link string passed — it also    │
    // │  starts `… › `, ends ` ›`, fits the width and has lost                 │
    // │  `sample-community`. It differs in the only way that matters:        │
    // │  it spends the tile's last pixels on an OUTER link and cuts the        │
    // │  innermost name away entirely. The link nearest the tile is the        │
    // │  informative one, so it is the one that must survive.                  │
    // │  [caught by negative control; see Gotcha 17]                           │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(out).not.toContain('models');
    expect(out).toContain('sample');
  });

  it('never returns something wider than it was asked for', () => {
    for (const cell of [LMSTUDIO, SHORT_CHAIN, LONG_CHAIN]) {
      for (let width = 0; width <= 60; width += 1) {
        const out = fitPrefix(perChar, cell, width);
        expect(perChar(out)).toBeLessThanOrEqual(Math.max(0, width));
      }
    }
  });

  it('says nothing where the composer says nothing', () => {
    // The fitter must not invent a prefix for a tile that has no chain, and it
    // must not give one to a synthetic — the same two refusals `labelPrefix`
    // makes, asked at a width rather than at a cell.
    const plain = { kind: 'node', name: 'Photos', foldedCount: 0 } as const;
    const fold = { kind: 'smaller', name: 'x', foldedCount: 88, hoistedNames: ['nope'] } as const;
    expect(fitPrefix(perChar, plain, 100)).toBe('');
    expect(fitPrefix(perChar, fold, 100)).toBe('');
    expect(fitPrefix(perChar, LMSTUDIO, 0)).toBe('');
    expect(fitPrefix(perChar, LMSTUDIO, -5)).toBe('');
  });

  it('agrees with the composer at its widest rung', () => {
    // ⚠️ ONE SOURCE OF TRUTH FOR THE DRAWN CHAIN. Given room, the fitter must
    // return exactly what `labelPrefix` composes — otherwise the trailing mark,
    // the separator or the cap has been spelled a second way.
    for (const cell of [LMSTUDIO, SHORT_CHAIN, LONG_CHAIN]) {
      expect(fitPrefix(perChar, cell, 1000)).toBe(labelPrefix(cell));
    }
  });
});

describe('labelModeForKind — a rotated tile must still be saying a quantity', () => {
  it('vetoes rotation for the two names that are CATEGORIES, and allows it for the two that are not', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ `labelMode` IS PURELY GEOMETRIC — two numbers and no kind — so a   │
    // │  tall narrow FOLD resolved to `'rot-name'` exactly as a tall narrow    │
    // │  folder does. The shipped build drew a real `18 smaller items` rotated │
    // │  up the side of a dotted-hatch rectangle [verified: launching], and    │
    // │  `'rot-name'` prints ONE line, so the size went with it.               │
    // │                                                                       │
    // │  ⚠️⚠️ THE VETO IS NARROWER SINCE `Visual target.dc.html` PIN 16. What   │
    // │  survives of the argument is the COPY half: a rotated tile prints one  │
    // │  line, so the name alone has to be a true and complete thing to say.   │
    // │  `{n} smaller items` states a quantity and stands alone;               │
    // │  `hidden space` and `unattributed remainder` are categories, and       │
    // │  sideways they say what the hatch and the lattice already said.        │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(labelModeForKind('rot-name', 'node')).toBe('rot-name');
    expect(labelModeForKind('rot-name', 'smaller', 66)).toBe('rot-name');
    expect(labelModeForKind('rot-name', 'smaller', 1)).toBe('rot-name');
    // A fold with no count is pure residual — denied subtree, hardlink dedup.
    expect(labelModeForKind('rot-name', 'smaller', 0)).toBe('none');
    // The hatch, asked by a caller that cannot put the quantity back.
    expect(labelModeForKind('rot-name', 'hidden', 66)).toBe('none');
  });

  it('lets the HATCH rotate for a caller that can put the quantity back, and only that one', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ PIN 15, AND IT IS THE PRODUCT'S CORE HONESTY PROMISE. At 980 x   │
    // │  720 — the app's own `minWidth`/`minHeight` — the hidden tile is       │
    // │  73.9 x 138.1px, holds the whole shortfall, and drew NOTHING           │
    // │  [verified: run 2026-08-18]. `AGENTS.md` names "a visible `hidden      │
    // │  space` residual rather than a silent shortfall" as one of the two     │
    // │  things this product does that the paid incumbent does not.            │
    // │                                                                       │
    // │  ⚠️ THE COPY ARGUMENT IS NOT OVERRULED, IT IS COMPLETED. `hidden       │
    // │  space` alone is still a category and still says nothing the hatch     │
    // │  did not. `hidden space · 71.0 GB` is a category AND its quantity —    │
    // │  and it measures 116.85px in the rotated face against 132.1px of room  │
    // │  at that window [verified: run 2026-08-23, `measureText` at            │
    // │  `600 11px --font-ui` — vendored Geist. ⚠️ IT READ 124.09px AT         │
    // │  `-apple-system`, the face this stack led with until the suite-style   │
    // │  pass; Geist is 5.8% narrower on this string, so the clause fits by a  │
    // │  wider margin than the finding claimed and the argument is unchanged]. │
    // │  Whether a clause fits is a MEASUREMENT,                               │
    // │  which is precisely what this function cannot make — so the flag is a  │
    // │  promise about the caller rather than a rule about the geometry.       │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(labelModeForKind('rot-name', 'hidden', 0, true)).toBe('rot-name');
    // ⚠️ THE NEGATIVE HALF, WHICH IS THE WHOLE POINT OF A FLAG: the same tile,
    // asked by a caller that hands `paintLabel` pre-elided strings, is silent.
    expect(labelModeForKind('rot-name', 'hidden', 0, false)).toBe('none');
    // It is not a general amnesty. A countless fold has no quantity to restore
    // in ANY caller, so re-composition buys it nothing and it stays vetoed.
    expect(labelModeForKind('rot-name', 'smaller', 0, true)).toBe('none');
    // And it promotes nothing that was already allowed or already refused for
    // a different reason.
    expect(labelModeForKind('rot-name', 'smaller', 66, true)).toBe('rot-name');
    expect(labelModeForKind('none', 'hidden', 0, true)).toBe('none');
  });

  it('DEFAULTS to silence, so neither an omitted count nor an omitted promise fails open', () => {
    // ⚠️ THE PROVISIONAL MAP'S TWO CALL SITES PASS NOTHING ON PURPOSE — a
    // running scan emits exactly one non-node tile and it is the remainder,
    // `kind: 'hidden'`. A default that rotated would give a tile a sideways
    // sentence on the strength of an argument nobody passed.
    expect(labelModeForKind('rot-name', 'smaller')).toBe('none');
    expect(labelModeForKind('rot-name', 'hidden')).toBe('none');
    // ⚠️ AND THE THIRD ARGUMENT ALONE IS NOT THE FOURTH. A caller that knows
    // the fold count but makes no promise about re-composing must not open the
    // hatch by accident — which is what a single truthy "extra" parameter
    // would have done.
    expect(labelModeForKind('rot-name', 'hidden', 66)).toBe('none');
  });

  it('the geometry pin 15 is about: the smallest window a user can make', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ MEASURED ON THE MOCK'S OWN LAYOUT AT THE APP'S OWN MINIMUM         │
    // │  WINDOW. `main/window.ts`'s `minWidth`/`minHeight` are 980 x 720, and  │
    // │  `docs/briefs/visualtarget-context.md` decomposes that to a            │
    // │  644 x 549 map box (W − 336, H − 171). The hidden tile lands at        │
    // │  73.9 x 138.1: under `LABEL_MIN_WIDTH` (88) so it cannot take its name │
    // │  horizontally, over `LABEL_MIN_HEIGHT_ROT` (88) so it can take it      │
    // │  sideways. [verified: run 2026-08-18]                                  │
    // │                                                                       │
    // │  ⚠️ THE NUMBERS ARE THE ASSERTION, not just the mode: a layout change  │
    // │  that moved this tile out of the rotating band would make the mode     │
    // │  check pass while measuring a different rectangle.                     │
    // └───────────────────────────────────────────────────────────────────────┘
    const layout = layoutTreemap(openMockSnapshot(), openMockSnapshot().rootIndex, {
      width: 980 - 336,
      height: 720 - 171,
      maxDepth: 3,
      minTilePx: 3,
    });
    const hidden = layout.cells.filter((c) => c !== undefined && c.kind === 'hidden');
    expect(hidden.length, 'the mock has no hidden tile to measure').toBe(1);
    const tile = hidden[0]!;
    expect(tile.w).toBeCloseTo(73.9, 1);
    expect(tile.h).toBeCloseTo(138.1, 1);
    expect(engineLabelMode(tile.w, tile.h, false)).toBe('rot-name');
    // What it drew before, and what it draws now.
    expect(labelModeForKind('rot-name', tile.kind, tile.foldedCount, false)).toBe('none');
    expect(labelModeForKind('rot-name', tile.kind, tile.foldedCount, true)).toBe('rot-name');
    // ⚠️ AND THE ROOM IS WHAT THE LINE IS MEASURED AGAINST — `labelBox` makes
    // `maxWidth` the tile's HEIGHT in this mode, less `LABEL_ROT_PAD` twice.
    // 132.1px, against 116.85px for `hidden space · 71.0 GB` at the shipped
    // `--font-ui` (124.09px at the retired `-apple-system`)
    // `[verified: run 2026-08-23]`. The room is geometry and did not move.
    const box = labelBox(
      tile.x,
      tile.y,
      tile.w,
      tile.h,
      'rot-name',
      engineHeaderHeight('rot-name'),
      enginePadForDepth(tile.depth),
      true,
    );
    expect(box, 'the rotated box was refused').not.toBeNull();
    expect(box!.maxWidth).toBeCloseTo(132.1, 1);
    expect(box!.showSize, 'a rotated tile has no size ROW; the clause is the fix').toBe(false);
  });

  it('rotatedLineSaysEnough — the half that measures, and the reason the veto could be lifted', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ WITHOUT THIS, LIFTING THE VETO IS A REGRESSION AT EVERY WINDOW ONE │
    // │  STEP SMALLER THAN THE ONE THE FIX WAS FOR. `'rot-name'` prints ONE    │
    // │  line, so when the room runs out `fitComposedName` falls to its rung 3 │
    // │  — the bare head — and `hidden space` sideways at `LABEL_QUIET_ALPHA`  │
    // │  over a hatch is exactly the category the veto existed to refuse.      │
    // │                                                                       │
    // │  ⚠️ THE COMPARISON IS AGAINST THE HEAD, NOT AGAINST A SEPARATOR, so it │
    // │  keeps no second copy of a decision `lib/scan-copy.ts` owns.           │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(rotatedLineSaysEnough('hidden space · 71.0 GB', 'hidden space')).toBe(true);
    expect(rotatedLineSaysEnough('hidden space', 'hidden space')).toBe(false);
    expect(rotatedLineSaysEnough('', 'hidden space')).toBe(false);
    // A shorter SPELLING of the category is still a category, and this refuses
    // it without a special case — which is the answer that needs no edit if a
    // fallback rung is ever written for the hatch.
    expect(rotatedLineSaysEnough('hidden', 'hidden space')).toBe(true);
    expect(rotatedLineSaysEnough('hidden space', 'hidden')).toBe(true);
  });

  it('the ladder the promise rests on: a clause survives, or the tile is silent', () => {
    // ⚠️ A STAND-IN MEASURE, AND IT IS A MODEL OF `ctx.measureText` RATHER THAN
    // A PREDICTION OF IT (Gotcha 17, first shape). What is being checked is the
    // RULE — that the composed line keeps its clause while there is room and
    // that the head alone is then refused — which is measure-agnostic. The real
    // widths are recorded where they were measured: `hidden space · 71.0 GB` is
    // 116.85px and `hidden space` alone is 70.27px in the rotated face
    // [verified: run 2026-08-23, `measureText` at `600 11px --font-ui` —
    // vendored Geist], against 132.1px of room at the 980 x 720 window.
    // ⚠️ 124.09 AND 73.07 AT `-apple-system`, the retired face. Both shrank
    // and the ROOM did not (it is geometry), so the case this test is about —
    // room for the size and not for the cause — is if anything more comfortably
    // reached than when it was found. The stand-in below is unchanged: it never
    // modelled either face, which is the whole reason it is a stand-in.
    const measure = (s: string): number => s.length * 5.6;
    const head = 'hidden space';
    const clauses = ['71.0 GB', '3 folders unreadable'];
    const fitFor = (room: number): string => {
      const line = fitComposedName(measure, head, clauses, [], room);
      return rotatedLineSaysEnough(line, head) ? line : '';
    };
    // Room for everything.
    expect(fitFor(400)).toBe('hidden space · 71.0 GB · 3 folders unreadable');
    // Room for the size and not the cause — the case the 980 x 720 window is.
    expect(fitFor(132.1)).toBe('hidden space · 71.0 GB');
    // Room for the name alone: refused, because a category sideways is what the
    // veto was written about.
    expect(fitFor(100)).toBe('');
    // ⚠️ AND THE NEGATIVE CONTROL IN ONE LINE: without the guard that same room
    // prints the bare category, which is the defect rather than the fix.
    expect(fitComposedName(measure, head, clauses, [], 100)).toBe('hidden space');
  });

  it('touches no other mode, for any kind or count', () => {
    // A veto, never a promotion. The horizontal modes are the ones where a
    // synthetic tile's composed copy works, and this must not reach them.
    for (const mode of ['none', 'name', 'name-size', 'prefix-name-size'] as const) {
      for (const kind of ['node', 'smaller', 'hidden']) {
        for (const n of [0, 1, 108]) {
          expect(labelModeForKind(mode, kind, n)).toBe(mode);
        }
      }
    }
  });

  it('fires on the geometry that actually produced the defect', () => {
    // The hidden tile as launch QA measured it: it clears the engine's rotation
    // thresholds and it still may not rotate, because its name is a category.
    expect(engineLabelMode(76.9, 250.9)).toBe('rot-name');
    expect(labelModeForKind(engineLabelMode(76.9, 250.9), 'hidden')).toBe('none');
    // And the same rectangle keeps its rotated name when a real folder is in it.
    expect(labelModeForKind(engineLabelMode(76.9, 250.9), 'node')).toBe('rot-name');
  });

  it('admits the tile the design document points at, and refuses the residual beside it', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE MEASUREMENT PIN 16 IS ABOUT. On the mock's own layout at       │
    // │  Detail 3 the veto silenced 0 folds at 904 x 689, ONE at 1176 x 778 — │
    // │  an 85.1 x 95.0px rectangle holding 48.9 GB — and TWO at 1600 x 1000  │
    // │  (41.0 x 119.4 at 12.6 GB, 84.1 x 110.3 at 24.0 GB)                   │
    // │  [verified: run 2026-08-18]. `node.silent` is 0 at every viewport, so │
    // │  folds were the whole of the pin.                                     │
    // └───────────────────────────────────────────────────────────────────────┘
    for (const [w, h] of [
      [85.1, 95.0],
      [84.1, 110.3],
      [41.0, 119.4],
    ] as const) {
      expect(engineLabelMode(w, h)).toBe('rot-name');
      expect(labelModeForKind(engineLabelMode(w, h), 'smaller', 66)).toBe('rot-name');
      expect(labelModeForKind(engineLabelMode(w, h), 'smaller', 0)).toBe('none');
    }
  });

  it('⚠️ the 22px sliver the veto was WRITTEN for is refused by the ENGINE now', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE CASE THIS FUNCTION'S OWN COMMENT CITES CANNOT HAPPEN, AND     │
    // │  THAT IS WHY THE ARGUMENT WAS RE-OPENED RATHER THAN OVERRIDDEN. The    │
    // │  veto was written against "a real `18 smaller items` rotated up the    │
    // │  side of a 22px dotted-hatch rectangle". `LABEL_MIN_WIDTH_ROT ===      │
    // │  SLIVER_MIN_PX` and that constant moved 16 -> 40, so a 22px tile does  │
    // │  not reach `'rot-name'` at all — it is refused one layer up, whatever  │
    // │  this function says. What is left to decide is only what a 40-87px     │
    // │  tile may say, which is a question about the COPY.                     │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(LABEL_MIN_WIDTH_ROT).toBe(40);
    expect(engineLabelMode(22, 300)).toBe('none');
    expect(labelModeForKind(engineLabelMode(22, 300), 'smaller', 18)).toBe('none');
    // The narrowest tile the engine will rotate, and the widest.
    expect(engineLabelMode(LABEL_MIN_WIDTH_ROT, LABEL_MIN_HEIGHT_ROT)).toBe('rot-name');
    expect(engineLabelMode(87, LABEL_MIN_HEIGHT_ROT)).toBe('rot-name');
    for (let w = 0; w < LABEL_MIN_WIDTH_ROT; w += 1) {
      expect(engineLabelMode(w, 400)).not.toBe('rot-name');
    }
  });

  it('is asked the fold count where the FOLDS are, and nowhere else', () => {
    // ⚠️ SOURCE-READ, BECAUSE A UNIT TEST OF THIS FUNCTION CANNOT SEE WHETHER
    // THE PAINT LOOP PASSES THE ARGUMENT (Gotcha 17). The settled map passes
    // `cell.foldedCount`; the two provisional call sites pass nothing, which is
    // what keeps the tick's mode and the provisional tile's mode identical —
    // they must ask the same question or the tick truncates against a line the
    // tile never draws.
    const src = strip(TREEMAP_SRC);
    expect(count(src, 'labelModeForKind(')).toBe(4); // 1 definition + 3 call sites
    expect(count(src, 'cell.kind,\n        cell.foldedCount,\n        true,')).toBe(1);
    expect(count(src, 'labelModeForKind(deps.labelMode(w, h, false), cell.kind)')).toBe(1);
    expect(count(src, 'labelModeForKind(deps.labelMode(w, h, false), kind)')).toBe(1);
  });

  it('the `recomposes` promise is made once, and kept in the file that makes it', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE FLAG IS A CONTRACT ACROSS TWO FUNCTIONS AND A UNIT TEST OF    │
    // │  EITHER ONE CANNOT SEE IT (Gotcha 17). `paintBase` promises that it     │
    // │  re-composes and drops the bare category; `ensureLabel` is where both   │
    // │  halves actually happen. A `true` passed by a caller that did neither   │
    // │  would print `hidden space` sideways at every small window and every    │
    // │  assertion in this file would still be green.                           │
    // │                                                                       │
    // │  ⚠️ THE COUNT IS THE ASSERTION AND `1` IS THE NUMBER. A second `true`   │
    // │  is a second promise nobody has read the body of.                       │
    // └───────────────────────────────────────────────────────────────────────┘
    const src = strip(TREEMAP_SRC);
    // The one caller. Anchored on the argument list so a `true` elsewhere in
    // the file cannot satisfy it.
    expect(count(src, 'cell.foldedCount,\n        true,\n      );')).toBe(1);
    // Both halves of what that `true` claims, in the composition site.
    expect(count(src, 'const fitted = fitComposedName(')).toBe(1);
    expect(
      count(
        src,
        "folds && box.mode === 'rot-name' && !rotatedLineSaysEnough(fitted, leaf) ? '' : fitted;",
      ),
    ).toBe(1);
    // ⚠️ AND `fitComposedName`'S RESULT IS NOT ASSIGNED STRAIGHT TO THE LABEL
    // ANY MORE, which is the shape the guard could be lost by: a later edit
    // that inlined the call back would be this string reappearing.
    expect(count(src, 'labelNames[i] = fitComposedName(')).toBe(0);
  });

  it('downgrades to none rather than name, and that is arithmetic', () => {
    // ⚠️ NO `'name'` FALLBACK, BECAUSE NO TILE CAN TAKE ONE. `labelMode` reaches
    // `'rot-name'` only after the `'name'` test (w >= LABEL_MIN_WIDTH_NAME) has
    // already failed, so every rotating tile is narrower than a horizontal name
    // needs. A branch offering `'name'` here would be dead code dressed as a
    // fallback — swept rather than reasoned about.
    for (let w = 0; w <= 200; w += 1) {
      for (let h = 0; h <= 200; h += 4) {
        if (engineLabelMode(w, h) !== 'rot-name') continue;
        expect(w).toBeLessThan(LABEL_MIN_WIDTH_NAME);
      }
    }
  });
});

describe('the ratchet pin 16 asks for: no unlabelled tile above 40px on its short edge', () => {
  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ GEOMETRY AND KIND ONLY — NO FONT. "Unlabelled" here is the strong      │
  // │  form: `labelModeForKind` said `'none'`, or `labelBox` refused. A tile     │
  // │  that gets a box and then cannot fit a word is a different question and    │
  // │  the label tests above own it; this one is about rectangles the paint      │
  // │  loop never even asks a question of.                                       │
  // │                                                                           │
  // │  ⚠️ AND IT IS A ONE-WAY RATCHET WITH ITS TARGET WRITTEN DOWN, NOT AN       │
  // │  ASSERTION THAT THE OFFENDERS EXIST (Gotcha 17, third shape). The fold     │
  // │  class is at ZERO and is asserted at zero; the other two are attributed.   │
  // └───────────────────────────────────────────────────────────────────────────┘
  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️⚠️ THE CENSUS PASSES `recomposes: true` BECAUSE THE PAINT LOOP DOES,    │
  // │  AND THAT IS THE DIFFERENCE BETWEEN MEASURING THE PRODUCT AND MODELLING   │
  // │  IT (Gotcha 17, first shape). `labelModeForKind`'s fourth argument       │
  // │  DEFAULTS to `false`, so a sweep that simply omitted it would go on       │
  // │  reporting nine silenced hatch tiles that the shipped map now labels —    │
  // │  a red on a defect that had been fixed, which is the same instrument      │
  // │  failure as a green on one that had not.                                  │
  // │                                                                          │
  // │  ⚠️ AND THE HATCH'S CLASS IS NOW EXACTLY AS HONEST AS THIS SWEEP'S OWN    │
  // │  DEFINITION, WHICH IS WORTH SAYING RATHER THAN LEAVING IMPLIED. Those     │
  // │  nine tiles get a BOX here; whether each prints anything depends on a     │
  // │  measurement no font-free sweep can make. It was checked separately and   │
  // │  the answer is all nine: their rotated room runs 135.5 to 180.8px         │
  // │  [verified: run 2026-08-18 — GEOMETRY, and so untouched by the face       │
  // │  swap below] against 116.85px for `hidden space · 71.0 GB` and 125.81px   │
  // │  for the widest realistic byte string, `hidden space · 999.9 GB`          │
  // │  [verified: run 2026-08-23, `measureText` at `600 11px --font-ui` —       │
  // │  vendored Geist]. ⚠️ 124.09 AND 133.57 AT `-apple-system`, the face this  │
  // │  stack led with until the suite-style pass. On the record's own figures   │
  // │  the "all nine" answer had 135.5 − 133.57 ≈ 2px of margin; at Geist it    │
  // │  has 135.5 − 125.81 ≈ 10px. Same answer, five times the headroom.         │
  // │  ⚠️ AT 2px IT WAS ONE FACE SWAP AWAY FROM BEING FALSE, and nothing here   │
  // │  would have said so — this is a NARRATION, not an assertion, and the      │
  // │  suite would have stayed green either way. ⚠️ AND THE RETIRED 133.57      │
  // │  DID NOT REPRODUCE: re-measured on the retired stack it comes out         │
  // │  134.05, while 124.09 and 73.07 reproduce to the digit                    │
  // │  `[verified: run 2026-08-23]`. Recorded rather than corrected — it is a   │
  // │  figure about a face this app no longer sets, and the margin it is        │
  // │  quoted for is smaller still at 134.05. The clause ladder and its floor   │
  // │  are pinned by                                                            │
  // │  `rotatedLineSaysEnough`'s own tests above.                                │
  // └───────────────────────────────────────────────────────────────────────────┘
  const VIEW = openMockSnapshot();
  /**
   * `main/prefs.ts`'s `DEFAULT_PREFS.minTilePx`, restated. The map the product
   * actually draws — and a layout run WITHOUT it is a different map, which is
   * the trap `TreemapOptions` makes the field required to close.
   */
  const MIN_TILE_PX = 3;

  /** Every mute tile with a short edge over 40px, over a grid of real map boxes. */
  function census(): { total: number; byCause: Map<string, number> } {
    const byCause = new Map<string, number>();
    let total = 0;
    for (let w = 560; w <= 1936; w += 64) {
      for (let h = 420; h <= 1200; h += 80) {
        const layout = layoutTreemap(VIEW, VIEW.rootIndex, {
          width: w,
          height: h,
          maxDepth: 3,
          minTilePx: MIN_TILE_PX,
        });
        const leaves = leafFlags(layout.cells);
        for (let i = 1; i < layout.cells.length; i += 1) {
          const cell = layout.cells[i];
          if (cell === undefined) continue;
          if (Math.min(cell.w, cell.h) <= SLIVER_MIN_PX) continue;
          const raw = engineLabelMode(cell.w, cell.h, (cell.hoistedNodeId ?? -1) >= 0);
          // ⚠️ FOUR ARGUMENTS, EXACTLY AS `paintBase` ASKS. See the box above.
          const mode = labelModeForKind(raw, cell.kind, cell.foldedCount, true);
          const box =
            mode === 'none'
              ? null
              : labelBox(
                  cell.x,
                  cell.y,
                  cell.w,
                  cell.h,
                  mode,
                  engineHeaderHeight(mode),
                  enginePadForDepth(cell.depth),
                  leaves[i] === 1,
                );
          if (box !== null) continue;
          const cause =
            raw === 'none'
              ? `engine labelMode none (${cell.kind})`
              : mode === 'none'
                ? `kind veto (${cell.kind})`
                : `labelBox null (${cell.kind})`;
          byCause.set(cause, (byCause.get(cause) ?? 0) + 1);
          total += 1;
        }
      }
    }
    return { total, byCause };
  }

  it('the sweep really sweeps — it is not measuring an empty set', () => {
    // ⚠️ A CENSUS THAT LOOKED AT NOTHING WOULD PASS EVERY FLOOR BELOW IT.
    let tiles = 0;
    let boxes = 0;
    for (let w = 560; w <= 1936; w += 64) {
      for (let h = 420; h <= 1200; h += 80) {
        boxes += 1;
        tiles += layoutTreemap(VIEW, VIEW.rootIndex, {
          width: w,
          height: h,
          maxDepth: 3,
          minTilePx: MIN_TILE_PX,
        }).cells.length;
      }
    }
    expect(boxes).toBe(220);
    expect(tiles).toBeGreaterThan(9_000);
  });

  it('a FOLD is never silenced by the kind veto any more. Target and floor: zero', () => {
    // ⚠️ THIS IS WHAT PIN 16 BOUGHT, AND IT IS AN EQUALITY RATHER THAN A
    // RATCHET. Before the veto was narrowed the same sweep found folds silenced
    // at 40-87px wide and 88px-plus tall, one of them an 85.1 x 95.0px
    // rectangle holding 48.9 GB [verified: run 2026-08-18]. A counted fold now
    // rotates, so this class is empty by construction and any reappearance is a
    // regression rather than a drift.
    const { byCause } = census();
    expect(byCause.get('kind veto (smaller)') ?? 0).toBe(0);
    expect(byCause.get('labelBox null (smaller)') ?? 0).toBe(0);
  });

  it('the HATCH is never silenced by the kind veto any more. Target and floor: zero', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ PIN 15, AND THIS CLASS WAS THE PRODUCT'S CORE HONESTY PROMISE     │
    // │  FAILING QUIETLY. The retired paragraph, kept because it is the        │
    // │  argument that had to be answered rather than overruled:               │
    // │                                                                       │
    // │    *"`kind veto (hidden)` — the hatched tile at small windows, where   │
    // │    it comes out 45-87px wide. Its name is a CATEGORY and the veto is   │
    // │    deliberate (see `labelModeForKind`); the FDA band carries the story │
    // │    unconditionally at every root (ruling 12), which is the 'something  │
    // │    else' this exclusion is claiming."*                                 │
    // │                                                                       │
    // │  The band does carry the story and that is why this was important      │
    // │  rather than urgent. What the exclusion could not cover is the TILE:   │
    // │  at 980 x 720, the app's own minimum window, `hidden space` is a       │
    // │  73.9 x 138.1px rectangle holding the whole shortfall and saying       │
    // │  nothing [verified: run 2026-08-18]. The category argument is answered │
    // │  by giving the category its quantity back — `hidden space · 71.0 GB`   │
    // │  is 116.85px against 132.1px of room there — 124.09px at the retired   │
    // │  `-apple-system`, and the ROOM is geometry and did not move            │
    // │  `[verified: run 2026-08-23]` — and by refusing the line when only the │
    // │  bare category fits (`rotatedLineSaysEnough`).                         │
    // │                                                                       │
    // │  ⚠️ AN EQUALITY RATHER THAN A RATCHET, for the reason the fold's class │
    // │  is one: the class is empty BY CONSTRUCTION now, so a reappearance is  │
    // │  a regression rather than a drift. Nine offenders before, over the     │
    // │  same 220 map boxes [verified: run 2026-08-18].                        │
    // └───────────────────────────────────────────────────────────────────────┘
    const { byCause } = census();
    expect(byCause.get('kind veto (hidden)') ?? 0).toBe(0);
    expect(byCause.get('labelBox null (hidden)') ?? 0).toBe(0);
  });

  it('RATCHET: the one class the renderer cannot close, named and bounded', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ AN EXCLUSION IN A TEST IS A CLAIM THAT SOMETHING ELSE COVERS THE   │
    // │  EXCLUDED REGION, so the survivor is NAMED rather than swept into a    │
    // │  total:                                                               │
    // │                                                                       │
    // │  `engine labelMode none (smaller)` — folds 40-87px wide and 70-88px    │
    // │  TALL. `LABEL_MIN_HEIGHT_ROT` is 88 and it is `packages/engine`'s      │
    // │  constant; this file cannot move it. ⚠️ AND THE USUAL ARGUMENT THAT    │
    // │  THE BAND IS EMPTY IS FALSE FOR FOLDS: it runs "the band needs w < 88, │
    // │  so area < 7744 < MEANING_FLOOR, so the tile is cut before it is       │
    // │  drawn" — but `SLIVER_MIN_PX` and the floor guarantee a `'node'` tile  │
    // │  and EXEMPT synthetics, and every offender below is a fold, with areas │
    // │  measured from 3,133 to 7,472 px² [verified: run 2026-08-18].          │
    // │                                                                       │
    // │  ⚠️ IT WAS TWO CLASSES AND IT IS ONE: the hatch's nine are closed       │
    // │  above, by pin 15. 27 -> 18 over the same 220 boxes                    │
    // │  [verified: run 2026-08-18].                                            │
    // └───────────────────────────────────────────────────────────────────────┘
    const { total, byCause } = census();
    const engineBand = byCause.get('engine labelMode none (smaller)') ?? 0;

    // The class is real today, so the bound is a ratchet. Target: zero.
    expect(engineBand).toBeLessThanOrEqual(18);
    // And nothing outside it: a second cause is a new defect, not a drift.
    expect(total).toBe(engineBand);
    expect(total).toBeLessThanOrEqual(18);
  });
});

describe('hasHoistPrefix — the boolean the LAYOUT was asked', () => {
  it('is exactly “this tile has a read-through chain”', () => {
    // ⚠️ IT MUST MATCH WHAT THE ENGINE PASSED OR THE HEADER DISAGREES.
    // `layoutTreemap` calls `labelMode(rw, rh, hoistedNodeId >= 0)` and insets
    // the children by `headerHeight` of the answer; `main/scan-service.ts`
    // writes `hoistedNames` if and only if that chain is non-empty. A renderer
    // predicate that differed would draw into a strip nobody reserved.
    expect(hasHoistPrefix({ hoistedNames: ['alex'] })).toBe(true);
    expect(hasHoistPrefix({})).toBe(false);
    expect(hasHoistPrefix({ hoistedNames: [] })).toBe(false);
  });

  it('is what turns the engine’s three-line mode on, and nothing else does', () => {
    // The engine refuses `'prefix-name-size'` without it, whatever the size.
    expect(engineLabelMode(400, 200, true)).toBe('prefix-name-size');
    expect(engineLabelMode(400, 200, false)).toBe('name-size');
    // And a tile that is merely tall is not enough on its own.
    expect(engineLabelMode(400, LABEL_MIN_HEIGHT_PREFIX, true)).toBe('prefix-name-size');
    expect(engineLabelMode(400, LABEL_MIN_HEIGHT_PREFIX - 1, true)).toBe('name-size');
  });
});

describe('labelExtra — the sentence half the drawn tiles were missing', () => {
  it('names the largest thing a fold swallowed', () => {
    // ⚠️ FROM THE WIRE'S `foldLargestName`, WHICH IS NOT THE FOLD'S FIRST
    // CHILD. A fold absorbs every sibling the read-through stepped past, and on
    // the measured startup volume the naive answer was wrong by 37x — a
    // renderer composing this from cells it can see composes it from the wrong
    // set, so it does not compose it at all.
    const line = labelExtra(
      { kind: 'smaller', foldLargestName: 'Xcode.app', foldLargestBytes: 28_700_000_000 },
      formatBytes,
    );
    expect(line).toBe(foldLargestLine('Xcode.app', formatBytes(28_700_000_000)));
    expect(line.startsWith('largest Xcode.app ')).toBe(true);
  });

  it('says nothing for a fold that named nothing — BOTH or neither', () => {
    // A fold can be pure residual, from a denied subtree or hardlink dedup, and
    // there is then no single item to point at. Absence is that claim; a
    // half-present pair would print `largest  28.7 GB` with a hole in it.
    expect(labelExtra({ kind: 'smaller' }, formatBytes)).toBe('');
    expect(labelExtra({ kind: 'smaller', foldLargestName: 'a' }, formatBytes)).toBe('');
    expect(labelExtra({ kind: 'smaller', foldLargestBytes: 5 }, formatBytes)).toBe('');
  });

  it('says what is inside a tile the layout CLOSED', () => {
    // ⚠️ WITHOUT IT A CLOSED FOLDER AND A FILE ARE THE SAME RECTANGLE. Five
    // gates stop the descent, and each leaves a folder drawn flat with nothing
    // said about it. "Is there one big thing in there or a hundred small ones"
    // is the only question worth asking about a rectangle you cannot open.
    expect(labelExtra({ kind: 'node', closedCount: 96, closedLargestBytes: 4_200_000 }, formatBytes))
      .toBe(closedLeafSubtitle(96, formatBytes(4_200_000)));
  });

  it('drops the size clause when the wire made no size claim', () => {
    // Everything inside a closed tile can be zero bytes, and "none over 0 bytes"
    // is a sentence about nothing.
    expect(labelExtra({ kind: 'node', closedCount: 96 }, formatBytes)).toBe(
      closedLeafSubtitle(96, null),
    );
    expect(labelExtra({ kind: 'node', closedCount: 96 }, formatBytes)).toBe('96 items');
  });

  it('says nothing on an ordinary tile, which is nearly all of them', () => {
    expect(labelExtra({ kind: 'node' }, formatBytes)).toBe('');
    expect(labelExtra({ kind: 'hidden' }, formatBytes)).toBe('');
    // A real leaf must never be given a subtitle claiming it holds nothing.
    expect(labelExtra({ kind: 'node', closedCount: 0 }, formatBytes)).toBe('');
  });

  it('tells hidden space how many folders were REFUSED, which no cell knows', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE COUNT CANNOT COME OFF THE CELL AND THAT IS WHY THIS ARGUMENT   │
    // │  EXISTS. `CellWire` and the frozen manifest both carry `hiddenBytes` — │
    // │  a QUANTITY — and no counter. `denied` is a scanner counter that       │
    // │  arrives on `scan:progress` and used to be thrown away at              │
    // │  `scan:ready`; `AppState.deniedCount` retains it for this one line.    │
    // │  Reading the frozen format for it instead would be a format revision.  │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(labelExtra({ kind: 'hidden' }, formatBytes, 3)).toBe('3 folders unreadable');
    expect(labelExtra({ kind: 'hidden' }, formatBytes, 1)).toBe('1 folder unreadable');
    expect(labelExtra({ kind: 'hidden' }, formatBytes, 1204)).toBe('1,204 folders unreadable');
    expect(labelExtra({ kind: 'hidden' }, formatBytes, 3)).toBe(deniedFoldersLine(3));
  });

  it('leaves hidden space SILENT when no folder was refused', () => {
    // ⚠️ HIDDEN SPACE EXISTS ON A FULLY-PERMITTED DISK — hardlink dedup, a
    // container accounting for bytes the walk cannot see — and `0 folders
    // unreadable` would blame a permission for a shortfall no permission would
    // recover. That is the nag `docs/tasks.md` P2.1 forbids.
    expect(labelExtra({ kind: 'hidden' }, formatBytes, 0)).toBe('');
    expect(labelExtra({ kind: 'hidden' }, formatBytes, -4)).toBe('');
    expect(labelExtra({ kind: 'hidden' }, formatBytes, Number.NaN)).toBe('');
  });

  it('never gives the refusal count to a tile that is not hidden space', () => {
    expect(labelExtra({ kind: 'node' }, formatBytes, 9)).toBe('');
    expect(labelExtra({ kind: 'smaller' }, formatBytes, 9)).toBe('');
  });
});

describe('labelExtraShort — the third line’s shorter spelling, and who has one', () => {
  it('drops the size clause and keeps the count, for a closed tile', () => {
    // ⚠️ NOT A FOURTH SPELLING. `closedLeafSubtitle` already owns both forms —
    // it takes a nullable `sizeText` — so this asks the composer for the same
    // sentence without its second clause rather than writing one here.
    expect(labelExtraShort({ kind: 'node', closedCount: 96, closedLargestBytes: 4_200_000 })).toBe(
      closedLeafSubtitle(96, null),
    );
    expect(labelExtraShort({ kind: 'node', closedCount: 96, closedLargestBytes: 4_200_000 })).toBe(
      '96 items',
    );
    expect(labelExtraShort({ kind: 'node', closedCount: 1, closedLargestBytes: 4 })).toBe('1 item');
    expect(labelExtraShort({ kind: 'node', closedCount: 1204, closedLargestBytes: 4 })).toBe(
      '1,204 items',
    );
  });

  it('offers NOTHING where the shorter form would equal the longer one', () => {
    // The same rule `altLeafNames` keeps: a rung identical to the one above it
    // costs a measurement to learn what the previous measurement already
    // proved. A closed tile with no size claim IS `{n} items` already.
    expect(labelExtra({ kind: 'node', closedCount: 96 }, formatBytes)).toBe('96 items');
    expect(labelExtraShort({ kind: 'node', closedCount: 96 })).toBe('');
  });

  it('offers nothing for the two sentences that cannot lose a clause', () => {
    // ⚠️ A CLAIM RATHER THAN AN OMISSION, and both halves are argued at the
    // function. `largest Xcode.app 28.7 GB` without its name is "which thing?"
    // and without its number is "how big?" — a question, not a shorter answer.
    // `3 folders unreadable` without its noun is a bare number on a hatch.
    expect(
      labelExtraShort({ kind: 'smaller', closedCount: 9, closedLargestBytes: 5 }),
    ).toBe('');
    expect(labelExtraShort({ kind: 'hidden', closedCount: 9, closedLargestBytes: 5 })).toBe('');
  });

  it('says nothing on an ordinary tile, exactly where `labelExtra` does', () => {
    expect(labelExtraShort({ kind: 'node' })).toBe('');
    expect(labelExtraShort({ kind: 'node', closedCount: 0, closedLargestBytes: 5 })).toBe('');
    expect(labelExtra({ kind: 'node', closedCount: 0 }, formatBytes)).toBe('');
  });
});

describe('fitLongestOrDrop — the third line asks for a shorter spelling before it goes', () => {
  /** A measurer where every character is one unit wide. */
  const perChar = (text: string): number => text.length;

  it('takes the longest form that fits and never part of one', () => {
    const long = '213 items, none over 12.4 GB';
    const short = '213 items';
    expect(fitLongestOrDrop(perChar, [long, short], long.length)).toBe(long);
    expect(fitLongestOrDrop(perChar, [long, short], long.length - 1)).toBe(short);
    expect(fitLongestOrDrop(perChar, [long, short], short.length)).toBe(short);
    expect(fitLongestOrDrop(perChar, [long, short], short.length - 1)).toBe('');
    // ⚠️ THE LAST RESORT IS STILL `fitOrDrop`'S AND NOT `fitComposedName`'S: a
    // cut sentence is noise, and the third line is the one line this file has
    // always been willing to lose whole.
    expect(truncateToWidth(perChar, short, short.length - 1)).toBe('213 ite…');
    expect(fitLongestOrDrop(perChar, [long, short], short.length - 1)).toBe('');
  });

  it('skips holes, so a caller may pass a fixed-shape pair', () => {
    // Most tiles have exactly one spelling of their third line, and the pair
    // this is called with is refilled per tile rather than rebuilt.
    expect(fitLongestOrDrop(perChar, ['largest Xcode.app 28.7 GB', ''], 40)).toBe(
      'largest Xcode.app 28.7 GB',
    );
    expect(fitLongestOrDrop(perChar, ['largest Xcode.app 28.7 GB', ''], 10)).toBe('');
    expect(fitLongestOrDrop(perChar, ['', ''], 999)).toBe('');
    expect(fitLongestOrDrop(perChar, [], 999)).toBe('');
    // A hole in the MIDDLE is skipped too, not treated as the end of the ladder.
    expect(fitLongestOrDrop(perChar, ['aaaaa', '', 'aa'], 3)).toBe('aa');
  });

  it('agrees with `fitOrDrop` exactly when there is only one spelling', () => {
    // The generalisation must not change the answer for the two lines that did
    // not gain a second form.
    for (const width of [0, 5, 9, 20, 24, 25, 40]) {
      const one = 'largest Xcode.app 28.7 GB';
      expect(fitLongestOrDrop(perChar, [one, ''], width)).toBe(fitOrDrop(perChar, one, width));
    }
  });

  it('is what the drawn third line actually goes through', () => {
    // ⚠️ SOURCE-READ, BECAUSE THE ALTERNATIVE IS A GREEN TEST OVER A LINE THE
    // PAINT PATH DOES NOT CALL (Gotcha 17). The unit tests above prove the
    // function; this proves the label cache uses it, and that the old
    // single-string call is gone rather than sitting beside it.
    const src = strip(TREEMAP_SRC);
    expect(count(src, 'labelExtras[i] = fitLongestOrDrop(measureBase, extraForms, box.maxWidth)')).toBe(1);
    expect(count(src, "labelExtras[i] = fitOrDrop(")).toBe(0);
    // And the shorter spelling is composed once per MAP beside the longer one,
    // not per width — the same rule `extraTexts` is built under.
    expect(count(src, 'extraShortTexts[i] = labelExtraShort(cell)')).toBe(1);
  });

  it('recovers the closed-leaf line at a width the long form cannot reach', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE MEASUREMENT THAT MOTIVATED THIS, IN THE FACE THAT DRAWS IT.    │
    // │  The third line is `--font-num` at `LABEL_EXTRA_PX`, which advances    │
    // │  6.7320 px per character [verified: run 2026-08-23, headless Chrome    │
    // │  over the vendored woff2 AND the running app over CDP, agreeing to     │
    // │  the last bit — the twin of `renderer-gate.test.ts`'s                  │
    // │  `MONO_ADVANCE_PX`, whose box carries the instruments in full]. So     │
    // │  `213 items, none over 12.4 GB` needs 188.5px of TEXT width — a tile   │
    // │  about 204px wide once `padForDepth` has taken its inset — while       │
    // │  `213 items` needs 60.6px.                                             │
    // │                                                                       │
    // │  ⚠️ IT WAS 6.6226 (SF Mono, through `ui-monospace`) FOR FOUR PASSES,   │
    // │  and the suite-style pass put vendored Space Mono in front of the      │
    // │  stack — +1.65%, constant, both faces being fixed-advance. The two     │
    // │  WIDTHS above are re-derived at the new advance; the CENSUS below is   │
    // │  not, and may not be: a drawn/dropped count is a discrete re-choice    │
    // │  of the clause ladder per tile, so it was RE-RUN through this file's   │
    // │  own machinery at both advances `[verified: run 2026-08-23]`.          │
    // │                                                                       │
    // │  On the mock's own layout at Detail 3 that is the difference between   │
    // │  2 of 13 third lines drawn and 12 of 13 (904 x 689), 0 of 16 and       │
    // │  15 of 16 (1176 x 778), and 4 of 37 and 37 of 37 (1600 x 1000).        │
    // │                                                                       │
    // │  ⚠️ ONE NUMBER IN THAT LINE MOVED WITH THE FACE AND FIVE DID NOT, AND  │
    // │  THAT IS THE ARGUMENT FOR RE-RUNNING RATHER THAN SCALING, MADE OUT     │
    // │  LOUD. At SF Mono the third box read `5 of 37`; one tile's sentence    │
    // │  no longer clears its interior at the 1.65% wider face, so it reads    │
    // │  `4 of 37` — while the two smaller boxes are unchanged and the         │
    // │  post-fix column is 12/15/37 either way. A uniform 1.65% would have    │
    // │  predicted a uniform effect, and the effect is one tile at one box     │
    // │  `[verified: run 2026-08-23, this file's `labelBox`/`labelExtra`/      │
    // │  `fitOrDrop` replay at both advances; the SF Mono column reproduced    │
    // │  the 2026-08-18 record exactly, which is what licenses the new one]`.  │
    // │                                                                       │
    // │  ⚠️⚠️ NEGATIVE CONTROL, AND IT CAME BACK GREEN, WHICH IS RECORDED       │
    // │  RATHER THAN QUIETLY ACCEPTED (Gotcha 19). Perturbing `MONO_ADVANCE`   │
    // │  by ONE digit — 6.7320 to 6.7321, one occurrence counted, sha256       │
    // │  confirmed changed — turns NOTHING in this file red. The constant is   │
    // │  not unspent, but it is a BRACKET rather than an equality: the         │
    // │  assertions below hold for any advance in roughly 6.714 to 6.778, and  │
    // │  the retired 6.6226 IS outside it — putting it back reddens            │
    // │  `mono(long) > 188` `[verified: run 2026-08-23]`. So this pin catches  │
    // │  a face swap and will not catch a drift. `renderer-gate.test.ts`'s     │
    // │  `calibrates` is the equality; this one is the behaviour around it.    │
    // └───────────────────────────────────────────────────────────────────────┘
    const MONO_ADVANCE = 6.7320;
    const mono = (text: string): number => text.length * MONO_ADVANCE;
    const cell = { kind: 'node', closedCount: 213, closedLargestBytes: 12_400_000_000 };
    const long = labelExtra(cell, formatBytes);
    const short = labelExtraShort(cell);
    expect(long).toBe('213 items, none over 12.4 GB');
    expect(short).toBe('213 items');
    // ⚠️ BOTH BOUNDS MOVED WITH THE FACE, AND THE SECOND ONE WOULD HAVE GONE
    // RED. `213 items` is 9 characters: 59.60px at SF Mono, 60.59px at Space
    // Mono — so `toBeLessThan(60)` was a true statement about a retired face
    // and a false one about the shipped one. The only assertion in either file
    // that the swap broke outright, and it is the cheap kind: a bound that
    // brackets a measurement rather than a bound that states a rule.
    expect(mono(long)).toBeGreaterThan(188);
    expect(mono(short)).toBeLessThan(61);

    // A tile 130px of text wide: the sentence cannot fit and the count can.
    expect(fitOrDrop(mono, long, 130)).toBe('');
    expect(fitLongestOrDrop(mono, [long, short], 130)).toBe(short);
    // And nothing changed at a width that always fit.
    expect(fitLongestOrDrop(mono, [long, short], 200)).toBe(long);
    // Nor at a width neither reaches — silence is still the floor.
    expect(fitLongestOrDrop(mono, [long, short], 50)).toBe('');
  });
});

describe('labelAction — the route the docked band used to carry', () => {
  it('offers `Grant access` on hidden space when folders were refused', () => {
    expect(labelAction({ kind: 'hidden' }, 3, false)).toBe('Grant access');
    expect(labelAction({ kind: 'hidden' }, 3, false)).toBe(GRANT_ACCESS_LINE);
  });

  it('withholds it when the permission is already granted', () => {
    // Folders can be refused with Full Disk Access granted, and `Grant access`
    // would then be the wrong verb on a route that would not help.
    expect(labelAction({ kind: 'hidden' }, 3, true)).toBe('');
  });

  it('treats UNMEASURED as not granted, like the Settings panel does', () => {
    // `lib/fda-copy.ts`'s `fdaSteps` offers the same `open-fda-settings` token
    // in both the `denied` and the `unmeasured` state: "we have not looked" is
    // not a reason to withhold a route from somebody whose folders were
    // demonstrably refused. The view passes `state.fda?.granted === true`, so
    // an unmeasured probe arrives here as `false`.
    expect(labelAction({ kind: 'hidden' }, 3, false)).toBe(GRANT_ACCESS_LINE);
  });

  it('withholds it with nothing refused, and on every other kind', () => {
    expect(labelAction({ kind: 'hidden' }, 0, false)).toBe('');
    expect(labelAction({ kind: 'node' }, 3, false)).toBe('');
    expect(labelAction({ kind: 'smaller' }, 3, false)).toBe('');
  });

  it('is the SAME predicate the click is gated on, which is the whole point', () => {
    // ⚠️ THE TILE IS THE LINK: there is no DOM inside a canvas, so "does it say
    // `Grant access`" and "does clicking it open System Settings" are two
    // readings of one fact. Two copies of the condition is how a rectangle comes
    // to advertise a route it does not have — or, worse, to open System Settings
    // with no invitation printed on it.
    for (const denied of [0, 1, 3]) {
      for (const granted of [false, true]) {
        expect(labelAction({ kind: 'hidden' }, denied, granted) !== '').toBe(
          offersGrantAccess(denied, granted),
        );
      }
    }
  });

  it('never asks a fold for a closed count, nor a node for a fold’s largest', () => {
    // The two fields belong to two different kinds by the wire's own rule, and
    // the branches are ordered — asserted rather than assumed.
    expect(labelExtra({ kind: 'smaller', closedCount: 50 }, formatBytes)).toBe('');
    expect(
      labelExtra({ kind: 'node', foldLargestName: 'a', foldLargestBytes: 1 }, formatBytes),
    ).toBe('');
  });
});

describe('the size line', () => {
  /** A measurer where every character is one unit wide. */
  const perChar = (text: string): number => text.length;

  it('prints the folded bytes on a fold and the cell’s own bytes elsewhere', () => {
    expect(
      sizeLineBytes({ kind: 'smaller', foldedCount: 9, foldedBytes: 100, sizeBytes: 100 }),
    ).toBe(100);
    expect(sizeLineBytes({ kind: 'node', foldedCount: 0, foldedBytes: 0, sizeBytes: 4096 })).toBe(
      4096,
    );
    // A degenerate fold falls through to its own size, which is the same number.
    expect(
      sizeLineBytes({ kind: 'smaller', foldedCount: 0, foldedBytes: 0, sizeBytes: 77 }),
    ).toBe(77);
  });

  it('is DROPPED rather than cut when it will not fit', () => {
    // ⚠️ THE OPPOSITE OF WHAT THE NAME LINE DOES, AND THE ASYMMETRY IS THE
    // POINT. `Application Sup…` is still the folder you were looking for;
    // `1.2…` is a number wrong by three orders of magnitude, on a product whose
    // whole claim is about numbers.
    expect(sizeLineText(perChar, '888.8 GB', 8)).toBe('888.8 GB');
    expect(sizeLineText(perChar, '888.8 GB', 7)).toBe('');
    expect(sizeLineText(perChar, '888.8 GB', 0)).toBe('');
    expect(sizeLineText(perChar, '', 100)).toBe('');
    // What it must NOT do, spelled out: the other function would have cut it.
    expect(truncateToWidth(perChar, '888.8 GB', 4)).toBe('888…');
    expect(sizeLineText(perChar, '888.8 GB', 4)).toBe('');
  });

  it('is `fitOrDrop`, which the THIRD line now shares for its own reason', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THREE LINES, THREE RULES. The name ELLIPSISES because a cut name   │
    // │  still identifies its tile. The size DROPS because a cut number is a   │
    // │  wrong number. The extra now DROPS TOO, and for a different reason:    │
    // │  a cut sentence is not wrong, it is NOISE. The shipped build printed   │
    // │  seven of them — `372 items, none ov…`, `1,438 items, non…`, `753      │
    // │  items, no…`, `69 items, n…`, `12 items, no…` — every one a row of     │
    // │  grey text saying nothing a reader can use, and across the map that    │
    // │  is most of why the build read busier than the mock at the same        │
    // │  information content.                                                  │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(sizeLineText(perChar, '256 GB', 4)).toBe(fitOrDrop(perChar, '256 GB', 4));

    const sentence = '372 items, none over 4.2 MB';
    expect(fitOrDrop(perChar, sentence, sentence.length)).toBe(sentence);
    expect(fitOrDrop(perChar, sentence, sentence.length - 1)).toBe('');
    expect(fitOrDrop(perChar, sentence, 20)).toBe('');
    // What it must NOT do any more, spelled out with the shipped string.
    expect(truncateToWidth(perChar, sentence, 20)).toBe('372 items, none ove…');
  });
});

// --- the elisions ------------------------------------------------------------

describe('middleElide', () => {
  /** A measurer where every character is one unit wide. */
  const perChar = (text: string): number => text.length;

  it('leaves a string that fits alone', () => {
    expect(middleElide(perChar, 'Photos', 6)).toBe('Photos');
    expect(middleElide(perChar, 'Photos', 60)).toBe('Photos');
  });

  it('keeps BOTH ends, which is the whole reason it exists', () => {
    // A file name ends in an extension and a chain ends in its innermost link.
    // Cutting from one end throws away the half that says what the thing is.
    expect(middleElide(perChar, 'abcdefghij', 5)).toBe('ab…ij');
    expect(truncateToWidth(perChar, 'abcdefghij', 5)).toBe('abcd…');
  });

  it('favours the HEAD when the budget is odd', () => {
    // Where a name begins to differ from its siblings is usually the front.
    expect(middleElide(perChar, 'abcdefghij', 4)).toBe('ab…j');
    expect(middleElide(perChar, 'abcdefghij', 6)).toBe('abc…ij');
  });

  it('degrades to a bare ellipsis and then to silence', () => {
    expect(middleElide(perChar, 'abcdefghij', 1)).toBe('…');
    // A tile too narrow for even the ellipsis says nothing rather than printing
    // a lone mark nobody can act on.
    expect(middleElide(perChar, 'abcdefghij', 0.5)).toBe('');
    expect(middleElide(perChar, 'abcdefghij', 0)).toBe('');
    expect(middleElide(perChar, 'abcdefghij', -5)).toBe('');
    expect(middleElide(perChar, '', 100)).toBe('');
  });

  it('never returns something wider than it was asked for', () => {
    // The property the binary search exists to guarantee, over every budget.
    const text = 'Application Support › Containers › group.com.example';
    for (let width = 0; width <= text.length + 2; width += 1) {
      expect(perChar(middleElide(perChar, text, width))).toBeLessThanOrEqual(Math.max(0, width));
    }
  });

  it('never splits a surrogate pair, at EITHER end', () => {
    // ⚠️ TWO GUARDS WHERE `truncateToWidth` NEEDS ONE. A head that stops on a
    // high surrogate and a tail that starts on a low one are two different ways
    // to halve a pair, and a middle elision makes both reachable on the same
    // string. Each renders as a replacement character.
    //
    // Four astral characters, two UTF-16 units each.
    const astral = '\u{1F600}\u{1F601}\u{1F602}\u{1F603}';
    expect(astral.length).toBe(8);
    for (let width = 0; width <= 10; width += 1) {
      const out = middleElide(perChar, astral, width);
      for (let i = 0; i < out.length; i += 1) {
        const code = out.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff) {
          // A high surrogate must be followed by its low half.
          const next = i + 1 < out.length ? out.charCodeAt(i + 1) : 0;
          expect(next >= 0xdc00 && next <= 0xdfff, `lone high at ${i} in ${JSON.stringify(out)}`).toBe(true);
        }
        if (code >= 0xdc00 && code <= 0xdfff) {
          const prev = i > 0 ? out.charCodeAt(i - 1) : 0;
          expect(prev >= 0xd800 && prev <= 0xdbff, `lone low at ${i} in ${JSON.stringify(out)}`).toBe(true);
        }
      }
    }
  });

  it('always contains the ellipsis once it has had to cut', () => {
    expect(middleElide(perChar, 'abcdefghij', 9)).toContain(ELLIPSIS);
    expect(middleElide(perChar, 'abcdefghij', 10)).not.toContain(ELLIPSIS);
  });
});

describe('fitComposedName — a sentence is shortened, a name is elided', () => {
  /** A measurer where every character is one unit wide. */
  const perChar = (text: string): number => text.length;

  it('prints every clause when they fit', () => {
    expect(fitComposedName(perChar, 'hidden space', ['148.6 GB', '12 folders unreadable'], [], 100))
      .toBe('hidden space · 148.6 GB · 12 folders unreadable');
  });

  it('drops clauses from the END, in the tile’s own row order', () => {
    // Name, then size, then detail — the order every other tile prints, so a
    // reader can predict what a narrower tile will have dropped.
    const clauses = ['148.6 GB', '12 folders unreadable'];
    expect(fitComposedName(perChar, 'hidden space', clauses, [], 30)).toBe(
      'hidden space · 148.6 GB',
    );
    expect(fitComposedName(perChar, 'hidden space', clauses, [], 20)).toBe('hidden space');
  });

  it('skips an empty clause rather than printing a bare separator', () => {
    // `deniedFoldersLine` is `''` when no refusal explains the shortfall —
    // hidden space on a fully-permitted disk — and a hanging ` · ` would be the
    // omission rule broken in the one place a user would read it as a bug.
    expect(fitComposedName(perChar, 'hidden space', ['148.6 GB', ''], [], 100)).toBe(
      'hidden space · 148.6 GB',
    );
    expect(fitComposedName(perChar, 'hidden space', ['', ''], [], 100)).toBe('hidden space');
  });

  it('takes the composer’s SHORTER spelling before it cuts anything', () => {
    // The fold's two forms: `foldContextTitle` tells two folds apart on an
    // exploded root, `foldTitle` is the same fold without the clause it cannot
    // afford. Both are `lib/scan-copy.ts`'s words.
    expect(
      fitComposedName(perChar, '108 smaller items in Users', [], ['108 smaller items'], 20),
    ).toBe('108 smaller items');
  });

  it('walks EVERY shorter spelling before it gives up', () => {
    // ⚠️ THE RUNG THAT WAS MISSING, AND THE DEFECT IT LET THROUGH. A plain
    // fold's head and its only fallback were the same string, so the ladder had
    // one real rung and the last resort fired on an ordinary tile: the shipped
    // build drew `108 small…` [verified: launching]. With the fold's own shorter
    // spelling standing on rung 4, a 16-unit tile says something true.
    const alts = ['108 smaller'];
    expect(fitComposedName(perChar, '108 smaller items', [], alts, 17)).toBe('108 smaller items');
    expect(fitComposedName(perChar, '108 smaller items', [], alts, 16)).toBe('108 smaller');
    // And nothing on the ladder is ever an ellipsis, at any width at all.
    for (let width = 0; width <= 30; width += 1) {
      expect(fitComposedName(perChar, '108 smaller items', [], alts, width)).not.toContain(
        ELLIPSIS,
      );
    }
  });

  it('DROPS rather than truncating once no whole spelling fits', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ RUNG 5 USED TO CUT, AND IT BECAME REACHABLE THE MOMENT `+108`     │
    // │  LEFT. `foldTitleTiny` fit anywhere, so while it was the bottom rung   │
    // │  the ladder never ran out on a fold. Pin 14 deletes it; without a      │
    // │  drop here an 88-100px fold would print `65 smal…` — the exact defect  │
    // │  this function exists to end, arriving through its own floor.          │
    // │                                                                       │
    // │  ⚠️ AND EVERY CALLER IS A SYNTHETIC TILE. `ensureLabel` sends          │
    // │  `kind === 'node'` to `middleElide`/`truncateToWidth` one branch up,   │
    // │  so the "a tile with no name has nothing to say" argument this rung    │
    // │  was written on is about tiles that never come through here. A         │
    // │  synthetic keeps its dot lattice or its hatch and, in the two-line     │
    // │  modes, its size line.                                                 │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(fitComposedName(perChar, '108 smaller items', [], [], 10)).toBe('');
    expect(fitComposedName(perChar, '108 smaller items', [], ['108 smaller'], 10)).toBe('');
    // What it must NOT do any more, spelled out with both shipped spellings.
    expect(truncateToWidth(perChar, '108 smaller items', 10)).toBe('108 small…');
    expect(truncateToWidth(perChar, '108 smaller', 10)).toBe('108 small…');
    expect(middleElide(perChar, '108 smaller items', 10)).toBe('108 s…tems');
  });

  it('says nothing at all rather than a lone ellipsis', () => {
    expect(fitComposedName(perChar, '108 smaller items', [], [], 0.5)).toBe('');
    expect(fitComposedName(perChar, '', [], [], 100)).toBe('');
  });

  it('never returns something wider than it was asked for', () => {
    const clauses = ['148.6 GB', '12 folders unreadable'];
    for (let width = 0; width <= 60; width += 1) {
      const out = fitComposedName(perChar, 'hidden space', clauses, [], width);
      expect(perChar(out)).toBeLessThanOrEqual(Math.max(0, width));
    }
  });
});

describe('altLeafNames — the fold’s shorter spellings, and nobody else’s', () => {
  it('drops the context clause first when the fold carries one', () => {
    const cell = { kind: 'smaller', foldedCount: 108, contextName: 'Users' };
    expect(displayName({ ...cell, name: '' })).toBe('108 smaller items in Users');
    expect(altLeafNames(cell)).toEqual(['108 smaller items', '108 smaller']);
  });

  it('still has a ladder when there is no context clause to drop', () => {
    // ⚠️ THE CASE THAT HAD NOTHING. Every fold on every map that does not
    // explode lands here, and until the two shorter spellings existed this
    // returned one string identical to the head — a ladder whose only rung was
    // the floor, which is why `108 small…` reached a real tile.
    expect(altLeafNames({ kind: 'smaller', foldedCount: 108 })).toEqual(['108 smaller']);
    expect(altLeafNames({ kind: 'smaller', foldedCount: 108, contextName: '  ' }))
      .toEqual(['108 smaller']);
    // ⚠️ AND THE LADDER IS TWO RUNGS SHORT OF WHAT IT WAS: `+108` was the third
    // and pin 14 deleted it. Nothing on any rung carries a `+`, at any count.
    for (const n of [1, 65, 108, 1204]) {
      for (const alt of altLeafNames({ kind: 'smaller', foldedCount: n })) {
        expect(alt.startsWith('+')).toBe(false);
      }
    }
  });

  it('never repeats the head as a rung', () => {
    // A rung identical to the one above it costs a measurement to learn what the
    // previous rung already proved.
    for (const cell of [
      { kind: 'smaller', foldedCount: 108 },
      { kind: 'smaller', foldedCount: 1 },
      { kind: 'smaller', foldedCount: 108, contextName: 'Users' },
    ]) {
      const head = displayName({ ...cell, name: '' });
      expect(altLeafNames(cell)).not.toContain(head);
    }
  });

  it('gives the residual a shorter noun and NO count form', () => {
    // `+0` is not a narrower spelling of `unattributed remainder`, it is a false
    // statement about a tile that swallowed no item at all.
    expect(altLeafNames({ kind: 'smaller', foldedCount: 0 })).toEqual(['remainder']);
  });

  it('offers nothing for a node or for hidden space', () => {
    // A node's label is a user's file name: this app did not write it and may
    // not rewrite it. Hidden space has one name and grows CLAUSES instead.
    expect(altLeafNames({ kind: 'node', foldedCount: 0 })).toEqual([]);
    expect(altLeafNames({ kind: 'hidden', foldedCount: 0 })).toEqual([]);
  });
});

describe('foldsLinesIntoName — the one tile whose lines can move', () => {
  it('is hidden space, and nothing else', () => {
    // ⚠️ THE HIDDEN TILE MEASURED 76.9 x 250.9px ON THE WINDOW LAUNCH QA RAN
    // `[verified: launching 2026-08-17]`: under `LABEL_MIN_WIDTH` and over
    // `LABEL_MIN_HEIGHT_ROT`, so `'rot-name'` — ONE line, and the four lines the
    // design review gave it collapsed to the word `hidden space`.
    //
    // ⚠️ IT USED TO SAY "AT THE SHIPPED VIEWPORT", AND THAT PHRASE MEANS
    // DIFFERENT BOXES IN DIFFERENT RECORDS (ruling 33). In this repo's test
    // fixtures it is a 1600x1000 DRAWABLE box, which needs roughly a 1968x1203
    // window; at an actual 1600x1000 window the map draws 46 cells
    // `[verified: run]`. A number that reads as "the shipped viewport" and means
    // something else is the shape of every defect in Gotcha 14, so this row now
    // says which box it is about: one window, one launch, one measurement.
    expect(engineLabelMode(76.9, 250.9)).toBe('rot-name');
    expect(labelBox(0, 0, 76.9, 250.9, 'rot-name', 0, enginePadForDepth(1))?.showSize).toBe(false);

    expect(foldsLinesIntoName({ kind: 'hidden' })).toBe(true);
    // A fold has a third line of its own and a node has a file name; neither is
    // this app's sentence to re-compose.
    expect(foldsLinesIntoName({ kind: 'smaller' })).toBe(false);
    expect(foldsLinesIntoName({ kind: 'node' })).toBe(false);
  });
});

// --- the label ---------------------------------------------------------------

describe('labelBox', () => {
  const PAD1 = enginePadForDepth(1);

  it('says nothing when the tile says nothing', () => {
    expect(labelBox(0, 0, 200, 100, 'none', 0, PAD1)).toBeNull();
  });

  it('places two lines inside the header the LAYOUT reserved', () => {
    // The engine's own constants, injected — never respelled here. A renderer
    // that decided its own header would paint over the first row of children.
    const header = engineHeaderHeight('name-size');
    const box = labelBox(100, 200, 300, 400, 'name-size', header, PAD1);
    expect(box).not.toBeNull();
    expect(box?.nameX).toBe(100 + TILE_PAD_D1);
    expect(box?.nameY).toBe(200 + LABEL_PAD_TOP);
    expect(box?.sizeY).toBe(200 + LABEL_PAD_TOP + LABEL_NAME_LINE_H);
    expect(box?.maxWidth).toBe(300 - TILE_PAD_D1 * 2);
    expect(box?.namePx).toBe(LABEL_NAME_PX);
    expect(box?.showSize).toBe(true);
    expect(box?.showPrefix).toBe(false);
    // The whole label fits: the size line's bottom is inside the strip.
    expect((box?.sizeY ?? 0) + LABEL_SIZE_PX).toBeLessThanOrEqual(200 + header);
  });

  it('stacks three lines in the prefix mode, prefix at the top', () => {
    const header = engineHeaderHeight('prefix-name-size');
    const box = labelBox(0, 0, 300, 400, 'prefix-name-size', header, PAD1);
    expect(box?.showPrefix).toBe(true);
    expect(box?.prefixY).toBe(LABEL_PAD_TOP);
    expect(box?.nameY).toBe(LABEL_PAD_TOP + LABEL_PREFIX_LINE_H);
    expect(box?.sizeY).toBe(LABEL_PAD_TOP + LABEL_PREFIX_LINE_H + LABEL_NAME_LINE_H);
    // All three inside the 56px strip the layout set aside for them.
    expect((box?.prefixY ?? 0) + LABEL_PREFIX_PX).toBeLessThanOrEqual(header);
    expect((box?.nameY ?? 0) + LABEL_NAME_PX).toBeLessThanOrEqual(header);
    expect((box?.sizeY ?? 0) + LABEL_SIZE_PX).toBeLessThanOrEqual(header);
  });

  it('draws the compact mode at the ENGINE’s type size, centred in its strip', () => {
    // ⚠️ 13, NOT 15, AND THE ENGINE OWNS THE NUMBER. `HEADER_HEIGHT_NAME` is 20
    // and a 15px line at a 6px pad needs 21 — one pixel short on every named
    // tile in the map. Centred, a 13px line sits at 3 or 4 rather than clinging
    // to the top of a strip a reader sees as the whole tile.
    const header = engineHeaderHeight('name');
    const box = labelBox(0, 50, 60, 20, 'name', header, PAD1, true);
    expect(box?.namePx).toBe(LABEL_NAME_PX_COMPACT);
    expect(box?.nameY).toBe(50 + Math.round((header - LABEL_NAME_PX_COMPACT) / 2));
    expect((box?.nameY ?? 0) + LABEL_NAME_PX_COMPACT).toBeLessThanOrEqual(50 + header);
    expect(box?.showSize).toBe(false);
    expect(box?.showExtra).toBe(false);
  });

  it('turns the name on its side on a tall sliver, and reserves nothing', () => {
    // ⚠️ THE ENGINE RESERVES NO HEADER FOR THIS MODE — the children get the full
    // box — so the rotated name is drawn OVER the first child's edge. Ruled
    // rather than accidental: a tile this narrow has no interior worth
    // protecting, and the alternative is a tall column of the map that says
    // nothing at all.
    expect(engineHeaderHeight('rot-name')).toBe(0);
    const box = labelBox(10, 20, LABEL_MIN_WIDTH_ROT, 200, 'rot-name', 0, PAD1);
    expect(box?.mode).toBe('rot-name');
    // Centred in the strip, with `LABEL_ROT_PAD` as the floor rather than as the
    // position — see the constant. At 40px wide that is 10 + (40 - 11) / 2.
    expect(box?.nameX).toBe(10 + Math.round((LABEL_MIN_WIDTH_ROT - LABEL_ROT_PX) / 2));
    expect(box?.rotBaseY).toBe(20 + 200 - LABEL_ROT_PAD);
    // ⚠️ THE BUDGET IS THE TILE'S HEIGHT, NOT ITS WIDTH, because the line runs
    // down the tile. Measuring against the width would let a narrow sliver print
    // two characters of a name it has 194px of room for.
    expect(box?.maxWidth).toBe(200 - LABEL_ROT_PAD * 2);
    expect(box?.namePx).toBe(LABEL_ROT_PX);
    expect(box?.showSize).toBe(false);
  });

  it('keeps the rotated glyph box inside a tile at the narrowest legal width', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE INEQUALITY THAT WAS FALSE FOR A WHOLE BRANCH, ASSERTED. The     │
    // │  renderer needs the pad on BOTH sides of the glyph box — 3 + 11 + 3 =   │
    // │  17 — and `LABEL_MIN_WIDTH_ROT` was 16, so every rotated name on the    │
    // │  map was drawn one pixel wider than the strip it ran down and clipped.  │
    // │  The engine's constant is the authority; `ROT_NAME_MIN_WIDTH` is this   │
    // │  file's requirement, and this is the comparison that keeps them honest  │
    // │  rather than a second 40 written down here.                             │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(ROT_NAME_MIN_WIDTH).toBe(LABEL_ROT_PAD * 2 + LABEL_ROT_PX);
    expect(ROT_NAME_MIN_WIDTH).toBeLessThanOrEqual(LABEL_MIN_WIDTH_ROT);
    // The engine's gate equals its short-edge floor deliberately, so that any
    // tile narrow enough to be silent is narrow enough that only a synthetic
    // can be there. If that pair ever parts, the renderer's floor still binds.
    expect(LABEL_MIN_WIDTH_ROT).toBe(SLIVER_MIN_PX);
  });

  it('draws NOTHING rather than a clipped stub below its own floor', () => {
    // Unreachable while the engine's gate is at or above `ROT_NAME_MIN_WIDTH`,
    // and that is the point of asserting it: the day somebody lowers the gate,
    // the map goes quiet on those tiles instead of printing an 11px glyph into
    // 10px of space. Same ruling as `LABEL_MIN_WIDTH_NAME`'s 40 -> 88.
    expect(labelBox(0, 0, ROT_NAME_MIN_WIDTH - 1, 200, 'rot-name', 0, PAD1)).toBeNull();
    expect(labelBox(0, 0, ROT_NAME_MIN_WIDTH, 200, 'rot-name', 0, PAD1)).not.toBeNull();
    // And at the floor exactly, the pad is what keeps it off both edges.
    expect(labelBox(0, 0, ROT_NAME_MIN_WIDTH, 200, 'rot-name', 0, PAD1)?.nameX).toBe(
      LABEL_ROT_PAD,
    );
  });

  it('caps a CONTAINER at the header and lets a LEAF use its whole height', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE RULE THAT PAYS FOR THE THIRD LINE. The header exists to        │
    // │  protect CHILDREN, and a leaf has none — a fold is never laid into, a  │
    // │  file has nothing inside it, and a closed folder is one the layout      │
    // │  stopped at. There is nothing to paint over, so the fold's `largest …` │
    // │  line and the closed tile's `{n} items` line fit where the header      │
    // │  alone would refuse them.                                             │
    // └───────────────────────────────────────────────────────────────────────┘
    const header = engineHeaderHeight('name-size');
    const container = labelBox(0, 0, 300, 400, 'name-size', header, PAD1, false);
    const leaf = labelBox(0, 0, 300, 400, 'name-size', header, PAD1, true);
    expect(container?.showExtra).toBe(false);
    expect(leaf?.showExtra).toBe(true);
    // And the container's cap is exactly the strip, not the tile.
    expect((container?.sizeY ?? 0) + LABEL_SIZE_PX).toBeLessThanOrEqual(header);
  });

  it('refuses a leaf the third line when its own height cannot hold it', () => {
    const header = engineHeaderHeight('name-size');
    const need = LABEL_PAD_TOP + LABEL_NAME_LINE_H + LABEL_SIZE_LINE_H + LABEL_EXTRA_PX;
    expect(labelBox(0, 0, 300, need, 'name-size', header, PAD1, true)?.showExtra).toBe(true);
    expect(labelBox(0, 0, 300, need - 1, 'name-size', header, PAD1, true)?.showExtra).toBe(false);
    // The mode's own threshold is BELOW that, so the narrow band exists and is
    // the honest answer rather than a bug: a 48px leaf gets two lines.
    expect(need).toBeGreaterThan(LABEL_MIN_HEIGHT_NAME_SIZE);
  });

  it('gives a prefix-mode LEAF all four lines, because its threshold already pays', () => {
    const header = engineHeaderHeight('prefix-name-size');
    const box = labelBox(0, 0, 300, LABEL_MIN_HEIGHT_PREFIX, 'prefix-name-size', header, PAD1, true);
    expect(box?.showPrefix).toBe(true);
    expect(box?.showSize).toBe(true);
    expect(box?.showExtra).toBe(true);
    expect((box?.extraY ?? 0) + LABEL_EXTRA_PX).toBeLessThanOrEqual(LABEL_MIN_HEIGHT_PREFIX);
  });

  it('drops the size line when neither the header nor the tile can hold it', () => {
    const box = labelBox(0, 0, 300, 20, 'name', engineHeaderHeight('name'), enginePadForDepth(3));
    expect(box?.showSize).toBe(false);
  });

  it('finds a FIFTH row for the hidden tile’s route, and only when it fits', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE ROW THE DOCKED BAND BECAME. `hidden space` / `30.1 GB` / `3    │
    // │  folders unreadable` / `Grant access` — four lines on the one tile     │
    // │  that carries a call to action, because there is no DOM inside a       │
    // │  canvas to put a button in. Hidden space is always a LEAF, so its cap  │
    // │  is its own height rather than a header strip.                         │
    // │                                                                       │
    // │  ⚠️ AND NO TILE CARRIES BOTH A PREFIX AND AN ACTION: a prefix belongs  │
    // │  to a read-through `'node'` and the action to `'hidden'`, so five      │
    // │  declared rows are at most four drawn.                                │
    // └───────────────────────────────────────────────────────────────────────┘
    const header = engineHeaderHeight('name-size');
    const need =
      LABEL_PAD_TOP + LABEL_NAME_LINE_H + LABEL_SIZE_LINE_H * 2 + LABEL_EXTRA_PX;
    const box = labelBox(0, 0, 300, need, 'name-size', header, PAD1, true);
    expect(box?.showExtra).toBe(true);
    expect(box?.showAction).toBe(true);
    expect(box?.actionY).toBe((box?.extraY ?? 0) + LABEL_SIZE_LINE_H);
    expect((box?.actionY ?? 0) + LABEL_EXTRA_PX).toBeLessThanOrEqual(need);

    // One pixel short and the route is simply not offered on the canvas. ⌘,
    // still opens the Settings panel that carries the same token.
    expect(labelBox(0, 0, 300, need - 1, 'name-size', header, PAD1, true)?.showAction).toBe(false);
  });

  it('never offers the fifth row without the fourth, nor to a CONTAINER', () => {
    const header = engineHeaderHeight('name-size');
    // A container is capped at the header, so it has neither.
    const container = labelBox(0, 0, 300, 400, 'name-size', header, PAD1, false);
    expect(container?.showExtra).toBe(false);
    expect(container?.showAction).toBe(false);
    // And the ordering holds across every mode and height the box can produce.
    for (const mode of ['none', 'rot-name', 'name', 'name-size', 'prefix-name-size'] as const) {
      for (let h = 0; h <= 220; h += 7) {
        for (const isLeaf of [false, true]) {
          const b = labelBox(0, 0, 300, h, mode, engineHeaderHeight(mode), PAD1, isLeaf);
          if (b === null) continue;
          if (b.showAction) expect(b.showExtra, `${mode} h=${h}`).toBe(true);
          if (b.showExtra) expect(b.showSize, `${mode} h=${h}`).toBe(true);
        }
      }
    }
  });

  it('fits the name strip at the exact threshold the engine labels at', () => {
    // The tightest legal case: a tile exactly `LABEL_MIN_WIDTH_NAME` x
    // `LABEL_MIN_HEIGHT_NAME`, which is the size at which the design review's
    // process note promises nothing drawn is silent.
    const mode = engineLabelMode(LABEL_MIN_WIDTH_NAME, LABEL_MIN_HEIGHT_NAME);
    expect(mode).toBe('name');
    const box = labelBox(
      0,
      0,
      LABEL_MIN_WIDTH_NAME,
      LABEL_MIN_HEIGHT_NAME,
      mode,
      engineHeaderHeight(mode),
      enginePadForDepth(4),
    );
    expect(box).not.toBeNull();
    expect(box?.maxWidth).toBeGreaterThan(0);

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE ARITHMETIC IS PER MODE, AND THIS ASSERTION USED TO BE FALSE.  │
    // │                                                                      │
    // │  It read `LABEL_PAD_TOP + 15 <= HEADER_HEIGHT_NAME` — 21 against 20,  │
    // │  one pixel short on every named tile in the map — and it went red the │
    // │  moment the engine dropped `LABEL_MIN_HEIGHT_NAME` from 32 to 20 to   │
    // │  make a 40x20 tile speak. The ORCHESTRATOR RULING is that the fix is  │
    // │  the type size and not the threshold: the `'name'` mode draws at      │
    // │  `LABEL_NAME_PX_COMPACT`, which the ENGINE owns because the constraint│
    // │  is the engine's strip. Relaxing this to `< 21` instead would have    │
    // │  kept a green test over a label with its descenders clipped.          │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(LABEL_PAD_TOP + LABEL_NAME_PX_COMPACT).toBeLessThanOrEqual(HEADER_HEIGHT_NAME);
    // And the roomier strips hold the full-size line, which is why only the
    // compact mode steps down.
    expect(LABEL_PAD_TOP + LABEL_NAME_PX).toBeLessThanOrEqual(HEADER_HEIGHT_NAME_SIZE);
    expect(LABEL_PAD_TOP + LABEL_NAME_PX).toBeLessThanOrEqual(HEADER_HEIGHT_PREFIX);

    // ⚠️⚠️ AND THE SAME ARITHMETIC AGAINST THE TOKEN, WHICH IS THE HALF THE
    // ENUMERATION CANNOT COVER. `--tm-label-size` sizes the glyphs a tile
    // actually gets; `HEADER_HEIGHT_NAME_SIZE` is an ENGINE constant in a
    // package with no stylesheet, so `labelBox` lays out against 15 whatever the
    // token says. The enumeration pins the two to each other and this pins the
    // TOKEN to the strip — so a retune upward is a red suite here rather than a
    // clipped descender on every labelled tile.
    expect(LABEL_PAD_TOP + PALETTE.labelSize).toBeLessThanOrEqual(HEADER_HEIGHT_NAME_SIZE);
  });

  it('paints the name at the TOKEN’s size and weight, not at a literal', () => {
    // ⚠️ BOTH TOKENS WERE DECLARED AND UNREAD FOR THE WHOLE REDESIGN BRANCH.
    // The face string is where they now arrive, and the negative half is what
    // makes this an assertion rather than a coincidence: a palette carrying a
    // DIFFERENT size and weight must produce a different face.
    const fonts = labelFonts('ui', 'mono', PALETTE.labelSize, PALETTE.labelWeight);
    expect(fonts.name).toBe(`${PALETTE.labelWeight} ${PALETTE.labelSize}px ui`);
    expect(labelFonts('ui', 'mono', 21, 800).name).toBe('800 21px ui');
    // ⚠️ THE COMPACT FACE DOES NOT FOLLOW THE TOKEN'S SIZE AND THAT IS THE
    // ENGINE'S CONSTRAINT, NOT AN OVERSIGHT: `HEADER_HEIGHT_NAME` reserves 20px
    // and `6 + 13 = 19` is what fits inside it. It DOES follow the weight,
    // because a semibold is one decision across the canvas.
    expect(labelFonts('ui', 'mono', 21, 800).nameCompact).toBe(
      `800 ${LABEL_NAME_PX_COMPACT}px ui`,
    );
    expect(fonts.action.startsWith(`${PALETTE.labelWeight} `)).toBe(true);
    expect(fonts.rot.startsWith(`${PALETTE.labelWeight} `)).toBe(true);
  });

  it('sets the PREFIX in the mono face, because a chain of folders is a path', () => {
    // ⚠️ THE ONE QUIET LINE THAT IS NOT UI TEXT, AND IT WAS IN THE UI FACE FOR
    // THE WHOLE BRANCH. `tokens.css`'s voice-of-type paragraph gives
    // `--font-num` "every byte count, percentage, item count, PATH, date, tile
    // size line" — and `… › models › sample-community ›` is a path written in
    // this product's own punctuation. It sat in `--font-ui` while the size line
    // directly under it was already mono.
    const fonts = labelFonts('ui', 'mono', PALETTE.labelSize, PALETTE.labelWeight);
    expect(fonts.prefix).toBe(`${LABEL_PREFIX_PX}px mono`);
    // The negative half: it must follow the NUM family, not the UI one.
    expect(labelFonts('ui', 'other-mono', 21, 800).prefix).toBe(`${LABEL_PREFIX_PX}px other-mono`);
    expect(fonts.prefix).not.toContain('ui');
    // And it is unweighted and un-tokened, like the other quiet lines.
    expect(fonts.prefix).toBe(fonts.prefix.trim());
    expect(fonts.size.endsWith('mono')).toBe(true);
  });

  it('fits both strips at the exact name-size threshold', () => {
    const mode = engineLabelMode(LABEL_MIN_WIDTH, LABEL_MIN_HEIGHT_NAME_SIZE);
    expect(mode).toBe('name-size');
    const box = labelBox(
      0,
      0,
      LABEL_MIN_WIDTH,
      LABEL_MIN_HEIGHT_NAME_SIZE,
      mode,
      engineHeaderHeight(mode),
      enginePadForDepth(2),
    );
    expect(box?.showSize).toBe(true);
    expect(LABEL_PAD_TOP + LABEL_NAME_LINE_H + LABEL_SIZE_PX).toBeLessThanOrEqual(
      HEADER_HEIGHT_NAME_SIZE,
    );
  });

  it('refuses when the padding has eaten the width', () => {
    expect(labelBox(0, 0, 2 * TILE_PAD_D1, 100, 'name', HEADER_HEIGHT_NAME, TILE_PAD_D1)).toBeNull();
    // The rotated mode refuses on the OTHER axis, which is the one it measures.
    expect(labelBox(0, 0, LABEL_MIN_WIDTH_ROT, 2 * LABEL_ROT_PAD, 'rot-name', 0, TILE_PAD_D1)).toBeNull();
  });

  it('answers for every mode the engine can return, and never throws', () => {
    // The five are exhaustive by construction; this is the assertion that the
    // renderer has a branch for each rather than a default that guesses.
    for (const mode of ['none', 'rot-name', 'name', 'name-size', 'prefix-name-size'] as const) {
      const box = labelBox(0, 0, 300, 400, mode, engineHeaderHeight(mode), PAD1, true);
      if (mode === 'none') expect(box).toBeNull();
      else expect(box?.mode).toBe(mode);
    }
  });
});

describe('paintLabel', () => {
  /**
   * A recording `LabelSink`.
   *
   * ⚠️ IT RECORDS THE STATE AS IT WAS AT EACH `fillText`, NOT THE ASSIGNMENTS.
   * The bug this suite exists to catch was an assignment that DID NOT HAPPEN,
   * and the only way to see one of those is to ask what the context was holding
   * at the moment the glyphs were drawn.
   */
  interface Drawn {
    readonly text: string;
    readonly fill: string;
    readonly font: string;
    readonly alpha: number;
    readonly x: number;
    readonly y: number;
    /** The transform ops in flight when this was drawn, e.g. `'translate,rotate'`. */
    readonly transform: string;
  }

  function recorder(): {
    readonly sink: LabelSink;
    readonly drawn: Drawn[];
    fontWrites(): number;
    depth(): number;
  } {
    const drawn: Drawn[] = [];
    let font = '';
    let writes = 0;
    let depth = 0;
    let ops: string[] = [];
    const sink: LabelSink = {
      fillStyle: '',
      globalAlpha: 1,
      get font(): string {
        return font;
      },
      set font(value: string) {
        font = value;
        writes += 1;
      },
      fillText(text: string, x: number, y: number): void {
        drawn.push({
          text,
          fill: String(sink.fillStyle),
          font,
          alpha: sink.globalAlpha,
          x,
          y,
          transform: ops.join(','),
        });
      },
      save(): void {
        depth += 1;
      },
      restore(): void {
        depth -= 1;
        ops = [];
      },
      translate(): void {
        ops.push('translate');
      },
      rotate(): void {
        ops.push('rotate');
      },
    };
    return { sink, drawn, fontWrites: () => writes, depth: () => depth };
  }

  const FONTS = labelFonts('ui', 'mono', PALETTE.labelSize, PALETTE.labelWeight);
  const PAD1 = enginePadForDepth(1);

  function boxFor(mode: LabelMode, isLeaf = false, h = 400): LabelBox {
    const box = labelBox(0, 0, 300, h, mode, engineHeaderHeight(mode), PAD1, isLeaf);
    if (box === null) throw new Error(`no box for ${mode}`);
    return box;
  }

  it('paints name and size, the size QUIETER', () => {
    // ⚠️ ONE HEADLINE PER TILE. At equal weight a size and a name shout equally,
    // and the design review found the map's numbers competing with the names a
    // reader is scanning for. The size is a detail you look AT once you have
    // found the tile.
    const { sink, drawn } = recorder();
    paintLabel(sink, { font: '' }, boxFor('name-size'), '#ABCDEF', FONTS, '', 'Users', '256 GB', '');

    expect(drawn.map((d) => d.text)).toEqual(['Users', '256 GB']);
    expect(drawn[0]?.alpha).toBe(1);
    expect(drawn[1]?.alpha).toBe(LABEL_SECONDARY_ALPHA);
    expect(drawn[1]?.font).toBe(FONTS.size);
  });

  it('paints the hidden tile’s route in the ACCENT, and louder than the sentence', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ INK IN `--accent` IS NOT A FIREWALL BREAK. Ruling 8 binds what a    │
    // │  TILE IS PAINTED — a FILL that lands on a role colour is a positional   │
    // │  rectangle impersonating a mark. This is ink, on a hatch, and it is the │
    // │  accent's own third job: the thing you can press. The firewall sweep    │
    // │  above covers computed FILLS and is untouched by it.                    │
    // │                                                                       │
    // │  ⚠️ AND IT IS AT FULL ALPHA. A call to action drawn at                  │
    // │  `LABEL_SECONDARY_ALPHA`, quieter than the sentence above it, is not a  │
    // │  call to action — it is a fourth grey line on a hatched rectangle.      │
    // └───────────────────────────────────────────────────────────────────────┘
    const { sink, drawn } = recorder();
    const box = boxFor('name-size', true);
    expect(box.showAction).toBe(true);
    paintLabel(
      sink,
      { font: '' },
      box,
      '#ABCDEF',
      FONTS,
      '',
      'hidden space',
      '30.1 GB',
      '3 folders unreadable',
      'Grant access',
      ACCENT_LITERAL,
    );

    expect(drawn.map((d) => d.text)).toEqual([
      'hidden space',
      '30.1 GB',
      '3 folders unreadable',
      'Grant access',
    ]);
    expect(drawn[3]?.fill).toBe(ACCENT_LITERAL);
    expect(drawn[3]?.alpha).toBe(1);
    expect(drawn[3]?.font).toBe(FONTS.action);
    // The UI family, not the numeric one: `--font-num` means "this is a
    // measurement", and a verb is not a measurement.
    expect(FONTS.action).toContain('ui');
    expect(FONTS.action).not.toContain('mono');
    // Every other line kept the tile's own ink.
    expect(drawn.slice(0, 3).every((d) => d.fill === '#ABCDEF')).toBe(true);
    // Stacked below the sentence.
    expect(drawn[2]?.y).toBeLessThan(drawn[3]?.y ?? 0);
  });

  it('restores the tile ink after the accent line, though it is the last one', () => {
    // The `currentInk` bug's shape: a paint loop that inherited a fill from the
    // previous tile drew a whole label in that tile's own colour. Leaving the
    // accent on the context is harmless today because `paintBase` sets
    // `fillStyle` per tile — and "harmless today" is exactly the assumption that
    // failed last time.
    const { sink } = recorder();
    paintLabel(
      sink,
      { font: '' },
      boxFor('name-size', true),
      '#ABCDEF',
      FONTS,
      '',
      'hidden space',
      '30.1 GB',
      '3 folders unreadable',
      'Grant access',
      ACCENT_LITERAL,
    );
    expect(sink.fillStyle).toBe('#ABCDEF');
  });

  it('says nothing extra when there is no route, whatever the box allows', () => {
    const { sink, drawn } = recorder();
    paintLabel(
      sink,
      { font: '' },
      boxFor('name-size', true),
      '#ABCDEF',
      FONTS,
      '',
      'hidden space',
      '30.1 GB',
      '',
      '',
    );
    expect(drawn.map((d) => d.text)).toEqual(['hidden space', '30.1 GB']);
  });

  it('paints all four lines in the prefix mode, in order and at their own weights', () => {
    const { sink, drawn } = recorder();
    const box = boxFor('prefix-name-size', true);
    paintLabel(
      sink,
      { font: '' },
      box,
      '#ABCDEF',
      FONTS,
      'Users ›',
      'alex',
      '256 GB',
      '96 items, none over 4.2 MB',
    );

    expect(drawn.map((d) => d.text)).toEqual([
      'Users ›',
      'alex',
      '256 GB',
      '96 items, none over 4.2 MB',
    ]);
    expect(drawn.map((d) => d.alpha)).toEqual([
      LABEL_QUIET_ALPHA,
      1,
      LABEL_SECONDARY_ALPHA,
      LABEL_SECONDARY_ALPHA,
    ]);
    expect(drawn.map((d) => d.font)).toEqual([FONTS.prefix, FONTS.name, FONTS.size, FONTS.extra]);
    // Stacked downward, each below the last.
    expect(drawn[0]?.y).toBeLessThan(drawn[1]?.y ?? 0);
    expect(drawn[1]?.y).toBeLessThan(drawn[2]?.y ?? 0);
    expect(drawn[2]?.y).toBeLessThan(drawn[3]?.y ?? 0);
  });

  it('drops the PREFIX and never the leaf name when only one line fits', () => {
    // The tile that has a chain but not the room for it: `labelMode` gave it the
    // two-line mode, so the box says `showPrefix: false` and the name — the one
    // string that identifies the tile — is what survives.
    const { sink, drawn } = recorder();
    paintLabel(
      sink,
      { font: '' },
      boxFor('name-size'),
      '#ABCDEF',
      FONTS,
      'Users ›',
      'alex',
      '',
      '',
    );
    expect(drawn.map((d) => d.text)).toEqual(['alex']);
  });

  it('draws the compact name in the compact face', () => {
    const { sink, drawn } = recorder();
    paintLabel(sink, { font: '' }, boxFor('name', true, 20), '#FFF', FONTS, '', 'IMG_0042.mov', '', '');
    expect(drawn).toHaveLength(1);
    expect(drawn[0]?.font).toBe(FONTS.nameCompact);
    expect(FONTS.nameCompact).toContain(`${LABEL_NAME_PX_COMPACT}px`);
  });

  it('rotates the sliver’s name and puts the transform back', () => {
    const { sink, drawn, depth } = recorder();
    const box = labelBox(10, 20, LABEL_MIN_WIDTH_ROT, 200, 'rot-name', 0, PAD1);
    if (box === null) throw new Error('no rot box');
    paintLabel(sink, { font: '' }, box, '#FFF', FONTS, '', 'Application Support', '9 GB', 'x');

    // One line only: a sliver has no room for a number, and the extra line
    // belongs to a tile with a horizontal strip.
    expect(drawn).toHaveLength(1);
    expect(drawn[0]?.transform).toBe('translate,rotate');
    expect(drawn[0]?.font).toBe(FONTS.rot);
    expect(drawn[0]?.alpha).toBe(LABEL_QUIET_ALPHA);
    // ⚠️ THE ORIGIN IS THE ROTATED ONE, so the text starts at 0,0 in the
    // translated frame rather than at the tile's corner in the well's.
    expect(drawn[0]?.x).toBe(0);
    expect(drawn[0]?.y).toBe(0);
    // Every `save` was matched, or the next tile would inherit the rotation and
    // the whole rest of the map would be drawn on its side.
    expect(depth()).toBe(0);
  });

  it('leaves the pen holding a face the context really has, across a rotation', () => {
    // ⚠️ `restore` POPS `font` TOO. The face is set BEFORE `save` for exactly
    // this reason: set inside, the pen would believe a face the context no
    // longer has, and the very next tile's name would be drawn in the wrong one.
    const { sink, drawn } = recorder();
    const pen: FontPen = { font: '' };
    const rot = labelBox(0, 0, LABEL_MIN_WIDTH_ROT, 200, 'rot-name', 0, PAD1);
    if (rot === null) throw new Error('no rot box');

    paintLabel(sink, pen, rot, '#FFF', FONTS, '', 'sliver', '', '');
    expect(pen.font).toBe(FONTS.rot);
    expect(sink.font).toBe(FONTS.rot);

    paintLabel(sink, pen, boxFor('name-size'), '#FFF', FONTS, '', 'wide', '', '');
    expect(drawn[1]?.font).toBe(FONTS.name);
  });

  it('multiplies the tile’s DIM into every quiet line rather than replacing it', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ A SECONDARY LINE THAT ASSIGNED 0.62 OUTRIGHT WOULD MAKE THE QUIET  │
    // │  LINES OF A DIMMED TILE BRIGHTER THAN THE TILE THEY SIT ON — the exact │
    // │  shape of the `currentInk` bug this suite was written for. The alpha on │
    // │  the way in is the dim (0.2 under a filter, 0.45 under a selection).   │
    // └───────────────────────────────────────────────────────────────────────┘
    const { sink, drawn } = recorder();
    sink.globalAlpha = FILTER_DIM_ALPHA;
    paintLabel(sink, { font: '' }, boxFor('name-size'), '#FFF', FONTS, '', 'Users', '1 GB', '');

    expect(drawn[0]?.alpha).toBe(FILTER_DIM_ALPHA);
    expect(drawn[1]?.alpha).toBeCloseTo(FILTER_DIM_ALPHA * LABEL_SECONDARY_ALPHA, 12);
    // And it is RESTORED, because the next tile's fill is drawn with whatever
    // this leaves behind.
    expect(sink.globalAlpha).toBe(FILTER_DIM_ALPHA);
  });

  it('skips a DROPPED size line without paying for the font switch', () => {
    // `sizeLineText` hands back `''` for a size too wide for its tile, and the
    // box still says `showSize`. Drawing the empty string would paint nothing
    // and still reparse the shorthand twice — once here, once when the next
    // tile's name switched back.
    const { sink, drawn, fontWrites } = recorder();
    const pen: FontPen = { font: '' };
    paintLabel(sink, pen, boxFor('name-size'), '#ABCDEF', FONTS, '', 'Users', '', '');
    expect(drawn.map((d) => d.text)).toEqual(['Users']);
    expect(fontWrites()).toBe(1);
    expect(pen.font).toBe(FONTS.name);
  });

  it('re-asserts the ink after a tile fill has clobbered it', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE REGRESSION. THE SHIPPED MAP HAD THIS BUG AND IT TOOK A        │
    // │  LAUNCHED WINDOW TO SEE IT.                                          │
    // │                                                                      │
    // │  Both paint loops set `ctx.fillStyle` to a TILE's fill immediately    │
    // │  before filling its path, so between two labels the context always    │
    // │  holds a tile colour. The loops used to cache the ink and skip the    │
    // │  assignment when this tile's ink equalled the last one's — so the     │
    // │  SECOND of any two consecutive same-ink tiles had its label painted   │
    // │  IN THAT TILE'S OWN FILL. On a real volume root that silenced         │
    // │  `Applications` and `private` while `Users`, `Library` and `System`   │
    // │  read fine, which looks like a threshold bug and is not one.          │
    // └───────────────────────────────────────────────────────────────────────┘
    const { sink, drawn } = recorder();
    const pen: FontPen = { font: '' };
    // The SHIPPED light ink rather than a literal spelling of it: this used to
    // read `'rgb(255 255 255 / 0.6)'`, which stopped being a string the product
    // can produce when the ink went to 1.00 and would have gone on passing.
    const ink = PALETTE.inkLight;
    const box = boxFor('name-size');

    sink.fillStyle = '#5B45B5'; // Users' violet tile fill
    paintLabel(sink, pen, box, ink, FONTS, '', 'Users', '256 GB', '');
    sink.fillStyle = '#2F7F78'; // Applications' teal tile fill
    paintLabel(sink, pen, box, ink, FONTS, '', 'Applications', '71.4 GB', '');

    expect(drawn).toHaveLength(4);
    for (const call of drawn) expect(call.fill).toBe(ink);
  });

  it('sets the font only when it changes, across tiles as well as within one', () => {
    // The asymmetry with `fillStyle`, asserted rather than assumed: nothing but
    // a label ever writes `ctx.font`, so the pen's memory of it survives a whole
    // pass and the shorthand is reparsed once per switch instead of per tile.
    const { sink, fontWrites } = recorder();
    const pen: FontPen = { font: '' };
    const nameOnly = boxFor('name-size');

    paintLabel(sink, pen, nameOnly, '#FFF', FONTS, '', 'a', '', '');
    paintLabel(sink, pen, nameOnly, '#FFF', FONTS, '', 'b', '', '');
    // One write for the first label; the second tile reuses the pen's memory.
    expect(fontWrites()).toBe(1);

    // A size line is the only thing that switches the face, and it switches it
    // once — the name that precedes it is already in the face it wants.
    paintLabel(sink, pen, nameOnly, '#FFF', FONTS, '', 'c', '1.0 GB', '');
    expect(fontWrites()).toBe(2);

    // ...and the NEXT name pays for it, which is the cost the cache still has.
    paintLabel(sink, pen, nameOnly, '#FFF', FONTS, '', 'd', '', '');
    expect(fontWrites()).toBe(3);
  });

  it('says nothing at all rather than drawing an empty rotated name', () => {
    const { sink, drawn, depth } = recorder();
    const rot = labelBox(0, 0, LABEL_MIN_WIDTH_ROT, 200, 'rot-name', 0, PAD1);
    if (rot === null) throw new Error('no rot box');
    paintLabel(sink, { font: '' }, rot, '#FFF', FONTS, '', '', '', '');
    expect(drawn).toHaveLength(0);
    expect(depth()).toBe(0);
  });

  it('draws NO subordinate line under a name it could not draw — in EVERY mode', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE LAUNCH-QA DEFECT, AS A RULE RATHER THAN AS A TILE.           │
    // │                                                                       │
    // │  On the real startup volume the hidden-space tile drew `34.9 GB` and   │
    // │  an accent `Grant access` AND NO NAME `[verified: launching            │
    // │  2026-08-18]`. The rotated mode had refused that since the pass that   │
    // │  lifted its veto (the test directly above); the other four had not,    │
    // │  and the hatched tile takes `'name-size'` at 88px of width.            │
    // │                                                                       │
    // │  ⚠️ THE FOUR LINES ARE FITTED INDEPENDENTLY AGAINST ONE `maxWidth`, so │
    // │  THE LONGEST IS THE FIRST TO GO — and on that tile the longest is the  │
    // │  name. Every other line is ABOUT the name: the size is its quantity,   │
    // │  the third line its detail, the action its remedy. Alone they are a    │
    // │  number and a link with no subject.                                    │
    // │                                                                       │
    // │  ⚠️ ASSERTED PER MODE RATHER THAN ONCE, because the shape of the bug   │
    // │  was a rule that held in one branch of this function and not in the    │
    // │  others. A single-mode assertion would have passed on the old code.    │
    // └───────────────────────────────────────────────────────────────────────┘
    for (const mode of ['rot-name', 'name', 'name-size', 'prefix-name-size'] as const) {
      const { sink, drawn, depth } = recorder();
      const box = boxFor(mode, true);
      paintLabel(
        sink,
        { font: '' },
        box,
        '#FFF',
        FONTS,
        'Users › Library',
        '',
        '256 GB',
        '3 folders unreadable',
        GRANT_ACCESS_LINE,
        ACCENT_LITERAL,
      );
      expect(drawn.map((d) => d.text), `${mode} drew under no name`).toEqual([]);
      // `save`/`restore` stay balanced on the way out, which is the half a
      // `return` in the middle of a transform block is able to break.
      expect(depth(), `${mode} left the sink unbalanced`).toBe(0);
    }
  });

  it('...and the NEGATIVE HALF: with a name, those same four lines all draw', () => {
    // ⚠️ WITHOUT THIS, A `paintLabel` THAT RETURNED UNCONDITIONALLY WOULD PASS
    // THE ASSERTION ABOVE. Gotcha 17: an assertion that can only ever be
    // satisfied by drawing less is satisfied best by drawing nothing. The two
    // together say the rule is a CONDITION rather than a mute button — and the
    // pairing is the same one `renderer-fda-copy.test.ts` keeps for its band.
    const { sink, drawn } = recorder();
    const box = boxFor('prefix-name-size', true);
    expect(box.showPrefix && box.showSize && box.showExtra && box.showAction).toBe(true);
    paintLabel(
      sink,
      { font: '' },
      box,
      '#FFF',
      FONTS,
      'Users › Library',
      'hidden space',
      '256 GB',
      '3 folders unreadable',
      GRANT_ACCESS_LINE,
      ACCENT_LITERAL,
    );
    expect(drawn.map((d) => d.text)).toEqual([
      'Users › Library',
      'hidden space',
      '256 GB',
      '3 folders unreadable',
      GRANT_ACCESS_LINE,
    ]);
  });

  it('the arithmetic the defect was made of: the name is the widest line on the hatch', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE THREE WIDTHS, MEASURED IN BLINK AT THE FACES `labelFonts` SETS │
    // │  `[verified: run 2026-08-23, headless Chrome over the vendored woff2   │
    // │  and the running app over CDP, agreeing to the last bit]`. They are    │
    // │  what makes the ordering of the drops the OPPOSITE of the ordering of  │
    // │  importance, and they are why silence was the answer rather than a     │
    // │  wider tile: every interior between 51.41 and 95.82px printed          │
    // │  subordinates and lost its subject.                                    │
    // │                                                                       │
    // │  ⚠️ RECORDED AS AN INEQUALITY, NOT AS THREE PINNED CONSTANTS. A font   │
    // │  stack is a platform fact and these are not this repo's to freeze; the │
    // │  RELATION between them is the finding, and it is what has to hold for  │
    // │  the rule above to be load-bearing rather than decorative.             │
    // │                                                                       │
    // │  ⚠️⚠️ AND THAT PARAGRAPH JUST EARNED ITSELF, WHICH IS WHY IT IS WORTH  │
    // │  SAYING TWICE. The suite-style pass replaced BOTH faces — `-apple-     │
    // │  system` → vendored Geist, SF Mono → vendored Space Mono — and all     │
    // │  three numbers moved, in two directions:                               │
    // │                                                                       │
    // │      line          retired face   shipped face   change               │
    // │      name  15/600     95.7715        95.8202     +0.05%  (Geist)      │
    // │      action 11/600    71.5788        69.2275     −3.29%  (Geist)      │
    // │      size   12        50.5723        51.4080     +1.65%  (Space Mono) │
    // │                                                                       │
    // │  The RELATION survived — name > action > size, which is the finding —  │
    // │  but two of the three gaps changed by more than a percent and the      │
    // │  action line lost 3.3%. Had this been three pinned equalities it       │
    // │  would have gone red on a change that did not touch the mechanism at   │
    // │  all `[verified: run 2026-08-23]`.                                     │
    // │                                                                       │
    // │  ⚠️ NEGATIVE CONTROL (Gotcha 19, mutation asserted by occurrence count │
    // │  and sha256): a one-digit change to `NAME_HIDDEN_SPACE` reddens        │
    // │  nothing, and dropping it below `ACTION_GRANT` reddens the ordering.   │
    // │  Exactly what an inequality should do, confirmed rather than assumed   │
    // │  `[verified: run 2026-08-23]`.                                         │
    // └───────────────────────────────────────────────────────────────────────┘
    const NAME_HIDDEN_SPACE = 95.8202; // `hidden space`  at `600 15px --font-ui`
    const SIZE_34_9_GB = 51.4080; //      `34.9 GB`       at `12px --font-num`
    const ACTION_GRANT = 69.2275; //      `Grant access`  at `600 11px --font-ui`
    expect(NAME_HIDDEN_SPACE).toBeGreaterThan(ACTION_GRANT);
    expect(ACTION_GRANT).toBeGreaterThan(SIZE_34_9_GB);
    // The tile QA photographed: ~105px wide at depth 1, so `labelBox` allowed
    // it `105 - 2 * TILE_PAD_D1` and that lands inside the band.
    const interior = 105 - 2 * TILE_PAD_D1;
    expect(interior).toBeLessThan(NAME_HIDDEN_SPACE);
    expect(interior).toBeGreaterThan(ACTION_GRANT);
    // And it cleared the engine's own gate for the two-line mode, which is why
    // the rotated case's guard could not reach it.
    expect(engineLabelMode(105, 330)).toBe('name-size');
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ GATE ASSERTION 3's MISSING HALF, AND THE MISSING HALF IS WHY FOUR    │
 * │  PASSES SHIPPED OVER THIS.                                                │
 * │                                                                          │
 * │  `renderer-gate.test.ts` asserts the FORWARD direction — that no tile     │
 * │  reserves a row for a sentence it does not have. Nothing asserted the     │
 * │  CONVERSE: that no tile prints a sentence without the row above it. The   │
 * │  two are not the same claim and only one of them was written down, so a   │
 * │  hatched rectangle drawing `34.9 GB` and `Grant access` under NO NAME     │
 * │  went out green `[verified: launching 2026-08-18]`.                       │
 * │                                                                          │
 * │  It belongs here rather than there only because that file is frozen to    │
 * │  this pass's agent; the claim is the gate's.                              │
 * │                                                                          │
 * │  ⚠️ THE SWEEP IS A GRID, NOT A LIST OF NAMED VIEWPORTS. The gate file     │
 * │  learned that the hard way — twelve tiles in a 406-box sweep that no      │
 * │  named viewport produced, against three instruments that had asserted the │
 * │  opposite. The band this defect lives in is about 25px of tile WIDTH      │
 * │  wide, so the grid is dense in width and coarse in height.                │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('gate assertion 3’s missing half — never a line under a name that was not drawn', () => {
  /**
   * The map as the RENDERER receives it, through the product's own wire.
   *
   * ⚠️ THE WIRE RATHER THAN A SECOND LAYOUT, for `renderer-gate.test.ts`'s
   * reason: `closedCount` and `isDir` are narrowed by `scan-service.ts`, and
   * `sizeLineBytes` reads `sizeBytes`/`foldedBytes`, which are the wire's
   * spelling and not the engine's `size: bigint`. One harness for the whole
   * sweep — the Kind classification is per snapshot and costs 70ms a time.
   */
  let harness: ReturnType<typeof createHarness> | undefined;
  let held: SnapshotView | undefined;
  function mapAt(width: number, height: number): TreemapWire {
    if (harness === undefined) {
      held = openMockSnapshot();
      harness = createHarness();
      harness.snapshots.holdOpen(
        's-missing-half',
        { view: held, close: () => {} },
        { rootPath: '/Volumes/Fixture', isMock: true, isVolumeScan: true },
      );
    }
    const out = harness.services.scans.treemap(
      's-missing-half',
      held!.rootIndex,
      3,
      3,
      width,
      height,
      false,
    );
    if (!out.ok) throw new Error(`treemap refused: ${out.error.message}`);
    return out.data;
  }

  /**
   * ⚠️ TWO METRICS, AND ONLY ONE OF THEM IS A METRIC.
   *
   * `--font-num` is a fixed-advance stack, so `MONO_PER_PX` is the whole truth
   * about the size, third and prefix lines — the same number
   * `renderer-gate.test.ts` pins, divided by the size it was taken at.
   *
   * `--font-ui` is PROPORTIONAL, so `UI_PER_PX` is a MEAN and therefore a MODEL
   * (Gotcha 17's first shape: a test that models the product instead of
   * measuring it). It is derived from the one string this defect was about, so
   * `hidden space` at `600 15px` is EXACT by construction and everything else
   * is within a few percent — measured against it, `Grant access` at 11px comes
   * out 70.27 against Blink's 69.2275.
   *
   * ⚠️ BOTH FACES WERE REPLACED AT THE SUITE-STYLE PASS AND BOTH NUMBERS ARE
   * RE-MEASURED, NOT RESCALED. `--font-num` went SF Mono → vendored Space Mono
   * (6.6226 → 6.7320 px/char at 11px, +1.65%) and `--font-ui` went
   * `-apple-system` → vendored Geist (`hidden space` at `600 15px`,
   * 95.7715 → 95.8202).
   *
   * ⚠️ AND THE MODEL'S ERROR CHANGED SIGN, WHICH IS THE PART WORTH KNOWING.
   * Against the retired face it UNDER-estimated the action line by 1.8%
   * (70.23 modelled, 71.5788 drawn); against Geist it OVER-estimates it by
   * 1.50% (70.27 modelled, 69.2275 drawn). So where the sweep used to be a
   * shade optimistic about what fits, it is now a shade pessimistic — it
   * exercises the rule on marginally MORE tiles, never fewer, which is the
   * harmless direction for an instrument whose job is to find offenders.
   *
   * ⚠️ AND `EXACT BY CONSTRUCTION` TURNS OUT TO HOLD AT EVERY SIZE IN GEIST,
   * WHICH IT DID NOT HAVE TO. The model predicts `hidden space` at 11px as
   * 95.8202 × 11/15 = 70.2682; Blink draws it at 70.2681, so the face scales
   * linearly and the derivation is not just exact at the size it was taken at.
   * That is a property of this face, not a guarantee — it is recorded so the
   * next swap knows to re-check it rather than inherit it.
   *
   * ⚠️ AND THE ASSERTION BELOW DOES NOT DEPEND ON EITHER. "Nothing is drawn
   * under a name that was not" is true for ANY measure; the model decides only
   * WHICH tiles exercise it, which is what the non-vacuity check is for.
   *
   * ⚠️ WHICH THE NEGATIVE CONTROLS CONFIRM, AND THEY ALSO SHOW THE GUARD IS
   * ONE-SIDED (Gotcha 19; each mutation had its occurrence count asserted and
   * its sha256 checked before and after). A one-digit change to either
   * constant reddens nothing — as designed. HALVING `UI_PER_PX` reddens `the
   * rule is EXERCISED` (`suppressed.hidden` falls to 0: names start fitting
   * everywhere and the sweep goes vacuous). DOUBLING it reddens nothing at
   * all. That asymmetry is the right way round — the guard catches the
   * direction that makes the instrument silent, which is Gotcha 17's whole
   * subject — but it means an OVER-estimating model is uncaught here, and the
   * shipped model over-estimates by 1.5% `[verified: run 2026-08-23]`.
   * `[verified: run 2026-08-23, headless Chrome over the vendored woff2 and
   * the running app over CDP, at the faces `labelFonts` sets — the two
   * instruments agreeing to the last bit of the double]`
   */
  const MONO_PER_PX = 6.7320 / 11;
  const UI_PER_PX = 95.8202 / 'hidden space'.length / LABEL_NAME_PX;
  const at = (perPx: number, px: number) => (text: string) => text.length * perPx * px;

  /** The count `AppState.deniedCount` holds on a volume the scanner was refused. */
  const DENIED = 3;

  /** What one cell would put on the canvas, replayed the way `ensureLabel` builds it. */
  interface Lines {
    readonly prefix: string;
    readonly name: string;
    readonly size: string;
    readonly extra: string;
    readonly action: string;
    readonly box: LabelBox;
    readonly kind: string;
  }

  function linesFor(cell: CellWire, isLeaf: boolean): Lines | null {
    const mode = labelModeForKind(
      engineLabelMode(cell.w, cell.h, hasHoistPrefix(cell)),
      cell.kind,
      cell.foldedCount,
      true,
    );
    if (mode === 'none') return null;
    const box = labelBox(
      cell.x,
      cell.y,
      cell.w,
      cell.h,
      mode,
      engineHeaderHeight(mode),
      enginePadForDepth(cell.depth),
      isLeaf,
    );
    if (box === null) return null;

    // ⚠️ EACH LINE IN ITS OWN FACE, because `ensureLabel` sets the font through
    // the pen before every measurement. One measure for all five would be the
    // units failure of Gotcha 14 wearing a test's clothes.
    const mName = at(UI_PER_PX, box.namePx);
    const leaf = labelLeafName(cell);
    let name: string;
    if (cell.kind === 'node') {
      name =
        box.mode === 'name'
          ? middleElide(mName, leaf, box.maxWidth)
          : truncateToWidth(mName, leaf, box.maxWidth);
    } else {
      const folds = !box.showSize && foldsLinesIntoName(cell);
      const clauses = [
        folds ? formatBytes(sizeLineBytes(cell)) : '',
        folds ? labelExtra(cell, formatBytes, DENIED) : '',
      ];
      const fitted = fitComposedName(mName, leaf, clauses, altLeafNames(cell), box.maxWidth);
      name =
        folds && box.mode === 'rot-name' && !rotatedLineSaysEnough(fitted, leaf) ? '' : fitted;
    }

    const prefix = box.showPrefix
      ? fitPrefix(at(MONO_PER_PX, LABEL_PREFIX_PX), cell, box.maxWidth)
      : '';
    const size = box.showSize
      ? sizeLineText(
          at(MONO_PER_PX, LABEL_SIZE_PX),
          formatBytes(sizeLineBytes(cell)),
          box.maxWidth,
        )
      : '';
    const extra = box.showExtra
      ? fitLongestOrDrop(
          at(MONO_PER_PX, LABEL_EXTRA_PX),
          [labelExtra(cell, formatBytes, DENIED), labelExtraShort(cell)],
          box.maxWidth,
        )
      : '';
    const action = box.showAction
      ? fitOrDrop(at(UI_PER_PX, LABEL_EXTRA_PX), labelAction(cell, DENIED, false), box.maxWidth)
      : '';
    return { prefix, name, size, extra, action, box, kind: cell.kind };
  }

  /** A `LabelSink` that only remembers whether any glyph was asked for. */
  function counter(): { readonly sink: LabelSink; texts: string[] } {
    const texts: string[] = [];
    const sink: LabelSink = {
      fillStyle: '',
      globalAlpha: 1,
      font: '',
      fillText: (text: string) => void texts.push(text),
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
    };
    return { sink, texts };
  }

  const FONTS_SWEEP = labelFonts('ui', 'mono', PALETTE.labelSize, PALETTE.labelWeight);

  interface Sweep {
    /** Map boxes visited, and tiles that got as far as a `LabelBox`. */
    boxes: number;
    labelled: number;
    /**
     * ⚠️ PER KIND, NOT AS ONE TOTAL. Gotcha 17's sixth shape: a measurement
     * scoped to one kind reports that kind's number as the map's, and the
     * launch-QA brief for this fix described the hatch alone. The folds turned
     * out to outnumber it.
     */
    suppressed: Record<string, number>;
    /** Tiles that drew a glyph with no name behind it. The number that must be 0. */
    offenders: string[];
  }

  let swept: Sweep | undefined;
  function sweep(): Sweep {
    if (swept !== undefined) return swept;
    const out: Sweep = {
      boxes: 0,
      labelled: 0,
      suppressed: { node: 0, smaller: 0, hidden: 0 },
      offenders: [],
    };
    for (let w = 560; w <= 1936; w += 16) {
      for (const h of [420, 547, 687, 776, 1000, 1200]) {
        const map = mapAt(w, h);
        out.boxes += 1;
        const cells = map.cells;
        const leaves = leafFlags(cells);
        for (let i = 1; i < cells.length; i += 1) {
          const c = cells[i];
          if (c === undefined) continue;
          // The paint loop's own two gates, in its own order.
          if (!(c.w > 0) || !(c.h > 0)) continue;
          const lines = linesFor(c, leaves[i] === 1);
          if (lines === null) continue;
          out.labelled += 1;
          if (lines.name === '') {
            const subordinate =
              lines.prefix !== '' || lines.size !== '' || lines.extra !== '' || lines.action !== '';
            if (subordinate) out.suppressed[lines.kind] = (out.suppressed[lines.kind] ?? 0) + 1;
          }
          const { sink, texts } = counter();
          paintLabel(
            sink,
            { font: '' },
            lines.box,
            '#FFF',
            FONTS_SWEEP,
            lines.prefix,
            lines.name,
            lines.size,
            lines.extra,
            lines.action,
            ACCENT_LITERAL,
          );
          if (lines.name === '' && texts.length > 0) {
            out.offenders.push(
              `${lines.kind} at ${w}x${h}, tile ${c.w.toFixed(1)}x${c.h.toFixed(1)} ` +
                `(${lines.box.mode}) drew ${JSON.stringify(texts)}`,
            );
          }
        }
      }
    }
    swept = out;
    return out;
  }

  it('the sweep reaches a population at all — a silent instrument proves nothing', () => {
    const s = sweep();
    expect(s.boxes).toBeGreaterThan(400);
    expect(s.labelled).toBeGreaterThan(1000);
  });

  it('NO tile prints a line under a name it could not print', () => {
    // The assertion. Every offender is reported with its geometry, because the
    // first question after a red here is "which rectangle, and how big".
    const s = sweep();
    expect(s.offenders.slice(0, 8)).toEqual([]);
    expect(s.offenders).toHaveLength(0);
  });

  it('the rule is EXERCISED, and by more kinds than the defect report named', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ NON-VACUITY, NOT A DEFECT COUNT. The tiles counted here are ones   │
    // │  the guard SILENCES; the map is not worse for them, it is quieter.     │
    // │  What would be worse is this reaching zero without anyone noticing,    │
    // │  because then the assertion above holds on air.                        │
    // │                                                                       │
    // │  ⚠️ AND THE FOLDS OUTNUMBER THE HATCH TWO TO ONE, which the launch-QA  │
    // │  report did not have. A `'smaller'` tile in `'name-size'` gets its     │
    // │  clauses only when `showSize` is FALSE, so at these widths its name is │
    // │  the bare `{n} smaller items` — and when that will not fit,            │
    // │  `fitComposedName`'s rung 5 drops it and the tile drew a bare byte     │
    // │  count on a dot lattice. Same rule, same fix, twice the population.    │
    // │                                                                       │
    // │  ⚠️ A NODE CANNOT REACH IT AND THAT IS ARITHMETIC RATHER THAN LUCK:    │
    // │  `truncateToWidth` gives up only when the ELLIPSIS will not fit, and   │
    // │  the narrowest interior any name-bearing mode allows is far wider than │
    // │  one glyph. Asserted, so the day it stops being true this says so.     │
    // └───────────────────────────────────────────────────────────────────────┘
    const s = sweep();
    expect(s.suppressed.hidden).toBeGreaterThan(0);
    expect(s.suppressed.smaller).toBeGreaterThan(s.suppressed.hidden ?? 0);
    expect(s.suppressed.node).toBe(0);
  });

  it('the two carriers the silence leans on, checked rather than assumed', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ AN EXEMPTION IN A TEST IS A CLAIM THAT SOMETHING ELSE COVERS THE   │
    // │  EXCLUDED REGION, so the something else is named AND asserted. Silence │
    // │  on the canvas is only honest while both of these hold — hidden space  │
    // │  is one of the two things `AGENTS.md` says this product does that the  │
    // │  incumbent does not.                                                   │
    // └───────────────────────────────────────────────────────────────────────┘

    // 1. The docked band takes NO input from the map, at any root. It is
    //    session-dismissible and nothing else gates it.
    expect(showFdaBand(true, false)).toBe(true);
    expect(showFdaBand(true, true)).toBe(false);
    expect(showFdaBand(false, false)).toBe(false);

    // 2. The rail enumerates the hidden row with NO geometry test at all —
    //    `scanChildren`'s `CellLike` carries `parentCell`, `depth`, `kind` and
    //    `foldedCount`, and no rectangle. A tile too narrow to name itself is
    //    still a row a reader can see, arrow to and hear spoken (ruling 9).
    const cells: CellLike[] = [
      { parentCell: -1, depth: 0, kind: 'node', foldedCount: 0 },
      { parentCell: 0, depth: 1, kind: 'node', foldedCount: 0 },
      { parentCell: 0, depth: 1, kind: 'hidden', foldedCount: 0 },
    ];
    const out = new Int32Array(8);
    const agg = new Int32Array(AGG_LENGTH);
    scanChildren(cells, [0, 1, 3], 0, out, agg);
    expect(agg[AGG_TOTAL]).toBe(2);
    expect(agg[AGG_HIDDEN]).toBe(1);
  });
});

describe('treemapLabel', () => {
  it('names the root and points at the tree beside it', () => {
    expect(treemapLabel('Macintosh HD', '128.5 gigabytes')).toBe(
      'Treemap of Macintosh HD, 128.5 gigabytes. Use the list beside it to explore.',
    );
  });

  it('never reads as "Treemap of ,"', () => {
    // The root node's stored name is empty by frozen decision; main substitutes
    // the volume's path. This is the guard for the moment it does not.
    expect(treemapLabel('   ', '1.0 gigabytes')).toContain('the scanned folder');
  });
});

// --- the zoom ----------------------------------------------------------------

describe('shouldZoomTween', () => {
  function end(over: Partial<ZoomEnd> = {}): ZoomEnd {
    return { scanId: 's1', width: 1200, height: 800, cells: { length: 400 }, ...over };
  }
  const ON = { hasZoomDeps: true, reducedMotion: false, viewportArea: 1200 * 800 };

  it('tweens a re-root within one scan', () => {
    expect(shouldZoomTween(end(), end(), ON)).toBe(true);
  });

  it('cuts without the engine functions', () => {
    expect(shouldZoomTween(end(), end(), { ...ON, hasZoomDeps: false })).toBe(false);
  });

  it('cuts when either side is missing', () => {
    expect(shouldZoomTween(null, end(), ON)).toBe(false);
    expect(shouldZoomTween(end(), null, ON)).toBe(false);
  });

  it('cuts ACROSS A RESCAN, which is the correctness clause', () => {
    // `matchCells` pairs by arena index, which is meaningless across two
    // snapshots. Tweening would animate one directory into an unrelated one and
    // it would not look like a bug — it would look like a transition.
    expect(shouldZoomTween(end(), end({ scanId: 's2' }), ON)).toBe(false);
  });

  it('cuts when either map is empty', () => {
    expect(shouldZoomTween(end({ cells: { length: 0 } }), end(), ON)).toBe(false);
    expect(shouldZoomTween(end(), end({ cells: { length: 0 } }), ON)).toBe(false);
  });

  it('cuts a VIEWPORT change, which the sunburst did not have to say', () => {
    // Every window resize produces a new map with the same scanId and the same
    // root. Tweening those would run a 320ms animation against the user's own
    // drag, while the affine stretch has already shown them the new size.
    expect(shouldZoomTween(end(), end({ width: 1201 }), ON)).toBe(false);
    expect(shouldZoomTween(end(), end({ height: 801 }), ON)).toBe(false);
  });

  it('cuts before the well has been given a size', () => {
    expect(shouldZoomTween(end(), end(), { ...ON, viewportArea: 0 })).toBe(false);
  });

  it('cuts under reduced motion', () => {
    expect(shouldZoomTween(end(), end(), { ...ON, reducedMotion: true })).toBe(false);
  });
});

describe('zoomTargetNode', () => {
  const cells = [
    { kind: 'node', nodeId: 0, parentCell: -1, isDir: true }, //     0 root
    { kind: 'node', nodeId: 7, parentCell: 0, isDir: true }, //      1 a folder
    { kind: 'smaller', nodeId: -1, parentCell: 1, isDir: false }, // 2 its fold
    { kind: 'hidden', nodeId: -1, parentCell: 0, isDir: false }, //  3 hidden space
    { kind: 'smaller', nodeId: -1, parentCell: 3, isDir: false }, // 4 a fold under hidden space
    { kind: 'node', nodeId: 9, parentCell: 0, isDir: false }, //     5 a FILE
  ];

  it('re-roots a real node to itself', () => {
    expect(zoomTargetNode(cells, 1)).toBe(7);
  });

  it('sends a FILE nowhere, because a map of a file is a map of nothing', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE REGRESSION, AND IT IS THE ONE THE USER REPORTED. Clicking a    │
    // │  file tile used to re-root the map ONTO THE FILE: the root cell is     │
    // │  never painted and a file has no children, so the canvas came up empty │
    // │  under a breadcrumb whose last link was the file and a status line     │
    // │  reading "108.5 MB in view" over a blank rectangle.                    │
    // │                                                                       │
    // │  It is the same objection the hidden-space case below already makes —  │
    // │  "a zoom into it would be a blank map claiming to be a folder" — and   │
    // │  the only thing that hid it is that a file passes every OTHER check    │
    // │  here: `kind: 'node'` with a perfectly good id.                        │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(zoomTargetNode(cells, 5)).toBe(-1);
    // And it is the DIRECTORY-NESS that decided it, not the id, the kind or the
    // size: the same cell with the flag bit set re-roots as any folder does.
    expect(zoomTargetNode([{ kind: 'node', nodeId: 9, parentCell: 0, isDir: true }], 0)).toBe(9);
  });

  it('sends a FOLD nowhere, because a click on it must not move the map', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ A WITHDRAWN BEHAVIOUR, PINNED SO IT STAYS WITHDRAWN. This used to  │
    // │  answer `7` — the fold's parent — on the reasoning that rooting there  │
    // │  gives the folded children the whole viewport and most of them clear   │
    // │  the pixel floor. The mechanism is real; what it cost is that clicking │
    // │  a small grey rectangle at the edge of a frame LURCHED THE WHOLE MAP   │
    // │  to the frame the reader was already inside. The design review took it │
    // │  out. `foldFocusNode` is where the gesture goes now.                   │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(zoomTargetNode(cells, 2)).toBe(-1);
    expect(zoomTargetNode(cells, 4)).toBe(-1);
  });

  it('takes hidden space nowhere', () => {
    // There is nothing under it to draw. A zoom into it would be a blank map
    // claiming to be a folder.
    expect(zoomTargetNode(cells, 3)).toBe(-1);
  });

  it('refuses a negative id rather than passing it on', () => {
    // On the wire a nodeId is a CAPABILITY. `-1` is what a synthetic tile
    // carries so a forgotten `kind` check cannot stage a whole parent for
    // deletion, and the same check has to happen here.
    expect(zoomTargetNode([{ kind: 'node', nodeId: -1, parentCell: 0, isDir: true }], 0)).toBe(-1);
    expect(zoomTargetNode(cells, 99)).toBe(-1);
  });

  it('is UNCHANGED by the read-through: a merged tile re-roots to the WRAPPER', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ PINNED RATHER THAN LEFT TO BE REDISCOVERED. A `Users › alex` tile │
    // │  reads as two folders and a reader might reasonably expect a click to  │
    // │  land on the inner one. It does not, and it must not: the cell's       │
    // │  `nodeId` is the WRAPPER's (`shared/ipc.ts` — "its `nodeId` is still   │
    // │  the parent's"), so this function's `kind: 'node'` row returns the     │
    // │  wrapper and the map re-roots there.                                   │
    // │                                                                        │
    // │  That is the right answer and it costs nothing, because the new map is │
    // │  laid out from the wrapper and RE-HOISTS: the same dominant chain is   │
    // │  followed again, so the reader lands looking at exactly the interior   │
    // │  the tile was showing them. Re-rooting at the inner link instead would │
    // │  skip a level of the tree that the breadcrumb then could not name.     │
    // │                                                                        │
    // │  `hoistedNames` is therefore not in `ZoomTargetCell` at all, and this  │
    // │  test is here so that adding it looks like the change of behaviour it  │
    // │  would be.                                                             │
    // │                                                                        │
    // │  ⚠️ `isDir` JOINED THE NARROWING UNDER EXACTLY THAT RULE and the       │
    // │  change of behaviour was the point: the file case above. This case is  │
    // │  the control for it — a read-through wrapper is a DIRECTORY, so the    │
    // │  new field leaves it answering what it always answered.                │
    // └───────────────────────────────────────────────────────────────────────┘
    const merged = { kind: 'node', nodeId: 7, parentCell: 0, isDir: true, hoistedNames: ['alex'] };
    expect(zoomTargetNode([cells[0] ?? merged, merged], 1)).toBe(7);
    expect(zoomTargetNode(cells, 1)).toBe(zoomTargetNode([cells[0] ?? merged, merged], 1));
  });
});

describe('foldFocusNode — where a click on a fold sends the INSPECTOR', () => {
  const cells = [
    { kind: 'node', nodeId: 0, parentCell: -1, isDir: true }, //     0 root
    { kind: 'node', nodeId: 7, parentCell: 0, isDir: true }, //      1 a folder
    { kind: 'smaller', nodeId: -1, parentCell: 1, isDir: false }, // 2 its fold
    { kind: 'hidden', nodeId: -1, parentCell: 0, isDir: false }, //  3 hidden space
    { kind: 'smaller', nodeId: -1, parentCell: 3, isDir: false }, // 4 a fold under hidden space
    // The exploded fold: parent CELL is the root, owner is the promoted folder.
    { kind: 'smaller', nodeId: -1, parentCell: 0, isDir: false, explodedNodeId: 7 }, // 5
    { kind: 'node', nodeId: 9, parentCell: 0, isDir: false }, //     6 a FILE
  ];

  it('answers with the folder the fold is the tail of', () => {
    expect(foldFocusNode(cells, 2)).toBe(7);
  });

  it('prefers the EXPLODED owner over the parent cell, and they differ', () => {
    // ⚠️ ON AN EXPLODED MAP THE FOLD'S `parentCell` IS THE ROOT. A promoted
    // level puts two parents' children in one rect, so following the cell link
    // answers with the volume — the one subject the reader can already see.
    // `explodedNodeId` is the folder that provably contains every item in it.
    expect(foldFocusNode(cells, 5)).toBe(7);
    expect(cells[5]?.parentCell).toBe(0);
  });

  it('answers for FOLDS only', () => {
    // A node has its own re-root and hidden space has nothing under it. Neither
    // may fall through to a parent's id, or a click on hidden space would put
    // the inspector on the volume as if the two were the same gesture.
    expect(foldFocusNode(cells, 1)).toBe(-1);
    expect(foldFocusNode(cells, 3)).toBe(-1);
    expect(foldFocusNode(cells, 99)).toBe(-1);
  });

  it('refuses a fold whose parent is not a real node', () => {
    expect(foldFocusNode(cells, 4)).toBe(-1);
  });

  it('refuses a negative owner rather than passing it on', () => {
    // The wire's capability rule at its last mile, on this path too.
    expect(
      foldFocusNode(
        [
          { kind: 'node', nodeId: -1, parentCell: -1, isDir: true },
          { kind: 'smaller', nodeId: -1, parentCell: 0, isDir: false },
        ],
        1,
      ),
    ).toBe(-1);
  });

  it('leaves zoomTargetNode and foldFocusNode disjoint on every cell', () => {
    // The gesture path asks one and then the other; a cell that answered both
    // would re-root AND move the inspector on one click.
    //
    // ⚠️ THE FILE AT CELL 6 IS WHY THIS SWEEP IS NOT VACUOUS SINCE THE FILE
    // REFUSAL. Disjointness held before it by kind alone — `'node'` answered
    // the first and `'smaller'` the second — so a cell that now answers NEITHER
    // is the first thing here that could have gone the other way. It must not
    // fall through to `foldFocusNode` and put the inspector on the file's
    // PARENT, which would be a click on one thing describing another.
    for (let i = 0; i < cells.length; i += 1) {
      const zoom = zoomTargetNode(cells, i);
      const fold = foldFocusNode(cells, i);
      expect(zoom >= 0 && fold >= 0, `cell ${i} answers both`).toBe(false);
    }
    expect(zoomTargetNode(cells, 6)).toBe(-1);
    expect(foldFocusNode(cells, 6)).toBe(-1);
  });
});

describe('largestDirChild — ⌘↓’s target', () => {
  /** A depth-1 run as `topSlice` hands it over: `[from, to)` past the root cell. */
  const run = (
    ...children: readonly { kind: string; nodeId: number; isDir: boolean; sizeBytes: number }[]
  ): readonly { kind: string; nodeId: number; isDir: boolean; sizeBytes: number }[] => [
    { kind: 'node', nodeId: 0, isDir: true, sizeBytes: 1_000 }, // the root cell, never a candidate
    ...children,
  ];

  const dir = (nodeId: number, sizeBytes: number) => ({ kind: 'node', nodeId, isDir: true, sizeBytes });
  const file = (nodeId: number, sizeBytes: number) => ({ kind: 'node', nodeId, isDir: false, sizeBytes });

  it('skips a file that is larger than every folder beside it', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE CASE THE KEY EXISTS TO SURVIVE, AND IT IS NOT AN EXOTIC ONE.   │
    // │  A volume whose biggest depth-1 item is one huge disk image is a       │
    // │  laptop. Before the file refusal this key took the largest child       │
    // │  WHATEVER IT WAS, so it was the last remaining route into the empty    │
    // │  map — and the worst one, because there is no tile under a cursor to   │
    // │  explain what just happened.                                          │
    // └───────────────────────────────────────────────────────────────────────┘
    const cells = run(file(9, 900), dir(7, 100), dir(8, 50));
    expect(largestDirChild(cells, 1, cells.length)).toBe(7);
  });

  it('is UNCHANGED where every child is a folder', () => {
    // The negative half: the skip must not become a different ranking.
    const cells = run(dir(7, 100), dir(8, 900), dir(9, 50));
    expect(largestDirChild(cells, 1, cells.length)).toBe(8);
  });

  it('answers -1 — do nothing — when no child is a folder at all', () => {
    // Every candidate was considered and none of them is somewhere to be. The
    // caller dispatches nothing rather than substituting a verb.
    const cells = run(file(9, 900), file(10, 100));
    expect(largestDirChild(cells, 1, cells.length)).toBe(-1);
  });

  it('never takes a fold or hidden space, whatever the layout put first', () => {
    // The rule the old comment in `main.ts` was written for, kept: the fold and
    // the hidden tile are depth-1 cells too, and both carry `isDir: false` AND
    // a negative id, so two independent fields refuse them.
    const cells = run(
      { kind: 'smaller', nodeId: -1, isDir: false, sizeBytes: 9_000 },
      { kind: 'hidden', nodeId: -1, isDir: false, sizeBytes: 8_000 },
      dir(7, 10),
    );
    expect(largestDirChild(cells, 1, cells.length)).toBe(7);
  });

  it('refuses a negative id even on a cell that claims to be a directory', () => {
    // The wire's capability rule at its last mile, on this path too — the same
    // check `zoomTargetNode` makes, for the same reason.
    const cells = run({ kind: 'node', nodeId: -1, isDir: true, sizeBytes: 9_000 });
    expect(largestDirChild(cells, 1, cells.length)).toBe(-1);
  });

  it('answers -1 for an empty slice rather than reading past it', () => {
    expect(largestDirChild(run(dir(7, 10)), 1, 1)).toBe(-1);
    expect(largestDirChild([], 1, 4)).toBe(-1);
  });

  it('is what main.ts’s ⌘↓ actually calls', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE HALF THE ARITHMETIC ABOVE CANNOT REACH. `main.ts` is           │
    // │  orchestrator-owned and is not importable in this suite — it touches   │
    // │  `document` at module scope and `vitest.config.ts` sets no jsdom — so  │
    // │  the rule above is true of a function nobody is obliged to call. This  │
    // │  is the assertion that `descendLargest` calls it rather than keeping a │
    // │  second copy of the ranking loop, which is gotcha 12's shape one file  │
    // │  over: a duplicate that only diverges where no test can see it.        │
    // │                                                                       │
    // │  ⚠️ IT IS RED UNTIL THE PROPOSED main.ts DIFF IS APPLIED, on purpose.  │
    // │  A green pin here before the handover would be a pin on the defect.    │
    // └───────────────────────────────────────────────────────────────────────┘
    // ⚠️ ASSERTED AS BOOLEANS WITH THEIR OWN MESSAGES rather than with
    // `toContain` on the file: a failed `toContain` prints the whole of
    // `main.ts` into the run, which buries the one line that says what to do.
    const source = strip(MAIN_SRC);
    const at = source.indexOf('function descendLargest');
    expect(at, 'main.ts has no descendLargest at all').toBeGreaterThan(-1);
    const body = source.slice(at, source.indexOf('\n}', at));
    expect(
      body.includes('largestDirChild('),
      'descendLargest does not call largestDirChild — the proposed main.ts diff is unapplied',
    ).toBe(true);
    // And the loop it replaces is gone rather than left beside it: two rankings
    // is one ranking and one liability.
    expect(body.includes('bestBytes'), 'the old ranking loop is still in descendLargest').toBe(false);
  });
});

// --- the pointer machine -----------------------------------------------------

describe('the pointer machine', () => {
  it('starts idle and commits nothing', () => {
    const p = createPointer();
    expect(p.phase).toBe('idle');
    expect(release(p, 5, 5)).toEqual({ type: 'none' });
  });

  it('a plain press and release is a zoom', () => {
    const p = createPointer();
    press(p, 10, 10, 4, false);
    expect(p.phase).toBe('pressed');
    expect(release(p, 10, 10)).toEqual({ type: 'zoom', cell: 4 });
    expect(p.phase).toBe('idle');
  });

  it('a command press and release is a toggle', () => {
    const p = createPointer();
    press(p, 10, 10, 4, true);
    expect(release(p, 10, 10)).toEqual({ type: 'toggle', cell: 4 });
  });

  it('a press on nothing commits nothing', () => {
    const p = createPointer();
    press(p, 10, 10, NO_CELL, false);
    expect(release(p, 10, 10)).toEqual({ type: 'none' });
    press(p, 10, 10, NO_CELL, true);
    expect(release(p, 10, 10)).toEqual({ type: 'none' });
  });

  it('holds the click through a sub-slop wobble', () => {
    // A mouse moves a pixel or two between the down and the up of an ordinary
    // click. Without the slop those clicks commit an empty marquee, which
    // CLEARS the selection the user just built.
    const p = createPointer();
    press(p, 100, 100, 4, false);
    expect(move(p, 102, 102)).toBe(false);
    expect(p.phase).toBe('pressed');
    expect(release(p, 102, 102)).toEqual({ type: 'zoom', cell: 4 });
  });

  it('promotes at the slop boundary, on the Euclidean distance', () => {
    const p = createPointer();
    press(p, 0, 0, 4, false);
    // Just inside: 2.8, 2.8 is 3.96 of travel.
    expect(move(p, 2.8, 2.8)).toBe(false);
    // Exactly on the boundary promotes: the rule is "at least 4px".
    expect(move(p, DRAG_SLOP_PX, 0)).toBe(true);
    expect(p.phase).toBe('dragging');
    expect(isMarqueeing(p)).toBe(true);
  });

  it('refuses a per-axis reading of the slop', () => {
    // A diagonal wobble of 3px on each axis is 4.2px of travel; a per-axis test
    // would call that a click.
    const p = createPointer();
    press(p, 0, 0, 4, false);
    expect(move(p, 3, 3)).toBe(true);
  });

  it('a drag commits a marquee carrying both corners, unnormalised', () => {
    const p = createPointer();
    press(p, 200, 150, 4, false);
    move(p, 100, 50);
    expect(release(p, 90, 40)).toEqual({ type: 'marquee', x0: 200, y0: 150, x1: 90, y1: 40 });
  });

  it('NEVER marquees from a command press, however far it travels', () => {
    // Command means exactly one thing here — toggle this one tile — because
    // `setSelection` REPLACES and a modifier that means "add" on click and
    // "replace" on drag is a modifier nobody can predict.
    const p = createPointer();
    press(p, 0, 0, 4, true);
    expect(move(p, 400, 400)).toBe(false);
    expect(p.phase).toBe('pressed');
    expect(release(p, 400, 400)).toEqual({ type: 'toggle', cell: 4 });
  });

  it('reports no overlay change for a move that did not move', () => {
    const p = createPointer();
    press(p, 0, 0, 4, false);
    move(p, 40, 40);
    expect(move(p, 40, 40)).toBe(false);
    expect(move(p, 41, 40)).toBe(true);
  });

  it('ignores a move while idle', () => {
    const p = createPointer();
    expect(move(p, 10, 10)).toBe(false);
    expect(p.phase).toBe('idle');
  });

  it('cancels a drag without committing it', () => {
    // Escape mid-drag must not commit the marquee it was drawing and must not
    // zoom either. That is why cancel is its own function.
    const p = createPointer();
    press(p, 0, 0, 4, false);
    move(p, 100, 100);
    cancel(p);
    expect(p.phase).toBe('idle');
    expect(isMarqueeing(p)).toBe(false);
    expect(release(p, 100, 100)).toEqual({ type: 'none' });
  });

  it('lets a new press restart a gesture stuck in dragging', () => {
    // A `pointerup` delivered to another element — which happens when a drag
    // leaves the window — must not swallow the next click.
    const p = createPointer();
    press(p, 0, 0, 4, false);
    move(p, 100, 100);
    press(p, 5, 5, 9, false);
    expect(p.phase).toBe('pressed');
    expect(release(p, 5, 5)).toEqual({ type: 'zoom', cell: 9 });
  });
});

// --- the gesture gate --------------------------------------------------------

describe('the gesture gate', () => {
  /** Every dispatch, in order. An empty log is the assertion that matters most here. */
  function recorder(grantAccessOffered: boolean = false): { log: string[]; ctx: GestureContext } {
    const log: string[] = [];
    const actions: TreemapActions = {
      reroot: (id) => log.push(`reroot:${id}`),
      focus: (id) => log.push(`focus:${id}`),
      select: (ids) => log.push(`select:${ids.join(',')}`),
      toggleSelect: (id) => log.push(`toggle:${id}`),
      clearSelection: () => log.push('clear'),
      openFdaSettings: () => log.push('fda'),
    };
    return {
      log,
      ctx: {
        cells: [
          { kind: 'node', nodeId: 0, parentCell: -1, isDir: true }, //  0 root
          { kind: 'node', nodeId: 7, parentCell: 0, isDir: true }, //   1 a folder
          { kind: 'smaller', nodeId: -1, parentCell: 1, isDir: false }, // 2 its fold
          { kind: 'hidden', nodeId: -1, parentCell: 0, isDir: false }, //  3 hidden space
          // The exploded fold: its parent CELL is the root, and its owner is
          // the promoted folder that has no tile of its own.
          { kind: 'smaller', nodeId: -1, parentCell: 0, isDir: false, explodedNodeId: 7 }, // 4
          { kind: 'node', nodeId: 9, parentCell: 0, isDir: false }, //   5 a FILE
        ],
        actions,
        marqueeNodes: () => [7],
        grantAccessOffered,
      },
    };
  }

  it('dispatches NOTHING on the release that follows an Escape mid-drag', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE REGRESSION. Escape mid-marquee cancels the pointer machine,  │
    // │  which puts it back in `'idle'` — and an idle `release` answers      │
    // │  `{type: 'none'}`, which is the CLICKED-BARE-CANVAS gesture, which   │
    // │  CLEARS THE SELECTION. So without the gate, Escape abandons the      │
    // │  marquee and then destroys the selection the user built before it,   │
    // │  a moment later, on the button release. It reads as the app          │
    // │  forgetting things at random rather than as an Escape bug.           │
    // └─────────────────────────────────────────────────────────────────────┘
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();

    gate.arm();
    press(p, 0, 0, 1, false);
    expect(move(p, DRAG_SLOP_PX + 1, 0)).toBe(true);
    expect(p.phase).toBe('dragging');

    expect(abandonGesture(gate, p)).toBe(true);
    commitGesture(gate, p, ctx, DRAG_SLOP_PX + 1, 0);
    expect(log).toEqual([]);

    // And the suppression is spent, not sticky: a fresh press and release on
    // bare canvas still clears, which is Escape's job reachable with the mouse.
    gate.arm();
    press(p, 10, 10, NO_CELL, false);
    commitGesture(gate, p, ctx, 10, 10);
    expect(log).toEqual(['clear']);
  });

  it("counts 'pressed' as live, not only 'dragging'", () => {
    // Escape with the button down on a tile: without this the cancel answers
    // "nothing was in flight", the release then ZOOMS, and the map moves under
    // the key the user pressed to make it stop.
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();

    gate.arm();
    press(p, 0, 0, 1, false);
    expect(p.phase).toBe('pressed');
    expect(abandonGesture(gate, p)).toBe(true);
    commitGesture(gate, p, ctx, 0, 0);
    expect(log).toEqual([]);
  });

  it('answers false when nothing was in flight, and suppresses nothing', () => {
    // The answer is what `main.ts` reads: `true` means "that Escape was spent",
    // so a `false` that lied would eat the whole Escape chain — the filter, the
    // selection, the way back to the picker.
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();

    expect(abandonGesture(gate, p)).toBe(false);

    gate.arm();
    press(p, 4, 4, 1, false);
    commitGesture(gate, p, ctx, 4, 4);
    expect(log).toEqual(['reroot:7']);
  });

  it('suppresses the release after a pointercancel too', () => {
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();

    gate.arm();
    press(p, 0, 0, 1, false);
    gate.interrupt();
    cancel(p);
    commitGesture(gate, p, ctx, 0, 0);
    expect(log).toEqual([]);
  });

  it('re-arms at the PRESS, so a release that never arrives is forgotten', () => {
    // The window losing the pointer, or a capture broken by something else. The
    // press is the one event guaranteed to start any gesture that could be.
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();

    gate.interrupt();
    gate.arm();
    press(p, 4, 4, 1, false);
    commitGesture(gate, p, ctx, 4, 4);
    expect(log).toEqual(['reroot:7']);
  });

  it('sends a click on a FOLD to the inspector, and never to the map', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE SAME OUTCOME TYPE, A DIFFERENT VERB, AND THAT IS THE WHOLE OF  │
    // │  THE CHANGE. `release` still answers `{type: 'zoom'}` — it is a click  │
    // │  that did not travel — and the map's own rule about what a fold means  │
    // │  is what turns it into a `focus`. Reading it out of the pointer machine │
    // │  instead would put a map decision in a file that knows nothing about   │
    // │  folds.                                                                │
    // │                                                                        │
    // │  ⚠️ THE RAIL THEN LISTS THE PARENT'S CHILDREN — the drawn tiles plus    │
    // │  the fold's own row — and does NOT enumerate what is inside the fold.   │
    // │  That is the honest state today, and this gesture makes the deferred    │
    // │  rail-children item load-bearing: it is now the only way to ask about   │
    // │  a fold's contents, where the withdrawn re-root at least made them      │
    // │  appear on the map.                                                     │
    // └───────────────────────────────────────────────────────────────────────┘
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();

    gate.arm();
    press(p, 4, 4, 2, false); // cell 2 is the fold inside the folder
    commitGesture(gate, p, ctx, 4, 4);
    expect(log).toEqual(['focus:7']);
  });

  it('dispatches NOTHING for a plain click on a FILE tile', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE EMPTY LOG IS THE ASSERTION. A file is `kind: 'node'` with a    │
    // │  real id, so before the refusal this released as `reroot:9` and drew a │
    // │  map with nothing in it. The gesture is now a NO-OP rather than a      │
    // │  redirect: hover already puts the file in the rail, and the rail       │
    // │  already offers `Add to bin` and `Reveal`, so there is nothing a       │
    // │  substitute verb would add — and every substitute (focus the parent,   │
    // │  select it) would be a click doing something the reader did not ask    │
    // │  for on the tile they pointed at.                                      │
    // │                                                                       │
    // │  ⚠️ AND IT MUST NOT REACH `foldFocusNode` OR THE HIDDEN ARM either,    │
    // │  which is what an empty log checks and a `not.toContain('reroot:9')`   │
    // │  would not.                                                            │
    // └───────────────────────────────────────────────────────────────────────┘
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder(true);

    gate.arm();
    press(p, 4, 4, 5, false); // cell 5 is the file
    commitGesture(gate, p, ctx, 4, 4);
    expect(log).toEqual([]);
  });

  it('still lets ⌘-click STAGE a file, because that is what the bin is for', () => {
    // The negative half of the rule above, and the one that would make the
    // refusal a regression if it were drawn one step too wide: the zoom verb
    // does not apply to a file; every other verb does. `commitGesture`'s
    // `'toggle'` arm asks `kind` and the id and deliberately not `isDir`.
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();

    gate.arm();
    press(p, 4, 4, 5, true);
    commitGesture(gate, p, ctx, 4, 4);
    expect(log).toEqual(['toggle:9']);
  });

  it('sends the EXPLODED fold to its owner rather than to the volume', () => {
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();

    gate.arm();
    press(p, 4, 4, 4, false); // cell 4 is the exploded fold, parentCell 0
    commitGesture(gate, p, ctx, 4, 4);
    expect(log).toEqual(['focus:7']);
  });

  it('dispatches nothing for a click on hidden space that offers no route', () => {
    // Neither verb. There is no folder under it and no subject to inspect —
    // the residual is a fact about the volume, not a place — and with no
    // refusal behind it there is nothing a permission would recover either.
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder(false);

    gate.arm();
    press(p, 4, 4, 3, false);
    commitGesture(gate, p, ctx, 4, 4);
    expect(log).toEqual([]);
  });

  it('opens System Settings for a click on a hidden tile that DOES offer one', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE TILE IS THE LINK, BECAUSE THERE IS NO DOM INSIDE A CANVAS.   │
    // │  The docked Full Disk Access band came off the screen — a ~120px     │
    // │  card with a violet primary button, the brightest thing on a data    │
    // │  screen — and the hatched tile absorbed its whole story: the cause,  │
    // │  the count, and the route. A `fillText` cannot be a `<button>`, so   │
    // │  the rectangle is.                                                   │
    // │                                                                     │
    // │  The gate is the SAME predicate that prints `Grant access` on it     │
    // │  (`offersGrantAccess`), which is what stops a rectangle opening      │
    // │  System Settings with no invitation on it.                          │
    // └─────────────────────────────────────────────────────────────────────┘
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder(true);

    gate.arm();
    press(p, 4, 4, 3, false);
    commitGesture(gate, p, ctx, 4, 4);
    expect(log).toEqual(['fda']);
  });

  it('never opens System Settings from a NODE or a FOLD, however it is offered', () => {
    // The narrowing that keeps a canvas from doing everything `AppActions` can:
    // only `kind: 'hidden'` reaches the verb, whatever the permission says.
    for (const cellIndex of [1, 2, 4]) {
      const gate = createGestureGate();
      const p = createPointer();
      const { log, ctx } = recorder(true);
      gate.arm();
      press(p, 4, 4, cellIndex, false);
      commitGesture(gate, p, ctx, 4, 4);
      expect(log).not.toContain('fda');
    }
  });

  it('dispatches the three live outcomes', () => {
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();

    gate.arm();
    press(p, 0, 0, 1, true);
    commitGesture(gate, p, ctx, 0, 0);

    gate.arm();
    press(p, 0, 0, 1, false);
    move(p, 100, 100);
    commitGesture(gate, p, ctx, 100, 100);

    expect(log).toEqual(['toggle:7', 'select:7']);
  });

  it('dispatches nothing for a marquee with no map under it', () => {
    // `null` from `marqueeNodes` is "there was no map", which is a different
    // thing from "the drag caught nothing" — and only the second one clears.
    const gate = createGestureGate();
    const p = createPointer();
    const { log, ctx } = recorder();
    const noMap: GestureContext = { ...ctx, marqueeNodes: () => null };

    gate.arm();
    press(p, 0, 0, 1, false);
    move(p, 100, 100);
    commitGesture(gate, p, noMap, 100, 100);
    expect(log).toEqual([]);
  });
});

describe('mapClientPoint — the three pixel spaces the well works in', () => {
  it('is the same number in both spaces while the map is drawn at its own size', () => {
    // Which is every moment except the resize window, and is exactly why the
    // mix-up below was invisible for the whole of this phase.
    const at = createWellPoint();
    mapClientPoint(at, 300, 250, 16, 104, 1, 1);
    expect(at).toEqual({ wellX: 284, wellY: 146, layoutX: 284, layoutY: 146 });
  });

  it('writes into the caller’s point rather than making one', () => {
    // The flat-heap criterion (P0.5): this runs on every `pointermove` AND once
    // per frame from `pointerCell`, so the object is allocated at mount.
    const at = createWellPoint();
    mapClientPoint(at, 300, 250, 16, 104, 1, 1);
    const first = at;
    mapClientPoint(at, 10, 20, 0, 0, 1, 1);
    expect(at).toBe(first);
    expect(at).toEqual({ wellX: 10, wellY: 20, layoutX: 10, layoutY: 20 });
  });

  it('separates them the moment the view is stretching cells it has not relaid', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE REGRESSION, AND IT IS DESTRUCTIVE RATHER THAN COSMETIC.       │
    // │                                                                      │
    // │  A resize stretches the cells on screen (`scaleX = cssWidth /         │
    // │  map.width`) until the 150 ms debounced re-layout lands — CONTINUOUSLY│
    // │  while a window is being dragged. The press used to be recorded in    │
    // │  LAYOUT space while `move`, `release` and `marqueeNodes` all spoke    │
    // │  WELL space, so during that window `move`'s slop test compared a well │
    // │  x against a layout x0. An ordinary CLICK then read as travel of      │
    // │  hundreds of pixels, became a marquee, caught nothing, and dispatched │
    // │  `select([])` — clearing the selection the user had just built. That  │
    // │  is precisely the failure `DRAG_SLOP_PX` exists to prevent, arriving  │
    // │  by the one road the slop cannot see. And the rectangle a real drag   │
    // │  committed was wrong too, since `marqueeNodes` divides all four       │
    // │  corners by the scale and the origin had already been divided once.   │
    // └───────────────────────────────────────────────────────────────────────┘
    const at = createWellPoint();
    mapClientPoint(at, 300, 250, 16, 104, 2, 0.5);
    // The hand is where the hand is...
    expect(at.wellX).toBe(284);
    expect(at.wellY).toBe(146);
    // ...and the cells are somewhere else entirely.
    expect(at.layoutX).toBe(142);
    expect(at.layoutY).toBe(292);
  });

  it('refuses to divide by a scale of zero', () => {
    // A map with no width gives a scale of 0, and an Infinity handed to the hit
    // test is a press that resolves to whatever the binary search does with it.
    const at = createWellPoint();
    mapClientPoint(at, 300, 250, 16, 104, 0, 0);
    expect(at.layoutX).toBe(284);
    expect(at.layoutY).toBe(146);
    expect(Number.isFinite(at.layoutX)).toBe(true);
  });
});

// --- one conversion, or hover and click disagree -----------------------------

/**
 * A map of two tiles side by side, in LAYOUT pixels, in the shape
 * `hitTestTreemap` reads. Tile 1 is `[0, 100)`, tile 2 is `[100, 200)`.
 *
 * The engine's own `TreemapLayout` carries `size: bigint` and a `Uint32Array`
 * of offsets; this is the structural subset the hit test actually reads, which
 * is the same subset `TreemapDeps.hitTest` is declared over — so the cast at the
 * call site below is `main.ts`'s cast, tested rather than assumed.
 */
const TWO_TILES = {
  cells: [
    { parentCell: -1, depth: 0, x: 0, y: 0, w: 200, h: 200, kind: 'node', nodeId: -1 },
    { parentCell: 0, depth: 1, x: 0, y: 0, w: 100, h: 200, kind: 'node', nodeId: 11 },
    { parentCell: 0, depth: 1, x: 100, y: 0, w: 100, h: 200, kind: 'node', nodeId: 22 },
  ],
  depthOffsets: [0, 1, 3],
};

/** The engine's real hit test, adapted exactly as `main.ts` adapts it. */
function hitTwoTiles(x: number, y: number): number | null {
  return hitTestTreemap(TWO_TILES as unknown as TreemapLayout, x, y);
}

describe('the well’s rect is the only rect — hover and click at the same pixel', () => {
  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️⚠️ THE WORST BUG ON THIS BRANCH, AND WHAT MAKES IT UNREPEATABLE.       │
  // │                                                                          │
  // │  `main.ts` owned a `pointermove` listener that turned the event's CLIENT  │
  // │  coordinates into map coordinates by subtracting `#chart`'s rect. The     │
  // │  cells are laid out in `.tm-well`, which `components.css` insets from     │
  // │  `#chart` by `--tm-well-pad` — 8px — so HOVER resolved 8px down and right │
  // │  of the cursor while CLICK, which came through the view's own conversion, │
  // │  resolved correctly. Hovering 4px inside a tile named its NEIGHBOUR; a    │
  // │  click on that same pixel re-rooted to the tile under the cursor          │
  // │  [verified: launching]. It hit the product's central promise — "the       │
  // │  inspector follows the cursor" — at every tile edge on the map.           │
  // │                                                                          │
  // │  It read as correct to anybody auditing it because the comment above the  │
  // │  listener said the listeners were "attached to the chart's WELL".         │
  // │                                                                          │
  // │  ⚠️ A UNIT TEST CANNOT CATCH AN 8px OFFSET BY MEASURING ONE PATH. It      │
  // │  catches it by making there be only one path: the first test below is the │
  // │  ARITHMETIC (the 8px decides which tile, so nothing here is vacuous), and │
  // │  the two after it are the STRUCTURE — main converts nothing, and this     │
  // │  file converts in one place. Take either away and the two paths can drift │
  // │  apart again; this suite has no jsdom to catch them at it.                │
  // └───────────────────────────────────────────────────────────────────────────┘

  /** `#chart` at (16, 104); `.tm-well` 8px inside it, per `--tm-well-pad`. */
  const CHART = { left: 16, top: 104 };
  const WELL = { left: CHART.left + 8, top: CHART.top + 8 };

  it('resolves a point 4px inside the second tile to the SECOND tile', () => {
    // Client x 128 is well x 104 — 4px past the boundary at 100.
    const at = createWellPoint();
    mapClientPoint(at, 128, 200, WELL.left, WELL.top, 1, 1);
    expect(at.wellX).toBe(104);
    expect(hitTwoTiles(at.layoutX, at.layoutY)).toBe(2);
  });

  it('names the neighbour from the chart’s rect — the defect, in numbers', () => {
    // ⚠️ THIS IS WHAT MAKES THE TEST ABOVE NON-VACUOUS. The wrong element's
    // origin moves the resolved point by exactly the well pad, and 4px inside a
    // boundary that is a DIFFERENT TILE: the neighbour the rail was describing
    // while the click re-rooted somewhere else, which is the reported symptom
    // reproduced in arithmetic.
    const at = createWellPoint();

    // Client x 116 is 8px inside the first tile by the well, and exactly on the
    // second tile's edge by the chart — containment is half-open, so the 8px is
    // the whole of the disagreement.
    mapClientPoint(at, 116, 200, WELL.left, WELL.top, 1, 1);
    expect(hitTwoTiles(at.layoutX, at.layoutY)).toBe(1);
    mapClientPoint(at, 116, 200, CHART.left, CHART.top, 1, 1);
    expect(hitTwoTiles(at.layoutX, at.layoutY)).toBe(2);

    // And it is 8px on BOTH axes, which is why the symptom was "down and to the
    // right" rather than a horizontal shift.
    mapClientPoint(at, 128, 200, WELL.left, WELL.top, 1, 1);
    const right = { x: at.wellX, y: at.wellY };
    mapClientPoint(at, 128, 200, CHART.left, CHART.top, 1, 1);
    expect(at.wellX - right.x).toBe(8);
    expect(at.wellY - right.y).toBe(8);
  });

  it('asks ONE function for the cell, whichever verb is asking', () => {
    // ⚠️ THE PROPERTY THE BRIEF ASKED FOR — "the hover path and the click path
    // resolve the same client point to the same cell" — STATED WHERE IT CAN GO
    // RED. It is not an equality this suite can measure by calling two paths,
    // because after the fix there is only one: `locate()` writes `at`, and both
    // the press and `pointerCell()` hand `at.layoutX/at.layoutY` to
    // `pressableCell`. Two call sites, one spelling, and this is what notices
    // when somebody adds a third.
    const source = strip(TREEMAP_SRC);
    expect(count(source, 'pressableCell(at.layoutX, at.layoutY)')).toBe(2);
    // `locate` is what feeds them: the press, the marquee move, the release and
    // the hover.
    expect(count(source, 'locate(')).toBe(5);
  });

  it('leaves the renderer with exactly one file that turns a client point into an element’s', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE STRUCTURAL HALF, AND IT IS THE HALF THAT ACTUALLY CLOSES THIS.│
    // │  The arithmetic above is true of a function nobody is obliged to call; │
    // │  this is the assertion that the app has no SECOND place to do the sum. │
    // │  Text-based for `renderer-element-contract.test.ts`'s reason: there is │
    // │  no jsdom here, and the question is what the FILES say.                │
    // │                                                                      │
    // │  It sweeps for `clientX -`, which is the defect's exact shape and not  │
    // │  merely for a rect: `views/context-menu.ts` legitimately measures its  │
    // │  own popup to clamp it into the viewport, and a rule that forbade that │
    // │  would be a rule somebody has to exempt their way around.              │
    // │                                                                      │
    // │  ⚠️⚠️ `main.ts` IS EXCLUDED AND THE EXCLUSION IS TEMPORARY. It still  │
    // │  carries the defective `pointermove` listener as this is written,     │
    // │  because it is orchestrator-owned and this agent may not edit it —    │
    // │  the diff is in this agent's report. THE COMMIT THAT APPLIES IT MUST  │
    // │  DELETE `main.ts` FROM `EXEMPT` BELOW, at which point the sweep covers │
    // │  every renderer file and the class is shut for good. Leaving the      │
    // │  exemption behind leaves the one file the bug actually shipped in     │
    // │  outside the only test that would notice it coming back.              │
    // └───────────────────────────────────────────────────────────────────────┘
    // `main.ts` is GONE from this set, and its removal is the point of the
    // commit that applied the handover patch: the pointer listeners now live in
    // `views/treemap.ts`, so main holds no coordinate at all and the sweep
    // covers every renderer file. `views/treemap.ts` is the one permitted
    // reader of a client point, which is the whole invariant.
    const EXEMPT = new Set([path.join('views', 'treemap.ts')]);

    const rendererDir = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '../src/renderer',
    );
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (!entry.name.endsWith('.ts')) continue;
        const rel = path.relative(rendererDir, full);
        if (EXEMPT.has(rel)) continue;
        const source = strip(readFileSync(full, 'utf8'));
        if (source.includes('clientX -') || source.includes('clientY -')) offenders.push(rel);
      }
    };
    walk(rendererDir);
    expect(offenders).toEqual([]);
  });

  it('reads the well’s rect in exactly two places, and converts a POINT in one', () => {
    const source = strip(TREEMAP_SRC);
    // `measure()` asks the rect for a SIZE — a question with no origin in it —
    // and `locate()` asks it for an ORIGIN. Nothing else may ask it anything.
    expect(count(source, 'getBoundingClientRect')).toBe(2);
    // The definition, and the single call inside `locate()`.
    expect(count(source, 'mapClientPoint(')).toBe(2);
  });
});

// --- the provisional map -----------------------------------------------------

describe('provisionalSource', () => {
  const TICK = { tops: [{ name: 'Users', bytes: 1 }] };

  it('prefers a settled map over anything a scan is still saying', () => {
    expect(provisionalSource(true, TICK, true)).toBe('settled');
    expect(provisionalSource(true, null, true)).toBe('settled');
  });

  it('draws the map once a tick carries entries', () => {
    expect(provisionalSource(false, TICK, true)).toBe('map');
  });

  it('treats ABSENT and EMPTY tops the same, and both as a bare hatch', () => {
    // ⚠️ `shared/ipc.ts` DISTINGUISHES THEM AS DATA — absent means no `top` has
    // arrived (or the source is a mock, which never sends one); empty means one
    // did and the volume has no top-level entries. They come out the same HERE
    // because a depth-1 map of zero entries is one hatched rectangle claiming
    // to be a layout, and the plain hatch says it without the claim.
    expect(provisionalSource(false, {}, true)).toBe('hatch');
    expect(provisionalSource(false, { tops: [] }, true)).toBe('hatch');
  });

  it('falls back to the hatch when main did not wire the engine in', () => {
    // The same ownership escape hatch `ZoomDeps` has: absent deps must degrade,
    // never break.
    expect(provisionalSource(false, TICK, false)).toBe('hatch');
  });

  it('draws nothing at all before a scan and after the picker', () => {
    // ⚠️ AND IT IS ALSO WHAT THE END OF EVERY SCAN LOOKS LIKE, which is the
    // reading this answer used to be given. `'none'` is a claim about the
    // STATE — no map, no counters — and the state says exactly that for the
    // length of a `tree:treemap` round trip after the last scan finished.
    // `holdsLastFrame` below is what stops that being a blank window.
    expect(provisionalSource(false, null, true)).toBe('none');
  });
});

describe('holdsLastFrame', () => {
  const HELD = 'scan-7';
  const OTHER = 'scan-8';

  it('keeps the picture through the handoff at the end of a scan', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  THE DEFECT, STATED AS ITS OWN ARGUMENTS. `scan-service.ts` finishes   │
    // │  the JOB before it emits `scan:ready`, so `applyJob` has already       │
    // │  nulled `progress` AND `activeScanJobId`; `applyScanReady` then nulls  │
    // │  `treemap`, and `main.ts` only asks for a layout after that. Every     │
    // │  scan therefore passes through "a picture on the canvas, nothing in    │
    // │  the state backing it, no job running" — and the answer there is that  │
    // │  the picture stands.                                                   │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(holdsLastFrame(true, HELD, null)).toBe(true);
  });

  it('keeps it while the scan that painted it is still the one being watched', () => {
    // The other half of the same window: a tick that arrives with no `tops` in
    // it (`provisionalSource` answers `'hatch'`) must not drop a map that is
    // already drawn back to an empty hatch mid-scan.
    expect(holdsLastFrame(true, HELD, HELD)).toBe(true);
  });

  it('discards it the moment a DIFFERENT scan is being watched', () => {
    // ⚠️ THE REQUIREMENT THE HOLD IS PAID FOR WITH. Cancelling a scan and
    // starting another leaves the first one's picture on the canvas, and
    // `watchScan` announces the second one before its first tick can arrive —
    // so this is the only moment the old volume's tiles could be drawn into
    // the new volume's map. `store.applyProgress` refuses a foreign tick for
    // the same reason, one field further out.
    expect(holdsLastFrame(true, HELD, OTHER)).toBe(false);
  });

  it('gives a picture no scan owns to any live scan, and keeps it otherwise', () => {
    // A settled map arrives AFTER its own job has ended, so the view never
    // learns which scan it belongs to and holds `null`. Kept through a handoff
    // (which is the rescan case: the old map stands while the new layout is in
    // flight), discarded for any scan that is actually running.
    expect(holdsLastFrame(true, null, null)).toBe(true);
    expect(holdsLastFrame(true, null, OTHER)).toBe(false);
  });

  it('never claims a frame that was never painted', () => {
    // Before a scan, and at the first tick of one — where the honest picture is
    // the bare hatch and there is nothing to hold. Every other argument is
    // irrelevant once this one is false, which is why it is asked first.
    expect(holdsLastFrame(false, null, null)).toBe(false);
    expect(holdsLastFrame(false, HELD, HELD)).toBe(false);
    expect(holdsLastFrame(false, HELD, null)).toBe(false);
  });
});

describe('the held frame’s three sites', () => {
  // ⚠️ TEXT RATHER THAN BEHAVIOUR, FOR THIS FILE'S STANDING REASON: there is no
  // jsdom here, so `refreshProvisional`, `onMapChanged` and `paintBase` cannot
  // be called. The decision above is a pure function that a caller is under no
  // obligation to ask — these are the assertions that all three DO ask it, and
  // they are gotcha 17's "an exemption in a test is a claim that the excluded
  // region is covered by something else": a fourth site that blanks the canvas
  // without consulting the hold is exactly the shape of the bug being fixed.
  const source = strip(TREEMAP_SRC);

  it('asks the decision at both places the picture can be dropped', () => {
    // `refreshProvisional`'s fall-through (a scan's counters going away) and
    // `onMapChanged`'s null branch (a rescan's map going away) — two roads into
    // the same window, which is why fixing one of them was never enough.
    expect(count(source, 'holdsLastFrame(heldFrame, heldProgress?.jobId ?? null,')).toBe(2);
  });

  it('refuses the clear at the one paint that has nothing left to paint from', () => {
    // The settled frame's cell table is gone by then, so this is the guard that
    // survives every repaint arriving on the same notification — the selection
    // reset that rides `applyScanReady` above all.
    expect(count(source, 'if (heldFrame && provisionalCells.length === 0) return;')).toBe(1);
  });

  it('gives the start of a scan its own way into the decision', () => {
    // `watchScan` moves no other field this view reads: no map, no counters, no
    // tick. Without the job id in the change detection the discard above has no
    // notification to happen on.
    expect(count(source, 'scanChanged')).toBe(2);
    expect(count(source, 'activeScanJobId !== lastScanJobId')).toBe(1);
  });
});

describe('the tick pairing key', () => {
  it('is the entry’s own name', () => {
    expect(tickKeyFor('node', 'Users')).toBe('Users');
  });

  it('gives the remainder a key no file name can be', () => {
    // ⚠️ IT CONTAINS A NUL, WHICH IS THE ONE BYTE A POSIX NAME CANNOT. A
    // readable sentinel is a directory somebody could create, and the collision
    // would pair a real folder's tile with the hatch and ease one into the
    // other — on a map whose only claim is that area is size.
    expect(PROVISIONAL_REMAINDER_KEY).toContain(String.fromCharCode(0));
    expect(tickKeyFor('hidden', 'anything')).toBe(PROVISIONAL_REMAINDER_KEY);
    expect(tickKeyFor('node', PROVISIONAL_REMAINDER_NAME)).not.toBe(PROVISIONAL_REMAINDER_KEY);
  });

  it('does not call itself hidden space', () => {
    // Hidden space is a FINDING — the settled shortfall the product exists to
    // show. This is a scan that has not finished, and borrowing the word would
    // announce a reconciliation failure on every scan of every healthy disk.
    expect(PROVISIONAL_REMAINDER_NAME).not.toContain('hidden');
  });
});

describe('createTickSlots', () => {
  it('gives one name the same slot on every tick, which is the pairing', () => {
    // ⚠️ THE WHOLE POINT. The subtotals are running, so entries change places
    // between ticks; a positional key would ease two unrelated folders into
    // each other, and a name is the only identity a `top` message has.
    const slots = createTickSlots();
    const first = ['Users', 'Applications', 'System'];
    const reordered = ['Applications', 'System', 'Users'];

    const a = first.map((name) => slots.slotFor(name));
    const b = reordered.map((name) => slots.slotFor(name));

    expect(a).toEqual([0, 1, 2]);
    expect(b).toEqual([1, 2, 0]);
    expect(slots.count).toBe(3);
  });

  it('hands a name it has not seen a NEW slot, above the count', () => {
    // Which is how the view tells an entering tile from a moving one: a slot at
    // or above the count taken before the call is one nothing was drawn at, so
    // the tile appears at its target rather than flying in from a stale rect.
    const slots = createTickSlots();
    slots.slotFor('Users');
    const before = slots.count;
    expect(slots.slotFor('private')).toBeGreaterThanOrEqual(before);
    expect(slots.slotFor('Users')).toBeLessThan(before);
  });

  it('forgets everything on reset, which is a new scan and not a new tick', () => {
    const slots = createTickSlots();
    slots.slotFor('Users');
    slots.slotFor('System');
    slots.reset();
    expect(slots.count).toBe(0);
    expect(slots.slotFor('System')).toBe(0);
  });
});

describe('tickProgress', () => {
  it('runs 0 to 1 across the duration', () => {
    expect(tickProgress(0, DEFAULT_SCAN_TICK_MS, false)).toBe(0);
    expect(tickProgress(100, 200, false)).toBe(0.5);
    expect(tickProgress(200, 200, false)).toBe(1);
  });

  it('clamps rather than overshooting', () => {
    // A tab that was backgrounded mid-ease comes back with a huge elapsed, and
    // an unclamped `t` would place the tiles somewhere past their targets.
    expect(tickProgress(9_000, 200, false)).toBe(1);
    expect(tickProgress(-5, 200, false)).toBe(0);
  });

  it('CUTS under reduced motion, rather than easing faster', () => {
    // `docs/briefs/treemap-context.md`'s motion table: "all become instant
    // cuts". A shorter duration is still motion.
    expect(tickProgress(0, 200, true)).toBe(1);
    expect(tickProgress(1, 200, true)).toBe(1);
  });

  it('cuts when the token has been tuned to nothing', () => {
    expect(tickProgress(0, 0, false)).toBe(1);
    expect(tickProgress(0, Number.NaN, false)).toBe(1);
  });

  it('agrees with the motion table’s 200ms', () => {
    expect(DEFAULT_SCAN_TICK_MS).toBe(200);
  });
});

describe('insetBy', () => {
  it('pulls a stroke half its width inside the tile', () => {
    // A canvas stroke is centred on its path, so a 2px outline on a tile's own
    // rect puts one pixel over the gap and over the neighbour.
    expect(insetBy(100, 2)).toBe(101);
    expect(insetBy(100, 1)).toBe(100.5);
    expect(insetBy(0, 0)).toBe(0);
  });

  it('lets the overlay’s 2px marks COVER the base’s 1px nesting seam', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE ONE INTERACTION THE NESTING STROKE COULD HAVE BROKEN, DONE AS  │
    // │  ARITHMETIC BECAUSE THE SUITE HAS NO PIXELS.                          │
    // │                                                                      │
    // │  The seam is on the BASE canvas and the hover and selection outlines  │
    // │  are on the OVERLAY, which composites above it — so what matters is   │
    // │  whether a mark leaves any of the seam showing beside it. It does     │
    // │  not: a 1px stroke centred half a pixel in occupies [x, x+1), and a   │
    // │  2px stroke centred one pixel in occupies [x, x+2). The mark contains │
    // │  the seam exactly, so a hovered tile reads as a hover rather than as  │
    // │  a hover with a hairline stuck to the inside of it.                   │
    // └───────────────────────────────────────────────────────────────────────┘
    const seamStart = insetBy(0, PALETTE.tileEdgeWidth) - PALETTE.tileEdgeWidth / 2;
    const seamEnd = seamStart + PALETTE.tileEdgeWidth;
    for (const markWidth of [PALETTE.hoverEdgeWidth, PALETTE.selectEdgeWidth]) {
      const markStart = insetBy(0, markWidth) - markWidth / 2;
      const markEnd = markStart + markWidth;
      expect(markStart).toBeLessThanOrEqual(seamStart);
      expect(markEnd).toBeGreaterThanOrEqual(seamEnd);
    }
  });

  it('keeps the selection chip clear of the seam by its whole inset', () => {
    // The chip sits `--tm-select-chip-inset` from the tile's top and right, and
    // the seam occupies the outermost pixel. They never touch, so the chip is
    // not sitting on a line at the small sizes where it only just fits.
    const clearance = PALETTE.selectChipInset - PALETTE.tileEdgeWidth;
    expect(clearance).toBeGreaterThan(0);
    // The smallest tile that carries a chip still has that clearance on both
    // sides plus the chip itself — which is what `chipFits` is asserting.
    const smallest = PALETTE.selectChip + PALETTE.selectChipInset * 2;
    expect(chipFits(smallest, smallest, PALETTE.selectChip, PALETTE.selectChipInset)).toBe(true);
    expect(smallest - PALETTE.tileEdgeWidth * 2).toBeGreaterThan(PALETTE.selectChip);
  });

  it('rounds the seam and the outlines off the SAME radius table', () => {
    // Both call `radiusForDepth`, so a retune moves them together. The seam's
    // own corner is one half-width tighter — it is drawn inside — and must not
    // go negative anywhere the fill still has a corner.
    for (const depth of [1, 2, 5]) {
      for (const h of [TILE_RADIUS_MIN_HEIGHT, 20, 400]) {
        const r = radiusForDepth(depth, h);
        expect(r - PALETTE.tileEdgeWidth / 2).toBeGreaterThan(0);
      }
      // Below the cutoff both are square, so there is no corner to disagree on.
      expect(radiusForDepth(depth, TILE_RADIUS_MIN_HEIGHT - 1)).toBe(0);
    }
  });
});

// --- the proposed main.ts wiring, typechecked --------------------------------

describe('the engine wiring this agent proposes', () => {
  it('compiles: every dep is satisfied by a real engine export', () => {
    // ⚠️ THE POINT OF THIS TEST IS THAT IT TYPECHECKS, and `npm run typecheck
    // -w packages/app` is where that happens — `test/**` is in the app's own
    // tsconfig since Phase 1. If a dep's shape drifts from the engine's, this
    // file stops compiling and the gate leg goes red before the orchestrator
    // applies a proposal that would not have worked.
    //
    // The two casts are the ONLY ones, and they are the sunburst's cast in a
    // new shape: the wire's cells carry `sizeBytes: number` where the engine's
    // carry `size: bigint`, and `depthOffsets` is a plain array rather than a
    // `Uint32Array`, so the two are not structurally assignable however alike
    // they read. Neither function reads either field.
    const deps: TreemapDeps = {
      hitTest: (map, x, y) => hitTestTreemap(map as unknown as TreemapLayout, x, y),
      cellsInRect: (map, x0, y0, x1, y1, out) =>
        engineCellsInRect(map as unknown as TreemapLayout, x0, y0, x1, y1, out),
      formatBytes,
      labelMode: engineLabelMode,
      headerHeight: engineHeaderHeight,
      padForDepth: enginePadForDepth,
      actions: {
        reroot: () => undefined,
        focus: () => undefined,
        select: () => undefined,
        toggleSelect: () => undefined,
        clearSelection: () => undefined,
        openFdaSettings: () => undefined,
      },
      onViewportChange: () => undefined,
      // ⚠️ NO CAST HERE AT ALL, which is the part worth pinning. The engine's
      // `TransitionCell` is deliberately not exported; `ZoomCell` is its
      // structural twin, field for field, so the three functions drop straight
      // in. A field added to one and not the other fails here.
      zoom: {
        matchCells,
        interpolateCells,
        ease: cubicBezier(0.22, 0.61, 0.36, 1),
      },
      // ⚠️ NO CAST HERE EITHER, AND THAT IS THE CLAIM WORTH PINNING. The
      // engine's `TreemapLayout` carries `size: bigint` and a `Uint32Array` of
      // depth offsets; `ProvisionalLayout` is the subset the scan map paints,
      // so the two drop straight in — but only while the fields agree. A field
      // renamed on either side fails right here, at the app's typecheck leg,
      // rather than as a blank canvas during somebody's scan.
      provisional: { layout: layoutProvisional, order: orderTops },
    };

    expect(typeof deps.hitTest).toBe('function');
    expect(deps.labelMode(LABEL_MIN_WIDTH, LABEL_MIN_HEIGHT_NAME_SIZE)).toBe('name-size');
    expect(deps.headerHeight('name-size')).toBe(HEADER_HEIGHT_NAME_SIZE);
    expect(deps.zoom?.ease(0)).toBeCloseTo(0, 6);
    expect(deps.zoom?.ease(1)).toBeCloseTo(1, 6);

    // And the one promise the view leans on that types cannot state: `layout`
    // lays the entries out in exactly `order`'s order, so cell `i` is named by
    // entry `i - 1`. A `Cell` carries no name, and the tick ease pairs by name.
    const tops = [
      { name: 'private', bytes: 2 },
      { name: 'Users', bytes: 9 },
      { name: 'System', bytes: 5 },
    ];
    const map = deps.provisional?.layout(tops, 0, 800, 600);
    const order = deps.provisional?.order(tops) ?? [];
    expect(order.map((t) => t.name)).toEqual(['Users', 'System', 'private']);
    for (let i = 0; i < order.length; i += 1) {
      expect(map?.cells[i + 1]?.size).toBe(BigInt(order[i]?.bytes ?? -1));
    }
    // Nothing on it is addressable: there is no arena until `scan:ready`.
    expect(map?.cells.every((c) => c.kind === 'node' || c.kind === 'hidden')).toBe(true);
  });
});
