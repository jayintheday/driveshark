# Brief: Phase 2-I — the inspector tree, breadcrumb, history, keyboard, speech

**Agent scope (exclusive):** `packages/app/src/renderer/views/inspector.ts`, `views/breadcrumb.ts`, `renderer/lib/history.ts`, `renderer/lib/speech.ts`, `renderer/lib/keymap.ts`, `packages/app/test/renderer-history.test.ts`, `test/renderer-keymap.test.ts`, `test/renderer-speech.test.ts`. Five other agents work elsewhere; never touch their files, the frozen five, index.html, styles, or main-process files. No npm install. Commits pathspec-limited, forward only (never `--amend`).

## Read first
`views/contracts.ts`, `store.ts` (hoverId/focusId two-cursor rule in its header), `main.ts` (HoverFrame shape; how actions flow; orchestrator wires your views at wave close — export `createInspectorView(deps): View`, `createBreadcrumbView(deps): View`), `shared/ipc.ts` (LayoutSnapshotWire, Crumb, the scan:ready summary fields), `styles/tokens.css` + `components.css` §inspector (class vocabulary: `.inspector` + `__row/__key/__value/__path`, `.num`, `.section-label`), `docs/accessibility.md` (the frozen keyboard map and two-cursors rule), `docs/design.md` (inspector text NEVER animates; sticky read-out rules), the internal incumbent-teardown research, §5–6.

## The design (settled)
**The inspector is the product and the AX surface.** A real DOM `ul[role="tree"]` of the hovered (or focused) node's children.

- **Rows are derivable from the layout snapshot with no IPC**: the children of the node behind arc `i` are the arcs at ring+1 whose `parentArc === i`, already size-descending, plus that node's fold row (`kind:'smaller'`, foldedCount/foldedBytes) if present, **plus a `hidden space` row when the hovered node is the root and the layout contains a `kind:'hidden'` arc** (post-Phase-1 ruling: the engine emits one at ring 1; style its dot `--dv-hidden`). At root, append the rule + `free space` and `~ free + purgeable` rows from the scan summary (these two vanish when not at root — teardown §5).
- Each row: colour dot (the arc's computed fill — take a `hueFor` param bag like the chart; dot for `smaller` is `--dv-smaller`), name, `.num` size. Header = hovered node's name + size + "N items" (descendants via the wire arc). Sticky: `renderHover(state, null)` resets to the current ROOT's page, not to blank.
- **Hover rows are read-outs, not targets** (teardown §5: hovering list rows changes nothing). Keyboard FOCUS is different: the tree is focusable, roving via `aria-activedescendant`, and focus drives `store.focus(nodeId)` so the chart highlights `hoverId ?? focusId`.
- **Per-frame renderHover must not rebuild DOM.** Maintain a fixed pool of row elements (max children shown ~24 + the special rows); per frame with a changed target: write textContent + dot color + aria attrs into existing nodes, hide the surplus. No creation in the frame path. Full rebuild only in `render()` (layout/root changed).
- `views/breadcrumb.ts`: composes from `state.crumbs`; click re-roots (`actions.reroot`); current root is text not a link.
- `lib/history.ts` (pure, tested): **browser semantics** — visiting from mid-stack truncates forward; back/forward move the cursor without truncating; breadcrumb/inspector/chart re-roots all `visit()`. API: `visit(nodeId)`, `back(): number|null`, `forward(): number|null`, `canBack/canForward`.
- `lib/keymap.ts` (pure, tested): keyboard event → action mapping per docs/accessibility.md — ↑↓ siblings, → descend (focused node becomes the header; NOT a re-root), ← ascend, Return re-root, Space preview (action stub — Phase 3 wires the panel; dispatch `actions.preview?.(nodeId)` guarded), Escape ordered (preview→up→picker), ⌘[ ⌘] history, ⌘↑ enclosing folder, ⌘⌫ collect, ⌘R rescan, ⌘O scan folder, ⌘, settings (stub). Pure function of (key event fields, minimal state); the views bind it.
- `lib/speech.ts` (pure, tested): `spoken(name, bytes, percent, ofName)` → "Users, 128.5 gigabytes, 81 percent of Macintosh HD" (uses the engine's `formatBytesSpoken` if exported, else implement here); row `aria-label`s use it while visible text stays compact.

## Accessibility (acceptance criteria)
`role="tree"`/`treeitem`, `aria-level/setsize/posinset`, `aria-activedescendant` roving (focus stays on the container), `aria-expanded` where meaningful. No live-region writes from your views (the announcer belongs to the feedback view — P's scope); a focused row announces itself, which is the point of a real tree.

## Tests
history: the browser-semantics table including the truncation case and back-then-forward round trip. keymap: full mapping table + modifier handling + the Escape ordering. speech: golden strings including 0 bytes and the fold row. No DOM tests.

## Done means
Gate green; factories exported as named; report: proposed main.ts wiring diff and any store-field or element-id proposals (do NOT apply them), verified-vs-inferred marked.
