/**
 * services.ts — an `AppServices` built entirely out of stubs, plus a scanner
 * you can write the script for.
 *
 * Not a test file (vitest collects `*.test.ts` only), and deliberately not a
 * mocking framework: every capability that needs Electron, Node or a child
 * process is already an injected function, so a "mock" here is a function that
 * records what it was asked. That is the payoff of `main/ipc.ts` injecting
 * rather than importing — the handler table, the scan orchestration, the job
 * registry, the snapshot lifecycle and the collector are all exercised for
 * real, with only the OS at the edges replaced.
 *
 * ⚠️ `trash` THROWS RATHER THAN RECORDING. AGENTS.md is unambiguous that the
 * user's real disk is never the deletion test subject, and a stub that silently
 * succeeded would let a test assert a deletion "worked" against a function that
 * did nothing — the shape of test that makes a write path look covered while
 * proving nothing. Any test needing a successful trash overrides it explicitly.
 */

import {
  openMockSnapshot,
  type ParsedLine,
  type SnapshotView,
} from '@driveshark/engine';
import type { RunningScan, ScanOutcome } from '@driveshark/engine/node';
import { Collector } from '../../src/main/collector.js';
import { FullDiskAccess } from '../../src/main/fda.js';
import { JobRegistry } from '../../src/main/jobs.js';
import { PrefsStore } from '../../src/main/prefs.js';
import { ScanService, type Schedule } from '../../src/main/scan-service.js';
import { SnapshotStore, type SnapshotOpener } from '../../src/main/snapshot-store.js';
import { VolumeService, mockEnumerator } from '../../src/main/volumes.js';
import type { AppServices } from '../../src/main/handlers.js';
import type {
  AboutInfo,
  CollectorState,
  Job,
  Prefs,
  ScanProgress,
  ScanReady,
} from '../../src/shared/ipc.js';

/** Everything the harness recorded, for assertions. */
export interface Recorded {
  jobs: Job[];
  progress: ScanProgress[];
  ready: ScanReady[];
  collector: CollectorState[];
  volumes: unknown[];
  revealed: string[];
  terminals: string[];
  fits: { screen: string; height: number }[];
}

/**
 * A clock a test drives by hand.
 *
 * ⚠️ NOT `vi.useFakeTimers()`, ON PURPOSE. `scan-service.ts` takes `schedule` as
 * a capability precisely so a mock scan can be stepped without a timer at all —
 * which means these tests are not testing that vitest's timer shim behaves,
 * they are testing the service. It also makes ordering assertions exact:
 * `step()` runs every callback that is due and nothing else can interleave.
 */
export class ManualClock {
  #pending: (() => void)[] = [];

  readonly schedule: Schedule = (fn) => {
    this.#pending.push(fn);
    return () => {
      const index = this.#pending.indexOf(fn);
      if (index !== -1) this.#pending.splice(index, 1);
    };
  };

  /** Run everything currently queued. Callbacks queued BY those run next time. */
  step(): number {
    const due = this.#pending;
    this.#pending = [];
    for (const fn of due) fn();
    return due.length;
  }

  /** Run until nothing is left, or `limit` rounds have passed. */
  drain(limit = 100): void {
    for (let i = 0; i < limit && this.step() > 0; i += 1) {
      /* keep stepping */
    }
  }

  get pending(): number {
    return this.#pending.length;
  }
}

/**
 * A `driveshark-scan` a test writes the script for.
 *
 * ⚠️ IT IMPLEMENTS THE ENGINE'S `RunningScan` RATHER THAN A SIMPLIFIED SHAPE,
 * which is what makes it worth having: `scan-service.ts` consumes `events` as an
 * async iterable and only then awaits `done`, so a fake that resolved `done`
 * early — or ended `events` late — would pass tests the real engine would fail.
 * The ordering here is the engine's ordering.
 */
export class FakeScanner implements RunningScan {
  readonly #queue: ParsedLine[] = [];
  readonly #waiting: ((r: IteratorResult<ParsedLine>) => void)[] = [];
  #ended = false;
  #resolveDone: ((outcome: ScanOutcome) => void) | undefined;
  cancelled = false;
  readonly pid = 4242;

  readonly done = new Promise<ScanOutcome>((resolve) => {
    this.#resolveDone = resolve;
  });

  readonly events: AsyncIterable<ParsedLine> = {
    [Symbol.asyncIterator]: () => ({
      next: async (): Promise<IteratorResult<ParsedLine>> => {
        const item = this.#queue.shift();
        if (item !== undefined) return { value: item, done: false };
        if (this.#ended) return { value: undefined, done: true };
        return new Promise((resolve) => this.#waiting.push(resolve));
      },
    }),
  };

  /** Push one line, as the scanner would. */
  emit(event: ParsedLine): void {
    if (this.#ended) return;
    const waiter = this.#waiting.shift();
    if (waiter !== undefined) {
      waiter({ value: event, done: false });
      return;
    }
    this.#queue.push(event);
  }

  /** End the stream and settle the outcome, in that order — as the engine does. */
  finish(outcome: Partial<ScanOutcome> = {}): void {
    this.#ended = true;
    while (this.#waiting.length > 0) {
      this.#waiting.shift()?.({ value: undefined, done: true });
    }
    this.#resolveDone?.({
      code: 0,
      signal: null,
      cancelled: this.cancelled,
      done: undefined,
      error: undefined,
      violation: undefined,
      refusedProtocolVersion: undefined,
      sawHello: true,
      violationCount: 0,
      stderr: '',
      ...outcome,
    });
  }

  async cancel(): Promise<void> {
    this.cancelled = true;
    this.finish({ cancelled: true, code: null, signal: 'SIGTERM' });
  }
}

/**
 * A snapshot opener that counts.
 *
 * ⚠️ THE COUNTERS ARE THE WHOLE POINT. A leaked descriptor looks exactly like a
 * held one from the outside, so "every snapshot was closed" cannot be asserted
 * by inspecting state — only by counting. The refusal and throw hooks exist
 * because those are the two paths a leak actually lives on, and the engine
 * already lost a descriptor on the throwing one.
 */
export class CountingOpener {
  opens = 0;
  closes = 0;
  /** Paths it was asked for, in order. */
  readonly requested: string[] = [];
  /** Paths it should refuse, with the sentence to refuse them with. */
  readonly refuse = new Map<string, string>();
  /** Paths that should THROW rather than refuse. */
  readonly throwOn = new Set<string>();

  readonly open: SnapshotOpener = (snapshotPath) => {
    this.requested.push(snapshotPath);
    if (this.throwOn.has(snapshotPath)) throw new Error('EIO');
    const refusal = this.refuse.get(snapshotPath);
    if (refusal !== undefined) return { ok: false, message: refusal };
    this.opens += 1;
    const view: SnapshotView = openMockSnapshot({ volumeRoot: '/Volumes/Fixture' });
    return {
      ok: true,
      opened: {
        view,
        close: () => {
          this.closes += 1;
        },
      },
    };
  };
}

export interface Harness {
  services: AppServices;
  recorded: Recorded;
  clock: ManualClock;
  snapshots: SnapshotStore;
  opener: CountingOpener;
  fda: FullDiskAccess;
  /** The scanners handed out, newest last. Empty when the mock path ran. */
  scanners: FakeScanner[];
  setChosenFolder(path: string | null): void;
}

export interface HarnessOptions {
  /** Pretend a scanner binary resolved, so the REAL path runs. */
  scannerBinary?: string | null;
  overrides?: Partial<AppServices>;
}

export function createHarness(options: HarnessOptions = {}): Harness {
  const recorded: Recorded = {
    jobs: [],
    progress: [],
    ready: [],
    collector: [],
    volumes: [],
    revealed: [],
    terminals: [],
    fits: [],
  };
  const clock = new ManualClock();
  const scanners: FakeScanner[] = [];
  let chosenFolder: string | null = null;

  const jobs = new JobRegistry(
    (job) => recorded.jobs.push(job),
    // A fixed clock: `startedAt` is only compared for ordering, and a real one
    // makes a snapshot assertion impossible to write.
    () => '2026-08-16T00:00:00.000Z',
  );

  const volumes = new VolumeService(mockEnumerator('test fixture'), (list) => {
    recorded.volumes.push(list);
  });

  const opener = new CountingOpener();
  const snapshots = new SnapshotStore(opener.open);
  const fda = new FullDiskAccess(
    async () => false,
    () => '2026-08-16T00:00:00.000Z',
  );

  const scans = new ScanService({
    volumes,
    jobs,
    snapshots,
    scannerBinary: options.scannerBinary ?? null,
    observeFda: (capability) => fda.observe(capability),
    homeDir: '/Users/tester',
    pushProgress: (progress) => {
      recorded.progress.push(progress);
    },
    pushReady: (ready) => {
      recorded.ready.push(ready);
    },
    chooseFolder: async () => chosenFolder,
    schedule: clock.schedule,
    env: {},
    // ⚠️ SMALL ON PURPOSE. The engine's default fixture is ~200k nodes and
    // costs ~500 ms to build; a suite paying that per test starts timing out
    // under parallel load. Dev keeps the realistic size — see `mockSnapshot`.
    mockSnapshot: { targetNodes: 400, maxDepth: 4 },
    spawnScan: () => {
      const scanner = new FakeScanner();
      scanners.push(scanner);
      return scanner;
    },
  });

  const collector = new Collector({
    jobs,
    scans,
    onChanged: (state) => {
      recorded.collector.push(state);
    },
    realpath: async (p) => p,
    stat: async () => ({ exists: true, sizeBytes: 1024, isDirectory: false, immutable: false }),
    trash: async () => {
      throw new Error('the test harness refuses to trash anything — see test/support/services.ts');
    },
    homeDir: '/Users/tester',
    volumeRoots: [],
  });

  // In memory. A prefs file on disk would make these tests order-dependent and
  // would leave state behind between runs.
  let stored: unknown = {};
  const prefs = new PrefsStore({
    read: () => stored,
    write: (value: Prefs) => {
      stored = value;
    },
  });

  const services: AppServices = {
    volumes,
    scans,
    collector,
    jobs,
    prefs,
    reveal: async (p) => {
      recorded.revealed.push(p);
      return { ok: true };
    },
    openTerminal: async (p) => {
      recorded.terminals.push(p);
      return { ok: true };
    },
    fdaStatus: () => fda.status(),
    openFdaSettings: async () => ({ ok: true }),
    fitWindow: (screen, contentHeight) => {
      recorded.fits.push({ screen, height: contentHeight });
      return { ok: true };
    },
    about: (): AboutInfo => ({
      version: '0.1.0',
      electronVersion: '43.4.0',
      chromeVersion: '150.0.0.0',
      scannerSource: 'vendor',
      scannerPresent: (options.scannerBinary ?? null) !== null,
    }),
    ...options.overrides,
  };

  return {
    services,
    recorded,
    clock,
    snapshots,
    opener,
    fda,
    scanners,
    setChosenFolder: (p) => {
      chosenFolder = p;
    },
  };
}

/** Wait for the microtask queue to drain, so an `await`ed event loop settles. */
export async function settle(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
}

/** A `hello`, as the scanner sends it. */
export function helloLine(fullDiskAccess: 'granted' | 'denied' | 'unknown' = 'denied'): ParsedLine {
  return {
    t: 'hello',
    v: 1,
    protocolVersion: 1,
    binary: '/vendor/driveshark-scan',
    pid: 4242,
    capabilities: { cloneMapping: false, fullDiskAccess },
  };
}

/** A `progress` tick, as the scanner sends it. */
export function progressLine(bytes: number, entries = 100): ParsedLine {
  return { t: 'progress', v: 1, entries, dirs: 10, bytes, denied: 0, elapsedMs: 250 };
}

/** A `done` outcome, as the engine reports it. */
export function doneOutcome(snapshot = '/tmp/fixture.dsks'): Partial<ScanOutcome> {
  return {
    done: {
      t: 'done',
      v: 1,
      snapshot,
      nodeCount: 1000,
      attributedBytes: 900,
      hiddenBytes: 100,
      peakRssBytes: 1024,
      walkMs: 42,
      serializeMs: 7,
    },
  };
}
