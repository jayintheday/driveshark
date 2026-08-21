/**
 * A `.dsks` image built by hand, for the shapes the mock generator will not
 * produce.
 *
 * ⚠️ THE MOCK IS THE WRONG TOOL FOR A LAYOUT EDGE. `mock/fixture-tree.ts`
 * generates a PLAUSIBLE volume, which is exactly the shape that never finds the
 * cases that break a layout: a directory of nothing but zero-byte files, one
 * child holding everything, sixty-five thousand siblings, a chain of one-child
 * wrappers, a subtree the scanner was refused. Those are written out here, node
 * by node, and opened through the real reader so a fixture the format would
 * reject fails at construction rather than halfway through a test.
 *
 * Not a `*.test.ts`, so vitest does not collect it — the root config's include
 * is `packages/*​/test/**​/*.test.ts` exactly. It IS covered by
 * `tsconfig.test.json`, whose include is `test/**​/*.ts`.
 *
 * ⚠️ IT LIVES HERE BECAUSE IT HAD TWO COPIES. `engine-treemap.test.ts` and
 * `engine-treemap-hoist.test.ts` both need it, and a second builder is a second
 * place for a format invariant to be spelled slightly differently — which on a
 * hand-written binary means a test passing against a snapshot no writer would
 * ever produce.
 */

import {
  FLAG_DIRECTORY,
  HEADER_OFFSET_FORMAT_VERSION,
  HEADER_OFFSET_HEADER_SIZE,
  HEADER_OFFSET_MANIFEST_LENGTH,
  HEADER_OFFSET_MANIFEST_OFFSET,
  HEADER_OFFSET_NAMES_LENGTH,
  HEADER_OFFSET_NAMES_OFFSET,
  HEADER_OFFSET_NODE_COUNT,
  HEADER_OFFSET_NODES_OFFSET,
  HEADER_OFFSET_ROOT_INDEX,
  HEADER_SIZE,
  MAGIC_BYTES,
  MemoryByteSource,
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
  SECTION_ALIGNMENT,
  SNAPSHOT_FORMAT_VERSION,
  SnapshotView,
  type SnapshotManifest,
} from '../../src/index.js';

export interface Spec {
  readonly name: string;
  /** Own bytes. A directory owns zero, by the ruling `mock/fixture-tree.ts` records. */
  readonly own?: bigint;
  readonly flags?: number;
  readonly children?: readonly Spec[];
}

interface Built {
  name: string;
  flags: number;
  size: bigint;
  descendants: number;
  children: Built[];
}

/** Roll sizes up and sort every child list size-descending, exactly as the writer must. */
function realise(spec: Spec): Built {
  const children = (spec.children ?? []).map(realise);
  let size = spec.own ?? 0n;
  let descendants = 0;
  for (const child of children) {
    size += child.size;
    descendants += 1 + child.descendants;
  }
  children.sort((a, b) => (a.size === b.size ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.size > b.size ? -1 : 1));
  return { name: spec.name, flags: spec.flags ?? 0, size, descendants, children };
}

function align(value: number): number {
  const over = value % SECTION_ALIGNMENT;
  return over === 0 ? value : value + (SECTION_ALIGNMENT - over);
}

export interface FixtureOptions {
  readonly hiddenBytes?: number;
  readonly scanKind?: 'volume' | 'folder';
}

/**
 * A whole `.dsks` image from a spec, opened through the real reader.
 *
 * BFS level order, which is what makes the format's three invariants fall out at
 * once: contiguous child ranges, every index above its parent's, one forward
 * pass visiting every parent first.
 */
export function fixtureView(spec: Spec, opts: FixtureOptions = {}): SnapshotView {
  const root = realise(spec);
  const order: Built[] = [root];
  const parentOf: number[] = [0];
  const depthOf: number[] = [0];
  const firstChild: number[] = [];
  const encoder = new TextEncoder();

  for (let i = 0; i < order.length; i += 1) {
    const node = order[i];
    if (node === undefined) break;
    firstChild[i] = order.length;
    for (const child of node.children) {
      order.push(child);
      parentOf.push(i);
      depthOf.push((depthOf[i] ?? 0) + 1);
    }
  }

  const nodeCount = order.length;
  const nodesOffset = HEADER_SIZE;
  const namesOffset = align(nodesOffset + nodeCount * RECORD_SIZE);

  const nameBytes: Uint8Array[] = [];
  const nameOffsets = new Uint32Array(nodeCount);
  const nameLengths = new Uint8Array(nodeCount);
  let namesLength = 0;
  for (let i = 0; i < nodeCount; i += 1) {
    const node = order[i];
    if (node === undefined) continue;
    const encoded = encoder.encode(node.name).subarray(0, 255);
    nameOffsets[i] = namesLength;
    nameLengths[i] = encoded.byteLength;
    nameBytes.push(encoded);
    namesLength += encoded.byteLength;
  }

  const attributed = root.size;
  const hiddenBytes = opts.hiddenBytes ?? 0;
  const manifest: SnapshotManifest = {
    volume: {
      root: '/Volumes/Fixture',
      container: '/dev/disk9',
      containerUsed: Number(attributed) + hiddenBytes,
      free: 1_000_000_000,
      freePurgeable: 0,
      source: 'diskutil',
      ...(opts.scanKind === undefined ? {} : { scanKind: opts.scanKind }),
    },
    totals: { nodeCount, attributedBytes: Number(attributed), hiddenBytes },
    scanner: { version: '0.0.0-fixture', capabilities: { cloneMapping: false, fullDiskAccess: 'granted' } },
    timing: { walkMs: 0, serializeMs: 0, peakRssBytes: 0 },
  };
  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  const manifestOffset = align(namesOffset + namesLength);

  const bytes = new Uint8Array(manifestOffset + manifestBytes.byteLength);
  const dv = new DataView(bytes.buffer);
  for (let i = 0; i < 4; i += 1) bytes[i] = MAGIC_BYTES.charCodeAt(i);
  dv.setUint32(HEADER_OFFSET_FORMAT_VERSION, SNAPSHOT_FORMAT_VERSION, true);
  dv.setUint32(HEADER_OFFSET_HEADER_SIZE, HEADER_SIZE, true);
  dv.setUint32(HEADER_OFFSET_NODE_COUNT, nodeCount, true);
  dv.setUint32(HEADER_OFFSET_ROOT_INDEX, 0, true);
  dv.setBigUint64(HEADER_OFFSET_NODES_OFFSET, BigInt(nodesOffset), true);
  dv.setBigUint64(HEADER_OFFSET_NAMES_OFFSET, BigInt(namesOffset), true);
  dv.setBigUint64(HEADER_OFFSET_NAMES_LENGTH, BigInt(namesLength), true);
  dv.setBigUint64(HEADER_OFFSET_MANIFEST_OFFSET, BigInt(manifestOffset), true);
  dv.setBigUint64(HEADER_OFFSET_MANIFEST_LENGTH, BigInt(manifestBytes.byteLength), true);

  for (let i = 0; i < nodeCount; i += 1) {
    const node = order[i];
    if (node === undefined) continue;
    const at = nodesOffset + i * RECORD_SIZE;
    dv.setBigInt64(at + NODE_OFFSET_SIZE, node.size, true);
    dv.setUint32(at + NODE_OFFSET_FIRST_CHILD, node.children.length > 0 ? (firstChild[i] ?? 0) : 0, true);
    dv.setUint32(at + NODE_OFFSET_CHILD_COUNT, node.children.length, true);
    dv.setUint32(at + NODE_OFFSET_PARENT, parentOf[i] ?? 0, true);
    dv.setUint32(at + NODE_OFFSET_NAME_OFFSET, nameOffsets[i] ?? 0, true);
    dv.setUint32(at + NODE_OFFSET_DESCENDANTS, node.descendants, true);
    dv.setUint8(at + NODE_OFFSET_NAME_LENGTH, nameLengths[i] ?? 0);
    dv.setUint8(at + NODE_OFFSET_DEPTH, Math.min(255, depthOf[i] ?? 0));
    dv.setUint16(at + NODE_OFFSET_FLAGS, node.flags, true);
  }

  let cursor = namesOffset;
  for (const encoded of nameBytes) {
    bytes.set(encoded, cursor);
    cursor += encoded.byteLength;
  }
  bytes.set(manifestBytes, manifestOffset);

  const opened = SnapshotView.open(new MemoryByteSource(bytes));
  if (!opened.ok) throw new Error(`The fixture builder produced a snapshot the reader refused: ${opened.refusal.message}`);
  return opened.view;
}

export function file(name: string, bytes: bigint): Spec {
  return { name, own: bytes };
}

export function dir(name: string, children: readonly Spec[], flags = FLAG_DIRECTORY): Spec {
  return { name, flags, children };
}
