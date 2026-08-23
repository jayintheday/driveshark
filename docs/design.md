# DriveShark — design

**Revised for the treemap era.** The decisions recorded here are settled and are
not re-litigated by implementation. The token file this document describes is
[`packages/app/src/renderer/styles/tokens.css`](../packages/app/src/renderer/styles/tokens.css),
and the values live there — this document is the argument, that file is the
vocabulary, and where they disagree the token file is wrong and gets fixed.
Anything still genuinely open is in [Still open](#still-open) at the foot, and
nowhere else.

⚠️ **The sunburst is being replaced by a zoomable treemap, and the visual
language went with it.** New surfaces, a near-neutral ramp, two system faces
instead of three webfonts, a violet accent, a second role colour for selection,
and a five-hue branch palette in a `--tm-*` family. The spec and its
authoritative interpretation are `docs/briefs/treemap-context.md`; every ruling
that binds this document is recorded below at the section it changes.

⚠️⚠️ **AND TWO OF THOSE FIVE HAVE SINCE BEEN REVERSED BY THE SUITE-STYLE PASS
(2026-08-23, `docs/briefs/suite-style-context.md`), WHICH IS WHY THE SENTENCE
ABOVE IS KEPT RATHER THAN REWRITTEN.** The near-neutral ramp went back to the
suite's warm charcoal (user decision D3) and the three webfonts came back
vendored (user decision D1). What did **not** move: the violet accent, the
selection teal (decision D2), and the ten `--tm-branch-*` plus six `--tm-kind-*`
hues, which are byte-identical before and after (decision D4). ⚠️ **The six
`--tm-kind-*` hues no longer exist** — the Kind colour mode was removed by user
decision on 2026-08-23 and the eight dark plus eight light `--tm-kind-*` rows went
with it, so the census this sentence takes is **ten `--tm-branch-*` and nothing
else**. Decision D4's freeze on the ten branch hues is untouched; the sentence is
kept whole because it is the suite-style pass's record of what that pass did and
not a claim about today's token file. See
[the Kind mode, removed](#the-kind-mode-removed-2026-08-23) for the removal record
and the restoration pointer. `[verified: source — kind-removal brief, K4/K7]` The pass's
finding was the user's: DriveShark "feels too different stylistically" from Cast
Gorilla, BooksyBear and StreamMagpie. **Every section below carries its own
supersession note at the argument that moved**, marked the way this repo marks
them — the retired reasoning stays, because the next person to have the cool-ramp
idea needs to know it was had and what beat it. ⚠️ **Nothing in that pass had
been seen on a display when this document was reconciled**; every appearance
claim below marked `[verified: run 2026-08-23]` is arithmetic over hex values or
a headless measurement, and launch QA is a phase of that pass rather than an
option (its ruling 6).

**The strategy is additive then cut, so two eras are alive at once.** The
`--dv-*` group is the sunburst's and still resolves; `views/chart.ts` reads
eleven of its tokens and is no longer registered, and the cut phase deletes both.
Where an argument here lost to the revision, the argument is kept with a one-line
"was, until the treemap era" note rather than deleted: the next person to have
the same idea needs to know it was had.

⚠️ **A DESIGN REVIEW OF THE SHIPPED BUILD (2026-08-17) REWROTE MOST OF THIS
DOCUMENT'S VISUAL SYSTEM, AND THE ELEVEN FINDINGS IT MADE ARE ALL APPROVED AND
ALL LANDED.** A design agent read a screenshot of the built app and found the
fill scheme illegible, half the drawn tiles silent, the fold drawn as a hole, and
the chrome under-serving the product. What changed, section by section below:
nesting moved off lightness onto a **stroke**, so the branch family is five hues
× **two** steps rather than five × four; a tile holding 70 percent or more of the
map **explodes** rather than framing everything real inside itself; the label
thresholds became **five modes** and the meaning floor rose to 8100; the fold
became a **tint of its own parent** with a dot lattice; the rail became one list
with proportional bars; and the chrome gained a breadcrumb row, a visible
`Detail:` label and a named bin. Two user decisions ride with it: **Age mode
stays deferred** (the frozen `.dsks` carries no dates, so the mode switch ships
Size and Kind and nothing else), and **the mode switch reverses to a segmented,
accent-filled control** — the fidelity wave's underline decision is reversed, and
the retired argument is kept in place at
[the accent's four jobs](#the-accent-has-exactly-four-jobs) rather than deleted.

⚠️⚠️ **BOTH OF THOSE DECISIONS ARE NOW MOOT, AND THE SENTENCE ABOVE IS KEPT
RATHER THAN REWRITTEN FOR THE SAME REASON EVERY OTHER RETIRED ARGUMENT IN THIS
FILE IS.** The Kind colour mode was **removed** by user decision on 2026-08-23,
and with only one mode left there is no mode switch: **the segmented control goes
entirely** (a one-segment control is noise), and with it the `1`/`2` keys and the
`colourMode` state, pref and wire field. Age was *deferred* and Kind is *removed*,
so the product has **no colour modes at all** — the map is coloured by branch
ordinal, full stop. The removal record, the restoration pointer and the one thing
that deliberately survives it (deletion safety) are at
[the Kind mode, removed](#the-kind-mode-removed-2026-08-23).
`[verified: source — kind-removal brief, K4]`

~~⚠️⚠️ **NOTHING IN THE MOCK-GAP PASS (2026-08-17) HAS BEEN SEEN ON A
DISPLAY.**~~ ⚠️⚠️ **IT HAS BEEN SEEN NOW, AND IT CAME BACK WITH SEVEN DEFECTS
AGAINST A GREEN SUITE — the most of any pass on this branch.** Launch QA ran
against the real startup volume with Full Disk Access **denied**
`[verified: launching 2026-08-17]`; `docs/tasks.md` item 4 carries the list, and
six of the seven are fixed. **Four of them are corrections to claims this
document made** and each is now recorded where the argument it overturned lives:
the fold hue at a zoomed root ([the fold tile](#the-fold-tile-is-tinted-into-its-parent-and-it-has-one-vocabulary)),
the percent-of-map prohibition that two surfaces broke anyway
([explosion](#explosion-a-tile-holding-four-fifths-of-the-volume-stops-being-the-map)),
the rail's stats line ([the inspector panel](#the-inspector-panel)), and the
hidden-space tile's label ([the band](#one-bar-at-the-top-one-at-the-foot-and-a-band-between)).
⚠️ **What the launch did NOT settle stays exactly where it was**: the heights
quoted for the band are still a browser measurement of the **stylesheets**, not
of the running app, and that measurement predates ruling 12's reversal; no pass
has run with `prefers-contrast: more` on; and no contrast figure here has been
checked against a rendered pixel.

⚠️ **The palette had been SEEN on a screen but not MEASURED on one, and
those are different claims.** Five launch QA passes — 2026-08-16 and four on
2026-08-17, all driver-driven against a real startup volume — have put every
`--tm-*` value in front of a person `[verified: launching 2026-08-17]`, and the
first of them is why the depth default this document now describes is not the one
it shipped with. **The fourth, the design review's own, ran twice**: round 1
found tiles between 40 and 87px wide drawing unreadable middle-elided stubs, and
round 2 confirmed them gone. **The fifth is the mock-gap build's**, above. **Every contrast and ΔE figure below is still
`[verified: run]`** — arithmetic over the hex values, run by the styles agent and
recorded at the token — and not one has been checked against a rendered pixel. A
palette can be numerically correct and still wrong on a screen, which is the half
the QA answered; it can also look right and measure badly, which is the half that
is still open. The sunburst-era figures that survive were measured against the
OLD well `#16130F` and are stale by revaluation; the token file says so at the
group rather than re-measuring a palette that is being deleted.

## Where DriveShark sits in the suite

The suite is four apps: Cast Gorilla (origin of the shared stylesheet),
BooksyBear (which copied it group for group), StreamMagpie (which inherited it),
and DriveShark. They share a house design DNA recorded in internal research, and
**since the suite-style pass DriveShark shares the visible half of it too**: the
warm canvas, the cream ink ramp, the cream-tinted hairlines and the three-voice
type system. The parts that bind here:

- ⚠️⚠️ **Warm canvases, never pure black — RETIRED at the treemap era and
  RESTORED at the suite-style pass, and both legs of that round trip are kept
  because each is somebody's next idea.** It is the house rule and Cast
  Gorilla's `#1a1714` is the direct precedent; `--surface-0` is `#1A1714` again,
  the canvas `#1D1A16`, and the hairlines are cream-alpha flattenings
  (`#322E25` / `#353128` / `#3C382F`) rather than the cool opaque greys.
  **The retired departure, stated so it is not re-derived:** the treemap's ramp
  was near-neutral (`#08090B` body, `#0E0F13` canvas) on the argument that a
  treemap fills every pixel of its canvas with saturated colour, so the ground is
  seen only as the 2px gaps between tiles — and a warm ground tints every one of
  those gaps while a neutral one disappears, which is what a gap is for. **That
  argument is true and it lost to a claim about a different surface**: a seam
  nobody can name loses to an app that reads as a different product from its
  three siblings. If the tinted seam ever becomes a real complaint the lever is
  the CHART's lift above `--surface-0` — the escape hatch the pass named and did
  not need — never the family. `[verified: source, tokens.css surfaces group;
  user decision D3, docs/briefs/suite-style-context.md]`
  ⚠️ **The hairlines stay OPAQUE, and that is now a decision that has outlived
  its own measurement** — see [the surface ramp](#the-surface-ramp-and-the-one-place-it-goes-up).
- **Soft shape language.** Generous, soft radii; diffuse low-opacity shadows; no
  hard offsets, no chunky outlines, no neo-brutalism anywhere. Idle borders trend
  toward invisible — strokes appear on selection and focus, not at rest. (Tiles
  are the exception the map forces: a 4px rectangle four pixels from its
  neighbour is not a card, so it gets its own tighter radius pair.)
- ⚠️⚠️ **Rounded, friendly typography — the FACE was retired and IS BACK.**
  Fredoka, Geist and Space Mono ship vendored again as of the suite-style pass
  (user decision D1), which is the suite's strongest visual identifier and the
  reason the type section below is three voices rather than two. Monospace is
  still reserved for technical truth: sizes, counts, percentages, version
  numbers. **The restraint the retired entry argued for is unchanged and was
  never about the face** — the display role stays deliberately small. See
  [Type](#type).
- ⚠️ **What is NOT foreignness and does not move: the violet accent `#8B6FF0`
  and the selection teal `#4FD1C5`.** The suite rule is one accent per app,
  hue-spaced from the siblings — coral for Cast Gorilla `#FF7A6B` and
  StreamMagpie `#E85D4C`, brass for BooksyBear `#C9924B` — and violet-to-teal is
  DriveShark's assigned identity and its shipped icon gradient (user decision
  D2). **So DriveShark's per-app identity is the accent pair and the treemap
  itself; everything neutral around them is the suite's.** That is the whole
  shape of the pass: the app was foreign in its temperature and its faces, and
  in nothing else.
- **Calm copy, cute brand.** UI copy is plain, calm, sentence-case and
  emoji-free. The playful register lives on marketing pages only.
- **Motion is quick, eased and respectful**, ease-based rather than spring, and
  every surface implements `prefers-reduced-motion`.
- **Icons never sit naked** — the 12 to 14 percent accent-tint circle badge is a
  house convention. DriveShark's `--accent-badge` is at 13 percent.

## Colour

### Dark only, warm charcoal

DriveShark ships **dark only**. This is not a theme the user chooses; it is the
product's surface. A disk visualizer is mostly a large field of saturated colour
on a dark ground, and the chart is the only thing in the window that should be
bright.

⚠️⚠️ **THE FAMILY IS WARM CHARCOAL (`#1A1714` body) AGAIN SINCE THE SUITE-STYLE
PASS, AND THESE FIVE NAMES HAVE NOW BEEN REVALUED TWICE WITHOUT EVER MOVING.**
That is the property worth stating before the values: `--surface-0` has held
`#1a1714`, then `#08090b`, then `#1a1714`, and no view has ever had to be edited
for it. `[verified: source, tokens.css surfaces group; user decision D3]`

> ⚠️ **The retired argument, kept because whoever reads this next will
> re-derive it** (treemap revision, superseded 2026-08-23): "The family is
> near-neutral (`#08090B` body) since the treemap revision, not the `#1a1714`
> warm charcoal this section used to name. The reason is the map: a treemap
> fills the whole canvas with saturated colour edge to edge, and a warm ground
> under it tints every gap between tiles. A near-neutral ground is what lets five
> hues sit beside each other without the chrome taking a side."
>
> **What beat it was a claim about a different surface.** That argument is about
> a 2px seam; the suite-style finding was about the whole window. Both claims are
> true, they are about different things, and only one of them is what a person
> notices. **Do not "fix" the tinted seam by cooling the ramp again** — the lever
> is the chart's lift above `--surface-0`, and the pass named it as an escape
> hatch and did not need it.

An **opt-in `data-theme='light'` pair is defined for every token, and set by
nothing.** Every colour token gets its light-mode counterpart written at the same
time as its dark one, and no code path sets the attribute. The cost of doing this
now is small and the cost of retrofitting it later is the whole token file. It is
a defined, unreachable state — not a feature, and not to be shipped by whoever
notices the attribute exists.

It is deliberately **not** `@media (prefers-color-scheme: light)`. This app is
dark-only, so a light-mode Mac must not flip it by accident; `color-scheme: dark`
on `:root` tells the engine the same thing about form controls and scrollbars. If
the mode ever ships it ships as a setting that stamps the attribute, and if it
should also follow the OS that is one extra `data-theme="auto"` branch rather
than a rewrite.

### The surface ramp, and the one place it goes UP

| Token | Value | What sits on it |
|---|---|---|
| `--surface-0` | `#1a1714` | the window body: the picker's ground, the result shell |
| `--surface-chart` | `#1d1a16` | **the map well** — the only surface above the body |
| `--surface-chrome` | = `--surface-0` | the titlebar, the toolbar, the status bar |
| `--surface-inspector` | = `--surface-0` | the inspector rail |
| `--surface-collector` | = `--surface-0` | the staged-items region of the status bar |
| `--surface-1` | `#201d18` raised | raised cards, volume rows |
| `--surface-2` | `#262219` controls | controls, selects, chips |
| `--surface-3` | `#2c2820` floating | popover, toast, menu |

⚠️ **The values above are the suite-style pass's (2026-08-23, user decision D3);
the cool ramp they replace was `#08090b` / `#0e0f13` / `#141519` / `#191b21` /
`#1e2129`.** The three chrome aliases did NOT take the suite's own lighter chrome
strip `#23201b` — **ruling P1 refused it**, because at L\* 12.41 it sits above the
new canvas at L\* 9.47, and adopting it inverts the one-place-it-goes-UP decision
this section is about: three lit chrome strips around a recessed map.
`--surface-3` is still derived rather than specified (the spec stops at four
surfaces), continuing the pair's per-channel step.

⚠️ **This is the exact reverse of what it said until the treemap era, and the
inversion is the design rather than a retune.** The old entry read: "`--surface-chart`
is the first time the suite's ramp has gone downwards" — the wheel was a luminous
object on a large field of bare ground, so it wanted the darkest floor in the app
beneath it, one step under and not several.

**A treemap has no bare ground.** Every pixel of the canvas is a file or a
folder, so the well is no longer a recess a bright object sits in: it is the
**seam colour between tiles**, and it reads correctly one step *above* the chrome
around it. The chart is the lit part of the window and the chrome is what
recedes. Do not "restore" the old direction — the argument for it was about a
wheel with air around it, and there is no air in a treemap.

**The three chrome surfaces are now aliases of `--surface-0`, not steps over
it.** Under the old ramp the rails sat just over the body so they read as panels
above a recessed well; with the well the lighter of the two that reasoning
inverts, and a lifted rail would be a second lit surface competing with the map.
The separation is a `--line` hairline on each boundary and one ground behind all
of them. Aliases rather than repeated literals, so two names holding one colour
cannot drift apart.

**The hairlines went opaque, and since the suite-style pass they are opaque
CREAM** — `--line-faint` `#322E25`, `--line` `#353128`, `--line-strong`
`#3C382F`, each the suite's cream at .06 / .075 / .11 flattened over
`--surface-2` (ruling P2: the lightest ground these land on, so the opaque value
is a floor rather than an average). They replace the cool opaque greys `#1C1E24`
/ `#23252C` / `#2E3138`.

⚠️⚠️ **THIS IS THE ONE GROUP WHERE THE ORIGINAL ARGUMENT SURVIVED THE RETINT
WITH MOST OF ITS FORCE GONE, AND SAYING SO IS THE POINT.** The argument as
written: a translucent cream hairline works when every surface it lands on is
within a step or two of the body, and the treemap window has the canvas a clear
step *above* the chrome, so one alpha renders as two visibly different lines
depending on which side of the seam it fell on. **Measured, the seam halved when
the ramp went warm**: one cream alpha over `--surface-0` against the same alpha
over the canvas is **ΔE 3.11 cool and 1.54 warm** `[verified: run 2026-08-23 —
spike]`. 3.11 is a difference somebody can point at; 1.54 is under the ~2.3 at
which two large flat areas stop being two, so **the two-lines-from-one-alpha
defect is now essentially imperceptible.**

**The opaque values stay anyway, and that is user decision D3 rather than an
inherited default**: a hairline whose colour depends on which side of a boundary
it landed on is a mechanism nobody wants back, and not having to re-check it
every time a surface moves is worth more than the 1.54 it now buys. **What must
not survive is the claim that the seam is why.** The decision outlived its own
measurement, and this paragraph says so rather than asserting a seam that no
longer shows.

Measured against `--surface-0`: **1.32 / 1.38 / 1.53:1** `[verified: run
2026-08-23]`, up from 1.20 / 1.30 / 1.53 on the cool ramp — deliberately below
any text threshold, because they are separation rather than information.
⚠️ **The sentence that used to stand at the tokens ("the same register as the
cream ones they replace") is now false and is deleted rather than softened**: the
bottom of the register compressed from 1.20–1.53 to 1.32–1.53, so the faint and
default steps are nearer each other and nearer the strong one than they were.
That is what a cream-over-warm-ground flattening produces; it was accepted, not
aimed at.

⚠️ **And one inversion came with it, recorded because it looks like a bug.**
`--line-faint` (L\* 19.08) now sits **above** `--surface-3` (L\* 16.29), so a
faint separator inside a popover is lighter than the popover — 1.08:1, which
reads as the ghost of a highlight rather than as a divider `[verified: run
2026-08-23]`. It is the direct output of ruling P2's recipe and the pass accepted
it. **If it is ever fixed, the fix is a popover-scoped `--line-faint`, not a
change to the shared value.**

### The accent has exactly four jobs

**Violet `#8B6FF0`.** It is allowed to mean exactly four things:

1. **Selection and cursor** — what is under the pointer or the keyboard cursor.
2. **Primary action** — the one button that is the point of the screen.
3. **Live and in-progress** — a scan running, a job working.
4. **The one navigation affordance in a row that has no other interactive
   glyph** — the crumb row's ↑, and nothing else in the product satisfies that
   description today.

Nothing else may take the accent. The reason is the same one a sibling app
recorded when it moved to dark-neutral CTAs: accent-coloured chrome competes with
accent-tinted content, and in this product the *content is already a rainbow*.
An accent that appears in six places stops meaning anything, and the one place it
must still work — "this is the tile you are pointing at" — is the interaction the
product is built on.

⚠️⚠️ **JOB 4 IS AN AMENDMENT, DATED, AND IT IS EXPLICITLY NOT A PRECEDENT
— style-reference pass ruling 21, user decision 2026-08-17.** ⚠️⚠️

**It was three jobs for the whole of the product's life until this pass**, and
the heading is written as a count on purpose: a list that grows without anybody
noticing is exactly the "accent that appears in six places" the paragraph above
refuses. So the fourth is recorded here rather than slipped into a stylesheet,
and it is written as a *description* rather than as an element — **the one
navigation affordance in a row that has no other interactive glyph**. The crumb
row is the only row in the window that fits it: the trail beside the ↑ is a run
of text buttons with no glyph among them, the context read-out at the far end is
not a control at all, and the row is where navigation lives. **An agent that
believes it has found a fifth job has found a bug in this ruling, not a
precedent** — and a second element matching job 4's description would mean the
description had stopped picking out one thing, which is the same failure.

**Why the ↑ needed it, when three jobs had been enough everywhere else.** The
control is a bare U+2191 in a 28px transparent box with no fill and no border —
drawn quiet by construction, because a filled control at the head of a path reads
as a different KIND of destination from the crumbs after it. Quiet worked while
it was the only thing in a 34px strip that could be pressed and there was nothing
for the eye to distinguish it *from*; what the design review found is that it
reads as punctuation rather than as a control, and the row has no second glyph to
lend it that reading by association. The accent is what says *this one is
pressable* in a row where nothing else is shaped like a control.

⚠️ **AND THE DEAD STATE MAY NOT BE THE ACCENT DIMMED.** The ↑ is `disabled`
wherever `upTargetFrom` answers `null` — at the volume root, and on the picker —
because a live control with nowhere to go and a dead one with somewhere to go
look identical from outside. `base.css`'s global `:disabled { opacity: 0.38 }` is
the only thing that would act on it otherwise, and 38% of the accent over
`--surface-0` composites to **`rgb(58, 48, 98)` — chroma 50/255, still plainly
violet** `[verified: run 2026-08-18, headless Chromium against the shipped
stylesheets]`. That is precisely "accent-coloured but inert": a violet arrow that
does nothing, in the one hue this product reserves for *this is what your next
keystroke acts on*. **The disabled ↑ therefore returns to a neutral ink**, which
composites to `rgb(48, 49, 54)` — chroma 6/255, and byte-for-byte what the
control paints today. The accent appears when there is somewhere to go and at no
other time, so the colour carries the same fact the `disabled` attribute does
rather than contradicting it.

⚠️⚠️ **JOB 1 NO LONGER APPEARS IN THE CHROME AT ALL, BECAUSE THE CONTROL THAT
CARRIED IT THERE IS GONE — Kind removal, user decision 2026-08-23.** The whole
argument below is about a segmented Size/Kind switch; the Kind mode was removed,
a one-segment control is noise, and the control was deleted with it (ruling K4).
The argument is kept because it is the record of a decision that was made twice
and reversed once, and because the *shape* of it — a selection is job 1, not a
fourth job — is the rule a future two-state control on this bar would be judged
by. `[verified: source — kind-removal brief, K4]`

**Job 1's remaining appearances, restated so the count stays honest.** After the
removal the accent marks a *selection* in exactly these places, and none of them
is in the top bar:

- the **hover and keyboard cursor on a tile** — as an EDGE, never a fill, which
  is the firewall's own sentence (see [the firewall](#the-firewall-in-one-sentence));
- the **selected tile's edge and its fitted checkmark chip**;
- the **inspector rail's current subject** and the focus ring wherever focus lands.

**The bar has no accent pixel on the result screen now** — the volume name is a
label, `Detail:` and the depth `<select>` are native chrome, the filter is a text
field, and the drag surface is empty. The one accent-marked control that survives
anywhere on this screen is the crumb row's ↑ under **job 4**, which is a
navigation affordance rather than a selection, and the FDA band's button is
deliberately *not* filled (see [the status band](#one-bar-at-the-top-one-at-the-foot-and-a-band-between)).
⚠️ **That makes "exactly one accent-marked control in the result view" true again
by subtraction rather than by argument**, which is worth knowing: nothing was
decided to make it so, a control was deleted.

> **The retired job-1 chrome argument (kept, dated 2026-08-17, moot 2026-08-23):**
> Job 1's appearance on the result screen was a SEGMENTED CONTROL with an
> accent-FILLED active segment — a REVERSAL of the underline, by user decision on
> the design review. The Size/Kind mode pair was a *selection* — "which mode the
> next keystroke acts on" — so it was job 1 rather than a fourth job, and that part
> never changed. What changed twice was the mark.

> **The retired argument (user decision D1, 2026-08-17, REVERSED the same day):**
> "The active tab now takes `inset 0 -2px 0 var(--accent)` and nothing else — the
> same statement at a tenth of the volume, and still the only accent-marked
> object on the result screen. It was a filled violet pill, which is the loudest
> object in a window whose subject is a field of coloured rectangles, spent on a
> control that is set once a session. It is an inset shadow rather than a
> `border-bottom` because a border would make the inactive tab 2px shorter and
> move both labels on every switch."
>
> **What overturned it: two 12px words and a 2px rule do not read as a control at
> all** — the review's finding 10 was that the bar's controls are unfindable, and
> an underline is the quietest possible answer to "which of these is a widget".
> And the "loudest object in the window" objection was **answered from the other
> end rather than conceded**: the same pass made the map quieter (one fill per
> branch, a 1px seam instead of four tones), so a filled 12px segment is no longer
> competing with a field of four-step ramps. The `border-bottom` half of the old
> argument does not transfer — a filled segment changes no geometry — but the
> conclusion it protected does, and the segments are still one fixed height.
> `[verified: source, styles/components.css — `.toolbar__mode--active` takes
> `background: var(--accent)` with `--text-on-accent` ink]`

**The ink is `--text-on-accent` and that is asserted rather than assumed**:
`--text` on `--accent` measures 3.0:1, which is under AA on a control a user
reads to find out what mode they are in `[verified: run, recorded at the rule]`.
⚠️ **That 3.0:1 is a COOL-RAMP figure and it has not been re-taken**: `--text`
moved `#E7E8EC` → `#F3EFE7` at the suite-style pass while `--accent` held, so
the pair is not the pair that was measured. The conclusion is safe in the only
direction that matters — a cream ink is *darker* than the near-white it
replaces, so the ratio can only have fallen further under AA — but the digit is
stale and is flagged rather than guessed. `[verified: source — both values;
figure NOT re-measured, suite-style pass §Derivations does not carry it]`
⚠️ **`--text-on-accent` has no consumer on the result screen any more** — the
`.toolbar__mode--active` rule this paragraph measures went with the segmented
control — so the 3.0:1 figure is now a claim about the token pair rather than
about a shipped surface. The token stays; the ink rule still binds any future
accent-filled control, and the stale digit is still stale.
`[verified: source — kind-removal brief, K4]`

**The firewall is untouched by the reversal and is worth saying so twice.** The
firewall's sentence binds **tile** fills, and a chrome control is not a tile: the
segmented control is one surface removed from the canvas, no tile gained an
accent pixel, and the rule below — that the accent never lands on a tile —
carried the whole weight of the overlap before and carries it unchanged now. The
styles test gained a clause saying exactly that, because "obviously not a tile"
is what the pre-nudge fallback ramp had going for it too (Gotcha 12).

⚠️ **It was Lagoon cyan `#3da8c9`, and the old argument does not survive intact,
so it is restated rather than left to look like it does.** The cyan earned its
slot on the argument that this is the one app in the suite whose content is a
full rainbow, so the accent had to be a hue the chart could not produce. **That
argument was about a POSITIONAL ramp**: with hue assigned by angular midpoint the
sunburst could produce any hue at all, and the only safe accent was one at a
lightness and saturation the ramp never reached. The treemap's palette is not
positional — it is five named hues, round-robin per top-level branch (ruling 4)
— so the chart can produce **exactly ten colours** (five hues × base and leaf,
since the design review collapsed the ramp) and they are all
enumerated. "A hue the chart cannot produce" stops being the constraint; **"not
one of those ten" is**, and it is checkable, and
`test/renderer-styles.test.ts` checks it.

**The cost of the change, stated: the accent is now the same hue family as
branch 0.** That is the spec's choice, and the firewall it forces is ruling 8 —
see [The firewall](#the-firewall-in-one-sentence). The two fills that *were* the
accent and the selection exactly have been nudged off them.

**The suite-territory argument is unchanged and is still the weaker one.** The
sibling apps already own pink and lavender, orange and gold, green and banana
plus coral, and brass. The violet is close to one of those lavenders and is
accepted anyway, because the local argument decides it: the accent has to be
distinguishable from ten enumerated tile fills, and that is a measurable
constraint where "sits clear of four siblings" is a taste. **The name "Lagoon"
retires with the value** — palette names are shared brand vocabulary across the
family, and a name that no longer describes the hue is worse than no name.

**The free-space number on a picker row is NOT an exception, and it was one.**
It shipped in `--accent-text` on the argument that free space is the row's
*subject* — the number somebody opened the app to find. That is a fourth job by
another name, and the picker is the worst place to grant one: every row already
carries an accent-filled Scan button under the exception below, so accent ink on
a number in the same row makes it two accent objects per row and eight on a
four-disk screen. It is now `--text-2`, and the emphasis is carried by weight and
by position (pushed to the end of the meta line) instead — which measured
**13.0:1** on the row against 8.7:1 for the tint it replaced, so the number was
louder after the change, not quieter `[verified: run — on the SUNBURST ramp;
stale through two revaluations now (the treemap's cool ramp and the suite-style
pass's warm one), and the decision is not]`. Teardown parity was the case for
keeping it; a competitor is not a spec.

**The one documented exception:** every row in the volume picker carries a filled
Scan button. That is three or four accent buttons on screen at once, breaking
rule 2's "the one button". It is deliberate: the volumes are **peers, not
ranked**, and promoting one of them with a filled button while the others get
outlines would assert a recommendation the app has no basis for — it does not
know which disk you meant. A list of equals gets equal buttons. **This is the only
exception, and a second one is a bug in the same way a fourth job is.**

Measured on `--surface-0` `#1A1714` `[verified: run 2026-08-23]`:

| | on `--surface-0` | was, on the cool `#08090B` |
|---|---|---|
| `--accent` `#8b6ff0` | 4.78:1 | 5.34:1 |
| `--accent-hover` `#a78ff6` | 6.72:1 | 7.50:1 |
| `--accent-active` `#8264e4` | 4.16:1 | 4.64:1 |
| `--accent-text` `#b4a0f7` | 7.91:1 (7.69:1 on the canvas) | 8.83:1 (8.49:1) |

⚠️ **Every one of those fell when the ramp went warm, and none of the fills
moved — the ground rose under them** (user decision D2 froze the accent). All
four still clear AA, and **`--accent-active` at 4.16:1 is now the binding
margin**: it is the first thing that goes under, and it is the number to
re-check before any future lift of `--surface-0`.

`--text-on-accent` (`#0b0a14`) measures **5.27 / 7.40 / 4.58:1** on the fill,
hover and active steps — **unchanged, because both the fills and the ink held**
`[verified: run 2026-08-23]` — so a primary button's label never drops below AA
in any of its three states, which is the property those steps are chosen for.
**They are tighter than the cyan's 6.8 / 8.5 / 5.0, and that is recorded rather
than aimed at**: a saturated violet is a darker fill than a desaturated cyan at
the same role, the ink is fixed by the spec, and it cannot be lifted much without
ceasing to be ink. `--accent-text` is a separate, lifted tint because the fill
value is right for a *ground* and thin for *type* — and it is now the LOWER of
its two figures on the canvas rather than the higher, because the canvas is above
the body in this ramp and no longer below it.

⚠️ **The hover and active steps are also chosen to stay off the branch ramp,
which is a constraint the cyan never had.** The obvious hover `#A088F4` sat ΔE
3.4 from the violet branch's depth-4 fill — a pressed button and a tile reading
as the same colour — so the step is wider than it would otherwise be: `#A78FF6`
was ΔE 6.6 from that fill, and `--accent-active` `#8264E4` ΔE 4.3 off violet d3
for the same reason, unable to go darker without the ink dropping under AA
`[verified: run]`. ⚠️ **Both of the fills those clearances were measured against
are DELETED** — the design review collapsed the ramp to two steps per hue — so the
steps are now wider than they need to be rather than as wide as they had to be.
**They do not move**: the numbers were the reason for the values, and re-tightening
a hover step to reclaim a clearance nothing needs would be re-litigating a settled
control against a palette that may widen again.

### The second role colour, and it is new

**Selection teal `#4FD1C5`**, **9.57:1** on `--surface-0` and **9.29:1** on the
canvas `[verified: run 2026-08-23]` — down from 10.68 / 10.27 on the cool ramp,
the fill unmoved (user decision D2) and the ground risen under it. The treemap
has a multi-select the sunburst never had (⌘click
and marquee), so "what is selected" became a state that has to be told apart from
"what is under the pointer" and from "what the keyboard is on" **at the same
time, on the same tile**.

It lives in the ROLE namespace beside `--accent` rather than inside `--tm-*` on
purpose: that is what makes the firewall clause below a statement about crossing
a namespace boundary rather than a statement about one family's internal wiring.
**The only sanctioned crossing is `--tm-select-edge`, and it is an EDGE by
name.** It is given no hover or active steps — selection is not a control, it is
a 2px edge and a checkmark chip on a tile, and a tile has no pressed state.

### Three marks can land on one tile, so there are three answers

| Mark | Treatment | Value |
|---|---|---|
| Pointer | a 2px outline on the tile **and every ancestor** | `--tm-hover-edge` = `--text`, neutral |
| Selection | a 2px edge **plus a 16px checkmark chip where the tile fits one** | `--tm-select-edge` = `--selection`, teal |
| Keyboard | the 2px focus ring | `--focus`, cream |

⚠️⚠️ **"NEUTRAL AGAINST TEAL AGAINST CREAM IS THREE DISTINGUISHABLE ANSWERS" NO
LONGER CARRIES THIS ON HUE ALONE, AND RULING P3 IS WHERE THAT WAS DECIDED.** On
the cool ramp `--focus` was 17.29:1 on `--surface-0` and **ΔE 11.6** from
`--tm-hover-edge`; on the warm one it is **15.49:1** and **ΔE 4.98** — because
`--tm-hover-edge` is a `var(--text)` bridge and `--text` went cream, so the ring
and the hover edge are now two creams `[verified: run 2026-08-23 — spike]`.

**The collision is ACCEPTED, both halves hold, and what replaces the hue
argument is GEOMETRY** (ruling P3, exit 3). `--focus` stays `#F7EEDD` — its "not
negotiable" status is the two-cursors doctrine rather than a hue budget — and
`--tm-hover-edge` stays the `var(--text)` bridge, because it is one of the two
sanctioned firewall crossings and minting a literal for it re-opens ruling 8. The
alternative on the table was a third cream, and a third cream is how a palette
starts lying about which decisions it holds. So the three marks are told apart
like this:

| Mark | What tells it apart now |
|---|---|
| Hover | 2px, drawn **on** the tile's own boundary |
| Selection | 2px **on** the boundary, plus a checkmark chip — hue still does this one |
| Focus | 2px at `outline-offset: 2px`, **outside** the boundary, with a gap of ground between |

**The focus ring is the only one of the three that is not touching the thing it
marks, and that separation — not its temperature — is what a reader resolves at
ΔE 4.98.** ⚠️⚠️ **THE OFFSET AND THE 2px WIDTH MAY NOT BE REMOVED BY A LATER PASS
WITHOUT RE-OPENING RULING P3.** They were cosmetic while hue carried the
distinction; they are the mechanism now. See
[Focus stays cream](#focus-stays-cream), where the offset's second, older reason
is recorded — removing it fails twice.

⚠️ **Hover is NEUTRAL, not the accent, and that is a change from the sunburst.**
`--dv-lift-edge` was the accent, on the argument that job 1 is "this is the thing
you are pointing at". The treemap outlines the hovered tile **and every ancestor
at once**, up to `--tm-depth` of them — and an accent hue repeated five times
nested inside itself reads as five selections rather than as one path. A neutral
outline reads as a highlight at any nesting depth, and it resolves the primary
text colour, which is the brightest thing available and a colour no tile fill and
no other state uses. ⚠️ **Its recorded 15.64:1 on the canvas is a COOL-RAMP
figure and was not re-taken by the suite-style pass**: `--text` went `#E7E8EC` →
`#F3EFE7` and the canvas `#0E0F13` → `#1D1A16`, so both ends moved. The ramp's
own primary step measures **15.11:1 on the canvas** warm `[verified: run
2026-08-23, tokens.css text group]`, which is the same claim about the same pair
and is the figure to quote. **"No other state uses it" is the clause that
changed**: `--focus` is now ΔE 4.98 away rather than 11.6 — see the three-marks
table above and ruling P3.

**Both outlines are 2px and the marquee is 1px.** Hover and selection coexist —
a selected tile can be hovered — so they are told apart by *colour*, and making
one heavier as well would read as one being more important. The marquee is
thinner because it is a transient gesture rectangle over the map rather than a
mark on a tile, and a 2px marquee at 60fps reads as a dragged object rather than
as a lasso.

⚠️ **Which is exactly why the selection is not only an edge.** Two 2px inset
outlines differing in nothing but hue put the whole distinction in the one
channel a reader may not have. **The chip is a second, redundant encoding of the
same state** — the shape says "chosen" whether or not the teal reads as teal —
and it is a **vector**, two segments with round caps, never a `fillText` of a
check character — whose metrics, and whose very presence, would be decided by
whichever font the system resolved. Its seat is the sanctioned
`--tm-select-edge` bridge and its ink is `--text-on-selection`, read from the
role family directly; a `--tm-select-chip-ink` would be a third crossing wearing
a geometry group's name.

**The fit rule is a skip, not a shrink.** `--tm-select-chip` is 16px at
`--tm-select-chip-r` 4px inside a `--tm-select-chip-inset` of 6px, and the test
counts the inset on **both** edges rather than only the two the chip touches — a
chip that fitted its own corner exactly would still sit on top of the tile's
label. A tile with no room gets **no chip at all**, because a chip scaled down to
fit a 20px tile is an unreadable smudge covering a fifth of what it is
annotating, and the edge is still there and the inspector still says what is
selected. **The test is made in WELL pixels, not layout pixels**, so the few
hundred milliseconds after a resize — when the map is stretched and not yet
relaid — cannot put a chip on a tile that has no room for one.
`[verified: source, views/treemap-overlay.ts — `chipFits`]`

**Hover is painted last, so hover wins on top.** The overlay draws the selection
edges, then the chips, then the hover chain, then the marquee — so a selected
tile under the pointer shows both marks with the neutral outline over the teal
one. That is the right precedence: the selection is a state the tile *holds* and
the hover is *where the user is now*. `[verified: source]`

### The two cursors have two washes

On the rows — the inspector tree, the picker — the cream rule below is expressed
as a pair, because a ring alone is not the whole signal: the pointer's subject
takes a **neutral white wash** (`--wash-hover`) and the keyboard's takes a
**cream wash** (`--focus-soft`) plus the cream ring. Measured on the inspector
rail `[verified: run 2026-08-23]`: the pointer's seat sits **1.17:1** off the
rail, the keyboard's **1.56:1**, and the two are **1.33:1** apart from each other
(1.18 / 1.58 / 1.34 on the cool ramp — the alphas held and the ground moved).

**The ring does the primary work and the wash is the supporting cue** — that gap
is a real step but not one anybody reads at a glance, and what actually says "the
keyboard is here" is the 2px ring at **15.49:1 against the rail ground it sits
on** (`outline-offset: 2px` puts it there rather than on the seat; on the seat
itself it would be 9.94:1). The wash's job is to make the row read as a seated
thing rather than as a rectangle with a ring round it.

⚠️ **That ring figure was recorded here as "15.1:1" with no ground named, and the
missing ground is the defect rather than the digits.** 15.1 is what cream
measures on the warm CANVAS (15.05), so it was a pre-treemap figure quoted
against the rail and left standing through the whole cool era, where the true
rail figure was 17.29. **It is right again by coincidence and wrong by
attribution** — one of the four rules the warm ramp rescued by luck (suite-style
open item 2), and named as such here so it does not read as a maintained number.
**A contrast ratio without its ground is half a claim**; both grounds are named
above. `[verified: run 2026-08-23 — spike]`

⚠️ **And the "cream rather than white, so the difference is one of HUE as well as
strength" clause is weaker than it was**: with the ramp warm again, white and
cream are no longer opposites, and what separates this seat from `--wash-hover`
is mostly the 0.16-against-0.06 strength. The seat survives on that strength
difference and on the ring above it. It is the same erosion ruling P3 records at
`--focus`, arriving at the same place.

### Focus stays cream

The focus ring is **cream `#f7eedd`, never the accent.** Focus and selection are
different states that regularly coexist — the keyboard cursor can sit on a row
that is not the pointer's subject — and if both rendered in the accent the user
could not tell which one the next keystroke acts on. This is the visual half of
the two-cursors rule in [`accessibility.md`](accessibility.md), and it is the
reason that rule is implementable at all.

⚠️⚠️ **THE ARGUMENT THAT USED TO SIT HERE IS RETIRED BY RULING P3, AND WHAT
REPLACES IT IS NARROWER RATHER THAN WEAKER.** It read: "It survived the ramp
change unchanged, and that is a decision rather than an oversight. Every other
cream value in the file went neutral with the surfaces, which makes `--focus`
**the only warm colour left in the app** — and that is now doing work the
two-cursors rule used to get from hue alone." **The suite-style pass made the
whole app warm again, so the ring is no longer the one warm thing.** It is told
apart by being the one **near-white** thing, and by the 2px offset that puts it
outside the control against bare ground. `--focus` `#F7EEDD` measures **15.49:1**
on `--surface-0` and **15.05:1** on the canvas, and it is **ΔE 4.98** from
`--tm-hover-edge` `[verified: run 2026-08-23 — spike; ruling P3]`. **Do not
neutralise the ring and do not remove the offset: the first deletes what is left
of the hue, the second deletes the separation.**

**The 2px offset is load-bearing rather than cosmetic, and here is the number.**
The ring is drawn `outline: 2px solid var(--focus)` with `outline-offset: 2px`,
so it sits *outside* the control against the page ground, where cream measures
**15.49:1**. Drawn *on* an accent fill it would measure **3.24:1** — on the one
affordance a keyboard user cannot do without. Remove the offset and the ring
silently stops working on exactly the primary buttons it matters most on.
⚠️ **That second figure was recorded here as 2.4:1 and was ALREADY WRONG BEFORE
THE SUITE-STYLE PASS**: neither the accent nor the ring ever moved, so 3.24 was
the true value the whole time. The conclusion is unchanged and the number had
never been checked — one of the five stale records ruling P10 corrects in place
rather than overwriting. `[verified: run 2026-08-23 — spike]`

⚠️ **And the offset is now load-bearing for TWO reasons rather than one, which is
why removing it fails twice**: this one (a ring drawn on an accent fill measures
3.24:1) and ruling P3's (at ΔE 4.98 the gap of ground is what separates the focus
mark from the hover edge). Either alone would hold it; both is why it is written
in capitals.

### Status, and the destructive hue

`--ok #5fbf6a` (**7.77:1**), `--warn #eab04c` (**9.19:1**), `--error #ef5b52`
(**5.34:1**) on `--surface-0` `[verified: run 2026-08-23]`.

⚠️⚠️ **THOSE THREE WERE RECORDED HERE AS 7.8 / 9.2 / 5.3 AND WERE WRONG FOR THE
WHOLE COOL ERA — they are PRE-TREEMAP measurements against the warm `#1a1714`
body that nobody re-took when the ramp went neutral** (where the true values were
8.68 / 10.26 / 5.96). The warm ramp makes them right again to a rounding.
**Recorded rather than silently kept, because "the number still matches" and "the
number was checked" look identical in a document** — this trio is the proof that
they are not the same claim, and it is one of the four rules the suite-style pass
found rescued by coincidence (open item 2).

⚠️ **One real loss, measured and not hidden**: `--error` on `--error-soft` falls
**4.35 → 3.97:1**, because the soft recipe mixes onto `--surface-2` and that
ground rose. It is the chip label at `--fs-xs`, so it is under AA for body text.
**Recorded rather than fixed** — lifting `--error` moves a suite role colour and
re-mixing the soft recipe moves every banner in the app; both are decisions, and
that pass's remit was the neutrals. `[verified: run 2026-08-23]`

**`--destructive #E0708F` is a rose and it is not `--error`.** They are one hue
family and two different sentences: `--error` means *something failed* and is
reported by the app, while `--destructive` means *this will destroy something*
and is offered to the user before anything has happened. Colouring an offer with
the failure token would make every dangerous verb look like a thing that had
already gone wrong. This matters more here than in any sibling: DriveShark's
whole purpose is to point at large files and offer to remove them, so the
destructive verb is the end of the product's main path rather than a rare corner.

**It is a label colour, never a fill.** A red block is the most attention-getting
object on screen, and the most consequential control in the app must not also be
the one the eye lands on first. `.btn--destructive` is the quiet tier wearing
this ink, and it hovers with the *neutral* wash — a red hover would be the filled
button this rule just refused, arriving one state later.

⚠️ **Revalued from oxblood `#b0574c`, and the under-AA apology that used to sit
here retires with it.** The rose measures **6.53:1** on `--surface-0` and 6.28:1
on the canvas `[verified: run — on the COOL ramp; not re-taken by the
suite-style pass, whose §Derivations does not carry this pair]`. The oxblood was
deliberately dark because it had to sit on warm charcoal without becoming a
bright red, and it was recorded at 3.7:1 with the never-colour-alone discipline
carrying what the hue did not; the near-black neutral ground had room the
charcoal did not, so the same restraint bought a legible value.
⚠️ **The ground has since gone back to warm charcoal, which is the ground the
oxblood's own apology was written against**, so both figures above are stale in
the direction the whole role table moved (every role colour fell a few tenths
when `--surface-0` rose; the pass verified all of them still clear AA, with
`--accent-active` closest at 4.16:1). **The rose's own margin is wide enough that
the conclusion cannot turn on it, and the digit is flagged rather than guessed.**

⚠️⚠️ **It WAS exactly the rose branch's depth-4 fill, `--tm-branch-3-d4`, at ΔE
0.00 — not near it, IT — and the design review deleted the step that carried
it.** The nearest tile fill to `--destructive` is now the rose leaf `#A5637C` at
**ΔE 21.02** `[verified: run 2026-08-17]`, so **the file's "exactly one such
equality is allowed" clause tightens to "none"**, and a `--tm-*` literal equal to
a role literal is now unconditionally a bug in the same way a fourth accent job
is.

**The argument that made the equality survivable is kept, because it is the same
argument the accent's remaining ΔE 13.54 rests on.** It read: the destructive
colour never lands on a tile and never lands anywhere on the canvas at all — it
is a label colour on a control in the chrome, one surface removed from any tile
that could wear the same rose. The precedent was `--dv-hidden`, which borrowed
`--destructive` on purpose for two phases.

**The condition that would have ended it, stated so it stays checkable:** if a
future phase ever paints a tile, a chip or an overlay **on the canvas** in
`--destructive` — a "will be deleted" treatment is the obvious one — a rose
folder would be wearing the app's word for "this will be destroyed". That is
already why the Kind mode's `document` class does *not* reuse the rose's lightest
step: it takes the rose one step in, `#C4657E`, ΔE 9.0 from `--destructive`
`[verified: run]`. ⚠️ **That example is retired with the Kind mode (removed
2026-08-23) and the CONDITION it illustrates is not.** There is no `document`
class fill any more, so the nearest-approach evidence rests entirely on the ten
branch fills — the rose leaf at ΔE 18.40 in the table below. The rule the example
was demonstrating is unchanged and is the thing to keep: **paint `--destructive`
on the canvas and a rose folder starts wearing the app's word for "this will be
destroyed."** `[verified: source — kind-removal brief, K4]`

## The chart has its own namespace

Data-visualization colour lives in a namespace of its own and **does not draw
from the accent system at all.** They are different kinds of colour with
different jobs:

- the **accent is UI state** — what you are pointing at, what is running;
- the **chart family is data identity** — where a thing sits in the tree.

Sharing tokens between them means a palette change made to calm a button down
silently restyles the chart. **This is enforced, not merely documented:**
`test/renderer-styles.test.ts` asserts it in both directions.

⚠️ **There are TWO chart namespaces for the length of the treemap branch, and
neither may be merged into the other.** `--dv-*` is the sunburst's and is on
death row; `--tm-*` is the treemap's and is the one that survives. The cut phase
deletes the first along with `views/chart.ts`. Everything from here to the end of
this section is `--tm-*` unless it says otherwise.

### The firewall, in one sentence

> **No tile fill is ever the accent or the selection colour; hover and selection
> land on tiles as edges, never fills.**

That is ruling 8, and it is enforced three ways in `test/renderer-styles.test.ts`
`[verified: source]`:

1. no `--tm-branch-*` literal equals the accent or the selection literal;
2. no `--tm-*` token reaches either through `var()`, except the two bridges;
3. the bridges exist, are **EDGE-named**, and resolve the role tokens.

**The third clause is the one that matters.** `--tm-select-fill: var(--selection)`
would satisfy the other two and would be the exact bug the rule exists to
prevent.

⚠️ **Two fills were nudged to make clause 1 true, and BOTH OF THE TOKENS THAT
CARRIED THAT HISTORY ARE NOW DELETED — the values, and the evidence, moved rather
than went.** The nudges were made on `--tm-branch-0-d4` `#8B6FF0` → `#977FEA`
(was `--accent` exactly) and `--tm-branch-1-d4` `#4FD1C5` → `#79CDC4` (was
`--selection` exactly). The design review's collapse of the ramp to two steps per
hue deleted d1, d3 and d4, so those two literals no longer live on a branch
token — **they live on `--tm-kind-archive` and `--tm-kind-media`, which hold them
exactly and are still fills on the same canvas.** The firewall test's collision
map moved with them, because deleting it would have gone green while the
collision became reachable through the other colour mode. That is Gotcha 12's
shape avoided on purpose.

⚠️⚠️ **THE COLLISION HAS SINCE MOVED OFF THE KIND TOKENS ENTIRELY, IN TWO STEPS,
AND ONLY THE SECOND OF THEM IS THIS PASS.** Step one: the 2026-08-18
colour-system ruling replaced every Kind class value with a branch **leaf**
value, so `#977FEA` and `#79CDC4` stopped being declared anywhere — the nudge was
*retired* rather than broken, because the palette that replaced it never
approaches a reserved colour (nearest to `--accent` is `#6B4FC4` at ΔE 13.57;
nearest to `--selection` is `#2F7F78` at ΔE 30.99)
`[verified: source, tokens.css — the derivation block at the branch group,
which carries the same warning against reinstating either literal]`. Step two:
the Kind mode was removed on 2026-08-23 and the six class tokens went with it.
**So the firewall's tile-fill claim is now carried by the TEN branch fills and
nothing else** — it was sixteen literals while the Kind group existed, and
twenty-six before the ramp collapse. Ruling 8 itself is untouched: it binds tile
fills, there are simply fewer of them to bind, and every ΔE in the table below is
a branch-fill figure already. ⚠️ **The collision MAP in the styles test is not
deleted with the tokens** — its constant is named `SPEC_COLLISIONS` because it
records the two role-colour collisions two separate design documents proposed,
and that history is what stops a third proposal landing quietly.
`[verified: source — kind-removal brief, K4; the test's own scope is the
orchestrator's]`

**Re-measured over the ten surviving branch fills**, CIE76
`[verified: run 2026-08-18 — recomputed from the shipped hexes over all ten
fills, sRGB to Lab D65]`:

| Role colour | Nearest tile fill | ΔE |
|---|---|---|
| `--accent` `#8B6FF0` | violet leaf `#6B52C4` | **13.54** (was 9.59, and 7.29 at violet d3) |
| `--selection` `#4FD1C5` | teal leaf `#3D9D94` | **19.42** |
| `--destructive` `#E0708F` | rose leaf `#A85C78` | **18.40** |

⚠️ **ALL THREE ROWS WERE STALE AND ONLY ONE OF THEM WENT STALE THIS PASS.** The
table named `#4B9992` and `#A5637C`, which are leaf values ruling 23 replaced in
the style-reference pass — so two rows had been quoting hexes the app did not
paint for a whole pass, at figures (22.26 and 21.02) nothing on the canvas
produced. The violet row is the one the visual-target pass moved: pin 6 took the
design document's `#6B52C4`, reversing ruling 23 for that hue by user decision,
and the firewall **improved** as a side effect — the accent's nearest approach
went 9.59 → 13.54.

⚠️ **AND THE NEAREST APPROACH IS STILL VIOLET.** An agent reported that it had
"moved off violet entirely to the teal leaf at 19.42"; recomputed over all ten
fills it has not — 13.54 < 18.40 < 19.42, so the minimum is the same pair it has
always been, just roomier. The teal figure is `--selection`'s own nearest and did
not move. A measurement can be real and the conclusion drawn from it wrong, and
the two look identical in a report.

**The `--destructive` clause therefore tightens from "exactly one equality is
allowed" to "none".** The ΔE 0.00 collision recorded below was with
`--tm-branch-3-d4`, and that step no longer exists; the condition that would have
ended its survivability has nothing left to fire on. The argument is kept at
[the destructive hue](#status-and-the-destructive-hue) rather than deleted,
because the *reason* it was survivable is the reason the accent's own 13.54 is.

⚠️⚠️ **A fourth clause was needed, because the nudge had been made in the tokens
and not in the renderer's fallback.** `views/treemap.ts` carries a hard-coded
ramp for the case where no stylesheet resolved, and its two d4 steps were still
the pre-nudge `#8B6FF0` and `#4FD1C5` — **`--accent` and `--selection` exactly**.
It was latent while d4 was a depth-4 corner; the rank-and-plate scheme that
followed would have made it the *common* case. Both are the shipped values now,
and **the sweep grew with the fill scheme rather than shrinking with the ramp**:
it walks `{base, leaf} × 5` plus **the fold tint over every one of those ten,
the fold's dot over the tint, and the 1px stroke**, asserting that no computed
fill is either literal — which is the form the clause had to take, because a
composite is arithmetic and a literal comparison against tokens cannot see it.
A white at 12 percent is obviously not the accent, and **the sweep says so
anyway**, because "obviously not" is exactly what the pre-nudge fallback ramp had
going for it. `[verified: run — renderer-treemap.test.ts]` The lesson is the one
worth keeping: **a firewall stated over the token file is not stated over the
renderer**, and a fallback is a second copy of a palette.

### Hue is branch identity

A tile's colour comes from **which top-level branch it descends from**, not from
its position, its name, its type or its size. Five hues — violet, teal, amber,
rose, lime — assigned **round-robin to the depth-1 tiles in the order the root
lists them**, and inherited straight down the subtree. Three consequences, all of
them the point:

- subtrees form **colour families**, because a child takes its parent's hue by
  inheritance rather than by proximity — the grouping reads without a legend, and
  it now survives a filter, a re-root and a resize, which a positional ramp did
  not;
- **the hue survives a ZOOM, which is the spec's state D and had to be fixed to
  be true.** The layout used to hand the round-robin to the children of whatever
  was *currently* rooted, so every zoom repainted the whole view and colour
  carried no information across one: two views of the same folder disagreed about
  its hue, leaving the breadcrumb as the only thing saying where you were
  `[verified: launching 2026-08-17]`. The palette index is now resolved **once
  per layout**, by walking the layout root's parent chain out to the scan root's
  child on that path and taking that ancestor's ordinal — so a tile's hue is a
  fact about the tree rather than about the current view, and at the scan root
  the behaviour is byte for byte what it was. **"Inherited straight down the
  subtree" now means what it says: a subtree keeps its colour when you go into
  it.** `[verified: source, packages/engine — `branchForRoot`]`
- the colour is **stable while you sweep**: nothing recolours because you pointed
  at it;
- **colour never encodes a category.** The hue index is a **branch ordinal** —
  "the third top-level folder on this disk" — not a fact about the file. A user
  cannot learn "violet means media", because violet means whatever came first on
  *their* disk. That is why these tokens are numbered (`--tm-branch-0-*`) and not
  named: a token called `--tm-media` would be the whole mistake arriving through
  the palette, and the styles test refuses that shape.

⚠️ **A volume scan in Size mode is now mostly ONE hue, and that is the rule
reading correctly rather than the palette failing.** With the read-through
opening the map inside a hoisted home directory, most of what is on screen
descends from one top-level branch, so most of it is violet
`[verified: launching 2026-08-17]`. Hue is branch identity: an expanse of one
colour is the true statement that one branch is the disk. ⚠️ **What separates the
tiles inside it is no longer tone at all — it is the 1px seam and the two-value
fill**, which is the division of labour the section below now sets out. That is a
change of answer to the same question: the flat-slab defect the first QA found
was fixed in tone and the design review found the fix illegible, so it is fixed in
*geometry* now. Recolouring by anything other than branch would still trade a true
statement for a decorative one, and that has never been in question.

⚠️ **The 12-o'clock-seam argument is retired with the wheel.** It read: "the
sweep stops short of closing, and that is the entire reason for 330 rather than
360 — a full sweep brings the last arc back to the first arc's hue exactly where
they meet at the seam". A treemap has no seam and no sweep, and five enumerated
hues cannot wrap onto themselves. Nothing replaces it; the problem does not
exist.

### Depth is a STROKE, and the fill says what a tile IS

⚠️⚠️ **THE THESIS THAT NAMED THIS SECTION FOR THREE PASSES IS RETIRED, AND THE
RETIREMENT IS THE DESIGN REVIEW'S CENTRAL FINDING.** It read: *"A tile carries two
facts — which branch it belongs to and how deep it is — which must not compete
for the same channel. Hue takes identity, tone takes depth."* The second half
cannot be executed on a treemap. **Nesting drawn as tone asks the eye to compare
two adjacent shades across a hairline seam, which is the one comparison a treemap
is worst at**: four steps of one hue nested inside each other read as a single
pale slab, and the white depth plates carried the illegibility deeper rather than
stopping it. The channel was being spent on a fact **the geometry already
states** — a rectangle inside another rectangle is visibly inside it.

**So depth moved onto a stroke, and the freed channel went to a question the
geometry cannot answer: container or leaf.** A closed folder and an open one are
the same rectangle; only the fill can tell them apart.
`[verified: source, views/treemap.ts — `buildFills`, `leafFlags`]`

- **One fill per branch, plus a leaf shade.** The family collapsed 5 × 4 → **5 ×
  2**. The five base fills **are the old `-d2` values byte for byte**, which is
  why the cut cost nothing visually at the level most tiles sit at; the leaf shade
  is **+10 L\* with a\* and b\* held** (hue drift ≤ 0.7 degrees, ΔE 9.89–10.04 per
  hue, all logged at the tokens) `[verified: run 2026-08-17]`. `d1`, `d3` and `d4`
  are **deleted rather than left declared** — a dead fill in a palette file is
  Gotcha 12's shape.
- **Nesting is `--tm-tile-edge`: a 1px inset stroke, white at 12 percent.** It is
  inset by half its own width, which is what makes a *centred* stroke land inside
  the tile rather than over the gap beside it. It says "this rectangle is inside
  that one" at any depth, with no ceiling and no channel spent.
- **The 2px gutter is the stroke's partner rather than its competitor.** Halving
  the gaps (4/3 → 2/2) is what gives the seam room to be read as a seam; at a 4px
  gutter the stroke and the gap were two lines saying the same thing.

⚠️ **The rank-and-plate scheme is retired with the thesis, and its argument is
kept because it was not wrong about the problem.** It read: *"the four-step ramp
is taken by SIZE RANK at the first visible level — the biggest child of the
current root takes step 1, the second step 2, everything after it step 3 — and
every level below that is translucent white over its parent's own fill, at 0.22 /
0.12 / 0.07 by the same sibling rank, so nesting reads as a stack of lightening
plates."* It was the fix for the first launch QA's **flat violet slab**, where one
ramp step per depth drew the whole hierarchy in 4px gutters
`[verified: launching 2026-08-17]`. The diagnosis held; the treatment did not.
`computeSizeRanks`, `rampIndexForRank` and `depthWhiteAlpha` are gone, and
`leafFlags` — one pass over `parentCell` — replaces the machinery.

**Leaf-lightening is derived per MAP, not per cell array, and the zoom is why.**
`buildZoomFills` builds a *second* map's fills — the flight's target, which
`rebuildCells` never sees — so a per-map array computed once would leave every
tile of the target claiming to be a container, and land the recolour at the exact
moment the motion stops.

**Lightness rising for a leaf is still chosen rather than arbitrary.** Leaves are
the smaller rectangles, and a lighter tile survives being small against a **dark
canvas** better than a dark saturated one does. It is the same argument the
sunburst made for its pale outer rim, one geometry over — narrowed from a
four-step claim about depth to a two-step claim about kind. ⚠️ **"kind" in that
sentence is lowercase and means container-versus-leaf, NOT the Kind colour mode**
— worth saying since the mode was removed on 2026-08-23 and a reader grepping
this file for it will land here. The two steps are `{base, leaf}`, they are a
property of the branch palette, and nothing in this paragraph moved.
⚠️ **The word here
was "near-black", which was the cool ramp's canvas and is no longer one**: the
warm canvas is `#1D1A16` at L\* 9.47, still far below every fill in the family,
so **the argument holds unchanged and only its adjective moved.**

**The zoom flight lands on the settled fills rather than deriving its own.** An
interpolated cell carries no rank and no parent, so a flight that computed
colours from its own frames would recolour the map the instant the motion
stopped; instead it looks each fill up from a per-flight `nodeId` map built from
the **target** layout — which also means a Kind-mode zoom is Kind-coloured, where
the old "branch ramp, mode ignored" path could not be. `[verified: source]`
⚠️ **The Kind clause is retired with the mode (removed 2026-08-23) and the
MECHANISM it is evidence for is not.** With one mode left there is no
"mode ignored" path to be wrong about, but the reason the flight looks its fills
up from the target layout rather than deriving them is unchanged and is the
load-bearing half: an interpolated cell carries no rank and no parent, so a
flight that computed colour from its own frames would recolour the map the
instant the motion stopped. **Do not "simplify" the lookup back into a
per-frame computation on the grounds that there is only one mode now** — the
mode was never what made the lookup necessary.
`[verified: source — kind-removal brief, K4]`

⚠️⚠️ **THE DEFAULT DEPTH IS 3 AGAIN, AND THE REASON FOR 4 WAS SPENT RATHER THAN
OVERRULED.** It moved 3 → 4 on the fidelity wave's launch QA, on a true
measurement: on a real startup volume the `Users` → home chain spent two of three
levels before the map said anything, so at depth 3 the reader got one useful
level under the volume root `[verified: launching 2026-08-17]`. **The design
review's explosion then promoted exactly those children to depth 1** — a dominant
directory's frame is not drawn at all — so the fourth level was buying back room
the layout had stopped wasting. **History kept whole: if explosion ever goes, the
case for 4 returns.** `--tm-depth: 3` is the design's
statement of it, **`main/prefs.ts` is what actually reaches a layout**, and the
toolbar control, the store's first-paint placeholder, the view's token
fallback and the CLI's defaults all restate it with a test pinning each back to
the decision — **six spellings, one owner** `[verified: source]`.

⚠️⚠️ **THE DEPTH CONTROL IS A CAP, NOT A TARGET, AND THE CONTROL NOW SAYS SO.**
Since the calm pass's adaptive gate landed, **the AREA decides how deep the map
goes and the number only bounds it**: a parent whose interior cannot seat two
meaningful children draws none and keeps its own whole size, so a real map is
three levels deep in one corner and one in another
`[verified: source, layout/treemap.ts — `MIN_CHILD_SLOTS`]`. **Drawn depth varies
per branch by design.** Depth 0 is exempt, because a canvas with no tiles on it
is not a smaller map — it is a blank window with no way to tell an empty volume
from a broken one — and `expandSmaller` is exempt because it means what it says.

⚠️ **The options read `3 levels` under a visible `Detail:` label — a REVERSAL of
`up to N`, by user decision on the design review, with the retired argument kept
here.** It read: *"The gate is why the options read `up to 4` rather than
`depth 4`. 'Depth 4' over a ragged picture is the worst kind of wrong number in
this product: plausible, and unfalsifiable by eye, because nobody counts nesting
levels to check. `up to N` is the claim the layout actually honours — never
deeper, often sooner."* **The lie it was guarding is real and the reversal answers
it from the other end**: `Detail: 3 levels` makes the number an **input** —
how much detail to draw — rather than a read-out asserting how much was drawn. A
hedge inside a value ("up to") is a read-out apologising for itself; a label
outside it turns the whole control into a request. The bounds are untouched and
the default is back to 3 (2 / 6 / **3**), and a test pins the pair that keeps "levels" honest: the
floor is 2, so `1 level` is unreachable and the singular never has to exist.
`[verified: source, views/toolbar.ts — `depthLabel`]`

**And the control matters less than it looks like it should.** In QA, cap 2 and
cap 6 felt much the same, because the area dominates the decision at the shipped
viewport `[verified: launching 2026-08-17]`. That is the gate working rather than
the control failing; the knob is a ceiling somebody occasionally wants lowered,
not the dial that sets the density.

**The label rule survives every fill scheme unchanged, which is the point of
writing it as a rule.** White over the dark fills, `--tm-label-dark` `#1B1330`
over the light ones, **computed per fill by the renderer rather than hard-coded
per depth**. It was a hedge against a future retune; it has now absorbed three of
them without a line changing, because `contrastText` is asked about the **fill the
painter is about to use** and never about a token. It is the only rule that could
have survived the fold's tint, which is a composite the palette cannot name.

⚠️ **THE "≥60% ALPHA" HALF OF THAT SENTENCE IS RETIRED, AND IT WAS ALWAYS A FLOOR
RATHER THAN A VALUE — WHICH IS EXACTLY WHY IT COULD MOVE.** The style-reference
pass measured the label ink for the first time and found the size line failing its
3:1 promise on **every fill in the palette** — worst **2.10:1** for the size line
and **1.95:1** for the quieter prefix and rotated name — because
`LABEL_SECONDARY_ALPHA` **multiplies into the ink's own alpha**: a light size line
was painting at `0.6 × 0.62 = 0.372`, not at 0.62. Fixing that by raising the
secondary alpha alone needed 0.96, at which the number is 97 percent as loud as the
name — trading a contrast defect for a hierarchy one.

**So the ink moved instead, because the name's contrast is the ceiling every other
line on the tile sits under.** `LABEL_INK_LIGHT_ALPHA` is 1.00, the crossover
`CONTRAST_LUMINANCE_THRESHOLD` moves with it to 0.1992 — **the two are one change
and splitting them makes `contrastText` pick the worse ink on every fill between
the old and new crossovers** — and the secondary and quiet alphas become 0.82 and
0.75. Audited over 627 surfaces (ten fills, six Kind classes across every share at
the 0.55 floor, ten fold tints, the branchless fold): worst **name 4.70:1**,
worst **size 3.74:1**, worst **quiet 3.17:1**, and the loudest number is
**0.8018** of its own name, so the reference's one-loud-thing rule holds
everywhere `[verified: run 2026-08-23]`.

⚠️⚠️ **THE 627 IS A RETIRED POPULATION COUNT — the Kind mode was removed on
2026-08-23 and the six-classes-times-every-share term of that product went with
it.** The sweep now walks the ten branch fills, the ten fold tints over them and
the branchless fold, and **the new surface count is re-pinned in
`test/renderer-treemap.test.ts` rather than restated here**, because a figure
narrated in prose and asserted in a test is exactly the pair that drifted for
four passes (see the two paragraphs below, and `--tm-kind-other-contrast`'s
`+27.59 L\*`). **The direction the three floors can move is knowable without
re-measuring, and it is the safe one:** a worst case over a subset is never worse
than a worst case over the superset, so removing surfaces can only raise the
floors or leave them where they are. **Whether they hold exactly depends on
whether the worst surface was a Kind one, and that is a measurement rather than
an inference** — the re-taken figures are the test's, not this paragraph's. The
ink constants themselves (`LABEL_INK_LIGHT_ALPHA`, the crossover, 0.82 / 0.75)
are untouched by the removal, so the *promise* is unchanged and only its
population shrank. `[verified: source — kind-removal brief, K4]` `[inferred —
the monotonicity argument; the new figures are not yet measured]`

⚠️⚠️ **THOSE FOUR FIGURES READ 4.21 / 3.37 / 3.08 / 0.82 HERE AND WERE ALREADY
STALE BEFORE THE SUITE-STYLE PASS.** They are the style-reference pass's, against
the palette the 2026-08-18 ruling then withdrew — that ruling moved every fill
into the dark half of its hue, which raised all three floors, and only one
sibling assertion was updated. **Nothing went red because the assertions are
one-way ratchets**: `>4.2` is satisfied by 4.70 exactly as well as by 4.21, so a
comment and a test can disagree by half a point indefinitely. That is the cost of
a ratchet and it is worth paying — the floor is the promise, the narration is the
record, and only the narration needs re-taking when the palette moves.

⚠️ **The suite-style pass changed none of the 627, and that was CHECKED rather
than assumed.** The ink is white and decision D4 froze the ten branch and six
Kind hues, so every surface in this sweep is the colour it was. (⚠️ The six Kind
hues have since been **deleted** rather than moved — Kind removal, 2026-08-23 —
which is a different event from a revaluation and is why the paragraph above
talks about the population rather than about the values.) **The one row
that did move is the branchless fold** (`#71737B` → `#78726B`), which is the
loudest-ratio row — 0.8018, unchanged to four places. All three worst cases are
the same surface and it is the crossover fill, the tile where the two inks are
equally bad, which makes the floor the palette's by construction rather than by
luck.

⚠️ **The reference asked for both 62% and 3:1 and cannot have them.** Its tile
label card specifies the size line at 62% alpha — byte for byte the shipped
constant — while its assertion 6 requires 3:1 against the fill. At pure-white ink
the alpha needed for 3:1 is 0.726. **Two of the document's own numbers are
incompatible, and the floor wins.**

⚠️ **The measured d4 table is GONE with the steps it measured, and the arithmetic
that replaces it is no longer a promise about one depth.** It recorded the dark ink
on all five d4 fills at 5.53 / 9.59 / 9.09 / 5.82 / 10.14:1 — every one clearing AA
— for a scheme in which those five values were what the first visible level wore.
There is no d4 now; there are ten fills (five bases, five leaves) plus the fold
tint over each, and the per-fill ink computation is what stands in for a
measurement across all of them. **That surface has now been measured**, at the 627
figures above — which is what turned up the 2.10:1 size line that four passes had
walked past.

⚠️ **What is NOT closed, and is recorded rather than asserted away: tile NAMES do
not clear 4.5:1 on every fill and never have.** Five of the ten are under it, worst
**3.46:1** at the rose container — a fill that has never moved. 15px at 600 is not
WCAG large text, so 4.5 genuinely applies to it. `rects.ts` states the palette's
floor as 3.16:1 and treats 3:1 as the gate, and **the reference ratifies the five
container fills byte for byte while asking for 4.5:1 against them**, so the
document cannot resolve it either. It is in [Still open](#still-open) with its
numbers, and the gate holds the measured floor as a one-way ratchet so it cannot
quietly get worse.

**The two permanent gates are what the suite CAN say about the new scheme, and
they are tests rather than paragraphs:**

- **No computed tile fill is darker than the canvas** (renderer). Nobody caught
  the black-hole fold because every colour assertion was about what a fill
  *equals* and none about where it sits against the ground. ⚠️ **Only
  `kind: 'hidden'` is exempt, and the exemption is written as a PERMISSION rather
  than a fact** — measured, `--tm-hatch-b` is very slightly *lighter* than the
  canvas (0.00755 against 0.00482 relative luminance), so hidden space clears the
  gate anyway `[verified: run 2026-08-17 — COOL-RAMP luminances, both ends moved
  at the suite-style pass]`. What the test then pins is the real claim:
  **nothing on the map is darker than the hatch.**
  ⚠️ **The relation survives the retint STRUCTURALLY rather than by luck, which
  is why the digits above are left as history rather than restated.**
  `--tm-hatch-b` is `--surface-1` by construction and `--tm-hatch-a` is
  `--surface-2`, and the canvas is `--surface-chart`, which sits one step below
  `--surface-1` on the ramp — so the hatch stripes are lighter than the canvas for
  the same reason the ramp is a ramp. **The gate itself held with no iteration**:
  0 of 61 `everyMapFill` rows and 0 of 1313 `everyFill` rows land at or under the
  warm canvas, and the escape hatch the pass named (shrinking the chart's lift)
  was not needed `[verified: run 2026-08-23 — spike]`. **The exact warm
  luminances are not restated because §Derivations does not carry them**; the
  ratios that were re-taken are in [the fold tile](#the-fold-tile-is-tinted-into-its-parent-and-it-has-one-vocabulary).
- **No drawn tile with a short edge of 40px or more is silent** (engine). See
  [the meaning floor](#the-meaning-floor-which-is-what-the-map-actually-cuts-on).

### The Kind mode, REMOVED (2026-08-23)

⚠️⚠️ **THIS SECTION IS A REMOVAL RECORD, AND THE 123 LINES IT REPLACES ARE HELD
BY A TAG RATHER THAN BY THIS FILE.** The Kind colour mode is gone — the second
mode, its six class hues, its ground, its unclassified grey, the segmented
switch, the `1`/`2` keys, the `colourMode` pref and wire field, and the rail's
class word. **User decision, 2026-08-23: "I don't like the Kind feature — remove
it."** The mode was itself an amendment over a v1 non-goal (AGENTS.md's
2026-08-16 note, admitting a Kind mode and a name filter past "no file-type
breakdowns"), so removing it **restores** that non-goal; the name-filter half
survives untouched. Rulings K1-K7 are in `docs/briefs/kind-removal-context.md`.

⚠️ **RESTORATION.** The last commit containing Kind, complete and tested, is
**`8608c6d`, tagged `kind-mode-final`** (gate there: 1896 vitest across 39 files,
85 swift). **The removal is ONE atomic commit — the direct child of that tag** —
titled with `remove the Kind colour mode`, and engine, wire, renderer, toolbar,
keymap, prefs, tokens, tests and docs all move in it precisely so the undo is
mechanical. **To restore: `git revert` that commit, or branch from the tag.** Not
returned by a revert: later code overlapping the reverted regions must be
re-merged by hand, and the contrast and ink sweeps must be re-measured, because
the Kind fills re-enter them.

⚠️ **DELETION SAFETY SURVIVED IN PLACE, AND IT WAS THE WHOLE RISK OF THE PASS.**
Colour and the confirm sheet's `regenerates` chip read **one rule table** —
`classIndexOf` over `EXTENSION_CLASS` + `SPECIAL_DIR_CLASS` in
`packages/engine/src/layout/kind.ts` — so deleting the file with the mode would
have taken a data-safety surface out with a colour feature. K2 keeps the table,
`classIndexOf`, `regenerates()` and `classifyName`; only `KindIndex`,
`computeKindIndex`, `sharePct` and `sizeOf` go. K3 **re-sources** the inspector's
`regenerates` badge, which read `CellWire.kindClass` and would have died silently
(the badge/chip pairing test compares CSS token names only): it now asks the same
injected engine rule the confirm sheet does, so **"one claim from one rule table"
is more true after the removal than before.**

**The one clause of the retired argument worth carrying forward** — the rest is
at the tag — is why a category encoded in colour was allowed here at all: it was
a **mode**, off by default, turned on by name, stated in the toolbar and spelled
out in words in the rail. **A legend the user turned on is not a secret; a colour
scheme nobody asked for is.** K7 (`--tm-smaller` and `--tm-hatch-edge` keep their
values, re-anchored off the retired `--tm-kind-other`) is recorded at
[The greys](#the-greys-and-there-was-a-second-one-until-2026-08-23).
`[verified: source — kind-removal brief, K1-K7; the code state is mid-flight as
this is written]`

### The canvas is still the map's ground

⚠️ **`--tm-canvas` lost a job and kept the important one, and the distinction is
worth stating because a token changed meaning without changing value.** It was
the surface every Kind fill composited over; `--tm-kind-base` is that now. What
`--tm-canvas` still is — and what the fold grey, the hatch and the whole surface
ramp were chosen against — is **the seam colour between tiles**: the 2px of bare
ground in every gap, which is what makes two adjacent tiles read as two tiles
rather than as one mass. It is the ground of the map; it is no longer the ground
of a fill. ⚠️ **The design review halved that gap** (4/3 → 2/2), so the seam is
doing the same job with half the width — which is exactly why the 1px inset
`--tm-tile-edge` stroke landed in the same pass rather than after it.

⚠️⚠️ **AND `--tm-canvas` HAS ITS OLD JOB BACK BY DEFAULT, WHICH IS NOT THE SAME
AS HAVING IT RESTORED.** `--tm-kind-base` was deleted with the Kind mode on
2026-08-23, so there is no second ground on the map at all: `--tm-canvas` is the
seam **and** the only surface any composite is taken over. **The distinction this
section exists to protect is therefore dormant rather than dead** — the paragraph
above is kept whole because the moment anything reintroduces a fill with an alpha,
the question "which ground does this composite over" comes back, and the answer
that was reached the hard way is that *the ground of a fill and the ground between
tiles are two different jobs and a tidy-up that aliases them undoes the change*.
`[verified: source — kind-removal brief, K4]`

⚠️ **`palette.surface` HAS A CONSUMER AGAIN, and the "declared, read, unused"
known-open closes with the fold's composite.** It had none: `--tm-kind-base` took
over as the ground every Kind fill composited over, and the field sat resolved and
unread. (⚠️ That is history as of 2026-08-23 — `--tm-kind-base` is deleted, and
the fold's composite is now the field's *only* consumer rather than its second.)
**Inverting the fold's composite gave it the only job it can honestly
have** — `foldFill(ground, palette)` is `compositeOver(ground, palette.foldAlpha,
palette.surface)`, so *the canvas is the thing every fold is mixed toward*, which
is exactly the "what am I painting over" the field was minted to record.

⚠️ **Stated precisely, because the imprecise version is the one that will be
re-derived**: `palette.surface` is **never assigned to `ctx.fillStyle` and never
fills a rect.** The canvas surface itself is painted by CSS on `.tm-well`, and the
root cell is not drawn at all — *the canvas surface IS the root*. What the field
does now is **derive** a painted fill rather than be one
`[verified: source, views/treemap.ts — `foldFill`, and the single read at the
palette]`. That distinction is the whole reason the old known-open said "read,
unused" rather than "dead".

### The measured overlap, recorded so nobody "fixes" it

**The accent is the same hue family as branch 0, by construction.** The closest
tile fill to `--accent` is the **violet leaf `#6B52C4` at ΔE 13.54**
`[verified: run 2026-08-18]` — "the same colour family", and roomier than the
sunburst's own recorded overlap (ΔE 7.4). ⚠️ **It was ΔE 7.29 at violet d3 until
the design review**, and the ramp collapse bought the gap rather than a nudge
doing it: deleting d3 deleted the nearest fill.

This is **survivable for exactly one reason, and it is the same reason that one
was: the accent never lands on a tile.** Hover is an edge and it is not even the
accent any more; selection is an edge; the accent's four jobs all live in the
chrome — and job 4, added by ruling 21, is the crumb row's ↑, which is chrome by
construction: it is a `<button>` in a 34px strip and `views/treemap.ts` cannot
read a stylesheet at all. **If a tile fill ever takes the accent, this number is
the one that
bites — not the depth-4 one that was nudged.** That sentence is what the firewall
test exists to hold.

It is written down because it looks like a bug to anyone who measures it, and the
obvious "fix" — moving the violet ramp off the accent — would relabel a fifth of
every disk to solve a problem the edge rule already solves.

### Two floors, and they answer two different questions

**The honesty floor asks whether a tile can be POINTED AT. The meaning floor asks
whether it can SAY ANYTHING.** They are separate numbers with separate
derivations, the layout cuts on whichever is higher, and only the first of them
existed before the calm pass. The second is what took the confetti out.

`minTilePx` is **3**, and it is the honesty constraint rather than a performance
one. It is **the short edge, in CSS px, that a kept tile is guaranteed.** Below
it a tile is not clickable, not hoverable and visually indistinguishable from the
gap beside it — so drawing it would put a thing on screen that the user can see
and cannot reach. Anything under the floor is folded into a `smaller items` tile
instead, **which is reachable**: it is hoverable, selectable and keyboard-reachable
in the tree, and clicking it locks the rail onto the folder it is the tail of.
That is the difference between a chart that hides things and one that says it is
hiding them. ⚠️ **"Clicking it zooms to its parent, where the floor frees its
children at the larger scale" was true until the design review and is not now** —
see [clicking a fold](#clicking-a-fold-locks-the-rail-and-it-no-longer-moves-the-map)
for what replaced it
and what that costs.

> ⚠️ **The three-numbers escalation is RESOLVED, and the resolution is the
> geometry rather than a ruling on which number was right.** The sunburst
> carried three different claims about one quantity — a design floor of 0.6°
> (`--chart-min-sweep`), a format ceiling of 0.5° in `snapshot-format.md`'s
> worked example, and a runtime default of 0.35° in `main/prefs.ts` — and at the
> shipped default an inner-ring arc came out **sub-pixel, narrower than the
> stroke drawn beside it**. That was escalated and never settled, because every
> candidate answer traded one ring against another: an angle is a different
> number of pixels at every radius, so no single angle can be the floor for a
> wheel.
>
> **A rectangle has no radius, so the trio collapses into one number.** `minTilePx`
> is an absolute length in the same units the user's pointer moves in, it means
> the same thing at every depth, it is the only threshold the layout consults,
> and it rides the wire so the CLI and the app cannot disagree about it. It gets
> **no Settings control** (ruling 7): it is the honesty floor, design-owned, one
> number.
>
> **It is absolute, not a fraction of the parent** — the same choice the sunburst
> made and for the same reason. A relative threshold lets a deeply nested level
> fill with slivers; an absolute one gives every level a ceiling of `area / floor`
> tiles.

⚠️⚠️ **"A BOUND ON SLIVERS, NOT A PROMISE OF NONE" IS RETIRED FOR REAL TILES, AND
WHAT REPLACES IT IS A PROMISE.** The sentence was exactly right about what an
AREA floor can do, which is why it stood for the whole branch — and it stood one
pass too long. `SLIVER_MIN_PX = 40` now **guarantees the short edge, in DRAWN CSS
px, of every kept `kind: 'node'` tile** `[verified: source,
packages/engine/src/layout/treemap.ts]`. ⚠️ **The synthetic tiles are exempt on
purpose and the exemption is the rule's own logic**: a `'smaller'` or `'hidden'`
tile can still be thin, because the only instrument the rule has is *folding an
offender into its parent's tail* — and **a fold is nobody's child and a hatch is
not a name**, so neither can be folded. A 22px fold is therefore still reachable
on the map, which is why `LABEL_MIN_WIDTH_ROT` had to rise with it (below).
⚠️ **And `expandSmaller` turns the rule off entirely**, on the same footing as
every other floor: it means what it says.

⚠️⚠️ **THE EXEMPTION WAS CHALLENGED BY LAUNCH QA, THE FIX WAS BUILT TWICE, AND IT
WAS REFUSED — read this before rebuilding it, because the cost is real and the
fix is not.** QA found **21 GB across 973 items** in sub-40px folds on the real
volume, and the engine tripwire, widened to every kind, reported **55 sub-40px
folds, 51 of them silent, holding 50.62 GB, worst aspect 410,660:1** on the mock
`[verified: run 2026-08-17]`. Both attempts were rejected on their own output:

- **A fold can only grow by taking a drawn tile.** Unguarded it **inflates** —
  reaching a labelable size while carrying somebody else's bytes, which breaks
  **area IS the bytes**, the one claim this product cannot break; on an
  adversarial one-giant-child tree the loop eats a 10 TB tile and the map becomes
  one grey rectangle. Guarded so its area is genuinely its own, it **mislabels**:
  the existing geometry fixture hands a 7,100-byte fold a 162,900-byte file,
  leaving `3 smaller items` over a rectangle that is 96 percent one file, with
  `foldLargestNodeId` naming the tile the reader has just lost.
- **Guard against both and the rule fires ZERO times on the mock**, because every
  kept tile clears the 8,100 px² meaning floor while a mute fold is under it by
  definition. **A rule nothing exercises is worse than no rule.**
- The reason is **structural rather than a constant to pick**: a fold is handed
  the space left over once the level's real tiles are laid, and that space is thin
  *because* it is small — 1600x2.1 for a 3,400 px² remainder. It must tile the
  remainder exactly, and a squarer block leaves an L-shape squarify cannot be
  handed.
- ⚠️ **What makes paying this defensible is ruling 9, and it is a PROPERTY rather
  than an accident.** "The bytes are disclosed nowhere else" is true of the
  **canvas** only: `views/inspector.ts` builds the rail's rows by walking
  `parentCell` **with no geometry test at all**, so a `'smaller'` row contributes
  its `foldedCount` and its bytes whatever its rect came out as. **A zero-area
  fold is still a row you can see, arrow to and hear spoken.**
  `[verified: source — inspector.ts:288, rect-hittest.ts:240,246]` The inspector
  enumerates; the canvas is drawn to scale; a remainder that is 0.04 percent of
  its level is invisible on a scale drawing **because it should be**.
- **Zero-dimension cells therefore stay.** Both hit-test predicates open with
  `if (!(cell.w > 0) || !(cell.h > 0)) return false`, so such a cell is
  unhittable — and it is exactly what carries the disclosure into the rail. A
  future pass that tidies zero-area cells away deletes the disclosure with them.
- ⚠️ **If it is revisited, `≥40px` is the wrong criterion.** Head-to-head,
  `labelMode(w, h) !== 'none'` wins: a 40x60 fold is square and still mute, the
  40px floor leaves 8 silent folds anyway, costs about twice the node tiles, and
  eats a top-level branch at the shipped viewport.

The derivation below is kept because it is still what `minTilePx` MEANS, and
because the reason no area floor could ever have delivered this is the
transferable half:

The layout cuts on **area**, because squarify decides a tile's proportions and
the fold decision is made before it runs — there is no width to threshold yet.
Area is converted to a short edge through an assumed aspect ratio: for a tile of
area `A` at aspect `p`, the short edge is `sqrt(A / p)`, so `shortEdge ≥ E` iff
`A ≥ p · E²`. **`p = 4` is the one measured number**, chosen against a sweep at
1600×1000 and 3840×2160: at `p = 2` the 200k mock left 12 of 767 kept tiles
(1.6 percent) under a 3px short edge, and at `p = 8` one of 400 — where a fifth
of the map's tiles had been folded away to buy it `[verified: source,
packages/engine/src/layout/treemap.ts; sweep run 2026-08-16]`. Nothing kept is
annihilated by the gap either — the layout never takes more than a quarter of a
slot edge — so a zero-area tile no hit test can match cannot be produced.

⚠️ **The sub-percent tail that used to be measured here is GONE, and the test
that asserted it was replaced rather than relaxed.** The old figure was 4 kept
tiles of 569 under the short edge at depth 3; under the meaning floor that
population is **empty**, so the honest thing to assert is the floor that emptied
it. The derivation above is not dead: it is still what `minTilePx` *means*, it
still binds any caller that asks for a larger floor, and it is what the map would
fall back to if the meaning floor were ever taken out.

⚠️⚠️ **THE SLIVER TAIL IS NON-MONOTONIC IN THE FLOOR, AND THAT MEASUREMENT IS
WHAT FINALLY SETTLED THE QUESTION.** Raising the meaning floor from
2816 to 8100 made the worst aspect ratio **worse** — 4.9:1 → **15.8:1** — because
**the floor bounds AREA and squarify decides how that area is spent on edges**, so
handing it a larger minimum area can hand it a worse tail. **No area floor can
forbid a sliver**: a child holding 0.7% of a 1600×1000 canvas is 11,200 px², 1.38×
the floor, and whether squarify spends that on 89×90 or on 31×338 depends on where
the row it closes happens to break. The alternatives were weighed and are recorded
at the constant — an analytic area bound is sound only against the worst case and
at E=40, L=1600 would fold a square 200×200 tile; post-layout absorption keeps the
bytes but cannot grow the fold's RECT to cover the sliver's, leaving either a hole
in the canvas or a fold whose area no longer matches its bytes, **in a chart whose
whole claim is that area IS the bytes.**

⚠️⚠️ **AND THE TRIPWIRE THAT RECORDED IT WAS ASSERTING THE DEFECT'S EXISTENCE.**
The bound was loosened to a blow-up guard, `expect(shortest).toBeLessThan(40)`,
and the number was printed on every run — which was right about printing and
wrong about the direction. **Written as a blow-up guard, read as a quality gate**,
it would have gone red the day the map got *better*. It is now inverted
(`>= SLIVER_MIN_PX`), and the aspect bound is a **measured** 8:1 rather than the
96:1 the rule analytically implies, because the implied bound is weaker than the
40 it replaces.

**What the rule does**: squarify, find the lowest offending tile, truncate the
kept run as a **PREFIX**, rebuild the folds from per-source descriptors,
re-squarify. Prefix truncation is what keeps every other property intact — the
kept run stays a prefix of a size-descending range, so the fold is still one
subtraction per source, `foldLargest*` is still exact because the boundary only
moves UP the array, the tail is still never read, and the areas still fill the
rect exactly because a truncated child's area lands in its own source's fold.
**Termination is STRUCTURAL** (each pass is strictly shorter); `SLIVER_MAX_PASSES`
bounds the WORK, not the correctness, and the last pass swaps the one-at-a-time
cut for the exact area bound so a pathological parent settles in one step.

Measured, and none of it adjusted to taste
`[verified: run 2026-08-17 — `engine-treemap-explode.test.ts` and
`engine-treemap-perf.test.ts`, each printing its own figures]`:

| | Before | After |
|---|---|---|
| worst aspect (exploded fixture) | 15.8:1 | **4.5:1** |
| shortest short edge, three viewports | 22.21 px | **53.57 px** |
| tiles, exploded fixture | 206 | 205 |
| the shipped map | 73 cells, smallest short edge 26.84 px | **72 cells, 56.73 px** |
| layout median | 0.154 ms | **0.154–0.164 ms — flat** |
| 4K depth-6 | 0.434 ms | 0.445–0.467 ms |

**Perf is flat because the loop re-squarifies only the levels that contain a
sliver, over a truncated prefix, reading nothing.** ⚠️ **The ≥40px gate test's
`if (short < 40) continue` became an ASSERTION** — the rule makes the gate's
antecedent universal. 525 tiles, none under 40, thinnest 42.52 px.

#### The meaning floor, which is what the map actually cuts on

⚠️⚠️ **IT IS `8100 px²`, AND THE DERIVATION IS ABOUT SLOTS WHERE THE GATE IT
KEEPS IS ABOUT DRAWN PIXELS. THAT MISMATCH IS THE WHOLE OF WHY IT IS NOT 7744.**

It was `88 × 32 = 2816` — `LABEL_MIN_WIDTH × LABEL_MIN_HEIGHT_NAME`, the area at
which a tile first earned its own name. **Round 1 of the design review's launch QA
found what that bought**: tiles between 40 and 87px wide drawing unreadable
middle-elided stubs — `Gro...ers`, `q...v`, `2...s`, `D...r`, `1...`
`[verified: launching 2026-08-17]`. That is finding 6 exactly, a tile large enough
to demand attention and give none. The cause was `LABEL_MIN_WIDTH_NAME = 40`,
reverse-engineered to make the ≥40px visual gate hold unconditionally — it bought
the theorem by **drawing garbage instead of folding**.

So the name threshold went **40 → 88**, the review's own number: `'name'` is the
SHORT-tile mode, not the NARROW-tile mode, and a 40-to-87px-wide tile says nothing
and therefore folds. **The floor then had to rise to keep the gate**, and 88² is
not enough:

> `min(w,h) ≥ 40` already gives `h ≥ 20` and `w ≥ 16`, so `labelMode` is silent
> exactly inside the box `[40, 88) × [40, 88)`. **But the floor is tested on the
> layout SLOT and the box is in DRAWN pixels.** `pushDeflated` takes exactly
> `TILE_GAP` off each edge at this size (the quarter-clamp cannot bind above 4px),
> so a tile inside that box came from a slot inside `[42, 90) × [42, 90)`, whose
> area is under `(LABEL_MIN_WIDTH + TILE_GAP)² = 8100`. **At 7744 an 88×88 slot
> clears the floor and draws at 86×86 — inside the box, silent, with an 86px short
> edge the gate says must speak.** 8100 is the smallest value that closes it.

It is written as the number `8100` with the inequality asserted in the test, so a
future gap re-tune fails loudly rather than relaying the map silently.

⚠️ **And it is a THEOREM about slots and a MEASUREMENT about tiles**, because
squarify's realised slot can differ from the ideal area the floor was tested
against — so the gate test **counts offenders rather than claiming a proof**.
Zero, over four viewport/depth combinations and four trees, and the margin is
real: the smallest `max(w, h)` among gate-eligible tiles runs **91.75 / 95.17 /
95.92** against the 88 required `[verified: run 2026-08-17]`.

⚠️ **`MEANING_FLOOR_D1`'s halving is RETIRED and the constant is kept as a seam.**
The first level used to take half the floor — 1408 — on the argument that the
depth-1 tiles are read as a SET rather than as a collection of labels, the map's
opening sentence about the volume, and a top-level folder dropped for holding
under a tenth of the disk would make that sentence wrong in a way no zooming
corrects. **At half of 8100 a depth-1 slot of 64×64 draws at 62×62 — silent, with
a 62px short edge, at the level a reader looks at first.** So it now equals
`MEANING_FLOOR`, and the constant survives with the rule any future relaxation
must obey written at it. `explodedFloorFor` keeps its separate identity for the
same reason: "an exploded level is cut on the full floor" is true independently of
whatever depth 1 does.

So the number the layout consults is
`meaningFloorFor(depth, minTilePx) = max(areaFloorFor(depth, minTilePx), 8100)`.
It is a maximum of a monotone function and a constant, so it is still monotone in
`minTilePx` — the property the honesty floor's own test rests on — and
`expandSmaller` still zeroes all of it. ⚠️ **"Monotone" is WEAKLY monotone, and
two tests used to say "strictly fewer".** The threshold's monotonicity is the
proved half; the tile COUNT is a tripwire, and it measures **72, 72, 72, 72, 67**
and **60, 60, 60, 60, 56** across the sweep `[verified: run 2026-08-17]`. Both
assertions held, and both comments now say *weakly* — which is the honest split
once a re-squarifying loop sits between the floor and the count. `[verified: source,
packages/engine/src/layout/treemap.ts — `MEANING_FLOOR`, `MEANING_FLOOR_D1`,
`meaningFloorFor`]`

**The effect, across three passes: 682 cells → 130 (the calm pass) → 73 (the design
review) → 72 (the short-edge rule)** at the shipped viewport
`[verified: run 2026-08-17 — 198,842 nodes → 72 cells]`. At 2480×1440 depth 4 it is
167 cells; at 3840×2160 depth 6, 313. ⚠️ **The last step cost one tile and bought
the thinnest one 30 pixels** — 26.84 → 56.73 px.

⚠️ **`minTilePx` IS NOW INERT INSIDE THE APP, and that is a ruling rather than an
accident.** `areaFloorFor` tops out at 1024 px² at the app's clamp ceiling of 8,
so the meaning floor dominates the whole 2..8 range and moving the knob changes
no tile: the cell count at 2 and at 8 is **31** either way `[verified: run
2026-08-17 — app-ipc-contract.test.ts]`. ⚠️ **The short-edge rule did not wake it
up either**, which was the live question when `SLIVER_MIN_PX` landed: the layout
consults `max(SLIVER_MIN_PX, minTilePx)`, and 40 dominates the app's whole 2..8
clamp, so the equality holds at both ends and ruling 7 is unaffected.
**The number stays**, because it is the
honesty-floor *concept* rather than a tuning — it is what the short-edge promise
is stated in, the CLI passes values well past the app's clamp, and
`expandSmaller` zeroes every floor. It is inert *in the app*, not gone. **The
contract test pins the inertness as a tripwire**: the day a floor re-tune wakes
it up, those equalities break and the old monotonic assertion comes back.

#### The fold tile is tinted into its parent, and it has ONE vocabulary

⚠️ **The fold was a black hole and is now a tint of the folder it is the tail
of.** `--tm-smaller` `#2A2C33` on the then-`#0E0F13` canvas measured **1.37:1** — so the
one object on the map that means "there is more here" was drawn as an *absence* in
it. The fill is now

```
tint = compositeOver(<the parent's OWN fill>, --tm-fold-alpha 0.55, --tm-canvas)
dots = --tm-fold-dot (white 10%), on a 5px square lattice, over the tint
```

so a fold stays visibly in its parent's colour family and the **texture** is what
says "not one thing, many". `[verified: source, views/treemap.ts — `foldFill`,
`foldGround`, `createDotPattern`]` A depth-1 fold has no painted parent — the root
cell is never drawn — and resolves from its own branch instead, which is exactly
what lets an **exploded** fold say which half of the map it belongs to.

⚠️⚠️ **AND "ITS OWN BRANCH" WAS `-1` AT EVERY ROOT FOR A WHOLE PASS, WHICH MADE
THE LAYOUT ROOT'S OWN TAIL A GREY SLAB EVERY TIME THE USER ZOOMED.** Launch QA
measured it at **426x468 px, about a third of the canvas, sitting inside a teal
branch** `[verified: launching 2026-08-17]`. `branch: -1` is honest at the **scan**
root — a volume's tail belongs to no one branch, and this is the one fold read
against bare canvas — and it is wrong at every other root, because **the user
zoomed by clicking a tile, that tile has a hue, and its remainder belongs to it**.
The engine's `ownTailOrdinal` hands the layout root's own tail the branch the zoom
inherited, so **`-1` now survives at the scan root alone**; the explosion's second
fold is the same tile and moves with it, which is what keeps the two folds of an
exploded, zoomed map agreeing about the hue of the frame they are both inside.

⚠️⚠️ **THE COMPOSITE RAN THE OTHER WAY FOR A WHOLE PASS, AND THE DEFECT IS THE
BEST EXAMPLE ON THIS BRANCH OF A FINDING WHOSE LETTER LANDED AND WHOSE EFFECT DID
NOT.** It was `compositeOver(--tm-smaller, 0.55, <the parent's fill>)` — a NEUTRAL
laid *on* the parent — which satisfies "the parent's hue at 55%" as a sentence and
**has no stable sign**. `--tm-smaller` is L\* 48.51 and the ten branch fills run
L\* 37.51–68.91, so the grey sat *inside* the family: a fold came out lighter than
the violet container (Y 0.1306 v 0.0982) and the rose container (0.1400 v 0.1120),
level with the violet leaf, and darker than the other seven. **Three of ten
advanced out of their branch and seven receded into it** `[verified: run
2026-08-17]`, which is why it read as incoherent rather than merely wrong — **a
treatment whose direction depends on where it is drawn is not a treatment.**
The new direction cannot do that: **the canvas is below every fill in the family**,
so a 55% mix towards it is darker than the fill for all ten, by construction.

**The price is recorded rather than lost.** Contrast against the canvas falls from
**4.05:1 to 1.605:1–3.189:1**, and that is accepted *because the canvas is not the
ground a fold is read against*. Against its parent, where it actually is read, it
is a visible step: **1.68:1 to 2.53:1 at ΔE 19.57–33.59** `[verified: run
2026-08-17, CIE76]`. The "no tile fill darker than the canvas" gate still holds and
now holds **structurally** — tints land Y **0.0380–0.1248** against the canvas's
0.00482 — and it says by how much: the darkest fold is `fold over branch 0` →
**`#382d6c`, Y 0.03800, 7.88× the canvas** and 5.03× the hatch.

⚠️⚠️ **EVERY FIGURE IN THAT PARAGRAPH THAT NAMES THE CANVAS IS A COOL-RAMP
MEASUREMENT, AND THE ONES THAT NAME THE PARENT ARE NOT.** Decision D4 froze the
ten branch hues, so **the tints themselves did not move at all** — `#382d6c` is
still the darkest fold and the ΔE 19.57–33.59 against the parent is untouched,
because both ends of it are fills. What moved is the ground: `--tm-canvas` went
`#0E0F13` → `#1D1A16`, so every *ratio against the canvas* fell. Re-measured
`[verified: run 2026-08-23 — spike]`:

- **Nothing is darker than the canvas, and it took no iteration.** 0 of 61
  `everyMapFill` rows and 0 of 1313 `everyFill` rows land at or under the warm
  canvas.
- **The darkest fold's headroom, in RAW RELATIVE LUMINANCE (not contrast):**
  `everyMapFill` **4.20× → 2.35×** and `everyFill` **5.62× → 3.13×**, and in both
  sweeps **the worst-case row's NAME did not change**, which is the property the
  pins protect. ⚠️ **Name the unit wherever either appears** — on the same pair
  the WCAG contrast figure is a different number by nearly a factor of five, and
  this repo has confused the two in its own records.

⚠️ **AND "THE DARKEST THING ON THE MAP IS NOT A FOLD" IS RETIRED — IT IS A FOLD
AGAIN, AND THAT REVERSAL PREDATES THE SUITE-STYLE PASS.** The claim was Kind
mode's unclassified tile at the alpha floor, **`#2f323c` at 6.66×**. The
style-reference pass raised that floor 0.25 → 0.55 and lightened the grey
(ruling 15), so the tile composites much lighter and **the violet fold took the
title back**. The sentence is kept because a future retune still needs to know
that *which* object binds this gate has changed twice, and the answer is not
stable. `[verified: source — docs/briefs/styleref-context.md]`

⚠️ **The styles sweep that should have caught this was GREEN WHILE CHECKING
NOTHING**: it composited `--tm-smaller` over the parent, which is the direction
nothing paints, so it measured a colour the product never produces. It now
composites the parent fill over a resolved `--tm-canvas`, with `--tm-smaller`
swept separately as the branchless fold's flat fill — strictly wider than before,
so dropping it from the composites did not drop it from the firewall.

**The dot lattice's spacing is 5px and the number the trap lives in is the ABSENCE
of a √2.** `createDotPattern` sits directly beneath `createHatchPattern`, which
needs that factor because its mark is a diagonal; a square lattice's spacing *is*
the tile side, so copying the neighbour would space these 41 percent too far apart
while looking entirely correct. Five, because it is two dots across the narrowest
tile allowed to carry a label.

⚠️ **The darkest treatment on the map is now HIDDEN SPACE'S ALONE** (it read "the
dark near-black" against the cool ramp's canvas), which is the second half of
the same fix: a reader had no way to tell "there is more here, ask me" from "these
bytes were never surveyed" except by hovering. `--tm-smaller` itself is re-pointed
to `#78726B` (`#71737B` until the suite-style pass mirrored it warm) — see
[the greys](#the-greys-and-there-was-a-second-one-until-2026-08-23).

⚠️ **`--tm-smaller` KEEPS its job-shape and LOSES most of its job, and it was
held rather than re-pointed when the composite inverted.** Inverting the
composite took it out of every tinted fold, leaving **two readers**: the
**branchless fold** (`branch: -1` — ⚠️ **the SCAN root's own tail and no
other**, the one fold read against bare canvas rather than inside anything, which
keeps FLAT `--tm-smaller` and would otherwise be drawn at 55% of itself) and the
**rail's fold dot**. ⚠️ **On a ZOOMED map the first reader disappears entirely**
— that root's own tail carries the branch the zoom inherited — so away from the
scan root nothing on the canvas wears this token at all. It was not re-pointed
*then* because `--tm-smaller-contrast` had been derived from it twice and the
two-greys separation is documented against it: **re-pointing a token whose
remaining uses are both correct, in order to invalidate two derivations that are
also correct, is cost with no benefit.**

⚠️ **The suite-style pass DID move the value — `#71737B` → `#78726B` — and that
is not a counter-example to the paragraph above.** It is the warm mirror (L\* and
a\* held, b\* negated), applied to the whole neutral family at once, and **both
derivations moved with it IN THE SAME COMMIT**: `--tm-smaller-contrast` became
`#A7A099` by the group's unchanged +18 L\* recipe, and the two-greys separation
was re-measured rather than carried. **The argument was never about the digits**
— it is about not invalidating a correct derivation for no gain, and a mirror
that re-derives both ends together gains the whole suite's temperature.

**One vocabulary, four surfaces, and the last `objects` is gone.** The fold's words
live in `lib/scan-copy.ts` and every surface that can import them does
`[verified: source]`:

| Composer | Says |
|---|---|
| `foldTitle(n)` | `1,204 smaller items`; **`1 smaller item`** at one; **`unattributed remainder`** at zero |
| `foldContextTitle(n, contextName)` | the same, plus ` in {name}` |
| `foldLargestLine(name, size)` | `largest Xcode.app 28.7 GB` |
| `closedLeafSubtitle(n, size)` | `96 items, none over 4.2 MB` |

**The singular is a real case** — a fold of one happens wherever a parent kept all
but its smallest child — and **zero is a different tile rather than a fold of
nothing**: pure residual, bytes a parent's children do not account for, where
`0 smaller items` would read as a bug in the counter.

⚠️ **`lib/speech.ts`'s `LABELS.fold` was DELETED, not corrected**, and that is the
interesting half. It was a fixed pair of strings, `{ text: 'smaller objects',
spoken: 'smaller objects' }`, and **a fixed pair cannot say `1 smaller item` or
`unattributed remainder`** — so the old spoken sentence also said the same fact
twice, once as a category and once as a count (`smaller objects, 1,204 items, …`),
because the category carried no number. `spokenFold` reads the composer now.
**The four-spellings known-open in [`tasks.md`](tasks.md) is closed by this**, and
the two surfaces that *cannot* import a renderer module — `main/scan-service.ts`'s
`labelForKind` and the CLI's dump — are pinned **against the composer by test**
rather than against a literal, on the precedent `main/prefs.ts` set for the depth
default.

#### Clicking a fold locks the rail, and it no longer moves the map

⚠️⚠️ **THE FOLD NO LONGER RE-ROOTS, AND THE COST IS RECORDED RATHER THAN
GLOSSED.** `zoomTargetNode` used to send a click on a fold to the fold's **parent**,
and this document argued for it at length: rooting there gives the folded children
the whole viewport, so most of them clear the floor and appear. **The mechanism is
real.** What it costs is that clicking a small grey rectangle at the edge of a
frame **lurches the whole map** to the frame the reader is already inside — a
gesture whose outcome is "the thing you clicked is gone and everything else
changed" is not one a reader repeats.

So the fold answers `-1` there and the gesture dispatches `actions.focus(owner)`
instead — **ruling 2's inspector lock, reached with the mouse**, since
`store.highlightId` is `hoverId ?? focusId` and the rail already honours it. No new
mechanism and no new state. `foldFocusNode` prefers `explodedNodeId` over the
parent cell, because on an exploded map those are different folders: a promoted
level puts two parents' children in one rect, so the second fold's `parentCell` is
the root and following it would answer with the volume — the one subject the reader
can already see. `[verified: source, views/treemap.ts — `foldFocusNode`]`

⚠️ **What it costs, stated: the rail then lists the PARENT's drawn children plus
the fold's own row, and does NOT enumerate what is inside the fold.** Before, the
re-root at least made the folded children appear on the map. This gesture is now
the only way to ask about them and **the answer it gives is one level short** — so
the deferred rail-children item in [`tasks.md`](tasks.md) is load-bearing on it.
**The "closed by geometry" ruling retires with the gesture**: the px floor no
longer frees a fold's children by anybody clicking anything.

#### An all-grey interior is an accepted outcome

On a real startup volume `Applications` renders as a single fold tile reading
`85 smaller items` over `71.4 GB`, because at the width that column gets, not one
of its children clears the meaning floor `[verified: launching 2026-08-17]`.

**That reads honestly and it is not a failure to draw something.** It is the map
declining to draw eighty-five rectangles it could not label, and saying so in
words and a number. The fold is a real destination — pointing at it says what is
in it, and clicking it locks the rail on the folder it belongs to. ⚠️ **What that
locked rail can say is one level short of what is inside the fold**, which is the
cost recorded at the gesture above and is the strongest form of this section's
"one click away". **Texture at that size is the point**: the tint plus the dot
lattice says "many small things, ask me", which is exactly what is there. The
alternative is the confetti the floor exists to refuse, and a reader cannot tell
eighty-five unlabelled rectangles apart either.

### Explosion: a tile holding four fifths of the volume stops BEING the map

⚠️ **The design review's finding 1, and the one that changed the picture most.**
At the volume root a real startup disk drew **one home-folder rectangle over 80.3
percent of the canvas**, with everything real inset inside it — a frame around the
map rather than a member of it `[verified: launching 2026-08-17]`.

**At the LAYOUT ROOT only, a dominant DIRECTORY holding `EXPLODE_SHARE_PCT` (70)
or more of the basis is not drawn: its chain-resolved children are promoted into
the root's own squarify, beside the root's other children.**
`[verified: source, packages/engine/src/layout/treemap.ts]`

- **70 is measurement, not taste.** It gives the two rules a clean non-overlapping
  band — `[70, 90)` explodes, `[90, 100]` reads through — and the measured startup
  volume sits at **80.75–80.90 percent across eighteen cached snapshots**, which
  the 90 percent chain cannot reach `[verified: run — Phase-0 spike]`. At 50 it
  fires on ordinary folders at half the basis, and the rule re-fires at every zoom
  root, so the conservative value is the default.
- **The merge is one linear pass over two descending runs, ties promoted-first**,
  because squarify's "big things first" premise has to hold across *both* sources:
  a promoted-block-then-others order packs the map into two slabs with a visible
  seam.
- **Conservation becomes exact PER SOURCE PARENT**, which is the load-bearing
  part. One rect holds two parents' children, so the single tail subtraction
  becomes two, and the identity is asserted directly rather than left to a generic
  per-parent sum that would pass just as happily if the two tails had been computed
  against the wrong parents and cancelled. **The map therefore draws TWO folds**,
  and each keeps `descend`'s "the node whose tail it is" convention for its
  `nodeId`, so they cannot collide on `rect-transition`'s `${kind}:${nodeId}` key.
- **Branch assignment moved from the layout index to the SOURCE ORDINAL.** They
  agree on every map that does not explode — kept children are a prefix of one
  range, and the non-exploding digest is byte-identical — and they diverge the
  moment two parents share a rect: promoted tiles all take the dominant child's
  ordinal, so twenty-six tiles that are one branch of the volume come out one hue
  instead of five.
- **`expandSmaller` disables it**, for the same reason it disables the
  read-through: "lay every child out" has to include the frame that was skipped.

⚠️ **The exploded wrapper has NO TILE, and that is a real cost.** It cannot be
hovered, selected, marquee'd, staged or zoomed into from the map; **the breadcrumb
is its only route**. That is recorded as a known-open in [`tasks.md`](tasks.md)
rather than argued away — a folder holding four fifths of the disk being
unreachable by pointing at it is a gap, and the trade is that the alternative was
a folder holding four fifths of the disk being the *whole picture*.

⚠️ **`explodedSizeBytes` is NOT ≥70 percent of `rootSizeBytes`, and no surface may
compute "percent of the map" from that pair.** The share test is applied to the
**dominant child**; the field carries the **end of that child's read-through
chain**, each link of which holds at least 90 percent of the last — so a chain
three links long lands at about two thirds of the root. On the real shape the pair
reads ~67 percent against an explosion threshold of 70. **The numbers are not
wrong; the sentence joining them would be.** The rail divides its child rows by
`rootSizeBytes` and names the ROOT in the row copy, so a root-child is never spoken
as "N percent of alex"; the crumb row's read-out divides by the SCAN's own total.

⚠️⚠️ **THIS PARAGRAPH WAS ALREADY HERE AND TWO SURFACES DID IT ANYWAY, WHICH IS
WHY THE FIX IS STRUCTURAL RATHER THAN A CORRECTED EXPRESSION.** Launch QA found
both at an exploded root `[verified: launching 2026-08-17]`:

- **The crumb row read `explodedSizeBytes ?? rootSizeBytes`** and so published
  **"{smaller} · 78% of {volume}"** on a row whose subject is the map's root —
  the volume asserted to be 78 percent of itself. The read was defended as
  "about what the canvas is mostly showing", and nothing else on that row is:
  the trail ends on the map's root, `aria-current` is on it, `upTargetFrom`
  navigates away from it, and **the exploded folder has no crumb and no tile
  anywhere in the window** (the cost recorded two paragraphs up). It is
  `rootSizeBytes` now — byte-for-byte what the status bar publishes as
  `in view` — and the test binds the two read-outs **to each other** rather than
  each to a constant.
- **The rail's 30px headline was the exploded child over a list that conserves to
  the map's root.** Every row was already divided and named correctly; what was
  never said is that **the list is a different thing from the heading**, and a
  figure above a list is that list's total everywhere else in this panel because
  everywhere else it is. The fix **states the second number instead of correcting
  the first**: making the headline the map's total would put it under the
  promoted folder's name and over an `Add to bin` button that stages the smaller
  figure, and the name, the figure and the button moving together is exactly what
  the exploded subject exists to guarantee. `listBasisLine` fills the stats slot
  the item count vacates at an exploded root, **in BYTES and never a share**,
  because of this paragraph.

**`MapFacts` no longer DECLARES `explodedSizeBytes` at all** — the forbidden pair
cannot be joined by a hand that only holds one of them — and a test reads the
type as text to keep it that way. **A prohibition a type can enforce should not
be left to a paragraph**, which is the transferable half of this.

⚠️ **And the refusal moved from arithmetic to IDENTITY.** The crumb row refuses
to state a share of a thing against itself, and it asked `bytes >= total` — which
holds only while the two are exactly equal. The two numbers are recomputed by
different paths, so a residual landing one byte low sails through and prints
**`>99% of {volume}`**: the same falsehood clamped into looking sensible.
`scan.rootId === map.rootId` is asked first now, with the numeric guard behind
it. **A guard on a measurement of X is not a guard on X.**

⚠️ **And `contextName` — the `in {name}` an exploded fold wears — names the
DOMINANT CHILD, never the end of its chain.** It looks like a bug and is a proved
decision: the fold also holds **the siblings the read-through stepped past**, and
those live inside the dominant child and *not* inside the chain end. Naming the
chain end would be a containment claim about a set that does not fit in it. The
test proves it rather than asserting it — on the fixture, the fold's largest item
is inside the dominant child and demonstrably not inside the exploded node. The
two coincide whenever the dominant child does not itself read through.
`[verified: source, shared/ipc.ts — `CellWire.contextName`]`

### No headers over void: a tile the layout closed says what is in it

⚠️ **The review's finding 3.** A folder the layout stopped descending into was
drawn as a flat rectangle **indistinguishable from a file** — and where the
descent stopped after a header had been reserved, the header framed nothing at
all. A tile closed by **any** of the five gates — the depth cap, the adaptive
area gate, no room left after its header, the cell budget, or a whole interior
that folded — now draws as a **closed leaf** carrying `closedCount` and
`closedLargestBytes`: `96 items, none over 4.2 MB`.

**The question that line answers is the only question worth asking about a
rectangle you cannot open**: is there one big thing in there, or a hundred small
ones. **The count can arrive without the size** — everything inside can be zero
bytes, and `none over 0 bytes` is a sentence about nothing — so the composer takes
a nullable size and drops the clause.

**A `'name'`-mode tile can never be a parent, so the review's "closed leaf"
arrives by construction as well as by gate.** `'name'` reserves its whole 20px
threshold as a header, so its interior is `h − 20 − pad` against an `h` under 48,
which can never seat the adaptive gate's two meaning-floor slots. A `'name'` tile
**is** a leaf; there is no header strip for a hit test to find, and no layout in
the suite produces one as a parent `[verified: run 2026-08-17]`.

### A whole-interior fold vanishes — except at depth 0

⚠️ **Finding 5.** Where the only thing a parent would draw inside itself is its
own fold, it draws **nothing** and becomes a closed leaf instead. Closing there
loses nothing: the parent's tile stays on screen carrying its own fill, its own
name and its own size, and the fold it swallowed was only repeating them. A frame
around one grey rectangle is a hole with a border.

⚠️⚠️ **DEPTH 0 IS EXEMPT, AND THE EXEMPTION IS AN ORCHESTRATOR RULING.** That
argument needs a **parent tile**, and at depth 0 there is none — the root cell is
never painted. Suppressing there leaves a **blank canvas**, which is
indistinguishable from a failed scan and contradicts this document's first claim
about this chart: *every pixel of the canvas is a file or a folder.* One grey tile
saying how many is a small true statement; nothing at all is not a statement. The
two cases are genuinely different, so this is principled rather than a carve-out,
and the reasoning is in the code beside the condition. (A hidden tile sharing the
rect is the other exemption, because suppressing there would stop the first level
adding up.)

### The read-through: a chain of one-child folders is drawn once

⚠️ **A chain of one-child directories is a chain of identical rectangles.** Each
link costs a level of the depth budget and a ring of padding and says nothing the
link above it did not: four levels of
`Library/Application Support/Vendor/Data` is one piece of information drawn four
times, and it is the shape real volumes are full of. It is also exactly what the
first launch QA found — depth 3 spending two of its levels on the `Users` → home
chain — and what moved the default depth to 4. **The calm pass fixes the cause
rather than the symptom: the layout reads THROUGH the chain and spends those
levels on the first place the tree actually branches.**

**What merges.** A directory whose **dominant first child holds at least 90
percent of its basis** is read through, and the child's children are laid in the
parent's interior. Five conditions bound it, and each is a decision
`[verified: source, packages/engine/src/layout/treemap.ts — `hoistStep`,
`hoistChain`]`:

- **90 rather than 100**, because a wrapper is rarely exactly alone and a stray
  `.DS_Store` beside a 40 GB folder should not stop the read-through. Raise it
  towards 100 for "only true only-children"; lower it to read through harder.
- **The basis is the node's size, plus hidden space at the scan root.** ⚠️
  **Hidden space blocks a read-through, and honestly so**: a folder holding 92
  percent of what the walk managed to attribute but 80 percent of the real total
  does not hoist, because the map would otherwise open inside it and leave the
  unattributed fifth of the disk undrawable. The honest-accounting claim outranks
  the calm picture.
- **A dominant FILE never hoists.** A 40 GB disk image inside a folder holds 100
  percent of it, and reading through to it would replace the folder's whole
  interior with nothing at all. The chain exists to skip wrappers, and a wrapper
  is a directory.
- **At most eight links**, which is a bound on a pathological tree rather than a
  budget — the rule terminates at the first branch on its own, and the longest
  chain 90 percent admits on the 200k mock is four.
- **`expandSmaller` disables it entirely.** "Lay every child out" has to include
  the chain links, or the CLI's dump would be missing precisely the directories
  the map skipped.

**Skipped links consume no depth**, which is the whole gain: `maxDepth` is spent
on information instead of on wrappers.

**Conservation does not notice.** It is still the one tail subtraction against
the *original* parent, so the fold simply carries more — the skipped siblings and
every link's own residual as well as the small children. Nothing new is added up.
This is also the one new *shape* of fold the calm pass introduced: a wrapper that
owns bytes and is read through can owe a residual while folding no children at
all.

**The identity stays the wrapper's, and the label carries the chain.** The tile
is the wrapper's rect, its `nodeId` and its bytes; `Cell.hoistedNodeId` records
that its interior belongs to something below it. What changes is the **name
line**, which reads `Users › alex` — the tile telling the truth about what is
drawn inside it `[verified: source, views/treemap.ts — `displayName`,
`HOIST_SEPARATOR`]`.

⚠️ **The DRAWN label is two lines now, not one string, and the design review is
why.** `Users › alex` set at one weight on one line makes the wrapper and the
leaf equally loud, when only one of them is what the reader is looking at. Where
the tile is tall enough (`'prefix-name-size'`, ≥88×64), the chain draws as a
**prefix line** — `LABEL_PREFIX_PX` 11px at 55 percent, middle-elided — **above**
the leaf name at full weight, with the size line beneath. **The leaf name is the
half that survives** when only one line fits: `labelPrefix` and `labelLeafName`
are separate functions for exactly that reason. `displayName` keeps composing the
one-string form because it is what ⌘F matches — see the ⌘F consequence below.

Three consequences of the composed identity:

- **The separator is U+203A and never a slash**, because `hoistedNames` starts
  *below* the tile rather than at the volume root, so `Users/alex` would be a
  path that is not one. It is the same mark the trail uses for the same relation,
  and it is punctuation rather than an emoji, so the house rule is untouched.
- **The SIZE line stays the wrapper's bytes**, because the rect is the wrapper's.
  A size line naming the innermost link's bytes would be a number that did not
  match the area it was printed in.
- **⌘F matches the composed name**, so typing `alex` finds the `Users › alex`
  tile. That is what the tile says, so it is what the filter matches.

**Staging acts on the wrapper — the label's FIRST name.** ⌘-click, the marquee,
⌫ and the rail's button all address `cell.nodeId`, which is `Users` and not
`alex`. That is the honest answer for a tile whose rect and whose byte count are
the wrapper's, and it is the conservative one: the wrapper is the larger claim,
so a user who stages it cannot be surprised by getting *less* than they saw. It
is worth knowing because the label names two folders and only one of them is the
subject; the inspector names the subject, in words, on hover.

**Zoom and up both behave as though the run were one step.** Clicking the tile
re-roots on the wrapper, which re-hoists and draws the identical picture — so a
zoom is idempotent across a run rather than a wasted level. The trail draws the
run **as one cluster** and ⌘↑ **skips it**, because an "up" that landed on a
crumb the map read through would spend a keystroke and redraw the same tiles;
both are specified in [`accessibility.md`](accessibility.md), and neither takes
the user past the volume root.

### The greys, and there was a second one until 2026-08-23

⚠️⚠️ **THIS SECTION'S TITLE WAS "and there are two of them for two different
reasons", AND THE SECOND GREY HAS BEEN DELETED — so the PAIR ARGUMENT that most
of what follows is about is RETIRED, not fixed.** `--tm-kind-other` was the Kind
mode's unclassified bucket and went with the mode (user decision, 2026-08-23).
There is **one grey on the map now**: `--tm-smaller`, the fold. Everything below
about holding two greys apart — the ΔE ladder, the raised-pair derivation, the
three near-misses — is **kept as history and is no longer a live constraint**,
because a constraint between two tokens ends when one of them stops existing. It
is worth every line it takes: the pair went ΔE 7.72 → 15.28 → 15.50 → 10.59 →
19.80, **swapped ends on the way**, and came within ΔE 3.12 of rendering "there is
more here" and "I do not know what this is" as one colour in the accessibility
palette. **The next time two neutrals in this file are asked to mean two things,
that is the record of what it costs to keep them apart.**

⚠️ **RULING K7: `--tm-smaller` KEEPS ITS VALUE `#78726B`, AND ITS DERIVATION IS
RE-ANCHORED RATHER THAN LOST.** The token was last argued *against
`--tm-kind-other` (ΔE 19.80, the two-greys rule); with that reference gone it is
anchored to its own measured property, which is the one the tile actually has to
have: **fill legibility, 3.65:1 on the canvas** `[verified: run 2026-08-23]` —
"still a tile rather than a hole", 2.35× the canvas's luminance. Nothing about
the value moved; only what it is measured against.
`[verified: source — kind-removal brief, K7]`

| Token | Value | What it is |
|---|---|---|
| `--tm-smaller` | `#78726b` | **a real node.** The fold. Clickable, inspectable, keyboard-reachable. |
| ~~`--tm-kind-other`~~ | ~~`#494339`~~ | ⚠️ **DELETED 2026-08-23** with the Kind mode. Was the unclassified bucket. |

⚠️ **Both values are the suite-style pass's warm mirrors** (L\* and a\* held, b\*
negated) of `#71737b` and `#3f444f`. ⚠️⚠️ **AND THE SECOND OF THOSE WAS ALREADY
STALE IN THIS DOCUMENT BEFORE THE PASS: this table read `#4a4e59`, which is TWO
LIFTS BEHIND.** The unclassified grey went `#3A3D45` → `#4A4E59` (calm pass) →
`#565A66` (style-reference ruling 15) → `#3F444F` (the 2026-08-18 colour-system
ruling) → `#494339` (warm mirror). **Nothing went red at any point, because the
tests pin the hex and this document narrated a retired pair** — the same defect,
found the same way, as the `+27.59 L*` lift recorded at
`--tm-kind-other-contrast` below. **A value moved and four narrations did not.**
`[verified: source, tokens.css; ruling P10]`

`--tm-smaller` is the fold tile — the `smaller items` bucket described in
[`snapshot-format.md`](snapshot-format.md). It is grey because it has **no single
branch to take a hue from**, not because it is inert. It is a real destination:
pointing at it says what is in it, clicking it locks the rail on the folder it
belongs to, and the keyboard can reach it.

⚠️⚠️ **IT WAS `#2A2C33` AT 1.37:1 ON THE CANVAS, AND THAT IS THE DESIGN REVIEW'S
FINDING 4: THE ONE OBJECT MEANING "THERE IS MORE HERE" WAS DRAWN AS AN ABSENCE.**
The old entry defended the darkness — "quiet, because it is a tile a reader should
be able to skip past, and it is labelled in words" — and quiet is right while
*invisible* is not; 1.37:1 is below the threshold at which a rectangle reads as a
rectangle. `#71737B` measured **L\* 48.51, 4.05:1 on the canvas, C\* 4.75**
`[verified: run 2026-08-17]`. The tile a reader may skip past is now a tile
a reader can *see* in order to skip past it. ⚠️ **That 4.05:1 is a measurement of
the TOKEN on the canvas, and after the composite inverted it describes only where
the token is still painted flat** — the branchless fold and the rail's dot. **A
fold inside a branch does not wear `--tm-smaller` at all** any more; it wears its
parent's fill mixed toward the canvas, and that is what keeps it from shouting.
⚠️ **And the branchless fold is the SCAN root's own tail specifically** — a
zoomed root's tail takes the branch the zoom inherited — so on any map but the
scan root's, this figure describes nothing that is drawn.
See [the fold tile](#the-fold-tile-is-tinted-into-its-parent-and-it-has-one-vocabulary).

⚠️⚠️ **THE SUITE-STYLE PASS MIRRORED BOTH ENDS AND THE MARGIN NARROWED, WHICH IS
THE NUMBER TO CARRY FORWARD.** The token is `#78726B` (L\* 48.37 — the mirror
holds L\* and a\*, so the lightness barely moves) and the canvas rose to
`#1D1A16` (L\* 9.46), giving **3.65:1** `[verified: run 2026-08-23]`. **Still a
tile rather than a hole, by a wide margin** — the rule is *lighter than the
canvas* and this is 2.35× its luminance — **but the headroom is smaller and the
direction is worth knowing: every future lift of `--surface-chart` spends this
number.**

⚠️ **The neutrality clause survived and its EVIDENCE was wrong for two passes.**
It read "the nearest branch fill is ΔE 26.82 away". At the old `#71737B` the
nearest fill was the teal **container** at **24.06**; 26.82 is the teal **leaf**.
**The row named the nearest fill and quoted the second-nearest's number**, so it
overstated the margin by 2.76 and would have kept doing so through any
revaluation — and nobody caught it because the conclusion never depended on
which. Warm, C\* 4.80 and the nearest of the ten fills is the **teal container at
ΔE 25.09**, so no fold tile can be mistaken for a coloured one at any nesting
level. `[verified: run 2026-08-23]`

**A fold tile and an unclassified tile are two different statements** — "there is
more here, ask me" and "I do not know what this is" — and a reader has to be able
to tell them apart.

⚠️ **Every ΔE in this document is CIE76, and the method is named here for the
first time because the calm pass had to reproduce the old figures before it could
move them.** Plain Euclidean distance in CIELAB under D65 — which is what every
existing number already used without saying so. 7.7, 10.5, 13.79, 10.56, 9.0 and
7.29 all come back exact under it `[verified: run 2026-08-17]`, and **a reader
checking one of them with CIEDE2000 gets a different answer to the same
question** (this pair reads 7.72 under CIE76 and 5.46 under CIEDE2000). Keep
using it, or restate every figure in the file at once.

**The pair has been ΔE 7.72, then 15.28, then 15.50, then 10.59, and is now ΔE
19.80 — and the two ends SWAPPED on the way.** The calm pass lifted
`--tm-kind-other` off dead navy (`#3A3D45` → `#4A4E59`) to buy the first move; the
design review lifted `--tm-smaller` itself (`#2A2C33` → `#71737B`), which took the
fold grey **above** the unclassified grey rather than below it; the
style-reference pass lifted the unclassified grey again (`#565A66`) and narrowed
the pair to 10.59; the 2026-08-18 ruling then darkened it to `#3F444F` and walked
the pair back out; and the suite-style pass mirrored both ends warm to `#78726B`
/ `#494339`, where the pair measures **19.80 at rest** `[verified: run
2026-08-23, CIE76]`. **The gap is carried, not re-argued** — the discipline is
that it is re-measured every time either half moves, and the numbers are the
receipts. The unclassified grey is **ΔE 12.23** from the Kind ground warm (16.56
at the calm pass's values), so an all-unclassified region does not disappear into
the surface it sits on.

⚠️ **The raised pair has now had to be re-derived THREE times, and arithmetic is
the only reason anybody noticed any of them.** `--tm-smaller-contrast` `#52555F`
was originally chosen to rise *towards* the old unclassified grey and stop ΔE
10.5 short; against the calm pass's lift it sat **ΔE 3.12**, worse than the ΔE
4.0 that argument had already refused, so `prefers-contrast: more` would have
rendered "there is more here" and "I do not know what this is" as **one colour**.
`--tm-kind-other-contrast` fixed that. **Then the design review's lift made
`#52555F` DARKER than the new resting value** — an accessibility palette making
its own object harder to find — so it was re-derived to `#9FA2AA`, the same +18
L\* lift the group already uses. **And the suite-style pass mirrored the resting
grey warm, so this half followed IN THE SAME COMMIT** to **`#A7A099`** (L\* 48.37
→ 66.26, a lift of +17.88 against the group's stated +18.0). The raised pair
measures **ΔE 19.68 against 19.80 at rest** `[verified: run 2026-08-23]` — it has
tracked the resting pair to within 0.08 through four revaluations, and **that is
what deriving both ends by one lift is FOR.**

⚠️⚠️ **AND THE FILE HAS ONE COUNTER-EXAMPLE THAT PROVES THE RULE, WHICH IS WHY
THIS PARAGRAPH NOW NAMES THE RECIPE AND NOT JUST THE VALUES.**
`--tm-kind-other-contrast` did **not** follow its base when the 2026-08-18 ruling
moved it, so the shipped lift was **+27.59 L\***, not the +18.0 every other
sentence in the group claims — for five days and two passes, **green the entire
time**, because the test pinned the HEX and the prose narrated the retired pair.
*An assertion that pins an output cannot notice that its input was replaced*
(gotcha 17). Ruling P4 corrects it: the trio takes the +18 L\* recipe from the new
resting values — `--tm-smaller-contrast` **`#A7A099`**,
`--tm-hatch-edge-contrast` **`#877F76`**, `--tm-kind-other-contrast`
**`#756E63`** — and the suite now has value pins on all three raised halves, so
the next resting move turns all three red at once. **Cost of the correction,
stated rather than buried:** `--tm-kind-other-contrast` falls **5.34 → 3.44:1**
on the canvas, still nearly double its own resting value's 1.77:1, which is the
entire job of a `-contrast` pair. `[verified: run 2026-08-23, CIE76]`

⚠️⚠️ **THE TRIO IS A PAIR AS OF 2026-08-23 — `--tm-kind-other-contrast` was
deleted with the Kind mode, which takes the counter-example's SUBJECT out of the
file and leaves its LESSON standing.** The raised group is now
`--tm-smaller-contrast` `#A7A099` and `--tm-hatch-edge-contrast` `#877F76`, both
still the +18 L\* recipe on their resting values, both still value-pinned. **Keep
this paragraph.** The failure it records is not about the token that is gone: a
test that pins an *output* cannot notice that its *input* was replaced, and that
shipped a `+27.59 L\*` lift against a stated `+18.0` recipe, green, for five days
and two passes. The two survivors are pinned the same way and would fail the same
way. `[verified: source — kind-removal brief, K4]`

**The class HUES are not raised** — a fill's colour is its class and its alpha is
its byte share, and both are data. "Other" is the absence of a class, which is why
it may move. ⚠️ **Moot 2026-08-23: there are no class hues.** The half of the rule
that still binds is the general one, stated at
[Increased contrast](#increased-contrast): **hue is data, and retuning data for
contrast makes the chart lie.**

⚠️ **THE ONE RESIDUAL RECORDED HERE IS CLOSED, and it is worth keeping because the
argument that made it survivable is the one somebody will reach for again.** The
Kind ground sat ΔE 2.06 from the old `--tm-smaller`, so an **unclassified tile at
the 0.25 alpha floor** (`#2F323C`) sat **ΔE 3.4 from a fold tile**, where the
scheme before it held those two 13.9 apart. It was argued survivable *geometrically
rather than chromatically*: every tile is bounded by bare `--tm-canvas`, ΔE 12.9
from the ground, so two adjacent greys read as two tiles with a dark seam between
them rather than as one mass. **That argument was leaning on a seam the same pass
then halved** (4/3 → 2/2 gaps), which is exactly the kind of coupling a document
records so it can be checked. The re-pointed fold grey closed it outright, and
the seam is no longer load-bearing for this pair at all. The trade the old note
named — buying the gap back by darkening the ground, at the cost of the low end
of the share scale — is not the one that was taken.
⚠️ **The "28-plus" this paragraph recorded is a design-review figure and has been
overtaken twice.** The style-reference pass raised the alpha floor 0.25 → 0.55,
so the floored tile is no longer `#2F323C` at all, and the suite-style pass
mirrored both greys. **The live figures for the pair are ΔE 19.80 at full share
and 25.03 at the alpha floor** `[verified: run 2026-08-23, CIE76]` — nothing like
the 3.4 the calm pass had to survive, which is the claim this paragraph exists to
make, at whichever pair of numbers is current.

⚠️ **There is no `--tm-free`, and its absence is the treemap in one token.**
`--dv-free` was the sunburst's inert floor — free space, not a node, answering no
question when you pointed at it. **Every pixel of a treemap canvas is a file or a
folder**, so what the wheel drew as an inert floor is now simply the volume's own
capacity bar in the chrome. The old two-greys argument (a lighter grey for the
thing you can interact with, mirrored rather than inverted in the light pair) is
kept in the `--dv-*` group until the cut, and it does not transfer.

### Hidden space is a HATCH, not a hue — and that closes the collision

`--tm-hatch-a` / `-b` / `-edge`: 45-degree stripes in the two surfaces either side
of the canvas, with a dashed edge at `#5A534A`, **2.29:1** on the canvas
`[verified: run 2026-08-23 — spike]`.

⚠️ **The stripes are `--surface-2` and `--surface-1` BY CONSTRUCTION, so they
retinted with the ramp and did not have to be re-derived**: `--tm-hatch-a` is
`#262219` and `--tm-hatch-b` is `#201D18` (cool: `#191B21` / `#141519`). **The
dashed edge did have to be**, and it is the one neutral in the family that took a
deliberate lift rather than a straight mirror: the plain warm mirror of `#4A4D57`
fell under the **2.27:1-on-canvas findability floor** this rim exists to hold, so
it took **+3 L\*** — the smallest lift that restores it — landing `#5A534A` at
**2.29:1**. That lift also spends itself as a bonus one group over: the
`--tm-kind-other` / `--tm-hatch-edge` pair, recorded as having "no margin left"
at **ΔE 4.17**, is now **ΔE 7.05** — widened 69 percent, and the widest that pair
has ever been. `[verified: run 2026-08-23 — spike, CIE76]`

⚠️ **RULING K7: `--tm-hatch-edge` KEEPS `#5A534A`, AND THE BONUS ABOVE IS NOW
UNSPENDABLE RATHER THAN SPENT.** `--tm-kind-other` was deleted with the Kind mode
on 2026-08-23, so the pair that lift widened no longer has two members and the ΔE
7.05 is history. **The value does not move**, because it was never chosen against
that pair in the first place — the pair was the bonus, not the reason. Its own
measured property is the anchor and it is the one the dashed rim has to have:
**edge findability, 2.29:1 on the canvas**, which is what the `+3 L\*` was bought
for. `[verified: source — kind-removal brief, K7]`

Hidden space is the residual — denied subtrees and anything the scan could not
attribute. It is **not an error** (nothing failed) and **not a warning**. It is a
statement that *this app could not do its job here*, which is usually something
the user can fix by granting Full Disk Access.

**The texture does two jobs at two scopes**, and they are one rule: the volume's
`hidden space` residual — the number the product's honest-accounting claim rests
on — and the "resolving" remainder drawn while a scan is still running (decision
5, the provisional map).

> ⚠️ **This is the answer to a problem the sunburst never solved, and the history
> is worth keeping because the wrong fix is the obvious one.**
>
> `--dv-hidden` was `#b0574c` — `--destructive` exactly — on the argument that
> oxblood "reads as a problem without reading as a crash, and is the only hue in
> the ramp's vicinity that no positional arc can ever take". **That was reasoned
> rather than measured, and measuring it showed it was wrong**: scanning the whole
> sweep across all seven rings put `--dv-hidden` **ΔE 2.2** from a real ramp
> colour `[verified: run]` — at the threshold of imperceptible. The chart could
> draw a positional arc visually indistinguishable from the hidden-space arc, and
> a user reading "that red wedge is unaccounted space" might be looking at
> somebody's Media folder.
>
> The accent's mitigation did not transfer, because the accent is only ever an
> *edge* and `--dv-hidden` was a *fill*. And moving the hue was not available:
> every hue in a positional ramp is a position, so there was no free hue to move
> to.
>
> **A hatch is not a hue, so no fill can collide with it however the palette is
> retuned.** The problem is dissolved rather than tuned, and the entry that used
> to sit in [Still open](#still-open) is closed.

**A note on scope, because the two are still easy to conflate.** Hidden space at
the *volume* level and the residual absorbed into a *parent's* fold tile are the
same honesty rule at two scopes, but they are different objects and they are
drawn differently: the fold is grey because it is mostly many small things, and
the volume-level residual is hatched because it is entirely unaccounted for.
**The treatment does not try to express the case where a fold's residual
dominates its small children — the inspector explains that, in words.** Shading
from grey toward the hatch by residual fraction would be encoding a continuous
quantity in a channel that has no room for one.

### The remaining tile treatments

These complete the Phase 0 open list. All three name flags from
[`snapshot-format.md`](snapshot-format.md).

- **`accessDenied`** takes the hatch. It *is* hidden space, at the level where it
  happened rather than aggregated to the volume — the same fact, the same
  treatment, one scope in.
- **`dataless`** (`SF_DATALESS`, evicted to iCloud) keeps its **branch hue** and
  is drawn at reduced opacity, so it reads as *present but not here*. It is
  emphatically not an error colour: nothing is wrong, the file simply is not on
  this disk, and colouring it as a problem would tell people to fix something
  that is working as designed. Its tile is sized by local blocks like everything
  else, so it is small; the inspector is where the apparent size gets explained.
- **`protected`** (SIP or immutable) takes **no colour treatment at all.** It is
  a property of what can be *done* to a node, not of what the node *is*, and the
  palette is about identity. It surfaces as a disabled action and a sentence in
  the inspector. This is the `--fmt-*` rule holding: a hue per value of a field
  is the mistake, and "can I delete this" is a field.

### Increased contrast

`prefers-contrast: more` raises the hairlines, the fold grey, ~~**the unclassified
grey**~~ (⚠️ **deleted with the Kind mode, 2026-08-23**), the hatch edge and — in
the `--dv-*` group, until the cut — the arc
separator, the hover lift and the saturation floor. It pointedly **does not touch the branch hues.** Hue is
data; retuning it for contrast would make the chart lie about which branch a
thing belongs to, which is a worse accessibility outcome than a low-contrast
boundary. The raised values live in tokens.css as the `--*-contrast` group with
their own light pairs, because an accessibility palette is a second set of colour
decisions rather than a lesser one.

⚠️ **It now reaches the map's two DIM levels, and until the fidelity wave it
could not.** `--tm-dim-filter` (0.20) and `--tm-dim-select` (0.45) were constants
inside a canvas routine — design decisions living where no stylesheet and no
media query could see them, which is a shape this document's own governing rule
already forbids. They are tokens, the contrast block **lowers** them to 0.12 and
0.30, and the view reads both through `getComputedStyle` with the old constants
kept only as the fallback for a stylesheet that failed to load — so a missing
token paints a dim tile rather than an invisible one. **The direction looks
inverted and is not**: the alpha belongs to the *dimmed* tile, so lowering it
widens the gap between what matched and what did not, which is what the mode
exists to widen. `[verified: run — renderer-styles.test.ts pins both values,
their ordering and the raised pair]` `[verified: source — the view's read]`
**Nobody has seen the raise on a screen**, which is the half still open.

⚠️⚠️ **THE FIGURE THIS BLOCK WAS PROUDEST OF IS RETIRED WITH ITS SECOND TERM, AND
THE NEAR-MISSES ARE THE PART TO KEEP.** It read: *"The one figure the treemap adds
is a gap rather than a level: the two greys are held apart in the raised palette
as well as at rest. That gap was ΔE 10.5, carried by `--tm-smaller-contrast`
alone; it is now ΔE 19.68 raised against ΔE 19.80 at rest, carried by a matched
pair — `--tm-smaller-contrast` `#A7A099` and `--tm-kind-other-contrast` `#756E63`,
both a +18 L\* lift on their resting values."* `--tm-kind-other-contrast` was
deleted with the Kind mode on 2026-08-23, so **there is no raised pair to hold
apart** — `--tm-smaller-contrast` is a single raised token measured against its own
resting value, and the ΔE ladder ends. A contrast mode that made two categories
harder to tell apart would be worse than not having one, and **it very nearly
did, three times**: the calm pass's lift left the raised pair ΔE 3.12 apart until
the second token was minted; the design review's lift left the *original* raised
value darker than the resting one it was supposed to raise; and the 2026-08-18
ruling moved a resting value whose raised half **did not follow at all**, leaving
the group's stated +18.0 recipe shipping a **+27.59** lift, green, for two
passes. **The first two were caught by arithmetic; the third was caught only when
the suite-style spike measured the recipe against the shipped pair rather than
reading either.** See
[The greys](#the-greys-and-there-was-a-second-one-until-2026-08-23) for
the whole of that near-miss.

⚠️ **The whole trio is re-derived warm and the third member is new to this
paragraph**: `--tm-hatch-edge-contrast` `#877F76` (cool `#6B6F7B`, whose lift was
an unexplained +14.06 rather than the stated +18). It clears
`--tm-kind-other-contrast` by **ΔE 7.01**, which tracks the resting pair's 7.05 —
**the property to watch is the tracking, not the digit.** ⚠️ **The trio is a pair
as of 2026-08-23** and this clearance figure went with the deleted token; what
survives is the property, and it is the transferable one: **a raised palette is
right when it TRACKS its resting palette, not when it hits a number.** ⚠️ **It was caught by
arithmetic and has still never been seen on a display**, which is the shape of
every claim in this block, and the suite-style pass adds a whole palette to it.

⚠️ **The chart is still not the route by which the contrast requirement is met,
and the treemap does not change that.** The sunburst recorded the honest version:
against the ramp's worst case an arc lifted only to 2.7:1, and no amount of
tuning gets a positional rainbow to AA while hue is positional. The treemap's
ten enumerated fills are a better starting point and **have not been measured
against the canvas as a set** — the measured d4 figures above are for *ink on a
fill*, which is a different claim. The requirement is met where it always was:
the keyboard tree and the inspector in [`accessibility.md`](accessibility.md).
This block narrows the gap; it does not close it, and it must not be read as
though it does. *Tracked in [Still open](#still-open).*

## Type

⚠️⚠️ **THREE VOICES, VENDORED, AGAIN.** The treemap revision cut the three
self-hosted woff2 families down to two system faces; **user decision D1
(2026-08-23) reverses that cut**, and Fredoka, Geist and Space Mono ship
vendored under `renderer/assets/fonts/` with their three OFL texts. The suite is
four apps and this is the strongest thing they share.

| Role | Face | Notes |
|---|---|---|
| Display | **Fredoka** (variable, wght 400–700) | The big moments and only those: the wordmark, the refusal, settings, About, the empty states. **Nothing on the chart.** |
| UI | **Geist** (variable, wght 400–700) | Everything that is not a number — the `<body>` default, rows, labels, buttons, the breadcrumb, and the treemap's tile NAMES. |
| Numerics | **Space Mono** (static 400 / 700) | Every byte count, percentage, item count, path, date and the tile's SIZE line. Tabular figures. |

**Each stack keeps its full system tail one comma away, and those tails are
load-bearing rather than decorative** — `--font-display` falls back through
`system-ui`/`-apple-system`, `--font-ui` through `system-ui`/`-apple-system`/
`BlinkMacSystemFont`, `--font-num` through `ui-monospace`/`SFMono-Regular`/
`SF Mono`/`Menlo`. With `font-display: swap`, **every failure mode degrades to
precisely the two system faces the retired scheme shipped.** A tidy-up trimming a
"redundant" fallback is the edit that turns a missing woff2 from invisible into a
Times New Roman window. `renderer-styles.test.ts` pins that the tails are really
there. `[verified: source, tokens.css type group and fonts.css]`

⚠️ **The tombstone's argument is not re-litigated here, because it has already
been answered in the file it was written in.** `fonts.css` carried the cut's
reasoning and closed by requiring any future phase wanting a brand face back to
answer its paragraph; **the answer is in that file's header**, in the commit that
vendored the faces. The short form: the tombstone's case was **reliability**, and
vendored same-origin files preserve it entirely — what zero files actually beat
four files on is narrower than its sentence implied (hashing, `base: './'`
rebasing, the `file://` first-paint swap, and the corrupt-install state), and
those four are re-accepted as the price of suite identity. **The tombstone's
design is now this file's fallback behaviour.** It lost on identity, not on
engineering. Read it before proposing the cut a third time.

**The display role stays deliberately small, and that restraint was never about
the face** — which is why it survived the cut and survives the return unchanged.
**An app that sets its whole UI in a rounded display face reads as a toy, and
this one is telling somebody their disk is full.** The display role dresses
refusal headlines, settings, About and empty states — the moments where the app
is speaking to a person rather than reporting a number — and **it appears nowhere
on the map.** ⚠️ **`--font-display` is a real face again rather than a
`var(--font-ui)` alias**; the hop is gone and `.display` resolves to Fredoka,
which is the face it was written for. **The size and tracking of the recipe do
not move with it** (`--fs-3xl` 34 / `--fw-semibold` / `--tracking-display`
−0.02em): the face is ADDED to that recipe rather than replacing it, and **the
nine-step ramp does not move at all** — suite-style ruling 1, the fonts alone
carry the identity.

**`--font-num` is the widest role and the one to get right.** Every byte count,
percentage, item count, path, date and every tile's size line is set in it — one
voice for one kind of fact, so a number is recognisable as a number before it is
read.

⚠️⚠️ **AND SPACE MONO IS A CONSTANT 1.65% WIDER THAN SF MONO, WHICH IS NOT
TRIVIA IN THIS PRODUCT.** It measures **6.7320 px/char at 11px** against the
6.6226 this repo had pinned for `ui-monospace` `[verified: run 2026-08-23 — real
woff2, headless Chrome, and confirmed over CDP against the built app with
`document.fonts` loaded]`. The treemap's label ladder binary-searches against
measured advances, so **anything modelling the mono advance is RE-MEASURED
against the shipped face and never scaled** — the ladder re-chooses per tile, so
a scaled number is a different answer wearing the same units. ⚠️ **The models
were green while wrong** for exactly as long as nobody re-measured them, which is
gotcha 17's shape and is why the re-measurement was mandatory regardless of gate
colour.

### There is no centre label, and the number moved to two places

⚠️ **The centre-label rule is retired with the hub.** It read: "the specific
temptation to resist is the centre label — it is the biggest single piece of type
in the result view and it is a byte count, so it is Space Mono like every other
number." A treemap has no centre. The rule's *substance* survives and is
restated for the geometry that replaced it. ⚠️ **Note that the quotation names
Space Mono and is again naming a real face** — it was retired for the geometry
(no centre), never for the typeface, so the fonts' return does not revive it.

- **The status bar carries the number** — `12.4 GB in view` at rest, the
  selection's total when there is one, the scan's counters while a walk is
  running. It is the numeric face for the whole line, because every state it has
  is a figure with a word or two around it.
- **The inspector carries the detail** — the subject's size, its share of its
  parent, and its share of the map's root named by name.
- **No tile label ever takes the display face.** A tile's name is the UI face
  (Geist) at 15/600 and its size line beneath it is the numeric face (Space
  Mono), both painted on canvas. `--tm-label-size` and `--tm-label-weight` are
  where those live, because a tile label's size is a treemap decision even though
  no stylesheet reads it. ⚠️ **This rule became load-bearing when the faces came
  back**: it is the sentence that keeps Fredoka off a map made of thousands of
  rectangles, and it was written when the display face was an alias of the UI one
  and cost nothing to hold.
- ⚠️ **THERE ARE FIVE LABEL MODES, NOT TWO, AND A TILE BELOW ALL OF THEM SAYS
  NOTHING AT ALL.** The old rule read "name at ≥88×32px, name and size at ≥88×48px,
  silent otherwise", and the design review's finding 6 was that the middle of that
  range — a mid-size tile with no label — is the map's largest silent population.
  `labelMode(w, h, hasPrefix)` answers, in this order
  `[verified: source, packages/engine/src/layout/treemap.ts]`:

  | Mode | Needs | Draws |
  |---|---|---|
  | `prefix-name-size` | ≥88 × ≥64 | the chain prefix, the leaf name, the size |
  | `name-size` | ≥88 × ≥48 | the name and the size |
  | `name` | ≥88 × ≥20 | the name only, at `LABEL_NAME_PX_COMPACT` **13px**, middle-elided |
  | `rot-name` | ⚠️ **≥40** × ≥88 | the name turned **−90°**, running up the tile's long side; **no size line** |
  | `none` | — | nothing |

  **`rot-name` is the mode with no header at all**: the engine reserves nothing for
  it, because a rotated line runs down the side rather than across the top, and its
  `maxWidth` is the tile's HEIGHT rather than its width. It is what stops a tall
  narrow sliver from being one of the silent ones.

  ⚠️⚠️ **`LABEL_MIN_WIDTH_ROT` WENT 16 → 40, AND IT IS PINNED EQUAL TO
  `SLIVER_MIN_PX` RATHER THAN CHOSEN.** Two faults met at that number. The
  arithmetic one: the rotated glyph box needs `3 + 11 + 3 = 17px` and the gate was
  16, **so every rotated label on the map was drawn one pixel wider than its strip
  and clipped**. The structural one: `labelMode` is asked about **every** cell
  regardless of kind, so the short-edge rule alone does *not* remove rotated
  slivers — **a 22px FOLD is nobody's child and cannot be folded.** Setting the
  gate to `SLIVER_MIN_PX` makes the rule statable in one sentence: **any tile
  narrow enough to be silent is narrow enough that only a synthetic can be there.**
  The renderer imports the engine's constant and asserts its own requirement
  against it rather than spelling a second number, and at 40–87px wide it centres
  the glyph box in the strip with the pad as a floor — a fixed 3px inset would run
  the name down the extreme edge. `[verified: source]`

  **`name`'s 13px is the engine's constant and not the renderer's**, because the
  *constraint* is: the strip is `HEADER_HEIGHT_NAME` = 20px and the renderer sets a
  label 6px below its top, so the shipped 15px line needed 21 — one pixel short on
  **every named tile in the map**. 13 gives `6 + 13 = 19`, a pixel to spare, and it
  lives beside the strip height so a future re-tune has one place to look.

  A name truncated to three characters is noise, and noise on a map made of
  thousands of rectangles is the failure mode the thresholds exist to prevent —
  which is why the width threshold for `name` went **40 → 88** and the meaning floor
  went **2816 → 8100** in the same fix. See
  [the meaning floor](#the-meaning-floor-which-is-what-the-map-actually-cuts-on).
- ⚠️ **A label above the threshold but too long for its tile ELLIPSIZES, and it
  used to be squashed.** `fillText`'s `maxWidth` condenses a string horizontally
  at any ratio it is given, so a 40-character folder name in a 90px tile was an
  unreadable smear still claiming to be the whole name — which is the same
  failure the threshold above exists to prevent, arriving one size up. The old
  note argued that a binary search per label was too expensive for a repaint; the
  premise was right and the conclusion was wrong, because **the search does not
  belong in the repaint**. A label's available width changes when the map or the
  well changes and never otherwise, so the truncated string is cached beside the
  fill and keyed on that width — a ⌘F keystroke repaints the whole base and
  measures nothing. It is invalidated on a **resize** as well as a map change,
  because a window dragged only taller leaves every width identical while the
  label *mode* flips. `[verified: source, views/treemap.ts — `truncateToWidth`]`
- ⚠️ **A SIZE that does not fit is DROPPED, not cut, and the asymmetry with the
  rule above is the point.** A truncated name still identifies its folder:
  `Application Sup…` is the thing you were looking for. A truncated number is
  worse than silence — `12.…` is not a number, and `1.2…` is a number **wrong by
  three orders of magnitude** — and the whole product is a claim about numbers.
  The tile keeps its name, the rail still has the exact figure. It is measured
  once per cell per width inside the existing label cache, and the painter skips
  an empty size line rather than drawing it, which also saves two font reparses
  per tile. `[verified: source, views/treemap.ts]`
- ⚠️⚠️ **THREE LINES, THREE RULES, AND THE THIRD ONE IS NEW: THE EXTRA DROPS
  TOO.** A name **ellipsises** (a cut name still identifies its tile), a size
  **drops** (a cut number is a wrong number), and the third line — the closed-leaf
  subtitle, `96 items, none over 4.2 MB` — now **drops** rather than truncating,
  for a third reason: **a cut sentence is not wrong, it is noise.** The shipped
  build printed seven of them (`372 items, none ov…`, `69 items, n…`), and across
  a map made of thousands of rectangles **that is most of why it read busier than
  the mock at the same information content.**
- ⚠️ **THE HOIST PREFIX DROPS WHOLE LINKS OFF THE FRONT INSTEAD OF ELIDING INSIDE
  A NAME.** `Containers › co…ta › vms › 0 ›` cut *inside* a name and destroyed the
  one part that identified it — **which is the label-stub finding arriving through
  a new door.** The drawn prefix now prints **at most the last two links whole**,
  with the front dropped and marked by one ellipsis: `… › vms ›`. ⚠️ **The cap is
  on what is DRAWN only**: `displayName` stays uncapped and still carries the whole
  chain, **so ⌘F still matches the composed name a reader never fully sees** —
  which is the rule that keeps the filter's 20-percent dim honest. ⚠️ **And this
  is a RENDERER cap, deliberately not a traversal one.** `HOIST_MAX_LINKS` fell
  8 → 3 in the same pass for its own reason (8 was unsupported by any measurement;
  the longest chain 90% admits on the 200k mock is 4 and the real volume's is 2) —
  but **capping traversal to shorten a label would treat a symptom in the wrong
  layer.** `[verified: source]`

Sizes are always spelled the same way everywhere they appear — `12.4 GB`, one
decimal, a space before the unit, never raw bytes.

**`font-variant-numeric: tabular-nums` on every numeric class is a correctness
requirement, not a refinement.** The inspector re-renders on every mouse-move.
With proportional digits a value going from 1.1 GB to 9.8 GB changes width, so a
number that is only changing its *meaning* also changes its *position*, and a
column of them never lines up. The glyphs must be the same width.

⚠️ **And it has been doing three different amounts of work without ever changing,
which is why it is stated as a requirement and not as belt and braces.** With
Space Mono vendored it is belt and braces for the face (state 1, and state 3
now); through the treemap revision `--font-num` was a *system stack* with no
vendored face to be belt-and-braces for, so the fallback case the sentence hedged
against was the **only** case (state 2). ⚠️ **State 2's reading is still the one
that matters, because the system tail is what renders if the woff2 never
arrives.** No state has ever made it safe to drop: **a monospaced face and
tabular figures are not the same guarantee**, and the second is the one this rule
needs. `[verified: source, base.css `.num`; tokens.css `--font-num`]`

Scale: **10 / 11 / 12 / 13 (base) / 14 / 16 / 20 / 26 / 34 / 44**. ⚠️ **That line
is the pre-style-reference ramp and it is stale** — the shipped scale is
**nine steps**, `--fs-caps` 11 / `--fs-xs` 11 / `--fs-sm` 12 / `--fs-base` 13 /
`--fs-body` 13.5 / `--fs-body-lg` 15 / `--fs-lg` 18 / `--fs-xl` 19 / `--fs-3xl`
34, and the rule is that *if a size is not in that table it does not exist in the
app*. Four names were **deleted** rather than revalued (`--fs-2xs` 10,
`--fs-md` 14, `--fs-2xl` 26, `--fs-display` 44), so each surviving call site was
a decision somebody had to take. `[verified: source, tokens.css type ramp]`
⚠️ **The ramp did not move at the suite-style pass and was refused explicitly**
(ruling 1): it is pinned twice, coupled to the painter's fit arithmetic, and the
suite's own ten-step scale was considered and declined — **the fonts alone carry
the identity.**

Uppercase micro-labels take `--tracking-caps: 0.13em`.

⚠️⚠️ **THAT VALUE WAS WRONG HERE FOR THE WHOLE TREEMAP BRANCH AND IS RIGHT AGAIN
AS OF THE FONTS COMMIT, WHICH IS EXACTLY THE CLASS OF DEFECT THIS DOCUMENT MUST
NAME AT ITS SITE.** The shipped value was **0.10em** from the treemap revision
until 2026-08-23, and this line said 0.13em throughout. It is 0.13em again — not
because the line was maintained, but because the value came back to it. **A rule
that is right again by coincidence looks exactly like a rule that was
maintained**, which is why the round trip is written out:

> **0.13em** (Cast Gorilla, tuned for Geist's caps) → **0.10em** (treemap
> revision — the recorded case was literally *"0.13 was tuned for Geist and Geist
> is gone"*) → **0.13em** (suite-style pass, Geist restored).

**The 0.10em argument expired the commit Geist returned**, so ruling P9 puts the
move in the FONTS commit rather than the colour one: **a tracking value tuned for
a face travels with that face, and the two must never be two commits apart.** No
test pinned 0.10em, checked before moving `[verified: run 2026-08-23]`. This site
joins `index.html:14` and `renderer-element-contract.test.ts:217` in the
right-again-by-coincidence class (suite-style open item 2).

⚠️ **`--tracking-display` does NOT move with it, and that is not an oversight.**
It is **−0.02em**, which is the style reference's own value for its own top step
and was adopted on the reference's authority rather than on the system face's —
so unlike the caps value it never rested on a premise Fredoka's return
invalidates. **Cast Gorilla's −0.01em for Fredoka is the sibling value and is
deliberately not copied back**: this app's top step is 34px and Cast Gorilla's
was 44, and tracking is a function of size as much as of face. ⚠️ **The retired
reason recorded here — "because it is now the system face at 44px, which wants a
different number" — is doubly stale**: the face is Fredoka again *and* display
size has been `--fs-3xl` (34) since the style-reference pass, so a reader
checking the derivation against a 44px specimen will not find one.

**The tile label's 15px is deliberately not in this scale** — it is painted on
canvas and lives with the other treemap decisions as `--tm-label-size`.

## Space, shape and elevation

**Spacing** is a 4px base — 4, 8, 12, 16, 20, 24, 32, 48 — named by step rather
than by use, so one token can serve padding and gap without lying about one of
them.

**Radii are Cast Gorilla's tight utility scale**: chips 6 · controls 9 · cards
11 · the window and the chart well 12 · pill 999. BooksyBear retuned this scale
downwards for a reason that does not apply here — every millimetre of corner
radius crops a millimetre of cover artwork. Nothing in DriveShark is artwork.
What this app is, is a dense instrument panel, and the utility scale is what the
house already uses for one: soft enough to satisfy §3.5, tight enough that a row
of controls beside a chart reads as machined.

**The TILE radii are a separate, tighter pair**, and there are two of them rather
than three: `--tm-radius-1` **4px** at depths 1–2 and `--tm-radius-deep` **3px** at
depth 3 and below, plus a per-tile rule the renderer applies from the measured
rect — **0 below `--tm-radius-min-h` 14px tall**. A small rectangle two pixels from
its neighbour is not a card, and the utility scale would round it into a lozenge.
`--tm-radius-2` is deliberately **not** minted: a second name holding the same
value is two places to change one decision.

⚠️ **All four of those numbers moved with the design review's gutter, and the
squaring cutoff is a REVERSAL of this document's own "not a token" rule.** Radii
tightened 5 → 4 and 4 → 3 because the gutter halved and the tiles they round are
smaller; the squaring cutoff rose **12 → 14** because **the number that has to stay
drawable is the SEAM's corner** (`r − 0.5` on a rect two half-widths shorter), not
the fill's. And it became a token, against the hairline-scale exemption below, on
the rule the edge widths already set: **a number the renderer reads is an
interface, and an interface is a token whatever its magnitude.**

**Tile geometry is the engine's, restated in CSS rather than owned by it.** Gaps
(**2px between siblings, 2px from depth 4 down**), padding (**12 / 10 / 8** by
depth) and the label thresholds are exported constants in
`packages/engine/src/layout/treemap.ts`, and the `--tm-*` tokens are the same
numbers where a stylesheet can see them. **When they disagree the engine wins**,
and the token file is the one that is wrong. ⚠️ **The two gap names survive their
values coinciding**: the depth distinction is the design's and the equality is one
tuning's, so `gapForDepth` stays rather than collapsing into a constant.

**`--tm-well-pad` (8px) is CSS precisely BECAUSE it must not be the engine's.**
`padForDepth(0)` staying **0** is what makes "every pixel of the canvas is a file
or a folder" true; the breathing room at the edge of the map is a property of the
well, not of the layout. It is spent as a **margin** on `.tm-well` — padding is
inert against an `inset: 0` absolutely-positioned child, and the margin is not what
the view sets inline.

**Every shadow carries `--ring-inset`, a hairline highlight, because a pure-black
shadow on a very dark surface is invisible.** That is the whole reason the token
exists and why it is paired with every elevation step. ⚠️ **This read
"near-black" against the cool ramp's `#08090B` and the reason survives the warm
retint intact** — `#1A1714` is lighter, so the shadow has marginally more to
work against, and the highlight is still what makes an elevation step readable.
The shadows and `--ring-inset` were already suite values and did not move.

**Two control heights and no others**: 34px on the page, 28px in the titlebar,
which is what the 44px macOS strip forces. A row of controls at 33, 34 and 32px
is the kind of two-pixel disagreement that reads as misalignment without ever
looking like a bug, and no amount of tuning padding fixes it permanently — so
heights are *fixed* and padding is inline-only, which is a width decision and
always should have been.

## Component recipes

### The three button tiers

**Geometry is identical across all four tiers by construction, not by everyone
remembering.** Height is fixed at `--control-h` with the label flex-centred;
padding is inline-only; and **every tier keeps a 1px border even when it is
transparent**, so a modifier can turn one on or off without moving the label a
pixel. Nothing may ever change `border-width`.

| Tier | Treatment |
|---|---|
| Primary | accent fill, `--text-on-accent` ink. At most one per view, picker excepted. |
| Secondary | the base: a hairline border, no fill. |
| Quiet | no border, no fill; a hover wash is the whole affordance. |
| Destructive | the quiet tier in `--destructive` ink. Never a fill. |

**Hover is a fill change and nothing else** — no size, no border-width, no
translate. A control that moves under the pointer is a control that can be missed
on the way to being pressed. Cast Gorilla's `:active { translateY(1px) }` is
deliberately not carried over; the press is carried by the wash and by the thing
happening. Disabled is centralised as `opacity: 0.38` plus a cursor change, which
is two independent signals and dims fill, ink and border together.

### The picker row

72px, because it is two lines of text plus the capacity bar with the Scan button
centred against all three. The picker is a list of five things rather than a
chart of a million, so the row is allowed to be generous where the inspector's is
not. A volume name truncates rather than wrapping — the row height is fixed, and
a wrapped name would push the capacity bar out of it.

**The scan happens in the row**, not on a new screen: the volume list is the
context for what is happening, and throwing it away to show a spinner loses that.
The row keeps its name, its capacity and its place in the list, and gains a
progress fill and a Cancel. One `data-state` attribute drives all of it, so the
fill and the label cannot disagree about whether a scan is running.

**A scan with no honest denominator gets no fill.** While the scanner is still
enumerating there is no percentage to show, and a bar at an invented percentage
is the one thing this product must never draw — it is the same rule as the
visible `hidden space` residual, one surface over.

### The scanning map is provisional and non-interactive

**While a scan is running the map is a picture of "we are still counting", and it
is deliberately less than the spec asked for** (ruling 6, decision 5).

The spec's scanning state shows a live map building itself, with a `reading
<path>` line in the toolbar. **The frozen scanner contract cannot feed either.**
It sends counters and per-top-level-directory subtotals — "a counter, never a
tree" — and no current path at all, by design, because a path stream is a
per-file IPC message and the scanner is one-shot and silent for a reason. Neither
half is a missing feature: **both are things this app would have to invent, and
an invented number on a scanning screen is exactly what the product exists not to
do.**

So: **a depth-1 map of the top-level subtotals with a hatched remainder,
counters and progress in the status bar, and full interactivity at
`scan:ready`.** The hatch is the same texture hidden space uses, which already
means "these bytes are real and not yet attributable" — the most honest thing
available for the part of the disk nobody has counted yet.

**The scanning map wears the settled map's visual language rather than one of its
own** — the same gaps, the same label thresholds, the same branch ramp. A
scanning state with its own language is a language the user learns and unlearns
forty seconds later.

**What it must not become is an animated guess.** Ticks are eased over
`--dur-scan-tick` and **paired by NAME rather than by position**, because the
subtotals are running and entries change places mid-scan — a positional key would
ease two unrelated folders into each other, which is the same lie the rescan cut
exists to prevent, arriving at 10 Hz. **And with no subtotals to draw, the whole
well is hatched**, which is the correct picture rather than a fallback.

**The lost toolbar line is a recorded divergence from the spec, not an
oversight.** It is written down here because `reading <path>` is the sort of
detail somebody re-adds from the spec without checking whether the data exists.

### The inspector panel

Fixed width at **320px**, because its content is label/value pairs whose values
are byte counts in a monospace face: the width is set by the widest number it
must show without wrapping, and that does not change with the window. A
fractional rail would reflow the numbers every time the window resized, under a
cursor that is mid-sweep.

⚠️ **320 rather than 380 since the treemap revision**, per the spec's fixed rail.
The argument for the width is unchanged and 380 was always generous for it; what
changed is that there is now a toolbar and a status bar competing for the same
window. The narrowing also deleted the responsive override the token used to have
— at the minimum window a 320px rail leaves the well 628px, so the rule that
shrank the rail at 1180px had nothing left to buy `[verified: run — 980 − 320 −
2×16 = 628]`.

**Row height is exact rather than a minimum.** The rail re-renders on every
mouse-move, and a row that grew to fit a long name would make the whole panel
change height under the pointer. The name truncates; the row does not move.

**The inspector is pinned to HOVER, and `focusId` is the deliberate lock**
(ruling 2). It renders `hoverId ?? focusId`: the pointer's subject while there is
one, the keyboard's cursor when there is not. **A click cannot lock it, because a
click zooms** — that is the whole gesture the map is built on, and spending it on
"stay here" would cost the product its primary verb to buy a state the keyboard
already provides. Somebody who wants the panel to hold still moves the keyboard
cursor there and takes the mouse off the map.

**The map now paints that same expression.** The keyboard cursor is visible on
the canvas — the overlay falls back to the focused cell whenever the pointer has
no subject — which is a promise this document made from the beginning and the
sunburst never kept.

The **path is selectable and wraps**, against the app's global
`user-select: none`. It is the one string in this view somebody will copy — the
answer to "what is eating my disk" gets pasted into a terminal within seconds of
being found — and a truncated path is not useful to paste.

⚠️⚠️ **AND IT PRINTS `~/`, WHICH IT HAD NEVER MANAGED TO DO ON THE ONE DISK IT WAS
WRITTEN FOR.** The design review's finding 8 called the rail's path "true and
unhelpful", and the mechanism is a good trap: macOS mounts the startup volume's
writable half at `/System/Volumes/Data`, so every scanned path reads
`/System/Volumes/Data/Users/<name>/…` while `os.homedir()` answers
`/Users/<name>`. **The prefix test could not match, and the abbreviation silently
no-opped** — present, tested, and doing nothing on the only disk most people ever
scan. Both sides are stripped before they are compared now, and **home itself
abbreviates to `~`** rather than printing in full: the old test was
`startsWith(home + '/')`, which misses exactly the home directory — the likeliest
node to be selected on a map that opens inside it by explosion.
⚠️ **A path NOT under home still crosses as measured**, which is a decision:
stripping the data root from every display path would be a second, unearned claim,
because `/System/Volumes/Data/<x>` shortened to `/<x>` resolves only where a
firmlink says so (Gotcha 6 wearing a display hat). Under `homeDir` nothing is
guessed — the OS said where home is.

⚠️ **The rail's order and its type changed with the fidelity wave (user decision
D5) and again with the design review, and the reading order is the argument.** It
is: path (mono, at the top, with two lines reserved) → name at
`--inspector-name-fs` 17/600 → size at `--inspector-size-fs` 30 **in the UI face,
with the unit at 0.6em** → badges → stats → **one list of children, each with a
proportional bar** → the two actions, directly under the list.

- **The path leads.** Under the heading it was a footnote to a question the panel
  had already answered; above it, it is the context the name and the size are
  read *in* — and it is at a fixed place rather than at the end of a rail whose
  length changes with the subject. **Its two-line reservation is load-bearing**:
  the fold and hidden-space tiles have no path at all, and a header that changed
  height would move every row under a moving pointer. With the path leading, the
  reservation holds the *whole* rail still rather than the two lines under it.
- **The size is the largest thing in the window that is not the map.** It was
  12px of the quietest legible ink under a 16px name — the name is the thing the
  cursor is already on, and the *size* is what somebody opened the app to find
  out. It carries **the bytes and nothing else**: `12.4 GB · 84 items` set at 30px
  is a sentence pretending to be a figure, it wraps, and it changes width as the
  count changes. The count moved to the stat block.
  ⚠️ **It is set in the UI face, not the numeric one, and the unit is ranked
  below the figure.** A 30px mono figure alone on a line reads as machine output,
  and **the face was never what held the digits still — `tabular-nums` was**, and
  that is unchanged. `.inspector__unit` sets the `GB` at **0.6em** with the
  separating space *inside* it, so the space is set at the unit's size; a ratio
  rather than a pixel value, so the decision is "smaller than the figure" rather
  than "18px". ⚠️ **`headerSpoken` is deliberately UNCHANGED and pinned**: it is
  the panel's accessible name, and a name split into two typographic ranks is
  still one string to a listener.
- ⚠️⚠️ **ONE STATS LINE, NOT FOUR PARAGRAPHS — the same move as the finding
  above, one element down.** The count, the two shares and the kind word were four
  block elements in `.inspector__percents`, **which is what made a description
  read as a form with a footer**. They are one line of clauses joined by the
  middle dot now — `99 items · 81% of disk · home folder` — with every clause's
  suppression rule unchanged and the gaps compacted. ⚠️ **BOTH SHARES ARE KEPT,
  and the mock is not evidence against them**: its subject is the promoted folder
  at an exploded root, **whose parent IS the root**, so the panel has always shown
  one share there. Where they differ, **the share of the parent is the one the
  picture cannot state** (ruling 9) and **the share of the root is the one a
  sighted user reads off the tile's AREA and a listener cannot** — this rail is
  the accessibility surface, so dropping either takes a fact off it. What they
  lose is a line each, which is what the complaint was about.
  ⚠️⚠️ **AND THE ONE LINE WRAPS TO TWO AT ORDINARY SUBJECTS, WHICH THE MOCK
  ITSELF WOULD HAVE PREDICTED — THE MOCK'S OWN LINE IS 44 CHARACTERS.** The line
  carries `.num`, so it is set in `--font-num` — **monospace** — at `--fs-xs`, and
  `--inspector-w` 320px less `--space-4` either side and the 1px border leaves it
  exactly **287px: a hard budget of about 42 characters**. A three-clause subject
  fits at 40; four clauses, or one long parent name, do not.
  ⚠️ **That budget was "about 43" under SF Mono and is "about 42" under Space
  Mono**, which is a constant 1.65% wider — 287 / **6.7320** = 42.63, against
  287 / 6.6226 = 43.34 `[verified: run 2026-08-23 — real woff2, headless Chrome;
  confirmed over CDP against the built app]`. **The two-line floor still holds
  and the mock's own 44-character line still wraps**, so the floor's whole
  argument survives the face swap — the budget got *tighter*, which is the
  direction the argument was already written for. Because the panel
  repaints on every mouse-move and this block sits **above the tree**, the header
  swung **17.59 → 35.19px** — more than a whole `--inspector-row-h` (26px) — moving
  every row out from under a pointer that was aiming at one, in a panel whose
  buttons stage things for deletion `[verified: run 2026-08-17]`. **A two-line
  floor pins it** at a constant 35.20px across the 1-, 3- and 4-clause and
  fold-with-a-note cases. ⚠️ **Recorded rather than hidden: a long parent name
  still takes three lines** (52.78px), so a one-line residual remains. Three were
  not reserved because that costs 35px of empty ground on every ordinary subject
  in the panel this document already calls a form with a footer — **closing it
  means shortening the LINE, not reserving more ground for it.**
  ⚠️ **The `folder` BADGE is gone and its word is the line's last clause**, since
  a chip saying `folder` above a line ending `· folder` is one fact by two
  mechanisms; `BADGE_KINDS` is now `['regenerates', 'unreadable']`, the two that
  are risk claims wearing the confirm sheet's colours. `badgeFolder` and its
  evidence rule are untouched — only the word moved.
  ⚠️ **`.inspector__note` stays its own paragraph**: it is a claim about what is
  inside a rectangle nobody can open, not a stat about the subject. And a
  **methodology footnote** now shows at every subject while the two VOLUME figures
  stay root-only — allocated over apparent sizes, and a second hardlink attributed
  exactly zero bytes. **The APFS-clone caveat is deliberately absent**: it is
  conditional on `cloneMapping`, which this view does not hold.
  ⚠️ **NO DOT IN SIZE MODE.** Every row in this panel is a child of one parent and
  branch hue is inherited, so the column came out one violet — the review's
  finding verbatim. It is `hidden` rather than transparent, **because a
  transparent disc still holds a column open.** The two synthetic rows go with the
  rest: their colours *are* data identities and would inform, but two dotted rows
  in a dotless list indent two names and leave the rest flush, to restate what
  `hidden space` and `1,204 smaller items` already say in words while their bars
  still paint full width. ⚠️ **The AX surface is unchanged and the separators are
  the reason it took care** — see
  [`accessibility.md`](accessibility.md); `<p>` computes to `role="paragraph"`,
  which is name-prohibited, so the dots are `aria-hidden` spans rather than text
  inside one labelled element.
- ⚠️ **ONE LIST, NOT TWO. `LARGEST INSIDE` IS DELETED.** It and the tree were the
  same three items in the same order — the layout emits children size-descending,
  so **one size-sorted list already IS the largest-inside list** — separated by a
  section label and a margin, which is how a rail half the height of the window
  managed to look half empty and repetitive at once (the review's finding 8).
  Deleting the second copy also deletes the `aria-hidden` duplicate that block's
  own comment described.
- **What the freed ink buys is `.inspector__bar`**: a proportional wash behind
  each child row's name, at that row's own branch fill — **the map's argument,
  in a list**, and the one thing in the rail that states a quantity without a
  digit. ⚠️ **The AX tree is UNCHANGED (ruling 9)**: the bar is `aria-hidden`
  decoration, the `role="tree"` row pool is still the whole accessibility surface,
  and **no width is ever transitioned** — a bar whose width changes is the
  canonical thing to animate, and this one changes on every mouse-move, so the
  rail's no-animation rule is asserted over it by name.
- ⚠️ **The two verbs sit DIRECTLY UNDER THE LIST, and `Add to bin` is SECONDARY.**
  They were pinned to the panel foot by `margin-top: auto`, which bought the
  empty-tree case at the cost of the common one: half a screen of bare ground
  between the buttons and the list they act on. ⚠️⚠️ **AND DELETING THAT MARGIN
  WAS ONE OF TWO MECHANISMS, WHICH IS WHY THIS FINDING WAS REPORTED CLOSED AND
  SHIPPED ANYWAY.** `.inspector__tree` carried `flex: 1 1 auto`, and **the tree's
  grow factor was the other mechanism** — so removing the margin alone produced a
  **pixel-identical layout** and the action row still sat ~650px below its list.
  The actual fix is `flex: 0 1 auto` `[verified: source, components.css]`.
  `min-height: 0` and the shrink factor are untouched: **shrink is what made the
  tree scroll; grow never was.** Both comment blocks now name each other, because
  the failure here is not that either change was wrong — it is that **one of two
  sufficient causes looks exactly like the cause when you remove it and nothing
  moves.** And the rail has **no primary
  button at all** now — **inspecting is not an action**. The reading order's
  conclusion is unchanged: where this is, what it is, how big it is, what kind of
  thing, what share of what, what is inside it, and last what can be done to it.
- ⚠️⚠️ **THE BADGE STRIP RESERVES ITS ONE LINE, AND THE RULE THAT DOES IT WAS
  INERT WHEN IT WAS FIRST WRITTEN.** `.inspector__badges` measured 0px with no
  badges and **17.59px with one** — `--fs-xs * --lh-base` exactly, one line box,
  the same unit `.inspector__percents` reserves two of — and it sits above the
  same tree, in the same panel that repaints on every mouse-move. This is not
  theoretical: the badges fire on `cache` folders and on hidden space, so a sweep
  across a Library tree crosses them constantly. ⚠️ **A `min-height` cannot floor
  a box that `display: none` stops generating**, and `hidden` computes to exactly
  that — so the CSS half did nothing until `views/inspector.ts` gave up toggling
  the CONTAINER's `hidden`. **The badges keep their own**, so "a badge that does
  not apply is out of the tree" is untouched and nothing extra joins the AX
  surface. ⚠️ **Recorded and not fixed: the same hole is one element down**, where
  `.inspector__percents`'s floor does not apply to a subject whose clauses are
  ALL suppressed. An exploded root now always has at least one clause, so that
  door is shut today; the mechanism is not.

`[verified: launching 2026-08-17 — the rail with the `~/` path, the exploded
subject, one list with bars, and the two buttons, on a real volume; and again
after the mock-gap pass, which is where the wrapping stats line and the exploded
headline's basis were found]` ⚠️ The two height figures above (17.59 / 35.19 /
35.20 / 52.78px) are `[verified: run]` **measurements of this stylesheet in a
hidden Electron window**, not readings off the visible rail.

### One bar at the top, one at the foot, and a band between

⚠️ **The breadcrumb bar and the collector strip are gone as separate bars; both
are now regions of one 40px status bar.** The old entry read: the breadcrumb
spans the full width of the result shell because it answers "where am I" for the
whole view including the inspector, and the collector is a strip along the foot
at a root stacking level. Both properties survive — the status bar spans the
shell and sits at the foot — but they cost two bars where the treemap needs the
vertical space for the map.

⚠️ **And the toolbar is gone as a strip of its own: it is the CONTENTS of the
44px titlebar** (user decisions D2/D3, 2026-08-17). Two 44px strips of identical
height, on identical ground, with a hairline between them were already trying to
be one bar. Merging them **buys the map 44px of window on every screen**, deletes
a seam that was drawing a line through nothing, and gives the volume's name the
place a macOS window puts a document's name. `--toolbar-h` is deleted with the
strip it sized.

| Strip | Height | Carries |
|---|---|---|
| The bar | 44px | traffic lights, the volume name, ~~the segmented Size/Kind switch~~ (⚠️ **removed 2026-08-23** with the Kind mode), `Detail:` and the depth control, **a draggable gap**, the filter field |
| The crumb row | 34px | the ↑ control, the trail, and a right-aligned context read-out; ⚠️ its gap is `--space-1` since the design review's 25.31px measured too loose |
| Status banner | a docked band, ⚠️ **shown at EVERY root** while there is an undismissed shortfall | the Full Disk Access notice, one line at 37px |
| Status bar | 40px | `All disks`, ⚠️ **the volume's name**, the summary line, and the bin — `Bin · {n} items · {size}`, or **`Bin · empty`**, with a teal dot and **Review** |

⚠️ **The status bar's left slot names the volume beside `All disks`** — the way
out, then the place you are in. It is a **LABEL**, and `#back-to-picker` stays the
only control there: *a button on the place you already are has no possible outcome
but nothing happening*, which is the argument the breadcrumb already makes for the
current crumb one row up. It reads through `volumeName`, **imported from
`views/toolbar.ts` rather than spelled a third time** — this is the third surface
answering "which disk is this", and three readings of one slot are three things
that can disagree for the frame after a scan lands. `[verified: source]`

⚠️ **THE VERSION CHIP HAS LEFT THE WINDOW** (finding 10). `<span id="app-version">`
was a build number parked in the user's chrome on every screen — a thing somebody
needs once, when they are reporting a problem, and never otherwise. Both of its
jobs moved rather than being dropped: the **number** is in About, from the same
`__APP_VERSION__` the bundle is stamped with, and the **route** is the settings
sheet's "About DriveShark…" row at ⌘, — because the chip was About's only trigger,
which nobody could have been expected to guess. A real macOS app-menu About item
remains the proper fix and stays a known-open. **The titlebar's source-order rule
outlived the element it was written about** and is kept in both places: a bar a
screen-reader user hears in a different sequence from the one on screen is two
bars, and there is simply no second element left to order against the first.

⚠️ **THE BREADCRUMB GETS ITS OWN 34px ROW BACK, WHICH IS A REVERSAL, AND THE
RETIRED ARGUMENT HELD — IT WAS JUST NOT THE WHOLE SENTENCE.** The trail was folded
into the status bar because *a bar nested in a bar draws two hairlines*. What that
missed is the receipt sitting one file over: `--bin-chip-max` and `--bin-reason-max`
exist because **a variable-width trail and a variable-width bin were competing for
one 40px line**, and capping both was the symptom of the real problem. So the trail
has a row of its own between the toolbar and the map, `.result` becomes four
tracks, and the status bar keeps `All disks` and the bin. `#back-to-picker` did
**not** come with it: it leaves the volume entirely, which is a different kind of
destination from every crumb in the trail.

**The row's three parts are one view's, not three.** `views/breadcrumb.ts` owns all
of it: an **↑ control** at the left, the crumbs in the middle, a **context
read-out** at the right. The ↑ re-roots through `upTargetFrom` — the same function
`main.ts` resolves ⌘↑ with, so the pointer route and the keyboard route cannot
disagree about where up is — and it is **disabled where that answers null**,
because a live control with nowhere to go and a dead one with somewhere to go look
identical from the outside.

⚠️ **The context read-out says `{bytes} · {n}% of {volume name}`, NOT "of disk",
and that is a deliberate divergence from the review's mock.** Two grounds, and
either alone would be enough: **the denominator is the volume's USED bytes rather
than its capacity**, and **on a folder scan it is not a disk at all**. `ofName` is
`crumbs[0]`, which is exactly what the denominator is the total of in both cases —
the same discipline the inspector already holds one panel over. It **refuses to a
bytes-only form on four conditions**: no reconciliation, a `scanId` mismatch across
a subtree rescan (where the two halves of the division are about different
snapshots), a zero or non-finite denominator, and — ⚠️ **the condition that had to
be rewritten** — the map being the whole scan, where the trail already says where
you are and `>99% of {volume}` beside it is a line that has to be read to learn
nothing.
`[verified: source, views/breadcrumb.ts — `contextReadout`, `contextText`]`

⚠️⚠️ **THAT LAST CONDITION WAS `bytes >= total`, WHICH REFUSED THE ARITHMETIC AND
NOT THE IDENTITY.** Exact equality is the only case it catches, and the two
numbers are recomputed by different paths — so a residual landing one byte low
printed `>99% of {volume}` instead of nothing: **the falsehood the guard exists
to stop, clamped into looking sensible.** Found by launch QA
`[verified: launching 2026-08-17]`. The subject is asked first now
(`scan.rootId === map.rootId`) and the numeric guard sits behind it as a
backstop. **The thing being refused was an identity all along; it was being
tested as a quantity.**

**Both ends of the row are written BEFORE the trail's signature guard**, and a
source test pins it: a resize, a depth change or a colour-mode switch replaces the
treemap wholesale while leaving `crumbs` identical, so below the guard the size on
the right would be one relayout stale, indefinitely.

⚠️ **The bin is a NAMED PLACE (finding 11), and none of it is new state.** The
status bar's right end reads `Bin · 3 items · 18.4 GB` with a **teal dot in the
selection colour a picked tile is outlined in**, so the two ends of one gesture are
drawn the same.

⚠️⚠️ **AND THE NAMED PLACE THEN APPEARED ONLY AFTER THE FIRST THING WAS STAGED,
WHICH LEFT THE FINDING EXACTLY AS FILED.** Finding 11 was "the bin itself is
invisible… the primary loop of the product has no persistent home, so the button
is an action into a void" — and the user it was written about **never saw any of
the fix**: they read `Add to bin` as the loudest control in the window with the
region it points at missing from the bar. The void, with a teal dot waiting behind
it. `shouldShowStrip` is now **one condition — the result screen**. The count slot
says **`empty`** where it would say `3 items`, and **`Review` is present and
DISABLED** rather than absent.

⚠️ **Why `empty` and not `0 items`.** `trayCount(0)` already spells `0 items`, so
that would have added no string — and it is declined on this product's own record,
twice: `itemCountLine` returns null rather than print `0 items` against a file
("0 items reads as an empty folder"), and the strip already blanks the byte total
in this state because `0 B` is a number about no files. **A figure for nothing is
a measurement claim about something never measured.** `Bin` alone was the other
candidate and stops before answering the question the finding asked. **No third
noun enters the vocabulary** the copy-unification item is already tracking.

Three consequences, recorded rather than hidden: **the tab-stop count on a fresh
result screen is unchanged**, because a disabled `<button>` is out of the tab
order; `.num` moved off the count and follows the content, because the slot no
longer always holds a figure and `empty` sits beside a `Bin` deliberately kept out
of the numeric face; and ⚠️ **the strip now has no arrival and must never be
animated into one.** `Delete…` becomes **`Review`**, which is what the control has
always actually done — the confirm path, its guard and its two arguments are
byte-identical — and it drops `.btn--destructive`, because the rose is reserved for
the most consequential control and that is the sheet's own
`Move 3 items to the Trash`. ⚠️ **The dot's fill comes from the STYLESHEET**: the
bin's disc stands for the *selection*, which is one colour whatever is in the bin,
so `views/collector.ts` sets no inline colour — and without a rule it was painted
**nothing at all, with no error anywhere**. It resolves `--tm-select-edge`, the
sanctioned bridge, never `--selection` directly, so the bin and the map cannot
drift.

⚠️ **THE CONTRAST THIS PARAGRAPH WAS BUILT ON IS GONE, AND THE SURVIVING HALF IS
THE INTERESTING ONE.** It used to read "the dot's fill comes from the STYLESHEET
while `.inspector__dot`'s comes from the VIEW, and the two look identical and are
opposite" — a genuinely useful pairing while the rail had a Kind disc whose colour
*was* data and therefore could not live in a sheet. **The style-reference pass
deleted that disc** (ruling 20): the reference's list-row recipe is "no coloured
bullet dots — the bar is the visual", and the Phase 0 spike then found the disc was
never a carrier for a listener at all, because `writeRow` had no `kindClass` and no
row had ever said anything about its class. So the word moved into the row's spoken
sentence and the disc went.

**The rule the pairing taught survives intact and now has a different second
example: `.inspector__bar`.** Its fill is the branch hue and its alpha is a
per-row ramp, so both are data, so both come from the view — while the bin's disc
is a constant and belongs in a sheet. **A colour that encodes something is written
by whoever knows the something; a colour that means one thing always is written
where colours live.** That is the sentence; the disc was only ever an instance of
it.

**The bar now reads volume / modes / `Detail:` + depth / [drag surface] / filter,
and which child carries the auto margin is the whole layout.**
Exactly ONE child of the bar may carry `margin-left: auto` — two split the free
space rather than stacking — and ⚠️ **it has now been wrong twice and moved
twice**: `.toolbar__modes` → `.toolbar__depth` → **`.toolbar__filter`**
`[verified: source, components.css]`.

⚠️ **The bar reads volume / `Detail:` + depth / [drag surface] / filter as of
2026-08-23** — the modes element is deleted with the Kind mode, and
`.toolbar__volume`'s insertion point is re-anchored, since it inserted itself
*before* the modes element that no longer exists (ruling K4). **The auto margin
does not move**: it is on `.toolbar__filter` and the argument for putting it
there is untouched by losing a control to its left. The one-auto-margin rule and
its two wrong answers are kept below because the rule is what a future control on
this bar gets judged by. `[verified: source — kind-removal brief, K4]`

The first argument treated the three controls as one group ("everything that
changes how the map is drawn, at the right end"), which was true of two quiet text
tabs and false of a filled segmented control: **the mode switch says what the map
MEANS, so it belongs beside the volume name it describes.** That was right and
**overshot by one control** — it put the gap between the mode switch and the depth
cap, splitting one sentence about how the map is drawn — *"Size, up to 3 levels"* —
across a window's width of empty titlebar.

⚠️ **The line the mock actually draws is CONFIGURATION versus QUERY.** Volume,
mode switch and depth cap are **standing state**: persisted, true of the picture
whether or not anybody is looking. The filter is **a question somebody is asking
right now**, and empty the rest of the time. That is the seam. ⚠️ **And the gap is
also the window's drag surface**, so which child holds the margin decides where
the hand reaches to move the window — which is why this is a layout decision
rather than a spacing one.

**44 and 40 are not the same number by accident and not different by accident
either.** The bar is 44 because that is what the macOS titlebar it now *is*
already was, and because it holds *controls*. The status bar is 40 because it
holds *text* — a trail, a sentence and a count — and a 44px band of 12px type
reads as an empty shelf. The 40 is inherited rather than re-picked: it is what
the retired breadcrumb bar held, tuned for a trail before this bar existed to
hold one. **The bar's surviving hairline is `--line`, the one the toolbar drew,
not the titlebar's `--line-faint`** — it separates chrome from the canvas now,
which is a seam between two grounds rather than one inside a single ground.

**The traffic lights are placed by arithmetic, and the number is not the inset
token.** `trafficLightPosition` is `{ x: 20, y: 14 }`: a 44px strip and a ~16px
light centre at y = 14, and x = 20 is the system's own left inset. It is
emphatically **not** `--traffic-light-inset` — that token is where *content*
clears the lights, and this is where the first light starts.
⚠️ **The inset is 92px, up from 78** `[verified: source, tokens.css]`. **78
CLEARS the lights, and clearing was never the requirement**: the volume name
starting four pixels past the green button reads as a label *on* the button.
**74 is the macOS constraint; the remaining 18 is a chosen gap**, and the token's
comment says so, or the next reader re-derives 78.
`[verified: launching 2026-08-17 — the bar and the lights, in the Wave-2 pass;
the placement itself is a window-server call no test process can observe]`

**`All disks` heads the trail rather than sitting under the map.** It had a grid
row of its own, which is what a second navigation control saying the same thing
the trail beside it says costs: a row of the map's height. It is one more level
up, which is what every crumb after it is, so it wears the crumb's quiet look
rather than a control's — while staying a `<button>`, because it performs an
action and a link that is not a link is the accessibility mistake this app is
being built against.

**The Full Disk Access notice is docked, not floated.** It shipped in the
toast stack, fixed at the window's bottom-left, which is right for a toast and
wrong for a condition that holds for a whole session: **it sat permanently on top
of the tiles it exists to say are missing** `[verified: launching 2026-08-17]`. It
is now a `#status-banner` band in its own grid row between the map and the status
bar, `hidden` when empty rather than trusting a `:empty` rule, because it
occupies a row. Its severity and its announcement are untouched — the change is
where it sits, and the rule it is an instance of is
that **a persistent explanation must not occlude the thing it explains.**

⚠️⚠️ **AND ITS CHROME, ITS COPY AND ITS HEIGHT ALL MOVED AFTERWARDS, BECAUSE THE
LOUDEST ELEMENT IN THE WINDOW WAS A PERMISSION NOTICE.** Measured in headless
Chromium against the real stylesheets, at the shipped 1240px window (920px band)
`[verified: run 2026-08-17]`:

⚠️ **Every height in this block is a measurement of the STYLESHEET, and it is the
one part of the band that launch QA did not settle.** The pass that followed ran
with Full Disk Access denied and saw the band standing, but **no height was
re-read in the window** — and the figures below were taken while the band was
still suppressed at the scan root, so they **predate ruling 12's reversal**. At
the one root where the band is now redundant with the tile, its height is the
least-evidenced number in this section. `docs/tasks.md` item 22 carries it as an
open measure.

**81.38px → 55.38px → 37.00px, one line.** The card's 11px radius, its shadow,
its 3px warn bar and its violet fill are gone; the action drops `btn--primary`,
because **an accent fill made a standing notice the brightest object on a screen
made of coloured rectangles.** ⚠️ **The strip's height was never the card — it
was the BUTTON**: `.btn` is `--control-h` (34px), the page tier, and it is sized
by its label, so `--fs-md` cost the sentence about 30px of the line it has to fit
on. The band's two controls take `--control-h-sm` and `--fs-sm`, the tier
`.toolbar__select` and `.toolbar__input` already use. At 37px the sentence renders
511px in a 638px slot and the margin holds from `1.2 GB` (503px) to `1,234.5 TB`
(528px), about 18 characters. ⚠️ **At the 980px minimum it wraps to two lines and
grows to 47.38px, and that is the CORRECT failure** — it wraps rather than
truncating, because half of this sentence is not a shorter version of it.

⚠️ **The copy is the band's own now**, `fdaBandBody` rather than the refusal
sheet's `bodyFor('permission-denied')`: *"{size} is missing from the total. Some
folders could not be read without Full Disk Access."* **Two sentences, and the
split is an honesty boundary** — hidden space exists on a fully permitted disk, so
merging them is shorter and false. The sheet's long sentence is untouched and
still says the whole thing where there is room. **Not a second spelling: a second
telling.**

⚠️ **A `.status-banner` CSS comment claimed a mechanism that does not exist**, and
it cost a round: it said `.status-banner` beat `.banner` on cascade order, but the
two never match the same element — `index.html` places the band as a **container**
and `setBanner` appends a separate **child** carrying `banner banner--<severity>`.
**The resets landed on the wrapper and never reached the card inside, which is
exactly why a floating card rendered inside a docked band.** Fixed with
`.status-banner > .banner`. The ordering test that asserted the same
non-mechanism **could not have failed** and was replaced by one that fails if the
rule is deleted.

⚠️ **It can now be put down, and the honesty argument is what allows it.**
Docking stopped the band covering the map, but it still costs a strip of window
for a condition that cannot change while the app is running, which is a nag by
the definition `docs/tasks.md` P2.1 uses. So it carries a quiet **Dismiss**
beside its action.

⚠️⚠️ **THE ORIGINAL LICENCE FOR DISMISSING WAS FALSE, AND IT IS CORRECTED HERE
RATHER THAN QUIETLY RESTATED.** It read: *"Dismissing is allowed only because the
band is not the disclosure: the hatched hidden-space tile is a real tile sized to
the shortfall, it is on the map whether or not the band is."* **`hiddenBytesFor`
returns `0n` unless `rootId === view.rootIndex`** `[verified: source,
layout/treemap.ts]`, so **the tile is scan-root-only and vanishes on any zoom.**
That premise was load-bearing on a plan to suppress the band wherever the tile
was drawn; the plan was built and then **reversed** (brief ruling 12, user
decision). ⚠️ **Even at the root the two are not interchangeable**: the tile is
`fillText` on a canvas that ruling 9 gives one `role="img"` sentence and no
per-tile accessibility elements, while the band is real DOM with a tab stop —
so suppressing traded the only focusable, persistent, AT-perceivable disclosure
for pixels. **The band is unconditional at every root**, and the redundancy at
the scan root **is** the design: one surface for eyes, one for assistive
technology, dividing the fact rather than repeating it — the tile names the count
and the route and draws the size, the band says the size in words.

What still licenses **Dismiss**: the shortfall value itself is untouched, so the
announcement still fires — a listener who never saw the band is owed the same
sentence — Settings explains the whole of it whenever it is opened, and the
`hidden space` tree row now names its own cause. The flag gates the docked
rendering and nothing else, it is one-way, and **it lives for the session** rather
than in prefs: a remembered dismissal would be this product deciding, on a user's
behalf and across launches, that an explanation of missing bytes is not worth
showing. (User decision, calm pass.)

⚠️ **What the tile carries, since it is the eyes' half of that pair**:
`hidden space` / `30.1 GB` / `{n} folders unreadable` / `Grant access` in
`--accent`, with a click **anywhere on the tile** opening System Settings. The
count is `AppState.deniedCount` — the frozen manifest holds a quantity, never a
counter — and the line and the click are gated on **one** evaluation of
`offersGrantAccess`, so a rectangle cannot advertise a route it does not have.
⚠️ **The accent here is INK on a hatch, not a fill, so ruling 8's firewall is
untouched.** ⚠️ **And the provisional `not counted yet` remainder wears the same
hatch and must NEVER wear the route**: it is a scan in progress rather than a
finding, and offering `Grant access` against it would blame Full Disk Access for a
walk that has not finished, on every scan of every healthy disk.

⚠️⚠️ **THAT LIST IS WHAT THE TILE WOULD SAY WITH ROOM, AND AT THE SHIPPED
VIEWPORT IT HAS NONE — WHICH RETROSPECTIVELY JUSTIFIES RULING 12 ON A GROUND
NOBODY ARGUED.** Launch QA measured the tile at **76.9 x 250.9px** — under
`LABEL_MIN_WIDTH`, over `LABEL_MIN_HEIGHT_ROT` — so it takes `'rot-name'`, prints
**one line**, and drew the words `hidden space` and **nothing else**: no size, no
`{n} folders unreadable`, no `Grant access` `[verified: launching 2026-08-17]`.
The reversal that kept the band unconditional was taken partly on the premise
that *the tile carries the story for eyes*, and at the width the tile actually
gets, it could not.

**The label re-composes rather than truncating, and it can because it is composed
copy.** A user's file name has one spelling and must be cut; this string is built
from clauses, so `fitComposedName` prints the **longest form that fits and drops
whole clauses from the end**, in the tile's own row order, never cutting one.
(The same rule retires the `108 …ems` middle-elision found in the same pass — a
middle elision keeps a file name's extension and keeps nothing at all from a
sentence — and gives a context-bearing fold its `foldTitle` before it cuts.)
⚠️ **`Grant access` is deliberately NOT a clause**: it is the accent's third job,
not prose, so it is the first thing the fit drops. Which means that at the
shipped viewport **the band is what carries the permission story**, and the
recorded asymmetry stands — **the click still opens System Settings at a width
where the line cannot be drawn.** QA did not follow that click through (judged
too intrusive to exercise), so the route itself remains `[verified: source]`.

**Every control on the bar is a native element**, and that is the whole
accessibility design of it rather than a style preference — a native `<select>`
arrives with the pop-up behaviour, the type-ahead, the arrow keys, the VoiceOver
announcement and the Voice Control matching already correct. The colour modes are
the one pair that is not, because there is no native two-state pair: they are two
real buttons with `aria-pressed`, marked active by the accent FILL argued at
[the accent's four jobs](#the-accent-has-exactly-four-jobs).
⚠️ **The exception is gone and the rule is now unqualified: EVERY control on the
bar is a native element** — the colour-mode buttons were deleted with the Kind
mode on 2026-08-23, and they were the only pair that was not. ⚠️ **Their
`aria-pressed` state was also gotcha 22's other half**, and the depth `<select>`
that ate a bare `2` is still on this bar; the digits are retired, the lesson is
not. See `accessibility.md`. `[verified: source — kind-removal brief, K4]`

**The filter field has a measure, not a fraction.** 220px, capped on a shrinkable
box, because the strings typed into it are *file names* — which have a
comfortable measure that does not change because the window did. Past about this
width the field stops reading as a chart control and starts reading as a search
page.

## Motion

**110 / 180 / 260 / 420 ms** on the feedback ladder. Ease-based throughout. **No
springs** — the house rule, and here it also protects the one interaction that
must never feel loose.

The map's three durations sit **beside** that ladder rather than on it, for the
same reason the re-root morph did: each one times a specific interaction the
design specified by name, and reusing a neighbouring step would make the number
look derived from the scale when it was chosen against a gesture.

| | Value | What it times |
|---|---|---|
| `--dur-zoom` | **320ms**, `cubic-bezier(.22,.61,.36,1)` | a click zooming a tile to fill the canvas; rect-interpolated |
| `--dur-hover` | **90ms** | the hover outline landing on the tile and its ancestors |
| `--dur-scan-tick` | **200ms** | easing the provisional layout's diff while a scan walks |
| reduced motion | **instant cuts** | and the breadcrumb carries the state change |

**`--dur-zoom` is `--dur-reroot`'s successor and both are alive until the cut.**
320 against the sunburst's 350, because a rect interpolation reads as finished
sooner than an angular one: a rectangle's corners arrive together and an arc's
sweep does not. It is `DEFAULT_ZOOM_MS` in
`packages/engine/src/layout/rect-transition.ts` — **the engine is the source of
truth and the token is the number restated where CSS can see it.**

**The curve is named because the spec names it.** A fast departure with a long
settle: the clicked tile leaves immediately, which is the acknowledgement, and
arrives slowly, which is what lets the eye follow which rectangle became which.
`--ease-out` is close and is not the same curve, so it is spelled out rather than
approximated.

**`--dur-hover` at 90ms is a requirement, not a tuning.** The geometry table says
the outline lands *within* 90ms — a ceiling on a response. `--dur-scan-tick` is
the opposite kind of number: slow enough that a top-level folder growing does not
strobe, short enough that the map still reads as live.

Two motion rules that are consequences of the hover model, not preferences:

- **The inspector panel's text is never animated.** It must track the cursor
  instantly. A crossfade on the inspector makes the entire sweep feel laggy, and
  the sweep is the product. No duration token may ever be applied to it.
- **The hover highlight is a repaint, not a crossfade.** The outline is drawn on
  a separate overlay canvas over a base that is not touched — no transition, no
  filter, no second layer to keep in sync. It is closer to feedback than to
  animation, which is also why it survives reduced motion.

`prefers-reduced-motion` removes the zoom and the progress animation, and keeps
the hover highlight.

**The blanket CSS switch cannot reach the zoom, and that is the trap worth
naming.** It is drawn frame by frame from `requestAnimationFrame`, so no
stylesheet can switch it off — the same trap the re-root morph already carried.
The rAF path has to read the media query itself in `lib/motion.ts` and jump
straight to the end state. **"All become instant cuts; the breadcrumb carries the
state change" is met there or it is not met at all.**

## Copy voice

**Calm, plain, sentence case. No emoji. No jokes.**

Warm and conversational is allowed; funny is not. The register is the one a good
utility uses when it is delivering unwelcome news: say the thing, say what can be
done about it, do not perform. Sentence case throughout, including buttons and
headings — Title Case reads as a marketing surface.

**Refusals say why.** "Move to Trash" on a SIP-protected path is refused with the
reason, not greyed out silently. A refusal the user can see beats one that does
nothing, and the product's stated differentiator is explaining a number rather
than merely showing it — which applies to its own behaviour too.

### The mascot rule

The suite is kawaii. **The product surface is not.**

The mascot lives in the brand: the app icon, the landing page, the Gumroad
listing. **The product surface stays quiet, mascot-free and emoji-free.**
DriveShark is a utility a person opens when their disk is full and they are
already annoyed, and a cartoon shark at that moment is a worse experience than no
shark. This is the suite's existing "calm copy, cute brand" tension, applied
strictly because the context demands it.

## What the token file enforces

The governing rule, stated at the top of tokens.css and asserted by
`test/renderer-styles.test.ts`:

> **A raw colour, length, duration or shadow literal in base.css or
> components.css is a bug** — it means a decision was made somewhere nobody will
> think to look again.

Two acknowledged exemptions, both restated at the rules that use them:

1. **Any inline data-URI chevron.** A data URI cannot read a custom property, so
   its stroke is hardcoded and kept in step with its token by hand.
   ⚠️⚠️ **IT HAS DRIFTED ONCE, BEEN CAUGHT, AND BEEN MOVED BACK — WHICH IS A
   BETTER ARGUMENT FOR THE "BY HAND" WARNING THAN THE RULE ALONE WAS.** The
   treemap revision cooled `--text-faint` `#6E675C` → `#5D606A` and the URI kept
   drawing a warm brown chevron in a window with no warm colour left in it, a
   mismatch nothing in the build could see. The suite-style pass took the ramp
   back to cream and **this line moved WITH it in the same commit**, so the URI
   is `%236E675C` again — byte-identical to Cast Gorilla's.
   ⚠️ **Note what that coincidence would have done had nobody edited the line:
   the drifted value would have become correct again on its own, and the file
   would have looked maintained for a reason that was pure luck.** It is the same
   shape as the status trio, the `--focus` figures and `--text-muted`'s AA — four
   places in one pass where a stale value was rescued by the ramp coming back
   rather than by anybody checking (suite-style open item 2). **There is a test
   now**, and it derives the expected stroke from `--text-faint` rather than
   spelling a second literal, so the pair cannot drift again silently.
2. **Hairline-scale geometry** — 1px borders, the 2px focus outline and its
   offset, a 3px inset. These are structural constants rather than design
   decisions: nobody will ever want to "retune the hairline", and tokenising them
   would add a dozen names that only ever hold 1, 2 or 3.

A third literal is forced by CSS itself: a `@media` query is evaluated before
custom properties resolve, so every breakpoint has to be written out.

**The exemption's boundary is the enumeration, and it has been tested twice.**
The hovered arc's rim is 1.5px, which is hairline-*scale* and is not 1, 2 or 3,
so it became a token. **The treemap's three edge widths are 1 and 2 and are
tokens anyway**, because they are stroke widths on a canvas that the renderer
*reads* through `getComputedStyle` — and a number the renderer reads is an
interface, and an interface is a token whatever its magnitude. The rule when a
number sits on the boundary: **if you can write a sentence explaining why it is
that number and not the one next to it, it is a decision and it is a token.**

The test also holds the lines this document argues for: the accent firewall
against **both** chart namespaces, stacking decided in one file, no token named
after a data value, the light block restating colour decisions and nothing else,
and the cascade's import order.
⚠️ **Two of those clauses got stronger at the suite-style pass** (ruling P12,
both proven by asserted-mutation negative controls). **The light block's mirror
claim is now a byte-equality assertion** rather than a description — and its own
negative control caught three real divergences in the block, which is ruling P8:
`--line-*-contrast` had a different colour *and* different alphas from the dark
block while the block claimed to be a mirror. A pre-existing defect, fixed by the
pass. **And `--tm-smaller-contrast` and `--tm-hatch-edge-contrast` gained value
pins beside the kind-other one**, so the next time a resting value in that family
moves without its raised half, all three go red at once — the failure recorded at
[the greys](#the-greys-and-there-was-a-second-one-until-2026-08-23),
where a `+27.59 L*` lift shipped green for two passes because a test that pins an
output cannot notice that its input was replaced.
⚠️ **The import-order clause has a real `fonts.css` under it again**: the file
was a tombstone declaring nothing through the treemap branch, and since the
fonts commit it carries four `@font-face` rules that must register before
tokens.css names the families. **Its assertions were mutation-tested** — ten
deliberate breakages, each caught by exactly one assertion `[verified: run]` —
because every one of them is of the form "this list of offenders is empty", and
an empty list is also what a parser that has stopped working returns.

## The v2 boundary, and the half of it the treemap crossed

⚠️ **The filter shipped. Search did not.** This section used to rule both out
together; they have come apart, and the distinction is worth keeping because the
architectural note applies to the half that is still v2.

### The filter, which is in

⌘F holds a string in the store, **non-matches dim to 20 percent fill alpha, and
the layout NEVER changes** (ruling 4). Nothing is added, nothing is removed,
nothing moves. It is a treatment over the picture already on screen, so a filter
costs no IPC round trip and no re-layout at all.

**The old objection to a filter dissolved with the wheel, and this is the note
that records why**, so nobody re-derives an obstacle that no longer exists. It
read: *"a filtered chart is a different object from a chart — hue is positional,
so hiding arcs changes every remaining arc's angular midpoint and therefore its
colour, and a filter that recolours the whole picture has destroyed the colour
families the ramp exists to produce."*

**Branch hue is not positional.** A tile's colour comes from which top-level
branch it descends from, so dimming a tile changes nothing about any other tile's
colour, and the colour families survive a filter intact. The old answer —
*mark* matches rather than removing non-matches, "which is a job for a treatment,
and the accent already has three" — is what shipped, in the only form that does
not spend a fourth accent job: **the non-matches dim, and the matches are simply
what is left bright.**

**Three dim levels, and the order is the rule**: filter 0.20 < selection 0.45 <
synthetic 1.00. A tile that is both filtered out and unselected takes the lower
of the two, because the stronger statement wins. **Synthetic tiles are never
dimmed at all** — hidden space is the number the product's honesty claim rests
on, and the fold is where a parent's residual lives; dimming either because it
does not contain the typed letters would be the filter lying about what is on
screen.

**The two alphas are `--tm-dim-filter` and `--tm-dim-select`, and they became
tokens in the fidelity wave.** They were constants inside a canvas routine, which
is why `prefers-contrast: more` could not reach them; it now lowers them to 0.12
and 0.30. See [Increased contrast](#increased-contrast) for the direction of that
move and for what is still unverified about it. The ordering above is asserted
rather than merely written down — a raised pair that crossed would be a contrast
mode inverting which statement is the stronger one.

### Search, which is not

A search box over the tree needs a **main-side query channel**: the renderer asks
main a question, main queries the snapshot, main answers with a result set. That
is a small amount of work when the tree lives behind the IPC boundary — and
⌘F's filter is emphatically not it, because it matches only what is already
drawn.

**Do not quietly move the tree into the renderer to ship it.** Handing the
renderer the whole node array would make a search box trivial and would also
undo the property the entire architecture rests on — that the chart is drawn from
cells, not from a tree, and that eight million nodes never cross the boundary. It
would be discovered later as an unexplained memory ceiling, and by then it would
be load-bearing.

## Still open

- ~~**A non-hue treatment for the `hidden space` arc**, which sits ΔE 2.2 from a
  real ramp colour.~~ **Closed by the treemap's hatch** — a texture is not a hue,
  so no fill can collide with it however the palette is retuned. This was the
  highest-priority open item in the sunburst era and it is worth noting that it
  was solved by a geometry change rather than by the colour work it was filed
  against.
- ~~⚠️ **`--text-muted` fell from 6.0:1 to 4.15:1 with the ramp, and it is under
  AA.**~~ ⚠️⚠️ **CLOSED ON THE NUMBERS BY THE SUITE-STYLE PASS, AND ITS
  CONSEQUENCES ARE DELIBERATELY LEFT WHERE THEY ARE.** The suite's cream ramp
  takes `--text-muted` back **over AA, 4.15 → 6.02:1** `[verified: run
  2026-08-23]`, so the premise of this item is gone. ⚠️ **The warm ramp INVERTS
  the sentence this item was built on**: it falls away *more slowly*, not faster.
  Step by step on `--surface-0`, cool → warm: `--text` **16.27 → 15.56**,
  `--text-2` **7.91 → 13.84**, `--text-dim` **6.10 → 10.08**, `--text-muted`
  **4.15 → 6.02**, `--text-faint` **3.17 → 3.19**. Only the primary step gives
  anything up (it is ink on a lighter body now); the three middle steps rise
  hard, and the tail is unmoved. **This is recorded as an inversion rather than
  deleted, because the retired version is what somebody will re-derive from the
  hex values alone and conclude the document is out of date.** On the canvas the
  same five are 15.11 / 13.44 / 9.79 / 5.84 / 3.10:1.

  ⚠️ **RULING P11: the two rules that were escalated to `--text-dim` when the
  step lost AA DO NOT MOVE BACK IN THIS PASS**, and the reason is not that the
  premise survived — the premise is gone. Moving them back is a **visible
  quieting of two live surfaces in a pass nothing of which has been seen on a
  display.** They are named as **re-openable after launch QA**, by somebody
  looking at the window, rather than reverted on arithmetic by somebody looking
  at a token file. (One of the two, `#app-version`, has since been deleted with
  the chip; the ink refusal it was the test case for was RE-AIMED rather than
  deleted with it — the assertion is now that **nothing in the titlebar takes
  `--text-faint`**, a strictly wider claim and the rule the chip was one instance
  of. `--text-faint` is 3.19:1 warm, so that assertion's own ground has moved but
  its direction has not.) **The step is a body step again on the numbers; whether
  it should be spent like one is a design question the pass deliberately did not
  answer.**

  The rest — **the input placeholders, the disclosure summary, the inspector's
  key column, the toolbar's `Detail:` label and `.num--dim`** — are labels beside
  a value rather than the value, and were always going to stay whichever way the
  step moved.

  ⚠️ **And this item is the fourth member of the right-again-by-coincidence class
  (suite-style open item 2)**, alongside the chevron URI, the status trio and the
  `--focus` figures: `--text-muted`'s AA became true again when the warm ramp
  returned, not because anybody maintained it.
- ~~⚠️⚠️ **RE-OPENED, NARROWLY: NOTHING THE MOCK-GAP PASS CHANGED HAS BEEN SEEN
  ON A SCREEN.**~~ ⚠️⚠️ **CLOSED, AND IT COST SEVEN DEFECTS TO CLOSE — the most
  any pass on this branch has produced, against a suite that was green.** The
  fifth launch QA pass ran the mock-gap build against the real startup volume
  with Full Disk Access denied `[verified: launching 2026-08-17]`. Six defects are
  fixed and one was refused; `docs/tasks.md` item 4 has the list and each is
  recorded at the argument it overturned in this document. ⚠️ **What did NOT get
  seen is now the narrower claim and it is the next three items** — plus one
  specific hole: **the FDA band's heights were not re-read in the window**, and
  the stylesheet figures that stand in for them were taken before ruling 12's
  reversal. **The three items below are the residue of this one, and a launched
  pass upgrades what it looked at, not the document it is filed in.** The history
  is what the five passes covered: 2026-08-16 and four on 2026-08-17, all
  driver-driven against a real startup volume. Every `--tm-*` value in this
  document has now been on a screen, in both
  colour modes, on the settled map and
  mid-zoom `[verified: launching 2026-08-17]`. ⚠️ **That is a record of what those
  five passes covered and NOT a coverage claim about today's token file**: the six
  `--tm-kind-*` values it counts are deleted (2026-08-23), there is only one
  colour mode to run QA in now, and the warm palette that replaced the cool one
  has not been on a screen at all — see the last item under this heading.
  `[verified: source — kind-removal brief]` The first pass found the flat-slab
  fill scheme and the depth default; the second confirmed the merged bar, the
  hue-stable zoom, the selection chip, the label ellipsis, the docked FDA band and
  the rail; the third confirmed the calm pass's density with zero constant tuning;
  and **the fourth, the design review's, ran twice** — round 1 found the label
  stubs, and round 2 confirmed them gone plus the rotated labels rendering, the
  `~/` path, the exploded rail subject with its bars, Kind mode legible, and the
  bin reading `Bin · 1 item · 41.9 GB`. **Cap 2 and cap 4 now look like the same
  product, which was the point of making depth a cap.** **And the fifth found the
  8px hover offset, the zoomed root's grey slab, the exploded root's two wrong
  numbers, the rail's wrapping stats line, a hidden-space tile printing two words,
  and a fold reading `108 …ems`.** What replaces this item is narrower and is the
  next one.
- ⚠️ **No contrast figure in this document has been checked against a rendered
  pixel, and seeing is not measuring.** Every ΔE and every ratio here is
  arithmetic over hex values `[verified: run]` — which the QA passes do not
  upgrade, because a person looking at a map cannot report a contrast ratio.
  **Three** specific gaps sit under this heading, and the design review **narrowed
  one and widened another**: the **ten branch fills have never been measured as a
  set against the canvas** (the old d4 figures were ink-on-fill, a different claim,
  and they are gone with the steps they measured); ~~⚠️ **the fold's TINT has never
  been measured at all** — it composites `--tm-smaller` at 0.55 over whichever of
  the ten fills its parent wears, so its contrast is a function of where it hangs
  rather than of a token anybody can look up~~ ⚠️ **— CLOSED, and closing it is
  what found the inverted composite.** Measuring all ten is what surfaced that the
  tint's SIGN depended on its branch; the composite was reversed, and the family
  now measures **Y 0.0380–0.1248** against the canvas's 0.00482, contrast
  **1.605:1–3.189:1** against the canvas and **1.68:1–2.53:1 at ΔE 19.57–33.59**
  against the parent it is actually read against `[verified: run 2026-08-17,
  CIE76 — the canvas-relative half of that is a COOL-RAMP figure]`. **The fall
  from 4.05:1 is intended, not a regression** — a fold is not read against the
  canvas. ⚠️ **The parent-relative figures survive the retint untouched** (both
  ends are fills, and decision D4 froze them); **the canvas-relative ones were
  re-taken**: 0 of 61 `everyMapFill` and 0 of 1313 `everyFill` rows land at or
  under the warm canvas, and the darkest fold's headroom in **raw relative
  luminance** went 4.20× → **2.35×** and 5.62× → **3.13×** in the two sweeps,
  with the worst-case row names unchanged `[verified: run 2026-08-23 — spike]`.
  ⚠️ **What is still unmeasured is the DOT LATTICE over the tint**, which is a
  pattern fill nobody has put a number on; and ~~the ΔE 3.4 between an
  unclassified tile at the alpha floor and a fold tile~~ **— CLOSED by
  arithmetic** when `--tm-smaller` was re-pointed; the live pair is **ΔE 19.80 at
  full share and 25.03 at the alpha floor** on the warm ramp.
- ⚠️⚠️ **AND THE WHOLE SUITE-STYLE PASS SITS UNDER THIS HEADING, WHICH IS THE
  LARGEST THING STILL OPEN IN THIS DOCUMENT.** Every warm figure above is
  `[verified: run 2026-08-23]` — arithmetic over hex values from the Phase-0
  spike, or a headless font measurement — and **nothing in the pass has been seen
  on a display.** That matters more here than the marks alone suggest: launch QA
  on this branch has **never once come back empty**, and the mock-gap pass
  shipped believing it was done and got seven findings. Launch QA is a **phase**
  of the pass rather than an option (its ruling 6), and until it has run, the
  entire warm palette, the three returned faces and every figure re-taken against
  them are code-complete rather than done.
- ⚠️ **`prefers-contrast: more` has not been exercised on screen, and it now
  covers a THIRD raised token that has itself been re-derived three times.** The
  raised tokens are asserted `[verified: run]` and the two map dim levels became
  reachable in the fidelity wave; the calm pass added `--tm-kind-other-contrast`
  because the resting lift that widened the two greys had collapsed the *raised*
  pair to ΔE 3.12; the design review then had to re-derive `--tm-smaller-contrast`
  because its old value was **darker than the new resting one**; and the
  suite-style pass re-derived **all three raised halves warm** (`#A7A099` /
  `#877F76` / `#756E63`, ruling P4). ⚠️ **It covers TWO raised tokens again as of
  2026-08-23** — `--tm-kind-other-contrast` was deleted with the Kind mode, so one
  of the three near-misses below is now a near-miss about a token that no longer
  exists. **The item does not shrink with it**: the two survivors are pinned the
  same way, by the same recipe, and have never been on a screen either — which also corrected a token that had been
  shipping a `+27.59 L*` lift against a stated `+18.0` recipe for two passes.
  **Five QA passes have now run and none of them ran with the mode on, and the
  warm raised palette has never been on a screen at all.** A user who needs more
  contrast is exactly the user for whom the 20-percent tile is nearest to
  invisible — and is the only user who will ever see one of these tokens — so this
  is the raise most worth seeing rather than computing.
  ⚠️ **A near-miss caught by arithmetic is not evidence that the next one will
  be**: nothing in the suite can tell a raised palette that is legible from one
  that merely measures apart, and this pair has now had **three** near-misses —
  and **the third was not caught by arithmetic at all**, because the arithmetic
  was never re-run. It was found by a spike measuring the recipe against the
  shipped pair rather than reading either.
- ⚠️ **The tile's own type has never been seen at its smallest.** `rot-name` was
  first rendered in round 2 of the design review's QA and read correctly
  `[verified: launching 2026-08-17]`, but **the 13px `'name'` compact line, the
  11px 55-percent chain prefix and the dot lattice at 10 percent over the fold tint
  have only ever been arithmetic** — measured against the tokens, never observed at
  the sizes they exist for. The pass that landed them said so at every commit and
  it is collected here rather than left in a log.
- **The app icon and the mascot itself.** Brand surface, not product surface.
  ⚠️ **The icon's motif is a sunburst**, which is now a picture of a chart this
  product does not draw — a design decision to take rather than a refactor to
  schedule.
- ~~**The re-root morph's duration**, to be tuned by eye at M5.~~ Superseded by
  `--dur-zoom` at 320ms, which is the engine's `DEFAULT_ZOOM_MS` rather than a
  research target. **It has now been WATCHED on a real tree in both QA passes and
  still not been TUNED against one** `[verified: launching 2026-08-17]` — nobody
  has judged the number, and the tuning item survives the value change.
- **The manifest's key names**, which settled in Phase 1 alongside the scanner's
  payloads and are not a design decision.
- **Whether the light pair is ever shipped.** It is defined and unreachable, and
  whoever ships it reviews the values rather than inheriting them as settled —
  they have been measured, never rendered.
