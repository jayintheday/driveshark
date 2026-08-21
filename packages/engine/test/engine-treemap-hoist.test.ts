/**
 * The read-through, and the two floors that came with it.
 *
 * A treemap of a real volume is confetti, and the reason is not the honesty
 * floor being too generous — it is that most of a filesystem's depth is spent on
 * directories with one child. `Library/Application Support/Vendor/Data` costs
 * four levels of the depth budget and four rings of padding to say one thing.
 * The read-through follows that chain and lays the first level that actually
 * BRANCHES, at the depth the reader is already looking at.
 *
 * ⚠️ EVERY TEST HERE IS ALSO A CONSERVATION TEST, and that is the point. The
 * chain changes which nodes get tiles; it must not change what a level adds up
 * to. The fold is still one subtraction against the ORIGINAL parent, so it now
 * carries the skipped siblings and each link's own residual as well as the
 * children below the floor — and if it ever carried one byte less, a level of
 * the map would quietly stop adding up.
 *
 * Everything is hand-built. `docs/briefs/treemap-context.md`'s Phase-0 spike
 * measured that the shared mock's top level is hard-wired to ten children at
 * shares of 0.32 to 0.47 on every seed, so the root-hoist path and the depth-1
 * floor cannot be reached from it at all `[verified: run 2026-08-17]`.
 */

import { describe, expect, it } from 'vitest';

import { FLAG_DIRECTORY, SnapshotView } from '../src/index.js';
import {
  BRANCH_COUNT,
  HOIST_MAX_LINKS,
  HOIST_SHARE_PCT,
  MEANING_FLOOR_D1,
  hoistChain,
  layoutTreemap,
  type Cell,
  type TreemapLayout,
} from '../src/layout/treemap.js';
import { dir, file, fixtureView, type FixtureOptions, type Spec } from './support/fixture.js';
import { sharedMock } from './support/mock.js';

const VIEWPORT = { width: 1600, height: 1000 } as const;
const SHIPPED = { ...VIEWPORT, maxDepth: 3, minTilePx: 3 } as const;
const MAXIMAL = { width: 3840, height: 2160, maxDepth: 6, minTilePx: 3 } as const;

// The hand-built snapshots come from `support/fixture.ts`. It lives there
// because two files need it, and a second copy of a hand-written binary format
// is a second place for a format invariant to be spelled slightly differently
// — which would mean a test passing against a snapshot no writer would produce.

// --- Shared assertions -------------------------------------------------------

/** Conservation in exact bigint at every parent that has children in the layout. Returns how many it checked. */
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

function childCells(result: TreemapLayout, parent: number): readonly Cell[] {
  const out: Cell[] = [];
  for (const cell of result.cells) if (cell.parentCell === parent) out.push(cell);
  return out;
}

function idOf(v: SnapshotView, path: readonly string[]): number {
  let at = 0;
  for (const name of path) {
    const found = v.children(at).find((c) => v.nameOf(c) === name);
    expect(found, `no child named ${name} under node ${at}`).toBeDefined();
    if (found === undefined) return at;
    at = found.index;
  }
  return at;
}

// --- Fixtures ----------------------------------------------------------------

/**
 * A chain three levels long, hanging off a depth-1 tile.
 *
 * ⚠️ `Other.bin` IS SIZED AGAINST THE EXPLOSION THRESHOLD, NOT JUST THE HOIST
 * ONE. It used to hold 22%, which kept `Library` under the 90% read-through
 * share; the design-review pass added a rule at 70%, and at 78% `Library` became
 * a root the map exploded through instead of a tile inside it. It now holds 36%,
 * which puts `Library` at 64% — under both thresholds, so the case under test is
 * once again a tile inside the map reading through, and nothing about the ROOT.
 * Two strays sit beside the chain links so the skipped-sibling accounting has
 * something to count.
 */
function chainUnderATile(): SnapshotView {
  return fixtureView(
    dir('', [
      dir('Library', [
        dir('Application Support', [
          dir('Vendor', [
            file('a.bin', 60_000_000n),
            file('b.bin', 50_000_000n),
            file('c.bin', 40_000_000n),
            file('d.bin', 30_000_000n),
            file('e.bin', 20_000_000n),
            file('f.bin', 10_000_000n),
          ]),
          file('stray-0.log', 1_000_000n),
          file('stray-1.log', 1_000_000n),
        ]),
        file('cache.tmp', 2_000_000n),
      ]),
      file('Other.bin', 120_000_000n),
    ]),
  );
}

/**
 * A volume whose whole map lives under one folder — the shape a data volume
 * really has, and the one that used to open on a single flat slab.
 */
function chainAtTheRoot(opts: FixtureOptions = {}): SnapshotView {
  return fixtureView(
    dir('', [
      dir('Users', [
        dir('alpha', [file('x.bin', 60_000_000n), file('y.bin', 40_000_000n)]),
        file('beta.bin', 80_000_000n),
        file('gamma.bin', 60_000_000n),
        file('delta.bin', 40_000_000n),
        file('epsilon.bin', 20_000_000n),
      ]),
      dir('Applications', [file('one.app', 1_500_000n), file('two.app', 500_000n)]),
    ]),
    opts,
  );
}

describe('the read-through, inside the map', () => {
  const v = chainUnderATile();
  const library = idOf(v, ['Library']);
  const support = idOf(v, ['Library', 'Application Support']);
  const vendor = idOf(v, ['Library', 'Application Support', 'Vendor']);

  it('follows the chain to the first node that branches, and stops at a file', () => {
    expect(hoistChain(v, 0)).toEqual([]);
    expect(hoistChain(v, library)).toEqual([support, vendor]);
    // Vendor's largest child holds only 28% of it, and it is a file besides.
    expect(hoistChain(v, vendor)).toEqual([]);
  });

  it('spends no depth on the links, so the branching level arrives one step down', () => {
    const laid = layoutTreemap(v, 0, { ...VIEWPORT, maxDepth: 2, minTilePx: 3 });
    const libraryCell = laid.cells.findIndex((c) => c.nodeId === library && c.depth === 1);
    expect(libraryCell).toBeGreaterThan(0);

    // ⚠️ THE WHOLE POINT, IN ONE ASSERTION. `Vendor`'s children are four levels
    // below the root in the TREE and one level below `Library` on the MAP. At
    // `maxDepth: 2` a layout that drew the links would have got as far as
    // `Application Support` and stopped.
    const inside = childCells(laid, libraryCell).filter((c) => c.kind === 'node');
    expect(inside).toHaveLength(6);
    for (const cell of inside) {
      expect(cell.depth).toBe(2);
      expect(v.node(cell.nodeId).parent).toBe(vendor);
    }
    expect(laid.cells.filter((c) => c.nodeId === support || c.nodeId === vendor)).toEqual([]);
    expect(assertConservation(laid, 'chain under a tile')).toBeGreaterThan(0);
  });

  it('records the chain end on the tile whose interior it filled, and nowhere else', () => {
    const laid = layoutTreemap(v, 0, SHIPPED);
    for (const cell of laid.cells) {
      const expected = cell.nodeId === library && cell.kind === 'node' ? vendor : -1;
      expect(cell.hoistedNodeId ?? -1, `cell for node ${cell.nodeId} (${cell.kind})`).toBe(expected);
    }
  });

  it('counts every skipped sibling in the fold, and every skipped byte with them', () => {
    const laid = layoutTreemap(v, 0, SHIPPED);
    const libraryCell = laid.cells.findIndex((c) => c.nodeId === library && c.depth === 1);
    const kids = childCells(laid, libraryCell);
    const kept = kids.filter((c) => c.kind === 'node');
    const fold = kids.find((c) => c.kind === 'smaller');
    expect(kept).toHaveLength(6);
    expect(fold).toBeDefined();

    // ⚠️ THREE SIBLINGS THE MAP NEVER DREW: `cache.tmp` beside `Application
    // Support`, and the two strays beside `Vendor`. A count of "children of the
    // chain end that missed the floor" would be ZERO here, and the fold would
    // claim to have folded nothing while carrying four megabytes.
    expect(fold?.foldedCount).toBe(3);
    expect(fold?.foldedBytes).toBe(4_000_000n);
    expect(fold?.size).toBe(4_000_000n);
    // And the tile still adds up to `Library`, not to `Vendor`.
    expect(laid.cells[libraryCell]?.size).toBe(v.node(library).size);
    expect(assertConservation(laid, 'skipped siblings')).toBeGreaterThan(0);
  });

  it('names the largest thing the fold swallowed, which is a SKIPPED SIBLING and not a child', () => {
    // ⚠️ THE COUNTEREXAMPLE THE MARK EXISTS FOR. Every one of `Vendor`'s six
    // children is kept, so "the largest child of the node this tile was laid
    // from that missed the floor" names NOTHING at all — while the fold really
    // is carrying four megabytes, the largest single item of which is
    // `cache.tmp` beside `Application Support`, a sibling the chain stepped past
    // two levels up. On the measured startup volume the same mistake was wrong
    // by 37x rather than by everything `[verified: run 2026-08-17 — Phase-0
    // spike]`.
    const laid = layoutTreemap(v, 0, SHIPPED);
    const libraryCell = laid.cells.findIndex((c) => c.nodeId === library && c.depth === 1);
    const fold = childCells(laid, libraryCell).find((c) => c.kind === 'smaller');
    expect(fold).toBeDefined();
    expect(fold?.foldLargestBytes).toBe(2_000_000n);
    expect(v.name(fold?.foldLargestNodeId ?? -1)).toBe('cache.tmp');
    // The kept set really is complete, which is what makes the boundary child
    // absent and the sibling the only candidate.
    expect(childCells(laid, libraryCell).filter((c) => c.kind === 'node')).toHaveLength(6);
    expect(v.node(vendor).childCount).toBe(6);
  });

  it('is off entirely under expandSmaller, which has to reach the links themselves', () => {
    const expanded = layoutTreemap(v, 0, { ...VIEWPORT, maxDepth: 4, minTilePx: 3, expandSmaller: true });
    expect(expanded.cells.filter((c) => c.nodeId === support && c.kind === 'node')).toHaveLength(1);
    expect(expanded.cells.filter((c) => c.nodeId === vendor && c.kind === 'node')).toHaveLength(1);
    for (const cell of expanded.cells) expect(cell.hoistedNodeId ?? -1).toBe(-1);
    expect(assertConservation(expanded, 'expandSmaller')).toBeGreaterThan(0);
  });
});

describe('the read-through, at the root', () => {
  const v = chainAtTheRoot();
  const users = idOf(v, ['Users']);
  const applications = idOf(v, ['Applications']);
  const alpha = idOf(v, ['Users', 'alpha']);

  it('opens the map inside the folder that holds the volume, and says so on cells[0]', () => {
    const laid = layoutTreemap(v, 0, SHIPPED);
    expect(hoistChain(v, 0)).toEqual([users]);
    expect(laid.cells[0]?.hoistedNodeId).toBe(users);
    // The root cell is still the whole viewport and still the root's own size.
    expect(laid.cells[0]?.nodeId).toBe(0);
    expect(laid.cells[0]?.size).toBe(v.node(0).size);

    const first = laid.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    expect(first).toHaveLength(5);
    for (const cell of first) expect(v.node(cell.nodeId).parent).toBe(users);
    // `Users` itself is never drawn: it is the tile the reader is inside.
    expect(laid.cells.filter((c) => c.nodeId === users)).toEqual([]);
  });

  it('leaves the skipped sibling in the fold with its bytes, so the volume still adds up', () => {
    const laid = layoutTreemap(v, 0, SHIPPED);
    const fold = laid.cells.find((c) => c.kind === 'smaller');
    expect(fold?.parentCell).toBe(0);
    // `Applications`, and nothing else: one folder, two megabytes.
    expect(fold?.foldedCount).toBe(1);
    expect(fold?.size).toBe(v.node(applications).size);
    expect(assertConservation(laid, 'root read-through')).toBeGreaterThan(0);
  });

  it('does not read through under expandSmaller, and lays the volume folder itself', () => {
    const expanded = layoutTreemap(v, 0, { ...SHIPPED, expandSmaller: true });
    expect(expanded.cells[0]?.hoistedNodeId ?? -1).toBe(-1);
    const first = expanded.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    expect(first.map((c) => c.nodeId)).toEqual([users, applications]);
    expect(assertConservation(expanded, 'root expandSmaller')).toBeGreaterThan(0);
  });

  it('blocks the read-through where hidden space makes the share dishonest', () => {
    // ⚠️ THE BASIS IS WHAT THE CONTAINER SAYS IS USED, NOT WHAT THE WALK
    // ATTRIBUTED. A folder holding 99% of what was attributed but 40% of the
    // real total must not become the whole map — the unattributed remainder is
    // the product's central claim and it would have nowhere left to be drawn.
    const withHidden = chainAtTheRoot({ hiddenBytes: 400_000_000 });
    expect(withHidden.manifest.totals.hiddenBytes).toBe(400_000_000);
    expect(hoistChain(withHidden, 0)).toEqual([]);

    const laid = layoutTreemap(withHidden, 0, SHIPPED);
    expect(laid.cells[0]?.hoistedNodeId ?? -1).toBe(-1);
    expect(laid.cells.filter((c) => c.nodeId === idOf(withHidden, ['Users']) && c.depth === 1)).toHaveLength(1);
    expect(laid.cells.filter((c) => c.kind === 'hidden')).toHaveLength(1);
    expect(assertConservation(laid, 'hidden blocks the chain')).toBeGreaterThan(0);
  });

  it('gives the effective top’s children the round-robin, and keeps it across every zoom', () => {
    // ⚠️ THE HUES HAVE TO BE SPREAD OVER THE TILES SOMEBODY CAN SEE. Handing the
    // round-robin to the SCAN root's children would give this volume one hue for
    // `Users` and paint the entire visible map in it.
    const laid = layoutTreemap(v, 0, SHIPPED);
    const first = laid.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    for (let i = 0; i < first.length; i += 1) expect(first[i]?.branch).toBe(i % BRANCH_COUNT);

    // Re-rooted AT the effective top: the same tiles, the same hues. A reader
    // who zooms into `Users` from the volume map sees no change at all, which is
    // the only defensible answer when the volume map was already inside it.
    const atTop = layoutTreemap(v, users, SHIPPED);
    const topFirst = atTop.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    expect(topFirst.map((c) => c.nodeId)).toEqual(first.map((c) => c.nodeId));
    expect(topFirst.map((c) => c.branch)).toEqual(first.map((c) => c.branch));

    // Below it: one stable ordinal, however deep the zoom goes.
    const alphaCell = first.find((c) => c.nodeId === alpha);
    expect(alphaCell?.branch).toBe(0);
    for (const rootId of [alpha, idOf(v, ['Users', 'alpha', 'x.bin'])]) {
      for (const cell of layoutTreemap(v, rootId, SHIPPED).cells) {
        if (cell.depth === 0 || cell.kind !== 'node') expect(cell.branch).toBe(-1);
        else expect(cell.branch, `node ${cell.nodeId} under root ${rootId}`).toBe(0);
      }
    }

    // ⚠️ AND A NODE OUTSIDE THE CHAIN KEEPS TODAY'S ANSWER. `Applications` is
    // only reachable through the fold, so it never has a tile on the volume map
    // and has no hue to inherit; its ordinal among the SCAN root's children is
    // the honest fallback, and it must not collide with the -1 that means "no
    // hue at all".
    const outside = layoutTreemap(v, applications, SHIPPED);
    const tiles = outside.cells.filter((c) => c.depth > 0 && c.kind === 'node');
    expect(tiles.length).toBeGreaterThan(0);
    for (const cell of tiles) expect(cell.branch).toBe(1);
  });
});

describe('the 90% boundary, decided in exact bigint', () => {
  /** `D = 9 * S` makes `D` exactly 90% of `D + S`, with no rounding anywhere in it. */
  function boundary(dominant: bigint, sibling: bigint): SnapshotView {
    return fixtureView(
      dir('', [dir('D', [file('d-1.bin', dominant - 3_000_000n), file('d-2.bin', 3_000_000n)]), file('S.bin', sibling)]),
    );
  }

  it('reads through at exactly the share, and not one byte under it', () => {
    expect(HOIST_SHARE_PCT).toBe(90);

    const exact = boundary(9_000_000n, 1_000_000n);
    const dExact = idOf(exact, ['D']);
    expect(exact.node(0).size).toBe(10_000_000n);
    expect(exact.node(dExact).size * 100n).toBe(exact.node(0).size * 90n);
    expect(hoistChain(exact, 0)).toEqual([dExact]);

    // One byte the other side of the same total. A `Number(size)` comparison
    // would call these two trees identical at any size above 2^53, and this
    // format's range goes to nine petabytes.
    const under = boundary(8_999_999n, 1_000_001n);
    const dUnder = idOf(under, ['D']);
    expect(under.node(0).size).toBe(10_000_000n);
    expect(under.node(dUnder).size * 100n).toBeLessThan(under.node(0).size * 90n);
    expect(hoistChain(under, 0)).toEqual([]);
  });

  it('conserves on both sides of it, which is what the boundary must not disturb', () => {
    for (const [label, v] of [
      ['exactly 90%', boundary(9_000_000n, 1_000_000n)],
      ['a byte under', boundary(8_999_999n, 1_000_001n)],
    ] as const) {
      const laid = layoutTreemap(v, 0, SHIPPED);
      expect(assertConservation(laid, label)).toBeGreaterThan(0);
      let first = 0n;
      for (const cell of laid.cells) if (cell.parentCell === 0) first += cell.size;
      expect(first, `${label}: the first level lost bytes`).toBe(10_000_000n);
    }

    // The hoisted map draws `D`'s two children and folds `S`; the other draws
    // `D` and `S` themselves. Same bytes, different tiles — which is the whole
    // trade the read-through makes.
    const hoisted = layoutTreemap(boundary(9_000_000n, 1_000_000n), 0, SHIPPED);
    expect(hoisted.cells.filter((c) => c.parentCell === 0 && c.kind === 'node')).toHaveLength(2);
    expect(hoisted.cells.find((c) => c.kind === 'smaller')?.size).toBe(1_000_000n);
  });
});

describe('the shapes that must not read through', () => {
  it('never reads through into a FILE, however completely it dominates', () => {
    // ⚠️ THE REGRESSION THIS PREVENTS IS AN EMPTY TILE. A file has no children,
    // so a chain that stepped into one would replace the folder's whole interior
    // with nothing — and the folder would look empty while holding 40 GB.
    const v = fixtureView(dir('', [dir('Movies', [file('master.mov', 40_000_000_000n), file('note.txt', 1_000n)])]));
    const movies = idOf(v, ['Movies']);
    expect(hoistChain(v, movies)).toEqual([]);
    // The root's dominant child IS a directory, so the root reads through it.
    expect(hoistChain(v, 0)).toEqual([movies]);

    const laid = layoutTreemap(v, 0, SHIPPED);
    const master = laid.cells.find((c) => c.kind === 'node' && c.size === 40_000_000_000n);
    expect(master?.depth).toBe(1);
    expect(assertConservation(laid, 'dominant file')).toBeGreaterThan(0);
  });

  it('stops at HOIST_MAX_LINKS on a chain built to run past it', () => {
    // Ten nested wrappers, which a badly packed archive really does produce.
    let inner: Spec = dir('w9', [file('p-0.bin', 300n), file('p-1.bin', 200n), file('p-2.bin', 100n)]);
    for (let i = 8; i >= 0; i -= 1) inner = dir(`w${i}`, [inner]);
    const v = fixtureView(dir('', [inner]));

    const chain = hoistChain(v, 0);
    expect(chain).toHaveLength(HOIST_MAX_LINKS);
    // The links are the first eight wrappers, in order, and the walk stopped
    // where the bound said rather than where the tree did. `hoistChain` is a
    // claim about the TREE, so the explosion below does not touch it.
    for (let i = 0; i < chain.length; i += 1) expect(v.name(chain[i] ?? 0)).toBe(`w${i}`);

    // ⚠️ THE TWO RULES COMPOSE, AND THE COMPOSED REACH IS `2 * HOIST_MAX_LINKS +
    // 1`. A chain cut by the bound was cut while its next link still held 90% or
    // more — which is over the 70% explosion share by construction — so the
    // layout root always explodes through exactly the link the bound refused to
    // step into, and that link's chain then gets a bound of its own. The
    // read-through reaches `w2`, the explosion steps to `w3`, and `w3`'s own
    // chain runs to `w6`: seven wrappers, and this fixture has ten.
    //
    // ⚠️ SO THE BOUND IS OBSERVABLE AT THE ROOT AGAIN, WHICH IS WHAT THIS TEST IS
    // NAMED FOR. At `HOIST_MAX_LINKS: 8` the composed reach was 17 against a
    // ten-wrapper fixture, so the whole chain was consumed and depth 1 held the
    // payload — a test called "stops at HOIST_MAX_LINKS" whose layout half could
    // not see it stopping. At 3 the reach is 7 and depth 1 holds `w7`, the first
    // wrapper past it. The payload is still reached, one level deeper, because
    // `w7` reads through its own chain to `w9`.
    const laid = layoutTreemap(v, 0, SHIPPED);
    expect(laid.cells[0]?.hoistedNodeId).toBe(chain[chain.length - 1]);
    expect(v.name(laid.cells[0]?.explodedNodeId ?? -1)).toBe(`w${HOIST_MAX_LINKS * 2}`);
    const promoted = laid.cells.filter((c) => c.depth === 1 && c.kind === 'node');
    expect(promoted).toHaveLength(1);
    expect(v.name(promoted[0]?.nodeId ?? -1)).toBe(`w${HOIST_MAX_LINKS * 2 + 1}`);
    const payload = laid.cells.filter((c) => c.depth === 2 && c.kind === 'node');
    expect(payload.map((c) => v.name(c.nodeId))).toEqual(['p-0.bin', 'p-1.bin', 'p-2.bin']);
    expect(assertConservation(laid, 'ten links')).toBeGreaterThan(0);

    // And where the explosion cannot apply — anywhere but the layout root — the
    // bound still puts a tile on the map. `Host` holds 60% of this tree, so the
    // root neither reads through it nor explodes through it; the chain then runs
    // from `Host` and stops `HOIST_MAX_LINKS` links in, at `w2`, whose interior
    // is `w3`.
    let nested: Spec = dir('w9', [file('q-0.bin', 300n), file('q-1.bin', 200n), file('q-2.bin', 100n)]);
    for (let i = 8; i >= 0; i -= 1) nested = dir(`w${i}`, [nested]);
    const under = fixtureView(dir('', [dir('Host', [nested]), file('Other.bin', 400n)]));
    const host = idOf(under, ['Host']);
    expect(hoistChain(under, 0)).toEqual([]);
    expect(hoistChain(under, host)).toHaveLength(HOIST_MAX_LINKS);

    const nestedLaid = layoutTreemap(under, 0, { ...VIEWPORT, maxDepth: 2, minTilePx: 3 });
    const hostCell = nestedLaid.cells.findIndex((c) => c.nodeId === host && c.depth === 1);
    expect(hostCell).toBeGreaterThan(0);
    const inside = childCells(nestedLaid, hostCell).filter((c) => c.kind === 'node');
    expect(inside).toHaveLength(1);
    expect(under.name(inside[0]?.nodeId ?? -1)).toBe(`w${HOIST_MAX_LINKS}`);
    expect(assertConservation(nestedLaid, 'ten links under a tile')).toBeGreaterThan(0);
  });

  it('lets a wrapper’s own residual be a fold that folded no child at all', () => {
    // ⚠️ THE ONE NEW SHAPE OF FOLD. `wrapper` owns bytes of its own — directory
    // metadata, in the real world — and its single child is read through. Every
    // child of the chain end is kept and no sibling was skipped, so the count is
    // zero; the residual is real and still gets its tile, which is the honesty
    // rule the fold exists for.
    // `other.bin` holds 37% so that `wrapper` clears neither the explosion share
    // nor the hoist share at the ROOT: the shape under test is a depth-1 tile
    // reading through its own single child.
    const v = fixtureView(
      dir('', [
        { name: 'wrapper', flags: FLAG_DIRECTORY, own: 4_000_000n, children: [dir('inner', [file('a.bin', 60_000_000n), file('b.bin', 40_000_000n)])] },
        file('other.bin', 60_000_000n),
      ]),
    );
    const wrapper = idOf(v, ['wrapper']);
    const inner = idOf(v, ['wrapper', 'inner']);
    expect(hoistChain(v, wrapper)).toEqual([inner]);

    const laid = layoutTreemap(v, 0, SHIPPED);
    const wrapperCell = laid.cells.findIndex((c) => c.nodeId === wrapper && c.depth === 1);
    expect(wrapperCell).toBeGreaterThan(0);
    const kids = childCells(laid, wrapperCell);
    expect(kids.filter((c) => c.kind === 'node')).toHaveLength(2);
    const fold = kids.find((c) => c.kind === 'smaller');
    expect(fold?.foldedCount).toBe(0);
    expect(fold?.size).toBe(4_000_000n);
    expect(assertConservation(laid, 'pure residual under a chain')).toBeGreaterThan(0);
  });
});

describe('hoistChain as a claim about the tree', () => {
  it('is deterministic, and says nothing about the viewport', () => {
    const v = chainUnderATile();
    const library = idOf(v, ['Library']);
    expect(hoistChain(v, library)).toEqual(hoistChain(v, library));
    // Laying maps of every size in between changes nothing about the answer.
    layoutTreemap(v, 0, SHIPPED);
    layoutTreemap(v, 0, { width: 80, height: 60, maxDepth: 6, minTilePx: 3 });
    expect(hoistChain(v, library)).toEqual(hoistChain(v, library));
  });

  it('agrees with what the layout actually did, on the 200k mock at its deepest', () => {
    // ⚠️ THE TWO SPELLINGS HAVE TO MATCH OR THE TOOLBAR LIES. `hoistChain` is
    // what a caller outside the layout consults to say "opened at ..."; the
    // cell's own record is what the layout did. A tile that emitted nothing is
    // exempt — a gate that returned emitted no interior to have been laid from.
    const view = sharedMock();
    let checkedTotal = 0;
    let readThroughTotal = 0;
    for (const opts of [SHIPPED, MAXIMAL]) {
      const laid = layoutTreemap(view, 0, opts);
      const hasChildren = new Set<number>();
      for (const cell of laid.cells) if (cell.parentCell >= 0) hasChildren.add(cell.parentCell);
      let checked = 0;
      let readThrough = 0;
      for (const index of hasChildren) {
        const cell = laid.cells[index];
        if (cell === undefined) continue;
        const chain = hoistChain(view, cell.nodeId);
        const expected = chain.length > 0 ? (chain[chain.length - 1] ?? -1) : -1;
        expect(cell.hoistedNodeId ?? -1, `cell ${index} (node ${cell.nodeId}) disagrees with hoistChain`).toBe(expected);
        if (expected >= 0) readThrough += 1;
        checked += 1;
      }
      checkedTotal += checked;
      readThroughTotal += readThrough;
    }
    // ⚠️ SUMMED ACROSS THE TWO SETTINGS, NOT ASSERTED AT EACH. At the 8100
    // floor the SHIPPED map opens only 15 parents and none of them reads through
    // a chain, while the maximal map opens 85 and 29 of them do
    // `[verified: run 2026-08-17]`. Asserting per-setting would either fail on
    // the shipped map or be weakened to nothing on both; the property under test
    // is that the two spellings agree wherever a chain exists, and the totals are
    // what keep that from passing vacuously.
    expect(checkedTotal).toBeGreaterThan(60);
    expect(readThroughTotal).toBeGreaterThan(0);
  });
});

describe('the first level’s floor, which is no longer relaxed', () => {
  /** Thirty children, each half the size of the one before: the heavy tail a real first level has. */
  function thirtyChildren(): SnapshotView {
    const kids: Spec[] = [];
    for (let i = 0; i < 30; i += 1) kids.push(file(`top-${i.toString(36)}.bin`, 1024n * 2n ** BigInt(29 - i)));
    return fixtureView(dir('', kids));
  }

  it('draws the branches that mean something and folds the rest, at the relaxed first-level floor', () => {
    // ⚠️ MEASURED, NOT GUESSED, AND RE-MEASURED WHEN THE HALVING RETIRED. The
    // first level's floor is now the full `MEANING_FLOOR` = 8100 px^2 and the
    // root reserves no padding, so a child survives on a 1600x1000 canvas at a
    // share above 8100 / 1,600,000 = 0.506%. With each child half the one
    // before, that is the first seven and no more — it was the first ten at the
    // 1408 half-floor `[verified: run 2026-08-17]`. The band the design will
    // accept is 5 to 12: fewer and the map's opening sentence is missing
    // branches, more and the first level is back to confetti.
    //
    // ⚠️ THE HALVING WENT BECAUSE THE ≥40px GATE COULD NOT SURVIVE IT. At half of
    // 8100 a depth-1 slot of 64 x 64 clears the floor and draws at 62 x 62 — a
    // 62px short edge inside the silent box, at the level a reader looks at
    // first. Three branches is what that costs on this fixture.
    const v = thirtyChildren();
    const laid = layoutTreemap(v, 0, SHIPPED);
    const first = laid.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    expect(first.length).toBeGreaterThanOrEqual(5);
    expect(first.length).toBeLessThanOrEqual(12);
    expect(first).toHaveLength(7);
    expect(MEANING_FLOOR_D1).toBe(8100);

    // Everything drawn clears the floor; the first one dropped would not have.
    for (const cell of first) expect(cell.w * cell.h).toBeGreaterThan(MEANING_FLOOR_D1 * 0.7);
    const eighth = v.children(0)[7];
    expect(eighth).toBeDefined();
    expect((VIEWPORT.width * VIEWPORT.height * Number(eighth?.size ?? 0n)) / Number(v.node(0).size)).toBeLessThan(MEANING_FLOOR_D1);

    // The twenty-three it folded are all there, in one tile, with all their bytes.
    const fold = laid.cells.find((c) => c.kind === 'smaller');
    expect(fold?.foldedCount).toBe(23);
    let kept = 0n;
    for (const cell of first) kept += cell.size;
    expect(fold?.size).toBe(v.node(0).size - kept);
    expect(assertConservation(laid, 'depth-1 floor')).toBeGreaterThan(0);
  });

  it('folds nothing at all when the floor is switched off, so the tail is a choice and not a loss', () => {
    const v = thirtyChildren();
    const expanded = layoutTreemap(v, 0, { ...SHIPPED, expandSmaller: true });
    expect(expanded.cells.filter((c) => c.parentCell === 0 && c.kind === 'node')).toHaveLength(30);
    expect(expanded.cells.filter((c) => c.kind === 'smaller')).toEqual([]);
    expect(assertConservation(expanded, 'depth-1 expanded')).toBeGreaterThan(0);
  });
});
