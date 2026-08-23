# DriveShark — handoff for future agents

Written 2026-08-16, the day v0.1.0 shipped; revised the same day for the
treemap redesign. Read this first if you are new; then read `AGENTS.md`, which
is the working agreement and the authoritative status. Where this file and
AGENTS.md disagree, AGENTS.md wins; where either disagrees with the code, the
code is the fact.

⚠️ **The treemap has shipped and the sunburst is gone.** Read
`docs/briefs/treemap-context.md` before touching the chart, the wire or the
tokens: it is the spec's authoritative interpretation and it carries the
**twelve** rulings the current chart was built to.

⚠️ **And the palette and the type system under it were both replaced on
2026-08-23.** `docs/briefs/suite-style-context.md` is the authority on the
suite-style pass: four decisions, thirteen rulings, and a §Derivations table
that carries every measured figure the new neutrals were chosen against. Read it
before touching `tokens.css`, `fonts.css` or `assets/fonts/` — several of its
values are held by arithmetic that does not survive being re-derived casually
(ruling P6 is the worked example), and two rules it settled are marked
re-openable rather than closed.

## What this is

DriveShark is a macOS disk-space visualizer in the class of the paid
incumbents: pick a volume, scan it, explore a **zoomable treemap** with a
hover-driven inspector, stage things in a Collector, and delete to the Trash
behind a two-step confirm. Every pixel of the canvas is a file or a folder;
area is size, nesting is hierarchy, **clicking a tile makes it the new root**.
It is a sibling app alongside Cast Gorilla, and it inherits that family's DNA:
one accent with exactly three jobs, calm emoji-free copy, pay-once via Gumroad,
MIT source on GitHub, no telemetry, no subscriptions.
(⚠️ **This line used to end "the suite's warm charcoal did NOT survive the
redesign — the ramp is near-neutral now", and it was true for the whole treemap
branch. It is now false in both halves.** The suite-style pass revalued every
neutral back into the suite's warm-charcoal family and returned the three suite
faces; the DNA sentence above is therefore literal rather than aspirational. See
"The suite-style pass" below, `docs/design.md`, and
`docs/briefs/suite-style-context.md`. `[verified: source — tokens.css
`--surface-0: #1a1714`]`)

Its two product differentiators, chosen in research and held through the
build, are **honest accounting** (allocated sizes; a visible `hidden space`
residual that reconciles to exactly zero; disclosed clone imprecision; a
scanner that self-measures its own exit criteria on every run) and
**accessibility** (the incumbent exposes four AX elements total; DriveShark
has a real tree, a complete keyboard map, spoken byte forms, and a
fourteen-step VoiceOver script).

## Where it stands

**v0.1.0 is signed, notarized (Accepted), stapled, and Gatekeeper-verified.**
The DMG sits in `packages/app/release/` (gitignored — distribution is
Gumroad-only, never GitHub; see `docs/DISTRIBUTION.md`). Nothing has been
uploaded or sold yet.

⚠️ **v0.1.0 is the SUNBURST**, and the treemap branch has not shipped an
artifact. ⚠️ **This file used to say "nothing on `redesign/treemap` has been
launched at all" and that had been false for several passes.** **Five driver-
driven launch QA passes have now run against the real startup volume**
`[verified: launching 2026-08-17]` — `docs/tasks.md` item 4 is the list, and the
most recent one found seven defects in a build whose suite was green. What is
still true is narrower and worth keeping separate: **no PACKAGED artifact of
this branch has been launched**, nothing has been heard by a screen reader, and
no in-window numeric measure has been taken.

The scanner's performance targets were measured and beaten on real hardware —
the full table lives at the top of `docs/tasks.md`. Headlines: a 7.6M-node
volume scans in ~22 s against a 60 s budget (roughly twice the measured speed
of the leading paid incumbent),
peak RSS ~435 MB against 600, the accounting residual is exactly zero, and
the concurrent walker is byte-for-byte equal to its single-threaded oracle.
**The scanner is untouched by the redesign, so those carry.** ⚠️ **Every
RENDERER-side number is superseded pending a re-measure** — different layout,
different hit test, different tween, a canvas that now paints text — and
`docs/tasks.md` says so row by row rather than carrying old figures under new
headings.

### The suite-style pass — 2026-08-23, `redesign/suite-style`

**DriveShark read as a stylistic stranger in its own suite, and the survey found
the difference was narrower than it looked.** The suite is four apps — Cast
Gorilla (origin of the shared stylesheet), BooksyBear (copied it group for
group), StreamMagpie (inherited it) and DriveShark — and the user's finding was
that this one "feels too different stylistically". A survey of all four repos
established that **DriveShark already runs the suite's physics**: the spacing
scale, the radii, the three shadows plus `--ring-inset`, the washes, the motion
durations and both easings, the `hiddenInset` chrome with
`--traffic-light-inset`, the control heights, the tokenised z-ladder, the cream
focus `#f7eedd`, the 3px-bar selection grammar and the status hexes were suite
values already. **Exactly three things diverged**: colour temperature (cool
near-black against the suite's warm charcoal), the three-voice type system
(deleted by the treemap revision's `fonts.css` tombstone), and minor
component-recipe drift. `[verified: source — the brief's four-repo survey]`

**What is NOT foreignness and did not move**: the violet accent `#8b6ff0` and
the selection teal `#4fd1c5` (user decision D2). The suite rule is one accent per
app, hue-spaced from its siblings — coral for Cast Gorilla and StreamMagpie,
brass for BooksyBear — and violet-to-teal is DriveShark's assigned identity and
its shipped icon gradient. The ten `--tm-branch-*` and six `--tm-kind-*` hues are
byte-identical before and after (D4); the pass touched the treemap's **neutrals**
and its chrome, never its branch colours. `[verified: source — tokens.css]`
⚠️ **CENSUS SUPERSEDED 2026-08-23: the six `--tm-kind-*` hues are deleted** — the
Kind colour mode was removed by user decision and the eight dark plus eight light
`--tm-kind-*` rows went with it. **The chart census is ten `--tm-branch-*` and
nothing else**; D4's freeze on those ten is untouched. See the Kind-removal pass
below. `[verified: source — docs/briefs/kind-removal-context.md, K4]`

Four commits, in the order they had to land:

| | |
|---|---|
| `5fafae9` | **C1, the hex flip, in lockstep.** Surfaces, hairlines, the ink ramp and the treemap's neutrals — canvas, fold grey, ~~kind-base, kind-other~~ (⚠️ **deleted 2026-08-23**), the hatch trio and the `-contrast` variants — revalued to the warm family, with the JS fallbacks in `views/treemap.ts` and `lib/rects.ts`, the tokens' light block, and every test pin moving in the **same** commit. A fallback is a second copy of a palette (Gotcha 12), so a token move and its constant move share a commit or the drift ships invisibly. |
| `20d95ab` | **C2, the prose.** Every measured figure in the stylesheet comments reconciled with the warm palette — including **five records that were stale before this pass** and are corrected with their own marks (ruling P10), and four rules that became true again by coincidence and now say so at their sites. |
| `708e301` | **C3, the three suite voices return, vendored.** Fredoka (display), Geist (UI), Space Mono (numerics): four `.woff2` plus three `OFL-*.txt` under `renderer/assets/fonts/`, with the About credit rewritten in the same commit and never after — the licence texts and the sentence that claims them move together, in that order. |
| `57dc478` | **C4, every font-metric model re-pinned from live measurement.** |

Gate green throughout `[verified: run 2026-08-23 — 1879 vitest across 39 files,
85 swift, both typecheck legs clean]`. **Three sentinels** — `packages/engine`,
`packages/cli`, `packages/scanner` — byte-identical to the pre-pass baseline
`3626b52` by zero-diff check rather than by absence of an agent (ruling P5).

**Two things a newcomer has to know about this pass specifically:**

1. **The light block is an ENFORCED byte-mirror now, not a described one.**
   `tokens.css`'s `:root[data-theme='light']` block is still the inert
   colours-only mirror it always was (ruling P2 — a true warm-light palette is a
   separate design pass), but its mirror claim used to be prose. It is a
   byte-equality assertion as of C1 (ruling P12). **And the block had really
   drifted**: its `--line-*-contrast` carried a different colour *and* different
   alphas from the dark block's — a pre-existing defect found by the pass's spike
   and fixed in the same commit (ruling P8). Those three divergences then served
   as the assertion's own control, which is the one thing that separates a gate
   from a green test (Gotcha 17). A value added to one block and not the other
   now goes red, and that is the whole point — the block claims to be a mirror,
   so it became one.
2. ⚠️ **The font-metric models were GREEN BUT WRONG for exactly one commit, by
   design, and the record says so rather than hiding the seam.** `MONO_ADVANCE_PX
   = 6.6226` modelled SF Mono at 11px; Space Mono is a constant **+1.65%** wider
   at **6.7320**. Those models are **constants in the test files, not
   measurements of a live glyph**, so **C3 shipped the faces with every metric
   model still describing the retired ones and the gate stayed green** — a
   textbook Gotcha 17, foreseen in the brief
   and closed by C4 rather than left for somebody to find. C4's two instruments
   (headless Chrome over the vendored woff2, and the built app over CDP with
   `document.fonts` confirmed loaded) agreed to the last bit of the double at
   different `dpr`, which is what makes them a CSS-pixel measurement rather than
   a device-pixel one (Gotcha 21). **If you swap a face, the models do not
   follow it and the suite will not tell you.**

⚠️⚠️ **NOTHING IN THIS PASS HAS BEEN SEEN ON A DISPLAY.** Every appearance claim
in it is `[verified: run]`, `[verified: source]` or arithmetic. **Launch QA has
not happened, and on the styling passes in this repository it has never once come
back empty** — the mock-gap pass shipped believing it was done and QA returned
seven findings. `docs/tasks.md` carries it as an item, along with the pass's own
three open items.

**Open before selling** (detail in AGENTS.md Status):

1. Launch the signed app from `/Applications` with dev TCC grants revoked —
   the folder-permission prompts and the Full Disk Access flow have never run
   under the app's own identity. Permission behaviour in dev runs proves
   nothing (a lesson inherited from a sibling app and re-verified here).
2. The VoiceOver human pass — script at the end of `docs/accessibility.md`.
   **It is fourteen steps now**: the treemap added a toolbar and a keyboard
   that reaches the map as well as the tree, and the fidelity wave added the
   rail's two verbs as their own step.
3. ✅ **The mascot art and the real app icon LANDED 2026-08-21.**
   `packages/app/build/icon.icns` is the DriveShark mascot on the
   brand-gradient tile (violet `#8B6FF0` to teal `#4FD1C5`), all ten sizes;
   the geometric placeholder is retired and the ship gate refuses its digest.
   **Still open in this item**: the landing page (clone `castgorilla-landing`,
   recolor `theme.ts`, first gradient stop = the in-app accent — ⚠️ **now
   violet `#8B6FF0`, not the cyan `#3da8c9` v0.1.0 shipped**), then the
   Gumroad product.
4. Smaller recorded known-opens: the About app-menu item (main process menu +
   one EVT push; the version chip is the interim trigger) and the assertive
   deletion announcement (a politeness flip on a shared region, mitigated by a
   focusable outcome target).
   - ✅ **Per-arc keyboard highlight is CLOSED on the treemap.** It needed a
     `nodeId → cell` map and a fallback in the overlay, and both landed; the
     synthetic half closes by construction, since a synthetic tile carries
     `-1` on the wire by the capability rule and is reachable in the tree.
   - ⚠️ **`expandSmaller`'s UI gesture was closed BY GEOMETRY and the closure
     is REVERSED.** The re-root it rested on retired with the design review —
     a fold click locks the rail instead of moving the map — so the folded
     children are no longer freed by anybody clicking anything. See the trap
     below; the deferred rail-children item is what would close it properly.
   - ⚠️ **New, from the redesign**: ⌥⌫ resolves to `uncollect` and nothing
     dispatches it, the map's dim levels are unreachable by
     `prefers-contrast`, and the multi-select has no keyboard gesture. All
     three are in `docs/accessibility.md`'s Known-open.

### The Kind-removal pass — 2026-08-23, `redesign/suite-style`

**The Kind colour mode is gone, by user decision: "I don't like the Kind feature
— remove it."** The mode was itself an amendment over a v1 non-goal (AGENTS.md's
2026-08-16 note admitting a Kind mode and a name filter past "no file-type
breakdowns"), so removing it **restores** that non-goal; the name filter stays.
With one mode left there is no mode switch, so the segmented control, the `1`/`2`
keys and `colourMode` as state, pref and wire field all go with it. **The product
has no colour modes at all** — the map is coloured by branch ordinal, full stop.
The rulings **K1-K7** and the boundary map are in
`docs/briefs/kind-removal-context.md`.

⚠️ **RESTORATION, because the removal is shaped for it.** The last commit
containing Kind, complete and tested, is **`8608c6d`, tagged `kind-mode-final`**
(gate there: 1896 vitest across 39 files, 85 swift). **The removal is ONE atomic
commit — the direct child of that tag** — titled with `remove the Kind colour
mode`, and engine, wire, renderer, toolbar, keymap, prefs, tokens, tests and docs
all move in it so the undo is mechanical: **`git revert` that commit, or branch
from the tag.** A revert does not re-merge later code overlapping the reverted
regions, and the contrast and ink sweeps must be re-measured because the Kind
fills re-enter them.

⚠️⚠️ **THE INTERESTING PART IS WHAT COULD HAVE GONE WITH IT SILENTLY, AND IT IS
THE TRAP TO CARRY FORWARD.** Deletion safety and Kind colouring read **one rule
table** — `classIndexOf` over `EXTENSION_CLASS` + `SPECIAL_DIR_CLASS` in
`packages/engine/src/layout/kind.ts` — feeding both `regenerates()`, the confirm
sheet's "comes back on its own" chip, and `computeKindIndex`, the colour mode. So
a file that looks like a colour feature is half a data-safety surface (K2: the
table, `classIndexOf`, `regenerates()` and `classifyName` stay). **And the
inspector's `regenerates` BADGE did not use the rule at all** — it read
`CellWire.kindClass` off the wire, so deleting the wire field blind would have
killed a risk annotation and its spoken announcement **with no red anywhere**,
because the badge/chip pairing test compares CSS token names only. K3 re-sources
it to the injected engine rule, with a new test proven by negative control.

**Two things stated in advance rather than found afterwards.** The
`packages/engine` sentinel is **deliberately broken once** by this commit (K6) —
the diff must be exactly the `kind.ts` surgery, the barrel and their tests;
`packages/scanner` and `packages/cli` stay sentinels and are zero-diff, since the
CLI never read Kind and the frozen `.dsks` never carried it. And **`--tm-smaller`
and `--tm-hatch-edge` keep their values** (K7), re-anchored off the retired
`--tm-kind-other` onto their own measured properties: fill legibility 3.65:1 and
edge findability 2.29:1, both on the canvas. No neutral moves.

`[verified: source — docs/briefs/kind-removal-context.md, K1-K7. The code state
is mid-flight as this is written; every claim here is the brief's ruling rather
than observed state, and nothing in the pass has been on a display.]`

## The architecture in one screen

npm-workspaces monorepo; the stack decision was Electron shell + native Swift
scanner sidecar (the suite's ffmpeg/calibre pattern), taken over the research
pack's pure-Swift plan to reuse the studio's proven Electron tooling while
keeping the native performance case.

```
packages/scanner   Swift. The walker (fixed thread pool, one lock per
                   directory), SoA arena, snapshot writer, and the
                   scan/stat/volumes/probe/bench/fixture subcommands.
                   ReferenceWalker is the correctness oracle. swift test.
                   UNTOUCHED on the treemap branch — if `swift test` ever
                   changes outcome there, scope was violated.
packages/engine    Pure TS. Snapshot reader (fd + page LRU — 8M nodes never
                   load), SQUARIFIED TREEMAP LAYOUT + FOLD, RECT HIT TEST,
                   ZOOM PAIRING, the DELETION-SAFETY RULE TABLE (was the
                   KIND CLASSIFIER; the colour half is gone, the
                   `regenerates()` half is a data-safety surface and
                   stays — see the Kind-removal pass), the provisional scan
                   layout, guardPath, byte formatting, the 200k-node mock —
                   plus the sunburst's layout/polar hit test/morph pairing,
                   alive until the cut. TWO entry points: '.' is pure (the
                   renderer imports it for the local hit test); './node'
                   holds fds and child processes (main + CLI only). The
                   split is load-bearing — see AGENTS.md Gotcha 7 for the
                   boot failure behind it.
packages/cli       driveshark <cmd>. `inspect` shares the app's reader — use
                   it to triage scanner-vs-format-vs-reader-vs-renderer in
                   seconds, before ever launching a window. `treemap` dumps
                   every cell, because a diff beats an argument.
packages/app       Electron. Main holds the tree; the renderer holds ONE
                   layout snapshot per zoom and hover NEVER crosses IPC
                   (the 120 Hz hover stream is the product). Renderer is
                   vanilla TS + Store + views — deliberately not React.
```

The two halves meet at two frozen contracts, and everything else follows
from them:

- `docs/snapshot-format.md` — the `.dsks` file: 32-byte BFS records, children
  contiguous and pre-sorted descending (the fold is a prefix scan with an
  O(1) tail), empty root name, the four-group manifest, `scanKind`.
- `docs/scanner-contract.md` — NDJSON on stdout / humans on stderr, the
  frozen message list, the promoted `volumes` and `stat` shapes, binary
  resolution with no PATH fallback, and the accounting semantics.

"Frozen" has a precise meaning here: values change only by an explicit
decision recorded in the changing commit. The history is full of orchestrator
rulings doing exactly that — grep the log for `docs:` commits to see the
pattern. Cross-language drift is caught by `protocol-lockstep.test.ts`
(65 constants asserted against `Protocol.swift`) and by
`app-scanner-lockstep.test.ts` (a real Swift-written `.dsks` opened by the
production TypeScript reader in the suite).

## How to work here

The short version of AGENTS.md's working agreement, because violating it has
already cost real incidents (each one is now a Gotcha):

- **The gate, before every commit**:
  `npx tsc -b && npm run typecheck -w packages/app && npx vitest run` plus
  `swift test --package-path packages/scanner`. Root `tsc -b` does NOT cover
  `packages/app` — the second leg is not optional.
- **Named-file pathspec commits, forward only.** Never `--amend` (Gotcha 1 —
  an amend once rewrote another agent's commit), never a directory pathspec
  (Gotcha 5 — one swept four other agents' files), and a commit that adds a
  reference must include the referent.
- **Five files are orchestrator-owned**: `renderer/{store,main,element-ids}.ts`
  and `renderer/views/{contracts,dom}.ts`. Propose diffs; do not edit.
- **Deletion safety is absolute**: `shell.trashItem` only, `fs.rm` is banned,
  and write-path testing happens against generated fixture trees
  (`driveshark-scan fixture make`) in temp dirs — never a real user file.
- Mark claims `[verified: run]` / `[verified: source]` / `[verified:
  launching]` / `[inferred]`. Keep falsified hypotheses in the record.
- Zero emoji in anything user-facing; U+26A0 as a comment callout is fine.

## Traps that will bite you specifically (the greatest hits)

The full list is AGENTS.md's Gotchas; these are the ones most likely to cost
a day if you skim:

- **Node cannot see `st_flags` on macOS at all** — a `chflags uchg` file
  looks deletable to `fs.lstat`. The scanner's `stat` subcommand is therefore
  load-bearing on the delete path, which refuses outright without it.
- **JSON-number inodes collide above 2^53, measurably** — `/bin/zsh` and
  `/bin/sh` parse to the same number through Node. Compare `inodeStr`.
- **`lstat` cannot see a firmlink and `st_dev` does not fire on the
  `/usr/share` family** — only `getattrlistbulk` on the parent carries the
  flag. Any lstat-based walk must consult `/usr/share/firmlinks`.
- **Notarization and `extraResources` both fail open** — the build exits 0
  and logs a warning while producing a broken artifact. Grep the log
  (`docs/DISTRIBUTION.md` has the three greps and their target counts).
- **A double hyphen in a plist comment above `</plist>` breaks codesign**
  with an AMFI parse error that `plutil -lint` passes. Guarded by
  `test/app-paths.test.ts`; BooksyBear's copy of that guard still has the
  bug this repo fixed — port it back when you are next in that repo.
- **`hoverId` and `focusId` are two cursors and must stay two** —
  `store.highlightId()` is the only place `hoverId ?? focusId` may be
  written. The inspector text never animates; the hover path never
  allocates; hover never crosses IPC. These are the product.
- ⚠️ **NO COORDINATE CROSSES THE VIEW BOUNDARY, and the day it did cost the
  product its central promise.** The cells are laid out in `.tm-well`, which the
  treemap view builds inside `#chart` and which `components.css` insets by
  `--tm-well-pad` = 8px. `views/treemap.ts` used to hand `main.ts` a bound hit
  test (`hitTester()`), which left main holding a point in an unnamed space and
  converting it against `#chart` — so **hover resolved 8px down-and-right of the
  cursor for the whole branch**: hovering 4px inside a tile named its NEIGHBOUR
  while a click on the same pixel re-rooted to the tile actually under it. The
  comment two lines above the bug said the listeners were "attached to the
  chart's WELL", which is why it survived every audit of that block. The view
  owns the pointer listeners now and answers `pointerCell(): number` — **an
  index, not a point** — and `locate()` is the ONE place in the product that
  converts a client coordinate. A point-mapper was the smaller change and was
  rejected: it leaves main holding a coordinate in an unnamed space, and it
  leaves `pointerleave` on `#chart`, so the 8px pad would still count as "on the
  map". A sweep test now asserts exactly one renderer file does the conversion,
  **with no file exempt**.
- **A RESIZE crosses IPC and a hover does not, which is the one place the
  treemap breaks the sunburst's model.** A sunburst was laid out in a unit
  circle and scaled in the renderer, so a window drag never produced a new
  layout. **A treemap's fold threshold is in pixels**, so every resize is a
  genuinely different map and has to be re-requested from main. The view's
  `ResizeObserver` reports the well's interior through `onViewportChange`;
  **main owns the 150 ms debounce**, because a ResizeObserver fires per frame
  of a drag and each tick would lay out a whole volume over IPC. In between,
  the view stretches its current cells affinely, so the picture tracks the
  drag and the layout settles after. **And a resize CUTS rather than tweens** —
  it is not a navigation, and a 320 ms animation running against the user's own
  drag is worse than no animation.
- ⚠️ **"A bound on slivers, not a promise of none" is RETIRED for real tiles,
  and the replacement is a promise.** It was true while the only floors were on
  AREA: `minTilePx` is 3, the layout cuts before squarify has decided any
  proportions, and converting an area to a short edge through an assumed aspect
  ratio of 4 left a measured tail of tiles thinner than the floor. **No area
  floor can forbid a sliver** — raising the meaning floor from 2816 to 8100 made
  the worst aspect ratio *worse*, 4.9:1 → 15.8:1, which is what finally settled
  it. `SLIVER_MIN_PX = 40` now **guarantees the short edge of every drawn
  `kind: 'node'` tile**, by squarify → find the lowest offender → truncate the
  kept run as a prefix → rebuild the folds → re-squarify, bounded by
  `SLIVER_MAX_PASSES` (a bound on WORK; termination is structural, each pass
  being strictly shorter). Measured: worst aspect **15.8:1 → 4.5:1**, shortest
  short edge **22.21 → 53.57 px**, layout perf flat
  `[verified: run 2026-08-17]`. ⚠️ **The synthetic tiles are deliberately
  exempt**: a `'smaller'` or `'hidden'` tile can still be thin, because a fold is
  nobody's child and a hatch is not a name, so neither can be folded to fix it.
  ⚠️ **And the old engine test asserted the DEFECT** — it bounded the tail with
  `expect(shortest).toBeLessThan(40)`, written as a blow-up guard and read as a
  quality gate. It is now an assertion in the other direction.
  ⚠️⚠️ **THE EXEMPTION WAS THEN CHALLENGED BY LAUNCH QA, THE FIX WAS BUILT
  TWICE, AND IT WAS REFUSED. Read `docs/design.md` before rebuilding it.** The
  cost is real and measured — 21 GB across 973 items in sub-40px folds on the
  real volume, and 55 sub-40px folds holding 50.62 GB at a worst aspect of
  410,660:1 on the mock `[verified: run]` — but **a fold can only grow by taking
  a drawn tile**, so every version either inflates the fold with somebody else's
  bytes (breaking *area IS the bytes*) or mislabels a rectangle that is 96% one
  named file. Guarded against both, the rule fires **zero** times. What makes
  paying this defensible is ruling 9: `views/inspector.ts` walks `parentCell`
  with **no geometry test**, so a zero-area fold is still a rail row you can see,
  arrow to and hear spoken.
- ⚠️ **`expandSmaller`'s UI gesture was closed BY GEOMETRY and that ruling is
  RETIRED** (brief ruling 11, design review finding 4). It read: on a treemap
  clicking the fold zooms to its PARENT, where the same children get the whole
  viewport and most clear the floor. **The mechanism was real; what it cost was
  the gesture** — clicking a small grey rectangle lurches the whole map to the
  frame the reader is already inside. A fold click now **locks the rail** on the
  folder the fold hangs under (`actions.focus`) and does not move the map.
  ⚠️ **The honest cost: the rail then lists that parent's DRAWN children plus the
  fold's own row and does NOT enumerate what is inside the fold**, so the
  deferred rail-children item in `docs/tasks.md` is load-bearing on this
  gesture's usefulness. `expandSmaller` survives as a flag for the CLI's dump and
  for tests — it is never the hover path, because **the cell ceiling does not
  hold under it.**
- **The scanning map is provisional, non-interactive, and deliberately less
  than the spec drew.** The frozen scanner contract sends counters and
  per-top-level-directory subtotals — "a counter, never a tree" — and **no
  current path at all**. So the spec's fully live map and its `reading <path>`
  toolbar line are recorded divergences rather than unfinished work, and
  nothing on that screen is a number the app invented. Full interactivity
  arrives at `scan:ready`.
- **A rescan CUTS; only a zoom tweens into a new map.** The pairing is by
  ARENA INDEX, which is stable within one snapshot and meaningless across two.
  Tweening across a rescan would pair unrelated directories and animate one
  into another — and **that failure would not look like a bug, it would look
  like a transition**, asserting a relationship between two files that does not
  exist. `scanId` is the guard.
- ⚠️ **The hatched `hidden space` tile is SCAN-ROOT-ONLY, and four places
  asserted otherwise.** `hiddenBytesFor` opens `if (rootId !== view.rootIndex)
  return 0n` (and answers `0n` for a folder scan too) `[verified: source,
  packages/engine/src/layout/treemap.ts]`, so the tile is laid at the scan root
  and **vanishes on any zoom**. Three documents and `lib/fda-copy.ts` carried the
  opposite claim — "it is on the map whether or not the band is" — and it was
  load-bearing on a decision to suppress the Full Disk Access band. That decision
  was reversed: **the band is unconditional at every root** whenever there is a
  shortfall the user has not dismissed this session (brief ruling 12). ⚠️ **And
  even at the root the two are not interchangeable**: the tile is `fillText` on a
  canvas that ruling 9 gives one `role="img"` sentence and no per-tile AX
  elements, while the band is real DOM with a tab stop. **The redundancy at the
  scan root IS the design** — one surface for eyes, one for assistive technology.
  ⚠️ **And launch QA then justified that reversal a third way, which nobody had
  argued for**: at the shipped viewport the tile measures **76.9 x 250.9px**, so
  it takes `'rot-name'`, prints ONE line, and drew the words `hidden space` and
  nothing else — no size, no `{n} folders unreadable`, no `Grant access`
  `[verified: launching 2026-08-17]`. The premise that "the tile carries the
  story" was false in geometry as well as in scope. The label re-composes for the
  room it has now (`fitComposedName` drops whole clauses from the end rather than
  cutting one), but at that width the band is what actually carries the
  permission story.

## The docs map

| Read | For |
|---|---|
| `AGENTS.md` | working agreement, status, gotchas — canonical |
| `docs/briefs/treemap-context.md` | **the redesign's authoritative interpretation and its twelve rulings** |
| `docs/briefs/suite-style-context.md` | **the suite-style pass** — D1–D4, rulings P1–P13, and the §Derivations table every warm neutral was chosen against |
| `docs/snapshot-format.md`, `docs/scanner-contract.md` | the two frozen contracts |
| `docs/tasks.md` | acceptance criteria + the measured-results table |
| `docs/design.md` | tokens, the accent's three jobs, the firewall, copy voice, the v2 search boundary |
| `docs/accessibility.md` | keyboard map, two-cursors rule, the VoiceOver script |
| `docs/DISTRIBUTION.md` | the ship checklist that produced v0.1.0 |
| `docs/briefs/` | every agent brief, phase by phase — the build's paper trail |

## What the cut phase deleted

The additive era ended with one phase whose whole job was subtraction. Its brief
is `docs/briefs/treemap6-cut.md` and it ran **alone, after P5**, as one gated
commit per step with two orchestrator commits interleaved (the frozen five).
What went, so the record is a list rather than a hunt:

- **the views** — `views/chart.ts`, `views/chart-overlay.ts`, `lib/canvas.ts`
  and `renderer-chart.test.ts`. The sunburst view had already been
  **unregistered** by then: `main.ts` ran the treemap, and chart.ts survived
  only because two of its token readers were still imported.
- **the engine's polar half** — `layout/sunburst.ts`, `layout/hittest.ts`,
  `layout/hue.ts`, `layout/transition.ts`, their tests, and their section of the
  barrel. Modules and their exports went together, or `engine-boundaries` (which
  requires every module reachable) goes red.
- **the tokens** — the `--dv-*` and `--chart-*` families, `--dur-reroot`, the
  chart hub's rules, the four unreferenced `.woff2` files and `fonts.css`'s dead
  references. ⚠️ **`--dv-*` was not dead until the views went**: chart.ts read
  eleven of those tokens through `getComputedStyle`, which is why the styles
  could not go first. ⚠️⚠️ **The font half of this line is REVERSED as of
  `708e301` and the record stays because the reasoning does.** The cut left
  `fonts.css` as a tombstone — a file declaring nothing and carrying an argument,
  whose closing line was that a future phase wanting a brand face back had to
  answer its paragraph. User decision D1 answered it: four `.woff2` and three
  `OFL-*.txt` are vendored again, and **the answer is the header of `fonts.css`
  itself** rather than a deletion. It is a reversal of the DECISION and not of
  the REASONING — the tombstone's case was reliability, vendored same-origin
  files preserve that entirely, and `font-display: swap` makes every remaining
  failure degrade to exactly the state the tombstone shipped. **The tombstone's
  design is now this file's fallback behaviour**, which is why the system tails
  in each `tokens.css` stack are load-bearing rather than decorative and are
  pinned by test. `[verified: source — fonts.css header; four woff2 + three OFL
  texts in `renderer/assets/fonts/`]`
- **the wire** — `ArcWire`, `LayoutSnapshotWire`, `LayoutParams`, the
  `tree:layout` channel and its handler, preload entry and service method; and
  `Prefs.depth/minTilePx/colourMode` stopped being optional. (⚠️ `colourMode` was
  **dropped from `Prefs` entirely** on 2026-08-23 with the Kind mode; stale prefs
  files need no migration, because the strict allowlist already erases unknown
  keys on rewrite.) `rings` and
  `minSweepDeg` left in two steps rather than one, because the store's prefs
  literal is orchestrator-owned and a required-field change had to land on both
  sides in an order that compiles.
- **the inspector's bridge halves**, which were comment-marked "deleted at the
  cut", and every `state.layout` read behind them.

The point of the additive-then-cut strategy was that every commit kept the
four-leg gate green, so nothing was deleted early and the order above is not the
order it happened in. **If any of those names still turns up, it survived the
cut and is dead code** — the era's own markers, "until the cut" and "on death
row", find what a checklist misses.

## How it was built, briefly

Five phases in one day, orchestrated: an orchestrator session briefed
parallel Opus subagents on non-overlapping path scopes, reviewed every
report, ruled on every ambiguity (the rulings are in the frozen docs and the
commit history), and applied all frozen-file integration itself. Phase 0
scaffolded and froze the contracts; Phase 1 built the M0 harness, engine,
shell and tokens in parallel; Phase 2 built the product (walker, chart,
inspector, picker, real wiring); Phase 3 the feel and the deletion flow;
Phase 4 settings, accessibility, packaging, and the signed DMG. Agents found
and fixed their own bugs at every stage — the fuzz-caught parser trap, the
morph that never landed, the veil that was free, the phantom 22 TB wedge —
and the reports in the git history record what was wrong and why, not just
the fixes.

**The treemap redesign ran the same way**, from a spec produced outside this
repo which was written with no knowledge of the architecture. `docs/briefs/treemap-context.md` is its authoritative
interpretation and **wins where the two disagree** — every divergence there
says why. P1 landed the engine (squarified layout, kind classifier, rect hit
test, zoom pairing — ⚠️ **the classifier's COLOUR half was removed on 2026-08-23
and its `regenerates()` half kept, because deletion safety reads the same rule
table**), P2–P3 the wire, views and chrome, P4 the keys and the
confirm flow, P5 the settings, the provisional map and these documents, and
**P6 is the cut**. The scanner and the `.dsks` format are untouched throughout:
if `swift test` ever changes outcome on this branch, scope was violated.
