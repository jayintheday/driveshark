# Brief: Treemap P3-R2 — toolbar, status bar, and the markup

**Agent scope (exclusive):** `packages/app/src/renderer/views/toolbar.ts`
(new), `views/status-bar.ts` (new), `views/breadcrumb.ts` (re-home tweaks),
`packages/app/src/renderer/index.html` (**you are the sole markup owner this
phase**), `packages/app/test/renderer-chrome.test.ts` (new),
`packages/app/test/renderer-element-contract.test.ts` (updates).
Three other agents concurrently own: the treemap view + libs (R1), all
`styles/*.css` (R3), the inspector (R4). **Never touch their files or the
frozen five.** Your views are NOT registered this phase — main.ts wiring is
proposed in your report. No npm install. Commits pathspec-limited naming
files, forward only, never `--amend`.

## Read first
`docs/briefs/treemap-context.md` (chrome contract: ids `toolbar`, `statusBar`,
`filterField`, `colourMode`, `depthControl` — already in element-ids.ts on
this branch; class names `.toolbar`, `.toolbar__modes`, `.toolbar__depth`,
`.toolbar__filter`, `.status-bar`, `.status-bar__crumbs`,
`.status-bar__summary`, `.status-bar__bin`; rulings 4/5/6), AGENTS.md in
full, `index.html` as it stands (CSP, the two live regions, the landmark
structure, the canvas-free rule), `views/contracts.ts` + `store.ts` AS LANDED
(new actions `setColourMode`/`setFilter`/`setDepth`, state
`prefs.colourMode`/`prefs.depth`, `filter`, `treemap`), `views/breadcrumb.ts`
+ `views/collector.ts` + `views/feedback.ts` + `views/picker.ts` (what exists
and where it renders — you re-home, you do not rebuild), `views/dom.ts` +
`element-ids.ts` (the `el()` discipline), the whole of
`renderer-element-contract.test.ts` (every rule you must keep true), and
`docs/accessibility.md` §announcements (what you must not add: exactly one
polite live region).

## The design (settled)
- **Markup**: on the result screen, add `#toolbar` (44px, top, below the
  titlebar) and `#statusBar` (40px, bottom). The chart well and inspector
  keep their ids and relative structure. **Move the collector tray's existing
  element into the status bar's `.status-bar__bin` slot and the breadcrumb's
  existing element into `.status-bar__crumbs`** — ids unchanged, so the
  collector and breadcrumb views keep working untouched (verify both render
  after the move; breadcrumb.ts gets only the tweaks the new home forces).
  The `scanSummary` element re-homes into `.status-bar__summary` (the honest
  accounting line and scan progress live there). Every id stays in the
  IDS ↔ index.html bijection; update the contract test for additions.
- **`views/toolbar.ts`** — `createToolbarView(deps): View`:
  - Colour-mode switch in `.toolbar__modes`: two real `<button>`s, Size and
    Kind ('age' does not exist anywhere in the UI), `aria-pressed` state from
    `state.prefs.colourMode`, click → `actions.setColourMode`. Underline the
    active one via class, not inline style.
  - Depth control `#depthControl` in `.toolbar__depth`: a native `<select>`
    with options 2–6 labelled "depth N", value from `state.prefs.depth`,
    change → `actions.setDepth`. Native select = free keyboard/VoiceOver.
  - Filter `#filterField` in `.toolbar__filter`: `<input type="text">`
    labelled "Filter by name" (visually hidden label or aria-label), `input`
    → `actions.setFilter(value)`, Escape inside the field → clear + blur +
    stopPropagation (the document Esc chain must not also fire). Placeholder
    "Filter ⌘F" — no emoji, the ⌘ glyph is a keyboard symbol, allowed.
  - The toolbar renders only on the result screen (hidden on picker — same
    mechanism the current views use for screen gating).
- **`views/status-bar.ts`** — `createStatusBarView(deps): View`: owns only
  what is NOT another view's: the "N GB in view" readout (from
  `state.treemap.rootSizeBytes` via deps.formatBytes; falls back to the scan
  summary while scanning) and the container visibility. The crumbs, summary,
  bin slots are FILLED by the existing breadcrumb/feedback/collector views —
  this view must not duplicate their rendering. Selection count ("3 selected
  · 18.4 GB") renders here from `state.selectedIds` + the treemap cells when
  a selection exists — one line, numeric face.
- **Accessibility**: all controls are native elements with labels; the
  toolbar is a `role="toolbar"` labelled "Chart controls"; no new live
  regions (the one-polite-region rule is tested); focus order follows DOM
  order (toolbar → chart well → inspector → status bar).
- Zero emoji in UI strings. Sizes via the injected `formatBytes` only.

## Tests
`renderer-chrome.test.ts` (pure parts): toolbar mode-button state derivation,
depth options bounds (2–6, matches the prefs normaliser's clamp — cite it),
filter Escape semantics as a pure decision function, status-bar line
selection (scanning vs settled vs selection-present). Update
`renderer-element-contract.test.ts` for the new ids in both directions and
keep every existing rule green (canvas-free markup, one live region,
getElementById only in dom.ts, no view imports the IPC contract).

## Done means
Gate green (all four legs; nothing is registered so the app still runs).
Report: proposed main.ts wiring diff (view registration order, deps), any
further element-ids/contracts deltas, what moved in index.html and why the
collector/breadcrumb/feedback views did not need edits (or the minimal
breadcrumb tweak you made), verified-vs-inferred.
