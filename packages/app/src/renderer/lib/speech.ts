/**
 * lib/speech.ts — the words a screen reader hears, which are not the words on
 * the screen.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE VISIBLE LABEL AND THE SPOKEN ONE ARE DIFFERENT STRINGS, ON       │
 * │  PURPOSE, AND MERGING THEM BREAKS ONE OF THEM.                           │
 * │                                                                          │
 * │  The inspector rail is 380px of dense instrument panel: it shows         │
 * │  `128.5 GB` and `~ free + purgeable` because it has one line to say them │
 * │  in. VoiceOver reads `GB` as "gee bee" and a tilde as "tilde", so the    │
 * │  compact label read aloud is a worse sentence than no label at all.      │
 * │                                                                          │
 * │  So every row carries BOTH: `textContent` stays compact, `aria-label`    │
 * │  says "128.5 gigabytes, 81 percent of Macintosh HD". That is the         │
 * │  accessibility claim in `AGENTS.md` — "a keyboard-navigable,             │
 * │  VoiceOver-usable tree, against an incumbent whose main window exposes   │
 * │  four accessibility elements in total" — cashed out at the level of one  │
 * │  sentence per row.                                                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Pure. No DOM, so it is a plain unit test with golden strings rather than
 * something only a screen reader can check.
 *
 * ⚠️ THE BYTE COUNT COMES FROM THE ENGINE, NOT FROM HERE. `formatBytesSpoken`
 * is the suite's one spoken number voice and the CLI shares it; a second
 * implementation in the renderer would drift on exactly the cases that are hard
 * — the singular "1 byte", the decimal-versus-binary units, the rounding step
 * that turns 999.97 MB into 1.0 GB.
 */

import { formatBytesSpoken } from '@driveshark/engine';
// ⚠️ THE FOLD'S WORDS COME FROM THE COMPOSER, WHICH IS THE WHOLE OF THE
// DESIGN-REVIEW FIX FOR THAT TILE. See `spokenFold`.
import { foldTitle } from './scan-copy.js';

/**
 * The spoken byte voice, re-exported so a view never reaches past this module
 * for it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS IS THE ONE PLACE THE COMPACT-TO-SPOKEN TRANSFORMATION LIVES, AND │
 * │  RE-EXPORTING IT IS WHAT MAKES THAT TRUE RATHER THAN ASPIRATIONAL.        │
 * │                                                                          │
 * │  Six surfaces need a byte count in speech: the tree, the canvas sentence, │
 * │  the collector's rows, the preview, the confirm sheet's description and   │
 * │  the picker's rows. Before Phase 4 each of them formatted with the        │
 * │  ENGINE's `formatBytes` — the compact one — because that is what `main`   │
 * │  injects, and injecting is how a view gets a formatter at all. So every   │
 * │  one of them said "gee bee" into a live region or an accessible name.     │
 * │                                                                          │
 * │  A view now imports `speakBytes` from here for anything a screen reader   │
 * │  reads, and keeps its injected `formatBytes` for anything an eye reads.   │
 * │  The two are different strings on purpose; see the box above.             │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const speakBytes: (bytes: number) => string = (bytes) => formatBytesSpoken(bytes);

/**
 * The name of the two volume-space rows under the tree.
 *
 * A LABEL rather than a sentence — two words, because `renderer-copy.test.ts`
 * would rightly demand a full stop at four, and no list on the platform is named
 * with one.
 */
export const SUMMARY_NAME = 'Disk space';

/**
 * The synthetic rows' words, in one place.
 *
 * ⚠️ THESE ROWS ARE NOT NODES AND THEIR NAMES ARE OURS RATHER THAN THE
 * FILESYSTEM'S. The wire may or may not carry a `name` for a fold arc — the
 * engine's `Arc` has no name field at all, and what the serializer puts there is
 * its business — so the inspector labels them from this table by `kind` instead.
 * That also keeps the visible spelling and the spoken one beside each other,
 * which is the whole point of the file: `~ free + purgeable` must never be read
 * aloud as "tilde free plus purgeable".
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE FOLD USED TO BE IN THIS TABLE AS `smaller objects`, AND IT IS NOT  │
 * │  HERE ANY MORE — THE ENTRY WAS DELETED RATHER THAN CORRECTED.             │
 * │                                                                          │
 * │  The design-review pass gave the fold ONE vocabulary across the four      │
 * │  surfaces that describe it, and put it in `lib/scan-copy.ts`'s `foldTitle` │
 * │  because the right words depend on the COUNT: `1 smaller item`,           │
 * │  `1,204 smaller items`, and — for a fold that swallowed nothing and is    │
 * │  pure residual — `unattributed remainder`. A fixed pair of strings in this │
 * │  table cannot say any of that, and `objects` was the last surface still   │
 * │  saying a word the tile, main's wire label and the CLI had all dropped.   │
 * │                                                                          │
 * │  Correcting it to `smaller items` would have left a second spelling to    │
 * │  drift; deleting it means there is exactly one place the fold is named,   │
 * │  and `spokenFold` below reads it from there.                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const LABELS = {
  /** The honest residual: used space the walk could not attribute. */
  hidden: { text: 'hidden space', spoken: 'hidden space' },
  free: { text: 'free space', spoken: 'free space' },
  /** The tilde is the visible marker for "approximate". Spoken, it is a word. */
  purgeable: { text: '~ free + purgeable', spoken: 'approximately free plus purgeable' },
} as const;

/**
 * The panel's own words for what a cell IS, beside what it is called.
 *
 * ⚠️ THESE ARE CLAIMS ABOUT A NODE, NOT DECORATION, AND EACH IS MADE ONLY FROM
 * EVIDENCE THE RENDERER HOLDS. `folder` is said when the map shows children
 * beneath the tile (or `tree:details` has answered `isDirectory` for it);
 * `regenerates` is the confirm sheet's own rule, asked of the tile's own name
 * and `isDir` — the engine's `regenerates(name, isDir)`, so deleting it costs
 * time rather than data; `unreadable` is the hidden-space residual, which is the
 * one badge that is usually a permission problem rather than a fact about a file.
 *
 * ⚠️ THE MIDDLE ONE SAID "THE TILE'S DOMINANT KIND IS `cache`" UNTIL THE
 * KIND-REMOVAL PASS, AND THAT WAS A DESCRIPTION OF THE COLOUR MODE'S FIELD
 * RATHER THAN OF THE SAFETY RULE. The rail inferred the claim from
 * `CellWire.kindClass` while the confirm sheet asked the engine — two mechanisms
 * for one claim, disagreeing in both directions. Brief ruling K3 re-sourced the
 * badge; this table is unchanged, and `views/inspector.ts`'s `badgeRegenerates`
 * carries the argument.
 *
 * ⚠️ AND THE ABSENCE OF A BADGE IS NOT THE OPPOSITE CLAIM. A folder drawn at
 * the deepest level the map goes to has no child tiles to prove it is one, so it
 * carries no `folder` badge; that is silence, not "this is a file". The wire
 * would have to carry `isDir` for the badge to be exhaustive — recorded in this
 * agent's report rather than assumed here.
 *
 * ⚠️ `largest` IS GONE FROM THIS TABLE. It was the section label over the rail's
 * `LARGEST INSIDE` block, and the design-review pass deleted the block: those
 * three rows were the first three rows of the tree directly above them, same
 * cells and same order, and one size-sorted list already IS the largest-inside
 * list. A label with nothing to label is the shape of a dead token.
 */
export const PANEL = {
  folder: { text: 'folder', spoken: 'folder' },
  regenerates: { text: 'regenerates', spoken: 'regenerates' },
  unreadable: { text: 'unreadable', spoken: 'unreadable' },
} as const;

/** Group an integer in threes, hand-rolled so the output does not depend on the host's ICU. */
function group(n: number): string {
  return Math.trunc(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * `81 percent`, and the two ends that a naive round gets wrong.
 *
 * ⚠️ `less than 1 percent` RATHER THAN `0 percent`. A folder that is genuinely
 * 0.4% of the disk is not nothing — it is the thing you just pointed at — and
 * hearing "zero percent" for it reads as a broken read-out. Exactly zero still
 * says zero, because that is a real answer.
 */
export function spokenPercent(percent: number): string {
  if (!Number.isFinite(percent) || percent < 0) return '';
  if (percent === 0) return '0 percent';
  if (percent < 1) return 'less than 1 percent';
  if (percent > 99 && percent < 100) return 'almost 100 percent';
  return `${Math.round(percent)} percent`;
}

/**
 * `81%`, printed rather than spoken — `spokenPercent`'s twin on the other side
 * of the file's founding split.
 *
 * ⚠️ THE TWO ENDS ARE THE SAME TWO ENDS, IN THE SHORTHAND A PANEL HAS ROOM FOR.
 * `<1%` is `less than 1 percent`, `>99%` is `almost 100 percent`, and the reason
 * for both is the one `spokenPercent` gives: a folder that is 0.4% of its parent
 * is the thing the user just pointed at, and a subtree at 99.6% is not the whole
 * of anything. An empty string for a figure that is not a percentage, so the
 * caller hides the line rather than printing `NaN%`.
 */
export function percentLabel(percent: number): string {
  if (!Number.isFinite(percent) || percent < 0) return '';
  if (percent === 0) return '0%';
  if (percent < 1) return '<1%';
  if (percent > 99 && percent < 100) return '>99%';
  return `${Math.round(percent)}%`;
}

/**
 * `41% of Library` — one of the inspector's two percent lines.
 *
 * The connective lives here rather than in the view for the reason
 * `renderer-copy.test.ts` states in as many words: copy in `lib/` is swept, copy
 * in a view is not. Empty when there is nothing to be a percentage of, or
 * nothing usable to say — the caller hides the line.
 */
export function percentLine(percent: number, ofName: string): string {
  const of = ofName.trim();
  if (of === '') return '';
  const share = percentLabel(percent);
  return share === '' ? '' : `${share} of ${of}`;
}

/**
 * `12 items`, `1 item`, `no items`.
 *
 * Used for the header's count and for what a fold swallowed. The singular
 * matters: "1 items" is the kind of thing that makes a synthesised voice sound
 * like a form letter.
 */
export function spokenCount(n: number): string {
  const count = Math.trunc(n);
  if (!Number.isFinite(count) || count <= 0) return 'no items';
  return count === 1 ? '1 item' : `${group(count)} items`;
}

/**
 * One row, as a sentence.
 *
 * `spoken('Users', 128_500_000_000, 81.02, 'Macintosh HD')`
 *   → `Users, 128.5 gigabytes, 81 percent of Macintosh HD`
 *
 * Commas rather than a connective, because a screen reader turns each one into
 * a pause and the three facts are read as three facts.
 *
 * ⚠️ A CLAUSE IS OMITTED RATHER THAN FILLED WITH A PLACEHOLDER. An empty name
 * (a volume root arrives with one — the scanner writes the root node's name
 * empty and main substitutes the volume's) drops the name clause instead of
 * saying "unnamed", and a missing `ofName` drops the percentage with it: a
 * percentage of nothing in particular is a number the listener cannot use.
 */
export function spoken(name: string, bytes: number, percent: number, ofName?: string): string {
  const parts: string[] = [];

  const trimmed = name.trim();
  if (trimmed !== '') parts.push(trimmed);

  parts.push(formatBytesSpoken(bytes));

  const of = ofName?.trim() ?? '';
  if (of !== '') {
    const share = spokenPercent(percent);
    if (share !== '') parts.push(`${share} of ${of}`);
  }

  return parts.join(', ');
}

/**
 * One tree row under the treemap, as a sentence.
 *
 * `spokenRow('Caches', PANEL.folder.spoken, 86_200_000_000, 41.3, 'Library')`
 *   → `Caches, folder, 86.2 gigabytes, 41 percent of Library`
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE PERCENTAGE IS OF THE PARENT, NOT OF THE DISK, AND THAT IS RULING  │
 * │  9 RATHER THAN A DEFAULT.                                                 │
 * │                                                                          │
 * │  A treemap tile's area is its share of the WHOLE MAP, so the number the   │
 * │  eye reads off the picture is a percentage of the root. The number a      │
 * │  listener needs is the other one: "41 percent of Library" answers "is     │
 * │  this the thing filling that folder?", which is the question the tree is  │
 * │  navigated to ask. The caller passes the header's bytes as the whole, so  │
 * │  the two always agree with the list they are read in.                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ `0 percent` IS DROPPED HERE AND NOWHERE ELSE, which is the one place this
 * function's omission rule differs from `spoken`'s. A row that is exactly zero
 * percent of its parent has nothing to add by saying so — the size clause has
 * already said `0 bytes`. Anything smaller than a percent but real still says
 * `less than 1 percent`, because `spokenPercent`'s comment is the recorded
 * position on that and a row silently dropping the clause would read as a
 * missing fact rather than a small one.
 *
 * ⚠️ AND IT DOES NOT SAY THE ROW'S POSITION. `aria-posinset` and
 * `aria-setsize` are set on every row and a screen reader announces them
 * itself, so `3 of 12 items` inside the accessible name is heard twice.
 * `docs/accessibility.md`'s verified computed name ends at the percentage.
 */
export function spokenRow(
  name: string,
  typeWord: string,
  bytes: number,
  percent: number,
  ofName?: string,
): string {
  const label = name.trim();
  const word = typeWord.trim();
  const head = label === '' ? word : word === '' ? label : `${label}, ${word}`;
  const share = spokenPercent(percent);
  const of = share === '' || share === '0 percent' ? undefined : ofName;
  return spoken(head, bytes, percent, of);
}

/**
 * The fold row, in the same words the tile carries.
 *
 * `spokenFold(1204, 593_500_000, 0.08, 'Users')`
 *   → `1,204 smaller items, 593.5 megabytes, less than 1 percent of Users`
 *
 * The count comes first because it is the answer to the question the row
 * provokes — "what is in there?" — and a listener who stops after the first
 * clause has still learned the useful half.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT USED TO SAY `smaller objects, 1,204 items, …` AND THAT WAS TWO      │
 * │  FAULTS IN ONE CLAUSE.                                                    │
 * │                                                                          │
 * │  The noun was `objects` — the last surface still using it, after the      │
 * │  tile, main's wire label and the CLI's dump had all settled on `items` —  │
 * │  and the sentence then said the same fact twice, once as a category and   │
 * │  once as a count, because the category had no number in it. `foldTitle`   │
 * │  is one clause that carries both, and it is the clause the RECTANGLE      │
 * │  says, so a user who reads the tile and a user who hears the row are told │
 * │  the same thing in the same words.                                       │
 * │                                                                          │
 * │  ⚠️ AND IT NOW HANDLES THE ZERO CASE HONESTLY. A fold that swallowed      │
 * │  nothing is pure residual; the old sentence opened `smaller objects, no   │
 * │  items` — a category followed by its own denial — where `foldTitle`       │
 * │  answers `unattributed remainder`, which is what the thing is.            │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function spokenFold(count: number, bytes: number, percent: number, ofName?: string): string {
  return spoken(foldTitle(count), bytes, percent, ofName);
}
