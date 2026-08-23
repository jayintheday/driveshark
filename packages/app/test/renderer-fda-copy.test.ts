/**
 * renderer-fda-copy.test.ts — the settings surface's two vocabularies.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  WHAT THIS COVERS THAT `renderer-copy.test.ts` DOES NOT.                  │
 * │                                                                          │
 * │  That file's STATIC sweep reads every `src/renderer/lib/*.ts` as text, so │
 * │  `lib/fda-copy.ts` came under it the moment the file landed and its plain │
 * │  literals are already policed. Two gaps remain, and they are this file:   │
 * │                                                                          │
 * │  1. THE COMPOSED VALUE. `fdaMeasuredLine` is a template with an           │
 * │     interpolation in it, which the static sweep names as its own blind    │
 * │     spot — "`Scanning ${name}.` cannot be meaningfully regexed". It is    │
 * │     called here over its whole input domain instead.                      │
 * │                                                                          │
 * │  2. `views/about.ts`. The static sweep reads `lib/` and nothing else, and │
 * │     its header says why — "if a sentence appears in a view, that is the   │
 * │     bug". About's copy is in a view because this agent's scope named no   │
 * │     `lib/about-copy.ts`; it is exported as one object so it can be swept  │
 * │     by hand here. The report proposes the move, which would delete half   │
 * │     of this file.                                                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE RULES BELOW ARE A SECOND COPY OF `renderer-copy.test.ts`'s, AND THAT IS
 * A SCOPE ARTEFACT RATHER THAN A DESIGN. They are not exported from that file
 * and it is outside this agent's scope to change it. Two copies of a rule set
 * drift, so the report proposes lifting them into `test/support/`; until then
 * this copy is deliberately the STRICTER of the two — it adds the demand rule
 * below, which the other has no reason to carry.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FDA_BAND_DISMISS,
  FDA_MEASURED_UNREADABLE,
  FDA_PANEL_TITLE,
  FDA_STEP_ONE,
  FDA_STEP_TWO,
  SETTINGS_LABELS,
  fdaBandBody,
  fdaBody,
  fdaGuidance,
  fdaHeadline,
  fdaMeasuredLine,
  fdaStateOf,
  fdaSteps,
  type FdaState,
} from '../src/renderer/lib/fda-copy.js';
import { ABOUT_COPY, versionLine } from '../src/renderer/views/about.js';

/**
 * Where this file sits, for the two assertions that read a VIEW as text.
 *
 * ⚠️ SOURCE TESTS, ON THE BARGAIN `renderer-chrome.test.ts` STATES AT LENGTH:
 * there is no jsdom in this suite, so "the panel actually prints the version"
 * and "the sheet actually opens the panel" cannot be asserted by mounting
 * anything. The question is what the FILE says, and a string match answers it.
 */
const here = path.dirname(fileURLToPath(import.meta.url));

// --- The rules ---------------------------------------------------------------

/**
 * Proper nouns that are genuinely three capitalised words.
 *
 * ⚠️ AN ALLOWLIST, NOT A WEAKENED RULE. "Full Disk Access" is the exact label of
 * the macOS setting a user has to go and find, and sentence-casing it would send
 * them looking in System Settings for something that is not there. "SIL Open
 * Font License" is the name of a legal document that this product is obliged to
 * name correctly. These are substituted out before the title-case check runs, so
 * the rule stays absolute everywhere else.
 */
const PROPER_NOUNS: readonly RegExp[] = [
  /Full Disk Access/g,
  /System Settings/g,
  /SIL Open Font License/g,
];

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
  {
    pattern: /\/(?:System|Users|Volumes|private|Applications)\//,
    why: 'an absolute path; the paths rule has no "but it is only an example" clause',
  },
];

/**
 * ⚠️ THE DEMAND RULE, AND IT EXISTS ONLY ON THIS SURFACE.
 *
 * `docs/tasks.md` P2.1 is unusually specific: the app "does not demand the
 * permission up front … permission prompts at first launch are how utilities
 * lose users". Everywhere else in the product a firm instruction is fine — the
 * confirm sheet SHOULD be direct. Here it is the failure mode, because this
 * panel is explaining an optional permission on a screen the user opened
 * themselves, and a single "you need to" turns an explanation into a nag.
 *
 * Checked as vocabulary rather than as tone, so it is a rule and not an opinion.
 */
const DEMANDS: readonly RegExp[] = [
  /\byou must\b/i,
  /\byou need to\b/i,
  /\bplease\b/i,
  /\brequired\b/i,
  /\bis necessary\b/i,
  /\bhas to be granted\b/i,
];

type Register = 'sentence' | 'label';

function titleCased(text: string): boolean {
  let stripped = text;
  for (const noun of PROPER_NOUNS) stripped = stripped.replace(noun, 'x');
  return /\b[A-Z][a-z]+ [A-Z][a-z]+ [A-Z][a-z]+/.test(stripped);
}

/** A sentence starts with a capital and has something to say. */
function isSentence(text: string): boolean {
  if (!/^[A-Z]/.test(text)) return false;
  return (text.match(/[A-Za-z]{2,}/g) ?? []).length >= 4;
}

/** Every rule, applied to one string, returning what it broke. */
function faults(text: string, register: Register = 'sentence'): string[] {
  const broken: string[] = [];
  for (const { pattern, why } of BANNED) {
    if (pattern.test(text)) broken.push(`banned vocabulary (${why})`);
  }
  for (const demand of DEMANDS) {
    if (demand.test(text)) broken.push('a demand, on the one surface that may not make one');
  }
  if (/!/.test(text)) broken.push('an exclamation mark');
  if (/\p{Extended_Pictographic}/u.test(text)) broken.push('an emoji');
  if (titleCased(text)) broken.push('Title Case');
  // ⚠️ A LABEL IS NOT A SENTENCE, AND THE FULL-STOP RULE IS THE ONLY RULE THAT
  // CARES. "Open System Settings" is a button's name; a full stop on it would be
  // wrong, because a screen reader reads the punctuation as a pause and no
  // control on the platform is named with one.
  if (register === 'sentence' && isSentence(text) && !/[.…?]$/.test(text)) {
    broken.push('a sentence with no full stop');
  }
  return broken;
}

// --- The three states, longhand ---------------------------------------------

/**
 * ⚠️ WRITTEN OUT RATHER THAN DERIVED FROM THE UNION, AND THAT IS THE POINT.
 * A list built from the type would silently grow with it and go on passing,
 * which is the opposite of what an exhaustiveness test is for. The compile-time
 * assertion below is what keeps it honest: it fails to typecheck the moment the
 * union and this array stop describing the same set, IN EITHER DIRECTION.
 */
const STATES = ['granted', 'denied', 'unmeasured'] as const;

type Exactly<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _statesMatchTheUnion: Exactly<FdaState, (typeof STATES)[number]> = true;

/** A fixed instant, so the golden strings do not depend on the machine's clock. */
const PROBED_AT = '2026-08-16T09:14:00.000Z';
/** Injected in place of `toLocaleString`, so neither does the machine's ICU data. */
const formatWhen = (when: Date): string => `at ${when.toISOString()}`;

/** Everything these two surfaces can be made to say, in one list. */
function everySentence(): { where: string; text: string; register: Register }[] {
  const said: { where: string; text: string; register: Register }[] = [];
  const add = (where: string, text: string): void => {
    said.push({ where, text, register: 'sentence' });
  };
  const addLabel = (where: string, text: string): void => {
    said.push({ where, text, register: 'label' });
  };

  for (const state of STATES) {
    add(`fdaHeadline(${state})`, fdaHeadline(state));
    add(`fdaBody(${state})`, fdaBody(state));
    add(`fdaGuidance(${state})`, fdaGuidance(state));
    for (const step of fdaSteps(state)) {
      addLabel(`fdaSteps(${state}).title`, step.title);
      add(`fdaSteps(${state}).body`, step.body);
      if (step.action !== undefined) addLabel(`fdaSteps(${state}).action`, step.action.label);
    }
  }

  addLabel('FDA_PANEL_TITLE', FDA_PANEL_TITLE);
  addLabel('FDA_BAND_DISMISS.label', FDA_BAND_DISMISS.label);
  addLabel('FDA_BAND_DISMISS.ariaLabel', FDA_BAND_DISMISS.ariaLabel);
  add('fdaBandBody', fdaBandBody('12.4 GB'));
  add('fdaMeasuredLine', fdaMeasuredLine(PROBED_AT, formatWhen));
  add('FDA_MEASURED_UNREADABLE', FDA_MEASURED_UNREADABLE);
  for (const label of Object.values(SETTINGS_LABELS)) addLabel('SETTINGS_LABELS', label);

  addLabel('ABOUT_COPY.wordmark', ABOUT_COPY.wordmark);
  addLabel('ABOUT_COPY.versionLabel', ABOUT_COPY.versionLabel);
  addLabel('ABOUT_COPY.open', ABOUT_COPY.open);
  addLabel('ABOUT_COPY.close', ABOUT_COPY.close);
  add('ABOUT_COPY.cleanRoom', ABOUT_COPY.cleanRoom);
  add('ABOUT_COPY.nonAffiliation', ABOUT_COPY.nonAffiliation);
  add('ABOUT_COPY.fonts', ABOUT_COPY.fonts);
  addLabel(
    'versionLine',
    versionLine({ version: '0.1.2', electronVersion: '31.0.2', chromeVersion: '126.0.6478.61' }),
  );

  return said;
}

describe('the settings surface speaks to a reader, not to a maintainer', () => {
  it('says a meaningful number of things, so an empty sweep fails loudly', () => {
    // The guard on the guard: a sweep that quietly stops finding anything is a
    // test that passes forever while enforcing nothing.
    expect(everySentence().length).toBeGreaterThan(20);
  });

  it('holds every rule over every composed sentence', () => {
    const leaks: string[] = [];
    for (const { where, text, register } of everySentence()) {
      for (const fault of faults(text, register)) leaks.push(`${where} — ${fault}\n      ${text}`);
    }
    expect(leaks, `Copy that breaks docs/design.md's voice reached the product surface:\n  ${leaks.join('\n  ')}`).toEqual(
      [],
    );
  });

  it('never says nothing', () => {
    expect(everySentence().filter(({ text }) => text.trim() === '')).toEqual([]);
  });
});

// --- The state switch --------------------------------------------------------

describe('the Full Disk Access state switch', () => {
  it('answers for every state, with a distinct headline each', () => {
    const headlines = STATES.map(fdaHeadline);
    expect(new Set(headlines).size, `two states share a headline: ${headlines.join(' / ')}`).toBe(
      STATES.length,
    );
  });

  it('gives every state a meaning and something to do', () => {
    for (const state of STATES) {
      // Asserted as a CLAIM rather than a phrasing, so the copy can be reworded
      // without this becoming a spelling exam.
      expect(fdaBody(state).length, state).toBeGreaterThan(30);
      expect(fdaGuidance(state).length, state).toBeGreaterThan(30);
      expect(fdaBody(state), state).not.toEqual(fdaGuidance(state));
    }
  });

  it('ties the denied state to the number the user has already seen', () => {
    // ⚠️ THE ONE ASSERTION IN THIS FILE THAT IS ABOUT A SPECIFIC PHRASE, AND IT
    // EARNS THE EXCEPTION. `hidden space` is the arc on the chart that made the
    // user open this panel; the sentence that connects it to a cause is the
    // whole reason the panel is comprehensible rather than a permission request
    // with no explanation (`docs/tasks.md` P2.1). Reword the sentence freely —
    // but a version of it that has stopped naming the residual has stopped
    // doing its job.
    expect(fdaBody('denied')).toContain('hidden space');
    expect(fdaBody('denied')).toContain('Full Disk Access');
  });

  it('never presents the permission as something the app requires', () => {
    // The rule is enforced over every string by `faults`; this states the claim
    // in one place so the intent survives a refactor of the sweep.
    for (const state of STATES) {
      expect(faults(fdaGuidance(state)), state).toEqual([]);
      expect(fdaGuidance(state), state).toMatch(/nothing to do|works without it|works either way/);
    }
  });
});

// --- The band's own sentence -------------------------------------------------

describe('the docked band"s short form', () => {
  it('leads with the magnitude, which is what the tile leaves to its area', () => {
    // The division of labour between the two surfaces: the tile names the count
    // and the route and draws the size; the band says the size in words. A
    // screen-reader user has no access to the drawn channel at all — ruling 9
    // gives the map one `role="img"` sentence — so the band carrying the number
    // is not decoration, it is the only place a listener can get it.
    expect(fdaBandBody('12.4 GB').startsWith('12.4 GB')).toBe(true);
    expect(fdaBandBody('998 MB')).toContain('998 MB');
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THE CLAUSE THAT MAY NOT BE TRADED FOR PIXELS.                        │
   * │                                                                          │
   * │  This sentence exists because the sheet's 130-character one wrapped to    │
   * │  two lines in a chrome strip and became the band's height. Every future   │
   * │  pass at making it shorter meets the same temptation, and "missing from   │
   * │  the total" is the half that looks most droppable and is the half that    │
   * │  makes this an HONESTY NOTICE rather than a permission request. Without   │
   * │  it the band says a permission is absent; with it, the band says bytes    │
   * │  are unaccounted for and names a cause. Only the second is the product.   │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('keeps the clause that makes it a disclosure rather than a request', () => {
    expect(fdaBandBody('12.4 GB')).toContain('missing from the total');
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ TWO SENTENCES, AND THE BOUNDARY IS AN HONESTY BOUNDARY.              │
   * │                                                                          │
   * │  The first states the shortfall and blames nothing. The second names a    │
   * │  cause for SOME of it. Merging them — "12.4 GB could not be read without  │
   * │  Full Disk Access" — is shorter, reads better, and is FALSE: hidden space │
   * │  exists on a fully-permitted disk (hardlink dedup, a container            │
   * │  accounting for bytes no walk can see), which is exactly why the tile's   │
   * │  own route keys off a REFUSAL COUNT rather than off these bytes. This     │
   * │  test is what stops a tidy-up from making the product's headline claim    │
   * │  wrongly in the one place it is making that claim.                        │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('never attributes the whole shortfall to the permission', () => {
    const text = fdaBandBody('12.4 GB');
    // The size and the permission must not appear in one clause together.
    const [first, ...rest] = text.split('. ');
    expect(first, 'the magnitude sentence must blame nothing').not.toContain('Full Disk Access');
    expect(rest.join('. '), 'the cause must be hedged to SOME folders').toMatch(/\bSome folders\b/);
    // Two sentences, not one — the split above is only meaningful if it split.
    expect(rest.length).toBeGreaterThan(0);
  });

  it('is a second telling of the sheet"s sentence, not a second spelling of it', () => {
    // ⚠️ IT MUST BE MATERIALLY SHORTER, OR IT HAS NO REASON TO EXIST. The whole
    // argument for a band-specific string is that the sheet's paragraph is the
    // wrong object in a 37px strip; a "short form" that is nearly as long is a
    // duplicate of copy that lives somewhere else, which is the drift this
    // codebase keys its copy modules on avoiding.
    const band = fdaBandBody('12.4 GB');
    expect(band.length).toBeLessThan(100);
    // And it agrees with the panel about the cause, in the panel's own words,
    // rather than inventing a third way to say it.
    expect(fdaBody('denied')).toContain('could not be read without Full Disk Access');
    expect(band).toContain('could not be read without Full Disk Access');
  });
});

// --- The band's own button ---------------------------------------------------

describe('the docked band"s dismiss button', () => {
  it('can be spoken to, and the spoken name starts with the visible one', () => {
    // ⚠️ THE PREFIX IS THE ASSERTION, NOT THE WORDING. A control whose
    // accessible name does not contain its visible label cannot be reached by
    // Voice Control's "click Dismiss" — the platform matches the name, and the
    // user is reading the button. Both halves are needed: the eye wants one
    // word beside the sentence it belongs to, and a screen reader arriving at a
    // lone "Dismiss, button" has no idea what would go away.
    expect(FDA_BAND_DISMISS.ariaLabel.startsWith(FDA_BAND_DISMISS.label)).toBe(true);
    expect(FDA_BAND_DISMISS.ariaLabel.length).toBeGreaterThan(FDA_BAND_DISMISS.label.length);
  });

  it('is a label rather than a sentence, in both spellings', () => {
    for (const text of [FDA_BAND_DISMISS.label, FDA_BAND_DISMISS.ariaLabel]) {
      expect(faults(text, 'label')).toEqual([]);
      // No full stop: a screen reader reads the punctuation as a pause, and no
      // control on this platform is named with one.
      expect(text).not.toMatch(/[.…?]$/);
    }
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THE ONE TEST IN THIS FILE THAT READS A COMMENT, AND IT IS HERE       │
   * │  BECAUSE THE COMMENT IS THE PERMISSION SLIP.                              │
   * │                                                                          │
   * │  Nothing in the code stops somebody adding a control that hides a notice  │
   * │  about missing bytes — `FDA_BAND_DISMISS` is two strings. What allows it  │
   * │  to exist is an argument, and that argument shipped for a whole branch    │
   * │  with a false clause in it: "the hatched hidden-space tile is a REAL TILE │
   * │  on the map, sized to the shortfall AND NEVER DROPPED". The tile is laid  │
   * │  at the scan root and nowhere else (`hiddenBytesFor` returns `0n` for any │
   * │  other root), so the carrier the dismissal was justified against is       │
   * │  absent from every zoomed view — which is exactly where the band is now   │
   * │  the only visual disclosure.                                              │
   * │                                                                          │
   * │  A justification that overstates its carriers is worse than none: it      │
   * │  reads as settled and it is what the next person will cite. So the        │
   * │  qualification is pinned. Reword freely; do not delete the scope.         │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('is justified against a tile that only exists at the scan root, and says so', () => {
    const source = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'lib', 'fda-copy.ts'),
      'utf8',
    );
    const at = source.indexOf('FDA_BAND_DISMISS');
    expect(at, 'FDA_BAND_DISMISS has moved and this test is looking in the wrong place').toBeGreaterThan(-1);
    const justification = source.slice(0, at);

    // The retired absolute must not come back. It is quoted in the block above
    // as history; asserting on the live claim rather than on the quotation is
    // why the match is anchored to the phrase and not to the word.
    expect(
      /never dropped, and the Full Disk Access panel/.test(justification),
      'the unqualified "never dropped" claim is back — the tile is scan-root only',
    ).toBe(false);

    // And the scope that replaced it is still stated.
    expect(justification).toMatch(/scan root/i);
    expect(justification).toMatch(/hiddenBytesFor/);
  });

  it('names the notice rather than the permission', () => {
    // ⚠️ WHAT IT MUST NOT SAY. The button hides an EXPLANATION; the shortfall
    // it explains is still on the map as a hatched tile and still in Settings.
    // A name like "Ignore Full Disk Access" would describe a decision about the
    // permission, which is not what pressing it does.
    expect(FDA_BAND_DISMISS.ariaLabel).not.toContain('Full Disk Access');
    expect(FDA_BAND_DISMISS.ariaLabel.toLowerCase()).not.toContain('permission');
  });
});

// --- The two-step flow -------------------------------------------------------

describe('the two-step grant flow', () => {
  it('offers no steps to a state that is already where it needs to be', () => {
    expect(fdaSteps('granted')).toEqual([]);
  });

  it('offers exactly two steps to every state that is not', () => {
    for (const state of ['denied', 'unmeasured'] as const) {
      const steps = fdaSteps(state);
      expect(steps.length, state).toBe(2);
      expect(steps[0]?.title, state).toBe(FDA_STEP_ONE);
      expect(steps[1]?.title, state).toBe(FDA_STEP_TWO);
    }
  });

  it('puts the one button on step one, and nowhere else', () => {
    // ⚠️ THE PAIRING IS THE ASSERTION, on `renderer-copy.test.ts`'s precedent. A
    // step that tells somebody to open System Settings and gives them no way to
    // get there is a sentence that makes the user do the app's work; a second
    // button would be a second primary on one sheet, which `docs/design.md`
    // forbids outright.
    for (const state of ['denied', 'unmeasured'] as const) {
      const withAction = fdaSteps(state).filter((step) => step.action !== undefined);
      expect(withAction.length, state).toBe(1);
      expect(withAction[0]?.action?.token, state).toBe('open-fda-settings');
      expect(fdaSteps(state)[0]?.action, state).toBeDefined();
    }
  });

  it('carries a token rather than an address', () => {
    // The paths rule reaching its last mile: the copy cannot name a place to
    // open, so the view cannot be handed one. A URL here would be a string the
    // page could be made to follow.
    for (const state of STATES) {
      for (const step of fdaSteps(state)) {
        const label = step.action?.label ?? '';
        expect(label).not.toMatch(/^[a-z-]+:\/\//);
        expect(label).not.toContain('/');
      }
    }
  });

  it('says that macOS only hands the permission over at launch', () => {
    // ⚠️ THE MOST USEFUL SENTENCE ON THE PANEL, AND THE ONE MOST LIKELY TO BE
    // EDITED OUT AS PEDANTIC. TCC gives a process its permissions when it
    // starts. Flip the toggle with DriveShark running and the running copy keeps
    // exactly the access it launched with — so the next scan reports the same
    // hidden space and the user concludes the grant did not work. Asserted as a
    // claim about restarting rather than as a phrase.
    const stepTwo = fdaSteps('denied')[1]?.body ?? '';
    expect(stepTwo).toMatch(/quit/i);
    expect(stepTwo).toMatch(/starts|start|again/i);
  });
});

// --- Reading a status off the wire ------------------------------------------

describe('turning a status into a state', () => {
  it('does not report a permission missing on the strength of not having looked', () => {
    // ⚠️ THE POINT OF THE THIRD STATE. The store holds an absent status before
    // the first answer arrives and after a failed request, and rendering that as
    // `denied` would be this product making a claim about somebody's machine
    // that it has not measured — the exact class of thing `AGENTS.md` says costs
    // somebody a day.
    expect(fdaStateOf(null)).toBe('unmeasured');
    expect(fdaStateOf(undefined)).toBe('unmeasured');
  });

  it('reads a measurement either way', () => {
    expect(fdaStateOf({ granted: true, probedAt: PROBED_AT })).toBe('granted');
    expect(fdaStateOf({ granted: false, probedAt: PROBED_AT })).toBe('denied');
  });
});

describe('the measured line', () => {
  it('dates the answer and says why the age is being shown', () => {
    const line = fdaMeasuredLine(PROBED_AT, formatWhen);
    expect(line).toContain('at 2026-08-16T09:14:00.000Z');
    // The honest half: `main/fda.ts` caches deliberately, so this is an
    // observation with an age rather than a live reading, and the sentence has
    // to say so or the age is decoration.
    expect(line).toMatch(/observation|live reading/);
  });

  it('says so rather than printing an epoch when the date cannot be read', () => {
    // A blank reads as a bug and 1970 reads as a fact — `views/preview.ts`'s
    // ruling on the same problem.
    expect(fdaMeasuredLine('not a date', formatWhen)).toBe(FDA_MEASURED_UNREADABLE);
    expect(fdaMeasuredLine('', formatWhen)).toBe(FDA_MEASURED_UNREADABLE);
  });
});

// --- About -------------------------------------------------------------------

describe('About', () => {
  it('prints the version it was handed and composes nothing', () => {
    // ⚠️ ONE SOURCE AND NO FALLBACK. `shared/ipc.ts` records what the
    // alternative cost: Cast Gorilla shipped markup saying "v1.4" over a bundle
    // stamped 0.0.0 with a third value in package.json. `docs/tasks.md` P2.4's
    // criterion is that this matches the version in the DMG, which it can only
    // do by printing what main measured.
    expect(
      versionLine({ version: '0.1.2', electronVersion: '31.0.2', chromeVersion: '126.0.6478.61' }),
    ).toBe('Version 0.1.2 · Electron 31.0.2 · Chromium 126.0.6478.61');
  });

  it('is where the version LIVES, now that the titlebar does not show one', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE DESIGN REVIEW TOOK A BUILD NUMBER OUT OF THE USER"S CHROME,    │
    // │  AND THIS IS THE ASSERTION THAT IT DID NOT TAKE THE NUMBER ITSELF.     │
    // │                                                                      │
    // │  `#app-version` was a version chip parked in the titlebar on every    │
    // │  screen — not a thing a user needs, and certainly not a thing they    │
    // │  can be expected to guess is the only button that opens About. Both   │
    // │  jobs moved: the ROUTE is a row in the settings sheet, reachable by   │
    // │  ⌘, (`views/settings.ts`), and the NUMBER is here, from the same      │
    // │  `__APP_VERSION__` electron-builder stamps into the bundle.           │
    // │                                                                      │
    // │  A panel that lost the version with the chip would leave the product  │
    // │  unable to answer "which build is this" at all, which is P2.4"s whole │
    // │  acceptance criterion.                                                │
    // └───────────────────────────────────────────────────────────────────────┘
    const line = versionLine({
      version: '0.1.2',
      electronVersion: '31.0.2',
      chromeVersion: '126.0.6478.61',
    });
    expect(line).toContain('0.1.2');
    expect(line.startsWith(ABOUT_COPY.versionLabel)).toBe(true);

    // And the panel prints it. A `versionLine` nothing rendered would pass every
    // assertion above and show nobody anything.
    const view = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'about.ts'),
      'utf8',
    );
    expect(view).toContain('version.textContent = versionLine(facts)');
  });

  it('is reachable, and the settings sheet is what reaches it', () => {
    // ⚠️ ONE ROUTE, AND IT IS NOT THE MARKUP"S ANY MORE. About used to be
    // wired to a click on the version chip; the chip is going, so the row is
    // the whole of how anybody opens this panel. `openAbout` is optional
    // because `main.ts` is orchestrator-owned — and the row HIDES while it is
    // unwired, because a door that opens onto nothing is worse than no door.
    const sheet = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'views', 'settings.ts'),
      'utf8',
    );
    expect(sheet).toContain('aboutRow.textContent = ABOUT_COPY.open');
    expect(sheet).toContain('aboutRow.hidden = deps.openAbout === undefined');
    expect(sheet).toContain('deps.openAbout?.()');
    // A <button>, because it performs an action. "A link that is not a link is
    // the accessibility mistake this app is being built against."
    expect(sheet).toContain("const aboutRow = document.createElement('button')");
    expect(sheet).toContain("aboutRow.type = 'button'");
    // NOT the sheet's primary: at most one per view, and on a sheet about a
    // permission the primary belongs to the step that fixes it.
    expect(sheet).toContain("aboutRow.className = 'btn settings__about'");
  });

  it('does not invent a version when it was given an empty one', () => {
    // A missing version renders as missing. A panel that substituted "unknown"
    // or a default would be the one place a wrong version number looks right.
    expect(versionLine({ version: '', electronVersion: '', chromeVersion: '' })).toBe(
      'Version  · Electron  · Chromium ',
    );
  });

  it('says Chromium rather than Chrome', () => {
    // The field is called `chromeVersion` after Electron's `process.versions
    // .chrome`, and Chrome is a different, proprietary product that is not in
    // this bundle. A support conversation starting from the wrong browser name
    // starts one step behind.
    const line = versionLine({ version: '1', electronVersion: '2', chromeVersion: '3' });
    expect(line).toContain('Chromium');
    expect(line).not.toMatch(/Chrome(?!um)/);
  });

  it('makes the clean-room claim narrowly and completely', () => {
    // Two halves, and the second is the one that matters: behaviour was
    // informed by observation, and no code or assets were taken. A sentence
    // with only the first half is an admission; with only the second it is a
    // claim nobody asked about.
    expect(ABOUT_COPY.cleanRoom).toMatch(/observ/i);
    expect(ABOUT_COPY.cleanRoom).toMatch(/no code/i);
    expect(ABOUT_COPY.cleanRoom).toMatch(/assets/i);
  });

  it('states non-affiliation', () => {
    expect(ABOUT_COPY.nonAffiliation).toMatch(/not affiliated/i);
  });

  it('credits all three vendored typefaces and the licence they ship under', () => {
    // ⚠️ THIS ASSERTION HAS NOW BEEN INVERTED TWICE AND IT IS STILL THE SAME
    // RULE: CREDIT WHAT SHIPS, AND NOTHING ELSE. It began by requiring the
    // credit to name Fredoka, Geist and Space Mono under the SIL Open Font
    // License — an obligation rather than a courtesy, because that licence
    // requires itself to travel with the files it covers. The treemap revision
    // retired the faces and deleted the four woff2, so naming any of the three
    // became a claim about software that was not in the bundle and this clause
    // flipped to forbid them. User decision D1 (suite-style pass, 2026-08-23,
    // `docs/briefs/suite-style-context.md`) vendors all three again, with the
    // three OFL texts beside them in `renderer/assets/fonts/`, so the clause
    // returns to its original shape.
    //
    // ⚠️ THE ORDERING IS THE COMPLIANCE ARGUMENT AND IT IS WHAT THIS TEST
    // ACTUALLY DEFENDS. Deleting the licence texts while still naming the faces
    // would move the app from "credits three faces it does not use" to "claims
    // a licence it does not carry" — the worse of the two. So the credit and
    // the texts move in ONE commit: this assertion going red is the signal that
    // somebody changed one without the other.
    for (const face of ['Fredoka', 'Geist', 'Space Mono']) {
      expect(ABOUT_COPY.fonts, `the credit must name ${face}`).toContain(face);
    }
    expect(ABOUT_COPY.fonts).toContain('Open Font License');

    // Non-vacuity, carried over from the inverted form rather than dropped with
    // it. The old clause required the sentence to say something about the
    // SYSTEM faces, and that requirement survives the inversion for a reason
    // the credit itself explains: every stack in tokens.css keeps a system tail
    // and `font-display: swap` means the tail is what actually renders if a
    // woff2 never arrives. A credit naming only the three vendored faces would
    // overstate what the app ships, so the sentence must still say what happens
    // when one does not load.
    expect(ABOUT_COPY.fonts).toMatch(/system/i);
    expect(ABOUT_COPY.fonts.length).toBeGreaterThan(20);
  });

  it('keeps the mascot out of the product surface', () => {
    // `docs/design.md`: "The suite is kawaii. The product surface is not." About
    // is the one screen where a shark would feel harmless, which is exactly why
    // the rule is written down. The emoji rule in `faults` covers the general
    // case; this states the specific one.
    for (const text of Object.values(ABOUT_COPY)) {
      expect(text, text).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(text.toLowerCase(), text).not.toContain('shark!');
    }
  });
});
