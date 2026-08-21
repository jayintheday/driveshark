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

## What this is

DriveShark is a macOS disk-space visualizer in the class of the paid
incumbents: pick a volume, scan it, explore a **zoomable treemap** with a
hover-driven inspector, stage things in a Collector, and delete to the Trash
behind a two-step confirm. Every pixel of the canvas is a file or a folder;
area is size, nesting is hierarchy, **clicking a tile makes it the new root**.
It is a sibling app alongside Cast Gorilla, and it inherits that family's DNA:
one accent with exactly three jobs, calm emoji-free copy, pay-once via Gumroad,
MIT source on GitHub, no telemetry, no subscriptions.
(⚠️ The suite's warm charcoal did NOT survive the redesign — the ramp is
near-neutral now, argued in `docs/design.md`.)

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
                   ZOOM PAIRING, KIND CLASSIFIER, the provisional scan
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
  could not go first.
- **the wire** — `ArcWire`, `LayoutSnapshotWire`, `LayoutParams`, the
  `tree:layout` channel and its handler, preload entry and service method; and
  `Prefs.depth/minTilePx/colourMode` stopped being optional. `rings` and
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
test, zoom pairing), P2–P3 the wire, views and chrome, P4 the keys and the
confirm flow, P5 the settings, the provisional map and these documents, and
**P6 is the cut**. The scanner and the `.dsks` format are untouched throughout:
if `swift test` ever changes outcome on this branch, scope was violated.
