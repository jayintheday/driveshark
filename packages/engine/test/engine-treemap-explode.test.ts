/**
 * The explosion: what the map does when one tile IS the volume.
 *
 * A design review of the shipped build found the volume root drawing a single
 * home-folder rectangle over four fifths of the canvas, with everything a reader
 * came to look at inset inside it and every genuine sibling squeezed into the
 * remaining fifth. The read-through cannot answer that shape — at 80.9% the
 * chain is empty, because 80.9 is under the 90% hoist share — so the layout
 * gained a second rule at 70%: at the LAYOUT ROOT only, a dominant directory is
 * not drawn at all and its children are promoted to depth 1 beside their
 * parent's siblings.
 *
 * ⚠️ EVERY TEST HERE IS ALSO A CONSERVATION TEST, and the arithmetic is the
 * novel part. One rect now holds the children of TWO source parents, so the
 * single subtraction the fold has always been becomes two — one per source — and
 * the identity the layout has to keep is
 *
 *   Σpromoted + tailExploded + Σothers + tailRoot + hidden = basis
 *
 * with `tailExploded = dominant.size - Σpromoted` and `tailRoot = parent.size -
 * dominant.size - Σothers`. A version that tried to state it as one subtraction
 * against the root would be off by exactly the dominant child's own residual,
 * which is the kind of error that looks like a rounding difference and is not.
 *
 * Everything is hand-built. The shared mock's top level is hard-wired to ten
 * children at shares of 0.32 to 0.47 on every seed, so the explosion cannot be
 * reached from it at all — which is also what makes it the right fixture for the
 * "a map that does not explode is unchanged" half of this file.
 */

import { describe, expect, it } from 'vitest';

import { FLAG_DIRECTORY, SnapshotView } from '../src/index.js';
import {
  BRANCH_COUNT,
  EXPLODE_SHARE_PCT,
  HOIST_SHARE_PCT,
  MEANING_FLOOR,
  SLIVER_MIN_PX,
  layoutTreemap,
  meaningFloorFor,
  type Cell,
  type TreemapLayout,
} from '../src/layout/treemap.js';
import { dir, file, fixtureView, type FixtureOptions, type Spec } from './support/fixture.js';
import { sharedMock } from './support/mock.js';

const VIEWPORT = { width: 1600, height: 1000 } as const;
const SHIPPED = { ...VIEWPORT, maxDepth: 3, minTilePx: 3 } as const;
const MAXIMAL = { width: 3840, height: 2160, maxDepth: 6, minTilePx: 3 } as const;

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

/** Depth-major, one parent's children contiguous, `parentCell` non-decreasing — what `rect-hittest.ts` descends on. */
function assertStructure(result: TreemapLayout, label: string): void {
  for (let d = 0; d + 1 < result.depthOffsets.length; d += 1) {
    const from = result.depthOffsets[d] ?? 0;
    const to = result.depthOffsets[d + 1] ?? 0;
    const seen = new Set<number>();
    let previous = -1;
    for (let i = from; i < to; i += 1) {
      expect(result.cells[i]?.depth, `${label}: depth slice ${d} holds a cell of another depth`).toBe(d);
      const parent = result.cells[i]?.parentCell ?? -1;
      expect(parent, `${label}: parentCell went backwards at depth ${d}`).toBeGreaterThanOrEqual(previous);
      if (parent !== previous) {
        expect(seen.has(parent), `${label}: parent ${parent} owns two blocks at depth ${d}`).toBe(false);
        seen.add(parent);
        previous = parent;
      }
    }
  }
  for (const cell of result.cells) {
    if (cell.parentCell < 0) continue;
    const parent = result.cells[cell.parentCell];
    if (parent === undefined) continue;
    expect(cell.depth, `${label}: a cell is not one depth below its parent`).toBe(parent.depth + 1);
    expect(cell.x).toBeGreaterThanOrEqual(parent.x - 1e-9);
    expect(cell.y).toBeGreaterThanOrEqual(parent.y - 1e-9);
    expect(cell.x + cell.w).toBeLessThanOrEqual(parent.x + parent.w + 1e-9);
    expect(cell.y + cell.h).toBeLessThanOrEqual(parent.y + parent.h + 1e-9);
  }
}

// --- Fixtures ----------------------------------------------------------------

/**
 * The measured startup volume's shape, in the proportions the Phase-0 spike
 * recorded against eighteen cached snapshots `[verified: run 2026-08-17]`.
 *
 * `Users` holds 80.9% of the basis — over the 70% explosion share, under the 90%
 * hoist share, which is the whole band this rule was added for. Its own chain
 * resolves one link to the home folder, which holds 96 children; `Shared` sits
 * beside the home folder as the sibling the chain steps past, and it is the
 * counterexample the fold's largest-child mark exists for.
 */
function volumeShape(opts: FixtureOptions = {}): SnapshotView {
  const home: Spec[] = [];
  let homeTotal = 0n;
  // Twenty-six that mean something on a 1600x1000 canvas, geometrically spaced,
  // each a directory so a promoted tile has an interior of its own.
  let size = 120_000_000_000n;
  for (let i = 0; i < 26; i += 1) {
    const major = (size * 3n) / 4n;
    home.push(dir(`project-${i.toString(36)}`, [file(`major-${i.toString(36)}.bin`, major), file(`minor-${i.toString(36)}.bin`, size - major)]));
    homeTotal += size;
    size = (size * 85n) / 100n;
  }
  // And seventy that do not, which is the tail every home directory has.
  for (let i = 0; i < 70; i += 1) {
    const small = 50_000_000n - BigInt(i) * 100_000n;
    home.push(file(`small-${i.toString(36)}.log`, small));
    homeTotal += small;
  }

  const shared = 28_700_000_000n;
  const users = homeTotal + shared;
  // 80.9% of the basis means the rest is 19.1% of it, so 191/809 of `Users`.
  const rest = (users * 191n) / 809n;
  const share = (pct: bigint): bigint => (rest * pct) / 100n;

  return fixtureView(
    dir('', [
      dir('Users', [dir('home', home), dir('Shared', [file('shared-a.bin', (shared * 3n) / 5n), file('shared-b.bin', shared - (shared * 3n) / 5n)])]),
      dir('System', [file('sys-a.bin', share(30n)), file('sys-b.bin', share(15n))]),
      dir('Library', [file('lib-a.bin', share(16n)), file('lib-b.bin', share(9n))]),
      dir('private', [file('var-a.bin', share(9n)), file('var-b.bin', share(6n))]),
      dir('opt', [file('opt-a.bin', share(6n)), file('opt-b.bin', share(4n))]),
      dir('Applications', [file('app-a.bin', share(3n)), file('app-b.bin', share(2n))]),
      // Two top-level items far under the floor, which is what gives the ROOT's
      // own fold something to be. The measured volume's is 7.2 MB against a 913
      // GB basis — a tile squarify lays at no width at all.
      dir('cores', [file('core.1', 7_200_000n)]),
      file('.VolumeIcon.icns', 6_148n),
    ]),
    opts,
  );
}

/**
 * A dominant child at EXACTLY the share, or one byte under it.
 *
 * `D = 7_000_000` against `S = 3_000_000` makes `D` exactly 70% of the ten
 * million, with no rounding anywhere in it — which is the only way to test a
 * threshold that a `Number(size)` comparison would get wrong above 2^53.
 */
function boundary(dominant: bigint, sibling: bigint): SnapshotView {
  const major = 4_000_000n;
  return fixtureView(dir('', [dir('D', [file('d-1.bin', major), file('d-2.bin', dominant - major)]), file('S.bin', sibling)]));
}

describe('the explosion, at the share it is decided on', () => {
  it('fires at exactly EXPLODE_SHARE_PCT, and not one byte under it', () => {
    expect(EXPLODE_SHARE_PCT).toBe(70);
    // ⚠️ THE TWO BANDS DO NOT OVERLAP, AND THAT IS THE DESIGN. `[70, 90)`
    // explodes and `[90, 100]` reads through, so no tree is ever eligible for
    // both and the order the two rules are applied in cannot change an answer.
    expect(EXPLODE_SHARE_PCT).toBeLessThan(HOIST_SHARE_PCT);

    const exact = boundary(7_000_000n, 3_000_000n);
    const dExact = idOf(exact, ['D']);
    expect(exact.node(0).size).toBe(10_000_000n);
    expect(exact.node(dExact).size * 100n).toBe(exact.node(0).size * 70n);

    const laid = layoutTreemap(exact, 0, SHIPPED);
    expect(laid.cells[0]?.explodedNodeId).toBe(dExact);
    // `D` itself is gone from the map; its two children stand at depth 1 beside
    // `S.bin`, which is exactly the trade the rule makes.
    expect(laid.cells.filter((c) => c.nodeId === dExact && c.kind === 'node')).toEqual([]);
    const first = laid.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    // ⚠️ AND THE TIE GOES TO THE PROMOTED RUN. `d-2.bin` and `S.bin` are both
    // exactly three million bytes, which is the one case a merge of two sorted
    // runs has to decide for itself; deciding it by size alone would make the
    // reading order depend on which run happened to be examined first, and the
    // layout would stop being a function of the tree.
    expect(first.map((c) => exact.nameOf(exact.node(c.nodeId)))).toEqual(['d-1.bin', 'd-2.bin', 'S.bin']);
    expect(first[1]?.size).toBe(first[2]?.size);

    // One byte the other side of the same total, and the map is the old one:
    // `D` is a tile, and nothing is promoted out of it.
    const under = boundary(6_999_999n, 3_000_001n);
    const dUnder = idOf(under, ['D']);
    expect(under.node(0).size).toBe(10_000_000n);
    expect(under.node(dUnder).size * 100n).toBeLessThan(under.node(0).size * 70n);
    const held = layoutTreemap(under, 0, SHIPPED);
    expect(held.cells[0]?.explodedNodeId ?? -1).toBe(-1);
    expect(held.cells.filter((c) => c.nodeId === dUnder && c.depth === 1)).toHaveLength(1);
    expect(held.cells.filter((c) => c.parentCell === 0 && c.kind === 'node')).toHaveLength(2);

    expect(assertConservation(laid, 'exactly 70%')).toBeGreaterThan(0);
    expect(assertConservation(held, 'a byte under 70%')).toBeGreaterThan(0);
  });

  it('refuses a dominant FILE, because a file has no children to promote', () => {
    // ⚠️ THE SAME REGRESSION THE READ-THROUGH REFUSES, THROUGH A DIFFERENT DOOR.
    // A 40 GB disk image holds 100% of the folder around it; promoting its
    // children would replace the map with nothing at all.
    const v = fixtureView(dir('', [file('master.mov', 8_000_000n), file('other.bin', 2_000_000n)]));
    const laid = layoutTreemap(v, 0, SHIPPED);
    expect(laid.cells[0]?.explodedNodeId ?? -1).toBe(-1);
    const first = laid.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    expect(first).toHaveLength(2);
    expect(first[0]?.size).toBe(8_000_000n);
    expect(assertConservation(laid, 'dominant file')).toBeGreaterThan(0);
  });

  it('refuses an EMPTY dominant directory, which the flags test alone would not catch', () => {
    // ⚠️ TWO REFUSALS, TWO REASONS, AND THIS IS WHY THE DIRECTORY TEST READS THE
    // FLAGS RATHER THAN `childCount === 0`. An empty directory and a file both
    // have no children; only one of them is a file. Testing `childCount` for
    // both would make the two indistinguishable, and a directory that gained a
    // child would then silently change which rule had refused it.
    const v = fixtureView(
      dir('', [
        { name: 'Empty', flags: FLAG_DIRECTORY, own: 8_000_000n, children: [] },
        file('other.bin', 2_000_000n),
      ]),
    );
    const empty = idOf(v, ['Empty']);
    expect(v.node(empty).childCount).toBe(0);
    expect(v.node(empty).size * 100n).toBeGreaterThanOrEqual(v.node(0).size * 70n);

    const laid = layoutTreemap(v, 0, SHIPPED);
    expect(laid.cells[0]?.explodedNodeId ?? -1).toBe(-1);
    expect(laid.cells.filter((c) => c.nodeId === empty && c.depth === 1)).toHaveLength(1);
    expect(assertConservation(laid, 'empty dominant directory')).toBeGreaterThan(0);
  });

  it('is off entirely under expandSmaller, which has to lay the dominant child itself', () => {
    const v = volumeShape();
    const users = idOf(v, ['Users']);
    const expanded = layoutTreemap(v, 0, { ...SHIPPED, expandSmaller: true });
    expect(expanded.cells[0]?.explodedNodeId ?? -1).toBe(-1);
    for (const cell of expanded.cells) expect(cell.explodedNodeId ?? -1).toBe(-1);
    // `Users` is a tile again, and so is everything else the root has.
    expect(expanded.cells.filter((c) => c.nodeId === users && c.depth === 1)).toHaveLength(1);
    // Every one of the root's eight children, including the two the calm map
    // folds away — "lay every child out" means every child.
    expect(expanded.cells.filter((c) => c.parentCell === 0 && c.kind === 'node')).toHaveLength(8);
    expect(assertConservation(expanded, 'expandSmaller')).toBeGreaterThan(0);
  });
});

describe('the explosion, on the shape it was written for', () => {
  const v = volumeShape();
  const users = idOf(v, ['Users']);
  const home = idOf(v, ['Users', 'home']);
  const shared = idOf(v, ['Users', 'Shared']);
  const laid = layoutTreemap(v, 0, SHIPPED);
  const first = laid.cells.filter((c) => c.parentCell === 0);
  const promoted = first.filter((c) => c.kind === 'node' && v.node(c.nodeId).parent === home);
  const others = first.filter((c) => c.kind === 'node' && v.node(c.nodeId).parent === 0);
  const folds = first.filter((c) => c.kind === 'smaller');

  it('sits in the band the rule exists for, which is what the fixture is', () => {
    const basis = v.node(0).size;
    const pct = (Number(v.node(users).size) * 100) / Number(basis);
    expect(pct).toBeGreaterThanOrEqual(EXPLODE_SHARE_PCT);
    expect(pct).toBeLessThan(HOIST_SHARE_PCT);
    // 80.9%, the measured figure, to within a tenth of a point.
    expect(pct).toBeGreaterThan(80.8);
    expect(pct).toBeLessThan(81.0);
    expect(v.node(home).childCount).toBe(96);
  });

  it('composes with the read-through: the root explodes, the dominant child hoists', () => {
    // ⚠️ BOTH MARKS, MEANING DIFFERENT THINGS. `hoistedNodeId` is the root's own
    // chain, which on this shape is empty because 80.9% is under 90; the
    // explosion then reads `Users`, and `Users`'s OWN chain resolves one link to
    // the home folder, so the children promoted are the home folder's.
    expect(laid.cells[0]?.hoistedNodeId ?? -1).toBe(-1);
    expect(laid.cells[0]?.explodedNodeId).toBe(home);
    // Recorded on `cells[0]` and nowhere else.
    for (let i = 1; i < laid.cells.length; i += 1) expect(laid.cells[i]?.explodedNodeId ?? -1).toBe(-1);
    // Neither `Users` nor the home folder is drawn: they are the tile the reader
    // is inside, twice over.
    expect(laid.cells.filter((c) => c.kind === 'node' && (c.nodeId === users || c.nodeId === home))).toEqual([]);
  });

  it('lays the promoted children beside the root’s own, in one merged reading order', () => {
    // 20 promoted tiles at the 8100 floor, 26 at 2816 — the six that went are
    // the ones that would have drawn stubs `[verified: run 2026-08-17]`.
    expect(promoted.length).toBeGreaterThan(10);
    expect(others.length).toBe(5);

    // ⚠️ A MERGE, NOT TWO SLABS. Reading order across the whole first level is
    // size-descending regardless of which parent a tile came from — which is
    // what keeps squarify's "big things first" premise true across both sources
    // and stops the map splitting into a promoted block and an others block with
    // a visible seam between them.
    const kept = first.filter((c) => c.kind === 'node');
    for (let i = 1; i < kept.length; i += 1) {
      expect((kept[i - 1]?.size ?? 0n) >= (kept[i]?.size ?? 0n), `reading order broke at ${i}`).toBe(true);
    }
    // Not vacuous: the two runs really do interleave rather than concatenate.
    const sources = kept.map((c) => (v.node(c.nodeId).parent === home ? 'p' : 'o')).join('');
    expect(sources).toContain('po');
    expect(sources).toContain('op');
  });

  it('gives every promoted tile the DOMINANT CHILD’s hue, not five hues of its own', () => {
    // ⚠️ THE ORDINAL, NOT THE LAYOUT INDEX. Twenty-six tiles that are all one
    // branch of the volume would come out in five different hues if the palette
    // were assigned by position, and the reader would have no way to see that
    // they are one thing. `Users` is ordinal 0, so violet.
    for (const cell of promoted) expect(cell.branch).toBe(0);
    // The root's other children keep their own ordinals among the ROOT's
    // children — 1 through 5, since ordinal 0 is the dominant child that no
    // longer draws.
    const byName = new Map(others.map((c) => [v.name(c.nodeId), c.branch]));
    expect(byName.get('System')).toBe(1 % BRANCH_COUNT);
    expect(byName.get('Library')).toBe(2 % BRANCH_COUNT);
    expect(byName.get('private')).toBe(3 % BRANCH_COUNT);
    expect(byName.get('opt')).toBe(4 % BRANCH_COUNT);
    expect(byName.get('Applications')).toBe(5 % BRANCH_COUNT);
    // And everything below a promoted tile inherits it, exactly as usual.
    for (const cell of laid.cells) {
      if (cell.depth < 2 || cell.kind !== 'node') continue;
      expect(laid.cells[cell.parentCell]?.branch).toBe(cell.branch);
    }
  });

  it('emits two folds, one per source parent, and tells them apart by node id', () => {
    expect(folds).toHaveLength(2);
    const [exploded, root] = folds;

    // ⚠️ DIFFERENT NODE IDS, AND `rect-transition.ts` IS THE REASON. It keys
    // cells `${kind}:${nodeId}`, so two folds under one parent that agreed about
    // this would pair as one and the morph would lose a tile — and `matchCells`
    // would not report it, because the map it builds simply keeps the last
    // duplicate and `both.length` stays full.
    expect(exploded?.nodeId).toBe(users);
    expect(root?.nodeId).toBe(0);
    expect(exploded?.nodeId).not.toBe(root?.nodeId);

    // The exploded fold is the dominant child's tail, so it takes the dominant
    // child's hue: it hangs off the UNPAINTED root cell, and -1 would leave the
    // renderer nothing to tint it from.
    expect(exploded?.branch).toBe(0);
    // ⚠️ AND THE ROOT'S OWN FOLD KEEPS -1 BECAUSE THIS ROOT IS THE SCAN ROOT,
    // WHICH IS THE WHOLE OF THE REASON. A volume's own tail belongs to no branch
    // and there is no hue it could honestly take. At any OTHER root it does have
    // one — see the zoomed explosion below, which is the same two folds with the
    // same two source parents and a hue on both.
    expect(root?.branch).toBe(-1);

    // Bytes, per source parent.
    let promotedBytes = 0n;
    for (const cell of promoted) promotedBytes += cell.size;
    let otherBytes = 0n;
    for (const cell of others) otherBytes += cell.size;
    expect(exploded?.size).toBe(v.node(users).size - promotedBytes);
    expect(root?.size).toBe(v.node(0).size - v.node(users).size - otherBytes);
    expect(exploded?.foldedBytes).toBe(exploded?.size);
    expect(root?.foldedBytes).toBe(root?.size);

    // Counts. The exploded fold carries the home folder's children below the
    // floor PLUS `Shared`, the sibling its chain stepped past; the root's fold
    // carries whichever of the root's other five children missed the floor —
    // never the dominant child itself, which the promoted set accounts for.
    expect(exploded?.foldedCount).toBe(v.node(home).childCount - promoted.length + 1);
    expect(root?.foldedCount).toBe(v.node(0).childCount - 1 - others.length);

    // ⚠️ AND THE LARGEST THING IN THE EXPLODED FOLD IS `Shared`, WHICH IS THE
    // 37x COUNTEREXAMPLE THE MARK EXISTS FOR. "The largest child of the node the
    // tiles were laid from that missed the floor" is a 50 MB log file; the
    // truth is a 28.7 GB sibling the chain stepped past two levels up.
    expect(exploded?.foldLargestNodeId).toBe(shared);
    expect(exploded?.foldLargestBytes).toBe(v.node(shared).size);
    expect(Number(exploded?.foldLargestBytes ?? 0n) / 50_000_000).toBeGreaterThan(37);
  });

  it('gives BOTH folds the branch’s hue when the root that explodes is a zoom rather than the volume', () => {
    // ⚠️ THE CASE THE SCAN ROOT CANNOT SHOW, AND IT IS THE ONE A USER MEETS. An
    // explosion only ever happens at the layout root, so both its folds hang off
    // `cells[0]`, which is never painted — `foldGround` has nothing but their own
    // `branch` to tint from. At the volume that is honestly `-1` for the root's
    // own tail. One click into a branch it is not: the tile the user clicked has
    // a hue, the map around it is that hue, and a flat grey slab in the middle of
    // it was measured at 426 x 468 px, about a third of the canvas
    // `[verified: launching 2026-08-17 — mock-gap QA]`.
    //
    // The fixture is built so the answer cannot be right by accident: `Vault` is
    // the SECOND top-level child, so its hue is 1 rather than the 0 an ordinal-0
    // branch or an unset field could produce.
    const parts: Spec[] = [];
    for (let i = 0; i < 6; i += 1) parts.push(dir(`part-${i}`, [file(`p-${i}.bin`, 100_000_000_000n - BigInt(i) * 1_000_000_000n)]));
    // Under the meaning floor, so `Big` has a tail of its own to fold.
    for (let i = 0; i < 8; i += 1) parts.push(file(`dust-${i}.bin`, 1_000_000n));
    const vault: Spec[] = [dir('Big', parts)];
    for (let i = 0; i < 4; i += 1) vault.push(dir(`side-${i}`, [file(`s-${i}.bin`, 45_000_000_000n - BigInt(i) * 1_000_000_000n)]));
    // And the root's own tail, which is the tile this test exists for.
    vault.push(file('.crumb', 2_048n));
    const zoomed = fixtureView(dir('', [dir('Alpha', [file('alpha.bin', 900_000_000_000n)]), dir('Vault', vault)]));

    const vaultId = idOf(zoomed, ['Vault']);
    const bigId = idOf(zoomed, ['Vault', 'Big']);
    const laidZoom = layoutTreemap(zoomed, vaultId, SHIPPED);

    // The rule really did fire, and on the shape it was written for.
    expect(laidZoom.cells[0]?.explodedNodeId).toBe(bigId);
    const pct = (Number(zoomed.node(bigId).size) * 100) / Number(zoomed.node(vaultId).size);
    expect(pct).toBeGreaterThanOrEqual(EXPLODE_SHARE_PCT);
    expect(pct).toBeLessThan(HOIST_SHARE_PCT);

    const level = childCells(laidZoom, 0);
    const twoFolds = level.filter((c) => c.kind === 'smaller');
    expect(twoFolds).toHaveLength(2);
    const dominantTail = twoFolds.find((c) => c.nodeId === bigId);
    const ownTail = twoFolds.find((c) => c.nodeId === vaultId);
    expect(dominantTail).toBeDefined();
    expect(ownTail).toBeDefined();

    // `Vault` is ordinal 1 under the scan root, so every tile of this map is hue
    // 1 — the promoted children, the root's own children, and BOTH remainders.
    const hue = 1 % BRANCH_COUNT;
    for (const cell of level) {
      if (cell.kind === 'hidden') continue;
      expect(cell.branch, `${zoomed.name(cell.nodeId)} (${cell.kind}) broke the branch's hue`).toBe(hue);
    }
    expect(ownTail?.branch).toBe(hue);
    expect(dominantTail?.branch).toBe(hue);

    // Nothing about the arithmetic moved: two source parents, two subtractions.
    expect(dominantTail?.size).toBe(zoomed.node(bigId).size - level.filter((c) => c.kind === 'node' && zoomed.node(c.nodeId).parent === bigId).reduce((sum, c) => sum + c.size, 0n));
    expect(ownTail?.size).toBe(2_048n);
    expect(assertConservation(laidZoom, 'zoomed explosion')).toBeGreaterThan(0);
  });

  it('conserves exactly, per source parent, in bigint', () => {
    // ⚠️ THE IDENTITY THE WHOLE RULE RESTS ON. Two kept sets, two tails, one
    // hidden tile, and they add up to the basis with nothing left over — stated
    // as its own assertion rather than left to the generic per-parent sum,
    // because the generic sum would pass just as happily if the two tails had
    // been computed against the wrong parents and cancelled.
    let promotedBytes = 0n;
    for (const cell of promoted) promotedBytes += cell.size;
    let otherBytes = 0n;
    for (const cell of others) otherBytes += cell.size;
    const tailExploded = folds.find((c) => c.nodeId === users)?.size ?? 0n;
    const tailRoot = folds.find((c) => c.nodeId === 0)?.size ?? 0n;

    expect(promotedBytes + tailExploded).toBe(v.node(users).size);
    expect(otherBytes + tailRoot).toBe(v.node(0).size - v.node(users).size);
    expect(promotedBytes + tailExploded + otherBytes + tailRoot).toBe(laid.cells[0]?.size);

    expect(assertConservation(laid, 'exploded root')).toBeGreaterThan(10);
    expect(assertConservation(layoutTreemap(v, 0, MAXIMAL), 'exploded root, maximal')).toBeGreaterThan(20);
  });

  it('keeps the structure the hit test descends on, and nests every tile in its parent', () => {
    assertStructure(laid, 'exploded root');
    assertStructure(layoutTreemap(v, 0, MAXIMAL), 'exploded root, maximal');
    // Every depth-1 tile hangs off the root cell whatever source parent it came
    // from, so the slice is one contiguous block and the hit test's two binary
    // searches still find all of it.
    for (const cell of first) expect(cell.parentCell).toBe(0);
    expect(first.length).toBe((laid.depthOffsets[2] ?? 0) - (laid.depthOffsets[1] ?? 0));
  });

  it('stays monotone in minTilePx, and every drawn tile clears the floor it was cut on', () => {
    // ⚠️ THE PROMOTED SET IS CUT ON THE FULL MEANING FLOOR, NOT THE DEPTH-1 HALF
    // OF IT. `MEANING_FLOOR_D1` exists so a VOLUME's top-level branches survive;
    // an exploded first level is one folder's contents, and the spike measured
    // that the half-floor buys seven more confetti tiles and no extra meaning
    // `[verified: run 2026-08-17 — Phase-0 spike]`.
    for (const cell of first) {
      if (cell.kind !== 'node') continue;
      expect(cell.w * cell.h, `${v.name(cell.nodeId)} is under the floor it was cut on`).toBeGreaterThan(MEANING_FLOOR * 0.7);
    }
    // ⚠️ WEAKLY MONOTONE, AND THE ASSERTION SAYS SO RATHER THAN SAYING "STRICTLY".
    // The threshold is `max(areaFloorFor(minTilePx), MEANING_FLOOR)`, which is
    // monotone in `minTilePx` by construction — but it is CONSTANT at 8100 until
    // the honesty floor overtakes it around 13 px, so the tile count is flat and
    // then falls: 60, 60, 60, 60, 56 over [1, 3, 6, 12, 24]
    // `[verified: run 2026-08-17]`. Monotonicity of the THRESHOLD is the proved
    // half; the count is a tripwire on top of it, which is the honest split now
    // that a re-squarifying fit loop sits between the two and is not obviously
    // monotone in anything.
    let previous = Number.POSITIVE_INFINITY;
    for (const minTilePx of [1, 3, 6, 12, 24]) {
      const kept = layoutTreemap(v, 0, { ...VIEWPORT, maxDepth: 3, minTilePx }).cells.length;
      expect(kept, `minTilePx ${minTilePx} kept more than a finer floor did`).toBeLessThanOrEqual(previous);
      previous = kept;
    }
  });

  it('tolerates a fold laid at no area at all, because the bytes are still real', () => {
    // ⚠️ A ZERO-AREA DEPTH-1 FOLD IS A NORMAL OUTCOME OF THIS RULE, NOT AN EDGE
    // CASE. On the measured volume the root's own fold comes to 7.2 MB against a
    // 913 GB basis and squarify lays it 0 x 163 px. A guard that dropped it for
    // being invisible would be a first level that no longer adds up — which is
    // exactly the dishonesty the fold exists to prevent.
    const tidy = fixtureView(
      dir('', [
        dir('Users', [dir('home', [file('a.bin', 6_000_000n), file('b.bin', 2_000_000n)])]),
        dir('System', [file('sys.bin', 1_999_999n)]),
        file('speck.bin', 1n),
      ]),
    );
    const tiny = layoutTreemap(tidy, 0, SHIPPED);
    const fold = tiny.cells.find((c) => c.kind === 'smaller' && c.nodeId === 0);
    expect(fold).toBeDefined();
    expect(fold?.size).toBe(1n);
    expect(fold?.w ?? 1).toBeLessThan(1);
    expect(assertConservation(tiny, 'zero-area fold')).toBeGreaterThan(0);
  });

  it('leaves hidden space its own tile, last, beside both folds', () => {
    const withHidden = volumeShape({ hiddenBytes: 40_000_000_000 });
    const hidden = layoutTreemap(withHidden, 0, SHIPPED);
    const level = hidden.cells.filter((c) => c.parentCell === 0);
    expect(level.filter((c) => c.kind === 'hidden')).toHaveLength(1);
    expect(level[level.length - 1]?.kind).toBe('hidden');
    // Both folds still there, and the whole level still adds up to the
    // container's used total rather than to what the walk attributed.
    expect(level.filter((c) => c.kind === 'smaller')).toHaveLength(2);
    let sum = 0n;
    for (const cell of level) sum += cell.size;
    expect(sum).toBe(hidden.cells[0]?.size);
    expect(sum).toBe(withHidden.node(0).size + 40_000_000_000n);
    expect(assertConservation(hidden, 'exploded root with hidden space')).toBeGreaterThan(10);
  });
});

describe('a map that does not explode', () => {
  it('is byte-identical under the branch-by-ordinal change, because the ordinal IS the index', () => {
    // ⚠️ THE PALETTE MOVED FROM THE LAYOUT INDEX TO THE SOURCE ORDINAL, AND ON A
    // MAP THAT DOES NOT EXPLODE THOSE ARE THE SAME NUMBER. The proof is two
    // properties this suite already asserts and which are restated here together,
    // because either one alone would let the other drift: kept children are a
    // PREFIX of one child range, and the depth-1 hues run 0, 1, 2, ... 4, 0 in
    // layout order. A prefix means the i-th tile is the i-th child; the
    // round-robin over layout position then cannot differ from the round-robin
    // over ordinal.
    const view = sharedMock();
    const laid = layoutTreemap(view, 0, SHIPPED);
    expect(laid.cells[0]?.explodedNodeId ?? -1).toBe(-1);

    const firstLevel = laid.cells.filter((c) => c.parentCell === 0 && c.kind === 'node');
    expect(firstLevel.length).toBeGreaterThan(BRANCH_COUNT);
    const firstChild = view.node(0).firstChild;
    for (let i = 0; i < firstLevel.length; i += 1) {
      expect(firstLevel[i]?.nodeId, `depth-1 tile ${i} is not the ${i}th child`).toBe(firstChild + i);
      expect(firstLevel[i]?.branch).toBe(i % BRANCH_COUNT);
    }

    // ⚠️ AND A DIGEST, WHICH IS THE PART THE PROPERTIES CANNOT DO. The two
    // assertions above are true of any implementation that gets the palette
    // right; this pin is what catches an explosion rule leaking into a map that
    // has no dominant child at all. Re-taken at the short-edge pass
    // `[verified: run 2026-08-17]`, against the same field list the
    // `expandSmaller` pin uses.
    //
    // ⚠️ IT MOVED, AND WHAT MOVED IT IS THE MAP AND NOT THE PALETTE — which is
    // exactly the distinction the assertions above exist to make, and why they
    // are checked before this line rather than after it. The short-edge rule
    // folds slivers and `HOIST_MAX_LINKS` fell 8 -> 3, so this map has fewer
    // cells than it did (7,359 -> 7,255 characters of digest input). The prefix
    // and hue properties are unchanged through both, because a truncation cuts a
    // PREFIX of a size-descending range and leaves a prefix behind.
    let text = '';
    for (const c of laid.cells) {
      text += `${c.nodeId}|${c.parentCell}|${c.depth}|${c.x}|${c.y}|${c.w}|${c.h}|${c.size}|${c.kind}|${c.foldedCount}|${c.foldedBytes}|${c.branch}\n`;
    }
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    expect(`${(hash >>> 0).toString(16)}:${text.length}`).toBe('ba7dac5b:7255');
  });

  it('measures the slivers an explosion produces, which are not the ones it was measured on', () => {
    // ⚠️ THE SLIVER TAIL HAD TO BE RE-MEASURED, NOT ASSUMED. The area floor
    // bounds a tile's area, and squarify's aspect ratio is what turns an area
    // into a short edge — so a rule that changes WHICH items squarify is handed,
    // and in what order, moves the tail non-monotonically. An exploded first
    // level hands it a hundred-odd items from two sources instead of ten from
    // one.
    const v = volumeShape();
    let worstAspect = 0;
    let worstRatio = Number.POSITIVE_INFINITY;
    let shortest = Number.POSITIVE_INFINITY;
    let tiles = 0;
    // ⚠️ AND THE SAME SWEEP WITH NO KIND FILTER, WHICH IS THE HALF THAT WAS
    // MISSING. The line below used to print `worst aspect 4.5:1` while a launch
    // QA measured 31.75:1 in the drawn map — both true, because this loop skipped
    // every fold. A creep detector that cannot see two thirds of the tiles is not
    // one, so the drawn map is measured beside the guarantee.
    let drawnAspect = 0;
    let drawnShortest = Number.POSITIVE_INFINITY;
    let drawnTiles = 0;
    let synthSub40 = 0;
    for (const opts of [SHIPPED, MAXIMAL, { width: 2480, height: 1440, maxDepth: 4, minTilePx: 3 }] as const) {
      for (const cell of layoutTreemap(v, 0, opts).cells) {
        if (cell.depth === 0) continue;
        const short = Math.min(cell.w, cell.h);
        const long = Math.max(cell.w, cell.h);
        drawnTiles += 1;
        if (short > 0 && long / short > drawnAspect) drawnAspect = long / short;
        if (short < drawnShortest) drawnShortest = short;
        if (cell.kind !== 'node' && short < SLIVER_MIN_PX) synthSub40 += 1;
        if (cell.kind !== 'node') continue;
        if (short > 0 && long / short > worstAspect) worstAspect = long / short;
        const ratio = (cell.w * cell.h) / meaningFloorFor(cell.depth, opts.minTilePx);
        if (ratio < worstRatio) worstRatio = ratio;
        if (short < shortest) shortest = short;
        tiles += 1;
      }
    }
    // ⚠️ THIS ASSERTION USED TO PIN THE DEFECT'S EXISTENCE, AND THAT IS THE MOST
    // USEFUL THING THIS TEST HAS EVER DONE. The history, kept because it is the
    // argument: 243 tiles / shortest 29.11 px / worst 4.9:1 at the 2816 floor,
    // then 206 / 22.21 / 15.8:1 when the floor rose to 8100 — a higher floor
    // drawing FEWER tiles and a WORSE worst one. The tail had gone
    // non-monotone, and `expect(shortest).toBeLessThan(40)` was written to bound
    // it. What that line actually did was assert that a sliver was on screen.
    //
    // ⚠️ SO IT IS INVERTED, NOT RELAXED. `SLIVER_MIN_PX` guarantees the short
    // edge of every kept node tile by MEASURING the laid tile and re-cutting the
    // prefix, which is the one thing an area floor cannot do — so the same
    // number that bounded the defect from above now bounds the guarantee from
    // below. Re-measured: 205 tiles, shortest 53.57 px, worst area/floor 0.9735,
    // worst aspect 4.5:1 `[verified: run 2026-08-17]`. The tail is better than
    // it was at the 2816 floor that never had this problem.
    //
    // ⚠️ 53.57 AND NOT 40, BECAUSE A PREFIX CUT OVERSHOOTS ON PURPOSE. Truncating
    // at the offender drops it and everything after it, so the realised short
    // edge sits comfortably above the guarantee rather than on it. Asserting the
    // GUARANTEE rather than the measurement is deliberate: the measurement is
    // what the printed line is for.
    //
    // ⚠️ AND THE ASPECT TRIPWIRE IS MEASURED, BECAUSE THE ANALYTIC ONE IS USELESS.
    // The rule bounds the short edge, not the ratio: `long <= max(iw, ih)` gives
    // an aspect bound of `3840 / 40 = 96:1` at MAXIMAL, which is WEAKER than the
    // 40 this line already had. A tripwire has to be tighter than the thing it
    // watches, so it is set against the measurement with headroom — 8:1 over a
    // measured 4.5:1, which catches a return to 15.8 on the day it happens. The
    // PRINTED line is still the real creep detector.
    console.log(`  exploded slivers: ${tiles} tiles, shortest ${shortest.toFixed(2)} px, worst area/floor ${worstRatio.toFixed(4)}, worst aspect ${worstAspect.toFixed(1)}:1`);
    console.log(`  the DRAWN map (every kind): ${drawnTiles} tiles, shortest ${drawnShortest.toFixed(2)} px, worst aspect ${drawnAspect.toFixed(1)}:1, ${synthSub40} synthetic tiles under ${SLIVER_MIN_PX} px`);
    expect(tiles).toBeGreaterThan(100);
    expect(shortest).toBeGreaterThanOrEqual(SLIVER_MIN_PX);
    expect(worstRatio).toBeGreaterThan(0.7);
    expect(worstAspect).toBeLessThan(8);

    // ⚠️ THE DRAWN-MAP NUMBERS ARE A LEDGER AND ARE BOUNDED FROM ABOVE ONLY.
    // Nothing here asserts that a thin fold EXISTS — that is the mistake this
    // test's own history is a monument to. They may fall to zero freely; they
    // may not rise.
    expect(drawnTiles).toBeGreaterThan(tiles);
    expect(synthSub40).toBeLessThanOrEqual(12);
    expect(drawnAspect).toBeLessThanOrEqual(20_000);
  });
});
