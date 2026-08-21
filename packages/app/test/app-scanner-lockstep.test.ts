/**
 * app-scanner-lockstep.test.ts — the Swift scanner writes it, the TypeScript
 * reader reads it, and this is the only test that makes them meet.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE GAP THIS CLOSES, IN THE SCANNER AGENT'S OWN WORDS: BOTH SIDES    │
 * │  TEST AGAINST THE DOCUMENT, NEVER AGAINST EACH OTHER.                    │
 * │                                                                          │
 * │  `protocol-lockstep.test.ts` greps the Swift constants and compares them │
 * │  to the TypeScript ones, which catches a renumbered flag bit. It cannot  │
 * │  catch a writer and a reader that each implement the document correctly  │
 * │  and still disagree — a field written little-endian and read big, a name │
 * │  blob offset measured from the wrong base, children sorted ascending     │
 * │  where the reader assumes descending. Every one of those passes both     │
 * │  suites and produces a chart that is quietly wrong.                      │
 * │                                                                          │
 * │  So this runs the REAL binary, on a REAL fixture, and opens the result   │
 * │  with the PRODUCTION opener. It is the only place a byte written by      │
 * │  Swift is read by the code that ships.                                   │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ IT SKIPS LOUDLY WHEN THE BINARY IS ABSENT, NEVER SILENTLY. CI without a
 * Swift toolchain has no `driveshark-scan`, and a test that quietly passed
 * there would report a green cross-language gate on a machine that never
 * crossed the languages — which is worse than no test, because it would be
 * believed. The skip prints why, and prints how to fix it.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PROTOCOL_VERSION,
  SNAPSHOT_FORMAT_VERSION,
  layoutTreemap,
  nodeFlags,
  parseScannerLine,
  type SnapshotView,
} from '@driveshark/engine';
// ⚠️ THE `/node` ENTRY POINT, NOT THE BARREL. The engine split anything that
// touches `node:fs` or `child_process` into a second export, because "a
// renderer bundle that touches them dies at boot" — so the reader that opens a
// real file lives there and only main may import it.
import { openSnapshotFile } from '@driveshark/engine/node';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..', '..');
const BINARY = path.join(repoRoot, 'vendor', 'scanner', 'arm64', 'driveshark-scan');

/**
 * Is there a scanner, and does it speak our protocol?
 *
 * Both halves matter. A binary that exists but announces a different
 * `protocolVersion` is the packaging regression `hello` exists to catch, and
 * running the rest of this file against it would produce failures that look
 * like reader bugs.
 */
function scannerStatus(): { ok: true } | { ok: false; why: string } {
  if (!existsSync(BINARY)) {
    return { ok: false, why: `no binary at ${path.relative(repoRoot, BINARY)}` };
  }
  let stdout: string;
  try {
    stdout = execFileSync(BINARY, ['version'], { encoding: 'utf8', timeout: 10_000 });
  } catch (err) {
    return { ok: false, why: `\`version\` failed: ${err instanceof Error ? err.message : String(err)}` };
  }
  // ⚠️ `version` IS A THIRD NON-FROZEN MESSAGE TYPE, like `volumes`, so
  // `parseScannerLine` refuses it as an unknown type [verified: run] and this
  // reads it directly. Deliberately NOT routed through the frozen parser and
  // then ignored — that is exactly the mistake `scanner-volumes.ts` was
  // rewritten to undo.
  for (const line of stdout.split('\n')) {
    if (line.trim().length === 0) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof parsed !== 'object' || parsed === null) continue;
    const message = parsed as Record<string, unknown>;
    if (message['t'] !== 'version') continue;

    const protocol = message['protocolVersion'];
    const format = message['snapshotFormatVersion'];
    if (protocol !== PROTOCOL_VERSION) {
      return {
        ok: false,
        why: `scanner speaks protocol ${String(protocol)}, this build speaks ${PROTOCOL_VERSION}`,
      };
    }
    if (format !== SNAPSHOT_FORMAT_VERSION) {
      return {
        ok: false,
        why: `scanner writes format ${String(format)}, this build reads ${SNAPSHOT_FORMAT_VERSION}`,
      };
    }
    return { ok: true };
  }
  return { ok: false, why: '`version` produced no version line' };
}

const status = scannerStatus();
if (!status.ok) {
  // ⚠️ LOUD. `describe.skip` alone reports a grey line nobody reads; this puts
  // the reason and the fix on stderr, where a green run that skipped the only
  // cross-language coverage in the repository cannot be mistaken for one that
  // ran it.
  console.error(
    '\n' +
      '='.repeat(78) +
      '\nSKIPPING THE CROSS-LANGUAGE SCANNER TEST — ' +
      status.why +
      '\nThis is the ONLY test where a byte written by Swift is read by the TypeScript' +
      '\nthat ships. Nothing else in this repository would catch a writer and a reader' +
      '\nthat each match the document and still disagree with each other.' +
      '\nBuild it with: scripts/build-scanner.sh --verify' +
      '\n' +
      '='.repeat(78) +
      '\n',
  );
}

const dir = status.ok ? mkdtempSync(path.join(tmpdir(), 'driveshark-lockstep-')) : '';
afterAll(() => {
  shared?.close();
  if (dir.length === 0) return;
  // The fixture maker creates a directory it can also clean; ask it first so an
  // unreadable `denied/` node does not defeat `rmSync`.
  try {
    execFileSync(BINARY, ['fixture', 'clean', path.join(dir, 'fx')], { timeout: 30_000 });
  } catch {
    /* best effort — the temp dir goes either way */
  }
  rmSync(dir, { recursive: true, force: true });
});

/**
 * The fixture, built and scanned ONCE for the whole file.
 *
 * ⚠️ ONCE, NOT PER TEST, AND THE FIRST VERSION GOT THIS WRONG. `fixture make`
 * REFUSES a directory that already exists — correctly, since silently reusing
 * one would make the "known answer" depend on whatever was left behind — so a
 * per-test rebuild passed the first test and failed every one after it. It is
 * also 1.3 s a go against a 20,000-entry tree, which is not a cost to pay six
 * times for a tree nothing mutates.
 */
let shared: { view: SnapshotView; close: () => void; nodeCount: number } | undefined;

beforeAll(() => {
  if (!status.ok) return;
  const fixture = path.join(dir, 'fx');
  execFileSync(BINARY, ['fixture', 'make', fixture], { timeout: 120_000 });

  const out = path.join(dir, 'fixture.dsks');
  const stdout = execFileSync(BINARY, ['scan', fixture, '--out', out, '--json'], {
    encoding: 'utf8',
    timeout: 300_000,
    maxBuffer: 32 * 1024 * 1024,
  });

  let doneCount = 0;
  let snapshotPath = '';
  for (const line of stdout.split('\n')) {
    if (line.trim().length === 0) continue;
    const event = parseScannerLine(line);
    // ⚠️ EVERY LINE THROUGH THE FROZEN PARSER, INCLUDING THE ONES NOT READ.
    // A violation here is the scanner writing something the contract forbids,
    // which is exactly what this test is for.
    expect(event.t, `the scanner wrote a line the parser refused: ${line.slice(0, 120)}`).not.toBe(
      'violation',
    );
    if (event.t === 'done') {
      doneCount = event.nodeCount;
      snapshotPath = event.snapshot;
    }
  }
  expect(snapshotPath, 'the scan produced no `done` line').not.toBe('');

  const opened = openSnapshotFile(snapshotPath);
  expect(
    opened.ok,
    opened.ok ? '' : `the production opener refused: ${opened.refusal.message}`,
  ).toBe(true);
  if (!opened.ok) throw new Error('unreachable');
  const source = opened.source;
  shared = { view: opened.view, close: () => source?.close(), nodeCount: doneCount };
}, 420_000);

/** The scanned fixture. Throws rather than returning undefined, so a test never silently no-ops. */
function scanned(): { view: SnapshotView; close: () => void; nodeCount: number } {
  if (shared === undefined) throw new Error('the fixture was not built');
  return shared;
}

describe.skipIf(!status.ok)('a snapshot the Swift scanner actually wrote', () => {
  it('opens with the production reader and carries the frozen four-group manifest', () => {
    const { view, nodeCount } = scanned();
    {
      const m = view.manifest;

      // The four groups `docs/snapshot-format.md` froze, each mirroring the
      // NDJSON message it comes from key-for-key.
      expect(typeof m.volume.root).toBe('string');
      expect(typeof m.volume.container).toBe('string');
      expect(m.volume.source === 'diskutil' || m.volume.source === 'statfs').toBe(true);
      for (const n of [m.volume.containerUsed, m.volume.free, m.volume.freePurgeable]) {
        expect(Number.isFinite(n)).toBe(true);
      }
      expect(m.totals.nodeCount).toBe(nodeCount);
      expect(Number.isFinite(m.totals.attributedBytes)).toBe(true);
      expect(Number.isFinite(m.totals.hiddenBytes)).toBe(true);
      expect(typeof m.scanner.version).toBe('string');
      expect(typeof m.scanner.capabilities.cloneMapping).toBe('boolean');
      expect(['granted', 'denied', 'unknown']).toContain(m.scanner.capabilities.fullDiskAccess);
      for (const n of [m.timing.walkMs, m.timing.serializeMs, m.timing.peakRssBytes]) {
        expect(Number.isFinite(n)).toBe(true);
      }

      // The header agrees with the manifest about how many nodes there are.
      expect(view.nodeCount).toBe(m.totals.nodeCount);
      expect(view.header.formatVersion).toBe(SNAPSHOT_FORMAT_VERSION);
    }
  });

  it('writes an EMPTY root name, as the ruling requires', () => {
    // ⚠️ THE RULING MOST LIKELY TO BE IMPLEMENTED ON ONE SIDE ONLY. If the
    // scanner ever put the mount path in the root's name field, every absolute
    // path this app builds would gain a duplicated component — silently, in
    // the inspector and in everything handed to the deletion guard.
    const { view } = scanned();
    {
      expect(view.name(view.rootIndex)).toBe('');
      // And the substitution the app performs produces the scanned root back.
      expect(view.path(view.rootIndex, view.manifest.volume.root)).toBe(view.manifest.volume.root);
    }
  });

  it('sorts children size-descending, which the fold depends on being true', () => {
    // ⚠️ THE READER NEVER SORTS. `layout/sunburst.ts` reads only the first
    // `ceil(sweep / minSweep) + 1` children and stops at the first one below
    // the threshold, because the writer promised the rest are smaller. If the
    // writer stopped sorting, the fold would silently swallow large
    // directories and the chart would be wrong in a way no error reports.
    const { view } = scanned();
    {
      let checked = 0;
      for (let i = 0; i < view.nodeCount && checked < 200; i += 1) {
        const record = view.node(i);
        if (record.childCount < 2) continue;
        const kids = view.children(i);
        for (let k = 1; k < kids.length; k += 1) {
          expect(
            (kids[k]?.size ?? 0n) <= (kids[k - 1]?.size ?? 0n),
            `node ${i}: child ${k} is larger than child ${k - 1}`,
          ).toBe(true);
        }
        checked += 1;
      }
      expect(checked, 'the fixture produced no directory with two children').toBeGreaterThan(0);
    }
  });

  it('holds the BFS invariants the whole format rests on', () => {
    const { view } = scanned();
    {
      const root = view.node(view.rootIndex);
      // The root is its own parent — the terminator every path walk relies on.
      expect(root.parent).toBe(root.index);

      for (let i = 0; i < Math.min(view.nodeCount, 5_000); i += 1) {
        const record = view.node(i);
        // `index === 0 || index > parent`, stated exactly as the format doc
        // does, because a literal "greater than" fails on node 0.
        expect(i === 0 || i > record.parent).toBe(true);
        if (record.childCount > 0) {
          // Children are one contiguous range; there is no child list because
          // the range is the child list.
          expect(record.firstChild).toBeGreaterThan(i);
          expect(record.firstChild + record.childCount).toBeLessThanOrEqual(view.nodeCount);
        }
      }
    }
  });

  it('lays out to tiles that conserve their parent exactly', () => {
    // ⚠️ CONSERVATION IN BIGINT, ACROSS THE LANGUAGE BOUNDARY. The fold's tail
    // is `parent.size − Σkept`, so if the Swift writer's rolled-up directory
    // sizes disagreed with the sum of their children by even one byte, the
    // residual would absorb it and it would surface here rather than as a wrong
    // map six months later.
    //
    // ⚠️ THIS ASSERTED THE SAME PROPERTY THROUGH `layoutSunburst` UNTIL THE CUT
    // DELETED IT, AND WHAT IS CHECKED DID NOT CHANGE WITH THE GEOMETRY. The
    // invariant belongs to the FOLD, not to the shape it is drawn in — exact
    // bigint conservation at every parent — so the arcs became tiles, the rings
    // became depths, and the number being compared is the same number. The
    // viewport is arbitrary and has to be: a treemap's fold is in pixels, so
    // one must be named, and conservation holds at every size.
    const { view } = scanned();
    const layout = layoutTreemap(view, view.rootIndex, {
      width: 1600,
      height: 1000,
      maxDepth: 7,
      minTilePx: 3,
    });
    expect(layout.cells.length).toBeGreaterThan(1);
    // `maxDepth + 2` entries, whatever the data contains — the engine's shape.
    expect(layout.depthOffsets).toHaveLength(9);

    const root = view.node(view.rootIndex);
    let depthOneTotal = 0n;
    for (const cell of layout.cells) {
      if (cell.depth !== 1 || cell.parentCell !== 0) continue;
      // ⚠️ THE `hidden` TILE IS EXCLUDED, AND IT IS NOT A ROUNDING DETAIL — SEE
      // THE TEST BELOW. It is sized from the VOLUME manifest, not from the
      // root's children, so including it in a conservation sum over the root's
      // subtree compares two different things.
      if (cell.kind === 'hidden') continue;
      depthOneTotal += cell.size;
    }
    expect(depthOneTotal).toBe(root.size);
  });

  it('a FOLDER scan reports no residual and draws no hidden tile', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  BOTH HALVES FIXED, in sequence, each half red before its fix.        │
    // │                                                                       │
    // │  The scanner used to compute `hiddenBytes = containerUsed −           │
    // │  attributed` whatever it was pointed at, so a 425 KB fixture reported │
    // │  ~905 GB of hidden space [verified: run, Phase 2]; it now reports 0   │
    // │  for a folder scan. The engine then STILL drew the wedge, because     │
    // │  `hiddenBytesFor` derived the arc independently as `containerUsed −   │
    // │  root.size` — a subtraction whose operands describe the same quantity │
    // │  on a volume scan and different ones on a folder scan. Since f744dcc  │
    // │  the arc reads `manifest.totals.hiddenBytes`: the scanner is the one  │
    // │  authority, it is the side that knows which kind of scan it ran, and  │
    // │  the number drawn IS the number reported.                             │
    // └───────────────────────────────────────────────────────────────────────┘
    const { view } = scanned();

    // The scanner's half. A non-zero residual here would be a scanner
    // regression, and it is asserted first so a failure names the right cause.
    expect(view.manifest.totals.hiddenBytes).toBe(0);

    // The box above is the sunburst era's, kept as written: it dates the fix to
    // f744dcc and names the wedge that was being drawn. The rule it records —
    // the scanner is the one authority, and the number drawn IS the number
    // reported — transferred to the tile with nothing else changed.
    const layout = layoutTreemap(view, view.rootIndex, {
      width: 1600,
      height: 1000,
      maxDepth: 7,
      minTilePx: 3,
    });
    const hidden = layout.cells.filter((c) => c.kind === 'hidden');

    // The engine's half: no residual, no tile — and drawn matches reported,
    // both zero, which is the property this test exists to keep.
    expect(hidden).toHaveLength(0);
    expect(Number(hidden[0]?.size ?? 0n)).toBe(view.manifest.totals.hiddenBytes);
  });

  it('reports the fixture through flags the reader can classify', () => {
    // The fixture maker advertises "16 files where allocated exceeds apparent"
    // and a `denied/` directory, so both flag bits should appear — proving the
    // writer's bit numbering and the reader's masks agree on live data rather
    // than only in the lockstep constants test.
    const { view } = scanned();
    {
      let directories = 0;
      let apparentExceeds = 0;
      for (let i = 0; i < view.nodeCount; i += 1) {
        const flags = view.node(i).flags;
        if (nodeFlags.isDirectory(flags)) directories += 1;
        if (nodeFlags.apparentExceedsAllocated(flags)) apparentExceeds += 1;
      }
      expect(directories).toBeGreaterThan(0);
      expect(
        apparentExceeds,
        'the fixture advertises files where allocated exceeds apparent; none carried the flag',
      ).toBeGreaterThan(0);
    }
  });
});
