# Brief: Treemap P3-R3 — the new visual language, tokens, and the firewall

**Agent scope (exclusive):** `packages/app/src/renderer/styles/*.css` (all of
them), `packages/app/test/renderer-styles.test.ts`. **Nothing else** — three
other agents are concurrently building views, chrome markup and the inspector;
you own no markup and no TypeScript. Class names you must style are declared
in `docs/briefs/treemap-context.md` §Renderer naming contracts — style against
those names, not against files you cannot see. No npm install. Commits
pathspec-limited naming files, forward only, never `--amend`.

## Read first
`docs/briefs/treemap-context.md` (tokens + naming contracts — normative,
including ruling 8), AGENTS.md in full, `docs/design.md` (the design system
you are revising UNDER — its argument structure survives even where its values
change: the accent's three jobs, the two-greys rule, the honesty floor, motion
discipline, "no springs"), every current `styles/*.css` file, and the whole of
`renderer-styles.test.ts` (you are rewriting its chart clauses and keeping its
teeth — understand what each firewall assertion protects before you touch it).

## The design (settled)
- **Surfaces and text** go to the spec values (context doc §Tokens): app bg
  `#08090B`, canvas `#0E0F13`, raised `#141519`, row hover `#191B21`, borders
  `#23252C`/`#1C1E24`, text ramp `#E7E8EC`/`#A0A3AD`/`#8B8E99`/`#6F727C`.
  This retires the old suite ramp on this branch; keep the token NAMES the
  rest of the renderer already consumes (`--surface-*`, `--text-*` etc.) where
  they exist — revalue, don't rename, so unowned views keep compiling their
  CSS unchanged. Where the light theme block exists today, this design is
  dark-first by decision: keep the structure but map both themes to the new
  ramp (dark = the spec values; light = a derived light mapping is NOT in
  scope — if the current stylesheet ships a light block, mirror the spec
  values there too and leave a ⚠ comment that light mode is a recorded
  follow-up).
- **Type**: UI face system (`-apple-system, BlinkMacSystemFont, sans-serif`),
  numeric face `ui-monospace, SF Mono, monospace` — every byte size, count,
  path, percentage and timestamp is numeric-face (the existing convention;
  the faces change, the rule does not). No font files, no @font-face, no
  network. Scale per the context doc (display 42–48/600/-0.02em, title
  20/600, tile label 15/600, body 13–14/400/1.6, numeric tabular, meta 11
  caps +0.10em).
- **The `--tm-*` namespace** (new, replaces `--dv-*` at the cut phase — do not
  delete `--dv-*` or `--chart-*` now; the sunburst still runs):
  - Branch ramps `--tm-branch-<0..4>-d<1..4>` from the context doc's palette,
    EXCEPT the two ruled nudges: `--tm-branch-0-d4` (violet) must NOT be
    `#8B6FF0` (= accent) and `--tm-branch-1-d4` (teal) must NOT be `#4FD1C5`
    (= selection). Pick neighbours that keep the ramp's direction and read as
    the same hue; measure and record ΔE (CIE76 is fine) against both the role
    colour and the ramp's d3 step in a comment at the token — the number is
    the argument.
  - Roles: `--tm-accent: #8B6FF0` (reuse/revalue the existing accent token if
    one exists rather than minting a twin — check), selection `#4FD1C5`,
    destructive `#E0708F`, text-on-accent `#0B0A14`, text-on-selection
    `#04241F`, label-dark `#1B1330`.
  - Bridges: `--tm-hover-edge` (resolves the primary text colour — hover is a
    neutral outline per the spec mocks) and `--tm-select-edge` (resolves
    selection). These are the ONLY sanctioned role→chart crossings.
  - Structure: `--tm-smaller` (the fold grey, `#2A2C33` per the spec mock),
    hatch `--tm-hatch-a: #191B21` / `--tm-hatch-b: #141519` /
    `--tm-hatch-edge: #4A4D57`; geometry `--tm-gap: 4px`, `--tm-gap-deep:
    3px`, `--tm-pad-1: 14px`, `--tm-pad-2: 12px`, `--tm-pad-deep: 8px`,
    `--tm-radius-1: 5px` (d1–2), `--tm-radius-deep: 4px`, `--tm-depth: 3`;
    durations `--dur-zoom: 320ms`, `--dur-hover: 90ms`, `--dur-scan-tick:
    200ms` beside the existing motion tokens (keep `--dur-reroot` alive until
    the cut).
- **Chrome layout CSS** for the declared class names: `.toolbar` 44px,
  `.status-bar` 40px, `.tm-well` (the chart well interior — canvas bg
  `#0E0F13`), inspector fixed 320px (adjust the existing inspector layout
  rule if it differs), window-chrome hairlines from the border tokens. Style
  hooks only — the markup agent owns structure; if a class you style never
  appears, that surfaces at integration, not as your defect.
- **The firewall, rewritten with the same teeth** (ruling 8): tests assert
  (a) no `--tm-branch-*` literal equals the accent or selection literal,
  (b) no `--tm-*` token resolves accent/selection via `var()` EXCEPT the two
  edge-named bridges, (c) the bridges exist, are edge-named, and resolve the
  role tokens, (d) keep the existing test's spirit that the old `--dv-*`
  firewall clauses still hold while the sunburst lives (scope them so the cut
  phase can delete cleanly — a `describe` block per era).
- Zero emoji anywhere. U+26A0 allowed in comments. Every non-obvious value
  gets the one-line why, matching the current stylesheet's comment voice.

## Tests
Rewrite/extend `renderer-styles.test.ts`: the new-token assertions above, the
surface revaluing (canvas/backdrop tokens resolve the spec values), duration
tokens in ms (the existing refuses-seconds guard pattern), type-face rules
(numeric elements resolve the mono stack), and DO NOT break the still-living
`--dv-*` clauses — the suite must be green with both eras present.

## Done means
Gate green (all four legs). Report: full token inventory as landed, the two
nudged values with measured ΔE `[verified: run]` (a node one-liner is fine —
show it), which existing tokens you revalued vs minted, anything the
markup/view agents must know, verified-vs-inferred.
