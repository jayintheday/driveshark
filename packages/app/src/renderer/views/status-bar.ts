/**
 * views/status-bar.ts — the 40px bar under the map, and the one line in it that
 * belongs to nobody else.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS VIEW OWNS ONE ELEMENT OUT OF THE THREE IN THE BAR.               │
 * │                                                                          │
 * │  The bar hosts the trail (`views/breadcrumb.ts`), a line (this file) and │
 * │  the bin (`views/collector.ts`). The other two moved INTO it in the      │
 * │  markup and kept their ids, so they render exactly as they did before    │
 * │  and this file does not know how a crumb or a staged row is drawn.       │
 * │                                                                          │
 * │  A status bar that re-rendered the trail would be a second opinion about │
 * │  the ancestor chain, and `views/breadcrumb.ts`'s header already argues   │
 * │  the general case: two places deciding what a thing is means two places  │
 * │  that can disagree, and the one that is wrong is always the one on       │
 * │  screen.                                                                 │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ ONE LINE, FOUR CANDIDATES, AND THEY ARE MUTUALLY EXCLUSIVE BY DESIGN.│
 * │                                                                          │
 * │  `element-ids.ts` states it for `statusBar` and the picker's             │
 * │  `pickerStatus` states it one screen along: two lines in one slot        │
 * │  compete for the same glance. So the candidates are RANKED rather than   │
 * │  stacked, and `statusLine` below is where the ranking is written down    │
 * │  instead of being spread across four `if`s in a render loop.             │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE ARITHMETIC IS EXPORTED AND PURE, for `renderer-chrome.test.ts` — the
 * `views/collector.ts` split. The selection total in particular is a number
 * about somebody's disk, which is the kind of claim this product is sold on.
 */

import type { AppState } from '../store.js';
import { IDS } from '../element-ids.js';
import { el, setText } from './dom.js';
import type { View } from './contracts.js';
import { volumeName } from './toolbar.js';
// ⚠️ `SEPARATOR` IS IMPORTED NOW AND WAS RESTATED HERE FOR A BRANCH. The old
// comment read: *restated rather than imported because `lib/scan-copy.ts` keeps
// its own copy private; the character is the contract.* It is exported, so the
// character is one value rather than four that agree — see the box at its
// declaration. `renderer-chrome.test.ts` still pins this bar's composed line
// against the sentences that module builds, which is the assertion that was
// always doing the work.
import {
  SEPARATOR,
  formatCount,
  scanMetaLine,
  type BytesFormatter,
  type ScanCounters,
} from '../lib/scan-copy.js';

/**
 * What the status bar needs from a treemap cell.
 *
 * ⚠️ A STRUCTURAL SUBSET, DECLARED HERE RATHER THAN IMPORTED FROM
 * `shared/ipc.ts` — the boundary rule in `views/contracts.ts`, which
 * `renderer-element-contract.test.ts` enforces by reading the imports of
 * `views/*`. A real `CellWire` satisfies it.
 */
export interface CellFacts {
  readonly nodeId: number;
  /** Index into the same array of the tile one level out; `-1` at the root. */
  readonly parentCell: number;
  readonly sizeBytes: number;
  readonly kind: 'node' | 'smaller' | 'hidden';
}

/** How much the current selection comes to, and how many things are in it. */
export interface SelectionTotal {
  /** Distinct nodes, which is what the user thinks they ticked. */
  readonly count: number;
  /**
   * The bytes, or `null` when they cannot be stated honestly.
   *
   * See `selectionTotal` — `null` is the `scanFraction` precedent, not a
   * failure code.
   */
  readonly bytes: number | null;
}

/**
 * Which of the four things the line is currently saying.
 *
 * A tagged union rather than a string, so the renderer cannot invent a fifth
 * state and the test can name each one.
 */
export type StatusLine =
  | { readonly kind: 'silent' }
  | { readonly kind: 'scanning'; readonly counters: ScanCounters }
  | { readonly kind: 'selection'; readonly count: number; readonly bytes: number | null }
  | { readonly kind: 'in-view'; readonly bytes: number };

const SILENT: StatusLine = { kind: 'silent' };

/**
 * Add up a selection.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A SELECTED CHILD INSIDE A SELECTED PARENT IS COUNTED ONCE, AND THIS  │
 * │  IS THE PRODUCT'S CENTRAL CLAIM ARRIVING IN A STATUS BAR.                │
 * │                                                                          │
 * │  A marquee across a nested map will happily catch a folder AND things    │
 * │  inside it. Summing the sizes of everything ticked then reports more     │
 * │  bytes than deleting all of it would free — the same over-count the      │
 * │  research measured in the incumbent's own rows, on the one line that is  │
 * │  telling somebody what they are about to remove. So a cell whose         │
 * │  ancestor is also selected contributes nothing: its bytes are already    │
 * │  inside the ancestor's.                                                  │
 * │                                                                          │
 * │  ⚠️ AND `bytes: null` WHEN ANY SELECTED NODE IS NOT IN THE CURRENT MAP.  │
 * │  The selection SURVIVES A RE-ROOT (ruling 3), so a user can tick three   │
 * │  things and zoom somewhere those tiles do not exist — and a sum over     │
 * │  "the ones we can still see" is a smaller number printed in the same     │
 * │  voice as a complete one. `lib/scan-copy.ts`'s `scanFraction` made this  │
 * │  call first: return `null` rather than a guess, and let the surface say  │
 * │  less. `docs/design.md`: "a bar at an invented percentage is the one     │
 * │  thing this product must never draw."                                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function selectionTotal(
  cells: readonly CellFacts[] | null,
  selectedIds: ReadonlyArray<number>,
): SelectionTotal {
  // Distinct, because the count is a statement about nodes rather than about
  // the length of an array a caller happened to hand over.
  const wanted = new Set<number>(selectedIds);
  if (wanted.size === 0) return { count: 0, bytes: 0 };
  if (cells === null) return { count: wanted.size, bytes: null };

  const priced = new Set<number>();
  let bytes = 0;

  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    if (cell === undefined) continue;
    // ⚠️ `node` ONLY. A fold and the hidden-space tile carry the PARENT's id in
    // the engine and `-1` on the wire, so counting them would either
    // double-count a parent or add bytes nobody selected.
    if (cell.kind !== 'node') continue;
    if (!wanted.has(cell.nodeId)) continue;
    priced.add(cell.nodeId);
    if (hasSelectedAncestor(cells, cell.parentCell, wanted)) continue;
    bytes += cell.sizeBytes;
  }

  if (priced.size !== wanted.size) return { count: wanted.size, bytes: null };
  return { count: wanted.size, bytes };
}

/**
 * Is any tile above this one also selected?
 *
 * The walk is `parentCell` hops, so it is bounded by the map's depth — six at
 * the very most (`main/prefs.ts`'s `DEPTH_MAX`). The hop budget is there anyway:
 * a cycle in a malformed `parentCell` chain would hang the renderer, and a
 * payload that reached here having passed main's validation is still a payload
 * this file did not build.
 */
function hasSelectedAncestor(
  cells: readonly CellFacts[],
  from: number,
  wanted: ReadonlySet<number>,
): boolean {
  let at = from;
  for (let hops = 0; hops < cells.length && at >= 0; hops += 1) {
    const parent = cells[at];
    if (parent === undefined) return false;
    if (parent.kind === 'node' && wanted.has(parent.nodeId)) return true;
    at = parent.parentCell;
  }
  return false;
}

/**
 * What the line should say, ranked.
 *
 * 1. **Nothing, off the result screen.** The picker has its own status line and
 *    two of them would speak over each other — `docs/accessibility.md` audits
 *    `#picker-status` as one of exactly two live regions for that reason.
 * 2. **A scan in progress.** On this screen that means a RESCAN (a first scan
 *    is watched from the picker), and later the provisional map — decision 5:
 *    "counters and progress in the status bar". A walk that is happening
 *    outranks a description of what the map already shows, because the map is
 *    about to be replaced.
 * 3. **A selection.** The user's own choice beats the app's summary of the
 *    view: they ticked things in order to find out what they came to.
 * 4. **What is in view.** The resting state.
 */
export function statusLine(state: Readonly<AppState>): StatusLine {
  if (state.screen !== 'result') return SILENT;

  const progress = state.progress;
  if (progress !== null) return { kind: 'scanning', counters: progress };

  if (state.selectedIds.length > 0) {
    const total = selectionTotal(state.treemap?.cells ?? null, state.selectedIds);
    return { kind: 'selection', count: total.count, bytes: total.bytes };
  }

  const treemap = state.treemap;
  if (treemap !== null) return { kind: 'in-view', bytes: treemap.rootSizeBytes };

  return SILENT;
}

/**
 * The line, in words.
 *
 * Sizes go through the injected formatter and nothing here divides anything —
 * `12.4 GB`, one decimal, a space before the unit, and exactly one voice for
 * numbers across the whole app.
 */
export function statusText(line: StatusLine, format: BytesFormatter): string {
  switch (line.kind) {
    case 'scanning':
      // The picker's own sentence, reused rather than re-written: one scan, one
      // description of it, wherever the user happens to be looking.
      return scanMetaLine(line.counters, format);
    case 'selection':
      return line.bytes === null
        ? `${formatCount(line.count)} selected`
        : `${formatCount(line.count)} selected ${SEPARATOR} ${format(line.bytes)}`;
    case 'in-view':
      return `${format(line.bytes)} in view`;
    default:
      return '';
  }
}

export interface StatusBarDeps {
  /** The engine's `formatBytes`, wired in by main. See `lib/scan-copy.ts`. */
  formatBytes: BytesFormatter;
}

export function createStatusBarView(deps: StatusBarDeps): View {
  const bar = el(IDS.statusBar);
  const line = el(IDS.scanSummary);

  // --- The volume, beside "All disks" ---------------------------------------

  // ┌─────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ A LABEL, NOT A SECOND BUTTON, AND `#back-to-picker` STAYS THE ONLY  │
  // │  CONTROL IN THIS SLOT.                                                  │
  // │                                                                        │
  // │  The design review's mock reads `All disks   Macintosh HD` at the left  │
  // │  end: the step you can go back to, and the place you are in. Only the   │
  // │  first is a destination. Drawing the second as a control would offer a  │
  // │  press whose only possible outcome is nothing happening — the exact     │
  // │  argument `views/breadcrumb.ts` makes for the CURRENT crumb being text  │
  // │  rather than a button, arriving one bar lower down.                     │
  // │                                                                        │
  // │  ⚠️ AND IT IS `volumeName`, IMPORTED, RATHER THAN A SECOND `crumbs[0]`. │
  // │  This is the third surface that answers "which disk is this" (the       │
  // │  toolbar names it, the trail's first crumb names it), and three         │
  // │  readings of one slot is three places that can disagree for a frame     │
  // │  after a scan lands. `views/breadcrumb.ts` already proposed sharing the │
  // │  accessor for exactly this reason; taking it is cheaper than a fourth   │
  // │  copy of `crumbs[0]?.name ?? ''`. It is a pure derivation with no DOM   │
  // │  and no state, which is what makes importing it across views free.      │
  // │                                                                        │
  // │  ⚠️ IT IS BUILT HERE RATHER THAN PLACED IN THE MARKUP, for the reason   │
  // │  `views/toolbar.ts` gives about its own copy: markup holding a volume   │
  // │  name is markup holding an EMPTY one at boot and a STALE one for the    │
  // │  whole of the first paint after every scan.                            │
  // │                                                                        │
  // │  ⚠️ NOT `aria-hidden`, EVEN THOUGH THE TRAIL SAYS THE SAME WORD. A      │
  // │  visible name hidden from the accessibility tree is the one failure     │
  // │  this product is built against; the duplication is a copy question for  │
  // │  the design owner, not a licence to make the screen and the speech      │
  // │  disagree. Recorded in the report.                                      │
  // └─────────────────────────────────────────────────────────────────────────┘
  const volume = document.createElement('span');
  volume.className = 'status-bar__volume';
  // After the button, because source order in this slot is reading order: the
  // way OUT comes before the place you are in, which is how a crumb trail is
  // read everywhere else in this app.
  el(IDS.backToPicker).after(volume);
  // ⚠️ `num` IS THE NUMERIC FACE, AND THE WHOLE LINE TAKES IT. Every state this
  // line has is a figure with a word or two around it, and the picker's foot
  // meta line — the same `scanMetaLine` — already carries the same class. Two
  // surfaces printing one sentence in two faces is the sort of difference
  // nobody can name and everybody can see.
  //
  // ┌─────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️⚠️ `status-bar__line` IS DELETED FROM THIS LINE (visual-target pin    │
  // │  21) AND IT WAS NEVER STYLED — no rule in components.css, base.css or    │
  // │  tokens.css ever matched it `[verified: source — one grep, two writers,  │
  // │  zero readers]`. A class nothing styles is a hook somebody will          │
  // │  eventually hang a second opinion on, which is Gotcha 12's shape.        │
  // │                                                                        │
  // │  ⚠️ IT IS DELETED RATHER THAN DRESSED, AND ITS SIBLING WAS DRESSED       │
  // │  RATHER THAN DELETED, WHICH IS NOT INCONSISTENT. `status-bar__volume`   │
  // │  is the only hook on a bare span that has no other rule anywhere, and   │
  // │  pin 21 asks that span for a colour it does not otherwise have. THIS    │
  // │  element is `#scan-summary`, which already carries an id rule stating   │
  // │  its size, leading and ink — so a class here could only ever be a       │
  // │  LOWER-SPECIFICITY second opinion about an element that already has     │
  // │  one, which is the failure the hook was going to cause rather than a    │
  // │  fix for it.                                                            │
  // │                                                                        │
  // │  ⚠️ `num` STAYS. It is a shared FACE class with a real rule behind it,  │
  // │  used by the picker's meta line for the same sentence — the opposite of │
  // │  a bespoke hook.                                                        │
  // └─────────────────────────────────────────────────────────────────────────┘
  line.classList.add('num');

  return {
    render(state: Readonly<AppState>): void {
      // The bar is result-screen furniture. `hidden` rather than a class, which
      // is the house rule (`styles/components.css`) and the reason it works:
      // hiding this way takes the bar out of the accessibility tree, so a
      // screen-reader user on the picker does not land in a strip describing a
      // scan that is not on screen.
      const onResult = state.screen === 'result';
      bar.hidden = !onResult;

      // ⚠️ WRITTEN BEFORE THE EARLY RETURN, WHICH IS `views/toolbar.ts`'s
      // REGRESSION READ THE OTHER WAY ROUND. Below the return, the name would
      // survive a trip back to the picker — so choosing a SECOND disk would
      // paint the FIRST one's name beside "All disks" for the frame between the
      // screen switching and the new trail landing. `volumeName([])` is `''`,
      // so putting the write here is what clears the slot on the way out.
      // `setText` is a no-op when nothing changed, so the cost on the picker is
      // one comparison per store notification.
      setText(volume, volumeName(state.crumbs));

      if (!onResult) return;

      // ⚠️ NOT THROTTLED, UNLIKE THE PICKER'S ROWS. `render` runs on every store
      // notification — ten times a second while a scan walks — and
      // `views/picker.ts` throttles its meta line to 250 ms because it composes
      // one PER VOLUME ROW. This is one line; `setText` is a no-op when the text
      // has not changed, and the composition above allocates a string rather
      // than a DOM node. Adding a clock here would buy nothing and would put a
      // second timing rule in the app.
      setText(line, statusText(statusLine(state), deps.formatBytes));
    },
  };
}
