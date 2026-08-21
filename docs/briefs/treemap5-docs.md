# Brief: Treemap P5-S3 — the documents catch up with the map

Runs in P5, concurrently with S1 (engine/view) and S2 (settings) — your scopes
are disjoint.

**Agent scope (exclusive, files NAMED as pathspecs — never `docs/` as a
pathspec):** `docs/design.md`, `docs/accessibility.md`, `docs/tasks.md`,
`docs/handoff.md`. Nothing else — not `docs/briefs/` (orchestrator-owned),
not the frozen specs (`docs/snapshot-format.md`, `docs/scanner-contract.md`
are UNTOUCHED on this branch), not code. No npm install. Pathspec commits
naming the four files, never `--amend`.

## Read first
`docs/briefs/treemap-context.md` in full (decisions, rulings — you are
recording these into the permanent documents), AGENTS.md, then each target
document in full before editing it, then the landed sources your revisions
must describe truthfully: `styles/tokens.css` (the `--tm-*` inventory, the
two measured nudges and their ΔE comments, the surfaces), `lib/keymap.ts` +
`renderer-keymap.test.ts` (the landed key table), `views/treemap.ts` (labels,
tween, provisional seam), `views/inspector.ts` (the landed AX row sentence),
`engine/src/layout/treemap.ts` (the px floor, MAX_CELLS, header constants).
**Every claim you write carries its mark; a number you did not measure is
`[verified: source]` against the file that did, or `[inferred]`.**

## The revisions (settled scope — see the plan's docs table)

### design.md
- Positional hue (:235-258) → the branch-palette rule: hue is BRANCH IDENTITY
  (round-robin over five hues at depth 1, inherited), lightness steps per
  depth. The 12-o'clock-seam argument is retired with the wheel.
- "Depth is tone" (:259-271) → re-expressed root→leaf (d1–d4 ramps, deeper
  keeps d4).
- The min-sweep honesty floor (:295-331) → ONE px floor (`minTilePx`, default
  3): keep the argument ("below it a thing is on screen the user can see and
  cannot reach"), record that the three-numbers escalation RESOLVED — the
  angular trio collapsed into one number — and that the floor is a bound on
  slivers, not a promise of none (cite the engine's measured tail).
- The centre-label rule (:476-481) → its successor: there is no centre; the
  status bar's "N GB in view" and the inspector carry the number, numeric
  face, and no tile label ever takes the display face.
- Motion: the new table (320ms zoom bezier, 90ms hover outline, 200ms scan
  tick, reduced-motion = cuts, breadcrumb carries the state change);
  "the inspector's text is never animated" survives VERBATIM; no springs.
- The v2-boundary filter note (:678-700): rewritten — branch hue is not
  positional, so ⌘F dims in place (ruling 4) and the old objection dissolves.
- Record rulings 2 (inspector pinned to hover, focusId is the lock), 6
  (provisional scan map, with the scanner-contract reason), 8 (the two
  nudged fills, their measured ΔE, the one-sentence firewall, and R3's two
  pins: violet-d3 at ΔE 7.29 is now the closest fill to the accent and is
  survivable only while the accent never lands on a tile; `--tm-branch-3-d4`
  equals the destructive literal, exactly one such equality allowed).
- The accent's three jobs and the two-cursors visual split (cream focus,
  neutral hover edge, teal selection edge) restated for the treemap.
- Superseded claims R3 flagged (cyan accent, warm ramp, webfonts, the well
  going down, `--dv-hidden` == destructive): rewrite the sections that carry
  them; where history matters, keep a one-line "was, until the treemap era"
  note rather than erasing the reasoning.
- Note `--text-muted` at 4.15:1 (was 6.0) with R3's list of still-affected
  rules as a recorded open item.

### accessibility.md
- Replace the keyboard-map table with I1's landed table VERBATIM (it is in
  `docs/briefs/` history and in `renderer-keymap.test.ts` — the test is the
  source of truth), plus its four rules: the eight-meaning Escape chain, the
  form-field stand-down (a data-safety rule — keep I1's example: backspacing
  a typo in ⌘F must not stage a folder), ⌘F's modal gating, ⌘R's recorded
  divergence and the free `3`.
- The two cursors: unchanged in principle; record that the keyboard cursor is
  NOW VISIBLE on the map (the known-open closes) and that `treeHasFocus`'s
  inverted default exists and why (I1's ⚠ box is the source).
- Chart sections (:154-231): re-specified for tiles — canvas `role="img"`,
  one sentence ("Treemap of <root>, <total>. Use the list beside it to
  explore."), tiles publish nothing, the inspector tree is the surface; the
  per-arc divergence paragraph re-worded for tiles with the SAME Chromium
  argument.
- The row sentence: R4's landed shape ("Caches, folder, 86.2 gigabytes, 41
  percent of Library") with its three recorded divergences (no "N of M"
  tail — posinset/setsize already speak; "less than 1 percent" over silence;
  root-name instead of "of disk" after a re-root).
- The VoiceOver 12-step script: updated for the treemap (tiles for arcs, the
  toolbar controls added, the bin flow), still runnable by a human — that
  pass remains a recorded open item.
- Known-opens: close the focus-highlight item (nodeId→cell map landed);
  carry forward what remains true.

### tasks.md
- P1.1's "collapse inward / expand outward" → the rect-tween criteria: cells
  present in both layouts travel, entering fade in, exiting fade out, 320ms
  bezier, second click lands the first, rescan cuts.
- P0.5's five criteria restated for tiles (same five, shape-agnostic).
- The Measured table: mark every sunburst-era number as superseded-pending-
  re-measure; the P7 pass re-records. Do NOT invent treemap numbers — the
  engine perf tests' printed numbers may be cited `[verified: source]`.
- Acceptance criteria for the new surfaces (marquee, filter, colour modes,
  depth control, provisional scan) in the existing P-item style, marked as
  landed-but-unlaunched where true.

### handoff.md
- The one-liners: the product explores a ZOOMABLE TREEMAP; engine =
  "squarified layout + fold, rect hit test, zoom pairing, kind classifier";
  the px-floor/fold note (expandSmaller's known-open closed by geometry);
  the resize-crosses-IPC pattern; the provisional-scan divergence and its
  scanner-contract reason; the additive-then-cut branch strategy and that
  the cut (P6) deletes the sunburst.

## Done means
Gate green (all four legs — docs cannot break it; run it anyway, that is the
rule). Report: what changed per document, every claim-mark decision that was
a judgement call, anything you found in the documents that contradicts the
landed code and could not be resolved from sources (flag, do not guess).
