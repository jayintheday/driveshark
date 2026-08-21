# The `.dsks` snapshot format

**Frozen.** Every number, field name, offset and rule below is fixed. Prose may
be improved; values may not, except by an explicit decision recorded in the same
commit that changes them — and mirrored into
[`scanner-contract.md`](scanner-contract.md) and both halves of the lockstep
constants wherever the two overlap.

A snapshot is what `driveshark-scan` writes and what `@driveshark/engine` reads.
It is the only artefact the two halves of DriveShark share, and it is designed
around one requirement: the app must be able to lay out a sunburst over an
eight-million-node volume without loading eight million nodes.

## A snapshot is a cache, not a document

It lives in `~/Library/Caches/co.driveshark.app/snapshots/`. It is disposable by
design: the user never names one, never saves one, never opens one from Finder,
and losing the lot costs a rescan and nothing else.

That single decision buys the format its most valuable property. **There is no
migration path, and there never will be.** If a reader meets a `formatVersion`
it does not implement, it refuses in one sentence and the app rescans. No
upgrade code, no version-branching readers, no bug class where a v1 file is
misread as v2. A format that cannot be migrated can be changed freely, which is
the opposite of how document formats age.

It also means a snapshot is machine-local and privacy-bearing: its name blob is
a verbatim list of the user's file names. It is never uploaded, never attached
to an issue, and `*.dsks` is in `.gitignore`.

## Overall layout

Little-endian throughout. Four sections, each starting at an 8-byte-aligned
offset, in this order:

| Section | Size | Contents |
|---|---|---|
| Header | 128 B | magic, versions, section offsets, scan identity, timing |
| Nodes | `nodeCount` × 32 B | the tree, as an array of structs, in BFS level order |
| Names | `namesLength` B | one UTF-8 blob, no terminators |
| Manifest | `manifestLength` B | JSON: what was scanned, and the totals |

Alignment is maintained with zero padding between sections. The node array is
inherently aligned (32 is a multiple of 8); the name blob is not, so the writer
pads with zero bytes after it until the manifest starts on a multiple of 8.

A reader must use the offsets stored in the header rather than computing them.
They are knowable in the current version — the nodes always begin at 128 — but a
reader that assumes it is the one that breaks on the day `headerSize` changes,
and refusing on `formatVersion` only protects readers that actually consult the
header.

## Header

128 bytes, written twice (see below).

```
u32  magic 'DKS1' | u32 formatVersion=1 | u32 headerSize=128 | u32 flags
u32  nodeCount    | u32 rootIndex(=0)
u64  nodesOffset  | u64 namesOffset | u64 namesLength
u64  manifestOffset | u64 manifestLength
u64  scanIdLo | u64 scanIdHi | i64 startedAtMs | i64 finishedAtMs
(zero-pad to 128)
```

Which places the fields at:

| Offset | Type | Field | Note |
|---|---|---|---|
| 0 | u32 | `magic` | `'DKS1'` — the **byte sequence** `44 4B 53 31` at offset 0 is normative; read as a little-endian u32 it is `0x31534B44` |
| 4 | u32 | `formatVersion` | `1` |
| 8 | u32 | `headerSize` | `128` |
| 12 | u32 | `flags` | see below |
| 16 | u32 | `nodeCount` | |
| 20 | u32 | `rootIndex` | `0` |
| 24 | u64 | `nodesOffset` | |
| 32 | u64 | `namesOffset` | |
| 40 | u64 | `namesLength` | |
| 48 | u64 | `manifestOffset` | |
| 56 | u64 | `manifestLength` | |
| 64 | u64 | `scanIdLo` | |
| 72 | u64 | `scanIdHi` | |
| 80 | i64 | `startedAtMs` | |
| 88 | i64 | `finishedAtMs` | |
| 96 | — | reserved | 32 bytes, zero |

Every multi-byte field lands on its natural alignment, so a reader may map the
header as a struct rather than parsing it field by field.

`rootIndex` is `0` in version 1 and is stored anyway. It costs four bytes and it
removes the assumption from every reader, including the ones written later.

`scanIdLo` / `scanIdHi` are the two halves of a 128-bit scan identifier. It
identifies one run — it is what lets a `done` message, a log line and a file on
disk be tied together — and it is not derived from anything about the volume.

`startedAtMs` and `finishedAtMs` are signed because they are Unix epoch
milliseconds and a signed 64-bit millisecond count is the type that does not
need a policy for clocks set before 1970.

### The header is written twice, and that is the point

The writer emits a zeroed 128-byte header first, because it must: `nodeCount`,
`namesOffset`, `manifestOffset`, `namesLength`, `manifestLength` and
`finishedAtMs` are all unknown until the file is otherwise complete. (`nodesOffset`
is not among them — it is always 128 — and is written twice regardless, because
a reader is required to consult it rather than assume it.) On close it seeks back and
**rewrites the whole header with a single `pwrite` at offset 0**.

That ordering is a safety property, not a convenience. A snapshot whose header
was never rewritten still has `formatVersion` and `magic` zeroed from the first
write, so a truncated or abandoned file fails the magic check rather than
presenting plausible-looking offsets into a half-written body. There is no
window in which a partial file reads as a whole one.

### Header flags

Bit 0 (`compact`) records that the file was written in `--compact` mode. See
"Compact mode" below. Remaining bits are reserved and written as zero.

The rule that compact mode is recorded in the header flags is frozen; **the
choice of bit 0 and the name `compact` are assigned here** rather than inherited,
because the source specification named neither. Treat them as settled unless the
orchestrator says otherwise, and change them only through the lockstep pair.

## Node record

Exactly 32 bytes, array of structs, no padding, no pointers.

```
off sz  field        note
 0   8  size    i64  subtree allocated bytes (file: its own ALLOCSIZE)
 8   4  firstChild u32  valid iff childCount > 0
12   4  childCount u32  (u32 not u16 — >65k-entry flat dirs are real)
16   4  parent   u32  root's parent is itself
20   4  nameOffset u32 into the name blob
24   4  descendants u32 nodes beneath (inspector's "N items")
28   1  nameLength u8  NAME_MAX is 255
29   1  depth    u8
30   2  flags    u16
```

Notes on the fields that have a reason beyond their name:

- **`size` is allocated bytes**, never apparent bytes, and for a directory it is
  the rolled-up total of its subtree. This is the number the chart draws. The
  reasoning is in `FILESYSTEM-SEMANTICS.md` §2: a sparse `Docker.raw` reports
  1 TiB apparent against 106.8 GB allocated, so a chart summing apparent sizes
  shows more data on the disk than the disk can hold. It is `i64` rather than
  `u64` because reconciliation arithmetic subtracts, and a residual that goes
  negative must be visible as a negative number rather than wrapping to an
  enormous positive one — a negative residual is a double-count bug and the
  format must not disguise it.
- **`childCount` is `u32`, deliberately, not `u16`.** Flat directories with more
  than 65,535 entries are ordinary: mail stores, node module caches, sprite
  dumps. A `u16` here would be a field that works on every developer's machine
  and corrupts one user's chart.
- **`parent` of the root is the root itself.** Walking up terminates by
  `index == parent`, with no sentinel value to test for and no way to express
  "no parent" incorrectly.
- **`descendants` is stored rather than computed.** It is the inspector's
  "N items" line, needed for whichever node the cursor is over, and computing it
  on demand means walking a subtree during a mouse-move.
- **`nameLength` is `u8` because `NAME_MAX` is 255.** A single path component
  cannot be longer. Full paths are reconstructed by walking `parent` and joining
  — the format stores no path strings.
- **`depth` is derivable** from walking parents, and is stored anyway: one byte
  against a parent-walk on the hover path, which runs on every mouse-move.

Every field lands on its natural alignment within the record, and the record
size divides the section offset, so `nodes[i]` is a fixed-stride index rather
than a scan.

### Flag bits

Bit positions follow the order below: `directory` is bit 0, `protected` is bit
11. Bits 12 to 15 are reserved and written as zero. These positions are what the
lockstep constants encode, on both sides.

| Bit | Name | Meaning |
|---|---|---|
| 0 | `directory` | The node is a directory. Children may still be zero. |
| 1 | `symlink` | `lstat`ed, never followed. Counts as the link itself, near zero bytes. |
| 2 | `dataless` | `SF_DATALESS` — contents evicted to iCloud. Near-zero local blocks against a real apparent size. Never opened. |
| 3 | `package` | A bundle (`.app`, `.rtfd`). Descended into, but the UI may collapse it to one row. |
| 4 | `hardlinkDeduped` | A second or later path to an inode already counted. Its blocks are attributed to the first path seen. |
| 5 | `apparentExceedsAllocated` | Sparse or otherwise short on disk against its apparent size. Lets the inspector explain a surprising number without a second stat. |
| 6 | `accessDenied` | The walk was refused here, typically `EPERM` without Full Disk Access. The subtree's bytes are unknown and land in hidden space. |
| 7 | `mountPoint` | A different `st_dev` begins here. Not descended unless that volume is the scan target. |
| 8 | `firmlinkSkipped` | `SF_FIRMLINK` — skipped to avoid counting the same bytes twice. |
| 9 | `aggregate` | A synthetic node standing for many small files folded together in `--compact` mode. |
| 10 | `truncated` | The subtree was cut short deliberately; its `size` is a total, but its children are not all present. |
| 11 | `protected` | SIP or immutable. Deletion must not be offered. |

`accessDenied`, `hardlinkDeduped` and `firmlinkSkipped` exist so the UI can
explain a number rather than merely show it. That is the product's stated
differentiator, and it only works if the scanner records why a subtree is small.

## The name blob

One UTF-8 buffer, no terminators, no interning guarantees. A node's name is
`names[nameOffset .. nameOffset + nameLength]`, and it is a **single path
component** — never a path.

**The root node's name is empty** (`nameLength == 0`), frozen by orchestrator
decision at the end of Phase 1. The scanned root's absolute path lives in
`manifest.volume.root` and only there; a reader reconstructing an absolute path
walks the parent chain and substitutes `manifest.volume.root` for the root's
empty component. No single path component can represent `/System/Volumes/Data`,
so any convention that puts something in the root's name field invites two
readers to disagree by one component — silently, in every path shown to the
user and every path handed to the deletion guard.

No terminators means a name is bounded by its length alone, so a name containing
a NUL, a newline or a slash-lookalike cannot end a string early. macOS file names
are arbitrary bytes with few constraints, and every parser that trusts a
separator eventually meets a file named to break it.

Names are not deduplicated and identical names appear many times. Trying to
intern them costs a hash of every name at write time to save a fraction of a
blob that is already the smaller half of the file.

## The manifest

A JSON object at `manifestOffset`, `manifestLength` bytes long. It carries the
scan's context — the volume identity and mount root, where the container numbers
came from and whether that was the fallback source, the container totals, free
and purgeable, hidden-space bytes, the scanner's own version and capability
flags, and the timing and peak RSS the scanner measured for itself.

It is JSON rather than more binary fields because it is read exactly once when a
snapshot is opened, it is where fields get added over the product's life, and
adding one must not disturb a byte offset. **The binary sections are the part
that must not move; the manifest is the part that must be able to grow.**

**The manifest schema, frozen by orchestrator decision at the end of Phase 1.**
Four groups, mirroring the frozen NDJSON messages key-for-key so neither side
ever invents a name the other lacks:

```
{
  "volume":  { "root", "container", "containerUsed", "free",
               "freePurgeable", "source" },            // from the volume message
  "totals":  { "nodeCount", "attributedBytes", "hiddenBytes" },   // from done
  "timing":  { "walkMs", "serializeMs", "peakRssBytes" },         // from done
  "scanner": { "version",
               "capabilities": { "cloneMapping", "fullDiskAccess" } } // from hello
}
```

A reader refuses with `bad-manifest` when a required key is absent — a defaulted
`containerUsed` is a wrong number on a chart with no sign it was invented.
Additive keys may join a group later without a format bump; renames and removals
may not.

**Additive since Phase 4 (orchestrator ruling): `volume.scanKind`,**
`"volume" | "folder"` — the fact the scanner already knows (which subcommand
form it ran) travelling with the data that depends on it. Two consumers:
`hiddenBytes` is meaningful only for `"volume"`, and the wheel's root sweep is
the container's fill fraction for `"volume"` and the full circle for
`"folder"` (a folder has no free-space remainder to leave empty). **Absent
means `"volume"`** — the backward default, so a pre-ruling snapshot keeps
exactly the behaviour it was written under; a stale folder snapshot draws a
volume-fraction wheel until its natural rescan, which is a cache being a
cache, not a defect.

## Ordering and the invariants that depend on it

Nodes are in **BFS level order**: the root at index 0, then every depth-1 node,
then every depth-2 node. Three invariants follow, and each one gets a test.

1. **A node's children occupy one contiguous index range**, `firstChild` through
   `firstChild + childCount - 1`. There is no sibling pointer and no child list,
   because the range is the child list.
2. **A node's index is greater than its parent's index**, with the root as the
   one exception — `parent[0] == 0`, so at index 0 the relation is equality, not
   strict inequality. A test written literally against "greater than" fails on
   node 0, so state the invariant as `index == 0 || index > parent[index]`. A
   single forward pass over the array therefore visits every parent before any of
   its children, which is what makes rolling up sizes, or building any derived
   array, one linear scan with no recursion and no stack.
3. **Children are pre-sorted size-descending by the writer.** The reader never
   sorts. Sorting once at write time, when the data is already in hand, replaces
   sorting on every layout, and layout runs on every re-root.

### The fold is a prefix scan, and that is why sorting is the writer's job

The "smaller objects" bucket exists because a 0.3-degree arc is not a thing a
person can point at. A child is kept if its share of the parent's sweep is at
least `minSweep`, and folded otherwise.

Because children are sorted size-descending, the kept ones are a **prefix**. The
first child that falls below `minSweep` guarantees every child after it does too,
so layout stops there — it never visits the tail. And the folded node's size is
one subtraction:

```
fold.size = parent.size − Σ(size of kept children)
```

O(1), regardless of how many children were folded. A directory with 400,000
entries costs the same to lay out as one with 12.

The subtraction is doing more than summing the small children. It also absorbs
whatever the children do not account for: a denied subtree, a directory's own
metadata, bytes lost to hardlink dedup. **Residuals land visibly in the fold
rather than being silently dropped**, which is the same honesty rule that
produces `hidden space` at the volume level, applied at every ring.

## What this buys the renderer

**A full layout touches about 5,040 records, whatever the volume's size.** Seven
rings, and `minSweep` of 0.5 degrees allows at most 720 arcs in a ring
(360 / 0.5), so the ceiling is 7 × 720 = 5,040. A 20,000-node volume and an
8,000,000-node volume produce the same amount of work, because the fold stops
the descent long before the leaves.

So the reader is built to touch only what it lays out: **it holds an open file
descriptor and an LRU of pages, never the whole file.** Opening a snapshot is
reading 128 bytes. Eight million nodes would be a 256 MB array, and nothing about
the design requires holding one in memory to draw a chart — nor should anything
introduce that requirement later.

## No inodes are stored, and what follows

`(dev, ino)` pairs are used during the walk to deduplicate hardlinks and are
discarded when it ends. They are transient inside Swift and never reach the file.
Eight million of them is a large hash set, it is worthless to a reader, and
keeping it would mean the file recorded a stable machine-wide identity for every
file the user owns.

The consequence lands in the re-root animation. **The morph matches nodes by
arena index**, which is stable within one snapshot — the identity the transition
needs, since re-rooting draws the same tree from a different centre. It is *not*
stable across snapshots: a rescan renumbers everything. A rescan therefore
replaces the chart rather than morphing into it, and that is correct, because
between two scans the tree genuinely changed.

## Compact mode

`--compact` folds files below a threshold into per-directory `aggregate` nodes.
**Exact totals are preserved** — the aggregate carries the full byte sum and the
descendant count of what it replaced, so every total, every parent's rolled-up
size and the reconciliation arithmetic are unchanged. What is lost is the ability
to name the individual small files.

It is the escape hatch for the two ways a scan can fail on a large enough
volume — running out of memory for the arena, or out of disk for the snapshot —
and it is recorded in the header flags so that a reader, the inspector and a bug
report all know they are looking at a compacted file rather than a volume that
mysteriously contains fewer files than it does.

It is a fallback, not a default. A scan that quietly hid the user's files under
"aggregate" while reporting normally would be exactly the kind of dishonest
number this product exists to avoid.

## Version mismatch

A reader checks `magic` and `formatVersion` before anything else. On mismatch it
**refuses in one sentence** and the app rescans. It does not attempt a partial
read, guess at a layout, or explain the format to the user.

There is no migration path, and there will not be one. See the top of this
document for why that is a feature.
