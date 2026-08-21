/**
 * jobs.ts — work that is not request/response.
 *
 * Two things in DriveShark take long enough to need a name, a progress state
 * and a cancel: walking a disk, and moving a collector full of files to the
 * Trash. Neither fits `Result<T>` — a scan is a minute of counters followed by
 * one summary, and a delete is N independent outcomes any of which can be
 * refused while the rest succeed. So they get a registry and a push channel.
 *
 * Ported from BooksyBear's `jobs.ts`, minus the per-item model. That is the one
 * deliberate simplification: BooksyBear's `JobItem[]` existed because a drop of
 * forty books produces forty rows a person reads individually, whereas a scan
 * has no items at all and a deletion's per-row state lives in the COLLECTOR,
 * which is a durable thing the user assembled rather than a transcript of one
 * run. Modelling the collector twice — once as staged rows, once as job items —
 * is how the two would drift, and the one the user is looking at would be the
 * stale one.
 *
 * ⚠️ ELECTRON-FREE AND NODE-FREE, like `handlers.ts` and `scan-service.ts`. The
 * push function is injected, so this unit-tests without a BrowserWindow.
 */

import type { Job, JobKind } from '../shared/ipc.js';

/**
 * How many finished jobs to keep.
 *
 * They are retained so `jobs:list` can replay them to a renderer that just
 * reloaded — which in dev is constantly. Running jobs are NEVER evicted.
 */
const MAX_RETAINED_JOBS = 20;

/**
 * The id prefix per job kind.
 *
 * ⚠️ A TOTAL RECORD, NOT A TERNARY. BooksyBear records what a ternary here cost:
 * it silently labelled every kind added after the first with the wrong prefix,
 * so the first job of a new kind was called `cv-3` in every log line and every
 * cancel. A `Record` keyed on `JobKind` makes the compiler demand a prefix the
 * next time a kind is added.
 *
 * ⚠️ THE PREFIX MUST STAY `[a-z]+`. `handlers.ts` gates incoming job ids on
 * `/^[a-z]+-\d+$/`, so a prefix with a digit or a dash in it would make every
 * cancel for that kind fail validation. `shared/icons.ts` pins the same shape
 * for scan ids, which are minted the same way.
 */
const JOB_ID_PREFIX: Record<JobKind, string> = {
  scan: 'scan',
  // `del`, not `rm`: it appears in log lines beside `scan-1`, and it is the one
  // job in this app that removes something from somebody's disk. It is worth
  // being unmistakable at a glance in a log somebody is reading precisely
  // because a file went missing.
  delete: 'del',
};

/**
/**
 * How a job's determinacy is decided.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ PER-JOB SINCE PHASE 2. THE `Record<JobKind, boolean>` THAT USED TO BE │
 * │  HERE WAS DELETED RATHER THAN OVERRIDDEN, AND THAT IS THE POINT.         │
 * │                                                                          │
 * │  Phase 1 argued that a scan can never have an honest fraction: the       │
 * │  denominator of a walk is the number of entries on the volume, which is  │
 * │  exactly what the walk is finding out. That was right about ENTRIES and  │
 * │  wrong about BYTES. A VOLUME scan's byte denominator is `containerUsed`, │
 * │  which the container reports before the walk starts — so the fraction is │
 * │  real from the first tick. A FOLDER scan has no such number and cannot   │
 * │  get one, because measuring the folder IS the walk.                      │
 * │                                                                          │
 * │  So determinacy is a property of THIS JOB, not of its kind. Keeping the  │
 * │  kind table beside a per-job override would have left a table that is    │
 * │  correct for one of the two scan shapes and consulted for both — a lie   │
 * │  the compiler would happily keep enforcing. One rule: a job is           │
 * │  determinate exactly when it was started with a positive denominator.    │
 * │                                                                          │
 * │  A DELETE supplies one in ITEMS (staged rows, known up front). A VOLUME  │
 * │  scan supplies one in BYTES and also publishes it as `bytesExpected`, so │
 * │  the UI can label the bar rather than only fill it.                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface JobStartOptions {
  /**
   * The denominator. Absent or `<= 0` means indeterminate — the UI shows motion
   * and a rate instead of a bar.
   *
   * ⚠️ THE UNIT IS THE KIND'S OWN: items for a delete, bytes for a volume scan.
   * It is never rendered, only divided into, so mixing units is invisible —
   * which is why `progress()` takes the numerator in the same unit and the two
   * call sites are the only places that know which it is.
   */
  denominator?: number;
  /**
   * Published on the job and on every progress tick when a scan's denominator
   * is a byte count. Absent for a delete, whose fraction is counted in items
   * and whose byte total is not a thing the UI shows.
   */
  bytesExpected?: number;
}

interface Entry {
  job: Job;
  controller: AbortController;
}

export class JobRegistry {
  #next = 1;
  readonly #entries = new Map<string, Entry>();
  /**
   * jobId → the denominator it was started with. `0` means indeterminate.
   *
   * Held beside the job rather than on it because it is main's arithmetic, not
   * the renderer's: the wire carries the finished FRACTION (and `bytesExpected`
   * where the UI can label it), never the raw numerator and denominator, so a
   * view cannot divide them differently from the way this file does.
   */
  readonly #denominators = new Map<string, number>();

  /**
   * @param push Called on every change. May throw (a destroyed window) without
   *   corrupting the registry — see `#publish`.
   * @param now Injected so a test can assert ordering without sleeping.
   */
  constructor(
    private readonly push: (job: Job) => void,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  /**
   * Register a new job and hand back the signal its work should honour.
   *
   * Ids are `scan-1` / `del-2` — a monotonic counter, not a uuid. There is no
   * security property here, and `jobs:cancel scan-1` in a log line is worth
   * more than thirty-six hex characters.
   *
   * @param opts The denominator, if this job has one. See `JobStartOptions`.
   */
  start(kind: JobKind, opts: JobStartOptions = {}): { job: Job; signal: AbortSignal } {
    const jobId = `${JOB_ID_PREFIX[kind]}-${this.#next++}`;
    const denominator = opts.denominator ?? 0;
    const determinate = denominator > 0 && Number.isFinite(denominator);
    const job: Job = {
      jobId,
      kind,
      startedAt: this.now(),
      state: 'running',
      progress: determinate ? 0 : null,
      // ⚠️ SPREAD RATHER THAN `bytesExpected: opts.bytesExpected`, because
      // `exactOptionalPropertyTypes` is on and the two are different types:
      // absent means "there is no honest denominator", and an explicit
      // `undefined` would be a key the renderer's `in` check still sees.
      ...(determinate && opts.bytesExpected !== undefined && opts.bytesExpected > 0
        ? { bytesExpected: opts.bytesExpected }
        : {}),
    };
    const controller = new AbortController();
    this.#denominators.set(jobId, determinate ? denominator : 0);
    this.#entries.set(jobId, { job, controller });
    this.#evict();
    this.#publish(job);
    return { job, signal: controller.signal };
  }

  /**
   * Report progress, as a numerator in the same unit the denominator was given
   * in — items for a delete, bytes for a volume scan.
   *
   * ⚠️ A NUMERATOR OFFERED FOR AN INDETERMINATE JOB IS DROPPED, NOT STORED. A
   * caller reaching for one is a caller inventing a denominator, and the
   * failure would be invisible: a bar that stalls at 90% for thirty seconds
   * looks like slow work rather than like a lie. Enforced here rather than
   * trusted at the call sites, because that is the difference between a rule
   * and a habit.
   *
   * ⚠️ AND IT TAKES A NUMERATOR RATHER THAN A FRACTION SINCE PHASE 2. When the
   * caller did the division, two call sites each held half of the arithmetic
   * and the registry could not tell a real fraction from a computed-from-
   * nothing one. Now the registry owns the division, so `progress(id, bytes)`
   * on a folder scan — which has no denominator — is a no-op rather than a
   * plausible number.
   */
  progress(jobId: string, completed: number): void {
    const entry = this.#running(jobId);
    if (entry === undefined || entry.job.state !== 'running') return;
    const denominator = this.#denominators.get(jobId) ?? 0;
    if (denominator <= 0) {
      // Already `null` from `start`; nothing to publish and nothing to change.
      return;
    }
    if (!Number.isFinite(completed)) return;
    const fraction = completed / denominator;
    const clamped = Math.min(1, Math.max(0, fraction));
    entry.job = { ...entry.job, state: 'running', progress: clamped };
    this.#publish(entry.job);
  }

  /** Finish successfully. */
  finish(jobId: string): void {
    const entry = this.#running(jobId);
    if (entry === undefined) return;
    entry.job = { jobId: entry.job.jobId, kind: entry.job.kind, startedAt: entry.job.startedAt, state: 'done' };
    this.#publish(entry.job);
  }

  /**
   * `detail` is the raw text from whatever threw, when it differs from what the
   * row should say — see `Failure` in `shared/ipc.ts`. Callers that already hold
   * a sentence for a person pass none, and the row shows only that sentence.
   */
  fail(jobId: string, message: string, detail?: string): void {
    const entry = this.#running(jobId);
    if (entry === undefined) return;
    entry.job = {
      jobId: entry.job.jobId,
      kind: entry.job.kind,
      startedAt: entry.job.startedAt,
      state: 'failed',
      message,
      ...(detail === undefined ? {} : { detail }),
    };
    this.#publish(entry.job);
  }

  /**
   * Ask the work to stop. Returns false if there was nothing running.
   *
   * The state flips to `cancelled` immediately rather than when the work
   * acknowledges: `docs/tasks.md` P0.4 requires that cancelling "returns to a
   * usable picker rather than a stuck one", and a picker that waits for a
   * SIGTERM to be acknowledged before it will let you do anything is a stuck
   * one. The scanner's own cancellation is bounded by one `getattrlistbulk`
   * batch (`docs/scanner-contract.md`), so the real teardown lands moments
   * later — and if it does not, the terminal-is-terminal guard below means
   * whatever it says on the way out is ignored.
   */
  cancel(jobId: string): boolean {
    const entry = this.#running(jobId);
    if (entry === undefined) return false;
    entry.controller.abort();
    entry.job = {
      jobId: entry.job.jobId,
      kind: entry.job.kind,
      startedAt: entry.job.startedAt,
      state: 'cancelled',
    };
    this.#publish(entry.job);
    return true;
  }

  /** Shutdown: stop everything still running. */
  abortAll(): void {
    for (const [jobId, entry] of this.#entries) {
      if (entry.job.state === 'running') this.cancel(jobId);
    }
  }

  /** One job, or undefined. Callers use this to check a job is still live. */
  get(jobId: string): Job | undefined {
    return this.#entries.get(jobId)?.job;
  }

  /** Newest first, so a replay renders in the same order it arrived. */
  list(): Job[] {
    return [...this.#entries.values()].map((e) => e.job).reverse();
  }

  /**
   * ⚠️ TERMINAL IS TERMINAL. A late `progress` or `finish` call for a job that
   * has already failed or been cancelled is DROPPED, not applied. Without this,
   * a cancel followed by an in-flight callback from the work that was cancelled
   * resurrects the row, and the user watches a scan they stopped carry on
   * counting. It is the single most valuable line in this file, and the one
   * whose absence is hardest to spot in review — every call site looks correct
   * on its own.
   */
  #running(jobId: string): Entry | undefined {
    const entry = this.#entries.get(jobId);
    if (entry === undefined) return undefined;
    return entry.job.state === 'running' ? entry : undefined;
  }

  #publish(job: Job): void {
    try {
      this.push(job);
    } catch {
      // A window that closed mid-job. The registry's own state is already
      // updated, and losing a push to a destroyed renderer is not a failure of
      // the job — swallowing it here keeps one dead listener from aborting work
      // that is moving somebody's files to the Trash.
    }
  }

  #evict(): void {
    if (this.#entries.size <= MAX_RETAINED_JOBS) return;
    for (const [jobId, entry] of this.#entries) {
      if (this.#entries.size <= MAX_RETAINED_JOBS) break;
      if (entry.job.state !== 'running') {
        this.#entries.delete(jobId);
        // ⚠️ THE SIDE MAP IS EVICTED WITH IT. `#entries` is bounded at twenty
        // and `#denominators` is not, so forgetting this line is a map that
        // grows by one per scan for the life of the process — the kind of leak
        // that is invisible in a test suite and shows up as a long session
        // getting slower.
        this.#denominators.delete(jobId);
      }
    }
  }
}
