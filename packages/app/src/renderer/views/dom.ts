/**
 * dom.ts — the DOM primitives every view needs, and nothing else.
 *
 * ⚠️ THE ONLY FILE IN THE RENDERER ALLOWED TO CALL `getElementById`.
 * `renderer-element-contract.test.ts` greps for it everywhere else. The rule
 * exists because `el()` is typed over `ElementId`, so every lookup that goes
 * through here is an id the element contract knows about — and a lookup that
 * does not go through here is, by construction, one it does not.
 *
 * ⚠️ `el()` IS DELIBERATELY FATAL ON A MISSING ID, AND THIS IS THE DECISION
 * MOST LIKELY TO LOOK WRONG AT FIRST GLANCE.
 *
 * The alternative — return `null`, let callers no-op — turns a renamed element
 * into a button that does nothing. A dead button is enormously harder to
 * diagnose than a boot failure: there is no error, no log line and no stack, and
 * the person reporting it can only say "clicking that does not work". A throw on
 * the first line of boot names the id, in the console, before anything has
 * painted. Cast Gorilla's renderer records exactly this catching it — `main.ts`
 * still reached for four ids that a redesign had removed, and `el()` said so
 * immediately instead of shipping four dead controls.
 *
 * No `document` access happens at module scope, so this file — and every view
 * that imports it — can be loaded in a plain Node test process.
 */

import type { ElementId } from '../element-ids.js';

/**
 * Look up a contract element, or throw.
 *
 * Typed over `Element` rather than `HTMLElement` because the chart is a
 * `<canvas>` and the DOM lib types `getElementById` as returning
 * `HTMLElement | null`.
 */
export function el<T extends Element = HTMLElement>(id: ElementId): T {
  const node = document.getElementById(id);
  if (node === null) {
    throw new Error(
      `Missing element #${id}. It is in element-ids.ts but not in index.html — ` +
        `see renderer-element-contract.test.ts, which should have caught this.`,
    );
  }
  return node as unknown as T;
}

/**
 * Set text only when it changed.
 *
 * ⚠️ NOT A MICRO-OPTIMISATION — IT IS WHAT MAKES THE HOVER MODEL VIABLE.
 * `docs/tasks.md` P0.5 requires a flat heap across a ten-second continuous
 * sweep, and the inspector is rewritten on every mouse-move. Assigning
 * `textContent` unconditionally destroys and re-creates a text node each time;
 * over a sweep that is thousands of nodes for text that mostly did not change.
 * The read is cheap and the write is the expensive half.
 */
export function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/**
 * Toggle a class only when it changed.
 *
 * Same reasoning as `setText`, plus one of its own: `classList.toggle` with a
 * force argument is already idempotent, but it still touches the attribute and
 * can invalidate style on some paths. The chart's hover highlight is a
 * crossfade at the fast end of the motion scale (`docs/design.md`), which means
 * it is close enough to feedback that a stray style invalidation is visible.
 */
export function setClass(node: Element, name: string, on: boolean): void {
  if (node.classList.contains(name) !== on) node.classList.toggle(name, on);
}
