/**
 * renderer-inspector.test.ts — the panel's arithmetic, without a panel.
 *
 * ⚠️ NO DOM IN THIS SUITE, AND THAT IS A CONSTRAINT ON THE CODE RATHER THAN ON
 * THE TEST — `renderer-chart.test.ts` makes the same argument at more length.
 * `vitest.config.ts` sets no environment, so there is no jsdom; everything
 * checked here is an ordinary function over numbers and strings, and everything
 * that is NOT is element writing, which a test could only re-implement.
 *
 * What that leaves uncovered, said plainly rather than left to be assumed: that
 * the right element receives each of these answers, that the badge strip is
 * hidden when no badge applies, and that the roving cursor lands where the rows
 * say it does. Those are the M7 pass and a launched window.
 *
 * The tables below are hand-built cells rather than a captured `TreemapWire`,
 * because the cases worth checking are the ones a real map does not usually
 * produce: a parent with no children, a depth slice that has been cut short, a
 * directory with more children than the row pool holds.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
// ⚠️ THE RULE ITSELF, NOT A STUB OF IT. `badgeRegenerates` is a deletion-safety
// surface and `renderer-risk.test.ts` set the precedent for the confirm sheet's
// half of the same claim: a stub pins the plumbing and leaves the engine's table
// free to drift under it, which on this claim means the day somebody moves a row
// nothing goes red.
import { formatBytes as engineFormatBytes, regenerates } from '@driveshark/engine';

// The composer the rail imports rather than respelling. Checked here as the
// inspector's contract with it — `app-scan-service.test.ts` owns its own table.
//
// ⚠️ `SEPARATOR` COMES FROM HERE NOW AND USED TO COME FROM THE VIEW. It was
// declared in `views/inspector.ts` — the fourth spelling of one character — and
// the block below this file's `packStats` tests compared the view's copy against
// this module's SOURCE TEXT, gotcha 12's instrument pointed at a constant. The
// export made the drift impossible rather than observable, so the mirror test is
// gone and this import is what replaced it. `renderer-copy.test.ts` owns the
// guard that no view declares one again.
import { SEPARATOR, deniedFoldersLine, foldTitle } from '../src/renderer/lib/scan-copy.js';
// The badge's word. `BADGE_KINDS` names the key and the view's pool reads
// `PANEL[kind].text`, so this module is the one place any of the three is spelled.
import { PANEL, percentLine } from '../src/renderer/lib/speech.js';
import {
  ACTION_LABELS,
  AGG_HIDDEN,
  AGG_ITEMS,
  AGG_LENGTH,
  AGG_TOTAL,
  BADGE_KINDS,
  STAT_CLAUSES,
  badgeFolder,
  badgeRegenerates,
  alphaToken,
  badgeUnreadable,
  barAlpha,
  barWidth,
  branchToken,
  canActOn,
  childFlags,
  closedNote,
  detailsAreFor,
  foldNote,
  hasExplodedRoot,
  headerSizeParts,
  headerSpoken,
  insideLabel,
  itemCountLine,
  listBasisLine,
  packStats,
  pathDisplay,
  percentOf,
  resolveSubject,
  rootCellOf,
  rootRowBasis,
  rootSubjectBytes,
  rootSubjectId,
  rootSubjectName,
  rowRerootTarget,
  rowTypeWord,
  scanChildren,
  spokenHidden,
  useWireList,
  type CellLike,
  type InspectorDeps,
  type RootFacts,
} from '../src/renderer/views/inspector.js';

const TOKENS_CSS = join(
  dirname(fileURLToPath(import.meta.url)),
  '../src/renderer/styles/tokens.css',
);

/** The view itself, read as source text. See the wiring suite at the foot of this file. */
const INSPECTOR_TS = join(
  dirname(fileURLToPath(import.meta.url)),
  '../src/renderer/views/inspector.ts',
);


// ⚠️ `SCAN_COPY_TS` IS GONE WITH THE TEST THAT READ IT. It pointed at
// `lib/scan-copy.ts` so the separator this view declared could be compared with
// the one that file declared, as SOURCE TEXT. The view imports the character
// now, so there is nothing to compare — see the block above `packStats` below.

// --- helpers ----------------------------------------------------------------

/** One tile, in the only four fields the pure half reads. */
function cell(
  parentCell: number,
  depth: number,
  kind: CellLike['kind'] = 'node',
  foldedCount = 0,
): CellLike {
  return { parentCell, depth, kind, foldedCount };
}

/**
 * A map: the root cell, `n` children of it, and nothing deeper.
 *
 * Depth-major with one parent's children contiguous, exactly as
 * `TreemapWire.cells` promises — `depthOffsets` is `[0, 1, 1 + n]`, one entry
 * per level plus the final length.
 */
function flatMap(n: number): { cells: CellLike[]; depthOffsets: number[] } {
  const cells = [cell(-1, 0)];
  for (let i = 0; i < n; i += 1) cells.push(cell(0, 1));
  return { cells, depthOffsets: [0, 1, 1 + n] };
}

function scan(
  cells: readonly CellLike[],
  depthOffsets: readonly number[],
  parent: number,
  room = 26,
): { indices: number[]; total: number; items: number; hidden: boolean } {
  const out = new Int32Array(room).fill(-1);
  const agg = new Int32Array(AGG_LENGTH);
  scanChildren(cells, depthOffsets, parent, out, agg);
  const total = agg[AGG_TOTAL] ?? 0;
  const written = total < room ? total : room;
  return {
    indices: Array.from(out.slice(0, written)),
    total,
    items: agg[AGG_ITEMS] ?? 0,
    hidden: (agg[AGG_HIDDEN] ?? 0) === 1,
  };
}

// --- the child range --------------------------------------------------------

describe('scanChildren — which cells belong to a row', () => {
  it('finds the contiguous run of one depth that names this parent', () => {
    // Two parents at depth 1, each with children at depth 2. The panel's whole
    // affordability rests on this being a slice of an array it already holds.
    const cells = [
      cell(-1, 0), // 0 root
      cell(0, 1), // 1
      cell(0, 1), // 2
      cell(1, 2), // 3
      cell(1, 2), // 4
      cell(2, 2), // 5
    ];
    const offsets = [0, 1, 3, 6];

    expect(scan(cells, offsets, 1).indices).toEqual([3, 4]);
    expect(scan(cells, offsets, 2).indices).toEqual([5]);
    expect(scan(cells, offsets, 0).indices).toEqual([1, 2]);
  });

  it('answers nothing for a leaf, rather than the whole depth below it', () => {
    const cells = [cell(-1, 0), cell(0, 1), cell(0, 1), cell(2, 2)];
    const offsets = [0, 1, 3, 4];
    const found = scan(cells, offsets, 1);
    expect(found.indices).toEqual([]);
    expect(found.total).toBe(0);
    expect(found.items).toBe(0);
  });

  it('answers nothing for a parent that is not in the map at all', () => {
    const { cells, depthOffsets } = flatMap(3);
    expect(scan(cells, depthOffsets, 99).total).toBe(0);
    expect(scan(cells, depthOffsets, -1).total).toBe(0);
  });

  it('survives a depth slice the offsets do not describe', () => {
    // ⚠️ THESE CELLS ARRIVED OVER IPC AS JSON. A missing or short `depthOffsets`
    // is not a case that should crash the panel, and it is exactly the case a
    // binary search would answer confidently and wrongly.
    const { cells } = flatMap(3);
    expect(scan(cells, [], 0).total).toBe(0);
    expect(scan(cells, [0, 1, 999], 0).indices).toEqual([1, 2, 3]);
    expect(scan(cells, [0, 1, -4], 0).total).toBe(0);
  });

  it('scans rather than trusting contiguity, so a shuffled slice still answers', () => {
    // Contiguity is a layout invariant, not a wire guarantee. A scan cannot be
    // lied to; this is the case that would silently lose children otherwise.
    const cells = [cell(-1, 0), cell(0, 1), cell(0, 1), cell(2, 2), cell(1, 2), cell(2, 2)];
    const offsets = [0, 1, 3, 6];
    expect(scan(cells, offsets, 2).indices).toEqual([3, 5]);
  });
});

describe('scanChildren — the three totals', () => {
  it('counts a fold as everything it swallowed, and hidden space as nothing', () => {
    // ⚠️ THE HEADER'S "N items" IS THIS NUMBER. A fold stands for the children
    // it absorbed — saying "3 items" for a directory of 1,204 would be the
    // silent under-report the whole product exists not to make — and hidden
    // space is not a child of anything: it is what the walk could not attribute.
    const cells = [
      cell(-1, 0),
      cell(0, 1),
      cell(0, 1),
      cell(0, 1, 'smaller', 1201),
      cell(0, 1, 'hidden'),
    ];
    const offsets = [0, 1, 5];
    const found = scan(cells, offsets, 0);

    expect(found.total).toBe(4);
    expect(found.items).toBe(1203);
    expect(found.hidden).toBe(true);
  });

  it('reports a fold that swallowed nothing as a row without items', () => {
    // The engine emits a fold for a parent's own unattributed bytes even when no
    // child was folded away — a denied subtree, bytes lost to hardlink dedup.
    const cells = [cell(-1, 0), cell(0, 1, 'smaller', 0)];
    const found = scan(cells, [0, 1, 2], 0);
    expect(found.total).toBe(1);
    expect(found.items).toBe(0);
  });

  it('says there was no hidden tile when there was not', () => {
    const { cells, depthOffsets } = flatMap(2);
    expect(scan(cells, depthOffsets, 0).hidden).toBe(false);
  });
});

describe('scanChildren — more children than the pool holds', () => {
  /**
   * ⚠️ THE ROW POOL STOPS AT 26 CHILDREN AND THE COUNTS DO NOT.
   *
   * `MAX_ROWS` is 27 and the last slot belongs to the row that admits the list
   * was cut. So the buffer takes 26, and the totals keep counting — the header
   * says "40 items" and the overflow row says "14 more, not shown", and both
   * numbers come from here. A scan that stopped at the buffer's end would make
   * the panel under-report a directory by exactly the amount it did not draw.
   */
  it('fills the buffer, and still counts everything past it', () => {
    const { cells, depthOffsets } = flatMap(40);
    const found = scan(cells, depthOffsets, 0, 26);

    expect(found.indices).toHaveLength(26);
    expect(found.indices[0]).toBe(1);
    expect(found.indices[25]).toBe(26);
    expect(found.total).toBe(40);
    expect(found.items).toBe(40);
  });

  it('writes nothing past the buffer it was given', () => {
    const { cells, depthOffsets } = flatMap(40);
    const out = new Int32Array(26).fill(-1);
    const agg = new Int32Array(AGG_LENGTH);
    scanChildren(cells, depthOffsets, 0, out, agg);
    expect(out.every((value) => value >= 1 && value <= 26)).toBe(true);
  });

  it('lands exactly on the boundary without an off-by-one', () => {
    const { cells, depthOffsets } = flatMap(26);
    const found = scan(cells, depthOffsets, 0, 26);
    expect(found.indices).toHaveLength(26);
    expect(found.total).toBe(26);
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  THE `LARGEST INSIDE` SUITE IS DELETED, AND THIS NOTE IS WHAT IS LEFT OF  │
 * │  IT SO NOBODY PUTS IT BACK.                                               │
 * │                                                                          │
 * │  It asserted that the block's three rows were `scanChildren`'s first      │
 * │  three indices — which is exactly why the block went (design review,      │
 * │  finding 8): they were the first three rows of the tree directly above    │
 * │  them, same cells, same order, because the layout emits children          │
 * │  size-descending. ONE SIZE-SORTED LIST IS THE LARGEST-INSIDE LIST. The    │
 * │  ordering property the suite was really about is still held, one describe │
 * │  up, by `scanChildren`'s own tests.                                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

// --- the root ---------------------------------------------------------------

describe('rootCellOf', () => {
  it('finds the root the layout promises at index 0', () => {
    expect(rootCellOf([{ parentCell: -1, depth: 0 }, { parentCell: 0, depth: 1 }])).toBe(0);
  });

  it('refuses anything that is not one, rather than describing index 0 regardless', () => {
    // ⚠️ THE FAILURE THIS PREVENTS DOES NOT ANNOUNCE ITSELF: a panel that took
    // `cells[0]` on faith would show a real folder's children under the wrong
    // heading, with correct-looking numbers.
    expect(rootCellOf([])).toBe(-1);
    expect(rootCellOf([{ parentCell: 0, depth: 0 }])).toBe(-1);
    expect(rootCellOf([{ parentCell: -1, depth: 1 }])).toBe(-1);
  });
});

// --- the percentages --------------------------------------------------------

describe('percentOf — the guards, which are the whole point', () => {
  it('divides', () => {
    expect(percentOf(50, 200)).toBe(25);
    expect(percentOf(200, 200)).toBe(100);
  });

  it('answers 0 rather than a number that is not one', () => {
    // Everything downstream prints or speaks this. `Infinity percent of Library`
    // is a sentence, and it would be read aloud.
    expect(percentOf(1, 0)).toBe(0);
    expect(percentOf(1, -5)).toBe(0);
    expect(percentOf(Number.NaN, 100)).toBe(0);
    expect(percentOf(1, Number.NaN)).toBe(0);
    expect(percentOf(Number.POSITIVE_INFINITY, 100)).toBe(0);
    expect(percentOf(-1, 100)).toBe(0);
  });

  it('keeps a real but tiny share as a real but tiny number', () => {
    // The rounding decision belongs to `lib/speech.ts`, which says "less than 1
    // percent" rather than "0 percent". This must hand it something to round.
    expect(percentOf(4, 1000)).toBeCloseTo(0.4, 10);
  });
});

// --- the tokens -------------------------------------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS SUITE IS ASSERTED AGAINST `tokens.css` AS SOURCE TEXT, AND THE   │
 * │  REASON IS THAT ITS PREDECESSOR PASSED THROUGH A REAL, SHIPPING BUG.      │
 * │                                                                          │
 * │  `branchToken` used to build `--tm-branch-<b>-d<1..4>`, and the           │
 * │  design-review pass collapsed the ramp to `--tm-branch-<b>` and           │
 * │  `--tm-branch-<b>-leaf`, DELETING the four-step names from the            │
 * │  stylesheet. Every dot in the rail therefore resolved to nothing and fell │
 * │  through to the fold's grey. The old suite said                           │
 * │  `expect(branchToken(0, 1)).toBe('--tm-branch-0-d1')` — a string builder   │
 * │  checked against a copy of the string it builds, which cannot fail        │
 * │  whatever the stylesheet says.                                            │
 * │                                                                          │
 * │  So the assertions below are about the CONTRACT rather than the spelling: │
 * │  every name this function can produce is declared in `tokens.css`, and    │
 * │  the retired shape is declared nowhere. Rename the tokens and this goes   │
 * │  red; rename them in both places and it stays green, which is the point.  │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('branchToken — against the stylesheet, not against itself', () => {
  const css = readFileSync(TOKENS_CSS, 'utf8');

  /** Every `--tm-branch-*` custom property the stylesheet DECLARES (`--x: value`). */
  const declared = new Set(
    Array.from(css.matchAll(/^\s*(--tm-branch-[a-z0-9-]+)\s*:/gm), (m) => m[1] ?? ''),
  );

  it('finds the ramp in the stylesheet at all, so a bad path cannot pass this file', () => {
    // Five hues, two steps. If this number moves, the ramp changed shape and
    // every assertion below is being asked a different question.
    expect(declared.size).toBe(10);
  });

  it('names a declared token for every branch, in both container and leaf', () => {
    for (let branch = 0; branch <= 4; branch += 1) {
      expect(declared.has(branchToken(branch, false))).toBe(true);
      expect(declared.has(branchToken(branch, true))).toBe(true);
    }
  });

  it('draws the distinction the stylesheet draws: a container, and a leaf', () => {
    // `tokens.css` in as many words: `--tm-branch-<b>` is "A CONTAINER. A tile
    // with children drawn inside it"; `--tm-branch-<b>-leaf` is "A LEAF. A tile
    // that is the end of the road here — a file, or a folder the map chose not
    // to open." That is `childFlags`'s answer, inverted.
    expect(branchToken(0, false)).toBe('--tm-branch-0');
    expect(branchToken(0, true)).toBe('--tm-branch-0-leaf');
    expect(branchToken(4, true)).toBe('--tm-branch-4-leaf');
  });

  it('never builds a name the retired four-step ramp used', () => {
    // The regression, stated from the other side. These are the names the bug
    // produced; none of them is in the stylesheet any more, and nothing this
    // function can be handed may produce one.
    for (let branch = 0; branch <= 4; branch += 1) {
      for (const isLeaf of [false, true]) {
        expect(branchToken(branch, isLeaf)).not.toMatch(/-d\d$/);
      }
      for (let step = 1; step <= 4; step += 1) {
        expect(declared.has(`--tm-branch-${branch}-d${step}`)).toBe(false);
      }
    }
  });

  it('says nothing for a branch the palette does not have', () => {
    // `-1` is the root cell and every synthetic tile: they have their own
    // colours, and taking one from the ramp would put a folder's hue on the
    // fold — the one row that must never look like a directory.
    expect(branchToken(-1, false)).toBe('');
    expect(branchToken(5, false)).toBe('');
    expect(branchToken(1.5, true)).toBe('');
    expect(branchToken(Number.NaN, true)).toBe('');
  });
});

/* ⚠️⚠️ THREE DESCRIBES WERE HERE AND THE KIND-REMOVAL PASS TOOK ALL THREE.
   Recorded rather than silently dropped, because two of them were the closing
   instruments of a `docs/tasks.md` item and the third's absence changes what
   this file exports-tests.

   `kindToken` — the `--tm-kind-<class>` token name, and the forward-compatible
   empty answer for a class the stylesheet does not declare.

   `kindAlpha` — item 11, closed by DELETION rather than by a test: the rail had
   floored a Kind fill at 0.35 while the tile floored at 0.25, so two surfaces
   drew one datum two ways; the rail then adopted the tile's formula by importing
   `views/treemap.ts`'s exported `kindAlpha`, and the last assertion in the block
   forbade this file from re-copying it. The item's SUBJECT is gone, so the item
   is closed a second time and the cross-view import with it — the surviving
   guard is in `rowTypeWord`'s block, which asserts this view imports nothing
   from `./treemap.js` at all.

   `withAlpha` — a SECOND, byte-identical copy of `lib/rects.ts`'s function,
   declared in `views/inspector.ts` and read by exactly one caller: the Kind
   branch of `fillFor`, compositing a class colour at its byte share. With that
   branch gone it had no production reader, and a tested export with none is the
   dead code gotcha 12 is about, one door along. `lib/rects.ts` keeps its copy
   and `renderer-treemap.test.ts` keeps testing it.

   Restoration is one revert of one commit — `docs/briefs/kind-removal-context.md`. */

// --- the badges -------------------------------------------------------------

describe('the three badges', () => {
  it('says folder when the map drew children under it', () => {
    expect(badgeFolder('node', true, null)).toBe(true);
    expect(badgeFolder('node', false, null)).toBe(false);
  });

  it('believes tree:details over the map, in both directions', () => {
    // ⚠️ THE ONE AUTHORITATIVE SOURCE WINS. The scanner read the flag; the map
    // only knows what it drew. A package that was walked into is a directory
    // whether or not anything inside it survived the pixel floor, and a folder
    // at the deepest drawn level has no child tiles to prove it is one.
    expect(badgeFolder('node', false, true)).toBe(true);
    expect(badgeFolder('node', true, false)).toBe(false);
  });

  it('is never claimed for a synthetic tile', () => {
    // A fold is a bucket and hidden space is a residual. Neither is a folder,
    // and neither can be opened.
    expect(badgeFolder('smaller', true, true)).toBe(false);
    expect(badgeFolder('hidden', true, true)).toBe(false);
  });

  it('says unreadable for hidden space and for nothing else', () => {
    expect(badgeUnreadable('hidden')).toBe(true);
    expect(badgeUnreadable('node')).toBe(false);
    expect(badgeUnreadable('smaller')).toBe(false);
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ A DELETION-SAFETY SURFACE, AND THE GAP THE KIND-REMOVAL MAP FOUND.  │
 * │                                                                           │
 * │  `badgeRegenerates` read `CellWire.kindClass === 'cache'` — the COLOUR    │
 * │  MODE's field — so taking the mode's wire fields out blind would have     │
 * │  killed this badge and its spoken `regenerates` SILENTLY. Nothing in the  │
 * │  suite was looking: the badge/chip pairing test in                        │
 * │  `renderer-styles.test.ts` compares CSS TOKEN NAMES, `PANEL.regenerates`  │
 * │  is a string table that never asks who reads it, and the fourteen-step    │
 * │  VoiceOver script checks the FDA band's two button names rather than      │
 * │  this. Three green instruments, none of them pointed here.                │
 * │                                                                           │
 * │  Ruling K3 re-sources the badge from the engine's `regenerates(name,      │
 * │  isDir)` — the confirm sheet's own rule — and this block is the test that │
 * │  was missing. It is driven with the ENGINE'S OWN RULE rather than a stub, │
 * │  on `renderer-risk.test.ts`'s precedent: a stub pins the plumbing and     │
 * │  leaves the table free to drift under it.                                 │
 * │                                                                           │
 * │  ⚠️ WHAT IT DOES NOT COVER, said rather than assumed: that the badge      │
 * │  ELEMENT is shown. There is no DOM in this suite. The two source-text     │
 * │  assertions at the end are the nearest reachable thing, and they are what │
 * │  answers gotcha 17's sixth shape — an instrument that never looks where   │
 * │  the defect would be. Every table case below passes with the badge        │
 * │  entirely unwired.                                                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the regenerates badge, re-sourced from the engine rule', () => {
  it('says regenerates for a directory the engine says comes back', () => {
    expect(badgeRegenerates('node', 'Caches', true, regenerates)).toBe(true);
    expect(badgeRegenerates('node', 'node_modules', true, regenerates)).toBe(true);
    expect(badgeRegenerates('node', 'DerivedData', true, regenerates)).toBe(true);
  });

  it('says regenerates for a file the engine says comes back', () => {
    // The badge is not a folder claim. `badgeFolder` is the folder claim; this
    // one answers "if this goes, does it come back", which a build artefact
    // answers as readily as a cache directory.
    expect(badgeRegenerates('node', 'build.log', false, regenerates)).toBe(true);
    expect(badgeRegenerates('node', 'main.o', false, regenerates)).toBe(true);
  });

  it('says nothing for anything else, which is the negative half', () => {
    // Without this, a function that always answered `true` would pass every
    // assertion above.
    expect(badgeRegenerates('node', 'Documents', true, regenerates)).toBe(false);
    expect(badgeRegenerates('node', 'holiday.mov', false, regenerates)).toBe(false);
    expect(badgeRegenerates('node', 'thesis.pdf', false, regenerates)).toBe(false);
  });

  it('never promises a repository comes back', () => {
    // ⚠️ THE ONE ROW THE TABLE IS ONE TABLE FOR. `lib/risk.ts`: the obvious
    // reading of "special directories that classify their subtree" puts `.git`
    // beside `Caches`, and the confirm sheet would then tell somebody their
    // repository will come back. It classifies as `code`. This badge is the
    // SECOND surface making that promise and is held to the same row — which is
    // the whole point of asking one rule rather than inferring a second answer.
    expect(badgeRegenerates('node', '.git', true, regenerates)).toBe(false);
  });

  it('passes `isDir` through rather than assuming it', () => {
    // The special-directory table is consulted ONLY for a directory, so a file
    // called `Caches` is not a cache. A wiring that hardcoded `true` — or that
    // dropped the argument — would pass every assertion above.
    expect(badgeRegenerates('node', 'Caches', false, regenerates)).toBe(false);
  });

  it('is never claimed for a synthetic tile', () => {
    // A fold is a bucket and hidden space is a residual: neither is a node,
    // neither can be trashed, and neither can be told it comes back. Their names
    // are composed copy rather than anything on somebody's disk.
    expect(badgeRegenerates('smaller', 'Caches', true, regenerates)).toBe(false);
    expect(badgeRegenerates('hidden', 'Caches', true, regenerates)).toBe(false);
  });

  it('is SILENT when the rule was never injected, never confidently wrong', () => {
    // ⚠️ THE DIRECTION MATTERS MORE THAN THE VALUE. A missing badge UNDERSTATES
    // how recoverable a deletion is; the opposite — telling somebody a folder
    // comes back when nothing knows that — is the sentence this product must
    // never print. `views/confirm.ts` made the identical trade for the identical
    // reason: `main.ts` is orchestrator-owned, so the dep is optional.
    expect(badgeRegenerates('node', 'Caches', true, undefined)).toBe(false);
  });

  it('takes the engine rule at the type the engine exports it at', () => {
    // ⚠️ A COMPILE-TIME ASSERTION WEARING A TEST'S CLOTHES, and it makes the
    // half a source-text grep cannot: `toContain('regenerates?: RegeneratesRule')`
    // passes against a dep declared at the WRONG signature, and main's one-line
    // injection would then be the thing that goes red — in a file no agent on
    // this pass may edit. `tsc` is what reads this line (`npm run typecheck -w
    // packages/app` covers `test/**`); vitest only proves it is reachable.
    const deps: Pick<InspectorDeps, 'regenerates'> = { regenerates };
    expect(deps.regenerates).toBe(regenerates);
  });

  it('is asked by the painter, with the rule main injects', () => {
    // ⚠️ THE ASSERTION THE TABLE CASES CANNOT MAKE, AND THE ONE WHOSE ABSENCE
    // IS THE DEFECT THIS SUITE EXISTS FOR: all seven above pass with the badge
    // painted from nothing at all.
    const source = readFileSync(INSPECTOR_TS, 'utf8');
    expect(source).toContain('regenerates?: RegeneratesRule;');
    expect(source).toContain('const regeneratesRule = deps.regenerates;');
    expect(source).toContain(
      'badgeRegenerates(head.kind, head.name, head.isDir, regeneratesRule)',
    );
  });

  it('reads the name and the flag off the subject, not the retired wire field', () => {
    // The negative half of the re-source. `head.kindClass` was the badge's
    // source until ruling K3; a view still reading it would not compile against
    // today's wire, and WOULD compile again the moment somebody re-added the
    // field — which is exactly the silent reopening this asserts against.
    //
    // ⚠️ THE BODY RATHER THAN THE FILE, AND THE FIRST SPELLING OF THIS TEST GOT
    // IT WRONG: a whole-file `not.toContain("kindClass === 'cache'")` went red
    // against the function's own DOC COMMENT, which quotes the retired
    // expression in order to explain what replaced it. An assertion a history
    // note can trip is an assertion that punishes recording the history.
    const source = readFileSync(INSPECTOR_TS, 'utf8');
    expect(source).toContain('head.isDir = cell?.isDir ?? false;');
    expect(source).not.toMatch(/head\.kindClass/);

    const from = source.indexOf('export function badgeRegenerates(');
    expect(from, 'badgeRegenerates is gone — this test is measuring nothing').toBeGreaterThan(0);
    const body = source.slice(from, source.indexOf('\n}', from));
    expect(body).toContain('return rule(name, isDir);');
    expect(body).not.toContain('kindClass');
  });
});

// --- what a listener is told about the shortfall ----------------------------

/**
 * ⚠️ THE ONLY PERSISTENT TRACE A SCREEN-READER USER HAS OF THE PRODUCT'S
 * CENTRAL CLAIM, AND UNTIL THIS FUNCTION IT WAS A NUMBER WITH NO CAUSE.
 *
 * The hidden tile draws `3 folders unreadable` and `Grant access`, and clicking
 * it opens System Settings. The canvas is `role="img"` whose tiles publish
 * nothing (ruling 9), so none of that reaches a listener: past the one-shot
 * sentence at scan end, all they had was `hidden space, 12.3 gigabytes, 4
 * percent of Macintosh HD`. These are the golden strings for the clause that
 * fixes it — and for the two ways it is allowed to say nothing.
 */
describe('the hidden row says why', () => {
  const BYTES = 12_300_000_000;

  it('puts the cause between the name and the size', () => {
    // The type-word slot — `Users, folder, 128.5 gigabytes, …` — so
    // docs/accessibility.md's row shape stays true of every row, the size and
    // the share land where a listener sweeping the list expects them, and the
    // cause arrives before the numbers it explains.
    expect(spokenHidden(BYTES, 4.1, 'Macintosh HD', 3)).toBe(
      'hidden space, 3 folders unreadable, 12.3 gigabytes, 4 percent of Macintosh HD',
    );
  });

  it('says the composer words rather than a second spelling of them', () => {
    // The tile paints `deniedFoldersLine` and so does this. `lib/scan-copy.ts`
    // is one vocabulary across the surfaces that describe this rectangle, and
    // the whole value of it is that a view does not get another opinion — so
    // this asserts the reuse rather than re-stating the string.
    for (const n of [1, 2, 3, 42, 1204]) {
      expect(spokenHidden(BYTES, 4.1, 'Macintosh HD', n)).toContain(deniedFoldersLine(n));
    }
  });

  it('gets the singular from the composer, at the count that is common', () => {
    // One refused folder is the ordinary shape of a shortfall, not an exotic
    // one, and `1 folders unreadable` is the kind of thing that makes a
    // synthesised voice sound like a form letter.
    expect(spokenHidden(BYTES, 4.1, 'Macintosh HD', 1)).toBe(
      'hidden space, 1 folder unreadable, 12.3 gigabytes, 4 percent of Macintosh HD',
    );
  });

  it('groups a large count, because a refused Library is thousands of folders', () => {
    expect(spokenHidden(BYTES, 4.1, 'Macintosh HD', 1204)).toBe(
      'hidden space, 1,204 folders unreadable, 12.3 gigabytes, 4 percent of Macintosh HD',
    );
  });

  /**
   * ⚠️ THE ZERO CASE IS THE ONE THAT MATTERS MOST, AND SAYING LESS IS THE
   * ANSWER.
   *
   * Hidden space with no refusal behind it is a DIFFERENT FACT — hardlink
   * dedup, the disclosed APFS clone imprecision, a writer racing the walk — and
   * a permission problem that did not happen is a claim this product cannot
   * afford to make by accident. The sentence falls back to exactly what it said
   * before the clause existed, which is also what the TILE prints there.
   */
  it('blames no permission when no directory was refused', () => {
    expect(spokenHidden(BYTES, 4.1, 'Macintosh HD', 0)).toBe(
      'hidden space, 12.3 gigabytes, 4 percent of Macintosh HD',
    );
  });

  it('treats a count that is not one as none, rather than as a cause', () => {
    // A wire field that arrived absent or corrupt must not be able to invent a
    // permission problem. `deniedFoldersLine` guards it; this pins that the row
    // inherits the guard rather than reimplementing it.
    for (const n of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(spokenHidden(BYTES, 4.1, 'Macintosh HD', n)).toBe(
        'hidden space, 12.3 gigabytes, 4 percent of Macintosh HD',
      );
    }
  });

  /**
   * ⚠️ ONE COMPOSER CLOSES A DIVERGENCE THE TWO WRITERS HAD AT EXACTLY ONE
   * VALUE.
   *
   * The engine's hidden tile went through `spokenRow`, which drops a `0
   * percent` share; the synthesised fallback went through `spoken`, which says
   * it. A map with a positive `hiddenBytes` over a zero-byte root reaches that
   * value, and the row would then have said two different sentences depending
   * on which wire field was populated.
   */
  it('drops a zero share, on whichever path built the row', () => {
    expect(spokenHidden(BYTES, 0, 'Macintosh HD', 3)).toBe(
      'hidden space, 3 folders unreadable, 12.3 gigabytes',
    );
  });

  it('drops the share when there is nothing to be a share of', () => {
    // A percentage of nothing in particular is a number the listener cannot
    // use, and the cause is a fact about the residual either way.
    expect(spokenHidden(BYTES, 4.1, '', 3)).toBe('hidden space, 3 folders unreadable, 12.3 gigabytes');
  });

  it('speaks the units rather than the symbols', () => {
    // The row is only ever heard. `GB` is read as "gee bee".
    expect(spokenHidden(BYTES, 4.1, 'Macintosh HD', 3)).not.toContain('GB');
    expect(spokenHidden(BYTES, 4.1, 'Macintosh HD', 3)).toContain('gigabytes');
  });
});

/**
 * ⚠️ WHY → REFUSES ON THAT ROW, PINNED AT THE PREDICATE IT CONSULTS.
 *
 * `descend` asks `hasChildren`, which reads `childFlags`. Hidden space is a
 * residual: nothing is drawn beneath it, so it is a leaf and → declines. That
 * is deliberate — admitting it would paint a header over zero rows, and the
 * panel publishes `aria-activedescendant` only while there is a row to name, so
 * a listener would land in a focused tree that announces nothing.
 *
 * The row itself is unaffected, and that is the half worth pinning: hidden
 * space is an ordinary member of the row pool the keyboard cursor walks, so it
 * is reachable by keyboard and always was. `scanChildren` counting it as a ROW
 * while not counting it as an ITEM is that property in the pure half.
 */
describe('hidden space is a row the cursor reaches and a leaf → declines', () => {
  it('is drawn with nothing beneath it, which is why → declines', () => {
    // Cell 1 is hidden space under the root; no cell names it as a parent.
    expect(Array.from(childFlags([{ parentCell: -1 }, { parentCell: 0 }]))[1]).toBe(0);
  });

  it('is still one of the rows the cursor walks', () => {
    const cells: CellLike[] = [
      { parentCell: -1, depth: 0, kind: 'node', foldedCount: 0 },
      { parentCell: 0, depth: 1, kind: 'node', foldedCount: 0 },
      { parentCell: 0, depth: 1, kind: 'hidden', foldedCount: 0 },
    ];
    const out = new Int32Array(8);
    const agg = new Int32Array(AGG_LENGTH);
    scanChildren(cells, [0, 1, 3], 0, out, agg);
    // Two rows, one item: it is a row without being a thing inside anything.
    expect(agg[AGG_TOTAL]).toBe(2);
    expect(agg[AGG_ITEMS]).toBe(1);
    expect(agg[AGG_HIDDEN]).toBe(1);
  });
});

// --- what the map says has something inside it ------------------------------

describe('childFlags', () => {
  it('marks a cell that has children drawn beneath it', () => {
    const flags = childFlags([{ parentCell: -1 }, { parentCell: 0 }, { parentCell: 1 }]);
    expect(Array.from(flags)).toEqual([1, 1, 0]);
  });

  /**
   * ⚠️ THE REGRESSION THIS FILE EXISTS TO HOLD, AND IT WAS SHIPPING.
   *
   * The flag used to be set only by children of `kind === 'node'`, so a
   * directory whose children ALL fell under the pixel floor — drawn with exactly
   * one `smaller objects` tile, which is the ordinary shape near the bottom of a
   * real map — was treated as a leaf: no `folder` badge, not spoken as a folder
   * in its parent's row, and → refused, while the tree directly beneath the
   * header listed the very fold row the descent was being denied.
   */
  it('counts a fold, because a fold only ever exists under a directory', () => {
    const flags = childFlags([{ parentCell: -1 }, { parentCell: 0 }, { parentCell: 1 }]);
    // cell 2 here stands for the fold under cell 1.
    expect(flags[1]).toBe(1);
  });

  it('counts hidden space, which sits under the volume root', () => {
    expect(Array.from(childFlags([{ parentCell: -1 }, { parentCell: 0 }]))).toEqual([1, 0]);
  });

  it('ignores a parent index the map does not have', () => {
    // These cells arrived over IPC as JSON. A `parentCell` past the end is a
    // wrong answer, not a crash.
    expect(Array.from(childFlags([{ parentCell: 9 }, { parentCell: -4 }]))).toEqual([0, 0]);
  });

  it('answers an empty map with an empty array rather than throwing', () => {
    expect(childFlags([])).toHaveLength(0);
  });
});

// --- which cell the rail is about -------------------------------------------

/**
 * ⚠️ THE PRECEDENCE IS A DATA-SAFETY SURFACE SINCE THE RAIL GREW BUTTONS.
 * `Add to bin` acts on whatever this returns, so every line of the table below
 * is also a statement about which node a click would stage.
 */
describe('resolveSubject — the four candidates, in order', () => {
  it('gives the keyboard an outright win while the tree holds DOM focus', () => {
    // `aria-activedescendant` may only name a row that is rendered: a pointer
    // resting on the map must not hold the panel on a page the keyboard user's
    // focused row is not in.
    expect(resolveSubject(7, 3, 5, 0, true)).toBe(3);
    // …but only when the keyboard HAS a cursor.
    expect(resolveSubject(7, -1, 5, 0, true)).toBe(7);
  });

  it('lets the pointer win over the keyboard while it has a subject', () => {
    // Ruling 2: `hoverId ?? focusId`, the panel's half of the two-cursors rule.
    expect(resolveSubject(7, 3, 5, 0, false)).toBe(7);
  });

  it('shows the keyboard cursor through when the pointer leaves', () => {
    expect(resolveSubject(-1, 3, 5, 0, false)).toBe(3);
  });

  it('falls back to the LAST pointer subject before the root (decision D4)', () => {
    // The walk from the map to the buttons at the foot of the rail crosses
    // "nothing under the pointer". Without this link the subject would become
    // the zoom root somewhere on that journey, and the button the user is
    // reaching for would act on it.
    expect(resolveSubject(-1, -1, 5, 0, false)).toBe(5);
  });

  it('falls back to the root only when nothing else is claiming it', () => {
    expect(resolveSubject(-1, -1, -1, 0, false)).toBe(0);
  });

  it('answers -1 for a map that carries no root cell, rather than index 0', () => {
    // `rootCellOf`'s refusal, carried through: a panel that fell back to `0`
    // would describe whatever happened to sit there.
    expect(resolveSubject(-1, -1, -1, -1, false)).toBe(-1);
  });

  it('treats the root cell as a real subject when the pointer is on it', () => {
    // `0` is a legitimate answer, not an absence — the sentinel is `-1`.
    expect(resolveSubject(0, 3, 5, 0, false)).toBe(0);
  });
});

// --- the header's two strings, which used to be one -------------------------

describe('the size line and the item count, split', () => {
  /** What the two spans put together read as, which is what an eye sees. */
  function joined(bytes: number): string {
    const { figure, unit } = headerSizeParts(bytes);
    return unit === '' ? figure : `${figure} ${unit}`;
  }

  it('gives the centrepiece the bytes and nothing else', () => {
    // ⚠️ THE 34px FIGURE IS A NUMBER, NOT A SENTENCE. `12.4 GB · 84 items` set
    // at that size wraps, changes width as the count changes, and buries the
    // one number the panel exists to show.
    expect(joined(86_200_000_000)).toBe('86.2 GB');
    expect(joined(0)).toBe('0 bytes');
  });

  it('ranks the figure over its unit, which is finding 8', () => {
    // Two letters at 34px carry about a third of the headline's ink for a token
    // every reader knows before they read it. `.inspector__unit` sets the second
    // half at 0.6em with normal tracking; this is the split that makes that
    // possible at all. ⚠️ THE `em` IS WHY THIS TEST DID NOT MOVE WHEN THE
    // HEADLINE DID: the style-reference pass took the figure 30 → 34 and the
    // unit went 18 → 20.4 as a consequence, not as a second edit.
    expect(headerSizeParts(738_700_000_000)).toEqual({ figure: '738.7', unit: 'GB' });
    expect(headerSizeParts(0)).toEqual({ figure: '0', unit: 'bytes' });
    expect(headerSizeParts(1)).toEqual({ figure: '1', unit: 'byte' });
  });

  it('cuts at the LAST space, because the figure can contain everything else', () => {
    // ⚠️ `formatBytes` groups in threes, keeps one decimal from MB up, and
    // prints a leading minus rather than clamping — a negative residual is a
    // double-count bug and the whole product rests on it being visible. So the
    // figure half can hold commas, a point and a sign, and the last space is
    // the one separator that cannot be inside either half.
    expect(headerSizeParts(1_009)).toEqual({ figure: '1,009', unit: 'bytes' });
    expect(headerSizeParts(-4_200_000_000)).toEqual({ figure: '-4.2', unit: 'GB' });
    expect(headerSizeParts(-1_009)).toEqual({ figure: '-1,009', unit: 'bytes' });
  });

  it('loses nothing: the two halves rejoin into exactly what was printed before', () => {
    for (const bytes of [0, 1, 1_024, 1_009, -1_009, 86_200_000_000, Number.MAX_SAFE_INTEGER]) {
      const { figure, unit } = headerSizeParts(bytes);
      expect(`${figure} ${unit}`).toBe(engineFormatBytes(bytes));
    }
  });

  it('never carries the count, whatever the size', () => {
    for (const bytes of [0, 1, 1_024, 86_200_000_000, Number.MAX_SAFE_INTEGER]) {
      expect(joined(bytes)).not.toContain('·');
      expect(joined(bytes)).not.toMatch(/item/);
    }
  });

  it('gives the stat block the count, in the voice a screen reader can use', () => {
    // ⚠️ THIS LINE IS NOW THE ONLY PLACE THE COUNT REACHES SPEECH. It is
    // `spokenCount`'s string rather than a second spelling of one, so the
    // singular is right and the grouping is right in both registers.
    expect(itemCountLine(84)).toBe('84 items');
    expect(itemCountLine(1)).toBe('1 item');
    expect(itemCountLine(1204)).toBe('1,204 items');
  });

  it('says nothing at all below one item, which is what hides the line', () => {
    // `no items` under a file's own size is a true sentence and a useless one.
    expect(itemCountLine(0)).toBe('');
    expect(itemCountLine(-3)).toBe('');
  });

  it('keeps the two disjoint, which is the whole of the fix', () => {
    // If the suffix is ever reattached to the size, one of these fails.
    expect(joined(4_200_000_000)).toBe('4.2 GB');
    expect(itemCountLine(12)).toBe('12 items');
    expect(joined(4_200_000_000)).not.toContain(itemCountLine(12));
    expect(itemCountLine(12)).not.toContain(joined(4_200_000_000));
  });
});

describe('headerSpoken — the accessible name neither split touched', () => {
  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ PINNED, BECAUSE THE HEADLINE HAS NOW BEEN SPLIT TWICE AND THIS STRING │
   * │  MUST NOT FOLLOW EITHER SPLIT.                                            │
   * │                                                                          │
   * │  It is the heading's `aria-label`, and the tree's `aria-labelledby` names │
   * │  the heading — so this is read as the name of the whole navigation        │
   * │  surface. It is therefore in the SPOKEN byte voice ("86.2 gigabytes"),    │
   * │  whole: a figure with a unit hanging off it is a typographic idea, and    │
   * │  read aloud it is "eighty six point two, gee bee".                        │
   * │                                                                          │
   * │  It also does not say the item count, and it did not before either — the  │
   * │  count reaches a screen reader as the panel's visible text, which is what │
   * │  `itemCountLine` keeps true. `[verified: source, and this test]`          │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('says the name and the spoken byte voice, and stops', () => {
    expect(headerSpoken('Library', 86_200_000_000)).toBe('Library, 86.2 gigabytes');
  });

  it('drops the name clause rather than inventing one for the volume root', () => {
    // The scanner writes the root node's name empty by frozen decision.
    expect(headerSpoken('', 86_200_000_000)).toBe('86.2 gigabytes');
  });

  it('carries no percentage, because the heading is not a share of anything', () => {
    expect(headerSpoken('Caches', 1)).toBe('Caches, 1 byte');
  });

  it('is not the printed pair, in either half', () => {
    // The two live side by side on one element now. If somebody ever wires the
    // accessible name to `headerSizeParts`, this is what says no.
    const spokenName = headerSpoken('Library', 86_200_000_000);
    const { figure, unit } = headerSizeParts(86_200_000_000);
    expect(spokenName).toContain(figure);
    expect(spokenName).not.toContain(unit);
    expect(spokenName).toContain('gigabytes');
  });
});

// --- the bar behind the name ------------------------------------------------

/**
 * ⚠️ THE ONE THING IN THE RAIL THAT SAYS A QUANTITY WITHOUT A DIGIT, and the
 * only new ink the design-review pass added to this panel. The rail already
 * prints every byte count; what a column of numbers cannot do is let an eye rank
 * twenty children at a glance.
 */
describe('barWidth — the proportional wash, as a percentage', () => {
  it('is the row’s share of the subject', () => {
    expect(barWidth(50, 200)).toBe(25);
    expect(barWidth(200, 200)).toBe(100);
  });

  it('draws nothing at all for a zero-byte subject rather than an infinite bar', () => {
    // ⚠️ THE GUARD IS `percentOf`'S AND IT IS LOAD-BEARING HERE IN A WAY IT IS
    // NOT FOR A PRINTED NUMBER: a `width: Infinity%` is a declaration the
    // browser drops, and a `width: NaN%` is one it keeps at the last value.
    // An empty folder's rows draw no bar, which is the honest picture.
    expect(barWidth(4, 0)).toBe(0);
    expect(barWidth(0, 0)).toBe(0);
    expect(barWidth(4, Number.NaN)).toBe(0);
    expect(barWidth(Number.NaN, 100)).toBe(0);
    expect(barWidth(-4, 100)).toBe(0);
  });

  it('caps at 100, and the case that used to need it has gone', () => {
    // ⚠️ THE REASON MOVED AND THE ASSERTION DID NOT. This used to be handed
    // `head.rowBasis`, where an EXPLODED ROOT could genuinely put a row above its
    // own denominator; the caller now passes the widest row in the list, which no
    // row can exceed by construction. The cap is therefore defensive rather than
    // load-bearing — kept, because it costs one comparison and a `width: 340%` is
    // a bar that runs out of the panel.
    expect(barWidth(400, 200)).toBe(100);
    expect(barWidth(Number.MAX_SAFE_INTEGER, 1)).toBe(100);
  });

  it('rounds to two places, so the written style is short and stops changing', () => {
    // The width is an inline style and every write invalidates style. A value
    // that differs in its fifteenth digit is a repaint for no visible change.
    expect(barWidth(1, 3)).toBe(33.33);
    expect(barWidth(2, 3)).toBe(66.67);
  });

  it('keeps a real but tiny share visible as a number rather than flooring it to zero', () => {
    // A 0.4% child is still the thing the user pointed at. Whether it is
    // legible at that width is `--tm-bar-alpha`'s problem, not this function's.
    expect(barWidth(4, 1000)).toBe(0.4);
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE STYLE REFERENCE'S ONE CHANGE TO THIS BAR: 22% AT THE TOP OF THE   │
 * │  LIST STEPPING TO 14% AT THE BOTTOM.                                      │
 * │                                                                          │
 * │  The HUE is not the reference's — ruling 19 keeps the branch fill,        │
 * │  because the bar's colour is what ties a rail row to its tile on the map  │
 * │  and the accent has three documented jobs, none of which is a             │
 * │  proportional data bar. The STEP is adopted whole.                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('barAlpha — the strength ramp down the list', () => {
  const FIRST = 0.22;
  const LAST = 0.14;

  it('gives the top of the list the full strength and the bottom the least', () => {
    expect(barAlpha(0, 8, FIRST, LAST)).toBe(FIRST);
    expect(barAlpha(7, 8, FIRST, LAST)).toBe(LAST);
  });

  it('ramps over the ROWS ON SCREEN, not over the 27-row pool', () => {
    // ⚠️ THE ASSERTION THE POOL VERSION WOULD FAIL. Most directories fill a
    // handful of the pool; ramping over 27 would give a three-child folder
    // 0.22 / 0.213 / 0.207 — three bars nobody can tell apart — and would make a
    // row's strength depend on a number that is not on screen.
    expect(barAlpha(1, 3, FIRST, LAST)).toBe(0.18);
    expect(barAlpha(2, 3, FIRST, LAST)).toBe(LAST);
    expect(barAlpha(1, 27, FIRST, LAST)).not.toBe(0.18);
  });

  it('gives a one-row list the FIRST strength rather than the midpoint', () => {
    // It is the only row there is, so it is the top of the list. A midpoint
    // would make a folder with one child quieter than the first child of a
    // folder with two, for no reason a reader could see.
    expect(barAlpha(0, 1, FIRST, LAST)).toBe(FIRST);
    expect(barAlpha(0, 0, FIRST, LAST)).toBe(FIRST);
  });

  it('falls monotonically, because the list is size-descending', () => {
    let previous = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 27; i += 1) {
      const alpha = barAlpha(i, 27, FIRST, LAST);
      expect(alpha).toBeLessThan(previous);
      expect(alpha).toBeGreaterThanOrEqual(LAST);
      expect(alpha).toBeLessThanOrEqual(FIRST);
      previous = alpha;
    }
  });

  it('clamps a row index outside the list rather than running off either end', () => {
    expect(barAlpha(99, 8, FIRST, LAST)).toBe(LAST);
    expect(barAlpha(-4, 8, FIRST, LAST)).toBe(FIRST);
    expect(barAlpha(Number.NaN, 8, FIRST, LAST)).toBe(FIRST);
  });

  it('rounds to three places, so the written property stops changing', () => {
    expect(barAlpha(1, 7, FIRST, LAST)).toBe(0.207);
  });

  /**
   * ⚠️ THE NEGATIVE HALF, AND IT IS A DESIGN RULE RATHER THAN A GUARD: this view
   * may not invent a strength. An absent token propagates `NaN` to the answer
   * and `setBarAlpha` then removes the inline property, so the stylesheet's own
   * `--tm-bar-alpha` stands and the ramp simply does not happen.
   */
  it('answers NaN rather than a number when the stylesheet did not say', () => {
    expect(barAlpha(0, 8, Number.NaN, LAST)).toBeNaN();
    expect(barAlpha(4, 8, FIRST, Number.NaN)).toBeNaN();
  });
});

describe('alphaToken — a number this view is allowed to use, or none', () => {
  it('reads a bare alpha', () => {
    expect(alphaToken('0.22')).toBe(0.22);
    expect(alphaToken('  0.14  ')).toBe(0.14);
    expect(alphaToken('1')).toBe(1);
  });

  it('refuses the empty answer an undeclared property gives', () => {
    // ⚠️ `Number('')` IS `0`, WHICH IS A LEGAL ALPHA AND A COMPLETELY WRONG ONE.
    // An invisible bar on every row is the failure this line exists to stop, and
    // it is the shape that would have shipped silently.
    expect(alphaToken('')).toBeNaN();
    expect(alphaToken('   ')).toBeNaN();
  });

  it('refuses anything that is not a number, rather than guessing at it', () => {
    expect(alphaToken('22%')).toBeNaN();
    expect(alphaToken('var(--tm-bar-alpha)')).toBeNaN();
    expect(alphaToken('none')).toBeNaN();
  });
});

/**
 * ⚠️⚠️ THE TOKENS THEMSELVES, READ AS SOURCE TEXT — AND THIS IS THE INSTRUMENT
 * THAT MAKES THE `NaN` PATH ABOVE A SAFETY NET RATHER THAN A HIDING PLACE.
 *
 * `barAlpha` declining to invent a number means a missing token degrades to the
 * shipped constant, silently, on every row — gotcha 12's exact shape, and the
 * reason `branchToken`'s suite above reads this same file. So the existence of
 * both ends is asserted here, against `tokens.css`, where the values live.
 *
 * ⚠️ `--tm-bar-alpha-min` IS AGENT A's TO DECLARE and this test is RED until it
 * lands. That is deliberate (Gotcha 8: a leg only a later agent can turn green
 * is a brief defect, not an agent defect) and the alternative — a number spelled
 * in TypeScript — is the thing agent A explicitly refused.
 */
describe('the bar ramp’s two ends are declared where design decisions live', () => {
  const css = readFileSync(TOKENS_CSS, 'utf8');
  const declared = new Set(
    Array.from(css.matchAll(/^\s*(--tm-bar-alpha[a-z-]*)\s*:/gm), (m) => m[1] ?? ''),
  );

  it('declares the first row’s strength', () => {
    expect(declared.has('--tm-bar-alpha')).toBe(true);
  });

  it('declares the last row’s, which is what makes it a ramp', () => {
    expect(declared.has('--tm-bar-alpha-min')).toBe(true);
  });

  it('declares exactly the two ends, so a third is a decision somebody made', () => {
    // ⚠️ AGENT A REFUSED A PER-ROW TABLE IN AS MANY WORDS: `--tm-bar-alpha-1..N`
    // is a ramp whose length is a lie about a variable list. This is what would
    // notice one arriving.
    expect(declared.size).toBe(2);
  });
});

// --- the root's subject, when the root's own frame was not drawn -------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EVERY LINE OF THIS TABLE IS ALSO A STATEMENT ABOUT WHICH NODE `Add to │
 * │  bin` WOULD STAGE, WHICH IS WHY THE THREE FACTS MOVE TOGETHER.            │
 * │                                                                          │
 * │  When one directory holds 70% or more of the basis the engine does not    │
 * │  draw its frame — its children are promoted beside the root's own — so    │
 * │  the picture is mostly that folder and a rail headed with the VOLUME's    │
 * │  name describes the one thing in the window that was not drawn.           │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the exploded root becomes the rail’s subject', () => {
  const plain: RootFacts = { rootId: 0, rootName: 'Macintosh HD', rootSizeBytes: 512_100_000_000 };
  const exploded: RootFacts = {
    ...plain,
    explodedNodeId: 4_211,
    explodedName: 'alex',
    explodedSizeBytes: 384_100_000_000,
  };

  it('names, sizes and addresses the root on a map that did not explode', () => {
    expect(hasExplodedRoot(plain)).toBe(false);
    expect(rootSubjectName(plain)).toBe('Macintosh HD');
    expect(rootSubjectBytes(plain)).toBe(512_100_000_000);
    expect(rootSubjectId(plain)).toBe(0);
  });

  it('names, sizes and addresses the promoted folder on a map that did', () => {
    expect(hasExplodedRoot(exploded)).toBe(true);
    expect(rootSubjectName(exploded)).toBe('alex');
    expect(rootSubjectBytes(exploded)).toBe(384_100_000_000);
    expect(rootSubjectId(exploded)).toBe(4_211);
  });

  /**
   * ⚠️ THE FAILURE THIS CLOSES, AND IT IS THE REASON THE PREDICATE IS KEYED ON
   * THE ID RATHER THAN EACH FIELD FALLING BACK ALONE. A wire carrying the NAME
   * without the ID would give the rail a headline saying `alex` over an
   * `Add to bin` button addressing `Macintosh HD` — the exact mismatch the whole
   * exploded-subject change exists to close, arriving through the back door.
   */
  it('takes the exploded identity only when it can be ACTED on', () => {
    const nameless: RootFacts = { ...plain, explodedName: 'alex', explodedSizeBytes: 1 };
    expect(hasExplodedRoot(nameless)).toBe(false);
    expect(rootSubjectName(nameless)).toBe('Macintosh HD');
    expect(rootSubjectBytes(nameless)).toBe(512_100_000_000);
    expect(rootSubjectId(nameless)).toBe(0);
  });

  it('refuses an exploded id that is not a node', () => {
    // `-1` is the wire's spelling for "nothing here to address", and a
    // fractional or non-finite id is a wire that must not stage a deletion.
    for (const id of [-1, 1.5, Number.NaN]) {
      expect(hasExplodedRoot({ ...exploded, explodedNodeId: id })).toBe(false);
      expect(rootSubjectId({ ...exploded, explodedNodeId: id })).toBe(0);
    }
  });

  it('falls back field by field when the id is real but a sibling is missing', () => {
    const half: RootFacts = { ...plain, explodedNodeId: 4_211 };
    expect(rootSubjectName(half)).toBe('Macintosh HD');
    expect(rootSubjectBytes(half)).toBe(512_100_000_000);
    expect(rootSubjectId(half)).toBe(4_211);
  });

  it('answers an absent map without reaching into it', () => {
    expect(hasExplodedRoot(null)).toBe(false);
    expect(rootSubjectName(null)).toBe('');
    expect(rootSubjectBytes(null)).toBe(0);
    expect(rootSubjectId(null)).toBe(-1);
  });

  /**
   * ⚠️ THE WIRE'S OWN WARNING, PINNED AS ARITHMETIC. `explodedSizeBytes` is the
   * END of the dominant child's read-through chain, not the ≥70% child: each
   * link holds at least 90% of the last, so a three-link chain lands at about
   * two thirds of the root. The pair is NOT a share, and nothing in the rail
   * divides them — the root prints no percentage line at all, and a child row's
   * share is taken against the map's own total.
   */
  it('is not a percentage of the root, and the numbers say so', () => {
    const share = (rootSubjectBytes(exploded) / plain.rootSizeBytes) * 100;
    expect(share).toBeLessThan(80);
    expect(share).toBeGreaterThan(70);
    // The point is not the value — it is that no code path computes it.
    expect(rootSubjectBytes(exploded)).not.toBe(plain.rootSizeBytes);
  });
});

// --- the header and the list are one arithmetic ------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE PANEL'S TWO HALVES HAVE TO ADD UP, AND AT AN EXPLODED ROOT THEY │
 * │  DID NOT.                                                                 │
 * │                                                                          │
 * │  Launch QA against a real 7.66M-node startup volume read a rail headed    │
 * │  `alex` over a 34px `256 GB`, above a list of `Applications`,          │
 * │  `System`, `private` and `hidden space` coming to 512 GB — a list whose │
 * │  every member is OUTSIDE the folder the heading names. Every part of that │
 * │  is individually true: the heading is the folder the map is mostly        │
 * │  showing (`rootSubjectName`), and the rows are the map's own children     │
 * │  (`rowBasis`). What was false was the SHAPE — a figure directly above a   │
 * │  list is that list's total everywhere else this panel draws, because      │
 * │  everywhere else it is.                                                   │
 * │                                                                          │
 * │  ⚠️ THE ASSERTION IS CONSERVATION RATHER THAN A CONSTANT, and that is why │
 * │  it would have caught the defect: the two figures were each right, and    │
 * │  only their RELATION was wrong. Nothing below checks that a number equals │
 * │  512 GB. It checks that whatever the panel says over the list is        │
 * │  exactly what the list comes to — rows, both folds and hidden space —     │
 * │  and that where the two figures diverge, BOTH are printed.               │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the rail’s header and the list under it are the same bytes', () => {
  /** A cell with the one field beyond `CellLike` that a row prints. */
  type SizedCell = CellLike & { sizeBytes: number };

  const sized = (
    parentCell: number,
    depth: number,
    sizeBytes: number,
    kind: CellLike['kind'] = 'node',
    foldedCount = 0,
  ): SizedCell => ({ parentCell, depth, kind, foldedCount, sizeBytes });

  /**
   * The real shape, in the real proportions: a volume root whose dominant child
   * was exploded, so depth 1 holds BOTH that folder's children and the root's
   * own — and, because conservation is exact per source parent, TWO folds.
   */
  const ROOT_BYTES = 500_000_000_000;
  const SUBJECT_BYTES = 375_000_000_000;

  const cells: SizedCell[] = [
    sized(-1, 0, ROOT_BYTES), // 0  the root cell, never painted
    // Promoted: the exploded folder's own children, and its tail.
    sized(0, 1, 160_000_000_000), // 1  Library
    sized(0, 1, 140_000_000_000), // 2  Documents
    sized(0, 1, 75_000_000_000, 'smaller', 1_204), // 3  the promoted fold
    // The root's own children, laid beside them, and the root's own tail.
    sized(0, 1, 40_000_000_000), // 4  Applications
    sized(0, 1, 20_000_000_000), // 5  System
    sized(0, 1, 10_000_000_000), // 6  private
    sized(0, 1, 15_000_000_000, 'smaller', 37), // 7  the root's fold
    sized(0, 1, 40_000_000_000, 'hidden'), // 8  hidden space
  ];
  const offsets = [0, 1, cells.length];

  const exploded: RootFacts = {
    rootId: 0,
    rootName: 'Macintosh HD',
    rootSizeBytes: ROOT_BYTES,
    explodedNodeId: 4_211,
    explodedName: 'alex',
    explodedSizeBytes: SUBJECT_BYTES,
  };
  const plain: RootFacts = { rootId: 0, rootName: 'Macintosh HD', rootSizeBytes: ROOT_BYTES };

  /** What the panel would actually put in the tree, summed the way `writeRow` reads it. */
  function rowTotal(): number {
    const found = scan(cells, offsets, 0);
    return found.indices.reduce((sum, index) => sum + (cells[index]?.sizeBytes ?? 0), 0);
  }

  it('sums its rows — both folds and hidden space included — to the basis it prints', () => {
    // The fixture has to actually contain the things the sentence claims, or
    // this is a sum over an ordinary list wearing an exploded label.
    const found = scan(cells, offsets, 0);
    expect(found.indices).toHaveLength(8);
    expect(found.indices.filter((i) => cells[i]?.kind === 'smaller')).toHaveLength(2);
    expect(found.hidden).toBe(true);

    expect(rowTotal()).toBe(rootRowBasis(exploded));
    expect(rowTotal()).toBe(ROOT_BYTES);
  });

  it('does NOT sum to the heading’s own figure, which is the whole defect', () => {
    // ⚠️ THE ASSERTION THAT WOULD HAVE GONE RED ON THE SHIPPED NUMBERS. The
    // panel printed `256 GB` and nothing else over a list of 512 GB, so the
    // only figure on offer was one the rows contradict.
    expect(rootSubjectBytes(exploded)).toBe(SUBJECT_BYTES);
    expect(rowTotal()).not.toBe(rootSubjectBytes(exploded));
    expect(rootRowBasis(exploded)).not.toBe(rootSubjectBytes(exploded));
  });

  it('says the second number, names what it belongs to, and divides nothing', () => {
    const line = listBasisLine(rootRowBasis(exploded), rootSubjectBytes(exploded), 'Macintosh HD');
    expect(line).toBe(`listing ${engineFormatBytes(ROOT_BYTES)} of Macintosh HD`);
    // The forbidden arithmetic, absent: 256 of 512 is 50%, and
    // `docs/design.md` forbids every surface from computing it.
    expect(line).not.toContain('%');
    expect(line).not.toContain(engineFormatBytes(SUBJECT_BYTES));
  });

  it('reaches the stats line in the slot the item count vacated', () => {
    // The count is suppressed at an exploded root — it counts the map's items
    // under the folder's name — and `packStats` compacts, so the basis line is
    // the first clause the reader meets.
    //
    // ⚠️ IT IS THE ONLY CLAUSE NOW, AND THAT IS PIN 17 RATHER THAN A REGRESSION.
    // `folder` used to follow it; it is a badge again (`BADGE_KINDS`) and the
    // stats line is three slots. An exploded root shows no parent share (the
    // subject IS the root) and no root share (same), so a line that came back
    // with two clauses would mean the type word had crept back in.
    const out: string[] = new Array(STAT_CLAUSES).fill('');
    const line = listBasisLine(rootRowBasis(exploded), rootSubjectBytes(exploded), 'Macintosh HD');
    expect(packStats(line, '', '', out)).toBe(1);
    expect(out[0]).toBe(line);
    expect(out.slice(1).every((clause) => clause === '')).toBe(true);
  });

  it('prints no second figure where the two agree, which is every other subject', () => {
    // ⚠️ THE NEGATIVE HALF, and without it a line that ALWAYS printed would pass
    // every assertion above. A list whose total is already the figure over it
    // does not need a second copy of that figure — the same "says the same thing
    // twice" rule this panel applies to its root percentage.
    expect(rootRowBasis(plain)).toBe(rootSubjectBytes(plain));
    expect(rootRowBasis(plain)).toBe(rowTotal());
    expect(listBasisLine(rootRowBasis(plain), rootSubjectBytes(plain), 'Macintosh HD')).toBe('');
  });

  it('drops the line rather than printing a total of something unnamed', () => {
    expect(listBasisLine(ROOT_BYTES, SUBJECT_BYTES, '')).toBe('');
    expect(listBasisLine(ROOT_BYTES, SUBJECT_BYTES, '   ')).toBe('');
    expect(listBasisLine(Number.NaN, SUBJECT_BYTES, 'Macintosh HD')).toBe('');
    expect(listBasisLine(-1, SUBJECT_BYTES, 'Macintosh HD')).toBe('');
  });

  it('leaves WHICH node the subject is exactly where it was', () => {
    // ⚠️ THE RULING THIS FIX WAS BOUND BY. The exploded wrapper has no tile, so
    // this heading is the only handle on the folder holding four fifths of the
    // disk — moving the subject would take `Reveal` and `Add to bin` off it, and
    // that is a separate decision recorded in `docs/tasks.md`. The fix changed
    // what is SAID about the subject, not which subject it is.
    expect(rootSubjectId(exploded)).toBe(4_211);
    expect(rootSubjectName(exploded)).toBe('alex');
    expect(rootSubjectBytes(exploded)).toBe(SUBJECT_BYTES);
  });

  it('divides each row by the list’s basis, never by the heading’s figure', () => {
    // `System` is 2.66% of the map and 3.42% of `alex` — and it is not inside
    // `alex` at all, so the second number is a false statement about where a
    // folder lives, said aloud, in the panel that is the whole AX surface.
    const system = cells[5]?.sizeBytes ?? 0;
    const ofMap = percentOf(system, rootRowBasis(exploded));
    const ofSubject = percentOf(system, rootSubjectBytes(exploded));
    expect(ofSubject).toBeGreaterThan(ofMap);
    expect(barWidth(system, rootRowBasis(exploded))).toBeCloseTo(ofMap, 5);
  });
});

// --- the path, as the rail shows it -----------------------------------------

describe('pathDisplay — the data volume’s mount root comes off the front', () => {
  /**
   * ⚠️ THE DESIGN REVIEW'S WORDS WERE "TRUE AND UNHELPFUL". macOS splits the
   * startup volume and mounts the writable half at `/System/Volumes/Data`, so
   * the scanner walks that and reports `/System/Volumes/Data/Users/x/…` for a
   * file whose owner has only ever seen `/Users/x/…`. The two are the same file,
   * reached through the firmlink, so the short form is not a simplification of
   * the truth — and the element's `title` carries the original regardless.
   */
  it('strips the prefix a startup-volume scan puts on every path', () => {
    expect(pathDisplay('/System/Volumes/Data/Users/x/Library')).toBe('/Users/x/Library');
    expect(pathDisplay('/System/Volumes/Data/Applications')).toBe('/Applications');
  });

  it('leaves a path that main already abbreviated alone', () => {
    // `main/scan-service.ts` substitutes `~` for the home directory when it can.
    // Where that fired, this is the identity.
    expect(pathDisplay('~/Library/Caches')).toBe('~/Library/Caches');
    expect(pathDisplay('/Volumes/Backup/Photos')).toBe('/Volumes/Backup/Photos');
    expect(pathDisplay('')).toBe('');
  });

  it('matches on a component boundary rather than on the letters', () => {
    // ⚠️ A DIFFERENT VOLUME KEEPS ITS NAME. `/System/Volumes/Datastore` is not
    // the data volume, and a bare prefix match would rewrite it into
    // `store` — a path to nowhere, presented as a path.
    expect(pathDisplay('/System/Volumes/Datastore/x')).toBe('/System/Volumes/Datastore/x');
    // The data volume's own root is a real place and stays whole.
    expect(pathDisplay('/System/Volumes/Data')).toBe('/System/Volumes/Data');
  });
});

// --- the line under a tile that cannot be opened -----------------------------

/**
 * A fold and a closed tile are the two subjects with NO CHILDREN IN THE MAP, so
 * for both of them the tree below the heading is blank and every stat derived
 * from children is hidden. They are also the only two the wire carries an extra
 * fact about. That is the hole these two fill.
 */
describe('the fold’s and the closed tile’s one extra fact', () => {
  it('names the biggest thing a fold swallowed', () => {
    expect(foldNote('Xcode.app', 28_700_000_000)).toBe('largest Xcode.app 28.7 GB');
  });

  it('drops the clause rather than printing a hole where the name should be', () => {
    // `lib/speech.ts`'s omission rule, one surface over.
    expect(foldNote('', 28_700_000_000)).toBe('largest 28.7 GB');
    expect(foldNote(undefined, 28_700_000_000)).toBe('largest 28.7 GB');
  });

  it('says nothing at all for a fold that named nothing', () => {
    // ⚠️ BOTH FIELDS OR NEITHER, WHICH IS THE WIRE'S RULE. A fold can be pure
    // residual — bytes from a denied subtree or hardlink dedup — with no single
    // item to point at. Absence is that claim; `0` would be a size.
    expect(foldNote(undefined, undefined)).toBe('');
    expect(foldNote('Xcode.app', undefined)).toBe('');
    expect(foldNote('Xcode.app', Number.NaN)).toBe('');
  });

  it('says how many are inside a tile the layout closed, and how big the biggest is', () => {
    expect(closedNote(96, 4_200_000)).toBe('96 items, none over 4.2 MB');
    expect(closedNote(1, 4_200_000)).toBe('1 item, none over 4.2 MB');
  });

  it('stands on the count alone when there is no size to claim', () => {
    // ⚠️ `closedLargestBytes` CAN BE ABSENT WHILE `closedCount` IS PRESENT:
    // everything inside a closed tile can be zero bytes, and "none over 0 bytes"
    // is a sentence about nothing. That is why the composer takes `string|null`.
    expect(closedNote(96, undefined)).toBe('96 items');
    expect(closedNote(96, Number.NaN)).toBe('96 items');
  });

  it('says nothing for a real leaf, which is most tiles', () => {
    // Nothing closed is nothing to say, and a subtitle claiming a file holds
    // nothing would be a claim about a file.
    expect(closedNote(undefined, 4_200_000)).toBe('');
    expect(closedNote(0, 4_200_000)).toBe('');
  });
});

// --- one vocabulary for the fold ---------------------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE RAIL RENDERS THE FOLD FROM THE COMPOSER, NEVER FROM `cell.name`,  │
 * │  AND THE ZERO CASE IS WHY IT HAS TO.                                      │
 * │                                                                          │
 * │  Main writes `smaller items` into `name` for every fold. A fold with       │
 * │  `foldedCount: 0` is a DIFFERENT TILE — pure residual, bytes a parent's    │
 * │  children do not account for — and `foldTitle` answers `unattributed       │
 * │  remainder` for it, which one wire field cannot: a word that depends on    │
 * │  another field cannot live in the first one.                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the fold is named by the composer', () => {
  it('counts, in the product’s one count voice', () => {
    expect(foldTitle(1)).toBe('1 smaller item');
    expect(foldTitle(1204)).toBe('1,204 smaller items');
  });

  it('answers a different tile when nothing was swallowed', () => {
    expect(foldTitle(0)).toBe('unattributed remainder');
    expect(foldTitle(0)).not.toContain('smaller');
  });

  it('has dropped the word the rest of the product dropped', () => {
    // `objects` was the last surviving spelling, in `lib/speech.ts`'s LABELS.
    // The tile, main's wire label and the CLI's dump had all settled on `items`.
    for (const n of [0, 1, 2, 1204]) {
      expect(foldTitle(n)).not.toContain('objects');
    }
  });
});

// --- what the two buttons may act on ----------------------------------------

describe('canActOn — the enablement of Add to bin and Reveal', () => {
  it('acts on a real node in a live map', () => {
    expect(canActOn(true, 'node', 0)).toBe(true);
    expect(canActOn(true, 'node', 4_211)).toBe(true);
  });

  it('refuses when there is no map', () => {
    expect(canActOn(false, 'node', 12)).toBe(false);
  });

  /**
   * ⚠️ THE REFUSAL THAT MATTERS. A fold's `nodeId` is `-1` on the wire precisely
   * so that nothing downstream can address the PARENT directory by accident, and
   * `Add to bin` staging a whole folder because the pointer was over its
   * `smaller objects` tile is exactly the failure that rule exists to prevent.
   */
  it('refuses a synthetic tile on both of the two fields that say so', () => {
    expect(canActOn(true, 'smaller', -1)).toBe(false);
    expect(canActOn(true, 'hidden', -1)).toBe(false);
    // Belt and braces: a wire that populated one field without the other is not
    // a wire that gets to stage a deletion.
    expect(canActOn(true, 'smaller', 12)).toBe(false);
    expect(canActOn(true, 'node', -1)).toBe(false);
  });

  it('refuses an id that is not one', () => {
    expect(canActOn(true, 'node', Number.NaN)).toBe(false);
    expect(canActOn(true, 'node', 1.5)).toBe(false);
    expect(canActOn(true, 'node', Number.POSITIVE_INFINITY)).toBe(false);
  });
});

// --- what a row may be OPENED on --------------------------------------------

describe('rowRerootTarget — Return and a double click, on a row', () => {
  it('opens a folder row, which is the unchanged case', () => {
    expect(rowRerootTarget(0, true)).toBe(0);
    expect(rowRerootTarget(4_211, true)).toBe(4_211);
  });

  it('REFUSES a file row, because a map of a file is a map of nothing', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE RAIL'S HALF OF THE REPORTED DEFECT. The map's own click was    │
    // │  the one the user found, but Return and a double click on a file row   │
    // │  reach the IDENTICAL `actions.reroot` — so a guard on the canvas alone │
    // │  would have left two more doors into the same empty map, and the       │
    // │  double click is the one a mouse user finds first.                     │
    // │                                                                       │
    // │  The result being refused: the root cell is never painted and a file   │
    // │  has no children, so the canvas comes up blank under a breadcrumb      │
    // │  ending on the file. `views/treemap.ts`'s `zoomTargetNode` carries the │
    // │  same argument for the same reason.                                    │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(rowRerootTarget(4_211, false)).toBe(-1);
  });

  it('refuses a synthetic row on the id, whatever the flag says', () => {
    // A fold and the hidden-space row carry `nodeId: -1` on the wire, and the
    // pool's parallel `rowIsDir` is `false` for both — but the id is the check
    // that has to hold on its own, for `canActOn`'s reason one block up.
    expect(rowRerootTarget(-1, false)).toBe(-1);
    expect(rowRerootTarget(-1, true)).toBe(-1);
  });

  it('refuses an id that is not one', () => {
    expect(rowRerootTarget(Number.NaN, true)).toBe(-1);
    expect(rowRerootTarget(1.5, true)).toBe(-1);
    expect(rowRerootTarget(Number.POSITIVE_INFINITY, true)).toBe(-1);
  });

  it('is what the panel’s ONE reroot path asks, so both verbs are covered', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE STRUCTURAL HALF, AND THE REASON THE GUARD IS NOT AT EITHER     │
    // │  LISTENER. There is no DOM in this suite (this file's header says why) │
    // │  so the arithmetic above is true of a function nobody is obliged to    │
    // │  call. What this asserts is that the keydown arm and the `dblclick`    │
    // │  listener both go through `reroot(index)`, and that `reroot` is where  │
    // │  the refusal lives — a guard written at one listener would leave the   │
    // │  other as the door.                                                    │
    // └───────────────────────────────────────────────────────────────────────┘
    const source = readFileSync(INSPECTOR_TS, 'utf8');
    // Exactly one definition, and its body asks the predicate.
    const at = source.indexOf('function reroot(index: number)');
    expect(at, 'the panel has no reroot(index) at all').toBeGreaterThan(-1);
    const body = source.slice(at, source.indexOf('\n  }', at));
    expect(body.includes('rowRerootTarget('), 'reroot() bypasses rowRerootTarget').toBe(true);
    // Both verbs land on it, and neither calls `actions.reroot` itself.
    expect(source).toContain("tree.addEventListener('dblclick'");
    expect(source).toMatch(/dblclick[\s\S]{0,200}?reroot\(index\)/);
    expect(source).toMatch(/case 'reroot':\s*\n\s*reroot\(keyFocus\);/);
  });

  it('leaves the ROW POOL’s isDir cleared wherever there is no node', () => {
    // ⚠️ THE FIELD IS ONLY AS GOOD AS ITS WRITERS, and the pool outlives every
    // map — a stale `1` left behind by a longer list would make a hidden row
    // openable. Every writer that sets `rowNode` sets this beside it, and the
    // three that write `-1` write `0`.
    const source = readFileSync(INSPECTOR_TS, 'utf8');
    const nodeWrites = source.match(/rowNode\[(index|i)\] = /g) ?? [];
    const dirWrites = source.match(/rowIsDir\[(index|i)\] = /g) ?? [];
    expect(dirWrites.length, 'a rowNode writer has no rowIsDir beside it').toBe(nodeWrites.length);
  });
});

// --- whose path is on screen ------------------------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS IS THE GUARD A HOVER-SETTLE DETAILS REQUEST WILL LEAN ON.        │
 * │                                                                          │
 * │  `state.details` is ONE slot behind an IPC round trip, and the rail       │
 * │  changes subject sixty times a second. Once main fills that slot ambiently │
 * │  — a request per settled hover rather than per opened preview — answers    │
 * │  arrive for subjects the cursor has already left, and the failure mode is  │
 * │  the worst kind this product has: one person's PATH printed under another  │
 * │  person's name, with nothing on screen looking wrong.                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('detailsAreFor — the path is shown only for the node it is about', () => {
  it('accepts a payload that names the subject', () => {
    expect(detailsAreFor({ nodeId: 42 }, 42)).toBe(true);
    expect(detailsAreFor({ nodeId: 0 }, 0)).toBe(true);
  });

  it('refuses a payload for any other node, which is the late-answer case', () => {
    expect(detailsAreFor({ nodeId: 41 }, 42)).toBe(false);
    expect(detailsAreFor({ nodeId: 42 }, 41)).toBe(false);
  });

  it('refuses when nothing has answered yet', () => {
    expect(detailsAreFor(null, 42)).toBe(false);
  });

  it('refuses a subject that is not a node at all', () => {
    // A fold, hidden space, or a map with no root cell. `-1` is the wire's
    // spelling for "there is nothing here to address", and a payload must never
    // be matched against it — `-1 === -1` would otherwise print a path under
    // `smaller objects`.
    expect(detailsAreFor({ nodeId: -1 }, -1)).toBe(false);
    expect(detailsAreFor({ nodeId: 42 }, -1)).toBe(false);
    expect(detailsAreFor({ nodeId: 42 }, Number.NaN)).toBe(false);
    expect(detailsAreFor({ nodeId: 42 }, 1.5)).toBe(false);
  });

  it("cannot tell two snapshots apart, and that is main's half of the problem", () => {
    // ⚠️ RECORDED AS A TEST BECAUSE THE FUNCTION LOOKS LIKE IT COVERS THIS.
    // `NodeDetails` carries no scanId, so node 42 of the previous snapshot and
    // node 42 of this one are the same value here — and a rescan renumbers the
    // arena, so they are different files. The request must carry the scan id and
    // main must drop an answer whose scan is no longer current.
    expect(detailsAreFor({ nodeId: 42 }, 42)).toBe(true);
  });
});

describe('the two button labels', () => {
  it('are labels rather than sentences, and carry no emoji', () => {
    // The suite rule, absolute on anything a user reads. A full stop would be
    // wrong too: screen readers read it as a pause and no control on the
    // platform is named with one.
    for (const label of Object.values(ACTION_LABELS)) {
      expect(label).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u);
      expect(label).not.toMatch(/[.!]$/);
      expect(label.trim()).toBe(label);
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it('names the staging verb rather than the deleting one', () => {
    // ⚠️ THE BUTTON STAGES. Deletion stays behind the collector's Delete button
    // and the confirm sheet (P1.2's explicit second confirmation), and a label
    // saying "Delete" here would promise a shorter path than the product has.
    expect(ACTION_LABELS.collect).not.toMatch(/delete|trash|remove/i);
  });
});

// --- why the rail was empty on hover ----------------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE LAUNCH-QA FINDING, PINNED AS ARITHMETIC.                          │
 * │                                                                          │
 * │  "Hovering a tile empties the rail — the badges, the largest-inside list  │
 * │  and the tree vanish, while at the zoom root they all render."           │
 * │                                                                          │
 * │  It is not a rendering bug. `hitTestTreemap` answers the DEEPEST tile     │
 * │  containing the point, and the map is laid out to `prefs.depth` levels    │
 * │  below the root (3 by default) — so the cell under the pointer is         │
 * │  ordinarily a cell at the deepest drawn depth, and the wire carries NO    │
 * │  children for it. Everything the rail derives from children is therefore  │
 * │  empty, correctly, from data that is not there. At the root, every child  │
 * │  IS in the map, which is why that case looked fine.                      │
 * │                                                                          │
 * │  The two tests below are the two halves of that, so the next person       │
 * │  reads the mechanism rather than rediscovering it. Closing the gap needs  │
 * │  the wire to carry either `isDir` per cell or one level deeper than it    │
 * │  draws — a `CellWire`/`TreemapParams` change, proposed in this agent's    │
 * │  report rather than made here.                                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the depth the map was drawn to is the depth the panel can describe', () => {
  it('fills the rail for any subject whose children are in the map', () => {
    // A depth-1 tile with two children at depth 2: rows, the largest-inside
    // glance and the folder badge all follow from this one scan.
    const cells = [cell(-1, 0), cell(0, 1), cell(0, 1), cell(1, 2), cell(1, 2)];
    const offsets = [0, 1, 3, 5];
    const found = scan(cells, offsets, 1);
    expect(found.indices).toEqual([3, 4]);
    expect(found.items).toBe(2);
    expect(badgeFolder('node', childFlags(cells)[1] === 1, null)).toBe(true);
  });

  it('has nothing to say about a subject at the deepest drawn depth', () => {
    // The same map, one level down. `depthOffsets` ends here, so the children of
    // cell 3 are not absent from the directory — they are absent from the WIRE.
    const cells = [cell(-1, 0), cell(0, 1), cell(0, 1), cell(1, 2), cell(1, 2)];
    const offsets = [0, 1, 3, 5];
    const found = scan(cells, offsets, 3);
    expect(found.indices).toEqual([]);
    expect(found.items).toBe(0);
    // And the badge is SILENCE rather than "this is a file" — see `PANEL` in
    // lib/speech.ts. `tree:details` would answer authoritatively, and it is
    // requested for the preview rather than on a hover.
    expect(badgeFolder('node', childFlags(cells)[3] === 1, null)).toBe(false);
    expect(badgeFolder('node', childFlags(cells)[3] === 1, true)).toBe(true);
  });
});

// --- the one stats line -----------------------------------------------------

/*
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ A DELETED TEST, AND IT IS RECORDED RATHER THAN QUIETLY DROPPED       │
 * │  BECAUSE IT WAS DOING REAL WORK RIGHT UP UNTIL THE DAY IT COULD NOT FAIL. │
 * │                                                                          │
 * │  IT READ: *`SEPARATOR` is private to `lib/scan-copy.ts`, so this view     │
 * │  cannot import it, and `views/status-bar.ts` and `views/breadcrumb.ts`    │
 * │  have each already declared their own. A constant copied between files is │
 * │  a second source of truth that nothing can see drift — the fallback-ramp  │
 * │  failure that hid for a whole branch — so the copy is compared against    │
 * │  the SOURCE TEXT of the file it came from.* It then regexed               │
 * │  `const SEPARATOR = '(.+?)'` out of `lib/scan-copy.ts` and asserted the   │
 * │  view's copy equalled it.                                                 │
 * │                                                                          │
 * │  THE COPY IS GONE. `lib/scan-copy.ts` exports the character and all three │
 * │  views import it, so there is one value and nothing left to compare it    │
 * │  with — and the regex would now fail on its own terms, because the        │
 * │  declaration it reads for is spelled `export const`. Watching for drift   │
 * │  is the second-best fix; this file's `packStats` tests still join clauses │
 * │  with the imported `SEPARATOR`, so a changed character is still visible   │
 * │  here as a changed expectation.                                          │
 * │                                                                          │
 * │  What replaced the WATCH is a guard in `renderer-copy.test.ts`: no view   │
 * │  may declare a separator of its own again. That is the rule the deleted   │
 * │  test was a symptom of, stated where it can be enforced over every view   │
 * │  rather than over the one this file happens to import.                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

describe('packStats — three facts on one line, in reading order', () => {
  /** A fresh buffer, so a test cannot pass on what the previous one left behind. */
  function buf(): string[] {
    return new Array<string>(STAT_CLAUSES).fill('');
  }

  it('keeps the order the rail is read in: contents, place, place', () => {
    const out = buf();
    const n = packStats('113 items', '41% of Library', '3% of Macintosh HD', out);
    expect(n).toBe(3);
    expect(out).toEqual(['113 items', '41% of Library', '3% of Macintosh HD']);
    // What the eye sees, joined the way the view's separator spans join it.
    expect(out.slice(0, n).join(` ${SEPARATOR} `)).toBe(
      '113 items · 41% of Library · 3% of Macintosh HD',
    );
    // ⚠️ AND THE NEGATIVE HALF: the type word is a badge again (pin 17), so the
    // longest line this can compose must not end in one. A `folder` here would
    // mean the clause came back without `STAT_CLAUSES` moving — the exact shape
    // a positive-only assertion would sail past.
    expect(out.slice(0, n).join(' ')).not.toContain(PANEL.folder.text);
  });

  it('renders the design mock’s own line for the mock’s own subject', () => {
    // ⚠️ THE MOCK SHOWS ONE SHARE BECAUSE ITS SUBJECT'S PARENT IS THE ROOT, not
    // because the second share was dropped. At an exploded root the panel has
    // always shown one: `paintPercents` hides the root share when the parent IS
    // the root, and there is no parent share at the root itself. So the pool
    // renders the mock's line here without any rule about the mock in it.
    const out = buf();
    const n = packStats('99 items', percentLine(81, 'Macintosh HD'), '', out);
    expect(n).toBe(2);
    expect(out.slice(0, n).join(` ${SEPARATOR} `)).toBe('99 items · 81% of Macintosh HD');
  });

  it('compacts, so a missing clause never leaves a dot with nothing beside it', () => {
    // The fold: no item count of its own, a share of its parent, no kind word.
    const out = buf();
    const n = packStats('', '2% of Users', '', out);
    expect(n).toBe(1);
    expect(out).toEqual(['2% of Users', '', '']);
  });

  it('blanks the tail, so a longer line cannot be revived by a shorter one', () => {
    // ⚠️ THE BUFFER OUTLIVES THE PAINT. A subject with four clauses followed by
    // one with two must not leave the third and fourth spans holding the
    // PREVIOUS subject's numbers — the spans are hidden by count, so a stale
    // string would be invisible right up until a later paint unhid it.
    const out = buf();
    packStats('113 items', '41% of Library', '3% of Macintosh HD', out);
    const n = packStats('2 items', '', '', out);
    expect(n).toBe(1);
    expect(out).toEqual(['2 items', '', '']);
  });

  it('says nothing at all rather than an empty line', () => {
    // Every clause suppressed — an exploded root whose subject the map cannot
    // prove is a directory. The caller hides the paragraph on this answer.
    const out = buf();
    expect(packStats('', '', '', out)).toBe(0);
  });

  it('holds exactly the three clauses the panel can compose', () => {
    // The pool is sized from this constant, so a fourth fact added to the line
    // without widening the pool would be silently dropped.
    //
    // ⚠️ IT WAS FOUR AND THE FOURTH WAS `folder`, WHICH IS NOW A BADGE
    // (`Visual target.dc.html` pin 17). The count is the clause the target ALSO
    // moves and this panel deliberately keeps — see `packStats`' own box: the
    // eyebrow that would carry it is `aria-hidden` and is hidden outright
    // whenever the list is empty, which is most subjects.
    expect(STAT_CLAUSES).toBe(3);
  });
});

describe('the badge bar after the type word came back to it', () => {
  it('carries the shape claim first, then the two risk claims', () => {
    // ⚠️ THE ORDER IS THE TARGET RENDER'S and it is also `paintBadges`' index
    // map: the pool is built by iterating this tuple and the painter addresses
    // `badges[0..2]` positionally, so a member inserted in the middle without a
    // matching line in the painter shows somebody else's word.
    expect([...BADGE_KINDS]).toEqual(['folder', 'regenerates', 'unreadable']);
  });

  it('spells every word from `PANEL` and never from a literal', () => {
    // Two spellings of one word is how the rail and the confirm sheet come to
    // disagree about what they are describing. The pool reads `PANEL[kind].text`
    // for each key, so this asserts the keys resolve — which is the half a
    // string comparison in the view could not check.
    for (const kind of BADGE_KINDS) {
      expect(PANEL[kind].text, `PANEL.${kind}.text`).toBeTruthy();
    }
    expect(PANEL.folder.text).toBe('folder');
  });

  it('still has a predicate for every badge it declares', () => {
    // `paintBadges` asks one predicate per index. A kind added here without one
    // would render a badge that is never shown — or worse, never hidden.
    expect(BADGE_KINDS).toHaveLength(3);
    expect(badgeFolder('node', true, null)).toBe(true);
    expect(badgeRegenerates('node', 'Caches', true, regenerates)).toBe(true);
    expect(badgeUnreadable('hidden')).toBe(true);
  });

  it('is SILENCE for the other answer, never the word `file`', () => {
    // ⚠️ THE EVIDENCE RULE TRAVELLED WITH THE WORD, THROUGH BOTH ITS MOVES. A
    // folder at the deepest drawn depth has no child tiles to prove it is one,
    // so an absent chip is "not known" rather than "this is a file" — and a
    // `file` badge would be a claim made from exactly the missing evidence,
    // said the other way round. There is no such key in `PANEL` to spell it.
    expect(badgeFolder('node', false, null)).toBe(false);
    expect(badgeFolder('node', false, false)).toBe(false);
    expect(Object.keys(PANEL)).not.toContain('file');
  });
});

// --- the type word, and what it stopped saying -------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THIS SUITE WAS ABOUT A DOT, THEN ABOUT A CLASS WORD, AND IS NOW     │
 * │  ABOUT NEITHER — WHICH IS WHY WHAT IS LEFT LOOKS THIN.                    │
 * │                                                                           │
 * │  The style reference deleted the coloured bullet dot (ruling 20). The     │
 * │  disc was `aria-hidden`, so on a first reading a listener lost nothing by │
 * │  it; that reading was wrong, because the class word was spoken NOWHERE    │
 * │  and `writeRow` had no `kindClass` argument at all, so the decoration was │
 * │  the only carrier the fact had — and this rail is the whole accessibility │
 * │  surface (ruling 9). Ruling 20 therefore moved the class into the row's   │
 * │  sentence in the same commit, gated on the colour mode by `speaksKind`.   │
 * │                                                                           │
 * │  ⚠️ THE KIND-REMOVAL PASS THEN DELETED THE MODE (user decision,           │
 * │  2026-08-23). `speaksKind` had one mode left to answer about,             │
 * │  `CellWire.kindClass` and `kindShare` are off the wire, and `rowTypeWord` │
 * │  is the folder-word-or-silence slot it was before ruling 20. Nothing      │
 * │  leaves the accessibility surface with it: the class was spoken only      │
 * │  because the MAP was painting it, and the map is not.                     │
 * │                                                                           │
 * │  What survives below is exactly the cases that PREDATE the class word.    │
 * │  Restoration of the rest is one revert of one commit —                    │
 * │  `docs/briefs/kind-removal-context.md`.                                   │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('rowTypeWord — the slot between the name and the size', () => {
  it('says `folder` where the caller has evidence of one, in `PANEL`\u2019s spelling', () => {
    // ⚠️ THE SLOT MATTERS AS MUCH AS THE WORD. docs/accessibility.md fixes a row
    // as name, what-it-is, size, share; a clause appended after the share would
    // have moved both numbers away from where a listener sweeping the list
    // expects to find them. And the word is never spelled here: two spellings of
    // one word is how the rail and the badge strip come to disagree about what
    // they are describing.
    expect(rowTypeWord(true)).toBe(PANEL.folder.spoken);
    expect(PANEL.folder.spoken).toBe('folder');
  });

  it('is SILENCE for the other answer, never the word `file`', () => {
    // A file, or a folder drawn at the deepest level the map goes to — which is
    // silence about the shape rather than a claim made from exactly the evidence
    // that is missing. There is no such key in `PANEL` to spell it with.
    expect(rowTypeWord(false)).toBe('');
    expect(Object.keys(PANEL)).not.toContain('file');
  });

  it('takes no colour mode, because there is no longer one to take', () => {
    // ⚠️ THE DELETION'S OWN NEGATIVE HALF, AS SOURCE TEXT. Every table
    // assertion above passes against a four-argument `rowTypeWord` that ignores
    // its first three parameters, so the shape is pinned here instead — and with
    // it the three declarations the class word was composed from. Item 11's
    // cross-view import is the fourth, pinned by its own absence.
    const source = readFileSync(INSPECTOR_TS, 'utf8');
    expect(source).toContain('export function rowTypeWord(isFolder: boolean): string {');
    expect(source).not.toMatch(/function speaksKind\s*\(/);
    expect(source).not.toMatch(/const KIND_WORDS\b/);
    expect(source).not.toMatch(/function kindToken\s*\(/);
    expect(source).not.toContain("from './treemap.js'");
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE ASSERTION NO TABLE-TEST CAN MAKE, AND GOTCHA 17's SIXTH SHAPE   │
 * │  IS WHY IT IS HERE: the instrument that never looks where the defect is.  │
 * │                                                                           │
 * │  Everything above proves `rowTypeWord` composes the right string. Nothing │
 * │  above proves the ROW EVER ASKS IT — there is no DOM in this suite, so a  │
 * │  writer that fell back to a bare `PANEL.folder.spoken` literal would pass │
 * │  every test in this file while the slot's composer reached nobody.        │
 * │                                                                           │
 * │  ⚠️ ITS SUBJECT SURVIVED TWO DELETIONS. It was written to pin the fact    │
 * │  ruling 20 was allowed to take off the canvas only because it was         │
 * │  replaced here; the Kind-removal pass then took the fact itself, and what │
 * │  is left is the wiring claim — which is the half that was load-bearing.   │
 * │                                                                           │
 * │  So the view is read as SOURCE TEXT, the same instrument `branchToken`    │
 * │  above uses against `tokens.css`. WHAT THIS DOES NOT COVER, stated rather │
 * │  than assumed: that the string reaches the right ELEMENT, and that a      │
 * │  screen reader reads it. Those are the M7 pass (step 5) and a launched    │
 * │  window.                                                                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the row writer asks for the sentence rather than composing one', () => {
  const source = readFileSync(INSPECTOR_TS, 'utf8');

  /** `writeRow`'s body: from its signature to the next doc comment in the closure. */
  function writeRowBody(): string {
    const from = source.indexOf('function writeRow(');
    expect(from, 'writeRow is gone — this suite is measuring nothing').toBeGreaterThan(0);
    const to = source.indexOf('\n  /**', from);
    expect(to, 'no function follows writeRow — the slice is the rest of the file').toBeGreaterThan(
      from,
    );
    return source.slice(from, to);
  }

  it('reads the region it thinks it is reading', () => {
    // The check on the instrument, before the checks with it. If the slice ever
    // stops containing the row writer's own landmarks, every assertion below is
    // being made about some other part of the file.
    const body = writeRowBody();
    expect(body).toContain("'aria-label'");
    expect(body).toContain('spokenFold(');
    expect(body).toContain('spokenHidden(');
    expect(body).toContain('spokenRow(');
  });

  it('asks `rowTypeWord` for the word a listener hears', () => {
    expect(writeRowBody()).toContain('rowTypeWord(');
  });

  it('does not still reach for the bare folder literal it replaced', () => {
    // The negative half: a writer that called `rowTypeWord` AND kept the old
    // conditional would pass the assertion above while saying the old sentence.
    expect(writeRowBody()).not.toContain('PANEL.folder.spoken');
  });

  it('hands the bar ramp the count of rows ON SCREEN, not the pool', () => {
    // ⚠️ THE ONE DISTINCTION `barAlpha`'s OWN TESTS CANNOT MAKE. They pass
    // `visible` in, so a caller handing over `MAX_ROWS` would ramp every list
    // over 27 rows and every table-test above would still pass — a three-child
    // folder drawn at 0.22 / 0.213 / 0.207, three bars nobody can tell apart.
    // The count is the same `out` the row's own `aria-setsize` publishes, which
    // is what makes "the rows on screen" checkable at all.
    const finish = source.slice(source.indexOf('function finishRows('));
    expect(finish).toContain("setAttribute('aria-setsize', String(out))");
    expect(finish).toContain('setBarAlpha(row, i, out)');
    expect(finish).not.toContain('setBarAlpha(row, i, MAX_ROWS)');
  });

  it('leaves no `.inspector__dot` in the view at all', () => {
    // ⚠️ THE DELETION'S OWN NEGATIVE HALF. An element still created and never
    // shown is a column held open in `.inspector__row`'s flex line for nothing —
    // which is the exact failure `setDot`'s `hidden` existed to avoid, arriving
    // by the other door.
    expect(source).not.toContain("'inspector__dot'");
    expect(source).not.toContain('createElement(\'span\')\n    dot');
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ GOTCHA 18, PINNED IN THE HALF THAT IS INVISIBLE FROM THE STYLESHEET. │
 * │                                                                          │
 * │  `.inspector__badges` carries a `min-height` so that acquiring a badge     │
 * │  does not shift every row under a moving pointer, in a rail whose buttons  │
 * │  stage things for deletion. THAT RULE IS INERT ON A BOX WHOSE `hidden`     │
 * │  COMPUTES TO `display: none` — a box generating none has no height to      │
 * │  floor — so the reservation only exists because `views/inspector.ts` gave  │
 * │  up toggling the CONTAINER and left the `hidden` on the badges themselves. │
 * │                                                                          │
 * │  The CSS half is visible to `renderer-styles.test.ts`. THIS half is not    │
 * │  visible to anything: it is an absence, in a file with no DOM to observe   │
 * │  it in, and re-adding one line would put the jump back with the floor      │
 * │  still sitting there looking like it was doing the work.                   │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the badge strip keeps the box its floor needs', () => {
  it('never toggles the CONTAINER’s hidden, only the badges’ own', () => {
    const source = readFileSync(INSPECTOR_TS, 'utf8');
    expect(source).toContain("badgeBar.className = 'inspector__badges'");
    expect(source).not.toMatch(/badgeBar\.hidden/);
    // The negative half: the badges must still each keep theirs, or "a badge
    // that does not apply is out of the accessibility tree" stops being true and
    // a screen reader reads `regenerates` for a folder that does not.
    expect(source).toMatch(/badge\.hidden = true/);
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE BAR AND THE STAT ARE TWO DIFFERENT QUANTITIES ON ONE ROW, AND    │
 * │  NOTHING BUT THIS BLOCK SAYS SO.                                          │
 * │                                                                          │
 * │  The STAT is a share of the parent — ruling 9's percent-of-parent, taken   │
 * │  against `head.rowBasis`, the number the list conserves to. The BAR is a   │
 * │  share of the WIDEST ROW ON SCREEN, because the one thing a column of      │
 * │  figures cannot do is let an eye rank children at a glance, and a bar      │
 * │  scaled to the parent cannot either: a folder whose largest child is 4% of │
 * │  it draws twenty hairlines that are all the same hairline.                 │
 * │                                                                          │
 * │  ⚠️ SO THE DANGEROUS EDIT IS THE TIDY ONE. "These two denominators should  │
 * │  match" is an attractive simplification in both directions, and one of     │
 * │  them silently rewrites a number this product promises. The `percentOf`    │
 * │  call sites are COUNTED below for exactly that reason.                     │
 * │                                                                          │
 * │  ⚠️ AND THIS IS GOTCHA 17's SIXTH SHAPE AGAIN. `barWidth`'s own table      │
 * │  above passes whatever it is given, so a caller still handing over         │
 * │  `head.rowBasis` would leave every assertion in this file green. There is  │
 * │  no DOM here, so the view is read as SOURCE TEXT — the same instrument the │
 * │  disc block above uses. WHAT IT DOES NOT COVER: that the width reaches the │
 * │  element, and that the bars look ranked. A launched window owns both.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the bar is scaled to the widest row, and the stat is not', () => {
  const source = readFileSync(INSPECTOR_TS, 'utf8');

  /** `finishRows`' body: from its signature to the end of the closure's next function. */
  function finishRowsBody(): string {
    const from = source.indexOf('function finishRows(');
    expect(from, 'finishRows is gone — this suite is measuring nothing').toBeGreaterThan(0);
    const to = source.indexOf('\n  /**', from);
    expect(to, 'no doc comment follows finishRows — the slice is the rest of the file').toBeGreaterThan(
      from,
    );
    return source.slice(from, to);
  }

  it('reads the region it thinks it is reading', () => {
    // The check on the instrument, before the checks with it.
    const body = finishRowsBody();
    expect(body).toContain("setAttribute('aria-setsize', String(out))");
    expect(body).toContain('setBarAlpha(row, i, out)');
  });

  it('decides the width after the list is finished, not during the fill', () => {
    // ⚠️ THE WIDEST ROW DOES NOT EXIST UNTIL THE LAST ROW IS IN — including the
    // synthesised hidden-space row, which is written after every real child and
    // can be the widest of them. A width written mid-loop would be a share of a
    // list that was still being built.
    const body = finishRowsBody();
    expect(body).toContain('let widest = 0');
    expect(body).toContain('setBarWidth(row, rowBytes[i] ?? 0, widest)');
  });

  it('takes the widest over the rows that were WRITTEN, never over the pool', () => {
    // The pool is 27 rows and most subjects fill a handful. Scanning all of it
    // would let a longer previous list decide this one's scale — the same
    // distinction `barAlpha` draws between `out` and `MAX_ROWS`.
    expect(finishRowsBody()).toMatch(/for \(let i = 0; i < out; i \+= 1\) \{\n\s*const bytes = rowBytes\[i\]/);
    expect(finishRowsBody()).not.toContain('i < MAX_ROWS; i += 1) {\n      const bytes');
  });

  it('clears a hidden row’s bytes, so a longer list cannot shrink a shorter one', () => {
    // The negative half of the rule above, and the one that fails QUIETLY: a
    // stale byte count left in the pool by a 20-child folder would still be the
    // maximum when the pointer moves to a 3-child folder, and every bar in the
    // rail would be drawn against a row that is not on screen.
    expect(finishRowsBody()).toContain('rowBytes[i] = 0');
  });

  it('holds the row bytes in a Float64Array, because they are BYTES', () => {
    // ⚠️ ITS TWO NEIGHBOURS ARE `Int32Array` AND COPYING THEM WOULD BE WRONG IN
    // THE WORST POSSIBLE PLACE. `rowCell` and `rowNode` hold indices bounded by
    // the arena; a size is bounded by somebody's disk. A single 4 GB file
    // overflows Int32 and stores NEGATIVE — a zero-width bar on the largest
    // thing in the folder, which is the one row the reader came for.
    expect(source).toContain('const rowBytes = new Float64Array(MAX_ROWS)');
    expect(source).not.toContain('const rowBytes = new Int32Array(MAX_ROWS)');
  });

  it('does not compute a width inside the per-row writer any more', () => {
    // The negative half: a `setBar` that still wrote a width would produce the
    // right picture and two style invalidations per row per mouse-move, on the
    // one path this file is built around not having any.
    const from = source.indexOf('function setBar(index: number');
    expect(from, 'setBar is gone — this assertion is measuring nothing').toBeGreaterThan(0);
    const body = source.slice(from, source.indexOf('\n  }', from));
    expect(body).toContain('rowBytes[index] = bytes');
    expect(body).not.toContain('barWidth(');
    expect(body).not.toContain('style.width');
  });

  it('never divides the bar by the stat’s basis', () => {
    // ⚠️ THE WHOLE POINT, IN ONE LINE. `head.rowBasis` is the list's conserving
    // total; handing it to `barWidth` is the behaviour this change replaced, and
    // it is a one-word edit away in either direction.
    expect(source).not.toContain('barWidth(bytes, head.rowBasis)');
    expect(source).toContain('barWidth(bytes, widest)');
  });

  it('leaves EVERY percent-of-parent call site reading `head.rowBasis` exactly as before', () => {
    // ⚠️⚠️ THE INVARIANT THIS CHANGE WAS NOT ALLOWED TO TOUCH, PINNED BY COUNT
    // RATHER THAN BY PRESENCE. The row's spoken and printed share is ruling 9's
    // percent-of-parent and it conserves to the list's own total
    // (`rootRowBasis`, `listBasisLine`). Each row writer asks for it once; a
    // `toContain` would still pass if one of them were rewritten to the bar's
    // denominator, which is the exact tidy this block exists to stop.
    //
    // ⚠️ THREE SINCE THE WIRE LIST, NOT TWO, AND THE NUMBER MOVED FOR THE RIGHT
    // REASON: `writeChildRow` is a third writer and it takes the SAME basis, so
    // a child the map never drew states its share of the subject exactly as a
    // drawn one does. Raising the count without checking which writer appeared
    // would be the way this instrument stops measuring anything, so the writers
    // are named below rather than only counted.
    const sites = source.match(/percentOf\(bytes, head\.rowBasis\)/g) ?? [];
    expect(sites).toHaveLength(3);
    for (const writer of ['writeRow', 'writeHiddenRow', 'writeChildRow']) {
      const from = source.indexOf(`function ${writer}(`);
      expect(from, `${writer} is gone — this assertion is measuring nothing`).toBeGreaterThan(0);
      const body = source.slice(from, source.indexOf('\n  }', from));
      expect(body, `${writer} no longer takes the list's basis`).toContain(
        'percentOf(bytes, head.rowBasis)',
      );
    }
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE EYEBROW SAYS NOTHING NEW, AND THAT IS THE PROPERTY WORTH PINNING.  │
 * │                                                                          │
 * │  `INSIDE · 113 ITEMS` names the list under it for an eye that is           │
 * │  scanning the rail. Every fact in it is already published — the count by   │
 * │  the stats line, the list's identity by the tree's `aria-labelledby` — so  │
 * │  the element is `aria-hidden` and a listener hears the panel exactly as it │
 * │  did before. `.inspector__bar` is the same decision one element down.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('insideLabel — the eyebrow over the child list', () => {
  it('names the list and counts it, joined by the one separator', () => {
    // ⚠️ THE WORD IS `Inside` AND IT WAS `Contents`. `Visual target.dc.html`'s
    // rail draws `Inside · 33 items` over the list. It is the only piece of pin
    // 18 that could be implemented without data the renderer does not hold —
    // see this agent's report for the channel the rest of that pin needs.
    expect(insideLabel(113, false)).toBe(`Inside ${SEPARATOR} 113 items`);
    expect(insideLabel(1, false)).toBe(`Inside ${SEPARATOR} 1 item`);
  });

  it('is the stats line’s own count rather than a second spelling of one', () => {
    // ⚠️ `itemCountLine` OR NOTHING. The singular, the grouping and the
    // below-one-item rule are `lib/speech.ts`'s, and a panel that said "1 items"
    // in one place and "1 item" in another would be two composers where there
    // should be one.
    for (const n of [0, 1, 2, 999, 1000, 12_345]) {
      const count = itemCountLine(n);
      const expected = count === '' ? 'Inside' : `Inside ${SEPARATOR} ${count}`;
      expect(insideLabel(n, false)).toBe(expected);
    }
  });

  it('drops the dot with the count rather than leaving one hanging', () => {
    // A subject with nothing countable gets the word alone. A trailing `·` is
    // the separator failure the stats line's own pool is shaped to avoid.
    expect(insideLabel(0, false)).toBe('Inside');
    expect(insideLabel(-4, false)).toBe('Inside');
    expect(insideLabel(Number.NaN, false)).toBe('Inside');
    expect(insideLabel(0, false)).not.toContain(SEPARATOR);
  });

  it('suppresses the count at an exploded root, on `paintPercents`’ own rule', () => {
    // ⚠️⚠️ THE SAME SUPPRESSION, NOT A SECOND ONE. There the heading names the
    // promoted folder while the count is the ROOT cell's children — `System`,
    // `Library` and the root's own tail included — so the number under that name
    // says a mixture. The stats line already refuses it on that ground; a label
    // three elements down that printed it anyway would state the count in one
    // place and refuse it in another.
    expect(insideLabel(113, true)).toBe('Inside');
    expect(insideLabel(113, true)).not.toContain('113');
    // The negative half: the flag must actually be doing the work, or this is a
    // function that suppresses everything.
    expect(insideLabel(113, false)).toContain('113');
  });

  it('is title case in the source, because the stylesheet does the shouting', () => {
    // `.section-label` carries `text-transform: uppercase`. A string spelled
    // `CONTENTS` would be shouted twice — and would still be shouting the day
    // the class changes, with nothing left to explain why.
    expect(insideLabel(9, false)).toContain('Inside');
    expect(insideLabel(9, false)).not.toContain('INSIDE');
  });
});

/**
 * ⚠️ THE WIRING HALF OF THE EYEBROW AND OF THE TWO BUTTONS' TIERS — source text,
 * for the reason the two blocks above give: there is no DOM in this suite, so a
 * composer that is never called and a class that is never written both pass every
 * table test in this file.
 */
describe('what the rail actually mounts', () => {
  const source = readFileSync(INSPECTOR_TS, 'utf8');

  it('mounts the rail in the target render’s reading order', () => {
    // Order is the assertion, and three things about this line are load-bearing.
    //
    // ① THE EYEBROW IS IMMEDIATELY BEFORE THE TREE. Appended after it, it would
    //   label the buttons.
    // ② THE BADGES FOLLOW THE SHARES (pin 17). They used to lead them, which put
    //   two chips between the 34px figure and the line that explains it — the one
    //   place in the rail where two elements have to be read as one thing.
    // ③ A HAIRLINE SITS DIRECTLY OVER THE ACTIONS (pin 19), as an ELEMENT rather
    //   than a border on the row below it. `renderer-styles.test.ts` pins the
    //   absence of a `margin-top` on `.inspector__actions` and the absence of a
    //   `border` on it; a rule drawn there would have needed the first and would
    //   have passed the second only by picking the longhand it does not name.
    expect(source).toContain(
      'panel.append(percentBox, badgeBar, eyebrowEl, tree, actionRule, actionBar, summary, footnoteEl)',
    );
    // The separator is a real `<hr>` wearing the panel's existing hairline plus
    // one modifier for its spacing — not a second recipe for one line.
    expect(source).toContain("actionRule.className = 'inspector__rule inspector__rule--actions'");
  });

  it('wears `.section-label` rather than minting a fourth micro-label recipe', () => {
    expect(source).toContain("eyebrowEl.className = 'section-label inspector__eyebrow'");
  });

  it('keeps the eyebrow out of the accessibility tree, and asks the composer for its words', () => {
    // Both halves: `aria-hidden` so the count is not heard twice on a panel that
    // repaints on every mouse-move, and `insideLabel` so the words are the
    // composer's rather than a second spelling built at the element.
    expect(source).toContain("eyebrowEl.setAttribute('aria-hidden', 'true')");
    expect(source).toContain('setText(eyebrowEl, insideLabel(items, head.exploded))');
  });

  it('draws no label over an empty list', () => {
    // The design review's own finding, by name: closed leaves instead of headers
    // over void. A fold and a file have no children in the map, so the tree
    // beneath the heading is blank.
    expect(source).toContain('const on = visibleRows > 0');
  });

  it('gives `Add to bin` the bordered tier and `Reveal` the quiet one', () => {
    // ⚠️ THE SPLIT IS BETWEEN A CONSEQUENCE AND A DETOUR. `Add to bin` is the one
    // thing this rail does that CHANGES anything, so it keeps a box; `Reveal`
    // hands the subject to another application and alters nothing here, which is
    // the job `views/collector.ts` gives the same modifier on `Clear`.
    expect(source).toContain("collectButton.className = 'btn'");
    expect(source).toContain("revealButton.className = 'btn btn--quiet'");
  });

  it('gives neither of them the primary tier', () => {
    // ⚠️ THE NEGATIVE HALF, AND IT IS THE ONE THE RAIL'S OWN ARGUMENT RESTS ON:
    // inspecting is not an action, and a filled accent button under a read-out
    // that changes as the mouse moves puts the loudest control in the window
    // under a subject the user has not chosen. The accent has three documented
    // jobs and none of them is here.
    expect(source).not.toContain("collectButton.className = 'btn btn--primary'");
    expect(source).not.toContain("revealButton.className = 'btn btn--primary'");
  });

  it('spells no height for either button, because that is the stylesheet’s', () => {
    // `.inspector__actions .btn` states `--control-h-sm`. A number here would be
    // a second source of truth for a control step, in the file least able to see
    // the other three that wear `.btn`.
    expect(source).not.toContain('control-h-sm');
    expect(source).not.toMatch(/(collect|reveal)Button\.style/);
  });
});

// --- the methodology footnote -----------------------------------------------
//
// ⚠️ ITS TESTS MOVED TO `renderer-copy.test.ts` WITH THE CONSTANT. `FOOTNOTE`
// was declared in `views/inspector.ts` because `lib/` was another agent's tree,
// and the voice half of the block here existed only to cover for that: the
// static sweep reads `lib/*.ts`, so a sentence in a view was a sentence nothing
// checked. In `lib/scan-copy.ts` the sweep judges its voice with every other
// string, and the two SEMANTIC assertions — that it states both halves of the
// accounting claim, and that it says nothing about APFS clones — sit beside the
// constant they are about rather than in the test file for the one view that
// paints it.


// ---------------------------------------------------------------------------
// The list the map could not provide
// ---------------------------------------------------------------------------

/**
 * ⚠️ THE PANEL'S ROWS HAD ONE SOURCE — THE PICTURE — AND THE MEDIAN RAIL WAS
 * EMPTY.
 *
 * `fillRowsFromCells` scans the cells the map DREW, which answers nothing for a
 * tile the layout closed. Measured against the real `layoutTreemap` on the
 * deterministic mock at depth 3: 15 of 19 pointable `'node'` tiles show zero
 * rows at 904x689, 23 of 33 at the shipped 1176x778, 41 of 55 at the design
 * mock's 1600x1000 `[verified: run 2026-08-18]`. `tree:children` is the second
 * source; `useWireList` decides when it is used, and every one of its four
 * refusals is a different way for the panel to be wrong.
 */
describe('choosing between the map and the wire', () => {
  const LIST = { nodeId: 7, total: 40, rows: [] } as const;

  it('lets the map win wherever it drew anything at all', () => {
    // ⚠️ THE REFUSAL WITH THE MOST TO LOSE. The map's own children carry the
    // FOLD and HIDDEN SPACE — tiles rather than directory entries, on no wire
    // list anywhere — so a rail that preferred the wire whenever it had one
    // would drop `1,204 smaller items` and the volume's `hidden space`.
    expect(useWireList(LIST, 'node', 7, false, true)).toBe(false);
    // …and takes it the moment the map drew nothing.
    expect(useWireList(LIST, 'node', 7, false, false)).toBe(true);
  });

  it('refuses at the root cell, where the heading and the rows can be different folders', () => {
    // ⚠️ LAUNCH QA'S FINDING 3, ONE DOOR ALONG. At an exploded root the heading
    // names the promoted folder while the rows are a share of the whole map
    // (`HeaderFacts.rowBasis`), so listing the heading's own children there
    // would divide one folder's children by another folder's total. The root
    // also has nothing to gain: its children are depth 1 and are drawn whenever
    // the map drew anything.
    expect(useWireList(LIST, 'node', 7, true, false)).toBe(false);
  });

  it('refuses a synthetic subject, on both of the two fields that say so', () => {
    // A fold and hidden space carry `nodeId: -1` precisely so nothing can
    // address the parent directory by accident, and `-1 === -1` is a match this
    // must not make. The kind is asked as well as the id, on `canActOn`'s
    // argument — and each is asserted alone, so neither can be dropped while
    // the other covers for it.
    expect(useWireList({ nodeId: -1 }, 'smaller', -1, false, false)).toBe(false);
    expect(useWireList({ nodeId: -1 }, 'node', -1, false, false)).toBe(false);
    expect(useWireList({ nodeId: 7 }, 'hidden', 7, false, false)).toBe(false);
    expect(useWireList({ nodeId: 7 }, 'smaller', 7, false, false)).toBe(false);
  });

  it('refuses an answer that is about a different node, or no answer at all', () => {
    // The request is armed by a 200 ms hover settle and lands after the pointer
    // has moved on. Without this the rail would paint whatever arrived last
    // under whatever it is showing now — `detailsAreFor`'s own case, reused
    // rather than respelled.
    expect(useWireList(null, 'node', 7, false, false)).toBe(false);
    expect(useWireList({ nodeId: 8 }, 'node', 7, false, false)).toBe(false);
    expect(useWireList({ nodeId: 7 }, 'node', 7, false, false)).toBe(true);
  });

  it('refuses a subject id that is not a real index, whatever the list says', () => {
    for (const subject of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        useWireList({ nodeId: subject }, 'node', subject, false, false),
        `subject ${String(subject)} was accepted`,
      ).toBe(false);
    }
  });
});

describe('the wire row says what it is on the evidence it actually has', () => {
  it('takes the folder word from `isDir`', () => {
    // ⚠️ `badgeFolder`'s TWO-EVIDENCE RULE DOES NOT APPLY HERE AND THE
    // SUBSTITUTE IS STRONGER, NOT WEAKER. That rule exists because the map's
    // own answer — "it has children drawn under it" — is false of every tile on
    // the deepest drawn level. A wire row has no drawing at all, and the
    // snapshot's flag bit is both the only evidence there is and the evidence
    // `badgeFolder` itself prefers when `tree:details` has answered.
    expect(rowTypeWord(true)).toBe(PANEL.folder.spoken);
    expect(rowTypeWord(false)).toBe('');
    // …and the writer asks with that flag rather than with a drawn-children
    // guess it does not have. ⚠️ THE SECOND CLAUSE THIS BLOCK USED TO CHECK IS
    // GONE WITH THE COLOUR MODE: the class word was held to the fill's own
    // `>= 1` gate so a row could not say a class the bar declined to paint, and
    // both halves of that pairing left in one commit.
    expect(readFileSync(INSPECTOR_TS, 'utf8')).toContain('rowTypeWord(child.isDir),');
  });
});

/**
 * The plumbing, read as source text.
 *
 * ⚠️ THE SAME INSTRUMENT AND THE SAME LIMIT AS THE BLOCK ABOVE `writeRow`: there
 * is no DOM in this suite, so what is checked is that the writers and the
 * chooser are wired the way their arguments say. WHAT IT DOES NOT COVER: that
 * the rows appear on screen, that the eyebrow's number is the one printed, and
 * that a screen reader reads the child rows. Those are launch QA and the M7
 * pass.
 */
describe('the wire list is wired the way its argument says', () => {
  const source = readFileSync(INSPECTOR_TS, 'utf8');

  /** One closure function's body: from its signature to the next doc comment. */
  function bodyOf(name: string): string {
    const from = source.indexOf(`function ${name}(`);
    expect(from, `${name} is gone — this assertion is measuring nothing`).toBeGreaterThan(0);
    const to = source.indexOf('\n  /**', from);
    expect(to, `no function follows ${name} — the slice is the rest of the file`).toBeGreaterThan(from);
    return source.slice(from, to);
  }

  it('leaves the child row unaddressable on the map, which is what stops → and the highlight', () => {
    // ⚠️ THE ROW'S WHOLE CAPABILITY MODEL IS THESE TWO LINES. `rowNode` is real,
    // so Return re-roots, ⌫ stages and Reveal finds it — all nodeId-addressed.
    // `rowCell` is `-1`, so `descend` refuses it and `dispatchFocus` sends
    // `null`: the map is told about a row only when the map drew it.
    const body = bodyOf('writeChildRow');
    expect(body).toContain('rowCell[index] = -1');
    expect(body).toContain('rowNode[index] = child.nodeId');
  });

  it('tells the chart nothing about a row the chart did not draw', () => {
    // ⚠️ THE FAILURE THIS PREVENTS IS SILENT TODAY AND LOUD LATER. Sending an
    // undrawn node's id looks harmless — the chart's `nodeId → cell` index has
    // no entry — but the highlight is `hoverId ?? focusId`, so a `focusId` left
    // naming an undrawn node LIGHTS UP the moment a later relayout draws it.
    const body = bodyOf('dispatchFocus');
    expect(body).toContain('const cell = rowCell[index] ?? -1;');
    expect(body).toContain('node >= 0 && cell >= 0 ? node : null');
  });

  it('refuses → on a row with no cell, which is the rule it already had', () => {
    // Unchanged, and asserted because the wire list is the first thing to put
    // rows with `rowCell === -1` in front of a keyboard user who can act on
    // them. `descend` reads the cell, not the node.
    const body = bodyOf('descend');
    expect(body).toContain('const cellIndex = rowCell[keyFocus] ?? -1;');
    expect(body).toContain('if (cellIndex < 0 || !hasChildren(cellIndex)) return;');
  });

  it('heads the list with the same answer the list came from', () => {
    // ⚠️ THE EYEBROW AND THE ROWS ARE ONE CLAIM. `paintEyebrow` prints
    // `fillRows`' return value, so returning anything but the wire's own
    // `total` — the row count, or the tile's `closedCount` — would put a
    // heading over a list it does not count. Launch QA's finding 3.
    const body = bodyOf('fillRowsFromWire');
    expect(body).toContain('return wire.total;');
    expect(body).toContain('const dropped = wire.total - written;');
    expect(body).not.toContain('closedCount');
  });

  it('never lets a wire list and the closed tile’s note state two counts at once', () => {
    // ⚠️ TWO TRUE SENTENCES ABOUT TWO DIFFERENT FOLDERS. `closedNote` prints
    // `closedCount`, which counts the read-through chain's END plus the
    // siblings it stepped past; the list counts the subject's own children.
    // Measured on the mock at depth 3 they disagree on 0 of 15 closed tiles at
    // 904x689, 3 of 23 at 1176x778 and 8 of 41 at 1600x1000
    // `[verified: run 2026-08-18]`. Orchestrator ruling: print the one the
    // panel can enumerate; the tile keeps its own line on the canvas.
    expect(source).toContain("const note = listedFromWire ? '' : head.note;");
    expect(source).toContain("setText(noteEl, note);");
    expect(source).toContain("const showNote = note !== '';");
    // The negative half: the old unconditional write is gone, not shadowed.
    expect(source).not.toContain('setText(noteEl, head.note)');
  });

  it('keeps the closed tile’s note when the list that replaced it is empty', () => {
    // ⚠️ THE SUPPRESSION IS CONDITIONED ON ROWS ON SCREEN, NOT ON AN ANSWER
    // HAVING ARRIVED. An empty list says nothing about what is inside and the
    // note does, so dropping the note there would lose the only sentence left.
    // It cannot happen today — a tile is only closed over children — which is
    // why the condition is written as what it means rather than as the
    // constant that currently implies it.
    const body = bodyOf('fillRowsFromWire');
    expect(body).toContain('listedFromWire = out > 0;');
    expect(body).not.toContain('listedFromWire = true;');
  });

  it('resolves a wire row’s colour through the one function the drawn rows use', () => {
    // ⚠️ GOTCHA 12'S SHAPE, PRE-EMPTED — AND THE FUNCTION IT PINS MOVED WHEN THE
    // SECOND RULE LEFT. It used to be `fillFor`, split out of `rowFill` so a
    // wire row — a class, a share and its parent's branch, and no cell — could
    // reach the Kind branch without a second copy of the `>= 1` refusal, the
    // `kindAlpha` remap and the container-versus-leaf choice. With the Kind mode
    // gone there is one rule and `branchColor` IS it, so both call sites are
    // pinned to that rather than to a wrapper with nothing left to wrap.
    expect(bodyOf('rowFill')).toContain('return branchColor(cell.branch, isLeaf);');
    const wire = bodyOf('fillRowsFromWire');
    expect(wire).toContain('branchColor(branch, !row.isDir)');
    // The branch is the SUBJECT's, because `CellWire.branch` is inherited from
    // the depth-1 ancestor — which is why no branch rides the child wire.
    expect(wire).toContain('const branch = treemap.cells[target]?.branch ?? -1;');
    // The negative half: the wrapper is deleted rather than shadowed, and there
    // is exactly ONE resolver for both paths to have been pinned to.
    expect(source.match(/function fillFor\(/g) ?? []).toHaveLength(0);
    expect(source.match(/function branchColor\(/g) ?? []).toHaveLength(1);
  });

  it('cannot ask for more rows than the pool can hold', () => {
    // The wire asks main for `MAX_CHILD_ROWS` and adds at most one overflow
    // row, and the pool is `MAX_CHILD_ROWS + 3`. Asserted as arithmetic rather
    // than as a constant so a change to either number has to keep the relation.
    expect(bodyOf('fillRowsFromWire')).toContain(
      'wire.rows.length < MAX_CHILD_ROWS ? wire.rows.length : MAX_CHILD_ROWS',
    );
  });
});
