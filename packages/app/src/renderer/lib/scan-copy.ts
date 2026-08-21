/**
 * scan-copy.ts — the picker's sentences, and the arithmetic behind its numbers.
 *
 * Everything a user READS on the picker screen is composed here, and everything
 * composed here is pure: no DOM, no store, no clock. That is what lets
 * `test/renderer-copy.test.ts` sweep it — the copy discipline can only police
 * strings it can reach, and a sentence assembled inside a view's render loop is
 * a sentence nothing will ever check. BooksyBear learned this the expensive way:
 * its voice rule was enforced by a hand-maintained array of eleven sentences,
 * and everything not in the array simply shipped unchecked.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE PROGRESS HONESTY SPLIT LIVES IN `scanFraction`, AND IT IS THE     │
 * │  ONE FUNCTION IN THIS FILE WORTH READING TWICE.                           │
 * │                                                                          │
 * │  A VOLUME scan has a denominator before it starts — the container already │
 * │  reports how many bytes are in use — so its bar is a real fraction.       │
 * │  A FOLDER scan has none, and cannot: how big a folder is IS the walk.     │
 * │                                                                          │
 * │  So this returns `null` rather than a guess, and `null` means the row     │
 * │  goes indeterminate. `docs/design.md`: "a bar at an invented percentage   │
 * │  is the one thing this product must never draw". It is the same rule as   │
 * │  the visible `hidden space` residual, one surface over.                   │
 * │                                                                          │
 * │  ⚠️ AND IT KEYS OFF PRESENCE, NEVER OFF ZERO. `bytesExpected: 0` would be │
 * │  a denominator, and dividing by it gives `Infinity` — which paints a full │
 * │  bar on a scan that has done nothing.                                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

/**
 * How a byte count becomes words.
 *
 * The views take one of these rather than reaching for a formatter directly, so
 * a test can hand in a fake and read what a row would say without asserting
 * against real byte arithmetic. `formatBytes` below — the engine's — is the
 * default every caller gets, so there is one voice for numbers unless somebody
 * deliberately supplies another.
 */
export type BytesFormatter = (bytes: number) => string;

/**
 * `128.5 GB`, `593.5 MB`, `1,009 bytes`.
 *
 * ⚠️ RE-EXPORTED FROM THE ENGINE RATHER THAN PORTED, AND THE PORT IS WHAT THIS
 * REPLACED. A second implementation in the renderer would drift on exactly the
 * cases that are hard — the singular "1 byte", decimal units against binary
 * ones, the rounding step that turns 999.97 MB into 1.0 GB — and two formatters
 * that disagree by a decimal place put one number in the picker and a different
 * one in the inspector FOR THE SAME DISK. That reads as a bug in the
 * measurement rather than in the printing, and measurement is what this product
 * is selling.
 *
 * `lib/speech.ts` reaches for the engine's spoken formatter the same way, for
 * the same reason; the two modules agreeing about where numbers come from is
 * the point.
 */
export { formatBytes } from '@driveshark/engine';

/**
 * The middle dot the whole product separates clauses with.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EXPORTED, AND IT WAS PRIVATE FOR A BRANCH WHILE THREE VIEWS EACH KEPT │
 * │  A COPY OF IT.                                                            │
 * │                                                                          │
 * │  `views/status-bar.ts`, `views/breadcrumb.ts` and `views/inspector.ts`    │
 * │  had each declared their own `const SEPARATOR = '·'`, so one character    │
 * │  had FOUR spellings — and the honest response at the time was to make the │
 * │  copies checkable rather than to pretend they were not copies:            │
 * │  `renderer-inspector.test.ts` read THIS FILE as source text and asserted  │
 * │  the two characters matched, the instrument gotcha 12 exists to provide.  │
 * │                                                                          │
 * │  That test could only ever catch drift AFTER it was written into a file.  │
 * │  One export removes the drift instead of watching it, which is what this  │
 * │  module is for: it is the single vocabulary across the picker, the status │
 * │  bar, the breadcrumb and the rail, and a separator is exactly the kind of │
 * │  one-glyph decision that gets retyped as a bullet or an interpunct        │
 * │  lookalike by somebody who never knew there was a rule.                   │
 * │                                                                          │
 * │  ⚠️ TWO SPELLINGS SURVIVE AND THEY ARE NOT VIEWS. `main/scan-service.ts`  │
 * │  and `packages/cli/src/treemap.ts` cannot import a renderer module — main │
 * │  may not, and the CLI is another package — which is the same exemption    │
 * │  the fold's vocabulary records above `foldTitle`, pinned the same way.    │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ IT IS SPACED BY ITS CALLERS RATHER THAN CARRYING ITS OWN PADDING. The
 * character alone is the contract; `views/inspector.ts` puts ` · ` inside an
 * `aria-hidden` span precisely so the whitespace disappears with the dot when a
 * clause is empty, and a constant that arrived pre-padded would defeat that.
 */
export const SEPARATOR = '·';

/**
 * Group an integer string in threes.
 *
 * Hand-rolled rather than `toLocaleString` for the engine's reason: a golden
 * table that passes on the developer's Node and fails elsewhere, because the two
 * were built against different ICU data, is worse than no golden table.
 */
function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * `1,204,318`.
 *
 * Same grouping as the byte formatter, for the same reason: an item count and a
 * byte count sit next to each other on one line, and two thousands separators
 * chosen independently is how they end up disagreeing.
 */
export function formatCount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return group(Math.trunc(Math.abs(n)).toString());
}

// --- The volume row ---------------------------------------------------------

/**
 * What the picker is allowed to know about a volume.
 *
 * ⚠️ DECLARED HERE RATHER THAN IMPORTED FROM `shared/ipc.ts`, AND IT IS THE
 * SAME BOUNDARY `views/contracts.ts` DRAWS. A renderer module that imports the
 * IPC contract is a module that can be handed a channel name. This is a
 * structural subset of `VolumeSummary`, so a real one satisfies it; the fields
 * absent from it are the fields the picker has no business reading.
 */
export interface VolumeFacts {
  readonly name: string;
  readonly capacityBytes: number;
  readonly freeBytes: number;
  readonly freePurgeableBytes: number;
  readonly kind: 'internal' | 'external' | 'network' | 'folder';
  readonly isStartup: boolean;
}

/**
 * What kind of thing this row is, in words.
 *
 * ⚠️ THERE IS NO ENCRYPTION FIELD ON A VOLUME SUMMARY, so this cannot say
 * "encrypted startup disk" however much the design sketch would like it to.
 * Inventing the word from `isStartup` would be asserting a fact about somebody's
 * FileVault state that nothing measured — which is the exact failure the mock
 * notice exists to prevent, one field over. If the sentence is wanted, the
 * summary has to carry the fact first.
 */
export function volumeKindLabel(volume: VolumeFacts): string {
  if (volume.kind === 'folder') return 'folder';
  if (volume.isStartup) return 'startup disk';
  if (volume.kind === 'network') return 'network volume';
  if (volume.kind === 'external') return 'external disk';
  return 'internal disk';
}

/** `994.7 GB · startup disk`. The row's quiet second line. */
export function volumeMetaLine(volume: VolumeFacts, format: BytesFormatter): string {
  return `${format(volume.capacityBytes)} ${SEPARATOR} ${volumeKindLabel(volume)}`;
}

/**
 * `318.2 GB free`.
 *
 * The row's subject, which is why it wears the accent ink — see the note at
 * `.volume-row__free` in `components.css`. Purgeable space is NOT added to it:
 * macOS reports space held by caches and local snapshots as free already, so a
 * row that added the two would show a disk with more space than it has.
 */
export function volumeFreeLabel(volume: VolumeFacts, format: BytesFormatter): string {
  return `${format(volume.freeBytes)} free`;
}

/**
 * The whole row, as one spoken name.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE ROW'S ACCESSIBLE NAME WAS THE VOLUME'S NAME AND NOTHING ELSE, AND │
 * │  THAT IS THE STEP `docs/accessibility.md`'S VOICEOVER SCRIPT FAILS ON.    │
 * │                                                                          │
 * │  Step 2: "Read every volume row with VO-→. Each should say the disk's     │
 * │  name, its size and what is free, as words rather than as 'gee bee'."    │
 * │  A `role="group"` labelled `Macintosh HD` says the name and stops; the    │
 * │  size and the free figure sit in child elements a user has to go into the │
 * │  group and hunt through — and when they get there both are compact, so    │
 * │  both are read as letters.                                               │
 * │                                                                          │
 * │  ⚠️ `format` IS THE SPOKEN FORMATTER HERE, NOT THE ROW'S. Every other     │
 * │  function in this file takes the compact one because everything else in   │
 * │  this file is printed. This one is only ever heard.                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * `Macintosh HD, startup disk, 994.7 gigabytes, 318.2 gigabytes free`
 *
 * A LABEL rather than a sentence: no full stop, because a screen reader reads
 * one as a pause and no control on the platform is named with one.
 */
export function volumeSpokenName(volume: VolumeFacts, format: BytesFormatter): string {
  const name = volume.name.trim();
  const parts = name === '' ? [] : [name];
  parts.push(volumeKindLabel(volume));
  // A capacity of zero is a volume that has not answered yet, and "0 bytes" is
  // a measurement it has not made. The clause is dropped rather than filled —
  // the omission rule `lib/speech.ts` states for a missing name.
  if (volume.capacityBytes > 0) parts.push(format(volume.capacityBytes));
  if (volume.freeBytes > 0) parts.push(`${format(volume.freeBytes)} free`);
  return parts.join(', ');
}

/**
 * The sentence that explains why Finder and DriveShark can disagree.
 *
 * `null` when there is nothing purgeable, so the row stays quiet rather than
 * printing a zero nobody asked about.
 */
export function purgeableNote(volume: VolumeFacts, format: BytesFormatter): string | null {
  if (volume.freePurgeableBytes <= 0) return null;
  return `${format(volume.freePurgeableBytes)} of that is purgeable`;
}

/**
 * How full the disk is, as a fraction of its capacity.
 *
 * ⚠️ THIS IS A MEASURE AND NOT A PROGRESS BAR, and the two are drawn
 * differently on purpose (`components.css`): this one is always complete and is
 * reporting a fact. A capacity of zero — a volume that has not answered yet —
 * reads as empty rather than dividing.
 */
export function usedFraction(volume: VolumeFacts): number {
  if (volume.capacityBytes <= 0) return 0;
  const used = volume.capacityBytes - volume.freeBytes;
  return clampFraction(used / volume.capacityBytes);
}

// --- A scan in flight -------------------------------------------------------

/**
 * The counters a scan pushes, as the picker reads them.
 *
 * A structural subset of `ScanProgress` — see the note on `VolumeFacts`. There
 * is no directory name here and there never will be: a scan visits every
 * directory on the volume, so a "currently scanning …" line is a live feed of
 * somebody's entire folder structure into the page.
 */
export interface ScanCounters {
  readonly entries: number;
  readonly bytes: number;
  readonly denied: number;
  readonly elapsedMs: number;
  /** The denominator, when this scan has an honest one. Absent on a folder. */
  readonly bytesExpected?: number;
}

/** Keep a fraction inside `[0, 1]` without ever reporting a NaN. */
function clampFraction(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value > 1 ? 1 : value;
}

/**
 * The honest fraction of a scan, or `null` when there is not one.
 *
 * See the box at the top of this file. `null` is not a failure — it is the
 * answer for every folder scan, and the row shows motion and a rate instead.
 */
export function scanFraction(counters: ScanCounters): number | null {
  const expected = counters.bytesExpected;
  if (expected === undefined || !Number.isFinite(expected) || expected <= 0) return null;
  return clampFraction(counters.bytes / expected);
}

/**
 * Entries per second, rounded.
 *
 * Zero until the first millisecond has elapsed, rather than a division that
 * produces `Infinity` on the very first tick.
 */
export function scanRate(counters: ScanCounters): number {
  if (counters.elapsedMs <= 0) return 0;
  return Math.round(counters.entries / (counters.elapsedMs / 1000));
}

/**
 * `1,204,318 items · 84.2 GB · 94,102/s · 12 unreadable`.
 *
 * This replaces the row's capacity line while a scan runs, because the question
 * on screen has changed: the capacity was what the user came to find out, and
 * during the walk what they want to know is that it is moving and how fast.
 *
 * `denied` is a clause rather than a footnote — without Full Disk Access it is
 * the number that explains the entire result.
 */
export function scanMetaLine(counters: ScanCounters, format: BytesFormatter): string {
  const parts = [
    `${formatCount(counters.entries)} items`,
    format(counters.bytes),
    `${formatCount(scanRate(counters))}/s`,
  ];
  if (counters.denied > 0) parts.push(`${formatCount(counters.denied)} unreadable`);
  return parts.join(` ${SEPARATOR} `);
}

// --- The fold, and the tiles a gate closed ----------------------------------
//
// ┌───────────────────────────────────────────────────────────────────────────┐
// │  ⚠️ ONE VOCABULARY, EVERY SURFACE, AND THAT IS THE WHOLE POINT OF PUTTING │
// │  IT HERE.                                                                 │
// │                                                                          │
// │  A fold is described in four places — the tile's own label, the           │
// │  inspector, the spoken row, and the CLI's dump — and before the           │
// │  design-review pass they said `1,204 smaller`, `smaller objects, 1,204    │
// │  items`, and `1204 smaller objects` for the same rectangle. Three         │
// │  spellings is how a reader concludes they are three different things.     │
// │                                                                          │
// │  So the words live in these three functions, the views import them, and   │
// │  the two spellings that cannot import them say so in a comment and are    │
// │  pinned by a test: `main/scan-service.ts`'s `labelForKind` (main may not  │
// │  import a renderer module) and `packages/cli/src/treemap.ts` (another     │
// │  package entirely). The same shape `main/prefs.ts` uses for the depth     │
// │  default.                                                                 │
// │                                                                          │
// │  ⚠️ AND THE COUNT IS ALWAYS `formatCount`. The fold's two lines are a     │
// │  count above a `formatBytes` size, and two thousands separators chosen    │
// │  independently is how one tile comes to print `1,204` above `8.7 GB` in   │
// │  one build and `1204` in the next.                                        │
// └───────────────────────────────────────────────────────────────────────────┘

/** What the app calls a fold, with no count in front of it. */
const FOLD_NOUN = 'smaller items';

/**
 * The same fold with the noun dropped — see `foldTitleShort`. The adjective is
 * doing the noun's job, which is what makes the short form plural-free.
 */
const FOLD_ADJECTIVE = 'smaller';

/** The same tile when it swallowed no item at all — see `foldTitle`. */
const RESIDUAL_ONLY = 'unattributed remainder';

/**
 * The residual's short form. The same NOUN with its adjective dropped, rather
 * than a new word: `unattributed` is the qualifier a narrow tile can lose, and
 * inventing a fourth spelling of this tile is the drift this module exists to
 * prevent.
 */
const RESIDUAL_SHORT = 'remainder';

/**
 * `1,204 smaller items`. The fold tile's name line, and the inspector's.
 *
 * ⚠️ THE SINGULAR IS A REAL CASE AND `1 smaller items` IS WRONG. A fold of one
 * happens wherever a parent kept all but its smallest child, which near the
 * bottom of a map is common rather than exotic — so the plural is chosen from
 * the count rather than baked into a constant.
 *
 * ⚠️ AND ZERO IS NOT A FOLD OF NOTHING, IT IS A DIFFERENT TILE. A `'smaller'`
 * cell with `foldedCount: 0` is pure residual: bytes a parent's children do not
 * account for, from a denied subtree or from hardlink dedup. Those bytes are
 * real and the tile must exist — dropping it is the one thing the fold prevents
 * — but there is no item in it to count, and `0 smaller items` reads as a bug
 * in the counter rather than as a fact about the disk. `unattributed remainder`
 * is what the CLI's dump has always called it, and using its words here is the
 * unification rather than a fourth spelling.
 */
export function foldTitle(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return RESIDUAL_ONLY;
  if (n === 1) return '1 smaller item';
  return `${formatCount(n)} ${FOLD_NOUN}`;
}

/**
 * `108 smaller` — the same fold in two words, and `remainder` for the residual.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THESE EXIST BECAUSE A PLAIN FOLD HAD NO SHORTER FORM TO FALL BACK TO,  │
 * │  AND SO WENT STRAIGHT TO THE ELLIPSIS.                                    │
 * │                                                                          │
 * │  `fitComposedName` shortens composed copy rather than cutting it, and its │
 * │  rungs are the clauses, then the head, then a second spelling of the      │
 * │  head. A fold WITH context has one (`foldContextTitle` drops `in Users`   │
 * │  and lands on `foldTitle`); a fold WITHOUT context had `foldTitle` at     │
 * │  both ends, so the ladder ran out at its first rung and the last resort   │
 * │  fired on an ordinary tile. The shipped build drew `108 small…` for       │
 * │  `108 smaller items` [verified: launching] — the same class of defect as  │
 * │  the `108 …ems` that `fitComposedName` was written to end, arriving       │
 * │  through the one door it left open.                                       │
 * │                                                                          │
 * │  ⚠️ AND THE SHORT FORM HAS NO PLURAL PROBLEM, which is why it is this      │
 * │  wording rather than a clipped noun. `smaller` is an adjective standing   │
 * │  in for the noun, so `1 smaller` and `108 smaller` are both right and the │
 * │  singular case `foldTitle` has to special-case does not arise here.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function foldTitleShort(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return RESIDUAL_SHORT;
  return `${formatCount(n)} ${FOLD_ADJECTIVE}`;
}

// ┌───────────────────────────────────────────────────────────────────────────┐
// │  ⚠️ `foldTitleTiny` IS DELETED, AND THE ARGUMENT FOR IT IS KEPT HERE       │
// │  BECAUSE IT IS A GOOD ONE THAT LOST.                                      │
// │                                                                          │
// │  It wrote `+108`: "a count with a mark that says AND MORE, not an         │
// │  abbreviation of the sentence above it. On a tile too narrow for two      │
// │  words the reader still gets the one fact that distinguishes a fold from  │
// │  a folder — that it stands for many things rather than one — and the size │
// │  line below it says how much."                                            │
// │                                                                          │
// │  WHAT OVERRULED IT: `Visual target.dc.html` pin 14, a user decision of    │
// │  2026-08-18. The document's complaint is that the map spelled a fold four │
// │  ways at once — `+108`, `93 smaller items in Users`, `88 smaller items`   │
// │  and an unlabelled sliver — and its rule is ONE string: `{n} smaller      │
// │  items`, its size on the next line, `largest {name} {size}` where there   │
// │  is room. "Never a bare count, never a `+`."                              │
// │                                                                          │
// │  ⚠️ WHAT DELETING IT COSTS, MEASURED RATHER THAN ASSERTED. `+108` was     │
// │  also the rung that kept `fitComposedName`'s TRUNCATION from ever firing  │
// │  on a fold: it fits anywhere, so the ladder never ran out. Without it a   │
// │  fold between about 88 and 100px wide has no whole spelling that fits —   │
// │  `65 smaller` is 75.5px at the 15px name face and such a tile has about   │
// │  70px of text width — and the old last resort would have printed          │
// │  `65 smal…`, which is the exact defect `fitComposedName` and              │
// │  `foldTitleShort` were both written to end. So the last resort moved with │
// │  it: a synthetic tile's name is DROPPED rather than cut, and the tile     │
// │  keeps its dot lattice and its size line. One tile on the mock, at one of │
// │  nine viewport-and-depth combinations, is silent where it used to say     │
// │  `+65` `[verified: run 2026-08-18]`.                                     │
// └───────────────────────────────────────────────────────────────────────────┘

/**
 * `1,204 smaller items in Users` — the same fold, told apart from the one
 * beside it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ AN EXPLODED ROOT PUTS TWO FOLDS ON ONE LEVEL, AND WITHOUT THIS THEY   │
 * │  ARE THE SAME SENTENCE TWICE.                                             │
 * │                                                                          │
 * │  When one folder holds 70% or more of the map, its frame is not drawn and │
 * │  its children are promoted beside the root's own — so each source parent  │
 * │  keeps its own tail, and the map (and the rail, which lists them as       │
 * │  sibling rows) shows two grey tiles both reading "N smaller items" for    │
 * │  different halves of the picture. `CellWire.contextName` exists to end    │
 * │  that, and this is the one place its words are chosen.                    │
 * │                                                                          │
 * │  ⚠️ `in X` RATHER THAN A `·` CLAUSE, which is a judgement about grammar   │
 * │  rather than about separators. The rest of this file uses the middle dot  │
 * │  to join facts that stand alone ("994.7 GB · startup disk"); "in Users"   │
 * │  does not stand alone — it completes the phrase in front of it, and a dot │
 * │  before it would read as a second, unrelated fact about the tile.         │
 * │                                                                          │
 * │  ⚠️ AND `contextName` IS THE FOLDER THAT CONTAINS EVERY ITEM IN THE FOLD  │
 * │  — the dominant child, not the end of its chain. The wire's own doc       │
 * │  carries the argument; the point here is that "in X" is a containment     │
 * │  claim and it is one this string is entitled to make.                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Absent, empty or blank context falls back to `foldTitle` exactly — the
 * ordinary fold, which is every fold on every map that does not explode, and
 * `"1,204 smaller items in "` would be the alternative.
 */
export function foldContextTitle(n: number, contextName: string | null | undefined): string {
  const title = foldTitle(n);
  const context = (contextName ?? '').trim();
  return context === '' ? title : `${title} in ${context}`;
}

/**
 * `largest Xcode.app 28.7 GB` — the biggest single thing inside a fold.
 *
 * ⚠️ THE NAME IS `CellWire.foldLargestName` AND NOTHING ELSE WILL DO. The fold
 * absorbs the children below the floor AND every sibling the layout's
 * read-through stepped past, so the largest thing in it is frequently not a
 * child of the tile the fold sits in — and on the measured startup volume the
 * naive answer was wrong by 37x. A caller composing this line from cells it can
 * see is composing it from the wrong set.
 *
 * ⚠️ THE NAME IS OPTIONAL BECAUSE THE WIRE'S IS. A blank one drops the clause
 * rather than printing `largest  28.7 GB` with a hole in it — the omission rule
 * `lib/speech.ts` states for a missing name, one surface over.
 */
export function foldLargestLine(name: string, sizeText: string): string {
  const trimmed = name.trim();
  return trimmed === '' ? `largest ${sizeText}` : `largest ${trimmed} ${sizeText}`;
}

/**
 * `96 items, none over 4.2 MB` — what is inside a tile the layout CLOSED.
 *
 * A closed tile is a folder the map drew as a flat rectangle because a gate
 * stopped the descent: the depth cap, the area gate, a rect with no room left
 * after its header, the cell budget, or a fold that would have been the whole
 * interior. Without this line it is indistinguishable from a file, and the
 * question it answers — "is there one big thing in there or a hundred small
 * ones" — is the only question worth asking about a rectangle you cannot open.
 *
 * ⚠️ `sizeText` IS NULLABLE BECAUSE THE WIRE'S `closedLargestBytes` IS. Nothing
 * inside a closed tile need have any bytes, and `none over 0 bytes` is a
 * sentence about nothing; the count then stands on its own.
 *
 * ⚠️ AND ZERO ITEMS SAYS NOTHING AT ALL, RETURNING `''`. The engine never
 * writes a zero count — "nothing closed is nothing to say" is its own rule at
 * the field — so this is the defensive branch, and silence is the honest
 * version of it: a real leaf must not be given a subtitle claiming it holds
 * nothing.
 */
export function closedLeafSubtitle(n: number, sizeText: string | null): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  const items = n === 1 ? '1 item' : `${formatCount(n)} items`;
  return sizeText === null || sizeText === '' ? items : `${items}, none over ${sizeText}`;
}

// --- The hidden-space tile, which now carries the whole permission story -----
//
// ┌───────────────────────────────────────────────────────────────────────────┐
// │  ⚠️ THE TILE REPLACED A DOCKED BAND, AND THESE TWO STRINGS ARE WHAT MOVED. │
// │                                                                          │
// │  A ~120px card with a violet primary button was the brightest element on  │
// │  a screen whose whole job is a picture of somebody's disk, and the design │
// │  review's mock has no band at all: the cause, the count and the route all │
// │  sit inside the hatched rectangle that IS the shortfall.                  │
// │                                                                          │
// │    hidden space          <- the tile's own name, from the wire            │
// │    30.1 GB               <- its size line                                 │
// │    3 folders unreadable  <- `deniedFoldersLine`                           │
// │    Grant access          <- `GRANT_ACCESS_LINE`, drawn in `--accent`      │
// │                                                                          │
// │  They live here beside the fold's four composers for the same reason      │
// │  those do: a count above a `formatBytes` size, with a plural that is a    │
// │  real case, is exactly the shape that ends up spelled three ways.         │
// │                                                                          │
// │  ⚠️ AND THE COPY NEVER DEMANDS. `docs/tasks.md` P2.1 and `lib/fda-copy.ts`│
// │  are emphatic: the denied state is a state the product WORKS IN. `Grant   │
// │  access` is an offer of a route, in two words, on a tile the user went    │
// │  looking at — not a notice they have to dismiss.                          │
// └───────────────────────────────────────────────────────────────────────────┘

/**
 * `3 folders unreadable`, `1 folder unreadable`, `''` at none.
 *
 * ⚠️ A COUNT OF DIRECTORIES, NOT OF BYTES, AND THE TILE ALREADY PRINTS THE
 * BYTES. `ScanReady` carries `hiddenBytes` and nothing else about the residual
 * — the frozen manifest has no counter in it — so this number comes from
 * `ScanProgress.denied`, which the store retains past `scan:ready` precisely so
 * this line can exist. See `AppState.deniedCount`.
 *
 * ⚠️ ZERO SAYS NOTHING RATHER THAN `0 folders unreadable`. Hidden space with no
 * refusal behind it is a genuine shortfall — hardlink dedup, a container that
 * accounts for bytes the walk cannot see — and a zero here would blame a
 * permission for it.
 */
export function deniedFoldersLine(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  return n === 1 ? '1 folder unreadable' : `${formatCount(n)} folders unreadable`;
}

/**
 * The hidden tile's fourth line: the route, as two words.
 *
 * Sentence case like every other control in this product, and a VERB rather
 * than a destination — `Open System Settings` is what the Settings panel's
 * button says, because there the user has already asked how; here they have
 * only pointed at a rectangle.
 */
export const GRANT_ACCESS_LINE = 'Grant access';

/**
 * Whether the hidden tile offers the Full Disk Access route at all.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ ONE PREDICATE FOR THE LINE AND FOR THE CLICK, WHICH IS THE WHOLE       │
 * │  REASON IT IS A FUNCTION. The tile IS the link — there is no DOM inside a  │
 * │  canvas — so "does it say `Grant access`" and "does clicking it open       │
 * │  System Settings" are two readings of one fact, and two copies of the      │
 * │  condition is how a rectangle comes to advertise a route it does not have  │
 * │  (or, worse, to open System Settings with no invitation on it).            │
 * │                                                                          │
 * │  This is `views/feedback.ts`'s own argument at its `fdaShortfall`, which   │
 * │  extracted the band's predicate so the banner and the spoken sentence      │
 * │  could not drift. Different clauses, same reason.                          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ IT KEYS ON THE REFUSAL COUNT, NOT ON `hiddenBytes`. Hidden space exists on
 * a fully-permitted disk; what Full Disk Access fixes is a directory the
 * scanner was *refused*, and that is what `denied` counts. Offering the grant
 * against a shortfall no permission would recover is the nag P2.1 forbids.
 *
 * @param fdaGranted `state.fda?.granted === true`. UNMEASURED IS NOT GRANTED —
 *   `lib/fda-copy.ts`'s `fdaSteps` offers the same route in both the `denied`
 *   and the `unmeasured` state, because "we have not looked" is not a reason to
 *   withhold a route from somebody whose folders were demonstrably refused.
 */
export function offersGrantAccess(deniedCount: number, fdaGranted: boolean): boolean {
  return !fdaGranted && Number.isFinite(deniedCount) && deniedCount > 0;
}

// --- How any of it was measured ---------------------------------------------

/**
 * The methodology footnote at the foot of the inspector, at every subject.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT LIVED IN `views/inspector.ts` AND THAT WAS THE BUG THE VIEW'S OWN  │
 * │  COMMENT NAMED. `renderer-copy.test.ts` says of itself: "If a sentence    │
 * │  appears in a view, that is the bug, not this test's blind spot" — the    │
 * │  static sweep reads `lib/*.ts` as text, so a sentence in a view is a      │
 * │  sentence the voice rule never sees. It sat there only because `lib/` was │
 * │  another agent's tree that phase. Moved, it is swept like everything      │
 * │  else here, with no test written for it by name.                          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ IT IS SHOWN AT EVERY SUBJECT RATHER THAN AT THE VOLUME ROOT, and that is
 * the whole point of it. This is `AGENTS.md`'s honest-accounting promise in one
 * sentence each way, and the moment a reader wants it is the moment a number is
 * not the number they expected — which is a folder deep in a tree, never the
 * root they landed on. The two VOLUME figures beside it stay root-only, because
 * those are claims about a volume and are false anywhere else; this is a claim
 * about the MEASUREMENT and is true everywhere.
 *
 * Both halves are `[verified: source]`: allocated rather than apparent sizes are
 * `AGENTS.md`'s founding claim and `views/preview.ts` is built around it, and a
 * second hardlink is attributed EXACTLY zero bytes by the scanner's walker
 * (`ReferenceWalker.swift` — `hardlinksDeduped`).
 *
 * ⚠️ THE THIRD PART OF THAT PROMISE IS NOT HERE, DELIBERATELY. The disclosed
 * imprecision where APFS clones cannot be told apart is conditional on the
 * volume's `cloneMapping` capability, which no caller of this constant holds —
 * and an unconditional sentence about it would be the one thing a methodology
 * note exists to prevent: a disclosure that is itself not measured.
 */
export const FOOTNOTE = 'Sizes are on-disk allocated bytes. Hard links are counted once.';

// --- Labels -----------------------------------------------------------------

/**
 * Every fixed string on the picker, in one object.
 *
 * ⚠️ SENTENCE CASE THROUGHOUT, INCLUDING BUTTONS. `docs/design.md`: Title Case
 * reads as a marketing surface, and this is a utility somebody opened because
 * their disk is full.
 */
export const PICKER_LABELS = {
  scan: 'Scan',
  cancel: 'Cancel',
  /** The foot control, once it is the only thing that can stop a folder walk. */
  cancelScan: 'Cancel scan',
  looking: 'Looking for disks…',
  noDisks: 'No disks found.',
  /** The disclosure that holds text DriveShark did not write. */
  technicalDetail: 'Technical detail',
} as const;

/**
 * `Scan Macintosh HD`.
 *
 * ⚠️ THE BUTTON'S ACCESSIBLE NAME CARRIES THE VOLUME AND ITS VISIBLE LABEL DOES
 * NOT, which is the standard shape for a control repeated down a list: on
 * screen the column of buttons reads as one repeated action, and out of context
 * — in the VoiceOver rotor, or spoken by itself — "Scan" alone would be four
 * identical items with no way to tell which disk each one belongs to. The
 * accessible name starts with the visible word, so Voice Control still matches
 * somebody saying "Scan".
 */
export function scanButtonName(volumeName: string): string {
  return `Scan ${volumeName}`;
}

/** `Cancel scanning Macintosh HD`. The same rule, for the same button. */
export function cancelButtonName(volumeName: string): string {
  return `Cancel scanning ${volumeName}`;
}

/** `Scanning Macintosh HD` — the progress bar's own name, not the button's. */
export function progressName(volumeName: string): string {
  return `Scanning ${volumeName}`;
}

// --- Announcements ----------------------------------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ WHAT MAY BE SPOKEN, AND THE LIST IS CLOSED.                          │
 * │                                                                          │
 * │  A scan starting · a scan finishing · a re-root · the staged set         │
 * │  changing · the outcome of a deletion. Nothing else, and specifically    │
 * │  NEVER a hover or a focus change: the hover model rewrites the inspector │
 * │  on every mouse-move, and a live region wired to that produces           │
 * │  continuous speech that makes the app unusable rather than accessible.   │
 * │  `docs/accessibility.md` is explicit that debouncing is not a refinement │
 * │  here — it is what makes the region viable at all.                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const ANNOUNCE = {
  /**
   * A folder scan cannot name what it is walking — the paths rule means the
   * renderer never learns where the folder is, and it would be the wrong thing
   * to speak even if it did.
   */
  scanStarted(volumeName: string | null): string {
    return volumeName === null ? 'Scanning the folder you chose.' : `Scanning ${volumeName}.`;
  },

  /**
   * ⚠️ THE HIDDEN NUMBER IS IN THE ANNOUNCEMENT, NOT ONLY ON THE SCREEN. It is
   * the residual the incumbent silently clamps to zero, and it is the product's
   * whole accounting claim — so a screen-reader user hears it at the moment it
   * is measured rather than having to go looking for it.
   */
  scanFinished(scan: { attributedBytes: number; hiddenBytes: number }, format: BytesFormatter): string {
    return `Scan finished. ${format(scan.attributedBytes)} accounted for, ${format(scan.hiddenBytes)} hidden.`;
  },

  scanCancelled(): string {
    return 'Scan cancelled.';
  },

  /** The signature navigation. `rootName` is a name, never a path. */
  reRooted(rootName: string, format: BytesFormatter, sizeBytes: number): string {
    return `Now showing ${rootName}, ${format(sizeBytes)}.`;
  },

  /**
   * The staged set changed. The total is what emptying would actually free,
   * with refused rows excluded — counting a refused row into the headline would
   * promise back space the app has already decided it will not take.
   */
  collectorChanged(count: number, totalBytes: number, refusedCount: number, format: BytesFormatter): string {
    const staged =
      count === 1 ? '1 item staged' : `${formatCount(count)} items staged`;
    const head = `${staged}, ${format(totalBytes)} to free.`;
    if (refusedCount <= 0) return head;
    const refused = refusedCount === 1 ? '1 cannot be removed.' : `${formatCount(refusedCount)} cannot be removed.`;
    return `${head} ${refused}`;
  },

  /**
   * The one announcement that interrupts. Something left the user's disk, and
   * they need to know it happened rather than finding out when they next
   * navigate.
   */
  deletionFinished(): string {
    return 'Moved to the Trash.';
  },

  deletionFailed(): string {
    return 'Nothing was moved to the Trash.';
  },
} as const;

// --- Throttling -------------------------------------------------------------

/**
 * Counters arrive at 10 Hz. The row writes at 4 Hz.
 *
 * ⚠️ THE THROTTLE IS NOT A PERFORMANCE TWEAK, IT IS LEGIBILITY. Text that
 * changes ten times a second cannot be read — the digits are a blur, and a user
 * trying to see whether a scan is progressing gets less information from more
 * updates. Four is fast enough to feel live and slow enough that a number can
 * be looked at.
 */
export const META_WRITE_INTERVAL_MS = 250;

/**
 * `aria-valuenow` moves at 2 Hz, half the visible rate.
 *
 * A live progress value is re-read by assistive technology when it changes, so
 * this is the same argument as the throttle above with a lower ceiling: the
 * visible number can afford to be livelier than the spoken one.
 */
export const ARIA_WRITE_INTERVAL_MS = 500;

/** The announcer settles for this long before it speaks. Last message wins. */
export const ANNOUNCE_DEBOUNCE_MS = 400;

/**
 * Has enough time passed to write again?
 *
 * `lastAt === null` means nothing has been written yet, which always writes —
 * the first tick of a scan must land immediately or the row sits blank for a
 * quarter of a second at the exact moment the user is looking for a reaction.
 */
export function shouldWrite(lastAt: number | null, now: number, intervalMs: number): boolean {
  if (lastAt === null) return true;
  // A clock that went backwards (a machine waking from sleep mid-scan) would
  // otherwise stall every write until real time caught up.
  if (now < lastAt) return true;
  return now - lastAt >= intervalMs;
}
