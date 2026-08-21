/**
 * The impure source: an fd, a page LRU, and the adaptive path.
 *
 * The property that matters is that NEITHER path changes an answer. The view
 * above them cannot tell which it got, so every assertion here compares a
 * paged read against the same bytes read from memory.
 */

import { closeSync, mkdtempSync, openSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { MemoryByteSource, SnapshotRangeError, SnapshotView, buildMockSnapshot } from '../src/index.js';
import {
  ADAPTIVE_FULL_READ_BYTES,
  MAX_RESIDENT_PAGES,
  PAGE_BYTES,
  PagedFileSource,
  openSnapshotFile,
  openSnapshotFileSource,
} from '../src/node.js';

const dir = mkdtempSync(join(tmpdir(), 'driveshark-engine-'));
const snapshotPath = join(dir, 'fixture.dsks');
const mock = buildMockSnapshot({ targetNodes: 30_000, seed: 11 });
writeFileSync(snapshotPath, mock.bytes);

afterAll(() => {
  // `unlinkSync` and `rmdirSync`, never `fs.rm` — banned from this codebase,
  // and a test is not an exception. See AGENTS.md.
  try {
    unlinkSync(snapshotPath);
    rmdirSync(dir);
  } catch {
    /* the temp directory outliving one test run is not a failure */
  }
});

describe('the paged source', () => {
  it('returns the same bytes as reading the file whole, across page boundaries', () => {
    const fd = openSync(snapshotPath, 'r');
    const paged = new PagedFileSource(fd, statSync(snapshotPath).size, 4096, 8);
    const memory = new MemoryByteSource(mock.bytes);
    try {
      // Ranges chosen to sit inside one page, span two, and span several.
      for (const [offset, length] of [[0, 128], [4090, 12], [0, 20_000], [4096 * 3 - 1, 4098], [mock.bytes.byteLength - 7, 7]] as const) {
        expect(Array.from(paged.read(offset, length))).toEqual(Array.from(memory.read(offset, length)));
      }
    } finally {
      paged.close();
    }
  });

  it('caps residency, so a big snapshot cannot grow the heap without bound', () => {
    const fd = openSync(snapshotPath, 'r');
    const paged = new PagedFileSource(fd, statSync(snapshotPath).size, 4096, 4);
    try {
      for (let page = 0; page < 40; page += 1) {
        const at = page * 4096;
        if (at + 16 > mock.bytes.byteLength) break;
        paged.read(at, 16);
      }
      expect(paged.stats.resident).toBeLessThanOrEqual(4);
    } finally {
      paged.close();
    }
  });

  it('hits the cache on a re-read of the same page', () => {
    const fd = openSync(snapshotPath, 'r');
    const paged = new PagedFileSource(fd, statSync(snapshotPath).size, 4096, 8);
    try {
      paged.read(0, 32);
      const after = paged.stats;
      paged.read(64, 32);
      expect(paged.stats.hits).toBe(after.hits + 1);
      expect(paged.stats.faults).toBe(after.faults);
    } finally {
      paged.close();
    }
  });

  it('refuses a read past the end, and a read after close', () => {
    const fd = openSync(snapshotPath, 'r');
    const size = statSync(snapshotPath).size;
    const paged = new PagedFileSource(fd, size);
    expect(() => paged.read(size - 4, 8)).toThrow(SnapshotRangeError);
    paged.close();
    expect(() => paged.read(0, 4)).toThrow(SnapshotRangeError);
    // Idempotent: a double close must not throw on an already-closed fd.
    expect(() => paged.close()).not.toThrow();
  });

  it('drives a full SnapshotView with a page size smaller than a child range', () => {
    const fd = openSync(snapshotPath, 'r');
    const paged = new PagedFileSource(fd, statSync(snapshotPath).size, 512, 4);
    try {
      const opened = SnapshotView.open(paged);
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;
      const memoryView = SnapshotView.open(new MemoryByteSource(mock.bytes));
      expect(memoryView.ok).toBe(true);
      if (!memoryView.ok) return;

      for (const index of [0, 1, 5, 100, opened.view.nodeCount - 1]) {
        expect(opened.view.node(index)).toEqual(memoryView.view.node(index));
        expect(opened.view.name(index)).toBe(memoryView.view.name(index));
      }
      expect(opened.view.children(0).map((c) => c.size)).toEqual(memoryView.view.children(0).map((c) => c.size));
    } finally {
      paged.close();
    }
  });
});

describe('the adaptive path', () => {
  it('reads a small snapshot whole and closes its descriptor immediately', () => {
    const source = openSnapshotFileSource(snapshotPath);
    try {
      expect(source.byteLength).toBe(mock.bytes.byteLength);
      expect(source).not.toBeInstanceOf(PagedFileSource);
      expect(Array.from(source.read(0, 4))).toEqual([0x44, 0x4b, 0x53, 0x31]);
    } finally {
      source.close();
    }
  });

  it('turns on below the LRU ceiling, which is the whole reason it exists', () => {
    // Paging a node section smaller than the cache itself would fault most of
    // it in on the first layout and hit on every read after — the same memory,
    // through more code.
    expect(ADAPTIVE_FULL_READ_BYTES).toBe(MAX_RESIDENT_PAGES * PAGE_BYTES);
  });

  it('opens straight to a view, and closes the source when it refuses', () => {
    const opened = openSnapshotFile(snapshotPath);
    expect(opened.ok).toBe(true);
    if (opened.ok) {
      expect(opened.view.nodeCount).toBe(mock.nodeCount);
      opened.source?.close();
    }

    const junkPath = join(dir, 'junk.dsks');
    writeFileSync(junkPath, new Uint8Array(4096));
    try {
      const refused = openSnapshotFile(junkPath);
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.refusal.kind).toBe('bad-magic');
      // Nothing to close: a refusal must not hand back a live descriptor, and
      // the leak it would otherwise cause is on the COMMON path — a stale cache
      // entry from an older format.
      expect(refused.source).toBeUndefined();
    } finally {
      unlinkSync(junkPath);
    }
  });

  it('does not throw on a file too short to hold a header — the view produces the refusal', () => {
    const stubPath = join(dir, 'stub.dsks');
    writeFileSync(stubPath, new Uint8Array(12));
    try {
      const source = openSnapshotFileSource(stubPath);
      const opened = SnapshotView.open(source);
      expect(opened.ok).toBe(false);
      if (!opened.ok) expect(opened.refusal.kind).toBe('too-small');
      source.close();
    } finally {
      unlinkSync(stubPath);
    }
  });
});

describe('closing', () => {
  /** Lowest-free-first fd allocation makes a climbing number the leak signal. */
  function probeFd(): number {
    const fd = openSync(snapshotPath, 'r');
    closeSync(fd);
    return fd;
  }

  it('does not leak a descriptor across many open/close cycles', () => {
    // ⚠️ THIS USED TO BE `expect(fd).toBeGreaterThan(0)`, WHICH IS TRUE OF EVERY
    // SUCCESSFUL `openSync` EVER MADE. It asserted nothing at all.
    //
    // Node exposes no portable descriptor count, but fds are allocated
    // lowest-free-first, so a leak shows as the number climbing. Two hundred
    // cycles; if each leaked one, the probe would be two hundred higher.
    const before = probeFd();
    for (let i = 0; i < 200; i += 1) {
      const source = openSnapshotFileSource(snapshotPath);
      source.read(0, 32);
      source.close();
    }
    expect(probeFd()).toBeLessThan(before + 50);
  });

  it('closes the descriptor when the view THROWS rather than refuses', () => {
    // A refusal is the path everyone thinks about. A throw out of
    // `SnapshotView.open` — a file truncated between the fstat and the read, an
    // EIO — used to skip the close entirely, on the one path where a leaked
    // descriptor would never be noticed.
    const brokenPath = join(dir, 'broken.dsks');
    // Valid magic and version, but a manifest section pointing off the end, so
    // the header checks pass and a later read runs out of file.
    const bytes = Uint8Array.from(mock.bytes.subarray(0, 4096));
    const dv = new DataView(bytes.buffer);
    dv.setBigUint64(48, 1n << 40n, true); // manifestOffset, far past the end
    writeFileSync(brokenPath, bytes);

    try {
      const before = probeFd();
      for (let i = 0; i < 200; i += 1) {
        try {
          const opened = openSnapshotFile(brokenPath);
          if (opened.ok) opened.source?.close();
        } catch {
          /* a throw is one of the two acceptable outcomes; leaking is not */
        }
      }
      expect(probeFd()).toBeLessThan(before + 50);
    } finally {
      unlinkSync(brokenPath);
    }
  });
});
