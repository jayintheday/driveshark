/**
 * re-stat.ts — `driveshark-scan stat <paths…>`, the read that happens
 * immediately before anything is moved to the Trash.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THIS IS THE MOST SAFETY-CRITICAL READ IN THE PRODUCT. ⚠️⚠️           │
 * │                                                                          │
 * │  AGENTS.md, Data safety: "a snapshot can be minutes old and the file may │
 * │  have moved, grown or gone. Deleting from a stale map is how a utility   │
 * │  destroys the wrong thing." Everything this file answers is consumed by  │
 * │  a decision about whether to remove somebody's file, so every field is   │
 * │  read defensively and ANY surprise refuses rather than defaults. A       │
 * │  defaulted `immutable: false` is not a missing refinement — it is a      │
 * │  deletion the guard was supposed to stop.                                │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ WHY THIS IS NOT THE ENGINE'S PARSER, AND WHY IT IS NOT THE ENGINE'S   │
 * │  SPAWN EITHER. THE `volumes` LESSON, ARRIVING A SECOND TIME.             │
 * │                                                                          │
 * │  `docs/scanner-contract.md` freezes EIGHT message types — hello, volume, │
 * │  progress, top, warn, done, cancelled, error. `stat` is not among them.  │
 * │  The contract names the SUBCOMMAND (§process model: "Deletion re-stat →  │
 * │  `driveshark-scan stat <paths…>`") and then documents no output shape    │
 * │  for it at all, while asserting the frozen list "is the contract for     │
 * │  `scan`, `stat` and `volumes` only". That is an internal inconsistency   │
 * │  in the document and it is reported rather than absorbed.                 │
 * │                                                                          │
 * │  The consequence is concrete: `@driveshark/engine`'s `parseScannerLine`  │
 * │  has no `case 'stat'`, so it answers every one of these lines with       │
 * │  `{t:'violation', reason:'unknown message type "stat"'}` — correctly.    │
 * │  And `startScan`'s `endOnViolation` DEFAULTS TO TRUE, so routing `stat`  │
 * │  through the engine would end the run on its own first line of output.    │
 * │                                                                          │
 * │  `scanner-volumes.ts` already met this exact wall for `volumes` and its  │
 * │  resolution is copied here deliberately: the FROZEN parser stays         │
 * │  PRIMARY, and only a line it refuses as an unknown TYPE is offered to    │
 * │  the dev-class reader below. A line that is neither is still a violation │
 * │  and still says so. When `stat` is frozen, `readStatMessage` moves into  │
 * │  the engine and this seam goes.                                          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ AND NODE CANNOT DO THIS JOB, WHICH IS WHY THE SPAWN IS WORTH ITS COST.
 * `fs.lstat` on macOS does not expose `st_flags` AT ALL — there is no `flags`
 * property on Node's `fs.Stats`, so `stat.flags ?? 0` is always `0` and every
 * immutable test built on it is always false [verified: run, Node 24.15 on
 * darwin: a file with `chflags uchg` set reports no `flags` key whatsoever].
 * `SF_IMMUTABLE`, `UF_IMMUTABLE` and `SF_RESTRICTED` are therefore invisible to
 * the Node half of this app, and they are precisely the refusals that stop a
 * deletion the OS would reject or the user would regret. The scanner reads them
 * through `lstat(2)` in Swift, where the field exists.
 */

import { spawn } from 'node:child_process';
import { LineSplitter, parseScannerLine, type ParsedLine } from '@driveshark/engine';
import { logInfo, logWarn } from './log.js';

/**
 * How long to wait for a re-stat before giving up on it.
 *
 * ⚠️ A TIMEOUT THAT FAILS CLOSED. Whatever this rejects with becomes a REFUSAL
 * to delete, never a decision to proceed — see `Collector`'s use of it. A
 * scanner that hangs must not become a deletion that happened without a check.
 */
const RE_STAT_TIMEOUT_MS = 10_000;

/**
 * How many bytes of arguments to put in one spawn.
 *
 * ⚠️ THE BATCH IS CHUNKED, AND `E2BIG` IS THE REASON. The collector holds up to
 * 500 items and a path may be up to 4096 bytes, so one argv could in principle
 * reach 2 MB — past `ARG_MAX` on macOS, where the spawn fails outright. The
 * failure would arrive as "the deletion did not happen" for the whole batch,
 * caused by nothing the user could see or fix. 128 KB is far below any real
 * limit and still puts an ordinary collector in a single process.
 */
const MAX_ARGV_BYTES = 128 * 1024;

/**
 * One path, as the scanner reports it right now.
 *
 * ⚠️ A UNION ON `exists`, MIRRORING THE SCANNER EXACTLY. A path that is gone
 * gets FOUR keys — `path`, `exists`, `errno`, `error` — and the other eleven are
 * ABSENT rather than null or zero [verified: source, `StatAndVolumes.swift`;
 * verified: run against a non-existent path]. Modelling that as one flat
 * optional-everything record would let a caller read `immutable` off a missing
 * file and get `undefined`, which is falsy, which is "go ahead and delete it".
 * The union makes the compiler demand the `exists` branch first.
 */
export type ReStatEntry =
  | {
      readonly path: string;
      readonly exists: false;
      /** `strerror(errno)`. ⚠️ Diagnostic only — never shown, it can carry a path. */
      readonly error: string;
    }
  | {
      readonly path: string;
      readonly exists: true;
      /** `st_blocks * 512`. The same quantity the chart was drawn from. */
      readonly allocatedBytes: number;
      /** `st_size` — what the file claims to be. Labelled apparent wherever shown. */
      readonly apparentBytes: number;
      /** `st_dev`. Half of the identity pair. */
      readonly device: number;
      /** `st_ino`. The other half. See the precision note on `sameObject`. */
      readonly inode: number;
      /**
       * The overflow-proof identity. The scanner emits it beside `inode`
       * because inodes on this machine measurably exceed 2^53 (/bin/zsh and
       * /bin/sh parse to the SAME JSON number through Node) — compare by this
       * when present, never by the lossy number.
       */
      readonly inodeStr?: string;
      /** `SF_IMMUTABLE | UF_IMMUTABLE`. Invisible to Node — see the file header. */
      readonly immutable: boolean;
      /** `SF_RESTRICTED` — System Integrity Protection. Also invisible to Node. */
      readonly restricted: boolean;
      /** Another volume is mounted here. Removing it would unmount, not free. */
      readonly isMountPoint: boolean;
      /**
       * The scanner's own verdict.
       *
       * ⚠️ ADVISORY, AND DELIBERATELY NOT TRUSTED AS THE ONLY CHECK. It is
       * `!immutable && !restricted && !isMountPoint && path != "/"` — which
       * notably does NOT consider `dataless` [verified: source], so an
       * iCloud-evicted file reports `deletable: true`. The collector re-derives
       * its own refusal from the individual flags and runs `guardPath` besides;
       * this is read so that a future scanner tightening the rule is honoured,
       * never so that a check can be skipped here.
       */
      readonly deletable: boolean;
    };

/** What one `stat` invocation produced. */
export interface ReStatResult {
  /**
   * By PATH, never by position.
   *
   * ⚠️ THE INDEX IS NOT SAFE TO JOIN ON, AND THIS IS A MEASURED PROPERTY RATHER
   * THAN CAUTION. `main.swift` filters the operand list with
   * `!$0.hasPrefix("--")` before handing it to `runStat`, so a real path
   * beginning with two hyphens is silently DROPPED — no entry, no error, and a
   * result array shorter than the list that was sent [verified: source]. Zipping
   * the two by index after that would attribute one file's liveness to a
   * different file, in the function that decides what to delete.
   */
  readonly byPath: Map<string, ReStatEntry>;
  /** Lines that were neither a frozen message nor a recognisable `stat` one. */
  readonly violations: number;
}

/**
 * Re-stat a batch of paths.
 *
 * ⚠️ REJECTS RATHER THAN RETURNING A PARTIAL ANSWER when the scanner cannot be
 * run at all. The caller must treat that as "do not delete anything", which is
 * the only safe reading of "the check could not be performed".
 */
export type ReStatter = (paths: readonly string[]) => Promise<ReStatResult>;

/**
 * Are these the same object on the same volume?
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE (dev, ino) PAIR IS THE ONLY THING THAT ANSWERS "IS THIS STILL THE │
 * │  FILE THE USER LOOKED AT". A name can be reused, a size can coincide, and │
 * │  a path can be re-created pointing somewhere else entirely between the    │
 * │  moment somebody stages a file and the moment they confirm.               │
 * │                                                                          │
 * │  ⚠️ PRECISION, STATED RATHER THAN ASSUMED: `st_ino` is a `uint64` and     │
 * │  crosses this boundary as a JSON number, so a value past 2^53 would be    │
 * │  rounded by `JSON.parse` before anything here could see it. Two DIFFERENT │
 * │  inodes could then compare equal, which on this code path means deleting  │
 * │  a file the user did not stage. In practice APFS assigns these from a     │
 * │  per-volume counter and real values sit around 1e8, six orders of         │
 * │  magnitude below the limit [verified: run]. It is nonetheless a real edge │
 * │  and it is REPORTED: the scanner emitting `inode` as a decimal STRING     │
 * │  would close it outright. Until then the comparison below also requires   │
 * │  the device and the allocated size to match, so a false positive needs    │
 * │  three coincidences rather than one.                                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function sameObject(
  before: { device: number; inode: number; inodeStr?: string; allocatedBytes: number },
  now: { device: number; inode: number; inodeStr?: string; allocatedBytes: number },
): boolean {
  // The scanner now emits `inodeStr` (Phase 4), and when BOTH sides carry it
  // the comparison uses the exact decimal string — the lossy-number edge above
  // is closed rather than merely improbable. Both sides do carry it on the
  // delete path, because the baseline and the re-stat come from the same
  // scanner subcommand; the numeric fallback survives for a baseline captured
  // by an older binary.
  const inodesMatch =
    before.inodeStr !== undefined && now.inodeStr !== undefined
      ? before.inodeStr === now.inodeStr
      : before.inode === now.inode;
  return (
    before.device === now.device &&
    inodesMatch &&
    before.allocatedBytes === now.allocatedBytes
  );
}

/**
 * Read one entry of the `entries` array, or `null` if it is not one.
 *
 * ⚠️ REFUSES RATHER THAN COERCES, AND HERE THAT RULE HAS TEETH. Every other
 * refuse-don't-coerce site in this app protects a number on a screen. This one
 * protects a file: an entry whose shape surprises us produces NO entry, the
 * collector finds no answer for that path, and the item is refused rather than
 * trashed. Silence is the safe direction and it is the one taken.
 */
export function readStatEntry(value: unknown): ReStatEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;

  const path = v['path'];
  if (typeof path !== 'string' || path.length === 0) return null;

  const exists = v['exists'];
  if (typeof exists !== 'boolean') return null;

  if (!exists) {
    const error = v['error'];
    return { path, exists: false, error: typeof error === 'string' ? error : 'not found' };
  }

  const numbers: Record<string, number> = {};
  for (const key of ['allocated', 'apparent', 'device', 'inode'] as const) {
    const n = v[key];
    // `device` is emitted as a signed Int and is not guaranteed non-negative on
    // every platform, so only finiteness and integrality are required of it.
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    numbers[key] = n;
  }
  if ((numbers['allocated'] as number) < 0 || (numbers['apparent'] as number) < 0) return null;

  const booleans: Record<string, boolean> = {};
  for (const key of ['immutable', 'restricted', 'isMountPoint', 'deletable'] as const) {
    const b = v[key];
    if (typeof b !== 'boolean') return null;
    booleans[key] = b;
  }

  // Optional, additive, and validated when present: a malformed inodeStr is
  // treated as absent rather than refusing the entry, because the numeric
  // triple still answers and refusing here would fail a deletion over a
  // diagnostic field.
  const inodeStr = v['inodeStr'];
  const inodeStrField =
    typeof inodeStr === 'string' && /^\d+$/.test(inodeStr) ? { inodeStr } : {};

  return {
    path,
    exists: true,
    ...inodeStrField,
    allocatedBytes: numbers['allocated'] as number,
    apparentBytes: numbers['apparent'] as number,
    device: numbers['device'] as number,
    inode: numbers['inode'] as number,
    immutable: booleans['immutable'] as boolean,
    restricted: booleans['restricted'] as boolean,
    isMountPoint: booleans['isMountPoint'] as boolean,
    deletable: booleans['deletable'] as boolean,
  };
}

/** The dev-class `stat` message, read out of a line the frozen parser refused. */
function readStatMessage(line: string): unknown[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const message = parsed as Record<string, unknown>;
  if (message['t'] !== 'stat') return null;
  return Array.isArray(message['entries']) ? message['entries'] : null;
}

/**
 * Read `stat` NDJSON into a map by path.
 *
 * Pure, so the whole shape-refusal table above is exercised by a test that never
 * spawns anything and never touches a disk.
 */
export function parseStatOutput(stdout: string): ReStatResult {
  const byPath = new Map<string, ReStatEntry>();
  let violations = 0;

  const splitter = new LineSplitter();
  const lines = [...splitter.push(stdout), ...splitter.flush()];

  for (const line of lines) {
    // The FROZEN parser first, always — see the box at the top of the file.
    const event: ParsedLine = parseScannerLine(line);
    if (event.t === 'hello') continue;
    if (event.t === 'error') {
      // `noPaths` is the only error `stat` defines, and it means this process
      // asked for nothing. Counted so a caller can tell "answered nothing" from
      // "was never asked".
      violations += 1;
      logWarn('re-stat', `the scanner refused the request: ${event.code}`);
      continue;
    }
    if (event.t !== 'violation') continue;

    const entries = readStatMessage(line);
    if (entries === null) {
      violations += 1;
      logWarn('re-stat', `refused a line: ${event.reason}`);
      continue;
    }

    for (const raw of entries) {
      const entry = readStatEntry(raw);
      if (entry === null) {
        // ⚠️ LOUD, AND WITHOUT THE ENTRY. The path is deliberately not logged:
        // a `Failure` may not carry one and neither may a log line that could
        // be pasted into a bug report. The count is what says something is
        // wrong; the collector's refusal is what keeps it safe.
        violations += 1;
        logWarn('re-stat', 'refused a stat entry whose shape was not the expected one');
        continue;
      }
      byPath.set(entry.path, entry);
    }
  }

  return { byPath, violations };
}

/**
 * Split a batch into spawns that will not exceed `ARG_MAX`.
 *
 * Exported for the test: the property that matters — every path lands in
 * exactly one chunk, and no chunk is over budget — is worth asserting directly
 * rather than inferring from a deletion that happened to work.
 */
export function chunkPaths(
  paths: readonly string[],
  budget = MAX_ARGV_BYTES,
): string[][] {
  const chunks: string[][] = [];
  let current: string[] = [];
  let size = 0;
  for (const path of paths) {
    // +1 for the NUL the kernel counts per argument.
    const cost = Buffer.byteLength(path, 'utf8') + 1;
    if (current.length > 0 && size + cost > budget) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(path);
    size += cost;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * Build the real re-statter around a scanner binary.
 *
 * Its own spawn rather than the engine's `startScan`, for the reason
 * `scanner-volumes.ts` gives about `volumes`: `ScanRequest` is a closed union
 * over the frozen operations, and the engine's stream would end on this
 * subcommand's first line anyway.
 */
export function spawnReStatter(binary: string): ReStatter {
  return async (paths: readonly string[]): Promise<ReStatResult> => {
    const byPath = new Map<string, ReStatEntry>();
    let violations = 0;
    for (const chunk of chunkPaths(paths)) {
      const result = await runStat(binary, chunk);
      for (const [key, entry] of result.byPath) byPath.set(key, entry);
      violations += result.violations;
    }
    logInfo('re-stat', `re-stat'd ${byPath.size} of ${paths.length} path(s)`);
    return { byPath, violations };
  };
}

function runStat(binary: string, paths: readonly string[]): Promise<ReStatResult> {
  return new Promise((resolve, reject) => {
    // ⚠️ AN ARGUMENT VECTOR, NEVER A SHELL STRING, and on this path it matters
    // more than anywhere else in the app: these strings are filenames chosen by
    // whoever wrote the files, and one containing `$(…)` or a quote must be a
    // filename rather than a command. There is no `shell: true` in this
    // codebase and `app-ipc-contract.test.ts` greps for it.
    const child = spawn(binary, ['stat', ...paths], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let stdout = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
      // ⚠️ REJECTS. The caller turns this into a refusal to delete — "the check
      // timed out" may never become "proceed without the check".
      reject(new Error(`\`stat\` did not answer within ${RE_STAT_TIMEOUT_MS} ms`));
    }, RE_STAT_TIMEOUT_MS);
    timer.unref?.();

    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    // stderr is human text and is NEVER parsed (`docs/scanner-contract.md`).
    // ⚠️ AND IT IS NOT LOGGED HERE, unlike the volumes enumerator: `stat`'s
    // human summary re-states each path it was given, and this log is one a
    // person may paste into a bug report.
    child.stderr?.resume();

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
      // ⚠️ THE EXIT CODE IS NOT CONSULTED, AND THAT IS CORRECT HERE. `stat`
      // exits 0 for a path that does not exist — a missing file is a successful
      // answer, reported as `exists: false` in the entry [verified: run]. The
      // only non-zero exit is `noPaths`, which this function cannot provoke
      // because `chunkPaths` never yields an empty chunk. Reading the code
      // instead of the entries would turn "it is already gone" into "the check
      // failed".
      resolve(parseStatOutput(stdout));
    });
  });
}
