/**
 * app-jobs.test.ts — the job registry's semantics.
 *
 * The registry is small and the tests are mostly one-liners, with one
 * exception: TERMINAL IS TERMINAL gets several, because it is the rule whose
 * absence is invisible in review. Every call site of `progress()` and
 * `finish()` looks correct in isolation; what goes wrong is a callback already
 * in flight when a cancel lands, which no amount of reading the call sites
 * reveals.
 */

import { describe, expect, it } from 'vitest';
import { JobRegistry } from '../src/main/jobs.js';
import type { Job } from '../src/shared/ipc.js';

function registry(): { jobs: JobRegistry; pushed: Job[] } {
  const pushed: Job[] = [];
  const jobs = new JobRegistry(
    (job) => pushed.push(job),
    () => '2026-08-16T00:00:00.000Z',
  );
  return { jobs, pushed };
}

describe('job ids', () => {
  it('are per-kind, monotonic, and readable in a log line', () => {
    const { jobs } = registry();
    expect(jobs.start('scan').job.jobId).toBe('scan-1');
    expect(jobs.start('delete').job.jobId).toBe('del-2');
    expect(jobs.start('scan').job.jobId).toBe('scan-3');
  });

  it('match the pattern handlers.ts gates incoming ids on', () => {
    // The two have to agree or every cancel for a kind fails validation, which
    // presents as "the Cancel button does nothing" — see the prefix note in
    // jobs.ts.
    const { jobs } = registry();
    for (const kind of ['scan', 'delete'] as const) {
      expect(jobs.start(kind).job.jobId).toMatch(/^[a-z]+-\d+$/);
    }
  });
});

describe('honest progress', () => {
  it('starts a delete determinate and a scan indeterminate', () => {
    const { jobs } = registry();
    expect(jobs.start('delete', { denominator: 4 }).job).toMatchObject({ state: 'running', progress: 0 });
    expect(jobs.start('scan').job).toMatchObject({ state: 'running', progress: null });
  });

  it('drops a numerator offered for an indeterminate job rather than storing it', () => {
    // A caller reaching for a number on a job with no denominator is a caller
    // inventing one, and a bar that stalls at 90% looks like slow work rather
    // than like a lie.
    const { jobs, pushed } = registry();
    const { job } = jobs.start('scan');
    pushed.length = 0;
    jobs.progress(job.jobId, 0.9);
    expect(pushed).toHaveLength(0);
    expect(jobs.get(job.jobId)).toMatchObject({ progress: null });
  });

  it('clamps a fraction for a determinate kind', () => {
    const { jobs } = registry();
    const { job } = jobs.start('delete', { denominator: 2 });
    // A numerator past the denominator, and one below zero. Both clamp: a bar
    // cannot be more than full, and a scan cannot be less than started.
    jobs.progress(job.jobId, 99);
    expect(jobs.get(job.jobId)).toMatchObject({ progress: 1 });
    jobs.progress(job.jobId, -3);
    expect(jobs.get(job.jobId)).toMatchObject({ progress: 0 });
  });

  it('is decided per job, so the same kind can be either', () => {
    // ⚠️ THE PHASE 2 RULING, ASSERTED. A VOLUME scan knows its byte
    // denominator before it starts (`containerUsed`); a FOLDER scan cannot,
    // because measuring the folder is the walk. Same kind, different answer —
    // which is why the `Record<JobKind, boolean>` that used to be here was
    // deleted rather than overridden.
    const { jobs } = registry();
    const volume = jobs.start('scan', { denominator: 1_000, bytesExpected: 1_000 }).job;
    const folder = jobs.start('scan').job;
    expect(volume).toMatchObject({ progress: 0, bytesExpected: 1_000 });
    expect(folder).toMatchObject({ progress: null });
    expect('bytesExpected' in folder).toBe(false);
  });

  it('publishes bytesExpected only when there is an honest denominator', () => {
    // Absence is the signal the picker keys off — a `0` would be a denominator,
    // and dividing by it gives Infinity, which renders as a full bar on a scan
    // that has done nothing.
    const { jobs } = registry();
    expect('bytesExpected' in jobs.start('scan', { denominator: 0, bytesExpected: 0 }).job).toBe(false);
    expect('bytesExpected' in jobs.start('delete', { denominator: 3 }).job).toBe(false);
  });

  it('divides the numerator itself rather than trusting a caller fraction', () => {
    // The registry owns the arithmetic since Phase 2: two call sites each
    // holding half of it meant the registry could not tell a real fraction
    // from one computed out of nothing.
    const { jobs } = registry();
    const { job } = jobs.start('scan', { denominator: 400, bytesExpected: 400 });
    jobs.progress(job.jobId, 100);
    expect(jobs.get(job.jobId)).toMatchObject({ progress: 0.25 });
  });

  it('starts a delete of nothing indeterminate rather than at zero of zero', () => {
    const { jobs } = registry();
    expect(jobs.start('delete', { denominator: 0 }).job).toMatchObject({ progress: null });
  });

  it('refuses a non-finite denominator rather than producing NaN progress', () => {
    const { jobs } = registry();
    expect(jobs.start('scan', { denominator: Number.NaN }).job).toMatchObject({ progress: null });
    expect(jobs.start('scan', { denominator: Number.POSITIVE_INFINITY }).job).toMatchObject({
      progress: null,
    });
  });
});

describe('terminal is terminal', () => {
  it('drops a progress call that arrives after a cancel', () => {
    // The failure this prevents: a cancel, followed by an in-flight callback
    // from the work that was cancelled, resurrects the row — and the user
    // watches a scan they stopped carry on counting.
    const { jobs } = registry();
    const { job } = jobs.start('delete', { denominator: 4 });
    jobs.cancel(job.jobId);
    jobs.progress(job.jobId, 0.75);
    expect(jobs.get(job.jobId)).toMatchObject({ state: 'cancelled' });
  });

  it('drops a finish that arrives after a cancel', () => {
    const { jobs } = registry();
    const { job } = jobs.start('scan');
    jobs.cancel(job.jobId);
    jobs.finish(job.jobId);
    expect(jobs.get(job.jobId)).toMatchObject({ state: 'cancelled' });
  });

  it('drops a fail that arrives after a finish', () => {
    const { jobs } = registry();
    const { job } = jobs.start('scan');
    jobs.finish(job.jobId);
    jobs.fail(job.jobId, 'too late');
    expect(jobs.get(job.jobId)).toMatchObject({ state: 'done' });
  });

  it('refuses a second cancel, so a double-click is not two events', () => {
    const { jobs } = registry();
    const { job } = jobs.start('scan');
    expect(jobs.cancel(job.jobId)).toBe(true);
    expect(jobs.cancel(job.jobId)).toBe(false);
  });

  it('publishes nothing at all for a call to a terminal job', () => {
    const { jobs, pushed } = registry();
    const { job } = jobs.start('delete', { denominator: 2 });
    jobs.cancel(job.jobId);
    pushed.length = 0;
    jobs.progress(job.jobId, 0.5);
    jobs.finish(job.jobId);
    jobs.fail(job.jobId, 'nope');
    expect(pushed).toHaveLength(0);
  });
});

describe('cancellation', () => {
  it('aborts the signal the work was given', () => {
    const { jobs } = registry();
    const { job, signal } = jobs.start('delete', { denominator: 3 });
    expect(signal.aborted).toBe(false);
    jobs.cancel(job.jobId);
    expect(signal.aborted).toBe(true);
  });

  it('abortAll stops everything running and leaves terminal jobs alone', () => {
    const { jobs } = registry();
    const running = jobs.start('scan').job;
    const finished = jobs.start('delete', { denominator: 1 }).job;
    jobs.finish(finished.jobId);
    jobs.abortAll();
    expect(jobs.get(running.jobId)).toMatchObject({ state: 'cancelled' });
    expect(jobs.get(finished.jobId)).toMatchObject({ state: 'done' });
  });
});

describe('the list', () => {
  it('is newest first, so a replay renders in the order it arrived', () => {
    const { jobs } = registry();
    jobs.start('scan');
    jobs.start('delete', { denominator: 1 });
    expect(jobs.list().map((j) => j.jobId)).toEqual(['del-2', 'scan-1']);
  });

  it('evicts finished jobs past the cap but never a running one', () => {
    const { jobs } = registry();
    const running = jobs.start('scan').job;
    for (let i = 0; i < 30; i += 1) {
      const { job } = jobs.start('delete', { denominator: 1 });
      jobs.finish(job.jobId);
    }
    expect(jobs.get(running.jobId)).toBeDefined();
    expect(jobs.list().length).toBeLessThanOrEqual(21);
  });
});

describe('a push that throws', () => {
  it('does not corrupt the registry or abort the work', () => {
    // A window that closed mid-job. Swallowing the throw keeps one dead
    // listener from aborting work that is moving somebody's files to the Trash.
    const jobs = new JobRegistry(() => {
      throw new Error('window is gone');
    });
    const { job } = jobs.start('delete', { denominator: 2 });
    expect(() => jobs.progress(job.jobId, 0.5)).not.toThrow();
    expect(() => jobs.finish(job.jobId)).not.toThrow();
    expect(jobs.get(job.jobId)).toMatchObject({ state: 'done' });
  });
});
