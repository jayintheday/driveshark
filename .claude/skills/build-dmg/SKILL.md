---
name: build-dmg
description: Build the official DriveShark DMG — vendor the Swift scanner, package with electron-builder, then sign, notarize and staple the disk image by hand. Use when the user says "build the DMG", "run the DMG pipeline", "make the release build", "prepare the 0.1.x release build", or before shipping a version bump. Gates the vendored sidecar before packaging, greps the two build stages that fail open, and verifies the finished artefact the way ship-gumroad will re-verify it.
---

# build-dmg

Build leg of a DriveShark release: takes a clean tree at version `$V` and
produces a **signed, notarized, stapled** `DriveShark-$V-arm64.dmg` in
`packages/app/release/`, verified to the standard the upload leg re-checks.

This is `docs/DISTRIBUTION.md` → Ship checklist **steps 1–5**, performed rather
than described. It is exactly the work `ship-gumroad` lists as out of scope:
`scripts/vendor-scanner.sh`, `npm run dist:dmg`, and the manual
`codesign` → `notarytool` → `stapler` pass.

**Out of scope**, deliberately:

- **Uploading anything.** The DMG goes to Gumroad through `ship-gumroad` and
  nowhere else. Never a GitHub Release asset, never public CI, never any CDN
  (`docs/DISTRIBUTION.md` hard rules 1–2).
- **Creating the Gumroad product.** The product does not exist yet; that is a
  human step, and `ship-gumroad` refuses to upload until it does.
- **Tagging or pushing.** `git tag v$V` and the push are the orchestrator's,
  after the upload (`ship-gumroad` step 5). This skill commits nothing.

## Constants

| | |
|---|---|
| Artifact | `packages/app/release/DriveShark-$V-arm64.dmg` |
| Version source | `packages/app/package.json` (single source of truth) |
| `CSC_NAME` | `Intheday Ltd (29UYFH4USR)` — **bare qualifier** |
| Raw `codesign` identity | `Developer ID Application: Intheday Ltd (29UYFH4USR)` — **prefixed** |
| Keychain profile | `driveshark` (team `29UYFH4USR`) |
| Build log | `/tmp/driveshark-build.log` |
| Retired placeholder icon digest | `b9f6e60599e7c26463b99c1180638101b59302e425e987d33af0fd6595bf6c7a` |
| Current icon digest (build/icon.icns) | `c61a8231f273ba0992cc878ca922574cb4e1d90c0b06f0c5a807a236dfb6f692` (updated 2026-08-23 — icon art refreshed with a drop shadow and sheen) |

⚠️ **The identity has two spellings and the tools disagree — the inversion is
the trap.** `CSC_NAME` takes the **bare** qualifier and throws
`Please remove prefix "Developer ID Application:"` if given the other
(`checkPrefix()` in `app-builder-lib/out/codeSign/macCodeSign.js`); raw
`codesign` takes the **prefixed** form and fails to find an identity without it.
Each fails unhelpfully on the other's form. It is a **substring qualifier**, not
a name: keep the team ID in it, because a bare `Intheday Ltd` resolves today and
would silently select another team's certificate if one were ever added to the
keychain. `[verified: source — packages/app/electron-builder.yml, AGENTS.md
identity constants]`

⚠️ **`npm run dist` builds NO DMG.** It is `electron-builder --dir` — the
unpacked `.app` in `release/mac-arm64/` and nothing else. `dist:dmg` is the one
that produces the disk image, and a checklist that says `dist` where it means
the DMG produces a release nobody can find. `[verified: source —
packages/app/package.json "//dist"]`

## Rules

- **If a gate fails, stop and report.** Do not build "anyway", do not sign an
  artefact whose preconditions failed, and do not offer to skip a step. Every
  gate here is cheap; the DMG is the most expensive place to discover any of it.
- **Every rebuild re-earns its gates.** v0.1.0 was signed, notarized and
  stapled — that is evidence about v0.1.0 and about nothing else. Both fail-open
  stages fail open again on every build, and the exit code will not tell you.
- **Never commit build output or the scanner binary.** `packages/app/release/`
  and `vendor/scanner/arm64/driveshark-scan` are gitignored build products
  (AGENTS.md, Committing). This skill does not `git add` or `git commit` at all.
- **Never print, echo or commit Apple credentials.** They live in the local
  keychain profile `driveshark` and nowhere else. `xcrun notarytool history
  --keychain-profile driveshark` checks the profile without submitting anything.
- Mark every claim you report the way AGENTS.md requires: `[verified: run]` for
  a command's output, `[inferred]` for anything reasoned. A build report is
  mostly numbers about an artefact, and a number looks equally true whether it
  was measured or assumed.

## Step 1 — Preconditions

Nothing below is a formality. Steps 2 and 3 are the only things standing between
a missing sidecar and a DMG that fails on the customer's first scan.

```bash
cd "$(git rev-parse --show-toplevel)"
git status --porcelain            # want: empty
V=$(node -p "require('./packages/app/package.json').version")
echo "version=$V"
```

**a. The tree is clean.** A DMG built from a dirty tree is an artefact no commit
describes. If `git status --porcelain` is not empty, stop and report what is
outstanding — committing it is the orchestrator's call, not this skill's.

**b. `$V` is the version you meant to ship.** `packages/app/package.json` is the
single source of truth; the root and every other package stay at `0.0.0`.
Confirm the number with the user before building — a bump made after the build
is the exact stale-artefact case `ship-gumroad` gate (d) exists to catch.

**c. The scanner is vendored, and this gate is the only net before the log
grep.**

```bash
bash scripts/vendor-scanner.sh          # add --build to compile it first
```

It refuses a missing or stale binary by default rather than quietly producing
one — **a release step must not be the thing that first compiles the scanner**,
because then nothing has ever run against the binary about to be sealed inside a
signed DMG. `[verified: source — scripts/vendor-scanner.sh]` What it asserts,
and each is a fault that presents as something other than a build failure:

| Assertion | Why it is there |
|---|---|
| `vendor/scanner/arm64/` holds nothing but the scanner and `.gitkeep` | `extraResources` copies the **whole directory** into the app; a stray Mach-O ships unsigned and fails notarization outright, ~20 minutes in |
| mode 755 | `extraResources` preserves the mode; a binary without its executable bit is spawn noise at the user's first scan |
| exactly one `arm64` slice (`lipo -archs`) | v1 is arm64 only; an x86_64 slice is a Rosetta launch or a refusal, on a machine nobody here owns |
| zero non-system dylibs (`otool -L`) | a `/opt/homebrew` link is an app that works here and fails on every user's Mac |
| NDJSON version lockstep | a stale scanner is not a crash — it is **wrong numbers on a chart an hour later**, indistinguishable from an accounting bug in the one product whose whole claim is honest accounting |

The lockstep check reads both halves fresh: the constants out of
`packages/scanner/Sources/DriveSharkCore/Protocol.swift`, the versions out of
the binary **by running it**, so nothing passes on a cached answer. The exact
expectation `ship-gumroad` gate (e) mirrors:

```bash
vendor/scanner/arm64/driveshark-scan version 2>/dev/null | grep '"t":"version"'
# want: exactly one NDJSON line of type "version" on stdout, carrying
#   "protocolVersion":<PROTOCOL_VERSION>
#   "snapshotFormatVersion":<SNAPSHOT_FORMAT_VERSION>
#   "recordSize":<RECORD_SIZE>
# each equal to the constant of that name in Protocol.swift as it reads right
# now. It also proves the binary actually executes.
```

stdout is strict NDJSON on every subcommand (`docs/scanner-contract.md`); the
human spelling of the same fact goes to stderr and is deliberately not what is
checked.

If you need the gate alone, without the wrapper's packaging hygiene:
`bash scripts/build-scanner.sh --verify` (gate only, builds nothing) — that is
the sub-path `vendor-scanner.sh` runs internally, plus its own directory and
version checks on top.

⚠️ **`scripts/gate-scanner.sh` is a different tool and is not part of this
pipeline.** It is the M1 exit criteria against a **real volume** — wall time,
peak RSS, cancel latency, determinism, reconciliation — and it needs a real
disk and minutes. Useful before a release, not a packaging precondition, and
never a substitute for `vendor-scanner.sh`. `[verified: source —
scripts/gate-scanner.sh header]`

⚠️ **THE BUILD FAILS OPEN IF THE SCANNER IS MISSING.** electron-builder logs
`file source doesn't exist` at **WARN** and packages an app with no scanner at
all — a hollow DMG that exits 0, looks finished, and fails on the customer's
first scan. There is no PATH fallback in the resolution order, deliberately. So
this gate and step 3's second grep are the only two things that catch it, and a
development machine with a working scanner in `vendor/` masks the fault
everywhere else.

## Step 2 — Build

```bash
cd packages/app
CSC_NAME="Intheday Ltd (29UYFH4USR)" APPLE_KEYCHAIN_PROFILE=driveshark \
  npm run dist:dmg 2>&1 | tee /tmp/driveshark-build.log
```

`[verified: source — docs/DISTRIBUTION.md step 2]`

- **`CSC_NAME` is how the signing identity reaches the build.**
  `electron-builder.yml` commits no `identity:` key deliberately, so an official
  build that forgets this variable signs with whatever Developer ID
  electron-builder auto-discovers — or, on a machine with none, produces an
  unsigned bundle and a `skipped macOS notarization` WARN.
- **`APPLE_KEYCHAIN_PROFILE=driveshark`** is option 3 of the three credential
  routes electron-builder checks, and the one this repo uses. `notarize: true`
  in `electron-builder.yml` notarizes and **staples the `.app` itself**, which
  is what keeps it launching for someone offline or someone who dragged the app
  out of the DMG. It is not redundant with notarizing the DMG in step 4.
- `tee` is not optional — step 3 has nothing to read without it, and the log is
  the only place either fail-open stage says anything.
- Expect a slow run: the build notarizes the app inline, which is a round trip
  to Apple.

## Step 3 — Grep the build log

Three greps, and they are the whole point of this step. Two of the build's
stages **fail open**: they print a line at WARN and carry on, producing an
artefact that looks finished and is not. **The build exits 0 either way.**

```bash
grep -c "skipped macOS notarization" /tmp/driveshark-build.log   # want 0
grep -c "file source doesn't exist"  /tmp/driveshark-build.log   # want 0
grep -c "notarization successful"    /tmp/driveshark-build.log   # want 1
```

| Expect | In the log | What it means if wrong |
|---|---|---|
| 0 | `skipped macOS notarization` | no credentials were found; Gatekeeper will refuse the app on a clean Mac |
| 0 | `file source doesn't exist` | the scanner is missing; the app fails on the customer's first scan |
| 1 | `notarization successful` | — |

⚠️ **An absent or stale log is not a pass, and must never be reported as one.**
`/tmp/driveshark-build.log` is ephemeral and is overwritten by the next build.
If it does not exist, or does not cover this build, say so plainly and re-run
step 2 with the `tee` in place. `ship-gumroad` gate (g) re-reads this same file
and treats a missing one as advisory — this skill is the run where it is
authoritative.

## Step 4 — Sign the DMG, then notarize it, then staple it

electron-builder signs the `.app`, **not the DMG around it**. Straight out of
the build a sibling project's DMG reported `code object is not signed at all`
and `spctl` rejected it with `source=no usable signature`. This pass is
required, not optional. Run it from `packages/app` (where step 2 left you):

```bash
DMG="release/DriveShark-$(node -p "require('./package.json').version")-arm64.dmg"
codesign --sign "Developer ID Application: Intheday Ltd (29UYFH4USR)" --timestamp --force "$DMG"
xcrun notarytool submit "$DMG" --keychain-profile driveshark --wait
xcrun stapler staple "$DMG"
```

`[verified: source — docs/DISTRIBUTION.md step 4, quoted verbatim]`

⚠️ **THE ORDER IS LOAD-BEARING. Signing invalidates an existing ticket**, so a
sequence that signs after stapling produces a file that passes every local check
and fails on a clean Mac. Sign first, notarize what was signed, staple last. If
anything sends you back to `codesign` — a re-sign, a corrected identity — the
notarize and staple steps are **both** re-run after it, in order.

⚠️ **Note the identity is the PREFIXED form here** and the bare one in step 2.
Same certificate, two spellings, each failing unhelpfully on the other's form.

⚠️ `--wait` blocks until Apple answers. Do not kill it because it is quiet; a
submission takes minutes. If it returns `Invalid`, get the log before rebuilding
anything: `xcrun notarytool log <submission-id> --keychain-profile driveshark`.

⚠️ If notarization returns `HTTP 403 - A required agreement is missing or has
expired` while the certificate is still valid: **certificate validity says
nothing about account validity**, and agreements are per-team. Accept it in the
developer portal with the team switcher set to Intheday Ltd (29UYFH4USR).

## Step 5 — Verify the artefact

Notarization is Apple's opinion of the bytes; none of it is evidence that the
app runs. This set mirrors `ship-gumroad`'s preflight rows a–g deliberately, so
that the upload leg passes first try rather than sending you back here. Report a
compact pass/fail table; every row must pass.

```bash
cd "$(git rev-parse --show-toplevel)"
V=$(node -p "require('./packages/app/package.json').version")
DMG="packages/app/release/DriveShark-$V-arm64.dmg"
ls -lh "$DMG"
```

**a. Artifact exists** at exactly that path and name. A different name means the
version was bumped after the build.

**b. The DMG is signed.**

```bash
codesign -dvv "$DMG" 2>&1 | grep -E "Authority|TeamIdentifier"
# want: Authority=Developer ID Application: Intheday Ltd (29UYFH4USR)
#       TeamIdentifier=29UYFH4USR
```

⚠️ `-dvv` needs **two** v's. At `-dv` the Authority lines are not printed at
all, which reads exactly like an unsigned binary when it is merely
under-verbose.

`docs/DISTRIBUTION.md` step 5 also verifies the unpacked build beside the DMG,
and it is worth doing here while the tree is fresh:

```bash
cd packages/app
codesign -dvv release/mac-arm64/DriveShark.app
codesign -dvv release/mac-arm64/DriveShark.app/Contents/Resources/scanner/driveshark-scan
codesign --verify --deep --strict release/mac-arm64/DriveShark.app
cd -
```

**c. The DMG is notarized.**

```bash
spctl -a -t open --context context:primary-signature -v "$DMG" 2>&1
# want: accepted / source=Notarized Developer ID
```

**d. The ticket is stapled.**

```bash
xcrun stapler validate "$DMG"
```

> ⚠️ `spctl` and `stapler validate` both fall back to an **online** ticket
> lookup, so a pass here proves *notarized*, never conclusively *stapled*. Only
> a machine with networking off settles that. Report it that way rather than
> claiming more than the command earned.

**e. Version consistency inside the bundle** — catches a stale rebuild where
`package.json` moved and the artefact did not.

```bash
MP=$(mktemp -d)
hdiutil attach "$DMG" -nobrowse -quiet -mountpoint "$MP"
defaults read "$MP/DriveShark.app/Contents/Info.plist" CFBundleShortVersionString
# want: exactly $V
```

**f. The bundled scanner, read out of the MOUNTED app** — not out of
`vendor/`, and not out of `release/mac-arm64/`. These re-run
`vendor-scanner.sh`'s assertions against the copy that actually shipped.

```bash
SCAN="$MP/DriveShark.app/Contents/Resources/scanner/driveshark-scan"
ls -l "$SCAN"                      # want: present, mode 755
lipo -archs "$SCAN"                # want: exactly "arm64", nothing else
otool -L "$SCAN" | tail -n +2 | grep -v -E "/usr/lib|/System/Library"
                                   # want: ZERO lines
codesign -dvv "$SCAN" 2>&1 | grep -E "Authority|TeamIdentifier"
# want: Authority=Developer ID Application: Intheday Ltd (29UYFH4USR)
"$SCAN" version 2>/dev/null | grep '"t":"version"'
# want: one NDJSON line, matching Protocol.swift's three constants (step 1c)
```

⚠️ **The `codesign` row is the one most likely to be wrong**, and `ship-gumroad`
flags it as such. A loose Mach-O in `Resources` is **not** walked and re-signed
the way a nested `.app` bundle is — only the `mac.binaries` entry in
`electron-builder.yml` makes it happen. An ad-hoc or absent signature here means
the build signed the app and not its sidecar, and an unsigned nested Mach-O
fails notarization outright. Note that `vendor-scanner.sh` prints the
**development** (ad-hoc) signature in its summary; that is expected, and it is
why the shipped copy is what gets checked.

**g. The shipped icon is the mascot art, not the retired placeholder.** Read it
out of the **mounted** bundle: a build that failed to pick up the committed
`packages/app/build/icon.icns` is exactly what this gate exists to catch, and
the source file is green in precisely that case.

```bash
ICNS="$MP/DriveShark.app/Contents/Resources/icon.icns"
shasum -a 256 "$ICNS"

hdiutil detach "$MP" -quiet
```

Three outcomes, and only the first is a stop:

- **FAIL — it equals the retired placeholder digest** (`b9f6e605…`, Constants).
  The build carries the retired charcoal-and-cyan sunburst stand-in. Stop; that
  art must never reach a customer, and `ship-gumroad` will refuse it anyway.
- **WARN — it differs from the current icon digest** (`5a2f6375…`, Constants).
  Either the build did not pick up the committed `build/icon.icns`, or the art
  changed and the Constants table was never updated. Both are real and they are
  not the same problem: compare against
  `shasum -a 256 packages/app/build/icon.icns` in the source tree and say which
  one it is. Do not carry on with a guess.
- **Match — necessary, never sufficient.** A digest proves which *bytes*
  shipped and can prove nothing about whether the art is right. Ask the user to
  open the DMG and look at the `.app` in the Finder window; the icon is a
  buyer's first impression and it is the one thing here no command can check.

⚠️ **Always `hdiutil detach "$MP"`, including on failure.** A gate that fails at
row f leaves a mounted image behind unless the detach runs anyway — wrap the
mounted section in a `trap`, or detach explicitly on every exit path.

## Step 6 — Hand off

Report the finished artefact — path, byte size (`stat -f%z "$DMG"`), `$V`, and
the pass/fail table from step 5 with its marks. Then stop.

**Shipping is `ship-gumroad`.** It re-runs the same gates from scratch (it
inherits nothing from this run, by design), checks Gumroad's own state, and
blocks on the human scan gate: has a human installed **this exact build** into
`/Applications`, scanned a real volume, seen the treemap render, and staged a
delete that round-tripped a file into the Trash? This skill cannot answer that
and must not imply it can. `docs/DISTRIBUTION.md` steps 6–8 — the quarantine
simulation, the TCC/Full Disk Access pass with development grants revoked, and a
clean Mac — are how that answer gets earned.

This skill **never uploads, never tags, never pushes.**

## Failure modes worth naming

| Symptom | Cause |
|---|---|
| `skipped macOS notarization` in the log | no credentials reached the build — the `driveshark` keychain profile is absent, or `APPLE_KEYCHAIN_PROFILE` was not set. Create it with `xcrun notarytool store-credentials driveshark --key ~/.appstoreconnect/private_keys/AuthKey_XXXXXXXXXX.p8 --key-id XXXXXXXXXX --issuer <issuer-uuid>` — an **App Store Connect API key**, not an app-specific password (all of those were revoked 2026-08-23). ⚠️ Also check for a stale `APPLE_ID` in your shell: electron-builder checks that path FIRST and *throws* if `APPLE_ID` is set without `APPLE_APP_SPECIFIC_PASSWORD`, rather than falling through to the keychain profile |
| `file source doesn't exist` in the log | `scripts/vendor-scanner.sh` was not run before packaging; `extraResources` failed open and the DMG is hollow. Vendor the scanner and rebuild — the artefact cannot be patched |
| shipped sidecar signed ad-hoc, or no `Authority` line | the `mac.binaries` entry in `electron-builder.yml` is missing or its path was renamed; a loose Mach-O is not walked and re-signed like a nested bundle. The path must start with `Contents/` |
| shipped icon digest matches the **retired** placeholder | the build predates the icon commit — rebuild from a tree that carries the mascot `build/icon.icns`. Do not hand-swap the file inside the artefact |
| `codesign -dvv "$DMG"` says `code object is not signed at all` | step 4's DMG pass was skipped; electron-builder signs the `.app`, never the disk image around it |
| `stapler validate` invalid after a re-sign | the order was inverted — signing invalidates an existing ticket. Re-notarize, then staple, in that order |
| `⨯ Please remove prefix "Developer ID Application:"` | the **prefixed** identity was given to `CSC_NAME`; it takes the bare qualifier. The prefixed form belongs to raw `codesign` in step 4 |
| `notarytool` returns `HTTP 403 - A required agreement is missing or has expired` | certificate validity says nothing about **account** validity, and agreements are per-team. Accept it in the developer portal as Intheday Ltd (29UYFH4USR) |
| no DMG anywhere after a successful-looking build | `npm run dist` was run instead of `npm run dist:dmg` — `dist` is `electron-builder --dir` and produces the unpacked `.app` alone |
