/**
 * lib/pointer.ts — press, drag, release, on the map.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ FOUR GESTURES SHARE ONE MOUSE BUTTON, AND THIS FILE IS THE ONLY PLACE │
 * │  THAT DECIDES WHICH ONE HAPPENED.                                        │
 * │                                                                          │
 * │      click            → zoom into the tile                               │
 * │      command-click    → add or remove it from the selection              │
 * │      drag             → marquee-select everything the rectangle touches   │
 * │      Escape mid-drag  → nothing happened                                  │
 * │                                                                          │
 * │  They are told apart by two facts and nothing else: whether the modifier  │
 * │  was down AT PRESS TIME, and whether the pointer travelled further than   │
 * │  the slop before it came up. Spreading that decision across the three     │
 * │  event handlers is how a UI ends up zooming at the end of a drag, or      │
 * │  marqueeing when a hand wobbled two pixels on a click.                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * No DOM. The view converts client coordinates to well coordinates and calls
 * these; everything here is arithmetic over numbers, which is what makes the
 * transition table testable rather than something to be verified by clicking.
 *
 * ⚠️ AND IT MUTATES A CALLER-OWNED RECORD RATHER THAN RETURNING A NEW STATE.
 * `move` runs on every pointer event of a drag — sixty a second — and the house
 * rule (`AGENTS.md`, and the box at the top of `views/chart-overlay.ts`) is that
 * the per-frame path allocates nothing. A reducer returning a fresh object
 * would be tidier to read and would put one small object on the heap per mouse
 * move for the whole length of a drag. `chart-overlay.ts` writes its ancestor
 * chain into a caller-owned `Uint32Array` for the same reason; this is the same
 * trade in a different shape.
 *
 * `release` is the one exception and returns an object: it happens once per
 * gesture, and an outcome written into a reusable slot would be an outcome the
 * caller has to finish reading before it does anything else.
 */

/**
 * Where the gesture is.
 *
 * ⚠️ THERE IS NO `'committed'` PHASE, AND THE BRIEF'S FOURTH STATE IS THE
 * OUTCOME VALUE INSTEAD. A resting phase that means "a gesture just finished"
 * is a phase with no transition out of it that the caller has to remember to
 * clear, and forgetting is silent: the next press would be refused and the map
 * would stop responding to the mouse with nothing on screen to explain it.
 * `release` returns the commit and puts the machine back in `'idle'`, so the
 * only way to lose the outcome is to ignore the return value.
 */
export type PointerPhase = 'idle' | 'pressed' | 'dragging';

/**
 * How far the pointer must travel before a press becomes a drag.
 *
 * ⚠️ A CLICK IS NOT A ZERO-LENGTH DRAG. A mouse moves one or two pixels between
 * the down and the up of an ordinary click — more on a trackpad, more again for
 * anyone with a tremor — and without a slop those clicks commit an empty
 * marquee, which CLEARS THE SELECTION the user just built. The failure is
 * destructive and looks like the app forgetting things at random.
 */
export const DRAG_SLOP_PX = 4;

/** `cell` when the press landed on nothing the map can act on. */
export const NO_CELL = -1;

/**
 * The gesture in progress. Mutated in place; created once per view.
 *
 * `x0, y0` is the press origin and `x1, y1` the latest position, both in the
 * well's own CSS pixel space — the same space the cells are laid out in, before
 * the resize stretch is applied. The view owns that conversion.
 */
export interface Pointer {
  phase: PointerPhase;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** The cell index under the PRESS, or `NO_CELL`. See `press`. */
  cell: number;
  /** Whether the command key was down at press time. See the box at the top. */
  cmd: boolean;
}

/** What the gesture turned out to be. Built once, at release. */
export type PointerOutcome =
  | { readonly type: 'zoom'; readonly cell: number }
  | { readonly type: 'toggle'; readonly cell: number }
  | {
      readonly type: 'marquee';
      readonly x0: number;
      readonly y0: number;
      readonly x1: number;
      readonly y1: number;
    }
  | { readonly type: 'none' };

/** The one outcome that allocates nothing, shared because it carries no data. */
const NOTHING: PointerOutcome = { type: 'none' };

export function createPointer(): Pointer {
  return { phase: 'idle', x0: 0, y0: 0, x1: 0, y1: 0, cell: NO_CELL, cmd: false };
}

/**
 * The button went down.
 *
 * @param cell The cell under the press, or `NO_CELL`. ⚠️ THE MACHINE DOES NOT
 *   HIT-TEST AND DOES NOT KNOW WHAT A CELL IS. The view resolves the point,
 *   decides whether that cell is something a click can act on — the root cell
 *   is not, hidden space is not — and passes `NO_CELL` when it is not. Keeping
 *   the policy out of here is what lets the transition table be a table.
 *
 * A press always restarts the gesture, whatever phase it was in. A stuck
 * `'dragging'` — a `pointerup` delivered to another element, which happens when
 * a drag leaves the window — must not swallow the next click.
 */
export function press(p: Pointer, x: number, y: number, cell: number, cmd: boolean): void {
  p.phase = 'pressed';
  p.x0 = x;
  p.y0 = y;
  p.x1 = x;
  p.y1 = y;
  p.cell = cell;
  p.cmd = cmd;
}

/**
 * The pointer moved with the button down.
 *
 * @returns Whether anything the OVERLAY draws changed, so the view can skip a
 *   repaint on the frames where it did not. `false` while idle, and `false` for
 *   the sub-slop wobble of an ordinary click — which is most of them.
 */
export function move(p: Pointer, x: number, y: number): boolean {
  if (p.phase === 'idle') return false;

  if (p.phase === 'pressed') {
    // ⚠️ A COMMAND-PRESS NEVER BECOMES A MARQUEE. Command-drag would be the
    // natural "add to selection" gesture and it is deliberately not wired:
    // `store.setSelection` REPLACES, the additive case belongs to the caller,
    // and a modifier that means "add" on click and "replace" on drag is a
    // modifier nobody can predict. Command means exactly one thing here —
    // toggle this one tile — so the pointer stays `'pressed'` however far it
    // travels, and comes up as a toggle.
    if (p.cmd) {
      p.x1 = x;
      p.y1 = y;
      return false;
    }

    const dx = x - p.x0;
    const dy = y - p.y0;
    // Squared, so the slop test costs no square root on a path that runs on
    // every event of every drag. Euclidean rather than per-axis: a diagonal
    // wobble of 3px on each axis is 4.2px of travel, and a per-axis test would
    // call that a click.
    if (dx * dx + dy * dy < DRAG_SLOP_PX * DRAG_SLOP_PX) {
      p.x1 = x;
      p.y1 = y;
      return false;
    }
    p.phase = 'dragging';
    p.x1 = x;
    p.y1 = y;
    return true;
  }

  if (p.x1 === x && p.y1 === y) return false;
  p.x1 = x;
  p.y1 = y;
  return true;
}

/**
 * The button came up. Returns what the gesture was and resets the machine.
 *
 * ⚠️ THE MARQUEE'S CORNERS ARE THE PRESS ORIGIN AND THE RELEASE POINT, IN THAT
 * ORDER AND NOT NORMALISED. `cellsInRect` accepts corners in any order by
 * contract, and normalising here would throw away which way the user dragged —
 * which is the one thing left to build a directional affordance on later.
 */
export function release(p: Pointer, x: number, y: number): PointerOutcome {
  const phase = p.phase;
  const cell = p.cell;
  const cmd = p.cmd;
  const x0 = p.x0;
  const y0 = p.y0;

  // Reset FIRST, so every `return` below leaves the machine idle. The version
  // that resets at the end grows a branch that forgets to.
  p.phase = 'idle';
  p.x1 = x;
  p.y1 = y;
  p.cell = NO_CELL;
  p.cmd = false;

  if (phase === 'idle') return NOTHING;
  if (phase === 'dragging') return { type: 'marquee', x0, y0, x1: x, y1: y };
  if (cell === NO_CELL) return NOTHING;
  return cmd ? { type: 'toggle', cell } : { type: 'zoom', cell };
}

/**
 * Escape, or the pointer capture was lost. Nothing happened.
 *
 * ⚠️ NOT A RELEASE WITH AN EMPTY OUTCOME. Escape mid-drag must not commit the
 * marquee it was drawing, and it must not zoom either — the whole point of a
 * cancel is that the gesture is abandoned rather than resolved. The two paths
 * being separate functions is what makes that impossible to get wrong at a call
 * site.
 */
export function cancel(p: Pointer): void {
  p.phase = 'idle';
  p.cell = NO_CELL;
  p.cmd = false;
}

/** Whether the overlay should be drawing a marquee right now. */
export function isMarqueeing(p: Pointer): boolean {
  return p.phase === 'dragging';
}
