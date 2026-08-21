/**
 * layout/provisional.ts — the map a scan draws while it is still counting.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS IS NOT A TREEMAP OF A TREE. THERE IS NO TREE YET.                │
 * │                                                                          │
 * │  `docs/scanner-contract.md` §`top` sends per-top-level-directory          │
 * │  subtotals and calls them "a preview of the outcome, not a data source:   │
 * │  the chart is drawn from the snapshot". So this lays out a LIST — a name  │
 * │  and a running byte count per top-level entry — one level deep, and it    │
 * │  stops there. Nothing below depth 1 exists to draw, and the scanner is    │
 * │  emphatic that it never will: a progress channel that carried structure   │
 * │  "becomes a second, worse copy of the snapshot format".                   │
 * │                                                                          │
 * │  ⚠️ AND EVERY CELL CARRIES `nodeId: -1`. The arena those indices point    │
 * │  into does not exist until `scan:ready` opens the snapshot. A cell        │
 * │  claiming an id here would be a tile the app could act on — hover,        │
 * │  re-root, or stage for DELETION — addressing a node in a snapshot that is │
 * │  not open, and `-1` is the wire's capability rule for exactly that        │
 * │  ("shared/ipc.ts": a synthetic tile carries `-1` so a forgotten `kind`    │
 * │  check cannot stage a whole directory). Nothing here may pretend an arena │
 * │  exists.                                                                 │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * The output is a real `TreemapLayout` so the renderer paints it with the same
 * code that paints the settled map — the same gaps, the same label thresholds,
 * the same fills. The one thing it is not is INTERACTIVE, and that is enforced
 * in the view rather than here: a layout is a layout.
 *
 * Deterministic. No `Date`, no `Math.random`, and the input is sorted into a
 * total order before anything is measured, so the same tick drawn twice is the
 * same picture twice.
 */

import { BRANCH_COUNT, gapForDepth, squarify, type Cell, type TreemapLayout } from './treemap.js';

/** One top-level entry, as `top` sends it. A NAME, never a path. */
export interface ProvisionalTop {
  readonly name: string;
  readonly bytes: number;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * The most top-level entries the provisional map draws.
 *
 * ⚠️ A CEILING RATHER THAN AN EXPECTATION. A volume root holds a dozen or two
 * entries and the shipped case is nowhere near this — but "a volume root does
 * not have four thousand top-level directories" is a belief about somebody
 * else's disk, and this runs at 10 Hz against whatever a scanner sends. With
 * the cap the map is provably at most `1 + MAX_PROVISIONAL_TOPS + 1` cells, so
 * the tick can be reasoned about; without it the tick's cost is a property of
 * the disk being scanned.
 *
 * Entries past the cap are not DROPPED. They are the smallest ones (the list is
 * sorted first), and their bytes land in the remainder tile, which is the same
 * honesty rule the settled layout's fold applies at every level.
 */
export const MAX_PROVISIONAL_TOPS = 50;

/** The most cells `layoutProvisional` can return: the root, the tops, the remainder. */
export const MAX_PROVISIONAL_CELLS = MAX_PROVISIONAL_TOPS + 2;

/**
 * One entry's bytes, as a `bigint` that can be conserved.
 *
 * Anything that is not a positive finite number is zero. A negative or `NaN`
 * subtotal is a malformed tick rather than a quantity, and clamping it to zero
 * keeps the entry — and therefore its NAME — on the map at no area, which is
 * more informative than dropping the row and more honest than drawing a tile
 * whose size is a repaired guess.
 */
function toBytes(value: number): bigint {
  if (!Number.isFinite(value) || value <= 0) return 0n;
  return BigInt(Math.trunc(value));
}

/**
 * The tops, in the order the map lays them out: largest first, capped.
 *
 * ⚠️ SORTED HERE, WHICH IS THE OPPOSITE OF `layoutTreemap`'s RULE, AND THE
 * DIFFERENCE IS WHERE THE DATA CAME FROM. The snapshot format freezes children
 * size-descending at write time, so the settled layout may never sort. The
 * scanner contract promises no order for `tops` at all, and the subtotals are
 * RUNNING — two entries genuinely change places mid-scan. So a copy is sorted,
 * every tick, and the list is short enough (see `MAX_PROVISIONAL_TOPS`) that
 * this is not a cost worth avoiding.
 *
 * ⚠️ AND THE ORDER IS TOTAL, NOT JUST "BY SIZE". Ties are broken by name and
 * then by arrival, so a tick where two entries hold equal bytes — which is the
 * common case in the first hundred milliseconds, when most of them are still
 * zero — lays out the same way twice instead of shuffling under the eased
 * rects. `Array.prototype.sort` is stable in every engine this ships against;
 * the arrival tiebreak makes the order correct rather than merely observed.
 *
 * Exported because the renderer needs the same order the layout used: a `Cell`
 * carries no name, and the provisional map's tick ease pairs its tiles BY NAME.
 */
export function orderTops(tops: readonly ProvisionalTop[]): readonly ProvisionalTop[] {
  const copy: ProvisionalTop[] = [];
  for (let i = 0; i < tops.length; i += 1) {
    const top = tops[i];
    if (top === undefined) continue;
    // Sanitised on the way in, so the caller reading `bytes` off this list and
    // the layout reading `size` off the cell it produced can never disagree.
    copy.push({ name: top.name, bytes: Number(toBytes(top.bytes)) });
  }

  const arrival = new Map<ProvisionalTop, number>();
  for (let i = 0; i < copy.length; i += 1) arrival.set(copy[i] as ProvisionalTop, i);

  copy.sort((a, b) => {
    if (a.bytes !== b.bytes) return b.bytes - a.bytes;
    if (a.name !== b.name) return a.name < b.name ? -1 : 1;
    return (arrival.get(a) ?? 0) - (arrival.get(b) ?? 0);
  });

  return copy.length > MAX_PROVISIONAL_TOPS ? copy.slice(0, MAX_PROVISIONAL_TOPS) : copy;
}

/**
 * Lay out the scanning state: one tile per top-level entry, plus what is left.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ CONSERVATION HOLDS HERE TOO, AND IT IS THE WHOLE REASON THE REMAINDER │
 * │  TILE EXISTS.                                                            │
 * │                                                                          │
 * │  The depth-1 cells sum to `max(bytesExpected, Σtops)` EXACTLY, in         │
 * │  `bigint`, which is also the root cell's size. Without the remainder the  │
 * │  tops would be scaled against their own total and would fill the canvas   │
 * │  from the first tick — a map that says "this is the whole disk" while a   │
 * │  scan that has read four percent of it is still running. The residual is  │
 * │  drawn instead, hatched, and it shrinks as the real tiles grow into it.   │
 * │                                                                          │
 * │  ⚠️ `max` RATHER THAN `bytesExpected`, because the expectation can be     │
 * │  WRONG and the subtotals cannot. `bytesExpected` is the container's used  │
 * │  figure; the walk can attribute more than that (allocated sizes, a        │
 * │  container shared with other volumes). When it does, the honest picture   │
 * │  is the one with no remainder at all, not a negative tile.                │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * @param bytesExpected `ScanProgress.bytesExpected`, or `0` when the scan has
 *   no honest denominator. Zero means the map is exactly the subtotals.
 * @param width Well width in CSS px. The layout is laid out AT the well's size,
 *   so there is no stretch factor to apply — a resize re-lays it.
 */
export function layoutProvisional(
  tops: readonly ProvisionalTop[],
  bytesExpected: number,
  width: number,
  height: number,
): TreemapLayout {
  const w = Number.isFinite(width) && width > 0 ? width : 0;
  const h = Number.isFinite(height) && height > 0 ? height : 0;

  const kept = orderTops(tops);

  // Every entry, including the ones the cap left out — they are part of what the
  // scan has found, and losing them from the denominator would make the map
  // claim less has been read than has.
  let seen = 0n;
  for (let i = 0; i < tops.length; i += 1) seen += toBytes(tops[i]?.bytes ?? 0);

  let keptBytes = 0n;
  for (let i = 0; i < kept.length; i += 1) keptBytes += toBytes(kept[i]?.bytes ?? 0);

  const expected = toBytes(bytesExpected);
  const total = expected > seen ? expected : seen;
  const remainder = total - keptBytes;
  const hasRemainder = remainder > 0n;

  const cells: Array<Mutable<Cell>> = [];
  cells.push({
    nodeId: -1,
    parentCell: -1,
    depth: 0,
    x: 0,
    y: 0,
    w,
    h,
    size: total,
    kind: 'node',
    foldedCount: 0,
    foldedBytes: 0n,
    branch: -1,
  });

  const itemCount = kept.length + (hasRemainder ? 1 : 0);
  if (itemCount > 0) {
    const innerArea = w * h;
    const basis = Number(total);
    const areas = new Float64Array(itemCount);
    // A zero basis or a zero viewport leaves every area at zero, and squarify
    // emits the cells at no area rather than not at all — the same rule the
    // settled layout follows, for the same reason: a tile too small to point at
    // is still bytes.
    if (basis > 0 && innerArea > 0) {
      for (let i = 0; i < kept.length; i += 1) {
        areas[i] = (innerArea * Number(toBytes(kept[i]?.bytes ?? 0))) / basis;
      }
      if (hasRemainder) areas[kept.length] = (innerArea * Number(remainder)) / basis;
    }

    const slots = new Float64Array(itemCount * 4);
    // ⚠️ THE SETTLED LAYOUT'S OWN `squarify`, IMPORTED RATHER THAN RESPELLED.
    // Two implementations of Bruls, Huizing and van Wijk in one package is two
    // places for a row-breaking fix to land in one of them.
    squarify(areas, itemCount, 0, 0, w, h, slots);

    // The root cell reserves nothing (it is never painted and carries no label)
    // and its children sit at depth 1, so this is exactly the gap the settled
    // map's first level uses.
    const gap = gapForDepth(1);

    for (let i = 0; i < kept.length; i += 1) {
      pushDeflated(cells, slots, i, gap, {
        nodeId: -1,
        parentCell: 0,
        depth: 1,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        size: toBytes(kept[i]?.bytes ?? 0),
        kind: 'node',
        foldedCount: 0,
        foldedBytes: 0n,
        // Round-robin in LAYOUT order, which is `layoutTreemap`'s rule for
        // depth-1 tiles. The provisional map and the settled one therefore hand
        // the largest folder the same hue, so `scan:ready` cuts between two
        // pictures that already agree about colour.
        branch: i % BRANCH_COUNT,
      });
    }

    if (hasRemainder) {
      pushDeflated(cells, slots, kept.length, gap, {
        nodeId: -1,
        parentCell: 0,
        depth: 1,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        size: remainder,
        kind: 'hidden',
        // ⚠️ NOT A FOLD, THOUGH IT ABSORBS ONE. `'smaller'` means "children too
        // small to point at" and the renderer paints it as a solid, hoverable
        // tile; these are bytes NOBODY HAS LOOKED AT YET, which is what the
        // hatch means everywhere else in this product. Painting them solid
        // would assert the scan had accounted for them.
        foldedCount: 0,
        foldedBytes: 0n,
        branch: -1,
      });
    }
  }

  // Depth-major already: one root cell, then one contiguous depth-1 slice whose
  // `parentCell` is 0 throughout. Length is `maxDepth + 2` with `maxDepth` of 1,
  // so `rect-hittest.ts`'s descent reads it without a special case.
  const depthOffsets = new Uint32Array(3);
  depthOffsets[0] = 0;
  depthOffsets[1] = 1;
  depthOffsets[2] = cells.length;

  return { cells: cells as Cell[], depthOffsets };
}

/**
 * A squarified slot, shrunk by half a gap a side, emitted.
 *
 * ⚠️ A TWIN OF `layout/treemap.ts`'s `pushDeflated` RATHER THAN A SHARED
 * FUNCTION, and the reason is its first parameter: the original takes the
 * layout's whole `Ctx` (a `SnapshotView`, the depth budget, the pixel floor),
 * none of which exists here. Sharing it would mean changing its signature,
 * which the brief rules out — so this is nine lines of arithmetic duplicated
 * deliberately, and the clamp rule ("never more than a quarter of the slot per
 * side") is the part that must stay in step. `squarify` itself IS shared.
 */
function pushDeflated(
  cells: Array<Mutable<Cell>>,
  slots: Float64Array,
  item: number,
  gap: number,
  cell: Mutable<Cell>,
): void {
  const sx = slots[item * 4] ?? 0;
  const sy = slots[item * 4 + 1] ?? 0;
  const sw = slots[item * 4 + 2] ?? 0;
  const sh = slots[item * 4 + 3] ?? 0;
  const dx = Math.min(gap / 2, sw / 4);
  const dy = Math.min(gap / 2, sh / 4);
  cell.x = sx + dx;
  cell.y = sy + dy;
  cell.w = Math.max(0, sw - dx * 2);
  cell.h = Math.max(0, sh - dy * 2);
  cells.push(cell);
}
