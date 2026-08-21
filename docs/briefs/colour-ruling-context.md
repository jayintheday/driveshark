# The colour-system ruling — 2026-08-18

Source: `Colour system ruling.dc.html` in the Claude Design project, written by
the design agent **after reading this session's own assessment of the shipped
colour system**. Unlike the five artefacts before it, it is not a review of a
screenshot: it ratifies six behaviours as built (two of which it says correctly
overruled the original spec) and asks for four changes.

**Three of the four are implemented. One is refused on measurement, and one is
adopted at a different rung than it asked for.** Every number below is
`[verified: run 2026-08-18]` from a script over the shipped and fallback
palettes; none of it has been seen on a display.

---

## What the document got right, and it is most of it

Its own palette arithmetic checks out. Its five white-on-fill contrast pairs are
accurate to within 0.9 (it understated rose container, 8.1 against a measured
8.97), its ΔE 9 leaf/container claim holds on all five pairs (10.35 to 20.24),
and its "no pair member within ΔE 10 of a reserved colour" holds with the
tightest at 13.57. **This is the first design artefact on this branch whose
"as measured" column did not need correcting** (contrast gotcha 21).

---

## 1 · §A — Kind mode: alpha-as-share retired. ADOPTED.

`KIND_ALPHA_MIN = 0.55` and the `MIN + (share/100) * (1 - MIN)` remap are gone.

    share >= 50      flat class colour, no composite
    1 <= share < 50  class colour at KIND_ALPHA_PARTIAL 0.62 over --tm-kind-base
    share < 1        unchanged: no Kind claim, branch fill (KIND_SHARE_MIN)

The argument that decides it is not the one about legibility, which the 0.55
floor already answered. It is that **the ramp contradicted the rule forty lines
below it in the same function**: `cellFill` refuses to lighten a Kind leaf
because "the mode's whole claim is that two tiles of the same class look the
same", and alpha-as-share broke that claim on every tile.

The dilution rule is untouched — unclassified bytes still count toward the
denominator and toward no class's numerator.

**Consequence, measured and recorded rather than found later:** the two states
separate by ΔE 14.80 (code) to 24.11 (media) — except `other` at **4.42**, the
narrowest by a factor of three. "Mostly unclassifiable" and "entirely
unclassifiable" therefore read nearly alike. Accepted; recorded at
`--tm-kind-other`.

**And `docs/tasks.md` item 11 closes as a side effect, by the fix its own
comment named.** The alpha rule was spelled twice — inline in `treemap.ts` and
as a function in `inspector.ts` — held together by a test that read the other
file as source text. `treemap.ts` now exports `kindAlpha`; the rail imports it;
the source-text test **inverted** and now asserts the copy cannot come back.

## 2 · §B — the whole palette into the dark half. ADOPTED.

    violet  #4C3A9E / #6B4FC4      amber  #74501E / #8F6428
    teal    #265F5A / #2F7F78      rose   #6B3A4E / #A85C78
    lime    #3E4D1B / #55692F

⚠️ **The document's stated reason is stale about the build and the change is
right anyway.** It says the palette "breaks the firewall" because the ramps end
on `#8B6FF0`/`#4FD1C5`. That was true of the *spec*, and of the renderer's
fallback ramp for a whole branch (gotcha 12) — but the shipped tokens were
nudged off those values two passes ago and the firewall assertion has been green
since. The premise is wrong; the instruction is sound on its own merits, which
are the ink (below) and the pin-list note that fills read too pale.

**What it actually buys, which is larger than the document claims.** It says
amber "was the only branch light enough that white failed." Measured, **ten of
sixteen shipped fills failed white 4.5:1** — teal leaf 3.26, amber container
3.28, amber leaf 2.69, lime container 3.90, lime leaf 2.44, and five of the six
Kind classes, worst `document` at **1.75:1**. Under the new palette the worst is
the rose leaf at **4.70:1**.

Firewall margin got wider, not narrower: minimum ΔE from any fill, partial
composite or fold to a reserved colour is `--accent` **13.57**, `--selection`
**30.99**, `--destructive` **18.40**. The old tightest was the Kind media tile,
which was `--accent` nudged just far enough to clear the assertion.

## 3 · §C — white ink always, dark branch deleted. ADOPTED, at a different rung.

The four render-path ink selections are now `palette.inkLight` unconditionally.
`contrastText` is kept and asked over the whole palette in the test suite, which
is what §C asked for.

⚠️ **THE ORDER IS LOAD-BEARING AND IS WRITTEN INTO BOTH FILES.** Deleting the
flip against the *old* palette ships white ink on five fills that fail 4.5:1 —
the flip stops rescuing them and nothing replaces it. §B pays for §C. The gate
that makes it safe: max relative luminance across every fill, fold and Kind
composite the map can paint is **0.1734**, against
`CONTRAST_LUMINANCE_THRESHOLD` **0.1992** — so `contrastText` answers `'light'`
for all of them anyway. The predicate did not become wrong, it became constant.

The per-frame ink re-decision in the cross-fade goes with it, and the hazard it
existed for goes too: a linear blend between two colours of luminance ≤ 0.1734
cannot exceed 0.1734. That is arithmetic, not a sample of frames.

⚠️ **§C's 0.70 for the size line is DECLINED, and its number is adopted one rung
down instead.** The document describes two ink ranks. There are **three** —
name, quantity, context — and the third exists because the design review's
fourth cause was "sizes shouting as loudly as names." Swept over every paintable
surface, the worst contrast white reaches is:

    0.82 -> 3.739    0.75 -> 3.386    0.70 -> 3.166
    0.66 -> 2.996    0.64 -> 2.901    0.62 -> 2.822

**3:1 is crossed between 0.70 and 0.66.** Putting the size line at 0.70 leaves
`LABEL_QUIET_ALPHA` — which must be quieter still — with nowhere legal to stand,
and collapses the third rank into the second. So the ladder is **1.00 / 0.82 /
0.70**: the ruling's number lands on the rank that had headroom, every rung
clears 3:1, and the gap between the two subordinate ranks **widens** from 0.07
to 0.12.

### The result nobody asked for, which is the best thing in the pass

`renderer-treemap.test.ts` carried a **known-open** from ruling 24: 15px/600 is
not WCAG large text, so 4.5:1 applies to the name line, and **63 of 627 surfaces
were under it**, worst 4.21. It could not be closed because the style reference
ratified the container fills byte for byte *and* asked for 4.5 against them.

The ruling withdrew that palette, which dissolves the contradiction rather than
trading it off. **All 627 surfaces now clear 4.5:1**, worst 4.70. The ratchet
that recorded the defect (`expect(clear).toBeLessThan(SURFACES.length)`) was
gotcha 17's "the tripwire asserts the DEFECT" and has been inverted.

## 4 · §D — kind palette darkened: ADOPTED. Fold floor: REFUSED.

The six classes are now the branch leaves — media = violet leaf, archive = rose
leaf, code = teal leaf, cache = amber leaf, document = lime leaf, `other` its
own `#3F444F`. Ruling 14's permutation is retired, not re-permuted. `cache`
keeps amber, which is what ruling 14's own argument asked for.

**Recorded cost of the shared palette, which no swatch table can show:** a
sub-1% tile in Kind mode falls back to its **branch** fill, so a Kind map can
draw a branch leaf and a class fill of the *same literal* side by side meaning
two different things. Five of six classes collide that way by construction.
Accepted — the gate fires rarely, and the alternative is the permutation the
ruling just removed.

**A second pair walked in:** `--tm-kind-other` is now **ΔE 4.17** from
`--tm-hatch-edge` (was 5.59), the tightest this token has ever been. Survivable
only because one is a 1px dashed rim and the other a solid fill in one mode. ⚠️
If the hatch is ever restyled as a fill, re-measure this first.

### ⚠️ The fold floor is refused: it fires zero times, and both premises are false

§D asks for the fold to be clamped to stay at least L\* 8 above `--tm-canvas`,
on two stated grounds. Swept over all **23 fold grounds reachable in either
mode** (ten branch fills, six classes flat, six composited, `--tm-smaller`):

| §D's premise | Measured |
|---|---|
| "trips the invariant that nothing may be darker than the canvas" | **0 of 23** are darker. The darkest is `#24272e` at L\* 15.61 — **+11.26** above the canvas, already clear of the proposed 12.35 floor |
| "the clamp keeps the fold's own label above 4.5:1, which the unclamped value does not" | **0 of 23** are below 4.5:1. The worst is **9.43:1**, more than double |

`packages/engine`'s own record already refuses two fold-floor rules on the
grounds that **a rule nothing exercises is worse than no rule**. This is the
third, and it is the cheapest of the three to check.

The reason the premise felt true is real but points the other way: darkening
every parent *does* darken every fold, because a fold is its parent mixed toward
the canvas. The luminance ratios all fell (darkest fold 7.88x → **5.62x** in the
branch-only sweep, 5.27x → **4.20x** in the sweep that includes Kind folds). But
the rule is about *sign*, not margin, and the quantity that governs legibility
moved the other way.

---

## Gate

`[verified: run 2026-08-18 — 1869 vitest across 39 files, 85 swift, both
typecheck legs clean]`

⚠️ **That figure was taken on a tree carrying a SECOND session's uncommitted
work** — a depth-default 3 → 2 change plus a toolbar rework across eleven files
(`main/prefs.ts`, `element-ids.ts`, `index.html`, `store.ts`, `components.css`,
`toolbar.ts`, four tests, and `packages/cli`). Those files are **disjoint from
this pass's six** and were last written at 16:46, before this pass began at
16:48. This pass's commit is pathspec-limited to its own six files. The 1869 is
therefore a true statement about the tree and **not** attributable to this pass
alone; the pre-pass baseline was 1859.

⚠️ **`packages/engine` and `packages/scanner` are untouched** and were not
edited by this pass at all — the two-state rule and the ink are renderer
decisions, and `kindShare` already arrives on the wire as 0–100. `packages/cli`
is **not** a sentinel this time, but only because the other session moved it.

## Not done

- **Nothing here has been seen on a display.** Every appearance claim is
  `[verified: run]` or arithmetic. Launch QA has not happened, and on this
  branch it has never once come back empty.
- `docs/design.md` still describes the ink flip and the share-driven alpha.
- `docs/tasks.md` item 11 is closed by this pass and its entry not yet struck.
