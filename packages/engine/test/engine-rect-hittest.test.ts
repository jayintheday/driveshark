/**
 * The rect hit test, checked against brute force rather than against examples.
 *
 * Hand-written cases miss what matters here — shared edges, the gaps between
 * siblings, a labelled parent's header strip, the far side of the viewport, and
 * the tiles conservation emits at no area at all — so `hitTestTreemap` is checked
 * against an independently written deepest-containment scan over ten thousand
 * random points, on layouts of several shapes.
 *
 * ⚠️ THE INVERSE HAS ITS OWN COPY OF THE CONTAINMENT RULE, deliberately. A
 * shared helper would let one bug satisfy both sides, which is exactly how the
 * sunburst's `theta === TAU` dead spot survived ten thousand points: `arcContains`
 * shared the convention with the search, so the "independent" inverse agreed
 * with the bug. The half-open convention itself therefore gets its own named
 * cases below, because a sweep cannot see a convention.
 */

import { describe, expect, it } from 'vitest';

import {
  cellsInRect,
  hitTestTreemap,
  nearestCell,
  type NavDirection,
} from '../src/layout/rect-hittest.js';
import { layoutTreemap, padForDepth, type Cell, type TreemapLayout } from '../src/layout/treemap.js';
import { sharedMock, smallMock } from './support/mock.js';

const view = sharedMock();
const small = smallMock();

/** Seeded, so a property failure is reproducible rather than a story about a run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Case {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly layout: TreemapLayout;
}

function build(name: string, width: number, height: number, maxDepth: number, root = 0, from = view): Case {
  return { name, width, height, layout: layoutTreemap(from, root, { width, height, maxDepth, minTilePx: 3 }) };
}

const CASES: readonly Case[] = [
  build('shipped 1600x1000 d3', 1600, 1000, 3),
  build('deep 1600x1000 d6', 1600, 1000, 6),
  build('wide 2560x700 d4', 2560, 700, 4),
  build('narrow 420x980 d5', 420, 980, 5),
  build('re-rooted', 1200, 800, 4, view.children(0, 1)[0]?.index ?? 1),
  build('small mock', 900, 640, 5, 0, small),
];

const layout = CASES[0]?.layout as TreemapLayout;

/**
 * The deepest non-degenerate cell containing the point, by linear scan.
 *
 * Written with its own containment arithmetic, not by calling into the module
 * under test. Also returns how many cells claimed the point at that depth, so
 * the sweep can assert that tiles at one depth never overlap.
 */
function bruteForce(result: TreemapLayout, x: number, y: number): { index: number | null; perDepth: number } {
  let best = -1;
  let bestDepth = -1;
  let perDepth = 0;
  for (let i = 0; i < result.cells.length; i += 1) {
    const cell = result.cells[i];
    if (cell === undefined) continue;
    if (!(cell.w > 0) || !(cell.h > 0)) continue;
    const inside = x >= cell.x && x < cell.x + cell.w && y >= cell.y && y < cell.y + cell.h;
    if (!inside) continue;
    if (cell.depth > bestDepth) {
      bestDepth = cell.depth;
      best = i;
      perDepth = 1;
    } else if (cell.depth === bestDepth) {
      perDepth += 1;
    }
  }
  return { index: best < 0 ? null : best, perDepth };
}

function isAncestor(result: TreemapLayout, ancestor: number, of: number): boolean {
  let cursor = result.cells[of]?.parentCell ?? -1;
  while (cursor >= 0) {
    if (cursor === ancestor) return true;
    cursor = result.cells[cursor]?.parentCell ?? -1;
  }
  return false;
}

describe('hitTestTreemap against brute force', () => {
  it('answers with the deepest containing cell, over 10,000 random points per layout', () => {
    for (const testCase of CASES) {
      const rng = mulberry32(0x7ee_a1);
      let onMap = 0;
      let offMap = 0;
      for (let i = 0; i < 10_000; i += 1) {
        // Sampled beyond the viewport on purpose, so the off-map case is
        // exercised as heavily as the map itself.
        const x = (rng() * 1.4 - 0.2) * testCase.width;
        const y = (rng() * 1.4 - 0.2) * testCase.height;
        const found = hitTestTreemap(testCase.layout, x, y);
        const scanned = bruteForce(testCase.layout, x, y);
        // Assertions are hoisted out of the inner loop on purpose: ten thousand
        // points against a thousand cells is ten million containment questions,
        // and `expect` costs far more than the arithmetic it would be checking.
        if (found !== scanned.index || scanned.perDepth > 1) {
          expect(
            { found, scanned: scanned.index, perDepth: scanned.perDepth, x, y },
            `${testCase.name}: hitTestTreemap disagreed with containment at (${x}, ${y})`,
          ).toEqual({ found: scanned.index, scanned: scanned.index, perDepth: 1, x, y });
        }
        if (found === null) offMap += 1;
        else onMap += 1;
      }
      expect(onMap, `${testCase.name} never hit the map`).toBeGreaterThan(3_000);
      expect(offMap, `${testCase.name} never missed it`).toBeGreaterThan(500);
    }
  });

  it('reaches every depth the layout has, so the descent is really descending', () => {
    const rng = mulberry32(4242);
    const depths = new Set<number>();
    for (let i = 0; i < 20_000; i += 1) {
      const found = hitTestTreemap(layout, rng() * 1600, rng() * 1000);
      if (found !== null) depths.add(layout.cells[found]?.depth ?? -1);
    }
    for (let d = 0; d + 1 < layout.depthOffsets.length; d += 1) {
      const populated = (layout.depthOffsets[d + 1] ?? 0) > (layout.depthOffsets[d] ?? 0);
      if (populated) expect(depths.has(d), `no random point ever landed on depth ${d}`).toBe(true);
    }
  });
});

describe('the half-open convention, which a sweep cannot see', () => {
  it('claims a cell’s top-left corner and disclaims its bottom-right', () => {
    // ⚠️ WIDENED TO EVERY CASE RATHER THAN LOWERED. The shipped layout alone
    // offers 72 cells where it once offered 300-odd, because the design review
    // took it from 130 cells to 73 — the map got calmer, no tile stopped being
    // checked. Dropping the guard to match would have left it guarding nothing
    // in particular; running the same convention over all six layouts restores a
    // real population (336) and covers shapes the shipped one does not have
    // `[verified: run 2026-08-17]`.
    let checked = 0;
    for (const testCase of CASES) {
      const result = testCase.layout;
      for (let i = 1; i < result.cells.length; i += 1) {
        const cell = result.cells[i];
        if (cell === undefined || !(cell.w > 0) || !(cell.h > 0)) continue;
        // The corner is inside the cell's own padding — a child cannot start
        // there, because every depth below the root insets by at least 8 px.
        expect(hitTestTreemap(result, cell.x, cell.y), `${testCase.name}: cell ${i} did not claim its own corner`).toBe(i);
        const outside = hitTestTreemap(result, cell.x + cell.w, cell.y + cell.h / 2);
        expect(
          outside === i || (outside !== null && isAncestor(result, i, outside)),
          `${testCase.name}: cell ${i} claimed the point past its right edge`,
        ).toBe(false);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(250);
    expect(padForDepth(1)).toBeGreaterThan(0);
  });

  it('puts the viewport’s far edges off the map, and its origin on it', () => {
    expect(hitTestTreemap(layout, 0, 0)).toBe(0);
    expect(hitTestTreemap(layout, 1600, 500)).toBeNull();
    expect(hitTestTreemap(layout, 500, 1000)).toBeNull();
    expect(hitTestTreemap(layout, 1600, 1000)).toBeNull();
    expect(hitTestTreemap(layout, 1599.999, 999.999)).not.toBeNull();
    expect(hitTestTreemap(layout, -0.0001, 500)).toBeNull();
  });

  it('answers the PARENT for a point in a gap, in padding, or in a label header', () => {
    // A gap between siblings is part of the folder that holds them, not a hole
    // in the map. The root's own children start half a gap in, so the very first
    // pixel of the canvas is the root cell rather than a tile.
    expect(hitTestTreemap(layout, 0.5, 0.5)).toBe(0);

    // ⚠️ WIDENED TO EVERY CASE RATHER THAN LOWERED, for the same reason as the
    // corner test above: the shipped layout now opens only 14 parents, so a
    // guard of 20 on it would have had to fall to single figures. Over all six
    // layouts there are 69 of each `[verified: run 2026-08-17]`.
    //
    // ⚠️ AND ONE THING GENUINELY STOPPED BEING EXERCISED, WHICH IS A DESIGN
    // CONSEQUENCE RATHER THAN LOST COVERAGE. Every parent that draws children is
    // in `'name-size'` mode (or `'prefix-name-size'`, which the re-rooted case
    // supplies); NO parent is in `'name'` mode, and none can be. A `'name'` tile
    // reserves its whole 20px threshold as a header, so its interior is
    // `h - 20 - pad` against a `h` under 48 — never enough for the adaptive
    // gate's two meaning-floor slots. That is the design-review pass's "closed
    // leaf" arriving by construction: a `'name'` tile is a leaf, so it has no
    // header strip for a hit test to find. `HEADER_HEIGHT_NAME`'s value is
    // pinned in `engine-treemap.test.ts`'s explicit-table test, so it is not
    // unguarded — it is just not reachable from here.
    let gaps = 0;
    let headers = 0;
    for (const testCase of CASES) {
      const result = testCase.layout;
      for (let i = 1; i < result.cells.length; i += 1) {
        const parent = result.cells[i];
        if (parent === undefined || !(parent.w > 0) || !(parent.h > 0)) continue;
        const kids: Cell[] = [];
        for (const candidate of result.cells) {
          if (candidate.parentCell === i) kids.push(candidate);
        }
        if (kids.length === 0) continue;
        // One pixel inside the parent's own left padding, level with a child.
        const child = kids[0];
        if (child === undefined) continue;
        const probeX = parent.x + 0.5;
        const probeY = child.y + child.h / 2;
        if (probeX < child.x) {
          expect(hitTestTreemap(result, probeX, probeY), `${testCase.name}: cell ${i} lost its own padding`).toBe(i);
          gaps += 1;
        }
        // And one pixel into the header strip it reserved for its label.
        if (child.y > parent.y + 1) {
          expect(hitTestTreemap(result, child.x + child.w / 2, parent.y + 0.5), `${testCase.name}: cell ${i} lost its own header`).toBe(i);
          headers += 1;
        }
      }
    }
    expect(gaps).toBeGreaterThan(50);
    expect(headers).toBeGreaterThan(50);
  });

  it('never returns a degenerate cell, however exactly it is aimed at', () => {
    // Whatever real degenerate tiles the generated layouts happen to contain —
    // conservation emits a fold wherever the bytes are real and the room is not,
    // so this finds some at depth and none at all in a roomy layout. Which is
    // exactly why the constructed case below exists rather than only this one.
    for (const testCase of CASES) {
      for (let i = 0; i < testCase.layout.cells.length; i += 1) {
        const cell = testCase.layout.cells[i];
        if (cell === undefined || (cell.w > 0 && cell.h > 0)) continue;
        expect(hitTestTreemap(testCase.layout, cell.x, cell.y), `${testCase.name}: cell ${i} has no area and was returned anyway`).not.toBe(i);
      }
    }

    // A zero-area tile sitting exactly on top of a real one, emitted FIRST so
    // that a containment rule with a `<=` in the wrong place would return it.
    const cells: Cell[] = [
      { nodeId: 0, parentCell: -1, depth: 0, x: 0, y: 0, w: 200, h: 200, size: 8n, kind: 'node', foldedCount: 0, foldedBytes: 0n, branch: -1 },
      { nodeId: 0, parentCell: 0, depth: 1, x: 0, y: 0, w: 0, h: 0, size: 1n, kind: 'smaller', foldedCount: 3, foldedBytes: 1n, branch: -1 },
      { nodeId: 1, parentCell: 0, depth: 1, x: 0, y: 0, w: 100, h: 100, size: 7n, kind: 'node', foldedCount: 0, foldedBytes: 0n, branch: 0 },
      // A rect that was inverted rather than merely emptied: negative width is
      // the shape a clamp missing from `pushDeflated` would produce.
      { nodeId: 2, parentCell: 0, depth: 1, x: 150, y: 150, w: -20, h: 20, size: 0n, kind: 'node', foldedCount: 0, foldedBytes: 0n, branch: 1 },
    ];
    const hand: TreemapLayout = { cells, depthOffsets: Uint32Array.from([0, 1, 4]) };
    expect(hitTestTreemap(hand, 0, 0)).toBe(2);
    expect(hitTestTreemap(hand, 50, 50)).toBe(2);
    expect(hitTestTreemap(hand, 140, 155)).toBe(0);
    expect(hitTestTreemap(hand, 150, 155)).toBe(0);
  });

  it('answers null on an empty or size-less layout rather than throwing', () => {
    const nothing = layoutTreemap(view, 0, { width: 0, height: 0, maxDepth: 3, minTilePx: 3 });
    expect(hitTestTreemap(nothing, 0, 0)).toBeNull();
    expect(hitTestTreemap(nothing, 10, 10)).toBeNull();
    expect(hitTestTreemap({ cells: [], depthOffsets: new Uint32Array(2) }, 1, 1)).toBeNull();
  });
});

describe('cellsInRect', () => {
  /** The same rule, written independently: selectable, intersecting, and with no selectable descendant that also intersects. */
  function bruteCellsInRect(result: TreemapLayout, left: number, top: number, right: number, bottom: number): number[] {
    const hits: number[] = [];
    for (let i = 0; i < result.cells.length; i += 1) {
      const cell = result.cells[i];
      if (cell === undefined) continue;
      if (cell.kind !== 'node' || cell.nodeId < 0) continue;
      if (!(cell.w > 0) || !(cell.h > 0)) continue;
      if (!(cell.x < right && cell.x + cell.w > left && cell.y < bottom && cell.y + cell.h > top)) continue;
      hits.push(i);
    }
    const covered = new Set<number>();
    for (const hit of hits) {
      let cursor = result.cells[hit]?.parentCell ?? -1;
      while (cursor >= 0) {
        covered.add(cursor);
        cursor = result.cells[cursor]?.parentCell ?? -1;
      }
    }
    return hits.filter((hit) => !covered.has(hit));
  }

  it('agrees with brute force over 400 random marquees, on layouts of several shapes', () => {
    for (const testCase of CASES.slice(0, 4)) {
      const rng = mulberry32(0xa2c0 + testCase.width);
      const out = new Uint32Array(testCase.layout.cells.length);
      let nonEmpty = 0;
      for (let i = 0; i < 100; i += 1) {
        const x0 = (rng() * 1.2 - 0.1) * testCase.width;
        const y0 = (rng() * 1.2 - 0.1) * testCase.height;
        const x1 = x0 + (rng() - 0.35) * testCase.width * 0.6;
        const y1 = y0 + (rng() - 0.35) * testCase.height * 0.6;
        const count = cellsInRect(testCase.layout, x0, y0, x1, y1, out);
        const expected = bruteCellsInRect(
          testCase.layout,
          Math.min(x0, x1),
          Math.min(y0, y1),
          Math.max(x0, x1),
          Math.max(y0, y1),
        );
        expect(Array.from(out.subarray(0, count)), `${testCase.name}: marquee ${x0},${y0} -> ${x1},${y1}`).toEqual(expected);
        if (count > 0) nonEmpty += 1;
      }
      expect(nonEmpty, `${testCase.name}: every marquee came back empty`).toBeGreaterThan(40);
    }
  });

  it('returns nothing but selectable tiles, none of them containing another', () => {
    const out = new Uint32Array(layout.cells.length);
    const count = cellsInRect(layout, 0, 0, 1600, 1000, out);
    // 42 selectable tiles, down from 50-plus, because the design-review pass
    // took the shipped map from 130 cells to 73 — the map got calmer, nothing
    // stopped being selectable `[verified: run 2026-08-17]`. A whole-canvas
    // marquee is inherently a statement about ONE layout, so this one is
    // restated rather than widened across the case list.
    expect(count).toBeGreaterThan(30);
    const chosen = Array.from(out.subarray(0, count));
    for (const index of chosen) {
      const cell = layout.cells[index];
      expect(cell?.kind).toBe('node');
      expect(cell?.nodeId).toBeGreaterThanOrEqual(0);
      expect(cell !== undefined && cell.w > 0 && cell.h > 0).toBe(true);
    }
    // Mark every ancestor of every chosen cell, then check none of them was
    // itself chosen — the same answer as comparing every pair, without the
    // quarter of a million walks that costs.
    const ancestors = new Set<number>();
    for (const index of chosen) {
      let cursor = layout.cells[index]?.parentCell ?? -1;
      while (cursor >= 0) {
        ancestors.add(cursor);
        cursor = layout.cells[cursor]?.parentCell ?? -1;
      }
    }
    for (const index of chosen) {
      expect(ancestors.has(index), `cell ${index} was selected alongside its own descendant`).toBe(false);
    }
  });

  it('excludes the fold and hidden space, because neither is a thing to put in the bin', () => {
    const out = new Uint32Array(layout.cells.length);
    const count = cellsInRect(layout, -100, -100, 2000, 2000, out);
    for (let i = 0; i < count; i += 1) {
      expect(layout.cells[out[i] ?? 0]?.kind).toBe('node');
    }
    expect(layout.cells.some((c) => c.kind === 'smaller')).toBe(true);
    expect(layout.cells.some((c) => c.kind === 'hidden')).toBe(true);
  });

  it('takes its corners in any order, and treats a zero-area marquee as touching nothing', () => {
    const out = new Uint32Array(layout.cells.length);
    const forwards = cellsInRect(layout, 300, 200, 900, 700, out);
    const first = Array.from(out.subarray(0, forwards));
    const backwards = cellsInRect(layout, 900, 700, 300, 200, out);
    expect(Array.from(out.subarray(0, backwards))).toEqual(first);
    // Half-open on both sides: a marquee with no area touches nothing, which is
    // what makes a click that never moved select nothing by this path.
    expect(cellsInRect(layout, 400, 400, 400, 400, out)).toBe(0);
    expect(cellsInRect(layout, 400, 400, 400, 900, out)).toBe(0);
  });

  it('stops at the buffer the caller owns rather than growing it', () => {
    const tiny = new Uint32Array(4);
    const count = cellsInRect(layout, 0, 0, 1600, 1000, tiny);
    expect(count).toBe(4);
    const full = new Uint32Array(layout.cells.length);
    const all = cellsInRect(layout, 0, 0, 1600, 1000, full);
    expect(all).toBeGreaterThan(4);
    expect(Array.from(tiny)).toEqual(Array.from(full.subarray(0, 4)));
  });
});

describe('nearestCell', () => {
  const DIRECTIONS: readonly NavDirection[] = ['up', 'down', 'left', 'right'];
  const OPPOSITE: Readonly<Record<NavDirection, NavDirection>> = { up: 'down', down: 'up', left: 'right', right: 'left' };

  function centre(cell: Cell): { x: number; y: number } {
    return { x: cell.x + cell.w / 2, y: cell.y + cell.h / 2 };
  }

  it('only ever moves to a sibling, and only ever the way it was asked', () => {
    let moves = 0;
    for (let i = 1; i < layout.cells.length; i += 1) {
      const from = layout.cells[i];
      if (from === undefined || !(from.w > 0) || !(from.h > 0)) continue;
      const here = centre(from);
      for (const dir of DIRECTIONS) {
        const found = nearestCell(layout, i, dir);
        if (found === null) continue;
        const to = layout.cells[found];
        expect(to?.parentCell).toBe(from.parentCell);
        expect(to?.depth).toBe(from.depth);
        expect(found).not.toBe(i);
        if (to === undefined) continue;
        const there = centre(to);
        if (dir === 'left') expect(there.x).toBeLessThan(here.x);
        if (dir === 'right') expect(there.x).toBeGreaterThan(here.x);
        if (dir === 'up') expect(there.y).toBeLessThan(here.y);
        if (dir === 'down') expect(there.y).toBeGreaterThan(here.y);
        moves += 1;
      }
    }
    // 203 moves, down from 368 at the calm pass and from the 500-plus this was
    // written against: the design review's 8100 meaning floor draws 73 cells
    // where the calm pass drew 130 and the original drew 682
    // `[verified: run 2026-08-17]`. Every move the map affords is still checked
    // in every direction; there are fewer tiles to move between, which is what
    // the review asked for.
    expect(moves).toBeGreaterThan(150);
  });

  it('never answers the same cell for a direction and its opposite', () => {
    for (let i = 1; i < layout.cells.length; i += 1) {
      const left = nearestCell(layout, i, 'left');
      const right = nearestCell(layout, i, 'right');
      if (left !== null && right !== null) expect(left).not.toBe(right);
      const up = nearestCell(layout, i, 'up');
      const down = nearestCell(layout, i, 'down');
      if (up !== null && down !== null) expect(up).not.toBe(down);
    }
  });

  it('comes back at least as close as it went, which is the honest half of symmetry', () => {
    // ⚠️ NOT "a -> b implies b -> a". Spatial navigation is not symmetric and
    // never has been: a wide tile can be the nearest thing to the right of two
    // different tiles, and only one of them can be the nearest thing to its
    // left. What DOES hold is that coming back lands on something no further
    // away than where you started, so the focus ring cannot be led away from
    // the tile it just left.
    let checked = 0;
    for (let i = 1; i < layout.cells.length; i += 1) {
      const from = layout.cells[i];
      if (from === undefined || !(from.w > 0) || !(from.h > 0)) continue;
      for (const dir of DIRECTIONS) {
        const there = nearestCell(layout, i, dir);
        if (there === null) continue;
        const back = nearestCell(layout, there, OPPOSITE[dir]);
        expect(back).not.toBeNull();
        if (back === null) continue;
        const a = centre(from);
        const b = centre(layout.cells[there] as Cell);
        const c = centre(layout.cells[back] as Cell);
        const outward = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
        const inward = (c.x - b.x) ** 2 + (c.y - b.y) ** 2;
        expect(inward).toBeLessThanOrEqual(outward + 1e-9);
        checked += 1;
      }
    }
    // 203 round trips, for the same reason as the sibling test above: 682 cells
    // became 130 at the calm pass and 73 at the design review
    // `[verified: run 2026-08-17]`. The symmetry claim is unchanged and is still
    // asserted on every round trip the map affords.
    expect(checked).toBeGreaterThan(150);
  });

  it('has nothing to answer for the root, an unknown index, or a lone child', () => {
    expect(nearestCell(layout, 0, 'left')).toBeNull();
    expect(nearestCell(layout, -1, 'left')).toBeNull();
    expect(nearestCell(layout, layout.cells.length + 10, 'up')).toBeNull();
  });

  it('breaks an exact tie on the lower cell index, so the keyboard is learnable', () => {
    // A hand-built layout, because a tie is what a generated one never produces:
    // two candidates at exactly the same distance, one either side.
    const cells: Cell[] = [
      { nodeId: 0, parentCell: -1, depth: 0, x: 0, y: 0, w: 300, h: 300, size: 4n, kind: 'node', foldedCount: 0, foldedBytes: 0n, branch: -1 },
      // Two tiles whose centres sit exactly 100 px above the origin tile, one to
      // each side, and a degenerate one that must never be chosen.
      { nodeId: 1, parentCell: 0, depth: 1, x: 0, y: 0, w: 100, h: 100, size: 1n, kind: 'node', foldedCount: 0, foldedBytes: 0n, branch: 0 },
      { nodeId: 2, parentCell: 0, depth: 1, x: 200, y: 0, w: 100, h: 100, size: 1n, kind: 'node', foldedCount: 0, foldedBytes: 0n, branch: 1 },
      { nodeId: 3, parentCell: 0, depth: 1, x: 100, y: 100, w: 0, h: 0, size: 1n, kind: 'node', foldedCount: 0, foldedBytes: 0n, branch: 2 },
      { nodeId: 4, parentCell: 0, depth: 1, x: 100, y: 200, w: 100, h: 100, size: 1n, kind: 'node', foldedCount: 0, foldedBytes: 0n, branch: 3 },
    ];
    const hand: TreemapLayout = { cells, depthOffsets: Uint32Array.from([0, 1, 5]) };
    // From the bottom tile, both top tiles are the same distance up. The lower
    // index wins, which is emission order, which is size-descending.
    expect(nearestCell(hand, 4, 'up')).toBe(1);
    // Nothing is to the left of the leftmost tile, and the degenerate tile in
    // the middle is never the answer to anything.
    expect(nearestCell(hand, 1, 'left')).toBeNull();
    expect(nearestCell(hand, 1, 'right')).toBe(2);
    expect(nearestCell(hand, 2, 'down')).toBe(4);
    expect(nearestCell(hand, 4, 'left')).toBe(1);
  });
});
