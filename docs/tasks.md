# DriveShark — task board

P0 is what makes DriveShark a product that works. P1 is what makes it one people
keep. P2 is what makes it finished.

Each task states what it is, why it exists, and **how you know it is done**. The
acceptance criteria are the contract: a task is not complete because the code
was written, it is complete because the criterion was measured. Where a criterion
is a number, record the measured value, not "passes".

This board covers the app, engine and CLI. **The native scanner has its own phase
brief** and is a prerequisite for most of P0 — the engine's work assumes a
snapshot file exists to read.

⚠️ **Revised for the treemap.** The sunburst is being replaced, and the criteria
below are restated for tiles where the shape mattered and left alone where it did
not — P0.5's five are the clearest case of the latter, because every one of them
is about the hover model rather than about the picture. Five new P1 items cover
the surfaces the treemap added. **Every renderer-side measurement is superseded
pending a re-measure**; see the table below, which says so row by row rather than
quietly carrying old numbers under new headings.

**Recorded open items, none of which block the branch:**

1. **⌥⌫ works from the map but not from the tree.** The document handler's
   `uncollect` arm dispatches via `CollectorItem.nodeId` (a row whose numbering
   snapshot is gone answers `-1` and quietly never matches); the inspector
   tree's own switch still has no branch for it, so with tree focus the key
   does nothing there. The Collector's per-row remove buttons cover that half.
   `[verified: source]`
2. ~~**The map's two dim levels are view constants, not tokens**, so
   `prefers-contrast: more` cannot raise them.~~ **CLOSED in the fidelity
   wave.** They are `--tm-dim-filter` (0.20) and `--tm-dim-select` (0.45), the
   view reads both through `getComputedStyle`, and a `prefers-contrast: more`
   block lowers them to 0.12 and 0.30 — **lowering is the raise**, because the
   alpha belongs to the *dimmed* tile, so a smaller number widens the gap the
   mode exists to widen. The old constants survive only as the fallback for a
   stylesheet that failed to load, so a missing token paints a dim tile rather
   than an invisible one. `[verified: run — renderer-styles.test.ts pins both
   values, their ordering, and the raised pair]` ⚠️ **The raise has not been
   seen on a screen**: no QA pass has run with the mode on, so "reachable" is
   verified and "enough" is not. **Item 14 is now the home of that gap**, which
   the calm pass widened to a third raised token.
3. **The multi-select has no keyboard gesture.**
4. ~~Nothing in the treemap has been launched~~ ~~**Five launch QA passes have
   run**~~ **SIX launch QA passes have run, all driver-driven against the real
   startup volume.** ⚠️ **This line said "five" for the whole visual-target pass,
   which ended with a launch of its own** — the sixth bullet below is that pass,
   added 2026-08-23 by the suite-style docs pass rather than by the pass that
   earned it. **A checklist that counts its own entries wrong is the ordinary way
   a record lies**, and the count is load-bearing here because the suite-style
   pass's launch-QA item (24) and the style-reference pass's own both argue from
   it. ⚠️ **There are two items numbered 20 in this file** and this correction
   does not renumber them — a number people cite is worse to change than to
   leave duplicated.
   - **2026-08-16/17, the first pass:** scan, provisional map mid-scan,
     settled map, hover-follows-cursor with both percent lines, click-zoom +
     breadcrumb, ⌘↑, colour modes on 1/2, ⌘F dim with Escape clearing,
     marquee and ⌘click selection, Esc's chain links, staging via ⌫/⌘⌫, the
     confirm sheet (cancelled — the trash path was not exercised), depth
     control relayout. Six defects found; all fixed or exonerated with the
     mechanism named (commits `80a0bcf`…`fd30a41`).
   - **2026-08-17, after the fidelity wave:** the merged 44px bar with the
     volume name and the traffic lights placed in it, the rank-and-plate fills
     at the new default depth 4, **hue surviving a zoom** (the same folder is
     the same colour at every root), the selection chip, labels ellipsizing
     rather than condensing, the docked FDA band clear of the tiles, the rail
     reading path → name → size with its two buttons, and the retention holding
     the subject while the pointer walks from the map to the rail.
   - **2026-08-17, the calm pass: ONE ITERATION, ZERO CONSTANT TUNING.** The
     state set exercised: the settled map at the new density, the read-through
     (a merged tile labelled `Users › alex`, and the trail's grouped run under
     it), ⌘↑ across a run, the depth control at both ends of its range, both
     colour modes on the new Kind fills, the fold tiles' `N smaller` copy over
     their bytes, and the FDA band's Dismiss. **Nothing was re-tuned**: every
     floor, share and alpha the pass shipped is the value it was designed
     against, which is worth recording because the two previous passes each
     sent a fill scheme back. Three observations rather than defects, all
     recorded at their decisions in `docs/design.md`:
     - **an accepted all-grey interior.** `Applications` renders as one
       `85 smaller` fold over `71.4 GB`, because no child of it clears the
       meaning floor at that column's width. It reads honestly — the map
       declining to draw eighty-five rectangles it could not label, and saying
       so in words and a number.
     - **cap 2 feels much like cap 6**, because the adaptive gate means the
       area decides and the control only bounds. That is the gate working, not
       the control failing.
     - **a violet expanse in Size mode over a hoisted home directory** is the
       coherent hue-is-branch reading for a volume scan: most of what is on
       screen genuinely descends from one top-level branch, and what separates
       the tiles inside it is tone.
   - **2026-08-17, the design-review pass: TWO ROUNDS, and round 1 sent a
     constant back.** A design agent reviewed a screenshot of the shipped build
     and issued **eleven findings, all approved by the user**; the pass landed
     them across seventeen commits (`e31d03b`…`1480231`). **Round 1 found the
     label stubs** — tiles between 40 and 87px wide drawing `Gro...ers`, `q...v`,
     `2...s`, `D...r`, `1...` — which took `LABEL_MIN_WIDTH_NAME` from 40 to 88
     and the meaning floor from 2816 to 8100, and the shipped map from 130 cells
     to **73**. **Round 2 confirmed them gone**, plus: rotated labels rendering on
     tall slivers, the rail's path reading `~/…` at last, the exploded rail
     subject with its proportional bars, Kind mode legible at the new fills, and
     the bin reading `Bin · 1 item · 41.9 GB`. ⚠️ **Cap 2 and cap 4 now look like
     the same product**, which was the point of making depth a cap rather than a
     target. `[verified: launching 2026-08-17]`
   - ~~⚠️⚠️ **2026-08-17, the mock-gap pass: NO LAUNCH QA HAS RUN.**~~ Sixteen
     commits (`fcc8bf7`…`c991224`) landed the short-edge rule, the inverted fold
     composite, the quietened one-line FDA band and its own sentence, the dropped
     third line and hoist prefix, the depth default's return to 3, the 92px
     traffic-light inset, the toolbar's auto margin moving to `.toolbar__filter`,
     the rail's one stats line and the permanent bin — and for a while every
     appearance claim about all of it was `[verified: run]`, `[verified: source]`
     or arithmetic. **It has since been launched. The entry below is that pass
     and it supersedes this one.**
   - ⚠️⚠️ **2026-08-17, the mock-gap build's QA: SEVEN DEFECTS, THE MOST OF ANY
     PASS, AGAINST A GREEN SUITE.** Full Disk Access **denied** for the run, so
     the shortfall surfaces were live. **Six are fixed** (`e96c35c`, `8fdc597`,
     `e29b2aa`, `4add948`, `1ab10f7`, `cecf660`, `14c4d2b`); the seventh was
     built twice and **refused** — the argument is at P0.1's sliver rows and in
     `docs/design.md`, because it is the entry a future pass will want.
     `[verified: launching 2026-08-17]`
     1. **Hover resolved 8px down-and-right of the cursor** — hovering 4px inside
        a tile named its NEIGHBOUR while a click on the same pixel re-rooted to
        the tile under it. Two independent tile boundaries confirmed it. **It had
        been true for the whole branch**, on the promise the product is built
        around, because the conversion lived in `main.ts` — the one file the
        coordinate sweep exempted. `hitTester()` is replaced by
        `pointerCell(): number`; no coordinate crosses the boundary, and the
        exemption is gone.
     2. **The zoomed root's own fold was a 426x468 px flat grey slab**, about a
        third of the canvas, inside a teal branch. The layout root's tail carried
        `branch: -1` at every root; `-1` is now the **scan** root's alone.
     3. **The exploded root printed one folder's bytes under another's name**, on
        two surfaces. The crumb row published **"78% of {volume}"** — the volume
        against itself — and the rail's 30px headline sat over a list that
        conserves to a different total. Both fixed at the cause, and the refusal
        extended from arithmetic to identity (a residual one byte low used to
        print `>99% of {volume}`).
     4. **The rail's stats line wraps at 44 characters** — the design mock's own
        line is 44 — swinging the header 17.59 → 35.19px above the tree on every
        mouse-move. Floored at two lines; `.inspector__badges` floored too.
     5. **The hidden-space tile prints one line at the shipped viewport** and drew
        `hidden space` and nothing else. See item 22.
     6. **A fold name middle-elided to `108 …ems`.** Composed copy truncates from
        the front now and drops whole clauses rather than cutting one.
     - ⚠️ **What this pass did NOT cover, so none of it moved:** clicking the
       hatched tile through to System Settings (**judged too intrusive to
       exercise**); `prefers-contrast: more`, which no pass has yet run with;
       the packaged build; and anything a screen reader would say. **And the FDA
       band's own heights were not re-measured in the window** — see item 22.
   - **2026-08-18, the visual-target pass: ONE FINDING, AND THE PASS HAD
     INTRODUCED IT.** Run on the real startup volume at defaults
     `[verified: launching 2026-08-18 — 7,688,797 nodes, Full Disk Access denied,
     window 1512x949]`. The finding: **the hidden-space tile drew `34.9 GB` and
     `Grant access` and no NAME** — a number and an accent-coloured call to
     action on a hatched rectangle, with nothing saying what the bytes were. It
     is Gotcha 23, and it is the cost of the same pass's decision to make composed
     copy DROP rather than truncate: three lines fitted independently means the
     longest one loses, and the longest one is the name. Fixed **at the painter**
     rather than at the fitter — only one of the two paint paths goes through
     `ensureLabel` — with gate assertion 3's missing half written as the test, and
     re-verified on the volume.
   - All six launched passes are `[verified: launching]`, with the screenshots in the session
     records. **Two things the first pass found were the branch's largest
     visual defects and neither was a bug in anything**: the map read as one
     flat slab because every sibling at a depth took the same ramp step, and
     depth 3 spent two of its levels on the `Users` → home chain. Both are
     recorded at their decisions in `docs/design.md` — the second is the defect
     the calm pass's read-through closes at the cause rather than at the default,
     and ⚠️ **the FIRST was fixed twice**: the calm pass's rank-and-plate scheme
     answered it in tone, the design review found that unreadable, and it is
     answered in geometry now (one fill per branch, a 1px inset seam, 2px
     gutters).
   - **Numeric in-window measures remain open** — see "Still unmeasured".

**Deferred by explicit decision in the fidelity wave.** Each is a known-open
rather than a defect: the mechanism is understood and named, and shipping the fix
was traded against the wave's scope rather than missed.

5. ✅ **CLOSED as a STALE RECORD, 2026-08-23. The field landed in the fidelity
   wave and this entry was never struck.** ⚠️ **It is marked rather than deleted
   because the entry was load-bearing while it stood** — the mock-gap and
   design-review passes both reasoned from "the wire cannot say folder", and a
   deleted item leaves those arguments with no visible premise.

   `CellWire.isDir` is on the wire and has been for six passes: declared at
   `packages/app/src/shared/ipc.ts` (the `isDir` field, with its own box arguing
   it must be the snapshot's flag bit rather than "does it have children drawn"),
   populated in `packages/app/src/main/scan-service.ts`'s `#cellToWire` from
   `nodeFlags.isDirectory(held.view.flags(cell.nodeId))`, and pinned by
   `app-scan-service.test.ts`'s *"says whether each cell is a folder, including
   at the deepest drawn level"*, which checks it against the flag bits rather
   than against the layout for exactly the reason this entry gave.
   `[verified: source]` `[verified: run 2026-08-23]`

   ⚠️ **It was found by a fix that NEEDED the field**, not by an audit: item 28's
   file-zoom refusal reads `isDir` on the same three surfaces, and the first
   question it had to answer was whether the fact crossed the wire at all. **A
   deferred item nobody re-reads outlives its own defect**, which is the
   transferable half of this closure.

   *Was: `CellWire` carries no `isDir`, so the deepest DRAWN tile cannot wear the
   folder badge — `hitTestTreemap` answers the deepest tile under the point and
   the map is laid out to `prefs.depth` levels, so an ordinary hover subject sits
   at the deepest drawn depth, where the wire carried no children for it and
   every element derived from children was correctly empty from data that was not
   there.*
6. ✅ **CLOSED on the visual-target pass** (`6ea79ee`, `718215c`, `22ef867`).
   *Was: the deepest drawn tiles carry no children, so the rail's LIST is empty
   for them — made LOAD-BEARING rather than deferred by the design review, because
   the fold's click stopped re-rooting and started locking the rail, leaving the
   rail the only surface that could answer "what is in this fold".*

   **The cause was the SOURCE, not the data.** The rail derived its rows by
   walking `parentCell` over the cells the map DREW, so a subject whose children
   were not drawn had nothing to list — **the median rail showed zero rows**: 15 of
   19 pointable `'node'` tiles at 904x689, 23 of 33 at the shipped 1176x778, 41 of
   55 at the mock's 1600x1000 `[verified: run 2026-08-18]`. `tree:children` is the
   second source, read on the same 200 ms hover settle that already fills
   `tree:details`, and `useWireList` refuses it **wherever the map drew anything at
   all** — so the fold and `hidden space` rows, which are tiles rather than
   directory entries and appear on no wire list anywhere, are untouched. Every
   subject that had rows keeps exactly the rows it had.

   ⚠️ **Two things remain open.** A keyboard-only user still cannot make a closed
   tile the SUBJECT — `descend` requires `hasChildren`, so → cannot land there. That
   is a new mouse/keyboard asymmetry rather than a regression (today nobody can),
   and closing it means relaxing that refusal, which opens a recursion question: →
   on a wire row has no cell to head a page from. And ⚠️ **nothing in this has been
   seen on a display.**
7. **The keyboard cursor's subject gets no path line.** The rail's leading line
   is filled by an ambient `tree:details` request armed when the *pointer*
   settles; nothing arms it for the keyboard. A keyboard-only user gets the whole
   panel except its first line. `[verified: source, main.ts]`
8. ⚠️ **Two vocabularies name one pair of verbs, and it is an orchestrator ruling
   to take. STILL OPEN, and the design review widened it.** `ACTION_LABELS` (the
   rail) says `Add to bin` and `Reveal`; `MENU_LABELS` (the context menu) says
   `Move to Collector` and `Show in Finder`. **`bin` is the word
   `docs/accessibility.md` rules out of the user-facing surface entirely** — "the
   vocabulary is staged and Collector… that word appears nowhere user-facing" —
   so this is not merely an inconsistency, it is a rule with two spellings on one
   screen. ⚠️ **Finding 11 then made the tray a named place called `Bin`**, printed
   in the status bar and carried in the region's accessible name — which is the
   right fix for its own problem (the old `aria-label` was a literal reading
   `Staged for removal`, a name no Voice Control user could say) and is also the
   contested word arriving on a region rather than only on a button. **The verbs
   did not move**, deliberately: picking the surviving pair is a copy decision, and
   a view agent choosing one unilaterally would be making it. **What DID land in
   the pass is `MENU_LABELS.expandSmaller` taking the unified noun** —
   `Expand smaller items` — because it was the last surface still calling that
   rectangle "objects" while the tile, the rail, the bin and the sheet said
   "items". `[verified: source, views/context-menu.ts, views/inspector.ts,
   lib/collector-copy.ts]`
9. **The toolbar's volume name may not be announced.** It is a non-focusable
   `<span>` inside a `role="toolbar"`, which is the case assistive technologies
   differ on. **An M7 check rather than a fix** — the right repair depends on
   what is actually heard, and it is step 9 of the script in
   `docs/accessibility.md`.

**Added by the calm pass (2026-08-17), same status.** Each mechanism is
understood and named; each fix was traded against the pass's scope rather than
missed. None blocks the branch.

10. ~~⚠️ **The fold is spelled four ways and the tile no longer matches the
    voice.**~~ **CLOSED by the design review — the ruling was taken, not
    deferred.** The four spellings were `1,204 smaller` (tile), `smaller objects,
    1,204 items, …` (voice), `smaller objects` (wire) and `1204 smaller objects`
    (CLI). ⚠️ **One of those four was stale when it was written**: the wire's
    `labelForKind` was main's own spelling of the *same* noun rather than a fourth
    voice, and it now answers `smaller items`. The answer is
    `renderer/lib/scan-copy.ts` — `foldTitle`, `foldContextTitle`,
    `foldLargestLine`, `closedLeafSubtitle` — imported by every surface that can
    import a renderer module, with `labelForKind` and the CLI's dump **pinned
    against the composer by test rather than against a literal**.
    ⚠️ **`lib/speech.ts`'s `LABELS.fold` was DELETED rather than corrected**, and
    that is the part worth keeping: it was a fixed pair of strings, and a fixed
    pair cannot say `1 smaller item` or `unattributed remainder` — so correcting
    the noun would have left the singular and the zero case, the two reasons the
    unification was needed, still wrong. `[verified: source, all four sites]`
11. ~~⚠️ **The inspector's kind dot and the Kind tile now floor their alpha
    differently, and the dot's comment asserts the old relationship.**~~
    **CLOSED by the style-reference pass — the first of the two options was
    taken.** It read: the dot floored at `MIN_DOT_ALPHA` 0.35 over the panel's
    near-black; the tile floored at **0.25 over `--tm-kind-base`**, a lighter
    ground the dot knew nothing about — two colours for one datum, under a
    comment still claiming "the tile itself keeps the exact share".
    **The rail adopts the tile's two-stage formula**, importing
    `KIND_ALPHA_MIN` from `views/treemap.ts` rather than matching its value, so
    ruling 15's 0.55 and every later revision move both surfaces or neither.
    ⚠️ **Sharing the CONSTANT alone would have looked like closing this and
    would not have**: the tile REMAPS 0-100% share onto `MIN`-1.00 and a clamp
    with the same floor is a different function everywhere above it — at a 60%
    share the two answer **0.82 and 0.60**. `[verified: run]`
    ⚠️ **It was NOT closed by ruling 20's deletion of the dot**, which is the
    reading to refuse: the row's BAR is painted from the same composited colour,
    so the legibility argument survived the element and only changed its subject.
    Two differences stay, both deliberate and both stated at `kindAlpha`: the
    **ground** is each surface's own, and the rail keeps a `kindShare >= 1`
    refusal the tile has no equivalent of.
    ⚠️ **The second of those is a live finding about the MAP rather than a
    closed one about the rail**, and it is in agent D's report for the
    orchestrator to file: the tile paints an argmax class at share 0 at the full
    floor, and ruling 15 made that LOUDER rather than settling it — "invisible at
    0.4%" is fixed by the floor, but "a claim about a tile that is mostly
    something else" is worse at 0.55 than it was at 0.25.
    `[verified: source, views/inspector.ts — `kindAlpha`, `rowFill`; and
    views/treemap.ts — `fillFor`]`
    ✅ **CLOSED the same day**: `KIND_SHARE_MIN = 1` is exported from
    `views/treemap.ts` and the tile refuses below it — **a refusal, not a
    dimmer**, because a fainter wrong claim is still wrong and fading re-opens
    the legibility fault ruling 15 had just closed.
    ⚠️⚠️ **OVERTAKEN BY REMOVAL, 2026-08-23.** `kindAlpha`, `KIND_ALPHA_MIN`,
    `KIND_SHARE_MIN`, `rowFill`'s mode branch and the tile's `fillFor` kind
    branch are all deleted with the Kind colour mode (rulings K4/R1/R2) —
    **including the one live finding this item was still carrying**, the argmax
    class painted at share 0. **The item is not re-openable and the lesson under
    it is**, so it is kept: *sharing a CONSTANT between two surfaces is not
    sharing a FUNCTION*, and the two look identical in a review — at a 60% share
    the same floor gave 0.82 on one surface and 0.60 on the other. The cross-view
    import this item created (`views/inspector.ts` importing from
    `views/treemap.ts`) was **the only import edge between the two views** and it
    existed for Kind alone; it goes with them.
    `[verified: source — kind-removal brief, K4/R2]`

**Added by the style-reference pass (2026-08-18).** None blocks the branch; each
mechanism is understood and named. ⚠️ **The pass is PAUSED AT CODE-COMPLETE, not
finished** — items 18 and 19 are the difference.

13. **`--text-dim` on the TOP row's inspector bar is 4.29:1**, under the 4.5 line
    that applies to body text at `--fs-sm` `[verified: run 2026-08-18]`. ⚠️ **This
    pass did not cause it** — it is the old and unchanged `--tm-bar-alpha: 0.22`,
    found only because the new ramp's quiet end was being measured. Reachable
    where the bar's width reaches the size column, i.e. a child that is nearly all
    of its parent. **The new ramp is monotonically kind to the ink** (4.29 →
    5.04:1 at the quiet end), so the defect is confined to row one. Not fixed
    because both remedies — raising the ink, lowering 0.22 — are decisions with
    their own arguments, and neither belongs in a pass that was not looking at it.

    ⚠️⚠️ **BOTH FIGURES ARE COOL-PALETTE MEASUREMENTS AND THE GROUND UNDER THEM
    MOVED ON 2026-08-23 — THEY ARE NOT RECONCILED, DELIBERATELY.** The
    suite-style pass revalued `--text-dim` and every surface the bar sits on, so
    4.29 and 5.04 describe a palette the app no longer paints. They were **not**
    re-derived, because the recorded figures do not reproduce under a
    straight reconstruction of the instrument that produced them, and a warm
    number from a model that disagrees with the original would look checked
    while being a different measurement under the same sentence. **A stale
    figure that says it is stale beats a fresh one that is quietly a different
    quantity.** The new ramp puts `--text-dim` at **10.08:1** on `--surface-0`,
    which *likely* discharges the sub-AA worry entirely — **`likely` is the
    honest word: nobody has multiplied it through `--tm-bar-alpha` on the real
    ground.** See **item 25, the suite-style pass's `--tm-bar-alpha` entry**,
    which carries the refusal in full. `[verified: run — spike 2026-08-23, for
    the 10.08 only]`
14. ⚠️ **The preview panel is entirely unstyled.** `.preview`, `.preview__icon`,
    `.preview__facts`, `.preview__row` and `.preview__close` have **no rule in any
    sheet** `[verified: run]`; the panel is carried by inline geometry in
    `views/preview.ts` plus shared classes. `.preview__name` is now the only
    `.preview__*` rule in the cascade. **A bigger gap than a font size, and not
    something to style blind** — it wants a look at the running panel first.
15. **`paintBase(withLabels)` is a dead parameter** — all nine call sites pass
    `true`, and the zoom suppresses labels through a different function
    `[verified: source]`. Latent, harmless, and a trap for whoever assumes the
    switch is live.
16. ~~**`kindAlpha` is spelled in two files.** `views/inspector.ts` restates
    `views/treemap.ts`'s curve rather than importing it; the two are pinned
    against each other **as source text**, which holds today and is not the same
    as sharing the function. C declined the refactor mid-landing because D's pin
    was in D's in-flight file. `KIND_SHARE_MIN` **is** exported and shared.~~
    ⚠️ **OVERTAKEN BY REMOVAL, 2026-08-23** — both spellings are deleted with the
    Kind colour mode (item 29). **The shape is worth keeping even though this
    instance is gone:** a curve restated in a second file and pinned against the
    first *as source text* is green until somebody reformats one of them.
17. **`--fw-bold` (700) has zero consumers.** Three headings were riding on the
    user agent's `font-weight: bold` and moved to `--fw-semibold` with the rest of
    the app; the token is now declared and dead, which is the shape
    `--lh-base` was deleted for in the same pass.
18. ✅ **ALL SIX OF THE REFERENCE'S GATE ASSERTIONS ARE NOW CLOSED.** They were
    open as a brief defect rather than an agent one: the orchestrator's contract
    cited a table that lived in the plan file rather than in the brief, so they
    could not be acted on by number. **1, 2 and 6** closed in the style-reference
    pass (2 as its honest form, per ruling 18); **4** by `eddbf4c`; **3 and 5** by
    `ed47b42` in the visual-target pass, in `packages/app/test/renderer-gate.test.ts`.
    - **3** — the permitted fillings under a label block are enumerated as six
      classes plus one that must be empty, replayed through the product's own
      `labelModeForKind` → `labelBox` → `labelExtra` → `fitOrDrop` rather than
      modelled. What is absolute: no tile reserves a row for a sentence it does
      not have, and the geometric gate never fires. ⚠️ The `dropped` class ships
      as a **one-way ratchet with target 0**, because it was pin 8's live defect
      when the assertion was written; nothing asserts the defect exists.
    - **4** — closed by `eddbf4c`. ⚠️ This item said "missing" for one working day
      after it had landed, which is the ordinary way a checklist lies.
    - **5** — closed in the honest form the entry already argued for: *at most*
      one filled button per view, with three files allowed to apply it (picker,
      settings, refusal) each carrying its argument. ⚠️ The sweep's own first
      version reported `views/refusal.ts` as clean because that file writes the
      class inside a template literal — the renderer's ONE conditional
      application, invisible to the obvious pattern. Gotcha 17's sixth shape,
      caught by its own negative control.
19. ⚠️⚠️ **`CellWire.closedCount` IS NOT THE TILE'S OWN CHILD COUNT, AND THE TILE
    PRINTS IT.** The engine calls `closeCell` with `effective.childCount +
    skippedSiblings`, where `effective` is the END of the read-through chain
    `[verified: source — treemap.ts:1348, 1432, 1458, 1499]`. So a closed tile's
    "{n} items, none over {size}" counts a **different folder's** children whenever
    its interior read through: **0 of 15 closed tiles at 904x689, 3 of 23 at
    1176x778, 8 of 41 at 1600x1000** on the mock at depth 3
    `[verified: run 2026-08-18]` — one tile prints "18 items" over a folder with 13.

    Found by the `tree:children` work, which had to answer the same question from
    a second source and got a different number. **The RAIL no longer contributes**
    (it prints the count it can enumerate and suppresses the tile's note whenever
    it does, on launch QA finding 3's precedent — the rail states its own basis
    rather than silently correcting the other surface). **The CANVAS still does.**

    ⚠️ This is a defect in the one claim the product is built on. It is recorded
    rather than fixed because it is an engine change and `packages/engine` was a
    sentinel on the visual-target pass — byte-identical to the pre-pass baseline,
    deliberately. Whoever takes it should decide first whether the tile is ABOUT
    the chain's end (in which case the count is right and the NAME is what is
    misleading) or about its own node (in which case the count is wrong).

20. ⚠️⚠️ **LAUNCH QA HAS NOT HAPPENED, AND ON THIS BRANCH IT HAS NEVER COME BACK
    EMPTY.** Nothing in the style-reference pass has been seen on a display; every
    appearance claim in it is `[verified: run]`, `[verified: source]` or
    arithmetic. The mock-gap pass shipped believing it was done and QA returned
    seven findings; the design review needed two rounds. **One specific thing to
    look at first**, flagged `[inferred]` by the agent who could not check it:
    collapsing the map's outer margin leaves `.chart-well`'s 12px corner arcs
    meeting the chrome flush, so four arcs of `--surface-0` appear at the map's
    corners where a 16px band used to be. **If that reads as a notch the fix is
    one line** — `border-radius: 0` on `.chart-well`; the map's own rounded box is
    `.tm-well`, 8px inside, and it keeps its radius either way.
20. **"At the shipped viewport" in this repo's records means a DRAWABLE BOX, not a
    window, and the calm rules bite about three times harder than any recorded
    figure shows.** A 1600×1000 drawable box needs roughly a 1968×1203 window; at
    an actual 1600×1000 window the map draws **46 cells — below the census
    assertion's own floor of 50** — and **18** at the 980×720 minimum
    `[verified: run 2026-08-18]`. Nothing is broken there (min short edge
    45.71–48.71px, no silent tiles, worst aspect < 5), but `MEANING_FLOOR` is
    **2.50%** of the minimum-window box against **0.84%** at the tests' box.
    The constant was **not** re-tuned — out of scope — and `VIEWPORT`'s comment now
    names which box it is about.
21. **Cosmetic, recorded so nobody hunts for a lost word:** commit `0448488`'s
    subject carries a stray character (`comments 名 consumers` for `comments name
    consumers`), a heredoc typo. **Deliberately not amended** — Gotcha 1 is
    absolute for concurrent agents and two had uncommitted work in the tree at the
    time. The message body is intact.
12. ~~**`palette.surface` is retained but no longer painted with.**~~ ⚠️ **CLOSED
    by the fold's inverted composite, and closed in the direction the note hoped
    for — wired back up, not deleted.** It was the
    ground every Kind fill composited over; `--tm-kind-base` took that, leaving
    the field "declared, read, unused". **Inverting the fold's composite gave it
    the only job it can honestly have**: `foldFill` is
    `compositeOver(ground, foldAlpha, palette.surface)`, so the canvas is what
    every fold is mixed toward — exactly the "what am I painting over" the field
    was minted to record. ⚠️ **Stated precisely, because the loose version will be
    re-derived: `palette.surface` is still NEVER assigned to `ctx.fillStyle` and
    never fills a rect** — the canvas surface is painted by CSS on `.tm-well`, and
    the root cell is not drawn at all because *the canvas surface IS the root*.
    What it does now is **derive** a painted fill rather than be one, which is why
    the old note said "read, unused" rather than "dead".
    `[verified: source, views/treemap.ts — one read at the palette, one consumer
    in `foldFill`]`
13. ⚠️ **`MAX_CRUMBS = 5` is still unmeasured, and hoisted runs widen the kept
    tail.** The trail keeps crumb 0 and the last `TAIL_CRUMBS = 3`, eliding
    between — but the elision may no longer cut inside a hoisted run, so the tail
    **extends backwards** until it starts on a crumb whose head is shown. A trail
    with a long run therefore shows more than five crumbs, in a 40px status bar
    that already shares its width with a summary line and the bin. The count was
    never measured against a width even before this; the honest fix is still the
    one the view's own comment names — measure and collapse until it fits — and
    the run rule makes the guess less safe rather than more.
    `[verified: source, views/breadcrumb.ts — `trailSteps`]`
14. ⚠️ **`prefers-contrast: more` has still never been exercised on a display,
    and it now covers a THIRD raised token.** `--tm-kind-other-contrast` `#767A85`
    was minted because lifting the unclassified grey to widen the resting pair
    had collapsed the *raised* pair to ΔE 3.12 — worse than the ΔE 4.0 that
    argument had already refused. **It was caught by arithmetic**, which is the
    only instrument anybody has pointed at this mode: **five** launch QA passes
    have now run and not one of them ran with the mode on. This subsumes the narrower
    note under item 2. A user who needs more contrast is exactly the user for
    whom the 20-percent tile is nearest to invisible, and is now also the only
    user who will ever see one of these tokens. ⚠️ **The design review then had to
    re-derive `--tm-smaller-contrast` a second time** — `#52555F` was *darker* than
    the new resting `#71737B`, an accessibility palette making its own object
    harder to find — so it is `#9FA2AA`, ΔE 15.51 raised against 15.50 at rest.
    **Two near-misses now, both caught by arithmetic, neither by an eye.**

    ⚠️⚠️ **EVERY HEX AND EVERY ΔE IN THIS ENTRY IS SUPERSEDED — some of it twice —
    AND THE ENTRY'S POINT SURVIVES ALL OF IT.** Kept rather than rewritten,
    because the near-misses are the record and the values are only how they were
    reached. What the tokens are today `[verified: source, tokens.css]`:

    | | recorded here | today |
    |---|---|---|
    | `--tm-smaller` (resting) | `#71737B` | **`#78726b`** |
    | `--tm-smaller-contrast` | `#9FA2AA` | **`#a7a099`** |
    | ~~`--tm-kind-other-contrast`~~ | ~~`#767A85`~~ | ⚠️ **DELETED 2026-08-23** |
    | `--tm-hatch-edge-contrast` | *not named here* | **`#877f76`** |

    ⚠️⚠️ **THE THIRD RAISED TOKEN IS GONE — the raised group is a PAIR again as of
    2026-08-23**, because `--tm-kind-other-contrast` was deleted with the Kind
    colour mode (item 29, ruling K4). **Everything else in this entry stands, and
    the headline gets WORSE rather than better**: `prefers-contrast: more` has
    still never been on a display, and one of the three near-misses recorded here
    is now a near-miss about a token that no longer exists — which does not make
    the remaining two safer, since the survivors are pinned by the same recipe and
    would drift the same way. ⚠️ **Ruling K7: `--tm-smaller` and `--tm-hatch-edge`
    KEEP THEIR RESTING VALUES**; their derivations referenced the retired
    `--tm-kind-other` and are re-anchored to their own measured properties — fill
    legibility **3.65:1** and edge findability **2.29:1**, both on the canvas.
    `[verified: source — kind-removal brief, K4/K7]`

    ⚠️ **`#767A85` was already stale before the suite-style pass** — it was the
    design-review mint, and a later ruling moved the resting half without moving
    it, leaving the shipped value `#838794` at **+27.59 L\*** while its family had
    been re-derived at +18. The suite-style pass took the whole raised trio onto
    **one +18 L\* recipe** (ruling P4), which corrects that drift as a side effect
    of the retint rather than as a fix anybody set out to make. **Its cost is
    stated rather than absorbed**: `--tm-kind-other-contrast` falls **5.34 →
    3.44:1** on the canvas — still nearly double its resting value's 1.77 — and
    the raised family tracks the resting family again, **ΔE 19.68 against 19.80**
    and **7.01 against 7.05** `[verified: run — spike 2026-08-23]`. The
    15.51/15.50 pair above is the same comparison two eras earlier and is not the
    figure to quote. ⚠️ **And the entry's own headline is unchanged and now has a
    third instance behind it: `prefers-contrast: more` has still never been
    exercised on a display**, and the suite-style pass revalued all three raised
    tokens without an eye on any of them. See item 24, the suite-style pass's
    launch-QA item, which names this as the first thing to point QA at.

**Added by the design-review pass (2026-08-17), same status.** Each mechanism is
understood and named; each was traded against the pass's scope rather than missed.
None blocks the branch.

15. ⚠️⚠️ **THE EXPLODED WRAPPER HAS NO TILE, SO IT CANNOT BE REACHED FROM THE MAP
    AT ALL.** At the layout root a directory holding `EXPLODE_SHARE_PCT` (70) or
    more of the basis is not drawn — its chain-resolved children are promoted in
    its place — which is finding 1 and is the whole point. **The cost is that the
    folder itself cannot be hovered, selected, marquee'd, staged or zoomed into
    from the canvas.** The breadcrumb is its only route, and it is a real one
    (a tab stop, and ⌘↑ reaches it), so nothing is unreachable — but a folder
    holding four fifths of somebody's disk being addressable only from the chrome
    is a gap, and the rail's own subject retention is what keeps `Add to bin`
    pointing at the right thing meanwhile. **The trade it bought**: without it,
    that folder was the map. `[verified: source, packages/engine/src/layout/treemap.ts]`
16. ⚠️ **The fold-key collision that WOULD exist if both folds took `-1`, recorded
    because the near-miss is invisible.** An exploded map draws **two** folds on
    one level, one per source parent (conservation is exact per source parent, so
    there are two tails). They do not collide on `rect-transition`'s
    `${kind}:${nodeId}` key **only because both keep `descend`'s "the node whose
    tail it is" convention for `nodeId`** rather than both answering the synthetic
    `-1`. ⚠️ **And `matchCells` would not have reported it**: its map keeps the
    last duplicate and `both.length` stays full, so a zoom would have paired one
    fold with the other silently and animated a rectangle into an unrelated one.
    Nothing is broken; what is recorded is that the safety here is a convention
    rather than a check, and a future synthetic kind that answers `-1` at a level
    where two of it can appear reintroduces it. `[verified: source]`
17. ⚠️ **`Crumb` has no `exploded` mark, and explosion pairs are deliberately NOT
    marked `hoisted`.** `Crumb.hoisted` is a claim about a crumb AND THE ONE AFTER
    IT — "a map opened at either draws the same picture" — which is exactly true of
    a read-through pair and **exactly false of an explosion pair**: opening at the
    wrapper explodes and promotes its children beside the root's others, while
    opening at the wrapper's dominant child draws that child's own frame. Two
    different pictures. So the second pass in `main/scan-service.ts` asks
    `hoistChain` and nothing else, and an exploded pair carries no mark at all
    — which is **correct and incomplete**: the chrome therefore cannot group or
    annotate the pair the way it groups a read-through run, and ⌘↑ steps through it
    one crumb at a time (which is right, because the pictures differ). What is
    missing is a way for the trail to *say* that the tile the reader is looking at
    is the wrapper's children rather than the wrapper. `[verified: source,
    main/scan-service.ts and shared/ipc.ts — `Crumb`]`
18. **About has no macOS app-menu item.** The version chip left the titlebar with
    finding 10, and it was About's only trigger; the route is now the settings
    sheet's `About DriveShark…` row at ⌘,. **That is a real route and not the
    proper one** — a Mac user looks under the app menu, and the row is hidden while
    `openAbout` is unwired. Inherited from `main` as a known-open and unchanged in
    substance; what changed is that the interim door moved somewhere findable.
    `[verified: source, views/settings.ts]`

**Added by the mock-gap pass (2026-08-17), same status.** ~~⚠️ **None of this
pass has been seen on a display.**~~ **Launch QA has since run** (item 4), and
where it touched one of these entries the entry says so; **item 22 is the one it
did NOT settle**, and each claim below still carries the mark it was earned
with — a launched pass upgrades the things it looked at, not the file it is
filed in.

19. ⚠️ **`minTilePx` did not wake up, and the tripwire is now further from firing
    than it has ever been.** The short-edge rule was the one plausible candidate
    for making the honesty floor bite again, and it does not: the layout consults
    `max(SLIVER_MIN_PX, minTilePx)`, so 40 dominates the app's whole 2..8 clamp and
    the contract equality holds at **31 cells** at both ends. Ruling 7 stands
    unamended. `[verified: run 2026-08-17 — app-ipc-contract.test.ts]`
20. ⚠️ **The two monotonicity assertions are only WEAKLY monotone, and both
    comments used to claim "strictly fewer".** They held — **72, 72, 72, 72, 67**
    and **60, 60, 60, 60, 56** — but the strict reading was never what the code
    guaranteed, and it is less true now that a re-squarifying loop sits between the
    floor and the tile count. **The threshold's monotonicity is the proved half;
    the tile count is a tripwire.** Both comments say so. `[verified: run
    2026-08-17]`
21. ⚠️ **The exploded wrapper's tile is still absent (item 15) and the fold still
    locks the rail rather than re-rooting (ruling 11), so item 6 above stays
    load-bearing.** Nothing in this pass touched either, and the short-edge rule
    does not help: it folds offenders into a parent's tail, which **adds** to what
    the fold stands for rather than freeing it.
22. ⚠️ **The band's height is a STYLESHEET measurement, not a running-app one,
    and launch QA did not close this.**
    81.38 → 55.38 → 37.00px and the 47.38px two-line wrap at the 980px minimum were
    measured in headless Chromium against the real stylesheets `[verified: run
    2026-08-17]`. **A headless measurement of a stylesheet is not a claim about the
    window**, and the distinction matters here because the sentence's fit has about
    18 characters of margin (511px in a 638px slot, holding from `1.2 GB` at 503px
    to `1,234.5 TB` at 528px). ⚠️⚠️ **AND THE MEASUREMENT PREDATES RULING 12'S
    REVERSAL** — it was taken of the band as then drawn, suppressed at the scan
    root, and it was not re-taken in the window with the band unconditional. So
    the band's height at the one root where it is now redundant with the tile is
    the least-evidenced number in this section.
    ⚠️ **What launch QA DID settle is the premise the reversal rested on, and it
    settled it the other way.** The hidden-space tile was to carry the story for
    eyes; measured in the window it is **76.9 x 250.9px** — under
    `LABEL_MIN_WIDTH`, over `LABEL_MIN_HEIGHT_ROT` — so it takes `'rot-name'`,
    prints ONE line, and drew `hidden space` and **nothing else**: no size, no
    `{n} folders unreadable`, no `Grant access` `[verified: launching
    2026-08-17]`. `fitComposedName` now re-composes the label for the room it
    has, printing the longest form that fits and dropping whole clauses from the
    end in the tile's own row order rather than cutting one. `Grant access` is
    deliberately NOT a clause — it is the accent's third job, not prose — so at
    the shipped viewport **the band is what carries the permission story**, which
    is ruling 12 justified in geometry as well as in scope. ⚠️ The recorded
    asymmetry: the click still opens System Settings at a width where the line
    cannot be drawn, and **QA did not follow that click through** (judged too
    intrusive to exercise), so the route itself remains `[verified: source]`.
23. ⚠️ **`deniedCount` is a renderer-side retention of a scanner counter, and it
    has no test against a real refusal.** `denied` reaches the renderer on
    `scan:progress` and is now kept past `scan:ready` so the hidden tile and the
    `hidden space` row can name a cause. **The frozen manifest carries only
    `hiddenBytes` — a quantity, never a count** — so this number's only source is a
    live scan, and every test of it uses a synthesised progress message.
    `[verified: source, store.ts]`

**Added by the suite-style pass (2026-08-23).** The pass restyled DriveShark to
the suite's design language on `redesign/suite-style`; the decisions, rulings and
§Derivations table are in `docs/briefs/suite-style-context.md`, and
`docs/handoff.md` carries the narrative. **What LANDED, in four commits, gate
green throughout** `[verified: run 2026-08-23 — 1879 vitest across 39 files, 85
swift, both typecheck legs clean]`, with `packages/engine`, `packages/cli` and
`packages/scanner` byte-identical to `3626b52` by zero-diff check:

- `5fafae9` **C1 — the hex flip, in lockstep.** Every cool neutral revalued to
  the suite's warm-charcoal family: surfaces, hairlines, the cream ink ramp, and
  the treemap's neutrals (canvas, fold grey, kind-base, kind-other, the hatch trio
  and the `-contrast` variants). **The ten `--tm-branch-*` and six `--tm-kind-*`
  hues, the violet accent and the selection teal are byte-identical before and
  after** (user decisions D2 and D4). ⚠️ **CENSUS SUPERSEDED 2026-08-23: the eight
  dark and eight light `--tm-kind-*` rows are deleted** with the Kind colour mode
  (item 29), so the treemap's neutrals are canvas, fold grey and the hatch trio,
  and the hue census is **ten `--tm-branch-*` and nothing else**. Decision D4's
  freeze on the ten branch hues is untouched; this commit's record is kept whole
  because it is what that commit did. `[verified: source — kind-removal brief]` The JS fallbacks, the light block and every
  test pin moved in the same commit, because a fallback is a second copy of a
  palette (Gotcha 12).
- `20d95ab` **C2 — the prose.** Every measured figure in the stylesheet comments
  reconciled with the warm palette, including five records that were stale
  *before* this pass (ruling P10) and four rules that became true again by
  coincidence and now say so at their sites.
- `708e301` **C3 — the three suite voices return, vendored.** Fredoka, Geist and
  Space Mono as four `.woff2` with three `OFL-*.txt` beside them, and the About
  credit rewritten in the same commit. It reverses the `fonts.css` tombstone with
  a recorded answer rather than a deletion.
- `57dc478` **C4 — every font-metric model re-pinned from live measurement**, two
  instruments agreeing at different `dpr`.

**What is OPEN. Item 24 is the one that blocks calling the pass finished.**

24. ~~**LAUNCH QA HAS NOT RUN AGAINST THE SUITE-STYLE BUILD**~~ **LAUNCH QA
    RAN 2026-08-23 AND CAME BACK WITH ZERO STYLING FINDINGS — the seventh
    driver-driven pass and the first empty one** `[verified: launching
    2026-08-23 — the real startup volume at defaults, order 10⁷ nodes, FDA
    denied, window 1512x949, CDP-driven with screenshots]`. Verified live:
    warm ground at boot, all four faces `loaded`; the picker's three voices;
    the provisional warm hatch; the settled map's five hues, both fold
    tints, the hidden-space tile's full story, the one-line FDA band; hover
    edge under the cursor with the rail following (an apparent offset was
    the provisional→final relayout between screenshots — checked before
    filing); the rail's two-line stats floor (30px measured) and
    named-denominator percents; Kind mode's warm grounds with segment state
    read from `aria-pressed` + computed fill (⚠️ **that clause is history as of
    2026-08-23** — the mode, the grounds and the segmented control are removed;
    the QA record is kept as the record of what that pass looked at); zoom,
    crumbs, hue inheritance. **Of the three named targets:** the rail bars were
    measured live (item 25, now closed); `prefers-contrast: more` was NOT
    reached (emulation does not take in this Electron and toggling the
    system setting was out of bounds — still never run live, by any pass);
    P11's two rules were seen and raised no urgency (item 27 stays open as
    a deliberate eye-call for the user). **Not exercised, recorded:** the
    settings/confirm sheet + scrim (native-menu accelerator unreachable
    over CDP; the deletion path deliberately not staged against a real
    volume) — covered by token-alias arithmetic only.
25. ⚠️ **The `--tm-bar-alpha` measurement block was NOT re-measured, and the
    refusal is the useful half of the entry.** Its recorded cool figures
    (6.34–14.04 / 11.28–21.79, worst ink 4.29:1) **do not reproduce under a
    straight reconstruction** of the instrument that produced them — the
    reconstruction gives 4.39–13.65 / 8.40–21.52 / 4.99:1 **on the same cool
    palette** `[verified: run — spike 2026-08-23]` — so the original instrument
    did something the reconstruction does not. Publishing warm numbers from the
    model would have been **a different measurement under the same sentence,
    which is worse than a stale figure because it would look checked.** The block
    is recorded in place as cool-palette figures that say so, and `--text-dim`'s
    **10.08:1** on the new ramp is marked as *likely* discharging the sub-AA worry
    rather than as measuring it. **The style-reference pass's `--text-dim`
    entry (its item 13) is the same defect from the other end** — cited by
    subject rather than by number alone, because this file has two items numbered
    13.
    ⚠️ **CLOSED 2026-08-23, by the cheaper of the two named routes: the rail was
    measured LIVE during launch QA.** All 15 visible bars in the running panel,
    read from the panel's own computed styles (per-row `opacity` 0.14–0.22 on
    the inline branch fill, composited over the rail's actual
    `rgb(26 23 20)` ground): bar-vs-ground **1.09–1.21:1** (the subtle tint it
    was designed to be — width carries the data), and `--text-dim` ink on the
    painted bar **8.31–9.21:1, worst case 8.31** `[verified: launching
    2026-08-23]`. The sub-AA worry (cool worst 4.29:1) is discharged by
    measurement, not likelihood. The cool-era instrument's exact construction
    remains unrecovered — its figures still do not reproduce — but the shipped
    build's panel is now measured directly, which is the claim that matters.
26. **Four rules were rescued by COINCIDENCE and each now says so at its site.**
    The chevron URI (`%236E675C`, byte-identical to Cast Gorilla's), the status
    trio's figures (7.77 / 9.19 / 5.34 — pre-treemap warm figures that are right
    again), the `--focus` figures (15.49:1 on `--surface-0`, 15.05:1 on the
    canvas), and `--text-muted`'s AA (**4.15 → 6.02:1**, crossing back **up**
    through the line) all became true again when the warm ramp returned. ⚠️ **A
    rule that is right again by coincidence looks exactly like a rule that was
    maintained**, and the difference matters the next time one of them is
    load-bearing in an argument. Recorded, not fixed — there is nothing to fix.
    `[verified: run — spike 2026-08-23, for the four figure sets]`
    `[verified: source, base.css:330 — the chevron's `stroke='%236E675C'`]`
27. **Ruling P11's two escalated rules stay where they are, and are re-openable
    after launch QA.** Two rules were escalated from `--text-muted` to
    `--text-dim` when `--text-muted` lost AA on the cool ramp; the warm ramp
    restores it to 6.02:1, so **the escalation's premise is gone**. They were not
    moved back, because doing so is a visible quieting of two live surfaces in a
    pass nobody has yet seen on a display — a change with a real appearance cost,
    justified only by a number. `tokens.css` records the inversion (the warm ramp
    falls away **more slowly**, not faster) and names both rules at the token.
    **This is the one item on this list whose next step is an eye rather than a
    measurement.**

**Added by the file-zoom fix (2026-08-23).** A user-reported defect rather than a
design artefact, fixed on `redesign/suite-style` by one Opus agent. The rulings
are R1–R4, recorded in the suite-style brief §Rulings.

28. ✅ **FIXED: clicking a FILE tile re-rooted the map onto the file, which draws
    a map with nothing in it.** The canvas came up EMPTY — `cells[0]` is never
    painted and a file has no children — under a breadcrumb whose last link was
    the file, `crumb--current`, and a status line reading `108.5 MB in view` over
    a blank rectangle. **The repository's own precedent states the argument
    exactly**, three paragraphs above the defect in `views/treemap.ts`: *a zoom
    into it would be a blank map claiming to be a folder.* That was written about
    `hidden space`; nobody had asked it about a real node.

    **The cause was a narrowing that omitted the deciding field.**
    `zoomTargetNode` filtered on `kind === 'node'` and `nodeId >= 0`, and a file
    passes both. `ZoomTargetCell` — the deliberate structural narrowing of a
    `CellWire` — did not carry `isDir`, so the function could not have asked. The
    runtime objects always did (item 5, closed above as a stale record).

    **Drill-down now stops at folders, and it is one rule guarded at four
    places**, because all four end at the same `actions.reroot`:

    - **A plain click on a file tile is a NO-OP** (`zoomTargetNode`, fix ruling
      R1). Hover already inspects the file and the rail already offers `Add to
      bin` and `Reveal`, so nothing is lost and no substitute verb is
      dispatched — a click that focused the parent instead would be the tile
      doing something the reader did not ask for. ⌘-click still STAGES a file:
      `commitGesture`'s `'toggle'` arm asks the kind and the id and deliberately
      not `isDir`.
    - **⌘↓ descends into the largest DIRECTORY child**, skipping files, and does
      nothing where the root has no folder child among the depth-1 cells (fix
      ruling R2). ⚠️ **The skip is not an edge case.** The mock fixture's largest
      depth-1 tile is a 1.16 GB file, and a volume whose biggest top-level item
      is one disk image is a laptop `[verified: run 2026-08-23]`. The ranking
      moved to `largestDirChild` in `views/treemap.ts` so it could be asserted at
      all — `main.ts` is not importable in the suite — and the old *"the same
      move as clicking the biggest tile"* framing is amended at its site, because
      that is now false precisely when the biggest tile is a file.
    - **The rail's Return and double click refuse a file row** (`rowRerootTarget`,
      fix ruling R3), guarded at the single `reroot(index)` both verbs pass
      through rather than at either listener. Every other verb the row offers is
      untouched: ⌫ stages it, `Reveal` finds it, the context menu opens on it.
      A parallel `rowIsDir` pool array carries the fact, because the two row
      writers read it off two different wires (`CellWire.isDir` for a drawn tile,
      `ChildRowWire.isDir` for a child the map never drew).
    - **`ScanService.treemap()` refuses a non-directory root** with `Only a folder
      can be opened as a map.` (fix ruling R4), in `rescan`'s own voice and shape.
      Defence in depth: the three renderer guards mean it should never fire, and
      it exists because the failure it prevents is silent and total.

    ⚠️ **AND THE FIX FOUND A TEST THAT WAS PASSING WHILE MEASURING NOTHING**
    (gotcha 17, first shape). `app-scan-service.test.ts`'s *"reports zero hidden
    space for a re-rooted subtree"* selected its subject with
    `find(depth === 1 && kind === 'node')` — which on this fixture is that same
    1.16 GB **file** — so the "subtree" it asserted about was the **one-cell** map
    a file produces, where `hiddenBytes === 0` and "no hidden tile" are trivially
    true. Measured under the guard, with the guard disabled: `cells.length === 1`
    `[verified: run 2026-08-23]`. The selector now asks `isDir` and the test
    asserts the map drew something.

    Gate: `[verified: run 2026-08-23 — 1896 vitest across 39 files, both
    typecheck legs clean]`, one test red by design pending the orchestrator's
    `main.ts` application. ⚠️ **Nothing in this has been seen on a display**;
    every claim is `[verified: run]` or `[verified: source]`, and the four
    gestures are launch-QA steps in `docs/accessibility.md` (the keyboard table's
    Return and ⌘↓ rows, the drill-down paragraph below it, and checks inside M7
    step 8).

**Added by the Kind-removal pass (2026-08-23).**

29. ⚠️⚠️ **THE KIND COLOUR MODE IS REMOVED, BY USER DECISION, AND THIS ITEM IS
    THE RESTORATION POINTER.** "I don't like the Kind feature — remove it"
    (2026-08-23). The context, the rulings **K1-K7** and the full boundary map are
    in `docs/briefs/kind-removal-context.md`; the design record is at
    [`design.md`](design.md#the-kind-mode-removed-2026-08-23).

    ⚠️ **RESTORATION, and it is the reason the removal is shaped the way it is.**
    The last commit containing Kind, complete and tested, is **`8608c6d`, tagged
    `kind-mode-final`** — gate there: **1896 vitest across 39 files, 85 swift**.
    **The removal is ONE atomic commit, the direct child of that tag**, titled
    with `remove the Kind colour mode` (ruling K1): engine index, wire fields,
    renderer, toolbar, keymap, prefs, tokens, tests and docs all move together
    **precisely so the undo is mechanical**. To restore: `git revert` that commit,
    or branch from the tag. **What a revert does NOT give back**: later code
    overlapping the reverted regions must be re-merged by hand, and the contrast
    and ink sweeps must be re-measured, because the Kind fills re-enter them.

    **What went** (K4/K5): the segmented control and its `role="group"` named
    `Colour by`, the `1`/`2` keys, `ColourMode`/`setColourMode`/`colourMode` as
    state, pref and wire field, the six class hues plus `--tm-kind-base`,
    `--tm-kind-other` and `--tm-kind-other-contrast` in both themes, `kindAlpha`,
    `KIND_ALPHA_MIN`, `KIND_SHARE_MIN`, the cross-fade, and the rail's class word
    and disc-derived fill. `Prefs.colourMode` needs no migration — the existing
    strict allowlist already erases unknown keys on rewrite — and
    `renderer-copy.test.ts`'s `PREFS_FIELDS` keeps the entry, marked retired, per
    its own retired-fields-stay convention.

    ⚠️ **What SURVIVED, and it was the whole risk of the pass** (K2/K3): deletion
    safety and Kind colouring read **one rule table**, `classIndexOf` over
    `EXTENSION_CLASS` + `SPECIAL_DIR_CLASS` in
    `packages/engine/src/layout/kind.ts`, feeding both `regenerates()` — the
    confirm sheet's "comes back on its own" chip — and `computeKindIndex`. The
    table, `classIndexOf`, `regenerates()` and `classifyName` stay; only
    `KindIndex`, `computeKindIndex`, `sharePct` and `sizeOf` go. **And the
    inspector's `regenerates` BADGE did not use the rule at all** — it read
    `CellWire.kindClass` off the wire, so deleting the wire field blind would have
    killed a data-safety annotation and its spoken announcement **with no red
    anywhere**, since the badge/chip pairing test compares CSS token names only.
    It is re-sourced to the injected engine rule the confirm sheet already uses,
    with a new test catching its loss, proven by negative control.

    ⚠️ **THE ONE DELIBERATE COST, RECORDED IN ADVANCE RATHER THAN DISCOVERED
    AFTER** (K6): **the `packages/engine` sentinel is broken by this commit,
    once.** The engine changes are the `kind.ts` surgery, the barrel and their
    tests, **and nothing else** — the diff is to be reviewed as exactly that.
    `packages/scanner` and `packages/cli` remain sentinels and must be zero-diff
    against `8608c6d`: the CLI never read Kind and the frozen snapshot format
    never carried it, which also corrects a scan-service comment claiming the CLI
    triggered the lazy kind build.

    ⚠️ **K7: `--tm-smaller` and `--tm-hatch-edge` KEEP THEIR VALUES.** Their
    recorded derivations referenced the retired `--tm-kind-other`; both are
    re-anchored to their own measured properties — fill legibility **3.65:1** and
    edge findability **2.29:1**, both on the canvas. No neutral moves.

    **Consequences elsewhere on this board**: P1.6 is closed by removal; items 11
    and 16 are overtaken; the token census in the suite-style C1 entry and the
    raised-token ledger in item 14 carry supersession marks; and **"no file-type
    breakdowns" returns to Not in v1**, which is a non-goal *restored* rather than
    added. `[verified: source — kind-removal brief, K1-K7; the code state is
    mid-flight as this is written, and every claim here is the brief's ruling
    rather than observed state]`

**Standing before this pass and unchanged by it** — neither is a suite-style
item, and both are named here only so a reader of this block does not conclude
the board is otherwise clear: **the packaged-app TCC/FDA verification** (launch
the signed app from `/Applications` with dev grants revoked; permission behaviour
in dev runs proves nothing) and **the M7 VoiceOver human pass** (the fourteen-step
script at the end of `docs/accessibility.md`). The suite-style pass changed no AX
surface, no semantics and no copy but the About panel's typeface credit, so **it
neither advances nor complicates either of them** — the script is not renumbered
and no step is reworded. Both are also in "Still unmeasured" below, which is their
home; this is a cross-reference, not a second entry.

## Measured

### The scanner's numbers, which the treemap does not touch

Every number below was measured on this machine by the tool itself or by a
launched run, and each phase report carries the full context. **The scanner and
the `.dsks` format are untouched on the treemap branch**, so these carry over
unchanged.

| Criterion | Target | Measured |
|---|---|---|
| Full-volume scan, wall | < 60 s | **21.3–23.9 s** (7.6M nodes; several runs) |
| Scanner peak RSS | < 600 MB | **433–436 MB** |
| Cancel latency | < 200 ms | **44–119 ms** |
| Reconciliation residual | ≈ 0 | **exactly 0** (volume scans; folder scans N/A by rule) |
| Walker vs oracle | byte-exact | **byte-exact** (fixture and real directories) |
| Deletion safety | refuse locked files | **chflags-uchg file refused, live** |

### ⚠️ Every renderer-side number is SUPERSEDED, pending re-measure

**The five rows below were measured against the SUNBURST**, and the treemap
replaces every one of the code paths they describe: a different layout algorithm,
a different hit test, a rect tween instead of an angular morph, a wire payload
with a different shape, and a canvas that now paints text. **They are not
comparable and they are not deleted** — a number nobody re-ran should not be
edited to look like one somebody did, and the old figures are what a regression
would be judged against if the cut ever had to be reverted.

| Criterion | Target | Sunburst-era measurement | Status |
|---|---|---|---|
| Layout over ~200k nodes | < 8 ms | 0.32 ms median (463 arcs) | superseded — see below |
| Fold flatness | — | 20× nodes → 1.27–1.35× time | superseded — see below |
| Hit test | per-frame | 0.09 µs/point | superseded — see below |
| Morph frame (JS half) | 16.7 ms budget | 0.119 ms median, p95 0.133 | **not re-measured** |
| Layout round trip over IPC | — | 2.4–6.4 ms (real volume, 435 arcs) | **not re-measured** |

**The P7 pass re-records this table.** Until it does, the treemap's own figures
are these, and they are the engine's alone — **nothing here has been measured
through IPC, through a canvas, or in a window**:

| Criterion | Target | Measured, after the design review | After the calm pass | Before it |
|---|---|---|---|---|
| Layout over ~200k nodes | < 8 ms | **0.154–0.164 ms median** (198,842 nodes → ⚠️ **72 cells**, was 73) | 0.217 ms, 130 cells | 0.400 ms, 682 cells |
| Fold flatness | — | 20× the nodes → **0.98× the time** | 1.44× | 2.36× |
| Layout at the largest thing askable | < 8 ms | **0.439 ms median** (3840×2160, depth 6 → **313 cells**) | 0.673 ms, 661 cells | 1.873 ms, 4,915 cells |
| Rect hit test | per-frame | **0.10 µs/point**; **0.14 µs** on the 313-cell map | 0.10 / 0.15 µs | 0.15 / 0.22 µs |
| Marquee across the whole canvas | per-frame | **0.0014 ms** per full-canvas `cellsInRect` | 0.0024 ms | 0.0088 ms |
| Sliver tail under the px floor | ⚠️ **a PROMISE now, for `'node'` tiles** | **no tail, and it is guaranteed rather than observed** — `SLIVER_MIN_PX = 40` | no tail; 103 kept tiles, smallest short edge 9.5 px | 0.7 % (4 of 569) |
| Exploded sliver tail | a **tripwire**, printed every run — ⚠️ **now INVERTED, and now ALL KINDS** | ⚠️ **`'node'` tiles: 205, shortest 53.57 px, worst aspect 4.5:1** (was 206 / 22.21 px / 15.8:1). ⚠️⚠️ **Every kind: 55 sub-40px folds, 51 silent, 50.62 GB, worst aspect 410,660:1** | 243 / 29.11 px / 0.9738 / **4.9:1** | n/a |
| The shipped map's thinnest tile | — | ⚠️ **72 cells, smallest short edge 56.73 px** (was 73 / 26.84 px) | — | — |

`[verified: run 2026-08-17 — `npx vitest run packages/engine/test/engine-treemap-perf.test.ts`
and `…/engine-treemap-explode.test.ts`, each run alone per Gotcha 10, both printing
their own figures]`

⚠️ **Every row moved again, and again because the map draws fewer tiles rather
than because anything got faster.** The raised meaning floor takes the 200k mock
from 130 cells to 73, so a layout, a hit test and a marquee all have less to do.
**Do not read this as an optimisation** — nothing on the hot path was tuned across
either pass, and a future change that puts the tile count back also puts these
numbers back.

⚠️⚠️ **ONE MEASUREMENT MOVED THE WRONG WAY, AND THE TRIPWIRE THAT RECORDED IT WAS
ASSERTING THE DEFECT.** Raising the meaning floor made the **worst aspect ratio
worse** — 4.9:1 → **15.8:1** — because **the floor bounds AREA and squarify decides
how that area is spent on edges**, so a higher floor can hand it a worse tail. The
assertion was **loosened to a blow-up tripwire and the measurement PRINTED**, which
was right about printing: a relaxed assertion that prints its number beats a strict
one that hides it.

⚠️⚠️ **BUT THE BOUND ITSELF WAS `expect(shortest).toBeLessThan(40)` — WRITTEN AS A
BLOW-UP GUARD AND READ AS A QUALITY GATE.** It asserted that a tile thinner than
40px **exists**, so it would have gone red on the day the map got *better*, and it
sat in the repo with the regression already written into its own comment. **That is
the transferable lesson of this row, not either number.** `SLIVER_MIN_PX = 40` now
guarantees the short edge of every drawn `'node'` tile by prefix truncation and
re-squarify; the tripwire is inverted (`>= SLIVER_MIN_PX`) and its aspect bound is a
**measured 8:1** rather than the 96:1 the rule analytically implies — the implied
bound is *weaker* than the 40 it replaces, so asserting it would have been a
relaxation wearing a proof's clothes.

⚠️ **Layout perf is FLAT across the change**, which is the row that would otherwise
be assumed: three post-change medians 0.164 / 0.154 / 0.156 ms against a 0.154 ms
baseline, and 4K depth-6 0.434 → 0.445–0.467 ms `[verified: run 2026-08-17]`. The
loop re-squarifies only levels that contain a sliver, over a truncated prefix,
reading nothing. ⚠️ **The hit-test and marquee rows above were NOT re-run** and
still carry the design review's figures; what moved and was measured is the sliver
rows, the cell count (73 → 72) and the two perf medians quoted here.

⚠️ **Fold flatness is BELOW 1× now and nobody profiled any of it.** It was
1.27–1.35× on the sunburst, 2.36× on the first treemap, 1.44× after the calm pass,
and **0.98×** now — twenty times the nodes for very slightly *less* time, which is
what happens when the layout's cost is dominated by how much of the tree it
descends into rather than by how big the tree is. The assertion is
`bigMs < smallMs * 3 + 1`, which every one of those passes comfortably, and the
shape of the claim has been intact throughout. **It is recorded rather than
explained.**

⚠️ **The sliver-tail row is a different claim from the one it replaced, not a
better number.** The old row measured a tail the honesty floor left behind; under
the meaning floor that population is empty, so the test that asserted the fraction
was **replaced** by one asserting the floor that emptied it. The 0.7 % is kept in
the right-hand column because it is what a regression would be judged against if
the meaning floor were ever removed.

⚠️⚠️ **AND IT HAS CHANGED CLAIM AGAIN: "a bound, not a promise" is now, for
`'node'` tiles, A PROMISE.** No area floor could ever have delivered it — a child
holding 0.7% of a 1600×1000 canvas is 11,200 px², 1.38× the floor, and whether
squarify spends that on 89×90 or on 31×338 depends on where the row it closes
happens to break. `SLIVER_MIN_PX` measures the **drawn** tile instead.
⚠️ **The exemption is deliberate and is the rule's own logic: `'smaller'` and
`'hidden'` tiles can still be thin**, because the only instrument the rule has is
folding an offender into its parent's tail, and **a fold is nobody's child and a
hatch is not a name** — neither can be folded. A 22px fold is therefore still
drawable, which is why `LABEL_MIN_WIDTH_ROT` rose 16 → 40 to meet it.
⚠️ **`expandSmaller` turns the rule off entirely**, on the same footing as every
other floor.

⚠️⚠️ **THE EXEMPTION WAS CHALLENGED BY LAUNCH QA, THE FIX WAS BUILT TWICE, AND IT
WAS REFUSED. This is the record a future pass needs, because the cost is real and
the fix is not.** QA found **21 GB across 973 items** sitting in sub-40px folds on
the real volume; the engine's own tripwire, widened to measure every kind, then
reported on the mock **55 sub-40px folds, 51 of them silent, holding 50.62 GB,
worst aspect 410,660:1** — against `'node'` tiles' 0 offenders and 7.2:1
`[verified: run 2026-08-17]`. Both attempts were rejected on their own output:

- **A fold can only grow by taking a drawn tile**, so it pays one of two lies.
  Unguarded it **inflates**: it reaches a labelable size while carrying somebody
  else's bytes, which breaks *area IS the bytes* — the one claim this product
  cannot break — and on an adversarial one-giant-child tree the loop eats a 10 TB
  tile and the map becomes one grey rectangle. Guarded so its area is genuinely
  its own, it **mislabels**: the existing geometry fixture hands a 7,100-byte fold
  a 162,900-byte file, leaving `3 smaller items` over a rectangle that is 96% one
  file, with `foldLargestNodeId` naming the very tile the reader just lost.
- **Guard against both and the rule fires ZERO times on the mock.** Every kept
  tile clears the 8,100 px² meaning floor while a mute fold is under it by
  definition. **A rule nothing exercises is worse than no rule** — it is a
  constant somebody will later tune against no evidence.
- The reason is **structural rather than a threshold to pick**: a fold is handed
  the space left over once the level's real tiles are laid, and that space is thin
  *because* it is small — 1600x2.1 for a 3,400 px² remainder. It must tile the
  remainder exactly, and a squarer block leaves an L-shape squarify cannot be
  handed. There is no freedom there to spend.
- ⚠️ **The cost is smaller than it first looked, and the brief that commissioned
  the fix had this wrong — "the bytes are not disclosed anywhere else" is true of
  the CANVAS only.** `views/inspector.ts` builds the rail's rows by walking
  `parentCell` **with no geometry test at all**, so a `'smaller'` row contributes
  its `foldedCount` and its bytes whatever its rect came out as. **A zero-area
  fold is still a row you can see, arrow to, and hear spoken.**
  `[verified: source — inspector.ts:288, rect-hittest.ts:240,246]` That is
  **ruling 9 working as designed and it is a property, not an accident**: the
  inspector enumerates, the canvas is drawn to scale, and a remainder that is
  0.04% of its level is invisible on a scale drawing *because it should be*.
- **Zero-dimension cells therefore stay.** Both hit-test predicates open with
  `if (!(cell.w > 0) || !(cell.h > 0)) return false`, so such a cell is
  unhittable — and it is exactly what carries the disclosure into the rail. A
  future pass that "cleans up" zero-area cells deletes the disclosure with them.
- ⚠️ **If it is revisited, `≥40px` is the wrong criterion.** Measured
  head-to-head, `labelMode(w, h) !== 'none'` beats it on every count: a 40x60 fold
  is square and still mute, the 40px floor leaves 8 silent folds anyway, it costs
  about twice the node tiles, and it eats a top-level branch at the shipped
  viewport.

**The two VISUAL gates are permanent tests rather than rows in this table**, and
both are the design review's:

- **No drawn tile with a short edge ≥ 40px is silent** (engine). **Zero
  offenders** over four viewport/depth combinations and four trees, with the
  smallest `max(w, h)` among gate-eligible tiles at **91.75 / 95.17 / 95.92**
  against the 88 required. ⚠️ It **counts offenders rather than claiming a
  proof**, because the floor is a theorem about layout *slots* and the gate is
  about *drawn* pixels — squarify's realised slot can differ from the ideal area
  the floor was tested against. `[verified: run 2026-08-17 — engine-treemap.test.ts]`
  ⚠️⚠️ **ITS ANTECEDENT IS NOW UNIVERSAL, AND THE TEST SAYS SO IN CODE.** The gate
  used to open `if (short < 40) continue` — skipping exactly the tiles it could not
  vouch for. `SLIVER_MIN_PX` makes "short edge ≥ 40" true of every `'node'` tile, so
  that line became an **assertion**: 525 tiles, none under 40, thinnest **42.52 px**
  `[verified: run 2026-08-17]`. ⚠️ **Synthetic tiles remain outside the gate**, and
  that is why the label rule and not the layout rule is what keeps a 22px fold
  quiet. ⚠️⚠️ **That is the exemption launch QA challenged and the fix was
  refused** — the tripwire measures every kind now, so the cost is printed on
  every run rather than hidden by the gate's own scope; the argument is above.
- **No computed tile fill is darker than the canvas** (renderer), because nobody
  caught the black-hole fold while every colour assertion was about what a fill
  *equals* and none about where it sat against the ground. ⚠️ **Only
  `kind: 'hidden'` is exempt and the exemption is a PERMISSION rather than a
  fact** — measured, `--tm-hatch-b` is very slightly *lighter* than the canvas
  (0.00755 against 0.00482), so hidden space clears the gate anyway, and what the
  test actually pins is that **nothing on the map is darker than the hatch**.
  `[verified: run 2026-08-17 — renderer-treemap.test.ts]`


Still unmeasured: **everything about the treemap above the engine** — the frame
cost of painting several hundred labels, the round trip over IPC, the zoom's
rasterization on GPU — plus hover flat-heap over ten minutes (short sweeps
verified on the sunburst), anything requiring the signed build (TCC/FDA against
the packaged app, notarization, stapling), and the M7 VoiceOver human pass
(script in docs/accessibility.md, fourteen steps; the design review added five
CHECKS inside existing steps rather than a sixteenth step).

⚠️ **And two the design review added, both of them costs of drawing rather than
of laying out.** **The 1px inset seam** is 4,000 extra rounded paths at the worst
case, measured at a **median 0.263 ms of JS** `[verified: run 2026-08-17 — 9 runs
after 30 warm-ups, 3,200 of 4,000 tiles tall enough to keep a radius]` — but that
is **path CONSTRUCTION only**: the test process has no canvas, so the rasteriser's
stroke is unmeasured, and the seam is deliberately absent from `paintZoom` where it
would be redrawn per frame. **The fold's dot lattice is unmeasured entirely**; it
is a pattern fill, so it should be cheaper than the seam, and "should be" is
exactly what this list exists to distinguish from "is".

⚠️ **And one the fidelity wave added: the cost of the settle.** The pointer
resting on a tile for 200ms now sends a `tree:details` request, and its answer
lands through `store.setDetails` — **a store notification, which runs the full
render loop across every registered view**. During deliberate exploration that is
up to roughly four full renders a second on top of the hover path, which is
designed to be affordable because it lands in the *pauses* between sweeps rather
than during them. **That is the design's reasoning and not a measurement**: the
frequency has not been counted against a real sweep, and the per-notification
cost has not been timed. It belongs with the label-repaint and IPC round-trip
figures above, in the P7 pass.

---

## P0 — the product works

### P0.1 Engine: layout, fold, hit test

The pure functions that turn a tree into a picture: given a snapshot and a
current root, produce the list of cells to draw; given a point, say which cell it
is. No Electron, no DOM, no canvas — this is the layer that can be tested at
scale in milliseconds, which is why it is built first.

The fold is the `smaller items` bucket. Below the floor a tile is too small to
be worth drawing, so those children collapse into one, and the folded tile
absorbs the residual so nothing vanishes silently. ⚠️ **`smaller objects` was its
name until the design review**, and the product now has exactly one spelling for
it — see recorded item 10.

⚠️ **There are TWO floors since the calm pass, and the map cuts on the higher.**
`minTilePx` (3) is the honesty floor — *can this be pointed at* — and the meaning
floor is *can this say anything*, derived from the label thresholds rather than
picked. ⚠️ **The meaning floor is `8100 px²` at EVERY depth since the design
review** — it was 2816, halved to 1408 at the first level, and both numbers moved
for the same reason: at those values a slot could clear the floor and still draw a
tile too narrow to name, which is what produced the label stubs round 1 of the QA
found. **8100 is `(LABEL_MIN_WIDTH + TILE_GAP)²`, not `88²`**, because the floor is
tested on the layout SLOT while the gate it keeps is about DRAWN pixels after gap
deflation; 7744 leaks an 88×88 slot that draws at 86×86, silent, with an 86px short
edge. **`MEANING_FLOOR_D1`'s halving is retired** (a 62px depth-1 tile would have
been silent at the level a reader looks at first) and the constant survives as the
seam a future relaxation needs. The meaning floor still dominates inside the app's
2..8 clamp, which makes **`minTilePx` inert in the app** and alive everywhere else
(the CLI, `expandSmaller`); that is an orchestrator ruling and
`app-ipc-contract.test.ts` pins the inertness as a tripwire — ⚠️ **with a WIDER
margin than before**, 1024 against 8100 rather than against 2816, so ruling 7 is
unaffected. The argument for both is in [`design.md`](design.md).

⚠️⚠️ **AND THERE IS A THIRD CONSTRAINT NOW, WHICH IS NOT A FLOOR AT ALL.** Both
floors gate **area**; `SLIVER_MIN_PX = 40` gates the **short edge of the drawn
tile**, and it is a different kind of rule — it is applied *after* squarify, by
measuring the laid tile, truncating the kept run as a prefix, rebuilding the folds
and re-squarifying. **Area and short edge are independent, which is why no value
of either floor could substitute**: raising the meaning floor 2816 → 8100 made the
worst aspect ratio *worse*, 4.9:1 → 15.8:1. Measured after: worst aspect
**4.5:1**, shortest short edge **22.21 → 53.57 px**, layout perf flat
`[verified: run 2026-08-17]`. ⚠️ **It did not wake `minTilePx` either** — the
layout consults `max(SLIVER_MIN_PX, minTilePx)`, so 40 dominates the app's whole
2..8 clamp and the contract equality still holds at **31 cells** both ends.
⚠️ **The two "larger floor keeps strictly fewer tiles" assertions HELD but are
only WEAKLY monotone**, measuring **72, 72, 72, 72, 67** and **60, 60, 60, 60,
56**; both comments now say *weakly*, which is the honest split once a
re-squarifying loop sits between the floor and the count.
⚠️ **`deflateInset` / `deflatedEdge` / `slotEdgeForDrawn` exist so this rule can
ask the question at all** — Gotcha 14 is precisely the price of a second copy of
the gap arithmetic, and `slotEdgeForDrawn` is the exact inverse of `deflatedEdge`
rather than the conservative form `areaFloorFor` uses.

**Done when:**

- A **200,000-node fixture lays out under 8 ms and stays inside the cell
  budget.** Both halves matter. The ceiling is what proves the fold is doing its
  job — an unfolded 200k tree would emit orders of magnitude more — and 8 ms is
  the frame budget the hover sweep has to live inside. `MAX_CELLS` is 20,000 and
  is a **guard rather than a ceiling the floor already gives you**: the area
  floor bounds one level, real trees land two orders of magnitude under it, and
  "real trees do not do that" is not a bound. **A parent that cannot afford its
  children folds them: the bytes stay, the tiles do not.** ⚠️ **Re-measured after
  the design review: 73 cells, 0.163 ms median** `[verified: run 2026-08-17]`.
- ⚠️ **Two rules the calm pass added, and CONSERVATION SURVIVES BOTH UNCHANGED.**
  The **adaptive gate**: a parent whose interior cannot seat two meaningful
  children draws none and keeps its own whole size, so `maxDepth` is a **cap**
  rather than a target and drawn depth varies per branch. The **read-through**: a
  directory whose dominant first child holds ≥ 90 % of its basis is laid merged
  with that child, so a chain of one-child wrappers costs no depth. Both are
  emit-nothing-or-emit-everything, so the fold is still **one tail subtraction
  against the original parent** — it simply carries more. **Hidden space blocks a
  read-through at the scan root**, because the map must not open past the
  unattributed remainder. A dominant **file** never hoists, because reading
  through to it would empty the tile.
- ⚠️ **A THIRD rule the design review added, and CONSERVATION SURVIVES IT BY
  BECOMING TWO SUBTRACTIONS.** **Explosion**: at the layout root only, a dominant
  DIRECTORY holding ≥ `EXPLODE_SHARE_PCT` (**70 %**) of the basis is not drawn and
  its chain-resolved children are promoted beside the root's own. One rect then
  holds two parents' children, so **conservation becomes exact PER SOURCE
  PARENT** — `tailExploded = dominant.size − Σpromoted` and
  `tailRoot = parent.size − dominant.size − Σothers`, with the whole identity
  asserted directly rather than left to a generic per-parent sum that would pass
  just as happily if the two tails had been computed against the wrong parents and
  cancelled. **The map therefore draws TWO folds**, each keeping the "node whose
  tail it is" convention for `nodeId` so they cannot collide on the transition key
  (recorded item 16). **70 is measured, not chosen for tidiness**: it gives
  explosion a clean band beside the read-through's ≥90 %, and at 50 it fires on
  ordinary folders the review does not describe. `expandSmaller` disables it.
- ⚠️ **A closed tile says what it is holding.** Every gate that stops a descent —
  the depth cap, the adaptive gate, no room after a header, the cell budget, or a
  whole interior that folded — writes `closedCount` and `closedLargestBytes`, so
  the tile draws as a labelled **closed leaf** (`96 items, none over 4.2 MB`)
  rather than as a flat rectangle indistinguishable from a file. ⚠️ **Depth 0 is
  exempt from the whole-interior suppression** (orchestrator ruling): the root has
  no parent tile to carry the fill, the name and the size, so blanking there is
  indistinguishable from a failed scan and breaks "every pixel of the canvas is a
  file or folder".
- **The hit test is property-tested**, not example-tested. For arbitrary points,
  the cell returned must be the deepest cell that geometrically contains the
  point, and a point outside every cell must return nothing. Hand-written cases
  will miss the boundary conditions that matter: exact tile edges, the gaps
  between siblings, a parent's reserved label header, and the far corner of the
  last row squarify laid.
- Layout is deterministic: the same snapshot and root produce identical output.
  No `Date`, no `Math.random`, anywhere.
- **Conservation is exact in bigint at every parent**: Σ(kept children) + fold =
  parent.size. The fold is emitted whenever the residual is non-zero, **even at
  degenerate size**, because conservation is a property of the layout rather than
  a rendering nicety and a tile too small to point at is still bytes.

### P0.2 IPC contract and handler table

The channel list between the Electron main process and the renderer, and the
table that implements it. Adding a channel must be a mechanical edit in a known
set of places, and a half-added one must fail the gate rather than fail at
runtime.

**Done when:**

- A test asserts the **handler table equals the channel list in both
  directions**, so a channel declared but not handled, or handled but not
  declared, is a red gate.
- Payload readers **refuse rather than coerce**. A malformed payload produces a
  rejection, never a silently defaulted value.
- A test proves **no absolute filesystem path crosses to the renderer**. The
  renderer displays names, not paths. Main knows the user's home directory and
  their real file names; the renderer is given only what it must draw.

### P0.3 Token cascade and the styles test

The design tokens from [`design.md`](design.md) as a real cascade of stylesheets,
plus the test that keeps them honest.

**Done when:**

- Every colour token has a defined `data-theme='light'` counterpart, and
  **nothing sets the attribute** (see design.md — a defined, unreachable state).
  ⚠️ **As of the suite-style pass this criterion is ENFORCED rather than
  described, and it is stronger than "defined": the light block is a
  BYTE-MIRROR of the dark one** (ruling P12). The block always claimed to be a
  colours-only mirror of the dark values and nothing checked it, so it had
  drifted — its `--line-*-contrast` carried a different colour **and** different
  alphas (ruling P8, a pre-existing defect found by the pass's spike and fixed in
  the same commit). ⚠️ **Those three divergences are also what proved the
  assertion can fire**: it reproduced them as its own control, which is the one
  thing that separates a real gate from a green one (Gotcha 17). A value added
  to one block and
  not the other now goes red. **This does not make the light theme a design** —
  a true warm-light palette is a separate pass and BooksyBear's
  `:root[data-theme='light']` is the recorded template for it (ruling P2) — it
  makes the mirror claim true. `[verified: run 2026-08-23 — asserted-mutation
  negative control]`
- A test asserts **the accent appears only in its three sanctioned roles**, with
  the picker's Scan button as the single recorded exception. This is the rule
  most likely to erode one reasonable-looking commit at a time, so it is enforced
  mechanically rather than by review.
- A test asserts the focus treatment is **cream, never the accent**.
- The chart tokens are a separate namespace and no UI component references one.
  **Two chart namespaces are alive during the additive era** (`--dv-*` for the
  sunburst, `--tm-*` for the treemap) and neither may resolve the other; the cut
  phase deletes the first.
- **The firewall's three clauses hold**: no `--tm-branch-*` literal equals the
  accent or the selection, no `--tm-*` token reaches either through `var()`
  except the two bridges, and **the bridges are EDGE-named**. The third clause is
  the one that matters — a `--tm-select-fill` resolving the selection would
  satisfy the other two and would be the exact bug. ⚠️ **The design review's ramp
  collapse moved the EVIDENCE without weakening the rule**: the two ruled nudges
  were recorded at `--tm-branch-0-d4` and `--tm-branch-1-d4`, both now deleted, and
  those exact values live on `--tm-kind-archive` and `--tm-kind-media` — which are
  still fills on the same canvas, so **the collision map moved with them rather
  than being deleted along with the tokens it named.** Deleting it would have gone
  green while the collision became reachable through the other colour mode.
  ⚠️⚠️ **THE EVIDENCE HAS MOVED AGAIN, TWICE, AND THE RULE STILL HOLDS.** The
  2026-08-18 colour-system ruling replaced every Kind class with a branch LEAF
  value, so `#977FEA` and `#79CDC4` stopped being declared anywhere — the nudge is
  *retired*, not broken, because the palette that replaced it never approaches a
  reserved colour. Then the Kind mode was **removed** on 2026-08-23 and the six
  class tokens went with it (item 29), so **the firewall's tile-fill claim is now
  carried by the ten branch fills alone** — sixteen literals while the Kind group
  existed, twenty-six before the ramp collapse. **The collision MAP is not deleted
  with the tokens**: its constant is `SPEC_COLLISIONS` because it records the two
  role-colour collisions two separate design documents proposed, and that history
  is what stops a third proposal landing quietly.
  `[verified: source — kind-removal brief, K4]`
  Re-measured over the ten surviving fills: nearest to `--accent` is the violet
  leaf at **ΔE 13.54**, nearest to `--selection` the teal leaf at **19.42**, nearest
  to `--destructive` the rose leaf at **18.40**, and the ΔE **0.00** `--destructive`
  equality is **gone with the step that carried it** — so that clause tightens from
  "exactly one match is allowed" to **none**. `[verified: run 2026-08-18]`
  ⚠️ The earlier figures here (9.59 / 22.26) were taken before ruling 23 moved two
  leaf hexes and before pin 6 moved a third, and two of them named hexes the app
  had already stopped painting. `docs/design.md`'s table carries the full
  correction and the reason the minimum is still the violet pair.
- ⚠️ **A FOURTH clause, and it is the one a token-file rule cannot state.** The
  sweep walks every fill the renderer can COMPUTE — `{base, leaf} × 5`, the fold
  tint over each of those ten, the fold's dot over the tint, and the 1px stroke —
  asserting that none of them is either literal. A composite is arithmetic, and a
  literal comparison against tokens cannot see it. **A firewall stated over the
  token file is not stated over the renderer**, and a fallback is a second copy of
  a palette (Gotcha 12).

### P0.4 Volume picker with in-row scan

The first screen: the volumes on this Mac, with their capacity, and a Scan button
on each row.

**Done when:**

- Volumes are listed with capacity and free space, and the list survives a volume
  being mounted or unmounted while the screen is open.
- **Every row has a filled Scan button** — the volumes are peers, and the
  equal-buttons decision in design.md is the reason, not an oversight.
- A scan can be started and **cancelled**, and cancelling returns to a usable
  picker rather than a stuck one.
- Progress shows motion and a rate from the scanner's counter, and never attempts
  to draw a partial tree.

### P0.5 The map and the hover inspector

The product. A treemap rendered to canvas, and an inspector panel that follows
the cursor so a whole volume can be explored by sweeping the mouse.

**The five criteria are unchanged and are shape-agnostic**, which is worth saying
because the chart under them was replaced entirely: every one of them is about
the hover model rather than about the picture, and the hover model is the
product.

**Done when:**

- **A 10-second continuous mouse sweep holds 60 fps**, measured, on a full-volume
  scan — not on a small fixture. ⚠️ **The treemap raises the stakes on this one**:
  a base repaint now includes text, and `fillText` is the most expensive call in
  the loop with hundreds of them per pass. The two-canvas split (base painted on
  human-frequency events, overlay repainted only on frames where a highlight
  actually changed) is what keeps this reachable, and running the labels per
  frame would not be a slow hover — it would be a hover that does not happen.
- **The heap is flat across that sweep.** A hover handler that allocates per
  mouse-move will pass a short test and degrade over a minute of real use, which
  is exactly the duration of the interaction the product is built around. **No
  array method, no object literal, no template string, no closure on the frame
  path**; the ancestor walk writes into a buffer allocated at mount.
- The inspector text **updates without animation** and without a frame of lag.
  The hover model is the differentiator; a lagging inspector is a failed product
  regardless of what else works.
- Moving off the map onto the backdrop resets the inspector rather than leaving
  stale numbers on screen — **and the map's outline falls back to the keyboard
  cursor rather than disappearing**, which is the two-cursors rule reaching the
  canvas.
- The map shows `hidden space` when there is any, and it is visible rather than
  folded away. **It is never dimmed**, by the filter or by a selection.

---

## P1 — the product is worth keeping

### P1.1 Zoom, breadcrumb, and browser-semantics history

Click a tile to make it the new root; a breadcrumb trail back to the volume; back
and forward that behave the way a browser behaves.

**Done when:**

- **Zooming animates as a rect tween**, at `--dur-zoom` (320 ms) on
  `cubic-bezier(.22,.61,.36,1)`:
  - **cells present in both layouts travel** — interpolated corner to corner,
    exact at t=0 and t=1;
  - **entering cells fade in, exiting cells fade out**, rather than growing or
    collapsing from a point. ⚠️ **This replaces "arcs leaving collapse inward,
    arcs arriving expand outward", and the change is forced by the geometry**: a
    rectangle has no centre to collapse toward that is not also somewhere on the
    map, so a collapsing tile would read as travelling to a place rather than as
    leaving;
  - **a second click mid-flight lands the first instantly** rather than blending
    into it. Blending would mean starting a zoom from a set of interpolated
    rects, and the pairing function pairs *maps* — there is no cell table
    describing a half-finished frame to hand it. Landing first is one
    assignment, always correct, and reads as a fast double-click;
  - **the last frame is the real map, not the tween at t=1.** The two agree and
    the engine asserts it, but only one leaves the map in a state the hit test
    can be run against — stopping one frame short is how a map ends up looking
    right and hovering wrong;
  - **a rescan CUTS, and that is a correctness rule rather than a taste one.**
    The pairing is by arena index, which is stable within one snapshot and
    meaningless across two; tweening across a rescan would pair unrelated
    directories and **animate one into another**, which would not look like a
    bug — it would look like a transition, asserting a relationship between two
    files that does not exist, on a map whose whole claim is honest accounting;
  - **a viewport change cuts too**, which the sunburst never had to say. A
    sunburst was laid out in a unit circle, so a resize produced no new layout; a
    treemap's floor is in pixels, so every resize produces a new map with the
    same scan and the same root. A resize is not a navigation.
  - **Reduced motion cuts all of it**, read per transition from the rAF path
    rather than from the stylesheet, which cannot reach it.
- **History follows browser semantics exactly**: navigating after going back
  discards the forward entries. "Browser semantics" is in the requirement
  because every other reading of back and forward produces a subtly different
  model that users notice and cannot articulate.
- The breadcrumb is navigable, and it truncates from the middle rather than
  either end when the path is deep. **Under reduced motion it is what carries the
  state change**, since nothing animates. ⚠️ **Since the design review it has a
  34px ROW of its own** between the toolbar and the map, carrying an **↑ control**
  (disabled where `upTargetFrom` answers null) and a right-aligned context
  read-out; `All disks` stays in the status bar, because leaving the volume is a
  different kind of destination from every crumb in the trail.
- ⚠️ **The context read-out says `{bytes} · {n}% of {volume name}`, NOT "of
  disk"**, and that is a deliberate divergence from the review's mock on two
  grounds: **the denominator is the volume's USED bytes rather than its capacity**,
  and **on a folder scan it is not a disk at all**. It **refuses to a bytes-only
  form on four conditions** — no reconciliation, a `scanId` mismatch mid-rescan (the
  two halves would then be about different snapshots), a zero or non-finite
  denominator, and `bytes >= total`, where the map IS the whole scan and the trail
  beside it already says so. ⚠️ **It never divides `explodedSizeBytes` by
  `rootSizeBytes`**: the 70 % test is applied to the dominant CHILD and the field
  carries the END of that child's chain, so on the real shape the pair reads ~67 %
  against a threshold of 70 — the numbers are not wrong, the sentence joining them
  would be. `[verified: source, views/breadcrumb.ts]`
- ⚠️⚠️ **CLICKING THE FOLD NO LONGER RE-ROOTS — IT LOCKS THE RAIL.** It used to
  zoom to the fold's PARENT, where the floor frees the children it stood for at
  the larger scale; the mechanism is real and the gesture is not, because clicking
  a small grey rectangle at the edge of a frame **lurched the whole map** to the
  frame the reader was already inside. It dispatches `actions.focus(owner)` now —
  ruling 2's inspector lock, reached with the mouse. **The cost is recorded rather
  than glossed**: the rail then lists the parent's DRAWN children plus the fold's
  own row and does **not** enumerate what is inside the fold, so recorded item 6 is
  load-bearing on this, and **the "closed by geometry" ruling retires with the
  gesture**. **Clicking hidden space still goes nowhere** — there is nothing
  underneath it to draw, and a zoom into it would be a blank map claiming to be a
  folder.
- ⚠️⚠️ **AND CLICKING A FILE GOES NOWHERE EITHER — the same sentence about a real
  node**, since recorded item 28. A file is `kind: 'node'` with a good id, so it
  passed every check the fold and hidden space fail, and re-rooting on one drew
  precisely the blank map the paragraph above refuses. It is a **no-op** rather
  than a substitute verb: hover already inspects it and the rail already offers
  `Add to bin` and `Reveal`. **⌘click still stages a file** — the zoom is the one
  verb withdrawn, and `commitGesture`'s `'toggle'` arm deliberately does not ask
  `isDir`.

### P1.2 Collector: two-stage deletion

Files are staged into a collector, reviewed, and only then removed. Deletion is
never one click away from a hover.

**Done when:**

- Deletion is **impossible without an explicit second confirmation step**.
- Every path is **re-stat'd immediately before removal** through a fresh one-shot
  scanner process. A snapshot can be minutes old; a file may have moved, grown or
  gone, and deleting from a stale map is how a utility destroys the wrong thing.
- Removal goes to the **Trash** and nothing else. Protected, immutable, SIP and
  mount-point paths are refused, and refused visibly — the row says why rather
  than silently doing nothing.
- The outcome is announced assertively (see [`accessibility.md`](accessibility.md)).
- **The confirm sheet annotates `regenerates` and nothing else.** The spec's
  second annotation, `not recoverable elsewhere`, is a claim about backups,
  clones and cloud copies that this app has no way to check — **a recorded
  divergence rather than a missing sprint**, and there is no rose row because
  there is no truthful one. The word is the inspector's word, restated so a user
  who learns it in the rail reads it in the sheet, with a test holding the two
  equal.
- **A refused row is never annotated**, even when the rule would say yes: it is
  not going, so "if this goes, does it come back" is an answer to a question
  nobody is being asked.
- **The frees figure keeps the word "about"**, in both the sentence and the short
  printed line. It is the product's one disclosed imprecision (APFS clones), and
  a shorter line that dropped it would be a stronger claim in a smaller space.
- **`.git` classifies as code, not as a cache.** It is the single most important
  row in the risk table: the obvious reading of "special directories that
  classify their subtree" puts it beside `Caches`, and the sheet would then tell
  somebody their repository will come back. The rule is **injected from the
  engine rather than imported**, so the colour on a tile and the safety claim in
  the sheet cannot disagree about what a cache is, and the test pins it with the
  real rule rather than a copy.

### P1.3 Keyboard navigation and the tree accessibility surface

Full keyboard control, and an inspector tree that VoiceOver can actually read.
The keyboard map and the two-cursors rule are specified in
[`accessibility.md`](accessibility.md).

**Done when:**

- Every action reachable by mouse is reachable by keyboard, per the documented
  map. ⚠️ **Two exceptions are open and recorded**: ⌥⌫ resolves to a verb nothing
  dispatches yet, and the multi-select has no keyboard gesture at all. Both are
  in accessibility.md's Known-open with what closes them.
- The **two cursors stay distinct**: the pointer's subject and the keyboard's
  subject are separately tracked and separately styled, and the map highlights
  the pointer's when there is one and the keyboard's otherwise. **Landed** — the
  `nodeId → cell` map and the fallback outline close the Phase 4 known-open.
- **The four arrows resolve against the right surface.** With the tree focused
  they walk the list; reaching the document handler they move the map's cursor.
  A test asserts the polarity, not just the two answers.
- The inspector tree exposes real tree semantics — labels, levels, sizes — and a
  VoiceOver user can navigate the hierarchy without touching the map.
- ⚠️ **The zoom verb is folder-only on BOTH surfaces, which keeps the parity
  rule above intact rather than bending it** (recorded item 28). Return and a
  double click refuse a file row exactly as a click on a file tile does, and ⌘↓
  skips file children; no gesture on either surface can produce a map of a file.
  Every OTHER verb a file row carries — ⌫, `Reveal`, the context menu — is
  unchanged, so the refusal costs a keyboard user nothing a mouse user keeps.

### P1.4 Selection: ⌘click, marquee, and what it does not do

Multi-select on the map, and the only path from it to a deletion is the
Collector.

**Done when:**

- ⌘click toggles a tile; a drag selects every tile the rectangle touches.
- **Selected tiles take a teal EDGE, never a fill** — the firewall. Unselected
  tiles drop to 45 % opacity (`--tm-dim-select`, a token since the fidelity
  wave), and synthetic tiles are never dimmed at all.
- **A selected tile also carries a checkmark chip where it fits one.** Hover and
  selection are both 2px inset outlines, so an edge alone puts the whole
  distinction in the one channel a reader may not have; the chip is a second,
  redundant encoding of the same state, drawn as a vector rather than as text so
  no font decides whether it appears. **A tile too small is skipped rather than
  given a shrunken chip**, and the fit is tested in well pixels so a stretched
  post-resize map cannot put one on a tile with no room.
- **The live marquee rect never enters the store.** It is frame-path state,
  drawn by the overlay; only the committed selection dispatches. A store write
  per pointermove would notify every view sixty times a second to draw one
  rectangle.
- Selection **survives a re-root and is cleared on a rescan**, because a rescan
  renumbers the arena and a surviving id would name a different file.
- **Escape clears the selection**, after it clears a filter and before it goes up
  a level.
- ~~⚠️ **Landed but never launched**~~ **Launched.** Both gestures were exercised
  in the first QA pass against the real startup volume, and one of that pass's
  six defects was in exactly the place this note predicted — a press recorded in
  the wrong coordinate space, so a click during a resize cleared the selection
  (`d40e009`). **Still worth a pointer's attention on any future pass:** the slop
  threshold and the release that arrives after an Escape were not specifically
  provoked. `[verified: launching 2026-08-16/17]`

### P1.5 ⌘F: the filter that never relayouts

**Done when:**

- ⌘F moves focus into the toolbar's filter field; the field owns every key after
  that, including its own Escape.
- **Non-matches dim to 20 % fill alpha and NOTHING MOVES.** No relayout, no IPC
  round trip, no tile added or removed. A filter that relaid the map would
  destroy the one thing the picture is for — the reader's sense of where things
  are — to answer a question about names.
- **Synthetic tiles are never filtered out.** Hidden space is the number the
  honesty claim rests on and the fold is where a parent's residual lives; dimming
  either because it does not contain the typed letters would be the filter lying
  about what is on screen.
- The filter is gated on the modal flags: it is the one chord in the map whose
  job is to relocate focus, so it stands down while a dialog is trapping Tab.
- **Backspace inside the field edits text and stages nothing.** This is the
  criterion, not a footnote — see accessibility.md's form-field rule.
- ⚠️ **It matches what the tile SAYS**, which since the calm pass includes a
  merged tile's composed chain name: typing `alex` finds the `Users › alex`
  tile. Matching the wrapper's name alone would leave a tile bright that does not
  contain the letters, or dim one that visibly does — either way the 20 % dim
  would be lying about what is on screen. `[verified: source, views/treemap.ts]`

### P1.6 Colour modes: Size and Kind — ⚠️ CLOSED BY REMOVAL, 2026-08-23

⚠️⚠️ **THIS ITEM IS CLOSED BECAUSE HALF OF IT WAS DELETED, WHICH IS NOT THE SAME
AS SHIPPED.** The Kind colour mode was removed by user decision on 2026-08-23
("I don't like the Kind feature — remove it"); with one mode left there is no mode
switch, so the segmented control, the `1`/`2` keys, the `colourMode` state, pref
and wire field all went with it (ruling K4,
`docs/briefs/kind-removal-context.md`). **What survives of this item is the Size
half**, which is not a "mode" any more but simply *how the map is coloured*:
branch ordinal, inherited from the depth-1 ancestor under the scan root, five hues
× two steps, nesting as a stroke. **The acceptance criteria below are kept
verbatim** — struck where the removal retired them — because a criterion deleted
is a criterion nobody can check was ever met.

⚠️ **RESTORATION.** Last commit containing Kind, complete and tested: **`8608c6d`,
tagged `kind-mode-final`** (gate there: 1896 vitest across 39 files, 85 swift).
**The removal is ONE atomic commit, the direct child of that tag**, titled with
`remove the Kind colour mode`. To restore: `git revert` that commit, or branch
from the tag. A revert does not re-merge later code overlapping the reverted
regions, and the contrast and ink sweeps must be re-measured because the Kind
fills re-enter them. See item 29 above and
[`design.md`](design.md#the-kind-mode-removed-2026-08-23).

**Done when** (⚠️ historical — see above):

- ~~The toolbar shows two modes and the bare digits `1` and `2` reach them without
  pointing.~~ **`3` is unbound**, because the spec's Age mode is deferred with the
  format that cannot express it, and a key bound to a mode that does not exist is
  how the mode gets re-added. ⚠️ **The user re-confirmed the deferral on the design
  review**: the mode switch ships Size and Kind, and Age waits on a format
  revision rather than on a design decision. ⚠️⚠️ **`1` AND `2` ARE UNBOUND NOW
  TOO (2026-08-23), SO THE WHOLE DIGIT BLOCK IS FREE — and the sentence above is
  the reason that is worth watching rather than the reason it is fine.** Age was
  deferred, Kind was removed; a digit bound to nothing beside a `<select>` whose
  options read `2 levels` … `6 levels` is also how gotcha 22 comes back.
- ~~⚠️ **The switch is a SEGMENTED control with an accent-FILLED active segment, a
  REVERSAL of the fidelity wave's underline by user decision on the design
  review.** The retired argument is kept in `docs/design.md`, not deleted: an
  underline was "the same statement at a tenth of the volume". What overturned it
  is that two 12px words and a 2px rule do not read as a control at all, and the
  "loudest object in the window" objection was answered from the other end — the
  same pass made the map quieter. **It does not breach the firewall**: that rule
  binds TILE fills, and a chrome control is not a tile, which the styles test now
  asserts as its own clause. The ink is `--text-on-accent`, because `--text` on
  `--accent` is 3.0:1. **The switch also moved**, to sit beside the volume name it
  describes rather than with the adjustments at the right end — it says what the
  map MEANS, where the depth cap and the filter say how much of it to draw.~~
  ⚠️ **Retired whole with the control, 2026-08-23** — `.toolbar__volume`'s
  insertion point is re-anchored, since it inserted itself *before* the modes
  element. The firewall clause the paragraph leans on is untouched and still
  asserted: it binds tile fills, and there are ten of those now instead of
  sixteen.
- Size colours by **branch ordinal**, inherited down. ⚠️⚠️ **"Depth is tone" is
  RETIRED — twice over — and depth is now a STROKE.** It shipped as one ramp step
  per depth, which the first launch QA showed drawing the whole hierarchy in 4px
  gutters; the calm pass answered that with **size rank at the first visible level
  plus white plates below it**, and **the design review found THAT illegible**,
  because nesting drawn as tone asks the eye to compare two adjacent shades across
  a hairline seam — the one comparison a treemap is worst at. So the family is
  **five hues × two steps** (one fill per branch, plus a leaf shade at +10 L\*),
  nesting is a **1px inset `--tm-tile-edge` stroke at white 12 %** over 2px
  gutters, and **the fill answers the question the geometry cannot: container or
  leaf**. The argument is in `docs/design.md`.
- **The branch is inherited from the depth-1 ancestor under the SCAN root, so a
  zoom does not recolour the map.** It used to hand the round-robin to the
  children of whatever was currently rooted, which made two views of one folder
  disagree about its hue. `[verified: launching 2026-08-17]`
- ~~Kind colours by class, and **a folder takes its dominant class's colour at a
  strength that rises with that class's byte share**. A Kind-mode zoom is
  Kind-coloured too: the flight looks its fills up from the target map rather
  than deriving them, which the old "branch ramp, mode ignored" path could not
  do. ⚠️ **"An alpha equal to the byte share, over the canvas" is how it shipped
  and is not the criterion any more**: an ordinary folder's `kindShare` runs
  30–60 %, so that formula drew a map of holes on a real disk `[verified:
  launching 2026-08-17]`. It is **the class at `0.25 + share·0.75` over
  `--tm-kind-base`, and nothing else** — a floored alpha over a lifted ground. ⚠️
  **The half-strength depth plate went with the plates in Size mode, and the leaf
  lightening that replaced them deliberately does NOT apply here**: in Kind mode
  the colour IS the datum, so lightening a `media` leaf would drag it toward a
  neutral the `media` tiles beside it are not. The share is still the whole of what
  varies, and **nothing about a Kind tile's fill now knows where it hangs at all**,
  which is the strongest form the mode's one claim has ever had. The argument and
  the measured bounds are in [`design.md`](design.md).~~ ⚠️ **Retired 2026-08-23.**
  The design argument is a removal record now; the full 123 lines are at the tag.
- ~~The mode buttons announce as pressed or not pressed, and the choice persists.~~
  ⚠️ **Retired 2026-08-23** — no buttons, no `role="group"` named `Colour by`, and
  `Prefs.colourMode` is dropped (ruling K5). Stale prefs files need no special
  handling: the existing strict-allowlist migration already erases unknown keys on
  rewrite. `renderer-copy.test.ts`'s `PREFS_FIELDS` keeps the entry per its own
  retired-fields-stay convention, marked retired.
- **No fill is the accent or the selection colour**, asserted mechanically rather
  than by review. ⚠️ **This one is UNCHANGED and is the criterion that outlives the
  item** — it read "in either mode"; there is one set of fills now, the ten branch
  fills, and ruling 8's firewall binds them exactly as before.

### P1.7 The depth control

**Done when:**

- The toolbar carries a native control offering depths **2 to 6**, ⚠️ **defaulting
  to 3 again**, and changing it re-requests the layout — depth is a layout parameter,
  not a render one. ⚠️⚠️ **Its options read `3 levels` under a VISIBLE
  `<label for="depth-control">Detail:</label>` — a REVERSAL of `up to N` by user
  decision on the design review, and a replacement of `aria-label="Depth"`.** The
  retired argument is kept: *"since the calm pass's adaptive gate the number is a
  CAP and the AREA decides — a parent without room for two meaningful children
  draws none, so a real map is three levels deep in one corner and one in another,
  and 'depth 4' over that picture is the worst kind of wrong number here:
  plausible, and unfalsifiable by eye, because nobody counts nesting levels to
  check."* **The lie it guarded is real and `Detail:` answers it from the other
  end** — the number becomes an INPUT (how much detail to draw) rather than a
  read-out claiming how much was drawn, so the hedge has nothing left to hedge.
  ⚠️ **Both halves of the naming are asserted, because an element carrying a
  `<label>` AND an `aria-label` takes the aria-label and ignores the label** — a
  failure with no visible symptom at all. A new test pins the pair that keeps
  "levels" honest: the floor is 2, so `1 level` is unreachable. **The bounds and
  the default are untouched.** `[verified: source, views/toolbar.ts]`
- ⚠️ **In QA the control was found to matter less than its prominence suggests**:
  cap 2 and cap 6 felt much the same, because the area dominates at the shipped
  viewport `[verified: launching 2026-08-17]`, and after the raised meaning floor
  **cap 2 and cap 4 look like the same product** `[verified: launching
  2026-08-17]`. That is the gate working rather than the control failing, and it
  is recorded here because "the depth control does nothing" is the wrong
  conclusion to reach from it. ⚠️⚠️ **THE DEFAULT WENT 3 → 4 → 3, AND BOTH MOVES
  WERE RIGHT.** It moved to 4 on the first launch QA, on a true measurement: a
  real startup volume spends two of three levels on the `Users` → home chain, so
  depth 3 left one useful level under the volume root `[verified: launching
  2026-08-17]`. **The design review's explosion then spent that reason rather than
  overruling it** — a dominant (≥70%) directory's frame is not drawn at all, so the
  very chain that was eating the budget now arrives at depth 1, and the fourth
  level was buying back room the layout had stopped wasting. **The retired argument
  is kept at the constant and in the test, because a number raised for a reason
  that later expires is one somebody will otherwise raise again** — if explosion
  ever goes, the case for 4 returns.
  **The number lives in six files and is decided in one** —
  `main/prefs.ts`'s `DEFAULT_PREFS`, because `NormalisedPrefs` guarantees `depth`
  always exists, so that is the value that actually reaches a layout. The
  toolbar's `DEPTH_DEFAULT`, the store's first-paint placeholder, `--tm-depth`,
  the view's token fallback and the CLI's `TREEMAP_DEFAULTS` all restate it, and
  each has a test pinning it
  back to the decision; the renderer's `?? 3` is unreachable and deliberately has
  none, because a test there would assert the contents of dead code.
  `[verified: source — all six spellings read, all at 3]`
- **Its bounds match the main-side clamp.** A control that offers a depth the
  normaliser clamps away is a control whose selection silently does not stick;
  the renderer copy is asserted against the main-process source as text, because
  importing it would drag `node:fs` into the browser bundle (Gotcha 7).
- **Why 2 and not 1**: at depth 1 the map is one row of top-level tiles with
  nothing inside them, which is a bar chart drawn as rectangles.
- It is a native `<select>`, so its arrow keys change the value — which is
  exactly why the form-field rule counts a `<select>` as a field.

### P1.8 The scanning map is provisional and non-interactive

**Done when:**

- While a scan runs, the well shows a **depth-1 map built from the top-level
  subtotals plus a hatched "resolving" remainder**, and the status bar carries
  the counters and the progress. **Full interactivity arrives at `scan:ready` and
  not before** — nothing on the provisional map is hoverable, clickable or
  keyboard-reachable.
- **Nothing on screen is an invented number.** The frozen scanner contract sends
  counters and per-top-level-directory subtotals, "a counter, never a tree", and
  no current path at all — so the spec's fully live map and its `reading <path>`
  toolbar line are **recorded divergences**, not missing features.
- **The provisional layout conserves like the settled one.** Entries past the cap
  are not dropped: they are the smallest, and their bytes land in the remainder
  tile — the same honesty rule the fold applies at every level. A malformed
  subtotal is clamped to zero rather than repaired, which keeps the row's NAME on
  the map at no area instead of drawing a tile whose size is a guess.
- **Ticks ease rather than jump** (`--dur-scan-tick`, 200 ms): slow enough that a
  top-level folder growing does not strobe, short enough that the map still reads
  as live.
- **The provisional map wears the settled map's visual language** — the same
  gaps, the same label thresholds, the same branch ramp. A scanning state with
  its own language is a language the user learns and unlearns forty seconds
  later.
- **Ticks pair BY NAME, not by position.** The subtotals are running, so entries
  change places mid-scan and a positional key would ease two unrelated folders
  into each other. An ease already in flight freezes at its intermediate rect and
  becomes the next one's starting point — ticks arrive at 10 Hz and each ease
  lasts 200 ms, so they overlap by design. **Entering tiles appear at their
  target**: a folder the scanner has just reached did not move.
- **At `scan:ready` the real layout CUTS in and never tweens.** The two maps pair
  on different identities — a name here, an arena index there — and a tween would
  have to invent one.
- ~~⚠️ **Landed in the engine and in the view; the two-line `main.ts` wiring is a
  proposed delta and is orchestrator-owned.**~~ **The wiring landed and the
  provisional map has been seen mid-scan against the real startup volume**
  `[verified: launching 2026-08-16/17]` `[verified: source — main.ts passes the
  provisional layout and order as deps]`. The whole-well hatch survives as the
  fallback for a view with no provisional deps, which is the correct picture
  rather than a broken state. **What has not been watched is the tick easing over
  a long slow scan** — the pairing-by-name rule and the 10 Hz overlap are
  `[verified: source]` and were not what the QA was looking at.

---

## P2 — the product is finished

### P2.1 Full Disk Access panel

Without Full Disk Access, large subtrees fail with `EPERM` and land in hidden
space. The app **does not demand the permission up front** — it scans, attributes
the shortfall honestly, and offers a panel explaining how to grant it. Permission
prompts at first launch are how utilities lose users.

**Done when:** a scan without the permission completes, reports a hidden-space
figure, and offers the panel from the place the user notices the shortfall.

⚠️ **The notice is a docked band now, not a floating card.** It shipped in the
toast stack at the window's bottom-left, which is right for a toast and wrong for
a condition that holds all session: **it sat permanently on top of the tiles it
exists to say are missing** `[verified: launching 2026-08-17]`. It is now
`#status-banner`, its own grid row between the map and the status bar, hidden
when empty. Severity and announcement are unchanged — the
rule it is an instance of is that a persistent explanation must not occlude the
thing it explains.

⚠️⚠️ **THE COPY, THE CHROME AND THE HEIGHT ALL MOVED AFTERWARDS, because the
loudest element in the window was a permission notice.** Measured in headless
Chromium against the real stylesheets at the shipped 1240px window
`[verified: run 2026-08-17]`: **81.38px → 55.38px → 37.00px, one line.** The card
(11px radius, shadow, 3px warn bar, violet fill) is gone and the action drops
`btn--primary`. ⚠️ **The height was never the card — it was the BUTTON**: `.btn` is
`--control-h` (34px), the page tier, sized by its label, so `--fs-md` cost the
sentence ~30px of the line it must fit on; the band's controls take
`--control-h-sm`/`--fs-sm`. At the 980px minimum it **wraps to two lines and grows
to 47.38px, which is the correct failure** — it wraps rather than truncating.
The copy is `fdaBandBody`, the band's own two-sentence form, rather than the
refusal sheet's 130-character paragraph.

⚠️ **And it can be put down now.** Docking stopped it covering the map, but it
still costs a strip of window for a condition that cannot change while the app
runs, which is a nag by this item's own definition. So it carries a quiet
**Dismiss** — a real `<button>` with a visible name, not a bare `×` — beside
`Open System Settings`.

⚠️⚠️ **THE ORIGINAL LICENCE FOR DISMISSING RESTED ON A FALSE PREMISE AND THE BAND
IS NOW UNCONDITIONAL AT EVERY ROOT.** It read: *"Dismissing is allowed only
because the band is not the disclosure: the hatched hidden-space tile is a real
tile sized to the shortfall, it is never dimmed, it is reachable in the tree."*
**`hiddenBytesFor` returns `0n` unless `rootId === view.rootIndex`**
`[verified: source]`, so **the tile is scan-root-only and vanishes on any zoom.**
A plan to suppress the band wherever the tile was drawn was built and then
reversed (brief ruling 12, user decision) — and not only on the premise: **the
tile is `fillText` on a `role="img"` canvas with no per-tile AX elements
(ruling 9), while the band is real DOM with a tab stop**, so suppressing traded
the only focusable, persistent, AT-perceivable disclosure for pixels. **The
redundancy at the scan root IS the design.** What still licenses Dismiss:
`fdaShortfall` is untouched so the spoken
shortfall sentence still fires, Settings explains the whole of it whenever it is
opened, and the `hidden space` tree row now names its own cause. The flag gates
the docked rendering and nothing else, it is
one-way, and it is **session-scoped rather than persisted** — a remembered
dismissal would be the app deciding across launches that an explanation of
missing bytes is not worth showing. (User decision, calm pass.)

⚠️ **The hidden-space TILE carries the eyes' half of the pair**: `{n} folders
unreadable` and `Grant access` in `--accent`, with a click anywhere on it opening
System Settings. The count is `AppState.deniedCount` — the frozen manifest holds a
quantity, never a counter, and `denied` is a first-class scanner counter that
already reached the renderer on `scan:progress` and was thrown away when the scan
ended. **Reading the frozen format for it would have been a format revision;
keeping what the scanner already said is not.** `deniedCount` is therefore cleared
by `watchScan` and **not** by `applyScanReady` or `applyJob` — those two are what
end a scan, and this is the one counter whose usefulness starts there rather than
stopping there. `[verified: source, store.ts]`

### P2.2 Preview, Show in Finder, Open in Terminal

The three ways out of the app and into the file. Space previews the selected
item; the other two reveal it.

**Done when:** each works from both the chart and the inspector, and each is
correctly disabled rather than broken for items that have no such destination.

### P2.3 Settings

**Done when:** settings open with the documented shortcut, persist across
launches, and contain nothing that needs explaining.

### P2.4 About

**Done when:** it shows the version, and it matches the version in the DMG.

---

## Not in v1

Recorded so they are decisions rather than omissions: cloud provider accounts,
Windows and Linux, duplicate-file detection, cleanup suggestions, and **search**.
Network volumes are allowed but not optimised and not promised.

⚠️ **Two items came off this list with the treemap, and one of them is worth
reading carefully.**

- **The filter is in** (P1.5). It dims non-matches in place and never relayouts,
  so it needs no query channel at all. **Search is still out**, and the boundary
  in [`design.md`](design.md) applies to it unchanged: shipping it needs a
  main-side query channel, and the tempting shortcut of moving the tree into the
  renderer is specifically ruled out.
- ~~**File-type breakdowns are in, as the Kind colour mode** (P1.6) — and only in
  that form. It is a *colour mode over the existing map*, not a second view, not
  a pie chart of extensions and not a report. The line is that Kind re-colours
  what is already on screen; anything that aggregates by type into its own
  surface is still out.~~
  ⚠️⚠️ **REVERSED 2026-08-23 — FILE-TYPE BREAKDOWNS ARE OUT AGAIN, AND THIS IS THE
  NON-GOAL RESTORED RATHER THAN A NEW ONE ADDED.** The Kind colour mode was removed
  by user decision (item 29), and it was the *only* thing that had come off this
  list under that heading — so "no file-type breakdowns" is back exactly as v1
  wrote it. The filter above is untouched and stays in. ⚠️ **The line to hold is
  the one the retired bullet drew, because the next proposal will be softer than
  a pie chart**: a colour mode over the existing map was the *narrowest* form of
  this feature and it was still removed, so an aggregation by type into its own
  surface is not closer to acceptable for being smaller.

**Age colour mode is deferred rather than refused.** The frozen `.dsks` record
carries no mtime, so the mode cannot be computed at all — it is a format
question, not a scope one, and the inspector's "modified N days ago" line is
deferred with it. The key `3` is deliberately left unbound so nobody re-adds the
mode by finding a spare key. ⚠️ **`1` and `2` are unbound now too, so the whole
digit block is free** — Age was deferred and Kind was removed, and **the product
has no colour modes at all.** The reasoning about a spare key applies to three
keys now, not one.
