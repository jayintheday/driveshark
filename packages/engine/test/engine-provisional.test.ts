/**
 * The provisional map — the picture a scan draws before there is a snapshot.
 *
 * Tested as PROPERTIES, like the settled layout beside it, because the input is
 * a live counter: the same three assertions have to hold on the tick where
 * every subtotal is zero, on the tick where one entry holds the whole disk, and
 * on the tick where the scanner has attributed more than the container claimed
 * was in use.
 *
 * The three:
 *   1. Conservation, in exact `bigint`. The depth-1 cells sum to the root.
 *   2. The remainder is emitted when and only when it is positive.
 *   3. Every `nodeId` is `-1`. There is no arena, and nothing may claim one.
 */

import { describe, expect, it } from 'vitest';

import {
  MAX_PROVISIONAL_CELLS,
  MAX_PROVISIONAL_TOPS,
  layoutProvisional,
  orderTops,
  type ProvisionalTop,
} from '../src/index.js';
import { BRANCH_COUNT, TILE_GAP, type TreemapLayout } from '../src/layout/treemap.js';

/** The app's chart well, near enough. */
const W = 1200;
const H = 800;

/** A plausible tick: a volume root part-way through a scan. */
const TOPS: readonly ProvisionalTop[] = [
  { name: 'Users', bytes: 240_000_000_000 },
  { name: 'Applications', bytes: 61_000_000_000 },
  { name: 'System', bytes: 18_500_000_000 },
  { name: 'Library', bytes: 9_100_000_000 },
  { name: 'private', bytes: 2_400_000_000 },
];

const TOPS_SUM = TOPS.reduce((n, t) => n + BigInt(t.bytes), 0n);

/** Every cell below the root. */
function level(layout: TreemapLayout) {
  return layout.cells.slice(1);
}

function sumSizes(layout: TreemapLayout): bigint {
  let total = 0n;
  for (const cell of level(layout)) total += cell.size;
  return total;
}

// --- conservation ------------------------------------------------------------

describe('layoutProvisional conservation', () => {
  it('sums the level to the root, exactly, with a remainder', () => {
    const expected = 400_000_000_000;
    const layout = layoutProvisional(TOPS, expected, W, H);
    expect(layout.cells[0]?.size).toBe(BigInt(expected));
    expect(sumSizes(layout)).toBe(BigInt(expected));
  });

  it('sums the level to the root, exactly, with no remainder', () => {
    // `bytesExpected` absent (0) means the map is exactly the subtotals.
    const layout = layoutProvisional(TOPS, 0, W, H);
    expect(layout.cells[0]?.size).toBe(TOPS_SUM);
    expect(sumSizes(layout)).toBe(TOPS_SUM);
  });

  it('takes the LARGER of the expectation and what has been seen', () => {
    // ⚠️ THE CASE THAT WOULD OTHERWISE DRAW A NEGATIVE TILE. `bytesExpected` is
    // the container's used figure and the walk measures ALLOCATED sizes, so it
    // can legitimately attribute more than the container claimed. The honest
    // picture is no remainder at all.
    const layout = layoutProvisional(TOPS, 1_000, W, H);
    expect(layout.cells[0]?.size).toBe(TOPS_SUM);
    expect(sumSizes(layout)).toBe(TOPS_SUM);
    expect(level(layout).some((c) => c.kind === 'hidden')).toBe(false);
  });

  it('conserves the bytes of entries the cap left out', () => {
    // The tail is not dropped: it is the SMALLEST entries, and their bytes land
    // in the remainder rather than disappearing from the denominator.
    const many: ProvisionalTop[] = [];
    for (let i = 0; i < MAX_PROVISIONAL_TOPS + 12; i += 1) {
      many.push({ name: `d${i}`, bytes: (i + 1) * 1_000_000 });
    }
    const all = many.reduce((n, t) => n + BigInt(t.bytes), 0n);
    const layout = layoutProvisional(many, 0, W, H);
    expect(layout.cells[0]?.size).toBe(all);
    expect(sumSizes(layout)).toBe(all);
    const hidden = level(layout).filter((c) => c.kind === 'hidden');
    expect(hidden).toHaveLength(1);
    // Exactly the twelve smallest, which are 1..12 million.
    expect(hidden[0]?.size).toBe(BigInt(12 * 13 * 500_000));
  });
});

// --- the remainder -----------------------------------------------------------

describe('the remainder tile', () => {
  it('is emitted only when it is positive', () => {
    const withOne = layoutProvisional(TOPS, Number(TOPS_SUM) + 5_000_000_000, W, H);
    expect(level(withOne).filter((c) => c.kind === 'hidden')).toHaveLength(1);

    // Exactly equal: nothing is left, so nothing is drawn.
    const exact = layoutProvisional(TOPS, Number(TOPS_SUM), W, H);
    expect(level(exact).some((c) => c.kind === 'hidden')).toBe(false);
  });

  it('is the LAST cell, after every real entry', () => {
    // Reading order is the design: what has been found, then what has not.
    const layout = layoutProvisional(TOPS, 400_000_000_000, W, H);
    const cells = level(layout);
    expect(cells[cells.length - 1]?.kind).toBe('hidden');
    for (let i = 0; i < cells.length - 1; i += 1) expect(cells[i]?.kind).toBe('node');
  });

  it('carries the hatch kind rather than the fold kind', () => {
    // `'smaller'` paints a solid, hoverable tile and means "children too small
    // to point at". These are bytes nobody has looked at yet.
    const layout = layoutProvisional(TOPS, 400_000_000_000, W, H);
    expect(level(layout).map((c) => c.kind)).toContain('hidden');
    expect(level(layout).map((c) => c.kind)).not.toContain('smaller');
  });

  it('fills the whole map when no top has arrived but a total is known', () => {
    const layout = layoutProvisional([], 900_000_000_000, W, H);
    const cells = level(layout);
    expect(cells).toHaveLength(1);
    expect(cells[0]?.kind).toBe('hidden');
    expect(cells[0]?.size).toBe(900_000_000_000n);
  });

  it('never carries a branch, so it can never resolve a hue', () => {
    const layout = layoutProvisional(TOPS, 400_000_000_000, W, H);
    for (const cell of level(layout)) {
      if (cell.kind === 'hidden') expect(cell.branch).toBe(-1);
    }
  });
});

// --- ordering ----------------------------------------------------------------

describe('orderTops', () => {
  it('sorts descending, whatever order the scanner sent', () => {
    // ⚠️ THE CONTRACT PROMISES NO ORDER, and the subtotals are RUNNING — two
    // entries genuinely change places mid-scan. The settled layout may never
    // sort; this one always must.
    const shuffled: ProvisionalTop[] = [
      { name: 'private', bytes: 2_400_000_000 },
      { name: 'Users', bytes: 240_000_000_000 },
      { name: 'Library', bytes: 9_100_000_000 },
    ];
    expect(orderTops(shuffled).map((t) => t.name)).toEqual(['Users', 'Library', 'private']);
  });

  it('breaks a tie by name, then by arrival', () => {
    // The common case in the first hundred milliseconds, when most subtotals are
    // still zero. Without a total order the map reshuffles under its own ease.
    const tied: ProvisionalTop[] = [
      { name: 'beta', bytes: 0 },
      { name: 'alpha', bytes: 0 },
      { name: 'alpha', bytes: 0 },
    ];
    expect(orderTops(tied).map((t) => t.name)).toEqual(['alpha', 'alpha', 'beta']);
  });

  it('does not mutate the caller’s array', () => {
    const input: ProvisionalTop[] = [
      { name: 'a', bytes: 1 },
      { name: 'z', bytes: 9 },
    ];
    orderTops(input);
    expect(input.map((t) => t.name)).toEqual(['a', 'z']);
  });

  it('clamps a malformed subtotal to zero rather than dropping the entry', () => {
    // A name on the map at no area beats a row that vanished.
    const rough: ProvisionalTop[] = [
      { name: 'good', bytes: 10 },
      { name: 'negative', bytes: -5 },
      { name: 'nan', bytes: Number.NaN },
      { name: 'infinite', bytes: Number.POSITIVE_INFINITY },
    ];
    const out = orderTops(rough);
    expect(out).toHaveLength(4);
    expect(out[0]).toEqual({ name: 'good', bytes: 10 });
    for (const entry of out.slice(1)) expect(entry.bytes).toBe(0);
  });

  it('truncates a fractional subtotal rather than rounding it', () => {
    expect(orderTops([{ name: 'a', bytes: 10.9 }])[0]?.bytes).toBe(10);
  });

  it('caps the list, keeping the largest', () => {
    const many: ProvisionalTop[] = [];
    for (let i = 0; i < MAX_PROVISIONAL_TOPS + 30; i += 1) many.push({ name: `d${i}`, bytes: i });
    const out = orderTops(many);
    expect(out).toHaveLength(MAX_PROVISIONAL_TOPS);
    expect(out[0]?.bytes).toBe(MAX_PROVISIONAL_TOPS + 29);
  });

  it('is the order the layout used, which is what the renderer pairs on', () => {
    // A `Cell` carries no name. The renderer's tick ease pairs BY NAME, so it
    // has to be able to reconstruct which cell is which entry — and this is the
    // only promise that lets it.
    const shuffled = [...TOPS].reverse();
    const layout = layoutProvisional(shuffled, 0, W, H);
    const order = orderTops(shuffled);
    const nodes = level(layout).filter((c) => c.kind === 'node');
    expect(nodes).toHaveLength(order.length);
    for (let i = 0; i < nodes.length; i += 1) {
      expect(nodes[i]?.size).toBe(BigInt(order[i]?.bytes ?? -1));
    }
  });
});

// --- the capability rule -----------------------------------------------------

describe('every cell is unaddressable', () => {
  it('carries nodeId -1, root included', () => {
    // ⚠️ THE ARENA DOES NOT EXIST YET. An id here would be a tile the app could
    // hover, re-root or STAGE FOR DELETION, addressing a node in a snapshot
    // that is not open.
    for (const input of [TOPS, [], [{ name: 'x', bytes: 0 }]]) {
      const layout = layoutProvisional(input, 400_000_000_000, W, H);
      for (const cell of layout.cells) expect(cell.nodeId).toBe(-1);
    }
  });
});

// --- shape -------------------------------------------------------------------

describe('the shape of the layout', () => {
  it('is one root plus one level, depth-major', () => {
    const layout = layoutProvisional(TOPS, 400_000_000_000, W, H);
    expect(layout.depthOffsets).toHaveLength(3);
    expect([...layout.depthOffsets]).toEqual([0, 1, layout.cells.length]);
    expect(layout.cells[0]?.depth).toBe(0);
    expect(layout.cells[0]?.parentCell).toBe(-1);
    expect(layout.cells[0]?.branch).toBe(-1);
    for (const cell of level(layout)) {
      expect(cell.depth).toBe(1);
      expect(cell.parentCell).toBe(0);
      expect(cell.foldedCount).toBe(0);
      expect(cell.foldedBytes).toBe(0n);
    }
  });

  it('gives the root cell the whole viewport', () => {
    const layout = layoutProvisional(TOPS, 400_000_000_000, W, H);
    expect(layout.cells[0]).toMatchObject({ x: 0, y: 0, w: W, h: H });
  });

  it('never exceeds the cell ceiling', () => {
    const many: ProvisionalTop[] = [];
    for (let i = 0; i < 4_000; i += 1) many.push({ name: `d${i}`, bytes: i + 1 });
    const layout = layoutProvisional(many, 10_000_000, W, H);
    expect(layout.cells.length).toBeLessThanOrEqual(MAX_PROVISIONAL_CELLS);
    expect(MAX_PROVISIONAL_CELLS).toBe(52);
  });

  it('takes the branch palette round-robin in layout order', () => {
    // The same rule `layoutTreemap` applies at depth 1, so `scan:ready` cuts
    // between two pictures that already agree about colour.
    const layout = layoutProvisional(TOPS, 0, W, H);
    const nodes = level(layout).filter((c) => c.kind === 'node');
    for (let i = 0; i < nodes.length; i += 1) expect(nodes[i]?.branch).toBe(i % BRANCH_COUNT);
  });

  it('keeps every tile inside the viewport', () => {
    const layout = layoutProvisional(TOPS, 400_000_000_000, W, H);
    for (const cell of level(layout)) {
      expect(cell.x).toBeGreaterThanOrEqual(0);
      expect(cell.y).toBeGreaterThanOrEqual(0);
      expect(cell.x + cell.w).toBeLessThanOrEqual(W + 1e-9);
      expect(cell.y + cell.h).toBeLessThanOrEqual(H + 1e-9);
    }
  });

  it('separates siblings by the settled map’s depth-1 gap', () => {
    // Two tiles a whole gap apart, on the axis the first row divided. Half a gap
    // comes out of each side, which is the settled layout's rule exactly.
    const two: ProvisionalTop[] = [
      { name: 'a', bytes: 500 },
      { name: 'b', bytes: 500 },
    ];
    const layout = layoutProvisional(two, 0, 400, 400);
    const [a, b] = level(layout);
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    const gap = (b?.y ?? 0) - ((a?.y ?? 0) + (a?.h ?? 0));
    expect(gap).toBeCloseTo(TILE_GAP, 6);
  });
});

// --- determinism and degenerate input ---------------------------------------

describe('determinism', () => {
  it('produces byte-identical output for identical input', () => {
    const a = layoutProvisional(TOPS, 400_000_000_000, W, H);
    const b = layoutProvisional(TOPS, 400_000_000_000, W, H);
    expect(JSON.stringify(a.cells, bigints)).toBe(JSON.stringify(b.cells, bigints));
    expect([...a.depthOffsets]).toEqual([...b.depthOffsets]);
  });

  it('does not depend on the order the scanner sent', () => {
    const a = layoutProvisional(TOPS, 400_000_000_000, W, H);
    const b = layoutProvisional([...TOPS].reverse(), 400_000_000_000, W, H);
    expect(JSON.stringify(a.cells, bigints)).toBe(JSON.stringify(b.cells, bigints));
  });
});

/** `JSON.stringify` refuses a bigint outright. */
function bigints(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value;
}

describe('degenerate input', () => {
  it('answers a lone root cell for nothing at all', () => {
    const layout = layoutProvisional([], 0, W, H);
    expect(layout.cells).toHaveLength(1);
    expect(layout.cells[0]?.size).toBe(0n);
    expect([...layout.depthOffsets]).toEqual([0, 1, 1]);
  });

  it('emits the level at no area before the well has a size', () => {
    // The view measures the well after mount; a tick that arrives first must not
    // produce a layout that throws or loses its bytes.
    for (const [w, h] of [
      [0, 800],
      [1200, 0],
      [Number.NaN, 800],
      [-10, -10],
    ]) {
      const layout = layoutProvisional(TOPS, 400_000_000_000, w ?? 0, h ?? 0);
      expect(sumSizes(layout)).toBe(400_000_000_000n);
      for (const cell of level(layout)) {
        expect(cell.w).toBe(0);
        expect(cell.h).toBe(0);
      }
    }
  });

  it('draws a level of zero-byte entries at no area, keeping every name', () => {
    // The first tick of a scan: the entries are known, the subtotals are not.
    const zeros: ProvisionalTop[] = [
      { name: 'Users', bytes: 0 },
      { name: 'System', bytes: 0 },
    ];
    const layout = layoutProvisional(zeros, 0, W, H);
    expect(level(layout)).toHaveLength(2);
    expect(sumSizes(layout)).toBe(0n);
  });

  it('survives a malformed expectation', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      const layout = layoutProvisional(TOPS, bad, W, H);
      expect(layout.cells[0]?.size).toBe(TOPS_SUM);
      expect(sumSizes(layout)).toBe(TOPS_SUM);
    }
  });

  it('gives one entry holding everything the whole canvas', () => {
    const layout = layoutProvisional([{ name: 'Users', bytes: 1_000 }], 1_000, W, H);
    const cells = level(layout);
    expect(cells).toHaveLength(1);
    // Half a gap comes off each side, and no more than a quarter of the slot.
    expect(cells[0]?.w).toBeCloseTo(W - TILE_GAP, 6);
    expect(cells[0]?.h).toBeCloseTo(H - TILE_GAP, 6);
  });
});
