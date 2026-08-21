/**
 * scanner-volumes.ts — `driveshark-scan volumes`, and the map from what it says
 * to what the picker shows.
 *
 * Split into a PURE parser and a thin spawn, because the parser is the part
 * with judgement in it and the spawn is plumbing.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE `volumes` MESSAGE IS NOT IN THE FROZEN CONTRACT, AND THE ENGINE'S │
 * │  PARSER CORRECTLY REFUSES IT. THAT IS WHAT BROKE THE FIRST VERSION.      │
 * │                                                                          │
 * │  `docs/scanner-contract.md` freezes eight message types — hello, volume, │
 * │  progress, top, warn, done, cancelled, error. `volumes` (PLURAL) is a    │
 * │  ninth, belonging to a dev-class subcommand, so `parseScannerLine`       │
 * │  answers `{t:'violation', reason:'unknown message type "volumes"'}`      │
 * │  [verified: run] — exactly as it should.                                 │
 * │                                                                          │
 * │  The first version routed every line through that parser and counted the │
 * │  answer as garbage, so it logged "no volumes reported" and fell back to  │
 * │  the sample list WHILE THE SCANNER WAS ENUMERATING THE REAL DISKS ON ITS │
 * │  STDERR. A reader that treats an unknown message as noise is the failure │
 * │  the contract's strictness exists to prevent, arriving from the other    │
 * │  direction.                                                              │
 * │                                                                          │
 * │  So: the frozen parser stays PRIMARY, and only what it refuses as an     │
 * │  unknown TYPE is offered to the dev-class reader below. A line that is   │
 * │  neither is still a violation and still says so. When `volumes` is       │
 * │  frozen, `readVolumesMessage` moves into the engine and this seam goes.  │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND THE SHAPE IS NOTHING LIKE THE SINGULAR `volume` MESSAGE. It is ONE
 * line carrying an ARRAY; its fields are `mountPoint` / `volumeSize` / … rather
 * than `root` / …; and `cloneMapping` is a STRING `"yes"|"no"|"unknown"` where
 * `hello.capabilities.cloneMapping` is a BOOLEAN. Every field is read
 * defensively and a surprise is refused loudly rather than defaulted, because a
 * defaulted capacity is a wrong number on a picker row with nothing to say it
 * was invented.
 */

import { spawn } from 'node:child_process';
import { LineSplitter, parseScannerLine, type ParsedLine } from '@driveshark/engine';
import type { VolumeSummary } from '../shared/ipc.js';
import type { Enumerator, VolumeTarget } from './volumes.js';
import type { FdaCapability } from './fda.js';
import { STARTUP_DATA_ROOT, volumeNameFor } from './volume-names.js';
import { logInfo, logWarn } from './log.js';

export { volumeNameFor };

/** How long to wait for an enumeration before giving up on it. */
const VOLUMES_TIMEOUT_MS = 5_000;

/**
 * Filesystems that are not disks.
 *
 * `devfs` is the device tree and `autofs` is an automount placeholder that
 * reports a size of zero. Neither is a thing a person has files on, and both
 * appear in a real enumeration [verified: run].
 */
const PSEUDO_FILESYSTEMS = new Set(['devfs', 'autofs', 'nullfs', 'fdesc', 'procfs']);

/** One volume as the scanner reports it. Every field re-checked at runtime. */
export interface RawVolume {
  mountPoint: string;
  fileSystem: string;
  volumeSize: number;
  readOnly: boolean;
  local: boolean;
  containerUsed: number;
  free: number;
  freePurgeable: number;
}

/** What one run of `volumes` produced. */
export interface VolumesResult {
  summaries: VolumeSummary[];
  targets: Map<string, VolumeTarget>;
  /** From `hello`, or from the `volumes` message's own top-level field. */
  fullDiskAccess: FdaCapability | undefined;
  /** Set when the scanner reported an error it could not continue past. */
  errorCode: string | undefined;
  /** Mounts that were read but are not disks a person has files on. */
  skipped: number;
  /** Lines or entries that were neither frozen nor a recognisable `volumes`. */
  violations: number;
}

/**
 * A stable id for a mount point.
 *
 * ⚠️ A DIGEST OF THE MOUNT POINT, NOT THE MOUNT POINT. `VolumeSummary` carries
 * no path (`shared/ipc.ts` says why), so the renderer holds this and main holds
 * the map back. It has to be STABLE across enumerations — the picker re-reads
 * whenever a disk is plugged in, and an id that changed would make the row the
 * user is about to click stop resolving.
 *
 * FNV-1a rather than a crypto hash: there is no adversary and no secret, only a
 * need for the same string to produce the same short id every time.
 */
export function volumeIdFor(mountPoint: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < mountPoint.length; i += 1) {
    hash ^= mountPoint.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `vol-${hash.toString(16).padStart(8, '0')}`;
}

/** Read from `local` and the mount point, both of which the scanner reports. */
export function volumeKindFor(mountPoint: string, local: boolean): VolumeSummary['kind'] {
  if (!local) return 'network';
  if (mountPoint === STARTUP_DATA_ROOT || mountPoint === '/') return 'internal';
  if (mountPoint.startsWith('/Volumes/')) return 'external';
  return 'folder';
}

/**
 * Is this mount a disk a person has files on?
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A REAL MAC ENUMERATES TEN MOUNTS AND ONLY ONE IS A DISK              │
 * │  [verified: run]: `/`, `/dev`, `/System/Volumes/{VM,Preboot,Update,      │
 * │  xarts,iSCPreboot,Hardware,Data}`, and an autofs `Data/home`. A picker   │
 * │  listing all ten would be listing macOS plumbing and asking the user to  │
 * │  choose between it.                                                      │
 * │                                                                          │
 * │  The rule is the one a person already holds: a disk is the STARTUP DATA  │
 * │  VOLUME, or something mounted under `/Volumes`.                          │
 * │                                                                          │
 * │  ⚠️ `/` IS DELIBERATELY EXCLUDED AND IT IS THE SUBTLE ONE. It is the     │
 * │  sealed read-only system snapshot (`readOnly: true` in the enumeration), │
 * │  and `docs/scanner-contract.md` requires the startup volume be walked as │
 * │  `/System/Volumes/Data` instead, because that is where the user's bytes  │
 * │  physically are. Offering both would offer one disk twice, and the copy  │
 * │  a user was most likely to click cannot be scanned usefully.             │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function isUserVolume(raw: RawVolume): boolean {
  if (!raw.local) return false;
  if (PSEUDO_FILESYSTEMS.has(raw.fileSystem)) return false;
  if (raw.volumeSize <= 0) return false;
  if (raw.readOnly) return false;
  if (raw.mountPoint === STARTUP_DATA_ROOT) return true;
  return raw.mountPoint.startsWith('/Volumes/');
}

/**
 * Read one entry of the `volumes` array, or `null` if it is not one.
 *
 * REFUSES rather than coerces. A missing `volumeSize` defaulted to zero is a
 * picker row claiming an empty disk; a missing `containerUsed` defaulted to
 * zero is an honest-progress denominator of zero, which makes every scan
 * indeterminate for no visible reason. Both are wrong numbers arriving with
 * nothing to say they were invented.
 */
export function readRawVolume(value: unknown): RawVolume | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;

  const mountPoint = v['mountPoint'];
  const fileSystem = v['fileSystem'];
  if (typeof mountPoint !== 'string' || mountPoint.length === 0) return null;
  if (typeof fileSystem !== 'string') return null;

  const numbers: Record<string, number> = {};
  for (const key of ['volumeSize', 'containerUsed', 'free', 'freePurgeable'] as const) {
    const n = v[key];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
    numbers[key] = n;
  }

  const readOnly = v['readOnly'];
  const local = v['local'];
  if (typeof readOnly !== 'boolean' || typeof local !== 'boolean') return null;

  return {
    mountPoint,
    fileSystem,
    volumeSize: numbers['volumeSize'] as number,
    readOnly,
    local,
    containerUsed: numbers['containerUsed'] as number,
    free: numbers['free'] as number,
    freePurgeable: numbers['freePurgeable'] as number,
  };
}

/** The dev-class `volumes` message, read out of a line the frozen parser refused. */
function readVolumesMessage(
  line: string,
): { volumes: unknown[]; fullDiskAccess: FdaCapability | undefined } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const message = parsed as Record<string, unknown>;
  if (message['t'] !== 'volumes') return null;
  if (!Array.isArray(message['volumes'])) return null;

  const fda = message['fullDiskAccess'];
  return {
    volumes: message['volumes'],
    fullDiskAccess: fda === 'granted' || fda === 'denied' || fda === 'unknown' ? fda : undefined,
  };
}

/** Read `volumes` NDJSON into picker rows. */
export function parseVolumesOutput(stdout: string): VolumesResult {
  const summaries: VolumeSummary[] = [];
  const targets = new Map<string, VolumeTarget>();
  let fullDiskAccess: FdaCapability | undefined;
  let errorCode: string | undefined;
  let skipped = 0;
  let violations = 0;

  const splitter = new LineSplitter();
  const lines = [...splitter.push(stdout), ...splitter.flush()];

  for (const line of lines) {
    // The FROZEN parser first, always. Only what it refuses as an unknown TYPE
    // reaches the dev-class reader — see the box at the top.
    const event: ParsedLine = parseScannerLine(line);

    if (event.t === 'hello') {
      fullDiskAccess = event.capabilities.fullDiskAccess;
      continue;
    }
    if (event.t === 'error') {
      errorCode = event.code;
      continue;
    }
    if (event.t !== 'violation') continue;

    const message = readVolumesMessage(line);
    if (message === null) {
      // Neither a frozen message nor a `volumes` one. `docs/scanner-contract.md`:
      // "a parser that skips garbage is a parser that will one day skip a real
      // message". An enumeration is not important enough to abort over one, but
      // it is important enough to count and to say.
      violations += 1;
      logWarn('volumes', `refused a line: ${event.reason}`);
      continue;
    }
    if (message.fullDiskAccess !== undefined) fullDiskAccess = message.fullDiskAccess;

    for (const entry of message.volumes) {
      const raw = readRawVolume(entry);
      if (raw === null) {
        // A shape surprise. Loud, because the alternative is a silently short
        // volume list — the exact failure this file was rewritten to fix.
        violations += 1;
        logWarn('volumes', 'refused a volume entry whose shape was not the expected one');
        continue;
      }
      if (!isUserVolume(raw)) {
        skipped += 1;
        continue;
      }

      const volumeId = volumeIdFor(raw.mountPoint);
      summaries.push({
        volumeId,
        name: volumeNameFor(raw.mountPoint),
        // ⚠️ `volumeSize`, THE REAL CAPACITY. The first version inferred it as
        // `containerUsed + free` because the frozen `volume` message has no
        // capacity field; this message has one, and the inference is now dead.
        capacityBytes: raw.volumeSize,
        // `free` rather than `volumeFree`: it is the container-level figure
        // measured from the same source as `containerUsed`, which is the pair
        // the layout's root-sweep arithmetic uses. Mixing sources would put the
        // error into the one number the chart's whole scale rests on.
        freeBytes: raw.free,
        freePurgeableBytes: raw.freePurgeable,
        kind: volumeKindFor(raw.mountPoint, raw.local),
        isStartup: raw.mountPoint === STARTUP_DATA_ROOT,
      });
      targets.set(volumeId, {
        scanPath: raw.mountPoint,
        name: volumeNameFor(raw.mountPoint),
        containerUsed: raw.containerUsed,
      });
    }
  }

  return { summaries, targets, fullDiskAccess, errorCode, skipped, violations };
}

/**
 * Run `driveshark-scan volumes` and read its stdout.
 *
 * Its own spawn rather than the engine's `startScan`, because `ScanRequest` is a
 * closed union over the three frozen operations and `volumes` is not one of
 * them. Widening the engine's type for a dev-class subcommand would put a
 * not-yet-frozen shape into the package the CLI shares.
 */
export function spawnVolumeEnumerator(deps: {
  binary: string;
  observeFda: (capability: FdaCapability) => void;
  /** What to fall back to when the scanner cannot answer. */
  fallback: Enumerator;
}): Enumerator {
  return {
    list: async () => {
      let result: VolumesResult;
      try {
        result = await runVolumes(deps.binary);
      } catch (err) {
        logWarn(
          'volumes',
          `enumeration failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        return deps.fallback.list();
      }

      if (result.fullDiskAccess !== undefined) deps.observeFda(result.fullDiskAccess);

      if (result.errorCode !== undefined || result.summaries.length === 0) {
        logInfo(
          'volumes',
          `the scanner did not enumerate (${
            result.errorCode ?? `no disks among ${result.skipped} system mounts`
          }) — using the sample list`,
        );
        return deps.fallback.list();
      }
      logInfo(
        'volumes',
        `enumerated ${result.summaries.length} disk(s), skipped ${result.skipped} system mount(s)` +
          (result.violations > 0 ? `, refused ${result.violations} line(s)` : ''),
      );
      return { summaries: result.summaries, targets: result.targets };
    },
    // Mount/unmount notifications are an `NSWorkspace` capability the scanner
    // does not expose, so watching stays with the fallback until there is
    // something real to watch. Today that is a re-list on demand.
    watch: deps.fallback.watch,
  };
}

function runVolumes(binary: string): Promise<VolumesResult> {
  return new Promise((resolve, reject) => {
    // `--json` suppresses the HUMAN SUMMARY on stderr; stdout is NDJSON
    // regardless. Passing it keeps the log clean rather than changing what is
    // parsed.
    const child = spawn(binary, ['volumes', '--json'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let stdout = '';
    let settled = false;

    // ⚠️ A TIMEOUT, BECAUSE THIS BLOCKS THE PICKER. Every other spawn streams
    // into a UI that is already showing something; this one is awaited before
    // the first screen can render a row, so a scanner that hangs would present
    // as an app that never starts.
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
      reject(new Error(`\`volumes\` did not answer within ${VOLUMES_TIMEOUT_MS} ms`));
    }, VOLUMES_TIMEOUT_MS);
    timer.unref?.();

    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    // stderr is human text and is NEVER parsed (`docs/scanner-contract.md`).
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      for (const line of String(chunk).split('\n')) {
        if (line.trim().length > 0) logInfo('scanner', line.trim());
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    // `'close'`, not `'exit'` — stdio has drained by then, so the last line is
    // not lost to a race with the exit event.
    child.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(parseVolumesOutput(stdout));
    });
  });
}
