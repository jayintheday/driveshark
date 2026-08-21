# Brief: Phase 4-K — packaging: entitlements, builder config, the signed notarized stapled DMG

**Agent scope (exclusive):** `packages/app/build/**` (new), `packages/app/electron-builder.yml` (new), `packages/app/package.json` (the dist scripts only — change nothing else in it), `scripts/vendor-scanner.sh` (new; `build-scanner.sh` exists and stays — yours wraps it for release), `packages/app/test/app-paths.test.ts` (new), `docs/DISTRIBUTION.md` (complete the checklist skeleton). Other agents are concurrently in engine, scanner, and renderer-view files — never touch those trees, main/renderer source, the frozen five, or AGENTS.md. No npm install. Named-file pathspec commits, forward only, never `--amend` (Gotchas 1 and 5).

## Read first — this is institutional memory; port it, do not re-derive it
1. `packages/app/electron-builder.yml` in github.com/jayintheday/booksybear — comment-dense; every trap annotated.
2. `packages/app/build/entitlements.mac.plist` in the same repo — the every-key-justified format, the AMFI double-hyphen trap (content after `</plist>` only), the one-second codesign probe.
3. `docs/phase-5-findings.md` there — the full pipeline, the fail-open traps, the verification greps.
4. `../castgorilla/packages/app/electron-builder.yml` — the `mac.binaries` nested-Mach-O precedent (OUR case: a bare Swift executable, like their ffmpeg — BooksyBear's app-bundle payload note does NOT transfer).
5. `packages/app/test/app-paths.test.ts` there — packaging invariants as unit tests.
6. This repo's `AGENTS.md` (identity constants + distribution policy) and `docs/DISTRIBUTION.md`.

## Fixed facts (decided; do not relitigate)
appId `co.driveshark.app` · productName `DriveShark` · category `public.app-category.utilities` · `LSMinimumSystemVersion: 14.0.0` · arm64 only (dir + dmg) · `publish: null` · asar true · NO committed `identity:` key — official builds pass `CSC_NAME="Intheday Ltd (29UYFH4USR)"` in the environment (bare qualifier; raw codesign uses the `Developer ID Application:` prefix — the two tools disagree and both are right), contributors auto-discover their own certificate or set `CSC_IDENTITY_AUTO_DISCOVERY=false` for an unsigned local build · keychain profile `driveshark` (create-instructions in DISTRIBUTION.md via `xcrun notarytool store-credentials`; never commit credentials; the working Apple ID is not the git-committer address) · Gumroad only, never GitHub releases.

## Deliverables

### 1. `packages/app/build/entitlements.mac.plist`
Exactly two keys: `com.apple.security.cs.allow-jit`, `com.apple.security.cs.allow-unsigned-executable-memory` (Electron's documented requirements). Deliberately-absent section documents: NO `disable-library-validation` (our sidecar is OUR signature linking only system frameworks — record the symptom of needing it: instant SIGKILL, no log; do not pre-emptively widen), NO `app-sandbox` (ever — the product reads arbitrary paths; also record that this forecloses the App Store and why that is fine), NO `allow-dyld-environment-variables` (DRIVESHARK_SCANNER is an ordinary env var; `grep -rn "DYLD_"` returns nothing), NO `automation.apple-events` ("Open in Terminal" is `open -a Terminal`; the iTerm tradeoff recorded). The AMFI trap block goes AFTER `</plist>` with the one-second probe command. Header rule: every key names a concrete thing in THIS app.

### 2. `packages/app/electron-builder.yml`
Per the fixed facts, plus: `extraResources: [{from: ../../vendor/scanner/arm64, to: scanner}]`; **`mac.binaries: [Contents/Resources/scanner/driveshark-scan]`** (an unsigned nested Mach-O fails notarization outright); explicit `icon: build/icon.icns`; `extendInfo` with the four folder-usage strings (NSDesktopFolder/NSDocumentsFolder/NSDownloadsFolder/NSRemovableVolumes UsageDescription — TCC-protected independently of FDA; a missing string is a silent EPERM that masquerades as hidden space; write them in the calm house voice: "DriveShark measures what is using space in your Documents."). `hardenedRuntime: true`, `notarize: true`, entitlements + entitlementsInherit both the one plist. Keep BooksyBear's comment density — the comments are the transferred knowledge.

### 3. `packages/app/build/icon.icns` — a real placeholder
No mascot art exists yet (explicitly out of scope). Build a legible geometric placeholder: a dark charcoal (#16130f) rounded-square tile with a lagoon-cyan (#3da8c9) sunburst-wedge motif — generate a 1024px PNG programmatically (Python/zsh + sips are on this machine), then `sips` + `iconutil` through all ten sizes. It must be obviously non-final but not embarrassing; note in DISTRIBUTION.md that shipping replaces it with the mascot icon. A missing icon.icns must be a BUILD ERROR (that is why the yml names it explicitly).

### 4. `scripts/vendor-scanner.sh`
Release wrapper: runs `build-scanner.sh --verify` (hard-fails on its gate), then asserts the vendored binary's protocol/format versions match `Protocol.swift` (fresh, not cached), prints what will be bundled. `--universal` passthrough kept.

### 5. `package.json` dist scripts
`dist` (dir), `dist:dmg` (dmg) — with a comment that `dist` builds NO dmg. Both invoke nothing that publishes.

### 6. `packages/app/test/app-paths.test.ts`
Packaging invariants: yml `extraResources.to` ≡ `scanner-paths.ts`'s packaged dir constant; `mac.binaries` lists the scanner; appId/productName/category/minimum-version match the AGENTS.md constants (grep the yml); entitlements contain exactly the two keys and no banned ones; **the AMFI static guard** (no `--` inside any comment before `</plist>`); the four usage strings present and emoji-free; `publish: null` present. Fail loudly if the yml is missing.

### 7. `docs/DISTRIBUTION.md` — complete the ship checklist
The full sequence with the fail-open greps: `bash scripts/vendor-scanner.sh` → `cd packages/app && CSC_NAME="Intheday Ltd (29UYFH4USR)" APPLE_KEYCHAIN_PROFILE=driveshark npm run dist:dmg 2>&1 | tee /tmp/driveshark-build.log` → grep 0× "skipped macOS notarization" / 0× "file source doesn't exist" / 1× "notarization successful" → `codesign --sign "Developer ID Application: Intheday Ltd (29UYFH4USR)" --timestamp --force <dmg>` → `xcrun notarytool submit <dmg> --keychain-profile driveshark --wait` → `xcrun stapler staple <dmg>` (ORDER load-bearing: signing invalidates a ticket) → verification set: `codesign -dvv` (two v's) on app AND sidecar, `codesign --verify --deep --strict`, `spctl -a -t open --context context:primary-signature` caveat (online fallback proves notarized not stapled), the quarantine-xattr download simulation, and a packaged-app launch from /Applications. Plus the TCC rule: permissions testing only against the packaged signed app with dev grants revoked.

## What you may RUN
Build the icon, run `vendor-scanner.sh`, run `npm run dist` (the unsigned dir build) and verify the .app's structure (Resources/scanner present + executable, Info.plist strings). **Do NOT run `dist:dmg`, codesign with the real identity, or notarytool** — signing and notarization are the orchestrator's to drive with the user's keychain. Structure everything so that one command sequence in DISTRIBUTION.md is all that remains.

## Done means
Gate green (four legs — your test joins it); `npm run dist` produces `release/mac-arm64/DriveShark.app` with the scanner inside at the right path `[verified: run]`; report the .app's actual layout, any electron-builder warnings from the log verbatim, and everything you could not verify without signing.
