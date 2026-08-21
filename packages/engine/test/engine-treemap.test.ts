/**
 * The treemap layout, tested as PROPERTIES rather than examples.
 *
 * The three that matter are conservation, the prefix fold, and the structural
 * promises `rect-hittest.ts` descends on. Conservation is checked in exact
 * `bigint` at every parent — not "within a byte", not "within a float": the
 * residual is the product's honesty claim and it either adds up or it does not.
 * The structural promises (depth-major, contiguous children, `parentCell`
 * non-decreasing inside a slice) are checked HERE rather than in the hit test's
 * file, because the hit test is their only consumer and would simply start
 * missing tiles if one of them broke.
 *
 * Adversarial trees are built by hand — the mock generator produces a plausible
 * volume, which is exactly the wrong shape for finding the cases that break a
 * layout: a directory of nothing but zero-byte files, one child holding
 * everything, sixty-five thousand siblings, a subtree the scanner was refused.
 */

import { describe, expect, it } from 'vitest';

import { FLAG_ACCESS_DENIED, FLAG_DIRECTORY, SnapshotView, hitTestTreemap, openMockSnapshot } from '../src/index.js';
import {
  AREA_FLOOR_ASPECT,
  BRANCH_COUNT,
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
  MAX_CELLS,
  MEANING_FLOOR,
  MEANING_FLOOR_D1,
  MIN_CHILD_SLOTS,
  SLIVER_MAX_PASSES,
  SLIVER_MIN_PX,
  TILE_GAP,
  TILE_GAP_DEEP,
  TILE_PAD_D1,
  TILE_PAD_D2,
  TILE_PAD_DEEP,
  areaFloorFor,
  gapForDepth,
  headerHeight,
  hoistChain,
  labelMode,
  layoutTreemap,
  meaningFloorFor,
  padForDepth,
  type Cell,
  type TreemapLayout,
} from '../src/layout/treemap.js';
import { dir, file, fixtureView, type Spec } from './support/fixture.js';
import { sharedMock, smallMock } from './support/mock.js';

/**
 * The app's shipped chart **DRAWABLE BOX** at depth 3 — ⚠️ **NOT A WINDOW, AND
 * THE DIFFERENCE IS BIGGER THAN IT SOUNDS.** 1600x1000 of canvas needs roughly a
 * **1968x1203** window once the rail, the two bars, the crumb row and the insets
 * are taken out.
 *
 * At an ACTUAL 1600x1000 window this mock draws **46 cells — below this file's
 * own floor of 50** — and **18** at the 980x720 minimum `[verified: run
 * 2026-08-18]`. Nothing is broken there: min short edge 45.71–48.71px, no silent
 * tiles, worst aspect < 5. But `MEANING_FLOOR` is **2.50%** of the
 * minimum-window box against **0.84%** here, so the calm rules bite about three
 * times as hard at the smallest window anybody can open as at any figure this
 * suite records.
 *
 * That is a **known-open in `docs/tasks.md`, not a defect**, and it is written
 * here because "the shipped viewport" reads like a window and is not one —
 * exactly the units confusion Gotcha 14 is about, one layer up.
 */
const VIEWPORT = { width: 1600, height: 1000 } as const;
const SHIPPED = { ...VIEWPORT, maxDepth: 3, minTilePx: 3 } as const;
/** Every level `prefs.depth` can ask for, at a 4K canvas — the most tiles the product can be made to draw. */
const MAXIMAL = { width: 3840, height: 2160, maxDepth: 6, minTilePx: 3 } as const;

const view = sharedMock();
const layout = layoutTreemap(view, 0, SHIPPED);

// The hand-built snapshots come from `support/fixture.ts`. It lives there
// because two files need it, and a second copy of a hand-written binary format
// is a second place for a format invariant to be spelled slightly differently
// — which would mean a test passing against a snapshot no writer would produce.

// --- Shared assertions -------------------------------------------------------

/**
 * Conservation, stated the way the layout can actually promise it.
 *
 * Every cell that HAS children in the layout is exactly their sum, in bigint. A
 * cell with no children in the layout is not checked and must not be: `maxDepth`,
 * an inner rect with no room in it and the cell budget all stop a descent, and
 * each stops it before anything is emitted — so a parent is either fully
 * accounted for or not opened at all. Returns how many parents it checked, so a
 * caller can refuse to pass vacuously.
 */
function assertConservation(result: TreemapLayout, label: string): number {
  const sums = new Map<number, bigint>();
  for (const cell of result.cells) {
    if (cell.parentCell < 0) continue;
    sums.set(cell.parentCell, (sums.get(cell.parentCell) ?? 0n) + cell.size);
  }
  for (const [parent, sum] of sums) {
    const cell = result.cells[parent];
    expect(sum, `${label}: cell ${parent} (node ${cell?.nodeId}) does not conserve`).toBe(cell?.size);
  }
  return sums.size;
}

function childRange(result: TreemapLayout, parent: number): readonly Cell[] {
  const cell = result.cells[parent];
  if (cell === undefined) return [];
  const out: Cell[] = [];
  for (const candidate of result.cells) {
    if (candidate.parentCell === parent) out.push(candidate);
  }
  return out;
}

/**
 * The node whose children actually filled a cell's interior.
 *
 * ⚠️ NOT ALWAYS THE CELL'S OWN NODE, since the read-through. A tile whose child
 * holds `HOIST_SHARE_PCT` of it lays that child's children instead, and keeps
 * going while the chain does — so "the cells hanging off this one are its
 * children" is exactly the assumption the calm pass invalidated, and every test
 * below that walks from a cell to the tree has to ask this first.
 *
 * Read from the CELL rather than recomputed, so a layout that recorded the wrong
 * chain end fails here rather than being confirmed by a second copy of its own
 * bug. `laidFromAgrees` below is the other half: it checks the record against
 * `hoistChain`, which is the independent spelling of the rule.
 */
function laidFrom(cell: Cell): number {
  const hoisted = cell.hoistedNodeId ?? -1;
  return hoisted >= 0 ? hoisted : cell.nodeId;
}

/** `hoistChain`'s answer for a cell, which the layout's own record must match. */
function laidFromAgrees(v: SnapshotView, cell: Cell): boolean {
  const chain = hoistChain(v, cell.nodeId);
  const end = chain.length > 0 ? (chain[chain.length - 1] ?? cell.nodeId) : cell.nodeId;
  return end === laidFrom(cell);
}

/**
 * Every sibling the read-through stepped past on its way down from `fromId`.
 *
 * The fold's count has to carry these: a wrapper the map read through might have
 * had ninety siblings, and a fold that counted only the children of the chain's
 * END would report one folder folded and hide them.
 */
function skippedSiblings(v: SnapshotView, fromId: number): number {
  let total = 0;
  let at = fromId;
  for (const link of hoistChain(v, fromId)) {
    total += v.node(at).childCount - 1;
    at = link;
  }
  return total;
}

describe('the shape of a treemap', () => {
  it('slices cells by depth, with depthOffsets covering exactly maxDepth + 2 entries', () => {
    expect(layout.depthOffsets).toHaveLength(SHIPPED.maxDepth + 2);
    expect(layout.depthOffsets[0]).toBe(0);
    expect(layout.depthOffsets[layout.depthOffsets.length - 1]).toBe(layout.cells.length);
    for (let d = 0; d + 1 < layout.depthOffsets.length; d += 1) {
      const from = layout.depthOffsets[d] ?? 0;
      const to = layout.depthOffsets[d + 1] ?? 0;
      expect(to).toBeGreaterThanOrEqual(from);
      for (let i = from; i < to; i += 1) expect(layout.cells[i]?.depth).toBe(d);
    }
  });

  it('puts exactly one cell — the root — at depth 0, covering the whole viewport', () => {
    expect((layout.depthOffsets[1] ?? 0) - (layout.depthOffsets[0] ?? 0)).toBe(1);
    const root = layout.cells[0];
    expect(root?.depth).toBe(0);
    expect(root?.parentCell).toBe(-1);
    expect(root?.nodeId).toBe(0);
    expect(root?.branch).toBe(-1);
    expect(root?.x).toBe(0);
    expect(root?.y).toBe(0);
    expect(root?.w).toBe(VIEWPORT.width);
    expect(root?.h).toBe(VIEWPORT.height);
  });

  it('keeps one parent’s children contiguous inside a depth slice, and parentCell non-decreasing across it', () => {
    // ⚠️ BOTH ARE WHAT `rect-hittest.ts` DESCENDS ON. It finds a cell's children
    // by two binary searches over the next depth's slice, so a slice whose
    // `parentCell` values were merely grouped but not ordered — or one where a
    // parent's children came in two blocks — would make the hit test start
    // silently missing tiles. The property is asserted here because this is the
    // file that produces it.
    for (const result of [layout, layoutTreemap(view, 0, MAXIMAL), layoutTreemap(smallMock(), 0, SHIPPED)]) {
      for (let d = 0; d + 1 < result.depthOffsets.length; d += 1) {
        const from = result.depthOffsets[d] ?? 0;
        const to = result.depthOffsets[d + 1] ?? 0;
        const seen = new Set<number>();
        let previous = -1;
        for (let i = from; i < to; i += 1) {
          const parent = result.cells[i]?.parentCell ?? -1;
          expect(parent).toBeGreaterThanOrEqual(previous);
          if (parent !== previous) {
            expect(seen.has(parent), `parent ${parent} owns two separate blocks at depth ${d}`).toBe(false);
            seen.add(parent);
            previous = parent;
          }
        }
      }
    }
  });

  it('nests every cell inside its parent, one depth down', () => {
    for (const cell of layout.cells) {
      if (cell.parentCell < 0) continue;
      const parent = layout.cells[cell.parentCell];
      if (parent === undefined) continue;
      expect(cell.depth).toBe(parent.depth + 1);
      expect(cell.x).toBeGreaterThanOrEqual(parent.x - 1e-9);
      expect(cell.y).toBeGreaterThanOrEqual(parent.y - 1e-9);
      expect(cell.x + cell.w).toBeLessThanOrEqual(parent.x + parent.w + 1e-9);
      expect(cell.y + cell.h).toBeLessThanOrEqual(parent.y + parent.h + 1e-9);
      expect(cell.w).toBeGreaterThanOrEqual(0);
      expect(cell.h).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps parentCell pointing at the right cell after the regroup by depth', () => {
    // Cells are emitted depth-first and handed back depth-major, so every index
    // moves. A remap that was subtly wrong would still produce tiles nested
    // correctly BY GEOMETRY while pointing at the wrong node — an inspector
    // breadcrumb that reads plausibly and is a lie. Checked against the TREE.
    // ⚠️ AND THE TREE PARENT IS NOT ALWAYS THE CELL'S NODE. Since the
    // read-through, a tile may hold the children of a descendant several links
    // down — so the expectation is "hangs off whatever this tile was LAID
    // FROM", which is the cell's own record of its chain end, cross-checked
    // against `hoistChain`'s independent answer.
    //
    // ⚠️ CHECKED ON BOTH MAPS BECAUSE THE SHIPPED ONE NO LONGER READS THROUGH
    // ANYTHING. Raising the meaning floor to 8100 stops most parents drawing
    // children at all, and every chain on this mock happens to start below the
    // level the shipped map still opens — so `hoisted` is 0 at 1600x1000 and 29
    // at 3840x2160 `[verified: run 2026-08-17]`. Keeping only the shipped map
    // would leave the hoist-aware branch of this assertion uncovered while the
    // test went on passing, which is the worst of both.
    let real = 0;
    let synthetic = 0;
    let hoisted = 0;
    for (const result of [layout, layoutTreemap(view, 0, MAXIMAL)]) {
      for (const cell of result.cells) {
        if (cell.parentCell < 0) continue;
        const parent = result.cells[cell.parentCell];
        expect(parent).toBeDefined();
        if (parent === undefined) continue;
        expect(laidFromAgrees(view, parent), `cell ${cell.parentCell} disagrees with hoistChain about its chain end`).toBe(true);
        if (laidFrom(parent) !== parent.nodeId) hoisted += 1;
        if (cell.kind === 'node') {
          expect(view.node(cell.nodeId).parent, `cell for node ${cell.nodeId} hangs off the wrong parent`).toBe(laidFrom(parent));
          real += 1;
        } else {
          // Synthetic tiles stay attached to the tile's OWN node, not the chain
          // end: the fold is the parent's residual, and it is the parent that has
          // to add up.
          expect(cell.nodeId).toBe(parent.nodeId);
          synthetic += 1;
        }
      }
    }
    // `[verified: run 2026-08-17]` 284 real and 100 synthetic across the two
    // maps, 58 of the edges hanging off a tile the map read through. All three
    // guard against passing on an empty map; the third is what keeps the
    // hoist-aware branch above covered.
    expect(real).toBeGreaterThan(200);
    expect(synthetic).toBeGreaterThan(50);
    expect(hoisted).toBeGreaterThan(0);
  });

  it('stops at maxDepth, and empty depths are empty slices rather than missing ones', () => {
    for (const cell of layout.cells) expect(cell.depth).toBeLessThanOrEqual(SHIPPED.maxDepth);
    const flat = layoutTreemap(view, 0, { ...VIEWPORT, maxDepth: 0, minTilePx: 3 });
    expect(flat.cells).toHaveLength(1);
    expect(flat.depthOffsets).toHaveLength(2);
    const deep = layoutTreemap(smallMock(), 0, { width: 200, height: 120, maxDepth: 6, minTilePx: 3 });
    expect(deep.depthOffsets).toHaveLength(8);
    expect(deep.depthOffsets[deep.depthOffsets.length - 1]).toBe(deep.cells.length);
  });

  it('is deterministic: the same snapshot, root and options produce identical cells', () => {
    const again = layoutTreemap(view, 0, SHIPPED);
    expect(again.cells).toEqual(layout.cells);
    expect(Array.from(again.depthOffsets)).toEqual(Array.from(layout.depthOffsets));
  });

  it('lays a re-rooted subtree in its own right, filling the same viewport', () => {
    const subtree = view.children(0, 1)[0]?.index ?? 1;
    const reRooted = layoutTreemap(view, subtree, SHIPPED);
    expect(reRooted.cells[0]?.nodeId).toBe(subtree);
    expect(reRooted.cells[0]?.size).toBe(view.node(subtree).size);
    expect(reRooted.cells[0]?.w).toBe(VIEWPORT.width);
    expect(assertConservation(reRooted, 're-rooted')).toBeGreaterThan(5);
  });
});

describe('the fold', () => {
  it('conserves bytes exactly at every parent, in bigint, across every setting the product ships', () => {
    const settings = [
      SHIPPED,
      MAXIMAL,
      { ...VIEWPORT, maxDepth: 2, minTilePx: 3 },
      { ...VIEWPORT, maxDepth: 6, minTilePx: 12 },
      { width: 380, height: 240, maxDepth: 6, minTilePx: 3 },
      { ...VIEWPORT, maxDepth: 6, minTilePx: 3, expandSmaller: true },
    ] as const;
    for (const opts of settings) {
      const checked = assertConservation(layoutTreemap(view, 0, opts), JSON.stringify(opts));
      expect(checked).toBeGreaterThan(0);
    }
    // ⚠️ THE NUMBER FELL BECAUSE THE MAP DID, NOT BECAUSE THE PROMISE DID, AND
    // IT HAS NOW FALLEN TWICE. The calm pass took the shipped map from 682 cells
    // to 130; the design review's 8100 floor takes it to 73, with 15 parents
    // that have children rather than 27 `[verified: run 2026-08-17]`. That is
    // the review asking for it — a tile between 40 and 87px wide draws an
    // unreadable stub, so it folds instead. Conservation is still exact at every
    // one of them; this is only the guard against the whole assertion going
    // vacuous on an empty layout.
    expect(assertConservation(layout, 'shipped')).toBeGreaterThan(10);
    expect(assertConservation(layoutTreemap(view, 0, MAXIMAL), 'maximal')).toBeGreaterThan(50);
  });

  it('keeps a PREFIX of each parent’s children, which is the only reason it is cheap', () => {
    // Children are size-descending by frozen format, so the kept ones are the
    // first `k` records of the contiguous child range — of whatever node the
    // tile was LAID FROM. The read-through moves which range that is; it does
    // not make the kept set anything other than a prefix of it, and a descent
    // that had started visiting tails would show up here whichever range it
    // walked.
    //
    // Both maps, because the shipped one no longer reads through anything at
    // the 8100 floor — see the note on the regroup test above.
    let checked = 0;
    let throughAChain = 0;
    for (const result of [layout, layoutTreemap(view, 0, MAXIMAL)]) {
      for (let p = 0; p < result.cells.length; p += 1) {
        const parent = result.cells[p];
        if (parent === undefined || parent.kind !== 'node') continue;
        const kids = childRange(result, p).filter((c) => c.kind === 'node');
        if (kids.length === 0) continue;
        const source = laidFrom(parent);
        if (source !== parent.nodeId) throughAChain += 1;
        const firstChild = view.node(source).firstChild;
        for (let i = 0; i < kids.length; i += 1) {
          expect(kids[i]?.nodeId, `cell ${p} kept a non-prefix child`).toBe(firstChild + i);
        }
        checked += 1;
      }
    }
    // 15 parents at the shipped settings and 85 at the maximal ones, 29 of them
    // reading through a chain `[verified: run 2026-08-17]`.
    expect(checked).toBeGreaterThan(60);
    expect(throughAChain).toBeGreaterThan(0);
  });

  it('marks a fold with the count and the bytes it swallowed', () => {
    // Both maps: the shipped one no longer reads through anything at the 8100
    // floor, so the hoist-aware half of the count below is only exercised at the
    // maximal settings. See the note on the regroup test above.
    const deep = layoutTreemap(view, 0, MAXIMAL);
    const folds = [...layout.cells, ...deep.cells].filter((c) => c.kind === 'smaller');
    expect(folds.length).toBeGreaterThan(0);
    for (const fold of folds) {
      const result = layout.cells.includes(fold) ? layout : deep;
      expect(fold.foldedBytes).toBe(fold.size);
      expect(fold.size).toBeGreaterThan(0n);
      expect(fold.branch).toBe(-1);
      const parent = result.cells[fold.parentCell];
      expect(fold.nodeId).toBe(parent?.nodeId);
      if (parent === undefined) continue;
      // ⚠️ THE COUNT SPANS THE WHOLE READ-THROUGH. It is the children of the
      // node the tile was laid from that did not make the floor, PLUS every
      // sibling the chain stepped past on the way down. Counting only the first
      // would report "1 smaller" for a wrapper the map skipped and quietly lose
      // the ninety folders beside it.
      const kept = childRange(result, fold.parentCell).filter((c) => c.kind === 'node').length;
      const expected = view.node(laidFrom(parent)).childCount - kept + skippedSiblings(view, parent.nodeId);
      expect(fold.foldedCount, `the fold under cell ${fold.parentCell} miscounted`).toBe(expected);
    }
    expect(folds.some((f) => f.foldedCount > 0)).toBe(true);
    // The hoist-aware half of the expectation is really exercised: folds under a
    // tile the map read through exist at the maximal settings
    // `[verified: run 2026-08-17]`.
    expect(deep.cells.some((f) => f.kind === 'smaller' && skippedSiblings(view, deep.cells[f.parentCell]?.nodeId ?? 0) > 0)).toBe(true);
  });

  it('emits no fold where nothing was folded, because a directory owns no bytes', () => {
    // A directory contributes zero bytes of its own by orchestrator ruling, so a
    // parent whose children were all kept has a tail of exactly zero and gets no
    // fold. If that ruling is ever revisited this flips to "every such parent has
    // a residual-only fold" — conservation above holds either way, which is the
    // point of stating it separately.
    //
    // ⚠️ A ZERO-COUNT FOLD IS NOW LEGAL, and this test is about the mock rather
    // than about the layout. A tile the map read THROUGH can keep every child of
    // the chain's end and still owe a residual — the links' own bytes, and any
    // sibling of a link that carried some — which is a fold that folded no
    // CHILD. It cannot happen on a tree where directories own nothing, so it
    // does not happen here; `engine-treemap-hoist.test.ts` builds one on purpose
    // and asserts the fold appears with a count of zero.
    expect(layout.cells.filter((c) => c.kind === 'smaller' && c.foldedCount === 0)).toEqual([]);
  });

  it('folds nothing when expandSmaller drops the threshold, and still conserves', () => {
    const small = smallMock();
    const folded = layoutTreemap(small, 0, SHIPPED);
    const expanded = layoutTreemap(small, 0, { ...SHIPPED, expandSmaller: true });
    expect(expanded.cells.length).toBeGreaterThan(folded.cells.length);
    expect(expanded.cells.some((c) => c.kind === 'smaller' && c.foldedCount > 0)).toBe(false);
    expect(assertConservation(expanded, 'expandSmaller')).toBeGreaterThan(5);
  });

  it('emits the fold even where its rect has collapsed, because the bytes are still real', () => {
    // ⚠️ CONSERVATION IS A LAYOUT PROPERTY, NOT A RENDERING NICETY. A residual
    // too small to draw is still bytes, and a fold dropped for being invisible is
    // a parent that no longer adds up.
    //
    // ⚠️ MEASURED AT `MAXIMAL` RATHER THAN AT THE SHIPPED SETTINGS SINCE THE
    // DESIGN-REVIEW PASS. Halving the gaps left every shipped fold with area to
    // spare, so the shipped map has none of these at all `[verified: run
    // 2026-08-17 — 0 at 1600x1000 depth 3, 4 at 3840x2160 depth 6]`. A
    // zero-area fold is still a NORMAL outcome and not an edge case — the
    // measured volume lays one of 7.2 MB at 0 x 163 px — so the assertion moves
    // to where the population lives rather than being relaxed away.
    const deep = layoutTreemap(view, 0, MAXIMAL);
    const tiny = deep.cells.filter((c) => c.kind === 'smaller' && c.w * c.h < 1);
    expect(tiny.length).toBeGreaterThan(0);
    for (const cell of tiny) expect(cell.size).toBeGreaterThan(0n);
    expect(assertConservation(deep, 'collapsed folds')).toBeGreaterThan(20);
  });

  it('closes a tile whose fold would have BEEN its whole interior, rather than framing nothing', () => {
    // ⚠️ THE FIFTH GATE. A parent that kept no child draws one grey rectangle
    // over its entire inside, which repeats what the parent's own tile already
    // said and reads as a frame around nothing. It closes instead — and because
    // "a gate emits NOTHING" is the file's invariant, conservation does not
    // notice: a parent with no children in the layout is never summed, and it
    // still carries its own whole size.
    const dust: Spec[] = [];
    for (let i = 0; i < 300; i += 1) dust.push(file(`dust-${i.toString(36)}.dat`, BigInt(4096 * (1 + (i % 5)))));
    // ⚠️ `anchor.bin` IS SIZED SO THAT `Bucket` SURVIVES AND ITS CHILDREN DO NOT,
    // which is a narrower window at the 8100 floor than it was at 2816. Bucket
    // needs an interior over `MIN_CHILD_SLOTS * 8100` or the ADAPTIVE gate closes
    // it first and this test stops being about the fifth gate at all; its
    // children need to be under 8100 apiece, which 300 dust files comfortably
    // are. At 70 MB of anchor, Bucket takes about 5% of the canvas.
    const v = fixtureView(dir('', [dir('Bucket', dust), file('anchor.bin', 70_000_000n)]));
    const bucket = v.children(0).find((c) => v.nameOf(c) === 'Bucket');
    expect(bucket).toBeDefined();
    if (bucket === undefined) return;

    const laid = layoutTreemap(v, 0, SHIPPED);
    const cell = laid.cells.find((c) => c.nodeId === bucket.index && c.kind === 'node');
    expect(cell).toBeDefined();
    // Nothing at all hangs off it — not even a fold.
    expect(childRange(laid, laid.cells.indexOf(cell as Cell))).toEqual([]);
    // And the tile says what it is holding, which is the half of the gate that
    // did not exist before: 300 items, the largest of them 20,480 bytes.
    expect(cell?.closedCount).toBe(300);
    expect(cell?.closedLargestBytes).toBe(20_480n);
    expect(cell?.size).toBe(bucket.size);
    expect(assertConservation(laid, 'whole-interior fold')).toBeGreaterThan(0);

    // ⚠️ AND THE HIDDEN TILE SURVIVES THE SAME SHAPE AT THE VOLUME ROOT. With
    // hidden space present the interior is a fold AND a hatch — two tiles and a
    // real division of the rect — so the suppression must not fire, or the first
    // level would draw its hatch without the fold that balances it and stop
    // adding up.
    const withHidden = fixtureView(dir('', dust), { hiddenBytes: 400_000_000 });
    const hiddenLaid = layoutTreemap(withHidden, 0, SHIPPED);
    expect(hiddenLaid.cells.filter((c) => c.kind === 'hidden')).toHaveLength(1);
    expect(hiddenLaid.cells.filter((c) => c.kind === 'smaller')).toHaveLength(1);
    expect(hiddenLaid.cells[0]?.closedCount).toBeUndefined();
    expect(assertConservation(hiddenLaid, 'hidden beside a whole-interior fold')).toBe(1);

    // ⚠️ AND DEPTH 0 IS EXEMPT EVEN WITHOUT A HIDDEN TILE. The gate's argument is
    // that nothing is lost because the PARENT's tile stays on screen; at depth 0
    // the root cell is never painted, so there is no parent tile to carry the
    // meaning and suppressing would leave a blank canvas — indistinguishable
    // from a failed scan, and against "every pixel of the canvas is a file or
    // folder". Two thousand equal files take 800 px^2 each of a 1600x1000
    // canvas, under even the relaxed depth-1 floor of 1408, so every one of them
    // folds and the fold IS the canvas — and it is still drawn, one grey tile
    // saying how many. (Orchestrator ruling, design-review pass.)
    const many: Spec[] = [];
    for (let i = 0; i < 2_000; i += 1) many.push(file(`equal-${i.toString(36)}.dat`, 4096n));
    const bare = layoutTreemap(fixtureView(dir('', many)), 0, SHIPPED);
    expect(bare.cells).toHaveLength(2);
    expect(bare.cells[1]?.kind).toBe('smaller');
    expect(bare.cells[1]?.foldedCount).toBe(2_000);
    expect(bare.cells[1]?.size).toBe(bare.cells[0]?.size);
    expect(bare.cells[0]?.closedCount).toBeUndefined();
    expect(assertConservation(bare, 'whole-interior fold at depth 0')).toBe(1);
  });

  it('records what a gate closed on the tile it closed, at every gate that closes one', () => {
    // Absent on a real leaf and on a tile that drew its children; present, with a
    // count and a largest, wherever a gate refused. `0` is never written — nothing
    // closed is nothing to say.
    let closed = 0;
    let drew = 0;
    for (let p = 0; p < layout.cells.length; p += 1) {
      const cell = layout.cells[p];
      if (cell === undefined) continue;
      const kids = childRange(layout, p);
      if (cell.closedCount !== undefined) {
        expect(kids, `cell ${p} both drew children and claims to be closed`).toEqual([]);
        expect(cell.kind).toBe('node');
        expect(cell.closedCount).toBeGreaterThan(0);
        expect(cell.closedLargestBytes).toBeGreaterThanOrEqual(0n);
        expect(view.node(cell.nodeId).childCount).toBeGreaterThan(0);
        closed += 1;
      } else if (kids.length > 0) {
        drew += 1;
      }
    }
    // 42 closed tiles and 15 that drew, at the shipped settings
    // `[verified: run 2026-08-17]`. Both fell with the floor, and the ratio is
    // the review's point rather than a regression: a tile that would have drawn
    // stubs now closes and says what is inside it instead.
    expect(closed).toBeGreaterThan(20);
    expect(drew).toBeGreaterThan(10);
    // A file has no children, so it is a leaf and never a closed tile. Looked
    // for at the maximal settings: at the 8100 floor the shipped map draws only
    // directories, which is itself the review's point about what survives.
    const deep = layoutTreemap(view, 0, MAXIMAL);
    const leaf = deep.cells.find((c) => c.kind === 'node' && view.node(c.nodeId).childCount === 0);
    expect(leaf).toBeDefined();
    expect(leaf?.closedCount).toBeUndefined();
  });
});

describe('hidden space', () => {
  it('emits exactly one hidden tile at depth 1 under a volume root, sized from the manifest', () => {
    const hidden = layout.cells.filter((c) => c.kind === 'hidden');
    expect(hidden).toHaveLength(1);
    const cell = hidden[0];
    expect(cell?.depth).toBe(1);
    expect(cell?.parentCell).toBe(0);
    // Synthetic, like the fold: it carries the ROOT's node id, so a caller must
    // switch on `kind` before treating it as a node.
    expect(cell?.nodeId).toBe(0);
    expect(cell?.foldedCount).toBe(0);
    expect(cell?.foldedBytes).toBe(0n);
    expect(cell?.branch).toBe(-1);
    // ⚠️ READ, NEVER DERIVED. The sunburst's version of this once computed
    // `containerUsed - root.size` and drew a volume-sized wedge over somebody's
    // Downloads folder. The scanner is the authority.
    expect(cell?.size).toBe(BigInt(view.manifest.totals.hiddenBytes));
  });

  it('makes the root cell the container’s used total, and the first level add up to it', () => {
    const root = layout.cells[0];
    expect(root?.size).toBe(view.node(0).size + BigInt(view.manifest.totals.hiddenBytes));
    let sum = 0n;
    for (const cell of layout.cells) {
      if (cell.parentCell === 0) sum += cell.size;
    }
    expect(sum).toBe(root?.size);
  });

  it('places it LAST among the root’s children, after the fold', () => {
    const firstLevel = layout.cells.filter((c) => c.parentCell === 0);
    expect(firstLevel[firstLevel.length - 1]?.kind).toBe('hidden');
    const foldAt = firstLevel.findIndex((c) => c.kind === 'smaller');
    if (foldAt >= 0) expect(foldAt).toBe(firstLevel.length - 2);
  });

  it('emits none when the manifest reports no hidden space', () => {
    const clean = openMockSnapshot({ hiddenFraction: 0, seed: 4 });
    expect(clean.manifest.totals.hiddenBytes).toBe(0);
    const laid = layoutTreemap(clean, 0, SHIPPED);
    expect(laid.cells.filter((c) => c.kind === 'hidden')).toEqual([]);
    expect(laid.cells[0]?.size).toBe(clean.node(0).size);
  });

  it('emits NONE for a folder scan, whose containerUsed is about a different thing', () => {
    // ⚠️ THE REGRESSION THE SUNBURST PAID FOR. `scan --root <folder>` reports
    // `totals.hiddenBytes: 0` because hidden space is a volume-scan concept,
    // while `volume.containerUsed` still describes the whole VOLUME the folder
    // sits on. Deriving hidden space from the difference invents a residual out
    // of the gap between a volume and a folder.
    const folder = openMockSnapshot({ scanKind: 'folder', seed: 21 });
    expect(folder.manifest.totals.hiddenBytes).toBe(0);
    expect(folder.manifest.volume.containerUsed).toBeGreaterThan(Number(folder.node(0).size) * 5);
    const laid = layoutTreemap(folder, 0, SHIPPED);
    expect(laid.cells.filter((c) => c.kind === 'hidden')).toEqual([]);
    expect(laid.cells[0]?.size).toBe(folder.node(0).size);
  });

  it('refuses a hidden tile on a folder scan even if the manifest claims one', () => {
    // Belt to the scanner's braces. A conforming folder scan writes zero, so
    // this can only be a malformed snapshot — and the claim about the SCAN KIND
    // is the one to believe, because a folder has no reconciliation to report.
    const claimed = fixtureView(dir('', [file('one.mov', 4096n), file('two.mov', 2048n)]), {
      hiddenBytes: 1_000_000,
      scanKind: 'folder',
    });
    expect(claimed.manifest.totals.hiddenBytes).toBe(1_000_000);
    const laid = layoutTreemap(claimed, 0, SHIPPED);
    expect(laid.cells.filter((c) => c.kind === 'hidden')).toEqual([]);
  });

  it('treats an ABSENT scanKind as a volume, which is the backward default', () => {
    // ⚠️ THE PATH EVERY SNAPSHOT ALREADY ON A USER'S DISK TAKES. A .dsks is a
    // persisted cache, so pre-ruling files keep the behaviour they were written
    // under. The default mock omits the key, so most of this suite is on it.
    expect(view.manifest.volume.scanKind).toBeUndefined();
    expect(layout.cells.filter((c) => c.kind === 'hidden')).toHaveLength(1);
    const explicit = openMockSnapshot({ scanKind: 'volume', seed: 21 });
    const legacy = openMockSnapshot({ seed: 21 });
    expect(legacy.manifest.volume.scanKind).toBeUndefined();
    expect(layoutTreemap(legacy, 0, SHIPPED).cells).toEqual(layoutTreemap(explicit, 0, SHIPPED).cells);
  });

  it('emits none when re-rooted, since a subtree claims nothing about free space', () => {
    const subtree = view.children(0, 1)[0]?.index ?? 1;
    expect(layoutTreemap(view, subtree, SHIPPED).cells.filter((c) => c.kind === 'hidden')).toEqual([]);
  });
});

/**
 * The branch palette, which is a claim about the TREE and not about the view.
 *
 * The design spec is one sentence — "hue is assigned per top-level branch and
 * inherited downward" — and its zoomed mock keeps every tile violet because the
 * branch it zoomed into is the volume's violet one. So the property under test
 * is stability across a re-root: laying the same node out at the scan root and
 * again as the zoom root must agree about its colour. The round-robin itself is
 * only the scan root's business.
 */
describe('the branch palette', () => {
  it('gives the scan root’s children i % 5 in layout order and every descendant its ancestor’s hue', () => {
    const firstLevel = layout.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    expect(firstLevel.length).toBeGreaterThan(BRANCH_COUNT);
    for (let i = 0; i < firstLevel.length; i += 1) expect(firstLevel[i]?.branch).toBe(i % BRANCH_COUNT);

    for (const cell of layout.cells) {
      if (cell.depth < 2 || cell.kind !== 'node') continue;
      expect(layout.cells[cell.parentCell]?.branch).toBe(cell.branch);
    }
  });

  it('gives the root and every synthetic tile -1, so nothing looks up a hue for them', () => {
    expect(layout.cells[0]?.branch).toBe(-1);
    for (const cell of layout.cells) {
      if (cell.kind !== 'node') expect(cell.branch).toBe(-1);
      else if (cell.depth > 0) expect(cell.branch).toBeGreaterThanOrEqual(0);
    }
  });

  it('paints a re-rooted layout in its depth-1 ancestor’s hue, so a zoom does not repaint the map', () => {
    // ⚠️ THE BUG THIS CLOSES: the round-robin used to be handed to the children
    // of whatever was CURRENTLY rooted, so every zoom recoloured the whole view
    // and colour carried no information across one. The hue a tile has in the
    // volume layout is the hue it must still have when it is the root.
    const firstLevel = layout.cells.filter((c) => c.parentCell === 0 && c.kind === 'node').slice(0, 10);
    expect(firstLevel.length).toBeGreaterThan(BRANCH_COUNT);
    let synthetic = 0;
    let widest = 0;
    for (const top of firstLevel) {
      const reRooted = layoutTreemap(view, top.nodeId, SHIPPED);
      // The root cell is never painted, and keeps the -1 the contract gives it.
      expect(reRooted.cells[0]?.branch).toBe(-1);
      let tiles = 0;
      let siblings = 0;
      for (const cell of reRooted.cells) {
        if (cell.depth === 0) continue;
        if (cell.kind === 'node') {
          expect(cell.branch, `node ${cell.nodeId} changed hue when ${top.nodeId} became the root`).toBe(top.branch);
          tiles += 1;
          if (cell.depth === 1) siblings += 1;
        } else {
          // ⚠️ THE HATCH HAS NO HUE AT ANY ROOT; A FOLD HANGING OFF THE UNPAINTED
          // ROOT CELL HAS THE ROOT'S. Both depth-1 folds — the root's own tail
          // and, when the map explodes, the dominant child's — resolve from
          // `cell.branch` because `cells[0]` is never painted and gives the
          // renderer no fill to tint into. Deeper folds keep `-1` and take their
          // parent tile's fill instead.
          //
          // ⚠️ THIS USED TO BE `expect([-1, top.branch]).toContain(...)`, WHICH
          // PASSED WHETHER OR NOT THE TINT EXISTED. It is split by depth now, so
          // a regression to the flat grey fails here rather than being waved
          // through by an alternation. See the test below for the case itself.
          if (cell.kind === 'hidden' || cell.depth > 1) expect(cell.branch).toBe(-1);
          else expect(cell.branch, `a depth-1 fold under root ${top.nodeId} lost its hue`).toBe(top.branch);
          synthetic += 1;
        }
      }
      expect(tiles).toBeGreaterThan(0);
      if (siblings > widest) widest = siblings;
    }
    // Both guard against passing vacuously. `widest` is the one that refutes the
    // old behaviour outright: a zoom root with several children whose tiles all
    // share ONE hue cannot be the output of a round-robin over those children.
    expect(widest).toBeGreaterThan(1);
    expect(synthetic).toBeGreaterThan(0);
  });

  it('tints the layout root’s own tail into the branch it belongs to, and leaves only the scan root’s grey', () => {
    // ⚠️ THE DEFECT THIS CLOSES, MEASURED FROM CANVAS PIXELS: zoomed into the
    // teal branch, the current root's own fold was a 426 x 468 px FLAT GREY SLAB
    // over roughly a third of the canvas — the achromatic neutral, and the
    // brightest thing on screen, in the middle of a coloured field
    // `[verified: launching 2026-08-17 — mock-gap QA]`. It carried `branch: -1`
    // on the argument that "the root's own tail belongs to no one branch", which
    // is true of a VOLUME and false of every other root: the user zoomed by
    // clicking a tile, that tile has a hue, and its remainder is part of it.
    //
    // The renderer's half is `foldGround`: a fold takes its parent TILE's fill,
    // and `cells[0]` is never painted, so a depth-1 fold has only its own
    // `branch` to fall back on. That is why this is decided here, in the one
    // place that already knows what hue a re-rooted layout inherited.
    const roots = layout.cells.filter((c) => c.parentCell === 0 && c.kind === 'node').slice(0, 8);
    expect(roots.length).toBeGreaterThan(BRANCH_COUNT);

    let tinted = 0;
    for (const top of roots) {
      const reRooted = layoutTreemap(view, top.nodeId, SHIPPED);
      const own = reRooted.cells.find((c) => c.kind === 'smaller' && c.parentCell === 0 && c.nodeId === top.nodeId);
      if (own === undefined) continue;
      expect(own.branch, `${view.name(top.nodeId)}'s own tail is drawing the flat neutral`).toBe(top.branch);
      expect(own.branch).toBeGreaterThanOrEqual(0);
      tinted += 1;
    }
    // Not vacuous, and it is the slab from the QA: a fold big enough to matter
    // exists under most branches of the mock.
    expect(tinted).toBeGreaterThan(3);

    // ⚠️ AND THE SCAN ROOT KEEPS THE NEUTRAL, which is the half that must NOT
    // move. A volume's own tail genuinely belongs to no branch, there is no hue
    // it could honestly take, and `--tm-smaller`'s whole derivation in
    // `tokens.css` (L* 48.51, 4.05:1 on the canvas) is a claim about that one
    // tile — it only holds if the tile wears the token rather than a tint of it.
    const atScanRoot = layout.cells.filter((c) => c.kind === 'smaller' && c.parentCell === 0 && c.nodeId === view.rootIndex);
    expect(atScanRoot.length).toBeGreaterThan(0);
    for (const cell of atScanRoot) expect(cell.branch).toBe(-1);
    // The hatch is unconditional: hidden space is nobody's branch at any root.
    for (const cell of layout.cells) if (cell.kind === 'hidden') expect(cell.branch).toBe(-1);
  });

  it('resolves the hue through the whole parent chain, on a tree whose ordinals are known', () => {
    // Hand-built rather than mocked, because the point is the EXACT index: seven
    // top-level branches so the round-robin wraps, and a grandchild under each so
    // the walk has more than one level to climb.
    const tops: Spec[] = [];
    for (let i = 0; i < 7; i += 1) {
      // Strictly descending, so the writer's size-descending sort leaves them in
      // the order they were written and the ordinal is the loop counter.
      // ⚠️ `sibling` HOLDS 40% OF ITS TOP, NOT 14%. It used to be `scale / 4`,
      // which put `mid` at 86% — over the design-review pass's 70% explosion
      // share, so a layout rooted at `top-i` stopped drawing `mid-i` and promoted
      // its leaves instead. This test is about the hue a re-root resolves, not
      // about the explosion, so the fixture is sized to stay out of that band.
      const scale = BigInt(7 - i) * 1_000_000n;
      tops.push(
        dir(`top-${i}`, [dir(`mid-${i}`, [file(`leaf-a-${i}.bin`, scale), file(`leaf-b-${i}.bin`, scale / 2n)]), file(`sibling-${i}.bin`, scale)]),
      );
    }
    const v = fixtureView(dir('', tops));

    const whole = layoutTreemap(v, 0, SHIPPED);
    const firstLevel = whole.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    expect(firstLevel).toHaveLength(7);
    for (let i = 0; i < 7; i += 1) expect(firstLevel[i]?.branch).toBe(i % BRANCH_COUNT);

    for (let i = 0; i < 7; i += 1) {
      const top = v.children(0)[i];
      expect(top).toBeDefined();
      if (top === undefined) continue;
      const mid = v.children(top.index, 1)[0];
      expect(v.nameOf(mid ?? top)).toBe(`mid-${i}`);
      if (mid === undefined) continue;
      // One level up, then two: 5 and 6 are the wrap, and they must land on 0
      // and 1 rather than on 0 and 1 of the CURRENT root's children.
      for (const rootId of [top.index, mid.index]) {
        const reRooted = layoutTreemap(v, rootId, SHIPPED);
        // Two children at depth 1 under either root, so a round-robin over the
        // CURRENT root's children would have to produce two different hues here.
        expect(reRooted.cells.filter((c) => c.depth === 1 && c.kind === 'node')).toHaveLength(2);
        for (const cell of reRooted.cells) {
          if (cell.depth === 0) expect(cell.branch).toBe(-1);
          else if (cell.kind === 'node') expect(cell.branch, `${v.nameOf(v.node(cell.nodeId))} under root ${rootId}`).toBe(i % BRANCH_COUNT);
          else expect(cell.branch).toBe(-1);
        }
      }
    }
  });

  it('is deterministic under a re-root, and keeps the hue the node already had on the volume map', () => {
    const deepCell = layout.cells.find((c) => c.depth === 2 && c.kind === 'node' && c.size > 0n && view.node(c.nodeId).childCount > 2);
    expect(deepCell).toBeDefined();
    if (deepCell === undefined) return;
    const first = layoutTreemap(view, deepCell.nodeId, SHIPPED);
    const again = layoutTreemap(view, deepCell.nodeId, SHIPPED);
    expect(first.cells).toEqual(again.cells);
    expect(Array.from(first.depthOffsets)).toEqual(Array.from(again.depthOffsets));
    let tiles = 0;
    for (const cell of first.cells) {
      if (cell.depth === 0 || cell.kind !== 'node') continue;
      expect(cell.branch).toBe(deepCell.branch);
      tiles += 1;
    }
    expect(tiles).toBeGreaterThan(0);
  });
});

describe('labels and the header strip they reserve', () => {
  it('picks one of five modes, in the order the regions are tried', () => {
    // ⚠️ FIVE REGIONS, NOT A LADDER. Each assertion below names the region it is
    // in, because none of them is reachable by loosening a single threshold: a
    // tall narrow tile lands on `'rot-name'` while a short wide one lands on
    // `'name'`, and neither is a weaker version of the other.
    expect(labelMode(LABEL_MIN_WIDTH, LABEL_MIN_HEIGHT_PREFIX, true)).toBe('prefix-name-size');
    // ⚠️ ONE PIXEL NARROWER IS SILENT, NOT DEMOTED. That is the design review's
    // finding 6: a tile between 40 and 87px wide used to fall through to `'name'`
    // and draw `Gro...ers`, and the answer is that it says nothing and folds.
    expect(labelMode(LABEL_MIN_WIDTH - 1, LABEL_MIN_HEIGHT_PREFIX, true)).toBe('none');
    expect(labelMode(LABEL_MIN_WIDTH, LABEL_MIN_HEIGHT_PREFIX - 1, true)).toBe('name-size');
    // ⚠️ A TILE WITHOUT A PREFIX NEVER PAYS FOR ONE. `hasPrefix` is the only
    // difference between these two, and `headerHeight` would charge the second
    // 56 px of its interior for a line it has nothing to draw in.
    expect(labelMode(LABEL_MIN_WIDTH, LABEL_MIN_HEIGHT_PREFIX)).toBe('name-size');
    expect(labelMode(LABEL_MIN_WIDTH, LABEL_MIN_HEIGHT_PREFIX, false)).toBe('name-size');

    expect(labelMode(LABEL_MIN_WIDTH, LABEL_MIN_HEIGHT_NAME_SIZE)).toBe('name-size');
    expect(labelMode(LABEL_MIN_WIDTH, LABEL_MIN_HEIGHT_NAME_SIZE - 1)).toBe('name');
    expect(labelMode(LABEL_MIN_WIDTH - 1, LABEL_MIN_HEIGHT_NAME_SIZE)).toBe('none');

    // `'name'` is the SHORT-tile mode, not the NARROW-tile mode: 88 wide and
    // only 20 tall says its name, 87 wide and any height does not.
    expect(LABEL_MIN_WIDTH_NAME).toBe(88);
    expect(labelMode(LABEL_MIN_WIDTH_NAME, LABEL_MIN_HEIGHT_NAME)).toBe('name');
    expect(labelMode(LABEL_MIN_WIDTH_NAME - 1, LABEL_MIN_HEIGHT_NAME)).toBe('none');
    expect(labelMode(LABEL_MIN_WIDTH_NAME, LABEL_MIN_HEIGHT_NAME - 1)).toBe('none');
    // The whole 40-to-87 band the review found stubs in, at every height that
    // is not tall enough to turn the name on its side.
    for (const w of [40, 55, 70, 87]) {
      for (const h of [40, 60, 87]) expect(labelMode(w, h), `${w}x${h} should be silent`).toBe('none');
    }

    expect(labelMode(LABEL_MIN_WIDTH_ROT, LABEL_MIN_HEIGHT_ROT)).toBe('rot-name');
    expect(labelMode(LABEL_MIN_WIDTH_ROT - 1, LABEL_MIN_HEIGHT_ROT)).toBe('none');
    expect(labelMode(LABEL_MIN_WIDTH_ROT, LABEL_MIN_HEIGHT_ROT - 1)).toBe('none');
    // Wide enough for a horizontal name, so a horizontal test wins first — and
    // at 88px tall it is the `'name-size'` one, since 88 clears 48.
    expect(labelMode(LABEL_MIN_WIDTH_NAME, LABEL_MIN_HEIGHT_ROT)).toBe('name-size');
    expect(labelMode(LABEL_MIN_WIDTH_ROT, LABEL_MIN_HEIGHT_ROT)).toBe('rot-name');

    expect(labelMode(0, 0)).toBe('none');
    expect(labelMode(Number.NaN, Number.NaN)).toBe('none');
    expect(labelMode(Number.NaN, Number.NaN, true)).toBe('none');
  });

  it('reads its header strips off an explicit table, because the derivation retired', () => {
    // ⚠️ THIS ASSERTION USED TO BE THE DERIVATION AND IS NOW THE TABLE, ON
    // PURPOSE. `HEADER_HEIGHT_* = LABEL_MIN_HEIGHT_* - 8` was honest while every
    // mode was one horizontal band whose height was its own threshold; it is not,
    // now that `'rot-name'` reserves nothing and `'prefix-name-size'` draws a
    // third line. Leaving the subtraction while `LABEL_MIN_HEIGHT_NAME` fell from
    // 32 to 20 would have taken every named parent's strip from 24 px to 12 and
    // relaid the whole map as a side effect of a label threshold.
    expect(headerHeight('none')).toBe(0);
    expect(headerHeight('rot-name')).toBe(0);
    expect(headerHeight('name')).toBe(20);
    expect(headerHeight('name-size')).toBe(40);
    expect(headerHeight('prefix-name-size')).toBe(56);
    expect(HEADER_HEIGHT_NAME).toBe(20);
    expect(HEADER_HEIGHT_NAME_SIZE).toBe(40);
    expect(HEADER_HEIGHT_PREFIX).toBe(56);

    // ⚠️ AND `'name'` RESERVES EXACTLY ITS OWN THRESHOLD, WHICH IS THE POINT. A
    // 20 px tile earns a name, spends all 20 px on it, and is left with no
    // interior — so the existing inner-rect gate emits nothing and the tile is a
    // labelled closed leaf. That is the review's ask, arriving through a gate
    // that was already there rather than through a new rule.
    expect(HEADER_HEIGHT_NAME).toBe(LABEL_MIN_HEIGHT_NAME);
    expect(HEADER_HEIGHT_NAME_SIZE).toBeLessThan(LABEL_MIN_HEIGHT_NAME_SIZE);
    expect(HEADER_HEIGHT_PREFIX).toBeLessThan(LABEL_MIN_HEIGHT_PREFIX);

    // ⚠️ AND A 20 px STRIP CANNOT CARRY THE SHIPPED 15 px NAME LINE. The
    // renderer sets a label 6 px below the top of the strip, so 15 needs 21 and
    // there are 20 — one pixel short on every named tile. `'name'` is therefore
    // the compact mode and takes a 13 px line, which the engine owns because the
    // constraint is `HEADER_HEIGHT_NAME`'s. The renderer's own pin on the same
    // inequality is the other half of this; the point of the constant is that
    // there is one 13 rather than two.
    const rendererPadTop = 6;
    expect(rendererPadTop + LABEL_NAME_PX_COMPACT).toBeLessThanOrEqual(HEADER_HEIGHT_NAME);
    expect(rendererPadTop + 15).toBeGreaterThan(HEADER_HEIGHT_NAME);
    // The roomier strips are untouched: they hold the full-size line as they did.
    expect(rendererPadTop + 15).toBeLessThanOrEqual(HEADER_HEIGHT_NAME_SIZE);
    expect(rendererPadTop + 15).toBeLessThanOrEqual(HEADER_HEIGHT_PREFIX);
  });

  it('leaves nothing drawn at 40 px silent, over every viewport and depth the product can reach', () => {
    // ⚠️ THE REVIEW'S PROCESS NOTE, AND IT IS A MEASUREMENT WITH A THEOREM
    // INSIDE IT. This comment used to claim the whole thing was a theorem —
    // "`LABEL_MIN_WIDTH_NAME` is 40 and `LABEL_MIN_HEIGHT_NAME` is 20, so
    // `min(w, h) >= 40` implies both" — and that proof died when the threshold
    // went to 88 to stop the map drawing `Gro...ers`. It passed either way,
    // which is exactly how a stale derivation survives to mislead somebody.
    //
    // Two steps ARE proved, and they are worth having:
    //   1. `min(w, h) >= 40` gives `h >= 20` and `w >= 40` for free, so of
    //      `labelMode`'s five tests only the WIDTH ones can fail: a tile is
    //      silent exactly when `max(w, h) < 88`. The gate is therefore precisely
    //      "no drawn tile in the box [40, 88) x [40, 88)". (`w >= 40` is now an
    //      equality rather than slack, since `LABEL_MIN_WIDTH_ROT` moved 16 ->
    //      40 to match `SLIVER_MIN_PX`. The conclusion is untouched.)
    //   2. A drawn tile in that box has both edges over 40, so `pushDeflated`'s
    //      quarter-clamp cannot bind and its SLOT was exactly `w + TILE_GAP` by
    //      `h + TILE_GAP` — inside [42, 90) x [42, 90), an area under 8100.
    //      `MEANING_FLOOR` is 8100, so no such slot survives the floor.
    //
    // ⚠️ ONE STEP IS NOT PROVED, AND IT IS WHY THIS COUNTS RATHER THAN ASSERTS.
    // The floor is tested against the IDEAL area (`innerArea * size / basis`)
    // handed to squarify, not against the slot squarify actually returns; a
    // row's closing remainder and the last band's clamp can move one from the
    // other, by an amount nothing here bounds. So the offenders are counted over
    // every viewport and depth the product reaches, and the MARGIN is asserted
    // beside them: the narrowest gate-eligible tile measures 95.17 px at
    // 1600x1000 and 95.92 at 3840x2160, against the 88 it needs
    // `[verified: run 2026-08-17]`. A change that started eating that margin
    // shows up as a falling number long before it shows up as a silent tile on
    // somebody's screen.
    //
    // ⚠️ AND THE HYPOTHESIS IS NOW ASSERTED INSTEAD OF FILTERED FOR, WHICH IS THE
    // WHOLE POINT OF `SLIVER_MIN_PX`. This loop used to `continue` past every
    // tile under 40 px, because there were plenty of them and the gate was only
    // ever a claim about the ones above it. The short-edge rule makes the
    // antecedent universal: every kept node tile clears 40 px on its short edge,
    // measured after the gap, because one that did not was folded and its level
    // re-laid. So the skip becomes a COUNT, asserted at zero — 525 tiles, none
    // under 40, thinnest short edge 42.52 px `[verified: run 2026-08-17]`. It is
    // counted rather than proved for the same reason step 3 above is: the last
    // pass of the fit loop cuts on an ideal-area bound and the tile it leaves is
    // measured, not guaranteed.
    const adversarial: SnapshotView[] = [
      fixtureView(dir('', [file('big.mov', 1_048_576n), ...Array.from({ length: 40 }, (_, i) => file(`empty-${i}.log`, 0n))])),
      fixtureView(dir('', [file('master.mov', 10n ** 13n), ...Array.from({ length: 200 }, (_, i) => file(`dust-${i}.dat`, 4096n))])),
      fixtureView(dir('', [dir('Users', [file('one.mov', 8_000_000n), dir('Private', [], FLAG_DIRECTORY | FLAG_ACCESS_DENIED)]), dir('Library', [file('two.mov', 3_000_000n)])])),
    ];

    let drawn = 0;
    let offenders = 0;
    let slivers = 0;
    let narrowest = Number.POSITIVE_INFINITY;
    let thinnest = Number.POSITIVE_INFINITY;
    for (const v of [view, ...adversarial]) {
      for (const opts of [SHIPPED, MAXIMAL, { ...VIEWPORT, maxDepth: 6, minTilePx: 3 }, { ...MAXIMAL, maxDepth: 3 }]) {
        for (const cell of layoutTreemap(v, 0, opts).cells) {
          if (cell.kind !== 'node' || cell.depth === 0) continue;
          const short = Math.min(cell.w, cell.h);
          if (short < thinnest) thinnest = short;
          if (short < SLIVER_MIN_PX) {
            slivers += 1;
            continue;
          }
          drawn += 1;
          const long = Math.max(cell.w, cell.h);
          if (long < narrowest) narrowest = long;
          if (labelMode(cell.w, cell.h, (cell.hoistedNodeId ?? -1) >= 0) === 'none') offenders += 1;
        }
      }
    }
    // The gate's hypothesis, which is no longer a filter.
    expect(slivers).toBe(0);
    expect(thinnest).toBeGreaterThanOrEqual(SLIVER_MIN_PX);
    expect(offenders).toBe(0);
    // The margin, stated as its own number so that eating it is visible before
    // breaking it. Equivalent to the line above by step 1 of the reduction, and
    // that is the point: it fails with "91.75 is not >= 88" rather than with
    // "1 is not 0".
    expect(narrowest).toBeGreaterThanOrEqual(LABEL_MIN_WIDTH);
    // Not vacuous: there really are hundreds of tiles at or above 40 px
    // `[verified: run 2026-08-17]`.
    expect(drawn).toBeGreaterThan(150);
  });

  it('measures EVERY kind, because measuring node tiles only is what hid the folds', () => {
    // ⚠️ THE TEST ABOVE FILTERS TO `kind === 'node'`, AND THAT FILTER IS WHY A
    // LAUNCH QA FOUND WHAT A GREEN SUITE COULD NOT. It reported "worst aspect
    // 4.5:1" while the drawn map contained a 31.75:1 fold, five folds under 40 px
    // holding 21.09 GB across 973 items, and three cells with a zero dimension —
    // `154x0`, `0x282`, `280x0` `[verified: launching 2026-08-17]`. Every one of
    // them was outside the filter. So this test measures the same layouts with no
    // filter at all, and states what each kind actually comes out at.
    //
    // ⚠️ IT IS A LEDGER, NOT A PROMISE, AND THE DIRECTION OF EVERY ASSERTION IS
    // DELIBERATE. The mock-gap pass's transferable lesson was that the old sliver
    // tripwire ASSERTED THE DEFECT — `expect(shortest).toBeLessThan(40)` — so the
    // day somebody fixed it, the suite failed. Nothing here is bounded from
    // below. The fold numbers are one-way ratchets: they may fall to zero without
    // this test noticing, and they cannot rise.
    const opts = [SHIPPED, MAXIMAL, { ...VIEWPORT, maxDepth: 6, minTilePx: 3 }, { ...MAXIMAL, maxDepth: 3 }] as const;
    const kinds = ['node', 'smaller', 'hidden'] as const;
    const tally = new Map<string, { n: number; sub40: number; silent: number; bytes: bigint; zero: number; worst: number }>();
    for (const kind of kinds) tally.set(kind, { n: 0, sub40: 0, silent: 0, bytes: 0n, zero: 0, worst: 0 });
    let thinnestFold = Number.POSITIVE_INFINITY;

    for (const o of opts) {
      for (const cell of layoutTreemap(view, 0, o).cells) {
        if (cell.depth === 0) continue;
        const row = tally.get(cell.kind);
        if (row === undefined) continue;
        row.n += 1;
        const short = Math.min(cell.w, cell.h);
        const long = Math.max(cell.w, cell.h);
        if (cell.kind === 'smaller' && short < thinnestFold) thinnestFold = short;
        if (short <= 0) {
          row.zero += 1;
          continue;
        }
        if (long / short > row.worst) row.worst = long / short;
        if (short < SLIVER_MIN_PX) row.sub40 += 1;
        if (labelMode(cell.w, cell.h) === 'none') {
          row.silent += 1;
          row.bytes += cell.size;
        }
      }
    }

    const node = tally.get('node');
    const fold = tally.get('smaller');
    const hatch = tally.get('hidden');
    expect(node?.n).toBeGreaterThan(400);
    expect(fold?.n).toBeGreaterThan(100);
    expect(hatch?.n).toBeGreaterThan(0);

    // ⚠️ THE NODE ROW IS THE ONLY PROMISE ON THIS PAGE, and it is the one the fit
    // loop enforces: no kept node tile under 40 px on its short edge, none silent,
    // none at zero area. Measured 505 tiles, worst aspect 7.2:1
    // `[verified: run 2026-08-17]`.
    expect(node?.sub40).toBe(0);
    expect(node?.silent).toBe(0);
    expect(node?.zero).toBe(0);
    expect(node?.worst ?? 0).toBeLessThan(10);

    // ⚠️ THE FOLD ROW IS THE COST OF THE FIT LOOP'S EXEMPTION, WRITTEN DOWN. A
    // fold is nobody's child, so no floor cuts it and the loop does not measure
    // it — `layout/treemap.ts` carries the two mechanisms that were built to
    // close this and the reason neither could ship. Measured over these four
    // layouts `[verified: run 2026-08-17]`: 157 folds, of which 55 are under
    // 40 px and 51 say nothing at all, holding 50.62 GB between them; the
    // thinnest is 0.0005 px, the largest single silent one holds 4.53 GB, and
    // the worst aspect ratio anywhere in the drawn map is 410,660:1 — a fold,
    // never a node.
    expect(fold?.sub40 ?? 0).toBeLessThanOrEqual(55);
    expect(fold?.silent ?? 0).toBeLessThanOrEqual(51);
    expect(Number(fold?.bytes ?? 0n) / 1e9).toBeLessThanOrEqual(50.7);
    expect(fold?.worst ?? 0).toBeLessThanOrEqual(410_660);
    expect(thinnestFold).toBeLessThan(SLIVER_MIN_PX);

    // ⚠️ THE HATCH IS EXEMPT ON PURPOSE AND IS NOT A LEDGER ENTRY. Hidden space
    // is what the walk could not attribute: it is nobody's child, it cannot grow
    // by absorbing anything, and a thin one is a FACT ABOUT THE VOLUME rather
    // than a layout defect. Counted so a change that started drawing dozens of
    // them is visible, and otherwise left alone.
    expect(hatch?.n ?? 0).toBeLessThan(10);

    // ⚠️ A ZERO-AREA CELL IS EMITTED ON PURPOSE AND IS UNREACHABLE BY BOTH SCANS.
    // `a tile too small to draw is still bytes` is the layout's stated position:
    // conservation is a property of the cell list, and `views/inspector.ts` walks
    // that list on `parentCell` WITH NO GEOMETRY TEST, so a fold with no rect is
    // still a row in the rail carrying its count and its bytes. What it must
    // never be is hittable, and `rect-hittest.ts` refuses it at both predicates
    // — so every cell the hit test can return has a real rect.
    for (const o of opts) {
      const laid = layoutTreemap(view, 0, o);
      for (const cell of laid.cells) {
        if (cell.depth === 0 || cell.w > 0) continue;
        const hit = hitTestTreemap(laid, cell.x, cell.y);
        expect(hit === null || laid.cells[hit]?.w).not.toBe(0);
      }
    }
  });

  it('starts a labelled parent’s children below its header, and an unlabelled one below its padding', () => {
    const count = (result: TreemapLayout): { labelled: number; silent: number } => {
      let labelled = 0;
      let silent = 0;
      for (let p = 1; p < result.cells.length; p += 1) {
        const parent = result.cells[p];
        if (parent === undefined) continue;
        const kids = childRange(result, p);
        if (kids.length === 0) continue;
        const mode = labelMode(parent.w, parent.h);
        const reserved = mode === 'none' ? padForDepth(parent.depth) : headerHeight(mode);
        const top = Math.min(...kids.map((c) => c.y));
        expect(top, `cell ${p} laid a child inside its own ${mode} header`).toBeGreaterThanOrEqual(parent.y + reserved - 1e-9);
        if (mode === 'none') silent += 1;
        else labelled += 1;
      }
      return { labelled, silent };
    };

    // ⚠️ THE SHIPPED MAP NO LONGER HAS A SILENT PARENT IN IT, and the padding
    // branch above still has to be covered. The adaptive gate wants room for two
    // meaning-floor children before a tile draws any, and the meaning floor IS
    // the area a label needs — so a tile that draws children is, on this mock,
    // always a tile that can name itself `[verified: run 2026-08-17 — 26
    // labelled, 0 silent]`. It is a consequence rather than a theorem: a tall
    // narrow tile can clear the area and still be too narrow for a name. So the
    // silent branch is exercised where it certainly survives — under
    // `expandSmaller`, which turns the gate and both floors off.
    const shipped = count(layout);
    expect(shipped.labelled).toBeGreaterThan(10);
    const expanded = count(layoutTreemap(smallMock(), 0, { ...SHIPPED, expandSmaller: true }));
    expect(expanded.silent).toBeGreaterThan(0);
    expect(expanded.labelled).toBeGreaterThan(0);
  });

  it('gives the root cell no padding at all, so the map fills the canvas', () => {
    expect(padForDepth(0)).toBe(0);
    const firstLevel = layout.cells.filter((c) => c.parentCell === 0);
    const left = Math.min(...firstLevel.map((c) => c.x));
    const top = Math.min(...firstLevel.map((c) => c.y));
    // Half a gap, and nothing more: the chart well's own CSS supplies the margin.
    expect(left).toBeLessThanOrEqual(TILE_GAP / 2 + 1e-9);
    expect(top).toBeLessThanOrEqual(TILE_GAP / 2 + 1e-9);
  });
});

describe('the geometry table', () => {
  it('reads the gaps and paddings the design settled, and switches below depth 3', () => {
    // The design-review pass: gaps 4/3 -> 2/2, paddings 14/12/8 -> 12/10/8. The
    // two gap names and `gapForDepth` all survive their values coinciding —
    // the depth distinction is the design's and the equality is one tuning's.
    expect(TILE_GAP).toBe(2);
    expect(TILE_GAP_DEEP).toBe(2);
    expect(gapForDepth(1)).toBe(TILE_GAP);
    expect(gapForDepth(3)).toBe(TILE_GAP);
    expect(gapForDepth(4)).toBe(TILE_GAP_DEEP);
    expect(TILE_PAD_D1).toBe(12);
    expect(TILE_PAD_D2).toBe(10);
    expect(TILE_PAD_DEEP).toBe(8);
    expect(padForDepth(1)).toBe(12);
    expect(padForDepth(2)).toBe(10);
    expect(padForDepth(3)).toBe(8);
    expect(padForDepth(9)).toBe(8);
  });

  it('derives the area floor from minTilePx and the gap, not from a bare number', () => {
    // ⚠️ THE PIN'S VALUE MOVED WITH THE GAP, AND THE PIN STAYS. `areaFloorFor`
    // reads `gapForDepth`, so `max(2 * minTilePx, minTilePx + gap)` at
    // `minTilePx: 3` is `max(6, 5) = 6` at EVERY depth now that both gaps are 2
    // — a floor of 144 px^2 where depths 1 to 3 used to be 196. Lower, therefore
    // weaker, therefore still nowhere near the 8100 meaning floor: `minTilePx`
    // stays inert inside the app and ruling 7 is unaffected.
    expect(areaFloorFor(1, 3)).toBe(AREA_FLOOR_ASPECT * 6 * 6);
    expect(areaFloorFor(1, 3)).toBe(144);
    expect(areaFloorFor(4, 3)).toBe(AREA_FLOOR_ASPECT * 6 * 6);
    // ⚠️ A LARGER FLOOR NEVER KEEPS MORE TILES, WHICH IS WEAKER THAN "STRICTLY
    // FEWER" AND IS WHAT IS ACTUALLY TRUE. What is PROVED is monotonicity of the
    // THRESHOLD: `meaningFloorFor` is `max(monotone, constant)`. The tile count
    // is a tripwire on top of that, and it is flat until the honesty floor
    // overtakes the meaning floor around 13 px — 72, 72, 72, 72, 67 over
    // [1, 3, 6, 12, 24] `[verified: run 2026-08-17]`. The distinction matters
    // more since the fit loop: a re-squarifying cut is not obviously monotone in
    // anything, so the count is measured and the threshold is the claim.
    let previous = Number.POSITIVE_INFINITY;
    for (const minTilePx of [1, 3, 6, 12, 24]) {
      const kept = layoutTreemap(view, 0, { ...VIEWPORT, maxDepth: 3, minTilePx }).cells.length;
      expect(kept).toBeLessThanOrEqual(previous);
      previous = kept;
    }
  });

  it('stacks the meaning floor on the honesty floor, and no longer derives it from the labels', () => {
    // ⚠️ THIS ASSERTION WAS `MEANING_FLOOR === LABEL_MIN_WIDTH *
    // LABEL_MIN_HEIGHT_NAME` AND IT IS DELIBERATELY NOT ANY MORE. It was true
    // while labelability was one rectangle. It is now a union of three regions —
    // 88x48, 88x20, 40x88 — whose smallest member is 1760 px^2, so a floor that
    // followed the derivation would have fallen from 8100 to 1760 and undone the
    // calm pass as a side effect of a label re-tune. The floor is therefore an
    // explicit judgement, carried over UNCHANGED, and the test says so rather
    // than deleting the line that used to catch a drift.
    expect(MEANING_FLOOR).toBe(8100);
    expect(MEANING_FLOOR).not.toBe(LABEL_MIN_WIDTH * LABEL_MIN_HEIGHT_NAME);
    expect(LABEL_MIN_WIDTH_NAME * LABEL_MIN_HEIGHT_NAME).toBeLessThan(MEANING_FLOOR);

    // ⚠️ AND IT IS A DERIVATION AGAIN, A DIFFERENT ONE, WHICH THIS LINE PINS.
    // The floor now CARRIES the ≥40px gate: a silent tile is one inside
    // [40, 88) x [40, 88), such a tile came from a slot inside [42, 90) x
    // [42, 90) — `pushDeflated` takes exactly `TILE_GAP` off each edge at this
    // size, since the quarter-clamp cannot bind above 4px — and that slot's area
    // is under `(LABEL_MIN_WIDTH + TILE_GAP)^2`. Anything at or above that is
    // therefore not silent. 88^2 = 7744 is NOT enough: an 88x88 slot clears it
    // and draws at 86x86, inside the box.
    expect(MEANING_FLOOR).toBeGreaterThanOrEqual((LABEL_MIN_WIDTH + TILE_GAP) ** 2);
    expect(LABEL_MIN_WIDTH ** 2).toBeLessThan(MEANING_FLOOR);
    // The depth-1 halving is retired: at half of 8100 a 64x64 slot draws 62x62,
    // which is silent with a 62px short edge, at the level a reader looks at
    // first. The constant survives as the seam a future relaxation needs.
    expect(MEANING_FLOOR_D1).toBe(MEANING_FLOOR);

    // ⚠️ THE ROTATED-NAME THRESHOLD IS `SLIVER_MIN_PX`, AND ONLY THIS LINE SAYS
    // SO. The source spells 40 twice rather than referring, because the two
    // constants live in different blocks two hundred lines apart and a `const A =
    // B` across them is a temporal-dead-zone crash at module load — the same
    // reason `MEANING_FLOOR` is a bare 8100 with its inequality asserted here.
    //
    // The equality is what makes the rule statable: ANY TILE NARROW ENOUGH TO BE
    // SILENT IS NARROW ENOUGH THAT ONLY A SYNTHETIC CAN BE THERE. Below 40 px of
    // width the short-edge rule has folded every node tile away, so a narrow
    // tile's label mode is a question only a fold or the hatch can ask — and at
    // the old 16 a 22 px fold sliver answered `'rot-name'` and drew a rotated
    // `12 smaller items`, which the short-edge rule alone cannot prevent because
    // a fold is nobody's child and cannot be folded.
    expect(LABEL_MIN_WIDTH_ROT).toBe(SLIVER_MIN_PX);
    expect(SLIVER_MIN_PX).toBe(40);
    // A work bound, not a correctness device — termination is structural, since
    // each pass that finds an offender truncates to a strictly shorter prefix.
    expect(SLIVER_MAX_PASSES).toBeGreaterThanOrEqual(1);

    // ⚠️ TWO FLOORS, TWO QUESTIONS. `areaFloorFor` is "can a person point at
    // this", `meaningFloorFor` is "can it say what it is", and the second is the
    // one the map cuts on. The maximum is what keeps a caller that asks for a
    // large `minTilePx` getting exactly what it asked for.
    // At the shipped floor the meaning floor dominates at every depth: 8100
    // against 144.
    expect(meaningFloorFor(1, 3)).toBe(MEANING_FLOOR_D1);
    expect(meaningFloorFor(2, 3)).toBe(MEANING_FLOOR);
    expect(meaningFloorFor(6, 3)).toBe(MEANING_FLOOR);
    // And a large enough `minTilePx` takes it back over: the honesty floor wins
    // from about 13 px up, which is where a caller's own floor is the stricter
    // claim and must not be quietly weakened.
    expect(meaningFloorFor(2, 24)).toBe(areaFloorFor(2, 24));
    expect(meaningFloorFor(2, 24)).toBeGreaterThan(MEANING_FLOOR);
    // Monotone in `minTilePx`, which is what makes the "a larger floor keeps
    // strictly fewer tiles" property above survive the stacking.
    let previous = 0;
    for (const minTilePx of [0, 1, 3, 6, 12, 24, 48]) {
      const value = meaningFloorFor(2, minTilePx);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it('holds every kept tile above the meaning floor, which is what took the confetti out', () => {
    // ⚠️ THE TEST THAT REPLACED THE SLIVER TAIL, because there is no longer a
    // tail to measure. The old assertion was "under 2% of kept tiles come out
    // below `minTilePx` on their short edge"; at the meaning floor that
    // population is EMPTY, and the honest thing to assert instead is the floor
    // that made it empty.
    //
    // Numbers all MEASURED at the shipped settings on the default mock
    // `[verified: run 2026-08-17, re-measured at the short-edge rule]`: 72
    // cells, of which 55 are kept node tiles; the smallest short edge is 56.73
    // px against a `minTilePx` of 3, the median is 118.49 px, and nothing at all
    // falls under the honesty floor. The map has now shrunk three times on
    // purpose — 682 cells before the calm pass, 130 after it, 73 after the
    // design review raised the floor to stop the 40-to-87px stubs, 72 once
    // `SLIVER_MIN_PX` folded the last splinter.
    //
    // ⚠️ THE SMALLEST SHORT EDGE WENT 26.84 -> 56.73 AND THAT IS THE HEADLINE.
    // One cell left the map and the thinnest tile on it more than doubled: the
    // rule's cost is a rounding error and its effect is the entire point. 26.84
    // px was a tile that `labelMode` answered `'rot-name'` for and the renderer
    // drew an 11 px glyph run down.
    const kept = layout.cells.filter((c) => c.depth > 0 && c.kind === 'node');
    expect(layout.cells.length).toBeGreaterThan(50);
    expect(layout.cells.length).toBeLessThan(110);
    expect(kept.length).toBeGreaterThan(40);
    expect(kept.length).toBeLessThan(90);

    const shorts = kept.map((c) => Math.min(c.w, c.h)).sort((a, b) => a - b);
    expect(shorts.filter((s) => s < SHIPPED.minTilePx)).toHaveLength(0);
    expect(shorts[shorts.length >> 1]).toBeGreaterThan(40);

    // ⚠️ THE FLOOR IS TESTED BEFORE THE GAP AND MEASURED AFTER IT, so a tile
    // that only just cleared it comes out under it. `pushDeflated` takes up to
    // `gap / 2` off each side, and at a gap of 2 rather than 4 that costs a
    // floor-sized tile far less than it used to: the worst measured ratio is
    // 0.9834 at the 8100 floor, 0.9264 at 2816, against 0.772 before the
    // design-review pass `[verified: run 2026-08-17]`. The bound is what a change that started
    // laying genuinely sub-floor tiles would break, and it is nowhere near the
    // 0.25 a quarter-clamped deflation could in principle reach. It is stated
    // against the OLD, weaker number on purpose — this assertion is a floor
    // under the slivers, not a ratchet on the gap.
    let worst = Number.POSITIVE_INFINITY;
    for (const cell of kept) {
      const ratio = (cell.w * cell.h) / meaningFloorFor(cell.depth, SHIPPED.minTilePx);
      if (ratio < worst) worst = ratio;
    }
    expect(worst).toBeGreaterThan(0.7);

    // Every top-level branch still drawn, carrying essentially the whole volume:
    // the first level is the map's opening sentence and the relaxed depth-1
    // floor is what keeps it complete.
    // ⚠️ NINE TOP-LEVEL BRANCHES, NOT TEN, AND THE TENTH IS THE PRICE OF THE
    // GATE. `MEANING_FLOOR_D1`'s halving used to keep it; retiring the halving
    // was not optional, because at half of 8100 a depth-1 tile can be 62x62 —
    // silent, with a 62px short edge, at the level a reader looks at first. The
    // nine still carry 96.5% of the volume, so the map's opening sentence is
    // intact; the tenth is in the fold with its bytes and its name.
    const firstLevel = layout.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    expect(firstLevel).toHaveLength(9);
    let share = 0n;
    for (const cell of firstLevel) share += cell.size;
    expect(Number(share) / Number(layout.cells[0]?.size ?? 1n)).toBeGreaterThan(0.95);

    expect(assertConservation(layout, 'meaning floor')).toBeGreaterThan(10);
  });

  it('folds a tile that is big enough by area and wrong by shape, and grows the fold to cover its rect', () => {
    // ⚠️ THE SHAPE THE MEANING FLOOR CANNOT SEE, BUILT ON PURPOSE. `splinter.bin`
    // holds 0.7% of a 1600x1000 canvas, so squarify is handed an ideal area of
    // 11,200 px^2 — 1.38x `MEANING_FLOOR`, kept without argument by every floor
    // this file has. Then squarify spends that area on a 31 x 338 column, because
    // it is the item that closes the last row. Area cannot forbid this and no
    // tightening of an area floor can: the honest area bound that WOULD forbid it
    // is `slotEdge * max(iw, ih)` = 67,200 px^2 here, which folds a square
    // 200 x 200 tile as well. Only measuring the laid tile answers it.
    const v = fixtureView(
      dir('', [
        file('big-a.bin', 500_000n),
        file('big-b.bin', 330_000n),
        file('big-c.bin', 162_900n),
        file('splinter.bin', 7_000n),
        // Genuinely below the meaning floor, so it folds the ordinary way and the
        // fold has two members rather than one. That is what makes the
        // `foldLargest*` assertion below mean something: the mark has to name the
        // SPLINTER, which the short-edge rule folded, over the dust the floor did.
        file('dust.bin', 100n),
      ]),
    );
    const opts = { ...VIEWPORT, maxDepth: 1, minTilePx: 3 } as const;
    const laid = layoutTreemap(v, 0, opts);
    const splinterId = v.children(0).find((c) => v.nameOf(c) === 'splinter.bin')?.index ?? -1;
    expect(splinterId).toBeGreaterThan(0);

    const idealArea = (opts.width * opts.height * 7_000) / 1_000_000;
    expect(idealArea).toBe(11_200);
    expect(idealArea).toBeGreaterThan(MEANING_FLOOR);

    // (i) It folded, and every tile that survived clears the short edge.
    const level = laid.cells.filter((c) => c.parentCell === 0);
    expect(level.filter((c) => c.kind === 'node').map((c) => v.name(c.nodeId))).toEqual(['big-a.bin', 'big-b.bin', 'big-c.bin']);
    for (const cell of level) {
      if (cell.kind !== 'node') continue;
      expect(Math.min(cell.w, cell.h), `${v.name(cell.nodeId)} is a sliver`).toBeGreaterThanOrEqual(SLIVER_MIN_PX);
    }

    // (ii) The bytes still sum exactly, which is the property the whole design
    // was chosen for. The fold grew by precisely the splinter's size.
    const fold = level.find((c) => c.kind === 'smaller');
    expect(fold?.size).toBe(7_100n);
    let sum = 0n;
    for (const cell of level) sum += cell.size;
    expect(sum).toBe(1_000_000n);
    expect(sum).toBe(laid.cells[0]?.size);
    expect(assertConservation(laid, 'sliver fold')).toBeGreaterThan(0);

    // (iii) And the fold names what it swallowed. The boundary moved UP a
    // size-descending array, so the mark is the splinter rather than the dust —
    // exact, not an estimate, which is the property prefix truncation preserves
    // and dropping an interior tile would have destroyed.
    expect(fold?.foldedCount).toBe(2);
    expect(fold?.foldLargestNodeId).toBe(splinterId);
    expect(fold?.foldLargestBytes).toBe(7_000n);

    // (iv) `expandSmaller` draws it anyway, because the rule is about legibility
    // and "lay every child out" has to include the ones that come out 31 px wide.
    //
    // ⚠️ AND THIS IS THE COUNTERFACTUAL, NOT MERELY THE FLAG'S BEHAVIOUR. With no
    // floor and no residual these are the SAME five areas the normal path handed
    // squarify on its first pass, so the tile below is exactly the one the fit
    // loop measured and rejected: 31.41 px wide, under the 40 it must clear, and
    // `labelMode` answers `'none'` for it now that `LABEL_MIN_WIDTH_ROT` is 40 —
    // at the old 16 the renderer would have drawn a rotated name down a 31 px
    // strip. `[verified: run 2026-08-17]`
    const expanded = layoutTreemap(v, 0, { ...opts, expandSmaller: true });
    const drawn = expanded.cells.find((c) => c.kind === 'node' && c.nodeId === splinterId);
    expect(drawn).toBeDefined();
    expect(Math.min(drawn?.w ?? 0, drawn?.h ?? 0)).toBeLessThan(SLIVER_MIN_PX);
    expect(labelMode(drawn?.w ?? 0, drawn?.h ?? 0)).toBe('none');

    // ⚠️ NO HOLE, WHICH IS WHAT POST-LAYOUT ABSORPTION COULD NOT GIVE. The fold's
    // rect covers the column the splinter would have had — same x, same width —
    // because the fold was re-laid with the splinter's bytes inside it rather
    // than having a neighbour's rect stretched over the gap. "Every pixel of the
    // canvas is a file or a folder" and "area IS the bytes" are both still true,
    // which they could not both have been any other way.
    expect(fold?.x ?? 0).toBeCloseTo(drawn?.x ?? -1, 9);
    expect(fold?.w ?? 0).toBeCloseTo(drawn?.w ?? -1, 9);
    expect(fold?.h ?? 0).toBeGreaterThanOrEqual(drawn?.h ?? Number.POSITIVE_INFINITY);
  });

  it('stops a tile that cannot seat two meaningful children, and only ever earlier than maxDepth', () => {
    // ⚠️ `maxDepth` IS A CAP. A tile with room for one child would draw a copy
    // of itself and spend a level saying so, so the descent stops — but it stops
    // EARLIER, never deeper, which is what keeps `regroupByDepth`'s slice count
    // a function of `maxDepth` alone.
    for (const cell of layout.cells) expect(cell.depth).toBeLessThanOrEqual(SHIPPED.maxDepth);
    expect(MIN_CHILD_SLOTS).toBe(2);

    let gated = 0;
    for (let p = 1; p < layout.cells.length; p += 1) {
      const parent = layout.cells[p];
      if (parent === undefined || parent.kind !== 'node') continue;
      if (parent.depth >= SHIPPED.maxDepth) continue;
      if (childRange(layout, p).length > 0) continue;
      // A tile that drew nothing while the depth budget was still open either
      // has nothing to draw, or was stopped. Where it was stopped, the interior
      // really is under the gate.
      const pad = padForDepth(parent.depth);
      const mode = labelMode(parent.w, parent.h);
      const iw = parent.w - pad * 2;
      const ih = parent.h - (mode === 'none' ? pad : headerHeight(mode)) - pad;
      if (iw > 0 && ih > 0 && iw * ih < MIN_CHILD_SLOTS * meaningFloorFor(parent.depth + 1, SHIPPED.minTilePx)) gated += 1;
    }
    expect(gated).toBeGreaterThan(0);
  });
});

describe('the cell budget', () => {
  it('stays under MAX_CELLS at every setting the product can be pushed to', () => {
    const settings = [
      SHIPPED,
      MAXIMAL,
      { ...MAXIMAL, minTilePx: 1 },
      { width: 7680, height: 4320, maxDepth: 6, minTilePx: 3 },
      { ...MAXIMAL, expandSmaller: true },
    ] as const;
    for (const opts of settings) {
      const result = layoutTreemap(view, 0, opts);
      expect(result.cells.length, `${JSON.stringify(opts)} blew the budget`).toBeLessThanOrEqual(MAX_CELLS);
      expect(assertConservation(result, JSON.stringify(opts))).toBeGreaterThan(0);
    }
  });

  it('folds a tree of equal files at the floor, and keeps the budget as the belt behind it', () => {
    // ⚠️ THE TREE THAT USED TO NEED THE BUDGET, AND NO LONGER DOES. 40,000 files
    // of exactly the same size clear the honesty floor easily — 829 px^2 each on
    // an 8K canvas — which is why this case existed: nothing could be folded for
    // being small, and only `MAX_CELLS` stood between it and a renderer asked to
    // paint forty thousand tiles. The meaning floor folds all of them, because
    // 829 px^2 is a tile that cannot say its own name.
    //
    // The budget assertion stays as the BELT. It is not what saves this tree any
    // more, and it is still what saves a tree nobody has thought of: the floors
    // bound one level at `innerArea / floor`, and six levels of a big viewport
    // are theoretically far above MAX_CELLS.
    const many: Spec[] = [];
    for (let i = 0; i < 40_000; i += 1) many.push(file(`equal-${i.toString(36)}.dat`, 4096n));
    const flat = fixtureView(dir('', many));
    const result = layoutTreemap(flat, 0, { width: 7680, height: 4320, maxDepth: 3, minTilePx: 1 });
    expect(result.cells.length).toBeLessThanOrEqual(MAX_CELLS);
    assertConservation(result, 'budget');
    // ⚠️ THE ROOT CELL AND ONE FOLD, AND THE WHOLE-INTERIOR GATE IS EXEMPT HERE.
    // Every child folds, so at any depth below this one the fold would have been
    // the parent's entire inside and the fifth gate would close the tile instead
    // — nothing lost, because the parent's own tile stays on screen carrying its
    // fill, its name and its size. At depth 0 there is no parent tile: the root
    // cell is never painted, so suppressing would leave a blank canvas, which is
    // indistinguishable from a failed scan and contradicts "every pixel of the
    // canvas is a file or folder". One grey tile saying how many is a small true
    // statement; nothing at all is not a statement.
    expect(result.cells).toHaveLength(2);
    const fold = result.cells[1];
    expect(fold?.kind).toBe('smaller');
    expect(fold?.foldedCount).toBe(40_000);
    expect(fold?.size).toBe(40_000n * 4096n);
    expect(fold?.size).toBe(result.cells[0]?.size);
    expect(fold?.foldLargestBytes).toBe(4096n);
    // The root drew a child, so it is not a closed tile.
    expect(result.cells[0]?.closedCount).toBeUndefined();

    // And the budget still bites where the floor is switched off, which is the
    // only remaining way to ask for forty thousand tiles.
    const expanded = layoutTreemap(flat, 0, { width: 7680, height: 4320, maxDepth: 3, minTilePx: 1, expandSmaller: true });
    expect(expanded.cells.length).toBeLessThanOrEqual(MAX_CELLS);
    expect(expanded.cells.length).toBeGreaterThan(MAX_CELLS / 2);
    assertConservation(expanded, 'budget under expandSmaller');
    expect(expanded.cells.find((c) => c.kind === 'smaller')?.foldedCount).toBeGreaterThan(0);
  });
});

describe('expandSmaller, which turns every calm rule off at once', () => {
  it('reproduces a plain squarified treemap, on a map pinned as a whole', () => {
    // ⚠️ THE ONE TEST THAT CANNOT BE REDERIVED FROM THE CODE. Everything else
    // here asserts a property the current implementation also computes; this
    // digest is a claim about HISTORY — that `expandSmaller` still means what it
    // meant, with the meaning floor, the adaptive gate, the read-through, the
    // explosion and the whole-interior gate all switched off at once. The CLI's
    // dump and the fold's expand-in-place gesture are both this path, and a calm
    // rule leaking into either of them moves the digest.
    //
    // ⚠️ THE PIN MOVED AT THE DESIGN-REVIEW PASS, DELIBERATELY, AND THE REASON IS
    // NOT A LEAK. `expandSmaller` turns off the LEGIBILITY rules; it has never
    // turned off the geometry table, and the pass halved both gaps and trimmed
    // two paddings. Smaller insets leave more parents with a positive interior,
    // so an expanded layout of the same tree grows from 587 cells to 604, and
    // then to 618 when the label thresholds moved again and changed how much
    // interior each parent reserves `[verified: run 2026-08-17]`. Every
    // coordinate in it moved with the gap. The previous pins were
    // `758b822a:59155` at 587 cells (before the calm pass) and `8764b4b2:60795`
    // at 604; they are recorded here rather than deleted, so the next person can
    // see that the pin has moved exactly three times and why each time.
    const expanded = layoutTreemap(smallMock(), 0, { ...SHIPPED, expandSmaller: true });
    expect(expanded.cells).toHaveLength(618);
    expect(Array.from(expanded.depthOffsets)).toEqual([0, 1, 12, 173, 618]);

    // Field by field, and deliberately NOT including the optional marks —
    // `hoistedNodeId`, `explodedNodeId`, the fold's largest, the closed counts.
    // The first two are `-1` on every cell of an expanded layout, which the last
    // assertion states outright; the others are descriptions of a layout rather
    // than part of one.
    let text = '';
    for (const c of expanded.cells) {
      text += `${c.nodeId}|${c.parentCell}|${c.depth}|${c.x}|${c.y}|${c.w}|${c.h}|${c.size}|${c.kind}|${c.foldedCount}|${c.foldedBytes}|${c.branch}\n`;
    }
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    expect(`${(hash >>> 0).toString(16)}:${text.length}`).toBe('592d6fc9:62192');

    for (const cell of expanded.cells) {
      expect(cell.hoistedNodeId ?? -1).toBe(-1);
      expect(cell.explodedNodeId ?? -1).toBe(-1);
    }
  });

  it('lays every chain link out, because "every child" includes the ones a calm map reads through', () => {
    // A three-link chain the calm layout skips entirely. Expanded, each link is
    // a tile of its own at its own depth — which is what the CLI's dump promises
    // and what makes the fold's expand-in-place gesture reach them.
    // ⚠️ `other.bin` IS SIZED AGAINST BOTH SHARES. At 200,000 bytes `wrapper`
    // held 81.8% — under the 90% read-through share, which was all this fixture
    // used to need, and over the design-review pass's 70% explosion share, which
    // made the ROOT stop drawing `wrapper` at all. At 500,000 it holds 64% and is
    // a depth-1 tile that reads through on its own account, which is the case
    // under test.
    const chain = dir('wrapper', [dir('inner', [dir('deepest', [file('payload.bin', 900_000n)])])]);
    const v = fixtureView(dir('', [chain, file('other.bin', 500_000n)]));
    const wrapper = v.children(0, 1)[0]?.index ?? 1;

    const calm = layoutTreemap(v, 0, SHIPPED);
    expect(hoistChain(v, 0)).toEqual([]);
    expect(hoistChain(v, wrapper)).toHaveLength(2);
    expect(calm.cells.filter((c) => c.nodeId === wrapper && c.depth === 1)).toHaveLength(1);
    // The links themselves are never drawn by the calm map.
    for (const link of hoistChain(v, wrapper)) expect(calm.cells.filter((c) => c.nodeId === link)).toEqual([]);

    const expanded = layoutTreemap(v, 0, { ...SHIPPED, expandSmaller: true });
    for (const link of hoistChain(v, wrapper)) expect(expanded.cells.filter((c) => c.kind === 'node' && c.nodeId === link)).toHaveLength(1);
    expect(assertConservation(expanded, 'chain under expandSmaller')).toBeGreaterThan(0);
  });
});

describe('adversarial trees', () => {
  it('conserves under a directory of nothing but zero-byte files', () => {
    const zeros: Spec[] = [file('big.mov', 1_048_576n)];
    for (let i = 0; i < 500; i += 1) zeros.push(file(`empty-${i}.log`, 0n));
    const v = fixtureView(dir('', zeros));
    const result = layoutTreemap(v, 0, SHIPPED);
    assertConservation(result, 'zero-byte children');
    // The zero-byte tail is folded into nothing at all: the tail sums to zero,
    // so there is no residual and therefore no fold.
    expect(result.cells.filter((c) => c.kind === 'smaller')).toEqual([]);
    expect(result.cells.filter((c) => c.kind === 'node' && c.depth === 1)).toHaveLength(1);
  });

  it('conserves when one child holds everything and the rest are dust', () => {
    const kids: Spec[] = [file('master.mov', 10n ** 13n)];
    for (let i = 0; i < 2_000; i += 1) kids.push(file(`dust-${i.toString(36)}.dat`, 4096n));
    const v = fixtureView(dir('', kids));
    const result = layoutTreemap(v, 0, SHIPPED);
    assertConservation(result, 'one giant child');
    const first = result.cells.filter((c) => c.parentCell === 0);
    expect(first[0]?.kind).toBe('node');
    expect(first[0]?.size).toBe(10n ** 13n);
    const fold = first.find((c) => c.kind === 'smaller');
    expect(fold?.foldedCount).toBe(2_000);
    expect(fold?.size).toBe(2_000n * 4096n);
  });

  it('conserves across a flat directory of more than 65,000 entries without reading it all', () => {
    const kids: Spec[] = [];
    for (let i = 0; i < 65_600; i += 1) kids.push(file(`entry-${i.toString(36)}.dat`, BigInt(4096 * (1 + (i % 7)))));
    const v = fixtureView(dir('', kids));
    expect(v.node(0).childCount).toBe(65_600);
    const result = layoutTreemap(v, 0, SHIPPED);
    assertConservation(result, '65k flat');
    // The fold is one subtraction whatever it swallowed, and the map stays
    // small: the read limit is what stops this being a 2 MB read to draw a
    // few hundred tiles. Every entry is under the meaning floor at this
    // viewport, so the whole map is that one fold — and depth 0 is exempt from
    // the whole-interior gate, because the root cell is never painted and
    // suppressing here would leave a blank canvas rather than a closed tile.
    expect(result.cells.length).toBeLessThan(2_000);
    expect(result.cells).toHaveLength(2);
    expect(result.cells[1]?.kind).toBe('smaller');
    expect(result.cells[1]?.foldedCount).toBe(65_600);
    expect(result.cells[1]?.foldLargestBytes).toBe(4096n * 7n);

    // ⚠️ AND THE SAME TREE WITH ONE THING IN IT WORTH DRAWING KEEPS ITS FOLD
    // BESIDE THAT THING, which is the ordinary shape rather than the exempt one.
    // Both halves of the read limit are covered: neither layout reads the tail.
    const anchored = fixtureView(dir('', [file('anchor.bin', 900_000_000n), ...kids]));
    const withAnchor = layoutTreemap(anchored, 0, SHIPPED);
    assertConservation(withAnchor, '65k flat with an anchor');
    expect(withAnchor.cells.length).toBeLessThan(2_000);
    const fold = withAnchor.cells.find((c) => c.kind === 'smaller');
    expect(fold?.foldedCount).toBe(65_600);
    expect(fold?.foldLargestBytes).toBe(4096n * 7n);
  });

  it('conserves with denied subtrees, whose bytes land visibly in the fold', () => {
    // A refused directory reports zero bytes — that is what a scan without Full
    // Disk Access looks like — and its parent's own total still counts them, so
    // the difference is a residual the fold must carry.
    const v = fixtureView({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [
        dir('Users', [file('one.mov', 8_000_000n), dir('Private', [], FLAG_DIRECTORY | FLAG_ACCESS_DENIED)]),
        dir('Library', [file('two.mov', 3_000_000n)]),
      ],
    });
    const result = layoutTreemap(v, 0, SHIPPED);
    assertConservation(result, 'denied subtrees');
    const denied = result.cells.filter((c) => c.kind === 'node' && c.size === 0n);
    expect(denied).toEqual([]);
  });

  it('survives a viewport with no room in it, and a root of no size', () => {
    for (const size of [
      { width: 0, height: 0 },
      { width: 8, height: 1000 },
      { width: 1600, height: 3 },
      { width: -50, height: -50 },
    ]) {
      const result = layoutTreemap(view, 0, { ...size, maxDepth: 3, minTilePx: 3 });
      expect(result.cells.length).toBeGreaterThanOrEqual(1);
      expect(result.depthOffsets).toHaveLength(5);
      assertConservation(result, JSON.stringify(size));
    }
    const empty = fixtureView(dir('', [file('nothing.dat', 0n)]));
    const laid = layoutTreemap(empty, 0, SHIPPED);
    expect(laid.cells).toHaveLength(1);
    expect(laid.cells[0]?.size).toBe(0n);
  });

  it('never emits a NaN or an infinite coordinate, whatever it is handed', () => {
    for (const opts of [
      SHIPPED,
      MAXIMAL,
      { ...VIEWPORT, maxDepth: 6, minTilePx: 0 },
      { ...VIEWPORT, maxDepth: 6, minTilePx: Number.NaN },
      { ...VIEWPORT, maxDepth: 2.9, minTilePx: 3 },
    ] as const) {
      for (const cell of layoutTreemap(view, 0, opts).cells) {
        expect(Number.isFinite(cell.x) && Number.isFinite(cell.y) && Number.isFinite(cell.w) && Number.isFinite(cell.h)).toBe(true);
      }
    }
  });
});
