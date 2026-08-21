/**
 * collector.ts — the staging area, and the only road to a deletion.
 *
 * `docs/tasks.md` P1.2: files are staged, reviewed, and only then removed.
 * Deletion is never one click away from a hover — which is the whole reason
 * this is a durable set the user assembles rather than an action on a node.
 *
 * ⚠️ ELECTRON-FREE AND NODE-FREE. `realpath`, `stat`, the batch re-stat and
 * `shell.trashItem` all arrive as injected capabilities, so the guard logic —
 * the most dangerous code in this product — is exercised by tests that cannot
 * touch a real disk.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE GUARD IS IMPORTED, NOT REIMPLEMENTED, AND NOT PROBED FOR. ⚠️⚠️  │
 * │                                                                          │
 * │  `@driveshark/engine`'s pure `guardPath` refuses volume roots, SIP        │
 * │  paths, `/Library` and `~/Library` themselves, `$HOME`, the standard     │
 * │  home folders and `.Trash`. Phase 1 reached for it through a runtime      │
 * │  capability check and refused every deletion when it was absent, because │
 * │  the engine was being written concurrently. It has landed, so the check  │
 * │  is gone and the import is direct: a permanent capability check is a     │
 * │  permanent invitation to ship a build where the guard is quietly         │
 * │  missing, and a missing import is a compile error instead.               │
 * │                                                                          │
 * │  What has NOT changed is why there is no local fallback. A second guard  │
 * │  written here to keep things moving would be the one that forgot a rule, │
 * │  and the rule it forgot would be discovered by somebody's Documents      │
 * │  folder going to the Trash. AGENTS.md: "the user's real disk is never    │
 * │  the deletion test subject."                                            │
 * │                                                                          │
 * │  ⚠️ THE FLAG-BASED REFUSALS ARE STILL MAIN'S. `guardPath` is pure and     │
 * │  reasons about path COMPONENTS; `immutable`, `restricted` and            │
 * │  `no-longer-there` are facts about live data at the moment of deletion,  │
 * │  which is why the re-stat below adds them and the engine's brief says it │
 * │  cannot.                                                                 │
 * │                                                                          │
 * │  ⚠️ AND A MOCK SCAN IS REFUSED WHOLESALE, NOW AT STAGING RATHER THAN AT   │
 * │  DELETION. Its paths are fiction, so nothing from one may ever reach the │
 * │  OS — and refusing at `add` means the fiction never becomes a row that   │
 * │  looks stageable. See `add`.                                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE DELETION ORDER IS FIXED AND EVERY STEP FAILS CLOSED. ⚠️⚠️        │
 * │                                                                          │
 * │  For every item, in this order and no other:                             │
 * │                                                                          │
 * │    1. RE-STAT   one `driveshark-scan stat` spawn for the WHOLE BATCH,    │
 * │                 immediately before anything is touched. Missing → `gone`,│
 * │                 different object or different size → `skipped-changed`,  │
 * │                 immutable / SIP / mount point → `refused`.               │
 * │    2. RE-GUARD  `guardPath` again, on the resolved path, even though     │
 * │                 staging already ran it. Volume roots move: a disk        │
 * │                 mounted since the item was staged can make a path that   │
 * │                 was ordinary into a volume root.                         │
 * │    3. TRASH     `shell.trashItem`, and only now.                         │
 * │                                                                          │
 * │  ⚠️ `trash` IS UNREACHABLE FROM ANY EARLIER FAILURE. Every branch that   │
 * │  cannot complete a check `continue`s to the next item; none of them fall │
 * │  through. `app-collector-delete.test.ts` asserts the trash capability is │
 * │  never called after a re-stat that did not answer or a guard that        │
 * │  refused, because that is the one property of this file whose absence    │
 * │  costs somebody a file rather than a number on a screen.                 │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import type {
  CollectorItem,
  CollectorItemState,
  CollectorOutcome,
  CollectorState,
  JobHandle,
  RefusalKind,
  Result,
} from '../shared/ipc.js';
import { guardPath } from '@driveshark/engine';
import { JobRegistry } from './jobs.js';
import { ScanService } from './scan-service.js';
import type { ReStatEntry, ReStatter } from './re-stat.js';
import { sameObject } from './re-stat.js';
import { volumeNameFor } from './volume-names.js';
import { logInfo, logWarn } from './log.js';

/** Live facts about a path, read immediately before it is deleted. */
export interface LiveStat {
  exists: boolean;
  sizeBytes: number;
  isDirectory: boolean;
  /**
   * `SF_IMMUTABLE` / `UF_IMMUTABLE`. A flag-based refusal, which is main's.
   *
   * ⚠️ A NODE `lstat` CANNOT ANSWER THIS ON macOS AND WILL ALWAYS SAY `false`.
   * There is no `flags` property on Node's `fs.Stats` [verified: run, Node
   * 24.15 darwin], so any implementation of this capability built on `fs.lstat`
   * reports every file as mutable — including one with `chflags uchg` set. The
   * DELETION path therefore does not rely on this field at all; it uses the
   * scanner's `stat`, which reads `st_flags` in Swift where it exists. This
   * capability survives for `addDropped`, where the question is only "how big
   * is the thing that was dropped".
   */
  immutable: boolean;
}

export interface CollectorDeps {
  jobs: JobRegistry;
  scans: ScanService;
  /** Pushed on `EVT.collector` whenever the staged set changes. */
  onChanged: (state: CollectorState) => void;
  /**
   * `fs.realpath`. Resolves symlinks, `..` and macOS's `/tmp` → `/private/tmp`.
   *
   * ⚠️ REQUIRED BEFORE THE GUARD, NEVER AFTER. `guardPath` reasons about
   * literal path components — it refuses `/System`, `$HOME` itself, `.Trash`.
   * Every one of those can be spelled another way through a symlink, so a guard
   * run on an unresolved string is a guard with a documented bypass.
   * `null` when the path does not resolve, which is an ordinary answer for a
   * file that was dragged in and then moved.
   */
  realpath: (path: string) => Promise<string | null>;
  /** Size a dropped path at staging time. NOT the deletion re-stat — see `LiveStat`. */
  stat: (path: string) => Promise<LiveStat>;
  /**
   * The batch re-stat: one `driveshark-scan stat` spawn for a whole deletion.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ OPTIONAL IN THE TYPE, MANDATORY IN EFFECT. Its ABSENCE REFUSES     │
   * │  EVERY DELETION rather than falling back to `stat` above.              │
   * │                                                                       │
   * │  A fallback would be the tempting shape — the app keeps working in a   │
   * │  build with no scanner — and it is exactly wrong here. The Node        │
   * │  `lstat` fallback cannot see `SF_IMMUTABLE`, `UF_IMMUTABLE` or         │
   * │  `SF_RESTRICTED` at all on macOS, so it would answer "nothing objects" │
   * │  for a SIP-protected file and a locked one alike. That is not a        │
   * │  degraded check, it is a check that has been removed while continuing  │
   * │  to return a value — and the value it returns is "go ahead".           │
   * │                                                                       │
   * │  So it is optional only so that `main/ipc.ts` can be wired in a        │
   * │  separate commit from this one, and the un-wired state is a visible    │
   * │  refusal with a sentence rather than a silent loss of the guard.       │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  reStat?: ReStatter;
  /**
   * `shell.trashItem`.
   *
   * ⚠️ THE ONLY DELETION PRIMITIVE IN THIS CODEBASE. AGENTS.md bans `fs.rm`
   * outright — not discourages, bans — because there is no correct use of it in
   * this product and its presence anywhere means a future refactor can route a
   * user's file into it. The Trash is recoverable, and it is what a macOS user
   * expects when something disappears.
   */
  trash: (path: string) => Promise<void>;
  /** Where the user's home is, for the guard's context. */
  homeDir: string;
  /** Every mounted volume's root, for the guard's context AND for `trashVolume`. */
  volumeRoots: string[];
}

/**
 * Most items one collector may hold.
 *
 * A drop of a whole volume is a mistake rather than an intent, and a
 * confirmation list nobody can read to the end is not a confirmation. Refusing
 * with a sentence beats silently staging something the user cannot review.
 */
const MAX_ITEMS = 500;

/** Longer than any real path; a guard against a runaway string, not a rule. */
const MAX_PATH_LENGTH = 4096;

/** What the object looked like when it was staged, for the change check. */
interface Identity {
  device: number;
  inode: number;
  allocatedBytes: number;
}

interface Staged extends CollectorItem {
  /** The resolved path. ⚠️ Main's eyes only — `CollectorItem` carries the display form. */
  realPath: string;
  /**
   * Which scan numbered `nodeId`, or `null` when the row never came from one.
   *
   * ⚠️ HELD BESIDE THE INDEX RATHER THAN ASSUMED, BECAUSE THE INDEX ALONE
   * CANNOT SAY WHETHER IT IS STILL TRUE. `CollectorItem.nodeId` carries the
   * argument: the staged set survives a rescan and the arena renumbers, so the
   * only way to know an index still means what it meant is to remember which
   * snapshot it was read out of and ask whether that one is still open.
   * Main's eyes only — the wire carries the ANSWER (`nodeId` or `-1`), not the
   * evidence.
   */
  scanId: string | null;
  /**
   * The object this row was staged against, when it could be established.
   *
   * ⚠️ `null` IS NOT "UNCHANGED", IT IS "NO BASELINE", and the two are handled
   * differently at deletion: without an identity the change check falls back to
   * comparing the SIZE the scan recorded, which still catches a file that grew
   * or shrank but cannot catch one that was replaced by a different file of the
   * same size. Stated rather than papered over.
   */
  identity: Identity | null;
}

/**
 * Which volume's Trash a path would go to, by name.
 *
 * ⚠️ THE LONGEST MATCHING ROOT WINS, AND THAT IS THE WHOLE SUBTLETY. Volume
 * roots nest: `/` is a prefix of `/System/Volumes/Data`, which is a prefix of
 * nothing but would still lose to `/` under a first-match rule — and the answer
 * would be the startup disk for every file on every external drive. macOS keeps
 * a per-volume `.Trashes`, so getting this wrong tells somebody their file can
 * be recovered from a Trash it is not in.
 *
 * `null` when no root matches, which is the honest answer when main was handed
 * no volume roots at all (which is the case until `main/ipc.ts` supplies them —
 * see this agent's report).
 */
export function trashVolumeFor(realPath: string, volumeRoots: readonly string[]): string | null {
  let best: string | null = null;
  for (const root of volumeRoots) {
    if (root.length === 0) continue;
    const withSlash = root.endsWith('/') ? root : `${root}/`;
    if (realPath !== root && !realPath.startsWith(withSlash)) continue;
    if (best === null || root.length > best.length) best = root;
  }
  return best === null ? null : volumeNameFor(best);
}

export class Collector {
  readonly #items = new Map<string, Staged>();
  #next = 1;
  /** The most recent finished delete job. Replayed by `collector:list`. */
  #lastOutcome: CollectorOutcome | null = null;

  constructor(private readonly deps: CollectorDeps) {}

  state(): CollectorState {
    const items: CollectorItem[] = [];
    let totalBytes = 0;
    let refusedCount = 0;
    for (const staged of this.#items.values()) {
      items.push({
        itemId: staged.itemId,
        // ⚠️ ANSWERED FRESH ON EVERY READ RATHER THAN STORED. The row does not
        // change when a rescan lands — nothing tells the collector one has —
        // so the only honest moment to decide whether the index still means
        // anything is the moment somebody asks. See `#liveNodeId`.
        nodeId: this.#liveNodeId(staged),
        name: staged.name,
        displayPath: staged.displayPath,
        sizeBytes: staged.sizeBytes,
        isDirectory: staged.isDirectory,
        refusal: staged.refusal,
        state: staged.state,
        trashVolume: staged.trashVolume,
      });
      // ⚠️ THE SUM EXCLUDES REFUSED ROWS. Counting one in would promise back
      // space the app has already decided it will not take — a lie told by
      // arithmetic, which is the hardest kind to notice. `CollectorState`
      // states the rule; this is where it is true.
      if (staged.refusal === null) totalBytes += staged.sizeBytes;
      else refusedCount += 1;
    }
    return { items, totalBytes, refusedCount, lastOutcome: this.#lastOutcome };
  }

  /**
   * The arena id for this row, or `-1` once it stops meaning anything.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE TEST IS "IS THAT SNAPSHOT STILL THE ONE HELD", AND `source()`  │
   * │  ANSWERS IT EXACTLY. `snapshot-store.ts` holds ONE snapshot, and a     │
   * │  superseded `scanId` stops resolving — so a row staged from a scan     │
   * │  that has since been replaced by a rescan, a folder scan or another    │
   * │  volume gets `undefined` here and reports `-1`.                        │
   * │                                                                       │
   * │  ⚠️ AND `-1` IS A REFUSAL TO GUESS, NOT A DEGRADED ANSWER. The         │
   * │  alternative — keep reporting the old index — is the failure           │
   * │  `store.ts` clears `selectedIds` for and the morph cuts for, except    │
   * │  one boundary further along where the list in question is the one that │
   * │  feeds a deletion. Reporting an index that now names a different file  │
   * │  would let ⌥⌫ silently un-stage the wrong row, and the user would be   │
   * │  looking at a tray that no longer says what they think it says.        │
   * │                                                                       │
   * │  Nothing else about the row degrades: the deletion runs off            │
   * │  `realPath` and a fresh re-stat and has never consulted this.          │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  #liveNodeId(staged: Staged): number {
    if (staged.nodeId < 0 || staged.scanId === null) return -1;
    return this.deps.scans.source(staged.scanId) === undefined ? -1 : staged.nodeId;
  }

  /**
   * Stage nodes of an open scan.
   *
   * ⚠️ A MOCK SCAN IS REFUSED HERE, NOT AT DELETION. It used to be refused only
   * when the collector was emptied, which left a tray full of rows that looked
   * exactly like real ones and failed as a batch at the last moment. Refusing at
   * the point of staging means the fiction never becomes a stageable row, and
   * the sentence arrives while the user is still looking at the thing they
   * clicked. The deletion-time check stays as well — see `emptyCollector` — for
   * the same reason the guard runs twice.
   */
  async add(scanId: string, nodeIds: number[]): Promise<Result<CollectorState>> {
    const held = this.deps.scans.source(scanId);
    if (held === undefined) {
      return this.#refuse('That scan is no longer open.', `unknown scanId ${scanId}`);
    }
    if (held.isMock) {
      return this.#refuse(
        'These results are not from a real scan, so there is nothing to remove.',
        'collector:add against a mock scan',
      );
    }
    if (this.#items.size + nodeIds.length > MAX_ITEMS) {
      return this.#refuse(
        `The collector holds at most ${MAX_ITEMS} items.`,
        `add of ${nodeIds.length} would exceed ${MAX_ITEMS}`,
      );
    }

    for (const nodeId of nodeIds) {
      // Through the SERVICE rather than the view, so the root-name substitution
      // and the `~` abbreviation happen in exactly one place — a collector row
      // showing a different path from the inspector, for the same node, is the
      // kind of inconsistency that makes somebody distrust the confirmation
      // step this whole file exists to provide.
      //
      // ⚠️ `record()`, THE SYNCHRONOUS SNAPSHOT READ, NOT `details()`. The
      // latter now performs a live `lstat` for the preview's apparent size, and
      // staging five hundred items must not become five hundred syscalls on a
      // path where the answer is not even used.
      const details = this.deps.scans.record(scanId, nodeId);
      const realPath = this.deps.scans.realPath(scanId, nodeId);
      if (!details.ok || realPath === undefined) {
        return this.#refuse('That item is no longer in this scan.', `unknown nodeId ${nodeId}`);
      }
      this.#stage({
        name: details.data.name,
        displayPath: details.data.displayPath,
        realPath,
        sizeBytes: details.data.sizeBytes,
        isDirectory: details.data.isDirectory,
        // Both halves, together: an index is meaningless without the snapshot
        // that numbered it, and `#liveNodeId` needs the second half to know
        // when the first has expired.
        nodeId,
        scanId,
      });
    }
    await this.#captureIdentities();
    return this.#changed();
  }

  /**
   * Stage files dropped from Finder.
   *
   * ⚠️ THE ALLOWLISTED PATH-BEARING ROUTE (`shared/ipc.ts`). The path arrived
   * from the PRELOAD, never from the page's JavaScript, and it is resolved and
   * guarded here before it is allowed to become a row. A path that fails
   * either step becomes a REFUSED row rather than a dropped one, so the user
   * sees what happened to the thing they dragged in.
   */
  async addDropped(paths: string[]): Promise<Result<CollectorState>> {
    if (paths.length === 0) {
      return this.#refuse('Nothing was dropped.', 'addDropped with an empty list');
    }
    if (this.#items.size + paths.length > MAX_ITEMS) {
      return this.#refuse(
        `The collector holds at most ${MAX_ITEMS} items.`,
        `drop of ${paths.length} would exceed ${MAX_ITEMS}`,
      );
    }

    for (const raw of paths) {
      if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_PATH_LENGTH) {
        return this.#refuse('That file could not be read.', 'a dropped path was malformed');
      }
      const resolved = await this.deps.realpath(raw);
      if (resolved === null) {
        // A file that was dragged in and then moved. An ordinary state, and it
        // becomes a visible refused row rather than a silent omission —
        // dropping five files and seeing four is how somebody concludes the app
        // is unreliable.
        this.#stage({
          name: lastComponent(raw),
          displayPath: lastComponent(raw),
          realPath: raw,
          sizeBytes: 0,
          isDirectory: false,
          refusal: 'no-longer-there',
          // ⚠️ A DROP HAS NO NODE, AND THAT IS NOT A GAP TO BE FILLED IN LATER.
          // The file came from Finder, outside every scan, so there is no arena
          // index to echo — and the map cannot be showing a tile for it either,
          // which means ⌥⌫ has nothing to match and correctly finds nothing.
          nodeId: -1,
          scanId: null,
        });
        continue;
      }
      const stat = await this.deps.stat(resolved);
      this.#stage({
        name: lastComponent(resolved),
        displayPath: this.#abbreviate(resolved),
        realPath: resolved,
        sizeBytes: stat.sizeBytes,
        isDirectory: stat.isDirectory,
        ...(stat.immutable ? { refusal: 'immutable' as const } : {}),
        nodeId: -1,
        scanId: null,
      });
    }
    await this.#captureIdentities();
    return this.#changed();
  }

  /**
   * Record what each newly staged row IS, so a later swap is detectable.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE BASELINE HAS TO BE TAKEN AT STAGING TIME OR IT MEANS NOTHING. │
   * │                                                                       │
   * │  The check this feeds asks "is the thing at this path still the thing │
   * │  the user chose". Both halves of that comparison have to come from    │
   * │  different moments: one when they chose it, one immediately before it │
   * │  is deleted. Taking both inside the delete job would compare one read  │
   * │  with itself and always answer yes.                                   │
   * │                                                                       │
   * │  ⚠️ AND WITHOUT IT, A SAME-SIZED REPLACEMENT IS INVISIBLE. The         │
   * │  fallback in `#hasChanged` compares the size the scan recorded, which │
   * │  catches a file that grew or shrank and cannot catch one swapped for  │
   * │  a different file of exactly the same size. That is the case this     │
   * │  method closes.                                                       │
   * │                                                                       │
   * │  ⚠️ BEST-EFFORT, AND A FAILURE HERE IS NOT A REFUSAL TO STAGE. Staging│
   * │  is not dangerous — it is a list. If the capability is absent or the  │
   * │  spawn fails, identities stay `null` and the weaker size comparison   │
   * │  applies; the DELETION still refuses outright without a re-stat, which│
   * │  is where failing closed actually matters.                            │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  async #captureIdentities(): Promise<void> {
    const reStat = this.deps.reStat;
    if (reStat === undefined) return;

    const pending = [...this.#items.values()].filter(
      (item) => item.identity === null && item.refusal === null,
    );
    if (pending.length === 0) return;

    try {
      const { byPath } = await reStat(pending.map((item) => item.realPath));
      for (const item of pending) {
        const entry = byPath.get(item.realPath);
        if (entry === undefined || !entry.exists) continue;
        item.identity = {
          device: entry.device,
          inode: entry.inode,
          allocatedBytes: entry.allocatedBytes,
        };
      }
    } catch (err) {
      logWarn(
        'collector',
        `could not record what was staged: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  remove(itemIds: string[]): Result<CollectorState> {
    for (const itemId of itemIds) this.#items.delete(itemId);
    return this.#changed();
  }

  clear(): Result<CollectorState> {
    this.#items.clear();
    // The outcome goes with the rows it describes. Leaving it would put "moved
    // 3 items to the Trash" above an empty tray for the rest of the session.
    this.#lastOutcome = null;
    return this.#changed();
  }

  /**
   * Move everything staged to the Trash.
   *
   * ⚠️ EVERY PATH IS RE-STAT'D IMMEDIATELY BEFORE IT IS TOUCHED. AGENTS.md,
   * Data safety: "a snapshot can be minutes old and the file may have moved,
   * grown or gone. Deleting from a stale map is how a utility destroys the
   * wrong thing."
   */
  async emptyCollector(): Promise<Result<JobHandle>> {
    const staged = [...this.#items.values()].filter((item) => item.refusal === null);
    if (staged.length === 0) {
      return this.#refuseHandle(
        'There is nothing to remove.',
        'emptyCollector with no deletable rows',
      );
    }
    // ⚠️ THE RE-STAT IS NOT OPTIONAL. See `CollectorDeps.reStat`: without it the
    // immutable and SIP checks cannot be performed at all on this platform, and
    // a deletion that skips them is a deletion with the guard removed.
    if (this.deps.reStat === undefined) {
      return this.#refuseHandle(
        'DriveShark cannot check these files right now, so nothing has been removed.',
        'emptyCollector with no re-stat capability wired',
      );
    }

    // ⚠️ THE DENOMINATOR IS IN ITEMS, and the numerator handed to
    // `jobs.progress` below must be too. `jobs.ts` owns the division precisely
    // so the unit is decided once, at the call site that knows it.
    const { job, signal } = this.deps.jobs.start('delete', { denominator: staged.length });
    void this.#runDeletion(job.jobId, signal, staged);
    return { ok: true, data: { jobId: job.jobId } };
  }

  async #runDeletion(jobId: string, signal: AbortSignal, staged: Staged[]): Promise<void> {
    const ctx = { volumeRoots: this.deps.volumeRoots, homeDir: this.deps.homeDir };
    const outcome = {
      jobId,
      trashed: 0,
      skippedChanged: 0,
      gone: 0,
      refused: 0,
      failed: 0,
      bytesTrashed: 0,
    };

    // ── STEP 1: the batch re-stat, for every path, before anything is touched.
    //
    // ⚠️ ONE SPAWN FOR THE WHOLE BATCH RATHER THAN ONE PER ITEM, and the reason
    // is the window rather than the cost. Per-item spawns would spread the
    // checks across the whole deletion, so the last item's check would happen
    // after the first item had already moved — and a re-stat is a claim about
    // NOW. One read, then act on it, keeps every answer the same age.
    let live: Map<string, ReStatEntry>;
    try {
      const result = await this.deps.reStat!(staged.map((item) => item.realPath));
      live = result.byPath;
    } catch (err) {
      // ⚠️ FAILS CLOSED, AND THE JOB FAILS WITH IT. The check could not be
      // performed, so nothing may be deleted — there is no reading of "the
      // re-stat timed out" that permits proceeding.
      logWarn('collector', `re-stat failed: ${err instanceof Error ? err.message : String(err)}`);
      this.deps.jobs.fail(
        jobId,
        'DriveShark could not check these files, so nothing was removed.',
        'the pre-deletion re-stat did not answer',
      );
      return;
    }

    let done = 0;
    const advance = (item: Staged, state: CollectorItemState, refusal?: RefusalKind): void => {
      item.state = state;
      if (refusal !== undefined) item.refusal = refusal;
      done += 1;
      this.deps.jobs.progress(jobId, done);
    };

    for (const item of staged) {
      if (signal.aborted) return;
      item.state = 'running';

      // ── STEP 1b: what the re-stat said about THIS path.
      //
      // ⚠️ LOOKED UP BY PATH, NEVER BY POSITION. `re-stat.ts` records why: the
      // scanner drops any operand beginning with `--`, so the answer array can
      // be shorter than the question and zipping by index would attribute one
      // file's liveness to another.
      const now = live.get(item.realPath);
      if (now === undefined) {
        // Asked about, not answered about. Refused rather than assumed live.
        advance(item, 'refused', 'protected');
        outcome.refused += 1;
        continue;
      }
      if (!now.exists) {
        advance(item, 'gone');
        outcome.gone += 1;
        continue;
      }
      if (now.immutable || now.restricted) {
        advance(item, 'refused', 'immutable');
        outcome.refused += 1;
        continue;
      }
      if (now.isMountPoint) {
        advance(item, 'refused', 'mount-point');
        outcome.refused += 1;
        continue;
      }
      if (this.#hasChanged(item, now)) {
        // ⚠️ THE STALE-MAP CHECK, AND IT IS THE ONE THAT SAVES A FILE. The
        // thing at this path is not the thing the user staged. Not deleted, and
        // reported as skipped rather than refused — nothing objected to it, it
        // simply is not what was agreed to.
        advance(item, 'skipped-changed');
        outcome.skippedChanged += 1;
        continue;
      }

      // ── STEP 2: the guard, run again on the resolved path.
      //
      // ⚠️ AGAIN, EVEN THOUGH STAGING ALREADY RAN IT, because its CONTEXT can
      // change underneath a staged row: `volumeRoots` grows when a disk is
      // plugged in, so a path that was an ordinary folder when it was staged can
      // be a volume root by the time the user confirms.
      const refusal = guardPath(item.realPath, ctx);
      if (refusal !== null) {
        advance(item, 'refused', refusal);
        outcome.refused += 1;
        continue;
      }

      // ── STEP 3: and only now.
      try {
        await this.deps.trash(item.realPath);
        this.#items.delete(item.itemId);
        outcome.trashed += 1;
        outcome.bytesTrashed += item.sizeBytes;
        done += 1;
        this.deps.jobs.progress(jobId, done);
        logInfo('collector', `trashed 1 item (${now.allocatedBytes} bytes)`);
      } catch (err) {
        // The row stays, failed, so the person can see which one did not go.
        advance(item, 'failed');
        outcome.failed += 1;
        logWarn('collector', `trash refused: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    this.#lastOutcome = outcome;
    this.deps.jobs.finish(jobId);

    // ⚠️ THE NUMBERS ON SCREEN ARE NOW OLD, AND THEY SAY SO RATHER THAN BEING
    // CORRECTED. `ScanReady.stale` carries the full argument: the snapshot file
    // is immutable and arena surgery on it is not attempted, so the result
    // screen keeps exactly what was measured and offers a rescan.
    if (outcome.trashed > 0) this.deps.scans.markStale();

    this.deps.onChanged(this.state());
    logInfo(
      'collector',
      `${jobId} done: ${outcome.trashed} trashed, ${outcome.skippedChanged} changed, ` +
        `${outcome.gone} gone, ${outcome.refused} refused, ${outcome.failed} failed`,
    );
  }

  /**
   * Is the thing at this path no longer the thing that was staged?
   *
   * ⚠️ TWO BASELINES, AND THE WEAKER ONE IS USED ONLY WHEN THE STRONGER IS
   * ABSENT. With an identity captured at staging time the question is exact:
   * same device, same inode, same allocated size. Without one — nothing has
   * established the identity yet — the fallback compares the size the SCAN
   * recorded, which catches a file that grew or shrank and cannot catch one
   * swapped for a same-sized replacement. The difference is stated here rather
   * than hidden behind a single boolean, because a caller reading "unchanged"
   * deserves to know which claim it is.
   */
  #hasChanged(item: Staged, now: ReStatEntry & { exists: true }): boolean {
    if (item.identity !== null) return !sameObject(item.identity, now);
    return item.sizeBytes !== now.allocatedBytes;
  }

  #stage(input: {
    name: string;
    displayPath: string;
    realPath: string;
    sizeBytes: number;
    isDirectory: boolean;
    refusal?: RefusalKind;
    /** ⚠️ REQUIRED, so every route has to say whether it has one. `-1` / `null` when not. */
    nodeId: number;
    scanId: string | null;
  }): void {
    // Same path twice is one row.
    for (const existing of this.#items.values()) {
      if (existing.realPath !== input.realPath) continue;
      // ⚠️ STILL ONE ROW, BUT THE JOIN IS REFRESHED, AND WITHOUT THIS THE `-1`
      // ABOVE WOULD BE PERMANENT FOR THAT ROW. Stage a tile, rescan, and the
      // row survives with an index the arena no longer honours. Staging the
      // same file again from the NEW scan is the user's natural way to say "yes,
      // that one" — and the early return would have swallowed it, leaving a row
      // that can never be reached from the map again. Re-pointing an index at
      // the same resolved path is not a new claim about anything: `identity`,
      // the baseline that protects against a swap, is deliberately untouched.
      if (input.nodeId >= 0 && input.scanId !== null) {
        existing.nodeId = input.nodeId;
        existing.scanId = input.scanId;
      }
      return;
    }

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ AN ITEM INSIDE ANOTHER STAGED ITEM IS REFUSED, NOT DEDUPLICATED,  │
    // │  AND THE DISTINCTION IS THE WHOLE POINT.                              │
    // │                                                                       │
    // │  This file used to say nesting was deliberately left alone, on the    │
    // │  reasoning that "second-guessing what somebody meant is how a row     │
    // │  they explicitly added disappears without explanation". That          │
    // │  reasoning is still right and it is why the row is not removed.       │
    // │                                                                       │
    // │  What it missed is the arithmetic: `totalBytes` sums the rows, so a   │
    // │  folder and a file inside it COUNT THE SAME BYTES TWICE, and the tray │
    // │  promises back more space than the disk contains. This file already   │
    // │  refuses to do that with refused rows and calls it "a lie told by     │
    // │  arithmetic, the hardest kind to notice" — nesting is the same lie by │
    // │  a different route.                                                   │
    // │                                                                       │
    // │  So the row STAYS, visibly, and says why it will not be counted or    │
    // │  deleted separately. Nothing disappears, and the total stays true.    │
    // └───────────────────────────────────────────────────────────────────────┘
    let refusal = input.refusal;
    if (refusal === undefined) {
      for (const existing of this.#items.values()) {
        if (existing.refusal !== null) continue;
        if (isInside(input.realPath, existing.realPath)) {
          refusal = 'inside-another-item';
          break;
        }
      }
    }

    const itemId = `item-${this.#next++}`;
    this.#items.set(itemId, {
      itemId,
      name: input.name,
      displayPath: input.displayPath,
      sizeBytes: input.sizeBytes,
      isDirectory: input.isDirectory,
      refusal: refusal ?? null,
      state: 'pending',
      trashVolume: trashVolumeFor(input.realPath, this.deps.volumeRoots),
      // The stored index. What crosses the wire is `#liveNodeId`'s answer about
      // it, which is not the same thing once a scan has been replaced.
      nodeId: input.nodeId,
      scanId: input.scanId,
      realPath: input.realPath,
      identity: null,
    });
  }

  /**
   * `~` for the home directory.
   *
   * Not security — the rest of the path still crosses, and it is meant to. It
   * is so the inspector does not print somebody's short username into a
   * screenshot they are about to paste into a bug report.
   */
  #abbreviate(path: string): string {
    const home = this.deps.homeDir;
    return home.length > 0 && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
  }

  #changed(): Result<CollectorState> {
    const state = this.state();
    this.deps.onChanged(state);
    return { ok: true, data: state };
  }

  #refuse(message: string, detail: string): Result<CollectorState> {
    logWarn('collector', detail);
    return { ok: false, error: { message, detail } };
  }

  #refuseHandle(message: string, detail: string): Result<JobHandle> {
    logWarn('collector', detail);
    return { ok: false, error: { message, detail } };
  }
}

/**
 * Is `path` inside `ancestor`?
 *
 * ⚠️ THE TRAILING SEPARATOR IS LOAD-BEARING. A plain `startsWith` makes
 * `/Users/me/Photos-old` look like it is inside `/Users/me/Photos`, which would
 * refuse a sibling directory for no reason a user could work out.
 */
export function isInside(path: string, ancestor: string): boolean {
  const root = ancestor.endsWith('/') ? ancestor : `${ancestor}/`;
  return path.startsWith(root);
}

function lastComponent(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  const cut = trimmed.lastIndexOf('/');
  return cut === -1 ? trimmed : trimmed.slice(cut + 1);
}
