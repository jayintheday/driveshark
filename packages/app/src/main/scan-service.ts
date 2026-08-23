/**
 * scan-service.ts — scans, the snapshot they leave open, and the tree questions
 * the renderer asks about it.
 *
 * ⚠️ ELECTRON-FREE AND NODE-FREE. Everything that needs either — the folder
 * dialog, the clock, the spawn, the snapshot opener — arrives as an injected
 * capability, so `app-scan-service.test.ts` drives a whole scan to completion in
 * a plain vitest process with a fake scanner and no window.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  WHAT THIS OWNS                                                          │
 * │                                                                          │
 * │  MAIN HOLDS THE TREE. The renderer holds one layout snapshot and nothing │
 * │  else. `docs/design.md` §"the v2 boundary" rules out the tempting        │
 * │  shortcut explicitly: handing the page the node array would make a       │
 * │  search box trivial and would undo the property the whole architecture   │
 * │  rests on — that eight million nodes never cross the boundary. It would  │
 * │  be discovered later as an unexplained memory ceiling, and by then it    │
 * │  would be load-bearing.                                                  │
 * │                                                                          │
 * │  A `scanId` addresses the open snapshot. It is minted here, it is the    │
 * │  only handle the renderer holds, and every `tree:*` and `reveal:*` call  │
 * │  is `{scanId, nodeId}` — so a page can name a node of a scan it was      │
 * │  shown, and nothing else on the disk.                                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  TWO PATHS, AND WHICH ONE RUNS IS DETECTED AT RUNTIME.                   │
 * │                                                                          │
 * │  REAL: the engine's `startScan` spawns `driveshark-scan scan <path>`,    │
 * │  events stream into the jobs registry and the EVT pushes, and on `done`  │
 * │  the snapshot file is opened and held.                                   │
 * │                                                                          │
 * │  MOCK: the engine's `openMockSnapshot()`, plus a ticker emitting the     │
 * │  same counters a real walk would. Used when `DRIVESHARK_MOCK=1`, when no │
 * │  binary resolves, or when the binary that resolved turns out not to      │
 * │  implement `scan` yet — see `#scanUnavailable`.                          │
 * │                                                                          │
 * │  ⚠️ THE MOCK BRANCH HAS NO SPAWN ON IT AT ALL. That is the structural    │
 * │  guard that replaced Phase 1's unreachable `/dev/null/` mock paths: a    │
 * │  mock volume's target names a real-looking mount root now (it comes from │
 * │  the engine's `mockVolumes()`), so what stands between fiction and       │
 * │  somebody's disk is that this branch cannot spawn, plus `isMock` on the  │
 * │  held scan, which refuses every reveal, terminal and delete.             │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import {
  HOIST_MAX_LINKS,
  KIND_ORDER,
  computeKindIndex,
  hoistChain,
  layoutTreemap,
  nodeFlags,
  openMockSnapshot,
  type Cell,
  type KindIndex,
  type MockSnapshotOptions,
  type SnapshotView,
  type TreemapLayout,
} from '@driveshark/engine';
import {
  startScan,
  type RunningScan,
  type ScanRequest,
} from '@driveshark/engine/node';
import type {
  CellWire,
  ChildListWire,
  ChildRowWire,
  Crumb,
  JobHandle,
  NodeDetails,
  Result,
  ScanProgress,
  ScanReady,
  TreemapWire,
} from '../shared/ipc.js';
import { SCAN_ID_PATTERN } from '../shared/icons.js';
import { percentOf, toWireBytes, toWireResidual } from './bytes.js';
import { JobRegistry } from './jobs.js';
import { SnapshotStore, type HeldScan, type SnapshotOpener } from './snapshot-store.js';
import { VolumeService } from './volumes.js';
import type { FdaCapability } from './fda.js';
// ⚠️ `STARTUP_DATA_ROOT` IMPORTED RATHER THAN RESPELLED. It is one string that
// three files reason about, and the renderer keeps its own copy only because a
// renderer module may not import from `main/` — see `#abbreviate`.
import { STARTUP_DATA_ROOT, volumeNameFor } from './volume-names.js';
import { logError, logInfo, logWarn } from './log.js';

/** Cancel a scheduled callback. Injected so the mock ticker runs without a timer. */
export type Schedule = (fn: () => void, ms: number) => () => void;

/**
 * The two facts about a node that the snapshot record cannot carry.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ READ LIVE, PER REQUEST, AND THAT IS A RULING RATHER THAN A SHORTCUT.  │
 * │                                                                          │
 * │  `docs/snapshot-format.md` freezes the record at 32 bytes: size,          │
 * │  firstChild, childCount, parent, nameOffset, descendants, nameLength,    │
 * │  depth and flags. There is no apparent size in it and no mtime, so both  │
 * │  fields have been `null` since Phase 1 with a comment saying why.        │
 * │                                                                          │
 * │  The alternative to reading them live was widening the record, which is  │
 * │  a frozen-format change costing eight bytes on every one of eight        │
 * │  million nodes to answer a question asked about ONE node at a time, when │
 * │  somebody has settled on it and opened a preview. And the live answer is │
 * │  BETTER than the stored one would be: a snapshot can be minutes old, and │
 * │  the preview is the panel a person opens to decide whether to delete     │
 * │  something. Fresh beats stale here for the same reason the re-stat       │
 * │  before a deletion exists.                                               │
 * │                                                                          │
 * │  ⚠️ `null` WHEN THE STAT FAILS, NEVER A SUBSTITUTE NUMBER. A file that    │
 * │  moved, or one inside a directory this process cannot read, is           │
 * │  `unreadable` on the panel. Inventing an apparent size — falling back to │
 * │  the allocated one, say — would print a number that looks measured and   │
 * │  is not, which is the single failure mode AGENTS.md names as worst.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface NodeLiveStat {
  /**
   * `st_size` — what the file CLAIMS to be, as against what it occupies.
   *
   * ⚠️ APPARENT, AND IT MUST BE LABELLED AS SUCH WHEREVER IT IS SHOWN.
   * `docs/scanner-contract.md` permits apparent size "only in per-file detail,
   * clearly labelled". A sparse file, or one whose bytes are all in an APFS
   * clone, differs from its allocated size by orders of magnitude — which is
   * the whole reason the chart is drawn from the allocated number instead.
   */
  apparentBytes: number;
  /** ISO 8601, or `null` when the volume did not say. */
  modifiedAt: string | null;
}

/**
 * `lstat` one path, for the two fields above.
 *
 * ⚠️ `lstat`, NOT `stat`, AND THE CALLER MUST HONOUR THAT. A symlink has to be
 * reported as the LINK: following it would make the preview describe whatever
 * the link points at while naming the link, and `docs/scanner-contract.md`
 * makes the same choice in the walk for the same reason.
 *
 * `null` for any failure. Injected rather than imported so this file stays
 * Node-free and the whole service keeps running in a plain vitest process.
 */
export type StatNode = (path: string) => Promise<NodeLiveStat | null>;

/** What a scan is pointed at. */
export type ScanTarget =
  | {
      kind: 'volume';
      scanPath: string;
      label: string;
      /** The honest-progress denominator. See `VolumeTarget.containerUsed`. */
      containerUsed: number;
    }
  /** A folder the user picked, or a subtree being rescanned. No denominator exists. */
  | { kind: 'folder'; scanPath: string; label: string };

export interface ScanServiceDeps {
  volumes: VolumeService;
  jobs: JobRegistry;
  snapshots: SnapshotStore;
  pushProgress: (progress: ScanProgress) => void;
  pushReady: (ready: ScanReady) => void;
  /**
   * Open the native folder picker. `null` when it was dismissed.
   *
   * ⚠️ INJECTED, AND THE REASON IS THE PATHS RULE RATHER THAN TESTABILITY.
   * `scan:chooseFolder` takes NO parameters, so the only directory this service
   * can ever be pointed at by the renderer is one a person chose in a dialog
   * main put on screen.
   */
  chooseFolder: () => Promise<string | null>;
  /** Absolute path of `driveshark-scan`, or `null` when none resolved. */
  scannerBinary: string | null;
  /** Record what a scanner's `hello` said about Full Disk Access. */
  observeFda: (capability: FdaCapability) => void;
  /** The user's home directory, for abbreviating a display path to `~`. */
  homeDir?: string;
  /**
   * Read `apparentBytes` and `modifiedAt` live, for `tree:details`.
   *
   * ⚠️ OPTIONAL, AND ITS ABSENCE IS THE PHASE-2 BEHAVIOUR EXACTLY. With no
   * capability injected both fields stay `null` — which is what they have been
   * since Phase 1 — so this file is correct before and after `main/ipc.ts`
   * grows the one line that supplies it. That line is a proposal in this
   * agent's report; `main/ipc.ts` is not this agent's file to edit.
   */
  statNode?: StatNode;
  /**
   * How big the mock snapshot is.
   *
   * ⚠️ DEFAULTS TO THE ENGINE'S ~200k-NODE FIXTURE, WHICH IS THE POINT OF IT:
   * that is the size `docs/tasks.md` P0.1 and P0.5 set their budgets against, so
   * a dev build running on a toy tree would let a renderer ship a hover path
   * that only looks fast. Tests override it downward — building 200k nodes
   * costs ~500 ms, and a suite that pays that per test is a suite that starts
   * timing out under parallel load, which is exactly how this option came to
   * exist.
   */
  mockSnapshot?: MockSnapshotOptions;
  /** Injected so a test can drive a fake scanner. Defaults to the engine's. */
  spawnScan?: typeof startScan;
  schedule?: Schedule;
  /** Environment handed to the child. Required by the engine; never defaulted there. */
  env?: NodeJS.ProcessEnv;
}

/**
 * How often the mock emits counters.
 *
 * `docs/scanner-contract.md` throttles the real `progress` message to at most
 * 10 Hz, and matching it is not cosmetic: it is the rate the renderer's
 * rendering is tuned against, so a mock ticking at 60 Hz would hide a per-tick
 * cost that only appeared once the real scanner arrived.
 */
const MOCK_TICK_MS = 100;

/** ~1.2 s — long enough to see, short enough to sit through. */
const MOCK_TICKS = 12;

/**
 * The most cells one `tree:treemap` may put on the wire.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE ENGINE ALREADY HAS A CEILING OF THE SAME NUMBER AND THIS IS NOT  │
 * │  A DUPLICATE OF IT. THEY GUARD DIFFERENT THINGS AND ARE OWNED BY         │
 * │  DIFFERENT ARGUMENTS.                                                    │
 * │                                                                          │
 * │  The engine's `MAX_CELLS` is a LAYOUT property. It is checked before a   │
 * │  parent lays anything, and a parent that cannot afford its children      │
 * │  FOLDS them — so the layout stays internally consistent (conservation    │
 * │  holds, the bytes stay, the tiles do not) and never returns a truncated  │
 * │  tree. It exists so that a synthetic tree of a million equal-sized files │
 * │  cannot emit until the renderer dies.                                    │
 * │                                                                          │
 * │  This one is an IPC-SIZE property. It bounds what gets structured-cloned │
 * │  into a page that then has to hit-test it inside a frame budget, and it  │
 * │  answers with a SENTENCE rather than by folding, because at this point   │
 * │  the layout has already been computed and quietly shipping half of it    │
 * │  would be the worst of both.                                             │
 * │                                                                          │
 * │  ⚠️ SO KEEP BOTH, EVEN WHILE THE NUMBERS AGREE. Either one alone is one  │
 * │  refactor away from gone: the engine's would vanish the day somebody     │
 * │  "improved" the fold to be unbounded, and this one would vanish the day  │
 * │  somebody noticed the engine already checks. The day they DISAGREE is    │
 * │  the interesting one — a larger engine budget with this ceiling held is  │
 * │  a bigger CLI dump and an unchanged app, which is a coherent thing to    │
 * │  want, and it is only expressible because there are two numbers.         │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
const MAX_WIRE_CELLS = 20_000;

/**
 * The mock snapshot's root.
 *
 * Overridden from the engine's default so that a path shown in the inspector or
 * staged in the collector reads as fiction and cannot resolve on a real Mac. It
 * is the belt; `isMock` on the held scan is the braces, and it is the one doing
 * the work.
 */
const MOCK_VOLUME_ROOT = '/Volumes/DriveShark Mock';

/**
 * The longest path there can be from a layout root down to the node it exploded
 * through, and therefore the walk that names it.
 *
 * ⚠️ DERIVED FROM THE ENGINE'S OWN BOUND RATHER THAN GUESSED. The root may read
 * through up to `HOIST_MAX_LINKS` links before anything is laid, then the
 * dominant child is one step, then that child may read through up to
 * `HOIST_MAX_LINKS` links of its own before its children are promoted. A hard
 * number here would be a second bound to keep in step with the first.
 */
const EXPLODED_CHAIN_MAX_STEPS = HOIST_MAX_LINKS * 2 + 1;

/**
 * The three `TreemapWire` fields that describe an explosion, kept together.
 *
 * Spread as a unit so they are all present or all absent — a map that says what
 * exploded but not how big it was is a map the chrome cannot draw a header
 * from, and three independent optional fields is three ways to be half-right.
 */
interface ExplodedFacts {
  readonly explodedNodeId: number;
  readonly explodedName: string;
  readonly explodedSizeBytes: number;
}

export class ScanService {
  /** jobId → the live child, so a cancel can SIGTERM it. */
  readonly #running = new Map<string, RunningScan>();
  /** jobId → cancel for a mock ticker. */
  readonly #tickers = new Map<string, () => void>();
  #nextScan = 1;
  readonly #schedule: Schedule;
  /**
   * Why the resolved binary cannot be used, once we have found out.
   *
   * ⚠️ LEARNED AT RUNTIME, FROM THE SCANNER ITSELF, RATHER THAN GUESSED FROM A
   * VERSION STRING. The binary vendored today is the scanner's M0 harness: it
   * answers `hello` correctly and then `{"t":"error","code":"notImplemented"}`
   * for `scan` [verified: run]. There is no way to know that from the file — it
   * is a real `driveshark-scan` that speaks the protocol — so the first attempt
   * finds out, records it here, and every later scan takes the mock path
   * without paying for another spawn. Nothing resets it: a binary does not gain
   * a subcommand while the app is open.
   */
  #scanUnavailable: string | null = null;
  /**
   * The last summary pushed for the currently held scan.
   *
   * Held so `markStale` can re-push it with one field changed. Kept here rather
   * than on `HeldScan` because it is a WIRE shape — what the renderer was told —
   * and the snapshot store's business is the descriptor, not the message.
   */
  #lastReady: ScanReady | null = null;
  /**
   * The Kind classification of every node, computed at most once per scan.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ LAZY, BECAUSE MOST SESSIONS NEVER ASK. `computeKindIndex` is one   │
   * │  DFS over the whole arena, and the Kind colour mode is a toolbar       │
   * │  choice a user may never make. Paying for it inside `scan:ready` would │
   * │  put the cost on the one moment the app is expected to be instant, for │
   * │  a picture most scans never draw. Paying for it per REQUEST would put  │
   * │  it on every re-root and every window resize, which is the same walk   │
   * │  repeated for an answer that cannot have changed — the snapshot is     │
   * │  immutable.                                                            │
   * │                                                                       │
   * │  ⚠️ AND IT IS A `WeakMap` KEYED ON THE HELD SCAN RATHER THAN A FIELD   │
   * │  ON IT. Two `Uint8Array`s of `nodeCount` is 16 MB on an eight-million- │
   * │  node volume, which is small while the scan is open and a leak the     │
   * │  moment it is not. Keying on the object `snapshot-store.ts` hands out  │
   * │  means the entry becomes unreachable at exactly the moment the scan    │
   * │  does — no invalidation call to forget, and nothing to get out of step │
   * │  with the store's own lifecycle. (The brief asked for a field ON       │
   * │  `HeldScan`; `snapshot-store.ts` is outside this change's scope, and   │
   * │  the semantics asked for — computed once, dropped with the scan — are  │
   * │  what a `WeakMap` gives without editing it. Reported.)                 │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  readonly #kindIndexes = new WeakMap<HeldScan, KindIndex>();
  /**
   * How many times the Kind index has actually been computed.
   *
   * ⚠️ A TEST SEAM, ON THE INTERFACE RATHER THAN IN IT — the `SnapshotStore`
   * `opened`/`closed` precedent, and for the same reason. "It was computed
   * once" cannot be asserted by inspecting state, because a cached index and a
   * freshly recomputed one are indistinguishable from the outside; counting is
   * the only way to see the difference. A timing assertion would be the other
   * option and would be flaky on a loaded CI box.
   */
  kindIndexBuilds = 0;

  constructor(private readonly deps: ScanServiceDeps) {
    this.#schedule =
      deps.schedule ??
      ((fn, ms) => {
        const handle = setTimeout(fn, ms);
        return () => clearTimeout(handle);
      });
  }

  /**
   * Why the numbers on screen are invented, or `null` when they are measured.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ IT ANSWERS ABOUT THE WALK, NOT ABOUT A CAPABILITY, AND THAT       │
   * │  DISTINCTION ALREADY BIT ONCE. Phase 1's version checked whether the  │
   * │  engine exported `startScan`; the moment the engine agent landed it,  │
   * │  every picker row silently dropped its "these numbers are invented"   │
   * │  notice WHILE the service was still building a mock tree. The notice   │
   * │  disappeared because of the notice's own check.                       │
   * │                                                                       │
   * │  So each branch below is a fact about which code path `#begin` will   │
   * │  actually take, and the two are changed in the same commit or not at  │
   * │  all.                                                                 │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  mockReason(): string | null {
    if (process.env['DRIVESHARK_MOCK'] === '1') {
      return 'DRIVESHARK_MOCK=1 is set, so these numbers are invented rather than measured.';
    }
    if (this.deps.scannerBinary === null) {
      return (
        'The scanner has not been built yet, so nothing on this Mac has been read — ' +
        'these numbers are invented. Build it with scripts/build-scanner.sh.'
      );
    }
    return this.#scanUnavailable;
  }

  /** The held scan, if that is the one being asked about. */
  source(scanId: string): HeldScan | undefined {
    return this.deps.snapshots.get(scanId);
  }

  /**
   * Say that the numbers on screen have aged.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ RE-PUSHES THE SUMMARY THAT WAS ALREADY SENT, WITH ONE FIELD        │
   * │  FLIPPED, AND RECOMPUTES NOTHING. `ScanReady.stale` carries the full   │
   * │  argument; this is where it is honoured.                              │
   * │                                                                       │
   * │  Called after a delete job has moved something to the Trash. Every    │
   * │  figure in the held summary — attributed, hidden, the root's size —   │
   * │  now describes a tree that no longer exists, and the honest response  │
   * │  is to say so rather than to subtract what was deleted and redraw. The│
   * │  snapshot file is immutable and arena surgery on it is explicitly not │
   * │  attempted (`rescan`'s header gives the same reasoning for a subtree). │
   * │                                                                       │
   * │  ⚠️ AND IT IS IDEMPOTENT. A second delete against an already-stale     │
   * │  summary re-pushes the same thing rather than compounding anything —  │
   * │  there is no degree of staleness, only the fact of it.                │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  markStale(): void {
    const last = this.#lastReady;
    if (last === null) return;
    // The held scan can have been replaced by a rescan between the deletion
    // starting and finishing. Re-pushing a summary for a snapshot that is no
    // longer open would put a stale banner over a fresh chart.
    if (this.deps.snapshots.get(last.scanId) === undefined) return;
    const stale = { ...last, stale: true };
    this.#lastReady = stale;
    this.deps.pushReady(stale);
    logInfo('scan', `${last.scanId}: marked stale after a deletion`);
  }

  /**
   * The real place on disk for one node.
   *
   * ⚠️ MAIN'S EYES ONLY. The one caller that may hand it to the OS is
   * `handlers.ts`'s reveal path, which refuses outright for a mock scan.
   */
  realPath(scanId: string, nodeId: number): string | undefined {
    const held = this.deps.snapshots.get(scanId);
    if (held === undefined) return undefined;
    try {
      return held.view.path(nodeId, held.rootPath);
    } catch {
      // A `SnapshotRangeError` — an index this snapshot does not contain. The
      // caller asked about a node that is not there, which is a refusal rather
      // than a crash.
      return undefined;
    }
  }

  // --- Starting work --------------------------------------------------------

  async startScan(volumeId: string): Promise<Result<JobHandle>> {
    const target = this.deps.volumes.resolve(volumeId);
    if (target === undefined) {
      // ⚠️ THE BOUNDARY DOING ITS JOB, AND IT IS PHRASED AS OUR BUG RATHER THAN
      // THEIRS. An id main never minted means the page sent something it made
      // up or something that went stale when a disk was unplugged — neither is
      // a mistake the person made, and neither is something they can act on.
      return refuse('That disk is no longer available.', `unknown volumeId ${volumeId}`);
    }
    return this.#begin({
      kind: 'volume',
      scanPath: target.scanPath,
      label: target.name,
      containerUsed: target.containerUsed,
    });
  }

  async chooseFolder(): Promise<Result<JobHandle | null>> {
    const folder = await this.deps.chooseFolder();
    // Dismissing the dialog is a CHOICE, not a failure, and rendering it as an
    // error is the BooksyBear `chooseBooks` mistake. `data: null`.
    if (folder === null) return { ok: true, data: null };
    const started = await this.#begin({
      kind: 'folder',
      scanPath: folder,
      label: basename(folder),
    });
    if (!started.ok) return started;
    return { ok: true, data: started.data };
  }

  /**
   * Walk this subtree — or the whole scan — again.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ A SUBTREE RESCAN REPLACES THE WHOLE HELD SNAPSHOT (v1 semantics). │
   * │                                                                       │
   * │  `scan --root <path>` produces a complete `.dsks` OF THAT SUBTREE, not │
   * │  a patch for the one already open. So the honest thing is to hold the  │
   * │  new snapshot and re-root onto it: the user asked for fresh numbers    │
   * │  about that folder, and now has them, of that folder.                  │
   * │                                                                       │
   * │  The alternative — splicing the fresh subtree into the existing arena  │
   * │  so volume-level totals stay live — is in-place surgery on a format    │
   * │  whose invariants are BFS order, contiguous child ranges and           │
   * │  size-descending siblings. All three would have to be re-established   │
   * │  across the splice, and the failure mode is a chart that draws         │
   * │  perfectly from a tree that is subtly wrong. Explicitly not attempted. │
   * │                                                                       │
   * │  ⚠️ THE CONSEQUENCE THE UI MUST HANDLE: after a subtree rescan the     │
   * │  volume-level accounting (`hiddenBytes`, `volumeUsedBytes`) describes  │
   * │  THE SUBTREE'S scan, not the volume. Breadcrumbing back across that    │
   * │  boundary is a renderer concern, and is reported as one.               │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  async rescan(scanId: string, nodeId?: number): Promise<Result<JobHandle>> {
    const held = this.deps.snapshots.get(scanId);
    if (held === undefined) {
      return refuse('That scan is no longer open.', `unknown scanId ${scanId}`);
    }

    if (nodeId === undefined) {
      return this.#begin({
        kind: 'folder',
        scanPath: held.rootPath,
        label: basename(held.rootPath),
      });
    }

    let path: string;
    try {
      path = held.view.path(nodeId, held.rootPath);
      if (!nodeFlags.isDirectory(held.view.flags(nodeId))) {
        // `scan --root` walks a directory. Asking it to walk a file is a
        // request with no answer rather than one with a wrong answer.
        return refuse('Only a folder can be rescanned.', `nodeId ${nodeId} is not a directory`);
      }
    } catch {
      return refuse('That item is no longer in this scan.', `unknown nodeId ${nodeId}`);
    }
    return this.#begin({ kind: 'folder', scanPath: path, label: basename(path) }, 'rescan');
  }

  /**
   * Cancel a scan.
   *
   * The registry flips the job to `cancelled` immediately (see `jobs.ts`), then
   * the child gets SIGTERM. Order matters: `docs/tasks.md` P0.4 requires that
   * cancelling "returns to a usable picker rather than a stuck one", and a
   * picker waiting for a signal to be acknowledged is a stuck one. The
   * scanner's own cancellation is bounded by one `getattrlistbulk` batch, so
   * teardown lands moments later — and the terminal-is-terminal guard means
   * whatever it says on the way out is ignored.
   */
  cancel(jobId: string): boolean {
    const cancelled = this.deps.jobs.cancel(jobId);
    this.#tickers.get(jobId)?.();
    this.#tickers.delete(jobId);
    const running = this.#running.get(jobId);
    if (running !== undefined) {
      this.#running.delete(jobId);
      void running.cancel().catch((err: unknown) => {
        logWarn('scan', `cancel failed: ${err instanceof Error ? err.message : String(err)}`);
      });
    }
    return cancelled;
  }

  // --- Tree questions -------------------------------------------------------

  /**
   * Lay one root out as a treemap. The answer to `tree:treemap`.
   *
   * It had a twin — `layout()`, the sunburst's — and they were deliberately
   * separate methods rather than one with a mode flag: the two produced
   * different geometries from different options and were never going to
   * converge. That is why the cut could delete one of them whole, with nothing
   * to untangle here.
   *
   * ⚠️ THE VIEWPORT IS A PARAMETER BECAUSE THE FOLD IS IN PIXELS. `minTilePx`
   * is an absolute short edge, so the same snapshot at the same depth folds
   * differently in a small window than a large one. That is the honesty floor
   * doing its job — a tile nobody can point at is not a tile — and it is why a
   * resize is a re-request rather than a CSS transform.
   */
  treemap(
    scanId: string,
    rootId: number,
    depth: number,
    minTilePx: number,
    width: number,
    height: number,
    expandSmaller: boolean,
  ): Result<TreemapWire> {
    const held = this.deps.snapshots.get(scanId);
    if (held === undefined) {
      return refuse('That scan is no longer open.', `unknown scanId ${scanId}`);
    }

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ A FILE CANNOT BE THE ROOT OF A MAP, AND THIS IS DEFENCE IN DEPTH   │
    // │  RATHER THAN THE FIX. The renderer refuses the gesture at three        │
    // │  places — a click on a file tile (`zoomTargetNode`), the rail's Return │
    // │  and double click (`rowRerootTarget`), and ⌘↓ (`descendLargest` skips  │
    // │  file children) — so nothing that ships today reaches here with one.   │
    // │  It exists because the failure it prevents is silent and total: the    │
    // │  root cell is never painted and a file has no children, so a map of a  │
    // │  file is an EMPTY canvas under a breadcrumb ending on the file and a   │
    // │  status line stating its bytes are in view. A future path that acquired│
    // │  a nodeId from somewhere new would ship that picture with no error     │
    // │  anywhere, and a refusal with a sentence is what this service does     │
    // │  with a request that has no answer — `rescan` says the same thing      │
    // │  about the same shape of ask two methods up.                          │
    // └───────────────────────────────────────────────────────────────────────┘
    try {
      if (!nodeFlags.isDirectory(held.view.flags(rootId))) {
        return refuse('Only a folder can be opened as a map.', `nodeId ${rootId} is not a directory`);
      }
    } catch {
      // The same sentence the layout's own catch gives for the same cause: an
      // id this snapshot does not contain. Asking `flags` first only moves
      // WHERE it is noticed.
      return refuse('That item is no longer in this scan.', `unknown nodeId ${rootId}`);
    }

    let layout: TreemapLayout;
    try {
      layout = layoutTreemap(held.view, rootId, {
        width,
        height,
        maxDepth: depth,
        minTilePx,
        expandSmaller,
      });
    } catch (err) {
      return refuse(
        'That item is no longer in this scan.',
        `treemap failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (layout.cells.length > MAX_WIRE_CELLS) {
      return refuse(
        'There is too much detail to draw at that setting.',
        `treemap produced ${layout.cells.length} cells, past the ${MAX_WIRE_CELLS} wire ceiling ` +
          `(expandSmaller=${String(expandSmaller)})`,
      );
    }

    const rootCell = layout.cells[0];
    if (rootCell === undefined) {
      return refuse('There is nothing to draw here.', 'treemap produced no cells');
    }

    // ⚠️ COMPUTED HERE RATHER THAN INSIDE `#cellToWire`, so the whole map is
    // classified against ONE index. Resolving it per cell would be the same
    // answer at a hundred times the lookups, and — worse — would put a
    // `WeakMap` miss on a path that runs once per tile.
    const kinds = this.#kindIndex(held);

    const isVolumeRoot = rootId === held.view.rootIndex;
    let cells: CellWire[];
    let exploded: ExplodedFacts | undefined;
    let rootChainNames: string[] | undefined;
    try {
      // ⚠️ THE ROOT CELL IS HANDED TO EVERY CELL, NOT JUST READ AT THE END.
      // Two of the tiles below can only be described in terms of it: the
      // exploded fold is the one whose tail belongs to a folder the root cell
      // records and no tile draws (`CellWire.contextName`), and the ordinary
      // fold beside it is told apart from that one by the root's own node id.
      cells = layout.cells.map((cell) => this.#cellToWire(held, cell, kinds, rootCell));
      exploded = this.#explodedFacts(held, rootCell);
      rootChainNames = this.#rootChainNames(held, rootId, rootCell, cells[0]?.hoistedNames);
    } catch (err) {
      // `toWireBytes` refuses a size that cannot cross without losing
      // precision, and a negative one. Both mean the snapshot is describing
      // something impossible, and a refusal with a sentence beats a chart drawn
      // from a number nobody can defend.
      return refuse(
        'These results could not be drawn.',
        `treemap wire narrowing failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return {
      ok: true,
      data: {
        scanId,
        rootId,
        // ⚠️ ECHOED FROM WHAT WAS USED, NOT FROM WHAT WAS ASKED FOR. These are
        // already the clamped values by the time they reach this method, and
        // the renderer scales its cells by them — see `TreemapWire.depth`.
        depth,
        width,
        height,
        cells,
        depthOffsets: Array.from(layout.depthOffsets),
        // The root's stored name is EMPTY by frozen decision, so it is
        // substituted here rather than printed. See `TreemapWire.rootName`.
        rootName: this.#displayName(held, rootId),
        // ⚠️ TAKEN FROM THE ROOT CELL'S OWN RECORD RATHER THAN RE-DECIDED.
        // `cells[0]` is the root cell and `#cellToWire` has already asked it
        // whether the map read through to open; where it EXPLODED instead,
        // `#rootChainNames` walks the parent links between the root and the
        // node the cell says exploded. Either way the layout decides and this
        // only names, exactly as `rootName` and `rootSizeBytes` do, so the
        // toolbar and the tile it labels cannot disagree about where the map
        // opened. Spread, so the key is absent rather than `undefined`, on the
        // same argument `CellWire.hoistedNames` gives.
        ...(rootChainNames === undefined ? {} : { rootChainNames }),
        // The same denormalisation for the other way a map can open somewhere
        // other than at its root. Absent unless the layout exploded.
        ...(exploded === undefined ? {} : exploded),
        // The ROOT CELL's size, which includes hidden space — the denominator
        // every tile's area was computed against. `TreemapWire.rootSizeBytes`
        // carries the argument.
        rootSizeBytes: toWireBytes(rootCell.size, 'rootSizeBytes'),
        // ⚠️ BOTH CONDITIONS. `isVolumeRoot` asks
        // "are we looking at the top of this snapshot"; `held.isVolumeScan`
        // asks "is this snapshot even OF a volume". A folder scan satisfies the
        // first and not the second, and reporting the manifest's residual there
        // would put 905 GB of "hidden space" under a map of a 425 KB folder
        // [verified: run, Phase 2].
        hiddenBytes:
          isVolumeRoot && held.isVolumeScan
            ? toWireResidual(held.view.manifest.totals.hiddenBytes, 'hiddenBytes')
            : 0,
      },
    };
  }

  /**
   * One node's record, live fields included. The answer to `tree:details`.
   *
   * ⚠️ ASYNC, AND THE `await` IS A SYSCALL PER CALL. That is affordable because
   * of WHEN this is called: `docs/tasks.md` P0.5 and `shared/ipc.ts` both fix
   * the rule that details is a DELIBERATE request — somebody settled on a node
   * and asked where it is — never an ambient one on the hover path. A hover
   * answers from the layout the renderer already holds, in the page, and never
   * comes back here. `record()` below is the synchronous half for callers that
   * only want what the snapshot stored.
   */
  async details(scanId: string, nodeId: number): Promise<Result<NodeDetails>> {
    const base = this.record(scanId, nodeId);
    if (!base.ok) return base;

    const held = this.deps.snapshots.get(scanId);
    // ⚠️ NO SYSCALL FOR A MOCK SCAN, EVER. Its paths are fiction; `lstat`ing one
    // would fail harmlessly today and is refused structurally anyway, for the
    // reason `#runMock`'s header gives — "would fail anyway" is a coincidence
    // about today's filesystem, not a guard. The two fields stay `null`, which
    // is what the preview renders as unreadable.
    if (held === undefined || held.isMock || this.deps.statNode === undefined) return base;

    let live: NodeLiveStat | null = null;
    try {
      live = await this.deps.statNode(held.view.path(nodeId, held.rootPath));
    } catch {
      // A path that cannot be built, or a capability that threw. `null` is the
      // honest answer and the panel says "unreadable" rather than inventing one.
      live = null;
    }
    if (live === null) return base;

    return {
      ok: true,
      data: {
        ...base.data,
        // ⚠️ REPORTED ONLY WHERE IT DIFFERS, WHICH IS THE FIELD'S OWN CONTRACT.
        // `NodeDetails.apparentBytes` is documented as "what the file claims to
        // be, WHERE THAT DIFFERS — null when it does not, so the inspector can
        // stay silent rather than printing two identical numbers". Honouring
        // that here rather than in the view keeps the decision in one place.
        apparentBytes: live.apparentBytes === base.data.sizeBytes ? null : live.apparentBytes,
        modifiedAt: live.modifiedAt,
      },
    };
  }

  /**
   * One node's record, from the snapshot alone. Synchronous, no syscall.
   *
   * ⚠️ THIS IS WHAT `collector.add` USES, and the split exists for it. Staging
   * five hundred items must not become five hundred `lstat` calls for two fields
   * nothing on that path reads.
   */
  record(scanId: string, nodeId: number): Result<NodeDetails> {
    const held = this.deps.snapshots.get(scanId);
    if (held === undefined) {
      return refuse('That scan is no longer open.', `unknown scanId ${scanId}`);
    }
    try {
      const record = held.view.node(nodeId);
      const parent = record.parent === record.index ? record : held.view.node(record.parent);
      const root = held.view.node(held.view.rootIndex);
      const flags = record.flags;
      return {
        ok: true,
        data: {
          nodeId,
          name: this.#displayName(held, nodeId),
          // ⚠️ THE ROOT SUBSTITUTION IS WHAT MAKES THIS ABSOLUTE. The root
          // node's name is empty by frozen decision, so a path built without
          // `held.rootPath` would be one component short — silently, in
          // everything shown to the user and everything handed to the guard.
          displayPath: this.#abbreviate(held.view.path(nodeId, held.rootPath)),
          sizeBytes: toWireBytes(record.size, 'sizeBytes'),
          // ⚠️ ALWAYS `null`, AND NOT BECAUSE IT WAS FORGOTTEN. The 32-byte
          // record (`docs/snapshot-format.md`) carries size, firstChild,
          // childCount, parent, nameOffset, descendants, nameLength, depth and
          // flags — and no apparent size. What it does carry is the
          // `apparentExceedsAllocated` FLAG, so "this file claims to be bigger
          // than it occupies" is answerable and "by how much" is not. Reported.
          apparentBytes: null,
          isDirectory: nodeFlags.isDirectory(flags),
          childCount: record.childCount,
          descendants: record.descendants,
          // ⚠️ ALSO ALWAYS `null`, same reason: the record has no mtime. Reported.
          modifiedAt: null,
          isSymlink: nodeFlags.isSymlink(flags),
          isDataless: nodeFlags.isDataless(flags),
          isPackage: nodeFlags.isPackage(flags),
          isMountPoint: nodeFlags.isMountPoint(flags),
          accessDenied: nodeFlags.isAccessDenied(flags),
          hardlinkDeduped: nodeFlags.isHardlinkDeduped(flags),
          percentOfParent: percentOf(Number(record.size), Number(parent.size)),
          percentOfRoot: percentOf(Number(record.size), Number(root.size)),
        },
      };
    } catch (err) {
      return refuse(
        'That item is no longer in this scan.',
        `details failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  ancestors(scanId: string, nodeId: number): Result<Crumb[]> {
    const held = this.deps.snapshots.get(scanId);
    if (held === undefined) {
      return refuse('That scan is no longer open.', `unknown scanId ${scanId}`);
    }
    try {
      const crumbs: Crumb[] = [];
      let cursor = nodeId;
      for (;;) {
        const record = held.view.node(cursor);
        crumbs.unshift({
          nodeId: record.index,
          name: this.#displayName(held, record.index),
          sizeBytes: toWireBytes(record.size, 'crumbSizeBytes'),
        });
        // Terminates on `index === parent`, which is the root — the format's
        // own convention, with no sentinel to test for.
        if (record.parent === cursor) break;
        cursor = record.parent;
        if (crumbs.length > held.view.nodeCount) {
          return refuse('That trail could not be read.', 'the parent chain does not terminate');
        }
      }
      // ┌───────────────────────────────────────────────────────────────────┐
      // │  ⚠️ A SECOND PASS, MARKING THE PAIRS THE MAP WOULD COLLAPSE.      │
      // │                                                                  │
      // │  `Crumb.hoisted` is a claim about a crumb AND THE ONE AFTER IT —  │
      // │  "a map opened at either draws the same picture" — so it cannot   │
      // │  be decided while walking upward, where the next crumb has not    │
      // │  been built yet. A run of marks is exactly the run the treemap's  │
      // │  read-through draws as one tile, which is what lets the chrome    │
      // │  group them and lets "up" skip them.                             │
      // │                                                                  │
      // │  ⚠️ `hoistChain`, ONE SPELLING, INCLUDING AT THE SCAN ROOT. The   │
      // │  root's chain is measured against what the CONTAINER says is used │
      // │  rather than against the root's own size, so hidden space blocks  │
      // │  a read-through there — and this loop gets that for free by       │
      // │  asking the same helper the layout's rule lives in. A local       │
      // │  "is this child over 90%" would be a second spelling and would    │
      // │  mark the volume root as hoisted on exactly the disks where the   │
      // │  map refuses to.                                                  │
      // │                                                                  │
      // │  ⚠️ ASSIGNED ONLY WHEN TRUE, so an ordinary trail carries no such │
      // │  key at all. `false` is the same claim as absence and costs a     │
      // │  field on every crumb of every trail.                            │
      // │                                                                  │
      // │  A trail is at most the tree's depth, so this is a handful of     │
      // │  bounded record reads on a deliberate request — never a hover.    │
      // └───────────────────────────────────────────────────────────────────┘
      for (let i = 0; i + 1 < crumbs.length; i += 1) {
        const here = crumbs[i];
        const next = crumbs[i + 1];
        if (here === undefined || next === undefined) continue;
        if (hoistChain(held.view, here.nodeId)[0] === next.nodeId) here.hoisted = true;
      }
      return { ok: true, data: crumbs };
    } catch (err) {
      return refuse(
        'That item is no longer in this scan.',
        `ancestors failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * One node's direct children, largest first. The answer to `tree:children`.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE PANEL'S LIST USED TO BE DERIVED FROM THE PICTURE, AND A SCALE   │
   * │  DRAWING IS NOT A DIRECTORY LISTING.                                   │
   * │                                                                       │
   * │  `views/inspector.ts` scans the cells the map DREW — which is exact,   │
   * │  costs no IPC, and answers nothing for a tile the layout closed. The   │
   * │  median rail on the deterministic mock shows ZERO rows                 │
   * │  (`ChildrenParams`, with the numbers). This is the other source, asked │
   * │  once per settled hover rather than once per frame.                    │
   * └───────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ SYNCHRONOUS, AND UNLIKE `details` IT COSTS NO SYSCALL. Everything here
   * is in the snapshot: one record read for the parent and one contiguous read
   * of `limit * 32` bytes for the prefix. `details` is async because it
   * `lstat`s; there is nothing live to ask about a list of names and sizes, and
   * making this async to match would put an await on the settle path for
   * nothing.
   *
   * ⚠️ THE PREFIX IS THE LARGEST `limit`, BY FORMAT INVARIANT RATHER THAN BY
   * SORTING HERE. `docs/snapshot-format.md` invariant 3: "children are
   * pre-sorted size-descending by the writer. The reader never sorts."
   * `SnapshotView.children(index, limit)` takes the prefix in one read, so a
   * 400,000-entry directory costs `limit` records rather than 12.8 MB.
   *
   * ⚠️ IT DOES NOT FOLLOW THE READ-THROUGH. `ChildListWire.total` says why, and
   * says what it therefore does not equal.
   */
  children(scanId: string, nodeId: number, limit: number): Result<ChildListWire> {
    const held = this.deps.snapshots.get(scanId);
    if (held === undefined) {
      return refuse('That scan is no longer open.', `unknown scanId ${scanId}`);
    }
    try {
      const parent = held.view.node(nodeId);
      // ⚠️ THE INDEX IS THE MAP'S OWN, AND ASKING FOR IT HERE COSTS NOTHING IN
      // THE APP. `treemap()` builds it unconditionally for every map, so by the
      // time a pointer has settled on a tile the `WeakMap` is warm; the lazy
      // build only fires for a caller that asks for children before it asks for
      // a picture, which is the CLI. See `#kindIndexes`.
      const kinds = this.#kindIndex(held);
      const rows: ChildRowWire[] = held.view
        .children(nodeId, limit)
        .map((child) => ({
          // ⚠️ A REAL ID ON EVERY ROW, WHICH IS WHY THERE IS NO `kind` FIELD
          // HERE. `CellWire.nodeId` carries `-1` on a fold because a synthetic
          // tile has no node and staging it would stage the parent directory;
          // nothing in this list is synthetic, so the capability rule is
          // satisfied by construction rather than by a check downstream.
          nodeId: child.index,
          name: this.#displayName(held, child.index),
          sizeBytes: toWireBytes(child.size, 'childSizeBytes'),
          isDir: nodeFlags.isDirectory(child.flags),
          kindClass: kindClassOf(kinds, child.index),
          kindShare: kinds.sharePct[child.index] ?? 0,
        }));
      return { ok: true, data: { total: parent.childCount, rows } };
    } catch (err) {
      // `view.node`/`view.children` throw on an index outside the arena, and
      // `toWireBytes` refuses a size that cannot cross. Both mean this list
      // cannot be answered honestly, and a refusal with a sentence beats a
      // panel drawn from a number nobody can defend.
      return refuse(
        'That item is no longer in this scan.',
        `children failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** Shutdown: stop every scan and close the snapshot. */
  dispose(): void {
    for (const stop of this.#tickers.values()) stop();
    this.#tickers.clear();
    for (const running of this.#running.values()) void running.cancel();
    this.#running.clear();
    this.deps.snapshots.closeAll();
  }

  // --- The walk itself ------------------------------------------------------

  async #begin(target: ScanTarget, label = 'scan'): Promise<Result<JobHandle>> {
    // ⚠️ THE DENOMINATOR IS A PROPERTY OF THE TARGET, NOT OF THE KIND. A volume
    // knows how many bytes are in use before the walk starts; a folder does not
    // and cannot. `jobs.ts` carries the argument in full.
    const bytesExpected = target.kind === 'volume' ? target.containerUsed : 0;
    const { job } = this.deps.jobs.start('scan', {
      denominator: bytesExpected,
      ...(bytesExpected > 0 ? { bytesExpected } : {}),
    });

    const scanId = `s-${this.#nextScan++}`;
    // Asserted rather than assumed: `shared/icons.ts` pins this shape, and an
    // id that failed it would produce icon URLs that parse as malformed — a
    // failure presenting as "icons stopped working" months later.
    if (!SCAN_ID_PATTERN.test(scanId)) {
      throw new Error(`minted a scanId that does not match SCAN_ID_PATTERN: ${scanId}`);
    }

    const reason = this.mockReason();
    logInfo(
      'scan',
      `${job.jobId} → ${scanId} (${label}: ${target.label})${reason === null ? '' : ' [mock]'}`,
    );

    const isVolumeScan = target.kind === 'volume';
    if (reason !== null) this.#runMock(job.jobId, scanId, bytesExpected, isVolumeScan);
    else void this.#runReal(job.jobId, scanId, target, bytesExpected, isVolumeScan);

    return { ok: true, data: { jobId: job.jobId } };
  }

  /** The real path: spawn, stream, open the snapshot it wrote. */
  async #runReal(
    jobId: string,
    scanId: string,
    target: ScanTarget,
    bytesExpected: number,
    isVolumeScan: boolean,
  ): Promise<void> {
    const binary = this.deps.scannerBinary;
    if (binary === null) {
      this.deps.jobs.fail(jobId, 'The scanner is not available.');
      return;
    }

    const request: ScanRequest = { kind: 'scan', path: target.scanPath };
    const spawnScan = this.deps.spawnScan ?? startScan;
    let running: RunningScan;
    try {
      running = spawnScan(request, {
        binary,
        // ⚠️ REQUIRED BY THE ENGINE, WITH NO DEFAULT THERE ON PURPOSE — the
        // caller must decide what a child inherits.
        env: this.deps.env ?? process.env,
        // stderr is human text and is NEVER parsed (`docs/scanner-contract.md`).
        // It goes to the log so a crash is reconstructable, and nowhere else.
        onStderr: (line) => logInfo('scanner', line),
      });
    } catch (err) {
      this.deps.jobs.fail(
        jobId,
        'The scanner could not be started.',
        err instanceof Error ? err.message : String(err),
      );
      return;
    }
    this.#running.set(jobId, running);

    /**
     * The latest per-top-level-dir subtotals, or `undefined` until one arrives.
     *
     * ⚠️ THE LATEST, NOT AN ACCUMULATION. `docs/scanner-contract.md`'s `top`
     * message carries the whole list every time, so merging successive ones
     * would keep entries the scanner had already dropped and would double the
     * bytes of the ones it kept. Replace, always.
     *
     * ⚠️ AND IT RIDES THE `progress` TICK RATHER THAN PUSHING ITS OWN EVENT.
     * The provisional map redraws on the same cadence the counters do, which is
     * the one the renderer is tuned against — see `ScanProgress.tops`.
     */
    let tops: ScanProgress['tops'];

    for await (const event of running.events) {
      // The job may have gone terminal between two events — a cancel, or a
      // window that closed. Checking here rather than trusting the cancel path
      // is what makes an in-flight event safe at the moment of a cancel.
      const live = this.deps.jobs.get(jobId);
      if (live === undefined || live.state !== 'running') break;

      switch (event.t) {
        case 'hello':
          // Arrives before the scanner touches the filesystem, so even a scan
          // refused a moment later has already answered this.
          this.deps.observeFda(event.capabilities.fullDiskAccess);
          break;
        case 'top':
          // ⚠️ HELD, NOT PUSHED. `top` arrives on its own schedule and the
          // renderer's is the progress tick's; forwarding immediately would
          // put an unthrottled channel beside a throttled one for data that is
          // drawn on the same frame either way.
          tops = event.tops;
          break;
        case 'progress':
          this.deps.pushProgress({
            jobId,
            entries: event.entries,
            dirs: event.dirs,
            bytes: event.bytes,
            denied: event.denied,
            elapsedMs: event.elapsedMs,
            ...(bytesExpected > 0 ? { bytesExpected } : {}),
            // ⚠️ ABSENT UNTIL THE SCANNER HAS SENT ONE, never an empty array.
            // `ScanProgress.tops` carries the argument: absent means "not yet",
            // empty would mean "this disk has nothing on it", and the
            // provisional map draws them differently.
            ...(tops === undefined ? {} : { tops }),
          });
          // The registry owns the division; this hands it a numerator in the
          // same unit the denominator was given in. On a folder scan the
          // denominator is 0 and this is a no-op rather than a plausible number.
          this.deps.jobs.progress(jobId, event.bytes);
          break;
        case 'warn':
          // Aggregated by the scanner already — one line per CODE, never per
          // occurrence, because a scan without Full Disk Access produces tens
          // of thousands of EPERMs.
          logWarn('scanner', `${event.code} x${event.count} (e.g. ${event.sample})`);
          break;
        default:
          // `volume`, `done`, `error` and `cancelled` are read from the outcome
          // instead. (`top` used to be listed here as "a during-scan preview
          // the UI does not draw yet". It has its own case above now: the
          // treemap's provisional scan map is drawn from exactly those
          // subtotals — `docs/briefs/treemap-context.md`, decision 5.)
          break;
      }
    }

    const outcome = await running.done;
    this.#running.delete(jobId);

    // A cancel already put the job in its terminal state; anything the child
    // said on the way out is ignored by the registry regardless.
    if (outcome.cancelled) return;
    const live = this.deps.jobs.get(jobId);
    if (live === undefined || live.state !== 'running') return;

    if (outcome.refusedProtocolVersion !== undefined) {
      // THE PACKAGING-REGRESSION DETECTOR FIRING. `docs/scanner-contract.md`
      // calls `hello` the highest-value message in the protocol for exactly
      // this: a stale scanner says so in the first few milliseconds, instead of
      // the symptom arriving an hour later as wrong numbers on a chart.
      this.deps.jobs.fail(
        jobId,
        'This copy of DriveShark and its scanner do not match. Reinstalling should fix it.',
        `scanner speaks protocol ${outcome.refusedProtocolVersion}, this build speaks another`,
      );
      return;
    }
    if (!outcome.sawHello) {
      this.deps.jobs.fail(
        jobId,
        'The scanner did not start correctly.',
        `no hello line; exit code ${String(outcome.code)}`,
      );
      return;
    }
    if (outcome.violation !== undefined) {
      this.deps.jobs.fail(
        jobId,
        'The scanner sent something DriveShark could not read.',
        `protocol violation (${outcome.violationCount} total)`,
      );
      return;
    }
    if (outcome.error !== undefined) {
      // ⚠️ THE ONE ERROR CODE THIS BUILD EXPECTS TO SEE. The vendored scanner is
      // the M0 harness: it answers `hello` correctly and then refuses `scan`
      // [verified: run]. Rather than showing the reader an error for something
      // no user did, the service records that this binary cannot scan and runs
      // the MOCK for this job — labelled, like every other mock result. It
      // self-corrects the moment a scanner implementing `scan` is vendored.
      if (outcome.error.code === 'notImplemented') {
        this.#scanUnavailable =
          'This build of the scanner cannot walk a disk yet, so these numbers are ' +
          'invented rather than measured.';
        logWarn('scan', `${jobId}: the scanner answered notImplemented — falling back to the mock`);
        // The picker's rows were built before we knew; re-listing gives every
        // one of them its "these numbers are invented" sentence.
        void this.deps.volumes.refresh();
        this.#runMock(jobId, scanId, bytesExpected, isVolumeScan);
        return;
      }
      this.deps.jobs.fail(
        jobId,
        'The scan could not finish.',
        `${outcome.error.code}: ${outcome.error.message}`,
      );
      return;
    }
    if (outcome.done === undefined) {
      this.deps.jobs.fail(
        jobId,
        'The scan ended without writing a result.',
        `exit code ${String(outcome.code)}, signal ${String(outcome.signal)}`,
      );
      return;
    }

    // The snapshot. `hold` closes whatever was held first — see snapshot-store.
    const held = this.deps.snapshots.hold(scanId, outcome.done.snapshot, {
      rootPathFrom: (view) => view.manifest.volume.root,
      isMock: false,
      isVolumeScan,
    });
    if (!held.ok) {
      this.deps.jobs.fail(jobId, held.message, 'could not open the snapshot the scan wrote');
      return;
    }

    this.deps.jobs.finish(jobId);
    this.#emitReady(jobId, scanId, held.held.view, isVolumeScan);
    logInfo(
      'scan',
      `${jobId} done: ${outcome.done.walkMs}ms walk + ${outcome.done.serializeMs}ms write, ` +
        `${outcome.done.nodeCount} nodes, peak RSS ${outcome.done.peakRssBytes}`,
    );
  }

  /** The mock path. No spawn on this branch — see the box at the top. */
  #runMock(jobId: string, scanId: string, bytesExpected: number, isVolumeScan: boolean): void {
    let view: SnapshotView;
    try {
      view = openMockSnapshot({ volumeRoot: MOCK_VOLUME_ROOT, ...this.deps.mockSnapshot });
    } catch (err) {
      this.deps.jobs.fail(
        jobId,
        'The sample data could not be built.',
        err instanceof Error ? err.message : String(err),
      );
      return;
    }

    const manifest = view.manifest;
    // A volume target keeps the denominator it started with; a folder target
    // borrows the mock's own, so the determinate path is exercised in dev
    // whichever row was pressed.
    const denominator = bytesExpected > 0 ? bytesExpected : manifest.volume.containerUsed;
    const startedAt = Date.now();
    let tick = 0;

    const step = (): void => {
      const live = this.deps.jobs.get(jobId);
      if (live === undefined || live.state !== 'running') return;

      tick += 1;
      const fraction = tick / MOCK_TICKS;
      const bytes = Math.floor(denominator * fraction);
      this.deps.pushProgress({
        jobId,
        entries: Math.floor(manifest.totals.nodeCount * fraction),
        dirs: Math.floor(manifest.totals.nodeCount * fraction * 0.18),
        bytes,
        // A handful of denied entries, because a scan without Full Disk Access
        // is the normal case and the number that explains the whole result. A
        // mock always reporting 0 would leave that UI path unexercised.
        denied: Math.floor(fraction * 3),
        elapsedMs: Date.now() - startedAt,
        ...(bytesExpected > 0 ? { bytesExpected } : {}),
      });
      this.deps.jobs.progress(jobId, bytes);

      if (tick >= MOCK_TICKS) {
        this.#tickers.delete(jobId);
        this.deps.snapshots.holdOpen(
          scanId,
          // A memory-backed view owns no descriptor, so closing it is a no-op —
          // but it still goes through the store, so the open/close ledger the
          // lifecycle test asserts on stays balanced across both paths.
          { view, close: () => undefined },
          { rootPath: manifest.volume.root, isMock: true, isVolumeScan },
        );
        this.deps.jobs.finish(jobId);
        this.#emitReady(jobId, scanId, view, isVolumeScan);
        return;
      }
      this.#tickers.set(jobId, this.#schedule(step, MOCK_TICK_MS));
    };

    this.#tickers.set(jobId, this.#schedule(step, MOCK_TICK_MS));
  }

  /**
   * `scan:ready`, entirely from the manifest.
   *
   * ⚠️ FROM THE MANIFEST RATHER THAN FROM THE `done` MESSAGE, THOUGH BOTH CARRY
   * MOST OF IT. The manifest is what a REOPENED snapshot has; the `done` line is
   * what one particular run said. Reading the manifest means a scan replayed
   * from disk and a scan that just happened report identically, and there is one
   * place each field is spelled. The two agree by construction —
   * `docs/snapshot-format.md` freezes the manifest as mirroring `volume`, `done`
   * and `hello` key-for-key.
   */
  #emitReady(jobId: string, scanId: string, view: SnapshotView, isVolumeScan: boolean): void {
    const m = view.manifest;
    const attributed = toWireBytes(m.totals.attributedBytes, 'attributedBytes');

    // ┌─────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE RECONCILIATION IS A VOLUME-LEVEL CLAIM, AND APPLYING IT TO  │
    // │  A FOLDER SCAN WOULD PRODUCE A SPECTACULAR LIE.                     │
    // │                                                                     │
    // │  ⚠️ FIXED UPSTREAM IN PHASE 3, AND THE GUARD STAYS ANYWAY. The       │
    // │  scanner USED TO compute `hiddenBytes = containerUsed − attributed` │
    // │  whatever it was pointed at, so scanning a 425 KB fixture directory │
    // │  reported `hiddenBytes: 905170444288` — 905 GB of "hidden space" in │
    // │  a folder holding four hundred kilobytes [verified: run, Phase 2].  │
    // │  The scanner agent has since made a folder scan report `0` in both  │
    // │  the `done` line and the manifest, so the ternary below is now      │
    // │  arithmetically redundant for a scan this build just ran.           │
    // │                                                                     │
    // │  It is kept, and deliberately, for two reasons that outlive the fix:│
    // │  a `.dsks` is a PERSISTED format, so a snapshot written by an older │
    // │  scanner still carries the old residual and must not be believed;   │
    // │  and `hiddenBytes` is the product's headline honesty claim, where   │
    // │  the cost of one redundant comparison is nothing and the cost of    │
    // │  trusting a regressed upstream is the number DriveShark exists to   │
    // │  show. Free and purgeable stay regardless — they are true facts     │
    // │  about the container the folder lives on.                           │
    // └─────────────────────────────────────────────────────────────────────┘
    const ready: ScanReady = {
      jobId,
      scanId,
      rootId: view.rootIndex,
      volumeUsedBytes: isVolumeScan
        ? toWireBytes(m.volume.containerUsed, 'volumeUsedBytes')
        : attributed,
      attributedBytes: attributed,
      // ⚠️ `toWireResidual`, NOT `toWireBytes`. This number MAY BE NEGATIVE and
      // a negative one must reach the screen — see `ScanReady.hiddenBytes` and
      // `bytes.ts`. The strict guard would have thrown here and destroyed the
      // one diagnostic `docs/scanner-contract.md` asks to be surfaced loudly.
      hiddenBytes: isVolumeScan ? toWireResidual(m.totals.hiddenBytes, 'hiddenBytes') : 0,
      freeBytes: toWireBytes(m.volume.free, 'freeBytes'),
      freePurgeableBytes: toWireBytes(m.volume.freePurgeable, 'freePurgeableBytes'),
      cloneMappingUnsupported: !m.scanner.capabilities.cloneMapping,
      entriesTotal: m.totals.nodeCount,
      // A scan that just finished is by definition current. Only a deletion
      // ages it, and only `markStale` says so.
      stale: false,
    };
    this.#lastReady = ready;
    this.deps.pushReady(ready);
    if (m.volume.source === 'statfs') {
      // `docs/scanner-contract.md`: `diskutil` is the container truth and
      // `statfs` under-reports, which flows straight into the hidden-space
      // arithmetic. Recording which source answered makes the cause available
      // at the point the number looks wrong.
      logWarn('scan', `${scanId}: container numbers came from statfs, which under-reports`);
    }
    if (isVolumeScan && m.totals.hiddenBytes < 0) {
      logError(
        'scan',
        `${scanId}: NEGATIVE RESIDUAL (${m.totals.hiddenBytes}) — attributed bytes exceed ` +
          `containerUsed, which is a double-count bug (firmlink or hardlink), not a display problem`,
      );
    }
  }

  // --- Naming ---------------------------------------------------------------

  /**
   * One cell, narrowed to the wire.
   *
   * ⚠️ `kind` IS PASSED THROUGH AND `nodeId` IS NOT, for the reason
   * `CellWire.nodeId` spells out at length: on this side of the boundary a
   * nodeId is a capability, the engine gives a synthetic tile the PARENT's id,
   * and the treemap's marquee turns one forgotten `kind` check into a hundred
   * mis-staged directories rather than one.
   */
  #cellToWire(held: HeldScan, cell: Cell, kinds: KindIndex, root: Cell): CellWire {
    // ⚠️ ASSIGNED THROUGH A WIDENED LOCAL RATHER THAN COMPARED IN PLACE, AND
    // IT IS INHERITED FROM THE SUNBURST'S `#toWire` BECAUSE IT EARNED ITS KEEP
    // THERE. That one was written while the engine's `Arc['kind']` was still
    // `'node' | 'smaller'`, so comparing against `'hidden'` in place was a type
    // error; assigning into the wider WIRE type and branching there meant the
    // engine could land `'hidden'` with no edit to this file at all. The same
    // property is worth having for the next kind.
    const kind: CellWire['kind'] = cell.kind;
    const isNode = kind === 'node';
    // Only a real node can have read through to anything. A fold and hidden
    // space are not nodes, so neither has an interior of somebody else's
    // children — and neither carries a usable `nodeId` to walk a chain from.
    const hoistedNames = isNode ? this.#hoistedNames(held, cell) : undefined;
    const isFold = kind === 'smaller';
    // ⚠️ BOTH HALVES OR NEITHER. A fold that swallowed only residual bytes —
    // a denied subtree, hardlink dedup — names nothing, and the engine says so
    // with `-1` and `0n` rather than with a plausible id. See
    // `CellWire.foldLargestName` for why this cannot be derived downstream.
    const foldLargestId = isFold ? (cell.foldLargestNodeId ?? -1) : -1;
    const foldLargestBytes = isFold ? (cell.foldLargestBytes ?? 0n) : 0n;
    const hasFoldLargest = foldLargestId >= 0 && foldLargestBytes > 0n;
    // Only a real node can have had an interior to close. The engine never
    // writes a zero count, and this restates the floor rather than trusting it.
    const closedCount = isNode ? (cell.closedCount ?? 0) : 0;
    const closedLargestBytes = isNode ? (cell.closedLargestBytes ?? 0n) : 0n;
    // ⚠️ THE FOLD WHOSE TAIL IS NOT THE ROOT'S. Under an explosion the root
    // cell holds two folds; the engine gives each the id of the node whose tail
    // it is, so the one that does NOT carry the root's own id is the dominant
    // child's — the folder no tile draws. That comparison is the whole test,
    // and it is exact: every other fold on every other map is its own parent's.
    const isExplodedFold =
      isFold && (root.explodedNodeId ?? -1) >= 0 && cell.parentCell === 0 && cell.nodeId !== root.nodeId;
    return {
      nodeId: isNode ? cell.nodeId : -1,
      parentCell: cell.parentCell,
      depth: cell.depth,
      x: cell.x,
      y: cell.y,
      w: cell.w,
      h: cell.h,
      sizeBytes: toWireBytes(cell.size, 'cell.size'),
      kind,
      foldedCount: cell.foldedCount,
      foldedBytes: toWireBytes(cell.foldedBytes, 'cell.foldedBytes'),
      branch: cell.branch,
      // ⚠️ SYNTHETIC TILES ARE `other` AT A SHARE OF ZERO, WHICH IS A CLAIM
      // RATHER THAN A PLACEHOLDER. A fold and hidden space are bytes nobody
      // classified — the fold's contents were never read closely enough and
      // hidden space was never read at all — so painting them in the dominant
      // class of the parent they sit in would colour "we could not tell" as
      // though we could. Zero share is drawn as an uncoloured tile, which is
      // the honest picture and the same rule `kind.ts` applies to a denied
      // subtree.
      kindClass: isNode ? kindClassOf(kinds, cell.nodeId) : 'other',
      kindShare: isNode ? (kinds.sharePct[cell.nodeId] ?? 0) : 0,
      // ⚠️ READ FROM THE FLAG BITS RATHER THAN INFERRED FROM THE LAYOUT, AND
      // THE DIFFERENCE ONLY SHOWS AT THE BOTTOM OF THE MAP. "It has children
      // drawn under it" is true of most folders and false of every folder on
      // the deepest drawn level — which is exactly where somebody who has
      // zoomed in is looking. The snapshot knows the answer for nothing; a
      // renderer guessing it would badge a folder as a file at depth `depth`
      // and nowhere else, which is the kind of wrongness that gets filed as
      // "the badge is flaky".
      isDir: isNode && nodeFlags.isDirectory(held.view.flags(cell.nodeId)),
      name: isNode ? this.#displayName(held, cell.nodeId) : labelForKind(kind),
      // ⚠️ SPREAD RATHER THAN ASSIGNED, SO THE KEY IS ABSENT AND NOT
      // `undefined`. `CellWire.hoistedNames` documents absence as the claim
      // "this tile's interior is its own children", which is most tiles on
      // most maps — and a map of twenty thousand cells that wrote the key
      // anyway would put twenty thousand `"hoistedNames":null`s on a wire
      // whose whole job is to cross once per re-root.
      //
      // ⚠️ AND EVERY MARK BELOW FOLLOWS THE SAME RULE, IN A FIXED ORDER. They
      // describe things a tile cannot say for itself — what is inside a fold,
      // what a gate closed, which folder a promoted level's remainder belongs
      // to — and each is absent on the tiles it has nothing to say about, which
      // on a normal map is nearly all of them.
      ...(hoistedNames === undefined ? {} : { hoistedNames }),
      ...(hasFoldLargest
        ? {
            foldLargestName: this.#displayName(held, foldLargestId),
            foldLargestBytes: toWireBytes(foldLargestBytes, 'foldLargestBytes'),
          }
        : {}),
      ...(closedCount > 0 ? { closedCount } : {}),
      // ⚠️ SEPARATE FROM THE COUNT, NOT PAIRED WITH IT. Everything inside a
      // closed tile can be zero bytes, and "none over 0 bytes" is a sentence
      // about nothing — so the count stands alone there and the subtitle drops
      // its second clause. `CellWire.closedLargestBytes` carries the rule.
      ...(closedCount > 0 && closedLargestBytes > 0n
        ? { closedLargestBytes: toWireBytes(closedLargestBytes, 'closedLargestBytes') }
        : {}),
      // The fold's own node is the folder it is the remainder of — `Users`,
      // not `Users › alex`. `CellWire.contextName` argues the difference.
      ...(isExplodedFold ? { contextName: this.#displayName(held, cell.nodeId) } : {}),
    };
  }

  /**
   * The display names of the chain a tile's interior was laid from, or
   * `undefined` when the tile's interior is its own children.
   *
   * ⚠️ THE CELL DECIDES WHETHER TO ASK, AND THE ENGINE DECIDES WHAT THE ANSWER
   * IS. `cell.hoistedNodeId` is the layout's own record that it read through
   * (`?? -1` because `layout/provisional.ts` builds `Cell` literals without the
   * field, where absent and `-1` mean the same thing), and `hoistChain` is the
   * ONE spelling of the chain rule — the same `hoistStep` the layout walked
   * inline. Restating "90% and not a file" here is how the toolbar comes to
   * name a folder the map did not open at; the engine's own hoist suite pins
   * the two against each other over every parent of the 200k fixture at both
   * settings.
   *
   * ⚠️ COSTS NOTHING ON A MAP THAT HOISTS NOTHING. The `hoistedNodeId` test
   * comes first, so the chain walk happens on the handful of tiles that
   * actually read through rather than once per cell — and never on a hover
   * path, which does not come back to main at all.
   *
   * ⚠️ NAMES, THROUGH THE SAME `#displayName` THE TILE'S OWN NAME USES, so a
   * link cannot be spelled one way in the chain and another way on the tile it
   * later becomes when somebody zooms into it. Never `view.path`: this is a
   * SEQUENCE of names, and the paths rule at the top of `shared/ipc.ts` has no
   * "but it is only one component each" clause.
   */
  #hoistedNames(held: HeldScan, cell: Cell): string[] | undefined {
    if ((cell.hoistedNodeId ?? -1) < 0) return undefined;
    const chain = hoistChain(held.view, cell.nodeId);
    if (chain.length === 0) return undefined;
    return chain.map((id) => this.#displayName(held, id));
  }

  /**
   * The folder the map exploded through, named and sized — or `undefined` on
   * every map that did not explode.
   *
   * ⚠️ THE ROOT CELL DECIDES, EXACTLY AS IT DOES FOR THE READ-THROUGH. The
   * layout's own record is `cells[0].explodedNodeId`, and re-deriving "which
   * child holds 70% of the basis" here would be a second spelling of a rule
   * with four refusals in it (a directory, with children, at or above the
   * share, and not under `expandSmaller`) — a toolbar that named a folder the
   * map did not open at is exactly what one of those refusals prevents.
   */
  #explodedFacts(held: HeldScan, rootCell: Cell): ExplodedFacts | undefined {
    const explodedNodeId = rootCell.explodedNodeId ?? -1;
    if (explodedNodeId < 0) return undefined;
    return {
      explodedNodeId,
      explodedName: this.#displayName(held, explodedNodeId),
      explodedSizeBytes: toWireBytes(held.view.node(explodedNodeId).size, 'explodedSizeBytes'),
    };
  }

  /**
   * Where the WHOLE MAP opened, as names — the field the chrome prints.
   *
   * ⚠️ ONE FIELD, TWO LAYOUT RULES, AND THE READ-THROUGH'S ANSWER IS PASSED
   * THROUGH UNTOUCHED. When the root only reads through, this hands back the
   * root cell's own `hoistedNames` array — the same array, not a copy, so the
   * toolbar and the tile are provably one answer. When the root EXPLODES, the
   * chain runs further than the hoist did: down to the exploded node, through
   * the read-through's links first if there were any, because both rules walk
   * the same downward path and the parent links already record it.
   *
   * ⚠️ WALKED UP FROM THE ENGINE'S ANSWER RATHER THAN DOWN FROM A RULE. The
   * exploded node is a fact the layout reports; the names between it and the
   * root are a fact about the tree. Nothing here re-decides which child was
   * dominant, which is the one way this could come to disagree with the map.
   */
  #rootChainNames(
    held: HeldScan,
    rootId: number,
    rootCell: Cell,
    hoistedNames: string[] | undefined,
  ): string[] | undefined {
    const explodedNodeId = rootCell.explodedNodeId ?? -1;
    if (explodedNodeId < 0) return hoistedNames;

    const names: string[] = [];
    let cursor = explodedNodeId;
    // Bounded by the tree's own depth, and it terminates on the root's
    // `parent === index` convention as well as on the layout root — a chain
    // that walked past the map's root would be naming folders the map is not
    // inside. Either way it stops; `names` is only used if it stopped at the
    // layout root, so a broken parent link degrades to the hoist answer rather
    // than to a wrong sentence in the toolbar.
    for (let steps = 0; steps <= EXPLODED_CHAIN_MAX_STEPS; steps += 1) {
      if (cursor === rootId) return names;
      const record = held.view.node(cursor);
      names.unshift(this.#displayName(held, cursor));
      if (record.parent === cursor) break;
      cursor = record.parent;
    }
    return hoistedNames;
  }

  /**
   * The Kind index for this scan, computed on first use and cached with it.
   *
   * See `#kindIndexes` for why it is lazy and why it is a `WeakMap`.
   */
  #kindIndex(held: HeldScan): KindIndex {
    const cached = this.#kindIndexes.get(held);
    if (cached !== undefined) return cached;
    const start = Date.now();
    const index = computeKindIndex(held.view);
    this.#kindIndexes.set(held, index);
    this.kindIndexBuilds += 1;
    // Logged rather than measured in a test alone: this is the one O(nodes)
    // walk that happens outside a scan, so if the Kind mode ever feels slow on
    // a real volume, the number is already in the log next to the node count.
    logInfo(
      'scan',
      `${held.scanId}: classified ${held.view.nodeCount} nodes for the Kind colour mode ` +
        `in ${Date.now() - start}ms`,
    );
    return index;
  }

  /**
   * A node's name, with the root's empty one substituted.
   *
   * ⚠️ THE ROOT'S NAME IS EMPTY BY FROZEN DECISION, so this is not a defensive
   * `|| 'Untitled'`: it is the documented substitution
   * (`docs/snapshot-format.md`), and without it the centre of every chart and
   * the first crumb of every trail would be blank.
   */
  #displayName(held: HeldScan, nodeId: number): string {
    const name = held.view.name(nodeId);
    if (name.length > 0) return name;
    // ⚠️ THE SAME RULE THE PICKER USED, FROM THE SAME FUNCTION. A real run had
    // this branch spelling `/System/Volumes/Data` as "Data" while the picker
    // row said "Macintosh HD" — the same disk under two names, one screen
    // apart. `volume-names.ts` exists because of that.
    return volumeNameFor(held.rootPath);
  }

  /**
   * `~` for the home directory.
   *
   * Not security — the rest of the path still crosses, and it is meant to. It is
   * so the inspector does not print somebody's short username into a screenshot
   * they are about to paste into a bug report.
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ IT NEVER FIRED ON THE STARTUP DISK, WHICH IS THE ONE DISK IT WAS     │
   * │  WRITTEN FOR, AND IT FAILED BY DOING NOTHING.                            │
   * │                                                                          │
   * │  macOS splits the startup volume and mounts the writable half at         │
   * │  `/System/Volumes/Data`, so the scanner walks that and every path it     │
   * │  reports is prefixed with it: `/System/Volumes/Data/Users/<name>/…` for  │
   * │  a file whose owner has only ever seen `/Users/<name>/…`. `homeDir` is   │
   * │  `os.homedir()`, which answers the SHORT form — so the prefix test could │
   * │  never match, the abbreviation silently no-opped, and the rail printed   │
   * │  the long path in full. The design review's words for that read-out were │
   * │  "true and unhelpful", which is exactly what a silent no-op looks like   │
   * │  from outside.                                                           │
   * │                                                                          │
   * │  Both sides are now stripped before they are compared, so either         │
   * │  spelling of either value matches. The comparison is the only place the  │
   * │  strip happens.                                                          │
   * │                                                                          │
   * │  ⚠️ AND A PATH THAT IS NOT UNDER HOME IS RETURNED AS MEASURED, PREFIX    │
   * │  AND ALL. Stripping the data root from every display path would be a     │
   * │  second, unearned claim: the top level of the data volume is only        │
   * │  reachable at `/` where a FIRMLINK says so (`/usr/share/firmlinks`), so  │
   * │  `/System/Volumes/Data/SomeFolder` shortened to `/SomeFolder` would be a │
   * │  path that does not resolve — Gotcha 6's trap wearing a display hat.     │
   * │  Under `homeDir` we are not guessing: the OS told us where home is, so   │
   * │  the two spellings are known to be the same directory. The rail keeps    │
   * │  its own strip for everything else, by its own argument.                 │
   * │                                                                          │
   * │  ⚠️ HOME ITSELF ABBREVIATES TO `~`, not to the full path. The old test   │
   * │  was `startsWith(home + '/')`, which misses the home directory exactly   │
   * │  — and on a treemap that opens inside somebody's home by explosion, the  │
   * │  home directory is the single most likely thing to be selected.          │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  #abbreviate(path: string): string {
    const home = this.deps.homeDir;
    if (home === undefined || home.length === 0) return path;
    const barePath = withoutDataRoot(path);
    const bareHome = withoutDataRoot(home);
    if (barePath === bareHome) return '~';
    return barePath.startsWith(`${bareHome}/`) ? `~${barePath.slice(bareHome.length)}` : path;
  }
}

/**
 * A path with the startup volume's data root taken off the front, or the path
 * unchanged when it does not carry one.
 *
 * ⚠️ THE `/` TEST IS NOT DECORATION. `/System/Volumes/DataStuff` starts with the
 * prefix as a STRING and is a different volume entirely; slicing it would leave
 * `Stuff`, a relative path, from a function whose whole contract is that it
 * returns an absolute one. The data root exactly — with nothing after it — is
 * likewise left alone: it is a mount point, not something inside one.
 */
function withoutDataRoot(path: string): string {
  if (!path.startsWith(STARTUP_DATA_ROOT)) return path;
  const rest = path.slice(STARTUP_DATA_ROOT.length);
  return rest.startsWith('/') ? rest : path;
}

/**
 * What to call a tile that is not a node.
 *
 * Exported for the test: it is reached through two private methods, and calling
 * it directly is the only way to pin the words themselves.
 */
export function labelForKind(kind: CellWire['kind']): string {
  // Every non-node kind gets a name here rather than in a renderer, so three
  // concurrent view agents cannot each invent a different word for the same
  // tile. A kind with no entry falls through to its own string — visible and
  // wrong-looking, which is the right failure for a kind nobody has named yet.
  if (kind === 'hidden') return 'hidden space';
  // ⚠️ `smaller items`, THE SAME TWO WORDS `renderer/lib/scan-copy.ts`'s
  // `foldTitle` PUTS A COUNT IN FRONT OF, AND THE SPELLING IS PINNED THERE.
  // The design-review pass gave the fold one vocabulary across the tile, the
  // inspector, the spoken row and the CLI's dump; `objects` was the old word
  // and it carried no information a grey tile at the end of a row did not
  // already give. Main cannot import a renderer module — nothing in `main/`
  // does — so this is the second spelling of two, and `app-scan-service.test.ts`
  // asserts the two against each other rather than against a literal, on the
  // precedent `main/prefs.ts` set for the depth default.
  if (kind === 'smaller') return 'smaller items';
  return kind;
}

/**
 * Read one node's class out of the engine's `Uint8` index.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ `KIND_ORDER` IS THE ONLY `Uint8` → CLASS MAPPING, AND THIS IS THE     │
 * │  ONLY PLACE THE APP READS IT. `kind.ts` says so in as many words, and the │
 * │  reason it matters here is that the wire union in `shared/ipc.ts` is a    │
 * │  SECOND spelling of the same six members. This assignment is what ties    │
 * │  them together: a member added to `KIND_ORDER` and not to `CellWire`      │
 * │  fails to compile RIGHT HERE, which is the intended failure and the whole │
 * │  argument for not just widening the wire type to `string`.                │
 * │                                                                          │
 * │  ⚠️ AND THE FALLBACK IS `'other'` RATHER THAN A THROW. An index outside   │
 * │  the table means the arrays and the snapshot disagree about how many      │
 * │  nodes there are, which is a bug — but the map is a picture of somebody's │
 * │  disk and refusing to draw it over one uncolourable tile would be a       │
 * │  worse answer than drawing that tile grey. `other` at a share of 0 is     │
 * │  exactly what `kind.ts` itself uses for "nobody could attribute this".    │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
function kindClassOf(kinds: KindIndex, nodeId: number): CellWire['kindClass'] {
  const slot = kinds.kindOf[nodeId];
  if (slot === undefined) return 'other';
  return KIND_ORDER[slot] ?? 'other';
}

/**
 * A refusal, with the diagnostic split off from the sentence.
 *
 * ⚠️ `detail` NEVER CARRIES A PATH — see `Failure` in `shared/ipc.ts`. An id, a
 * node number and a channel name are all things main already knows the renderer
 * knows.
 */
function refuse<T>(message: string, detail: string): Result<T> {
  logWarn('scan', detail);
  return { ok: false, error: { message, detail } };
}

/**
 * The last component of a path, for a label.
 *
 * ⚠️ THE POINT IS THE SUBTRACTION. A chosen folder is an absolute path whose
 * parent directories contain a home directory and often a real name; the only
 * part of it the app has any use for is what to call the scan.
 */
function basename(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  const cut = trimmed.lastIndexOf('/');
  return cut === -1 ? trimmed : trimmed.slice(cut + 1);
}
