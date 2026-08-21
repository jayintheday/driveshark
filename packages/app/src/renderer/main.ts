/**
 * main.ts — the renderer entry point: boot, wiring, and nothing else.
 *
 * The division of labour:
 *  - `store.ts`  holds state. Pure.
 *  - `views/*`   own the DOM. They receive an `AppState` and a bag of callbacks
 *                and never see `window.driveshark`.
 *  - this file   is the only place the two meet: it creates the store, mounts
 *                the views, subscribes IPC events into the store, and
 *                implements the actions the views dispatch.
 *
 * Everything that talks to main lives here on purpose. How a failure reaches
 * the user — the `Result` contract, the keyed banners, the refusal state — is
 * ONE decision, and splitting it across six view modules is how a
 * `void api.startScan()` that discards a refusal gets reintroduced.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  THE RENDERING MODEL IS TWO LOOPS, AND THE SPLIT IS THE ARCHITECTURE.    │
 * │                                                                          │
 * │  1. The store notifies → `render()` → every view's `render(state)`.      │
 * │     A few times a minute: a scan landing, a re-root, a staged file.      │
 * │                                                                          │
 * │  2. A separate requestAnimationFrame loop → only `renderHover()`.        │
 * │     Sixty times a second, touching only the inspector and the chart's    │
 * │     highlight.                                                           │
 * │                                                                          │
 * │  `docs/tasks.md` P0.5 requires 60 fps and a FLAT HEAP across a ten-second│
 * │  continuous sweep, and `docs/design.md` requires the inspector's text to │
 * │  track the cursor with no animation and no frame of lag. One loop doing  │
 * │  both would fail all three: it would rebuild the picker, the breadcrumb  │
 * │  and the collector tray to move two numbers.                             │
 * │                                                                          │
 * │  ⚠️ AND THE HOVER LOOP NEVER CROSSES IPC. The layout snapshot arrives    │
 * │  complete on a re-root and the hit test runs LOCALLY against it. A hover │
 * │  that asked main a question would put a process boundary inside a 16 ms  │
 * │  frame budget.                                                           │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ORCHESTRATOR-OWNED FROM THE END OF THIS PHASE (AGENTS.md).
 */

import { Store, highlightId, type AppState } from './store.js';
import { IDS } from './element-ids.js';
import { el } from './views/dom.js';
import { createTreemapView } from './views/treemap.js';
import { createToolbarView } from './views/toolbar.js';
import { createStatusBarView } from './views/status-bar.js';
import { MAX_CHILD_ROWS, createInspectorView, type InspectorExtras } from './views/inspector.js';
import { createBreadcrumbView, upTargetFrom } from './views/breadcrumb.js';
import { createPickerView } from './views/picker.js';
import { createFeedbackView } from './views/feedback.js';
import { createRefusalView } from './views/refusal.js';
import { createPreviewPanel } from './views/preview.js';
import { createConfirmSheet } from './views/confirm.js';
import { createContextMenu, subjectForArc } from './views/context-menu.js';
import { createCollectorView } from './views/collector.js';
import { createSettingsSheet } from './views/settings.js';
import { createAboutSheet } from './views/about.js';
import { History } from './lib/history.js';
import { isFormField, mapKey, type KeyContext } from './lib/keymap.js';
import { iconSrc } from '../shared/icons.js';
import {
  cellsInRect as engineCellsInRect,
  cubicBezier,
  formatBytes,
  headerHeight,
  hitTestTreemap,
  interpolateCells,
  labelMode,
  layoutProvisional,
  matchCells,
  nearestCell,
  orderTops,
  padForDepth,
  regenerates,
  type NavDirection,
  type TreemapLayout,
} from '@driveshark/engine';
import type { AppActions, ColourMode, HoverFrame, View } from './views/contracts.js';
import type { CommandResult, Result } from '../shared/ipc.js';

const api = window.driveshark;
const store = new Store();

/**
 * ⚠️⚠️ THE POINTER IS NOT TRACKED HERE, AND THE THREE NUMBERS THAT USED TO BE
 * ARE THE WORST BUG THIS BRANCH SHIPPED.
 *
 * `pointerX`/`pointerY`/`pointerInside` were written by a `pointermove`
 * listener on `#chart` and read by the rAF loop below. The cells are laid out
 * in `.tm-well`, which the treemap view builds inside `#chart` and which
 * `components.css` insets by `--tm-well-pad` — 8px — so every hover in the
 * product resolved 8px down and to the right of the cursor, while a CLICK on
 * the same pixel resolved correctly because it went through the view's own
 * conversion. Click and hover disagreed at the same pixel, on every tile edge
 * on the map [verified: launching]. The comment above the listener said the
 * listeners were "attached to the chart's WELL", which is why it read as
 * correct to everybody who audited it.
 *
 * So this file no longer holds a coordinate at all. `.tm-well` is the treemap
 * view's element; the pointer listeners are the view's, the one client→layout
 * conversion is the view's `locate()`, and what crosses back is a CELL INDEX
 * from `treemap.pointerCell()`. See the boxes on `WellPoint` and `TreemapView`
 * in `views/treemap.ts`.
 *
 * The flat-heap rule the old two numbers were defending (P0.5) is unchanged and
 * now lives beside the conversion: the view writes into one `WellPoint`
 * allocated at mount, and `pointerCell()` returns a number.
 */

// --- Actions (views → main) -------------------------------------------------

/**
 * Unwrap a `Result`, routing a refusal into the store.
 *
 * ⚠️ NOTHING IN THIS FILE MAY `void` AN IPC CALL AND WALK AWAY. Handlers
 * contain their own rejections and answer with `{ok: false}` (see
 * `main/handlers.ts`), which means a bare `void api.startScan(…)` does not
 * throw — it silently discards the reason the scan did not start, and the user
 * gets a button that does nothing. Cast Gorilla records this exact bug.
 */
async function unwrap<T>(label: string, run: () => Promise<Result<T>>): Promise<T | null> {
  let result: Result<T>;
  try {
    result = await run();
  } catch (err) {
    // The handler is not supposed to reject any more; if one ever does, still
    // say so rather than leaving a dead control.
    store.setRefusal(`${label} failed.`, err instanceof Error ? err.message : String(err));
    return null;
  }
  if (result.ok) {
    store.setRefusal(null);
    return result.data;
  }
  store.setRefusal(result.error.message, result.error.detail);
  return null;
}

/** The same, for a channel that returns no payload. */
async function command(label: string, run: () => Promise<CommandResult>): Promise<void> {
  try {
    const result = await run();
    if (result.ok) store.setRefusal(null);
    else store.setRefusal(result.error?.message ?? `${label} failed.`, result.error?.detail);
  } catch (err) {
    store.setRefusal(`${label} failed.`, err instanceof Error ? err.message : String(err));
  }
}

/**
 * The well's measured interior, written by the treemap view's ResizeObserver
 * through `onViewportChange` and read by every treemap request. Module scope
 * for the same reason the pointer is: flat heap on paths that run often.
 */
let viewportW = 0;
let viewportH = 0;
let viewportTimer = 0;

/** Ask for a treemap of the current scan at the current prefs and viewport. */
async function loadTreemap(rootId: number): Promise<void> {
  const scan = store.get().scan;
  if (scan === null || viewportW <= 0 || viewportH <= 0) return;
  const prefs = store.get().prefs;
  const map = await unwrap('Drawing the map', () =>
    api.treemap({
      scanId: scan.scanId,
      rootId,
      /* ⚠️ THIS FALLBACK IS DEAD CODE: `prefs` is NormalisedPrefs, whose
         whole point (see main/prefs.ts) is that `depth` always exists — the
         shipped default lives THERE, not here. The number is kept in step
         with it only so a dead spelling cannot drift into a misleading one. */
      depth: prefs.depth ?? 3,
      minTilePx: prefs.minTilePx ?? 3,
      width: viewportW,
      height: viewportH,
      expandSmaller: false,
    }),
  );
  store.setTreemap(map);
  if (map === null) return;
  const crumbs = await unwrap('Reading the trail', () =>
    api.ancestors({ scanId: scan.scanId, nodeId: rootId }),
  );
  if (crumbs !== null) store.setCrumbs(crumbs);
}

/**
 * How long the pointer must rest on a tile before main asks what it is.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE HOVER LOOP STILL NEVER CROSSES IPC. THIS IS A SETTLE, NOT A       │
 * │  HOVER, AND THE DISTINCTION IS THE ONE THIS FILE'S HEADER MAKES.         │
 * │                                                                          │
 * │  Nothing the rail prints waits on this: the name, the size, the shares    │
 * │  and the rows are all local, resolved from cells the renderer already     │
 * │  holds. The ONE fact the map cannot carry is the display path — the wire  │
 * │  sends names, never paths, on purpose — so the path line is blank until   │
 * │  something asks, and until now the only thing that asked was the preview. │
 * │  A rail whose top line is permanently empty is what that costs.           │
 * │                                                                          │
 * │  200ms rather than the 150 the viewport debounce uses, and the two        │
 * │  numbers are different because the work is. A resize relayout is          │
 * │  in-process over an arena already in memory; `tree:details` re-stats a    │
 * │  node on a disk that may be cold, asleep or a network volume, and         │
 * │  AGENTS.md's re-stat-before-you-act discipline means that read is real    │
 * │  work rather than a cache lookup. 200ms is ~12 frames: a sweep never      │
 * │  clears it, a deliberate pause always does, and it is under the ~250ms    │
 * │  where a late-arriving line starts reading as a stall rather than as the  │
 * │  answer catching up.                                                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
const HOVER_DETAILS_MS = 200;

/**
 * The node the settled hover has already asked about, and the pending ask.
 *
 * `hoverDetailsNode` is remembered so that leaving the map and coming back to
 * the same tile does not re-ask — the pointer crossing the rail is not a new
 * subject, and under decision D4 the inspector is still showing that tile.
 */
let hoverDetailsNode = -1;
let hoverDetailsTimer = 0;

/**
 * Which details request is the current one.
 *
 * ⚠️ LAST REQUESTED WINS, NOT LAST ANSWERED, AND A DEBOUNCE DOES NOT GIVE YOU
 * THIS. Settling on three tiles in a row while the first read is still out
 * produces three requests in flight, and they may answer in any order — a slow
 * first answer landing last would put the tile the user has left into the one
 * `state.details` slot, where it stays until something else asks. The counter
 * is shared with the preview's explicit request on purpose: whichever was asked
 * for MOST RECENTLY is the one the user is looking at, whoever asked.
 */
let detailsSeq = 0;

/** Fetch a node's details for the preview. The panel renders from the store. */
async function loadDetails(nodeId: number): Promise<void> {
  const scan = store.get().scan;
  if (scan === null) return;
  const seq = ++detailsSeq;
  const details = await unwrap('Reading the file', () =>
    api.details({ scanId: scan.scanId, nodeId }),
  );
  // A newer request has been made since this one went out; its answer is the
  // one that belongs in the slot. `unwrap` has already routed any refusal.
  if (seq !== detailsSeq) return;
  store.setDetails(details);
}

/**
 * The same read, for the tile the pointer has settled on.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT DOES NOT GO THROUGH `unwrap`, AND THAT IS THE POINT RATHER THAN AN  │
 * │  OMISSION OF THIS FILE'S OWN RULE.                                        │
 * │                                                                          │
 * │  `unwrap` exists so that a request the USER MADE cannot fail silently —   │
 * │  a button that does nothing is the bug it was written for. Nobody made    │
 * │  this request: it is ambient, one per settled hover, and routing its      │
 * │  failures into `store.setRefusal` would raise a banner the user cannot    │
 * │  connect to anything they did, for a line they may not have been looking  │
 * │  at, at a rate of several a minute across a sweep. Worse, `unwrap` CLEARS │
 * │  the refusal on success — so an ambient read could wipe a real refusal    │
 * │  the user was still reading.                                              │
 * │                                                                          │
 * │  So this one is silent in both directions. The cost of a failure is that  │
 * │  the path line stays empty, which is exactly what it was before this      │
 * │  existed. A node that genuinely cannot be read is still reported the      │
 * │  moment the user ASKS — Space opens the preview, which uses `loadDetails` │
 * │  above and its `Reading the file` refusal.                                │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND THE SCAN ID IS CAPTURED, NOT RE-READ. `NodeDetails` carries no scan id
 * (`shared/ipc.ts`), so the renderer cannot tell node 42 of the previous
 * snapshot from node 42 of this one — and a rescan renumbers the arena, so they
 * are different files. `views/inspector.ts`'s `detailsAreFor` checks the node
 * and says in as many words that it cannot check the snapshot; this line is the
 * other half of that guard, and it is the only place the check can be made.
 */
async function loadHoverDetails(nodeId: number): Promise<void> {
  const scan = store.get().scan;
  if (scan === null) return;
  const scanId = scan.scanId;
  const seq = ++detailsSeq;
  try {
    const result = await api.details({ scanId, nodeId });
    if (seq !== detailsSeq) return;
    if (store.get().scan?.scanId !== scanId) return;
    if (result.ok) store.setDetails(result.data);
  } catch {
    // Ambient: nobody asked, so nothing is said. See the box above.
  }
}

/**
 * Which child-list request is the current one.
 *
 * ⚠️ ITS OWN COUNTER, NOT `detailsSeq`. The two channels fill DIFFERENT slots
 * and are answered by different work — `tree:details` costs an `lstat` on a
 * disk that may be asleep, `tree:children` is one contiguous read of an arena
 * already in memory — so they routinely answer out of order. Sharing the
 * counter would make a slow details answer silently cancel a child list that
 * had already landed correctly.
 */
let childrenSeq = 0;

/**
 * The children of the tile the pointer has settled on.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS IS THE PANEL'S LIST, AND UNTIL NOW IT HAD ONE SOURCE: THE        │
 * │  PICTURE.                                                                │
 * │                                                                          │
 * │  `views/inspector.ts` builds its rows by scanning the cells the map drew  │
 * │  — allocation-free, no IPC, and silent for every tile the layout closed.  │
 * │  Measured on the deterministic mock at depth 3, the MEDIAN rail shows     │
 * │  ZERO rows: 15 of 20 pointable tiles at 904x689, 23 of 34 at the shipped  │
 * │  1176x778, 41 of 56 at the design mock's 1600x1000                        │
 * │  `[verified: run 2026-08-18]`. Raising Detail cannot fix it — past depth  │
 * │  3 the adaptive area gate takes over from the cap.                        │
 * │                                                                          │
 * │  ⚠️ AND IT IS THE SAME SETTLE, NOT A SECOND ONE. One rest of the pointer, │
 * │  two ambient reads; the hover loop still never crosses IPC.               │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ SILENT IN BOTH DIRECTIONS, AND FOR `loadHoverDetails`' REASON RATHER THAN
 * BY COPYING IT: nobody made this request, so routing its failure into
 * `store.setRefusal` would raise a banner the user cannot connect to anything
 * they did — and `unwrap` CLEARS the refusal on success, so an ambient read
 * could wipe a real one somebody was still reading. The cost of a failure is a
 * list that stays as short as it was before this existed.
 *
 * ⚠️ THE SCAN ID IS CAPTURED, NOT RE-READ — `ChildList` cannot tell node 42 of
 * one snapshot from node 42 of the next, and a rescan renumbers the arena.
 * This line is the only place that check can be made; `cancelHoverDetails` is
 * the other half and drops the QUESTION.
 */
async function loadHoverChildren(nodeId: number): Promise<void> {
  const scan = store.get().scan;
  if (scan === null) return;
  const scanId = scan.scanId;
  const seq = ++childrenSeq;
  try {
    // ⚠️ `MAX_CHILD_ROWS`, IMPORTED RATHER THAN SPELLED. It is the size of the
    // rail's row pool: fewer and the panel has slots it could have filled,
    // more and the surplus is fetched, counted out of `total` and dropped, so
    // the overflow row says the wrong number.
    const result = await api.children({ scanId, nodeId, limit: MAX_CHILD_ROWS });
    if (seq !== childrenSeq) return;
    if (store.get().scan?.scanId !== scanId) return;
    if (result.ok) store.setChildren({ nodeId, total: result.data.total, rows: result.data.rows });
  } catch {
    // Ambient: nobody asked, so nothing is said. See the box above.
  }
}

const actions: AppActions = {
  startScan(volumeId: string): void {
    void (async () => {
      const handle = await unwrap('Starting the scan', () => api.startScan({ volumeId }));
      if (handle !== null) store.watchScan(handle.jobId, 'scan');
    })();
  },
  chooseFolder(): void {
    void (async () => {
      const handle = await unwrap('Choosing a folder', () => api.chooseFolder());
      // `null` means the dialog was dismissed, which is a CHOICE and not a
      // failure — `unwrap` already cleared the refusal, so there is nothing to
      // show and nothing to do.
      if (handle !== null) store.watchScan(handle.jobId, 'scan');
    })();
  },
  rescan(nodeId?: number): void {
    const scan = store.get().scan;
    if (scan === null) return;
    void (async () => {
      const handle = await unwrap('Rescanning', () =>
        api.rescan({ scanId: scan.scanId, ...(nodeId === undefined ? {} : { nodeId }) }),
      );
      if (handle !== null) store.watchScan(handle.jobId, 'scan');
    })();
  },
  cancelJob(jobId: string): void {
    void command('Cancelling', () => api.cancelJob({ jobId }));
  },

  reroot(nodeId: number): void {
    // ⚠️ THE ONLY PLACE THAT RECORDS A VISIT. back()/forward() move the cursor
    // without visiting — routing them through here would truncate the forward
    // stack on every ⌘], which is precisely the incumbent bug P1.1 names.
    history.visit(nodeId);
    void loadTreemap(nodeId);
  },
  toPicker(): void {
    // The map is going away and `toPicker` nulls `details` with it; a request
    // still queued for a tile on it would refill the slot after the screen has
    // changed.
    cancelHoverDetails();
    store.toPicker();
  },

  // ⚠️ THE TWO CURSORS, AND THEY ARE TWO ACTIONS. `store.ts`'s header explains
  // why collapsing them is the mistake this design is shaped to prevent.
  hover(nodeId: number | null): void {
    store.hover(nodeId);
  },
  focus(nodeId: number | null): void {
    store.focus(nodeId);
  },

  // --- The treemap's chrome (additive era: persisted, not yet re-requesting) --

  setColourMode(mode: ColourMode): void {
    void (async () => {
      const prefs = await unwrap('Saving the colour mode', () => api.setPrefs({ colourMode: mode }));
      if (prefs !== null) store.setPrefs(prefs);
    })();
  },
  setFilter(text: string): void {
    store.setFilter(text);
  },
  setDepth(depth: number): void {
    void (async () => {
      const prefs = await unwrap('Saving the depth', () => api.setPrefs({ depth }));
      if (prefs !== null) store.setPrefs(prefs);
      // Depth is a layout parameter (ruling 5): re-request at the current
      // root so the control acts immediately rather than on the next zoom.
      const root = store.get().treemap?.rootId ?? store.get().scan?.rootId;
      if (root !== undefined) void loadTreemap(root);
    })();
  },

  // --- Selection --------------------------------------------------------------

  select(nodeIds: number[]): void {
    store.setSelection(nodeIds);
  },
  toggleSelect(nodeId: number): void {
    const current = store.get().selectedIds;
    const next =
      current.indexOf(nodeId) === -1
        ? [...current, nodeId]
        : current.filter((id) => id !== nodeId);
    store.setSelection(next);
  },
  clearSelection(): void {
    store.clearSelection();
  },

  collect(nodeIds: number[]): void {
    const scan = store.get().scan;
    if (scan === null) return;
    void (async () => {
      const state = await unwrap('Staging', () =>
        api.addToCollector({ scanId: scan.scanId, nodeIds }),
      );
      if (state !== null) store.setCollector(state);
    })();
  },
  uncollect(itemIds: string[]): void {
    void (async () => {
      const state = await unwrap('Removing', () => api.removeFromCollector({ itemIds }));
      if (state !== null) store.setCollector(state);
    })();
  },
  clearCollector(): void {
    void (async () => {
      const state = await unwrap('Clearing', () => api.clearCollector());
      if (state !== null) store.setCollector(state);
    })();
  },
  emptyCollector(): void {
    // ⚠️ THE SECOND CONFIRMATION BELONGS IN FRONT OF THIS CALL AND IT IS NOT
    // HERE YET, because the collector tray is Phase 2 (`docs/tasks.md` P1.2:
    // "deletion is impossible without an explicit second confirmation step").
    // The action is wired so the channel is exercised; nothing in this phase's
    // UI can reach it, and main refuses a mock scan outright regardless.
    void (async () => {
      const handle = await unwrap('Emptying the collector', () => api.emptyCollector());
      // ⚠️ 'delete', SO THE SCREEN DOES NOT MOVE. `watchScan` takes the result
      // screen on a SCAN (the provisional map lives there); a delete has no map
      // to show and the user is already looking at the one they staged from.
      if (handle !== null) store.watchScan(handle.jobId, 'delete');
    })();
  },

  revealInFinder(nodeId: number): void {
    const scan = store.get().scan;
    if (scan === null) return;
    void command('Showing in Finder', () => api.revealInFinder({ scanId: scan.scanId, nodeId }));
  },
  openInTerminal(nodeId: number): void {
    const scan = store.get().scan;
    if (scan === null) return;
    void command('Opening Terminal', () => api.openInTerminal({ scanId: scan.scanId, nodeId }));
  },
  openFdaSettings(): void {
    void command('Opening System Settings', () => api.openFdaSettings());
  },
};

// --- Navigation history -----------------------------------------------------

/**
 * One `History` per snapshot, recreated on every `scan:ready` — node ids
 * address exactly one snapshot, so a trail that survived a rescan would be a
 * list of ids into a tree that no longer exists.
 */
let history = new History();

// --- Views ------------------------------------------------------------------

/**
 * The one place the wire map meets the engine. The wire's cells carry
 * `sizeBytes: number` where the engine's carry `size: bigint`, so the two are
 * not structurally assignable — but `hitTestTreemap` and `cellsInRect` read
 * only rects, depths and offsets [verified: source, engine
 * layout/rect-hittest.ts], which both shapes carry identically. The casts are
 * narrow and live here because `views/contracts.ts` says the adapter belongs
 * to main. (The zoom trio needs no cast at all — its input type is the
 * engine's own structural `TransitionCell`, which a wire cell satisfies.)
 */
const treemap = createTreemapView({
  hitTest: (map, x, y) => hitTestTreemap(map as unknown as TreemapLayout, x, y),
  cellsInRect: (map, x0, y0, x1, y1, out) =>
    engineCellsInRect(map as unknown as TreemapLayout, x0, y0, x1, y1, out),
  formatBytes,
  labelMode,
  headerHeight,
  padForDepth,
  actions,
  onViewportChange: (w, h) => {
    viewportW = w;
    viewportH = h;
    // ⚠️ THE DEBOUNCE IS MAIN'S, by the dep's own contract: a ResizeObserver
    // fires per frame of a window drag, and each tick here lays out a whole
    // volume over IPC. The view stretches its current cells affinely in the
    // meantime, so the picture tracks the drag and the layout settles after.
    if (viewportTimer !== 0) clearTimeout(viewportTimer);
    viewportTimer = window.setTimeout(() => {
      viewportTimer = 0;
      const root = store.get().treemap?.rootId ?? store.get().scan?.rootId;
      if (root !== undefined) void loadTreemap(root);
    }, 150);
  },
  zoom: { matchCells, interpolateCells, ease: cubicBezier(0.22, 0.61, 0.36, 1) },
  provisional: { layout: layoutProvisional, order: orderTops },
});

// --- The keyboard's map-level verbs (I1's proposals, applied) ---------------

type Treemap = NonNullable<AppState['treemap']>;

/** The depth-1 slice. `depthOffsets[d]..depthOffsets[d+1]` is depth d. */
function topSlice(map: Treemap): readonly [number, number] {
  return [map.depthOffsets[1] ?? 1, map.depthOffsets[2] ?? map.cells.length];
}

/** ⌘↓: the largest real child of the current root. */
function descendLargest(): void {
  const map = store.get().treemap;
  if (map === null) return;
  const [from, to] = topSlice(map);
  let best = -1;
  let bestBytes = -1;
  for (let i = from; i < to; i += 1) {
    const cell = map.cells[i];
    // ⚠️ SCANNED RATHER THAN TAKING cells[from]. The fold and the hidden tile
    // are depth-1 cells too, and where they sit in the run is the layout's
    // business — a call site that assumed "first is largest" would one day
    // zoom into hidden space, which is not a place.
    if (cell === undefined || cell.kind !== 'node' || cell.nodeId < 0) continue;
    if (cell.sizeBytes > bestBytes) {
      bestBytes = cell.sizeBytes;
      best = i;
    }
  }
  const cell = best < 0 ? undefined : map.cells[best];
  if (cell !== undefined) actions.reroot(cell.nodeId);
}

/** The arrows, with the tree standing down. Siblings only, by the engine's design. */
function moveCursor(dir: NavDirection): void {
  const state = store.get();
  const map = state.treemap;
  if (map === null) return;
  const fromCell = state.focusId === null ? -1 : treemap.cellForNode(state.focusId);
  let target: number | null;
  if (fromCell < 0) {
    // No cursor yet: the first arrow LANDS it rather than moving it.
    const [from, to] = topSlice(map);
    target = null;
    for (let i = from; i < to; i += 1) {
      const c = map.cells[i];
      if (c !== undefined && c.kind === 'node' && c.nodeId >= 0) {
        target = i;
        break;
      }
    }
  } else {
    // The same cast main already makes for hitTestTreemap/cellsInRect:
    // nearestCell reads parentCell, depth, the rect and depthOffsets only —
    // never `size` [verified: source, layout/rect-hittest.ts].
    target = nearestCell(map as unknown as TreemapLayout, fromCell, dir);
  }
  if (target === null) return;
  const cell = map.cells[target];
  if (cell !== undefined && cell.kind === 'node' && cell.nodeId >= 0) actions.focus(cell.nodeId);
}

/** What the bin keys act on: the selection, else the tile under the cursor. */
function binSubjects(state: Readonly<AppState>): number[] {
  if (state.selectedIds.length > 0) return [...state.selectedIds];
  // ⚠️ THE HOVER HALF IS READ FROM THE MAP, NOT FROM `highlightId`.
  // Nothing dispatches `actions.hover` on this branch — the hover cursor
  // deliberately never enters the store — so `highlightId(state)` is `focusId`
  // and only `focusId`. Re-asking is exact and costs one call per keypress.
  {
    const index = treemap.pointerCell();
    const cell = index <= 0 ? undefined : state.treemap?.cells[index];
    if (cell !== undefined && cell.kind === 'node' && cell.nodeId >= 0) return [cell.nodeId];
  }
  return state.focusId === null || state.focusId < 0 ? [] : [state.focusId];
}

// --- The Phase 3 surfaces: preview, confirm, menu, collector ----------------

const preview = createPreviewPanel({
  formatBytes,
  iconSrc: (nodeId, px) => iconSrc(store.get().scan?.scanId ?? '', nodeId, px),
  requestDetails: (nodeId) => {
    void loadDetails(nodeId);
  },
});
const confirm = createConfirmSheet({
  formatBytes,
  // The risk rule, injected so the claim has exactly one source (the engine
  // table the tiles are classified by). Optional in ConfirmDeps; wired here.
  regenerates,
  onAccept: () => {
    actions.emptyCollector();
  },
});
const menu = createContextMenu({
  actions,
  onPreview: (id) => {
    preview.open(id);
  },
});
const collector = createCollectorView({
  actions,
  formatBytes,
  openConfirm: (items, totalBytes) => {
    confirm.open(items, totalBytes);
  },
});

const settings = createSettingsSheet({
  openFdaSettings: () => {
    actions.openFdaSettings();
  },
  // Asks main for a fresh answer when the user returns from System Settings.
  // Main invalidates its cache when it OPENS the pane (the Phase 4 audit's
  // one-line fix), so this genuinely re-probes rather than replaying `denied`.
  refreshFda: () => {
    void (async () => {
      const fda = await unwrap('Checking permissions', () => api.fdaStatus());
      if (fda !== null) store.setFda(fda);
    })();
  },
  // About's only route since the design review took the version chip out of
  // the titlebar (finding 10). `openAbout` is a hoisted function declaration
  // and `about` is only read inside its body, so this needs no reordering of
  // the consts below. The proper macOS app-menu item remains the right fix and
  // stays recorded as a known-open — it is a main-process change, not a
  // design pass.
  openAbout: () => {
    void openAbout();
  },
});

const about = createAboutSheet();

async function openAbout(): Promise<void> {
  const info = await unwrap('Reading version', () => api.about());
  if (info !== null) about.open(info);
}

/**
 * The keyboard actions `AppActions` does not carry yet. The map has been
 * complete since Phase 2 so it could be reviewed against docs/accessibility.md;
 * Phase 3 makes preview/closePreview/isPreviewOpen real, which is what makes
 * Escape's ordered chain (menu → sheet → preview → up a level → picker)
 * resolvable — the menu and the sheet swallow their own Escapes first.
 */
const inspectorExtras: Partial<InspectorExtras> = {
  back(): void {
    const id = history.back();
    if (id !== null) void loadTreemap(id);
  },
  forward(): void {
    const id = history.forward();
    if (id !== null) void loadTreemap(id);
  },
  preview: (nodeId) => {
    preview.open(nodeId);
  },
  closePreview: () => {
    preview.close();
  },
  isPreviewOpen: () => preview.isOpen(),
  settings: () => {
    settings.open();
  },
  // The a11y sweep's additions: the tree can now see and close the three
  // modal surfaces (its Escape branches were inert without these), and
  // Shift+F10 / the menu key open the context menu anchored at the focused
  // row's element rather than at a pointer that is somewhere else entirely.
  isMenuOpen: () => menu.isOpen(),
  isSheetOpen: () => confirm.isOpen(),
  isSettingsOpen: () => settings.isOpen(),
  closeMenu: () => {
    menu.close();
  },
  closeSheet: () => {
    confirm.close();
  },
  closeSettings: () => {
    settings.close();
  },
  openContextMenu: (nodeId, at) => {
    const state = store.get();
    // The per-layout nodeId→cell map replaces the old linear arcs.find — the
    // index the accessibility known-open asked for, doing double duty here.
    const idx = state.treemap === null ? -1 : treemap.cellForNode(nodeId);
    const cell = idx >= 0 ? state.treemap?.cells[idx] : undefined;
    menu.openForElement(at, subjectForArc(cell, state.scan !== null));
  },
};

const feedback = createFeedbackView({ actions, formatBytes });

/**
 * The screens are a view like any other: `store.screen` is the state, and
 * toggling `hidden` on the two sections is its whole render. The window is
 * refitted when the screen actually changes, never per notification.
 */
let lastScreen: 'picker' | 'result' | null = null;
const screens: View = {
  render(state): void {
    el(IDS.screenPicker).toggleAttribute('hidden', state.screen !== 'picker');
    el(IDS.screenResult).toggleAttribute('hidden', state.screen !== 'result');
    if (state.screen !== lastScreen) {
      lastScreen = state.screen;
      void command('Fitting the window', () =>
        api.fitWindow({ screen: state.screen, contentHeight: document.body.scrollHeight }),
      );
    }
  },
};

const toolbar = createToolbarView({ actions });

const views: View[] = [
  screens,
  feedback,
  createRefusalView({ actions }),
  createPickerView({ actions, feedback, formatBytes }),
  // Bars before the views hosted inside them, so their visibility settles
  // first (R2's proposal, applied as proposed).
  toolbar,
  createStatusBarView({ formatBytes }),
  createBreadcrumbView({ actions }),
  treemap,
  createInspectorView({ actions, extras: inspectorExtras }),
  collector,
  preview,
  confirm,
  menu,
  settings,
  about,
];

function render(): void {
  const state = store.get();
  for (const view of views) view.render(state);
}

/**
 * The hover frame.
 *
 * ⚠️ ONE OBJECT, MUTATED IN PLACE, NEVER RE-ALLOCATED. Sixty times a second for
 * ten seconds is six hundred objects if this is built per frame, against a
 * criterion that is "the heap is flat across that sweep". A hover handler that
 * allocates per move passes a short test and degrades over a minute of real use
 * — which is exactly the duration of the interaction the product is built
 * around, so the short test is the one that lies.
 */
const frame: HoverFrame = {
  cellIndex: -1,
  nodeId: -1,
  name: '',
  sizeBytes: 0,
  percentOfRoot: 0,
  isFold: false,
  foldedCount: 0,
};

/**
 * Arm, re-arm or stand down the settle request for the tile under the pointer.
 *
 * Called once per frame from the loop below, and its whole cost in the common
 * case is one integer comparison — the subject is the same tile it was last
 * frame for all but a handful of frames in a sweep.
 *
 * ⚠️ IT IS NOT CALLED WHEN THE POINTER LEAVES THE MAP, AND THAT IS DECISION D4
 * RATHER THAN AN OVERSIGHT. The rail retains the last pointer subject precisely
 * so the walk from the map to its buttons does not change what the panel is
 * about, so the pending read for that subject must survive the walk too — it
 * fills the path line behind the user while they arrive. Re-entering the map on
 * the same tile then asks nothing, because `hoverDetailsNode` still names it.
 */
function scheduleHoverDetails(nodeId: number): void {
  if (nodeId === hoverDetailsNode) return;
  hoverDetailsNode = nodeId;
  if (hoverDetailsTimer !== 0) clearTimeout(hoverDetailsTimer);
  hoverDetailsTimer = 0;

  // A fold or hidden space: `-1` is the wire's "nothing here to address", and
  // there is no path to read for something that is not a node.
  if (nodeId < 0) return;

  hoverDetailsTimer = window.setTimeout(() => {
    hoverDetailsTimer = 0;
    // ⚠️ THE PREVIEW OWNS THE DETAILS SLOT WHILE IT IS UP, AND ONLY THAT ONE.
    // The panel renders from the same `state.details`, it has a TIMEOUT for a
    // read that never lands, and it is the surface the user actually asked
    // for — an ambient read queued behind its one would be a hover making a
    // dialog say "the details never came". ⚠️ THE GATE MOVED INSIDE THE TIMER
    // RATHER THAN GAINING A SECOND COPY: nothing but the rail reads the child
    // list, so there is no slot for it to contend for, and a gate that
    // suppressed both would leave the rail short of rows for as long as a
    // preview happened to be open over it.
    if (!preview.isOpen()) void loadHoverDetails(nodeId);
    void loadHoverChildren(nodeId);
  }, HOVER_DETAILS_MS);
}

/**
 * Drop a pending settle request, for a map or a screen that is going away.
 *
 * ⚠️ AND DROP THE ANSWER THAT ALREADY LANDED, WHICH THE DETAILS SLOT DID NOT
 * NEED. `store.applyScanReady` and `store.toPicker` both null `details`
 * themselves; the child list is nulled there too, and this clears the one case
 * neither covers — a map torn down without a screen change. A `ChildList` left
 * behind names a node id, and node ids renumber.
 */
function cancelHoverDetails(): void {
  if (hoverDetailsTimer !== 0) clearTimeout(hoverDetailsTimer);
  hoverDetailsTimer = 0;
  hoverDetailsNode = -1;
  store.setChildren(null);
}

function renderHover(): void {
  const state = store.get();
  const map = state.treemap;

  // Nothing drawn: the inspector RESETS rather than keeping stale numbers on
  // screen. `docs/tasks.md` P0.5 lists this as an acceptance criterion, because
  // leaving the last tile's figures up is what makes a hover UI feel broken —
  // the numbers look live and are not.
  if (map === null) {
    for (const view of views) view.renderHover?.(state, null);
    return;
  }

  // ⚠️ THE FIRST THING THE FRAME DOES, BEFORE ANY VIEW WRITES TO THE DOM. It
  // reads the well's bounding rect; a read after a write forces a reflow.
  //
  // ⚠️ AND IT ANSWERS FOR ALL THREE "no subject" CASES AT ONCE — the pointer is
  // off the well, a zoom is in flight, or the point is bare canvas (the root
  // cell, which covers the viewport and is never painted). They were three
  // branches here and are one number now, because the view is the only party
  // that can tell them apart honestly.
  const cellIndex = treemap.pointerCell();
  if (cellIndex <= 0) {
    for (const view of views) view.renderHover?.(state, null);
    return;
  }
  const cell = map.cells[cellIndex];
  if (cell === undefined) {
    for (const view of views) view.renderHover?.(state, null);
    return;
  }

  frame.cellIndex = cellIndex;
  frame.nodeId = cell.nodeId;
  frame.name = cell.name;
  frame.sizeBytes = cell.sizeBytes;
  frame.percentOfRoot =
    map.rootSizeBytes > 0 ? (cell.sizeBytes / map.rootSizeBytes) * 100 : 0;
  frame.isFold = cell.kind === 'smaller';
  frame.foldedCount = cell.foldedCount;

  // The one thing in this loop that can end in an IPC call, and only after the
  // pointer has stopped for `HOVER_DETAILS_MS`. See `scheduleHoverDetails`.
  scheduleHoverDetails(cell.nodeId);

  for (const view of views) view.renderHover?.(state, frame);
}

function tick(): void {
  renderHover();
  requestAnimationFrame(tick);
}

// --- IPC events (main → store) ----------------------------------------------

function wireEvents(): void {
  api.onVolumes((volumes) => store.setVolumes(volumes));
  api.onJob((job) => store.applyJob(job));
  api.onScanProgress((progress) => store.applyProgress(progress));
  api.onScanReady((ready) => {
    store.applyScanReady(ready);
    // ⚠️ AND A QUEUED SETTLE REQUEST DIES WITH THE OLD SNAPSHOT. Node ids
    // renumber, so a timer armed for node 42 of the tree that just went away
    // would read node 42 of the new one — a different file, arriving under
    // whatever the rail is showing. `loadHoverDetails` also drops an ANSWER
    // whose scan has changed; this drops the QUESTION, which is cheaper and
    // covers the request that had not gone out yet.
    cancelHoverDetails();
    // A fresh snapshot means fresh node ids: the old trail addresses a tree
    // that no longer exists, so the history starts over at the new root.
    history = new History();
    history.visit(ready.rootId);
    // A scan landing is the one moment a layout is asked for without anybody
    // clicking: the result screen has to have something on it.
    void loadTreemap(ready.rootId);
  });
  api.onCollector((collector) => store.setCollector(collector));
}

// --- Boot -------------------------------------------------------------------

async function boot(): Promise<void> {
  // ⚠️ THE VERSION CHIP IS GONE FROM THE CHROME (design review, finding 10:
  // "a build number is shipping" in the user's titlebar). The number itself is
  // NOT lost and must not be: `views/about.ts` prints it from `api.about()`,
  // which `src/main/ipc.ts` feeds from the same `__APP_VERSION__` Vite
  // substitutes — so the anti-drift argument this block used to carry still
  // holds, one surface further in. About's route is now the settings sheet.
  store.subscribe(render);
  wireEvents();

  // "All disks" — the one pointer route back to the picker. The keyboard map
  // already covers it (Escape, at the end of its ordered chain); this is its
  // mouse twin, and wiring it here deletes the sheet's dead-control hiding
  // rule per the design agent's report.
  el(IDS.backToPicker).addEventListener('click', () => {
    actions.toPicker();
  });

  // ⚠️ THE DOCUMENT-LEVEL KEYBOARD, the Phase 4 audit's biggest finding: the
  // whole map used to hang off the inspector tree, which is HIDDEN on the
  // picker — so ⌘O and ⌘, were dead exactly where a keyboard user starts. The
  // tree's own handler still runs first for tree-local keys and calls
  // preventDefault, which is the signal to stand down here; this handler picks
  // up only what is meaningful without tree focus.
  document.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    // R1's cancelGesture, wired per I1's proposal: a live gesture is
    // abandoned BEFORE the chain is consulted and that press is SPENT —
    // Escape must not both drop the marquee and clear the filter.
    if (event.key === 'Escape' && treemap.cancelGesture()) {
      event.preventDefault();
      return;
    }
    const state = store.get();
    const context: KeyContext = {
      screen: state.screen,
      menuOpen: menu.isOpen(),
      sheetOpen: confirm.isOpen(),
      settingsOpen: settings.isOpen(),
      previewOpen: preview.isOpen(),
      atRoot: state.crumbs.length <= 1,
      filterActive: state.filter !== '',
      hasSelection: state.selectedIds.length > 0,
      inFormField: isFormField(document.activeElement),
      // ⚠️ ALWAYS false HERE, AND THAT IS THE WHOLE FIELD. The tree's handler
      // runs first and preventDefaults what it claims, so an arrow reaching
      // this listener is an arrow the tree declined.
      treeHasFocus: false,
    };
    const action = mapKey(event, context);
    if (action === null) return;
    switch (action) {
      case 'close-menu':
        menu.close();
        break;
      case 'close-sheet':
        confirm.close();
        break;
      case 'close-settings':
        settings.close();
        break;
      case 'close-preview':
        preview.close();
        break;
      case 'to-picker':
        actions.toPicker();
        break;
      case 'up':
      case 'enclosing-folder': {
        // One arm for both: ⌘↑ without tree focus used to fall to `default`
        // and die (I1's finding); the crumbs answer either way.
        //
        // ⚠️ NOT `crumbs[length - 2]` ANY MORE. The parent may be a crumb the
        // map READ THROUGH, and re-rooting there redraws the identical
        // picture — a press that costs a layout and shows nothing, four times
        // over a Library/Application Support/Vendor/Data chain.
        // `upTargetFrom` skips the run, never passes crumb 0, and answers
        // null only at the root, where there is nowhere above. `null` rather
        // than a falsy check is load-bearing: the volume root is arena index 0.
        const target = upTargetFrom(state.crumbs);
        if (target !== null) actions.reroot(target);
        break;
      }
      case 'history-back':
        inspectorExtras.back?.();
        break;
      case 'history-forward':
        inspectorExtras.forward?.();
        break;
      case 'rescan':
        actions.rescan();
        break;
      case 'scan-folder':
        actions.chooseFolder();
        break;
      case 'settings':
        settings.open();
        break;
      case 'nav-up':
        moveCursor('up');
        break;
      case 'nav-down':
        moveCursor('down');
        break;
      case 'nav-left':
        moveCursor('left');
        break;
      case 'nav-right':
        moveCursor('right');
        break;
      case 'descend-largest':
        descendLargest();
        break;
      case 'colour-size':
        actions.setColourMode('size');
        break;
      case 'colour-kind':
        actions.setColourMode('kind');
        break;
      case 'focus-filter':
        toolbar.focusFilter();
        break;
      case 'clear-filter':
        actions.setFilter('');
        break;
      case 'clear-selection':
        actions.clearSelection();
        break;
      case 'collect': {
        const ids = binSubjects(state);
        if (ids.length > 0) actions.collect(ids);
        break;
      }
      case 'uncollect': {
        const wanted = new Set(binSubjects(state));
        const itemIds: string[] = [];
        for (const item of state.collector.items) {
          // `nodeId` is -1 when the numbering snapshot is gone (rescan) or
          // the row arrived by drop; `wanted` never contains -1, so quiet
          // rows simply never match. The chips' own remove buttons cover
          // them.
          if (wanted.has(item.nodeId)) itemIds.push(item.itemId);
        }
        if (itemIds.length > 0) actions.uncollect(itemIds);
        break;
      }
      default:
        // Tree-local actions (row movement, descend, reroot, preview) need
        // the tree's cursor; without tree focus there is no honest subject,
        // so they are left to the tree.
        return;
    }
    event.preventDefault();
  });

  const chart = el(IDS.chart);
  // The context menu, from the chart. The subject is the HIGHLIGHT — the
  // store's `hoverId ?? focusId` — not the pointer alone: a keyboard user who
  // navigated to a row and then right-clicks (or later, presses the menu key)
  // must get the node their cursor is on, not a disabled menu. The Phase 4
  // audit found `highlightId()` exported with zero call sites; this is the
  // call site it was written for.
  chart.addEventListener('contextmenu', (event: MouseEvent) => {
    event.preventDefault();
    const state = store.get();
    const subjectId = highlightId(state);
    const idx =
      subjectId === null || state.treemap === null ? -1 : treemap.cellForNode(subjectId);
    const cell = idx >= 0 ? state.treemap?.cells[idx] : undefined;
    menu.openAt(event.clientX, event.clientY, subjectForArc(cell, state.scan !== null));
  });
  // ⚠️ THE POINTER LISTENERS ARE NOT HERE, AND THE COMMENT THAT USED TO SAY SO
  // WAS THE DEFECT. It read "attached to the chart's WELL" above two lines that
  // measured `#chart` — a sentence that was true of the intent and false of the
  // code, on the file nobody re-reads. The well is `views/treemap.ts`'s own
  // element, built by it and inset 8px inside this one by `--tm-well-pad`, so
  // the listeners, the `pointerleave` that resets the inspector, and the single
  // client→layout conversion all live there. This file asks
  // `treemap.pointerCell()` and never holds a coordinate.
  //
  // `contextmenu` above stays: it hands `event.clientX/clientY` STRAIGHT to
  // `menu.openAt`, which places a popup in viewport coordinates. That is not a
  // conversion into the map's space and there is nothing here to get wrong.

  // The picker turns volume watching ON when it appears. `docs/tasks.md` P0.4
  // requires the list to survive a disk being plugged in while the screen is
  // open, and nothing else in the app cares — so it is a subscription with a
  // scope rather than something main does unconditionally.
  void command('Watching for disks', () => api.watchVolumes({ on: true }));

  const [volumes, prefs, jobs] = await Promise.all([
    unwrap('Listing disks', () => api.listVolumes()),
    unwrap('Reading settings', () => api.getPrefs()),
    unwrap('Reading jobs', () => api.listJobs()),
  ]);
  if (volumes !== null) store.setVolumes(volumes);
  if (prefs !== null) store.setPrefs(prefs);
  if (jobs !== null) store.setJobs(jobs);

  // Full Disk Access is PROBED, never prompted for — `docs/tasks.md` P2.1:
  // "permission prompts at first launch are how utilities lose users". The
  // answer only decides whether the explanatory panel is offered later.
  const fda = await unwrap('Checking permissions', () => api.fdaStatus());
  if (fda !== null) store.setFda(fda);

  render();
  requestAnimationFrame(tick);
}

void boot();
