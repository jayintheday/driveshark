---
name: ship-gumroad
description: Publish a built DriveShark DMG to Gumroad as the product's new download. Use when the user says "ship to Gumroad", "publish the release", "upload the DMG", "push 0.1.x to customers", or after a version bump when the release build is ready. Verifies signing, notarization, stapling, the bundled Swift scanner, the real app icon and version consistency, blocks on the human scan gate, then replaces the product file in place.
---

# ship-gumroad

Upload leg of a DriveShark release: takes an **already built, signed, notarized
and stapled** DMG and makes it the product's download on Gumroad.

**Out of scope** (still hand-run from `docs/DISTRIBUTION.md` → Ship checklist):
`scripts/vendor-scanner.sh`, `npm run dist:dmg`, and the manual
`codesign` → `notarytool` → `stapler` pass. This skill *verifies* that work; it
does not perform it.

## Constants

| | |
|---|---|
| Gumroad product ID | `YOUR_GUMROAD_PRODUCT_ID` |
| Product URL | `YOUR_GUMROAD_PRODUCT_URL` |
| Artifact | `packages/app/release/DriveShark-$V-arm64.dmg` |
| Version source | `packages/app/package.json` (single source of truth) |
| Placeholder icon digest | `b9f6e60599e7c26463b99c1180638101b59302e425e987d33af0fd6595bf6c7a` |

⚠️ **HARD RULE — REFUSE TO UPLOAD WHILE THE PLACEHOLDERS ARE PLACEHOLDERS.** The
product does not exist on Gumroad yet. If `YOUR_GUMROAD_PRODUCT_ID` or
`YOUR_GUMROAD_PRODUCT_URL` still reads literally as written above, **stop
immediately**: do not call `gumroad products update`, do not guess a product ID
from `gumroad products list`, do not create the product. Report that the product
has to be created first and these two constants filled in by a human. An upload
to the wrong product ID replaces some other product's download.

Two quoting traps, both of which fail in confusing ways:

- Gumroad product IDs are base64 and usually **end in `==`**. Always
  single-quote — `PID='…=='` — never leave it bare.
- The DMG filename has no space in it today. Quote `"$DMG"` anyway; the version
  substitution is the part that rots.

## Rules

- Every mutating `gumroad` call runs with `--dry-run` first. Show the user the
  output, then run it for real. No exceptions.
- Never attach the DMG to a GitHub Release or any public CDN
  (`docs/DISTRIBUTION.md` hard rules 1–2). This skill's only upload target is Gumroad.
- Never print, echo, or write the Gumroad token. `gumroad auth status` is the only
  credential check needed.
- If any gate fails, **stop and report**. Do not offer to skip a gate. Do not
  upload "anyway". The user can re-run once the gate genuinely passes.
- **Every rebuild re-earns its gates.** v0.1.0 was signed, notarized and stapled;
  that is evidence about v0.1.0 and about nothing else.

## Step 1 — Preflight

Run these and show a compact pass/fail table. Every row must pass.

```bash
cd "$(git rev-parse --show-toplevel)"
V=$(node -p "require('./packages/app/package.json').version")
DMG="packages/app/release/DriveShark-$V-arm64.dmg"
echo "version=$V"; ls -lh "$DMG"
```

**a. Artifact exists** — `ls "$DMG"`. If missing, the build was never run for this
version, or the version was bumped after the build. Stop.

**b. DMG is signed.** electron-builder signs the `.app` but *not* the DMG
(`docs/DISTRIBUTION.md` step 4) — an unsigned DMG here means the manual
post-build pass was skipped.

```bash
codesign -dvv "$DMG" 2>&1 | grep -E "Authority|TeamIdentifier"
# want: Authority=Developer ID Application: Intheday Ltd (29UYFH4USR)
#       TeamIdentifier=29UYFH4USR
```

`-dvv` (two v's) is required — at `-dv` the Authority lines are not printed at all,
which reads as an unsigned DMG when it is merely under-verbose.

**c. DMG is notarized.**

```bash
spctl -a -t open --context context:primary-signature -v "$DMG" 2>&1
# want: accepted / source=Notarized Developer ID
```

> `spctl` and `stapler validate` both fall back to an **online** ticket lookup, so
> a pass here proves *notarized*, never *stapled*. Report it that way. The `.app`
> inside the DMG is stapled, which is what matters for a customer who copies it out.

**d. Version consistency inside the bundle** — catches a stale rebuild where
`package.json` moved but the artifact did not.

```bash
MP=$(mktemp -d)
hdiutil attach "$DMG" -nobrowse -quiet -mountpoint "$MP"
defaults read "$MP/DriveShark.app/Contents/Info.plist" CFBundleShortVersionString
# want: exactly $V
```

**e. The bundled Swift scanner is present, arm64-only, self-contained and
signed** — the sharpest documented trap. Every other check passes even if
bundling silently failed: `extraResources` fails open (`file source doesn't
exist` at WARN), and a development machine has a working scanner in
`vendor/scanner/arm64/` to mask it. These mirror the assertions in
`scripts/vendor-scanner.sh`, run against the shipped copy rather than the
vendored one.

```bash
SCAN="$MP/DriveShark.app/Contents/Resources/scanner/driveshark-scan"
ls -l "$SCAN"                      # want: present, mode 755

lipo -archs "$SCAN"
# want: exactly "arm64" — nothing else. A universal or x86_64 slice means the
# wrong binary was vendored; v1 is arm64 only (AGENTS.md identity constants).

otool -L "$SCAN" | tail -n +2 | grep -v -E "/usr/lib|/System/Library"
# want: ZERO lines. Any other dylib (Homebrew, a toolchain path) is a binary
# that runs here and fails on the customer's Mac.

codesign -dvv "$SCAN" 2>&1 | grep -E "Authority|TeamIdentifier"
# want: Authority=Developer ID Application: Intheday Ltd (29UYFH4USR)
# ⚠️ THIS IS THE ONE MOST LIKELY TO BE WRONG. A loose Mach-O in Resources is
# NOT walked and re-signed the way a nested .app bundle is — only the
# `mac.binaries` entry in electron-builder.yml makes it happen. An ad-hoc or
# absent signature here means the build signed the app and not its sidecar.

"$SCAN" version 2>/dev/null | grep '"t":"version"'
# want: one NDJSON line; it also proves the binary actually executes.

hdiutil detach "$MP" -quiet
```

Always detach the mount, including on failure.

**f. The app icon is not the generated placeholder.**
`docs/DISTRIBUTION.md` makes the real icon a **release precondition**, not a nice
to have — it is the first thing a buyer sees, in the DMG window.
`packages/app/build/make-icon.py` generates a deliberately placeholder-looking
charcoal-and-cyan sunburst tile, and it is what ships today.

```bash
shasum -a 256 packages/app/build/icon.icns
# FAIL if it equals the placeholder digest in the Constants table above.
grep -c "THIS ICON IS A PLACEHOLDER" packages/app/build/make-icon.py   # advisory
```

A digest match means nothing replaced the placeholder — stop. A digest *mismatch*
is necessary but not sufficient (a re-run of `make-icon.py` can change bytes), so
also **ask the user to look at the icon** in the DMG window and confirm it is the
final artwork rather than the geometric placeholder. Do not treat "the hash
changed" alone as a pass.

**g. Build log fail-open check** — *advisory only*, `/tmp/driveshark-build.log`
is ephemeral. If it exists and covers this version, the three greps must be at
their target values:

```bash
grep -c "skipped macOS notarization" /tmp/driveshark-build.log   # want 0
grep -c "file source doesn't exist"  /tmp/driveshark-build.log   # want 0
grep -c "notarization successful"    /tmp/driveshark-build.log   # want 1
```

If the log is absent or stale, say so plainly — do not report it as a pass.

**h. Gumroad state.** The rich-content `fileEmbed` node carries only an opaque
`attrs.id`, **not** a filename — so read `.product.files[]`, which is the
authoritative list, rather than the content document.

```bash
gumroad auth status
PID='YOUR_GUMROAD_PRODUCT_ID'
gumroad products view "$PID" --json | jq '.product.files[] | {id, name, size, filetype}'
```

Two things must hold:

- **Exactly one file.** `products update --file` replaces embeds *in place*, one
  `--file` per existing embed. If the product has more than one, in-place
  replacement will not do what this skill assumes — stop and re-plan against the
  actual document rather than guessing.
- **It is not already this version.** If `.name` already contains `$V`, this
  release is shipped. Stop; report it as already done, and compare `size` against
  the local DMG (`stat -f%z "$DMG"`) to confirm it is byte-identical rather than a
  same-named rebuild.

## Step 2 — Human gate (blocking)

`docs/DISTRIBUTION.md`: **a rebuild inherits none of the previous build's
evidence.** DriveShark moves people's files to the Trash. Logs cannot answer
whether that worked. Ask the user, and wait.

Ask specifically — name the build, ask what was **on screen**:

> Has a human installed **$V** — this exact build, from this DMG, into
> /Applications — scanned a real volume, seen the treemap render, and staged a
> delete that round-tripped a file into the Trash? Which volume, and what did
> the map show: tiles, an empty canvas, a refusal?

Three things have to be true and all three need eyes:

1. the app launched from `/Applications` and a **real volume scan completed**
   through the bundled sidecar (not a dev build, not the mock);
2. the **treemap rendered** — tiles, labels, an inspector that follows the cursor;
3. a **staged delete round-tripped**: a file went to the Trash and is in the
   Trash afterwards.

Do not accept "the tests were green", "it's the same pipeline", or "it was only a
copy change" as a pass. Those are reasons to *expect* a pass, not evidence of one.
If the answer is no, stop and point at `docs/DISTRIBUTION.md`'s ship checklist.

## Step 3 — Upload

`products update --file` replaces the existing rich content file embed **in place**,
so this is the whole operation — buyers keep one download, always the latest.

```bash
gumroad products update "$PID" --file "$DMG" --dry-run
```

Show the dry-run. Then run the identical command without `--dry-run`.

Do **not** pass `--file-name`. The display name defaults to the basename
(`DriveShark-0.1.0-arm64`), which keeps the version legible in the buyer's
library and consistent across releases. A custom name would break that
convention and defeat gate (h), which matches `$V` against `.name`.

**If the upload fails ambiguously** with `complete_state_unknown`, the bytes are
already uploaded — finalize the saved recovery manifest rather than re-sending:

```bash
gumroad products update "$PID" --file "$DMG" --json > /tmp/ds-upload.json   # capture on failure
jq '.error.recovery' /tmp/ds-upload.json > /tmp/ds-recovery.json
gumroad files complete --recovery /tmp/ds-recovery.json --yes --json
# or, to reclaim an orphaned multipart upload:
gumroad files abort --upload-id <id> --key <key> --yes
```

## Step 4 — Verify

```bash
gumroad products view "$PID" --json | jq '.product.files[] | {name, size, filetype}'
stat -f%z "$DMG"
```

Confirm all four: exactly **one** file; `.name` carries `$V`; `.filetype` is `dmg`;
and `.size` equals the local DMG byte count exactly. A size mismatch means the
upload truncated — re-run rather than assuming success. Report the product URL so
the user can eyeball it.

## Step 5 — After the upload

1. **Tag the source** — source only, **zero release assets**
   (`docs/DISTRIBUTION.md` hard rule 3):
   ```bash
   git tag "v$V" && git push origin "v$V"
   ```
2. **Release note.** Keep it honest about what is still open — the packaged-app
   TCC/Full Disk Access flow and the VoiceOver human pass are recorded as open in
   `AGENTS.md` Status. Do not write a claim the gates above did not earn.
3. **Update the docs** — mark the version shipped in `docs/DISTRIBUTION.md`'s ship
   checklist, and record the human-gate result (volume characteristics only —
   never a real volume name, path or capacity, per AGENTS.md's distribution
   policy) so the next release inherits an accurate starting point.
4. Optionally offer to email customers that a new version is available. Buyers
   re-download from their library; there is no in-app updater.

## Failure modes worth naming

| Symptom | Cause |
|---|---|
| Constants still read `YOUR_GUMROAD_PRODUCT_ID` / `YOUR_GUMROAD_PRODUCT_URL` | the product does not exist yet — refuse to upload, do not guess an ID |
| `codesign -dvv` says "not signed at all" | manual DMG signing pass skipped — sign → notarize → staple, **in that order** (signing invalidates an existing ticket) |
| `codesign` prints no `Authority` lines | you used `-dv`; it needs `-dvv` |
| `spctl` rejects | DMG notarized but not signed first, or notarization silently skipped |
| Info.plist version ≠ `$V` | artifact is stale; rebuild |
| `Resources/scanner/driveshark-scan` missing | `extraResources` failed open (`file source doesn't exist` at WARN) — `scripts/vendor-scanner.sh` was not run before packaging |
| sidecar signed ad-hoc, or no `Authority` line | `mac.binaries` did not name it; a loose Mach-O is not walked and re-signed like a nested bundle |
| `lipo -archs` prints more than `arm64` | wrong slice vendored; v1 is arm64 only |
| `otool -L` shows a non-system dylib | the scanner was built against something that is not on a customer's Mac |
| icon digest matches the placeholder | the release precondition is unmet; the buyer's first impression is a geometric stand-in |
| Upload hangs near the end | expected on a large DMG; do not kill it blindly — a killed upload orphans a multipart session (`files abort`) |
