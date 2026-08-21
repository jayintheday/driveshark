/**
 * lib/risk.ts — what an item's NAME says about deleting it, and the one thing
 * this product is willing to say.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ ONE ANNOTATION SHIPS: `regenerates`. THE SPEC'S SECOND ONE DOES NOT,  │
 * │  AND THE REASON IS A MISSING DATA SOURCE RATHER THAN A MISSING SPRINT.    │
 * │                                                                          │
 * │  The design spec annotates a staged item either `regenerates` (amber) or  │
 * │  `not recoverable elsewhere` (rose). The second is a claim about the      │
 * │  WORLD — that no backup, no clone and no cloud copy of this file exists   │
 * │  anywhere — and DriveShark knows none of those things. It reads a         │
 * │  volume; it has never seen a Time Machine destination, an iCloud state or │
 * │  another disk. Printing it would be the app asserting something it did    │
 * │  not measure, on the one screen where being believed matters most, and    │
 * │  AGENTS.md names exactly that failure as the worst available here.        │
 * │                                                                          │
 * │  So the rose treatment stays reserved for the destructive button and for  │
 * │  refusals, and this module has one answer and a `null`. Recorded          │
 * │  divergence — `docs/briefs/treemap4-bin.md`, orchestrator ruling.         │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE RULE IS INJECTED, NOT IMPORTED, AND THIS FILE IS DELIBERATELY     │
 * │  DIFFERENT FROM ITS NEIGHBOURS IN `lib/`.                                 │
 * │                                                                          │
 * │  `lib/speech.ts` and `lib/collector-copy.ts` both import                  │
 * │  `@driveshark/engine` directly, and they are right to: a byte formatter   │
 * │  and a refusal sentence are RENDERINGS. This is a CLAIM about somebody's  │
 * │  disk — "deleting this is recoverable" — and the product's rule for a     │
 * │  claim is that it has exactly one source. The engine's `regenerates` IS   │
 * │  that source: the same table that decides a tile is a cache decides this, │
 * │  in one call (`layout/kind.ts`), so a colour and a safety claim cannot    │
 * │  disagree about what a cache is. Taking it through `deps` means the view  │
 * │  layer cannot quietly acquire a second opinion by importing a different   │
 * │  helper, and it means a test can hand the REAL rule in and pin the table  │
 * │  rather than pinning a copy of it.                                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND `.git` IS NOT A CACHE. It is the single most important row in that
 * table and the reason the table is one table: the obvious reading of "special
 * directories that classify their subtree" puts `.git` beside `Caches`, and the
 * confirm sheet would then tell somebody their repository will come back. It
 * classifies as `code`. `test/renderer-risk.test.ts` pins it with the engine's
 * own rule, so the day somebody moves that row the sheet's promise is what goes
 * red.
 *
 * Pure: no DOM, no store, no clock, nothing imported. The whole module is one
 * question asked of a name.
 */

/**
 * The annotations that can appear against a staged item.
 *
 * A union of one, and written as a union rather than a boolean on purpose: the
 * consumer switches on it, so the day a second annotation earns a data source
 * the compiler goes and finds every place that has to decide what it looks like.
 */
export type Risk = 'regenerates';

export interface RiskDeps {
  /**
   * `@driveshark/engine`'s `regenerates(name, isDir)`, wired in by main.
   *
   * The engine's own words: "Nothing goes in unless the thing that wrote it
   * will write it again."
   */
  readonly regenerates: (name: string, isDir: boolean) => boolean;
}

/**
 * What, if anything, to say about deleting this.
 *
 * `null` is the answer for almost everything, and it means "nothing is known
 * about this name", NOT "this is irreplaceable" — the absence of an annotation
 * is silence rather than a second claim. A caller must not invert it.
 *
 * ⚠️ THE NAME ONLY, NEVER THE PATH. The rule is a name-table lookup in the
 * engine and everything this module needs is the two fields a `CollectorItem`
 * already carries. A path would add nothing to the answer and would put a
 * location into a third module for no gain.
 */
export function riskFor(name: string, isDir: boolean, deps: RiskDeps): Risk | null {
  return deps.regenerates(name, isDir) ? 'regenerates' : null;
}
