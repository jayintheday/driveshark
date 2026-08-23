# The Kind-removal pass — context, rulings and restoration

> Orchestrator-owned. Agents read; nobody else writes. Branch
> `redesign/suite-style`, cutting from `8608c6d`.

## Why

User decision, 2026-08-23: "I don't like the Kind feature — remove it." The
Kind colour mode was itself an amendment over a v1 non-goal (AGENTS.md's
2026-08-16 amendment note); removing it RESTORES the "no file-type
breakdowns" non-goal. The name-filter half of that amendment survives.

## ⚠️ RESTORATION — read this first if you are here to bring Kind back

- **The last commit containing Kind, complete and tested, is `8608c6d`,
  tagged `kind-mode-final`.** Gate at that commit: 1896 vitest across 39
  files, 85 swift.
- **The removal is ONE atomic commit — the direct child of the tag**, titled
  with `remove the Kind colour mode`. To restore: `git revert` that commit
  (or start a branch from the tag). Everything — engine index, wire fields,
  renderer, toolbar, keymap, prefs, tokens, tests, docs — moves in that one
  commit precisely so the revert is mechanical.
- What does NOT come back with a revert: any code written after the removal
  that overlaps the reverted regions must be re-merged by hand, and the
  contrast/ink sweeps must be re-measured against whatever palette is then
  current (the Kind fills re-enter the sweeps).

## The critical boundary (mapped, verified against source)

**Deletion safety and Kind colouring share one rule table** in
`packages/engine/src/layout/kind.ts`: `classIndexOf` over `EXTENSION_CLASS`
+ `SPECIAL_DIR_CLASS` feeds BOTH `regenerates()` (the confirm sheet's
"comes back on its own" chip — a deletion-safety surface) AND
`computeKindIndex` (the colour mode). And the inspector's `regenerates`
BADGE does not use the rule at all — it reads `CellWire.kindClass` off the
wire, so deleting the wire field blind would silently kill the badge and
its spoken announcement, with no red anywhere (the badge/chip pairing test
compares CSS token names only).

## Rulings (K1–K7, all final)

- **K1: one atomic removal commit.** All agents' work plus the
  orchestrator's frozen-file applications land together after one green
  gate; the commit message carries the restoration instructions.
- **K2: deletion safety SURVIVES in place.** `kind.ts` keeps
  `EXTENSION_CLASS`, `SPECIAL_DIR_CLASS`, `classIndexOf`, the class
  constants it needs, `regenerates()`, and `classifyName` (the test seam
  `renderer-risk.test.ts` drives the tables through). What goes:
  `KindIndex`, `computeKindIndex`, `sharePct`, `sizeOf`, and `KIND_ORDER`'s
  public role. The file header is rewritten: one table, one production
  consumer (deletion safety) plus the test seam.
- **K3: the inspector's regenerates badge is RE-SOURCED, not lost.** It
  asks the injected engine rule `regenerates(name, isDir)` — both fields
  already on `CellWire` — via the same injection pattern the confirm sheet
  uses (main.ts injects; the view never imports the engine's node entry).
  After this, "one claim from one rule table" is MORE true than before:
  today the two surfaces use two mechanisms. A new test must catch the
  badge's loss (the gap the map found), proven by negative control.
- **K4: the toolbar's segmented control goes entirely** (a one-segment
  control is noise): the `#colour-mode` div, `.toolbar__mode*` rules, the
  `1`/`2` key bindings, `ColourMode`/`setColourMode`/`colourMode`
  state+pref+wire. The `.toolbar__volume` insertion point is re-anchored
  (it currently inserts before the modes element). Gotcha 22's history
  stays — it is history; only its live QA instruction ("press 2") is
  retired with a supersession mark.
- **K5: `Prefs.colourMode` is dropped.** The existing strict-allowlist
  migration already erases unknown keys on rewrite, so stale prefs files
  need no special handling. `renderer-copy.test.ts`'s `PREFS_FIELDS` keeps
  the entry per its own retired-fields-stay convention, marked retired.
- **K6: the engine sentinel is DELIBERATELY broken by this commit, once.**
  `packages/engine` changes (kind.ts surgery + barrel + its tests);
  `packages/scanner` and `packages/cli` remain sentinels and must be
  zero-diff (the map confirmed the CLI never reads Kind and the snapshot
  format never carried it). The scan-service comment claiming the CLI
  triggers the lazy kind build was wrong before this pass and is corrected
  by it.
- **K7: `--tm-smaller` and `--tm-hatch-edge` keep their values**; their
  recorded derivations referenced the retired `--tm-kind-other` and are
  re-anchored with supersession marks to their own measured properties
  (fill legibility 3.65:1; edge findability 2.29:1 on the canvas).

## What goes, by owner

- **V1 (engine + wire + main process)**: kind.ts surgery per K2; engine
  barrel; `engine-kind.test.ts` (classify/regenerates describes survive,
  index describes go); scan-service (`#kindIndexes`, `#kindIndex`,
  `kindClassOf`, call sites, wire writers, the wrong-CLI comment);
  ipc.ts (`KindClassWire`, `CellWire.kindClass/kindShare`,
  `ChildRowWire.kindClass/kindShare`, `Prefs.colourMode`); prefs.ts;
  handlers.ts allowlist; `app-scan-service.test.ts`,
  `app-ipc-contract.test.ts`.
- **R1 (treemap + toolbar + keymap + stylesheets)**: treemap.ts (mode
  machinery, kind constants/fallbacks, `cellFill`'s kind branch, the
  cross-fade, `kindAlpha` and its export); toolbar.ts (control removal,
  volume re-anchor); keymap.ts (`1`/`2`); index.html (`#colour-mode` div);
  tokens.css (the 8 dark + 8 light `--tm-kind-*` rows + K7 prose);
  base.css (the contrast re-point line); components.css (`.toolbar__mode*`
  rules + prose); `renderer-treemap.test.ts`, `renderer-chrome.test.ts`,
  `renderer-keymap.test.ts`, `renderer-element-contract.test.ts`,
  `renderer-copy.test.ts` (the PREFS_FIELDS mark).
- **R2 (inspector)**: inspector.ts (K3 badge re-source; `kindToken`,
  `rowTypeWord`'s kind word, `speaksKind`, `fillFor`'s mode branch, the
  `kindAlpha` import — the only cross-view import edge, which existed for
  Kind alone); `renderer-inspector.test.ts`, `renderer-speech.test.ts`
  (+ the new badge-loss test per K3).
- **D1 (docs)**: design.md (the Kind section becomes a removal record with
  the restoration pointer; the 627-surface figure; the collision holders),
  accessibility.md (key table, tab-stop row, step-9 checks, gotcha-22 QA
  step — no renumbering), tasks.md (P1.6 closed-by-removal; items 11/16
  marked overtaken; the restoration pointer), handoff.md.
- **Orchestrator**: `renderer-styles.test.ts` (SPEC_COLLISIONS, the fenced
  Kind-palette test, the composites-over-own-ground test, the segmented
  control block, sweep shrinkage); frozen files from proposals
  (contracts.ts `ColourMode`/`setColourMode`, store.ts default, main.ts
  action + key dispatch + regenerates injection, element-ids.ts
  `colourMode`); AGENTS.md (amendment note re-amended; status section);
  this brief.

## Outcomes (recorded at close)

- **V1**: the engine diff is +104/−858 with every added line except two being
  a comment; `KindClass` narrowed to five members (`'other'` was only ever
  produced by the deleted index — a revert turns the new table test red
  rather than passing silently). Three tests rewritten instead of deleted
  where the claim outlived Kind (superseded-scan resolution, row/cell
  `isDir` agreement, and the prefs test now pinning `colourMode` as a
  REFUSAL — which pins the removal itself). ⚠️ New trap recorded: **an
  engine SOURCE mutation is invisible to app tests until `tsc -b` rebuilds
  `dist/`** — V1's first negative control came back green against last
  week's binary; rebuild between mutate and run, or gotcha 19 fires from a
  second cause.
- **R2 (K3)**: `badgeRegenerates(kind, name, isDir, rule)` asks the injected
  engine rule — required 4th parameter typed `| undefined`, so a call site
  must decide rather than silently omit. Ten behaviour tests driven with the
  engine's own rule plus two wiring pins; eight negative controls. ⚠️ FOR
  LAUNCH QA: **the badge's answer changes basis in both directions** — a
  folder NAMED cache-like (`Caches`, `node_modules`, `.cache`) gains it
  whatever it holds; a mixed folder that merely contains mostly cache bytes
  loses it; `.git` provably never badges. That is the rule the confirm chip
  always used — the two surfaces now agree by construction.
- **R1**: sweeps re-pinned from runs — `everyMapFill` ≥60 → exactly 23 with
  composition asserted; the ink audit 627 → 21 surfaces (a fortiori: every
  surface that left was tighter than every one that stays); darkest fold
  2.35× → 3.13× (the ratio RISES by removing the mode).
  `mapKeyInNativeControl` deleted whole on the repo's own dead-helper
  precedent, gotcha 22's history moved onto `isFormField`, the live half.
  `.toolbar__volume` re-anchored by `bar.prepend` — stating the invariant
  ("first in the bar") instead of naming whichever control led the markup.
  `--dur-mode` removed as dead (orchestrator ruling on R1's flag).
- **D1**: four docs reconciled; grep counts ROSE, correctly — a supersession
  mark names what it retires; the audit standard is "no unmarked live Kind
  claim", which holds. "No file-type breakdowns" is restored to the v1
  non-goals as a recorded reversal.
- **Orchestrator**: renderer-styles.test.ts reshaped — three new ABSENCE
  assertions (the dead `--tm-kind-*` family beside the dead `--fmt-*`
  precedent; the hue-per-value scan with `tm-kind` removed from its known
  list; no `.toolbar__mode*` rule survives), each observed red on the
  pre-removal tree before the stylesheet cuts landed. The fold grey's pin
  and the two surviving raised-value pins kept with their history; frozen
  files applied (ColourMode/setColourMode/colourMode id/store default/key
  dispatch/K3 injection).

## Gate expectation

Mid-flight cross-scope reds are expected (gotcha 9 protocol: prove every
red is outside your pathspec). Final gate before the single commit: all
four legs green on a quiet tree; `packages/scanner` and `packages/cli`
zero-diff vs `8608c6d`; the `packages/engine` diff reviewed as exactly the
K2 surgery and nothing else.
