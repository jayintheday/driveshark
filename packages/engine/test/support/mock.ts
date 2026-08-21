/**
 * Shared fixtures for the engine suite.
 *
 * Not a `*.test.ts`, so vitest does not collect it — the root config's include
 * is `packages/*​/test/**​/*.test.ts` exactly.
 *
 * The 200k mock costs about 130 ms to generate, which is nothing once and a
 * real cost per test. Vitest isolates modules per test FILE, so this caches
 * within a file and each file pays once.
 */

import { openMockSnapshot, type MockSnapshotOptions, type SnapshotView } from '../../src/index.js';

/** 0.5 degrees, the value `docs/snapshot-format.md` derives the 720-arc ring ceiling from. */
export const MIN_SWEEP_HALF_DEGREE = (0.5 * Math.PI) / 180;

/** Seven drawn bands plus the centre disc, which is what the paid incumbent renders. */
export const DEFAULT_MAX_DEPTH = 7;

let cached: SnapshotView | undefined;

/** The default 200k mock, generated once per test file. */
export function sharedMock(): SnapshotView {
  cached ??= openMockSnapshot();
  return cached;
}

/** A small mock, for tests that want to walk every node. */
export function smallMock(opts: MockSnapshotOptions = {}): SnapshotView {
  return openMockSnapshot({ targetNodes: 4_000, seed: 7, ...opts });
}

/** Repository root, found by walking up from this file rather than trusting the working directory. */
export function repoRoot(): string {
  return new URL('../../../../', import.meta.url).pathname;
}
