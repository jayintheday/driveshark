/**
 * handlers.ts — the REQUEST-channel handler table as plain functions.
 *
 * Kept free of Electron so it can be exercised directly in unit tests: the
 * Electron glue (`ipc.ts`) just iterates this map and registers each entry with
 * `ipcMain.handle`, while tests call the handlers directly against services
 * built on stubs.
 *
 * Ported from BooksyBear, including the `command()` / `request()` containment
 * wrappers — the shape that exists because a rejected promise escaping an
 * `ipcMain.handle` callback is reported by Electron as an uncaught
 * main-process error.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  PAYLOAD READERS REFUSE RATHER THAN COERCE.                              │
 * │                                                                          │
 * │  `docs/tasks.md` P0.2 makes this an acceptance criterion, and in this    │
 * │  product it is load-bearing rather than hygienic. A coerced `nodeId` of  │
 * │  0 is not "no node" — it is the ROOT of the snapshot, so a reveal        │
 * │  addressed to an uninitialised state field would open the top of         │
 * │  somebody's disk, and a COLLECT addressed to it would stage the entire   │
 * │  volume for deletion. BooksyBear had calibre answering id 0 with a       │
 * │  random book; here the equivalent mistake is worse, because the thing at │
 * │  index 0 is the biggest thing there is.                                  │
 * │                                                                          │
 * │  So: `undefined`, `'0'`, `-1`, `NaN` and `1.5` are all refused, and a    │
 * │  refusal is answered with a sentence rather than a guess.                │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import type {
  AboutInfo,
  CollectorState,
  CommandResult,
  FdaStatus,
  Prefs,
  RequestChannel,
  Result,
} from '../shared/ipc.js';
import { REQ } from '../shared/ipc.js';
import { SCAN_ID_PATTERN } from '../shared/icons.js';
import type { Collector } from './collector.js';
import type { JobRegistry } from './jobs.js';
import { normalise, type NormalisedPrefs, type PrefsStore } from './prefs.js';
import type { ScanService } from './scan-service.js';
import type { VolumeService } from './volumes.js';
import { logWarn } from './log.js';

/** A single request handler: takes the invoke payload, resolves the result. */
export type RequestHandler = (payload: unknown) => Promise<unknown>;

/**
 * Everything the table needs.
 *
 * The last six are Electron-only capabilities, INJECTED rather than imported —
 * the `sampleCover` pattern from BooksyBear's `ipc.ts`. It is what lets this
 * whole file, and the contract test over it, run in a plain vitest process.
 */
export interface AppServices {
  volumes: VolumeService;
  scans: ScanService;
  collector: Collector;
  jobs: JobRegistry;
  prefs: PrefsStore;
  /**
   * Show a path in Finder.
   *
   * ⚠️ TAKES A PATH THAT MAIN RESOLVED FROM `{scanId, nodeId}`, NEVER ONE THE
   * PAGE SENT. The renderer has no way to name a location (`shared/ipc.ts`),
   * and this signature is where that would quietly stop being true if somebody
   * plumbed `NodeDetails.displayPath` back through.
   */
  reveal: (path: string) => Promise<CommandResult>;
  openTerminal: (path: string) => Promise<CommandResult>;
  fdaStatus: () => Promise<FdaStatus>;
  openFdaSettings: () => Promise<CommandResult>;
  fitWindow: (screen: 'picker' | 'result', contentHeight: number) => CommandResult;
  about: () => AboutInfo;
}

/**
 * Build the full request-handler table. Every key is a `RequestChannel`, so
 * `app-ipc-contract.test.ts` can assert 1:1 coverage against `REQ` — a channel
 * added to the table but not to `REQ` (or the reverse) is caught at test time
 * rather than by a renderer call that hangs forever waiting for a handler that
 * was never registered.
 */
export function createRequestHandlers(
  services: AppServices,
): Record<RequestChannel, RequestHandler> {
  return {
    // --- Volumes ------------------------------------------------------------

    [REQ.listVolumes]: async () =>
      request(REQ.listVolumes, async () => ({
        ok: true as const,
        data: await services.volumes.refresh(),
      })),

    [REQ.watchVolumes]: async (payload) =>
      command(REQ.watchVolumes, async () => {
        const on = readBoolean(asRecord(payload)['on']);
        if (on === null) return badCommand('on');
        services.volumes.watch(on);
        return { ok: true };
      }),

    // --- Scanning -----------------------------------------------------------

    [REQ.startScan]: async (payload) =>
      request(REQ.startScan, async () => {
        const volumeId = readHandle(asRecord(payload)['volumeId']);
        return volumeId === null ? badRequest('volumeId') : services.scans.startScan(volumeId);
      }),

    // ⚠️ NO PAYLOAD, AND THAT IS A SECURITY PROPERTY RATHER THAN A
    // SIMPLIFICATION. The folder this walks is one a person picked in a native
    // dialog main opened, so there is no string a page can construct that names
    // a directory to read. It is the `chooseLibrary` rule from BooksyBear.
    [REQ.chooseFolder]: async () => request(REQ.chooseFolder, () => services.scans.chooseFolder()),

    [REQ.rescan]: async (payload) =>
      request(REQ.rescan, async () => {
        const record = asRecord(payload);
        const scanId = readScanId(record['scanId']);
        if (scanId === null) return badRequest('scanId');
        // Absent is legal and means the whole scan; present must be a real
        // node id. `undefined` and "0" must not collapse into each other here,
        // which is why this is not a `?? ` expression.
        const raw = record['nodeId'];
        if (raw === undefined) return services.scans.rescan(scanId);
        const nodeId = readNodeId(raw);
        return nodeId === null ? badRequest('nodeId') : services.scans.rescan(scanId, nodeId);
      }),

    // --- Jobs ---------------------------------------------------------------

    [REQ.cancelJob]: async (payload) =>
      command(REQ.cancelJob, async () => {
        const jobId = readJobId(asRecord(payload)['jobId']);
        if (jobId === null) return badCommand('jobId');
        // `false` — nothing was running — is not a failure. A double-click on
        // Cancel, or a cancel racing the scan's own completion, is an ordinary
        // occurrence and answering it with an error would put a red banner in
        // front of somebody for getting what they asked for.
        services.scans.cancel(jobId);
        return { ok: true };
      }),

    // Not scan-gated: jobs are a main-process concern, so this answers
    // `{ ok: true, data: [] }` with nothing running, and that is correct.
    [REQ.listJobs]: async () =>
      request(REQ.listJobs, async () => ({ ok: true as const, data: services.jobs.list() })),

    // --- The tree -----------------------------------------------------------

    [REQ.treemap]: async (payload) =>
      request(REQ.treemap, async () => {
        const record = asRecord(payload);
        const scanId = readScanId(record['scanId']);
        if (scanId === null) return badRequest('scanId');
        const rootId = readNodeId(record['rootId']);
        if (rootId === null) return badRequest('rootId');

        // ⚠️ IDS ARE REFUSED, KNOBS ARE CLAMPED, AND THE SPLIT IS THE WHOLE
        // ARGUMENT. An id is a CAPABILITY — a coerced `rootId` of 0 addresses
        // the whole volume — so a bad one is refused outright. A knob is a
        // refinement of a map that has to render regardless, and `minTilePx: 0`
        // is an off-by-one rather than an attack, so it is clamped.
        // `prefs.ts`'s `normalise` owns those bounds — literally, not by
        // restatement: `readTreemapKnobs` calls it, so the ceiling the map is
        // drawn under and the ceiling the toolbar offers cannot drift.
        const knobs = readTreemapKnobs(record, services.prefs.get());

        // ⚠️ THE VIEWPORT IS NOT A PREFERENCE AND IS CLAMPED SEPARATELY. It is
        // what the chart well MEASURED, so its bounds are about what a window
        // can be rather than about what a user may choose — there is no
        // Settings row for it and `normalise` has no business knowing it.
        const width = readViewport(record['width']);
        const height = readViewport(record['height']);

        return services.scans.treemap(
          scanId,
          rootId,
          knobs.depth,
          knobs.minTilePx,
          width,
          height,
          knobs.expandSmaller,
        );
      }),

    [REQ.details]: async (payload) =>
      request(REQ.details, async () => {
        const params = readNodeParams(payload);
        return params === null
          ? badRequest('scanId or nodeId')
          : services.scans.details(params.scanId, params.nodeId);
      }),

    [REQ.ancestors]: async (payload) =>
      request(REQ.ancestors, async () => {
        const params = readNodeParams(payload);
        return params === null
          ? badRequest('scanId or nodeId')
          : services.scans.ancestors(params.scanId, params.nodeId);
      }),

    // ⚠️ THE ID IS REFUSED AND THE LIMIT IS CLAMPED, which is the same split
    // `tree:treemap` makes three lines up and for the same reason: an id is a
    // CAPABILITY — a coerced `nodeId` of 0 lists the volume root — and a limit
    // is a refinement of a panel that has to render regardless.
    [REQ.children]: async (payload) =>
      request(REQ.children, async () => {
        const params = readNodeParams(payload);
        if (params === null) return badRequest('scanId or nodeId');
        return services.scans.children(
          params.scanId,
          params.nodeId,
          readChildLimit(asRecord(payload)['limit']),
        );
      }),

    // --- The collector ------------------------------------------------------

    [REQ.listCollector]: async () =>
      request(REQ.listCollector, async () => ({
        ok: true as const,
        data: services.collector.state(),
      })),

    [REQ.addToCollector]: async (payload) =>
      request(REQ.addToCollector, async () => {
        const record = asRecord(payload);
        const scanId = readScanId(record['scanId']);
        if (scanId === null) return badRequest('scanId');
        const nodeIds = readNodeIds(record['nodeIds']);
        // REFUSES rather than filtering. Quietly dropping a malformed id would
        // stage a SUBSET of what the user selected while reporting success —
        // and the thing they think is staged for deletion would not be.
        return nodeIds === null
          ? badRequest('nodeIds')
          : services.collector.add(scanId, nodeIds);
      }),

    // ⚠️ THE ONE CHANNEL THAT ACCEPTS PATHS. `shared/ipc.ts`'s
    // `CollectAddDroppedParams` carries the whole argument; the reader below is
    // the first of the three gates it names.
    [REQ.addDroppedToCollector]: async (payload) =>
      request(REQ.addDroppedToCollector, async () => {
        const paths = readDroppedPaths(asRecord(payload)['paths']);
        return paths === null
          ? badRequest('paths')
          : services.collector.addDropped(paths);
      }),

    [REQ.removeFromCollector]: async (payload) =>
      request(REQ.removeFromCollector, async () => {
        const itemIds = readHandles(asRecord(payload)['itemIds']);
        return itemIds === null
          ? badRequest('itemIds')
          : services.collector.remove(itemIds);
      }),

    [REQ.clearCollector]: async () =>
      request(REQ.clearCollector, async () => services.collector.clear()),

    // ⚠️ NO PAYLOAD. What it deletes is what is staged, which main already
    // holds — so there is no string a page can send that names something to
    // remove. The second confirmation happens in the renderer before this is
    // called; the re-stat happens in `collector.ts` after it.
    [REQ.emptyCollector]: async () =>
      request(REQ.emptyCollector, () => services.collector.emptyCollector()),

    // --- Getting out of the app ---------------------------------------------

    // ⚠️ TWO ENTRIES READING THE SAME PAYLOAD SHAPE, AND THEY STAY TWO. Both
    // hand a path to the OS, and they hand it to different programs — Finder
    // reveals, Terminal gets a shell with a working directory. Collapsing them
    // into one handler that branches on a flag is the change this table exists
    // to make impossible to write by accident (the BooksyBear device rule).
    [REQ.revealInFinder]: async (payload) =>
      command(REQ.revealInFinder, async () => {
        const path = resolveRevealPath(services, payload);
        return typeof path === 'string' ? services.reveal(path) : path;
      }),

    [REQ.openInTerminal]: async (payload) =>
      command(REQ.openInTerminal, async () => {
        const path = resolveRevealPath(services, payload);
        return typeof path === 'string' ? services.openTerminal(path) : path;
      }),

    // --- Permission, window, settings, about --------------------------------

    [REQ.fdaStatus]: async () =>
      request(REQ.fdaStatus, async () => ({ ok: true as const, data: await services.fdaStatus() })),

    [REQ.openFdaSettings]: async () =>
      command(REQ.openFdaSettings, () => services.openFdaSettings()),

    [REQ.fitWindow]: async (payload) =>
      command(REQ.fitWindow, async () => {
        const record = asRecord(payload);
        const screen = record['screen'];
        if (screen !== 'picker' && screen !== 'result') return badCommand('screen');
        const height = record['contentHeight'];
        // ⚠️ REFUSED RATHER THAN CLAMPED, unlike the layout knobs, and the
        // difference is that this one moves the user's WINDOW. A nonsense
        // height quietly clamped to the minimum is a window that jumps to a
        // size nobody asked for and stays there; refusing leaves it where the
        // person put it. Main clamps the accepted value against the screen
        // afterwards — see `ipc.ts`.
        if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) {
          return badCommand('contentHeight');
        }
        return services.fitWindow(screen, height);
      }),

    [REQ.getPrefs]: async () =>
      request(REQ.getPrefs, async () => ({ ok: true as const, data: services.prefs.get() })),

    [REQ.setPrefs]: async (payload) =>
      request<Prefs>(REQ.setPrefs, async () => {
        const record = asRecord(payload);
        // ⚠️ AN ALLOWLIST, AND AN UNKNOWN KEY IS A REFUSAL. A renderer bug
        // producing `{ring: 9}` should fail loudly here rather than saving
        // nothing and looking like it worked — the BooksyBear `EDITABLE_KEYS`
        // rule, which caught exactly that.
        //
        // ⚠️ THE VALUES ARE NOT CHECKED HERE, ONLY THE KEYS, AND THAT SPLIT IS
        // DELIBERATE. `prefs.ts`'s `normalise` coerces a bad value to something
        // usable — a `depth` out of range to the nearest end of it — because
        // a preference is a refinement of a UI that has to render regardless. A
        // misspelled KEY is different in kind: nothing downstream will ever look
        // at it, so accepting it would report success for a change that did not
        // happen.
        for (const key of Object.keys(record)) {
          if (!EDITABLE_PREF_KEYS.includes(key)) {
            logWarn('ipc', `prefs:set refusing an unknown field "${key}"`);
            return badRequest(key);
          }
        }
        return { ok: true, data: services.prefs.set(record) };
      }),

    [REQ.about]: async () =>
      request(REQ.about, async () => ({ ok: true as const, data: services.about() })),
  };
}

// ---------------------------------------------------------------------------
// Containment
// ---------------------------------------------------------------------------

/**
 * Run a command and contain any rejection.
 *
 * Note what this deliberately does NOT do: it does not retry, restart or
 * recover. Recovering is a service's job; this only guarantees that main never
 * throws across the IPC boundary.
 */
async function command(
  channel: string,
  run: () => Promise<CommandResult>,
): Promise<CommandResult> {
  try {
    return await run();
  } catch (err) {
    return { ok: false, error: unexpected(channel, err) };
  }
}

/** `command()` for a channel that returns a value. Same containment, same reason. */
async function request<T>(channel: string, run: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await run();
  } catch (err) {
    return { ok: false, error: unexpected(channel, err) };
  }
}

/**
 * What escaped every other net says, once.
 *
 * Deliberately vague, because at this point DriveShark genuinely does not know
 * what happened — and a vague sentence with the real text one disclosure behind
 * it is more honest than a confident guess.
 */
const UNEXPECTED = 'Something went wrong.';

/**
 * ⚠️ THE LAST NET, so it assumes the worst about what it caught — and in this
 * app that includes assuming the raw text contains a PATH. Anything arriving
 * here escaped a service's own handling, which means it is most likely a Node
 * error, and a Node error is exactly the kind that stringifies with
 * `ENOENT: no such file or directory, open '/Users/…'` in it. `detail` is shown
 * behind a disclosure rather than inline for that reason, and `message` — the
 * sentence a person actually reads — is ours.
 */
function unexpected(channel: string, err: unknown): { message: string; detail: string } {
  const detail = err instanceof Error ? err.message : String(err);
  logWarn('ipc', `${channel} failed — ${detail}`);
  return { message: UNEXPECTED, detail };
}

/**
 * ⚠️ A BAD REQUEST IS A BUG IN DRIVESHARK, NOT A MISTAKE THE USER MADE, and the
 * copy does not imply otherwise. The renderer composes every one of these
 * payloads; a malformed one means this app sent itself something wrong, which is
 * not something the reader can act on and should not be phrased as if it were.
 * The field name stays, in `detail`, for whoever is debugging it.
 */
function badRequest<T>(field: string): Result<T> {
  return {
    ok: false,
    error: { message: UNEXPECTED, detail: `Invalid request: "${field}" is missing or malformed.` },
  };
}

function badCommand(field: string): CommandResult {
  return {
    ok: false,
    error: { message: UNEXPECTED, detail: `Invalid request: "${field}" is missing or malformed.` },
  };
}

// ---------------------------------------------------------------------------
// Payload narrowing
// ---------------------------------------------------------------------------
//
// `ipcMain.handle` delivers `unknown`, and the shared TYPES are a compile-time
// agreement that says nothing about what actually arrives. Everything below
// re-establishes the contract at runtime. See the box at the top of the file
// for why node id 0 makes this more than defensive theatre here.

/**
 * Every key `prefs:set` will accept.
 *
 * ⚠️ WRITTEN OUT RATHER THAN DERIVED FROM `Prefs`, because a type cannot be
 * enumerated at runtime and — more to the point — because the list is a
 * DECISION about what the page may change, not a mirror of what main stores.
 * The two happen to coincide today. The day they do not, the compile error a
 * derivation would have avoided is the conversation worth having.
 *
 * `depth` is a toolbar control; `minTilePx` has no control at all today but
 * rides the same channel so the CLI and the app can be given the same floor. The
 * sunburst's `rings` and `minSweepDeg` were here until the cut removed the
 * fields, and `colourMode` left the same way when the Kind mode was removed
 * (2026-08-23) — a name left in this list after its field has gone is a key the
 * page may set and nothing may read, which normalises away silently.
 */
const EDITABLE_PREF_KEYS: readonly string[] = [
  'expandSmaller',
  'depth',
  'minTilePx',
];

/** Most nodes one request may stage. Matches the collector's own ceiling. */
const MAX_NODE_IDS = 500;

/** Most files one drop may carry. A dropped folder tree is a mistake, not an intent. */
const MAX_DROPPED = 200;

/** Longer than any real path; a guard against a runaway string, not a rule. */
const MAX_PATH_LENGTH = 4096;

/** The shape of a handle this process mints — a volumeId, an itemId. */
const HANDLE_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

function asRecord(payload: unknown): Record<string, unknown> {
  return typeof payload === 'object' && payload !== null
    ? (payload as Record<string, unknown>)
    : {};
}

/** ⚠️ STRICTLY BOOLEAN. `'false'`, `0` and `null` are all truthiness bugs waiting. */
function readBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

/**
 * A node id.
 *
 * ⚠️ `0` IS VALID AND IS THE ROOT — which is precisely why every OTHER
 * malformed value has to be refused rather than defaulted. `undefined`
 * defaulting to 0 would address the whole volume.
 */
export function readNodeId(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null;
  return value;
}

function readNodeIds(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 0 || value.length > MAX_NODE_IDS) return null;
  const ids: number[] = [];
  for (const raw of value) {
    const id = readNodeId(raw);
    if (id === null) return null;
    ids.push(id);
  }
  return ids;
}

/** A scan id, gated on the shape `scan-service.ts` actually mints. */
export function readScanId(value: unknown): string | null {
  return typeof value === 'string' && SCAN_ID_PATTERN.test(value) ? value : null;
}

/** A job id, gated on the shape `jobs.ts` actually mints. */
export function readJobId(value: unknown): string | null {
  return typeof value === 'string' && /^[a-z]+-\d+$/.test(value) ? value : null;
}

/** An opaque main-minted handle — a volumeId, an itemId. */
function readHandle(value: unknown): string | null {
  return typeof value === 'string' && HANDLE_PATTERN.test(value) ? value : null;
}

function readHandles(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 0 || value.length > MAX_NODE_IDS) return null;
  const handles: string[] = [];
  for (const raw of value) {
    const handle = readHandle(raw);
    if (handle === null) return null;
    handles.push(handle);
  }
  return handles;
}

/** `{scanId, nodeId}` — the shape most `tree:*` and `reveal:*` channels take. */
export function readNodeParams(payload: unknown): { scanId: string; nodeId: number } | null {
  const record = asRecord(payload);
  const scanId = readScanId(record['scanId']);
  if (scanId === null) return null;
  const nodeId = readNodeId(record['nodeId']);
  if (nodeId === null) return null;
  return { scanId, nodeId };
}

/**
 * Paths from a Finder drop.
 *
 * REFUSES rather than filtering — the `nodeIds` precedent. Quietly shortening
 * the list would hide a preload bug while appearing to work, and the preload
 * has already dropped the two failure modes it knows about (see
 * `src/preload/index.ts`), so anything malformed reaching here is new.
 *
 * ⚠️ NOTE WHAT THIS DOES NOT DO: it does not look at the CONTENT of the strings
 * beyond a length bound. Deciding whether a path is one DriveShark may touch is
 * `guardPath`'s job and it happens AFTER `realpath`, in `collector.ts` — a
 * check here would be a check on an unresolved string, which is a check with a
 * documented bypass.
 */
function readDroppedPaths(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 0 || value.length > MAX_DROPPED) return null;
  for (const raw of value) {
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_PATH_LENGTH) return null;
  }
  return value as string[];
}

/**
 * The viewport bounds, in CSS px.
 *
 * ⚠️ CLAMPED RATHER THAN REFUSED, unlike `window:fit`'s height, and the
 * difference is which direction the number travels. `contentHeight` MOVES the
 * user's window, so a nonsense value quietly clamped is a window that jumps to
 * a size nobody asked for. This one only decides how big a map to compute; a
 * nonsense value clamped is a map at a plausible size, and refusing would leave
 * an empty chart well with no explanation.
 *
 * 64 px because below it the honesty floor folds everything into one tile and
 * the answer is meaningless; 16384 px because it is comfortably past any
 * Retina display's backing store and a number past it is a bug, not a monitor.
 */
const VIEWPORT_MIN = 64;
const VIEWPORT_MAX = 16_384;

function readViewport(value: unknown): number {
  return typeof value === 'number' ? clamp(value, VIEWPORT_MIN, VIEWPORT_MAX) : VIEWPORT_MIN;
}

/**
 * How many child rows one `tree:children` answer may carry.
 *
 * ⚠️ CLAMPED RATHER THAN REFUSED, on `readViewport`'s argument rather than
 * `readNodeId`'s: this decides how much of a list to answer with, not WHICH
 * list, so a nonsense value is an off-by-one in a panel that has to render
 * either way. `0` is a legal request — "just tell me how many there are" — and
 * `ChildListWire.total` answers it, so the floor is 0 and not 1.
 *
 * 500 because the thing being fed is a twenty-seven-row pool and every real
 * caller asks for far less; the ceiling is here so a runaway value cannot turn
 * one settled hover into a 12.8 MB read of a 400,000-entry directory. It is
 * deliberately NOT `MAX_NODE_IDS`: that one bounds what may be STAGED FOR
 * DELETION, and two limits sharing a constant because they happen to be the
 * same number is how one of them later moves for the other's reason.
 */
const CHILD_LIMIT_MAX = 500;

function readChildLimit(value: unknown): number {
  return typeof value === 'number' ? clamp(value, 0, CHILD_LIMIT_MAX) : 0;
}

/**
 * The treemap's three knobs, defaulted from prefs and clamped BY prefs.
 *
 * ⚠️ IT CALLS `normalise` RATHER THAN RESTATING ITS NUMBERS, AND THE SUNBURST'S
 * DELETED `readLayoutKnobs` IS WHY THAT IS WORTH A PARAGRAPH. That one wrote
 * `clamp(…, 3, 12)` inline and had to be kept in step with `prefs.ts` by hand —
 * its handler's comment CLAIMED one place owned the bounds while the code had
 * two, which is the quietest kind of drift there is. Merging the payload over
 * the stored prefs and running the result through the normaliser makes the
 * claim true: there is exactly one expression in the codebase that knows the
 * treemap's depth range, and it is in `prefs.ts`.
 *
 * A field of the wrong TYPE falls back to the stored preference rather than
 * being refused, because a knob is a refinement rather than a capability.
 */
function readTreemapKnobs(
  record: Record<string, unknown>,
  prefs: NormalisedPrefs,
): NormalisedPrefs {
  return normalise({
    ...prefs,
    ...(typeof record['depth'] === 'number' ? { depth: record['depth'] } : {}),
    ...(typeof record['minTilePx'] === 'number' ? { minTilePx: record['minTilePx'] } : {}),
    ...(typeof record['expandSmaller'] === 'boolean'
      ? { expandSmaller: record['expandSmaller'] }
      : {}),
  });
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Turn `{scanId, nodeId}` into a real path, or into the refusal that stops it.
 *
 * ⚠️ THE MOCK CHECK IS NOT OPTIONAL AND IT IS HERE RATHER THAN IN THE CALLER.
 * `mock-tree.ts`'s paths are fiction rooted under `/dev/null/`, and Finder and
 * Terminal are perfectly willing to be handed a path that does not exist —
 * Finder opens a "can't be found" alert, which is a confusing thing to show
 * somebody who clicked Reveal on a row that looked real. Refusing with a
 * sentence that says WHY is the honest answer.
 */
function resolveRevealPath(services: AppServices, payload: unknown): string | CommandResult {
  const params = readNodeParams(payload);
  if (params === null) return badCommand('scanId or nodeId');
  const source = services.scans.source(params.scanId);
  if (source === undefined) {
    return { ok: false, error: { message: 'That scan is no longer open.' } };
  }
  if (source.isMock) {
    return {
      ok: false,
      error: {
        message: 'These results are not from a real scan, so there is nothing to show.',
        detail: 'reveal against a mock scan',
      },
    };
  }
  const path = services.scans.realPath(params.scanId, params.nodeId);
  if (path === undefined) {
    return { ok: false, error: { message: 'That item is no longer in this scan.' } };
  }
  return path;
}
