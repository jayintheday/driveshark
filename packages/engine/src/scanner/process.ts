/**
 * scanner/process.ts — spawn `driveshark-scan`, read its NDJSON, and never let
 * it outlive us.
 *
 * The shape is ported from BooksyBear's `packages/backend/src/process/
 * supervised-child.ts`, which was itself ported from Cast Gorilla's ffmpeg
 * process module. What carries over, because each one was paid for:
 *
 *   · `'close'`, not `'exit'`, so stdio has drained before we decide anything
 *   · a `cancelled` flag, so a kill we asked for is never reported as a crash
 *   · an exit promise that NEVER REJECTS — a child dying is a state, and an
 *     unhandled rejection from a background process takes down whatever is
 *     unlucky enough to be on the stack
 *   · the pid registry in `./pids.ts`, shared and never duplicated
 *
 * ⚠️ WHAT DOES NOT CARRY OVER: THE MERGED STDIO. BooksyBear merges stdout and
 * stderr into one ring buffer, and it is right to, because calibre's tools
 * write errors to STDOUT — so the exit code is the only success signal there
 * and a caller reading only stderr sees a silent success. DriveShark's contract
 * is the opposite by construction: **stdout is strict NDJSON and stderr is
 * human text that is never parsed and never merged into stdout**. Merging here
 * would put a Swift runtime warning in the middle of the message stream, which
 * is the exact failure the strictness exists to prevent. The two streams stay
 * separate: stdout goes to the parser, stderr goes to a ring buffer for the
 * failure message and nowhere else.
 *
 * ⚠️ ONE SHOT, THEN EXIT. There is no resident scanner, no daemon, no socket,
 * no health poll, no restart policy. A scan has a beginning and an end and
 * nothing to keep warm between them; every invocation crashes independently and
 * cannot leak state into the next one.
 */

import { spawn as nodeSpawn, type ChildProcess } from 'node:child_process';

import { PROTOCOL_VERSION } from '../wire/constants.js';
import {
  LineSplitter,
  parseScannerLine,
  type DoneEvent,
  type ErrorEvent,
  type ParsedLine,
  type ViolationEvent,
} from '../protocol/events.js';
import { trackPid, untrackPid } from './pids.js';

/** What to ask the scanner to do. One subcommand each, per the contract's table. */
export type ScanRequest =
  /** `driveshark-scan scan <path>` */
  | { readonly kind: 'scan'; readonly path: string; readonly compact?: boolean }
  /** `driveshark-scan scan --root <path>` */
  | { readonly kind: 'rescan'; readonly root: string; readonly compact?: boolean }
  /** `driveshark-scan stat <paths…>` — the re-stat immediately before a deletion. */
  | { readonly kind: 'stat'; readonly paths: readonly string[] };

/**
 * The argv for a request. Pure, exported, and tested without spawning
 * anything — the spellings `scan --root <path>` and `stat <paths…>` are the
 * frozen ones and this is where they are asserted.
 */
export function scannerArgs(req: ScanRequest): string[] {
  switch (req.kind) {
    case 'scan':
      return req.compact === true ? ['scan', '--compact', req.path] : ['scan', req.path];
    case 'rescan':
      return req.compact === true ? ['scan', '--compact', '--root', req.root] : ['scan', '--root', req.root];
    case 'stat':
      return ['stat', ...req.paths];
  }
}

export interface StartScanDeps {
  /** Absolute path from `resolveScannerBinary`. Never a bare name — there is no $PATH fallback. */
  readonly binary: string;
  /**
   * ⚠️ REQUIRED, WITH NO DEFAULT. The caller must decide what environment a
   * child inherits; a default here would silently hand it the ambient one.
   */
  readonly env: NodeJS.ProcessEnv;
  readonly cwd?: string;
  /** Injected so a test can drive a fake child. Defaults to `node:child_process`'s. */
  readonly spawn?: typeof nodeSpawn;
  /** Every complete line of stderr, in order. Human text — log it, never parse it. */
  readonly onStderr?: (line: string) => void;
  /** Grace between SIGTERM and SIGKILL on cancel. */
  readonly stopGraceMs?: number;
  /**
   * End the scan on the first protocol violation.
   *
   * ⚠️ DEFAULTS TO TRUE, and the reason is the contract's: "a parser that skips
   * garbage is a parser that will one day skip a real message". A stray `print`
   * or a dyld message on stdout means the stream is no longer the stream the
   * contract describes, and carrying on would mean trusting whatever came
   * after it. Reported as an ambiguity: the contract is emphatic that the
   * reader "refuses", and slightly less clear about whether refusing means the
   * PARSER declines the line or the SCAN ends. This implements the strong
   * reading, behind a flag, so the weak one is one argument away.
   */
  readonly abortOnViolation?: boolean;
}

/** Lines of stderr kept for the failure message. */
const DEFAULT_STDERR_RING = 60;
const DEFAULT_STOP_GRACE_MS = 5_000;

/** Why a scan ended, beyond the exit code. */
export interface ScanOutcome {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
  /** True when WE ended it — a cancel, or a refusal. Never a crash. */
  readonly cancelled: boolean;
  /** The `done` line, if the scan produced one. */
  readonly done: DoneEvent | undefined;
  /** The `error` line, if the scanner reported one it could not continue past. */
  readonly error: ErrorEvent | undefined;
  /** The violation that ended the scan, if one did. */
  readonly violation: ViolationEvent | undefined;
  /** Set when the scanner announced a protocol version this build does not implement. */
  readonly refusedProtocolVersion: number | undefined;
  /**
   * Did a `hello` arrive at all?
   *
   * `false` after a clean exit means the binary that ran is not a
   * `driveshark-scan` that speaks this protocol — the packaging regression the
   * `hello` line exists to catch, showing up as an absence rather than a
   * mismatch.
   */
  readonly sawHello: boolean;
  readonly violationCount: number;
  /** The tail of stderr. For a failure message; never parsed. */
  readonly stderr: string;
}

export interface RunningScan {
  /** Every parsed line, in order, including violations. */
  readonly events: AsyncIterable<ParsedLine>;
  /** Resolves when the child has closed. NEVER REJECTS. */
  readonly done: Promise<ScanOutcome>;
  /** SIGTERM, grace, SIGKILL. Idempotent, and safe when nothing is running. */
  cancel(): Promise<void>;
  readonly pid: number | undefined;
}

/**
 * A queue an async iterator drains.
 *
 * Unbounded on purpose: the alternative is dropping messages, and the producer
 * is throttled to 10 Hz by the contract. If a consumer is slower than that it
 * is a consumer bug, and a dropped `done` line would present as a scan that
 * never finished.
 */
class EventQueue<T> implements AsyncIterable<T> {
  readonly #items: T[] = [];
  readonly #waiting: Array<(result: IteratorResult<T>) => void> = [];
  #ended = false;

  push(item: T): void {
    if (this.#ended) return;
    const waiter = this.#waiting.shift();
    if (waiter !== undefined) {
      waiter({ value: item, done: false });
      return;
    }
    this.#items.push(item);
  }

  end(): void {
    if (this.#ended) return;
    this.#ended = true;
    while (this.#waiting.length > 0) {
      this.#waiting.shift()?.({ value: undefined, done: true });
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: async (): Promise<IteratorResult<T>> => {
        const item = this.#items.shift();
        if (item !== undefined) return { value: item, done: false };
        if (this.#ended) return { value: undefined, done: true };
        return new Promise<IteratorResult<T>>((resolve) => this.#waiting.push(resolve));
      },
    };
  }
}

/**
 * Spawn a scan.
 *
 * Returns immediately. `events` yields until the child closes; `done` resolves
 * once, with everything worth knowing about how it ended.
 */
export function startScan(req: ScanRequest, deps: StartScanDeps): RunningScan {
  const spawnFn = deps.spawn ?? nodeSpawn;
  const abortOnViolation = deps.abortOnViolation !== false;
  const queue = new EventQueue<ParsedLine>();

  const child: ChildProcess = spawnFn(deps.binary, scannerArgs(req), {
    // Same process group as us, so a group-wide signal reaches it too.
    detached: false,
    // stdin ignored: the scanner reads nothing. A child that reads to EOF would
    // hang on a pipe nobody closes, and there is no reason to open one.
    stdio: ['ignore', 'pipe', 'pipe'],
    env: deps.env,
    ...(deps.cwd === undefined ? {} : { cwd: deps.cwd }),
  });

  trackPid(child.pid);

  let cancelled = false;
  let doneEvent: DoneEvent | undefined;
  let errorEvent: ErrorEvent | undefined;
  let violationEvent: ViolationEvent | undefined;
  let refusedProtocolVersion: number | undefined;
  let violationCount = 0;
  let sawHello = false;

  const stderrRing: string[] = [];
  const stdoutSplitter = new LineSplitter();
  const stderrSplitter = new LineSplitter();

  const stop = (): void => {
    cancelled = true;
    try {
      child.kill('SIGTERM');
    } catch {
      /* already gone */
    }
  };

  const handleLine = (raw: string): void => {
    const event = parseScannerLine(raw);
    if (event.t === 'violation') {
      violationCount += 1;
      if (violationEvent === undefined) violationEvent = event;
      queue.push(event);
      if (abortOnViolation) stop();
      return;
    }

    if (event.t === 'hello') {
      sawHello = true;
      if (event.protocolVersion !== PROTOCOL_VERSION) {
        // Refuse and end the scan rather than proceeding on a protocol we do
        // not implement. This is the packaging-regression detector firing: it
        // says so in the first few milliseconds instead of the symptom arriving
        // an hour later as wrong numbers on a chart.
        refusedProtocolVersion = event.protocolVersion;
        queue.push(event);
        stop();
        return;
      }
    } else if (event.t === 'done') {
      doneEvent = event;
    } else if (event.t === 'error') {
      errorEvent = event;
    }

    queue.push(event);
  };

  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (chunk: string) => {
    for (const line of stdoutSplitter.push(chunk)) handleLine(line);
  });

  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', (chunk: string) => {
    for (const line of stderrSplitter.push(chunk)) {
      const trimmed = line.replace(/\s+$/, '');
      if (trimmed.length === 0) continue;
      stderrRing.push(trimmed);
      while (stderrRing.length > DEFAULT_STDERR_RING) stderrRing.shift();
      deps.onStderr?.(trimmed);
    }
  });

  const done = new Promise<ScanOutcome>((resolve) => {
    const settle = (code: number | null, signal: NodeJS.Signals | null): void => {
      for (const line of stdoutSplitter.flush()) handleLine(line);
      for (const line of stderrSplitter.flush()) {
        const trimmed = line.replace(/\s+$/, '');
        if (trimmed.length > 0) {
          stderrRing.push(trimmed);
          deps.onStderr?.(trimmed);
        }
      }
      // Untrack ONLY here — on confirmed exit. Untracking in `cancel()` is what
      // orphaned a child on roughly one SIGHUP in three; see ./pids.ts.
      untrackPid(child.pid);
      queue.end();
      resolve({
        code,
        signal,
        cancelled,
        done: doneEvent,
        error: errorEvent,
        violation: violationEvent,
        refusedProtocolVersion,
        sawHello,
        violationCount,
        stderr: stderrRing.join('\n'),
      });
    };
    // `'close'`, not `'exit'`: stdio has drained by then, so a `done` line
    // written just before exit is not lost to a race with the exit event.
    child.on('close', settle);
    // Never rejects. A spawn that failed is an outcome with a null code, and a
    // rejection here would surface on whatever stack the failure happened to
    // land on.
    child.on('error', () => settle(null, null));
  });

  return {
    events: queue,
    done,
    pid: child.pid,
    cancel: async (): Promise<void> => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      stop();
      const grace = deps.stopGraceMs ?? DEFAULT_STOP_GRACE_MS;
      const timeout = new Promise<'timeout'>((resolve) => {
        const timer = setTimeout(() => resolve('timeout'), grace);
        // Do not hold the event loop open for the grace period if the child is
        // already gone.
        timer.unref?.();
      });
      const outcome = await Promise.race([done, timeout]);
      if (outcome === 'timeout') {
        try {
          child.kill('SIGKILL');
        } catch {
          /* already gone */
        }
        await done;
      }
    },
  };
}
