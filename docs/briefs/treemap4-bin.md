# Brief: Treemap P4-I2 — the bin front, the confirm modal, and the risk rule

Runs AFTER the P4 integration commit (chrome views registered; the collector
tray lives in the status bar's bin slot).

**Agent scope (exclusive):** `packages/app/src/renderer/views/confirm.ts`,
`views/collector.ts`, `views/preview.ts` (only if Quick-Look copy shifts),
`packages/app/src/renderer/lib/risk.ts` (new),
`packages/app/test/renderer-collector-copy.test.ts` (updates),
`packages/app/test/renderer-risk.test.ts` (new). One other agent (I1)
concurrently owns keymap + treemap.ts — disjoint. Propose main.ts deps in
your report; never edit the frozen five. No npm install. Pathspec-limited
commits naming files, never `--amend`.

## Read first
`docs/briefs/treemap-context.md` (§product surface: selection/confirm;
ruling 8's palette roles), AGENTS.md (**Data safety** section in full — you
are working on the UI in front of the delete path; the delete path itself is
out of scope and untouched), `views/collector.ts` + `views/confirm.ts` +
`lib/collector-copy.ts` + their tests (what exists — you are re-fronting, not
rebuilding), `views/status-bar.ts` as landed by R2 (the bin slot and
selection line), the engine's `regenerates`/`classifyName` exports (injected
into your views via deps — views never import the engine; declare the dep
signature and the orchestrator wires it).

## Rulings (recorded here, binding)
- **Only the `regenerates` annotation ships.** The spec also shows a rose
  "not recoverable elsewhere" per-item note; there is no data source that can
  make that claim truthfully (no backup state, no cloud state), and this
  product does not print claims it cannot back. The rose treatment stays
  reserved for the destructive button and refusals. Recorded divergence.
- **The bin is the only path to deletion** (spec + existing design): nothing
  you build adds a delete affordance to a hovered tile or a tree row.
- **Never pre-tick, Trash never unlink, second confirmation stays** — all
  existing rules; restate in the modal's header comment, do not weaken.

## The design (settled)
- **`lib/risk.ts`** (pure): `riskFor(name, isDir, deps): 'regenerates' |
  null` where deps carries the injected engine rule. One consumer today
  (confirm rows), a second later (inspector badges use kindClass directly —
  do not couple them). Tested against the same table rows E2's report
  documents (`.git` is NOT regenerates — that case is the whole reason the
  rule is one table).
- **`views/confirm.ts`**: the spec's modal — item list (name + size, path in
  the existing allowed slot), per-item amber `regenerates` chip where
  `riskFor` says so, `Frees N GB` line (numeric face), Cancel / Move to
  Trash (destructive role token). Refused/protected items render with the
  existing refusal treatment and are excluded from the Frees total (the
  existing collector semantics — keep them).
- **`views/collector.ts`**: re-front the tray as the status bar's bin — item
  chips (name + size, overflow to "+N more" beyond 3), count + total line
  ("bin: 3 items · 18.4 GB" — numeric face), the Delete button opening the
  confirm (existing flow). The EXISTING behaviours all survive: refusal
  display, clear, remove-one. Copy changes route through
  `lib/collector-copy.ts` so the copy tests stay the single source.
- Zero emoji; the ✓ chip on selected TILES is R1's overlay, not yours.

## Tests
`renderer-risk.test.ts`: the rule table incl. `.git`, `Caches`, `DerivedData`,
plain documents; dir vs file. Collector-copy updates for the chip/overflow
copy. Confirm: pure row-building (risk chip presence, refused exclusion from
Frees, never-pre-ticked initial state) in the existing suite style.

## Done means
Gate green (all four legs). Report: deps you need wired (engine rule
injection), any copy decisions worth review, verified-vs-inferred. State
plainly that the delete path itself was untouched.
