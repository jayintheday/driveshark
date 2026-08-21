/**
 * snapshot/file-source.ts — the impure `ByteSource`: an open file descriptor
 * and a bounded LRU of pages.
 *
 * ⚠️ THIS IS ONE OF EXACTLY TWO PLACES IN THE ENGINE ALLOWED TO IMPORT
 * `node:fs` — the other is `src/scanner/`. `test/engine-boundaries.test.ts`
 * greps for it. The reason is the same one that keeps Electron out: everything
 * else in this package must stay runnable in a test, in the CLI and in a
 * renderer-side benchmark without a filesystem underneath it.
 *
 * WHY PAGES RATHER THAN THE WHOLE FILE. Eight million nodes is a 256 MB node
 * array, and a full layout touches about 5,040 records whatever the volume's
 * size, because the fold stops the descent long before the leaves. Holding the
 * file to draw a chart is a requirement nothing in the design has — and the way
 * that requirement gets introduced later is by someone finding `readFileSync`
 * simpler here.
 *
 * THE ADAPTIVE PATH. Below `ADAPTIVE_FULL_READ_BYTES` of nodes there is no
 * paging to win: the array is smaller than the LRU's own ceiling, so the first
 * layout would fault most of it in anyway and every later read would hit. Those
 * snapshots are read once into one buffer, behind the same interface, so the
 * caller never learns which happened.
 */

import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

import { MemoryByteSource } from './memory-source.js';
import {
  HEADER_OFFSET_NODE_COUNT,
  HEADER_SIZE,
  RECORD_SIZE,
} from '../wire/constants.js';
import { SnapshotRangeError, type ClosableByteSource, type SnapshotOpenResult } from './source.js';
import { SnapshotView } from './view.js';

/** 64 KiB. Big enough that a 720-child contiguous read is one or two pages; small enough that a single record does not drag a megabyte in. */
export const PAGE_BYTES = 64 * 1024;

/** 512 pages, so the resident ceiling is about 32 MiB however large the snapshot is. */
export const MAX_RESIDENT_PAGES = 512;

/** Node sections below this are read whole — see the header. Deliberately equal to the LRU's own ceiling. */
export const ADAPTIVE_FULL_READ_BYTES = 32 * 1024 * 1024;

/** A `MemoryByteSource` that also owns nothing — the adaptive path's `close()` is a no-op by construction. */
class ResidentFileSource extends MemoryByteSource implements ClosableByteSource {
  close(): void {
    /* the fd was closed the moment the bytes were in hand */
  }
}

/**
 * An fd plus an LRU of fixed-size pages.
 *
 * Reads are synchronous `pread`s (`readSync` with an explicit position), which
 * never move the descriptor's own offset — so nothing here has shared mutable
 * state with any other reader of the same fd.
 */
export class PagedFileSource implements ClosableByteSource {
  readonly #fd: number;
  readonly #byteLength: number;
  readonly #pageBytes: number;
  readonly #maxPages: number;
  /** Insertion order IS the recency order: a hit deletes and re-sets, eviction takes the front. */
  readonly #pages = new Map<number, Uint8Array>();
  #closed = false;
  #faults = 0;
  #hits = 0;

  constructor(fd: number, byteLength: number, pageBytes: number = PAGE_BYTES, maxPages: number = MAX_RESIDENT_PAGES) {
    this.#fd = fd;
    this.#byteLength = byteLength;
    this.#pageBytes = pageBytes;
    this.#maxPages = maxPages;
  }

  get byteLength(): number {
    return this.#byteLength;
  }

  /** Page faults and hits since open. A test seam, and the number to look at when a layout is slow. */
  get stats(): { readonly faults: number; readonly hits: number; readonly resident: number } {
    return { faults: this.#faults, hits: this.#hits, resident: this.#pages.size };
  }

  read(offset: number, length: number): Uint8Array {
    if (this.#closed) throw new SnapshotRangeError('This snapshot source has been closed.');
    if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length < 0) {
      throw new SnapshotRangeError(`Read of ${length} bytes at ${offset} is not a whole non-negative range.`);
    }
    if (offset + length > this.#byteLength) {
      throw new SnapshotRangeError(`Read of ${length} bytes at ${offset} runs past the end of a ${this.#byteLength}-byte snapshot.`);
    }
    if (length === 0) return new Uint8Array(0);

    const firstPage = Math.floor(offset / this.#pageBytes);
    const lastPage = Math.floor((offset + length - 1) / this.#pageBytes);

    // The common case by a wide margin — a record, a name, most child ranges.
    // Returned as a subarray so nothing is copied.
    if (firstPage === lastPage) {
      const page = this.#page(firstPage);
      const within = offset - firstPage * this.#pageBytes;
      return page.subarray(within, within + length);
    }

    const out = new Uint8Array(length);
    let written = 0;
    for (let p = firstPage; p <= lastPage; p += 1) {
      const page = this.#page(p);
      const pageStart = p * this.#pageBytes;
      const from = Math.max(offset, pageStart) - pageStart;
      const to = Math.min(offset + length, pageStart + page.byteLength) - pageStart;
      out.set(page.subarray(from, to), written);
      written += to - from;
    }
    return out;
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#pages.clear();
    closeSync(this.#fd);
  }

  #page(index: number): Uint8Array {
    const cached = this.#pages.get(index);
    if (cached !== undefined) {
      this.#hits += 1;
      // Re-set to move it to the back — the front is what gets evicted.
      this.#pages.delete(index);
      this.#pages.set(index, cached);
      return cached;
    }

    this.#faults += 1;
    const start = index * this.#pageBytes;
    const want = Math.min(this.#pageBytes, this.#byteLength - start);
    const buffer = Buffer.allocUnsafe(want);
    let got = 0;
    // `readSync` may return short even away from EOF; loop rather than assume.
    while (got < want) {
      const n = readSync(this.#fd, buffer, got, want - got, start + got);
      if (n === 0) break;
      got += n;
    }
    if (got < want) {
      throw new SnapshotRangeError(`This snapshot ended after ${start + got} bytes but its header describes ${this.#byteLength}; it is truncated.`);
    }
    const page = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);

    this.#pages.set(index, page);
    while (this.#pages.size > this.#maxPages) {
      const oldest = this.#pages.keys().next();
      if (oldest.done === true) break;
      this.#pages.delete(oldest.value);
    }
    return page;
  }
}

/**
 * Open a `.dsks` file as a byte source, choosing the paged or the resident path
 * from the size of its node section.
 *
 * The header is read before the decision, which is the one read that always
 * happens: `nodeCount` is the only thing that tells the two apart, and it lives
 * at a fixed offset in the first 128 bytes.
 */
export function openSnapshotFileSource(path: string): ClosableByteSource {
  const fd = openSync(path, 'r');
  try {
    const byteLength = fstatSync(fd).size;
    if (byteLength < HEADER_SIZE) {
      // Too small to hold a header. Hand it back paged and let `SnapshotView.open`
      // produce the refusal — deciding that here would mean two places that know
      // what a bad snapshot looks like.
      return new PagedFileSource(fd, byteLength);
    }

    // ⚠️ `allocUnsafe` HANDS BACK POOL MEMORY, so a short read here would leave
    // `nodeCount` reading whatever the last user of that pool slice wrote — and
    // the resident-versus-paged decision would be made from a stale number.
    // `readSync` is permitted to return short even away from EOF, so it is
    // looped rather than trusted.
    const head = Buffer.allocUnsafe(HEADER_SIZE);
    let headRead = 0;
    while (headRead < HEADER_SIZE) {
      const n = readSync(fd, head, headRead, HEADER_SIZE - headRead, headRead);
      if (n === 0) break;
      headRead += n;
    }
    if (headRead < HEADER_SIZE) {
      // Shorter than its own header despite `fstat` saying otherwise: the file
      // is being written or was truncated underneath us. Page it and let
      // `SnapshotView.open` produce the one-sentence refusal.
      return new PagedFileSource(fd, byteLength);
    }
    const nodesBytes = head.readUInt32LE(HEADER_OFFSET_NODE_COUNT) * RECORD_SIZE;

    if (nodesBytes < ADAPTIVE_FULL_READ_BYTES) {
      const whole = Buffer.allocUnsafe(byteLength);
      let got = 0;
      while (got < byteLength) {
        const n = readSync(fd, whole, got, byteLength - got, got);
        if (n === 0) break;
        got += n;
      }
      closeSync(fd);
      return new ResidentFileSource(new Uint8Array(whole.buffer, whole.byteOffset, got));
    }

    return new PagedFileSource(fd, byteLength);
  } catch (err) {
    // Never leak the descriptor on the way out. `PagedFileSource` owns it once
    // constructed; before that, this is the only owner.
    try {
      closeSync(fd);
    } catch {
      /* already closed, or never opened cleanly */
    }
    throw err;
  }
}

/**
 * Open a snapshot file straight to a view.
 *
 * Closes the source on refusal, which is the whole reason this exists rather
 * than being two calls at every call site: a refusal is the common path (a
 * stale cache entry from an older format) and it is exactly the path where a
 * leaked descriptor would never be noticed.
 */
export function openSnapshotFile(path: string): SnapshotOpenResult<SnapshotView> & { readonly source?: ClosableByteSource } {
  const source = openSnapshotFileSource(path);
  let opened: SnapshotOpenResult<SnapshotView>;
  try {
    opened = SnapshotView.open(source);
  } catch (err) {
    // ⚠️ A REFUSAL IS NOT THE ONLY WAY OUT OF `open`, AND THE OTHER ONE LEAKED
    // THE DESCRIPTOR. `SnapshotView.open` can THROW as well as refuse: a file
    // truncated between the `fstat` and the read raises `SnapshotRangeError`,
    // and `readSync` raises on EIO. Both paths ended here without a `close()`,
    // in the function whose entire reason for existing is that a leak on this
    // path would never be noticed.
    source.close();
    throw err;
  }
  if (!opened.ok) {
    source.close();
    return opened;
  }
  return { ok: true, view: opened.view, source };
}
