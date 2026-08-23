# DriveShark — accessibility

**No longer a skeleton.** The keyboard map and the rules below are settled, and
as of Phase 4 every claim in this document had been checked against the shipped
source rather than against the intention — which corrected three of them, all
recorded in place. **A second Phase 4 pass then fixed what the audit found**, so
several of those corrections are now corrections of corrections; each says which
it is. What is still open is listed under "Known-open", and the M7 VoiceOver
criterion remains what it has always been: **a human pass**, with a numbered
script at the end of this file for the person doing it.

⚠️ **Revised for the treemap.** The sunburst is being replaced by a zoomable
treemap and this document has caught up with it: the keyboard map roughly doubled
(the same four arrows now mean two things, the bin gained keys, the toolbar
gained chords), Escape went from six meanings to eight, the row sentence gained a
type word, and **the keyboard cursor became visible on the chart for the first
time**, which closes the largest known-open this file carried. The architecture
did not change: **the inspector tree is still the accessibility surface and the
canvas is still one `role="img"` with one sentence** — the shape of the picture
was never the reason for that.

⚠️ **The fidelity wave (2026-08-17) then rebuilt the chrome under it, and three
of those changes are this document's business.** The toolbar stopped being a
strip of its own and became the contents of the 44px titlebar — which moves
nothing in the tab order and changes what a reader meets at the first stop; the
inspector rail gained two buttons, so it is **three focusable stops rather than
one** and has a verb for the first time; and the rail now **retains the last
pointer subject** when the pointer leaves the map, which is what makes those
buttons safe. The script at the foot has grown a step for the second, and the
third is recorded under the two-cursors rule. `[verified: source]`

⚠️ **The calm pass (2026-08-17) then changed what several of those surfaces
SAY, and four of the changes are this document's business.** The layout now reads
through chains of one-child folders, so **a run of crumbs can name one step of
the map** — they are grouped visually, every one of them is still a button, and
**⌘↑ skips the run** rather than pressing four times for one picture. The depth
control's options became **`up to N`**, because the layout treats the number as a
cap — ⚠️ **since REVERSED to `N levels` under a visible `Detail:` label; see the
tab-order section.** The Full Disk Access band gained a named **Dismiss**. And the
fold's *tile* label changed while its *spoken* sentence did not, which was recorded
as a divergence — ⚠️ **since CLOSED, in the voice's favour.** **Everything here is
`[verified: source]`** — the calm pass's own QA was sighted, like the two before
it.

⚠️ **The design review (2026-08-17) then landed eleven approved findings, and
FIVE of them are this document's business.** **The fold's four spellings collapsed
into one** — `lib/speech.ts`'s `LABELS.fold` was deleted rather than corrected, so
the sentence a listener hears and the words a sighted reader sees are now the same
words, which closes the longest-running known-open in this file. **A click on a
fold no longer re-roots**: it locks the rail, and what that rail can and cannot
enumerate is recorded under the two-cursors rule rather than glossed. **The depth
control's `aria-label` became a visible `<label>`**, one name for both audiences.
**The trail moved into a 34px row of its own with an ↑ control at its left end**,
which is a new tab stop. And **the version chip left the window**, taking About's
only trigger with it — About now lives in the settings sheet at ⌘,. Everything in
this block is `[verified: source]`; the pass's own two QA rounds were sighted, like
the three before them.

⚠️ **The suite-style pass (2026-08-23) changed no semantics, no AX surface and
no copy but one, and saying so precisely is this file's business too.** It
revalued the neutral palette to the suite's warm charcoal family and returned the
three vendored suite faces (`docs/briefs/suite-style-context.md`), and **the
keyboard map, the tab order, every accessible name, every row sentence and every
announcement are byte-identical across it**. What it does touch here is
narrower and is reconciled at each site below: **the measured figures moved
because their GROUNDS moved** (the two-cursors rule's cream figures, and the
`--text-muted` claim in the contrast section, which crosses back UP through AA);
**the distinction between the three marks is now geometric rather than hue-based**
(ruling P3, under the two-cursors rule); and **one user-facing string changed** —
the About panel's typeface credit, which names three faces again. Nothing in this
pass has been seen on a display or heard by anybody. `[verified: source]`

⚠️ **Nothing in the treemap revision has been heard by a screen reader either**,
and the `[verified: launching]` marks below all date from Phase 4 and describe
surfaces the revision did not touch. Where a treemap-era claim is marked
`[verified: source]`, that is exactly what it is worth. **All FIVE launch QA
passes were driver-driven and sighted**: they establish that these surfaces are
on screen and behave, and they establish nothing at all about what is said.
⚠️ **The fifth pass is the sharpest illustration of that gap in the file.** It
found the hidden-space tile printing the words `hidden space` and nothing else —
no size, no `{n} folders unreadable`, no `Grant access` — at the shipped viewport
`[verified: launching 2026-08-17]`, which is a defect **entirely in the eyes'
half of the pair**. The `hidden space` TREE ROW, which is this document's
business, was correct throughout and said its cause. That asymmetry is ruling 12
working, and it is also the reason a sighted pass cannot stand in for the M7 one:
**the surface this file governs was the surface QA could not check.**

⚠️ **Nothing in the fixing pass was heard by a screen reader.** Where a claim
below is marked `[verified: launching]` it means the views were mounted in real
Chromium and **Chromium's own accessible-name computation was asked what it had
built** — which is the only automated check that can tell an attribute that is
present from a name that is computed, and is exactly the distinction two of these
bugs turned on. It is still not a person listening, and it is not the M7
criterion.

⚠️ **Where a sentence here and the code disagree, the code is the fact.** This
document is the contract, so a divergence is a bug in one of them — but it is
resolved by looking, not by preferring the document. Two of the three corrections
below were sentences that had been true when written.

Accessibility is one of the two things DriveShark is meant to be visibly better
at than the paid incumbent — the other being honest accounting. The research
measured the incumbent's main window exposing **four accessibility elements in
total** (`BUILD-PLAN.md` §7): effectively invisible to VoiceOver and to
automation. That is the bar, and clearing it is not a stretch goal.

## The keyboard map

Everything reachable by mouse is reachable from the keyboard.

**The table below is the landed one**, and `test/renderer-keymap.test.ts` is its
source of truth: the map is a pure function precisely so this contract is
checkable without a screen reader, a window, or a person remembering to try ⌘⌫.
`[verified: source, lib/keymap.ts + renderer-keymap.test.ts]`

| Key | Action |
|---|---|
| ↑ ↓ | Move between siblings — **in the tree** |
| → ← | Descend into a child / ascend to the parent — **in the tree** |
| ↑ ↓ ← → | Move the **map's** cursor to the nearest tile in that direction, when the tree does not have focus |
| Return | Re-root on the current item — **folders only; a file row refuses** |
| Space | Preview |
| Escape | Ordered: close the context menu, then the confirm sheet, then settings, then the preview, then clear the filter, then clear the selection, then go up a level, then return to the picker |
| ⇧F10 / Context Menu key | Open the context menu for the focused row |
| ⌘[ ⌘] | History back / forward, browser semantics |
| ⌘↑ | Enclosing folder — **the nearest one the map draws differently** |
| ⌘↓ | Zoom into the largest **folder** child of the current root — files are skipped, and with no folder among them the key does nothing |
| ⌫ | Stage the current subject into the Collector |
| ⌘⌫ | The same — the platform's move-to-trash chord, kept as an alias |
| ⌥⌫ | Take it back out again — ⚠️ **mapped, not yet dispatched**; see Known-open |
| ⌘F | Go to the filter field |
| ⌘R | Rescan |
| ⌘O | Scan a folder |
| ⌘, | Settings |

⚠️ **The `1` and `2` bindings are GONE — one row removed, 2026-08-23.** They read
*"Colour by size / colour by kind — including while the Detail control has
focus"*; the Kind colour mode was removed by user decision, one mode needs no
switch, and the two keys went with it (ruling K4,
`docs/briefs/kind-removal-context.md`). ⚠️⚠️ **THE DIGITS ARE RETIRED AND THE
TRAP THEY WERE CAUGHT IN IS NOT** — the Detail `<select>` is still on the bar and
still runs type-ahead over `2 levels` … `6 levels`. `2` no longer collides with
anything the app claims, so a bare `2` at a focused Detail control now *correctly*
selects `2 levels`; the next global printable key anybody adds walks into the same
door. See **⚠️ The one native control that ate a global key** below, which is
kept in full. `[verified: source — kind-removal brief, K4]`

**Escape is ordered, and the order is the whole design.** One key, **eight**
meanings, resolved by what is currently open: menu, then sheet, then settings,
then preview, then the filter, then the selection, then up a level, then back to
the picker. The user never has to know which will happen, because the answer is
always "undo the most recent thing that put me here".

**Drill-down stops at folders, and it is one rule across four gestures.** Return,
a double click on a row, a click on a tile and ⌘↓ all end at the same
`reroot` — and re-rooting on a **file** draws a map with nothing in it: the root
cell is never painted and a file has no children, so the canvas comes up blank
under a breadcrumb ending on the file and a status line stating its bytes are in
view. It is the objection this document already records for `hidden space` — *a
zoom into it would be a blank map claiming to be a folder* — arriving at a real
node. So a file **refuses the zoom verb and keeps every other one**: it is still
reachable by ↑ ↓ and by the map's cursor, still described by the panel, still
staged by ⌫ and found by `Reveal`. ⌘↓ **skips** file children rather than
stopping at one, and does nothing at all where no folder child exists. *Fail if:*
a Return, a double click or a ⌘↓ leaves the panel describing something the map is
not drawing.

### ⚠️ The one native control that ate a global key

**A focused `<select>` is not a neutral bystander for a bare printable key.**
`isFormField` answers true for `SELECT`, so `mapKey` returns `null` and the key
is "left to the field" — which for a `<select>` means the platform's **type-ahead**.
The Detail control's options are labelled `2 levels` … `6 levels`, so with it
focused a bare `2` matched `2 levels`, fired a **trusted** `change`, and silently
set the map to two levels and persisted it — while the key's documented meaning,
*colour by kind*, never happened and nothing was announced.

**That is how six design passes came to be reviewed at the wrong depth.** The
`prefs.json` found on the review machine held `depth: 2` **and**
`colourMode: "size"` — had the `2` reached the key map it would say `"kind"`, so
the pair is the signature of a `2` swallowed by the select
`[verified: run 2026-08-18]`.

The fix hands the two digits back: the toolbar suppresses type-ahead for the keys
the global map claims and dispatches the mode itself.
⚠️ **`preventDefault()` alone would have made the key DEAD rather than correct** —
`main.ts`'s document handler opens with `if (event.defaultPrevented) return;`, and
`mapKey` answers `null` anyway while the `<select>` is `document.activeElement`.
Two independent reasons, either fatal.

⚠️ **Space is deliberately NOT taken back.** On a focused `<select>` it opens the
popup — the platform's universal "activate the focused control" — and that
outcome is *visible* and undone by one Escape. The line is drawn at **silent and
stateful**, not at *printable*. `3`–`6` type-ahead is untouched and is a genuine
convenience.

~~**Launch-QA step, because no test in this suite can dispatch a key at a real
`<select>`:** click Detail, pick a depth, press `2` — the mode must switch to Kind
and Detail must not move. Then press `3` with Detail still focused and confirm it
still selects `3 levels`.~~

⚠️⚠️ **THAT QA STEP IS SUPERSEDED AND EVERYTHING ABOVE IT STANDS — 2026-08-23.**
The `1` and `2` bindings were removed with the Kind colour mode, so there is no
mode for a `2` to switch and no suppression left to exercise: the toolbar's
type-ahead suppression is deleted along with the keys it was protecting, and a
bare `2` at a focused Detail control is *supposed* to select `2 levels` now.
**The section is kept whole because the lesson is not about these two digits.**
It is: **a focused native control eats a global key, the test that asserts the
app declined it is GREEN, and the damage is silent and stateful.**
`renderer-keymap.test.ts` asserted the decline and was green throughout, because
it tested the mapper's return value rather than the platform's default action.
**The next global printable key on this bar re-opens this exactly**, and the
replacement QA step is the general one: *for any bare printable key the global
map claims, focus the Detail control, press it, and confirm the map did what the
key says and the depth did not move.* Today that set is empty.
`[verified: source — kind-removal brief, K4]`

### The four rules that make this table more than a list

**1. The four arrows mean two different things, and only the document handler
knows which.** With the tree focused they walk the LIST — a VoiceOver user
navigates the hierarchy without touching the map, and doing that through re-roots
would animate a zoom on every arrow press. Reaching the document handler instead,
they move the map's own cursor to the nearest tile in that direction, resolved
through the engine's `nearestCell`. The tree's handler runs first and
`preventDefault`s what it claims, so **an arrow reaching the document is an arrow
the tree declined** — which is why only that handler can answer the question.

> ⚠️ **`treeHasFocus` is the one field on `KeyContext` where absent does NOT mean
> `false`, and the inversion is deliberate, load-bearing and fail-safe.**
>
> Had absent meant `false`, `views/inspector.ts` — which builds a `KeyContext`
> literal, does not set the field, and was outside the phase that added it —
> would have started resolving ↑↓→← to the map's moves the moment the field
> landed. Its switch has no branch for those, so it would have answered "not
> ours", skipped `preventDefault`, and **silently killed row navigation in the
> tree**. The tree is this product's accessibility surface, and nothing in the
> type system would have said a word.
>
> So the default is the answer this map has always given, and only an explicit
> `false` — which only the document handler passes — switches the arrows to the
> map. **When `views/inspector.ts` is next opened it should pass `true`
> explicitly**, at which point this can become an ordinary absent-means-false
> flag. `[verified: source, lib/keymap.ts]`

**2. Every bare key stands down inside a form field, and it is a DATA-SAFETY rule
rather than a polish one.** The map grew bare keys — `1` and `2` were the colour
modes (⚠️ **removed 2026-08-23** with the Kind mode; **⌫ is the bare key that
remains, and it is the one this rule was written for**), and **⌫ stages the
current subject for deletion**. The ⌘F filter is a text
field on the same screen. Without this rule, **backspacing a typo out of that
field stages a folder**, from a keystroke that was editing text, with nothing on
screen to connect the two. `AGENTS.md`'s Data safety section is about the write
path; this is the same concern one layer up, where the *subject* is chosen.

It suppresses some ⌘-chords too, because macOS text views already own them: ⌘⌫
deletes to the start of the line, ⌥⌫ the previous word, ⌘↑ jumps to the top of
the document, ⌘[ and ⌘] are outdent and indent. **Exactly four chords survive a
focused field** — ⌘O, ⌘,, ⌘R and ⌘F — because none of them can be text editing,
and ⌘F in the field it already owns reselects what is there, which is what every
find bar on the platform does. Escape survives too, because Escape is never a
character.

**3. ⌘F is the only chord gated on the modal flags, and the line is "does it move
focus".** ⌘R, ⌘O and ⌘, act on the app without disturbing where the keyboard is
and are deliberately *not* gated — asserted as such, so a future tidy-up cannot
quietly extend the gate to them. ⌘F's whole job is to relocate focus, and firing
it while a dialog is still on screen and still trapping Tab would tear the user
out of it, with the dialog's own Escape then closing something they can no longer
see.

**4. ⌘R is rescan and stays rescan — a recorded divergence.** The treemap design
spec assigns ⌘R to "reveal in Finder". The house map has meant rescan since Phase
2, and reveal lives on the context menu and the inspector's Reveal button, both
keyboard-reachable. Neither is to move. **And `3` is left free on purpose**: the
spec's Age colour mode is deferred because the frozen `.dsks` record carries no
mtime, and a key bound to a mode that does not exist is how the mode gets
re-added by whoever finds the key.

⚠️ **`1`, `2` AND `3` ARE ALL FREE NOW, AND THE REASONING ABOVE IS WHY THAT
MATTERS RATHER THAN WHY IT IS FINE.** Age was *deferred* and Kind was **removed**
(user decision 2026-08-23, ruling K4): the product has **no colour modes at all**,
so the digit block is unclaimed end to end. The argument above was written about
one key and applies to the block: **a digit bound to a mode that does not exist is
how the mode comes back**, and three unbound digits beside a `<select>` whose
options are `2 levels` … `6 levels` is also how the gotcha in **⚠️ The one native
control that ate a global key** comes back. `[verified: source — kind-removal brief, K4]`

**The order is by recency of arrival, not by importance**, and that is what makes
it predictable without being learned. A modal can only have been put there after
the thing underneath it, so "the most recent thing" and "the topmost surface" are
the same answer. Reordering these on any other principle produces a key that
dismisses something the user is not looking at.

Mechanically, there are two halves and **both are kept on purpose**:

- **The modal surfaces swallow their own Escape** before the inspector's handler
  sees the event. That is the Phase 3 precedent and it stays — it is defence in
  depth, and it is load-bearing on the picker screen, where no inspector is
  mounted to have a handler at all.
- **`lib/keymap.ts` also knows about them**, through `menuOpen`, `sheetOpen` and
  `settingsOpen` on `KeyContext`. Until Phase 4 the chain lived in two places
  that were each correct and neither reviewable: the map knew the preview and the
  chart's ladder, and three keydown handlers knew the rest, so no single file
  contained the order this document specifies. It is now one table in
  `renderer-keymap.test.ts`.

**The two new links sit where the rule puts them, not at the end.** The filter
and the selection are both things the user PUT THERE, so by "undo the most recent
thing" both come before "go up a level", which undoes a navigation that happened
earlier. **The filter goes before the selection because it is the cheaper of the
two to rebuild** — retyping a few letters against re-clicking a set of tiles —
and one press of a key should never be able to destroy the more expensive one
while the less expensive one is still up. Two presses clear both, in that order.
The order is ruled rather than the code's to choose.

**The three modal flags are resolved before the screen test, and settings is why.**
`⌘,` opens settings from *either* screen, so it is the one modal that can be up
over the volume list — where there is no chart to go up a level in. Escape on the
picker resolved to nothing before Phase 4, which meant a sheet the key declined
to close.

The flags are **optional** on `KeyContext`: absent and `false` mean the same
thing, so a caller written before they existed resolves exactly as it did. That
is asserted rather than assumed — and it stopped being hypothetical in Phase 4,
when **`views/inspector.ts` began filling all three in**. Until it did, the tree
resolved Escape to "go up a level" while a modal was open, and its three
`close-*` branches fell through to a `default` that answered "not ours" for a key
the map had just resolved. It asks the surfaces rather than remembering, because
none of the three is opened by the tree. `[verified: source]`

**Modal surfaces trap focus and say so.** The confirm sheet and the settings
sheet carry `role="dialog"` **and** `aria-modal`, keep Tab inside themselves
while open, and return focus to where it came from on close. Initial focus in
the confirm sheet lands on "Keep them" — the safe answer is the default gesture.
Settings focuses its close button, for the same reason in a different shape: its
one action *leaves DriveShark* for System Settings, and a Return keypress on a
sheet that opened while somebody was typing must not switch applications.

**The preview is the deliberate exception, and the asymmetry is worth knowing
about.** It is `role="dialog"` *without* `aria-modal`, because it floats over a
chart the user may keep reading and claiming modality would tell a screen reader
the rest of the window is inert when it is not. But it still traps Tab. So a
sighted keyboard user cannot leave it with Tab while a VoiceOver user reading
with VO-arrows can walk straight out of it — **Escape is the only exit that
behaves the same for both**, which is why it is the first link of the chain the
chart owns.

The context menu is `role="menu"` with arrow-key traversal, portalled to the body
root so no ancestor stacking context can trap it.

> ⚠️ **This paragraph used to end "it has no accessible name, and no keyboard
> opener". Both are closed.** It is named `Item actions` — a fixed name rather
> than one built from the subject, because the items already name the subject's
> actions and a menu renamed per node would make the same gesture announce
> differently every time. And **Shift+F10 and the Context Menu key both open it**,
> mapped to a `context-menu` action and dispatched by the tree for the FOCUSED
> ROW. The keymap's shift-chord early-return was narrowed to that one key rather
> than dropped, so every other shifted chord is still free.
> `[verified: launching — Chromium's own accessible-name computation over the
> mounted view reports `role: menu, name: "Item actions"`, and a synthetic
> Shift+F10 on the tree reaches the opener with the focused row's element]`

**A keyboard-opened menu is anchored to the row, not to the pointer**, and that
is the two-cursors rule reaching one more surface. The mouse regularly rests
somewhere the keyboard cursor is not; opening at the last pointer position would
describe a subject the user did not choose, and for a sighted keyboard user it
would open off screen.

The ⌘-chords are the macOS spellings a user already has: `⌘[` and `⌘]` are
back and forward everywhere on the platform, `⌘↑` is enclosing folder in Finder,
`⌘⌫` is move to trash. None of them are DriveShark inventions, and none should
be redefined for internal consistency.

### ⌘↑ skips the levels the map read through, and a dead key is the alternative

⚠️ **The layout reads THROUGH a chain of one-child directories** — a folder whose
dominant child holds 90 percent or more of it is drawn merged with that child, so
`Users` and the home directory inside it are **one tile and one step of the map**
(the mechanism and its bounds are in [`design.md`](design.md)). The trail still
publishes every level, because each one is a real place; what changed is that
several adjacent crumbs can name **one step**.

So "enclosing folder" resolves to **the nearest enclosing folder the map draws
differently**: `upTargetFrom` starts at the parent and walks back over any crumb
marked `hoisted`, and **it never goes past crumb 0** — the volume root is a
destination even when the whole trail is one read-through, because it is where
the picture is bounded by the disk rather than by a folder.
`[verified: source, views/breadcrumb.ts — `upTargetFrom`, wired into main.ts's
`up` arm]`

**The alternative is a control that looks broken, which is why this is an
accessibility rule rather than a convenience.** Re-rooting on a crumb the map
read through requests a new map, re-roots the whole app and **redraws the
identical tiles**. Press ⌘↑ four times through a
`Library/Application Support/Vendor/Data` chain and nothing observable happens
four times — indistinguishable from a dead key, and worse for a screen-reader
user than for a sighted one, because the heading they are being read back is the
same heading each time with nothing to say the key did anything at all.

## The two-cursors rule

There are **two independent cursors**, and conflating them is the mistake this
rule exists to prevent:

| Cursor | Driven by | State |
|---|---|---|
| Pointer | The mouse | `hoverId` |
| Keyboard | The keyboard map above | `focusId` |

**The chart highlights `hoverId ?? focusId`.** The pointer wins while it has a
subject; the keyboard cursor shows through whenever it does not.

Both exist at once, and regularly disagree — a keyboard user's cursor sits on one
tile while the mouse rests over another. Collapsing them into one "selection"
produces an interface where moving the mouse silently relocates the keyboard
cursor, so the next arrow key moves from somewhere the user did not put it. This
is also why the focus treatment is cream ([`design.md`](design.md)): the cursors
need distinguishable visual languages, or the user cannot tell which one their
next keystroke will act on.

> ⚠️ **The VALUE did not move and the ARGUMENT under it did.** `--focus` is still
> `#F7EEDD` — the suite-style pass left it, `--focus-soft` and the two-cursors
> doctrine untouched, and both tokens are on the brief's verified-UNCHANGED list
> rather than merely unmentioned (ruling P3). But the sentence that used
> to justify it was "every other cream value went neutral, which makes `--focus`
> the only warm colour left", and **on a warm ground that is simply no longer
> true**. The replacement is narrower rather than weaker: the ring is told apart
> by being **the one near-white thing**, and by the 2px offset that puts it
> outside the control against bare ground. Measured on the new palette, `--focus`
> is **15.49:1 on `--surface-0`** and **15.05:1 on the canvas**
> `[verified: run — spike 2026-08-23]`. ⚠️ **Both are figures that became true
> AGAIN** — they held before the treemap-era retint, were false through it, and
> are right once more because the warm ramp came back. The pass files that under
> its own §Open items as the coincidence class, on the reasoning that **a rule
> that is right again by coincidence looks exactly like a rule that was
> maintained**, so it is recorded rather than quietly relied on.

> ✅ **The keyboard cursor is now VISIBLE on the map, and this closes the largest
> known-open this document carried.** It read: "the chart has **no** per-arc
> focus highlighting at all — the store exports the `hoverId ?? focusId` rule as
> the single place that expression is written, and **it has no call sites**".
>
> All three things it said were needed have landed: the map paints a focus
> outline when the pointer is off it (the overlay falls back to the focused cell
> rather than clearing); **a `nodeId → cell` map exists**, rebuilt whenever the
> map changes; and the expression is written across the two entry points — the
> hover path takes the pointer's subject sixty times a second and never reads the
> store, and the render path supplies the fallback. `[verified: source,
> views/treemap.ts]`
>
> ⚠️ **The synthetic-node half is closed by construction rather than fixed.** The
> `nodeId → cell` map indexes only real nodes, because a synthetic tile carries
> `-1` by the wire's capability rule and indexing those would let a lookup for
> "node −1" answer with whichever fold happened to be last. So a fold tile and
> `hidden space` still cannot hold the keyboard cursor **on the map** — they
> are reachable in the tree, which is the accessibility surface, and that is
> where a screen-reader user meets them.
>
> ⚠️ **An exploded map puts TWO folds on one level and they do NOT collide on
> that rule**, which is worth stating because they easily could have. Both keep
> the layout's "the node whose tail it is" convention for `nodeId` rather than
> both answering `-1`, so their `${kind}:${nodeId}` keys differ — and the pairing
> function would not have reported a collision, because its map keeps the last
> duplicate and the length stays full. A silent wrong pairing across a zoom is the
> failure that was avoided.

**Three marks can now land on one tile, not two.** The treemap added a
multi-select, so the visual answer is three-way: a hover outline, a teal
selection outline, and the cream focus ring. Two cursors is still the *rule*;
three marks is what the rule has to survive.

⚠️ **AND THE DISTINCTION BETWEEN THEM IS GEOMETRIC NOW, NOT HUE-BASED — ruling
P3, and it is this document's business because it is the rule that answers "which
cursor will my next keystroke move".** This paragraph used to call the hover mark
**neutral**, against a cream ring. On the warm palette it is neither: the hover
edge is a `var(--text)` bridge and `--text` is now cream `#F3EFE7`, which puts it
**ΔE 4.98 from `--focus`** `[verified: run — spike 2026-08-23]`. Hue alone no
longer separates those two marks. The collision was measured and **accepted**
rather than designed away — `--focus` stays `#F7EEDD` because its "not
negotiable" status is this doctrine and not a hue budget, and `--tm-hover-edge`
stays a `var(--text)` bridge because it is one of the two sanctioned firewall
crossings and minting a literal for it re-opens the firewall ruling. What tells
the three apart is where they are drawn:

| Mark | How it is told apart |
|---|---|
| Hover | `--tm-hover-edge`, 2px, drawn **on** the tile's own boundary |
| Selection | teal, 2px, **on** the boundary, plus a ✓ chip — hue does this one |
| Focus | cream, 2px, at `outline-offset: 2px` — **outside** the boundary, with a gap of ground between it and the tile |

**The focus ring is the only one of the three not touching the thing it marks,
and that separation is now the mechanism rather than a refinement.** ⚠️ **So the
offset and the 2px width may not be removed by a later pass without re-opening
ruling P3** — they were cosmetic while hue carried the distinction and they are
carrying it now. The offset is load-bearing for a second, older reason as well,
which is why deleting it fails twice: the ring is drawn against the page ground,
where cream measures 15.49:1, and drawn **on** an accent fill it would measure
**3.24:1** — on the one affordance a keyboard user cannot do without.
`[verified: source, tokens.css `--focus`; ruling P3,
docs/briefs/suite-style-context.md]`

### The rail retains the last pointer subject, and that is what makes its buttons safe

⚠️ **User decision D4 (2026-08-17) amends `hoverId ?? focusId` for the inspector
panel only, and it is a data-safety decision rather than a convenience.**

While the rail was a read-out, the pointer leaving the map resetting it to the
zoom root was complete and honest: a true statement about a map nobody is
pointing at. **The rail now carries buttons**, and the same reset means the
subject changes out from under the user during the one gesture those buttons
require — moving the pointer *off* the map and onto the rail. The tile whose
numbers were on screen when they started reaching would be the zoom root by the
time they arrived, and `Add to bin` would stage it. **A button that acts on
something other than what the panel is showing is the exact shape of the failure
`AGENTS.md`'s Data safety section exists to prevent**, one layer up from the
write path, where the *subject* is chosen.

So the last pointer subject is held. **It is not a third cursor**, and four
properties are what make that true `[verified: source, views/inspector.ts —
`resolveSubject`]`:

- **it never wins.** A live hover beats it, and a focused tree beats both — the
  keyboard's outright win is required anyway, because `aria-activedescendant` may
  only name a row that is rendered;
- **it is dropped by everything that makes it stale**: a new map (a re-root, a
  rescan **or a window resize**, since it is a cell index and every one of those
  renumbers the cells), a filter or a selection being *cleared* — Escape's
  observable half — and leaving the result screen;
- **the buttons re-check at the moment of the click**, against the same predicate
  that decided whether to enable them, reading the subject the rail is currently
  *showing* rather than re-resolving one;
- **synthetics are refused.** A fold's `nodeId` is `-1` precisely so nothing can
  address the parent directory by accident, and staging a whole folder because
  the pointer was over its fold tile is that rule's whole purpose.

### Clicking a fold locks the rail, and the rail is one level short of the answer

⚠️⚠️ **THE FOLD'S CLICK IS NOW A KEYBOARD-CURSOR GESTURE REACHED WITH THE MOUSE,
AND IT IS THE ONE PLACE THIS DOCUMENT HAS TO RECORD A COST RATHER THAN A FIX.**

It used to re-root on the fold's **parent**, which gave the folded children the
whole viewport so most of them cleared the floor and appeared. The mechanism was
real; what it cost is that clicking a small grey rectangle at the edge of a frame
**lurches the whole map** to the frame the reader is already inside. So the fold
answers `-1` to the zoom and the gesture dispatches `actions.focus(owner)` instead
— **ruling 2's inspector lock**, since `store.highlightId` is `hoverId ?? focusId`
and `resolveSubject` already honours it. No new mechanism, no new state, and the
keyboard cursor lands somewhere a keyboard user could also have put it.

⚠️ **What the locked rail can then enumerate, exactly:**

- **it CAN** name the owning folder, its size, its share and its badges, and list
  **the parent's DRAWN children plus the fold's own row** — which is what the fold
  swallowed, as one line with a count and a byte figure, plus `foldLargestLine`
  naming the single largest thing inside it;
- **it CANNOT** enumerate what is inside the fold. There are no rows for the
  folded children, and there is no gesture that produces them. **This is now the
  only way to ask about them, and the answer it gives is one level short** — where
  the re-root at least made them appear on the map.

**The deferred rail-children item in [`tasks.md`](tasks.md) is load-bearing on
this**, and it moved from a convenience to a gap in the "everything reachable by
mouse is reachable by keyboard" criterion's neighbourhood: what is unreachable is
unreachable *both* ways, which is why it is a known-open rather than a P1.3 defect.
**The "closed by geometry" ruling retires with the gesture** — the px floor no
longer frees a fold's children by anybody clicking anything.

**`foldFocusNode` prefers `explodedNodeId` over the parent cell**, and on an
exploded map those are different folders: a promoted level puts two parents'
children in one rect, so the second fold's `parentCell` is the root and following
it would answer with the volume — the one subject the reader can already see.
`[verified: source, views/treemap.ts — `foldFocusNode`]`

⚠️ **The retention is the RAIL's, not the store's, and the ⌫ key does not see
it.** With the pointer off the map the key's subject is the selection if there is
one, and otherwise `focusId` — the keyboard cursor. So while the pointer rests on
the rail, the button and the key can act on different things, and **neither is
wrong**: the retention is a pointer affordance for a pointer gesture, and a
keyboard gesture has no business inheriting where a mouse was left. It is
recorded because the two look like one mechanism and are two.
`[verified: source, main.ts — `binSubjects`]`

## The accessibility surface is the tree, not the map

**The canvas is `role="img"`** with a label describing what it shows. It is not
an interactive accessibility container, and **its tiles publish nothing.**

**The label is one sentence, and it points at the tree:**

> `Treemap of <root name>, <total>. Use the list beside it to explore.`

`[verified: source, views/treemap.ts]` Three properties of it are decisions
rather than wording:

- **The total is the SPOKEN byte string, never the compact one.** This is the
  only thing a screen-reader user gets from the map and it is read aloud every
  time; the compact `128.5 GB` is heard as "gee bee".
- **It is present from mount**, so the element is never an unlabelled
  `role="img"` — which is an image a screen reader announces and cannot describe
  — and it is replaced on every map change.
- **The overlay canvas is `aria-hidden`.** Two images with the same label is one
  image announced twice, and the second is a hover treatment that describes
  nothing on its own. One `role="img"` for the map; the layer over it is
  decoration.

**The inspector tree IS the accessibility surface.** It is a real tree with real
semantics — names, sizes, percentages, positions — over real elements. A
screen-reader user navigates the tree; the map is a picture of what they are
navigating.

⚠️ **The inspector's "three biggest things" glance is GONE, and the argument for
hiding it is what argued it away.** It was `aria-hidden` because those rows were
the first three rows of the tree directly above them — same cells, same order,
because the layout emits children size-descending — so publishing them would have
been a second unnavigable copy of three items a screen-reader user had just been
read, with none of the tree's semantics: no position in set, no level, nothing the
arrows reach. **The design review's finding 8 drew the obvious conclusion from a
block that had to be hidden from half the audience: one size-sorted list already
IS the largest-inside list.** `LARGEST INSIDE` is deleted and the tree is the only
list. **Nothing is lost to a listener** — the rows they could reach are exactly the
rows they could reach before.

⚠️ **What replaced the freed ink is `aria-hidden` for the same reason, and RULING
9 IS UNCHANGED.** Each child row now carries a proportional bar behind its name, at
that row's own branch fill. It is **decoration**: `aria-hidden`, no listener, no
name, and **no transition** — the row's `role="tree"` pool is still the entire
accessibility surface, and a quantity a listener needs is in the row's spoken
sentence as a percentage, where it always was. A bar whose width changes is the
canonical thing to animate and this one changes on every mouse-move, so the rail's
no-animation rule is asserted over it by name.
`[verified: source, views/inspector.ts — `.inspector__bar`]`

> ⚠️ **The correction recorded here at the Phase 4 audit is now closed.** It read:
> "every navigation the chart offers is available there" is not true, because
> **Show in Finder** and **Open in Terminal** are reachable only by right-clicking
> and nothing binds a key to the menu. Both keys are bound and the tree opens the
> menu for its focused row, so the original sentence is true again. The history is
> kept rather than deleted, because a claim that was false once is worth being
> able to re-check. `[verified: source, and launching — a synthetic Shift+F10 on
> the mounted tree reaches the menu opener with the focused row]`

### The tree drills down, and it no longer claims to expand

**This is a correction to the word "levels" above, and it went the other way from
most of them: the code was making a claim the DOM did not support, and the fix
was to stop making it rather than to build the structure.**

The panel lists **one node's children, flat**. `→` does not open a row in place —
it REPLACES the list with that row's children and promotes the row to the
heading. So:

- **No row carries `aria-expanded`.** It used to be set to `"false"` on every row
  `→` could descend into, and was never once set to `"true"`, because there is no
  state in which it would be: the row that advertised itself as collapsed is not
  in the DOM afterwards at all. A screen reader saying "collapsed" was offering a
  gesture whose result is "the thing you were on is gone".
- **Every row is `aria-level="1"`.** It used to be computed from the arc's ring,
  which announced "level 4" over a DOM containing exactly one level and no
  level-3 sibling to move to. `aria-level` counts from the root of the
  ACCESSIBILITY tree, not from the root of the disk.

**The depth is not lost, and that is what makes this the honest choice rather
than a reduction.** The breadcrumb publishes the crumb trail and the panel's
heading names the current subject — both with elements a user can actually
navigate to. `aria-posinset` and `aria-setsize` still carry the position within
the list, which is the part that was always true.

`[verified: launching — Chromium's accessible-name computation over the mounted
tree: every visible row reports `aria-expanded` absent, `aria-level="1"`, correct
`posinset`/`setsize`, and a computed name of the form `Users, 128.5 gigabytes, 74
percent of Macintosh HD`]`

### The row sentence, and its three recorded divergences

The landed shape is **`<name>, <type word>, <size>, <share> of <parent>`**:

> `Caches, folder, 86.2 gigabytes, 41 percent of Library`

The type word is said on **exactly the evidence the visible `folder` mark is
shown on**, so the voice and the eye cannot disagree about whether a thing is a
folder. ⚠️ **That mark is no longer a BADGE — it is the last clause of the rail's
one stats line** (`99 items · 81% of disk · folder`). `badgeFolder` and its
evidence rule are untouched; only the word moved, because a chip saying `folder`
above a line ending `· folder` was one fact by two mechanisms. **`BADGE_KINDS` is
now `['regenerates', 'unreadable']`** — the two that are risk claims wearing the
confirm sheet's colours `[verified: source, views/inspector.ts]`. Nothing left
the AX surface: the word is still text in the DOM, and the row sentences are
byte-identical.

⚠️⚠️ **THE `regenerates` BADGE CHANGED ITS SOURCE ON 2026-08-23 AND NOT ITS
SPOKEN OUTPUT, AND IT IS RECORDED HERE BECAUSE IT VERY NEARLY CHANGED NEITHER —
IT VERY NEARLY VANISHED.** The badge read `CellWire.kindClass` off the wire, and
that field existed for the Kind colour mode. Removing the mode's wire fields
blind would have **silently killed a data-safety annotation and its spoken
announcement, with no red anywhere** — the badge/chip pairing test compares CSS
token names only, so it would have gone on passing over a badge nothing rendered.
Ruling K3 re-sources it: the badge now asks the injected engine rule
`regenerates(name, isDir)` — both fields already on `CellWire` — through the same
injection pattern the confirm sheet uses, and a new test catches its loss, proven
by negative control. **After this, "the rail's word and the sheet's chip are one
claim from one rule table" is MORE true than it was**: until now the two surfaces
reached the same table by two different mechanisms.
`[verified: source — kind-removal brief, K2/K3]` ⚠️ **The badge CONTAINER stopped toggling its own `hidden`
afterwards, and that changes nothing here either.** It was a layout fix — the
strip jumped 0 → 17.59px above a tree that repaints on every mouse-move, and a
`min-height` cannot floor a box `display: none` stops generating — so the
container now always renders while **the badges keep their own `hidden`**.
**"A badge that does not apply is out of the tree" is a claim about the badges
and it still holds**; an empty container publishes nothing. The
fold row needs one more fact and puts it first, because it is the answer to the
question the row provokes: `1,204 smaller items, 593.5 megabytes, less than 1
percent of Users`.

⚠️ **THE FOLD'S SPOKEN SENTENCE CHANGED WITH THE DESIGN REVIEW, AND THE DIVERGENCE
THIS PARAGRAPH USED TO RECORD IS CLOSED.** It said `smaller objects, 1,204 items,
…`, and that was **two faults in one clause**. The noun was `objects` — the last
surface still using it, after the tile, main's wire label and the CLI's dump had
all settled on `items` — and the sentence then said the same fact twice, once as a
category and once as a count, **because the category carried no number**.
`foldTitle(n)` is one clause that carries both, and it is the clause the
*rectangle* says, so a user who reads the tile and a user who hears the row are
told the same thing in the same words.

**It also fixed the zero case, which the old pairing could not express.** A fold
that swallowed nothing is pure residual — bytes a parent's children do not account
for — and the old sentence opened `smaller objects, no items`, a category followed
by its own denial. `foldTitle` answers **`unattributed remainder`**, which is what
the thing is. At one it answers `1 smaller item`; `1 smaller items` is wrong and a
fold of one is common near the bottom of a map rather than exotic.
`[verified: source, lib/speech.ts — `spokenFold` reads the composer]`

⚠️ **On an EXPLODED map the row gains one more clause**, because two folds sit as
sibling rows standing for different halves of the picture:
`foldContextTitle(n, contextName)` says `1,204 smaller items in Users`. `in X`
rather than a `·` clause, because the middle dot joins facts that stand alone and
"in Users" completes the phrase in front of it. **`contextName` names the DOMINANT
CHILD, never the end of its read-through chain** — the fold also holds the siblings
the read-through stepped past, which live inside the dominant child and not inside
the chain end, so naming the chain end would be a containment claim about a set
that does not fit in it.

**The percentage is of the PARENT, not of the disk, and that is ruling 9 rather
than a default.** A treemap tile's *area* is its share of the whole map, so the
number the eye reads off the picture is a percentage of the root. The number a
listener needs is the other one: "41 percent of Library" answers *is this the
thing filling that folder?*, which is the question the tree is navigated to ask.
The caller passes the header's bytes as the whole, so the two always agree with
the list they are read in.

Three divergences, each recorded because each looks like an omission:

1. **No "N of M" tail.** `aria-posinset` and `aria-setsize` are set on every row
   and a screen reader announces them itself, so `3 of 12 items` inside the
   accessible name is **heard twice**. The verified computed name ends at the
   percentage.
2. **"less than 1 percent" over silence.** A row smaller than one percent but
   real still says so, rather than dropping the clause — a dropped clause reads
   as a missing fact rather than as a small one. **`0 percent` IS dropped**, and
   only there: a row that is exactly zero percent of its parent has nothing to
   add by saying so, because the size clause has already said `0 bytes`.
3. **The root's own name, never "of disk".** After a re-root the map's root is a
   *folder*, and "3 percent of disk" would be a claim about the volume that the
   number is not a percentage of. Naming what was divided by is the same
   discipline the rest of the product's accounting is held to — and it is the
   visible line's rule as well as the spoken one.

**A clause is omitted rather than filled with a placeholder.** An empty name — a
volume root arrives with one, because the scanner writes the root node's name
empty by frozen decision — drops the name clause instead of saying "unnamed", and
a missing parent name drops the percentage with it, because a percentage of
nothing in particular is a number the listener cannot use.

**The two volume-space rows were silent, and this is the bug worth remembering.**
`free space` and `~ free + purgeable` each carried a carefully written spoken
`aria-label` — and each sat on a bare `<div>`. **`aria-label` on a role-less
generic element is ignored by the accessible-name computation.** The attribute
was present, any automated check would have passed, and nothing was ever said.
They are real `<li>`s inside a named `<ul>` now. `[verified: launching — the two
rows report `role: listitem` with computed names `free space, 318.2 gigabytes`
and `approximately free plus purgeable, 12.9 gigabytes`]`

⚠️⚠️ **AND THE SAME SHAPE HAS A SECOND DOOR, WHICH THE RAIL'S ONE-LINE STAT
BLOCK WALKED UP TO: `<p>` COMPUTES TO `role="paragraph"`, AND THAT ROLE IS
NAME-PROHIBITED.** The design review collapsed four stacked stat paragraphs into
one `·`-joined line, and the obvious implementation — one `setText` with the dots
in the string, plus an `aria-label` carrying a comma-joined spelling for the
listener — **does not work and does not fail either.** The label would be
present, asserted by any test that checks for it, and silently ignored, while the
listener heard the middle dots. **It is the bare-`<div>` bug one element type
along**, and the tell is the same: an attribute nothing consumes looks exactly
like an attribute something consumes. So the separators are their own
`aria-hidden` spans and the clauses stay published text — **published clauses,
unpublished dots** `[verified: source, views/inspector.ts]`. ⚠️ **The general
rule, since this is now twice: before putting an `aria-label` on anything, check
what role the element computes to.** `role="paragraph"`, `role="generic"` and the
rest of the name-prohibited set take the attribute and drop it.

### Per-tile accessibility elements are deliberately not attempted

The research recommended publishing an accessibility element per chart segment,
labelled `"<name>, <size>, <percent> of <parent>"`, in size order
(`BUILD-PLAN.md` §7). **DriveShark does not do this, and this is a recorded
divergence from the research rather than an oversight.** It is ruling 9, and the
treemap did not change it — the shape of the chart was never the reason.

The research assumed a native AppKit app, where a custom `NSView` can vend
arbitrary `NSAccessibilityElement` children with computed frames. DriveShark's
map is a canvas inside Chromium, and **there is no supported path to publishing
thousands of positioned accessibility elements over a canvas.** The available
approximations — an offscreen DOM mirror of every tile, or ARIA on elements that
do not exist — either cost the frame budget the hover sweep depends on, or
produce an accessibility tree that claims a structure the user cannot act on.

⚠️ **The count argument has to be restated, because the calm pass moved the
number the other way.** It read: *"if anything the treemap makes the argument
stronger, because the count went up rather than down: a maximal map is 4,915
cells at 4K and depth 6."* Under the meaning floor and the adaptive gate the same
maximal ask draws **661 cells** `[verified: run 2026-08-17 —
engine-treemap-perf.test.ts, 3840×2160 at depth 6]`, so the count is no longer
carrying the argument.

**What survives is the half that never depended on it.** There is no supported
path to publishing positioned accessibility elements over a canvas at *any*
count; the available approximations — an offscreen DOM mirror, or ARIA on
elements that do not exist — either cost the frame budget the hover sweep depends
on or claim a structure the user cannot act on; and the base canvas still
repaints hundreds of text labels on every map change. **Six hundred unnavigable
elements is not a better outcome than five thousand. It is the same wrong shape,
smaller.**

So the tree carries the whole burden instead, which is why it must be genuinely
complete rather than a convenience list. If the platform gains a real mechanism,
this decision is worth revisiting; until then, a working tree beats a broken
map-shaped promise.

### The trail groups what the map merged, and groups nothing else

A run of crumbs the layout read through is **one step of the map**, and the trail
now says so — by **spacing only**. The head of each joined pair carries
`.crumbs__item--hoisted` and one adjacency rule tightens the join from two gaps
to one. **Deleting that rule renders the trail exactly as it did before**, which
is the property that matters about it: it changes what the strip *looks* like and
nothing about what it *is*. `[verified: source, views/breadcrumb.ts — `trailSteps`
returns `grouped` per crumb]`

**Every crumb in a run is still its own `<button>` and its own tab stop.** Each
one is still a place the user can go, and the map re-hoists from wherever it is
asked to open, so re-rooting on any member of a run is a legitimate destination
that produces a legitimate map. **Nothing was merged in the accessibility tree,
and nothing should be**: a cluster is a visual reading of a relationship, and
collapsing four buttons into one would remove three destinations to make a
picture tidier.

**`aria-current="location"` is unchanged.** The current level is still the last
crumb, still a `<span>` rather than a button, and still not a tab stop. A run
does not move it and cannot contain it.

⚠️ **The elision may no longer cut inside a run**, and this is the one rule the
grouping forced. The middle of a long trail still collapses — keep the volume,
keep the tail, elide between — but that cut used to be pure arithmetic and could
land with a run's head elided and its target kept, rendering **a name that is
half of a step next to an ellipsis standing for the other half**. The kept tail
now extends backwards until it starts on a crumb whose head is either shown or
does not exist. **Crumb 0 is never eaten**, and a run long enough to reach it
simply shows everything — which is the honest outcome, because a trail whose
middle is one step of the map has no middle worth collapsing. **The counting is
unchanged**: a run is its member count, here and in the elision's spoken
`N more levels`, because each crumb is still a place.

⚠️ **One consequence for ⌘F, which is worth a sentence because it is the
behaviour a reader would expect and not the one the code obviously does.** A
merged tile's label is the composed chain — `Users › alex` — and **the filter
matches that composed string**, so typing `alex` finds the tile. The filter
matches what the tile *says*, which is the only rule under which its 20-percent
dim is not lying about what is on screen.
`[verified: source, views/treemap.ts — `displayName` feeds both the label cache
and `matchesFilter`]`

### The tab order on the result screen, end to end

⚠️ **The chrome merge (2026-08-17) did not move a single stop, and that is worth
stating because it looks as though it must have.** `#toolbar` became the contents
of `#titlebar` rather than the result grid's first row — but `#titlebar` is
`<body>`'s first child either way, so the controls are still the first stops in
the document. The stops, in order `[verified: source, index.html]`:

| | Stop | Notes |
|---|---|---|
| 1 | the depth control | a native `<select>` named by a **visible `<label for="depth-control">Detail:</label>`**; its options read **`2 levels` … `6 levels`** |
| 2 | the filter field | a native `<input>`, `aria-label="Filter by name"`; matches a merged tile's **composed** name |
| 3 | the crumb row's **↑** | **NEW.** A real `<button>` named `Go up one level`, at the row's left end; **disabled where there is nowhere to go** |
| 4 | the breadcrumb's crumbs | `<button>` each, **including every member of a hoisted run**; the current level is a `<span>` and is not a stop; the row's right-hand **context read-out is a `<span>` and is not a stop** |
| — | the map | **not a stop.** `role="img"`; the overlay is `aria-hidden` |
| 4a | the FDA band's `Open System Settings` and `Dismiss` | **conditional on the SHORTFALL and the session flag, and on nothing else** — see below; ⚠️ **not conditional on the root**, so these two stops do not come and go as you zoom |
| 5 | `All disks` | the head of the status bar, not a button under the map |
| 6 | the bin's per-row remove buttons, Clear and **`Review`** | the summary is `tabindex="-1"`, script-focusable only |
| 7 | the inspector tree | **one** stop; the cursor roves by `aria-activedescendant` |
| 8 | `Add to bin` | native `<button>`, disabled unless the subject is a real node |
| 9 | `Reveal` | as above |

⚠️ **ONE STOP WAS REMOVED AND THE REST WERE RENUMBERED, 2026-08-23.** Stop 1 was
*"the two colour-mode buttons — `aria-pressed`, inside a `role="group"` named
`Colour by`; a filled segmented control since the design review, which changes
what is SEEN and nothing that is heard"*. The Kind colour mode was removed by user
decision, and a one-segment control is noise, so the group, both buttons and the
`Colour by` name are gone (ruling K4, `docs/briefs/kind-removal-context.md`).
**This table renumbers and the fourteen-step VoiceOver script below does NOT** —
a tab order is a position and renaming positions is the honest edit, while a
numbered script is a thing a human follows against a checklist and losing a step
number loses the record of what step 9 used to test. **What a Tab user notices:**
the first stop in the window is now the depth control, and there is one fewer
press between the titlebar and the map's chrome. **What a listener loses:** the
`role="group"` named `Colour by` and its two `aria-pressed` states — the only
group in the bar — which said which mode was live. Nothing replaces it because
nothing needs to: there is one mode, so there is no state to announce.
`[verified: source — kind-removal brief, K4]`

**Two things in that table changed with the fidelity wave and each is a real
difference to a Tab user.** `All disks` used to be a button in a grid row of its
own between the map and the status bar, which made it the last stop before the
bar; it is now the first stop *inside* it, which is where it reads as what it is —
one more level up, like every crumb after it. And **the rail is three stops where
it was one**: "Tab out of the tree" no longer reaches the document, it reaches
`Add to bin`. That matters for the arrows, because a `<button>` is deliberately
**not** a form field — `isFormField` covers `INPUT`, `TEXTAREA`, `SELECT` and
`contenteditable` and nothing else — so with a rail button focused the four
arrows still reach the document handler and still move the map's cursor. The
tree's arrows and the map's arrows are unaffected; there are simply two more
presses of Tab between them. `[verified: source, lib/keymap.ts]`

⚠️ **THE DESIGN REVIEW ADDS ONE STOP AND MOVES THE TRAIL'S BLOCK ABOVE THE MAP.**
The trail left the status bar for a 34px row of its own between the toolbar and the
map, and it brought an **↑ control** with it. `All disks` did **not** come with
them: it leaves the volume entirely, which is a different kind of destination from
every crumb in the trail, so it stays in the status bar and stays a `<button>`.

⚠️ **The ↑ is DISABLED where there is nowhere to go, and that is an accessibility
rule rather than a polish one.** `canGoUp` is exported beside `upTargetFrom` and
pinned against it on seven trails, because **a live control with nowhere to go and
a dead one with somewhere to go look identical from the outside** — and it starts
disabled, because the view mounts before the first scan and a control that starts
live and is corrected on the first render is live for the whole of the picker. It
re-roots through `upTargetFrom`, the same function `main.ts` resolves ⌘↑ with, so
the pointer route and the keyboard route cannot disagree about where up is — which
means **it skips a read-through run exactly as ⌘↑ does**.
`[verified: source, views/breadcrumb.ts]`

**Its glyph is U+2191, a mathematical arrow, and its NAME is not a description of
it.** The button carries `aria-label="Go up one level"`, because "up arrow" names a
picture and this names what pressing it does. The glyph is punctuation in the same
family as the ⌘ in the filter placeholder, so the zero-emoji rule is untouched and
the element-contract test enforces that over the markup.

⚠️⚠️ **THE DEPTH CONTROL'S NAME IS NOW VISIBLE, AND THE FAILURE MODE IT AVOIDS IS
THE ONE THAT LOOKS LIKE SUCCESS.** `<label for="depth-control">Detail:</label>`
replaces `aria-label="Depth"`, and **both halves are asserted** — because an
element carrying a `<label>` **and** an `aria-label` **takes the aria-label and
ignores the label**. Nothing renders differently, nothing errors, and the visible
word a Voice Control user says is silently not the control's name. Testing only for
the label's presence would have gone green over exactly that.

What the visible name buys: **one name for both audiences**, a Voice Control target
that matches what is printed, a second hit area for a pointer, and no drift between
what is heard and what is read. It carries `no-drag`, because `base.css` exempts
button/select/input/anchor/summary **by element** and a `<label>` is none of them —
so without it, clicking the word drags the window.

⚠️ **And the options read `3 levels`, a REVERSAL of `up to N` by user decision, with
the retired argument kept.** It read: *"Since the calm pass's adaptive gate landed,
the layout treats the number as a cap: a tile without room for two meaningful
children draws none, so a real map is three levels deep in one corner and one in
another. A control announcing 'depth 4' over that picture states something the
layout does not honour — the worst kind of wrong number here, because it is
plausible and unfalsifiable by ear: nobody counts nesting levels to check, and a
screen-reader user has no picture to check it against at all."* **The lie it was
guarding is real, and the reversal answers it from the other end**: `Detail:` makes
the number an **input** — how much detail to draw — rather than a read-out claiming
how much was drawn, so the hedge has nothing left to hedge. The bounds are
untouched and ⚠️ **the default is 3 again** (2 / 6 / **3**): the fidelity wave
raised it to 4 because a real volume's `Users` → home chain ate two of three
levels, and the design review's **explosion** now promotes exactly those children
to depth 1, so that reason is **spent rather than overruled** — if explosion ever
goes, the case for 4 returns. **It has six spellings and one owner**,
`main/prefs.ts`, with each of the other five pinned back to it by test
`[verified: source]`. Lower case because it is a value in a menu
rather than a title, and a test pins the pair that keeps "levels" honest: the floor
is 2, so `1 level` is unreachable. `[verified: source, views/toolbar.ts]`

⚠️ **The Full Disk Access band has a second button and it is a real one.** The
band offers `Open System Settings` (primary) and now **`Dismiss`** (quiet tier) —
a `<button>` with a visible text label, deliberately **not a bare `×`**, which is
an icon-shaped control with no accessible name in a product whose second reason
for existing is that the incumbent's window exposes four accessibility elements
in total. **Its accessible name begins with its visible one**: `Dismiss this
notice`, so a listener meeting a lone "Dismiss, button" learns what would go
away, while Voice Control's "click Dismiss" still matches.
`[verified: source, lib/fda-copy.ts — `FDA_BAND_DISMISS`, and views/feedback.ts]`

⚠️⚠️ **THE BAND'S SENTENCE IS ITS OWN NOW, AND NO STEP OF THE SCRIPT BELOW USED
TO READ IT.** It printed `bodyFor('permission-denied')` — 130 characters written
for the refusal SHEET, where a paragraph is the whole screen — and in a chrome
strip that wrapping *was* the height. It is `fdaBandBody` in `lib/fda-copy.ts`,
which already owns this vocabulary `[verified: source]`:

> `{size} is missing from the total. Some folders could not be read without Full
> Disk Access.`

⚠️ **TWO SENTENCES, AND THE SPLIT IS AN HONESTY BOUNDARY.** The first states the
shortfall and blames nothing; the second names a cause for SOME of it. Merging
them is shorter and **false** — hidden space exists on a fully permitted disk,
which is why the tile's own route keys off a refusal COUNT rather than off these
bytes. **It leads with the magnitude deliberately**: the tile leaves size to its
AREA, and area is the one channel a screen-reader user does not have. `"missing
from the total"` is pinned by test too — it is what makes this a disclosure
rather than a permission request.

⚠️ **The size is formatted through the READ voice, not the spoken one.**
`formatBytesSpoken` here would put "seven hundred and forty point five gee bee"
on a 37px strip. **The announcer is a different string and is untouched** — see
[the composed utterance](#one-utterance-per-pass-and-last-wins-is-now-only-between-passes),
which still quotes the sheet's long sentence, because it follows
`ANNOUNCE.scanFinished` where repeating the figure one clause later would
stutter in a live region. **Two tellings, not two spellings**, and a test now
pins which surface says which — including the negative, because a band printing
BOTH strings would have passed a positive-only assertion.

⚠️⚠️ **THE BAND IS UNCONDITIONAL AT EVERY ROOT, AND THE FIRST LEG OF THE
ARGUMENT BELOW WAS FALSE WHEN IT WAS WRITTEN.** It read: *"the hatched
hidden-space tile is still on the map, sized to the shortfall, never dimmed by a
filter or a selection, and reachable in the tree — which is where a
screen-reader user meets it in the first place."* **`hiddenBytesFor` opens
`if (rootId !== view.rootIndex) return 0n`** `[verified: source,
packages/engine/src/layout/treemap.ts]`, so the tile is laid **at the scan root
and nowhere else** and vanishes on any zoom. The claim was load-bearing on a
plan to suppress the band wherever the tile was carrying its words; that plan
was built, then **reversed** (brief ruling 12, user decision 2026-08-17).

⚠️ **And the reversal did not rest only on the premise being false.** Even at
the scan root the two surfaces are not interchangeable: **the tile is `fillText`
on a canvas that ruling 9 gives one `role="img"` sentence and no per-tile
accessibility elements**, while the band is real DOM with a tab stop. Standing
the band down at the root would have traded the only persistent, focusable,
AT-perceivable disclosure of a shortfall for pixels — in a product whose second
stated differentiator is real accessibility. **The redundancy at the scan root
is now the POINT**: one surface for eyes, one for assistive technology, and they
divide the fact rather than repeating it — the tile names the count and the
route and draws the size, the band says the size in words. `lib/fda-copy.ts`
carries the retired sentence verbatim beside its refutation, so the next reader
does not re-derive it.

⚠️⚠️ **AND LAUNCH QA THEN SUPPLIED A THIRD LEG NOBODY HAD ARGUED: at the shipped
viewport the tile could not carry the eyes' half either.** Measured in the window
at **76.9 x 250.9px** — under `LABEL_MIN_WIDTH`, over `LABEL_MIN_HEIGHT_ROT` — it
takes `'rot-name'`, prints ONE line, and drew the words `hidden space` and
**nothing else**: no size, no `{n} folders unreadable`, no `Grant access`
`[verified: launching 2026-08-17]`. The label re-composes for the room it has now
(`fitComposedName` drops whole clauses from the end rather than cutting one), and
`Grant access` is deliberately not a clause — it is the accent's third job, not
prose — so it is the first thing to go. **Which means that at the shipped
viewport the BAND is what carries the permission story for everyone, sighted
included**, and this file's surface is the one that was never in doubt. ⚠️ The
recorded asymmetry: **the click still opens System Settings at a width where the
line cannot be drawn**, and QA did not follow that click through (judged too
intrusive to exercise), so the route remains `[verified: source]`.

**Dismissing is still allowed, and what licenses it is the rest of the
argument** — the leg that went is the one that was never true:

- ⚠️ **the hidden-space tile and its `hidden space` tree row are SCAN-ROOT-ONLY**,
  and at that root they are not dismissible: the tile is sized to the shortfall,
  never dimmed by a filter or a selection, and it draws its cause and its
  route (`{n} folders unreadable` / `Grant access`) with a click anywhere on it
  opening System Settings — ⚠️ **when it has the room, which at the shipped
  viewport it does not** (above). **Away from the scan root this leg carries
  nothing**, which is exactly why the band no longer stands down for it. **The
  tree row is the half that holds at every width**, since a sentence has no
  geometry;
- **the announcement is untouched.** `fdaShortfall` is unchanged, so the spoken
  shortfall sentence still fires and composes with the scan-finished sentence
  exactly as before. A listener who never saw the band is owed that sentence and
  still gets it;
- **Settings explains the whole of it** whenever it is opened, from the same
  states this file's copy module enumerates;
- **it is session-scoped and one-way.** The flag gates the docked rendering and
  nothing else, and it lives for the life of the window rather than in prefs;
- ⚠️ **nothing is announced when the band goes.** It is the outcome of a press
  the user has just made, on a control they were focused on, and a live-region
  sentence saying so would be the app narrating the user's own action back at
  them. Focus lands where the browser puts it when a focused element is removed
  — the same mechanic every other transient control in this app relies on, and
  the thing for the M7 pass to listen to at step 5.

⚠️ **About moved, and the door it lost was one nobody could have found.** The
titlebar's version chip was deleted (finding 10), and **it was About's only
trigger** — a click on a build number, with nothing saying so. About is now a row
in the **settings sheet** at ⌘,, `About DriveShark…`, which is a route a keyboard
user reaches by a documented chord instead of by guessing. Two properties of the
move are deliberate: the row is **hidden while `openAbout` is unwired**, because a
door that opens onto nothing is worse than no door — and `focusables()` filters on
hidden, so it is not a Tab stop either — and **the version number itself is pinned
by test to About's own line**, so removing the chip cannot quietly take the number
with it. **A real macOS app-menu About item remains the proper fix and is still a
known-open.** The sheet's "zero behavioural checkboxes" rule is untouched: every
one of its rulings is about a *preference*, and a row that opens a panel changes
nothing about how the product behaves. `[verified: source, views/settings.ts]`

⚠️ **The bar is `role="toolbar"` and the volume name inside it is a bare
`<span>`, which some assistive technologies will not announce.** A `toolbar`'s
children are expected to be widgets, and a non-focusable read-out among them is
the case implementations differ on. The name is a genuine read-out — it is
`crumbs[0]`, the volume being looked at, deliberately never the last crumb (the
bar names *what*, the trail names *where inside it*, and either alternative would
be a second, shorter breadcrumb disagreeing with the real one for a frame). **It
is recorded rather than fixed**, because the fix depends on what is actually
heard: if it is silent, the answer is to move it out of the `toolbar` container
rather than to bolt a role onto a span. **This is an M7 check** — see the script's
step 9. `[verified: source, views/toolbar.ts and index.html]`

## Announcements, and the two live regions

**One announcer, polite and debounced.** The hover model changes the inspector on
every mouse-move, and an announcer wired to that would produce continuous speech
that makes the app unusable rather than accessible. Debouncing is not a
refinement here; it is what makes the region viable at all.

**Assertive is reserved for the outcome of a deletion.** That is the one event
where interrupting is correct: something was removed from the user's disk, and
they need to know it happened, what it was, and whether it succeeded — not after
they next navigate.

### There are exactly two live regions, and this is the audited list

`[verified: source, Phase 4 audit — a sweep of every `aria-live`,
`role="status"` and `role="alert"` in `index.html`, `views/*` and `styles/*`]`

| | Element | Politeness | Visible? | Written by |
|---|---|---|---|---|
| 1 | `#announcer` | polite; flipped to assertive for a deletion outcome only | no — `.sr-only` | `views/feedback.ts`, and `views/picker.ts` |
| 2 | `#picker-status` | `role="status"`, implicitly polite | **yes**, deliberately | `views/picker.ts` only |

**`role="alert"` appears nowhere**, and that is a decision rather than an
omission: `views/feedback.ts` withholds it from banners, because a banner is a
condition the user reads when they get to it, and two mechanisms speaking one
event is how a screen reader says everything twice.

**The two cannot double-speak**, which is the property worth having and the one
that needed checking. `#picker-status` only ever holds one of three values, and
it is written through `setText`, which is a no-op when the text has not changed —
so it mutates only on a real transition. The announcer's vocabulary is closed and
disjoint from it: scan started, **scan failed**, **refused**, scan finished,
re-rooted, **permission shortfall**, collector changed, deletion outcome. **No
event writes both.** `[verified: source]`

### One utterance per pass, and last-wins is now only between passes

**This is a shape change made in Phase 4, and it is worth stating because it
looks like a contradiction of the rule above and is not.** Last-wins BETWEEN
passes stays exactly as it was: a newer state replaces an older one that has not
been spoken yet, because what a live region owes the user is the current state of
the app rather than a backlog.

Last-wins WITHIN a single pass was never a decision — it was a consequence of
calling `announce` twice in one function — and it dropped the pairing that
matters most in this product. **A scan landing with a Full Disk Access shortfall
produces both sentences in the same notification**, and the shortfall is
precisely the explanation for the hidden figure the first sentence has just
quoted. Spoken by overwrite, one of them is never heard at all. Composed, they
are one answer:

> Scan finished. 682 gigabytes accounted for, 12.3 gigabytes hidden. Some folders
> can only be read by an app you have granted Full Disk Access, so whatever is
> inside them is missing from the total.

Still one region, still polite, still debounced. Nothing is queued and nothing is
retained across passes.

### What is NOT announced, stated so nobody is misled

Three real holes were recorded here. **One is closed, one is mitigated rather
than fixed, and one is unchanged** — corrected in place rather than rewritten,
because which of them moved is the useful information:

1. ~~**A failed scan is silent.**~~ **Closed.** A failed scan job's `message` is
   spoken as written — those are already complete sentences about what did not
   happen ("The scan could not finish."), so a "Scan failed" lead-in would
   stutter against half of them. **Refusals** are spoken on arrival, keyed on
   their timestamp so two identical refusals are two events. **The Full Disk
   Access shortfall** is spoken when it appears, from the same predicate that
   raises the banner, so the two cannot drift. The invented-numbers banner is
   still silent, deliberately: it is a property of the build rather than an event,
   and every picker row already wears the notice. `[verified: source]`
2. **The assertive path is not dependable — still true, and now it matters
   less.** Politeness is changed on the existing region rather than by having a
   second, permanently-assertive one, and mid-flight politeness changes are not
   uniformly supported. What is new is that **the deletion outcome no longer
   depends on it alone**: see the focus target below.
3. **Toasts are inaudible** — no role, no live region. Unchanged. Currently
   latent: nothing calls `toast` yet.

### What the confirm sheet says, and the two things it refuses to say

The sheet is the last surface between somebody and the Trash, so what it reads
aloud is a data-safety question rather than a copy one.

- **The frees figure keeps the word "about", in speech and in print.** `Moving
  these frees about 4.2 gigabytes.` **"About" is not hedging — it is the
  product's one disclosed imprecision.** APFS clones cannot be told apart, so two
  files that share their storage are counted twice and deleting one frees less
  than the sum says. The short printed line carries it too, because a shorter
  line that dropped it would be a **stronger claim made in a smaller space**.
- **Exactly one per-item annotation ships: `regenerates`.** It is the
  inspector's word, restated rather than imported, so a user who learns it in the
  rail reads it in the sheet — and the meaning is said once under the list rather
  than per row, and only when something in the list wears it. A legend for a
  symbol that is not on screen is a sentence explaining nothing.
- ⚠️ **The spec's second annotation, `not recoverable elsewhere`, is absent on
  purpose and it is a recorded divergence.** It is a claim about the *world* —
  that no backup, no clone and no cloud copy of this file exists anywhere — and
  DriveShark knows none of those things. It reads a volume; it has never seen a
  Time Machine destination, an iCloud state or another disk. **Printing it would
  be the app asserting something it did not measure, on the one screen where
  being believed matters most.** There is no rose row because there is no truthful
  one.
- **A refused row is never annotated, even when the rule would say yes.**
  `regenerates` answers "if this goes, does it come back", and a refused row is
  not going. The row already carries a sentence explaining why it is staying; a
  second, softer claim beside it competes with it.
- ⚠️⚠️ **The vocabulary rule was "staged" and "Collector", and the word `bin` has
  now WON THE SCREEN WITHOUT THE RULING BEING TAKEN.** The rule was that the
  spec's word appears nowhere user-facing — not in a label, not in a spoken
  string, not in a status line — and the product used "Collector" from Phase 2.
  The fidelity wave broke it with the rail's `Add to bin`; **the design review's
  finding 11 then made the tray itself a named place**, and the name it took is
  `Bin`: printed in the status bar as `Bin · 3 items · 18.4 GB` — and, since the
  strip became permanent, as **`Bin · empty`** before anything is staged — and
  **spoken**,
  because the region's `aria-label` was a literal reading `Staged for removal` —
  **a name a Voice Control user could not say, because nothing on screen carried
  it.** That fix is right on its own terms and it is also the word arriving in the
  accessible name.
  **So there are still two vocabularies for one pair of verbs**, and now one of
  them names a region as well: the rail says `Add to bin` and `Reveal`, the
  context menu says `Move to Collector` and `Show in Finder`. **Two vocabularies
  for one pair of actions is worse than either of them**, because a screen-reader
  user meets both in one session and has no way to know they are the same thing.
  Picking the surviving pair is a copy decision and it is an orchestrator ruling
  (`docs/tasks.md`, recorded open item 8), **still open**, not a view agent's to
  take. **What DID land is the count**: `3 items` rather than `3 items staged`,
  because `Bin · 3 items · 18.4 GB` says it once.
  `[verified: source, views/inspector.ts, views/context-menu.ts, lib/collector-copy.ts]`
- **`Delete…` is `Review`, and the route to the disk is unchanged.** It is what
  the control has always actually done — the confirm path, its guard and its two
  arguments are byte-identical, and a test pins each. It drops
  `.btn--destructive`, because the rose is reserved for the most consequential
  control and that is the sheet's own `Move 3 items to the Trash`. ⚠️ **The
  ellipsis went with the word**: `Review…` would be a promise about a sheet, said
  to people who already know one is coming.

**Refusals say why, and that is an accessibility requirement as much as a copy
one.** A staged item that quietly never deletes is how somebody concludes the app
is broken — or worse, concludes something false about their own disk. Every
refusal kind has wording, and the disabled `Review` button says what is true for
the reader rather than nothing at all.

### The deletion outcome has a focus target, because the announcement is the weak link

**The confirm sheet closes BEFORE the deletion starts** — deliberately, because a
modal left up over a running job looks like a sheet that has stopped responding —
so focus is restored to the bin's **`Review`** button (`Delete…` until the design
review renamed it; the confirm path behind it is byte-identical). That button is
then **disabled the moment the bin empties**, and focus on a disabled control
falls to `document.body`. A user who had just deleted something was left at the
top of the document, with only the least dependable announcement in the app to
tell them what had happened.

So the Collector's summary is a `tabindex="-1"` target — script-focusable, not a
tab stop — carrying the staged state in the spoken voice, and a finished delete
job lands focus there. ⚠️ **It is a region of the 40px status bar now rather than
a strip of its own**, since the treemap folded the breadcrumb bar and the
collector strip into one row; the rules below are about the region and are
unchanged by the move. Two of them make it safe:

- **It stays on screen for exactly as long as somebody is reading it**, and goes
  when they leave. Without that, a deletion that empties the tray takes the
  target away in the same frame it produced its result. ⚠️ **THE MECHANISM IS
  NOW STRONGER AND THE RULE IS UNCHANGED: the strip is PERMANENT on the result
  screen.** `shouldShowStrip` is one condition — are we on the result screen —
  so the region no longer arrives when the first thing is staged and no longer
  leaves when the last one goes. It reads `Bin · empty` where it would read
  `Bin · 3 items`, and **`Review` is present and DISABLED rather than absent**,
  which keeps the tab-stop count identical on a fresh result screen (a disabled
  `<button>` is out of the tab order). ⚠️ **The empty region's spoken name is a
  separate string**, `TRAY_EMPTY_SPOKEN` — `Nothing is staged for removal yet.`
  — because `ANNOUNCE.collectorChanged` composes `0 items staged, 0 bytes to
  free.` at zero, and **two figures about nothing were tolerable as the name of
  a region hidden whenever they were true and are not tolerable as the permanent
  name of a permanent one**. Two strings for a STATE, which is the opposite of
  `TRAY_TITLE`'s one-string rule for a NAME. `[verified: source,
  lib/collector-copy.ts, views/collector.ts]`
- ⚠️ **And the strip has no arrival, so it must never be animated into one.**
  A region that is always there cannot announce itself by appearing.
- **Focus is taken only from nowhere, or from inside the strip.** A deletion takes
  a few moments, and a user who has moved to the tree in the meantime is not
  dragged back — that would be worse than the interruption the assertive path is
  rationed for, because it moves them rather than merely interrupting.

## Contrast and motion preferences

Both media queries are honoured, and in both cases the interesting half is
whether they reach the **canvas**, which no stylesheet can touch.

**`prefers-contrast: more` does reach it.** The chart view installs a
`matchMedia` listener that re-reads the design tokens, rebuilds the hatch and the
fill cache, and repaints — so the raised tokens genuinely apply to what is
painted. `[verified: source]`

Two gaps, neither cosmetic:

- **The sunburst's veil is not raised.** It is the layer that dims everything the
  pointer is *not* on, which makes it the largest contrast surface on the wheel.
  The lift token is raised without it, so the *relative* lift is smaller than the
  measured figure recorded in the stylesheet implies. ⚠️ **The treemap had the
  same shape of gap in a different place and it is CLOSED**: its two dim levels
  were constants inside a canvas routine, and they are now `--tm-dim-filter`
  (0.20) and `--tm-dim-select` (0.45), read from the tokens by the same
  `matchMedia` path above, with a `prefers-contrast: more` block lowering them to
  0.12 and 0.30. **Lowering is the raise**: the alpha belongs to the *dimmed*
  tile, so a smaller number widens the gap the mode exists to widen. The old
  constants survive only as the fallback for a stylesheet that failed to load.
  `[verified: run — renderer-styles.test.ts pins both pairs and their ordering]`
  `[verified: source — the view's read]` **Nobody has seen the raised values on a
  screen**, which is the half still open and is recorded below.
- **No text colour is raised**, on the argument that the ramp already clears AA
  at body size. ~~**That argument is now false at one step**: `--text-muted` fell
  to 4.15:1 with the treemap's ramp.~~ ⚠️ **The exception is GONE, and it went by
  the ramp moving rather than by anyone fixing it.** The suite-style pass's cream
  ink ramp measures **15.56 / 13.84 / 10.08 / 6.02 / 3.19:1** on `--surface-0`,
  so `--text-muted` crosses back **up** through AA at **6.02:1**
  `[verified: run — spike 2026-08-23]` and the blanket argument holds at every
  step it is meant to. See `docs/design.md` for the list of rules that sit on it.
  ⚠️ **Two consequences worth keeping separate, because one of them is still
  open.** First, the ramp now **falls away more slowly** than the cool one did —
  the inversion is recorded at the token rather than inferred from the numbers.
  Second, **two rules that were escalated from `--text-muted` to `--text-dim`
  when `--text-muted` lost AA have deliberately NOT been moved back** (ruling
  P11): their premise is gone, but reverting them is a visible quieting of two
  live surfaces in a pass nobody has yet seen on a display. They are marked
  **re-openable after launch QA**, which makes this one of the few places in this
  document where the correct next step is to look at the screen rather than to
  read the source.

**`prefers-reduced-motion: reduce` reaches the frame-by-frame animations, and
this was the gap most likely to be open.** Both the sunburst's re-root morph and
the treemap's zoom are drawn from `requestAnimationFrame`, so the blanket CSS
switch cannot touch either — `docs/design.md` names this trap explicitly. Each
asks `prefersReducedMotion()` **per transition** rather than once at mount, and
cuts straight to the end state. The requirement is met where the design document
says it has to be. `[verified: source]`

One gap: **the enumerating progress bar freezes.** The blanket rule stops its
sweep animation, and the row's fill is hidden in that state, so under reduced
motion the bar carries neither motion nor a fill. The stylesheet carves out
`.spinner` on the reasoning that it is "the only evidence that a scan enumerating
a slow volume is still running" — the row bar is that same evidence on the same
row, and it is not carved out. Degradation rather than blackout: the counters
beside it still tick.

## Known-open, as at the treemap revision

Recorded here because each was checked rather than assumed.

- ~~**The keyboard cursor is invisible on the wheel — in every case, not only for
  synthetic nodes.**~~ **Closed.** The map paints a focus outline when the
  pointer is off it, the `nodeId → cell` map landed, and `hoverId ?? focusId` has
  call sites. The synthetic half is closed by construction rather than fixed —
  see the note under the two-cursors rule. `[verified: source, views/treemap.ts]`
- **The per-tile AX divergence note above is still accurate.** No element is
  created per tile anywhere; there is no offscreen DOM mirror; the overlay canvas
  is `aria-hidden`. `[verified: source]`
- **The canvas is `role="img"` with a real label that is kept current.** It is
  labelled from mount so it is never an unlabelled image, and relabelled on every
  map change — at the *start* of a zoom rather than the end, deliberately, so the
  label says where it is going immediately. `[verified: source]`
- ~~⚠️ **The map's two dim levels are not reachable by `prefers-contrast: more`.**~~
  **Closed in the fidelity wave.** They are `--tm-dim-filter` and
  `--tm-dim-select`, the view reads both from the tokens, and the contrast block
  lowers them to 0.12 / 0.30 — see the contrast section above for why lowering is
  the raise. `[verified: run — renderer-styles.test.ts]` **Still open, narrower:
  nobody has run the app with `prefers-contrast: more` on.** A user who needs
  more contrast is exactly the user for whom a 20-percent tile is nearest to
  invisible, so the value being reachable and the value being *enough* are two
  claims and only the first one has been checked.
- ⚠️ **The keyboard cursor's subject gets no path line.** The rail's leading line
  is a display path, and the map cannot carry one — the wire sends names, never
  paths — so it is filled by an ambient `tree:details` request armed when the
  **pointer** settles on a tile for 200ms. Nothing arms it for the keyboard
  cursor, so a keyboard-only user sees the panel's name, size, shares, badges,
  stats and tree, and a blank first line. It is a hole in the "everything
  reachable by mouse is reachable by keyboard" criterion that costs a *fact*
  rather than an *action*, which is why it is recorded here rather than filed
  against P1.3. `[verified: source, main.ts — `scheduleHoverDetails` is called
  only from the pointer's frame path]`
- ⚠️⚠️ **⌥⌫ resolves to a verb nothing dispatches yet, so the key does nothing.**
  The map is right and the wiring is half done: `CollectorItem.nodeId` has landed
  on the wire, but **`main.ts`'s `uncollect` arm is still an inert `break`** and
  the tree's own switch has no branch for it at all. **This is the exact failure
  the keymap's coverage test exists to catch one layer up** — the code compiles,
  the app works for everyone using a mouse, and one keystroke silently does
  nothing. The Collector's own per-row remove buttons cover the gesture
  meanwhile, so nothing is unreachable; the *key* is. `[verified: source,
  main.ts and views/inspector.ts]`
- ⚠️ **The keyboard has no gesture for the multi-select.** ⌘click and marquee are
  pointer gestures; the map's arrows move a cursor and Escape clears a selection,
  but nothing adds the cursor's tile to one. **The keyboard reaches the Collector
  directly instead** — ⌫ stages the current subject — so no *destination* is
  unreachable, which is what the map's own promise is about. Recorded because
  "every action reachable by mouse is reachable by keyboard" is a P1.3 criterion
  and this is the one place the literal reading of it does not hold.
  `[verified: source, lib/keymap.ts — `KeyAction` declares no select verb]`
- ~~⚠️ **The fold is spelled four ways, and since the calm pass the tile no longer
  matches the voice.**~~ **CLOSED by the design review, and it was an
  orchestrator ruling, taken.** The four sites read `1,204 smaller` on the tile,
  `smaller objects, 1,204 items, …` in the voice, `smaller objects` on the wire and
  `1204 smaller objects` in the CLI's dump — and **whichever site moved first was
  always going to decide the answer**, which is why no view agent was allowed to.
  The answer is `lib/scan-copy.ts`: `foldTitle`, `foldContextTitle`,
  `foldLargestLine` and `closedLeafSubtitle`, imported by every surface that can
  import a renderer module. **`lib/speech.ts`'s `LABELS.fold` was DELETED rather
  than corrected** — a fixed pair of strings cannot say `1 smaller item` or
  `unattributed remainder`, so correcting the noun would have left the two cases
  the unification exists for still wrong. The two surfaces that cannot import
  (`main/scan-service.ts`'s `labelForKind`, and the CLI, another package) are
  **pinned against the composer by test rather than against a literal**, on the
  precedent `main/prefs.ts` set for the depth default. ⚠️ **One claim in the old
  item was stale before the pass even reached it**: `main/scan-service.ts` was
  already the wire's own spelling rather than a fourth voice, and it now answers
  `smaller items` — the same two words the composer puts a count in front of.
  `[verified: source, all four sites]`
- ⚠️ **The fold's contents are not enumerable from anywhere.** Clicking a fold
  locks the rail on its owning folder, and that rail lists the folder's DRAWN
  children plus the fold's own row — never the folded children themselves. See
  [Clicking a fold locks the rail](#clicking-a-fold-locks-the-rail-and-the-rail-is-one-level-short-of-the-answer);
  the deferred rail-children item in [`tasks.md`](tasks.md) is load-bearing on it.
  It is a known-open rather than a P1.3 defect because **what is unreachable is
  unreachable both ways** — no mouse gesture produces the list either.
- ⚠️ **An exploded map's wrapper folder has no tile, so it cannot be reached from
  the map at all.** A directory holding 70 percent or more of the layout root is
  not drawn: its children are promoted in its place. It cannot be hovered,
  selected, marquee'd, staged or zoomed into from the canvas, and **the breadcrumb
  is its only route** — which is a real route, reachable by Tab and by ⌘↑, so
  nothing is unreachable *from the keyboard*. What is asymmetric is that the
  keyboard route is the ONLY route, which inverts this document's usual worry.
  Recorded in [`tasks.md`](tasks.md) with the trade it bought.
- ⚠️ **`views/inspector.ts` does not pass `treeHasFocus: true`.** It works,
  because the field's default is the inverted one and that is exactly why. It
  should be made explicit the next time that file is opened, at which point the
  inversion can retire. `[verified: source]`
- ~~**The context menu has no keyboard opener.**~~ **Closed.** Shift+F10 and the
  Context Menu key, anchored to the focused row. See the note in "The
  accessibility surface is the tree".
- ~~**The announcer speaks compact byte text rather than the spoken forms.**~~
  **Closed, and it turned out to be wider than the announcer.** `lib/speech.ts`
  was imported by two views; the other six surfaces that put a byte count in
  front of a screen reader were all formatting with the engine's compact
  `formatBytes`, because that is what `main.ts` injects and injecting is how a
  view gets a formatter at all. All of them now route through `speakBytes`:
  - the announcer, which is the one surface that is *only* ever heard;
  - the **canvas's single accessible sentence** — the chart's only output to a
    screen reader, since the segments publish nothing;
  - the **collector's row names**;
  - the **preview's** size and apparent size;
  - the **confirm sheet's `aria-describedby` target**, which is read aloud in
    full at the moment somebody is asked to authorise a deletion;
  - the **picker's rows**, which said the disk's NAME and nothing else — so the
    two numbers a person opens the picker to find were reachable only by walking
    into the group and reading two compact strings as letters.

  `[verified: launching — the confirm dialog's computed description is "Moving
  these frees about 4.2 gigabytes."; the preview's size row prints `106.8 GB` and
  exposes `106.8 gigabytes`]`

- **Two of those needed more than a formatter swap, and the reason is a trap
  worth recording.** An `aria-describedby` target contributes its TEXT rather
  than its label, and a `<dd>` maps to a role whose naming support is the least
  consistently implemented part of HTML-AAM — the same silent failure the
  inspector's summary rows actually had. Both use a visible span marked
  `aria-hidden` beside an `.sr-only` twin, built from one template so they cannot
  say different numbers. **Prefer that shape over `aria-label` anywhere the
  element's role is not certain to support a name from the author.**
- **The preview panel could be permanently unnamed, and now cannot be.** Its
  `aria-labelledby` pointed at an `<h2>` that stayed empty until a details round
  trip landed — and forever if one never did. It now carries an `aria-label`
  naming what the panel is, with `aria-labelledby` attached only while the
  heading has text and winning when it is; the inspector passes the row name it
  already has, so in practice the heading is filled on the opening tick.
  `[verified: launching — the dialog reports `name: "Docker.raw"` immediately at
  open, with no details ever supplied]`
- **A details request that never answers now says so**, rather than leaving a
  dialog blank forever. ⚠️ **It is a TIMEOUT, and that is the honest weakness
  here**: `tree:details` either fills `state.details` or it does not, so from the
  view a request that failed and a request that has not answered yet are the same
  absence. A store field saying the read failed is the right fix and is a
  proposal rather than a change, because the store is orchestrator-owned.
- **The same slot now also fills AMBIENTLY, and the silence is deliberate.** The
  rail's path line was permanently blank because the preview was the only thing
  that ever asked; a 200ms pointer settle now asks for the tile under the cursor.
  **It does not raise a banner and does not clear one**, in either direction:
  nobody made that request, so routing its failures through the app's refusal
  path would put an explanation on screen for something the user did not do — and
  would wipe a real refusal they were still reading. The cost of a failure is that
  the line stays empty, which is what it was before. **A node that genuinely
  cannot be read is still reported the moment the user ASKS**, because Space opens
  the preview and the preview's request is the loud one. Two guards keep a late
  answer off the wrong subject: `detailsAreFor` refuses a payload that does not
  name the heading's node (and refuses `-1` on both sides, so a fold cannot be
  matched against a fold), and the request captures the scan id — which the guard
  cannot check, because `NodeDetails` carries none and a rescan renumbers the
  arena. `[verified: source, main.ts and views/inspector.ts]`

## The M7 criterion is a human pass

The ship milestone's accessibility criterion is **full VoiceOver navigation of
the tree, verified by a person**, on real hardware, with a screen reader
actually running.

Automated checks are worth having and are not evidence. They confirm that
attributes are present; they cannot tell you that the labels make sense in
sequence, that the order matches what is on screen, or that a user can get from
"my disk is full" to "this folder is the problem" without sighted help. Nothing
in CI can pass this criterion, and the criterion is not met until somebody has
sat down and done it.

### The script

Follow it in order, on real hardware, with VoiceOver actually on (`⌘F5`). **Do
not look at the screen for steps 3 to 11** — that is the whole test. Where a step
says "you should hear", hearing something *near* it is a fail: the point is
whether the sentence is usable, not whether an attribute exists.

⚠️ **It is FOURTEEN steps, and the design review deliberately added CHECKS rather
than steps.** Twelve until the treemap; the treemap added a bar of controls and a
keyboard that reaches the map as well as the tree, which made it thirteen; and the
fidelity wave gave the inspector rail two buttons, so **step 7 is new and
everything after it moved down one**. The design review then added a tab stop (the
crumb row's ↑), renamed a control (`Review`), named a region (`Bin`), moved About
and changed the fold's spoken sentence — **and every one of those is a check inside
an existing step**, because renumbering fourteen steps to file four checks costs
every reader of a completed pass the ability to compare it with the last one. The
new checks are in steps **5, 8, 9, 10 and 13**, each marked. `AGENTS.md` and
~~`AGENTS.md` and `docs/handoff.md` describe this as "the twelve-step" and "the
thirteen-step" script respectively; both are out of date about the count and about
nothing else.~~ **Both now say fourteen and this note is the stale one**
`[verified: source, AGENTS.md and docs/handoff.md]`. ⚠️ **The mock-gap pass added
checks inside steps 5, 6 and 10 and no sixteenth step**, on the same rule: the
band's own sentence and its independence from the root (5), the hidden row's
cause and the ⌘, pairing (6), and the permanently-present empty bin (10).

Record the result as a line in this document with a date and the macOS and
VoiceOver versions. **A partial pass is a fail with notes**, not a pass.

1. **Boot.** Launch DriveShark. You should hear the window's title, then land
   somewhere named. *Fail if:* you land on an unnamed group, or the first thing
   you hear is "DriveShark, window" and then silence.
2. **Survey the picker.** `VO-U` for the rotor, then landmarks. You should be
   able to list the regions and reach the volume list by name. Read every volume
   row with `VO-→`. Each should say the disk's name, its size and what is free,
   as words rather than as "gee bee". **All of it is on the row's group, in one
   string** — you should not have to go INTO the row to find the numbers, and
   needing to is the fail here even if everything inside is worded correctly.
3. **Pick.** Move to a volume, activate its scan button with `VO-space`. You
   should hear that a scan has started, naming the disk. *Fail if:* nothing is
   announced, or the announcement names no subject.
4. **Wait through the scan.** You should get periodic, non-continuous progress —
   enough to know it is alive, not so much that you cannot do anything else. Try
   to move around while it runs. *Fail if:* speech is continuous, or the app is
   effectively frozen for the duration.
5. **The landing.** You should hear that the scan finished, with the accounted
   figure and the hidden-space figure, in spoken units. **This is the
   product's central claim arriving by ear**; if hidden space is not in that
   sentence, stop and file it. Then find the map: it should announce as an
   **image**, named `Treemap of <disk>, <size>`, and tell you to use the list
   beside it. *Fail if:* it announces as an unlabelled image, or as a group you
   can walk into and find nothing in. ⚠️ **If the disk had a shortfall, the Full
   Disk Access band is up and it has TWO buttons now**: reach it and confirm you
   hear `Open System Settings` and then a named `Dismiss` — not an unnamed
   control, and not one whose name is a punctuation mark. ⚠️⚠️ **NEW, AND THE
   REASON IT IS NEW IS THAT NOTHING HUMAN CHECKED IT: read the band's SENTENCE,
   not just its buttons.** It must be the band's own two-sentence form —
   `{size} is missing from the total. Some folders could not be read without
   Full Disk Access.` — with **the size in spoken units** and **both sentences
   present**. *Fail if:* you hear the long refusal-sheet paragraph ("Some
   folders can only be read by an app you have granted…"), or you hear **both**
   strings, or the second sentence is missing — the split is an honesty
   boundary, because hidden space exists on a fully permitted disk and the first
   sentence is the only one entitled to blame nothing. ⚠️ **Also confirm the
   band is up at a ZOOMED root**, not only at the landing: click into a folder
   and check it is still there. It is conditional on the shortfall and on your
   own dismissal and on nothing else — **the hidden-space tile is the thing that
   is scan-root-only**, and the band existing everywhere is what covers that.
   **Then press Dismiss.** The
   band should go, **nothing should be announced about its going** (it is the
   outcome of a press you just made), and the hidden-space figure you were just
   read must still be true — walk the tree and confirm `hidden space` is still
   there. *Fail if:* dismissing the band changes any number, or the tree loses
   the row.
   ⚠️⚠️ **NEW, AND IT IS HERE BECAUSE HEADLESS CANNOT ANSWER IT: land on the
   CURRENT CRUMB and confirm it speaks its SIZE, not just its name.** You should
   hear something of the form `Macintosh HD, 256 gigabytes`. *Fail if:* you hear
   only the name.
   The reason this is a listening step rather than a fix: the current crumb is a
   bare `<span>`, which computes to `role="generic"` — **the name-prohibited shape
   that has already silenced real content in this app three times** (Gotcha 15b;
   an `aria-label` on a `<div>` cost the two volume-space rows a whole phase). The
   style-reference pass suspected a fourth instance and **measured it instead of
   assuming**: Chromium's own accessibility tree reports the node as `generic`,
   **not ignored**, with the computed name coming from the `aria-label`
   `[verified: run 2026-08-18, Accessibility.getPartialAXTree]`. So the rule that
   caught three defects does **not** predict this one. What no headless tree can
   settle is whether **VoiceOver** speaks an AXGroup's description — and changing
   the markup on the strength of a rule that has already been shown not to apply
   here would be a confident, self-consistent falsehood. **Your ear is the
   instrument; a fix before this step runs would be a guess.**
6. **Sweep the tree.** Find the inspector, then read down it. Every row should
   give you a name, a type word where one applies, a size and a share of **its
   parent** — in that order, without a `~` or a `GB` being read as letters, and
   **without "3 of 12" inside the name** on top of the position VoiceOver
   announces itself. Check the two synthetic rows specifically: the fold should
   say how many things it swallowed **in the same words the tile prints** —
   `1,204 smaller items`, one clause carrying the count, never the old
   `smaller objects, 1,204 items` which said the same fact twice — and
   ⚠️⚠️ **`hidden space` must be reachable, named, AND SAYING WHY.** It is
   `hidden space, 3 folders unreadable, 12.3 gigabytes, 4 percent of Macintosh
   HD` — the cause in the type-word slot, before the numbers it explains,
   because that is the slot this list already uses for "what this thing is".
   *Fail if:* you hear a bare `hidden space, 12.3 gigabytes, …` **while folders
   were actually refused** — that is a number with no cause, and the tile that
   states the cause on screen publishes nothing to you (ruling 9: the canvas is
   one `role="img"` sentence with no per-tile elements). ⚠️ **At zero refusals
   the clause is correctly ABSENT** — a shortfall with no refusal behind it is a
   different fact (hardlink dedup, the disclosed clone imprecision, a writer
   racing the walk), and blaming a permission that did not happen is worse than
   saying less. ⚠️ **THE ROUTE IS DELIBERATELY NOT SAID, AND THE PAIRING IS THE
   THING TO CHECK: the row names the cause, and ⌘, is the route.** The tile
   draws `Grant access` and opens System Settings on a click; the row does not,
   because Return, Space and ⌫ all refuse a synthetic `-1`, and overloading
   Return would switch applications from a keypress made while walking a list.
   ⚠️ **And the row is now the sturdier half of that pair, which is the opposite
   of how this was written.** Launch QA measured the tile at 76.9px wide at the
   shipped viewport, where it prints one line and drops every clause but
   `hidden space` — including `Grant access` `[verified: launching 2026-08-17]`.
   **A sentence has no geometry and the row keeps all of its clauses at every
   width**, so if the eyes' half and the listener's half ever disagree about
   whether a cause was stated, the row is the one that is right.
   So confirm the pair works end to end — hear the cause on the row, then reach
   Settings at ⌘, and find the Full Disk Access panel there. *Fail if:* the row
   advertises a gesture it does not have. ⚠️ **If the map exploded, there
   are TWO fold rows**, and each must name which half it belongs to
   (`… in Users`). Two rows reading identically is the finding here.
7. **The rail's two verbs.** ⚠️ **New, and the reason the count moved to
   fourteen.** Tab from the tree: focus should land on `Add to bin`, then on
   `Reveal`. **Three stops in the rail and no more** — the tree's rows are not
   stops (the cursor roves inside one container by `aria-activedescendant`), and
   hearing a stop per row means something has put a `tabindex` on them. Both
   buttons should announce as buttons with their own names, and **as disabled
   when the subject is a fold or `hidden space`**: put the pointer on a
   fold tile, walk to the buttons, and confirm they refuse rather than staging the
   folder the fold hangs under. Then the check the step exists for — **the
   retention.** Rest the pointer on a real tile, take it off the map, and reach
   the buttons: **the panel must still be describing that tile when you arrive**,
   with the same name, size and share, and `Add to bin` must stage exactly what
   the panel is naming. *Fail if:* the subject changes while the pointer crosses
   from the map to the rail, or a button acts on something the panel is not
   naming. ⚠️ **`Add to bin` STAGES and does not delete** — the route to the disk
   is still the bin's `Review` and the sheet behind it, and a rail button that
   shortened that path would be a P1.2 failure rather than a convenience.
8. **Keyboard-explore, twice.** *In the tree:* ↑ ↓ move between siblings, → to
   descend, ← to ascend, Return to re-root — ⚠️ **on a FOLDER row; a file row
   refuses Return and that is correct**, because a map of a file is a blank
   canvas under a breadcrumb ending on the file. Walk onto a file row (the panel
   says the file's own type-word rather than `folder`), press Return, and confirm
   the map does not move and the panel keeps describing the file — then press ⌫
   from the same row and confirm the bin still takes it, which is the half that
   would make the refusal a loss if it went too wide. After each move, the panel's
   header should tell you where you now are. *Then Tab out of the tree* — which now lands on
   `Add to bin` rather than on the document — and try the same four arrows from
   there: they should move a cursor **on the map**, because a `<button>` is
   deliberately not a form field and does not swallow them. The inspector follows
   that cursor, so the panel is how you hear where it went. Try ⌘↑ and ⌘↓
   (enclosing folder, and into the largest **folder** child — ⚠️ **a bigger FILE
   beside it is skipped rather than entered, and on a volume whose largest
   depth-1 item is one huge disk image that is the ordinary case, not an edge
   one**; where no folder child exists the key correctly does nothing).
   ⚠️ **⌘↑ may climb SEVERAL
   trail levels in one press, and that is correct rather than a skipped level**:
   the map draws a run of one-child folders as one tile, so it steps back to the
   nearest level the picture actually differs at. Walk the trail afterwards and
   confirm every one of those levels is still there as its own button — **the
   grouping is spacing, not structure**. *Fail if:* a press of ⌘↑ leaves the
   panel's header saying exactly what it said before, which is the dead-key
   symptom this rule exists to prevent. **Then press Escape once per level and
   confirm you climb back out the way you came in.** ⌘[ and ⌘] should
   retrace. ⚠️ **The rail's first line is a path, and driving from the keyboard
   it will be BLANK** — the path is filled by a pointer settling on a tile and
   nothing arms it for the keyboard cursor. That is a known-open, not a finding.
   *Fail if:* a key does nothing, an arrow does the same thing in both places, or
   you cannot tell where you are after using one. ⚠️ **NEW: the trail has its own
   row above the map now, and an ↑ button at its left end.** Tab to it: it must
   announce as `Go up one level, button`, never as "up arrow", and it must
   **announce as DIMMED at the volume root**, where there is nowhere above. Press
   it and confirm it lands where ⌘↑ landed — the two resolve through one function
   and disagreeing is the finding. ⚠️ **AND: click a fold tile with the mouse.**
   The map must NOT move; the rail must lock onto the folder the fold hangs under
   and describe it. *Fail if:* the whole picture re-roots, which is the retired
   behaviour. ⚠️ **AND: click a FILE tile with the mouse.** Nothing must happen at
   all — the map does not move and the rail keeps describing the file the pointer
   is on. It is a no-op rather than a substitute verb: hover already inspects the
   file and the rail already offers `Add to bin` and `Reveal`, so a click that
   focused the parent instead would be the tile doing something the reader did
   not ask for. *Fail if:* the canvas goes blank with the file's name as the last
   breadcrumb — that is the defect this rule was written from.
9. **The bar.** It is one 44px strip at the top of the window now — the toolbar
   lives inside the titlebar — so reach it and read across: the **volume name**,
   ~~two colour-mode buttons,~~ a depth control and a filter field. ⚠️ **Whether the
   volume name is announced at all is the open question here**: it is a
   non-focusable `<span>` inside a `role="toolbar"`, which is exactly the case
   assistive technologies differ on. Say in your notes what you heard, because the
   fix depends on the answer. ~~The mode buttons should announce as **pressed or
   not pressed**, and pressing `1` and `2` from the map should change which.~~
   ⚠️⚠️ **THE TWO MODE CHECKS ARE SUPERSEDED — 2026-08-23 — AND THE STEP KEEPS ITS
   NUMBER.** The Kind colour mode was removed by user decision, so the buttons,
   their `aria-pressed` states, the `role="group"` named `Colour by` and the `1`
   and `2` keys are all gone (ruling K4). **The script stays fourteen steps**; a
   numbered script a human follows against a checklist loses its own history if
   the numbers move, and "what step 9 used to test" is exactly what a superseded
   check is for. **What to check instead, and it is a real check rather than a
   placeholder:** the bar must read **volume name, `Detail`, filter field** and
   nothing between the name and the label — the volume name's insertion point was
   re-anchored when the modes element it inserted itself before was deleted, so a
   stray empty group or a mis-ordered bar is exactly the failure this removal
   could produce. *Fail if:* you hear a group, a toolbar item with no name, or the
   volume name after the depth control instead of before it.
   ⚠️
   **NEW: the depth control must be named `Detail`, from a VISIBLE label.** It is a
   native pop-up offering **`2 levels` through `6 levels`** and defaulting to
   **`3 levels`** (it was 4 until the explosion promoted the chain that had cost
   the level); it should announce its own name and its current value, and
   change with the arrows **without the map's cursor moving**. *Fail if:* you hear
   the name `Depth` — that would mean an `aria-label` is still present and winning
   over the `<label>`, which is the failure that looks exactly like success and is
   invisible on screen. Then ⌘F: focus must land in the filter field, and —
   **the check that matters** — **press ⌫ there and confirm nothing is staged.**
   It must delete a character and nothing else. Escape should clear the filter
   before it does anything else.
10. **Stage.** Put the cursor on something disposable — **on a scratch disk
    image, never on your own disk** (`AGENTS.md`, Data safety) — and press ⌫. You
    should hear what is now staged and what it would free. ⚠️ **Wait for the tray
    rather than for the keypress**: staging re-stats every path in main before it
    answers, which on a real volume is seconds, and reading the tray on the next
    breath is how a correct key map got filed as a defect (Gotcha 11). Try ⌘⌫
    too: it is an alias and must do the same thing as ⌫. **⌥⌫ is expected to do
    nothing today** — it is a known-open, not a finding — so take it back out with
    the row's own remove button and check that removal is announced too. ⚠️ **NEW:
    the tray is a NAMED place.** Reach it and confirm you hear the name **`Bin`** —
    the word that is also printed, `Bin · 1 item · 41.9 GB` — and not the old
    literal `Staged for removal`, which was a name nothing on screen carried and a
    Voice Control user could therefore not say. Its button is **`Review`**, not
    `Delete…`; say "click Review" and confirm Voice Control matches it.
    ⚠️⚠️ **NEW, AND DO THIS BEFORE YOU STAGE ANYTHING — the bin is a PERMANENT
    place now.** On arriving at the result screen, with nothing staged, reach it
    and confirm it is **already there**, printing `Bin · empty`, with `Review`
    **present and dimmed** rather than missing. Its spoken name at that point
    must be `Nothing is staged for removal yet.` *Fail if:* you hear `0 items
    staged, 0 bytes to free` — two figures about nothing, said as the permanent
    name of a permanent region — or the region is absent until you stage
    something, which is the void finding 11 was filed about. ⚠️ **The tab-stop
    count on a fresh result screen must be UNCHANGED**, because a disabled
    `<button>` is out of the tab order: hearing a new stop here is the finding.
11. **Confirm.** Reach the bin and activate `Review`. The sheet must announce
    itself as a dialog, read its question — **including the word "about" in the
    frees figure** — and tell you which Trash the files go to. Anything marked
    `regenerates` should be heard as such, and the one-line explanation of that
    word should be there when a row wears it. **Focus must land on the safe
    answer.** Press Escape: it should close and put you back where you were. Then
    do it again and go through with it. *Fail if:* a refused row is annotated, or
    a row's refusal reason is not read.
12. **The outcome.** You should be interrupted — this is the one event that may
    interrupt — and told how many items reached the Trash, and how much was
    reclaimed. **The number must count only what was actually trashed.** Check it
    against what you staged.
13. **Settings.** Press ⌘, from the result screen and again from the picker. Both
    should open the sheet, announce it as a dialog, and read the Full Disk Access
    status and its two steps as an ordered list. Escape must close it from
    **both** screens. ⚠️ **NEW: About lives here now**, as an `About DriveShark…`
    row — the titlebar's version chip is gone, and it was About's only trigger.
    Reach the row, activate it, and confirm the panel announces itself and reads
    the version. *Fail if:* the row is a Tab stop but does nothing (it is hidden
    while unwired, so a dead stop means the filter on hidden has been lost).
14. **Back out.** Escape from the top of a scan should return you to the picker,
    and the picker should announce itself as having been returned to. ⚠️ **Escape
    is eight things now**: with a filter typed and tiles selected it will take
    several presses, and each one should undo exactly the most recent thing you
    did. That sequence is the step's real content.

**The three failure points the Phase 4 audit predicted have all been worked on,
which changes what to test hardest rather than removing it.** Two were fixed and
one was mitigated, and a fix nobody has heard is a hypothesis:

| Predicted | Now | What to listen for |
|---|---|---|
| "gee bee" instead of "gigabytes" (steps 2, 5, 10, 11, 12) | fixed in seven places | Any surviving unit SYMBOL anywhere. The picker rows and the confirm sheet's question are the two newest and the least exercised. |
| A failed scan saying nothing (force one by ejecting a disk mid-scan) | fixed | That the sentence arrives AND is the one about what failed. Also try it with Full Disk Access denied, which is the case that composes two sentences into one utterance. |
| The deletion outcome not interrupting (step 12) | **still the weak link** | Whether it interrupts at all — and, when it does not, whether landing on the Collector summary tells you what happened anyway. That fallback is the thing to judge; it is why step 12 has a second half. |

**Step 12 gains a check**: after the outcome, **do not touch anything**, and ask
where focus is. It should be on the Collector summary, which should read out what
is staged now. If focus is nowhere — if the next `VO-→` starts at the top of the
window — that is a fail even if the outcome was announced correctly.

**The treemap adds two of its own, and step 9 is where both live.** The map's
arrows are new and the bare ⌫ is new, so the two things a treemap-era pass has to
establish that no earlier one could are: **an arrow reaching the map does not
also move the tree's cursor**, and **⌫ inside the filter field edits text and
stages nothing**. The second is a data-safety check wearing an accessibility
step's clothes.

**The fidelity wave adds three, and they are steps 7 and 9.** A panel that can
act has to be heard acting: **the rail's three stops** (and only three), **the
buttons refusing a synthetic subject**, and **the retention holding the subject
while the pointer walks from the map to the rail** are all things no earlier pass
could establish, because until this wave the rail had nothing to press. The
third of them is the one to test hardest — it is a data-safety property wearing a
usability step's clothes, exactly as step 9's backspace is — and it is a property
of the *panel*, so the way to find a bug in it is to listen to what the panel says
on the way rather than to look at what the button did afterwards. **The volume
name in the `role="toolbar"` is the fourth thing, and it is a question rather than
a check**: report what you heard.

**The calm pass adds two, and they are steps 5 and 8.** Each is a sentence that
changed rather than a control that appeared, which makes them easy to walk past:
**the band's `Dismiss`** and what does and does not happen when it is pressed
(step 5), and **⌘↑ climbing several trail levels in one press**, with every one of
those levels still present as its own button (step 8). ⚠️ **Its third — "the depth
control saying `up to N`" — is REVERSED and is now the opposite check**: see step 9.

**The design review adds five, in steps 5, 8, 9, 10 and 13, and one of them is the
whole point of the pass for a listener.**

- **The fold's sentence** (steps 5 and 6). ⚠️ **The old script said the tile and the
  voice differing was expressly NOT a finding** — the tile printed `1,204 smaller`
  while every spoken form said `smaller objects, 1,204 items, …`, and the tile's
  label is never spoken to anybody. **That divergence is closed and the instruction
  inverts**: the two now say the same words, so **a fold row still saying
  `smaller objects` IS a finding**, and so is one saying `1 smaller items` or
  `0 smaller items` where `1 smaller item` and `unattributed remainder` belong.
- **The depth control's name** (step 9), which is the one to test hardest here.
  Hearing `Depth` rather than `Detail` means an `aria-label` is present and winning
  over the visible `<label>` — **a failure with no visible symptom whatsoever**, in
  the same class as the two `aria-label`-on-a-role-less-element bugs this document
  already records. It is an accessibility property wearing a copy step's clothes.
- **The crumb row's ↑ and its disabled state** (step 8). A live control with
  nowhere to go and a dead one with somewhere to go sound identical unless somebody
  listens at the volume root.
- **The fold's click** (step 8). It must lock the rail and leave the map still.
- **The bin's name and About's new door** (steps 10 and 13), both of them Voice
  Control checks as much as VoiceOver ones: say the printed word and see whether
  the control answers.

**Step 6 gains one too**: rows should no longer say "collapsed", and every row in
the list should report the same level. If VoiceOver announces a level that
changes as you drill in with `→`, something has reintroduced the ring-derived
`aria-level` this document now rules out.

**The suite-style pass (2026-08-23) adds NO step and no check worth the name,
and recording that is the point.** ⚠️ **The script is still fourteen steps and
none of them is renumbered or reworded** — the pass moved colour values and font
files, and a listener meets neither. **One sentence in it did change**, and it is
inside step 13: the About panel's typeface credit names three faces again, and
reads *"Set in Fredoka, Geist and Space Mono, used under the SIL Open Font
License; the licence texts ship beside the font files. If one does not load, the
system's own faces take over."* `[verified: source, views/about.ts —
`ABOUT_COPY.fonts`]` Step 13 already says to activate the row and confirm the
panel announces itself and reads the version; **the credit is a sentence in the
same panel and needs no instruction of its own**, but it is the one string a
listener could catch changing, so it is named here rather than left to be
discovered as a surprise. ⚠️ **The system tail in it is not hedging** — the
stacks really do fall back to the system faces, `font-display: swap` really does
make that what renders if a woff2 never arrives, and a credit implying the three
faces were the only possibility would overstate what the app ships. A future
edit tidying that clause away makes the sentence false.
