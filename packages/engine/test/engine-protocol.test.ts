/**
 * The NDJSON parser, and the refusals that are the whole point of it.
 *
 * The failure being guarded against is the one every subprocess protocol
 * eventually meets: a stray `print`, a Swift runtime warning or a dyld message
 * arriving mid-stream. A parser that learns to skip those will one day skip a
 * real message. Every "is a violation" case below is that rule.
 */

import { describe, expect, it } from 'vitest';

import { LineSplitter, MAX_LINE_BYTES, parseScannerLine } from '../src/index.js';

const HELLO = {
  v: 1,
  t: 'hello',
  protocolVersion: 1,
  binary: '/opt/driveshark/driveshark-scan',
  pid: 4242,
  capabilities: { cloneMapping: false, fullDiskAccess: 'granted' },
};

function line(obj: unknown): string {
  return JSON.stringify(obj);
}

describe('the message types', () => {
  it('parses hello, including the capabilities the UI has to disclose', () => {
    const event = parseScannerLine(line(HELLO));
    expect(event.t).toBe('hello');
    if (event.t !== 'hello') return;
    expect(event.binary).toBe('/opt/driveshark/driveshark-scan');
    expect(event.capabilities.cloneMapping).toBe(false);
    expect(event.capabilities.fullDiskAccess).toBe('granted');
  });

  it('parses volume, and keeps the source that says whether the numbers can be trusted', () => {
    const event = parseScannerLine(
      line({ v: 1, t: 'volume', root: '/System/Volumes/Data', container: '/dev/disk3', containerUsed: 128_500_000_000, free: 254_000_000_000, freePurgeable: 21_000_000_000, source: 'statfs' }),
    );
    expect(event.t).toBe('volume');
    if (event.t !== 'volume') return;
    expect(event.source).toBe('statfs');
    expect(event.containerUsed).toBe(128_500_000_000);
  });

  it('parses progress as a counter, never a tree', () => {
    const event = parseScannerLine(line({ v: 1, t: 'progress', entries: 100, dirs: 12, bytes: 4096, denied: 3, elapsedMs: 250 }));
    expect(event.t).toBe('progress');
    if (event.t !== 'progress') return;
    expect(event.denied).toBe(3);
  });

  it('parses top', () => {
    const event = parseScannerLine(line({ v: 1, t: 'top', tops: [{ name: 'Users', bytes: 12 }, { name: 'Library', bytes: 4 }] }));
    expect(event.t).toBe('top');
    if (event.t !== 'top') return;
    expect(event.tops).toHaveLength(2);
    expect(event.tops[0]?.name).toBe('Users');
  });

  it('parses warn as an aggregate with a sample, never one line per occurrence', () => {
    const event = parseScannerLine(line({ v: 1, t: 'warn', code: 'EPERM', count: 41_233, sample: '/Library/Something' }));
    expect(event.t).toBe('warn');
    if (event.t !== 'warn') return;
    expect(event.count).toBe(41_233);
  });

  it('parses done, with walkMs and serializeMs kept apart', () => {
    const event = parseScannerLine(
      line({ v: 1, t: 'done', snapshot: '/x.dsks', nodeCount: 10, attributedBytes: 1, hiddenBytes: 2, peakRssBytes: 3, walkMs: 4, serializeMs: 5 }),
    );
    expect(event.t).toBe('done');
    if (event.t !== 'done') return;
    expect(event.walkMs).toBe(4);
    expect(event.serializeMs).toBe(5);
  });

  it('parses cancelled, which carries how far the walk got', () => {
    // Payload frozen by orchestrator ruling at the end of Phase 1:
    // `{entries, elapsedMs}`, both required. `entries` is what makes a
    // cancellation reportable rather than merely acknowledged.
    const event = parseScannerLine(line({ v: 1, t: 'cancelled', entries: 41_000, elapsedMs: 900 }));
    expect(event.t).toBe('cancelled');
    if (event.t !== 'cancelled') return;
    expect(event.entries).toBe(41_000);
    expect(event.elapsedMs).toBe(900);
  });

  it('refuses a cancelled line missing a frozen field', () => {
    expect(parseScannerLine(line({ v: 1, t: 'cancelled' })).t).toBe('violation');
    expect(parseScannerLine(line({ v: 1, t: 'cancelled', elapsedMs: 900 })).t).toBe('violation');
    expect(parseScannerLine(line({ v: 1, t: 'cancelled', entries: 1 })).t).toBe('violation');
  });

  it('parses error, with a stable code separate from the human message', () => {
    const event = parseScannerLine(line({ v: 1, t: 'error', code: 'ENOSPC', message: 'ran out of room for the snapshot' }));
    expect(event.t).toBe('error');
    if (event.t !== 'error') return;
    expect(event.code).toBe('ENOSPC');
  });
});

describe('violations', () => {
  const cases: ReadonlyArray<readonly [string, string, string]> = [
    ['a stray print', 'building index...', 'not JSON'],
    ['a dyld message', 'dyld[123]: symbol not found', 'not JSON'],
    ['a blank line', '   ', 'blank line'],
    ['a JSON array', '[1,2,3]', 'not an object'],
    ['a JSON string', '"hello"', 'not an object'],
    ['a line with no v', line({ t: 'progress' }), 'no protocol version'],
    ['a future protocol version', line({ v: 2, t: 'progress' }), 'protocol version 2'],
    ['a line with no t', line({ v: 1 }), 'no message type'],
    ['an unknown t', line({ v: 1, t: 'heartbeat' }), 'unknown message type'],
    ['hello without capabilities', line({ v: 1, t: 'hello', protocolVersion: 1, binary: '/x', pid: 1 }), 'capabilities'],
    ['hello with an unknown fullDiskAccess', line({ ...HELLO, capabilities: { cloneMapping: true, fullDiskAccess: 'maybe' } }), 'fullDiskAccess'],
    ['volume with an unknown source', line({ v: 1, t: 'volume', root: '/', container: '/dev/disk1', containerUsed: 1, free: 1, freePurgeable: 1, source: 'guess' }), 'known source'],
    ['done with a missing field', line({ v: 1, t: 'done', snapshot: '/x.dsks', nodeCount: 1 }), 'numeric'],
    ['error without a code', line({ v: 1, t: 'error', message: 'boom' }), 'stable code'],
  ];

  for (const [label, input, reason] of cases) {
    it(`refuses ${label}`, () => {
      const event = parseScannerLine(input);
      expect(event.t).toBe('violation');
      if (event.t !== 'violation') return;
      expect(event.reason).toContain(reason);
    });
  }

  it('refuses rather than coerces a number that arrived as a string', () => {
    const event = parseScannerLine(line({ v: 1, t: 'progress', entries: '100', dirs: 1, bytes: 1, denied: 0, elapsedMs: 1 }));
    expect(event.t).toBe('violation');
  });

  it('refuses a line past the 1 MiB guard, and truncates it in the report', () => {
    const huge = `{"v":1,"t":"warn","code":"X","count":1,"sample":"${'a'.repeat(MAX_LINE_BYTES)}"}`;
    const event = parseScannerLine(huge);
    expect(event.t).toBe('violation');
    if (event.t !== 'violation') return;
    expect(event.reason).toContain('past the');
    expect(event.line.length).toBeLessThan(1000);
  });

  it('measures the 1 MiB guard in BYTES, not UTF-16 units', () => {
    // ⚠️ THE TWO NUMBERS DIFFER BY UP TO FOUR TIMES, AND THE GAP RAN THE WRONG
    // WAY. Streams are decoded before splitting, so 600,000 accented characters
    // are 600,000 units but 1.2 MB — inside a `.length` check against 1 MiB and
    // well outside the frozen limit. The old guard admitted up to four times
    // what the contract fixes.
    // Spelled as an escape so the file stays ASCII and the intent is exact:
    // U+00E9 is ONE UTF-16 unit and TWO UTF-8 bytes.
    const sample = '\u00e9'.repeat(600_000);
    expect(sample.length).toBe(600_000);
    expect(sample.length).toBeLessThan(MAX_LINE_BYTES);
    expect(Buffer.byteLength(sample, 'utf8')).toBeGreaterThan(MAX_LINE_BYTES);

    const event = parseScannerLine(`{"v":1,"t":"warn","code":"X","count":1,"sample":"${sample}"}`);
    expect(event.t).toBe('violation');
    if (event.t !== 'violation') return;
    expect(event.reason).toContain('past the');
  });

  it('lets an ordinary multibyte name through, so the guard is not simply length-phobic', () => {
    const event = parseScannerLine(line({ v: 1, t: 'warn', code: 'EPERM', count: 2, sample: '/x/Zw\u00f6lf B\u00fccher/na\u00efve file.mov' }));
    expect(event.t).toBe('warn');
    if (event.t !== 'warn') return;
    expect(event.sample).toContain('B\u00fccher');
  });

  it('never throws, whatever it is handed', () => {
    const nasty = ['', '{', '{"v":1,"t":', '\u0000', '{"v":1,"t":"hello","capabilities":null}', 'null', 'undefined', '{"v":1,"t":"top","tops":[null]}'];
    for (const input of nasty) {
      expect(() => parseScannerLine(input)).not.toThrow();
      expect(parseScannerLine(input).t).toBe('violation');
    }
  });
});

describe('LineSplitter', () => {
  it('joins a line split across two chunks', () => {
    const splitter = new LineSplitter();
    expect(splitter.push('{"v":1,')).toEqual([]);
    expect(splitter.push('"t":"cancelled"}\n')).toEqual(['{"v":1,"t":"cancelled"}']);
  });

  it('emits several lines from one chunk, in order', () => {
    const splitter = new LineSplitter();
    expect(splitter.push('a\nb\nc\n')).toEqual(['a', 'b', 'c']);
  });

  it('holds back a trailing partial line until flush', () => {
    const splitter = new LineSplitter();
    expect(splitter.push('a\nb')).toEqual(['a']);
    expect(splitter.flush()).toEqual(['b']);
    expect(splitter.flush()).toEqual([]);
  });

  it('strips a carriage return, so a CRLF writer is not a protocol violation', () => {
    const splitter = new LineSplitter();
    expect(splitter.push('{"v":1}\r\n')).toEqual(['{"v":1}']);
  });

  it('refuses an overlong line at the limit instead of buffering until the process dies', () => {
    const splitter = new LineSplitter();
    const emitted = splitter.push('x'.repeat(MAX_LINE_BYTES + 10));
    expect(emitted).toHaveLength(1);
    expect(parseScannerLine(emitted[0] ?? '').t).toBe('violation');
    // The remainder of that line is swallowed up to the next newline: a
    // fragment of a refused line could parse as something else entirely.
    expect(splitter.push('more of it\n{"v":1,"t":"cancelled"}\n')).toEqual(['{"v":1,"t":"cancelled"}']);
  });
});
