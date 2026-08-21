/**
 * The Kind classifier.
 *
 * Three things are being checked and they fail in different ways.
 *
 * The TABLE is a design artefact: rows are assertions about somebody's disk,
 * and the rows that matter most are the ones that are deliberately absent or
 * deliberately not `cache`, because `regenerates` — the confirm modal's amber
 * "this will come back" — is exactly the cache class. A wrong row there is a
 * false safety claim about a user's files.
 *
 * The WALK is an explicit-stack DFS standing in for a recursion, so its failure
 * modes are stack-management ones: a frame's accumulators not cleared on reuse,
 * an inherited class not restored on pop, a rollup written to the wrong base.
 * None of those show up as an exception; they show up as a slightly wrong
 * colour. So the walk is checked against a recursive twin over EVERY node of a
 * fixture rather than spot-checked.
 *
 * The ARITHMETIC is the honesty rule: unclassified bytes dilute the share
 * instead of being guessed at. Those cases need exact flags and exact sizes, so
 * this file writes its own snapshots rather than sampling a random mock.
 *
 * Imported by relative path: `src/index.ts` is owned by a later serial agent
 * and does not re-export these modules yet.
 */

import { describe, expect, it } from 'vitest';

import {
  FLAG_ACCESS_DENIED,
  FLAG_AGGREGATE,
  FLAG_DIRECTORY,
  FLAG_TRUNCATED,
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
  nodeFlags,
  openMockSnapshot,
  RECORD_SIZE,
  SECTION_ALIGNMENT,
  SnapshotView,
  SNAPSHOT_FORMAT_VERSION,
} from '../src/index.js';
import {
  classifyName,
  computeKindIndex,
  KIND_ORDER,
  regenerates,
  type KindClass,
} from '../src/layout/kind.js';
import { sharedMock, smallMock } from './support/mock.js';

const OTHER_SLOT = KIND_ORDER.indexOf('other');
const UNCLASSIFIED_SLOT = KIND_ORDER.length;

// --- a snapshot writer, so flags and sizes can be exact ---------------------

interface Spec {
  readonly name: string;
  /** Allocated bytes. For a directory, defaults to the sum of its children — pass one explicitly to create a residual. */
  readonly size?: number;
  readonly flags?: number;
  readonly children?: readonly Spec[];
}

interface Flat {
  readonly spec: Spec;
  readonly parent: number;
  readonly depth: number;
  firstChild: number;
  size: number;
}

function align(value: number): number {
  const over = value % SECTION_ALIGNMENT;
  return over === 0 ? value : value + (SECTION_ALIGNMENT - over);
}

function rolledSize(spec: Spec): number {
  if (spec.size !== undefined) return spec.size;
  let total = 0;
  for (const child of spec.children ?? []) total += rolledSize(child);
  return total;
}

/**
 * Write a `.dsks` from a literal tree.
 *
 * Not a duplicate of `mock/fixture-tree.ts`: that generator produces a
 * plausible 200k-node volume from a seed, which is what a layout or a
 * performance test needs. This one produces eleven nodes with names and flag
 * bits chosen by hand, which is what an arithmetic test needs. The bytes go
 * through `SnapshotView` either way.
 */
function writeSnapshot(root: Spec): SnapshotView {
  const flat: Flat[] = [{ spec: root, parent: 0, depth: 0, firstChild: 0, size: rolledSize(root) }];
  for (let i = 0; i < flat.length; i += 1) {
    const entry = flat[i];
    if (entry === undefined) break;
    entry.firstChild = flat.length;
    for (const child of entry.spec.children ?? []) {
      flat.push({ spec: child, parent: i, depth: entry.depth + 1, firstChild: 0, size: rolledSize(child) });
    }
  }

  const encoder = new TextEncoder();
  const names = flat.map((entry) => encoder.encode(entry.spec.name));
  const nodeCount = flat.length;
  const nodesOffset = HEADER_SIZE;
  const namesOffset = align(nodesOffset + nodeCount * RECORD_SIZE);
  const namesLength = names.reduce((sum, n) => sum + n.byteLength, 0);
  const manifest = encoder.encode(
    JSON.stringify({
      volume: { root: '/Volumes/Fixture', container: '/dev/disk9', containerUsed: 1, free: 1, freePurgeable: 0, source: 'diskutil' },
      totals: { nodeCount, attributedBytes: flat[0]?.size ?? 0, hiddenBytes: 0 },
      scanner: { version: '0.0.0-fixture', capabilities: { cloneMapping: false, fullDiskAccess: 'granted' } },
      timing: { walkMs: 0, serializeMs: 0, peakRssBytes: 0 },
    }),
  );
  const manifestOffset = align(namesOffset + namesLength);
  const bytes = new Uint8Array(manifestOffset + manifest.byteLength);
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
  dv.setBigUint64(HEADER_OFFSET_MANIFEST_LENGTH, BigInt(manifest.byteLength), true);

  let nameCursor = 0;
  for (let i = 0; i < nodeCount; i += 1) {
    const entry = flat[i];
    const encoded = names[i];
    if (entry === undefined || encoded === undefined) continue;
    const at = nodesOffset + i * RECORD_SIZE;
    const childCount = entry.spec.children?.length ?? 0;
    dv.setBigInt64(at + NODE_OFFSET_SIZE, BigInt(entry.size), true);
    dv.setUint32(at + NODE_OFFSET_FIRST_CHILD, childCount > 0 ? entry.firstChild : 0, true);
    dv.setUint32(at + NODE_OFFSET_CHILD_COUNT, childCount, true);
    dv.setUint32(at + NODE_OFFSET_PARENT, entry.parent, true);
    dv.setUint32(at + NODE_OFFSET_NAME_OFFSET, nameCursor, true);
    dv.setUint32(at + NODE_OFFSET_DESCENDANTS, 0, true);
    dv.setUint8(at + NODE_OFFSET_NAME_LENGTH, encoded.byteLength);
    dv.setUint8(at + NODE_OFFSET_DEPTH, Math.min(255, entry.depth));
    dv.setUint16(at + NODE_OFFSET_FLAGS, entry.spec.flags ?? (childCount > 0 ? FLAG_DIRECTORY : 0), true);
    bytes.set(encoded, namesOffset + nameCursor);
    nameCursor += encoded.byteLength;
  }
  bytes.set(manifest, manifestOffset);

  const opened = SnapshotView.open(new MemoryByteSource(bytes));
  if (!opened.ok) throw new Error(`the fixture writer produced a snapshot the reader refused: ${opened.refusal.message}`);
  return opened.view;
}

/** The arena index of the first node with this name. Fixtures use distinct names. */
function idOf(view: SnapshotView, name: string): number {
  for (let i = 0; i < view.nodeCount; i += 1) {
    if (view.name(i) === name) return i;
  }
  throw new Error(`no node named ${name} in the fixture`);
}

// --- the table -------------------------------------------------------------

describe('classifyName', () => {
  const rows: ReadonlyArray<readonly [string, boolean, KindClass | null]> = [
    // media
    ['holiday.MOV', false, 'media'],
    ['take-01.braw', false, 'media'],
    ['stems.aiff', false, 'media'],
    ['cover.HEIC', false, 'media'],
    ['sensor.dng', false, 'media'],
    ['poster.psd', false, 'media'],
    ['Family.photoslibrary', true, 'media'],
    // archive
    ['release.zip', false, 'archive'],
    ['backup.tar.gz', false, 'archive'],
    ['DriveShark-0.1.0-arm64.dmg', false, 'archive'],
    ['ubuntu.iso', false, 'archive'],
    ['Scratch.sparsebundle', true, 'archive'],
    // code
    ['view.swift', false, 'code'],
    ['store.ts', false, 'code'],
    ['package.json', false, 'code'],
    ['Info.plist', false, 'code'],
    ['DriveShark.app', true, 'code'],
    ['Sparkle.framework', true, 'code'],
    // cache
    ['build.log', false, 'cache'],
    ['parser.pyc', false, 'cache'],
    ['linker.o', false, 'cache'],
    ['DriveShark.dSYM', true, 'cache'],
    // document
    ['contract.pdf', false, 'document'],
    ['notes.md', false, 'document'],
    ['budget.xlsx', false, 'document'],
    ['deck.key', false, 'document'],
    // nothing
    ['payload.bin', false, null],
    ['dump.dat', false, null],
    ['LICENSE', false, null],
    ['Makefile', false, null],
    ['projects', true, null],
    // The dotfile rule: a leading dot is a name, not an extension.
    ['.gitignore', false, null],
    ['.zshrc', false, null],
    // A trailing dot leaves no extension behind.
    ['archive.', false, null],
    ['', false, null],
    ['', true, null],
  ];

  it.each(rows)('classifies %s (dir=%s) as %s', (name, isDir, expected) => {
    expect(classifyName(name, isDir)).toBe(expected);
  });

  it('folds case on extensions and not on special directory names', () => {
    expect(classifyName('CLIP.MoV', false)).toBe('media');
    expect(classifyName('clip.mov', false)).toBe('media');
    expect(classifyName('DerivedData', true)).toBe('cache');
    // Exact match, deliberately: a fuzzy rule here would claim things about
    // directories the user named themselves.
    expect(classifyName('derivedData', true)).toBeNull();
    expect(classifyName('DerivedDataStore', true)).toBeNull();
  });

  it('reads the LAST extension of a multi-part name', () => {
    expect(classifyName('reel.mov.zip', false)).toBe('archive');
    expect(classifyName('reel.zip.mov', false)).toBe('media');
  });

  it('does not apply special directory names to files', () => {
    // A file called `Caches` is a file called `Caches`.
    expect(classifyName('Caches', true)).toBe('cache');
    expect(classifyName('Caches', false)).toBeNull();
  });

  it('classifies the special directories that a subtree inherits from', () => {
    const cacheDirs = ['Caches', 'Cache', 'cache', '.cache', 'DerivedData', 'node_modules', '__pycache__', 'Code Cache', 'GPUCache', 'Logs', '.npm', '.gradle'];
    for (const name of cacheDirs) expect(classifyName(name, true), name).toBe('cache');
  });
});

describe('regenerates', () => {
  it('is exactly the cache class, for every row of the table', () => {
    const names: ReadonlyArray<readonly [string, boolean]> = [
      ['Caches', true], ['DerivedData', true], ['node_modules', true], ['GPUCache', true],
      ['.git', true], ['Documents', true], ['Family.photoslibrary', true], ['DriveShark.app', true],
      ['build.log', false], ['parser.pyc', false], ['holiday.mov', false], ['contract.pdf', false],
      ['release.zip', false], ['payload.bin', false], ['', false],
    ];
    for (const [name, isDir] of names) {
      expect(regenerates(name, isDir), `${name} (dir=${isDir})`).toBe(classifyName(name, isDir) === 'cache');
    }
  });

  it('never claims a repository or a Trash will come back', () => {
    // ⚠️ THE MOST DANGEROUS ROW IN THE TABLE IS THE ONE THAT IS NOT THERE.
    // `.git` and `Trash` both look like "special directories that classify
    // their subtree", and putting either in the cache class would make the
    // confirm modal annotate them amber `regenerates`. A `.git` is the whole
    // history of a project and a Trash is what the user has not finished
    // deleting; neither regenerates, and telling somebody otherwise is the
    // worst sentence this product could print.
    expect(regenerates('.git', true)).toBe(false);
    expect(classifyName('.git', true)).toBe('code');
    expect(regenerates('Trash', true)).toBe(false);
    expect(regenerates('.Trash', true)).toBe(false);
    // Absent from the table entirely, so a Trash full of video looks like
    // video rather than like an undifferentiated grey block.
    expect(classifyName('Trash', true)).toBeNull();
    expect(classifyName('.Trash', true)).toBeNull();
  });
});

describe('KIND_ORDER', () => {
  it('is the Uint8 mapping, and round-trips', () => {
    expect([...KIND_ORDER]).toEqual(['media', 'archive', 'code', 'cache', 'document', 'other']);
    for (let i = 0; i < KIND_ORDER.length; i += 1) {
      const cls = KIND_ORDER[i];
      expect(cls).toBeDefined();
      if (cls === undefined) continue;
      expect(KIND_ORDER.indexOf(cls)).toBe(i);
    }
    expect(new Set(KIND_ORDER).size).toBe(KIND_ORDER.length);
    // Fits a Uint8 with room to spare, which is what `kindOf` relies on.
    expect(KIND_ORDER.length).toBeLessThan(256);
  });

  it('covers every value classifyName can return', () => {
    const produced = new Set<KindClass>();
    for (const name of ['a.mov', 'a.zip', 'a.ts', 'a.log', 'a.pdf']) {
      const cls = classifyName(name, false);
      if (cls !== null) produced.add(cls);
    }
    for (const cls of produced) expect(KIND_ORDER).toContain(cls);
    expect(produced.size).toBe(5);
    // `other` is never RETURNED by classifyName — it is the fallback the walk
    // applies — but it is a class and it is in the mapping.
    expect(KIND_ORDER).toContain('other');
  });
});

// --- the walk --------------------------------------------------------------

describe('computeKindIndex over hand-built fixtures', () => {
  const kindAt = (view: SnapshotView, index: Uint8Array, name: string): KindClass | undefined =>
    KIND_ORDER[index[idOf(view, name)] ?? -1];

  it('gives a file its own class at a share of 100', () => {
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [
        { name: 'reel.mov', size: 900 },
        { name: 'notes.md', size: 100 },
      ],
    });
    const { kindOf, sharePct } = computeKindIndex(view);
    expect(kindAt(view, kindOf, 'reel.mov')).toBe('media');
    expect(sharePct[idOf(view, 'reel.mov')]).toBe(100);
    expect(kindAt(view, kindOf, 'notes.md')).toBe('document');
    expect(sharePct[idOf(view, 'notes.md')]).toBe(100);
  });

  it('takes a directory to its dominant class at that class\'s byte share, rounded down', () => {
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [
        {
          name: 'mixed',
          flags: FLAG_DIRECTORY,
          children: [
            { name: 'a.mov', size: 700 },
            { name: 'b.zip', size: 200 },
            { name: 'c.pdf', size: 101 },
          ],
        },
      ],
    });
    const { kindOf, sharePct } = computeKindIndex(view);
    expect(kindAt(view, kindOf, 'mixed')).toBe('media');
    // 700 of 1001 is 69.93%, and it reads 69. Rounding UP would let a
    // directory the user can check against the inspector claim a share it
    // never reached.
    expect(sharePct[idOf(view, 'mixed')]).toBe(69);
  });

  it('breaks a byte tie toward the earlier class in KIND_ORDER, so the colour is deterministic', () => {
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [
        { name: 'tie', flags: FLAG_DIRECTORY, children: [{ name: 'a.zip', size: 500 }, { name: 'b.mov', size: 500 }] },
      ],
    });
    const { kindOf } = computeKindIndex(view);
    expect(kindAt(view, kindOf, 'tie')).toBe('media');
  });

  it('lets a special directory classify its whole subtree, extensions and all', () => {
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [
        {
          name: 'Caches',
          flags: FLAG_DIRECTORY,
          children: [
            { name: 'blob-a', size: 400 },
            { name: 'blob-b', size: 400 },
            // ⚠️ A file with a real extension keeps it. Inheritance is the
            // fallback for a name that says nothing, not an override.
            { name: 'thumb.jpg', size: 200 },
          ],
        },
      ],
    });
    const { kindOf, sharePct } = computeKindIndex(view);
    expect(kindAt(view, kindOf, 'blob-a')).toBe('cache');
    expect(kindAt(view, kindOf, 'thumb.jpg')).toBe('media');
    expect(kindAt(view, kindOf, 'Caches')).toBe('cache');
    expect(sharePct[idOf(view, 'Caches')]).toBe(80);
  });

  it('lets a DEEPER special directory override a shallower one, and restores it on the way out', () => {
    // The pop is the part that goes wrong in a stack walk: `.git` must own its
    // own subtree and NOTHING after it.
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [
        {
          name: 'Caches',
          flags: FLAG_DIRECTORY,
          children: [
            { name: '.git', flags: FLAG_DIRECTORY, children: [{ name: 'pack-1', size: 600 }] },
            { name: 'after-the-git', size: 400 },
          ],
        },
      ],
    });
    const { kindOf } = computeKindIndex(view);
    expect(kindAt(view, kindOf, 'pack-1')).toBe('code');
    expect(kindAt(view, kindOf, '.git')).toBe('code');
    // Back out one level, the enclosing Caches is in force again.
    expect(kindAt(view, kindOf, 'after-the-git')).toBe('cache');
    // 600 code against 400 cache: the enclosing directory reads as code, which
    // is right — the repository really is most of what is in there.
    expect(kindAt(view, kindOf, 'Caches')).toBe('code');
  });

  it('counts an accessDenied subtree as unclassified and never guesses', () => {
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [
        {
          name: 'partly-readable',
          size: 1000,
          flags: FLAG_DIRECTORY,
          children: [
            { name: 'seen.mov', size: 500 },
            // A denied directory whose bytes the scanner could not attribute.
            { name: 'Private', size: 500, flags: FLAG_DIRECTORY | FLAG_ACCESS_DENIED },
          ],
        },
      ],
    });
    const { kindOf, sharePct } = computeKindIndex(view);
    expect(kindAt(view, kindOf, 'Private')).toBe('other');
    expect(sharePct[idOf(view, 'Private')]).toBe(0);
    // Half the directory is media and half is unreadable, so it reads 50 —
    // NOT 100. Attributing the unreadable half to the class of the half that
    // was read is the guess this rule exists to forbid.
    expect(kindAt(view, kindOf, 'partly-readable')).toBe('media');
    expect(sharePct[idOf(view, 'partly-readable')]).toBe(50);
  });

  it('counts an aggregate node as unclassified, because it no longer names what it stands for', () => {
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [
        {
          name: 'compacted',
          flags: FLAG_DIRECTORY,
          children: [
            { name: 'kept.mov', size: 250 },
            // ⚠️ Named `.mov` ON PURPOSE. A compact-mode aggregate stands for
            // many small files and its name is not one of theirs, so a
            // classifier that read the extension would invent an answer.
            { name: 'aggregate.mov', size: 750, flags: FLAG_AGGREGATE },
          ],
        },
      ],
    });
    const { kindOf, sharePct } = computeKindIndex(view);
    expect(kindAt(view, kindOf, 'aggregate.mov')).toBe('other');
    expect(sharePct[idOf(view, 'aggregate.mov')]).toBe(0);
    expect(sharePct[idOf(view, 'compacted')]).toBe(25);
  });

  it('puts a truncated directory\'s missing bytes in unclassified', () => {
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [
        {
          name: 'cut-short',
          // The total is honest; the children are not all present.
          size: 1000,
          flags: FLAG_DIRECTORY | FLAG_TRUNCATED,
          children: [{ name: 'first.mov', size: 300 }],
        },
      ],
    });
    const { kindOf, sharePct } = computeKindIndex(view);
    expect(kindAt(view, kindOf, 'cut-short')).toBe('media');
    expect(sharePct[idOf(view, 'cut-short')]).toBe(30);
  });

  it('puts any residual between a directory and its children in unclassified', () => {
    // The same rule with no flag involved: hardlink dedup and a directory's own
    // metadata both leave bytes the children do not account for, and the fold
    // shows them for the same reason.
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [{ name: 'leaky', size: 400, flags: FLAG_DIRECTORY, children: [{ name: 'a.mov', size: 100 }] }],
    });
    const { sharePct } = computeKindIndex(view);
    expect(sharePct[idOf(view, 'leaky')]).toBe(25);
  });

  it('gives a wholly unclassifiable directory `other` at a share of zero', () => {
    const view = writeSnapshot({
      name: '',
      flags: FLAG_DIRECTORY,
      children: [{ name: 'opaque', size: 1000, flags: FLAG_DIRECTORY | FLAG_ACCESS_DENIED }],
    });
    const { kindOf, sharePct } = computeKindIndex(view);
    expect(kindAt(view, kindOf, 'opaque')).toBe('other');
    expect(sharePct[idOf(view, 'opaque')]).toBe(0);
    // And the root inherits the dilution rather than the guess.
    expect(KIND_ORDER[kindOf[0] ?? -1]).toBe('other');
    expect(sharePct[0]).toBe(0);
  });

  it('survives a zero-sized tree and a childless root without dividing by it', () => {
    const empty = writeSnapshot({ name: '', flags: FLAG_DIRECTORY });
    const zero = computeKindIndex(empty);
    expect(zero.kindOf).toHaveLength(1);
    expect(zero.sharePct[0]).toBe(0);

    const flat = writeSnapshot({ name: '', flags: FLAG_DIRECTORY, children: [{ name: 'a.mov', size: 0 }] });
    const result = computeKindIndex(flat);
    expect(KIND_ORDER[result.kindOf[idOf(flat, 'a.mov')] ?? -1]).toBe('media');
    expect(result.sharePct[0]).toBe(0);
  });

  it('descends far deeper than a recursion would, without one', () => {
    // ⚠️ THE REASON THE WALK IS AN EXPLICIT STACK. Nothing in the format bounds
    // depth, and a recursive walk over a chain like this is a stack overflow
    // rather than a slow answer. 4,000 levels also forces the frame arrays to
    // grow from their initial 64 several times over.
    let spec: Spec = { name: 'bottom.mov', size: 4096 };
    for (let i = 0; i < 4_000; i += 1) spec = { name: `level-${i}`, flags: FLAG_DIRECTORY, children: [spec] };
    const view = writeSnapshot({ name: '', flags: FLAG_DIRECTORY, children: [spec] });
    const { kindOf, sharePct } = computeKindIndex(view);
    expect(KIND_ORDER[kindOf[0] ?? -1]).toBe('media');
    expect(sharePct[0]).toBe(100);
    expect(KIND_ORDER[kindOf[view.nodeCount - 1] ?? -1]).toBe('media');
  });
});

// --- the walk, against a recursive twin ------------------------------------

/**
 * The oracle: the same rules written the obvious way.
 *
 * Recursive, one `children()` read per directory, an array per frame — every
 * shortcut the real implementation refuses. That is the point. It cannot share
 * a stack-management bug with an explicit-stack walk, because it has no stack
 * to manage, so a disagreement is the walk's frame reuse, its inheritance
 * restore or its rollup base, which are exactly the three things that fail
 * silently and come out as a slightly wrong colour.
 */
function oracle(view: SnapshotView, index: number, inherited: number, kindOf: number[], sharePct: number[]): number[] {
  const acc = new Array<number>(KIND_ORDER.length + 1).fill(0);
  const record = view.node(index);
  const size = record.size > 0n ? Number(record.size) : 0;

  const classOf = (name: string, isDir: boolean): number => {
    const cls = classifyName(name, isDir);
    return cls === null ? -1 : KIND_ORDER.indexOf(cls);
  };

  if (nodeFlags.isAggregate(record.flags) || nodeFlags.isAccessDenied(record.flags)) {
    acc[UNCLASSIFIED_SLOT] = size;
    kindOf[index] = OTHER_SLOT;
    sharePct[index] = 0;
    return acc;
  }

  if (!nodeFlags.isDirectory(record.flags)) {
    const own = classOf(view.name(index), false);
    const cls = own >= 0 ? own : inherited >= 0 ? inherited : OTHER_SLOT;
    acc[cls] = size;
    kindOf[index] = cls;
    sharePct[index] = 100;
    return acc;
  }

  const own = classOf(view.name(index), true);
  const inherit = own >= 0 ? own : inherited;
  let accounted = 0;
  for (const child of view.children(index)) {
    const sub = oracle(view, child.index, inherit, kindOf, sharePct);
    for (let slot = 0; slot < acc.length; slot += 1) {
      acc[slot] = (acc[slot] ?? 0) + (sub[slot] ?? 0);
      accounted += sub[slot] ?? 0;
    }
  }
  const residual = size - accounted;
  if (residual > 0) acc[UNCLASSIFIED_SLOT] = (acc[UNCLASSIFIED_SLOT] ?? 0) + residual;

  let dominant = OTHER_SLOT;
  let dominantBytes = 0;
  for (let slot = 0; slot < UNCLASSIFIED_SLOT; slot += 1) {
    const bytes = acc[slot] ?? 0;
    if (bytes > dominantBytes) {
      dominantBytes = bytes;
      dominant = slot;
    }
  }
  kindOf[index] = dominant;
  sharePct[index] = size > 0 ? Math.min(100, Math.floor((dominantBytes * 100) / size)) : 0;
  return acc;
}

describe('computeKindIndex against a brute-force subtree walk', () => {
  it('agrees on EVERY node of a 4,000-node mock', () => {
    const view = smallMock();
    const expectedKind: number[] = new Array<number>(view.nodeCount).fill(OTHER_SLOT);
    const expectedShare: number[] = new Array<number>(view.nodeCount).fill(0);
    oracle(view, view.rootIndex, -1, expectedKind, expectedShare);

    const { kindOf, sharePct } = computeKindIndex(view);
    expect(kindOf).toHaveLength(view.nodeCount);
    expect(sharePct).toHaveLength(view.nodeCount);

    const kindMismatches: number[] = [];
    const shareMismatches: number[] = [];
    for (let i = 0; i < view.nodeCount; i += 1) {
      if (kindOf[i] !== expectedKind[i]) kindMismatches.push(i);
      if (sharePct[i] !== expectedShare[i]) shareMismatches.push(i);
    }
    expect(kindMismatches.slice(0, 8)).toEqual([]);
    expect(shareMismatches.slice(0, 8)).toEqual([]);

    // Not vacuous: the fixture has to contain a real spread of classes and at
    // least one diluted directory, or the agreement means nothing.
    const seen = new Set(Array.from(kindOf));
    expect(seen.size).toBeGreaterThan(3);
    let diluted = 0;
    for (let i = 0; i < view.nodeCount; i += 1) {
      if ((sharePct[i] ?? 0) > 0 && (sharePct[i] ?? 0) < 100) diluted += 1;
    }
    expect(diluted).toBeGreaterThan(50);
  });

  it('agrees on every node of a second fixture whose shape is different', () => {
    const view = smallMock({ targetNodes: 2_500, seed: 99, maxDepth: 5 });
    const expectedKind: number[] = new Array<number>(view.nodeCount).fill(OTHER_SLOT);
    const expectedShare: number[] = new Array<number>(view.nodeCount).fill(0);
    oracle(view, view.rootIndex, -1, expectedKind, expectedShare);
    const { kindOf, sharePct } = computeKindIndex(view);
    expect(Array.from(kindOf)).toEqual(expectedKind);
    expect(Array.from(sharePct)).toEqual(expectedShare);
  });
});

// --- invariants over the full 200k fixture ---------------------------------

describe('computeKindIndex over the 200k mock', () => {
  const view = sharedMock();
  const index = computeKindIndex(view);

  it('classifies every node in the arena, with a share inside 0..100', () => {
    expect(index.kindOf).toHaveLength(view.nodeCount);
    expect(index.sharePct).toHaveLength(view.nodeCount);
    let over = 0;
    let outOfRange = 0;
    for (let i = 0; i < view.nodeCount; i += 1) {
      if ((index.sharePct[i] ?? 0) > 100) over += 1;
      if ((index.kindOf[i] ?? 255) >= KIND_ORDER.length) outOfRange += 1;
    }
    expect(over).toBe(0);
    expect(outOfRange).toBe(0);
  });

  it('is deterministic: the same snapshot gives byte-identical arrays', () => {
    const again = computeKindIndex(view);
    expect(Array.from(again.kindOf)).toEqual(Array.from(index.kindOf));
    expect(Array.from(again.sharePct)).toEqual(Array.from(index.sharePct));
  });

  it('finds every class the fixture actually contains', () => {
    const counts = new Map<KindClass, number>();
    for (let i = 0; i < view.nodeCount; i += 1) {
      const cls = KIND_ORDER[index.kindOf[i] ?? -1];
      if (cls !== undefined) counts.set(cls, (counts.get(cls) ?? 0) + 1);
    }
    // The fixture's extension list covers media, archive, code and cache, and
    // its `.bin`/`.dat` leaves cover other.
    for (const cls of ['media', 'archive', 'code', 'cache', 'other'] as const) {
      expect(counts.get(cls) ?? 0, `no node classified ${cls}`).toBeGreaterThan(0);
    }
  });

  it('runs under 500 ms over 200,000 nodes, and prints what it actually took', () => {
    // ⚠️ THIS TEST PRINTS ITS NUMBER, for the reason the layout perf test gives:
    // a threshold test that only reports pass or fail says nothing on the day
    // the number starts creeping. The budget is generous because this is not a
    // per-frame cost — the index is built once when a snapshot opens, not on
    // the hover path or the zoom path.
    computeKindIndex(view);
    const samples: number[] = [];
    for (let run = 0; run < 5; run += 1) {
      const started = performance.now();
      const result = computeKindIndex(view);
      samples.push(performance.now() - started);
      expect(result.kindOf).toHaveLength(view.nodeCount);
    }
    const sorted = [...samples].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1] ?? 0;
    console.log(
      `  computeKindIndex: ${view.nodeCount.toLocaleString('en-US')} nodes, median ${median.toFixed(1)} ms of ${samples.length} runs ` +
        `(min ${Math.min(...samples).toFixed(1)}, max ${Math.max(...samples).toFixed(1)}), budget 500 ms`,
    );
    expect(view.nodeCount).toBeGreaterThan(150_000);
    expect(median).toBeLessThan(500);
  });
});
