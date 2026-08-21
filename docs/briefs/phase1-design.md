# Brief: Phase 1-D — design system: token cascade, fonts, styles test, design.md

**Agent scope (exclusive):** `packages/app/src/renderer/styles/**`, `packages/app/src/renderer/assets/fonts/**`, `packages/app/test/renderer-styles.test.ts`, `docs/design.md`. Nothing else — a concurrent shell agent owns the rest of packages/app (including index.html; it links `./styles/index.css` for you). **No `npm install`.**
**Commits:** `git commit -- packages/app/src/renderer/styles packages/app/src/renderer/assets/fonts packages/app/test/renderer-styles.test.ts docs/design.md`, gate green first (`npx tsc -b && npx vitest run` — the app-typecheck leg belongs to the shell agent; don't block on it).

## Read first
1. `packages/app/src/renderer/styles/` in github.com/jayintheday/booksybear — all five files. This is your source material: **port group for group and comment for comment where a group transfers — the comments are the transferred knowledge.** Enumerate divergences at the top of tokens.css like BooksyBear does.
2. `packages/app/test/renderer-styles.test.ts` in the same repo — the enforcement test to port (strip comments before scanning; fail loudly if the parser finds nothing).
3. `../castgorilla/packages/app/src/renderer/styles/fonts.css` + its `assets/fonts/` — Fredoka, Geist, Space Mono woff2 (all OFL) to copy into this repo.
4. The internal design-language notes, §3 + §6 — the house DNA and Cast Gorilla's warm-native reference.
5. `docs/design.md` skeleton (Phase 0) — you complete it.

## The settled identity (do not relitigate; argue it in comments)
Dark-only, warm charcoal, lagoon-cyan accent. Light pairs defined day-one behind `:root[data-theme='light']` which NOTHING sets (deliberately not `@media (prefers-color-scheme)`).

## Deliverables

### 1. `styles/index.css`
The 5-file cascade entry with the import-order-is-a-cascade-decision header: `fonts → tokens → base → components`.

### 2. `styles/tokens.css` — the whole system. Exact values (yours to extend, not change):
```css
/* surfaces — warm charcoal, never neutral grey, never pure black */
--surface-0:#1a1714; --surface-1:#201d18; --surface-2:#262219; --surface-3:#2c2820;
--surface-chrome:#23201b;
--surface-chart:#16130f;        /* the chart well: one step UNDER surface-0 — the sunburst is
                                   the luminous object and gets the darkest ground in the app */
--surface-inspector:#1d1a15;  --surface-collector:#211e19;
/* hairlines: cream, three strengths */  rgb(240 235 225 / 0.06 / 0.075 / 0.11)
/* text: 5-step cream ramp */  #f3efe7 #e8e2d6 #c9c2b4 #9c958a #6e675c
/* accent — lagoon cyan. EXACTLY three jobs: selection/cursor, primary action,
   live/in-progress. A fourth job is a bug. */
--accent:#3da8c9; --accent-hover:#55bcd8; --accent-active:#338fa8;
--accent-soft:rgb(61 168 201 / 0.13); --accent-line:rgb(61 168 201 / 0.22);
--accent-text:#6fc7e0; --text-on-accent:#0d1418;
--focus:#f7eedd;   /* CREAM — focus is not one of the accent's jobs; outline 2px offset 2px */
/* status */ --ok:#5fbf6a; --warn:#eab04c; --error:#ef5b52; --destructive:#b0574c; /* label colour only, never a fill */
/* data-viz — a SEPARATE system; never confusable with the accent */
--dv-hue-start:152; --dv-hue-sweep:330;   /* stops short of closing: the 12-o'clock seam stays legible */
--dv-sat-inner:46%; --dv-sat-outer:34%; --dv-light-inner:44%; --dv-light-outer:62%;
--dv-stroke:rgb(22 19 15 / 0.55); --dv-stroke-w:1px;
--dv-veil:rgb(22 19 15 / 0.42); --dv-lift:rgb(255 255 255 / 0.10); --dv-lift-edge:var(--accent);
--dv-smaller:#4a453c; --dv-hidden:#b0574c;  /* borrows destructive oxblood DELIBERATELY:
    hidden space means "this app could not do its job here" — not an error, not a warning */
--dv-free:#35302a; --dv-backdrop:var(--surface-chart); --dv-dot:8px;
/* motion — no springs anywhere */
--dur-fast:110ms; --dur-med:180ms; --dur-slow:260ms; --dur-cover:420ms;
--dur-reroot:350ms;   /* measured target from the research, tuned side-by-side at M5 */
--ease:cubic-bezier(0.4,0,0.2,1); --ease-out:cubic-bezier(0.16,1,0.3,1);
/* layout metrics (some read by JS via getComputedStyle — that is why they live here) */
--window-min-w:980px; --window-min-h:720px; --row-volume-h:72px; --inspector-w:380px;
--collector-h:88px; --crumbs-h:40px; --inspector-row-h:26px;
--chart-inner-r:74px; --chart-ring-w:34px; --chart-rings:7; --chart-min-sweep:0.6;
```
Plus: type scale 10/11/12/13(base)/14/16/21/26/34/44, `--tracking-caps:0.13em`, radii (sm 6 · control 9 · md 11 · lg 12 · pill 999 — Cast Gorilla's tight utility scale, not BooksyBear's), shadows with `--ring-inset` hairline highlight (black shadows are invisible on near-black), z-index ladder as tokens, icon-badge tint at the house 12–14%. Full `:root[data-theme='light']` pair block (accent goes DARKER on light per the suite's dark-CTA rule; set by nothing today). The governing header rule verbatim: **a raw colour, length, duration or shadow literal in base.css or components.css is a bug** — plus the two stated exemptions (any inline data-URI chevron; hairline-scale 1/2/3px geometry).

### 3. `styles/fonts.css` + `assets/fonts/*.woff2`
Copy Fredoka (variable 400–700), Geist (variable 400–700), Space Mono (400+700) woff2 from castgorilla; @font-face with the offline-first rationale comment (strict CSP, no network fonts, no fallback flash). Roles: `--font-display:Fredoka` (deliberately SMALL role: refusal headlines, settings, about, empty states — forcing a display face onto the chart would be the mistake); `--font-ui:Geist` (everything); `--font-num:"Space Mono"` (every byte count, percentage, item count, date, the sunburst centre label — one voice for one kind of fact). `font-variant-numeric: tabular-nums` on all numeric classes (the inspector re-renders under a moving cursor; proportional digits jitter).

### 4. `styles/base.css`
Reset; `color-scheme: dark`; body on `--surface-0` with `--font-ui`; focus-visible rule (cream, 2px, offset 2px — offset is load-bearing: on an accent fill the ring would measure ~2.7:1); drag-region helpers for hiddenInset; `user-select:none` with a copyable allowlist class; scrollbar styling; the blanket `prefers-reduced-motion` switch with the one documented `!important` — plus a comment that the rAF path needs `lib/motion.ts` (CSS cannot reach it); `@media (prefers-contrast: more)` block raising `--dv-stroke` opacity, `--dv-lift`, and the saturation floor.

### 5. `styles/components.css`
Numbered sections in the app's reading order (picker → scan row → result shell → chart well → inspector → breadcrumb → collector → menus/sheets → settings/about → feedback). For Phase 1, style what exists: window chrome, the provisional picker (volume rows: `--row-volume-h`, used/free bar with free in `--accent-text`, in-row scanning state via `[data-state="scanning"]` + `--progress` custom property fill, Cancel button), the three button tiers (primary = accent fill + `--text-on-accent`, at most one per view — with the documented picker exception: every volume row's Scan button is primary because rows are peers and quieting some would rank the user's disks; secondary = border; quiet = hover wash; identical geometry by construction: fixed `--control-h`, transparent 1px border on every tier), result-screen shell (chart well on `--surface-chart`, inspector rail at `--inspector-w`, collector strip at `--collector-h`). Later views add sections here in their own phases.

### 6. `test/renderer-styles.test.ts`
Port BooksyBear's: strip comments; assert zero raw colour/length/duration/shadow literals outside tokens.css (with the two exemptions); assert z-index only from tokens; **fail loudly if zero declarations were scanned** (a parser that finds nothing must not pass).

### 7. `docs/design.md` — complete it
Fill the Phase 0 skeleton: the accent argument (why lagoon cyan, why not a sibling app's "Deep Ocean" vocabulary, the three jobs + picker exception), the dv-namespace rationale (positional hue is data, accent is state; sweep 330 reasoning; accent hue falls inside the ramp traversal and that is acceptable ONLY because no chart segment ever takes the accent as fill — record so nobody "fixes" it), the two-greys rule (`--dv-smaller` arcs are real hoverable nodes; `--dv-backdrop` is inert floor), typography voices, motion rules (hover highlight is a repaint not a crossfade; inspector text NEVER animates — research: it must track the cursor instantly), copy voice (calm, sentence case, no emoji, no jokes in-app; suite rule: kawaii lives in the brand, the product surface stays quiet), the v2 search/filter boundary note.

## Done means
Root gate green including your styles test; every value above transcribed exactly; the cascade renders (coordinate nothing — the shell agent links index.css; if the app isn't runnable yet that's fine, your test is the proof); committed pathspec-limited; report contrast measurements you verified and anything ambiguous.
