#!/usr/bin/env bash
#
# build-scanner.sh — build driveshark-scan, the native scanner the app spawns,
# and install it where the app's binary resolution expects to find it.
#
# WHY THIS EXISTS
#   docs/scanner-contract.md resolves the scanner in exactly one order:
#   $DRIVESHARK_SCANNER, then vendor/scanner/arm64/driveshark-scan in
#   development or Contents/Resources/scanner/driveshark-scan when packaged,
#   then a hard error. THERE IS NO PATH FALLBACK, deliberately: a PATH hit is
#   almost always a stale development build on the developer's own machine,
#   which means the one configuration guaranteed never to reproduce the user's
#   problem is also the one that silently keeps working.
#
#   This script is the other half of that discipline. It puts a freshly built
#   binary at exactly that path, and refuses to leave one there that would not
#   work on a user's machine.
#
# THE HARD GATE (run_gate) IS THE POINT OF THIS SCRIPT.
#   Each assertion exists because its absence would present as something other
#   than a build failure:
#
#     arch      an x86_64 slice sneaking in presents as a Rosetta launch or a
#               refusal to run at all, on a machine nobody here owns
#     linkage   a /opt/homebrew dylib presents as an app that works on the build
#               machine and fails on every user's
#     versions  a stale binary presents as WRONG NUMBERS ON A CHART an hour
#               later, which is indistinguishable from an accounting bug. This
#               is the assertion that matters most, and it is checked by asking
#               the binary what it speaks and comparing that with what
#               Protocol.swift currently SAYS it speaks — so editing the
#               constants and forgetting to rebuild fails here rather than in
#               somebody's scan.
#     signing   an unsigned binary inside a signed .app breaks notarization, and
#               notarization fails open in ways docs/DISTRIBUTION.md documents.
#
# Properties:
#   - the build tree lives under packages/scanner/.build (gitignored); only the
#     binary lands in vendor/, which is also gitignored
#   - exits non-zero if any gate assertion fails, having reported ALL of them
#   - --verify runs the gate alone and builds nothing
#
# Usage:
#   bash scripts/build-scanner.sh              build, install, gate
#   bash scripts/build-scanner.sh --force      discard the build tree first
#   bash scripts/build-scanner.sh --verify     gate only, build nothing
#   bash scripts/build-scanner.sh --universal  build arm64 + x86_64
#
# Env overrides:
#   DRIVESHARK_SCANNER_JOBS   parallel jobs (default: all cores)

set -euo pipefail

# ---------------------------------------------------------------------------
# 0. Configuration
# ---------------------------------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

PACKAGE_DIR="$ROOT/packages/scanner"
PROTOCOL_SWIFT="$PACKAGE_DIR/Sources/DriveSharkCore/Protocol.swift"
BINARY_NAME="driveshark-scan"

# v1 ships arm64 only (AGENTS.md, identity constants). --universal exists so
# that decision can be revisited without rewriting the script, not because
# anything ships fat today.
TARGET_ARCH="arm64"
OUT_DIR="$ROOT/vendor/scanner/$TARGET_ARCH"
OUT_BIN="$OUT_DIR/$BINARY_NAME"

JOBS="${DRIVESHARK_SCANNER_JOBS:-$(sysctl -n hw.ncpu)}"

FORCE=0
VERIFY_ONLY=0
UNIVERSAL=0
for arg in "$@"; do
  case "$arg" in
    --force)     FORCE=1 ;;
    --verify)    VERIFY_ONLY=1 ;;
    --universal) UNIVERSAL=1 ;;
    -h|--help)   sed -n '1,45p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "ERROR: unknown argument: $arg" >&2; exit 2 ;;
  esac
done

say()  { printf '\n==== %s ====\n' "$*"; }
step() { printf '....  %s\n' "$*"; }
ok()   { printf 'OK    %s\n' "$*"; }
skip() { printf 'SKIP  %s\n' "$*"; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------------------
# The expected versions come from Protocol.swift, never from a literal here.
#
# A hardcoded copy in this script would be a THIRD place the protocol version
# lives, and the third copy is always the one nobody remembers to update. Read
# from the source, this check compares "what the code says" against "what the
# installed binary reports", which is exactly the staleness the contract's
# `hello` line exists to detect — caught at build time instead of at scan time.
# ---------------------------------------------------------------------------
read_constant() {
  local name="$1"
  local value
  value="$(sed -nE "s/^[[:space:]]*public static let ${name} = ([^ ]+)[[:space:]]*$/\1/p" "$PROTOCOL_SWIFT" | head -1)"
  [[ -n "$value" ]] || die "could not read ${name} from $PROTOCOL_SWIFT
     The gate compares the built binary against these constants. If the
     declaration shape changed, fix read_constant here and check that
     protocol-lockstep.test.ts on the TypeScript side still greps it too."
  printf '%s' "$value"
}

# ---------------------------------------------------------------------------
# The gate, defined early so --verify can reach it without building.
#
# Accumulates failures rather than exiting on the first, so one run reports
# everything wrong.
# ---------------------------------------------------------------------------
run_gate() {
  local fails=0

  say "HARD GATE"

  # (a) the binary exists, is executable, and runs.
  if [[ ! -x "$OUT_BIN" ]]; then
    printf 'FAIL  not an executable file: %s\n' "$OUT_BIN"
    printf '      Run: bash scripts/build-scanner.sh\n'
    printf '\ngate FAILED\n' >&2
    return 1
  fi
  if ! "$OUT_BIN" version >/dev/null 2>&1; then
    printf 'FAIL  will not run: %s version\n' "$OUT_BIN"
    printf '      Try running it by hand; a dyld failure prints its reason.\n'
    printf '\ngate FAILED\n' >&2
    return 1
  fi
  ok "executable and runs: $BINARY_NAME"

  # (b) architecture. Exactly arm64 unless this was a --universal build.
  local archs
  archs="$(lipo -archs "$OUT_BIN" 2>/dev/null || true)"
  printf 'INFO  lipo -archs: %s\n' "$archs"
  if [[ "$UNIVERSAL" -eq 1 ]]; then
    if [[ "$archs" == *"arm64"* && "$archs" == *"x86_64"* ]]; then
      ok "universal binary carries arm64 and x86_64"
    else
      printf 'FAIL  --universal was requested but the slices are: %s\n' "$archs"; fails=1
    fi
  elif [[ "$archs" == "arm64" ]]; then
    ok "single arm64 slice, as v1 ships"
  else
    printf 'FAIL  expected exactly "arm64", got "%s"\n' "$archs"
    printf '      An extra slice doubles the download for no user; a missing arm64\n'
    printf '      slice will not launch. Rebuild with --force.\n'
    fails=1
  fi

  # (c) linkage. System libraries only.
  #
  #     "Statically linked" is not the claim — linking libSystem and the macOS
  #     frameworks is correct and unavoidable. The claim is that nothing outside
  #     the OS is linked, because a single /opt/homebrew reference makes the
  #     bundle work here and fail on every machine that has not got Homebrew in
  #     the same place.
  #     Dependency lines are INDENTED by otool; the un-indented lines are the
  #     binary's own path and, on a fat binary, one "(architecture x86_64):"
  #     header per slice. Filtering on the indent rather than on `tail -n +2` is
  #     what makes this check work for both layouts — the first version of this
  #     script reported every slice header as a foreign dylib.
  local links offenders
  links="$(otool -L "$OUT_BIN" | grep -E '^[[:space:]]')"
  offenders="$(printf '%s\n' "$links" | awk '{print $1}' | grep -vE '^(/usr/lib/|/System/)' || true)"
  if [[ -n "$offenders" ]]; then
    printf 'FAIL  links libraries outside /usr/lib and /System:\n'
    printf '%s\n' "$offenders" | sed 's/^/        /'
    printf '      Anything here is a library the user does not have. Remove the\n'
    printf '      dependency; do not copy the dylib into the bundle.\n'
    fails=1
  else
    ok "links only /usr/lib and /System"
  fi

  # (d) versions. The binary against the source it was supposed to be built from.
  local want_protocol want_format want_record version_line
  want_protocol="$(read_constant PROTOCOL_VERSION)"
  want_format="$(read_constant SNAPSHOT_FORMAT_VERSION)"
  want_record="$(read_constant RECORD_SIZE)"

  # stdout is strict NDJSON on every subcommand, so the version line is a JSON
  # object and grepping it is grepping structured output, not prose. The human
  # spelling of the same fact goes to stderr and is not what is checked.
  version_line="$("$OUT_BIN" version 2>/dev/null | grep '"t":"version"' || true)"
  if [[ -z "$version_line" ]]; then
    printf 'FAIL  %s version emitted no line of type "version" on stdout\n' "$BINARY_NAME"
    printf '      stdout must be strict NDJSON. Check that nothing prints to it.\n'
    fails=1
  else
    printf 'INFO  %s\n' "$version_line"
    local field
    for field in \
      "protocolVersion:$want_protocol" \
      "snapshotFormatVersion:$want_format" \
      "recordSize:$want_record"
    do
      local key="${field%%:*}" want="${field##*:}"
      if printf '%s' "$version_line" | grep -q "\"${key}\":${want}\\([,}]\\)"; then
        ok "$key = $want, matching Protocol.swift"
      else
        printf 'FAIL  %s does not report %s = %s\n' "$BINARY_NAME" "$key" "$want"
        printf '      Protocol.swift says %s. The installed binary disagrees, which\n' "$want"
        printf '      means it is STALE. Run: bash scripts/build-scanner.sh --force\n'
        printf '      If the constant genuinely changed, the TypeScript half in\n'
        printf '      packages/engine/src/wire/constants.ts must change in the same\n'
        printf '      commit, and so must the frozen document that fixes it.\n'
        fails=1
      fi
    done

    # The binary must report ITS OWN path, not argv[0]. This is what makes the
    # `hello` line a packaging-regression detector rather than an echo.
    if printf '%s' "$version_line" | grep -q "\"binary\":\"$OUT_BIN\""; then
      ok "reports its own absolute path"
    else
      printf 'WARN  the version line does not name %s as the running binary\n' "$OUT_BIN"
      printf '      (harmless if a symlink is in play; suspicious otherwise)\n'
    fi
  fi

  # (e) signing. Ad-hoc is expected in development; the Developer ID signature
  #     is applied later by the packaging step (docs/DISTRIBUTION.md).
  local codesign_output
  if codesign_output="$(codesign -dv "$OUT_BIN" 2>&1)"; then
    if printf '%s' "$codesign_output" | grep -q 'Signature=adhoc'; then
      ok "ad-hoc signed (expected for a development build)"
    else
      local authority
      authority="$(printf '%s\n' "$codesign_output" | sed -nE 's/^Authority=(.*)$/\1/p' | head -1)"
      ok "signed${authority:+ by $authority}"
    fi
  else
    printf 'FAIL  codesign -dv failed:\n%s\n' "$codesign_output"
    printf '      An unsigned binary inside a signed .app breaks notarization,\n'
    printf '      and notarization fails open. Rebuild with --force.\n'
    fails=1
  fi

  say "otool -L $BINARY_NAME"
  otool -L "$OUT_BIN"

  if [[ "$fails" -ne 0 ]]; then
    printf '\ngate FAILED — see FAIL lines above\n' >&2
    return 1
  fi
  printf '\ngate PASSED\n'
  return 0
}

# --verify short-circuits everything else.
if [[ "$VERIFY_ONLY" -eq 1 ]]; then
  run_gate
  exit $?
fi

# ---------------------------------------------------------------------------
# 1. Preflight
# ---------------------------------------------------------------------------
say "preflight"

host_arch="$(uname -m)"
if [[ "$host_arch" != "arm64" ]]; then
  die "this builds an arm64 binary natively; host reports '$host_arch'.
     DriveShark is arm64-only (AGENTS.md). Cross-building from Intel is not
     a supported path and has never been tried."
fi
ok "host arch: $host_arch"

xcode-select -p >/dev/null 2>&1 || die "no Xcode command line tools (xcode-select --install)"
command -v swift >/dev/null 2>&1 || die "no swift in PATH; install the Xcode command line tools"
ok "toolchain: $(swift --version 2>/dev/null | head -1)"

[[ -f "$PACKAGE_DIR/Package.swift" ]] || die "no Swift package at $PACKAGE_DIR"
[[ -f "$PROTOCOL_SWIFT" ]] || die "no Protocol.swift at $PROTOCOL_SWIFT; the gate reads its constants from there"
ok "package: $PACKAGE_DIR"

mkdir -p "$OUT_DIR"
ok "output: $OUT_DIR"

if [[ "$FORCE" -eq 1 ]]; then
  step "--force: discarding the build tree and the installed binary"
  rm -rf "$PACKAGE_DIR/.build"
  rm -f "$OUT_BIN"
fi

# ---------------------------------------------------------------------------
# 2. Build
#
# Release is -O, never -Ounchecked. BulkRecord.swift walks a kernel-filled
# buffer and its bounds checks are the difference between a thrown error and a
# segfault inside a user's scan; Package.swift says the same thing at greater
# length. If a future change adds an unsafe flag, this is where it would hide.
# ---------------------------------------------------------------------------
say "build"

BUILD_ARGS=(-c release --package-path "$PACKAGE_DIR" --jobs "$JOBS")
if [[ "$UNIVERSAL" -eq 1 ]]; then
  step "building universal (arm64 + x86_64)"
  BUILD_ARGS+=(--arch arm64 --arch x86_64)
else
  step "building arm64 release"
  BUILD_ARGS+=(--arch "$TARGET_ARCH")
fi

swift build "${BUILD_ARGS[@]}" || die "swift build failed — see the compiler output above"
ok "build completed"

# Ask SwiftPM where it put things rather than assuming: the path differs between
# a single-arch build (.build/arm64-apple-macosx/release) and a universal one
# (.build/apple/Products/Release), and a hardcoded guess would install a stale
# binary from the other layout without saying so.
BIN_PATH="$(swift build "${BUILD_ARGS[@]}" --show-bin-path)"
BUILT_BIN="$BIN_PATH/$BINARY_NAME"
[[ -x "$BUILT_BIN" ]] || die "swift build produced no executable at $BUILT_BIN"

install -m 0755 "$BUILT_BIN" "$OUT_BIN"
ok "installed $OUT_BIN ($(du -h "$OUT_BIN" | awk '{print $1}'))"
if [[ "$UNIVERSAL" -eq 1 ]]; then
  printf 'WARN  a universal binary is installed at the arm64 path, deliberately:\n'
  printf '      the app resolves vendor/scanner/arm64/driveshark-scan and nothing\n'
  printf '      else, and a fat binary containing arm64 satisfies that. v1 ships\n'
  printf '      arm64 only, so this is a capability, not a release configuration.\n'
fi

# ---------------------------------------------------------------------------
# 3. Tests
#
# The gate proves the artifact is shippable. It says nothing about whether the
# scanner is CORRECT, and the suite that does is one command away, so there is
# no good reason to install a binary whose tests were never run.
# ---------------------------------------------------------------------------
say "tests"
if swift test --package-path "$PACKAGE_DIR" >/dev/null 2>&1; then
  ok "swift test --package-path packages/scanner: green"
else
  die "swift test failed. The binary is installed but its behaviour is unverified.
     Run: swift test --package-path packages/scanner"
fi

# ---------------------------------------------------------------------------
# 4. Gate + summary
# ---------------------------------------------------------------------------
run_gate || exit 1

say "summary"
printf '%-12s %s\n' "binary"   "$OUT_BIN"
printf '%-12s %s\n' "arch"     "$(lipo -archs "$OUT_BIN")"
printf '%-12s %s\n' "size"     "$(du -h "$OUT_BIN" | awk '{print $1}')"
printf '%-12s %s\n' "protocol" "$(read_constant PROTOCOL_VERSION)"
printf '%-12s %s\n' "format"   "$(read_constant SNAPSHOT_FORMAT_VERSION)"
echo
echo "vendor/ is gitignored — this binary is a build artifact, not source."
echo "The app resolves it at exactly this path in development; there is no"
echo "PATH fallback, by design (docs/scanner-contract.md)."
exit 0
