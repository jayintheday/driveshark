#!/usr/bin/env bash
#
# gate-scanner.sh — the M1 exit criteria, run against a REAL volume.
#
# WHY THIS EXISTS, AND WHY IT IS NOT scripts/build-scanner.sh.
#   build-scanner.sh proves the ARTIFACT is shippable: one arch, no foreign
#   dylibs, versions matching the source it was built from. It says nothing
#   about whether the scanner is fast enough, frugal enough, or right.
#
#   This script is the other half, and every assertion is a number from
#   docs/tasks.md that would otherwise be a target nobody measured. It runs the
#   product binary against a real volume — not a fixture, not a benchmark
#   harness — because the failures it looks for only appear at real scale:
#   an arena that fits a fixture and not eight million nodes, a cancel that is
#   bounded by a batch on a small directory and by a subtree on a big one, a
#   reconciliation that balances until a firmlink is involved.
#
# THE GATES
#   1. wall time      a full scan of the target volume, under GATE_MAX_SECONDS
#   2. peak RSS       under GATE_MAX_RSS_MB, from the scanner's own getrusage
#   3. cancel latency under GATE_MAX_CANCEL_MS, measured by the scanner itself
#   4. determinism    two consecutive scans agree on every total
#   5. reconciliation containerUsed - attributed - hidden == 0, EXACTLY
#
# Gate 5 is arithmetic the scanner performs, so it can only fail if the scanner
# contradicts itself — which is the point. It is cheap, and a scanner whose own
# `done` line does not balance has a bug that no other check would name.
# A NEGATIVE hidden is checked separately and is a double-count bug: the scanner
# exits 3 for it on its own.
#
# Usage:
#   bash scripts/gate-scanner.sh                 gate the Data volume
#   bash scripts/gate-scanner.sh --root <path>   gate some other subtree
#   bash scripts/gate-scanner.sh --quick         skip the determinism rerun
#
# Env overrides (for a slower machine, or a deliberately tighter run):
#   GATE_MAX_SECONDS   default 60
#   GATE_MAX_RSS_MB    default 600
#   GATE_MAX_CANCEL_MS default 200
#   GATE_MAX_DRIFT_PERCENT  default 1.0 (live-volume churn between two scans)
#   GATE_SCANNER       path to the binary (default vendor/scanner/arm64)

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

SCANNER="${GATE_SCANNER:-$ROOT/vendor/scanner/arm64/driveshark-scan}"

# /System/Volumes/Data, because that is where the user's bytes physically are:
# `/` is a read-only sealed snapshot and `df /` reports about 12 GB, which is
# meaningless as a disk-usage number (FILESYSTEM-SEMANTICS.md section 1).
TARGET="/System/Volumes/Data"
QUICK=0

MAX_SECONDS="${GATE_MAX_SECONDS:-60}"
MAX_RSS_MB="${GATE_MAX_RSS_MB:-600}"
MAX_CANCEL_MS="${GATE_MAX_CANCEL_MS:-200}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --root)    TARGET="$2"; shift 2 ;;
    --quick)   QUICK=1; shift ;;
    -h|--help) sed -n '1,40p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "ERROR: unknown argument: $1" >&2; exit 2 ;;
  esac
done

say()  { printf '\n==== %s ====\n' "$*"; }
ok()   { printf 'OK    %s\n' "$*"; }
info() { printf 'INFO  %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*"; FAILURES=$((FAILURES + 1)); }

FAILURES=0
WORK="$(mktemp -d "${TMPDIR:-/tmp}/driveshark-gate.XXXXXX")"
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

# ---------------------------------------------------------------------------
# Preflight
# ---------------------------------------------------------------------------
say "preflight"

[[ -x "$SCANNER" ]] || {
  printf 'ERROR: no scanner at %s\n' "$SCANNER" >&2
  printf '       Run: bash scripts/build-scanner.sh\n' >&2
  exit 1
}
ok "scanner: $SCANNER"

[[ -d "$TARGET" ]] || { printf 'ERROR: %s is not a directory\n' "$TARGET" >&2; exit 1; }
ok "target: $TARGET"

# Full Disk Access changes the RESULT, not just the speed: without it, tens of
# thousands of subtrees are refused and their bytes land in hidden space. A gate
# run without it is still meaningful — it must not crash, must still reconcile —
# but the numbers describe a smaller walk, and saying so is the difference
# between a measurement and a claim.
FDA="$("$SCANNER" version 2>/dev/null | sed -nE 's/.*"fullDiskAccess":"([a-z]+)".*/\1/p' | head -1)"
info "full disk access: ${FDA:-unknown}"
if [[ "$FDA" != "granted" ]]; then
  printf 'WARN  without Full Disk Access this gate walks a smaller tree than a user would.\n'
  printf '      The timing and RSS numbers are lower bounds, not the numbers to publish.\n'
fi

# Extract one number from a `done` line.
field() {
  python3 -c "
import json,sys
line = sys.stdin.read().strip()
if not line:
    print('MISSING'); raise SystemExit
try:
    print(json.loads(line)['$1'])
except Exception:
    print('MISSING')
"
}

# Captures the whole NDJSON stream, so `volume` and `done` can be read from THE
# SAME SCAN. Reading containerUsed from a separate `volumes` invocation was the
# first version of this script and it was wrong: 375 MB of ordinary disk churn
# happened between the two commands, and the gate reported it as a
# reconciliation failure in the scanner.
run_scan() {
  local out="$1"; local stream="$2"; shift 2
  "$SCANNER" scan "$TARGET" --out "$out" --json "$@" >"$stream" 2>"$WORK/stderr.txt"
}

# ---------------------------------------------------------------------------
# 1 + 2 + 5. One scan: wall time, RSS, and the reconciliation it reports.
# ---------------------------------------------------------------------------
say "scan 1: timing, memory, reconciliation"

START="$(python3 -c 'import time; print(time.monotonic())')"
run_scan "$WORK/first.dsks" "$WORK/first.ndjson"
END="$(python3 -c 'import time; print(time.monotonic())')"
DONE1="$(grep '"t":"done"' "$WORK/first.ndjson" | tail -1)"

if [[ -z "$DONE1" ]]; then
  printf 'FAIL  the scan emitted no `done` line. stderr:\n' ; sed 's/^/      /' "$WORK/stderr.txt" | tail -20
  printf '\ngate FAILED\n' >&2
  exit 1
fi

WALL="$(python3 -c "print(f'{$END - $START:.2f}')")"
NODES="$(printf '%s' "$DONE1" | field nodeCount)"
ATTRIBUTED="$(printf '%s' "$DONE1" | field attributedBytes)"
HIDDEN="$(printf '%s' "$DONE1" | field hiddenBytes)"
RSS="$(printf '%s' "$DONE1" | field peakRssBytes)"
WALK_MS="$(printf '%s' "$DONE1" | field walkMs)"
SERIALIZE_MS="$(printf '%s' "$DONE1" | field serializeMs)"
SNAPSHOT="$(printf '%s' "$DONE1" | field snapshot)"

RSS_MB="$(python3 -c "print(f'{$RSS/1048576:.1f}')")"
SNAPSHOT_MB="$(python3 -c "
import os
try: print(f'{os.path.getsize(\"$SNAPSHOT\")/1048576:.1f}')
except Exception: print('0')
")"

info "nodes        $NODES"
info "attributed   $ATTRIBUTED bytes"
info "hidden       $HIDDEN bytes"
info "walk         $WALK_MS ms"
info "serialize    $SERIALIZE_MS ms"
info "wall         $WALL s"
info "peak RSS     $RSS_MB MB"
info "snapshot     $SNAPSHOT_MB MB"

# (1) wall time
if python3 -c "raise SystemExit(0 if $WALL < $MAX_SECONDS else 1)"; then
  ok "wall time ${WALL}s is under ${MAX_SECONDS}s"
else
  fail "wall time ${WALL}s exceeds the ${MAX_SECONDS}s budget
      walk was ${WALK_MS} ms and serialize ${SERIALIZE_MS} ms. If serialize dominates,
      the per-directory child sorts are the thing to parallelise; if walk does,
      sweep --threads (the default is clamp(cores, 4, 8); 16 was measurably worse)."
fi

# (2) peak RSS
if python3 -c "raise SystemExit(0 if $RSS_MB < $MAX_RSS_MB else 1)"; then
  ok "peak RSS ${RSS_MB} MB is under ${MAX_RSS_MB} MB"
else
  fail "peak RSS ${RSS_MB} MB exceeds the ${MAX_RSS_MB} MB budget
      The arena is 32 bytes a node plus the name blob. At $NODES nodes that is the
      floor; --compact folds files under 64 KiB into per-directory aggregates and
      preserves every total exactly."
fi

# (5) the scanner's own arithmetic must balance.
#     containerUsed comes from the `volume` line, so this checks the two messages
#     against each other rather than checking `done` against itself.
# From the SAME scan's `volume` line. containerUsed moves as the disk is used,
# so the only number that can reconcile with this scan's `done` is the one this
# scan itself read, at the moment it read it.
CONTAINER_USED="$(grep '"t":"volume"' "$WORK/first.ndjson" | tail -1 | field containerUsed)"

# The manifest's own account of what kind of scan this was. Read out of the
# .dsks rather than inferred, because the whole point of `volume.scanKind` is
# that the scanner states the fact instead of leaving every consumer to
# re-derive it from the root path.
MANIFEST_SCAN_KIND="$(python3 -c "
import json, struct, sys
try:
    with open('$WORK/first.dsks', 'rb') as f:
        header = f.read(128)
        offset, length = struct.unpack_from('<QQ', header, 48)
        f.seek(offset)
        print(json.loads(f.read(length))['volume'].get('scanKind', '(absent)'))
except Exception as error:
    print(f'unreadable: {error}')
")"
info "manifest volume.scanKind: $MANIFEST_SCAN_KIND"

# Hidden space is a VOLUME-scan concept (orchestrator ruling, Phase 3), so the
# reconciliation invariant only applies when the target IS a volume root. For a
# folder the scanner reports hiddenBytes 0 on purpose, and
# containerUsed - attributed - 0 is then just "the rest of the disk" rather than
# a residual worth asserting on.
#
# Detected with statfs, not by comparing a path's st_dev with its parent's:
# that comparison (which is what os.path.ismount does) reports
# /System/Volumes/Data as NOT a mount point on a firmlink-merged APFS volume.
TARGET_IS_VOLUME_ROOT="$(python3 -c "
import subprocess, os
target = os.path.realpath('$TARGET')
try:
    out = subprocess.run(['/bin/df', '-P', target], capture_output=True, text=True, check=True).stdout
    mount = out.splitlines()[1].split(None, 5)[5].strip()
    print('yes' if os.path.realpath(mount) == target else 'no')
except Exception:
    print('unknown')
")"
info "target is a volume root: $TARGET_IS_VOLUME_ROOT"

if [[ "$TARGET_IS_VOLUME_ROOT" == "no" ]]; then
  printf 'SKIP  reconciliation: %s is a folder, and hidden space is a volume-scan concept\n' "$TARGET"
  if [[ "$HIDDEN" != "0" ]]; then
    fail "a folder scan reported hiddenBytes=$HIDDEN; the ruling requires 0"
  else
    ok "the folder scan reported hiddenBytes 0, as the ruling requires"
  fi
  if [[ "$MANIFEST_SCAN_KIND" == "folder" ]]; then
    ok "the manifest records scanKind folder"
  else
    fail "a folder target wrote scanKind '$MANIFEST_SCAN_KIND'; it must be 'folder'
      The wheel draws the full circle for a folder and the container's fill
      fraction for a volume, so this key decides what the user sees."
  fi
elif [[ "$CONTAINER_USED" == "MISSING" ]]; then
  printf 'WARN  could not read containerUsed for %s; skipping the reconciliation gate\n' "$TARGET"
else
  RESIDUAL="$(python3 -c "print($CONTAINER_USED - $ATTRIBUTED - $HIDDEN)")"
  info "containerUsed $CONTAINER_USED"
  info "residual      $RESIDUAL (containerUsed - attributed - hidden)"
  if [[ "$MANIFEST_SCAN_KIND" == "volume" ]]; then
    ok "the manifest records scanKind volume"
  else
    fail "a volume target wrote scanKind '$MANIFEST_SCAN_KIND'; it must be 'volume'"
  fi
  if [[ "$RESIDUAL" == "0" ]]; then
    ok "reconciliation is exact"
  else
    fail "reconciliation is off by $RESIDUAL bytes
      containerUsed - attributed - hidden must be EXACTLY zero. It is arithmetic the
      scanner performs, so a non-zero residual means the volume and done lines
      disagree about the same scan."
  fi
  # A negative residual is the dangerous one and the scanner exits 3 for it, but
  # the gate says so too because a reader of this log should not have to know
  # exit codes.
  if python3 -c "raise SystemExit(0 if $HIDDEN < 0 else 1)"; then
    fail "hidden space is NEGATIVE ($HIDDEN): the walk attributed more bytes than the
      container holds. That is a double-count, not a rounding error. Firmlink and
      hardlink double-counting are the leading candidates."
  else
    ok "hidden space is non-negative"
  fi
fi

# ---------------------------------------------------------------------------
# 3. Cancellation latency, measured by the scanner itself.
# ---------------------------------------------------------------------------
say "cancellation"

# The delay is a FRACTION OF THE MEASURED SCAN, not a constant. A fixed 1500 ms
# is fine against a volume and useless against a folder that finishes in 112 ms:
# the scan completes first, writes its snapshot, and the gate then reports a
# missing cancellation and a file left behind — two failures that are entirely
# the harness's fault.
CANCEL_AFTER_MS="$(python3 -c "print(max(200, int($WALL * 1000 * 0.25)))")"
SCAN_MS="$(python3 -c "print(int($WALL * 1000))")"

if python3 -c "raise SystemExit(0 if $SCAN_MS < 600 else 1)"; then
  printf 'SKIP  cancellation: the scan finishes in %s ms, too fast to cancel mid-flight.\n' "$SCAN_MS"
  printf '      Cancellation latency is bounded by one getattrlistbulk batch, so it is\n'
  printf '      measured against a target big enough to still be walking.\n'
  CANCEL_MS=""
  CANCEL_SKIPPED=1
else
CANCEL_SKIPPED=0
info "requesting cancellation after ${CANCEL_AFTER_MS} ms of a ${SCAN_MS} ms scan"
CANCEL_OUT="$("$SCANNER" scan "$TARGET" --out "$WORK/cancelled.dsks" --cancel-after "$CANCEL_AFTER_MS" 2>&1 >/dev/null || true)"
CANCEL_MS="$(printf '%s\n' "$CANCEL_OUT" | sed -nE 's/^cancel latency: ([0-9.]+) ms$/\1/p' | head -1)"

if [[ -z "$CANCEL_MS" ]]; then
  fail "the cancelled scan reported no latency. stderr was:
$(printf '%s\n' "$CANCEL_OUT" | sed 's/^/      /' | head -10)"
else
  info "cancel latency ${CANCEL_MS} ms"
  if python3 -c "raise SystemExit(0 if $CANCEL_MS < $MAX_CANCEL_MS else 1)"; then
    ok "cancel latency ${CANCEL_MS} ms is under ${MAX_CANCEL_MS} ms"
  else
    fail "cancel latency ${CANCEL_MS} ms exceeds ${MAX_CANCEL_MS} ms
      Cancellation is checked BETWEEN getattrlistbulk batches, so it is bounded by
      one 256 KB read. A latency far above that means something is checking the
      flag less often than once a batch."
  fi
fi

# The contract: a cancelled scan leaves NOTHING behind.
if [[ -e "$WORK/cancelled.dsks" ]]; then
  fail "a cancelled scan left $WORK/cancelled.dsks behind; it must unlink the partial file"
else
  ok "the cancelled scan left no file"
fi
fi

# ---------------------------------------------------------------------------
# 4. Determinism: two consecutive scans of a quiet volume agree on the totals.
# ---------------------------------------------------------------------------
if [[ "$QUICK" -eq 1 ]]; then
  say "determinism"
  printf 'SKIP  --quick\n'
else
  say "scan 2: determinism"
  run_scan "$WORK/second.dsks" "$WORK/second.ndjson"
  DONE2="$(grep '"t":"done"' "$WORK/second.ndjson" | tail -1)"
  if [[ -z "$DONE2" ]]; then
    fail "the second scan emitted no done line"
  else
    ATTRIBUTED2="$(printf '%s' "$DONE2" | field attributedBytes)"
    NODES2="$(printf '%s' "$DONE2" | field nodeCount)"
    info "second scan: $NODES2 nodes, $ATTRIBUTED2 bytes"

    # TOTALS only. Per-path hardlink attribution is documented as unstable under
    # concurrency — whichever path is reached first gets the bytes — so a check
    # demanding identical files would be asserting something the design
    # explicitly refuses to provide.
    #
    # AND A TOLERANCE, because "byte-identical totals" is not a property any
    # scanner can offer on a LIVE volume: the disk is being written to while it
    # is measured, and two scans a minute apart legitimately differ. Measured
    # here during development, on a machine running five other build agents:
    # 377 MB of drift, 0.045%, with an identical node count. That is the disk
    # changing, not the walker racing.
    #
    # The strict form of this property is tested where it can hold: the unit
    # suite walks an unchanging fixture and asserts identical totals across
    # every pool size from 1 to 8. A race large enough to matter would move the
    # total by far more than the threshold below.
    DRIFT_PERCENT="$(python3 -c "
first, second = $ATTRIBUTED, $ATTRIBUTED2
print(f'{abs(second - first) * 100 / max(first, 1):.4f}')
")"
    DRIFT_BYTES="$(python3 -c "print(abs($ATTRIBUTED2 - $ATTRIBUTED))")"
    info "drift $DRIFT_BYTES bytes (${DRIFT_PERCENT}% of the total)"
    if [[ "$ATTRIBUTED" == "$ATTRIBUTED2" ]]; then
      ok "both scans attributed exactly $ATTRIBUTED bytes"
    elif python3 -c "raise SystemExit(0 if $DRIFT_PERCENT < ${GATE_MAX_DRIFT_PERCENT:-1.0} else 1)"; then
      ok "totals agree within ${GATE_MAX_DRIFT_PERCENT:-1.0}% (${DRIFT_PERCENT}%), consistent with a live volume"
    else
      fail "attributed bytes moved by ${DRIFT_PERCENT}%: $ATTRIBUTED then $ATTRIBUTED2
      That is far more than a live volume explains. Suspect a race in the walker;
      the fixture-tree determinism test is the place to reproduce it."
    fi
    if [[ "$NODES" == "$NODES2" ]]; then
      ok "both scans found $NODES nodes"
    else
      printf 'WARN  node count moved between scans: %s then %s (a live volume changes)\n' "$NODES" "$NODES2"
    fi
  fi
fi

# ---------------------------------------------------------------------------
say "summary"
printf '%-14s %s\n' "target"     "$TARGET"
printf '%-14s %s\n' "nodes"      "$NODES"
printf '%-14s %s\n' "wall"       "${WALL}s (budget ${MAX_SECONDS}s)"
printf '%-14s %s\n' "walk"       "${WALK_MS} ms"
printf '%-14s %s\n' "serialize"  "${SERIALIZE_MS} ms"
printf '%-14s %s\n' "peak RSS"   "${RSS_MB} MB (budget ${MAX_RSS_MB} MB)"
printf "%-14s %s\n" "cancel"     "${CANCEL_MS:-skipped} ms (budget ${MAX_CANCEL_MS} ms)"
printf '%-14s %s\n' "snapshot"   "${SNAPSHOT_MB} MB"
printf '%-14s %s\n' "fda"        "${FDA:-unknown}"

if [[ "$FAILURES" -ne 0 ]]; then
  printf '\ngate FAILED — %s assertion(s), see FAIL lines above\n' "$FAILURES" >&2
  exit 1
fi
printf '\ngate PASSED\n'
exit 0
