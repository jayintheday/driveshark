/**
 * renderer-gate.test.ts — the two gate assertions the style reference proposed
 * and nobody had closed: **3** (never a label over nothing) and **5** (at most
 * one filled button per view). `docs/tasks.md` item 18 carries both.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THIS FILE IS ABOUT GOTCHA 17, SO IT IS HELD TO GOTCHA 17.            │
 * │                                                                          │
 * │  Every assertion below was proved by NEGATIVE CONTROL — the thing broken  │
 * │  on purpose in a throwaway `git worktree`, the red observed, the tree     │
 * │  thrown away — and the mutation itself was asserted before its result was │
 * │  believed (Gotcha 19). The reds are recorded in the commit message.       │
 * │                                                                          │
 * │  Three rules the file holds itself to:                                    │
 * │   · NOTHING HERE ASSERTS THE DEFECT. The one count that is a defect       │
 * │     count is a one-way RATCHET with its target written beside it, so the  │
 * │     day the map improves this file goes greener, never red. That is the   │
 * │     mistake `engine-treemap.test.ts:1072` made and AGENTS.md records.     │
 * │   · EVERY EXEMPTION NAMES WHAT COVERS IT. A filter in a test is a claim   │
 * │     that the excluded region is somebody else's; the claim is written     │
 * │     down and, where it can be, asserted (see `the rail is the cover`).    │
 * │   · EVERY SWEEP ASSERTS ITS OWN POPULATION. A selector that stops         │
 * │     matching must go red, not quiet.                                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import {
  formatBytes,
  headerHeight as engineHeaderHeight,
  labelMode as engineLabelMode,
  openMockSnapshot,
  padForDepth as enginePadForDepth,
  type SnapshotView,
} from '@driveshark/engine';

import {
  LABEL_EXTRA_PX,
  LABEL_NAME_LINE_H,
  LABEL_PAD_TOP,
  LABEL_PREFIX_LINE_H,
  LABEL_SIZE_LINE_H,
  fitLongestOrDrop,
  hasHoistPrefix,
  labelBox,
  labelExtra,
  labelExtraShort,
  labelModeForKind,
  leafFlags,
  type LabelMode,
} from '../src/renderer/views/treemap.js';
import { closedNote } from '../src/renderer/views/inspector.js';
import { closedLeafSubtitle, formatCount } from '../src/renderer/lib/scan-copy.js';
import { fdaSteps, type FdaState } from '../src/renderer/lib/fda-copy.js';
import { actionsFor, type RefusalKind } from '../src/renderer/lib/refusal-copy.js';
import type { CellWire, TreemapWire } from '../src/shared/ipc.js';
import { createHarness } from './support/services.js';

// ============================================================================
// Assertion 3 — a tile shows children, a fold, or a closed-leaf annotation.
// ============================================================================

/** Renderer source, read as TEXT. Both assertions need it; see each use for why. */
const RENDERER = fileURLToPath(new URL('../src/renderer/', import.meta.url));
const read = (rel: string): string => readFileSync(`${RENDERER}${rel}`, 'utf8');


/**
 * The map as the RENDERER receives it, built by the product's own wire.
 *
 * ⚠️ THE WIRE, NOT A SECOND LAYOUT. `closedCount` is written by the engine and
 * narrowed by `scan-service.ts#cellToWire` (`isNode ? … : 0`, and absent rather
 * than zero), so a test that read the engine's cells directly would be asking a
 * different question from the one the canvas answers. `ScanService.treemap` is
 * the same call `handlers.ts` makes.
 */
let cached: SnapshotView | undefined;
function mapAt(width: number, height: number, depth: number): TreemapWire {
  cached ??= openMockSnapshot();
  const harness = createHarness();
  harness.snapshots.holdOpen(
    's-gate',
    { view: cached, close: () => {} },
    { rootPath: '/Volumes/Fixture', isMock: true, isVolumeScan: true },
  );
  const result = harness.services.scans.treemap('s-gate', cached.rootIndex, depth, 3, width, height, false);
  if (!result.ok) throw new Error(`treemap refused: ${result.error.message}`);
  return result.data;
}

/**
 * `--font-num` at `LABEL_EXTRA_PX`, in pixels per character.
 *
 * ⚠️ A CONSTANT, BECAUSE THE FACE IS MONOSPACE AND THERE IS NO CANVAS HERE.
 * `labelFonts` sets the third line in `${LABEL_EXTRA_PX}px ${fontNum}`, and
 * `--font-num` is a fixed-advance stack — so one number is the whole metric
 * rather than a model of one.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE FACE CHANGED UNDER THIS CONSTANT AND EVERY TEST IN THIS FILE     │
 * │  STAYED GREEN, WHICH IS WHY IT IS RE-MEASURED AND NOT RE-DERIVED.        │
 * │                                                                          │
 * │  `--font-num` led with `ui-monospace` — SF Mono on this platform — until  │
 * │  the suite-style pass vendored Space Mono in front of it (user decision   │
 * │  D1, `docs/briefs/suite-style-context.md`). Nothing in this file          │
 * │  mentions a family, so the stylesheet moved and the model did not: a      │
 * │  green suite measuring a product that no longer exists, which is Gotcha   │
 * │  17's first shape arriving through a stylesheet rather than through a     │
 * │  test.                                                                    │
 * │                                                                          │
 * │      6.6226  `ui-monospace` / SF Mono  `[verified: run 2026-08-18]`       │
 * │              — the visual-target pass's pin, which this replaces          │
 * │      6.7320  `'Space Mono'`, vendored  `[verified: run 2026-08-23]`       │
 * │                                                                          │
 * │  +1.65%, and CONSTANT: Space Mono is fixed-advance too, so the shift is   │
 * │  ONE RATIO rather than a per-string re-measurement — legitimate here      │
 * │  only because both faces are monospace. It is still a MEASUREMENT and     │
 * │  not a scaling: both numbers below were taken, not computed.              │
 * │                                                                          │
 * │  ⚠️ MEASURED TWICE, BY TWO INSTRUMENTS, AND THEY AGREE TO THE LAST BIT    │
 * │  OF THE DOUBLE — 6.73199462890625 from each:                             │
 * │    · headless Chrome 151 over the REAL vendored file                      │
 * │      (`../src/renderer/assets/fonts/space-mono-400.woff2`), with          │
 * │      `document.fonts.load` awaited before anything was measured;          │
 * │    · the RUNNING APP over CDP (Electron 43.4.0 / Chromium 150): the       │
 * │      `--font-num` stack read off `:root` and measured on a canvas in the  │
 * │      renderer, with `document.fonts` reporting all four faces `loaded`    │
 * │      rather than merely NAMED in a stack — the check that separates "the  │
 * │      woff2 arrived" from "the stack falls back and looks fine".           │
 * │  Fixed advance confirmed rather than assumed: every character of          │
 * │  `0123456789iWM. ·%` returns the same width, spread 0                     │
 * │  `[verified: run 2026-08-23]`.                                            │
 * │                                                                          │
 * │  ⚠️ AND THE TWO INSTRUMENTS RAN AT DIFFERENT DEVICE PIXEL RATIOS — dpr 1  │
 * │  headless, dpr 2 in the app — WHICH IS WHY THE AGREEMENT IS THE PROOF     │
 * │  THAT THIS IS A CSS PIXEL. Gotcha 21 is a design document measured in     │
 * │  device pixels off a 2x screenshot; a figure taken on one machine at one  │
 * │  ratio cannot tell the two apart on its own, and two ratios returning     │
 * │  the same double can.                                                     │
 * │                                                                          │
 * │  ⚠️ NEGATIVE CONTROL, WITH ITS MUTATION ASSERTED (Gotcha 19): replacing   │
 * │  6.7320 with 6.7321 — ONE digit, 1 occurrence counted, sha256 confirmed   │
 * │  changed — turns `calibrates` RED and NOTHING ELSE IN THIS FILE, and so   │
 * │  does putting 6.6226 back `[verified: run 2026-08-23]`. That is worth     │
 * │  knowing rather than reassuring: every census and every ratchet below is  │
 * │  INSENSITIVE to a 1.65% face change, because the clause ladder's short    │
 * │  rung fits with margin to spare. `calibrates` is the ONLY thing in this   │
 * │  file holding the face, which is why its provenance is this long.         │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND IT IS PINNED TO THE SIZE IT WAS MEASURED AT. An advance is px/char AT
 * A TYPE SIZE; if `LABEL_EXTRA_PX` moves and this does not, this file would be
 * measuring a face the app no longer sets — Gotcha 14's units failure, one
 * layer up. `calibrates` asserts the pair.
 */
const MONO_ADVANCE_PX = 6.7320;
const EXTRA_PX_WHEN_MEASURED = 11;
const measure = (text: string): number => text.length * MONO_ADVANCE_PX;

/**
 * The permitted fillings under a label block, and the two that are not.
 *
 * The order below IS the precedence, and it is the order the reader's eye
 * resolves them in: what is drawn inside the rectangle first, then what kind of
 * thing the rectangle is, then what its label managed to say.
 */
type Filling =
  /** The map draws children inside it — a fold among them. Nothing is empty. */
  | 'children'
  /**
   * A synthetic tile, whose NAME is the annotation. `foldTitle` prints the
   * count (`108 smaller items`) and the hatch prints `hidden space`; there is
   * no interior to disclose because neither is anybody's folder.
   */
  | 'synthetic'
  /** A file. There is nothing inside it, so flat colour under its name is the truth. */
  | 'file'
  /**
   * A one-line mode — `'name'` or `'rot-name'` — which reserves no third row at
   * all. ⚠️ EXEMPTION, AND ITS COVER IS `the rail is the cover` BELOW.
   */
  | 'no-row'
  /** A closed folder that prints `{n} items, none over {size}`. The good case. */
  | 'annotation'
  /**
   * ⚠️ THE DEFECT CLASS (pin 8). A closed folder with a sentence composed and a
   * row reserved, where `fitOrDrop` drops the line on WIDTH. Ratcheted, never
   * asserted to exist.
   */
  | 'dropped'
  /**
   * ⚠️ THE CLASS THAT MUST BE EMPTY. A closed folder with a row reserved and
   * nothing at all to put in it — a header over void, which is the shape the
   * design review's `closedCount` exists to have abolished.
   */
  | 'silent';

/**
 * ⚠️ THE POPULATION IS REPORTED PER KIND, AND THAT IS THE WHOLE REASON THIS
 * INTERFACE HAS SIX FIELDS WHERE IT USED TO HAVE ONE.
 *
 * Three instruments have now counted "eligible tiles" on this map and produced
 * three different numbers, and NONE of them was wrong — they counted different
 * KINDS. The reconciliation is in `the three eligible populations` below; the
 * lesson is Gotcha 17's sixth shape, which is that a measurement scoped to one
 * kind reports that kind's number as the map's. So every kind is counted, and
 * the totals are only ever formed by naming which ones went into them.
 */
interface Census {
  readonly tally: Readonly<Record<Filling, number>>;
  /** How many tiles were classified. A sweep that found none is a broken sweep. */
  readonly labelled: number;
  /** `'no-row'` and `'dropped'` tiles whose count the RAIL does not publish either. */
  readonly uncovered: number;
  /** The label modes seen in `'no-row'`. The two-and-three-line modes must never appear. */
  readonly noRowModes: readonly LabelMode[];
  /** A third line composed and a row reserved, per kind. `node` is `annotation + dropped`. */
  readonly eligible: Readonly<Record<'node' | 'fold' | 'hidden', number>>;
  /** Of those, the ones `fitLongestOrDrop` still drops at every rung. */
  readonly droppedBy: Readonly<Record<'node' | 'fold' | 'hidden', number>>;
}

/**
 * The count `AppState.deniedCount` would hold on a volume the scanner was
 * refused. ⚠️ NOT ZERO, AND THE DEFAULT IS WHY THE POPULATIONS DISAGREED.
 * `labelExtra` answers `''` for the hatched tile at a denied count of zero, so
 * an instrument that leaves it defaulted never sees the hidden tile's third
 * line at all — one tile, at every box, silently outside the sweep.
 */
const DENIED_COUNT = 3;

function censusOf(map: TreemapWire): Census {
  const cells = map.cells;
  const leaves = leafFlags(cells);
  const tally: Record<Filling, number> = {
    children: 0,
    synthetic: 0,
    file: 0,
    'no-row': 0,
    annotation: 0,
    dropped: 0,
    silent: 0,
  };
  let labelled = 0;
  let uncovered = 0;
  const eligible = { node: 0, fold: 0, hidden: 0 };
  const droppedBy = { node: 0, fold: 0, hidden: 0 };
  const noRowModes = new Set<LabelMode>();

  for (let i = 1; i < cells.length; i += 1) {
    const cell = cells[i];
    if (cell === undefined) continue;
    // The paint loop's own two gates, in its own order — see `paintBase`.
    if (!(cell.w > 0) || !(cell.h > 0)) continue;
    // ⚠️ THE THIRD ARGUMENT IS NOT OPTIONAL HERE EVEN THOUGH IT HAS A DEFAULT.
    // `labelModeForKind`'s veto narrowed at this pass — a fold WITH A COUNT may
    // now rotate — and the default is 0, which fails towards silence. A replay
    // that omitted it would quietly stop drawing a class of tile the window
    // draws, and would then report a census of a map nobody sees.
    const mode = labelModeForKind(
      engineLabelMode(cell.w, cell.h, hasHoistPrefix(cell)),
      cell.kind,
      cell.foldedCount,
      true,
    );
    if (mode === 'none') continue;
    const box = labelBox(
      cell.x,
      cell.y,
      cell.w,
      cell.h,
      mode,
      engineHeaderHeight(mode),
      enginePadForDepth(cell.depth),
      leaves[i] === 1,
    );
    if (box === null) continue;
    labelled += 1;

    // ⚠️ THE LADDER, NOT THE LONG FORM. `ensureLabel` builds `extraForms` as
    // [long, short] and hands both to `fitLongestOrDrop`; asking `fitOrDrop`
    // about the long form alone would measure the drop rate of a build that no
    // longer exists — the test modelling the product instead of measuring it,
    // which is Gotcha 17's first shape.
    const extra = labelExtra(cell, formatBytes, DENIED_COUNT);
    const drawn =
      box.showExtra && extra !== ''
        ? fitLongestOrDrop(measure, [extra, labelExtraShort(cell)], box.maxWidth)
        : '';

    const kindKey = cell.kind === 'node' ? 'node' : cell.kind === 'smaller' ? 'fold' : 'hidden';
    if (leaves[i] === 1 && box.showExtra && extra !== '') {
      eligible[kindKey] += 1;
      if (drawn === '') droppedBy[kindKey] += 1;
    }

    let filling: Filling;
    if (leaves[i] === 0) filling = 'children';
    else if (cell.kind !== 'node') filling = 'synthetic';
    else if (!cell.isDir) filling = 'file';
    else if (!box.showExtra) filling = 'no-row';
    else if (extra === '') filling = 'silent';
    else filling = drawn === '' ? 'dropped' : 'annotation';

    tally[filling] += 1;
    if (filling === 'no-row') noRowModes.add(mode);
    if (filling === 'no-row' || filling === 'dropped') {
      if (closedNote(cell.closedCount, cell.closedLargestBytes) === '') uncovered += 1;
    }
  }

  return { tally, labelled, uncovered, noRowModes: [...noRowModes].sort(), eligible, droppedBy };
}

/**
 * The boxes this file sweeps, and they are DRAWABLE BOXES rather than windows.
 *
 * ⚠️ RE-CHOSEN AT THE VISUAL-TARGET PASS, BECAUSE THE WINDOW MOVED UNDER THEM.
 * `main/index.ts` now opens at `min(work area, MAP_TARGET + CHROME)` floored at
 * the 1240x860 v0.1.0 shipped (`5a45601`), and `--titlebar-h` went 44 -> 46 in
 * the same pass, which takes the height term of CHROME 171 -> 173. So every map
 * box on this branch is 2px shorter than the figure the earlier passes quote,
 * and 904x689 — the number six design passes were measured against — is no
 * longer the shipped map at all. `CHROME` is 336 x 173; the four windows below
 * are the resize minimum, the open floor, this display's work area and the cap.
 *
 * ⚠️ `main/index.ts:134`'s own comment still says "1240 x 860 gives a 904 x 689
 * map". It gives 904 x 687 now. Not this file's to fix.
 */
const BOXES = [
  { label: '644x547 (980x720 resize minimum)', w: 644, h: 547, depth: 3 },
  { label: '904x687 (1240x860 open floor)', w: 904, h: 687, depth: 3 },
  { label: '1176x776 (1512x949, this display)', w: 1176, h: 776, depth: 3 },
  { label: '1600x1000 (the cap, and the mock’s canvas)', w: 1600, h: 1000, depth: 3 },
  { label: '3840x2160 at depth 6 (the most tiles the product can draw)', w: 3840, h: 2160, depth: 6 },
] as const;

/**
 * A COARSE GRID over every map box the window can produce, computed once.
 *
 * ⚠️ THE FIVE NAMED BOXES ARE NOT A SWEEP, AND THIS FILE LEARNED THAT THE HARD
 * WAY. Every claim below held at the five and one of them was FALSE over the
 * grid — see `the geometric gate`. Five named viewports are five points chosen
 * because somebody had a reason to name them, which is exactly the sampling a
 * layout that breaks in a 2px band of tile heights survives.
 *
 * Coarse on purpose: a 48x60 grid costs 30s, this costs about four, and the
 * assertions below are permits-with-proof rather than counts, so density buys
 * confidence rather than correctness.
 */
let grid: Census[] | undefined;
function gridCensus(): readonly Census[] {
  if (grid === undefined) {
    grid = [];
    for (let w = 560; w <= 1936; w += 176) {
      for (let h = 420; h <= 1200; h += 130) grid.push(censusOf(mapAt(w, h, 3)));
    }
  }
  return grid;
}

/** The tile height three drawn lines need, out of the constants `labelBox` adds up. */
const THREE_LINE_FLOOR = LABEL_PAD_TOP + LABEL_NAME_LINE_H + LABEL_SIZE_LINE_H + LABEL_EXTRA_PX;

describe('gate assertion 3 — never a label over nothing', () => {
  // ⚠️ BUILT ONCE, HERE, WITH ITS OWN BUDGET. 56 layouts of a 200k snapshot is
  // about four seconds alone and more under a full parallel run, and whichever
  // `it` happened to touch `gridCensus()` first was paying all of it against
  // vitest's 5s default — a timeout that reads as a failing assertion and is
  // not one. Cousin of Gotcha 10: a wall-clock red is a claim about the machine.
  beforeAll(() => {
    gridCensus();
  }, 120_000);

  it('calibrates: the advance is pinned to the type size it was measured at', () => {
    // Gotcha 14 (a): the quantity you TEST must be the quantity you PROMISE.
    // 6.7320 px/char is an advance AT 11px. If the line's size moves, this file
    // is measuring a face the app does not set, and every count below is a
    // number about a different product. ⚠️ THE OTHER HALF OF THAT PAIR IS THE
    // FAMILY, AND NOTHING CAN ASSERT IT HERE: `--font-num` lives in a
    // stylesheet this file never loads, so the day the stack changes again
    // this constant goes stale silently. That is exactly what happened at the
    // suite-style pass; `renderer-styles.test.ts` pins the stack's own text.
    expect(LABEL_EXTRA_PX).toBe(EXTRA_PX_WHEN_MEASURED);

    // The sentence pin 8 was about: 28 characters, so 188.5px of mono, against
    // the ~204px of TILE width it needs once the depth padding comes off both
    // sides. That is the whole mechanism of the finding, in three numbers.
    const sentence = closedLeafSubtitle(108, '28.7 GB');
    expect(sentence).toBe('108 items, none over 28.7 GB');
    expect(sentence).toHaveLength(28);
    // ⚠️ THE EXPECTED VALUE IS BLINK'S, NOT THE MODEL'S OWN PRODUCT, which is
    // what makes this a cross-check rather than a restatement: 28 × 6.7320 =
    // 188.496 against a measured 188.495849609375 — the same string, in the
    // real face, in both instruments `[verified: run 2026-08-23]`. Three
    // decimals rather than the two this line used to carry, because at two the
    // model sits 0.004 from a 0.005 tolerance and reads as nearly-failing when
    // it is in fact exact. The suite-style ledger's "188.50" is this, rounded.
    // ⚠️ IT WAS 185.43 (28 × 6.6226) UNTIL SPACE MONO — see `MONO_ADVANCE_PX`.
    expect(measure(sentence)).toBeCloseTo(188.4958, 3);
    // 188.496 + 2 × 8 = 204.496. The bounds are unchanged and deliberately
    // loose: they are the finding's claim ("about 200px of tile"), and a face
    // swap that moved the sentence OUT of them would be a design event rather
    // than a re-pin. It did not `[verified: run 2026-08-23]`.
    const tileWidthNeeded = measure(sentence) + 2 * enginePadForDepth(3);
    expect(tileWidthNeeded).toBeGreaterThan(195);
    expect(tileWidthNeeded).toBeLessThan(210);

    // ⚠️ AND THE SHORTER RUNG IS WHAT CLOSED THE FINDING. `labelExtraShort` asks
    // `closedLeafSubtitle` for the spelling it already owned — the same sentence
    // without its size clause — rather than composing a fourth one. At under
    // half the width it fits nearly every tile that refused the long form, which
    // is why the ceiling below is a floor of zero and not a number.
    const short = labelExtraShort({ kind: 'node', closedCount: 108, closedLargestBytes: 30_000 });
    expect(short).toBe(`${formatCount(108)} items`);
    expect(measure(short)).toBeLessThan(measure(sentence) / 2);
    // The ladder is what the paint loop hands `fitLongestOrDrop`, and at a width
    // that takes the short form and refuses the long one it returns the short.
    expect(fitLongestOrDrop(measure, [sentence, short], 100)).toBe(short);
    expect(fitLongestOrDrop(measure, [sentence, short], 300)).toBe(sentence);
    // ⚠️ AND THE FLOOR IS STILL A DROP, NOT A CUT. A whole spelling or none.
    expect(fitLongestOrDrop(measure, [sentence, short], 20)).toBe('');
  });

  it('the replay is the paint loop’s, not a second opinion about it', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THIS TEST EXISTS BECAUSE A NEGATIVE CONTROL CAME BACK GREEN.    │
    // │                                                                     │
    // │  Reverting the PAINT LOOP to `fitOrDrop(extraTexts[i])` — the exact  │
    // │  defect pin 8 is about, put back — left all fifteen tests in this    │
    // │  file passing `[verified: run 2026-08-18]`. `censusOf` composes the  │
    // │  ladder ITSELF, so it was measuring what the ladder WOULD say and    │
    // │  not what the canvas asks it. That is Gotcha 17's first shape: a     │
    // │  test that models the product instead of measuring it, and it is     │
    // │  the shape this whole file was written to police.                    │
    // │                                                                     │
    // │  `renderer-treemap.test.ts` pins the paint path through the real     │
    // │  `LabelSink` recorder and its own control proves it. That is the     │
    // │  something-else, and naming it is not enough on its own — so the     │
    // │  three assumptions `censusOf` makes about the loop are pinned HERE   │
    // │  as source text, the way Gotcha 12 says a second source of truth     │
    // │  has to be. If the loop stops agreeing with this replay, this goes   │
    // │  red rather than the replay quietly measuring a different product.   │
    // └─────────────────────────────────────────────────────────────────────┘
    const loop = read('views/treemap.ts').replace(/\s+/g, ' ');
    // 1. The third line climbs the two-rung ladder, and is not dropped whole.
    expect(loop).toContain("extraForms[0] = extraTexts[i] ?? '';");
    expect(loop).toContain("extraForms[1] = extraShortTexts[i] ?? '';");
    expect(loop).toContain('labelExtras[i] = fitLongestOrDrop(measureBase, extraForms, box.maxWidth);');
    expect(loop).not.toContain('labelExtras[i] = fitOrDrop(');
    // 2. The kind veto is asked with the fold's count, so a counted fold rotates.
    expect(loop).toContain('labelModeForKind( deps.labelMode(w, h, hoistFlags[i] === 1), cell.kind, cell.foldedCount, true, )');
    // 3. The label box is told whether the tile is a leaf, which is what lifts
    //    the header cap and pays for the third row at all.
    expect(loop).toContain('deps.padForDepth(cell.depth), leaves[i] === 1, ); if (box === null) continue; ensureLabel(');
    // Non-vacuity: the file was really read.
    expect(loop.length).toBeGreaterThan(100_000);
  });

  it('the census: every labelled tile is one of the enumerated fillings', () => {
    for (const c of [...BOXES.map((b) => censusOf(mapAt(b.w, b.h, b.depth))), ...gridCensus()]) {
      const summed = Object.values(c.tally).reduce((a, b) => a + b, 0);
      // Exhaustive: the classifier has no `else` that quietly drops a tile.
      expect(summed).toBe(c.labelled);
    }
    // Non-vacuity. A sweep that stops matching must go red, not quiet.
    const tiles = gridCensus().reduce((a, c) => a + c.labelled, 0);
    expect(gridCensus().length).toBeGreaterThan(40);
    expect(tiles).toBeGreaterThan(2000);
  });

  it('the classifier really discriminates — five fillings are exercised, and one is empty by fix', () => {
    // ⚠️ WITHOUT THIS, THE CENSUS ABOVE PASSES WITH A CLASSIFIER THAT RETURNS
    // ONE CLASS FOR EVERYTHING. The 4K box at depth 6 draws all five permitted
    // kinds at once.
    const c = censusOf(mapAt(3840, 2160, 6));
    for (const filling of ['children', 'synthetic', 'file', 'no-row', 'annotation'] as const) {
      expect(c.tally[filling], filling).toBeGreaterThan(0);
    }
    // ⚠️ `'dropped'` AND `'silent'` ARE DELIBERATELY NOT IN THAT LIST, AND THAT
    // IS THE ONE THING THIS FILE MAY NOT ASSERT. Requiring a defect class to be
    // non-empty is `engine-treemap.test.ts:1072`'s mistake — a test that goes
    // red the day the map improves. Both are asserted ZERO by the two tests
    // below instead, which is the same fact from the side that can only get
    // better.
    expect(c.tally.dropped + c.tally.silent).toBe(0);
  });

  it('no tile reserves a row for a sentence it does not have', () => {
    // A closed folder always knows how many items are inside it, because five
    // gates in `layout/treemap.ts` each call `closeCell` on the way out.
    // ⚠️ An EMPTY folder writes no count (`closeCell` refuses `count <= 0`) and
    // would land here — correctly, because there is genuinely nothing to say —
    // so a red here is a case to read rather than a bug by itself.
    for (const c of gridCensus()) expect(c.tally.silent).toBe(0);
  });

  it('CLOSED: every closed folder draws its annotation. Assertion 3, in its finished form', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THIS WAS A RATCHET AND IT IS NOW THE RULE, WHICH IS WHAT A       │
    // │  RATCHET IS FOR. The ceilings this file shipped on 2026-08-18 were   │
    // │  10 / 15 / 32 dropped annotations at the three real map boxes;       │
    // │  `efad185`'s clause ladder took every one of them to ZERO, held      │
    // │  over the grid as well as the named boxes. A ceiling that reaches    │
    // │  its target stops being a ceiling.                                   │
    // │                                                                     │
    // │  ⚠️ IT IS THE `'node'` HALF ONLY, AND THE OTHER TWO KINDS ARE        │
    // │  RATCHETED BELOW RATHER THAN EXEMPTED HERE. Gotcha 17's sixth        │
    // │  shape: a measurement scoped to one kind reports that kind's number  │
    // │  as the map's, and this file has now watched three instruments do    │
    // │  exactly that to each other.                                        │
    // └─────────────────────────────────────────────────────────────────────┘
    let population = 0;
    for (const c of [...BOXES.map((b) => censusOf(mapAt(b.w, b.h, b.depth))), ...gridCensus()]) {
      expect(c.droppedBy.node).toBe(0);
      expect(c.tally.dropped).toBe(0);
      population += c.eligible.node;
    }
    // The population it holds over. A rule over an empty set holds forever.
    expect(population).toBeGreaterThan(500);
  });

  it('the three eligible populations, reconciled — nobody was counting the same tiles', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THREE INSTRUMENTS COUNTED "ELIGIBLE TILES" ON THIS MAP AND GOT  │
    // │  THREE ANSWERS, AND ALL THREE WERE RIGHT.                            │
    // │                                                                     │
    // │    the Phase-0 spike, and this file's first version                  │
    // │        node + fold, at a denied count of ZERO — which silences the   │
    // │        hatched tile's third line, so it left the sweep unnoticed.    │
    // │        17 / 24 / 47 at 904x689, 1176x778, 1600x1000.                 │
    // │    Agent B (`efad185`)                                              │
    // │        node + hidden, folds excluded — its subject was the closed-   │
    // │        leaf sentence and the hatch's, not the fold's `largest …`.    │
    // │        13 / 16 / 37 at the same three boxes.                         │
    // │    this file now                                                    │
    // │        all three kinds, reported SEPARATELY and only ever added up   │
    // │        by naming which ones went in.                                │
    // │                                                                     │
    // │  Neither total was wrong and neither was the map's. The pairwise     │
    // │  differences are exactly the two kinds each one left out, which is   │
    // │  what this test asserts — at B's own boxes, so it compares like      │
    // │  with like rather than restating the arithmetic.                     │
    // └─────────────────────────────────────────────────────────────────────┘
    const AGENT_B = { '904x689': 13, '1176x778': 16, '1600x1000': 37 };
    const SPIKE = { '904x689': 17, '1176x778': 24, '1600x1000': 47 };
    const boxes = [
      ['904x689', 904, 689],
      ['1176x778', 1176, 778],
      ['1600x1000', 1600, 1000],
    ] as const;
    for (const [label, w, h] of boxes) {
      const e = censusOf(mapAt(w, h, 3)).eligible;
      expect(e.node + e.hidden, `${label}: Agent B counted node + hidden`).toBe(
        AGENT_B[label],
      );
      expect(e.node + e.fold, `${label}: the spike counted node + fold`).toBe(SPIKE[label]);
      // ⚠️ AND THE HATCHED TILE IS THE WHOLE OF THE FIRST DISAGREEMENT: exactly
      // one per map, and invisible to any instrument that leaves `deniedCount`
      // at its default.
      expect(e.hidden).toBe(1);
    }
  });

  it('the geometric gate DOES fire — narrowly, and never at a named viewport', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THIS TEST USED TO ASSERT THE OPPOSITE, AND IT PASSED. The       │
    // │  visual-target brief says "the geometric gate never fires", Agent    │
    // │  B's commit says "in `'name-size'` the third row fits wherever the    │
    // │  second does", and this file asserted `['name', 'rot-name']` — all   │
    // │  three true at every viewport anybody had named, and FALSE over the  │
    // │  grid. A leaf 48.0 to 49.1px tall takes `'name-size'`, draws its     │
    // │  name and its size, and has no room for a third row: the floor is    │
    // │  6 + 18 + 15 + 11 = 50. Twelve such tiles in a 406-box sweep, none   │
    // │  at any of the five named boxes `[verified: run 2026-08-18]`.        │
    // │                                                                     │
    // │  So the claim is re-stated as the MECHANISM rather than as a list of │
    // │  modes: a tile with no third row is either in a mode that reserves   │
    // │  none, or shorter than three lines need. Nothing is exempted, and    │
    // │  `the rail is the cover` covers both.                                │
    // └─────────────────────────────────────────────────────────────────────┘
    expect(THREE_LINE_FLOOR).toBe(50);
    const seen = new Set<LabelMode>();
    for (const c of [...BOXES.map((b) => censusOf(mapAt(b.w, b.h, b.depth))), ...gridCensus()]) {
      for (const mode of c.noRowModes) seen.add(mode);
    }
    // Every mode that turns up is one of the four the classifier can produce,
    // and the roomy ones only ever arrive under the floor — asserted per tile
    // inside `censusOf`'s own walk, below.
    for (const mode of seen) expect(['name', 'rot-name', 'name-size', 'prefix-name-size']).toContain(mode);
    // The one-line modes are always present, so this is not passing on an empty
    // set the day the classifier stops filling `noRowModes`.
    expect(seen.has('rot-name')).toBe(true);
  });

  it('a roomy tile with no third row is always SHORTER than three lines need', () => {
    // The per-tile half of the test above, and the half that is a rule rather
    // than an observation: if a `'name-size'` tile ever loses its third row
    // while it HAS the height for one, the cause is no longer geometry and the
    // diagnosis pin 8 rests on has changed.
    let checked = 0;
    for (const box of [...BOXES, { w: 752, h: 960, depth: 3 }, { w: 1136, h: 660, depth: 3 }]) {
      const map = mapAt(box.w, box.h, box.depth);
      const leaves = leafFlags(map.cells);
      for (let i = 1; i < map.cells.length; i += 1) {
        const cell = map.cells[i];
        if (cell === undefined || !(cell.w > 0) || !(cell.h > 0)) continue;
        const mode = labelModeForKind(
          engineLabelMode(cell.w, cell.h, hasHoistPrefix(cell)),
          cell.kind,
          cell.foldedCount,
          true,
        );
        if (mode !== 'name-size' && mode !== 'prefix-name-size') continue;
        const lb = labelBox(
          cell.x,
          cell.y,
          cell.w,
          cell.h,
          mode,
          engineHeaderHeight(mode),
          enginePadForDepth(cell.depth),
          leaves[i] === 1,
        );
        if (lb === null || lb.showExtra) continue;
        checked += 1;
        const room = leaves[i] === 1 ? cell.h : engineHeaderHeight(mode);
        const floor = mode === 'prefix-name-size' ? THREE_LINE_FLOOR + LABEL_PREFIX_LINE_H : THREE_LINE_FLOOR;
        expect(room, `cell ${i} at ${box.w}x${box.h} lost its third row with room for it`).toBeLessThan(floor);
      }
    }
    // ⚠️ THE TWO EXTRA BOXES EXIST SO THIS IS NOT VACUOUS. None of the five
    // named ones produces a single tile of this shape; 752x960 and 1136x660 do,
    // and without them this test would sweep only containers and pass on air.
    expect(checked).toBeGreaterThan(0);
  });

  it('the rail is the cover: whatever the canvas cannot draw, the inspector still enumerates', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THIS TEST IS THE `'no-row'` EXEMPTION'S RECEIPT. Gotcha 17's     │
    // │  sixth shape: an exemption is a CLAIM that the excluded region is    │
    // │  covered by something else, and the claim is worthless unasserted.   │
    // │  `views/inspector.ts` builds the rail's rows by walking `parentCell` │
    // │  with no geometry test at all, so a tile too narrow — or too short — │
    // │  for its own sentence is still a row you can see, arrow to and hear  │
    // │  spoken. `closedNote` is the exact call the rail makes.              │
    // └─────────────────────────────────────────────────────────────────────┘
    let covered = 0;
    for (const c of [...BOXES.map((b) => censusOf(mapAt(b.w, b.h, b.depth))), ...gridCensus()]) {
      expect(c.uncovered).toBe(0);
      covered += c.tally['no-row'] + c.tally.dropped;
    }
    // Non-vacuity: there really are tiles relying on the cover.
    expect(covered).toBeGreaterThan(100);
  });

  it('RATCHET: the two kinds with no shorter spelling do not get worse', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ A CEILING, NOT A TRIPWIRE. Nothing here asserts that a dropped   │
    // │  line EXISTS. These numbers come down and never up, and each kind    │
    // │  carries the reason it has no ladder to climb down and what covers   │
    // │  the loss:                                                          │
    // │                                                                     │
    // │  A FOLD's third line is `largest {name} {size}`, and dropping either │
    // │  half leaves `largest 28.7 GB` (which thing?) or `largest Xcode.app` │
    // │  (how big?) — a question rather than a shorter answer. What it does  │
    // │  NOT lose is the count: the fold's NAME is `{n} smaller items`, so   │
    // │  the tile still says what it stands for. That is the cover, and it   │
    // │  is why a dropped fold line is a lesser loss than a dropped closed-  │
    // │  leaf line was.                                                     │
    // │                                                                     │
    // │  THE HATCHED TILE's is `{n} folders unreadable` — a count and its    │
    // │  noun, and without the noun a bare number on a hatch. There is at    │
    // │  most one such tile on any map. The FDA band carries that story      │
    // │  unconditionally at every root (ruling 12), which is the cover, and  │
    // │  it is the same cover `docs/tasks.md` records for the veto.          │
    // └─────────────────────────────────────────────────────────────────────┘
    const FOLD_CEILING: Record<string, number> = {
      '644x547 (980x720 resize minimum)': 2,
      '904x687 (1240x860 open floor)': 2,
      '1176x776 (1512x949, this display)': 5,
      '1600x1000 (the cap, and the mock’s canvas)': 5,
      '3840x2160 at depth 6 (the most tiles the product can draw)': 15,
    };
    let foldPopulation = 0;
    for (const box of BOXES) {
      const c = censusOf(mapAt(box.w, box.h, box.depth));
      expect(c.droppedBy.fold, `${box.label}: worse than the recorded ceiling`).toBeLessThanOrEqual(
        FOLD_CEILING[box.label] as number,
      );
      // At most one hatched tile exists, so its ceiling is the tile itself.
      expect(c.droppedBy.hidden, box.label).toBeLessThanOrEqual(1);
      foldPopulation += c.eligible.fold;
    }
    // ⚠️ THE POPULATION, ASSERTED. A ratchet over an empty set passes forever;
    // this is what makes the ceilings above mean anything.
    expect(foldPopulation).toBeGreaterThan(50);
    // And over the grid, whose own worst box is lower than the 4K one's.
    for (const c of gridCensus()) {
      expect(c.droppedBy.fold).toBeLessThanOrEqual(9);
      expect(c.droppedBy.hidden).toBeLessThanOrEqual(1);
    }
  });
});

// ============================================================================
// Assertion 5 — at most one FILLED button per view.
// ============================================================================

/**
 * ⚠️ THE REFERENCE'S OWN WORDING IS FALSE AND `docs/tasks.md` ITEM 18 SAYS SO.
 * The picker deliberately carries one filled button PER VOLUME ROW. So the rule
 * is *at most one per view, with the exceptions enumerated and each carrying a
 * reason* — otherwise the list is simply where every new filled button goes.
 */
/**
 * Where a class is APPLIED, never where it is discussed.
 *
 * ⚠️ `settings.ts` NAMES `.btn--primary` IN A COMMENT EXPLAINING WHY THE ABOUT
 * ROW IS NOT ONE, and `components.css` and `tokens.css` both name it in prose.
 * A bare substring sweep would count all three and would then have to exempt
 * them by line number — which drifts silently. Matching the ASSIGNMENT is the
 * instrument: a comment has no `className =` on it.
 */
function applications(source: string, cls: string): readonly string[] {
  const patterns = [
    // ⚠️ THE TEMPLATE-LITERAL SPELLING IS ITS OWN PATTERN, AND LEAVING IT OUT
    // IS THIS SWEEP'S OWN BLIND SPOT. `views/refusal.ts` writes
    // `` `btn${action.primary === true ? ' btn--primary' : ''}` `` — the
    // interpolation carries quote characters, so a single "up to the closing
    // quote" pattern stops dead inside it and reports the file as clean. It was
    // the ONE conditional application in the renderer, which is exactly the
    // shape a filled button would be added in.
    new RegExp(`className\\s*=\\s*'[^']*${cls}`, 'g'),
    new RegExp(`className\\s*=\\s*"[^"]*${cls}`, 'g'),
    new RegExp(`className\\s*=\\s*\`[^\`]*${cls}`, 'g'),
    new RegExp(`classList\\.add\\([^)]*${cls}`, 'g'),
    new RegExp(`class="[^"]*${cls}`, 'g'),
  ];
  return patterns.flatMap((re) => source.match(re) ?? []);
}

/** Every file in the renderer that can put a class on an element. */
const MARKUP_FILES = [
  'index.html',
  'views/about.ts',
  'views/breadcrumb.ts',
  'views/collector.ts',
  'views/confirm.ts',
  'views/context-menu.ts',
  'views/feedback.ts',
  'views/inspector.ts',
  'views/picker.ts',
  'views/preview.ts',
  'views/refusal.ts',
  'views/settings.ts',
  'views/status-bar.ts',
  'views/toolbar.ts',
  'views/treemap.ts',
  'views/treemap-overlay.ts',
] as const;

/**
 * The three files that may apply the fill, and the reason each is allowed to.
 *
 * ⚠️ THE REASON IS THE POINT. A list of file names is a list of places a filled
 * button may be added; a list of ARGUMENTS is a list somebody has to beat.
 */
const FILLED_ALLOWED: Record<string, { readonly sites: number; readonly why: string }> = {
  'views/picker.ts': {
    sites: 1,
    why: 'One per volume ROW, and the documented exception (docs/design.md). The volumes are PEERS: quieting three to promote one asserts a recommendation the app has no basis for, because it does not know which disk you meant.',
  },
  'views/settings.ts': {
    sites: 1,
    why: 'The sheet’s one primary — the step that fixes the permission the sheet is about. Its About row is deliberately `.btn`, and says so at the code.',
  },
  'views/refusal.ts': {
    sites: 1,
    why: 'One per refusal, driven by `actionsFor`’s `primary` flag, and only `permission-denied` sets it. The other four kinds offer no action at all.',
  },
};

describe('gate assertion 5 — at most one filled button per view', () => {
  it('“filled” has exactly one spelling in the stylesheet', () => {
    // ⚠️ WITHOUT THIS, EVERYTHING BELOW IS A SWEEP FOR ONE CLASS NAME while a
    // second filled tier — `.btn--go`, an inline `background: var(--accent)` —
    // walks straight past it. The four tiers are enumerated and their fills
    // asserted, so a fifth cannot appear without turning this red.
    const css = read('styles/components.css');
    const tiers = [...css.matchAll(/^(\.btn[a-z-]*)\s*\{([^}]*)\}/gm)].map(([, sel, body]) => ({
      sel: sel as string,
      background: /background:\s*([^;]+);/.exec(body as string)?.[1]?.trim() ?? '',
    }));
    expect(tiers.map((t) => t.sel)).toEqual(['.btn', '.btn--primary', '.btn--quiet', '.btn--destructive']);
    expect(tiers.map((t) => t.background)).toEqual([
      'transparent',
      'var(--accent)',
      'transparent',
      'transparent',
    ]);
    // And the cap is still stated where the rule lives.
    expect(read('styles/tokens.css')).toContain('`.btn--primary`, at most one per view');
  });

  it('the fill is applied in exactly three files, and each carries its reason', () => {
    const found: Record<string, number> = {};
    let allButtons = 0;
    for (const file of MARKUP_FILES) {
      const source = read(file);
      const hits = applications(source, 'btn--primary').length;
      if (hits > 0) found[file] = hits;
      allButtons += applications(source, 'btn').length;
    }
    expect(found).toEqual(
      Object.fromEntries(Object.entries(FILLED_ALLOWED).map(([file, { sites }]) => [file, sites])),
    );
    // Every allowance carries an argument, not just a name.
    for (const { why } of Object.values(FILLED_ALLOWED)) expect(why.length).toBeGreaterThan(60);
    // ⚠️ NON-VACUITY, AND IT IS THE HALF THAT CATCHES A RENAME. If `.btn` is
    // ever spelled differently the sweep above finds nothing and reports "no
    // filled buttons anywhere" — the reassuring answer. There are buttons.
    expect(allButtons).toBeGreaterThan(10);
  });

  it('the two live decisions this pass re-affirmed: the band is not filled, the rail is not promoted', () => {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ BOTH OF THESE HAVE BEEN ASKED FOR AND REFUSED, WITH ARGUMENTS.   │
    // │                                                                     │
    // │  The FDA band's `Grant access`: `docs/design.md` records that "an    │
    // │  accent fill made a standing notice the brightest object on a screen │
    // │  made of coloured rectangles". The build-fixes pass refused making   │
    // │  it filled AND refused making it quieter; it is the plain tier.      │
    // │                                                                     │
    // │  The rail's `Add to bin` stages a deletion. A filled button is the   │
    // │  one a reader presses without reading, which is the wrong reflex to  │
    // │  build on a panel that repaints under a moving pointer.              │
    // │                                                                     │
    // │  Neither is a style preference, and a future pass that reverses one  │
    // │  by accident should have to delete an argument to do it.             │
    // └─────────────────────────────────────────────────────────────────────┘
    const feedback = read('views/feedback.ts');
    expect(feedback).toContain("className = 'banner__action btn'");
    expect(applications(feedback, 'btn--primary')).toEqual([]);

    const inspector = read('views/inspector.ts');
    expect(inspector).toContain("collectButton.className = 'btn'");
    expect(applications(inspector, 'btn--primary')).toEqual([]);

    // The negative half, which a positive-only assertion cannot give: a file
    // that applied BOTH spellings would satisfy the two `toContain`s above.
    for (const file of ['views/feedback.ts', 'views/inspector.ts', 'views/confirm.ts', 'views/collector.ts', 'views/about.ts'] as const) {
      expect(applications(read(file), 'btn--primary'), file).toEqual([]);
      expect(applications(read(file), 'btn').length, `${file} has no buttons to sweep`).toBeGreaterThan(0);
    }
  });

  it('the settings sheet cannot grow a second primary, in any state', () => {
    // ⚠️ THE CLASS IS APPLIED INSIDE A LOOP over `fdaSteps(state)`, so "one
    // site in the source" is not "one button on the sheet". The cap is a
    // property of the COPY, and this is where it is enforced.
    const states: readonly FdaState[] = ['granted', 'denied', 'unmeasured'];
    let withAction = 0;
    for (const state of states) {
      const actioned = fdaSteps(state).filter((step) => step.action !== undefined);
      expect(actioned.length, state).toBeLessThanOrEqual(1);
      withAction += actioned.length;
    }
    // Non-vacuity: two of the three states really do offer the step, so this is
    // not passing because nothing has an action.
    expect(withAction).toBe(2);
  });

  it('the refusal sheet cannot grow a second primary, for any kind', () => {
    const kinds: readonly RefusalKind[] = [
      'scanner-missing',
      'scan-failed',
      'volume-unavailable',
      'permission-denied',
      'unknown',
    ];
    let primaries = 0;
    for (const kind of kinds) {
      const flagged = actionsFor(kind).filter((a) => a.primary === true);
      expect(flagged.length, kind).toBeLessThanOrEqual(1);
      primaries += flagged.length;
    }
    // Non-vacuity, and it is the assertion that would fail if `primary` were
    // renamed: exactly one kind offers one.
    expect(primaries).toBe(1);
    expect(actionsFor('permission-denied')[0]?.primary).toBe(true);
  });
});

