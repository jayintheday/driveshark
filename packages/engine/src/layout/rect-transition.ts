/**
 * layout/rect-transition.ts — the zoom morph, for rectangles.
 *
 * Clicking a tile makes it the new root: its rect tweens out to fill the
 * canvas, everything that survives the re-root travels with it, everything left
 * behind fades, and everything the deeper view reveals fades in. This is the
 * treemap's version of `layout/transition.ts`, and it is a PORT of that file's
 * pairing model rather than a fresh design — the identity rule, the fold
 * collision and the exhaustive partition are the same problem in a different
 * coordinate system.
 *
 * ⚠️ MATCHING IS BY ARENA INDEX, AND ONLY WITHIN ONE SNAPSHOT. The format
 * stores no inodes, so the arena index is the only identity a cell has — and it
 * is exactly the identity a re-root needs, since re-rooting draws the same tree
 * from a different origin. It is NOT stable across snapshots: a rescan
 * renumbers everything, so a rescan REPLACES the map rather than morphing into
 * it. That is correct; between two scans the tree genuinely changed.
 *
 * ⚠️ WHAT THE SUNBURST GOT WRONG HERE, AND WHY IT CANNOT RECUR: angles were
 * once interpolated the "short way round" as if they were hues, and 66 of 177
 * matched arcs finished somewhere other than their target at `t = 1`
 * (`transition.ts:164-187` carries the full note). Rectangles have no wheel and
 * no seam, so the shortest-path temptation does not exist — but LANDING is
 * still the one property a transition cannot get wrong, and floating-point
 * `a + (b - a) * 1` is not exactly `b`. See `lerp` below: the endpoints are
 * short-circuited, and the tests assert exact equality rather than closeness.
 *
 * Allocation: this runs once per animation frame during a zoom, not on the
 * hover path. The contract's return type is an array of objects, so the
 * house "per-frame code allocates nothing" rule cannot apply to it and does not
 * — the rule's real subject is the hover sweep, which never comes through here.
 */

/**
 * The shape this module reads off a laid-out cell.
 *
 * ⚠️ DELIBERATELY STRUCTURAL, AND DELIBERATELY A SUBSET. `layout/treemap.ts`'s
 * `Cell` is written by a concurrently running agent, so importing it would put
 * two agents in one dependency edge for no gain: a transition needs a rect, an
 * identity and the two fields the renderer paints with, and nothing else. A
 * `Cell` satisfies this interface structurally — it carries `size`,
 * `parentCell`, `foldedCount` and `foldedBytes` besides, which a morph has no
 * use for. Nothing here needs to change when the barrel reconciles the two.
 */
export interface TransitionCell {
  /** Arena index. For a `'smaller'` or `'hidden'` cell this is the PARENT's id — see `keyOf`. */
  readonly nodeId: number;
  /** 0 is the root cell (the full viewport); the renderer paints from depth 1. */
  readonly depth: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly kind: 'node' | 'smaller' | 'hidden';
  /** Palette index 0..4, `-1` for the root and for synthetic cells. */
  readonly branch: number;
}

/**
 * The zoom's duration, from the design spec's motion table:
 * 320ms `cubic-bezier(.22,.61,.36,1)`.
 *
 * Unlike the sunburst's `DEFAULT_TRANSITION_MS` — a research figure that was a
 * guess to tune — this one is specified, so it is a value to honour rather than
 * a starting point.
 */
export const DEFAULT_ZOOM_MS = 320;

/** A matched pair, and the two unmatched sets. The partition is exhaustive. */
export interface CellPairing {
  readonly both: ReadonlyArray<{ readonly from: TransitionCell; readonly to: TransitionCell }>;
  /** In the old layout only: holds its rect and fades out. */
  readonly exiting: readonly TransitionCell[];
  /** In the new layout only: holds its rect and fades in. */
  readonly entering: readonly TransitionCell[];
}

/** A cell mid-morph. Rect in CSS px, `alpha` 0 to 1. */
export interface InterpolatedCell {
  readonly nodeId: number;
  readonly kind: TransitionCell['kind'];
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly branch: number;
  readonly depth: number;
  /** 0 to 1. */
  readonly alpha: number;
}

/**
 * Key a cell for matching.
 *
 * `kind` is part of it because a `'smaller'` cell carries its PARENT's node id —
 * a fold is synthetic and has none of its own — and so does `'hidden'`. Without
 * the kind, a directory's own tile and the fold tile inside it share a key, and
 * the morph slides one into the other. Same rationale, same bug, same guard as
 * the sunburst's `keyOf`.
 */
function keyOf(cell: TransitionCell): string {
  return `${cell.kind}:${cell.nodeId}`;
}

/** Pair two layouts' cells by identity. */
export function matchCells(from: readonly TransitionCell[], to: readonly TransitionCell[]): CellPairing {
  const byKey = new Map<string, TransitionCell>();
  for (const cell of from) byKey.set(keyOf(cell), cell);

  const both: Array<{ from: TransitionCell; to: TransitionCell }> = [];
  const entering: TransitionCell[] = [];
  const matched = new Set<string>();

  for (const cell of to) {
    const key = keyOf(cell);
    const previous = byKey.get(key);
    if (previous === undefined) {
      entering.push(cell);
    } else {
      both.push({ from: previous, to: cell });
      matched.add(key);
    }
  }

  const exiting: TransitionCell[] = [];
  for (const cell of from) {
    if (!matched.has(keyOf(cell))) exiting.push(cell);
  }

  return { both, exiting, entering };
}

/**
 * A plain lerp, with the endpoints short-circuited.
 *
 * ⚠️ THE SHORT CIRCUIT IS NOT AN OPTIMISATION. `a + (b - a) * 1` is not `b` in
 * binary floating point. With `a = 1/3` and `b = 6/7` it is
 * `0.857142857142857` against a `b` of `0.8571428571428571` — one ulp short
 * [verified: run] — and a search over random rects in a 1200px viewport finds
 * a mismatch within a few dozen tries. So a morph written the obvious way
 * lands a fraction of a pixel off its target on a good share of cells, every
 * time, and the frame after the animation ends jumps. Landing exactly is the
 * property the sunburst's angle bug cost a commit to learn, and here it is
 * cheap to guarantee.
 */
function lerp(a: number, b: number, t: number): number {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return a + (b - a) * t;
}

/** Exiting cells are gone by 40% of the way through, so the new view is not painted through them. */
const EXIT_FADE = 0.4;
/** Entering cells appear over the last 40%, once the travelling cells have most of the way arrived. */
const ENTER_FADE = 0.4;

function fadeOut(t: number): number {
  if (t <= 0) return 1;
  if (t >= EXIT_FADE) return 0;
  return 1 - t / EXIT_FADE;
}

function fadeIn(t: number): number {
  const start = 1 - ENTER_FADE;
  if (t >= 1) return 1;
  if (t <= start) return 0;
  return (t - start) / ENTER_FADE;
}

/**
 * The frame at `t`, where `t` runs 0 to 1 and is clamped rather than
 * extrapolated.
 *
 * `t` is expected ALREADY EASED —
 * `interpolateCells(pairing, cubicBezier(0.22, 0.61, 0.36, 1)(elapsed / DEFAULT_ZOOM_MS))`.
 * Keeping the easing out means a caller can drive this from a scrubber, a test
 * or a reduced-motion instant cut without the function having an opinion.
 *
 * Order is painter's order and the reason is nesting: the three groups arrive
 * depth-major individually, because `TreemapLayout.cells` is depth-major and
 * each group preserves the order it was read in. Exiting first puts the
 * departing view underneath, entering last puts the revealed children on top of
 * the travelling parents they belong to.
 */
export function interpolateCells(pairing: CellPairing, t: number): InterpolatedCell[] {
  const clamped = t > 0 ? (t < 1 ? t : 1) : 0;
  const out: InterpolatedCell[] = [];

  for (const cell of pairing.exiting) {
    out.push({
      nodeId: cell.nodeId,
      kind: cell.kind,
      x: cell.x,
      y: cell.y,
      w: cell.w,
      h: cell.h,
      branch: cell.branch,
      depth: cell.depth,
      alpha: fadeOut(clamped),
    });
  }

  for (const pair of pairing.both) {
    out.push({
      // ⚠️ Identity from `to`, not `from`. They agree on `nodeId` and `kind` by
      // construction, but `branch` and `depth` are properties of the layout the
      // cell is landing in, and it is the destination the frame is heading for.
      nodeId: pair.to.nodeId,
      kind: pair.to.kind,
      x: lerp(pair.from.x, pair.to.x, clamped),
      y: lerp(pair.from.y, pair.to.y, clamped),
      w: lerp(pair.from.w, pair.to.w, clamped),
      h: lerp(pair.from.h, pair.to.h, clamped),
      branch: pair.to.branch,
      depth: pair.to.depth,
      alpha: 1,
    });
  }

  for (const cell of pairing.entering) {
    out.push({
      nodeId: cell.nodeId,
      kind: cell.kind,
      x: cell.x,
      y: cell.y,
      w: cell.w,
      h: cell.h,
      branch: cell.branch,
      depth: cell.depth,
      alpha: fadeIn(clamped),
    });
  }

  return out;
}

/** How close `solveCurveX` has to get before it stops. Well below a pixel at any plausible duration. */
const BEZIER_EPSILON = 1e-7;
/** Newton-Raphson attempts before falling back. WebKit's number, and it converges in two or three for a monotone curve. */
const NEWTON_ITERATIONS = 8;
/** Bisection steps. A double's mantissa runs out long before this, so the cap only bounds a pathological curve. */
const BISECTION_ITERATIONS = 64;

function clampUnit(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}

/**
 * The CSS `cubic-bezier()` timing function, as a function of `t`.
 *
 * A CSS timing function is a unit cubic Bezier with endpoints pinned at (0,0)
 * and (1,1), evaluated as "the y at the point whose x is t" — which is NOT the
 * same as evaluating the curve at parameter t, because x is itself a cubic in
 * the parameter. So every call inverts x first (Newton-Raphson, bisection when
 * the derivative is too flat to trust) and then samples y. This is the WebKit
 * `UnitBezier` algorithm, and it is reproduced rather than approximated because
 * the design spec names a CSS curve — `cubic-bezier(.22,.61,.36,1)` — and a
 * canvas animation that merely looks similar would drift out of step with every
 * CSS transition on the same screen.
 *
 * ⚠️ THE X CONTROL POINTS ARE CLAMPED TO [0,1], the y ones are not. That is the
 * CSS rule and it is not symmetric on purpose: x outside the unit interval
 * makes the curve non-monotone in x, so "the y where x is t" stops being a
 * function at all; y outside it is the ordinary overshoot of a springy easing.
 *
 * `f(0)` is exactly 0 and `f(1)` is exactly 1, by short circuit — see `lerp`
 * for why an inverse-then-sample round trip cannot be trusted to land. `t`
 * outside 0..1 is clamped, and `NaN` reads as 0.
 */
export function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number): (t: number) => number {
  const x1 = clampUnit(p1x);
  const x2 = clampUnit(p2x);

  // ⚠️ EXACT, NOT AN APPROXIMATION. When the control points sit on the diagonal
  // the x and y polynomials have identical coefficients, so y(s) === x(s) for
  // every parameter s and the timing function is exactly the identity. Both
  // `cubic-bezier(0,0,1,1)` (CSS `linear`) and `cubic-bezier(1/3,1/3,2/3,2/3)`
  // land here. Solving it numerically instead would return `t` plus an epsilon,
  // which is a linear easing that does not quite land.
  if (x1 === p1y && x2 === p2y) {
    return (t: number): number => clampUnit(t);
  }

  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;

  const sampleX = (s: number): number => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number): number => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number): number => (3 * ax * s + 2 * bx) * s + cx;

  const solveX = (x: number): number => {
    let guess = x;
    for (let i = 0; i < NEWTON_ITERATIONS; i += 1) {
      const error = sampleX(guess) - x;
      if (error < BEZIER_EPSILON && error > -BEZIER_EPSILON) return guess;
      const slope = slopeX(guess);
      // A flat derivative would send the next guess to infinity. Bisection is
      // slower and cannot fail, which is the right trade at the point where the
      // fast method has stopped being trustworthy.
      if (slope < 1e-6 && slope > -1e-6) break;
      guess -= error / slope;
    }

    let low = 0;
    let high = 1;
    guess = x;
    for (let i = 0; i < BISECTION_ITERATIONS; i += 1) {
      const value = sampleX(guess);
      const error = value - x;
      if (error < BEZIER_EPSILON && error > -BEZIER_EPSILON) return guess;
      if (error > 0) high = guess;
      else low = guess;
      const next = low + (high - low) / 2;
      // The interval has shrunk below what a double can express. Further steps
      // would loop without moving.
      if (next === guess) return guess;
      guess = next;
    }
    return guess;
  };

  return (t: number): number => {
    if (!(t > 0)) return 0;
    if (t >= 1) return 1;
    return sampleY(solveX(t));
  };
}
