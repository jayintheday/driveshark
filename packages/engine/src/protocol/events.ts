/**
 * protocol/events.ts — one NDJSON line in, one typed event out.
 *
 * ⚠️ A PARSER THAT SKIPS GARBAGE IS A PARSER THAT WILL ONE DAY SKIP A REAL
 * MESSAGE. That sentence is `docs/scanner-contract.md`'s, and it is the entire
 * design of this file. Every subprocess protocol eventually meets a stray
 * `print`, a Swift runtime warning or a dyld message arriving mid-stream, and
 * the tempting fix is to ignore lines that do not parse. This one turns them
 * into a `violation` EVENT: still a value, still typed, still counted, and
 * impossible to lose track of.
 *
 * ⚠️ IT NEVER THROWS. It is fed by a child process, which means its input is
 * adversarial by construction — a thrown error here lands on whatever happened
 * to be on the stack when a pipe delivered a chunk.
 *
 * ⚠️ IT REFUSES RATHER THAN COERCES. A `progress` line whose `bytes` arrived as
 * a string is a violation, not a `Number(...)` away from being fine. Every
 * number in this protocol ends up on a chart.
 */

import { MAX_LINE_BYTES, PROTOCOL_VERSION } from '../wire/constants.js';

export interface HelloEvent {
  readonly t: 'hello';
  readonly v: number;
  readonly protocolVersion: number;
  /** The absolute path of the executable actually running — the packaging-regression detector. */
  readonly binary: string;
  readonly pid: number;
  readonly capabilities: {
    /** `VOL_CAP_FMT_CLONE_MAPPING` for the target volume. Measured, never assumed. */
    readonly cloneMapping: boolean;
    /** Three states because "unknown" is honest; the scanner should not guess. */
    readonly fullDiskAccess: 'granted' | 'denied' | 'unknown';
  };
}

export interface VolumeEvent {
  readonly t: 'volume';
  readonly v: number;
  readonly root: string;
  readonly container: string;
  /** Capacity in use by VOLUMES, not any single volume's used figure. */
  readonly containerUsed: number;
  readonly free: number;
  readonly freePurgeable: number;
  /** `statfs` under-reports, and a silent fallback would poison the hidden-space arithmetic. */
  readonly source: 'diskutil' | 'statfs';
}

export interface ProgressEvent {
  readonly t: 'progress';
  readonly v: number;
  readonly entries: number;
  readonly dirs: number;
  readonly bytes: number;
  /** A first-class counter, not a warning: without Full Disk Access it explains the entire result. */
  readonly denied: number;
  readonly elapsedMs: number;
}

export interface TopEvent {
  readonly t: 'top';
  readonly v: number;
  readonly tops: ReadonlyArray<{ readonly name: string; readonly bytes: number }>;
}

export interface WarnEvent {
  readonly t: 'warn';
  readonly v: number;
  readonly code: string;
  /** Aggregated. A scan without Full Disk Access produces tens of thousands of EPERMs. */
  readonly count: number;
  /** One representative, so the warning is actionable. */
  readonly sample: string;
}

export interface DoneEvent {
  readonly t: 'done';
  readonly v: number;
  readonly snapshot: string;
  readonly nodeCount: number;
  readonly attributedBytes: number;
  readonly hiddenBytes: number;
  readonly peakRssBytes: number;
  /** Separated from `serializeMs` because they fail for different reasons and are fixed by different work. */
  readonly walkMs: number;
  readonly serializeMs: number;
}

/**
 * The last line after a SIGTERM; the process then exits 130.
 *
 * Payload frozen by orchestrator ruling at the end of Phase 1. `entries`
 * carries how far the walk got, which is what makes a cancellation reportable
 * rather than merely acknowledged.
 */
export interface CancelledEvent {
  readonly t: 'cancelled';
  readonly v: number;
  readonly entries: number;
  readonly elapsedMs: number;
}

export interface ErrorEvent {
  readonly t: 'error';
  readonly v: number;
  readonly code: string;
  readonly message: string;
}

/** A line that is not a message. Never silently dropped. */
export interface ViolationEvent {
  readonly t: 'violation';
  /** The offending line, truncated for the log. */
  readonly line: string;
  /**
   * Why it was refused.
   *
   * Not in the brief's sketch of this shape, and added because a violation
   * without a reason turns "the scanner said something wrong" into an
   * investigation. Purely additive — nothing branches on it.
   */
  readonly reason: string;
}

export type ScannerEvent =
  | HelloEvent
  | VolumeEvent
  | ProgressEvent
  | TopEvent
  | WarnEvent
  | DoneEvent
  | CancelledEvent
  | ErrorEvent;

export type ParsedLine = ScannerEvent | ViolationEvent;

/** How much of an offending line is kept. Long enough to identify it, short enough not to be the log. */
const VIOLATION_EXCERPT = 512;

/**
 * The guard is in BYTES, and a JavaScript string is measured in UTF-16 units.
 *
 * ⚠️ THE TWO ARE NOT THE SAME NUMBER, AND THE GAP RUNS THE WRONG WAY. The
 * streams are decoded before splitting, so a line of 600,000 accented
 * characters is 600,000 units and 1.2 MB — comfortably inside a `.length`
 * check against 1 MiB, and comfortably outside the frozen limit. Worst case,
 * four bytes per unit, a `.length` guard admits four times what the contract
 * fixes.
 *
 * Measuring every line exactly would walk every line twice, on a path that
 * runs at 10 Hz for the whole of a scan. So: below a quarter of the limit a
 * string CANNOT exceed it (four bytes per unit is the ceiling), which settles
 * the overwhelming majority of lines with an integer compare. Only near the
 * boundary is the exact count paid for.
 */
function byteLengthOf(line: string): number {
  if (line.length <= MAX_LINE_BYTES / 4) return line.length;
  return Buffer.byteLength(line, 'utf8');
}

function violation(line: string, reason: string): ViolationEvent {
  return {
    t: 'violation',
    line: line.length > VIOLATION_EXCERPT ? `${line.slice(0, VIOLATION_EXCERPT)}…` : line,
    reason,
  };
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Parse one line of the scanner's stdout.
 *
 * The 1 MiB guard is here as well as in the line splitter. The splitter's copy
 * is what stops the parent buffering an unbounded line; this one is what stops
 * a caller that assembled a line some other way from getting past it.
 */
export function parseScannerLine(line: string): ParsedLine {
  const bytes = byteLengthOf(line);
  if (bytes > MAX_LINE_BYTES) {
    return violation(line, `line is ${bytes} bytes, past the ${MAX_LINE_BYTES}-byte maximum`);
  }
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    // stdout is strict NDJSON: no blank lines, no banner, no pretty-printing.
    return violation(line, 'blank line on a stream that permits none');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return violation(line, 'not JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return violation(line, 'JSON, but not an object');
  }

  const m = parsed as Record<string, unknown>;
  const v = m['v'];
  if (!isFiniteNumber(v)) return violation(line, 'no protocol version `v`');

  const t = m['t'];
  if (typeof t !== 'string') return violation(line, 'no message type `t`');

  // ⚠️ `hello` IS EXEMPT FROM THE `v` CHECK, AND THAT EXEMPTION IS THE WHOLE
  // POINT OF `hello`.
  //
  // Every line carries `v`, so a scanner speaking protocol 2 sends
  // `{"v":2,"t":"hello","protocolVersion":2,…}`. Refusing on `v` FIRST turned
  // that into a generic "not JSON I understand" violation and threw the version
  // number away — which made the refusal path unreachable for the only case it
  // exists to handle. `hello` is called the highest-value message in the
  // protocol precisely because it is the packaging-regression detector: it says
  // a stale scanner shipped in the first few milliseconds, instead of the
  // symptom arriving an hour later as wrong numbers on a chart.
  //
  // So a `hello` is parsed whatever its `v`, and `startScan` refuses on
  // `protocolVersion` with the real number in hand. Every subsequent line from
  // that scanner is still a violation, which is correct — we have learned the
  // version, refused, and are terminating.
  if (t === 'hello') return parseHello(line, m, v);

  if (v !== PROTOCOL_VERSION) return violation(line, `protocol version ${v}, and this build speaks ${PROTOCOL_VERSION}`);

  switch (t) {
    case 'volume':
      return parseVolume(line, m, v);
    case 'progress':
      return parseProgress(line, m, v);
    case 'top':
      return parseTop(line, m, v);
    case 'warn':
      return parseWarn(line, m, v);
    case 'done':
      return parseDone(line, m, v);
    case 'cancelled':
      return parseCancelled(line, m, v);
    case 'error':
      return parseError(line, m, v);
    default:
      return violation(line, `unknown message type "${t}"`);
  }
}

function parseHello(line: string, m: Record<string, unknown>, v: number): ParsedLine {
  const protocolVersion = m['protocolVersion'];
  if (!isFiniteNumber(protocolVersion)) return violation(line, 'hello without a numeric protocolVersion');
  if (typeof m['binary'] !== 'string') return violation(line, 'hello without a binary path');
  if (!isFiniteNumber(m['pid'])) return violation(line, 'hello without a numeric pid');
  const caps = m['capabilities'];
  if (typeof caps !== 'object' || caps === null) return violation(line, 'hello without capabilities');
  const c = caps as Record<string, unknown>;
  if (typeof c['cloneMapping'] !== 'boolean') return violation(line, 'hello without capabilities.cloneMapping');
  const fda = c['fullDiskAccess'];
  if (fda !== 'granted' && fda !== 'denied' && fda !== 'unknown') {
    return violation(line, 'hello without a valid capabilities.fullDiskAccess');
  }
  return {
    t: 'hello',
    v,
    protocolVersion,
    binary: m['binary'],
    pid: m['pid'],
    capabilities: { cloneMapping: c['cloneMapping'], fullDiskAccess: fda },
  };
}

function parseVolume(line: string, m: Record<string, unknown>, v: number): ParsedLine {
  for (const key of ['root', 'container'] as const) {
    if (typeof m[key] !== 'string') return violation(line, `volume without a string ${key}`);
  }
  for (const key of ['containerUsed', 'free', 'freePurgeable'] as const) {
    if (!isFiniteNumber(m[key])) return violation(line, `volume without a numeric ${key}`);
  }
  const source = m['source'];
  if (source !== 'diskutil' && source !== 'statfs') return violation(line, 'volume without a known source');
  return {
    t: 'volume',
    v,
    root: m['root'] as string,
    container: m['container'] as string,
    containerUsed: m['containerUsed'] as number,
    free: m['free'] as number,
    freePurgeable: m['freePurgeable'] as number,
    source,
  };
}

function parseProgress(line: string, m: Record<string, unknown>, v: number): ParsedLine {
  for (const key of ['entries', 'dirs', 'bytes', 'denied', 'elapsedMs'] as const) {
    if (!isFiniteNumber(m[key])) return violation(line, `progress without a numeric ${key}`);
  }
  return {
    t: 'progress',
    v,
    entries: m['entries'] as number,
    dirs: m['dirs'] as number,
    bytes: m['bytes'] as number,
    denied: m['denied'] as number,
    elapsedMs: m['elapsedMs'] as number,
  };
}

function parseTop(line: string, m: Record<string, unknown>, v: number): ParsedLine {
  const tops = m['tops'];
  if (!Array.isArray(tops)) return violation(line, 'top without a tops array');
  const out: Array<{ name: string; bytes: number }> = [];
  for (const entry of tops) {
    if (typeof entry !== 'object' || entry === null) return violation(line, 'top with a non-object entry');
    const e = entry as Record<string, unknown>;
    if (typeof e['name'] !== 'string' || !isFiniteNumber(e['bytes'])) {
      return violation(line, 'top with an entry missing name or bytes');
    }
    out.push({ name: e['name'], bytes: e['bytes'] });
  }
  return { t: 'top', v, tops: out };
}

function parseWarn(line: string, m: Record<string, unknown>, v: number): ParsedLine {
  if (typeof m['code'] !== 'string') return violation(line, 'warn without a string code');
  if (!isFiniteNumber(m['count'])) return violation(line, 'warn without a numeric count');
  if (typeof m['sample'] !== 'string') return violation(line, 'warn without a string sample');
  return { t: 'warn', v, code: m['code'], count: m['count'], sample: m['sample'] };
}

function parseDone(line: string, m: Record<string, unknown>, v: number): ParsedLine {
  if (typeof m['snapshot'] !== 'string') return violation(line, 'done without a snapshot path');
  for (const key of ['nodeCount', 'attributedBytes', 'hiddenBytes', 'peakRssBytes', 'walkMs', 'serializeMs'] as const) {
    if (!isFiniteNumber(m[key])) return violation(line, `done without a numeric ${key}`);
  }
  return {
    t: 'done',
    v,
    snapshot: m['snapshot'],
    nodeCount: m['nodeCount'] as number,
    attributedBytes: m['attributedBytes'] as number,
    hiddenBytes: m['hiddenBytes'] as number,
    peakRssBytes: m['peakRssBytes'] as number,
    walkMs: m['walkMs'] as number,
    serializeMs: m['serializeMs'] as number,
  };
}

function parseCancelled(line: string, m: Record<string, unknown>, v: number): ParsedLine {
  for (const key of ['entries', 'elapsedMs'] as const) {
    if (!isFiniteNumber(m[key])) return violation(line, `cancelled without a numeric ${key}`);
  }
  return { t: 'cancelled', v, entries: m['entries'] as number, elapsedMs: m['elapsedMs'] as number };
}

function parseError(line: string, m: Record<string, unknown>, v: number): ParsedLine {
  if (typeof m['code'] !== 'string') return violation(line, 'error without a stable code');
  if (typeof m['message'] !== 'string') return violation(line, 'error without a human message');
  return { t: 'error', v, code: m['code'], message: m['message'] };
}

/**
 * Split a stream of chunks into lines, refusing at 1 MiB.
 *
 * Stateful on purpose — a line split across two pipe chunks must not be
 * reported as two lines — and bounded on purpose: an unbounded line buffer fed
 * by a child process is a way to run the parent out of memory.
 */
export class LineSplitter {
  #pending = '';
  #overlong = false;

  /** Feed a chunk; get back whatever complete lines it finished. */
  push(chunk: string): string[] {
    const lines: string[] = [];
    let rest = this.#pending + chunk;
    for (;;) {
      const at = rest.indexOf('\n');
      if (at === -1) break;
      const line = rest.slice(0, at);
      rest = rest.slice(at + 1);
      if (this.#overlong) {
        // The tail of a line we already refused. Drop it and resynchronise on
        // the newline rather than emitting a fragment that would parse as
        // something else entirely.
        this.#overlong = false;
        continue;
      }
      lines.push(line.endsWith('\r') ? line.slice(0, -1) : line);
    }
    if (byteLengthOf(rest) > MAX_LINE_BYTES) {
      // Refuse now, while the buffer is only just over the limit, rather than
      // growing it until the process dies. The overlong text is emitted as a
      // line so `parseScannerLine` reports it with the length as the reason;
      // `#overlong` then swallows the remainder up to the next newline, because
      // a fragment of a refused line could parse as something else entirely.
      lines.push(rest);
      this.#overlong = true;
      rest = '';
    }
    this.#pending = rest;
    return lines;
  }

  /** Whatever arrived without a terminating newline, at end of stream. */
  flush(): string[] {
    const rest = this.#pending;
    this.#pending = '';
    if (this.#overlong || rest.length === 0) {
      this.#overlong = false;
      return [];
    }
    return [rest];
  }
}
