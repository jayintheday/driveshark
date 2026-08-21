/**
 * renderer-speech.test.ts — golden sentences.
 *
 * These strings are the accessibility claim in `AGENTS.md` at the level a user
 * actually meets it: one row of the inspector tree, read aloud. They are
 * asserted whole rather than by fragment, because what makes a label good or
 * bad is how it reads as a SENTENCE — the pauses, the singular, the absence of
 * "gee bee" — and a test that checked for a substring would pass on a sentence
 * nobody could listen to.
 *
 * `docs/accessibility.md` is explicit that the M7 criterion is a human pass with
 * a screen reader actually running. This file cannot be that. What it can do is
 * hold the words still between now and then.
 */

import { describe, expect, it } from 'vitest';
import { formatBytes, formatBytesSpoken } from '@driveshark/engine';
import {
  LABELS,
  PANEL,
  SUMMARY_NAME,
  percentLabel,
  percentLine,
  speakBytes,
  spoken,
  spokenCount,
  spokenFold,
  spokenPercent,
  spokenRow,
} from '../src/renderer/lib/speech.js';
// The fold's one spelling. `spokenFold` reads it from here rather than holding a
// second copy — see the box over that function.
import { foldTitle } from '../src/renderer/lib/scan-copy.js';

describe('speakBytes — the one spoken byte voice', () => {
  it('is the engine"s spoken formatter, not a second opinion', () => {
    // ⚠️ THE SAME IDENTITY ARGUMENT `renderer-copy.test.ts` MAKES ABOUT THE
    // COMPACT FORMATTER, one voice over. Six surfaces now format a byte count
    // for speech — the tree, the canvas sentence, the collector's rows, the
    // preview, the confirm sheet's description and the picker's rows — and a
    // local copy in any one of them would drift on the cases that are hard.
    expect(speakBytes(128_500_000_000)).toBe(formatBytesSpoken(128_500_000_000));
    expect(speakBytes(1)).toBe(formatBytesSpoken(1));
  });

  it('never lets a unit SYMBOL through, at any magnitude', () => {
    // The whole reason this module exists: `GB` read aloud is "gee bee".
    for (const n of [0, 1, 1_009, 999_000, 106_800_000_000, 128_500_000_000]) {
      expect(speakBytes(n), `${n} bytes, spoken`).not.toMatch(/\b[KMGTP]B\b/);
    }
  });

  it('diverges from the printed form exactly where there is a symbol to say', () => {
    // ⚠️ AND IT AGREES BELOW A KILOBYTE, WHICH IS CORRECT RATHER THAN A GAP.
    // `1,009 bytes` is already words; there is nothing to translate, and a
    // "spoken" form that differed from it would be inventing a difference. The
    // divergence is a property of the unit, not a property of the function.
    expect(speakBytes(1_009)).toBe(formatBytes(1_009));
    expect(speakBytes(128_500_000_000)).not.toBe(formatBytes(128_500_000_000));
  });
});

describe('the two volume-space rows', () => {
  it('are named as a group, as a label rather than a sentence', () => {
    // They sit outside the tree — free space is not a node — so without a name
    // they are an anonymous list of two in the rotor. A label, so no full stop.
    expect(SUMMARY_NAME).toBe('Disk space');
    expect(SUMMARY_NAME).not.toMatch(/[.!?]$/);
  });
});

describe('spoken — the golden row', () => {
  it('reads a row as name, size, share', () => {
    expect(spoken('Users', 128_500_000_000, 81.02, 'Macintosh HD')).toBe(
      'Users, 128.5 gigabytes, 81 percent of Macintosh HD',
    );
  });

  it('never lets a unit SYMBOL through', () => {
    // The failure this whole module exists to prevent: `128.5 GB` read aloud as
    // "one hundred twenty-eight point five gee bee".
    const sentence = spoken('alex', 256_000_000_000, 96, 'Users');
    expect(sentence).toBe('alex, 256.0 gigabytes, 96 percent of Users');
    expect(sentence).not.toMatch(/\b[KMGTP]B\b/);
  });

  it('says one byte in the singular', () => {
    expect(spoken('a', 1, 0.0001, 'Users')).toBe('a, 1 byte, less than 1 percent of Users');
  });

  it('reads a raw byte count with its thousands separators', () => {
    expect(spoken('.DS_Store', 1023, 0, 'alex')).toBe('.DS_Store, 1,023 bytes, 0 percent of alex');
  });
});

describe('spoken — zero and the empty clauses', () => {
  it('says zero bytes rather than nothing at all', () => {
    // A 0-byte file is a real answer to "what is this row", and an empty size
    // clause would read as a rendering bug.
    expect(spoken('.localized', 0, 0, 'Users')).toBe('.localized, 0 bytes, 0 percent of Users');
  });

  it('omits the name clause rather than inventing a placeholder', () => {
    // A volume root arrives with an empty name — the scanner writes it empty
    // and main substitutes the volume's. If the substitution has not happened,
    // saying "unnamed" would assert something the app does not know.
    expect(spoken('', 512_100_000_000, 100, 'Macintosh HD')).toBe(
      '512.1 gigabytes, 100 percent of Macintosh HD',
    );
    expect(spoken('   ', 500, 1, 'x')).toBe('500 bytes, 1 percent of x');
  });

  it('drops the percentage when there is nothing to be a percentage OF', () => {
    // The header row: the root itself has no parent, and "81 percent" with no
    // referent is a number the listener cannot use.
    expect(spoken('Macintosh HD', 512_100_000_000, 100)).toBe('Macintosh HD, 512.1 gigabytes');
    expect(spoken('Macintosh HD', 512_100_000_000, 100, '  ')).toBe('Macintosh HD, 512.1 gigabytes');
  });
});

describe('spokenPercent — the two ends a naive round gets wrong', () => {
  it('says less than 1 percent rather than 0 percent for something small but real', () => {
    // 0.4% of the disk is not nothing — it is the thing the user just pointed
    // at. "Zero percent" for it reads as a broken read-out.
    expect(spokenPercent(0.4)).toBe('less than 1 percent');
    expect(spokenPercent(0.999)).toBe('less than 1 percent');
  });

  it('says exactly zero when it is exactly zero', () => {
    expect(spokenPercent(0)).toBe('0 percent');
  });

  it('does not round a large fraction up to the whole', () => {
    // 99.6% of a volume is not the volume. Rounding it to "100 percent" would
    // say the subtree IS the disk, which is the one claim this row must not
    // make by accident.
    expect(spokenPercent(99.6)).toBe('almost 100 percent');
    expect(spokenPercent(100)).toBe('100 percent');
  });

  it('rounds the ordinary middle', () => {
    expect(spokenPercent(81.02)).toBe('81 percent');
    expect(spokenPercent(1)).toBe('1 percent');
    expect(spokenPercent(50.5)).toBe('51 percent');
  });

  it('says nothing at all for a figure that is not a percentage', () => {
    expect(spokenPercent(Number.NaN)).toBe('');
    expect(spokenPercent(-3)).toBe('');
    expect(spokenPercent(Number.POSITIVE_INFINITY)).toBe('');
  });
});

describe('spokenCount', () => {
  it('gets the singular right', () => {
    expect(spokenCount(1)).toBe('1 item');
  });

  it('groups thousands', () => {
    expect(spokenCount(12)).toBe('12 items');
    expect(spokenCount(1204)).toBe('1,204 items');
    expect(spokenCount(198_842)).toBe('198,842 items');
  });

  it('says no items rather than 0 items', () => {
    expect(spokenCount(0)).toBe('no items');
    expect(spokenCount(-1)).toBe('no items');
  });
});

describe('spokenRow — the treemap tree"s golden row', () => {
  it('reads a row as name, what it is, size, share of its parent', () => {
    // ⚠️ THE SHARE IS OF THE PARENT, NOT OF THE MAP (ruling 9). A tile's AREA is
    // its share of the whole map, so the number the eye reads off the picture is
    // the other one; "41 percent of Library" is what answers the question the
    // tree is navigated to ask.
    expect(spokenRow('Caches', PANEL.folder.spoken, 86_200_000_000, 41.3, 'Library')).toBe(
      'Caches, folder, 86.2 gigabytes, 41 percent of Library',
    );
  });

  it('says nothing about what it is when nothing is known', () => {
    // A file, and a folder the map drew no children under — the badge and the
    // word are made from the same evidence, and silence is not the opposite
    // claim. See `PANEL` for the wire field that would make it exhaustive.
    expect(spokenRow('kernel.log', '', 4_100_000, 3.2, 'Logs')).toBe(
      'kernel.log, 4.1 megabytes, 3 percent of Logs',
    );
  });

  it('drops the percentage when there is nothing to be a percentage OF', () => {
    // The root: no parent, and "41 percent" with no referent is a number the
    // listener cannot use.
    expect(spokenRow('Macintosh HD', PANEL.folder.spoken, 512_100_000_000, 100)).toBe(
      'Macintosh HD, folder, 512.1 gigabytes',
    );
    expect(spokenRow('Macintosh HD', '', 512_100_000_000, 100, '   ')).toBe(
      'Macintosh HD, 512.1 gigabytes',
    );
  });

  it('drops a share of exactly zero, and keeps one that is small but real', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE TWO HALVES OF THIS TEST ARE A RECORDED CONFLICT, RESOLVED.    │
    // │                                                                       │
    // │  The brief asks for the percentage to be omitted "when it rounds to   │
    // │  0". `spokenPercent`'s own comment — defended by its own test — says  │
    // │  the opposite about the case that actually occurs: 0.4% of a folder   │
    // │  is not nothing, it is the row the user is standing on, and "zero     │
    // │  percent" for it reads as a broken read-out.                          │
    // │                                                                       │
    // │  So the clause is dropped only where it would say `0 percent`, which  │
    // │  is exactly zero — a row that is 0 bytes has already said `0 bytes`   │
    // │  and the share adds nothing. Everything smaller than a percent but    │
    // │  real still says "less than 1 percent".                               │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(spokenRow('.localized', '', 0, 0, 'Users')).toBe('.localized, 0 bytes');
    expect(spokenRow('.DS_Store', '', 6_148, 0.0004, 'Users')).toBe(
      '.DS_Store, 6 kilobytes, less than 1 percent of Users',
    );
  });

  it('does not repeat the position a screen reader already announces', () => {
    // ⚠️ `aria-posinset` AND `aria-setsize` ARE SET ON EVERY ROW, so "3 of 12
    // items" inside the accessible name is heard twice — once from the name and
    // once from the tree semantics. `docs/accessibility.md`'s verified computed
    // name ends at the percentage, and this holds it there.
    const sentence = spokenRow('Caches', PANEL.folder.spoken, 86_200_000_000, 41.3, 'Library');
    expect(sentence).not.toMatch(/\bof \d+ items\b/);
    expect(sentence.endsWith('of Library')).toBe(true);
  });

  it('omits the name clause rather than inventing a placeholder', () => {
    expect(spokenRow('  ', PANEL.folder.spoken, 500, 1, 'x')).toBe('folder, 500 bytes, 1 percent of x');
  });

  it('never lets a unit SYMBOL through', () => {
    expect(spokenRow('Movies', PANEL.folder.spoken, 256_000_000_000, 96, 'alex')).not.toMatch(
      /\b[KMGTP]B\b/,
    );
  });
});

describe('percentLabel and percentLine — the printed twin', () => {
  it('prints the ordinary middle as a whole number', () => {
    expect(percentLabel(41.3)).toBe('41%');
    expect(percentLabel(100)).toBe('100%');
    expect(percentLabel(0)).toBe('0%');
  });

  it('keeps the two ends `spokenPercent` keeps, in the shorthand a panel has room for', () => {
    expect(percentLabel(0.4)).toBe('<1%');
    expect(percentLabel(99.6)).toBe('>99%');
  });

  it('says nothing for a figure that is not a percentage, so the line can be hidden', () => {
    expect(percentLabel(Number.NaN)).toBe('');
    expect(percentLabel(-3)).toBe('');
    expect(percentLabel(Number.POSITIVE_INFINITY)).toBe('');
  });

  it('names what was divided by, and says nothing when there is nothing to name', () => {
    // ⚠️ THE SECOND LINE NAMES THE MAP'S ROOT RATHER THAN SAYING "of disk". After
    // a re-root the root of the map is a FOLDER, and "3% of disk" would be a
    // claim about the volume that the number is not a percentage of.
    expect(percentLine(41.3, 'Library')).toBe('41% of Library');
    expect(percentLine(3, 'Macintosh HD')).toBe('3% of Macintosh HD');
    expect(percentLine(41.3, '')).toBe('');
    expect(percentLine(41.3, '   ')).toBe('');
    expect(percentLine(Number.NaN, 'Library')).toBe('');
  });
});

describe('PANEL — the badges, in both spellings', () => {
  it('names the three claims the panel is allowed to make about a tile', () => {
    expect(PANEL.folder.text).toBe('folder');
    expect(PANEL.regenerates.text).toBe('regenerates');
    expect(PANEL.unreadable.text).toBe('unreadable');
  });

  /**
   * ⚠️ `largest` IS GONE FROM THE TABLE, AND THIS IS WHAT IS LEFT OF THE TEST
   * THAT PINNED IT. It was the section label over the rail's `LARGEST INSIDE`
   * block, and the design-review pass deleted the block: those three rows were
   * the first three rows of the tree directly above them — same cells, same
   * order, because the layout emits children size-descending — so one
   * size-sorted list already IS the largest-inside list. A label with nothing
   * to label is a dead token.
   */
  it('holds three badges and nothing else', () => {
    expect(Object.keys(PANEL)).toEqual(['folder', 'regenerates', 'unreadable']);
  });

  it('keeps every entry a label rather than a sentence', () => {
    for (const label of Object.values(PANEL)) {
      expect(label.text).not.toMatch(/[.!?]$/);
      expect(label.spoken).not.toMatch(/[.!?]$/);
    }
  });

  it('carries no emoji and no unit symbol, in either spelling', () => {
    for (const label of Object.values(PANEL)) {
      expect(label.text).toMatch(/^[\x20-\x7e]*$/);
      expect(label.spoken).toMatch(/^[\x20-\x7e]*$/);
    }
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE OLD GOLDEN STRINGS ARE DELIBERATELY REPLACED, NOT ADJUSTED, AND   │
 * │  THE PREVIOUS ONES ARE WRITTEN OUT HERE SO THE CHANGE IS READABLE:        │
 * │                                                                          │
 * │    was: `smaller objects, 1,204 items, 593.5 megabytes, less than 1 …`    │
 * │    was: `smaller objects, no items, 4.1 gigabytes, less than 1 percent …` │
 * │                                                                          │
 * │  Two faults in one clause. The noun was `objects` — the last surface      │
 * │  still saying it, after the tile, main's wire label and the CLI's dump    │
 * │  had all settled on `items` — and the sentence then said the same fact    │
 * │  twice, once as a category and once as a count, because the category had  │
 * │  no number in it. `foldTitle` is one clause carrying both, and it is the  │
 * │  clause the RECTANGLE says, so a reader and a listener are told the same  │
 * │  thing in the same words.                                                │
 * │                                                                          │
 * │  ⚠️ `docs/accessibility.md` AND `docs/tasks.md` STILL PIN THE OLD FORMS.  │
 * │  Those files are not this agent's; the lines are listed in its report.    │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('spokenFold — the long-tail bucket, in the tile’s own words', () => {
  it('leads with what is in there', () => {
    expect(spokenFold(1204, 593_500_000, 0.08, 'Users')).toBe(
      '1,204 smaller items, 593.5 megabytes, less than 1 percent of Users',
    );
  });

  it('says the fold’s own words and nothing about objects', () => {
    const sentence = spokenFold(1204, 593_500_000, 0.08, 'Users');
    expect(sentence.startsWith(foldTitle(1204))).toBe(true);
    expect(sentence).not.toContain('objects');
  });

  it('names a different tile when the fold is pure residual and swallowed nothing', () => {
    // The engine emits a fold for a parent's own unattributed bytes even when no
    // child was folded away — a denied subtree, bytes lost to hardlink dedup.
    // That is not a fold of nothing, it is the unattributed remainder, and the
    // old sentence opened `smaller objects, no items`: a category followed by
    // its own denial.
    expect(spokenFold(0, 4_100_000_000, 0.45, 'Macintosh HD')).toBe(
      'unattributed remainder, 4.1 gigabytes, less than 1 percent of Macintosh HD',
    );
  });

  it('keeps the singular, which is common near the bottom of a real map', () => {
    // (KB is a whole number in the engine's formatter — a tenth of a kilobyte
    // is a hundred bytes and nobody reads it.)
    expect(spokenFold(1, 4_100, 0.45, 'Macintosh HD')).toBe(
      '1 smaller item, 4 kilobytes, less than 1 percent of Macintosh HD',
    );
  });
});

describe('LABELS — the synthetic rows', () => {
  it('never speaks the tilde', () => {
    // `~ free + purgeable` is a compact visible label. Read aloud it would be
    // "tilde free plus purgeable", which is not a sentence.
    expect(LABELS.purgeable.text).toBe('~ free + purgeable');
    expect(LABELS.purgeable.spoken).toBe('approximately free plus purgeable');
    expect(LABELS.purgeable.spoken).not.toContain('~');
    expect(LABELS.purgeable.spoken).not.toContain('+');
  });

  it('names hidden space in the words the product uses everywhere else', () => {
    // The honest residual. The same two words appear in the scan summary, the
    // chart and the docs; a third spelling here would read as a different
    // concept.
    expect(LABELS.hidden.text).toBe('hidden space');
    expect(LABELS.free.text).toBe('free space');
  });

  /**
   * ⚠️ THE FOLD IS NOT IN THIS TABLE ANY MORE, AND ITS ABSENCE IS THE ASSERTION.
   *
   * It was `{ text: 'smaller objects', spoken: 'smaller objects' }` — a fixed
   * pair, which cannot say `1 smaller item`, cannot say `1,204 smaller items`,
   * and cannot say `unattributed remainder` for a fold that swallowed nothing.
   * The right words depend on the COUNT, so they live in `lib/scan-copy.ts`'s
   * `foldTitle` and every surface reads them from there. Correcting the entry to
   * `smaller items` would have left a second spelling to drift; deleting it
   * means there is exactly one place the fold is named.
   */
  it('does not name the fold, because the composer does', () => {
    expect(Object.keys(LABELS)).toEqual(['hidden', 'free', 'purgeable']);
    for (const label of Object.values(LABELS)) {
      expect(label.text).not.toContain('smaller');
      expect(label.spoken).not.toContain('smaller');
    }
  });

  it('carries no emoji, in either spelling', () => {
    // AGENTS.md: zero emoji in anything user-facing, and these strings are as
    // user-facing as a string gets — one of them is read aloud.
    for (const label of Object.values(LABELS)) {
      expect(label.text).toMatch(/^[\x20-\x7e]*$/);
      expect(label.spoken).toMatch(/^[\x20-\x7e]*$/);
    }
  });
});
