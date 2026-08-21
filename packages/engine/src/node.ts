/**
 * @driveshark/engine/node — the engine's Node-only half: file descriptors and
 * child processes. Everything importable from the main entry is pure.
 *
 * ⚠️ WHY TWO ENTRY POINTS EXIST, FOUND THE HARD WAY AT PHASE 2 INTEGRATION.
 * The renderer imports the engine for `hitTestTreemap` and `formatBytes` —
 * that is the design: hover never crosses IPC, so the hit test must run in the
 * page. (It was `hitTest` and `hueFor` when this was written; the cut replaced
 * the sunburst, and the reason the two entries exist did not move.) When those pure functions shared one barrel with `scanner/binary.ts`,
 * the renderer's import dragged `node:fs` and `node:path` into a browser
 * bundle; Vite externalizes Node built-ins to inert stubs, and a module-scope
 * `join()` in the resolver became `TypeError: join is not a function` at boot —
 * the whole renderer module graph dead before the first render.
 *
 * So the split is load-bearing, not taste:
 *   `@driveshark/engine`        pure — importable from the renderer, the CLI,
 *                               main, and any test, with no Node built-ins
 *   `@driveshark/engine/node`   this file — fds and child processes; main and
 *                               the CLI only, never the renderer
 *
 * The package's `exports` map declares exactly these two entries, so the rule
 * stays structural: a deep import still does not resolve, and a renderer
 * import of THIS entry fails the build loudly rather than the boot silently.
 */

// --- Snapshot file source (fd + page LRU) -----------------------------------
export {
  ADAPTIVE_FULL_READ_BYTES,
  MAX_RESIDENT_PAGES,
  PAGE_BYTES,
  PagedFileSource,
  openSnapshotFile,
  openSnapshotFileSource,
} from './snapshot/file-source.js';

// --- Scanner process control -----------------------------------------------
export {
  PACKAGED_RELATIVE_PATH,
  SCANNER_ENV_VAR,
  SCANNER_EXECUTABLE,
  ScannerNotFoundError,
  VENDOR_RELATIVE_PATH,
  resolveScannerBinary,
} from './scanner/binary.js';
export type { ResolveScannerDeps } from './scanner/binary.js';
export { scannerArgs, startScan } from './scanner/process.js';
export type { RunningScan, ScanOutcome, ScanRequest, StartScanDeps } from './scanner/process.js';
export {
  installExitGuards,
  isTrackedPid,
  killTrackedSync,
  liveChildCount,
  trackPid,
  untrackPid,
} from './scanner/pids.js';
