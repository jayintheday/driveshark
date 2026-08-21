/**
 * lib/motion.ts — `prefers-reduced-motion`, in a form a rAF loop can read.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS EXISTS BECAUSE THE CSS BLANKET SWITCH CANNOT REACH A CANVAS.     │
 * │                                                                          │
 * │  base.css turns off every transition built on the `--dur-*` tokens under  │
 * │  `prefers-reduced-motion`, and that covers the entire DOM. It covers      │
 * │  NOTHING drawn by JavaScript: the re-root morph (Phase 3) interpolates    │
 * │  arcs inside a `requestAnimationFrame` loop, and a stylesheet has no      │
 * │  opinion about a loop. An accessibility preference that silently stops    │
 * │  applying at the edge of the one animation the product is built around is │
 * │  worse than one that was never claimed — so the loop asks, here.          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND IT IS NOT WHAT SWITCHES THE HOVER HIGHLIGHT OFF. THERE IS NOTHING TO
 * SWITCH OFF. `docs/design.md` and the duration group in tokens.css both state
 * it: the hover highlight is a REPAINT, not a crossfade — the outline is drawn
 * on the overlay canvas and no CSS duration is involved at all. Reduced
 * motion removes ANIMATION, not FEEDBACK, and a map that stopped indicating
 * what the pointer was on would be an accessibility preference breaking the
 * interface for the person who asked for it. Consult this before an animation;
 * never before a highlight.
 *
 * No `window` access at module scope, so this file loads in a plain Node test
 * process and the state machine below can be driven by a fake.
 */

/** The query, written once. */
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * The part of `MediaQueryList` this needs.
 *
 * Injected rather than reached for so the state machine is testable without a
 * DOM — and because `matchMedia` is the one part of this that cannot be tested
 * at all otherwise: a preference change is a thing the OS does, and no test can
 * make a real `MediaQueryList` fire.
 */
export interface MediaQueryLike {
  readonly matches: boolean;
  addEventListener?(type: 'change', listener: (event: { matches: boolean }) => void): void;
  removeEventListener?(type: 'change', listener: (event: { matches: boolean }) => void): void;
}

export interface ReducedMotion {
  /**
   * Whether motion should be suppressed right now.
   *
   * A property read rather than a stored boolean the caller caches: a frame loop
   * that captured this at start-up would keep animating for the rest of the
   * session after the user turned the preference on.
   */
  readonly reduced: boolean;
  /** Called whenever the answer changes. Returns an unsubscribe. */
  subscribe(listener: (reduced: boolean) => void): () => void;
  /** Drop the media listener. Idempotent. */
  dispose(): void;
}

/**
 * A reduced-motion state machine over one media query.
 *
 * The state it holds is the LAST SEEN value rather than a live read, so that a
 * change fires subscribers exactly once per actual transition — a loop that
 * re-read the query every frame would work, but nothing downstream could tell
 * when to rebuild anything.
 */
export function createReducedMotion(query: MediaQueryLike): ReducedMotion {
  let current = query.matches;
  const listeners = new Set<(reduced: boolean) => void>();

  const onChange = (event: { matches: boolean }): void => {
    // ⚠️ GUARDED RATHER THAN ASSUMED TO BE A REAL CHANGE. A media query list can
    // deliver an event whose value equals the one already held — re-registering
    // and some engines' start-up behaviour both do it — and an unguarded
    // notification would have Phase 3 tearing down and rebuilding a morph that
    // did not need to change.
    if (event.matches === current) return;
    current = event.matches;
    for (const listener of listeners) listener(current);
  };

  query.addEventListener?.('change', onChange);

  return {
    get reduced(): boolean {
      return current;
    },
    subscribe(listener: (reduced: boolean) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose(): void {
      query.removeEventListener?.('change', onChange);
      listeners.clear();
    },
  };
}

/**
 * The process-wide answer, over the real `matchMedia`.
 *
 * Lazy, so importing this module in a test process touches no global. One
 * instance for the whole renderer because the preference is one fact about the
 * machine, and a second `MediaQueryList` for the same query would be a second
 * listener to leak.
 */
let ambient: ReducedMotion | null = null;

function ambientMotion(): ReducedMotion | null {
  if (ambient !== null) return ambient;
  if (typeof globalThis.matchMedia !== 'function') return null;
  ambient = createReducedMotion(globalThis.matchMedia(REDUCED_MOTION_QUERY));
  return ambient;
}

/**
 * Should motion be suppressed?
 *
 * Answers `false` where there is no `matchMedia` at all — which is a test
 * process, never a user. Defaulting to "animate" in an environment that has no
 * user in it is the right way round: the alternative would have a suite quietly
 * exercising the reduced-motion path and nobody ever running the real one.
 */
export function prefersReducedMotion(): boolean {
  return ambientMotion()?.reduced ?? false;
}

/** Subscribe to the ambient preference. Returns an unsubscribe. */
export function onReducedMotionChange(listener: (reduced: boolean) => void): () => void {
  const motion = ambientMotion();
  if (motion === null) return () => undefined;
  return motion.subscribe(listener);
}
