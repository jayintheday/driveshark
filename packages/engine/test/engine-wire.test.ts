/**
 * The TypeScript half of the lockstep, checked against the frozen documents
 * rather than against itself.
 *
 * Every assertion here quotes `docs/snapshot-format.md` or
 * `docs/scanner-contract.md`. The point is not that the constants are
 * self-consistent — a file agrees with itself for free — but that they still
 * say what the specification says after somebody edits one of them.
 */

import { describe, expect, it } from 'vitest';

import * as W from '../src/wire/constants.js';

describe('versions', () => {
  it('are both 1', () => {
    expect(W.PROTOCOL_VERSION).toBe(1);
    expect(W.SNAPSHOT_FORMAT_VERSION).toBe(1);
  });
});

describe('the header', () => {
  it("is 128 bytes and starts with 'DKS1'", () => {
    expect(W.HEADER_SIZE).toBe(128);
    expect(W.MAGIC_BYTES).toBe('DKS1');
  });

  it('reads the same four bytes whether taken as characters or as a little-endian u32', () => {
    const bytes = new Uint8Array(4);
    for (let i = 0; i < 4; i += 1) bytes[i] = W.MAGIC_BYTES.charCodeAt(i);
    expect(new DataView(bytes.buffer).getUint32(0, true)).toBe(W.MAGIC_U32_LE);
  });

  it('places every field where the format table says', () => {
    expect({
      magic: W.HEADER_OFFSET_MAGIC,
      formatVersion: W.HEADER_OFFSET_FORMAT_VERSION,
      headerSize: W.HEADER_OFFSET_HEADER_SIZE,
      flags: W.HEADER_OFFSET_FLAGS,
      nodeCount: W.HEADER_OFFSET_NODE_COUNT,
      rootIndex: W.HEADER_OFFSET_ROOT_INDEX,
      nodesOffset: W.HEADER_OFFSET_NODES_OFFSET,
      namesOffset: W.HEADER_OFFSET_NAMES_OFFSET,
      namesLength: W.HEADER_OFFSET_NAMES_LENGTH,
      manifestOffset: W.HEADER_OFFSET_MANIFEST_OFFSET,
      manifestLength: W.HEADER_OFFSET_MANIFEST_LENGTH,
      scanIdLo: W.HEADER_OFFSET_SCAN_ID_LO,
      scanIdHi: W.HEADER_OFFSET_SCAN_ID_HI,
      startedAtMs: W.HEADER_OFFSET_STARTED_AT_MS,
      finishedAtMs: W.HEADER_OFFSET_FINISHED_AT_MS,
      reserved: W.HEADER_OFFSET_RESERVED,
    }).toEqual({
      magic: 0,
      formatVersion: 4,
      headerSize: 8,
      flags: 12,
      nodeCount: 16,
      rootIndex: 20,
      nodesOffset: 24,
      namesOffset: 32,
      namesLength: 40,
      manifestOffset: 48,
      manifestLength: 56,
      scanIdLo: 64,
      scanIdHi: 72,
      startedAtMs: 80,
      finishedAtMs: 88,
      reserved: 96,
    });
  });

  it('lands every multi-byte field on its natural alignment, so the header can be mapped as a struct', () => {
    const u64Fields = [
      W.HEADER_OFFSET_NODES_OFFSET,
      W.HEADER_OFFSET_NAMES_OFFSET,
      W.HEADER_OFFSET_NAMES_LENGTH,
      W.HEADER_OFFSET_MANIFEST_OFFSET,
      W.HEADER_OFFSET_MANIFEST_LENGTH,
      W.HEADER_OFFSET_SCAN_ID_LO,
      W.HEADER_OFFSET_SCAN_ID_HI,
      W.HEADER_OFFSET_STARTED_AT_MS,
      W.HEADER_OFFSET_FINISHED_AT_MS,
    ];
    for (const offset of u64Fields) expect(offset % 8).toBe(0);
    expect(W.HEADER_OFFSET_RESERVED + 32).toBe(W.HEADER_SIZE);
  });

  it('assigns compact to bit 0', () => {
    expect(W.HEADER_FLAG_COMPACT_BIT).toBe(0);
    expect(W.HEADER_FLAG_COMPACT).toBe(1);
  });
});

describe('the node record', () => {
  it('is 32 bytes with the documented field offsets', () => {
    expect(W.RECORD_SIZE).toBe(32);
    expect({
      size: W.NODE_OFFSET_SIZE,
      firstChild: W.NODE_OFFSET_FIRST_CHILD,
      childCount: W.NODE_OFFSET_CHILD_COUNT,
      parent: W.NODE_OFFSET_PARENT,
      nameOffset: W.NODE_OFFSET_NAME_OFFSET,
      descendants: W.NODE_OFFSET_DESCENDANTS,
      nameLength: W.NODE_OFFSET_NAME_LENGTH,
      depth: W.NODE_OFFSET_DEPTH,
      flags: W.NODE_OFFSET_FLAGS,
    }).toEqual({
      size: 0,
      firstChild: 8,
      childCount: 12,
      parent: 16,
      nameOffset: 20,
      descendants: 24,
      nameLength: 28,
      depth: 29,
      flags: 30,
    });
  });

  it('divides the section offset, so nodes[i] is a fixed stride rather than a scan', () => {
    expect(W.HEADER_SIZE % W.RECORD_SIZE).toBe(0);
    expect(W.RECORD_SIZE % W.SECTION_ALIGNMENT).toBe(0);
  });

  it('bounds a name at 255, which is why nameLength is a u8', () => {
    expect(W.NAME_MAX).toBe(255);
  });
});

describe('node flag bits', () => {
  it('runs directory at 0 through protected at 11, in the documented order', () => {
    expect([
      W.FLAG_DIRECTORY_BIT,
      W.FLAG_SYMLINK_BIT,
      W.FLAG_DATALESS_BIT,
      W.FLAG_PACKAGE_BIT,
      W.FLAG_HARDLINK_DEDUPED_BIT,
      W.FLAG_APPARENT_EXCEEDS_ALLOCATED_BIT,
      W.FLAG_ACCESS_DENIED_BIT,
      W.FLAG_MOUNT_POINT_BIT,
      W.FLAG_FIRMLINK_SKIPPED_BIT,
      W.FLAG_AGGREGATE_BIT,
      W.FLAG_TRUNCATED_BIT,
      W.FLAG_PROTECTED_BIT,
    ]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('derives every mask from its bit, with no two masks alike', () => {
    const masks = [
      W.FLAG_DIRECTORY,
      W.FLAG_SYMLINK,
      W.FLAG_DATALESS,
      W.FLAG_PACKAGE,
      W.FLAG_HARDLINK_DEDUPED,
      W.FLAG_APPARENT_EXCEEDS_ALLOCATED,
      W.FLAG_ACCESS_DENIED,
      W.FLAG_MOUNT_POINT,
      W.FLAG_FIRMLINK_SKIPPED,
      W.FLAG_AGGREGATE,
      W.FLAG_TRUNCATED,
      W.FLAG_PROTECTED,
    ];
    expect(masks).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048]);
    expect(new Set(masks).size).toBe(masks.length);
  });

  it('reserves bits 12 to 15, and no flag reaches them', () => {
    expect(W.FLAG_RESERVED_MASK).toBe(0xf000);
    const all = W.FLAG_DIRECTORY | W.FLAG_SYMLINK | W.FLAG_DATALESS | W.FLAG_PACKAGE
      | W.FLAG_HARDLINK_DEDUPED | W.FLAG_APPARENT_EXCEEDS_ALLOCATED | W.FLAG_ACCESS_DENIED
      | W.FLAG_MOUNT_POINT | W.FLAG_FIRMLINK_SKIPPED | W.FLAG_AGGREGATE | W.FLAG_TRUNCATED | W.FLAG_PROTECTED;
    expect(all & W.FLAG_RESERVED_MASK).toBe(0);
    // The whole word still fits the u16 the record declares.
    expect(all).toBeLessThan(0x1_0000);
  });
});

describe('the wire', () => {
  it('guards a line at 1 MiB', () => {
    expect(W.MAX_LINE_BYTES).toBe(1024 * 1024);
  });

  it('separates version mismatch and reconciliation drift from the general error', () => {
    expect(W.EXIT_OK).toBe(0);
    expect(W.EXIT_ERROR).toBe(1);
    expect(W.EXIT_REFUSED).toBe(2);
    expect(W.EXIT_RECONCILIATION_DRIFT).toBe(3);
    expect(W.EXIT_CANCELLED).toBe(130);
    expect(new Set([W.EXIT_OK, W.EXIT_ERROR, W.EXIT_REFUSED, W.EXIT_RECONCILIATION_DRIFT, W.EXIT_CANCELLED]).size).toBe(5);
  });
});
