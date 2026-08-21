/**
 * renderer-collector-copy.test.ts — the deletion surface's words, and the pure
 * decisions the four Phase 3 views rest on.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ TWO THINGS IN ONE FILE, AND THE SECOND IS HERE BECAUSE THERE IS NO   │
 * │  DOM IN THIS SUITE.                                                      │
 * │                                                                          │
 * │  `vitest.config.ts` sets no environment, so there is no jsdom and no     │
 * │  layout engine. `renderer-chart.test.ts` records the consequence as a    │
 * │  constraint on the CODE rather than on the test: "anything that needed a │
 * │  `document` to be tested would be something that had swallowed a         │
 * │  decision into a side effect". So the four views push their judgement    │
 * │  into exported pure functions — which item is enabled, which volume a    │
 * │  group belongs to, whether the strip is visible — and those are what is  │
 * │  asserted here. The DOM assembly is not covered, and is verified by      │
 * │  launching instead.                                                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * The copy half ports `renderer-copy.test.ts`'s devices deliberately, because
 * they are what make a copy test more than a spelling exam: a longhand union
 * list that CANNOT silently grow, an `Exactly<>` identity check in both
 * directions, distinctness assertions, vacuity floors, and a register split
 * between a sentence and a label.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { regenerates } from '@driveshark/engine';
import {
  CONFIRM_KEEP,
  CONFIRM_RECOVERABLE,
  CONFIRM_REGENERATES_NOTE,
  CONFIRM_VOLUME_UNKNOWN,
  MENU_EXPAND_NOTE,
  MENU_LABELS,
  PREVIEW_LABELS,
  PREVIEW_UNREADABLE,
  RISK_LABELS,
  STALE_ACTION,
  STALE_NOTICE,
  TRAY_EMPTY,
  TRAY_EMPTY_SPOKEN,
  TRAY_LABELS,
  TRAY_TITLE,
  confirmAccept,
  confirmBody,
  confirmFrees,
  confirmHeadline,
  confirmRowSpoken,
  confirmVolumeLine,
  deletionOutcome,
  previewKind,
  removeButtonName,
  rowRefusal,
  stateLabel,
  trayCount,
  trayOverflow,
  trayRefused,
  type RowRefusal,
  type RowState,
} from '../src/renderer/lib/collector-copy.js';
import { ANNOUNCE } from '../src/renderer/lib/scan-copy.js';
import { PANEL, speakBytes } from '../src/renderer/lib/speech.js';
import {
  MAX_CHIPS,
  chipSplit,
  deletableItems,
  readDraggedNode,
  shouldShowStrip,
} from '../src/renderer/views/collector.js';
import { confirmModel, groupByVolume } from '../src/renderer/views/confirm.js';
import { itemCountLine, modifiedLine } from '../src/renderer/views/preview.js';
import {
  clampToViewport,
  menuItemsFor,
  subjectForArc,
} from '../src/renderer/views/context-menu.js';
import type { CollectorItem, CollectorItemState, RefusalKind } from '../src/shared/ipc.js';
import type { AppState } from '../src/renderer/store.js';

/**
 * Where this file sits, for the handful of assertions that read a VIEW as text.
 *
 * ⚠️ SOURCE TESTS, AND THEY ARE THE SAME BARGAIN THE HEADER MAKES. There is no
 * jsdom in this suite, so a claim about which class a button wears or which
 * guard its handler runs cannot be asserted by mounting it. The question is what
 * the FILE says, and a string match answers it without a second rendering
 * engine's opinion — `renderer-chrome.test.ts` and
 * `renderer-element-contract.test.ts` both make the same trade.
 */
const here = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// The union identity checks
// ---------------------------------------------------------------------------

/**
 * Every refusal a row can wear, LONGHAND.
 *
 * ⚠️ WRITTEN OUT RATHER THAN DERIVED FROM THE UNION, AND THAT IS THE POINT. A
 * list built from the type would silently grow with it and go on passing, which
 * is the opposite of what an exhaustiveness test is for. The `Exactly<>` check
 * below is what makes the longhand list a red gate instead of a stale comment.
 */
const REFUSALS = [
  'volume-root',
  'mount-point',
  'system-path',
  'home-itself',
  'home-standard-folder',
  'trash',
  'protected',
  'immutable',
  'no-longer-there',
  'inside-another-item',
] as const;

const STATES = [
  'pending',
  'running',
  'trashed',
  'skipped-changed',
  'gone',
  'refused',
  'failed',
] as const;

type Exactly<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/**
 * ⚠️ FOUR COMPILE-TIME ASSERTIONS, AND THEY FAIL THE GATE RATHER THAN A TEST.
 *
 * The first two pin the longhand arrays to their unions. The second two pin the
 * VIEW-side unions to the IPC contract's — `lib/collector-copy.ts` re-declares
 * them rather than importing `shared/ipc.ts`, because `views/contracts.ts`
 * forbids a view reaching the contract, and a re-declaration that drifts is
 * exactly the failure that trade buys. A test can import both, so this is where
 * the two are held together.
 */
const _refusalsMatch: Exactly<RowRefusal, (typeof REFUSALS)[number]> = true;
const _statesMatch: Exactly<RowState, (typeof STATES)[number]> = true;
const _refusalMatchesWire: Exactly<RowRefusal, RefusalKind> = true;
const _stateMatchesWire: Exactly<RowState, CollectorItemState> = true;
void _refusalsMatch;
void _statesMatch;
void _refusalMatchesWire;
void _stateMatchesWire;

// ---------------------------------------------------------------------------
// The voice rules, ported
// ---------------------------------------------------------------------------

const PROPER_NOUNS: readonly RegExp[] = [/Full Disk Access/g, /System Settings/g];

const BANNED: readonly { pattern: RegExp; why: string }[] = [
  { pattern: /\bIPC\b/, why: 'transport vocabulary' },
  { pattern: /\bhandler\b/i, why: 'an internal module boundary' },
  { pattern: /\bundefined\b/i, why: 'a JavaScript value, not a thing that happened' },
  { pattern: /\bnull\b/i, why: 'the same' },
  { pattern: /\bNaN\b/, why: 'the same' },
  { pattern: /error occurred/i, why: 'says nothing; name what did not happen' },
  { pattern: /\bPhase \d/, why: "the project's internal roadmap" },
  { pattern: /\brenderer\b/i, why: 'one half of this app talking about itself' },
  { pattern: /\bmain process\b/i, why: 'the other half' },
  { pattern: /\bcallback\b|\bpayload\b|\bchannel\b/i, why: 'wiring vocabulary' },
  { pattern: /\bnode ?id\b/i, why: 'an internal identity the user never sees' },
  { pattern: /\binode\b/i, why: 'a filesystem implementation detail' },
  {
    pattern: /\/(?:System|Users|Volumes|private|Applications)\//,
    why: 'an absolute path; the paths rule has no "but it is only an example" clause',
  },
];

type Register = 'sentence' | 'label';

function isSentence(text: string): boolean {
  if (!/^[A-Z]/.test(text)) return false;
  return (text.match(/[A-Za-z]{2,}/g) ?? []).length >= 4;
}

function titleCased(text: string): boolean {
  let stripped = text;
  for (const noun of PROPER_NOUNS) stripped = stripped.replace(noun, 'x');
  return /\b[A-Z][a-z]+ [A-Z][a-z]+ [A-Z][a-z]+/.test(stripped);
}

function faults(text: string, register: Register = 'sentence'): string[] {
  const broken: string[] = [];
  for (const { pattern, why } of BANNED) {
    if (pattern.test(text)) broken.push(`banned vocabulary (${why})`);
  }
  if (/!/.test(text)) broken.push('an exclamation mark');
  if (/\p{Extended_Pictographic}/u.test(text)) broken.push('an emoji');
  if (titleCased(text)) broken.push('Title Case');
  if (register === 'sentence' && isSentence(text) && !/[.…?]$/.test(text)) {
    broken.push('a sentence with no full stop');
  }
  // ⚠️ A LABEL WITH A FULL STOP IS ALSO WRONG, and this half is not in the
  // ported version. Screen readers read the punctuation as a pause, and no
  // control on this platform is named with one.
  if (register === 'label' && /\.$/.test(text)) broken.push('a label with a full stop');
  return broken;
}

const format = (bytes: number): string => `${bytes} B`;

/** Everything this module composes, at the register it is read in. */
function everything(): { text: string; register: Register; from: string }[] {
  const out: { text: string; register: Register; from: string }[] = [];
  const sentence = (from: string, text: string): void => {
    out.push({ text, register: 'sentence', from });
  };
  const label = (from: string, text: string): void => {
    out.push({ text, register: 'label', from });
  };

  for (const kind of REFUSALS) sentence(`rowRefusal(${kind})`, rowRefusal(kind));
  for (const state of STATES) label(`stateLabel(${state})`, stateLabel(state));

  for (const count of [1, 2, 17]) {
    sentence(`confirmHeadline(${count})`, confirmHeadline(count));
    label(`confirmAccept(${count})`, confirmAccept(count));
    label(`trayCount(${count})`, trayCount(count));
    label(`trayRefused(${count})`, trayRefused(count));
    label(`trayOverflow(${count})`, trayOverflow(count));
    label(`confirmVolumeLine(${count})`, confirmVolumeLine('Backup', count));
  }
  sentence('confirmBody', confirmBody(4096, format));
  label('confirmFrees', confirmFrees(4096, format));
  sentence('CONFIRM_RECOVERABLE', CONFIRM_RECOVERABLE);
  sentence('CONFIRM_REGENERATES_NOTE', CONFIRM_REGENERATES_NOTE);
  sentence('CONFIRM_VOLUME_UNKNOWN', CONFIRM_VOLUME_UNKNOWN);
  label('CONFIRM_KEEP', CONFIRM_KEEP);
  for (const [key, text] of Object.entries(RISK_LABELS)) label(`RISK_LABELS.${key}`, text);
  // Both halves of the row's spoken name: the plain one and the one carrying a
  // refusal, because the second is the sentence a screen reader hears instead
  // of a row it can see is dimmed.
  sentence(
    'confirmRowSpoken',
    confirmRowSpoken('one.bin', '4.2 gee bee', '~/one.bin', null, null),
  );
  sentence(
    'confirmRowSpoken(refused)',
    confirmRowSpoken(
      'one.bin',
      '4.2 gee bee',
      '~/one.bin',
      RISK_LABELS.regenerates,
      rowRefusal('immutable'),
    ),
  );
  // ⚠️ THE EMPTY STATE IS TWO STRINGS AT TWO REGISTERS, WHICH IS THE POINT OF
  // SWEEPING BOTH. The printed one is a clause in a 40px line, so a full stop on
  // it would be read as a pause by a screen reader that is not even meant to be
  // reading it; the spoken one is the whole of what somebody landing on the
  // region gets, so it is judged as the sentence it is.
  label('TRAY_EMPTY', TRAY_EMPTY);
  sentence('TRAY_EMPTY_SPOKEN', TRAY_EMPTY_SPOKEN);
  for (const [key, text] of Object.entries(TRAY_LABELS)) label(`TRAY_LABELS.${key}`, text);
  for (const [key, text] of Object.entries(MENU_LABELS)) label(`MENU_LABELS.${key}`, text);
  for (const [key, text] of Object.entries(PREVIEW_LABELS)) label(`PREVIEW_LABELS.${key}`, text);
  sentence('MENU_EXPAND_NOTE', MENU_EXPAND_NOTE);
  label('PREVIEW_UNREADABLE', PREVIEW_UNREADABLE);
  label('previewKind(true)', previewKind(true));
  label('previewKind(false)', previewKind(false));
  label('removeButtonName', removeButtonName('holiday.jpg'));
  sentence('STALE_NOTICE', STALE_NOTICE);
  label('STALE_ACTION', STALE_ACTION);

  const counts = [0, 1, 3];
  for (const trashed of counts) {
    for (const other of counts) {
      sentence(
        `deletionOutcome(${trashed},${other})`,
        deletionOutcome({
          trashed,
          skippedChanged: other,
          gone: other,
          refused: other,
          failed: other,
        }),
      );
    }
  }
  return out;
}

describe('the deletion surface speaks to a reader', () => {
  it('says a meaningful number of things, so an empty sweep fails loudly', () => {
    // ⚠️ THE GUARD ON THE GUARD. A composer that quietly stopped returning
    // anything would make every assertion below pass over an empty list, which
    // is indistinguishable from a module that is behaving.
    expect(everything().length).toBeGreaterThan(50);
  });

  it('holds every rule over every composed string', () => {
    const broken = everything()
      .flatMap(({ text, register, from }) =>
        faults(text, register).map((fault) => `${from} — ${fault}\n      ${text}`),
      );
    expect(
      broken,
      `Copy that breaks docs/design.md's voice reached the deletion surface:\n  ${broken.join('\n  ')}\n`,
    ).toEqual([]);
  });

  it('never says nothing', () => {
    for (const { text, from } of everything()) {
      expect(text.trim().length, `${from} is empty`).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// The vocabularies stay apart
// ---------------------------------------------------------------------------

describe('three vocabularies, deliberately disjoint', () => {
  it('gives every refusal kind a distinct sentence', () => {
    // ⚠️ DISTINCT, so a user cannot get the same sentence for two different
    // reasons and conclude the app is guessing.
    const sentences = REFUSALS.map((kind) => rowRefusal(kind));
    expect(new Set(sentences).size).toBe(REFUSALS.length);
  });

  it('gives every item state a distinct label', () => {
    const labels = STATES.map((state) => stateLabel(state));
    expect(new Set(labels).size).toBe(STATES.length);
  });

  it('keeps state names out of the refusal vocabulary', () => {
    // One word meaning two things in two places is how a user gets a sentence
    // about a volume root when their file merely changed.
    const collisions = (STATES as readonly string[]).filter((state) =>
      (REFUSALS as readonly string[]).includes(state),
    );
    expect(collisions).toEqual([]);
  });

  it('says something with content for every refusal, not a placeholder', () => {
    // Asserted as a CLAIM rather than a phrasing, so the copy can be reworded
    // without this becoming a spelling exam.
    for (const kind of REFUSALS) {
      expect(rowRefusal(kind).length, kind).toBeGreaterThan(30);
    }
  });

  it('distinguishes a refusal from a failure, because they are different facts', () => {
    // ⚠️ "WE WOULD NOT" AND "WE COULD NOT" ARE NOT THE SAME SENTENCE. Collapsing
    // them hides whether a rule stopped the deletion or something broke.
    expect(stateLabel('refused')).not.toBe(stateLabel('failed'));
  });
});

// ---------------------------------------------------------------------------
// The announcement counts what actually happened
// ---------------------------------------------------------------------------

describe('the assertive deletion announcement', () => {
  const none = { trashed: 0, skippedChanged: 0, gone: 0, refused: 0, failed: 0 };

  it('counts only what reached the Trash as removed', () => {
    // ⚠️ THE ARITHMETIC THAT MATTERS. A file that was already gone, refused, or
    // that failed did not reach the Trash, and counting any of them into the
    // headline would be the app claiming a write it did not make.
    const line = deletionOutcome({ ...none, trashed: 2, gone: 5, refused: 3 });
    expect(line).toContain('Moved 2 items to the Trash.');
    expect(line).not.toContain('10');
    expect(line).not.toContain('Moved 5');
  });

  it('says nothing was moved rather than moving zero items', () => {
    expect(deletionOutcome({ ...none, refused: 1 })).toContain('Nothing was moved to the Trash.');
  });

  it('reports a mixed outcome instead of an unqualified success', () => {
    // The case a two-string vocabulary cannot express, and the reason this
    // function exists rather than `scan-copy.ts`'s pair.
    const line = deletionOutcome({ ...none, trashed: 3, skippedChanged: 2 });
    expect(line).toContain('Moved 3 items to the Trash.');
    expect(line).toContain('2 had changed and were left alone');
  });

  it('joins several caveats without a dangling conjunction', () => {
    const line = deletionOutcome({ ...none, trashed: 1, gone: 1, refused: 1, failed: 1 });
    expect(line).not.toMatch(/\band\s*\./);
    expect(line).not.toMatch(/,\s*\./);
    expect(line.split(' and ')).toHaveLength(2);
  });

  it('is a single sentence when nothing needs qualifying', () => {
    expect(deletionOutcome({ ...none, trashed: 4 })).toBe('Moved 4 items to the Trash.');
  });

  it('uses the singular for exactly one', () => {
    expect(deletionOutcome({ ...none, trashed: 1 })).toBe('Moved 1 item to the Trash.');
    expect(confirmHeadline(1)).toContain('1 item ');
    expect(trayCount(1)).toBe('1 item');
  });
});

// ---------------------------------------------------------------------------
// The bin, once it had a name
// ---------------------------------------------------------------------------

describe('the bin says what it is', () => {
  it('is called Bin, in one string that is printed AND spoken', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ DESIGN-REVIEW FINDING 11, IN ONE ASSERTION. "Add to bin" was the   │
    // │  loudest thing in the window while the bin itself was invisible: a     │
    // │  strip that hid whenever it was empty, labelled only by a count. So    │
    // │  the product"s primary loop had somewhere to START and nowhere to BE.  │
    // │                                                                      │
    // │  ⚠️ AND ONE STRING FOR BOTH AUDIENCES. `views/collector.ts` uses this  │
    // │  for the visible label and for the region"s `aria-label`, which used   │
    // │  to be a literal reading "Staged for removal" — a name a Voice Control │
    // │  user could not say out loud because nothing on screen carried it.     │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(TRAY_TITLE).toBe('Bin');
    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'collector.ts'),
      'utf8',
    );
    expect(view).toContain("tray.setAttribute('aria-label', TRAY_TITLE)");
    expect(view).toContain('title.textContent = TRAY_TITLE');
    // ⚠️ THE COMMENT THAT QUOTES THE OLD LITERAL IS NOT A VIOLATION OF IT —
    // `renderer-element-contract.test.ts` makes the same point about prose that
    // documents a rule. So the assertion is about the CALL, not about the file.
    expect(view).not.toMatch(/setAttribute\('aria-label', 'Staged for removal'\)/);

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ AND THE STRING WAS RIGHT WHILE THE SCREEN SAID `BIN`, WHICH IS    │
    // │  WHY THIS CLAUSE IS HERE AND NOT IN A STYLES FILE.                     │
    // │                                                                       │
    // │  `TRAY_TITLE` has been `'Bin'` since finding 11 and the build printed  │
    // │  `BIN` for the whole branch — `.section-label` states                  │
    // │  `text-transform: uppercase` in base.css, so the shouting came from a  │
    // │  class the element wore for its SIZE. Every assertion about this word  │
    // │  passed the entire time (`Visual target.dc.html` pin 21 filed it as a  │
    // │  divergence), which is Gotcha 17 in one word: nothing pinned what the  │
    // │  element would actually be transformed into.                           │
    // │                                                                       │
    // │  The class is asserted rather than the rendered case because this      │
    // │  suite has no DOM and no cascade. `renderer-styles.test.ts` owns the   │
    // │  other half — that `.collector__title` mints no `text-transform` of    │
    // │  its own — and neither half is sufficient alone.                        │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(view).toContain("title.className = 'collector__title'");
    expect(view).not.toMatch(/title\.className\s*=\s*'[^']*section-label/);
  });

  it('counts without restating what the name already says', () => {
    // It read `3 items staged`, because nothing else on the strip carried the
    // meaning. `Bin · 3 items · 18.4 GB` says it once.
    expect(trayCount(3)).toBe('3 items');
    expect(trayCount(1)).toBe('1 item');
    expect(trayCount(0)).toBe('0 items');
    for (const n of [0, 1, 3, 17]) expect(trayCount(n)).not.toContain('staged');
  });

  it('names the control after what pressing it does, which is not deleting', () => {
    // ⚠️ THE RETIRED ARGUMENT, KEPT: "the ellipsis is the platform"s promise
    // that a confirmation follows". True, and it was the whole of what the label
    // could say about a button that deletes nothing — `views/collector.ts` has
    // spent a box explaining that mismatch since it was written. `Review` names
    // the outcome, which is the standard `confirmAccept` is held to one surface
    // later; the destructive word stays where the destruction is.
    expect(TRAY_LABELS.review).toBe('Review');
    expect(Object.values(TRAY_LABELS)).not.toContain('Delete…');
    for (const label of Object.values(TRAY_LABELS)) expect(label).not.toMatch(/…$/);
  });

  it('reaches the confirm sheet by exactly the path the old control did', () => {
    // ⚠️ THE HALF THAT MUST NOT HAVE CHANGED. This was a copy and identity
    // defect; treating it as a behavioural one is how a re-front becomes a
    // regression. Same guard (`deletableItems(...).length === 0`), same sheet,
    // same two arguments — including the rule that EVERY staged row crosses,
    // not only the deletable ones, because the sheet is the only surface that
    // enumerates them.
    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'collector.ts'),
      'utf8',
    );
    expect(view).toContain('reviewButton.textContent = TRAY_LABELS.review');
    expect(view).toContain('if (deletableItems(items).length === 0) return;');
    expect(view).toContain("deps.openConfirm(items, current?.collector.totalBytes ?? 0);");
    expect(view).toContain('reviewButton.disabled = deletable.length === 0;');
  });

  it('stops wearing the destructive rose, which belongs to the sheet"s own button', () => {
    // `docs/design.md`: the rose is a LABEL colour reserved for the most
    // consequential control, and that control is `Move 3 items to the Trash`
    // rather than the one that opens the sheet holding it. A rose `Review` would
    // spend the one destructive colour twice, so the second use says less.
    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'collector.ts'),
      'utf8',
    );
    expect(view).toContain("reviewButton.className = 'btn collector__delete collector__review'");
    expect(view).not.toContain("'btn btn--destructive collector__delete'");
  });

  it('says `empty` rather than a figure for nothing, and never `0 items`', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE COPY DECISION, AND IT REUSES A RULING RATHER THAN TAKING ONE. │
    // │                                                                      │
    // │  `trayCount(0)` already spells `0 items`, so choosing it would have   │
    // │  added no string — and it is declined anyway, twice over on this      │
    // │  product's own record: `itemCountLine` returns NULL rather than print │
    // │  `0 items` against a file, and the strip blanks the byte total in     │
    // │  this exact state because `0 B` is a number about no files. A figure  │
    // │  for nothing is a measurement claim about something never measured.   │
    // │                                                                      │
    // │  ⚠️ AND IT IS NOT `Bin` ALONE, which stops before answering the       │
    // │  question the finding asked and is indistinguishable from a region    │
    // │  whose contents failed to draw.                                       │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(TRAY_EMPTY).toBe('empty');
    expect(TRAY_EMPTY).not.toBe(trayCount(0));
    expect(TRAY_EMPTY).not.toMatch(/\d/);
    // Lower case, because it is a clause after a middle dot and not a second
    // label beside `Bin`.
    expect(TRAY_EMPTY).toBe(TRAY_EMPTY.toLowerCase());
    // ⚠️ NO THIRD SPELLING. `docs/tasks.md` item 8 already records that
    // ACTION_LABELS and MENU_LABELS say one pair of verbs two ways; a new word
    // that collided with an existing one would widen that, so the empty state
    // introduces no noun at all and cannot collide with `items`.
    expect(TRAY_EMPTY).not.toContain('item');
    for (const label of Object.values(TRAY_LABELS)) expect(label).not.toBe(TRAY_EMPTY);
  });

  it('speaks a sentence about what the place is FOR, not the printed word', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ TWO STRINGS FOR ONE STATE, WHICH IS THE OPPOSITE OF `TRAY_TITLE`'S │
    // │  RULE AND NOT AN EXCEPTION TO IT. A NAME is one string for both       │
    // │  audiences — that is why the region's printed and spoken names are    │
    // │  the same object. A STATE is not a name: printed, it is a clause in a │
    // │  40px line that already says `Bin`; spoken, it is the whole of what   │
    // │  somebody landing on the region gets. `row.size` prints `4.2 GB`      │
    // │  while the row's accessible name says `4.2 gee bee` — same seam.      │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(TRAY_EMPTY_SPOKEN).not.toBe(TRAY_EMPTY);
    expect(TRAY_EMPTY_SPOKEN).toMatch(/\.$/);
    // It says what the bin is for. Asserted as a claim rather than a phrasing,
    // so the sentence can be reworded without this becoming a spelling exam.
    expect(TRAY_EMPTY_SPOKEN.length).toBeGreaterThan(20);
    expect(TRAY_EMPTY_SPOKEN.toLowerCase()).toContain('removal');
  });

  it('does not name a permanent region with an announcement about nothing', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE BUG THE PERMANENT BIN WOULD HAVE SHIPPED. The summary's       │
    // │  accessible name is `ANNOUNCE.collectorChanged`, which at zero        │
    // │  composes `0 items staged, 0 bytes to free.` — an ANNOUNCEMENT, in    │
    // │  the register `views/feedback.ts` needs for a thing that just         │
    // │  happened. It says "staged" (the word `trayCount` dropped once `Bin`  │
    // │  carried the meaning) and quotes two figures about nothing, which is  │
    // │  precisely what the printed line refuses to do one element away.      │
    // │  Tolerable as the name of a region hidden whenever it was true; not   │
    // │  tolerable as the permanent name of a permanent one.                  │
    // │                                                                      │
    // │  ⚠️ ASSERTED ON THE VIEW AS TEXT because there is no jsdom here — the │
    // │  header's bargain. The claim is which string the view reaches for.    │
    // └───────────────────────────────────────────────────────────────────────┘
    // ⚠️ ASSERTED AS A DIFFERENCE RATHER THAN AS A QUOTE, because
    // `lib/scan-copy.ts` is not this decision's file and pinning its wording
    // here would make a second owner of it. What matters is that the bin does
    // not take the announcer's zero-form as its resting name — whatever that
    // form currently says.
    const zero = ANNOUNCE.collectorChanged(0, 0, 0, speakBytes);
    expect(TRAY_EMPTY_SPOKEN).not.toBe(zero);
    expect(TRAY_EMPTY_SPOKEN).not.toMatch(/\d/);

    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'collector.ts'),
      'utf8',
    );
    expect(view).toContain('? TRAY_EMPTY_SPOKEN');
    // The non-empty half is untouched: the announcer still writes the name
    // whenever there is something to describe.
    expect(view).toContain(': ANNOUNCE.collectorChanged(');
  });

  it('keeps the word out of the numeric face the count wears', () => {
    // ⚠️ THE SLOT NO LONGER ALWAYS HOLDS A FIGURE. The treemap type rule puts
    // every size, count and percentage in the mono face — `empty` is none of
    // those, and it sits immediately beside `Bin`, which `.collector__title` is
    // deliberately kept OUT of that face on exactly this argument. So the face
    // follows the content rather than the element.
    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'collector.ts'),
      'utf8',
    );
    expect(view).toContain("countEl.classList.add('collector__count')");
    expect(view).toContain("setClass(countEl, 'num', !empty)");
    // The total is a figure whenever it is drawn at all, so it keeps the face
    // at mount and hides instead.
    expect(view).toContain("totalEl.classList.add('collector__total', 'num')");
  });

  it('shows no button at all over an empty bin, and both over a full one', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE RETIRED ASSERTION WAS "leaves Review present and disabled     │
    // │  rather than absent", AND ITS ARGUMENT IS KEPT BECAUSE IT IS RIGHT     │
    // │  ABOUT A DIFFERENT QUESTION:                                           │
    // │                                                                       │
    // │    *"A DIMMED CONTROL IN A NAMED PLACE BEATS NO CONTROL AT ALL, which  │
    // │    is the whole of why the strip is permanent: the route to a deletion │
    // │    is visible before it is usable, and a screen reader reads 'Bin,     │
    // │    empty … Review, dimmed, button' — a state, not an error."*          │
    // │                                                                       │
    // │  `Visual target.dc.html` pin 21: "disabled controls are never shown as │
    // │  placeholders". The NAMED PLACE is what design-review finding 11 asked │
    // │  for and it is untouched — the row, the key and `Bin · empty` are      │
    // │  still drawn whenever the result screen is (`shouldShowStrip`). What   │
    // │  goes is the two dimmed rectangles, and the screen-reader line the old │
    // │  argument liked is the cost rather than the benefit at zero: it reads  │
    // │  two controls that cannot act, and a Voice Control user who says       │
    // │  "Review" gets nothing.                                                │
    // │                                                                       │
    // │  ⚠️ THE `disabled` PAIR SURVIVES AND IS STILL ASSERTED. Hiding is the   │
    // │  ZERO case; `disabled` is the ITEMS-PRESENT-BUT-NONE-DELETABLE case —  │
    // │  a bin holding five refused rows is not empty and its `Review` must    │
    // │  still be dimmed. Deleting either would leave one of the two states    │
    // │  unhandled.                                                            │
    // └───────────────────────────────────────────────────────────────────────┘
    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'collector.ts'),
      'utf8',
    );
    expect(view).toContain('reviewButton.disabled = deletable.length === 0;');
    expect(view).toContain('clearButton.disabled = collector.items.length === 0;');
    // ⚠️ `disabled`, NEVER `aria-disabled`, in the state where a control is
    // drawn: a disabled button is out of the tab order and still in the tree,
    // which is the honest reading of "there is something here, and it cannot
    // act on what you have".
    expect(view).not.toMatch(/reviewButton\.setAttribute\('aria-disabled'/);

    // The zero case, on the CONTAINER rather than on either button — one
    // statement, so the two cannot come apart.
    expect(view).toContain('if (actionsEl.hidden !== empty) actionsEl.hidden = empty;');
    // ⚠️ AND `hidden` RATHER THAN A CLASS, which is this file's house rule and
    // the reason it is worth an assertion: `[hidden]` in base.css takes the
    // element out of the accessibility tree, a `display: none` class does not.
    expect(view).not.toMatch(/actionsEl\.classList\.(add|toggle)\(/);

    // ⚠️ AND `Clear` IS NOT DROPPED WHILE `Review` STAYS. Pin 21 asks for "a
    // single Review button" once there are contents; that half is refused,
    // because `Clear` is the only way to unstage everything without removing
    // chips one at a time, and a bin you can fill by dragging and empty only
    // item by item is a one-way door. Both buttons are children of the one
    // container, so the container is the whole of the state.
    expect(view).toContain('actionsEl.append(clearButton, reviewButton);');
  });

  it('hands focus somewhere when it hides the control focus was on', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ A BUG THIS PASS FOUND RATHER THAN ONE IT MADE, AND `disabled`     │
    // │  ALREADY HAD IT. Disabling the focused control blurs it to             │
    // │  `document.body` — the render says so itself — and `focusOutcome` was  │
    // │  gated on `landed`, which is TRUE only when a delete job has just      │
    // │  finished. Pressing `Clear` empties the bin from inside the strip, is  │
    // │  not a delete job, and dropped focus to the body with nothing said.    │
    // │                                                                       │
    // │  Hiding the pair makes the same loss structural: there is no dimmed    │
    // │  button left to Tab back to. So the render asks whether focus was IN   │
    // │  the actions before it takes them away, and hands it to the summary —  │
    // │  the `tabindex="-1"` outcome target that exists for exactly this.      │
    // │                                                                       │
    // │  ⚠️ READ BEFORE THE HIDE. `document.activeElement` has already moved by │
    // │  the time the hide returns, so a check afterwards always answers "no". │
    // │  The ORDER is the assertion, which is why both lines are matched in    │
    // │  one string rather than separately.                                    │
    // └───────────────────────────────────────────────────────────────────────┘
    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'collector.ts'),
      'utf8',
    );
    const read = view.indexOf('const focusWasInActions =');
    const hide = view.indexOf('if (actionsEl.hidden !== empty) actionsEl.hidden = empty;');
    const move = view.indexOf('if (landed || (empty && focusWasInActions)) focusOutcome();');
    expect(read, 'the render never asks where focus was').toBeGreaterThan(-1);
    expect(hide, 'the actions are never hidden').toBeGreaterThan(-1);
    expect(move, 'the focus move never widened past `landed`').toBeGreaterThan(-1);
    expect(read).toBeLessThan(hide);
    expect(hide).toBeLessThan(move);

    // ⚠️ AND `focusOutcome` IS STILL THE ONE THAT REFUSES TO STEAL. It moves
    // focus only from `null`, from the body, or from inside the tray — so
    // widening its trigger cannot pull a user out of the tree they had walked
    // to while the deletion ran. That refusal is what makes the second
    // condition safe, so it is asserted here rather than assumed.
    expect(view).toContain(
      'const abandoned = active === null || active === document.body || tray.contains(active);',
    );
    expect(view).toContain('if (!abandoned) return;');
  });

  it('marks the bin in the colour a selected tile is outlined in', () => {
    // The two ends of one gesture, drawn the same. It carries no state and no
    // count, so it is `aria-hidden`: a dot meaning "the same colour as over
    // there" cannot be said, and an unlabelled image announced in front of the
    // bin"s own name is noise before the answer.
    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'collector.ts'),
      'utf8',
    );
    expect(view).toContain("dot.className = 'collector__dot'");
    expect(view).toContain("dot.setAttribute('aria-hidden', 'true')");
    // ⚠️ NO INLINE COLOUR, and the claim is now about this dot alone. The
    // contrast that used to carry it — `.inspector__dot` sets a background from
    // the view because ITS colour is DATA (the branch a row belongs to), while
    // this one is a constant — is gone with the element: ruling 20 deleted the
    // rail's dot ("no coloured bullet dots; the bar is the visual") and moved the
    // Kind class word into the row's spoken sentence, so there is no second dot
    // and no comparison left to draw. What survives is the half that was doing
    // the work and is a property of this element: a constant colour written from
    // a view is a second place the palette is decided.
    expect(view).not.toMatch(/dot\.style\./);
  });
});

// ---------------------------------------------------------------------------
// One noun for one rectangle
// ---------------------------------------------------------------------------

describe('the fold has one name across every surface', () => {
  it('calls it items in the menu, as the tile and the rail already do', () => {
    // ⚠️ THE MEASUREMENT BEHIND THIS IS IN `lib/scan-copy.ts`: before the
    // design-review pass the same rectangle was called `1,204 smaller`,
    // `smaller objects, 1,204 items` and `1204 smaller objects` by three
    // surfaces. The product unified on ITEMS — the noun the bin, the confirm
    // sheet and the deletion outcome were already using — and this menu row was
    // the last surface still saying "objects" about the same tile.
    expect(MENU_LABELS.expandSmaller).toBe('Expand smaller items');
    expect(MENU_LABELS.expandSmaller).not.toContain('objects');
  });
});

// ---------------------------------------------------------------------------
// The context menu's decisions
// ---------------------------------------------------------------------------

describe('the context menu', () => {
  const real = { nodeId: 7, isReal: true };

  it('offers exactly five items, always', () => {
    // Teardown parity. The count is pinned so an item cannot be quietly added
    // or dropped — a menu whose shape changes is one the user has to re-read.
    expect(menuItemsFor(real)).toHaveLength(5);
    expect(menuItemsFor({ nodeId: -1, isReal: false })).toHaveLength(5);
  });

  it('never enables expanding the fold, and always says why', () => {
    // ⚠️ NOT FAKED. The re-root-into-fold design has not been built, and an
    // item that looked live and did nothing is the dead control this codebase
    // keeps refusing to ship.
    for (const subject of [real, { nodeId: -1, isReal: false }, { nodeId: 0, isReal: true }]) {
      const item = menuItemsFor(subject)[0];
      expect(item?.action).toBe('expand-smaller');
      expect(item?.enabled).toBe(false);
      expect(item?.note?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('disables everything that touches a file when the tile stands for no node', () => {
    // ⚠️ THE FOLD GUARD. The engine gives a `smaller objects` fold the PARENT's
    // id and the wire rewrites it to -1 precisely so a live `Move to Collector`
    // here cannot stage the entire parent directory.
    for (const item of menuItemsFor({ nodeId: -1, isReal: true })) {
      expect(item.enabled, item.action).toBe(false);
    }
  });

  it('disables everything for a mock scan, whose paths are fiction', () => {
    for (const item of menuItemsFor({ nodeId: 7, isReal: false })) {
      expect(item.enabled, item.action).toBe(false);
    }
  });

  it('reads a fold or hidden space as no subject, whatever id the tile carries', () => {
    // Both `kind` and `nodeId` encode the same fact and only one is enforced by
    // main, so the view checks both.
    //
    // ⚠️ THESE ARE TWO-FIELD LITERALS RATHER THAN WHOLE TILES CAST TO `never`,
    // and the difference is that they are now TYPECHECKED. `subjectForArc` asks
    // for exactly the fields it decides from, so a fixture can state exactly
    // those — and a `kind` the union does not have is a compile error here
    // instead of a cast that agrees with anything.
    expect(subjectForArc({ nodeId: 3, kind: 'smaller' }, true).nodeId).toBe(-1);
    expect(subjectForArc({ nodeId: 4, kind: 'hidden' }, true).nodeId).toBe(-1);
    expect(subjectForArc({ nodeId: 5, kind: 'node' }, true).nodeId).toBe(5);
    expect(subjectForArc(undefined, true).nodeId).toBe(-1);
  });

  it('advertises the platform chords rather than inventing any', () => {
    const items = menuItemsFor(real);
    expect(items.find((i) => i.action === 'preview')?.shortcut).toBe('Space');
    expect(items.find((i) => i.action === 'collect')?.shortcut).toBe('⌘⌫');
  });

  it('flips a menu opened near an edge rather than sliding it under the pointer', () => {
    const menu = { width: 240, height: 200 };
    const viewport = { width: 1000, height: 800 };
    // Room on both sides: opens down and to the right of the point.
    expect(clampToViewport(100, 100, menu, viewport)).toEqual({ x: 100, y: 100 });
    // Against the right and bottom edges: flipped back across the point.
    const flipped = clampToViewport(990, 790, menu, viewport);
    expect(flipped.x).toBeLessThan(990 - menu.width + 1);
    expect(flipped.y).toBeLessThan(790 - menu.height + 1);
    // And never off the top-left, however small the window.
    const tiny = clampToViewport(5, 5, menu, { width: 100, height: 100 });
    expect(tiny.x).toBeGreaterThanOrEqual(0);
    expect(tiny.y).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// The strip, the sheet, the panel
// ---------------------------------------------------------------------------

const item = (over: Partial<CollectorItem> = {}): CollectorItem => ({
  itemId: 'item-1',
  // A dropped row's value, and the safe default for a fixture: `-1` means
  // "no arena index applies", which is what the copy layer should never be
  // reading anyway. See `CollectorItem.nodeId`.
  nodeId: -1,
  name: 'one.bin',
  displayPath: '~/one.bin',
  sizeBytes: 1024,
  isDirectory: false,
  refusal: null,
  state: 'pending',
  trashVolume: 'Macintosh HD',
  ...over,
});

const stateWith = (items: CollectorItem[], screen: 'picker' | 'result' = 'result'): AppState =>
  ({
    screen,
    collector: { items, totalBytes: 0, refusedCount: 0 },
  }) as AppState;

describe('the collector strip', () => {
  it('stays away on the picker, whatever is staged', () => {
    // The picker has no nodes to stage and no chart to drag from, and the
    // window is fitted to its height.
    expect(shouldShowStrip(stateWith([item()], 'picker'), false)).toBe(false);
    expect(shouldShowStrip(stateWith([item()], 'picker'), true)).toBe(false);
  });

  it('is on screen on an EMPTY result screen, which is finding 11 finished', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE REVERSAL. This assertion read `.toBe(false)` and quoted §7   │
    // │  back at itself: "an 88px band of chrome that is permanently empty     │
    // │  reads as a rendering failure rather than as a feature waiting". That  │
    // │  was true of an 88px band with NOTHING WRITTEN IN IT, and neither half │
    // │  survived the treemap: the band is a 40px bar's third region, and it   │
    // │  is not blank — it says `Bin · empty` behind the selection dot.        │
    // │                                                                      │
    // │  The cost of the old rule was the finding itself. Finding 11 filed    │
    // │  "the bin itself is invisible ... the primary loop of the product has │
    // │  no persistent home", the fix made it a named place, and the place    │
    // │  then appeared only AFTER the first thing was staged — so the user    │
    // │  the finding is about, the one reading `Add to bin` for the first     │
    // │  time, still saw the void. A place you reach by having already been   │
    // │  there is not a place.                                                │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(shouldShowStrip(stateWith([]), false)).toBe(true);
  });

  it('stays on screen once something is staged, and does not re-decide', () => {
    expect(shouldShowStrip(stateWith([item()]), false)).toBe(true);
  });

  it('gives the same answer dragging or not, and the parameter is kept anyway', () => {
    // ⚠️ THE TRIPWIRE ON AN INERT PARAMETER, and it is the `minTilePx` pattern
    // rather than dead code. The clause `dragging` encoded is real — a drop
    // target that only appears once it has something in it can never receive the
    // FIRST drop — and it is now satisfied by geometry: the target is always
    // there. Deleting the parameter would delete the only record that the rule
    // was ever taken, so it stays, and this pins that it genuinely cannot change
    // the answer either way rather than leaving that to be assumed.
    for (const items of [[], [item()]]) {
      expect(shouldShowStrip(stateWith(items), true)).toBe(
        shouldShowStrip(stateWith(items), false),
      );
    }
    expect(shouldShowStrip(stateWith([]), true)).toBe(true);
  });

  it('has no arrival to animate, and the view says so where somebody would add one', () => {
    // ⚠️ A STRIP THAT IS ALWAYS PRESENT CANNOT FADE IN. A transition on it would
    // be a frame of motion standing for an event that did not happen — and the
    // obvious "polish" pass adds exactly that. `components.css` §8 declares no
    // transition on `.collector`; this pins the REASON in the file the styles
    // owner would read first.
    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'collector.ts'),
      'utf8',
    );
    expect(view).toContain('NOTHING FADES IN');
  });

  it('counts only unrefused rows as deletable', () => {
    const items = [
      item({ itemId: 'item-1' }),
      item({ itemId: 'item-2', refusal: 'immutable' }),
      item({ itemId: 'item-3', refusal: 'inside-another-item' }),
    ];
    expect(deletableItems(items).map((i) => i.itemId)).toEqual(['item-1']);
  });

  it('refuses a malformed drag rather than defaulting it to the root', () => {
    // ⚠️ NODE ID 0 IS THE ROOT OF THE SNAPSHOT. A `DataTransfer` is readable and
    // writable by anything in the page, so what comes out of it is re-checked
    // exactly as an IPC payload would be — and an empty string coerced to 0
    // would stage the entire volume.
    for (const raw of ['', ' ', 'abc', '-1', '1.5', '3abc', undefined]) {
      expect(readDraggedNode(raw), String(raw)).toBeNull();
    }
    expect(readDraggedNode('0')).toBe(0);
    expect(readDraggedNode('42')).toBe(42);
  });
});

describe('the bin, once it is three chips in a 40px bar', () => {
  const many = (n: number): CollectorItem[] =>
    Array.from({ length: n }, (_, i) => item({ itemId: `item-${i}`, name: `file-${i}.bin` }));

  it('draws everything it has, while it has room', () => {
    for (const n of [0, 1, MAX_CHIPS]) {
      const split = chipSplit(many(n));
      expect(split.shown).toHaveLength(n);
      expect(split.hidden).toBe(0);
    }
  });

  it('counts what it cannot draw rather than dropping it silently', () => {
    // ⚠️ THE HALF OF THE OVERFLOW THAT MATTERS. A bin that drew the first three
    // of nine would understate what its own Delete button is about to do — the
    // same arithmetic dishonesty as a total that omits a row, told by omission.
    const split = chipSplit(many(9));
    expect(split.shown).toHaveLength(MAX_CHIPS);
    expect(split.hidden).toBe(9 - MAX_CHIPS);
    expect(trayOverflow(split.hidden)).toContain(String(9 - MAX_CHIPS));
  });

  it('keeps the order main handed over, rather than ranking by size', () => {
    // A bin whose chips reorder themselves as things are staged is one the user
    // has to re-read every time they add to it.
    const items = [
      item({ itemId: 'a', sizeBytes: 1 }),
      item({ itemId: 'b', sizeBytes: 9_000 }),
      item({ itemId: 'c', sizeBytes: 5 }),
      item({ itemId: 'd', sizeBytes: 7 }),
    ];
    expect(chipSplit(items).shown.map((i) => i.itemId)).toEqual(['a', 'b', 'c']);
  });

  it('never composes a plus-zero chip', () => {
    expect(chipSplit(many(MAX_CHIPS)).hidden).toBe(0);
  });
});

describe('the confirm sheet', () => {
  it('groups rows by the Trash they will actually land in', () => {
    // macOS keeps a Trash per volume, so "you can put them back" is only
    // actionable if somebody knows where to look.
    const groups = groupByVolume([
      item({ itemId: 'a', trashVolume: 'Macintosh HD', sizeBytes: 100 }),
      item({ itemId: 'b', trashVolume: 'Backup', sizeBytes: 200 }),
      item({ itemId: 'c', trashVolume: 'Macintosh HD', sizeBytes: 300 }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ volume: 'Macintosh HD', count: 2, bytes: 400 });
    expect(groups[1]).toMatchObject({ volume: 'Backup', count: 1, bytes: 200 });
  });

  it('puts the rows it could not place last, in one group', () => {
    const groups = groupByVolume([
      item({ itemId: 'a', trashVolume: null }),
      item({ itemId: 'b', trashVolume: 'Backup' }),
      item({ itemId: 'c', trashVolume: null }),
    ]);
    expect(groups[groups.length - 1]).toMatchObject({ volume: null, count: 2 });
  });

  it('names an outcome on both buttons, and never says OK or Cancel', () => {
    // ⚠️ THE RULE THE SHEET EXISTS FOR. A person who reads nothing but the two
    // buttons can still choose correctly.
    for (const label of [confirmAccept(3), CONFIRM_KEEP]) {
      expect(label).not.toMatch(/^(OK|Okay|Cancel)$/i);
    }
    expect(confirmAccept(3)).toContain('Trash');
    expect(CONFIRM_KEEP.toLowerCase()).toContain('keep');
  });

  it('states the count, the bytes and that the Trash can undo it', () => {
    expect(confirmHeadline(3)).toContain('3');
    expect(confirmBody(4096, format)).toContain('4096');
    expect(CONFIRM_RECOVERABLE.toLowerCase()).toContain('put them back');
  });

  it('prints and speaks the same quantity in two voices', () => {
    // ⚠️ THE SEEN HALF AND THE HEARD HALF ARE FED THE SAME `totalBytes`, which
    // is what makes the split safe. `confirmFrees` is the figure line under the
    // list; `confirmBody` is the `aria-describedby` sentence, and it is the one
    // that must not read "gee bee" at the moment somebody authorises a deletion.
    expect(confirmFrees(4096, format)).toContain(format(4096));
    expect(confirmBody(4096, format)).toContain(format(4096));
    // And both keep the product's one disclosed imprecision: APFS clones cannot
    // be told apart, so this is "about" and never a promise.
    expect(confirmFrees(4096, format).toLowerCase()).toContain('about');
    expect(confirmBody(4096, format).toLowerCase()).toContain('about');
  });
});

// ---------------------------------------------------------------------------
// The sheet's per-item judgement
// ---------------------------------------------------------------------------

describe('the confirm sheet"s rows', () => {
  /** The seam wired as `main.ts` is asked to wire it: the engine's own rule. */
  const withRule = { regenerates };

  it('lists every staged item, refused ones included', () => {
    // ⚠️ THE SHEET IS THE ONLY SURFACE THAT ENUMERATES THE BIN now that the bin
    // draws three chips. A refused row dropped before it got here is one the
    // user never sees a reason for.
    const model = confirmModel(
      [item({ itemId: 'a' }), item({ itemId: 'b', refusal: 'volume-root' })],
      withRule,
    );
    expect(model.rows.map((r) => r.itemId)).toEqual(['a', 'b']);
    expect(model.refused).toBe(1);
  });

  it('counts only the movable rows, so no count promises a refused move', () => {
    const model = confirmModel(
      [
        item({ itemId: 'a' }),
        item({ itemId: 'b', refusal: 'immutable' }),
        item({ itemId: 'c', refusal: 'system-path' }),
      ],
      withRule,
    );
    expect(model.moving.map((r) => r.itemId)).toEqual(['a']);
    // The headline and the button are both built from this number.
    expect(confirmHeadline(model.moving.length)).toContain('1 item ');
    expect(confirmAccept(model.moving.length)).toContain('1 item ');
  });

  it('annotates a cache and never a repository', () => {
    // ⚠️ THE SAME TABLE THAT COLOURS THE TILE, ASKED THROUGH THE SHEET'S OWN
    // SEAM. `renderer-risk.test.ts` pins the table; this pins that the sheet is
    // actually asking it.
    const model = confirmModel(
      [
        item({ itemId: 'a', name: 'node_modules', isDirectory: true }),
        item({ itemId: 'b', name: '.git', isDirectory: true }),
        item({ itemId: 'c', name: 'thesis.pdf', isDirectory: false }),
      ],
      withRule,
    );
    expect(model.rows.map((r) => r.risk)).toEqual(['regenerates', null, null]);
    expect(model.annotated).toBe(true);
  });

  it('never annotates a refused row, whatever its name', () => {
    // `regenerates` answers "if this goes, does it come back" — and a refused
    // row is not going. The row already carries a sentence saying why it stays.
    const model = confirmModel(
      [item({ itemId: 'a', name: 'Caches', isDirectory: true, refusal: 'system-path' })],
      withRule,
    );
    expect(model.rows[0]?.risk).toBeNull();
    expect(model.annotated).toBe(false);
  });

  it('says nothing at all when the rule has not been wired', () => {
    // ⚠️ THE FAIL DIRECTION, ASSERTED. `main.ts` is orchestrator-owned, so the
    // dep is optional until the wiring lands — and the absent case must
    // UNDERSTATE recoverability rather than claiming it. Silence, never a guess.
    const model = confirmModel([item({ name: 'node_modules', isDirectory: true })], {});
    expect(model.rows[0]?.risk).toBeNull();
    expect(model.annotated).toBe(false);
    expect(model.moving).toHaveLength(1);
  });

  it('carries the refusal sentence on the row, not a dimmed row with no reason', () => {
    const model = confirmModel([item({ refusal: 'trash' })], withRule);
    expect(model.rows[0]?.refusal).toBe('trash');
    expect(rowRefusal(model.rows[0]?.refusal as RowRefusal).length).toBeGreaterThan(30);
  });

  it('leaves refused rows out of the volume promise entirely', () => {
    // A group saying "2 items to the Trash on Backup" for one item that is going
    // and one the guard refused is a promise about where things will BE, made
    // about something that is staying.
    const groups = groupByVolume([
      item({ itemId: 'a', trashVolume: 'Backup' }),
      item({ itemId: 'b', trashVolume: 'Backup', refusal: 'immutable' }),
    ]);
    expect(groups).toEqual([{ volume: 'Backup', count: 1, bytes: 1024 }]);
  });

  it('speaks the path, because that is the one thing that tells two files apart', () => {
    const spoken = confirmRowSpoken('archive.zip', '4.2 gee bee', '~/two/archive.zip', null, null);
    expect(spoken).toContain('archive.zip');
    expect(spoken).toContain('~/two/archive.zip');
    expect(spoken).toContain('4.2 gee bee');
  });

  it('uses the inspector"s word for the annotation, not a second one', () => {
    // ⚠️ ONE VOCABULARY, TWO SURFACES. The rail badges a hovered tile
    // `regenerates` in amber; this is the same claim about the same node one
    // surface later, so it is the same string and — per the styles owner — the
    // same `--warn` pair. A user who learns it in the inspector reads it here.
    expect(RISK_LABELS.regenerates).toBe(PANEL.regenerates.text);
  });

  it('explains the annotation once, in words, rather than relying on the amber', () => {
    // The chip is a WORD first: the colour is a second, redundant channel on a
    // label that already reads. The note is what makes the word mean something
    // to somebody meeting it for the first time.
    expect(CONFIRM_REGENERATES_NOTE).toContain(RISK_LABELS.regenerates);
  });
});

describe('the preview panel', () => {
  it('gives a file no item count, because a file has none', () => {
    // ⚠️ "0 items" AGAINST A FILE READS AS AN EMPTY FOLDER, which is a different
    // thing, on a panel whose job is telling them apart.
    expect(itemCountLine({ isDirectory: false, childCount: 0, descendants: 0 })).toBeNull();
  });

  it('shows what is directly inside and what is underneath, when they differ', () => {
    expect(itemCountLine({ isDirectory: true, childCount: 12, descendants: 12 })).toBe('12');
    expect(itemCountLine({ isDirectory: true, childCount: 12, descendants: 40_000 })).toContain(
      '40000',
    );
  });

  it('says unreadable rather than printing an epoch or a blank', () => {
    // A blank row reads as a bug and 1970 reads as a fact.
    expect(modifiedLine(null)).toBe(PREVIEW_UNREADABLE);
    expect(modifiedLine('not a date')).toBe(PREVIEW_UNREADABLE);
    expect(modifiedLine('2026-08-16T09:00:00.000Z')).not.toBe(PREVIEW_UNREADABLE);
  });

  it('labels apparent size as apparent, every time', () => {
    // ⚠️ THE Docker.raw LESSON. A sparse file reports 1 TiB apparent against
    // 106.8 GB allocated; a panel printing the larger number plainly would tell
    // somebody they can reclaim ten times what is there.
    expect(PREVIEW_LABELS.apparent.toLowerCase()).toContain('apparent');
    expect(PREVIEW_LABELS.size.toLowerCase()).not.toContain('apparent');
  });
});
