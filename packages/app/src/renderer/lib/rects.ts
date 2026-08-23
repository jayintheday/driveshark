/**
 * lib/rects.ts — the treemap's drawing primitives: the rounded tile, the label's
 * ink decision, the alpha composite, the hatch, and the canvas plumbing every
 * view of this kind needs.
 *
 * Everything here is either PURE or takes its drawing surface as a parameter,
 * which is what makes it testable without a browser, and the reason is that a
 * geometry decision that can only be checked by looking at a screen is a
 * decision nobody checks. No `document` access happens at module scope.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE GEOMETRY HERE IS NOT THE HIT TEST'S GEOMETRY, AND THAT IS WHAT    │
 * │  SEPARATES IT FROM THE SUNBURST'S `lib/canvas.ts`, NOW DELETED.          │
 * │                                                                          │
 * │  The sunburst computed its rings in the renderer and had to keep that     │
 * │  arithmetic identical to the engine's. A treemap does not: the ENGINE     │
 * │  lays the rects, they ride the wire as pixels, and `hitTestTreemap` reads │
 * │  the same numbers the paint loop reads. So nothing in this file may       │
 * │  MOVE a tile — the radius rounds its corners, the label sits inside the   │
 * │  header the layout already reserved, and the hatch is a fill. A primitive │
 * │  here that adjusted a rect would put the tile you click somewhere other   │
 * │  than the tile you were pointing at, with no second copy of the           │
 * │  arithmetic to compare it against.                                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

/**
 * The subset of `CanvasRenderingContext2D` a rounded-rect builder needs.
 *
 * Declared rather than reached for so `roundedRectPath` can be exercised
 * against a recorder in a test process with no DOM. `arcTo` rather than
 * `roundRect`: the latter is a single call and would make this file two lines,
 * but it cannot be checked without a real canvas, and the corner radius is
 * exactly the kind of thing that is easy to get wrong by eye at 4px.
 */
export interface RectPathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  closePath(): void;
}

// --- the radius table, from docs/briefs/treemap-context.md -------------------

/**
 * Corner radius at depth 1.
 *
 * ⚠️ 4 RATHER THAN 5, AND THE SHALLOW BAND NARROWED TO DEPTH 1 ALONE, BECAUSE
 * NESTING IS NOW DRAWN AS A STROKE. A 1px inset hairline follows the corner it
 * is drawn inside, and the bigger that corner is the more of the seam curves
 * away from the straight edge it is supposed to be reading as. The design
 * review's numbers: 4 at the outermost level, 3 below it, and the two only one
 * step apart so the radius is not a second, competing depth signal.
 */
export const TILE_RADIUS_SHALLOW = 4;
/** Corner radius at depth 2 and deeper. */
export const TILE_RADIUS_DEEP = 3;
/**
 * Below this height a tile has square corners.
 *
 * ⚠️ NOT A TASTE RULE. A radius on a 9px-tall tile consumes more than half its
 * height at both ends, so the straight section between the corners disappears
 * and the tile reads as a lozenge — a shape that no longer looks like it tiles
 * with its siblings. Below the cutoff the corners are worth nothing and cost
 * two arcs each.
 *
 * ⚠️ 14 RATHER THAN 12 SINCE THE DESIGN-REVIEW PASS, AND IT IS THE STROKE THAT
 * MOVED IT. The nesting hairline is drawn inset by half its width, so its own
 * corner radius is `r - 0.5` — a rounded corner that survives on the FILL can
 * be degenerate on the seam laid inside it. Raising the cutoff two pixels puts
 * the whole band where both are honest. The styles layer carries the same
 * number as `--tm-radius-min-h`, and the source-text test pins the two together.
 */
export const TILE_RADIUS_MIN_HEIGHT = 14;

/**
 * The corner radius for a tile at this depth and height.
 *
 * Height only, deliberately: a tile is folded away long before it is narrow
 * enough for the radius to matter horizontally (the engine's area floor
 * guarantees a short edge of `minTilePx`), and `roundedRectPath` clamps against
 * the width anyway. Taking both here would be a second clamp in a second place.
 */
export function radiusForDepth(depth: number, h: number): number {
  if (!(h >= TILE_RADIUS_MIN_HEIGHT)) return 0;
  return depth <= 1 ? TILE_RADIUS_SHALLOW : TILE_RADIUS_DEEP;
}

/**
 * Add a rounded rectangle to the current path.
 *
 * ⚠️ IT DOES NOT CALL `beginPath`, for the same reason `annulusSector` does not:
 * the base layer wants one path per tile (begin, fill, maybe stroke) and the
 * overlay wants several outlines in one path. A builder that began its own path
 * could only do the first.
 *
 * ⚠️ AND `r === 0` TAKES THE STRAIGHT ROUTE RATHER THAN CALLING `arcTo` WITH A
 * ZERO RADIUS. The two produce the same pixels, but a treemap of a real volume
 * is mostly tiles under 12px tall — the majority path is the square one, and it
 * is four `lineTo`s instead of four arcs each of which the rasteriser has to
 * discover is degenerate.
 *
 * A zero-or-negative rect adds nothing. Conservation emits tiles at zero area
 * whenever the bytes are real and the room is not, and `arcTo` on a degenerate
 * rect is undefined enough between engines to be worth refusing outright.
 */
export function roundedRectPath(
  path: RectPathSink,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  if (!(w > 0) || !(h > 0)) return;

  // Clamped to half the SHORT edge: a radius larger than that makes the two
  // corners on one side overlap, which `arcTo` resolves by drawing something
  // nobody designed.
  const limit = (w < h ? w : h) / 2;
  const radius = r > 0 ? (r < limit ? r : limit) : 0;

  if (radius === 0) {
    path.moveTo(x, y);
    path.lineTo(x + w, y);
    path.lineTo(x + w, y + h);
    path.lineTo(x, y + h);
    path.closePath();
    return;
  }

  path.moveTo(x + radius, y);
  path.arcTo(x + w, y, x + w, y + h, radius);
  path.arcTo(x + w, y + h, x, y + h, radius);
  path.arcTo(x, y + h, x, y, radius);
  path.arcTo(x, y, x + w, y, radius);
  path.closePath();
}

// --- the check mark ----------------------------------------------------------

/**
 * The subset of a canvas context a two-segment polyline needs.
 *
 * Separate from `RectPathSink` because a check is straight lines and nothing
 * else: declaring only what it uses is what lets the shape be recorded and
 * asserted in a test process with no DOM, the same trick `RectPathSink` plays.
 */
export interface LinePathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
}

/**
 * The check's three points, as fractions of the chip's side.
 *
 * ⚠️ A VECTOR, NEVER A GLYPH, AND THAT IS A RULE RATHER THAN A PREFERENCE.
 * `fillText('✓')` would put a typographic character on the map — its
 * metrics, its baseline and its very presence decided by whichever font the
 * system resolved, at a size nobody chose, in a product whose one absolute
 * house rule is that no user-facing surface carries an emoji or a decorative
 * glyph. Two line segments are the same mark, drawn at the size the chip is,
 * identical on every machine.
 *
 * The elbow sits below the midline and the long arm rises past it, which is
 * what makes a check read as a check rather than as a tick-shaped `v`.
 */
export const CHECK_POINTS: readonly number[] = [0.26, 0.52, 0.43, 0.69, 0.75, 0.32];

/**
 * How thick the check is drawn, as a fraction of the chip's side.
 *
 * 2px on the 16px chip the geometry tokens specify. Proportional rather than
 * fixed so a retuned `--tm-select-chip` keeps its stroke in proportion instead
 * of turning into a hairline on a bigger chip.
 */
export const CHECK_LINE_RATIO = 0.125;

/** The check's stroke width for a chip of this side. Never below a device-visible 1px. */
export function checkLineWidth(chip: number): number {
  const width = chip * CHECK_LINE_RATIO;
  return width > 1 ? width : 1;
}

/**
 * Add a check mark to the current path, inside the square at `x, y, size`.
 *
 * ⚠️ IT DOES NOT CALL `beginPath`, for `roundedRectPath`'s reason: the overlay
 * builds every selected tile's check into ONE path and strokes it once, so a
 * builder that began its own path would cost a stroke per selected tile.
 *
 * A zero-or-negative side adds nothing.
 */
export function checkmarkPath(path: LinePathSink, x: number, y: number, size: number): void {
  if (!(size > 0)) return;
  path.moveTo(x + (CHECK_POINTS[0] ?? 0) * size, y + (CHECK_POINTS[1] ?? 0) * size);
  path.lineTo(x + (CHECK_POINTS[2] ?? 0) * size, y + (CHECK_POINTS[3] ?? 0) * size);
  path.lineTo(x + (CHECK_POINTS[4] ?? 0) * size, y + (CHECK_POINTS[5] ?? 0) * size);
}

// --- colour ------------------------------------------------------------------

/** One channel triple, 0–255. Returned rather than an object per call site. */
export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/**
 * Parse `#rgb`, `#rrggbb` or `#rrggbbaa` (with or without the `#`).
 *
 * ⚠️ ANY ALPHA IN THE LITERAL IS DISCARDED, AND THAT IS NOT A SHORTCUT. Every
 * caller here composites explicitly — `compositeOver` takes the alpha as an
 * argument because the Kind mode's opacity is DATA (a class's byte share), not
 * a property of the token. A parser that silently folded an alpha in would make
 * the same fill mean two different numbers depending on how it was written.
 *
 * `null` for anything else, including the `rgb()` and `color()` forms a
 * stylesheet is free to use. Callers fall back rather than guess — see
 * `contrastText`.
 */
export function parseHex(value: string): Rgb | null {
  const text = value.trim().replace(/^#/, '');
  if (!/^[0-9a-f]+$/i.test(text)) return null;

  if (text.length === 3) {
    // `slice` rather than indexing: `noUncheckedIndexedAccess` types `text[0]`
    // as `string | undefined`, and a shorthand hex is exactly where a `?? ''`
    // would read as defensive noise over a string whose length was just tested.
    const r = text.slice(0, 1);
    const g = text.slice(1, 2);
    const b = text.slice(2, 3);
    return {
      r: Number.parseInt(r + r, 16),
      g: Number.parseInt(g + g, 16),
      b: Number.parseInt(b + b, 16),
    };
  }
  if (text.length === 6 || text.length === 8) {
    return {
      r: Number.parseInt(text.slice(0, 2), 16),
      g: Number.parseInt(text.slice(2, 4), 16),
      b: Number.parseInt(text.slice(4, 6), 16),
    };
  }
  return null;
}

function toHexByte(value: number): string {
  const clamped = value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
  return clamped.toString(16).padStart(2, '0');
}

/** One channel of the sRGB → linear transfer function. */
function linearise(channel: number): number {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/**
 * `linearise` for every whole channel, built once.
 *
 * ⚠️ A TABLE RATHER THAN A CALL BECAUSE OF THE MODE CROSS-FADE, and it is not a
 * micro-optimisation: the fade re-decides every tile's label ink on every frame,
 * which is three `Math.pow`s per tile per frame over a map that can hold four
 * thousand of them. A channel is a whole number by construction — `parseHex`
 * produces integers and the fade rounds before it asks — so the table is not an
 * approximation of the function, it IS the function at every input it can be
 * given. `luminanceOfRgb` falls back to the call for anything else.
 */
const LINEAR_CHANNEL: Float64Array = (() => {
  const table = new Float64Array(256);
  for (let c = 0; c < 256; c += 1) table[c] = linearise(c);
  return table;
})();

/**
 * WCAG relative luminance from three whole channels, 0–255.
 *
 * The arithmetic `relativeLuminance` runs, split out so the mode cross-fade can
 * ask about a colour it has as three numbers without spelling it as a hex and
 * parsing it straight back. One transfer function, one set of coefficients: a
 * second copy of either is the shape Gotcha 12 is about, in arithmetic rather
 * than in a palette.
 */
export function luminanceOfRgb(r: number, g: number, b: number): number {
  const at = (c: number): number =>
    Number.isInteger(c) && c >= 0 && c <= 255 ? (LINEAR_CHANNEL[c] ?? 0) : linearise(c);
  return 0.2126 * at(r) + 0.7152 * at(g) + 0.0722 * at(b);
}

/**
 * WCAG relative luminance, 0 (black) to 1 (white).
 *
 * `null` when the colour cannot be parsed, so a caller can tell "this is dark"
 * from "I could not tell" — which is the difference between choosing an ink and
 * defaulting to one.
 */
export function relativeLuminance(hex: string): number | null {
  const rgb = parseHex(hex);
  if (rgb === null) return null;
  return luminanceOfRgb(rgb.r, rgb.g, rgb.b);
}

/** Which of the two label inks a fill takes. */
export type LabelInk = 'light' | 'dark';

/** The dark ink, `#1B1330`. The design's one label colour for a light fill. */
export const LABEL_INK_DARK = '#1B1330';
/**
 * The light ink's alpha. PURE WHITE.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ IT WAS 0.6, AND THE RULE IT WAS WRITTEN AGAINST — "white at ≥ 60%    │
 * │  alpha" — IS A FLOOR RATHER THAN A TARGET. So 1.00 is inside the rule and  │
 * │  not a break of it; what moved is that the floor stopped being the value.  │
 * │                                                                          │
 * │  THE REASON IS THAT THE ALPHAS MULTIPLY, AND FOR FOUR PASSES NOBODY        │
 * │  MEASURED THE PRODUCT. `paintLabel` sets `globalAlpha = dim × line alpha`  │
 * │  with the ink already translucent, so a size line on a light tile painted  │
 * │  at `0.6 × 0.62 = 0.372` — not at 0.62 — and failed the 3:1 floor on       │
 * │  EVERY fill in the palette, worst 1.95:1 `[verified: run 2026-08-17]`.     │
 * │  Raising the SECONDARY alpha alone needs α ≈ 0.96, at which the number is  │
 * │  97% as loud as the name and the design's "exactly one element at full     │
 * │  contrast" is gone. The name's contrast is the ceiling every other line    │
 * │  sits under, so the CEILING is what moved.                                │
 * │                                                                          │
 * │  ⚠️ IT MUST NEVER MOVE WITHOUT `CONTRAST_LUMINANCE_THRESHOLD` MOVING WITH  │
 * │  IT, IN THE SAME COMMIT. The threshold is where the two inks are equally   │
 * │  legible, and that crossover is a FUNCTION of this number. An old          │
 * │  threshold against a new ink picks the WORSE ink on every fill between the │
 * │  two crossovers — a regression each half looks innocent of.                │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const LABEL_INK_LIGHT_ALPHA = 1.0;

/**
 * The luminance at which the two inks are equally legible.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ DERIVED AND MEASURED, NOT PICKED, AND IT IS A FUNCTION OF             │
 * │  `LABEL_INK_LIGHT_ALPHA` — THE TWO ARE ONE DECISION AND MOVE TOGETHER.    │
 * │                                                                          │
 * │  Solving `contrast(light ink) = contrast(#1B1330)` over the grey axis:    │
 * │                                                                          │
 * │      pure white vs #1B1330      crossover L = 0.1992   ← this constant    │
 * │      white at 60% vs #1B1330    crossover L = 0.1371                      │
 * │                                                                          │
 * │  `[verified: run 2026-08-16 — node, WCAG relative luminance over the      │
 * │  grey axis, bisection to 1e-24]`. The second line is what shipped, and it │
 * │  was right for the ink it was solved against: white at 60% composited     │
 * │  over a fill of channel `v` is `153 + 0.4v`, a long way short of white on │
 * │  a dark tile, so its crossover sits well BELOW the pure-white one. The    │
 * │  ink is 1.00 now, so the pure-white figure is the correct one — and the   │
 * │  WRONG pairing is symmetrical: the 0.1371 figure against a pure-white ink │
 * │  picks the DARK ink on every fill between the two, which is the worse of  │
 * │  the two there by up to 1.0:1 (teal container `#2f7f78` 3.74:1 dark       │
 * │  against 4.74:1 light) `[verified: run 2026-08-18]`. ⚠️ THE EXAMPLE MOVED │
 * │  WITH THE PALETTE: it was the violet leaf `#775dd1` at 3.61 against 4.92, │
 * │  a 1.3:1 gap, and the visual-target pass's `#6b52c4` is Y 0.13146 —       │
 * │  BELOW 0.1371, so that fill is no longer in the band at all and the       │
 * │  illustration had to be re-measured rather than re-worded.                │
 * │                                                                          │
 * │  ⚠️ AND THE WORST CASE IS THE CROSSOVER ITSELF, AT 4.21:1 — UP FROM       │
 * │  3.16:1 WITH THE 60% INK. That is the floor for the whole palette by      │
 * │  construction, every fill being further from the crossover than the       │
 * │  crossover is, and it now clears WCAG AA for large text (3:1) by 40%. It  │
 * │  still does not reach AA for body text (4.5:1), which is the known-open   │
 * │  recorded in the pass notes — 564 of 627 audited surfaces clear 4.5 and   │
 * │  the shortfall is 0.29 at the worst `[verified: run 2026-08-18]` — and it │
 * │  is why the tile label is the only thing painted on a tile while the      │
 * │  inspector carries everything else.                                      │
 * │                                                                          │
 * │  ⚠️ THIS DISAGREES WITH `docs/design.md`'s SUMMARY, AND THE SUMMARY IS    │
 * │  THE APPROXIMATION. Both fills of the amber and lime hues are past the    │
 * │  crossover while both violet and both rose fills are under it, so no rule │
 * │  phrased in DEPTHS can be right. The context doc's own rule settles it:   │
 * │  "computed per fill, never hard-coded".                                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export const CONTRAST_LUMINANCE_THRESHOLD = 0.1992;

/**
 * Which ink a label on this fill should take.
 *
 * ⚠️ AN UNPARSEABLE FILL ANSWERS `'light'` RATHER THAN THROWING. The fills come
 * from custom properties, and a token retuned into `rgb()` or `color()` would
 * otherwise take down a paint loop. Light is the safe default because every
 * surface in this app is dark: a light label on a light tile is a legibility
 * bug somebody can see, and an exception inside `requestAnimationFrame` is a
 * blank window nobody can explain.
 */
export function contrastText(fillHex: string): LabelInk {
  const luminance = relativeLuminance(fillHex);
  if (luminance === null) return 'light';
  return inkForLuminance(luminance);
}

/**
 * The same decision, for a caller that already has the luminance.
 *
 * ⚠️ IT EXISTS SO THE MODE CROSS-FADE CANNOT DISAGREE WITH `contrastText`. A
 * fade re-picks every tile's ink per frame from three interpolated channels; the
 * obvious wiring — comparing against `CONTRAST_LUMINANCE_THRESHOLD` at the call
 * site — is a second copy of the comparison, and a second copy of a threshold is
 * how a mid-flight frame ends up choosing a different ink from the frame it
 * lands on. One predicate, two entry points.
 */
export function inkForLuminance(luminance: number): LabelInk {
  return luminance >= CONTRAST_LUMINANCE_THRESHOLD ? 'dark' : 'light';
}

/**
 * `#rrggbb` from three channels, rounded and clamped.
 *
 * The output half of `compositeOver`, split out for the same reason
 * `luminanceOfRgb` is: the cross-fade holds its colours as numbers and would
 * otherwise have to route them through a composite it is not doing.
 */
export function hexOfRgb(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

/**
 * `fg` at `alpha` over `bg`, as an opaque `#rrggbb`.
 *
 * ⚠️ COMPOSITED INTO A SOLID RATHER THAN LEFT AS AN `rgb(... / a)` STRING, AND
 * THE REASON IS THE LABEL. The Kind mode paints a class's colour at the class's
 * byte share, so the tile's ACTUAL colour is the composite — and `contrastText`
 * has to be asked about the colour the label will sit on, not about the
 * translucent colour that was requested. A translucent fill string would also
 * composite over whatever the tile beneath it happened to be, which on a
 * treemap is the parent, not the canvas.
 *
 * Either colour unparseable answers `fg` unchanged: the fill is then wrong in a
 * way that is visible, rather than absent in a way that is not.
 */
export function compositeOver(fg: string, alpha: number, bg: string): string {
  const front = parseHex(fg);
  const back = parseHex(bg);
  if (front === null || back === null) return fg;

  const a = alpha > 0 ? (alpha < 1 ? alpha : 1) : 0;
  const mix = (f: number, b: number): number => b + (f - b) * a;
  return `#${toHexByte(mix(front.r, back.r))}${toHexByte(mix(front.g, back.g))}${toHexByte(
    mix(front.b, back.b),
  )}`;
}

/**
 * The same colour at an alpha, as a CSS string.
 *
 * The space-separated `rgb(r g b / a)` form rather than `rgba(...)`: it is what
 * the stylesheet uses, so a colour that appears in both places is spelled the
 * same way in both. An unparseable input is returned unchanged.
 */
export function withAlpha(hex: string, alpha: number): string {
  const rgb = parseHex(hex);
  if (rgb === null) return hex;
  const a = alpha > 0 ? (alpha < 1 ? alpha : 1) : 0;
  return `rgb(${rgb.r} ${rgb.g} ${rgb.b} / ${Math.round(a * 1000) / 1000})`;
}

// --- the hatch ---------------------------------------------------------------

/**
 * The hatch's four tokens, parsed.
 *
 * Two colours where the sunburst's `HatchSpec` had one: the treemap's hidden
 * tile is not a hatch OVER a fill, it IS the hatch — `--tm-hatch-a` lines over
 * a `--tm-hatch-b` ground, `#262219`/`#201D18` at 135° with a 1px dashed
 * `#5A534A` rim. The dashed edge is stroked by the caller, because it follows
 * the tile's rounded path and a pattern cannot.
 *
 * ⚠️ THE THREE HEXES ABOVE ARE ILLUSTRATIVE, NOT AUTHORITATIVE, and they have
 * been revalued twice — cool `#191B21`/`#141519`/`#4A4D57` under the treemap
 * revision, warm again since the suite-style pass. NOTHING IN THIS FILE READS
 * THEM: the values arrive from `readTreemapPalette`, which reads the tokens.
 * They are quoted so the shape of the thing is readable here, and they are
 * quoted in a comment precisely so that being wrong costs a reader a moment
 * rather than costing the map a colour. The two hatch stripes are `--surface-2`
 * and `--surface-1` BY CONSTRUCTION, so they move with the ramp for free; the
 * rim is its own decision and does not.
 *
 * ⚠️ THE ANGLE MOVED 45° -> 135° AND THE STRIPE 2px -> 6px WITH THE STYLE
 * REFERENCE; the width is the token, the angle is `hatchStripeLines`. The old
 * spelling of this sentence — "the context doc's 45 degree …" — described a
 * document rather than the code, which is how it survived the change.
 */
export interface TreemapHatchSpec {
  /** `--tm-hatch-a`. The diagonal lines. */
  readonly line: string;
  /** `--tm-hatch-b`. The ground under them, and the tile's base fill. */
  readonly ground: string;
  /** Stroke width, perpendicular to the lines. */
  readonly width: number;
  /** Clear space between lines, perpendicular. */
  readonly gap: number;
}

/**
 * The side of the square tile a diagonal hatch repeats on, in DEVICE pixels.
 *
 * ⚠️ THE √2 IS THE WHOLE POINT AND IT IS EASY TO LEAVE OUT. The tokens describe
 * the hatch the way a person sees it: a 6px line with a 6px gap, both measured
 * PERPENDICULAR to the lines — a 12px period across them. A square tile carrying
 * one corner-to-corner diagonal repeats those lines at a perpendicular spacing of
 * `side / √2`, so a tile of side 12 would draw them 8.49px apart and quietly
 * ignore the tokens by 30%. The side has to be the period TIMES √2.
 *
 * Rounded to whole device pixels because a canvas cannot be a fraction of one.
 * That moves the spacing by well under a pixel and costs nothing; the tile stays
 * seamless at any integer size, because a corner-to-corner diagonal meets its
 * own continuation in the next tile whatever the side happens to be.
 *
 * (Ported verbatim from the sunburst's `lib/canvas.ts`, comment included,
 * because the reasoning is the reasoning. That file is gone now; this is the
 * only copy.)
 */
export function hatchTilePx(width: number, gap: number, dpr: number): number {
  const period = width + gap;
  const scale = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  if (!Number.isFinite(period) || period <= 0) return 2;
  return Math.max(2, Math.round(period * Math.SQRT2 * scale));
}

/**
 * The stripe segments one hatch tile draws, as `[x0, y0, x1, y1, …]`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THREE LINES, NOT ONE, AND THE OTHER TWO ARE THE CORNERS. A tile whose  │
 * │  side is the period × √2 carries ONE full stripe — its own diagonal — and  │
 * │  a triangular sliver of the NEIGHBOURING stripe at each of the two corners │
 * │  that diagonal misses. Draw only the middle line and those slivers are     │
 * │  missing from every tile, so each stripe is pinched to nothing at every    │
 * │  tile corner it crosses: a bead, not a line.                              │
 * │                                                                          │
 * │  It shipped that way and it did not show, because the sliver's legs are   │
 * │  `half-width × √2` and the half-width was 1px. THE STYLE REFERENCE'S 6px  │
 * │  STRIPE MAKES IT 4.24px, on a 17px tile — a latent defect that the width  │
 * │  change would have made visible, which is why the fix lands with it.      │
 * │                                                                          │
 * │  ⚠️ AND THE ANGLE IS 135°, WHICH IS `/` AND NOT `\`. CSS measures a        │
 * │  gradient's angle clockwise from "to top", so its 45deg axis points        │
 * │  up-right and lays its bands `\`, and 135deg lays them `/` — the shipped   │
 * │  hatch was the first. Every line here therefore has a CONSTANT             │
 * │  COORDINATE SUM (`x + y = c`), which is what the test asserts rather than  │
 * │  an angle in degrees nobody can measure off a path.                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Each segment overhangs the tile at both ends, so the stroke's
 * own end caps fall well outside: a line that stopped on the boundary would
 * leave a notch at every tile edge, which reads as a dotted diagonal rather than
 * a solid one. Built once per device pixel ratio with the pattern, so the array
 * costs nothing.
 */
export function hatchStripeLines(side: number): number[] {
  const s = side > 0 && Number.isFinite(side) ? side : 1;
  const out: number[] = [];
  // `c = 0` clips into the top-left corner, `c = 2s` into the bottom-right, and
  // `c = s` is the tile's own diagonal. Every endpoint is two whole sides out of
  // the box on both axes, which is what puts the caps outside the SHORTEST of
  // the three as well as the longest.
  const over = 2 * s;
  for (const c of [0, s, 2 * s]) out.push(-over, c + over, c + over, -over);
  return out;
}

/**
 * Build the two-tone diagonal hatch as a repeating pattern.
 *
 * ⚠️ BUILT ONCE PER DEVICE PIXEL RATIO, NEVER PER FRAME OR PER TILE. It is an
 * offscreen canvas and a `createPattern` call, which is far too much to do
 * inside a paint loop — and it does not need to be, because the tile depends on
 * nothing but the four tokens and the ratio.
 *
 * ⚠️ AND THE GROUND IS PAINTED INTO THE TILE RATHER THAN LEFT TRANSPARENT,
 * WHICH IS THE ONE CHANGE FROM THE SUNBURST'S VERSION. There the hatch was
 * drawn OVER an oxblood fill that carried the meaning; here the hatch IS the
 * meaning, and a transparent ground would let the parent tile show through and
 * make hidden space look like a texture applied to somebody's Photos library.
 *
 * The tile is drawn in DEVICE pixels so the lines stay crisp on a Retina
 * display, and the pattern is then scaled back down by the ratio: the target
 * context has `setTransform(dpr, …)` applied and is therefore drawing in CSS
 * pixels, so a pattern left at device scale would repeat at half size.
 */
export function createHatchPattern(
  target: CanvasRenderingContext2D,
  spec: TreemapHatchSpec,
  dpr: number,
): CanvasPattern | null {
  const scale = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  const side = hatchTilePx(spec.width, spec.gap, dpr);

  const tile = document.createElement('canvas');
  tile.width = side;
  tile.height = side;

  const tileCtx = tile.getContext('2d');
  if (tileCtx === null) return null;

  tileCtx.fillStyle = spec.ground;
  tileCtx.fillRect(0, 0, side, side);

  tileCtx.strokeStyle = spec.line;
  tileCtx.lineWidth = Math.max(1, spec.width * scale);
  // Three segments at 135°, the middle one the tile's own diagonal and the other
  // two the corner slivers the lattice would otherwise lose — see
  // `hatchStripeLines`, which owns that geometry so it can be asserted without a
  // canvas.
  const lines = hatchStripeLines(side);
  tileCtx.beginPath();
  for (let i = 0; i + 3 < lines.length; i += 4) {
    tileCtx.moveTo(lines[i] ?? 0, lines[i + 1] ?? 0);
    tileCtx.lineTo(lines[i + 2] ?? 0, lines[i + 3] ?? 0);
  }
  tileCtx.stroke();

  const pattern = target.createPattern(tile, 'repeat');
  if (pattern === null) return null;
  if (typeof DOMMatrix === 'function') {
    pattern.setTransform(new DOMMatrix([1 / scale, 0, 0, 1 / scale, 0, 0]));
  }
  return pattern;
}

// --- the fold's dot lattice --------------------------------------------------

/**
 * The side of the square tile a dot lattice repeats on, in DEVICE pixels.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ NO √2 HERE, AND THE ABSENCE IS THE POINT — IT IS `hatchTilePx`'S TRAP  │
 * │  READ FROM THE OTHER END.                                                 │
 * │                                                                          │
 * │  The hatch needs the factor because its mark is a DIAGONAL: lines that    │
 * │  repeat at a tile side of `s` sit `s / √2` apart measured perpendicular   │
 * │  to themselves, which is the spacing a person sees. A dot lattice has no  │
 * │  such foreshortening — `--tm-fold-dot-gap` is a centre-to-centre distance │
 * │  along the axes, so the tile side IS the gap, and multiplying by √2 here  │
 * │  would space the dots 41% too far apart while looking entirely plausible. │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Rounded to whole device pixels for `hatchTilePx`'s reason: a canvas cannot be
 * a fraction of one, and a lattice stays seamless at any integer side.
 */
export function dotTilePx(gap: number, dpr: number): number {
  const scale = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  if (!Number.isFinite(gap) || gap <= 0) return 2;
  return Math.max(2, Math.round(gap * scale));
}

/**
 * Build the fold's dot lattice as a repeating pattern.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE DOTS ARE WHAT MAKE THE FOLD A TEXTURE RATHER THAN A SHADE, WHICH  │
 * │  IS THE SAME ARGUMENT `createHatchPattern` MAKES ONE GROUP UP. A fill that │
 * │  is only a tone can collide with some other fill; a fill with a PATTERN in │
 * │  it cannot. `tokens.css` measures white at 10% over the tint at ΔE 8.10 —  │
 * │  a lattice at close range, no colour shift at a glance, which is the right │
 * │  ranking for a mark on tiles a reader is meant to skip past.              │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND THE GROUND IS TRANSPARENT, WHICH IS THE ONE DIFFERENCE FROM THE HATCH.
 * There the hatch IS the tile and a transparent ground would let the parent show
 * through; here the tint underneath is the fold's colour and carries the parent's
 * hue by design (`--tm-fold-alpha` composites over the parent's fill), so the
 * lattice is laid OVER it as a second fill of the same path.
 *
 * Built once per device pixel ratio, never per frame or per tile: it depends on
 * nothing but the colour, the gap and the ratio.
 *
 * @param colour `--tm-fold-dot`. Translucent by design and never parsed — it is
 *   a `fillStyle`, so the house `rgb(r g b / a)` spelling passes straight
 *   through to the canvas.
 */
export function createDotPattern(
  target: CanvasRenderingContext2D,
  colour: string,
  gap: number,
  dpr: number,
): CanvasPattern | null {
  const scale = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  const side = dotTilePx(gap, dpr);

  const tile = document.createElement('canvas');
  tile.width = side;
  tile.height = side;

  const tileCtx = tile.getContext('2d');
  if (tileCtx === null) return null;

  // One dot per lattice cell, one CSS pixel square. A round dot would need an
  // arc and antialiasing to describe a mark that is a single pixel wide at 1x —
  // the antialiasing would spread its 10% alpha over four pixels and leave a
  // smudge rather than a lattice.
  tileCtx.fillStyle = colour;
  const dot = Math.max(1, Math.round(scale));
  tileCtx.fillRect(0, 0, dot, dot);

  const pattern = target.createPattern(tile, 'repeat');
  if (pattern === null) return null;
  if (typeof DOMMatrix === 'function') {
    pattern.setTransform(new DOMMatrix([1 / scale, 0, 0, 1 / scale, 0, 0]));
  }
  return pattern;
}

// --- the canvas plumbing, inherited from the sunburst ------------------------
//
// ⚠️ THESE THREE CAME FROM `lib/canvas.ts` UNCHANGED WHEN THE CUT DELETED IT,
// AND THEY ARE NOT TREEMAP CODE — they are what any canvas view in this app
// needs: read a number out of a token, and give a canvas a backing store. They
// were never sunburst-specific, and the geometry that WAS (the ring arithmetic,
// the annulus builders, the fit) went with the file. `backingPx` rides along
// because `sizeCanvas` is written in terms of it; splitting them would put half
// of one decision in each of two files.

/**
 * Read a number out of a custom property's value.
 *
 * ⚠️ `getComputedStyle` DOES NOT RESOLVE UNREGISTERED CUSTOM PROPERTIES TO
 * PIXELS. Nothing in this app calls `CSS.registerProperty`, so what comes back
 * is the author's literal token text — `'74px'`, `'7'`, `'46%'` — and not a
 * computed length. That is why this reads the leading number itself instead of
 * trusting a computed value that does not exist.
 *
 * The unit is checked rather than ignored. `parseFloat('4rem')` is `4`, so a
 * token that was retuned into a relative unit would silently produce a map a
 * twentieth of its intended size — a visual bug with no error attached to it.
 * An unexpected unit takes the fallback, which is at least a map.
 *
 * @param unit The unit this token is required to carry. `''` means unitless.
 */
export function cssNumber(
  value: string,
  fallback: number,
  unit: '' | 'px' | '%' | 'ms' = '',
): number {
  const text = value.trim();
  if (text === '') return fallback;

  // The number and whatever follows it are split by the pattern rather than by
  // slicing at the parsed value's string length — those two disagree for `'.5'`
  // and `'1e2'`, which is the kind of difference that survives every test
  // written with round numbers in it.
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(.*)$/i.exec(text);
  if (match === null) return fallback;

  const parsed = Number.parseFloat(match[1] ?? '');
  if (!Number.isFinite(parsed)) return fallback;
  if ((match[2] ?? '').trim().toLowerCase() !== unit) return fallback;

  return parsed;
}

/**
 * The backing-store size for a CSS pixel measurement at this device pixel ratio.
 *
 * Rounded rather than floored: at a fractional DPR (a scaled external display
 * reports 1.5, 2.25 and stranger) flooring throws away up to a device pixel of
 * the canvas, which shows up as a hairline of unpainted well down one edge.
 * Never below 1 — a zero-width canvas throws on `getContext` in some engines and
 * silently paints nothing in the rest.
 */
export function backingPx(cssPx: number, dpr: number): number {
  if (!Number.isFinite(cssPx) || !Number.isFinite(dpr)) return 1;
  return Math.max(1, Math.round(cssPx * dpr));
}

/**
 * Give a canvas a backing store for this size and ratio, and return its context
 * already transformed so everything after it can be drawn in CSS pixels.
 *
 * ⚠️ SETTING `width` OR `height` RESETS THE ENTIRE CONTEXT STATE, including the
 * transform — so the `setTransform` has to come after them, every time, and a
 * resize cannot be optimised into "just change the style". That reset is also
 * why this returns the context rather than letting a caller hold one across a
 * resize: a context captured before a resize is still valid, but any transform
 * the caller believed it had is gone.
 *
 * `setTransform` rather than `scale`, because `scale` compounds: called twice
 * without a reset it silently squares the ratio, which looks like a map drawn
 * at four times the intended size for reasons nobody can find.
 */
export function sizeCanvas(
  canvas: HTMLCanvasElement,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
): CanvasRenderingContext2D | null {
  canvas.width = backingPx(cssWidth, dpr);
  canvas.height = backingPx(cssHeight, dpr);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;

  const ctx = canvas.getContext('2d');
  if (ctx === null) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}
