/**
 * The reader, and the three ordering invariants the whole design rests on.
 *
 * The mock generator is the writer under test here as much as the view is: if
 * the two disagree about a byte offset, this is where it shows, rather than in
 * Phase 2 against a Swift writer that cannot be stepped through from
 * TypeScript.
 */

import { describe, expect, it } from 'vitest';

import {
  HEADER_OFFSET_FORMAT_VERSION,
  HEADER_OFFSET_MANIFEST_LENGTH,
  HEADER_OFFSET_NODE_COUNT,
  HEADER_SIZE,
  MemoryByteSource,
  RECORD_SIZE,
  SnapshotRangeError,
  SnapshotView,
  buildMockSnapshot,
  nodeFlags,
} from '../src/index.js';
import { sharedMock, smallMock } from './support/mock.js';

describe('opening', () => {
  it('reads the header the mock wrote', () => {
    const view = sharedMock();
    expect(view.header.formatVersion).toBe(1);
    expect(view.header.headerSize).toBe(HEADER_SIZE);
    expect(view.header.rootIndex).toBe(0);
    expect(view.header.nodesOffset).toBe(HEADER_SIZE);
    expect(view.header.compact).toBe(false);
    expect(view.nodeCount).toBeGreaterThan(150_000);
  });

  it('agrees with its own manifest about the node count', () => {
    const view = sharedMock();
    expect(view.manifest.totals.nodeCount).toBe(view.nodeCount);
    expect(view.manifest.totals.attributedBytes).toBe(Number(view.node(0).size));
  });

  it('refuses a file too small to hold a header', () => {
    const result = SnapshotView.open(new MemoryByteSource(new Uint8Array(64)));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.refusal.kind).toBe('too-small');
  });

  it('refuses a zeroed header, which is what an abandoned scan leaves behind', () => {
    // The writer emits a zeroed 128-byte header first and rewrites it whole on
    // close, so a truncated file fails the magic check rather than presenting
    // plausible-looking offsets into a half-written body.
    const result = SnapshotView.open(new MemoryByteSource(new Uint8Array(4096)));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.refusal.kind).toBe('bad-magic');
      expect(result.refusal.message).toMatch(/did not finish/);
    }
  });

  it('refuses a format version it does not implement, in one sentence, with no migration attempt', () => {
    const mock = buildMockSnapshot({ targetNodes: 200 });
    const bytes = Uint8Array.from(mock.bytes);
    new DataView(bytes.buffer).setUint32(HEADER_OFFSET_FORMAT_VERSION, 2, true);
    const result = SnapshotView.open(new MemoryByteSource(bytes));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.refusal.kind).toBe('unsupported-format-version');
      expect(result.refusal.message).toContain('version 2');
      expect(result.refusal.message.split('.').filter((s) => s.trim().length > 0)).toHaveLength(1);
    }
  });

  it('refuses a header whose sections run past the end of the file', () => {
    const mock = buildMockSnapshot({ targetNodes: 200 });
    const bytes = Uint8Array.from(mock.bytes);
    new DataView(bytes.buffer).setUint32(HEADER_OFFSET_NODE_COUNT, 5_000_000, true);
    const result = SnapshotView.open(new MemoryByteSource(bytes));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.refusal.kind).toBe('bad-header');
      expect(result.refusal.message).toMatch(/truncated/);
    }
  });

  it('refuses a manifest that is not there', () => {
    const mock = buildMockSnapshot({ targetNodes: 200 });
    const bytes = Uint8Array.from(mock.bytes);
    new DataView(bytes.buffer).setBigUint64(HEADER_OFFSET_MANIFEST_LENGTH, 0n, true);
    const result = SnapshotView.open(new MemoryByteSource(bytes));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.refusal.kind).toBe('bad-manifest');
  });

  it('refuses a manifest missing a key the reader needs, rather than defaulting it', () => {
    const mock = buildMockSnapshot({ targetNodes: 200 });
    const view = SnapshotView.open(new MemoryByteSource(mock.bytes));
    expect(view.ok).toBe(true);
    if (!view.ok) return;

    // Through `unknown`: `SnapshotManifest` has no index signature, so the
    // direct cast is TS2352 — a genuine type error that vitest had been
    // transpiling straight past, and the first thing tsconfig.test.json caught.
    const broken = structuredClone(mock.manifest) as unknown as Record<string, unknown>;
    delete (broken['volume'] as Record<string, unknown>)['containerUsed'];
    const rewritten = rewriteManifest(mock.bytes, broken);
    const result = SnapshotView.open(new MemoryByteSource(rewritten));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.refusal.kind).toBe('bad-manifest');
      expect(result.refusal.message).toContain('volume.containerUsed');
    }
  });
});

describe('volume.scanKind, the additive key', () => {
  it('opens a manifest that does not carry it at all', () => {
    // Additive means old files still open. This is the path every snapshot
    // written before the ruling takes, and there are real ones on disk.
    const mock = buildMockSnapshot({ targetNodes: 200 });
    expect(mock.manifest.volume.scanKind).toBeUndefined();
    const opened = SnapshotView.open(new MemoryByteSource(mock.bytes));
    expect(opened.ok).toBe(true);
    if (opened.ok) expect(opened.view.manifest.volume.scanKind).toBeUndefined();
  });

  it('opens either recognised value', () => {
    for (const kind of ['volume', 'folder'] as const) {
      const mock = buildMockSnapshot({ targetNodes: 200, scanKind: kind });
      const opened = SnapshotView.open(new MemoryByteSource(mock.bytes));
      expect(opened.ok).toBe(true);
      if (opened.ok) expect(opened.view.manifest.volume.scanKind).toBe(kind);
    }
  });

  it('refuses an unrecognised value rather than defaulting it to volume', () => {
    // Coercing a third kind to "volume" would draw a wrong wheel with no sign
    // anything had happened — the same silent-default failure the whole
    // refuse-rather-than-coerce rule exists to prevent.
    const mock = buildMockSnapshot({ targetNodes: 200 });
    const broken = structuredClone(mock.manifest) as unknown as Record<string, unknown>;
    (broken['volume'] as Record<string, unknown>)['scanKind'] = 'partition';
    const result = SnapshotView.open(new MemoryByteSource(rewriteManifest(mock.bytes, broken)));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.refusal.kind).toBe('bad-manifest');
      expect(result.refusal.message).toContain('volume.scanKind');
    }
  });
});

describe('the ordering invariants', () => {
  const view = smallMock();

  it("keeps a node's children in one contiguous index range", () => {
    for (let i = 0; i < view.nodeCount; i += 1) {
      const node = view.node(i);
      if (node.childCount === 0) continue;
      for (let c = 0; c < node.childCount; c += 1) {
        expect(view.node(node.firstChild + c).parent).toBe(i);
      }
      // Nothing outside the range claims this parent, which is what makes the
      // range the child list.
      const after = node.firstChild + node.childCount;
      if (after < view.nodeCount) expect(view.node(after).parent).not.toBe(i);
    }
  });

  it("makes a node's index greater than its parent's, with the root as the one equality", () => {
    // Stated as `index === 0 || index > parent[index]` deliberately: a test
    // written literally against "greater than" fails on node 0.
    for (let i = 0; i < view.nodeCount; i += 1) {
      const node = view.node(i);
      expect(i === 0 || i > node.parent).toBe(true);
    }
    expect(view.node(0).parent).toBe(0);
  });

  it('pre-sorts children size-descending, so the reader never sorts', () => {
    for (let i = 0; i < view.nodeCount; i += 1) {
      const kids = view.children(i);
      for (let c = 1; c < kids.length; c += 1) {
        const previous = kids[c - 1];
        const current = kids[c];
        if (previous === undefined || current === undefined) continue;
        expect(previous.size >= current.size).toBe(true);
      }
    }
  });

  it('is in BFS level order, so one forward pass visits every parent before any child', () => {
    let previousDepth = 0;
    for (let i = 0; i < view.nodeCount; i += 1) {
      const depth = view.node(i).depth;
      expect(depth).toBeGreaterThanOrEqual(previousDepth);
      previousDepth = depth;
    }
  });

  it("rolls every subtree up into its parent's size, exactly", () => {
    // EXACTLY, not "at least". A directory contributes zero bytes of its own by
    // orchestrator ruling, so a parent is the sum of its children and nothing
    // more. The rule exists so the oracle and the product walker agree by
    // definition rather than by the coincidence that APFS directories report
    // `st_blocks = 0`.
    for (let i = 0; i < view.nodeCount; i += 1) {
      const node = view.node(i);
      if (node.childCount === 0) continue;
      let sum = 0n;
      for (const kid of view.children(i)) sum += kid.size;
      expect(node.size).toBe(sum);
    }
  });

  it('stores descendants rather than making the hover path walk a subtree', () => {
    for (let i = 0; i < view.nodeCount; i += 1) {
      const node = view.node(i);
      let counted = 0;
      for (const kid of view.children(i)) counted += 1 + kid.descendants;
      expect(node.descendants).toBe(counted);
    }
  });
});

describe('names and paths', () => {
  it('reads a name as a single path component, never a path', () => {
    const view = smallMock();
    for (let i = 1; i < Math.min(view.nodeCount, 500); i += 1) {
      const name = view.name(i);
      expect(name.length).toBeGreaterThan(0);
      expect(name).not.toContain('/');
    }
  });

  it('walks the parent chain and joins with a slash', () => {
    const view = smallMock();
    const deep = firstDeepNode(view, 3);
    const parts = view.path(deep).split('/');
    expect(parts).toHaveLength(view.node(deep).depth + 1);
    expect(parts[parts.length - 1]).toBe(view.name(deep));
    expect(parts[0]).toBe(view.name(0));
  });

  it('substitutes the volume root for the root component when one is supplied', () => {
    const view = smallMock();
    const deep = firstDeepNode(view, 2);
    const absolute = view.path(deep, view.manifest.volume.root);
    expect(absolute.startsWith(`${view.manifest.volume.root}/`)).toBe(true);
    expect(absolute).not.toContain('//');
  });

  it('leaves the root name EMPTY, which is the frozen rule', () => {
    // `nameLength == 0` on the root. The scanned root's absolute path lives in
    // manifest.volume.root and only there: no single path component can
    // represent /System/Volumes/Data, so any convention that put something here
    // would let two readers disagree by one component, silently, in every path
    // shown to the user and every path handed to the deletion guard.
    const view = smallMock();
    expect(view.node(0).nameLength).toBe(0);
    expect(view.name(0)).toBe('');
  });

  it('substitutes manifest.volume.root for the empty root component', () => {
    // This is the ONLY way to an absolute path, and the wiring agent depends on
    // it for tree:details and for the pre-deletion re-stat.
    const view = smallMock();
    const root = view.manifest.volume.root;
    const deep = firstDeepNode(view, 3);
    const absolute = view.path(deep, root);

    expect(absolute.startsWith(`${root}/`)).toBe(true);
    expect(absolute).not.toContain('//');
    // Exactly the volume root plus one component per level.
    expect(absolute.slice(root.length + 1).split('/')).toHaveLength(view.node(deep).depth);
    // The last component is the node's own name.
    expect(absolute.endsWith(`/${view.name(deep)}`)).toBe(true);
  });

  it('without a root path, produces a display path rooted at / — never one to delete from', () => {
    const view = smallMock();
    const deep = firstDeepNode(view, 2);
    const display = view.path(deep);
    // The empty root name joins as a leading slash.
    expect(display.startsWith('/')).toBe(true);
    expect(display.startsWith('//')).toBe(false);
    expect(display).not.toBe(view.path(deep, view.manifest.volume.root));
  });

  it('does not double the slash when the volume root is /', () => {
    const view = smallMock();
    const deep = firstDeepNode(view, 1);
    expect(view.path(deep, '/').startsWith('//')).toBe(false);
  });
});

describe('bounds', () => {
  it('refuses an index past the node count', () => {
    const view = smallMock();
    expect(() => view.node(view.nodeCount)).toThrow(SnapshotRangeError);
    expect(() => view.node(-1)).toThrow(SnapshotRangeError);
  });

  it('refuses a short read rather than returning one', () => {
    const source = new MemoryByteSource(new Uint8Array(100));
    expect(() => source.read(90, 20)).toThrow(SnapshotRangeError);
  });

  it('reads a bounded slice of a wide directory in one call', () => {
    const view = sharedMock();
    const widest = widestDirectory(view);
    const limited = view.children(widest, 16);
    expect(limited).toHaveLength(Math.min(16, view.node(widest).childCount));
    // The limit is a prefix, and the prefix is the biggest children.
    const all = view.children(widest);
    expect(limited.map((c) => c.index)).toEqual(all.slice(0, limited.length).map((c) => c.index));
  });
});

describe('flags', () => {
  it('classifies the mock tree the way the generator marked it', () => {
    const view = smallMock();
    expect(nodeFlags.isDirectory(view.flags(0))).toBe(true);
    let directories = 0;
    let files = 0;
    for (let i = 0; i < view.nodeCount; i += 1) {
      if (nodeFlags.isDirectory(view.flags(i))) directories += 1;
      else files += 1;
    }
    expect(directories).toBeGreaterThan(0);
    expect(files).toBeGreaterThan(directories);
  });

  it('never sets a reserved bit', () => {
    const view = smallMock();
    for (let i = 0; i < view.nodeCount; i += 1) expect(view.flags(i) & 0xf000).toBe(0);
  });
});

function firstDeepNode(view: ReturnType<typeof smallMock>, depth: number): number {
  for (let i = 0; i < view.nodeCount; i += 1) {
    if (view.node(i).depth === depth) return i;
  }
  return 0;
}

function widestDirectory(view: ReturnType<typeof sharedMock>): number {
  let best = 0;
  let bestCount = 0;
  for (let i = 0; i < Math.min(view.nodeCount, 20_000); i += 1) {
    const count = view.node(i).childCount;
    if (count > bestCount) {
      bestCount = count;
      best = i;
    }
  }
  return best;
}

/** Rewrite a snapshot's manifest in place, padding or truncating the tail. */
function rewriteManifest(original: Uint8Array, manifest: unknown): Uint8Array {
  const dv = new DataView(original.buffer, original.byteOffset, original.byteLength);
  const manifestOffset = Number(dv.getBigUint64(48, true));
  const encoded = new TextEncoder().encode(JSON.stringify(manifest));
  const out = new Uint8Array(manifestOffset + encoded.byteLength);
  out.set(original.subarray(0, manifestOffset), 0);
  out.set(encoded, manifestOffset);
  new DataView(out.buffer).setBigUint64(56, BigInt(encoded.byteLength), true);
  return out;
}

/** Every record is 32 bytes, and the mock's nodes section is exactly that many. */
it('sizes the nodes section at RECORD_SIZE per node', () => {
  const view = sharedMock();
  expect(view.header.namesOffset - view.header.nodesOffset).toBe(view.nodeCount * RECORD_SIZE);
});
