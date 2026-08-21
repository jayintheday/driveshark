/**
 * scanner/pids.ts — the registry of child processes this process has spawned
 * and not yet seen exit, plus the exit guards that kill them when we die.
 *
 * ⚠️ PORTED FROM BooksyBear's `packages/backend/src/process/pids.ts`, and
 * deliberately not improved. The design below was arrived at by measuring a
 * real orphan bug there, and a "tidy up while porting" refactor is exactly how
 * that measurement gets thrown away. What changed: nothing but this header and
 * the names in the comments.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  WHAT WAS MEASURED THERE, BECAUSE IT CONTRADICTS THE OBVIOUS DESIGN       │
 * │                                                                          │
 * │  1. `process.on('SIGTERM'|'SIGINT'|'SIGHUP')` HANDLERS NEVER FIRE IN THE  │
 * │     ELECTRON MAIN PROCESS. Electron/Chromium installs native handlers and │
 * │     shuts down without ever invoking the JS ones. They DO fire under      │
 * │     plain Node, so they are load-bearing for the CLI and inert for the    │
 * │     app. Do not delete them; do not trust them.                           │
 * │                                                                          │
 * │  2. `process.on('exit')` DOES fire in Electron main for all three of      │
 * │     those signals, and a synchronous `process.kill()` from inside it      │
 * │     works. So the exit hook is the only lever that operates in both       │
 * │     hosts, and it is what this relies on.                                 │
 * │                                                                          │
 * │  3. THE FIRST VERSION STILL ORPHANED ON SIGHUP, ABOUT ONE RUN IN THREE.   │
 * │     The bug was a race, and the design that caused it looks completely    │
 * │     reasonable: the exit hook iterated a Set of OBJECTS and read a child  │
 * │     handle off each one, while an async `stop()` path was concurrently    │
 * │     mutating that same object state and removing entries from the Set.    │
 * │                                                                          │
 * │     THE FIX: track raw PIDs in a module-level Set, add on spawn, and      │
 * │     remove ONLY in the `'close'` handler — i.e. only when the OS has      │
 * │     confirmed the process is gone. The exit hook then reads nothing that  │
 * │     any async path can mutate mid-teardown.                               │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ WHY DRIVESHARK STILL NEEDS THIS, HAVING NO RESIDENT CHILD. The scanner is
 * one-shot — spawned per scan, writes a snapshot, exits — so there is nothing
 * to supervise. But a full scan is minutes of walking somebody's disk, and an
 * orphaned one keeps walking after the window is gone: burning IO, holding
 * directory handles, and finally writing a snapshot for a scan the user
 * cancelled by quitting. The registry costs a Set.
 *
 * ⚠️ THIS FILE SPAWNS NOTHING AND KNOWS NOTHING. It tracks numbers. There must
 * be exactly ONE registry — two would mean the exit hook consults one of them
 * and the other's children survive us.
 */

/** PIDs of children this process has spawned and not yet seen exit. Raw numbers, and removed only on confirmed exit. */
const livePids = new Set<number>();
let guardsInstalled = false;

const GUARDED_SIGNALS: NodeJS.Signals[] = ['SIGTERM', 'SIGINT', 'SIGHUP'];

export function trackPid(pid: number | undefined): void {
  if (pid === undefined) return;
  livePids.add(pid);
  installExitGuards();
}

export function untrackPid(pid: number | undefined): void {
  if (pid !== undefined) livePids.delete(pid);
}

/** SIGKILL every child we have not seen exit. Synchronous; never throws. */
export function killTrackedSync(): void {
  for (const pid of livePids) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

/** Install the process-level guards. Idempotent, and called by the first `trackPid()` so no caller has to remember it. */
export function installExitGuards(): void {
  if (guardsInstalled) return;
  guardsInstalled = true;

  process.on('exit', killTrackedSync);

  for (const signal of GUARDED_SIGNALS) {
    const handler = (): void => {
      killTrackedSync();
      // Restore the default disposition and re-raise, so the process still dies
      // exactly the way the sender asked. Swallowing the signal — or calling
      // process.exit() — would make `pkill` feel broken. (Inert under Electron;
      // see the box above.)
      process.removeListener(signal, handler);
      process.kill(process.pid, signal);
    };
    process.on(signal, handler);
  }
}

/** Test seam: how many children this process currently owns. */
export function liveChildCount(): number {
  return livePids.size;
}

/** Is this pid one of ours, right now? */
export function isTrackedPid(pid: number): boolean {
  return livePids.has(pid);
}
