/**
 * bytes.ts — the one place a `bigint` becomes a wire `number`.
 *
 * `shared/ipc.ts`'s header states the decision: byte counts cross the IPC
 * boundary as `number`, because the renderer DIVIDES them and a stray `bigint`
 * in one of those expressions is a `TypeError` thrown from the hover path
 * rather than a rounding error. `@driveshark/engine` reasons in `bigint` where
 * exactness matters — the fold's conservation invariant is asserted in it — so
 * the narrowing has to happen somewhere, and it happens here.
 *
 * ⚠️ IT IS A GUARD, NOT A CAST. `Number(someBigint)` is silent and lossy: at
 * 2^53 it starts rounding, and the value it produces is still a perfectly
 * plausible number of bytes. A disk-space tool that quietly rounds is the exact
 * failure `AGENTS.md` names — "a number is exactly the kind of claim that looks
 * equally true whether it was measured or assumed". So an out-of-range value
 * throws, loudly, naming the value.
 *
 * The ceiling is not a real constraint. `Number.MAX_SAFE_INTEGER` bytes is
 * ~9 PB; the largest volume this arm64-only, macOS-14-minimum product will ever
 * see is three orders of magnitude below it. If this ever throws, something has
 * produced a nonsense size and the honest thing is to stop rather than to draw
 * it.
 *
 * Electron-free and Node-free on purpose, so it unit-tests in a plain vitest
 * process alongside the pure layers it serves.
 */

/**
 * Narrow a size to a safe `number`, or throw.
 *
 * @param label What the number is, so a failure names the field rather than
 *   just the value. It ends up in a log line and in a `Failure.detail`.
 */
export function toWireBytes(value: bigint | number, label: string): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RangeError(`${label}: expected a finite byte count, got ${String(value)}`);
    }
    // ⚠️ NEGATIVE IS REFUSED RATHER THAN CLAMPED, and this is the case it is
    // really here for. `docs/scanner-contract.md` §reconciliation: "a negative
    // residual is a double-count bug and is surfaced loudly rather than clamped
    // to zero". The incumbent clamps, shows `hidden space: 0`, and over-counts
    // its own rows by ~17 GB with nothing on screen to suggest anything is
    // wrong. Clamping here would recreate that at the boundary.
    if (value < 0) {
      throw new RangeError(`${label}: byte counts are never negative, got ${value}`);
    }
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`${label}: ${value} is not a safe integer number of bytes`);
    }
    return value;
  }

  if (value < 0n) {
    throw new RangeError(`${label}: byte counts are never negative, got ${value}n`);
  }
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(
      `${label}: ${value}n exceeds Number.MAX_SAFE_INTEGER (${Number.MAX_SAFE_INTEGER}) ` +
        `and cannot cross the IPC boundary without losing precision. ` +
        `See the byte-count note in shared/ipc.ts.`,
    );
  }
  return Number(value);
}

/**
 * Narrow a RESIDUAL to a wire `number`. Permits a negative one, and says so.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE SIBLING OF `toWireBytes`, AND THE SIGN RULE IS INVERTED ON        │
 * │  PURPOSE. IT EXISTS BECAUSE THE OBVIOUS GUARD WAS THE WRONG ONE.         │
 * │                                                                          │
 * │  `toWireBytes` refuses a negative count, and is right to: a file cannot  │
 * │  occupy minus four kilobytes, so a negative there is a bug and clamping  │
 * │  it would be the incumbent's mistake.                                    │
 * │                                                                          │
 * │  A RESIDUAL is not a count. `hiddenBytes` is                             │
 * │  `containerUsed - attributedBytes`, and                                  │
 * │  `docs/scanner-contract.md` is explicit that a negative one is a         │
 * │  DOUBLE-COUNT BUG THAT MUST BE SURFACED LOUDLY rather than clamped.      │
 * │  Running it through `toWireBytes` would have thrown — turning the whole  │
 * │  `scan:ready` into a refusal and destroying the exact diagnostic the     │
 * │  contract asks for. The strict guard would have hidden the thing it was  │
 * │  written to expose.                                                      │
 * │                                                                          │
 * │  So: the sign passes through to the screen, and an ERROR line names it   │
 * │  in the log, because a reader who sees "-3.2 GB hidden" needs the        │
 * │  keyword that connects it to the reconciliation invariant.               │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function toWireResidual(value: bigint | number, label: string): number {
  const magnitude = value < 0 ? -value : value;
  // Reuse the range check by narrowing the magnitude, then restore the sign.
  // The precision ceiling is symmetric, so this is the same guard either way.
  const narrowed = toWireBytes(magnitude, label);
  const signed = value < 0 ? -narrowed : narrowed;
  if (signed < 0) {
    logResidualDrift(label, signed);
  }
  return signed;
}

/**
 * Injected so this module stays Node-free and Electron-free.
 *
 * A default that writes to `console.error` would be a `console` dependency in a
 * file whose whole point is that it unit-tests as pure arithmetic — and a test
 * asserting the drift is reported would have to capture global console output,
 * which is the kind of test that passes for the wrong reason.
 */
let logResidualDrift: (label: string, value: number) => void = () => undefined;

/** Wire the drift reporter. `main/ipc.ts` points this at the logger once. */
export function setResidualReporter(report: (label: string, value: number) => void): void {
  logResidualDrift = report;
}

/**
 * A percentage, guarded against the one input that produces `NaN`.
 *
 * ⚠️ A ZERO DENOMINATOR IS AN ORDINARY STATE HERE, NOT AN ERROR: an empty
 * folder has a size of zero and its children are legitimately 0 % of it. `NaN`
 * would render as "NaN%" in the inspector, which is the kind of thing that
 * reaches a screenshot. `0` is both true and printable.
 */
export function percentOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return (part / whole) * 100;
}
