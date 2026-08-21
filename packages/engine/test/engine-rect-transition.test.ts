/**
 * The zoom morph.
 *
 * Two properties carry the file. The first is IDENTITY: matching is by arena
 * index and by kind, so a directory's own tile and the fold inside it — which
 * share a node id, because a fold is synthetic — never morph into each other.
 * The second is LANDING: `interpolateCells(pairing, 1)` must be the destination
 * layout EXACTLY, not nearly. The sunburst's `transition.ts:164-187` records
 * what "nearly" cost there; here the failure mode is arithmetic rather than
 * geometric, so these tests use `toBe` on the rect fields and not `toBeCloseTo`.
 *
 * Imported by relative path rather than through the barrel: `src/index.ts` is
 * owned by a later serial agent and does not re-export these modules yet.
 */

import { describe, expect, it } from 'vitest';

import {
  cubicBezier,
  DEFAULT_ZOOM_MS,
  interpolateCells,
  matchCells,
  type TransitionCell,
} from '../src/layout/rect-transition.js';

/** A cell, with the fields a morph reads. Defaults are deliberately non-round — round numbers hide floating-point landing bugs. */
function cell(over: Partial<TransitionCell> = {}): TransitionCell {
  return {
    nodeId: 1,
    depth: 1,
    x: 1 / 3,
    y: 17.482910156,
    w: 6 / 7,
    h: 311.90332031,
    kind: 'node',
    branch: 0,
    ...over,
  };
}

/**
 * A plausible pair of layouts, built by hand rather than from `layoutTreemap`.
 *
 * The treemap layout is a concurrently written module, so this file does not
 * import it — and it does not need to. A pairing is a set operation over cells,
 * and hand-built cells make the partition assertions exact instead of
 * dependent on whatever a fixture happens to produce.
 */
function twoLayouts(): { from: TransitionCell[]; to: TransitionCell[] } {
  const from: TransitionCell[] = [
    cell({ nodeId: 0, depth: 0, x: 0, y: 0, w: 1200, h: 800, branch: -1 }),
    cell({ nodeId: 4, depth: 1, x: 0, y: 0, w: 700.25, h: 800, branch: 0 }),
    cell({ nodeId: 5, depth: 1, x: 700.25, y: 0, w: 499.75, h: 800, branch: 1 }),
    cell({ nodeId: 9, depth: 2, x: 4, y: 40, w: 300.5, h: 380.125, branch: 0 }),
    cell({ nodeId: 4, depth: 2, x: 304.5, y: 40, w: 200.75, h: 380.125, branch: 0, kind: 'smaller' }),
    cell({ nodeId: 0, depth: 1, x: 1100, y: 0, w: 100, h: 800, branch: -1, kind: 'hidden' }),
  ];
  const to: TransitionCell[] = [
    cell({ nodeId: 4, depth: 0, x: 0, y: 0, w: 1200, h: 800, branch: -1 }),
    cell({ nodeId: 9, depth: 1, x: 0, y: 44, w: 812.5, h: 756, branch: 0 }),
    cell({ nodeId: 4, depth: 1, x: 812.5, y: 44, w: 387.5, h: 756, branch: 0, kind: 'smaller' }),
    cell({ nodeId: 21, depth: 2, x: 8, y: 88, w: 400.125, h: 300.0625, branch: 0 }),
  ];
  return { from, to };
}

describe('matchCells', () => {
  it('partitions every input cell into exactly one of matched, exiting, entering', () => {
    const { from, to } = twoLayouts();
    const pairing = matchCells(from, to);
    expect(pairing.both.length + pairing.exiting.length).toBe(from.length);
    expect(pairing.both.length + pairing.entering.length).toBe(to.length);

    // Exhaustive in the stronger sense too: every `from` cell appears once
    // across `both.from` and `exiting`, and every `to` cell once across
    // `both.to` and `entering`. Counting alone would pass on a pairing that
    // dropped one cell and duplicated another.
    const seenFrom = new Set<TransitionCell>([...pairing.both.map((p) => p.from), ...pairing.exiting]);
    const seenTo = new Set<TransitionCell>([...pairing.both.map((p) => p.to), ...pairing.entering]);
    expect(seenFrom.size).toBe(from.length);
    expect(seenTo.size).toBe(to.length);
    for (const c of from) expect(seenFrom.has(c)).toBe(true);
    for (const c of to) expect(seenTo.has(c)).toBe(true);
  });

  it('pairs on arena index AND kind, so the re-rooted subtree travels', () => {
    const { from, to } = twoLayouts();
    const pairing = matchCells(from, to);
    for (const pair of pairing.both) {
      expect(pair.from.nodeId).toBe(pair.to.nodeId);
      expect(pair.from.kind).toBe(pair.to.kind);
    }
    // node 4 as a real tile, node 4 as its own fold, and node 9: three matches,
    // and the fold pairs with the fold rather than with the tile.
    expect(pairing.both.length).toBe(3);
  });

  it('pairs an identical layout with itself entirely', () => {
    const { from } = twoLayouts();
    const pairing = matchCells(from, from);
    expect(pairing.exiting).toHaveLength(0);
    expect(pairing.entering).toHaveLength(0);
    expect(pairing.both).toHaveLength(from.length);
  });

  it('never morphs a tile into the fold beneath it, which shares its node id', () => {
    // ⚠️ THE COLLISION THIS GUARDS IS REAL AND SILENT. A `smaller` cell carries
    // its PARENT's node id, because a fold is synthetic and has none of its
    // own. Matching on the id alone pairs a directory's tile with the fold
    // inside it and slides one into the other — a rectangle visibly crawling
    // out of its own parent, with nothing in the data to explain it.
    const tile = cell({ nodeId: 7, kind: 'node' });
    const fold = cell({ nodeId: 7, kind: 'smaller' });
    const pairing = matchCells([tile], [fold]);
    expect(pairing.both).toHaveLength(0);
    expect(pairing.exiting).toEqual([tile]);
    expect(pairing.entering).toEqual([fold]);
  });

  it('keeps hidden space distinct from its parent tile, which also shares its id', () => {
    const tile = cell({ nodeId: 0, kind: 'node' });
    const hidden = cell({ nodeId: 0, kind: 'hidden' });
    const pairing = matchCells([tile, hidden], [tile, hidden]);
    expect(pairing.both).toHaveLength(2);
    for (const pair of pairing.both) expect(pair.from.kind).toBe(pair.to.kind);
  });

  it('handles empty layouts on either side', () => {
    const { from } = twoLayouts();
    expect(matchCells([], []).both).toHaveLength(0);
    expect(matchCells(from, []).exiting).toHaveLength(from.length);
    expect(matchCells([], from).entering).toHaveLength(from.length);
  });
});

describe('interpolateCells', () => {
  const { from, to } = twoLayouts();
  const pairing = matchCells(from, to);

  it('reproduces the source rect EXACTLY at t = 0 and the destination EXACTLY at t = 1', () => {
    // ⚠️ `toBe`, NOT `toBeCloseTo`, AND THAT IS THE WHOLE POINT OF THIS TEST.
    // `a + (b - a) * 1` is not `b` in binary floating point: with a = 1/3 and
    // b = 6/7 it is one ulp short. A morph that "nearly" lands leaves every
    // cell a fraction of a pixel from its target for as long as the layout
    // stands, and the next frame after the animation ends snaps. The sunburst
    // learned the same lesson through a worse bug (transition.ts:164-187) and
    // its test was weakened by asserting only the fields that happened to work.
    const start = interpolateCells(pairing, 0);
    const end = interpolateCells(pairing, 1);

    let checked = 0;
    for (const pair of pairing.both) {
      const atStart = start.find((c) => c.nodeId === pair.from.nodeId && c.kind === pair.from.kind && c.alpha === 1);
      const atEnd = end.find((c) => c.nodeId === pair.to.nodeId && c.kind === pair.to.kind && c.alpha === 1);
      expect(atStart).toBeDefined();
      expect(atEnd).toBeDefined();
      expect(atStart?.x).toBe(pair.from.x);
      expect(atStart?.y).toBe(pair.from.y);
      expect(atStart?.w).toBe(pair.from.w);
      expect(atStart?.h).toBe(pair.from.h);
      expect(atEnd?.x).toBe(pair.to.x);
      expect(atEnd?.y).toBe(pair.to.y);
      expect(atEnd?.w).toBe(pair.to.w);
      expect(atEnd?.h).toBe(pair.to.h);
      checked += 1;
    }
    expect(checked).toBe(pairing.both.length);
    expect(checked).toBeGreaterThan(0);
  });

  it('lands exactly even where a naive lerp would not', () => {
    // The concrete arithmetic, isolated: 1/3 to 6/7 is a pair for which
    // `a + (b - a) * 1 !== b` [verified: run].
    const a = cell({ nodeId: 33, x: 1 / 3, y: 1 / 3, w: 1 / 3, h: 1 / 3 });
    const b = cell({ nodeId: 33, x: 6 / 7, y: 6 / 7, w: 6 / 7, h: 6 / 7 });
    expect(a.x + (b.x - a.x) * 1).not.toBe(b.x);
    const landed = interpolateCells(matchCells([a], [b]), 1)[0];
    expect(landed?.x).toBe(b.x);
    expect(landed?.y).toBe(b.y);
    expect(landed?.w).toBe(b.w);
    expect(landed?.h).toBe(b.h);
  });

  it('carries identity, branch and depth from the destination layout', () => {
    const a = cell({ nodeId: 12, depth: 3, branch: 2 });
    const b = cell({ nodeId: 12, depth: 1, branch: 4 });
    const mid = interpolateCells(matchCells([a], [b]), 0.5)[0];
    expect(mid?.depth).toBe(1);
    expect(mid?.branch).toBe(4);
    expect(mid?.nodeId).toBe(12);
  });

  it('travels a matched cell linearly in t on all four rect fields', () => {
    const a = cell({ nodeId: 55, x: 0, y: 100, w: 200, h: 40 });
    const b = cell({ nodeId: 55, x: 400, y: 0, w: 800, h: 640 });
    const mid = interpolateCells(matchCells([a], [b]), 0.25)[0];
    expect(mid?.x).toBeCloseTo(100, 9);
    expect(mid?.y).toBeCloseTo(75, 9);
    expect(mid?.w).toBeCloseTo(350, 9);
    expect(mid?.h).toBeCloseTo(190, 9);
    expect(mid?.alpha).toBe(1);
  });

  it('emits every cell of the pairing at every t, and travelling cells stay opaque', () => {
    for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      const frame = interpolateCells(pairing, t);
      expect(frame).toHaveLength(pairing.both.length + pairing.exiting.length + pairing.entering.length);
      for (const c of frame) {
        expect(c.alpha).toBeGreaterThanOrEqual(0);
        expect(c.alpha).toBeLessThanOrEqual(1);
        expect(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.w) && Number.isFinite(c.h)).toBe(true);
      }
      for (const pair of pairing.both) {
        const travelling = frame.find((c) => c.nodeId === pair.to.nodeId && c.kind === pair.to.kind && c.alpha === 1);
        expect(travelling, `matched cell ${pair.to.kind}:${pair.to.nodeId} lost its opacity at t=${t}`).toBeDefined();
      }
    }
  });

  it('fades exiting cells out over the first 40% and leaves their rect alone', () => {
    const gone = pairing.exiting[0];
    expect(gone).toBeDefined();
    if (gone === undefined) return;
    const alphaAt = (t: number): number | undefined =>
      interpolateCells(pairing, t).find((c) => c.nodeId === gone.nodeId && c.kind === gone.kind && c.alpha < 1)?.alpha;

    expect(interpolateCells(pairing, 0).find((c) => c.nodeId === gone.nodeId && c.kind === gone.kind)?.alpha).toBe(1);
    expect(alphaAt(0.2)).toBeCloseTo(0.5, 9);
    expect(alphaAt(0.4)).toBe(0);
    expect(alphaAt(0.9)).toBe(0);

    // The rect is held: a treemap tile that shrank while fading would read as
    // the data leaving rather than as the view moving past it.
    const held = interpolateCells(pairing, 0.2).find((c) => c.nodeId === gone.nodeId && c.kind === gone.kind && c.alpha < 1);
    expect(held?.x).toBe(gone.x);
    expect(held?.w).toBe(gone.w);
  });

  it('fades entering cells in over the last 40% and leaves their rect alone', () => {
    const born = pairing.entering[0];
    expect(born).toBeDefined();
    if (born === undefined) return;
    const alphaAt = (t: number): number | undefined =>
      interpolateCells(pairing, t).find((c) => c.nodeId === born.nodeId && c.kind === born.kind)?.alpha;

    expect(alphaAt(0)).toBe(0);
    expect(alphaAt(0.6)).toBe(0);
    expect(alphaAt(0.8)).toBeCloseTo(0.5, 9);
    expect(alphaAt(1)).toBe(1);

    const held = interpolateCells(pairing, 0.8).find((c) => c.nodeId === born.nodeId && c.kind === born.kind);
    expect(held?.x).toBe(born.x);
    expect(held?.h).toBe(born.h);
  });

  it('never has an exiting and an entering cell both visible at once', () => {
    // The two ramps are disjoint on purpose: 40% out, 20% of travel alone, 40%
    // in. Overlapping them paints the new view through the old one, and on a
    // treemap — where tiles are opaque fills rather than thin arcs — that is a
    // muddle rather than a crossfade.
    for (let i = 0; i <= 100; i += 1) {
      const t = i / 100;
      const frame = interpolateCells(pairing, t);
      const anyExiting = pairing.exiting.length > 0 && frame.slice(0, pairing.exiting.length).some((c) => c.alpha > 0);
      const enteringFrom = frame.length - pairing.entering.length;
      const anyEntering = pairing.entering.length > 0 && frame.slice(enteringFrom).some((c) => c.alpha > 0);
      expect(anyExiting && anyEntering, `both groups visible at t=${t}`).toBe(false);
    }
  });

  it('clamps t outside 0..1 rather than extrapolating off the canvas', () => {
    expect(interpolateCells(pairing, -5)).toEqual(interpolateCells(pairing, 0));
    expect(interpolateCells(pairing, 5)).toEqual(interpolateCells(pairing, 1));
    expect(interpolateCells(pairing, Number.NaN)).toEqual(interpolateCells(pairing, 0));
  });

  it('paints in nesting order: the departing view under, the revealed children over', () => {
    const frame = interpolateCells(pairing, 0.5);
    for (let i = 0; i < pairing.exiting.length; i += 1) {
      expect(frame[i]?.nodeId).toBe(pairing.exiting[i]?.nodeId);
    }
    for (let i = 0; i < pairing.entering.length; i += 1) {
      expect(frame[frame.length - pairing.entering.length + i]?.nodeId).toBe(pairing.entering[i]?.nodeId);
    }
  });
});

describe('cubicBezier', () => {
  /**
   * Reference values for the spec's zoom curve, computed independently.
   *
   * Not produced by this implementation. The reference is the Bernstein form
   * `3(1-s)^2 s p1 + 3(1-s) s^2 p2 + s^3` inverted by 200 steps of plain
   * bisection on the parameter — a different polynomial arrangement solved a
   * different way — so agreement here means the Newton-Raphson hybrid in
   * `rect-transition.ts` is right rather than merely self-consistent.
   * [verified: run]
   */
  const ZOOM_CURVE: ReadonlyArray<readonly [number, number]> = [
    [0.1, 0.270515204328],
    [0.2, 0.501201762343],
    [0.25, 0.594250666184],
    [0.3, 0.672573083203],
    [0.4, 0.791724086971],
    [0.5, 0.872892609587],
    [0.6, 0.92748336411],
    [0.7, 0.963191120008],
    [0.75, 0.975622217036],
    [0.8, 0.985086376896],
    [0.9, 0.996572218443],
  ];

  it('matches known values of the spec curve cubic-bezier(.22,.61,.36,1)', () => {
    const ease = cubicBezier(0.22, 0.61, 0.36, 1);
    for (const [t, expected] of ZOOM_CURVE) {
      expect(ease(t), `cubic-bezier(.22,.61,.36,1) at t=${t}`).toBeCloseTo(expected, 6);
    }
  });

  it('matches known values of the CSS `ease` curve, cubic-bezier(.25,.1,.25,1)', () => {
    // A second curve, because a single one can be matched by an implementation
    // that is wrong in a way this curve happens to hide.
    const ease = cubicBezier(0.25, 0.1, 0.25, 1);
    expect(ease(0.25)).toBeCloseTo(0.408510591355, 6);
    expect(ease(0.5)).toBeCloseTo(0.802403387585, 6);
    expect(ease(0.75)).toBeCloseTo(0.960458978349, 6);
  });

  it('is exactly the identity for control points on the diagonal', () => {
    // CSS `linear` and the equally linear (1/3,1/3,2/3,2/3). Exactly, not
    // nearly: solving numerically would return t plus an epsilon, which is a
    // linear easing that does not quite land.
    for (const linear of [cubicBezier(0, 0, 1, 1), cubicBezier(1 / 3, 1 / 3, 2 / 3, 2 / 3)]) {
      for (let i = 0; i <= 20; i += 1) {
        const t = i / 20;
        expect(linear(t)).toBe(t);
      }
    }
  });

  it('is pinned at both ends, exactly', () => {
    for (const [a, b, c, d] of [
      [0.22, 0.61, 0.36, 1],
      [0.25, 0.1, 0.25, 1],
      [0.42, 0, 0.58, 1],
      [0, 0, 0.2, 1],
    ] as const) {
      const ease = cubicBezier(a, b, c, d);
      expect(ease(0)).toBe(0);
      expect(ease(1)).toBe(1);
    }
  });

  it('is monotone and stays inside 0..1 for the spec curve — no overshoot, no springs', () => {
    const ease = cubicBezier(0.22, 0.61, 0.36, 1);
    let previous = -Infinity;
    for (let i = 0; i <= 1000; i += 1) {
      const value = ease(i / 1000);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
      expect(value, `not monotone at t=${i / 1000}`).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it('leads its linear counterpart everywhere, which is what "quick then settle" means', () => {
    const ease = cubicBezier(0.22, 0.61, 0.36, 1);
    for (let i = 1; i < 1000; i += 1) {
      const t = i / 1000;
      expect(ease(t), `curve falls behind linear at t=${t}`).toBeGreaterThan(t);
    }
  });

  it('clamps t and reads NaN as the start rather than producing one', () => {
    const ease = cubicBezier(0.22, 0.61, 0.36, 1);
    expect(ease(-1)).toBe(0);
    expect(ease(2)).toBe(1);
    expect(ease(Number.NaN)).toBe(0);
  });

  it('clamps x control points to 0..1, because outside it the curve is not a function of t', () => {
    // y may overshoot — that is an ordinary springy easing and CSS allows it.
    // x may not: a non-monotone x has several parameters mapping to one t, so
    // "the y where x is t" stops being defined. Clamping is the CSS rule.
    const clamped = cubicBezier(-3, 0.61, 4, 1);
    const equivalent = cubicBezier(0, 0.61, 1, 1);
    for (let i = 0; i <= 20; i += 1) {
      const t = i / 20;
      expect(clamped(t)).toBeCloseTo(equivalent(t), 12);
    }

    const overshooting = cubicBezier(0.2, -0.5, 0.8, 1.6);
    let sawOvershoot = false;
    for (let i = 0; i <= 100; i += 1) {
      const value = overshooting(i / 100);
      if (value < 0 || value > 1) sawOvershoot = true;
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(sawOvershoot, 'a springy curve must be allowed to overshoot in y').toBe(true);
  });

  it('converges on curves whose x derivative is flat at an end', () => {
    // (0,y,0,y) and (1,y,1,y) are where Newton-Raphson divides by nearly zero
    // and the bisection fallback has to carry the call. A hang here is the
    // failure mode, so the assertion is that it returns finite values at all.
    for (const ease of [cubicBezier(0, 0.9, 0, 1), cubicBezier(1, 0, 1, 0.1), cubicBezier(0, 1, 1, 0)]) {
      for (let i = 0; i <= 100; i += 1) {
        expect(Number.isFinite(ease(i / 100))).toBe(true);
      }
    }
  });
});

describe('the zoom duration', () => {
  it('is the spec figure, not a tuning guess', () => {
    // ⚠️ Unlike the sunburst's DEFAULT_TRANSITION_MS, which the research left
    // as a number to tune by eye, this one is written down in the design
    // spec's motion table: 320ms cubic-bezier(.22,.61,.36,1).
    expect(DEFAULT_ZOOM_MS).toBe(320);
  });
});
