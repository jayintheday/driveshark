/**
 * layout/rect-hittest.ts — point to tile, by descending the tree, with no
 * geometry rebuilt and nothing allocated.
 *
 * This runs on every `mousemove`. The whole hover model — an inspector that
 * follows the cursor so a volume can be explored without clicking — rests on it
 * being cheap enough that nobody ever thinks about throttling it.
 *
 * ⚠️ ZERO ALLOCATION. No array, no object, no closure, no destructuring that
 * materialises anything. `hitTestTreemap` returns an INDEX into `layout.cells`
 * rather than a cell, so a sweep across the map allocates nothing at all and the
 * garbage collector never has a reason to run in the middle of a hover.
 * `cellsInRect` writes into a buffer the CALLER owns for the same reason.
 *
 * ⚠️ THE DESCENT IS WHAT MAKES IT CHEAP, AND IT RESTS ON TWO PROPERTIES OF THE
 * LAYOUT rather than on anything computed here:
 *
 *   1. `cells` is depth-major, sliced by `depthOffsets`.
 *   2. Inside a depth's slice, the children of one parent are CONTIGUOUS and
 *      `parentCell` is non-decreasing across the slice.
 *
 * So a cell's children are found by two binary searches over one slice, and the
 * descent visits one parent's children per level instead of every cell. Both
 * properties fall out of `layoutTreemap`'s depth-first emission and are asserted
 * in `engine-treemap.test.ts` — if either is ever broken, this file silently
 * starts missing tiles, which is why they are tested there rather than assumed
 * here.
 *
 * ⚠️ CONTAINMENT IS HALF-OPEN, `[x, x + w)` by `[y, y + h)`. Two tiles that share
 * an edge therefore never both claim the point on it, and the viewport's right
 * and bottom edges are outside the map — the same convention the sunburst uses
 * on angles, for the same reason.
 */

import type { Cell, TreemapLayout } from './treemap.js';

/**
 * Which tile is under `(x, y)`, or `null` for a point outside the viewport.
 *
 * The DEEPEST tile containing the point. A point that falls in a gap between
 * siblings, or in a parent's padding, or in the header strip a parent reserved
 * for its label, is inside the PARENT and not inside any child — so the parent
 * is the answer, which is what makes the gaps read as part of the folder rather
 * than as holes in the map.
 *
 * ⚠️ THE ROOT CELL COVERS THE WHOLE VIEWPORT, so a point on bare canvas answers
 * `0` — the root — rather than `null`. `null` means "off the map entirely". A
 * caller that wants "no tile" for bare canvas tests `depth === 0`.
 *
 * ⚠️ A DEGENERATE CELL NEVER MATCHES. Conservation emits tiles at zero area
 * whenever the bytes are real and the room is not, and a zero-area rect that
 * matched a point would let a fold nobody can see steal the hover from the tile
 * drawn underneath it.
 */
export function hitTestTreemap(layout: TreemapLayout, x: number, y: number): number | null {
  const cells = layout.cells;
  const offsets = layout.depthOffsets;
  if (cells.length === 0) return null;

  const root = cells[0];
  if (root === undefined || !cellContains(root, x, y)) return null;

  let current = 0;
  let depth = 0;
  for (;;) {
    const from = offsets[depth + 1];
    const to = offsets[depth + 2];
    if (from === undefined || to === undefined || from >= to) return current;

    const lo = lowerBound(cells, from, to, current);
    const hi = upperBound(cells, lo, to, current);
    let next = -1;
    for (let i = lo; i < hi; i += 1) {
      const cell = cells[i];
      if (cell !== undefined && cellContains(cell, x, y)) {
        next = i;
        break;
      }
    }
    if (next < 0) return current;
    current = next;
    depth += 1;
  }
}

/**
 * Every selectable tile the marquee rect touches, written into `out`; returns
 * how many were written.
 *
 * "Selectable" is `kind === 'node'` with a real `nodeId` and a rect with area:
 * the fold and hidden space are not things a user can put in the bin, because
 * neither is a file. The rect may be given corners in any order.
 *
 * ⚠️ DEEPEST WINS, AND THAT IS THE RULE THAT KEEPS THE BIN'S TOTAL HONEST. A
 * tile whose own child is also touched is left out, so the result is a set of
 * tiles none of which contains another — drag across a folder's interior and you
 * get the tiles you dragged across, not those tiles AND the folder that holds
 * them counted a second time. It is decided one level at a time and that is
 * sound: a child's rect lies inside its parent's, so a descendant that touches
 * the rect proves the child between them touches it too.
 *
 * ⚠️ A MARQUEE WITH NO AREA TOUCHES NOTHING. Zero width or zero height returns
 * zero, rather than collapsing into a point-containment test — a drag that never
 * moved selects nothing, and selecting by pointing is what click is for.
 *
 * ⚠️ IT STOPS AT `out.length` rather than growing. The caller owns the buffer —
 * size it at `layout.cells.length` for a result that can never be clipped.
 */
export function cellsInRect(
  layout: TreemapLayout,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  out: Uint32Array,
): number {
  const cells = layout.cells;
  const offsets = layout.depthOffsets;
  const left = x0 < x1 ? x0 : x1;
  const right = x0 < x1 ? x1 : x0;
  const top = y0 < y1 ? y0 : y1;
  const bottom = y0 < y1 ? y1 : y0;
  if (!(right > left) || !(bottom > top)) return 0;

  let count = 0;
  for (let i = 0; i < cells.length && count < out.length; i += 1) {
    const cell = cells[i];
    if (cell === undefined) continue;
    if (cell.kind !== 'node' || cell.nodeId < 0) continue;
    if (!cellIntersects(cell, left, top, right, bottom)) continue;

    // One level down is enough: any deeper tile that touches the rect is inside
    // a child that touches it too.
    const from = offsets[cell.depth + 1];
    const to = offsets[cell.depth + 2];
    if (from !== undefined && to !== undefined && from < to) {
      const lo = lowerBound(cells, from, to, i);
      const hi = upperBound(cells, lo, to, i);
      let covered = false;
      for (let c = lo; c < hi; c += 1) {
        const child = cells[c];
        if (child === undefined) continue;
        if (child.kind !== 'node' || child.nodeId < 0) continue;
        if (cellIntersects(child, left, top, right, bottom)) {
          covered = true;
          break;
        }
      }
      if (covered) continue;
    }

    out[count] = i;
    count += 1;
  }
  return count;
}

/** Which way a bare arrow key moves the focus ring. Screen coordinates: `'up'` is a SMALLER `y`. */
export type NavDirection = 'up' | 'down' | 'left' | 'right';

/**
 * The sibling nearest `fromCell` in `dir`, or `null` if there is none that way.
 *
 * ⚠️ SIBLINGS ONLY — same `parentCell`, and therefore same depth. Spatial
 * navigation that crossed into another folder's children would move the focus
 * ring somewhere the breadcrumb does not follow, and the keyboard map already
 * has a gesture for changing level: the tree, and zoom.
 *
 * The half-plane test comes first and it is on CENTRES: a candidate must be
 * strictly the given way from where the focus is now, so a tile that merely
 * overlaps on the axis cannot be the answer to `'right'`. Among what survives,
 * the nearest centre by straight-line distance wins, and an exact tie goes to
 * the lower cell index — which is emission order, which is size-descending among
 * the kept children. Ties are decided rather than left to the array's order for
 * the usual reason: a keyboard that moves somewhere different on two identical
 * layouts is a keyboard nobody can learn.
 *
 * A degenerate sibling is never the answer; there is nothing there to focus.
 */
export function nearestCell(layout: TreemapLayout, fromCell: number, dir: NavDirection): number | null {
  const cells = layout.cells;
  const offsets = layout.depthOffsets;
  const from = cells[fromCell];
  if (from === undefined) return null;

  const parent = from.parentCell;
  if (parent < 0) return null;

  const sliceFrom = offsets[from.depth];
  const sliceTo = offsets[from.depth + 1];
  if (sliceFrom === undefined || sliceTo === undefined || sliceFrom >= sliceTo) return null;

  const lo = lowerBound(cells, sliceFrom, sliceTo, parent);
  const hi = upperBound(cells, lo, sliceTo, parent);

  const fx = from.x + from.w / 2;
  const fy = from.y + from.h / 2;

  let best = -1;
  let bestDistance = Infinity;
  for (let i = lo; i < hi; i += 1) {
    if (i === fromCell) continue;
    const cell = cells[i];
    if (cell === undefined) continue;
    if (!(cell.w > 0) || !(cell.h > 0)) continue;

    const cx = cell.x + cell.w / 2;
    const cy = cell.y + cell.h / 2;
    if (dir === 'left') {
      if (!(cx < fx)) continue;
    } else if (dir === 'right') {
      if (!(cx > fx)) continue;
    } else if (dir === 'up') {
      if (!(cy < fy)) continue;
    } else if (!(cy > fy)) {
      continue;
    }

    const dx = cx - fx;
    const dy = cy - fy;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }

  return best < 0 ? null : best;
}

/**
 * Does this cell contain the point?
 *
 * The inverse of the descent, and the only containment rule in this file — the
 * property test in `engine-rect-hittest.test.ts` checks `hitTestTreemap` against
 * a brute-force scan that has its OWN copy of the rule, so a bug in the
 * CONVENTION is visible to it rather than shared with it.
 */
function cellContains(cell: Cell, x: number, y: number): boolean {
  if (!(cell.w > 0) || !(cell.h > 0)) return false;
  return x >= cell.x && x < cell.x + cell.w && y >= cell.y && y < cell.y + cell.h;
}

/** Does this cell overlap the rect at all? Touching along an edge does not count, by the same half-open rule. */
function cellIntersects(cell: Cell, left: number, top: number, right: number, bottom: number): boolean {
  if (!(cell.w > 0) || !(cell.h > 0)) return false;
  return cell.x < right && cell.x + cell.w > left && cell.y < bottom && cell.y + cell.h > top;
}

/** First index in `[from, to)` whose `parentCell` is at least `parent`. The slice is non-decreasing in `parentCell`. */
function lowerBound(cells: readonly Cell[], from: number, to: number, parent: number): number {
  let lo = from;
  let hi = to;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const cell = cells[mid];
    if (cell !== undefined && cell.parentCell < parent) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** First index in `[from, to)` whose `parentCell` is greater than `parent`. */
function upperBound(cells: readonly Cell[], from: number, to: number, parent: number): number {
  let lo = from;
  let hi = to;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const cell = cells[mid];
    if (cell !== undefined && cell.parentCell <= parent) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
