/**
 * feedback.ts — keyed banners, transient toasts, and THE announcer.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THREE SURFACES, AND WHICH ONE A MESSAGE BELONGS ON IS DECIDED BY HOW  │
 * │  LONG THE USER NEEDS IT, NOT BY HOW BAD IT IS.                            │
 * │                                                                          │
 * │  BANNER  a condition that is still true. Keyed, so the four conditions   │
 * │          coexist and update in place instead of clobbering one another,  │
 * │          and persistent, because a refusal the user has to ACT on must   │
 * │          not expire while they are reading it.                           │
 * │  TOAST   a thing that happened and is over. Expires, because leaving it  │
 * │          would be a permanent notice about a moment that has passed.     │
 * │  SPEECH  the live region, for a user who is not looking at either.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THIS VIEW IS A CO-TENANT OF `#feedback`, NOT ITS OWNER, AND THAT IS WHY
 * NOTHING HERE CALLS `replaceChildren` ON IT. `views/refusal.ts` mounts its own
 * root into the same element. Each view creates its containers once and touches
 * only those, so neither can delete the other's DOM — which is exactly what a
 * `replaceChildren` on the shared parent would do, intermittently, depending on
 * render order. (A dedicated `#refusal` element would be tidier; it is an
 * element-ids proposal in the accompanying report rather than an edit here,
 * because `index.html` and `element-ids.ts` are orchestrator-owned.)
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ ONE OF THE FOUR BANNER KEYS DOES NOT LIVE IN THAT STACK ANY MORE.     │
 * │                                                                          │
 * │  `#feedback` is `position: fixed` at the window's bottom-left, floating  │
 * │  over the map. That is right for a toast and for a refusal — both are    │
 * │  about a MOMENT, and both go away — and it was wrong for the Full Disk   │
 * │  Access notice, which is a condition that holds for the whole session    │
 * │  and was therefore parked permanently on top of the tiles it exists to   │
 * │  explain — the 2026-08-17 launch pass saw it `[verified: launching]`. In │
 * │  a product whose claim is that every pixel of the canvas is a file, a    │
 * │  card covering a corner of the canvas is not a cosmetic problem.         │
 * │                                                                          │
 * │  So the `fda` key — and only that key — is mounted into the docked       │
 * │  `.status-banner` band between the map and the status bar. Its copy, its │
 * │  severity class, its action button and the announcement that accompanies │
 * │  it are all unchanged: this is a re-dock, not a redesign.                │
 * │                                                                          │
 * │  It has since gained ONE thing, and the calm pass argues it in           │
 * │  `FDA_BAND_DISMISS`: a quiet second button that puts the band down for   │
 * │  the session. A docked band is honest about not covering the map and     │
 * │  still costs a strip of window for a condition that cannot change while  │
 * │  the app runs.                                                           │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE BAND IS UNCONDITIONAL, AND A CONSIDERED REVERSAL SAYS SO. ⚠️⚠️    │
 * │                                                                          │
 * │  The design review moved this notice onto the map — the hidden-space     │
 * │  tile carries `{n} folders unreadable` and `Grant access`, standing on   │
 * │  the very rectangle it is about — and the obvious next step was to show  │
 * │  the band only where that tile cannot appear. That WAS built, on a       │
 * │  predicate over the layout's cells, and it was reversed. The argument is │
 * │  kept below at `fdaTileSpeaks` because it is subtle and correct as far   │
 * │  as it goes; what it gets wrong is who the map is for.                   │
 * │                                                                          │
 * │  THE TWO SURFACES ARE NOT INTERCHANGEABLE. The tile is `fillText` on a   │
 * │  canvas that `docs/accessibility.md` ruling 9 gives ONE `role="img"`     │
 * │  sentence and NO per-tile accessibility elements. The band is real DOM   │
 * │  with a tab stop. So "the tile has it covered" is a claim about somebody │
 * │  who can see: suppressing the band at the scan root replaced the only    │
 * │  persistent, focusable, AT-perceivable disclosure of a shortfall with    │
 * │  pixels, in a product whose second stated reason for existing is real    │
 * │  accessibility. "One disclosure, always present" then held only for      │
 * │  sighted users.                                                          │
 * │                                                                          │
 * │  So the redundancy at the scan root is now the POINT rather than the     │
 * │  cost: one surface for eyes, one for assistive technology, and they      │
 * │  divide the fact rather than repeating it — the tile draws how big and   │
 * │  names the count, the band says how big in words (`fdaBandBody`).        │
 * │                                                                          │
 * │  It is affordable because the strip was quietened first. The decision    │
 * │  was originally weighed against an 81px card with an `--accent` fill;    │
 * │  what stands here is a 37px strip that computes identically to the       │
 * │  status bar `[verified: run 2026-08-17]`. (User decision, reversing an   │
 * │  earlier one on this branch after the accessibility cost was measured.)  │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import type { AppState } from '../store.js';
import type { AppActions, BannerKey, BannerSeverity, Feedback } from './contracts.js';
import { IDS } from '../element-ids.js';
import { el, setText } from './dom.js';
import {
  ANNOUNCE,
  ANNOUNCE_DEBOUNCE_MS,
  formatBytes,
  type BytesFormatter,
} from '../lib/scan-copy.js';
import { FDA_BAND_DISMISS, fdaBandBody } from '../lib/fda-copy.js';
import { actionsFor, bodyFor, mockBannerText } from '../lib/refusal-copy.js';
import { deletionOutcome } from '../lib/collector-copy.js';
import { speakBytes } from '../lib/speech.js';

/** How long a toast stays. Long enough to read a sentence, and no longer. */
const TOAST_MS = 5200;

/**
 * The one banner key that docks instead of floating.
 *
 * A named constant rather than a string literal at the three call sites,
 * because WHICH KEY docks is the decision — `index.html` places one band and
 * this file routes one key into it, and a second key added here without a
 * second band would stack two notices in a slot styled for one.
 */
const DOCKED_KEY: BannerKey = 'fda';

/*
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ `fdaTileSpeaks` — A DELETED PREDICATE, AND ITS ARGUMENT IS KEPT      │
 * │  BECAUSE IT IS A REAL DISTINCTION SOMEBODY WILL OTHERWISE RE-DERIVE.      │
 * │                                                                          │
 * │  It answered "is the map's hidden-space tile currently saying what the    │
 * │  band would say", and `showFdaBand` took it as a third input so that the  │
 * │  band stood down wherever the tile could carry the notice. The decision   │
 * │  it served was reversed on accessibility grounds — see the box at the top │
 * │  of this file — so the code is gone. The reasoning is not, because two    │
 * │  parts of it are load-bearing for anyone who reopens this:                │
 * │                                                                          │
 * │  1. WHICH DATUM ANSWERS "IS THE TILE THERE". Three candidates, and they   │
 * │     are not equally safe. `state.scan.hiddenBytes` is a property of the   │
 * │     SCAN and survives a re-root untouched, so it reads "there is hidden   │
 * │     space" in exactly the zoomed views where no hidden cell is laid —     │
 * │     stale, and stale in the direction that costs the disclosure.          │
 * │     `state.treemap.hiddenBytes` is right but second-hand: a scalar        │
 * │     `main/scan-service.ts` derives beside the layout from its own         │
 * │     spelling of the rule (`isVolumeRoot && held.isVolumeScan`), while the │
 * │     CELL comes from the engine's (`hiddenBytesFor`: not the scan root, or │
 * │     a folder scan, then `0n`) — two spellings of one rule, Gotcha 12's    │
 * │     exact shape. The safe answer was the CELL TABLE, because              │
 * │     `views/treemap.ts` paints from that array and hatches `kind:          │
 * │     'hidden'`, so it cannot disagree with the picture, and `setTreemap`   │
 * │     replaces the wire wholesale so it cannot go stale against a re-root.  │
 * │                                                                          │
 * │  2. PRESENCE IS NOT THE SAME QUESTION AS CARRYING THE WORDS, and testing  │
 * │     presence would have been wrong in the unsafe direction. The band's    │
 * │     `fdaShortfall` keys on HIDDEN BYTES; the tile's route keys on the     │
 * │     REFUSAL COUNT (`offersGrantAccess`). They come apart: hidden space    │
 * │     with no refusal behind it — hardlink dedup, a container accounting    │
 * │     for bytes no walk can see — draws a hatched tile carrying NEITHER     │
 * │     `{n} folders unreadable` NOR `Grant access`, deliberately, because    │
 * │     blaming a permission for it is the nag P2.1 forbids. Suppressing on   │
 * │     presence would have silenced the band against a tile that never       │
 * │     mentions the permission.                                              │
 * │                                                                          │
 * │  ⚠️ AND THE FACT UNDERNEATH BOTH, WHICH OUTLIVES THE DECISION: the engine │
 * │  lays the hidden-space tile AT THE SCAN ROOT AND NOWHERE ELSE.            │
 * │  `hiddenBytesFor` opens with `if (rootId !== view.rootIndex) return 0n`   │
 * │  `[verified: source]`. Any future claim that the tile has this covered is │
 * │  false in every zoomed view, whoever it is being made on behalf of.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

/**
 * Is the docked band on screen?
 *
 * ⚠️ TWO INPUTS, AND ONLY THE FIRST IS ABOUT THE DISK. `fdaShortfall` is
 * untouched by any of this: the condition is still exactly "no grant, a scan has
 * landed, and that scan lost bytes to it", and it goes on being true after a
 * dismissal — the announcement still fires and Settings still explains it. The
 * flag gates the BAND, which is a standing notice in the chrome, and nothing
 * else. See `FDA_BAND_DISMISS` in `lib/fda-copy.ts` for why that is allowed to
 * be dismissible at all.
 *
 * ⚠️ IT TAKES NO INPUT FROM THE MAP, AT ANY ROOT — see the box above for the
 * predicate that used to be here and why it went. The band is the disclosure a
 * screen reader can reach, so it does not stand down for one drawn in pixels.
 */
export function showFdaBand(shortfall: boolean, dismissed: boolean): boolean {
  return shortfall && !dismissed;
}

export interface FeedbackDeps {
  actions: AppActions;
  /**
   * The READ voice, and it finally has a consumer.
   *
   * ⚠️ STILL DELIBERATELY NOT USED FOR SPEECH, WHICH IS THE WHOLE REASON IT IS A
   * SEPARATE FIELD. Main wires the engine's compact `formatBytes` here, and
   * every sentence this view speaks used to be built with it — which is how the
   * ONE surface that is only ever heard came to use the voice written to be
   * read. `docs/accessibility.md` recorded that as an open item; `speakBytes`
   * closed it, and the two formatters have been side by side since, this one
   * with nothing to format. It was carried only because `main.ts` passes it and
   * that file is orchestrator-owned, and the standing proposal was to delete it.
   *
   * ⚠️ WITHDRAW THAT PROPOSAL. The docked band prints `fdaBandBody`, which
   * interpolates a size, and a band is READ — so this is exactly the surface the
   * compact voice was written for. `128.5 GB` is right on a strip and wrong in a
   * live region; the split now has one consumer each.
   */
  formatBytes?: BytesFormatter;
  /**
   * The spoken byte voice. Injected only so a test can pin the sentences; the
   * default is `lib/speech.ts`'s, which is the engine's `formatBytesSpoken`.
   */
  formatBytesSpoken?: BytesFormatter;
}

export function createFeedbackView(deps: FeedbackDeps): Feedback {
  // ⚠️ SPOKEN, NOT COMPACT, AND THIS IS THE WHOLE FIX. `128.5 GB` is read aloud
  // as "seven hundred and forty point five gee bee". Everything below that ends
  // up in the live region formats through here.
  const format = deps.formatBytesSpoken ?? speakBytes;
  // ⚠️ THE OTHER VOICE, AND THE PAIR IS THE POINT. `format` above builds what is
  // HEARD; this builds what is READ, and the docked band is the one surface here
  // that is read rather than spoken. Defaulted to the engine's own so a test can
  // construct this view without wiring a formatter, exactly as `format` is.
  const readBytes = deps.formatBytes ?? formatBytes;
  const root = el(IDS.feedback);
  const announcer = el(IDS.announcer);

  const banners = document.createElement('div');
  banners.className = 'feedback__banners';
  const toasts = document.createElement('div');
  toasts.className = 'feedback__toasts';
  root.append(banners, toasts);

  // ⚠️ AN ORDINARY `el()`, WHICH IS THE WHOLE POINT OF IT HAVING AN id. The
  // band was found by class for one commit, because `element-ids.ts` is
  // orchestrator-owned and this view could not add to it; the lookup was fatal
  // on a miss even then, because the alternative — fall back to the floating
  // stack — would put the notice back on top of the map SILENTLY the day
  // somebody renamed the class in `styles/`, which is the bug it exists to fix
  // wearing the costume of a fallback. `el()` gives that for free and types the
  // id against the contract as well.
  const dock = el(IDS.statusBanner);

  /** One element per live key, so a banner updates in place. */
  const banner = new Map<BannerKey, HTMLElement>();

  /**
   * Whether the user has put the Full Disk Access band down for this session.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE SESSION IS THIS CLOSURE, AND THE TWO ARE THE SAME LIFETIME.    │
   * │                                                                      │
   * │  `main.ts` calls `createFeedbackView` once, at module scope, so this  │
   * │  variable is created when the window loads and dies when it reloads — │
   * │  which is the "until relaunch" the decision asks for, stated by the   │
   * │  code's own shape rather than by a comment. A module-scope `let`      │
   * │  would say the same thing about the app and a different thing about   │
   * │  a test file, where every case would inherit the previous one's       │
   * │  dismissal; nothing is bought by the wider scope.                     │
   * │                                                                      │
   * │  ⚠️ IT IS ONE-WAY. Nothing sets it back — not a rescan, not a re-root, │
   * │  not a new volume, not a grant arriving. "Hide it, then bring it back │
   * │  on the next scan" is the shape of a notice that has not been         │
   * │  dismissed at all, and this app's whole position on this permission   │
   * │  is that it explains once and does not badger.                       │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  let fdaBandDismissed = false;

  /**
   * The pending announcement, and its timer.
   *
   * ⚠️ LAST-WINS, NOT A QUEUE, AND A QUEUE WOULD BE THE WRONG SHAPE. Speech is
   * slower than the events that cause it: a queue read aloud in order would
   * still be describing a scan that finished thirty seconds ago. What a user
   * needs from a live region is the CURRENT state of the app, so a newer
   * message replaces an older one that has not been spoken yet.
   */
  let pending: string | null = null;
  let pendingAssertive = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  // --- What the last render saw, so a CHANGE can be told from a re-render ----
  // ⚠️ EVERY ONE OF THESE EXISTS BECAUSE `render` RUNS ON EVERY STORE
  // NOTIFICATION — ten times a second while a scan walks. Announcing from the
  // state rather than from the transition would speak "scan finished" ten times
  // a second, and the debounce would hide the bug rather than fix it.
  let lastScanId: string | null = null;
  let lastRootId: number | null = null;
  let lastCollectorSignature = '';
  let lastFailedScanJobId: string | null = null;
  const spokenDeleteJobs = new Set<string>();

  // --- What the announcer has already said -----------------------------------
  // ⚠️ SEPARATE FROM THE BANNER TRACKERS ABOVE, AND NOT A DUPLICATE OF THEM. A
  // banner is a CONDITION: it appears, persists while it is true, and is cleared
  // when it stops being true. Speech is an EVENT: it happens once, at the moment
  // the condition arrives. Sharing one tracker would make the banner's clearing
  // rules decide when something gets said a second time.
  let spokenFailedScanJobId: string | null = null;
  let spokenRefusalAt: number | null = null;
  let spokenFdaShortfall = false;

  function speak(): void {
    timer = null;
    const message = pending;
    if (message === null) return;
    pending = null;
    const assertive = pendingAssertive;
    // ⚠️ RESET, OR THE FIRST DELETION MAKES EVERY LATER ANNOUNCEMENT INTERRUPT.
    // `assertive` is reserved for one event; a flag that latches would quietly
    // promote every re-root and every finished scan to it for the rest of the
    // session, which is the failure mode `docs/accessibility.md` describes as
    // making the app unusable rather than accessible.
    pendingAssertive = false;

    // ⚠️ ONE REGION, AND `aria-live` IS FLIPPED FOR THE ASSERTIVE CASE RATHER
    // THAN A SECOND REGION EXISTING. The markup places exactly one announcer
    // (`renderer-element-contract.test.ts` asserts that), and swapping the
    // attribute is the only lever available without an `index.html` change.
    // Support for a mid-flight politeness change is not uniform across screen
    // readers; a dedicated assertive region is the robust form and it is in the
    // report as a Phase 3 proposal, alongside the deletion flow that needs it.
    announcer.setAttribute('aria-live', assertive ? 'assertive' : 'polite');

    // Writing identical text is not a mutation, so nothing would be spoken.
    // Clearing first forces one.
    if (announcer.textContent === message) {
      announcer.textContent = '';
      setTimeout(() => {
        announcer.textContent = message;
      }, 0);
      return;
    }
    announcer.textContent = message;
  }

  function announce(message: string, assertive = false): void {
    pending = message;
    // Assertive wins for the whole pending window: if a deletion outcome and a
    // re-root collide, the one that interrupts is the one that matters.
    pendingAssertive = pendingAssertive || assertive;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(speak, ANNOUNCE_DEBOUNCE_MS);
  }

  function setBanner(key: BannerKey, message: string, severity: BannerSeverity): void {
    let node = banner.get(key);
    if (node === undefined) {
      node = document.createElement('div');
      node.dataset['bannerKey'] = key;
      hostFor(key).append(node);
      banner.set(key, node);
    }
    // ⚠️ THE BAND IS `hidden` WHEN IT IS EMPTY, RATHER THAN LEFT TO A `:empty`
    // RULE IN `styles/`. It occupies a grid row of `.result`, and an empty row
    // that still had padding would be a strip of chrome between the map and the
    // status bar on every scan that has nothing to report — which is the
    // majority of them. `hidden` also takes it out of the accessibility tree,
    // so a screen-reader user does not land in an empty band. (`[hidden]` is
    // `!important` in base.css, so an author `display` on the class cannot
    // quietly beat it — that trap is documented there.)
    if (key === DOCKED_KEY) dock.hidden = false;
    node.className = `banner banner--${severity}`;
    // `role="alert"` is deliberately NOT set. A banner is a condition the user
    // reads when they get to it; the announcer is where interruption lives, and
    // two mechanisms speaking the same event is how a screen reader ends up
    // saying everything twice.
    renderBannerDot(key, node);
    const text = node.querySelector('.banner__text') ?? node.appendChild(textNode());
    setText(text, message);
    renderBannerActions(key, node);
  }

  function textNode(): HTMLElement {
    const p = document.createElement('p');
    p.className = 'banner__text';
    return p;
  }

  /**
   * The docked band's caution dot.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE DOCKED KEY ONLY, AND THAT IS THE SAME BOUNDARY THE STYLESHEET      │
   * │  DRAWS FROM THE OTHER SIDE. The three floating keys keep `.banner`'s 3px   │
   * │  leading severity edge, which is how one card in a stack is told from      │
   * │  another; the band has no stack and had no severity mark at all after      │
   * │  `.status-banner > .banner` reset its border. Two locks on one behaviour:  │
   * │  this guard and the `.status-banner`-scoped rule in `styles/`.             │
   * │                                                                          │
   * │  ⚠️ `aria-hidden`, AND THE ROLE IS WHY RATHER THAN A PREFERENCE. A bare    │
   * │  `<span>` computes to `role="generic"`, which is NAME-PROHIBITED — an      │
   * │  `aria-label` on it would be present, testable and ignored, which is the   │
   * │  exact shape Gotcha 15b records losing twice already. There is nothing to  │
   * │  publish here in any case: the band's sentence names the condition, and a  │
   * │  listener does not need the colour said out loud.                          │
   * │                                                                          │
   * │  ⚠️ `prepend`, NOT `append`, AND IT IS ORDER-INDEPENDENT ON PURPOSE. This  │
   * │  runs before the text node exists on the first paint and after it on every │
   * │  later one; prepending puts the dot first in both cases, so the row is     │
   * │  dot -> sentence -> buttons whichever way it was built.                    │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  function renderBannerDot(key: BannerKey, node: HTMLElement): void {
    if (key !== DOCKED_KEY) return;
    if (node.querySelector('.banner__dot') !== null) return;
    const dot = document.createElement('span');
    dot.className = 'banner__dot';
    dot.setAttribute('aria-hidden', 'true');
    node.prepend(dot);
  }

  /**
   * Which parent a key's card belongs to.
   *
   * One of the four keys docks and three float, and the split is about WHAT
   * THE MESSAGE IS ABOUT rather than about how serious it is — the same kind of
   * rule the header of this file states for banners against toasts. `mock` is a
   * property of the volume list, `scan` is about a walk that has finished,
   * `collector` is about the bin; none of the three is about the picture on
   * screen. The FDA notice is: it explains the hidden-space tile the map is
   * currently drawing, so it belongs to the map's own chrome and not to a card
   * floating over it.
   */
  function hostFor(key: BannerKey): HTMLElement {
    return key === DOCKED_KEY ? dock : banners;
  }

  /**
   * The one banner that carries a control.
   *
   * `Feedback.setBanner` takes a string, so a banner cannot describe its own
   * buttons — which is right for three of the four keys and wrong for `fda`,
   * where the whole point is a one-press route to the setting that fixes it.
   * The pairing lives here rather than in the contract.
   */
  function renderBannerActions(key: BannerKey, node: HTMLElement): void {
    if (key !== 'fda') return;
    if (node.querySelector('.banner__action') !== null) return;
    for (const action of actionsFor('permission-denied')) {
      const button = document.createElement('button');
      button.type = 'button';
      // ┌─────────────────────────────────────────────────────────────────────┐
      // │  ⚠️ `action.primary` IS READ BY THE REFUSAL SHEET AND DELIBERATELY   │
      // │  NOT HERE, WHICH IS WHY THE TERNARY THAT USED TO BE ON THIS LINE IS │
      // │  GONE RATHER THAN INVERTED.                                        │
      // │                                                                    │
      // │  `actionsFor('permission-denied')` marks its one action primary,   │
      // │  and on the sheet that is right — it IS the point of that screen.  │
      // │  In the band it put an `--accent` fill on the result screen, which  │
      // │  made a notice about missing bytes the brightest object in a window │
      // │  whose subject is a field of coloured rectangles. `docs/design.md`  │
      // │  gives the accent FOUR jobs and caps primary at "at most one per    │
      // │  view"; the rail already declines its own on the argument that      │
      // │  inspecting is not an action, and a standing explanation is less of │
      // │  an action than that.                                              │
      // │                                                                    │
      // │  ⚠️ IT WAS THREE JOBS UNTIL THE STYLE-REFERENCE PASS (ruling 21)     │
      // │  ADDED THE CRUMB ROW'S ↑, AND THE COUNT IS UPDATED HERE RATHER THAN │
      // │  LEFT AS A NUMBER THAT USED TO BE TRUE. Nothing about this band     │
      // │  moves with it: job 4 is "the one navigation affordance in a row    │
      // │  that has no other interactive glyph", and this button is neither   │
      // │  a navigation affordance nor alone in its row — it sits beside      │
      // │  `Dismiss`. A larger list of licensed jobs is not a larger licence. │
      // │                                                                    │
      // │  The route is not weakened by the demotion: same button, same       │
      // │  label, same `open-fda-settings` token, same tab stop. Only the     │
      // │  fill goes. Every key that renders actions here is the docked one   │
      // │  (`renderBannerActions` returns early otherwise), so no floating    │
      // │  card loses a primary it had.                                       │
      // └─────────────────────────────────────────────────────────────────────┘
      button.className = 'banner__action btn';
      button.textContent = action.label;
      button.addEventListener('click', () => {
        if (action.token === 'open-fda-settings') deps.actions.openFdaSettings();
      });
      node.append(button);
    }

    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ A REAL BUTTON WITH A NAME, NOT A CORNER GLYPH, AND IT IS THE     │
    // │  QUIET TIER BECAUSE THE OTHER BUTTON IS THE POINT OF THE BAND.      │
    // │                                                                    │
    // │  A bare × is an icon-shaped control with no accessible name, in a   │
    // │  product whose second reason for existing is that the incumbent's   │
    // │  window exposes four accessibility elements. `.btn--quiet` is the   │
    // │  existing tier for "a control that is not what you came here for". │
    // │                                                                    │
    // │  ⚠️ IT DOES NOT COME BACK, AND NOTHING IS ANNOUNCED WHEN IT GOES.   │
    // │  The band's removal is the outcome of a press the user just made,   │
    // │  on a control they were focused on; a live-region sentence saying   │
    // │  so would be the app narrating the user's own action back at them.  │
    // │  Focus lands where the browser puts it when a focused element is    │
    // │  removed, which is the same mechanic every other transient control  │
    // │  in this app already relies on.                                     │
    // └─────────────────────────────────────────────────────────────────────┘
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'banner__action btn btn--quiet';
    dismiss.textContent = FDA_BAND_DISMISS.label;
    dismiss.setAttribute('aria-label', FDA_BAND_DISMISS.ariaLabel);
    dismiss.addEventListener('click', () => {
      fdaBandDismissed = true;
      // Straight away rather than on the next store notification: `render` runs
      // on a notification and a dismissal is not one, so waiting would leave the
      // band up until something else happened to change the state.
      clearBanner(DOCKED_KEY);
    });
    node.append(dismiss);
  }

  function clearBanner(key: BannerKey): void {
    // ⚠️ THE BAND IS HIDDEN WHETHER OR NOT THERE WAS A CARD IN IT. `render`
    // calls `clearBanner('fda')` on every store notification while the
    // condition is false — the map arrives, the grant is present, the scan hid
    // nothing — and an early return before this line would leave the band up
    // after the ONE case that matters: a user granting access and rescanning.
    if (key === DOCKED_KEY) dock.hidden = true;
    const node = banner.get(key);
    if (node === undefined) return;
    node.remove();
    banner.delete(key);
  }

  function toast(message: string, isError = false): void {
    const node = document.createElement('div');
    node.className = `toast${isError ? ' toast--error' : ''}`;
    node.textContent = message;
    toasts.append(node);
    setTimeout(() => node.remove(), TOAST_MS);
  }

  return {
    render(state: Readonly<AppState>): void {
      renderMockBanner(state);
      renderScanBanner(state);
      renderFdaBanner(state);
      announceTransitions(state);
    },
    setBanner,
    clearBanner,
    toast,
    announce,
  };

  // --- Banners --------------------------------------------------------------

  /**
   * ⚠️ ONE VOLUME CARRYING A MOCK REASON MAKES THE WHOLE SCREEN A MOCK, and the
   * banner says so at screen level while every row says so at row level. That
   * is deliberate duplication: the row chip is what somebody reading a number
   * sees, and the banner is what somebody screenshotting the window sees.
   */
  function renderMockBanner(state: Readonly<AppState>): void {
    const mocked = state.volumes.some((volume) => volume.mockReason !== undefined);
    if (mocked) setBanner('mock', mockBannerText(), 'info');
    else clearBanner('mock');
  }

  /**
   * A scan that FAILED after starting. Distinct from `state.refusal`, which is a
   * scan that never started — the two arrive by different routes (a job push
   * versus a rejected request) and mean different things to the user.
   */
  function renderScanBanner(state: Readonly<AppState>): void {
    const running = state.jobs.some((job) => job.kind === 'scan' && job.state === 'running');
    if (running) {
      lastFailedScanJobId = null;
      clearBanner('scan');
      return;
    }
    const failed = state.jobs.find((job) => job.kind === 'scan' && job.state === 'failed');
    if (failed === undefined || failed.state !== 'failed') {
      if (lastFailedScanJobId !== null) {
        lastFailedScanJobId = null;
        clearBanner('scan');
      }
      return;
    }
    if (failed.jobId === lastFailedScanJobId) return;
    lastFailedScanJobId = failed.jobId;
    setBanner('scan', failed.message, 'error');
  }

  /**
   * The permission panel is OFFERED WHERE THE SHORTFALL IS NOTICED, never at
   * launch. `docs/tasks.md` P2.1: "permission prompts at first launch are how
   * utilities lose users". So this needs three things at once — the grant is
   * absent, a scan has landed, and that scan actually lost bytes to it. Without
   * the third condition this is a permanent nag at a user whose disk is fully
   * accounted for anyway.
   */
  function renderFdaBanner(state: Readonly<AppState>): void {
    if (showFdaBand(fdaShortfall(state), fdaBandDismissed)) {
      // ⚠️ THE STRIP'S OWN SENTENCE, NOT THE SHEET'S. `fdaShortfall` has
      // already established `state.scan !== null` and `hiddenBytes > 0`, so
      // the read is safe — and it is the SHORTFALL's bytes rather than the
      // map's, because this notice is about the scan and stands at every root.
      // `lib/fda-copy.ts`'s `fdaBandBody` carries the argument for why the
      // sheet's 130-character paragraph is the wrong object in a chrome strip.
      setBanner('fda', fdaBandBody(readBytes(state.scan?.hiddenBytes ?? 0)), 'warn');
    } else clearBanner('fda');
  }

  /**
   * The three conditions, in one place.
   *
   * ⚠️ EXTRACTED SO THE BANNER AND THE ANNOUNCEMENT CANNOT DISAGREE ABOUT
   * WHETHER THERE IS A SHORTFALL. They are the same condition reaching two
   * different users, and two copies of a three-clause predicate is how one of
   * them ends up drifting — leaving a banner nobody hears, or a sentence with no
   * banner behind it.
   *
   * ⚠️ WHAT THEY MAY DISAGREE ABOUT IS WHETHER TO SHOW IT, AND THAT DIVERGENCE
   * IS DELIBERATE AND ONE-WAY. The band takes one further input — the session
   * dismissal — and it only ever SUPPRESSES; the announcement takes none. So the
   * shortfall is spoken in every state in which it is written, and the reverse
   * does not hold. That asymmetry is the honesty guarantee, and it is the rule
   * any future gating of the band has to keep: no addition to what hides the
   * strip may subtract from what a listener is told.
   *
   * ⚠️ THEY ALSO WORD IT DIFFERENTLY NOW, AND THAT IS NOT DRIFT. The band prints
   * `fdaBandBody`, which leads with the size; the announcer speaks
   * `bodyFor('permission-denied')` immediately after `ANNOUNCE.scanFinished`,
   * which has just quoted the same figure. Repeating it one clause later would
   * be a stutter in a live region. Same fact, same predicate, composed for the
   * surface it arrives on.
   */
  function fdaShortfall(state: Readonly<AppState>): boolean {
    const scan = state.scan;
    return state.fda !== null && !state.fda.granted && scan !== null && scan.hiddenBytes > 0;
  }

  // --- Speech ---------------------------------------------------------------

  /**
   * Derive the announcements from state TRANSITIONS.
   *
   * The picker announces a scan STARTING, because it is the only thing that
   * knows which row was pressed and the sentence names the disk. Everything
   * else is derivable here, which keeps five events from becoming five view
   * files that each remember to speak.
   */
  function announceTransitions(state: Readonly<AppState>): void {
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ ONE UTTERANCE PER PASS, COMPOSED IN READING ORDER, RATHER THAN   │
    // │  SEVERAL `announce` CALLS THAT OVERWRITE ONE ANOTHER.               │
    // │                                                                     │
    // │  Last-wins BETWEEN passes is the design and it stays: a newer state  │
    // │  replaces an older one that has not been spoken yet, because what a  │
    // │  live region owes the user is the CURRENT state of the app rather    │
    // │  than a backlog. Last-wins WITHIN one pass was never the design —    │
    // │  it was a consequence of calling `announce` twice — and it silently  │
    // │  dropped the pairing that matters most in this app: a scan landing   │
    // │  with a Full Disk Access shortfall produces both sentences in the    │
    // │  same notification, and the shortfall is precisely the explanation   │
    // │  for the hidden figure the first sentence just quoted. Spoken        │
    // │  together they are one answer; spoken by overwrite, one of them is   │
    // │  never heard at all.                                                 │
    // │                                                                     │
    // │  Still ONE region, still polite, still debounced. Nothing is queued  │
    // │  and nothing is retained across passes.                              │
    // └─────────────────────────────────────────────────────────────────────┘
    const said: string[] = [];
    const scan = state.scan;

    // 1. A scan that FAILED. `docs/accessibility.md` recorded this as the first
    //    of three real holes: "a failed scan is silent — a failure never sets
    //    the scan state, so it produces a banner and no speech". The job's
    //    `message` is DriveShark's own sentence about what did not happen
    //    ("The scan could not finish."), so it is spoken as written rather than
    //    prefixed — a lead-in would stutter against half of them.
    const failed = state.jobs.find((job) => job.kind === 'scan' && job.state === 'failed');
    if (failed !== undefined && failed.state === 'failed') {
      if (failed.jobId !== spokenFailedScanJobId) {
        spokenFailedScanJobId = failed.jobId;
        said.push(failed.message);
      }
    } else if (spokenFailedScanJobId !== null && !state.jobs.some((job) => job.jobId === spokenFailedScanJobId)) {
      // The job is gone from the list entirely, so a future job reusing nothing
      // of it starts clean. Not reset merely because the banner cleared.
      spokenFailedScanJobId = null;
    }

    // 2. A refusal — a scan that never started, which arrives by a different
    //    route and was equally silent. Keyed on `at`, which is what makes two
    //    identical refusals two events rather than one.
    const refusal = state.refusal;
    if (refusal === null) spokenRefusalAt = null;
    else if (refusal.at !== spokenRefusalAt) {
      spokenRefusalAt = refusal.at;
      said.push(refusal.message);
    }

    // ⚠️ THE FIRST MAP OF A SCAN IS NOT A RE-ROOT, AND TELLING THEM APART IS
    // WHAT KEEPS THE HIDDEN NUMBER AUDIBLE. A scan landing sets `scan` and then
    // a map arrives for its root — two notifications, and with last-wins the
    // re-root sentence would overwrite "scan finished" before either was
    // spoken. Comparing the scan id first means the arrival wins and the root
    // is merely recorded. `applyScanReady` nulls the map, so the recorded root
    // is `null` at that moment however fast the map follows.
    if (scan !== null && scan.scanId !== lastScanId) {
      lastScanId = scan.scanId;
      lastRootId = state.treemap?.rootId ?? null;
      said.push(ANNOUNCE.scanFinished(scan, format));
    } else if (scan === null) {
      lastScanId = null;
      lastRootId = null;
    } else {
      const treemap = state.treemap;
      if (treemap !== null && treemap.rootId !== lastRootId) {
        lastRootId = treemap.rootId;
        said.push(ANNOUNCE.reRooted(treemap.rootName, format, treemap.rootSizeBytes));
      }
    }

    // 3. The Full Disk Access shortfall, IMMEDIATELY AFTER the scan sentence it
    //    explains: "…12.3 gigabytes hidden. Some folders can only be read by an
    //    app you have granted Full Disk Access, so whatever is inside them is
    //    missing from the total." The banner says this to a reader; without
    //    this line nothing said it to a listener.
    //
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THIS BLOCK ASKS `fdaShortfall` AND NOTHING ELSE, AND THE TWO     │
    // │  INPUTS IT DOES NOT TAKE ARE THE POINT.                              │
    // │                                                                      │
    // │  It does not consult `fdaBandDismissed` — a listener who never saw    │
    // │  the band is owed the sentence — and it must never come to consult    │
    // │  anything about the MAP. THE TILE SPEAKS TO EYES ONLY: the map is one │
    // │  `role="img"` canvas with a single sentence and no per-tile           │
    // │  accessibility elements (`docs/accessibility.md`, ruling 9), so       │
    // │  `Grant access` painted with `fillText` is not a disclosure any       │
    // │  assistive technology can reach. That is the argument that reversed   │
    // │  the band's own suppression, and it applies here a fortiori: whatever │
    // │  the chrome decides to hide, this is what a screen-reader user gets.  │
    // │                                                                      │
    // │  ⚠️ AND A SWEEP THAT DELETES THIS BLOCK COMPILES. The predicate and   │
    // │  its one caller go together, so TypeScript reports nothing —          │
    // │  `renderer-chrome.test.ts` pins the pairing by source instead.        │
    // └───────────────────────────────────────────────────────────────────────┘
    const shortfall = fdaShortfall(state);
    if (!shortfall) spokenFdaShortfall = false;
    else if (!spokenFdaShortfall) {
      spokenFdaShortfall = true;
      said.push(bodyFor('permission-denied'));
    }

    const collector = state.collector;
    const signature = `${collector.items.length}:${collector.totalBytes}:${collector.refusedCount}`;
    if (signature !== lastCollectorSignature) {
      // The empty collector at boot is a starting state, not a change somebody
      // made — announcing "0 items staged" on launch is the definition of noise.
      const wasEmpty = lastCollectorSignature === '';
      lastCollectorSignature = signature;
      if (!wasEmpty || collector.items.length > 0) {
        said.push(
          ANNOUNCE.collectorChanged(
            collector.items.length,
            collector.totalBytes,
            collector.refusedCount,
            format,
          ),
        );
      }
    }

    if (said.length > 0) announce(said.join(' '));

    // ⚠️ THE ONE ASSERTIVE ANNOUNCEMENT. A deletion's outcome is per-item —
    // three trashed and two refused is neither a success nor a failure, and a
    // two-string vocabulary would announce it as an unqualified one. When the
    // collector's lastOutcome describes the finished job, the full counted
    // sentence from `collector-copy.ts` is spoken; the old two-string form
    // survives only as the fallback for an outcome that never arrived.
    for (const job of state.jobs) {
      if (job.kind !== 'delete') continue;
      if (job.state === 'running') continue;
      if (spokenDeleteJobs.has(job.jobId)) continue;
      spokenDeleteJobs.add(job.jobId);
      const outcome = state.collector.lastOutcome;
      announce(
        outcome !== null && outcome !== undefined && outcome.jobId === job.jobId
          ? deletionOutcome(outcome)
          : job.state === 'done'
            ? ANNOUNCE.deletionFinished()
            : ANNOUNCE.deletionFailed(),
        true,
      );
    }
  }
}
