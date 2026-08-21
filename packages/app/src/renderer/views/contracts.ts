/**
 * contracts.ts — the seam between `main.ts` and `views/*`.
 *
 * `main.ts` owns the IPC surface (it is the only file that touches
 * `window.driveshark`) and the store; the views own the DOM and know nothing
 * about channels. Everything they are allowed to say to each other is declared
 * here, which is what keeps a view from quietly growing an IPC dependency.
 *
 * ⚠️ VIEWS NEVER IMPORT `shared/ipc.ts`. Not "should not" — the rule is
 * enforceable by reading the imports of `views/*`, and it is the reason the
 * types a view needs are re-declared or re-exported here rather than reached
 * for. A view that imports the contract is a view that can be given a channel
 * name, and then the boundary is wherever somebody last remembered it.
 *
 * Type-only, so this module contributes nothing to the bundle.
 */

import type { AppState } from '../store.js';

/**
 * A mounted view.
 *
 * `render` is called on every store notification and must be cheap and
 * idempotent — it is the only rendering entry point.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  `renderHover` IS THE OPTIONAL PER-FRAME HOOK, AND SPLITTING IT OUT IS   │
 * │  THE WHOLE RENDERING ARCHITECTURE.                                       │
 * │                                                                          │
 * │  The product is a mouse sweep: `docs/tasks.md` P0.5 requires 60 fps and  │
 * │  a FLAT HEAP across ten continuous seconds of it, and `docs/design.md`   │
 * │  requires the inspector's text to track the cursor with no animation and │
 * │  no frame of lag. Running the full `render()` on every mouse-move would  │
 * │  fail both: it would touch the picker, the breadcrumb, the collector     │
 * │  tray and the summary line sixty times a second to update two numbers.   │
 * │                                                                          │
 * │  So the rAF loop calls ONLY `renderHover`, and only the inspector and    │
 * │  the chart implement it. Everything else re-renders when the store       │
 * │  actually changes, which is a few times a minute.                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface View {
  render(state: Readonly<AppState>): void;
  /**
   * @param frame The arc under the cursor, resolved locally by the hit test —
   *   never an IPC round trip. `null` when the pointer is off the chart, which
   *   must RESET the inspector rather than leaving stale numbers on screen
   *   (P0.5, and it is listed as an acceptance criterion because it is the
   *   thing that makes a hover UI feel broken).
   *
   *   ⚠️ ONE RECORDED EXCEPTION (user decision D4, 2026-08-17): the INSPECTOR
   *   retains the last pointer subject on a `null` frame so its action buttons
   *   act on what the user was just reading, never silently on the zoom root.
   *   The retained subject is cleared on Esc, zoom, rescan, resize and screen
   *   change — see `resolveSubject` in `views/inspector.ts`. The CHART still
   *   resets its overlay on `null`. Do not "fix" the rail back to a hard reset.
   */
  renderHover?(state: Readonly<AppState>, frame: HoverFrame | null): void;
}

/**
 * What is under the cursor, in the shape a view can print without arithmetic.
 *
 * ⚠️ THE VIEW DOES NOT DIVIDE ANYTHING. Percentages arrive computed, because
 * this object is built sixty times a second and a view that formats and divides
 * per frame is a view that allocates per frame — which is the flat-heap
 * criterion, not a style preference.
 */
export interface HoverFrame {
  /**
   * Index into the map's cells. `-1` when nothing is under the cursor.
   *
   * ⚠️ RENAMED FROM `arcIndex` WITH THE TREEMAP, AND THE RENAME IS THE WHOLE
   * OF THE CHANGE — same meaning, same reset value, same singleton reused
   * every frame. It is spelled out because `-1` means "no subject" here and
   * "the centre disc" in the sunburst it replaces: under the treemap
   * `cells[0]` is the root cell, which covers the viewport and is never
   * painted, so `0` and `-1` are not interchangeable the way they nearly were.
   */
  cellIndex: number;
  /** `-1` when the arc is a `smaller objects` fold, which cannot be acted on. */
  nodeId: number;
  name: string;
  sizeBytes: number;
  percentOfRoot: number;
  isFold: boolean;
  /** How many children the fold swallowed. `0` on a normal arc. */
  foldedCount: number;
}

/*
 * ⚠️ THERE IS NO `HitTester` HERE ANY MORE, AND ITS ABSENCE IS THE CONTRACT.
 *
 * It used to be the engine seam: `(x, y) => cellIndex | null`, handed out by
 * the treemap view and installed by `main.ts`, so that the hit test could be
 * injected and no view would import the engine. The injection is still true —
 * it happens through `TreemapDeps.hitTest` — but the SEAM was in the wrong
 * place, because a function taking `(x, y)` made `main.ts` responsible for
 * producing map coordinates from a `PointerEvent`, and main does not own the
 * element they are measured against. It subtracted `#chart`'s rect where the
 * cells are laid out in `.tm-well`, 8px inside it: hover named the neighbour
 * of the tile a click on the same pixel re-rooted to, at every tile edge on
 * the map, for the whole branch [verified: launching].
 *
 * So no coordinate crosses this boundary. `views/treemap.ts` owns the well,
 * owns the pointer listeners, converts once in `locate()`, and answers
 * `pointerCell(): number` — an index into the cell table both `main.ts` and
 * the view already share. A type is not re-added here without first answering
 * which element its numbers are measured from.
 */

/**
 * How the map is coloured.
 *
 * ⚠️ RE-DECLARED RATHER THAN IMPORTED, AND THAT IS THE BOUNDARY RULE AT THE
 * TOP OF THIS FILE RATHER THAN LAZINESS: views never import `shared/ipc.ts`,
 * and `renderer-element-contract.test.ts` greps for exactly that. It must stay
 * identical to `Prefs['colourMode']` — the same two members, and `'age'`
 * absent from both for the same reason (the frozen record has no mtime, so the
 * mode cannot be computed at all).
 */
export type ColourMode = 'size' | 'kind';

/**
 * The keyed, persistent banner slots.
 *
 * Deliberately a closed union rather than `string`: the value of a keyed banner
 * system is that these conditions coexist and update in place instead of
 * clobbering one another, and a typo'd fifth key would silently become a fifth
 * banner that nothing ever clears.
 *
 *  - `scan`      — a scan failed, or was refused before it started
 *  - `mock`      — these numbers are invented rather than measured
 *  - `collector` — something staged cannot be deleted, and why
 *  - `fda`       — the shortfall is explained by a permission this app lacks
 */
export type BannerKey = 'scan' | 'mock' | 'collector' | 'fda';

export type BannerSeverity = 'error' | 'warn' | 'info';

/** Persistent banners, transient toasts, and the one live region. */
export interface Feedback extends View {
  setBanner(key: BannerKey, message: string, severity: BannerSeverity): void;
  clearBanner(key: BannerKey): void;
  toast(message: string, isError?: boolean): void;
  /**
   * Speak something.
   *
   * ⚠️ `assertive` IS RESERVED FOR THE OUTCOME OF A DELETION
   * (`docs/accessibility.md`). That is the one event where interrupting is
   * correct: something was removed from the user's disk and they need to know
   * it happened, what it was and whether it succeeded — not after they next
   * navigate. Everything else is polite and debounced.
   */
  announce(message: string, assertive?: boolean): void;
}

/**
 * Everything a view can ask the app to DO.
 *
 * Each of these is fire-and-forget from the view's point of view: `main.ts`
 * owns the promise, the error handling and the banner or toast that results,
 * because that is where the `Result` / `CommandResult` contract lives. A view
 * that awaited one of these would be a view that had to know what a `Failure`
 * is, and then two files would be deciding how a failure reaches the user.
 *
 * ⚠️ NOT ONE OF THESE TAKES A PATH, all the way out to the view layer. Every
 * one addresses a node by id, or takes nothing at all. That is the paths rule
 * from `shared/ipc.ts` reaching its last mile: a view CANNOT name a place on
 * the disk, because there is no parameter to put one in.
 */
export interface AppActions {
  /** Walk a volume from the picker's in-row button. */
  startScan(volumeId: string): void;
  /** Walk a folder the user picks in a dialog main opens. */
  chooseFolder(): void;
  /** Walk this subtree — or the whole scan — again. ⌘R. */
  rescan(nodeId?: number): void;
  cancelJob(jobId: string): void;

  /** Make this node the centre. The signature re-root. */
  reroot(nodeId: number): void;
  /** Back to the volume picker. */
  toPicker(): void;

  /** Move the POINTER cursor. See the two-cursors rule in `store.ts`. */
  hover(nodeId: number | null): void;
  /** Move the KEYBOARD cursor. A different cursor, on purpose. */
  focus(nodeId: number | null): void;

  // --- The treemap's chrome -------------------------------------------------

  /** Toolbar, and keys 1 and 2. Persists through `prefs:set`. */
  setColourMode(mode: ColourMode): void;
  /**
   * ⌘F's text. `''` clears it.
   *
   * ⚠️ NOT A LAYOUT PARAMETER. It dims non-matches and never re-requests a map
   * (ruling 4, `docs/briefs/treemap-context.md`) — the view keeps the cells it
   * has.
   */
  setFilter(text: string): void;
  /**
   * The `depth 4 ▾` control.
   *
   * ⚠️ THIS ONE IS A LAYOUT PARAMETER, unlike the two above: changing it means
   * a new `tree:treemap`. Clamped to 2–6 in main, so a view may pass anything
   * and will be answered with what was used.
   */
  setDepth(depth: number): void;

  // --- Selection ------------------------------------------------------------

  /** Commit a selection wholesale — a plain marquee, or a programmatic set. */
  select(nodeIds: number[]): void;
  /** ⌘click: add if absent, remove if present. */
  toggleSelect(nodeId: number): void;
  /** Esc, and every other path that ends a selection. */
  clearSelection(): void;

  collect(nodeIds: number[]): void;
  uncollect(itemIds: string[]): void;
  clearCollector(): void;
  /**
   * Move everything staged to the Trash.
   *
   * ⚠️ THE VIEW IS RESPONSIBLE FOR THE SECOND CONFIRMATION BEFORE CALLING THIS
   * (`docs/tasks.md` P1.2: "deletion is impossible without an explicit second
   * confirmation step"). Main re-stats and guards afterwards, but neither of
   * those is a confirmation — they are checks on a decision already made.
   */
  emptyCollector(): void;

  revealInFinder(nodeId: number): void;
  openInTerminal(nodeId: number): void;
  openFdaSettings(): void;
}
