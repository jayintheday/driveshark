#!/usr/bin/env bash
#
# vendor-scanner.sh — the release wrapper around build-scanner.sh.
#
# Step 1 of the ship checklist (docs/DISTRIBUTION.md). Run it immediately before
# packaging; it either prints exactly what electron-builder is about to bundle,
# or it refuses and says which assertion failed.
#
# Usage:
#   bash scripts/vendor-scanner.sh              verify the vendored binary, then report
#   bash scripts/vendor-scanner.sh --build      build it first (build + swift test + gate)
#   bash scripts/vendor-scanner.sh --universal  expect arm64 + x86_64 slices
#
# WHY A WRAPPER, AND WHY IT DOES NOT BUILD BY DEFAULT
#
#   `build-scanner.sh` is the DEVELOPMENT tool: it compiles, runs the Swift
#   suite, and gates the artifact. This is the RELEASE tool, and the difference
#   is what each is allowed to do silently.
#
#   A release step must not be the thing that first compiles the scanner. If the
#   binary about to be sealed inside a signed, notarized DMG was produced by
#   this very command, then nothing has ever run against it — not the app, not a
#   scan, not a human. So the default REFUSES a missing or stale binary and
#   names the command that fixes it, rather than quietly producing one. Pass
#   --build when building here is what you actually meant.
#
# WHAT THIS ADDS ON TOP OF `build-scanner.sh --verify`
#
#   1. Directory hygiene, which only matters at packaging time. `extraResources`
#      copies the WHOLE of vendor/scanner/arm64/ into Contents/Resources/scanner
#      — so a leftover binary, a .DS_Store, or an old universal build ships
#      inside the app. A stray Mach-O is the expensive one: `mac.binaries` names
#      the scanner and nothing else, so the stray would be UNSIGNED, and an
#      unsigned nested Mach-O fails notarization outright, ~20 minutes in.
#
#   2. A fresh, independent version cross-check. `build-scanner.sh` gate (d)
#      checks the same thing, and the duplication is deliberate: this script is
#      the last gate before an artifact goes to a paying customer, and it should
#      not inherit its only evidence from another script's exit code. Both
#      halves are re-read here and now — the constants out of Protocol.swift,
#      the versions out of the binary by running it — so a stale binary cannot
#      pass on a cached answer.
#
#      A stale scanner does not present as a build failure. It presents as WRONG
#      NUMBERS ON A CHART an hour later, which is indistinguishable from an
#      accounting bug, in a product whose entire claim is honest accounting.
#
#   3. A statement of what will be bundled, and where it lands in the .app.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

BUILD_SCRIPT="$SCRIPT_DIR/build-scanner.sh"
PROTOCOL_SWIFT="$ROOT/packages/scanner/Sources/DriveSharkCore/Protocol.swift"
BINARY_NAME="driveshark-scan"
VENDOR_DIR="$ROOT/vendor/scanner/arm64"
VENDOR_BIN="$VENDOR_DIR/$BINARY_NAME"

# Where electron-builder puts it. `extraResources: {from: ../../vendor/scanner/
# arm64, to: scanner}` in packages/app/electron-builder.yml, which must agree
# with BUNDLED_DIR/BINARY_NAME in src/main/scanner-paths.ts and with
# PACKAGED_RELATIVE_PATH in the engine. test/app-paths.test.ts pins all three.
BUNDLED_PATH="Contents/Resources/scanner/$BINARY_NAME"

DO_BUILD=0
UNIVERSAL=0
for arg in "$@"; do
  case "$arg" in
    --build)     DO_BUILD=1 ;;
    --universal) UNIVERSAL=1 ;;
    -h|--help)   sed -n '1,45p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) printf 'ERROR: unknown argument: %s\n' "$arg" >&2; exit 2 ;;
  esac
done

say()  { printf '\n==== %s ====\n' "$*"; }
ok()   { printf 'OK    %s\n' "$*"; }
info() { printf 'INFO  %s\n' "$*"; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[[ -x "$BUILD_SCRIPT" || -f "$BUILD_SCRIPT" ]] || die "no build-scanner.sh at $BUILD_SCRIPT"
[[ -f "$PROTOCOL_SWIFT" ]] || die "no Protocol.swift at $PROTOCOL_SWIFT"

# ⚠️ macOS ships bash 3.2, where `set -u` treats an EMPTY array expansion as an
# unbound variable and kills the script: "PASSTHROUGH[@]: unbound variable" on
# the first run of this file. The `${a[@]+"${a[@]}"}` form is the portable idiom
# — expand only if the array is set — and it is why this reads oddly. bash 4.4+
# would not need it, and this machine will never have one by default.
PASSTHROUGH=()
[[ "$UNIVERSAL" -eq 1 ]] && PASSTHROUGH+=(--universal)

# ---------------------------------------------------------------------------
# 1. Build, only if asked.
# ---------------------------------------------------------------------------
if [[ "$DO_BUILD" -eq 1 ]]; then
  say "build (--build was passed)"
  bash "$BUILD_SCRIPT" ${PASSTHROUGH[@]+"${PASSTHROUGH[@]}"} \
    || die "build-scanner.sh failed. Nothing is packaged from a failed build."
fi

# ---------------------------------------------------------------------------
# 2. The development gate, run whole. Its failures are already well explained,
#    so this does not second-guess them; it only refuses to continue.
# ---------------------------------------------------------------------------
say "build-scanner.sh --verify"
if ! bash "$BUILD_SCRIPT" --verify ${PASSTHROUGH[@]+"${PASSTHROUGH[@]}"}; then
  printf '\n' >&2
  die "the scanner gate failed, so there is nothing shippable to vendor.
     Fix it before packaging — a DMG is the most expensive place to discover
     any of what that gate checks. If the binary is merely stale or missing:
         bash scripts/build-scanner.sh --force
     or re-run this script with --build."
fi

# ---------------------------------------------------------------------------
# 3. Directory hygiene. Everything here ships inside the .app.
# ---------------------------------------------------------------------------
say "what ships in Contents/Resources/scanner"

# .gitkeep is expected and is not a stray: vendor/scanner/arm64/ is a TRACKED
# directory with gitignored contents, because the development resolution order
# names that exact path and it must exist in a fresh clone. It does NOT reach
# the bundle — electron-builder's copy filtered it out, leaving Resources/scanner
# holding the executable alone. [verified: run, against a dir build]
#
# The check below is still worth having for everything that is NOT a dotfile: an
# old build renamed out of the way, a second slice, a leftover universal binary.
strays="$(find "$VENDOR_DIR" -mindepth 1 -maxdepth 1 \
  ! -name "$BINARY_NAME" ! -name '.gitkeep' -print 2>/dev/null || true)"
if [[ -n "$strays" ]]; then
  printf 'FAIL  vendor/scanner/arm64/ holds files that are not the scanner:\n'
  printf '%s\n' "$strays" | sed 's/^/        /'
  die "extraResources copies this directory WHOLE, so each of those would ship
     inside the app. A stray Mach-O is the dangerous case: mac.binaries names
     only the scanner, so nothing else gets signed, and an unsigned nested
     Mach-O fails notarization outright. Remove them and re-run."
fi
ok "nothing in vendor/scanner/arm64/ but the scanner and .gitkeep"

# extraResources preserves the mode. A binary copied without its executable bit
# presents as ENOENT-adjacent spawn noise at the user's first scan.
[[ -x "$VENDOR_BIN" ]] || die "$VENDOR_BIN is not executable (mode $(stat -f '%Lp' "$VENDOR_BIN"))"
ok "executable bit set (mode $(stat -f '%Lp' "$VENDOR_BIN"))"

# ---------------------------------------------------------------------------
# 4. The fresh version cross-check. Both halves re-read now: the constants from
#    the source file, the versions by RUNNING the binary that is about to ship.
# ---------------------------------------------------------------------------
say "lockstep: the binary against Protocol.swift, both read fresh"

read_constant() {
  local name="$1" value
  value="$(sed -nE "s/^[[:space:]]*public static let ${name} = ([^ ]+)[[:space:]]*$/\1/p" \
    "$PROTOCOL_SWIFT" | head -1)"
  [[ -n "$value" ]] || die "could not read ${name} from Protocol.swift.
     That file's declaration shape is load-bearing — protocol-lockstep.test.ts
     and build-scanner.sh grep it as text too. If the shape changed, all three
     readers change together."
  printf '%s' "$value"
}

# stdout is strict NDJSON on every subcommand (docs/scanner-contract.md), so
# this greps structured output rather than prose. The human spelling of the same
# fact goes to stderr and is deliberately not what is checked.
version_line="$("$VENDOR_BIN" version 2>/dev/null | grep '"t":"version"' || true)"
[[ -n "$version_line" ]] || die "$BINARY_NAME version emitted no line of type \"version\" on stdout."

fails=0
for pair in \
  "protocolVersion:$(read_constant PROTOCOL_VERSION)" \
  "snapshotFormatVersion:$(read_constant SNAPSHOT_FORMAT_VERSION)" \
  "recordSize:$(read_constant RECORD_SIZE)"
do
  key="${pair%%:*}"; want="${pair##*:}"
  if printf '%s' "$version_line" | grep -q "\"${key}\":${want}\\([,}]\\)"; then
    ok "$key = $want, matching Protocol.swift as it reads right now"
  else
    printf 'FAIL  the binary does not report %s = %s\n' "$key" "$want"
    fails=1
  fi
done
if [[ "$fails" -ne 0 ]]; then
  die "the vendored binary disagrees with Protocol.swift, which means it is STALE.
     Do not package it: a stale scanner is not a crash, it is wrong numbers on a
     chart an hour later, and this product's whole claim is honest accounting.
         bash scripts/build-scanner.sh --force"
fi

# ---------------------------------------------------------------------------
# 5. Report. This is the last human-readable statement of what goes in the DMG.
# ---------------------------------------------------------------------------
say "vendoring summary"

signature="$(codesign -dv "$VENDOR_BIN" 2>&1 | sed -nE 's/^(Signature|Authority)=(.*)$/\2/p' | head -1)"

printf '%-14s %s\n' "source"    "vendor/scanner/arm64/$BINARY_NAME"
printf '%-14s %s\n' "bundled at" "DriveShark.app/$BUNDLED_PATH"
printf '%-14s %s\n' "arch"      "$(lipo -archs "$VENDOR_BIN")"
printf '%-14s %s\n' "size"      "$(du -h "$VENDOR_BIN" | awk '{print $1}')"
printf '%-14s %s\n' "sha256"    "$(shasum -a 256 "$VENDOR_BIN" | awk '{print $1}')"
printf '%-14s %s\n' "signature" "${signature:-none}"
printf '%-14s %s\n' "version"   "$version_line"

cat <<'NOTE'

The signature above is the DEVELOPMENT one (ad-hoc). electron-builder re-signs
this binary under the Developer ID during packaging, which is what `mac.binaries`
in packages/app/electron-builder.yml exists to make happen — a loose Mach-O in
Resources is NOT walked and re-signed automatically the way a nested .app bundle
is. After the build, verify the shipped copy rather than this one:

    codesign -dvv "release/mac-arm64/DriveShark.app/Contents/Resources/scanner/driveshark-scan"

Two v's. At -dv the Authority lines are not printed at all, which reads exactly
like an unsigned binary when it is merely under-verbose.

Next: docs/DISTRIBUTION.md, step 2.
NOTE
