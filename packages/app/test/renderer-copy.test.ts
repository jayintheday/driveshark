/**
 * renderer-copy.test.ts — the voice rule, enforced over every string at once.
 *
 * ⚠️ WHY THIS EXISTS. `docs/design.md`'s Copy voice section has been the rule
 * since the design pass — "calm, plain, sentence case, no emoji, no jokes" — and
 * a rule enforced by review is a rule enforced on the days somebody has time.
 * BooksyBear's version of this file records what the alternative costs: its
 * voice was policed by a hand-maintained array of eleven sentences, and
 * everything not in the array was simply never asked to be calm, which is how
 * "Adding books is Phase 3." and "Filters unavailable" both shipped. A
 * hand-maintained list cannot catch copy nobody thought to add to it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  TWO SWEEPS, AND THE SECOND IS THE ONE BOOKSYBEAR DID NOT HAVE.          │
 * │                                                                          │
 * │  STATIC — read `src/renderer/lib/*.ts` AS TEXT and pull the string        │
 * │  literals out. Catches copy in files this test does not import, including │
 * │  a lib file another agent adds. Its blind spot is the template literal    │
 * │  with an interpolation in it: `` `Scanning ${name}.` `` cannot be         │
 * │  meaningfully regexed, and it is where the composed sentences live.       │
 * │                                                                          │
 * │  VALUE — CALL every copy function over its whole input domain and run the │
 * │  same rules over what comes back. That is exactly the blind spot above:   │
 * │  an announcement, a meta line and a refusal are all assembled at call     │
 * │  time, and they are the strings a copy pass is most likely to get wrong.  │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ WHAT IS NOT COVERED, STATED SO NOBODY IS MISLED. Strings built inside
 * `views/*` are not swept — the suite runs in Node with no DOM, and the fix that
 * outlasts this test is the one the views took: copy lives in `lib/`, where this
 * can see it. If a sentence appears in a view, that is the bug, not this test's
 * blind spot.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatBytes as engineFormatBytes } from '@driveshark/engine';
import type { RefusalKind as GuardRefusalKind } from '../src/shared/ipc.js';
import {
  MOCK_CHIP,
  actionsFor,
  bodyFor,
  guidanceFor,
  headlineFor,
  mockBannerText,
  refusalKindOf,
  type RefusalKind,
} from '../src/renderer/lib/refusal-copy.js';
import {
  ANNOUNCE,
  ANNOUNCE_DEBOUNCE_MS,
  ARIA_WRITE_INTERVAL_MS,
  FOOTNOTE,
  META_WRITE_INTERVAL_MS,
  PICKER_LABELS,
  SEPARATOR,
  cancelButtonName,
  formatBytes,
  formatCount,
  progressName,
  purgeableNote,
  scanButtonName,
  scanFraction,
  scanMetaLine,
  scanRate,
  shouldWrite,
  usedFraction,
  volumeFreeLabel,
  volumeKindLabel,
  volumeMetaLine,
  volumeSpokenName,
  type ScanCounters,
  type VolumeFacts,
} from '../src/renderer/lib/scan-copy.js';
import { SETTINGS_LABELS } from '../src/renderer/lib/fda-copy.js';
import { speakBytes } from '../src/renderer/lib/speech.js';

const LIB = join(dirname(fileURLToPath(import.meta.url)), '../src/renderer/lib');
const VIEWS = join(dirname(fileURLToPath(import.meta.url)), '../src/renderer/views');

// --- The rules --------------------------------------------------------------

/**
 * Proper nouns that are genuinely three capitalised words.
 *
 * ⚠️ AN ALLOWLIST, NOT A WEAKENED RULE, AND THE DIFFERENCE MATTERS. "Full Disk
 * Access" is the exact label of the macOS setting a user has to find, and
 * writing it in sentence case would send them looking in System Settings for
 * something that is not there. These are substituted out before the title-case
 * check runs, so the rule stays absolute everywhere else.
 */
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
  { pattern: /\bsnapshot file\b/i, why: 'a file on disk; the user asked about a disk' },
  {
    // ⚠️ THE PATHS RULE, REACHING COPY. `shared/ipc.ts` forbids a path in a
    // `Failure`, and this is the same rule one surface further out: a sentence
    // is as good a place to leak somebody's home directory as a payload is.
    pattern: /\/(?:System|Users|Volumes|private|Applications)\//,
    why: 'an absolute path; the paths rule has no "but it is only an example" clause',
  },
];

/**
 * Is this literal something a person reads?
 *
 * Deliberately conservative, because the sweep reads code as text and therefore
 * also sees identifiers, class names and CSS. A false negative costs one
 * unchecked sentence; a false positive costs a red gate over a class name.
 */
function looksLikeProse(text: string): boolean {
  if (!text.includes(' ')) return false;
  if (text.length < 8) return false;
  // BEM class-name soup is the single biggest source of false positives.
  if (/--|__/.test(text)) return false;
  // Import specifiers and file-ish paths.
  if (/^[./]|\.js$|\.ts$/.test(text)) return false;
  if (!/^[A-Za-z]/.test(text)) return false;
  return (text.match(/[A-Za-z]{2,}/g) ?? []).length >= 2;
}

/**
 * Blank out block comments, keeping every newline so line numbers still point
 * at the right place.
 *
 * ⚠️ THE PORTED VERSION OF THIS SWEEP DID NOT DO THIS, AND THE HOLE IS WORTH
 * NAMING. It skipped lines beginning with `*`, which covers the body of a
 * multi-line JSDoc block and misses a ONE-LINE one entirely — so every
 * `/** \`Cancel scanning Macintosh HD\`. *\/` example was being read as product
 * copy and judged as prose. Documenting a string was a way to fail the rule the
 * string obeys.
 */
function stripBlockComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '));
}

/** Every string literal in a file, with the line it sits on. */
function literalsOf(rawSource: string): { text: string; line: number }[] {
  const found: { text: string; line: number }[] = [];
  const source = stripBlockComments(rawSource);
  source.split('\n').forEach((rawLine, index) => {
    // ⚠️ COMMENTS ARE PROSE *ABOUT* THE CODE AND ARE EXEMPT. This file's own
    // header would otherwise fail every rule it enforces, and so would every
    // ⚠️ note in `lib/scan-copy.ts` — the warning sign is permitted in code
    // comments by AGENTS.md and banned everywhere a user can see it.
    const line = rawLine.replace(/\/\/.*$/, '');
    if (/^\s*\*/.test(rawLine)) return;
    for (const match of line.matchAll(/'([^'\\]*)'|"([^"\\]*)"|`([^`\\$]*)`/g)) {
      const text = match[1] ?? match[2] ?? match[3] ?? '';
      if (looksLikeProse(text)) found.push({ text, line: index + 1 });
    }
  });
  return found;
}

const FILES = readdirSync(LIB)
  .filter((name) => name.endsWith('.ts'))
  .map((name) => ({ name, source: readFileSync(join(LIB, name), 'utf8') }));

/** A sentence starts with a capital and has something to say. */
function isSentence(text: string): boolean {
  if (!/^[A-Z]/.test(text)) return false;
  return (text.match(/[A-Za-z]{2,}/g) ?? []).length >= 4;
}

function titleCased(text: string): boolean {
  let stripped = text;
  for (const noun of PROPER_NOUNS) stripped = stripped.replace(noun, 'x');
  return /\b[A-Z][a-z]+ [A-Z][a-z]+ [A-Z][a-z]+/.test(stripped);
}

/**
 * What kind of string this is.
 *
 * ⚠️ A LABEL IS NOT A SENTENCE, AND THE FULL-STOP RULE IS THE ONLY RULE THAT
 * CARES. "Cancel scanning Macintosh HD" is a button's accessible name: four
 * words, capitalised, and a full stop on it would be wrong — screen readers
 * read the punctuation as a pause, and no control on the platform is named with
 * one. Every other rule — banned vocabulary, emoji, exclamation marks, Title
 * Case — applies to both, because none of them is about sentence-hood.
 */
type Register = 'sentence' | 'label';

/** Every rule, applied to one string, returning what it broke. */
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
  return broken;
}

// --- Sweep one: the source ---------------------------------------------------

describe('the product surface speaks to a reader, not to a maintainer', () => {
  it('sweeps a meaningful amount of copy, so a broken sweep fails loudly', () => {
    // ⚠️ THE GUARD ON THE GUARD. `looksLikeProse` is a heuristic, and a
    // heuristic that quietly stops matching is a test that passes forever while
    // enforcing nothing — which is indistinguishable, from the outside, from a
    // codebase that is behaving. The floor sits under what the two copy modules
    // hold today and rises as `lib/` grows.
    const total = FILES.reduce((n, file) => n + literalsOf(file.source).length, 0);
    expect(total).toBeGreaterThan(25);
  });

  it('holds every rule over every literal in lib/', () => {
    const leaks: string[] = [];
    for (const file of FILES) {
      for (const { text, line } of literalsOf(file.source)) {
        for (const fault of faults(text)) {
          leaks.push(`lib/${file.name}:${line} — ${fault}\n      ${text}`);
        }
      }
    }
    expect(
      leaks,
      `Copy that breaks docs/design.md's voice reached the product surface:\n  ${leaks.join('\n  ')}\n\n` +
        `If a word genuinely has to appear, say why in BANNED or PROPER_NOUNS rather ` +
        `than deleting the entry.`,
    ).toEqual([]);
  });
});

// --- Sweep two: the composed values -----------------------------------------

const VOLUME: VolumeFacts = {
  name: 'Macintosh HD',
  capacityBytes: 994_662_584_320,
  freeBytes: 318_233_104_384,
  freePurgeableBytes: 12_884_901_888,
  kind: 'internal',
  isStartup: true,
};

const COUNTERS: ScanCounters = {
  entries: 1_204_318,
  bytes: 84_200_000_000,
  denied: 12,
  elapsedMs: 12_800,
  bytesExpected: 676_428_000_000,
};

/**
 * Every refusal kind, LONGHAND.
 *
 * ⚠️ WRITTEN OUT RATHER THAN DERIVED FROM THE UNION, AND THAT IS THE POINT.
 * A list built from the type would silently grow with it and go on passing,
 * which is the opposite of what an exhaustiveness test is for. The compile-time
 * assertion below is what keeps this list honest: it fails to typecheck the
 * moment the union and this array stop describing the same set, IN EITHER
 * DIRECTION — so a kind added to the union without being added here is a red
 * gate, and so is one deleted from the union but left here.
 */
const KINDS = [
  'scanner-missing',
  'scan-failed',
  'volume-unavailable',
  'permission-denied',
  'unknown',
] as const;

type Exactly<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _kindsMatchTheUnion: Exactly<RefusalKind, (typeof KINDS)[number]> = true;

/** Everything the copy modules can be made to say, in one list. */
function everySentence(): { where: string; text: string; register: Register }[] {
  const said: { where: string; text: string; register: Register }[] = [];
  const add = (where: string, text: string): void => {
    said.push({ where, text, register: 'sentence' });
  };
  /** A control's name, a chip, a fragment of a meta line. See `Register`. */
  const addLabel = (where: string, text: string): void => {
    said.push({ where, text, register: 'label' });
  };

  for (const kind of KINDS) {
    add(`headlineFor(${kind})`, headlineFor(kind));
    add(`bodyFor(${kind})`, bodyFor(kind));
    add(`guidanceFor(${kind})`, guidanceFor(kind));
    for (const action of actionsFor(kind)) addLabel(`actionsFor(${kind}).label`, action.label);
  }
  add('mockBannerText', mockBannerText());
  addLabel('MOCK_CHIP', MOCK_CHIP);

  for (const label of Object.values(PICKER_LABELS)) addLabel('PICKER_LABELS', label);

  for (const kind of ['internal', 'external', 'network', 'folder'] as const) {
    const volume: VolumeFacts = { ...VOLUME, kind, isStartup: kind === 'internal' };
    addLabel(`volumeKindLabel(${kind})`, volumeKindLabel(volume));
    addLabel(`volumeMetaLine(${kind})`, volumeMetaLine(volume, formatBytes));
    addLabel(`volumeFreeLabel(${kind})`, volumeFreeLabel(volume, formatBytes));
    // ⚠️ THE SPOKEN ROW NAME IS JUDGED BY THE SAME RULES AS THE PRINTED ONE.
    // It is the row's whole accessible name, so it is more exposed than the
    // visible parts rather than less — and it is a LABEL, so the full-stop rule
    // is the one rule that does not apply to it.
    addLabel(`volumeSpokenName(${kind})`, volumeSpokenName(volume, speakBytes));
    const purgeable = purgeableNote(volume, formatBytes);
    if (purgeable !== null) addLabel(`purgeableNote(${kind})`, purgeable);
  }

  addLabel('scanMetaLine', scanMetaLine(COUNTERS, formatBytes));
  addLabel('scanMetaLine(no denied)', scanMetaLine({ ...COUNTERS, denied: 0 }, formatBytes));
  addLabel('scanButtonName', scanButtonName(VOLUME.name));
  addLabel('cancelButtonName', cancelButtonName(VOLUME.name));
  addLabel('progressName', progressName(VOLUME.name));

  add('scanStarted(volume)', ANNOUNCE.scanStarted(VOLUME.name));
  add('scanStarted(folder)', ANNOUNCE.scanStarted(null));
  add(
    'scanFinished',
    ANNOUNCE.scanFinished({ attributedBytes: 682_000_000_000, hiddenBytes: 12_300_000_000 }, formatBytes),
  );
  add('scanCancelled', ANNOUNCE.scanCancelled());
  add('reRooted', ANNOUNCE.reRooted('Documents', formatBytes, 42_100_000_000));
  add('collectorChanged(1)', ANNOUNCE.collectorChanged(1, 4_200_000_000, 0, formatBytes));
  add('collectorChanged(many)', ANNOUNCE.collectorChanged(9, 4_200_000_000, 2, formatBytes));
  add('collectorChanged(1 refused)', ANNOUNCE.collectorChanged(3, 4_200_000_000, 1, formatBytes));
  add('deletionFinished', ANNOUNCE.deletionFinished());
  add('deletionFailed', ANNOUNCE.deletionFailed());

  return said;
}

describe('the sentences the app actually composes', () => {
  it('says a meaningful number of things, so an empty sweep fails loudly', () => {
    expect(everySentence().length).toBeGreaterThan(35);
  });

  it('holds every rule over every composed sentence', () => {
    const leaks: string[] = [];
    for (const { where, text, register } of everySentence()) {
      for (const fault of faults(text, register)) leaks.push(`${where} — ${fault}\n      ${text}`);
    }
    expect(leaks, `Composed copy broke the voice rule:\n  ${leaks.join('\n  ')}`).toEqual([]);
  });

  it('never says nothing', () => {
    const empty = everySentence().filter(({ text }) => text.trim() === '');
    expect(empty).toEqual([]);
  });
});

// --- The refusal switch ------------------------------------------------------

describe('the refusal switch', () => {
  it('answers for every kind, with a distinct headline each', () => {
    const headlines = KINDS.map(headlineFor);
    expect(new Set(headlines).size, `two kinds share a headline: ${headlines.join(' / ')}`).toBe(
      KINDS.length,
    );
  });

  it('gives every kind a meaning and something to do', () => {
    for (const kind of KINDS) {
      // Asserted as a CLAIM rather than a phrasing, so the copy can be reworded
      // without this becoming a spelling exam.
      expect(bodyFor(kind).length, kind).toBeGreaterThan(30);
      expect(guidanceFor(kind).length, kind).toBeGreaterThan(30);
      expect(bodyFor(kind), kind).not.toEqual(guidanceFor(kind));
    }
  });

  it('offers a button wherever the guidance instructs one, and nowhere else', () => {
    // ⚠️ THE PAIRING IS THE ASSERTION. A state whose guidance says "grant it in
    // System Settings" and which offers no way to get there is a sentence that
    // makes the user do the app's work; a state that offers a button nobody was
    // told about is a control with no explanation.
    for (const kind of KINDS) {
      const sendsToSettings = /System Settings/.test(guidanceFor(kind));
      const offersSettings = actionsFor(kind).some((a) => a.token === 'open-fda-settings');
      expect(offersSettings, `${kind}: guidance and buttons disagree`).toBe(sendsToSettings);
    }
  });

  it('never offers two primary buttons', () => {
    for (const kind of KINDS) {
      const primaries = actionsFor(kind).filter((action) => action.primary === true);
      expect(primaries.length, kind).toBeLessThanOrEqual(1);
    }
  });

  it('keeps its vocabulary disjoint from the deletion guard"s', () => {
    // ⚠️ TWO REFUSAL VOCABULARIES EXIST ON PURPOSE — this module's app-level
    // kinds, and `guardPath`'s per-path ones, which are rendered on the
    // collector row with the engine's own sentences. One name meaning two
    // things in two places is how a user gets told about a volume root when
    // their disk was unplugged.
    const guard: readonly GuardRefusalKind[] = [
      'volume-root',
      'mount-point',
      'system-path',
      'home-itself',
      'home-standard-folder',
      'trash',
      'protected',
      'immutable',
      'no-longer-there',
    ];
    const collisions = KINDS.filter((kind) => (guard as readonly string[]).includes(kind));
    expect(collisions).toEqual([]);
  });

  it('does not guess a kind it was not given', () => {
    expect(refusalKindOf({ message: 'Starting the scan failed.' })).toBe('unknown');
    expect(refusalKindOf({ message: 'x', kind: 'scan-failed' })).toBe('scan-failed');
  });
});

// --- The numbers -------------------------------------------------------------

describe('byte formatting', () => {
  it('is the engine"s formatter and not a second opinion about bytes', () => {
    // ⚠️ AN IDENTITY ASSERTION, AND IT IS THE POINT OF THIS TEST. An earlier
    // draft of `lib/scan-copy.ts` PORTED the engine's formatter, on the belief
    // that the renderer imports no engine code — `lib/speech.ts` disproves
    // that. Two formatters would drift on exactly the cases that are hard (the
    // singular "1 byte", the rounding step that turns 999.97 MB into 1.0 GB),
    // and a drift puts one number in the picker and a different one in the
    // inspector FOR THE SAME DISK. This fails the moment somebody reintroduces
    // a local copy, which a golden table alone would not.
    expect(formatBytes).toBe(engineFormatBytes);
  });

  it('speaks the suite voice', () => {
    expect(formatBytes(128_500_000_000)).toBe('128.5 GB');
    expect(formatBytes(1_009)).toBe('1,009 bytes');
    expect(formatBytes(1)).toBe('1 byte');
  });

  it('refuses a number that is not one', () => {
    expect(() => formatBytes(Number.NaN)).toThrow(RangeError);
    expect(() => formatBytes(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('groups counts the same way', () => {
    expect(formatCount(1_204_318)).toBe('1,204,318');
    expect(formatCount(0)).toBe('0');
  });
});

describe('the volume row a screen reader hears', () => {
  it('says the name, the kind, the size and what is free — as words', () => {
    // ⚠️ THE FOUR FACTS `docs/accessibility.md`'S SCRIPT ASKS FOR AT STEP 2.
    // The row's accessible name used to be the volume's name alone, so the two
    // numbers a person opened the picker to find were reachable only by walking
    // into the group and reading two compact strings as letters.
    expect(volumeSpokenName(VOLUME, speakBytes)).toBe(
      'Macintosh HD, startup disk, 994.7 gigabytes, 318.2 gigabytes free',
    );
  });

  it('is not the printed row, and the difference is the whole point', () => {
    // The same disk, in the voice written to be read. If these two ever came
    // back equal, somebody has merged the strings `lib/speech.ts` opens by
    // saying must stay apart.
    expect(volumeSpokenName(VOLUME, speakBytes)).not.toContain('GB');
    expect(volumeMetaLine(VOLUME, formatBytes)).toContain('GB');
  });

  it('drops a clause it cannot fill rather than saying zero', () => {
    // A volume that has not answered yet has a capacity of 0, and "0 bytes" is
    // a measurement nothing made. Same omission rule as `lib/speech.ts`.
    const silent: VolumeFacts = { ...VOLUME, capacityBytes: 0, freeBytes: 0 };
    expect(volumeSpokenName(silent, speakBytes)).toBe('Macintosh HD, startup disk');
  });

  it('does not lead with a comma when the name is missing', () => {
    const unnamed: VolumeFacts = { ...VOLUME, name: '   ' };
    expect(volumeSpokenName(unnamed, speakBytes).startsWith('startup disk')).toBe(true);
  });
});

describe('the progress honesty split', () => {
  it('is a real fraction when the denominator was known before the walk', () => {
    expect(scanFraction({ ...COUNTERS, bytes: 50, bytesExpected: 200 })).toBe(0.25);
  });

  it('is indeterminate for a folder, which has no denominator', () => {
    // ⚠️ THE ONE THAT MATTERS. A folder scan cannot know how big the folder is
    // until it has walked it — that IS the walk — so there is no honest
    // fraction and the row must show motion instead of a number.
    const folder: ScanCounters = { entries: 10, bytes: 500, denied: 0, elapsedMs: 100 };
    expect(scanFraction(folder)).toBeNull();
  });

  it('treats a zero denominator as no denominator, never as a division', () => {
    // A `0` would divide to Infinity, which paints a FULL bar on a scan that
    // has done nothing.
    expect(scanFraction({ ...COUNTERS, bytesExpected: 0 })).toBeNull();
    expect(scanFraction({ ...COUNTERS, bytesExpected: -1 })).toBeNull();
  });

  it('clamps rather than overflowing when a walk finds more than expected', () => {
    expect(scanFraction({ ...COUNTERS, bytes: 300, bytesExpected: 200 })).toBe(1);
  });

  it('reports a rate only once time has passed', () => {
    expect(scanRate({ ...COUNTERS, elapsedMs: 0 })).toBe(0);
    expect(scanRate({ ...COUNTERS, entries: 1000, elapsedMs: 1000 })).toBe(1000);
  });

  it('measures a disk without dividing by a capacity it does not have', () => {
    expect(usedFraction({ ...VOLUME, capacityBytes: 0, freeBytes: 0 })).toBe(0);
    expect(usedFraction({ ...VOLUME, capacityBytes: 100, freeBytes: 25 })).toBe(0.75);
  });

  it('names the counters without ever naming a place', () => {
    const line = scanMetaLine(COUNTERS, formatBytes);
    expect(line).toContain('1,204,318 items');
    expect(line).toContain('12 unreadable');
    expect(scanMetaLine({ ...COUNTERS, denied: 0 }, formatBytes)).not.toContain('unreadable');
  });
});

describe('the write throttles', () => {
  it('writes the first tick immediately', () => {
    // A quarter-second of blank row at the exact moment the user is looking for
    // a reaction is how a button feels broken.
    expect(shouldWrite(null, 1000, META_WRITE_INTERVAL_MS)).toBe(true);
  });

  it('holds visible text to 4 Hz and the spoken value to 2 Hz', () => {
    expect(META_WRITE_INTERVAL_MS).toBe(250);
    expect(ARIA_WRITE_INTERVAL_MS).toBe(500);
    expect(shouldWrite(1000, 1249, META_WRITE_INTERVAL_MS)).toBe(false);
    expect(shouldWrite(1000, 1250, META_WRITE_INTERVAL_MS)).toBe(true);
    expect(shouldWrite(1000, 1499, ARIA_WRITE_INTERVAL_MS)).toBe(false);
    expect(shouldWrite(1000, 1500, ARIA_WRITE_INTERVAL_MS)).toBe(true);
  });

  it('does not stall when the clock goes backwards', () => {
    // A machine waking from sleep mid-scan would otherwise freeze the counters
    // until real time caught up.
    expect(shouldWrite(9000, 1000, META_WRITE_INTERVAL_MS)).toBe(true);
  });

  it('settles the announcer for long enough to be the last word', () => {
    expect(ANNOUNCE_DEBOUNCE_MS).toBe(400);
  });
});

// --- One separator, and the guard that keeps it one --------------------------

describe('the middle dot, now that it is exported', () => {
  it('is the middle dot rather than a lookalike', () => {
    // U+00B7. Not a bullet (U+2022), not a hyphen, not a Katakana middle dot
    // (U+30FB) — the three characters a later edit reaches for, two of which are
    // visually indistinguishable at 11px in the rail's monospace face.
    expect(SEPARATOR).toBe('·');
    expect(SEPARATOR.codePointAt(0)).toBe(0x00b7);
  });

  it('carries no padding of its own, because its callers space it', () => {
    // ⚠️ THE SPACES BELONG TO THE CALLER AND THAT IS LOAD-BEARING IN ONE PLACE.
    // `views/inspector.ts` puts ` · ` inside an `aria-hidden` span precisely so
    // the whitespace disappears with the dot when a clause is empty — `[hidden]`
    // removes the element, not the text nodes beside it. A pre-padded constant
    // would put a space back outside the span and start every countless line
    // with one.
    expect(SEPARATOR.trim()).toBe(SEPARATOR);
    expect(SEPARATOR).toHaveLength(1);
  });

  it('is the one this module composes its own lines with', () => {
    // The positive half: the export and the use are the same character. Read off
    // a composed line rather than asserted against a literal, so a future
    // `volumeMetaLine` that respelled the join would fail here.
    expect(volumeMetaLine(VOLUME, formatBytes)).toContain(` ${SEPARATOR} `);
    expect(scanMetaLine(COUNTERS, formatBytes)).toContain(` ${SEPARATOR} `);
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THIS REPLACES A TEST IN `renderer-inspector.test.ts` THAT WATCHED FOR │
   * │  DRIFT INSTEAD OF PREVENTING IT.                                          │
   * │                                                                          │
   * │  `SEPARATOR` was private to `lib/scan-copy.ts`, and `views/status-bar.ts`,│
   * │  `views/breadcrumb.ts` and `views/inspector.ts` had each declared their   │
   * │  own copy — four spellings of one character. The rail's test compared its │
   * │  copy against this file's SOURCE TEXT (gotcha 12's instrument), which is  │
   * │  the honest response to a copy you are not allowed to delete, and it      │
   * │  covered exactly ONE of the three.                                        │
   * │                                                                          │
   * │  The export deletes the copies. What is worth keeping is the RULE, and it │
   * │  belongs over every view rather than over the one a test happens to       │
   * │  import: nothing in `views/` declares a separator again. A fifth spelling │
   * │  would be invisible in review — it is one glyph, it looks right, and it   │
   * │  only reads as a bug when two surfaces disagree in a screenshot.          │
   * │                                                                          │
   * │  ⚠️ IT READS CODE ONLY. Every view that used to declare one now explains  │
   * │  in a COMMENT that it no longer does, quoting the old line; a sweep over  │
   * │  raw source would match the history and fail on the fix.                  │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('is declared in no view, so there is never a fifth spelling', () => {
    const guilty: string[] = [];
    for (const name of readdirSync(VIEWS).filter((f) => f.endsWith('.ts'))) {
      const source = codeOnly(readFileSync(join(VIEWS, name), 'utf8'));
      // ⚠️ THE NAME IS MATCHED EXACTLY, AND A WILDCARD PREFIX IS WRONG HERE.
      // `views/treemap.ts` declares `HOIST_SEPARATOR = ' › '`, which is a
      // DIFFERENT character doing a DIFFERENT job: it joins the links of a
      // hoisted path inside one tile's label (`Users › alex`), where the middle
      // dot joins facts that stand alone. `\w*SEPARATOR` caught it and failed
      // this test on a file that had done nothing wrong — recorded because the
      // obvious "make the regex catch more" is the wrong repair.
      if (/\b(?:const|let|var)\s+SEPARATOR\s*[:=]/.test(source)) {
        guilty.push(`views/${name} — declares its own`);
      }
    }
    expect(
      guilty,
      `A view declared its own separator. Import SEPARATOR from lib/scan-copy.ts:\n  ${guilty.join('\n  ')}`,
    ).toEqual([]);
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THERE WERE SIX SPELLINGS, NOT FOUR, AND TWO OF THEM ARE STILL HERE. │
   * │                                                                          │
   * │  The three named constants are gone — but a constant is only the tidy     │
   * │  half of the problem. Two views carry the CHARACTER ITSELF in code, which │
   * │  is the same second source of truth with nothing to grep for:             │
   * │                                                                          │
   * │    views/about.ts    `Version 0.1.2 · Electron … · Chromium …`, two of    │
   * │                      them inside one template literal.                    │
   * │    views/collector.ts `span.textContent = '·'` — the bin strip's own      │
   * │                      separator element, built rather than composed.       │
   * │                                                                          │
   * │  Neither was in the scope that exported the constant, so neither was      │
   * │  changed: a drive-by edit to a view another agent may hold is how two     │
   * │  agents land in one file. They are LISTED rather than tolerated — the     │
   * │  allowlist is the finding, written where the next person to touch either  │
   * │  file will meet it, and a SEVENTH spelling is a red suite because it will │
   * │  not be on this list.                                                     │
   * │                                                                          │
   * │  ⚠️ AND THE LIST MUST SHRINK, NOT GROW. Deleting a name from it after     │
   * │  fixing that view is the whole point; adding one is the thing this test   │
   * │  exists to make somebody argue for out loud.                              │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('is spelled as a bare character in exactly two views, both recorded', () => {
    const KNOWN: readonly string[] = ['about.ts', 'collector.ts'];
    const found: string[] = [];
    for (const name of readdirSync(VIEWS).filter((f) => f.endsWith('.ts'))) {
      const source = codeOnly(readFileSync(join(VIEWS, name), 'utf8'));
      if (source.includes(SEPARATOR)) found.push(name);
    }
    expect(
      found.filter((name) => !KNOWN.includes(name)),
      "a view spelled '·' in code. Import SEPARATOR from lib/scan-copy.ts instead",
    ).toEqual([]);
    // ⚠️ THE OTHER DIRECTION, SO THE LIST CANNOT ROT. A name left here after its
    // view was fixed is an allowlist quietly excusing a file that no longer
    // needs excusing — which is how an exemption outlives its reason.
    expect(
      KNOWN.filter((name) => !found.includes(name)),
      'this view no longer spells the separator itself — take it off the list',
    ).toEqual([]);
  });
});

// --- The methodology footnote ------------------------------------------------

/**
 * ⚠️ THESE MOVED HERE FROM `renderer-inspector.test.ts` WITH THE CONSTANT.
 * `FOOTNOTE` was declared in `views/inspector.ts`, where the static sweep at the
 * top of this file could not see it, and that view's test carried a voice block
 * written for it BY NAME to cover the gap. In `lib/scan-copy.ts` the sweep
 * judges its voice with every other string in the module, so the hand-written
 * voice assertions are gone — what is left is the two things a sweep cannot
 * know, which are what the sentence must SAY and what it must not.
 */
describe('FOOTNOTE — the honest-accounting promise, at every subject', () => {
  it('states both halves of what the numbers are', () => {
    // ⚠️ BOTH CLAIMS ARE `[verified: source]` RATHER THAN PLAUSIBLE. Allocated
    // rather than apparent sizes is `AGENTS.md`'s founding claim and the one
    // `views/preview.ts` is built around; a second hardlink is attributed
    // EXACTLY zero bytes by the scanner's walker (`ReferenceWalker.swift`).
    expect(FOOTNOTE).toContain('allocated');
    expect(FOOTNOTE).toMatch(/hard links/i);
    expect(FOOTNOTE).toMatch(/once/);
  });

  it('does not claim anything about APFS clones', () => {
    // ⚠️ THE THIRD PART OF THE PROMISE IS CONDITIONAL AND NO CALLER HOLDS THE
    // CONDITION. Whether clones can be told apart is the volume's
    // `cloneMapping` capability, which the rail does not have; an unconditional
    // sentence about it would be the one thing a methodology footnote must not
    // do, which is assert a measurement nobody made.
    expect(FOOTNOTE).not.toMatch(/clone/i);
  });

  it('is swept as prose rather than trusted', () => {
    // ⚠️ THE GUARD ON THE MOVE. The whole argument for relocating this constant
    // is that the sweep can now see it — and `looksLikeProse` is a heuristic
    // that would silently skip it over a `--`, a leading dot or a length under
    // eight. If it is ever filtered out, the voice rules stop applying to the
    // product's accounting claim and nothing else would say so.
    const swept = FILES.find((f) => f.name === 'scan-copy.ts');
    expect(swept, 'lib/scan-copy.ts is not in the sweep at all').toBeDefined();
    const literals = literalsOf(swept!.source).map(({ text }) => text);
    expect(literals, 'FOOTNOTE is not being swept as prose').toContain(FOOTNOTE);
    expect(faults(FOOTNOTE)).toEqual([]);
  });
});

// --- The settings sheet's inventory -----------------------------------------

/**
 * Why an INVENTORY is asserted in the copy test, and not somewhere else.
 *
 * ⚠️ A CONTROL'S LABEL IS COPY, SO A SHEET WITH NO CONTROLS IS A COPY CLAIM —
 * the claim that a set of sentences does not exist. `views/settings.ts`'s header
 * carries the rulings that keep each candidate off the sheet, and a ruling in a
 * comment is a ruling enforced on the days somebody reads the comment. This is
 * the same argument the top of this file makes about the voice rule, one surface
 * further in: the thing being protected is an absence, and an absence is exactly
 * what review is worst at noticing.
 *
 * ⚠️ AND IT IS READ AS TEXT RATHER THAN RENDERED, which is the bargain the first
 * sweep already makes. The suite runs in Node with no DOM, so the question these
 * clauses can answer is what the FILE BUILDS — and for an inventory that is the
 * better question anyway: a control that is never constructed cannot be shown by
 * any state, at any window size, on any screen.
 */
function codeOnly(source: string): string {
  return stripBlockComments(source).replace(/\/\/.*$/gm, '');
}

const settingsSource = codeOnly(readFileSync(join(VIEWS, 'settings.ts'), 'utf8'));

/**
 * Every field of `Prefs`, and where each one's control lives — plus two names
 * that are no longer fields at all.
 *
 * ⚠️ WRITTEN OUT RATHER THAN IMPORTED FROM `shared/ipc.ts`, on this file's own
 * `KINDS` precedent: a list derived from the type would grow silently with it
 * and go on passing, which is the opposite of what an absence test is for. A
 * field added to `Prefs` should force somebody to come here and say, in one
 * word, where its control went.
 *
 * ⚠️ AND THAT IS ALSO WHY `rings` AND `minSweepDeg` STAY ON THE LIST AFTER THE
 * CUT DELETED THEM. A derived list would have dropped them the moment the type
 * did, and the assertion below — that the settings sheet never names either —
 * would have quietly stopped being made. They are the two knobs most likely to
 * be reintroduced by somebody restoring a feature from the sunburst era, so the
 * absence is worth going on checking after the fields are gone.
 *
 * ⚠️ `colourMode` JOINS THEM ON EXACTLY THAT CONVENTION (2026-08-23). It is no
 * longer a field of `Prefs` — the Kind colour mode is removed by user decision —
 * and it is MARKED RETIRED rather than deleted, because a restoration is a
 * `git revert` of one commit and the sheet must not have grown a control for it
 * in the meantime.
 */
const PREFS_FIELDS: readonly { field: string; where: string }[] = [
  { field: 'rings', where: 'nowhere — deleted with the sunburst, not a field of `Prefs` at all' },
  { field: 'minSweepDeg', where: 'the same' },
  { field: 'expandSmaller', where: 'a per-view gesture on the fold, not a global switch' },
  { field: 'depth', where: 'the toolbar (treemap-context.md ruling 5)' },
  {
    field: 'colourMode',
    where:
      'nowhere — RETIRED 2026-08-23 with the Kind colour mode; it was the toolbar, and keys 1 and 2 (ruling 5)',
  },
  { field: 'minTilePx', where: 'nowhere — the honesty floor is design-owned (ruling 7)' },
];

describe('the settings sheet, whose inventory is an absence', () => {
  it('names two labels: what the sheet is, and the way out of it', () => {
    // A third key here would be the name of a control, and there is no third
    // thing on this sheet. `lib/fda-copy.ts` says the same in a comment; this
    // is the half of it that fails a build.
    expect(Object.keys(SETTINGS_LABELS).sort()).toEqual(['close', 'title']);
  });

  /**
   * ⚠️ IT WAS TWO UNTIL THE DESIGN-REVIEW PASS, AND THE THIRD IS A DOOR RATHER
   * THAN A PREFERENCE — WHICH IS WHY THIS NUMBER MOVING DOES NOT WEAKEN THE
   * ABSENCE CLAIM THE REST OF THIS DESCRIBE MAKES.
   *
   * The review took the version chip out of the titlebar, so `About DriveShark…`
   * needed a route and ⌘, is where a macOS user looks for an app's own
   * information when there is nowhere else. A row that opens a panel persists
   * nothing and changes nothing about how the map behaves; every ruling this
   * file checks is about a PREFERENCE, and the two assertions that matter — no
   * form control of any kind, and no preference named — are directly below and
   * unchanged. `[verified: source, views/settings.ts — `aboutRow`, a `.btn`
   * outside `.settings__panel`, hidden while nothing wires `openAbout`]`
   */
  it('builds three buttons: the way out, the one step that presses, and one door', () => {
    const buttons = settingsSource.match(/createElement\('button'\)/g) ?? [];
    expect(
      buttons.length,
      'the close button, the Full Disk Access step action and the About row are the whole of it',
    ).toBe(3);
  });

  it('builds no form control of any kind', () => {
    // ⚠️ THE HEADLINE CLAIM OF `views/settings.ts`, MADE CHECKABLE. "v1 ships
    // with zero behavioural checkboxes" is a sentence in a comment until
    // something refuses to let one be constructed.
    for (const tag of ['input', 'select', 'textarea', 'fieldset']) {
      expect(settingsSource, `a <${tag}> reached the settings sheet`).not.toContain(
        `createElement('${tag}')`,
      );
    }
    expect(settingsSource).not.toContain('checkbox');
  });

  it('never names a preference, including the two the sunburst took with it', () => {
    // ⚠️ THE RINGS ROW IS GONE, AND SO IS THE FOLD THRESHOLD — and neither was
    // ever built, which is the point worth pinning rather than a technicality.
    // `rings` and `minSweepDeg` are not fields of `Prefs` any more: the cut
    // deleted them from the wire, from `main/prefs.ts` and from the editable-key
    // allowlist, so a row for either would be a knob wired to a key nothing
    // reads and nothing stores.
    const named: string[] = [];
    for (const { field, where } of PREFS_FIELDS) {
      if (new RegExp(`\\b${field}\\b`).test(settingsSource)) named.push(`${field} — ${where}`);
    }
    expect(
      named,
      `views/settings.ts reached for a preference. Where each one's control lives:\n  ${named.join('\n  ')}`,
    ).toEqual([]);
  });

  it('never dispatches a change to preferences', () => {
    // The sheet has no action dependency at all — `SettingsDeps` is the Full
    // Disk Access pair and a date formatter. This is that shape held to from the
    // outside, so a control added here cannot quietly acquire a way to persist.
    for (const action of ['setPrefs', 'setDepth', 'setColourMode', 'setFilter', 'PrefsPatch']) {
      expect(settingsSource, `${action} reached the settings sheet`).not.toContain(action);
    }
  });

  it('still hosts the Full Disk Access panel, which is the whole reason it exists', () => {
    // The positive half. Every clause above is satisfied by an empty file, and
    // an empty file is not what this sheet is meant to be.
    expect(settingsSource).toContain('FDA_PANEL_TITLE');
    expect(settingsSource).toContain('fdaSteps(');
    expect(settingsSource).toContain('SETTINGS_LABELS.close');
  });

  it('composes no sentence of its own', () => {
    // ⚠️ THIS FILE'S HEADER, ENFORCED ON ONE VIEW. Strings built inside `views/*`
    // are the sweep's blind spot — "if a sentence appears in a view, that is the
    // bug" — and the settings sheet is the view most likely to grow one, because
    // a control that arrives brings its own label with it.
    const sentences = literalsOf(settingsSource).filter(({ text }) => isSentence(text));
    expect(
      sentences.map(({ text, line }) => `views/settings.ts:${line} — ${text}`),
      'copy belongs in lib/, where the sweep at the top of this file can see it',
    ).toEqual([]);
  });
});
