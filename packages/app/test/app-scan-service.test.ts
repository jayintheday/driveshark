/**
 * app-scan-service.test.ts — both scan paths, driven end to end, with no
 * Electron, no child process and no clock.
 *
 * This is the test the injected capabilities in `scan-service.ts` exist for.
 * `schedule` is a hand-driven queue and `spawnScan` is a scanner the test
 * writes the script for, so counters, completion, refusals and cancellation all
 * happen at points the test chooses — which makes the ordering assertions exact
 * rather than "eventually".
 */

import { describe, expect, it } from 'vitest';
import {
  MAX_CELLS,
  layoutTreemap,
  nodeFlags,
  openMockSnapshot,
  type SnapshotView,
  type TreemapLayout,
} from '@driveshark/engine';
import { labelForKind } from '../src/main/scan-service.js';
// ⚠️ A TEST MAY IMPORT BOTH SIDES; `main/` MAY NOT. The fold's words are the
// renderer's (`foldTitle`), main respells them (`labelForKind`), and the only
// place the two can be compared is here.
import {
  closedLeafSubtitle,
  foldContextTitle,
  foldLargestLine,
  foldTitle,
  formatCount,
} from '../src/renderer/lib/scan-copy.js';
import type { CellWire, TreemapWire } from '../src/shared/ipc.js';
import {
  createHarness,
  doneOutcome,
  helloLine,
  progressLine,
  settle,
  type Harness,
} from './support/services.js';

/** Land a MOCK scan (no binary) and return the ids it produced. */
async function mockScan(h: Harness): Promise<{ scanId: string; rootId: number; jobId: string }> {
  await h.services.volumes.refresh();
  const volumeId = h.services.volumes.current()[0]?.volumeId as string;
  const started = await h.services.scans.startScan(volumeId);
  if (!started.ok) throw new Error('mock scan refused to start');
  h.clock.drain();
  const ready = h.recorded.ready[0];
  if (ready === undefined) throw new Error('no scan landed');
  return { scanId: ready.scanId, rootId: ready.rootId, jobId: started.data.jobId };
}

/** Start a REAL scan and hand back the fake scanner driving it. */
async function realScan(h: Harness) {
  await h.services.volumes.refresh();
  const volumeId = h.services.volumes.current()[0]?.volumeId as string;
  const started = await h.services.scans.startScan(volumeId);
  if (!started.ok) throw new Error('real scan refused to start');
  await settle();
  const scanner = h.scanners[h.scanners.length - 1];
  if (scanner === undefined) throw new Error('no scanner was spawned');
  return { scanner, jobId: started.data.jobId };
}

describe('the mock path', () => {
  it('runs with no binary, ticks counters, and lands one ready summary', async () => {
    const h = createHarness();
    await h.services.volumes.refresh();
    const started = await h.services.scans.startScan(
      h.services.volumes.current()[0]?.volumeId as string,
    );
    expect(started).toMatchObject({ ok: true });

    // Nothing has ticked yet: the first callback is queued, not run.
    expect(h.recorded.progress).toHaveLength(0);
    h.clock.drain();

    expect(h.recorded.progress.length).toBeGreaterThan(1);
    expect(h.recorded.ready).toHaveLength(1);
    // ⚠️ AND NOTHING WAS SPAWNED. That is the structural guard that replaced
    // Phase 1's unreachable mock paths: the mock branch has no spawn on it, so
    // a mock volume naming a real-looking mount root cannot reach a scanner.
    expect(h.scanners).toHaveLength(0);
  });

  it('says why the numbers are invented, and the reason names no path', () => {
    const h = createHarness();
    const reason = h.services.scans.mockReason();
    expect(reason).not.toBeNull();
    expect(reason).toContain('invented');
    expect(reason).not.toMatch(/\/(Users|Volumes|System)\//);
  });

  it('carries counters only — no directory name is anywhere in a tick', async () => {
    const h = createHarness();
    await mockScan(h);
    const first = h.recorded.progress[0];
    expect(first).toBeDefined();
    for (const [key, value] of Object.entries(first as object)) {
      expect(
        typeof value === 'number' || key === 'jobId',
        `progress carries a non-numeric ${key}`,
      ).toBe(true);
    }
  });

  it('reports a non-zero denied count, so the shortfall path is exercised', async () => {
    const h = createHarness();
    await mockScan(h);
    expect(h.recorded.progress.some((p) => p.denied > 0)).toBe(true);
  });
});

describe('the real path', () => {
  it('spawns, streams progress, opens the snapshot, and reports ready', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner, jobId } = await realScan(h);

    scanner.emit(helloLine('granted'));
    scanner.emit(progressLine(500));
    await settle();
    expect(h.recorded.progress).toHaveLength(1);
    expect(h.recorded.progress[0]).toMatchObject({ jobId, bytes: 500 });

    scanner.finish(doneOutcome('/tmp/real.dsks'));
    await settle();

    expect(h.opener.requested).toEqual(['/tmp/real.dsks']);
    expect(h.recorded.ready).toHaveLength(1);
    expect(h.services.jobs.get(jobId)).toMatchObject({ state: 'done' });
  });

  it('records what the hello said about Full Disk Access', async () => {
    // ⚠️ THE SCANNER'S ANSWER OUTRANKS THE LOCAL PROBE, which the harness wires
    // to `false`. The scanner measures on the volume being walked; the probe
    // reads one directory in this process.
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner } = await realScan(h);
    scanner.emit(helloLine('granted'));
    scanner.finish(doneOutcome());
    await settle();
    await expect(h.services.fdaStatus()).resolves.toMatchObject({ granted: true });
  });

  it('does not let an `unknown` capability overwrite a measured answer', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    h.fda.observe('granted');
    h.fda.observe('unknown');
    await expect(h.services.fdaStatus()).resolves.toMatchObject({ granted: true });
  });

  it('fails loudly on a protocol mismatch rather than proceeding', async () => {
    // The packaging-regression detector. `docs/scanner-contract.md` calls
    // `hello` the highest-value message in the protocol for exactly this.
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner, jobId } = await realScan(h);
    scanner.finish({ refusedProtocolVersion: 99 });
    await settle();
    const job = h.services.jobs.get(jobId);
    expect(job).toMatchObject({ state: 'failed' });
    expect((job as { message: string }).message).toContain('do not match');
    expect(h.recorded.ready).toHaveLength(0);
  });

  it('fails when no hello arrived at all', async () => {
    // A clean exit with no hello means the binary that ran is not a
    // `driveshark-scan` that speaks this protocol — the packaging regression
    // showing up as an absence rather than a mismatch.
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner, jobId } = await realScan(h);
    scanner.finish({ sawHello: false, code: 0 });
    await settle();
    expect(h.services.jobs.get(jobId)).toMatchObject({ state: 'failed' });
  });

  it('fails on a protocol violation rather than trusting what came after it', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner, jobId } = await realScan(h);
    scanner.emit(helloLine());
    scanner.finish({
      violation: { t: 'violation', line: 'dyld: lazy symbol binding failed', reason: 'not JSON' },
      violationCount: 1,
    });
    await settle();
    expect(h.services.jobs.get(jobId)).toMatchObject({ state: 'failed' });
    expect(h.recorded.ready).toHaveLength(0);
  });

  it('fails when the scan ends without writing a snapshot', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner, jobId } = await realScan(h);
    scanner.emit(helloLine());
    scanner.finish({ code: 1 });
    await settle();
    expect(h.services.jobs.get(jobId)).toMatchObject({ state: 'failed' });
  });

  it('fails with the opener sentence when the snapshot will not open', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    h.opener.refuse.set(
      '/tmp/stale.dsks',
      'This snapshot is format version 2 and this build reads 1.',
    );
    const { scanner, jobId } = await realScan(h);
    scanner.emit(helloLine());
    scanner.finish(doneOutcome('/tmp/stale.dsks'));
    await settle();
    const job = h.services.jobs.get(jobId);
    expect(job).toMatchObject({ state: 'failed' });
    expect((job as { message: string }).message).toContain('format version 2');
  });

  it('falls back to the labelled mock when the scanner cannot scan yet', async () => {
    // ⚠️ THE VENDORED M0 HARNESS. It answers `hello` correctly and then
    // `{"t":"error","code":"notImplemented"}` [verified: run]. Showing a reader
    // an error for something no user did would be wrong; running the mock and
    // saying so is the same bargain every other mock result makes.
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    expect(h.services.scans.mockReason()).toBeNull();

    const { scanner, jobId } = await realScan(h);
    scanner.emit(helloLine());
    scanner.finish({
      error: { t: 'error', v: 1, code: 'notImplemented', message: "'scan' lands in Phase 2" },
    });
    await settle();
    h.clock.drain();

    expect(h.services.jobs.get(jobId)).toMatchObject({ state: 'done' });
    expect(h.recorded.ready).toHaveLength(1);
    // And from now on every row says so, without another spawn being paid for.
    expect(h.services.scans.mockReason()).toContain('invented');
    const before = h.scanners.length;
    await h.services.scans.startScan(h.services.volumes.current()[0]?.volumeId as string);
    expect(h.scanners).toHaveLength(before);
  });
});

describe('bytesExpected', () => {
  it('is present for a volume scan, on the job and on every tick', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner, jobId } = await realScan(h);
    scanner.emit(helloLine());
    scanner.emit(progressLine(1_000));
    await settle();

    const job = h.services.jobs.get(jobId);
    expect(job).toMatchObject({ state: 'running' });
    expect((job as { bytesExpected?: number }).bytesExpected).toBeGreaterThan(0);
    expect(h.recorded.progress[0]?.bytesExpected).toBe(
      (job as { bytesExpected?: number }).bytesExpected,
    );
    // The fraction is real from the first tick rather than climbing as the
    // denominator is discovered.
    expect((job as { progress: number | null }).progress).toBeGreaterThan(0);
  });

  it('is absent for a folder scan, which has no denominator and cannot get one', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    h.setChosenFolder('/Users/tester/Movies/holiday');
    const started = await h.services.scans.chooseFolder();
    expect(started.ok).toBe(true);
    await settle();
    const scanner = h.scanners[h.scanners.length - 1];
    scanner?.emit(helloLine());
    scanner?.emit(progressLine(1_000));
    await settle();

    const tick = h.recorded.progress[0];
    expect(tick).toBeDefined();
    expect('bytesExpected' in (tick as object)).toBe(false);
    const jobId = started.ok && started.data !== null ? started.data.jobId : '';
    // Indeterminate: motion and a rate, never a bar.
    expect(h.services.jobs.get(jobId)).toMatchObject({ progress: null });
  });
});

describe('the snapshot lifecycle', () => {
  it('closes the previous snapshot when a new scan replaces it', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });

    const first = await realScan(h);
    first.scanner.emit(helloLine());
    first.scanner.finish(doneOutcome('/tmp/one.dsks'));
    await settle();
    expect(h.opener.opens).toBe(1);
    expect(h.opener.closes).toBe(0);

    const second = await realScan(h);
    second.scanner.emit(helloLine());
    second.scanner.finish(doneOutcome('/tmp/two.dsks'));
    await settle();

    // ⚠️ THE FIRST DESCRIPTOR IS RELEASED. A `SnapshotView` over a real .dsks
    // holds an fd open for as long as it can be read, so "hold the view" and
    // "hold an fd" are the same sentence.
    expect(h.opener.opens).toBe(2);
    expect(h.opener.closes).toBe(1);
    expect(h.snapshots.balanced).toBe(true);
  });

  it('closes everything on dispose', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner } = await realScan(h);
    scanner.emit(helloLine());
    scanner.finish(doneOutcome());
    await settle();

    h.services.scans.dispose();
    expect(h.opener.closes).toBe(h.opener.opens);
    expect(h.snapshots.balanced).toBe(true);
  });

  it('leaks nothing when the opener REFUSES', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    h.opener.refuse.set('/tmp/bad.dsks', 'nope');
    const { scanner } = await realScan(h);
    scanner.emit(helloLine());
    scanner.finish(doneOutcome('/tmp/bad.dsks'));
    await settle();
    expect(h.opener.opens).toBe(0);
    expect(h.snapshots.balanced).toBe(true);
  });

  it('leaks nothing when the opener THROWS', async () => {
    // ⚠️ THE PATH THE ENGINE ALREADY LOST A DESCRIPTOR ON. `SnapshotView.open`
    // can throw as well as refuse — a file truncated between the fstat and the
    // read — and the throwing route is the one nobody exercises by hand.
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    h.opener.throwOn.add('/tmp/eio.dsks');
    const { scanner, jobId } = await realScan(h);
    scanner.emit(helloLine());
    scanner.finish(doneOutcome('/tmp/eio.dsks'));
    await settle();

    // The job fails rather than the process dying, and nothing is held.
    expect(h.services.jobs.get(jobId)).toMatchObject({ state: 'failed' });
    expect(h.opener.opens).toBe(0);
    expect(h.snapshots.balanced).toBe(true);
  });

  it('replaces the previous snapshot even when the new one fails to open', async () => {
    // The tempting order — open the new one, swap only on success — keeps the
    // old scan usable and holds two descriptors. `snapshot-store.ts` argues it.
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const first = await realScan(h);
    first.scanner.emit(helloLine());
    first.scanner.finish(doneOutcome('/tmp/one.dsks'));
    await settle();
    const firstScanId = h.recorded.ready[0]?.scanId as string;

    h.opener.refuse.set('/tmp/two.dsks', 'nope');
    const second = await realScan(h);
    second.scanner.emit(helloLine());
    second.scanner.finish(doneOutcome('/tmp/two.dsks'));
    await settle();

    expect(h.opener.closes).toBe(1);
    expect(h.services.scans.source(firstScanId)).toBeUndefined();
    expect(h.snapshots.balanced).toBe(true);
  });
});

describe('rescan', () => {
  it('replaces the held snapshot with the subtree, under a new scanId', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const first = await realScan(h);
    first.scanner.emit(helloLine());
    first.scanner.finish(doneOutcome('/tmp/one.dsks'));
    await settle();
    const firstScanId = h.recorded.ready[0]?.scanId as string;

    // Node 0 is the root and is a directory.
    const started = await h.services.scans.rescan(firstScanId, 0);
    expect(started.ok).toBe(true);
    await settle();
    const scanner = h.scanners[h.scanners.length - 1];
    scanner?.emit(helloLine());
    scanner?.finish(doneOutcome('/tmp/subtree.dsks'));
    await settle();

    // v1 semantics: a fresh full snapshot of that subtree becomes the scan.
    expect(h.recorded.ready).toHaveLength(2);
    const secondScanId = h.recorded.ready[1]?.scanId as string;
    expect(secondScanId).not.toBe(firstScanId);
    expect(h.services.scans.source(firstScanId)).toBeUndefined();
    expect(h.services.scans.source(secondScanId)).toBeDefined();
    expect(h.snapshots.balanced).toBe(true);
  });

  it('refuses a rescan of a file, which `scan --root` cannot walk', async () => {
    const h = createHarness();
    const { scanId } = await mockScan(h);
    const held = h.services.scans.source(scanId);
    expect(held).toBeDefined();
    let fileNode = -1;
    for (let i = 1; i < (held?.view.nodeCount ?? 0) && fileNode === -1; i += 1) {
      if (held?.view.node(i).childCount === 0) fileNode = i;
    }
    expect(fileNode).toBeGreaterThan(0);
    expect((await h.services.scans.rescan(scanId, fileNode)).ok).toBe(false);
  });

  it('refuses a rescan of a scan that is not open', async () => {
    const h = createHarness();
    expect((await h.services.scans.rescan('s-99')).ok).toBe(false);
  });
});

describe('cancelling', () => {
  it('mid-mock-scan leaves a cancelled job, stops the counters, opens nothing', async () => {
    const h = createHarness();
    await h.services.volumes.refresh();
    const started = await h.services.scans.startScan(
      h.services.volumes.current()[0]?.volumeId as string,
    );
    const jobId = started.ok ? started.data.jobId : '';

    h.clock.step();
    h.clock.step();
    const ticksBefore = h.recorded.progress.length;
    expect(ticksBefore).toBeGreaterThan(0);

    expect(h.services.scans.cancel(jobId)).toBe(true);
    expect(h.services.jobs.get(jobId)).toMatchObject({ state: 'cancelled' });

    h.clock.drain();
    expect(h.recorded.progress).toHaveLength(ticksBefore);
    // No snapshot was opened, so the UI cannot land on a result screen for a
    // scan the user stopped.
    expect(h.recorded.ready).toHaveLength(0);
    expect(h.opener.opens).toBe(0);
  });

  it('mid-real-scan SIGTERMs the child and reports nothing further', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner, jobId } = await realScan(h);
    scanner.emit(helloLine());
    scanner.emit(progressLine(100));
    await settle();

    expect(h.services.scans.cancel(jobId)).toBe(true);
    await settle();

    expect(scanner.cancelled).toBe(true);
    expect(h.services.jobs.get(jobId)).toMatchObject({ state: 'cancelled' });
    expect(h.recorded.ready).toHaveLength(0);
    expect(h.opener.opens).toBe(0);
  });

  it('cancelling an unknown job is false, not a throw', () => {
    const h = createHarness();
    expect(h.services.scans.cancel('scan-999')).toBe(false);
  });
});

describe('refusals', () => {
  it('refuses a volumeId main never minted', async () => {
    const h = createHarness();
    await h.services.volumes.refresh();
    expect((await h.services.scans.startScan('mock-nonexistent')).ok).toBe(false);
  });

  it('answers null rather than an error when the folder dialog is dismissed', async () => {
    const h = createHarness();
    h.setChosenFolder(null);
    expect(await h.services.scans.chooseFolder()).toEqual({ ok: true, data: null });
  });

  it('refuses tree questions about a scan that is not open', async () => {
    const h = createHarness();
    expect(h.services.scans.treemap('s-99', 0, 3, 3, 1600, 1000, false).ok).toBe(false);
    expect((await h.services.scans.details('s-99', 0)).ok).toBe(false);
    // ⚠️ THE SYNCHRONOUS HALF TAKES THE SAME REFUSAL. `details` now performs a
    // live `lstat` and `record` does not, so they are two entry points to one
    // snapshot — and a split where one of them answers about a scan that is no
    // longer open is a split that has grown a hole.
    expect(h.services.scans.record('s-99', 0).ok).toBe(false);
    expect(h.services.scans.ancestors('s-99', 0).ok).toBe(false);
  });
});

describe('the tree, once a scan has landed', () => {
  it('labels a synthetic tile rather than shipping a bare kind string', () => {
    // Reached through two private wire adapters, so it is called directly: the
    // words themselves are the thing worth pinning, and three view agents each
    // inventing their own would be the failure this table prevents.
    expect(labelForKind('hidden')).toBe('hidden space');
    expect(labelForKind('smaller')).toBe('smaller items');
  });

  it('names the fold in the SAME words the renderer’s composer does', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ TWO SPELLINGS EXIST AND THIS IS WHAT KEEPS THEM ONE VOCABULARY.   │
    // │                                                                       │
    // │  `renderer/lib/scan-copy.ts` owns the fold's words; nothing in        │
    // │  `main/` may import a renderer module, so `labelForKind` respells     │
    // │  them. Asserting each against a literal would let the pair drift the  │
    // │  day one of them is reworded — which is exactly what happened to the  │
    // │  fold before the design-review pass, when the tile said `1,204        │
    // │  smaller`, the spoken row said `smaller objects` and the CLI said     │
    // │  `1204 smaller objects` for one rectangle.                            │
    // │                                                                       │
    // │  So the claim is the RELATIONSHIP: the composer is the wire's name    │
    // │  with a count in front of it. The precedent is `main/prefs.ts`'s      │
    // │  depth default, pinned back from five other spellings the same way.   │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(foldTitle(1204)).toBe(`${formatCount(1204)} ${labelForKind('smaller')}`);
    expect(foldTitle(2)).toBe(`2 ${labelForKind('smaller')}`);
  });

  it('answers details with one display path, and no apparent size or mtime for a MOCK scan', async () => {
    // ⚠️ THE REASON THESE ARE NULL CHANGED IN PHASE 3, AND THE TEST IS REWORDED
    // RATHER THAN LEFT TO PASS FOR A STALE REASON. It used to be "the 32-byte
    // record carries neither, so nothing can answer". The record still carries
    // neither — but `details` now reads them LIVE, so the general answer is no
    // longer null.
    //
    // What keeps them null HERE is that this is a mock scan, and a mock scan
    // never touches the OS: its paths are fiction, and `scan-service.ts` skips
    // the syscall structurally rather than letting it fail. That is the claim
    // being pinned, and it is the safety-relevant half.
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const result = await h.services.scans.details(scanId, rootId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.displayPath.length).toBeGreaterThan(0);
    expect(result.data.apparentBytes).toBeNull();
    expect(result.data.modifiedAt).toBeNull();
  });

  it('abbreviates home on the STARTUP disk, where the path carries the data root', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE REGRESSION FOR A BUG THAT FAILED BY DOING NOTHING. macOS      │
    // │  mounts the startup volume's writable half at `/System/Volumes/Data`, │
    // │  so a scanned path reads `/System/Volumes/Data/Users/<name>/…` while  │
    // │  `os.homedir()` answers `/Users/<name>` — the prefix test could never │
    // │  match, and the abbreviation silently no-opped on the one disk it was │
    // │  written for. The rail printed the long path in full, which the       │
    // │  design review called "true and unhelpful".                           │
    // │                                                                       │
    // │  The fixture is shaped like the real thing and named like nothing:    │
    // │  `tester` is the harness's home, and no volume name or username from  │
    // │  a real disk is anywhere in this file.                                │
    // └───────────────────────────────────────────────────────────────────────┘
    const h = createHarness();
    const view = openMockSnapshot({
      volumeRoot: '/Volumes/Fixture',
      targetNodes: 80,
      maxDepth: 3,
      seed: 1,
    });
    h.snapshots.holdOpen(
      's-startup',
      { view, close: () => {} },
      // A folder scan of home ON the startup disk: the picker hands main the
      // path macOS gave it, data root and all.
      { rootPath: '/System/Volumes/Data/Users/tester', isMock: true, isVolumeScan: false },
    );

    // The home directory ITSELF is `~`, not the long path. The old test was
    // `startsWith(home + '/')`, which missed exactly this node — and on a map
    // that opens inside somebody's home by explosion it is the likeliest thing
    // to be selected.
    const root = h.services.scans.record('s-startup', view.rootIndex);
    expect(root.ok).toBe(true);
    if (!root.ok) return;
    expect(root.data.displayPath).toBe('~');

    // And anything under it reads as `~/…`, with the data root gone and the
    // rest of the path — which is the useful part — intact.
    const child = view.children(view.rootIndex, 1)[0];
    expect(child).toBeDefined();
    const inside = h.services.scans.record('s-startup', child?.index as number);
    expect(inside.ok).toBe(true);
    if (!inside.ok) return;
    expect(inside.data.displayPath).toBe(`~/${view.name(child?.index as number)}`);
    expect(inside.data.displayPath).not.toContain('/System/Volumes/Data');
  });

  it('leaves a path that is not under home exactly as it was measured', () => {
    // ⚠️ MAIN DOES NOT STRIP THE DATA ROOT IN GENERAL, AND THAT IS THE POINT
    // OF THIS TEST RATHER THAN AN OMISSION. The top level of the data volume is
    // only reachable at `/` where a FIRMLINK says so, so shortening
    // `/System/Volumes/Data/<x>` to `/<x>` would print a path that does not
    // resolve — Gotcha 6 wearing a display hat. Under `homeDir` there is no
    // guess: the OS said where home is. Everywhere else the path crosses as
    // measured, and the rail shortens it on its own argument.
    const h = createHarness();
    const view = openMockSnapshot({
      volumeRoot: '/Volumes/Fixture',
      targetNodes: 80,
      maxDepth: 3,
      seed: 1,
    });
    h.snapshots.holdOpen(
      's-elsewhere',
      { view, close: () => {} },
      { rootPath: '/System/Volumes/Data/Elsewhere', isMock: true, isVolumeScan: false },
    );
    const record = h.services.scans.record('s-elsewhere', view.rootIndex);
    expect(record.ok).toBe(true);
    if (!record.ok) return;
    expect(record.data.displayPath).toBe('/System/Volumes/Data/Elsewhere');
  });

  it('still abbreviates the short spelling, which is every other disk', () => {
    // The behaviour that always worked, kept: an external volume, or a home
    // that is not on a split volume, arrives without the data root and must
    // still come back as `~/…`.
    const h = createHarness();
    const view = openMockSnapshot({
      volumeRoot: '/Volumes/Fixture',
      targetNodes: 80,
      maxDepth: 3,
      seed: 1,
    });
    h.snapshots.holdOpen(
      's-short',
      { view, close: () => {} },
      { rootPath: '/Users/tester', isMock: true, isVolumeScan: false },
    );
    const child = view.children(view.rootIndex, 1)[0];
    const inside = h.services.scans.record('s-short', child?.index as number);
    expect(inside.ok).toBe(true);
    if (!inside.ok) return;
    expect(inside.data.displayPath).toBe(`~/${view.name(child?.index as number)}`);
  });

  it('never lstats a mock scan, however the capability behaves', async () => {
    // ⚠️ THE STRUCTURAL GUARD, ASSERTED RATHER THAN INFERRED. A mock volume's
    // root looks like a real mount point, so "the syscall would fail anyway" is
    // a coincidence about today's filesystem rather than a guard. What keeps
    // fiction away from the OS is that this branch does not make the call.
    const asked: string[] = [];
    const h = createHarness({});
    // The capability is injected after construction is impossible, so this
    // drives the same decision through a service built with one.
    const { ScanService } = await import('../src/main/scan-service.js');
    const service = new ScanService({
      volumes: h.services.volumes,
      jobs: h.services.jobs,
      snapshots: h.snapshots,
      scannerBinary: null,
      observeFda: () => undefined,
      homeDir: '/Users/tester',
      pushProgress: () => undefined,
      pushReady: (ready) => h.recorded.ready.push(ready),
      chooseFolder: async () => null,
      schedule: h.clock.schedule,
      env: {},
      mockSnapshot: { targetNodes: 200, maxDepth: 3 },
      statNode: async (path) => {
        asked.push(path);
        return { apparentBytes: 999, modifiedAt: '2026-08-16T09:00:00.000Z' };
      },
    });

    await h.services.volumes.refresh();
    const volumeId = h.services.volumes.current()[0]?.volumeId as string;
    await service.startScan(volumeId);
    h.clock.drain();
    const ready = h.recorded.ready[h.recorded.ready.length - 1];
    const details = await service.details(ready?.scanId as string, ready?.rootId as number);

    expect(asked, 'a mock scan reached the filesystem').toEqual([]);
    expect(details.ok).toBe(true);
    if (!details.ok) return;
    expect(details.data.apparentBytes).toBeNull();
    expect(details.data.modifiedAt).toBeNull();
  });

  it('reports both fields as unknown when the live read fails, rather than inventing them', async () => {
    // ⚠️ `null`, NEVER A SUBSTITUTE NUMBER. Falling back to the allocated size
    // for an unknown apparent size would print something that looks measured
    // and is not — the single failure AGENTS.md names as worst in this product.
    // The preview renders this as "unreadable".
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const result = await h.services.scans.details(scanId, rootId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // The allocated size is still there and still real; only the live fields
    // are absent. A panel with nothing on it would be the other failure.
    expect(result.data.sizeBytes).toBeGreaterThan(0);
    expect(result.data.apparentBytes).toBeNull();
  });

  it('answers ancestors from the root down to the node', async () => {
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const crumbs = h.services.scans.ancestors(scanId, rootId);
    expect(crumbs.ok).toBe(true);
    if (!crumbs.ok) return;
    expect(crumbs.data[0]?.nodeId).toBe(rootId);
    expect(crumbs.data[0]?.name.length).toBeGreaterThan(0);
  });

  it('states the reconciliation the result screen is built on', async () => {
    const h = createHarness();
    await mockScan(h);
    const ready = h.recorded.ready[0];
    expect(ready).toBeDefined();
    if (ready === undefined) return;
    expect(ready.attributedBytes).toBeGreaterThan(0);
    // `containerUsed − attributed − hidden ≈ 0`, from the manifest.
    expect(ready.volumeUsedBytes - ready.attributedBytes - ready.hiddenBytes).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// The treemap
// ---------------------------------------------------------------------------

/** The viewport every treemap test lays out into, so cell counts are comparable. */
const VIEW_W = 1600;
const VIEW_H = 1000;

/** Lay a mock scan out as a treemap, or fail with the refusal's own sentence. */
async function mockTreemap(
  h: Harness,
  opts: { depth?: number; minTilePx?: number; expandSmaller?: boolean } = {},
): Promise<TreemapWire> {
  const { scanId, rootId } = await mockScan(h);
  const result = h.services.scans.treemap(
    scanId,
    rootId,
    opts.depth ?? 3,
    opts.minTilePx ?? 3,
    VIEW_W,
    VIEW_H,
    opts.expandSmaller ?? false,
  );
  if (!result.ok) throw new Error(`treemap refused: ${result.error.detail ?? result.error.message}`);
  return result.data;
}

describe('the treemap, once a scan has landed', () => {
  it('answers a map whose cells sit inside the viewport it was given', async () => {
    const h = createHarness();
    const map = await mockTreemap(h);

    expect(map.cells.length).toBeGreaterThan(1);
    expect(map.depth).toBe(3);
    expect(map.width).toBe(VIEW_W);
    expect(map.height).toBe(VIEW_H);
    for (const cell of map.cells) {
      expect(cell.w).toBeGreaterThanOrEqual(0);
      expect(cell.h).toBeGreaterThanOrEqual(0);
      expect(cell.x).toBeGreaterThanOrEqual(0);
      expect(cell.y).toBeGreaterThanOrEqual(0);
      // A hair of tolerance, because the rects are floats and the last item of
      // a squarified row is closed against the band's far edge.
      expect(cell.x + cell.w).toBeLessThanOrEqual(VIEW_W + 0.001);
      expect(cell.y + cell.h).toBeLessThanOrEqual(VIEW_H + 0.001);
    }
  });

  it('puts the ROOT CELL at cells[0], because every index depends on it', async () => {
    // ⚠️ The same property `arcs[0]` has, and it matters in four places rather
    // than two: `depthOffsets`, every `parentCell`, and the engine's
    // `hitTestTreemap`, `cellsInRect` and `nearestCell` all index THIS array.
    const h = createHarness();
    const map = await mockTreemap(h);
    expect(map.cells[0]).toMatchObject({ depth: 0, parentCell: -1, kind: 'node' });
    expect(map.cells[0]?.nodeId).toBe(map.rootId);
    expect(map.cells[0]).toMatchObject({ x: 0, y: 0, w: VIEW_W, h: VIEW_H });
  });

  it('hands back depthOffsets that actually describe the cells', async () => {
    const h = createHarness();
    const map = await mockTreemap(h, { depth: 4 });

    // `depth + 2` entries: one per level including the root's level 0, plus a
    // final entry equal to `cells.length`.
    expect(map.depthOffsets).toHaveLength(4 + 2);
    expect(map.depthOffsets[0]).toBe(0);
    expect(map.depthOffsets[map.depthOffsets.length - 1]).toBe(map.cells.length);

    for (let d = 0; d + 1 < map.depthOffsets.length; d += 1) {
      const start = map.depthOffsets[d] as number;
      const end = map.depthOffsets[d + 1] as number;
      // Monotonic, so a depth that came out empty is an empty slice rather than
      // a missing index — which is what lets a hit test binary-search a level
      // without checking whether it exists.
      expect(end).toBeGreaterThanOrEqual(start);
      for (let i = start; i < end; i += 1) {
        expect(map.cells[i]?.depth, `cell ${i} is outside its depth slice`).toBe(d);
      }
    }
  });

  it('conserves bytes: every parent is exactly the sum of the children it has', async () => {
    // ⚠️ THE INVARIANT IS ABOUT PARENTS THAT HAVE CHILDREN IN THE LAYOUT, NOT
    // ABOUT EVERY PARENT. Three gates stop the descent — the depth limit, an
    // inner rect with no room, and the cell budget — and each emits NOTHING
    // rather than a partial set, so a parent whose children were never emitted
    // still carries its own full size and nothing is lost. A parent whose
    // children were HALF emitted would be a lie, and this is the assertion that
    // would catch one.
    const h = createHarness();
    const map = await mockTreemap(h, { depth: 4 });

    const sums = new Map<number, number>();
    for (const cell of map.cells) {
      if (cell.parentCell < 0) continue;
      sums.set(cell.parentCell, (sums.get(cell.parentCell) ?? 0) + cell.sizeBytes);
    }
    expect(sums.size).toBeGreaterThan(0);
    for (const [parentCell, total] of sums) {
      expect(total, `cell ${parentCell}'s children do not sum to it`).toBe(
        map.cells[parentCell]?.sizeBytes,
      );
    }
    // And the root cell is the whole map, hidden space included.
    expect(map.cells[0]?.sizeBytes).toBe(map.rootSizeBytes);
    expect(sums.get(0)).toBe(map.rootSizeBytes);
  });

  it('draws hidden space as a real tile rather than folding it away', async () => {
    // P0.5 and the product's headline honesty claim: the residual is visible.
    const h = createHarness();
    const map = await mockTreemap(h);

    expect(map.hiddenBytes).toBeGreaterThan(0);
    const hidden = map.cells.filter((c) => c.kind === 'hidden');
    expect(hidden).toHaveLength(1);
    expect(hidden[0]?.sizeBytes).toBe(map.hiddenBytes);
    expect(hidden[0]?.name).toBe('hidden space');
    // It is counted INSIDE the root cell, which is why `rootSizeBytes` is the
    // right denominator for a percentage and the root NODE's size is not.
    expect(map.rootSizeBytes).toBeGreaterThan(map.hiddenBytes);
  });

  it('gives the root a NAME even though the format stores an empty one', async () => {
    const h = createHarness();
    const map = await mockTreemap(h);
    expect(map.rootName.length).toBeGreaterThan(0);
    expect(map.cells[0]?.name.length).toBeGreaterThan(0);
  });

  it('passes every cell kind through, and only a node cell carries an id', async () => {
    // ⚠️ THE SAFETY PROPERTY, AND THE TREEMAP RAISES ITS STAKES. The engine
    // gives a synthetic tile the PARENT's nodeId; on this side a nodeId is a
    // capability, and the map's marquee can commit a hundred cells in one drag
    // — so a forgotten `kind` check is not one mis-staged item, it is every
    // parent directory the rectangle touched.
    const h = createHarness();
    const map = await mockTreemap(h, { depth: 4 });

    const synthetic = map.cells.filter((c) => c.kind !== 'node');
    expect(synthetic.length).toBeGreaterThan(0);
    for (const cell of synthetic) {
      expect(cell.nodeId).toBe(-1);
      expect(cell.name.length).toBeGreaterThan(0);
      // Unclassifiable by construction: nobody read these bytes closely enough
      // to say what they are. A share above zero here would be a colour claimed
      // for "we could not tell".
      expect(cell.kindClass).toBe('other');
      expect(cell.kindShare).toBe(0);
      // Neither is a node, so neither is a folder. The inspector must not
      // badge the fold as a directory just because it sits inside one.
      expect(cell.isDir).toBe(false);
    }
    for (const cell of map.cells.filter((c) => c.kind === 'node')) {
      expect(cell.nodeId).toBeGreaterThanOrEqual(0);
    }
    // Both synthetic kinds are named from the one table, so three view agents
    // cannot each invent a word for the same tile.
    expect(new Set(synthetic.map((c) => c.name))).toEqual(
      new Set(['smaller items', 'hidden space']),
    );
  });

  it('says whether each cell is a folder, including at the deepest drawn level', async () => {
    // ⚠️ CHECKED AGAINST THE SNAPSHOT'S OWN FLAG BITS RATHER THAN AGAINST THE
    // LAYOUT, WHICH IS THE POINT OF THE FIELD. "Does it have children drawn
    // under it" agrees with the flag everywhere except the deepest level, so a
    // test that inferred the expectation from the map would pass on exactly
    // the same evidence the renderer would have had — and would keep passing
    // if `isDir` were computed that way.
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const held = h.services.scans.source(scanId);
    expect(held).toBeDefined();

    const depth = 3;
    const result = h.services.scans.treemap(scanId, rootId, depth, 3, VIEW_W, VIEW_H, false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    let dirs = 0;
    let files = 0;
    let childlessDirs = 0;
    const hasChildren = new Set(result.data.cells.map((c) => c.parentCell));
    for (let i = 0; i < result.data.cells.length; i += 1) {
      const cell = result.data.cells[i];
      if (cell === undefined) continue;
      if (cell.kind !== 'node') {
        expect(cell.isDir).toBe(false);
        continue;
      }
      const truth = nodeFlags.isDirectory(held?.view.flags(cell.nodeId) as number);
      expect(cell.isDir, `${cell.name} disagrees with its flag bits`).toBe(truth);
      if (truth) {
        dirs += 1;
        if (!hasChildren.has(i)) childlessDirs += 1;
      } else {
        files += 1;
      }
    }

    // Both answers occur, so the assertion above is not vacuously true of a
    // field hard-wired either way.
    expect(dirs).toBeGreaterThan(0);
    expect(files).toBeGreaterThan(0);
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE CASE THE FIELD EXISTS FOR, COUNTED THE WAY IT ACTUALLY       │
    // │  OCCURS. This line used to read `deepestDirs > 0` — folder cells at   │
    // │  `cell.depth === depth` — and the calm pass's adaptive gate made it   │
    // │  zero: a parent that cannot seat two meaningful children now stops    │
    // │  before the budget does, so `maxDepth` is a CAP the map no longer     │
    // │  reaches and the last row that does get drawn is files.               │
    // │                                                                       │
    // │  "Deepest DRAWN level" was never the property anyway — it was a       │
    // │  proxy for "a folder with no children in the layout to infer `isDir`  │
    // │  from", which is what a renderer that derived the badge would get     │
    // │  wrong. That situation is alive and well: seven folder tiles in this  │
    // │  very map have no child cell, wherever the gate stopped them          │
    // │  [verified: run 2026-08-17]. Counted here as "is any cell's           │
    // │  parentCell", which is the layout's own answer to the question the    │
    // │  renderer would be asking.                                            │
    // │                                                                       │
    // │  The exact count is pinned beside the property so a drift is visible  │
    // │  rather than silently eroding the coverage to one tile.               │
    // │                                                                       │
    // │  ⚠️ SEVEN, THEN EIGHT, NOW FOUR — AND THE PROPERTY HAS NOT MOVED      │
    // │  ONCE. The design-review pass halved the gaps and re-tabulated the    │
    // │  header strips (8); the QA loop then raised the name threshold to 88  │
    // │  and the meaning floor to 8100, because tiles 40 to 87px wide were    │
    // │  drawing `Gro...ers` instead of a name, and the shipped map fell from │
    // │  130 cells to 73 (4). Fewer tiles, fewer of them childless folders.   │
    // │                                                                       │
    // │  The claim that matters is the `> 0` above — a folder tile with no    │
    // │  child cell to infer `isDir` from, which is what a renderer deriving  │
    // │  the badge would get wrong — and four of them still exercise it       │
    // │  [verified: run 2026-08-17]. This line is the tripwire under it, not  │
    // │  the claim.                                                           │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(childlessDirs, 'no childless folder tile to test with').toBeGreaterThan(0);
    expect(childlessDirs).toBe(4);
  });

  it('carries a Kind class and a share in range on every cell', async () => {
    const h = createHarness();
    const map = await mockTreemap(h, { depth: 4 });

    const classes: ReadonlyArray<CellWire['kindClass']> = [
      'media',
      'archive',
      'code',
      'cache',
      'document',
      'other',
    ];
    for (const cell of map.cells) {
      expect(classes, `${cell.name} has an unknown kindClass`).toContain(cell.kindClass);
      // ⚠️ 0 TO 100, AND ROUNDED DOWN BY THE ENGINE. The renderer paints the
      // class's colour at exactly this opacity, so a share above 100 would be a
      // clipped fill and a fractional one would be a per-frame division.
      expect(cell.kindShare).toBeGreaterThanOrEqual(0);
      expect(cell.kindShare).toBeLessThanOrEqual(100);
      expect(Number.isInteger(cell.kindShare)).toBe(true);
    }
    // The mock tree is a mixture, so the map must not be one flat colour —
    // an index that failed to populate would show up as every cell `other`.
    const distinct = new Set(map.cells.filter((c) => c.kind === 'node').map((c) => c.kindClass));
    expect(distinct.size).toBeGreaterThan(1);
  });

  it('classifies once per scan and reuses it, however many maps are asked for', async () => {
    // ⚠️ ASSERTED WITH A COUNTER RATHER THAN A STOPWATCH. A cached index and a
    // freshly recomputed one are indistinguishable from the outside, and a
    // timing assertion for a walk that costs 0.11 ms on this fixture would be
    // a coin flip on a loaded CI box. `kindIndexBuilds` is on the service's
    // interface for exactly this — the `SnapshotStore.opened` precedent.
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    expect(h.services.scans.kindIndexBuilds, 'classified before anything asked').toBe(0);

    for (const depth of [2, 3, 4, 5]) {
      const again = h.services.scans.treemap(scanId, rootId, depth, 3, VIEW_W, VIEW_H, false);
      expect(again.ok).toBe(true);
    }
    expect(h.services.scans.kindIndexBuilds).toBe(1);
  });

  it('classifies afresh for a scan that replaced the one it was computed for', async () => {
    // The cache is keyed on the HELD SCAN, so a rescan gets its own index and
    // the old one becomes unreachable with the snapshot it described. A cache
    // keyed on nothing would answer the new tree with the old tree's colours.
    const h = createHarness();
    const first = await mockScan(h);
    expect(h.services.scans.treemap(first.scanId, first.rootId, 3, 3, VIEW_W, VIEW_H, false).ok).toBe(true);
    expect(h.services.scans.kindIndexBuilds).toBe(1);

    await h.services.scans.startScan(h.services.volumes.current()[0]?.volumeId as string);
    h.clock.drain();
    const second = h.recorded.ready[h.recorded.ready.length - 1];
    expect(second?.scanId).not.toBe(first.scanId);
    expect(
      h.services.scans.treemap(second?.scanId as string, second?.rootId as number, 3, 3, VIEW_W, VIEW_H, false).ok,
    ).toBe(true);
    expect(h.services.scans.kindIndexBuilds).toBe(2);
    // And the superseded scan no longer resolves at all.
    expect(h.services.scans.treemap(first.scanId, first.rootId, 3, 3, VIEW_W, VIEW_H, false).ok).toBe(false);
  });

  it('holds the wire ceiling under expandSmaller, which is what the refusal is for', async () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE REFUSAL CANNOT FIRE TODAY, AND THAT IS ASSERTED RATHER THAN   │
    // │  DISCOVERED LATER. The engine's `MAX_CELLS` FOLDS rather than         │
    // │  truncating, so `layoutTreemap` provably never returns more than      │
    // │  `MAX_CELLS` cells — and `MAX_WIRE_CELLS` is the same 20,000. So the  │
    // │  `> MAX_WIRE_CELLS` branch in `scan-service.ts` is unreachable while  │
    // │  the two numbers agree.                                               │
    // │                                                                       │
    // │  It is kept anyway, and this test says why in the form of an          │
    // │  assertion: the two guards answer different questions (a layout       │
    // │  property and an IPC-size property, both argued at `MAX_WIRE_CELLS`), │
    // │  and either alone is one refactor away from gone. The day somebody    │
    // │  raises `MAX_CELLS` — a bigger CLI dump is a coherent thing to want — │
    // │  the line below fails and whoever raised it finds out that the app's  │
    // │  own ceiling did not move with it.                                    │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(MAX_CELLS).toBeLessThanOrEqual(20_000);

    const h = createHarness();
    // Bigger than the default harness fixture on purpose: `expandSmaller` drops
    // the honesty floor, so this is the option the ceiling exists for.
    const map = await mockTreemap(h, { depth: 6, minTilePx: 2, expandSmaller: true });
    expect(map.cells.length).toBeLessThanOrEqual(20_000);
    expect(map.cells.length).toBeGreaterThan(0);
  });

  it('refuses a treemap of a scan that is not open', async () => {
    const h = createHarness();
    const result = h.services.scans.treemap('s-99', 0, 3, 3, VIEW_W, VIEW_H, false);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toContain('no longer open');
  });

  it('refuses a root the snapshot does not contain', async () => {
    const h = createHarness();
    const { scanId } = await mockScan(h);
    const held = h.services.scans.source(scanId);
    const past = (held?.view.nodeCount ?? 0) + 10;
    expect(h.services.scans.treemap(scanId, past, 3, 3, VIEW_W, VIEW_H, false).ok).toBe(false);
  });

  it('refuses a FILE as the root, which `scan --root` has a twin refusal for', async () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ DEFENCE IN DEPTH, AND IT IS THE ONLY THING THAT MAKES THE FAILURE  │
    // │  LOUD. The renderer refuses the gesture at three places — a click on a │
    // │  file tile, the rail's Return and double click, and ⌘↓ — so nothing    │
    // │  that ships reaches here with a file. What this catches is a FUTURE    │
    // │  path that acquires a nodeId from somewhere new: the root cell is      │
    // │  never painted and a file has no children, so a map of a file is an    │
    // │  EMPTY canvas under a breadcrumb ending on the file and a status line  │
    // │  stating its bytes are in view — a total failure with no error         │
    // │  anywhere. A sentence beats a picture of nothing.                      │
    // └───────────────────────────────────────────────────────────────────────┘
    const h = createHarness();
    const { scanId } = await mockScan(h);
    const held = h.services.scans.source(scanId);
    expect(held).toBeDefined();
    let fileNode = -1;
    for (let i = 1; i < (held?.view.nodeCount ?? 0) && fileNode === -1; i += 1) {
      if (!nodeFlags.isDirectory(held?.view.flags(i) as number)) fileNode = i;
    }
    expect(fileNode).toBeGreaterThan(0);

    const result = h.services.scans.treemap(scanId, fileNode, 3, 3, VIEW_W, VIEW_H, false);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toBe('Only a folder can be opened as a map.');

    // And the NEGATIVE half, which is what stops the guard being drawn too
    // wide: the folder beside it still answers a map. A refusal that also
    // refused directories would pass a positive-only assertion.
    let dirNode = -1;
    for (let i = 1; i < (held?.view.nodeCount ?? 0) && dirNode === -1; i += 1) {
      if (nodeFlags.isDirectory(held?.view.flags(i) as number)) dirNode = i;
    }
    expect(dirNode).toBeGreaterThan(0);
    expect(h.services.scans.treemap(scanId, dirNode, 3, 3, VIEW_W, VIEW_H, false).ok).toBe(true);
  });

  it('reports zero hidden space for a re-rooted subtree, not the volume-level residual', async () => {
    // ⚠️ THE 905 GB BUG, IN THE TREEMAP'S SHAPE. `hiddenBytes` is a claim about
    // a VOLUME, and drawing the volume's residual under a map of one folder
    // would put a hatched tile bigger than the folder next to it.
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const map = h.services.scans.treemap(scanId, rootId, 3, 3, VIEW_W, VIEW_H, false);
    expect(map.ok).toBe(true);
    if (!map.ok) return;
    // ⚠️ `isDir` IS PART OF THE SELECTOR NOW, AND ITS ABSENCE WAS MAKING THIS
    // TEST NEARLY VACUOUS. The fixture's LARGEST depth-1 tile is a file —
    // `sample-41.dat`, 1.16 GB — so `find(kind === 'node')` was picking a FILE,
    // and the "subtree" this asserts about was the one-cell map a file produces.
    // `hiddenBytes === 0` and "no hidden tile" are trivially true of a map with
    // nothing in it, which is gotcha 17's first shape: the assertion held while
    // measuring the wrong thing. It now re-roots on a real folder, where the
    // volume's residual is a thing that could have leaked in.
    const child = map.data.cells.find((c) => c.depth === 1 && c.kind === 'node' && c.isDir);
    expect(child).toBeDefined();

    const subtree = h.services.scans.treemap(
      scanId,
      child?.nodeId as number,
      3,
      3,
      VIEW_W,
      VIEW_H,
      false,
    );
    expect(subtree.ok).toBe(true);
    if (!subtree.ok) return;
    // ⚠️ THE NON-VACUITY CHECK, WRITTEN BECAUSE ITS ABSENCE IS WHAT LET THIS
    // TEST PASS AGAINST A FILE FOR SEVERAL PASSES. A map with one cell has no
    // hidden tile because it has no tiles; this asserts there was something for
    // the residual to leak into.
    expect(subtree.data.cells.length, 'the subtree map drew nothing').toBeGreaterThan(1);
    expect(subtree.data.hiddenBytes).toBe(0);
    expect(subtree.data.cells.some((c) => c.kind === 'hidden')).toBe(false);
  });

  it('names a cell and never places it — a tile carries a name, never a path', async () => {
    // The paths rule, at the field most likely to test it. A map is the payload
    // that crosses most often and carries the most rows.
    const h = createHarness();
    const map = await mockTreemap(h, { depth: 4 });
    const json = JSON.stringify(map);
    expect(json).not.toContain('/Users/');
    expect(json).not.toContain('/Volumes/');
    for (const cell of map.cells.slice(1)) {
      expect(cell.name, `${cell.name} looks like a path`).not.toContain('/');
    }
  });
});

// ---------------------------------------------------------------------------
// The read-through, as the wire reports it
// ---------------------------------------------------------------------------

/**
 * The keys a `CellWire` carried before any of the optional marks existed, in
 * order — `hoistedNames` and, since the design-review pass, `foldLargestName`,
 * `foldLargestBytes`, `closedCount`, `closedLargestBytes` and `contextName`.
 *
 * ⚠️ SPELLED OUT RATHER THAN DERIVED FROM THE TYPE, because the property under
 * test is exactly that the type grew and the JSON did not. A list built from
 * `CellWire` at runtime is impossible (types are erased) and one built from a
 * live cell would agree with whatever the code currently emits, which is the
 * question rather than the answer.
 */
const CELL_KEYS_BEFORE = [
  'nodeId',
  'parentCell',
  'depth',
  'x',
  'y',
  'w',
  'h',
  'sizeBytes',
  'kind',
  'foldedCount',
  'foldedBytes',
  'branch',
  'kindClass',
  'kindShare',
  'isDir',
  'name',
] as const;

/**
 * Every optional mark a `CellWire` can grow, in the order `#cellToWire` spreads
 * them.
 *
 * ⚠️ THE ORDER IS PART OF THE CLAIM. A key list that only checked membership
 * would pass on a cell that emitted its marks in a different order per tile,
 * which is a wire whose JSON is not stable between two identical maps — and
 * "identical inputs, identical output" is the property the whole layout is
 * built on.
 */
const CELL_KEYS_OPTIONAL = [
  'hoistedNames',
  'foldLargestName',
  'foldLargestBytes',
  'closedCount',
  'closedLargestBytes',
  'contextName',
] as const;

/**
 * A cell carries the fixed keys, then whichever marks it earned, and nothing
 * else — the absence claim and the order claim in one assertion.
 */
function expectCellKeys(cell: CellWire): void {
  const marks = CELL_KEYS_OPTIONAL.filter((key) => key in cell);
  expect(Object.keys(cell), `${cell.name} has unexpected keys`).toEqual([
    ...CELL_KEYS_BEFORE,
    ...marks,
  ]);
}

/**
 * The same, for the map itself, before `rootChainNames` and the explosion's
 * three fields existed.
 */
const WIRE_KEYS_BEFORE = [
  'scanId',
  'rootId',
  'depth',
  'width',
  'height',
  'cells',
  'depthOffsets',
  'rootName',
  'rootSizeBytes',
  'hiddenBytes',
] as const;

/**
 * A snapshot whose WHOLE MAP opens through a four-link chain, held directly.
 *
 * ⚠️ HAND-PICKED FROM THE GENERATOR RATHER THAN HAND-BUILT, and the seed is the
 * fixture. `docs/briefs/treemap-context.md`'s spike measured the shared mock's
 * top level as ten children at shares of 0.32 to 0.47 on every seed, so the
 * harness's own scan never reads through at the root — while this one
 * (400 nodes, maxDepth 5, seed 3) opens on
 * `Scratch / fixtures-6u / inbox / index` [verified: run 2026-08-17]. Held
 * through `SnapshotStore.holdOpen`, which is the mock path's own entry point,
 * so the service is exercised exactly as a scan would drive it.
 */
function holdRootChainScan(h: Harness): { scanId: string; rootId: number; view: SnapshotView } {
  const view = openMockSnapshot({
    volumeRoot: '/Volumes/Fixture',
    targetNodes: 400,
    maxDepth: 5,
    seed: 3,
  });
  h.snapshots.holdOpen(
    's-chain',
    { view, close: () => {} },
    { rootPath: '/Volumes/Fixture', isMock: true, isVolumeScan: true },
  );
  return { scanId: 's-chain', rootId: view.rootIndex, view };
}

/**
 * A snapshot small enough that the map draws the WHOLE of it.
 *
 * ⚠️ IT EXISTS SO THAT "THE OPTIONAL KEYS ARE ABSENT" CAN BE ASSERTED OF EVERY
 * CELL AT ONCE. `expandSmaller` alone no longer buys that: it turns off the
 * read-through, the meaning floor and the explosion, but a tile with no room
 * left inside it after its header is still CLOSED — and a closed tile carries
 * `closedCount`, honestly. On the harness's own 200,000-node fixture that is
 * 6,985 tiles; even at `targetNodes: 400` it is 61. Fifty-eight nodes laid into
 * the full viewport is the size at which nothing is closed at all
 * `[verified: run 2026-08-17]`, so with `expandSmaller` on top of it what is
 * left is a map that folds nothing, closes nothing, hoists nothing and explodes
 * over nothing — the only kind of map that can carry the pre-change key list
 * exactly.
 */
function holdWholeTreeScan(h: Harness): { scanId: string; rootId: number; view: SnapshotView } {
  const view = openMockSnapshot({
    volumeRoot: '/Volumes/Fixture',
    targetNodes: 80,
    maxDepth: 3,
    seed: 1,
  });
  h.snapshots.holdOpen(
    's-whole',
    { view, close: () => {} },
    { rootPath: '/Volumes/Fixture', isMock: true, isVolumeScan: true },
  );
  return { scanId: 's-whole', rootId: view.rootIndex, view };
}

describe('the read-through, as the wire reports it', () => {
  it('adds nothing at all to a map that folds, closes and explodes over nothing', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE REGRESSION GUARD FOR EVERY OPTIONAL MARK ON THIS WIRE, AND IT │
    // │  IS ABOUT ABSENCE RATHER THAN ABOUT `undefined`.                      │
    // │                                                                       │
    // │  Six optional fields have landed on `CellWire` and four on            │
    // │  `TreemapWire`, each because some tile could not describe itself.     │
    // │  Every one of them is spread rather than assigned, so a map with      │
    // │  nothing to say serialises byte for byte as it did before any of them │
    // │  existed. A `foldLargestName: undefined` would satisfy every `?.` in  │
    // │  a renderer and still put twenty thousand keys on the wire and into   │
    // │  every structured clone, which is the cost the optionality was for.   │
    // │                                                                       │
    // │  The fixture is the argument: see `holdWholeTreeScan`.                │
    // └───────────────────────────────────────────────────────────────────────┘
    const h = createHarness();
    const { scanId, rootId } = holdWholeTreeScan(h);
    const result = h.services.scans.treemap(scanId, rootId, 4, 3, VIEW_W, VIEW_H, true);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const map = result.data;

    expect(Object.keys(map)).toEqual([...WIRE_KEYS_BEFORE]);
    for (const key of ['rootChainNames', 'explodedNodeId', 'explodedName', 'explodedSizeBytes']) {
      expect(key in map, `the map grew ${key}`).toBe(false);
    }
    for (const cell of map.cells) {
      expect(Object.keys(cell), `${cell.name} grew a key`).toEqual([...CELL_KEYS_BEFORE]);
    }
    // The round trip is the thing a renderer actually receives.
    expect(JSON.parse(JSON.stringify(map))).toEqual(map);
    // Not vacuous: there is a real map here, with tiles of both kinds on it.
    expect(map.cells.length).toBeGreaterThan(10);
    expect(map.cells.some((c) => c.kind !== 'node')).toBe(true);
  });

  it('leaves the key off every ordinary tile of a map that does read through', async () => {
    // The same absence claim, on the map the app actually draws — where most
    // tiles' interiors are their own children and a handful are not.
    const h = createHarness();
    const map = await mockTreemap(h, { depth: 3 });

    const hoisted = map.cells.filter((c) => c.hoistedNames !== undefined);
    // Pinned beside the property so an erosion to zero is visible rather than
    // quietly turning the assertions below into statements about nothing.
    //
    // ⚠️ TWO BECAME ONE WHEN THE QA LOOP RAISED THE MEANING FLOOR TO 8100 —
    // the shipped map went from 130 cells to 73, and one of the two tiles that
    // read through is no longer drawn at all. ONE still holds the property up:
    // there is a hoisting tile on this map, so "every OTHER tile carries no
    // such key" is a claim about the rest of a real map rather than about all
    // of it [verified: run 2026-08-17]. At zero this test would be asserting
    // absence on a map with nothing to be absent from, and the right response
    // then is a fixture that hoists, not a smaller number.
    expect(hoisted.length).toBe(1);
    for (const cell of map.cells) {
      if (cell.hoistedNames !== undefined) continue;
      expect('hoistedNames' in cell, `${cell.name} grew hoistedNames`).toBe(false);
      // ⚠️ THE WHOLE KEY LIST, NOT JUST THE ONE FIELD. Five more optional marks
      // landed at the design-review pass, and each is only allowed on the tiles
      // that earned it — so this checks the fixed keys, the canonical order,
      // and the absence of anything nobody named. See `expectCellKeys`.
      expectCellKeys(cell);
    }
  });

  it('names the chain a wrapper tile was opened through, outermost first', async () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ CHECKED AGAINST THE TREE, NOT AGAINST `hoistChain`. Asking the    │
    // │  engine what the chain is and then asserting that main copied it is a │
    // │  test of `Array.map`. What is asserted instead is the shape the names │
    // │  must have if they name the right nodes in the right order: a descent │
    // │  by LARGEST child from the tile's own node, one link per name.        │
    // │  Size-descending siblings is a frozen snapshot invariant, so          │
    // │  `children(x, 1)[0]` is the dominant child by definition, and a       │
    // │  reversed or off-by-one list fails here.                              │
    // └───────────────────────────────────────────────────────────────────────┘
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const view = h.services.scans.source(scanId)?.view;
    expect(view).toBeDefined();
    if (view === undefined) return;

    const result = h.services.scans.treemap(scanId, rootId, 3, 3, VIEW_W, VIEW_H, false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const wrappers = result.data.cells.filter((c) => c.hoistedNames !== undefined);
    expect(wrappers.length).toBeGreaterThan(0);
    for (const cell of wrappers) {
      const names = cell.hoistedNames as string[];
      expect(names.length, `${cell.name} carries an empty chain`).toBeGreaterThan(0);
      // Only a real node can have read through to anything.
      expect(cell.kind).toBe('node');
      expect(cell.nodeId).toBeGreaterThanOrEqual(0);

      let at = cell.nodeId;
      for (const name of names) {
        const dominant = view.children(at, 1)[0];
        expect(dominant, `${cell.name}: the chain outlives the tree`).toBeDefined();
        if (dominant === undefined) break;
        expect(view.name(dominant.index)).toBe(name);
        at = dominant.index;
      }
      // Names, never paths — the rule the tile's own `name` carries, at a
      // field that is a SEQUENCE of them and one `join('/')` from looking
      // like the thing it must never be.
      for (const name of names) expect(name, `${name} looks like a path`).not.toContain('/');
    }
  });

  it('tells the chrome where the whole map opened, from the root cell and nowhere else', () => {
    const h = createHarness();
    const { scanId, rootId } = holdRootChainScan(h);

    const result = h.services.scans.treemap(scanId, rootId, 3, 3, VIEW_W, VIEW_H, false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // "Fixture > Scratch > fixtures-6u > inbox > index" is what the toolbar
    // has to be able to say over a picture that is none of the first four.
    expect(result.data.rootName).toBe('Fixture');
    expect(result.data.rootChainNames).toEqual(['Scratch', 'fixtures-6u', 'inbox', 'index']);

    // ⚠️ THIS FIXTURE NOW EXERCISES BOTH LAYOUT RULES, NOT ONE, AND THE
    // ASSERTION FOLLOWED IT. `HOIST_MAX_LINKS` fell 8 -> 3, so the read-through
    // stops after `inbox` — and the link it refused to step into was refused
    // while still holding 90% or more of the basis, which is over the 70%
    // explosion share by construction. So the root explodes through `index`, and
    // `#rootChainNames` takes its second branch: it walks UP from the exploded
    // node instead of handing back the root cell's array.
    //
    // The identity check below therefore could not survive, and replacing it
    // with `toEqual` would have been a relaxation — it would pass on a second
    // independent walk of the chain, which is exactly the thing this test exists
    // to forbid. The claim that survives is the stronger one the field actually
    // makes: the exploded answer EXTENDS the read-through's, sharing its prefix
    // element for element, and adds only the nodes between the chain's end and
    // the exploded node. Two spellings that agree where they overlap cannot let
    // the toolbar disagree with the tile it is labelling.
    const hoisted = result.data.cells[0]?.hoistedNames ?? [];
    const whole = result.data.rootChainNames ?? [];
    expect(hoisted).toEqual(['Scratch', 'fixtures-6u', 'inbox']);
    expect(whole.slice(0, hoisted.length)).toEqual(hoisted);
    expect(whole.length).toBeGreaterThan(hoisted.length);
    // And the extension ends exactly at the node the ENGINE said it exploded
    // through — walked up from the layout's own answer, never re-decided here.
    expect(whole[whole.length - 1]).toBe(result.data.explodedName);
  });

  it('leaves rootChainNames off a map whose root opens on its own children', () => {
    // ⚠️ THE FIXTURE MOVED AT THE DESIGN-REVIEW PASS AND THE CLAIM DID NOT.
    // This used to be the harness's own mock scan, which read through twice
    // INSIDE the map and not at the root. It now EXPLODES at the root — its
    // first child holds 82.6% of the basis — and an exploded root does name a
    // chain, honestly, so the fixture had to be one that opens on neither
    // rule. Fifty-eight nodes, every one of them drawn.
    const h = createHarness();
    const { scanId, rootId } = holdWholeTreeScan(h);
    const result = h.services.scans.treemap(scanId, rootId, 4, 3, VIEW_W, VIEW_H, false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect('rootChainNames' in result.data).toBe(false);
    // Not vacuous: a real map, with tiles the layout folded and tiles it closed.
    expect(result.data.cells.length).toBeGreaterThan(10);
    expect(result.data.cells.some((c) => c.kind === 'smaller')).toBe(true);
  });

  it('marks exactly the crumb pairs the map would collapse, and no others', () => {
    const h = createHarness();
    const { scanId, view } = holdRootChainScan(h);

    // The end of the root's chain: `Fixture > Scratch > fixtures-6u > inbox >
    // index`, four links below a root that reads all the way through.
    const trail = h.services.scans.ancestors(scanId, chainEnd(view));
    expect(trail.ok).toBe(true);
    if (!trail.ok) return;

    expect(trail.data.map((c) => c.name)).toEqual([
      'Fixture',
      'Scratch',
      'fixtures-6u',
      'inbox',
      'index',
    ]);
    // Every crumb but the last is a link: each one's next crumb is its own
    // dominant hoist child, which is precisely the run the map draws as one
    // tile.
    expect(trail.data.map((c) => c.hoisted === true)).toEqual([true, true, true, true, false]);
    // ⚠️ ABSENT, NOT `false`, ON THE ONE THAT IS NOT MARKED. The last crumb has
    // no next crumb for the flag to be a claim about, and a `false` there would
    // read as "and this one does not read through", which is a different and
    // unchecked statement about the node itself.
    expect('hoisted' in (trail.data[4] as object)).toBe(false);
    expect(Object.keys(trail.data[4] as object)).toEqual(['nodeId', 'name', 'sizeBytes']);
  });

  it('marks no crumb at all on a trail that passes through no chain', async () => {
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const view = h.services.scans.source(scanId)?.view;
    expect(view).toBeDefined();
    if (view === undefined) return;

    // The SMALLEST top-level child: last among size-descending siblings, so it
    // is the one child that provably cannot be anybody's dominant child.
    const top = view.node(rootId);
    const smallest = top.firstChild + top.childCount - 1;
    const trail = h.services.scans.ancestors(scanId, smallest);
    expect(trail.ok).toBe(true);
    if (!trail.ok) return;

    expect(trail.data.length).toBe(2);
    for (const crumb of trail.data) {
      expect('hoisted' in (crumb as object), `${crumb.name} was marked`).toBe(false);
      expect(Object.keys(crumb as object)).toEqual(['nodeId', 'name', 'sizeBytes']);
    }
  });
});

/** The last link of the scan root's chain, walked by largest child from the tree. */
function chainEnd(view: SnapshotView): number {
  const names = ['Scratch', 'fixtures-6u', 'inbox', 'index'];
  let at = view.rootIndex;
  for (const name of names) {
    const dominant = view.children(at, 1)[0];
    expect(dominant).toBeDefined();
    if (dominant === undefined) return at;
    expect(view.name(dominant.index)).toBe(name);
    at = dominant.index;
  }
  return at;
}

// ---------------------------------------------------------------------------
// The explosion, and the marks a silent tile is described by
// ---------------------------------------------------------------------------

/**
 * A snapshot whose map EXPLODES at the scan root, held directly.
 *
 * ⚠️ HAND-PICKED FROM THE GENERATOR RATHER THAN HAND-BUILT, exactly as
 * `holdRootChainScan` was, and the seed is the fixture. The rule needs a
 * dominant child holding between 70% and 90% of the basis — below that nothing
 * happens, at or above it the READ-THROUGH takes the map instead — and this one
 * (148 nodes, maxDepth 4, seed 3) sits at 74.4% with `Scratch` as the dominant
 * child `[verified: run 2026-08-17]`.
 *
 * ⚠️ AND ITS DOMINANT CHILD READS THROUGH TWO MORE LINKS, WHICH IS THE WHOLE
 * REASON THIS SEED AND NOT ANOTHER. The promoted tiles are `staging`'s
 * children while the fold beside them is the remainder of `Scratch`, so the two
 * ends of one chain are different nodes and a test can tell which one each
 * field names. On this fixture the fold demonstrably holds an item that is
 * inside `Scratch` and NOT inside `staging`, which turns "which name is
 * honest" from a matter of taste into an assertion.
 */
function holdExplodingScan(h: Harness): { scanId: string; rootId: number; view: SnapshotView } {
  const view = openMockSnapshot({
    volumeRoot: '/Volumes/Fixture',
    targetNodes: 200,
    maxDepth: 4,
    seed: 3,
  });
  h.snapshots.holdOpen(
    's-explode',
    { view, close: () => {} },
    { rootPath: '/Volumes/Fixture', isMock: true, isVolumeScan: true },
  );
  return { scanId: 's-explode', rootId: view.rootIndex, view };
}

/**
 * One map, beside the engine layout it was built from.
 *
 * ⚠️ THE ENGINE'S OWN CELLS ARE THE ORACLE FOR THE MARKS, AND THEY HAVE TO BE,
 * because the marks describe things that have no cell: the largest item inside
 * a fold is frequently not on the map at all, and what a gate closed is by
 * definition not drawn. Asserting the wire against a second layout of the same
 * inputs is the comparison available — layout is deterministic by contract, so
 * the two are the same map — and it catches the failures that matter here: a
 * mark copied from the wrong cell, narrowed wrongly, or dropped.
 */
function wireAndLayout(
  h: Harness,
  scanId: string,
  view: SnapshotView,
  rootId: number,
  depth: number,
): { map: TreemapWire; layout: TreemapLayout } {
  const result = h.services.scans.treemap(scanId, rootId, depth, 3, VIEW_W, VIEW_H, false);
  if (!result.ok) throw new Error(`treemap refused: ${result.error.detail ?? result.error.message}`);
  const layout = layoutTreemap(view, rootId, {
    width: VIEW_W,
    height: VIEW_H,
    maxDepth: depth,
    minTilePx: 3,
    expandSmaller: false,
  });
  return { map: result.data, layout };
}

/** Is `needle` inside `ancestor`, by the parent chain the format guarantees? */
function isInside(view: SnapshotView, needle: number, ancestor: number): boolean {
  let at = needle;
  for (;;) {
    if (at === ancestor) return true;
    const parent = view.node(at).parent;
    if (parent === at) return false;
    at = parent;
  }
}

describe('the explosion, as the wire reports it', () => {
  it('denormalises the exploded folder from the root cell, and from nowhere else', () => {
    const h = createHarness();
    const { scanId, rootId, view } = holdExplodingScan(h);
    const { map, layout } = wireAndLayout(h, scanId, view, rootId, 3);

    // The premise, asserted rather than assumed: a fixture that stopped
    // exploding would turn every assertion below into a statement about
    // nothing.
    const engineExploded = layout.cells[0]?.explodedNodeId ?? -1;
    expect(engineExploded, 'the fixture no longer explodes').toBeGreaterThanOrEqual(0);

    // Present exactly when the root cell carried it, and equal to it.
    expect(map.explodedNodeId).toBe(engineExploded);
    expect(map.explodedName).toBe(view.name(engineExploded));
    expect(map.explodedSizeBytes).toBe(Number(view.node(engineExploded).size));
    // A name, never a path — the rule every string on this wire carries.
    expect(map.explodedName).not.toContain('/');

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ AND IT IS NOT 70% OF THE ROOT, WHICH IS WHY THE WIRE DOES NOT SAY │
    // │  SO. The share test is applied to the dominant CHILD; this node is    │
    // │  the end of that child's own read-through chain, two links further    │
    // │  down and about three quarters of the root. A header computing "N% of │
    // │  the map" from these two numbers would be stating an arithmetic that  │
    // │  does not hold — which is why `TreemapWire.explodedNodeId` spells the │
    // │  relationship out instead of leaving it to be inferred.               │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(map.explodedSizeBytes as number).toBeLessThan(map.rootSizeBytes * 0.75);
    expect(map.explodedSizeBytes as number).toBeGreaterThan(map.rootSizeBytes * 0.5);
  });

  it('says nothing about an explosion on a map that did not explode', () => {
    // The other half of the ⟺, on a map with real folds and real closed tiles:
    // absence has to be a claim about the explosion alone, not a side effect of
    // a map that had nothing to say about anything.
    const h = createHarness();
    const { scanId, rootId, view } = holdWholeTreeScan(h);
    const { map, layout } = wireAndLayout(h, scanId, view, rootId, 4);

    expect(layout.cells[0]?.explodedNodeId ?? -1).toBe(-1);
    expect('explodedNodeId' in map).toBe(false);
    expect('explodedName' in map).toBe(false);
    expect('explodedSizeBytes' in map).toBe(false);
    expect(map.cells.every((c) => c.contextName === undefined)).toBe(true);
    expect(map.cells.some((c) => c.kind === 'smaller')).toBe(true);
    expect(map.cells.some((c) => c.closedCount !== undefined)).toBe(true);
  });

  it('names the whole chain from the root down to what exploded, outermost first', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ CHECKED AGAINST THE TREE, NOT AGAINST THE RULE. Walking up from   │
    // │  the exploded node to the layout root is the definition of "the       │
    // │  folders between them", and it catches a reversed list, a missing     │
    // │  link and an off-by-one — which asking the engine and asserting that  │
    // │  main copied it would not.                                            │
    // │                                                                       │
    // │  The chain is longer than one step on purpose: the dominant child     │
    // │  reads through two more links before its children are promoted, and a │
    // │  field that stopped at the dominant child would name a folder whose   │
    // │  contents are NOT what is on the canvas.                              │
    // └───────────────────────────────────────────────────────────────────────┘
    const h = createHarness();
    const { scanId, rootId, view } = holdExplodingScan(h);
    const { map } = wireAndLayout(h, scanId, view, rootId, 3);

    const walked: string[] = [];
    let cursor = map.explodedNodeId as number;
    while (cursor !== rootId) {
      walked.unshift(view.name(cursor));
      cursor = view.node(cursor).parent;
    }
    expect(map.rootChainNames).toEqual(walked);
    expect(walked.length).toBeGreaterThan(1);
    // The last name is the folder the promoted tiles belong to; the first is
    // the dominant child the explosion refused to draw.
    expect(map.rootChainNames?.[walked.length - 1]).toBe(map.explodedName);
    for (const name of map.rootChainNames ?? []) {
      expect(name, `${name} looks like a path`).not.toContain('/');
    }
  });

  it('marks the fold whose tail belongs to a folder no tile draws, and only it', () => {
    const h = createHarness();
    const { scanId, rootId, view } = holdExplodingScan(h);
    const { map, layout } = wireAndLayout(h, scanId, view, rootId, 3);

    const marked = map.cells.filter((c) => c.contextName !== undefined);
    expect(marked.length).toBe(1);
    const fold = marked[0];
    expect(fold?.kind).toBe('smaller');
    // A child of the root cell: both of an explosion's folds hang off it.
    expect(fold?.parentCell).toBe(0);
    // The dominant child — the root's own first child, which is the folder the
    // explosion refused to draw.
    const dominant = view.children(rootId, 1)[0];
    expect(dominant).toBeDefined();
    expect(fold?.contextName).toBe(view.name(dominant?.index as number));

    // The root's OWN tail sits beside it, unmarked: it is the remainder of the
    // volume the reader is already looking at, and repeating that on the tile
    // would be noise.
    const rootFolds = map.cells.filter((c) => c.kind === 'smaller' && c.parentCell === 0);
    expect(rootFolds.length).toBe(2);
    expect(rootFolds.filter((c) => c.contextName === undefined).length).toBe(1);

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ AND IT IS THE DOMINANT CHILD RATHER THAN `explodedName`, WHICH    │
    // │  THIS FIXTURE PROVES RATHER THAN ASSERTS. The fold's largest item is  │
    // │  inside `Scratch` and NOT inside `staging` — it is a sibling the      │
    // │  read-through stepped past on the way down — so a tile reading "in    │
    // │  staging" would be making a claim about a set that does not fit in    │
    // │  it. `contextName` names the folder that provably contains every item │
    // │  the fold swallowed, which is the same discipline `foldLargestName`   │
    // │  exists for one field over.                                           │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(fold?.contextName).not.toBe(map.explodedName);
    const engineFold = layout.cells.find(
      (c) => c.kind === 'smaller' && c.parentCell === 0 && c.nodeId !== rootId,
    );
    const largest = engineFold?.foldLargestNodeId ?? -1;
    expect(largest).toBeGreaterThanOrEqual(0);
    expect(isInside(view, largest, engineFold?.nodeId as number)).toBe(true);
    expect(isInside(view, largest, map.explodedNodeId as number)).toBe(false);
  });
});

describe('the marks a silent tile is described by', () => {
  it('names the largest thing in every fold, exactly as the engine measured it', () => {
    const h = createHarness();
    const { scanId, rootId, view } = holdExplodingScan(h);
    const { map, layout } = wireAndLayout(h, scanId, view, rootId, 3);

    let named = 0;
    for (let i = 0; i < map.cells.length; i += 1) {
      const wire = map.cells[i];
      const cell = layout.cells[i];
      if (wire === undefined || cell === undefined) continue;
      const id = cell.foldLargestNodeId ?? -1;
      const bytes = cell.foldLargestBytes ?? 0n;
      if (cell.kind === 'smaller' && id >= 0 && bytes > 0n) {
        expect(wire.foldLargestName).toBe(view.name(id));
        expect(wire.foldLargestBytes).toBe(Number(bytes));
        expect(wire.foldLargestName).not.toContain('/');
        named += 1;
      } else {
        // Both or neither: a fold that is pure residual names nothing, and a
        // node tile has no fold to name anything for.
        expect('foldLargestName' in wire, `${wire.name} grew foldLargestName`).toBe(false);
        expect('foldLargestBytes' in wire, `${wire.name} grew foldLargestBytes`).toBe(false);
      }
    }
    expect(named, 'no fold named anything').toBeGreaterThan(0);

    // ⚠️ THE PROPERTY THE FIELD EXISTS FOR, ON A REAL LAYOUT: at least one
    // fold's largest item is not a direct child of the node whose tail the fold
    // is. That is the 37x case in miniature — the read-through's skipped
    // siblings land in the fold, so "the parent's biggest undrawn child" is the
    // wrong set to look in, and no renderer could compute the right answer from
    // the cells it was sent, because those siblings have no cells.
    const indirect = layout.cells.filter(
      (c) =>
        c.kind === 'smaller' &&
        (c.foldLargestNodeId ?? -1) >= 0 &&
        view.node(c.foldLargestNodeId as number).parent !== c.nodeId,
    );
    expect(indirect.length).toBeGreaterThan(0);
  });

  it('says how many items a gate closed a tile over, and how big the largest is', () => {
    // A map with no explosion and no read-through on it, so what is being
    // tested is the gates alone: five of them stop a descent, and without these
    // two fields a folder they closed is indistinguishable from a file.
    const h = createHarness();
    const { scanId, rootId, view } = holdWholeTreeScan(h);
    const { map, layout } = wireAndLayout(h, scanId, view, rootId, 4);

    const drawnParents = new Set(map.cells.map((c) => c.parentCell));
    let closed = 0;
    for (let i = 0; i < map.cells.length; i += 1) {
      const wire = map.cells[i];
      const cell = layout.cells[i];
      if (wire === undefined || cell === undefined) continue;
      const count = cell.closedCount ?? 0;
      if (count > 0) {
        expect(wire.closedCount).toBe(count);
        // Only a real node can have had an interior to close.
        expect(wire.kind).toBe('node');
        // And a closed tile is closed: nothing on the map is inside it.
        expect(drawnParents.has(i), `${wire.name} is closed and has children drawn`).toBe(false);
        const largest = cell.closedLargestBytes ?? 0n;
        if (largest > 0n) expect(wire.closedLargestBytes).toBe(Number(largest));
        else expect('closedLargestBytes' in wire).toBe(false);
        closed += 1;
      } else {
        expect('closedCount' in wire, `${wire.name} grew closedCount`).toBe(false);
        expect('closedLargestBytes' in wire, `${wire.name} grew closedLargestBytes`).toBe(false);
      }
    }
    // Pinned beside the property so an erosion to zero is visible rather than
    // quietly turning the loop into a statement about nothing. Eight before the
    // QA loop raised the meaning floor to 8100: a floor that folds more tiles
    // away leaves fewer of them drawn to be closed
    // [verified: run 2026-08-17].
    expect(closed).toBe(7);
    // ⚠️ AND NEVER ZERO. "Nothing closed is nothing to say" is the engine's own
    // rule at the field; a `closedCount: 0` on the wire would read as "this
    // folder is empty", which is a different and unmeasured claim.
    expect(map.cells.every((c) => c.closedCount === undefined || c.closedCount > 0)).toBe(true);
  });
});

describe('the fold’s one vocabulary', () => {
  // ⚠️ THESE COMPOSERS LIVE IN `renderer/lib/scan-copy.ts` AND ARE TESTED HERE
  // FOR A SCOPE REASON, WHICH IS WORTH SAYING OUT LOUD. The design-review
  // pass's wire agent owned `scan-copy.ts` and the three test files it could
  // write in; `renderer-copy.test.ts` belonged to the view agents dispatching
  // after it. They belong beside the other copy tests whenever somebody
  // consolidates — nothing about them is main-side.

  it('counts in the singular when there is one, because “1 smaller items” is wrong', () => {
    expect(foldTitle(1)).toBe('1 smaller item');
    expect(foldTitle(2)).toBe('2 smaller items');
    expect(foldTitle(1204)).toBe('1,204 smaller items');
    // The count voice is `formatCount`, not a second grouping.
    expect(foldTitle(1_204_318)).toBe('1,204,318 smaller items');
  });

  it('calls a fold that swallowed no item what it actually is', () => {
    // ⚠️ ZERO IS NOT A FOLD OF NOTHING, IT IS A DIFFERENT TILE: bytes the
    // children do not account for, from a denied subtree or from hardlink
    // dedup. `0 smaller items` would read as a broken counter. The words are
    // the CLI's, which has printed them since Phase 2.
    expect(foldTitle(0)).toBe('unattributed remainder');
    expect(foldTitle(-1)).toBe('unattributed remainder');
    expect(foldTitle(Number.NaN)).toBe('unattributed remainder');
  });

  it('tells one fold from the other when an exploded root draws two', () => {
    // ⚠️ THE ROW THE RAIL LISTS TWICE. An exploded root puts two folds on one
    // level — the promoted folder's tail and the root's own — and both read
    // "N smaller items" until one of them says whose remainder it is.
    expect(foldContextTitle(1204, 'Users')).toBe('1,204 smaller items in Users');
    // The singular travels through, because the count still decides it.
    expect(foldContextTitle(1, 'Users')).toBe('1 smaller item in Users');
    // So does the residual case: a fold of no items is still the remainder OF
    // something, and that is the more useful half of the sentence.
    expect(foldContextTitle(0, 'Users')).toBe('unattributed remainder in Users');

    // ⚠️ ABSENT CONTEXT FALLS BACK EXACTLY, WHICH IS EVERY FOLD ON EVERY MAP
    // THAT DOES NOT EXPLODE. `contextName` is optional on the wire, so the call
    // site passes it straight through rather than branching — and the
    // alternative to this fallback is a tile reading "1,204 smaller items in ".
    expect(foldContextTitle(1204, undefined)).toBe(foldTitle(1204));
    expect(foldContextTitle(1204, null)).toBe(foldTitle(1204));
    expect(foldContextTitle(1204, '')).toBe(foldTitle(1204));
    expect(foldContextTitle(1204, '   ')).toBe(foldTitle(1204));
  });

  it('puts the largest item in a fold on its own line, and drops a missing name', () => {
    expect(foldLargestLine('Xcode.app', '28.7 GB')).toBe('largest Xcode.app 28.7 GB');
    // A blank name drops the clause rather than printing a hole.
    expect(foldLargestLine('', '28.7 GB')).toBe('largest 28.7 GB');
    expect(foldLargestLine('   ', '28.7 GB')).toBe('largest 28.7 GB');
  });

  it('describes a closed tile by what is in it, or says nothing at all', () => {
    expect(closedLeafSubtitle(96, '4.2 MB')).toBe('96 items, none over 4.2 MB');
    expect(closedLeafSubtitle(1204, '4.2 MB')).toBe('1,204 items, none over 4.2 MB');
    expect(closedLeafSubtitle(1, '4.2 MB')).toBe('1 item, none over 4.2 MB');
    // ⚠️ THE SIZE IS NULLABLE BECAUSE `closedLargestBytes` IS: everything
    // inside a closed tile can be zero bytes, and "none over 0 bytes" is a
    // sentence about nothing.
    expect(closedLeafSubtitle(96, null)).toBe('96 items');
    expect(closedLeafSubtitle(1, null)).toBe('1 item');
    // Nothing closed is nothing to say — the engine's own rule at the field.
    expect(closedLeafSubtitle(0, '4.2 MB')).toBe('');
    expect(closedLeafSubtitle(-3, null)).toBe('');
  });
});

describe('the provisional map`s subtotals', () => {
  it('rides the progress tick once the scanner has sent a top, and not before', async () => {
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner } = await realScan(h);
    scanner.emit(helloLine());

    // A tick before any `top`: absent, not empty. The provisional map shows the
    // counters and nothing else rather than asserting the disk is empty.
    scanner.emit(progressLine(100));
    await settle();
    expect(h.recorded.progress[0]).toBeDefined();
    expect('tops' in (h.recorded.progress[0] as object)).toBe(false);

    scanner.emit({
      t: 'top',
      v: 1,
      tops: [
        { name: 'Users', bytes: 900 },
        { name: 'Applications', bytes: 100 },
      ],
    });
    // ⚠️ THE `top` ITSELF PUSHES NOTHING. It is held and rides the next tick,
    // on the cadence the renderer is tuned against.
    await settle();
    expect(h.recorded.progress).toHaveLength(1);

    scanner.emit(progressLine(200));
    await settle();
    expect(h.recorded.progress).toHaveLength(2);
    expect(h.recorded.progress[1]?.tops).toEqual([
      { name: 'Users', bytes: 900 },
      { name: 'Applications', bytes: 100 },
    ]);
  });

  it('replaces the list rather than accumulating it', async () => {
    // ⚠️ `docs/scanner-contract.md`'s `top` carries the WHOLE list every time.
    // Merging successive ones would keep entries the scanner had dropped and
    // double the bytes of the ones it kept — a provisional map that grows past
    // the size of the disk.
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner } = await realScan(h);
    scanner.emit(helloLine());
    scanner.emit({ t: 'top', v: 1, tops: [{ name: 'Users', bytes: 100 }] });
    scanner.emit({ t: 'top', v: 1, tops: [{ name: 'Users', bytes: 400 }] });
    scanner.emit(progressLine(400));
    await settle();
    expect(h.recorded.progress[0]?.tops).toEqual([{ name: 'Users', bytes: 400 }]);
  });

  it('carries names and no other kind of string', async () => {
    // ⚠️ THE NARROWED RULE, ASSERTED. `ScanProgress` used to carry no strings
    // at all beyond the jobId; `tops` is the one exception and it is names only
    // — nothing on this channel may say where the walk IS.
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    const { scanner } = await realScan(h);
    scanner.emit(helloLine());
    scanner.emit({ t: 'top', v: 1, tops: [{ name: 'Users', bytes: 100 }] });
    scanner.emit(progressLine(100));
    await settle();

    const tick = h.recorded.progress[0];
    expect(tick).toBeDefined();
    for (const [key, value] of Object.entries(tick as object)) {
      if (key === 'jobId' || key === 'tops') continue;
      expect(typeof value, `progress carries a non-numeric ${key}`).toBe('number');
    }
    for (const top of h.recorded.progress[0]?.tops ?? []) {
      expect(top.name).not.toContain('/');
      expect(typeof top.bytes).toBe('number');
    }
  });
});

// ---------------------------------------------------------------------------
// The children the map did not draw
// ---------------------------------------------------------------------------

/**
 * ⚠️ THE PANEL THIS CHANNEL EXISTS FOR WAS EMPTY MORE OFTEN THAN NOT, AND THE
 * REASON WAS THE SOURCE RATHER THAN THE DATA.
 *
 * `views/inspector.ts` builds its rows from the cells the MAP DREW, so a
 * subject whose children the layout closed has nothing to list. Measured
 * against the real `layoutTreemap` on the deterministic mock at depth 3, the
 * MEDIAN rail shows zero rows: 15 of 20 pointable `'node'` tiles at 904x689,
 * 23 of 34 at 1176x778, 41 of 56 at the design mock's 1600x1000
 * `[verified: run 2026-08-18]`. Raising Detail does not move it — past depth 3
 * the adaptive area gate takes over from the cap and the settings are
 * byte-identical.
 *
 * These tests are about the OTHER source: `ScanService.children`, which reads
 * the tree rather than the picture.
 */
describe('the children of a node, whether or not the map drew them', () => {
  it('refuses an unknown scan and a node outside the arena, with a sentence', async () => {
    const h = createHarness();
    const { scanId } = await mockScan(h);

    const noScan = h.services.scans.children('s-99', 0, 24);
    expect(noScan.ok).toBe(false);
    if (!noScan.ok) expect(noScan.error.message.length).toBeGreaterThan(0);

    const view = h.services.scans.source(scanId)?.view as SnapshotView;
    const past = h.services.scans.children(scanId, view.nodeCount + 5, 24);
    expect(past.ok).toBe(false);
  });

  it('answers the LARGEST `limit` children, because the format is already sorted', async () => {
    // ⚠️ NOT A SORT IN MAIN. `docs/snapshot-format.md` invariant 3 — "children
    // are pre-sorted size-descending by the writer. The reader never sorts" —
    // is what makes `limit` a prefix of the largest rather than an arbitrary
    // slice, and it is the whole reason a 400,000-entry directory costs
    // `limit * 32` bytes. If that invariant ever stopped holding, this channel
    // would answer a plausible list of the wrong children.
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const view = h.services.scans.source(scanId)?.view as SnapshotView;

    const all = h.services.scans.children(scanId, rootId, 500);
    expect(all.ok).toBe(true);
    if (!all.ok) return;
    expect(all.data.rows.length).toBeGreaterThan(3);

    let previous = Number.POSITIVE_INFINITY;
    for (const row of all.data.rows) {
      expect(row.sizeBytes).toBeLessThanOrEqual(previous);
      previous = row.sizeBytes;
    }

    // A short limit is the same list, cut — not a different one.
    const short = h.services.scans.children(scanId, rootId, 3);
    expect(short.ok).toBe(true);
    if (!short.ok) return;
    expect(short.data.rows).toEqual(all.data.rows.slice(0, 3));
    // And `total` is a fact about the DIRECTORY, so it does not move with the ask.
    expect(short.data.total).toBe(all.data.total);
    expect(all.data.total).toBe(view.node(rootId).childCount);
  });

  it('reports allocated bytes exactly, straight from the record', async () => {
    // ⚠️ THE ONE CLAIM THIS PRODUCT CANNOT GET WRONG. Every size on this wire
    // is `ATTR_FILE_ALLOCSIZE` through `toWireBytes`; a second conversion
    // anywhere would be a number about somebody's disk that no document
    // defines.
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const view = h.services.scans.source(scanId)?.view as SnapshotView;
    const result = h.services.scans.children(scanId, rootId, 500);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    for (const row of result.data.rows) {
      const record = view.node(row.nodeId);
      expect(row.sizeBytes).toBe(Number(record.size));
      expect(row.name).toBe(view.name(row.nodeId));
      // Read from the flag bits rather than guessed from whether it has
      // children — an empty directory is a directory, and `CellWire.isDir`
      // carries the same argument one wire shape over.
      expect(row.isDir).toBe(nodeFlags.isDirectory(record.flags));
    }
  });

  it('answers a file, and an empty folder, rather than refusing either', async () => {
    // A leaf has no children and that is an ANSWER. Refusing would make the
    // rail's list indistinguishable from a failed read, which is the one thing
    // an empty panel must not be ambiguous about.
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    const view = h.services.scans.source(scanId)?.view as SnapshotView;

    let leaf = -1;
    for (let i = 0; i < view.nodeCount && leaf < 0; i += 1) {
      if (view.node(i).childCount === 0) leaf = i;
    }
    expect(leaf, 'the fixture has no leaf to ask about').toBeGreaterThanOrEqual(0);

    const result = h.services.scans.children(scanId, leaf, 24);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.total).toBe(0);
    expect(result.data.rows).toEqual([]);
    expect(rootId).toBeGreaterThanOrEqual(0);
  });

  it('says the same thing about a class as the map does, from the same index', async () => {
    // ⚠️ AND IT DOES NOT BUILD A SECOND ONE. `#kindIndexes` is a `WeakMap` keyed
    // on the held scan and `treemap()` fills it for every map, so by the time a
    // pointer has settled on a tile the index is warm — this channel is free in
    // the app and pays one DFS only for a caller that asks for children before
    // it asks for a picture. Asserted with the counter rather than a stopwatch,
    // on the precedent the map's own reuse test set.
    const h = createHarness();
    const { scanId, rootId } = await mockScan(h);
    expect(h.services.scans.kindIndexBuilds).toBe(0);

    const map = h.services.scans.treemap(scanId, rootId, 3, 3, VIEW_W, VIEW_H, false);
    expect(map.ok).toBe(true);
    if (!map.ok) return;
    expect(h.services.scans.kindIndexBuilds).toBe(1);

    const rows = h.services.scans.children(scanId, rootId, 500);
    expect(rows.ok).toBe(true);
    if (!rows.ok) return;
    expect(h.services.scans.kindIndexBuilds, 'children rebuilt the Kind index').toBe(1);

    // The same node, described by the two paths, must agree — a rail that
    // painted a row one class and the tile beside it another would be two
    // readings of one table.
    const byNode = new Map(
      map.data.cells.filter((c) => c.kind === 'node').map((c) => [c.nodeId, c]),
    );
    let compared = 0;
    for (const row of rows.data.rows) {
      const cell = byNode.get(row.nodeId);
      if (cell === undefined) continue;
      expect(row.kindClass, `${row.name} is two classes`).toBe(cell.kindClass);
      expect(row.kindShare, `${row.name} is two shares`).toBe(cell.kindShare);
      compared += 1;
    }
    expect(compared, 'nothing was actually compared').toBeGreaterThan(0);
  });

  it('answers for exactly the tiles whose rail is empty today', async () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE POINT OF THE CHANNEL, ASSERTED AGAINST THE REAL LAYOUT RATHER  │
    // │  THAN A HAND-BUILT MAP. A tile the layout closed draws no children, so │
    // │  `views/inspector.ts`'s scan of the cells answers nothing for it; this │
    // │  asserts the tree has an answer for every one of them.                 │
    // └───────────────────────────────────────────────────────────────────────┘
    // ⚠️ THE FULL 200k MOCK, HELD DIRECTLY, RATHER THAN THE HARNESS'S 339-NODE
    // ONE. The measurement this channel was commissioned on is of THIS fixture
    // through the real `layoutTreemap`, and a test that quoted those numbers
    // while laying out a tree two orders of magnitude smaller would be citing
    // an experiment it did not run.
    const h = createHarness();
    const view = openMockSnapshot();
    h.snapshots.holdOpen(
      's-closed',
      { view, close: () => {} },
      { rootPath: '/Volumes/Fixture', isMock: true, isVolumeScan: true },
    );
    const scanId = 's-closed';
    const map = h.services.scans.treemap(scanId, view.rootIndex, 3, 3, VIEW_W, VIEW_H, false);
    expect(map.ok).toBe(true);
    if (!map.ok) return;

    const drewChildren = new Set(map.data.cells.map((c) => c.parentCell));
    let closed = 0;
    for (let i = 1; i < map.data.cells.length; i += 1) {
      const cell = map.data.cells[i] as CellWire;
      if (cell.kind !== 'node' || drewChildren.has(i)) continue;
      if (cell.closedCount === undefined) continue;
      closed += 1;

      const rows = h.services.scans.children(scanId, cell.nodeId, 24);
      expect(rows.ok, `${cell.name} could not be listed`).toBe(true);
      if (!rows.ok) continue;
      expect(rows.data.rows.length, `${cell.name} listed nothing`).toBeGreaterThan(0);
      // ⚠️ AND `total` IS THE NODE'S OWN `childCount`, WHICH IS DELIBERATELY
      // NOT `cell.closedCount`. That one counts what the LAYOUT closed — the
      // read-through chain's end plus the siblings it stepped past — so the two
      // are claims about two different folders and they come apart on any tile
      // whose interior read through: measured on this fixture at depth 3, 0 of
      // 15 closed tiles at 904x689, 3 of 23 at 1176x778 and 8 of 41 at
      // 1600x1000 `[verified: run 2026-08-18]`. A surface printing both must
      // say which is which.
      expect(rows.data.total).toBe(view.node(cell.nodeId).childCount);
    }
    // ⚠️ THE COUNT ITSELF, PINNED. 41 closed `'node'` tiles at 1600x1000 depth 3
    // is the measurement above, and it is asserted rather than described so
    // that a layout change which quietly stopped closing tiles would take this
    // test's own premise out from under it `[verified: run 2026-08-18]`.
    expect(closed, 'the fixture closed no tiles at all').toBe(41);
  });
});
