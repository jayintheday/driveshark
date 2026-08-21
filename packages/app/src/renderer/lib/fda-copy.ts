/**
 * lib/fda-copy.ts — what DriveShark says about a permission it will not ask for.
 *
 * Ported in shape from `lib/refusal-copy.ts`: a closed union of states and
 * PARALLEL EXHAUSTIVE SWITCHES over it — the status as a sentence, what it means
 * for the numbers, what to do about it, and the steps to do it with.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EXHAUSTIVENESS IS ENFORCED BY THE ABSENCE OF A `default` ARM, AND     │
 * │  DELETING ONE WOULD BE A SILENT REGRESSION RATHER THAN A TIDY-UP.        │
 * │                                                                          │
 * │  Every function below is a `switch` with no `default` and a declared      │
 * │  return type, so adding a state to the union is a COMPILE ERROR in each   │
 * │  of them (TS2366). A state cannot gain a status line without somebody     │
 * │  also deciding what it means for the accounting and what it offers.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE PANEL EXPLAINS; IT NEVER DEMANDS. ⚠️⚠️                           │
 * │                                                                          │
 * │  `docs/tasks.md` P2.1: "the app does not demand the permission up front — │
 * │  it scans, attributes the shortfall honestly, and offers a panel          │
 * │  explaining how to grant it. Permission prompts at first launch are how   │
 * │  utilities lose users." Every sentence in this file is written against    │
 * │  that: the denied state is a state the product WORKS IN, and the copy     │
 * │  says so in the same breath as it explains what granting would buy. A     │
 * │  sentence here that reads as a nag — or that implies the app is broken    │
 * │  without the grant — is a bug in the copy, not a matter of taste.         │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND IT IS TIED TO A NUMBER THE USER HAS ALREADY SEEN. The reason this panel
 * is comprehensible at all is `hidden space`: the residual is on the chart
 * BEFORE anybody opens settings, so the panel's job is to name the cause of
 * something already noticed rather than to introduce a concept. That is the one
 * sentence in here that must survive any rewording — see `fdaBody('denied')`.
 */

/**
 * Full Disk Access, as this surface has to talk about it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THREE STATES OVER A TWO-STATE WIRE TYPE, AND THE THIRD IS THE HONEST  │
 * │  ONE.                                                                    │
 * │                                                                          │
 * │  `FdaStatus` in `shared/ipc.ts` is `{granted: boolean, probedAt}` — two   │
 * │  states, both of them measurements. But the store holds `FdaStatus |      │
 * │  null`, and the panel can be opened before the answer has arrived or      │
 * │  after the request for it failed. Rendering that as `denied` would be     │
 * │  this product telling somebody their permission is missing on the         │
 * │  strength of not having looked, which is exactly the class of claim       │
 * │  `AGENTS.md` says costs somebody a day.                                   │
 * │                                                                          │
 * │  So "we have not measured" is a state with its own sentences, and         │
 * │  `fdaStateOf` is the only place the absence is turned into one.           │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export type FdaState = 'granted' | 'denied' | 'unmeasured';

/**
 * The facts this module reads, structurally satisfied by `FdaStatus`.
 *
 * ⚠️ DECLARED HERE RATHER THAN IMPORTED FROM `shared/ipc.ts`. `views/*` may not
 * import the contract (`views/contracts.ts` states the rule and gives the
 * reason: a view that can reach the contract is a view that can be handed a
 * channel name), and the view that renders these sentences would have to. A
 * structural type costs two fields and keeps the boundary where it is.
 */
export interface FdaFacts {
  readonly granted: boolean;
  /** ISO 8601, from the probe or from a scanner's first line. */
  readonly probedAt: string;
}

/** The state, or `unmeasured`. Never a guess. */
export function fdaStateOf(status: FdaFacts | null | undefined): FdaState {
  if (status === undefined || status === null) return 'unmeasured';
  return status.granted ? 'granted' : 'denied';
}

/** The panel's own heading. The exact macOS spelling, because a user goes looking for it. */
export const FDA_PANEL_TITLE = 'Full Disk Access';

/**
 * The status, as one sentence.
 *
 * Rendered as a real heading so a screen-reader user can jump to the answer
 * rather than meeting it halfway through a paragraph — the `refusal-copy.ts`
 * rule, for the same reason.
 */
export function fdaHeadline(state: FdaState): string {
  switch (state) {
    case 'granted':
      return 'DriveShark has Full Disk Access.';
    case 'denied':
      return 'DriveShark does not have Full Disk Access.';
    case 'unmeasured':
      return 'DriveShark has not checked for Full Disk Access yet.';
  }
}

/**
 * What it means for the numbers on the chart.
 *
 * ⚠️ THE `denied` SENTENCE IS THE POINT OF THE WHOLE PANEL AND IT NAMES
 * `hidden space` ON PURPOSE. That is the arc the user has already seen and
 * already wondered about; this is the sentence that connects it to a cause they
 * can act on. Rewording it is fine. Dropping the words `hidden space` from it
 * turns the panel back into a permission request with no explanation, which is
 * the thing `docs/tasks.md` P2.1 exists to prevent.
 */
export function fdaBody(state: FdaState): string {
  switch (state) {
    case 'granted':
      return 'Every folder on a scanned disk can be read, so whatever is reported as hidden space is a genuine shortfall rather than a permission this app is missing.';
    case 'denied':
      return 'Some folders could not be read without Full Disk Access. Their size appears as hidden space.';
    case 'unmeasured':
      return 'Nothing has been measured yet, so there is no honest answer to give and none is claimed here. The next scan settles it, because a scan reports whether it could read what it was pointed at.';
  }
}

/**
 * What to do about it — and, in every state, the reassurance that nothing must
 * be done.
 *
 * ⚠️ "SCANNING WORKS WITHOUT IT" APPEARS IN EVERY STATE THAT LACKS THE GRANT,
 * and it is not padding. A panel that explains how to grant a permission and
 * says nothing about the consequence of declining reads as a requirement,
 * whatever its tone. The product's position is that the shortfall is labelled
 * rather than hidden, which is a complete answer on its own.
 */
export function fdaGuidance(state: FdaState): string {
  switch (state) {
    case 'granted':
      return 'There is nothing to do. The permission can be withdrawn again in System Settings at any time, and DriveShark will carry on working — it will simply have more to report as hidden space.';
    case 'denied':
      return 'Scanning works without it, and DriveShark will never ask for it at startup. Granting it makes the accounting more complete; declining it costs a number that is labelled rather than a feature that is missing.';
    case 'unmeasured':
      return 'There is nothing to do. Scanning works either way, and the answer arrives on its own the next time a scan runs.';
  }
}

/** A button a step may carry. A token, never a URL and never a path. */
export type FdaActionToken = 'open-fda-settings';

export interface FdaAction {
  token: FdaActionToken;
  label: string;
}

/**
 * The step titles.
 *
 * ⚠️ NUMBERED, AND THE NUMBERS ARE LOAD-BEARING. This is a procedure carried out
 * in another application, half of it after DriveShark has been quit, so the
 * reader is holding it in their head rather than following it on screen. Two
 * numbered steps is the shape somebody can remember at the moment they stop
 * being able to look at it.
 */
export const FDA_STEP_ONE = 'Step 1';
export const FDA_STEP_TWO = 'Step 2';

/** One step of the grant flow. */
export interface FdaStep {
  /** `Step 1`. A label, not a sentence — see `renderer-fda-copy.test.ts`. */
  title: string;
  body: string;
  /** At most one per step, and only where the step is something to press. */
  action?: FdaAction;
}

/**
 * The two-step grant flow, adapted from the teardown's pattern.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ STEP 2 IS "QUIT AND REOPEN", NOT "DRAG THE APP IN", AND THE           │
 * │  DIVERGENCE FROM THE RESEARCHED PATTERN IS A macOS FACT RATHER THAN A     │
 * │  PREFERENCE.                                                             │
 * │                                                                          │
 * │  The incumbent's panel (research screenshot 12) is two steps: open        │
 * │  System Preferences, then drag the app icon into the list. That was the   │
 * │  interaction on an older macOS. On the versions DriveShark supports the   │
 * │  app is ALREADY in the list and the gesture is a toggle — but the part    │
 * │  that survives, and that almost every app's panel omits, is that TCC      │
 * │  hands the new permission to a process ONLY AT LAUNCH. Flip the toggle    │
 * │  with DriveShark running and the running copy keeps exactly the access it │
 * │  started with, so the next scan reports the same hidden space and the     │
 * │  user concludes the grant did not work.                                  │
 * │                                                                          │
 * │  Saying so is the single most useful sentence on this panel.              │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Empty for `granted`: a state that is already where it needs to be is not
 * given instructions for getting there.
 */
export function fdaSteps(state: FdaState): readonly FdaStep[] {
  switch (state) {
    case 'granted':
      return [];
    case 'denied':
    case 'unmeasured':
      return [
        {
          title: FDA_STEP_ONE,
          body: 'Open the Full Disk Access list in System Settings.',
          action: { token: 'open-fda-settings', label: 'Open System Settings' },
        },
        {
          title: FDA_STEP_TWO,
          body: 'Switch DriveShark on in that list, then quit DriveShark and open it again. macOS hands a new permission to an app only when it next starts, so a copy that is already running keeps the access it launched with.',
        },
      ];
  }
}

/**
 * The docked band's sentence.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ A SECOND, SHORTER TELLING — NOT A SECOND SPELLING OF THE FIRST. ⚠️⚠️  │
 * │                                                                          │
 * │  The band used to print `bodyFor('permission-denied')` from               │
 * │  `lib/refusal-copy.ts`, which is 130 characters because it is written for │
 * │  the REFUSAL SHEET, where a paragraph is the whole content of the screen. │
 * │  In a chrome strip that sentence WAS the height: it wrapped to two lines  │
 * │  at the shipped window and three at the minimum, and the wrapping, not    │
 * │  the card it used to sit in, is what made the band a slab.                │
 * │                                                                          │
 * │  The sheet's sentence is UNCHANGED and still says the whole thing where   │
 * │  there is room for it. This is the strip's telling of the same fact, and  │
 * │  the two are different surfaces rather than two opinions.                 │
 * │                                                                          │
 * │  ⚠️ IT LEADS WITH THE MAGNITUDE, WHICH IS THE ONE THING THE TILE CANNOT   │
 * │  SAY IN WORDS. The hidden-space tile names the COUNT and the ROUTE ("3    │
 * │  folders unreadable" / "Grant access") and leaves the SIZE to its area —  │
 * │  which is exactly the channel a screen-reader user does not have, because │
 * │  ruling 9 gives the map one `role="img"` sentence and no per-tile         │
 * │  elements. So the two surfaces divide the fact rather than repeating it:  │
 * │  the tile draws how big, the band says how big.                          │
 * │                                                                          │
 * │  ⚠️⚠️ TWO SENTENCES, AND THE SPLIT BETWEEN THEM IS AN HONESTY BOUNDARY     │
 * │  RATHER THAN A RHYTHM. ⚠️⚠️                                                │
 * │                                                                          │
 * │  The first states the shortfall and attributes it to nothing. The second  │
 * │  names a cause for SOME of it. They must not be merged, however much      │
 * │  shorter one clause would be: "12.4 GB could not be read without Full     │
 * │  Disk Access" claims the permission accounts for the whole residual, and  │
 * │  it does not. Hidden space exists on a fully-permitted disk — hardlink    │
 * │  dedup, a container accounting for bytes no walk can see — which is the   │
 * │  same fact `offersGrantAccess` in `lib/scan-copy.ts` keys the tile's      │
 * │  route off a REFUSAL COUNT to respect. A band that blamed the permission  │
 * │  for every hidden byte would be the product's own headline claim, stated  │
 * │  wrongly, in the one place it is making that claim.                       │
 * │                                                                          │
 * │  ⚠️ "MISSING FROM THE TOTAL" IS THE CLAUSE THAT MAY NOT BE TRADED FOR     │
 * │  PIXELS. It is what makes this an honesty notice rather than a permission │
 * │  request: the shortfall is DISCLOSED and labelled, not quietly left out.  │
 * │  It survives from the sheet's sentence verbatim for that reason, and a    │
 * │  shorter form that drops it is not a shorter form of this notice.         │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Measured, not felt `[verified: run 2026-08-17, headless Chromium against the
 * shipped stylesheets]`: at the 1240px window the band gives this sentence a
 * 638px slot and it renders 511px wide on ONE line, band height 37.00px. The
 * margin holds across the whole realistic range of the interpolation — from
 * `1.2 GB` (503px) to `1,234.5 TB` (528px) — so about 18 characters of slack
 * remain. At the 980px minimum window it wraps to two lines and the band grows
 * to 47.38px, which is the correct failure: it wraps rather than truncating,
 * because half of this sentence is not a shorter version of it.
 *
 * @param hiddenBytes `ScanReady.hiddenBytes`, already through the app's COMPACT
 *   `formatBytes` — the read voice, not `formatBytesSpoken`. The band is read;
 *   the announcer, which speaks, composes its own sentence from
 *   `lib/refusal-copy.ts` and is deliberately untouched by this.
 */
export function fdaBandBody(hiddenBytes: string): string {
  return `${hiddenBytes} is missing from the total. Some folders could not be read without Full Disk Access.`;
}

/**
 * The docked band's second button.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ DISMISSING THE EXPLANATION NEVER DISMISSES THE SHORTFALL, AND THAT   │
 * │  IS WHAT MAKES THIS BUTTON ALLOWED TO EXIST AT ALL. ⚠️⚠️                   │
 * │                                                                          │
 * │  Honest accounting is one of the two things this product is FOR, so a     │
 * │  control that hides a notice about missing bytes has to be looked at      │
 * │  hard. It survives that look because the band is not the disclosure — but │
 * │  the reason it survives is NOT the one written here until now, and the    │
 * │  retired sentence is kept because it is what the next reader will         │
 * │  re-derive.                                                              │
 * │                                                                          │
 * │  IT READ: *the hatched hidden-space tile is a REAL TILE on the map, sized │
 * │  to the shortfall and never dropped.* THE SECOND HALF OF THAT IS FALSE.   │
 * │  `hiddenBytesFor` in the engine's treemap layout opens with               │
 * │  `if (rootId !== view.rootIndex) return 0n` `[verified: source,           │
 * │  packages/engine/src/layout/treemap.ts]`, so the tile is laid AT THE SCAN │
 * │  ROOT AND NOWHERE ELSE. Zoom into one folder and it is gone. "Never       │
 * │  dropped" was true of the fold rules, which is where it came from, and    │
 * │  was never true of a re-root.                                            │
 * │                                                                          │
 * │  WHAT IS ACTUALLY TRUE, and it is enough:                                 │
 * │                                                                          │
 * │   1. AT THE SCAN ROOT the tile carries the whole notice — the hatch, the  │
 * │      size, `{n} folders unreadable` and `Grant access` — and it CANNOT BE │
 * │      DISMISSED. That is the view the user lands in after a scan and       │
 * │      returns to from every zoom, so the disclosure is waiting at the      │
 * │      volume every time they come back to it.                             │
 * │   2. AWAY FROM IT the band is the carrier, which is why `views/feedback.  │
 * │      ts` shows the band only where the tile is not speaking. The two are  │
 * │      one disclosure taking whichever surface fits the state — never two   │
 * │      notices, and never none.                                            │
 * │   3. Settings' Full Disk Access panel says the whole of this in longer    │
 * │      form whenever it is opened, from a real focusable button that ⌘,     │
 * │      reaches — the route that does not depend on seeing a canvas at all.  │
 * │   4. The spoken sentence is not gated by this flag or by the tile. The    │
 * │      announcement fires from `fdaShortfall` alone.                        │
 * │                                                                          │
 * │  So what the button puts down is ONE SESSION'S WORTH OF THE SUBSTITUTE    │
 * │  CARRIER, in the views where the primary one cannot appear — and the      │
 * │  primary one is undismissable and one keystroke away. That is a narrower  │
 * │  claim than the old sentence made and it is the one that holds.           │
 * │                                                                          │
 * │  What the band is instead is a STANDING condition parked in the chrome:   │
 * │  true for the whole session, unchanged by anything the user does inside   │
 * │  DriveShark, and costing a strip of window after the user has read it and │
 * │  decided. A notice that cannot be put down is a nag, which is exactly     │
 * │  what `docs/tasks.md` P2.1 forbids this permission from becoming. (User   │
 * │  decision, `redesign/treemap` calm pass.)                                 │
 * │                                                                          │
 * │  It is a SESSION dismissal, deliberately not remembered in prefs: the     │
 * │  next launch is a new session and a new chance to notice, and a           │
 * │  permission the user granted in the meantime makes the band never appear  │
 * │  anyway.                                                                 │
 * │                                                                          │
 * │  ⚠️ THE ONE COST THIS DOES NOT COVER, RECORDED RATHER THAN ARGUED AWAY:   │
 * │  carrier 1 is PIXELS. Ruling 9 makes the map a single `role="img"`        │
 * │  canvas with no per-tile accessibility elements, so at the scan root the  │
 * │  undismissable carrier is undismissable only for somebody who can see it. │
 * │  Carriers 3 and 4 are what a VoiceOver user has there, and they are real  │
 * │  — but they are a keystroke and a one-shot utterance, not a standing      │
 * │  notice. See the orchestrator report accompanying this change.           │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE ACCESSIBLE NAME BEGINS WITH THE VISIBLE ONE. `Dismiss` alone is what
 * the eye needs beside the sentence it belongs to; a screen reader arriving at
 * a lone "Dismiss, button" has no idea what would go away. The spoken name adds
 * the object and keeps the visible word as its first word, which is what lets
 * Voice Control's "click Dismiss" still find it.
 */
export const FDA_BAND_DISMISS = {
  label: 'Dismiss',
  ariaLabel: 'Dismiss this notice',
} as const;

/** When the answer could not be dated. A word rather than a blank or an epoch. */
export const FDA_MEASURED_UNREADABLE = 'DriveShark cannot tell when this was last measured.';

/**
 * When the answer was measured, and why it is presented as an observation
 * rather than as a fact.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE AGE IS SHOWN BECAUSE THE ANSWER CAN BE STALE WHILE BEING          │
 * │  CORRECTLY CACHED, AND THE PANEL MUST NOT PRESENT IT FLATLY.              │
 * │                                                                          │
 * │  `main/fda.ts` caches deliberately and says why: the grant can be given   │
 * │  in System Settings while the app is open, so a cached `denied` shown as  │
 * │  a live reading would be wrong on exactly the screen a user reaches after │
 * │  granting it. `FdaStatus.probedAt` exists for this sentence.              │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * @param probedAt ISO 8601, straight off the wire.
 * @param formatWhen Turns it into the reader's own locale and timezone.
 *   INJECTED so this module stays pure and the test is a golden string rather
 *   than a bet on whichever ICU data the machine running the suite has.
 */
export function fdaMeasuredLine(probedAt: string, formatWhen: (when: Date) => string): string {
  const when = new Date(probedAt);
  if (Number.isNaN(when.getTime())) return FDA_MEASURED_UNREADABLE;
  return `Measured ${formatWhen(when)}. The permission can be changed while DriveShark is open, so this is an observation with an age rather than a live reading.`;
}

/**
 * The settings sheet's own furniture.
 *
 * ⚠️ THERE IS NO "PREFERENCES" GROUP HERE BECAUSE THERE ARE NO PREFERENCES.
 * See the header of `views/settings.ts` for the ruling; the absence is the
 * design, and a label announcing the absence would be an apology for it.
 */
export const SETTINGS_LABELS = {
  title: 'Settings',
  close: 'Close settings',
} as const;
