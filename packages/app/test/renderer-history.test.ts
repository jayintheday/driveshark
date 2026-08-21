/**
 * renderer-history.test.ts — browser semantics, asserted as a table.
 *
 * `docs/tasks.md` P1.1 puts the words "browser semantics" in the requirement
 * itself, because every other reading of back and forward produces a model
 * users notice and cannot articulate. The two cases that separate the readings
 * are the ones this file exists for:
 *
 *   · TRUNCATION — visiting from mid-stack discards the forward entries;
 *   · THE ROUND TRIP — back then forward changes nothing at all.
 *
 * The incumbent fails the second (teardown research: after navigating back via
 * a breadcrumb, Forward stayed disabled), which is the observation this table
 * is written against.
 */

import { describe, expect, it } from 'vitest';
import { History } from '../src/renderer/lib/history.js';

/** Node ids, named so the trail assertions read as a story rather than as digits. */
const DISK = 1;
const USERS = 2;
const HOME = 3;
const LIBRARY = 4;
const CACHES = 5;

describe('History — the empty state', () => {
  it('offers nothing to a fresh instance', () => {
    const history = new History();
    expect(history.current).toBeNull();
    expect(history.canBack).toBe(false);
    expect(history.canForward).toBe(false);
    expect(history.trail).toEqual([]);
    expect(history.cursor).toBe(-1);
  });

  it('answers null rather than throwing when there is nowhere to go', () => {
    // The views call these blind — a disabled control is derived from `canBack`,
    // but a ⌘[ arriving a frame before a re-render must not be an exception.
    const history = new History();
    expect(history.back()).toBeNull();
    expect(history.forward()).toBeNull();
    expect(history.cursor).toBe(-1);
  });

  it('has nowhere to go back to after a single visit', () => {
    const history = new History();
    history.visit(DISK);
    expect(history.current).toBe(DISK);
    expect(history.canBack).toBe(false);
    expect(history.canForward).toBe(false);
  });
});

describe('History — moving the cursor', () => {
  function walked(): History {
    const history = new History();
    history.visit(DISK);
    history.visit(USERS);
    history.visit(HOME);
    return history;
  }

  it('steps back through the trail one node at a time', () => {
    const history = walked();
    expect(history.back()).toBe(USERS);
    expect(history.back()).toBe(DISK);
    expect(history.canBack).toBe(false);
    expect(history.back()).toBeNull();
    // ⚠️ THE FAILED STEP DID NOT MOVE THE CURSOR. A `back()` that decremented
    // before checking would leave the cursor at -1 and the next `forward()`
    // would land on the wrong entry.
    expect(history.current).toBe(DISK);
  });

  it('does not truncate on the way back — the forward entries survive', () => {
    const history = walked();
    history.back();
    expect(history.canForward).toBe(true);
    expect(history.trail).toEqual([DISK, USERS, HOME]);
  });

  it('round trips: back then forward returns exactly where it started', () => {
    const history = walked();
    const before = history.current;
    history.back();
    history.back();
    expect(history.forward()).toBe(USERS);
    expect(history.forward()).toBe(HOME);
    expect(history.current).toBe(before);
    expect(history.canForward).toBe(false);
    expect(history.forward()).toBeNull();
    expect(history.trail).toEqual([DISK, USERS, HOME]);
  });
});

describe('History — the truncation case', () => {
  it('discards the forward entries when a visit happens mid-stack', () => {
    const history = new History();
    history.visit(DISK);
    history.visit(USERS);
    history.visit(HOME);
    history.back(); // at USERS, with HOME ahead

    history.visit(LIBRARY);

    expect(history.trail).toEqual([DISK, USERS, LIBRARY]);
    expect(history.current).toBe(LIBRARY);
    expect(history.canForward).toBe(false);
    expect(history.forward()).toBeNull();
    // And the past is intact: truncation is forward-only.
    expect(history.back()).toBe(USERS);
  });

  it('discards everything ahead, not just the next entry', () => {
    const history = new History();
    history.visit(DISK);
    history.visit(USERS);
    history.visit(HOME);
    history.visit(LIBRARY);
    history.visit(CACHES);
    history.back();
    history.back();
    history.back(); // at USERS, with HOME, LIBRARY, CACHES ahead

    history.visit(CACHES);

    expect(history.trail).toEqual([DISK, USERS, CACHES]);
    expect(history.canForward).toBe(false);
  });

  it('treats a breadcrumb re-root as a visit, so Forward works afterwards', () => {
    // The divergence from the incumbent, stated as a test. Clicking an ancestor
    // crumb is a NAVIGATION that happens to go upwards — not a `back()` — so
    // the trail grows and stepping back returns to where the user was.
    const history = new History();
    history.visit(DISK);
    history.visit(USERS);
    history.visit(HOME);

    history.visit(DISK); // the first crumb, clicked

    expect(history.trail).toEqual([DISK, USERS, HOME, DISK]);
    expect(history.canBack).toBe(true);
    expect(history.back()).toBe(HOME);
    expect(history.canForward).toBe(true);
  });
});

describe('History — the deliberate divergence from a literal browser', () => {
  it('does not stack a duplicate entry for the node already current', () => {
    // The same node arrives from the chart's centre disc, from the last crumb
    // and from Return on a row. A duplicate would make the next Back appear to
    // do nothing, which reads as a broken control.
    const history = new History();
    history.visit(DISK);
    history.visit(USERS);
    history.visit(USERS);
    history.visit(USERS);

    expect(history.trail).toEqual([DISK, USERS]);
    expect(history.canBack).toBe(true);
    expect(history.back()).toBe(DISK);
  });

  it('still records a genuine there-and-back-again', () => {
    // Not the same as the case above: USERS is not current when it is visited
    // the second time, so it is a real navigation and gets a real entry.
    const history = new History();
    history.visit(USERS);
    history.visit(HOME);
    history.visit(USERS);
    expect(history.trail).toEqual([USERS, HOME, USERS]);
  });

  it('does not truncate when the re-visited node is the current one', () => {
    const history = new History();
    history.visit(DISK);
    history.visit(USERS);
    history.back(); // at DISK, USERS ahead
    history.visit(DISK); // the same node — a no-op, NOT a truncating visit
    expect(history.trail).toEqual([DISK, USERS]);
    expect(history.canForward).toBe(true);
  });
});

describe('History — reset', () => {
  it('empties the trail, so a new scan cannot be navigated into the old one', () => {
    // Node ids address ONE snapshot. A Back that stepped into the previous
    // scan's id space would re-root at whatever node holds that index in the
    // new tree: a silently wrong screen rather than an error.
    const history = new History();
    history.visit(DISK);
    history.visit(USERS);
    history.reset();
    expect(history.trail).toEqual([]);
    expect(history.current).toBeNull();
    expect(history.canBack).toBe(false);
    expect(history.canForward).toBe(false);
  });

  it('seeds the new scan with its root when one is given', () => {
    const history = new History();
    history.visit(DISK);
    history.visit(USERS);
    history.reset(LIBRARY);
    expect(history.trail).toEqual([LIBRARY]);
    expect(history.current).toBe(LIBRARY);
    expect(history.canBack).toBe(false);
  });
});
