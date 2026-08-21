/**
 * format/bytes.ts — the one place a byte count becomes words.
 *
 * ⚠️ DECIMAL UNITS, NOT BINARY. `GB` means 1,000,000,000 bytes, not
 * 1,073,741,824. This is parity with the paid incumbent and with Finder, and it is a
 * deliberate choice rather than an oversight: the number a user compares
 * against is the one macOS shows them in Get Info, and a visualizer that
 * disagreed with Finder by 7% would read as a bug in the visualizer every
 * single time. The unit SYMBOL follows the same convention (`GB`, never `GiB`)
 * because writing `GiB` would be the honest label for arithmetic we are not
 * doing.
 *
 * ⚠️ THE SMALL END IS 1024, AND THAT IS NOT AN INCONSISTENCY. Counts below
 * 1,024 are shown as raw bytes — `1,009 bytes`, not `1.0 KB` — because at that
 * size the exact number is more useful than the rounded one and it is what the
 * suite's voice already uses. The threshold is 1,024 rather than 1,000 so the
 * handover lands where a reader expects a block boundary. Above it, every step
 * is a decimal 1,000.
 */

const UNIT_SYMBOLS = ['bytes', 'KB', 'MB', 'GB', 'TB', 'PB'] as const;
const UNIT_WORDS = ['bytes', 'kilobytes', 'megabytes', 'gigabytes', 'terabytes', 'petabytes'] as const;
const UNIT_WORDS_SINGULAR = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte', 'petabyte'] as const;

/** Below this, bytes are shown raw. See the header. */
const RAW_BYTES_BELOW = 1024n;

/** Each step above `bytes` is a decimal thousand. */
const STEP = 1000;

/**
 * Group an integer string in threes.
 *
 * Hand-rolled rather than `toLocaleString`, so the output does not depend on
 * which ICU the host was built with. A golden table that passes on the
 * developer's Node and fails in CI is worse than no golden table.
 */
function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

interface Scaled {
  /** Index into `UNIT_SYMBOLS`. */
  readonly unit: number;
  /** Already rounded to the unit's precision, as a string. */
  readonly text: string;
}

function scale(abs: bigint): Scaled {
  if (abs < RAW_BYTES_BELOW) {
    return { unit: 0, text: group(abs.toString()) };
  }

  // Display precision is one decimal place, so the double conversion is exact
  // enough for every count a filesystem can produce and far beyond.
  const asNumber = Number(abs);
  let unit = 1;
  let value = asNumber / STEP;
  while (value >= STEP && unit < UNIT_SYMBOLS.length - 1) {
    value /= STEP;
    unit += 1;
  }

  // One decimal place from MB up; KB is a whole number, because a tenth of a
  // kilobyte is a hundred bytes and nobody reads it.
  let decimals = unit === 1 ? 0 : 1;
  let text = value.toFixed(decimals);
  // Rounding can push a value up into the next unit — 999.97 MB is 1000.0 MB,
  // which should read as 1.0 GB. Step once; a second step is impossible.
  if (Number(text) >= STEP && unit < UNIT_SYMBOLS.length - 1) {
    unit += 1;
    value /= STEP;
    decimals = 1;
    text = value.toFixed(decimals);
  }

  const dot = text.indexOf('.');
  return { unit, text: dot === -1 ? group(text) : group(text.slice(0, dot)) + text.slice(dot) };
}

function toBigInt(n: bigint | number): bigint {
  if (typeof n === 'bigint') return n;
  if (!Number.isFinite(n)) {
    throw new RangeError(`Cannot format ${n} as a byte count.`);
  }
  return BigInt(Math.trunc(n));
}

/**
 * `128.5 GB`, `593.5 MB`, `1,009 bytes`.
 *
 * Negative counts are formatted with a leading `-` rather than clamped. A
 * negative residual is a double-count bug (`docs/scanner-contract.md`), and the
 * whole product rests on it being visible as a negative number.
 */
export function formatBytes(n: bigint | number): string {
  const value = toBigInt(n);
  const negative = value < 0n;
  const { unit, text } = scale(negative ? -value : value);
  const symbol = unit === 0 && text === '1' ? 'byte' : (UNIT_SYMBOLS[unit] ?? 'bytes');
  return `${negative ? '-' : ''}${text} ${symbol}`;
}

/**
 * The same number for VoiceOver: `128.5 gigabytes`.
 *
 * Separate from `formatBytes` rather than a flag on it because the two are read
 * in different places and drift for different reasons — the visible label is
 * tuned against the chart's density, the spoken one against how it sounds in a
 * sentence. `GB` spoken as "gee bee" is the failure this avoids.
 */
export function formatBytesSpoken(n: bigint | number): string {
  const value = toBigInt(n);
  const negative = value < 0n;
  const { unit, text } = scale(negative ? -value : value);
  const words = text === '1' ? (UNIT_WORDS_SINGULAR[unit] ?? 'byte') : (UNIT_WORDS[unit] ?? 'bytes');
  return `${negative ? 'minus ' : ''}${text} ${words}`;
}
