/**
 * The lockstep gate: a grep across a language boundary.
 *
 * `packages/scanner/Sources/DriveSharkCore/Protocol.swift` and
 * `packages/engine/src/wire/constants.ts` declare the same constants, and
 * neither is generated from the other. This test parses the Swift file
 * textually and asserts equality.
 *
 * ⚠️ A GREP IS THE RIGHT TOOL HERE, AND THAT IS NOT OBVIOUS. Code-generating
 * one side from the other would put a build step between a one-character change
 * and its consequence, and the failure being guarded against is not "the
 * generator was not run" — it is a developer editing one side while reasoning
 * correctly about only that side. This turns a wrong number in a 32-byte
 * struct, which would present as a corrupted chart, into a red gate on the
 * commit that caused it.
 *
 * ⚠️ IF THIS FAILS, THE TYPESCRIPT CONSTANTS ARE NOT AUTOMATICALLY THE ONES TO
 * CHANGE. Both sides encode `docs/snapshot-format.md` and
 * `docs/scanner-contract.md`. The document decides. Whichever side drifted from
 * it is the bug.
 *
 * ⚠️ NAME MATCHING IS NORMALISED — case and underscores are stripped — so
 * `RECORD_SIZE`, `recordSize` and `record_size` are the same constant. Swift
 * and TypeScript have different house styles and the lockstep is about VALUES.
 */

import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import * as W from '../src/wire/constants.js';
import { repoRoot } from './support/mock.js';

const SWIFT_PATH = `${repoRoot()}packages/scanner/Sources/DriveSharkCore/Protocol.swift`;

/** `RECORD_SIZE` and `recordSize` are the same constant. */
function normalise(name: string): string {
  return name.replace(/_/g, '').toLowerCase();
}

/**
 * Evaluate the small set of expressions a constants file legitimately contains:
 * a decimal, a hex literal, a shift, and any of those inside a numeric type
 * conversion. Anything else is skipped rather than guessed at.
 */
function evaluate(raw: string): number | undefined {
  let expr = raw.trim().replace(/\/\/.*$/, '').trim();

  // `UInt32(0x3153_4B44)` and friends.
  const wrapped = /^[A-Za-z_][A-Za-z0-9_]*\s*\(([^()]*)\)$/.exec(expr);
  if (wrapped?.[1] !== undefined) expr = wrapped[1].trim();

  expr = expr.replace(/_/g, '');

  const shift = /^(0[xX][0-9a-fA-F]+|\d+)\s*<<\s*(0[xX][0-9a-fA-F]+|\d+)$/.exec(expr);
  if (shift?.[1] !== undefined && shift[2] !== undefined) {
    return Number(shift[1]) << Number(shift[2]);
  }

  if (/^0[xX][0-9a-fA-F]+$/.test(expr) || /^\d+$/.test(expr)) return Number(expr);
  return undefined;
}

/** Every `static let NAME = <numeric expression>` in the file, normalised. */
function parseSwiftConstants(source: string): Map<string, number> {
  const found = new Map<string, number>();
  const pattern = /\b(?:public\s+)?static\s+(?:let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::\s*[^=]+?)?=\s*([^\n]+)/g;
  for (const match of source.matchAll(pattern)) {
    const name = match[1];
    const value = match[2];
    if (name === undefined || value === undefined) continue;
    const evaluated = evaluate(value);
    if (evaluated === undefined) continue;
    found.set(normalise(name), evaluated);
  }
  return found;
}

/** Every numeric constant this side exports, normalised. */
function typescriptConstants(): Map<string, number> {
  const out = new Map<string, number>();
  for (const [name, value] of Object.entries(W)) {
    if (typeof value === 'number') out.set(normalise(name), value);
  }
  return out;
}

const present = existsSync(SWIFT_PATH);

if (!present) {
  // Loud, because a silently skipped lockstep test is indistinguishable from a
  // passing one in a scrollback, and the whole value of this file is that it
  // runs.
  console.warn(
    [
      '',
      '  ############################################################################',
      '  #  LOCKSTEP UNCHECKED                                                      #',
      '  #                                                                          #',
      `  #  ${SWIFT_PATH}`,
      '  #  does not exist yet, so the Swift half of the protocol constants has     #',
      '  #  NOT been compared against the TypeScript half. Every offset in          #',
      '  #  packages/engine/src/wire/constants.ts is currently unverified against   #',
      '  #  the scanner. This test starts enforcing the moment that file lands.     #',
      '  ############################################################################',
      '',
    ].join('\n'),
  );
}

describe.skipIf(!present)('protocol lockstep against Protocol.swift', () => {
  const swift = present ? parseSwiftConstants(readFileSync(SWIFT_PATH, 'utf8')) : new Map<string, number>();
  const ts = typescriptConstants();

  it('declares the three constants the contract names explicitly', () => {
    for (const name of ['PROTOCOL_VERSION', 'SNAPSHOT_FORMAT_VERSION', 'RECORD_SIZE'] as const) {
      const key = normalise(name);
      expect(swift.has(key), `Protocol.swift declares no constant matching ${name}`).toBe(true);
      expect(swift.get(key), `${name} disagrees across the lockstep`).toBe(ts.get(key));
    }
  });

  it('agrees on every constant both sides declare', () => {
    const disagreements: string[] = [];
    let compared = 0;
    for (const [name, swiftValue] of swift) {
      const tsValue = ts.get(name);
      if (tsValue === undefined) continue;
      compared += 1;
      if (tsValue !== swiftValue) disagreements.push(`${name}: Swift ${swiftValue}, TypeScript ${tsValue}`);
    }
    expect(disagreements, 'the two halves of the lockstep have drifted').toEqual([]);
    // A parse that matched nothing would pass vacuously, which is the one way
    // this test could lie.
    expect(compared, 'no shared constant names were found — the Swift naming or the parser has changed').toBeGreaterThan(5);
  });

  it('reports which constants only one side declares, without failing on a naming difference', () => {
    // ⚠️ INFORMATIONAL, NOT A GATE, AND ON PURPOSE. The two halves are free to
    // spell things differently — the Swift side may declare `FLAG_DIRECTORY` as
    // a bit index, a mask, or both, and normalising cannot invent a name that
    // was never written. Failing here would let a naming preference in one
    // package block the other, which is exactly the kind of cross-agent
    // coupling the pathspec rules exist to avoid. What IS a gate is the test
    // above: every name both sides declare must carry the same value.
    const interesting = Object.keys(W).filter(
      (n) => n.startsWith('NODE_OFFSET_') || n.startsWith('HEADER_OFFSET_') || n.startsWith('FLAG_') || n.startsWith('EXIT_'),
    );
    const unmatched = interesting.filter((n) => !swift.has(normalise(n)));
    if (unmatched.length > 0) {
      console.warn(`  lockstep: ${unmatched.length} TypeScript constants have no same-named Swift counterpart: ${unmatched.join(', ')}`);
    }
    const shared = [...swift.keys()].filter((k) => ts.has(k)).length;
    console.log(`  lockstep: ${swift.size} Swift constants parsed, ${shared} shared with TypeScript, all equal`);

    // ⚠️ NOT `expect(true).toBe(true)`, WHICH IS HOW THIS USED TO END. The
    // report is informational, but the PARSE is not: if the Swift declaration
    // style changed and nothing matched any more, the equality test above would
    // pass VACUOUSLY and the whole file would go quiet without going red — the
    // exact failure a lockstep exists to prevent, in the lockstep itself. So
    // assert what makes the file meaningful: the parse found what it claims to
    // be comparing.
    expect(swift.size, 'the Swift parser matched nothing — its declaration style has changed').toBeGreaterThan(20);
    expect(interesting.length - unmatched.length, 'no offsets, flags or exit codes matched by name').toBeGreaterThan(20);
  });
});
