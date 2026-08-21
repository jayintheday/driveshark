/**
 * views/collector.ts — the bin in the status bar, and the only road to a
 * deletion.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT IS NOT AN 88px STRIP ANY MORE. IT IS THREE CHIPS IN A 40px BAR.    │
 * │                                                                          │
 * │  `<footer id="collector-tray">` used to be a band across the foot of the │
 * │  window with its own grid area; the treemap markup moved it INTO the     │
 * │  status bar's `.status-bar__bin` slot, beside the trail and the           │
 * │  reconciliation line (`styles/components.css` §8). The id did not move,  │
 * │  which is why `el()` still finds it and why the drag, focus and outcome  │
 * │  machinery below is untouched — what changed is how much room a row has. │
 * │                                                                          │
 * │  ⚠️ SO THE ROWS BECAME CHIPS, AND THE PATH WENT WITH THEM TO THE SHEET.  │
 * │  A row here used to print the display path, on `shared/ipc.ts`'s rule    │
 * │  that "you may not ask somebody to confirm a deletion while hiding what  │
 * │  is about to be deleted". That rule is satisfied where the ASKING now    │
 * │  happens: `views/confirm.ts` lists every staged item with its path, its  │
 * │  size and its refusal. A path clipped to forty pixels of a status bar    │
 * │  would have been the appearance of that promise rather than the promise. │
 * │                                                                          │
 * │  ⚠️ AND BEYOND THREE, THE BIN COUNTS RATHER THAN DRAWS. `trayOverflow`   │
 * │  says how many are not shown; the sheet is the surface that enumerates   │
 * │  them. A bin that silently drew the first three of nine would understate │
 * │  what its own Review button is about to open.                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT IS A NAMED PLACE NOW, AND THAT IS DESIGN-REVIEW FINDING 11.        │
 * │                                                                          │
 * │  The review's sharpest finding was that "Add to bin" was the loudest      │
 * │  thing on screen while the bin itself was invisible — so the product's    │
 * │  primary loop had somewhere to START and nowhere to BE. Three changes,    │
 * │  none of them new state:                                                  │
 * │                                                                          │
 * │  · a teal dot, in the same selection colour a picked tile is outlined     │
 * │    in, so the two ends of the gesture are visibly the same gesture;       │
 * │  · the word `Bin`, printed and spoken, so the region names itself         │
 * │    (`TRAY_TITLE`) instead of being identified by a count;                 │
 * │  · `Delete…` becomes `Review`, which is what the control has always       │
 * │    actually done — see the box at the button, and `lib/collector-copy.ts` │
 * │    for the retired argument.                                              │
 * │                                                                          │
 * │  ⚠️ NOTHING BELOW THIS LINE CHANGED. The confirm path, its guard, the     │
 * │  drag counter, the focus move after a deletion and the row pool are what  │
 * │  they were: this was a copy and identity defect, and treating it as a     │
 * │  behavioural one is how a re-front becomes a regression.                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ AND THE PLACE IS PERMANENT, WHICH IS THE HALF OF FINDING 11 THE     │
 * │  FIRST PASS LEFT ON THE TABLE.                                            │
 * │                                                                          │
 * │  The three changes above named the bin — but the strip still hid itself   │
 * │  whenever it was empty, so the named place existed only for somebody who  │
 * │  had already staged something. THE USER THE FINDING WAS WRITTEN ABOUT     │
 * │  NEVER SAW ANY OF IT. They saw `Add to bin` as the loudest control in the │
 * │  window and the region it points at missing from the bar: the void,       │
 * │  exactly as filed, now with a teal dot waiting behind it.                 │
 * │                                                                          │
 * │  So `shouldShowStrip` is one condition (the result screen) and the count  │
 * │  slot says `empty` where it would say `3 items`. Three consequences worth │
 * │  knowing:                                                                 │
 * │                                                                          │
 * │  · the strip has no arrival, so it must never be animated into one;       │
 * │  · the count slot no longer always holds a figure, so `.num` follows the  │
 * │    content instead of being set at mount;                                 │
 * │  · the summary's accessible name could no longer be an ANNOUNCEMENT at    │
 * │    zero — `0 items staged, 0 bytes to free.` was tolerable as the name of │
 * │    something usually hidden and is not as the name of something always    │
 * │    there. See the render.                                                 │
 * │                                                                          │
 * │  ⚠️⚠️ WHAT DID NOT SURVIVE IS THE DIMMED PAIR, AND THE RETIRED ARGUMENT    │
 * │  IS KEPT VERBATIM BECAUSE IT IS RIGHT ABOUT ITS OWN QUESTION AND WRONG    │
 * │  ABOUT THE ONE PIN 21 ASKS:                                              │
 * │                                                                          │
 * │    *"THE TAB STOP COUNT IS UNCHANGED, AND THAT IS WHY `disabled` RATHER   │
 * │    THAN `aria-disabled`. A disabled `<button>` is out of the tab order,   │
 * │    so a keyboard user tabbing across a fresh result screen meets exactly  │
 * │    what they met before; both controls stay reachable by a screen reader  │
 * │    and by Voice Control, announced as dimmed, which is the honest state."*│
 * │                                                                          │
 * │  `Visual target.dc.html` pin 21 — "disabled controls are never shown as   │
 * │  placeholders" — and at zero that reachability is the cost rather than    │
 * │  the benefit: a Voice Control user who says "Review" gets nothing, and a  │
 * │  screen-reader user is read two controls that cannot act. The row, the    │
 * │  name and the key are what finding 11 asked for and they are untouched;   │
 * │  the buttons are `hidden` at zero and whole the moment anything is        │
 * │  staged. See the render. A live `Review` over an empty bin would still    │
 * │  open a confirmation for a deletion of nothing — the guard at the button  │
 * │  is unchanged, because a hidden control is not an unguarded one.          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE BIN IS HIDDEN WITH THE `hidden` PROPERTY, NEVER WITH A CLASS.    │
 * │                                                                          │
 * │  `styles/components.css`'s header makes this a house rule with a reason:  │
 * │  "Views hide things by setting the `hidden` property, which also takes    │
 * │  them out of the accessibility tree; the `[hidden]` rule near the top of  │
 * │  base.css is what makes that beat the `display` values set here."         │
 * │  `renderer-styles.test.ts` fails any `.class { display: none }` added to  │
 * │  the sheets. A region that is merely painted-over is a landmark a         │
 * │  screen-reader user still lands in, describing files that are not there.  │
 * │                                                                          │
 * │  ⚠️ AND THE SLOT IS A WRAPPER AROUND THE TRAY RATHER THAN THE TRAY, which │
 * │  is R2's doing and is what makes hiding safe: a bar region that           │
 * │  collapsed with its contents would shift the other two every time         │
 * │  something was staged.                                                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * STYLING NOTE, and it is a request rather than a decision: `components.css` §8
 * styles the tray, the count and the total by id and knows nothing about a chip.
 * The elements therefore lean on classes that DO exist where one fits (`.btn`,
 * `.btn--quiet`, `.icon-btn`, `.chip`, `.num`, `.section-label`) and carry a
 * second, new class as the hook the styles owner will write against. The full
 * list — now including `.collector__dot` (a `--tm-select-edge` square on the
 * band's own marker geometry), `.collector__title` and `.collector__review` —
 * is in this agent's report; `styles/` is not this agent's tree to edit.
 *
 * ⚠️ `.section-label` HAS LEFT THAT LIST TOO, AND IT IS THE CAPS. It still fits
 * three of the elements here (a chip's outcome word, and the ones the picker and
 * the rail share); it stopped fitting the bin's NAME, because that class states
 * `text-transform: uppercase` and pin 21 draws the word as `Bin`. See the title.
 *
 * ⚠️ `.btn--destructive` HAS LEFT THAT LIST, AND IT IS NOT AN OVERSIGHT. See
 * the box at the Review button: the rose is a label colour reserved for the
 * most consequential control, and that control is the confirm sheet's accept
 * button rather than the one that opens it.
 */

import type { AppState } from '../store.js';
import { IDS } from '../element-ids.js';
import { el, setClass, setText } from './dom.js';
import type { AppActions, View } from './contracts.js';
import {
  TRAY_EMPTY,
  TRAY_EMPTY_SPOKEN,
  TRAY_LABELS,
  TRAY_TITLE,
  removeButtonName,
  rowRefusal,
  stateLabel,
  trayCount,
  trayOverflow,
  trayRefused,
  type RowRefusal,
  type RowState,
} from '../lib/collector-copy.js';
import { ANNOUNCE } from '../lib/scan-copy.js';
import { speakBytes } from '../lib/speech.js';

/** One staged row, in the shape the store hands it over. */
type Item = AppState['collector']['items'][number];

/** The engine's `formatBytes`, wired in by main. See `lib/scan-copy.ts`. */
export type BytesFormatter = (bytes: number) => string;

/**
 * The drag payload an in-app drag carries.
 *
 * ⚠️ A NODE ID, NEVER A PATH, AND THE DRAG IS NOT AN EXCEPTION TO THE PATHS
 * RULE. A drag from the chart or the inspector is an in-app gesture between two
 * views that both already address nodes by id; putting a path on the
 * `DataTransfer` would create a third place a location crosses, in the one
 * object the page can read freely. Finder drops are the documented exception and
 * they arrive through the preload instead — see `onDropFiles`.
 */
export const DRAG_NODE_TYPE = 'application/x-driveshark-node';

export interface CollectorDeps {
  actions: AppActions;
  formatBytes: BytesFormatter;
  /** Open the two-stage confirmation. `views/confirm.ts` provides it. */
  openConfirm: (items: readonly Item[], totalBytes: number) => void;
  /**
   * Stage files dropped from Finder.
   *
   * ⚠️ OPTIONAL, AND IT TAKES `File` OBJECTS RATHER THAN STRINGS. The
   * translation to a path happens in the PRELOAD via `webUtils.getPathForFile`,
   * so a filesystem path never exists in the page's world at all
   * (`shared/ipc.ts`'s allowlisted exception). `AppActions` has no method for
   * this yet because `views/contracts.ts` is orchestrator-owned; the addition
   * is proposed in this agent's report, and until it lands a Finder drop is
   * declined rather than silently swallowed.
   */
  onDropFiles?: (files: readonly File[]) => void;
}

/**
 * Should the strip be on screen?
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ ONE CONDITION NOW, AND THE TWO THAT WENT ARE THE REST OF FINDING 11.│
 * │                                                                          │
 * │  The rule read: the RESULT screen is up AND (it holds something OR a drag │
 * │  is in progress). The middle clause is the one the design review was      │
 * │  actually about. Finding 11 said "the bin itself is invisible — no count, │
 * │  no total, no way to see what is staged. The primary loop of the product  │
 * │  has no persistent home, so the button is an action into a void", and the │
 * │  fix made the bin a NAMED PLACE — which it then became only after the     │
 * │  first thing had been staged. **A place that appears once you have        │
 * │  already used it is not a place**; it is the void, with a delay. The user │
 * │  the finding is about — the one who has never staged anything and is      │
 * │  reading `Add to bin` for the first time — saw precisely what it          │
 * │  complained of, and every screenshot in the review was taken in that      │
 * │  state.                                                                   │
 * │                                                                          │
 * │  · RESULT SCREEN — SURVIVES, unchanged. The picker has no nodes to stage  │
 * │    and no chart to drag from, so a staging tray there is chrome about an  │
 * │    action that cannot be taken; and the window is fitted to the picker's  │
 * │    height, so a band arriving under a volume list moves the list out from │
 * │    under the pointer.                                                     │
 * │                                                                          │
 * │  · HAS ITEMS — GONE. The clause quoted §7 back at itself: "an 88px band   │
 * │    of chrome that is permanently empty ... reads as a rendering failure   │
 * │    rather than as a feature waiting". That was TRUE OF AN 88px BAND WITH  │
 * │    NOTHING WRITTEN IN IT, and both halves of it stopped being true. The   │
 * │    band is a 40px bar's third region, and it is not empty: it says `Bin · │
 * │    empty` with the selection dot in front of it. The argument was about a │
 * │    blank rectangle, not about a permanent one.                            │
 * │                                                                          │
 * │  · OR A DRAG IS IN PROGRESS — INERT, AND KEPT. The rule it encoded is     │
 * │    still real and is now satisfied by geometry instead of by a flag: a    │
 * │    drop target that only appears once it has something in it can never    │
 * │    receive the FIRST drop, and this one is always there to receive it.    │
 * │    `dragging` is therefore a parameter that can no longer change the      │
 * │    answer. It stays for the same reason `minTilePx` stays inert in the    │
 * │    engine — the day somebody re-hides the empty bin, the first-drop rule  │
 * │    has to come back with it, and a deleted parameter is a rule nobody     │
 * │    knows was ever taken. The test pins BOTH values to the same answer, so │
 * │    the inertness is asserted rather than assumed.                         │
 * │                                                                          │
 * │  ⚠️ NOTHING FADES IN. The strip is not animated on arrival and must not   │
 * │  become so: an element that is always present has no arrival, and a       │
 * │  transition on one is a frame of motion standing for an event that did    │
 * │  not happen. `components.css` §8 declares no transition on `.collector`   │
 * │  and this is the reason it must stay that way.                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function shouldShowStrip(state: Readonly<AppState>, dragging: boolean): boolean {
  // Inert since the bin became permanent; see the fourth bullet above for why
  // the parameter is kept rather than dropped.
  void dragging;
  return state.screen === 'result';
}

/** The rows a deletion would actually act on. Refused rows are not among them. */
export function deletableItems(items: readonly Item[]): Item[] {
  return items.filter((item) => item.refusal === null);
}

/**
 * How many chips the bin draws before it starts counting instead.
 *
 * Three, and it is a room measurement rather than a taste one: the bin shares a
 * 40px row with the trail and the reconciliation line, and the trail is the
 * region that gives way (`.status-bar__crumbs` is the only one that truncates).
 * A fourth chip buys one more name at the cost of where the user is.
 */
export const MAX_CHIPS = 3;

/**
 * What the bin shows, and what it has to say it is not showing.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE FIRST N IN STORE ORDER, NOT THE LARGEST N.                        │
 * │                                                                          │
 * │  Sorting here would be this view inventing a ranking — and a bin whose    │
 * │  chips reordered themselves as things were staged is one the user has to  │
 * │  re-read every time they add to it. Main's order is the order the user    │
 * │  put them in, which is the only order they can predict.                   │
 * │                                                                          │
 * │  ⚠️ AND `hidden` IS A COUNT THAT IS NEVER ZERO-AND-DRAWN. `trayOverflow`  │
 * │  composes `+2 more`; a `+0 more` chip would be a control-shaped object    │
 * │  standing for nothing.                                                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function chipSplit(items: readonly Item[]): { shown: readonly Item[]; hidden: number } {
  if (items.length <= MAX_CHIPS) return { shown: items, hidden: 0 };
  return { shown: items.slice(0, MAX_CHIPS), hidden: items.length - MAX_CHIPS };
}

export function createCollectorView(deps: CollectorDeps): View {
  const tray = el(IDS.collectorTray);
  const countEl = el(IDS.collectorCount);
  const totalEl = el(IDS.collectorTotal);

  tray.classList.add('collector');
  // The strip is a region rather than a bare footer so a screen-reader user can
  // jump to it. Named, because "footer" alone says nothing about what is in it.
  //
  // ⚠️ THE NAME IS NOW THE VISIBLE ONE, AND IT USED TO BE A LITERAL IN THIS
  // FILE. It read `'Staged for removal'` — a sentence composed in a view, which
  // `lib/collector-copy.ts`'s header calls the bug rather than the sweep's blind
  // spot, and which no longer matched anything on screen once the strip started
  // printing a word of its own. One string, printed and spoken, is also what
  // makes the region a Voice Control target somebody can say out loud.
  tray.setAttribute('role', 'region');
  tray.setAttribute('aria-label', TRAY_TITLE);

  const list = document.createElement('ul');
  list.className = 'collector__list';
  // A plain list, not a tree: these rows have no hierarchy and nothing to
  // descend into. The inspector is the tree; this is a basket.
  list.setAttribute('role', 'list');

  /**
   * `+2 more`.
   *
   * ⚠️ ONE ELEMENT, KEPT AND TOGGLED, rather than created and destroyed with
   * the overflow. It is appended last on every sync — `append` on an element
   * already in the list MOVES it — so it cannot drift into the middle of the
   * chips as they are added and removed.
   */
  const overflow = document.createElement('li');
  overflow.className = 'collector__overflow num';
  overflow.setAttribute('role', 'listitem');
  overflow.hidden = true;

  const summary = document.createElement('div');
  summary.className = 'collector__summary';
  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ THE OUTCOME'S FOCUS TARGET, AND `tabindex="-1"` IS THE WHOLE POINT OF │
  // │  THE NUMBER.                                                             │
  // │                                                                          │
  // │  `-1` means "focusable by script, NOT a tab stop". The strip already has │
  // │  two real controls; adding a third stop for a line of text would make    │
  // │  every keyboard user pay for something only the post-deletion move needs.│
  // │                                                                          │
  // │  Why it needs one at all: the confirm sheet closes BEFORE the deletion    │
  // │  starts (deliberately — a modal left up over a running job looks like a  │
  // │  sheet that has stopped responding), so focus is restored to the Delete  │
  // │  button. That button is then DISABLED the moment the collector empties,  │
  // │  and focus on a disabled control falls to `document.body`. A screen      │
  // │  reader user who has just deleted something is dropped at the top of the │
  // │  document with no idea what happened — and `docs/accessibility.md`       │
  // │  records that the assertive announcement, the one thing that would have  │
  // │  told them, is the LEAST dependable part of the whole surface because it │
  // │  is a politeness flip on a shared region. This is the answer that does   │
  // │  not depend on it.                                                       │
  // └───────────────────────────────────────────────────────────────────────────┘
  summary.tabIndex = -1;
  // ⚠️ THE COUNT TAKES THE NUMERIC FACE TOO, AND IT DID NOT BEFORE. The treemap
  // era's type rule (docs/briefs/treemap-context.md) puts "every size, count,
  // path, %, timestamp" in the monospace face, and `3 items staged · 18.4 GB`
  // is one line with two figures in it. Half of it in the UI face and half in
  // the numeric one is the sort of difference nobody can name and everybody can
  // see — `views/status-bar.ts` made the same call for the line beside this one.
  //
  // ⚠️ BUT `.num` IS TOGGLED ON THE COUNT RATHER THAN SET AT MOUNT, BECAUSE THE
  // SLOT NO LONGER ALWAYS HOLDS A FIGURE. The bin is permanent now, so the count
  // spends most of its life saying `empty` — and the rule above is about
  // FIGURES. A word in the numeric face, sitting immediately beside `Bin`, which
  // `.collector__title` keeps OUT of that face on exactly this argument, would
  // be the one line in the product where the two rules disagree with each other
  // about the same character. The face follows the content; see the render.
  countEl.classList.add('collector__count');
  totalEl.classList.add('collector__total', 'num');

  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ THE TEAL DOT, AND IT IS DECORATION WITH A JOB.                        │
  // │                                                                          │
  // │  Selection teal (`--tm-select-edge`) is the colour a selected tile is     │
  // │  outlined in, so the mark in front of the bin is the same colour as the   │
  // │  thing the user just picked. That is the whole of what it says: these     │
  // │  belong to each other. It carries no state and no count.                  │
  // │                                                                          │
  // │  ⚠️ SO IT IS `aria-hidden`. A dot that means "the same colour as over     │
  // │  there" cannot be said, and a screen reader announcing an unlabelled      │
  // │  image before the bin's own name is noise in front of the answer.         │
  // │                                                                          │
  // │  ⚠️ AND IT IS AN EMPTY BOX RATHER THAN A GLYPH, on `.inspector__dot`'s    │
  // │  precedent: the size and the shape are `styles/`'s, the way that rule     │
  // │  states them (`--tm-dot`, `--radius-pill`). No inline style here — the    │
  // │  inspector sets a background inline because its colour is DATA (the       │
  // │  branch a row belongs to); this one is a constant, and a constant colour  │
  // │  set from a view is a second place the palette is decided. Until the      │
  // │  rule exists the dot is invisible rather than wrong, and the ask is in    │
  // │  this agent's report with the rest of the §8 list.                        │
  // └───────────────────────────────────────────────────────────────────────────┘
  const dot = document.createElement('span');
  dot.className = 'collector__dot';
  dot.setAttribute('aria-hidden', 'true');

  // ⚠️ THE BIN SAYS WHAT IT IS BEFORE IT SAYS HOW MUCH IS IN IT, which is
  // design-review finding 11 in one element. The strip was a count and a total
  // with no noun, so the loudest control in the window ("Add to bin") pointed
  // at something that never named itself. `.collector__title` is the hook.
  //
  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ IT STOPPED WEARING `.section-label`, AND THE CLASS WAS THE CAPS.      │
  // │                                                                          │
  // │  `Visual target.dc.html` pin 21 draws this word as `Bin`; the build       │
  // │  printed `BIN`, and nothing in this file asked for that — `.section-label`│
  // │  states `text-transform: uppercase` (base.css) along with the 11px caps    │
  // │  step and the tracking. So the shouting was inherited from a class picked  │
  // │  for "a small word that labels a group", and the fix is to stop being one: │
  // │  the bin is not a section heading inside the status bar, it is one of the  │
  // │  bar's three regions and it says its own name in the bar's own voice.      │
  // │                                                                          │
  // │  ⚠️ NOTHING IS RESTATED IN ITS PLACE. Dropping the class drops the size    │
  // │  too, and `.collector` already sets `--fs-sm` on the whole region — which  │
  // │  is the 12px the bar's other two regions print at and the size the mock    │
  // │  draws this line at. A `font-size` here would be a second opinion about a  │
  // │  step the container has already taken.                                    │
  // └───────────────────────────────────────────────────────────────────────────┘
  //
  // ⚠️ IT IS NOT IN THE NUMERIC FACE, UNLIKE ITS TWO NEIGHBOURS. The treemap
  // era's type rule puts "every size, count, path, %, timestamp" in mono, and
  // this is a WORD — the one thing on this line that is not a figure.
  const title = document.createElement('span');
  title.className = 'collector__title';
  title.textContent = TRAY_TITLE;

  // The middle dot the whole product separates clauses with, restated rather
  // than imported for the reason `views/status-bar.ts` gives: the character is
  // the contract. `aria-hidden` because the summary's accessible name is written
  // whole below — a screen reader reading "middle dot" between two figures is
  // punctuation being announced as content.
  //
  // ⚠️ TWO OF THEM NOW, BECAUSE THE LINE HAS THREE CLAUSES: `Bin · 3 items ·
  // 18.4 GB`. The second one is HIDDEN with the total when the bin is empty —
  // see the render — because `Bin · Nothing is staged for removal yet. · 0 B`
  // ends a sentence and then keeps talking.
  const separator = separatorEl();
  const separator2 = separatorEl();

  summary.append(dot, title, separator, countEl, separator2, totalEl);

  const refusedEl = document.createElement('span');
  refusedEl.className = 'collector__refused';
  summary.append(refusedEl);

  const actionsEl = document.createElement('div');
  actionsEl.className = 'collector__actions';

  const clearButton = document.createElement('button');
  clearButton.type = 'button';
  clearButton.className = 'btn btn--quiet collector__clear';
  clearButton.textContent = TRAY_LABELS.clear;
  clearButton.addEventListener('click', () => deps.actions.clearCollector());

  const reviewButton = document.createElement('button');
  reviewButton.type = 'button';
  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ IT LOST `btn--destructive`, AND THE RULE THAT PUT IT THERE IS WHY.    │
  // │                                                                          │
  // │  THE RETIRED COMMENT, VERBATIM: "`--destructive` IS LABEL COLOUR ONLY,    │
  // │  NEVER A FILL. `docs/design.md`: 'A red block is the most                 │
  // │  attention-getting object on screen, and the most consequential control   │
  // │  in the app must not also be the one the eye lands on first.'"            │
  // │                                                                          │
  // │  That rule is about the CONSEQUENTIAL control, and this one stopped       │
  // │  being it when it stopped being called `Delete…`. `Review` opens a sheet; │
  // │  the consequential control is the sheet's own `Move 3 items to the        │
  // │  Trash`, which is where the rose stays and where `renderer-styles.test.ts`│
  // │  already pins it. A rose `Review` would be the app warning somebody about │
  // │  a dialog — and it would spend the one destructive colour twice, so the   │
  // │  second use says less than the first.                                     │
  // │                                                                          │
  // │  ⚠️ `.collector__delete` IS KEPT ALONGSIDE THE NEW HOOK ON PURPOSE. That  │
  // │  class is what gives the control its compact height in a 40px bar         │
  // │  (`components.css` §8 pairs it with `.collector__clear`), and dropping it │
  // │  for a hook nothing is written against yet would leave the button at the  │
  // │  page tier inside a strip that has no room for it. The styles owner is    │
  // │  asked in the report to rename the pair; until then, both.                │
  // └───────────────────────────────────────────────────────────────────────────┘
  reviewButton.className = 'btn collector__delete collector__review';
  reviewButton.textContent = TRAY_LABELS.review;
  reviewButton.addEventListener('click', () => {
    // ⚠️ THIS BUTTON DOES NOT DELETE, AND NOW ITS NAME SAYS SO. It opens the
    // confirmation, which is the second stage `docs/tasks.md` P1.2 requires:
    // "deletion is impossible without an explicit second confirmation step".
    // The path below is untouched by the rename — same guard, same sheet, same
    // arguments — which is the point: this was a copy defect, not a behaviour
    // one.
    //
    // ⚠️ EVERY STAGED ITEM CROSSES, NOT ONLY THE DELETABLE ONES, AND THE GUARD
    // IS STILL ON THE DELETABLE COUNT. The sheet is now the only surface that
    // enumerates the bin — three chips do not — so a refused row dropped here
    // would be one the user never sees a reason for. `views/confirm.ts` counts
    // `moving` for its headline, its button and its volume list, so nothing
    // downstream mistakes a refused row for one that is about to go.
    const items = current?.collector.items ?? [];
    if (deletableItems(items).length === 0) return;
    deps.openConfirm(items, current?.collector.totalBytes ?? 0);
  });

  actionsEl.append(clearButton, reviewButton);
  list.append(overflow);
  tray.append(list, summary, actionsEl);

  // --- Dragging -------------------------------------------------------------

  /**
   * How many dragenter events are outstanding.
   *
   * ⚠️ A COUNTER RATHER THAN A BOOLEAN, AND THE REASON IS A REAL DOM BEHAVIOUR
   * RATHER THAN CAUTION. `dragenter` and `dragleave` fire for every DESCENDANT
   * the pointer crosses, so dragging over a row inside the strip fires
   * `dragleave` on the strip itself — and a boolean flipped by that would make
   * the strip vanish the moment the user aimed at it. Counting enters against
   * leaves is the standard fix and it is the one that survives nested rows.
   */
  let dragDepth = 0;
  let current: Readonly<AppState> | null = null;

  const setDragging = (on: boolean): void => {
    // `data-drag` rather than a class, matching `.volume-row[data-state]` — one
    // attribute driving the whole treatment, which is the idiom the picker
    // already established.
    if (on) tray.setAttribute('data-drag', 'over');
    else tray.removeAttribute('data-drag');
    if (current !== null) tray.hidden = !shouldShowStrip(current, dragDepth > 0);
  };

  tray.addEventListener('dragenter', (event: DragEvent) => {
    event.preventDefault();
    dragDepth += 1;
    setDragging(true);
  });

  tray.addEventListener('dragover', (event: DragEvent) => {
    // ⚠️ `preventDefault` IS WHAT MAKES A DROP POSSIBLE AT ALL. Without it the
    // browser's default handling refuses the drop and the `drop` event never
    // fires — the single most common reason a drop target silently does
    // nothing.
    event.preventDefault();
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'copy';
  });

  tray.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setDragging(false);
  });

  tray.addEventListener('drop', (event: DragEvent) => {
    event.preventDefault();
    dragDepth = 0;
    setDragging(false);

    const transfer = event.dataTransfer;
    if (transfer === null) return;

    // An in-app drag first: it addresses a node by id, which is the ordinary
    // route and the one that needs no exception to the paths rule.
    const nodeId = readDraggedNode(transfer.getData(DRAG_NODE_TYPE));
    if (nodeId !== null) {
      deps.actions.collect([nodeId]);
      return;
    }

    // A Finder drop. `File` objects only — the preload turns them into paths,
    // and the page never holds one.
    const files = transfer.files;
    if (files !== undefined && files.length > 0 && deps.onDropFiles !== undefined) {
      deps.onDropFiles(Array.from(files));
    }
  });

  // --- Rows -----------------------------------------------------------------

  /** itemId → the row element, so a render updates in place rather than rebuilding. */
  const rows = new Map<string, RowParts>();

  /** Delete jobs whose ending has already moved focus. One move per job. */
  const landedDeleteJobs = new Set<string>();

  /** Is the user reading the strip right now? */
  function holdsFocus(): boolean {
    const active = document.activeElement;
    return active instanceof Node && tray.contains(active);
  }

  /**
   * Has a deletion just finished, for the first time?
   *
   * Cheap enough for the render path — it is a scan of a handful of jobs — and
   * one-shot per job, so the strip is not held open forever by an outcome that
   * was dealt with several minutes ago.
   */
  function deletionJustLanded(state: Readonly<AppState>): boolean {
    let landed = false;
    for (const job of state.jobs) {
      if (job.kind !== 'delete') continue;
      if (job.state === 'running') continue;
      if (landedDeleteJobs.has(job.jobId)) continue;
      landedDeleteJobs.add(job.jobId);
      landed = true;
    }
    return landed;
  }

  /**
   * ⚠️ FOCUS IS TAKEN ONLY FROM NOWHERE, OR FROM INSIDE THE STRIP. A deletion
   * takes a few moments, and in that time the user may have moved to the tree
   * and started reading. Pulling them back would be the same rudeness the
   * assertive announcement is rationed for — and worse, because it moves them
   * rather than merely interrupting.
   */
  function focusOutcome(): void {
    const active = document.activeElement;
    const abandoned = active === null || active === document.body || tray.contains(active);
    if (!abandoned) return;
    summary.focus();
  }

  // The strip stays on screen for exactly as long as somebody is reading the
  // outcome in it, and goes when they leave. `render` cannot do this on its own
  // because a blur produces no store notification.
  tray.addEventListener('focusout', (event: FocusEvent) => {
    const next = event.relatedTarget;
    if (next instanceof Node && tray.contains(next)) return;
    if (current !== null && !shouldShowStrip(current, dragDepth > 0)) tray.hidden = true;
  });

  return {
    render(state: Readonly<AppState>): void {
      current = state;
      const collector = state.collector;

      // ⚠️ THREE REASONS TO BE ON SCREEN, NOT ONE. `shouldShowStrip` answers the
      // steady-state question; the other two are about the moment a deletion
      // ends. A deletion that empties the tray would otherwise take the strip
      // away in the same frame it produced its result, leaving the outcome with
      // nowhere to be read and focus with nowhere to land.
      const landed = deletionJustLanded(state);
      if (!shouldShowStrip(state, dragDepth > 0) && !landed && !holdsFocus()) {
        tray.hidden = true;
        // Nothing below this point is worth doing for a strip nobody can see,
        // and `render` runs on every store notification — ten times a second
        // while a scan walks.
        return;
      }
      tray.hidden = false;

      syncRows(collector.items);

      // ⚠️ AN EMPTY BIN SAYS WHAT IT IS AND STOPS, RATHER THAN PRINTING A
      // FIGURE FOR NOTHING — and this is the RESTING state of the result screen
      // now rather than a moment between two others. It used to be reachable
      // only mid-drag and just after a deletion; the strip is permanent, so
      // `Bin · empty` is what most users see for most of a session. The total
      // and the separator before it still go together, because
      // `.collector__summary` puts a gap around every child and a blank one
      // leaves the gap behind — `Bin · empty` is the whole line, with no
      // trailing gap where a byte figure would have been.
      //
      // ⚠️ AND `0 B` STAYS UNPRINTED FOR THE REASON IT ALWAYS WAS: it is a
      // number about no files. `lib/collector-copy.ts` makes the same argument
      // about `0 items` at greater length, which is why the word is `empty`.
      const empty = collector.items.length === 0;
      setText(countEl, empty ? TRAY_EMPTY : trayCount(collector.items.length));
      // The face follows the content — see the mount. `empty` is a word and
      // takes the UI face; `3 items` is a figure and takes the numeric one.
      setClass(countEl, 'num', !empty);
      setText(totalEl, empty ? '' : deps.formatBytes(collector.totalBytes));
      if (separator2.hidden !== empty) separator2.hidden = empty;
      if (totalEl.hidden !== empty) totalEl.hidden = empty;
      setText(refusedEl, collector.refusedCount === 0 ? '' : trayRefused(collector.refusedCount));

      // ⚠️ THE SUMMARY'S NAME IS THE STRIP'S STATE, IN THE SPOKEN VOICE, AND IT
      // IS REWRITTEN BEFORE ANY FOCUS MOVE BELOW. It is the same sentence the
      // announcer uses for a collector change, which is deliberate: landing here
      // after a deletion should say what is staged NOW — "nothing", most of the
      // time — rather than replay an event. An accessible name that quoted the
      // outcome would go stale the moment anything else was staged.
      //
      // ┌─────────────────────────────────────────────────────────────────────┐
      // │  ⚠️⚠️ EXCEPT AT ZERO, AND THAT SPLIT ARRIVED WITH THE PERMANENT BIN. │
      // │                                                                    │
      // │  `ANNOUNCE.collectorChanged(0, 0, 0, speakBytes)` composes `0 items │
      // │  staged, 0 bytes to free.` — which was survivable as the name of a  │
      // │  region that was HIDDEN whenever it was true, and is not survivable │
      // │  as the permanent name of a permanent one. It says "staged", the    │
      // │  word `trayCount` deliberately dropped once `Bin` carried the       │
      // │  meaning; it quotes two figures about nothing, which is the         │
      // │  measurement claim the printed line four statements up refuses to   │
      // │  make; and it is an ANNOUNCEMENT — a register for a thing that just │
      // │  happened, which `views/feedback.ts` still wants and a resting      │
      // │  state does not. `TRAY_EMPTY_SPOKEN` says what the place is FOR,    │
      // │  which is what somebody who has never staged anything needs and is  │
      // │  the one thing the layout cannot tell them.                         │
      // │                                                                    │
      // │  ⚠️ THE REFUSED COUNT IS IN THE CONDITION, AND IT IS NOT DEAD.      │
      // │  `main/collector.ts` counts refusals OVER `items`, so zero items    │
      // │  means zero refusals and the second half can never fire today. It   │
      // │  is written anyway because the alternative is a spoken name that    │
      // │  silently drops `2 cannot be removed` while the strip beside it is  │
      // │  still printing it — a divergence that would depend on a main-side  │
      // │  invariant this file cannot see.                                    │
      // └─────────────────────────────────────────────────────────────────────┘
      summary.setAttribute(
        'aria-label',
        empty && collector.refusedCount === 0
          ? TRAY_EMPTY_SPOKEN
          : ANNOUNCE.collectorChanged(
              collector.items.length,
              collector.totalBytes,
              collector.refusedCount,
              speakBytes,
            ),
      );

      // ⚠️ DISABLED WHEN THERE IS NOTHING DELETABLE, WHICH IS NOT THE SAME AS
      // NOTHING STAGED. A tray holding five refused rows has items and nothing
      // to remove, and a live Delete button there would open a confirmation for
      // an empty deletion.
      const deletable = deletableItems(collector.items);
      reviewButton.disabled = deletable.length === 0;
      clearButton.disabled = collector.items.length === 0;

      // ┌───────────────────────────────────────────────────────────────────────┐
      // │  ⚠️⚠️ AND AT ZERO THE PAIR IS NOT DRAWN AT ALL. `Visual target.dc.html`│
      // │  pin 21: "disabled controls are never shown as placeholders".         │
      // │                                                                      │
      // │  ⚠️ THE ROW STAYS. This is NOT a partial reversal of design-review    │
      // │  finding 11 — the permanent bin is the whole reason a first-time user │
      // │  ever sees the place `Add to bin` points at, and `shouldShowStrip` is │
      // │  untouched. What goes is two dimmed rectangles that promise a route   │
      // │  nothing can take: `Review` over an empty bin is guarded to a no-op   │
      // │  at the button, and `Clear` has nothing to clear. `Bin · empty` and   │
      // │  its key are what the region is for, and they are still there.        │
      // │                                                                      │
      // │  ⚠️ `hidden` RATHER THAN `disabled`, AND IT COSTS THE AX TREE ON      │
      // │  PURPOSE. The retired argument was that `disabled` "keeps the tab     │
      // │  stop count identical … both controls stay reachable by a screen      │
      // │  reader and by Voice Control, announced as dimmed, which is the       │
      // │  honest state". True, and it is the wrong trade at zero: a Voice      │
      // │  Control user saying "Review" gets nothing, and a screen-reader user  │
      // │  is read two controls that cannot act. `hidden` takes them out of the │
      // │  tab order AND out of the tree, which is one state rather than two.   │
      // │  Both come back whole the moment anything is staged.                  │
      // │                                                                      │
      // │  ⚠️ BOTH, NOT JUST `Review`. Pin 21 asks for "a single Review button" │
      // │  and that half is REFUSED: `Clear` is the only way to unstage         │
      // │  everything without removing chips one at a time, and a bin you can   │
      // │  fill by dragging and empty only item by item is a one-way door.      │
      // │  The pin's complaint is about PLACEHOLDERS, and at zero there are     │
      // │  none left either way.                                                │
      // └───────────────────────────────────────────────────────────────────────┘
      //
      // ⚠️ READ BEFORE THE HIDE, BECAUSE THE HIDE IS WHAT MOVES IT. An element
      // that stops being rendered cannot hold focus, so `document.activeElement`
      // is `document.body` by the time the next statement returns — which is the
      // same mechanism `disabled` already had, and the reason `focusOutcome` is
      // last. Asking afterwards would always answer "not in the actions".
      const focusWasInActions =
        document.activeElement !== null && actionsEl.contains(document.activeElement);
      if (actionsEl.hidden !== empty) actionsEl.hidden = empty;

      // ⚠️ LAST, AFTER THE BUTTONS. Disabling — or now hiding — the control focus
      // is sitting on is exactly what drops focus to `document.body`, so the move
      // has to happen once the strip has finished changing under it rather than
      // before.
      //
      // ⚠️⚠️ AND THE SECOND CONDITION IS A BUG THIS PASS FOUND RATHER THAN ONE IT
      // MADE. `landed` alone covers a deletion; it does not cover the user
      // pressing `Clear`, which empties the bin from inside the strip. That
      // already dropped focus to `document.body` under `disabled` — disabling the
      // focused control blurs it — and the render simply did not look. Hiding the
      // pair makes the same loss structural (there is no dimmed button left to
      // return to), so the answer is to look: `focusOutcome` refuses to steal
      // focus from anywhere else, so this can only ever catch focus that this
      // render has just orphaned.
      if (landed || (empty && focusWasInActions)) focusOutcome();
    },
  };

  function syncRows(items: readonly Item[]): void {
    const seen = new Set<string>();
    const split = chipSplit(items);

    for (const item of split.shown) {
      seen.add(item.itemId);
      let row = rows.get(item.itemId);
      if (row === undefined) {
        row = createRow(item.itemId);
        rows.set(item.itemId, row);
      }
      // Appended in order every time: `append` on an element already in the
      // list MOVES it, so this reorders in place without rebuilding anything.
      list.append(row.li);
      writeRow(row, item);
    }

    for (const [itemId, row] of rows) {
      if (seen.has(itemId)) continue;
      row.li.remove();
      rows.delete(itemId);
    }

    // ⚠️ LAST, AND MOVED THERE ON EVERY SYNC. The chips above are re-appended in
    // order, which would otherwise leave the count sitting in front of a chip
    // that arrived after it.
    list.append(overflow);
    overflow.hidden = split.hidden === 0;
    if (split.hidden > 0) setText(overflow, trayOverflow(split.hidden));
  }

  function createRow(itemId: string): RowParts {
    const li = document.createElement('li');
    li.className = 'chip collector__chip';
    li.setAttribute('role', 'listitem');

    const name = document.createElement('span');
    name.className = 'collector__chip-name';

    const size = document.createElement('span');
    size.className = 'collector__chip-size num';

    const state = document.createElement('span');
    state.className = 'collector__chip-state section-label';

    // ⚠️ THE REFUSAL SENTENCE STAYS ON THE CHIP, AND IT IS THE ONE THING IN
    // THIS RE-FRONT THAT WAS NOT ALLOWED TO SHRINK INTO AN ICON.
    // `docs/tasks.md` P1.2 makes "refusals say why" an acceptance criterion,
    // and the bin is the only surface a user with nothing but refused items can
    // reach — the confirm sheet does not open when nothing can move. So the
    // sentence is drawn, and the styles owner is asked for a `max-width` and an
    // ellipsis rather than a deletion: a clipped "That is locked, so it…" still
    // starts the answer, and the whole sentence is in the accessible name below.
    const reason = document.createElement('span');
    reason.className = 'collector__chip-reason';

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-btn collector__chip-remove';
    remove.textContent = TRAY_LABELS.remove;
    remove.addEventListener('click', () => deps.actions.uncollect([itemId]));

    li.append(name, size, state, reason, remove);
    return { li, name, size, state, reason, remove };
  }

  function writeRow(row: RowParts, item: Item): void {
    setText(row.name, item.name);
    setText(row.size, deps.formatBytes(item.sizeBytes));

    // ⚠️ THE REFUSAL IS RENDERED AS TEXT ON THE ROW, NOT AS A GREYED-OUT ROW.
    // `docs/design.md`: "Refusals say why. A refusal the user can see beats one
    // that does nothing." A row that is merely dimmed tells somebody their file
    // will not be deleted and never tells them why.
    const refusal = item.refusal;
    setText(row.reason, refusal === null ? '' : rowRefusal(refusal as RowRefusal));
    setClass(row.li, 'collector__chip--refused', refusal !== null);

    // The outcome cell stays empty until a deletion has actually touched this
    // row. Printing "Staged" against every row before anything has happened is
    // a column of noise restating what the strip already means.
    const state = item.state as RowState;
    setText(row.state, state === 'pending' ? '' : stateLabel(state));
    row.li.setAttribute('data-state', state);

    row.remove.setAttribute('aria-label', removeButtonName(item.name));
    // ⚠️ THE ROW'S ACCESSIBLE NAME CARRIES SIZE AND REASON. A screen-reader user
    // moving through the list otherwise hears a column of file names with the
    // one fact that matters — that this one will not be removed — sitting in a
    // sibling element they have to go and find.
    //
    // ⚠️ AND THE SIZE IN IT IS THE SPOKEN ONE. `row.size` above prints `4.2 GB`
    // because the strip is one line high; this string is only ever heard, and
    // `deps.formatBytes` — which is what it used — makes that "4.2 gee bee".
    // Same number, two voices, and `lib/speech.ts` is where that rule lives.
    const said = speakBytes(item.sizeBytes);
    row.li.setAttribute(
      'aria-label',
      refusal === null
        ? `${item.name}, ${said}`
        : `${item.name}, ${said}. ${rowRefusal(refusal as RowRefusal)}`,
    );
  }
}

/**
 * One `·`.
 *
 * A factory rather than two hand-written blocks, because the line now has three
 * clauses and a fourth is one design review away — and the thing that must never
 * differ between them is the `aria-hidden`, which is what keeps a screen reader
 * from announcing punctuation as content.
 */
function separatorEl(): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'collector__sep';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = '·';
  return span;
}

interface RowParts {
  readonly li: HTMLLIElement;
  readonly name: HTMLSpanElement;
  readonly size: HTMLSpanElement;
  readonly state: HTMLSpanElement;
  readonly reason: HTMLSpanElement;
  readonly remove: HTMLButtonElement;
}

/**
 * Read a node id off a drag.
 *
 * ⚠️ REFUSES RATHER THAN COERCES, and the reason is the one `main/handlers.ts`
 * gives at length: node id 0 is the ROOT of the snapshot, so an empty or
 * malformed payload defaulting to 0 would stage THE ENTIRE VOLUME. A
 * `DataTransfer` is readable and writable by anything in the page, so what
 * comes out of it is re-checked exactly as an IPC payload would be.
 */
export function readDraggedNode(raw: string | undefined): number | null {
  if (typeof raw !== 'string') return null;
  // ┌─────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ DIGITS ONLY, CHECKED BEFORE ANY CONVERSION, AND THE TEST FOUND THIS  │
  // │  THE HARD WAY. The first version guarded with `Number()` plus           │
  // │  `Number.isInteger`, which looks airtight and is not: `Number(' ')` is   │
  // │  `0`, and `Number('')` is `0`, and `0` IS THE ROOT OF THE SNAPSHOT. A   │
  // │  whitespace payload on a drag would therefore have staged the entire    │
  // │  volume for deletion — the exact failure `main/handlers.ts` spends a    │
  // │  box warning about, arriving through the one channel that is not an IPC │
  // │  payload at all.                                                        │
  // │                                                                        │
  // │  `parseInt` is no better: `parseInt('3abc')` is 3, a different node     │
  // │  than the one that was dragged. So the STRING is validated first and    │
  // │  the conversion only happens once it cannot mean anything else.         │
  // └─────────────────────────────────────────────────────────────────────────┘
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) return null;
  return value;
}
