/**
 * Binary resolution and process control.
 *
 * The process tests spawn a REAL child — a small Node script standing in for
 * `driveshark-scan` — rather than stubbing `spawn` out entirely. What is worth
 * testing here is `'close'` versus `'exit'`, a message split across two pipe
 * chunks, and a SIGTERM arriving mid-stream; a fully faked child would be
 * testing the fake. The only thing injected is WHICH program runs, so that node
 * executes the script: the argv itself is covered by `scannerArgs` above.
 */

import { spawn as nodeSpawn } from 'node:child_process';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import type { ParsedLine } from '../src/index.js';
import {
  SCANNER_ENV_VAR,
  ScannerNotFoundError,
  liveChildCount,
  resolveScannerBinary,
  scannerArgs,
  startScan,
  type RunningScan,
  type StartScanDeps,
} from '../src/node.js';

const dir = mkdtempSync(join(tmpdir(), 'driveshark-scanner-'));
const written: string[] = [];

afterAll(() => {
  for (const path of written) {
    try {
      unlinkSync(path);
    } catch {
      /* nothing to clean up */
    }
  }
  try {
    rmdirSync(dir);
  } catch {
    /* a temp directory outliving one run is not a failure */
  }
});

const HELLO =
  '{"v":1,"t":"hello","protocolVersion":1,"binary":"/fake","pid":1,"capabilities":{"cloneMapping":false,"fullDiskAccess":"unknown"}}';

function fakeScanner(name: string, body: string): string {
  const path = join(dir, `${name}.mjs`);
  writeFileSync(path, body);
  written.push(path);
  return path;
}

/** Run this Node script as the scanner. Real spawn, real pipes, real signals. */
function runScript(script: string, extra: Partial<StartScanDeps> = {}): { scan: RunningScan; stderr: string[] } {
  const stderr: string[] = [];
  const scan = startScan(
    { kind: 'scan', path: '/mock' },
    {
      binary: process.execPath,
      env: process.env,
      stopGraceMs: 2_000,
      onStderr: (line) => stderr.push(line),
      spawn: ((_binary: string, args: readonly string[], options: object) =>
        nodeSpawn(process.execPath, [script, ...args], options)) as unknown as typeof nodeSpawn,
      ...extra,
    },
  );
  return { scan, stderr };
}

async function collect(events: AsyncIterable<ParsedLine>): Promise<ParsedLine[]> {
  const out: ParsedLine[] = [];
  for await (const event of events) out.push(event);
  return out;
}

describe('resolveScannerBinary', () => {
  it('prefers $DRIVESHARK_SCANNER, and does not check that it exists', () => {
    // No existence check on purpose: a missing binary must surface as a spawn
    // error naming the exact path expected, not as a resolution step that
    // quietly moves on to the next candidate.
    const resolved = resolveScannerBinary({
      env: { [SCANNER_ENV_VAR]: '/nowhere/at/all/driveshark-scan' },
      projectRoot: '/repo',
      exists: () => true,
    });
    expect(resolved).toBe('/nowhere/at/all/driveshark-scan');
  });

  it('refuses a relative override, because a Finder-launched app starts at /', () => {
    expect(() => resolveScannerBinary({ env: { [SCANNER_ENV_VAR]: './build/driveshark-scan' } })).toThrow(ScannerNotFoundError);
  });

  it('falls back to the packaged resources path, then the vendored one', () => {
    const packaged = resolveScannerBinary({
      env: {},
      resourcesPath: '/Applications/DriveShark.app/Contents/Resources',
      projectRoot: '/repo',
      exists: (p) => p.includes('Resources'),
    });
    expect(packaged).toBe('/Applications/DriveShark.app/Contents/Resources/scanner/driveshark-scan');

    const vendored = resolveScannerBinary({
      env: {},
      resourcesPath: '/Applications/DriveShark.app/Contents/Resources',
      projectRoot: '/repo',
      exists: (p) => p.includes('vendor'),
    });
    expect(vendored).toBe('/repo/vendor/scanner/arm64/driveshark-scan');
  });

  it('hard errors naming both places checked, and never falls back to $PATH', () => {
    let thrown: unknown;
    try {
      resolveScannerBinary({ env: {}, resourcesPath: '/Res', projectRoot: '/repo', exists: () => false });
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(ScannerNotFoundError);
    if (!(thrown instanceof ScannerNotFoundError)) return;
    expect(thrown.checked).toHaveLength(2);
    expect(thrown.message).toContain('/Res/scanner/driveshark-scan');
    expect(thrown.message).toContain('/repo/vendor/scanner/arm64/driveshark-scan');
    expect(thrown.message).toContain('no $PATH fallback');
  });

  it('never consults PATH, even when a driveshark-scan is sitting on it', () => {
    expect(() => resolveScannerBinary({ env: { PATH: '/usr/local/bin' }, exists: () => true })).toThrow(ScannerNotFoundError);
  });
});

describe('scannerArgs', () => {
  it('uses the frozen spellings', () => {
    expect(scannerArgs({ kind: 'scan', path: '/System/Volumes/Data' })).toEqual(['scan', '/System/Volumes/Data']);
    expect(scannerArgs({ kind: 'rescan', root: '/Users/x/Movies' })).toEqual(['scan', '--root', '/Users/x/Movies']);
    expect(scannerArgs({ kind: 'stat', paths: ['/a', '/b'] })).toEqual(['stat', '/a', '/b']);
    expect(scannerArgs({ kind: 'scan', path: '/x', compact: true })).toEqual(['scan', '--compact', '/x']);
    expect(scannerArgs({ kind: 'rescan', root: '/x', compact: true })).toEqual(['scan', '--compact', '--root', '/x']);
  });
});

describe('startScan', () => {
  it('streams parsed events, keeps stderr out of them, and resolves with the done line', async () => {
    const script = fakeScanner(
      'happy',
      `process.stdout.write('${HELLO}\\n');
       process.stdout.write('{"v":1,"t":"progress","entries":10,"dirs":2,"bytes":4096,"denied":0,"elapsedMs":5}\\n');
       process.stderr.write('walking, this is human text\\n');
       process.stdout.write('{"v":1,"t":"done","snapshot":"/tmp/x.dsks","nodeCount":10,"attributedBytes":4096,"hiddenBytes":0,"peakRssBytes":1,"walkMs":2,"serializeMs":3}\\n');
       process.exit(0);`,
    );
    const { scan, stderr } = runScript(script);
    const events = await collect(scan.events);
    const outcome = await scan.done;

    expect(events.map((e) => e.t)).toEqual(['hello', 'progress', 'done']);
    expect(outcome.code).toBe(0);
    expect(outcome.cancelled).toBe(false);
    expect(outcome.sawHello).toBe(true);
    expect(outcome.done?.snapshot).toBe('/tmp/x.dsks');
    expect(outcome.violationCount).toBe(0);
    // Separate streams, never merged: stderr is captured for the failure
    // message and is not a source of events.
    expect(stderr.join('\n')).toContain('human text');
    expect(outcome.stderr).toContain('human text');
    expect(events.some((e) => JSON.stringify(e).includes('human text'))).toBe(false);
  });

  it('receives a final line even when it arrives just before exit', async () => {
    // `'close'` rather than `'exit'`: stdio has drained by then, so this is not
    // a race.
    const script = fakeScanner(
      'lastline',
      `for (let i = 0; i < 200; i++) process.stdout.write('{"v":1,"t":"progress","entries":' + i + ',"dirs":1,"bytes":1,"denied":0,"elapsedMs":1}\\n');
       process.stdout.write('{"v":1,"t":"done","snapshot":"/tmp/y.dsks","nodeCount":1,"attributedBytes":1,"hiddenBytes":0,"peakRssBytes":1,"walkMs":1,"serializeMs":1}\\n');
       process.exit(0);`,
    );
    const { scan } = runScript(script);
    const events = await collect(scan.events);
    const outcome = await scan.done;
    expect(events).toHaveLength(201);
    expect(outcome.done?.snapshot).toBe('/tmp/y.dsks');
  });

  it('joins a message split across two writes', async () => {
    const script = fakeScanner(
      'split',
      `process.stdout.write('{"v":1,"t":"hel');
       setTimeout(() => { process.stdout.write('lo","protocolVersion":1,"binary":"/fake","pid":1,"capabilities":{"cloneMapping":true,"fullDiskAccess":"denied"}}\\n'); process.exit(0); }, 30);`,
    );
    const { scan } = runScript(script);
    const events = await collect(scan.events);
    await scan.done;
    expect(events).toHaveLength(1);
    expect(events[0]?.t).toBe('hello');
  });

  it('delivers a line with no trailing newline at end of stream', async () => {
    const script = fakeScanner('nonewline', `process.stdout.write('${HELLO}'); process.exit(0);`);
    const { scan } = runScript(script);
    const events = await collect(scan.events);
    await scan.done;
    expect(events.map((e) => e.t)).toEqual(['hello']);
  });

  it('reports a stray non-JSON line as a violation and ends the scan', async () => {
    // A parser that skips garbage is a parser that will one day skip a real
    // message: after a dyld warning the stream is no longer the stream the
    // contract describes.
    const script = fakeScanner(
      'stray',
      `process.stdout.write('${HELLO}\\n');
       process.stdout.write('dyld[9]: symbol not found\\n');
       setInterval(() => {}, 1000);`,
    );
    const { scan } = runScript(script);
    const events = await collect(scan.events);
    const outcome = await scan.done;
    expect(events.some((e) => e.t === 'violation')).toBe(true);
    expect(outcome.violationCount).toBeGreaterThan(0);
    expect(outcome.violation?.reason).toContain('not JSON');
    expect(outcome.cancelled).toBe(true);
  }, 15_000);

  it('carries on past a violation when asked to', async () => {
    const script = fakeScanner(
      'lenient',
      `process.stdout.write('${HELLO}\\n');
       process.stdout.write('not json at all\\n');
       process.stdout.write('{"v":1,"t":"cancelled","entries":7,"elapsedMs":3}\\n');
       process.exit(0);`,
    );
    const { scan } = runScript(script, { abortOnViolation: false });
    const events = await collect(scan.events);
    const outcome = await scan.done;
    expect(events.map((e) => e.t)).toEqual(['hello', 'violation', 'cancelled']);
    expect(outcome.cancelled).toBe(false);
  });

  it('refuses a REAL future scanner, whose every line carries the new v', async () => {
    // ⚠️ THIS USED TO SEND `{"v":1,…,"protocolVersion":9}`, WHICH NO SCANNER CAN
    // EVER PRODUCE. Every line carries `v`, so a scanner speaking protocol 2
    // sends `v:2` on its hello as well — and the parser refused on `v` before it
    // ever looked at `t`, turning the hello into a generic violation and
    // throwing the version number away. The impossible pairing in this test is
    // what let that through: it exercised a path a real mismatch never takes.
    const script = fakeScanner(
      'future',
      `process.stdout.write('{"v":2,"t":"hello","protocolVersion":2,"binary":"/fake","pid":1,"capabilities":{"cloneMapping":false,"fullDiskAccess":"unknown"}}\\n');
       setInterval(() => {}, 1000);`,
    );
    const { scan } = runScript(script);
    const events = await collect(scan.events);
    const outcome = await scan.done;
    // The packaging-regression detector fires, with the real version in hand.
    expect(events[0]?.t).toBe('hello');
    expect(outcome.sawHello).toBe(true);
    expect(outcome.refusedProtocolVersion).toBe(2);
    expect(outcome.cancelled).toBe(true);
  }, 15_000);

  it('gives no such exemption to any other message from a future scanner', async () => {
    // The hello exemption is exactly one message wide. A v:2 scanner whose
    // first line is anything else is a violation, as before.
    const script = fakeScanner(
      'future-noisy',
      `process.stdout.write('{"v":2,"t":"progress","entries":1,"dirs":1,"bytes":1,"denied":0,"elapsedMs":1}\\n');
       setInterval(() => {}, 1000);`,
    );
    const { scan } = runScript(script);
    const events = await collect(scan.events);
    const outcome = await scan.done;
    expect(events[0]?.t).toBe('violation');
    expect(outcome.refusedProtocolVersion).toBeUndefined();
    expect(outcome.cancelled).toBe(true);
  }, 15_000);

  it('reports a binary that never says hello, which is the packaging regression', async () => {
    const script = fakeScanner('silent', 'process.exit(0);');
    const { scan } = runScript(script);
    await collect(scan.events);
    const outcome = await scan.done;
    expect(outcome.sawHello).toBe(false);
    expect(outcome.code).toBe(0);
  });

  it('cancels with SIGTERM and lets the child write its cancelled line first', async () => {
    // Cancellation is bounded by one batch, not by the size of the volume, and
    // the writer unlinks its partial file — so a cancelled scan is expected to
    // say so and exit 130.
    const script = fakeScanner(
      'cancellable',
      `process.on('SIGTERM', () => { process.stdout.write('{"v":1,"t":"cancelled","entries":900,"elapsedMs":12}\\n'); process.exit(130); });
       process.stdout.write('${HELLO}\\n');
       setInterval(() => {}, 1000);`,
    );
    const { scan } = runScript(script);
    const seen: ParsedLine[] = [];
    const pump = (async () => {
      for await (const event of scan.events) {
        seen.push(event);
        if (event.t === 'hello') void scan.cancel();
      }
    })();

    const outcome = await scan.done;
    await pump;
    expect(outcome.cancelled).toBe(true);
    expect(outcome.code).toBe(130);
    expect(seen.map((e) => e.t)).toEqual(['hello', 'cancelled']);
  }, 15_000);

  it('escalates to SIGKILL when a child ignores SIGTERM', async () => {
    const script = fakeScanner(
      'stubborn',
      `process.on('SIGTERM', () => {});
       process.stdout.write('${HELLO}\\n');
       setInterval(() => {}, 1000);`,
    );
    const { scan } = runScript(script, { stopGraceMs: 250 });
    // ⚠️ WAIT FOR `hello` BEFORE CANCELLING. A SIGTERM sent in the first few
    // milliseconds arrives before node has finished loading the script, so the
    // DEFAULT disposition kills it and the handler never runs — the test would
    // pass for the wrong reason, or fail for one. Real cancellation always
    // follows a scan that has started, and `hello` is emitted before the
    // scanner touches the filesystem.
    for await (const event of scan.events) {
      if (event.t === 'hello') break;
    }
    await scan.cancel();
    const outcome = await scan.done;
    expect(outcome.cancelled).toBe(true);
    expect(outcome.signal).toBe('SIGKILL');
  }, 15_000);

  it('never rejects when the binary does not exist', async () => {
    const run = startScan({ kind: 'scan', path: '/x' }, { binary: join(dir, 'not-here-at-all'), env: process.env });
    const outcome = await run.done;
    expect(outcome.code).toBeNull();
    expect(outcome.done).toBeUndefined();
    expect(outcome.sawHello).toBe(false);
  });

  it('untracks the pid only once the child has actually gone', async () => {
    const before = liveChildCount();
    const script = fakeScanner('quick', `process.stdout.write('${HELLO}\\n'); process.exit(0);`);
    const { scan } = runScript(script);
    expect(liveChildCount()).toBe(before + 1);
    await collect(scan.events);
    await scan.done;
    expect(liveChildCount()).toBe(before);
  });

  it('is safe to cancel after the child has already exited', async () => {
    const script = fakeScanner('gone', 'process.exit(0);');
    const { scan } = runScript(script);
    await scan.done;
    await expect(scan.cancel()).resolves.toBeUndefined();
  });
});
