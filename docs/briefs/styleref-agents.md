# The style-reference pass — the five agent contracts

**Read [`styleref-context.md`](styleref-context.md) IN FULL first**, then
`AGENTS.md`. This file is only the per-agent scope; every ruling, every measured
number and every decline lives in the context brief, and a contract here that
seems to contradict it loses.

Five agents run concurrently. **There is no Phase 1** — every engine edit this
pass expected was refused on measurement or arithmetic, so `packages/engine` and
`packages/scanner` are both sentinels and their test outcomes must come out
byte-identical (85 swift; the `engine-*` files unchanged).

## Rules that bind all five

- **Your pathspec is exclusive.** Never edit another agent's files. For the frozen
  set — `store.ts`, `main.ts`, `views/contracts.ts`, `views/dom.ts`,
  `element-ids.ts`, **and `test/renderer-styles.test.ts` for this pass** — write
  the exact replacement text in your report and the orchestrator applies it.
- **Commit at sensible intervals, pathspec-limited, NAMING FILES**:
  `git commit -m "…" -- path/one path/two`. `-m` before the `--`. Forward only,
  never `--amend`. `git show --name-only HEAD` after every commit.
- **All four gate legs before every commit.** Baseline: 1634 vitest / 38 files /
  85 swift / both typecheck legs clean. Transient reds in another agent's
  in-flight files are expected (Gotcha 9): prove each is outside your pathspec
  with `git diff --name-only`, say so in the message, keep your own scope green.
- ⚠️ **Every new assertion gets a NEGATIVE CONTROL.** Break the thing, watch it go
  red, restore it, and say so in the commit message. Five tests in the mock-gap
  pass were green while checking nothing. **And write the negative half** — an
  assertion that only checks the good string passes on a surface printing both.
- ⚠️ **An exemption or filter in a test is a claim that the excluded region is
  covered elsewhere. Name that elsewhere in the comment**, or the exclusion is the
  blind spot. Two of launch QA's seven defects were exactly this.
- **A moved colour whose comment still carries the old derivation is a false
  claim.** The comment is part of the change.
- Mark every claim `[verified: run|source|launching]` or `[inferred]`. Zero emoji
  in anything user-facing; U+26A0 is fine in comments. No `npm install`.
- **The hover path allocates nothing.** No object literals, array methods or
  string building in per-frame code.

---

## Agent A — the token layer

**Owns:** `packages/app/src/renderer/styles/tokens.css`,
`packages/app/src/renderer/styles/base.css`

1. **The nine type steps** (ruling: user decision 3). Adopt
   34 / 19 / 18 / 15 / 13 / 13.5 / 12 / 11 / 11. Delete `--fs-2xs` (10px),
   `--fs-md` (14px), `--fs-2xl` (26px), `--fs-display` (44px). `--fs-xl` 20 → 19,
   `--fs-lg` 16 → 18, and add the 13.5px body step.
   ⚠️ **`--fs-3xl` (34px) and `--fs-display` (44px) are used ZERO times in the
   cascade today** `[verified: run]` — the top of the scale is dead. 34 wakes as
   the rail headline, so **delete `--inspector-size-fs` (30px) and
   `--inspector-name-fs` (17px) entirely**; the rail consumes ramp steps now.
   `renderer-styles.test.ts:2720-2734` asserts both off-ramp tokens exist and that
   the ramp contains neither 17px nor 30px — that whole clause inverts. Propose
   its replacement in your report.
2. **Per-step leading tokens** (ruling 29). The reference's leadings are absolute
   and **no multiplier set can express them even in principle** — the two 11px
   steps want 15 and 14 `[verified: run]`. Give each step its own leading. Keep
   `--lh-tight/snug/base` for prose that is not on the ramp, and say in a comment
   which is which, because a future reader will otherwise use the wrong one.
3. **Spacing** → 2 / 4 / 8 / 12 / 16 / 22 / 32. `--space-5` 20 → 22; retire 24 and
   48; add the 2px step. ⚠️ **`--space-5` and `--space-6` currently size an ICON
   BOX in five places** (`base.css:321,380,394`, `components.css:227,2453`) rather
   than a gap `[verified: run]`. **Introduce icon-size tokens for those** — the
   reference's scale says nothing about glyph boxes, and remapping 20 → 22 would
   silently resize five icons. Coordinate with B by naming the tokens in your
   report; B owns the `components.css` call sites.
4. **Radii.** `--radius-control` 9 → 7. Add the 5px list-row step. `--radius-sm`
   6 and `--radius-lg` 12 are already right. **Keep `--radius-md` (11) and
   `--radius-pill`** — the reference's "no value outside this list" is stated for
   type and spacing, not radii.
5. **`--gap-control-row` 10 → 16** (ruling 28). ⚠️ **`tokens.css:1658` records the
   token as "deliberately NOT a `--space-*`" and at 16 it equals `--space-4`** —
   rewrite that comment or somebody will tidy the token away.
6. **The three changed leaves**: `--tm-branch-1-leaf` → `#3d9d94`,
   `-3-leaf` → `#a85c78`, `-4-leaf` → `#8cb253`. Violet and amber unchanged.
   ⚠️ **The palette may no longer claim "+10 L\* with a\* and b\* held"** — that
   now describes two of five. Write the ΔE ≥ 9 rule with each pair's measured
   value beside it, from the context brief's table.
7. **Kind** (rulings 14–15): media `#977fea`, archive `#c4657e`, code `#79cdc4`,
   cache `#e0b355`, document lime, other `#565a66`; `--tm-kind-other-contrast` →
   `#838794`. Log that `#565a66` **wins against the hatch** (ΔE 11.32 → 19.27,
   closing a shipped near-collision) and **walks in against `--tm-smaller`**
   (15.50 → 10.59, and its contrast cousin 15.51 → 10.67). **Do not repeat the
   reference's "well clear of both" sentence — half of it is false.**
8. **Hatch**: 6px stripes at 135°.
9. **`--caution`, `--border-control`, `--positive` are all DECLINED** (ruling 26).
   `--warn`, `--line-strong` and `--ok` do not move. Do not "tidy" them toward the
   document.
10. **Motion**: add `--dur-mode` (180ms) and `--dur-sheet` (140ms);
    `--shadow-sheet` `0 24px 60px rgb(0 0 0 / 0.6)`. ⚠️ `--shadow-3` is **shared
    with `.refusal`**, so add a token rather than retuning `--shadow-3`.
11. **Wire the two dead tokens.** `--tm-label-size` (15px) and
    `--tm-label-weight` (600) are declared and unread; the canvas uses literals.
    This repo's own rule is that *a number the renderer reads is an interface, and
    an interface is a token*. C makes the renderer read them — keep the values and
    say in the comment that C's fallbacks are pinned against them.
12. ⚠️ **The label-ink comments are now wrong everywhere.** `LABEL_INK_LIGHT_ALPHA`
    goes 0.6 → 1.00 (C's change). "White at ≥60% alpha" was always a **floor**, so
    pure white is inside the rule — but every comment quoting **60%** now
    describes nothing. Find and rewrite all of them.
13. ⚠️⚠️ **`tokens.css:672-679` is wrong FIVE times and must be re-derived, not
    edited.** It contradicts itself inside one sentence ("the two that do not clear
    AA … are above the 4.5 AA line"); it measures **pure white** where the renderer
    painted white at 60%; "best of" is not what `contrastText` does; and **its
    "worst two" were the wrong two even in its own units** — it named the 3rd and
    4th and omitted the only fill genuinely under 4.5 `[verified: run]`. The
    replacement facts: **worst two by picked ink are rose container `#8a4a63` at
    3.46:1 and violet leaf `#775dd1` at 3.61:1; 5 of 10 under 4.5, 0 of 10 under
    3** — and after C's ink change the worst NAME on the map is **4.21:1**. This
    paragraph is a `[verified: run]` comment that was false in five ways; write the
    new one so it states its ink, its alpha and its method.
14. **"At least ΔE 37 apart pairwise"** for the Kind classes is **36.96** and
    always was. Correct it.
15. **The MAPPING TABLE** comment block: each reference token beside its shipped
    one. ⚠️ Include the warning that **`--text-2` is 18px in the reference and
    `#a0a3ad` in this repo.**

**Do not** touch `components.css` (B), the renderer (C/D/E), or
`renderer-styles.test.ts` (orchestrator — propose).

---

## Agent B — the cascade

**Owns:** `packages/app/src/renderer/styles/components.css`

1. **Every use site A's token changes move.** The type sites, the spacing remaps
   and `--radius-control`'s new value. A has landed and its names are below.
   ⚠️ **THE BRIEF'S "five icon-box sites" WAS WRONG IN ITS CATEGORIES, and taking
   it at face value would have put an icon token on a chip.** Corrected by A
   `[verified: source]`: only two of the five are icon boxes (`base.css:380`
   `.icon`, `:394` `.icon--lg`, both already handled by A). `base.css:321` is
   `input[type='checkbox']` — a control box, also A's. **The two that are yours
   are CHIP HEIGHTS, not icons**: `components.css:227` (`.chip { height }`) and
   `:2453` (`.collector__chip-remove { height }`), and both take **`--chip-h`
   (20px)**.

   A also found three boxes on the spacing scale the brief missed, all inside A's
   own files and already landed — including one worth knowing about because it is
   not a box at all: **the select's right padding is chevron clearance**, so 22px
   would have clipped the glyph by 1px and it took `--space-7` instead. If you
   meet a `--space-*` that is holding a glyph rather than separating two things,
   that is the pattern.

   **Your other forced edits from A's deletions**, the nine offenders in the
   unknown-token sweep: `--fs-md` at `.btn` and `.volume-row__name`; `--fs-2xl` at
   `#picker-heading`; `--fs-2xs` at `.tech__body`; `--space-6` at
   `.sheet__scrim { padding }`; `--space-8` at `#feedback { width }` and
   `.tech__body { max-height }`; and `--inspector-name-fs` / `--inspector-size-fs`
   at the rail header, which become **`var(--fs-lg)`** and **`var(--fs-3xl)`**
   (the orchestrator has already moved the assertion, so those two are red until
   you land).

   ⚠️ **And two that go red NOWHERE, which is why they are written down here:**
   `--fs-lg` and `--fs-xl` still resolve but now hold **18 and 19** instead of 16
   and 20, at `.refusal` and `#settings-heading`. **Confirm those two rules still
   want those steps rather than assuming they do** — a token that changed value
   under a rule that did not change is invisible to every test in this suite.
2. **The inspector list row**: 26 → 28px tall, 5px radius, 2px apart.
3. **Badges**: hue at 15% over the canvas. ⚠️ Today `--regenerates` uses
   `--warn-soft` = hue at **14%** over `--surface-2`, and the same pair dresses the
   confirm sheet's `.sheet__risk--regenerates` — **that cross-surface identity is
   pinned** (`renderer-styles.test.ts:1537-1556`). Moving 14 → 15 must move both
   or neither; measured, the two composites differ by ΔE < 0.1, so **state whether
   this is worth any churn at all** and be willing to conclude it is not.
4. **The map inset** (reference: `--space-2` on all four sides). Today it is
   **24px** — `.chart-well { margin: --space-4 }` plus `.tm-well { margin:
   --tm-well-pad }`. ⚠️ **There are breakpoints you must not miss**:
   `@media (max-width: 1180px)` → `--space-3` and `(max-width: 1040px)` →
   `--space-2` `[verified: source, components.css:3286,3296]`, so **at the 980px
   minimum window the outer margin is already 8px** and collapsing it is worth
   8px/side there, not 16. Collapse `.chart-well`'s margin and let
   `--tm-well-pad: 8px` be the single inset. ⚠️ **`--tm-well-pad` is load-bearing
   and does not move**: it is the space the 8px hover offset was resolved in, and
   `renderer-treemap.test.ts` bakes it into hit-test fixtures. Read the boxed
   comment at `components.css:1431` before touching either margin — the inset had
   to be a margin, and it says why.
5. **The status bar's divider** before the bin (a 1px rule, per the reference's
   component card).
6. **The toolbar** absorbs `--gap-control-row`'s new value; verify nothing clips.
   The measured slack at 980px is **+247px** with the 18px/600 volume name, so
   this should be free — but E is changing that name's size concurrently, so
   **check, and do not assume.**

### What A hands you that was not in the original brief

7. ⚠️ **`.inspector__percents`'s two-line floor is computed from a leading the
   element does not use, and this pass created that.** It reserves
   `calc(var(--fs-xs) * var(--lh-base) * 2)` = 35.2px, while the 11px step's
   actual leading is now `--leading-xs` = 15px, so two real lines are **30px**. It
   **over**-reserves by 5.2px — safe today, and wrong tomorrow. It becomes
   `calc(var(--leading-xs) * 2)`.
   ⚠️ **`.inspector__path` is the same shape with a trap attached**: its
   `min-height: calc(2em * var(--lh-snug))` is internally consistent *only while*
   the element keeps its own `line-height: var(--lh-snug)`. **If you repoint that
   line-height to `--leading-xs`, the `min-height` must move in the same edit**, or
   the reservation silently stops meaning "two lines". Both floors exist because
   the panel repaints on every mouse-move above buttons that stage deletions, so a
   reservation that stops meaning what it says moves rows under a live pointer.
8. **`.sheet__headline` is on the wrong tracking, and there is now a token for
   it.** It takes `--fs-xl` (19px) **and** carries `.display`, so it wears
   `--tracking-display` (−.02em) where the reference's Scale card says the 19px
   step is **−.01em**. A added **`--tracking-title`** for exactly this.
   ⚠️ **Six of the nine steps are explicitly 0 in that card** — tracking on a body,
   row, tile or meta step is *leaving* the table, not being tuned.
   ⚠️ **`.display` keeps `--lh-tight` as a MULTIPLIER and must not be given an
   absolute**: it has five consumers across at least two steps (`.sheet__headline`
   at `--fs-xl`, `.refusal__headline` at `--fs-lg`), so one absolute would hand a
   19px headline a 38px line. 1.2 is deliberately the loose side.
9. **`--fs-base` now means the ROW step (13/16), not prose.** A moved the `body`
   default to `--fs-body` / `--leading-body` (13.5/21), on the asymmetry of the
   failure modes: defaulting to the row step sets *every paragraph in the product*
   at a 1.23 line, while defaulting to prose gives an inheriting row a 21px line —
   which is what ships today (1.6 × 13 = 20.8) — and **rows and controls are
   flex-centred inside `--inspector-row-h` and `--control-h`, so no box moves**.
   Measured: 45 of your 168 rules set a font-size, so ~123 inherit, at +0.5px each
   `[verified: run]`.
   ⚠️ **The token's NAME now lies** and A wrote that in capitals at both sites
   rather than renaming mid-pass. It is the row-and-tile step; `--fs-row` is what
   it means. Do not "fix" it by moving rules onto something else.

⚠️ **The literal rule binds you hardest**: a raw colour, length, duration or
shadow literal in `components.css` is a bug. The only exemptions are the inline
data-URI chevron and hairline-scale geometry (1px/2px/3px). `@media` breakpoints
are forced literals and stay.

**Do not** touch `tokens.css`/`base.css` (A) or any `views/*.ts`.

---

## Agent C — the map renderer

**Owns:** `views/treemap.ts`, `views/treemap-overlay.ts`, `lib/rects.ts`,
`test/renderer-treemap.test.ts`

1. ⚠️⚠️ **THE INK PACKAGE, AND ALL FOUR CONSTANTS LAND IN ONE COMMIT.**
   ```
   LABEL_INK_LIGHT_ALPHA         0.6    -> 1.00     rects.ts:282
   CONTRAST_LUMINANCE_THRESHOLD  0.1371 -> 0.1992   rects.ts
   LABEL_SECONDARY_ALPHA         0.62   -> 0.82     treemap.ts:1696
   LABEL_QUIET_ALPHA             0.55   -> 0.75     treemap.ts:1698
   ```
   **The threshold must not be split from the ink**: the old threshold against the
   new ink makes `contrastText` pick the **worse** ink on every fill between the
   two crossovers, and each half looks innocent alone. **Three fills flip to the
   light ink and all three gain — name them in the message.** Outcome to assert:
   worst NAME **4.21:1**, worst SIZE **3.37:1**, worst QUIET **3.08:1**, loudest
   size/name ratio **0.82**. The quiet margin is +0.08 and that thinness is
   recorded rather than hidden.
   ⚠️ **The alphas MULTIPLY into the ink's own alpha** — `treemap.ts:2174` says so.
   Any test you write about an effective alpha must derive it the way the code
   does, which is the first of Gotcha 17's five shapes.
2. **The fallback enumeration moves in lockstep with A's tokens.** This file is
   where Gotcha 12 lives and where two live drifts were already caught. Every
   changed leaf, every Kind value, `--tm-kind-other`, the hatch numbers, and the
   two new label tokens.
3. **The hatch**: 6px stripes at 135° (today 2px at 45°). `hatchTilePx` is
   `(width + gap) × √2` — re-derive it, and keep the dot lattice's **no-√2** rule
   intact; the boxed comment at `rects.ts:484` explains why they differ.
4. **Read `--tm-label-size` / `--tm-label-weight` instead of the literals**
   `LABEL_NAME_PX = 15` / `600`, and pull them into the fallback sweep.
   ⚠️ **`LABEL_NAME_PX_COMPACT = 13` is the ENGINE's constant and stays imported**
   — `HEADER_HEIGHT_NAME` owns that constraint (`6 + 13 = 19 ≤ 20`).
5. **The 180ms mode cross-fade** (new). Build the target fill array, then
   interpolate per tile over `--dur-mode`. Geometry is untouched, which is the
   point of the shared layout. ⚠️ **Labels must NOT be suppressed** — unlike the
   zoom, nothing about them changes across a mode switch, so suppressing them
   would make a colour change look like a reflow. Cut under reduced motion
   (`prefersReducedMotion()` is asked per re-root, not cached). Reuse the zoom's
   rAF machinery; do not add a second loop.
6. **The Kind alpha floor** 0.25 → 0.55. The shipped form is
   `KIND_ALPHA_MIN + (share / 100) * (1 - KIND_ALPHA_MIN)`, so raising the constant
   is the whole change and the range still ends at exactly 1.00 at share 100 —
   **do not spell `0.45` as a second literal.** ⚠️ Log the cost the context brief
   records: alpha encodes byte share, so the floor spends half the encoding's
   dynamic range and a 5%-media folder now reads as more strongly classified than
   it is.
7. ⚠️ **Ruling 31: the darkest-fill test moves and its comment is a false claim
   under the new palette.** `expect(overall.fill).toBe('#2f323c')` becomes
   **`#382d6c`** (the violet fold), the ratio clause **rises 6.66× → 7.88× and
   holds**, and the comment saying the fold "did NOT take that title" must be
   rewritten because now it does. **Either half of the Kind change fires this
   alone** — floor-only gives `#3a3d47`, grey-only `#32353f` — so it is not
   optional. Keep it a **ratchet**; label the unit as a raw luminance ratio, and
   give the WCAG figure (1.61:1) beside it.
8. **Ruling 27's missing assertion — a live Gotcha 12.** `tokens.css:1371` says
   `--tm-pad-2: 10px; /* = TILE_PAD_D2 */` and **no test anywhere compares them**
   `[verified: run]`. Add an assertion for the **whole geometry mirror** —
   `--tm-gap`, `--tm-gap-deep`, `--tm-pad-1/2/deep`, `--tm-radius-1/deep/min-h` —
   against the engine's and `rects.ts`'s constants. ⚠️ `TILE_PAD_D2` **stays 10**;
   nothing about the pad changes, only the fact that a drift would now be caught.
9. ⚠️ **Ruling 32: close the firewall's hole.** `forbidden()` tests equality
   against `--accent` and `--selection` only, plus a separate `--destructive`
   clause — **so a ΔE 0.00 collision arriving through a NEW role name ships
   green**, which is exactly what `--positive` and `--caution` would have been.
   Rewrite the sweep to enumerate **every** role colour token.
10. **Gate assertions 1, 3, 4 and 6** (context brief, Phase 3 table) belong to you
    where they concern the canvas. ⚠️ **Assertion 2 keeps its refusal** (ruling
    18) and **nothing may assert that a thin fold exists** — that is the tripwire
    mistake recorded in Gotcha 17.
11. ⚠️ **Ruling 33: restate the census assertion to name its box.** "At the shipped
    viewport" means a **drawable box**, not a window: 1600×1000 drawable needs a
    ~1968×1203 window, and at a real 1600×1000 window the map draws **46 cells,
    below the assertion's own floor of 50** `[verified: run]`. Do not re-tune
    `MEANING_FLOOR` — that is out of scope and recorded as a known-open. Just make
    the assertion say which box it is about, because a number that reads as "the
    shipped viewport" and means something else is the shape of every defect in
    Gotcha 14.

---

## Agent D — the rail

**Owns:** `views/inspector.ts`, `test/renderer-inspector.test.ts`

1. **The headline** moves 30px → the 34px ramp step; **the name** 17px → 18px.
   Both off-ramp tokens are deleted by A, so consume ramp steps. Keep
   `.inspector__unit`'s `em` ratio, keep `tabular-nums`, and ⚠️ **keep
   `headerSpoken` byte-identical** — it is the panel's accessible name and a name
   split into two typographic ranks is still one string to a listener.
2. **The row bar** keeps its **branch hue** (ruling 19 — the hue is what ties a
   row to its tile, and the accent has documented jobs that a data bar is not)
   and takes the reference's **22% → 14% step down the list**. `--tm-bar-alpha` is
   a single value today; it becomes a ramp. **A has already stated the shape it
   will accept, so build against this rather than proposing another:**

   ```css
   --tm-bar-alpha: 0.22;      /* the FIRST row's strength — name and value unchanged */
   --tm-bar-alpha-min: 0.14;  /* the last row's */
   ```

   Two properties make that shape the right one and both are worth preserving:
   `--tm-bar-alpha-*` is already covered by the existing `'--tm-bar-alpha'` entry
   in `NON_COLOUR_PREFIXES` (it is a `startsWith`), so **no test table has to move
   for the second token**; and the existing token keeps its name and value, so the
   rail's no-animation argument recorded at it survives verbatim — an opacity that
   never *transitions* is still a constant.

   **Interpolate over the CURRENTLY VISIBLE row count, not the 27-row pool**, and
   comment what a one-row list gets (0.22, not the midpoint). A explicitly refuses
   three shapes: a per-row token table (`--tm-bar-alpha-1..N` is a ramp whose
   length is a lie about a variable list), any per-row alpha baked into a colour
   (ten branch fills × N rows), and any spelling that puts the number in TS with
   no token behind it. ⚠️ **A owns `tokens.css`; ask for the two tokens in your
   report if they are not there when you land, and leave the red rather than
   declaring them yourself.**
3. ⚠️⚠️ **The Kind dot is deleted AND the class word joins the spoken sentence, in
   one commit** (ruling 30). The spike settled the open question: the class is
   **not** spoken today, and `writeRow` has **no `kindClass` parameter at all** —
   the class reaches only a CSS variable name, a `cache`→`regenerates` boolean and
   a fill `[verified: source]`. **So the `aria-hidden` dot was never a carrier for
   a listener, and deleting it removes the only carrier there was.** This is a
   signature change up the call chain, not a string edit. **Deleting the dot
   without adding the word takes a fact off the accessibility surface** — and this
   rail *is* the accessibility surface (ruling 9).
4. **Deferred item 11 closes here.** The dot's `MIN_DOT_ALPHA` 0.35 and the tile's
   new 0.55 floor become one rule. The dot's ground stays its own (the panel's
   near-black, not `--tm-kind-base`) and the comment says why an 8px circle on a
   different ground shares the tile's alpha rule. ⚠️ The comment beside it today
   asserts a relationship that **stopped being true** when the tile gained its
   floor — replace it, do not extend it.
   ⚠️ **If you delete the dot per item 3, say explicitly in your report whether
   item 11 is closed by deletion or still live for the row's fill**, and update
   `docs/tasks.md`'s item 11 accordingly — do not leave two documents disagreeing.
5. ⚠️ **Do not disturb the two min-height floors.** `.inspector__badges` and
   `.inspector__percents` exist because the panel repaints on every mouse-move and
   a row that shifts under a moving pointer sits above buttons that stage things
   for deletion. A `min-height` is **inert on a box whose `hidden` computes to
   `display: none`** (Gotcha 18) — which is why the TS half stopped toggling the
   badge container. **Keep that.** The 28px row height changes what those floors
   are worth; re-measure and say so.
6. Row geometry (28px, 5px radius, 2px gaps) is **B's** in CSS. Your side is
   anything TS writes inline — the bar width, the ids, the pool.

---

## Agent E — the chrome

**Owns:** `views/toolbar.ts`, `views/breadcrumb.ts`, `views/status-bar.ts`,
`views/feedback.ts`, `test/renderer-chrome.test.ts`,
`test/renderer-element-contract.test.ts`

1. **The volume name** 13px/`--text-2` → **18px / 600 / `--text`** (the
   reference's `--text-2` type step — see the MAPPING TABLE warning). ⚠️ It must
   still truncate and stay **draggable**: `renderer-styles.test.ts:2351-2383` pins
   both, and the titlebar is a window-drag surface. Measured slack at the 980px
   minimum is +247px, but B is changing the control gap concurrently — verify.
2. **The breadcrumb ↑ moves to `--accent`** (ruling 21). ⚠️ **This is a FOURTH job
   for the accent and it is an amendment, not a precedent.** It stays **disabled
   where `upTargetFrom` answers null**, because a live control with nowhere to go
   and a dead one with somewhere to go look identical from outside. The disabled
   state must not read as accent-coloured-but-inert.
3. **The status bar's divider** is B's in CSS; yours is only markup if one is
   needed.
4. **The FDA band's body sentence.** The reference's own `--text-body` specimen is
   cause-then-effect: *"3 folders could not be read, so 30.1 GB is missing from
   this map."* The shipped `fdaBandBody` is effect-then-cause. Adopting is a copy
   improvement and is **in scope** — ⚠️ but `lib/fda-copy.ts` is **not in your
   pathspec**; propose the new string in your report. And note **nothing pinned
   what that band prints** until the mock-gap pass added the pin, so whatever
   lands must keep a pin with a negative control.
5. ⚠️ **Do not move the band's structure.** `#status-banner` is correctly a
   **sibling** of `#chart` and `#status-bar`; the historic bug was that the
   `.banner` **card is a child** of it, which is why `.status-banner > .banner`
   exists. An assertion comparing elements that never match the same selector
   **could never fire** and is Gotcha 17's second shape. If you touch that area,
   prove your assertion fires.
6. **Keep every exact-copy assertion honest**: `role="toolbar"` +
   `aria-label="Chart controls"`, the `Detail:` label with `for="depth-control"`
   and **no `aria-label` on the select** — an element carrying both takes the
   aria-label and ignores the label (Gotcha 15a). ⚠️ **Before putting an
   `aria-label` on anything, check what role the element computes to**; this repo
   has hit the name-prohibited family three times.
7. **`'age'` stays absent** (decision 2). Four places document its absence and the
   key `3` stays unbound. If the reference's three-segment mock tempts a change,
   re-read the decision.
