# The scanner contract

**Frozen.** Every message type, field name, exit code, path and rule below is
fixed. Prose may be improved; values may not, except by an explicit decision
recorded in the same commit that changes them — and mirrored into
[`snapshot-format.md`](snapshot-format.md), the other artefact the two halves
share, and into both sides of the lockstep constants below.

This document is the whole agreement between `packages/scanner` (Swift) and
`packages/engine` (TypeScript). Someone should be able to implement either side
against it without reading the other.

## The process model: one shot, then exit

`driveshark-scan` is **spawned per scan, writes the snapshot, and exits.** There
is no resident scanner, no daemon, no socket, no long-lived handshake.

This is the ffmpeg pattern, and it is chosen against the `calibre-server`
pattern that BooksyBear inherited with its eyes open. A resident child process
brings supervision, health polling, port or socket allocation, restart policy,
orphan reaping, and a state machine describing whether the thing is up — all of
which BooksyBear needed and all of which DriveShark would be paying for
nothing, because a scan has a beginning and an end and nothing to keep warm
between them.

The one-shot rule holds for every operation, not just the big scan:

| Operation | Invocation |
|---|---|
| Full scan | `driveshark-scan scan <path>` |
| Subtree rescan | `driveshark-scan scan --root <path>` |
| Deletion re-stat | `driveshark-scan stat <paths…>` |

Of those, `stat <paths…>` and `scan --root` are the spellings the frozen spec
gives verbatim; the plain full-scan form follows from them and is confirmed when
the argument parser lands.

The re-stat is worth naming explicitly. A snapshot can be minutes old by the
time the user empties the collector, and a file may have moved, grown or gone.
So deletion re-stats immediately beforehand — and it does so through a **new
one-shot process**, not through a scanner kept alive since the scan. The process
model has no exceptions to remember.

Every invocation crashes independently, is cancelled by a signal, and cannot
leak state into the next one. A scan that wedges is one `SIGTERM` from being
gone.

## The wire: NDJSON on stdout, human text on stderr

**stdout is strict NDJSON.** One JSON object per line, newline-delimited, no
framing header, no pretty-printing, no blank lines, no banner. **Every line
carries `v: 1` and `t`** — the protocol version and the message type — so no
line is interpretable only in the context of the one before it.

**stderr is human text.** It is for a person reading a terminal or a crash log.
It is **never parsed and never merged into stdout.**

Keeping them apart is what makes the strictness enforceable, and the strictness
is the point: **a non-JSON line on stdout is a protocol violation, and a test
asserts on it.** The failure this prevents is the one every subprocess protocol
eventually meets — a stray `print`, a Swift runtime warning, a dyld message —
arriving in the middle of the stream and being handled by a parser that has
learned to skip things it does not understand. A parser that skips garbage is a
parser that will one day skip a real message. This one refuses.

### Message types

#### `hello` — the first line, before any work

```
{v, t, protocolVersion: 1, binary, pid, capabilities: {
  cloneMapping: bool,
  fullDiskAccess: "granted" | "denied" | "unknown"
}}
```

Emitted before the scanner touches the filesystem. The TypeScript side **refuses
on `protocolVersion` mismatch** and ends the scan rather than proceeding on a
protocol it does not implement.

Exit code `2` (refused) is the scanner's own version-mismatch path, for the case
where it is the side that cannot honour what it was asked for. The two are
separate refusals in opposite directions, and a scan aborted by the TypeScript
side does not necessarily produce an exit `2` — which of the two ends the process
in that case is settled when the spawn path lands in Phase 1.

**This is the packaging-regression detector**, and it is the highest-value
message in the protocol. `binary` is the absolute path of the executable that is
actually running. When a build ships a stale scanner, or the app resolves to a
development binary that was never in the bundle, or the Swift half is rebuilt
while the TypeScript half is not, this line says so in the first few
milliseconds — instead of the symptom arriving an hour later as wrong numbers on
a chart, which is indistinguishable from an accounting bug.

`capabilities.cloneMapping` reports `VOL_CAP_FMT_CLONE_MAPPING` for the target
volume. It is measured, not assumed: on the research machine it read `no` on both
`/` and `/System/Volumes/Data`, which is why clone imprecision has to be
disclosed in the UI rather than corrected for. `fullDiskAccess` has three states
because "unknown" is honest — the scanner can be certain it was refused, or
certain it read a protected path, and in between it should not guess.

#### `volume`

```
{root, container, containerUsed, free, freePurgeable, source: "diskutil" | "statfs"}
```

The container-level truth the whole reconciliation rests on. `containerUsed` is
capacity in use by volumes, not any single volume's used figure — on modern
macOS the startup "disk" is a container of several volumes and `df /` reports
about 12 GB, which is meaningless as a disk-usage number
(`FILESYSTEM-SEMANTICS.md` §1).

**`source` is recorded because the fallback is dangerous.** `diskutil` is the
container truth; `statfs` is what remains when it is unavailable, and it
under-reports. An under-reported `containerUsed` flows straight into
`containerUsed − Σattributed − hidden`, so a silent fallback would poison the
hidden-space arithmetic and present as a negative residual with no cause
attached. Recording the source makes the cause available at the point the number
looks wrong.

#### `progress`

```
{entries, dirs, bytes, denied, elapsedMs}
```

**Throttled to at most 10 Hz. A counter, never a tree.** No partial structure, no
current path, no per-directory events. The UI shows motion and a rate; it does
not attempt to draw anything from this. A progress channel that carries structure
becomes a second, worse copy of the snapshot format, and a scan emitting a
message per directory spends real time in JSON encoding.

`denied` is a first-class counter rather than a warning, because without Full
Disk Access it is the number that explains the entire result.

#### `top`

```
{tops: [{name, bytes}]}
```

Per-top-level-directory subtotals, so the UI can fill in during the scan rather
than showing a bar for fifty seconds. It is a preview of the outcome, not
a data source: the chart is drawn from the snapshot.

#### `warn`

```
{code, count, sample}
```

**Aggregated, never one line per occurrence.** A scan without Full Disk Access
produces tens of thousands of `EPERM`s; one line each would dwarf the real
protocol, cost more time than the failures did, and bury the one warning that
mattered. `sample` carries a single representative so the warning is actionable.

#### `done`

```
{snapshot, nodeCount, attributedBytes, hiddenBytes, peakRssBytes, walkMs, serializeMs}
```

The final line of a successful scan. `snapshot` is the path of the file written.

**The scanner self-measures its own exit criteria.** `peakRssBytes` comes from
`getrusage`, and `walkMs` and `serializeMs` are separated because they fail for
different reasons and are fixed by different work. The performance targets are
therefore observable from the wire on every real scan a user runs, not only under
a benchmark harness — which is the difference between knowing the scanner is
still fast and believing it.

#### `cancelled` and `error`

`cancelled` is the last line after a `SIGTERM`; the process then exits **130**.
`error` reports a failure the scanner cannot continue past, and the process
exits **1**. Payloads, frozen by orchestrator decision at the end of Phase 1
(the Sc agent's proposal, accepted as proposed):

```
cancelled  {entries, elapsedMs}
error      {code, message}        code is stable and machine-readable
```

### Framing

Newline-delimited, with a **1 MB maximum line guard**. A line longer than that is
a protocol violation and the reader refuses rather than buffering — an unbounded
line buffer fed by a child process is a way to run the parent out of memory, and
no legitimate message in this protocol is anywhere near 1 MB.

### Cancellation

`SIGTERM` sets an **atomic flag, which is checked between `getattrlistbulk`
batches** (each at most 256 KB). Cancellation is therefore bounded by the time of
one batch rather than by the size of the volume, and it never interrupts a
syscall mid-flight or leaves the arena half-updated.

**The writer aborts and unlinks the partial file.** A cancelled scan leaves
nothing behind. Combined with the snapshot header being zeroed until close
(`snapshot-format.md`), there is no path by which a partial snapshot is later
read as a whole one.

### Developer subcommands sit outside the frozen message list

`version`, `probe`, `bench` and `fixture` are development and gate tooling, not
the product scan path. They obey the wire discipline — strict NDJSON on stdout,
human text on stderr — and emit their own message types (`version`, `probe`,
`bench`, `fixture`), which are **not frozen**: they may grow or change without a
protocol bump, because nothing in the app parses them. The frozen list above is
the contract for `scan`, `stat` and `volumes` only.

A consequence worth stating: since stdout is NDJSON always, `--json` on a
developer subcommand cannot mean "JSON instead of text". It means **suppress the
human stderr summary**; stdout is NDJSON regardless. (Orchestrator ruling,
end of Phase 1.)

#### `volumes` — promoted: the picker's source of truth (Phase 3 ruling)

The picker renders from this message, so "may change without a protocol bump"
stopped being true for it. Its shape:

```
{v, t, volumes: [{mountPoint, device, fileSystem, volumeSize, volumeFree,
                  readOnly, local, sealedSnapshot?, container, containerUsed,
                  free, freePurgeable, source, cloneMapping, sealed,
                  sparseFiles, hardlinks}],
 fullDiskAccess}
```

`mountPoint`, `volumeSize`, `readOnly` and `local` are **frozen** — the picker
renders from them and they may not be renamed or removed. `sealedSnapshot` is
true on the sealed system root (`/`), whose ~12 GB figure is meaningless as
disk usage — the fact travels beside the data rather than in prose a picker
author has to have read; the user's bytes are on the Data twin. The remainder
are diagnostic and additive. `cloneMapping`/`sealed`/`sparseFiles`/`hardlinks`
are tri-state strings (`"yes"`/`"no"`/`"unknown"`), never booleans, because
"the volume did not say" is a third answer.

**The scanner reports every mount, unfiltered; the picker filters** (on
`readOnly`, `local`, `sealedSnapshot`) — a filtered list cannot be
un-filtered, and a diagnostic consumer wants all ten mounts a real Mac has.

#### `stat` — promoted: the delete path's re-stat (Phase 3 ruling)

Load-bearing, not diagnostic: Node's `fs.lstat` exposes **no `st_flags` on
macOS at all**, so this subcommand is the only honest source of the immutable
and SIP answers, and the delete path **refuses outright when it is absent**
rather than falling back to a guard that cannot see. Per requested path, one
entry:

```
found     {path, exists: true, device, inode, allocated, apparent,
           immutable, deletable, isDirectory, flags…}
missing   {path, exists: false, errno, error}      exits 0 — a missing file
                                                   is a successful answer
```

Frozen: `path`, `exists`, `device`, `inode`, `allocated`, `immutable`. The
rest is additive. Consumers **join results by `path`, never by index** —
operands beginning with `--` are filtered before the run, so the result array
can be shorter than the request, and zipping would attribute one file's
liveness to another inside the function that decides what to delete.
`deletable` does not consider `dataless` and is advisory only. Known-open
(recommended, queued for Phase 4): `inode` crosses as a JSON number; past
2^53 two inodes could compare equal on the path that decides deletion —
emitting it as a decimal string closes that outright.

## Binary resolution, and why there is no PATH fallback

The TypeScript side resolves the scanner in exactly this order:

1. `$DRIVESHARK_SCANNER`, if set
2. `vendor/scanner/arm64/driveshark-scan` in development, or
   `Contents/Resources/scanner/driveshark-scan` when packaged
3. **Hard error.**

**There is no PATH fallback, and that is a deliberate refusal of a convenience.**
A PATH hit is almost always a stale development build on the developer's own
machine — which means the one configuration guaranteed never to reproduce the
user's problem is also the one that silently keeps working. Worse, it makes the
packaging failure invisible: an app that shipped without its scanner would find
one on the machine of everybody who could have caught it, and fail only for
users.

The env var is set as an **import-time side effect in `scanner-paths.ts`**, which
is **imported first**, sets the variable **only if unset**, and performs **no
existence check**.

Each of those is load-bearing. Import-time, so no code path can run before the
resolution is decided. Set-if-unset, so `$DRIVESHARK_SCANNER` remains the
override that a developer or a test can rely on. And **no existence check,
because the goal is to fail loud rather than fall through** — a missing binary
must surface as a spawn error naming the exact path that was expected, not as a
resolution step that quietly moves on to the next candidate.

## Semantics the scanner guarantees

All of these come from `FILESYSTEM-SEMANTICS.md`, which is the measured research
this contract encodes. They are guarantees, not implementation notes: the
TypeScript side reasons from them and the tests assert them.

- **Allocated sizes** (`ATTR_FILE_ALLOCSIZE`), never apparent sizes. Apparent
  size appears only in per-file detail, clearly labelled. §2.
- **The startup volume is scanned by walking `/System/Volumes/Data`**, which is
  where the user's bytes physically are. `/` is a read-only sealed snapshot. §1.
- **`SF_FIRMLINK` entries are skipped, with an `st_dev`-change backstop.** The
  user-visible filesystem is a firmlink merge, so walking both `/` and the Data
  volume counts the same bytes twice. A child whose `st_dev` differs from its
  parent's is a mount crossing and stops the walk. §1.
  **Measured amendment (Phase 2): `lstat` CANNOT see a firmlink, and for the
  `/usr/share/*` firmlinks the `st_dev` backstop fails too.** Path resolution
  follows the firmlink, so `lstat` and single-file `getattrlist` both report
  the target's flags (`SF_FIRMLINK` absent); only `getattrlistbulk` **on the
  parent directory** returns the entry's own flags with the bit set. And a
  firmlink and its Data-volume twin can be the same inode on the same device,
  so no `st_dev` change occurs. Both of this contract's mechanisms therefore
  fail from the `lstat` side — which is how the ReferenceWalker double-counted
  `/usr/share/snmp` from M0 until Phase 2. An oracle or any lstat-based walker
  must read `/usr/share/firmlinks` instead; the product walker is safe because
  it enumerates through `getattrlistbulk`.
- **Hardlinks are deduplicated by `(dev, ino)`.** **Totals are deterministic;
  per-path attribution is documented as unstable under concurrency** — whichever
  path is reached first receives the bytes, and with a concurrent walk that is
  not fixed between runs. The total is right every time and the same file may
  appear under a different one of its names. That is a disclosed limitation, not
  a bug to be fixed by serialising the walk.
- **The scanner never `open()`s anything but directories.** `O_RDONLY |
  O_DIRECTORY | O_NOFOLLOW` — the `O_NOFOLLOW` added by orchestrator decision at
  the end of Phase 1: it closes the TOCTOU window where a directory is swapped
  for a symlink between the `lstat` and the descend, at zero cost, since the
  walk never descends into symlinks anyway. The flags appear in **exactly one
  file**, enforced by a grep test. That
  single constraint is the **structural proof that no `SF_DATALESS` file is ever
  materialized**: opening an iCloud-evicted file triggers a download, so a disk
  scanner with a stray `open()` can silently pull gigabytes over a metered
  connection while claiming to only be looking. Nothing about a code review
  guarantees this property; a grep over one file does. §2.
  **Clarified (Phase 2 ruling): the dataless guarantee is a READ-path
  property.** The snapshot writer must create its output file, so
  `SnapshotFile.swift` is a second permitted `open()` site with a *tighter*
  allowlist rather than an exemption: it may not name the read flags, may not
  contain any read call, and creates with `O_EXCL`. The read path remains
  exactly one file. Also ruled: when free space is short the scanner **warns
  with the byte figures and names `--compact`** rather than auto-engaging it —
  engaging post-walk would require a second full walk, silently doubling scan
  time; the app can offer a compact rescan instead.
- **Symlinks are `lstat`ed and never followed.** They count as the link itself,
  near zero bytes. Cyclic symlinks are therefore not a case to handle. §8.
- **A directory contributes zero bytes of its own metadata.** Orchestrator
  ruling, end of Phase 1: the research (§8) calls ignoring it fine and
  conventional, and `getattrlistbulk` returns no `fileattr` fields for
  directories at all, so the concurrent walker cannot cheaply do otherwise. The
  rule exists so the oracle and the product walker agree **by definition rather
  than by the coincidence that APFS directories report `st_blocks = 0`** — the
  `ReferenceWalker` must count directories as zero too, on every filesystem.
  Whatever a directory's own blocks actually held lands in the parent's fold
  residual, which is where unattributed bytes belong.
- **Container-level numbers come from `diskutil info -plist`.** It is the
  container truth the research cross-checks against (§10); §1 has why a single
  volume's own figures will not do.
- **The reconciliation invariant is `containerUsed − Σattributed − hidden ≈ 0`,**
  checked on every real scan. **A negative residual is a double-count bug and is
  surfaced loudly in debug builds** rather than clamped to zero (§6). The
  incumbent shows what the alternative looks like: its top-level rows sum to
  roughly 17 GB more than its own stated total while `hidden space` reads 0
  (§1). Clamping explains the zero. It does not explain the over-count, whose
  cause the research leaves explicitly unconfirmed with firmlink and hardlink
  double-counting as the leading candidate — which is the point. Even the
  commercial reference does not reconcile, so treat this invariant as something
  to earn rather than something that will fall out.

## Lockstep

Two files declare the same constants, and neither is generated from the other:

- `packages/scanner/Sources/DriveSharkCore/Protocol.swift`
- `packages/engine/src/wire/constants.ts`

Both carry `PROTOCOL_VERSION`, `SNAPSHOT_FORMAT_VERSION`, `RECORD_SIZE` and the
field offsets. **`protocol-lockstep.test.ts` greps the Swift file and asserts
equality.**

A grep across a language boundary is unusual and it is the right tool here.
Code-generating one side from the other would put a build step between a
one-character change and its consequence, and the failure this guards against is
not "the generator was not run" — it is a developer editing one side while
reasoning correctly about only that side. The test turns a wrong number in a
32-byte struct, which would present as a corrupted chart, into a red gate on the
commit that caused it.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | ok |
| 1 | error |
| 2 | refused (version mismatch) |
| 3 | reconciliation drift |
| 130 | cancelled |

`2` and `3` are separated from the general `1` on purpose. A version mismatch is
a packaging or lockstep problem and is fixed by rebuilding; reconciliation drift
means the numbers did not add up and is fixed by finding the double-count. Those
are different investigations, and an exit code that distinguishes them is
available to a script, a test and a bug report alike.

`130` is the conventional shell code for an interrupted process (`128 + SIGINT`).
Cancellation here is delivered by `SIGTERM` rather than `SIGINT`, and the exit
code is `130` regardless, because what a script, a shell and a log reader take
from it is "the user stopped this", which is exactly what happened.
