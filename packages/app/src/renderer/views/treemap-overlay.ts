/**
 * views/treemap-overlay.ts — the hover outline, the selection outlines, and the
 * live marquee.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS IS THE FILE THE FLAT-HEAP CRITERION LIVES OR DIES IN.            │
 * │                                                                          │
 * │  `docs/tasks.md` P0.5 requires 60 fps and a FLAT HEAP across ten          │
 * │  continuous seconds of mouse sweep. Everything below runs inside that     │
 * │  budget, so NOTHING HERE ALLOCATES: no array methods, no object literals, │
 * │  no template strings, no closures created per frame. The ancestor chain   │
 * │  goes into a `Uint32Array` allocated once at mount, the colours arrive as │
 * │  strings the caller already built, and the paths are built straight into  │
 * │  the context.                                                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ WHY THE SELECTION OUTLINES ARE HERE AND NOT ON THE BASE CANVAS.       │
 * │                                                                          │
 * │  They look like base-layer work: the selection changes a few times a      │
 * │  minute, not sixty times a second, so painting them with the tiles would  │
 * │  cost nothing per frame. Two things say otherwise.                        │
 * │                                                                          │
 * │  FIRST, THE COST IS ON THE WRONG SIDE. A base repaint is every tile, every│
 * │  rounded path and every label — thousands of `fillText` calls on a real   │
 * │  volume. An overlay repaint is one `clearRect` and a handful of strokes.  │
 * │  Command-clicking through a dozen tiles would pay the first cost twelve   │
 * │  times to draw twelve rectangles.                                        │
 * │                                                                          │
 * │  SECOND, AND THE REASON THAT WOULD SURVIVE A FASTER MACHINE: the hover    │
 * │  outline and the selection outline can land on the SAME TILE, and which   │
 * │  one the user sees would then be decided by which canvas it was painted   │
 * │  on rather than by any line of code. Both are treatments of the same      │
 * │  kind. Keeping them in one place means their order is written down.       │
 * │                                                                          │
 * │  The base still repaints on a selection change, because the DIM is a fill │
 * │  and fills belong to the base. Outlines are not fills — see the firewall  │
 * │  in `docs/briefs/treemap-context.md` ruling 8: hover and selection land   │
 * │  on tiles as edges, never as fills.                                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import {
  checkLineWidth,
  checkmarkPath,
  radiusForDepth,
  roundedRectPath,
} from '../lib/rects.js';

/** The one field the ancestor walk reads. */
export interface CellParent {
  /** Index into the cell array of the tile one level out, or `-1` for the root. */
  readonly parentCell: number;
}

/** Everything the overlay paints from. Rects are in LAYOUT pixels; see `paint`. */
export interface CellRect extends CellParent {
  readonly depth: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The live marquee, read straight off `lib/pointer.ts`'s record. */
export interface MarqueeRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** The colours and widths the overlay strokes with, resolved from tokens by the caller. */
export interface TreemapOverlayPalette {
  /** `--tm-hover-edge`. The pointer's outline, and the keyboard cursor's. */
  readonly hoverEdge: string;
  readonly hoverEdgeWidth: number;
  /** `--tm-select-edge`. What the user has CHOSEN, which is a third cursor. */
  readonly selectEdge: string;
  readonly selectEdgeWidth: number;
  /** The select edge at 8%, as a translucent string. The marquee's wash. */
  readonly marqueeFill: string;
  readonly marqueeEdgeWidth: number;
  /** `--tm-select-chip`. The checked chip's side, in WELL pixels. */
  readonly selectChip: number;
  /** `--tm-select-chip-r`. Its corner radius. */
  readonly selectChipRadius: number;
  /** `--tm-select-chip-inset`. Its distance from the tile's top and right edges. */
  readonly selectChipInset: number;
  /**
   * `--text-on-selection`, read DIRECTLY rather than through a `--tm-*` bridge.
   *
   * ⚠️ THE FIREWALL'S THIRD CLAUSE IS ABOUT THE STYLESHEET, NOT ABOUT THIS FILE
   * (`docs/design.md`, ruling 8). Minting `--tm-select-ink: var(--text-on-selection)`
   * would add a third `--tm-*` token reaching into the role palette, which is
   * exactly the shape the rule exists to keep to two named EDGE bridges. The
   * chip is a selection mark, its ink is the role's own on-colour, and the
   * palette reader takes it from the role token where it lives.
   */
  readonly selectChipInk: string;
}

/**
 * Is this tile big enough to carry a chip?
 *
 * ⚠️ WELL PIXELS, NOT LAYOUT PIXELS. The overlay's context is transformed by the
 * device pixel ratio and everything it draws is in CSS pixels, so the caller
 * must apply `scaleX`/`scaleY` to the cell's rect BEFORE asking — a tile
 * measured in layout pixels during the few hundred milliseconds after a resize
 * is a tile measured at the wrong size, and the chip would appear on tiles it
 * does not fit and vanish from tiles it does.
 *
 * The inset is counted on BOTH edges rather than only the two the chip touches:
 * a chip that fits its own corner exactly would still sit on top of the tile's
 * label, and a tile that is exactly `chip + inset` tall has no tile left.
 */
export function chipFits(w: number, h: number, chip: number, inset: number): boolean {
  if (!(chip > 0)) return false;
  const needed = chip + inset * 2;
  return w >= needed && h >= needed;
}

/**
 * Walk a cell's ancestors into `out`, nearest first.
 *
 * `out[0]` is `index` itself and each entry after it is one level out, up to and
 * INCLUDING the root cell — which is `cells[0]`, covers the whole viewport and
 * is never painted, so the caller drops it by testing `depth`. The walk
 * terminates on `parentCell === -1`.
 *
 * ⚠️ IT IS BOUNDED BY `out.length` RATHER THAN TRUSTED TO TERMINATE, AND THE
 * REASON IS NOT PARANOIA ABOUT THE ENGINE. This array arrives over IPC as plain
 * JSON. A `parentCell` that pointed sideways or at itself — a layout bug, a
 * truncated message, a future engine change — would spin this loop forever
 * INSIDE A FRAME CALLBACK, which does not throw, does not log, and hangs the
 * renderer with the window still painted. A cap turns that into a slightly wrong
 * highlight, which is a bug someone can see and report.
 *
 * (The rule and its wording are `chart-overlay.ts`'s. The hazard is not the
 * sunburst's — it is the wire's, and the wire outlives the sunburst.)
 *
 * @returns How many entries were written. Never more than `out.length`.
 */
export function ancestorCells(
  cells: readonly CellParent[],
  index: number,
  out: Uint32Array,
): number {
  if (index < 0 || index >= cells.length || out.length === 0) return 0;

  let count = 0;
  let cursor = index;
  while (count < out.length) {
    out[count] = cursor;
    count += 1;

    const cell = cells[cursor];
    if (cell === undefined) break;

    const parent = cell.parentCell;
    // `parent === cursor` is the self-referential case, which the bound below
    // would otherwise let run to the full length of the array every frame.
    if (parent < 0 || parent >= cells.length || parent === cursor) break;
    cursor = parent;
  }
  return count;
}

/**
 * Inset a stroke so it lands INSIDE the tile.
 *
 * ⚠️ A CANVAS STROKE IS CENTRED ON ITS PATH, so a 2px outline on a tile's own
 * rect puts one pixel outside it — over the 4px gap and over the neighbour. On
 * a map where the gap is the only thing separating two folders, an outline that
 * bleeds is an outline that appears to belong to the wrong tile. Half the line
 * width in on every side is what "2px inset" means.
 *
 * Exported and pure so the arithmetic is checked rather than eyeballed at 2px.
 */
export function insetBy(value: number, lineWidth: number): number {
  return value + lineWidth / 2;
}

export interface TreemapOverlay {
  /**
   * Repaint the whole layer.
   *
   * Call only when the hovered cell, the selection or the marquee actually
   * changed — this does real work, and the frame loop runs whether or not
   * anything moved.
   *
   * @param scaleX Horizontal stretch from LAYOUT pixels to WELL pixels, and
   *   normally exactly 1. It is not 1 between a window resize and the relaid map
   *   arriving, which is the one window in which the cells on screen were laid
   *   out for a viewport that no longer exists. Applying it here rather than
   *   through `ctx.scale` keeps the stroke widths honest: a scaled context would
   *   stretch a 2px outline into an ellipse of one.
   * @param selected Cell indices, not node ids. The caller resolves node ids to
   *   cells once per selection change, because doing it here would be a lookup
   *   per cell per frame.
   */
  paint(
    ctx: CanvasRenderingContext2D,
    cells: readonly CellRect[],
    hoveredCell: number,
    selected: ArrayLike<number>,
    selectedCount: number,
    marquee: MarqueeRect | null,
    palette: TreemapOverlayPalette,
    cssWidth: number,
    cssHeight: number,
    scaleX: number,
    scaleY: number,
  ): void;
  /** Wipe the layer. The pointer left the map, or the map went away. */
  clear(ctx: CanvasRenderingContext2D, cssWidth: number, cssHeight: number): void;
}

/**
 * @param maxDepth How deep the ancestor buffer needs to be.
 *
 *   ⚠️ THE DEEPEST LEVEL THE MAP ON SCREEN ACTUALLY CONTAINS, WHICH IS NOT THE
 *   `--tm-depth` TOKEN AND WAS FOR THE LENGTH OF THE BRANCH. The token is a
 *   fallback for the depth control's DEFAULT — not the depth the user chose,
 *   and not the depth the engine drew after the read-through — so a branch
 *   deeper than it had its hover chain silently truncated by `ancestorCells`'
 *   own bound, which is a treatment that stops saying WHERE you are on exactly
 *   the deep tiles where the answer is least obvious. The caller derives this
 *   from the map's `depthOffsets` (`mapDepthFromOffsets` in `views/treemap.ts`)
 *   and keeps the token only as a floor.
 *
 *   The buffer is allocated once, here, and never per frame.
 */
export function createTreemapOverlay(maxDepth: number): TreemapOverlay {
  // `+2` so a map that emits one more level than asked for — the root cell is
  // depth 0 and sits above `maxDepth` levels of children — still terminates on
  // its own `-1` rather than being truncated silently.
  const chain = new Uint32Array(Math.max(1, Math.trunc(maxDepth) + 2));

  function clear(ctx: CanvasRenderingContext2D, cssWidth: number, cssHeight: number): void {
    ctx.clearRect(0, 0, cssWidth, cssHeight);
  }

  /** One inset rounded outline, added to the current path. Nothing is allocated. */
  function outline(
    ctx: CanvasRenderingContext2D,
    cell: CellRect,
    lineWidth: number,
    scaleX: number,
    scaleY: number,
  ): void {
    const w = cell.w * scaleX - lineWidth;
    const h = cell.h * scaleY - lineWidth;
    if (!(w > 0) || !(h > 0)) return;
    roundedRectPath(
      ctx,
      insetBy(cell.x * scaleX, lineWidth),
      insetBy(cell.y * scaleY, lineWidth),
      w,
      h,
      radiusForDepth(cell.depth, cell.h * scaleY),
    );
  }

  return {
    clear,

    paint(
      ctx,
      cells,
      hoveredCell,
      selected,
      selectedCount,
      marquee,
      palette,
      cssWidth,
      cssHeight,
      scaleX,
      scaleY,
    ): void {
      clear(ctx, cssWidth, cssHeight);

      // ---- the selection, underneath ---------------------------------------
      //
      // First, so that a tile which is both selected and hovered shows the
      // HOVER edge on top. The pointer is the thing that moves; the selection is
      // the thing that stays, and a highlight that a stationary state can hide
      // is a highlight that stops answering "what am I pointing at".
      //
      // One path, one stroke, however many tiles are selected: the outlines
      // never overlap — a selected tile's own rect is disjoint from its
      // siblings' — so a single stroke draws all of them.
      if (selectedCount > 0) {
        ctx.beginPath();
        for (let i = 0; i < selectedCount; i += 1) {
          const index = selected[i];
          if (index === undefined) continue;
          const cell = cells[index];
          if (cell === undefined || cell.depth < 1) continue;
          outline(ctx, cell, palette.selectEdgeWidth, scaleX, scaleY);
        }
        ctx.strokeStyle = palette.selectEdge;
        ctx.lineWidth = palette.selectEdgeWidth;
        ctx.stroke();

        // ---- the chip, on the tiles that can hold one ----------------------
        //
        // ⚠️ THE OUTLINE ALONE IS NOT A SELECTION MARK, AND THE REASON IS THE
        // HOVER. Both treatments are 2px inset outlines; the only thing telling
        // them apart is a colour difference, which is the one channel a reader
        // may not have. The chip is a second, redundant encoding of the same
        // state — the shape says "chosen" whether or not the teal reads as teal.
        //
        // ⚠️ AND IT IS SKIPPED RATHER THAN SHRUNK ON A TILE TOO SMALL FOR IT.
        // A chip scaled down to fit a 20px tile is an unreadable smudge that
        // covers a fifth of the tile it is annotating; the outline is still
        // there, and the inspector still says what is selected.
        const chip = palette.selectChip;
        const inset = palette.selectChipInset;
        let chips = 0;
        ctx.beginPath();
        for (let i = 0; i < selectedCount; i += 1) {
          const index = selected[i];
          if (index === undefined) continue;
          const cell = cells[index];
          if (cell === undefined || cell.depth < 1) continue;
          const w = cell.w * scaleX;
          const h = cell.h * scaleY;
          if (!chipFits(w, h, chip, inset)) continue;
          roundedRectPath(
            ctx,
            cell.x * scaleX + w - inset - chip,
            cell.y * scaleY + inset,
            chip,
            chip,
            palette.selectChipRadius,
          );
          chips += 1;
        }

        if (chips > 0) {
          ctx.fillStyle = palette.selectEdge;
          ctx.fill();

          // The checks in a second path so the whole selection is one fill and
          // one stroke however many tiles carry a chip.
          ctx.beginPath();
          for (let i = 0; i < selectedCount; i += 1) {
            const index = selected[i];
            if (index === undefined) continue;
            const cell = cells[index];
            if (cell === undefined || cell.depth < 1) continue;
            const w = cell.w * scaleX;
            const h = cell.h * scaleY;
            if (!chipFits(w, h, chip, inset)) continue;
            checkmarkPath(ctx, cell.x * scaleX + w - inset - chip, cell.y * scaleY + inset, chip);
          }
          ctx.strokeStyle = palette.selectChipInk;
          ctx.lineWidth = checkLineWidth(chip);
          // Round ends and a round elbow: a check with butt caps has two square
          // stubs where the mark should taper, which at 16px is most of it.
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
          // ⚠️ RESET, BECAUSE NOTHING ELSE SETS THEM. Both are context state that
          // survives the frame, and the hover outline below would otherwise
          // inherit round joins on every corner of every ancestor rectangle.
          ctx.lineCap = 'butt';
          ctx.lineJoin = 'miter';
        }
      }

      // ---- the hover path, tile and every ancestor -------------------------
      //
      // ⚠️ THE ANCESTORS ARE THE WHOLE POINT OF THE TREATMENT, not a decoration
      // on it. A treemap's nesting is legible only from the gaps and the label
      // headers, which at depth 4 are 3px and nothing; outlining the chain is
      // what tells the user WHERE in the tree the tile under their cursor is.
      // The sunburst got this for free from the geometry — an arc's ancestors
      // are the arcs inboard of it — and the treemap has to draw it.
      if (hoveredCell >= 0) {
        const count = ancestorCells(cells, hoveredCell, chain);
        if (count > 0) {
          ctx.beginPath();
          for (let i = 0; i < count; i += 1) {
            const cell = cells[chain[i] ?? 0];
            // The root cell covers the viewport and is never painted, so
            // outlining it would draw a rectangle round the whole map on every
            // hover.
            if (cell === undefined || cell.depth < 1) continue;
            outline(ctx, cell, palette.hoverEdgeWidth, scaleX, scaleY);
          }
          ctx.strokeStyle = palette.hoverEdge;
          ctx.lineWidth = palette.hoverEdgeWidth;
          ctx.stroke();
        }
      }

      // ---- the marquee, on top ---------------------------------------------
      //
      // ⚠️ DRAWN FROM THE POINTER MACHINE, NEVER FROM THE STORE (ruling 3,
      // `docs/briefs/treemap-context.md`). A live rectangle in the store would
      // notify every view sixty times a second for the length of a drag, to
      // move two edges. Only the COMMITTED selection dispatches.
      //
      // ⚠️ AND IT IS DRAWN IN WELL PIXELS, NOT SCALED. The marquee is where the
      // user's hand is, not where a cell is — stretching it by the resize
      // factor would put it somewhere the pointer is not.
      if (marquee !== null) {
        const left = marquee.x0 < marquee.x1 ? marquee.x0 : marquee.x1;
        const top = marquee.y0 < marquee.y1 ? marquee.y0 : marquee.y1;
        const width = Math.abs(marquee.x1 - marquee.x0);
        const height = Math.abs(marquee.y1 - marquee.y0);
        if (width > 0 && height > 0) {
          ctx.fillStyle = palette.marqueeFill;
          ctx.fillRect(left, top, width, height);
          // Half-pixel offset so a 1px stroke lands ON one row of pixels rather
          // than spreading half its coverage over two, which is what makes a
          // thin rectangle look grey instead of drawn.
          ctx.strokeStyle = palette.selectEdge;
          ctx.lineWidth = palette.marqueeEdgeWidth;
          const half = palette.marqueeEdgeWidth / 2;
          ctx.strokeRect(left + half, top + half, width - palette.marqueeEdgeWidth, height - palette.marqueeEdgeWidth);
        }
      }
    },
  };
}
