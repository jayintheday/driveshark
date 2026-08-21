/**
 * views/toolbar.ts — the 46px bar over the map: how it is coloured, how deep it
 * goes, and what is being looked for.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EVERY CONTROL HERE IS A NATIVE ELEMENT, AND THAT IS THE WHOLE         │
 * │  ACCESSIBILITY DESIGN OF THIS BAR RATHER THAN A STYLE PREFERENCE.        │
 * │                                                                          │
 * │  A native <select> arrives with the pop-up behaviour, the type-ahead,    │
 * │  the arrow keys, the VoiceOver announcement and the Voice Control        │
 * │  matching already correct on macOS. The div-with-`role="listbox"`        │
 * │  version of the same control is roughly two hundred lines that has to    │
 * │  re-implement all five, and `docs/accessibility.md` records the standard │
 * │  this product is being held to: the incumbent's main window exposes      │
 * │  four accessibility elements in total, and "real accessibility" is one   │
 * │  of the two things DriveShark is FOR. Free and correct beats bespoke     │
 * │  and nearly right.                                                       │
 * │                                                                          │
 * │  The colour modes are the one pair that is NOT a native control, because │
 * │  there is no native two-state pair. They are two real <button>s with     │
 * │  `aria-pressed`, which is the shape a screen reader already knows.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE DERIVATIONS ARE EXPORTED AND PURE. Everything that decides what the
 * bar SAYS — which mode is active, which depths exist, what Escape in the
 * filter means — is a function above the factory, so `renderer-chrome.test.ts`
 * can exercise it in a Node process with no DOM. That is the same split
 * `views/collector.ts` uses for `shouldShowStrip`, and it is what keeps the
 * behaviour testable without a second rendering engine's opinion.
 */

import type { AppState } from '../store.js';
import { IDS } from '../element-ids.js';
import { el, setClass, setText } from './dom.js';
import type { AppActions, ColourMode, View } from './contracts.js';
// ⚠️ THIS FILE NO LONGER IMPORTS `lib/keymap.ts` AT ALL, AND THAT IS THE SHAPE
// OF THE GOTCHA 22 FIX. It used to, for an ELEMENT-level stand-down: the depth
// `<select>` asked the one key table what `1` and `2` meant so it could hand
// them back rather than letting Chromium's type-ahead eat them. The control is
// two `<button>`s now, which have no type-ahead and are not form fields, so the
// digits reach `main.ts`'s document handler by the ordinary route and there is
// nothing for a view to hand back. `modeForKeyAction` went with it — it existed
// only to turn that handler's `KeyAction` into a mode, and a helper kept alive
// by its own tests is the dead code a Phase-4 audit already caught once here.

/**
 * The modes that exist, in the order they are shown.
 *
 * ⚠️ `'age'` IS ABSENT FROM THE UI BECAUSE IT IS ABSENT FROM THE FORMAT, and
 * this is the surface where somebody would otherwise add it back. The frozen
 * `.dsks` record carries no mtime, so an Age mode cannot be computed at all —
 * `docs/briefs/treemap-context.md` decision 2 defers it, and `views/contracts.ts`
 * and `main/prefs.ts` both spell out the same absence. A third button here would
 * be a control that could only ever colour the map wrong.
 */
export const COLOUR_MODES: readonly ColourMode[] = ['size', 'kind'];

/**
 * What each mode is called.
 *
 * Sentence case — one word, so it is also Title Case, but the rule is the
 * suite's and it is why "Size" is not "SIZE". `docs/design.md`: Title Case reads
 * as a marketing surface, and this is a utility somebody opened because their
 * disk is full.
 */
export const MODE_LABELS: Readonly<Record<ColourMode, string>> = {
  size: 'Size',
  kind: 'Kind',
};

/**
 * The depth control's bounds.
 *
 * ⚠️ RESTATED HERE RATHER THAN IMPORTED, AND `renderer-chrome.test.ts` READS
 * `main/prefs.ts` AS TEXT TO PIN THEM TOGETHER. The numbers live in
 * `main/prefs.ts`'s `DEPTH_MIN`/`DEPTH_MAX`, which is a MAIN-PROCESS module: a
 * renderer view that imported it would drag the prefs loader — and `node:fs`
 * behind it — into the browser bundle, which is exactly the failure Gotcha 7
 * records killing the whole renderer at boot. So the value is copied and the
 * test asserts the copy, because a control that offers a depth the normaliser
 * clamps away is a control whose selection silently does not stick.
 *
 * Why 2 and not 1: at depth 1 the map is one row of top-level tiles with
 * nothing inside them, which is a bar chart drawn as rectangles — the nesting
 * IS the product. Why 6 at the top: past it the label thresholds bite (88x32 px
 * for a name), so deeper levels add cells the renderer draws, the hit test
 * scans and nobody can read.
 *
 * ⚠️ AND EVERY ONE OF THEM IS A CEILING RATHER THAN A DEPTH. The layout's
 * adaptive gate decides per tile how far down is worth drawing, so picking 6
 * does not make a map six levels deep — it permits one. `depthLabel` carries
 * that in the words; these two numbers only bound what may be asked for.
 */
export const DEPTH_MIN = 2;
export const DEPTH_MAX = 6;

/**
 * The default `main/prefs.ts` hands out, and the one the store boots with.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ 2 SINCE 2026-08-18, BY USER DECISION, AND IT IS ALSO `DEPTH_MIN`.   │
 * │  Every previous argument is kept below, because a number that has now     │
 * │  moved four times is one somebody will otherwise move a fifth by          │
 * │  re-deriving an argument that has already been spent.                    │
 * │                                                                          │
 * │  THE RETIRED 4, VERBATIM IN SUBSTANCE: "on a real startup volume the      │
 * │  dominant-child chain (Users -> <user>) eats two of three levels before   │
 * │  content spreads, so depth 3 draws giant tiles with blank interiors."     │
 * │  `[verified: launching 2026-08-17 — Phase-0 baseline]` A true measurement │
 * │  of a map that no longer exists.                                         │
 * │                                                                          │
 * │  WHY THE 4 IS SPENT: the design review's EXPLOSION promotes a dominant    │
 * │  (>=70%) directory's children beside the root's own instead of drawing    │
 * │  its frame, so the chain that ate two of three levels now arrives AT      │
 * │  DEPTH 1. The fourth level was buying back room the layout no longer      │
 * │  wastes.                                                                 │
 * │                                                                          │
 * │  WHY 2 RATHER THAN THE SPEC'S 3: a product decision for a calmer opening  │
 * │  map, not a measurement — nothing was measured against a volume for it,   │
 * │  and saying so is the point of the marks in AGENTS.md. `maxDepth` is a    │
 * │  CAP, so it flattens nothing that was already drawn; it stops the descent │
 * │  one level earlier under the tiles big enough to have gone further.      │
 * │                                                                          │
 * │  ⚠️ THE CONSEQUENCE WORTH KNOWING BEFORE THIS MOVES AGAIN: the default    │
 * │  now EQUALS `DEPTH_MIN`, so a fresh install opens with the stepper's `-`  │
 * │  end already disabled. `canShallow(DEPTH_DEFAULT)` is `false`, and the    │
 * │  chrome test asserts that pair deliberately rather than by accident.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND THIS FILE STILL DOES NOT DECIDE IT. `main/prefs.ts` is the owner and
 * carries the reasoning; this is a COPY, for the reason `DEPTH_MIN`/`DEPTH_MAX`
 * are copies: a renderer view that imported `main/prefs.ts` would drag the
 * prefs loader — and `node:fs` behind it — into the browser bundle (Gotcha 7).
 * So `renderer-chrome.test.ts` reads that file as TEXT and pins the two
 * together, because a control offering a default the normaliser does not hand
 * out is a control that reads one depth over a map drawn at another.
 */
export const DEPTH_DEFAULT = 2;

/** The default colour mode, for prefs that have not got one yet. */
export const COLOUR_MODE_DEFAULT: ColourMode = 'size';

/**
 * What the toolbar reads out of `prefs`.
 *
 * ⚠️ A STRUCTURAL SUBSET, DECLARED HERE RATHER THAN IMPORTED FROM
 * `shared/ipc.ts`. That is the boundary rule `views/contracts.ts` states and
 * `renderer-element-contract.test.ts` enforces: a view that imports the IPC
 * contract is a view that can be handed a channel name. A real `Prefs`
 * satisfies this, and both fields are optional there for the same reason they
 * are optional here — an older prefs file simply has neither.
 */
export interface ToolbarPrefs {
  readonly colourMode?: ColourMode;
  readonly depth?: number;
}

/**
 * Which mode the buttons should show as pressed.
 *
 * ⚠️ `undefined` IS A REAL CASE RATHER THAN A DEFENSIVE ONE. `Prefs.colourMode`
 * is optional on the wire (ruling 7: no migration — the loader defaults new
 * fields), so a prefs file written by a build from before the treemap has no
 * such key, and the first paint after an upgrade goes through this line.
 */
export function activeMode(prefs: ToolbarPrefs): ColourMode {
  return prefs.colourMode ?? COLOUR_MODE_DEFAULT;
}

/** Is this button the pressed one? The whole of the two-button derivation. */
export function modePressed(prefs: ToolbarPrefs, mode: ColourMode): boolean {
  return activeMode(prefs) === mode;
}

/**
 * The depths the control offers: 2, 3, 4, 5, 6.
 *
 * Built rather than written out so the list and the bounds cannot drift — the
 * failure being avoided is an option for a depth `main/prefs.ts` clamps away,
 * which reads as a control that does not stick.
 */
export function depthValues(): number[] {
  const values: number[] = [];
  for (let depth = DEPTH_MIN; depth <= DEPTH_MAX; depth += 1) values.push(depth);
  return values;
}

/**
 * `4 levels`. Lower case: it is a value in a menu, not a title.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ A RECORDED REVERSAL — `up to 4` → `4 levels`, BY USER DECISION ON    │
 * │  THE DESIGN REVIEW, 2026-08-17. Both arguments are kept, because an       │
 * │  argument that lost is worth more than a missing one.                    │
 * │                                                                          │
 * │  THE RETIRED ARGUMENT, VERBATIM IN SUBSTANCE (it shipped, and it is what  │
 * │  a reader will re-derive): "'UP TO', BECAUSE THE NUMBER IS A CAP AND THE  │
 * │  MAP IS USUALLY SHALLOWER THAN IT. It read `depth 4` while the layout     │
 * │  drew four levels wherever it could, and that stopped being true:        │
 * │  `layout/treemap.ts`'s adaptive gate ends the descent under any tile      │
 * │  without room for `MIN_CHILD_SLOTS` meaningful children — 'maxDepth is a  │
 * │  CAP rather than a target and how deep the map goes under a tile is       │
 * │  decided by that tile's size' `[verified: source]`. A real map is now     │
 * │  three levels deep in one corner and one in another. So `depth 4` was a   │
 * │  number that disagreed with the picture next to it, and disagreed         │
 * │  INVISIBLY: both are plausible pictures of a disk, and nobody counts      │
 * │  nesting levels to check."                                               │
 * │                                                                          │
 * │  WHY IT WAS REVERSED: the review found `up to 4 ▾` unreadable as a        │
 * │  CONTROL — three words of hedging in a 28px popup, with nothing on the    │
 * │  bar saying what was being hedged. The lie the hedge was guarding         │
 * │  against is answered from the other end instead: the control now wears a  │
 * │  visible `Detail:` label, which makes the number an INPUT rather than a   │
 * │  read-out. "Detail: 4 levels" is a request for how much detail to draw;   │
 * │  "depth 4" was a claim about the picture. The layout is unchanged and     │
 * │  still treats the number as a ceiling (ruling 5b) — what changed is that  │
 * │  the control no longer describes the map, so it no longer has to hedge    │
 * │  about it.                                                               │
 * │                                                                          │
 * │  ⚠️ THE MINIMUM IS 2, SO THE SINGULAR IS UNREACHABLE and there is no      │
 * │  `1 level` branch. `DEPTH_MIN` above argues why 1 is not offered; a       │
 * │  plural-only string is honest exactly as long as that holds, and          │
 * │  `renderer-chrome.test.ts` pins the pair together.                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function depthLabel(depth: number): string {
  return `${depth} levels`;
}

/**
 * The depth to show as selected.
 *
 * ⚠️ CLAMPED HERE AS WELL AS IN MAIN, AND THE DUPLICATION IS NOT AN OVERSIGHT.
 * `<select>.value` silently becomes `''` when it is handed a value no option
 * carries, which paints an EMPTY depth control — a control that says nothing
 * about the map it is controlling. Main's clamp protects the layout; this one
 * protects the readout, and they are different failures.
 */
export function activeDepth(prefs: ToolbarPrefs): number {
  const raw = prefs.depth;
  if (raw === undefined || !Number.isFinite(raw)) return DEPTH_DEFAULT;
  const whole = Math.round(raw);
  if (whole < DEPTH_MIN) return DEPTH_MIN;
  if (whole > DEPTH_MAX) return DEPTH_MAX;
  return whole;
}

/**
 * One press of the stepper, clamped rather than wrapped.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ BOTH ENDS GO THROUGH `activeDepth`, WHICH MEANS THE CLAMP IS WRITTEN  │
 * │  ONCE. The input is normalised before the step and the sum is normalised  │
 * │  after it, so a prefs file holding `depth: 99` steps to `DEPTH_MAX` and   │
 * │  not to 100, and a `NaN` steps to a real depth instead of poisoning the   │
 * │  layout parameter. A second `Math.min/max` here would be a second spelling│
 * │  of the bounds, which is the drift `depthValues()` is built to avoid.     │
 * │                                                                          │
 * │  CLAMPING RATHER THAN WRAPPING: `+` at `DEPTH_MAX` does nothing, which is │
 * │  exactly what the greyed-out button beside it already promises. A wrap    │
 * │  would take the deepest map to the shallowest on one press — the largest  │
 * │  possible change from the control that looks like the smallest.           │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function stepDepth(depth: number, delta: 1 | -1): number {
  return activeDepth({ depth: activeDepth({ depth }) + delta });
}

/**
 * Whether each end of the stepper does anything — and therefore whether it is
 * `disabled`.
 *
 * ⚠️ ASKED OF THE SAME CLAMP THE STEP USES, rather than compared against
 * `DEPTH_MIN`/`DEPTH_MAX` written out a third time. BooksyBear's `canZoomIn`
 * makes the same argument about the same shape (`lib/wall.ts`): a control whose
 * disabled test and whose step arithmetic are two independent expressions is a
 * control that will one day grey out a button that still works, or leave one lit
 * that does not.
 *
 * ⚠️ AND ON A FRESH INSTALL `canShallow` IS ALREADY `false`, because
 * `DEPTH_DEFAULT` IS `DEPTH_MIN`. That is intended (see `DEPTH_DEFAULT`) and it
 * is the reason a boot-state assertion for this pair exists.
 */
export function canDeepen(depth: number): boolean {
  return activeDepth({ depth }) < DEPTH_MAX;
}

export function canShallow(depth: number): boolean {
  return activeDepth({ depth }) > DEPTH_MIN;
}

/**
 * What the volume name needs to be a volume name.
 *
 * ⚠️ A STRUCTURAL SUBSET AGAIN, for the reason `ToolbarPrefs` states: a view
 * that imported `Crumb` from `shared/ipc.ts` is a view that has crossed the
 * boundary `renderer-element-contract.test.ts` polices. A real `Crumb`
 * satisfies this.
 */
export interface CrumbFacts {
  readonly name: string;
}

/**
 * The name in the bar: the FIRST crumb, which is the volume.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE FIRST CRUMB, NEVER THE LAST, AND NEVER `treemap.rootName`.        │
 * │                                                                          │
 * │  The bar names WHAT IS BEING LOOKED AT — the disk — and the trail in the │
 * │  status bar names WHERE INSIDE IT the user is. Taking the last crumb     │
 * │  instead would make this a second, shorter breadcrumb that changes on    │
 * │  every zoom, saying the same thing the trail says two feet lower down    │
 * │  and disagreeing with it for one frame every time a re-root lands.       │
 * │  `treemap.rootName` has the same problem AND a worse one: it is the map's│
 * │  root, so it is empty until a map arrives, and the bar would flicker     │
 * │  blank on every depth change.                                            │
 * │                                                                          │
 * │  Empty string on the picker, where `crumbs` is `[]` — and the bar is     │
 * │  hidden there anyway, so this is the value nobody sees rather than a     │
 * │  fallback anybody reads. NOT a placeholder like "No disk": a string in   │
 * │  a hidden bar is still a string a screen reader can be walked onto.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function volumeName(crumbs: readonly CrumbFacts[]): string {
  return crumbs[0]?.name ?? '';
}

/**
 * What Escape inside the filter field does.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT ALWAYS STOPS, AND IT ONLY SOMETIMES CLEARS.                        │
 * │                                                                          │
 * │  Escape has an ORDERED CHAIN in this app (ruling 4: menu → sheet →       │
 * │  settings → preview → clear-filter → clear-selection → up → picker), and │
 * │  `main.ts` runs it from a document-level keydown handler. A press that   │
 * │  both cleared this field AND ran the chain would clear the filter and    │
 * │  then go up a level, which is two navigations for one key.               │
 * │                                                                          │
 * │  So the field swallows its own Escape whether or not it had anything to  │
 * │  clear. The alternative — fall through when the field is empty — makes   │
 * │  ONE KEY DO TWO THINGS depending on a state the user cannot see from     │
 * │  the keyboard, and the cost of the rule chosen here is that a user in an │
 * │  empty field has to press Escape twice to leave the map. The cost of the │
 * │  other one is that a user who cleared their filter a moment ago lands    │
 * │  somewhere else entirely.                                                │
 * │                                                                          │
 * │  ⚠️ AND IT STANDS DOWN MID-COMPOSITION. An IME uses Escape to cancel the │
 * │  composition in progress; taking it would make the field unusable for    │
 * │  Japanese or Chinese input while looking perfect in every English test.  │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface FilterEscape {
  /** Empty the field and dispatch `setFilter('')`. */
  readonly clear: boolean;
  /** Hand focus back, so the next arrow key moves the map rather than a caret. */
  readonly blur: boolean;
  /** Keep the press away from the document's Escape chain. */
  readonly stop: boolean;
}

const IGNORE_ESCAPE: FilterEscape = { clear: false, blur: false, stop: false };

export function escapeInFilter(value: string, isComposing: boolean): FilterEscape {
  if (isComposing) return IGNORE_ESCAPE;
  return { clear: value !== '', blur: true, stop: true };
}

export interface ToolbarDeps {
  actions: AppActions;
}

/**
 * The toolbar, plus the one thing `main.ts` has to be able to do to it.
 *
 * `focusFilter()` exists because ⌘F is a KEY, and keys are decided in
 * `lib/keymap.ts` and dispatched from `main.ts`'s document handler. A view that
 * bound its own document-level shortcut would put the key map half in one file
 * and half in another, which is the arrangement `lib/keymap.ts`'s header calls
 * out as the reason the whole chain could not be reviewed in one place.
 */
export interface Toolbar extends View {
  focusFilter(): void;
}

export function createToolbarView(deps: ToolbarDeps): Toolbar {
  const bar = el(IDS.toolbar);
  const modes = el(IDS.colourMode);
  // ⚠️ THE GROUP ITSELF IS NEVER READ OR WRITTEN, so it is not looked up. Its
  // `aria-label` and `role` are static markup; the three elements below are the
  // whole of this control's live surface.
  const less = el<HTMLButtonElement>(IDS.depthLess);
  const more = el<HTMLButtonElement>(IDS.depthMore);
  const level = el(IDS.depthLevel);
  const filter = el<HTMLInputElement>(IDS.filterField);

  // --- The volume name ------------------------------------------------------

  // ┌─────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ BUILT HERE RATHER THAN PLACED IN THE MARKUP, AND IT IS THE SAME     │
  // │  ARGUMENT `#colour-mode` MAKES ONE FILE OVER.                           │
  // │                                                                         │
  // │  It is a READ-OUT of `state.crumbs[0]`. Markup holding it would be      │
  // │  markup holding a volume name — an empty one at boot, and a stale one   │
  // │  for the whole of the first paint after every scan — which is a second  │
  // │  place the answer to "which disk is this" is decided.                   │
  // │                                                                         │
  // │  ⚠️ INSERTED BEFORE THE MODES rather than appended, because source      │
  // │  order in this bar IS reading order and IS visual order (index.html     │
  // │  says why no CSS `order` may be added). The draggable gap the design    │
  // │  spec puts between the name and the controls is a margin in `styles/`,  │
  // │  not a spacer element — an empty <div> in a `role="toolbar"` is a node  │
  // │  a screen reader has to step over for a gap it cannot perceive.         │
  // └─────────────────────────────────────────────────────────────────────────┘
  const volume = document.createElement('span');
  volume.className = 'toolbar__volume';
  bar.insertBefore(volume, modes);

  // --- The colour modes -----------------------------------------------------

  const modeButtons = new Map<ColourMode, HTMLButtonElement>();
  for (const mode of COLOUR_MODES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toolbar__mode';
    button.textContent = MODE_LABELS[mode];
    // ⚠️ SET AT CREATION AS WELL AS ON EVERY RENDER, AND NOT FOR THE VALUE. A
    // button with NO `aria-pressed` is a plain button in the accessibility
    // tree, not a toggle in the off state — so between mount and the first
    // render this pair would be announced as two ordinary buttons, and a
    // screen-reader user reaching it in that window would be told the control
    // has no state at all. The value here is corrected a moment later; the
    // ATTRIBUTE existing is what makes the control the right kind of thing.
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      deps.actions.setColourMode(mode);
    });
    modes.append(button);
    modeButtons.set(mode, button);
  }

  // --- The Detail stepper ---------------------------------------------------

  // ┌─────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️⚠️ A `[-] [glyph] [+]` STEPPER, REPLACING THE `<label for>` +        │
  // │  `<select>` PAIR, BY USER DECISION 2026-08-18. Ported from BooksyBear's │
  // │  cover-size zoom, which is the same idiom over the same kind of         │
  // │  quantity. THREE ARGUMENTS THE SELECT WON ARE THEREFORE SPENT, AND ALL  │
  // │  THREE ARE WRITTEN OUT HERE BECAUSE EACH IS RE-DERIVABLE:               │
  // │                                                                        │
  // │  1. "EVERY CONTROL ON THIS BAR IS NATIVE — free-and-correct beats       │
  // │     bespoke-and-nearly-right." Still true, and unbroken: these are two  │
  // │     native `<button>`s. What is given up is the POPUP, not the platform.│
  // │                                                                        │
  // │  2. "A VISIBLE `<label>` THAT IS THE ACCESSIBLE NAME — one name for both│
  // │     audiences, a Voice Control target that matches what is on screen, a │
  // │     second hit area, and no invisible name to drift." The stepper has no│
  // │     visible word at all, so the group's `aria-label` is an invisible    │
  // │     name again. THE DRIFT RISK IS REAL AND IS NOT DENIED — what changes │
  // │     is that there is now nothing on screen for it to drift FROM.        │
  // │                                                                        │
  // │  3. "`up to N` WAS UNREADABLE AS A CONTROL, SO THE NUMBER BECAME AN     │
  // │     INPUT UNDER A `Detail:` LABEL." The stepper is the same move        │
  // │     finished: `-`/`+` is the idiom for a quantity and needs no legend,  │
  // │     which is why the label could go rather than being restyled.         │
  // │                                                                        │
  // │  ⚠️⚠️ AND THE COST, STATED PLAINLY BECAUSE IT WAS ACCEPTED WITH THE     │
  // │  ALTERNATIVE ON THE TABLE: THE CURRENT DEPTH IS NO LONGER VISIBLE       │
  // │  ANYWHERE ON SCREEN. The glyph is identical at all five stops. A sighted│
  // │  user learns the value only from which end has greyed out, and at 3, 4  │
  // │  and 5 neither has. This matters more here than in BooksyBear, where the│
  // │  covers on screen ARE the answer: `maxDepth` is a CAP, the adaptive gate│
  // │  routinely draws depth 4 and depth 5 identically, so the map does not   │
  // │  disclose its own setting either. Gotcha 21 is the recorded case of that│
  // │  going wrong — six design passes reviewed at a depth nobody had chosen. │
  // │  ⚠️ SO `#depth-level`'s `aria-label` IS THE ONLY STATEMENT OF THE VALUE │
  // │  IN THE PRODUCT, and `renderer-chrome.test.ts` pins it for that reason  │
  // │  rather than as a formality.                                           │
  // └─────────────────────────────────────────────────────────────────────────┘

  // ┌─────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️⚠️ THE `<select>`'s TYPE-AHEAD WORKAROUND IS GONE, AND ITS ABSENCE   │
  // │  IS A STRUCTURAL FIX RATHER THAN A REGRESSION.                          │
  // │                                                                        │
  // │  Gotcha 22: `lib/keymap.ts`'s `isFormField` answers true for a SELECT,  │
  // │  so `mapKey` returned `null` and the key was "left to the field" — which│
  // │  for a `<select>` meant Chromium's type-ahead. Every option was labelled│
  // │  `N levels`, so a bare `2` matched `2 levels`, fired a TRUSTED `change`,│
  // │  and silently set and persisted a depth while the key's documented      │
  // │  meaning (colour by kind) never happened. This file carried a `keydown` │
  // │  listener calling `mapKeyInNativeControl` to hand those two digits back.│
  // │                                                                        │
  // │  A `<button>` has no type-ahead and `isFormField` is false for it, so   │
  // │  `1` and `2` now reach `main.ts`'s document handler by the ordinary     │
  // │  route with nothing to work around. THE WORKAROUND IS DELETED RATHER    │
  // │  THAN LEFT HARMLESS: a listener that intercepts keys for a reason that  │
  // │  no longer exists is a listener somebody will one day copy to a control │
  // │  where it does harm.                                                   │
  // │                                                                        │
  // │  ⚠️ `mapKeyInNativeControl` ITSELF IS NOT DELETED and still has one     │
  // │  caller — `mapKey`'s own `'1'`/`'2'` arms delegate to it so the pair is │
  // │  written in exactly one place. Only this view stopped calling it.       │
  // │                                                                        │
  // │  ⚠️ WHAT THE PLATFORM STILL OWNS ON THESE BUTTONS, CHECKED RATHER THAN  │
  // │  ASSUMED: Enter and Space activate them. Both ARE in the app's key map  │
  // │  (`reroot` and `preview`), but both fall to `main.ts`'s `default:` arm, │
  // │  which `return`s WITHOUT `preventDefault` — so the button's own         │
  // │  activation survives. `[verified: source — main.ts, the default arm     │
  // │  returns before the trailing preventDefault]`                          │
  // └─────────────────────────────────────────────────────────────────────────┘

  // ⚠️ THE VIEW'S OWN COPY OF THE DEPTH, AND IT IS NOT A SECOND SOURCE OF
  // TRUTH — it is the ANSWER TO "what should this press step from".
  //
  // The obvious spelling reads the store on click, and this view has no store.
  // The next one reads the last rendered state, and that is the one with the
  // bug: `setDepth` awaits `api.setPrefs` — a JSON write to disk — before the
  // store is updated, so two presses inside that window would both step from
  // the same number and the second would dispatch the value the first already
  // did. A stepper that drops the second of two quick presses is the one
  // failure this control cannot have.
  //
  // So it is advanced OPTIMISTICALLY at dispatch and corrected by `render`,
  // which runs on the store's answer. If the write refuses, the next render
  // puts it back — the refusal is already on screen through `setRefusal`.
  let shownDepth = DEPTH_DEFAULT;

  function press(delta: 1 | -1): void {
    const next = stepDepth(shownDepth, delta);
    // A disabled button cannot be clicked, so this only fires if the two ever
    // disagree. Dispatching a no-op would cost a prefs write and a full
    // relayout to redraw the identical map.
    if (next === shownDepth) return;
    shownDepth = next;
    syncStepper(next);
    deps.actions.setDepth(next);
  }

  // ⚠️ THE READ-OUT AND BOTH ENDS ARE WRITTEN BY ONE FUNCTION, called from the
  // optimistic path above AND from `render`. Two spellings of "show depth N" is
  // how the label and the disabled states come apart by one press.
  function syncStepper(value: number): void {
    // ⚠️ `depthLabel`, THE SAME STRING THE OPTIONS USED TO CARRY. It is the only
    // statement of the value anywhere now (see the box above), so it must keep
    // saying `N levels` rather than a bare number: "2" alone, on a control with
    // no visible name, is a quantity of nothing.
    const spoken = depthLabel(value);
    if (level.getAttribute('aria-label') !== spoken) level.setAttribute('aria-label', spoken);
    // Written unconditionally: `disabled` is a property, and assigning the
    // value it already holds is free and does not touch the DOM.
    less.disabled = !canShallow(value);
    more.disabled = !canDeepen(value);
  }

  // ⚠️ SYNCED AT MOUNT, NOT AT THE FIRST `render`, AND THE REASON SURVIVES THE
  // CONTROL IT WAS WRITTEN FOR. The first `render` is gated on
  // `Promise.all([listVolumes, getPrefs, listJobs])` and lands 0.6-1.1s later.
  // The old `<select>` spent that window reading `2 levels` — option 0 — while
  // the app was about to draw at 3. The stepper's failure in that window is
  // different and quieter: the markup's `aria-label` is a literal, and both
  // buttons are enabled until something says otherwise. So the mount states the
  // default outright, which for `DEPTH_DEFAULT === DEPTH_MIN` also means the
  // `-` end is correctly disabled from the first frame rather than from the
  // first render.
  //
  // ⚠️ `DEPTH_DEFAULT` RATHER THAN A LITERAL. `main/prefs.ts` decides the
  // default and this constant is the renderer's pinned mirror of it; `store.ts`
  // boots `prefs.depth` at the same value, so this makes the control agree with
  // the STORE during the gap rather than guessing at one.
  syncStepper(DEPTH_DEFAULT);

  less.addEventListener('click', () => {
    press(-1);
  });
  more.addEventListener('click', () => {
    press(1);
  });

  // --- The filter -----------------------------------------------------------

  filter.addEventListener('input', () => {
    deps.actions.setFilter(filter.value);
  });

  filter.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    const outcome = escapeInFilter(filter.value, event.isComposing);
    if (!outcome.stop) return;
    // ⚠️ TWO GUARDS, AND THEY STOP DIFFERENT THINGS. `stopPropagation` is what
    // keeps the press from reaching `main.ts`'s document-level handler, which
    // is attached in the bubble phase. `preventDefault` is what that handler
    // ITSELF checks first (`if (event.defaultPrevented) return`), so it is the
    // one that would still hold if the document listener were ever moved to
    // the capture phase — where bubbling has not started and stopPropagation
    // arrives too late.
    event.stopPropagation();
    event.preventDefault();
    if (outcome.clear) {
      filter.value = '';
      deps.actions.setFilter('');
    }
    if (outcome.blur) filter.blur();
  });

  return {
    render(state: Readonly<AppState>): void {
      // The bar is result-screen furniture. Same mechanism the collector strip
      // and the screens use — the `hidden` property, which also takes the bar
      // out of the accessibility tree, rather than a class that merely paints
      // over it.
      bar.hidden = state.screen !== 'result';

      // ┌─────────────────────────────────────────────────────────────────────┐
      // │  ⚠️ THE CONTROLS ARE SYNCED WHETHER OR NOT THE BAR IS SHOWING, AND  │
      // │  THE EARLY RETURN THAT USED TO BE HERE WAS A BUG.                  │
      // │                                                                    │
      // │  "The picker has nothing to draw" is true about the MAP and false  │
      // │  about these three elements: they are a READOUT of `prefs` and      │
      // │  `filter`, both of which are live on the picker. A `<select>` whose │
      // │  options were appended without a `selected` attribute sits at       │
      // │  `selectedIndex 0` until something assigns `value` — so skipping    │
      // │  the assignment on the picker left the depth control reading        │
      // │  "depth 2" while the map was about to be laid out at `prefs.depth`, │
      // │  and it stayed that way for the whole of the first scan.            │
      // │                                                                    │
      // │  It corrected itself on the first result render, which is why it    │
      // │  never showed on screen — but the accessibility tree and any test   │
      // │  that reads the control before the scan lands were both told a      │
      // │  depth the app was not using. A control that is right only after    │
      // │  the screen it lives on appears is a control with a window in which │
      // │  it lies. `[verified: launching 2026-08-16 — the first QA pass      │
      // │  read value "2" at boot with prefs.depth 3]`                        │
      // │                                                                    │
      // │  Cost: three attribute writes per notification while on the picker, │
      // │  every one of them a no-op after the first.                         │
      // └─────────────────────────────────────────────────────────────────────┘
      // ⚠️ WRITTEN THROUGH `setText`, WHICH IS A NO-OP WHEN NOTHING CHANGED —
      // and nothing changes on the overwhelming majority of these calls, since
      // `render` runs on every store notification and the volume changes only
      // when a scan lands. Same reason `views/dom.ts` gives: an unconditional
      // `textContent` destroys and re-creates a text node every time.
      setText(volume, volumeName(state.crumbs));

      const mode = activeMode(state.prefs);
      for (const [id, button] of modeButtons) {
        const pressed = id === mode;
        button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
        // ⚠️ A CLASS, NEVER AN INLINE STYLE. The active mode's treatment is
        // token'd in `styles/`, and an inline style here would be a second
        // place the accent is decided — which is how a design system ends up
        // with two nearly-matching versions of one thing. It is also the one
        // CSP relaxation this app makes (`style-src 'unsafe-inline'`), and
        // spending it on something a class does is spending it for nothing.
        //
        // ┌─────────────────────────────────────────────────────────────────┐
        // │  ⚠️⚠️ WHAT THAT TREATMENT IS HAS REVERSED — A SEGMENTED PAIR     │
        // │  WITH AN ACCENT-FILLED ACTIVE SEGMENT, BY USER DECISION ON THE  │
        // │  DESIGN REVIEW, 2026-08-17. This line is unchanged by it, which  │
        // │  is the point of writing it as a class; the note is here so the  │
        // │  argument is not lost with the pixels.                          │
        // │                                                                 │
        // │  THE RETIRED ARGUMENT, VERBATIM IN SUBSTANCE: "the active mode's │
        // │  UNDERLINE is a token'd treatment — a segmented control is a     │
        // │  piece of FURNITURE, drawing a filled well and a hard edge in    │
        // │  the chrome five pixels from a map whose entire subject is       │
        // │  filled rectangles of different colours. A tab says which of two │
        // │  READINGS of the same map you are looking at, with two words and │
        // │  a line rather than with a box."                                │
        // │                                                                 │
        // │  WHY IT WAS REVERSED: two 12px words with a 2px rule under one   │
        // │  of them do not read as a control at all, so the one thing on    │
        // │  the bar that changes what the map MEANS looked like a caption.  │
        // │  The furniture objection was answered from the other end in the  │
        // │  same pass — the map got quieter (nesting moved off lightness    │
        // │  onto a hairline), so a small raised control beside it is no     │
        // │  longer competing with a wall of saturated rectangles.           │
        // │                                                                 │
        // │  ⚠️ AND THE FILL DOES NOT BREACH RULING 8. The firewall binds    │
        // │  TILE fills — "no tile fill is ever the accent or the selection  │
        // │  colour" — and a segment in the chrome is not a tile: it is not  │
        // │  on the canvas and `views/treemap.ts` cannot read it. The accent │
        // │  here is doing job 1 of its three, "this is what the next        │
        // │  keystroke on 1/2 acts on", which is a selection.                │
        // └─────────────────────────────────────────────────────────────────┘
        setClass(button, 'toolbar__mode--active', pressed);
      }

      // ⚠️ THE STORE IS THE AUTHORITY AND THE OPTIMISTIC COPY IS CORRECTED
      // HERE, not merely compared against. `shownDepth` is advanced at dispatch
      // so two quick presses compose; this is where a refused write, a prefs
      // file loaded at another value, or anything else that moves `prefs.depth`
      // without going through `press` puts the control back.
      shownDepth = activeDepth(state.prefs);
      syncStepper(shownDepth);

      // ⚠️ WRITTEN ONLY WHEN IT DIFFERS, WHICH IS ALSO WHAT KEEPS THE CARET
      // STILL. Typing dispatches `setFilter`, the store notifies, and this
      // render runs with `state.filter` already equal to what is in the field —
      // so the common path writes nothing. A difference means the store was
      // changed from somewhere else (the Escape chain clearing it, a re-root
      // resetting it), and there the field is the stale one.
      if (filter.value !== state.filter) filter.value = state.filter;
    },

    focusFilter(): void {
      // Nothing to focus on the picker, and focusing a hidden input is a
      // no-op that leaves focus wherever it was — silently, which is the
      // failure shape this guard makes impossible to mistake for a bug.
      if (bar.hidden) return;
      filter.focus();
      // Select rather than append: ⌘F on a field that already holds a query is
      // a request to type a new one, and the platform's own find bars do this.
      filter.select();
    },
  };
}
