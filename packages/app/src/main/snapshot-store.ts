/**
 * snapshot-store.ts — the open snapshot, and the file descriptor it owns.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS FILE EXISTS BECAUSE OF THE DESCRIPTOR, NOT BECAUSE OF THE VIEW. │
 * │                                                                          │
 * │  A `SnapshotView` over a real `.dsks` holds an OS file descriptor open    │
 * │  for as long as it can be read — that is the whole design of              │
 * │  `PagedFileSource`, which never materialises the node array and pages     │
 * │  32-byte records out of the file on demand. So "hold the view" and "hold  │
 * │  an fd" are the same sentence, and every path that replaces a view is a   │
 * │  path that must close one.                                               │
 * │                                                                          │
 * │  The engine already found this class of bug once, inside                  │
 * │  `openSnapshotFile`: `SnapshotView.open` can THROW as well as refuse (a   │
 * │  file truncated between the fstat and the read), and the throwing path    │
 * │  left the descriptor open in the function whose entire reason for         │
 * │  existing was that a leak there would never be noticed. That is one       │
 * │  boundary in; this is the next one out, and the same audit applies:       │
 * │  EVERY route that drops a view closes its source, including the ones      │
 * │  that are not the happy path.                                            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ EXACTLY ONE SNAPSHOT IS HELD AT A TIME, AND THAT IS A DECISION RATHER THAN
 * A SIMPLIFICATION. The renderer holds one map, `AppState` tracks one
 * `activeScanJobId`, and starting a scan replaces the one you were watching —
 * so a map of open snapshots would be a map whose entries only ever grow, each
 * holding a descriptor, for scans no screen can reach. A superseded `scanId`
 * stops resolving, which is exactly right: its icon URLs 404 and its
 * `tree:treemap` calls are refused with a sentence, rather than quietly
 * answering from a snapshot the user has moved on from.
 *
 * ⚠️ ELECTRON-FREE AND NODE-FREE. The opener is injected, so the lifecycle —
 * the part with the bug in it — is exercised by a test that counts opens and
 * closes without touching a filesystem.
 */

import type { SnapshotView } from '@driveshark/engine';
import { logInfo, logWarn } from './log.js';

/** A snapshot that has been opened, and the handle that closes it. */
export interface OpenedSnapshot {
  readonly view: SnapshotView;
  /** Releases the descriptor. Must be idempotent — `closeAll` may race a replace. */
  close(): void;
}

/**
 * Open a `.dsks`, or say why not in one sentence.
 *
 * A refusal is a VALUE rather than a throw, mirroring the engine's own
 * `SnapshotOpenResult`: a snapshot from a future format version is an ordinary
 * outcome (the app rescans), and ordinary outcomes should not arrive as
 * exceptions on a path whose other failure modes are genuine bugs.
 */
export type SnapshotOpener = (
  path: string,
) => { ok: true; opened: OpenedSnapshot } | { ok: false; message: string };

/** What main knows about the scan it is currently holding. */
export interface HeldScan {
  readonly scanId: string;
  readonly view: SnapshotView;
  /**
   * The mount root that was walked, from `manifest.volume.root`.
   *
   * ⚠️ IT IS NOT DERIVABLE FROM THE TREE, WHICH IS WHY IT IS CARRIED. The root
   * node's name is EMPTY by frozen decision (`docs/snapshot-format.md`) —
   * no single path component can represent `/System/Volumes/Data` — so every
   * absolute path is the parent chain with THIS substituted for the root's
   * component. A reader that forgot it would produce paths one component short,
   * silently, in everything shown to the user and everything handed to the
   * deletion guard.
   */
  readonly rootPath: string;
  /**
   * True when these numbers are invented rather than measured.
   *
   * Carried on the held scan rather than beside it, because every refusal that
   * depends on it touches somebody's disk — reveal, terminal, delete — and a
   * flag held separately from the thing it describes is a flag that gets out of
   * step with it.
   */
  readonly isMock: boolean;
  /**
   * Was this scan pointed at a whole volume, rather than at a folder?
   *
   * ⚠️ IT DECIDES WHETHER THE RECONCILIATION MEANS ANYTHING. `hiddenBytes` is
   * `containerUsed − attributed`, which is the product's headline honesty claim
   * for a volume and nonsense for a subtree — scanning a 425 KB folder yields
   * 905 GB of "hidden space" [verified: run]. Carried on the held scan because
   * every consumer of that number needs it and none of them can derive it: the
   * manifest describes the CONTAINER either way.
   */
  readonly isVolumeScan: boolean;
}

export class SnapshotStore {
  #held: (HeldScan & { close: () => void }) | undefined;

  /**
   * Opens and closes, counted.
   *
   * ⚠️ FOR THE LIFECYCLE TEST, AND THEY ARE ON THE STORE RATHER THAN IN IT.
   * The property that matters — "every view this store ever opened was closed
   * exactly once" — cannot be asserted from the outside by inspecting state,
   * because a leaked descriptor looks exactly like a held one. Counting is the
   * only way to see the difference, so the counters are part of the interface
   * rather than a debug afterthought.
   */
  opened = 0;
  closed = 0;

  constructor(private readonly opener: SnapshotOpener) {}

  /**
   * Take ownership of a snapshot, closing whatever was held before it.
   *
   * ⚠️ THE PREVIOUS ONE IS CLOSED FIRST AND UNCONDITIONALLY, INCLUDING WHEN THE
   * NEW OPEN FAILS. The tempting order — open the new one, and only swap if it
   * worked — keeps the old scan usable after a failed rescan, which sounds
   * kinder. It is also how you end up holding two descriptors, and the failure
   * it protects against (a rescan whose snapshot will not open) is one where
   * the honest answer is a visible refusal rather than silently continuing to
   * show a tree the user just asked to replace.
   */
  hold(
    scanId: string,
    snapshotPath: string,
    meta: { rootPathFrom: (view: SnapshotView) => string; isMock: boolean; isVolumeScan: boolean },
  ): { ok: true; held: HeldScan } | { ok: false; message: string } {
    this.releaseCurrent();

    // ⚠️ THE OPENER MAY THROW AS WELL AS REFUSE, AND CATCHING IT HERE IS NOT
    // BELT-AND-BRACES — IT IS THE BUG THE LIFECYCLE TEST FOUND.
    //
    // `SnapshotView.open` raises on a file truncated between the fstat and the
    // read, and `readSync` raises on EIO. Without this, the throw escaped
    // `hold`, escaped `ScanService.#runReal` — which is an async function
    // nobody awaits — and became an unhandled rejection, leaving the job
    // RUNNING FOREVER with a spinner nobody can cancel. The engine hit the same
    // class of bug one boundary in, on the same code path, and fixed it the
    // same way: a refusal is a value, so every route out of here is one.
    let result: { ok: true; opened: OpenedSnapshot } | { ok: false; message: string };
    try {
      result = this.opener(snapshotPath);
    } catch (err) {
      logWarn('snapshot', `open threw: ${err instanceof Error ? err.message : String(err)}`);
      return { ok: false, message: 'That scan result could not be read.' };
    }
    if (!result.ok) return result;

    this.opened += 1;
    const view = result.opened.view;
    const held = {
      scanId,
      view,
      rootPath: meta.rootPathFrom(view),
      isMock: meta.isMock,
      isVolumeScan: meta.isVolumeScan,
      close: result.opened.close,
    };
    this.#held = held;
    logInfo('snapshot', `holding ${scanId} (${view.nodeCount} nodes)`);
    return { ok: true, held };
  }

  /** Take ownership of an already-open view — the mock path, which has no file. */
  holdOpen(
    scanId: string,
    opened: OpenedSnapshot,
    meta: { rootPath: string; isMock: boolean; isVolumeScan: boolean },
  ): HeldScan {
    this.releaseCurrent();
    this.opened += 1;
    const held = {
      scanId,
      view: opened.view,
      rootPath: meta.rootPath,
      isMock: meta.isMock,
      isVolumeScan: meta.isVolumeScan,
      close: opened.close,
    };
    this.#held = held;
    logInfo('snapshot', `holding ${scanId} (${opened.view.nodeCount} nodes, mock)`);
    return held;
  }

  /** The held scan, if its id is the one being asked about. */
  get(scanId: string): HeldScan | undefined {
    return this.#held?.scanId === scanId ? this.#held : undefined;
  }

  /** Whatever is held, whatever its id. */
  current(): HeldScan | undefined {
    return this.#held;
  }

  /**
   * Close what is held.
   *
   * Idempotent, and it must be: `hold` calls it on every replace, `closeAll`
   * calls it on quit, and a window closing mid-rescan can reach both.
   */
  releaseCurrent(): void {
    const held = this.#held;
    if (held === undefined) return;
    this.#held = undefined;
    try {
      held.close();
      this.closed += 1;
    } catch (err) {
      // A close that throws is still a descriptor we have let go of, and
      // re-throwing here would abort a shutdown or a rescan over a failure
      // that has no recovery. Counted anyway: the alternative is a leak
      // detector that reports a leak whenever a close was noisy.
      this.closed += 1;
      logWarn('snapshot', `close failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Shutdown. Named separately from `releaseCurrent` so the intent reads at the call site. */
  closeAll(): void {
    this.releaseCurrent();
  }

  /** True when every snapshot this store opened has been closed. The test's assertion. */
  get balanced(): boolean {
    return this.opened === this.closed + (this.#held === undefined ? 0 : 1);
  }
}
