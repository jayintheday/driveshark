/**
 * The golden table for byte formatting.
 *
 * Golden rather than computed: the whole value of this module is that the
 * strings are the ones the suite's voice uses, and a test that recomputed the
 * rule would agree with any rule at all.
 */

import { describe, expect, it } from 'vitest';

import { formatBytes, formatBytesSpoken } from '../src/index.js';

describe('formatBytes', () => {
  const table: ReadonlyArray<readonly [bigint | number, string]> = [
    [0, '0 bytes'],
    [1, '1 byte'],
    [2, '2 bytes'],
    [512, '512 bytes'],
    // The suite's own example, and the reason the raw-bytes band runs to 1,024
    // rather than 1,000.
    [1009, '1,009 bytes'],
    [1023, '1,023 bytes'],
    [1024, '1 KB'],
    [9_999, '10 KB'],
    // 999.999 KB rounds to 1000 KB at this unit's precision, which is a
    // megabyte spelled the long way. Rolling up is the whole point of the
    // rounding check below.
    [999_999, '1.0 MB'],
    [1_000_000, '1.0 MB'],
    [593_500_000, '593.5 MB'],
    // Decimal, not binary: exactly one thousand million bytes is one gigabyte.
    [1_000_000_000, '1.0 GB'],
    [128_500_000_000, '128.5 GB'],
    // A TiB-scale count, which is what a 1 TB drive's marketing number is not.
    [1_099_511_627_776n, '1.1 TB'],
    [4_000_787_030_016n, '4.0 TB'],
    [9_007_199_254_740_993n, '9.0 PB'],
    // A negative residual is a double-count bug and must stay visible as one.
    [-1, '-1 byte'],
    [-128_500_000_000, '-128.5 GB'],
  ];

  for (const [input, expected] of table) {
    it(`formats ${input} as ${expected}`, () => {
      expect(formatBytes(input)).toBe(expected);
    });
  }

  it('rounds up into the next unit rather than printing 1000.0 of the smaller one', () => {
    expect(formatBytes(999_960_000)).toBe('1.0 GB');
    expect(formatBytes(999_949_999)).toBe('999.9 MB');
  });

  it('groups thousands without depending on which ICU the host was built with', () => {
    // Grouping can only show up in two bands: raw bytes, and past the largest
    // unit. Everything between rolls up before it reaches four digits.
    expect(formatBytes(1023)).toBe('1,023 bytes');
    expect(formatBytes(1_234_000_000_000_000_000_000n)).toBe('1,234,000.0 PB');
  });

  it('agrees between a number and the same value as a bigint', () => {
    for (const n of [0, 1, 1023, 1024, 1_000_000, 128_500_000_000]) {
      expect(formatBytes(n)).toBe(formatBytes(BigInt(n)));
    }
  });

  it('accepts a bigint past 2^53 without throwing, and does NOT claim to distinguish it', () => {
    // ⚠️ THIS TEST ONCE CLAIMED THE OPPOSITE, AND THE CLAIM WAS FALSE. It was
    // titled "is exact above 2^53" while asserting only that 2^53 + 1 formats
    // as `9.0 PB` — which holds under any implementation, including this one,
    // which converts to a double before scaling. It passed under precisely the
    // behaviour it purported to rule out.
    //
    // The honest statement: DISPLAY is one decimal place, so a double is exact
    // enough by an enormous margin and the conversion is deliberate. Exactness
    // lives where it matters — the fold's conservation arithmetic, which is
    // bigint end to end and never passes through here.
    for (const n of [9_007_199_254_740_992n, 9_007_199_254_740_993n, 9_007_199_254_740_995n]) {
      expect(formatBytes(n)).toBe('9.0 PB');
    }
    // Far past 2^53, where a double's spacing is thousands of bytes, the label
    // is still correct to the precision it shows.
    expect(formatBytes(123_456_789_000_000_000_000n)).toBe('123,456.8 PB');
  });

  it('is exact in the raw-bytes band, where the digits are shown one by one', () => {
    // Below 1,024 every digit is on screen, so this is where exactness is a
    // property a user could actually catch us on — and it is bigint all the way.
    for (let n = 1000n; n < 1024n; n += 1n) {
      expect(formatBytes(n)).toBe(`1,0${(n - 1000n).toString().padStart(2, '0')} bytes`);
    }
  });
});

describe('formatBytesSpoken', () => {
  const table: ReadonlyArray<readonly [bigint | number, string]> = [
    [0, '0 bytes'],
    [1, '1 byte'],
    [1023, '1,023 bytes'],
    [1024, '1 kilobyte'],
    [2048, '2 kilobytes'],
    [593_500_000, '593.5 megabytes'],
    [128_500_000_000, '128.5 gigabytes'],
    [1_099_511_627_776n, '1.1 terabytes'],
    [-128_500_000_000, 'minus 128.5 gigabytes'],
  ];

  for (const [input, expected] of table) {
    it(`speaks ${input} as ${expected}`, () => {
      expect(formatBytesSpoken(input)).toBe(expected);
    });
  }

  it('never says GB, because VoiceOver reads it as two letters', () => {
    for (const n of [1024, 1_000_000, 1_000_000_000, 1_000_000_000_000]) {
      expect(formatBytesSpoken(n)).not.toMatch(/\b[KMGTP]B\b/);
    }
  });
});
