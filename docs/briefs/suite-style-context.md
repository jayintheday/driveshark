# The suite-style pass — context, decisions and contracts

> Orchestrator-owned. Agents read; nobody else writes. This is the pass that
> restyles DriveShark to the suite's design language on `redesign/suite-style`.
> Branched from `main` @ `3626b52`; baseline gate at branch point:
> `[verified: run 2026-08-23 — 1878 vitest across 39 files, 85 swift, both
> typecheck legs clean]`.

## Why this pass exists

The suite is four apps: Cast Gorilla (origin of the shared stylesheet),
BooksyBear (copied it group for group), StreamMagpie (inherited it), and
DriveShark. The user's finding, 2026-08-23: DriveShark "feels too different
stylistically." A survey of all four repos located the difference precisely.

**DriveShark already runs the suite's physics.** The spacing scale, the radii,
the three shadows plus `--ring-inset`, the washes, the motion durations and
both easings, the `hiddenInset` chrome with `--traffic-light-inset`, the
control heights, the tokenised z-ladder, the cream focus `#f7eedd`, the
3px-bar selection grammar and the status hexes are already suite values — or
BooksyBear's later refinements of them, which the suite treats as strict
improvements. What diverged is exactly three things:

1. **Colour temperature.** DriveShark is cool near-black; the suite is warm
   charcoal (`#1a1714` family), cream ink (`#f3efe7` ramp), cream-tinted
   hairlines. The suite rule (BooksyBear `docs/design.md` §Inherited from the
   suite): warm canvases, never pure black; hairlines never neutral grey.
2. **The three-voice type system.** Fredoka (display) / Geist (UI) /
   Space Mono (numerics) — removed from DriveShark by the treemap revision
   (`fonts.css` tombstone). Both siblings ship it vendored; it is the suite's
   strongest visual identifier.
3. Minor component-recipe drift (chevron ink literal, chip/badge details).

**What is NOT foreignness and does not move:** the violet accent `#8b6ff0` and
selection teal `#4fd1c5`. The suite rule is one accent per app, hue-spaced
from the siblings (coral = Cast Gorilla `#ff7a6b` and StreamMagpie `#e85d4c`,
brass = BooksyBear `#c9924b`). Violet-to-teal is DriveShark's assigned
identity and its shipped icon gradient.

## User decisions (2026-08-23, all final)

| # | Decision |
|---|---|
| D1 | Suite fonts return: vendored Geist + Space Mono + **Fredoka** as the display face, with OFL licence texts. Reverses the tombstone ruling; the recorded answer to its paragraph is in the fonts wave's commit and in fonts.css itself. |
| D2 | Accent stays violet; selection stays teal. No accent derivation work. |
| D3 | Neutrals go warm: suite surface family, cream ink, hairlines stay OPAQUE (DriveShark's recorded seam argument) but re-derived as cream-alpha flattenings over the new warm grounds. |
| D4 | Treemap scope is chrome + neutrals only: the ten `--tm-branch-*` and six `--tm-kind-*` hues are byte-identical before and after. Only the canvas, fold grey, kind-base, kind-other, hatch trio and the `-contrast` variants re-derive. |

## Orchestrator rulings

1. **The nine-step type ramp does not move.** `[11,11,12,13,13.5,15,18,19,34]`
   is pinned twice and coupled to the painter's fit arithmetic; the fonts alone
   carry the identity. The suite's own 10-step scale was considered and refused.
2. **The light block stays an inert colours-only mirror** of the new warm dark
   values. A true warm-light palette is a separate design pass; BooksyBear's
   `:root[data-theme='light']` block is the recorded template for whoever
   ships it.
3. **DriveShark's structural decisions survive the retint**: the surface ramp
   goes UP once (`--surface-chart` is the only surface above the body);
   chrome/inspector/collector stay aliases of `--surface-0` (the suite's
   lighter chrome strip `#23201b` is refused — DriveShark merged its chrome
   into one strip on the body ground deliberately); opaque hairlines stay
   opaque.
4. **`renderer-styles.test.ts` is orchestrator-owned for this pass**
   (styleref-pass precedent — every agent otherwise holds a table in one
   file). Agents propose diffs to it in their reports.
5. **The sentinels are `packages/engine`, `packages/scanner`,
   `packages/cli`** — byte-identical at close, proven by zero-diff against
   `3626b52`, not by absence of an agent.
6. **Launch QA is a phase, not an option.** Every styling pass in this
   repository that shipped without it got findings back; the record says so
   five times.

## Pre-verified findings that shape the waves

- `SPEC_SURFACES` (`renderer-styles.test.ts:1339`) pins ~16 hexes as a
  contract with `docs/briefs/treemap-context.md` §Tokens: spec + table +
  tokens.css change in the same commit. `[verified: source]`
- `src/main/index.ts:149` is `backgroundColor: '#1a1714'` under a stale
  warm-charcoal comment that predates the cool retint — coincidentally the
  exact value this pass adopts. It is re-made deliberately (comment rewritten),
  not left accidental. `[verified: source]`
- **No suite repo carries the OFL licence texts** — Cast Gorilla ships the
  woff2 with no `OFL-*.txt`. The fonts agent is authorized to source the
  licence texts upstream, each with its per-font copyright notice; they land
  in the same commit as the About credit rewrite, never after.
  `[verified: source — all three sibling repos searched]`
- `MONO_ADVANCE_PX = 6.6226` (SF Mono at 11px) is modelled in tests, so the
  Space Mono swap leaves them **green while wrong** (gotcha 17's shape).
  Re-measurement is mandatory regardless of gate colour.
- Every JS fallback in `views/treemap.ts` and `lib/rects.ts` is text-compared
  against tokens.css: token moves and constant moves share a commit.
- The contrast ratchets are measurements of the shipped palette, some
  two-sided; they are re-measured and re-pinned, never deleted. The
  relational floors (light ink ≥3:1, name ≥4.5:1, nothing darker than canvas,
  the role-colour firewall) hold throughout.
- The named escape hatch if a fold composite lands under the warm canvas:
  **the chart's lift above `--surface-0` shrinks.** The fold-honesty rule and
  the branch hues never give.

## §Derivations

From the Phase 0 spike, 2026-08-23. The instrument bundled the SHIPPED
`views/treemap.ts`, `lib/rects.ts` and the engine's layout via esbuild — no
transliterated fills — and was calibrated by reproducing thirteen recorded
figures exactly (ΔE 19.90/4.17/12.19/31.91, L* 48.51/4.35, the 1.20/1.30/1.53
line register, the 16.27/7.91/6.10/4.15 ink table, `MONO_ADVANCE_PX` 6.6226,
gotcha 23's 95.77/71.58/50.57, the gate's 185.43 and 264.90/291.39, the 4.70
AA ratchet) before any proposal was made. Every figure below
`[verified: run — spike]` unless marked.

### Values

| token | old | new | notes |
|---|---|---|---|
| `--surface-0` | `#08090b` | `#1a1714` | suite family |
| `--surface-chart` | `#0e0f13` | `#1d1a16` | three independent recipes (fractional-L* position 0.4356, channel midpoint, L* midpoint) quantise to the same hex; L* 9.47 |
| `--surface-1` | `#141519` | `#201d18` | |
| `--surface-2` | `#191b21` | `#262219` | |
| `--surface-3` | `#1e2129` | `#2c2820` | |
| `--line-faint` | `#1c1e24` | `#322e25` | cream .06 flattened over `--surface-2` |
| `--line` | `#23252c` | `#353128` | cream .075 over `--surface-2` |
| `--line-strong` | `#2e3138` | `#3c382f` | cream .11 over `--surface-2`; reproduces the recorded 1.53:1 exactly |
| `--text` | `#e7e8ec` | `#f3efe7` | suite cream ramp, direct |
| `--text-2` | `#a0a3ad` | `#e8e2d6` | |
| `--text-dim` | `#8b8e99` | `#c9c2b4` | |
| `--text-muted` | `#6f727c` | `#9c958a` | crosses UP through AA: 4.15 → 6.02 on `--surface-0` |
| `--text-faint` | `#5d606a` | `#6e675c` | chevron URI becomes `%236E675C`, byte-identical to Cast Gorilla's |
| `--chip-bg` | `rgb(231 232 236 / .07)` | `rgb(243 239 231 / .07)` | recipe is "`--text` at 7%" |
| `--chip-bg-hover` | `rgb(231 232 236 / .12)` | `rgb(243 239 231 / .12)` | |
| `--scrim` | `rgb(8 9 11 / .62)` | `rgb(26 23 20 / .62)` | surface-0 channels, alpha held |
| `--tm-smaller` | `#71737b` | `#78726b` | warm mirror (L*, a* held, b* negated); Y 0.17089 — 0.0025 under the 0.1734 ceiling set by the rose leaf |
| `--tm-kind-base` | `#262932` | `#2e2820` | mirror |
| `--tm-kind-other` | `#3f444f` | `#494339` | mirror |
| `--tm-hatch-a` | `#191b21` | `#262219` | ≡ `--surface-2` by construction |
| `--tm-hatch-b` | `#141519` | `#201d18` | ≡ `--surface-1` by construction |
| `--tm-hatch-edge` | `#4a4d57` | `#5a534a` | mirror +3 L*, the smallest lift restoring the 2.27:1-on-canvas floor (2.29); widens the kind-other gap 4.17 → 7.05 ΔE |
| `--tm-smaller-contrast` | `#9fa2aa` | `#a7a099` | +18 L* recipe from the new resting value |
| `--tm-hatch-edge-contrast` | `#6b6f7b` | `#877f76` | +18 L* recipe (shipped value had an unexplained +14.06 lift) |
| `--tm-kind-other-contrast` | `#838794` | `#756e63` | +18 L* recipe — see ruling P4 |

UNCHANGED, verified rather than assumed: the accent family, `--selection`,
`--destructive`, `--focus` `#f7eedd` (see ruling P3), `--focus-soft`,
`--text-on-accent` `#0b0a14` (5.27:1 on accent, reproduced),
`--text-on-selection` `#04241f` (8.81:1, reproduced), `--wash-hover/active`
(white — Cast Gorilla's own warm sheet uses neutral white washes, so "warm
ground ⇒ cream wash" is not the suite rule), `--ok/--warn/--error` and the
soft recipes (declarations are recipes; only the flattened results move),
the ten `--tm-branch-*`, the six `--tm-kind-*` class hues, `--tm-tile-edge`,
`--tm-fold-dot` (firewall sweep: 0 offenders over 1313 fills, both palettes),
`--tm-label-dark`/`LABEL_INK_DARK`/`CONTRAST_LUMINANCE_THRESHOLD` (the dark
ink is not in the paint path; 0 of 1313 warm fills select it; worst fill
luminance 0.1734 unchanged), `--line-*-contrast` (already cream),
`DEFAULT_SELECT_CHIP_INK`.

### Constraint outcomes

- **Nothing darker than the canvas: HOLDS, no iteration.** 0 of 61
  `everyMapFill` rows and 0 of 1313 `everyFill` rows at or under the warm
  canvas. The escape hatch (shrink the chart's lift) was not needed. Darkest
  fold ratios (RAW RELATIVE LUMINANCE, not WCAG): `everyMapFill` 4.20× →
  2.35× (same row), `everyFill` 5.62× → 3.13× (same row) — the worst-case
  row NAMES do not change, which is the property the pins protect.
- **The 627-surface painted-ink sweep is IDENTICAL** (fills don't move):
  worstName 4.70, worstSize 3.74, worstQuiet 3.17, loudest 0.8018. All five
  ratchet assertions pass unedited.
- ΔE(smaller, kind-other) 19.90 → 19.80 (pure hex quantisation — held, see
  ruling P5); ΔE(kind-other, kind-base) 12.19 → 12.23; ΔE(kind-other,
  hatch-edge) 4.17 → **7.05** (the "no margin left" pair, widened 69%).
- **ΔE(kind-base, canvas) 12.94 → 7.68, and no value fixes it** — restoring
  it needs kind-base +6 L*, which cascades through kind-other and
  `--tm-smaller` into the 0.1734 luminance pin set by the rose leaf, which is
  not moving. Held and recorded (ruling P6).
- Hairline register vs `--surface-0`: 1.32 / 1.38 / 1.53 (was 1.20 / 1.30 /
  1.53). Two recorded costs: the "same register as the cream ones" sentence
  becomes false (rewrite), and `--line-faint` now sits ABOVE `--surface-3`
  (a faint separator in a popover reads as a highlight — accepted, it is
  what the cream-over-ground recipe produces).
- The opaque-hairline seam argument halves in force: the one-alpha-two-lines
  seam is ΔE 3.11 cool → **1.54 warm** (imperceptible). Opaque stands (user
  decision D3); the tokens.css paragraph must be re-worded or it becomes a
  false claim.
- Role colours on the warm grounds: all stay AA (`--accent-active` closest
  at 4.16:1); `--error` on `--error-soft` falls 4.35 → 3.97 (chip label at
  `--fs-xs` — recorded).

### Font metrics (real woff2, headless Chrome)

- Space Mono is a constant **+1.65%** wider than SF Mono: 6.7320 px/char at
  11px (vs the pinned 6.6226). Fixed-advance confirmed.
- The rail budget: "about 43 characters" becomes **about 42** (287 /
  6.7320 = 42.63). The two-line floor still holds and the mock's own
  44-char line still wraps — the floor's whole argument survives.
- The gate's sentence: `measure()` 185.43 → **188.50**; `tileWidthNeeded`
  204.50, still inside the pinned >195 / <210 bounds.
- Gotcha 23's band: name 95.82 > action 69.23 > size 51.41 (Geist/Geist/
  Space Mono) — ordering survives; the censuses must be RE-RUN, never
  scaled (the clause ladder is a discrete re-choice per tile).
- Geist is within ±2% of `-apple-system` at name sizes (mostly narrower;
  3.8–6.6% narrower at 11px semibold). No repo constant pins a `--font-ui`
  advance; `UI_PER_PX` 95.7715 → 95.8202.

### The test-migration ledger

renderer-styles.test.ts (orchestrator): SPEC_SURFACES rows for surface-0/
chart/1/2, line, line-faint, text, text-2, text-dim, text-muted, tm-hatch-a/
b/edge; pins at ~3316 (`#2e2820`), ~3364 (`#494339`), ~3379 (`#78726b`),
~3396 (`#756e63`); the ΔE narration ~3326–3363 (19.80 / 12.23 / 7.05); the
stale `#565A66 -> #838794` lift narration ~3392–95 rewritten from the warm
base. The chevron test derives from `--text-faint` and needs NO edit. The
1549–54 no-retired-family sweep inverts in Wave 2, not Wave 1.

renderer-treemap.test.ts (A1): 1047 `#78726b`; 1224 `#1d1a16`; 1225
`#f3efe7`; 1973/2080 `#1d1a16`; 2081 `#1D1A16`; 2045 `#302b24`; 2049
`toBeCloseTo(2.35, 1)`; 2655/2694 `#2f3619`; 2656/2696 `toBeGreaterThan(3)`;
3045/3137 `#1d1a16` (hygiene); case-provenance pair 2082–83 re-pointed per
ruling P7. UNCHANGED and verified: 618 (0.1734), 2872–2930 ratchets, 2052,
2068, 2832, 2937–39. Stale narration at 2861–64/2895 corrected to
4.70/3.74/3.17/0.8002 (already wrong today).

views/treemap.ts fallbacks (A1, same commit as tokens): 748 `'#78726B'`;
841 `'#494339'`; 854 `'#2E2820'`; 967 `'#1D1A16'`; 970 `'#262219'`; 971
`'#201D18'`; 978 `'#5A534A'`; 983 `'#F3EFE7'`. Font fallbacks 776–777 move
in Wave 2. Branch/kind/edge/dot/chip-ink fallbacks unchanged.

tokens.css light block: every moved value mirrors (surfaces 3185–89,
chip 3199–3200, lines 3202–04, text 3206–10, scrim 3227, tm rows 3276–79,
3289, 3295, contrast trio 3303–05) — plus the pre-existing divergence fix
(ruling P8).

Wave 2 files: fonts.css, assets/fonts/ (+ three OFL texts), base.css:319→
already done in Wave 1, base.css:522 (tracking), views/about.ts:71–74,
test/renderer-fda-copy.test.ts:622–640 (the credits-no-typeface test
INVERTS), styles-test 1547/1549–54, treemap.ts 776–77 + comment 2058.
Wave 2 metric re-pins (A3): renderer-gate.test.ts 110 (6.7320), 342
(188.50), provenance comment 96–108; renderer-treemap.test.ts 4408, 5639
(6.7320/11), 5640 (95.8202), 5631, and the RE-RUN censuses 4390–96.

⚠️ Ledger erratum (orchestrator, caught by A1 measuring): the loudest-ratio
correction below said 0.8002 — that is the COOL baseline; the figure to
record after the flip is **0.8018** (§Derivations had it right; A1 measured
0.80175 live). The stale record also named the wrong surface: the binding
row is `fold branchless #78726B`, not `kind cache 6%`.

Prose corrections (C2) — including five records stale BEFORE this pass:
`--text-faint` canvas figure 2.82→3.05; `--focus` on accent 2.4→3.24;
ok/warn/error 7.8/9.2/5.3 are pre-treemap warm figures that become right
again (7.77/9.19/5.34); the `--tm-smaller` "teal container ΔE 26.82"
names the container and quotes the leaf (container is 24.06); the
kind-other-contrast +27.59 provenance. Plus base.css 306/314/500/733,
components.css 396 (`#9C958A`, 6.02:1) and 3343 (`#1A1714`),
lib/rects.ts HatchSpec comment, the light-block header, the washes'
first clause, the focus-soft/focus figures (15.49/15.05 become true
again), the hairline seam paragraph, index.css's layer-0 note stays
until Wave 2.

## §Per-agent contracts

- **A1 (Wave 1)**: tokens.css (all blocks), base.css, components.css (two
  prose lines), views/treemap.ts (neutral fallbacks), lib/rects.ts (prose),
  src/main/index.ts (backgroundColor comment), test/renderer-treemap.test.ts.
  Two-stage: values (C1, jointly committed with the orchestrator's
  renderer-styles.test.ts + spec edits), then prose (C2). Delivered both,
  plus the Stage-1 audit that produced P11/P12 and the C2 refusal in
  open-item 1.
- **A2 (Wave 2, C3)**: assets/fonts/ (4 woff2 sha256-verified against
  castgorilla + 3 OFL texts fetched verbatim from the google/fonts upstream,
  provenance URLs and hashes in its report), fonts.css rewrite carrying the
  recorded answer to the tombstone, tokens.css type group + `--tracking-caps`
  0.13em (P9, verified unpinned first), base.css/.num + .section-label prose,
  index.css comment (the four @import lines byte-identical), views/treemap.ts
  font fallbacks + metric comment (census marked "taken at SF Mono 6.6226",
  A3 closes it), views/about.ts credit, renderer-fda-copy.test.ts inversion.
  Four asserted-mutation negative controls; gotcha 19's guard fired twice for
  real (2x and 0x search strings caught before a silent non-mutation).

- **A3 (Wave 2b, C4)**: renderer-gate.test.ts + renderer-treemap.test.ts
  metric re-pins from live measurement, plus the two treemap.ts census/figure
  comments. Two instruments — headless Chrome over the vendored woff2, and
  the built app over CDP with `document.fonts` confirmed loaded — agreeing
  to the last bit of the double at different dpr (which is the CSS-pixel
  proof, gotcha 21). Every spike prediction confirmed: mono 6.7320 px/char
  at 11px, gate sentence 188.4958, name/action/size 95.8202 / 69.2275 /
  51.4080. The drawn/dropped census re-run through the file's own machinery
  reproduced the 2026-08-18 record exactly at SF Mono before producing the
  Space Mono column (one cell of six moved — the discrete-re-choice
  argument demonstrated). Found beyond the ledger: `mono(short) < 60` would
  have gone red at Space Mono (60.59) — re-pinned < 61; three more
  retired-face figures at five narration sites; one recorded figure
  (133.57) that does not reproduce even on the retired stack, recorded not
  corrected; the treemap MONO pin characterised as bracketing a ≈ (6.714,
  6.778) — catches a face swap, not a one-digit drift — and the UI_PER_PX
  guard as one-sided, both written into the files.

## §Rulings, post-QA fix (2026-08-23, user-reported: click-into-file)

The first user session on the warm build found a behaviour defect outside the
restyle's scope: clicking a FILE tile re-rooted the map to it — an empty
canvas (a file lays out as the one never-painted root cell), a crumb trail
ending on a file, "108.5 MB in view". The mechanism map found
`CellWire.isDir` already on the wire and synchronously in the view's cells —
the deferred-item record was stale — and `zoomTargetNode` simply never asked.
Three sibling paths shared the hole: ⌘↓ descend-largest, the rail's
Return/double-click, and the service itself.

- **R1: a plain click on a file tile is a no-op.** The zoom verb applies to
  directories only; hover already inspects files and the rail already offers
  their two verbs. The hidden-space precedent's sentence is the argument: a
  zoom into it would be a blank map claiming to be a folder. Guarded at
  `zoomTargetNode` via `isDir` — not at `pressableCell`, which must keep
  answering files for hover, and whose call count is source-pinned.
- **R2: ⌘↓ descends into the largest DIRECTORY child**, skipping file
  children; no directory children → the key does nothing. The old "same
  move as clicking the biggest tile" framing is amended where it is written.
- **R3: the rail's Return and double-click refuse on a file row**
  (`ChildRowWire.isDir`); folder rows unchanged. Completes the asymmetry the
  visual-target pass recorded: `descend()` guarded, `reroot()` did not.
- **R4: `ScanService.treemap()` refuses a non-directory root**, in
  `rescan()`'s exact refusal shape — defence in depth behind the renderer
  guards, so no future path can ship the one-cell map.
- **Finding, recorded: docs/tasks.md item 5 was stale** — `CellWire.isDir`
  landed in the fidelity wave and two briefs recorded the landing; the item
  stayed open. Closed with the pointer.

## §Rulings, wave 2

- **P13: the Geist OFL notice is the Google Fonts distribution's**
  ("Copyright 2024 The Geist Project Authors (github.com/vercel/geist-font)"),
  not vercel/geist-font's own LICENSE.txt spelling — the notice must travel
  with the binaries actually vendored, and ours are the Google Fonts build
  (castgorilla's recorded provenance, Geist v5). Both texts are authentic;
  A2 reproduced the applicable one verbatim, unaltered.
- Recorded, no edit needed (the right-again-by-coincidence class):
  `index.html:14` and `renderer-element-contract.test.ts:217` both say the
  three faces are self-hosted — false through the tombstone era, true again
  as of C3. For Wave 3: `docs/design.md:2027`'s `--tracking-caps: 0.13em`
  joins the same class (wrong the whole treemap branch, right again as of
  C3) and must be named at its site; design.md:1879/1896/2030's retired-face
  prose reconciles in A4's scope.

## §Rulings made during the pass

- **P1 (spike §1b): the suite chrome `#23201b` is REFUSED; the three chrome
  aliases stay `var(--surface-0)`.** `#23201b` is L* 12.41, above the new
  canvas at 9.47 — adopting it inverts the ramp-goes-up-once decision and
  makes three chrome strips the lit surface around a recessed map.
- **P2 (spike §2b): hairlines flatten over `--surface-2`** — the lightest
  ground the tokens land on, so the opaque value is a floor. The all-over-
  `--surface-0` alternative is disqualified measured: ΔE 0.88 from the hover
  wash (they would be the same colour) with the loudness ratio inverted.
- **P3 (spike §4c): the `--focus`/`--tm-hover-edge` collision (ΔE 11.60 →
  4.98) is ACCEPTED, exit 3.** `--focus` stays `#f7eedd` (its "not
  negotiable" status and the two-cursors doctrine); the `--tm-hover-edge` =
  `var(--text)` bridge stays (a sanctioned firewall crossing; minting a
  literal re-opens ruling 8). The three-marks distinction re-argues on the
  2px offset and weight, per the spike's drafted replacement paragraph,
  which C2 installs verbatim. The offset and the ring's width are now
  load-bearing: neither may be removed by a future pass without re-opening
  this ruling.
- **P4 (spike §6b): the `-contrast` trio takes the +18 L* recipe**
  (`#a7a099` / `#877f76` / `#756e63`). This also CORRECTS a stale token:
  `--tm-kind-other-contrast #838794` was left at +27.59 L* when the
  2026-08-18 ruling moved its resting half. Cost stated: it falls 5.34 →
  3.44:1 on the canvas — still nearly double its resting value's 1.77, and
  the raised family tracks the resting family again (19.68 vs 19.80, 7.01
  vs 7.05).
- **P5 (spike §5.1): ΔE(smaller, kind-other) held at 19.80** (pure hex
  quantisation from 19.90); the mirror's auditability outweighs 0.10, and
  every nudge that buys it back costs a larger floor elsewhere.
- **P6 (spike §5.2): ΔE(kind-base, canvas) 12.94 → 7.68 is ACCEPTED and
  recorded as arithmetic** — a four-link chain ends at the 0.1734 pin set
  by the rose leaf, which does not move. tokens.css carries the chain so
  the next pass does not re-derive it.
- **P7 (spike §11.3): the case-provenance pair re-points at
  `--tm-hatch-edge`** (`#5a534a` / `'#5A534A'`) — the new `--tm-hatch-a`
  `#262219` is digits-only and would make the test the tautology its own
  comment warns about.
- **P8 (spike §6c): the light block's `--line-*-contrast` divergence
  (different colour AND alphas from the dark block) is a pre-existing
  defect, fixed in this pass** — the block claims to be a mirror; it
  becomes one.
- **P9 (spike §11.2): `--tracking-caps` returns to the suite's 0.13em in
  the FONTS commit (C3), not Wave 1.** Its recorded 0.10em argument is
  "0.13 was tuned for Geist and Geist is gone" — the argument dies the
  commit Geist returns, and the value travels with the face it was tuned
  for. A2 verifies no test pins 0.1em before moving it.
- **P10: the five stale records the spike found are corrected in C2 with
  their own `[verified: run]` marks** — wrong-before-this-pass is stated
  in each correction so the history stays honest.
- **P11 (A1 Stage-1 escalation): the two rules escalated to `--text-dim`
  when `--text-muted` lost AA stay WHERE THEY ARE.** The warm ramp restores
  `--text-muted` to 6.02:1, so the escalation's premise is gone — but
  moving them back is a visible quieting of two live surfaces in a pass
  nobody has yet seen on a display. The tokens.css paragraph records the
  inversion (the warm ramp falls away MORE SLOWLY, not faster) and names
  the two rules as re-openable after launch QA; C2 carries the rewrite.
- **P12 (C1, orchestrator): two assertion gaps A1 found are closed in the
  same commit as the flip** — the light block's mirror claim is now a
  byte-equality assertion (it caught P8's three divergences as its negative
  control's control), and `--tm-smaller-contrast`/`--tm-hatch-edge-contrast`
  got value pins beside the kind-other one, so the next resting-value move
  turns all three raised halves red at once. Both proven by asserted-
  mutation negative controls `[verified: run 2026-08-23]`.

## §Open items carried by the pass

1. ~~The `--tm-bar-alpha` measurement block is NOT re-measured~~ **CLOSED
   2026-08-23 by launch QA measuring the running panel**: all 15 visible
   bars, per-row opacity 0.14–0.22 over the rail's actual `rgb(26 23 20)`
   ground — bar-vs-ground 1.09–1.21:1, `--text-dim` ink on the painted bar
   **8.31–9.21:1, worst 8.31** `[verified: launching 2026-08-23]`. The
   sub-AA worry is discharged by measurement. A1's refusal to publish
   modelled warm numbers stands as the right call — the cool instrument's
   figures still do not reproduce and its construction stays unrecovered;
   the live panel is the claim that matters now.
2. **Four rules rescued by coincidence, now named at their sites** (A1):
   the chevron URI, the status trio's figures, the `--focus` figures, and
   `--text-muted`'s AA all became true again when the warm ramp returned —
   a rule that is right again by coincidence looks exactly like a rule
   that was maintained. Each site now says so.
3. **P11's two escalated rules** are re-openable after launch QA.
