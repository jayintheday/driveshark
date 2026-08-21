# Brief: Treemap P4-I1 — the key map grows the treemap's verbs

Runs AFTER the P4 integration commit (the treemap view is registered and
drawing; main.ts dispatches the document-level keys).

**Agent scope (exclusive):** `packages/app/src/renderer/lib/keymap.ts`,
`packages/app/src/renderer/views/treemap.ts` (sole owner THIS phase — a11y
attributes and any view-side focus affordances the keys need),
`packages/app/test/renderer-keymap.test.ts`. One other agent (I2) concurrently
owns confirm/collector/preview/risk — disjoint. Propose `main.ts` dispatch
deltas in your report; never edit the frozen five. No npm install.
Pathspec-limited commits naming files, never `--amend`.

## Read first
`docs/briefs/treemap-context.md` (input model + rulings 1/4), AGENTS.md,
`lib/keymap.ts` in full (the KeyAction union, KeyContext, mapKey, escapeMeans
and its six-link chain), `renderer-keymap.test.ts` in full (the
documented-table-row-by-row style you extend), `views/inspector.ts`'s
`handleKey` (what the tree owns and preventDefaults — unchanged),
`main.ts`'s document-level handler (what falls through to it),
`docs/accessibility.md` §keyboard map (the frozen 12-row table you are
extending — S3 revises the doc itself later; your report supplies the landed
map).

## Rulings (recorded here, binding)
- **⌘R stays `rescan`.** The spec assigns ⌘R to "reveal in Finder"; the house
  map has ⌘R = rescan since Phase 2 and reveal lives on the context menu and
  the inspector's Reveal button. Divergence recorded; do not move either.
- **Plain ⌫ = add-to-bin, ⌥⌫ = remove-from-bin**, in BOTH contexts (tree
  focused and chart focus). ⌘⌫ remains as an alias of add-to-bin for
  continuity with the existing tree behaviour. All three refuse synthetic
  subjects (nodeId < 0) — the existing rule.
- **Arrows** (ruling 1): the tree's handler keeps them when the tree has
  focus (it preventDefaults; nothing to change there). Reaching the DOCUMENT
  handler on the result screen, arrows become `nav-up/down/left/right` —
  spatial moves of the keyboard cursor (main.ts will resolve them via the
  engine's `nearestCell` against the current cells; your job is the ACTIONS
  and the table, not the resolution).
- **⌘↓ = `descend-largest`** (zoom into the largest child of the current
  root); ⌘↑ keeps meaning `up`. Both are layout-level zooms, not cursor moves.
- **`1` / `2` = `colour-size` / `colour-kind`** — bare digits, no modifier,
  ONLY when no text field has focus (the existing convention for bare keys —
  check how Space/arrows already guard against form fields and reuse it; the
  ⌘F input must swallow its own keys).
- **⌘F = `focus-filter`.** Esc inside the field is the field's own affair
  (R2 built that); the document chain never sees it.
- **Esc chain** (ruling 4, extends `escapeMeans`): menu → sheet → settings →
  preview → **clear-filter (when filter non-empty)** → **clear-selection
  (when any)** → up → picker. KeyContext gains the optional discriminators
  the two new links need (`filterActive?`, `hasSelection?`) — optional fields
  with absent-means-false, the existing pattern.
- Space (preview), ⌘[ ⌘] (history), ⌘O, ⌘, and Shift+F10 are unchanged.

## Tests
Extend the documented-table test row by row for every new chord; the
"every KeyAction covered" completeness sweep; the modifier rules (bare digits
guarded by the form-field rule; exactly one shifted chord stays F10); the
FULL Esc chain in one sequence including the two new links in their ruled
positions (filter clears before selection; both before `up`).

## Done means
Gate green (all four legs). Report: the complete landed key table (it becomes
accessibility.md's new table — S3 copies it verbatim), proposed main.ts
dispatch wiring for the new actions, verified-vs-inferred.
