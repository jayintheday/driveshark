/**
 * mock/fixture-tree.ts — a whole `.dsks` image, generated in memory, from a seed.
 *
 * This is what unblocks everything else before the Swift scanner exists. The
 * app can pick a volume, run a "scan", draw a chart, hover it, re-root it and
 * animate the morph against a 200,000-node tree that obeys every invariant the
 * real format promises — without a scanner, without touching a disk, and
 * without any code path that would not also be exercised by a real snapshot.
 * The mock is a WRITER, not a fake reader: the bytes go through
 * `SnapshotView` exactly as a scanner's would.
 *
 * That makes it the second thing this package proves. If the generator and the
 * reader disagree about a byte offset, the tests fail here rather than in Phase
 * 2 against a Swift writer nobody can step through from TypeScript.
 *
 * ⚠️ DETERMINISTIC FROM THE SEED, and it has to be. A layout regression is only
 * a diff if the input is identical every time; a mock with `Math.random()` in
 * it turns "the chart changed" into an argument.
 *
 * ⚠️ THE NAMES ARE SYNTHETIC AND MUST STAY THAT WAY. Nothing here is derived
 * from a real disk, a real volume name or a real path. A scan result is a map
 * of somebody's life, and the rule that it never reaches the repository has no
 * exception for test fixtures.
 */

import {
  FLAG_ACCESS_DENIED,
  FLAG_DATALESS,
  FLAG_DIRECTORY,
  FLAG_PACKAGE,
  FLAG_SYMLINK,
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
  SECTION_ALIGNMENT,
  SNAPSHOT_FORMAT_VERSION,
} from '../wire/constants.js';
import { MemoryByteSource } from '../snapshot/memory-source.js';
import { SnapshotView, type SnapshotManifest } from '../snapshot/view.js';

/** APFS's block size, and why an allocated size is always a multiple of it. */
const BLOCK = 4096;

export interface MockSnapshotOptions {
  /** Same seed, same bytes, forever. */
  readonly seed?: number;
  /** Nodes to aim for. The generator lands within a few of it, never over. */
  readonly targetNodes?: number;
  /** Deepest level generated. The root is depth 0. */
  readonly maxDepth?: number;
  /** The mount root recorded in the manifest. Synthetic. */
  readonly volumeRoot?: string;
  /** Container capacity in bytes. Free space follows from it and what was generated. */
  readonly capacityBytes?: number;
  /** Fraction of `containerUsed` that no node accounts for — denied subtrees and the rest. Ignored for a folder scan. */
  readonly hiddenFraction?: number;
  /**
   * Which shape of scan this snapshot came from. Defaults to `'volume'`.
   *
   * ⚠️ `'folder'` IS THE TRAP, AND IT IS WHY THIS OPTION EXISTS. A folder scan
   * (`driveshark-scan scan --root <path>`) reports `totals.hiddenBytes: 0` —
   * hidden space is a volume-scan concept — while `volume.containerUsed` STILL
   * DESCRIBES THE WHOLE VOLUME the folder sits on. The two numbers are about
   * different things, so any reader that subtracts one from the other invents a
   * vast fictional residual. The layout did exactly that once, and drew a
   * volume-sized hidden wedge over somebody's Downloads folder. This fixture
   * keeps that trap sprung.
   */
  readonly scanKind?: 'volume' | 'folder';
}

/**
 * `mulberry32`. Thirty-two bits of state, no dependencies, and identical output
 * on every engine — which is the only property that matters here.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A directory contributes ZERO bytes of its own.
 *
 * Orchestrator ruling at the end of Phase 1, now in `docs/scanner-contract.md`:
 * the rule exists so the oracle and the product walker agree BY DEFINITION
 * rather than by the coincidence that APFS directories report `st_blocks = 0`.
 * `getattrlistbulk` returns no `fileattr` fields for directories at all, so the
 * concurrent walker could not cheaply do otherwise. Whatever a directory's own
 * blocks actually held lands in the parent's fold residual, which is where
 * unattributed bytes belong.
 *
 * The consequence for layout is worth naming: a directory whose children were
 * all kept now has a tail of exactly zero and gets NO fold arc. Folds appear
 * where bytes were actually folded, and nowhere else.
 */
const DIRECTORY_OWN_BYTES = 0n;

interface MockNode {
  name: string;
  flags: number;
  /** Own bytes. Zero for a directory, by the ruling above. */
  own: bigint;
  /** Rolled up. Filled in bottom-up. */
  size: bigint;
  descendants: number;
  children: MockNode[];
}

const TOP_LEVEL = [
  'Applications',
  'Users',
  'Library',
  'Developer',
  'Media',
  'Archives',
  'Containers',
  'Caches',
  'Backups',
  'Scratch',
] as const;

const DIR_WORDS = [
  'projects', 'assets', 'renders', 'exports', 'imports', 'sources', 'build', 'cache',
  'vendor', 'modules', 'fixtures', 'samples', 'sessions', 'takes', 'proxies', 'masters',
  'library', 'support', 'state', 'logs', 'snapshots', 'thumbnails', 'previews', 'index',
  'chapters', 'volumes', 'series', 'season', 'archive', 'staging', 'inbox', 'outbox',
] as const;

const FILE_WORDS = [
  'clip', 'take', 'render', 'master', 'proxy', 'bundle', 'chunk', 'segment',
  'frame', 'layer', 'texture', 'sample', 'session', 'report', 'index', 'manifest',
  'record', 'capture', 'export', 'draft', 'sheet', 'model', 'volume', 'scene',
] as const;

const FILE_EXTS = ['.mov', '.mp4', '.wav', '.aiff', '.psd', '.tiff', '.zip', '.dmg', '.bin', '.dat', '.log', '.json'] as const;

function pick<T>(list: readonly T[], rng: () => number): T {
  const item = list[Math.floor(rng() * list.length)];
  // `noUncheckedIndexedAccess` earns its keep everywhere except here, where the
  // index is constructed in range by definition.
  return item ?? (list[0] as T);
}

/**
 * A file's ALLOCATED size: heavy-tailed, and always a whole number of 4 KiB
 * blocks.
 *
 * A plausible distribution matters more than it looks. The fold is a prefix
 * scan over size-descending children, so a tree of uniformly-sized files would
 * fold nothing and lay out every node — a mock that made the layout look slow,
 * or fast, for reasons a real disk would not reproduce.
 */
function fileSize(rng: () => number): bigint {
  const roll = rng();
  let bytes: number;
  if (roll < 0.0004) {
    // The handful of enormous ones: disk images, video masters, VM bundles.
    bytes = 2e9 + rng() * 38e9;
  } else if (roll < 0.012) {
    bytes = 8e7 + rng() * 1.2e9;
  } else if (roll < 0.14) {
    bytes = 1e6 + rng() * 6e7;
  } else {
    bytes = 512 + rng() * 900_000;
  }
  const blocks = Math.max(1, Math.ceil(bytes / BLOCK));
  return BigInt(blocks) * BigInt(BLOCK);
}

function fileName(rng: () => number, ordinal: number): string {
  return `${pick(FILE_WORDS, rng)}-${ordinal.toString(36)}${pick(FILE_EXTS, rng)}`;
}

function dirName(rng: () => number, ordinal: number): string {
  const word = pick(DIR_WORDS, rng);
  return rng() < 0.35 ? `${word}-${ordinal.toString(36)}` : word;
}

/**
 * Grow a subtree of exactly `budget` nodes, this one included.
 *
 * Budget-splitting rather than level-by-level growth, because it is the only
 * shape that produces BOTH the deep chains and the wide flat directories a real
 * volume has, from one deterministic pass with an exact node count.
 */
function grow(rng: () => number, depth: number, budget: number, maxDepth: number, ordinal: { n: number }): MockNode {
  ordinal.n += 1;
  if (budget <= 1 || depth >= maxDepth) {
    // A small share of leaves are the interesting kinds — the ones the
    // inspector has to explain rather than merely show.
    const roll = rng();
    if (roll < 0.004) {
      return { name: fileName(rng, ordinal.n), flags: FLAG_SYMLINK, own: BigInt(BLOCK), size: 0n, descendants: 0, children: [] };
    }
    if (roll < 0.02) {
      // Evicted to iCloud: near-zero local blocks against a real apparent size.
      return { name: fileName(rng, ordinal.n), flags: FLAG_DATALESS, own: BigInt(BLOCK), size: 0n, descendants: 0, children: [] };
    }
    return { name: fileName(rng, ordinal.n), flags: 0, own: fileSize(rng), size: 0n, descendants: 0, children: [] };
  }

  const isPackage = depth >= 2 && rng() < 0.03;
  const node: MockNode = {
    name: isPackage ? `${dirName(rng, ordinal.n)}.app` : dirName(rng, ordinal.n),
    flags: FLAG_DIRECTORY | (isPackage ? FLAG_PACKAGE : 0),
    own: DIRECTORY_OWN_BYTES,
    size: 0n,
    descendants: 0,
    children: [],
  };

  // Refused subtrees: bytes unknown, so they contribute nothing and land in
  // hidden space. This is what a scan without Full Disk Access looks like — and
  // with a directory's own metadata at zero, such a node's size really is zero.
  if (depth >= 2 && rng() < 0.002) {
    node.flags |= FLAG_ACCESS_DENIED;
    return node;
  }

  let remaining = budget - 1;
  if (remaining <= 0) return node;

  // One directory in fifty is flat and enormous — mail stores, module caches,
  // sprite dumps. `childCount` is a u32 in the format precisely for these, and
  // the fold's read limit is what stops one costing a 12.8 MB read.
  const wide = rng() < 0.02;
  const wanted = wide
    ? 400 + Math.floor(rng() * 2600)
    : Math.max(2, Math.round(Math.pow(remaining, 0.45) * (0.8 + rng() * 0.9)));
  const n = Math.max(1, Math.min(remaining, wanted));

  // Zipf-ish shares, so a directory has a couple of big subtrees and a long
  // tail rather than n equal ones.
  const weights = new Float64Array(n);
  let sum = 0;
  const alpha = 1.05 + rng() * 0.45;
  for (let i = 0; i < n; i += 1) {
    const w = Math.pow(i + 1, -alpha) * (0.75 + rng() * 0.5);
    weights[i] = w;
    sum += w;
  }

  for (let i = 0; i < n; i += 1) {
    const childrenLeft = n - i;
    if (remaining < childrenLeft) break;
    const share = i === n - 1 ? remaining : Math.floor((remaining * (weights[i] ?? 0)) / sum);
    // Every child gets at least one node, and never more than leaves the rest
    // one each.
    const childBudget = Math.max(1, Math.min(share, remaining - (childrenLeft - 1)));
    node.children.push(grow(rng, depth + 1, childBudget, maxDepth, ordinal));
    remaining -= childBudget;
    sum -= weights[i] ?? 0;
    if (remaining <= 0) break;
  }

  return node;
}

/**
 * Roll sizes up, count descendants, and sort every child list size-descending.
 *
 * The sort is the WRITER's job, once, and it is what lets the reader never
 * sort: layout runs on every re-root and would otherwise pay for it each time.
 * Ties break on name so the output does not depend on the sort's stability.
 */
function finalise(node: MockNode): void {
  let total = node.own;
  let descendants = 0;
  for (const child of node.children) {
    finalise(child);
    total += child.size;
    descendants += 1 + child.descendants;
  }
  node.size = total;
  node.descendants = descendants;
  node.children.sort((a, b) => (a.size === b.size ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.size > b.size ? -1 : 1));
}

export interface MockSnapshot {
  /** The complete `.dsks` image. */
  readonly bytes: Uint8Array;
  readonly nodeCount: number;
  /** The manifest that was written, for tests that want to assert against it without reopening. */
  readonly manifest: SnapshotManifest;
}

/** Generate a snapshot image. Same options in, same bytes out. */
export function buildMockSnapshot(opts: MockSnapshotOptions = {}): MockSnapshot {
  const seed = opts.seed ?? 20260816;
  const targetNodes = opts.targetNodes ?? 200_000;
  // 11 rather than a shallower cap: budget forced into a leaf at the depth
  // limit is budget lost, so a deeper tree lands closer to `targetNodes`
  // (198,805 against 196,790 at 9) [verified: run] and gives rings 8 and beyond
  // something to hold when a caller raises `maxDepth` past the default seven.
  const maxDepth = opts.maxDepth ?? 11;
  const volumeRoot = opts.volumeRoot ?? '/Volumes/MockData';
  const hiddenFraction = opts.hiddenFraction ?? 0.031;

  const rng = mulberry32(seed);
  const ordinal = { n: 0 };

  const root: MockNode = {
    // ⚠️ EMPTY, BY THE FROZEN RULING. `nameLength == 0` on the root: the
    // scanned root's absolute path lives in `manifest.volume.root` and only
    // there. No single path component can represent `/System/Volumes/Data`, so
    // any convention that puts something here invites two readers to disagree
    // by one component — silently, in every path shown to the user and every
    // path handed to the deletion guard. This generator stands in for the
    // scanner, so it obeys the same rule.
    name: '',
    flags: FLAG_DIRECTORY,
    own: DIRECTORY_OWN_BYTES,
    size: 0n,
    descendants: 0,
    children: [],
  };

  // Top level gets named subtrees with deliberately uneven budgets, so the
  // first ring has a couple of dominant arcs and several thin ones — the shape
  // the fold and the hue ramp are both tuned against.
  const topWeights = TOP_LEVEL.map((_, i) => Math.pow(i + 1, -1.25) * (0.6 + rng() * 0.8));
  const topSum = topWeights.reduce((a, b) => a + b, 0);
  let budgetLeft = Math.max(TOP_LEVEL.length + 1, targetNodes - 1);
  for (let i = 0; i < TOP_LEVEL.length; i += 1) {
    const left = TOP_LEVEL.length - i;
    const share = i === TOP_LEVEL.length - 1 ? budgetLeft : Math.floor((budgetLeft * (topWeights[i] ?? 0)) / topSum);
    const childBudget = Math.max(1, Math.min(share, budgetLeft - (left - 1)));
    const subtree = grow(rng, 1, childBudget, maxDepth, ordinal);
    subtree.name = TOP_LEVEL[i] ?? `top-${i}`;
    subtree.flags |= FLAG_DIRECTORY;
    root.children.push(subtree);
    budgetLeft -= childBudget;
  }

  finalise(root);

  const attributed = root.size;
  // A folder scan reports no hidden space, and its `containerUsed` still
  // describes the VOLUME — here, one an order of magnitude larger than the tree
  // that was walked, so a reader that subtracts the two produces something
  // absurd rather than something merely wrong.
  const folderScan = opts.scanKind === 'folder';
  const containerUsed = folderScan
    ? attributed * 11n + BigInt(BLOCK)
    : attributed + (attributed * BigInt(Math.round(hiddenFraction * 1_000_000))) / 1_000_000n;
  const hiddenBytes = folderScan ? 0n : containerUsed - attributed;
  const capacity = opts.capacityBytes ?? Number(containerUsed) * 1.42;
  const free = Math.max(0, Math.round(capacity - Number(containerUsed)));

  const manifest: SnapshotManifest = {
    volume: {
      root: volumeRoot,
      container: '/dev/disk9',
      containerUsed: Number(containerUsed),
      free,
      freePurgeable: Math.round(free * 0.08),
      source: 'diskutil',
      // ⚠️ WRITTEN ONLY WHEN THE CALLER ASKS FOR ONE, so the DEFAULT fixture
      // omits the key entirely and therefore exercises the backward default
      // (absent means "volume") on every test that uses it — which is most of
      // them. A mock that always wrote the key would leave the one path taken
      // by every snapshot already on a user's disk completely uncovered.
      ...(opts.scanKind === undefined ? {} : { scanKind: opts.scanKind }),
    },
    totals: {
      nodeCount: 1 + root.descendants,
      attributedBytes: Number(attributed),
      hiddenBytes: Number(hiddenBytes),
    },
    scanner: {
      version: '0.0.0-mock',
      capabilities: { cloneMapping: false, fullDiskAccess: 'granted' },
    },
    timing: { walkMs: 0, serializeMs: 0, peakRssBytes: 0 },
  };

  return serialise(root, manifest, seed);
}

/** Open a generated snapshot. A refusal here is a bug in this file, so it throws. */
export function openMockSnapshot(opts: MockSnapshotOptions = {}): SnapshotView {
  const mock = buildMockSnapshot(opts);
  const opened = SnapshotView.open(new MemoryByteSource(mock.bytes));
  if (!opened.ok) {
    throw new Error(`The mock generator produced a snapshot its own reader refused: ${opened.refusal.message}`);
  }
  return opened.view;
}

function align(value: number): number {
  const over = value % SECTION_ALIGNMENT;
  return over === 0 ? value : value + (SECTION_ALIGNMENT - over);
}

/**
 * Write the image.
 *
 * BFS level order, which is what makes every invariant fall out at once: a
 * node's children land in one contiguous range, every index is greater than its
 * parent's, and one forward pass visits every parent before any of its
 * children.
 */
function serialise(root: MockNode, manifest: SnapshotManifest, seed: number): MockSnapshot {
  const order: MockNode[] = [root];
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
  const nodesLength = nodeCount * RECORD_SIZE;
  const namesOffset = align(nodesOffset + nodesLength);

  const nameBytes: Uint8Array[] = [];
  const nameOffsets = new Uint32Array(nodeCount);
  const nameLengths = new Uint8Array(nodeCount);
  let namesLength = 0;
  for (let i = 0; i < nodeCount; i += 1) {
    const node = order[i];
    if (node === undefined) continue;
    let encoded = encoder.encode(node.name);
    // NAME_MAX is 255 and `nameLength` is a u8; a generator that produced a
    // longer name would write a record the reader cannot describe.
    if (encoded.byteLength > 255) encoded = encoded.subarray(0, 255);
    nameOffsets[i] = namesLength;
    nameLengths[i] = encoded.byteLength;
    nameBytes.push(encoded);
    namesLength += encoded.byteLength;
  }

  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  const manifestOffset = align(namesOffset + namesLength);
  const total = manifestOffset + manifestBytes.byteLength;

  const bytes = new Uint8Array(total);
  const dv = new DataView(bytes.buffer);

  // --- header ---
  for (let i = 0; i < 4; i += 1) bytes[i] = MAGIC_BYTES.charCodeAt(i);
  dv.setUint32(HEADER_OFFSET_FORMAT_VERSION, SNAPSHOT_FORMAT_VERSION, true);
  dv.setUint32(HEADER_OFFSET_HEADER_SIZE, HEADER_SIZE, true);
  dv.setUint32(HEADER_OFFSET_FLAGS, 0, true);
  dv.setUint32(HEADER_OFFSET_NODE_COUNT, nodeCount, true);
  dv.setUint32(HEADER_OFFSET_ROOT_INDEX, 0, true);
  dv.setBigUint64(HEADER_OFFSET_NODES_OFFSET, BigInt(nodesOffset), true);
  dv.setBigUint64(HEADER_OFFSET_NAMES_OFFSET, BigInt(namesOffset), true);
  dv.setBigUint64(HEADER_OFFSET_NAMES_LENGTH, BigInt(namesLength), true);
  dv.setBigUint64(HEADER_OFFSET_MANIFEST_OFFSET, BigInt(manifestOffset), true);
  dv.setBigUint64(HEADER_OFFSET_MANIFEST_LENGTH, BigInt(manifestBytes.byteLength), true);
  // A scan id derived from the seed, so a mock run is identifiable and still
  // reproducible. Not random: two runs of the same seed are the same scan.
  dv.setBigUint64(HEADER_OFFSET_SCAN_ID_LO, BigInt(seed) * 0x9e3779b97f4a7c15n & 0xffffffffffffffffn, true);
  dv.setBigUint64(HEADER_OFFSET_SCAN_ID_HI, BigInt(seed), true);
  dv.setBigInt64(HEADER_OFFSET_STARTED_AT_MS, 0n, true);
  dv.setBigInt64(HEADER_OFFSET_FINISHED_AT_MS, 0n, true);

  // --- nodes ---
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

  // --- names, then the zero padding up to the manifest ---
  let cursor = namesOffset;
  for (const encoded of nameBytes) {
    bytes.set(encoded, cursor);
    cursor += encoded.byteLength;
  }

  bytes.set(manifestBytes, manifestOffset);

  return { bytes, nodeCount, manifest };
}

/** A volume as the picker sees one. Synthetic, and shaped like what a real `volumes` query will return. */
export interface MockVolume {
  readonly id: string;
  readonly name: string;
  /** What a scan would walk. */
  readonly mountRoot: string;
  readonly container: string;
  readonly capacityBytes: number;
  readonly usedBytes: number;
  readonly freeBytes: number;
  readonly freePurgeableBytes: number;
  readonly filesystem: string;
  readonly isStartupVolume: boolean;
  readonly removable: boolean;
}

/**
 * The picker's list, before any real volume enumeration exists.
 *
 * The startup volume's mount root is `/System/Volumes/Data` rather than `/`,
 * which is not a detail to tidy: `/` is a read-only sealed snapshot and the
 * user's bytes are physically on the Data volume. A picker that offered `/`
 * would produce a scan that found almost nothing and looked broken.
 */
export function mockVolumes(): MockVolume[] {
  return [
    {
      id: 'mock-startup',
      name: 'Macintosh HD',
      mountRoot: '/System/Volumes/Data',
      container: '/dev/disk3',
      capacityBytes: 994_662_584_320,
      usedBytes: 128_500_000_000,
      freeBytes: 254_162_584_320,
      freePurgeableBytes: 21_400_000_000,
      filesystem: 'APFS',
      isStartupVolume: true,
      removable: false,
    },
    {
      id: 'mock-external',
      name: 'Field Archive',
      mountRoot: '/Volumes/Field Archive',
      container: '/dev/disk9',
      capacityBytes: 4_000_787_030_016,
      usedBytes: 3_612_004_000_000,
      freeBytes: 388_783_030_016,
      freePurgeableBytes: 0,
      filesystem: 'APFS',
      isStartupVolume: false,
      removable: true,
    },
    {
      id: 'mock-scratch',
      name: 'Scratch',
      mountRoot: '/Volumes/Scratch',
      container: '/dev/disk11',
      capacityBytes: 1_000_204_886_016,
      usedBytes: 119_400_000_000,
      freeBytes: 880_804_886_016,
      freePurgeableBytes: 0,
      filesystem: 'APFS',
      isStartupVolume: false,
      removable: true,
    },
  ];
}
