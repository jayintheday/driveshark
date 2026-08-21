# The visual-target pass — shared context

`Visual target.dc.html` (18 Aug 2026, Claude Design project) is the fifth design
artefact this branch has been measured against, and the first to carry a **target
render at implementation scale** — 1600 x 1000, the same content as the build,
with 21 numbered pins.

⚠️⚠️ **READ THIS DOCUMENT THE WAY THE MEASURING AGENTS READ THE LAST FOUR: AS THE
BEST AVAILABLE ACCOUNT, NOT AS EVIDENCE.** The briefs on this project have carried
at least nine errors that agents found by measuring rather than reading, and this
one already carries three corrections to its own first draft (below). If a number
here disagrees with what you measure, **you are probably right and it is probably
wrong** — say so in your report, in capitals, and act on your measurement.

---

## Why six passes shipped and the build still did not match the mock

**1. The reviews were done at the wrong depth.**
`~/Library/Application Support/Electron/prefs.json` held `"depth": 2`; the shipped
default is `3` (`packages/app/src/main/prefs.ts:91`, pinned in six spellings).
Prefs persist, so the design agent's screenshots are of a map one level shallower
than the product opens at. `[verified: run 2026-08-18 — read the file]`

⚠️ **A hypothesis built on that finding was TESTED AND REFUTED, and the refutation
matters more than the finding.** I supposed the app itself demoted depth 3 to 2 and
persisted it. Watched across a full scan with no synthetic input: depth held at 3
and `prefs.json` was never written, for 8.4 s and a complete scan
`[verified: run 2026-08-18]`. The file was later rewritten with `depth: 2` during a
session in which the only interaction was a programmatic `Scan` click, and **the
cause is not yet attributed** — it may well be the measuring rig's own synthetic
pointer events. It is under separate investigation. **Do not repeat the claim that
the product demotes depth until that investigation reports.**

**2. The doc's "as built" column is measured in device pixels off a 2x Retina
screenshot** (its sources are `dpi 144`). Measured live over CDP against the running
app, **nine of the ten dimensional pins are already at their target value**, and
following the doc literally would shrink type that is already at spec and revert a
WCAG fix. The table is below; the rule for this pass is **target wins, measure
first**.

**3. Every pass verified the token layer; nobody verified the pixels.** Both
`styleref-context.md:611` and `AGENTS.md:679` say so in capitals. This pass has a
live rig (below) and ends with launch QA.

**4. And the mock is drawn at a canvas the product has never had.** 1600 x 1000 is
the **drawable map box**, not the window. The decomposition, measured in Blink and
confirmed live over CDP `[verified: run 2026-08-18]`:

```
W_map = W_win - 320 (--inspector-w, border-box) - 16 (2 x --tm-well-pad)   = W_win - 336
H_map = H_win - 44 (--titlebar-h) - 34 (--crumb-row-h) - 37 (FDA band)
                - 40 (--status-bar-h) - 16                                  = H_win - 171
```

| window | map box | vs the mock's area |
|---|---|---|
| 1240 x 860 (shipped) | **904 x 689** | 39 % |
| 1512 x 949 (this display's work area) | **1176 x 778** | 57 % |
| 1936 x 1171 | **1600 x 1000** | 100 % |

⚠️ It is **336**, not 337 — `box-sizing: border-box` puts the rail's `border-left`
inside the 320. ⚠️ The FDA band's 37px is **conditional** (`fdaShortfall`), so with
no shortfall the map gains 37px. ⚠️ `engine-treemap.test.ts`'s "roughly 1968 x 1203"
comment is ~32px generous in both axes.

---

## Decisions taken by the user, 2026-08-18

| | |
|---|---|
| The doc's authority | The target render is the goal; its "built" column is a hypothesis. Re-measure before changing anything. Where the build already equals the target, **nothing moves**, and the refusal is recorded with its measurement. |
| Viewport | Default window becomes `min(work area, 1936 x 1171)` floored at `1240 x 860`. `minWidth`/`minHeight` unchanged. |
| Pin 14 | Implement — one fold string, no `+108`. |
| Pin 6 leaf hexes | Implement, reversing ruling 23 for violet and amber. |
| Pin 16 | Implement in its honest form only. |
| Pin 2 (Age) | **Refused.** The frozen `.dsks` record carries no mtime; a format revision across two Frozen documents and the Swift scanner is not a UI pass. |

---

## The triage — every pin, measured

Legend: **DONE** = the build already equals the target, do not touch ·
**REAL** = implement · **REFUTED** = the doc's claim is false as measured ·
**PARTIAL** = part of the pin is already true.

Byte figures below are synthetic stand-ins and the two measurement viewports are
named rather than sized: the findings are about layout and copy, never about the
capacity of anybody's disk.

| # | The doc's target | Measured | Verdict |
|---|---|---|---|
| 1 | toolbar 46px | **44.00px** live | REAL, 2px |
| 1 | title `--text-2` 18/22 600 | **18px / 22px / 600** | DONE |
| 1 | traffic lights 11px | native, `trafficLightPosition {20,14}` | REFUTED — not a CSS value |
| 2 | three segments incl. Age | two | REFUSED (product decision) |
| 2 | 28px, r7, 1px border, flush accent fill | **28.00px, r7, `--line`, `--accent` fill** | DONE |
| 3 | 28px, r7, no fill, one 13px string | **28.00px, r7**; fill is `--surface-2` | PARTIAL — fill only |
| 3 | default 3 levels | **default is 3** | DONE |
| 4 | 230 x 30 | **220.00 x 28.00** | REAL — width 220→230; height stays 28 (control tier) |
| 4 | transparent + 1px border | `--surface-2` + `--line` | REAL |
| 5 | 34px, mono, ↑ in accent | **34.00px, mono, accent** | DONE |
| 5 | right side "978.5 GB · 100% of disk" | **"980.0 GB"** — no referent clause | **REAL** |
| 6 | branch fills = the tokens | depth-1 sampled **`#5c45b5`** = `--tm-branch-0` | DONE |
| 6 | five leaf hexes | **3 of 5 already shipped**; violet + amber differ | REAL (user decision) |
| 7 | inset 1px white-12 % stroke, not a border | already an inset canvas stroke | DONE |
| 7 | 2px selection inset + 16px check | already | DONE |
| 8 | never a label over nothing | **34.4 % of the map is flat colour below its last label line** at the narrow viewport d3 | **REAL — see the mechanism below** |
| 9 | tile name 15/18 600 | **15px / 600** | DONE |
| 10 | size line 12px | **12px** | DONE |
| 10 | size line at .62 alpha | **0.82** — .62 measured 2.10:1, failing the doc's own 3:1 | REFUSED |
| 11 | gutter 2px every depth | `TILE_GAP = 2` | DONE |
| 11 | canvas inset 8px | **8.0px** measured in pixels | DONE |
| 12 | radius 4 / 3 / 0 under 14px | **4 / 3 / 0** | DONE |
| 13 | fold lighter than the canvas | **7.88x the canvas's luminance**; darkest fill on the map is `#2a2c34` at **5.27x** | **REFUTED** — zero offenders in 68 fills |
| 14 | one fold string | `foldTitleTiny` prints `+108` | REAL |
| 15 | the blocked tile labelled | labelled at the narrow viewport; a **second, unlabelled grey tile** sits beside it | REAL |
| 16 | no silent tile over 40px | **`node.silent = 0` at every viewport**; the veto silences **0 folds at the narrow viewport, 1 at the shipped viewport** (85 x 95px holding 48.9 GB) | REAL, narrowly |
| 16 | rot-name threshold 88 → 70 | **provable no-op** — the band [70,88) needs w < 88, so area < 7744 < `MEANING_FLOOR` | REFUSED, with a better argument than ruling 17's |
| 17 | headline 34/38 600 + 18px unit | **34px figure ✓, unit 20.4px** (`0.6em`) | PARTIAL — the unit |
| 17 | item type moves to a badge | live: `"126 items · 11% of X · folder"` | REAL |
| 18 | the rail lists the subject's children | the list **exists and works** — it lists **drawn cells**, so a subject whose children are not drawn shows 2 rows where the mock shows 6 | REAL, narrower than the doc says |
| 19 | a divider above the actions | actions 40px, buttons 28px, no rule above | PARTIAL |
| 20 | the band as an inset card | **37.00px**, full-width, on `--surface-0` | REAL |
| 21 | 40px, mono | **40.00px, 12px mono** | DONE |
| 21 | no buttons while the bin is empty | **`Clear` and `Review` are present and enabled** | REAL |
| 21 | "Bin · empty" | live prints **"BIN · empty"** | REAL |

---

## Pin 8, which is the pass's real finding

The doc says four large tiles are flat fields and that raising Detail fixes it.
Measured, both halves of that are wrong and the true cause is narrower and cheaper:

- **`CellWire` already carries `closedCount`, `closedLargestBytes` and `isDir`.**
  The deferred wire item has landed. 100 % of drawn leaf tiles carry the count
  `[verified: run]`. The data is not the problem.
- **The geometric gate never fires.** For a leaf in `'name-size'`, the third line
  needs `h >= 50`; no tile on the mock is blocked by it.
- ⚠️ **The third line is DROPPED ON WIDTH, by `fitOrDrop`** (`views/treemap.ts:4764`)
  — dropped, not truncated. `--font-num` advances **6.623 px/char at 11px**, and
  `"{n} items, none over {size}"` is 26–28 characters = **172–185px**, so a tile
  needs **~199–203px of width** before the line can appear at all. Measured drops:
  **12 of 17 eligible tiles at the narrow viewport d3, 37 of 47 at 1600x1000 d3** `[verified: run]`.
- **No value of any `LABEL_MIN_HEIGHT_*` fixes this.** What does: a shorter
  sentence, a proportional face for this one line, or a `fitComposedName`-style
  clause ladder that drops `", none over {size}"` and keeps `"{n} items"` (8–11
  chars, ~53–73px, fits nearly everywhere). **`fitComposedName` already exists** and
  is used for synthetic names; the closed-leaf line is composed copy too and is not
  going through it.
- **And raising Detail cannot open these tiles.** At depth 3 the depth cap stops
  dominating and the **adaptive gate** takes over; two of the doc's four tiles are
  closed by **`wholeFold`** (`treemap.ts:~1958`) instead. Only a `depthCap` tile
  responds to the control — 2 of 15 leaves at the narrow viewport d3. `[verified: run]`

## Pin 6, the measured cost of the leaf swap

`tokens.css:746` states the separation rule in **CIE76**; both metrics are given so
nobody compares a ΔE00 number against a CIE76 floor.

| branch | container | shipped leaf | ΔE76 | proposed leaf | ΔE76 | |
|---|---|---|---|---|---|---|
| violet | `#5b45b5` | `#775dd1` | 9.93 | **`#6b52c4`** | **5.47** | changes |
| teal | `#2f7f78` | `#3d9d94` | 11.58 | `#3d9d94` | 11.58 | identical |
| amber | `#b8843a` | `#d59e53` | 9.94 | **`#c99447`** | **6.14** | changes |
| rose | `#8a4a63` | `#a85c78` | 9.72 | `#a85c78` | 9.72 | identical |
| lime | `#6f8a3f` | `#8cb253` | 17.02 | `#8cb253` | 17.02 | identical |

**The whole cost is container-vs-leaf separation across a 1px seam.** Re-run over
the 627-surface audit through the real `paintLabel`: worst name **4.21:1**, worst
size **3.37:1**, worst quiet **3.08:1** — **identical before and after**, because all
three worst cases are Kind fills. `contrastText` flips ink on none of the five. The
role-colour firewall is safe and violet actually moves *away* from `--accent`
(ΔE76 9.59 → 13.54). Per-tile legibility improves on violet and falls slightly on
amber, both comfortably clear. `[verified: run 2026-08-18]`

## Pin 16, the honest form

`node.silent = 0` at every viewport — the fit loop's promise holds. The tiles the
doc points at are **folds**, and `labelModeForKind` (`views/treemap.ts:246`) turns
`'rot-name'` into `'none'` for every non-`'node'` kind. The measured cost of that
veto at real viewports is **0 tiles at the narrow viewport and 2 at 1600x1000** — but one of
them is an **85 x 95px rectangle carrying 48.9 GB and saying nothing**, which is the
most defensible instance of the pin.

⚠️ **DO NOT REBUILD FOLD INFLATION.** It has been built and refused twice (ruling
18): a fold can only grow by taking a drawn tile's bytes, so it either inflates —
breaking *area IS the bytes* — or mislabels; guarded against both it fires zero
times. The change here is the veto and nothing else.

---

## The rig

- Build: `npm run build -w packages/app`. `dev.mjs` does not forward argv, so CDP
  needs a direct spawn: `npx electron packages/app/dist/main/index.cjs --remote-debugging-port=9222`.
- `DRIVESHARK_MOCK=1` gives a deterministic 198,842-node snapshot with no disk read.
  Without it the real volume scans in ~24 s (7,682,519 nodes, FDA denied).
- ⚠️ **Gotcha 16 is live and cost this pass two captures**: an occluded window
  throttles rAF and the screenshot is a stale frame. Foreground the window
  (`osascript … set frontmost`) and force three frames before the real capture.
- ⚠️ **Synthetic `Input.dispatchMouseEvent` perturbed the app** — prefer
  `Runtime.evaluate` with `element.click()`. Electron does **not** implement
  `Browser.getWindowForTarget`; resize with AppleScript.
- The mock renders in headless Chrome: `--headless --allow-file-access-from-files
  --virtual-time-budget=8000 --window-size=1760,1600`; the target block crops at
  `sips -c 1000 1600 --cropOffset 448 64`.

## Five comment drifts found in passing — fix them where you are already editing

1. `tokens.css:1817-1818, 1854-1855` say the shallow radius covers "depth 1–2";
   `rects.ts:86` gives it to `depth <= 1`.
2. `main/index.ts:86` says `--traffic-light-inset` "IS 78". It is **92**.
3. `components.css:1166` quotes `height: var(--toolbar-h)` — a deleted token.
4. `tokens.css:1921` says "Nothing compares them today" of `--tm-label-size` vs
   `LABEL_NAME_PX`; `renderer-treemap.test.ts:2114` now does.
5. `tokens.css:2661` declares `--titlebar-control-h` with **zero readers**.

---

## Status at close — 2026-08-18

**23 commits. Gate: `[verified: run 2026-08-18 — 1859 vitest across 39 files, 85
swift, both typecheck legs clean]`, on a quiet tree.** `packages/engine`,
`packages/scanner` and `packages/cli` are byte-identical to the pre-pass baseline
by zero-diff check.

**Launch QA ran** — on the real startup volume, at defaults, prefs reset
`[verified: launching 2026-08-18 — 7,688,797 nodes, FDA denied, window 1512x949,
map box 1176x776]` — **and came back with one finding, which this pass had
introduced**: the hidden-space tile drew `34.9 GB` and `Grant access` and no name.
Fixed at the painter (`ccfd6d7`), with gate assertion 3's missing half written as
the test, and re-verified on the volume. On this branch launch QA has still never
come back empty.

### Corrections to THIS document, made by the agents it briefed

⚠️ Read them as the pattern rather than as errata — the brief said of itself that
it was the best available account and not evidence, and that turned out to be the
operative sentence.

1. **The chrome arithmetic is −336, not −337** (`box-sizing: border-box` puts the
   rail's border inside `--inspector-w`), and the window that yields exactly
   1600x1000 is **1936x1171**, not 1937.
2. **The FDA band's 37px is conditional** (`fdaShortfall`) and content-driven —
   41px at a 980-wide window. ⚠️ And "unconditional" is narrower than ruling 12
   makes it sound: the band is **session-dismissible**.
3. **The rot-name threshold 88 → 70 is NOT a provable no-op.** The
   `MEANING_FLOOR` argument holds for `'node'` tiles and **fails for folds**,
   which `SLIVER_MIN_PX` exempts; 18 drawn folds sit in that band. Refused on
   scope instead.
4. **The veto's cost was ~100x the figure quoted here** — 221 folds over 40px
   across 220 map boxes, not 0–2.
5. **"The geometric gate never fires" is FALSE.** Leaf tiles 48.0–49.1px tall take
   `'name-size'` and have no room for the third row (floor 50, threshold 48).
   Twelve in a 406-box sweep, **none at any named viewport**.
6. **The rail's emptiness was worse than stated** — not "2 rows where the mock
   shows 6" but **zero rows on 69.7–78.9% of pointable tiles, median 0**. The
   denominators here counted `cells[0]`, which `pointerCell()` excludes.
7. **The FDA band has no filled button** and the result view has none at all — this
   document said it held the view's one primary.
8. **The bin's buttons were disabled, not enabled**, while empty.
9. **The hidden tile's cause line needs 156.45px**, not ~171.
10. **`CellWire` already carried `closedCount`, `closedLargestBytes` and `isDir`** —
    the deferred wire item had landed.
11. ⚠️ **A commit hash quoted in a handoff message did not exist.** Read it back
    from `git log` before sending it.

### Open, and recorded rather than hidden

- **`CellWire.closedCount` is not the tile's own child count** — `docs/tasks.md`
  item 19. An engine change, and the engine was a sentinel.
- **A keyboard-only user cannot make a closed tile the subject** — `descend`
  requires `hasChildren`. A new mouse/keyboard asymmetry, not a regression.
- **The synthetic `'name-size'` → `'rot-name'` demotion**, declined by the fix
  agent as a design decision and left for a product call: measured, it would
  rescue **36 of 74 silenced hidden tiles (49%) and 124 of 128 folds (97%)**, at
  the cost of reversing `labelModeForKind`'s stated "a veto, never a promotion"
  rule and demoting a 15px headline to a quiet 11px sideways line.
- **Pin 20's inset card** and **pin 5's `100% of disk`** — refused with
  measurements, in the pass section of `AGENTS.md`.
