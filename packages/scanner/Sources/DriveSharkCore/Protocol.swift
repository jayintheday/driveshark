// Protocol.swift — the Swift half of the lockstep pair.
//
// The other half is packages/engine/src/wire/constants.ts, and
// `protocol-lockstep.test.ts` GREPS THIS FILE and asserts equality. Neither
// side is generated from the other (docs/scanner-contract.md, "Lockstep"): a
// generator would put a build step between a one-character change and its
// consequence, and the failure being guarded against is not "the generator was
// not run" but "a developer edited one side while reasoning correctly about
// only that side".
//
// SO THE SHAPE OF THIS FILE IS LOAD-BEARING, not a style preference:
//
//   * every constant is `public static let NAME = value` on its own line
//   * every value is a bare literal — no expressions, no `1 << 3`, no
//     references to other constants, because the grep on the far side reads
//     text, not Swift
//   * no type annotations, so the pattern is uniform and the right-hand side
//     is the whole value
//   * no numeric underscore separators: JavaScript's Number("1_000") is NaN,
//     and the TypeScript side parses these right-hand sides with Number()
//
// Values come from docs/snapshot-format.md and docs/scanner-contract.md, both
// FROZEN. A number here changes only by an explicit decision recorded in the
// commit that changes it, mirrored into both documents and both halves of this
// pair.

import Foundation

// MARK: - The wire (docs/scanner-contract.md)

/// Protocol-level constants: the version the two halves must agree on, the
/// message type names, and the framing limits.
public enum Wire {
    /// Bumped when any message type, field or rule changes. The TypeScript side
    /// refuses on mismatch and ends the scan rather than proceeding on a
    /// protocol it does not implement.
    public static let PROTOCOL_VERSION = 1

    /// Newline-delimited framing with a 1 MB maximum line guard. A longer line
    /// is a protocol violation and the reader refuses rather than buffering —
    /// an unbounded line buffer fed by a child process is a way to run the
    /// parent out of memory.
    public static let MAX_LINE_BYTES = 1048576

    /// `progress` is throttled to at most 10 Hz. A counter, never a tree.
    public static let PROGRESS_MAX_HZ = 10

    // Message types. Every line on stdout carries `v` and `t`, so no line is
    // interpretable only in the context of the one before it.
    public static let MSG_HELLO = "hello"
    public static let MSG_VOLUME = "volume"
    public static let MSG_PROGRESS = "progress"
    public static let MSG_TOP = "top"
    public static let MSG_WARN = "warn"
    public static let MSG_DONE = "done"
    public static let MSG_CANCELLED = "cancelled"
    public static let MSG_ERROR = "error"

    // M0 developer subcommands. These are NOT part of the frozen contract's
    // message list — see the report accompanying Phase 1-Sc. They exist because
    // stdout is strict NDJSON for every subcommand, so `probe`, `bench` and
    // `version` cannot answer in prose on stdout without violating the rule
    // that a non-JSON line on stdout is a protocol violation.
    public static let MSG_VERSION = "version"
    public static let MSG_PROBE = "probe"
    public static let MSG_BENCH = "bench"

    // The three states of `capabilities.fullDiskAccess`. "unknown" exists
    // because it is honest: the scanner can be certain it was refused, or
    // certain it read a protected path, and in between it should not guess.
    public static let FDA_GRANTED = "granted"
    public static let FDA_DENIED = "denied"
    public static let FDA_UNKNOWN = "unknown"

    // `volume.source`, recorded because the fallback is dangerous: statfs
    // under-reports, and an under-reported containerUsed poisons the
    // hidden-space arithmetic with no cause attached.
    public static let VOLUME_SOURCE_DISKUTIL = "diskutil"
    public static let VOLUME_SOURCE_STATFS = "statfs"

    // `volume.scanKind`, additive since Phase 4. Two consumers: hiddenBytes is
    // meaningful only for a volume, and the wheel's root sweep is the
    // container's fill fraction for a volume and the full circle for a folder,
    // which has no free-space remainder to leave empty. ABSENT MEANS "volume" —
    // the backward default, so a pre-ruling snapshot keeps the behaviour it was
    // written under.
    public static let SCAN_KIND_VOLUME = "volume"
    public static let SCAN_KIND_FOLDER = "folder"
}

// MARK: - Exit codes (docs/scanner-contract.md)

/// 2 and 3 are separated from the general 1 on purpose: a version mismatch is a
/// packaging problem fixed by rebuilding, and reconciliation drift means the
/// numbers did not add up and is fixed by finding the double-count. Different
/// investigations deserve different exit codes.
public enum ExitCode {
    public static let EXIT_OK = 0
    public static let EXIT_ERROR = 1
    public static let EXIT_REFUSED = 2
    public static let EXIT_RECONCILIATION_DRIFT = 3
    /// 128 + SIGINT, the conventional shell code. Cancellation here arrives as
    /// SIGTERM and the exit code is 130 regardless, because what a script, a
    /// shell and a log reader take from it is "the user stopped this".
    public static let EXIT_CANCELLED = 130
}

// MARK: - The snapshot file (docs/snapshot-format.md)

/// Byte layout of a `.dsks`. Little-endian throughout.
public enum Snapshot {
    /// A reader checks magic and formatVersion before anything else, and
    /// refuses in one sentence on mismatch. There is no migration path and
    /// there will not be one.
    public static let SNAPSHOT_FORMAT_VERSION = 1

    /// The four magic bytes at offset 0, in FILE ORDER.
    ///
    /// snapshot-format.md writes the field as `u32 magic 'DKS1'`, which leaves
    /// open whether the u32 value or the byte sequence is normative. Both are
    /// declared, and the wire test asserts they are the same four bytes: the
    /// sequence is what `hexdump` and `file(1)` show and is endian-independent,
    /// and the word is what a reader that maps the header as a struct compares.
    public static let MAGIC_BYTES = "DKS1"

    /// 'DKS1' read as a little-endian u32 — the format is little-endian
    /// throughout — so 'D' (0x44) is the low byte.
    public static let MAGIC_U32_LE = 0x31534B44

    public static let HEADER_SIZE = 128

    /// Every section starts on an 8-byte boundary; the name blob is zero-padded
    /// up to it.
    public static let SECTION_ALIGNMENT = 8

    /// Node record stride. 32 bytes, array of structs, no padding, no pointers.
    public static let RECORD_SIZE = 32

    // Header field offsets. A reader must use the offsets stored in the header
    // rather than computing them; these are what the WRITER lays down.
    public static let HEADER_OFFSET_MAGIC = 0
    public static let HEADER_OFFSET_FORMAT_VERSION = 4
    public static let HEADER_OFFSET_HEADER_SIZE = 8
    public static let HEADER_OFFSET_FLAGS = 12
    public static let HEADER_OFFSET_NODE_COUNT = 16
    public static let HEADER_OFFSET_ROOT_INDEX = 20
    public static let HEADER_OFFSET_NODES_OFFSET = 24
    public static let HEADER_OFFSET_NAMES_OFFSET = 32
    public static let HEADER_OFFSET_NAMES_LENGTH = 40
    public static let HEADER_OFFSET_MANIFEST_OFFSET = 48
    public static let HEADER_OFFSET_MANIFEST_LENGTH = 56
    public static let HEADER_OFFSET_SCAN_ID_LO = 64
    public static let HEADER_OFFSET_SCAN_ID_HI = 72
    public static let HEADER_OFFSET_STARTED_AT_MS = 80
    public static let HEADER_OFFSET_FINISHED_AT_MS = 88
    /// 32 bytes of zero, to the end of the 128-byte header.
    public static let HEADER_OFFSET_RESERVED = 96

    /// `rootIndex` is 0 in version 1 and is stored anyway: four bytes against
    /// an assumption baked into every reader, including the ones written later.
    public static let ROOT_INDEX = 0

    /// Nodes always begin at 128. Written into the header regardless, because a
    /// reader is required to consult it rather than assume it.
    public static let NODES_OFFSET = 128

    // Node record field offsets, within one 32-byte record.
    public static let NODE_OFFSET_SIZE = 0
    public static let NODE_OFFSET_FIRST_CHILD = 8
    public static let NODE_OFFSET_CHILD_COUNT = 12
    public static let NODE_OFFSET_PARENT = 16
    public static let NODE_OFFSET_NAME_OFFSET = 20
    public static let NODE_OFFSET_DESCENDANTS = 24
    public static let NODE_OFFSET_NAME_LENGTH = 28
    public static let NODE_OFFSET_DEPTH = 29
    public static let NODE_OFFSET_FLAGS = 30

    /// NAME_MAX. `nameLength` is a u8 because a single path component cannot be
    /// longer, and the format stores components, never paths.
    public static let NAME_MAX = 255
}

// MARK: - Header flags

/// Bit 0 records `--compact`. Remaining bits are reserved and written as zero.
///
/// snapshot-format.md assigns the bit and the name here rather than inheriting
/// them, and says to treat them as settled unless the orchestrator says
/// otherwise.
public enum HeaderFlag {
    public static let HEADER_FLAG_COMPACT_BIT = 0
    public static let HEADER_FLAG_COMPACT = 1
}

// MARK: - Node flags

/// Node record flag bits. `directory` is bit 0 through `protected` at bit 11;
/// bits 12 to 15 are reserved and written as zero.
///
/// Both the bit POSITION and the MASK are declared, under names that cannot be
/// confused for one another. snapshot-format.md says "these positions are what
/// the lockstep constants encode", which does not settle whether the far side
/// stores 3 or 8 for `package` — and a constant whose name leaves that open is
/// exactly how a lockstep test goes green against the wrong number.
public enum NodeFlag {
    public static let FLAG_DIRECTORY_BIT = 0
    public static let FLAG_SYMLINK_BIT = 1
    public static let FLAG_DATALESS_BIT = 2
    public static let FLAG_PACKAGE_BIT = 3
    public static let FLAG_HARDLINK_DEDUPED_BIT = 4
    public static let FLAG_APPARENT_EXCEEDS_ALLOCATED_BIT = 5
    public static let FLAG_ACCESS_DENIED_BIT = 6
    public static let FLAG_MOUNT_POINT_BIT = 7
    public static let FLAG_FIRMLINK_SKIPPED_BIT = 8
    public static let FLAG_AGGREGATE_BIT = 9
    public static let FLAG_TRUNCATED_BIT = 10
    public static let FLAG_PROTECTED_BIT = 11

    public static let FLAG_DIRECTORY = 1
    public static let FLAG_SYMLINK = 2
    public static let FLAG_DATALESS = 4
    public static let FLAG_PACKAGE = 8
    public static let FLAG_HARDLINK_DEDUPED = 16
    public static let FLAG_APPARENT_EXCEEDS_ALLOCATED = 32
    public static let FLAG_ACCESS_DENIED = 64
    public static let FLAG_MOUNT_POINT = 128
    public static let FLAG_FIRMLINK_SKIPPED = 256
    public static let FLAG_AGGREGATE = 512
    public static let FLAG_TRUNCATED = 1024
    public static let FLAG_PROTECTED = 2048

    /// Bits 12-15 are reserved. A writer setting one of these is a bug the
    /// reader is entitled to reject.
    public static let FLAG_RESERVED_MASK = 61440
}

// MARK: - Walk tuning

/// Not part of the lockstep pair — the TypeScript side has no use for these —
/// but they are contract-adjacent enough to belong beside it.
public enum WalkTuning {
    /// 256 KB worked well in the research (FILESYSTEM-SEMANTICS.md §5) and is
    /// also the cancellation quantum: SIGTERM sets an atomic flag checked
    /// BETWEEN getattrlistbulk batches, so cancellation is bounded by the time
    /// of one batch rather than by the size of the volume.
    public static let BULK_BUFFER_BYTES = 262144
}

/// The binary's own version, distinct from the protocol and format versions it
/// speaks. `scripts/build-scanner.sh --verify` asserts on the `version` line
/// that carries all three, which is how a stale scanner in a bundle is caught
/// at build time instead of as wrong numbers on a chart an hour later.
public enum Build {
    public static let SCANNER_VERSION = "0.1.0"
}
