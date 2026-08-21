/**
 * wire/constants.ts — the TypeScript half of the lockstep pair.
 *
 * The other half is `packages/scanner/Sources/DriveSharkCore/Protocol.swift`.
 * Neither is generated from the other; `test/protocol-lockstep.test.ts` greps
 * the Swift file and asserts every shared constant is equal. The reasoning for
 * a grep across a language boundary is in `docs/scanner-contract.md` §Lockstep:
 * the failure being guarded against is not "the generator was not run", it is a
 * developer editing one side while reasoning correctly about only that side.
 *
 * ⚠️ EVERY VALUE HERE IS FROZEN by `docs/snapshot-format.md` and
 * `docs/scanner-contract.md`. A value changes only by an explicit decision
 * recorded in the commit that changes it, mirrored into both documents and both
 * halves of the pair — never as a side effect of implementation, and never
 * because the code turned out to be easier the other way.
 *
 * ⚠️ IF THE SWIFT SIDE DISAGREES WITH THIS FILE, THIS FILE IS NOT THE ONE TO
 * CHANGE. Both sides encode a document. The document decides; the disagreement
 * is a bug in whichever side drifted from it, and the test failing is the point.
 */

// --- Versions ---------------------------------------------------------------

/** NDJSON protocol version. Carried as `v` on every line. `hello` mismatch refuses. */
export const PROTOCOL_VERSION = 1;

/** `.dsks` on-disk format version. There is no migration path, by design. */
export const SNAPSHOT_FORMAT_VERSION = 1;

// --- Header -----------------------------------------------------------------

/**
 * The four magic bytes at offset 0, in file order.
 *
 * ⚠️ The spec writes the field as `u32 magic 'DKS1'`, which leaves open whether
 * the u32 VALUE or the BYTE SEQUENCE is normative. We check the byte sequence:
 * it is what `hexdump` and `file(1)` show, it is endian-independent, and a
 * reader that compares bytes cannot be fooled by a writer that assembled the
 * word the other way round. `MAGIC_U32_LE` is the little-endian reading of the
 * same four bytes and is asserted equal to them in the wire test.
 */
export const MAGIC_BYTES = 'DKS1';

/** `'DKS1'` read as a little-endian u32: 'D'=0x44 at the low byte. */
export const MAGIC_U32_LE = 0x3153_4b44;

/** Bytes in the header. Written twice — zeroed first, rewritten whole on close. */
export const HEADER_SIZE = 128;

/** Byte offsets of every header field. */
export const HEADER_OFFSET_MAGIC = 0;
export const HEADER_OFFSET_FORMAT_VERSION = 4;
export const HEADER_OFFSET_HEADER_SIZE = 8;
export const HEADER_OFFSET_FLAGS = 12;
export const HEADER_OFFSET_NODE_COUNT = 16;
export const HEADER_OFFSET_ROOT_INDEX = 20;
export const HEADER_OFFSET_NODES_OFFSET = 24;
export const HEADER_OFFSET_NAMES_OFFSET = 32;
export const HEADER_OFFSET_NAMES_LENGTH = 40;
export const HEADER_OFFSET_MANIFEST_OFFSET = 48;
export const HEADER_OFFSET_MANIFEST_LENGTH = 56;
export const HEADER_OFFSET_SCAN_ID_LO = 64;
export const HEADER_OFFSET_SCAN_ID_HI = 72;
export const HEADER_OFFSET_STARTED_AT_MS = 80;
export const HEADER_OFFSET_FINISHED_AT_MS = 88;
/** 32 bytes of zero from here to `HEADER_SIZE`. */
export const HEADER_OFFSET_RESERVED = 96;

/**
 * Header flag bits.
 *
 * Bit 0 `compact` records that the file was written in `--compact` mode. The
 * choice of bit 0 and the name were assigned by `docs/snapshot-format.md`
 * rather than inherited from the source specification; remaining bits are
 * reserved and written as zero.
 */
export const HEADER_FLAG_COMPACT_BIT = 0;
export const HEADER_FLAG_COMPACT = 1 << HEADER_FLAG_COMPACT_BIT;

/** Every section starts on an 8-byte boundary; the name blob is zero-padded up to it. */
export const SECTION_ALIGNMENT = 8;

// --- Node record ------------------------------------------------------------

/** Bytes per node record. Fixed stride, so `nodes[i]` is an index, not a scan. */
export const RECORD_SIZE = 32;

/** Byte offsets within a node record. */
export const NODE_OFFSET_SIZE = 0;
export const NODE_OFFSET_FIRST_CHILD = 8;
export const NODE_OFFSET_CHILD_COUNT = 12;
export const NODE_OFFSET_PARENT = 16;
export const NODE_OFFSET_NAME_OFFSET = 20;
export const NODE_OFFSET_DESCENDANTS = 24;
export const NODE_OFFSET_NAME_LENGTH = 28;
export const NODE_OFFSET_DEPTH = 29;
export const NODE_OFFSET_FLAGS = 30;

/** `NAME_MAX` on macOS — the reason `nameLength` is a `u8`. */
export const NAME_MAX = 255;

// --- Node flag bits ---------------------------------------------------------
//
// Bit order is frozen: `directory` is bit 0, `protected` is bit 11. Bits 12-15
// are reserved and written as zero. The bit INDEX constants are what the Swift
// side is most likely to declare (`1 << n` is spelled at the use site there);
// the MASK constants are what this side uses. Both are asserted in lockstep.

export const FLAG_DIRECTORY_BIT = 0;
export const FLAG_SYMLINK_BIT = 1;
export const FLAG_DATALESS_BIT = 2;
export const FLAG_PACKAGE_BIT = 3;
export const FLAG_HARDLINK_DEDUPED_BIT = 4;
export const FLAG_APPARENT_EXCEEDS_ALLOCATED_BIT = 5;
export const FLAG_ACCESS_DENIED_BIT = 6;
export const FLAG_MOUNT_POINT_BIT = 7;
export const FLAG_FIRMLINK_SKIPPED_BIT = 8;
export const FLAG_AGGREGATE_BIT = 9;
export const FLAG_TRUNCATED_BIT = 10;
export const FLAG_PROTECTED_BIT = 11;

export const FLAG_DIRECTORY = 1 << FLAG_DIRECTORY_BIT;
export const FLAG_SYMLINK = 1 << FLAG_SYMLINK_BIT;
export const FLAG_DATALESS = 1 << FLAG_DATALESS_BIT;
export const FLAG_PACKAGE = 1 << FLAG_PACKAGE_BIT;
export const FLAG_HARDLINK_DEDUPED = 1 << FLAG_HARDLINK_DEDUPED_BIT;
export const FLAG_APPARENT_EXCEEDS_ALLOCATED = 1 << FLAG_APPARENT_EXCEEDS_ALLOCATED_BIT;
export const FLAG_ACCESS_DENIED = 1 << FLAG_ACCESS_DENIED_BIT;
export const FLAG_MOUNT_POINT = 1 << FLAG_MOUNT_POINT_BIT;
export const FLAG_FIRMLINK_SKIPPED = 1 << FLAG_FIRMLINK_SKIPPED_BIT;
export const FLAG_AGGREGATE = 1 << FLAG_AGGREGATE_BIT;
export const FLAG_TRUNCATED = 1 << FLAG_TRUNCATED_BIT;
export const FLAG_PROTECTED = 1 << FLAG_PROTECTED_BIT;

/** Bits 12-15 are reserved. A reader that meets them set is looking at a newer writer. */
export const FLAG_RESERVED_MASK = 0xf000;

// --- Wire framing -----------------------------------------------------------

/**
 * Maximum bytes in one NDJSON line. Longer is a protocol violation and the
 * reader refuses rather than buffering: an unbounded line buffer fed by a child
 * process is a way to run the parent out of memory, and no legitimate message
 * in this protocol is anywhere near this size.
 */
export const MAX_LINE_BYTES = 1024 * 1024;

// --- Exit codes -------------------------------------------------------------
//
// `2` and `3` are separated from the general `1` on purpose: a version mismatch
// is a packaging or lockstep problem fixed by rebuilding, and reconciliation
// drift means the numbers did not add up and is fixed by finding the
// double-count. Different investigations deserve different codes.

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
/** Version mismatch — the scanner's own refusal path. */
export const EXIT_REFUSED = 2;
/** `containerUsed - sum(attributed) - hidden` did not reconcile. */
export const EXIT_RECONCILIATION_DRIFT = 3;
/**
 * Cancelled. `128 + SIGINT` by shell convention even though cancellation here
 * is delivered by SIGTERM: what a script, a shell and a log reader take from it
 * is "the user stopped this", which is exactly what happened.
 */
export const EXIT_CANCELLED = 130;
