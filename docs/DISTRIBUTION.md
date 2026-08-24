# DriveShark — distribution protocol

Canonical policy for how this project is published, **and the ship checklist**.
Identity constants live in [`AGENTS.md`](../AGENTS.md); the build configuration
that implements all of this is `packages/app/electron-builder.yml` and
`packages/app/build/entitlements.mac.plist`, both of which carry their traps in
comments rather than here.

Same model as Cast Gorilla: **MIT source on public GitHub, paid notarized DMG on
Gumroad only.** DriveShark has no GPL engine (the scanner is original Swift), so
the grant is MIT, not BooksyBear's GPL-3.0-only.

The scanner walks the buyer's disk. Public source is how that stays inspectable.

## Model

| What | Where | Cost |
|---|---|---|
| Source (scanner, engine, CLI, app) | Public GitHub, **MIT** | Free |
| Official macOS DMG (Developer ID signed, notarized, stapled) | **Gumroad only** | Paid |
| Self-build from source | Your machine | Free (you supply signing) |

Pay once, own forever. No subscription, no accounts, no cloud, and nothing to
phone home about — the app reads a disk and draws it.

Sale terms for the paid build are [`EULA.md`](EULA.md), and that file is the
copy of record: paste it into the Gumroad listing rather than writing a second
version there that can drift.

Intended public repo:

```
https://github.com/jayintheday/driveshark
```

Product page (not created yet):

```
YOUR_GUMROAD_PRODUCT_URL
```

Gumroad product ID `YOUR_GUMROAD_PRODUCT_ID`. Do not upload a DMG until those
placeholders are a real product. When they exist, record them here.

## Hard rules

1. **Never** attach DMGs, `.app` zips, or any binary to a GitHub Release.
2. **Never** publish artefacts through public CI, a public CDN, or any channel
   that undercuts Gumroad. Source is public; **binaries** are not.
3. **Allowed:** `git tag vX.Y.Z` for source milestones. Tags may have **zero**
   release assets. Prefer a bare tag over a GitHub "Release" UI entry, on the
   grounds that the UI exists to have files uploaded to it.
4. `packages/app/electron-builder.yml` sets `publish: null`, so an accidental
   `electron-builder --publish` or a stray token cannot target GitHub.
5. **Notary and Apple credentials stay in the local keychain profile
   `driveshark`** (team `29UYFH4USR`). Never commit Apple IDs, app-specific
   passwords, or API keys, and delete any plaintext password file the moment it
   has served its purpose. Check the profile without submitting anything:
   ```bash
   xcrun notarytool history --keychain-profile driveshark
   ```
6. **Never commit real volume names, absolute paths, or capacities tied to a
   person's disk** — in documents, commit messages, test fixtures, or issues.
   **Characteristics only**: volume count, rough capacity band, filesystem, node
   count order of magnitude, whether Full Disk Access was granted. A scan
   result is a map of somebody's life. Anything specific goes in a gitignored
   `NOTES.local.md`, and `*.dsks` is gitignored for the same reason.

## Before the first ship, once

**Store the notary credentials.** They live in the local keychain profile
`driveshark` and nowhere else — never in this repo, never in an environment file
that gets committed:

```bash
xcrun notarytool store-credentials driveshark \
  --key ~/.appstoreconnect/private_keys/AuthKey_XXXXXXXXXX.p8 \
  --key-id XXXXXXXXXX --issuer <issuer-uuid>
```

That is an **App Store Connect API key**, not an app-specific password. All three
values come from App Store Connect → Users and Access → Integrations → App Store
Connect API → **Team Keys** (Access: Developer or higher). The `.p8` downloads
exactly once, at creation; the Issuer ID is the UUID at the top of that page.

⚠️ **App-specific passwords are no longer used, and the switch was not
optional.** Every one on this account was revoked on 2026-08-23, which broke
notarization in six apps at once — silently in this one, because electron-builder
logs `skipped macOS notarization` and still exits 0. An API key is a separate
credential class that a password revocation does not touch, and it does not expire.

⚠️ **Do not use `xcrun notarytool history` as a health check.** It has returned
`No Keychain password item found` for profiles that demonstrably work, on this
machine, minutes after a successful notarization. A real submit is the only proof.

The old warning that "the Apple ID that works is not the git-committer address" is
now moot: an API key authenticates a team, not a person, so no Apple ID is involved.

**The real app icon — DONE, 2026-08-21.** This was a release precondition and
it is met. `packages/app/build/icon.icns` is the DriveShark mascot composited
onto the brand-gradient rounded-square tile (violet `#8B6FF0` to teal
`#4FD1C5`, the accent gradient), exported at all ten sizes from 16px to 1024px.
It is a committed artefact: no script regenerates it, and new art replaces the
file wholesale.

⚠️ **The retired geometric placeholder must never ship** — the charcoal tile
with the cyan sunburst, sha256
`b9f6e60599e7c26463b99c1180638101b59302e425e987d33af0fd6595bf6c7a`. The
`ship-gumroad` skill gates on that digest against the icon inside the shipped
bundle and refuses the upload on a match. The icon is the first thing a buyer
sees, in the DMG window.

## Ship checklist (maintainer)

⚠️ **Every step below has been run, once: v0.1.0 was signed, notarized
(Accepted), stapled and Gatekeeper-verified** (AGENTS.md Status,
`docs/handoff.md`). The sequence is no longer inherited — it is observed. That
does **not** make it a formality: **every rebuild re-earns its gates.** A build
signs, notarizes and staples nothing by inheritance, both fail-open stages still
fail open, and the greps in step 3 and the verification set in step 5 are run
again in full for every artefact that goes to a customer.

1. **Vendor the scanner.**
   ```bash
   bash scripts/vendor-scanner.sh
   ```
   Runs `build-scanner.sh --verify`, refuses any stray file in
   `vendor/scanner/arm64/` (the whole directory is copied into the app, and a
   stray Mach-O would be unsigned and fail notarization), re-reads
   `Protocol.swift` and the binary's own `version` output to prove they agree,
   and prints exactly what is about to be bundled. Add `--build` to compile
   first. `[verified: run]`

   A stale scanner is not a crash. It is **wrong numbers on a chart an hour
   later**, which is indistinguishable from an accounting bug in the one product
   whose whole claim is honest accounting.

2. **Build the DMG.**
   ```bash
   cd packages/app
   CSC_NAME="Intheday Ltd (29UYFH4USR)" APPLE_KEYCHAIN_PROFILE=driveshark \
     npm run dist:dmg 2>&1 | tee /tmp/driveshark-build.log
   ```
   ⚠️ **`CSC_NAME` is how the signing identity reaches the build.**
   `electron-builder.yml` deliberately commits no `identity:` key, so an
   official build that forgets this variable signs with whatever Developer ID
   electron-builder auto-discovers — or, on a machine with none, produces an
   unsigned bundle and a `skipped macOS notarization` WARN. Contributors who
   are not producing an official build leave it unset, and set
   `CSC_IDENTITY_AUTO_DISCOVERY=false` if they have no certificate at all.

   ⚠️ **`npm run dist` builds NO DMG** — it is `electron-builder --dir`, the
   unpacked `.app` alone. `dist:dmg` is the one that produces the disk image.
   BooksyBear's packaging brief had this wrong in its verify step.

3. **Grep the build log. Three greps, and they are the whole point of this
   step.** Two of the build's stages **fail open** — they print a line at WARN
   and carry on, producing an artefact that looks finished and is not:

   | Expect | In the log | What it means if wrong |
   |---|---|---|
   | 0 occurrences | `skipped macOS notarization` | no credentials were found; Gatekeeper will refuse the app on a clean Mac |
   | 0 occurrences | `file source doesn't exist` | the scanner is missing; the app fails on the customer's first scan |
   | 1 occurrence | `notarization successful` | — |

   **The build exits 0 either way.** The exit code will not tell you.

   ```bash
   grep -c "skipped macOS notarization" /tmp/driveshark-build.log   # want 0
   grep -c "file source doesn't exist"  /tmp/driveshark-build.log   # want 0
   grep -c "notarization successful"    /tmp/driveshark-build.log   # want 1
   ```

4. **Sign the DMG, then notarize it, then staple it. In that order.**

   electron-builder signs the `.app`, **not the DMG around it**. Straight out of
   the build BooksyBear's DMG reported `code object is not signed at all` and
   `spctl` rejected it with `source=no usable signature`. This pass is required,
   not optional:

   ```bash
   DMG="release/DriveShark-$(node -p "require('./package.json').version")-arm64.dmg"
   codesign --sign "Developer ID Application: Intheday Ltd (29UYFH4USR)" --timestamp --force "$DMG"
   xcrun notarytool submit "$DMG" --keychain-profile driveshark --wait
   xcrun stapler staple "$DMG"
   ```

   ⚠️ **The order is load-bearing. Signing invalidates an existing ticket**, so
   a sequence that signs after stapling produces a file that passes every local
   check and fails on a clean Mac. Sign first, notarize what was signed, staple
   last.

   ⚠️ **The identity has two spellings and the tools disagree.** Raw `codesign`
   takes the **prefixed** form above; `CSC_NAME` takes the **bare** qualifier
   `Intheday Ltd (29UYFH4USR)` and throws
   `Please remove prefix "Developer ID Application:"` if given the other. Each
   fails unhelpfully on the other's form.

   ⚠️ If notarization returns `HTTP 403 - A required agreement is missing or has
   expired` while the certificate is still valid: certificate validity says
   nothing about **account** validity, and agreements are per-team. Accept it in
   the developer portal with the team switcher set to Intheday Ltd.

5. **Verify the artefact.** Notarization is Apple's opinion of the bytes; none
   of it is evidence that the app runs.

   ```bash
   codesign -dvv "$DMG"                                    # the disk image
   codesign -dvv release/mac-arm64/DriveShark.app          # the app
   codesign -dvv release/mac-arm64/DriveShark.app/Contents/Resources/scanner/driveshark-scan
   codesign --verify --deep --strict release/mac-arm64/DriveShark.app
   spctl -a -t open --context context:primary-signature "$DMG"
   xcrun stapler validate "$DMG"
   ```

   Expect `Authority=Developer ID Application: Intheday Ltd (29UYFH4USR)` and
   `TeamIdentifier=29UYFH4USR` on all three, and `source=Notarized Developer ID`
   from `spctl`.

   **The sidecar is checked separately and deliberately.** `driveshark-scan` is
   a loose Mach-O dropped into Resources by `extraResources`, and electron-builder
   does **not** walk and re-sign loose files the way it does a nested `.app`
   bundle — `mac.binaries` in `electron-builder.yml` is what signs it. An
   unsigned nested Mach-O fails notarization outright, so a missing signature
   here is the likeliest cause of a rejected submission.

   ⚠️ `-dvv` needs **two** v's. At `-dv` the Authority lines are not printed at
   all, which reads exactly like an unsigned binary when it is merely
   under-verbose.

   ⚠️ `spctl` and `stapler validate` both fall back to an **online** ticket
   lookup, so a pass proves *notarized*, not necessarily *stapled*. Only a
   machine with networking off settles that.

6. **Simulate what a downloader gets.** A locally-built DMG carries **no
   quarantine bit**, so opening it on the build machine does not exercise
   Gatekeeper at all:

   ```bash
   xattr -w com.apple.quarantine "0081;00000000;Safari;" "$DMG"
   xattr -p com.apple.quarantine "$DMG"
   ```

   Then open it, drag the app to `/Applications`, and launch it **from there** —
   not from the mounted image, and not from `release/`.

7. **Test permissions against the packaged, signed app only, with development
   grants revoked.**

   TCC keys its grants to the **bundle identity plus the signature**, so an
   unsigned development build and the shipped app are different subjects to it.
   A Full Disk Access grant given to a `npm run dev` Electron cannot tell you
   anything about what a customer sees.

   ```bash
   tccutil reset SystemPolicyAllFiles co.driveshark.app
   ```

   Then exercise: first launch with no grants, a volume scan without Full Disk
   Access, the Desktop / Documents / Downloads / removable-volume prompts (each
   fires **independently** of Full Disk Access), and a scan after granting.

   ⚠️ **A missing folder usage string is not a missing prompt — it is a silent
   `EPERM`,** and this app renders unreadable bytes as `hidden space`. The
   symptom is therefore a large, plausible, entirely wrong arc rather than an
   error: a number that looks measured and was not. All four strings are in
   `electron-builder.yml`'s `extendInfo` and pinned by
   `packages/app/test/app-paths.test.ts`.

8. **Verify on a clean Mac before it goes to a customer.** A rebuild inherits
   none of the previous build's hardware evidence.

9. **Upload to Gumroad** as a new file version on the existing product, only
   after `YOUR_GUMROAD_PRODUCT_ID` is real. Keep exactly one file on the
   product. Tag `v$V` with **zero** GitHub Release assets.

## Customer updates

Until an in-app updater exists (explicitly deferred):

- Upload each new DMG as a **new file version** on the same Gumroad product.
- Buyers re-download from their Gumroad library.
- Optionally email customers that a new version is available.

Do **not** wire `electron-updater` to a public GitHub Releases feed.

## Trademark

**DriveShark** — the name and the app icon — identifies the official product.
The MIT license grants rights to the *software*; it does **not** grant rights to
ship a third-party build as DriveShark.

## Build from source (free)

See the root `README.md`. An unsigned local `.app` is fine for hacking; it is
not a substitute for the Gumroad DMG on a clean Mac.

## Landing page (other repo)

Official marketing CTA must link **Gumroad**, not GitHub Releases, once the
product exists. Landing-page copy is owned in `driveshark-landing`.

## What ships inside the DMG

The app bundles its own scanner at `Contents/Resources/scanner/driveshark-scan`,
which is the second entry in the binary resolution order
([`scanner-contract.md`](scanner-contract.md)). There is no PATH fallback, so a
DMG whose scanner did not make it into the bundle fails loudly on first scan
rather than silently working on the machine of everyone who could have caught
it. Step 3's second grep is the earlier warning for the same fault.

The layout, from an unsigned `npm run dist` on 2026-08-16 `[verified: run]`:

```
release/mac-arm64/DriveShark.app/Contents/
├── Info.plist                       co.driveshark.app · 14.0.0 · utilities
├── MacOS/DriveShark
├── Frameworks/                      Electron 43.4.0
└── Resources/
    ├── app.asar                     dist/{main,preload,renderer} + @driveshark/engine
    ├── icon.icns                    the app icon (mascot art), all ten sizes
    └── scanner/driveshark-scan      arm64 Mach-O, mode 755, byte-identical to vendor/
```

`vendor/scanner/arm64/.gitkeep` does **not** reach the bundle; electron-builder's
copy filters it. `Resources/scanner/` holds the executable alone.

## What has not been proven

Kept honest and deliberately short. Everything here is a claim this project has
**not** yet paid for, and each is a step somebody will be tempted to assume:

- **Signing, notarization and stapling are proven at v0.1.0 and nowhere else.**
  The steps above are observed rather than inherited, but each is proven for
  **that one artefact**: every rebuild re-earns its gates, and a step that
  passed in August proves nothing about the DMG you are about to hand someone.
- **The packaged app has never been launched**, so no scan has ever run through
  the bundled scanner via `process.resourcesPath`. The path is asserted by test
  and verified present in the bundle; neither is a launch.
- **No TCC prompt has been seen.** Full Disk Access and the four folder prompts
  are untested against a signed bundle.
