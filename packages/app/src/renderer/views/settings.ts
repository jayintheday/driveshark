/**
 * views/settings.ts — ⌘, and, deliberately, almost nothing.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ v1 SHIPS WITH ZERO BEHAVIOURAL CHECKBOXES, AND THE EMPTINESS IS THE  │
 * │  DESIGN RATHER THAN AN UNFINISHED SCREEN. ⚠️⚠️                             │
 * │                                                                          │
 * │  This surface exists to host the Full Disk Access panel. That is its      │
 * │  whole job: a headline, that panel, one door and the button that          │
 * │  dismisses the sheet.                                                     │
 * │                                                                          │
 * │  ⚠️ THE DOOR IS `About DriveShark…`, AND IT IS NOT A COUNTEREXAMPLE TO    │
 * │  ANY OF THE FIVE RULINGS BELOW. Every one of them is about a PREFERENCE — │
 * │  a persisted value with two settings and a consequence for the map. A row │
 * │  that opens a panel changes nothing about how the product behaves; it is  │
 * │  a route, and it is here because the design review took the version chip  │
 * │  out of the titlebar and ⌘, is where a macOS user looks for an app's own  │
 * │  information when there is nowhere else. See `SettingsDeps.openAbout`.    │
 * │                                                                          │
 * │  ⚠️ THE TREEMAP ADDED THREE PERSISTED NUMBERS AND NOT ONE OF THEM         │
 * │  LANDED HERE. `depth`, `minTilePx` and `colourMode` all live in `Prefs`   │
 * │  and all survive a restart, and each was deliberately put somewhere that  │
 * │  is not a settings row. The candidates were considered and each was       │
 * │  ruled out for its own reason, which is worth recording because every     │
 * │  one of them will be proposed again:                                      │
 * │                                                                          │
 * │    · "Show hidden space on the map" — NOT A PREFERENCE. `hidden space`    │
 * │      is the product's central honesty claim; `docs/tasks.md` P0.5         │
 * │      requires it "visible rather than folded away" and `shared/ipc.ts`    │
 * │      says a renderer must not drop the kind. A switch that hides it is a  │
 * │      switch that turns DriveShark into the incumbent it diverges from,    │
 * │      and offering it implies the honest reading is one of two opinions.   │
 * │                                                                          │
 * │    · `expandSmaller` — RULED A NON-PREFERENCE. It is a per-view gesture   │
 * │      on the fold, reachable from the chart and from the keyboard; a       │
 * │      global checkbox for it would be a second, laggy way to do a thing    │
 * │      that already has a direct one, and the two would disagree about      │
 * │      what the current chart is showing.                                   │
 * │                                                                          │
 * │    · `depth` and `colourMode` — CONTROLS, AND THE TOOLBAR HAS THEM.       │
 * │      `docs/briefs/treemap-context.md` ruling 5 puts depth on the bar      │
 * │      over the map and the colour modes beside it, also on keys 1 and 2.   │
 * │      It is `expandSmaller`'s argument with the stakes raised: both change │
 * │      what is on screen at that moment, so a second copy of them four      │
 * │      clicks away would be the slow way to do a thing whose result the     │
 * │      user is already looking at, and the two would disagree about the     │
 * │      map in front of them.                                                │
 * │                                                                          │
 * │    · `minTilePx` — PERSISTED, AND A CONTROL NOWHERE. Ruling 7: it is      │
 * │      the honesty floor, design-owned, one number, and it is on the wire   │
 * │      only so the CLI and the app lay one snapshot out identically. A row  │
 * │      for it would break P2.3's "nothing that needs explaining" in the     │
 * │      most literal way available — the number that decides what folds into │
 * │      "smaller objects" is the one a reader would most need explained and  │
 * │      least be able to judge.                                              │
 * │                                                                          │
 * │    · `rings` and `minSweepDeg` — THE SUNBURST'S, AND THE SUNBURST IS NO   │
 * │      LONGER THE CHART. They were kept out on P2.3's criterion too (a fold │
 * │      threshold in degrees is a unit nobody has an intuition for), and     │
 * │      that argument is now the weaker of the two: the chart they           │
 * │      configured is not the one being drawn, so either row would be a knob │
 * │      wired to nothing. The FIELDS stay in `Prefs` until the cut phase     │
 * │      removes them — the sheet does not wait for a field to disappear      │
 * │      before it stops offering it. ⚠️ AND HAND-EDITING EITHER ONE NOW      │
 * │      CHANGES NOTHING VISIBLE, which is worth knowing before somebody      │
 * │      debugs a preferences file that is behaving exactly as it should.     │
 * │                                                                          │
 * │  `docs/design.md`'s restraint argument, and the researched bar: the       │
 * │  incumbent's entire General tab is ONE checkbox. Every option added here  │
 * │  is one that a mature, paid, single-purpose utility decided not to ship.  │
 * │  If this screen feels thin, that is the correct feeling.                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE MODAL IDIOMS ARE `views/confirm.ts`'s, NOT A SECOND OPINION.      │
 * │                                                                          │
 * │  `role="dialog"` plus `aria-modal`, a focus trap on Tab, focus restored   │
 * │  on close, portalled to the body with `position: fixed` set INLINE. The   │
 * │  two reasons for the portal are that sheet's and are unchanged here:      │
 * │  `body` is a CSS grid, so a naked append becomes an auto-placed row that  │
 * │  pushes the window around; and `.chart-well` sets `isolation: isolate`,   │
 * │  so anything rendered inside it starts a stacking context no z-index can  │
 * │  climb out of.                                                           │
 * │                                                                          │
 * │  ⚠️ ONE DIVERGENCE, AND IT IS THE ESCAPE CHAIN. This sheet closes BEFORE  │
 * │  the preview and AFTER the confirm sheet (`docs/accessibility.md`), and   │
 * │  it is the only modal in the app reachable from BOTH screens — ⌘, works   │
 * │  from the picker, where there is no chart to go up a level in. It        │
 * │  swallows its own Escape as the others do, which is defence in depth;     │
 * │  `lib/keymap.ts`'s `settingsOpen` is what lets the chain be stated in one │
 * │  table rather than inferred from three keydown handlers.                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import type { AppState } from '../store.js';
import { setText } from './dom.js';
import type { View } from './contracts.js';
import { ABOUT_COPY } from './about.js';
import {
  FDA_PANEL_TITLE,
  SETTINGS_LABELS,
  fdaBody,
  fdaGuidance,
  fdaHeadline,
  fdaMeasuredLine,
  fdaStateOf,
  fdaSteps,
  type FdaState,
} from '../lib/fda-copy.js';

/** The sheet, as ⌘, and the menu drive it. */
export interface SettingsSheet extends View {
  open(): void;
  /** Dismiss. Escape and the close button both land here. */
  close(): void;
  /** What makes Escape's ordered chain resolvable. See `lib/keymap.ts`. */
  isOpen(): boolean;
}

export interface SettingsDeps {
  /**
   * Open the Privacy pane at Full Disk Access. Never grants anything — it puts
   * the user in front of the list and stops.
   */
  openFdaSettings(): void;
  /**
   * Ask main to measure Full Disk Access again.
   *
   * ⚠️ CALLED ON OPEN, AND THAT IS THE POINT OF IT. `main/fda.ts` caches the
   * answer deliberately, so a user who granted the permission and came back
   * would otherwise be shown the stale `denied` that sent them to System
   * Settings in the first place — on the one screen where they are looking for
   * confirmation that it worked. Optional until main wires it; the panel is
   * honest about the age of whatever it has either way.
   */
  refreshFda?(): void;
  /**
   * Render an instant in the reader's own locale and timezone.
   *
   * INJECTED on the `formatBytes` precedent every other view follows, so the
   * copy stays pure and testable. Defaults to the platform's own formatting.
   */
  formatWhen?(when: Date): string;
  /**
   * Show the About panel.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THIS SHEET IS ABOUT'S ONLY ROUTE, AND IT REPLACED A WORSE ONE.     │
   * │                                                                       │
   * │  About used to be opened by clicking the version chip in the titlebar  │
   * │  — a build number sitting permanently in the user's chrome, which the  │
   * │  design review found is not a thing a user needs and is certainly not  │
   * │  a thing they can be expected to guess is a button. The number itself  │
   * │  did not disappear with the chip: `views/about.ts`'s `versionLine`     │
   * │  prints it, from the same `__APP_VERSION__` electron-builder stamps    │
   * │  into the bundle, which is the one place it has ever been allowed to   │
   * │  come from.                                                            │
   * │                                                                       │
   * │  ⚠️ SO THE SETTINGS SHEET IS NO LONGER "ZERO BEHAVIOURAL CHECKBOXES    │
   * │  AND A PANEL" — IT IS ZERO CHECKBOXES, A PANEL AND ONE DOOR. The       │
   * │  emptiness argument in this file's header is about PREFERENCES and is  │
   * │  untouched: a row that opens a panel changes nothing about how the     │
   * │  product behaves, and ⌘, is where a macOS user looks for the app's own │
   * │  information when there is nowhere else.                               │
   * │                                                                       │
   * │  ⚠️ OPTIONAL, AND THAT IS ABOUT A FROZEN FILE RATHER THAN ABOUT THE    │
   * │  FEATURE. `main.ts` constructs this sheet and is orchestrator-owned    │
   * │  (AGENTS.md), so a REQUIRED dep would be a change to it landing in     │
   * │  this agent's commit. The row is hidden while it is absent — a door    │
   * │  that opens onto nothing is worse than no door — and the wiring is     │
   * │  proposed in the report as one line.                                   │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  openAbout?(): void;
}

/**
 * Every element inside `root` that can take focus.
 *
 * ⚠️ QUERIED FRESH ON EVERY TAB RATHER THAN CACHED AT OPEN, exactly as
 * `views/confirm.ts` does it and for the same reason: this sheet's step list is
 * rebuilt whenever the status changes, so a cached list would trap focus onto a
 * button that has been replaced — which presents as Tab doing nothing at all.
 */
function focusables(root: HTMLElement): HTMLElement[] {
  const found = root.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex]:not([tabindex="-1"])');
  return [...found].filter((node) => !node.hidden);
}

export function createSettingsSheet(deps: SettingsDeps): SettingsSheet {
  const formatWhen = deps.formatWhen ?? ((when: Date): string => when.toLocaleString());

  let open = false;
  /** Where focus was before the sheet took it, so it can be given back. */
  let restoreTo: HTMLElement | null = null;
  /**
   * What the panel is currently drawn for.
   *
   * ⚠️ `null` MEANS "NOTHING PAINTED YET" AND IS NOT ONE OF THE THREE STATES.
   * `unmeasured` is a legitimate thing to have drawn, so a sentinel that
   * doubled as it would skip the first real paint of that state.
   */
  let painted: FdaState | null = null;
  let paintedProbedAt: string | null = null;
  /**
   * The last state the store handed us, kept whether or not the sheet is up.
   *
   * ⚠️ CACHED FOR ONE REASON: `open()` HAS NO STATE ARGUMENT AND MUST NOT SHOW
   * AN EMPTY PANEL. The store notifies a few times a minute, so a sheet that
   * waited for the next notification to paint would appear blank and then fill
   * in — on the picker screen, where nothing else is changing, it could sit
   * blank indefinitely. `views/inspector.ts` keeps its own `currentState` for
   * the same reason.
   */
  let currentState: Readonly<AppState> | null = null;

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
  card.className = 'sheet__card settings';
  // `role="dialog"` names what it is; `aria-modal` tells the screen reader that
  // everything outside it is inert. See `views/confirm.ts` — without the
  // attribute a VoiceOver user can navigate straight past the sheet into the
  // screen behind it and never learn it opened.
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');

  const headline = document.createElement('h2');
  // The display face, which `docs/design.md` reserves for exactly this: refusal
  // headlines, settings, about and empty states — the moments the app is
  // speaking to a person rather than reporting a number.
  headline.className = 'sheet__headline display';
  headline.id = 'settings-headline';
  headline.textContent = SETTINGS_LABELS.title;
  card.setAttribute('aria-labelledby', headline.id);

  // --- The Full Disk Access panel --------------------------------------------

  // ⚠️ A `section` WITH ITS OWN HEADING RATHER THAN A RUN OF PARAGRAPHS. It is
  // the only region on this sheet, so a screen-reader user should be able to
  // jump to it and read it as a unit; and when a second region is added, the
  // first one having been a bare div is how it silently fails to be one.
  const panel = document.createElement('section');
  panel.className = 'settings__panel';

  const panelTitle = document.createElement('h3');
  panelTitle.className = 'settings__panel-title display';
  panelTitle.id = 'settings-fda-title';
  panelTitle.textContent = FDA_PANEL_TITLE;
  panel.setAttribute('aria-labelledby', panelTitle.id);

  // ⚠️ THE STATUS IS A HEADING, NOT A PARAGRAPH, on the `views/refusal.ts`
  // precedent: the answer to "do I have this permission" is the thing a
  // screen-reader user came here for, and copy they meet halfway through a
  // paragraph is copy they meet by accident.
  const status = document.createElement('h4');
  status.className = 'settings__status';

  /**
   * When it was measured, and why that is stated at all.
   *
   * ⚠️ `aria-live` IS DELIBERATELY ABSENT FROM EVERY ELEMENT IN THIS FILE.
   * `docs/accessibility.md` allows ONE announcer, polite and debounced, plus
   * the picker's `role="status"`; a third region here would speak over the
   * announcer on a screen where the user is already reading. The status changes
   * only while this sheet is open and focused, so it is read on demand.
   */
  const measured = document.createElement('p');
  measured.className = 'settings__measured';

  const body = document.createElement('p');
  body.className = 'settings__body';

  const guidance = document.createElement('p');
  guidance.className = 'settings__guidance';

  // An ordered list, so the numbering is structure rather than two strings that
  // happen to start with a numeral: a screen reader announces the count and the
  // position, which is exactly what a procedure carried out in another
  // application needs.
  const steps = document.createElement('ol');
  steps.className = 'settings__steps';

  panel.append(panelTitle, status, measured, body, steps, guidance);

  // --- The one door: About ---------------------------------------------------

  // ┌───────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️ A ROW, NOT A SECOND PANEL, AND NOT A LINK.                            │
  // │                                                                          │
  // │  It is a <button> because it performs an action — it opens a panel in     │
  // │  this window — and "a link that is not a link is the accessibility        │
  // │  mistake this app is being built against" (`index.html`, about the        │
  // │  identical decision for "All disks"). It is `.btn` rather than            │
  // │  `.btn--primary` for the reason the close button states: at most one      │
  // │  primary per view, and on a sheet whose subject is a permission the       │
  // │  primary belongs to the step that fixes it.                               │
  // │                                                                          │
  // │  ⚠️ IT SITS OUTSIDE `.settings__panel`, WHICH IS AN ACCESSIBILITY POINT   │
  // │  RATHER THAN A LAYOUT ONE. That <section> is labelled "Full Disk Access"; │
  // │  a control about the app's version inside it would be announced as part   │
  // │  of the permission region, which is the quiet way to put a thing in the   │
  // │  wrong place.                                                             │
  // │                                                                          │
  // │  ⚠️ AND IT IS HIDDEN WHEN NOTHING WIRED IT. `focusables()` filters on     │
  // │  `.hidden`, so an unwired row is not a Tab stop either — a door that      │
  // │  opens onto nothing is worse than no door, and worst of all is one only   │
  // │  a keyboard user can find.                                                │
  // └───────────────────────────────────────────────────────────────────────────┘
  const aboutRow = document.createElement('button');
  aboutRow.type = 'button';
  aboutRow.className = 'btn settings__about';
  aboutRow.textContent = ABOUT_COPY.open;
  aboutRow.hidden = deps.openAbout === undefined;
  aboutRow.addEventListener('click', () => {
    deps.openAbout?.();
  });

  // --- The way out -----------------------------------------------------------

  const actions = document.createElement('div');
  actions.className = 'sheet__actions';

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  // ⚠️ NOT `--primary`. `docs/design.md` allows at most one primary per view and
  // reserves the accent for selection; the loudest control on a sheet whose
  // subject is a permission must not be the button that dismisses it. On the
  // states where there IS something to press, that button is Step 1's.
  closeButton.className = 'btn sheet__close';
  closeButton.textContent = SETTINGS_LABELS.close;
  closeButton.addEventListener('click', () => {
    close();
  });

  actions.append(closeButton);
  card.append(headline, panel, aboutRow, actions);
  scrim.append(card);

  // A click on the scrim does not dismiss — `views/confirm.ts`'s ruling, kept
  // for consistency of gesture rather than because this sheet is dangerous. Two
  // sheets that answer a stray click differently is a worse outcome than either
  // behaviour on its own.
  scrim.addEventListener('click', (event: MouseEvent) => {
    if (event.target === scrim) event.stopPropagation();
  });

  scrim.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'Escape') {
      // ⚠️ SWALLOWED HERE AS WELL AS BEING IN THE MAP, AND THE DUPLICATION IS
      // DEFENCE IN DEPTH RATHER THAN A LEFTOVER. `lib/keymap.ts` now resolves
      // Escape to `close-settings` when `settingsOpen` is true, but this sheet
      // holds focus while it is up, so the inspector's keydown listener never
      // fires — and on the PICKER screen there is no inspector mounted at all.
      // Stopping the event keeps exactly one thing happening per keypress.
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;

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
    // Focus goes back where it came from. A modal that closes leaving focus on
    // `document.body` drops a keyboard user at the top of the page.
    restoreTo?.focus();
    restoreTo = null;
  }

  /**
   * Draw the panel for one state.
   *
   * ⚠️ SKIPPED WHEN NOTHING CHANGED, AND NOT AS A MICRO-OPTIMISATION: rebuilding
   * the step list destroys the button inside it, and destroying the element that
   * currently HAS FOCUS drops focus to `document.body` — inside a focus trap,
   * which then has nothing to trap. The store notifies on every job tick while
   * a scan runs, so without this guard the sheet would lose focus several times
   * a second on the exact screen a keyboard user opened deliberately.
   */
  function paint(state: FdaState, probedAt: string | null): void {
    if (painted === state && paintedProbedAt === probedAt) return;
    painted = state;
    paintedProbedAt = probedAt;

    setText(status, fdaHeadline(state));
    setText(body, fdaBody(state));
    setText(guidance, fdaGuidance(state));

    const dated = probedAt === null ? '' : fdaMeasuredLine(probedAt, formatWhen);
    setText(measured, dated);
    measured.toggleAttribute('hidden', dated === '');

    steps.replaceChildren();
    const list = fdaSteps(state);
    steps.toggleAttribute('hidden', list.length === 0);
    for (const step of list) {
      const li = document.createElement('li');
      li.className = 'settings__step';

      const title = document.createElement('h5');
      title.className = 'settings__step-title';
      title.textContent = step.title;

      const text = document.createElement('p');
      text.className = 'settings__step-body';
      text.textContent = step.body;

      li.append(title, text);

      if (step.action !== undefined) {
        const button = document.createElement('button');
        button.type = 'button';
        // The one primary on this sheet, and only in the states that have
        // something to press. `docs/design.md`: at most one per view.
        button.className = 'btn btn--primary settings__step-action';
        button.textContent = step.action.label;
        // ⚠️ A TOKEN DISPATCH RATHER THAN A URL. `lib/fda-copy.ts` carries a
        // token, never an address — the view cannot name a place to open, which
        // is the paths rule reaching its last mile.
        button.addEventListener('click', () => {
          deps.openFdaSettings();
        });
        li.append(button);
      }

      steps.append(li);
    }
  }

  return {
    render(state: Readonly<AppState>): void {
      // ⚠️ THE SHEET IS DRIVEN BY `open`/`close`, NOT BY STATE — a modal derived
      // from the store would re-open itself on the next notification after being
      // dismissed. But its CONTENTS are state, and they are the one thing on
      // this screen that can change while it is up: main re-measures Full Disk
      // Access when the user comes back from System Settings, and the whole
      // point of that round trip is that the answer here changes in front of
      // them.
      // ⚠️ THE CACHE IS UPDATED BEFORE THE EARLY RETURN, NOT AFTER IT. Skipping
      // it while closed would mean `open()` painted from whatever was true the
      // last time somebody had the sheet up, which is worse than blank: a
      // stale-but-plausible permission status is exactly the claim this panel
      // exists to make carefully.
      currentState = state;
      if (!open) return;
      const fda = state.fda;
      paint(fdaStateOf(fda), fda?.probedAt ?? null);
    },

    open(): void {
      if (open) return;
      restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      open = true;
      scrim.hidden = false;
      // Paint from what we already have, so the sheet is never shown empty. The
      // refresh below may replace it a moment later, which is the point of it.
      const fda = currentState?.fda ?? null;
      paint(fdaStateOf(fda), fda?.probedAt ?? null);
      deps.refreshFda?.();
      // ⚠️ INITIAL FOCUS ON THE WAY OUT, NOT ON THE ACTION. `views/preview.ts`'s
      // precedent. The action here LEAVES DRIVESHARK — it puts System Settings
      // in front of the user — and a Return keypress landing on a sheet that
      // opened while somebody was typing must not switch applications.
      closeButton.focus();
    },

    close,
    isOpen: () => open,
  };
}
