/**
 * views/preview.ts — the app's own floating panel for one item.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS IS NOT QUICK LOOK, AND IT IS DELIBERATELY NOT QUICK LOOK.        │
 * │                                                                          │
 * │  Space is the platform's Quick Look chord, so the temptation is to hand  │
 * │  the path to the OS and let it draw. Two reasons not to, and the second  │
 * │  is the product one:                                                     │
 * │                                                                          │
 * │  · Quick Look answers "what does this look like". The question somebody  │
 * │    is asking here is "how big is this, really, and when did I last touch │
 * │    it" — because they are deciding whether to delete it. Quick Look      │
 * │    shows a thumbnail and none of that.                                   │
 * │  · It would need a path handed to a system service from a keystroke, on  │
 * │    the one screen where every other action addresses a node by id.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ APPARENT SIZE IS LABELLED APPARENT, EVERY TIME, WITHOUT EXCEPTION.  │
 * │                                                                          │
 * │  `docs/snapshot-format.md` records the measurement this rule comes from:  │
 * │  a sparse `Docker.raw` reports 1 TiB apparent against 106.8 GB           │
 * │  allocated. A panel that printed the larger number plainly would be      │
 * │  telling somebody they can reclaim ten times what is actually there —    │
 * │  on the exact screen where they are deciding whether to delete it.       │
 * │  `docs/scanner-contract.md` permits apparent size "only in per-file      │
 * │  detail, clearly labelled", and this panel is that detail.               │
 * │                                                                          │
 * │  The allocated figure keeps the plain, prominent slot, because it is the │
 * │  number the chart was drawn from and the number that comes back if the   │
 * │  file goes.                                                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND A FIELD THE LIVE READ COULD NOT ANSWER SAYS SO. `tree:details` reads
 * `apparentBytes` and `modifiedAt` with a live `lstat` and answers `null` when
 * it fails. This panel prints "unreadable" for those, never a substitute — the
 * allocated size standing in for an unknown apparent size would be a number
 * that looks measured and is not.
 */

import type { AppState } from '../store.js';
import { setText } from './dom.js';
import type { View } from './contracts.js';
import {
  PREVIEW_DIALOG,
  PREVIEW_LABELS,
  PREVIEW_UNREADABLE,
  previewKind,
} from '../lib/collector-copy.js';
import { speakBytes } from '../lib/speech.js';

type Details = NonNullable<AppState['details']>;

export type BytesFormatter = (bytes: number) => string;

/** The panel, as the inspector's Space key drives it. */
export interface PreviewPanel extends View {
  /**
   * @param knownName What the surface that opened it already calls this node —
   *   the inspector's row text, or the arc's name. Optional, because a caller
   *   that does not have one still gets a named dialog: see `PREVIEW_DIALOG` in
   *   `lib/collector-copy.ts` and the box in the body of this file.
   */
  open(nodeId: number, knownName?: string): void;
  close(): void;
  /** What makes Escape's ordered chain resolvable. See `lib/keymap.ts`. */
  isOpen(): boolean;
}

export interface PreviewDeps {
  formatBytes: BytesFormatter;
  /**
   * Build a `driveshark-icon://` URL.
   *
   * ⚠️ INJECTED RATHER THAN IMPORTED FROM `shared/icons.ts`, on the `hitTest`
   * precedent in `views/contracts.ts`. A view that can reach into `shared/`
   * is a view that can be handed a channel name, and the seam costs one
   * argument. Main owns the one adapter.
   */
  iconSrc?: (nodeId: number, px: number) => string;
  /**
   * Ask main for this node's details.
   *
   * The panel renders from `state.details`, which main fills — a view does not
   * do IPC (`views/contracts.ts`). Absent until main wires it, in which case the
   * panel shows whatever the store already had.
   */
  requestDetails?: (nodeId: number) => void;
  /**
   * How long to wait for details before saying so.
   *
   * ⚠️ A TIMEOUT IS NOT THE SIGNAL ANYBODY WANTS, AND IT IS THE ONLY ONE THIS
   * VIEW HAS. `tree:details` either fills `state.details` or it does not; a
   * failure produces no state at all, so from in here a request that failed and
   * a request that has not answered yet are the same absence. Waiting forever is
   * what this panel used to do — `render` returned early on a mismatched
   * `details` and never came back — and a dialog that is permanently blank is
   * the worst of the three outcomes. A store field saying the read failed is the
   * right fix and it is proposed in this agent's report; until it exists, this
   * says "unreadable" rather than nothing, which is the same answer the panel
   * already gives for a field the live `lstat` could not read.
   */
  detailsTimeoutMs?: number;
  /** Injected so the wait is testable without sleeping. */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** Long enough for a local `lstat` several times over, short enough to be a wait. */
const DETAILS_TIMEOUT_MS = 4000;

/**
 * How large an icon to ask for.
 *
 * From `ICON_SIZES`'s allowlist — an unbounded size would let main render and
 * cache thousands of distinct renderings of every icon
 * (`app-ipc-contract.test.ts` pins the allowlist). 128 is the largest, and this
 * is the one surface big enough to want it.
 */
const ICON_PX = 128;

/**
 * The item count line, or `null` when there is nothing to say.
 *
 * ⚠️ A FILE HAS NO ITEM COUNT AND MUST NOT BE GIVEN ONE. `NodeDetails.childCount`
 * is documented as "`0` for a file", so printing "0 items" against a file would
 * be technically true and read as a folder that is empty — which is a different
 * thing from a file, on a panel whose job is telling them apart.
 */
export function itemCountLine(details: Pick<Details, 'isDirectory' | 'childCount' | 'descendants'>): string | null {
  if (!details.isDirectory) return null;
  // `descendants` is everything beneath it; `childCount` is what is directly
  // inside. The panel shows both because "12 things in here, 40,000 underneath"
  // is the sentence that explains a folder somebody is surprised by.
  return details.childCount === details.descendants
    ? `${details.childCount}`
    : `${details.childCount} (${details.descendants} in total)`;
}

/**
 * The modified date, as a person reads it.
 *
 * ⚠️ `null` BECOMES "unreadable" RATHER THAN A BLANK OR AN EPOCH. A blank row
 * reads as a bug and `1970` reads as a fact.
 */
export function modifiedLine(iso: string | null): string {
  if (iso === null) return PREVIEW_UNREADABLE;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return PREVIEW_UNREADABLE;
  // The user's own locale and their own timezone: this is a date about their
  // file on their machine, and an ISO string is a format for machines.
  return when.toLocaleString();
}

export function createPreviewPanel(deps: PreviewDeps): PreviewPanel {
  let open = false;
  let nodeId = -1;
  let restoreTo: HTMLElement | null = null;

  const startTimer = deps.setTimer ?? ((fn: () => void, ms: number): unknown => setTimeout(fn, ms));
  const stopTimer =
    deps.clearTimer ??
    ((handle: unknown): void => {
      clearTimeout(handle as ReturnType<typeof setTimeout>);
    });
  let waiting: unknown = null;

  const panel = document.createElement('div');
  panel.className = 'preview';
  // See `views/confirm.ts`'s header for why this is fixed and portalled rather
  // than positioned by the stylesheet: `body` is a grid, and `.chart-well` sets
  // `isolation: isolate` so nothing inside it can rise above a root layer.
  panel.style.position = 'fixed';
  panel.style.zIndex = 'var(--z-popover, 20)';
  panel.hidden = true;
  // ⚠️ A DIALOG, BUT NOT A MODAL. `aria-modal` is deliberately absent: the
  // preview floats over a chart the user may keep reading, and claiming
  // modality would tell a screen reader the rest of the window is inert when it
  // is not. Focus is still trapped while it is up — see the keydown handler —
  // because Tab escaping into a chart behind an open panel is how a keyboard
  // user loses track of where they are.
  panel.setAttribute('role', 'dialog');

  const icon = document.createElement('img');
  icon.className = 'preview__icon';
  // The icon is decoration beside a name that is already text. Announcing it
  // would make a screen reader read the filename twice.
  icon.setAttribute('alt', '');
  icon.width = ICON_PX;
  icon.height = ICON_PX;

  const name = document.createElement('h2');
  name.className = 'preview__name';
  const nameId = 'preview-name';
  name.id = nameId;
  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ TWO NAMING MECHANISMS, AND THE DIALOG IS NEVER WITHOUT ONE.           │
  // │                                                                          │
  // │  This used to be `aria-labelledby` alone, pointing at an `<h2>` that was │
  // │  EMPTY until a details round trip came back. So the dialog announced      │
  // │  itself as an unnamed dialog at the one moment a user most needs to know │
  // │  what has just opened — and if the request never answered, permanently.  │
  // │                                                                          │
  // │  The fix is not to fill the heading with a placeholder, which would show │
  // │  a wrong word on screen. It is:                                          │
  // │                                                                          │
  // │   · `aria-label` names WHAT THIS IS ("Item details"), always present and │
  // │     never wrong;                                                         │
  // │   · `aria-labelledby` is attached ONLY while the heading has text, and   │
  // │     it wins over `aria-label` when it is.                                │
  // │                                                                          │
  // │  Attaching it conditionally rather than leaving it on an empty element   │
  // │  is deliberate: an `aria-labelledby` that resolves to an empty string is │
  // │  meant to fall back to `aria-label`, and "meant to" is not a thing to    │
  // │  rest a dialog's name on across three screen readers.                    │
  // │                                                                          │
  // │  In practice the heading is filled on the same tick the panel opens,     │
  // │  because the inspector passes the row's name it already has.             │
  // └───────────────────────────────────────────────────────────────────────────┘
  panel.setAttribute('aria-label', PREVIEW_DIALOG);

  const facts = document.createElement('dl');
  facts.className = 'preview__facts';

  const kindRow = factRow(facts, PREVIEW_LABELS.kind);
  const sizeRow = factRow(facts, PREVIEW_LABELS.size);
  const apparentRow = factRow(facts, PREVIEW_LABELS.apparent);
  const itemsRow = factRow(facts, PREVIEW_LABELS.items);
  const modifiedRow = factRow(facts, PREVIEW_LABELS.modified);

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'icon-btn preview__close';
  closeButton.textContent = PREVIEW_LABELS.close;
  closeButton.setAttribute('aria-label', PREVIEW_LABELS.close);
  closeButton.addEventListener('click', () => close());

  panel.append(closeButton, icon, name, facts);

  panel.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'Escape') {
      // ⚠️ THE FIRST BRANCH OF THE ORDERED ESCAPE, HANDLED HERE. `lib/keymap.ts`
      // already resolves Escape to `close-preview` when `previewOpen` is true —
      // the map is complete and correct. This handler exists because the panel
      // holds focus while it is up, so the inspector's keydown listener never
      // fires. Stopping the event keeps exactly one thing from happening per
      // keypress.
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    // Only the close button is focusable, so the trap is a single stop. Written
    // as a loop anyway because the panel will grow controls.
    const stops = [...panel.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    if (stops.length === 0) return;
    event.preventDefault();
    const index = stops.indexOf(document.activeElement as HTMLElement);
    const next = event.shiftKey ? index - 1 : index + 1;
    const wrapped = ((next % stops.length) + stops.length) % stops.length;
    stops[wrapped]?.focus();
  });

  document.body.append(panel);

  function close(): void {
    if (!open) return;
    open = false;
    nodeId = -1;
    disarm();
    panel.hidden = true;
    restoreTo?.focus();
    restoreTo = null;
  }

  /**
   * Write the heading, and keep the naming mechanism honest about whether there
   * is one. See the box beside `aria-label` above.
   */
  function setName(text: string): void {
    setText(name, text);
    if (text.trim() === '') panel.removeAttribute('aria-labelledby');
    else panel.setAttribute('aria-labelledby', nameId);
  }

  /**
   * Nothing is claimed yet.
   *
   * ⚠️ THIS ALSO FIXES A STALE-NUMBER BUG SITTING BESIDE THE NAMING ONE. The
   * fact rows kept whatever the LAST node put in them until new details landed,
   * so opening the panel on a second file showed the first file's size under the
   * second file's name — the very thing this file's `render` guard exists to
   * prevent, arriving through the open path instead.
   */
  function clearFacts(): void {
    setFact(kindRow, '');
    setFact(sizeRow, '');
    setFact(modifiedRow, '');
    apparentRow.cell.parentElement?.toggleAttribute('hidden', true);
    itemsRow.cell.parentElement?.toggleAttribute('hidden', true);
  }

  /**
   * The details never came.
   *
   * The same word the panel already uses for a field the live `lstat` could not
   * read, for the same reason: a blank row reads as a bug, and a number that was
   * never measured must not be substituted for one that was.
   */
  function markUnreadable(): void {
    setFact(kindRow, PREVIEW_UNREADABLE);
    setFact(sizeRow, PREVIEW_UNREADABLE);
    setFact(modifiedRow, PREVIEW_UNREADABLE);
  }

  function arm(forNode: number): void {
    disarm();
    waiting = startTimer(() => {
      waiting = null;
      // Still the same panel, still the same node. A close or a re-open in the
      // meantime means this answer is about something nobody is looking at.
      if (!open || nodeId !== forNode) return;
      markUnreadable();
    }, deps.detailsTimeoutMs ?? DETAILS_TIMEOUT_MS);
  }

  function disarm(): void {
    if (waiting !== null) stopTimer(waiting);
    waiting = null;
  }

  return {
    render(state: Readonly<AppState>): void {
      if (!open) return;

      // ⚠️ THE PANEL ONLY DRAWS DETAILS THAT ARE ABOUT ITS OWN NODE. `state.details`
      // answers for whichever node was last asked about, and the inspector asks
      // about the settled node too — so rendering it unconditionally would put
      // one file's size under another file's name. The same rule the inspector
      // applies to its path line.
      const details = state.details;
      if (details === null || details.nodeId !== nodeId) return;
      write(details);
    },

    open(id: number, knownName?: string): void {
      if (id < 0) return;
      nodeId = id;
      restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      open = true;
      panel.hidden = false;

      // ⚠️ NAMED AND CLEARED BEFORE ANYTHING IS ASKED FOR. The caller's name is
      // the one the user has just been reading in the tree; it is refined to
      // `details.name` when the round trip lands, which is normally the same
      // string. Naming it late is the bug — naming it twice is free.
      clearFacts();
      setName(knownName ?? '');

      if (deps.iconSrc !== undefined) icon.src = deps.iconSrc(id, ICON_PX);
      deps.requestDetails?.(id);
      arm(id);
      closeButton.focus();
    },

    close,
    isOpen: () => open,
  };

  function write(details: Details): void {
    // The answer arrived, so nothing is going to be marked unreadable.
    disarm();
    setName(details.name);
    setFact(kindRow, previewKind(details.isDirectory));
    // ⚠️ COMPACT ON SCREEN, SPOKEN IN THE TREE. This is the panel somebody reads
    // while deciding whether to delete something, so the size is the sentence
    // that matters most on it — and `106.8 GB` read aloud is "106.8 gee bee".
    setText(sizeRow.seen, deps.formatBytes(details.sizeBytes));
    setText(sizeRow.said, speakBytes(details.sizeBytes));

    // ⚠️ THE APPARENT ROW IS HIDDEN WHEN THERE IS NOTHING TO SAY, NOT SET TO
    // THE ALLOCATED FIGURE. `NodeDetails.apparentBytes` is `null` both when the
    // two agree — main suppresses it so the panel does not print one number
    // twice — and when the live read failed. The first deserves silence and the
    // second deserves a word, and the panel cannot tell them apart from this
    // field alone, so it says the honest thing for both: nothing claimed.
    const apparent = details.apparentBytes;
    apparentRow.cell.parentElement?.toggleAttribute('hidden', apparent === null);
    if (apparent !== null) {
      setText(apparentRow.seen, deps.formatBytes(apparent));
      setText(apparentRow.said, speakBytes(apparent));
    }

    const items = itemCountLine(details);
    itemsRow.cell.parentElement?.toggleAttribute('hidden', items === null);
    if (items !== null) setFact(itemsRow, items);

    setFact(modifiedRow, modifiedLine(details.modifiedAt));
  }
}

/**
 * One label/value pair.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE VALUE CELL HOLDS TWO SPANS, AND THE PAIR IS HOW A BYTE COUNT GETS │
 * │  READ AS WORDS WITHOUT THE PANEL GROWING WIDER.                          │
 * │                                                                          │
 * │  The obvious spelling is `aria-label` on the `<dd>`. It was not chosen    │
 * │  because a `dd` maps to the `definition` role, `dl`/`dt`/`dd` mappings    │
 * │  are the least consistently implemented part of HTML-AAM, and the failure │
 * │  mode is silent: the attribute is present, an automated check passes, and │
 * │  nothing is announced. `views/inspector.ts` had exactly that bug on its   │
 * │  two summary rows, which is what makes this a known trap rather than a    │
 * │  hypothetical one.                                                        │
 * │                                                                          │
 * │  A visible span marked `aria-hidden` plus a `.sr-only` twin needs no role │
 * │  mapping to be right — it is text in the accessibility tree either way.   │
 * │  `views/breadcrumb.ts` already uses `.sr-only` this way.                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
interface Fact {
  /** The `<dd>`. Its `parentElement` is the row, which is what gets hidden. */
  readonly cell: HTMLElement;
  /** What the eye reads: compact, tabular, one line. */
  readonly seen: HTMLElement;
  /** What the ear gets. Different from `seen` wherever bytes are involved. */
  readonly said: HTMLElement;
}

function factRow(parent: HTMLElement, label: string): Fact {
  const row = document.createElement('div');
  row.className = 'preview__row';
  const dt = document.createElement('dt');
  dt.className = 'section-label';
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.className = 'num';
  const seen = document.createElement('span');
  seen.setAttribute('aria-hidden', 'true');
  const said = document.createElement('span');
  said.className = 'sr-only';
  dd.append(seen, said);
  row.append(dt, dd);
  parent.append(row);
  return { cell: dd, seen, said };
}

/** A value that reads the same either way — a kind, a date, a count. */
function setFact(fact: Fact, text: string): void {
  setText(fact.seen, text);
  setText(fact.said, text);
}
