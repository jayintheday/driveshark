/**
 * views/confirm.ts — the second stage, and the last thing between somebody and
 * the Trash.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THIS SHEET IS THE CONFIRMATION `docs/tasks.md` P1.2 REQUIRES:       │
 * │  "deletion is impossible without an explicit second confirmation step".  │
 * │                                                                          │
 * │  Main re-stats and re-guards afterwards, and NEITHER OF THOSE IS A       │
 * │  CONFIRMATION — `views/contracts.ts` says so in as many words: "they are │
 * │  checks on a decision already made". This is where the decision is made, │
 * │  and it is the only place a person is asked.                             │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE BUTTONS NAME OUTCOMES. THERE IS NO OK AND NO CANCEL.             │
 * │                                                                          │
 * │  "Move 3 items to the Trash" and "Keep them". A person who reads nothing │
 * │  but the two buttons can still choose correctly, which is most people    │
 * │  most of the time. "OK" asks somebody to agree with a sentence they may  │
 * │  not have read, and "Cancel" becomes ambiguous the moment the sheet      │
 * │  itself is a thing that could be cancelled.                              │
 * │                                                                          │
 * │  ⚠️ AND THE SAFE ONE TAKES INITIAL FOCUS. A Return keypress on a sheet   │
 * │  that appeared while somebody was typing must not delete anything.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THREE RULES THAT PREDATE THIS SHEET AND ARE NOT WEAKENED BY IT.       │
 * │                                                                          │
 * │  1. NEVER PRE-TICK. Nothing arrives here that the user did not put in    │
 * │     the bin, and this sheet adds no tickable state of its own: there is  │
 * │     no per-item checkbox to arrive pre-armed, and the accept button acts │
 * │     on exactly the rows the bin already held. A modal that let somebody  │
 * │     re-choose here would be a SECOND staging surface, and the two could  │
 * │     then disagree about what "3 items" meant.                            │
 * │  2. TRASH, NEVER UNLINK. `shell.trashItem` only — AGENTS.md bans         │
 * │     `fs.rm` from the codebase outright, and `CONFIRM_RECOVERABLE` says   │
 * │     out loud what that buys the user. This sheet promises recoverability │
 * │     and the write path is what makes the promise true.                   │
 * │  3. THE SECOND CONFIRMATION STAYS. This is it. Main's re-stat and        │
 * │     re-guard are checks on a decision already made, not a second asking. │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE SHEET RECEIVES EVERY STAGED ITEM, INCLUDING THE REFUSED ONES,     │
 * │  AND COUNTS ONLY THE MOVABLE ONES.                                       │
 * │                                                                          │
 * │  The bin is 40px of a status bar now and draws three chips; this list is │
 * │  the only surface that enumerates what is staged. Dropping the refused   │
 * │  rows before they got here would mean a user with five staged items and  │
 * │  two refusals is asked about three, with the other two nowhere on        │
 * │  screen — and `docs/design.md`'s refusals-say-why rule is not satisfied  │
 * │  by a row that is simply absent.                                         │
 * │                                                                          │
 * │  ⚠️ SO EVERY COUNT ON THIS SHEET COMES FROM `model.moving`, NEVER FROM   │
 * │  `items.length`. The headline, the accept button and the volume groups   │
 * │  are all statements about what the Trash is being asked to take. A count │
 * │  that included a refused row would promise a move the app has already    │
 * │  decided it will not make.                                               │
 * │                                                                          │
 * │  ⚠️ AND THE BYTES ARE MAIN'S NUMBER, RE-DERIVED NOWHERE. `totalBytes` is │
 * │  `CollectorState.totalBytes`, which already excludes refused rows        │
 * │  (`shared/ipc.ts`). Summing the rows here would put a second opinion     │
 * │  about how much a deletion frees one screen away from the first, which   │
 * │  is the arithmetic lie that contract spends a box warning about.         │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ PORTALLED TO THE BODY, AND `position: fixed` IS NOT OPTIONAL.        │
 * │                                                                          │
 * │  Two independent reasons, either of which alone would force it:          │
 * │                                                                          │
 * │  1. `body` IS A CSS GRID with three named rows (`components.css` §2). A  │
 * │     naked `append` to it becomes an AUTO-PLACED GRID ITEM in a new       │
 * │     implicit row, which pushes the whole window around rather than       │
 * │     floating over it. `#feedback` already escapes this the same way.     │
 * │  2. `styles/tokens.css`'s isolation trap: `.chart-well` sets             │
 * │     `isolation: isolate`, so anything rendered INSIDE it starts a new    │
 * │     stacking context and cannot rise above a root-level layer however    │
 * │     large its z-index. "Anything that must float over the WHOLE WINDOW   │
 * │     is RENDERED AT THE ROOT — portalled — not styled with a bigger       │
 * │     number."                                                             │
 * │                                                                          │
 * │  The geometry is therefore set INLINE here rather than waiting for the   │
 * │  styles pass, on the `views/inspector.ts` precedent: a sheet with no     │
 * │  positioning is not a sheet, it is a paragraph appended to the document. │
 * │  Everything cosmetic is left to the classes.                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import type { AppState } from '../store.js';
import { setText } from './dom.js';
import type { View } from './contracts.js';
import {
  CONFIRM_KEEP,
  CONFIRM_RECOVERABLE,
  CONFIRM_REGENERATES_NOTE,
  CONFIRM_VOLUME_UNKNOWN,
  RISK_LABELS,
  confirmAccept,
  confirmBody,
  confirmFrees,
  confirmHeadline,
  confirmRowSpoken,
  confirmVolumeLine,
  rowRefusal,
  trayRefused,
  type RowRefusal,
} from '../lib/collector-copy.js';
import { riskFor, type Risk } from '../lib/risk.js';
import { speakBytes } from '../lib/speech.js';

type Item = AppState['collector']['items'][number];

export type BytesFormatter = (bytes: number) => string;

/**
 * The engine's `regenerates`, as this sheet takes it.
 *
 * ⚠️ OPTIONAL, AND THE ABSENT CASE IS SILENCE RATHER THAN A GUESS. `main.ts` is
 * one of the five orchestrator-owned files (AGENTS.md), so a REQUIRED dep here
 * would be a compile error in a file this agent may not edit — the same trade
 * `CollectorDeps.onDropFiles` and `CollectorState.lastOutcome` already made. The
 * wiring is one line and is proposed in this agent's report.
 *
 * Until it lands, no row is annotated. That is the correct direction to fail:
 * the missing annotation UNDERSTATES how recoverable a deletion is, where the
 * opposite — telling somebody a folder comes back when nothing knows that —
 * is the sentence this product must never print.
 */
export type RegeneratesRule = (name: string, isDir: boolean) => boolean;

/** The sheet, as the collector strip drives it. */
export interface ConfirmSheet extends View {
  /** Ask. Nothing is deleted until the accept button is pressed. */
  open(items: readonly Item[], totalBytes: number): void;
  /** Dismiss without deleting. Escape and the keep button both land here. */
  close(): void;
  isOpen(): boolean;
}

export interface ConfirmDeps {
  formatBytes: BytesFormatter;
  /** Run the deletion. Wired to `AppActions.emptyCollector` by main. */
  onAccept: () => void;
  /** `@driveshark/engine`'s `regenerates`. See `RegeneratesRule`. */
  regenerates?: RegeneratesRule;
}

/**
 * One row of the sheet, decided rather than drawn.
 *
 * The DOM assembly is verified by launching; everything this sheet JUDGES is
 * here, pure and exported, because there is no jsdom in the suite and — as
 * `renderer-collector-copy.test.ts` puts it — "anything that needed a
 * `document` to be tested would be something that had swallowed a decision into
 * a side effect".
 */
export interface ConfirmRow {
  readonly itemId: string;
  readonly name: string;
  readonly displayPath: string;
  readonly sizeBytes: number;
  /** `null` when this row is one the Trash will actually be asked to take. */
  readonly refusal: RowRefusal | null;
  /** The amber annotation, or `null` for silence. Never a second claim. */
  readonly risk: Risk | null;
}

/** Everything the sheet needs to decide, in one pass over the staged items. */
export interface ConfirmModel {
  /** Every staged item, in the order main handed them over. */
  readonly rows: readonly ConfirmRow[];
  /** The rows that will actually move. Every count on the sheet is this one. */
  readonly moving: readonly ConfirmRow[];
  /** How many will not, so the sheet can say so with the tray's own words. */
  readonly refused: number;
  /** Is the legend worth printing? */
  readonly annotated: boolean;
}

/**
 * Build the sheet's model.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A REFUSED ROW IS NEVER ANNOTATED, EVEN WHEN THE RULE WOULD SAY YES.   │
 * │                                                                          │
 * │  `regenerates` answers "if this goes, does it come back" — and a refused  │
 * │  row is not going. Printing the chip against it would be an answer to a   │
 * │  question nobody is being asked, on a row whose one job is explaining     │
 * │  why it is staying. The row already carries a sentence; a second, softer  │
 * │  claim beside it competes with it.                                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function confirmModel(
  items: readonly Item[],
  deps: { regenerates?: RegeneratesRule },
): ConfirmModel {
  const rule = deps.regenerates;
  const rows: ConfirmRow[] = [];
  const moving: ConfirmRow[] = [];
  let refused = 0;
  let annotated = false;

  for (const item of items) {
    const refusal = (item.refusal as RowRefusal | null) ?? null;
    const risk =
      refusal !== null || rule === undefined
        ? null
        : riskFor(item.name, item.isDirectory, { regenerates: rule });
    const row: ConfirmRow = {
      itemId: item.itemId,
      name: item.name,
      displayPath: item.displayPath,
      sizeBytes: item.sizeBytes,
      refusal,
      risk,
    };
    rows.push(row);
    if (refusal === null) moving.push(row);
    else refused += 1;
    if (risk !== null) annotated = true;
  }

  return { rows, moving, refused, annotated };
}

/** One volume's worth of the deletion. */
export interface VolumeGroup {
  /** The volume's name, or `null` when main could not tell. */
  volume: string | null;
  count: number;
  bytes: number;
}

/**
 * Group the staged rows by which Trash they will land in.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ macOS KEEPS A TRASH PER VOLUME, AND THAT IS WHY THIS GROUPING EXISTS.│
 * │                                                                          │
 * │  A file on an external disk goes to that disk's `.Trashes`, not to the   │
 * │  home Trash. So "you can put them back" is only actionable if somebody   │
 * │  knows WHERE — and a confirmation that promises recoverability while     │
 * │  hiding the location has told them something technically true and        │
 * │  practically useless.                                                    │
 * │                                                                          │
 * │  ⚠️ SORTED BY COUNT, DESCENDING, WITH THE UNKNOWN GROUP LAST. A stable   │
 * │  order matters because this list is read under time pressure by somebody │
 * │  deciding whether to destroy something, and a list that reshuffles       │
 * │  between renders is one they have to re-read.                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function groupByVolume(items: readonly Item[]): VolumeGroup[] {
  // ⚠️ KEYED ON `string | null` DIRECTLY, WITH NO SENTINEL STRING. The first
  // version keyed the unknown group on a made-up string that "could not be a
  // volume name" — which is an assumption about somebody else's disk, and the
  // kind that is wrong exactly once. A `Map` takes `null` as a key perfectly
  // well, so the unknown group is keyed by the absence itself and no value a
  // volume could ever hold can collide with it.
  const byVolume = new Map<string | null, VolumeGroup>();
  for (const item of items) {
    // ⚠️ A REFUSED ROW LANDS IN NO TRASH, SO IT IS IN NO GROUP. The filter is
    // here rather than at the call site because this list is a promise about
    // where things will BE afterwards: a caller that forgot would produce a
    // sheet saying "2 items to the Trash on Backup" for one item that is going
    // and one the guard has already refused.
    if (item.refusal !== null) continue;
    // `null` and the empty string are one group, and both mean "main could not
    // tell".
    const volume = item.trashVolume === null || item.trashVolume === '' ? null : item.trashVolume;
    const group = byVolume.get(volume) ?? { volume, count: 0, bytes: 0 };
    group.count += 1;
    group.bytes += item.sizeBytes;
    byVolume.set(volume, group);
  }

  return [...byVolume.values()].sort((a, b) => {
    if ((a.volume === null) !== (b.volume === null)) return a.volume === null ? 1 : -1;
    if (a.count !== b.count) return b.count - a.count;
    return (a.volume ?? '').localeCompare(b.volume ?? '');
  });
}

/**
 * Every element inside `root` that can take focus.
 *
 * ⚠️ QUERIED FRESH ON EVERY TAB RATHER THAN CACHED AT OPEN. The volume list is
 * rebuilt per open and a button can become disabled while the sheet is up, and
 * a cached list would trap focus onto an element that is no longer focusable —
 * which presents as Tab doing nothing at all.
 */
function focusables(root: HTMLElement): HTMLElement[] {
  const found = root.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex]:not([tabindex="-1"])');
  return [...found].filter((node) => !node.hidden);
}

export function createConfirmSheet(deps: ConfirmDeps): ConfirmSheet {
  let open = false;
  /** Where focus was before the sheet took it, so it can be given back. */
  let restoreTo: HTMLElement | null = null;

  const scrim = document.createElement('div');
  scrim.className = 'sheet__scrim';
  scrim.style.position = 'fixed';
  scrim.style.inset = '0';
  scrim.style.zIndex = 'var(--z-sheet, 50)';
  scrim.style.display = 'flex';
  scrim.style.alignItems = 'center';
  scrim.style.justifyContent = 'center';
  scrim.hidden = true;

  const card = document.createElement('div');
  card.className = 'sheet__card';
  // ⚠️ `role="dialog"` PLUS `aria-modal`. The role names what it is; the
  // attribute tells the screen reader that everything OUTSIDE it is
  // inert — without which a VoiceOver user can navigate straight past the
  // confirmation into the chart behind it and never learn a question was asked.
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');

  const headline = document.createElement('h2');
  headline.className = 'sheet__headline display';
  const headlineId = 'confirm-headline';
  headline.id = headlineId;
  card.setAttribute('aria-labelledby', headlineId);

  const body = document.createElement('p');
  body.className = 'sheet__body';
  const bodyId = 'confirm-body';
  body.id = bodyId;
  card.setAttribute('aria-describedby', bodyId);

  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ THE DESCRIBED-BY TARGET IS READ ALOUD IN FULL THE MOMENT THIS DIALOG │
  // │  OPENS, WHICH MAKES IT THE ONE SENTENCE THAT MUST BE SPOKEN RATHER THAN  │
  // │  PRINTED.                                                                │
  // │                                                                          │
  // │  It said `Moving 3 items will free 4.2 GB` — and `GB` is read as "gee    │
  // │  bee" at the exact moment somebody is being asked to authorise a         │
  // │  deletion. The number in it is the whole reason the question is worth    │
  // │  asking, so it is the last place in the app that should be hard to hear. │
  // │                                                                          │
  // │  Two spans rather than an `aria-label` on the `<p>`: a described-by       │
  // │  target contributes its TEXT, and `aria-hidden` content is excluded from │
  // │  that text — so the visible half is silent and the `.sr-only` half is    │
  // │  the description, with no reliance on a role mapping. Both are built     │
  // │  from `confirmBody`, so they cannot say different numbers.               │
  // └───────────────────────────────────────────────────────────────────────────┘
  // ⚠️ THE SEEN HALF IS THE FIGURE LINE AND THE HEARD HALF IS THE SENTENCE, and
  // both are the SAME number formatted twice — `confirmFrees` prints `18.4 GB`
  // in the numeric face where the eye wants a figure, `confirmBody` says
  // `18.4 gee bee` where a screen reader would otherwise read "gee bee" at the
  // moment somebody is authorising a deletion. Both take `totalBytes`, so they
  // cannot disagree about the quantity; only about the voice.
  const bodySeen = document.createElement('span');
  bodySeen.className = 'sheet__frees num';
  bodySeen.setAttribute('aria-hidden', 'true');
  const bodySaid = document.createElement('span');
  bodySaid.className = 'sr-only';
  body.append(bodySeen, bodySaid);

  const recoverable = document.createElement('p');
  recoverable.className = 'sheet__body';
  recoverable.textContent = CONFIRM_RECOVERABLE;

  /**
   * The list of what is about to go.
   *
   * ⚠️ `role="list"` ON A REAL `<ul>`, for the reason `views/collector.ts`
   * states: `base.css` resets the markers, and a list with `list-style: none`
   * loses its list semantics in WebKit — the rows would be announced as loose
   * text with no "3 items" and no position in the set, on the surface where
   * knowing how many there are is the point.
   *
   * ⚠️ THE HEIGHT CAP IS NO LONGER HERE, AND THE REASON IS WORTH THE
   * PARAGRAPH. This list used to set `maxHeight: 40vh` and `overflowY: auto`
   * inline, on the header's argument that geometry a sheet cannot exist without
   * is set here rather than waiting for the styles pass — an uncapped list of
   * forty staged items pushes the two buttons off the bottom of the window,
   * which is not a cosmetic problem but a confirmation with no way to answer
   * it. That instinct was right and the instrument was wrong: 40vh of list plus
   * a headline, two sentences, a note, a refused line and a volume list is not
   * bounded by anything.
   *
   * `styles/components.css` now states the bound STRUCTURALLY at `.sheet__card`
   * — the card is capped to the window and is a flex column, and this list is
   * the only child allowed to grow (`flex: 1 1 auto` with `min-height: 0`), so
   * it gives way and the actions row cannot leave the screen at any item count
   * on any window. An inline `40vh` under that cap changed nothing except that
   * it was a second ceiling invisible from the stylesheet, which is the drift
   * the token rule exists to prevent; that rule's own comment at `.sheet__card`
   * asks for exactly this removal.
   */
  const itemList = document.createElement('ul');
  itemList.className = 'sheet__items';
  itemList.setAttribute('role', 'list');

  /** Said once under the list, and only when something in it wears the chip. */
  const riskNote = document.createElement('p');
  riskNote.className = 'sheet__note';
  riskNote.textContent = CONFIRM_REGENERATES_NOTE;
  riskNote.hidden = true;

  /**
   * How many rows are staying, in the tray's own words.
   *
   * ⚠️ `hidden` RATHER THAN AN EMPTY STRING. An empty element left in the
   * dialog is a blank line a screen-reader user still lands on, and this one
   * sits between the list and the figure that follows it.
   */
  const refusedLine = document.createElement('p');
  refusedLine.className = 'sheet__refused';
  refusedLine.hidden = true;

  const volumes = document.createElement('ul');
  volumes.className = 'sheet__volumes';

  const actions = document.createElement('div');
  actions.className = 'sheet__actions';

  const keepButton = document.createElement('button');
  keepButton.type = 'button';
  // ⚠️ THE SAFE BUTTON IS NOT `--primary`. `docs/design.md` allows at most one
  // primary per view and reserves the accent for selection; a filled accent
  // button here would make "keep" the loudest thing on a sheet whose subject is
  // the other button. It is the plain secondary tier and it wins by having
  // focus, not by having colour.
  keepButton.className = 'btn sheet__keep';
  keepButton.textContent = CONFIRM_KEEP;
  keepButton.addEventListener('click', () => close());

  const acceptButton = document.createElement('button');
  acceptButton.type = 'button';
  // ⚠️ LABEL COLOUR ONLY. `.btn--destructive` is the quiet tier wearing oxblood
  // ink and it hovers with the NEUTRAL wash; `docs/design.md` records that a red
  // fill would make the most consequential control the first thing the eye lands
  // on, and that the colour is never the only signal — the verb carries it.
  acceptButton.className = 'btn btn--destructive sheet__accept';
  acceptButton.addEventListener('click', () => {
    // ⚠️ CLOSED BEFORE THE WORK STARTS. The deletion is a JOB — it reports
    // progress and can take a while — and a modal left up over it would make a
    // running deletion look like a sheet that had stopped responding.
    //
    // ⚠️ WHICH IS WHY THE OUTCOME'S FOCUS TARGET IS NOT THIS FILE'S PROBLEM TO
    // SOLVE AND IS SOLVED ANYWAY. `close()` restores focus to whatever opened
    // the sheet — the collector's Delete button — and that button is disabled
    // the moment the deletion empties the tray, which drops focus to
    // `document.body`. `views/collector.ts` catches it: the strip's summary is
    // a `tabindex="-1"` target carrying the staged state in the spoken voice,
    // and a finished delete job lands focus there. It matters more than it
    // sounds, because `docs/accessibility.md` records the assertive
    // announcement — the other way a user would learn the outcome — as the
    // least dependable thing in the whole surface.
    close();
    deps.onAccept();
  });

  actions.append(keepButton, acceptButton);
  // Reading order: what is being asked, WHAT of, why some of it is staying, what
  // it comes to, where it lands, that it can be undone, and only then the two
  // answers. The list goes directly under the headline because it is the thing
  // the question is about — a figure the reader cannot yet attach to anything is
  // a number they have to hold while they scroll.
  card.append(headline, itemList, riskNote, refusedLine, body, volumes, recoverable, actions);
  scrim.append(card);

  // ⚠️ A CLICK ON THE SCRIM DOES NOT DISMISS, AND THAT IS DELIBERATE. A stray
  // click outside a destructive confirmation should not silently answer it,
  // even in the safe direction: the user would not know whether they had
  // cancelled or missed. Escape and the keep button are the two ways out, and
  // both are explicit. The scrim only swallows the click.
  scrim.addEventListener('click', (event: MouseEvent) => {
    if (event.target === scrim) event.stopPropagation();
  });

  // ⚠️ ESCAPE AND TAB ARE HANDLED HERE RATHER THAN THROUGH `lib/keymap.ts`.
  // The map resolves Escape against `{screen, previewOpen, atRoot}` and knows
  // nothing about a sheet, so it would answer "go up a level" while a modal was
  // open. `docs/accessibility.md` describes Escape as "undo the most recent
  // thing that put me here", and the most recent thing is this sheet. Extending
  // the map's context is proposed in this agent's report; until then the sheet
  // stops the event so the inspector's handler never sees it.
  scrim.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;

    // The focus trap. Two controls, so this is short — but it is written
    // generally because the volume list may grow focusable rows later.
    const stops = focusables(card);
    if (stops.length === 0) return;
    const first = stops[0] as HTMLElement;
    const last = stops[stops.length - 1] as HTMLElement;
    const active = document.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  });

  document.body.append(scrim);

  function close(): void {
    if (!open) return;
    open = false;
    scrim.hidden = true;
    // ⚠️ THE ROWS GO WITH IT, AND THE REASON IS THE PATHS RULE RATHER THAN
    // MEMORY. This list is the one surface in the app that draws display paths,
    // and `shared/ipc.ts` allows them here because somebody is being ASKED. Once
    // the asking is over the allowance is spent, and a hidden subtree still
    // holding a dozen of somebody's locations is a page anything running in it
    // can read. It is rebuilt from scratch on the next open, so nothing is lost.
    itemList.replaceChildren();
    // ⚠️ FOCUS GOES BACK WHERE IT CAME FROM. A modal that closes leaving focus
    // on `document.body` drops a keyboard user at the top of the page, and they
    // have to find their way back to the control they were using.
    restoreTo?.focus();
    restoreTo = null;
  }

  return {
    render(): void {
      // ⚠️ NOTHING. The sheet is driven by `open`/`close` rather than by state,
      // and that is the correct shape for it: a modal derived from the store
      // would re-open itself on the next notification after being dismissed,
      // because the collector still holds the same rows that opened it.
    },

    open(items: readonly Item[], totalBytes: number): void {
      if (open) return;
      const model = confirmModel(items, deps);
      // ⚠️ THE MOVABLE ROWS DECIDE WHETHER THERE IS A QUESTION AT ALL. A bin
      // holding nothing but refusals has nothing to confirm, and a sheet asking
      // to move zero items is a dialog whose accept button does nothing.
      const count = model.moving.length;
      if (count === 0) return;

      setText(headline, confirmHeadline(count));
      setText(bodySeen, confirmFrees(totalBytes, deps.formatBytes));
      setText(bodySaid, confirmBody(totalBytes, speakBytes));
      acceptButton.textContent = confirmAccept(count);

      itemList.replaceChildren();
      for (const row of model.rows) itemList.append(buildRow(row, deps.formatBytes));

      riskNote.hidden = !model.annotated;
      refusedLine.hidden = model.refused === 0;
      if (model.refused > 0) setText(refusedLine, trayRefused(model.refused));

      volumes.replaceChildren();
      for (const group of groupByVolume(items)) {
        const li = document.createElement('li');
        li.className = 'sheet__volume';
        li.textContent =
          group.volume === null
            ? CONFIRM_VOLUME_UNKNOWN
            : confirmVolumeLine(group.volume, group.count);
        volumes.append(li);
      }

      restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      open = true;
      scrim.hidden = false;
      // ⚠️ INITIAL FOCUS ON THE SAFE OUTCOME. Stated twice in this file because
      // it is the line most likely to be "tidied" into focusing the primary
      // action, which is the convention everywhere except here.
      keepButton.focus();
    },

    close,
    isOpen: () => open,
  };
}

/**
 * One row, built.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE PATH IS ON THE ROW, AND THIS SHEET IS WHY THE PATHS RULE HAS AN   │
 * │  EXCEPTION AT ALL. `shared/ipc.ts` allows a display path across in two    │
 * │  places and calls this one non-negotiable: "a confirmation that hides     │
 * │  what is about to be deleted is not one". It carries `.is-selectable`     │
 * │  because `base.css` sets `user-select: none` globally and keeps a short   │
 * │  allowlist — a path somebody is about to approve the deletion of, and     │
 * │  might want to paste somewhere first, belongs on it.                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE CHIP LEANS ON `.chip`, WHICH EXISTS, AND CARRIES A MODIFIER THAT DOES
 * NOT YET. The seat is the shared primitive; the amber is
 * `.sheet__risk--regenerates`, and the styles owner is asked in this agent's
 * report to paint it from the SAME `--warn` / `--warn-soft` pair as
 * `.inspector__badge--regenerates`. It is the same claim about the same node one
 * surface earlier, so a second amber would be a second vocabulary. It is
 * emphatically not `--destructive`: the rose is the button and the refusals, and
 * `renderer-styles.test.ts` pins exactly one `--tm-*` value to that colour.
 *
 * ⚠️ AND THE CHIP IS A WORD BEFORE IT IS A COLOUR. Unstyled — which is what
 * ships until the styles pass lands — the row still reads "regenerates" in
 * English. A treatment that carried the whole meaning would be one nobody
 * without the stylesheet, or without colour vision, could read at all.
 */
function buildRow(row: ConfirmRow, format: BytesFormatter): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'sheet__item';
  li.setAttribute('role', 'listitem');
  if (row.refusal !== null) li.classList.add('sheet__item--refused');

  const name = document.createElement('span');
  name.className = 'sheet__item-name';
  name.textContent = row.name;

  const size = document.createElement('span');
  size.className = 'sheet__item-size num';
  size.textContent = format(row.sizeBytes);

  li.append(name, size);

  const risk = row.risk === null ? null : RISK_LABELS[row.risk];
  if (risk !== null) {
    const chip = document.createElement('span');
    chip.className = 'chip sheet__risk sheet__risk--regenerates';
    chip.textContent = risk;
    li.append(chip);
  }

  const path = document.createElement('span');
  path.className = 'sheet__item-path is-selectable';
  path.textContent = row.displayPath;
  li.append(path);

  const refusal = row.refusal === null ? null : rowRefusal(row.refusal);
  if (refusal !== null) {
    // The sentence, not a greyed-out row. `docs/design.md`: "A refusal the user
    // can see beats one that does nothing" — and this is the last surface where
    // seeing it can still change what somebody does next.
    const reason = document.createElement('span');
    reason.className = 'sheet__item-reason';
    reason.textContent = refusal;
    li.append(reason);
  }

  // ⚠️ THE ROW'S ACCESSIBLE NAME CARRIES ALL FIVE FACTS, AND THE SIZE IN IT IS
  // THE SPOKEN ONE. `size` above prints `4.2 GB`; this string is only ever
  // heard, and `lib/speech.ts` makes that "4.2 gee bee". Same number, two
  // voices — the rule that file was written for.
  li.setAttribute(
    'aria-label',
    confirmRowSpoken(row.name, speakBytes(row.sizeBytes), row.displayPath, risk, refusal),
  );
  return li;
}
