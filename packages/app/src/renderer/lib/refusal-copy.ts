/**
 * refusal-copy.ts — what DriveShark says when it will not, or cannot, do a thing.
 *
 * Ported in shape from BooksyBear's `lib/library-refusal.ts`: a closed union of
 * refusal kinds and PARALLEL EXHAUSTIVE SWITCHES over it — a headline, what it
 * means, what to do about it, and what buttons to offer.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EXHAUSTIVENESS IS ENFORCED BY THE ABSENCE OF A `default` ARM, AND     │
 * │  DELETING ONE WOULD BE A SILENT REGRESSION RATHER THAN A TIDY-UP.        │
 * │                                                                          │
 * │  Every function below is a `switch` with no `default` and a declared      │
 * │  `string` return type. Adding a kind to the union is therefore a COMPILE  │
 * │  ERROR in each of them (TS2366 — the function no longer returns on every  │
 * │  path), which is the point: a state cannot gain a sentence without        │
 * │  somebody also deciding what it means and what it offers. A `default`     │
 * │  arm returning a generic sentence would turn all three of those decisions │
 * │  into one that nobody makes.                                             │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THESE ARE APP-LEVEL REFUSALS AND THEY ARE NOT THE DELETION GUARD'S.
 * `@driveshark/engine`'s `guardPath` has its own `RefusalKind` — `volume-root`,
 * `system-path`, `trash` and the rest — and its own `refusalMessage`, and those
 * sentences belong ON THE COLLECTOR ROW, next to the file they are about. Two
 * vocabularies, deliberately disjoint: `renderer-copy.test.ts` asserts no name
 * appears in both, because one word meaning two things in two places is how a
 * user gets a sentence about a volume root when their disk was unplugged.
 */

/**
 * Why the app is showing a refusal rather than an answer.
 *
 * Each of these is a state the product genuinely has. A kind nothing can ever
 * produce is worse than no kind: it is copy that will never be read, sitting in
 * a switch making the next reader believe the state exists.
 */
export type RefusalKind =
  /**
   * The scanner binary is not there, so nothing on screen was measured.
   * First-class rather than folded into a generic failure: the app still WORKS
   * in this state, and a user who is not told that will conclude it does not.
   */
  | 'scanner-missing'
  /** A walk started and stopped before it had an answer. */
  | 'scan-failed'
  /** The disk went away — unplugged, ejected, or offline. */
  | 'volume-unavailable'
  /** macOS refused the read. Full Disk Access is the lever. */
  | 'permission-denied'
  /**
   * Something failed and the app cannot say more than the sentence it already
   * has. The `case undefined:` of BooksyBear's switches, given a name: it is
   * the honest state most refusals are in until somebody classifies them, and
   * pretending otherwise would mean guessing a kind from a message string.
   */
  | 'unknown';

/** A button a refusal may offer. A token, never a URL and never a path. */
export type RefusalActionToken = 'open-fda-settings';

export interface RefusalAction {
  token: RefusalActionToken;
  label: string;
  /** At most one per refusal — the accent's first job, and it has only one. */
  primary?: boolean;
}

/**
 * A refusal as the store holds it.
 *
 * ⚠️ `kind` IS OPTIONAL BECAUSE THE STORE DOES NOT CARRY ONE YET. Today every
 * refusal reaching this module is `unknown`, which is why `unknown` has real
 * copy rather than a shrug. The report accompanying this work proposes adding
 * `kind` to `store.ts`'s `Refusal` and setting it where main already knows the
 * answer; until then, `refusalKindOf` is honest about not knowing rather than
 * sniffing English out of `message`, which would break the first time somebody
 * reworded a sentence.
 */
export interface RefusalFacts {
  readonly message: string;
  readonly detail?: string;
  readonly kind?: RefusalKind;
}

/** The kind of a refusal, or `unknown`. Never a guess. */
export function refusalKindOf(refusal: RefusalFacts): RefusalKind {
  return refusal.kind ?? 'unknown';
}

/**
 * The heading. Rendered as a real heading element — a refusal a screen-reader
 * user cannot jump to is a refusal they meet by accident, halfway through
 * reading something else.
 */
export function headlineFor(kind: RefusalKind): string {
  switch (kind) {
    case 'scanner-missing':
      return 'These numbers are invented.';
    case 'scan-failed':
      return 'The scan stopped.';
    case 'volume-unavailable':
      return 'That disk is not there any more.';
    case 'permission-denied':
      return 'macOS would not let DriveShark read that.';
    case 'unknown':
      return 'That did not work.';
  }
}

/** What it means — the sentence the app owns, in front of any raw text. */
export function bodyFor(kind: RefusalKind): string {
  switch (kind) {
    case 'scanner-missing':
      return 'DriveShark cannot find the part of itself that walks a disk, so every size on this screen is an example rather than a measurement of this Mac.';
    case 'scan-failed':
      return 'The walk began and did not finish, so nothing has been measured and nothing has been changed.';
    case 'volume-unavailable':
      return 'The disk was unplugged, ejected or went offline while DriveShark was reading it.';
    case 'permission-denied':
      return 'Some folders can only be read by an app you have granted Full Disk Access, so whatever is inside them is missing from the total.';
    case 'unknown':
      return 'The sentence above is everything DriveShark knows about it.';
  }
}

/**
 * What to do about it.
 *
 * ⚠️ EVERY ONE OF THESE IS AN ACTION THE USER CAN ACTUALLY TAKE. "Contact
 * support" and "try again later" are what a product says when it has decided
 * not to think about the state, and `docs/design.md` is explicit that the
 * register is the one a good utility uses delivering unwelcome news: say the
 * thing, say what can be done about it, do not perform.
 */
export function guidanceFor(kind: RefusalKind): string {
  switch (kind) {
    case 'scanner-missing':
      return 'Everything else still works, so the chart and the accounting can be explored; none of it describes your own storage. Reinstalling DriveShark replaces the missing part.';
    case 'scan-failed':
      return 'Starting it again is safe, because a scan only reads. If it stops in the same place twice, the detail below is the part worth passing on.';
    case 'volume-unavailable':
      return 'Reconnect the disk and it returns to the list on its own; there is nothing to switch back on.';
    case 'permission-denied':
      return 'Grant Full Disk Access in System Settings and scan again. Until then DriveShark counts what it could not read as hidden space, rather than quietly leaving it out of the total.';
    case 'unknown':
      return 'Trying again is usually enough. The detail below is the unedited text from whatever failed, which is the part worth passing on.';
  }
}

/**
 * The buttons. Empty is a real answer, and the commonest one.
 *
 * ⚠️ A STATE THAT INSTRUCTS AN ACTION MUST OFFER A BUTTON THAT PERFORMS IT, and
 * `renderer-copy.test.ts` asserts exactly that pairing rather than asserting the
 * wording — so the copy can be reworded without the test becoming a spelling
 * exam, while the promise it makes stays enforced.
 */
export function actionsFor(kind: RefusalKind): readonly RefusalAction[] {
  switch (kind) {
    case 'permission-denied':
      return [{ token: 'open-fda-settings', label: 'Open System Settings', primary: true }];
    case 'scanner-missing':
    case 'scan-failed':
    case 'volume-unavailable':
    case 'unknown':
      // Nothing to offer that is not already a control the user has. A button
      // that re-runs the thing that just failed, with no new information, is a
      // button that fails twice.
      return [];
  }
}

/**
 * The chip that rides on every volume row while the numbers are invented.
 *
 * ⚠️ LOWERCASE, AND ON THE ROW RATHER THAN IN A BANNER SOMEWHERE ELSE.
 * `AGENTS.md`: "a number is exactly the kind of claim that looks equally true
 * whether it was measured or assumed" — so the sentence has to be beside the
 * number it is about, in the register of the line it sits on, not filed under a
 * notice at the top of the screen that a reader has already scrolled past.
 */
export const MOCK_CHIP = 'these numbers are invented';

/** The keyed banner's one line, for the same state, at the screen level. */
export function mockBannerText(): string {
  return `${headlineFor('scanner-missing')} ${bodyFor('scanner-missing')}`;
}
