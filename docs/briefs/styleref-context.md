# The style-reference pass — shared context (read before any `styleref-*` brief)

**Branch `redesign/treemap`.** A new design document, `Style reference.dc.html`
(Claude Design project *DriveShark UI alternative directions*), is the fourth
artefact this branch has been measured against — after `Treemap spec.dc.html`
(the fidelity wave), the calm pass's diagnosis, and `Treemap design review.dc.html`
(the design review pass).

**It is not a critique of a build. It is a token contract**: nine type steps,
seven surface and line steps, a five-hue map palette with two fills each, a
seven-step spacing scale, chrome dimensions, radii, motion durations, four
component recipes, one copy-paste token block, and six assertions it proposes
adding to the gate. Its own framing sentence: "everything needed to build the
interface without inventing values."

Where this document and the reference disagree, **this document wins** — every
divergence below says why, and each one is a user-visible decision the
orchestrator took rather than an implementation convenience.

---

## Three facts that frame the whole pass

### 1. Most of the reference is already shipped

Verified before any work was briefed `[verified: source]`:

| The reference asks for | Shipped |
|---|---|
| five branch `fill` hexes | `--tm-branch-0..4` **byte for byte** |
| fold = parent fill @ 55%, 1px white-10% dots on a 5px lattice | `--tm-fold-alpha: 0.55`, `--tm-fold-dot`, `--tm-fold-dot-gap: 5px` **exactly** |
| nesting = 1px inset white-12% stroke, 2px gutter | `--tm-tile-edge`, `--tm-tile-edge-w`, `TILE_GAP` **exactly** |
| `--h-breadcrumb 34`, `--h-status 40`, `--h-control 28` | `--crumb-row-h`, `--status-bar-h`, `--control-h-sm` |
| `--ease-zoom`, `--dur-zoom 320`, `--dur-hover 90`, `--dur-scan-tick 200` | identical |
| tile radius 4 / 3 / 0 below 14px | `--tm-radius-1`, `--tm-radius-deep`, `--tm-radius-min-h` |
| fourteen surface / text / role hexes | identical |
| its chrome mock | the shipped bar / crumb row / status bar arrangement |

**So this is a diff, not a rebuild.** An agent that rewrites a mechanism the
reference already describes correctly has done damage, not work.

### 2. Several of its "the current build does X" complaints are STALE

⚠️ **Gotcha 17 applies to a design document as much as to a test.** The reference
says mid-size tiles are mute (fixed by `rot-name` at the design review), that the
size headline's mono spacing gaps before the unit (the headline has been the UI
face with the unit at `0.6em` since the fidelity wave), and that tile padding plus
a separate interior inset produces empty fields (padding went 14/12/8 → 12/10/8 at
the design review).

**Verify every complaint against source before acting on it.** Where the build
already satisfies it, record "already true" in your report — do not re-implement
it, and do not write a test that pins a mechanism you did not touch.

### 3. The reference reuses one hex across a role and a map fill SIX times

`--kind-media` = `--accent`. `--kind-code` = `--selection`. `--kind-archive` =
`--caution`. `--kind-cache` and `--kind-doc` are two branch container fills.
`--positive` is the shipped `--tm-kind-code`. The age ramp's cold end is
`--destructive`.

**Ruling 8's firewall stands, and one ruling covers all six.** No tile fill is
ever the accent or the selection colour; hover and selection land on tiles as
edges, never fills. The test constant that pins it is literally named
`SPEC_COLLISIONS` because the *first* spec proposed two of the same collisions and
they were nudged then. `renderer-styles.test.ts` also forbids any `--tm-*` from
equalling `--destructive`, which is the same shape through a third role.

The firewall exists for a reason a palette cannot see: **a tile fill that IS the
selection colour makes selection unreadable.** The map side nudges; the role
colours land as spec'd where they do not collide.

---

## Decisions (user-confirmed 2026-08-17, do not relitigate)

1. **Token NAMES stay as the repo spells them**; every VALUE and RULE from the
   reference is adopted. The reference's own sentence licenses this — "map them to
   whatever the native layer uses" — and a rename would put the fallback-vs-tokens
   enumeration and ~40 styles assertions through Gotcha 12's exact door.
   **One MAPPING TABLE comment block goes into `tokens.css`** naming each reference
   token beside its shipped one, so a future reader can diff the document against
   the build without re-deriving the correspondence.
   ⚠️ Note in that table that **`--text-2` means 18px in the reference and
   `#a0a3ad` in the repo** — the one name that collides across the two
   vocabularies, and the one an agent could act on backwards.
2. **Age mode is declined**, again. Two segments stay, the age ramp tokens are
   **not added** (a declared-but-dead palette is Gotcha 12's shape), the key `3`
   stays unbound, and gate assertion 6 reads "in both colour modes". This is the
   fourth artefact to draw an Age control and the format still has no dates:
   `NodeRecord` is 32 bytes with no mtime, and the only timestamps in `.dsks` are
   the two scan-level ones in the header. `[verified: source]`
3. **All nine type steps, everywhere** — including the picker, settings, refusal,
   About and empty-state screens the reference never draws. Its rule is "if a size
   is not in this table it does not exist in the app".
4. **The full pass**: tokens, type, spacing, the map's colour and texture values,
   chrome geometry, the rail, and the new gate assertions.

---

## Rulings (orchestrator, recorded here once)

Numbered continuing from `treemap-context.md`, which stays in force.

13. **The reference's webfont pair is declined.** Inter Tight and IBM Plex Mono
    are named in the reference's own type card as "the web stand-in", with "Native
    build: SF Pro Text ≤17px, SF Pro Display above" and "Native: SF Mono" — which
    is exactly `--font-ui` / `--font-num`. Adopting them literally would re-add
    the three self-hosted families `fonts.css` is a **tombstone** for, and would
    break four assertions plus the "zero files beats four same-origin files"
    offline argument. **The reference asks for no font change. Make none.**
14. **The Kind palette adopts the reference's hue MAPPING and keeps the
    ΔE-nudged VALUES**, with two swaps. The reference maps media→violet,
    code→teal, document→olive, archive→amber, cache→rose. The first three are
    adopted using the values ruling 8 already nudged off the role colours
    (`#977fea` violet, `#79cdc4` teal, lime for documents). **The last two are
    swapped back: cache keeps amber, archive takes rose.**
    The reason is a cross-surface tie the reference could not see:
    `--tm-kind-cache` is amber **because amber is the `regenerates` badge**, and
    that identity is pinned across two surfaces (`renderer-styles.test.ts`, the
    confirm sheet's `.sheet__risk--regenerates`). A cache is the most recoverable
    thing on a disk and an archive the least, so the reference's mapping puts the
    "regenerates" hue on archives and the destructive family on caches —
    inverting both ties, and giving no reason for either.
15. **`--tm-kind-other` lightens and the Kind alpha floor rises to 0.55.** Both
    are the reference's explicit values and both answer a real defect: the darkest
    thing on the entire map today is the unclassified tile at the 0.25 floor
    (`#2f323c`), which is the reference's "the collapse the styles agent caught".
    ⚠️ **The recorded cost, which is not hidden: alpha encodes the class's byte
    share, so a 0.55 floor spends half the encoding's dynamic range.** A 5%-media
    folder will read as more strongly classified than it is. Accepted, because a
    tile nobody can see encodes nothing at all.
    **This settles deferred item 11 in the same commit**: the rail's Kind dot
    takes the same floor. Its ground stays its own (the panel's near-black, not
    `--tm-kind-base`) and the comment beside it says why an 8px circle on a
    different ground shares the tile's alpha rule — which is the honest form of
    the note that currently asserts a relationship that stopped being true.
16. **Focus stays cream.** The reference puts the focus ring on `--accent`.
    `--accent` is ΔE 9.59 from the violet leaf fill, and **the reference's own
    assertion 6 requires ≥3:1 for a focus outline against its own fill** — which
    the cream `--focus #f7eedd` satisfies at 17.29:1 on `--surface-0` and the
    accent does not on violet. The reference is refused by its own gate.
17. **Two label thresholds are refused, one on arithmetic and one on the
    reference's own principle.**
    - `prefix-name-size` at **≥88×48** cannot exist: three lines need
      `6 (LABEL_PAD_TOP) + 14 (LABEL_PREFIX_LINE_H) + 18 (LABEL_NAME_LINE_H) +
      12 (LABEL_SIZE_PX) = 50px`, and `HEADER_HEIGHT_PREFIX` is 56.
      `LABEL_MIN_HEIGHT_PREFIX` stays **64**.
    - `rot-name` at **≥70 tall** would give a rotated name 64px of run — about
      seven characters. **The reference's own argument for the 88px width gate on
      a horizontal name is the argument for 88px of run length on a rotated one**:
      "a name truncated to three characters is noise". `LABEL_MIN_HEIGHT_ROT`
      stays **88**, and `LABEL_MIN_WIDTH_ROT === SLIVER_MIN_PX === 40` stays
      pinned.
18. **Gate assertion 2 keeps its refusal, and the assertion is restated rather
    than dropped.** "No unlabelled tile above 40px on its short edge" is launch
    QA's seventh finding verbatim; it was built twice and refused, and the
    argument is in AGENTS.md at length. Its honest form — **every drawn `'node'`
    tile has `labelMode !== 'none'`, synthetics exempt** — is *already asserted*
    (`engine-treemap.test.ts` ~980, `silent === 0`), and the exemption's cost is
    carried by the fold ledger's one-way ratchets rather than hidden.
    ⚠️ **Nothing in this pass may assert that a thin fold EXISTS.** That mistake
    is recorded in Gotcha 17 as "the tripwire asserts the DEFECT".
19. **The inspector bar keeps its branch hue and adopts the reference's alpha
    step.** The reference draws the bars in `--accent` at 22% stepping to 14%.
    The step is adopted; the hue is not: **the bar's colour is what ties a rail
    row to its tile on the map**, and the accent has exactly three documented
    jobs, none of which is a proportional data bar.
20. **The Kind dot is deleted** ("No coloured bullet dots — the bar is the
    visual"). It is `aria-hidden`, so a listener loses nothing — **provided the
    class word is already in the row's spoken sentence.** The Phase 0 spike
    answers that; if it is not there, the word joins the sentence in the same
    commit as the deletion. A decoration may be removed silently; a fact may not.
21. **The breadcrumb ↑ moves to `--accent`, and that is a FOURTH job for the
    accent, written down as an amendment rather than slipped in.** design.md's
    "The accent has exactly three jobs" becomes four, the fourth being *the one
    navigation affordance in a row that has no other interactive glyph*. An agent
    that needs a fifth has found a bug in this ruling, not a precedent.
22. **Two reference details are declined as house-rule violations.**
    - Its badge row includes a `🔒 protected` chip. **Zero emoji in anything
      user-facing** is the suite's one absolute rule, pinned in two test files.
    - Its numeric card asks for a **thin space** before the unit. `formatBytes`
      uses a normal space, a U+2009 buys nothing in a monospace face, and it puts
      an invisible character into every number a user copies out of the rail.

23. **The leaf hexes are adopted PER HUE, on a ΔE ≥ 9 test** (user decision,
    2026-08-17). The reference's five leaves discard the property the shipped
    family was tuned to: container→leaf runs **9.89–10.04** shipped and
    **5.47–17.02** in the reference — a 3.1× spread, not a nudge
    `[verified: run]`. Container-vs-leaf is the one question the fill answers
    ("a closed folder and an open one are the same rectangle; only the fill can
    tell them apart"), and ΔE 5.47 across a 1px seam is the comparison the design
    review found a treemap is worst at. So each hue takes whichever leaf clears
    the separation:

    | hue | leaf that ships | ΔE(leaf,cont) | from |
    |---|---|---|---|
    | violet | `#775dd1` | 9.93 | **shipped** — the reference's `#6b52c4` is 5.47 |
    | teal | `#3d9d94` | 11.58 | the reference |
    | amber | `#d59e53` | 9.94 | **shipped** — the reference's `#c99447` is 6.14 |
    | rose | `#a85c78` | 9.72 | the reference |
    | lime | `#8cb253` | 17.02 | the reference |

    **Three of the five change.** ⚠️ The mixed set is deliberately not the
    reference's and deliberately not the shipped one, so **the tokens may not
    claim "+10 L\* with a\* and b\* held" any more** — that derivation now
    describes two of the five. The rule to write at the palette is the ΔE test
    itself, with each pair's measured value beside it.
24. **Assertion 6 is adopted in halves, because the reference fails its own gate
    and the size-line half fails on everything** (user decision, 2026-08-17).
    `[verified: run]`
    - **Size lines: FIXED.** Every fill in both sets is under the 3:1 floor —
      worst **2.10:1** shipped (and 1.95:1 for the quieter prefix/rotated rank,
      which is the figure this brief originally mis-attributed to the size line)
      — because `LABEL_SECONDARY_ALPHA`
      **multiplies into the ink's own alpha**, so a light size line paints at
      `0.6 × 0.62 = 0.372`, not 0.62. ⚠️ **This was never measured before this
      pass** and it is the largest gap between a promise and its pixels the
      repo has found. The alphas rise until every tile fill, every Kind fill at
      the 0.55 floor and every fold tint clears 3:1 — **and the name must stay
      the louder of the pair**, which is the reference's own one-loud-thing rule.
    - **Names: the gap is RECORDED, not closed.** 5 of 10 fills are under 4.5:1
      today, worst **3.46**. ⚠️ **CORRECTED by agent A: this ruling originally
      read "5 of 10 would be under it with any leaf set (worst 3.18)", which
      over-generalised from the reference's own violet leaf `#6b52c4`. With the
      ADOPTED mixed set the worst is 3.46 — unchanged from shipped, because the
      worst fill is the rose CONTAINER, which never moved** `[verified: run]`.
      The known-open is the same size it always was, not worse.
      `rects.ts` states the palette's floor is 3.16:1 and that 3:1 is the
      gate. ⚠️ **The reference is internally contradictory here**: it ratifies the
      five container fills byte for byte *and* asks for 4.5:1 against them.
      15px/600 is not WCAG large text, so 4.5 genuinely applies and this is a real
      known-open — it is written down with its numbers rather than asserted away,
      and the gate takes the measured floor as a **one-way ratchet**.
25. ~~**`formatBytes` gets the boundary fix.**~~ ⚠️⚠️ **VOID. THE PREMISE WAS
    FALSE, AND THE WAY IT WAS FALSE IS THE MOST TRANSFERABLE THING IN THIS
    BRIEF.** The reference's blanket `< 1 MB` was declined by user decision (a
    rail row printing `< 1 MB` for a 900 KB file *and* for a 1 KB file has lost a
    fact the shipped build had), and the boundary fix that was approved alongside
    it **turns out to have nothing to fix.**

    `999_999 → '1.0 MB'` is correct rounding, not a lie: at one decimal place a
    megabyte's band is 950,000–1,049,999, and KB is displayed at **zero**
    decimals, so 999.5 KB rounds to `1000 KB` and the step to `1.0 MB` is two
    spellings of one rounded quantity. **It is commented at the code
    (`bytes.ts:68-70`), and `engine-format.test.ts:28` asserts it with its reason
    written above the row** `[verified: run, source]`.

    Three lessons, because three separate wrong claims stacked up on one function:
    - **A spike's `[verified: run]` framing does not make its INTERPRETATION
      verified.** The measurement (`999_999` prints `1.0 MB`) was correct; the
      claim built on it (that this is a defect) was not, and the phrase "1,577
      bytes short of a megabyte" in the report corresponds to no quantity in the
      code. **A number that is real and a conclusion that is wrong look identical
      in a report.**
    - ⚠️ **The orchestrator then transliterated `scale()` from line 55 and drew a
      SECOND false conclusion** — that unit 0 was unreachable, so a 499-byte file
      printed `0 KB` and the `'byte'` singular branch was dead code. The
      transliteration reproduced the real output faithfully and was still wrong,
      because it omitted the `RAW_BYTES_BELOW` early return four lines above where
      the reading started. **Partial reads produce confident, self-consistent
      falsehoods.**
    - **The test file settled both in one look.** `[512, '512 bytes']`,
      `[1, '1 byte']` and `[999_999, '1.0 MB']` were all sitting there.
      **Read the test before believing a defect report about tested code.**

    `packages/engine` therefore returns to being a **full sentinel** and Phase 1
    disappears. Nothing in this pass touches `formatBytes`.
26. **All three of the reference's role colours are declined**, each measured
    `[verified: run]`:
    - `--caution #E0B355` is **ΔE 6.98** from `--warn #EAB04C` and the
      `regenerates` badge composites **pixel-identically** on both surfaces
      (`#363027`/6.72:1 vs `#353028`/6.70:1). It buys nothing and costs a ΔE 0.00
      collision with `--tm-kind-cache`. **Zero edits is the cheapest of the
      three.**
    - `--border-control #2B2E36` is **ΔE 1.54** from `--line-strong` — invisible
      on a 1px border — drops the `.btn` border from 1.53:1 to **1.47:1** on the
      surface `--line-strong` exists to survive, and creates a **new ΔE 2.44
      near-collision with `--tm-kind-base`** that the reference does not mention.
    - `--positive #A8D16A` is a real ΔE 22.10 proposal, but it **is** the lime
      Kind fill under ruling 14, so adopting it needs a second nudge, and nudging
      lime down walks it into the lime leaf (ΔE 3.09). `--ok #5FBF6A` stays.
27. **`TILE_PAD_D2` stays 10. NO-GO, measured.** `[verified: run]` The reference's
    spacing scale has no 10, so the constant was a candidate; the measurement
    refuses it. It buys **+2 cells** at the tests' 1600×1000 *drawable box* — a
    box that needs a ~1968×1203 window — and **zero cells** at a real 1600×1000
    window or at the 980×720 minimum. Against that it breaches **three fold
    one-way ratchets**: sub-40px folds 55 → 57, silent folds 51 → 55, and silent
    fold bytes **50.62 → 71.89 GB — +21.27 GB into folds too small to say
    anything**, which is the exact quantity the refused seventh launch-QA finding
    was about. **A change that pays two cells for twenty-one gigabytes of silence
    is not a fidelity fix.**
    ⚠️ **But the spike found a live Gotcha 12 next door and it IS in scope:**
    `tokens.css:1371` says `--tm-pad-2: 10px; /* = TILE_PAD_D2 */` and **no test
    anywhere compares them.** CSS could sit at 10 while the engine drew 8,
    silently. Agent C adds the assertion for the whole geometry mirror
    (`--tm-gap`, `--tm-gap-deep`, `--tm-pad-1/2/deep`, `--tm-radius-*`).
28. **`--gap-control-row` 10 → 16 is taken.** `[verified: run]` The reference
    calls 16 the control gap, and the titlebar has ample slack at the 980px
    minimum in the worst combination (16px gaps plus the 18px/600 volume name).
    ⚠️ **`tokens.css:1658` records the token as "deliberately NOT a `--space-*`"
    and at 16 it equals `--space-4` — rewrite that comment or somebody will tidy
    the token away.**

    ⚠️ **TWO FIGURES IN THIS RULING WERE CORRECTED BY AGENT E, and the first
    correction is about instruments rather than arithmetic.** The spike measured
    **+247.33px** with real `.AppleSystemUIFont` metrics through CoreText; E
    measured **+250.46px** in headless Chromium against the real `index.html` and
    the shipped stylesheets, with the arithmetic closing exactly
    (118.13 + 101.79 + 133.62 + 220 + 48 + 250.46 = 872.00). The 3.13px gap is
    AppKit-vs-Chromium shaping. Nothing turns on it — both are ~250px of headroom
    — but **a slack figure should name the engine that measured it**, because the
    app renders in the second one.
    And the mechanism sentence was loose: **all three flex gaps render.** The
    third's increase is absorbed by `.toolbar__filter`'s auto margin, so only two
    are *visible* as extra air. The conclusion (12px of visible air) stands; "only
    two gaps render" did not.
29. **The nine steps need per-step LEADING tokens; the multipliers cannot express
    them.** `[verified: run]` Only 1 of the 9 reference leadings is reproducible
    by any of `--lh-tight/snug/base` (15px→18px). ⚠️ **The two 11px rows want
    different leadings — 15 and 14 — which no multiplier set can produce even in
    principle**, because they are the same size. So the reference's "line-heights
    are absolute, not multipliers" is a structural requirement and not a
    preference: each step gets its own leading. The three multipliers survive for
    prose that is not on the ramp.
30. **The Kind dot's deletion carries a signature change, and it ADDS an
    accessibility fact.** `[verified: source]` The spike answered ruling 20's
    open question: the class word is **not** spoken, and `writeRow` has **no
    `kindClass` parameter at all** — the class reaches only a CSS variable name, a
    `cache`→`regenerates` boolean and a fill. **So the dot was never a carrier for
    a listener, and deleting it removes the only carrier there was.** The word
    joins the row's spoken sentence in the same commit, which means threading
    `kindClass` up the call chain rather than editing a string. Agent D owns it.
31. **The darkest-fill test moves, and its comment is wrong under the proposal.**
    `[verified: run]` `renderer-treemap.test.ts` pins `expect(overall.fill)
    .toBe('#2f323c')` beside the ratio ratchet, and the comment beside it says the
    fold "did NOT take that title". Under ruling 15 the fold **does**: the darkest
    fill becomes `#382d6c` and the ratio clause **rises 6.66× → 7.88× and holds**.
    ⚠️⚠️ **THIS RULING'S PARENTHETICAL WAS HALF WRONG AND AGENT C MEASURED ALL
    FOUR COMBINATIONS.** It said "either half fires the hex pin alone", which is
    true of the **old** pin and false of the **new** one. Floor 0.55 with the
    *old* grey already lands the darkest at `#382d6c` — the unclassified tile
    lifts to `#3a3d47`, Y 0.04687, above the fold's 0.03800 — while the new grey
    at the *old* floor gives `#32353f`, Y 0.03583, and **stays darkest**.
    So the two halves do different jobs and the sentence that fits is:
    **the grey is why the tile is legible; the floor is why it is no longer the
    floor.** `[verified: run 2026-08-18]` Update the hex, rewrite the sentence, keep the
    ratchet.
32. ⚠️ **The firewall test has a hole and this pass closes it.** `forbidden()`
    tests exact equality against `--accent` and `--selection` only, plus a
    separate clause for `--destructive`. **So a ΔE 0.00 role/fill collision
    arriving through a NEW role name ships green** — which is precisely what
    `--positive` and `--caution` would have been. The sweep is re-written to
    enumerate **every** role colour token, so the next document that proposes one
    is caught by the gate rather than by a spike.
33. **"At the shipped viewport" in this repo's records means a LAYOUT BOX, not a
    window, and the calm rules bite about three times harder than any recorded
    measurement shows.** `[verified: run]` A 1600×1000 drawable box needs a
    ~1968×1203 window. At an actual 1600×1000 window the map draws **46 cells** —
    *below* the census assertion's floor of 50 — and at the 980×720 minimum it
    draws **18**. Nothing is broken (min short edge 45.71–48.71 ≥ 40, no silent
    tiles, worst aspect < 5), but `MEANING_FLOOR = 8100 px²` is **2.50%** of the
    minimum-window box against **0.84%** at the tests' box. **Out of scope for
    this pass and recorded as a known-open in `docs/tasks.md`**; the census
    assertion is restated to name which box it is about, since a number that
    reads as "the shipped viewport" and means something else is the shape of every
    defect in Gotcha 14.
34. **Three claims already in the repo are wrong and get corrected by whoever
    touches their file.** All found by the spike, all `[verified: run]`:
    - `tokens.css:672-679`'s label-contrast paragraph is wrong three times: it
      contradicts itself inside one sentence ("the two that do not clear AA … are
      above the 4.5 AA line"), it measures **pure white** where the renderer
      paints white at 60%, and "best of" is not what `contrastText` does. Gotcha
      17's first shape, sitting inside a `[verified: run]` comment. **Agent A.**
    - `AGENTS.md`'s "7.88×" and "6.66×" are **raw luminance ratios, not contrast
      ratios** — WCAG on the same pair is 1.61:1, and both units sit in the same
      paragraph. **Orchestrator.**
    - `tokens.css`'s "at least ΔE 37 apart pairwise" for the Kind classes is
      **36.96** and always has been. **Agent A.**

35. ⚠️ **THE FDA BAND'S SENTENCE IS NOT REORDERED. Agent E refused the brief's
    own item, on four grounds — three from source and one from a test whose
    entire purpose is to prevent it** `[verified: source, run]`. The reference's
    specimen is *"3 folders could not be read, so 30.1 GB is missing from this
    map."* Every clause of it fails:
    - **"3 folders" is a datum the band does not hold.** The band's predicate is
      `fdaShortfall` (hidden bytes > 0, no grant); the refusal COUNT drives the
      *tile*'s route through `offersGrantAccess`. `feedback.ts` records that the
      two **come apart** — hidden space with no refusal behind it (hardlink dedup,
      containers) draws a tile carrying neither clause. The band would be
      asserting a count that is 0 in exactly those states.
    - ⚠️ **The "so" is the honesty-boundary violation, verbatim.**
      `renderer-fda-copy.test.ts`'s `never attributes the whole shortfall to the
      permission` exists to stop *"12.4 GB could not be read without Full Disk
      Access"*. **The reference makes the same claim with a comma.**
    - **"from this map" is wrong at every root but one.** The band is
      unconditional (ruling 12); the hidden tile is scan-root-only. The band's
      bytes are the SHORTFALL's, not the map's.
    - **Leading with the magnitude is the band's reason to exist** — the tile
      draws how big, the band *says* how big, and area is the one channel a
      screen-reader user does not have.

    What survived scrutiny was the word "order", which costs the fourth ground and
    buys nothing measurable. **`fdaBandBody` is unchanged.** This is the second
    time this pass that a reference instruction turned out to contradict a rule
    the product had already written down and tested.
36. ⚠️ **A suspected FOURTH instance of Gotcha 15b MEASURED CLEAN — do not "fix"
    it.** `views/breadcrumb.ts` puts an `aria-label` on the current crumb, a bare
    `<span>` computing to `role="generic"`, which is the name-prohibited shape that
    silenced two rows for a whole phase. E asked Chromium's own accessibility tree
    over CDP rather than reasoning from the rule: role `generic`, **not ignored**,
    computed name **`"Macintosh HD, 256 gigabytes"`**, sourced from the
    `aria-label` `[verified: run 2026-08-18, Accessibility.getPartialAXTree]`.
    **A rule that has caught three real defects is not evidence about the
    fourth.** What stays open is whether *VoiceOver* speaks an AXGroup's
    description, which headless cannot answer — so it becomes **a check inside M7
    step 5**, not a speculative code change. A fix here would have been ruling
    25's "confident, self-consistent falsehood" wearing an accessibility hat.
37. **An ownership gap, recorded rather than the near-miss.** `.toolbar__volume`'s
    sizing was **unassigned by both contracts** — B's omitted it while saying E was
    changing it, and E's said the sizing was B's. B took it and got it right,
    including the paired leading. **Two briefs each pointing at the other is how a
    rule ships unchanged while both authors believe it moved.**
38. ⚠️ **RULING 15 CREATED A SECOND DEFECT AND THE FLOOR DOES NOT SETTLE IT.**
    Found by agent D while closing deferred item 11, in agent C's file.
    `fillFor` paints an **argmax class at share 0 at the full floor** — there is no
    minimum-share gate — so a tile whose dominant class holds a trace of its bytes
    is drawn in that class's hue.
    **The floor and the gate answer different faults, and only one of them was
    fixed.** "Invisible at 0.4% share" is a *legibility* fault and 0.55 closes it.
    "A claim about a tile that is mostly something else" is a **truth** fault, and
    it is **worse at 0.55 than at 0.25** — the same false classification painted at
    over half strength instead of a quarter, in a product whose whole argument is
    that a fill is a claim about bytes.
    D refused it in the rail with a `kindShare >= 1` gate before the curve; the
    tile takes the same refusal, and **it is a refusal rather than a fade** — a
    dimmer wrong claim is still wrong, and fading re-opens the fault ruling 15 just
    closed. ⚠️ **The cost is stated where it is written**: a listener cannot
    distinguish "90% files I do not recognise" from "no class reached 1%". A
    sighted user can.
39. **"Sharing a constant" was not the fix for deferred item 11, and the shape of
    the near-miss is worth keeping.** The brief said the rail's dot and the tile
    "become one rule", which reads as sharing `KIND_ALPHA_MIN`. ⚠️ **The tile
    REMAPS while the rail CLAMPED**, so a shared floor alone still left **0.82
    against 0.60 at a 60% share** — item 11 with its number shared and its
    divergence *harder* to see, because the two now looked related. The rail
    adopts the **formula** and imports the constant from `views/treemap.ts`. Two
    differences remain by design and are stated at the call site: each surface's
    own ground, and the `>= 1` refusal above. **A shared constant is not a shared
    rule, and it is the more convincing of the two.**
40. ⚠️ **A SHIPPED CONTRAST DEFECT NOBODY HAD MEASURED, FOUND WHILE MEASURING THE
    NEW ONE. Logged, NOT fixed.** `--text-dim` on the **top** row's inspector bar
    is **4.29:1** worst case (amber leaf) `[verified: run 2026-08-18]`. That is
    the old-and-unchanged `--tm-bar-alpha: 0.22`, so **this pass does not cause
    it** — but `--text-dim` at `--fs-sm` is body text, 4.5 applies, and it is
    under the line. It is reachable only where the bar's width reaches the size
    column, i.e. a child that is nearly all of its parent.
    Not fixed because the two fixes are decisions with their own arguments —
    raising the ink changes the rail's whole ranking, lowering 0.22 weakens the
    first row's bar — and neither belongs in a pass that was not looking at it.
    ⚠️ **The new ramp is monotonically kind to the ink**, which is why the defect
    is confined to row one: every row below the first *gains* contrast, 4.29:1 →
    5.04:1 at the quiet end. **A known-open, in `docs/tasks.md`.**
41. **Two housekeeping facts, recorded because a reader will otherwise wonder.**
    - ⚠️ **Commit `0448488`'s subject line carries a stray character** — it reads
      `…and two comments 名 consumers that are gone` where it should read `name
      consumers`. A heredoc typo, **not a lost word**. It was deliberately **not
      amended**: Gotcha 1 is absolute for concurrent agents, two agents had
      uncommitted work in the tree at the time, and rewriting HEAD to fix a
      cosmetic subject is exactly the trade that cost this repo a phase. The
      message body is intact.
    - **`--lh-base` was deleted, and it was deleted for the reason it was nearly
      kept.** The comment that would have saved it named a *role* ("inherited
      prose off the ramp") rather than a consumer — and this pass had already
      applied the opposite rule to `--fs-2xs`, `--fs-md`, `--space-6`, `--space-8`
      and both rail off-ramp tokens. **Keeping this one because it might be useful
      is the argument refused for the other six.** The two surviving multipliers
      each have a named live consumer, which is now stated as the condition for a
      multiplier existing at all.

---

## Measured table

**COMPLETE.** Every figure below is `[verified: run 2026-08-17]`, computed by
importing the repo's own `compositeOver` / `relativeLuminance` / `contrastText`
from `rects.ts` — no second colour pipeline. ΔE is **CIE76 under D65**, matching
every ΔE already logged in `tokens.css`; the transliteration was proved against 8
ΔE and 3 L\* values recorded there, worst divergence 0.0385, and the harness
reproduces `rects.ts`'s own recorded ink crossovers (0.1992 / 0.1371) to three
decimals.

⚠️ **Label the units.** Two different ratios appear in these records and they have
been confused before: the darkest fold `#382d6c` is **7.88× as a raw
relative-luminance ratio** and **1.61:1 as a WCAG contrast ratio**, on the same
pair. Any comment quoting one must name which.

### The ten fills (ruling 23)

| hue | container | leaf | ΔE(leaf,cont) | ΔE accent | ΔE selection | ΔE destructive |
|---|---|---|---|---|---|---|
| violet | `#5b45b5` | `#775dd1` *(shipped)* | 9.93 | **9.59** | 98.37 | 63.27 |
| teal | `#2f7f78` | `#3d9d94` *(reference)* | 11.58 | 91.78 | **19.42** | 77.24 |
| amber | `#b8843a` | `#d59e53` *(shipped)* | 9.94 | 113.25 | 72.36 | 55.40 |
| rose | `#8a4a63` | `#a85c78` *(reference)* | 9.72 | 60.28 | 77.89 | **18.40** |
| lime | `#6f8a3f` | `#8cb253` *(reference)* | 17.02 | 126.87 | 50.24 | 85.54 |

- **The accent line in `tokens.css` needs NO edit**: nearest-to-accent stays
  `#775dd1` at 9.59, because the hue whose leaf did not change is the violet one.
  Selection moves 22.26 → **19.42** and destructive 21.02 → **18.40**; both walk
  in and both are logged as such. **No equality anywhere** — nearest approach
  across all three roles is 9.59 — so `forbidden()` and the `--destructive` clause
  both still pass.
- **Min pairwise across the ten: 9.72**, the rose pair. All 45 pairs were swept;
  **the closest cross-hue pair is 36.64** (amber container ↔ lime container), so
  the five tightest pairs are the five same-hue ones and the mixed set does not
  put any leaf near another hue's fill. Separation spread is now **9.72–17.02**
  against the shipped 9.89–10.04.
- **No `--tm-branch-*-contrast` tokens exist and none is needed.** `base.css:621`
  raises exactly three map tokens and refuses the branch ramps in terms that
  answer this directly: *"a fill's lightness IS its depth, so lifting it for
  contrast would make a tile lie about how deep it is."* Nothing is downstream of
  the three changed leaves.

### The label ink, and why the alpha was never the mechanism (user decision)

⚠️⚠️ **THE REFERENCE CONTRADICTS ITSELF A THIRD TIME HERE, AND THIS ONE IS
UNRESOLVABLE AS WRITTEN.** Its tile-label card specifies the size line at **62%
alpha** and the prefix at **55%** — byte for byte the shipped
`LABEL_SECONDARY_ALPHA` and `LABEL_QUIET_ALPHA` — *and* its assertion 6 requires
≥3:1 for size lines. **With pure-white ink the alpha needed for 3:1 is 0.726, so
62% cannot satisfy 3:1 at any ink.** Two of the document's own numbers cannot both
hold; the floor wins and the alphas move.

**Fixing it by alpha alone was measured and rejected**: it needs α ≈ 0.96, at
which the size line is **97% as loud as the name** — which breaks the reference's
own "exactly one element at full contrast; numbers are always the quieter of the
pair". **The name's contrast is the ceiling every other line sits under, so the
ceiling is what moves.**

```
LABEL_INK_LIGHT_ALPHA         0.6    ->  1.00     rects.ts:282   (a TS literal, one spelling, no token)
CONTRAST_LUMINANCE_THRESHOLD  0.1371 ->  0.1992   rects.ts       (its own pure-white figure)
LABEL_SECONDARY_ALPHA         0.62   ->  0.82     treemap.ts:1696
LABEL_QUIET_ALPHA             0.55   ->  0.75     treemap.ts:1698
```

Audited over **627 surfaces** — the ten fills, six Kind classes × shares 0–100 at
the 0.55 floor, the ten fold tints, and the branchless fold:

| | before | after | floor |
|---|---|---|---|
| worst NAME | **3.12:1** | **4.21:1** | 4.5 — **561/627 clear it**, up from a set where 5 of 10 fills failed |
| worst SIZE | **2.10:1** | **3.37:1** | 3.0 |
| worst QUIET | **1.95:1** | **3.08:1** | 3.0 |
| worst QUIET | — | **3.08:1** | 3.0 |
| loudest size/name | — | **0.82** | ranking preserved on all 627 |

⚠️ **Three riders, all load-bearing:**
1. **`CONTRAST_LUMINANCE_THRESHOLD` must land in the SAME commit as the ink.**
   The old threshold against the new ink makes `contrastText` pick the **worse**
   ink on every fill between the two crossovers. Splitting them ships a
   regression that each half looks innocent of.
2. **Three fills flip to the light ink, and all three gain.** Say which in the
   commit.
3. **The quiet margin is +0.08.** 0.78 would buy +0.15 but narrows the
   quiet/secondary gap to 0.04, which stops the two ranks being two ranks. 0.75
   stands; the thinness is recorded, not hidden.

**"White at ≥60% alpha" was always a FLOOR, not a target** — that is the phrasing
in `tokens.css` and in `treemap-context.md` — so pure white is inside the existing
rule rather than a break of it. But **every comment that says "60%" now describes
nothing**, in `tokens.css`, `base.css` and `docs/design.md`. Rewrite them; do not
leave one standing.

### Already settled elsewhere

| | |
|---|---|
| Kind mapping | media `#977fea` · archive `#c4657e` · code `#79cdc4` · cache `#e0b355` · document lime · other `#565a66` (rulings 14–15) |
| Kind alpha floor | `0.55`, i.e. `0.55 + share/100 × 0.45` |
| `--tm-kind-other-contrast` | `#838794`. ⚠️ **CORRECTED by agent A**: the lift is `#565a66` → `#838794`, **+18.09 L\*, 38.29 → 56.38** — those are the NEW pair's values, and this row previously read as though they described the shipped one, which cost an agent a detour. 56.29 is the target; 56.38 is what the hex quantises to |
| Kind min pairwise @ share 100 | **36.96** — unchanged by the permutation, because a permutation relabels and does not move |
| `#565a66` vs the hatch | a real win: the painted share-0 fill goes ΔE 11.32 → **19.27** from `--tm-hatch-a`, closing a shipped near-collision |
| `#565a66` vs `--tm-smaller` | ⚠️ **walks IN, 15.50 → 10.59** — half the reference's "well clear of both" claim is false, and the contrast pair walks in with it (15.51 → 10.67). Log both, and do not repeat the reference's sentence |
| folds | ⚠️ **CORRECTED by agent A — "unmoved" was wrong, and so were three of the five figures.** Measured against the new leaves `[verified: run]`: tint-vs-canvas **1.61–3.19:1**, tint-vs-parent **1.68–2.53:1**, min ΔE tint→role **40.87**. Four figures genuinely moved with the leaves: ΔE(tint,parent) max 33.59 → **33.74**, dot ΔE min 7.08 → **7.02**, tint→role max 101.92 → **106.25**, dot→role min 38.81 → **37.37**. ⚠️ And there are **TEN fold tints, not five** — `everyFill()` computes container and leaf per branch |
| ⚠️ a second near-collision, closed by accident | The shipped `--tm-kind-other` `#4a4e59` was **ΔE 0.81** from `--tm-hatch-edge` `#4a4d57` — two independent decisions one part in a hundred apart, in two families that meet on the same canvas, and nothing in the repo had recorded it. `#565a66` is 5.59 away. Ruling 15 closed a collision it was not aiming at |

**An agent that moves a colour and leaves the old derivation in the comment has
shipped a false claim.** The comment is part of the change.

---

## Status — PAUSED AT CODE-COMPLETE, 2026-08-18

**All five implementing agents are home and the gate is green on a quiet tree:**
`[verified: run 2026-08-18 — 1699 vitest across 38 files, 85 swift, both typecheck
legs clean]`.

**What landed**: the nine type steps with per-step absolute leadings, the spacing
and radius scales, the three per-hue leaf hexes, the Kind permutation with its
lightened grey and 0.55 floor, the share gate, the hatch at 135° in 6px stripes,
the ink package's four constants, the 180ms mode cross-fade, the chrome's volume
name and accent up-arrow, the rail's 34px headline and 22→14 bar ramp with the
Kind dot deleted and the class word spoken, the map's collapsed inset, and the
five headings the user agent had been sizing.

**What did NOT land, and neither is a defect** — both are in `docs/tasks.md` at
items 18 and 19:

1. **Gate assertions 3, 4 and 5.** A brief defect: this document never carried the
   Phase 3 table the agent contracts referenced, so three assertions could not be
   acted on by number. Assertion 5 is additionally **false as the reference writes
   it** and needs restating before it can be written at all.
2. ⚠️⚠️ **Launch QA.** Nothing here has been seen on a display. Every appearance
   claim in this brief is `[verified: run]`, `[verified: source]` or arithmetic,
   and **on this branch launch QA has never once come back empty**.

**The one thing to look at first** is recorded at tasks.md item 19: the map's
collapsed outer margin leaves `.chart-well`'s corner arcs meeting the chrome
flush. It is `[inferred]` — flagged by the agent that could not check it — and the
fix, if it reads as a notch, is one line.

**For whoever picks this up**: the measured table below is complete and every
figure in it has been reproduced at least twice, several times by an agent that
then corrected it. ⚠️ **The briefs carried at least nine errors that agents found
by measuring rather than reading** — two wrong contrast figures, a mis-attributed
"worst SIZE", a ΔE off by 4.5, a category error about icon boxes, a selector that
does not exist, a half-wrong parenthetical in ruling 31, an over-generalised
claim in ruling 24, and a whole ruling (25) whose premise was false. **Treat this
document the way the agents did: as the best available account, not as evidence.**

---

## Scopes — exclusive, stated here so nobody has to ask

⚠️ **`packages/engine` IS A SECOND SENTINEL, and that is an outcome of the
measurements rather than a scoping choice.** The pass opened expecting one layout
edit (`TILE_PAD_D2: 10 → 8`), two label-threshold changes and a formatter fix.
Ruling 27 refused the pad on measurement, ruling 17 refused both thresholds — one
on arithmetic — and ruling 25 turned out to have nothing to fix. **So nothing
under `packages/engine` changes at all.** Its ledgers, ratchets, digests and perf
medians must come out **byte-identical**; like a changed `swift test` outcome, a
changed `engine-*` outcome means scope was violated. **There is no Phase 1** —
the five Phase-2 agents are the whole pass.

| Agent | Owns, exclusively |
|---|---|
| **A — tokens** | `packages/app/src/renderer/styles/tokens.css`, `styles/base.css` |
| **B — cascade** | `packages/app/src/renderer/styles/components.css` |
| **C — map** | `views/treemap.ts`, `views/treemap-overlay.ts`, `lib/rects.ts`, `test/renderer-treemap.test.ts` |
| **D — rail** | `views/inspector.ts`, `test/renderer-inspector.test.ts` |
| **E — chrome** | `views/toolbar.ts`, `views/breadcrumb.ts`, `views/status-bar.ts`, `views/feedback.ts`, `test/renderer-chrome.test.ts`, `test/renderer-element-contract.test.ts` |

**Orchestrator-owned. Propose in your report; do not edit:**

- The frozen five: `store.ts`, `main.ts`, `views/contracts.ts`, `views/dom.ts`,
  `element-ids.ts`. This pass is not expected to need them — no new element ids,
  no new `BannerKey`, no new `ColourMode`.
- ⚠️ **`test/renderer-styles.test.ts` joins them for this pass only.** It is one
  3,137-line file and *all five* Phase-2 agents have a table in it —
  `SPEC_SURFACES`, the branch-palette shape, the composite sweep,
  `SPEC_COLLISIONS`, `NON_COLOUR_PREFIXES`, the rail off-ramp, `.result`'s grid
  areas, the toolbar's auto-margin, the band's equality with the status bar.
  Five agents in one file is a conflict, not a risk of one. **Write the exact
  replacement text for your tables in your report and the orchestrator applies
  it.**
- `docs/briefs/` — as always, agents read and nobody else writes.

⚠️ **`packages/scanner` is a SENTINEL.** The scanner is untouched on this branch,
so a changed `swift test` outcome (85 tests) means scope was violated, not that
Swift work happened.

⚠️ **`formatBytes` is OUT OF SCOPE — see ruling 25, and read it before proposing
otherwise.** It lives in `packages/engine/src/format/bytes.ts`, it is imported by
five app test files, and the defect three separate readings thought they had found
in it does not exist. **No agent touches it.**

---

## Working rules recap (binding, from AGENTS.md — read it in full)

- **The gate is four legs** and all four run before every commit:
  `npx tsc -b && npm run typecheck -w packages/app && npx vitest run` plus
  `swift test --package-path packages/scanner`.
  Baseline to beat: `[verified: run 2026-08-17 — 1634 vitest across 38 files,
  85 swift, both typecheck legs clean]`.
- **Commits are pathspec-limited and NAME FILES**:
  `git commit -m "…" -- path/one path/two`. Note the argument order — `-m` before
  the `--`. Forward only; **never `--amend`** (Gotcha 1). After committing, check
  `git show --name-only HEAD`: a scope leak is invisible in the diff you were
  reading.
- **Concurrent agents see transient reds in each other's in-flight files**
  (Gotcha 9). Verify every red is OUTSIDE your pathspec with
  `git diff --name-only`, say so in the commit message, and keep everything in
  YOUR scope green. A red inside your scope is still a red suite.
- **Before believing a perf red, re-run the file alone** (Gotcha 10).
- ⚠️ **Prove every new assertion by NEGATIVE CONTROL.** Break the thing on
  purpose, watch the test go red, put it back, and say so in the commit message.
  Gotcha 17 lists five tests that were green while checking nothing, in one pass.
  **A green new test is not evidence.** And write the negative half: a band
  printing BOTH strings passes a positive-only assertion.
- ⚠️ **An exemption or a filter in a test is a claim that the excluded region is
  covered by something else. Name that something else in the comment, or the
  exclusion is the blind spot.** Two of launch QA's seven defects were exactly
  this.
- Mark every claim `[verified: run|source|launching]` or `[inferred]`. An
  inferred claim that reads like a verified one costs somebody a day.
- Zero emoji in anything user-facing. U+26A0 is permitted as a comment callout.
- **The hover path allocates nothing**: per-frame code takes no object literals,
  no array methods, no string building.
- No `npm install`.
