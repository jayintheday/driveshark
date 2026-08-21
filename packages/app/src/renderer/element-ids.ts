/**
 * element-ids.ts — every id `index.html` places, in one list.
 *
 * ⚠️ THIS IS A CONTRACT, NOT A CONVENIENCE, AND THE TEST IS WHAT MAKES IT ONE.
 * `renderer-element-contract.test.ts` asserts this list and the ids in
 * `index.html` match in BOTH directions:
 *
 *   · an id here that the markup does not have  → `el()` throws at boot, which
 *     is loud but only when that view is reached;
 *   · an id in the markup that is not here      → an element nothing can look
 *     up, which is silent forever.
 *
 * The second is the one worth a test. It is what an element renamed in the
 * markup during a design pass looks like from the JavaScript side: nothing
 * breaks, nothing throws, and one part of the UI simply stops updating.
 *
 * ⚠️ AND IT IS WHY `views/dom.ts` IS THE ONLY FILE ALLOWED TO CALL
 * `getElementById`. A string literal passed to it anywhere else is an id
 * outside this list by construction — the test greps for exactly that.
 *
 * ORCHESTRATOR-OWNED FROM THE END OF THIS PHASE (AGENTS.md, "the five
 * orchestrator-owned files"). Agents propose changes to it in their report.
 */

export const IDS = {
  // --- Chrome ---------------------------------------------------------------
  /** The drag region under the hidden-inset traffic lights. */
  titlebar: 'titlebar',

  // --- The picker screen ----------------------------------------------------
  screenPicker: 'screen-picker',
  /**
   * ⚠️ NOTHING LOOKS THIS UP, AND IT IS STILL IN THE CONTRACT. It is the target
   * of the section's `aria-labelledby`, so it is an id the markup places — and
   * the contract's second direction is "every id the markup places is declared
   * here". An id exempted because no JavaScript reads it today is an id that
   * silently stops matching its `aria-labelledby` when somebody renames it,
   * which breaks the landmark's name and nothing else.
   */
  pickerHeading: 'picker-heading',
  /** The `<ul>` the volume rows are rendered into. */
  volumeList: 'volume-list',
  /**
   * The line under the list — "these numbers are invented", a scan's rate, a
   * refusal. One slot, because two would compete for the same glance.
   */
  pickerStatus: 'picker-status',
  /** "Scan a folder…" — the one route into a subtree of somebody's choosing. */
  chooseFolder: 'choose-folder',

  // --- The result screen ----------------------------------------------------
  screenResult: 'screen-result',
  /** The result section's `aria-labelledby` target. See `pickerHeading`. */
  resultHeading: 'result-heading',
  breadcrumb: 'breadcrumb',
  /**
   * The 34px row above the map: the ↑ control, the trail, the context
   * read-out. `views/breadcrumb.ts` builds all three; the markup places only
   * the box. The trail moved here from the status bar in the design review
   * pass — navigation state stranded in the footer was finding 10.
   */
  breadcrumbRow: 'breadcrumb-row',
  /**
   * The chart's positioned well. `views/chart.ts` builds its two canvases
   * (base + hover overlay) inside it at mount and carries the `role="img"`
   * labelling itself — the static `chart-canvas` id retired in Phase 2 when
   * the one-canvas markup could not express the two-layer design.
   *
   * ⚠️ THE ARCS PUBLISH NOTHING; THE INSPECTOR TREE IS THE ACCESSIBILITY
   * SURFACE (`docs/accessibility.md`, a recorded divergence from the
   * research). The generated `inspector-row-*` id namespace is reserved for
   * the inspector's row pool and deliberately outside this contract — the
   * contract polices markup-placed ids, and those are runtime-generated.
   */
  chart: 'chart',

  // --- The treemap's chrome -------------------------------------------------
  //
  // The 46px bar above the map and the 40px bar below it
  // (`docs/briefs/treemap-context.md`). Both are result-screen furniture; the
  // picker has neither. Skeleton markup until the chrome views land.
  /** The 46px bar: colour modes, the depth control, ⌘F. */
  toolbar: 'toolbar',
  /**
   * The 40px bar: breadcrumb / progress / the honest-accounting line / bin
   * chips and Delete.
   *
   * ⚠️ FOUR THINGS IN ONE SLOT, AND THEY ARE MUTUALLY EXCLUSIVE BY DESIGN —
   * the `pickerStatus` rule, one screen along: two would compete for the same
   * glance. The reconciliation sentence lives here and `scanSummary` keeps the
   * inspector's copy of it.
   */
  statusBar: 'status-bar',
  /**
   * The docked band between the map and the status bar. Today it carries one
   * thing: the FDA notice `views/feedback.ts` routes here instead of the
   * floating stack, so a permission problem never sits ON the map (spec
   * state B is a footer band, not a card over tiles).
   */
  statusBanner: 'status-banner',
  /** ⌘F's input. Filters by dimming; never relayouts (ruling 4). */
  filterField: 'filter-field',
  /** The Size / Kind control. Keys 1 and 2 reach the same state. */
  colourMode: 'colour-mode',
  /**
   * The Detail stepper's GROUP — `[-] [glyph] [+]`, the trough itself.
   *
   * Changing it re-requests the map: it is the layout's depth CAP, not a target
   * (ruling 5b), which is why nothing here is called a depth.
   *
   * ⚠️ IT IS NO LONGER A `<select>` AND THE id SURVIVES THE CHANGE ANYWAY. It
   * used to be half of a `for`/`id` pair with a visible `Detail:` label, and
   * that pairing WAS the accessible name — the reason the old comment said the
   * id could never move. The name is now `aria-label` on the group, so the id is
   * an ordinary lookup again; it is kept only because renaming it would churn
   * three tests and the stylesheet for nothing.
   */
  depthControl: 'depth-control',
  /**
   * The two ends of the stepper.
   *
   * ⚠️ THEY ARE `<button>`s AND THAT IS THE FIX FOR GOTCHA 22, STRUCTURALLY. A
   * focused `<select>` owns every printable key through Chromium's type-ahead,
   * which is how a bare `2` silently set the map to two levels and persisted it
   * while the key's documented meaning — colour by kind — never fired. A button
   * has no type-ahead and `isFormField` is false for it, so the digits reach the
   * map's own key map with nothing to work around.
   */
  depthLess: 'depth-less',
  depthMore: 'depth-more',
  /**
   * The read-out between them.
   *
   * ⚠️ ITS `aria-label` IS THE ONLY PLACE THE CURRENT DEPTH IS STATED, on screen
   * or off it — the glyph does not change between stops (user decision, faithful
   * port of BooksyBear's zoom). Treat it as content, not decoration.
   */
  depthLevel: 'depth-level',

  // --- The inspector --------------------------------------------------------
  /** The `<aside>` landmark itself. */
  inspector: 'inspector',
  inspectorName: 'inspector-name',
  inspectorSize: 'inspector-size',
  /**
   * ⚠️ ONE OF THE TWO PLACES A DISPLAY PATH IS ALLOWED ON SCREEN. See the paths
   * rule in `shared/ipc.ts`; the other is a collector row.
   */
  inspectorPath: 'inspector-path',
  /** The reconciliation line: attributed, hidden, free. The honest accounting. */
  scanSummary: 'scan-summary',

  // --- The collector --------------------------------------------------------
  collectorTray: 'collector-tray',
  collectorCount: 'collector-count',
  /** What emptying would actually free — refused rows excluded. */
  collectorTotal: 'collector-total',

  // --- Navigation and feedback ----------------------------------------------
  backToPicker: 'back-to-picker',
  /**
   * The keyed banner slot. Persistent, unlike a toast: a refusal the user has
   * to act on must not expire while they are reading it.
   */
  feedback: 'feedback',
  /**
   * The live region.
   *
   * ⚠️ ONE ANNOUNCER, POLITE AND DEBOUNCED (`docs/accessibility.md`). The hover
   * model changes the inspector on every mouse-move, and an announcer wired
   * straight to that produces continuous speech that makes the app unusable
   * rather than accessible. Debouncing is not a refinement here; it is what
   * makes the region viable at all. Assertive is reserved for the outcome of a
   * deletion — the one event where interrupting is correct.
   */
  announcer: 'announcer',
} as const;

/** Every id in the contract, as a type. `el()` accepts nothing else. */
export type ElementId = (typeof IDS)[keyof typeof IDS];
