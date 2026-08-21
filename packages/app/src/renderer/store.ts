/**
 * store.ts — the renderer's pure state store.
 *
 * Holds everything the UI renders. No DOM, no IPC — `main.ts` subscribes and
 * feeds it events, the views read it. Every time-dependent method takes an
 * explicit `now`, so ordering is testable without sleeping.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE TWO-CURSORS RULE. READ THIS BEFORE TOUCHING `hoverId` OR        │
 * │  `focusId`, AND ESPECIALLY BEFORE "SIMPLIFYING" THEM INTO ONE FIELD.     │
 * │                                                                          │
 * │  There are TWO INDEPENDENT CURSORS (`docs/accessibility.md`):            │
 * │                                                                          │
 * │      POINTER  — driven by the mouse    — `hoverId`                       │
 * │      KEYBOARD — driven by the key map  — `focusId`                       │
 * │                                                                          │
 * │  THE CHART HIGHLIGHTS `hoverId ?? focusId`. The pointer wins while it    │
 * │  has a subject; the keyboard cursor shows through whenever it does not.  │
 * │  `highlightId()` below is the single place that expression is written.   │
 * │                                                                          │
 * │  They exist at once and REGULARLY DISAGREE — a keyboard user's cursor    │
 * │  sits on one arc while the mouse rests over another. Collapsing them     │
 * │  into one "selection" produces an interface where moving the mouse       │
 * │  silently relocates the keyboard cursor, so the next arrow key moves     │
 * │  from somewhere the user did not put it. That is not a small bug: it is  │
 * │  the whole keyboard model becoming unusable the moment a mouse is        │
 * │  nudged, and it is invisible to anyone testing with a mouse.             │
 * │                                                                          │
 * │  It is also why the focus treatment is CREAM and the accent is reserved  │
 * │  for selection (`docs/design.md`): two cursors need two visual           │
 * │  languages, or the user cannot tell which one their next keystroke will  │
 * │  act on.                                                                 │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ORCHESTRATOR-OWNED FROM THE END OF THIS PHASE (AGENTS.md). Agents propose
 * changes in their report rather than making them.
 */

import type {
  ChildRowWire,
  CollectorState,
  Crumb,
  FdaStatus,
  Job,
  JobKind,
  NodeDetails,
  Prefs,
  ScanProgress,
  ScanReady,
  TreemapWire,
  VolumeSummary,
} from '../shared/ipc.js';

/**
 * One node's children, as `tree:children` answered them.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT CARRIES THE NODE IT IS ABOUT, AND THAT IS THE WHOLE POINT OF THE   │
 * │  WRAPPER. `ChildListWire` is `{total, rows}` — an answer with no subject  │
 * │  in it — and this slot is filled by an AMBIENT request that lands after   │
 * │  the pointer has moved on. Without the id, the rail would paint whatever  │
 * │  arrived last under whatever it is showing now, which is exactly the      │
 * │  failure `detailsAreFor` exists to stop one field over.                   │
 * │                                                                          │
 * │  ⚠️ AND IT CANNOT CHECK THE SNAPSHOT, for the reason `NodeDetails` cannot │
 * │  either: node ids RENUMBER on a rescan, so node 42 of the old arena and   │
 * │  node 42 of the new one are indistinguishable here. The scan check is     │
 * │  `main.ts`'s — it captures the scanId with the request — and this slot is │
 * │  nulled outright when a new snapshot lands.                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface ChildList {
  /** The node these rows are the children OF. */
  nodeId: number;
  /**
   * How many children that node has in total.
   *
   * ⚠️ NOT `rows.length`, AND NOT THE TILE'S `closedCount`. The first would
   * make a truncated list lie by omission — the overflow row is what stops
   * that. The second counts what the LAYOUT closed, which on a tile whose
   * interior read through is a different folder's children entirely. See
   * `ChildListWire` in `shared/ipc.ts`.
   */
  total: number;
  /** The largest `MAX_CHILD_ROWS` of them, largest first. */
  rows: readonly ChildRowWire[];
}

/** Which screen is up. A closed union, so a third is a compile error, not a blank window. */
export type Screen = 'picker' | 'result';

/**
 * A refusal, held as STATE rather than thrown or toasted.
 *
 * ⚠️ REFUSALS ARE DATA IN THIS PRODUCT, and that is a design decision with a
 * name: `docs/tasks.md` P1.2 requires a refused deletion to say why ON THE ROW
 * rather than silently doing nothing, and P2.1 requires a permission shortfall
 * to be explained where the user notices it. A toast that expires is the wrong
 * shape for both — the user is meant to act on these, and a message that
 * vanishes while they are reading it is worse than none.
 */
export interface Refusal {
  message: string;
  /** The raw text, shown behind a disclosure. May contain a path; never inline. */
  detail?: string;
  /** When it happened, so a stale one can be aged out deliberately. */
  at: number;
}

export interface AppState {
  screen: Screen;

  // --- The picker -----------------------------------------------------------
  volumes: VolumeSummary[];
  /** True once `volumes:list` has answered, so "empty" and "not yet" differ. */
  volumesLoaded: boolean;

  // --- Work -----------------------------------------------------------------
  jobs: Job[];
  /**
   * The scan currently being watched, if any.
   *
   * ⚠️ ONE, NOT A MAP. Two scans at once is a state this UI does not have a
   * screen for, and modelling it would be building for a feature nobody asked
   * for — the honest constraint is that starting a scan replaces the one you
   * were watching.
   */
  activeScanJobId: string | null;
  /** The last counters pushed for `activeScanJobId`. `null` between scans. */
  progress: ScanProgress | null;
  /**
   * How many directories the scanner was refused, from the last tick of the
   * scan that produced `scan`.
   *
   * ⚠️ THIS OUTLIVES `progress` ON PURPOSE, AND IT IS THE ONLY SOURCE. The
   * hidden-space tile has to say "3 folders unreadable" beside its "Grant
   * access" route, and the frozen manifest carries only `hiddenBytes` — a
   * quantity, not a count. `denied` is a first-class scanner counter
   * (`docs/scanner-contract.md`, the `done` message) that reaches the renderer
   * on `scan:progress` and was thrown away with the rest of the counters when
   * the scan ended. Reading the FROZEN FORMAT for it instead would be a format
   * revision; keeping the number the scanner already sent is not.
   *
   * Cleared by `watchScan`, not by `applyScanReady` or `applyJob` — those two
   * are what end a scan, and this is the one counter whose usefulness starts
   * there rather than stopping there.
   */
  deniedCount: number;

  // --- The result screen ----------------------------------------------------
  /** The reconciliation the result screen states. `null` before a scan lands. */
  scan: ScanReady | null;
  /**
   * THE one treemap the renderer holds.
   *
   * ⚠️ ONE, AND IT IS REPLACED WHOLESALE — on every re-root, and (unlike the
   * sunburst it replaced) on every window resize too, because a treemap is
   * laid out against a PIXEL viewport. `docs/design.md` §"the v2 boundary"
   * rules out the tempting alternative explicitly: do not move the tree into
   * the renderer to make something easier. Main holds the tree; this holds a
   * picture of one root of it.
   */
  treemap: TreemapWire | null;
  crumbs: Crumb[];
  /** The inspector's answer for the settled node. Not for the hovered one. */
  details: NodeDetails | null;
  /**
   * The children of ONE node, for the rail's list.
   *
   * ⚠️ THE SECOND SOURCE FOR THAT LIST, AND THE ONLY ONE THAT ANSWERS FOR A
   * TILE THE LAYOUT CLOSED. `views/inspector.ts` derives its rows from the
   * cells the map DREW, which is exact, costs no IPC — and is silent for the
   * MEDIAN tile: 23 of 34 pointable tiles at the shipped viewport show zero
   * rows `[verified: run 2026-08-18]`. Filled by the same 200 ms hover settle
   * that fills `details`, and read only where the map drew nothing.
   *
   * ⚠️ IT IS NOT CLEARED BY `setTreemap`, on `details`' own precedent. A
   * re-root or a resize makes new CELLS over the same ARENA, so a list keyed
   * on a node id is still true; `ChildList.nodeId` is what makes a stale one
   * harmless rather than wrong.
   */
  children: ChildList | null;

  // --- The two cursors. See the box at the top of this file. ---------------
  /** POINTER. Driven by the mouse. */
  hoverId: number | null;
  /** KEYBOARD. Driven by the key map in `docs/accessibility.md`. */
  focusId: number | null;

  // --- Selection and filter -------------------------------------------------
  /**
   * What the marquee or ⌘click has committed. Arena node ids, never cell
   * indices — a cell index is meaningless the moment the map is relaid.
   *
   * ⚠️ THE LIVE MARQUEE RECTANGLE IS NOT IN HERE, ON PURPOSE (ruling 3,
   * `docs/briefs/treemap-context.md`). It is frame-path state in
   * `lib/pointer.ts`, drawn by the overlay; only the COMMITTED selection
   * dispatches. A rect in the store would notify every view sixty times a
   * second during a drag.
   *
   * ⚠️ A THIRD CURSOR, AND IT IS NOT ONE OF THE TWO IN THE BOX ABOVE. Hover
   * and focus are where the user is LOOKING; this is what they have CHOSEN.
   * Collapsing selection into either is how a mouse-move deletes the wrong
   * thing.
   */
  selectedIds: ReadonlyArray<number>;
  /**
   * ⌘F's text. `''` means no filter.
   *
   * ⚠️ IT NEVER RELAYOUTS (ruling 4). Non-matches dim to 20% fill alpha and
   * stay exactly where they are: branch hue is not positional, so the old
   * "a filtered chart is a different object" objection dissolves, and a map
   * that reflowed as you typed would move the tile you were aiming at.
   */
  filter: string;

  // --- Staging --------------------------------------------------------------
  collector: CollectorState;

  // --- Chrome ---------------------------------------------------------------
  prefs: Prefs;
  fda: FdaStatus | null;
  refusal: Refusal | null;
}

const EMPTY_COLLECTOR: CollectorState = {
  items: [],
  totalBytes: 0,
  refusedCount: 0,
  lastOutcome: null,
};

/**
 * One shared empty selection.
 *
 * So that clearing an already-empty selection allocates nothing and — more to
 * the point — compares identical, which is what lets `clearSelection` skip the
 * notify. Esc is on the clear-selection chain and is pressed a great deal.
 */
const NO_SELECTION: ReadonlyArray<number> = [];

/**
 * Which node the chart highlights.
 *
 * ⚠️ THE ONE PLACE `hoverId ?? focusId` IS WRITTEN. Exported and pure so the
 * precedence is unit-tested without a DOM, and so that a view reaching for the
 * highlight cannot accidentally write `focusId ?? hoverId` — which would look
 * identical in review and would make the mouse unable to override a keyboard
 * cursor that had been left somewhere.
 */
export function highlightId(state: Readonly<AppState>): number | null {
  return state.hoverId ?? state.focusId;
}

export class Store {
  private state: AppState = {
    screen: 'picker',
    volumes: [],
    volumesLoaded: false,
    jobs: [],
    activeScanJobId: null,
    progress: null,
    deniedCount: 0,
    scan: null,
    treemap: null,
    crumbs: [],
    details: null,
    children: null,
    hoverId: null,
    focusId: null,
    selectedIds: NO_SELECTION,
    filter: '',
    collector: EMPTY_COLLECTOR,
    // ⚠️ THESE MUST MATCH `main/prefs.ts`'s DEFAULTS. They are a first-paint
    // placeholder — `prefs:get` answers moments later and overwrites them —
    // but a mismatch means the first map drawn is at a different depth from
    // every one after it, which reads as a flicker nobody can locate.
    prefs: {
      expandSmaller: false,
      depth: 2,
      minTilePx: 3,
      colourMode: 'size',
    },
    fda: null,
    refusal: null,
  };

  private listeners = new Set<() => void>();

  /**
   * @param now Injected so a test can assert ordering without sleeping, and so
   *   nothing in this file reaches for `Date.now()` directly.
   */
  constructor(private readonly now: () => number = () => Date.now()) {}

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  get(): Readonly<AppState> {
    return this.state;
  }

  // --- The picker -----------------------------------------------------------

  setVolumes(volumes: VolumeSummary[]): void {
    this.state.volumes = volumes;
    this.state.volumesLoaded = true;
    this.notify();
  }

  // --- Work -----------------------------------------------------------------

  /**
   * Apply one job push.
   *
   * ⚠️ REPLACES BY ID, NEVER APPENDS. Jobs are a SET WITH IDENTITY — several
   * can exist at once and each reaches its own terminal state — so a push for
   * job A must update A rather than adding a second row for it. Newest first,
   * matching what `jobs:list` replays, so a reload and a live stream produce
   * the same order.
   */
  applyJob(job: Job): void {
    const index = this.state.jobs.findIndex((j) => j.jobId === job.jobId);
    const next = this.state.jobs.slice();
    if (index === -1) next.unshift(job);
    else next[index] = job;
    this.state.jobs = next;

    // A scan that ended stops being the one being watched, and its counters go
    // with it — a progress line left on screen after a scan finished is the
    // stale-numbers failure P0.5 calls out, one screen earlier.
    if (job.jobId === this.state.activeScanJobId && job.state !== 'running') {
      this.state.activeScanJobId = null;
      this.state.progress = null;
      // ⚠️ AND BACK TO THE PICKER IF THE WATCHED SCAN LEFT NOTHING BEHIND.
      // `watchScan` moves to the result screen at the START of a scan so the
      // provisional map is reachable on the first one; a scan that is cancelled
      // or fails never reaches `applyScanReady`, so without this the user is
      // left on a result screen with no map, no counters and nothing to say
      // why. Escape and "All disks" both still work from there — this is so
      // they do not have to be found.
      if (this.state.scan === null && this.state.screen === 'result') {
        this.state.screen = 'picker';
      }
    }
    this.notify();
  }

  setJobs(jobs: Job[]): void {
    this.state.jobs = jobs;
    this.notify();
  }

  /**
   * A job has started and is the one being watched.
   *
   * ⚠️ A `'scan'` MOVES TO THE RESULT SCREEN AT THE START RATHER THAN AT
   * `scan:ready`, AND THE KIND IS REQUIRED BECAUSE A DELETE MUST NOT.
   * Decision 5 gives a running scan a provisional map, and that map lives on
   * the result screen — so on the FIRST scan of a session it was unreachable:
   * the app sat on the picker for the whole walk and cut to a finished map.
   * `emptyCollector` watches a DELETE through this same method and has no map
   * to show, so an argument is the discriminator rather than a guess.
   *
   * The screen therefore has to stand with `scan === null`, which it does:
   * `views/status-bar.ts` reads `progress` and an optional `treemap`,
   * `views/treemap.ts` paints from `progress`, and the three views that read
   * `state.scan` all guard it. `[verified: source]`
   */
  watchScan(jobId: string, kind: JobKind): void {
    this.state.activeScanJobId = jobId;
    this.state.progress = null;
    // The one place `deniedCount` resets. A new scan has been refused nothing
    // yet, and carrying the last scan's count into a map it does not describe
    // is how the tile ends up making a claim about a different volume.
    this.state.deniedCount = 0;
    if (kind === 'scan') this.state.screen = 'result';
    this.notify();
  }

  /**
   * Apply a counter tick.
   *
   * ⚠️ IGNORES A TICK FOR A SCAN THAT IS NOT THE WATCHED ONE. Cancelling a scan
   * and starting another leaves the first one's last tick in flight, and
   * without this check it would land on the new scan's progress line and count
   * backwards.
   */
  applyProgress(progress: ScanProgress): void {
    if (progress.jobId !== this.state.activeScanJobId) return;
    this.state.progress = progress;
    this.state.deniedCount = progress.denied;
    this.notify();
  }

  // --- The result screen ----------------------------------------------------

  /**
   * A scan landed. This is the transition to the result screen.
   *
   * The layout does NOT arrive with it — `main.ts` asks for one, because the
   * layout depends on prefs the renderer owns (rings, fold threshold) and
   * bundling it here would mean main had to know them.
   */
  applyScanReady(ready: ScanReady): void {
    this.state.scan = ready;
    this.state.screen = 'result';
    this.state.treemap = null;
    this.state.crumbs = [];
    this.state.details = null;
    // ⚠️ AND THE CHILD LIST GOES WITH IT, WHICH IS NOT OPTIONAL. A rescan
    // builds a NEW ARENA and node ids renumber, so a list left behind for
    // node 42 would match node 42 of a different tree by id alone — the one
    // check `ChildList` cannot make for itself.
    this.state.children = null;
    this.state.hoverId = null;
    this.state.focusId = null;
    // ⚠️ THE SELECTION IS CLEARED HERE AND NOWHERE ELSE ON THE RESULT SCREEN.
    // It SURVIVES a re-root (ruling 3) — zooming into a folder must not throw
    // away what you had ticked — but a rescan builds a NEW ARENA, and arena
    // indices renumber. A surviving `selectedIds` would then name whatever
    // happens to sit at those indices in the new tree, and the bin is the
    // route to deletion. Same reason the morph cuts across a rescan.
    this.state.selectedIds = NO_SELECTION;
    this.notify();
  }

  /**
   * Replace the treemap.
   *
   * ⚠️ BOTH CURSORS RESET, AND THE SELECTION DOES NOT. Same split as
   * `applyScanReady`: a re-root or a resize produces a new set of CELLS over
   * the same ARENA, so a cursor pointing at a cell that no longer exists is
   * stale and a selection naming node ids is still exactly right.
   */
  setTreemap(treemap: TreemapWire | null): void {
    this.state.treemap = treemap;
    this.state.hoverId = null;
    this.state.focusId = null;
    this.notify();
  }

  setCrumbs(crumbs: Crumb[]): void {
    this.state.crumbs = crumbs;
    this.notify();
  }

  setDetails(details: NodeDetails | null): void {
    this.state.details = details;
    this.notify();
  }

  /**
   * The children of one node, or `null` to forget the last answer.
   *
   * ⚠️ THE SUBJECT IS PART OF THE VALUE RATHER THAN A SECOND ARGUMENT, so
   * there is no way to write rows into this slot without saying whose they
   * are. See `ChildList`.
   */
  setChildren(children: ChildList | null): void {
    // ⚠️ CLEARING AN ALREADY-EMPTY SLOT NOTIFIES NOBODY, on `clearSelection`'s
    // precedent and for the same reason. `main.ts`'s `cancelHoverDetails` runs
    // on every screen change and every landed scan, usually with nothing to
    // forget, and a notify per call is a full `render()` over every view to
    // set null to null.
    if (this.state.children === null && children === null) return;
    this.state.children = children;
    this.notify();
  }

  toPicker(): void {
    this.state.screen = 'picker';
    this.state.treemap = null;
    this.state.details = null;
    this.state.children = null;
    this.state.hoverId = null;
    this.state.focusId = null;
    this.state.selectedIds = NO_SELECTION;
    this.state.filter = '';
    this.notify();
  }

  // --- The two cursors ------------------------------------------------------

  /**
   * Move the POINTER cursor.
   *
   * ⚠️ IT DOES NOT TOUCH `focusId`. See the box at the top of the file — this
   * is the exact line where the two would get conflated, and the conflation is
   * invisible to anyone testing with a mouse.
   */
  hover(nodeId: number | null): void {
    if (this.state.hoverId === nodeId) return;
    this.state.hoverId = nodeId;
    this.notify();
  }

  /** Move the KEYBOARD cursor. Likewise does not touch `hoverId`. */
  focus(nodeId: number | null): void {
    if (this.state.focusId === nodeId) return;
    this.state.focusId = nodeId;
    this.notify();
  }

  // --- Selection and filter -------------------------------------------------

  /**
   * Replace the committed selection.
   *
   * ⚠️ REPLACES RATHER THAN MERGES, AND THE CALLER OWNS THE ADDITIVE CASE. A
   * ⌘-drag that ADDS and a plain drag that REPLACES are two different user
   * intentions, and a store method that silently unioned would make the plain
   * drag impossible to express.
   */
  setSelection(nodeIds: ReadonlyArray<number>): void {
    this.state.selectedIds = nodeIds.length === 0 ? NO_SELECTION : nodeIds;
    this.notify();
  }

  /** Esc, and every path that ends a selection. Silent when already empty. */
  clearSelection(): void {
    if (this.state.selectedIds.length === 0) return;
    this.state.selectedIds = NO_SELECTION;
    this.notify();
  }

  /** ⌘F's text. `''` clears it. Never relayouts — see `AppState.filter`. */
  setFilter(text: string): void {
    if (this.state.filter === text) return;
    this.state.filter = text;
    this.notify();
  }

  // --- Staging and chrome ---------------------------------------------------

  setCollector(collector: CollectorState): void {
    this.state.collector = collector;
    this.notify();
  }

  setPrefs(prefs: Prefs): void {
    this.state.prefs = prefs;
    this.notify();
  }

  setFda(fda: FdaStatus | null): void {
    this.state.fda = fda;
    this.notify();
  }

  /** Record a refusal. `null` clears it. */
  setRefusal(message: string | null, detail?: string): void {
    this.state.refusal =
      message === null
        ? null
        : { message, ...(detail === undefined ? {} : { detail }), at: this.now() };
    this.notify();
  }
}
