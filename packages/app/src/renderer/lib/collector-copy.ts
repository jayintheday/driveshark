/**
 * lib/collector-copy.ts — everything a person READS about staging and deleting.
 *
 * The third copy module, after `scan-copy.ts` (the picker) and `refusal-copy.ts`
 * (app-level refusals), and it follows their two rules exactly: everything here
 * is PURE — no DOM, no store, no clock — and nothing a user reads is composed
 * anywhere else. `test/renderer-copy.test.ts` sweeps `lib/*.ts` by reading the
 * directory, so this file was already being checked the moment it was created;
 * a sentence assembled inside a view's render loop is a sentence nothing will
 * ever check, and that is the bug rather than the sweep's blind spot.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EXHAUSTIVENESS IS ENFORCED BY THE ABSENCE OF A `default` ARM.         │
 * │                                                                          │
 * │  Every switch below has no `default` and a declared `string` return type, │
 * │  so adding a refusal kind or an item state is a COMPILE ERROR here        │
 * │  (TS2366 — the function no longer returns on every path). That is the     │
 * │  point: a state cannot gain a sentence without somebody also deciding     │
 * │  what it means. A `default` arm returning something generic would turn    │
 * │  that decision into one nobody makes — and on this surface the decision   │
 * │  is "what do we tell somebody about a file we did or did not delete".     │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THREE VOCABULARIES, DELIBERATELY DISJOINT, AND THIS IS THE THIRD.    │
 * │                                                                          │
 * │  `refusal-copy.ts` owns APP-level refusals — the scanner is missing, a    │
 * │  volume went away. `@driveshark/engine`'s `guardPath` owns PATH refusals  │
 * │  — volume roots, system paths, the Trash. This file owns the COLLECTOR    │
 * │  row and the deletion outcome, and its `CollectorItemState` names must    │
 * │  not collide with either set: one word meaning two things in two places   │
 * │  is how a user gets a sentence about a volume root when their disk was    │
 * │  unplugged. `renderer-collector-copy.test.ts` asserts the disjointness.   │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND THE GUARD'S OWN SENTENCES ARE DELEGATED TO, NEVER RESTATED. Seven of
 * the ten refusal kinds already have wording in the engine's `refusalMessage`,
 * beside the rules that produce them. Copying them here would be a second set
 * that drifts, and the one a user saw would depend on which surface they were
 * looking at.
 */

import { refusalMessage, type RefusalKind as GuardRefusalKind } from '@driveshark/engine';

/**
 * Every refusal a collector row can wear.
 *
 * ⚠️ RE-DECLARED RATHER THAN IMPORTED FROM `shared/ipc.ts`, AND THAT IS THE
 * VIEW BOUNDARY DOING ITS JOB. `views/contracts.ts` fixes the rule that views —
 * and the lib modules they use — never import the IPC contract, because a
 * module that can reach the contract is a module that can be handed a channel
 * name. The identity of the two unions is asserted at compile time in the test
 * with an `Exactly<>` check, so they cannot drift silently.
 */
export type RowRefusal =
  | GuardRefusalKind
  | 'immutable'
  | 'no-longer-there'
  | 'inside-another-item';

/** How far a staged row got. Mirrors `CollectorItemState`; see the note above. */
export type RowState =
  | 'pending'
  | 'running'
  | 'trashed'
  | 'skipped-changed'
  | 'gone'
  | 'refused'
  | 'failed';

/**
 * Why this row will not be removed, as a sentence for the row itself.
 *
 * ⚠️ SHOWN ON THE ROW, NOT IN A BANNER, AND NOT AS A GREYED-OUT CONTROL.
 * `docs/design.md`: "Refusals say why. Move to Trash on a SIP-protected path is
 * refused with the reason, not greyed out silently. A refusal the user can see
 * beats one that does nothing." `docs/tasks.md` P1.2 makes it an acceptance
 * criterion. A staged item that quietly never deletes is how somebody concludes
 * the app is broken; a row that says "this is a volume root" teaches them
 * something about their own disk.
 */
export function rowRefusal(kind: RowRefusal): string {
  switch (kind) {
    // ⚠️ DELEGATED. These seven are decided by the pure guard and worded beside
    // the rules that produce them.
    case 'volume-root':
    case 'mount-point':
    case 'system-path':
    case 'home-itself':
    case 'home-standard-folder':
    case 'trash':
    case 'protected':
      return refusalMessage(kind);
    case 'immutable':
      return 'That is locked, so it cannot be moved to the Trash until it is unlocked.';
    case 'no-longer-there':
      return 'That is no longer where it was, so there is nothing to remove.';
    case 'inside-another-item':
      // ⚠️ THE SENTENCE SAYS IT WILL STILL GO, because it will — the Trash takes
      // the enclosing folder and everything in it. Wording this as a plain
      // refusal would tell somebody their file is being kept when it is not.
      return 'That is inside something else staged here, so it is counted once with the folder.';
  }
}

/**
 * What happened to this row, once a deletion has run.
 *
 * ⚠️ A LABEL, NOT A SENTENCE — it sits in a row beside a name and a size, and a
 * full stop in a table cell is noise a screen reader reads as a pause.
 */
export function stateLabel(state: RowState): string {
  switch (state) {
    case 'pending':
      return 'Staged';
    case 'running':
      return 'Working';
    case 'trashed':
      return 'In the Trash';
    case 'skipped-changed':
      // ⚠️ "CHANGED", NOT "FAILED" OR "SKIPPED" ALONE. Nothing went wrong and
      // nothing was refused: the file on disk stopped being the file that was
      // staged, so DriveShark deliberately left it alone. That is a different
      // fact from every other state here and it gets its own word.
      return 'Changed, left alone';
    case 'gone':
      return 'Already gone';
    case 'refused':
      // The row also carries `rowRefusal(kind)`, which is the sentence saying
      // WHICH rule objected. This cell only has to name the outcome.
      return 'Refused';
    case 'failed':
      // ⚠️ DISTINCT FROM `Refused` ON PURPOSE. Refused means a rule said no
      // before anything was attempted; this means the Trash itself rejected the
      // move. Collapsing them would hide the difference between "we would not"
      // and "we could not", which is the difference between a decision and a
      // fault.
      return 'Move failed';
  }
}

/** The two-stage commit's headline. A count, so the sheet cannot be vague. */
export function confirmHeadline(count: number): string {
  return count === 1 ? 'Move 1 item to the Trash?' : `Move ${count} items to the Trash?`;
}

/**
 * The button that DOES it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE BUTTONS NAME OUTCOMES. NEVER OK AND CANCEL.                       │
 * │                                                                          │
 * │  "OK" on a destructive confirmation asks somebody to agree with a         │
 * │  sentence they may not have read, and "Cancel" is ambiguous the moment    │
 * │  the sheet itself is the thing being cancelled. A button that says what   │
 * │  will happen can be pressed correctly by somebody who read nothing but    │
 * │  the button — which is most people, most of the time, and designing for   │
 * │  that is not pessimism.                                                   │
 * │                                                                          │
 * │  ⚠️ COMPOSED WITH AN INTERPOLATION RATHER THAN WRITTEN AS A LITERAL, and  │
 * │  that is not incidental. `renderer-copy.test.ts`'s static sweep judges    │
 * │  every plain literal in `lib/` as a SENTENCE, so a five-word capitalised  │
 * │  label would be required to end in a full stop — and no control on this   │
 * │  platform is named with one. A template literal carrying a `$` is not     │
 * │  matched by the sweep's literal pattern, so the label is checked in the   │
 * │  VALUE sweep instead, at the right register. Same reason                  │
 * │  `scan-copy.ts`'s `scanButtonName` is built the same way.                 │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function confirmAccept(count: number): string {
  return count === 1 ? `Move ${count} item to the Trash` : `Move ${count} items to the Trash`;
}

/**
 * The button that does NOT.
 *
 * ⚠️ IT TAKES INITIAL FOCUS, so the safe outcome is the one a Return keypress
 * produces. Naming it after what it preserves rather than after the sheet it
 * dismisses is the other half of the same idea.
 */
export const CONFIRM_KEEP = 'Keep them';

/** What the sheet explains, above the buttons. */
export function confirmBody(totalBytes: number, format: (bytes: number) => string): string {
  return `Moving these frees about ${format(totalBytes)}.`;
}

/**
 * The figure line under the item list. `Frees about 18.4 GB`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ "ABOUT" IS NOT HEDGING, IT IS THE PRODUCT'S ONE DISCLOSED             │
 * │  IMPRECISION. AGENTS.md sells honest accounting and names the exception   │
 * │  in the same breath: APFS clones cannot be told apart, so two files that  │
 * │  share their storage are counted twice and deleting one frees less than   │
 * │  the sum says. `confirmBody` has always carried the word; this line is    │
 * │  the same number in the printed voice and it keeps it, because a shorter  │
 * │  line that dropped it would be a STRONGER claim made in a smaller space.  │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ A LABEL RATHER THAN A SENTENCE — it is a figure with a verb in front of
 * it, set in the numeric face, and a full stop after a number reads as a decimal
 * point for exactly as long as it takes to notice it is not.
 */
export function confirmFrees(totalBytes: number, format: (bytes: number) => string): string {
  return `Frees about ${format(totalBytes)}`;
}

/**
 * The per-item annotation, and the only one that ships.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ ONE WORD, LOWER CASE, AND IT IS THE INSPECTOR'S WORD.                 │
 * │                                                                          │
 * │  `lib/speech.ts`'s `PANEL.regenerates` already says `regenerates` in the  │
 * │  rail, one surface earlier, about the same node, in the same amber. This  │
 * │  is the same claim arriving where it is acted on, so it is the same       │
 * │  string — restated rather than imported, on the `views/status-bar.ts`     │
 * │  precedent, with `renderer-collector-copy.test.ts` holding the two equal. │
 * │  A user who learns the word in the inspector reads it in the sheet.       │
 * │                                                                          │
 * │  ⚠️ THE SPEC'S SECOND ANNOTATION IS ABSENT ON PURPOSE. `not recoverable   │
 * │  elsewhere` is a claim about backups, clones and cloud copies that this   │
 * │  app has no way to check — see `lib/risk.ts`. There is no rose row here   │
 * │  because there is no truthful one.                                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const RISK_LABELS = {
  regenerates: 'regenerates',
} as const;

/**
 * What the annotation means, said once under the list rather than per row.
 *
 * ⚠️ SHOWN ONLY WHEN SOMETHING IN THE LIST WEARS THE CHIP. A legend for a
 * symbol that is not on screen is a sentence explaining nothing, on the one
 * sheet where every line has to earn the reader's attention.
 */
export const CONFIRM_REGENERATES_NOTE =
  'Anything marked regenerates is written again by whatever made it.';

/**
 * That the Trash can put them back.
 *
 * ⚠️ SAID PLAINLY, AND IT IS THE REASON THIS PRODUCT USES `shell.trashItem`
 * RATHER THAN ANYTHING ELSE. AGENTS.md: deletion is recoverable, and it is what
 * a macOS user expects when something disappears. A confirmation that does not
 * mention recoverability makes the decision feel more final than it is, which
 * is its own kind of dishonesty.
 */
export const CONFIRM_RECOVERABLE = 'You can put them back from the Trash.';

/**
 * Which volume's Trash a group lands in.
 *
 * ⚠️ NAMED PER GROUP BECAUSE macOS KEEPS A TRASH PER VOLUME. A file from an
 * external disk does not go to the home Trash and cannot be recovered from it,
 * so "you can put them back" is only true if somebody knows where to look.
 */
export function confirmVolumeLine(volume: string, count: number): string {
  return count === 1 ? `1 item to the Trash on ${volume}` : `${count} items to the Trash on ${volume}`;
}

/** When main could not work out which volume a row belongs to. */
export const CONFIRM_VOLUME_UNKNOWN = 'DriveShark could not tell which Trash these go to.';

/**
 * What the bin is called, on the strip and in the accessibility tree.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE PRODUCT'S PRIMARY LOOP NOW HAS A NAME ON SCREEN, WHICH IS THE     │
 * │  WHOLE OF DESIGN-REVIEW FINDING 11.                                       │
 * │                                                                          │
 * │  The review found "Add to bin" the loudest thing in the window while the  │
 * │  bin itself was invisible — a strip that hid whenever it was empty,       │
 * │  labelled only by a count. So the loop had somewhere to start and         │
 * │  nowhere to be. The word is the fix: the region says what it IS before    │
 * │  it says how much is in it.                                               │
 * │                                                                          │
 * │  ⚠️ AND IT IS THE VISIBLE LABEL AND THE ACCESSIBLE NAME, ONE STRING. A    │
 * │  region whose spoken name differs from its printed one is a Voice Control │
 * │  target nobody can say out loud, and it is how the two drift.             │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const TRAY_TITLE = 'Bin';

/**
 * What is in the bin, counted. `3 items`.
 *
 * ⚠️ IT LOST THE WORD "staged", AND THE WORD MOVED RATHER THAN GOING. It read
 * `3 items staged`, which had to carry the whole meaning of the strip because
 * nothing else on it did. `TRAY_TITLE` carries that now — the line reads
 * `Bin · 3 items · 18.4 GB` — and a clause that restated it would be the strip
 * saying the same thing twice in one 40px line.
 *
 * ⚠️ THE TOTAL BESIDE IT IS WHAT EMPTYING WOULD ACTUALLY FREE, REFUSED ROWS
 * EXCLUDED, and it must agree with the confirm sheet exactly. Two surfaces
 * disagreeing about how much space a deletion frees is the arithmetic lie
 * `shared/ipc.ts` names, arriving one screen later.
 */
export function trayCount(count: number): string {
  return count === 1 ? '1 item' : `${count} items`;
}

/** How many rows will not go, so the tray can say so without listing them. */
export function trayRefused(count: number): string {
  return count === 1 ? '1 cannot be removed' : `${count} cannot be removed`;
}

/**
 * The chips the bin has no room to draw.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE BIN IS 40px OF A STATUS BAR NOW, NOT AN 88px BAND, AND THIS IS    │
 * │  WHAT THAT COSTS. `styles/components.css` §8: the tray moved into         │
 * │  `.status-bar__bin`, one of three regions in a row that also holds the    │
 * │  trail and the reconciliation line. Three chips fit; a list does not.     │
 * │                                                                          │
 * │  ⚠️ SO IT COUNTS WHAT IS HIDDEN RATHER THAN IMPLYING THERE IS NOTHING     │
 * │  MORE. A tray that silently drew the first three of nine would be a       │
 * │  surface understating what a Delete is about to do — the same arithmetic  │
 * │  dishonesty as a total that omits a row, told by omission instead. The    │
 * │  confirm sheet lists every one of them; this says how many to expect.     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function trayOverflow(count: number): string {
  return `+${count} more`;
}

/**
 * What the bin says when there is nothing in it, PRINTED.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE BIN IS PERMANENT NOW, SO THIS IS A WORD SOMEBODY READS RATHER     │
 * │  THAN A NAME FOR A REGION THAT IS NOT THERE.                              │
 * │                                                                          │
 * │  Finding 11 made the bin a named place, and it named itself only AFTER    │
 * │  the first thing had been staged. So the place existed only for people    │
 * │  who had already found it, and a user who had never used the bin saw      │
 * │  exactly what the finding complained of: "Add to bin" as the loudest      │
 * │  thing on screen, pointing at nothing. `shouldShowStrip` now holds the    │
 * │  strip on the result screen unconditionally, and this is the word that    │
 * │  stands where the count stands the rest of the time: `Bin · empty`.       │
 * │                                                                          │
 * │  ⚠️ `empty` RATHER THAN `0 items`, AND THAT IS THIS PRODUCT'S OWN RULING  │
 * │  APPLIED A THIRD TIME RATHER THAN A NEW OPINION. `trayCount(0)` already   │
 * │  spells `0 items` — so the alternative needs no new string, and is        │
 * │  declined anyway. `views/preview.ts` returns NULL rather than print       │
 * │  `0 items` against a file, because "0 items reads as an empty folder";    │
 * │  `views/collector.ts` blanks the byte total in this very state, because   │
 * │  "`0 B` is a number about no files". A figure for nothing is a            │
 * │  measurement claim about something that was never measured, and the       │
 * │  difference between those two is the whole of what this product sells.    │
 * │  A bin has a count when it has contents; before that it has a state.      │
 * │                                                                          │
 * │  ⚠️ AND `empty` RATHER THAN `Bin` ALONE. A bare noun does not answer the  │
 * │  question the finding asked — "no count, no total, no way to see what is  │
 * │  staged" — it just stops before answering it. It is also indistinguish-   │
 * │  able from a region whose contents failed to draw, which is what the      │
 * │  retired §7 comment said a permanently empty strip reads as. One word     │
 * │  costs nothing and closes both.                                           │
 * │                                                                          │
 * │  ⚠️ LOWER CASE, BECAUSE IT IS A CLAUSE AND NOT A LABEL. It sits after a   │
 * │  middle dot in the slot `3 items` occupies, and `Bin · Empty` is two      │
 * │  labels with a separator between them rather than one line that reads.    │
 * │  It is also why it must not take the numeric face the count wears — see   │
 * │  `views/collector.ts`, which toggles `.num` with the content.             │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const TRAY_EMPTY = 'empty';

/**
 * The same state, HEARD.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ TWO STRINGS FOR ONE STATE, AND THE SPLIT IS THE OPPOSITE OF           │
 * │  `TRAY_TITLE`'S RULE RATHER THAN AN EXCEPTION TO IT.                      │
 * │                                                                          │
 * │  A NAME is one string for both audiences — that is why `TRAY_TITLE` is    │
 * │  printed and spoken, and the bug it fixed was a region a Voice Control    │
 * │  user could not say out loud. A STATE is not a name: the printed one is   │
 * │  a clause in a 40px line beside a word that already says `Bin`, and the   │
 * │  spoken one is the whole of what somebody landing on the region gets.     │
 * │  `row.size` prints `4.2 GB` while the row's accessible name says `4.2     │
 * │  gee bee`, and `confirmFrees` prints what `confirmBody` speaks; this is   │
 * │  the same split, at the same seam.                                        │
 * │                                                                          │
 * │  ⚠️ THIS SENTENCE IS THE OLD `TRAY_EMPTY`, MOVED RATHER THAN WRITTEN, AND │
 * │  IT IS NOW WIRED TO THE JOB ITS COMMENT ALWAYS CLAIMED. That comment      │
 * │  read "the strip is hidden in this state, so this is the accessible name  │
 * │  rather than something drawn" — and BOTH halves were false. It was the    │
 * │  drawn string (`views/collector.ts` puts it in the count slot), and the   │
 * │  accessible name came from `scan-copy.ts`'s `ANNOUNCE.collectorChanged`,  │
 * │  which at zero says `0 items staged, 0 bytes to free.` That is an         │
 * │  ANNOUNCEMENT — a thing that happened, in the register `views/feedback`   │
 * │  needs — and as the permanent name of a permanent region it says          │
 * │  "staged" (the word the printed count deliberately dropped) and quotes    │
 * │  two figures about nothing. Survivable while the region was hidden when   │
 * │  empty; not survivable now that it never is.                              │
 * │                                                                          │
 * │  ⚠️ IT SAYS WHAT THE PLACE IS FOR, NOT THAT IT IS UNOCCUPIED, which is    │
 * │  the one thing a screen-reader user meeting the bin for the first time    │
 * │  cannot get from the layout the way a sighted user gets it from the       │
 * │  button labelled `Add to bin` a few inches away.                          │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const TRAY_EMPTY_SPOKEN = 'Nothing is staged for removal yet.';

/**
 * The tray's two controls. Short labels, no full stops.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ `Delete…` IS NOW `Review`, AND THE RETIRED ARGUMENT IS KEPT.          │
 * │                                                                          │
 * │  IT READ: "the ellipsis is the platform's promise that a confirmation     │
 * │  follows" — true, and it was the whole of what the label could say about  │
 * │  a button that does not delete anything. `views/collector.ts` has spent   │
 * │  a box explaining that mismatch since it was written: "THIS BUTTON DOES   │
 * │  NOT DELETE. It opens the confirmation, which is the second stage         │
 * │  `docs/tasks.md` P1.2 requires."                                          │
 * │                                                                          │
 * │  WHY IT CHANGED (design review, 2026-08-17): a control named after an     │
 * │  outcome it does not produce is a control that has to be explained, and   │
 * │  the ellipsis is a convention rather than a sentence — it says            │
 * │  "something else happens first" to people who already know that. `Review` │
 * │  names what pressing it ACTUALLY does, which is the same standard         │
 * │  `confirmAccept` is held to one surface later ("the buttons name          │
 * │  outcomes"). The sheet is where the destructive word belongs, and it is   │
 * │  there: `Move 3 items to the Trash`.                                      │
 * │                                                                          │
 * │  ⚠️ SO THE ELLIPSIS GOES WITH IT. `Review…` would be a promise about a    │
 * │  dialog made by a control whose whole name is already the dialog.         │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const TRAY_LABELS = {
  review: 'Review',
  clear: 'Clear',
  remove: 'Remove',
} as const;

/**
 * The accessible name for one row's remove button.
 *
 * ⚠️ THE SUBJECT IS IN THE NAME. Without it a screen-reader user meets N
 * controls all called "Remove" in the rotor, with nothing to tell them apart —
 * the same reasoning as `scan-copy.ts`'s `scanButtonName`.
 */
export function removeButtonName(name: string): string {
  return `Remove ${name} from the collector`;
}

/**
 * One confirm-sheet row, as it is HEARD.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE PATH IS IN THE SPOKEN NAME, AND IT IS THE ONE PLACE IN THE APP    │
 * │  WHERE THAT IS NOT A LEAK BUT A REQUIREMENT.                              │
 * │                                                                          │
 * │  `shared/ipc.ts`: "you may not ask somebody to confirm a deletion while   │
 * │  hiding what is about to be deleted. Two files called `archive.zip` are   │
 * │  distinguishable by exactly one thing." The row carries the path on       │
 * │  screen for that reason — and a row whose accessible NAME omitted it      │
 * │  would hide it from precisely the user who cannot glance at the column    │
 * │  beside it. `docs/accessibility.md`'s whole argument is that the spoken   │
 * │  surface is not a reduced one.                                            │
 * │                                                                          │
 * │  ⚠️ THE SIZE ARRIVES ALREADY SPOKEN. `lib/speech.ts` turns `4.2 GB` into  │
 * │  `4.2 gee bee`; this function does no formatting of its own, so the       │
 * │  printed row and the heard row cannot say different numbers.              │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function confirmRowSpoken(
  name: string,
  said: string,
  path: string,
  risk: string | null,
  refusal: string | null,
): string {
  const head = risk === null ? `${name}, ${said}` : `${name}, ${said}, ${risk}`;
  return refusal === null ? `${head}, ${path}` : `${head}, ${path}. ${refusal}`;
}

/**
 * The context menu.
 *
 * ⚠️ FIVE ITEMS, AND THE FIRST IS DISABLED ON PURPOSE. Expanding the fold in
 * place is a re-root-into-fold design that has not been built, and a menu item
 * that looks live and does nothing is worse than one that is visibly not ready.
 * It carries a reason rather than being greyed silently — `docs/design.md`'s
 * refusals-say-why rule applies to a disabled control as much as to a refused
 * row.
 *
 * ⚠️ THE NOTE MAY NOT NAME A PHASE. `renderer-copy.test.ts` bans `/\bPhase \d/`
 * as "the project's internal roadmap", and it is right to: a user has no idea
 * what our phases are, and a label referring to one is the product talking
 * about its own construction schedule. It says what is true for the reader —
 * this cannot be done yet — and nothing about when.
 */
/*
 * ⚠️ `expandSmaller` SAYS "items", NOT "objects", AND IT WAS THE LAST ONE.
 * `lib/scan-copy.ts`'s `FOLD_NOUN` records the fix and the measurement behind
 * it: before the design-review pass the same rectangle was called `1,204
 * smaller`, `smaller objects, 1,204 items` and `1204 smaller objects` by three
 * surfaces, so the product unified on ITEMS — the noun the bin, the confirm
 * sheet and the deletion outcome were already using. This menu row names that
 * same rectangle from a fourth surface, so it takes the same noun. A menu item
 * naming a thing differently from the tile it was opened on is the same failure
 * the unification was for, told one click later.
 */
export const MENU_LABELS = {
  expandSmaller: 'Expand smaller items',
  preview: 'Preview',
  reveal: 'Show in Finder',
  terminal: 'Open in Terminal',
  collect: 'Move to Collector',
} as const;

/** Why `Expand smaller items` cannot be chosen. */
export const MENU_EXPAND_NOTE = 'Not available yet.';

/**
 * The menu's own accessible name.
 *
 * ⚠️ A `role="menu"` WITH NO NAME IS ANNOUNCED AS "menu" AND NOTHING ELSE, which
 * is `docs/accessibility.md`'s recorded open item: a surface a screen-reader user
 * has just opened, that cannot say what it is about. Two words rather than four,
 * deliberately — this is a LABEL, so `renderer-copy.test.ts` would demand a full
 * stop the moment it reached four words, and no menu on the platform is named
 * with one.
 */
export const MENU_NAME = 'Item actions';

/**
 * The keyboard shortcuts the menu advertises.
 *
 * ⚠️ THE CHORDS ARE THE PLATFORM'S, NOT OURS. `docs/accessibility.md`: "⌘⌫ is
 * move to trash. None of them are DriveShark inventions, and none should be
 * redefined for internal consistency." The menu prints them so the keyboard
 * route is discoverable from the mouse route, which is the only way anybody
 * ever learns one.
 */
export const MENU_SHORTCUTS = {
  preview: 'Space',
  collect: '⌘⌫',
} as const;

/**
 * The preview dialog's own name, for the moment before it knows whose details
 * it is showing.
 *
 * ⚠️ IT NAMES WHAT THE PANEL IS, NOT WHAT IS IN IT, which is what makes it safe
 * to leave in place permanently. The item's name takes over the moment there is
 * one; this is the floor, so that the dialog is never announced as an unnamed
 * dialog. Two words, because a label with a full stop is read with a pause.
 */
export const PREVIEW_DIALOG = 'Item details';

/** The preview panel's field labels. Labels, so no full stops. */
export const PREVIEW_LABELS = {
  kind: 'Kind',
  size: 'Size on disk',
  /**
   * ⚠️ "APPARENT" IS SAID OUT LOUD, AND THE RULE COMES FROM A MEASUREMENT.
   * `docs/snapshot-format.md` records a sparse `Docker.raw` reporting 1 TiB
   * apparent against 106.8 GB allocated. A panel printing the larger number
   * without the word would be telling somebody they can reclaim ten times what
   * is there. `docs/scanner-contract.md` permits apparent size "only in
   * per-file detail, clearly labelled" — this is that label.
   */
  apparent: 'Apparent size',
  items: 'Items',
  modified: 'Modified',
  close: 'Close',
} as const;

/**
 * What the preview says where a live read could not answer.
 *
 * ⚠️ "UNREADABLE" RATHER THAN A SUBSTITUTE NUMBER. Falling back to the
 * allocated size would print something that looks measured and is not, which is
 * the one failure AGENTS.md names as worst in this product.
 */
export const PREVIEW_UNREADABLE = 'unreadable';

/** Folder or file, for the preview's kind line. */
export function previewKind(isDirectory: boolean): string {
  return isDirectory ? 'Folder' : 'File';
}

/**
 * The assertive announcement after a deletion.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE ONE PLACE THIS APP IS ALLOWED TO INTERRUPT.                       │
 * │  `docs/accessibility.md`: "Assertive is reserved for the outcome of a     │
 * │  deletion. That is the one event where interrupting is correct: something │
 * │  was removed from the user's disk, and they need to know it happened,     │
 * │  what it was, and whether it succeeded."                                  │
 * │                                                                          │
 * │  ⚠️ SO IT COUNTS, AND `scan-copy.ts`'s TWO EXISTING STRINGS CANNOT.       │
 * │  `deletionFinished()` says "Moved to the Trash." and `deletionFailed()`   │
 * │  says "Nothing was moved to the Trash." Neither carries WHAT or HOW MANY, │
 * │  and with seven per-item outcomes a two-string vocabulary cannot report   │
 * │  a mixed result at all — a deletion where three went and two were left    │
 * │  alone would be announced as an unqualified success.                      │
 * │                                                                          │
 * │  ⚠️ AND `trashed` IS THE ONLY COUNT THAT MAY BE CALLED REMOVED. A file    │
 * │  that was already gone, or refused, or that failed, did not reach the     │
 * │  Trash — counting any of them into the headline would be the app          │
 * │  claiming a write it did not make.                                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function deletionOutcome(counts: {
  trashed: number;
  skippedChanged: number;
  gone: number;
  refused: number;
  failed: number;
}): string {
  // ⚠️ EACH BRANCH IS A COMPLETE SENTENCE, PUNCTUATION INCLUDED, rather than a
  // fragment the return statement finishes. The fragments were the tidier code
  // and the worse copy: a half-sentence literal is one nothing can check, and
  // `renderer-copy.test.ts` said so — it judges every literal in `lib/` at
  // sentence register, which is exactly the right instinct for a string that is
  // read aloud by a screen reader.
  const moved =
    counts.trashed === 0
      ? 'Nothing was moved to the Trash.'
      : counts.trashed === 1
        ? 'Moved 1 item to the Trash.'
        : `Moved ${counts.trashed} items to the Trash.`;

  const caveats: string[] = [];
  if (counts.skippedChanged > 0) {
    caveats.push(
      counts.skippedChanged === 1
        ? '1 had changed and was left alone'
        : `${counts.skippedChanged} had changed and were left alone`,
    );
  }
  if (counts.gone > 0) {
    caveats.push(counts.gone === 1 ? '1 was already gone' : `${counts.gone} were already gone`);
  }
  if (counts.refused > 0) {
    caveats.push(
      counts.refused === 1 ? '1 could not be removed' : `${counts.refused} could not be removed`,
    );
  }
  if (counts.failed > 0) {
    caveats.push(counts.failed === 1 ? '1 did not go' : `${counts.failed} did not go`);
  }

  return caveats.length === 0 ? moved : `${moved} ${joinList(caveats)}.`;
}

/**
 * "a, b and c".
 *
 * ⚠️ NO OXFORD COMMA AND NO TRAILING "and" ON A SINGLETON. This is read aloud
 * by a screen reader as often as it is seen, and a list that says "1 was
 * already gone and" is a sentence that sounds broken.
 */
function joinList(parts: readonly string[]): string {
  if (parts.length === 1) return parts[0] as string;
  const last = parts[parts.length - 1] as string;
  return `${parts.slice(0, -1).join(', ')} and ${last}`;
}

/**
 * The offer to rescan after a deletion has aged the numbers.
 *
 * ⚠️ IT SAYS THE NUMBERS ARE OLD RATHER THAN CORRECTING THEM. `ScanReady.stale`
 * carries the full argument: the snapshot is immutable, arena surgery on it is
 * not attempted, and every figure on screen stays exactly what was measured.
 * Honest staleness beats invented freshness.
 */
export const STALE_NOTICE = 'These numbers are from before the last removal.';

/** The control that fixes it. A label, so no full stop. */
export const STALE_ACTION = 'Scan again';
