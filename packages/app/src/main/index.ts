/**
 * index.ts — the Electron main-process entry point.
 *
 * Creates the window, points it at the Vite dev server (dev) or the built
 * renderer bundle (packaged), and wires IPC. Built by Vite to CommonJS
 * (`dist/main/index.cjs`).
 */

// MUST BE FIRST. Points the engine at the scanner binary bundled in
// Contents/Resources. Imported for its side effect, ahead of every other module
// body, so the environment is in place before anything can reach the engine.
// `docs/scanner-contract.md` makes the import-time property part of the frozen
// contract, and getting the order wrong fails SILENTLY — it falls through to a
// developer-tree path and only breaks on a machine with no repository around
// it. See scanner-paths.ts.
import './scanner-paths.js';

import { app, BrowserWindow, screen, shell } from 'electron';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { attachApp, type AppAttachment } from './ipc.js';
import { registerIconScheme } from './icon-protocol.js';
import { logError, logInfo } from './log.js';

// Emitted as CJS, so a normal __dirname is available at runtime; this keeps the
// source valid under both an ESM typecheck and the CJS bundle.
const dirname =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

/** Set by the dev orchestrator (scripts/dev.mjs); absent in a packaged app. */
const DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL'];

/**
 * The live attachment.
 *
 * A module-level slot rather than a value threaded through, because
 * `attachApp` runs again whenever the window is re-created — on macOS, closing
 * the last window and clicking the dock icon — and the OLD attachment's
 * in-flight work must be able to tell that it is no longer the one speaking for
 * the window. See `AttachHooks.isCurrent`.
 */
let current: AppAttachment | undefined;

/**
 * Declare the icon scheme's privileges.
 *
 * ⚠️ MUST HAPPEN BEFORE `app.whenReady()` — Chromium builds its scheme registry
 * during startup and a later call is SILENTLY INEFFECTIVE rather than an error,
 * which presents as every icon failing to load with nothing anywhere to say
 * why. Module scope, so it is true before anything else runs.
 */
registerIconScheme();

/* ┌───────────────────────────────────────────────────────────────────────────┐
   │  ⚠️ THE WINDOW'S OPENING SIZE IS ARITHMETIC, NOT A ROUND NUMBER, AND EVERY │
   │  TERM BELOW IS LOAD-BEARING. Do not "tidy" any of them into one literal.  │
   │                                                                          │
   │  The design mocks are drawn at a 1600 x 1000 DRAWABLE MAP BOX — not a     │
   │  window. The window is the map plus the chrome around it, and the chrome  │
   │  is measured rather than guessed                                          │
   │  `[verified: run 2026-08-18 — Blink, confirmed live over CDP]`:           │
   │                                                                          │
   │    W_win = W_map + 320 (--inspector-w, border-box)                        │
   │                  +  16 (2 x --tm-well-pad)              = W_map + 336     │
   │    H_win = H_map +  46 (--titlebar-h)                                     │
   │                  +  34 (--crumb-row-h)                                    │
   │                  +  37 (the FDA band, when there is a shortfall)          │
   │                  +  40 (--status-bar-h)                                   │
   │                  +  16 (the crumb row's and the well's own insets)        │
   │                                                          = H_map + 173    │
   │                                                                          │
   │  ⚠️ IT IS 336 AND NOT 337: `box-sizing: border-box` puts the rail's       │
   │  `border-left` INSIDE the 320.                                            │
   │                                                                          │
   │  ⚠️⚠️ THE HEIGHT TERM WAS 171 UNTIL THIS PASS AND THE VISUAL-TARGET BRIEF  │
   │  STILL SAYS 1171. Pin 1 took `--titlebar-h` from 44 to 46, so the same    │
   │  1000px map now needs two more pixels of window; a cap left at 1171 would │
   │  draw a 1600 x 998 map and look right in every test. The cap is written   │
   │  as `MAP_TARGET + CHROME` for exactly that reason — the constant follows   │
   │  the token instead of going quietly stale beside it.                      │
   │                                                                          │
   │  ⚠️ THE 37px BAND IS CONDITIONAL (`fdaShortfall`). With no shortfall the  │
   │  map GAINS those pixels; the cap is sized for the worse of the two states │
   │  so the target is met when the band is up rather than only when it is not.│
   └───────────────────────────────────────────────────────────────────────────┘ */
const MAP_TARGET = { width: 1600, height: 1000 } as const;
const CHROME = { width: 336, height: 173 } as const;

/**
 * The floor, which is the size this window opened at for the whole of v0.1.0.
 *
 * ⚠️ IT IS A FLOOR AND NOT A DEFAULT, so a small display gets the size that was
 * already shipping rather than a window fitted to a work area it cannot use.
 * `minWidth`/`minHeight` are lower again (980 x 720) and are about RESIZING —
 * where the map stops being a map — which is a different question from where the
 * app should open.
 */
const OPEN_FLOOR = { width: 1240, height: 860 } as const;

/**
 * How large the window opens: `min(work area, map target + chrome)`, floored.
 *
 * ⚠️ `screen` IS ONLY VALID AFTER `app.whenReady()`, which is why this is a
 * function called from `createWindow` rather than a module-scope constant. A
 * module-scope read returns a display list Chromium has not built yet.
 *
 * ⚠️ THE PRIMARY DISPLAY, NOT THE ONE UNDER THE CURSOR. With no `x`/`y` given,
 * Chromium places a first window on the primary display — so measuring any other
 * one would size the window against a screen it is not going to land on.
 *
 * ⚠️ THE FLOOR CAN EXCEED THE WORK AREA, AND THAT IS THE DECISION RATHER THAN AN
 * OVERSIGHT. On a display shorter than 860pt the `max` wins and macOS lets the
 * window hang past the work area, which is exactly what the shipped build
 * already did — this change may only make the window BIGGER than v0.1.0's, never
 * smaller.
 */
function openingSize(): { width: number; height: number } {
  const work = screen.getPrimaryDisplay().workArea;
  return {
    width: Math.max(OPEN_FLOOR.width, Math.min(work.width, MAP_TARGET.width + CHROME.width)),
    height: Math.max(OPEN_FLOOR.height, Math.min(work.height, MAP_TARGET.height + CHROME.height)),
  };
}

async function createWindow(): Promise<void> {
  const opening = openingSize();
  const win = new BrowserWindow({
    // Sized for a MAP, not for a list. The treemap wants to be large and
    // roughly landscape — it is the product — with the inspector beside it
    // rather than under it, because the inspector has to be readable without
    // the eye leaving the tile the cursor is on.
    //
    // ⚠️ IT IS NO LONGER A PAIR OF LITERALS, AND THE REASON IS THE MEASUREMENT
    // ABOVE: 1240 x 860 gives a 904 x 689 map, which is 39% of the area every
    // design review on this branch was drawn against. Six passes compared the
    // build to a mock at two and a half times its canvas.
    ...opening,
    // The floor is where the map stops being a map: below ~980 wide the
    // inspector and a usefully sized treemap cannot both fit, and the panel
    // would have to move under the map — which breaks the one interaction the
    // product is built on (`docs/tasks.md` P0.5: the inspector follows the
    // cursor, so it must be visible while the cursor is on the chart).
    minWidth: 980,
    minHeight: 720,
    // ⚠️ THIS IS `--surface-0`, AND THE DECISION IS RE-MADE HERE RATHER THAN
    // INHERITED. The suite-style pass (2026-08-23) retinted the neutral ramp
    // back to the suite's warm charcoal, so `--surface-0` is `#1a1714`
    // `[verified: source — tokens.css, dark and light blocks]`. That is the same
    // literal this line already carried from before the treemap revision cooled
    // the ramp — so for the whole cool era it was right by coincidence, against a
    // body that was actually `#08090B`. It is right on purpose now.
    //
    // It is a literal because the main process cannot read a stylesheet, which
    // means IT MOVES WHENEVER `--surface-0` MOVES, by hand and in the same
    // commit. The window paints this before the renderer's first frame, so a
    // stale value here is the window flashing a ground the app does not have —
    // and on a dark-only product that flash is the brightest thing the user will
    // ever see it do. `docs/design.md`: "warm canvases, never pure black".
    backgroundColor: '#1a1714',
    titleBarStyle: 'hiddenInset',
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE LIGHTS ARE CENTRED IN THE BAR BY ARITHMETIC, NOT BY EYE.      │
    // │                                                                       │
    // │  Since the chrome merge the window has ONE strip (`#titlebar`, which  │
    // │  now hosts `.toolbar` — docs/design.md, "the two chrome strips"), and │
    // │  `hiddenInset`'s default drop leaves the lights sitting high in it:   │
    // │  the default is tuned for the standard-height title bar, not for a    │
    // │  control bar. The traffic lights are ~16px across, so a 44px strip    │
    // │  centred them at y = (44 - 16) / 2 = 14. x = 20 is the system's own   │
    // │  left inset, kept rather than re-picked.                              │
    // │                                                                       │
    // │  ⚠️⚠️ 15, BECAUSE `--titlebar-h` IS 46 SINCE THE VISUAL-TARGET PASS    │
    // │  (pin 1), AND THE +1 IS A DELTA RATHER THAN A RE-DERIVATION. Whatever │
    // │  the lights' true height L is, centring gives y = (H - L) / 2, so a   │
    // │  2px taller bar moves y by exactly +1 FOR EVERY L. That is what makes │
    // │  this safe to change without measuring L: it preserves whatever       │
    // │  relationship 14 had at 44, correct or not. Leaving 14 at a 46px bar  │
    // │  is the one thing that would definitely be wrong.                     │
    // │                                                                       │
    // │  ⚠️ 20 IS NOT `--traffic-light-inset`, WHICH IS 92 (it was 78 until   │
    // │  the design review and this comment still said so). That token is     │
    // │  where CONTENT may start — past all three lights, their gaps and an   │
    // │  18px air gap — and this is where the FIRST light starts. They are    │
    // │  two ends of the same run and moving one without the other puts the   │
    // │  toolbar's first item underneath the close button.                    │
    // │                                                                       │
    // │  ⚠️ THE ABSOLUTE CENTRING IS STILL `[inferred]`, NOT MEASURED — only  │
    // │  the DELTA above is argued. It cannot be checked from a test process  │
    // │  (it is a window-server placement), so it remains the standing QA      │
    // │  item it has been since Phase 1: launch the app and look at where the │
    // │  lights sit against the toolbar's controls.                           │
    // └───────────────────────────────────────────────────────────────────────┘
    trafficLightPosition: { x: 20, y: 15 },
    title: 'DriveShark',
    webPreferences: {
      preload: path.join(dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  // Open external links in the OS browser, never in-app.
  //
  // ⚠️ DENY-ALL, WITH AN `https` GATE ON WHAT GETS FORWARDED. `shell.openExternal`
  // will hand ANY scheme to the OS — `file:`, `x-apple.systempreferences:`, a
  // custom scheme belonging to some other app — so forwarding whatever the page
  // asked for would turn a link in our renderer into "launch an arbitrary
  // handler with an arbitrary argument". The one deep link this app needs
  // (Full Disk Access settings) is opened by MAIN, from `ipc.ts`, where it is a
  // constant rather than a payload.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    else logInfo('window', `refused window.open for a non-https URL`);
    return { action: 'deny' };
  });

  // "This window only ever shows our UI", for navigations rather than new
  // windows. The same-URL carve-out is what keeps the dev loop alive: Vite
  // performs a full page reload via `location.reload()`, which DOES fire this
  // event, and a blanket preventDefault would silently pin the dev window to
  // stale code — the one failure mode worse than no reload at all.
  win.webContents.on('will-navigate', (e, url) => {
    if (url === win.webContents.getURL()) return; // reload — allow
    e.preventDefault();
  });

  const attachment = attachApp(
    win,
    { userData: app.getPath('userData') },
    { isCurrent: () => current === attachment },
  );
  current = attachment;

  // Losing the window is an exit route from every running job. On macOS the
  // process lives on after the last window closes, so a scan ticker or — far
  // worse — a deletion loop left running past that point would be work nobody
  // can see, cancel, or find out the result of.
  win.once('closed', () => {
    if (current === attachment) current = undefined;
    attachment.dispose();
  });

  if (DEV_SERVER_URL) {
    await win.loadURL(DEV_SERVER_URL);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    await win.loadFile(path.join(dirname, '../renderer/index.html'));
  }
}

app.whenReady().then(createWindow).catch((err: unknown) => {
  logError('main', `failed to start DriveShark: ${err instanceof Error ? err.message : String(err)}`);
  app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/**
 * Quit is the last exit route from a running job.
 *
 * ⚠️ IT MATTERS MOST FOR A DELETION. The OS reclaims a child with the process
 * group on a clean exit, but a deletion loop is not a child — it is a loop in
 * this process moving somebody's files to the Trash one at a time, and quitting
 * mid-way through leaves a collector that is half emptied with no record of
 * which half. `abortAll` stops it between items rather than during one.
 *
 * When the real scanner lands, this is also where its `SIGTERM` goes. The
 * one-shot process model means there is nothing resident to reap
 * (`docs/scanner-contract.md`), but a scan in flight at quit is a child holding
 * a partial snapshot file, and the contract requires that file to be unlinked.
 */
app.on('before-quit', () => {
  current?.dispose();
  current = undefined;
});
