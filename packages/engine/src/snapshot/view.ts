/**
 * snapshot/view.ts — the `.dsks` reader.
 *
 * Built to touch only what it lays out. Opening a snapshot is reading 128
 * bytes; a full layout touches about 5,040 records whatever the volume's size,
 * because the fold stops the descent long before the leaves. Nothing here ever
 * materialises the node array — an eight-million-node volume is a 256 MB array
 * and no part of drawing a chart requires holding one.
 *
 * Everything is little-endian, every read goes through a DataView over the
 * injected `ByteSource`, and `size` crosses the boundary as `bigint` because it
 * is an i64 that reconciliation arithmetic subtracts. Counts and offsets become
 * `number` behind an explicit guard (`toSafeNumber`).
 *
 * Implements `docs/snapshot-format.md`, which is frozen.
 */

import {
  FLAG_ACCESS_DENIED,
  FLAG_AGGREGATE,
  FLAG_APPARENT_EXCEEDS_ALLOCATED,
  FLAG_DATALESS,
  FLAG_DIRECTORY,
  FLAG_FIRMLINK_SKIPPED,
  FLAG_HARDLINK_DEDUPED,
  FLAG_MOUNT_POINT,
  FLAG_PACKAGE,
  FLAG_PROTECTED,
  FLAG_SYMLINK,
  FLAG_TRUNCATED,
  HEADER_OFFSET_FINISHED_AT_MS,
  HEADER_OFFSET_FLAGS,
  HEADER_OFFSET_FORMAT_VERSION,
  HEADER_OFFSET_HEADER_SIZE,
  HEADER_OFFSET_MANIFEST_LENGTH,
  HEADER_OFFSET_MANIFEST_OFFSET,
  HEADER_OFFSET_NAMES_LENGTH,
  HEADER_OFFSET_NAMES_OFFSET,
  HEADER_OFFSET_NODE_COUNT,
  HEADER_OFFSET_NODES_OFFSET,
  HEADER_OFFSET_ROOT_INDEX,
  HEADER_OFFSET_SCAN_ID_HI,
  HEADER_OFFSET_SCAN_ID_LO,
  HEADER_OFFSET_STARTED_AT_MS,
  HEADER_SIZE,
  HEADER_FLAG_COMPACT,
  MAGIC_BYTES,
  NODE_OFFSET_CHILD_COUNT,
  NODE_OFFSET_DEPTH,
  NODE_OFFSET_DESCENDANTS,
  NODE_OFFSET_FIRST_CHILD,
  NODE_OFFSET_FLAGS,
  NODE_OFFSET_NAME_LENGTH,
  NODE_OFFSET_NAME_OFFSET,
  NODE_OFFSET_PARENT,
  NODE_OFFSET_SIZE,
  RECORD_SIZE,
  SNAPSHOT_FORMAT_VERSION,
} from '../wire/constants.js';
import {
  SnapshotRangeError,
  toSafeNumber,
  type ByteSource,
  type SnapshotOpenResult,
  type SnapshotRefusal,
} from './source.js';

// Not `fatal: true`. macOS file names are arbitrary bytes with few constraints,
// so a name that is not valid UTF-8 is a file that exists, not a corrupt
// snapshot — it gets replacement characters and stays visible.
const NAME_DECODER = new TextDecoder('utf-8', { fatal: false });

const MANIFEST_DECODER = new TextDecoder('utf-8', { fatal: false });

/** The 128-byte header, decoded. */
export interface SnapshotHeader {
  readonly formatVersion: number;
  readonly headerSize: number;
  readonly flags: number;
  readonly nodeCount: number;
  readonly rootIndex: number;
  readonly nodesOffset: number;
  readonly namesOffset: number;
  readonly namesLength: number;
  readonly manifestOffset: number;
  readonly manifestLength: number;
  /** The two halves of the 128-bit scan id, kept as `bigint` — it is an identifier, not a number. */
  readonly scanIdLo: bigint;
  readonly scanIdHi: bigint;
  readonly startedAtMs: bigint;
  readonly finishedAtMs: bigint;
  /** Header flag bit 0: the file was written in `--compact` mode. */
  readonly compact: boolean;
}

/** One node record, decoded. `index` is not stored on disk; it is where the record was found. */
export interface NodeRecord {
  readonly index: number;
  /** Subtree allocated bytes. i64, and `bigint` for the reason in the format doc: a negative residual must be visible. */
  readonly size: bigint;
  readonly firstChild: number;
  readonly childCount: number;
  /** The root's parent is the root. Walking up terminates on `index === parent`. */
  readonly parent: number;
  readonly nameOffset: number;
  readonly nameLength: number;
  readonly descendants: number;
  readonly depth: number;
  readonly flags: number;
}

/**
 * The manifest, as this reader requires it.
 *
 * ⚠️ `docs/snapshot-format.md` freezes the binary sections and explicitly does
 * NOT freeze the manifest's key names: "the JSON schema is settled in Phase 1
 * alongside the scanner's `volume` and `done` payloads, which are its sources".
 * So the names below are DERIVED rather than invented — each group mirrors, key
 * for key, the frozen NDJSON message it comes from, so there is exactly one
 * spelling of `containerUsed` across the whole product:
 *
 *   `volume`  <- the `volume` message   (root, container, containerUsed, free,
 *                                        freePurgeable, source)
 *   `totals`  <- the `done` message     (nodeCount, attributedBytes, hiddenBytes)
 *   `timing`  <- the `done` message     (walkMs, serializeMs, peakRssBytes)
 *   `scanner` <- the `hello` message    (version, capabilities)
 *
 * The grouping is the one addition, and it exists so a manifest can grow a
 * group without any reader having to distinguish a volume field from a timing
 * one. This schema needs recording in `docs/snapshot-format.md` — reported, not
 * patched, because that document is frozen and is not an agent's to edit.
 *
 * Byte counts are JSON numbers, exact below 2^53 — nine petabytes. Sizes inside
 * the BINARY section stay i64/bigint; this is the one place a byte count is a
 * double, because JSON has no other option and the range is not close.
 */
export interface SnapshotManifest {
  readonly volume: {
    /** The mount root that was walked. For the startup volume, `/System/Volumes/Data`. */
    readonly root: string;
    readonly container: string;
    /** Capacity in use by volumes — the container figure, not any one volume's `df`. */
    readonly containerUsed: number;
    readonly free: number;
    readonly freePurgeable: number;
    /** `statfs` under-reports; recording which source was used makes the cause available where the number looks wrong. */
    readonly source: 'diskutil' | 'statfs';
    /**
     * Which subcommand form produced this snapshot. ADDITIVE since Phase 4.
     *
     * ⚠️ ABSENT MEANS `'volume'`, and that default is the whole point of the
     * key being optional. A `.dsks` is a persisted cache, so snapshots written
     * before this ruling are still on disk and must keep exactly the behaviour
     * they were written under — a stale folder snapshot draws a
     * volume-fraction wheel until its natural rescan, which is a cache being a
     * cache rather than a defect.
     *
     * Two consumers, both of which got it wrong by inferring instead:
     * `totals.hiddenBytes` is meaningful only for a volume scan, and the root
     * sweep is the container's fill fraction for a volume and the FULL CIRCLE
     * for a folder — a folder has no free-space remainder to leave empty.
     * This is the fact the scanner already knows travelling with the data that
     * depends on it, rather than being reconstructed by subtraction downstream.
     */
    readonly scanKind?: 'volume' | 'folder';
  };
  readonly totals: {
    readonly nodeCount: number;
    readonly attributedBytes: number;
    /** `containerUsed - attributedBytes`, surfaced rather than clamped. May be negative — that is a double-count bug, and the format must not disguise it. */
    readonly hiddenBytes: number;
  };
  readonly scanner: {
    readonly version: string;
    readonly capabilities: {
      readonly cloneMapping: boolean;
      readonly fullDiskAccess: 'granted' | 'denied' | 'unknown';
    };
  };
  readonly timing: {
    readonly walkMs: number;
    readonly serializeMs: number;
    readonly peakRssBytes: number;
  };
}

/**
 * Pure predicates over a node's `flags` word.
 *
 * Separate from the view so an arc can be classified without a reader in hand,
 * and expressed through the lockstep masks rather than literals so a bit that
 * moves moves in exactly one place.
 */
export const nodeFlags = {
  isDirectory: (flags: number): boolean => (flags & FLAG_DIRECTORY) !== 0,
  isSymlink: (flags: number): boolean => (flags & FLAG_SYMLINK) !== 0,
  isDataless: (flags: number): boolean => (flags & FLAG_DATALESS) !== 0,
  isPackage: (flags: number): boolean => (flags & FLAG_PACKAGE) !== 0,
  isHardlinkDeduped: (flags: number): boolean => (flags & FLAG_HARDLINK_DEDUPED) !== 0,
  apparentExceedsAllocated: (flags: number): boolean => (flags & FLAG_APPARENT_EXCEEDS_ALLOCATED) !== 0,
  isAccessDenied: (flags: number): boolean => (flags & FLAG_ACCESS_DENIED) !== 0,
  isMountPoint: (flags: number): boolean => (flags & FLAG_MOUNT_POINT) !== 0,
  isFirmlinkSkipped: (flags: number): boolean => (flags & FLAG_FIRMLINK_SKIPPED) !== 0,
  isAggregate: (flags: number): boolean => (flags & FLAG_AGGREGATE) !== 0,
  isTruncated: (flags: number): boolean => (flags & FLAG_TRUNCATED) !== 0,
  isProtected: (flags: number): boolean => (flags & FLAG_PROTECTED) !== 0,
} as const;

function refuse(kind: SnapshotRefusal['kind'], message: string): { ok: false; refusal: SnapshotRefusal } {
  return { ok: false, refusal: { kind, message } };
}

export class SnapshotView {
  readonly #source: ByteSource;
  readonly #header: SnapshotHeader;
  readonly #manifest: SnapshotManifest;

  private constructor(source: ByteSource, header: SnapshotHeader, manifest: SnapshotManifest) {
    this.#source = source;
    this.#header = header;
    this.#manifest = manifest;
  }

  /**
   * Open a snapshot, or say in one sentence why not.
   *
   * Checks magic and `formatVersion` BEFORE anything else, then checks that the
   * header's own offsets describe a file this size. The order matters: a
   * snapshot whose header was never rewritten has a zeroed magic, so an
   * abandoned or truncated file fails the magic check rather than presenting
   * plausible-looking offsets into a half-written body.
   */
  static open(source: ByteSource): SnapshotOpenResult<SnapshotView> {
    if (source.byteLength < HEADER_SIZE) {
      return refuse('too-small', `This file is ${source.byteLength} bytes, which is smaller than a ${HEADER_SIZE}-byte snapshot header.`);
    }

    const raw = source.read(0, HEADER_SIZE);
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);

    const magic = String.fromCharCode(raw[0] ?? 0, raw[1] ?? 0, raw[2] ?? 0, raw[3] ?? 0);
    if (magic !== MAGIC_BYTES) {
      return refuse('bad-magic', 'This file is not a DriveShark snapshot, or was left incomplete by a scan that did not finish.');
    }

    const formatVersion = dv.getUint32(HEADER_OFFSET_FORMAT_VERSION, true);
    if (formatVersion !== SNAPSHOT_FORMAT_VERSION) {
      // No migration path, and there never will be one — see the format doc.
      return refuse(
        'unsupported-format-version',
        `This snapshot is format version ${formatVersion} and this build reads version ${SNAPSHOT_FORMAT_VERSION}, so it will be rescanned.`,
      );
    }

    let header: SnapshotHeader;
    try {
      const headerSize = dv.getUint32(HEADER_OFFSET_HEADER_SIZE, true);
      const flags = dv.getUint32(HEADER_OFFSET_FLAGS, true);
      header = {
        formatVersion,
        headerSize,
        flags,
        nodeCount: dv.getUint32(HEADER_OFFSET_NODE_COUNT, true),
        rootIndex: dv.getUint32(HEADER_OFFSET_ROOT_INDEX, true),
        // Read from the header rather than computed. They are knowable in this
        // version — the nodes always begin at 128 — but a reader that assumes it
        // is the one that breaks on the day `headerSize` changes.
        nodesOffset: toSafeNumber(dv.getBigUint64(HEADER_OFFSET_NODES_OFFSET, true), 'nodesOffset'),
        namesOffset: toSafeNumber(dv.getBigUint64(HEADER_OFFSET_NAMES_OFFSET, true), 'namesOffset'),
        namesLength: toSafeNumber(dv.getBigUint64(HEADER_OFFSET_NAMES_LENGTH, true), 'namesLength'),
        manifestOffset: toSafeNumber(dv.getBigUint64(HEADER_OFFSET_MANIFEST_OFFSET, true), 'manifestOffset'),
        manifestLength: toSafeNumber(dv.getBigUint64(HEADER_OFFSET_MANIFEST_LENGTH, true), 'manifestLength'),
        scanIdLo: dv.getBigUint64(HEADER_OFFSET_SCAN_ID_LO, true),
        scanIdHi: dv.getBigUint64(HEADER_OFFSET_SCAN_ID_HI, true),
        startedAtMs: dv.getBigInt64(HEADER_OFFSET_STARTED_AT_MS, true),
        finishedAtMs: dv.getBigInt64(HEADER_OFFSET_FINISHED_AT_MS, true),
        compact: (flags & HEADER_FLAG_COMPACT) !== 0,
      };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return refuse('bad-header', `This snapshot's header does not describe a readable file: ${detail}`);
    }

    const badHeader = validateSections(header, source.byteLength);
    if (badHeader !== null) return refuse('bad-header', badHeader);

    const manifest = readManifest(source, header);
    if (!manifest.ok) return manifest;

    return { ok: true, view: new SnapshotView(source, header, manifest.value) };
  }

  get header(): SnapshotHeader {
    return this.#header;
  }

  get manifest(): SnapshotManifest {
    return this.#manifest;
  }

  get nodeCount(): number {
    return this.#header.nodeCount;
  }

  get rootIndex(): number {
    return this.#header.rootIndex;
  }

  /** One record. Reads 32 bytes; the source decides whether that is a page hit or a `pread`. */
  node(index: number): NodeRecord {
    this.#assertIndex(index);
    const raw = this.#source.read(this.#header.nodesOffset + index * RECORD_SIZE, RECORD_SIZE);
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    return decodeRecord(dv, 0, index);
  }

  /**
   * A node's children, in one contiguous read.
   *
   * Children occupy a single index range by format invariant, so this is one
   * read of `count * 32` bytes rather than `count` reads — and `limit` is what
   * keeps a 400,000-entry directory from becoming a 12.8 MB one. Layout passes
   * a limit derived from the fold: children are size-descending, so the kept
   * ones are a prefix, and the first child below `minSweep` guarantees every
   * child after it is too.
   */
  children(index: number, limit?: number): NodeRecord[] {
    const parent = this.node(index);
    const total = parent.childCount;
    if (total === 0) return [];
    const count = limit === undefined ? total : Math.max(0, Math.min(total, Math.trunc(limit)));
    if (count === 0) return [];

    const first = parent.firstChild;
    if (first + count > this.#header.nodeCount) {
      throw new SnapshotRangeError(`Node ${index} claims children ${first}..${first + count - 1}, past a node count of ${this.#header.nodeCount}.`);
    }

    const raw = this.#source.read(this.#header.nodesOffset + first * RECORD_SIZE, count * RECORD_SIZE);
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const out: NodeRecord[] = new Array<NodeRecord>(count);
    for (let i = 0; i < count; i += 1) {
      out[i] = decodeRecord(dv, i * RECORD_SIZE, first + i);
    }
    return out;
  }

  /** A node's own name: a single path component, never a path. */
  name(index: number): string {
    const record = this.node(index);
    return this.nameOf(record);
  }

  /** The same, when the record is already in hand — layout has it and should not re-read. */
  nameOf(record: NodeRecord): string {
    if (record.nameLength === 0) return '';
    if (record.nameOffset + record.nameLength > this.#header.namesLength) {
      throw new SnapshotRangeError(`Node ${record.index} names bytes ${record.nameOffset}..${record.nameOffset + record.nameLength} past a ${this.#header.namesLength}-byte name blob.`);
    }
    const raw = this.#source.read(this.#header.namesOffset + record.nameOffset, record.nameLength);
    return NAME_DECODER.decode(raw);
  }

  /**
   * The path to a node, by walking the parent chain and joining with '/'.
   *
   * The format stores no path strings — a name is a single path component — so
   * this is the only way to get one, and it costs one read per level.
   *
   * ⚠️ `rootPath` IS HOW AN ABSOLUTE PATH IS BUILT, and that is now the frozen
   * rule rather than this reader's workaround. The root node's name is EMPTY
   * (`nameLength == 0`); the scanned root's absolute path lives in
   * `manifest.volume.root` and only there. No single path component can
   * represent `/System/Volumes/Data`, so any convention that put something in
   * the root's name field would invite two readers to disagree by one
   * component — silently, in every path shown to the user and every path handed
   * to the deletion guard.
   *
   * So: pass `manifest.volume.root` and it SUBSTITUTES for the root's empty
   * component, giving an absolute path. Omit it and the components join as
   * stored — beginning with the root's empty name, so the result is rooted at
   * `/` and is fine for display but must never reach `guardPath` or a deletion.
   */
  path(index: number, rootPath?: string): string {
    this.#assertIndex(index);
    const parts: string[] = [];
    let cursor = index;
    // Terminates on `index === parent`, which is the root — no sentinel to test
    // for and no way to express "no parent" incorrectly.
    for (;;) {
      const record = this.node(cursor);
      const isRoot = record.parent === cursor;
      if (isRoot && rootPath !== undefined) {
        parts.push(rootPath.replace(/\/+$/, ''));
      } else {
        parts.push(this.nameOf(record));
      }
      if (isRoot) break;
      cursor = record.parent;
      if (parts.length > this.#header.nodeCount) {
        throw new SnapshotRangeError(`The parent chain from node ${index} does not terminate; this snapshot has a cycle.`);
      }
    }
    parts.reverse();
    const joined = parts.join('/');
    // A root of '/' would otherwise produce '//Users'.
    return joined.startsWith('//') ? joined.slice(1) : joined;
  }

  /** Nodes beneath this one. Stored rather than computed — it is the inspector's "N items" on the hover path. */
  descendants(index: number): number {
    return this.node(index).descendants;
  }

  /** The raw flags word. Classify it with `nodeFlags`. */
  flags(index: number): number {
    return this.node(index).flags;
  }

  #assertIndex(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= this.#header.nodeCount) {
      throw new SnapshotRangeError(`Node index ${index} is outside 0..${this.#header.nodeCount - 1}.`);
    }
  }
}

function decodeRecord(dv: DataView, at: number, index: number): NodeRecord {
  return {
    index,
    size: dv.getBigInt64(at + NODE_OFFSET_SIZE, true),
    firstChild: dv.getUint32(at + NODE_OFFSET_FIRST_CHILD, true),
    childCount: dv.getUint32(at + NODE_OFFSET_CHILD_COUNT, true),
    parent: dv.getUint32(at + NODE_OFFSET_PARENT, true),
    nameOffset: dv.getUint32(at + NODE_OFFSET_NAME_OFFSET, true),
    descendants: dv.getUint32(at + NODE_OFFSET_DESCENDANTS, true),
    nameLength: dv.getUint8(at + NODE_OFFSET_NAME_LENGTH),
    depth: dv.getUint8(at + NODE_OFFSET_DEPTH),
    flags: dv.getUint16(at + NODE_OFFSET_FLAGS, true),
  };
}

function validateSections(header: SnapshotHeader, byteLength: number): string | null {
  if (header.headerSize < HEADER_SIZE) {
    return `This snapshot declares a ${header.headerSize}-byte header, which is smaller than the ${HEADER_SIZE} bytes version ${SNAPSHOT_FORMAT_VERSION} defines.`;
  }
  const sections: ReadonlyArray<readonly [string, number, number]> = [
    ['nodes', header.nodesOffset, header.nodeCount * RECORD_SIZE],
    ['names', header.namesOffset, header.namesLength],
    ['manifest', header.manifestOffset, header.manifestLength],
  ];
  for (const [name, offset, length] of sections) {
    if (offset < header.headerSize) {
      return `This snapshot places its ${name} section at ${offset}, inside its own ${header.headerSize}-byte header.`;
    }
    if (offset + length > byteLength) {
      return `This snapshot's ${name} section runs to ${offset + length} bytes in a file of ${byteLength}, so it is truncated.`;
    }
  }
  if (header.nodeCount === 0) {
    return 'This snapshot contains no nodes, so there is no tree to draw.';
  }
  if (header.rootIndex >= header.nodeCount) {
    return `This snapshot names node ${header.rootIndex} as its root but contains only ${header.nodeCount} nodes.`;
  }
  return null;
}

function readManifest(source: ByteSource, header: SnapshotHeader): { ok: true; value: SnapshotManifest } | { ok: false; refusal: SnapshotRefusal } {
  if (header.manifestLength === 0) {
    return refuse('bad-manifest', 'This snapshot carries no manifest, so the volume it describes is unknown.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(MANIFEST_DECODER.decode(source.read(header.manifestOffset, header.manifestLength)));
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return refuse('bad-manifest', `This snapshot's manifest is not valid JSON: ${detail}`);
  }
  const missing = manifestShapeError(parsed);
  if (missing !== null) {
    // Refuse rather than coerce. A defaulted `containerUsed` is a wrong number
    // on a chart, arriving without any sign that it was invented.
    return refuse('bad-manifest', `This snapshot's manifest is missing or malformed at ${missing}.`);
  }
  return { ok: true, value: parsed as SnapshotManifest };
}

function manifestShapeError(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return 'the top level';
  const m = value as Record<string, unknown>;

  const volume = m['volume'];
  if (typeof volume !== 'object' || volume === null) return 'volume';
  const v = volume as Record<string, unknown>;
  for (const key of ['root', 'container'] as const) {
    if (typeof v[key] !== 'string') return `volume.${key}`;
  }
  for (const key of ['containerUsed', 'free', 'freePurgeable'] as const) {
    if (typeof v[key] !== 'number' || !Number.isFinite(v[key] as number)) return `volume.${key}`;
  }
  if (v['source'] !== 'diskutil' && v['source'] !== 'statfs') return 'volume.source';
  // Additive and optional: absent is the backward default and must open. A
  // value that is PRESENT but is neither of the two is refused rather than
  // coerced — silently treating an unrecognised scan kind as "volume" is how a
  // future third kind would draw a wrong wheel with no sign anything happened.
  const scanKind = v['scanKind'];
  if (scanKind !== undefined && scanKind !== 'volume' && scanKind !== 'folder') return 'volume.scanKind';

  const totals = m['totals'];
  if (typeof totals !== 'object' || totals === null) return 'totals';
  const t = totals as Record<string, unknown>;
  for (const key of ['nodeCount', 'attributedBytes', 'hiddenBytes'] as const) {
    if (typeof t[key] !== 'number' || !Number.isFinite(t[key] as number)) return `totals.${key}`;
  }

  const scanner = m['scanner'];
  if (typeof scanner !== 'object' || scanner === null) return 'scanner';
  const s = scanner as Record<string, unknown>;
  if (typeof s['version'] !== 'string') return 'scanner.version';
  const caps = s['capabilities'];
  if (typeof caps !== 'object' || caps === null) return 'scanner.capabilities';
  const c = caps as Record<string, unknown>;
  if (typeof c['cloneMapping'] !== 'boolean') return 'scanner.capabilities.cloneMapping';
  if (c['fullDiskAccess'] !== 'granted' && c['fullDiskAccess'] !== 'denied' && c['fullDiskAccess'] !== 'unknown') {
    return 'scanner.capabilities.fullDiskAccess';
  }

  const timing = m['timing'];
  if (typeof timing !== 'object' || timing === null) return 'timing';
  const ti = timing as Record<string, unknown>;
  for (const key of ['walkMs', 'serializeMs', 'peakRssBytes'] as const) {
    if (typeof ti[key] !== 'number' || !Number.isFinite(ti[key] as number)) return `timing.${key}`;
  }

  return null;
}
