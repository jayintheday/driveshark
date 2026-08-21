/**
 * lib/history.ts — where the user has been, with browser semantics.
 *
 * Pure: a list of node ids and a cursor. No DOM, no store, no actions. The
 * renderer owns exactly one of these (`main.ts` — see the wiring note at the
 * bottom of this header) and every re-root goes through it, whichever surface
 * asked for it: the chart, the breadcrumb, the inspector tree, `⌘↑`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ BROWSER SEMANTICS, AND THE REQUIREMENT SAYS SO IN THOSE WORDS.        │
 * │                                                                          │
 * │  `docs/tasks.md` P1.1: "History follows browser semantics exactly:       │
 * │  navigating after going back discards the forward entries. 'Browser      │
 * │  semantics' is in the requirement because every other reading of back    │
 * │  and forward produces a subtly different model that users notice and     │
 * │  cannot articulate."                                                     │
 * │                                                                          │
 * │  So there are exactly two kinds of move and they behave differently:     │
 * │                                                                          │
 * │    · `visit()`   — a NEW navigation. Truncates everything ahead of the   │
 * │                    cursor, then appends. This is the destructive one.    │
 * │    · `back()` /  — cursor movement only. The trail is not touched, so    │
 * │      `forward()`   back-then-forward returns to exactly where it started.│
 * │                                                                          │
 * │  The incumbent gets this wrong in a way the teardown research measured:  │
 * │  after navigating back via a breadcrumb, its Forward stayed DISABLED —   │
 * │  its breadcrumb truncates the forward stack rather than moving a cursor. │
 * │  That is the behaviour this file is deliberately not copying, and it is  │
 * │  why a breadcrumb click here is a `visit()` of an ANCESTOR rather than   │
 * │  a `back()`: it is a navigation that happens to go upwards, and pressing │
 * │  Forward afterwards should return you to where you were, exactly as a    │
 * │  browser would.                                                          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ ONE DELIBERATE DIVERGENCE FROM A LITERAL BROWSER: re-visiting the node
 * that is ALREADY current is a no-op rather than a duplicate entry. A browser
 * pushes a second entry for the same URL, which costs nothing there because the
 * page does not move; here the same node arrives from the chart's centre disc,
 * from the last breadcrumb crumb and from `Return` on a row, so a duplicate
 * would make the next Back appear to do nothing at all. A control that looks
 * broken is a worse failure than a missing stack entry, and the entry carries
 * no information.
 *
 * Node ids rather than paths, per the paths rule in `shared/ipc.ts`: a history
 * of places on somebody's disk would be a list of paths living in the renderer.
 */

/**
 * The re-root trail.
 *
 * Not a store field: it is derived from navigation rather than pushed by main,
 * and the store's `crumbs` answer a different question — crumbs are where you
 * ARE (the ancestor chain), history is where you have BEEN (which includes
 * siblings and cousins the crumbs never mention).
 */
export class History {
  private readonly ids: number[] = [];

  /** Index into `ids`, or `-1` when nothing has been visited. */
  private at = -1;

  /**
   * A new navigation.
   *
   * ⚠️ THIS IS THE CALL THAT TRUNCATES. Everything ahead of the cursor is
   * discarded, which is the half of browser semantics people notice.
   */
  visit(nodeId: number): void {
    if (this.at >= 0 && this.ids[this.at] === nodeId) return;
    // `length =` rather than `splice`: it is the same truncation without
    // allocating the discarded tail as a new array.
    this.ids.length = this.at + 1;
    this.ids.push(nodeId);
    this.at = this.ids.length - 1;
  }

  /**
   * Step back. `null` when there is nowhere to go, so a caller can say
   * "nothing happened" without asking first.
   */
  back(): number | null {
    if (!this.canBack) return null;
    this.at -= 1;
    return this.ids[this.at] ?? null;
  }

  /** Step forward. `null` when the cursor is already at the end. */
  forward(): number | null {
    if (!this.canForward) return null;
    this.at += 1;
    return this.ids[this.at] ?? null;
  }

  /** Getters rather than methods, so a view cannot forget the parentheses and get a truthy function. */
  get canBack(): boolean {
    return this.at > 0;
  }

  get canForward(): boolean {
    return this.at >= 0 && this.at < this.ids.length - 1;
  }

  /** Where the cursor is now. `null` before the first visit. */
  get current(): number | null {
    return this.at >= 0 ? (this.ids[this.at] ?? null) : null;
  }

  /**
   * The whole trail, oldest first. Exposed read-only for tests and for a future
   * history menu; the array is the live one rather than a copy, which is safe
   * because the type forbids writing to it and unsafe only if somebody casts
   * the type away.
   */
  get trail(): readonly number[] {
    return this.ids;
  }

  /** Where the cursor sits in `trail`, or `-1`. */
  get cursor(): number {
    return this.at;
  }

  /**
   * Start again.
   *
   * ⚠️ A NEW SCAN MUST CALL THIS. Node ids address one snapshot, and a Back
   * that stepped into the previous scan's id space would re-root at whatever
   * node happens to hold that index in the new tree — a silently wrong screen
   * rather than an error.
   */
  reset(nodeId?: number): void {
    this.ids.length = 0;
    if (nodeId !== undefined) this.ids.push(nodeId);
    this.at = this.ids.length - 1;
  }
}
