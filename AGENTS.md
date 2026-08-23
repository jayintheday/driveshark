# DriveShark — working agreement

> New here? `docs/handoff.md` is the front door — the shipped state, the
> architecture in one screen, and the traps. Then read this file in full.
>
> Read this first. Then [`docs/scanner-contract.md`](docs/scanner-contract.md)
> and [`docs/snapshot-format.md`](docs/snapshot-format.md) before writing
> anything that touches the scanner, a snapshot, or the numbers on the chart.
> Both are frozen.

## What DriveShark is

A macOS disk-space visualizer. Pick a volume, and sweep the mouse across a
zoomable treemap to see what is eating it — the inspector follows the cursor, so
a whole volume can be explored without clicking. A sibling app alongside Cast
Gorilla. Pay once through Gumroad. MIT source is public; the official notarized
DMG is sold.

**Stack: an Electron shell over a native Swift scanner CLI sidecar.** The
scanner is spawned per scan and exits; nothing resident.

Two things it does that the paid incumbent does not, and they are the product
rather than features of it:

- **Honest accounting.** Allocated sizes rather than apparent ones, a visible
  `hidden space` residual rather than a silent shortfall, and a disclosed
  imprecision where APFS clones cannot be told apart.
- **Real accessibility.** A keyboard-navigable, VoiceOver-usable tree, against an
  incumbent whose main window exposes four accessibility elements in total.

**What we are not building** (v1): cloud provider accounts, Windows or Linux,
duplicate detection, file-type breakdowns, cleanup suggestions, search and
filter. Network volumes are allowed, not optimised, not promised.

> Amended on `redesign/treemap` (user decision, 2026-08-16): the treemap
> redesign supersedes two of those non-goals — a **Kind colour mode** (a
> file-class read of the same map, derived from names client-side; not a
> breakdown panel) and a **name filter** (⌘F dims non-matches; no search
> index). Age colouring stays out: the frozen snapshot carries no per-node
> dates, and adding them is a deliberate future format revision, not a side
> effect of this branch. See `docs/briefs/treemap-context.md`.

---

## Identity constants, never to move

| Constant | Value |
|---|---|
| appId | `co.driveshark.app` |
| productName | `DriveShark` |
| Minimum macOS | 14 |
| Architecture | arm64 only |
| Signing identity | supplied at build time via `CSC_NAME` |
| Keychain profile | `driveshark` |

**`co.driveshark.app` is the TCC identity.** Full Disk Access is granted by macOS
to that bundle identifier, so **changing it orphans the grant** — the user's
permission stays attached to an app that no longer exists, and the new one
appears unpermitted with no explanation and no way to notice what happened
except by looking in System Settings. It is not a string to tidy, prefix,
namespace or align with anything. It never changes.

**The signing identity is not committed.** `electron-builder.yml` carries no
`mac.identity`; official builds pass it in the environment as
`CSC_NAME="Intheday Ltd (29UYFH4USR)"`, and a contributor without that
certificate either lets electron-builder auto-discover their own or sets
`CSC_IDENTITY_AUTO_DISCOVERY=false` for an unsigned local build.

**The identity has two spellings and the tools disagree.** `CSC_NAME` (and
`mac.identity`, were it ever set) takes the **bare** qualifier
`Intheday Ltd (29UYFH4USR)`; raw `codesign` takes it **prefixed**,
`Developer ID Application: Intheday Ltd (29UYFH4USR)`. Each fails unhelpfully
when handed the other's form. Comment the inversion wherever both appear.

macOS 14 rather than the 13 in the research: the research targeted a
general-purpose open-source tool, and this one is arm64-only and can take the
newer floor.

---

## Distribution policy

Full protocol: [`docs/DISTRIBUTION.md`](docs/DISTRIBUTION.md). The short form,
which binds every agent:

- **DMGs go to Gumroad. Only Gumroad.** Never a GitHub Release asset, never
  public CI, never any channel that serves a signed build for free. Source is
  public (MIT); binaries are not.
- Tags for source milestones are fine, with **zero** release assets.
- **Notary credentials stay in the local keychain profile `driveshark`** (team
  `29UYFH4USR`). Never commit Apple IDs, app-specific passwords or API keys.
- **Never commit real volume names, absolute paths, or capacities tied to a
  person's disk.** Characteristics only — volume count, capacity band,
  filesystem, node count to an order of magnitude, whether Full Disk Access was
  granted. A scan result is a map of somebody's life. Specifics go in a
  gitignored `NOTES.local.md`; `*.dsks` is gitignored for the same reason.

---

## How we work

**All implementation code is written by Opus subagents.** The orchestrating
session is manager and reviewer only: it briefs agents, reviews diffs, runs
verification, and commits. It does not patch product code — one-line throwaway
diagnostics during live debugging are the only tolerated exception, disclosed
and cleaned up.

- Concurrent agents get **non-overlapping path scopes, stated in the brief**.
- **No `npm install` unless the brief allows it** — single install, single
  lockfile write. A lockfile written by two agents at once is a merge conflict
  in a generated file.
- Tests are vitest, named `<area>-*.test.ts` under `packages/*/test/`. The suite
  stays green.

### Marking claims

Every claim in a document, a commit message or a report carries how it is known:

| Mark | Means |
|---|---|
| `[verified: run]` | A command was run and this is its output |
| `[verified: source]` | Read in the source, quoted accurately |
| `[verified: launching]` | The app or binary was launched and observed |
| `[inferred]` | Reasoned, not checked |

**An inferred claim that reads like a verified one costs somebody a day.** This
matters more here than in a typical project: most of what DriveShark asserts is a
number about somebody's disk, and a number is exactly the kind of claim that
looks equally true whether it was measured or assumed.

### Emoji, ruled once

Zero emoji in anything user-facing: UI strings, error sentences, dialog copy,
log lines a user might be shown. That is the suite rule and it is absolute.
In **code comments and internal docs**, the warning sign (U+26A0) is permitted
as a callout marker — BooksyBear and Cast Gorilla both use it that way and this
repo inherits the convention. Nothing else. (Orchestrator ruling, end of
Phase 1, settling a conflict between the phase briefs' blanket "no emoji" and
the precedent files agents were told to port from.)

### The five orchestrator-owned files

Once they exist, these are **frozen to agents**:

```
packages/app/src/renderer/store.ts
packages/app/src/renderer/main.ts
packages/app/src/renderer/views/contracts.ts
packages/app/src/renderer/views/dom.ts
packages/app/src/renderer/element-ids.ts
```

They are the files every concurrent agent has a reason to touch, which makes
them the files where concurrent edits collide. **Agents propose changes to them
in their report; the orchestrator applies them.** A proposal that is clear about
what and why costs one round trip. A conflict in `store.ts` costs a phase.

### Committing

**Agents commit at sensible intervals to save progress.** A sensible interval is
a coherent unit of work that leaves the gate green — a module plus its tests, a
bug plus its regression test, a phase's scaffolding. Not every file save, and
not one enormous commit at the end.

Three conditions on every commit:

1. **The gate passes.** Never commit a red suite to save progress; branch or
   stash instead.
2. **Say what is unverified.** If a claim rests on something not yet run — a
   packaged build, a scan against real hardware — the message says so.
3. **Never commit** real volume names, absolute paths, personal disk contents,
   build output, `vendor/scanner/arm64/driveshark-scan`, `.dsks` files, or Apple
   credentials.

#### Concurrent agents must use pathspec-limited commits

`git add <my paths>` followed by a bare `git commit` **does not commit only your
paths. It commits the whole index** — including anything a concurrently running
agent has already staged. This was found the hard way in BooksyBear's Phase 2: an
agent scoped to the backend and CLI swept a styles agent's staged deletion of a
stylesheet into its own commit, having correctly `git add`ed only its own files.

So the commit itself carries the scope, not the `add`:

```bash
git commit -m "…" -- packages/engine packages/cli   # commits ONLY these paths
git add packages/engine && git commit               # commits whatever else is staged too
```

Note the argument order: `-m` comes **before** the `--` separator. Anything after
`--` is a pathspec, so `git commit -- <paths> -m "…"` makes git look for a file
called `-m`.

⚠️⚠️ **AND THE PATHSPEC FORM HAS ITS OWN DOOR, WHICH IS THIS ADVICE INVERTED. A
PATHSPEC COMMIT RECORDS THE WORKING TREE FOR THOSE PATHS, NOT THE INDEX.** So on
a file you have staged only PART of, `git commit -- <that file>` commits the
whole file as it currently sits on disk — including hunks you deliberately left
unstaged, and including another agent's unstaged edits if you share the file.
Found on the visual-target pass: an agent staged four `components.css` hunks
totalling 84 lines and the commit landed **293**, sweeping ten of a concurrent
agent's hunks in. Caught by `git show --stat`, recovered with
`git reset --mixed HEAD~1`.

**So the two forms are for two situations and neither is universally right:**

```bash
# every file you touch is wholly yours -> pathspec, as above
git commit -m "…" -- packages/engine packages/cli

# you share a file and staged only your hunks -> stage, ASSERT, then bare commit
git add -p styles/components.css
git diff --cached --name-only          # must list exactly your files, and no others
git commit -m "…"
```

**The invariant, either way: `git show --stat HEAD` immediately after, and read
the line count.** A scope leak is invisible in the diff you were reading, and it
is invisible in the `git add` you were careful about.

**Recovery, if it has already happened:** `git reset --soft HEAD~1`, then
recommit with the pathspec. That leaves the other agent's staging exactly as they
left it. Check with `git show --name-only HEAD` before moving on — **a scope leak
is invisible in the diff you were reading.**

`docs/briefs/` is orchestrator-owned. No agent commits into it, which means no
agent may use `docs/` as a pathspec — name the document files.

Pushing, tagging and releasing stay with the orchestrator.

---

## Data safety

**The user's real disk is never the deletion test subject.** DriveShark's whole
purpose is to point at large files and offer to remove them, so its write path is
its most dangerous surface, and it is the one a green test suite is least able to
vouch for.

- **Write paths are exercised only against generated fixture trees and `hdiutil`
  scratch images.** A scratch disk image is cheap, disposable, and gives real
  volume semantics — mount points, per-volume Trash, a real `st_dev` — which a
  temporary directory does not.
- **Deletion goes through `shell.trashItem` only.** It is recoverable, and it is
  what a macOS user expects when something disappears.
- **`fs.rm` is banned from the codebase.** Not discouraged — banned, and a grep
  test will enforce it once there is code to grep. There is no correct use of it
  in this product, and its presence anywhere means a future refactor can route a
  user's file into it.
- **Re-stat immediately before deleting.** A snapshot can be minutes old and the
  file may have moved, grown or gone. Deleting from a stale map is how a utility
  destroys the wrong thing.
- **Refuse and say why**: SIP paths, immutable flags, mount points, volume roots.
  A refusal the user can see beats one that silently does nothing.

---

## The gate

The gate as it will stand once every package has code:

```bash
npx tsc -b && npm run typecheck -w packages/app && npx vitest run
swift test --package-path packages/scanner
```

**Note the trap inherited from Cast Gorilla and BooksyBear: the root `tsc -b`
does NOT cover `packages/app`.** The app's tsconfig targets DOM plus a bundler
resolution mode, which cannot join a NodeNext project-references graph, so the
root graph covers engine and cli only. `tsc -b` therefore **reports success while
the app is entirely unchecked** — a green-looking gate that has not looked at
most of the product. The app leg is a separate command, permanently. The reason
is commented in `tsconfig.json` where somebody would otherwise tidy it away.

**Since the end of Phase 1 the full four-leg form above IS the gate** — the app
has source and a typecheck script, and the Swift package has 50 tests. Run all
four legs before every commit. `[verified: run 2026-08-16 — 372 vitest, 50
swift, both typecheck legs clean]` On `redesign/treemap` the suite has grown:
`[verified: run 2026-08-16 — 1279 vitest across 40 files, 85 swift]`, and
after the fidelity wave `[verified: run 2026-08-17 — 1262 vitest across 36
files, 85 swift, both typecheck legs clean]` (the file count fell with the
sunburst test cut, then the wave added its own), and after the mock-gap pass
`[verified: run 2026-08-17 — 1604 vitest across 38 files, 85 swift, both
typecheck legs clean]`. ⚠️ **That figure was taken with two agents still
in flight in `packages/app/src/renderer/**`** — it was 1597 at the docs pass's
own baseline and rose while it ran, so treat the file count as the stable half.
The launch-QA fixes' figure, taken on a quiet tree, was
`[verified: run 2026-08-17 — 1634 vitest across 38 files, 85 swift, both
typecheck legs clean]`. The current figure is the style-reference pass's, also on
a quiet tree with every agent home:
`[verified: run 2026-08-18 — 1699 vitest across 38 files, 85 swift, both
typecheck legs clean]`. The visual-target pass's figure, on a quiet
tree with every agent home and launch QA behind it:
`[verified: run 2026-08-18 — 1859 vitest across 39 files, 85 swift, both
typecheck legs clean]`. The current figure is the suite-style pass's
(branch `redesign/suite-style`), on a quiet tree with every agent home,
launch QA NOT yet run:
`[verified: run 2026-08-23 — 1879 vitest across 39 files, 85 swift, both
typecheck legs clean]`.

⚠️ **THERE ARE THREE SENTINEL LEGS NOW.** `packages/cli` joined `packages/engine`
and `packages/scanner` on the visual-target pass, and all three came out
byte-identical to the pre-pass baseline by zero-diff check. That the engine held
was an outcome rather than a plan: every engine change the pass considered was
refused on measurement — the rot-name threshold move is a no-op for `'node'` tiles
by `MEANING_FLOOR` arithmetic, and the fold-inflation fix is refused for the third
time on record.

⚠️ **THERE ARE TWO SENTINEL LEGS NOW, NOT ONE.** The Swift leg has always been one
— the scanner is untouched on this branch, so a changed Swift outcome means scope
was violated rather than that Swift work happened. **`packages/engine` joined it at
the style-reference pass**, and that was an outcome of measurement rather than a
scoping choice: every engine edit that pass expected was refused (see its section
above), so the engine's ledgers, ratchets, digests and perf medians must come out
byte-identical too. ⚠️ **`engine-treemap-perf` still flakes under four concurrent
gate runs** — before believing a perf red, re-run the file alone (Gotcha 10).

One machine fact: a fresh `node_modules` does not include the Electron binary
(the orchestrator's install ran with scripts off). If `npm run dev` fails to
find Electron, run `node node_modules/electron/install.js` — it writes only
inside `node_modules/electron/` and never touches the lockfile.

---

## Layout

| | |
|---|---|
| Scanner | `packages/scanner` — the Swift package producing `driveshark-scan`. One-shot: spawned per scan, writes a snapshot, exits. `Sources/DriveSharkCore/Protocol.swift` is half of the lockstep pair. |
| Engine | `packages/engine` — snapshot reader, sunburst layout, the fold, hit test, scanner process control. **Zero Electron, zero DOM.** Single-entry `exports` map, so the barrel rule is structural: a deep import does not resolve. |
| CLI | `packages/cli` — `driveshark`. **Use it first when debugging anything**: it drives the same engine the app does, so "works in the CLI, fails in the app" narrows to the Electron layer immediately. |
| App | `packages/app` — the Electron shell: picker, chart, inspector, collector. Carries the product version. |
| Scripts | `scripts/` — `build-scanner.sh` lands in Phase 1. |
| Vendored scanner | `vendor/scanner/arm64/` — tracked directory, ignored contents. The app's resolution order names this exact path, so it must exist in a fresh clone; the binary in it is a build product. |

| Document | |
|---|---|
| [`docs/snapshot-format.md`](docs/snapshot-format.md) | The `.dsks` byte layout. **Frozen.** |
| [`docs/scanner-contract.md`](docs/scanner-contract.md) | Process model, NDJSON protocol, binary resolution, exit codes. **Frozen.** |
| [`docs/design.md`](docs/design.md) | Colour, type, motion, the accent's three jobs. |
| [`docs/accessibility.md`](docs/accessibility.md) | Keyboard map, two cursors, the AX surface. |
| [`docs/tasks.md`](docs/tasks.md) | P0/P1/P2 with acceptance criteria. |
| [`docs/DISTRIBUTION.md`](docs/DISTRIBUTION.md) | Where builds go, and where they never go. |
| `docs/briefs/` | **Orchestrator-owned.** Agents read; nobody else writes. |

"Frozen" means a value changes only by an explicit decision recorded in the
commit that changes it — never as a side effect of implementation, and never
because the code turned out to be easier the other way. Both specs are written to
be buildable against without asking questions; if one is not, that is a defect in
the document and it is worth a round trip to fix.

---

## Status — 2026-08-16, SHIPPED (v0.1.0 signed, notarized, stapled)

**DriveShark-0.1.0-arm64.dmg exists, is signed, notarized (Accepted), stapled,
and passes the full verification set** `[verified: run — app + sidecar Authority
chains, codesign --verify --deep --strict, stapler validate, and the quarantine
simulation answering "accepted, source=Notarized Developer ID"]`. The build used
the `driveshark` keychain profile documented in docs/DISTRIBUTION.md; all three
fail-open greps were at their target values. The DMG is in
`packages/app/release/` (gitignored) — distribution is Gumroad-only per
docs/DISTRIBUTION.md, and nothing has been uploaded anywhere.

Feature-complete v1 behind it: scan, explore, morph, stage, confirm, trash,
settings, FDA panel, About, the accessibility surface — all verified against
real hardware or disposable fixtures; docs/tasks.md's Measured table holds
every number.

Still open, none blocking the artifact:
1. **Packaged-app TCC/FDA verification** — launch the signed app from
   /Applications with dev grants revoked; the folder-usage prompts and the
   FDA flow have never been exercised under the app's own identity.
2. **The M7 VoiceOver human pass** — the script is in docs/accessibility.md
   (fourteen steps since the fidelity wave added the rail's two verbs; the
   calm pass added actions to three steps, not steps, and the mock-gap pass
   added checks inside steps 5, 6 and 10 — the band's own SENTENCE and its
   independence from the root, the `hidden space` row's cause and the ⌘,
   pairing, and the permanently-present empty bin).
3. Recorded known-opens: the About app-menu item; the assertive-announcement
   politeness flip (mitigated by the focusable outcome target); port the
   AMFI-test fix back to BooksyBear. **Mascot art + the real app icon CLOSED
   2026-08-21** — `packages/app/build/icon.icns` is the mascot on the
   brand-gradient tile (violet `#8B6FF0` to teal `#4FD1C5`), all ten sizes, a
   committed artefact with no generator script; the geometric placeholder is
   retired and `ship-gumroad` gate f refuses its digest in a shipped bundle.
   One closed on `redesign/treemap`: the focusArc chart highlight
   (the map honours `highlightId` via a per-layout nodeId→cell index).
   ⚠️ **A second closure was REVERSED: the expandSmaller gesture.** It was
   ruled closed by geometry — clicking a fold re-rooted to its parent, where
   the px floor frees the folded children — and the design review retired that
   re-root (brief ruling 11), because a click that lurches the whole map to the
   frame the reader is already inside is not a gesture anybody repeats. A fold
   click now locks the rail instead, and **the rail does not enumerate what is
   inside a fold**, so the deferred rail-children item (tasks.md item 6) is
   load-bearing on it.

### The redesign branch — 2026-08-16/17, `redesign/treemap`

**The sunburst has been replaced by a zoomable treemap.** The plan, the five
user decisions, the rulings and the per-agent contracts live in
`docs/briefs/treemap-context.md`; docs/design.md, accessibility.md, tasks.md
and handoff.md carry the treemap-era revisions. The additive-then-cut
strategy completed: the sunburst is gone from engine, wire, renderer, styles,
tests and metadata. The first launch QA ran against the real startup volume
and its six findings are fixed or exonerated (docs/tasks.md item 4 has the
list; the shape of each mechanism is in the fix commits' messages).
One product-art item joined the known-opens at the time: **the placeholder
icon's motif was a sunburst**, drawn on the reasoning that the motif is the
product — so replacing the sunburst with the treemap was a design decision, not
a refactor, and it sat alongside the mascot/icon item. ⚠️ **Both are closed as
of 2026-08-21**: the real mascot icon landed on the brand-gradient tile, and
the placeholder and its generator script are gone from the tree.
Still open before this branch could ship: in-window numeric measures
(tasks.md "Still unmeasured"), the M7 VoiceOver human pass against the
fourteen-step script, and the packaged-app TCC/FDA verification inherited
from main.

**The fidelity wave — 2026-08-17.** The user compared the built UI against the
design project's `Treemap spec.dc.html` and found it far off the mock; a
Phase-0 launch baseline confirmed why (a flat single-hue slab at the volume
root, two stacked 44px chrome strips, a floating FDA card, a 12px size line in
the rail). Five concurrent Opus agents + orchestrator-applied frozen-file
changes closed the gaps (commits `7794f2b..1a91ec3` plus the docs commit):
one merged 44px bar with the volume name and underline mode tabs; the FDA
notice docked as `#status-banner`; Size-mode fills rank-stepped at the first
visible level with white-overlay nesting deeper; branch hue inherited across
zooms; selection edge + fitted checkmark chip; real label ellipsis; the rail
rebuilt to the spec's hierarchy (path → name → 30px size → badges → stats →
largest → actions) with subject retention (user decision D4) and a 200ms
hover-settle `tree:details` path fill; depth default 4 (owner:
`main/prefs.ts`; five other spellings pinned back to it by tests). Wave-2
launch QA re-verified every state against the real startup volume
`[verified: launching 2026-08-17]`. Gate at close:
`[verified: run 2026-08-17 — 1262 vitest across 36 files, 85 swift, both
typecheck legs clean]`. Deferred by decision, recorded in tasks.md:
`CellWire.isDir`, children for deepest-drawn tiles, keyboard-cursor path
fill, rail-vs-menu copy unification, the toolbar volume name's AT
announcement.

**The calm pass — 2026-08-17.** The user rejected the scanned view as "an
overwhelming series of squares"; the diagnosis (recorded in the plan and in
design.md) was that the spec's calm was a property of its sample data and its
density rules were never written down. Commits `ea1baa9..c5fa012` plus the
docs commit, by one engine + one wire + three renderer Opus agents with a
read-only spike first: the engine reads THROUGH dominant-child chains (≥90%
of basis, files never, conservation exact via the same tail subtraction —
"Users › alex" is one frame), a MEANING floor (2816 px²; 1408 at depth 1)
folds the unlabelable into prominent "1,204 smaller" tiles, and an area gate
makes depth a CAP ("up to N") — 682 → 130 cells at the shipped viewport,
engine perf improved 2.3×. Kind mode gained a ground (`--tm-kind-base`), an
alpha floor and half-strength nesting plates; the trail groups hoisted runs
and ⌘↑ skips them; the FDA band is session-dismissible. One-iteration
Phase-4 QA against the real volume needed ZERO constant tuning
`[verified: launching 2026-08-17]`. Consequences recorded, not hidden:
`minTilePx` is inert in-app (tripwire test pins it; ruling 7 reaffirmed in
the brief), ruling 5 amended (cap over area-automatic), all-grey interiors
accepted as texture. Gate at close: `[verified: run 2026-08-17 — 1347
vitest across 37 files, 85 swift, both typecheck legs clean]`.

**The design review pass — 2026-08-17.** The user put the calm pass's build
in front of the design agent, whose review (`Treemap design review.dc.html`
in the Claude Design project) found the engine right and the visual system
unfinished: eleven findings from four causes — nesting drawn as pale-on-pale
lightness, the dominant wrapper frame eating the canvas, folds drawn darker
than the canvas, and sizes shouting as loudly as names. All eleven
implemented by one spike + engine + wire + three renderer + docs Opus
agents (`e31d03b..1480231`). Headlines: **explosion** (a dominant ≥70%
directory's frame is not drawn — its children are promoted beside the root's
own, two folds, conservation exact per source parent); **stroke-and-gutter
nesting** (ramps 5×4 → 5×2, a 1px inset white-12% edge, 2px gutters);
**folds tinted into their branch** with a dot lattice, the dark hatch now
exclusively blocked space; **closed leaves** ("{n} items, none over {size}")
instead of headers over void; **five label modes** incl. rotated names, on
an 8100 px² floor; a **breadcrumb row**, segmented Size/Kind (D1 reversed by
user decision), `Detail: N levels`, the version chip gone, and a **visible
bin**. Two rounds of launch QA against the real volume
`[verified: launching 2026-08-17]` — round 1 caught 40–87px tiles drawing
unreadable stubs and round 2 confirmed the fix. Perf improved with the map:
layout median 0.448 → 0.168 ms. Gate at close: `[verified: run 2026-08-17 —
1518 vitest across 38 files, 85 swift, both typecheck legs clean]`.
Recorded costs, not hidden: the exploded wrapper has no tile (breadcrumb is
its only route), and the fold click locks the rail rather than re-rooting,
which makes the deferred rail-children item load-bearing.

**The mock-gap pass — 2026-08-17.** The eleven design-review findings had all
landed and the build still did not look like the mock. **Four mechanisms, and
three of them are a finding whose LETTER landed and whose EFFECT did not** —
recorded because "we implemented it" and "it works" turned out to be different
claims four times in one pass. Sixteen commits (`fcc8bf7..c991224`) plus the
brief, by one engine + one wire + three renderer + one docs Opus agent with
orchestrator-applied frozen-file changes. (1) **The fold's composite ran the
wrong way**: a NEUTRAL over the parent rather than the parent over the canvas,
and since `--tm-smaller` is L\* 48.51 inside a family running 37.51–68.91, folds
**advanced out of three branches and receded into seven** — the defect's SIGN
depended on the branch, which is why it read as incoherent rather than wrong.
Now `compositeOver(parentFill, --tm-fold-alpha, --tm-canvas)`, darker by
construction; darkest fold `#382d6c` at **7.88×** the canvas, and the darkest
fill on the map turns out **not to be a fold at all** but Kind mode's
unclassified tile at `#2f323c`, 6.66×.
⚠️ **BOTH OF THOSE FIGURES ARE RAW RELATIVE-LUMINANCE RATIOS, NOT CONTRAST
RATIOS**, and they sit in a paragraph beside WCAG numbers that look identical in
form. On the same `#382d6c`/canvas pair, WCAG contrast is **1.61:1**
`[verified: run 2026-08-18]`. Two units, one paragraph, no labels — found by the
style-reference pass's spike. **Name the unit wherever either appears.** ⚠️ And
the second claim has since been overtaken: ruling 15 lightened the unclassified
tile, so the darkest fill on the map **is a fold again** — see
`docs/briefs/styleref-context.md`. (2) **The meaning floor gates AREA and
legibility is a function of the SHORT EDGE**: `SLIVER_MIN_PX = 40` guarantees
every drawn `'node'` tile's short edge by prefix truncation and re-squarify
(synthetics exempt — a fold is nobody's child), taking worst aspect **15.8:1 →
4.5:1** and the thinnest tile **22.21 → 53.57 px** with **layout perf flat**.
(3) **Tiles talked without saying anything** — the third line and the hoist
prefix now DROP rather than truncate, three lines under three rules. (4) **The
chrome's loudest element was a permission notice**: the FDA band is
**81.38 → 37.00px, one line**, with its own two-sentence copy, and
`.inspector__tree`'s `flex: 0 1 auto` is what actually pinned the rail's action
row — deleting `margin-top: auto` was one of two mechanisms and removing one was
pixel-identical. Also: the band is **unconditional at every root** (ruling 12,
user decision, after a reversal — `hiddenBytesFor` makes the hidden tile
scan-root-only, so the premise for suppressing it was false); the hidden tile
and the `hidden space` row now name their cause; depth default back to **3** in
all six spellings; `--traffic-light-inset` 78 → 92; the toolbar's auto margin to
`.toolbar__filter`; the bin permanent as `Bin · empty`. `minTilePx` did **not**
wake up (still 31 cells both ends; ruling 7 stands), and two "strictly fewer"
monotonicity claims were corrected to **weakly** monotone.
At close, nothing in the pass had been seen on a display and every appearance
claim was `[verified: run]`, `[verified: source]` or arithmetic. Gate at close:
`[verified: run 2026-08-17 — 1604 vitest across 38 files, 85 swift, both
typecheck legs clean]`, taken with two renderer agents still in flight.
**That launch has now happened — see the next section, which supersedes it.**

**Launch QA against the mock-gap build — 2026-08-17.** The build was run against
the real startup volume (order 10⁷ nodes, Full Disk Access **denied**) and
**seven defects came back** `[verified: launching 2026-08-17]`. **Six are fixed**
(`e96c35c`, `8fdc597`, `e29b2aa`, `4add948`, `1ab10f7`, `cecf660`, `14c4d2b`);
the seventh was built twice and **refused**, and the refusal is the more useful
record of the two.

1. **Hover resolved 8px down-and-right of the cursor.** Hovering 4px inside a
   tile named its NEIGHBOUR while a click on the same pixel re-rooted to the tile
   under it — click and hover disagreeing at one pixel, for the whole branch, on
   the promise the product is built around. **The cause was an API shape, not
   arithmetic.** `hitTester()` handed `main.ts` a bound hit test, so main held a
   coordinate in an unnamed space and converted it against `#chart` — while the
   cells are laid out in `.tm-well`, `--tm-well-pad` = 8px inside it. The view
   owns the pointer listeners now and answers `pointerCell(): number`, so **no
   coordinate crosses the boundary at all**; press and hover end in the same
   `pressableCell`. A sweep test asserts exactly one renderer file turns a client
   point into an element's, and `main.ts` has left its EXEMPT set — it was the
   one file the bug could ship in, and the only test that would have caught it
   was the one that did not look at it (gotcha 17).
2. **The zoomed root's own fold drew as a 426x468 px flat grey slab**, about a
   third of the canvas, inside a teal branch. A fold takes its hue from its
   parent TILE's fill and `cells[0]` is never painted, so a depth-1 fold falls
   back to its own `branch` — and the layout root's tail carried `-1` at every
   root. That is right at the **scan** root (a volume's tail belongs to no
   branch, and `--tm-smaller`'s whole derivation is a claim about that one tile)
   and wrong everywhere else: the user zoomed by clicking a tile, that tile has a
   hue, and its remainder belongs to it. `ownTailOrdinal` now hands it the branch
   the zoom inherited and **`-1` survives at the scan root alone**; the
   explosion's second fold is the same tile and moves with it.
3. **The exploded root printed one folder's bytes under another folder's name**,
   on two surfaces, and one of them absurdly. The crumb row read
   `explodedSizeBytes ?? rootSizeBytes` and so published **"78% of {volume}"** —
   the volume asserted to be 78% of itself — while nothing else on that row is
   about the promoted folder (the trail ends on the map's root, `aria-current` is
   on it, and the exploded folder has no crumb and no tile anywhere in the
   window). The rail's 30px headline was the exploded child's bytes over a list
   that conserves to the map's root, so the heading and its own list did not add
   up. **`docs/design.md` already forbade computing percent-of-map from that
   pair and two surfaces did it anyway**, which is why the fix is structural:
   `MapFacts` no longer **declares** `explodedSizeBytes` — the forbidden pair
   cannot be joined by a hand that only holds one of them — and the rail prints
   the list's basis as a second explicit claim rather than correcting the first
   (making the headline the map's total would put it over an `Add to bin` button
   that stages the smaller figure). **And the refusal was extended from
   arithmetic to identity**: `bytes >= total` refuses a share of a thing against
   itself only while the two are exactly equal, so a residual recomputed one byte
   low printed `>99% of {volume}` — the same falsehood clamped into looking
   sensible. `scan.rootId === map.rootId` is asked first now.
4. **The rail's stats line wraps at 44 characters, and the design mock's own line
   is 44.** It carries `.num`, so it is set in `--font-num` — MONOSPACE — at
   `--fs-xs`, which makes the rail's 287px a hard budget of about 43 characters.
   The panel repaints on every mouse-move and the block sits ABOVE the tree, so
   17.59 → 35.19px moved every row under the cursor by more than a full
   `--inspector-row-h`, in a panel whose buttons stage things for deletion. Two
   lines are floored. `.inspector__badges` was a second jump of the same kind
   (0 → 17.59px, fired by `cache` folders and by hidden space) and is floored
   too — ⚠️ **a `min-height` is inert on a container whose `hidden` computes to
   `display: none`**, which is why the TS half stopped toggling the container's
   `hidden` and only the badges keep their own.
5. **The hidden-space tile is 76.9 x 250.9px at the shipped viewport** — under
   `LABEL_MIN_WIDTH`, over `LABEL_MIN_HEIGHT_ROT` — so it takes `'rot-name'`,
   prints ONE line, and drew the words `hidden space` and nothing else: no size,
   no `{n} folders unreadable`, no `Grant access`. Its label is composed copy
   rather than a user's file name, so `fitComposedName` now re-composes it for
   the room it has, printing the longest form that fits and dropping whole
   clauses from the end in the tile's own row order. ⚠️ **This retrospectively
   justifies ruling 12**: the decision to keep the FDA band unconditional was
   taken partly on the premise that the tile carries the story, and at the
   shipped viewport the tile could not.
6. **A fold name middle-elided to `108 …ems`.** A middle elision keeps a file
   name's extension and keeps nothing at all from a sentence; composed copy
   truncates from the front now, and a context-bearing fold gets `foldTitle`
   before it cuts.

**What launch QA did NOT cover**, and none of it moved: the hatched tile's click
through to System Settings was judged **too intrusive to exercise**; the
packaged-app TCC/FDA verification still needs the signed app in `/Applications`
under revoked dev grants; and the M7 VoiceOver human pass has still never
happened. ⚠️ The FDA band's own heights (81.38 → 37.00px) remain a **headless
measurement of the stylesheets**, not of the running app, and that measurement
**predates ruling 12's reversal** — it was taken of the band as then drawn, not
re-taken in the window with the band unconditional.

**The seventh finding was REFUSED, twice, and the argument is recorded so the
next pass does not rebuild it blind.** `SLIVER_MIN_PX` guarantees a short edge
for every drawn `'node'` tile and **exempts synthetic tiles** — a fold is
nobody's child. QA found **21 GB across 973 items** sitting in sub-40px folds on
the real volume; the engine's own all-kinds tripwire then measured, on the mock,
**55 sub-40px folds, 51 of them silent, holding 50.62 GB, worst aspect
410,660:1** against nodes' 0 and 7.2:1 `[verified: run]`. Both versions of the
fix were built and both were rejected:

- **A fold can only grow by taking a drawn tile.** So it either **inflates** —
  reaching a labelable size while carrying somebody else's bytes, which breaks
  *area IS the bytes*, the one claim this product cannot break — or, guarded so
  its area is genuinely its own, it **mislabels**: the existing geometry fixture
  hands a 7,100-byte fold a 162,900-byte file, leaving `3 smaller items` over a
  rectangle that is 96% one file, with `foldLargestNodeId` naming the tile the
  reader has just lost. Unguarded, an adversarial one-giant-child tree lets the
  loop eat a 10 TB tile and the map becomes one grey rectangle.
- **Guard against both and the rule fires ZERO times on the mock** — every kept
  tile clears the 8,100 px² meaning floor while a mute fold is under it by
  definition. **A rule nothing exercises is worse than no rule.**
- The reason is **structural, not a constant to tune**: a fold is handed the
  space left over once the level's real tiles are laid, and that space is thin
  *because* it is small. It must tile the remainder exactly, and a squarer block
  leaves an L-shape squarify cannot be handed.
- ⚠️ **The cost is real but smaller than it looked, and the brief commissioning
  the fix had this wrong.** "The bytes are not disclosed anywhere else" is true
  of the **canvas** only. `views/inspector.ts` builds the rail's rows by walking
  `parentCell` **with no geometry test at all**, so a `'smaller'` row contributes
  its `foldedCount` and its bytes whatever its rect came out as — a zero-area
  fold is still a row you can see, arrow to, and hear spoken.
  `[verified: source — inspector.ts:288, rect-hittest.ts:240,246]` **That is
  ruling 9 working as designed, and it is a property rather than an accident**:
  the inspector enumerates, the canvas is drawn to scale, and a remainder that is
  0.04% of its level is invisible on a scale drawing because it should be.
- **Zero-dimension cells therefore stay.** Both hit-test predicates open with
  `if (!(cell.w > 0) || !(cell.h > 0)) return false`, so they are unhittable —
  and they are exactly what carries the disclosure into the rail.
- ⚠️ **If it is ever revisited, `≥40px` is the wrong criterion.** Measured
  head-to-head, `labelMode(w, h) !== 'none'` beats it: a 40x60 fold is square and
  still mute, the 40px floor leaves 8 silent folds anyway, costs about twice the
  node tiles, and eats a top-level branch at the shipped viewport.

Gate after the six fixes: `[verified: run 2026-08-17 — 1634 vitest across 38
files, 85 swift, both typecheck legs clean]`.

### The style-reference pass — 2026-08-17/18, PAUSED AT CODE-COMPLETE

A fourth design artefact, **`Style reference.dc.html`**, landed in the Claude
Design project. Unlike the three before it, it is not a critique of a build: it is
a **token contract** — nine type steps, a five-hue palette, a spacing scale, chrome
dimensions, motion durations, four component recipes, and six assertions it
proposes for the gate. The rulings, the declines and the complete measured table
live in [`docs/briefs/styleref-context.md`](docs/briefs/styleref-context.md); the
per-agent scopes are in `styleref-agents.md`.

**Its most useful property was that a great deal of it was already true.** Its
five branch `fill` hexes are `--tm-branch-0..4` byte for byte, its fold and
nesting recipes are the shipped tokens exactly, and four of its chrome heights,
its easing and three of its four durations already matched. So the pass was a
**diff, not a rebuild** — and the framing that mattered was that **Gotcha 17
applies to a design document as much as to a test**: several of its "the current
build does X" complaints were stale, and each was checked against source before
anything moved.

⚠️ **THE DOCUMENT CONTRADICTED ITSELF THREE TIMES, AND ALL THREE WERE ONLY VISIBLE
BY MEASURING.**

1. **Its Kind palette re-proposed the two role-colour collisions ruling 8 exists
   to prevent** — the same two the *first* spec proposed, which is why the test
   constant is named `SPEC_COLLISIONS`. The hue MAPPING was adopted; the ΔE-nudged
   values were kept.
2. **Its `prefix-name-size` threshold of 88×48 cannot exist**: three lines need
   `6 + 14 + 18 + 12 = 50px` and `HEADER_HEIGHT_PREFIX` is 56. Refused on
   arithmetic.
3. ⚠️ **It specifies the tile size line at 62% alpha AND ≥3:1 contrast, and at
   pure-white ink 3:1 needs 0.726.** Two of its own numbers cannot both hold.

**The largest thing the pass found was not in the document at all.**
`LABEL_SECONDARY_ALPHA` **multiplies into the ink's own alpha**, so a light size
line was painting at `0.6 × 0.62 = 0.372` and **failed its 3:1 promise on every
fill in the palette**, worst 2.10:1 — for four passes, unmeasured. Fixing it by
alpha alone needs α ≈ 0.96, where the number is 97% as loud as the name. **The
name's contrast is the ceiling every other line sits under, so the ceiling moved**:
ink `0.6 → 1.00` with the crossover threshold `0.1371 → 0.1992` **in the same
commit** (split, `contrastText` picks the *worse* ink on every fill between the two
crossovers), and the alphas to 0.82 / 0.75. Audited over **627 surfaces**: worst
name `3.12 → 4.21:1`, worst size `2.10 → 3.37:1`, worst quiet `1.95 → 3.08:1`,
loudest number **0.82** of its own name. ⚠️ **"White at ≥60% alpha" was always a
FLOOR**, so pure white was inside the existing rule.

**Two sentinels rather than one, and that was an outcome rather than a plan.**
Every engine edit the pass expected was refused on measurement or arithmetic —
`TILE_PAD_D2: 10 → 8` buys **+2 cells** at a viewport needing a ~1968px window and
**zero** at any real window, against pushing silent fold bytes **50.62 → 71.89 GB**
— so `packages/engine` joined `packages/scanner`, and `formatBytes` turned out to
have nothing to fix at all.

⚠️ **`999_999 → "1.0 MB"` IS CORRECT ROUNDING AND THREE SEPARATE READINGS THOUGHT
IT WAS A DEFECT.** The spike reported it, the orchestrator transliterated `scale()`
from four lines below its `RAW_BYTES_BELOW` guard and produced a *second* false
conclusion, and the test file settled both in one look — the behaviour is commented
at the code and asserted with its reason. **A measurement can be real and the
conclusion built on it wrong, and the two look identical in a report.**

Five concurrent Opus agents plus a read-only measurement spike, with
`renderer-styles.test.ts` orchestrator-owned for the pass (all five had a table in
one 3,137-line file). **Four of the five refused something in their own brief**, and
every refusal was better argued than the instruction: the FDA band's reorder (the
reference's sentence asserts a count the band does not hold, and makes the exact
claim a test named `never attributes the whole shortfall to the permission`
exists to stop), the leaf hexes per-hue, `TILE_PAD_D2`, and all three role
colours. **The briefs carried at least nine errors between them**, every one found
by an agent measuring rather than reading.

Gate at the pause: `[verified: run 2026-08-18 — 1699 vitest across 38 files, 85
swift, both typecheck legs clean]`, on a quiet tree.

⚠️⚠️ **NOTHING IN THIS PASS HAS BEEN SEEN ON A DISPLAY.** Every appearance claim is
`[verified: run]`, `[verified: source]` or arithmetic. **Launch QA has not
happened**, and on this branch it has never once come back empty — the mock-gap
pass shipped believing it was done and QA returned seven findings. **Three of the
six gate assertions are also unfinished** (3, 4 and 5). Both are in
`docs/tasks.md`; neither is a defect, and both are the difference between
code-complete and done.

**The build-fixes pass — 2026-08-18.** A separate Claude Design artefact,
`Build fixes.dc.html`, annotated a screenshot of the build with 16 numbered
issues (text weights, corners, gutters, four elements it called "drawn
wrong," inspector/chrome spacing). Its own framing — "nothing here needs an
engine change" — turned out to be right, but its "as built" column was wrong
about roughly half its claims: tile radius, gutters, tile padding,
fill-per-depth, inspector row height/gap/radius, and the size-line alpha were
**already the shipped, tested values**, several deliberately re-derived past
the doc's own numbers (the alpha specifically — 0.82, not the doc's implied
0.62 — exists because 0.62 fails WCAG 3:1 on the worst fill; reverting it
would reopen a contrast failure the style-reference pass already found and
fixed). A read-only Phase-0 spike (one orchestrating pass driving the app
directly via `cliclick`/`osascript`/`screencapture`, plus three research
forks that — unplanned — converged on the same running dev instance,
giving real cross-validation) settled every one of the 16 items against
**live** behavior before any fix was written, catching two defects source-reading
alone had missed entirely: a fold caption still truncating mid-word
("108 small…") through a *different* code path than the one already fixed for
that bug class, and an ordinary two-link path prefix ("sample-community")
mid-word-eliding through a second, unrelated paint-time fit step that the
first fix never touched.

Two items needed real investigation rather than a restyle. **Item 9** (a fold
reading as flat, unbranded navy at an exploded root) turned out to be the
mock-gap pass's fix working exactly as designed — confirmed live on a real
double-explosion (`Users` → `alex`, both ≥70%) and checked with compositing
arithmetic, not just an eyeball: sampled `(54, 46, 104)` against a predicted
`(56, 45, 108)` from `compositeOver(#5B45B5, 0.55, canvas)`. The doc's
screenshot was stale. **Item 10** (a 160px hard minimum width for the
hidden-space tile, breaking area-proportionality) was investigated against
extending `SLIVER_MIN_PX`'s existing re-cut mechanism instead — mechanically
safe (no honesty violation like the fold-floor refusals already on record),
but it wouldn't have fixed the actual documented failure (a `LABEL_MIN_WIDTH`
problem, not a `SLIVER_MIN_PX` one) and had no guaranteed benefit. Declined;
`packages/engine` was not touched by this pass at all.

Four more items were confirmed-real asks that directly reversed a prior,
deliberately-argued ruling rather than a bug — Age colour mode (frozen
`.dsks` snapshot has no per-node mtime, `Prefs.colourMode` hard-typed to
exactly two members across four files independently), the inspector meta
line's %-of-volume clause (the accessibility surface's one fact a sighted
user gets from the canvas and a screen-reader listener otherwise can't), the
footnote/empty-space layout ("empty ground below a description is a
description that has ended," an explicit prior fix, not an accident), and the
bin's always-visible empty state (design review finding 11, a documented
first-use-UX fix). All four declined, by product decision, not by an
implementing agent's own call.

Three implementing agents (treemap labels/prefix/folds, inspector rail,
chrome) ran concurrently against non-overlapping files, each holding a scoped
slice of `components.css`/`renderer-styles.test.ts` and proving it with
`git add -p`/hunk-count checks rather than a blanket `git add`. **Three
separate refusals landed, each catching a wrong premise in its own brief**:
the FDA-band copy-reconciliation ask assumed the band read a countless
sentence it doesn't (it already states the byte magnitude; the tile's folder
count and the band's missing-bytes figure are different facts that provably
come apart when hardlink dedup leaves `deniedCount === 0` with `hiddenBytes >
0` — merging them is exactly what `renderer-fda-copy.test.ts`'s "never
attributes the whole shortfall to the permission" exists to stop, and was
already refused once, styleref ruling 35); the "Macintosh HD → disk" wording
tweak would have printed a false denominator after any zoom or folder-only
scan, since `rootName` is the *map* root, not the volume, and nothing gates
on `isVolumeScan`; and the FDA band's button was asked to go filled/primary
against `docs/design.md`'s own recorded argument for that exact button ("an
accent fill made a standing notice the brightest object on a screen made of
coloured rectangles") and `tokens.css`'s one-primary-per-view cap. A fourth,
smaller finding: the segmented Size/Kind control's "Kind reads as disabled"
complaint was real — not a selector mismatch, but a fill 1.157:1 against its
own ground, *below* `--line`, the app's most recessive border token; fixed by
giving the container the same fill-plus-hairline recipe its sibling
containers (`.toolbar__select`, `.toolbar__input`) already wear, not a new
token. A fifth, incidental catch: the row-bar-width change surfaced a live
`Float64Array`/`Int32Array` mismatch — a >4GB file overflows the `Int32Array`
neighbours and stores negative, producing a zero-width bar on the largest row
in a folder; now pinned by a test.

A fourth, final agent implemented the doc's own proposed closing gate
assertions (no map fill darker than the canvas, no font size outside the
nine-step scale) as pure test-file additions. No real violation surfaced, but
⚠️ **an existing pinned figure turned out to be scoped narrower than its own
claim**: `docs/briefs/styleref-context.md`'s "darkest fold `#382d6c` at
7.88×" (also quoted in this file, mock-gap pass section, above) is the worst
case *of the fills that test's `everyFill()` sweeps* — the Size-mode
palette only. Swept against both palettes, the true darkest fold the map can
paint is `#2a2c34` at **5.27×**, one byte from `#2A2C33`, the flat
whole-branch fold-hue bug this exact gate exists to catch. The rule still
holds by a wide margin either way; nothing is broken. Left as a recorded
correction rather than an edit to the existing pin — narrowing that pin's own
claim is a decision, not a side effect of adding coverage.

`packages/engine` and `packages/scanner` are untouched, confirmed by a zero-diff
check against the pre-pass baseline, not just by absence of an engine agent.
Gate at close: `[verified: run 2026-08-18 — 1764 vitest across 38 files, 85
swift, both typecheck legs clean]`. ⚠️ **The Phase-0 diagnosis was
live-verified** (the app was driven directly, screenshots taken, several
defects confirmed on real, reproducing tiles) **but the fixes themselves have
not been** — every implementing agent's own appearance claims are
`[verified: source]` or arithmetic, not a re-screenshotted window. Launch QA
against the fixed build has not happened.

**The visual-target pass — 2026-08-18, AND IT ENDED WITH LAUNCH QA RATHER THAN
WITHOUT IT.** A fifth artefact, `Visual target.dc.html`, carried a **target render
at implementation scale** — 1600 x 1000, the same content as the build — plus 21
numbered pins. The triage, the rulings and the measured table are in
[`docs/briefs/visualtarget-context.md`](docs/briefs/visualtarget-context.md).
Twenty-three commits, eight Opus agents, `packages/engine`, `packages/scanner` and
`packages/cli` **byte-identical to the pre-pass baseline** by zero-diff check.

⚠️⚠️ **THE DOCUMENT WAS RIGHT ABOUT THE SCREEN AND WRONG ABOUT THE BUILD, AND
SEPARATING THOSE WAS THE WHOLE PASS.** Its "as built" column is measured in device
pixels off a 2x Retina screenshot (gotcha 21): **nine of its ten dimensional pins
were already at their target value**, and the reviews behind it were screenshotted
at a persisted `depth: 2` against a shipped default of 3, which manufactured three
more. So the rule was **target wins, measure first** — every pin re-measured
against the running app over CDP before anything moved, and every "already
correct" recorded with its measurement rather than silently skipped.

**What the pins actually were.** Real and fixed: the closed-leaf third line
(dropped ON WIDTH by `fitOrDrop`, not by geometry and not for want of wire data —
`--font-num` advances 6.6226 px/char and the sentence is 26–28 characters, so a
tile needed ~200px; a clause ladder took drawn third lines **2 → 12 of 13** at the
old map box and **5 → 37 of 37** at the mock's); the rail listing the map's DRAWN
cells rather than the subject's children (**the median rail showed zero rows** —
15 of 19 pointable tiles at 904x689, 41 of 55 at 1600x1000 — closed by a new
`tree:children` channel, `docs/tasks.md` item 6); the rot-name veto silencing
**221 folds over 40px** across 220 map boxes, now zero; `+108`; the bin's
placeholder buttons and its shouted `BIN`; the inspector headline **rendering at
`font-weight: normal`** because a `<p>` gets none from the UA and no rule declared
one — the largest string in the window that is not the map, in book weight, for
the whole branch. Refuted by measurement: pin 13 (no fill the map can paint is
darker than the canvas; the fold the document called a hole is at **7.88x** its
luminance). Refused with an argument: the Age segment, the FDA band as an inset
card (`--surface-1` on `--surface-0` is **1.092:1**, weaker than the fill pin 3
removed for being too weak, and it breaks four clauses of an assertion named "the
Full Disk Access band is a band, not a tray"), pin 5's `100% of disk`
(`volumeUsedBytes` is bytes in use, not capacity), and the 0.62 size-line alpha.

**The window now opens at `min(work area, MAP_TARGET + CHROME)`** floored at the
old fixed size, because the mocks are drawn at a **map box** and the product had
never been compared to them at one: 1240x860 gave 904x689, **39% of the mock's
area**. It opens 1512x949 here — map 1176x776, a 1.47x gain — and reaches the
mock's own 1600x1000 on a large display.

**Eight agents, and the briefs carried at least eleven errors between them —
every one found by an agent measuring rather than reading.** Two were mine and
material: I told the chrome agent the FDA band's button was the view's one filled
primary (it has none; the result view has zero), and I told two agents the
rot-name threshold change was a provable no-op (true for `'node'`, **false for
folds** — `SLIVER_MIN_PX` exempts synthetics, and 18 drawn folds sit in that
band). ⚠️ **I also quoted a commit hash I had not read back, and the agent
receiving it found it did not exist.**

⚠️ **AND THE PROJECT'S OWN SAFEGUARD FAILED TWICE, INSIDE THE FILES WRITTEN TO
ENFORCE IT.** A negative control on the new label census came back **green** — the
census was composing the label ladder itself, so it measured what the ladder
*would* say rather than what the canvas asks it (gotcha 17's first shape, in the
file policing gotcha 17). And "the geometric gate never fires" was asserted by
this file's brief, by an implementing agent, and by a passing test — then falsified
over a 406-box grid, where leaf tiles **48.0–49.1px tall** take `'name-size'` and
have no room for the third row, because the floor is 50 and the threshold is 48.
**None of them appears at any viewport anybody had named. Five named viewports are
not a sweep.**

**Launch QA ran, on the real startup volume, at defaults** `[verified: launching
2026-08-18 — 7,688,797 nodes, FDA denied, window 1512x949]`, **and it came back
with one finding, which this pass had introduced** (gotcha 23): the hidden-space
tile drew `34.9 GB` and `Grant access` and **no name**. Fixed at the painter, with
gate assertion 3's missing half written as the test, and re-verified on the volume.
Gate at close: `[verified: run 2026-08-18 — 1859 vitest across 39 files, 85 swift,
both typecheck legs clean]`, on a quiet tree.

⚠️ **Recorded and NOT fixed**, because `packages/engine` was a sentinel:
`CellWire.closedCount` is not the tile's own child count — `closeCell` is called
with `effective.childCount + skippedSiblings` where `effective` is the END of the
read-through chain — so a closed tile's "{n} items, none over {size}" counts a
different folder's children whenever its interior read through. **One tile prints
"18 items" over a folder with 13.** It surfaced only because something finally
asked the same question from a second source. `docs/tasks.md` item 19.

⚠️ **A correction to the launch-QA record above**: finding 5 said the hidden tile
"drew the words `hidden space` and nothing else" at 76.9 x 250.9. It drew
**nothing at all** — `labelModeForKind` vetoed the mode whole, and that veto landed
in `b79c150`, **after** the finding-5 fix in `4add948`, silently making the fix
unreachable at the exact rectangle it was built for. Also corrected: gotcha 18's
recorded open hole at `.inspector__percents` **does not exist** — `hidden` is never
written to that container, so its `min-height` always applies.

### The suite-style pass — 2026-08-23, `redesign/suite-style`, LAUNCH-QA'D

**DriveShark is restyled to the suite's design language.** The user's finding:
the app "feels too different stylistically" from BooksyBear, Cast Gorilla and
StreamMagpie. A four-repo survey located the difference precisely — **the
physics were already shared** (spacing, radii, shadows + ring-inset, washes,
motion, chrome, control heights, z-ladder, cream focus, selection grammar all
already suite values) and exactly three things diverged: cool-vs-warm colour
temperature, the missing three-voice type system, and minor recipe drift. The
violet accent + selection teal are NOT divergence — they are DriveShark's
hue-spaced suite identity and the icon's own gradient, and they did not move.
The decisions, the spike's calibrated derivation table, rulings P1–P13 and the
open items live in [`docs/briefs/suite-style-context.md`](docs/briefs/suite-style-context.md).

Four commits, three Opus agents plus a read-only measurement spike:

- **C1 `5fafae9`** — the hex flip, one commit by lockstep necessity:
  SPEC_SURFACES + the normative spec + tokens.css + the treemap.ts fallbacks +
  the chevron URI + main's backgroundColor, jointly staged. Warm surfaces
  `#1a1714/#1d1a16/#201d18/#262219/#2c2820`, cream ink, opaque warm hairlines
  (flattened over `--surface-2` — the ΔE instrument disqualified the other
  grounds), treemap neutrals by b*-negating mirror (branch/Kind hues
  byte-identical). Two assertion gaps closed in the same commit: the light
  block's mirror claim is now byte-equality-asserted (it caught three
  pre-existing `--line-*-contrast` divergences), and all three
  `-contrast` raised values are pinned (the kind-other one had gone stale at
  +27.59 L* against a +18.0 recipe when its resting half moved on 2026-08-18
  — one ruling, two silent divergences, both found by measuring).
- **C2 `20d95ab`** — the prose reconciliation: ~40 measured figures, five
  records that were wrong BEFORE the pass corrected with their own marks, the
  P3 focus argument installed verbatim (the ring is the one near-white thing
  now; ΔE 4.98 from the hover edge; the 2px offset and weight are
  load-bearing). One refusal recorded: the `--tm-bar-alpha` figures do not
  reproduce under reconstruction and were NOT re-measured (pass open-item 1).
- **C3 `708e301`** — the three suite voices return, reversing the fonts
  tombstone by ANSWERING its paragraph in fonts.css's header: vendored woff2
  sha256-equal to Cast Gorilla's, the three OFL texts verbatim from the
  google/fonts upstream in the same commit as the About credit (the
  compliance chain run forward), `--tracking-caps` back to 0.13em,
  `renderer-fda-copy`'s credits assertion inverted, the styles test's two
  font clauses inverted with both states observed.
- **C4 `57dc478`** — every font-metric model re-pinned from live measurement
  (two instruments, bit-identical at different dpr): mono 6.6226 → 6.7320
  px/char, the census RE-RUN never scaled (one cell of six moved), one
  assertion that would have gone red found in no ledger (`mono('213 items')`
  crossed 60px).

Gate at code-complete, quiet tree: `[verified: run 2026-08-23 — 1879 vitest
across 39 files, 85 swift, both typecheck legs clean]`. **Three sentinels
byte-identical** (`packages/engine`, `packages/scanner`, `packages/cli`,
zero-diff vs `3626b52`).

**Launch QA ran against the real startup volume at defaults** `[verified:
launching 2026-08-23 — order 10⁷ nodes, FDA denied, window 1512x949, driven
over CDP with screenshots]` **and came back with ZERO styling findings — the
first styling pass in this repository to do so.** Verified live: warm ground
at boot with no wrong-colour flash and all four faces reporting `loaded`;
the picker (Fredoka heading, Space Mono numerics, violet primary); the
provisional scan paint's warm hatch; the settled map (five branch hues,
branch-tinted and branchless-warm folds, the hidden-space tile carrying
name + size + unreadable-count + Grant access, the one-line FDA band); hover
edge on the tile under the cursor with the rail following (an apparent
offset turned out to be the provisional→final relayout between two
screenshots — checked before it was filed, unlike gotcha 11's precedent);
the rail's two-line stats floor (30px measured) and named-denominator
percent clauses; Kind mode's warm grounds with the segment state confirmed
by `aria-pressed` + computed fill rather than by eye (the screenshot caught
the 180ms transition); zoom with hoisted-run crumbs and hue inheritance.
**Two surfaces were NOT exercised live, recorded rather than hidden**: the
settings/confirm sheet + scrim (native-menu accelerator unreachable over
CDP; the deletion path deliberately not staged against the user's real
volume — covered by the token aliases' arithmetic), and `prefers-contrast:
more` (emulation does not take in this Electron; covered by the styles
test's re-point + pinned-raised-values assertions — no pass has ever
exercised it live). Open before merge: the pass's §Open items (the
bar-alpha instrument; P11's two re-openable rules); the standing pre-pass
opens (packaged TCC/FDA, the M7 VoiceOver pass) unchanged.

---

## Gotchas

This is where the traps go: the thing that failed silently, the plausible
hypothesis that turned out to be wrong, the configuration that fails open. Record
what was wrong **and why**, not just the fix — the next person needs to know
which explanations were already ruled out. BooksyBear's list runs to twelve
entries and is the most valuable page in that repository.

1. **Concurrent agents never `git commit --amend`. Commit forward, always.**
   Between your commit and your amend another agent can land theirs; HEAD has
   moved, and the amend rewrites THEIR commit — absorbing your files into it and,
   with `-m`, replacing their message. This happened in Phase 1: an engine amend
   rewrote the app agent's shell commit. Recovery: find the original in
   `git reflog`, `git reset --soft <original>`, recommit with a pathspec, verify
   with `git diff <original> HEAD` coming back empty. A scope leak is invisible
   in the diff you were reading; an amend is invisible even in the log.
2. **Vitest transpiles without typechecking, so a test's types are only as
   checked as some tsconfig makes them.** CLOSED in Phase 2: engine and cli
   gained `tsconfig.test.json` projects referenced from the root graph (the fix
   caught a real TS2352 on its first run), and `packages/app`'s own tsconfig
   has included `test/**` since Phase 1. A NEW package must copy the
   `tsconfig.test.json` pattern or its tests are silently unchecked.
3. **A corrupted attribute byte in `getattrlistbulk` output is a process trap,
   not a wrong answer**, if any field is narrowed through a fixed-width Int
   conversion. Found by the M0 fuzz test: `ATTR_CMN_OBJTYPE` read via `Int32()`
   trapped on one flipped byte. Parse raw unsigned widths; let validation refuse.
4. **APFS is normalization-insensitive but normalization-preserving.** Creating
   NFD `cafe` + combining accent beside NFC `café` fails EEXIST, and Swift
   `String` compares the two as equal. Byte-level assertions (`[UInt8]`) are the
   only honest comparison for file names; fixtures that need both spellings need
   two directories.
5. **A pathspec commit must cover everything the committed files reference, and
   a DIRECTORY pathspec is Gotcha 1 through a different door.** Both happened in
   Phase 2: a commit added a root tsconfig reference under an engine-only
   pathspec (green locally, broken in a fresh clone — the machine that would
   catch the omission is the one that already has the file), and a
   `renderer/lib/` directory pathspec swept four other agents' untracked files
   into one commit. Name the files; after committing, `git show --stat HEAD`.
6. **`lstat` cannot see a firmlink, and `st_dev` does not save you.** Path
   resolution follows the firmlink, so `lstat`/single-file `getattrlist` report
   the TARGET's flags; only `getattrlistbulk` on the parent carries
   `SF_FIRMLINK`. And `/usr/share/*` firmlinks share the target's inode AND
   device, so the st_dev backstop never fires either. The oracle double-counted
   `/usr/share/snmp` for two phases because of this; any lstat-based walk must
   consult `/usr/share/firmlinks`. Measured, Phase 2 (scanner report; the
   contract's Semantics section carries the full amendment).
7. **The renderer may import `@driveshark/engine` — the PURE entry only.**
   That is the design (the hover hit test runs in the page), not a violation.
   `@driveshark/engine/node` (fds, child processes) is main-and-CLI only: at
   Phase 2 integration the renderer's barrel import dragged `node:fs` into the
   browser bundle, Vite stubbed it, and a module-scope `join()` killed the
   whole renderer at boot. The split entry points and the engine's barrel test
   now make that failure a build error instead of a blank window.
8. **A gate leg that only a LATER agent can turn green is a brief defect, not
   an agent defect.** The treemap's P1 briefs forbade two parallel engine
   agents from touching the barrel, while `engine-boundaries` requires every
   module reachable from one — so both landed on a red test only the serial
   barrel agent could close. Both said so in capitals and committed anyway,
   which was right; the fix for next time is to pre-stub the barrel exports
   in the orchestrator's P0 commit (or scope the test), not to hold finished
   work hostage to a file nobody may edit.
9. **Concurrent agents' gates show transient reds in each other's in-flight
   files.** Protocol, settled on the treemap branch: verify every red is
   OUTSIDE your pathspec (`git diff --name-only` proves you did not cause
   it), state it in the commit message, and keep everything in YOUR scope
   green. A red inside your scope is still a red suite.
10. **`engine-treemap-perf` can flake under four concurrent gate runs** (it
   failed once under full parallel load and passes alone `[verified: run]`).
   A perf assertion is a claim about an unloaded machine; before believing a
   perf red, re-run the file alone.
11. **An outcome that crosses IPC is not observable in the DOM on the next
   line.** `collector:add` re-stats every staged path in main BEFORE it
   answers — the data-safety rule arriving one step early — which on a real
   volume is seconds. Launch-QA read the tray synchronously after a bare-⌫
   press, saw nothing, pressed ⌘⌫, and credited the second chord with the
   first one's work; a whole "defect" was filed against a correct key map.
   Two agents lost time to this. Wait on the observable outcome (poll the
   tray, or watch main's own log line), never on the keypress.
12. **A fallback map that mirrors a SPEC TABLE rather than the shipped tokens
   is a second source of truth that only fires where no test can see it.**
   The treemap view's no-stylesheet fallback ramp carried the spec's pre-nudge
   `#8B6FF0`/`#4FD1C5` — exactly `--accent`/`--selection`, the firewall break
   ruling 8 exists to prevent — for the whole branch, invisible because every
   CSS test measures the stylesheet and the fallback only fires without one.
   Found by the fidelity wave's map agent when the new fill scheme made the
   fallback's deep steps reachable at depth 1. Fallbacks copy the SHIPPED
   value, and a test must compare them against the tokens file as text.
13. **A CSS comment cannot contain `a*/b*`.** The `*/` closes the comment
   early, so the declarations below it become stray CSS — and the styles test
   surfaced that as a MISSING TOKEN, not as a parse error, which sends you
   hunting in the wrong file. Found writing up a ΔE derivation in
   `tokens.css` during the design review pass.
   ⚠️ **It fired a second time in the style-reference pass, from the other
   direction, and the cheap instrument is a DELIMITER COUNT.** A paragraph
   inserted into the *middle* of an existing comment block, ending with its own
   `*/`, closes the block early and turns everything below it into stray CSS —
   same symptom, no `a*/b*` anywhere. `tsc` cannot see it and the app still
   loads. Counting `/*` against `*/` found it in two lines (143 against 144)
   **before the commit**, where the styles test would have reported it as a
   missing token in the wrong file. **Run the count after any edit that inserts
   prose into an existing block**, which in `tokens.css` and `base.css` is most
   edits.
14. **The quantity you TEST must be the quantity you PROMISE — and it has now
   failed twice, in units and in dimension.**
   **(a) Units.** A floor tested on the layout SLOT is not a floor on the DRAWN
   tile: `pushDeflated` takes the gap out after the area test, so a tile drawn
   at 86×86 came from an 88×88 slot. A meaning floor of 88² therefore leaked
   tiles into the "too small to label" box the gate forbids; the correct
   constant is `(LABEL_MIN_WIDTH + TILE_GAP)²`. It is invisible because the tile
   is *nearly* right. `deflateInset`/`deflatedEdge`/`slotEdgeForDrawn` exist so a
   rule about drawn pixels can ask exactly, rather than a second copy of the gap
   arithmetic drifting.
   ⚠️ **(c) Identity, which is the cheapest of the three to write and the
   easiest to read past.** The breadcrumb refuses to state a share of a thing
   against itself, and it asked `bytes >= total` — **which refuses the
   ARITHMETIC and not the IDENTITY.** The two numbers are recomputed by
   different paths, so a residual landing one byte low is not equal, sails
   through, and prints `>99% of {volume}`: the same falsehood the guard exists
   to stop, clamped into looking sensible. Found by launch QA. The subject is
   asked first now (`scan.rootId === map.rootId`) and the numeric guard sits
   behind it. **A guard on a measurement of X is not a guard on X.**
   ⚠️ **(b) Dimension, and this one is worse because NO value fixes it.** A
   floor on AREA does not bound a SHORT EDGE. `MEANING_FLOOR = 8100` passes a
   22×358 tile: a child holding 0.7% of a 1600×1000 canvas is 11,200 px², 1.38×
   the floor, and whether squarify spends that on 89×90 or on 31×338 depends on
   where the row it closes happens to break. **Raising the floor made the worst
   aspect ratio WORSE — 4.9:1 → 15.8:1** — which is the measurement that proves
   the two quantities are independent. The fix cannot be a floor at all:
   `SLIVER_MIN_PX` measures the laid tile and re-cuts. **Before promising
   property P, check that the thing you are thresholding implies P; if it only
   correlates with P, a bigger threshold can move you further away.**
15. **The accessible name you wrote is not always the one that is used, and
   both ways of losing it fail SILENTLY.** The visible text is right there on
   screen while the screen reader says something else, so nothing looks wrong.
   **(a) Precedence.** An element carrying both a `<label>` and an `aria-label`
   takes the aria-label and ignores the label. Caught adding the visible
   "Detail:" label to the depth control; the element-contract test now asserts
   both halves.
   ⚠️ **(b) Prohibition, which is the one that catches you off-guard: some roles
   may not be named at all.** `<p>` computes to `role="paragraph"`, which is
   **name-prohibited**, so an `aria-label` on it is present, testable and
   ignored. Caught collapsing the rail's four stat paragraphs into one `·`-joined
   line, where the obvious implementation is one element with the dots in the
   text and an `aria-label` carrying a comma-joined spelling for the listener —
   which would have shipped a listener hearing middle dots. The separators are
   `aria-hidden` spans instead: published clauses, unpublished dots. **This repo
   has now hit the same family three times** — the third being `aria-label` on a
   bare `<div>` (`role="generic"`), which silenced the two volume-space rows for
   a whole phase. **Before putting an `aria-label` on anything, check what role
   the element computes to.**
16. **An occluded Electron window throttles rAF, so a CDP driver reading
   hover-driven DOM reads a FROZEN frame loop.** Wave-2 QA moved the pointer,
   read the rail, saw the previous subject, and spent two probes chasing a
   "stuck inspector" — the loop was fine; the window was behind the terminal,
   Chromium had throttled `requestAnimationFrame` to zero, and the only frames
   that ran were the ones `Page.captureScreenshot` forced. Force a frame (take
   a screenshot) before reading any hover-dependent DOM, or foreground the
   window. Cousin of Gotcha 11: both are "the read raced the mechanism", one
   across IPC, this one across the compositor.
17. ⚠️⚠️ **A GREEN TEST IS NOT EVIDENCE UNTIL YOU HAVE SEEN IT FAIL.** The
   mock-gap pass found **five** tests passing while checking nothing, in one
   pass, and that is more transferable than any constant it moved. **The suite
   was green, the eleven findings had all landed, and the build still did not
   look like the mock.** The five shapes, because each is a different door:
   - **The test models the product instead of measuring it.** The styles
     firewall sweep composited folds as `--tm-smaller` over the parent — the
     direction nothing paints — so it measured a colour the app never produces.
     A derived value in a test must be derived the way the code derives it.
   - **The assertion can never fire.** A `.status-banner` ordering check
     compared elements that never match the same selector: the docked notice is
     a **child** of that container, not a sibling — which is also the real reason
     a floating card rendered inside a docked band, while a CSS comment blamed
     cascade order. **A reset on a wrapper does not reach a card inside it**, and
     the styles test reported the symptom as a missing token.
   - **The tripwire asserts the DEFECT.** `expect(shortest).toBeLessThan(40)`
     was written as a blow-up guard and read as a quality gate, so it pinned the
     existence of the sliver and would have gone red the day the map improved.
   - **Nothing pins what a string actually prints.** No test read the FDA band's
     sentence, so reverting it to the 130-character refusal paragraph was a
     one-word edit that would have passed the suite **and** the fourteen-step
     human script — which checks the band's two button names and never its body.
   - **A fallback drifts where no test can see it** (Gotcha 12), and ⚠️ **that
     lesson had only ever been applied to the map it was learned on**: two more
     live drifts plus two plausible-but-wrong font stacks were sitting in the
     same file. The fix is an ENUMERATION of every fallback against `tokens.css`
     as text.
   - ⚠️⚠️ **THE INSTRUMENT NEVER LOOKED WHERE THE DEFECT WAS — a sixth shape,
     added by the launch QA that followed, and it cost two of the seven
     defects.** Both times the scope was written down and then read as coverage:
     - **An EXEMPT list is where the bug ships.** The sweep asserting that only
       one renderer file converts a client coordinate **exempted `main.ts`** —
       which is the file that had the 8px hover offset, for the whole branch, on
       the promise the product is built around. The only test that would have
       caught it was the only test not allowed to look at it.
     - **A measurement scoped to one kind reports that kind's number as the
       map's.** The sliver tripwires measured `'node'` tiles only, so the explode
       suite printed "worst aspect 4.5:1" while the map being drawn held a
       13,464:1 tile 0.02 px wide. Both suites measure EVERY kind now, as one-way
       ratchets — nothing asserts a thin fold EXISTS, which is the mistake
       recorded three bullets up.

     **The rule: an exemption or a filter in a test is a claim that the excluded
     region is covered by something else. Name that something else, or the
     exclusion is the blind spot.**

   **The practice, not just the warning: prove a new assertion by NEGATIVE
   CONTROL.** Break the thing on purpose, watch the test go red, put it back.
   The FDA copy pin was verified that way — swapping the call back turns it red
   `[verified: run]` — and it costs about a minute. **And write the negative
   half**: a band printing BOTH strings passes a positive-only assertion. Launch
   QA's fixes were held to it throughout: restoring `explodedSizeBytes ??` turns
   10 chrome tests red, deleting the identity refusal turns 1 red, and both new
   fold-hue assertions were confirmed failing against the old constant before
   they were kept `[verified: run]`.
18. **A `min-height` cannot floor a box that `hidden` stops generating**, and the
   inert half is in a different file from the half that looks finished. The
   rail's badge strip jumped 0 → 17.59px — exactly one line box — above a tree
   that repaints on every mouse-move, so acquiring a badge shifted every row
   under a moving pointer, in a panel whose buttons stage things for deletion.
   The CSS floor was written first and did nothing: `hidden` computes to
   `display: none`, and a box generating none has no height to floor. It took
   `views/inspector.ts` giving up the CONTAINER's `hidden` (the badges keep their
   own, so nothing extra joins the AX tree) before the rule had anything to act
   on. **Generalised: a rule conditioned on a box existing is inert against every
   mechanism that removes the box** — `display: none`, an unrendered branch, an
   empty container that collapses. Recorded and NOT fixed: the same hole sits one
   element down, where `.inspector__percents`'s two-line floor does not apply to
   a subject whose clauses are all suppressed. An exploded root always has at
   least one clause, so that door is shut today; the mechanism is not.
19. ⚠️⚠️ **A NEGATIVE CONTROL THAT FAILS TO MUTATE IS INDISTINGUISHABLE FROM A
   PASSING TEST, AND IT FAILS IN THE REASSURING DIRECTION.** Gotcha 17's practice
   is "break the thing on purpose, watch it go red, put it back" — and **the break
   itself can silently not happen**. Found in the style-reference pass while
   verifying a new floor assertion: the mutation used a `replace()` whose search
   string never matched, so the stylesheet was never modified, and the run came
   back **96/96 green** — exactly the answer the control was hoping for. Nothing
   distinguishes "the assertion is robust" from "the experiment did not run".
   **Assert the mutation before trusting its result**: count the occurrences and
   fail if the count is not what you expected, or diff the file. This is Gotcha
   17's own family arriving *inside the instrument built to detect it*, which is
   why it earns its own number.
20. **A spacing fix that turns a container into a flex column turns every child
   into a flex ITEM, and the default `flex-shrink: 1` beats a stated `height`.**
   The style-reference pass needed the inspector's rows 2px apart, and a flex
   column with a `gap` is the only spelling with no last-child case — the rows are
   a pool that toggles `hidden` on every mouse-move, so `:not(:last-child)` would
   have been wrong for whichever row happened to be last. But `.inspector__tree`
   is `flex: 0 1 auto` with `overflow-y: auto`, so on a folder with 200 children
   **the rows would have compressed toward their 16px line box instead of the list
   scrolling** — 16px rows on a tall subject, 26px on a short one. `tokens.css`
   already called `--inspector-row-h` "EXACT rather than a minimum", and **nothing
   enforced it while the container happened to be a block**. The fix is
   `flex-shrink: 0`. The lesson is that **a layout-mode change re-parents every
   child's sizing rules** — and this failure would have read as a deliberate
   density feature rather than as a bug, which is what makes it expensive to find
   later.

21. ⚠️⚠️ **A DESIGN DOCUMENT'S "AS BUILT" COLUMN CAN BE MEASURED IN DEVICE
   PIXELS, AND THE ERROR IS INVISIBLE BECAUSE THE RATIOS LOOK LIKE OPINIONS.**
   `Visual target.dc.html` said the toolbar was ≈96px (44.00), the status bar
   ≈60px (40.00), the breadcrumb ≈48px (34.00), the filter ≈460×44 (220×28), the
   canvas inset ≈16px (8.0), type "roughly 1.5× oversized" (the nine steps, byte
   for byte). Its source screenshots are `dpi 144` — Retina, 2×. **Nine of its ten
   dimensional pins were already at their target value**, and following it
   literally would have shrunk type already at spec and reverted a WCAG fix.
   Nothing in the document is dishonest; a screenshot measured in its own pixels
   just is twice the size. **Before acting on a design document's built column,
   measure ONE of its claims against the running app.** One is enough — the error
   is systematic, so the first check settles the whole column.
   ⚠️ **And the partner failure is worse, because it produces defects with no code
   behind them: a design review of a MIS-CONFIGURED build.** Every review on this
   branch was screenshotted with a persisted `depth: 2` against a shipped default
   of 3, so tiles that should have held children were drawn as leaves — which is
   the doc's "fills are one to two steps too light" (they were leaf hues), its
   "40% of the map is unused area", and its "the inspector's child list is
   missing". Three pins, one stale pref. **A design review states the
   configuration it was taken at, or it is a review of an unknown build.**
22. ⚠️⚠️ **A FOCUSED NATIVE CONTROL EATS A GLOBAL KEY, AND THE TEST THAT ASSERTS
   THE APP DECLINED IT IS GREEN.** `isFormField` answers true for `SELECT`, so
   `mapKey` returns `null` and the key is "left to the field" — which for a
   `<select>` means the platform's **type-ahead**. The Detail control's options
   are labelled `2 levels` … `6 levels`, so with it focused a bare `2` matched
   `2 levels`, fired a **trusted** `change`, and silently set the map to two
   levels and persisted it, while the key's documented meaning — *colour by kind*
   — never happened and nothing was announced. **That is how the depth in
   gotcha 21 got set**, and the forensic proof is the pref file: `depth: 2` beside
   `colourMode: "size"`, when a `2` reaching the key map would have written
   `"kind"`.
   `renderer-keymap.test.ts` asserted the decline and was green throughout: it is
   gotcha 17's sixth shape, where **the instrument asserts the app's INTENTION and
   nothing anywhere looks at what the platform then does**. ⚠️ `preventDefault()`
   alone does not fix it — `main.ts`'s document handler opens with
   `if (event.defaultPrevented) return;` — so the control has to dispatch the
   action itself. **Test the DEFAULT ACTION, not the mapper's return value.**
23. ⚠️ **THREE LABEL LINES FITTED INDEPENDENTLY MEANS THE LONGEST ONE LOSES, AND
   THE LONGEST ONE IS THE NAME.** Found by launch QA on a real volume, on the one
   tile that carries the product's honesty claim: the hidden-space tile drew
   `34.9 GB` and `Grant access` and **no name** — a number and an accent-coloured
   call to action on a hatched rectangle, with nothing saying what the bytes were.
   `hidden space` is 95.77px, `Grant access` 71.58px, `34.9 GB` 50.57px, so every
   interior between 50.57 and 95.77 printed subordinates and lost its subject.
   Introduced by the same pass, as the cost of making composed copy DROP rather
   than truncate. Over a 522-box grid the rule now silences **74 hidden tiles and
   248 folds** — three times the population the fix was commissioned for, and
   **zero nodes**, which is arithmetic rather than luck.
   The general rule, and it is gate assertion 3's missing half: **a tile must not
   print a line subordinate to a name it could not print.** The gate asserted that
   no tile reserves a row for a sentence it does not have; nobody had asserted the
   converse. ⚠️ The guard belongs at the PAINTER, not the fitter — only one of the
   two paint paths goes through `ensureLabel`, and a rule at the fitter would have
   exempted the provisional scan paint.

---

## Packaging

Nothing is proven. The sequence, and the three log greps that catch the two
build stages that **fail open**, are in
[`docs/DISTRIBUTION.md`](docs/DISTRIBUTION.md). The order there is load-bearing:
sign, then notarize, then staple — signing a stapled DMG invalidates the ticket,
producing a file that passes every local check and fails on a clean Mac.

Phase 1 replaces that skeleton with what actually happened, including whatever it
learns the hard way.

---

## Commands

| | |
|---|---|
| Gate (today) | `npx tsc -b && npx vitest run --passWithNoTests` |
| Gate (from Phase 1) | `npx tsc -b && npm run typecheck -w packages/app && npx vitest run` |
| Scanner tests | `swift test --package-path packages/scanner` (Phase 1) |
| Build | `npm run build` — the same `tsc -b` |
| Clean | `npm run clean` |
| Tests only | `npm test` / `npm run test:watch` |
| CLI | `node packages/cli/bin/driveshark.js --help` |
| Build the scanner | `scripts/build-scanner.sh --verify` (Phase 1) |
| Check the notary profile | `xcrun notarytool history --keychain-profile driveshark` |

Conventional commit prefixes (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`).
Focus the message on **why**, not what.
