/**
 * prefs.ts — the settings, and the disk they survive on.
 *
 * `docs/tasks.md` P2.3 asks that settings "contain nothing that needs
 * explaining", and this is that list held to: how deep the chart draws, how
 * small an arc has to be before it folds, and whether the fold is expanded.
 * Everything else somebody might reach for — a theme, a units toggle, a colour
 * scheme — is already decided by `docs/design.md` and is not the user's to
 * relitigate through a checkbox.
 *
 * ⚠️ NOT EVERY FIELD HERE IS A SETTING, AND THE TREEMAP ADDED THE FIRST TWO
 * THAT ARE NOT. `depth` and `colourMode` are toolbar controls rather than
 * Settings rows, and `minTilePx` has no control at all
 * (`docs/briefs/treemap-context.md`, rulings 5 and 7) — it is the honesty
 * floor, design-owned, and it lives here only because it must persist and
 * because the CLI and the app have to lay one snapshot out identically. What
 * they all share is that this file owns their BOUNDS, which is the property
 * `handlers.ts` depends on.
 *
 * ⚠️ AND THERE IS NO MIGRATION, BY RULING (ruling 7). A prefs file written by
 * an older build simply has no `depth` key and gets the default; the loader
 * drops keys it does not recognise on the next write, which is exactly how the
 * sunburst's `rings` and `minSweepDeg` left — the cut deleted the fields and
 * nothing was written to migrate anything. That is the whole story, recorded so
 * nobody writes a version field for it.
 *
 * ⚠️ ELECTRON-FREE AND NODE-FREE. Reading and writing are injected, so the
 * clamping — which is the only logic here and the only part worth testing — is
 * exercised without a filesystem.
 *
 * ⚠️ EVERY VALUE IS CLAMPED ON THE WAY IN AND ON THE WAY OUT. A preferences
 * file is a file on somebody's disk that an editor, a sync conflict or a
 * half-finished write can corrupt, so what comes back off it is untrusted input
 * exactly like an IPC payload. `depth: 0` would draw nothing and read as a
 * broken app; `minTilePx: 0` would defeat the fold and emit a tile per node,
 * which is the frame budget gone and the honesty floor with it.
 */

import type { Prefs, PrefsPatch } from '../shared/ipc.js';
import { logInfo, logWarn } from './log.js';

/**
 * The defaults.
 *
 * ⚠️ `minTilePx: 3` IS THE DESIGN FLOOR, NOT A TUNING PREFERENCE. It is the
 * short edge below which a tile stops being something a pointer can land on,
 * and a tile nobody can point at is not a tile — so folding it into "smaller
 * objects" is the honest answer rather than a shortcut. The sunburst's
 * equivalent was `minSweepDeg: 0.6`, settled the same way and for the same
 * reason, and the cut took it with the chart it measured.
 *
 * ⚠️ `depth: 2`, BY USER DECISION 2026-08-18, AND THIS IS THE ONE PLACE THAT
 * DECIDES IT. The number has been 3, then 4, then 3, then 2, and every argument
 * is kept — the ones that LOST are what stop it being moved back by somebody
 * re-deriving them from scratch.
 *
 * THE SPEC'S 3: its mocks show three levels from a root where content spreads
 * immediately. THE 4 THAT REPLACED IT: a real startup volume did not spread —
 * the dominant-child chain (Users -> <user>) ate two of the three levels before
 * anything branched, so depth 3 landed on giant tiles with blank interiors, the
 * nesting that IS the product drawn as one big rectangle, and 4 bought back the
 * level the chain had eaten `[verified: launching 2026-08-17 — Phase-0 baseline]`.
 * WHAT RETIRED THE 4 was `EXPLODE_SHARE_PCT` rather than a change of taste: a
 * dominant directory's frame is not drawn at all and its children are PROMOTED
 * to depth 1, so the level the 4 was buying back is now spent on content rather
 * than on wrappers, and a cap of 4 over an exploded map is a level of confetti
 * the calm pass exists to prevent.
 *
 * ⚠️ AND THE 2 IS A PRODUCT DECISION RATHER THAN A MEASUREMENT, WHICH IS WHY IT
 * IS RECORDED AS ONE. No launch QA asked for it and no number here was measured
 * against a volume: the user asked for a calmer opening map. `maxDepth` is a CAP
 * (ruling 5b), so this does not flatten what is already drawn — it stops the
 * descent one level earlier under the few tiles big enough to have gone further.
 *
 * ⚠️ IT IS ALSO `DEPTH_MIN`, SO THE MAP NOW OPENS AT THE SHALLOWEST SETTING THE
 * CONTROL OFFERS and the stepper's `-` button is disabled at boot. That is the
 * intended reading of "default at 2 levels" rather than an off-by-one, and it is
 * the one consequence worth checking before this number is trusted again: the
 * first thing a new user sees is a control that can only go one way.
 *
 * ⚠️ ONE PIECE OF HISTORY THAT NOW READS DIFFERENTLY, AND IT IS NOT AN ARGUMENT
 * AGAINST THIS VALUE. Gotcha 21 records six design passes reviewed at a
 * persisted `depth: 2` nobody had chosen, and gotcha 22 records the `<select>`
 * type-ahead that set it. The defect in both was that the value was reached
 * SILENTLY and then disagreed with the shipped default — and both halves are
 * gone: the control is a stepper with no type-ahead to eat a digit, and 2 is now
 * the number a fresh prefs file is given rather than one it drifted to.
 *
 * It remains a STARTING point: it is the one knob here a user actually turns,
 * which is why it was worth tuning against a real tree rather than by eye.
 *
 * ⚠️ FOUR OTHER FILES RESTATE THIS NUMBER AND NONE OF THEM DECIDES IT:
 * `renderer/store.ts`'s first-paint placeholder (a mismatch is a depth flicker
 * on the first map), `renderer/views/toolbar.ts`'s `DEPTH_DEFAULT` (a mismatch
 * is a control reading one depth over a map drawn at another),
 * `cli/src/treemap.ts`'s `TREEMAP_DEFAULTS` (a mismatch is the CLI and the app
 * disagreeing about the same tree), and the dead `?? 3` in `renderer/main.ts`.
 *
 * The first three are pinned back to this line by tests that read this file as
 * TEXT — `renderer-chrome.test.ts` for the two renderer copies,
 * `cli-treemap.test.ts` for the CLI — because none of them can import a
 * main-process module. The fourth is deliberately UNPINNED: it is unreachable
 * (`NormalisedPrefs` guarantees `depth`), so nothing on screen depends on it
 * and a test would be asserting the contents of dead code. It is kept in step
 * by hand only so a dead spelling cannot read as a live disagreement.
 */
export const DEFAULT_PREFS: NormalisedPrefs = {
  expandSmaller: false,
  depth: 2,
  minTilePx: 3,
  colourMode: 'size',
};

/**
 * `Prefs` with every optional field narrowed back to REQUIRED.
 *
 * ⚠️ THE POINT IS THAT `normalise` ALWAYS PRODUCES THEM, AND THE OPTIONALITY IN
 * `shared/ipc.ts` IS ABOUT A FROZEN FILE RATHER THAN ABOUT THE DOMAIN (see the
 * comment on `Prefs`). Without this type every reader in main would have to
 * write `prefs.depth ?? 4` — a second spelling of the default, in as many
 * places as there are readers, each of which could drift from the one above.
 * Stating the guarantee once in the type is what makes those `??`s wrong to
 * write rather than merely unnecessary.
 *
 * (The sunburst's `rings` and `minSweepDeg` passed through this Pick for one
 * commit on the way out, optional for the same frozen-file reason the three
 * below were optional on the way in. They left `Prefs`, this Pick and
 * `normalise` together, which is what made that a single deletion rather than
 * three.)
 */
export type NormalisedPrefs = Prefs &
  Required<Pick<Prefs, 'depth' | 'minTilePx' | 'colourMode'>>;

/**
 * How many levels the treemap draws below its current root.
 *
 * ⚠️ 2 AT THE BOTTOM RATHER THAN 1, AND IT IS NOT A ROUNDING OF "SOME". At
 * depth 1 the map is a single row of top-level tiles with nothing inside them,
 * which is a bar chart drawn as rectangles — the nesting IS the product, and a
 * setting that can turn it off is a setting that can make the app stop being
 * itself. 6 at the top is where the label thresholds bite: below it the tiles
 * carry no text (`labelMode` needs 88x32 px), so deeper levels add cells the
 * renderer draws, the hit test scans and nobody can read.
 */
const DEPTH_MIN = 2;
const DEPTH_MAX = 6;

/**
 * The honesty floor's own bounds, in CSS px of short edge.
 *
 * ⚠️ THE FLOOR HAS A FLOOR, AND ZERO IS NOT IN RANGE. `minTilePx: 0` does not
 * produce a more honest map; it produces one where the fold never fires, every
 * sliver is emitted, and the `MAX_CELLS` budget starts truncating instead —
 * which loses tiles silently rather than gathering them into something the user
 * can see and click. 2 px is the smallest short edge a pointer can plausibly
 * land on; past 8 px the fold starts swallowing directories a person would
 * expect to see by name.
 */
const MIN_TILE_MIN = 2;
const MIN_TILE_MAX = 8;

/**
 * The colour modes that exist.
 *
 * ⚠️ `'age'` IS ABSENT ON PURPOSE AND AN UNKNOWN STRING FALLS BACK TO `'size'`
 * RATHER THAN BEING KEPT. `shared/ipc.ts`'s `Prefs.colourMode` carries the
 * argument: the frozen record has no mtime, so the mode cannot be computed at
 * all. A prefs file that has somehow acquired `colourMode: "age"` — a future
 * build downgraded, a hand edit — must not round-trip it, because a persisted
 * value nothing can render is a map that comes back blank with no explanation.
 */
const COLOUR_MODES: ReadonlyArray<NonNullable<Prefs['colourMode']>> = ['size', 'kind'];

export interface PrefsStorage {
  read(): unknown;
  write(prefs: Prefs): void;
}

export class PrefsStore {
  #prefs: NormalisedPrefs;

  constructor(private readonly storage: PrefsStorage) {
    this.#prefs = normalise(storage.read());
    announceDrift(this.#prefs);
  }

  get(): NormalisedPrefs {
    return this.#prefs;
  }

  /**
   * Apply a change. Absent means "leave it alone" — the BooksyBear
   * `BookEditFields` rule, minus the `null`-means-clear half, because no
   * preference here has a cleared state.
   */
  set(patch: PrefsPatch): NormalisedPrefs {
    this.#prefs = normalise({ ...this.#prefs, ...patch });
    try {
      this.storage.write(this.#prefs);
    } catch (err) {
      // A settings write that fails is not worth losing the change the user
      // just made in the running session over. It is worth a line, because a
      // preference that silently never persists is a bug people report as
      // "it keeps forgetting".
      logWarn('prefs', `could not persist: ${err instanceof Error ? err.message : String(err)}`);
    }
    return this.#prefs;
  }
}

/* ┌───────────────────────────────────────────────────────────────────────────┐
   │  ⚠️⚠️ A MIS-CONFIGURED BUILD MUST ANNOUNCE ITSELF, AND THIS IS THE REASON  │
   │  THE VISUAL-TARGET PASS EXISTS AT ALL.                                    │
   │                                                                          │
   │  `~/Library/Application Support/Electron/prefs.json` held `"depth": 2`    │
   │  while the shipped default was 3, so every design review on this branch  │
   │  was screenshotted against a map ONE LEVEL SHALLOWER than the product     │
   │  opens at — for six passes, and nobody noticed. A persisted preference    │
   │  is invisible by construction: it produces a build that is different      │
   │  from the one everybody else is running and looks exactly like it.        │
   │                                                                          │
   │  So a divergence from `DEFAULT_PREFS` gets one line at boot, naming BOTH  │
   │  values. Not a warning — a non-default preference is the feature working  │
   │  — and not silence, which is what cost six passes.                        │
   │                                                                          │
   │  ⚠️ IT RUNS ON THE CONSTRUCTOR ONLY, NEVER ON `set`. `set` is the user    │
   │  turning a knob, where the divergence is the point and a line per         │
   │  keystroke is noise. This is about what the app STARTED with.             │
   │                                                                          │
   │  ⚠️ IT PRINTS PREFERENCES AND NOTHING ELSE. `AGENTS.md` allows a path in  │
   │  a log only where a path explains a failure; every field here is a        │
   │  number, a boolean or one of two mode names, so nothing about the user's  │
   │  disk can reach the stream through it. Zero emoji, per the suite rule.    │
   │                                                                          │
   │  ⚠️ IT IS DELIBERATELY NOT A `logWarn`. A warn line is a claim that       │
   │  something is wrong, and `depth: 4` is not wrong — it is a setting. The   │
   │  reader this exists for is somebody comparing a screenshot against a      │
   │  mock, and INFO is the level they will already be capturing.              │
   └───────────────────────────────────────────────────────────────────────────┘ */
function announceDrift(prefs: NormalisedPrefs): void {
  // Keyed off DEFAULT_PREFS rather than off a written-out list, so a field added
  // to the defaults is covered without a second edit here — the shape of hole
  // Gotcha 17 records is a check that quietly stops covering what it names.
  const drift = (Object.keys(DEFAULT_PREFS) as Array<keyof NormalisedPrefs>)
    .filter((key) => prefs[key] !== DEFAULT_PREFS[key])
    .map((key) => `${key}=${String(prefs[key])} (default ${String(DEFAULT_PREFS[key])})`);
  if (drift.length === 0) return;
  logInfo('prefs', `non-default at boot: ${drift.join(', ')}`);
}

/**
 * Coerce anything into a usable `Prefs`.
 *
 * ⚠️ COERCES RATHER THAN REFUSES, WHICH IS THE OPPOSITE OF EVERY PAYLOAD READER
 * IN `handlers.ts`, AND THE DIFFERENCE IS WHAT IS AT STAKE. Refusing a
 * malformed `nodeId` costs one failed request; refusing a malformed preferences
 * file would mean an app that will not start because a number in a JSON file is
 * a string. Nothing here can destroy anything, and every field has a sensible
 * default — so the right answer is the default and a working chart. It is
 * `readListBooksParams`'s rule, for the same reason: these are refinements of a
 * thing that has to render regardless.
 */
export function normalise(raw: unknown): NormalisedPrefs {
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    expandSmaller:
      typeof record['expandSmaller'] === 'boolean'
        ? record['expandSmaller']
        : DEFAULT_PREFS.expandSmaller,
    // ⚠️ THE TREEMAP'S THREE, DEFAULTED RATHER THAN CARRIED FORWARD WHEN
    // ABSENT. That is the whole of the migration story (ruling 7): a prefs file
    // written before these existed has no key for them, gets the default, and
    // is rewritten without whatever old keys it had. Nothing versions anything.
    depth: clampInt(record['depth'], DEFAULT_PREFS.depth, DEPTH_MIN, DEPTH_MAX),
    // An integer, not a float: the area floor is derived from it by squaring,
    // so a stored 2.7 would be a floor nobody can reason about from the number
    // in the file. Rounded rather than refused, like every other value here.
    minTilePx: clampInt(record['minTilePx'], DEFAULT_PREFS.minTilePx, MIN_TILE_MIN, MIN_TILE_MAX),
    colourMode: isColourMode(record['colourMode']) ? record['colourMode'] : DEFAULT_PREFS.colourMode,
  };
}

/** ⚠️ AN ALLOWLIST, so `'age'` and every other unknown string become `'size'`. */
function isColourMode(value: unknown): value is NonNullable<Prefs['colourMode']> {
  return (
    typeof value === 'string' &&
    COLOUR_MODES.includes(value as NonNullable<Prefs['colourMode']>)
  );
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

