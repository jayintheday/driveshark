/**
 * snapshot/source.ts — the injected capability the reader is built on, and the
 * typed refusals it answers with.
 *
 * `ByteSource` is the whole of the reader's contact with the outside world. The
 * view does DataView arithmetic and nothing else, so the same code reads a file
 * descriptor, an ArrayBuffer, a mock image generated in memory, or a fixture
 * captured in a test — and none of those cases needs a branch inside the view.
 * It is also what keeps `node:fs` out of every file here except `file-source.ts`
 * (a boundary the grep test enforces).
 *
 * Reads are SYNCHRONOUS on purpose. Layout runs inside a frame budget and hit
 * testing runs on every mouse-move; an async read anywhere under them would
 * turn a pure function into a promise chain and put an await in the hover path.
 * The paging in `file-source.ts` is what makes a synchronous read cheap.
 */

/** Somewhere bytes come from. The reader's only capability. */
export interface ByteSource {
  /**
   * Read exactly `length` bytes at `offset`.
   *
   * Must throw if the range is out of bounds rather than returning a short
   * read: a truncated buffer silently reinterpreted as a record is how a
   * corrupt file becomes a wrong number on a chart.
   *
   * The returned view may alias internal storage and MUST NOT be retained or
   * mutated by the caller — the view copies out of it immediately.
   */
  read(offset: number, length: number): Uint8Array;
  readonly byteLength: number;
}

/** A source that owns an OS resource. `file-source.ts` implements this. */
export interface ClosableByteSource extends ByteSource {
  close(): void;
}

/**
 * Why a snapshot was refused.
 *
 * A refusal is a value, never a thrown error: opening a snapshot that turns out
 * to be from a future version is an ORDINARY outcome — the app rescans — and
 * ordinary outcomes should not arrive as exceptions on a code path whose other
 * failure modes are genuine bugs.
 */
export type SnapshotRefusalKind =
  /** Fewer bytes than a header. A file still being written looks like this. */
  | 'too-small'
  /** The first four bytes are not `DKS1`. Includes the never-rewritten-header case. */
  | 'bad-magic'
  /** A `formatVersion` this build does not implement. There is no migration path. */
  | 'unsupported-format-version'
  /** The header's own numbers do not describe a file this size. */
  | 'bad-header'
  /** The manifest is absent, not JSON, or missing a key the reader needs. */
  | 'bad-manifest';

/**
 * A refusal, and the one sentence to show for it.
 *
 * One sentence is the spec's word (`docs/snapshot-format.md` §Version
 * mismatch): the reader does not attempt a partial read, guess at a layout, or
 * explain the format to the user.
 */
export interface SnapshotRefusal {
  readonly kind: SnapshotRefusalKind;
  readonly message: string;
}

/** The result of opening a snapshot. Discriminated on `ok`, so neither half can be read by accident. */
export type SnapshotOpenResult<T> = { readonly ok: true; readonly view: T } | { readonly ok: false; readonly refusal: SnapshotRefusal };

/**
 * A read that was structurally impossible — an index past `nodeCount`, a u64
 * too large to be a JavaScript number.
 *
 * This one DOES throw, and the difference from a refusal is deliberate. A
 * refusal describes a file we declined to read. This describes a caller asking
 * for something that cannot exist, which is a bug in the caller and should
 * arrive with a stack.
 */
export class SnapshotRangeError extends Error {
  override readonly name = 'SnapshotRangeError';
}

/**
 * u64 -> number, with the guard the format's `bigint`-at-the-boundary rule
 * requires. Byte offsets and counts are `number` internally; sizes stay
 * `bigint` because reconciliation arithmetic subtracts and must stay exact.
 */
export function toSafeNumber(value: bigint, what: string): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new SnapshotRangeError(`${what} is ${value}, which is outside the range a JavaScript number represents exactly.`);
  }
  return Number(value);
}
