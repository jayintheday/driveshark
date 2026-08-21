/**
 * snapshot/memory-source.ts — a `ByteSource` over an ArrayBuffer.
 *
 * What the mock generator, the fixtures and every reader test run against. It
 * is also the shape `file-source.ts` collapses to when the nodes section is
 * small enough to hold whole, so the "adaptive" path is not a second
 * implementation of anything.
 *
 * Pure: no `node:fs`, no handles, nothing to close.
 */

import type { ByteSource } from './source.js';
import { SnapshotRangeError } from './source.js';

export class MemoryByteSource implements ByteSource {
  readonly #bytes: Uint8Array;

  constructor(bytes: Uint8Array | ArrayBuffer) {
    this.#bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  }

  get byteLength(): number {
    return this.#bytes.byteLength;
  }

  read(offset: number, length: number): Uint8Array {
    if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length < 0) {
      throw new SnapshotRangeError(`Read of ${length} bytes at ${offset} is not a whole non-negative range.`);
    }
    // Refuse a short read rather than returning one: a truncated buffer
    // reinterpreted as a record is how a corrupt file becomes a wrong number.
    if (offset + length > this.#bytes.byteLength) {
      throw new SnapshotRangeError(`Read of ${length} bytes at ${offset} runs past the end of a ${this.#bytes.byteLength}-byte source.`);
    }
    return this.#bytes.subarray(offset, offset + length);
  }
}
