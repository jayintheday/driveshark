# Brief: Phase 4-X — settings, the FDA panel, About, and the accessibility finish

**Agent scope (exclusive):** `packages/app/src/renderer/views/{settings,about}.ts` (new), `renderer/lib/keymap.ts` (extend), `renderer/lib/fda-copy.ts` (new), `packages/app/test/renderer-keymap.test.ts` (extend), `test/renderer-fda-copy.test.ts` (new), `docs/accessibility.md` (keep truthful as you go). A packaging agent is concurrently in `packages/app/build` + `electron-builder.yml` + `scripts/`; engine and scanner agents may also be active in their own packages — never touch their files, the frozen five, index.html, styles, other views, or main-process files (propose wiring diffs instead). No npm install. Named-file pathspec commits, forward only, never `--amend` (Gotchas 1 and 5).

## Read first
`docs/accessibility.md` (as just amended: the five-link Escape chain, the modal precedents), `docs/design.md` (single-preference minimalism; the paid incumbent's entire General tab is one checkbox — that is the bar), the shipped `views/{preview,confirm,context-menu,inspector,picker}.ts` for the established idioms (factory shape, focus traps, portalling, `.sr-only`), `lib/keymap.ts` + its test, `shared/ipc.ts` (prefs:get/set, fda:status, fda:openSettings, app:about — all real), the internal research's screenshot of the incumbent's Full Disk Access settings panel (the FDA panel pattern being adapted — two-step grant flow), and `AGENTS.md` Status for what is known-open.

## Deliverables

### 1. `views/settings.ts` (⌘, — currently a stubbed extras entry)
A small sheet (reuse the confirm sheet's modal idioms: aria-modal, focus trap, Escape closes — and per the Escape chain it closes BEFORE preview). Contents, deliberately minimal:
- **The one preference**: "Show hidden space in the wheel" — NO. Wrong. Do not invent preferences. The single v1 preference is `expandSmaller`? Also no — that is ruled a non-preference (CLI/AX only). **v1 ships with ZERO behavioral checkboxes**: the settings surface exists to host the Full Disk Access panel and nothing else. If that feels thin, good — the incumbent's restraint is the aspirational bar, and every option added is one it decided not to ship. State this in a comment.
- **The FDA panel** (the teardown's two-step pattern, adapted): a sentence tying missing access to the `hidden space` number the user has already seen ("Some folders could not be read without Full Disk Access. Their size appears as hidden space."), current status from `fda:status` (granted/denied + probedAt, honestly worded — "measured when a scan last ran"), a Step 1 button → `fda:openSettings` (opens the Privacy pane), Step 2 text explaining the toggle + that DriveShark must be quit and reopened for the grant to take effect (TCC truth), and the reminder that scanning works without it — the app never demands.
- `lib/fda-copy.ts`: the sentences, exhaustive over the FdaStatus states, vocabulary-tested like the other copy libs (no "error occurred", no jargon, sentence case, zero emoji, full stops).

### 2. `views/about.ts`
The result of `app:about` rendered in the quiet house voice: wordmark text "DriveShark" in the display face class, version (already in titlebar — repeat here with Electron/Chromium versions from AboutInfo), the clean-room notice ("Behaviour informed by observing disk utilities; no code or assets from any"), non-affiliation, and the three OFL font attributions (Fredoka, Geist, Space Mono — the licenses ship in assets/fonts; name them). Reachable from the menu/keymap later; for now export the factory and propose the wiring. No mascot in-app (suite rule).

### 3. `lib/keymap.ts` — formalize what Phase 3 did locally
Extend `KeyContext` with `menuOpen` and `sheetOpen` (and now `settingsOpen`); `mapKey` resolves Escape as **menu → sheet → settings → preview → up a level → picker**. The modal surfaces still swallow their own Escape first (that stays — defense in depth); the map simply stops being ignorant of them, so the test can state the whole chain in one table. Add `⌘,` → open-settings as a real mapping. Extend the keymap test's table accordingly.

### 4. The accessibility finish — an audit with teeth, not a pass
Sweep every shipped view against `docs/accessibility.md` and fix ONLY within your scope; everything out of scope goes in the report as file+line+what+why:
- roles/labels/level attrs present and honest; every interactive element reachable by keyboard; focus order sane on both screens
- the two-live-region reality (announcer + `#picker-status role=status`) documented and safe
- `prefers-contrast: more` and `prefers-reduced-motion` actually reachable where they claim to be
- AX labels use the spoken byte forms where visible text is compact
- known-open items you should VERIFY the status of and report (not fix): focusArc synthetic-node highlight gap; per-arc AX divergence note still accurate; the VoiceOver human-pass criterion (M7) remains a human pass — write the checklist for it in docs/accessibility.md (a numbered script a person follows with VoiceOver on: boot → pick → scan → sweep → keyboard-explore → stage → delete-confirm → outcome announcement).

## Done means
Gate green (four legs); factories exported; keymap table test states the full Escape chain; the VoiceOver script exists in docs/accessibility.md; report: proposed main.ts wiring diff for settings/about (do NOT apply), the out-of-scope a11y findings list, verified-vs-inferred marked.
