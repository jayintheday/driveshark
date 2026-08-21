/**
 * views/breadcrumb.ts — the answer to "where am I", and the way back.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  IT OWNS THE WHOLE 34px ROW NOW, NOT JUST THE TRAIL: an ↑ control at the  │
 * │  left end, the crumbs in the middle, and a context read-out at the right. │
 * │                                                                          │
 * │  The design review's finding was that the shipped chrome had "no          │
 * │  breadcrumb where navigation lives" — the trail was one of three regions  │
 * │  sharing a 40px status bar with a summary sentence and the bin, and it    │
 * │  was the region that gave way. All three things in this row answer the    │
 * │  same question, so they are one object: WHERE you are, the way OUT of     │
 * │  where you are, and HOW MUCH of the disk you are looking at.              │
 * │                                                                          │
 * │  ⚠️ THE TRAIL ITSELF IS UNCHANGED BY THE MOVE. `trailSteps`, the elision, │
 * │  the hoisted clustering and `upTargetFrom` are exactly what they were;    │
 * │  what is new is two elements either side of the <nav> and one derivation  │
 * │  for each.                                                                │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Composed entirely from `state.crumbs`, which main fills from `tree:ancestors`
 * on every re-root. This view holds no trail of its own: two places deciding
 * what the ancestor chain is means two places that can disagree about it, and
 * the one that is wrong is always the one on screen. The one exception is the
 * context read-out, which is about the MAP rather than about the trail and is
 * read from `state.treemap` and `state.scan` — see `contextReadout`, which is
 * where the only arithmetic in this file lives, why it refuses to divide two
 * particular numbers by each other, and why `MapFacts` no longer lets it see
 * one of them.
 *
 * ⚠️ THE CURRENT ROOT IS TEXT, NOT A CONTROL. A button that re-roots where you
 * already are is a control whose only possible outcome is nothing happening, and
 * a user who presses it learns that the app ignores them rather than that they
 * were already there. `aria-current="location"` says the same thing to a screen
 * reader, which is how it stays reachable without being pressable.
 *
 * ⚠️ IT TRUNCATES FROM THE MIDDLE, WHICH `docs/tasks.md` P1.1 REQUIRES BY NAME.
 * The two ends are the two facts a trail exists to carry — which disk this is,
 * and what you are looking at — so a trail that dropped either end to fit would
 * have thrown away the reason it is on screen. The middle is the part a user can
 * reconstruct, and it is the part that goes.
 *
 * The crumb sizes are spoken but not printed: `docs/design.md` gives the strip
 * `--crumbs-h` and one line, and a row of byte counts at that density reads as
 * noise. A screen reader has no density problem, so `lib/speech.ts` puts the
 * size in the label where it costs nothing.
 *
 * ⚠️ THE DECISIONS ARE EXPORTED AND PURE, for the reason `views/toolbar.ts`
 * states about its own: what a trail SHOWS — which crumbs survive the elision,
 * which of them read as one cluster, and where "up" lands — is a derivation,
 * and `renderer-chrome.test.ts` exercises it in a Node process with no DOM.
 */

import { formatBytes as defaultFormatBytes } from '@driveshark/engine';

import type { AppState } from '../store.js';
import { IDS } from '../element-ids.js';
import { percentLine, spoken } from '../lib/speech.js';
// ⚠️ `SEPARATOR` IS IMPORTED NOW AND WAS RESTATED BELOW FOR A BRANCH — see the
// box at its declaration for why one character had four spellings and what
// closed it. `renderer-chrome.test.ts` pins this row's composed read-out against
// the sentences the copy modules build, which is unchanged by the move.
import { SEPARATOR } from '../lib/scan-copy.js';
import { el, setText } from './dom.js';
import type { AppActions, View } from './contracts.js';

/**
 * How many crumbs are shown before the middle collapses.
 *
 * Five is what fits the strip at a plausible window width with names of an
 * ordinary length. It is not a measurement, and the report says so: the honest
 * version measures the rendered width and collapses until it fits, which needs
 * layout reads this view has no reason to do sixty times a second and every
 * reason to avoid on a re-root.
 */
const MAX_CRUMBS = 5;

/** Kept from the end when the middle collapses. The volume is kept from the front separately. */
const TAIL_CRUMBS = 3;

/**
 * What the trail's derivations read out of a crumb.
 *
 * ⚠️ A STRUCTURAL SUBSET, DECLARED HERE RATHER THAN IMPORTED FROM
 * `shared/ipc.ts` — the boundary rule `views/contracts.ts` states and
 * `renderer-element-contract.test.ts` enforces, and the same shape
 * `views/toolbar.ts` declares for the volume name. A real `Crumb` satisfies it.
 *
 * `hoisted` is a claim about a crumb AND THE ONE AFTER IT: the next crumb is
 * this one's dominant hoist child, so a map opened at either draws the same
 * picture. It is ABSENT rather than `false` on an ordinary step, which is why
 * every read below is `=== true`.
 */
export interface CrumbFacts {
  readonly hoisted?: boolean;
}

/** The same, for the one derivation that has to name a destination. */
export interface CrumbTarget extends CrumbFacts {
  readonly nodeId: number;
}

/**
 * One thing the strip draws: a crumb, or the collapsed middle.
 *
 * `index` is the crumb's position in `state.crumbs`, so the caller reads names,
 * sizes and ids from the trail it already has rather than from a copy of it.
 */
export type TrailStep =
  | {
      readonly kind: 'crumb';
      readonly index: number;
      /**
       * This crumb and the one drawn after it are one step of the picture, so
       * they are spaced as one cluster.
       *
       * ⚠️ IT IS ABOUT THE RENDERED NEIGHBOUR, NOT ABOUT THE CRUMB. A crumb
       * whose partner was elided away is not grouped with the ellipsis that
       * replaced it — the cluster is a visual claim that two names are one
       * step, and there is nothing to make that claim about once the second
       * name is gone.
       */
      readonly grouped: boolean;
    }
  | { readonly kind: 'elision'; readonly hidden: number };

/**
 * What the strip draws, in order.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE MIDDLE STILL COLLAPSES, BUT NOT THROUGH A JOINED PAIR.            │
 * │                                                                          │
 * │  The cut used to be arithmetic: keep the volume, keep the last three,     │
 * │  elide whatever is between. A hoisted run made that cut able to land      │
 * │  INSIDE a cluster — the head elided, its target kept — which renders as   │
 * │  a name that is half of a thing, next to an ellipsis standing for the     │
 * │  other half. So the tail is extended backwards over a run boundary until  │
 * │  it starts on a crumb whose head is either shown or does not exist.       │
 * │                                                                          │
 * │  It never eats crumb 0 (the volume is the other end the trail exists to   │
 * │  carry), and a run long enough to reach it simply shows everything —      │
 * │  which is the honest outcome: a trail whose middle is ONE step of the     │
 * │  map has no middle worth collapsing.                                      │
 * │                                                                          │
 * │  The counting is unchanged. A run is its member count, here and in the    │
 * │  elision's spoken "N more levels", because each crumb is still a place    │
 * │  the user can go.                                                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function trailSteps(crumbs: readonly CrumbFacts[]): TrailStep[] {
  const steps: TrailStep[] = [];
  if (crumbs.length === 0) return steps;

  // Where the kept tail begins. `1` means nothing is elided at all: crumb 0 is
  // always kept, so a tail starting at 1 covers the whole trail.
  let tailStart = 1;
  if (crumbs.length > MAX_CRUMBS) {
    tailStart = crumbs.length - TAIL_CRUMBS;
    while (tailStart > 1 && crumbs[tailStart - 1]?.hoisted === true) tailStart -= 1;
  }
  const hidden = tailStart - 1;

  for (let i = 0; i < crumbs.length; i += 1) {
    if (i === 1 && hidden > 0) steps.push({ kind: 'elision', hidden });
    if (i > 0 && i < tailStart) continue;
    steps.push({
      kind: 'crumb',
      index: i,
      grouped: crumbs[i]?.hoisted === true && shown(i + 1),
    });
  }
  return steps;

  function shown(index: number): boolean {
    if (index >= crumbs.length) return false;
    return index === 0 || index >= tailStart;
  }
}

/**
 * Where "up" goes from the end of this trail — a `nodeId`, or `null` at the
 * root, where there is nowhere above.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT SKIPS THE RUN RATHER THAN STEPPING THROUGH IT, AND THE ALTERNATIVE │
 * │  IS A CONTROL THAT LOOKS BROKEN.                                          │
 * │                                                                          │
 * │  A crumb marked `hoisted` is one the map READ THROUGH: opening at it and  │
 * │  opening at the crumb after it produce the same picture. So an "up" that  │
 * │  landed on it would spend a keystroke, re-request a map, re-root the      │
 * │  whole app — and redraw the identical tiles. Press it four times through  │
 * │  a `Library/Application Support/Vendor/Data` chain and nothing visible    │
 * │  happens four times, which is indistinguishable from a dead key.          │
 * │                                                                          │
 * │  ⚠️ NEVER PAST CRUMB 0. The volume root is a destination even when the    │
 * │  whole trail is one read-through, because it is where the picture is      │
 * │  bounded by the disk rather than by a folder.                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function upTargetFrom(crumbs: readonly CrumbTarget[]): number | null {
  // The parent — the ordinary answer, and the one the whole walk starts from.
  let index = crumbs.length - 2;
  if (index < 0) return null;
  while (index > 0 && crumbs[index]?.hoisted === true) index -= 1;
  return crumbs[index]?.nodeId ?? null;
}

/**
 * Is the ↑ control pressable from here?
 *
 * ⚠️ EXPORTED AS ITS OWN DERIVATION RATHER THAN INLINED AS `!== null`, because
 * what it answers is a QUESTION ABOUT A CONTROL and `upTargetFrom` answers a
 * question about a trail. They agree today and must go on agreeing: a disabled
 * ↑ that still had somewhere to go is a dead control, and a live one with
 * nowhere to go is a press that does nothing — the exact failure `upTargetFrom`
 * spends a box avoiding one level down.
 */
export function canGoUp(crumbs: readonly CrumbTarget[]): boolean {
  return upTargetFrom(crumbs) !== null;
}

/**
 * What the context read-out needs from the map. A real `TreemapWire` satisfies it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ `explodedSizeBytes` IS DELIBERATELY NOT DECLARED HERE, AND THE       │
 * │  ABSENCE IS THE FIX RATHER THAN AN OMISSION.                              │
 * │                                                                          │
 * │  It used to be here, and the read-out preferred it — which put the        │
 * │  PROMOTED FOLDER's bytes on a row whose every other element names the     │
 * │  MAP's root. Launch QA read `Macintosh HD … 256 GB · 50% of Macintosh   │
 * │  HD` at the volume root: the volume, asserted to be 78% of itself, while  │
 * │  the status bar three rows down said `512 GB in view` about the same    │
 * │  picture. Zoomed into a subtree it read `17.5 GB · 2%` under a crumb      │
 * │  saying `System` against `24.3 GB in view` — two sizes for one subject.   │
 * │                                                                          │
 * │  A `TreemapWire` still carries the field; this interface is what decides  │
 * │  whether this file can SEE it. Structural refusal beats a comment saying  │
 * │  "do not divide these", because the pair cannot be joined by a hand that  │
 * │  only holds one of them. `renderer-chrome.test.ts` also reads this file   │
 * │  as text and asserts the name appears nowhere in it.                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface MapFacts {
  readonly scanId: string;
  /**
   * Which node the map is rooted at. Compared against the scan's own root — see
   * the identity refusal in `contextReadout`.
   */
  readonly rootId: number;
  /**
   * The ROOT CELL's size, which includes hidden space: the whole of what is
   * drawn, and the same number `views/status-bar.ts` calls `in view`. See
   * `contextReadout`.
   */
  readonly rootSizeBytes: number;
}

/** The same, from the reconciliation. A real `ScanReady` satisfies it. */
export interface ScanFacts {
  readonly scanId: string;
  /** Which node was scanned. The map is the WHOLE scan when this matches `MapFacts.rootId`. */
  readonly rootId: number;
  /**
   * What was scanned, in total: the container's bytes in use for a volume scan,
   * and the folder's own attributed bytes for a folder scan
   * (`main/scan-service.ts` picks between them). Either way it is the total of
   * the thing `crumbs[0]` names, which is what makes it the honest denominator.
   */
  readonly volumeUsedBytes: number;
}

/** The right end of the row, as two decided numbers. */
export interface ContextReadout {
  /**
   * The map's own total — everything drawn, hidden space included, which is the
   * same figure the status bar publishes as `in view`. `null` before a map
   * lands.
   */
  readonly bytes: number | null;
  /** Its share of what was scanned, 0–100, or `null` when that cannot be stated. */
  readonly share: number | null;
}

const NO_CONTEXT: ContextReadout = { bytes: null, share: null };

/**
 * What the right end of the row is entitled to claim.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE SUBJECT IS THE MAP'S ROOT, WHICH IS THE THING THE LAST CRUMB    │
 * │  NAMES — NEVER THE FOLDER AN EXPLOSION PROMOTED.                          │
 * │                                                                          │
 * │  Every other element of this row is about the map's root: the trail ends  │
 * │  on it, `aria-current="location"` is on it, `upTargetFrom` navigates      │
 * │  away from it. A size beside all of that is read as ITS size, because     │
 * │  there is nothing else on the row for it to belong to — and the exploded  │
 * │  folder has no crumb, no tile and no other mention anywhere in the        │
 * │  window. Taking `explodedSizeBytes` here therefore did not "describe      │
 * │  what the canvas is mostly showing"; it printed one folder's bytes under  │
 * │  another folder's name.                                                  │
 * │                                                                          │
 * │  `rootSizeBytes` is the root CELL's size — hidden space included, the     │
 * │  denominator every tile's area was computed against, and byte-for-byte    │
 * │  the figure `views/status-bar.ts` publishes as `in view`. The two         │
 * │  read-outs are on screen at once, so they agree by construction rather    │
 * │  than by coincidence, and `renderer-chrome.test.ts` pins them to each     │
 * │  other.                                                                  │
 * │                                                                          │
 * │  ⚠️ AND THE SHARE IS STILL NEVER `explodedSizeBytes / rootSizeBytes` —    │
 * │  that pair is not reachable from this file at all now (`MapFacts`). The   │
 * │  wire agent's warning, verbatim, because it is why the field is absent:   │
 * │  "AND IT IS NOT NECESSARILY 70% OF `rootSizeBytes` ITSELF. The 70% test   │
 * │  is applied to the DOMINANT CHILD; this is the end of that child's own    │
 * │  read-through chain, each link of which holds at least 90% of the last.   │
 * │  A chain three links long therefore lands at about two thirds of the      │
 * │  root, and a header that asserted 'this folder is 70% of the map' from    │
 * │  these two numbers would be printing an arithmetic that does not hold."   │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND THE SCAN IDS MUST MATCH, WHICH IS NOT PARANOIA. `main/scan-service.ts`
 * records that a SUBTREE RESCAN replaces the whole held snapshot, so
 * `volumeUsedBytes` then describes the subtree rather than the volume — and for
 * the frames between one landing and the other, the two halves of this division
 * are about different snapshots. A percentage computed across that seam is
 * exactly the kind of plausible wrong number `AGENTS.md` says costs somebody a
 * day. `null`, and the caller prints the bytes alone.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ AND `null` WHEN THE MAP IS THE WHOLE SCAN, DECIDED BY IDENTITY       │
 * │  RATHER THAN BY ARITHMETIC — THE REFUSAL THIS PASS WIDENED.               │
 * │                                                                          │
 * │  `ofName` is `crumbs[0]`, the thing that was scanned. At the volume root  │
 * │  the map IS that thing, so a share there is a percentage of something     │
 * │  against itself, and `100% of Macintosh HD` is a line that has to be      │
 * │  read to learn nothing. The old test was `bytes >= total`, which is the   │
 * │  same refusal reached through the numbers — and numbers drift: a          │
 * │  residual recomputed a byte low prints `>99% of Macintosh HD` instead,    │
 * │  which is the same falsehood CLAMPED INTO LOOKING SENSIBLE. `AGENTS.md`   │
 * │  is explicit that a missing figure is honest and a nearly-right one is    │
 * │  the failure this product exists to avoid, so the identity is asked       │
 * │  first and the arithmetic guard is kept behind it as the belt to its      │
 * │  braces.                                                                 │
 * │                                                                          │
 * │  It is also the INSPECTOR'S rule arriving here: that panel hides its root │
 * │  percentage "when the parent IS the root, where the two would say the     │
 * │  same thing twice".                                                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE VISUAL TARGET'S PIN 5 ASKS THIS ROW TO PRINT                     │
 * │  `920.5 GB · 100% of disk` AT THE SCAN ROOT. REFUSED, AND THE ARGUMENT IS │
 * │  RECORDED HERE SO THE NEXT PASS DOES NOT REBUILD IT BLIND.                │
 * │                                                                          │
 * │  ⚠️ THE PIN'S OWN RULE IS ALREADY KEPT. "A percentage never appears       │
 * │  without its referent" is what `percentLine` enforces — it returns `''`   │
 * │  for a nameless denominator and `contextText` falls back to the bytes     │
 * │  alone. The build satisfies the RULE and declines the SENTENCE, which is  │
 * │  the pass's own instruction where the two disagree.                       │
 * │                                                                          │
 * │  · "of disk" IS A FALSE DENOMINATOR, AND IT IS FALSE TWICE.               │
 * │    `volumeUsedBytes` is `m.volume.containerUsed` — bytes IN USE           │
 * │    `[verified: source — shared/ipc.ts, "Container-level bytes in use"]` — │
 * │    and `ScanReady` carries `freeBytes` as a SEPARATE field. So on any     │
 * │    disk with free space the map is not 100% of the disk, and the picker   │
 * │    two screens back shows the capacity that says so. And on a FOLDER      │
 * │    SCAN `volumeUsedBytes` is `attributed` — the folder's own total — so   │
 * │    "disk" names something the number was never divided by. Nothing on     │
 * │    this row gates on `isVolumeScan`. That is the same wording the         │
 * │    build-fixes pass refused, for the same reason, one pass ago.           │
 * │                                                                          │
 * │  · AND SPELLING IT `100% of {volume}` DOES NOT SAVE IT. That is a share   │
 * │    of a thing against itself: 100 in every scan that has ever run, 100    │
 * │    by construction rather than by measurement, and the one clause on the  │
 * │    row that has to be read to learn nothing.                              │
 * │                                                                          │
 * │  · IT WOULD RE-OPEN GOTCHA 14(c), WHICH FIRED HERE. The identity clause   │
 * │    above is the ONE LINE that stops a residual recomputed a byte low      │
 * │    printing `>99% of {volume}` — the same falsehood clamped into looking  │
 * │    sensible. Launch QA found it; deleting the clause is how it returns.   │
 * │                                                                          │
 * │  ⚠️ THERE IS AN HONEST FORM AND IT IS A DIFFERENT FACT, NOT THIS ONE:     │
 * │  used-over-CAPACITY, which would need `capacityBytes` on `ScanFacts` and  │
 * │  a gate on `isVolumeScan`. That is a NEW claim on this row rather than a  │
 * │  restatement of the one it makes, so it is a design decision and not a    │
 * │  pin. Recorded, not taken.                                                │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function contextReadout(map: MapFacts | null, scan: ScanFacts | null): ContextReadout {
  if (map === null) return NO_CONTEXT;

  const bytes = map.rootSizeBytes;
  if (!Number.isFinite(bytes) || bytes < 0) return NO_CONTEXT;

  if (scan === null) return { bytes, share: null };
  if (scan.scanId !== map.scanId) return { bytes, share: null };
  if (scan.rootId === map.rootId) return { bytes, share: null };

  const total = scan.volumeUsedBytes;
  if (!Number.isFinite(total) || total <= 0) return { bytes, share: null };
  if (bytes >= total) return { bytes, share: null };

  return { bytes, share: (bytes / total) * 100 };
}

/**
 * The read-out, in words: `738.7 GB` or `738.7 GB · 81% of Macintosh HD`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT NAMES WHAT WAS DIVIDED BY, RATHER THAN SAYING "of disk", AND THAT  │
 * │  IS A DELIBERATE DIVERGENCE FROM THE DESIGN REVIEW'S MOCK.                │
 * │                                                                          │
 * │  `views/inspector.ts` made the same call one panel over and states the    │
 * │  reason: after a re-root the map's root is a FOLDER, and "of disk" would  │
 * │  be a claim about the volume that the number is not a percentage of.      │
 * │  Here the denominator is the SCAN's total, so "of disk" is wrong twice —  │
 * │  it is the bytes in USE rather than the capacity, and on a folder scan it │
 * │  is not the disk at all. `ofName` is `crumbs[0]`, which is what           │
 * │  `volumeUsedBytes` is the total of in both cases.                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Empty for a map that has not landed, so the caller writes nothing rather than
 * a placeholder — the volume-name rule `views/toolbar.ts` states.
 */
export function contextText(
  readout: ContextReadout,
  ofName: string,
  format: (bytes: number) => string,
): string {
  const bytes = readout.bytes;
  if (bytes === null) return '';
  const size = format(bytes);
  if (readout.share === null) return size;
  // `percentLine` is empty for an unusable figure or a nameless denominator, and
  // the bytes alone are the honest fallback — never a bare `81%` with nothing
  // said about what of.
  const share = percentLine(readout.share, ofName);
  return share === '' ? size : `${size} ${SEPARATOR} ${share}`;
}

/**
 * The ↑ control's glyph.
 *
 * ⚠️ U+2191, A MATHEMATICAL ARROW, NOT AN EMOJI. The suite's zero-emoji rule is
 * absolute in user-facing strings and `renderer-element-contract.test.ts`
 * enforces it over the markup; this glyph is a symbol in the same family as the
 * ⌘ in the filter placeholder. It is also `aria-hidden` in effect — the button
 * carries an explicit name below, because "up arrow" is a description of a
 * picture and `UP_NAME` is a description of what pressing it does.
 */
const UP_GLYPH = '↑';

/** What the ↑ control is called. A label, so no full stop. */
const UP_NAME = 'Go up one level';

export interface BreadcrumbDeps {
  actions: AppActions;
  /**
   * The engine's `formatBytes`, for the context read-out.
   *
   * ⚠️ OPTIONAL, AND THAT IS ABOUT A FROZEN FILE RATHER THAN ABOUT THE NUMBER.
   * `main.ts` constructs this view and is orchestrator-owned (AGENTS.md), so a
   * REQUIRED dep would be a change to it landing in this agent's commit. The
   * default is the same function main would inject — `views/inspector.ts`
   * imports it directly on exactly this footing — so the two cannot disagree
   * about what `738.7 GB` looks like. Threading it explicitly is proposed in
   * the report; nothing here changes when it lands.
   */
  formatBytes?: (bytes: number) => string;
}

export function createBreadcrumbView(deps: BreadcrumbDeps): View {
  const format = deps.formatBytes ?? defaultFormatBytes;

  const nav = el(IDS.breadcrumb);
  // The stylesheet styles `.crumbs`; the markup places `#breadcrumb`. Adding the
  // class here keeps `index.html` untouched — several concurrent agents are also
  // not editing it.
  //
  // ⚠️ THE ELEMENT HAS MOVED TWICE AND THIS LOOKUP HAS NOT CHANGED ONCE. It was
  // free on the result screen, then in the status bar's `.status-bar__crumbs`
  // slot, and is now in a 34px row of its own above the map — and it kept its
  // id through both, which is the whole reason `el()` goes on finding it. What
  // the newest home gives back is WIDTH: the trail no longer shares a 40px line
  // with a summary sentence and the bin, which is what `--bin-chip-max` and
  // `--bin-reason-max` in `styles/` were the receipt for. `MAX_CRUMBS` is still
  // five and still deliberately unmeasured; the honest fix is still the one
  // above — measure the rendered width and collapse until it fits.
  nav.classList.add('crumbs');

  // ⚠️ THROUGH `el()`, LIKE EVERY OTHER CONTRACT ELEMENT, WHICH IS FATAL ON A
  // RENAME. That is the point of it (`views/dom.ts`): a `querySelector` that
  // returned null would leave the ↑ control and the context read-out unbuilt
  // and the trail looking merely plain — the silent half of the failure
  // `renderer-element-contract.test.ts` exists for. The row briefly had no id
  // at all, because `element-ids.ts` is orchestrator-owned and the markup may
  // not place an id the contract has not declared; `IDS.breadcrumbRow` landed
  // with the version chip's removal, in one coordinated commit.
  const row = el(IDS.breadcrumbRow);

  // ---- the ↑ control, at the left end -------------------------------------

  // ⚠️ A REAL <button> WITH A REAL NAME. It is the trail's first gesture and
  // `styles/` draws it quiet (`.crumb-row__up`) precisely so it does not read as
  // a different KIND of destination from the crumbs after it — but quiet is a
  // treatment, and a <div> with a click handler would be a control a screen
  // reader cannot find and a keyboard cannot reach.
  //
  // ┌─────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️⚠️ ITS INK IS THE ACCENT'S FOURTH JOB, AND THE DEAD STATE IS NOT THAT │
  // │  INK DIMMED. Style-reference pass ruling 21, user decision 2026-08-17.  │
  // │                                                                        │
  // │  `docs/design.md` licensed a FOURTH job for the accent for this one     │
  // │  control — "the one navigation affordance in a row that has no other    │
  // │  interactive glyph" — because the row's other pressable things are text │
  // │  buttons and there is nothing for a bare U+2191 to read as a control    │
  // │  BY. The amendment, and the argument that no fifth job follows from it, │
  // │  are written down there rather than in `styles/`.                       │
  // │                                                                        │
  // │  ⚠️ WHAT THAT COSTS THIS FILE IS NOTHING AND WHAT IT COSTS THE          │
  // │  STYLESHEET IS ONE EXTRA RULE. `up.disabled` below is the whole of the  │
  // │  live/dead distinction, and `base.css`'s global `:disabled { opacity:   │
  // │  0.38 }` is the only thing that acts on it by default — which over      │
  // │  `--surface-0` composites the accent to `rgb(58, 48, 98)`, chroma       │
  // │  50/255 and still plainly violet `[verified: run 2026-08-18, headless   │
  // │  Chromium against the shipped stylesheets]`. A violet arrow that does   │
  // │  nothing is the exact failure the ruling names, so `.crumb-row__up`     │
  // │  needs a `:disabled` ink of its own that returns it to a neutral        │
  // │  (`rgb(48, 49, 54)`, what it paints today). The accent then means       │
  // │  "there is somewhere to go" and means it nowhere else.                  │
  // └─────────────────────────────────────────────────────────────────────────┘
  const up = document.createElement('button');
  up.type = 'button';
  up.className = 'crumb-row__up';
  up.textContent = UP_GLYPH;
  up.setAttribute('aria-label', UP_NAME);
  // ⚠️ DISABLED UNTIL A TRAIL SAYS OTHERWISE. The view mounts before the first
  // scan, where `crumbs` is empty and there is nowhere above; a control that
  // starts live and is corrected on the first render is live for the whole of
  // the picker.
  up.disabled = true;
  up.addEventListener('click', () => {
    // ⚠️ `upTargetFrom`, NOT `crumbs[length - 2]`. A crumb the map read through
    // is one that redraws the identical picture, so an "up" that landed on it
    // spends a keystroke and a whole re-root to change nothing — see the box at
    // that function. The same call `main.ts` makes for ⌘↑, so the pointer route
    // and the keyboard route cannot disagree about where up is.
    const target = upTargetFrom(current?.crumbs ?? []);
    if (target === null) return;
    deps.actions.reroot(target);
  });
  row.insertBefore(up, nav);

  const list = document.createElement('ol');
  list.className = 'crumbs__list';
  // A real list, so a screen reader says "list, 4 items" and the depth of the
  // trail is a fact rather than something to be counted by stepping.
  nav.append(list);

  // ---- the context read-out, at the right end ------------------------------

  // ⚠️ APPENDED TO THE ROW RATHER THAN TO THE <nav>, and the difference is
  // structural: it is not a step of the trail and must not be inside the
  // landmark that says it is one. `styles/`'s `margin-left: auto` on
  // `.crumb-row__context` is what puts it at the right end — the ONE auto margin
  // in this row, because two in a flex row split the free space and would
  // strand the crumbs in the middle.
  const context = document.createElement('span');
  context.className = 'crumb-row__context';
  row.append(context);

  /** The last state, for the ↑ control's click — which has no state argument. */
  let current: Readonly<AppState> | null = null;

  /**
   * What is on screen, as a string.
   *
   * ⚠️ REBUILDING UNCONDITIONALLY WOULD DESTROY THE BUTTON UNDER THE POINTER.
   * `render` runs on every store notification, which includes a progress tick at
   * 10 Hz during a rescan, and `replaceChildren` on this list would replace the
   * crumb the user is moving towards. It is the same trap `views/boot-
   * placeholder.ts` records hitting in the volume list.
   */
  let signature = '';

  return {
    render(state: Readonly<AppState>): void {
      current = state;
      const crumbs = state.crumbs;

      // ┌─────────────────────────────────────────────────────────────────────┐
      // │  ⚠️ THE ROW'S TWO ENDS ARE WRITTEN BEFORE THE SIGNATURE GUARD, AND  │
      // │  PUTTING THEM AFTER IT WOULD BE A BUG WITH A LONG FUSE.             │
      // │                                                                    │
      // │  The guard below asks "is this the same TRAIL", and that is the     │
      // │  right question for the crumb list. It is the wrong question for    │
      // │  the context read-out, which depends on `state.treemap` and         │
      // │  `state.scan`: a depth change, a resize and a colour-mode switch    │
      // │  all replace the map wholesale while leaving the trail identical    │
      // │  (`store.ts`: the treemap "is replaced wholesale — on every re-root │
      // │  AND on every window resize"). Skipped there, the size on the right │
      // │  would be the one from before the last relayout, indefinitely.      │
      // │                                                                    │
      // │  Both writes are no-ops when nothing changed — `setText` compares   │
      // │  first, and the boolean is guarded — so the cost of doing this on   │
      // │  every notification is one string composition at the rate a scan    │
      // │  ticks, which is the bargain `views/status-bar.ts` already made for │
      // │  the line beside it.                                                │
      // └─────────────────────────────────────────────────────────────────────┘
      const nowhere = !canGoUp(crumbs);
      if (up.disabled !== nowhere) up.disabled = nowhere;

      setText(
        context,
        contextText(
          contextReadout(state.treemap, state.scan),
          // What the share is OF: the thing that was scanned, which is the first
          // crumb. `views/toolbar.ts`'s `volumeName` reads the same slot for the
          // same reason, and the report proposes sharing the accessor.
          crumbs[0]?.name ?? '',
          format,
        ),
      );

      // ⚠️ `hoisted` IS IN THE SIGNATURE, because it changes what is DRAWN — a
      // cluster, and possibly a wider tail — without changing a single name,
      // id or size. A trail that gained or lost a mark while keeping its nodes
      // would otherwise be a trail this view decided it had already painted.
      const next = crumbs
        .map(
          (crumb) =>
            `${crumb.nodeId}:${crumb.name}:${crumb.sizeBytes}${crumb.hoisted === true ? ':h' : ''}`,
        )
        .join('|');
      if (next === signature) return;
      signature = next;

      if (crumbs.length === 0) {
        list.replaceChildren();
        return;
      }

      const items: HTMLLIElement[] = [];
      const last = crumbs.length - 1;

      for (const step of trailSteps(crumbs)) {
        if (step.kind === 'elision') {
          items.push(elision(step.hidden));
          continue;
        }
        const crumb = crumbs[step.index];
        if (crumb === undefined) continue;
        items.push(item(crumb, step.index === last, step.grouped));
      }

      list.replaceChildren(...items);
    },
  };

  function item(
    crumb: AppState['crumbs'][number],
    isCurrent: boolean,
    grouped: boolean,
  ): HTMLLIElement {
    const li = document.createElement('li');
    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ A CLUSTER IS SPACING, NOT STRUCTURE, AND THE CRUMBS STAY WHOLE.  │
    // │                                                                    │
    // │  "Users › alex" reads as one step because the map draws it as one  │
    // │  tile — but each half is still a place, and each half is still its  │
    // │  own <button> that re-roots there. (The map re-hoists from          │
    // │  wherever it is asked to open, so re-rooting to the head of a run   │
    // │  is not a wasted press: it is the same picture arrived at by the    │
    // │  route the user chose.) Wrapping a run in one control would delete  │
    // │  destinations from the keyboard order to make a gap look right.     │
    // │                                                                    │
    // │  ⚠️ THE CLASS IS ON THE ITEM, NOT ON THE CRUMB, because the join it │
    // │  tightens is BETWEEN items: `.crumbs__list` puts the gap there and  │
    // │  the chevron is a `::before` on the FOLLOWING item, neither of      │
    // │  which the inner element can reach. The head of each joined pair is │
    // │  what carries it, so `styles/` reaches both halves of a run of any  │
    // │  length with one adjacency rule. Nothing here depends on that rule  │
    // │  existing: with no CSS at all the trail is exactly what it was.     │
    // └─────────────────────────────────────────────────────────────────────┘
    li.className = grouped ? 'crumbs__item crumbs__item--hoisted' : 'crumbs__item';

    if (isCurrent) {
      const here = document.createElement('span');
      here.className = 'crumb crumb--current';
      here.setAttribute('aria-current', 'location');
      here.textContent = crumb.name;
      here.setAttribute('aria-label', spoken(crumb.name, crumb.sizeBytes, 0));
      li.append(here);
      return li;
    }

    const button = document.createElement('button');
    button.className = 'crumb';
    button.type = 'button';
    button.textContent = crumb.name;
    // ⚠️ THE LABEL SAYS WHAT PRESSING IT DOES. "Users" alone is a name; a trail
    // is a row of names, and a screen-reader user stepping through it needs to
    // know these are destinations rather than a description of where they are.
    button.setAttribute('aria-label', `Go to ${spoken(crumb.name, crumb.sizeBytes, 0)}`);
    // ⚠️ A RE-ROOT, NOT A `back()`. `lib/history.ts` argues it at length: a
    // breadcrumb click is a navigation that happens to go upwards, so it visits,
    // and Forward afterwards returns to where the user was. The incumbent
    // truncates instead, and the teardown research measured its Forward staying
    // disabled.
    button.addEventListener('click', () => deps.actions.reroot(crumb.nodeId));
    li.append(button);
    return li;
  }

  /** The collapsed middle. Not a control: there is no single node it could re-root to. */
  function elision(hidden: number): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'crumbs__item crumbs__item--elided';

    const mark = document.createElement('span');
    mark.className = 'crumb crumb--elided';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = '…';

    // ⚠️ `sr-only` IS THE CLASS THAT EXISTS, and the mismatch this comment used
    // to report is CLOSED: `index.html` said `visually-hidden` on the result
    // heading while `styles/base.css` defined `.sr-only`, so that heading was
    // visible; the markup now says `sr-only` too `[verified: source]`. The line
    // below always used the spelling that is actually defined, which is why
    // nothing here changes.
    const spokenCountEl = document.createElement('span');
    spokenCountEl.className = 'sr-only';
    spokenCountEl.textContent = `${hidden} more ${hidden === 1 ? 'level' : 'levels'}`;

    li.append(mark, spokenCountEl);
    return li;
  }
}
