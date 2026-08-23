/**
 * views/about.ts — the version, the clean-room notice, and the credits.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ NO MASCOT, AND THAT IS THE SUITE RULE RATHER THAN A LAYOUT CHOICE.    │
 * │                                                                          │
 * │  `docs/design.md`: "The suite is kawaii. The product surface is not." The │
 * │  shark lives in the app icon, the landing page and the Gumroad listing.   │
 * │  About is the one screen where putting him in would feel harmless, which  │
 * │  is exactly why the rule is written down: DriveShark is a utility people  │
 * │  open when their disk is full and they are already annoyed.               │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE VERSION HAS EXACTLY ONE SOURCE AND NO FALLBACK. ⚠️⚠️             │
 * │                                                                          │
 * │  `AboutInfo.version` comes from `__APP_VERSION__`, which Vite substitutes │
 * │  from `packages/app/package.json` — the same field electron-builder       │
 * │  stamps into `CFBundleShortVersionString` and the DMG filename.           │
 * │  `shared/ipc.ts` records what the alternative cost: Cast Gorilla shipped  │
 * │  markup saying "v1.4" over a bundle stamped 0.0.0 with a third value in   │
 * │  package.json, none of them agreeing. So this panel PRINTS WHAT IT IS     │
 * │  GIVEN and never composes a version string of its own — and              │
 * │  `docs/tasks.md` P2.4's criterion is precisely that it "matches the       │
 * │  version in the DMG".                                                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE COPY IS EXPORTED AS `ABOUT_COPY` RATHER THAN INLINED, AND THE REASON IS
 * A TEST. `renderer-copy.test.ts` sweeps `lib/*.ts` as text and holds every
 * string in it to `docs/design.md`'s voice; it does not see `views/*`, and its
 * header says so — "if a sentence appears in a view, that is the bug". This
 * agent's scope names no `lib/about-copy.ts`, so the strings live here as one
 * exported object that `renderer-fda-copy.test.ts` sweeps by importing it. The
 * report proposes the move to `lib/`, which would put them under the automatic
 * sweep instead of a hand-wired one.
 */

import type { View } from './contracts.js';

/**
 * What About needs to know, structurally satisfied by `AboutInfo`.
 *
 * ⚠️ THREE FIELDS RATHER THAN THE CONTRACT'S FIVE, AND THE OMISSION IS
 * DELIBERATE. `scannerSource` and `scannerPresent` are diagnostics about which
 * resolution step won and whether the numbers are measured — the second is
 * already a first-class product state with its own copy and its own chip
 * (`lib/refusal-copy.ts`'s `scanner-missing`, shown on the row beside the
 * invented number). Repeating it here, four clicks away from the chart, would
 * be the quiet place to disclose the loudest fact in the app.
 *
 * Declared here rather than imported from `shared/ipc.ts` because `views/*` may
 * not import the contract (`views/contracts.ts`).
 */
export interface AboutFacts {
  readonly version: string;
  readonly electronVersion: string;
  readonly chromeVersion: string;
}

/**
 * Everything this panel says, in one object.
 *
 * ⚠️ THE CLEAN-ROOM NOTICE IS NOT BOILERPLATE AND MUST NOT BE SOFTENED INTO IT.
 * `AGENTS.md` describes the product as diverging from a paid incumbent it was
 * researched against, and the research is in this repository. The honest claim
 * is narrow and worth making precisely: behaviour was informed by watching what
 * such tools do; nothing was copied. A vaguer sentence would be a weaker claim
 * dressed as a stronger one.
 *
 * ⚠️ AND THE FONT LINE NAMES THREE FACES AGAIN, WHICH IS AN OBLIGATION RATHER
 * THAN A COURTESY. Fredoka, Geist and Space Mono are vendored under the SIL Open
 * Font License, and that licence requires itself to travel with the files it
 * covers — so the three `OFL-*.txt` texts sit beside the four woff2 in
 * `renderer/assets/fonts/`, and this sentence is the half of the obligation a
 * user can actually see.
 *
 * ⚠️⚠️ THE CREDIT AND THE LICENCE TEXTS MOVE IN ONE COMMIT, IN THAT ORDER, AND
 * THIS LINE HAS NOW BEEN WRITTEN THREE TIMES BECAUSE OF IT. It named the three
 * faces originally. The treemap revision set the product in the system's own
 * faces and deleted the woff2, at which point a credit for typefaces the app
 * does not use would have been a false statement dressed as diligence — so the
 * line was rewritten FIRST and only then were the licence texts deleted, because
 * the other order would have moved the app from "credits three faces it does not
 * use" to "claims a licence it does not carry". User decision D1 (suite-style
 * pass, 2026-08-23) returns the faces and this runs the same rule backwards: the
 * texts land in the same commit as this sentence, never after it.
 *
 * The system tails stay in the sentence deliberately. They are not hedging — the
 * stacks in `tokens.css` really do fall back to the system faces, `fonts.css`
 * sets `font-display: swap` so they really are what renders if a woff2 never
 * arrives, and a credit that implied the three faces were the only possibility
 * would overstate what the app ships.
 */
export const ABOUT_COPY = {
  /** The wordmark. A name, set in the display face — never an image. */
  wordmark: 'DriveShark',
  /** Prefixes the one number this panel exists to show. */
  versionLabel: 'Version',
  /**
   * The row in the settings sheet that opens this panel.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE PANEL OWNS ITS OWN NAME, AND THAT IS WHY THIS STRING IS HERE   │
   * │  RATHER THAN IN `lib/fda-copy.ts`'s `SETTINGS_LABELS`.                 │
   * │                                                                       │
   * │  Settings hosts the row; About is what the row is about. A name kept   │
   * │  beside the surface it names cannot drift from it, and the alternative │
   * │  — the sheet holding a string for a panel it does not build — is the   │
   * │  arrangement `views/breadcrumb.ts` argues against generally: two       │
   * │  places deciding what a thing is, and the one that is wrong is always  │
   * │  the one on screen.                                                    │
   * │                                                                       │
   * │  ⚠️ THE ELLIPSIS IS THE PLATFORM'S PROMISE THAT A SURFACE FOLLOWS, and │
   * │  it is the one place in this product where that convention is still    │
   * │  the right one: the bin's `Review` replaced its ellipsis because the   │
   * │  word already named the sheet, and "About DriveShark" names a subject  │
   * │  rather than an action.                                                │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  open: 'About DriveShark…',
  cleanRoom:
    'DriveShark was written from scratch. Its behaviour was informed by observing what disk utilities do, and it contains no code and no assets from any of them.',
  nonAffiliation:
    'DriveShark is not affiliated with, endorsed by, or connected to any other disk utility or the people who make one.',
  fonts:
    'Set in Fredoka, Geist and Space Mono, used under the SIL Open Font License; the licence texts ship beside the font files. If one does not load, the system\'s own faces take over.',
  close: 'Close',
} as const;

/** The panel, as the menu and ⌘, neighbours drive it. */
export interface AboutSheet extends View {
  /**
   * Show it.
   *
   * ⚠️ TAKES THE FACTS RATHER THAN READING THEM FROM THE STORE, on the
   * `views/confirm.ts` precedent. `AppState` carries no `about` slot, and adding
   * one would be a change to an orchestrator-owned file for a panel that is
   * opened by hand and never changes while it is up. Main asks once and hands
   * the answer in.
   */
  open(facts: AboutFacts): void;
  close(): void;
  isOpen(): boolean;
}

/**
 * The version line, as one string.
 *
 * `versionLine({version: '0.1.2', electronVersion: '31.0.2', chromeVersion: '126.0.6478.61'})`
 *   → `Version 0.1.2 · Electron 31.0.2 · Chromium 126.0.6478.61`
 *
 * ⚠️ SPELT `Chromium` RATHER THAN `Chrome`, WHICH IS WHAT THE FIELD IS CALLED.
 * `AboutInfo.chromeVersion` takes its name from Electron's `process.versions
 * .chrome`, and Chrome is a different, proprietary product that is not in this
 * bundle. A support conversation that starts from the wrong browser name starts
 * one step behind.
 *
 * Pure and exported so the composition is a golden string in the test rather
 * than something only a launched window can show you.
 */
export function versionLine(facts: AboutFacts): string {
  return `${ABOUT_COPY.versionLabel} ${facts.version} · Electron ${facts.electronVersion} · Chromium ${facts.chromeVersion}`;
}

function focusables(root: HTMLElement): HTMLElement[] {
  const found = root.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex]:not([tabindex="-1"])');
  return [...found].filter((node) => !node.hidden);
}

export function createAboutSheet(): AboutSheet {
  let open = false;
  let restoreTo: HTMLElement | null = null;

  const scrim = document.createElement('div');
  scrim.className = 'sheet__scrim';
  // Portalled and fixed for `views/confirm.ts`'s two reasons: `body` is a CSS
  // grid, so a naked append becomes an auto-placed row that pushes the window
  // around, and `.chart-well`'s `isolation: isolate` means nothing inside it can
  // climb above a root-level layer however large its z-index.
  scrim.style.position = 'fixed';
  scrim.style.inset = '0';
  scrim.style.zIndex = 'var(--z-sheet, 50)';
  scrim.style.display = 'flex';
  scrim.style.alignItems = 'center';
  scrim.style.justifyContent = 'center';
  scrim.hidden = true;

  const card = document.createElement('div');
  card.className = 'sheet__card about';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');

  const wordmark = document.createElement('h2');
  // The display face's proper job — `docs/design.md` names about as one of the
  // four moments it dresses.
  wordmark.className = 'about__wordmark display';
  wordmark.id = 'about-wordmark';
  wordmark.textContent = ABOUT_COPY.wordmark;
  card.setAttribute('aria-labelledby', wordmark.id);

  // ⚠️ `.num` IS NOT DECORATION HERE. `docs/design.md` puts every version,
  // count and byte figure in the numeric face with tabular figures, so a
  // version somebody is reading back to support lines up digit for digit.
  const version = document.createElement('p');
  version.className = 'about__version num';

  const cleanRoom = document.createElement('p');
  cleanRoom.className = 'about__notice';
  cleanRoom.textContent = ABOUT_COPY.cleanRoom;

  const nonAffiliation = document.createElement('p');
  nonAffiliation.className = 'about__notice';
  nonAffiliation.textContent = ABOUT_COPY.nonAffiliation;

  const fonts = document.createElement('p');
  fonts.className = 'about__credits';
  fonts.textContent = ABOUT_COPY.fonts;

  const actions = document.createElement('div');
  actions.className = 'sheet__actions';

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'btn about__close';
  closeButton.textContent = ABOUT_COPY.close;
  closeButton.addEventListener('click', () => {
    close();
  });
  actions.append(closeButton);

  card.append(wordmark, version, cleanRoom, nonAffiliation, fonts, actions);
  scrim.append(card);

  scrim.addEventListener('click', (event: MouseEvent) => {
    if (event.target === scrim) event.stopPropagation();
  });

  scrim.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'Escape') {
      // ┌───────────────────────────────────────────────────────────────────┐
      // │  ⚠️ SWALLOWED HERE, AND `lib/keymap.ts` STILL DOES NOT KNOW ABOUT  │
      // │  THIS PANEL — WHICH IS NOW A DECISION RATHER THAN A GAP.           │
      // │                                                                   │
      // │  IT READ: "About is not reachable yet — it has no menu item and no │
      // │  chord. The moment main wires one, this panel needs a link in that │
      // │  chain." It has one now: the settings sheet carries an `About      │
      // │  DriveShark…` row, so About opens from ⌘, and nothing else.        │
      // │                                                                   │
      // │  It still takes no place in the documented Escape chain, and the   │
      // │  reason is that it can only ever be the TOP of a stack. It is      │
      // │  opened from a modal that already holds focus, so its own keydown  │
      // │  handler is the first thing any Escape reaches; stopping the event │
      // │  here closes About and leaves Settings up, which is the unwinding  │
      // │  a user who opened two sheets expects. A link in the chain would   │
      // │  be a second answer for a press this handler has already taken —   │
      // │  and `lib/keymap.ts` would have to be told about a state it cannot │
      // │  observe. If About ever becomes reachable from the app menu, that  │
      // │  is the moment it needs a row in the table.                        │
      // └───────────────────────────────────────────────────────────────────┘
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const stops = focusables(card);
    if (stops.length === 0) return;
    event.preventDefault();
    const index = stops.indexOf(document.activeElement as HTMLElement);
    const next = event.shiftKey ? index - 1 : index + 1;
    const wrapped = ((next % stops.length) + stops.length) % stops.length;
    stops[wrapped]?.focus();
  });

  document.body.append(scrim);

  function close(): void {
    if (!open) return;
    open = false;
    scrim.hidden = true;
    restoreTo?.focus();
    restoreTo = null;
  }

  return {
    render(): void {
      // ⚠️ NOTHING, AND UNLIKE THE SETTINGS SHEET THAT IS THE WHOLE STORY. The
      // facts arrive at `open` and cannot change while the panel is up: a
      // version does not move, and neither does the runtime it is running on.
    },

    open(facts: AboutFacts): void {
      if (open) return;
      version.textContent = versionLine(facts);
      restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      open = true;
      scrim.hidden = false;
      closeButton.focus();
    },

    close,
    isOpen: () => open,
  };
}
