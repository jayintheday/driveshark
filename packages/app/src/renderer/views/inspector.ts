/**
 * views/inspector.ts — the read-out that follows the cursor, and the app's
 * accessibility surface.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  THIS PANEL IS THE PRODUCT, AND IT IS ALSO THE WHOLE AX SURFACE.        │
 * │                                                                          │
 * │  Teardown research of the leading paid incumbent, on its version of      │
 * │  this panel: you explore an entire volume tree by sweeping the mouse,    │
 * │  reading names and sizes continuously, without a single click. That's    │
 * │  the product. If you build one thing from that research, build this.    │
 * │                                                                          │
 * │  And `docs/accessibility.md`: "the inspector tree IS the accessibility   │
 * │  surface. It is a real tree with real semantics, and every navigation    │
 * │  the chart offers is available there. A screen-reader user navigates the │
 * │  tree; the chart is a picture of what they are navigating."             │
 * │                                                                          │
 * │  Those two sentences pull in opposite directions, and this file is where │
 * │  they are reconciled. The first wants a read-out that changes sixty      │
 * │  times a second and answers to nobody. The second wants a real           │
 * │  `role="tree"` with focus, levels and set positions — a thing a user     │
 * │  DRIVES. The resolution is the two-cursors rule: the pointer's subject   │
 * │  and the keyboard's subject are separate, they regularly disagree, and   │
 * │  neither one is allowed to move the other.                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE PER-FRAME PATH CREATES NO DOM AND, WHEN THE TARGET HAS NOT CHANGED,
 * TOUCHES NONE. The row elements are a fixed pool allocated once at mount;
 * `renderHover` writes text, a bar colour and aria attributes into elements that
 * already exist, and hides the surplus. `docs/tasks.md` P0.5 asks for 60 fps and
 * a FLAT HEAP across a ten-second continuous sweep — a rail that rebuilt its
 * children per frame would fail the second criterion long before the first, and
 * it would fail it slowly, over the exact duration of the interaction the
 * product is built around.
 *
 * ⚠️ AND NOTHING HERE IS EVER ANIMATED. `docs/design.md`: "The inspector
 * panel's text is never animated. It must track the cursor instantly. A
 * crossfade on the inspector makes the entire sweep feel laggy, and the sweep is
 * the product. No duration token may ever be applied to it."
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ONE MAP SINCE THE CUT. This panel was the one view mounted through the   │
 * │  whole additive era, so it feature-detected between `state.treemap` and   │
 * │  the sunburst's `state.layout`; the second half of every branch is gone   │
 * │  and `state.treemap` is the only map there is.                           │
 * │                                                                          │
 * │  What survives that era is the SHAPE the detection forced, and it was     │
 * │  worth keeping: the structure caches are keyed on ONE reference           │
 * │  comparison per store notification — the map they were built from — and   │
 * │  never on a per-frame test, and everything downstream of `resolveHeader`  │
 * │  reads resolved scalars rather than a cell. The hover path therefore      │
 * │  branches on nothing at all.                                             │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * STYLING NOTE, and it is a request rather than a decision: this file uses the
 * `styles/components.css` §inspector vocabulary that exists today
 * (`.inspector__row`, `.inspector__key`, `.inspector__value`,
 * `.inspector__path`, `.num`, `.section-label`) and adds SECOND class names for
 * the parts that stylesheet has not grown yet —
 * `.inspector__name`, `.inspector__size`, `.inspector__tree`,
 * `.inspector__summary-list`, `.inspector__row--focused`. The treemap era adds
 * `.inspector__badges`, `.inspector__badge` (plus the two surviving modifiers
 * `--regenerates`, `--unreadable`), `.inspector__percents` and
 * `.inspector__percent` on the same terms; the mock pass adds
 * `.inspector__stats`, `.inspector__sep` and `.inspector__footnote`. Every
 * element therefore behaves correctly today on
 * the existing classes and lands in the right place when the styles owner adds
 * the new ones. The exact block needed is in this agent's report; `styles/` is
 * not this agent's tree to edit.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  THE MOCK PASS TOOK THREE MORE THINGS OUT OF THIS RAIL, AND ALL THREE ARE  │
 * │  THE SAME MOVE AS FINDING 8's: SAY EACH FACT ONCE, IN ONE PLACE.          │
 * │                                                                          │
 * │  ① FOUR PARAGRAPHS BECAME ONE LINE. The count, the two shares and the     │
 * │  kind word were four block elements in `.inspector__percents`, which is   │
 * │  what made a description read as a form with a footer. They are one line  │
 * │  of `·`-joined clauses now — see `packStats` for what is in it and what   │
 * │  suppresses what. The `.inspector__note` line stays its own paragraph: it │
 * │  is a claim about what is INSIDE a rectangle nobody can open, not a stat  │
 * │  about the subject.                                                      │
 * │                                                                          │
 * │  ② THE `folder` BADGE IS GONE AND ITS WORD IS THE LINE'S LAST CLAUSE.     │
 * │  A chip saying `folder` above a line ending `· folder` is the complaint   │
 * │  finding 8 opened with, said twice by two mechanisms. The badge bar keeps │
 * │  `regenerates` and `unreadable`, which are risk claims rather than shape  │
 * │  claims and carry the confirm sheet's own colours — see `BADGE_KINDS`.    │
 * │                                                                          │
 * │  ③ THE ROW DOT BECAME A KIND-MODE ELEMENT. In Size mode every row under   │
 * │  one parent shares that parent's branch hue, so a column of identical     │
 * │  violet discs was a colour where a datum should be.                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ AND THE STYLE-REFERENCE PASS FINISHED ③ BY DELETING THE DOT — "no    │
 * │  coloured bullet dots; the bar is the visual" (ruling 20). THE HALF THAT   │
 * │  MATTERS IS THE OTHER ONE.                                                │
 * │                                                                          │
 * │  The dot was `aria-hidden`, so at first reading a listener lost nothing.  │
 * │  That reading is wrong: the CLASS WORD WAS NOT SPOKEN ANYWHERE, and       │
 * │  `writeRow` had no `kindClass` argument at all — the class reached a      │
 * │  token name, a `cache`→`regenerates` boolean and a fill, and NOTHING      │
 * │  ELSE. So the decoration was the only carrier the fact had, and deleting  │
 * │  it alone would have taken a fact off the accessibility surface — which   │
 * │  this rail IS (ruling 9: the canvas is one `role="img"` sentence and no   │
 * │  tile publishes anything).                                               │
 * │                                                                          │
 * │  So the word joins the row's spoken sentence in the same commit, in the   │
 * │  type-word slot the `folder` claim already uses. See `rowTypeWord` for    │
 * │  the composition and `speaksKind` for the mode rule — which is `③`'s own  │
 * │  argument, surviving the element it was written about: the mode still     │
 * │  decides whether the class is a datum, it just decides it about a WORD    │
 * │  now instead of about a disc.                                            │
 * │                                                                          │
 * │  ⚠️ THE BAR IS WHY THE SIGHTED HALF LOSES NOTHING. It already paints in   │
 * │  the row's Kind fill in Kind mode and its branch fill in Size mode, so    │
 * │  the colour key survives the disc — and unlike the disc it also carries   │
 * │  a length, which is the channel the dot never had and the reason it       │
 * │  could be deleted while the bar could not.                               │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  THE DESIGN-REVIEW PASS (finding 8) TOOK A BLOCK OUT OF THIS RAIL RATHER  │
 * │  THAN ADDING ONE, AND THAT IS THE SHAPE OF THE FIX.                       │
 * │                                                                          │
 * │  `LARGEST INSIDE` was three rows repeating the first three rows of the    │
 * │  tree — same cells, same order, because the layout emits children         │
 * │  size-descending — separated from them by a section label and a margin.   │
 * │  One size-sorted list IS the largest-inside list. Deleting the second copy │
 * │  also deletes the `aria-hidden` problem the block's own comment described: │
 * │  a duplicate a screen reader had to be kept out of.                       │
 * │                                                                          │
 * │  What replaced the ink it freed is `.inspector__bar` — a proportional     │
 * │  wash behind each row's name, at the row's own branch fill. The rail       │
 * │  already prints every byte count; what a column of figures cannot do is   │
 * │  let an eye rank twenty children at a glance, which is the one thing the  │
 * │  map does and the one thing the list was missing. ⚠️ THE BAR IS           │
 * │  `aria-hidden` DECORATION AND THE AX TREE IS UNCHANGED — ruling 9 stands: │
 * │  the `role="tree"` row pool is the accessibility surface, and a bar is a  │
 * │  picture of a number the row already says.                               │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import { formatBytes } from '@driveshark/engine';
import type { AppState } from '../store.js';
import { IDS } from '../element-ids.js';
import {
  LABELS,
  PANEL,
  SUMMARY_NAME,
  percentLine,
  spoken,
  spokenCount,
  spokenFold,
  spokenRow,
} from '../lib/speech.js';
// ⚠️ THE FOLD'S AND THE CLOSED TILE'S WORDS ARE IMPORTED, NEVER RESPELLED.
// `lib/scan-copy.ts` holds one vocabulary for a rectangle that is described on
// four surfaces — the tile, this rail, the spoken row and the CLI's dump — and
// the whole value of putting them there is that a view does not get a fourth
// opinion. See the box over `foldTitle`.
//
// ⚠️ AND `deniedFoldersLine` IS THE SAME RULE REACHING A FIFTH SURFACE. It was
// written for the hidden tile's third line and painted only there; the row that
// stands for that tile in the tree says the same words rather than a second
// spelling of them. See `spokenHidden`.
//
// ⚠️ AND `SEPARATOR` AND `FOOTNOTE` JOINED THEM, HAVING BOTH BEEN DECLARED IN
// THIS FILE FOR A BRANCH. Each was here for the same stated reason — `lib/` was
// another agent's tree — and each is now where its own doc said it belonged: the
// separator so one character stops having four spellings, the footnote so
// `renderer-copy.test.ts`'s sweep can see a sentence it never could.
import {
  FOOTNOTE,
  SEPARATOR,
  closedLeafSubtitle,
  deniedFoldersLine,
  foldLargestLine,
  foldTitle,
} from '../lib/scan-copy.js';
import { mapKey, type KeyContext } from '../lib/keymap.js';
// ⚠️ THE MAP'S KIND FLOOR, IMPORTED RATHER THAN MATCHED. It is one constant
// because it is one rule (`docs/tasks.md` item 11, closed) — see
// `MIN_ROW_FILL_ALPHA` for what is shared and what deliberately is not. A view
// importing from a view is otherwise unusual here; the alternative is two
// spellings of a number whose whole job is that the rail and the tile agree.
import { kindAlpha } from './treemap.js';
import { el, setClass, setText } from './dom.js';
import type { AppActions, HoverFrame, View } from './contracts.js';

/** One tile, in the shape the store hands it over. Named so this file never says `CellWire` — views do not import the IPC contract. */
type Cell = NonNullable<AppState['treemap']>['cells'][number];
type Treemap = NonNullable<AppState['treemap']>;
/**
 * One child the map never drew, reached through the store for the same reason
 * `Cell` is: views do not import the IPC contract, so the shape is taken from
 * the slot it arrives in rather than from `shared/ipc.ts`.
 */
type ChildRow = NonNullable<AppState['children']>['rows'][number];
/** The whole answer — the subject it is about, the total, and the rows. */
type ChildList = NonNullable<AppState['children']>;

/**
 * How many child rows the pool holds.
 *
 * The fold means a parent cannot hold unbounded children — below `minTilePx` a
 * tile is folded away rather than drawn — so this is generous rather than tight.
 * What it buys is the guarantee that matters: the frame path never creates an
 * element, whatever the tree turns out to look like.
 *
 * ⚠️ EXPORTED BECAUSE `main.ts` HAS TO ASK FOR EXACTLY THIS MANY. The settled
 * hover fetches `tree:children` for the tile under the cursor, and the number of
 * rows it asks for is a property of THIS pool — ask for fewer and the panel has
 * empty slots it could have filled, ask for more and the surplus is fetched,
 * counted into `total`'s complement and then dropped, so the overflow row says
 * the wrong number. One spelling, on the `main/prefs.ts` depth-default
 * precedent, rather than a `24` in the wiring that nothing holds in step.
 */
export const MAX_CHILD_ROWS = 24;

/**
 * Plus the fold, hidden space, and the row that says what did not fit.
 *
 * ⚠️ THE OVERFLOW ROW IS NOT DECORATION. A list silently truncated at 24 is a
 * list that lies about what is in a directory, in a product whose entire pitch
 * is honest accounting. If rows are dropped, the panel says so.
 */
const MAX_ROWS = MAX_CHILD_ROWS + 3;

/** Nothing is painted yet. Distinct from `-1`, which is a legitimate value of `rootCell` — a map carrying no root cell at all. */
const NOTHING_PAINTED = -2;

/** The id prefix for a pool row. Generated rather than placed by the markup — see the report. */
const ROW_ID = 'inspector-row-';

/**
 * The firmlinked data volume, as a path prefix.
 *
 * ⚠️ IT IS THE STARTUP DISK'S REAL MOUNT ROOT AND IT IS NOT WHERE ANYBODY
 * THINKS THEIR FILES ARE. macOS splits the startup volume in two and mounts the
 * writable half at `/System/Volumes/Data`, so the scanner walks that and every
 * path it reports is prefixed with it — `/System/Volumes/Data/Users/…` for a
 * file whose owner has only ever seen `/Users/…`. The design review's words for
 * that read-out were "true and unhelpful".
 *
 * Declared here rather than imported: `main/volume-names.ts` has the same
 * constant and a renderer module may not import from `main/`.
 */
const DATA_VOLUME_PREFIX = '/System/Volumes/Data';

/**
 * The two synthetic rows' fills.
 *
 * ⚠️ THESE ARE DATA IDENTITIES RATHER THAN PALETTE CHOICES, and they say the
 * same two things they always did: `smaller` is a real set of nodes you can
 * point at, and the hatch edge marks the residual that usually IS a problem —
 * and usually one the user can fix by granting Full Disk Access. They carried a
 * `--dv-*` inner fallback through the additive era, for a stylesheet that had
 * not grown the `--tm-*` namespace yet; it has, so the fallback is gone with
 * the rest of the bridge.
 *
 * ⚠️ THEY WERE `SMALLER_DOT` AND `HIDDEN_DOT` UNTIL RULING 20 DELETED THE DISC.
 * One element consumes them now — `.inspector__bar` — and a name that outlives
 * the thing it names is the shape of every stale comment in this repository.
 */
const SMALLER_FILL = 'var(--tm-smaller)';
const HIDDEN_FILL = 'var(--tm-hatch-edge)';

// --- The pure half, exported so it can be checked without a DOM -------------
//
// `vitest.config.ts` sets no environment, so there is no jsdom in this suite.
// Everything in this section is therefore an ordinary function over numbers and
// strings, and `renderer-inspector.test.ts` table-tests it. What is left inside
// the closure below is element writing, which a test could only re-implement.

/** Where `scanChildren` writes how many children there were in total. */
export const AGG_TOTAL = 0;
/** …how many ITEMS they stand for: a fold counts as everything it swallowed. */
export const AGG_ITEMS = 1;
/** …and `1` when one of them was the hidden-space tile. */
export const AGG_HIDDEN = 2;
/** The length an aggregate buffer must have. */
export const AGG_LENGTH = 3;

/** The parts of a tile this file's pure half reads. Structural, so a test can hand-build one. */
export interface CellLike {
  readonly parentCell: number;
  readonly depth: number;
  readonly kind: 'node' | 'smaller' | 'hidden';
  readonly foldedCount: number;
}

/**
 * Enumerate the children of cell `parent`.
 *
 * ⚠️ THE CHILDREN OF A CELL ARE A SLICE OF ONE DEPTH, WHICH IS WHAT MAKES THE
 * WHOLE PANEL A SCAN OF AN ARRAY THE RENDERER ALREADY HOLDS. `cells` is
 * depth-major with `depthOffsets` naming where each depth begins, so the
 * children of a cell at depth `d` are the entries in depth `d + 1` whose
 * `parentCell` is it.
 *
 * ⚠️ IT SCANS THE SLICE RATHER THAN BINARY-SEARCHING IT, AND THAT IS A CHOICE
 * ABOUT WHERE THIS DATA COMES FROM. The layout guarantees one parent's children
 * are CONTIGUOUS, and a binary search would exploit that — but these cells
 * arrived over IPC as JSON, and a binary search over a slice that turned out not
 * to be ordered answers confidently and wrongly. A scan of one depth costs the
 * same and cannot be lied to.
 *
 * Allocation-free by construction: the caller owns both buffers. `out` receives
 * as many child indices as it has room for; `agg` receives the three totals,
 * which count EVERY child including the ones `out` had no room for — the header
 * says "N items" and the overflow row says how many were not shown, and both
 * would be wrong if this stopped counting at the buffer's end.
 */
export function scanChildren(
  cells: readonly CellLike[],
  depthOffsets: readonly number[],
  parent: number,
  out: Int32Array,
  agg: Int32Array,
): void {
  agg[AGG_TOTAL] = 0;
  agg[AGG_ITEMS] = 0;
  agg[AGG_HIDDEN] = 0;

  const cell = cells[parent];
  if (cell === undefined) return;

  const depth = cell.depth + 1;
  const first = depthOffsets[depth] ?? 0;
  const from = first < 0 ? 0 : first;
  const last = depthOffsets[depth + 1] ?? from;
  const to = last > cells.length ? cells.length : last;

  let total = 0;
  let items = 0;
  let hidden = 0;

  for (let k = from; k < to; k += 1) {
    const child = cells[k];
    if (child === undefined || child.parentCell !== parent) continue;

    if (child.kind === 'hidden') {
      // Hidden space is not a child of anything — it is what the walk could not
      // attribute — so it is a row without being an item.
      hidden = 1;
    } else if (child.kind === 'smaller') {
      // A fold stands for the children it swallowed and counts as all of them.
      items += child.foldedCount;
    } else {
      items += 1;
    }

    if (total < out.length) out[total] = k;
    total += 1;
  }

  agg[AGG_TOTAL] = total;
  agg[AGG_ITEMS] = items;
  agg[AGG_HIDDEN] = hidden;
}

/**
 * Which cell is the root, or `-1` when this map does not carry one.
 *
 * ⚠️ CHECKED RATHER THAN ASSUMED, EVEN THOUGH THE LAYOUT GUARANTEES IT.
 * `TreemapWire` states that `cells[0]` IS the root cell — full viewport,
 * `parentCell: -1`, depth 0, never painted — and the whole index space depends
 * on it being there. Two comparisons buy the difference between an empty panel
 * and a panel describing whatever happens to sit at index 0.
 */
export function rootCellOf(cells: readonly { parentCell: number; depth: number }[]): number {
  const first = cells[0];
  return first !== undefined && first.depth === 0 && first.parentCell === -1 ? 0 : -1;
}

/**
 * `part` as a percentage of `whole`, with the divide-by-zero guarded.
 *
 * ⚠️ `0` RATHER THAN `NaN` OR `Infinity` FOR AN IMPOSSIBLE DENOMINATOR, because
 * everything downstream prints or speaks this. `lib/speech.ts` refuses a
 * non-finite figure and the caller hides the line, so a bad number cannot reach
 * a user — but it would reach a `0 percent` that looks like an answer, and this
 * is the cheaper place to stop it.
 */
export function percentOf(part: number, whole: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(whole)) return 0;
  if (whole <= 0 || part < 0) return 0;
  return (part / whole) * 100;
}

/**
 * The Size-mode token for a branch: `--tm-branch-2`, or `--tm-branch-2-leaf`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS FUNCTION SPENT A WHOLE BRANCH BUILDING NAMES THAT DO NOT EXIST,  │
 * │  AND ITS UNIT TEST PASSED THE ENTIRE TIME.                                │
 * │                                                                          │
 * │  It used to answer `--tm-branch-<b>-d<1..4>`, spending four ramp steps on │
 * │  DEPTH. The design-review pass collapsed the ramp from five hues × four   │
 * │  steps to five × two — nesting moved off lightness and onto the           │
 * │  `--tm-tile-edge` hairline, because four tones of one hue nested inside   │
 * │  each other read as one pale slab — and the three surplus steps were      │
 * │  DELETED from `tokens.css` rather than left declared. So every name this  │
 * │  built resolved to nothing, `branchColor` fell through to its             │
 * │  `var(token, --tm-smaller)` fallback, and every dot in the rail came out  │
 * │  the fold's grey: the one colour that must never look like a directory.   │
 * │                                                                          │
 * │  ⚠️ AND THE TEST DID NOT NOTICE BECAUSE IT ASSERTED THIS FUNCTION AGAINST │
 * │  ITS OWN SPELLING — `expect(branchToken(0, 1)).toBe('--tm-branch-0-d1')`. │
 * │  A string builder checked against a copy of the string it builds cannot   │
 * │  fail; what it needed to be checked against was the stylesheet, which is  │
 * │  the other half of the contract. `renderer-inspector.test.ts` now reads   │
 * │  `tokens.css` as source text and asserts every name this can produce is   │
 * │  declared in it, so the same class of bug is a red suite next time.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * The surviving distinction is the one the ramp was always clearest about, and
 * `tokens.css` states it in as many words: `--tm-branch-<b>` is A CONTAINER —
 * a tile with children drawn inside it — and `--tm-branch-<b>-leaf` is A LEAF,
 * "the end of the road here — a file, or a folder the map chose not to open".
 * That is exactly what `childFlags` answers for a cell, so the rail's fill and
 * the tile agree by construction rather than by coincidence.
 *
 * Empty for a branch outside `0..4`, which is the root cell and every synthetic
 * tile: they have their own colours and must not be given one from the ramp.
 */
export function branchToken(branch: number, isLeaf: boolean): string {
  if (!Number.isInteger(branch) || branch < 0 || branch > 4) return '';
  return isLeaf ? `--tm-branch-${branch}-leaf` : `--tm-branch-${branch}`;
}

/** What a row says about its class, in the two positions the slot can be in. */
interface KindWords {
  /** The row is not known to be a folder: `media`. */
  readonly alone: string;
  /** It is: `media folder`. */
  readonly withFolder: string;
}

/**
 * The six Kind-mode classes, as the wire spells them, and as a listener hears
 * them.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ ONE TABLE, BECAUSE "A CLASS THE STYLESHEET DECLARES" AND "A CLASS THE │
 * │  RAIL CAN SAY" MUST BE THE SAME SET.                                      │
 * │                                                                          │
 * │  `kindToken` reads these keys, and so does `rowTypeWord`. Two tables      │
 * │  would let a class be painted and not spoken, or spoken and not painted,  │
 * │  and each of those is a silent divergence between the picture and the     │
 * │  panel that is supposed to be its whole accessible form.                  │
 * │                                                                          │
 * │  ⚠️ BOTH SPELLINGS ARE WRITTEN OUT RATHER THAN COMPOSED, for the reason    │
 * │  everything else on this path is: `writeRow` runs twenty-seven times per  │
 * │  hovered tile, and a template literal per row is the small, frequent,     │
 * │  plausible-looking allocation P0.5's flat-heap criterion is about. The    │
 * │  cost is that `folder` is spelled twice per row — `renderer-inspector.    │
 * │  test.ts` compares every `withFolder` against `PANEL.folder.spoken` as    │
 * │  the price of that, which is the same instrument the separator's copy     │
 * │  was held to before `lib/scan-copy.ts` exported it.                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ `other` IS SILENT, AND THAT IS A DECLINE WITH A COST RATHER THAN AN  │
 * │  OVERSIGHT.                                                               │
 * │                                                                          │
 * │  It is the classifier's FALLBACK — `engine/src/layout/kind.ts` calls it   │
 * │  "a real answer, not a null" and gives it real bytes — so the tile is     │
 * │  painted `--tm-kind-other` and a row could say something. Three reasons   │
 * │  it does not:                                                            │
 * │                                                                          │
 * │  ① `other folder` IS AMBIGUOUS IN SPEECH, and speech is the only place    │
 * │  this string lives. A listener sweeping a list hears "the other folder".  │
 * │  ② THE OBVIOUS REPLACEMENT WORD IS TAKEN. `unclassified` is the engine's  │
 * │  name for a DIFFERENT quantity — the bucket of bytes nobody may           │
 * │  attribute, which dilutes every share and is never a `KindClass` — so     │
 * │  saying it here would collide two facts under one word.                  │
 * │  ③ THE COLOUR AGREES. `--tm-kind-other` is the one Kind fill with no hue: │
 * │  a grey in a palette where every real class has a colour. Ruling 15       │
 * │  lightened it so the tile is VISIBLE, not so it makes a claim. No hue,    │
 * │  no word.                                                                 │
 * │                                                                          │
 * │  ⚠️ THE COST, NOT HIDDEN: a listener cannot tell "90% files I do not      │
 * │  recognise" from "no class reached 1%". A sighted user can — grey versus  │
 * │  the branch hue. That is the one place the word and the fill disagree,    │
 * │  and it is the exemption `rowTypeWord`'s test names.                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
const KIND_WORDS: ReadonlyMap<string, KindWords> = new Map<string, KindWords>([
  ['media', { alone: 'media', withFolder: 'media folder' }],
  ['archive', { alone: 'archive', withFolder: 'archive folder' }],
  ['code', { alone: 'code', withFolder: 'code folder' }],
  ['cache', { alone: 'cache', withFolder: 'cache folder' }],
  ['document', { alone: 'document', withFolder: 'document folder' }],
  ['other', { alone: '', withFolder: '' }],
]);

/**
 * The Kind-mode token for a class: `--tm-kind-cache`.
 *
 * ⚠️ EMPTY FOR A CLASS NOBODY DECLARED, WHICH IS THE FORWARD-COMPATIBILITY RULE
 * `CellWire.kind` states for tiles, one field over. A member added to the wire's
 * union and not to the stylesheet must fall back to the branch colour rather
 * than resolve to nothing and paint the row's bar with the page background.
 */
export function kindToken(kindClass: string): string {
  return KIND_WORDS.has(kindClass) ? `--tm-kind-${kindClass}` : '';
}

/**
 * The type-word slot for one row: the class, `folder`, both, or silence.
 *
 * `rowTypeWord(true, 'media', 96, true)`  → `media folder`
 * `rowTypeWord(true, 'media', 96, false)` → `media`
 * `rowTypeWord(false, 'media', 96, true)` → `folder`
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT IS THE SLOT `folder` ALREADY OCCUPIES, NOT A CLAUSE APPENDED AFTER │
 * │  IT, AND THAT IS WHY THE ROW'S SHAPE IS UNCHANGED.                        │
 * │                                                                          │
 * │  `docs/accessibility.md` fixes a row as name, what-it-is, size, share —   │
 * │  `Users, folder, 128.5 gigabytes, 41 percent of Macintosh HD`. The class  │
 * │  is an answer to "what is it", so it goes where that answer goes, and a   │
 * │  listener sweeping the list still finds the size and the share exactly    │
 * │  where they were. A fifth clause on the end would have moved them.        │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE EVIDENCE RULE IS THE FILL'S, ASKED IN THE SAME TWO PARTS. `rowFill`
 * paints a class colour only for a class the palette declares and only at
 * `kindShare >= 1`, because a fill drawn in media at 0.4% is a claim about a
 * tile that is mostly something else — and a WORD said on weaker evidence than
 * the colour would be a rail asserting what the map declines to. `other` is the
 * one deliberate divergence and its box is at `KIND_WORDS`.
 *
 * ⚠️ AND THE FALLBACK IS ALWAYS THE FOLDER WORD RATHER THAN SILENCE. Dropping
 * `folder` in Kind mode would make the SAME row say less about its shape than
 * it says in Size mode, which is a colour preference deciding what a listener
 * is told.
 */
export function rowTypeWord(
  saysKind: boolean,
  kindClass: string,
  kindShare: number,
  isFolder: boolean,
): string {
  const folder = isFolder ? PANEL.folder.spoken : '';
  if (!saysKind || !(kindShare >= 1)) return folder;
  const words = KIND_WORDS.get(kindClass);
  if (words === undefined) return folder;
  const word = isFolder ? words.withFolder : words.alone;
  return word === '' ? folder : word;
}

/* ┌─────────────────────────────────────────────────────────────────────────────┐
   │  ⚠️⚠️ THE RAIL'S OWN `kindAlpha` IS GONE, AND `docs/tasks.md` ITEM 11 CLOSES │
   │  BY THE FIX ITS OWN COMMENT NAMED RATHER THAN BY A THIRD TEST.              │
   │                                                                            │
   │  The rule was spelled TWICE — once inline in `views/treemap.ts`'s           │
   │  `cellFill`, once as a function here — and held together by                 │
   │  `renderer-inspector.test.ts` reading the OTHER FILE AS SOURCE TEXT and     │
   │  comparing the two expressions. That instrument was right, and the comment  │
   │  beside it named the better fix: "an exported helper, proposed rather than  │
   │  reached for across a pathspec." The 2026-08-18 ruling rewrote the rule     │
   │  (share-driven ramp -> two states), which is the pass that gets to apply    │
   │  it: `treemap.ts` exports `kindAlpha` and this file imports it.            │
   │                                                                            │
   │  ⚠️ THE GROUNDS ARE STILL DIFFERENT AND STILL DELIBERATE. The tile          │
   │  composites over `--tm-kind-base`; a row composites over the panel's own    │
   │  near-black and is attenuated again by `--tm-bar-alpha`. What is shared is  │
   │  the ALPHA RULE — the half that encodes the datum — never the pixel.       │
   │                                                                            │
   │  ⚠️ AND ONE REFUSAL REMAINS THE RAIL'S ALONE. `rowFill` declines to paint a │
   │  class at all below `kindShare >= 1`, and that is the same gate the SPOKEN  │
   │  class word is held to (`rowTypeWord`), so the colour and the sentence      │
   │  cannot disagree. The tile holds the identical gate through                 │
   │  `KIND_SHARE_MIN`; what differs is only which surface states it.           │
   └─────────────────────────────────────────────────────────────────────────────┘ */


/**
 * `#8B6FF0` at 62% → `rgb(139 111 240 / 0.62)`.
 *
 * ⚠️ THE ALPHA IS DATA. In Kind mode a folder is drawn in its dominant class's
 * colour at exactly that class's BYTE SHARE (`CellWire.kindShare`), so a
 * directory that is a genuine mixture reads as a wash and one that is all video
 * reads as video.
 *
 * ⚠️ COMPOSITED INTO THE COLOUR RATHER THAN APPLIED AS A CSS `opacity`, AND THE
 * REASON MOVED WITH THE ELEMENT. It used to be that an `opacity` would have
 * changed the dot's box and therefore the row's layout. The disc is gone and the
 * bar's own `opacity` is now the STRENGTH RAMP (`barAlpha`), so a share applied
 * that way would multiply two independent encodings — "how much of this folder
 * is video" and "how far down the list this row is" — into one number neither of
 * them can be read back out of.
 *
 * Returns the colour unchanged when it is not a hex literal: a token that
 * resolved to something else is still a colour, and an unparsed one at full
 * strength is a better failure than an invalid declaration the browser drops.
 */
export function withAlpha(color: string, alpha: number): string {
  const text = color.trim();
  const hex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(text);
  if (hex === null) return text;

  const digits = hex[1] ?? '';
  const wide = digits.length === 6;
  const r = Number.parseInt(wide ? digits.slice(0, 2) : `${digits[0]}${digits[0]}`, 16);
  const g = Number.parseInt(wide ? digits.slice(2, 4) : `${digits[1]}${digits[1]}`, 16);
  const b = Number.parseInt(wide ? digits.slice(4, 6) : `${digits[2]}${digits[2]}`, 16);

  const a = !Number.isFinite(alpha) || alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  return `rgb(${r} ${g} ${b} / ${Math.round(a * 1000) / 1000})`;
}

/**
 * `folder`, and what it is allowed to be said from.
 *
 * `isDirectory` is `tree:details`' answer when it has one for this exact node —
 * authoritative, because the scanner read the flag — and `null` when it does
 * not, which is most of the time on a hover. The fallback is the only other
 * evidence the renderer holds: the map drew children beneath it.
 *
 * ⚠️ SO A FOLDER AT THE DEEPEST DRAWN LEVEL CARRIES NO BADGE. That is a gap in
 * what can be KNOWN here rather than a wrong answer — see `PANEL` in
 * `lib/speech.ts`, and the wire delta this agent's report proposes.
 */
export function badgeFolder(kind: string, hasChildren: boolean, isDirectory: boolean | null): boolean {
  if (kind !== 'node') return false;
  return isDirectory ?? hasChildren;
}

/** `regenerates`: the confirm sheet's own rule, from the same classifier that colours the tile. */
export function badgeRegenerates(kind: string, kindClass: string): boolean {
  return kind === 'node' && kindClass === 'cache';
}

/** `unreadable`: the hidden-space residual, and only ever that. */
export function badgeUnreadable(kind: string): boolean {
  return kind === 'hidden';
}

/**
 * The hidden-space row, as a sentence, with the CAUSE in it.
 *
 * `spokenHidden(12_300_000_000, 4.1, 'Macintosh HD', 3)`
 *   → `hidden space, 3 folders unreadable, 12.3 gigabytes, 4 percent of Macintosh HD`
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE MAP GREW AN AFFORDANCE THE CANVAS CANNOT PUBLISH, AND THIS CLAUSE │
 * │  IS THE HALF OF IT A LISTENER CAN HAVE.                                   │
 * │                                                                          │
 * │  The hidden tile now draws `3 folders unreadable` and `Grant access`, and │
 * │  a click anywhere on it opens System Settings. The canvas is `role="img"` │
 * │  with one sentence and its tiles publish nothing (ruling 9), so a         │
 * │  screen-reader user gained none of that: after the one-shot spoken        │
 * │  sentence at scan end their only persistent trace of the shortfall was    │
 * │  `hidden space, 12.3 gigabytes, 4 percent of Macintosh HD` — a number     │
 * │  with no cause. The tree is where they meet this residual in the first    │
 * │  place (`docs/accessibility.md` says so twice), so the cause is said      │
 * │  there.                                                                   │
 * │                                                                          │
 * │  ⚠️ THE ROUTE IS DELIBERATELY NOT SAID HERE. `Grant access` is a thing    │
 * │  the RECTANGLE does, and a row naming it would advertise a gesture this   │
 * │  row does not have: Return re-roots and refuses a `-1`, Space previews    │
 * │  and refuses it, ⌫ stages and refuses it. That is the `aria-expanded`     │
 * │  mistake this panel already ruled out, one gesture along — offering a     │
 * │  move whose result is nothing at all. Overloading Return for this one row │
 * │  would be worse still: it would SWITCH APPLICATIONS from a keypress made  │
 * │  while walking a list, which is the exact argument that puts initial      │
 * │  focus on the settings sheet's close button rather than its one action.   │
 * │  The keyboard route is ⌘, — a real focusable button in a focus-trapped    │
 * │  sheet, offered in both the `denied` and `unmeasured` states — and        │
 * │  pairing it with this clause belongs in the M7 script (step 6) rather     │
 * │  than in a name read on every sweep past the row.                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE CLAUSE TAKES `spokenRow`'S TYPE-WORD SLOT RATHER THAN BEING PINNED ON
 * THE END, which is why this composes that function instead of concatenating.
 * The slot between the name and the size is the one this list already uses for
 * "what this thing is" — `Users, folder, 128.5 gigabytes, …` — so
 * `docs/accessibility.md`'s row shape stays literally true of every row, the
 * size and the share still land where a listener sweeping the list expects
 * them, and the cause arrives BEFORE the numbers it explains. That last is the
 * fold's own argument for putting its count first.
 *
 * ⚠️ ZERO SAYS NOTHING, AND IT IS `deniedFoldersLine`'S RULE RATHER THAN A
 * SECOND ONE. Hidden space with no refusal behind it is a DIFFERENT FACT —
 * hardlink dedup, the disclosed clone imprecision, a writer racing the walk —
 * and blaming a permission problem that did not happen is worse than saying
 * less. The composer answers `''` there, the type-word slot drops an empty
 * clause, and the row says exactly what it said before this function existed.
 *
 * ⚠️ IT ALSO CLOSES A DIVERGENCE BETWEEN THIS ROW'S TWO WRITERS. The engine's
 * hidden tile went through `spokenRow` and the synthesised fallback through
 * `spoken`, which differ at exactly one value: `spokenRow` drops a `0 percent`
 * share and `spoken` says it. One composer, one sentence, whichever wire field
 * was populated.
 */
export function spokenHidden(
  bytes: number,
  percent: number,
  ofName: string,
  deniedCount: number,
): string {
  return spokenRow(LABELS.hidden.spoken, deniedFoldersLine(deniedCount), bytes, percent, ofName);
}

/**
 * `1` at every cell index that has at least one child drawn beneath it.
 *
 * One pass per map, so "can → descend into this?" and "is this a folder?" are an
 * array read per row rather than a scan of the next depth per row — which at
 * four thousand cells would be the one quadratic thing on the hover path.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EVERY CHILD COUNTS, INCLUDING A FOLD, AND THE `kind === 'node'` TEST  │
 * │  THIS REPLACES WAS A BUG WITH THREE FACES.                                │
 * │                                                                          │
 * │  A directory whose children ALL fell under the pixel floor is drawn with  │
 * │  exactly one child tile: the `smaller objects` fold. That is the common   │
 * │  shape near the bottom of a real map rather than a corner case. With      │
 * │  folds excluded, such a directory (a) carried no `folder` badge, (b) was  │
 * │  not spoken as a folder in its parent's row, and (c) refused → — while    │
 * │  the tree directly below the header cheerfully listed the fold row the    │
 * │  descent was being denied. The panel was disagreeing with itself about    │
 * │  whether the thing had anything in it.                                    │
 * │                                                                          │
 * │  A fold only ever exists UNDER a directory — it is that directory's       │
 * │  unattributed remainder — so counting it is not a weaker claim than       │
 * │  counting a node. It is the same claim, from the tile the layout emitted  │
 * │  instead. Hidden space sits under the volume root, which has real         │
 * │  children anyway.                                                         │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ `Uint8Array<ArrayBuffer>` RATHER THAN A BARE `Uint8Array`, on the precedent
 * in `main/icons.ts`: since TypeScript 5.7 the bare name means
 * `Uint8Array<ArrayBufferLike>`, which a field initialised from `new Uint8Array`
 * will not accept.
 */
export function childFlags(cells: readonly { readonly parentCell: number }[]): Uint8Array<ArrayBuffer> {
  const flags = new Uint8Array(cells.length);
  for (const cell of cells) {
    if (cell.parentCell >= 0 && cell.parentCell < flags.length) flags[cell.parentCell] = 1;
  }
  return flags;
}

/**
 * Which cell the rail is about, from the four candidates that can claim it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE FALLBACK CHAIN GAINED A LINK, AND THE LINK IS A DATA-SAFETY       │
 * │  DECISION RATHER THAN A CONVENIENCE (user decision D4, 2026-08-17).       │
 * │                                                                          │
 * │  Ruling 2 fixes the panel's rule as `hoverId ?? focusId`, and while the   │
 * │  rail was a READ-OUT that was complete: the pointer leaving the map reset │
 * │  it to the zoom root, which is a true statement about a map nobody is     │
 * │  pointing at. The rail now carries BUTTONS, and the same reset means the  │
 * │  subject changes out from under the user during the one gesture the       │
 * │  buttons require — moving the pointer OFF the map and onto the rail. The  │
 * │  tile whose numbers were on screen when they started reaching would be    │
 * │  the zoom root by the time they arrived, and `Add to bin` would stage it. │
 * │                                                                          │
 * │  So the last POINTER subject is retained. It is not a third cursor: it    │
 * │  never wins over a live hover or the keyboard, and it is dropped by       │
 * │  everything that makes it stale — see the resets in `render`.             │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * `treeFocused` keeps its outright win: `aria-activedescendant` may only name a
 * row that is rendered, so a pointer resting anywhere must not hold the panel on
 * a page a keyboard user's focused row is not in.
 *
 * Every candidate is a CELL INDEX or `-1` for absent, including `root` — a map
 * carrying no root cell answers `-1`, which paints an empty rail rather than
 * whatever sits at index 0.
 */
export function resolveSubject(
  hover: number,
  focus: number,
  retained: number,
  root: number,
  treeFocused: boolean,
): number {
  if (treeFocused && focus >= 0) return focus;
  if (hover >= 0) return hover;
  if (focus >= 0) return focus;
  if (retained >= 0) return retained;
  return root;
}

/** The centrepiece, in the two pieces it is set in. See `headerSizeParts`. */
export interface SizeParts {
  /** `738.7`, `1,009`, `-4.2`. Everything before the last space. */
  readonly figure: string;
  /** `GB`, `bytes`, `byte`. Empty only for a string with no space in it at all. */
  readonly unit: string;
}

/**
 * The centrepiece: the bytes, split so the figure can outrank its unit.
 *
 * ⚠️ THE ITEM COUNT USED TO BE CONCATENATED ONTO THIS, AND SPLITTING THAT OFF
 * WAS THE FIRST HALF OF THE FIX. `docs/design.md`'s rail makes the size the one
 * large number in the panel — 34px since the style-reference pass, the thing the
 * eye lands on — and
 * `12.4 GB · 84 items` set at that size is a sentence pretending to be a figure:
 * it wraps, it changes width as the count changes, and it buries the number it
 * exists to show. The count is a stat, and it sits with the other stats.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE SECOND HALF IS THE UNIT, AND IT IS THE DESIGN REVIEW'S FINDING 8. │
 * │                                                                          │
 * │  "GB" is two letters every reader already knows before they read them,    │
 * │  and at 34px they carry about a third of the headline's ink. The FIGURE   │
 * │  is the answer to the question the product is asked; the unit is how to   │
 * │  read the figure. `.inspector__unit` sets it at 0.6em, which keeps them   │
 * │  one object while ranking them — and undoes the headline's −0.02em        │
 * │  tracking, which was chosen for a row of digits and closes a two-letter   │
 * │  word into a single glyph-pair.                                          │
 * │                                                                          │
 * │  ⚠️ THE RATIO IS THE CONSTANT HERE, NOT THE TWO SIZES. The style-reference │
 * │  pass moved the headline 30 → 34 (`--fs-3xl`, a step on the shared ramp    │
 * │  rather than the deleted `--inspector-size-fs`), so 0.6em is 20.4px of    │
 * │  unit under it where it was 18. An `em` is what makes that a consequence  │
 * │  of one decision instead of a second number to keep in step.             │
 * │                                                                          │
 * │  ⚠️ SPLIT ON THE LAST SPACE RATHER THAN PARSED. `formatBytes` composes    │
 * │  `${grouped}${space}${symbol}` and the grouped half can itself contain    │
 * │  commas, a decimal point and a leading minus — `-1,009 bytes` is a legal  │
 * │  output, and a negative residual is a number this product must be able to │
 * │  print. The last space is the one separator that cannot be inside either  │
 * │  half.                                                                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ `headerSpoken` IS NOT THIS AND MUST NOT FOLLOW IT. That string is the
 * panel's accessible name and stays in the spoken byte voice, whole: "86.2
 * gigabytes" is a phrase, not a figure with a unit hanging off it.
 */
export function headerSizeParts(bytes: number): SizeParts {
  const text = formatBytes(bytes);
  const cut = text.lastIndexOf(' ');
  if (cut < 0) return { figure: text, unit: '' };
  return { figure: text.slice(0, cut), unit: text.slice(cut + 1) };
}

/**
 * How wide a row's proportional bar is, as a percentage of the subject.
 *
 * ⚠️ CAPPED AT 100 RATHER THAN TRUSTED. `percentOf` guards the denominator — a
 * zero-byte subject answers `0`, so an all-empty list draws no bars instead of
 * infinite ones — and the cap is what stops a `width: 340%` running out of the
 * panel.
 *
 * ⚠️ THE ONE CASE THAT USED TO OVERFLOW IT NO LONGER CAN, AND THE CAP STAYS
 * ANYWAY. This used to be handed `head.rowBasis`, where an EXPLODED ROOT could
 * genuinely put a row above its own denominator; the caller now passes the
 * WIDEST ROW IN THE LIST (`setBarWidth`), which no row can exceed by
 * construction. That makes the cap defensive rather than load-bearing, which is
 * worth SAYING rather than deleting: the guard costs one comparison, and the
 * subject of this function is a number about somebody's disk.
 *
 * Rounded to two places so the written string is short and stable: the width is
 * an inline style, and a value that changes in its fifteenth digit is a style
 * invalidation for no visible difference.
 */
export function barWidth(bytes: number, subjectBytes: number): number {
  const share = percentOf(bytes, subjectBytes);
  const capped = share > 100 ? 100 : share;
  return Math.round(capped * 100) / 100;
}

/**
 * A token that is a bare number, or `NaN` for one this view may not invent.
 *
 * ⚠️ `NaN` RATHER THAN A DEFAULT, AND THAT IS THE WHOLE POINT OF THE FUNCTION.
 * A fallback number spelled here would be a second source of truth for a design
 * decision, firing exactly where no test can see it — gotcha 12, in the file
 * that already carries gotcha 12's own warning at `branchColor`. The caller
 * writes nothing on `NaN`, so the stylesheet's own declaration stands and the
 * ramp simply does not happen. `renderer-inspector.test.ts` reads `tokens.css`
 * as source text so that a MISSING token is a red suite rather than a rail that
 * quietly stopped ramping.
 *
 * `Number('')` is `0`, which is a legal alpha and a completely wrong one, so the
 * empty answer `getPropertyValue` gives for an undeclared property is refused
 * before the parse rather than after it.
 */
export function alphaToken(raw: string): number {
  const text = raw.trim();
  if (text === '') return Number.NaN;
  const value = Number(text);
  return Number.isFinite(value) ? value : Number.NaN;
}

/**
 * How strong row `index`'s bar is, of `visible` rows, ramping `first` to `last`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ OVER THE ROWS ON SCREEN, NEVER OVER THE 27-ROW POOL, AND THE          │
 * │  DIFFERENCE IS VISIBLE ON EVERY SUBJECT THE RAIL EVER SHOWS.              │
 * │                                                                          │
 * │  The pool is a fixed allocation (`MAX_ROWS`) and most directories fill a  │
 * │  handful of it. Ramping over the pool would give a three-child folder     │
 * │  0.22, 0.213 and 0.207 — three bars a reader cannot tell apart — and      │
 * │  would make a row's strength depend on a number that is not on screen.    │
 * │  Over the visible rows the ramp always spends its whole range, which is   │
 * │  what "22% stepping to 14% down the list" means.                          │
 * │                                                                          │
 * │  ⚠️ A ONE-ROW LIST GETS 0.22 — THE FIRST ROW'S STRENGTH, NOT THE MIDPOINT.│
 * │  It is the only row there is, so it is the top of the list; `t = 0` says  │
 * │  that. A midpoint would make a folder with one child quieter than the     │
 * │  first child of a folder with two, for no reason a reader could see.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE ENDPOINTS ARE THE STYLESHEET'S — `--tm-bar-alpha` and
 * `--tm-bar-alpha-min` — and a `NaN` from either propagates through the
 * arithmetic to the answer, which is how the caller is told to leave the
 * stylesheet alone. Nothing here decides what a bar's strength is.
 *
 * Rounded to three places on `withAlpha`'s precedent and for `barWidth`'s
 * reason: this is written as an inline custom property on every visible row on
 * every subject change, and a value differing in its fifteenth digit is a style
 * invalidation for no visible difference.
 */
export function barAlpha(index: number, visible: number, first: number, last: number): number {
  const rows = Number.isFinite(visible) && visible > 1 ? Math.floor(visible) : 1;
  const row = Number.isFinite(index) && index > 0 ? (index < rows - 1 ? index : rows - 1) : 0;
  const t = rows <= 1 ? 0 : row / (rows - 1);
  return Math.round((first + (last - first) * t) * 1000) / 1000;
}

/**
 * The path as the rail shows it, with the data volume's mount root taken off
 * the front.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS IS A DISPLAY TRANSFORM AND NOTHING ACTS ON ITS OUTPUT. Every     │
 * │  path that reaches a write path is addressed by NODE ID and re-stat'ed in │
 * │  main immediately before anything happens to it (`AGENTS.md`, data        │
 * │  safety); this string is read, copied and pasted into bug reports. The    │
 * │  element's `title` carries the untouched original, so nothing is lost —   │
 * │  and `/System/Volumes/Data/Users/x` and `/Users/x` are the same file      │
 * │  anyway, reached through the firmlink, so the shorter one is not a        │
 * │  simplification of the truth.                                            │
 * │                                                                          │
 * │  ⚠️ THE `~/` ABBREVIATION IS MAIN'S AND IT DOES NOT FIRE ON THE STARTUP   │
 * │  VOLUME. `main/scan-service.ts`'s `#abbreviate` matches `homeDir` —       │
 * │  `/Users/x` — against a path that begins `/System/Volumes/Data/Users/x`,  │
 * │  so the prefixes do not match and the rail gets the long form. Stripping  │
 * │  here is the renderer's half; the other half is main's and is recorded in │
 * │  this agent's report rather than reached for from a view.                │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * A prefix match only, and only on a component boundary: `/System/Volumes/Datax`
 * is a different volume and keeps its name. The bare prefix with nothing after
 * it is the data volume's own root, which is a real place and stays.
 */
export function pathDisplay(path: string): string {
  if (!path.startsWith(`${DATA_VOLUME_PREFIX}/`)) return path;
  return path.slice(DATA_VOLUME_PREFIX.length);
}

/**
 * `84 items` for the stat block, or nothing at all.
 *
 * ⚠️ IT IS `spokenCount`'S STRING RATHER THAN A SECOND SPELLING OF ONE. That
 * function is `lib/speech.ts`'s — the singular is right, the grouping is right —
 * and its output happens to read correctly BOTH on screen and aloud, which
 * matters here: this line is now the only place the count reaches a screen
 * reader. The panel's heading label never carried it (see `headerSpoken`), so a
 * count formatted for the eye alone would be a count a VoiceOver user loses.
 *
 * Empty below one item, which is what hides the line: `no items` is a true
 * sentence and a useless one under a file's own size.
 */
export function itemCountLine(items: number): string {
  return items > 0 ? spokenCount(items) : '';
}

/**
 * The word over the list. Uppercased by `.section-label`, never in the string.
 *
 * ⚠️ DECLARED IN A VIEW, ON `listBasisLine`'S FOOTING AND WITH ITS COST.
 * `renderer-copy.test.ts` states it in as many words — "copy in `lib/` is swept,
 * copy in a view is not" — and `lib/scan-copy.ts` is another agent's file this
 * pass. The move is proposed in this agent's report; nothing here changes when it
 * lands. It is a NOUN rather than a sentence, which is the one thing that makes
 * the gap survivable in the meantime.
 *
 * ⚠️ AND IT IS TITLE CASE IN THE SOURCE. `.section-label` carries
 * `text-transform: uppercase`, so a string spelled `INSIDE` would be shouted by
 * the stylesheet AND by the literal — and the day the class changes, the literal
 * would still be shouting with nothing to explain why.
 */
const INSIDE_LABEL = 'Inside';

/**
 * `Inside · 113 items` — the eyebrow over the child list.
 *
 * ⚠️ THE WORD WAS `Contents` AND IT IS THE TARGET RENDER'S `Inside` NOW.
 * `Visual target.dc.html`'s rail draws `Inside · 33 items` over the list, and
 * this is the one piece of pin 18 that is implementable without data the
 * renderer does not hold. The function keeps its `insideLabel` name so that the
 * symbol and the string it builds cannot drift apart — the mistake this file
 * records at `SMALLER_FILL`, where two constants outlived the disc they named.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE COUNT IS SUPPRESSED AT AN EXPLODED ROOT, AND IT IS THE SAME        │
 * │  SUPPRESSION `paintPercents` APPLIES TO `itemCountLine`, DELIBERATELY NOT  │
 * │  A SECOND RULE.                                                           │
 * │                                                                          │
 * │  There the heading names the promoted folder while `items` counts the     │
 * │  ROOT cell's children — `System` and `Library` and the root's own tail    │
 * │  included — so a count printed under that name says a mixture. The stats  │
 * │  line already refuses it on exactly that ground; a label three elements   │
 * │  down that printed the number anyway would be the same falsehood, spelled │
 * │  by a different hand, and this panel would state the count in one place   │
 * │  and refuse it in another.                                               │
 * │                                                                          │
 * │  The word survives, because `Inside` over a list is a description of the  │
 * │  list rather than a claim about its total.                               │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE SEPARATOR IS `lib/scan-copy.ts`'S CONSTANT AND MUST STAY ONE. A bare
 * `·` here would be a seventh spelling of one character, which
 * `renderer-copy.test.ts` fails by name.
 */
export function insideLabel(items: number, exploded: boolean): string {
  const count = exploded ? '' : itemCountLine(items);
  return count === '' ? INSIDE_LABEL : `${INSIDE_LABEL} ${SEPARATOR} ${count}`;
}

// --- the one stats line -----------------------------------------------------

/**
 * ⚠️ `SEPARATOR` IS IMPORTED AT THE TOP OF THIS FILE AND WAS DECLARED HERE FOR A
 * BRANCH — the fourth spelling of one character, alongside `lib/scan-copy.ts`'s
 * private original and the copies in `views/status-bar.ts` and
 * `views/breadcrumb.ts`. The honest stopgap was to make the copy CHECKABLE:
 * `renderer-inspector.test.ts` read `lib/scan-copy.ts` as source text and
 * asserted the two characters matched, gotcha 12's instrument. The fix that
 * outlasts the test is the export, and it has landed — so the test that watched
 * for drift is gone with the drift. See the box at the declaration.
 */

/**
 * How many clauses the stats line holds: the count and the two shares.
 *
 * A fixed number because the line is a fixed pool of spans, on the per-frame
 * path with everything else in this rail.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT WAS FOUR, AND THE FOURTH WAS `folder` — SEE `BADGE_KINDS` FOR WHY   │
 * │  THE WORD MOVED AND WHY BOTH HALVES ARE ONE COMMIT.                       │
 * │                                                                          │
 * │  What went with it was `folderWord`, whose whole job was to spell         │
 * │  `PANEL.folder.text` into this slot. The badge pool reads the same        │
 * │  constant directly, so the word still has exactly one spelling and the    │
 * │  helper had nothing left to do.                                          │
 * │                                                                          │
 * │  ⚠️ AND THE LINE GETS SHORTER, WHICH IS THE HALF LAUNCH QA CARED ABOUT.   │
 * │  Finding 4 measured this line wrapping at 44 characters in a 287px        │
 * │  monospace budget of about 43; the worst measured case was                │
 * │  `113 items · 41% of Library · 3% of Macintosh HD · folder` at 56, and it │
 * │  is 47 without the last clause. The two-line floor stays — 47 still wraps │
 * │  — but the third-line case the floor deliberately does not cover is now   │
 * │  nine characters further away.                                           │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const STAT_CLAUSES = 3;

/**
 * Pack the stats line's clauses into `out`, in reading order, and answer how
 * many there are.
 *
 * `113 items · 41% of Library · 3% of Macintosh HD`
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THREE CLAUSES ARE DECLARED AND THE THREE-CLAUSE CASE IS RARE, BECAUSE  │
 * │  THE TWO SHARES ALREADY SUPPRESS EACH OTHER.                              │
 * │                                                                          │
 * │  `Visual target.dc.html`'s line is two clauses — `50% of Desktop · 12%    │
 * │  of Macintosh HD` — because the target render's subject is a folder       │
 * │  whose count has moved to the eyebrow and whose type has moved to a       │
 * │  badge. The count STAYS in this slot here, and that divergence from the   │
 * │  target is deliberate: the eyebrow is `aria-hidden` (it is a decoration   │
 * │  over a real `role="tree"`) AND it is hidden entirely whenever the list   │
 * │  is empty, so a count that lived only there would be a fact a listener    │
 * │  never hears and a reader loses on every closed subject. See              │
 * │  `itemCountLine`, which says the same thing from the other end.           │
 * │                                                                          │
 * │  ⚠️ BOTH SHARES ARE KEPT WHERE THEY DIFFER, AND THE REASON IS THAT THIS   │
 * │  PANEL IS THE ACCESSIBILITY SURFACE. A tile's AREA is its share of the    │
 * │  whole map, so a sighted user reads `3% of Macintosh HD` off the picture  │
 * │  and a listener has no way to; the share of the PARENT is the one the     │
 * │  picture cannot state and the one ruling 9 says the listener needs        │
 * │  ("is this the thing filling that folder?"). Dropping either removes a    │
 * │  fact from the surface that is meant to carry every fact the map gives.   │
 * │  What they lose is a LINE each, which is what the complaint was about.    │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE EMPTY CLAUSES ARE COMPACTED RATHER THAN LEFT IN PLACE, so the caller's
 * span pool fills from the front and the separators between them are simply
 * "one fewer than the clauses". A hole in the middle would otherwise have to be
 * reasoned about twice — once for the span and once for the dot before it.
 *
 * Allocation-free by construction: the caller owns `out`, and the trailing
 * entries are blanked so a stale clause cannot be revived by a later paint that
 * happens to have more of them.
 */
export function packStats(
  /**
   * The count — or, at an exploded root where the count is suppressed, the
   * list's own basis (`listBasisLine`). Positional either way: both answer
   * "what is this a description OF", which is why they share a slot.
   */
  count: string,
  ofParent: string,
  ofRoot: string,
  out: string[],
): number {
  let n = 0;
  if (count !== '') out[n++] = count;
  if (ofParent !== '') out[n++] = ofParent;
  if (ofRoot !== '') out[n++] = ofRoot;
  for (let i = n; i < out.length; i += 1) out[i] = '';
  return n;
}

/**
 * Does a row in this colour mode say its class?
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ KIND MODE ONLY, AND THE ARGUMENT IS THE ONE THIS PREDICATE WAS BORN   │
 * │  WITH — IT OUTLIVED THE ELEMENT IT WAS WRITTEN ABOUT.                     │
 * │                                                                          │
 * │  It used to answer "does this row carry a dot?", and the reason was that  │
 * │  a colour without a job is worse than no colour: the dot's stated job is  │
 * │  "how you jump your eye between list and map"                             │
 * │  (the teardown research), which needs the colour to VARY down the         │
 * │  list. In Size mode it cannot — every row in this panel is a child of one │
 * │  parent, branch hue is inherited from that parent, and the whole column   │
 * │  came out one violet (the design review's finding 8, verbatim: "every     │
 * │  bullet dot is the same violet, so the dots carry no information").       │
 * │                                                                          │
 * │  Ruling 20 then deleted the disc outright. What that leaves is the SAME   │
 * │  question about a different carrier: in Kind mode the class is the datum  │
 * │  and varies row to row, so it is worth a word in the row's sentence; in   │
 * │  Size mode the row's colour encodes its PARENT, which the tree's          │
 * │  structure already tells a listener, and a word for it would be one more  │
 * │  thing said on every row of every sweep for no fact gained.               │
 * │                                                                          │
 * │  ⚠️ SO A LISTENER'S SENTENCE CHANGES WITH THE COLOUR MODE, WHICH LOOKS    │
 * │  WRONG AND IS THE POINT. The mode is what the user chose the map to       │
 * │  ENCODE; ruling 9 makes this rail the accessible form of that map. A rail │
 * │  that said the class while the map was drawing branches would be          │
 * │  describing a picture nobody is looking at.                              │
 * │                                                                          │
 * │  ⚠️ AND THE TWO SYNTHETIC ROWS ARE UNAFFECTED, WHICH IS WHY THEY ARE NOT  │
 * │  MENTIONED IN THE RULE. A fold and the hidden residual have no class at   │
 * │  all (`kindShare` is `0` on both, by the wire's own rule), and their      │
 * │  sentences are `spokenFold`'s and `spokenHidden`'s rather than this       │
 * │  slot's. Nothing here can reach them.                                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Anything that is not `kind` is Size mode, including a mode string from a
 * future preference this view has not been taught — the forward-compatibility
 * rule `kindToken` states one field over.
 */
export function speaksKind(mode: string): boolean {
  return mode === 'kind';
}

/**
 * The badges the bar carries, in the order it draws them.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ `folder` IS BACK, AND THE PRIOR COMMENT HERE SAID IT "MUST NOT COME  │
 * │  BACK". THAT SENTENCE IS REVERSED DELIBERATELY, NOT OVERLOOKED.           │
 * │                                                                          │
 * │  It read: *a chip reading `folder` directly above a line ending           │
 * │  `· folder` is one fact with two mechanisms, which is what finding 8      │
 * │  called saying everything twice.* Every word of that is still true, and   │
 * │  it is an argument against SAYING IT TWICE rather than against the chip.  │
 * │  `Visual target.dc.html` pin 17 puts the type in the badge strip and      │
 * │  leaves the percentages line as two shares — so the stats line drops the  │
 * │  clause in the SAME commit (`packStats` is three slots now and            │
 * │  `folderWord` is gone). One fact, one mechanism, a different mechanism    │
 * │  from the one finding 8 picked.                                          │
 * │                                                                          │
 * │  ⚠️ THE SHAPE-VERSUS-RISK TEST THAT DELETED IT IS RETIRED WITH IT, and    │
 * │  saying so matters more than the chip does: `components.css` states the   │
 * │  rule as *"a future badge belongs here only if it passes that test; if it │
 * │  is a shape claim, the stats line is where it goes"*. The strip now holds │
 * │  one shape claim and two risk claims, so the test the next person reads   │
 * │  is simply which line the target render puts the word on.                │
 * │                                                                          │
 * │  ⚠️ AND `folder` TAKES THE PLAIN CHIP GROUND. The two risk badges earn a  │
 * │  colour from a surface the user meets again — `regenerates` in the        │
 * │  confirm sheet's amber, `unreadable` in the hatch's own edge. "This is a  │
 * │  folder" is not a risk and gets no colour, which is what the deleted      │
 * │  `.inspector__badge--folder` rule said before it was deleted and is why   │
 * │  nothing has to be added to the stylesheet for the class.                │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * The order is the mock's: `folder` first, then whatever risk the subject
 * carries. `PANEL[kind].text` supplies every word, so the strip cannot spell one
 * of them a second way.
 */
export const BADGE_KINDS = ['folder', 'regenerates', 'unreadable'] as const;

/**
 * ⚠️ `FOOTNOTE` IS IMPORTED AT THE TOP OF THIS FILE AND WAS DECLARED HERE FOR A
 * BRANCH. It is a SENTENCE, and a sentence in a view is the one thing
 * `renderer-copy.test.ts` says it cannot see: "If a sentence appears in a view,
 * that is the bug, not this test's blind spot." It sat here on `ACTION_LABELS`'
 * precedent and for its reason — `lib/` was another agent's tree — and the
 * stopgap was a voice test written for it BY NAME in
 * `renderer-inspector.test.ts`. Moved to `lib/scan-copy.ts` it is swept with
 * everything else and needs no test of its own; what survives here is the rail's
 * half of the contract, which is that the sentence is painted once at mount and
 * shown at every subject. See the declaration for what each half rests on and
 * for the third claim deliberately not in it.
 */

/**
 * The panel's accessible name, unchanged by the size split.
 *
 * ⚠️ IT DOES NOT SAY THE ITEM COUNT, AND IT DID NOT BEFORE EITHER. Written out
 * because the split looks as though it should have moved something out of here:
 * the heading has always been `name, size` and the count has always reached
 * speech as the panel's visible text. `itemCountLine` is what keeps that true.
 *
 * The heading is also the tree's `aria-labelledby` target, so this string is
 * read as the name of the whole navigation surface — which is why it is the
 * spoken byte voice ("86.2 gigabytes") rather than the printed one.
 */
export function headerSpoken(name: string, bytes: number): string {
  return spoken(name, bytes, 0);
}

// --- the root's subject, when the root's own frame was not drawn ------------

/**
 * The three denormalised fields the rail reads about an exploded map, plus the
 * three it falls back to. Structural, so a test can hand-build one and so this
 * file still never names `TreemapWire`.
 */
export interface RootFacts {
  readonly rootId: number;
  readonly rootName: string;
  readonly rootSizeBytes: number;
  readonly explodedNodeId?: number;
  readonly explodedName?: string;
  readonly explodedSizeBytes?: number;
}

/**
 * Did this map promote one folder's children beside the root's own?
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ KEYED ON THE ID, AND ALL THREE FACTS MOVE TOGETHER BECAUSE OF IT.     │
 * │                                                                          │
 * │  The three `exploded*` fields are written together by main and a wire     │
 * │  that carried the NAME without the ID would give this rail a headline     │
 * │  saying `alex` over an `Add to bin` button addressing `Macintosh HD` —   │
 * │  which is the one failure the whole exploded-subject change exists to     │
 * │  close, arriving through the back door. Taking the identity only when it  │
 * │  can be ACTED on means the name, the figure and the button cannot         │
 * │  disagree, whatever a future serializer decides to omit.                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function hasExplodedRoot(map: RootFacts | null): boolean {
  if (map === null) return false;
  const id = map.explodedNodeId;
  return id !== undefined && Number.isInteger(id) && id >= 0;
}

/**
 * What the rail calls the map at its root.
 *
 * ⚠️ THE EXPLODED FOLDER RATHER THAN THE ROOT, AND THAT IS WHAT MAKES THE TWO
 * BUTTONS ADDRESS THE THING THE HEADLINE NAMES. When one directory holds 70% or
 * more of the basis the engine does not draw its frame — its children are laid
 * beside the root's own — so the picture on screen is mostly that folder, and a
 * rail headed `Macintosh HD` names the one thing in the window that is not
 * really there.
 */
export function rootSubjectName(map: RootFacts | null): string {
  if (map === null) return '';
  return hasExplodedRoot(map) ? (map.explodedName ?? map.rootName) : map.rootName;
}

/**
 * The figure under that name.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ `explodedSizeBytes` IS THE END OF THE DOMINANT CHILD'S CHAIN, NOT THE │
 * │  ≥70% CHILD, SO THIS NUMBER AND `rootSizeBytes` ARE NOT A SHARE.          │
 * │                                                                          │
 * │  The 70% test is applied to the dominant CHILD; this is the end of that   │
 * │  child's own read-through chain, each link of which holds at least 90% of │
 * │  the last, so a three-link chain lands at about two thirds of the root.   │
 * │  Dividing the pair would print an arithmetic that does not hold           │
 * │  (`shared/ipc.ts` says so at the field). Nothing in this file divides     │
 * │  them: the rail prints no share at the root at all, and a child row's     │
 * │  share is taken against `head.rowBasis`, which at the root is the map's   │
 * │  own total.                                                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function rootSubjectBytes(map: RootFacts | null): number {
  if (map === null) return 0;
  return hasExplodedRoot(map) ? (map.explodedSizeBytes ?? map.rootSizeBytes) : map.rootSizeBytes;
}

/** The node the root's two buttons act on. A real id: the exploded folder is a directory in this snapshot. */
export function rootSubjectId(map: RootFacts | null): number {
  if (map === null) return -1;
  return hasExplodedRoot(map) ? (map.explodedNodeId ?? map.rootId) : map.rootId;
}

/**
 * What the LIST under that heading comes to.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE ROWS AT THE ROOT ARE THE ROOT CELL'S CHILDREN, WHATEVER THE       │
 * │  HEADING NAMES, AND THIS IS THE NUMBER THEY CONSERVE TO.                  │
 * │                                                                          │
 * │  `app-scan-service.test.ts` asserts the identity this rests on — "the     │
 * │  root cell is the whole map, hidden space included", and the depth-1      │
 * │  cells sum to `rootSizeBytes` EXACTLY, folds and the hidden tile          │
 * │  included. So the list beneath the heading always accounts for this       │
 * │  figure and never for `rootSubjectBytes`, which at an exploded root is a  │
 * │  different, smaller folder.                                              │
 * │                                                                          │
 * │  It is a named derivation rather than an inline `map.rootSizeBytes`       │
 * │  precisely so a test can bind the two ends of that sentence together:     │
 * │  the sum of the rows, and the figure the panel prints over them.          │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function rootRowBasis(map: RootFacts | null): number {
  return map === null ? 0 : map.rootSizeBytes;
}

/**
 * `listing 512 GB of Macintosh HD` — what the rows below are, when they are
 * not the heading's.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE DEFECT THIS CLOSES WAS AN ARITHMETIC ONE MADE OF TWO TRUE       │
 * │  NUMBERS.                                                                 │
 * │                                                                          │
 * │  At an exploded root the panel read `alex` over `256 GB` over a list   │
 * │  of `Applications`, `System`, `private` and `hidden space` summing to     │
 * │  512 GB — none of which is inside `alex`. Every part of that is true   │
 * │  on its own: the heading is the folder the map is mostly showing, and     │
 * │  the rows are the map's own children. What was false was the SHAPE — a    │
 * │  figure directly above a list is read as that list's total, in every      │
 * │  other subject this panel ever draws, because everywhere else it is.      │
 * │                                                                          │
 * │  ⚠️ THE FIX SAYS THE SECOND NUMBER; IT DOES NOT CORRECT THE FIRST. Making │
 * │  the headline `512 GB` would put the map's total under `alex`'s name   │
 * │  and over an `Add to bin` button that stages 256 GB — the name, the     │
 * │  figure and the button move together (`hasExplodedRoot`) and that is the  │
 * │  one mismatch the exploded subject exists to prevent. WHICH node is the   │
 * │  subject is a recorded known-open (`docs/tasks.md`; the wrapper has no    │
 * │  tile, so this heading is the only handle on it) and is not moved here.   │
 * │                                                                          │
 * │  ⚠️ NOT A SHARE, AND THAT IS THE POINT OF SPELLING IT IN BYTES.           │
 * │  `docs/design.md` forbids every surface from computing "percent of the    │
 * │  map" from `explodedSizeBytes` and `rootSizeBytes`. Two independent byte  │
 * │  counts, each named with what it belongs to, state the same relation      │
 * │  without dividing anything.                                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ EMPTY WHEN THE TWO AGREE, which is every subject but an exploded root. A
 * list whose total is already the figure above it does not need a second copy
 * of that figure — that is the "says the same thing twice" rule this panel
 * applies to its root percentage, one element up.
 *
 * ⚠️ AND THE VERB IS LOAD-BEARING. `512 GB of Macintosh HD` alone, sitting
 * under a 34px `256 GB`, reads as a claim about `alex`; `listing` is what
 * makes it a claim about the rows.
 *
 * ⚠️ DECLARED IN A VIEW, WHICH `lib/scan-copy.ts` IS THE RIGHT HOME FOR — and
 * `renderer-copy.test.ts` states the cost in as many words: "copy in `lib/` is
 * swept, copy in a view is not". That module is another agent's file this pass,
 * which is the same footing `SEPARATOR` and `FOOTNOTE` were declared here on
 * before each moved. The move is proposed in this agent's report; nothing here
 * changes when it lands.
 */
export function listBasisLine(basisBytes: number, subjectBytes: number, ofName: string): string {
  const of = ofName.trim();
  if (of === '') return '';
  if (!Number.isFinite(basisBytes) || basisBytes < 0) return '';
  if (basisBytes === subjectBytes) return '';
  return `listing ${formatBytes(basisBytes)} of ${of}`;
}

// --- the line under a tile that cannot be opened ----------------------------

/**
 * `largest Xcode.app 28.7 GB` — what is biggest inside the fold the rail is
 * describing, or nothing.
 *
 * ⚠️ THE FOLD IS THE SUBJECT THAT LEAVES THIS PANEL EMPTIEST. A fold has no
 * children in the map, so the tree beneath the heading is blank and every stat
 * derived from children is hidden; the one fact that exists about it is this
 * one, and the wire carries it precisely because a renderer cannot compute it
 * (`CellWire.foldLargestName` — the naive answer was wrong by 37x on a measured
 * volume).
 *
 * ⚠️ BOTH FIELDS OR NEITHER, WHICH IS THE WIRE'S OWN RULE. A fold can be pure
 * residual with no single item to point at, and absence is that claim; the line
 * is dropped rather than printed with a hole in it.
 */
export function foldNote(largestName: string | undefined, largestBytes: number | undefined): string {
  if (largestBytes === undefined || !Number.isFinite(largestBytes)) return '';
  return foldLargestLine(largestName ?? '', formatBytes(largestBytes));
}

/**
 * `96 items, none over 4.2 MB` — what is inside a tile the layout CLOSED.
 *
 * ⚠️ WITHOUT IT A CLOSED FOLDER AND A FILE ARE THE SAME RECTANGLE. Five gates
 * stop the descent (the depth cap, the area gate, no room after a header, the
 * cell budget, a fold that would have been the whole interior) and each leaves a
 * directory drawn flat with nothing said about it.
 *
 * ⚠️ `closedLargestBytes` CAN BE ABSENT WHILE `closedCount` IS PRESENT —
 * everything inside a closed tile can be zero bytes — which is why the composer
 * takes `string | null` and says the count on its own.
 */
export function closedNote(count: number | undefined, largestBytes: number | undefined): string {
  if (count === undefined) return '';
  const size =
    largestBytes === undefined || !Number.isFinite(largestBytes) ? null : formatBytes(largestBytes);
  return closedLeafSubtitle(count, size);
}

/**
 * Whether a `tree:details` payload is about the subject on screen.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS GUARD IS WHY A LATE ANSWER CANNOT PUT ONE PERSON'S PATH UNDER    │
 * │  ANOTHER PERSON'S NAME.                                                   │
 * │                                                                          │
 * │  `state.details` is ONE slot for a request that crosses IPC, and the rail │
 * │  changes subject sixty times a second. Any scheme that fills that slot    │
 * │  ambiently — the hover-settle request main is gaining — produces answers  │
 * │  that arrive for a subject the cursor has already left. The panel's       │
 * │  defence is not to race but to CHECK: print the path only when the        │
 * │  payload names the node the heading names.                                │
 * │                                                                          │
 * │  ⚠️ AND IT CANNOT CATCH A RESCAN. `NodeDetails` carries no `scanId`       │
 * │  (`shared/ipc.ts`), so details for node 42 of the PREVIOUS snapshot are   │
 * │  indistinguishable here from details for node 42 of this one — and a      │
 * │  rescan renumbers the arena, so they are different files. That one is     │
 * │  main's to close, by capturing the scan id with the request and dropping  │
 * │  an answer whose scan is no longer current. Recorded here because this    │
 * │  function looks like it covers the case and does not.                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Structural rather than typed over `NodeDetails`: views do not import the IPC
 * contract, which is the rule at the top of `views/contracts.ts`. It is a TYPE
 * PREDICATE so the one caller keeps its narrowing — the alternative is a second
 * `!== null` beside every use, which is the shape a later edit drops.
 */
export function detailsAreFor<T extends { readonly nodeId: number }>(
  details: T | null,
  subject: number,
): details is T {
  if (details === null) return false;
  if (!Number.isInteger(subject) || subject < 0) return false;
  return details.nodeId === subject;
}

/**
 * Whether the rail's list should come from `tree:children` rather than from the
 * map's own cells.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ FOUR REFUSALS, AND THE PANEL IS WRONG IN A DIFFERENT WAY FOR EACH ONE │
 * │  THAT IS DROPPED. Pure and exported because every one of them is a        │
 * │  judgement rather than plumbing; `renderer-inspector.test.ts` tables them.│
 * │                                                                          │
 * │  ① THE MAP WINS WHEREVER IT DREW ANYTHING. Its children carry the FOLD    │
 * │  and HIDDEN SPACE — tiles rather than directory entries, on no wire list  │
 * │  anywhere — and the cell index every gesture in this panel is addressed   │
 * │  by. Preferring the wire would silently drop `1,204 smaller items` and    │
 * │  the volume's `hidden space`, which are the two rows this product exists  │
 * │  to show.                                                                │
 * │                                                                          │
 * │  ② NOT AT THE ROOT CELL. At an EXPLODED root the heading names the        │
 * │  PROMOTED FOLDER while the rows are a share of the WHOLE MAP              │
 * │  (`HeaderFacts.rowBasis`), so a list of the heading's own children there  │
 * │  would divide one folder's children by another folder's total — launch    │
 * │  QA's finding 3 arriving through a new door. The root also has nothing    │
 * │  to gain: its children are depth 1 and are drawn whenever the map drew    │
 * │  anything at all.                                                        │
 * │                                                                          │
 * │  ③ NOT FOR A SYNTHETIC SUBJECT. A fold and hidden space carry `nodeId:    │
 * │  -1` on the wire so nothing downstream can address the parent directory   │
 * │  by accident (`shared/ipc.ts`), and `-1 === -1` is a match this must not  │
 * │  make. The kind is asked as well as the id, on `canActOn`'s argument:     │
 * │  two independent fields saying the same thing is cheap, and a wire that   │
 * │  populated one without the other must not be trusted here either.         │
 * │                                                                          │
 * │  ④ AND IT MUST BE ABOUT THIS SUBJECT — `detailsAreFor`, the guard already │
 * │  written for the other ambient slot, reused rather than respelled. The    │
 * │  request is armed by a 200 ms hover settle and lands after the pointer    │
 * │  has moved on. ⚠️ It cannot catch a RESCAN, for the reason its own box    │
 * │  gives: node ids renumber. `main.ts` closes that half by capturing the    │
 * │  scan id with the request and nulling the slot when a snapshot lands.     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function useWireList<T extends { readonly nodeId: number }>(
  list: T | null,
  subjectKind: string,
  subjectNodeId: number,
  atRoot: boolean,
  mapDrewChildren: boolean,
): list is T {
  if (mapDrewChildren) return false;
  if (atRoot) return false;
  if (subjectKind !== 'node') return false;
  return detailsAreFor(list, subjectNodeId);
}

/**
 * Whether the rail's two buttons may act.
 *
 * ⚠️ THREE REFUSALS, AND THE SECOND IS THE ONE THAT MATTERS. A synthetic tile —
 * a fold, or the hidden-space residual — carries `nodeId: -1` on the wire
 * precisely so that nothing downstream can address the parent directory by
 * accident (`shared/ipc.ts`), and `Add to bin` staging a whole folder because
 * the pointer was over its `smaller objects` tile is exactly the failure that
 * rule exists to prevent. `kind` is checked as well as the id: two independent
 * fields saying the same thing is cheap, and a wire that ever populated one
 * without the other must not be trusted to stage a deletion.
 */
export function canActOn(hasMap: boolean, kind: string, nodeId: number): boolean {
  if (!hasMap) return false;
  if (kind !== 'node') return false;
  return Number.isInteger(nodeId) && nodeId >= 0;
}

/**
 * Which node a row's OPEN verbs — Return, and a double click — re-root to. `-1`
 * for "nowhere", which is the whole of the refusal.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A FILE ROW REFUSES, AND THAT IS THIS PANEL CATCHING UP WITH THE MAP.  │
 * │  `views/treemap.ts`'s `zoomTargetNode` refuses a file for the reason its   │
 * │  own box gives — the root cell is never painted and a file has no          │
 * │  children, so a re-root on one draws an EMPTY canvas under a breadcrumb    │
 * │  ending on the file. The rail reaches the identical `actions.reroot`, so a │
 * │  guard on the map alone would leave Return and a double click as two ways  │
 * │  into the state the map now refuses.                                      │
 * │                                                                          │
 * │  ⚠️ IT IS A REFUSAL RATHER THAN A LOSS. Everything else the row offers is  │
 * │  nodeId-addressed and untouched: ⌫ stages it, `Reveal` finds it, the       │
 * │  context menu opens on it, and the header describes it. Only the verb      │
 * │  whose result is a picture of nothing is withdrawn.                       │
 * │                                                                          │
 * │  ⚠️ AND IT IS `isDir` RATHER THAN "does this row have children" — the      │
 * │  asymmetry `descend()` already lives with, and `writeChildRow`'s own box   │
 * │  gives the reason: an empty directory is a directory, and a row the map    │
 * │  never drew has no children to count. The flag bit is the only evidence    │
 * │  that is true of both kinds of row.                                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function rowRerootTarget(nodeId: number, isDir: boolean): number {
  if (!Number.isInteger(nodeId) || nodeId < 0) return -1;
  return isDir ? nodeId : -1;
}

/**
 * The two buttons' names.
 *
 * ⚠️ LABELS, NOT SENTENCES, and no emoji — the suite rule, absolute on anything
 * a user reads. They are stated here rather than in `lib/` only because `lib/`
 * is another agent's tree this phase; `lib/collector-copy.ts`'s `MENU_LABELS`
 * is where they belong, and this agent's report proposes the move. ⚠️ NOTE THE
 * DISAGREEMENT WHILE THEY LIVE APART: the context menu says `Show in Finder`
 * and `Move to Collector` for the same two verbs.
 */
export const ACTION_LABELS = {
  collect: 'Add to bin',
  reveal: 'Reveal',
} as const;

/**
 * The actions this view needs that `AppActions` does not carry yet.
 *
 * ⚠️ OPTIONAL AND SEPARATE ON PURPOSE, RATHER THAN CAST INTO `AppActions`.
 * `views/contracts.ts` is orchestrator-owned and Phase 3 owns the preview panel;
 * the keyboard map is nonetheless complete TODAY, because a map with four keys
 * missing is a map nobody can review against `docs/accessibility.md`. So the
 * keys are bound, they dispatch through here, and each is a no-op until main
 * wires it. This agent's report proposes folding these into `AppActions`.
 */
export interface InspectorExtras {
  /**
   * Space. The preview panel.
   *
   * The name is passed because the panel must be named from the moment it opens
   * — `views/preview.ts` cannot wait for a details round trip to have an
   * accessible name — and this view already knows it. A wiring that ignores the
   * second argument still compiles and still works; the panel falls back to its
   * own dialog name.
   */
  preview(nodeId: number, name?: string): void;
  /** The first branch of the ordered Escape. */
  closePreview(): void;
  /** ⌘[ and ⌘]. Main owns the one `History` instance — see `lib/history.ts`. */
  back(): void;
  forward(): void;
  /** ⌘, */
  settings(): void;
  /** Whether a preview is open, which is what makes Escape's order resolvable. */
  isPreviewOpen(): boolean;

  /**
   * The three modal surfaces, as the ordered Escape needs to see them.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE TREE ASKS RATHER THAN REMEMBERS, AND THAT IS WHY THESE ARE       │
   * │  PREDICATES INSTEAD OF FLAGS THIS VIEW SETS.                             │
   * │                                                                          │
   * │  A menu, a confirm sheet and a settings sheet are each opened by          │
   * │  something that is not this file — a right-click on the chart, the        │
   * │  collector strip's Delete button, ⌘, from either screen. A boolean this   │
   * │  view maintained would be a second copy of state it does not own, and it  │
   * │  would be wrong exactly when a surface was closed by its own Escape       │
   * │  handler rather than through here.                                        │
   * │                                                                          │
   * │  ⚠️ AND THE SURFACES STILL SWALLOW THEIR OWN ESCAPE. That is not made     │
   * │  redundant by this — `docs/accessibility.md` keeps both halves on         │
   * │  purpose, because the swallow is load-bearing on the picker screen where  │
   * │  no inspector is mounted to have a handler at all. What this buys is that │
   * │  the tree no longer resolves Escape as "go up a level" while a modal is   │
   * │  up over it.                                                              │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  isMenuOpen(): boolean;
  isSheetOpen(): boolean;
  isSettingsOpen(): boolean;
  closeMenu(): void;
  closeSheet(): void;
  closeSettings(): void;

  /**
   * Shift+F10 and the Context Menu key, for the FOCUSED ROW.
   *
   * ⚠️ IT TAKES THE ROW'S ELEMENT AS WELL AS THE NODE, AND THE ELEMENT IS THE
   * POINT. A keyboard-opened menu belongs at the keyboard's cursor, and the two
   * cursors regularly disagree — opening at the pointer would put the menu over
   * a tile the user is not on. `views/context-menu.ts` has `openForElement` for
   * exactly this. `nodeId` is `-1` for a synthetic row, which the menu already
   * understands as "nothing here can be acted on".
   */
  openContextMenu(nodeId: number, at: HTMLElement): void;
}

export interface InspectorDeps {
  actions: AppActions;
  /**
   * Resolve a CSS custom property. Defaults to reading the document element.
   *
   * ⚠️ INJECTABLE SO A TEST CAN ANSWER FOR THE STYLESHEET, and read at most
   * once per token per map. `getComputedStyle` forces a style recalculation, so
   * calling it per row — twenty-seven times per hovered tile, sixty times a
   * second — would put a layout flush inside the frame budget the whole panel
   * is built around. The answers are cached until the map changes, which is
   * when the palette can meaningfully differ.
   */
  readToken?: (name: string) => string;
  extras?: Partial<InspectorExtras>;
}

interface Row {
  readonly li: HTMLLIElement;
  /** The proportional wash behind the text. Decoration: `aria-hidden`, no listener, no transition. */
  readonly bar: HTMLSpanElement;
  readonly name: HTMLSpanElement;
  readonly size: HTMLSpanElement;
}

/**
 * The header's facts, resolved once per paint from whichever map is live.
 *
 * ⚠️ ONE MUTABLE RECORD, REUSED, RATHER THAN AN OBJECT PER PAINT. A paint runs
 * whenever the hovered tile changes, which during a sweep is many times a
 * second; the flat-heap criterion (P0.5) is about exactly this kind of small,
 * frequent, plausible-looking allocation.
 */
interface HeaderFacts {
  name: string;
  bytes: number;
  nodeId: number;
  kind: string;
  kindClass: string;
  /** The map index of the parent, or `-1` at the root. */
  parent: number;
  parentName: string;
  parentBytes: number;
  /** `largest …` for a fold, `N items, none over …` for a closed tile, empty otherwise. */
  note: string;
  /**
   * What a CHILD ROW's percentage and bar are a share of, and what that share is
   * named as.
   *
   * ┌─────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE SAME AS `bytes`/`name` EVERYWHERE EXCEPT AN EXPLODED ROOT, AND   │
   * │  THAT ONE EXCEPTION IS A CORRECTNESS FIX RATHER THAN A REFINEMENT.       │
   * │                                                                         │
   * │  When the map explodes, the heading names the promoted folder while the  │
   * │  rows are the ROOT CELL's children — the promoted tiles AND the root's   │
   * │  own, side by side. Dividing those rows by the heading's bytes would     │
   * │  make `System` "2 percent of alex", which is not a small error: it is a │
   * │  false statement about where a folder lives, said aloud, in the panel    │
   * │  that is the whole accessibility surface. The rows are a share of THE    │
   * │  MAP, so they are divided by the map's own total and named with the      │
   * │  map's own root.                                                        │
   * │                                                                         │
   * │  ⚠️ AND SINCE THIS PASS IT IS ALSO PRINTED, not only divided by. Getting  │
   * │  each ROW right left the LIST wrong as a whole: it summed to this        │
   * │  number under a heading claiming a smaller one, so the panel's two       │
   * │  halves did not add up and nothing on screen said why. `listBasisLine`   │
   * │  is the sentence, and `renderer-inspector.test.ts` pins the             │
   * │  conservation — the rows plus their folds come to exactly this.          │
   * └─────────────────────────────────────────────────────────────────────────┘
   */
  rowBasis: number;
  rowOfName: string;
  /** Did the root promote a folder's children? The stat block reads it; see `paintPercents`. */
  exploded: boolean;
}

export function createInspectorView(deps: InspectorDeps): View {
  const readToken =
    deps.readToken ??
    ((name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim());

  const panel = el(IDS.inspector);
  const nameEl = el(IDS.inspectorName);
  const sizeEl = el(IDS.inspectorSize);
  const pathEl = el(IDS.inspectorPath);

  // The stylesheet's `.inspector` block styles a class and the markup places an
  // id. Adding the class here rather than asking for a markup change keeps
  // `index.html` — which several concurrent agents are also not editing —
  // untouched.
  panel.classList.add('inspector');
  pathEl.classList.add('inspector__path');

  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ THE HEADLINE IS TWO SPANS, ALLOCATED ONCE, AND THE SPACE LIVES INSIDE │
  // │  THE SECOND ONE.                                                          │
  // │                                                                          │
  // │  A text node between them would set the separator at the HEADLINE's size  │
  // │  — 34px of white against a 20.4px unit — which is the mono-spacing gap the │
  // │  design review named. Carried inside `.inspector__unit` it is set at      │
  // │  0.6em with the rest of the word, which is the gap the spec draws.        │
  // │                                                                          │
  // │  ⚠️ AND NEITHER SPAN CARRIES AN ACCESSIBLE NAME. The panel's name is the  │
  // │  heading's `aria-label` (`headerSpoken`), which says the size in the      │
  // │  spoken voice — "86.2 gigabytes" — so a screen reader never reads these   │
  // │  two elements as a figure and a "gee bee".                                │
  // └───────────────────────────────────────────────────────────────────────────┘
  const sizeFigureEl = document.createElement('span');
  const sizeUnitEl = document.createElement('span');
  sizeUnitEl.className = 'inspector__unit';
  sizeEl.append(sizeFigureEl, sizeUnitEl);

  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ THE PATH LEADS THE RAIL, AND IT IS MOVED HERE RATHER THAN IN THE      │
  // │  MARKUP.                                                                  │
  // │                                                                          │
  // │  `docs/design.md`'s treemap rail reads path → name → size: the small grey │
  // │  line above says WHERE, the name says WHAT, and the 34px figure says HOW  │
  // │  MUCH. Underneath the heading it was a footnote to a panel that had       │
  // │  already answered; above it, it is the context the two lines below are    │
  // │  read in — and it is the string somebody copies, which is easier to find  │
  // │  at a fixed place at the top than at the end of a rail whose length       │
  // │  changes with the subject.                                                │
  // │                                                                          │
  // │  `index.html` is another agent's file this phase, and one `insertBefore`  │
  // │  at mount is the same DOM as re-ordering the three elements in the        │
  // │  markup would be. It is also where the order belongs: this file already   │
  // │  places the other six blocks, so the rail's reading order is stated once  │
  // │  here rather than half here and half in the markup.                       │
  // └───────────────────────────────────────────────────────────────────────────┘
  panel.insertBefore(pathEl, nameEl);

  // --- The tree -------------------------------------------------------------

  const tree = document.createElement('ul');
  tree.className = 'inspector__tree';
  // ⚠️ A REAL `role="tree"` OVER REAL ELEMENTS. `docs/accessibility.md` records
  // per-tile accessibility elements over the canvas as a deliberate divergence
  // from the research — there is no supported path to publishing thousands of
  // positioned elements over a canvas in Chromium — so this tree carries the
  // whole burden and has to be genuinely complete rather than a convenience
  // list.
  tree.setAttribute('role', 'tree');
  tree.setAttribute('aria-labelledby', IDS.inspectorName);
  // ⚠️ FOCUS STAYS ON THE CONTAINER AND ROVES BY `aria-activedescendant`. The
  // alternative — a tabindex on every row — puts 24 stops in the tab order of a
  // panel that changes under the cursor.
  tree.tabIndex = 0;

  const rows: Row[] = [];
  /**
   * The cell each row stands for. Parallel to `rows`; `-1` where the row is
   * synthesised rather than drawn from the map.
   */
  const rowCell = new Int32Array(MAX_ROWS).fill(-1);
  /** The node each row addresses, or `-1` where there is no node to address. */
  const rowNode = new Int32Array(MAX_ROWS).fill(-1);
  /**
   * Whether each row's node is a DIRECTORY. Parallel to `rowNode`; `false`
   * wherever there is no node, which is the safe end of this field — every
   * reader is a refusal (`rowRerootTarget`).
   *
   * ⚠️ HELD RATHER THAN RE-DERIVED AT THE KEYPRESS, because the two writers read
   * it off two DIFFERENT wires — `CellWire.isDir` for a drawn tile,
   * `ChildRowWire.isDir` for a child the map never drew — and a reader that went
   * looking for the cell would answer `false` for every wire row, which is the
   * half of the list a closed tile is made of.
   */
  const rowIsDir = new Uint8Array(MAX_ROWS);
  /**
   * What each row is WORTH, held so the bar's width can be decided once the list
   * is finished.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ `Float64Array` RATHER THAN THE `Int32Array` ITS TWO NEIGHBOURS USE,    │
   * │  AND THE DIFFERENCE IS NOT COSMETIC. These are BYTES. A single 4 GB file   │
   * │  overflows `Int32Array`'s range and would be stored NEGATIVE — a bar of    │
   * │  width 0 on the largest thing in the folder, which is the one row the      │
   * │  reader came for. `rowCell` and `rowNode` hold indices and ids, which are  │
   * │  bounded by the arena; a size is bounded by somebody's disk.               │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ AND IT IS A HELD ARRAY RATHER THAN A LOCAL, FOR `setBarAlpha`'S REASON,
   * STATED AT `finishRows`: the widest row is a fact about the FINISHED list, and
   * the writers run one row at a time inside the loop that is still building it.
   */
  const rowBytes = new Float64Array(MAX_ROWS);

  for (let i = 0; i < MAX_ROWS; i += 1) {
    const li = document.createElement('li');
    li.className = 'inspector__row';
    li.id = `${ROW_ID}${i}`;
    li.setAttribute('role', 'treeitem');
    li.hidden = true;

    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE PROPORTIONAL BAR: FIRST CHILD, `aria-hidden`, NO TRANSITION. │
    // │                                                                     │
    // │  FIRST because `.inspector__bar` is absolutely positioned at         │
    // │  `--z-behind` inside the row's own stacking context, and reading     │
    // │  order should meet the decoration before the text it sits under —    │
    // │  it takes no flex slot either way.                                   │
    // │                                                                     │
    // │  `aria-hidden` because RULING 9 IS UNCHANGED BY THIS BLOCK: the      │
    // │  `role="tree"` above is the app's accessibility surface, and the bar │
    // │  is a picture of the percentage the row's own `aria-label` already   │
    // │  states. Published, it would be an unnamed element between the row   │
    // │  and its text.                                                       │
    // │                                                                     │
    // │  ⚠️ AND ITS WIDTH IS WRITTEN DIRECTLY, NEVER EASED. A bar whose      │
    // │  width changes is the canonical thing to animate and this one's      │
    // │  changes on every subject change; `docs/design.md` forbids a         │
    // │  duration token anywhere in this panel, and the styles suite asserts │
    // │  the absence by selector.                                            │
    // └─────────────────────────────────────────────────────────────────────┘
    const bar = document.createElement('span');
    bar.className = 'inspector__bar';
    bar.setAttribute('aria-hidden', 'true');

    // ⚠️ THE COLOUR-KEY DISC IS GONE FROM THIS POOL (ruling 20: "no coloured
    // bullet dots — the bar is the visual"), and what replaced it is not
    // nothing: the fact it carried is in the row's spoken sentence now. See the
    // box at the top of this file, `rowTypeWord`, and `speaksKind`. The
    // `.inspector__dot` rule in `components.css` goes with it — that file is
    // agent B's this pass and the deletion is in this agent's report.

    const name = document.createElement('span');
    // Two classes: `__value` is the existing rule that flexes, truncates and
    // never wraps — exactly what a file name needs in a fixed-height row —
    // and `__name` is the hook the styles owner will left-align.
    name.className = 'inspector__value inspector__name';

    const size = document.createElement('span');
    // `__key` does not shrink, which is what a byte count needs. `.num` is the
    // tabular-numerals class: `docs/design.md` calls it a correctness
    // requirement rather than a refinement, because a value going from 1.1 GB to
    // 9.8 GB must not change width under a moving pointer.
    size.className = 'inspector__key inspector__size num';

    li.append(bar, name, size);
    rows.push({ li, bar, name, size });
    tree.append(li);
  }

  // --- The volume-level rows, which are deliberately not tree items ---------

  /**
   * `free space` and `~ free + purgeable`.
   *
   * ⚠️ OUTSIDE THE TREE, AND THAT IS A SEMANTIC CLAIM RATHER THAN A LAYOUT
   * CHOICE. Free space is not a node: it has no children, no path, and nothing
   * can be done to it. Inside `role="tree"` it would be a `treeitem` the arrow
   * keys land on and nothing can be done with — the accessibility equivalent of
   * a dead control. The teardown research found the incumbent keeps them as two
   * rows with the tilde marking the fuzzy one, and shows them at the root only.
   */
  const summary = document.createElement('div');
  summary.className = 'inspector__summary';
  summary.hidden = true;

  const rule = document.createElement('hr');
  rule.className = 'inspector__rule';
  rule.setAttribute('aria-hidden', 'true');

  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ A REAL `<ul>` OF REAL `<li>`s, BECAUSE THE SPOKEN LABEL ON THESE TWO  │
  // │  ROWS WAS NOT BEING EXPOSED AT ALL.                                       │
  // │                                                                          │
  // │  Both rows carry an `aria-label` written in the spoken voice — "318.2     │
  // │  gigabytes" rather than "318.2 GB" — and both sat on a bare `<div>`.      │
  // │  A `div` has no role, and `aria-label` on a role-less generic element is  │
  // │  IGNORED by the accessible-name computation. So the one number a user     │
  // │  came to the picker for was carefully translated into speech and then     │
  // │  dropped on the floor. It is the worst shape a bug can have here: the     │
  // │  attribute is present, an automated check passes, and nothing is said.    │
  // │                                                                          │
  // │  `<ul>`/`<li>` rather than `role="list"`/`role="listitem"` on the divs,   │
  // │  on this file's own precedent for the tree: real elements, real           │
  // │  semantics. `base.css` already resets list padding and markers, so this   │
  // │  costs no styling. `listitem` is not name-prohibited, so `aria-label` on  │
  // │  each `<li>` wins over its contents — which is the whole point, because   │
  // │  the contents say "GB" and a screen reader reads that as "gee bee".       │
  // │                                                                          │
  // │  ⚠️ AND THE `<hr>` MOVED OUT OF THE LIST. A `role="list"` whose children  │
  // │  are not list items is a malformed structure; the rule is a sibling of    │
  // │  the list rather than a member of it.                                     │
  // └───────────────────────────────────────────────────────────────────────────┘
  const summaryList = document.createElement('ul');
  summaryList.className = 'inspector__summary-list';
  // Named, so the rotor lists it as something rather than as an anonymous list
  // of two. These are volume facts, not tree items — see the note below on why
  // they are outside the tree.
  summaryList.setAttribute('aria-label', SUMMARY_NAME);

  const freeRow = summaryRow(LABELS.free.text);
  const purgeableRow = summaryRow(LABELS.purgeable.text);
  summaryList.append(freeRow.row, purgeableRow.row);
  summary.append(rule, summaryList);

  // --- The badges and the stat block ----------------------------------------

  /**
   * `regenerates`, `unreadable`.
   *
   * ⚠️ A FIXED POOL, TOGGLED, exactly like the rows — the badge strip is on the
   * per-frame path too. `hidden` rather than a class, so a badge that does not
   * apply is out of the accessibility tree as well as off the screen: a screen
   * reader must not read "regenerates" for a folder that does not.
   *
   * ⚠️ TWO RATHER THAN THREE SINCE THE MOCK PASS — see `BADGE_KINDS` for where
   * `folder` went and why it could not stay in both places.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THE BAR ITSELF IS NEVER HIDDEN, AND THAT IS HALF OF A TWO-FILE FIX. │
   * │                                                                          │
   * │  Measured: `.inspector__badges` is 0px with no badges and one line box    │
   * │  with one — 17.59px when it was measured in a hidden Electron window,     │
   * │  15.00px since the style-reference pass, and the change is a CORRECTION   │
   * │  rather than a retuning. See the re-measurement two paragraphs down. It   │
   * │  sits ABOVE the tree, this panel repaints on every mouse-move, and the    │
   * │  badges fire on `cache` folders and on hidden space — so sweeping a       │
   * │  Library tree crosses that boundary constantly and every row jumps        │
   * │  under a pointer that is aiming at one, in a rail whose buttons stage     │
   * │  things for deletion. It is `.inspector__percents`'s two-line floor, one  │
   * │  element up, and it gets the same answer: reserve the slot.               │
   * │                                                                          │
   * │  ⚠️ A `min-height` IN THE STYLESHEET CANNOT DO IT ALONE, which is why     │
   * │  this line changed rather than only that file. `hidden` computes to       │
   * │  `display: none`, and a box that is not generating one does not have a    │
   * │  height to floor — so the reservation only exists while the element is    │
   * │  rendered. The individual badges keep their `hidden`, so nothing joins    │
   * │  the accessibility tree: an empty `<div>` with no name and no content is  │
   * │  not announced, and "a badge that does not apply is out of the tree" is   │
   * │  a claim about the BADGES and is untouched.                              │
   * │                                                                          │
   * │  ⚠️ THIS HALF IS INERT WITHOUT THE OTHER. `styles/components.css` is      │
   * │  another agent's file; the rule landed there and both halves are now in   │
   * │  place. Without the CSS half the strip is a constant `margin-top` and a   │
   * │  full line box of jump — no worse than before, and no better.            │
   * │                                                                          │
   * │  ┌─────────────────────────────────────────────────────────────────────┐ │
   * │  │  ⚠️ RE-MEASURED FOR THE STYLE-REFERENCE PASS, AND THE FLOOR IS NOT   │ │
   * │  │  A FUNCTION OF THE ROW HEIGHT — WHICH IS THE ANSWER TO THE          │ │
   * │  │  QUESTION THE 28px ROW RAISES.                                      │ │
   * │  │                                                                    │ │
   * │  │  `[verified: source, components.css + tokens.css]` The two floors   │ │
   * │  │  are `--leading-xs` (15px) and `calc(var(--leading-xs) * 2)`        │ │
   * │  │  (30px), and `.inspector__badge` and `.inspector__percent` each set │ │
   * │  │  `font-size: --fs-xs; line-height: --leading-xs` — so each floor    │ │
   * │  │  is EXACTLY the box it is flooring. They were                       │ │
   * │  │  `calc(--fs-xs * --lh-base)` = 17.59px, which multiplied a size by  │ │
   * │  │  a leading the element does not use once the ramp's leadings became │ │
   * │  │  absolute: a floor on a different box than the one that moves,      │ │
   * │  │  gotcha 14's shape at one line's scale. It over-reserved 2.59px.    │ │
   * │  │                                                                    │ │
   * │  │  WHAT THE TALLER ROW CHANGES IS WHAT AN UNRESERVED JUMP COSTS, not  │ │
   * │  │  what must be reserved: the stats line's third line (the long-name  │ │
   * │  │  case the two-line floor deliberately does not cover) moves every   │ │
   * │  │  row by 15px, which is 0.54 of a 28px row where it was 0.68 of a    │ │
   * │  │  26px one. Still more than half a row, so the recorded residual     │ │
   * │  │  stands and its answer is unchanged: shorten the LINE, do not       │ │
   * │  │  reserve more ground for it.                                        │ │
   * │  │                                                                    │ │
   * │  │  AND THE TWO-LINE RESERVATION IS STILL THE RIGHT ONE. It was set    │ │
   * │  │  from a 287px content width (`--inspector-w` 320 − 2 × `--space-4`  │ │
   * │  │  − 1px border) against a monospace `--fs-xs`; the pass moved        │ │
   * │  │  neither, and the 2px step it added to the spacing scale arrived as │ │
   * │  │  `--space-0`, so `--space-4` is still 16.                           │ │
   * │  └─────────────────────────────────────────────────────────────────────┘ │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  const badgeBar = document.createElement('div');
  badgeBar.className = 'inspector__badges';

  const badges: HTMLSpanElement[] = [];
  for (const kind of BADGE_KINDS) {
    const badge = document.createElement('span');
    badge.className = `inspector__badge inspector__badge--${kind}`;
    badge.textContent = PANEL[kind].text;
    badge.hidden = true;
    badgeBar.append(badge);
    badges.push(badge);
  }

  /**
   * `113 items · 41% of Library · 3% of Macintosh HD · folder`, and under it the
   * one line that is not a stat.
   *
   * ⚠️ A SHARE NAMES WHAT IT WAS DIVIDED BY, RATHER THAN SAYING "of disk", and
   * the difference matters after a re-root: the root of the map is then a
   * FOLDER, and "3% of disk" would be a claim about the volume that the number
   * is not a percentage of. Naming the denominator is the same discipline the
   * rest of the product's accounting is held to — and it is what lets the second
   * share be dropped, silently and correctly, when the parent IS the root and
   * the two would say one thing twice.
   */
  const percentBox = document.createElement('div');
  percentBox.className = 'inspector__percents';

  /**
   * The stats line itself: one paragraph, a fixed pool of clause spans, and the
   * separators between them.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE SEPARATORS ARE THEIR OWN `aria-hidden` SPANS, AND THAT IS THE      │
   * │  WHOLE REASON THIS IS A POOL OF ELEMENTS RATHER THAN ONE `setText`.       │
   * │                                                                          │
   * │  A middle dot is a typographic join between three facts; read aloud it is │
   * │  at best a pause and at worst the words "middle dot", three times, in the │
   * │  panel that IS the accessibility surface. The obvious fix — an            │
   * │  `aria-label` on the paragraph carrying a comma-joined spelling, which is │
   * │  this file's own split-voice pattern — DOES NOT WORK: `<p>` computes to   │
   * │  `role="paragraph"`, which is name-prohibited, so the attribute would be  │
   * │  present, tested, and ignored. That is the exact failure shape the        │
   * │  summary rows' box below records for `aria-label` on a bare `<div>`, and  │
   * │  it is worth not shipping a second time.                                  │
   * │                                                                          │
   * │  So the clauses are published and the dots are not. A screen reader reads │
   * │  three or four facts in order; an eye reads one line.                     │
   * │                                                                          │
   * │  ⚠️ AND THE SPACES LIVE INSIDE THE SEPARATOR SPAN. Whitespace between two │
   * │  hidden siblings would still be there when the clauses around it are      │
   * │  hidden — `[hidden]` removes the ELEMENT, not the text nodes beside it —  │
   * │  which is a line that begins with a space on every subject that has no    │
   * │  count. Carried inside the span, the padding goes when the dot goes.      │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * Two classes on this file's own precedent: `.inspector__percent` is the rule
   * that exists and gives it the small numeric voice today, `.inspector__stats`
   * is the hook the styles owner can reach for.
   */
  const statsEl = document.createElement('p');
  statsEl.className = 'inspector__percent inspector__stats num';
  statsEl.hidden = true;

  const statClauses: HTMLSpanElement[] = [];
  const statSeps: HTMLSpanElement[] = [];
  for (let i = 0; i < STAT_CLAUSES; i += 1) {
    if (i > 0) {
      const sep = document.createElement('span');
      sep.className = 'inspector__sep';
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = ` ${SEPARATOR} `;
      sep.hidden = true;
      statsEl.append(sep);
      statSeps.push(sep);
    }
    const clause = document.createElement('span');
    clause.hidden = true;
    statsEl.append(clause);
    statClauses.push(clause);
  }

  /**
   * `largest Xcode.app 28.7 GB`, or `96 items, none over 4.2 MB`.
   *
   * ⚠️ IT FILLS THE EXACT HOLE THE COUNT LINE LEAVES, WHICH IS WHY IT SITS
   * DIRECTLY UNDER IT. A fold and a closed tile are the two subjects with no
   * children in the map, so for both of them the tree below is blank and
   * `itemCountLine` is empty — and they are also the only two subjects the wire
   * carries an extra fact about. The one line the panel can say about a
   * rectangle nobody can open goes where the line about its contents would be.
   *
   * Both spellings are `lib/scan-copy.ts`'s, imported: this is the fourth
   * surface that describes a fold and the fourth chance to invent a new word
   * for it.
   */
  const noteEl = document.createElement('p');
  noteEl.className = 'inspector__percent inspector__note';
  noteEl.hidden = true;

  // ⚠️ THE NOTE IS NOT FOLDED INTO THE LINE ABOVE, AND THAT IS THE ONE THING
  // THIS PASS KEPT AS ITS OWN PARAGRAPH. The stats line is four facts about the
  // subject; `largest Xcode.app 28.7 GB` and `96 items, none over 4.2 MB` are
  // claims about what is INSIDE a rectangle nobody can open, and they are
  // sentences rather than clauses — a `·` in front of one would read as a fifth
  // stat of the same kind as the four before it.
  percentBox.append(statsEl, noteEl);

  /**
   * `CONTENTS · 113 ITEMS` — the eyebrow that names the list under it.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ `aria-hidden`, AND ON THIS PANEL THAT NEEDS THE ARGUMENT MADE RATHER   │
   * │  THAN ASSUMED. Ruling 9 makes this rail the accessible form of the map, so │
   * │  hiding anything from it is the wrong default.                            │
   * │                                                                          │
   * │  It carries no fact of its own. The COUNT is already published, in words, │
   * │  by the stats line three elements up (`itemCountLine` — the box there     │
   * │  records that it is the only place the count reaches a screen reader);    │
   * │  the LIST is already named, by the tree's `aria-labelledby` pointing at   │
   * │  the heading. Publishing this would make a listener hear the count twice  │
   * │  on every subject, on a panel that repaints whenever the pointer crosses  │
   * │  a tile boundary. `.inspector__bar` is the same decision one element down │
   * │  and for the same reason: a picture of a number the panel already says.   │
   * │                                                                          │
   * │  ⚠️ AND IT IS `aria-hidden` RATHER THAN `aria-label`-ed INTO SOMETHING    │
   * │  QUIETER, WHICH WOULD NOT HAVE WORKED. This is a `<p>`, so it computes to │
   * │  `role="paragraph"` — NAME-PROHIBITED (gotcha 15b) — and any label on it  │
   * │  would be present, testable and ignored.                                  │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ HIDDEN WHEN THE LIST IS EMPTY, WHICH IS THE DESIGN REVIEW'S OWN RULE. A
   * fold and a file have no children in the map, so the tree beneath is blank —
   * and "closed leaves instead of headers over void" was that pass's finding by
   * name. The block that fills the hole for those two subjects is `.inspector__
   * note`, which already sits above this one.
   *
   * ⚠️ THE UPPERCASE AND THE TRACKING ARE `.section-label`'S, WHICH ALREADY
   * EXISTS. `views/collector.ts` and `views/preview.ts` both wear it for the same
   * job, and `.inspector__key` wears it inside this very file. A second
   * micro-label recipe spelled here would be a fourth opinion about an 11px
   * capital.
   */
  const eyebrowEl = document.createElement('p');
  eyebrowEl.className = 'section-label inspector__eyebrow';
  eyebrowEl.setAttribute('aria-hidden', 'true');
  eyebrowEl.hidden = true;

  // --- The two things the rail can DO ---------------------------------------

  /**
   * `Add to bin` and `Reveal`, directly under the list.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ NEITHER OF THESE DELETES ANYTHING, AND THE FIRST ONE READS AS THOUGH  │
   * │  IT MIGHT.                                                                │
   * │                                                                          │
   * │  `Add to bin` STAGES. It calls `collect`, which puts the node in the      │
   * │  collector and nothing else; the route to the disk is the collector's own │
   * │  Delete button and the confirm sheet behind it, which is `docs/tasks.md`  │
   * │  P1.2's "deletion is impossible without an explicit second confirmation   │
   * │  step". No affordance in this rail may ever shorten that path — the       │
   * │  panel follows the CURSOR, so a button here is a button under a subject   │
   * │  that changes as the mouse moves.                                         │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * Native `<button>`s, so Return and Space work, focus is real and the disabled
   * state is the platform's rather than a class.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ NEITHER BUTTON IS PRIMARY ANY MORE, AND THE ARGUMENT IS ABOUT WHAT    │
   * │  THIS RAIL IS FOR RATHER THAN ABOUT TWO SHADES OF BUTTON.                 │
   * │                                                                          │
   * │  A primary tier is a recommendation: it says "this is what you came here  │
   * │  to do". INSPECTING IS NOT AN ACTION. The panel follows the cursor and    │
   * │  describes whatever is under it sixty times a second; the thing a user    │
   * │  came to do is READ it, and staging something for deletion is the         │
   * │  occasional consequence. A filled accent button under a read-out that     │
   * │  changes as the mouse moves also puts the loudest control in the window   │
   * │  under a subject the user has not chosen — which is the same objection    │
   * │  `resolveSubject`'s retained-pointer link exists to answer, said in ink.  │
   * │                                                                          │
   * │  So neither wears the primary tier and the rail has no primary. The       │
   * │  accent is not lost from the window: `docs/design.md` gives it three jobs │
   * │  and none of them is here.                                                │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE TWO ARE NOT THE SAME TIER ANY MORE, AND THE SPLIT IS BETWEEN A    │
   * │  CONSEQUENCE AND A DETOUR RATHER THAN BETWEEN TWO WEIGHTS OF BUTTON.      │
   * │                                                                          │
   * │  `Add to bin` keeps the bordered tier: it is the one thing this rail does │
   * │  that CHANGES anything, and a bordered box is what makes it findable      │
   * │  without making it a recommendation (the argument above still stands —    │
   * │  it is not primary and must not become one). `Reveal` takes `.btn--quiet`:│
   * │  it hands the subject to another application and alters nothing here, so  │
   * │  it is the rail's exit rather than its verb, which is exactly the job     │
   * │  `views/collector.ts` gives the same modifier on `Clear`.                 │
   * │                                                                          │
   * │  ⚠️ BOTH ARE STILL `.btn`, SO BOTH KEEP ONE GEOMETRY. `.btn--quiet` drops │
   * │  the fill and makes the border transparent rather than removing it, which │
   * │  is what keeps the two boxes identical when they sit side by side — see   │
   * │  the tier's own comment in `components.css`.                              │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ AND THE HEIGHT IS THE STYLESHEET'S, SCOPED TO THIS ROW. The style
   * reference puts the rail's actions on the 28px control step rather than the
   * 34px one; that is `.inspector__actions .btn` in `components.css` and NOT a
   * change to `.btn` itself, which the collector's two buttons and the status
   * band's one also wear. Nothing about the height is spelled here.
   *
   * ⚠️ AND THE ROW IS NO LONGER PINNED TO THE FOOT. `.inspector__actions` has
   * dropped its `margin-top: auto`: on a folder with three children the buttons
   * were sitting at the bottom of a 700px rail with half a screen of empty
   * ground between them and the list they act on. They sit under the list now,
   * wherever the list ends — see the rule's own comment in `components.css` for
   * why the drift that margin was defending against is bounded without it.
   */
  /**
   * The hairline over the two buttons.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ AN ELEMENT RATHER THAN A `border-top` ON `.inspector__actions`, AND    │
   * │  THE REASON IS A TEST THAT IS FROZEN TO THIS AGENT.                       │
   * │                                                                          │
   * │  `renderer-styles.test.ts` asserts `.inspector__actions` declares no      │
   * │  `margin-top` (the retired auto-margin, pinned so it stays retired) and   │
   * │  no `border` (so the row cannot mint a third control geometry). A rule    │
   * │  drawn on that element would have needed a `margin-top` to stand clear of │
   * │  the list, and it would have satisfied the border sweep only by being     │
   * │  spelled `border-top` — passing an assertion by picking the longhand it   │
   * │  does not name, which is gotcha 17's "the instrument never looked where   │
   * │  the defect was" written on purpose.                                     │
   * │                                                                          │
   * │  ⚠️ AND `.inspector__rule` ALREADY EXISTS AND ALREADY DRAWS THIS. It is   │
   * │  the hairline over the volume's free-space pair, in `--line-faint`, in    │
   * │  this same panel — so the two read as one system rather than as two ideas │
   * │  about how to divide a column, which is the argument `.inspector__        │
   * │  footnote` makes for its own border one block further down.               │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ `<hr>` IS `role="separator"` AND IT IS PUBLISHED, not `aria-hidden`. A
   * separator is a real landmark in a list a screen-reader user walks with the
   * arrow keys, and this one marks the boundary the whole panel turns on: above
   * it everything is a description, below it are two buttons, one of which
   * stages things for deletion. The summary's own rule is published for the same
   * reason and has been since it was built.
   */
  const actionRule = document.createElement('hr');
  actionRule.className = 'inspector__rule inspector__rule--actions';

  const actionBar = document.createElement('div');
  actionBar.className = 'inspector__actions';

  const collectButton = document.createElement('button');
  collectButton.type = 'button';
  collectButton.className = 'btn';
  collectButton.textContent = ACTION_LABELS.collect;
  collectButton.disabled = true;

  const revealButton = document.createElement('button');
  revealButton.type = 'button';
  revealButton.className = 'btn btn--quiet';
  revealButton.textContent = ACTION_LABELS.reveal;
  revealButton.disabled = true;

  actionBar.append(collectButton, revealButton);

  collectButton.addEventListener('click', () => {
    // ⚠️ READ FROM `head` RATHER THAN RE-RESOLVED HERE. `head` holds the subject
    // the rail is CURRENTLY SHOWING, so the button cannot act on anything the
    // user is not looking at — and the guard is the same predicate that decided
    // whether to enable it, asked again at the moment it matters.
    if (!canActOn(hasMap(), head.kind, head.nodeId)) return;
    deps.actions.collect([head.nodeId]);
  });

  revealButton.addEventListener('click', () => {
    if (!canActOn(hasMap(), head.kind, head.nodeId)) return;
    deps.actions.revealInFinder(head.nodeId);
  });

  /**
   * How the numbers above were measured, under everything.
   *
   * ⚠️ WRITTEN ONCE AT MOUNT AND NEVER TOUCHED AGAIN, which is what lets it be
   * true at every subject without costing the per-frame path anything: it has no
   * `hidden` toggle, no cached state and no line in `paint`. The two VOLUME rows
   * above it keep theirs, because those are about a volume and the panel has to
   * stop saying them the moment it is describing something else. See `FOOTNOTE`
   * for what each half rests on, and for the third claim that is deliberately
   * not in it.
   */
  const footnoteEl = document.createElement('p');
  footnoteEl.className = 'inspector__percent inspector__footnote';
  footnoteEl.textContent = FOOTNOTE;

  // The rail's reading order, stated once and only here: where this is, what it
  // is, how big it is, what kind of thing it is, what share of what it is, what
  // is inside it, the two things that can be done to it, — at the volume root
  // only — the volume's own two rows, and last how any of it was measured.
  //
  // ⚠️ THE ACTIONS SIT DIRECTLY UNDER THE TREE RATHER THAN LAST. A control
  // belongs beside its subject, and the subject of these two is the thing the
  // list above them describes; the volume's free-space pair is a footer about
  // the DISK, which is a different object and the right thing to have below
  // them. See `.inspector__actions` for the auto-margin this replaces.
  //
  // ⚠️ AND THE `LARGEST INSIDE` BLOCK IS GONE FROM THIS LINE. It was three rows
  // repeating the first three of the tree — see the box at the top of the file.
  //
  // ⚠️ THE PATH MOVED TO THE FRONT ABOVE, so these are appended rather than
  // inserted before it — the old `insertBefore(pathEl)` calls would now put the
  // whole rail above its own heading.
  //
  // ⚠️ THE FOOTNOTE IS LAST, BELOW THE VOLUME ROWS RATHER THAN BESIDE THEM. It
  // is the only block in the rail that is not about the subject at all, and a
  // footnote that moved up the panel when the volume rows vanished would be a
  // sentence changing position for a reason a reader cannot see.
  //
  // ⚠️ THE BADGES FOLLOW THE SHARES RATHER THAN LEADING THEM, WHICH IS A SWAP.
  // `Visual target.dc.html`'s rail reads path, name, figure, shares, badges —
  // the numbers finish the heading block and the chips are properties hung under
  // it. The old order put two chips between a 34px figure and the line that
  // explains it, which is the one place in the rail where two elements have to
  // be read as one thing.
  //
  // ⚠️ AND A HAIRLINE JOINS THE LINE, DIRECTLY OVER THE ACTIONS (pin 19). See
  // `actionRule` for why it is an element and not a border on the row below it.
  //
  // ⚠️ THE EYEBROW IS PART OF THE LIST RATHER THAN A SEVENTH BLOCK, which is why
  // it is appended immediately before the tree and why `.inspector__tree` gives
  // up its own top margin to it in `components.css`. A label that sat its own
  // `--space-2` clear of the thing it names would read as a heading for the
  // panel's bottom half.
  panel.append(percentBox, badgeBar, eyebrowEl, tree, actionRule, actionBar, summary, footnoteEl);

  // --- View-local state -----------------------------------------------------

  /**
   * Identity of the map the structure caches were computed from.
   *
   * One reference comparison per store notification answers "is anything I
   * computed still true?" — the store replaces the map wholesale, so nothing
   * finer is needed and nothing per-frame is affordable.
   */
  let sourceSeen: object | null = null;
  /** Index of the root's own cell, or `-1` when this map carries none. */
  let rootCell = 0;
  /** `1` where a cell has at least one child in this map. One pass per map. */
  let hasKids = new Uint8Array(0);

  /**
   * The painted cell's children, and their three totals.
   *
   * Allocated at mount and reused, like everything else on this path. The child
   * buffer holds one fewer than the pool does: the last row is reserved for the
   * one that admits the list was cut.
   */
  const childBuf = new Int32Array(MAX_ROWS - 1);
  const aggBuf = new Int32Array(AGG_LENGTH);

  /**
   * The stats line's clauses, packed. Allocated at mount and refilled per paint.
   *
   * ⚠️ A BUFFER RATHER THAN A RETURNED ARRAY, on `scanChildren`'s precedent and
   * for its reason: a paint runs every time the pointer crosses a tile boundary,
   * and four strings in a fresh array each time is exactly the small, frequent,
   * plausible-looking allocation the flat-heap criterion (P0.5) is about.
   */
  const statBuf: string[] = new Array<string>(STAT_CLAUSES).fill('');

  /**
   * Resolved row-fill colours, by branch-and-depth and by kind class.
   *
   * ⚠️ READ ONCE PER TOKEN PER MAP, NEVER PER ROW. See `deps.readToken` — this
   * is the cache that promise rests on. Cleared when the map changes, which is
   * the moment a theme change could have landed with it.
   */
  const branchColors: (string | undefined)[] = [];
  const kindColors = new Map<string, string>();

  /**
   * The two ends of the bar's strength ramp, resolved with the rest.
   *
   * ⚠️ `NaN` UNTIL A MAP HAS BEEN SEEN, AND `NaN` FOREVER IF THE STYLESHEET DOES
   * NOT DECLARE THEM — which is what makes `setBarAlpha` hand the decision back
   * to CSS rather than invent a number. See `alphaToken`.
   */
  let barFirst = Number.NaN;
  let barLast = Number.NaN;

  /** The header's facts, refilled per paint from whichever map is live. */
  const head: HeaderFacts = {
    name: '',
    bytes: 0,
    nodeId: -1,
    kind: 'node',
    kindClass: 'other',
    parent: -1,
    parentName: '',
    parentBytes: 0,
    note: '',
    rowBasis: 0,
    rowOfName: '',
    exploded: false,
  };

  /**
   * The KEYBOARD cursor's page: the cell whose children the tree lists when the
   * keyboard is driving. `null` until a key is pressed.
   *
   * ⚠️ NOT THE SAME AS WHAT IS ON SCREEN, AND THAT IS THE TWO-CURSORS RULE
   * (`store.ts`'s header). While the pointer has a subject the panel shows the
   * POINTER's page and this one waits; it is not moved, reset or nudged by
   * anything the mouse does. The moment the pointer leaves, it shows through —
   * the same precedence `highlightId()` applies to the chart.
   */
  let keySubject: number | null = null;
  /** Which row the keyboard cursor is on within `keySubject`'s page. */
  let keyFocus = 0;
  /** Does the tree hold DOM focus? Then the keyboard is driving the panel. */
  let treeFocused = false;
  /** Set by `ascend`, consumed by the paint that follows: the cell to land the cursor on. */
  let pendingReveal = -1;

  /**
   * The last cell the POINTER had, held after it leaves the map. `-1` for none.
   *
   * ⚠️ USER DECISION D4, AND IT IS THE REASON THE BUTTONS AT THE FOOT OF THIS
   * RAIL ARE SAFE. See `resolveSubject` for the failure it prevents; the resets
   * that keep it from going stale are all in `render`, and they are the whole of
   * what makes this not a third cursor.
   *
   * ⚠️ A CELL INDEX, WHICH IS ONLY MEANINGFUL WITHIN ONE MAP. That is why the
   * map-identity branch in `render` clears it unconditionally: a re-root, a
   * rescan and a WINDOW RESIZE all produce a new set of cells over the same
   * arena, and an index carried across one of those names a different tile.
   */
  let retained = -1;

  /**
   * What `filter` and `selectedIds` looked like last render.
   *
   * ⚠️ THE OBSERVABLE HALF OF "ESCAPE CLEARED SOMETHING". Escape is resolved by
   * `lib/keymap.ts` against the whole app — this view sees the RESULT rather than
   * the keystroke, and the result of the two links that do not close a modal is
   * exactly one of these two fields returning to empty. The rest of the chain
   * needs no signal of its own: `up` re-roots (new map), `to-picker` leaves the
   * screen, and both are already resets below. `[verified: source, lib/keymap.ts
   * — the Escape chain is menu, sheet, settings, preview, filter, selection, up,
   * picker]`
   */
  let hadFilter = false;
  let hadSelection = false;

  /** The cell index currently painted. The per-frame early-out compares against this. */
  let painted = NOTHING_PAINTED;
  /** Set by anything that invalidates the painting without changing the target. */
  let dirty = true;
  /** How many rows are visible, so keyboard clamping and `aria-setsize` agree. */
  let visibleRows = 0;
  /**
   * Did the list on screen come from `tree:children` rather than from the map?
   *
   * ⚠️ IT EXISTS FOR ONE READER — `paintPercents`, which must not print the
   * tile's `closedNote` beside a list that counts a different set. Written by
   * `fillRows` and read after it, which is the ordering `paintEyebrow` already
   * depends on and `paint` already states.
   */
  let listedFromWire = false;

  /**
   * Whether the two buttons are currently enabled. `null` before the first write.
   *
   * ⚠️ THE PER-FRAME DISCIPLINE, ONE FIELD FURTHER OUT THAN `setText`. `disabled`
   * is a property whose write invalidates style, and the answer changes only when
   * the SUBJECT does — which is many times a second during a sweep and not at all
   * for the rest of the time. Cached rather than assigned, for the reason
   * `views/dom.ts` gives for `setText`.
   */
  let actionsOn: boolean | null = null;

  /**
   * The last state seen.
   *
   * ⚠️ A CACHED REFERENCE RATHER THAN A STORE IMPORT. A view does not reach for
   * the store — it is handed state, which is what keeps `views/contracts.ts`'s
   * seam meaningful — and a keydown arrives between renders needing whatever was
   * current when it did.
   */
  let currentState: Readonly<AppState> | null = null;

  /**
   * How many directories the scanner was refused, for the hidden row's cause.
   *
   * ⚠️ A FACT ABOUT THE SCAN RATHER THAN ABOUT A CELL, AND THE FROZEN MANIFEST
   * HAS NOWHERE TO PUT IT. `ScanReady` carries `hiddenBytes` — a quantity, never
   * a count — so `store.ts` retains `ScanProgress.denied` past `scan:ready`
   * precisely so this clause can exist. Resolved once per paint from the state
   * that paint is for, on `views/treemap.ts`'s own precedent for the same value,
   * rather than threaded through `fillRows` into two row writers as a tenth
   * scalar argument on a path that runs twenty-seven times per hovered tile.
   *
   * ⚠️ AND THE WHOLE-SCAN COUNT IS THE RIGHT SCOPE, WHICH IS NOT OBVIOUS — it
   * would over-claim under a re-rooted map's own root. It cannot: hidden space
   * never appears on one. The engine answers `0n` for any root that is not the
   * snapshot's own, and for a folder scan outright, so the only row this clause
   * can reach is the volume's.
   * `[verified: source, engine/src/layout/treemap.ts — `hiddenBytesFor`]`
   */
  let deniedCount = 0;

  // --- Input ----------------------------------------------------------------

  tree.addEventListener('focus', () => {
    treeFocused = true;
    // Landing on the tree with no cursor yet starts at the top of the page that
    // is already on screen, rather than somewhere the user has to hunt for.
    if (keySubject === null) {
      keySubject = painted === NOTHING_PAINTED ? rootCell : painted;
      keyFocus = 0;
    }
    dirty = true;
  });

  tree.addEventListener('blur', () => {
    treeFocused = false;
    dirty = true;
  });

  tree.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!handleKey(event)) return;
    // ⚠️ ONLY WHEN IT WAS OURS. `mapKey` answers `null` for everything it does
    // not own, and a handler that called `preventDefault` unconditionally would
    // eat ⌘Q, ⌘W and Tab.
    event.preventDefault();
    event.stopPropagation();
  });

  // ⚠️ ONE DELEGATED LISTENER RATHER THAN 27. The pool rows outlive every
  // render, so per-row listeners would work — and would also be 27 closures
  // holding `deps` for the life of the window, to save one `closest`.
  tree.addEventListener('click', (event: MouseEvent) => {
    const index = rowIndexOf(event.target);
    if (index < 0) return;
    // ⚠️ A CLICK FOCUSES; IT DOES NOT RE-ROOT. Teardown research of the paid
    // incumbent: the panel is "a read-out, not a hover target". Click is not
    // hover, but the same reasoning applies one step out — a rail whose rows
    // re-root on a single click turns a stray click mid-sweep into a subtree the
    // user did not ask for. Return does it, and so does a double click, which is
    // the platform's spelling for "open".
    keySubject = currentSubject();
    keyFocus = index;
    tree.focus();
    dispatchFocus(index);
    dirty = true;
  });

  tree.addEventListener('dblclick', (event: MouseEvent) => {
    const index = rowIndexOf(event.target);
    if (index >= 0) reroot(index);
  });

  return {
    render(state: Readonly<AppState>): void {
      currentState = state;

      // ⚠️ THE ONLY PLACE STRUCTURE IS RECOMPUTED. `render` runs on a store
      // notification — a few times a minute — and `renderHover` runs sixty times
      // a second; everything that walks the whole cell array belongs here.
      const source = mapOf(state);
      if (source !== sourceSeen) {
        sourceSeen = source;
        recomputeStructure(state);
        // Both cursors reset on a re-root in the store, for the reason its
        // comment gives: a cursor pointing at a cell that no longer exists is
        // how the panel ends up describing something that is not on screen. The
        // keyboard page is the same kind of pointer and resets with them.
        keySubject = null;
        keyFocus = 0;
        pendingReveal = -1;
        painted = NOTHING_PAINTED;
        // ⚠️ AND THE RETAINED POINTER SUBJECT GOES WITH THEM, which covers three
        // of D4's four resets at once — the zoom root changing, a rescan landing
        // and the scan id changing all replace the map wholesale (`store.ts`'s
        // `setTreemap` and `applyScanReady`). A resize does too, and it must:
        // the cells renumber, so the index would name a different tile.
        retained = -1;
        // The buttons' cached state is about a subject that no longer exists.
        actionsOn = null;
      }

      // ⚠️ D4'S REMAINING TWO RESETS, BOTH READ AS TRANSITIONS RATHER THAN AS
      // STATES. `filter === ''` is true for most of the app's life and would
      // clear the retained subject on every notification; what D4 asks for is
      // the moment a filter or a selection was CLEARED, which is the falling
      // edge. Leaving the result screen is the same shape.
      const hasFilter = state.filter !== '';
      const hasSelection = state.selectedIds.length > 0;
      const onResult = state.screen === 'result';
      if ((hadFilter && !hasFilter) || (hadSelection && !hasSelection) || !onResult) {
        retained = -1;
      }
      hadFilter = hasFilter;
      hadSelection = hasSelection;

      // The rail is the result screen's furniture. On the picker it is not
      // empty, it is ABSENT — an `<aside>` landmark with nothing in it is a
      // rotor entry that leads nowhere.
      panel.hidden = !onResult || source === null;
      dirty = true;
    },

    renderHover(state: Readonly<AppState>, frame: HoverFrame | null): void {
      currentState = state;
      const source = mapOf(state);
      if (source === null) {
        painted = NOTHING_PAINTED;
        return;
      }

      // ⚠️ A FRAME AGAINST A MAP THE CACHES HAVE NOT SEEN IS SKIPPED RATHER
      // THAN PAINTED. `render` is what recomputes structure, and it runs on
      // every store notification, so this is at most one dropped frame between
      // a new map landing and the notification that carries it — against the
      // alternative, which is a panel drawn with the previous map's root, item
      // counts and child ranges. `painted` is already reset, so nothing sticks.
      if (source !== sourceSeen) return;

      // ┌─────────────────────────────────────────────────────────────────────┐
      // │  THE TWO CURSORS, RESOLVED FOR THIS PANEL.                         │
      // │                                                                    │
      // │  `store.ts` fixes the chart's rule as `hoverId ?? focusId` — the    │
      // │  pointer wins while it HAS a subject, the keyboard shows through    │
      // │  otherwise. The panel follows it, with one addition: while the tree │
      // │  itself holds DOM FOCUS, the keyboard wins outright.                │
      // │                                                                    │
      // │  ⚠️ THAT ADDITION IS AN ACCESSIBILITY REQUIREMENT RATHER THAN A     │
      // │  PREFERENCE. `aria-activedescendant` may only name an element that  │
      // │  is actually rendered. If a pointer resting anywhere on the chart   │
      // │  could hold the panel on its own page, a keyboard user's focused    │
      // │  row would not be in the DOM to point at, and the tree would        │
      // │  announce nothing at all — the exact failure the tree exists to     │
      // │  prevent. It costs a mouse user nothing: a pointer on the chart is  │
      // │  a pointer not on the tree, so the tree does not have focus.        │
      // │                                                                    │
      // │  ⚠️ AND SINCE D4 THERE IS A THIRD CANDIDATE UNDER BOTH OF THEM: the │
      // │  LAST pointer subject, held for the walk from the map to the        │
      // │  buttons at the foot of this rail. `resolveSubject` is the whole    │
      // │  precedence, pure and table-tested.                                 │
      // └─────────────────────────────────────────────────────────────────────┘
      //
      // ⚠️ `frame === null` MEANS "NOTHING UNDER THE POINTER", NOT "cellIndex
      // is -1": `main.ts` passes `null` for off-the-well AND for bare canvas
      // (cell `0` is the root, which covers the viewport and is never painted),
      // so a frame that arrives always names a real tile. `[verified: source,
      // main.ts renderHover]`
      const hover = frame === null ? -1 : frame.cellIndex;
      if (hover >= 0) retained = hover;

      const target = resolveSubject(hover, keySubject ?? -1, retained, rootCell, treeFocused);

      // The per-frame early-out. Sixty times a second the answer is almost
      // always "the same tile as last frame", and the cheapest possible response
      // to that is what makes a rail rewritten on every mouse-move affordable.
      if (target === painted && !dirty) return;
      painted = target;
      dirty = false;

      paint(state, target);
    },
  };

  /**
   * The map this state carries, or `null` before one has arrived.
   *
   * ⚠️ THE IDENTITY THE STRUCTURE CACHES ARE KEYED ON, which is why it is a
   * named function over one field rather than the field itself: the store
   * replaces the map wholesale, so a reference comparison against this answers
   * "is anything I computed still true?", and every reader of that question
   * asks it in one place.
   */
  function mapOf(state: Readonly<AppState>): object | null {
    return state.treemap;
  }

  // --- Painting -------------------------------------------------------------

  function paint(state: Readonly<AppState>, target: number): void {
    // Read here rather than in `render`, so the count and the rows it qualifies
    // always come from one state object. See the field.
    deniedCount = state.deniedCount;

    const atRoot = target === rootCell;
    resolveHeader(state, target);

    // The rows are filled first: the header's item count is what the rows turn
    // out to be, rather than a number from elsewhere that could disagree with
    // what is printed directly beneath it.
    const items = fillRows(state, target);

    setText(nameEl, head.name);
    // ⚠️ THE SIZE LINE IS THE BYTES AND ONLY THE BYTES, IN TWO PIECES.
    // `headerSizeParts` carries both reasons: the count it used to be joined to
    // is written into the stat block below by `paintPercents`, and the unit is
    // set at 0.6em so the figure outranks it. The separating space is inside the
    // unit span so that it is set at the unit's size — see the mount.
    const size = headerSizeParts(head.bytes);
    setText(sizeFigureEl, size.figure);
    setText(sizeUnitEl, size.unit === '' ? '' : ` ${size.unit}`);
    // The heading is the panel's accessible name, via the tree's
    // `aria-labelledby`. It gets the spoken voice; the visible text stays
    // compact. See `lib/speech.ts` for why those are different strings.
    nameEl.setAttribute('aria-label', headerSpoken(head.name, head.bytes));

    // ⚠️ THE PATH IS SHOWN ONLY FOR THE NODE IT IS ACTUALLY ABOUT.
    // `state.details` answers for the SETTLED node, not the hovered one — a
    // deliberate request rather than an ambient one (`shared/ipc.ts`) — so
    // printing it under a different node's heading would put somebody's path
    // beside somebody else's name.
    //
    // ⚠️ THE CHECK IS NAMED NOW BECAUSE SOMETHING ELSE IS ABOUT TO DEPEND ON IT.
    // It used to be an inline conjunction that mattered only when a preview had
    // been opened; once main fills this slot on a hover settle, it is the thing
    // standing between a late answer and somebody else's path under this
    // heading. See `detailsAreFor`, including what it cannot catch.
    //
    // ⚠️ THE VISIBLE STRING IS SHORTENED AND THE `title` IS NOT. `pathDisplay`
    // takes the data volume's mount root off the front — the design review's
    // "true and unhelpful" `/System/Volumes/Data/Users/…` — and the tooltip
    // carries exactly what arrived, so the long form is one hover away and the
    // shortened one is what somebody copies. The element also clips at three
    // rows (`.inspector__path`), which is the other reason a `title` earns its
    // place here.
    const details = state.details;
    const detailsAreOurs = detailsAreFor(details, head.nodeId);
    const fullPath = detailsAreOurs ? details.displayPath : '';
    setText(pathEl, pathDisplay(fullPath));
    if (pathEl.title !== fullPath) pathEl.title = fullPath;

    // ⚠️ THE SAME REQUEST ANSWERS THE ONE SHAPE CLAIM THE MAP CANNOT PROVE ON
    // ITS OWN, AND THE WORD IT EARNS IS A BADGE AGAIN. `badgeFolder` is
    // unchanged and so is its evidence rule (`tree:details` when it has answered
    // for this exact node, the drawn children otherwise); what moved twice is
    // where the word is printed — badge, then stats clause, now badge. The
    // argument for each move, including this one, is at `BADGE_KINDS`.
    const isFolder = badgeFolder(
      head.kind,
      hasChildren(target),
      detailsAreOurs ? details.isDirectory : null,
    );

    paintBadges(isFolder);
    paintPercents(state, atRoot, items);
    // ⚠️ AFTER `fillRows`, WHICH IS THE ONLY ORDER THAT WORKS. Whether the label
    // is drawn at all is a fact about the FINISHED list (`visibleRows`), exactly
    // as the bar's width and strength are.
    paintEyebrow(items);
    paintActions();

    // Free space belongs to the volume, so it appears under the volume's root
    // and vanishes the moment the chart is re-rooted into a subtree — where the
    // question is "what is inside this", not "how full is this".
    const scan = state.scan;
    const showSummary = atRoot && scan !== null && scan.rootId === mapRootId(state);
    summary.hidden = !showSummary;
    if (showSummary && scan !== null) {
      setText(freeRow.value, formatBytes(scan.freeBytes));
      freeRow.row.setAttribute('aria-label', spoken(LABELS.free.spoken, scan.freeBytes, 0));
      setText(purgeableRow.value, formatBytes(scan.freePurgeableBytes));
      purgeableRow.row.setAttribute(
        'aria-label',
        spoken(LABELS.purgeable.spoken, scan.freePurgeableBytes, 0),
      );
    }

    // The roving cursor may only name a row that is on screen.
    if (keyFocus >= visibleRows) keyFocus = visibleRows > 0 ? visibleRows - 1 : 0;
    const showCursor = treeFocused && keySubject === target && visibleRows > 0;
    const cursorRow = showCursor ? rows[keyFocus] : undefined;
    if (cursorRow !== undefined) tree.setAttribute('aria-activedescendant', cursorRow.li.id);
    else tree.removeAttribute('aria-activedescendant');

    for (let i = 0; i < visibleRows; i += 1) {
      const row = rows[i];
      if (row !== undefined) setClass(row.li, 'inspector__row--focused', showCursor && i === keyFocus);
    }
  }

  /**
   * Fill `head` from whichever map is live.
   *
   * ⚠️ `rootName` RATHER THAN THE ROOT CELL'S OWN NAME AT THE ROOT. The root
   * node's stored name is EMPTY by frozen decision — no single path component
   * can represent `/System/Volumes/Data` — and main substitutes the volume's
   * name into that field and only that field.
   *
   * ⚠️ AND AT AN EXPLODED ROOT THE SUBJECT IS THE PROMOTED FOLDER, NOT THE
   * ROOT. See `rootSubjectName`: when the map is mostly one directory's
   * contents, a rail headed with the volume's name describes the one thing in
   * the window that was not drawn — and `Add to bin` would stage it. The three
   * facts move together (`hasExplodedRoot`), and the ROWS do not move with them
   * (`rowBasis`), because the rows are the map's rather than the folder's.
   */
  function resolveHeader(state: Readonly<AppState>, target: number): void {
    const atRoot = target === rootCell;
    head.parent = -1;
    head.parentName = '';
    head.parentBytes = 0;

    const treemap = state.treemap;
    const cell = treemap?.cells[target];
    head.name = atRoot ? rootSubjectName(treemap) : cellName(cell);
    head.bytes = atRoot ? rootSubjectBytes(treemap) : (cell?.sizeBytes ?? 0);
    head.nodeId = atRoot ? rootSubjectId(treemap) : (cell?.nodeId ?? -1);
    head.kind = cell?.kind ?? 'node';
    head.kindClass = cell?.kindClass ?? 'other';
    head.exploded = atRoot && hasExplodedRoot(treemap);

    // What the child rows are a share of, AND what they sum to. Identical to the
    // two above except at an exploded root, where the rows belong to the map and
    // the heading does not — the box on `HeaderFacts.rowBasis` has the failure
    // this prevents, and `listBasisLine` is where the divergence is said out
    // loud rather than left for the reader to infer from a total that does not
    // add up.
    head.rowBasis = atRoot ? rootRowBasis(treemap) : head.bytes;
    head.rowOfName = atRoot ? (treemap?.rootName ?? '') : head.name;

    // The one extra fact the wire carries about a rectangle with no children in
    // the map. A fold has `foldLargest*`; a tile the layout closed has
    // `closed*`; everything else has neither and the line stays hidden.
    head.note =
      cell === undefined || atRoot
        ? ''
        : cell.kind === 'smaller'
          ? foldNote(cell.foldLargestName, cell.foldLargestBytes)
          : closedNote(cell.closedCount, cell.closedLargestBytes);

    const parent = atRoot ? -1 : (cell?.parentCell ?? -1);
    head.parent = parent;
    if (parent >= 0 && treemap !== null) {
      const above = treemap.cells[parent];
      head.parentName = parent === rootCell ? treemap.rootName : cellName(above);
      head.parentBytes = parent === rootCell ? treemap.rootSizeBytes : (above?.sizeBytes ?? 0);
    }
  }

  /** The node the live map is rooted at, so the volume rows appear under the volume and nowhere else. */
  function mapRootId(state: Readonly<AppState>): number {
    return state.treemap?.rootId ?? -1;
  }

  /**
   * The two badges, from the two predicates.
   *
   * ⚠️ WRITTEN AS `hidden`, NOT AS A CLASS. A badge that does not apply is out
   * of the accessibility tree entirely; the alternative — a class that hides it
   * visually — leaves "regenerates" in the panel's read-out for a folder that
   * does not, which is the kind of claim this product cannot afford to make by
   * accident.
   *
   * ⚠️ IT NO LONGER TAKES THE SUBJECT OR THE DETAILS, because the one predicate
   * that needed them left for the stats line. `badgeFolder` is still asked, once
   * per paint, in `paint` — the evidence rule did not move with the word.
   *
   * ⚠️ AND IT NO LONGER TOGGLES THE BAR, only the badges inside it. The strip is
   * a reserved slot now; the box at `badgeBar` has the measurement and the
   * stylesheet half. Toggling the container is what made the block's height a
   * function of the hovered tile.
   */
  function paintBadges(isFolder: boolean): void {
    // ⚠️ THE INDICES ARE `BADGE_KINDS`' ORDER AND NOTHING ELSE HOLDS THEM IN
    // STEP. The pool is built by iterating that tuple, so a member inserted
    // there without a line here paints somebody else's word — which is why the
    // test asserts the tuple's exact contents and not only its length.
    const on0 = isFolder;
    const on1 = badgeRegenerates(head.kind, head.kindClass);
    const on2 = badgeUnreadable(head.kind);

    const folder = badges[0];
    if (folder !== undefined && folder.hidden === on0) folder.hidden = !on0;
    const regenerates = badges[1];
    if (regenerates !== undefined && regenerates.hidden === on1) regenerates.hidden = !on1;
    const unreadable = badges[2];
    if (unreadable !== undefined && unreadable.hidden === on2) unreadable.hidden = !on2;
  }

  /**
   * The one stats line — `113 items · 41% of Library · 3% of Macintosh HD` —
   * and the note under it.
   *
   * ⚠️ EVERY CLAUSE'S SUPPRESSION RULE IS UNCHANGED FROM WHEN EACH WAS ITS OWN
   * PARAGRAPH. That is the point of collapsing them rather than rewriting them:
   * the count still goes at an exploded root, the parent share still goes at the
   * root, the root share still goes when the parent IS the root, and the kind
   * word still appears only on the evidence `badgeFolder` accepts. What changed
   * is that four blocks became four clauses, and `packStats` closes the gaps.
   *
   * ⚠️ THE FIRST CLAUSE IS THE ONE EXCEPTION AND IT IS AN ADDITION RATHER THAN
   * A RELAXATION: where the count is suppressed — an exploded root, and only
   * there — the slot carries `listBasisLine`, the total of the rows below and
   * the name they belong to. The suppressed clause said a mixture; this one says
   * which two things were mixed.
   */
  function paintPercents(state: Readonly<AppState>, atRoot: boolean, items: number): void {
    // What is inside it, first in the line, because it is about the subject
    // itself while the two shares are about its context.
    //
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ AND IT IS SUPPRESSED AT AN EXPLODED ROOT, WHICH IS AN HONESTY     │
    // │  RULE RATHER THAN A LAYOUT ONE.                                      │
    // │                                                                     │
    // │  `items` counts the ROOT CELL's children, folds expanded to          │
    // │  everything they swallowed — every item in the map. At an exploded   │
    // │  root the heading names the promoted folder, so "84 items" printed   │
    // │  directly under `alex` reads as a count of what is in `alex`, and  │
    // │  it is not: it also counts `System`, `Library` and the root's own    │
    // │  tail. There is no honest number here to print — the wire carries    │
    // │  the exploded folder's SIZE and not its item count — so the line     │
    // │  goes rather than saying a mixture under a name.                     │
    // │                                                                     │
    // │  The count is not lost from the window: the status bar reports the   │
    // │  scan's own totals, which are about the volume and say so.           │
    // │                                                                     │
    // │  ⚠️⚠️ AND THE SLOT IS NOT LEFT EMPTY — IT CARRIES THE LIST'S OWN      │
    // │  TOTAL, WHICH IS THE OTHER HALF OF THE SAME HONESTY RULE.            │
    // │                                                                     │
    // │  Suppressing the count stopped the panel SAYING a mixture under      │
    // │  `alex`'s name; it did nothing about the mixture itself, which is   │
    // │  the LIST — `Applications`, `System`, `private` and `hidden space`   │
    // │  under a 34px `256 GB` they are not part of, summing to 512 GB.  │
    // │  A figure over a list is read as that list's total everywhere else   │
    // │  in this panel, because everywhere else it is. `listBasisLine` names │
    // │  the second number and what it belongs to, and it is EMPTY wherever  │
    // │  the two agree — see the boxes at `listBasisLine` and `rowBasis`.    │
    // └─────────────────────────────────────────────────────────────────────┘
    const count = head.exploded
      ? listBasisLine(head.rowBasis, head.bytes, head.rowOfName)
      : itemCountLine(items);

    // Of the parent. Absent at the root, which has none.
    const ofParent = atRoot ? '' : percentLine(percentOf(head.bytes, head.parentBytes), head.parentName);

    // Of the map's root. Hidden when the parent IS the root, where it would say
    // the same thing a second time.
    const rootName = state.treemap?.rootName ?? '';
    const rootBytes = state.treemap?.rootSizeBytes ?? 0;
    const ofRoot =
      atRoot || head.parent === rootCell ? '' : percentLine(percentOf(head.bytes, rootBytes), rootName);

    const clauses = packStats(count, ofParent, ofRoot, statBuf);

    // ⚠️ THE SEPARATOR AT `i` SITS BETWEEN CLAUSE `i` AND CLAUSE `i + 1`, which
    // is why it is shown one short of the count: `packStats` compacts, so the
    // visible clauses are always the first `clauses` of the pool and there is
    // never a dot with nothing on one side of it.
    for (let i = 0; i < STAT_CLAUSES; i += 1) {
      const clause = statClauses[i];
      if (clause !== undefined) {
        const on = i < clauses;
        if (on) setText(clause, statBuf[i] ?? '');
        if (clause.hidden === on) clause.hidden = !on;
      }
      const sep = statSeps[i];
      if (sep !== undefined) {
        const on = i < clauses - 1;
        if (sep.hidden === on) sep.hidden = !on;
      }
    }

    // Hidden rather than left empty when the subject has nothing to say: an
    // empty paragraph is a gap the eye reads as a missing value.
    const showStats = clauses > 0;
    if (statsEl.hidden === showStats) statsEl.hidden = !showStats;

    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE CLOSED TILE'S NOTE GOES WHEN THE LIST ARRIVES, AND THIS IS  │
    // │  AN HONESTY RULE RATHER THAN A TIDY-UP.                              │
    // │                                                                     │
    // │  `closedNote` prints `CellWire.closedCount` — "213 items, none over  │
    // │  12.4 GB" — and that number counts what the LAYOUT closed: the       │
    // │  read-through chain's END plus the siblings it stepped past. The     │
    // │  list above counts the SUBJECT's own children. They are two true     │
    // │  statements about two different folders and they come apart on any   │
    // │  tile whose interior read through — measured on the mock at depth 3, │
    // │  0 of 15 closed tiles at 904x689, 3 of 23 at 1176x778 and 8 of 41 at │
    // │  1600x1000 `[verified: run 2026-08-18]`, e.g. a tile saying          │
    // │  `18 items` over a folder with 13 children.                          │
    // │                                                                     │
    // │  Printing both would put two different item counts an inch apart in  │
    // │  a panel whose first claim is honest accounting. The rail keeps the  │
    // │  one it can enumerate — the eyebrow and the rows come from the same  │
    // │  answer, which is launch QA finding 3's rule ("the rail prints the   │
    // │  list's own basis rather than silently correcting the other          │
    // │  surface") — and the TILE keeps its own line on the canvas, where    │
    // │  nothing contradicts it. Orchestrator ruling, 2026-08-18.            │
    // │                                                                     │
    // │  ⚠️ THE FOLD'S NOTE IS UNTOUCHED: a fold subject has `nodeId: -1`,   │
    // │  `wireListFor` refuses it, and `foldLargestName` names a thing no    │
    // │  list on this panel enumerates.                                      │
    // │                                                                     │
    // │  ⚠️ AND THE DISCREPANCY IS A KNOWN-OPEN, NOT A CLOSED ITEM. Nothing  │
    // │  here fixes the TILE, which still prints another folder's count on   │
    // │  the canvas; `packages/engine` is a sentinel this pass. Recorded in  │
    // │  `docs/tasks.md`.                                                    │
    // └─────────────────────────────────────────────────────────────────────┘
    //
    // Resolved in `resolveHeader` because it is a fact about the subject rather
    // than about the rows; suppressed HERE because whether the rows answered it
    // is not known until `fillRows` has run.
    const note = listedFromWire ? '' : head.note;
    setText(noteEl, note);
    const showNote = note !== '';
    if (noteEl.hidden === showNote) noteEl.hidden = !showNote;
  }

  /**
   * The eyebrow over the list, and whether there is a list for it to be over.
   *
   * ⚠️ THE TEXT IS WRITTEN BEFORE THE `hidden` TOGGLE AND ONLY WHEN SHOWN, on
   * `paintPercents`' precedent: `setText` on a box nobody can see is a string
   * comparison and a possible write for no pixels, on the per-frame path.
   */
  function paintEyebrow(items: number): void {
    const on = visibleRows > 0;
    if (on) setText(eyebrowEl, insideLabel(items, head.exploded));
    if (eyebrowEl.hidden === on) eyebrowEl.hidden = !on;
  }

  /** Is there a map at all? The first of `canActOn`'s three refusals. */
  function hasMap(): boolean {
    return currentState !== null && currentState.treemap !== null;
  }

  /**
   * The two buttons' enabled state, written only when it changes.
   *
   * ⚠️ IT IS DECIDED FROM `head`, WHICH IS THE SUBJECT ON SCREEN. A button
   * enabled by one rule and acting under another is how a control ends up doing
   * something to a node the user was not looking at; `canActOn` is asked here and
   * again in the click handler, with the same three arguments.
   */
  function paintActions(): void {
    const on = canActOn(hasMap(), head.kind, head.nodeId);
    if (actionsOn === on) return;
    actionsOn = on;
    collectButton.disabled = !on;
    revealButton.disabled = !on;
  }

  /**
   * Write the rows for `target`'s children, hide the rest, and answer with the
   * header's item count.
   *
   * ⚠️ THE ROWS ARE DERIVED FROM THE MAP WITH NO IPC AND NO TREE WALK. The
   * children of the node behind cell `i` are the cells one depth in whose
   * `parentCell` is `i` — already size-descending, because that is the order the
   * layout emitted them in. The whole panel is therefore a scan of one
   * contiguous slice of an array the renderer already holds, which is what makes
   * it affordable on a hover. Main answering a question per mouse-move would put
   * a process boundary inside a 16 ms frame budget.
   */
  function fillRows(state: Readonly<AppState>, target: number): number {
    const treemap = state.treemap;
    if (treemap === null) {
      listedFromWire = false;
      finishRows(0);
      return 0;
    }
    const mode = state.prefs.colourMode ?? 'size';

    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE MAP FIRST, ALWAYS, AND THE WIRE ONLY WHERE THE MAP DREW      │
    // │  NOTHING. THE TWO LISTS ARE NOT INTERCHANGEABLE.                     │
    // │                                                                     │
    // │  The map's own children carry the FOLD and HIDDEN SPACE, which are   │
    // │  tiles rather than directory entries and therefore exist on no       │
    // │  wire list; they also carry the cell index every one of this         │
    // │  panel's gestures is addressed by — →, the chart highlight, the      │
    // │  cursor's landing after ←. A rail that preferred the wire wherever   │
    // │  it had one would silently drop a `1,204 smaller items` row and the  │
    // │  volume's `hidden space`, which are the two rows this product exists │
    // │  to show.                                                           │
    // │                                                                     │
    // │  So the wire is an ADDITION at exactly the subjects that had no      │
    // │  list at all: 15 of 19 pointable tiles at 904x689, 23 of 33 at the   │
    // │  shipped 1176x778, 41 of 55 at the design mock's 1600x1000           │
    // │  `[verified: run 2026-08-18]`. Every subject that has rows today     │
    // │  keeps exactly the rows it has, which is what makes this additive    │
    // │  rather than a rewrite of a tested list.                            │
    // └─────────────────────────────────────────────────────────────────────┘
    // ⚠️ THE DECISION IS `useWireList`'S, WHICH IS PURE AND TABLED. All four of
    // its refusals matter and none of them is plumbing — see its box.
    const wire = state.children;
    if (useWireList(wire, head.kind, head.nodeId, target === rootCell, hasChildren(target))) {
      return fillRowsFromWire(treemap, target, wire, mode);
    }
    listedFromWire = false;
    return fillRowsFromCells(treemap, target, mode);
  }

  /**
   * The rows for a subject the map drew nothing inside.
   *
   * ⚠️ IT REUSES EVERYTHING BELOW IT AND REPLACES ONLY THE SOURCE. The pool,
   * the overflow row, the bar's width and strength, the roving cursor and the
   * `aria-posinset`/`aria-setsize` pass are `finishRows`' and are untouched —
   * which is why this function ends by calling it rather than by publishing
   * anything itself.
   *
   * ⚠️ AND IT RETURNS `total` RATHER THAN THE NUMBER OF ROWS WRITTEN. That is
   * the eyebrow's number (`Inside · N items`), and it has to come from the same
   * answer the rows came from: a heading counting one thing over a list of
   * another is the failure launch QA's finding 3 recorded, and `ChildListWire`
   * carries the reason `total` is not the tile's own `closedCount` either.
   */
  function fillRowsFromWire(
    treemap: Treemap,
    target: number,
    wire: ChildList,
    mode: string,
  ): number {
    const saysKind = speaksKind(mode);
    // ⚠️ THE BRANCH IS THE SUBJECT'S OWN, WHICH IS EXACT RATHER THAN A GUESS.
    // `CellWire.branch` is inherited from the depth-1 ancestor, so every
    // descendant of this tile carries the palette index this tile carries —
    // which is why the wire does not send one per row (`ChildRowWire`).
    const branch = treemap.cells[target]?.branch ?? -1;

    const written = wire.rows.length < MAX_CHILD_ROWS ? wire.rows.length : MAX_CHILD_ROWS;
    let out = 0;
    for (let i = 0; i < written; i += 1) {
      const row = wire.rows[i];
      if (row === undefined) continue;
      writeChildRow(out, row, fillFor(row.kindClass, row.kindShare, branch, !row.isDir, mode), saysKind);
      out += 1;
    }

    // ⚠️ THE SAME OVERFLOW ROW, FROM A DIFFERENT SUBTRACTION. `total` is the
    // directory's own child count and `written` is what the pool took, so this
    // is the honest remainder — the row is "not decoration" for the reason
    // `MAX_ROWS` gives: a list silently cut is a list that lies about what is
    // in a directory.
    const dropped = wire.total - written;
    if (dropped > 0) writeOverflow(out++, dropped);

    // ⚠️ "THE WIRE LISTED IT" MEANS ROWS ON SCREEN, NOT "A LIST ARRIVED", AND
    // THE DIFFERENCE IS THE ONE CASE WHERE SUPPRESSING THE NOTE WOULD LOSE
    // INFORMATION. An answer with no rows in it says nothing about what is
    // inside; the closed tile's note does, and it stays. It cannot happen
    // today — a tile is only closed over children, so `total` is at least one —
    // which is exactly why the condition is written as what it MEANS rather
    // than as the constant that currently implies it.
    listedFromWire = out > 0;
    finishRows(out);
    return wire.total;
  }

  function fillRowsFromCells(treemap: Treemap, target: number, mode: string): number {
    const cells = treemap.cells;
    // Asked once per paint rather than once per row: it is a fact about the
    // MODE, and twenty-seven identical answers is twenty-six too many on a path
    // that runs whenever the pointer crosses a tile boundary.
    const saysKind = speaksKind(mode);
    scanChildren(cells, treemap.depthOffsets, target, childBuf, aggBuf);

    const total = aggBuf[AGG_TOTAL] ?? 0;
    const items = aggBuf[AGG_ITEMS] ?? 0;
    const sawHidden = (aggBuf[AGG_HIDDEN] ?? 0) === 1;
    const written = total < childBuf.length ? total : childBuf.length;

    let out = 0;
    for (let i = 0; i < written; i += 1) {
      const index = childBuf[i] ?? -1;
      const cell = cells[index];
      if (cell === undefined) continue;
      // ⚠️ ONE COLOUR, ONE WRITE, SINCE RULING 20. The dot and the bar behind
      // the name were the same fact ("which tile on the map is this row") and
      // resolved one token between them; the disc is gone and the bar is the
      // whole of that fact now, in both modes.
      const color = rowFill(cell, mode, !hasChildren(index));
      writeRow(out, index, cell, color, saysKind);
      out += 1;
    }

    // ⚠️ HIDDEN SPACE IS SYNTHESISED WHEN THE MAP DID NOT CARRY A TILE FOR IT.
    // The engine emits one under a volume root and `CellWire` forbids a renderer
    // from dropping the kind — but `hiddenBytes` is on the wire too, and a map
    // reporting the bytes without a tile must still show them. "Silently
    // under-reporting is worse than showing a gap" (the teardown research) is
    // the product's founding claim, and it does not get to depend on which of
    // two fields happened to be populated.
    if (!sawHidden && target === rootCell && treemap.hiddenBytes > 0 && out < MAX_ROWS - 1) {
      writeHiddenRow(out, treemap.hiddenBytes, HIDDEN_FILL);
      out += 1;
    }

    const dropped = total - written;
    if (dropped > 0) writeOverflow(out++, dropped);
    finishRows(out);
    return items;
  }

  /** Hide the surplus rows, publish the positions, and land a pending reveal. */
  function finishRows(out: number): void {
    for (let i = out; i < MAX_ROWS; i += 1) {
      const row = rows[i];
      if (row === undefined) continue;
      // `hidden` rather than a class: it takes the row out of the accessibility
      // tree as well as off the screen, so `aria-setsize` and what a screen
      // reader counts cannot disagree.
      if (!row.li.hidden) row.li.hidden = true;
      rowCell[i] = -1;
      rowNode[i] = -1;
      rowIsDir[i] = 0;
      // ⚠️ CLEARED WITH THE OTHER TWO, AND FOR THE REASON `setBarAlpha` GIVES
      // ABOUT ITS OWN STALE INLINE VALUE: the pool outlives every map, and a
      // byte count left behind by a longer list would be included in the next
      // subject's `widest` and shrink every bar on screen against a row that is
      // not there.
      rowBytes[i] = 0;
    }

    visibleRows = out;

    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ EVERY ROW IS LEVEL 1, BECAUSE EVERY ROW IS A DIRECT CHILD OF THE │
    // │  TREE ELEMENT. THIS PANEL DRILLS DOWN; IT DOES NOT NEST.            │
    // │                                                                     │
    // │  This attribute used to be computed from the map's own depth, which  │
    // │  announced "level 4" on a list whose DOM contains exactly one level  │
    // │  and no level-3 parent to have descended                             │
    // │  from. `aria-level` counts from the root OF THE ACCESSIBILITY TREE,  │
    // │  so a number larger than the structure that is actually published is │
    // │  a claim about elements that do not exist. A screen-reader user      │
    // │  hearing "level 4" reasonably expects ↑ to reach a level-3 sibling,  │
    // │  and there is none to reach.                                        │
    // │                                                                     │
    // │  The depth is NOT lost by saying this honestly: the breadcrumb       │
    // │  publishes the crumb trail, and the panel's heading names where the  │
    // │  cursor is. Those describe the structure with elements a user can    │
    // │  actually navigate to, which is the whole difference.                │
    // │                                                                     │
    // │  ⚠️ SET EXPLICITLY RATHER THAN OMITTED. `aria-level` on a treeitem   │
    // │  is otherwise inferred from the DOM, which would arrive at 1 anyway  │
    // │  — writing it means the decision is visible here rather than being   │
    // │  an accident of markup somebody could nest later.                    │
    // └─────────────────────────────────────────────────────────────────────┘
    // ⚠️ THE BAR'S STRENGTH RIDES ALONG HERE, AND THIS IS THE ONLY PLACE IT
    // CAN. It is a function of the row's place in the list and of how long the
    // list turned out to be — exactly what `aria-posinset` and `aria-setsize`
    // are — and neither number exists until the fill loop above has finished
    // counting. `setBar` runs per row DURING that loop and cannot know either.
    //
    // ⚠️ THE BAR'S WIDTH JOINED IT, AND IT IS THE SAME ARGUMENT ONE STEP
    // STRONGER. The width is a share of the WIDEST ROW IN THE LIST
    // (`setBarWidth`), which is not merely unknown to a mid-loop writer but
    // undefined until the last row is in — including the synthesised hidden-space
    // row, which is written after every real child and can be the widest of them.
    // Computed over the rows that were actually written, so a pool row hidden by
    // the loop above cannot contribute.
    let widest = 0;
    for (let i = 0; i < out; i += 1) {
      const bytes = rowBytes[i] ?? 0;
      if (bytes > widest) widest = bytes;
    }

    for (let i = 0; i < out; i += 1) {
      const row = rows[i];
      if (row === undefined) continue;
      row.li.setAttribute('aria-setsize', String(out));
      row.li.setAttribute('aria-posinset', String(i + 1));
      row.li.setAttribute('aria-level', '1');
      setBarWidth(row, rowBytes[i] ?? 0, widest);
      setBarAlpha(row, i, out);
    }

    // ← asked to land on the row it came out of, and only now do the rows for
    // that page exist to be found.
    if (pendingReveal >= 0) {
      for (let i = 0; i < out; i += 1) {
        if (rowCell[i] === pendingReveal) {
          keyFocus = i;
          break;
        }
      }
      pendingReveal = -1;
    }
  }

  /**
   * One row, from the cell it stands for.
   *
   * ⚠️ IT TOOK NINE SCALARS UNTIL RULING 30, AND THE JUSTIFICATION FOR THAT WAS
   * A FOSSIL. The list was flat "so the real rows and the two synthesised ones
   * can share one writer without a per-row adapter object" — but the synthesised
   * ones stopped coming through here when `writeHiddenRow` and `writeOverflow`
   * took their own writers, so every call already carried a real cell. Threading
   * `kindClass` and `kindShare` in as a tenth and eleventh string-and-number
   * beside `name`, `color` and `bytes` would have been five positional
   * same-typed arguments in a row, on the one path where a swap is invisible:
   * the panel would still paint, in the wrong colour, saying the wrong word.
   * The cell is a reference the caller already holds, so this allocates nothing.
   */
  function writeRow(
    index: number,
    cellIndex: number,
    cell: Cell,
    color: string,
    saysKind: boolean,
  ): void {
    const row = rows[index];
    if (row === undefined) return;

    const kind = cell.kind;
    const bytes = cell.sizeBytes;

    rowCell[index] = cellIndex;
    rowNode[index] = cell.nodeId;
    rowIsDir[index] = cell.isDir ? 1 : 0;

    // Of the header, which is this row's parent — ruling 9's percent-of-parent,
    // and the number the list is read in the context of. ⚠️ `rowBasis` RATHER
    // THAN `head.bytes`: the two differ only at an exploded root, and there the
    // rows are a share of the map. See `HeaderFacts.rowBasis`.
    const percent = percentOf(bytes, head.rowBasis);

    if (row.li.hidden) row.li.hidden = false;
    row.li.removeAttribute('aria-disabled');
    setBar(index, row, bytes, color);
    setText(row.name, cellName(cell));
    setText(row.size, formatBytes(bytes));

    // ⚠️ THREE KINDS, THREE COMPOSERS, AND THE THIRD IS THE ONE THAT MOVED. A
    // `hidden` cell reaches THIS writer whenever the engine emitted a tile for
    // the residual; the synthesised fallback below reaches `writeHiddenRow`.
    // Both say `spokenHidden`, because a row whose sentence depended on which of
    // two wire fields happened to be populated is precisely the failure
    // `fillRowsFromCells`'s own box exists to close.
    row.li.setAttribute(
      'aria-label',
      kind === 'smaller'
        ? spokenFold(cell.foldedCount, bytes, percent, head.rowOfName)
        : kind === 'hidden'
          ? spokenHidden(bytes, percent, head.rowOfName, deniedCount)
          : spokenRow(
              cellName(cell),
              // ⚠️ THE TYPE-WORD SLOT CARRIES THE CLASS AS WELL AS THE SHAPE,
              // AND THIS LINE IS THE WHOLE OF WHAT RULING 20's DELETION COST
              // AND GAVE BACK. The folder word is still said on exactly the
              // evidence the badge was shown on; the class word is said on
              // exactly the evidence `rowFill` paints from. See `rowTypeWord`.
              rowTypeWord(
                saysKind,
                cell.kindClass,
                cell.kindShare,
                badgeFolder(kind, hasChildren(cellIndex), null),
              ),
              bytes,
              percent,
              head.rowOfName,
            ),
    );

    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ NO `aria-expanded`, ON ANY ROW, AND ITS ABSENCE IS THE HONEST    │
    // │  ANSWER RATHER THAN AN OMISSION.                                    │
    // │                                                                     │
    // │  It used to be set to `"false"` on any row → could descend into, and │
    // │  it was NEVER SET TO `"true"` — because → does not expand a row, it  │
    // │  REPLACES the list with that row's children and promotes the row to  │
    // │  the heading. The row that was "collapsed" is not in the DOM         │
    // │  afterwards at all, so the state it advertised has no reachable      │
    // │  successor. A screen reader told "collapsed" offers the user a       │
    // │  gesture whose result is "the thing you were on is gone" — which is  │
    // │  drill-down wearing tree clothes.                                    │
    // │                                                                     │
    // │  So the structure is carried by the things that ARE true of what is  │
    // │  published: `aria-level`, `aria-posinset` and `aria-setsize` over a  │
    // │  flat list of one node's children, plus a heading that says which    │
    // │  node that is. Recorded in `docs/accessibility.md` under the tree.   │
    // └─────────────────────────────────────────────────────────────────────┘
  }

  /**
   * One row for a child the map never drew.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ ITS OWN WRITER RATHER THAN A FAKE `Cell` HANDED TO `writeRow`.     │
   * │  A cell carries geometry, a kind, a fold count and a parent index, and │
   * │  every one of those would have to be invented here — a `depth` this    │
   * │  row is not at, a `parentCell` pointing at a tile it is not inside.    │
   * │  `writeHiddenRow` and `writeOverflow` took their own writers for the   │
   * │  same reason, and `writeRow`'s own header records what happened the    │
   * │  last time one writer served two shapes.                              │
   * └───────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ `rowCell` STAYS `-1` AND `rowNode` DOES NOT, WHICH IS THE WHOLE OF WHAT
   * THIS ROW CAN AND CANNOT DO. The node id is real, so Return re-roots on it,
   * ⌫ stages it and Reveal finds it — every one of those is nodeId-addressed.
   * There is no cell, so → refuses it (`descend` reads `rowCell`), and so does
   * the chart highlight (`dispatchFocus`): the map is told about a row only
   * when the map drew it.
   *
   * ⚠️ AND THE FOLDER WORD COMES FROM `isDir` RATHER THAN FROM `badgeFolder`'s
   * two-evidence rule. That rule exists because the map's own answer — "it has
   * children drawn under it" — is false of every tile on the deepest drawn
   * level; here there is no drawing at all and the snapshot's flag bit is the
   * only evidence there is. It is also the BETTER evidence: `badgeFolder`
   * itself prefers `tree:details`' `isDirectory` whenever it has one.
   */
  function writeChildRow(index: number, child: ChildRow, color: string, saysKind: boolean): void {
    const row = rows[index];
    if (row === undefined) return;

    const bytes = child.sizeBytes;
    rowCell[index] = -1;
    rowNode[index] = child.nodeId;
    rowIsDir[index] = child.isDir ? 1 : 0;

    const percent = percentOf(bytes, head.rowBasis);
    if (row.li.hidden) row.li.hidden = false;
    row.li.removeAttribute('aria-disabled');
    setBar(index, row, bytes, color);
    setText(row.name, child.name);
    setText(row.size, formatBytes(bytes));
    row.li.setAttribute(
      'aria-label',
      spokenRow(
        child.name,
        rowTypeWord(saysKind, child.kindClass, child.kindShare, child.isDir),
        bytes,
        percent,
        head.rowOfName,
      ),
    );
  }

  /**
   * The hidden-space row, for the map that reported the bytes without a tile.
   *
   * ⚠️ IT WAS A GENERIC `writeSynthetic(index, label, …)` AND THE GENERALITY WAS
   * A FOSSIL. The fold stopped coming through it when `foldTitle` took over the
   * fold's name — a fixed pair of strings cannot say `1 smaller item` — leaving
   * one call site and one label. A `label` parameter beside a hardcoded
   * `spokenHidden` composition is a function that prints `free space` and says
   * `hidden space` the first time somebody reuses it, so the parameter goes.
   *
   * ⚠️ IT TOOK A `dot` FLAG UNTIL RULING 20 AND TAKES NONE NOW. The argument it
   * carried is recorded at `speaksKind`: this row's colour IS a data identity
   * rather than a ramp step, so a disc on it would have been informative in
   * either mode — and a dotted row in an otherwise dotless list indents one name
   * and leaves the rest flush, which is a ragged column bought to restate what
   * `hidden space` already says in words. The bar paints the same identity in
   * full width and carries no such cost.
   */
  function writeHiddenRow(index: number, bytes: number, color: string): void {
    const row = rows[index];
    if (row === undefined) return;
    rowCell[index] = -1;
    rowNode[index] = -1;
    rowIsDir[index] = 0;
    const percent = percentOf(bytes, head.rowBasis);
    if (row.li.hidden) row.li.hidden = false;
    row.li.removeAttribute('aria-disabled');
    setBar(index, row, bytes, color);
    setText(row.name, LABELS.hidden.text);
    setText(row.size, formatBytes(bytes));
    row.li.setAttribute('aria-label', spokenHidden(bytes, percent, head.rowOfName, deniedCount));
  }

  /** The row that admits the list was cut. Focusable, so a keyboard user meets it; disabled, so → and Return do nothing. */
  function writeOverflow(index: number, dropped: number): void {
    const row = rows[index];
    if (row === undefined) return;
    rowCell[index] = -1;
    rowNode[index] = -1;
    rowIsDir[index] = 0;
    if (row.li.hidden) row.li.hidden = false;
    row.li.setAttribute('aria-disabled', 'true');
    // ⚠️ NO BAR ON THIS ROW, IN EITHER MODE. It stands for a set of things
    // rather than for one measurable thing, and a wash proportional to nothing
    // would be the one quantity in this rail that is not a quantity. The dot
    // was the same refusal one element over, and it has gone with the element
    // (ruling 20); nothing replaced it here, because this row has no class and
    // no shape to say either.
    setBar(index, row, 0, 'transparent');
    setText(row.name, `${dropped} more, not shown`);
    setText(row.size, '');
    row.li.setAttribute('aria-label', `${spokenCount(dropped)} not shown`);
  }

  /**
   * The proportional wash behind one row's text — its COLOUR here, its width in
   * `setBarWidth` once the list is finished.
   *
   * ⚠️ WRITTEN ONLY WHEN IT CHANGED, ON `views/dom.ts`'S `setText` ARGUMENT.
   * This is an inline-style assignment that invalidates style, and the rail is
   * repainted every time the pointer crosses a tile boundary; reading an inline
   * style back is cheap and does not flush layout, while writing one that did not
   * change is the allocation-shaped cost P0.5's flat-heap criterion is about.
   *
   * ⚠️ THE BYTES ARE RECORDED RATHER THAN SPENT, AND THAT SPLIT IS THE WHOLE
   * MECHANISM. The width is a share of the WIDEST ROW ON SCREEN, which no writer
   * running inside the fill loop can know — the same shape as `setBarAlpha`, and
   * for the same reason. Writing a width here and correcting it in the post-pass
   * would be two style invalidations per row per mouse-move, on the one path this
   * file is built around not having any.
   */
  function setBar(index: number, row: Row, bytes: number, color: string): void {
    rowBytes[index] = bytes;
    if (row.bar.style.background !== color) row.bar.style.background = color;
  }

  /**
   * How wide one row's bar is, as a share of the WIDEST row in the list.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THE DENOMINATOR IS NOT `head.rowBasis`, AND THE TWO ARE DELIBERATELY │
   * │  DIFFERENT QUANTITIES ON THE SAME ROW.                                    │
   * │                                                                          │
   * │  The row's STAT — `41% of Library` — is a share of the PARENT, and it must │
   * │  stay one: it is ruling 9's percent-of-parent, the number the list is read │
   * │  in the context of, and it conserves (`rowBasis`, `listBasisLine`). The    │
   * │  BAR is not that claim. It is the one thing a column of figures cannot do, │
   * │  which is let an eye rank the children at a glance — and a bar scaled to   │
   * │  the parent cannot, because a folder whose largest child is 4% of it draws │
   * │  twenty bars that are all a hairline and all the same hairline.            │
   * │                                                                          │
   * │  Scaled to the widest row, the top bar is always full and every other row  │
   * │  is read against it, which is what a reader actually compares. NOTHING IS  │
   * │  CLAIMED BY THE WIDTH — the bar is `aria-hidden` decoration (see the box   │
   * │  at the top of this file) and the row prints its own bytes and its own     │
   * │  share beside it, so the two facts that must be exact still are.           │
   * │                                                                          │
   * │  ⚠️ AND `barWidth` IS UNCHANGED. It caps at 100 and guards a zero          │
   * │  denominator, which is what makes an all-zero list draw no bars rather     │
   * │  than dividing by nothing.                                                │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ AND THE WIDTH IS ASSIGNED, NEVER TRANSITIONED. See the mount.
   */
  function setBarWidth(row: Row, bytes: number, widest: number): void {
    const width = `${barWidth(bytes, widest)}%`;
    if (row.bar.style.width !== width) row.bar.style.width = width;
  }

  /**
   * One row's place on the strength ramp, written as the stylesheet's own token.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ IT SETS `--tm-bar-alpha` ON THE ELEMENT RATHER THAN SETTING            │
   * │  `opacity`, AND THAT IS WHAT KEEPS THE DECISION IN THE STYLESHEET.        │
   * │                                                                          │
   * │  `.inspector__bar` declares `opacity: var(--tm-bar-alpha)`. An inline      │
   * │  `opacity` here would be a SECOND statement of how the strength is        │
   * │  applied, sitting on top of that rule and winning silently the day        │
   * │  somebody changes the mechanism — `background-color` with the alpha baked │
   * │  in, say. Overriding the token instead leaves one declaration, one        │
   * │  property, and one place to look.                                        │
   * │                                                                          │
   * │  It also makes the root token exactly what its comment says it is: the    │
   * │  FIRST row's strength. A rail that never ran this function still draws    │
   * │  every bar at 0.22, which is what it drew before the ramp existed.        │
   * │                                                                          │
   * │  ⚠️ AND IT IS REMOVED RATHER THAN SKIPPED WHEN THERE IS NO RAMP TO WRITE. │
   * │  The pool rows outlive every map; leaving a stale inline value behind     │
   * │  would ramp one map's list against a stylesheet that no longer declares   │
   * │  the second end.                                                         │
   * └───────────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ WRITTEN ONLY WHEN IT CHANGED, on `setBar`'s and `views/dom.ts`'s
   * argument: reading an inline style back is cheap and does not flush layout,
   * while writing one that did not change is a style invalidation on a path that
   * runs whenever the pointer crosses a tile boundary.
   */
  function setBarAlpha(row: Row, index: number, visible: number): void {
    const alpha = barAlpha(index, visible, barFirst, barLast);
    if (!Number.isFinite(alpha)) {
      if (row.bar.style.getPropertyValue('--tm-bar-alpha') !== '') {
        row.bar.style.removeProperty('--tm-bar-alpha');
      }
      return;
    }
    const text = String(alpha);
    if (row.bar.style.getPropertyValue('--tm-bar-alpha') !== text) {
      row.bar.style.setProperty('--tm-bar-alpha', text);
    }
  }

  // ⚠️ `setDot` STOOD HERE AND IS DELETED WITH THE ELEMENT (ruling 20). What it
  // did is worth one sentence, because the reasoning transfers: it hid the disc
  // rather than painting it `transparent`, since `.inspector__dot` was
  // `flex: 0 0 auto` at `--tm-dot` with the row's `gap` after it — so an
  // invisible disc still held a column open and indented every name in the rail
  // behind nothing. `[hidden]` is `display: none !important` (base.css), which
  // takes the box out of the flex line. THE SAME TRAP IS ONE ELEMENT OVER AND
  // STILL LIVE: `.inspector__bar` is absolutely positioned at `--z-behind`, so
  // it takes no flex slot and a zero-width bar costs no indent — which is why
  // `writeOverflow` may leave it `transparent` and why this rule never applied
  // to it.

  // --- Structure ------------------------------------------------------------

  /**
   * Work out the shape of this map, once.
   *
   * ⚠️ THE ROOT'S PLACE IN `cells` IS DETECTED RATHER THAN ASSUMED. See
   * `rootCellOf`: the layout promises the root at index 0, the whole index
   * space depends on it, and a panel that took it on faith would describe
   * whatever happened to sit there — which is not a failure that announces
   * itself.
   */
  function recomputeStructure(state: Readonly<AppState>): void {
    // A new map can mean a new palette — a theme change lands with one — and
    // these are the only caches with a longer life than a paint. The two bar
    // alphas join them for the same reason and on the same schedule: they are
    // stylesheet reads, and `getComputedStyle` on the per-frame path is the one
    // thing this panel cannot afford (see `deps.readToken`).
    branchColors.length = 0;
    kindColors.clear();
    barFirst = alphaToken(readToken('--tm-bar-alpha'));
    barLast = alphaToken(readToken('--tm-bar-alpha-min'));

    const treemap = state.treemap;
    if (treemap === null) {
      rootCell = 0;
      hasKids = new Uint8Array(0);
      return;
    }

    const cells = treemap.cells;
    rootCell = rootCellOf(cells);

    // One pass per map — see `childFlags` for what counts as a child and why.
    // This drives BEHAVIOUR only: it is what stops → from emptying the panel on
    // a leaf, and it is deliberately not published as `aria-expanded` (see
    // `writeRow`).
    hasKids = childFlags(cells);
  }

  function hasChildren(cellIndex: number): boolean {
    return cellIndex >= 0 && cellIndex < hasKids.length && hasKids[cellIndex] === 1;
  }

  // --- Keyboard -------------------------------------------------------------

  function handleKey(event: KeyboardEvent): boolean {
    const state = currentState;
    if (state === null) return false;

    // ⚠️ ALL THREE MODAL FLAGS ARE ASKED FOR, AND AN ABSENT PREDICATE IS
    // `false`. `docs/accessibility.md` fixes Escape's order as menu, sheet,
    // settings, preview, up, picker — and until this call site filled the first
    // three in, the map resolved Escape to "go up a level" while a modal was
    // open. `lib/keymap.ts` declares them optional precisely so that a caller
    // which has not been updated resolves as it always did, which is what makes
    // this a safe addition rather than a coordinated one.
    const context: KeyContext = {
      screen: state.screen,
      menuOpen: deps.extras?.isMenuOpen?.() ?? false,
      sheetOpen: deps.extras?.isSheetOpen?.() ?? false,
      settingsOpen: deps.extras?.isSettingsOpen?.() ?? false,
      previewOpen: deps.extras?.isPreviewOpen?.() ?? false,
      // "Up a level" means the chart's centre has an ancestor to move to, which
      // is exactly what a second crumb is.
      atRoot: state.crumbs.length <= 1,
    };
    const action = mapKey(event, context);
    if (action === null) return false;

    switch (action) {
      case 'focus-prev':
        moveFocus(-1);
        return true;
      case 'focus-next':
        moveFocus(1);
        return true;
      case 'descend':
        descend();
        return true;
      case 'ascend':
        ascend(state);
        return true;
      case 'reroot':
        reroot(keyFocus);
        return true;
      case 'preview': {
        const node = rowNode[keyFocus] ?? -1;
        if (node >= 0) deps.extras?.preview?.(node, rowName(keyFocus));
        return true;
      }
      // ⚠️ THE FIRST THREE LINKS OF THE ORDERED ESCAPE, DISPATCHED RATHER THAN
      // FALLING THROUGH TO `default`. Before this they reached the `default:
      // return false` below, which meant `preventDefault` was never called and
      // the tree's handler answered "not ours" for a key the map had just
      // resolved. The surfaces swallow their own Escape first in practice, so
      // this is the second line of the same defence — and it is the line that
      // works when focus is in the tree rather than in the modal.
      case 'close-menu':
        deps.extras?.closeMenu?.();
        return true;
      case 'close-sheet':
        deps.extras?.closeSheet?.();
        return true;
      case 'close-settings':
        deps.extras?.closeSettings?.();
        return true;
      case 'close-preview':
        deps.extras?.closePreview?.();
        return true;
      case 'context-menu': {
        // The menu opens against the focused ROW, not the pointer. A row with no
        // element is a cursor with nowhere to be, so there is nothing to open.
        const row = rows[keyFocus];
        if (row === undefined || row.li.hidden) return true;
        deps.extras?.openContextMenu?.(rowNode[keyFocus] ?? -1, row.li);
        return true;
      }
      // Escape's "up a level" and ⌘↑ are the same move by two routes, and
      // `docs/accessibility.md` describes them as the same thing.
      case 'up':
      case 'enclosing-folder':
        toEnclosingFolder(state);
        return true;
      case 'to-picker':
        deps.actions.toPicker();
        return true;
      case 'history-back':
        deps.extras?.back?.();
        return true;
      case 'history-forward':
        deps.extras?.forward?.();
        return true;
      case 'collect': {
        const node = rowNode[keyFocus] ?? -1;
        // ⚠️ NOTHING SYNTHETIC IS EVER STAGED. A fold's `nodeId` is `-1` on the
        // wire precisely so this cannot address the parent directory by
        // accident — `shared/ipc.ts` spells out what that would cost.
        if (node >= 0) deps.actions.collect([node]);
        return true;
      }
      case 'rescan':
        deps.actions.rescan();
        return true;
      case 'scan-folder':
        deps.actions.chooseFolder();
        return true;
      case 'settings':
        deps.extras?.settings?.();
        return true;
      default:
        return false;
    }
  }

  function moveFocus(delta: number): void {
    if (visibleRows === 0) return;
    keySubject = currentSubject();
    const next = keyFocus + delta;
    // Clamped rather than wrapped: a tree does not wrap, and a cursor that
    // jumped from the last row to the first reads as a lost cursor.
    keyFocus = next < 0 ? 0 : next >= visibleRows ? visibleRows - 1 : next;
    dispatchFocus(keyFocus);
    dirty = true;
  }

  /**
   * → : the focused row becomes the header.
   *
   * ⚠️ NOT A RE-ROOT, AND THE DIFFERENCE IS WHY THERE ARE TWO KEYS. The chart
   * does not move, nothing animates, and no history entry is made — the panel
   * simply lists one level deeper. `docs/tasks.md` P1.3 asks that a VoiceOver
   * user navigate the hierarchy "without touching the chart", and a re-root per
   * arrow press would animate a zoom on every keystroke.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ IT REFUSES A SYNTHETIC ROW — HIDDEN SPACE AND THE FOLD — AND THAT  │
   * │  IS A DECISION, RE-ARGUED WHEN THE HIDDEN ROW GAINED ITS CAUSE.        │
   * │                                                                       │
   * │  Admitting one as a terminal subject would paint a header over         │
   * │  `visibleRows === 0`, and `paint` publishes `aria-activedescendant`    │
   * │  only while there is a row to name — so a screen-reader user pressing  │
   * │  → would land in a tree that HAS focus, has no rows, and announces     │
   * │  nothing at all. That is this panel's own `aria-expanded` ruling one   │
   * │  gesture along: never offer a move whose result is "the thing you were │
   * │  on is gone".                                                          │
   * │                                                                       │
   * │  It could not be done evenly in any case. The engine's hidden tile     │
   * │  arrives through `writeRow` carrying a real cell index; the            │
   * │  synthesised fallback carries `rowCell: -1` and has no cell to become  │
   * │  a subject at all — so → would work or not work on the same visible    │
   * │  row depending on which of two wire fields was populated.              │
   * │                                                                       │
   * │  ⚠️ AND NOTHING IS LOST, WHICH IS WHAT MAKES THIS A REFUSAL RATHER     │
   * │  THAN A GAP. The cursor still lands ON the row: a synthetic row is an  │
   * │  ordinary member of the pool `moveFocus` walks, so hidden space is     │
   * │  keyboard-reachable and always was. Since `spokenHidden` the row also  │
   * │  carries every fact a header for it would — the name, the cause, the   │
   * │  size and the share of the volume. What the header adds is the         │
   * │  `unreadable` badge, whose word is inside the cause clause, and a path │
   * │  line that is blank for a `-1` because `detailsAreFor` refuses one.    │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  function descend(): void {
    const cellIndex = rowCell[keyFocus] ?? -1;
    if (cellIndex < 0 || !hasChildren(cellIndex)) return;
    keySubject = cellIndex;
    keyFocus = 0;
    dirty = true;
  }

  /** ← : the header's parent becomes the header, with the old header selected. */
  function ascend(state: Readonly<AppState>): void {
    const subject = currentSubject();
    if (subject === rootCell) return;
    const parent = parentOf(state, subject);
    if (parent === null) return;
    keySubject = parent;
    keyFocus = 0;
    // Land on the row just stepped out of rather than at the top: the cursor
    // belongs where the user's attention already is.
    pendingReveal = subject;
    dirty = true;
  }

  /** One step out. `null` when there is nowhere to go. */
  function parentOf(state: Readonly<AppState>, cellIndex: number): number | null {
    const cell = state.treemap?.cells[cellIndex];
    return cell === undefined ? null : cell.parentCell;
  }

  /**
   * Return, and a double click. ⚠️ ONE FUNCTION FOR BOTH VERBS, WHICH IS WHY THE
   * FILE REFUSAL LIVES HERE rather than at either listener — a guard written at
   * the keydown would leave the double click as the second door into the empty
   * map, and it is the door a mouse user finds first.
   */
  function reroot(index: number): void {
    const node = rowRerootTarget(rowNode[index] ?? -1, rowIsDir[index] === 1);
    if (node < 0) return;
    deps.actions.reroot(node);
  }

  function toEnclosingFolder(state: Readonly<AppState>): void {
    // The crumb before the last one IS the enclosing folder; the last is where
    // the chart is centred now.
    const parent = state.crumbs[state.crumbs.length - 2];
    if (parent !== undefined) deps.actions.reroot(parent.nodeId);
  }

  /**
   * Tell the chart where the keyboard cursor is — or that it is nowhere it can
   * show.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ ONE RULE, TWO CASES: THE MAP IS TOLD ABOUT A ROW ONLY WHEN THE MAP │
   * │  DREW IT.                                                             │
   * │                                                                       │
   * │  ① A SYNTHETIC ROW — a fold, hidden space — has no node, and handing   │
   * │  the chart its PARENT's id would light the whole parent tile while the │
   * │  cursor sits on the fold inside it.                                    │
   * │                                                                       │
   * │  ② A CHILD THE MAP NEVER DREW has a perfectly real node id and no tile │
   * │  to light. Sending it looks harmless — the chart's `nodeId → cell`     │
   * │  index has no entry, so nothing highlights — and it is not: the        │
   * │  chart highlights `hoverId ?? focusId` (`store.ts`), so a `focusId`    │
   * │  left naming an undrawn node LIGHTS UP the moment any later relayout   │
   * │  happens to draw it. A stale cursor becoming visible on a resize is    │
   * │  exactly the kind of thing that ships and confuses somebody for a      │
   * │  phase, and it would have been a SILENT no-op the day it was written.  │
   * │                                                                       │
   * │  Nothing is lost either way: the row keeps `inspector__row--focused`   │
   * │  and the tree keeps `aria-activedescendant`, which are the two         │
   * │  surfaces that can honestly say where the cursor is.                   │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  function dispatchFocus(index: number): void {
    const node = rowNode[index] ?? -1;
    const cell = rowCell[index] ?? -1;
    deps.actions.focus(node >= 0 && cell >= 0 ? node : null);
  }

  function currentSubject(): number {
    return keySubject ?? (painted === NOTHING_PAINTED ? rootCell : painted);
  }

  /**
   * What a row is called, for a surface that needs the name before it has the
   * details — the preview panel, which must be named from the moment it opens.
   */
  function rowName(index: number): string {
    return rows[index]?.name.textContent ?? '';
  }

  function rowIndexOf(target: EventTarget | null): number {
    if (!(target instanceof Element)) return -1;
    const li = target.closest('li');
    if (li === null) return -1;
    for (let i = 0; i < visibleRows; i += 1) {
      if (rows[i]?.li === li) return i;
    }
    return -1;
  }

  function summaryRow(label: string): { row: HTMLLIElement; value: HTMLElement } {
    const row = document.createElement('li');
    row.className = 'inspector__row';
    const key = document.createElement('span');
    key.className = 'inspector__key section-label';
    key.textContent = label;
    const value = document.createElement('span');
    value.className = 'inspector__value num';
    row.append(key, value);
    return { row, value };
  }

  /**
   * What a tile is called.
   *
   * ⚠️ SWITCH ON `kind` BEFORE TRUSTING `name`. A synthetic tile's name is
   * whatever the serializer chose to put there; these rows are ours, they are
   * the same words the rest of the product uses, and `lib/` holds the spellings
   * so the spoken one can differ from the printed one.
   *
   * ┌─────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE FOLD IS NAMED BY THE COMPOSER AND NOT BY `cell.name`, AND THE     │
   * │  ZERO CASE IS WHY IT HAS TO BE.                                          │
   * │                                                                         │
   * │  Main writes `smaller items` into `name` for every fold. A fold with     │
   * │  `foldedCount: 0` is not a fold of nothing, though — it is a DIFFERENT   │
   * │  TILE: pure residual, bytes a parent's children do not account for, from │
   * │  a denied subtree or hardlink dedup. `foldTitle` answers `unattributed   │
   * │  remainder` for it, which is what the CLI's dump has always called it,   │
   * │  and the wire's `name` cannot: one field cannot carry a word that        │
   * │  depends on another. The composer is the one that is right about that    │
   * │  tile, so the composer is what the rail renders.                        │
   * └─────────────────────────────────────────────────────────────────────────┘
   */
  function cellName(cell: Cell | undefined): string {
    if (cell === undefined) return '';
    if (cell.kind === 'smaller') return foldTitle(cell.foldedCount);
    if (cell.kind === 'hidden') return LABELS.hidden.text;
    return cell.name;
  }

  /**
   * A row's fill, under the treemap.
   *
   * ⚠️ IT MUST BE THE TILE'S OWN COLOUR, WHICH IS THIS COLOUR'S ENTIRE JOB —
   * "how you jump your eye between list and map" (the teardown research).
   * So it resolves the same `--tm-*` tokens the map paints from and applies the
   * same two rules: Size mode takes the branch's container or leaf fill, Kind
   * mode takes the dominant class at its byte share.
   *
   * ⚠️ IT WAS `cellDot` AND ONE ELEMENT HAS GONE FROM UNDER IT (ruling 20), NOT
   * TWO. The disc and the bar always resolved one token between them; the bar
   * is the whole of the key now, and it is the half that also carries a length.
   *
   * `isLeaf` is "the map drew nothing inside this cell" — `childFlags`'s answer,
   * inverted — which is exactly the distinction `tokens.css` draws between
   * `--tm-branch-<b>` and `--tm-branch-<b>-leaf`. See `branchToken`.
   */
  function rowFill(cell: Cell, mode: string, isLeaf: boolean): string {
    if (cell.kind === 'smaller') return SMALLER_FILL;
    if (cell.kind === 'hidden') return HIDDEN_FILL;
    return fillFor(cell.kindClass, cell.kindShare, cell.branch, isLeaf, mode);
  }

  /**
   * The same two rules, over the four facts they actually need.
   *
   * ⚠️ SPLIT OUT OF `rowFill` SO A WIRE ROW CANNOT GET A THIRD RULE. A child the
   * map never drew has a class, a share and its parent's branch, and no cell —
   * so it cannot go through the function above, and the alternative to this one
   * is a second copy of the `>= 1` refusal, the `kindAlpha` remap and the
   * container-versus-leaf choice, drifting apart the first time either is tuned.
   * `rowFill` keeps the two SYNTHETIC answers, which are the only part of it a
   * wire row can never need.
   */
  function fillFor(
    kindClass: string,
    kindShare: number,
    branch: number,
    isLeaf: boolean,
    mode: string,
  ): string {
    if (mode === 'kind') {
      const token = kindToken(kindClass);
      // ⚠️ A SHARE UNDER ONE PERCENT FALLS BACK TO THE BRANCH COLOUR RATHER
      // THAN PAINTING A CLASS NOBODY COULD CLAIM. `kindShare` is rounded DOWN by
      // the engine and is `0` on anything it could not classify; a fill drawn in
      // "media" at 0.4% is both invisible and a claim about a tile that is mostly
      // something else. ⚠️ THE SPOKEN CLASS WORD IS HELD TO THIS SAME GATE
      // (`rowTypeWord`), so the colour and the sentence cannot disagree.
      if (token !== '' && kindShare >= 1) {
        const base = kindColor(token);
        if (base !== '') {
          // ⚠️ AND THE ALPHA IS THE TILE'S OWN RULE, IMPORTED RATHER THAN
          // RESTATED — `docs/tasks.md` item 11 closed by deletion of the copy.
          // Since the 2026-08-18 ruling `kindAlpha` is TWO STATES rather than a
          // remap: 1.00 at share >= 50, `KIND_ALPHA_PARTIAL` below it. Its box
          // in `views/treemap.ts` carries the argument, what is deliberately
          // NOT shared (this ground, and the `>= 1` refusal above), and the cost.
          return withAlpha(base, kindAlpha(kindShare));
        }
      }
    }

    return branchColor(branch, isLeaf);
  }

  /** The Size-mode colour for a branch, read once per token per map. Ten tokens, not twenty. */
  function branchColor(branch: number, isLeaf: boolean): string {
    const token = branchToken(branch, isLeaf);
    // The root cell and the synthetics have no branch; nothing should ask, and
    // an answer that is not a colour would leave the row's bar unpainted.
    if (token === '') return SMALLER_FILL;

    const key = branch * 2 + (isLeaf ? 1 : 0);
    const cached = branchColors[key];
    if (cached !== undefined) return cached;

    // ⚠️ THE FALLBACK IS THE TOKEN ITSELF, NOT A COPY OF ITS VALUE. Twenty hex
    // literals in this file would be a second palette to keep in step with
    // `styles/`, and the one thing worse than an unpainted bar is a bar that is
    // confidently the wrong colour. `var()` lets CSS answer if it can.
    const value = readToken(token);
    const resolved = value === '' ? `var(${token}, ${SMALLER_FILL})` : value;
    branchColors[key] = resolved;
    return resolved;
  }

  /** The Kind-mode colour for a class. Empty when the stylesheet does not declare it. */
  function kindColor(token: string): string {
    const cached = kindColors.get(token);
    if (cached !== undefined) return cached;
    const value = readToken(token);
    kindColors.set(token, value);
    return value;
  }
}
