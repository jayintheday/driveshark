/**
 * app-collector-delete.test.ts — the deletion state machine, and the property
 * that matters more than all the others put together.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ `trash` IS NEVER CALLED AFTER A CHECK THAT DID NOT PASS. ⚠️⚠️        │
 * │                                                                          │
 * │  Everything else in this file is a state machine test. That one line is  │
 * │  the reason the file exists. AGENTS.md: "the user's real disk is never   │
 * │  the deletion test subject", which means the ONLY place this behaviour   │
 * │  can be checked is here, against fakes — there is no safe way to find    │
 * │  out later. So the trash capability RECORDS EVERY CALL and several tests │
 * │  below assert the recording is empty.                                    │
 * │                                                                          │
 * │  Note what this cannot vouch for, stated rather than assumed: that       │
 * │  `shell.trashItem` does what it says, and that the real scanner's `stat` │
 * │  reports flags correctly. Both are verified by launching against a       │
 * │  generated fixture tree — see this agent's report.                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import { describe, expect, it } from 'vitest';
import { Collector, isInside, trashVolumeFor, type LiveStat } from '../src/main/collector.js';
import {
  chunkPaths,
  parseStatOutput,
  readStatEntry,
  sameObject,
  type ReStatEntry,
  type ReStatResult,
} from '../src/main/re-stat.js';
import type { CollectorState, ScanReady } from '../src/shared/ipc.js';
import { createHarness, doneOutcome, helloLine, settle, type Harness } from './support/services.js';

// ---------------------------------------------------------------------------
// A collector wired entirely to fakes
// ---------------------------------------------------------------------------

interface Rig {
  collector: Collector;
  /** Every path `trash` was asked to remove, in order. ⚠️ Asserted EMPTY a lot. */
  trashed: string[];
  /** Every batch the re-stat was asked about. */
  asked: string[][];
  pushed: CollectorState[];
  harness: Harness;
  /** Called by `runDelete`: everything after this is the deletion's own read. */
  endStaging: () => void;
}

/** What one path should look like when the re-stat is run. */
type LiveAnswer = Partial<Omit<Extract<ReStatEntry, { exists: true }>, 'path' | 'exists'>> & {
  missing?: true;
};

function live(answer: LiveAnswer = {}): (path: string) => ReStatEntry {
  return (path) =>
    answer.missing === true
      ? { path, exists: false, error: 'No such file or directory' }
      : {
          path,
          exists: true,
          allocatedBytes: answer.allocatedBytes ?? 1024,
          apparentBytes: answer.apparentBytes ?? 1024,
          device: answer.device ?? 1,
          inode: answer.inode ?? 42,
          immutable: answer.immutable ?? false,
          restricted: answer.restricted ?? false,
          isMountPoint: answer.isMountPoint ?? false,
          deletable: answer.deletable ?? true,
        };
}

function createRig(options: {
  /** Per-path answers. A path with no entry is deliberately NOT answered about. */
  answers?: Record<string, LiveAnswer>;
  /**
   * Answers that only apply once staging is done.
   *
   * ⚠️ THIS IS WHAT MAKES A SWAP TESTABLE AT ALL. The collector records what a
   * row IS when it is staged, and compares that against a fresh read at
   * deletion. A rig that gave the same answer to both reads could never produce
   * a difference, so it could never exercise the check that saves a file.
   */
  afterStaging?: Record<string, LiveAnswer>;
  /** Make the whole re-stat fail, as a timeout or a missing binary would. */
  reStatThrows?: boolean;
  /** Do not wire a re-stat capability at all. */
  noReStat?: boolean;
  trashThrowsOn?: Set<string>;
  volumeRoots?: string[];
} = {}): Rig {
  const harness = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
  const trashed: string[] = [];
  const asked: string[][] = [];
  const pushed: CollectorState[] = [];
  /** Flipped by `runDelete` once every row has been staged. */
  let staged = false;

  const collector = new Collector({
    jobs: harness.services.jobs,
    scans: harness.services.scans,
    onChanged: (state) => pushed.push(state),
    realpath: async (p) => p,
    stat: async (): Promise<LiveStat> => ({
      exists: true,
      sizeBytes: 1024,
      isDirectory: false,
      immutable: false,
    }),
    ...(options.noReStat === true
      ? {}
      : {
          reStat: async (paths: readonly string[]): Promise<ReStatResult> => {
            // Staging captures identities through this same capability, so the
            // FIRST calls belong to staging and everything after `staged` is
            // flipped belongs to the deletion.
            const phase: 'stage' | 'delete' = staged ? 'delete' : 'stage';
            if (phase === 'delete') asked.push([...paths]);
            if (options.reStatThrows === true && phase === 'delete') {
              throw new Error('stat did not answer in time');
            }
            const byPath = new Map<string, ReStatEntry>();
            for (const path of paths) {
              const answer =
                phase === 'delete'
                  ? (options.afterStaging?.[path] ?? options.answers?.[path])
                  : options.answers?.[path];
              // ⚠️ NO ENTRY MEANS NOT ANSWERED ABOUT, which is a real case: the
              // scanner drops any operand beginning with `--`. The collector
              // must refuse such a row rather than assume it is live.
              if (answer === undefined && options.answers !== undefined) continue;
              byPath.set(path, live(answer ?? {})(path));
            }
            return { byPath, violations: 0 };
          },
        }),
    trash: async (path: string) => {
      if (options.trashThrowsOn?.has(path) === true) throw new Error('the Trash refused');
      trashed.push(path);
    },
    homeDir: '/Users/tester',
    volumeRoots: options.volumeRoots ?? [],
  });

  return { collector, trashed, asked, pushed, harness, endStaging: () => { staged = true; } };
}

/** Stage paths through the allowlisted drop route, which takes paths directly. */
async function stage(rig: Rig, paths: string[]): Promise<void> {
  const result = await rig.collector.addDropped(paths);
  expect(result.ok, 'staging was refused').toBe(true);
}

/** Run a deletion to completion and hand back the final state. */
async function runDelete(rig: Rig): Promise<CollectorState> {
  rig.endStaging();
  const started = await rig.collector.emptyCollector();
  expect(started.ok, 'the deletion refused to start').toBe(true);
  await settle(20);
  return rig.collector.state();
}

const byId = (state: CollectorState, name: string) =>
  state.items.find((item) => item.name === name);

// ---------------------------------------------------------------------------
// Every item state is reachable
// ---------------------------------------------------------------------------

describe('the delete job', () => {
  it('moves an ordinary file to the Trash and drops its row', async () => {
    const rig = createRig({ answers: { '/data/one.bin': {} } });
    await stage(rig, ['/data/one.bin']);
    const state = await runDelete(rig);

    expect(rig.trashed).toEqual(['/data/one.bin']);
    // A trashed row leaves the collector: it is gone from the disk and there is
    // nothing left to stage. The OUTCOME is what reports it.
    expect(state.items).toHaveLength(0);
    expect(state.lastOutcome).toMatchObject({ trashed: 1, bytesTrashed: 1024 });
  });

  it('reaches every terminal state, and each one describes what really happened', async () => {
    // ⚠️ ONE DELETION, SEVEN OUTCOMES, because that is the case a per-state test
    // cannot cover: a batch where some rows go and others do not is the normal
    // deletion, and it is where a state machine that shares a variable between
    // iterations goes wrong.
    const rig = createRig({
      answers: {
        '/data/ok.bin': {},
        '/data/locked.bin': { immutable: true },
        '/data/sip.bin': { restricted: true },
        '/data/mount.bin': { isMountPoint: true },
        '/data/vanished.bin': { missing: true },
        '/data/swapped.bin': {},
        '/data/refuses.bin': {},
      },
      // ⚠️ SAME PATH, SAME SIZE, DIFFERENT INODE. This is the case the size
      // comparison alone cannot see: the file was replaced between staging and
      // confirming by a different file of exactly the same size. Only the
      // identity captured at staging time makes it detectable.
      afterStaging: { '/data/swapped.bin': { inode: 999 } },
      trashThrowsOn: new Set(['/data/refuses.bin']),
    });
    await stage(rig, [
      '/data/ok.bin',
      '/data/locked.bin',
      '/data/sip.bin',
      '/data/mount.bin',
      '/data/vanished.bin',
      '/data/swapped.bin',
      '/data/refuses.bin',
    ]);

    const state = await runDelete(rig);

    expect(byId(state, 'swapped.bin')?.state).toBe('skipped-changed');
    expect(byId(state, 'locked.bin')?.state).toBe('refused');
    expect(byId(state, 'locked.bin')?.refusal).toBe('immutable');
    expect(byId(state, 'sip.bin')?.state).toBe('refused');
    expect(byId(state, 'mount.bin')?.state).toBe('refused');
    expect(byId(state, 'mount.bin')?.refusal).toBe('mount-point');
    expect(byId(state, 'vanished.bin')?.state).toBe('gone');
    expect(byId(state, 'refuses.bin')?.state).toBe('failed');

    // ⚠️ ONLY THE ONE THAT ACTUALLY WENT. Six rows were staged and did not
    // reach the Trash; exactly one did, and it is the only one `trash` saw.
    expect(rig.trashed).toEqual(['/data/ok.bin']);

    const outcome = state.lastOutcome;
    expect(outcome).toMatchObject({
      trashed: 1,
      gone: 1,
      failed: 1,
      refused: 3,
      skippedChanged: 1,
    });
    // ⚠️ THE BYTES ARE THE TRASHED ROW'S ALONE. Counting a refused row's bytes
    // into the reclaimed total is the lie by arithmetic `shared/ipc.ts` names.
    expect(outcome?.bytesTrashed).toBe(1024);
  });

  it('leaves a file that changed under it alone, and says so', async () => {
    // ⚠️ THE STALE-MAP CHECK, WHICH IS THE ONE THAT SAVES A FILE. AGENTS.md:
    // "a snapshot can be minutes old and the file may have moved, grown or
    // gone. Deleting from a stale map is how a utility destroys the wrong
    // thing." The row was staged at 1024 bytes and is now 4096.
    const rig = createRig({
      answers: { '/data/grew.bin': {} },
      // Staged at 1024 bytes, and 4096 by the time the user confirms.
      afterStaging: { '/data/grew.bin': { allocatedBytes: 4096 } },
    });
    await stage(rig, ['/data/grew.bin']);
    const state = await runDelete(rig);

    expect(byId(state, 'grew.bin')?.state).toBe('skipped-changed');
    expect(rig.trashed).toEqual([]);
    expect(state.lastOutcome).toMatchObject({ skippedChanged: 1, trashed: 0 });
  });
});

// ---------------------------------------------------------------------------
// The property the whole file exists for
// ---------------------------------------------------------------------------

describe('nothing reaches the Trash without a check that passed', () => {
  it('deletes NOTHING when the re-stat fails outright', async () => {
    // ⚠️ FAILS CLOSED. A re-stat that timed out or a scanner that is not there
    // is "the check could not be performed", and there is no reading of that
    // which permits proceeding.
    const rig = createRig({ reStatThrows: true, answers: {} });
    await stage(rig, ['/data/one.bin', '/data/two.bin']);
    await runDelete(rig);

    expect(rig.trashed).toEqual([]);
    // And the job says so rather than reporting a quiet success.
    const jobs = rig.harness.services.jobs.list();
    expect(jobs.find((job) => job.kind === 'delete')?.state).toBe('failed');
  });

  it('refuses to START a deletion when no re-stat capability is wired', async () => {
    // ⚠️ NO FALLBACK TO `lstat`, AND THIS IS THE ASSERTION THAT PINS IT. Node's
    // fs.Stats has no `flags` on macOS [verified: run], so an lstat fallback
    // would report every locked and SIP-protected file as deletable — a check
    // removed while still returning a value.
    const rig = createRig({ noReStat: true });
    await stage(rig, ['/data/one.bin']);

    const started = await rig.collector.emptyCollector();
    expect(started.ok).toBe(false);
    expect(rig.trashed).toEqual([]);
  });

  it('refuses a row the re-stat did not answer about, rather than assuming it is live', async () => {
    // The scanner silently drops any operand beginning with `--`
    // [verified: source], so a result can be shorter than the request. A row
    // with no answer is refused.
    const rig = createRig({ answers: { '/data/answered.bin': {} } });
    await stage(rig, ['/data/answered.bin', '/data/--unanswered.bin']);
    const state = await runDelete(rig);

    expect(byId(state, '--unanswered.bin')?.state).toBe('refused');
    expect(rig.trashed).toEqual(['/data/answered.bin']);
  });

  it('never trashes a path the guard refuses, even when the re-stat was happy', async () => {
    // ⚠️ THE GUARD RUNS AGAIN AT DELETION TIME, and this is why: its CONTEXT
    // moves. `/Volumes/Backup` was an ordinary directory when it was staged and
    // is a volume root by the time the user confirms, because a disk was
    // plugged in. The re-stat says the path is perfectly healthy; the guard
    // says it is a volume root.
    const rig = createRig({
      answers: { '/Volumes/Backup': {}, '/data/fine.bin': {} },
      volumeRoots: ['/Volumes/Backup'],
    });
    await stage(rig, ['/Volumes/Backup', '/data/fine.bin']);
    const state = await runDelete(rig);

    expect(byId(state, 'Backup')?.state).toBe('refused');
    expect(byId(state, 'Backup')?.refusal).toBe('volume-root');
    expect(rig.trashed).toEqual(['/data/fine.bin']);
  });

  it('asks about the whole batch in ONE re-stat, before touching anything', async () => {
    // ⚠️ ONE SPAWN, NOT ONE PER ITEM, and the reason is the WINDOW rather than
    // the cost: per-item checks would be spread across the deletion, so the
    // last item's check would happen after the first had already moved. A
    // re-stat is a claim about now.
    const rig = createRig({
      answers: { '/data/a.bin': {}, '/data/b.bin': {}, '/data/c.bin': {} },
    });
    await stage(rig, ['/data/a.bin', '/data/b.bin', '/data/c.bin']);
    await runDelete(rig);

    expect(rig.asked).toHaveLength(1);
    expect(rig.asked[0]).toEqual(['/data/a.bin', '/data/b.bin', '/data/c.bin']);
    expect(rig.trashed).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// What happens to the numbers afterwards
// ---------------------------------------------------------------------------

describe('after a deletion', () => {
  it('marks the held summary stale rather than recomputing it', async () => {
    // ⚠️ THE SNAPSHOT IS IMMUTABLE AND NO ARENA SURGERY IS ATTEMPTED. Every
    // figure stays exactly what was measured and the summary says it has aged.
    const h = createHarness({ scannerBinary: '/vendor/driveshark-scan' });
    await h.services.volumes.refresh();
    const volumeId = h.services.volumes.current()[0]?.volumeId as string;
    await h.services.scans.startScan(volumeId);
    await settle();
    const scanner = h.scanners[h.scanners.length - 1];
    scanner?.emit(helloLine());
    scanner?.finish(doneOutcome('/tmp/one.dsks'));
    await settle(12);

    const first = h.recorded.ready[0] as ScanReady;
    expect(first.stale).toBe(false);

    const before = h.recorded.ready.length;
    h.services.scans.markStale();

    expect(h.recorded.ready).toHaveLength(before + 1);
    const restated = h.recorded.ready[h.recorded.ready.length - 1] as ScanReady;
    expect(restated.stale).toBe(true);
    // ⚠️ EVERY OTHER NUMBER IS UNCHANGED. Honest staleness beats invented
    // freshness, and a summary that quietly adjusted its own totals would be
    // the invented kind.
    expect(restated.attributedBytes).toBe(first.attributedBytes);
    expect(restated.hiddenBytes).toBe(first.hiddenBytes);
    expect(restated.entriesTotal).toBe(first.entriesTotal);
  });

  it('says nothing when there is no summary to age', () => {
    // A deletion of dropped files with no scan open. Re-pushing a summary that
    // was never sent would put a result screen up over nothing.
    const h = createHarness();
    h.services.scans.markStale();
    expect(h.recorded.ready).toHaveLength(0);
  });

  it('pushes the changed collector so the strip stops showing what was removed', async () => {
    const rig = createRig({ answers: { '/data/one.bin': {} } });
    await stage(rig, ['/data/one.bin']);
    const before = rig.pushed.length;
    await runDelete(rig);
    expect(rig.pushed.length).toBeGreaterThan(before);
    expect(rig.pushed[rig.pushed.length - 1]?.items).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Staging refusals
// ---------------------------------------------------------------------------

describe('staging refuses what may never be deleted', () => {
  it('refuses to stage anything from a mock scan', async () => {
    // ⚠️ AT STAGING, NOT AT DELETION. Mock paths are fiction; refusing at `add`
    // means the fiction never becomes a row that looks stageable.
    const h = createHarness();
    await h.services.volumes.refresh();
    const volumeId = h.services.volumes.current()[0]?.volumeId as string;
    await h.services.scans.startScan(volumeId);
    h.clock.drain();
    const ready = h.recorded.ready[0] as ScanReady;

    const rig = createRig();
    const result = await rig.collector.add(ready.scanId, [ready.rootId]);
    expect(result.ok).toBe(false);
    expect(rig.collector.state().items).toHaveLength(0);
  });

  it('refuses a row that is inside another staged row, and keeps it visible', async () => {
    // ⚠️ REFUSED, NOT DEDUPLICATED. The row stays so nothing the user added
    // disappears without explanation; it is refused so the total does not count
    // the same bytes twice.
    const rig = createRig();
    await stage(rig, ['/data/photos']);
    await stage(rig, ['/data/photos/holiday.jpg']);

    const state = rig.collector.state();
    expect(state.items).toHaveLength(2);
    expect(byId(state, 'holiday.jpg')?.refusal).toBe('inside-another-item');
    // The headline counts the folder once and the file not at all.
    expect(state.totalBytes).toBe(1024);
    expect(state.refusedCount).toBe(1);
  });

  it('does not refuse a SIBLING whose name merely starts the same way', async () => {
    // ⚠️ THE TRAILING SEPARATOR IS LOAD-BEARING. A plain `startsWith` would
    // make `/data/photos-old` look like it is inside `/data/photos`, refusing a
    // sibling for a reason no user could work out.
    const rig = createRig();
    await stage(rig, ['/data/photos']);
    await stage(rig, ['/data/photos-old']);

    const state = rig.collector.state();
    expect(byId(state, 'photos-old')?.refusal).toBeNull();
    expect(state.totalBytes).toBe(2048);
  });

  it('stages the same path once, however many times it is dropped', async () => {
    const rig = createRig();
    await stage(rig, ['/data/one.bin']);
    await stage(rig, ['/data/one.bin']);
    expect(rig.collector.state().items).toHaveLength(1);
  });

  it('stages a dropped row with no node id, because a drop never had one', async () => {
    // ⚠️ `-1`, NOT 0. Node 0 is the ROOT of a snapshot, so a "no node here"
    // that defaulted to zero would make ⌥⌫ over the root tile un-stage a file
    // dragged in from Finder — two unrelated things joined by a coerced value.
    const rig = createRig();
    await stage(rig, ['/data/one.bin']);
    expect(rig.collector.state().items[0]?.nodeId).toBe(-1);
  });

  it('refuses to empty a collector holding nothing deletable', async () => {
    const rig = createRig();
    await stage(rig, ['/data/photos']);
    await stage(rig, ['/data/photos/inside.bin']);
    // Remove the only deletable row, leaving one refused row behind.
    rig.collector.remove([rig.collector.state().items[0]?.itemId as string]);

    const started = await rig.collector.emptyCollector();
    expect(started.ok).toBe(false);
    expect(rig.trashed).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The node id a row carries, and when it stops meaning anything
// ---------------------------------------------------------------------------

/**
 * Land a REAL scan on the rig's harness and hand back its ids.
 *
 * ⚠️ REAL RATHER THAN MOCK, BECAUSE `add` REFUSES A MOCK SCAN OUTRIGHT. The rig
 * is built with a scanner binary, so driving the fake scanner to `done` is what
 * produces a scan whose nodes may be staged at all.
 */
async function landScan(rig: Rig): Promise<{ scanId: string; rootId: number }> {
  const h = rig.harness;
  await h.services.volumes.refresh();
  const volumeId = h.services.volumes.current()[0]?.volumeId as string;
  const started = await h.services.scans.startScan(volumeId);
  expect(started.ok, 'the scan refused to start').toBe(true);
  await settle();
  const scanner = h.scanners[h.scanners.length - 1];
  scanner?.emit(helloLine());
  scanner?.finish(doneOutcome(`/tmp/scan-${h.scanners.length}.dsks`));
  await settle();
  const ready = h.recorded.ready[h.recorded.ready.length - 1] as ScanReady;
  return { scanId: ready.scanId, rootId: ready.rootId };
}

describe('the node id a staged row carries', () => {
  it('echoes the arena id, so the map can find the row for the tile under the cursor', async () => {
    const rig = createRig();
    const { scanId } = await landScan(rig);
    expect((await rig.collector.add(scanId, [1])).ok).toBe(true);

    const row = rig.collector.state().items[0];
    expect(row?.nodeId).toBe(1);
    // It is an ECHO, not a second handle: `itemId` is still what removes a row.
    expect(row?.itemId.length).toBeGreaterThan(0);
  });

  it('goes quiet when a rescan renumbers the arena, and takes nothing else with it', async () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE RESCAN SEMANTICS, PINNED. Nothing clears the staged set when a │
    // │  new scan lands — deliberately, because a list somebody assembled must │
    // │  not empty itself because they pressed ⌘R — and the arena is           │
    // │  renumbered by every scan. So the row SURVIVES and its index STOPS     │
    // │  MEANING ANYTHING, and reporting the old number would let ⌥⌫ un-stage  │
    // │  whatever now happens to sit at it.                                    │
    // └───────────────────────────────────────────────────────────────────────┘
    const rig = createRig();
    const { scanId } = await landScan(rig);
    expect((await rig.collector.add(scanId, [1])).ok).toBe(true);
    const before = rig.collector.state().items[0];
    expect(before?.nodeId).toBe(1);

    // A second scan replaces the held snapshot. The first scanId stops
    // resolving — `snapshot-store.ts` holds exactly one.
    await landScan(rig);
    const after = rig.collector.state().items[0];

    expect(rig.collector.state().items, 'the rescan emptied the collector').toHaveLength(1);
    expect(after?.itemId, 'the row was replaced rather than kept').toBe(before?.itemId);
    expect(after?.nodeId, 'a renumbered index was still reported').toBe(-1);
    // ⚠️ AND NOTHING ELSE DEGRADED. Only the join goes quiet: the row still
    // says what it is, where it is and how big it is, because the deletion runs
    // off the resolved path and a fresh re-stat and never consulted the index.
    expect(after?.name).toBe(before?.name);
    expect(after?.displayPath).toBe(before?.displayPath);
    expect(after?.sizeBytes).toBe(before?.sizeBytes);
    expect(after?.refusal).toBe(before?.refusal);
  });

  it('still deletes a row whose index went quiet', async () => {
    // The proof that `-1` costs nothing but the join. A row staged before a
    // rescan is still a row, and emptying the collector still trashes it.
    const rig = createRig();
    const { scanId } = await landScan(rig);
    expect((await rig.collector.add(scanId, [1])).ok).toBe(true);
    const path = rig.collector.state().items[0]?.displayPath;
    expect(path).toBeDefined();

    await landScan(rig);
    expect(rig.collector.state().items[0]?.nodeId).toBe(-1);

    const state = await runDelete(rig);
    expect(rig.trashed).toHaveLength(1);
    expect(state.items).toHaveLength(0);
    expect(state.lastOutcome).toMatchObject({ trashed: 1 });
  });

  it('re-points the index when the same path is staged again from the new scan', async () => {
    // ⚠️ WITHOUT THIS THE `-1` WOULD BE PERMANENT FOR THAT ROW. Same path twice
    // is still one row, so the user's natural way to say "yes, that one" after
    // a rescan — pressing ⌫ on the tile again — would otherwise be swallowed by
    // the dedupe and leave a row the map can never reach again.
    const rig = createRig();
    const first = await landScan(rig);
    expect((await rig.collector.add(first.scanId, [1])).ok).toBe(true);
    const itemId = rig.collector.state().items[0]?.itemId;

    const second = await landScan(rig);
    expect(rig.collector.state().items[0]?.nodeId).toBe(-1);

    expect((await rig.collector.add(second.scanId, [1])).ok).toBe(true);
    const state = rig.collector.state();
    expect(state.items, 'the re-stage added a duplicate row').toHaveLength(1);
    expect(state.items[0]?.itemId, 'the original row was replaced').toBe(itemId);
    expect(state.items[0]?.nodeId).toBe(1);
  });

  it('never lets a dropped row borrow an index from the scan that happens to be open', async () => {
    // ⚠️ A DROP HAS NO NODE EVEN WHEN A SCAN IS OPEN. The file came from Finder,
    // outside every scan, so there is nothing to echo — and `-1` here is what
    // stops ⌥⌫ over some unrelated tile from matching it.
    const rig = createRig();
    await landScan(rig);
    await stage(rig, ['/data/dropped.bin']);
    expect(rig.collector.state().items[0]?.nodeId).toBe(-1);
  });
});

// ---------------------------------------------------------------------------
// The pure halves
// ---------------------------------------------------------------------------

describe('reading the scanner`s stat output', () => {
  const statLine = (entries: unknown[]): string =>
    `${JSON.stringify({ v: 1, t: 'hello', protocolVersion: 1, binary: '/x', pid: 1, capabilities: { cloneMapping: false, fullDiskAccess: 'denied' } })}\n${JSON.stringify({ v: 1, t: 'stat', entries })}\n`;

  it('reads a live entry into the shape the collector consumes', () => {
    const result = parseStatOutput(
      statLine([
        {
          path: '/data/one.bin',
          exists: true,
          device: 16777231,
          inode: 191055404,
          allocated: 4096,
          apparent: 5,
          linkCount: 1,
          isDirectory: false,
          isSymlink: false,
          isMountPoint: false,
          flags: 0,
          immutable: false,
          restricted: false,
          dataless: false,
          deletable: true,
        },
      ]),
    );
    expect(result.violations).toBe(0);
    expect(result.byPath.get('/data/one.bin')).toMatchObject({
      exists: true,
      allocatedBytes: 4096,
      apparentBytes: 5,
      device: 16777231,
      inode: 191055404,
    });
  });

  it('reads a missing path as four keys and nothing else', () => {
    // ⚠️ THE OTHER ELEVEN FIELDS ARE ABSENT, NOT NULL [verified: source and
    // run]. Modelling this as one flat optional-everything record would let a
    // caller read `immutable` off a missing file and get `undefined`, which is
    // falsy, which is "go ahead and delete it".
    const result = parseStatOutput(
      statLine([{ path: '/gone', exists: false, errno: 2, error: 'No such file or directory' }]),
    );
    expect(result.byPath.get('/gone')).toEqual({
      path: '/gone',
      exists: false,
      error: 'No such file or directory',
    });
  });

  it('refuses an entry whose shape surprises it rather than defaulting a flag', () => {
    // ⚠️ A DEFAULTED `immutable: false` IS NOT A MISSING REFINEMENT — IT IS A
    // DELETION THE GUARD WAS SUPPOSED TO STOP. Every one of these is dropped.
    const bad: unknown[] = [
      { path: '/x', exists: true, device: 1, inode: 1, allocated: 1, apparent: 1 },
      { path: '/x', exists: true, device: 1, inode: 1, allocated: -1, apparent: 1, immutable: false, restricted: false, isMountPoint: false, deletable: true },
      { path: '', exists: true },
      { exists: true },
      { path: '/x' },
      null,
      'not an object',
    ];
    for (const entry of bad) {
      expect(readStatEntry(entry), JSON.stringify(entry)).toBeNull();
    }
  });

  it('counts a line it cannot read rather than skipping it silently', () => {
    // docs/scanner-contract.md: "a parser that skips garbage is a parser that
    // will one day skip a real message".
    const result = parseStatOutput('{"v":1,"t":"nonsense"}\nnot json at all\n');
    expect(result.violations).toBe(2);
    expect(result.byPath.size).toBe(0);
  });

  it('puts every path in exactly one chunk, and no chunk over budget', () => {
    const paths = Array.from({ length: 50 }, (_, i) => `/data/${'x'.repeat(20)}/${i}.bin`);
    const chunks = chunkPaths(paths, 256);
    expect(chunks.flat()).toEqual(paths);
    for (const chunk of chunks) {
      const bytes = chunk.reduce((sum, p) => sum + Buffer.byteLength(p, 'utf8') + 1, 0);
      // A single path longer than the budget still gets its own chunk rather
      // than being dropped — the alternative loses a file from the check.
      expect(chunk.length === 1 || bytes <= 256).toBe(true);
    }
    expect(chunks.length).toBeGreaterThan(1);
  });

  it('calls two objects the same only when device, inode AND size all agree', () => {
    const base = { device: 1, inode: 2, allocatedBytes: 3 };
    expect(sameObject(base, { ...base })).toBe(true);
    expect(sameObject(base, { ...base, device: 9 })).toBe(false);
    expect(sameObject(base, { ...base, inode: 9 })).toBe(false);
    expect(sameObject(base, { ...base, allocatedBytes: 9 })).toBe(false);
  });
});

describe('naming the Trash a row would go to', () => {
  it('picks the LONGEST matching volume root, not the first', () => {
    // ⚠️ VOLUME ROOTS NEST. `/` is a prefix of `/System/Volumes/Data`, so a
    // first-match rule would answer "the startup disk" for every file on every
    // external drive — and tell somebody their file is recoverable from a Trash
    // it is not in.
    const roots = ['/', '/System/Volumes/Data', '/Volumes/Backup'];
    expect(trashVolumeFor('/System/Volumes/Data/Users/x/a.bin', roots)).toBe(
      trashVolumeFor('/System/Volumes/Data', roots),
    );
    expect(trashVolumeFor('/Volumes/Backup/a.bin', roots)).toBe('Backup');
  });

  it('answers null when it was handed no roots, rather than guessing', () => {
    expect(trashVolumeFor('/data/one.bin', [])).toBeNull();
  });

  it('does not treat a sibling directory as being on a volume', () => {
    expect(trashVolumeFor('/Volumes/BackupOld/a.bin', ['/Volumes/Backup'])).toBeNull();
  });
});

describe('containment', () => {
  it('is true for a descendant and false for a same-prefixed sibling', () => {
    expect(isInside('/a/b/c.bin', '/a/b')).toBe(true);
    expect(isInside('/a/b-old/c.bin', '/a/b')).toBe(false);
    // A path is not inside itself: staging one thing twice is deduplication's
    // job, and calling it containment would refuse the original row.
    expect(isInside('/a/b', '/a/b')).toBe(false);
  });
});
