/**
 * ipc.ts — the thin Electron adapter binding the pure services and the handler
 * table to the Electron IPC and window transport.
 *
 * Not unit-tested, by design: all the logic lives in `scan-service.ts`,
 * `collector.ts`, `jobs.ts`, `prefs.ts` and `handlers.ts`, and this file only
 * shuttles bytes and injects the four or five capabilities that genuinely need
 * Electron or Node. Ported from BooksyBear's `main/ipc.ts`.
 *
 * ⚠️ EVERY ELECTRON-ONLY CAPABILITY IS INJECTED FROM HERE RATHER THAN IMPORTED
 * WHERE IT IS USED. That is what keeps the deletion guard, the collector, the
 * scan orchestration and the whole handler table loadable in a plain vitest
 * process — and in this product it is not a testing nicety: `collector.ts` is
 * the code that moves somebody's files to the Trash, and AGENTS.md forbids
 * exercising that against a real disk. It can only be tested at all because
 * `trash`, `stat` and `realpath` arrive as arguments.
 */

import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  promises as fs,
  constants as fsConstants,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { AboutInfo, CollectorState, CommandResult, FdaStatus, Job, Prefs, ScanProgress, ScanReady, VolumeSummary } from '../shared/ipc.js';
import { EVT } from '../shared/ipc.js';
import { openSnapshotFile } from '@driveshark/engine/node';
import { createRequestHandlers, type AppServices } from './handlers.js';
import { Collector, type LiveStat } from './collector.js';
import { FullDiskAccess } from './fda.js';
import { JobRegistry } from './jobs.js';
import { PrefsStore, normalise, type PrefsStorage } from './prefs.js';
import { ScanService } from './scan-service.js';
import { spawnReStatter } from './re-stat.js';
import { SnapshotStore, type SnapshotOpener } from './snapshot-store.js';
import { VolumeService, mockEnumerator } from './volumes.js';
import { spawnVolumeEnumerator } from './scanner-volumes.js';
import { installIconProtocol } from './icon-protocol.js';
import { createIconResolver } from './icons.js';
import { resolveScanner, scannerSource } from './scanner-paths.js';
import { setResidualReporter } from './bytes.js';
import { logError, logInfo, logWarn } from './log.js';

/**
 * What the picker says when the list is invented.
 *
 * ⚠️ ONE SENTENCE, IN ONE PLACE. It was briefly composed in two, and the two
 * could then disagree about whether the app was showing fiction — the single
 * disagreement this product cannot have. `ScanService.mockReason()` answers the
 * same question about a SCAN; this one is about the LIST, which can be a mock
 * while a scan is real and vice versa.
 */
const MOCK_LIST_REASON =
  'This list is a sample, not the disks on this Mac — the scanner cannot enumerate them yet.';

/**
 * Where the main bundle is, for the development scanner lookup.
 *
 * Emitted as CJS, so `__dirname` exists at runtime; the fallback keeps the
 * source valid under an ESM typecheck, exactly as `index.ts` does.
 */
function dirname(): string {
  return typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));
}

/**
 * Open a `.dsks` for the store.
 *
 * ⚠️ THE ENGINE'S `openSnapshotFile` ALREADY CLOSES ON REFUSAL AND ON THROW —
 * that is the whole reason it exists rather than being two calls at each call
 * site, and it was written after exactly that descriptor leaked. This adapter
 * only reshapes the result into the store's own `close` handle, so the store's
 * open/close ledger counts both paths identically.
 */
const openSnapshotForStore: SnapshotOpener = (snapshotPath) => {
  let result: ReturnType<typeof openSnapshotFile>;
  try {
    result = openSnapshotFile(snapshotPath);
  } catch (err) {
    // A file truncated between the fstat and the read, or an EIO. The engine
    // has already closed the descriptor on this path; what is left is to turn
    // it into a sentence rather than an exception crossing the IPC boundary.
    return { ok: false, message: 'That scan result could not be read.' };
  }
  if (!result.ok) return { ok: false, message: result.refusal.message };
  const source = result.source;
  return {
    ok: true,
    opened: {
      view: result.view,
      // `source` is absent for a resident (fully-read) snapshot, which owns no
      // descriptor — the engine closes the fd itself in that case. A no-op
      // close keeps the ledger balanced without pretending there was a handle.
      close: () => source?.close(),
    },
  };
};

/** Where the app keeps its own files. `app.getPath('userData')`, in practice. */
export interface AppPaths {
  userData: string;
}

export interface AttachHooks {
  /**
   * False once this attachment has been superseded.
   *
   * ┌─────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ WITHOUT THIS, A REPLACED ATTACHMENT GOES ON TALKING TO THE WINDOW.   │
   * │                                                                        │
   * │  Ported from BooksyBear, where a library switch made it necessary. Here │
   * │  the route is the macOS one: closing the last window and clicking the   │
   * │  dock icon re-creates the window and runs `attachApp` again, while the  │
   * │  OLD services are still finishing — a scan ticker mid-flight, a         │
   * │  deletion loop between two files. Those closures hold the old window,   │
   * │  and a push from one lands on a renderer that belongs to a different    │
   * │  attachment.                                                            │
   * │                                                                        │
   * │  The guard is on the SEND rather than on the service, because the       │
   * │  outgoing services are entitled to finish tidying up. They simply may   │
   * │  not narrate.                                                           │
   * └─────────────────────────────────────────────────────────────────────────┘
   */
  isCurrent: () => boolean;
}

/** What an attachment hands back so the owner can tear it down. */
export interface AppAttachment {
  services: AppServices;
  dispose: () => void;
}

/**
 * The window's minimum content height, per screen.
 *
 * ⚠️ `window:fit` IS A REQUEST, NOT AN INSTRUCTION. The page sends a content
 * height; main decides what to do with it. Without a clamp a renderer bug —
 * measuring during a layout pass, before fonts have loaded — could shrink the
 * window to nothing, and there is no way back from a window too small to hold
 * its own controls. The floors are the same reasoning as the BrowserWindow
 * minimums in `index.ts`, one screen at a time.
 */
const MIN_CONTENT_HEIGHT: Record<'picker' | 'result', number> = {
  // The picker is a list: three rows plus the header is the smallest thing
  // worth showing, and below that it reads as an error state.
  picker: 420,
  // The result screen is a chart that wants to be square-ish, plus the
  // inspector. Below this the sunburst's outer rings collapse into each other.
  result: 720,
};

/**
 * Wire everything to a window: build the services, register every request
 * handler, serve `driveshark-icon://`, and push events.
 *
 * ⚠️ SAFE TO CALL AGAIN, which is why every handler is removed before it is
 * registered and why `installIconProtocol` re-points a slot rather than
 * registering twice. On macOS `app.on('activate')` re-enters here.
 */
export function attachApp(win: BrowserWindow, paths: AppPaths, hooks: AttachHooks): AppAttachment {
  // The window can go away between a state change and its delivery — most
  // easily during shutdown, when a scan reports progress while the window is
  // already being torn down. Sending to a destroyed webContents throws.
  //
  // `isCurrent` is the second half of the same idea: an attachment that has
  // been replaced is as unable to speak for this window as a destroyed one.
  const send = <T>(channel: string, payload: T): void => {
    if (!hooks.isCurrent()) return;
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  };

  const jobs = new JobRegistry((job: Job) => send(EVT.jobs, job));

  // The residual reporter, wired once. `bytes.ts` stays pure arithmetic and
  // takes the logger as a capability, so a negative `hiddenBytes` — the
  // double-count diagnostic `docs/scanner-contract.md` requires be surfaced
  // loudly — reaches the log without that file importing one.
  setResidualReporter((label, value) =>
    logError('bytes', `${label} is ${value}, which is a residual that should not be negative`),
  );

  // ⚠️ RESOLVED ONCE, HERE, AND HANDED DOWN. The engine owns the resolution
  // ORDER (`$DRIVESHARK_SCANNER` → bundle → vendor → hard error, with no $PATH
  // fallback); this only supplies where the bundle and the repository are.
  // `null` is an ordinary answer — the Swift half is still landing — and the
  // app's response to it is the labelled mock, not a failure to start.
  const scannerBinary = resolveScanner(dirname());
  logInfo('scanner-path', scannerBinary === null ? 'no scanner resolved' : `using ${scannerBinary}`);

  const fda = new FullDiskAccess(probeFullDiskAccess);

  // ⚠️ THE MOCK LIST IS THE FALLBACK, NEVER THE DEFAULT WHEN A REAL ONE EXISTS.
  // With a binary present the enumerator asks it; with none, or when it cannot
  // answer, the mock list is used — and every row of it carries its own "these
  // numbers are invented" sentence, so the substitution announces itself.
  const fallbackEnumerator = mockEnumerator(MOCK_LIST_REASON);
  /**
   * The collector's guard context, kept live rather than snapshotted.
   *
   * ⚠️ ENUMERATION IS ASYNC, so reading `volumes.current()` at construction
   * time — the obvious wiring — hands the guard an empty list forever. This
   * array is passed by reference and refilled on every enumeration push, so
   * the guard and the per-volume Trash naming see whatever the picker sees.
   */
  const liveVolumeRoots: string[] = [];
  const volumes = new VolumeService(
    scannerBinary === null
      ? fallbackEnumerator
      : spawnVolumeEnumerator({
          binary: scannerBinary,
          observeFda: (capability) => fda.observe(capability),
          fallback: fallbackEnumerator,
        }),
    (list: VolumeSummary[]) => {
      liveVolumeRoots.length = 0;
      for (const v of list) {
        const target = volumes.resolve(v.volumeId);
        if (target !== undefined) liveVolumeRoots.push(target.scanPath);
      }
      send(EVT.volumes, list);
    },
  );

  const snapshots = new SnapshotStore(openSnapshotForStore);

  const scans = new ScanService({
    volumes,
    jobs,
    snapshots,
    scannerBinary,
    observeFda: (capability) => fda.observe(capability),
    homeDir: os.homedir(),
    pushProgress: (progress: ScanProgress) => send(EVT.scanProgress, progress),
    pushReady: (ready: ScanReady) => send(EVT.scanReady, ready),
    // The folder picker, injected. `docs/scanner-contract.md` gives no filter
    // list and there is none to give: a folder is a folder, and the only thing
    // this dialog decides is WHICH one — which is precisely the decision that
    // must belong to a person rather than to a payload.
    chooseFolder: async () => {
      const result = await dialog.showOpenDialog(win, {
        title: 'Scan a folder',
        properties: ['openDirectory'],
        buttonLabel: 'Scan',
      });
      return result.canceled || result.filePaths[0] === undefined ? null : result.filePaths[0];
    },
    // The preview's live half. lstat, NOT stat: a symlink must be reported as
    // the LINK. Null on failure — the preview says "unreadable" rather than
    // inventing. The flags half comes from the scanner's `stat`, because
    // Node's lstat exposes no st_flags on macOS at all (the Phase 3 finding).
    statNode: async (target: string) => {
      try {
        const s = await fs.lstat(target);
        return { apparentBytes: s.size, modifiedAt: s.mtime.toISOString() };
      } catch {
        return null;
      }
    },
  });

  const collector = new Collector({
    jobs,
    scans,
    onChanged: (state: CollectorState) => send(EVT.collector, state),
    realpath: async (target: string) => {
      try {
        return await fs.realpath(target);
      } catch {
        // A file that was dragged in and then moved. An ordinary state, and
        // `collector.ts` turns it into a visible refused row.
        return null;
      }
    },
    stat: liveStat,
    // ⚠️ THE RE-STAT THAT MAKES DELETION POSSIBLE AT ALL. Node's lstat cannot
    // see st_flags on macOS, so without the scanner's `stat` the immutable
    // guard is a guard that answers "go ahead" for a locked file — which is
    // why collector.ts REFUSES every deletion when this dep is absent rather
    // than falling back.
    ...(scannerBinary === null ? {} : { reStat: spawnReStatter(scannerBinary) }),
    // ⚠️ `shell.trashItem` AND NOTHING ELSE. AGENTS.md bans `fs.rm` from this
    // codebase outright — not discourages, bans — and this is the single call
    // site that would otherwise be tempted by it.
    trash: (target: string) => shell.trashItem(target),
    homeDir: os.homedir(),
    // Live, by reference — refilled on every enumeration push (see the
    // declaration above). Feeds guardPath's context AND the per-volume Trash
    // naming on each collector row. `/` never appears (the picker's filter
    // excludes the sealed snapshot), and guardPath hardcodes it anyway.
    volumeRoots: liveVolumeRoots,
  });

  const prefs = new PrefsStore(filePrefsStorage(path.join(paths.userData, 'prefs.json')));

  const services: AppServices = {
    volumes,
    scans,
    collector,
    jobs,
    prefs,
    reveal: async (target: string) => {
      shell.showItemInFolder(target);
      return { ok: true };
    },
    openTerminal: async (target: string) => openInTerminal(target),
    // ⚠️ THROUGH THE CACHE, NOT THE PROBE. A scanner `hello` outranks a local
    // directory read — it is measured by the process that does the walking, on
    // the volume being walked — so the service answers from whichever source
    // spoke most authoritatively. See `fda.ts`.
    fdaStatus: () => fda.status(),
    openFdaSettings: async () => {
      // The documented deep link to the Full Disk Access pane. It only ever
      // OPENS a settings pane — nothing here grants anything, and nothing
      // could: TCC grants are the user's to make, in System Settings, which is
      // the entire reason `docs/tasks.md` P2.1 has us explain rather than
      // prompt.
      await shell.openExternal(
        'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_AllFiles',
      );
      // The user is about to change the very fact the cache holds, and the one
      // moment a stale `denied` hurts most is when they come back from
      // granting. This was `invalidate()`'s designed caller all along — the
      // Phase 4 audit found it had never been wired.
      fda.invalidate();
      return { ok: true };
    },
    fitWindow: (screen, contentHeight) => {
      if (win.isDestroyed()) return { ok: false, error: { message: 'The window has closed.' } };
      const [width] = win.getContentSize();
      const floor = MIN_CONTENT_HEIGHT[screen];
      // Also ceilinged by the display, so a mis-measured page cannot ask for a
      // window taller than the screen it is on.
      const ceiling = win.getBounds().height + 4000;
      const height = Math.round(Math.min(ceiling, Math.max(floor, contentHeight)));
      win.setContentSize(width ?? 980, height, true);
      return { ok: true };
    },
    about: (): AboutInfo => ({
      version: __APP_VERSION__,
      electronVersion: process.versions['electron'] ?? 'unknown',
      chromeVersion: process.versions['chrome'] ?? 'unknown',
      scannerSource: scannerSource(),
      // ⚠️ "A BINARY RESOLVED", NOT "A BINARY THAT CAN SCAN". The two differ
      // right now: the vendored M0 harness resolves and then refuses `scan`.
      // `mockReason()` is the field that answers the question a reader actually
      // has, and it is on every picker row rather than buried in About.
      scannerPresent: scannerBinary !== null,
    }),
  };

  const handlers = createRequestHandlers(services);
  for (const [channel, handler] of Object.entries(handlers)) {
    // `removeHandler` first because this function runs again for a second
    // window — on macOS, closing the last window and clicking the dock icon —
    // and `ipcMain.handle` THROWS on a duplicate registration. Cast Gorilla has
    // this exact bug open on this exact path; it costs one line to not inherit.
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (_event, payload: unknown) => handler(payload));
  }

  // Icons are served by the protocol handler rather than sent over IPC. This
  // must run after `app.whenReady()`, which it does: `createWindow` is the only
  // caller and it is invoked from `whenReady().then(...)`.
  installIconProtocol(
    createIconResolver({
      realPath: (scanId, nodeId) => scans.realPath(scanId, nodeId),
      isMock: (scanId) => scans.source(scanId)?.isMock,
      renderIcon: async (target, px) => {
        // `app.getFileIcon` asks the OS for the same icon Finder draws, which
        // is the whole point: a bespoke icon set would be a second, worse copy
        // of something macOS already knows and keeps up to date.
        const image = await app.getFileIcon(target, { size: 'large' });
        if (image.isEmpty()) return null;
        const png = image.resize({ width: px, height: px, quality: 'good' }).toPNG();
        // ⚠️ A COPY, NOT A VIEW OVER `png.buffer`. Node's `Buffer` is pooled:
        // small allocations share one backing `ArrayBuffer`, so a view built
        // with `(png.buffer, png.byteOffset, png.byteLength)` aliases memory
        // that other, unrelated Buffers are also using — and this one is handed
        // to a `Response` that outlives the call. It is also the only way to
        // get the `Uint8Array<ArrayBuffer>` that `BodyInit` requires; see
        // `IconResolution`. An icon is at most 128×128, so the copy is free.
        return new Uint8Array(png);
      },
    }),
  );

  logInfo('ipc', `attached ${Object.keys(handlers).length} request channels`);

  return {
    services,
    dispose: () => {
      jobs.abortAll();
      scans.dispose();
      volumes.dispose();
    },
  };
}

/**
 * Read a path immediately before deleting it.
 *
 * ⚠️ `lstat`, NOT `stat`. A symlink must be reported as the LINK — following it
 * would mean a symlink staged for deletion was checked against, and sized from,
 * whatever it points at. `docs/scanner-contract.md` makes the same choice in
 * the walk, for the same reason.
 */
async function liveStat(target: string): Promise<LiveStat> {
  try {
    const stat = await fs.lstat(target);
    return {
      exists: true,
      // `blocks * 512` is the ALLOCATED size, which is the number this whole
      // product is about — `size` is the apparent one and would over-report a
      // sparse file and under-report the block-rounding on a small one.
      sizeBytes: stat.blocks * 512,
      isDirectory: stat.isDirectory(),
      // ⚠️ ALWAYS FALSE, AND KNOWN TO BE. Node's fs.Stats exposes NO st_flags
      // on macOS at all [verified: run, Phase 3 — a chflags-uchg file reports
      // no flags key], so this guard has never fired once. The REAL immutable
      // refusal lives in the delete path's scanner re-stat (collector.ts),
      // which refuses outright when the scanner is absent. The field survives
      // only so `addDropped`'s advisory pre-check keeps its shape; treat it as
      // "not known to be immutable", never as "mutable".
      immutable: false,
    };
  } catch {
    return { exists: false, sizeBytes: 0, isDirectory: false, immutable: false };
  }
}

/**
 * Open Terminal with a directory as its working directory.
 *
 * `open -a Terminal <dir>` rather than an AppleScript: it needs no automation
 * permission, works with whatever the user's default shell is, and does not
 * pretend to know what they want typed. A FILE resolves to its parent — `open
 * -a Terminal` on a file would try to open it IN Terminal, which for a 4 GB
 * video is a bad afternoon.
 */
async function openInTerminal(target: string): Promise<CommandResult> {
  let dir = target;
  try {
    const stat = await fs.stat(target);
    if (!stat.isDirectory()) dir = path.dirname(target);
  } catch {
    return { ok: false, error: { message: 'That item is no longer there.' } };
  }
  return new Promise((resolve) => {
    // ⚠️ AN ARGUMENT VECTOR, NEVER A SHELL STRING. `spawn` with an array does
    // not go through a shell, so a directory containing a quote, a space or a
    // `$(…)` is a directory name rather than an injection. There is no
    // `shell: true` anywhere in this codebase and there must not be.
    const child = spawn('open', ['-a', 'Terminal', dir], { stdio: 'ignore' });
    child.on('error', (err) => {
      logWarn('reveal', `could not open Terminal: ${err.message}`);
      resolve({ ok: false, error: { message: 'Terminal could not be opened.' } });
    });
    child.on('close', (code) =>
      resolve(
        code === 0
          ? { ok: true }
          : { ok: false, error: { message: 'Terminal could not be opened.' } },
      ),
    );
  });
}

/**
 * Is Full Disk Access granted?
 *
 * ⚠️ MEASURED, NOT ASKED. There is no API that answers this question; the only
 * honest way to find out is to try to read something TCC protects and see what
 * happens. `~/Library/Application Support/com.apple.TCC` is the conventional
 * probe: it exists on every Mac, reading it requires the grant, and reading it
 * has no side effect on anything.
 *
 * ⚠️ AND IT IS NOT A PROMPT. This never triggers the consent dialog — a
 * directory read that lacks the grant returns EPERM silently. That is exactly
 * what `docs/tasks.md` P2.1 requires: DriveShark scans first, attributes the
 * shortfall to `hiddenBytes` honestly, and offers the panel from the place the
 * user notices it. Probing must not itself become the launch-time prompt the
 * design refuses to show.
 */
async function probeFullDiskAccess(): Promise<boolean> {
  const probe = path.join(os.homedir(), 'Library', 'Application Support', 'com.apple.TCC');
  try {
    await fs.access(probe, fsConstants.R_OK);
    await fs.readdir(probe);
    return true;
  } catch {
    return false;
  }
}

/**
 * Preferences on disk.
 *
 * ⚠️ A CORRUPT FILE IS NOT A FATAL ERROR. `normalise` coerces whatever comes
 * back, so a half-written JSON file — a power cut mid-save, a sync conflict —
 * produces the defaults and a working app rather than one that will not start
 * because of a settings file. `prefs.ts` argues why this is the one place
 * coercing beats refusing.
 */
function filePrefsStorage(file: string): PrefsStorage {
  return {
    read: () => {
      try {
        // Synchronous on purpose: this happens once, at attach, before the
        // window can ask for prefs, and the alternative is an async
        // constructor for three numbers.
        return JSON.parse(readFileSync(file, 'utf8')) as unknown;
      } catch {
        // Missing (first launch) and corrupt (a half-written save) are
        // deliberately the same answer. Neither is worth a message: the
        // defaults are correct in both cases, and there is nothing the reader
        // could do with the distinction.
        return {};
      }
    },
    write: (prefs: Prefs) => {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, `${JSON.stringify(normalise(prefs), null, 2)}\n`, 'utf8');
    },
  };
}
