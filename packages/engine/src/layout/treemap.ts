/**
 * layout/treemap.ts — tree to rectangles. The sunburst's replacement, and a
 * port of everything the sunburst got right.
 *
 * Squarified treemap (Bruls, Huizing and van Wijk, 2000): a row of siblings is
 * grown greedily while the worst aspect ratio in it IMPROVES, then laid along
 * the shorter edge of what is left. Every parent is laid out independently in
 * its own rectangle, so a re-root is a fresh layout of one subtree rather than
 * a transformation of the old one.
 *
 * ⚠️ CHILDREN ARE NEVER SORTED HERE. `docs/snapshot-format.md` freezes them
 * size-descending at write time, and that single guarantee is what makes the
 * fold a PREFIX scan: the first child below the floor proves every child after
 * it is too, so the descent stops there and never visits the tail. Sorting in
 * the reader would pay the cost on every re-root for a property the writer
 * already established once.
 *
 * ⚠️ THE FOLD IS ONE SUBTRACTION AND IT ABSORBS MORE THAN THE SMALL CHILDREN.
 * `parent.size - Σ(kept)` also carries whatever the children do not account for
 * — a denied subtree, a directory's own metadata, bytes lost to hardlink dedup.
 * Residuals land VISIBLY in a `'smaller'` tile rather than being silently
 * dropped, which is the honesty rule that produces `hidden space` at the volume
 * level, applied at every level. So the fold is emitted whenever the residual is
 * non-zero, even when nothing was folded and even when its rect has collapsed to
 * no area at all: conservation is a property of the layout, not a rendering
 * nicety, and a tile too small to point at is still bytes.
 *
 * ⚠️ THE MAP IS CALM BY FOUR RULES THAT ALL LEAVE THE ARITHMETIC ALONE, and
 * they are the only reason a real volume does not come out as confetti. The
 * read-through (`hoistChain`) skips a chain of one-child directories and lays
 * the first level that actually branches, spending no depth on the links. The
 * meaning floor (`meaningFloorFor`) folds a tile too small to carry its own
 * name, not merely too small to point at. The adaptive gate turns `maxDepth`
 * into a cap: a tile without room for `MIN_CHILD_SLOTS` meaningful children
 * draws none. And the SHORT-EDGE rule (`SLIVER_MIN_PX`) folds a tile the first
 * three let through because it was big enough by area and wrong by shape — a
 * 22 x 358 splinter clears an 8100 px² floor and cannot be read at any angle.
 * Every one of them changes WHICH tiles exist and none of them changes what a
 * level adds up to — the fold is the same single subtraction against the same
 * parent, carrying more.
 *
 * ⚠️ THE SHORT-EDGE RULE IS THE ONLY ONE THAT CANNOT DECIDE IN ADVANCE, and that
 * is why it is a LOOP rather than a floor. The other three are answered before
 * squarify runs; a tile's proportions do not exist until it has. So the level is
 * laid, measured, the offending PREFIX truncated, and the level laid again —
 * bounded by `SLIVER_MAX_PASSES`, though termination is structural because each
 * re-cut is strictly shorter. Truncating a prefix rather than dropping an
 * interior tile is what keeps every other property of this file intact: the
 * children stay a prefix of a size-descending range, so the fold is still a
 * single subtraction, `foldLargest*` is still EXACT rather than an estimate, and
 * the tail is still never read.
 *
 * ⚠️ AND IT GUARDS NODE TILES ONLY, WHICH IS A PRICE RATHER THAN AN OVERSIGHT.
 * A fold cannot be folded into anything, so the rule has nothing to do to one —
 * and the consequence is that the fold is the only tile on the map no floor and
 * no loop measures. It is where the thin tiles all are: 79.7 GB of the 200k mock
 * sits in folds too small to say anything, and a launch QA found 21.09 GB of a
 * real volume in five of them `[verified: launching 2026-08-17]`. Two fixes were
 * built and neither could ship; the argument, the measurements and the reason
 * the disclosure lives in the rail instead are with the fit loop in `descend`,
 * under "the fold that cannot say what it is". `engine-treemap.test.ts` counts
 * the cost across EVERY kind, which is the tripwire that was missing.
 *
 * ⚠️ A SUBTREE THAT IS NOT LAID OUT HAS NO CHILDREN AT ALL, WHICH IS NOT THE
 * SAME AS LOSING ITS BYTES. Five gates stop the descent — `maxDepth`, the
 * adaptive gate, an inner rect with no room left in it after padding and the
 * label header, the `MAX_CELLS` budget, and a fold that would have BEEN the
 * whole interior — and each emits NOTHING rather than a partial set.
 * ⚠️ THE SHORT-EDGE RULE IS NOT A SIXTH ONE AND MUST NOT BE ADDED TO THIS LIST.
 * A gate emits nothing; the short-edge rule re-cuts a prefix and emits the rest,
 * so the level it leaves behind still sums to its parent exactly. It can only
 * REACH a gate — a parent whose every child turned out to be a sliver arrives at
 * the fifth one with nothing kept, and closes as a leaf that says what it holds.
 * The invariant is therefore "every cell that has children in the layout is
 * exactly the sum of them", and the tests state it that way. A parent whose
 * children were never emitted still carries its own full size, so nothing is
 * lost; a parent whose children were HALF emitted would be a lie, and no path
 * here produces one. Each of those gates now leaves `closedCount` /
 * `closedLargestBytes` behind, so a tile that says nothing on the map can still
 * be described by the inspector rather than reading as empty.
 *
 * ⚠️ ONE TILE MAY HOLD 80% OF A VOLUME, AND THEN THE MAP IS THAT TILE. A design
 * review of the shipped build found the volume root drawing a single home-folder
 * rectangle over four fifths of the canvas with everything real inset inside it.
 * `EXPLODE_SHARE_PCT` answers it: at the LAYOUT ROOT only, a dominant directory
 * is not drawn at all and its children are promoted to depth 1 beside their
 * parent's siblings. It composes with the read-through rather than competing
 * with it — the two bands are disjoint, `[70, 90)` explodes and `[90, 100]`
 * hoists — and it is the one place in this file where a single rect holds the
 * children of TWO different source parents. Conservation is then stated per
 * SOURCE PARENT: one fold per parent whose tail it is, and the two folds plus
 * the two kept sets plus hidden space still add up to exactly the basis.
 */

import { nodeFlags, type NodeRecord, type SnapshotView } from '../snapshot/view.js';

/**
 * What a tile at this size can say about itself.
 *
 * ⚠️ FIVE REGIONS, NOT A LADDER, since the design-review pass. The old pair was
 * a single threshold in each axis and every mode was a strict superset of the
 * one below it; these are not. `'rot-name'` is for a tile too NARROW for a
 * horizontal name and tall enough to turn one on its side, so it sits beside
 * `'name'` rather than under it, and `'prefix-name-size'` needs a taller tile
 * than `'name-size'` only because it draws a third line. That is why
 * `headerHeight` stopped being a subtraction — see its comment.
 */
export type LabelMode = 'none' | 'rot-name' | 'name' | 'name-size' | 'prefix-name-size';

/** One drawable tile. Treat as immutable; layout hands back a frozen shape by convention, not by `Object.freeze`. */
export interface Cell {
  /**
   * The node this tile draws.
   *
   * ⚠️ For a `'smaller'` OR `'hidden'` tile this is the id of the node whose
   * TAIL it is, because both are synthetic and have no id of their own. That is
   * the tile's own parent in every case but one: under an explosion the root
   * cell holds two folds, and the first of them is the tail of the dominant
   * child rather than of the root — so it carries the DOMINANT CHILD's id, and
   * the two folds are distinguishable instead of colliding on one key.
   * `rect-transition.ts` keys cells `${kind}:${nodeId}`, so two folds under one
   * parent that agreed about this would silently pair as one.
   *
   * Check `kind` before treating this as "the thing under the cursor" — an
   * inspector that does not will describe the parent while the cursor is over
   * the fold.
   */
  readonly nodeId: number;
  /** Index into `cells` of the tile one level out, or `-1` for the root. */
  readonly parentCell: number;
  /** 0 is the root cell, which covers the whole viewport and is never painted. */
  readonly depth: number;
  /** CSS px in the viewport handed to `layoutTreemap`. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Allocated bytes this tile stands for. `bigint`, so conservation is exact and a negative residual is visible. */
  readonly size: bigint;
  /**
   * What this tile stands for.
   *
   * `'node'`     a real node in the tree.
   * `'smaller'`  the fold: children too small to point at, plus the parent's own
   *              unattributed residual. Renderer paints `--tm-smaller`.
   * `'hidden'`   hidden space: what the container says is used and the walk could
   *              not attribute, under a volume root. Renderer paints the hatch.
   */
  readonly kind: 'node' | 'smaller' | 'hidden';
  /** Children folded into this tile. Zero on a `'node'` tile, and zero on a `'smaller'` tile that is pure residual. */
  readonly foldedCount: number;
  /** Bytes folded into this tile. Equal to `size` on a `'smaller'` tile, `0n` on a `'node'` tile. */
  readonly foldedBytes: bigint;
  /**
   * Palette index `0..4`, or `-1` for the root cell and for most synthetic tiles.
   *
   * ⚠️ IT IS THE DEPTH-1 ANCESTOR UNDER THE **SCAN** ROOT, NOT UNDER THE LAYOUT
   * ROOT, so it does not change when you zoom. See `branchForRoot`.
   *
   * ⚠️ IT IS THE SOURCE ORDINAL, NOT THE LAYOUT INDEX. They are the same number
   * on every map that does not explode, because kept children are a prefix of
   * one range — and they diverge the moment two source parents' children share a
   * rect, which is exactly what an explosion does. Assigning by layout index
   * there would give the promoted children five different hues when they are all
   * one branch of the volume.
   *
   * ⚠️ AND TWO SYNTHETIC TILES CAN CARRY A HUE, BOTH FOR THE SAME REASON: THEY
   * HANG OFF THE UNPAINTED ROOT CELL, WHERE `-1` LEAVES THE RENDERER NOTHING TO
   * TINT INTO. `views/treemap.ts`'s `foldGround` takes a fold's hue from its
   * PARENT's already-computed fill and falls back to its own `branch` when the
   * parent is `cells[0]`, which is never painted.
   *  - an explosion's first fold is the dominant child's tail, and takes that
   *    child's ordinal;
   *  - the LAYOUT ROOT's own tail takes the root's inherited hue whenever it has
   *    one — see the `ownTailOrdinal` comment in `descend`, which is where the
   *    "whenever" is decided. At the SCAN root it has none and this stays `-1`,
   *    which is the case the flat `--tm-smaller` token was derived for.
   * The hatch keeps `-1` always: hidden space is nobody's branch at any root.
   */
  readonly branch: number;
  /**
   * The node whose children were laid inside this tile, when that is not the
   * tile's own node — the end of the dominant-child chain `hoistChain`
   * describes. `-1` when the tile's interior is its own children, which is the
   * common case, and always on a `'smaller'` or `'hidden'` tile.
   *
   * ⚠️ IT IS THE ONLY PLACE THE READ-THROUGH IS VISIBLE. Nothing else about the
   * cell records it: the tile is still the parent's, its size is still the
   * parent's whole size, and its children are one level down as always. An
   * inspector that wants to say "opened at `Application Support`" reads this;
   * one that does not can ignore it and stays correct.
   *
   * ⚠️ OPTIONAL ONLY FOR A SCOPE REASON, NOT A SEMANTIC ONE. `layoutTreemap`
   * always writes a number. `layout/provisional.ts` and
   * `engine-rect-hittest.test.ts` build `Cell` literals by hand and were outside
   * the pass that added this, so the field cannot yet be required without a
   * red typecheck in files that pass was not allowed to touch. Read it as
   * `cell.hoistedNodeId ?? -1`; absent and `-1` mean the same thing.
   */
  readonly hoistedNodeId?: number;
  /**
   * The dominant child this cell's interior was EXPLODED through — the end of
   * that child's own hoist chain, whose children were promoted into the root's
   * rect beside the root's other children. `-1` on every other cell, which is
   * all of them but `cells[0]`, and on every map whose first child holds less
   * than `EXPLODE_SHARE_PCT` of the basis.
   *
   * ⚠️ IT DOES NOT REPLACE `hoistedNodeId`, AND BOTH CAN BE SET. The hoist is
   * "this tile's interior is a descendant's children INSTEAD of its own"; the
   * explosion is "this tile's interior is a descendant's children AS WELL AS its
   * own". A root that hoists through a wrapper and then explodes through the
   * wrapper's dominant child records both, and they mean different things.
   *
   * ⚠️ IT IS THE ONLY PLACE THE EXPLOSION IS VISIBLE, exactly as `hoistedNodeId`
   * is for the read-through. Every cell is otherwise honest on its own terms: a
   * promoted tile is a real node at depth 1, its size is its own, and the folds
   * account for what is left. A caller that ignores this field stays correct.
   */
  readonly explodedNodeId?: number;
  /**
   * On a `'smaller'` tile: the largest single thing the fold swallowed, and its
   * node id. `-1` / `0n` when the fold is pure residual and named nothing.
   *
   * ⚠️ IT IS NOT `effective.children[kept]`, AND THE DIFFERENCE IS 37x ON A REAL
   * VOLUME. The fold carries the children below the floor AND every sibling the
   * read-through stepped past, and on the measured startup volume the largest
   * thing in it was a skipped sibling of a chain link — 28.7 GB, against 0.78 GB
   * for the largest child of the chain END `[verified: run 2026-08-17 —
   * Phase-0 spike]`. A mark that named the second would be wrong by a factor no
   * reader could detect.
   *
   * Costs at most `HOIST_MAX_LINKS` extra single-record reads per fold, all of
   * them off the hover path, and it is EXACT rather than an estimate.
   */
  readonly foldLargestNodeId?: number;
  readonly foldLargestBytes?: bigint;
  /**
   * On a `'node'` tile that emitted no children at all: how many it has that the
   * map did not draw, and the largest one's bytes.
   *
   * ⚠️ THE OTHER HALF OF "A GATE EMITS NOTHING". Five gates stop a descent, and
   * until these fields existed the result was indistinguishable from a leaf: a
   * folder with two hundred files in it drew as a flat rectangle and the
   * inspector had nothing to say about why. The bytes were never lost — the tile
   * carries its own whole size — but the FACT that something was closed was.
   *
   * Absent on a tile that drew its children, and absent on a real leaf. `0` is
   * never written: nothing closed is nothing to say.
   */
  readonly closedCount?: number;
  readonly closedLargestBytes?: bigint;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export interface TreemapLayout {
  /** Depth-major, and the children of one parent are contiguous inside a depth's slice. Both are what `rect-hittest.ts` relies on. */
  readonly cells: readonly Cell[];
  /**
   * `depthOffsets[d] .. depthOffsets[d + 1]` is depth `d`'s slice of `cells`.
   *
   * Length is always `maxDepth + 2`, whatever the data contains, so a depth that
   * came out empty is an empty slice rather than a missing index.
   */
  readonly depthOffsets: Uint32Array;
}

export interface TreemapOptions {
  /** The viewport, in CSS px. The root cell covers exactly this. */
  readonly width: number;
  readonly height: number;
  /**
   * The most levels drawn BELOW the root cell. `maxDepth: 3` allows three levels
   * of tiles.
   *
   * ⚠️ A CAP, NOT A TARGET, since the adaptive gate. A tile stops having
   * children when it runs out of room for meaningful ones, so most of the map
   * ends shallower than this and raising it does not thicken what is already
   * drawn — it only lets the few large tiles go deeper.
   */
  readonly maxDepth: number;
  /**
   * The one honesty floor: the short edge, in CSS px, a kept tile is guaranteed.
   *
   * ⚠️ ABSOLUTE, NOT A FRACTION OF THE PARENT — the same choice the sunburst made
   * with `minSweepRadians`, and for the same reason. A threshold relative to the
   * parent lets a deeply nested level fill with slivers; an absolute one gives
   * every level a ceiling of `area / floor` tiles.
   */
  readonly minTilePx: number;
  /**
   * Lay every child out, however small, so no child is folded away.
   *
   * ⚠️ IT DOES NOT MEAN "NO `'smaller'` TILE EVER". No CHILD is folded, but a
   * fold still appears wherever the children genuinely do not account for the
   * parent — a denied subtree, bytes lost to hardlink dedup. Those bytes are real
   * and unattributed, and dropping their tile because a flag was set would lose
   * them silently, which is the one thing the fold exists to prevent.
   *
   * ⚠️ IT DROPS THE THRESHOLD, and that is the only coherent meaning the name can
   * have — `layout/sunburst.ts` carries the proof that expanding a fold IN PLACE
   * is a no-op, and it transfers unchanged: a folded child's share of the fold's
   * own rect is exactly the share of the parent's rect it already failed at.
   *
   * ⚠️ IT TURNS OFF EVERY LEGIBILITY RULE, not just the fold's threshold. The
   * meaning floor, the adaptive gate, the read-through, the SHORT-EDGE rule and
   * the EXPLOSION all go with it, so an expanded layout is a plain squarified
   * treemap of the tree as it stands. That is what the CLI's dump and the fold's
   * expand-in-place gesture both need: every child of every node, including the
   * chain links a calm layout reads straight through and the dominant child an
   * exploded map does not draw. The geometry table is NOT one of them — gaps and
   * paddings are the design's, and they apply to every layout this file
   * produces.
   *
   * ⚠️ THE SHORT-EDGE RULE GOING WITH IT IS THE LOAD-BEARING HALF OF THAT LIST,
   * because it is the one rule that folds a child AFTER deciding to keep it. A
   * sliver is unreadable, not unreal, and "lay every child out" has to include
   * the ones that come out 22 px wide — a dump that silently re-cut its own
   * level would be answering a different question from the one it was asked.
   *
   * ⚠️ THE CELL CEILING DOES NOT HOLD UNDER IT, so it is never the hover path.
   * It exists for the CLI's dump and for tests that need every node visible. The
   * `MAX_CELLS` budget still bounds it, so a 200,000-node snapshot laid out this
   * way is truncated rather than fatal.
   */
  readonly expandSmaller?: boolean;
}

// --- The geometry table, from docs/briefs/treemap-context.md -----------------
//
// Exported because the renderer, the tests and this file must all agree on
// them, and a second spelling of "4px between siblings" is a second place for
// the design to drift.

/**
 * Gap between siblings, depths 1 to 3.
 *
 * ⚠️ 2 RATHER THAN THE SPEC'S 4, BY THE DESIGN-REVIEW PASS, and it has one
 * consequence worth reading twice. `areaFloorFor` takes the gap into its slot
 * edge, so `max(2 * minTilePx, minTilePx + gap)` at `minTilePx: 3` is now
 * `max(6, 5) = 6` at EVERY depth — a floor of `4 * 6^2 = 144 px^2` where it used
 * to be 196 at depths 1-3 and 144 below. Lower, therefore weaker, therefore
 * still dominated by the 2816 px^2 meaning floor at every value of `minTilePx`
 * the app's 2..8 clamp can produce: `minTilePx` stays inert in-app and ruling 7
 * is unaffected. The ipc-contract test that pins that inertness quotes the old
 * arithmetic and needs re-deriving, which is the wire's file and not this one.
 */
export const TILE_GAP = 2;
/**
 * Gap between siblings below depth 3.
 *
 * Equal to `TILE_GAP` since the design-review pass — at 2 px there is nothing
 * left to taper. Both names survive, and so does `gapForDepth`: the depth
 * distinction is the design's, the equality is this tuning's, and collapsing the
 * three into one constant would delete the seam the next tuning needs.
 */
export const TILE_GAP_DEEP = 2;
/** The depth at which `TILE_GAP_DEEP` takes over: "below depth 3". */
export const GAP_DEEP_FROM_DEPTH = 4;
/** Padding inside a depth-1 tile before its children. */
export const TILE_PAD_D1 = 12;
/** Padding inside a depth-2 tile. */
export const TILE_PAD_D2 = 10;
/** Padding inside a tile at depth 3 or deeper. */
export const TILE_PAD_DEEP = 8;
/** A tile narrower than this cannot carry a name AND a size line. */
export const LABEL_MIN_WIDTH = 88;
/**
 * A tile narrower than this cannot carry a horizontal name at all.
 *
 * ⚠️ 88, NOT 40, AND THE 40 WAS A THEOREM BOUGHT WITH GARBAGE. It was picked to
 * make the "nothing drawn at 40px is silent" gate hold unconditionally — at 40 a
 * tile with a 40px short edge always cleared both name thresholds — and what it
 * actually bought was a row of unreadable middle-elided stubs on every tile
 * between 40 and 87px wide: `Gro...ers`, `q...v`, `2...s`, `D...r`
 * `[verified: launching 2026-08-17]`. That is the exact failure the review's
 * finding 6 exists to kill, "large enough to demand attention and give none".
 *
 * So `'name'` is the SHORT-tile mode, not the NARROW-tile mode: 88 wide is the
 * review's own number, a tile between 40 and 87 wide FOLDS rather than being
 * given a stub, and the gate is kept by raising `MEANING_FLOOR` instead — see
 * the derivation there, which is where the burden belongs.
 *
 * Equal to `LABEL_MIN_WIDTH` today. Both names survive for the reason
 * `TILE_GAP_DEEP` does: the distinction is real (one is "can it hold a name",
 * the other "a name AND a size line"), and collapsing them would delete the seam
 * the next tuning needs.
 */
export const LABEL_MIN_WIDTH_NAME = 88;
/**
 * A tile narrower than this cannot carry a name in any orientation.
 *
 * ⚠️ 40, NOT 16, AND IT IS `SLIVER_MIN_PX` — the same number, deliberately, and
 * the equality is asserted by `engine-treemap.test.ts` rather than written as a
 * reference because the reference would be a temporal-dead-zone crash: this
 * block is the design's geometry and `SLIVER_MIN_PX` is calm tuning, two
 * hundred lines below. `MEANING_FLOOR` is spelled as a bare 8100 for the same
 * kind of reason, and states its own inequality in a test the same way.
 *
 * At 16 an 11 px glyph run drew into 10 px of usable width and clipped. The
 * worse half was that `labelMode` is asked about EVERY cell regardless of kind,
 * so a 22 px fold sliver answered `'rot-name'` and drew a rotated
 * `12 smaller items` — which the short-edge rule alone cannot stop, because the
 * rule guards node tiles and a fold is not one.
 *
 * Setting the two equal is what makes the rule statable in one sentence: ANY
 * TILE NARROW ENOUGH TO BE SILENT IS NARROW ENOUGH THAT ONLY A SYNTHETIC CAN BE
 * THERE. Below 40 px of width there are no node tiles left to label, so the mode
 * a narrow tile resolves to is a question only the folds and the hatch can ask.
 */
export const LABEL_MIN_WIDTH_ROT = 40;
/** A tile at least this tall (and at least `LABEL_MIN_WIDTH_NAME` wide) carries its name. */
export const LABEL_MIN_HEIGHT_NAME = 20;
/** A tile at least this tall (and at least `LABEL_MIN_WIDTH` wide) carries its name and its size. */
export const LABEL_MIN_HEIGHT_NAME_SIZE = 48;
/** A tile at least this tall (and at least `LABEL_MIN_WIDTH` wide) can afford a third line for a hoist prefix. */
export const LABEL_MIN_HEIGHT_PREFIX = 64;
/** A tile at least this tall (and at least `LABEL_MIN_WIDTH_ROT` wide) can turn its name on its side. */
export const LABEL_MIN_HEIGHT_ROT = 88;
/** Palette hues, round-robin over the SCAN root's children — see `branchForRoot`. */
export const BRANCH_COUNT = 5;

/**
 * The label header a parent reserves before laying its children.
 *
 * ⚠️ AN EXPLICIT TABLE SINCE THE DESIGN-REVIEW PASS, AND THE DERIVATION IS GONE
 * ON PURPOSE. It used to be `LABEL_MIN_HEIGHT_* - MIN_INNER_PX`, which was
 * honest while every mode was one horizontal band whose height was its own
 * threshold. It is not any more: `'rot-name'` draws DOWN the side of the tile
 * and reserves no top strip at all, and `'prefix-name-size'` draws three lines
 * inside a threshold set by the third of them. A subtraction cannot express
 * either, and — the trap that made this the most important edit of the pass —
 * leaving the subtraction in place while dropping `LABEL_MIN_HEIGHT_NAME` from
 * 32 to 20 would have silently taken every named parent's reserved strip from
 * 24 px to 12 px and RELAID THE WHOLE MAP as a side effect of a label threshold.
 *
 * ⚠️ `'name'` RESERVES EXACTLY ITS OWN THRESHOLD, which is deliberate and is the
 * review's "closed leaf" arriving through a gate that already exists. A tile 20
 * px tall earns a name, reserves all 20 px for it, and is left with `ih <= 0` —
 * so the existing inner-rect gate emits nothing, the tile draws as a labelled
 * leaf, and `closedCount` records what is inside it.
 */
export const HEADER_HEIGHT_NAME = 20;
/** Header strip under a `'name-size'` label. Unchanged in value; no longer derived. */
export const HEADER_HEIGHT_NAME_SIZE = 40;
/** Header strip under a `'prefix-name-size'` label: one more line than `'name-size'`. */
export const HEADER_HEIGHT_PREFIX = 56;

/**
 * The name line's type size in `'name'` mode, in CSS px, where the shipped 15 px
 * does not fit.
 *
 * ⚠️ A 20 px STRIP CANNOT CARRY THE 15 px LINE WITH ITS PAD. The renderer sets a
 * label 6 px below the top of the strip, so a 15 px line needs 21 px and
 * `HEADER_HEIGHT_NAME` is 20 — one pixel short, on every named tile in the map.
 * 13 leaves 6 + 13 = 19 with a pixel to spare, and the renderer centres the line
 * vertically in what is left.
 *
 * ⚠️ IT LIVES HERE BECAUSE THE CONSTRAINT DOES. The number is a consequence of
 * `HEADER_HEIGHT_NAME`, which this file owns, so a future re-tune of the strip
 * has exactly one place to look. The renderer takes it from the engine rather
 * than spelling a second 13 beside its own `LABEL_NAME_PX` — two numbers that
 * have to agree and are written down twice are two numbers that will not.
 *
 * ⚠️ `'name-size'` AND `'prefix-name-size'` ARE UNAFFECTED. Their strips are 40
 * and 56 px, which hold the full-size line comfortably; this is the compact mode
 * and only the compact mode. (Orchestrator design ruling, design-review pass.)
 */
export const LABEL_NAME_PX_COMPACT = 13;

/**
 * The hard cell budget.
 *
 * ⚠️ A GUARD, NOT A CEILING THE FLOOR ALREADY GIVES YOU, and the difference
 * matters. The area floor bounds ONE level at `innerArea / floor` tiles, so six
 * levels of a big viewport have a theoretical bound far above this number.
 * Real trees are heavy-tailed and land two orders of magnitude below it — but
 * "real trees do not do that" is not a bound, and a synthetic tree of a million
 * equal-sized files would emit until the renderer died. So the budget is
 * checked before a parent lays anything, and a parent that cannot afford its
 * children folds them instead: the bytes stay, the tiles do not.
 */
export const MAX_CELLS = 20_000;

/**
 * The aspect ratio the area floor is stated against. See `areaFloorFor`.
 *
 * ⚠️ THE DERIVATION, because a bare constant here would be unfalsifiable. The
 * cut has to be on AREA — squarify decides a tile's proportions and the fold
 * decision is made before it runs, so there is no width to threshold — while the
 * design's promise is about the SHORT EDGE: `minTilePx` = 3 px, below which a
 * tile is not a thing a person can point at. For a tile of area `A` at aspect
 * ratio `p` (long over short), the short edge is `sqrt(A / p)`, so
 *
 *     shortEdge >= E   <=>   A >= p * E^2
 *
 * `E` is the SLOT edge, not the drawn one, because `pushDeflated` takes the gap
 * out of the tile rather than out of the space between tiles. It shrinks a slot
 * by `gap / 2` a side but never by more than a quarter of the slot, so at least
 * half of every slot edge survives, and the drawn edge clears `minTilePx` when
 *
 *     E = max(2 * minTilePx, minTilePx + gap)
 *
 * — the first term covering slots narrow enough that the quarter-clamp binds,
 * the second covering the rest. At the shipped settings that is 6 px of slot at
 * every depth, since the design-review pass took both gaps to 2 and the first
 * term now binds everywhere; it was 7 px at depths 1 to 3 (gap 4) and 6 px below
 * (gap 3) before it.
 *
 * ⚠️ `p` IS THE ONE MEASURED NUMBER, AND IT IS NOT A GUARANTEE. Squarify's whole
 * purpose is to hold the aspect ratio near square, and for the bulk of tiles it
 * does; the tail does not, because the item that closes a row takes whatever the
 * row has left and the fold arrives last carrying a large area. `p = 4` is what
 * the 200k mock produces: at 1600x1000 and depth 3 it leaves 4 kept tiles of 569
 * (0.7%) under a 3 px short edge, none of them at zero area, against 12 of 767
 * (1.6%) at `p = 2` and 1 of 400 at `p = 8` — where a fifth of the map's tiles
 * have been folded away to buy it. `[verified: run 2026-08-16 — sweep over the
 * default 200k mock at 1600x1000 and 3840x2160, depths 3 and 6]`
 *
 * So: the floor GUARANTEES the short edge for any tile squarify lays at aspect 4
 * or better, and leaves a measured sub-percent tail that is thinner. It is a
 * bound on how many slivers the map can contain, not a promise that it has none
 * — `engine-treemap.test.ts` asserts the measured fraction so that a change
 * which makes the tail worse fails rather than passes quietly.
 */
export const AREA_FLOOR_ASPECT = 4;

// --- calm tuning -------------------------------------------------------------
//
// The five numbers that decide how much the map says at once, gathered in one
// block because they are the ones a QA pass turns. Everything above this line is
// the design's geometry, settled in a spec; everything here is a judgement about
// legibility, measured against the 200k mock rather than picked.
//
// ⚠️ NONE OF THEM CAN LOSE A BYTE, and that is the property to check first when
// changing one. The read-through changes WHICH children are laid and the floors
// change which are folded; the fold is still one subtraction against the
// ORIGINAL parent, so every byte a level does not draw is drawn at that level,
// in the fold, whatever these are set to.

/**
 * The share of the basis a single child must hold before the layout reads
 * THROUGH its parent and lays that child's children instead.
 *
 * ⚠️ A CHAIN OF ONE-CHILD DIRECTORIES IS A CHAIN OF IDENTICAL RECTANGLES. Each
 * link costs a level of the depth budget and a ring of padding, and says
 * nothing the link above it did not: four levels of
 * `Library/Application Support/Vendor/Data` is one piece of information drawn
 * four times, and it is the shape real volumes are full of. Reading through the
 * chain spends those levels on the first place the tree actually branches.
 *
 * 90 rather than 100 because a wrapper is rarely EXACTLY alone — a stray
 * `.DS_Store` beside a 40 GB folder should not stop the read-through. The
 * longest chain 90 admits on the 200k mock is 4 links, 5 at 85
 * `[verified: run 2026-08-17 — Phase-0 spike]`. Raise it towards 100 for "only
 * true only-children", lower it to read through harder.
 */
export const HOIST_SHARE_PCT = 90;

/**
 * How many links of one chain the read-through will follow.
 *
 * A bound, not a budget: the rule terminates on its own at the first branch, and
 * this only decides what happens to a pathological tree — a hundred-deep chain
 * of single directories, which a badly packed archive really does produce.
 *
 * 3 covers every chain anyone has measured. The longest chain `HOIST_SHARE_PCT`
 * admits on the 200k mock is 4 links, 5 at 85 `[verified: run 2026-08-17 —
 * Phase-0 spike]`, and the real startup volume's is `Users -> <user>`, which is
 * 2. 8 was picked as "ample" against those same measurements and is a number
 * nothing supports; 3 covers the measured real chains and keeps the exploded
 * root's total reach at `2 * 3 + 1 = 7` links — see
 * `EXPLODED_CHAIN_MAX_STEPS` in the scan service, which derives from this and
 * adapts by construction.
 *
 * ⚠️ THIS IS A BOUND ON TRAVERSAL AND THE COMPLAINT IT LOOKS LIKE IT ANSWERS IS
 * ABOUT SOMETHING ELSE. A user reporting `Containers › co…ta › vms › 0 ›` is
 * describing the drawn PREFIX LINE, not the depth of the read-through — the
 * targeted fix is a cap in the renderer's `labelPrefix`, taken separately.
 * Capping traversal to shorten a label would be treating a symptom in the wrong
 * layer, and would quietly change WHICH tiles the map draws to make a string
 * shorter. 3 is justified on its own measurements and on nothing else.
 */
export const HOIST_MAX_LINKS = 3;

/**
 * The share of the basis a single child must hold before the layout stops
 * DRAWING it and promotes its children in its place.
 *
 * ⚠️ ONE TILE OVER FOUR FIFTHS OF THE CANVAS IS NOT A MAP OF ANYTHING. Measured
 * on eighteen cached snapshots of one real startup volume, the home folder's
 * branch holds 80.75-80.90% of the root basis — a single rectangle across 80.3%
 * of the canvas, with everything a reader came to look at inset inside it and
 * every genuine sibling squeezed into the remaining fifth
 * `[verified: run 2026-08-17 — Phase-0 spike]`. The read-through cannot answer
 * it: at 80.9% the chain is EMPTY, because 80.9 is under `HOIST_SHARE_PCT`.
 *
 * ⚠️ 70 GIVES THE TWO RULES A CLEAN, NON-OVERLAPPING BAND: `[70, 90)` explodes,
 * `[90, 100]` reads through. "Dominant enough to squeeze its siblings out of the
 * canvas, not so dominant that reading through it is honest." Lower values fire
 * on shapes the review's complaint does not describe — 40, 50 and 60 all catch
 * ordinary folders at half the basis on the measured volume, and because the
 * rule re-fires at EVERY zoom root a value that is wrong is wrong on every
 * screen, not once. 70 leaves about eleven points of headroom on the measured
 * root, which is the margin a drifting volume is allowed before the map changes
 * shape under a reader who did nothing.
 */
export const EXPLODE_SHARE_PCT = 70;

/**
 * The area, in px^2, below which a tile is not worth drawing.
 *
 * ⚠️ IT CARRIES THE ≥40px GATE NOW, AND THAT IS A DERIVATION AGAIN — a different
 * one from the `LABEL_MIN_WIDTH * LABEL_MIN_HEIGHT_NAME` this used to be, which
 * was retired at the design-review pass because labelability had become a union
 * of regions that no single area expressed. The gate is the claim
 *
 *     every drawn node tile with `min(w, h) >= 40` can say something
 *
 * and with `LABEL_MIN_WIDTH_NAME` at 88 that claim no longer holds for free, so
 * the floor has to hold it. Reducing the claim: `min(w, h) >= 40` already gives
 * `h >= 20` and `w >= 40`, so `labelMode` is non-silent exactly when
 * `max(w, h) >= 88` — `'name'` fires on the wide side, `'rot-name'` on the tall
 * side. (Both of those are thresholds the ≥40px hypothesis clears exactly:
 * `LABEL_MIN_HEIGHT_NAME` is 20 and `LABEL_MIN_WIDTH_ROT` is now 40 rather than
 * 16, which tightens the second to an equality and leaves the conclusion
 * untouched.) The gate is therefore precisely
 *
 *     NO DRAWN TILE LIES IN THE BOX [40, 88) x [40, 88)
 *
 * ⚠️ AND THE FLOOR IS TESTED ON THE SLOT, NOT ON THE DRAWN TILE, WHICH IS WHERE
 * 88^2 LEAKS. `pushDeflated` takes `gap / 2` off each side, and for any tile in
 * that box the quarter-clamp cannot bind (a drawn edge of 40 needs a slot of
 * 42), so a slot deflates to exactly `sw - TILE_GAP` by `sh - TILE_GAP`. A tile
 * in the box therefore came from a slot inside `[42, 90) x [42, 90)`, whose area
 * is under `(LABEL_MIN_WIDTH + TILE_GAP)^2 = 8100`. A floor of 88^2 = 7744 would
 * admit an 88 x 88 slot, which draws as 86 x 86 — inside the box, silent, and
 * with a 86px short edge that the gate says must speak. 8100 is the smallest
 * value that closes it.
 *
 * ⚠️ IT IS A THEOREM ABOUT SLOTS AND A MEASUREMENT ABOUT TILES. Squarify's
 * realised slot can differ from the ideal area this floor was tested against, by
 * a row's closing remainder and by float; that residue is small and bounded by
 * nothing this file can prove, so `engine-treemap.test.ts` COUNTS the offenders
 * over every viewport and depth the product reaches and asserts zero, rather
 * than claiming an airtight proof it does not have. The margin is measured
 * beside it.
 *
 * Written as a number rather than as `(LABEL_MIN_WIDTH + TILE_GAP) ** 2` on
 * purpose — a floor that moved silently when somebody re-tuned the gap is how
 * the whole map gets relaid as a side effect. The test asserts the inequality
 * instead, so a gap change fails loudly and a human picks the new floor.
 */
export const MEANING_FLOOR = 8100;

/**
 * The floor for the first level below the layout root. Equal to `MEANING_FLOOR`.
 *
 * ⚠️ THE HALVING IS RETIRED, AND IT IS THE GATE THAT RETIRED IT. The relaxation
 * existed because the first level is read as a SET — the map's opening sentence
 * about the volume, which a top-level folder dropped for holding under a tenth
 * of the disk would make wrong. That was a defensible judgement while the floor
 * was itself a judgement. It is not survivable now that the floor CARRIES the
 * ≥40px gate: at half of 8100 a depth-1 slot of 64 x 64 clears the floor and
 * draws at 62 x 62 — a 62px short edge, inside the silent box, at exactly the
 * level a reader looks at first. A gate that fails worst where the map is read
 * first is not a gate.
 *
 * ⚠️ THE CONSTANT SURVIVES ITS VALUE, deliberately, and `meaningFloorFor` still
 * consults it. It is the seam a future depth-1 relaxation needs, and the rule
 * that relaxation has to obey is written down here: any value below 8100 must
 * come with a `labelMode` that stays non-silent inside `[40, sqrt(F)) x [40,
 * sqrt(F))`, or the gate test fails — which is the point of the gate test.
 */
export const MEANING_FLOOR_D1 = MEANING_FLOOR;

/**
 * The short edge, in DRAWN CSS px, guaranteed to every kept `'node'` tile.
 *
 * ⚠️ AN EDGE, NOT AN AREA, AND THAT IS THE WHOLE POINT. `MEANING_FLOOR` is an
 * area, so squarify can satisfy it with a 22 x 358 splinter — 7,876 px² clears
 * 8100 at a hair under, and 22 x 368 clears it outright — and `labelMode` then
 * answers `'rot-name'` and puts an 11 px glyph run down a 22 px strip. Seven of
 * those were on screen in the shipped build against zero in the mock
 * `[verified: launching 2026-08-17 — design review round 1]`. No area floor can
 * forbid them, because area does not know the proportions.
 *
 * ⚠️ THE INEQUALITY THAT MAKES AN AREA FLOOR *SOUND* IS THE ONE THAT MAKES IT
 * USELESS. A tile's two edges satisfy `short * long = area`, and every slot lies
 * inside the inner rect so `long <= L = max(iw, ih)`. Therefore
 *
 *     area >= E * L   =>   short >= E          (sufficient, and exact)
 *     short < E       =>   area < E * L        (its contrapositive)
 *
 * The first is what `AREA_FLOOR_ASPECT` could only ASSUME: it states the same
 * guarantee against a MEASURED aspect ratio `p` instead of against `L`, and the
 * tail falsifies `p` because the item that closes a row takes whatever the row
 * has left. The honest version of the same floor at `E = 40`, `L = 1600` demands
 * 67,200 px² — under which a square 200 x 200 tile folds. So the floor is not
 * where this rule can live, and every tightening of it is another `p`, i.e. a
 * guess the tail falsifies. The rule is enforced by MEASURING the laid tile
 * instead, and re-cutting: see the fit loop in `descend`.
 *
 * ⚠️ THE SAFETY THEOREM, AND IT IS WHY A PREFIX TRUNCATION IS SAFE RATHER THAN
 * BRUTAL. Read the contrapositive again with the gap put back — an offender's
 * drawn short edge is under `E`, so its SLOT short edge is under
 * `slotEdgeForDrawn(E, gap)` = 42 px, so its realised slot area is strictly
 * under `42 * L`. At the shipped 1600 x 1000 root that is 67,200 px², **4.2% of
 * the canvas**, and the map is size-descending — so an offender is always deep
 * in the tail and truncating the prefix at it can never discard a tile a reader
 * came to see. The rule cannot decapitate a map; the arithmetic forbids it.
 *
 * ⚠️ 40 EXACTLY, TO MAKE THE ≥40px GATE UNCONDITIONAL. The gate — "every drawn
 * node tile with `min(w, h) >= 40` can say something" — was a claim
 * `MEANING_FLOOR` had to carry alone, and carried only for the tiles whose
 * proportions it happened to guess right. At 40 the gate stops being a claim
 * about a floor and becomes a claim about a MEASUREMENT: no kept node tile is
 * under 40 px on its short edge, because one that came out that way was folded
 * and the level re-laid. `LABEL_MIN_WIDTH_ROT` is pinned to the same number for
 * the other half of it — see there.
 */
export const SLIVER_MIN_PX = 40;

/**
 * How many times the fit loop may re-cut one parent's level before it stops
 * asking politely.
 *
 * ⚠️ A BOUND ON WORK, NOT A CORRECTNESS DEVICE, and reading it as the second
 * would be reading it exactly backwards. Termination is STRUCTURAL: every pass
 * that finds an offender truncates to a strictly shorter prefix, `kept` is a
 * non-negative integer, so the loop ends whatever this is set to. What the bound
 * buys is the pathological parent — roughly 1,024 kept items at 3840 x 2160,
 * where one-offender-at-a-time would be a thousand squarify calls. On the last
 * pass the cut switches from "drop the offender" to the exact area bound above,
 * which lands the whole prefix in one step.
 *
 * 3 because two ordinary re-cuts settle every tree measured, and the third is
 * the terminating one.
 */
export const SLIVER_MAX_PASSES = 3;

/**
 * How many meaningful children a parent must have room for before it draws any.
 *
 * ⚠️ ONE CHILD INSIDE A PARENT IS THE PARENT AGAIN, an inset smaller, and it
 * costs a whole level of the depth budget to say so. Below two slots the descent
 * stops: `maxDepth` becomes a CAP on how deep the map may go rather than a
 * target it drives towards, and the level a tile stops at is decided by the
 * tile's own size instead of by a global control. The parent keeps its own full
 * size — this is the "a gate emits NOTHING" rule the file header states, which
 * is why conservation does not notice it.
 */
export const MIN_CHILD_SLOTS = 2;

/** `HOIST_SHARE_PCT` as the bigint the cross-multiplication needs, built once. */
const HOIST_SHARE = BigInt(HOIST_SHARE_PCT);
/** `EXPLODE_SHARE_PCT` as the bigint the cross-multiplication needs, built once. */
const EXPLODE_SHARE = BigInt(EXPLODE_SHARE_PCT);

/** Gap between siblings AT this depth. */
export function gapForDepth(depth: number): number {
  return depth >= GAP_DEEP_FROM_DEPTH ? TILE_GAP_DEEP : TILE_GAP;
}

/** Padding inside a tile at this depth, before its children. The root cell (depth 0) has none — the canvas is the map. */
export function padForDepth(depth: number): number {
  if (depth <= 0) return 0;
  if (depth === 1) return TILE_PAD_D1;
  if (depth === 2) return TILE_PAD_D2;
  return TILE_PAD_DEEP;
}

/**
 * The header strip a parent in this label mode reserves before laying children.
 *
 * A TABLE, not a subtraction — see `HEADER_HEIGHT_NAME` for why the derivation
 * was retired. `'rot-name'` reserves nothing because it draws down the side
 * rather than across the top, and a tile that narrow has no interior to protect.
 */
export function headerHeight(mode: LabelMode): number {
  if (mode === 'prefix-name-size') return HEADER_HEIGHT_PREFIX;
  if (mode === 'name-size') return HEADER_HEIGHT_NAME_SIZE;
  if (mode === 'name') return HEADER_HEIGHT_NAME;
  return 0;
}

/**
 * What a tile this size can say.
 *
 * ⚠️ THE ORDER IS THE SPECIFICATION, because the regions are not nested. Each
 * test is tried in turn and the first that fits wins:
 *
 *   `'prefix-name-size'`  a hoist prefix, a name and a size:  88 x 64
 *   `'name-size'`         a name and a size:                  88 x 48
 *   `'name'`              a name:                             40 x 20
 *   `'rot-name'`          a name turned on its side:          40 x 88
 *   `'none'`              silent
 *
 * A tall narrow tile fails the first three on width and lands on `'rot-name'`; a
 * short wide one fails `'rot-name'` on height and lands on `'name'`. Neither is
 * reachable by loosening a single threshold, which is why the five thresholds
 * are five constants and not two.
 *
 * ⚠️ THE THRESHOLDS DECIDE HALF OF THE ≥40px GATE, AND `MEANING_FLOOR` DECIDES
 * THE OTHER HALF. The design review's process note — "nothing drawn at 40px is
 * silent" — used to be a theorem about this function alone, because
 * `LABEL_MIN_WIDTH_NAME` was 40 and a tile with a 40px short edge cleared every
 * threshold it had. That proof died with the 40 -> 88 move, and it died on
 * purpose: what it was really buying was a row of unreadable stubs.
 *
 * What this function still contributes is exact. `min(w, h) >= 40` gives
 * `h >= LABEL_MIN_HEIGHT_NAME` and `w >= LABEL_MIN_WIDTH_ROT` for free, so of
 * the five tests only the two WIDTH ones can fail — and the mode is `'none'`
 * exactly when `max(w, h) < LABEL_MIN_WIDTH`. The gate is therefore precisely
 * "no drawn tile lies in the box [40, 88) x [40, 88)", and keeping that box
 * empty is `MEANING_FLOOR`'s job. See its derivation, and the note there about
 * which step is proved and which is measured.
 *
 * @param hasPrefix whether this tile has a read-through prefix to draw
 *   (`cell.hoistedNodeId >= 0`). A tile without one must never be asked to pay
 *   `HEADER_HEIGHT_PREFIX` of its interior for a line it will not draw.
 */
export function labelMode(w: number, h: number, hasPrefix?: boolean): LabelMode {
  if (hasPrefix === true && w >= LABEL_MIN_WIDTH && h >= LABEL_MIN_HEIGHT_PREFIX) return 'prefix-name-size';
  if (w >= LABEL_MIN_WIDTH && h >= LABEL_MIN_HEIGHT_NAME_SIZE) return 'name-size';
  if (w >= LABEL_MIN_WIDTH_NAME && h >= LABEL_MIN_HEIGHT_NAME) return 'name';
  if (w >= LABEL_MIN_WIDTH_ROT && h >= LABEL_MIN_HEIGHT_ROT) return 'rot-name';
  return 'none';
}

/**
 * The area a tile at this depth must clear to be kept.
 *
 * `AREA_FLOOR_ASPECT * max(2 * minTilePx, minTilePx + gap)^2` — the derivation
 * is on `AREA_FLOOR_ASPECT`. At the shipped `minTilePx` of 3 that is 144 px^2 at
 * EVERY depth since the gaps went to 2 (it was 196 at depths 1 to 3 and 144
 * below). Lower, and therefore still far under the meaning floor for every
 * `minTilePx` the app's 2..8 clamp admits.
 */
export function areaFloorFor(depth: number, minTilePx: number): number {
  const min = Number.isFinite(minTilePx) && minTilePx > 0 ? minTilePx : 0;
  const gap = gapForDepth(depth);
  const edge = Math.max(min * 2, min + gap);
  return AREA_FLOOR_ASPECT * edge * edge;
}

/**
 * The area a tile at this depth must clear to be DRAWN, rather than merely to be
 * pointable at: the higher of the honesty floor and the meaning floor.
 *
 * Two floors answering two different questions, and the stricter one wins.
 * `areaFloorFor` is the short-edge promise and scales with `minTilePx`, so a
 * caller that asks for a 24 px floor still gets exactly what it asked for; the
 * meaning floor is a fixed area below which a tile cannot carry its own name.
 * Because it is a maximum of a monotone function and a constant it is still
 * monotone in `minTilePx` — a larger floor keeps strictly fewer tiles, which is
 * the property `engine-treemap.test.ts` asserts of the honesty floor.
 *
 * ⚠️ `areaFloorFor` IS NOT REDEFINED, AND MUST NOT BE. It is the derivation the
 * short-edge promise rests on, its exact value is pinned by a test, and the
 * renderer's own reasoning about `minTilePx` reads it. This is a second floor
 * stacked on top of it, not a replacement for it.
 */
export function meaningFloorFor(depth: number, minTilePx: number): number {
  const area = areaFloorFor(depth, minTilePx);
  const meaning = depth === 1 ? MEANING_FLOOR_D1 : MEANING_FLOOR;
  return area > meaning ? area : meaning;
}

/**
 * The floor an EXPLODED first level cuts on: the full meaning floor, never the
 * depth-1 half of it.
 *
 * ⚠️ THE HALF-FLOOR WAS WRITTEN FOR A ROOT'S SEVEN TOP-LEVEL BRANCHES, NOT FOR A
 * HOME DIRECTORY'S NINETY-SIX CHILDREN, and this function is what said so first.
 * `MEANING_FLOOR_D1` existed because the first level is the map's opening
 * sentence about a VOLUME and dropping a top-level branch from it would make
 * that sentence wrong; an exploded first level is a different population, one
 * folder's contents, and the measured one holds ninety-six children
 * `[verified: run 2026-08-17 — Phase-0 spike]`.
 *
 * ⚠️ IT IS THE SAME NUMBER AS `meaningFloorFor` TODAY, because the ≥40px gate
 * has since retired the depth-1 relaxation everywhere. The function survives for
 * the reason its argument does: "an exploded level is cut on the full floor" is
 * true independently of whatever depth 1 does, and if a depth-1 relaxation ever
 * comes back this is the one place that must NOT follow it.
 *
 * The honesty floor still stacks on top, exactly as `meaningFloorFor` does it, so
 * a caller asking for a large `minTilePx` still gets what it asked for and the
 * "a larger floor keeps strictly fewer tiles" property survives an explosion.
 */
function explodedFloorFor(depth: number, minTilePx: number): number {
  const area = areaFloorFor(depth, minTilePx);
  return area > MEANING_FLOOR ? area : MEANING_FLOOR;
}

interface Ctx {
  readonly view: SnapshotView;
  readonly cells: Array<Mutable<Cell>>;
  readonly maxDepth: number;
  readonly minTilePx: number;
  readonly expandSmaller: boolean;
}

/**
 * Lay out a treemap.
 *
 * Deterministic: the same snapshot, root and options produce byte-identical
 * output, which is what makes a layout regression a diff rather than an
 * argument. No `Date`, no `Math.random`, anywhere in this file. The branch
 * palette is part of that promise — see `branchForRoot`, which derives the hue
 * from the tree rather than from this call's root, so every layout of one
 * snapshot agrees about what colour a given node is, whatever it was rooted at.
 */
export function layoutTreemap(view: SnapshotView, rootId: number, opts: TreemapOptions): TreemapLayout {
  const maxDepth = Math.max(0, Math.trunc(opts.maxDepth));
  const width = Number.isFinite(opts.width) && opts.width > 0 ? opts.width : 0;
  const height = Number.isFinite(opts.height) && opts.height > 0 ? opts.height : 0;

  const root = view.node(rootId);
  const hidden = hiddenBytesFor(view, rootId);

  // Emission order is depth-first, which is NOT the order the layout hands
  // back. Collected flat, then regrouped by depth below.
  const cells: Array<Mutable<Cell>> = [];
  const ctx: Ctx = {
    view,
    cells,
    maxDepth,
    minTilePx: opts.minTilePx,
    expandSmaller: opts.expandSmaller === true,
  };

  cells.push({
    nodeId: root.index,
    parentCell: -1,
    depth: 0,
    x: 0,
    y: 0,
    w: width,
    h: height,
    // ⚠️ THE ROOT CELL COVERS WHAT THE LEVEL INSIDE IT DRAWS, which is what
    // keeps conservation exact: children + fold + hidden sum to precisely this.
    // Reported hidden space present, that is `attributed + hiddenBytes` — the
    // container's used total on a volume scan. Reported zero — a folder scan, a
    // volume that reconciled perfectly, or a re-rooted subtree — it is simply
    // the node's own size and the children scale against it as they always did.
    size: root.size + hidden,
    kind: 'node',
    foldedCount: 0,
    foldedBytes: 0n,
    branch: -1,
    // Both set by `descend` below, and independently: `hoistedNodeId` if the map
    // reads THROUGH a chain to open this root, `explodedNodeId` if it promotes a
    // dominant child's children beside that child's siblings. They are the only
    // two cases where a tile's interior is not simply its own children.
    hoistedNodeId: -1,
    explodedNodeId: -1,
  });

  descend(ctx, root, 0, 0, 0, 0, width, height, branchForRoot(view, rootId), hidden);

  return regroupByDepth(cells, maxDepth);
}

/**
 * The palette index every tile of a layout rooted at `rootId` inherits, or `-1`
 * to mean "this IS the scan root, so its children take the round-robin".
 *
 * ⚠️ HUE IS A PROPERTY OF THE TREE, NOT OF THE CURRENT VIEW. The design spec is
 * one sentence — "hue is assigned per top-level branch and inherited downward" —
 * and its zoomed mock keeps every tile of `~/Library` violet because `Users` is
 * the violet branch of the VOLUME. Assigning the round-robin to the children of
 * whatever is currently rooted instead makes the map change colour on every
 * zoom, which was the shipped behaviour on this branch until this function
 * existed `[verified: launching 2026-08-17]`. Colour then carries no information
 * across a zoom: two views of the same folder disagree about its hue, and the
 * breadcrumb is the only thing left saying where you are.
 *
 * ⚠️ THE ORDINAL IS A SUBTRACTION, NOT A SEARCH. `docs/snapshot-format.md`
 * invariant 1 freezes a node's children to one contiguous index range beginning
 * at `firstChild`, so the depth-1 ancestor's position among the scan root's
 * children is `index - firstChild` — the same fact the fold's prefix scan rests
 * on, and it means this costs no read of the child range and no allocation.
 * That position is the round-robin index the depth-1 pass below assigns, because
 * that pass walks kept children in the same order, and they are a prefix.
 *
 * Cost: O(depth of the layout root) record reads, once per layout — a 32-byte
 * read per level, against the thousands the layout itself does. Nothing on the
 * hover path calls it.
 *
 * ⚠️ THE ROUND-ROBIN IS OVER THE EFFECTIVE SCAN TOP'S CHILDREN, NOT THE SCAN
 * ROOT'S. The read-through means the map's first level is the children of the
 * scan root's hoist chain END, so those are the tiles the five hues have to be
 * spread across; handing the round-robin to the scan root's children instead
 * would paint the whole visible map one colour whenever the volume opens through
 * a wrapper. The effective top is derived from the TREE (`hoistChain` consults
 * no viewport), so every layout of one snapshot still agrees.
 *
 * Three cases, and they compose into one upward walk:
 *  - the layout root is the scan root, or any link of its chain: `-1`, "you are
 *    a scan root, your children take the round-robin". Every one of those roots
 *    reads through to the same effective top and lays the same children, so they
 *    must answer the same thing or a zoom out through a wrapper would repaint.
 *  - the layout root is under the effective top: its ordinal among the effective
 *    top's children.
 *  - the layout root is under the scan root but NOT under the effective top —
 *    a sibling the read-through skipped, reachable through the fold: today's
 *    answer, its ordinal among the scan root's children. The upward walk finds
 *    the effective top first for anything below it, so one loop decides both.
 *
 * `-1` is also the answer when the chain does not reach the scan root at all,
 * which no conforming snapshot produces (invariant 2: only the root is its own
 * parent). Such a root is then coloured as if it were a scan root of its own —
 * self-consistent, rather than a whole map painted in the fold's grey.
 */
function branchForRoot(view: SnapshotView, rootId: number): number {
  const scanRoot = view.rootIndex;
  if (rootId === scanRoot) return -1;

  const chain = hoistChain(view, scanRoot);
  for (const link of chain) if (link === rootId) return -1;
  const effectiveTopId = chain.length > 0 ? (chain[chain.length - 1] ?? scanRoot) : scanRoot;

  const effectiveTop = view.node(effectiveTopId);
  const top = view.node(scanRoot);
  let node = view.node(rootId);
  // Bounded like `SnapshotView.path`'s walk: a cycle in the parent chain must
  // end this loop rather than hang the layout it was called from.
  for (let steps = 0; steps <= view.nodeCount; steps += 1) {
    if (node.parent === effectiveTopId) {
      const ordinal = node.index - effectiveTop.firstChild;
      if (ordinal < 0 || ordinal >= effectiveTop.childCount) return -1;
      return ordinal % BRANCH_COUNT;
    }
    if (node.parent === scanRoot) {
      const ordinal = node.index - top.firstChild;
      if (ordinal < 0 || ordinal >= top.childCount) return -1;
      return ordinal % BRANCH_COUNT;
    }
    if (node.parent === node.index) return -1;
    node = view.node(node.parent);
  }
  return -1;
}

/**
 * Hidden space, as the scanner reports it: `manifest.totals.hiddenBytes`.
 *
 * ⚠️ THE HONESTY RULE, APPLIED AT THE ROOT. Every other level already absorbs
 * what its children do not account for into the fold. The root had nowhere to
 * put it, so the difference between what the container says is used and what the
 * walk managed to attribute — denied subtrees without Full Disk Access, above
 * all — was drawn nowhere at all, and the chart quietly showed a full disk as
 * fully accounted for. That is exactly the dishonesty this product exists to
 * avoid.
 *
 * ⚠️ READ, NEVER DERIVED. The sunburst's version of this function once computed
 * `containerUsed - root.size` and drew a volume-sized wedge over somebody's
 * Downloads folder, because on a FOLDER scan those two fields describe different
 * quantities: `containerUsed` still means the whole volume, `root.size` means one
 * subtree of it. The scanner is the authority and writes `hiddenBytes: 0` for a
 * folder scan.
 *
 * ⚠️ `scanKind` ABSENT MEANS VOLUME. A `.dsks` is a persisted cache, so snapshots
 * written before that key existed are still on disk and must keep the behaviour
 * they were written under. The `scanKind` test here is belt to the scanner's
 * braces: on a conforming snapshot the two agree, and on a malformed one that
 * claims a folder scan AND a positive hidden figure, the claim about the scan
 * kind wins — a folder has no reconciliation to report.
 *
 * ⚠️ ONLY WHEN POSITIVE. A NEGATIVE residual is a double-count bug and the format
 * is emphatic that it stays visible as a negative number rather than being
 * clamped. It is not drawable — a tile of negative area means nothing — so it is
 * deliberately not swallowed here: the manifest still carries it, the scanner
 * exits 3 on reconciliation drift, and the app surfaces it.
 */
function hiddenBytesFor(view: SnapshotView, rootId: number): bigint {
  if (rootId !== view.rootIndex) return 0n;
  if (view.manifest.volume.scanKind === 'folder') return 0n;
  const { hiddenBytes } = view.manifest.totals;
  if (!Number.isFinite(hiddenBytes) || hiddenBytes <= 0) return 0n;
  return BigInt(Math.trunc(hiddenBytes));
}

/**
 * One link of the dominant-child chain, or `null` where the chain ends.
 *
 * ⚠️ THE SINGLE SPELLING OF THE READ-THROUGH RULE. `descend` walks it inline and
 * `hoistChain` collects it, so a laid map and anything that predicts one cannot
 * disagree about where a chain ends. A second copy of "90% and not a file" is
 * how the toolbar comes to name a folder the map did not open at.
 *
 * Four ways to answer `null`, and the third is the one to read twice:
 *  - a basis of nothing. Shares of zero are not shares.
 *  - no children at all.
 *  - the dominant child is a FILE. A 40 GB disk image inside a folder holds 100%
 *    of it, and reading through to it would replace the folder's interior with
 *    nothing at all, because a file has no children to lay. The chain exists to
 *    skip wrappers, and a wrapper is a directory.
 *  - the child is under `HOIST_SHARE_PCT` of the basis, by exact bigint
 *    cross-multiplication. `Number(size)` would round at nine petabytes, which
 *    is inside this format's range, and a rounded comparison decides a layout.
 */
function hoistStep(view: SnapshotView, effective: NodeRecord, basis: bigint): NodeRecord | null {
  if (basis <= 0n) return null;
  if (effective.childCount === 0) return null;
  const first = view.children(effective.index, 1)[0];
  if (first === undefined) return null;
  if (first.childCount === 0) return null;
  if (first.size * 100n < basis * HOIST_SHARE) return null;
  return first;
}

/**
 * The dominant-child chain below `nodeId`: the node indices a layout reads
 * THROUGH before it lays anything inside `nodeId`'s tile, outermost first, and
 * empty when the tree branches straight away.
 *
 * Pure, deterministic and view-only. It consults nothing about the viewport
 * because the rule does not: a chain is a property of the tree, which is what
 * lets a caller outside the layout predict where a map will actually open
 * without laying one out. `branchForRoot` uses it to find the effective scan
 * top, and the scan service reuses it to name what the user is looking at.
 *
 * ⚠️ IT AGREES WITH `layoutTreemap` EXCEPT UNDER `expandSmaller`, which turns
 * the read-through off entirely — "lay every child out" has to include the chain
 * links, or the CLI's dump would be missing exactly the directories the map
 * skipped. A caller reasoning about an expanded layout must not consult this.
 *
 * Costs at most `HOIST_MAX_LINKS` single-record reads. Never on a hover path.
 */
export function hoistChain(view: SnapshotView, nodeId: number): number[] {
  const out: number[] = [];
  let effective = view.node(nodeId);
  // ⚠️ HIDDEN SPACE BLOCKS A READ-THROUGH, AND HONESTLY SO. At the volume root
  // the basis is what the CONTAINER says is used, so a folder holding 92% of
  // what the walk managed to attribute but 80% of the real total does not hoist:
  // the map would otherwise open inside it and leave the unattributed fifth of
  // the disk undrawable. Below the root this is zero and the basis is the node.
  let basis = effective.size + hiddenBytesFor(view, nodeId);
  for (let links = 0; links < HOIST_MAX_LINKS; links += 1) {
    const next = hoistStep(view, effective, basis);
    if (next === null) break;
    out.push(next.index);
    effective = next;
    basis = next.size;
  }
  return out;
}

const NO_CHILDREN: readonly NodeRecord[] = [];

/**
 * One fold, described before anything is laid.
 *
 * ⚠️ ONE PER SOURCE PARENT, WHICH IS WHY THIS IS A LIST AND NOT A PAIR OF
 * VARIABLES. Ordinarily a rect holds one parent's children and needs one
 * subtraction; an exploded root holds two parents' children and needs two, each
 * against the parent whose children they are. Conservation is then stated the
 * same way it always was — `parent.size - Σ(kept)` — just once per source.
 */
interface Fold {
  /** The node whose tail this is. Goes on the cell as `nodeId`, and keys the morph. */
  readonly nodeId: number;
  readonly size: bigint;
  /** Children of that node the map did not draw, plus every sibling its chain stepped past. */
  readonly count: number;
  /** Source ordinal for the palette, or `-1` for "no hue at all". */
  readonly ordinal: number;
  /** The largest single thing swallowed, exactly — see `Cell.foldLargestNodeId`. */
  readonly largestId: number;
  readonly largestBytes: bigint;
}

/**
 * One parent whose children are being laid in this rect, described completely
 * enough to rebuild its fold from scratch.
 *
 * ⚠️ IT EXISTS SO THAT THE FOLD IS A FUNCTION OF `kept` RATHER THAN A THING
 * ACCUMULATED WHILE SCANNING. The short-edge rule truncates a level after
 * squarify has run, which moves the boundary between kept and folded — and every
 * quantity the fold reports is a function of exactly that boundary. Computing
 * them once while scanning meant re-deriving three of them by hand on every
 * re-cut, in two places, with the explosion's second source getting its own
 * copy. Recomputing the whole fold from the boundary is one function, and it is
 * the same subtraction the file has always described.
 *
 * ⚠️ EVERYTHING HERE IS ALREADY IN MEMORY. `records` is the array the read limit
 * already fetched, `total` is a field of a record already read, and the boundary
 * lookup is an index into `records`. Rebuilding a fold costs no read of the
 * snapshot, which is what keeps the fit loop O(1) in the tail.
 */
interface Source {
  /** The node whose tail this is: goes on the fold cell as `nodeId`, and keys the morph. */
  readonly nodeId: number;
  /** The bytes this source is accountable for. Kept bytes are subtracted from it and the remainder is the fold. */
  readonly total: bigint;
  /** Source ordinal for the palette, or `-1` for "no hue at all". */
  readonly ordinal: number;
  /** How many things this source has that the map would not draw even if it kept everything it laid. */
  readonly notKeptBase: number;
  /** The records the kept run was taken from, size-descending, so `records[offset + n]` is the boundary after `n` kept. */
  readonly records: readonly NodeRecord[];
  /** Where this source's run starts in `records` — 1 for an explosion's OTHERS, whose ordinal 0 is the dominant child. */
  readonly offset: number;
  /** The largest thing the read-through stepped past on the way here. Competes with the boundary record for the fold's mark. */
  readonly skippedLargestId: number;
  readonly skippedLargestBytes: bigint;
}

/**
 * The folds a level has, given how much of it was kept: one per source parent
 * with a positive tail.
 *
 * ⚠️ THE SAME SINGLE SUBTRACTION, ONCE PER SOURCE PARENT. `total - Σ(kept from
 * this source)` is the fold the file header describes, and stating it as a loop
 * over sources is what turns the per-source conservation claim from a comment
 * into something the code says. An ordinary level has one source and this is
 * literally the old expression; an exploded root has two and each is subtracted
 * against its OWN total, which is why the two folds add up.
 *
 * ⚠️ `foldLargest*` STAYS EXACT, AND PREFIX TRUNCATION IS WHY. The boundary is
 * `records[offset + keptFromThisSource]`, and truncation only moves that index
 * UP an array that is size-descending — so the fold's largest can only grow, and
 * it is still the real biggest thing swallowed rather than an estimate. Dropping
 * an INTERIOR tile instead would have broken exactly this: the boundary would no
 * longer bound the fold's contents, and the 37x property documented at
 * `Cell.foldLargestNodeId` would silently become a guess.
 */
function rebuildFolds(sources: readonly Source[], order: readonly NodeRecord[], sourceOf: readonly number[], kept: number): Fold[] {
  const out: Fold[] = [];
  for (let s = 0; s < sources.length; s += 1) {
    const source = sources[s];
    if (source === undefined) continue;

    let keptBytes = 0n;
    let keptCount = 0;
    for (let i = 0; i < kept; i += 1) {
      if (sourceOf[i] !== s) continue;
      const kid = order[i];
      if (kid === undefined) continue;
      keptBytes += kid.size;
      keptCount += 1;
    }

    // O(1), whatever was folded, and it absorbs the residual as well as the
    // small children — see the file header. A tail of zero is nothing to draw;
    // a NEGATIVE one is a double-count bug and is deliberately not clamped into
    // a tile of negative area, exactly as it never was.
    const tail = source.total - keptBytes;
    if (tail <= 0n) continue;

    const boundary = source.records[source.offset + keptCount];
    let largestId = source.skippedLargestId;
    let largestBytes = source.skippedLargestBytes;
    if (boundary !== undefined && boundary.size > largestBytes) {
      largestId = boundary.index;
      largestBytes = boundary.size;
    }

    out.push({
      nodeId: source.nodeId,
      size: tail,
      count: source.notKeptBase - keptCount,
      ordinal: source.ordinal,
      largestId,
      largestBytes,
    });
  }
  return out;
}

/**
 * Record on a tile that a gate closed it: what it holds, and the largest of it.
 *
 * `count <= 0` writes nothing. Nothing closed is nothing to say, and an absent
 * field reads as "this is a leaf" which is then the truth.
 */
function closeCell(ctx: Ctx, parentCell: number, count: number, largestBytes: bigint): void {
  if (count <= 0) return;
  const own = ctx.cells[parentCell];
  if (own === undefined) return;
  own.closedCount = count;
  own.closedLargestBytes = largestBytes;
}

/** The biggest child a node has, in one record read. Zero when it has none. */
function largestChildBytes(ctx: Ctx, node: NodeRecord): bigint {
  if (node.childCount === 0) return 0n;
  return ctx.view.children(node.index, 1)[0]?.size ?? 0n;
}

/**
 * The largest thing a gated tile did not draw: the biggest child of whatever it
 * would have been laid from, or a bigger sibling its read-through stepped past.
 *
 * Called only from a gate, so the record read it costs is paid once per CLOSED
 * tile rather than once per descent.
 */
function closedLargestFor(ctx: Ctx, effective: NodeRecord, skippedLargestBytes: bigint): bigint {
  const own = largestChildBytes(ctx, effective);
  return skippedLargestBytes > own ? skippedLargestBytes : own;
}

/**
 * The hue a SOURCE ORDINAL resolves to under the branch this call inherited.
 *
 * ⚠️ THE ORDINAL, NOT THE LAYOUT INDEX. They agree on every map that does not
 * explode — kept children are a prefix of one child range, so the i-th tile is
 * the i-th child — and they must not be conflated, because an explosion lays two
 * parents' children in one rect and the layout index then means nothing about
 * which branch a tile belongs to.
 */
function hueFor(ordinal: number, depth: number, branch: number): number {
  if (ordinal < 0) return -1;
  return depth === 0 && branch < 0 ? ordinal % BRANCH_COUNT : branch;
}

/**
 * Lay one parent's children inside its rect, then recurse into what was kept.
 *
 * `depth` is the PARENT's depth; its children land at `depth + 1`. Everything a
 * parent emits — kept children, the folds, hidden space — is emitted before any
 * recursion, which is what keeps a depth's slice contiguous per parent and makes
 * the `MAX_CELLS` check against one parent's whole output rather than a prefix
 * of it.
 */
function descend(
  ctx: Ctx,
  parent: NodeRecord,
  parentCell: number,
  depth: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  /**
   * The palette index inherited downward, from `branchForRoot`. `-1` only when
   * the layout root IS the scan root, where the children below take the
   * round-robin themselves and pass it on.
   */
  branch: number,
  /** Non-zero for the volume root only. Widens the denominator and buys the last tile in the level. */
  hiddenBytes: bigint,
): void {
  if (depth >= ctx.maxDepth) {
    closeCell(ctx, parentCell, parent.childCount, largestChildBytes(ctx, parent));
    return;
  }

  if (parent.childCount === 0 && hiddenBytes <= 0n) return;

  const parentSize = parent.size;
  if (parentSize <= 0n && hiddenBytes <= 0n) return;
  // ⚠️ THE DENOMINATOR IS THE CONTAINER, NOT THE SUBTREE. With hidden space
  // present the children are scaled against `attributed + hidden`, so they
  // occupy the fraction of the map they genuinely account for and the remainder
  // is left for the hidden tile. Scaling against `attributed` alone is what made
  // the children fill the whole canvas and hidden space vanish.
  const basis = parentSize + hiddenBytes;
  const basisNum = Number(basis);
  if (!(basisNum > 0)) return;

  // --- the read-through --------------------------------------------------
  //
  // ⚠️ THE CHAIN COSTS NO DEPTH AND LOSES NO BYTES, and both halves of that are
  // load-bearing. `effective` walks down the tree while `depth`, the rect, the
  // parent's own cell and the tail below all stay where they were — so the tiles
  // drawn inside this one are the first children that actually BRANCH, at the
  // level the reader is already looking at, and `maxDepth` is spent on
  // information rather than on wrappers.
  //
  // ⚠️ CONSERVATION IS THE SAME SINGLE SUBTRACTION. `tail` below is still
  // `parentSize - keptBytes` against the ORIGINAL parent, so it now absorbs the
  // skipped siblings and every link's own residual as well as the small
  // children. Nothing new has to be added up; the fold simply carries more.
  //
  // ⚠️ `expandSmaller` DISABLES IT ENTIRELY. "Lay every child out" has to mean
  // every child of THIS node, chain links included, or the CLI's dump would be
  // missing precisely the directories the map read through.
  let effective = parent;
  let skippedSiblings = 0;
  let hoistedNodeId = -1;
  // The largest sibling the chain stepped past, tracked as it goes: the fold's
  // mark has to name it, and it is 37x the largest child of the chain END on the
  // measured volume. See `Cell.foldLargestNodeId`.
  let skippedLargestId = -1;
  let skippedLargestBytes = 0n;
  if (!ctx.expandSmaller) {
    // The first link is measured against `basis` — the parent's size PLUS
    // hidden space — and every link after it against the link's own size, since
    // hidden space is a claim about the volume root and about nothing else.
    let shareBasis = basis;
    for (let links = 0; links < HOIST_MAX_LINKS; links += 1) {
      const next = hoistStep(ctx.view, effective, shareBasis);
      if (next === null) break;
      skippedSiblings += effective.childCount - 1;
      if (effective.childCount > 1) {
        // Ordinal 1, because ordinal 0 is the link being stepped INTO and the
        // children are size-descending: the second child is the largest thing
        // this step walked past.
        const sibling = ctx.view.children(effective.index, 2)[1];
        if (sibling !== undefined && sibling.size > skippedLargestBytes) {
          skippedLargestBytes = sibling.size;
          skippedLargestId = sibling.index;
        }
      }
      effective = next;
      shareBasis = next.size;
      hoistedNodeId = next.index;
    }
  }
  const childCount = effective.childCount;

  const childDepth = depth + 1;
  const pad = padForDepth(depth);
  // The root cell is never painted and carries no label, so it reserves nothing
  // and its children get the whole viewport — "every pixel of the canvas is a
  // file or folder" is the spec's first sentence about this chart.
  //
  // ⚠️ `hasPrefix` IS THIS TILE'S OWN CHAIN, KNOWN ONE LINE ABOVE. A tile with
  // no read-through has no prefix line to draw, and must never be charged
  // `HEADER_HEIGHT_PREFIX` of its interior for one.
  const mode = depth === 0 ? 'none' : labelMode(rw, rh, hoistedNodeId >= 0);
  const top = mode === 'none' ? pad : headerHeight(mode);
  const ix = rx + pad;
  const iy = ry + top;
  const iw = rw - pad * 2;
  const ih = rh - top - pad;
  if (!(iw > 0) || !(ih > 0)) {
    closeCell(ctx, parentCell, childCount + skippedSiblings, closedLargestFor(ctx, effective, skippedLargestBytes));
    return;
  }

  const innerArea = iw * ih;

  // --- the adaptive gate -------------------------------------------------
  //
  // ⚠️ `maxDepth` IS A CAP, NOT A TARGET. A tile with room for one meaningful
  // child inside it draws that child as a near-copy of itself and spends a level
  // of the budget saying nothing; the reader gets a nest of frames instead of a
  // map. So a parent that cannot seat `MIN_CHILD_SLOTS` meaningful children
  // stops here and keeps its own whole size, and how deep the map goes under any
  // given tile is decided by that tile's SIZE rather than by one global number.
  //
  // Depth 0 is exempt: the map always draws its first level, whatever the
  // viewport, because a canvas with no tiles on it is not a smaller map — it is
  // a blank window with no way to tell an empty volume from a broken one. And
  // `expandSmaller` is exempt because it means what it says.
  //
  // ⚠️ IT EMITS NOTHING, which is the invariant the file header states for all
  // three of the existing gates: a parent is either fully accounted for by its
  // children or not opened at all. It never stops the descent DEEPER than
  // `maxDepth` would have, only earlier, so `regroupByDepth`'s slice count is
  // untouched.
  if (!ctx.expandSmaller && depth >= 1 && innerArea < MIN_CHILD_SLOTS * meaningFloorFor(childDepth, ctx.minTilePx)) {
    closeCell(ctx, parentCell, childCount + skippedSiblings, closedLargestFor(ctx, effective, skippedLargestBytes));
    return;
  }

  const gap = gapForDepth(childDepth);
  // The MEANING floor, not the honesty floor: a tile too small to carry its own
  // name is confetti, and the two floors' maximum is what the descent cuts on.
  // `expandSmaller` zeroes it exactly as it always did.
  const areaFloor = ctx.expandSmaller ? 0 : meaningFloorFor(childDepth, ctx.minTilePx);

  // --- the explosion decision --------------------------------------------
  //
  // ⚠️ THE LAYOUT ROOT ONLY, AND FOUR REFUSALS. The rule replaces one tile with
  // its contents, so it must be sure there ARE contents and that the tile is
  // worth replacing:
  //  - a directory, tested through the flags rather than through `childCount`.
  //    An empty directory has a childCount of zero and so does a file, and the
  //    two are different refusals for different reasons; conflating them makes
  //    the log of why a map did not explode unreadable.
  //  - with children, because promoting nothing would leave the root's rect
  //    holding only the fold that the dominant child had become.
  //  - at or above `EXPLODE_SHARE_PCT` of the basis, by exact bigint
  //    cross-multiplication. `Number(size)` rounds at nine petabytes, which is
  //    inside this format's range, and a rounded comparison decides a layout.
  //  - and not under `expandSmaller`, which means "lay every child out" and
  //    therefore has to lay the dominant child itself.
  let dominant: NodeRecord | null = null;
  if (depth === 0 && !ctx.expandSmaller && childCount > 0) {
    const first = ctx.view.children(effective.index, 1)[0];
    if (first !== undefined && nodeFlags.isDirectory(first.flags) && first.childCount > 0 && first.size * 100n >= basis * EXPLODE_SHARE) {
      dominant = first;
    }
  }

  // The budget, checked before anything is read or emitted. `reserve` holds back
  // the slots the folds and hidden space will need, so a parent never spends its
  // last slot on a child and then loses the tile that accounts for the rest. An
  // explosion needs TWO fold slots: one tail per source parent.
  const reserve = (dominant === null ? 1 : 2) + (hiddenBytes > 0n ? 1 : 0);
  const maxKept = MAX_CELLS - ctx.cells.length - reserve;
  if (maxKept < 0) {
    closeCell(ctx, parentCell, childCount + skippedSiblings, closedLargestFor(ctx, effective, skippedLargestBytes));
    return;
  }

  // --- what fills this rect, in reading order -----------------------------
  //
  // `order` is the tiles, `ordinals` is each one's SOURCE ordinal for the
  // palette, `sourceOf` is which source parent each came from, and `sources` is
  // one descriptor per source parent. On every map but an exploded root that is
  // `effective`'s kept prefix, `0..kept-1`, all-zero `sourceOf`, and one source.
  //
  // ⚠️ THE FOLDS ARE NOT BUILT HERE ANY MORE. They are a function of how much of
  // `order` survives, and the fit loop below decides that after squarify has run
  // — so `rebuildFolds` derives them, once per pass, from these descriptors.
  const order: NodeRecord[] = [];
  const ordinals: number[] = [];
  const sourceOf: number[] = [];
  const sources: Source[] = [];
  let explodedNodeId = -1;

  // ⚠️ THE PARENT'S OWN TAIL IS GREY AT THE SCAN ROOT AND TINTED AT EVERY OTHER
  // ROOT, AND THE TWO ARE NOT THE SAME CASE. A fold takes its hue from its
  // parent TILE's fill (`views/treemap.ts`, `foldGround`), so every fold below
  // depth 1 resolves without help and honestly carries `-1` here. The exception
  // is a fold hanging off `cells[0]`, which is never painted: there the cell's
  // own `branch` is the renderer's only source, and `-1` sends it to flat
  // `--tm-smaller` — the achromatic neutral, drawn in the middle of a coloured
  // field.
  //
  //  - at the SCAN root that is right, and the token's whole derivation assumes
  //    it: a volume's own tail belongs to no one branch, there is no hue it
  //    could honestly take, and the tile is small (77 x 26 px on the measured
  //    volume `[verified: launching 2026-08-17]`).
  //  - at any other root it is wrong. The user zoomed by clicking a tile, that
  //    tile HAS a hue, the map around it is that hue, and its tail belongs to
  //    it. Measured worst case before this: a 426 x 468 px flat grey slab,
  //    roughly a third of the canvas, inside the teal branch — the brightest
  //    thing on screen `[verified: launching 2026-08-17 — mock-gap QA]`.
  //
  // `branchForRoot` has already resolved that hue into `branch`; this is the
  // same machinery that makes a branch's colour survive a zoom, applied to the
  // one tile that was left out of it. Passing the hue itself as the ordinal is
  // exact — `hueFor` returns `branch` unchanged at depth 0 when it is set, and
  // `branch % BRANCH_COUNT` is `branch` for every value the palette produces.
  //
  // Depth 0 only: below it the parent tile exists and supplies the ground, and
  // handing those folds a branch would change what every one of them paints.
  const ownTailOrdinal = depth === 0 && branch >= 0 ? branch : -1;

  if (dominant === null) {
    // The read limit IS the fold. Children are size-descending, so at most
    // `innerArea / areaFloor` of them can clear it; one more is read so the scan
    // can see it has crossed. Without this a 400,000-entry directory would be a
    // 12.8 MB read to draw twelve tiles.
    const byFloor = areaFloor > 0 ? Math.ceil(innerArea / areaFloor) + 1 : childCount;
    const limit = Math.min(childCount, byFloor, maxKept + 1);
    // `effective`, not `parent` — the read-through above decided whose children
    // fill this rect. They are still scaled against the ORIGINAL parent's basis,
    // so each occupies exactly the fraction of the tile it genuinely accounts for
    // and everything the chain skipped is left for the fold.
    const kids = childCount > 0 ? ctx.view.children(effective.index, limit) : NO_CHILDREN;

    for (let i = 0; i < kids.length && order.length < maxKept; i += 1) {
      const kid = kids[i];
      if (kid === undefined) break;
      const area = (innerArea * Number(kid.size)) / basisNum;
      // Sorted descending, so the first failure ends the scan for every kind of
      // failure: below the floor, zero-sized, or negative.
      if (!(area > 0)) break;
      if (area < areaFloor) break;
      order.push(kid);
      ordinals.push(i);
      sourceOf.push(0);
    }

    sources.push({
      nodeId: parent.index,
      total: parentSize,
      ordinal: ownTailOrdinal,
      // ⚠️ EVERY CHILD THIS LEVEL COULD NOT DRAW BEFORE ONE IS KEPT, at whatever
      // depth the read-through reached: `effective`'s children, plus every
      // sibling of every chain link it stepped past. `rebuildFolds` subtracts
      // what was kept. A base of `parent.childCount` alone would read as "one
      // folder folded" for a wrapper the map skipped through and hide a hundred
      // real siblings behind it.
      notKeptBase: childCount + skippedSiblings,
      records: kids,
      offset: 0,
      skippedLargestId,
      skippedLargestBytes,
    });
  } else {
    // --- the explosion ---------------------------------------------------
    //
    // ⚠️ TWO SOURCE PARENTS, ONE RECT, AND THE ARITHMETIC STAYS PER PARENT.
    // `dominant` itself is never drawn; its children are promoted to this level
    // and its own tail becomes a fold of its own. Everything scales against the
    // SAME basis as before, so a promoted tile occupies exactly the fraction of
    // the canvas it genuinely accounts for and the two rules compose: the root
    // may still have read THROUGH a chain to reach `effective`, and `dominant`
    // may read through a chain of its own before its children are promoted.
    let domEnd = dominant;
    let domSkipped = 0;
    let domSkippedLargestId = -1;
    let domSkippedLargestBytes = 0n;
    let domShareBasis = dominant.size;
    for (let links = 0; links < HOIST_MAX_LINKS; links += 1) {
      const next = hoistStep(ctx.view, domEnd, domShareBasis);
      if (next === null) break;
      domSkipped += domEnd.childCount - 1;
      if (domEnd.childCount > 1) {
        const sibling = ctx.view.children(domEnd.index, 2)[1];
        if (sibling !== undefined && sibling.size > domSkippedLargestBytes) {
          domSkippedLargestBytes = sibling.size;
          domSkippedLargestId = sibling.index;
        }
      }
      domEnd = next;
      domShareBasis = next.size;
    }
    explodedNodeId = domEnd.index;

    // ⚠️ THE FULL MEANING FLOOR, NOT THE DEPTH-1 HALF OF IT — see
    // `explodedFloorFor`. This level is one folder's contents, not a volume's
    // top-level branches, and the half-floor was written for the second.
    const floor = ctx.expandSmaller ? 0 : explodedFloorFor(childDepth, ctx.minTilePx);
    const byFloor = floor > 0 ? Math.ceil(innerArea / floor) + 1 : Number.MAX_SAFE_INTEGER;

    const promotedLimit = Math.min(domEnd.childCount, byFloor, maxKept + 1);
    const promoted = ctx.view.children(domEnd.index, promotedLimit);
    let promotedKept = 0;
    for (let i = 0; i < promoted.length && promotedKept < maxKept; i += 1) {
      const kid = promoted[i];
      if (kid === undefined) break;
      const area = (innerArea * Number(kid.size)) / basisNum;
      if (!(area > 0)) break;
      if (area < floor) break;
      promotedKept += 1;
    }

    // `effective`'s children FROM ORDINAL 1. Ordinal 0 is `dominant`, which no
    // longer draws — its bytes are the promoted set plus its own fold.
    const otherLimit = Math.min(childCount, byFloor + 1, maxKept - promotedKept + 2);
    const others = childCount > 1 ? ctx.view.children(effective.index, otherLimit) : NO_CHILDREN;
    let otherKept = 0;
    for (let i = 1; i < others.length && promotedKept + otherKept < maxKept; i += 1) {
      const kid = others[i];
      if (kid === undefined) break;
      const area = (innerArea * Number(kid.size)) / basisNum;
      if (!(area > 0)) break;
      if (area < floor) break;
      otherKept += 1;
    }

    // ⚠️ A LINEAR MERGE OF TWO DESCENDING RUNS, TIES PROMOTED-FIRST, AND THE
    // ALTERNATIVE WAS TRIED. Concatenating the promoted block and then the
    // others packs the map into two visible slabs — the reader sees the seam,
    // not the sizes — and squarify's aspect quality drops with it, because the
    // algorithm's whole premise is that it is handed the big things first. A
    // merge preserves that premise across both sources, is O(kept), allocates
    // nothing beyond the two arrays already built, and is deterministic: sizes
    // are exact bigints and equal sizes always resolve promoted-first.
    let pi = 0;
    let oi = 1;
    while (pi < promotedKept || oi <= otherKept) {
      const p = pi < promotedKept ? promoted[pi] : undefined;
      const o = oi <= otherKept ? others[oi] : undefined;
      if (p !== undefined && (o === undefined || p.size >= o.size)) {
        order.push(p);
        // Every promoted tile takes the DOMINANT CHILD's ordinal, because that is
        // the branch of the volume they belong to. Ordinal 0 is violet.
        ordinals.push(0);
        sourceOf.push(0);
        pi += 1;
      } else if (o !== undefined) {
        order.push(o);
        ordinals.push(oi);
        sourceOf.push(1);
        oi += 1;
      } else {
        break;
      }
    }

    // ⚠️ CONSERVATION IS EXACT PER SOURCE PARENT, and the two subtractions are
    // the same one the fold has always been — `rebuildFolds` does them, one per
    // descriptor below. The dominant child's tail absorbs `domEnd`'s sub-floor
    // children AND every sibling of every link of the dominant child's own
    // chain; the root's absorbs the root's other children below the floor and
    // everything the root's chain stepped past. Together:
    //
    //   Σpromoted + tailExploded + Σothers + tailRoot + hidden
    //     = dominant.size + (parentSize - dominant.size) + hidden
    //     = basis
    //
    // ⚠️ THE ORDER IS [DOMINANT, ROOT] AND IT IS LOAD-BEARING. Emitted cell order
    // follows it, so keeping it is what makes this restructure byte-identical to
    // the two ad-hoc pushes it replaces — and the morph keys folds
    // `${kind}:${nodeId}`, so the two are distinguishable only because they
    // carry different source parents.
    sources.push({
      nodeId: dominant.index,
      total: dominant.size,
      // The dominant child's own ordinal, so the renderer can tint this fold as
      // part of the branch it is the remainder of. It hangs off the UNPAINTED
      // root cell, so `-1` would leave it nothing to inherit from.
      ordinal: 0,
      notKeptBase: domEnd.childCount + domSkipped,
      records: promoted,
      offset: 0,
      skippedLargestId: domSkippedLargestId,
      skippedLargestBytes: domSkippedLargestBytes,
    });
    sources.push({
      nodeId: parent.index,
      // `parentSize - dominant.size`, because the dominant child's bytes are
      // accounted for by the promoted set and by ITS fold, not by this one.
      total: parentSize - dominant.size,
      // The root's own tail again, and an explosion only ever happens at depth
      // 0 — so this is the tinted case whenever the root has a hue, and the
      // scan root's grey when it does not. The two folds then agree about the
      // hue of a zoomed map, which is the answer a reader expects: everything
      // inside one branch is that branch's colour, remainders included.
      ordinal: ownTailOrdinal,
      notKeptBase: childCount - 1 + skippedSiblings,
      records: others,
      // Ordinal 0 of `others` IS the dominant child, which no longer draws, so
      // this source's run starts at 1 and its boundary is `others[1 + kept]`.
      offset: 1,
      skippedLargestId,
      skippedLargestBytes,
    });
  }

  let kept = order.length;
  const hasHidden = hiddenBytes > 0n;

  // --- the fit loop: lay it, measure it, re-cut the prefix, lay it again ----
  //
  // ⚠️ THE ONLY LEGIBILITY RULE THAT CANNOT DECIDE BEFORE SQUARIFY RUNS. Area is
  // knowable in advance and PROPORTION is not — a child holding 0.5% of a
  // 1600x1000 root is 8,000 px², comfortably over the meaning floor, and whether
  // it lands as 89x90 or as 22x358 depends on where the row it closes happens to
  // break. `MEANING_FLOOR` cannot forbid the second, and the honest area bound
  // that could would demand 67,200 px² and fold a square 200x200 tile with it
  // (see `SLIVER_MIN_PX`). So the level is laid, MEASURED, and re-cut.
  //
  // ⚠️ A PREFIX TRUNCATION, WHICH IS WHAT KEEPS EVERY OTHER PROPERTY OF THIS FILE
  // TRUE. The kept run stays a prefix of a size-descending range, so: the fold is
  // still one subtraction per source, `foldLargest*` is still EXACT because the
  // boundary only moves UP the array, the tail is still never read, and Σareas
  // still fills the rect exactly — a truncated child's area is not lost, it is
  // added to its own source's fold, which grows by precisely that many bytes.
  // Dropping the offending tile from the INTERIOR would break all four, and
  // absorbing it after the fact would leave either a hole in the map or a fold
  // whose area no longer matches its bytes, in a chart whose entire claim is
  // that area IS the bytes.
  //
  // ⚠️ TERMINATION IS STRUCTURAL, NOT BOUNDED BY `SLIVER_MAX_PASSES`. Every pass
  // that finds an offender truncates to a strictly shorter prefix; `kept` is a
  // non-negative integer, so this ends. The pass bound is a work bound, and the
  // last pass swaps the one-at-a-time cut for the exact area bound so a
  // pathological parent settles in one step rather than a thousand.
  //
  // ⚠️ ZERO EXTRA RECORD READS. `rebuildFolds` reads descriptors, `order` and
  // `sourceOf`; every one of them is already in memory, and the boundary is an
  // index into an array the read limit already fetched. The O(1)-in-the-tail
  // property is completely intact — this re-cuts a prefix and never looks past
  // the one record after it.
  const sliverMin = ctx.expandSmaller ? 0 : Math.max(SLIVER_MIN_PX, Number.isFinite(ctx.minTilePx) ? ctx.minTilePx : 0);
  // The most items any pass can ask for. `kept` only shrinks, and a fold only
  // appears where a source's tail turned positive — which takes at least one
  // truncated child per new fold — so `itemCount` never rises above this.
  const slotCount = kept + sources.length + (hasHidden ? 1 : 0);
  const areas = new Float64Array(slotCount);
  const slots = new Float64Array(slotCount * 4);

  let folds: Fold[] = [];
  let itemCount = 0;
  let settled = false;
  for (let pass = 0; ; pass += 1) {
    folds = rebuildFolds(sources, order, sourceOf, kept);
    itemCount = kept + folds.length + (hasHidden ? 1 : 0);

    for (let i = 0; i < kept; i += 1) {
      const kid = order[i];
      if (kid === undefined) continue;
      areas[i] = (innerArea * Number(kid.size)) / basisNum;
    }
    // ⚠️ THE FOLDS AND HIDDEN SPACE GO LAST, NOT IN SIZE ORDER, and squarify is
    // handed them that way on purpose. Reading order is the design: the big
    // things, then the small ones gathered together, then what could not be
    // accounted for at all. Squarify's aspect ratios are a little worse for a
    // large item arriving last; a fold that jumped into the middle of the map
    // because it happened to outweigh a real folder would be worse.
    for (let f = 0; f < folds.length; f += 1) {
      const fold = folds[f];
      if (fold === undefined) continue;
      areas[kept + f] = (innerArea * Number(fold.size)) / basisNum;
    }
    if (hasHidden) areas[kept + folds.length] = (innerArea * Number(hiddenBytes)) / basisNum;

    squarify(areas, itemCount, ix, iy, iw, ih, slots);

    // `settled` means the cut that produced this layout was the terminating one,
    // so this squarify is the answer whatever it measures. `sliverMin <= 0` is
    // `expandSmaller`: the rule is off, and "lay every child out" has to include
    // the ones that come out 22 px wide.
    if (settled || sliverMin <= 0) break;

    // ⚠️ THE DRAWN TILE, NOT THE SLOT — AGENTS.md gotcha 14, and getting it wrong
    // here is invisible because the tile comes out *nearly* right. `pushDeflated`
    // takes the gap out AFTER squarify, so an 88x88 slot draws at 86x86 and a
    // rule that measured the slot would pass a tile that fails.
    //
    // ⚠️ FOLDS AND HIDDEN SPACE ARE NEVER CHECKED. A hatch is not a name, so a
    // thin one is not unreadable; and neither is anybody's child, so neither can
    // be folded into anything. Only `i < kept` is a node tile.
    // ⚠️ THE FOLD HALF OF THAT SENTENCE IS THE EXPENSIVE ONE, and what it costs
    // — 79.7 GB on the mock, 21.09 GB on a real volume — is written out under
    // the loop below, with the two mechanisms that were built to fix it and the
    // reason neither can be shipped. Read it before re-deriving the idea.
    let offender = -1;
    for (let i = 0; i < kept; i += 1) {
      const sw = slots[i * 4 + 2] ?? 0;
      const sh = slots[i * 4 + 3] ?? 0;
      const short = deflatedEdge(sw < sh ? sw : sh, gap);
      if (short < sliverMin) {
        offender = i;
        break;
      }
    }

    // --- the fold that cannot say what it is, AND WHY IT IS LEFT ALONE ------
    //
    // ⚠️ THE EXEMPTION ABOVE HAS A PRICE AND IT IS NOT SMALL, so it is written
    // down here rather than left as a one-line aside. Measured on the 200k mock
    // over seven roots x two viewports `[verified: run 2026-08-17]`: 215 of 555
    // fold tiles are laid at a size `labelMode` answers `'none'` for, and they
    // hold 79.7 GB across 3,104 items that the CANVAS therefore does not
    // disclose. The thinnest is 0.00 px; the worst aspect ratio anywhere in the
    // drawn map is 533,645:1, and every offender at that end is a fold. The
    // launch QA found the same shape on a real 7.66M-node volume: five folds
    // under 40 px holding 21.09 GB, one of them 4.2 px tall standing for 810
    // items `[verified: launching 2026-08-17]`. `engine-treemap.test.ts` counts
    // all of that now, ACROSS EVERY KIND, because measuring node tiles only is
    // what let it hide.
    //
    // ⚠️ THE OBVIOUS FIX IS THE FIT LOOP AND IT DOES NOT WORK. Extending the
    // truncation to a mute fold — cut the prefix, the fold absorbs the dropped
    // child, re-lay — was built and measured, and it has to pay one of exactly
    // two lies, because a fold can only grow by taking a drawn tile:
    //
    //  - INFLATE THE FOLD. It reaches a labelable size only by carrying bytes
    //    that were somebody else's tile, which misstates the proportion this
    //    chart exists to draw. Area IS the bytes; a remainder enlarged until it
    //    could be read would be the one lie the whole product is against.
    //  - OR MISLABEL IT. Guarded so the fold's area is genuinely its own, the
    //    rule still swallows siblings LARGER than the whole fold — the geometry
    //    table's fixture hands a 7,100-byte fold `big-c.bin` at 162,900, leaving
    //    `3 smaller items` over a rectangle that is 96% one file, with
    //    `foldLargestNodeId` naming the tile the reader just lost. "Smaller" has
    //    to keep meaning smaller.
    //
    // Guard against BOTH — the fold must already hold the area a name needs, and
    // must never swallow anything bigger than itself — and the rule fires ZERO
    // times on the mock, because the two conditions are jointly unsatisfiable
    // here: every kept tile clears `meaningFloorFor` (8,100 px^2) and a mute fold
    // is under it by definition. A rule nothing exercises is worse than no rule,
    // so there is none.
    //
    // ⚠️ AND THE REASON IS STRUCTURAL, WHICH IS WHY NO OTHER LOCAL CUT HELPS
    // EITHER. The fold is handed the space that is LEFT OVER when the level's
    // real tiles have been laid, and that space is thin because it is small: a
    // 3,400 px^2 remainder in a 1600 px-wide rect is 1600 x 2.1, and squarify
    // has no freedom to make it otherwise — the fold must tile the remainder
    // exactly, or a pixel of the canvas stops being a file or a folder. Giving
    // it a squarer block leaves an L-shaped region, which is not a rectangle and
    // not something a squarified layout can be handed. The fold's shape is not
    // the fold's defect; it is the shape of what remains.
    //
    // ⚠️ AND THE BYTES ARE NOT ACTUALLY UNDISCLOSED — the CANVAS is what cannot
    // show them. `views/inspector.ts` builds the rail's rows by walking cells on
    // `parentCell` WITH NO GEOMETRY TEST AT ALL, and a `'smaller'` row counts
    // `foldedCount` items and its own bytes whatever its rect came out as
    // `[verified: source]`. So a fold of zero area is still a row a reader can
    // see, arrow to and hear spoken — which is ruling 9's whole architecture:
    // the inspector is the surface that enumerates, the canvas is the one that
    // is drawn to scale. A remainder that is 0.04% of its level is INVISIBLE ON
    // A MAP DRAWN TO SCALE, and that is the map being right rather than wrong.
    //
    // What is left open, and belongs to the design rather than to this file: the
    // rail lists the fold as one row and does not enumerate what is inside it
    // (ruling 11's recorded cost, and the deferred rail-children item). That is
    // where the 21 GB becomes readable, and it is a UI decision, not a layout
    // one.

    if (offender < 0) break;

    if (pass >= SLIVER_MAX_PASSES - 1) {
      // ⚠️ THE EXACT BOUND, USED ONCE, AS THE TERMINATING CUT. `short * long =
      // area` and every slot lies inside the inner rect, so `long <= L`; keeping
      // exactly the tiles whose area clears `slotEdge * L` is therefore
      // sufficient for the short edge in one step, where the one-at-a-time cut
      // above would need a pass per offender. `slotEdgeForDrawn` puts the gap
      // back, because the promise is about the drawn tile.
      //
      // It is a bound on the IDEAL area against squarify's REALISED slot, which
      // differ by a row's closing remainder — the same honest gap `MEANING_FLOOR`
      // documents. That is why it terminates the loop rather than proving
      // anything: the next pass measures, and whatever it finds, this was the
      // last cut.
      const bound = slotEdgeForDrawn(sliverMin, gap) * Math.max(iw, ih);
      let fit = 0;
      while (fit < kept && (areas[fit] ?? 0) >= bound) fit += 1;
      kept = fit;
      settled = true;
    } else {
      kept = offender;
    }

    // The prefix is the layout now. `sources` is untouched — it describes the
    // parents, not the cut — so the next `rebuildFolds` simply subtracts less.
    order.length = kept;
    ordinals.length = kept;
    sourceOf.length = kept;
  }

  // --- the fold that would have BEEN the interior --------------------------
  //
  // ⚠️ A FIFTH GATE, AND THE SAME INVARIANT AS THE OTHER FOUR: it emits NOTHING.
  // A parent that kept no child at all draws one grey rectangle filling its whole
  // inside, which says exactly what the parent's own tile already said and reads
  // as a second frame around nothing. Closing the tile instead is the review's
  // "closed leaf", and conservation does not notice — a parent with no children
  // in the layout is not summed, and it still carries its own whole size.
  //
  // ⚠️ ONLY WHEN THE FOLD REALLY IS THE WHOLE INTERIOR. Two folds are two tiles
  // and a real division of the rect; and a hidden tile beside the fold must be
  // emitted whatever else happens, or the volume root would draw its hatch
  // without the fold that balances it and the first level would stop adding up.
  //
  // ⚠️ AND DEPTH 0 IS EXEMPT, WHICH IS PRINCIPLED RATHER THAN A SPECIAL CASE.
  // The whole argument for closing a tile is that nothing is lost — the PARENT's
  // tile stays on screen carrying its own fill, its name and its size, and the
  // fold it swallowed was only repeating them. That argument needs a parent
  // tile, and at depth 0 there is none: the root cell is never painted, so
  // suppressing here leaves a blank canvas. A blank canvas is indistinguishable
  // from a failed scan, which is the one impression a disk tool must never give,
  // and it contradicts the spec's first sentence about this chart — "every pixel
  // of the canvas is a file or folder". So a volume whose every child folds
  // draws one grey tile saying how many, which is a small true statement rather
  // than no statement at all. (Orchestrator ruling, design-review pass.)
  //
  // ⚠️ IT IS REACHABLE BY TRUNCATION NOW, WHICH IS THE POINT RATHER THAN A SIDE
  // EFFECT. A tile whose every child came out a sliver arrives here with nothing
  // kept and one fold, and closes with `closedCount = fold.count` — the review's
  // "closed leaf", arriving through a gate that already existed and needed no
  // widening to accept it.
  if (kept === 0 && folds.length === 1 && !hasHidden && depth >= 1) {
    const only = folds[0];
    if (only !== undefined) closeCell(ctx, parentCell, only.count, only.largestBytes);
    return;
  }

  if (itemCount === 0) return;

  // Recorded on the tile whose interior this is, now that the parent is
  // committed to emitting. A gate that returned above emitted nothing, so it
  // leaves the fields at `-1` and the cell honestly says its interior is its own.
  if (hoistedNodeId >= 0 || explodedNodeId >= 0) {
    const own = ctx.cells[parentCell];
    if (own !== undefined) {
      if (hoistedNodeId >= 0) own.hoistedNodeId = hoistedNodeId;
      if (explodedNodeId >= 0) own.explodedNodeId = explodedNodeId;
    }
  }

  const base = ctx.cells.length;
  for (let i = 0; i < kept; i += 1) {
    const kid = order[i];
    if (kid === undefined) continue;
    pushDeflated(ctx, slots, i, gap, {
      nodeId: kid.index,
      parentCell,
      depth: childDepth,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      size: kid.size,
      kind: 'node',
      foldedCount: 0,
      foldedBytes: 0n,
      // The SCAN root's children take the palette round-robin by SOURCE ORDINAL,
      // and everything below inherits, so a subtree is one hue family however
      // deep it goes. A layout rooted deeper arrives with that hue already
      // resolved by `branchForRoot` and hands it to every tile, which is what
      // keeps a zoom from repainting the map. On a map that does not explode the
      // ordinal IS the layout index, so this is byte-identical to the layout that
      // read `i` here.
      branch: hueFor(ordinals[i] ?? i, depth, branch),
      hoistedNodeId: -1,
      explodedNodeId: -1,
    });
  }

  for (let f = 0; f < folds.length; f += 1) {
    const fold = folds[f];
    if (fold === undefined) continue;
    pushDeflated(ctx, slots, kept + f, gap, {
      nodeId: fold.nodeId,
      parentCell,
      depth: childDepth,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      size: fold.size,
      kind: 'smaller',
      foldedCount: fold.count,
      foldedBytes: fold.size,
      branch: hueFor(fold.ordinal, depth, branch),
      hoistedNodeId: -1,
      explodedNodeId: -1,
      foldLargestNodeId: fold.largestId,
      foldLargestBytes: fold.largestBytes,
    });
  }

  if (hasHidden) {
    pushDeflated(ctx, slots, kept + folds.length, gap, {
      nodeId: parent.index,
      parentCell,
      depth: childDepth,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      size: hiddenBytes,
      kind: 'hidden',
      // Nothing was folded into it — these are bytes no node ever claimed.
      foldedCount: 0,
      foldedBytes: 0n,
      branch: -1,
      hoistedNodeId: -1,
      explodedNodeId: -1,
    });
  }

  for (let i = 0; i < kept; i += 1) {
    const kid = order[i];
    if (kid === undefined) continue;
    const cell = ctx.cells[base + i];
    if (cell === undefined) continue;
    descend(ctx, kid, base + i, childDepth, cell.x, cell.y, cell.w, cell.h, cell.branch, 0n);
  }
}

/**
 * How much one side of a slot edge is eaten by the gap.
 *
 * ⚠️ NEVER MORE THAN A QUARTER OF THE SLOT PER SIDE, so at least half of every
 * slot edge survives. The obvious rule — take `gap / 2` a side and clamp at zero
 * — annihilates exactly the tiles the honesty floor is about: a slot 124 x 4 px
 * came out 120 x 0, a tile carrying real bytes that no hit test could ever
 * match. Below `2 * gap` the separation degrades smoothly instead, which is the
 * right trade at that size: a 2 px tile with 1 px of air around it is visible,
 * and a 0 px tile with 4 px of air is not.
 */
function deflateInset(slotEdge: number, gap: number): number {
  return Math.min(gap / 2, slotEdge / 4);
}

/**
 * The DRAWN edge a slot edge of this length comes out at, once the gap is taken.
 *
 * ⚠️ THE ONE SPELLING OF THE DEFLATION, AND IT EXISTS BECAUSE A RULE ABOUT DRAWN
 * PIXELS HAS TO BE ABLE TO ASK. `pushDeflated` used to be the only place the
 * arithmetic lived, which was fine while nothing but the emit path cared — and
 * stopped being fine the moment the short-edge rule needed to test a tile that
 * had not been emitted yet. AGENTS.md gotcha 14 is what a second copy costs:
 * a floor tested on the SLOT is not a floor on the drawn tile, the tile comes
 * out *nearly* right, and nothing on screen says which of the two numbers a
 * given constant meant.
 *
 * Monotone non-decreasing and continuous in `slotEdge`: `slotEdge / 2` below
 * `2 * gap`, `slotEdge - gap` above it, and they agree at the join. That is what
 * lets `slotEdgeForDrawn` invert it exactly.
 */
function deflatedEdge(slotEdge: number, gap: number): number {
  return Math.max(0, slotEdge - 2 * deflateInset(slotEdge, gap));
}

/**
 * The exact inverse of `deflatedEdge`: the smallest slot edge that still draws
 * at least `drawn` px.
 *
 * Both branches of the deflation, solved: above `2 * gap` the slot loses a whole
 * `gap`, so `drawn + gap`; below it the slot loses half of itself, so `2 * drawn`
 * — and which branch applies is decided by whether `drawn` reaches `gap`. At the
 * shipped 40 px against a 2 px gap it is 42.
 */
function slotEdgeForDrawn(drawn: number, gap: number): number {
  return drawn >= gap ? drawn + gap : drawn * 2;
}

/**
 * Take a squarified slot, shrink it by half a gap on every side, and emit it.
 *
 * Half a gap per side rather than a whole gap on two sides, so the space between
 * two siblings is exactly `gap` and the space between a tile and its parent's
 * inner edge is half of one — the parent's padding supplies the rest.
 */
function pushDeflated(ctx: Ctx, slots: Float64Array, item: number, gap: number, cell: Mutable<Cell>): void {
  const sx = slots[item * 4] ?? 0;
  const sy = slots[item * 4 + 1] ?? 0;
  const sw = slots[item * 4 + 2] ?? 0;
  const sh = slots[item * 4 + 3] ?? 0;
  cell.x = sx + deflateInset(sw, gap);
  cell.y = sy + deflateInset(sh, gap);
  cell.w = deflatedEdge(sw, gap);
  cell.h = deflatedEdge(sh, gap);
  ctx.cells.push(cell);
}

/**
 * The worst aspect ratio in a row of areas summing to `sum`, laid along an edge
 * of length `short`.
 *
 * Bruls, Huizing and van Wijk's `worst`: the row's thickness is `sum / short`,
 * so the largest member is `short^2 * max / sum^2` times as long as it is thick
 * and the smallest is `sum^2 / (short^2 * min)`. `Infinity` for a degenerate row
 * means "adding this made it worse", which is the answer that ends the row.
 */
function worstAspect(sum: number, min: number, max: number, short: number): number {
  if (!(sum > 0) || !(short > 0) || !(min > 0)) return Infinity;
  const s2 = sum * sum;
  const w2 = short * short;
  const a = (w2 * max) / s2;
  const b = s2 / (w2 * min);
  return a > b ? a : b;
}

/**
 * Squarified layout of `n` areas into a rect, writing `x, y, w, h` per item into
 * `out`.
 *
 * The row is grown while the worst aspect ratio does not get worse, then laid
 * along the SHORTER edge of what remains — which is the whole of the algorithm.
 * The last item of every row is closed against the band's far edge rather than
 * accumulated to, so a row of four hundred divisions cannot drift a pixel away
 * from its parent's boundary.
 *
 * ⚠️ EXPORTED FOR ONE IN-PACKAGE CALLER AND NOT FOR THE BARREL. `layout/
 * provisional.ts` lays the scan's preview out with the same algorithm, and the
 * alternative was a second copy of a published paper in the same package —
 * where a row-breaking fix would land in one of them. It takes no signature
 * change to share, so it is shared. It is NOT re-exported from `src/index.ts`:
 * outside this directory the layouts are the surface, not their geometry.
 */
export function squarify(areas: Float64Array, n: number, rx: number, ry: number, rw: number, rh: number, out: Float64Array): void {
  let x = rx;
  let y = ry;
  let w = rw;
  let h = rh;
  let i = 0;

  while (i < n) {
    if (!(w > 0) || !(h > 0)) {
      // Nothing left to divide. The remaining items are still EMITTED, at no
      // area, because a tile too small to draw is still bytes.
      for (; i < n; i += 1) {
        out[i * 4] = x;
        out[i * 4 + 1] = y;
        out[i * 4 + 2] = 0;
        out[i * 4 + 3] = 0;
      }
      return;
    }

    const short = w < h ? w : h;
    let sum = 0;
    let min = Infinity;
    let max = 0;
    let best = Infinity;
    let j = i;
    while (j < n) {
      const a = areas[j] ?? 0;
      const nextSum = sum + a;
      const nextMin = a < min ? a : min;
      const nextMax = a > max ? a : max;
      const nextWorst = worstAspect(nextSum, nextMin, nextMax, short);
      if (j > i && nextWorst > best) break;
      sum = nextSum;
      min = nextMin;
      max = nextMax;
      best = nextWorst;
      j += 1;
    }

    const thickness = sum > 0 ? sum / short : 0;
    if (w < h) {
      // The shorter edge is horizontal, so the row is a band across the top.
      const bh = thickness > h ? h : thickness;
      let cx = x;
      for (let k = i; k < j; k += 1) {
        const a = areas[k] ?? 0;
        const cw = k === j - 1 ? x + w - cx : sum > 0 ? (w * a) / sum : 0;
        out[k * 4] = cx;
        out[k * 4 + 1] = y;
        out[k * 4 + 2] = cw > 0 ? cw : 0;
        out[k * 4 + 3] = bh;
        cx += cw > 0 ? cw : 0;
      }
      y += bh;
      h -= bh;
    } else {
      const bw = thickness > w ? w : thickness;
      let cy = y;
      for (let k = i; k < j; k += 1) {
        const a = areas[k] ?? 0;
        const ch = k === j - 1 ? y + h - cy : sum > 0 ? (h * a) / sum : 0;
        out[k * 4] = x;
        out[k * 4 + 1] = cy;
        out[k * 4 + 2] = bw;
        out[k * 4 + 3] = ch > 0 ? ch : 0;
        cy += ch > 0 ? ch : 0;
      }
      x += bw;
      w -= bw;
    }

    i = j;
  }
}

/**
 * Depth-first emission order to depth-major order.
 *
 * Depth-first, and emitting a parent's whole set of tiles before recursing into
 * any of them, already visits each depth's cells in the order the hit test needs
 * — a parent's children are consecutive, and parents appear in the same relative
 * order as their children's blocks. So bucketing by depth is enough and no sort
 * is needed; `parentCell` is remapped because the indices move.
 */
function regroupByDepth(emitted: ReadonlyArray<Mutable<Cell>>, maxDepth: number): TreemapLayout {
  const depthCount = maxDepth + 1;
  const counts = new Uint32Array(depthCount);
  for (const cell of emitted) counts[cell.depth] = (counts[cell.depth] ?? 0) + 1;

  const depthOffsets = new Uint32Array(depthCount + 1);
  for (let d = 0; d < depthCount; d += 1) depthOffsets[d + 1] = (depthOffsets[d] ?? 0) + (counts[d] ?? 0);

  const cursors = new Uint32Array(depthCount);
  for (let d = 0; d < depthCount; d += 1) cursors[d] = depthOffsets[d] ?? 0;

  const remap = new Int32Array(emitted.length);
  const cells = new Array<Mutable<Cell>>(emitted.length);
  for (let i = 0; i < emitted.length; i += 1) {
    const cell = emitted[i] as Mutable<Cell>;
    const at = cursors[cell.depth] ?? 0;
    cursors[cell.depth] = at + 1;
    cells[at] = cell;
    remap[i] = at;
  }
  for (const cell of cells) {
    if (cell.parentCell >= 0) cell.parentCell = remap[cell.parentCell] ?? -1;
  }

  return { cells: cells as Cell[], depthOffsets };
}
