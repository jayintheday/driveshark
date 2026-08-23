/**
 * renderer-chrome.test.ts — everything around the map: the toolbar's
 * derivations, the trail's shape, the status bar's one line and the docked
 * band's one flag, all exercised without a DOM.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  WHY THERE IS NO jsdom HERE, AND WHY THAT IS NOT A GAP.                   │
 * │                                                                          │
 * │  Everything worth being wrong about in these views is a DECISION:        │
 * │  which mode is pressed, which depths exist, what Escape means inside a   │
 * │  text field, which crumbs survive the elision and which of them read as  │
 * │  one step, where "up" lands, which of four candidate sentences the       │
 * │  status line is currently saying, and what a selection comes to. Each of │
 * │  those is exported as a pure function above its factory — the split      │
 * │  `views/collector.ts` established with `shouldShowStrip` — so the        │
 * │  question can be asked directly instead of through a second rendering    │
 * │  engine's opinion about what the markup means.                           │
 * │                                                                          │
 * │  The state is built with the REAL `Store` rather than an object literal  │
 * │  cast to `AppState`. A cast would let this file assert against a shape   │
 * │  the app does not have — and `AGENTS.md`'s Gotcha 2 records what an      │
 * │  unchecked test type costs.                                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../src/renderer/store.js';
import {
  DEPTH_DEFAULT,
  DEPTH_MAX,
  DEPTH_MIN,
  activeDepth,
  depthLabel,
  depthValues,
  escapeInFilter,
  canDeepen,
  canShallow,
  stepDepth,
  volumeName,
} from '../src/renderer/views/toolbar.js';
import {
  isFormField,
  mapKey,
  type KeyContext,
} from '../src/renderer/lib/keymap.js';
import {
  canGoUp,
  contextReadout,
  contextText,
  trailSteps,
  upTargetFrom,
  type CrumbFacts,
  type CrumbTarget,
} from '../src/renderer/views/breadcrumb.js';
import { showFdaBand } from '../src/renderer/views/feedback.js';
import {
  selectionTotal,
  statusLine,
  statusText,
  type CellFacts,
} from '../src/renderer/views/status-bar.js';
import { formatBytes, scanMetaLine } from '../src/renderer/lib/scan-copy.js';
// ⚠️ A MAIN-PROCESS MODULE IMPORTED INTO A RENDERER TEST FILE, DELIBERATELY, AND
// IT IS THE ONE PLACE THAT IS ALLOWED. Gotcha 7 is about the RENDERER BUNDLE —
// a view importing this would drag `node:fs` into the browser — and `prefs.ts`
// is annotated "ELECTRON-FREE AND NODE-FREE" precisely so the clamping can be
// exercised without a filesystem. This file already reads that module as TEXT
// two hundred lines up, for the depth default; the boot guard below is about
// the SAME field, and a text pin cannot assert that a line is printed.
// ⚠️ IF A `packages/app/test/app-prefs.test.ts` EVER EXISTS, THIS BLOCK MOVES
// THERE. It is here because this pass owned this file and not that one.
import { DEFAULT_PREFS, PrefsStore } from '../src/main/prefs.js';
import type { CellWire, ScanProgress, ScanReady, TreemapWire } from '../src/shared/ipc.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rendererDir = path.join(here, '..', 'src', 'renderer');

/** The same comment strip `renderer-element-contract.test.ts` uses. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

// --- Fixtures ---------------------------------------------------------------

function scanReady(): ScanReady {
  return {
    jobId: 'job-1',
    scanId: 'scan-1',
    rootId: 0,
    volumeUsedBytes: 1_000,
    attributedBytes: 900,
    hiddenBytes: 100,
    freeBytes: 500,
    freePurgeableBytes: 10,
    cloneMappingUnsupported: false,
    entriesTotal: 12,
    stale: false,
  };
}

function progress(over: Partial<ScanProgress> = {}): ScanProgress {
  return {
    jobId: 'job-1',
    entries: 1_000,
    dirs: 100,
    bytes: 2_048,
    denied: 0,
    elapsedMs: 1_000,
    ...over,
  };
}

/** One `node` cell, with every field the wire carries. */
function cell(over: Partial<CellWire> = {}): CellWire {
  return {
    nodeId: 0,
    parentCell: -1,
    depth: 0,
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    sizeBytes: 0,
    kind: 'node',
    foldedCount: 0,
    foldedBytes: 0,
    branch: -1,
    isDir: false,
    name: 'root',
    ...over,
  };
}

function treemap(cells: CellWire[], rootSizeBytes = 1_000): TreemapWire {
  return {
    scanId: 'scan-1',
    rootId: 0,
    depth: 3,
    width: 800,
    height: 600,
    cells,
    depthOffsets: [0, 1, cells.length],
    rootName: 'Macintosh HD',
    rootSizeBytes,
    hiddenBytes: 0,
  };
}

/** A store parked on the result screen, which is where the chrome lives. */
function onResult(): Store {
  const store = new Store();
  store.applyScanReady(scanReady());
  return store;
}

// --- The colour modes, REMOVED 2026-08-23 -----------------------------------
//
// `the colour-mode buttons` describe stood here and is removed with the mode
// (user decision; ruling K4). It covered `COLOUR_MODES`, `MODE_LABELS`,
// `activeMode`, `modePressed` and the store's first-paint default.
//
// ⚠️ ONE OF ITS ASSERTIONS IS AN ABSENCE AND IT SURVIVES ELSEWHERE. It read
// "never names an age mode anywhere in the toolbar" — `docs/briefs/
// treemap-context.md` decision 2 defers Age because the frozen `.dsks` record
// carries no mtime, so a control for it could only ever colour the map wrong.
// The toolbar has no colour control at all now, which makes that vacuous here;
// the live version of the refusal is `Prefs` having no colour field for one to
// be written into, which `renderer-copy.test.ts`'s PREFS_FIELDS pins.

describe('the toolbar names no colour mode at all', () => {
  it('has no Size, Kind or Age anywhere in the view', () => {
    // ⚠️ NOT A FORMALITY. The Age refusal above was the one thing this file
    // asserted about the modes that was about the PRODUCT rather than about the
    // control, and it would be lost silently if the describe simply went. This
    // is the same claim widened: the toolbar decides no colour at all.
    const source = stripComments(
      readFileSync(path.join(rendererDir, 'views', 'toolbar.ts'), 'utf8'),
    );
    expect(source).not.toContain("'age'");
    expect(source).not.toContain("'kind'");
    expect(source).not.toContain('colourMode');
    expect(source).not.toContain('setColourMode');
  });
});

// --- The depth control ------------------------------------------------------

describe('the depth control', () => {
  it('offers 2 through 6', () => {
    expect(depthValues()).toEqual([2, 3, 4, 5, 6]);
  });

  it('matches the bounds the prefs normaliser clamps to', () => {
    // ⚠️ THE POINT OF THIS TEST. `main/prefs.ts` is a MAIN-PROCESS module, so
    // the renderer cannot import its constants (Gotcha 7: a Node built-in
    // dragged into the browser bundle killed the whole renderer at boot). The
    // numbers are therefore copied, and a copy nobody checks is a control that
    // offers a depth the normaliser silently clamps away — a selection that
    // does not stick, with no error anywhere.
    const prefsSource = readFileSync(path.join(here, '..', 'src', 'main', 'prefs.ts'), 'utf8');
    expect(prefsSource).toContain(`const DEPTH_MIN = ${DEPTH_MIN};`);
    expect(prefsSource).toContain(`const DEPTH_MAX = ${DEPTH_MAX};`);
    expect(prefsSource).toContain(`depth: ${DEPTH_DEFAULT},`);
  });

  it('opens at 2, which is also the floor, by user decision', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ A RECORDED SEQUENCE — 3 → 4 → 3 → 2. Pinning the number without  │
    // │  the reasons is how it gets moved a fifth time by somebody re-deriving │
    // │  an argument that has already been spent.                              │
    // │                                                                      │
    // │  THE RETIRED 4, VERBATIM IN SUBSTANCE: "on a real startup volume the  │
    // │  dominant-child chain (Users -> <user>) eats two of three levels      │
    // │  before content spreads, so depth 3 draws giant tiles with blank      │
    // │  interiors." `[verified: launching 2026-08-17 — Phase-0 baseline]`    │
    // │  WHY IT IS SPENT: the design review's EXPLOSION does not draw a       │
    // │  dominant (≥70%) directory's frame at all — its children are promoted │
    // │  beside the root's own, so the chain that was eating two of three     │
    // │  levels now lands AT DEPTH 1.                                         │
    // │                                                                      │
    // │  WHY 2 RATHER THAN THE SPEC'S 3: a product decision for a calmer      │
    // │  opening map (user, 2026-08-18). ⚠️ NOTHING WAS MEASURED FOR IT, and  │
    // │  this row does not pretend otherwise — it pins the decision, not a    │
    // │  finding. `maxDepth` is a CAP, so it flattens nothing already drawn.  │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(DEPTH_DEFAULT).toBe(2);
  });

  it('opens on the floor, so the shallow end is disabled from the first frame', () => {
    // ⚠️ THE CONSEQUENCE OF 2 THAT IS EASY TO SHIP WITHOUT NOTICING. The default
    // now EQUALS `DEPTH_MIN`, so a fresh install's first frame shows a stepper
    // that can only go one way. That is intended; it is asserted so that it is a
    // DECISION on the record rather than a coincidence of two constants, and so
    // that moving either one puts the question back in front of somebody.
    expect(DEPTH_DEFAULT).toBe(DEPTH_MIN);
    expect(canShallow(DEPTH_DEFAULT)).toBe(false);
    expect(canDeepen(DEPTH_DEFAULT)).toBe(true);
  });

  it('steps one stop at a time and clamps rather than wraps', () => {
    // ⚠️ THE WRAP IS THE FAILURE WORTH NAMING. `+` at `DEPTH_MAX` wrapping to
    // `DEPTH_MIN` would be the largest possible change from the control that
    // looks like the smallest — and it is the shape a modulo implementation
    // falls into naturally.
    expect(stepDepth(3, 1)).toBe(4);
    expect(stepDepth(3, -1)).toBe(2);
    expect(stepDepth(DEPTH_MAX, 1)).toBe(DEPTH_MAX);
    expect(stepDepth(DEPTH_MIN, -1)).toBe(DEPTH_MIN);
    // Every offered stop steps to its neighbour and to nothing else.
    for (const depth of depthValues()) {
      const up = stepDepth(depth, 1);
      const down = stepDepth(depth, -1);
      expect(Math.abs(up - depth)).toBeLessThanOrEqual(1);
      expect(Math.abs(down - depth)).toBeLessThanOrEqual(1);
      expect(depthValues()).toContain(up);
      expect(depthValues()).toContain(down);
    }
  });

  it('normalises junk before it steps, so a bad prefs file cannot escape the range', () => {
    // ⚠️ THE INPUT IS CLAMPED TOO, NOT ONLY THE RESULT. A prefs file holding
    // `depth: 99` must step to `DEPTH_MAX`, not to 100 — and a `NaN` must step
    // to a real depth rather than dispatching `NaN` as a layout parameter, which
    // main answers with an empty map.
    expect(stepDepth(99, 1)).toBe(DEPTH_MAX);
    expect(stepDepth(99, -1)).toBe(DEPTH_MAX - 1);
    expect(stepDepth(-4, -1)).toBe(DEPTH_MIN);
    expect(stepDepth(Number.NaN, 1)).toBe(stepDepth(DEPTH_DEFAULT, 1));
    for (const depth of [Number.NaN, Number.POSITIVE_INFINITY, -4, 99, 4.4]) {
      expect(depthValues()).toContain(stepDepth(depth, 1));
      expect(depthValues()).toContain(stepDepth(depth, -1));
    }
  });

  it('greys an end exactly when that end does nothing', () => {
    // ⚠️ THE PAIR THAT MUST NOT COME APART: a lit button that does nothing, or a
    // greyed one that would have worked. Asserted as the equivalence rather than
    // at the two ends, because the ends are the case a hand-written test gets
    // right and the middle is where an off-by-one lives.
    for (const depth of depthValues()) {
      expect(canDeepen(depth)).toBe(stepDepth(depth, 1) !== depth);
      expect(canShallow(depth)).toBe(stepDepth(depth, -1) !== depth);
    }
    expect(canShallow(DEPTH_MIN)).toBe(false);
    expect(canDeepen(DEPTH_MAX)).toBe(false);
  });

  it('states the stop in words, in the numeric voice, and names its unit', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THIS STRING IS NOW THE ONLY STATEMENT OF THE CURRENT DEPTH       │
    // │  ANYWHERE IN THE PRODUCT, and that is a change of KIND rather than of  │
    // │  wording. It used to label the five options of a `<select>`, where the │
    // │  chosen one was also printed on the closed control. The stepper's      │
    // │  glyph is identical at all five stops, so this is what                 │
    // │  `#depth-level`'s `aria-label` carries and nothing renders it.         │
    // │                                                                      │
    // │  THE PREVIOUS REVERSAL IS KEPT, `up to 4` → `4 levels` (user decision, │
    // │  design review 2026-08-17). IT READ: "'up to 4', NOT 'depth 4', AND    │
    // │  THE WORDING IS THE ASSERTION. `layout/treemap.ts`'s adaptive gate     │
    // │  ends the descent under a tile with no room for meaningful children —  │
    // │  'maxDepth is a CAP rather than a target'. A real map is three levels  │
    // │  deep in one corner and one in another, so a control reading `depth 4` │
    // │  states a fact the picture does not support." The hedge was answered   │
    // │  from the other end: a `Detail:` label made the number an INPUT. THAT  │
    // │  LABEL IS NOW GONE TOO — the `-`/`+` idiom says "input" without words  │
    // │  — but the unit must survive it, which is what this row protects.      │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(depthLabel(3)).toBe('3 levels');
    expect(depthValues().map(depthLabel)).toEqual([
      '2 levels',
      '3 levels',
      '4 levels',
      '5 levels',
      '6 levels',
    ]);
    // ⚠️ THE UNIT IS NOT OPTIONAL AND THE REASON HAS GOT STRONGER. When this
    // labelled options it sat under a visible `Detail:`; a listener now hears
    // this string with no label and no neighbouring value, so `4` alone would
    // be a number about nothing at all.
    for (const label of depthValues().map(depthLabel)) {
      expect(label).toMatch(/^\d+ levels$/);
    }
  });

  it('never needs a singular, because it never offers one level', () => {
    // ⚠️ THE PAIR THAT MAKES `levels` HONEST. `DEPTH_MIN` is 2 — "at depth 1 the
    // map is one row of top-level tiles with nothing inside them, which is a bar
    // chart drawn as rectangles" — so `1 level` is unreachable and `depthLabel`
    // has no singular branch. The day somebody lowers the floor, this fails
    // rather than shipping `1 levels`.
    expect(DEPTH_MIN).toBeGreaterThan(1);
    expect(depthValues()).not.toContain(1);
  });

  it('resolves to a stop that exists, whatever prefs holds', () => {
    // ⚠️ THE FAILURE THIS GUARDS HAS CHANGED SHAPE WITH THE CONTROL AND HAS NOT
    // GONE AWAY. A `<select>` handed a value no option carried silently showed
    // NOTHING. The stepper cannot go blank — but every one of its three outputs
    // (the spoken stop, and the two disabled states) is a function of this, so
    // an unclamped value here would speak a depth the map is not drawn at and
    // grey the wrong end.
    expect(activeDepth({})).toBe(DEPTH_DEFAULT);
    expect(activeDepth({ depth: 1 })).toBe(DEPTH_MIN);
    expect(activeDepth({ depth: 0 })).toBe(DEPTH_MIN);
    expect(activeDepth({ depth: -4 })).toBe(DEPTH_MIN);
    expect(activeDepth({ depth: 99 })).toBe(DEPTH_MAX);
    expect(activeDepth({ depth: 4.4 })).toBe(4);
    expect(activeDepth({ depth: Number.NaN })).toBe(DEPTH_DEFAULT);
    expect(activeDepth({ depth: Number.POSITIVE_INFINITY })).toBe(DEPTH_DEFAULT);
  });

  it('leaves every offered depth untouched', () => {
    for (const depth of depthValues()) expect(activeDepth({ depth })).toBe(depth);
  });

  it('agrees with the store"s own first-paint default', () => {
    // The pair the launch QA found disagreeing: the store booted at its default
    // and the control read "depth 2". `activeDepth` was never the wrong half —
    // see the render test below for the half that was.
    //
    // ⚠️ THE STORE'S PLACEHOLDER IS THE OTHER HALF OF A THREE-WAY PIN, and this
    // is the assertion that catches the depth default being moved in only some
    // of the places that state it. `store.ts` boots this value before `prefs:get`
    // answers; the test above pins `main/prefs.ts`, which is what answers.
    expect(activeDepth(new Store().get().prefs)).toBe(DEPTH_DEFAULT);
    // The default is an option the control actually offers. Indexed rather than
    // written as a literal so this cannot pass by coincidence when the bounds
    // move: `depthValues()` is 2..6, so the default's index is DEPTH_DEFAULT - 2.
    expect(depthValues()[DEPTH_DEFAULT - DEPTH_MIN]).toBe(DEPTH_DEFAULT);
    expect(depthValues()).toContain(DEPTH_DEFAULT);
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THIS ROW USED TO ASSERT THE OPPOSITE, AND ITS DELETION IS THE    │
    // │  ONE PLACE THE MOVE TO 2 COST A REAL SAFEGUARD. IT READ:               │
    // │  `expect(depthValues()[0]).not.toBe(DEPTH_DEFAULT)` — "the first       │
    // │  option is not the default, which is the whole reason the boot bug was │
    // │  visible at all. A `<select>` sits at `selectedIndex 0` until          │
    // │  something assigns `value`, so a list whose first entry happened to be │
    // │  the default would have HIDDEN a render that never assigns it."        │
    // │                                                                      │
    // │  It cannot hold now: `DEPTH_DEFAULT` IS `DEPTH_MIN` IS                 │
    // │  `depthValues()[0]`. Its premise is also gone with the `<select>` —    │
    // │  there is no `selectedIndex 0` to coincide with. But the WARNING it    │
    // │  encoded survives and is worth carrying forward: the stepper's boot    │
    // │  state and its default are now the same value, so a mount that failed  │
    // │  to sync at all would look correct. That is why the mount test below   │
    // │  asserts the CALL rather than the resulting state.                     │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(depthValues()[0]).toBe(DEPTH_DEFAULT);
  });

  it('is synced by render before any early return can skip it', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE REGRESSION, AND IT IS A SOURCE TEST BECAUSE THE BUG IS IN A   │
    // │  CONTROL FLOW RATHER THAN IN A DERIVATION.                            │
    // │                                                                      │
    // │  `createToolbarView().render` used to hide the bar off the result     │
    // │  screen and RETURN — "the picker has no map to colour, no depth to    │
    // │  draw". True about the map; false about these three elements, which   │
    // │  are a readout of `prefs` and `filter`, both live on the picker.      │
    // │                                                                      │
    // │  ⚠️ THE CONTROL CHANGED AND THE HOLE DID NOT. It is quieter now and   │
    // │  therefore worse: a `<select>` skipped by render sat at option 0 and  │
    // │  a QA pass could READ "2 levels" off it. A stepper skipped by render  │
    // │  keeps the `aria-label` the mount wrote and both ends enabled — which │
    // │  at `DEPTH_DEFAULT === DEPTH_MIN` is a `-` button that looks pressable│
    // │  and is not. Nothing on screen would say so.                          │
    // │                                                                      │
    // │  A jsdom mount would assert this directly and this file deliberately  │
    // │  has none (see the header). So the assertion is the shape: nothing    │
    // │  between the visibility decision and the control sync may return.     │
    // └───────────────────────────────────────────────────────────────────────┘
    const source = stripComments(
      readFileSync(path.join(rendererDir, 'views', 'toolbar.ts'), 'utf8'),
    );
    const renderAt = source.indexOf('render(state');
    expect(renderAt).toBeGreaterThan(-1);

    const hiddenAt = source.indexOf('bar.hidden', renderAt);
    const syncAt = source.indexOf('syncStepper(shownDepth)', renderAt);
    expect(hiddenAt).toBeGreaterThan(-1);
    expect(syncAt).toBeGreaterThan(hiddenAt);

    expect(source.slice(hiddenAt, syncAt)).not.toContain('return');
  });

  it('states the default at mount, not at the first render', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE SECOND HALF OF THE BUG THE RENDER TEST ABOVE FIXED, AND IT     │
    // │  SURVIVED BOTH THAT FIX AND THE CHANGE OF CONTROL.                     │
    // │                                                                      │
    // │  `render` syncs whether or not the bar is showing — but the FIRST      │
    // │  `render` is gated on `Promise.all([listVolumes, getPrefs, listJobs])`,│
    // │  so there is a 0.6–1.1 s window after mount with no render in it       │
    // │  `[verified: run — the old select was caught reading option 0 three    │
    // │  times at boot, and once at `selectedIndex -1` with value ""]`. The    │
    // │  bar is `hidden` then, so nothing is on screen; the element is in the  │
    // │  DOM and readable by any test or assistive technology that looks early.│
    // │                                                                      │
    // │  ⚠️⚠️ AND THE STEPPER'S VERSION OF THIS FAILURE IS INVISIBLE TO A      │
    // │  STATE ASSERTION, which is why this row checks the CALL. The markup    │
    // │  ships `aria-label="2 levels"` as a literal and `DEPTH_DEFAULT` is 2,  │
    // │  so a mount that never synced would LOOK exactly right today and would │
    // │  go quietly wrong the day either moves. That is Gotcha 17's "the       │
    // │  assertion can never fire", so it is aimed at the mechanism instead.   │
    // └───────────────────────────────────────────────────────────────────────┘
    const source = stripComments(
      readFileSync(path.join(rendererDir, 'views', 'toolbar.ts'), 'utf8'),
    );
    const lookupAt = source.indexOf('const level = el(IDS.depthLevel)');
    const listenerAt = source.indexOf("less.addEventListener('click'");
    expect(lookupAt).toBeGreaterThan(-1);
    expect(listenerAt).toBeGreaterThan(lookupAt);
    // ⚠️ `DEPTH_DEFAULT`, NEVER A LITERAL. `main/prefs.ts` decides the default
    // and this constant is the renderer's pinned mirror of it; a `2` written out
    // here would be a seventh spelling that no test pins to the sixth.
    expect(source.slice(lookupAt, listenerAt)).toContain('syncStepper(DEPTH_DEFAULT);');
    expect(source.slice(lookupAt, listenerAt)).not.toMatch(/syncStepper\(\d/);
  });

  it('advances its own copy before dispatching, so two quick presses compose', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE RACE THIS SHAPE EXISTS TO CLOSE, AND IT IS GOTCHA 11's FAMILY. │
    // │  `AppActions.setDepth` AWAITS `api.setPrefs` — a JSON write to disk —  │
    // │  before the store is updated. A view that stepped from the last        │
    // │  RENDERED depth would therefore have both of two quick presses step    │
    // │  from the same number, and the second would dispatch the value the     │
    // │  first already did: a stepper that silently drops presses.             │
    // │                                                                      │
    // │  So `shownDepth` is advanced at dispatch and corrected by `render`.    │
    // │  The order is the assertion — assigning after the dispatch would be    │
    // │  the same bug with the lines swapped.                                  │
    // └───────────────────────────────────────────────────────────────────────┘
    const source = stripComments(
      readFileSync(path.join(rendererDir, 'views', 'toolbar.ts'), 'utf8'),
    );
    const pressAt = source.indexOf('function press(');
    expect(pressAt).toBeGreaterThan(-1);
    const body = source.slice(pressAt, source.indexOf('function syncStepper('));
    const assignAt = body.indexOf('shownDepth = next;');
    const dispatchAt = body.indexOf('deps.actions.setDepth(next);');
    expect(assignAt).toBeGreaterThan(-1);
    expect(dispatchAt).toBeGreaterThan(assignAt);
    // ⚠️ AND A NO-OP IS REFUSED BEFORE EITHER. A press at a clamped end would
    // otherwise cost a prefs write and a full relayout to redraw an identical
    // map. The buttons are `disabled` there, so this only fires if the disabled
    // state and the step arithmetic ever disagree — which is exactly when a
    // silent double-cost would be hardest to notice.
    expect(body).toContain('if (next === shownDepth) return;');
    expect(body.indexOf('if (next === shownDepth) return;')).toBeLessThan(assignAt);
  });

  it('renders through the store, which is the authority over the optimistic copy', () => {
    // The other half of the row above: the optimistic value is not merely
    // compared against the store, it is REPLACED by it. A refused write, a prefs
    // file loaded at another value, or anything else that moves `prefs.depth`
    // without going through `press` has to put the control back.
    const source = stripComments(
      readFileSync(path.join(rendererDir, 'views', 'toolbar.ts'), 'utf8'),
    );
    expect(source).toContain('shownDepth = activeDepth(state.prefs);');
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ GOTCHA 22, AND HOW IT WAS CLOSED: BY DELETING THE CONTROL, NOT BY   │
 * │  MAINTAINING THE WORKAROUND.                                              │
 * │                                                                          │
 * │  With the depth `<select>` focused — where a click left it, and nothing   │
 * │  in the app ever focused it otherwise — pressing `2` set Detail to 2 and  │
 * │  relaid the map instead of switching the colour mode to Kind. Not a bug   │
 * │  in the key map: `mapKey` correctly DECLINED the key, because             │
 * │  `isFormField` is true of a SELECT. For a `<select>` "declined" means     │
 * │  Chromium's TYPE-AHEAD, which matched the option labelled `2 levels` and  │
 * │  fired a trusted `change`. Six design reviews were then done against      │
 * │  screenshots of a map one level shallower than the product opened at.     │
 * │                                                                          │
 * │  The fix was a `keydown` listener on the select that handed the two       │
 * │  digits back. It worked and it is GONE, because the control is two        │
 * │  `<button>`s now: a button has no type-ahead, and `isFormField` is false  │
 * │  for one, so the digits reach `main.ts`'s document handler by the         │
 * │  ordinary route with nothing to work around.                             │
 * │                                                                          │
 * │  ⚠️ THESE ROWS THEREFORE ASSERT AN ABSENCE, WHICH IS THE WEAKEST KIND OF  │
 * │  TEST AND IS WRITTEN AS TIGHTLY AS AN ABSENCE CAN BE: the three           │
 * │  PREMISES that make the absence safe are each pinned, so the day any one  │
 * │  of them moves this file goes red rather than the app going quiet.        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the Detail stepper cannot eat the keys the app claims', () => {
  /** The document handler's context: result screen, the tree having declined. */
  const CHART: KeyContext = {
    screen: 'result',
    previewOpen: false,
    atRoot: false,
    treeHasFocus: false,
  };

  it('is built from buttons, which the form-field rule does not protect', () => {
    // PREMISE 1, and it is the whole fix. `isFormField` is what made `mapKey`
    // stand down; a BUTTON is not one, so it never stands down here.
    expect(isFormField({ tagName: 'BUTTON' })).toBe(false);
    // ⚠️ AND THE SELECT'S ANSWER IS STILL TRUE — the rule was never wrong, the
    // control was. Pinned so that nobody "fixes" `isFormField` in response to
    // this history and breaks the filter field, where `2` must stay the
    // character `2`.
    expect(isFormField({ tagName: 'SELECT' })).toBe(true);
    expect(isFormField({ tagName: 'INPUT' })).toBe(true);
  });

  it('claims no digit at all, so there is nothing left for a control to eat', () => {
    // PREMISE 2, AND IT INVERTED ON 2026-08-23. It read: `1` and `2` resolve
    // through the ordinary document handler with a stepper button focused, and
    // the old `<select>` turned the second into a silent, persisted relayout.
    // The Kind colour mode is removed, so both digits are UNCLAIMED — which
    // closes the whole class from the other end rather than defending against it.
    // ⚠️ THE ROW IS KEPT RATHER THAN DELETED because the premise it guards is
    // still live: the stepper's buttons are what make `mapKey` willing to answer
    // at all, and the day this map claims a digit again the geometry has to hold.
    for (const key of ['1', '2', '3', '4', '5', '6']) {
      expect(mapKey({ key }, CHART), `${key} must reach nobody`).toBeNull();
    }
  });

  it('has no keydown listener and no key map import left in the view', () => {
    // PREMISE 3, and the one most likely to be undone by accident: a future
    // hand adding a keydown handler to this bar re-opens the whole class.
    const source = stripComments(
      readFileSync(path.join(rendererDir, 'views', 'toolbar.ts'), 'utf8'),
    );
    // ⚠️ `mapKeyInNativeControl` IS ITSELF DELETED NOW (2026-08-23): its table
    // was the two colour-mode digits and they are retired with the mode, so it
    // answered `null` for everything and had no caller but its own tests. This
    // row therefore passes for a second reason, which is worth saying out loud —
    // an absence with two causes is an absence one of them can stop providing.
    expect(source).not.toContain('mapKeyInNativeControl');
    expect(source).not.toContain("from '../lib/keymap.js'");
    // ⚠️ EXACTLY ONE `keydown` SURVIVES ON THIS BAR AND IT IS THE FILTER'S
    // ESCAPE, which is a different rule for a different reason (a field that
    // swallows its own Escape). Counted rather than merely allowed, because
    // "some keydowns exist" is not an assertion.
    const keydowns = source.match(/addEventListener\('keydown'/g) ?? [];
    expect(keydowns).toHaveLength(1);
    const filterAt = source.indexOf("filter.addEventListener('keydown'");
    expect(filterAt).toBeGreaterThan(-1);
  });

  it('still relies on main leaving Enter and Space to a focused button', () => {
    // ⚠️ THE PREMISE NOBODY WOULD THINK TO CHECK, AND IT IS LOAD-BEARING FOR A
    // KEYBOARD USER. `Enter` and `Space` ARE both in the app's key map
    // (`reroot` and `preview`) — but they fall to `main.ts`'s `default:` arm,
    // which returns WITHOUT `preventDefault`, so a focused button's own
    // activation survives. The day something gives those two arms a body, the
    // stepper stops working from the keyboard and NOTHING on screen says so.
    const mainSource = stripComments(readFileSync(path.join(rendererDir, 'main.ts'), 'utf8'));
    const switchAt = mainSource.indexOf('switch (action)');
    expect(switchAt).toBeGreaterThan(-1);
    const tail = mainSource.slice(switchAt);
    const defaultAt = tail.indexOf('default:');
    const preventAt = tail.indexOf('event.preventDefault();', defaultAt);
    expect(defaultAt).toBeGreaterThan(-1);
    // The `default:` arm returns before the trailing `preventDefault`.
    expect(tail.slice(defaultAt, preventAt)).toContain('return;');
    // And neither key has an arm of its own in that switch.
    expect(tail.slice(0, defaultAt)).not.toContain("case 'reroot':");
    expect(tail.slice(0, defaultAt)).not.toContain("case 'preview':");
  });
});

// --- The volume name in the bar ---------------------------------------------

describe('the volume name', () => {
  it('is the FIRST crumb, which is the disk', () => {
    // The bar names WHAT is being looked at; the trail in the status bar names
    // WHERE inside it. Taking the last crumb would make this a second, shorter
    // breadcrumb that changes on every zoom and disagrees with the real one for
    // a frame after each re-root.
    expect(
      volumeName([{ name: 'Macintosh HD' }, { name: 'Users' }, { name: 'Movies' }]),
    ).toBe('Macintosh HD');
  });

  it('is empty on the picker, where there are no crumbs at all', () => {
    // Not a fallback anybody reads — the bar is hidden there. It is empty
    // rather than a placeholder like "No disk" precisely BECAUSE nobody should
    // read it: a hidden bar is still a bar a screen reader can be walked onto
    // if a later change forgets to hide it, and an empty string says nothing
    // wrong where a placeholder would say something wrong.
    expect(volumeName([])).toBe('');
    expect(volumeName(new Store().get().crumbs)).toBe('');
  });

  it('survives a one-crumb trail, which is the volume root', () => {
    expect(volumeName([{ name: 'Macintosh HD' }])).toBe('Macintosh HD');
  });

  it('is built by the view rather than placed in the markup', () => {
    // ⚠️ IT IS A READ-OUT of `state.crumbs[0]`, so markup holding it would be
    // markup holding an empty volume name at boot and a stale one for the whole
    // of the first paint after every scan — a second place the answer to "which
    // disk is this" is decided. `renderer-element-contract.test.ts` asserts the
    // other half: no such element in `index.html`. (`#colour-mode` was built by
    // the view for the same reason, until it was removed with the Kind colour
    // mode on 2026-08-23.)
    const source = readFileSync(path.join(rendererDir, 'views', 'toolbar.ts'), 'utf8');
    expect(source).toContain("volume.className = 'toolbar__volume'");
    // ⚠️ FIRST IN THE BAR, AND THE SPELLING IS THE ASSERTION. It was
    // `bar.insertBefore(volume, modes)`, which put the name first only because
    // `#colour-mode` happened to lead the markup; that element is gone and the
    // anchor went with it. `prepend` states the invariant the code always wanted,
    // because source order in this bar IS reading order AND visual order —
    // index.html forbids a CSS `order` that would split them.
    expect(source).toContain('bar.prepend(volume)');
    expect(source).not.toContain('bar.insertBefore(');
    // Through `setText`, which is a no-op when nothing changed. `render` runs on
    // every store notification; the volume changes when a scan lands.
    expect(source).toContain('setText(volume, volumeName(state.crumbs))');
  });
});

// --- Escape in the filter ---------------------------------------------------

describe('Escape inside the filter field', () => {
  it('clears, blurs and swallows the press when there is a query', () => {
    expect(escapeInFilter('report', false)).toEqual({ clear: true, blur: true, stop: true });
  });

  it('still blurs and still swallows when the field is empty', () => {
    // ⚠️ THE CHAIN MUST NOT ALSO FIRE. Escape is ordered (ruling 4: … →
    // clear-filter → clear-selection → up → picker) and `main.ts` runs it from
    // a document-level handler; a press that cleared the field AND ran the
    // chain would be two navigations for one key. The cost of this rule is a
    // second Escape to leave an empty field, which is the cheaper mistake.
    expect(escapeInFilter('', false)).toEqual({ clear: false, blur: true, stop: true });
  });

  it('stands down mid-composition, so an IME keeps its own Escape', () => {
    // Cancelling a composition is what Escape means to an input method. Taking
    // it would make the field unusable for Japanese or Chinese input while
    // looking perfect in every English test.
    expect(escapeInFilter('日本', true)).toEqual({ clear: false, blur: false, stop: false });
    expect(escapeInFilter('', true)).toEqual({ clear: false, blur: false, stop: false });
  });
});

// --- The trail: what it shows, and what "up" means --------------------------

/**
 * A trail of `n` crumbs, with the given indices marked `hoisted`.
 *
 * ⚠️ `hoisted` IS A CLAIM ABOUT A PAIR — "the NEXT crumb is this one's dominant
 * hoist child" — so marking index `i` says the map draws `i` and `i + 1` as one
 * tile. The last crumb is never marked in real data, because there is no next
 * crumb for it to be a claim about; `main/scan-service.ts` builds them that way.
 */
function trail(n: number, hoisted: readonly number[] = []): CrumbTarget[] {
  const marks = new Set(hoisted);
  const crumbs: CrumbTarget[] = [];
  for (let i = 0; i < n; i += 1) {
    crumbs.push(marks.has(i) ? { nodeId: i * 10, hoisted: true } : { nodeId: i * 10 });
  }
  return crumbs;
}

/** The indices the strip would draw, in order, with `-1` standing for the ellipsis. */
function shownIndices(crumbs: readonly CrumbFacts[]): number[] {
  return trailSteps(crumbs).map((step) => (step.kind === 'crumb' ? step.index : -1));
}

/** Which of the drawn crumbs are joined to the one after them. */
function groupedIndices(crumbs: readonly CrumbFacts[]): number[] {
  return trailSteps(crumbs)
    .filter((step) => step.kind === 'crumb' && step.grouped)
    .map((step) => (step.kind === 'crumb' ? step.index : -1));
}

describe('what the trail draws', () => {
  it('draws nothing at all with no crumbs, which is the picker', () => {
    expect(trailSteps([])).toEqual([]);
  });

  it('draws every crumb of a short trail, with no ellipsis', () => {
    expect(shownIndices(trail(5))).toEqual([0, 1, 2, 3, 4]);
    expect(trailSteps(trail(5)).every((step) => step.kind === 'crumb')).toBe(true);
  });

  it('collapses the middle of a long one, keeping the disk and the last three', () => {
    // ⚠️ THE TWO ENDS ARE THE TWO FACTS A TRAIL EXISTS TO CARRY — which disk
    // this is, and what you are looking at. `docs/tasks.md` P1.1 requires the
    // truncation to happen in the middle by name.
    expect(shownIndices(trail(6))).toEqual([0, -1, 3, 4, 5]);
    expect(shownIndices(trail(9))).toEqual([0, -1, 6, 7, 8]);
  });

  it('counts the collapsed crumbs, because the ellipsis speaks that number', () => {
    const steps = trailSteps(trail(9));
    const elision = steps.find((step) => step.kind === 'elision');
    expect(elision).toEqual({ kind: 'elision', hidden: 5 });
    // The count is the members, not the runs: a hoisted pair is still two
    // places a user can go, and "3 more levels" would be a lie about a trail
    // that hid four.
    expect(trailSteps(trail(9, [6, 7])).find((s) => s.kind === 'elision')).toEqual({
      kind: 'elision',
      hidden: 5,
    });
  });

  it('joins a crumb to the next one when the map read through it', () => {
    // "Users › alex" is one tile on the map, so it is one cluster on the
    // strip. The mark is on the HEAD of each joined pair, which is what lets a
    // single adjacency rule in `styles/` reach both halves of any run.
    expect(groupedIndices(trail(3, [0]))).toEqual([0]);
    expect(groupedIndices(trail(4, [0, 1, 2]))).toEqual([0, 1, 2]);
    expect(groupedIndices(trail(4))).toEqual([]);
  });

  it('never joins the last crumb to anything, even if it is marked', () => {
    // Real data never marks it (`shared/ipc.ts` says why), so this is about
    // what the derivation does with a trail it did not build: there is no next
    // name for the cluster to be a claim about.
    expect(groupedIndices(trail(3, [2]))).toEqual([]);
  });

  it('never cuts through a joined pair, so no crumb loses its head', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE ELISION USED TO BE PURE ARITHMETIC AND THE RUNS DID NOT EXIST │
    // │  WHEN IT WAS WRITTEN. Keep the volume, keep the last three, drop the  │
    // │  rest — which can drop the HEAD of a pair whose target is kept, and   │
    // │  that renders as half of one step sitting next to an ellipsis         │
    // │  standing for the other half. The tail is extended backwards over the │
    // │  run boundary instead.                                                │
    // └───────────────────────────────────────────────────────────────────────┘
    // 7 crumbs would keep 4,5,6 — but 3 is the head of a pair with 4, so the
    // kept tail starts at 3 and the ellipsis stands for two crumbs instead.
    expect(shownIndices(trail(7, [3]))).toEqual([0, -1, 3, 4, 5, 6]);
    expect(trailSteps(trail(7, [3])).find((s) => s.kind === 'elision')).toEqual({
      kind: 'elision',
      hidden: 2,
    });
    // A run of three at the boundary walks the tail back three places.
    expect(shownIndices(trail(8, [3, 4, 5]))).toEqual([0, -1, 3, 4, 5, 6, 7]);
  });

  it('shows the whole trail when the run reaches the volume', () => {
    // A trail whose middle is ONE step of the map has no middle worth
    // collapsing — and crumb 0 is never eaten, because the disk is the other
    // end the trail exists to carry.
    expect(shownIndices(trail(8, [1, 2, 3, 4]))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(trailSteps(trail(8, [1, 2, 3, 4])).length).toBe(8);
  });

  it('does not join the disk to an ellipsis', () => {
    // Crumb 0 is marked, but its partner was collapsed away. A cluster is a
    // claim that two NAMES are one step, and there is no second name left.
    expect(groupedIndices(trail(9, [0]))).toEqual([]);
    // Its partner surviving is what makes it a cluster again.
    expect(groupedIndices(trail(5, [0]))).toEqual([0]);
  });
});

describe('where "up" goes', () => {
  it('is nowhere at the root, where there is nothing above', () => {
    expect(upTargetFrom([])).toBeNull();
    expect(upTargetFrom(trail(1))).toBeNull();
  });

  it('is the parent when the map read through nothing', () => {
    expect(upTargetFrom(trail(2))).toBe(0);
    expect(upTargetFrom(trail(4))).toBe(20);
  });

  it('skips the whole run the map drew as one tile', () => {
    // ⚠️ THE FAILURE THIS PREVENTS IS A DEAD KEY. Re-rooting to a crumb the
    // map read through redraws the identical picture, so the press costs a
    // layout and shows nothing — four times over a
    // Library/Application Support/Vendor/Data chain.
    expect(upTargetFrom(trail(4, [1, 2]))).toBe(0);
    expect(upTargetFrom(trail(5, [3]))).toBe(20);
  });

  it('stops at the volume when the whole trail is one read-through', () => {
    // The disk is a destination even then: it is where the picture is bounded
    // by the volume rather than by a folder.
    expect(upTargetFrom(trail(3, [0, 1]))).toBe(0);
    expect(upTargetFrom(trail(6, [0, 1, 2, 3, 4]))).toBe(0);
  });

  it('ignores a run that is not between here and the parent', () => {
    expect(upTargetFrom(trail(5, [0, 1]))).toBe(30);
  });

  it('answers a nodeId of 0 rather than nothing', () => {
    // The volume root IS arena index 0, so "no target" has to be `null` and
    // cannot be a falsy number — `main.ts` tests the answer, not its truthiness.
    const target = upTargetFrom([{ nodeId: 0 }, { nodeId: 7 }]);
    expect(target).toBe(0);
    expect(target).not.toBeNull();
  });
});

// --- Whether the ↑ control can be pressed ------------------------------------

describe('the up control"s disabled state', () => {
  it('is dead at the root and on the picker, where there is nowhere above', () => {
    // ⚠️ TWO FAILURES, NOT ONE, AND THEY LOOK IDENTICAL FROM THE OUTSIDE. A
    // LIVE control with nowhere to go is a press that does nothing, which is
    // how a user learns the app ignores them; a DISABLED one that did have
    // somewhere to go is a route that has silently closed. The derivation and
    // the destination therefore come from one function.
    expect(canGoUp([])).toBe(false);
    expect(canGoUp([{ nodeId: 0 }])).toBe(false);
    expect(canGoUp(new Store().get().crumbs)).toBe(false);
  });

  it('is live anywhere else', () => {
    expect(canGoUp(trail(2))).toBe(true);
    expect(canGoUp(trail(6))).toBe(true);
  });

  it('agrees with where "up" actually goes, on every trail either is asked about', () => {
    // The pin that keeps the pair honest as `upTargetFrom` grows rules: a
    // read-through run, a run reaching the volume, and a run that is not on the
    // way — all three are cases where the naive `crumbs.length > 1` answer and
    // the real one could come apart.
    const cases: CrumbTarget[][] = [
      [],
      trail(1),
      trail(2),
      trail(4, [1, 2]),
      trail(3, [0, 1]),
      trail(6, [0, 1, 2, 3, 4]),
      trail(5, [0, 1]),
    ];
    for (const crumbs of cases) {
      expect(canGoUp(crumbs), JSON.stringify(crumbs)).toBe(upTargetFrom(crumbs) !== null);
    }
  });
});

// --- How the row is built ---------------------------------------------------

describe('the crumb row"s two new ends', () => {
  const source = readFileSync(path.join(rendererDir, 'views', 'breadcrumb.ts'), 'utf8');
  const stripped = stripComments(source);

  it('makes the up control a real button with a real name', () => {
    // A quiet TREATMENT is what `.crumb-row__up` gives it; a <div> with a click
    // handler would be a control a screen reader cannot find and a keyboard
    // cannot reach. The name says what pressing it DOES — "up arrow" would be a
    // description of the picture on it.
    expect(stripped).toContain("document.createElement('button')");
    expect(stripped).toContain("up.className = 'crumb-row__up'");
    expect(stripped).toContain("up.setAttribute('aria-label', UP_NAME)");
    expect(source).toContain("const UP_NAME = 'Go up one level'");
  });

  it('starts the up control disabled, before any trail says otherwise', () => {
    // The view mounts before the first scan, where `crumbs` is empty and there
    // is nowhere above. A control that starts live and is corrected on the first
    // render is live for the whole of the picker.
    expect(stripped).toContain('up.disabled = true');
  });

  it('re-roots through upTargetFrom rather than through the second-to-last crumb', () => {
    // ⚠️ THE POINTER ROUTE AND THE KEYBOARD ROUTE MUST NOT DISAGREE. `main.ts`
    // resolves ⌘↑ with the same function; a button that walked back one crumb
    // would land on a step the map read THROUGH and redraw the identical
    // picture, which is indistinguishable from a dead control.
    expect(stripped).toContain('upTargetFrom(current?.crumbs ?? [])');
    expect(stripped).toContain('deps.actions.reroot(target)');
  });

  it('writes both ends of the row BEFORE the trail"s signature guard', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ A SOURCE TEST BECAUSE THE BUG WOULD BE IN A CONTROL FLOW, AND IT   │
    // │  IS THE `views/toolbar.ts` REGRESSION IN A SECOND FILE.               │
    // │                                                                      │
    // │  `render` returns early when the TRAIL has not changed, which is the  │
    // │  right question for the crumb list and the wrong one for the context  │
    // │  read-out: `store.ts` replaces the treemap wholesale "on every        │
    // │  re-root AND on every window resize", and a depth change, a resize or │
    // │  a colour-mode switch all leave `crumbs` byte-identical. Below the    │
    // │  guard, the size on the right would be the one from before the last   │
    // │  relayout, indefinitely — and it corrects itself on the next          │
    // │  navigation, which is why it would never be caught by hand.           │
    // └───────────────────────────────────────────────────────────────────────┘
    const renderAt = stripped.indexOf('render(state');
    expect(renderAt).toBeGreaterThan(-1);

    const contextAt = stripped.indexOf('setText(', renderAt);
    const guardAt = stripped.indexOf('if (next === signature) return', renderAt);
    const upAt = stripped.indexOf('up.disabled = nowhere', renderAt);
    expect(contextAt).toBeGreaterThan(-1);
    expect(guardAt).toBeGreaterThan(-1);
    expect(upAt).toBeGreaterThan(-1);
    expect(contextAt).toBeLessThan(guardAt);
    expect(upAt).toBeLessThan(guardAt);
  });
});

// --- The crumb row"s right end ----------------------------------------------

describe('what the context read-out is entitled to claim', () => {
  /**
   * A map the user ZOOMED INTO: a different root from the scan"s, 670 of the
   * 1,000 bytes `scanReady` measured, and — the part that matters — carrying an
   * `explodedSizeBytes` the read-out must not touch.
   *
   * ⚠️ THE FIELD IS ON EVERY FIXTURE BELOW ON PURPOSE. `MapFacts` no longer
   * declares it, so a `TreemapWire` handed over still has it and the function
   * still cannot see it; leaving it populated is what makes these tests
   * assertions about the CODE rather than about the fixture.
   */
  const map = (over: Partial<TreemapWire> = {}): TreemapWire => ({
    ...treemap([cell()], 670),
    rootId: 42,
    explodedSizeBytes: 500,
    explodedNodeId: 4_211,
    explodedName: 'alex',
    ...over,
  });

  /** The same scan, seen at its own root: the map IS everything that was scanned. */
  const wholeScan = (over: Partial<TreemapWire> = {}): TreemapWire =>
    map({ rootId: 0, rootSizeBytes: 1_000, ...over });

  it('says nothing at all before a map has landed', () => {
    expect(contextReadout(null, scanReady())).toEqual({ bytes: null, share: null });
    expect(contextText(contextReadout(null, scanReady()), 'Disk', formatBytes)).toBe('');
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THE DEFECT THIS REPLACES WAS PINNED HERE AS INTENDED BEHAVIOUR.      │
   * │                                                                          │
   * │  The old case read "takes the exploded folder"s bytes when the map        │
   * │  promoted one", on the argument that the read-out is about what the       │
   * │  canvas is mostly showing. Launch QA against a real 7.66M-node startup    │
   * │  volume showed what that prints: `Macintosh HD … 256 GB · 78% of        │
   * │  Macintosh HD` — the volume asserted to be 78% of itself — while the      │
   * │  status bar said `512 GB in view` about the same picture. Nothing on    │
   * │  that row names the promoted folder, so its bytes were read as the        │
   * │  volume"s.                                                               │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('reads the MAP"s own root, never the folder an explosion promoted', () => {
    const readout = contextReadout(map(), scanReady());
    expect(readout.bytes).toBe(670);
    expect(readout.bytes).not.toBe(500);
  });

  it('is the same number the status bar publishes as "in view"', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE TWO READ-OUTS ARE ON SCREEN AT ONCE — one at the top of the    │
    // │  window and one at the foot — so they cannot be allowed to describe    │
    // │  the same picture with two different sizes. This binds them to each    │
    // │  other rather than each to a constant, which is what makes it a        │
    // │  conservation assertion instead of two copies of one number.           │
    // └───────────────────────────────────────────────────────────────────────┘
    // The third is a map that never exploded at all — the field absent rather
    // than present-and-ignored, so both halves of the branch are walked.
    for (const wire of [map(), wholeScan(), treemap([cell()], 670)]) {
      const store = onResult();
      store.setTreemap(wire);
      const state = store.get();
      const line = statusLine(state);
      expect(line.kind).toBe('in-view');
      const inView = line.kind === 'in-view' ? line.bytes : -1;
      expect(contextReadout(state.treemap, state.scan).bytes).toBe(inView);
    }
  });

  it('divides by the SCAN"s total and never by the map"s own root', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE ONE ARITHMETIC THIS FILE EXISTS TO FORBID. The wire agent"s  │
    // │  warning, verbatim: "it is NOT necessarily 70% of `rootSizeBytes`      │
    // │  itself. The 70% test is applied to the DOMINANT CHILD; this is the    │
    // │  end of that child"s own read-through chain, each link of which holds  │
    // │  at least 90% of the last. A chain three links long therefore lands    │
    // │  at about two thirds of the root, and a header that asserted "this     │
    // │  folder is 70% of the map" from these two numbers would be printing    │
    // │  an arithmetic that does not hold."                                    │
    // │                                                                      │
    // │  The fixture is that shape: 500 of a 670-byte map root is 75%. The     │
    // │  670 is 67% of the 1,000 bytes the SCAN measured, and only that is a   │
    // │  fact. Asserting the first is absent is half the test; the other half  │
    // │  is that `MapFacts` cannot reach the numerator at all.                 │
    // └───────────────────────────────────────────────────────────────────────┘
    const readout = contextReadout(map(), scanReady());
    expect(readout.share).toBeCloseTo(67, 6);
    expect(readout.share).not.toBeCloseTo(74.63, 1);
    expect(contextText(readout, 'Macintosh HD', formatBytes)).toContain('67% of Macintosh HD');
  });

  it('never names the field it must not divide', () => {
    // ⚠️ GOTCHA 12"S INSTRUMENT, POINTED AT AN ABSENCE. A comment saying "do not
    // divide these" survives exactly as long as the next person reads it; an
    // interface that does not declare the field means the pair cannot be joined
    // by a hand that only holds one of them. The source read as TEXT is what
    // makes that structural rather than aspirational.
    const source = stripComments(
      readFileSync(path.join(rendererDir, 'views', 'breadcrumb.ts'), 'utf8'),
    );
    expect(source).not.toContain('explodedSizeBytes');
    expect(source).toContain('rootSizeBytes');
  });

  it('names what was divided by, rather than saying "of disk"', () => {
    // `views/inspector.ts` made the same call one panel over: after a re-root the
    // map"s root is a FOLDER, and "of disk" is a claim about the volume that the
    // number is not a percentage of. Here it would be wrong twice — the
    // denominator is bytes in USE rather than capacity, and on a folder scan it
    // is not a disk at all.
    const text = contextText(contextReadout(map(), scanReady()), 'Work', formatBytes);
    expect(text).toContain('of Work');
    expect(text).not.toContain('of disk');
  });

  it('shows the bytes alone when the two halves are about different snapshots', () => {
    // ⚠️ NOT PARANOIA. `main/scan-service.ts`: "a subtree rescan REPLACES the
    // whole held snapshot", so `volumeUsedBytes` then describes the subtree —
    // and between one landing and the other the map and the reconciliation are
    // about different trees. A percentage across that seam is the plausible
    // wrong number AGENTS.md says costs somebody a day.
    const readout = contextReadout(map({ scanId: 'scan-2' }), scanReady());
    expect(readout.bytes).toBe(670);
    expect(readout.share).toBeNull();
    expect(contextText(readout, 'Macintosh HD', formatBytes)).toBe(formatBytes(670));
  });

  it('shows the bytes alone when there is no reconciliation to divide by', () => {
    const readout = contextReadout(map(), null);
    expect(readout.share).toBeNull();
    expect(contextText(readout, 'Macintosh HD', formatBytes)).toBe(formatBytes(670));
  });

  it('shows the bytes alone rather than a percentage of nothing', () => {
    // A container that could not be measured is `0`, and `x / 0` is either
    // `Infinity` or a `0%` that looks like an answer. `lib/speech.ts` refuses a
    // non-finite figure; this refuses earlier, which is cheaper and clearer.
    const readout = contextReadout(map(), {
      scanId: 'scan-1',
      rootId: 0,
      volumeUsedBytes: 0,
    });
    expect(readout.share).toBeNull();
  });

  it('says nothing about a share when the map IS the whole scan', () => {
    // ⚠️ THE INSPECTOR"S RULE, ARRIVING HERE. That panel hides its root
    // percentage "when the parent IS the root, where the two would say the same
    // thing twice". A map sitting on the whole of what was scanned is the same
    // case: the trail already says where you are, and ">99% of Macintosh HD"
    // beside it has to be read to learn nothing.
    const readout = contextReadout(wholeScan(), scanReady());
    expect(readout.bytes).toBe(1_000);
    expect(readout.share).toBeNull();
    expect(contextText(readout, 'Macintosh HD', formatBytes)).toBe(formatBytes(1_000));
  });

  it('refuses that share by IDENTITY, so a byte of drift cannot revive it', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE REFUSAL THAT USED TO BE ARITHMETIC. `bytes >= total` catches │
    // │  a percentage of a thing against itself only while the two numbers     │
    // │  are exactly equal — and a residual recomputed a byte low turns the    │
    // │  refusal into `>99% of Macintosh HD`, which is the same falsehood      │
    // │  CLAMPED INTO LOOKING SENSIBLE. The map"s root and the scan"s root are │
    // │  the same NODE here, and that is the fact the refusal is taken from.   │
    // └───────────────────────────────────────────────────────────────────────┘
    const drifted = contextReadout(wholeScan({ rootSizeBytes: 999 }), scanReady());
    expect(drifted.bytes).toBe(999);
    expect(drifted.share).toBeNull();
    expect(contextText(drifted, 'Macintosh HD', formatBytes)).toBe(formatBytes(999));
    expect(contextText(drifted, 'Macintosh HD', formatBytes)).not.toContain('%');
  });

  it('states the size in the one voice every other number in the app uses', () => {
    // One decimal, a space before the unit, never raw bytes — and it comes from
    // the engine"s own `formatBytes` rather than from arithmetic here, so the
    // row and the status bar under it cannot print one number two ways.
    const text = contextText(contextReadout(map(), scanReady()), 'Disk', formatBytes);
    expect(text.startsWith(formatBytes(670))).toBe(true);
    expect(text).toContain(' · ');
  });

  it('drops the share rather than printing one with nothing to be a share OF', () => {
    // `percentLine` is empty for a nameless denominator, and a bare `67%` is a
    // figure about nothing — the failure the inspector spends a box avoiding.
    const readout = contextReadout(map(), scanReady());
    expect(contextText(readout, '', formatBytes)).toBe(formatBytes(670));
    expect(contextText(readout, '   ', formatBytes)).toBe(formatBytes(670));
  });
});

// --- The status bar's left slot ----------------------------------------------

describe('the volume beside "All disks"', () => {
  const source = readFileSync(path.join(rendererDir, 'views', 'status-bar.ts'), 'utf8');
  const stripped = stripComments(source);

  it('reads the volume through the same derivation the toolbar uses', () => {
    // ⚠️ THE ASSERTION IS THE IMPORT, NOT THE STRING. This is the THIRD surface
    // that answers "which disk is this" — the toolbar names it, the trail's
    // first crumb names it — and a fourth spelling of `crumbs[0]?.name ?? ''`
    // would be a third place that can disagree for the frame after a scan
    // lands. `views/breadcrumb.ts` proposed sharing the accessor for exactly
    // this reason.
    expect(stripped).toContain("import { volumeName } from './toolbar.js'");
    expect(stripped).toContain('setText(volume, volumeName(state.crumbs))');
    expect(stripped).not.toContain('crumbs[0]');
  });

  it('is a label rather than a second control in that slot', () => {
    // `#back-to-picker` performs an action; the volume is where you already
    // are, and a button whose only possible outcome is nothing happening is the
    // failure `views/breadcrumb.ts` spends a box on for the CURRENT crumb.
    expect(stripped).toContain("document.createElement('span')");
    expect(stripped).toContain("volume.className = 'status-bar__volume'");
    expect(stripped).not.toMatch(/volume\.addEventListener/);
    // ⚠️ AND IT IS NOT HIDDEN FROM THE ACCESSIBILITY TREE. A visible name that a
    // screen reader cannot reach is the failure this product is built against;
    // the fact that the trail says the same word is a copy question for the
    // design owner rather than a licence to make the screen and the speech
    // disagree.
    expect(stripped).not.toMatch(/volume\.setAttribute\('aria-hidden'/);
  });

  it('is placed after the button, so reading order is the crumb order', () => {
    // The way OUT before the place you are in, which is how every other trail
    // in this app reads. Built by the view rather than placed in the markup for
    // `views/toolbar.ts`'s reason: markup holding a volume name holds an empty
    // one at boot and a stale one for the whole of the first paint after a scan.
    expect(stripped).toContain('el(IDS.backToPicker).after(volume)');
  });

  it('writes the name BEFORE the early return, so it clears on the way out', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ `views/toolbar.ts`'s REGRESSION READ THE OTHER WAY ROUND, AND IT   │
    // │  IS A SOURCE TEST BECAUSE THE BUG WOULD BE IN A CONTROL FLOW.         │
    // │                                                                      │
    // │  Below the return, the name survives a trip back to the picker — so    │
    // │  choosing a SECOND disk paints the FIRST one's name beside "All disks" │
    // │  for the frame between the screen switching and the new trail landing. │
    // │  `volumeName([])` is `''`, so the write ABOVE the return is what       │
    // │  empties the slot rather than leaving it stale.                        │
    // └───────────────────────────────────────────────────────────────────────┘
    const renderAt = stripped.indexOf('render(state');
    expect(renderAt).toBeGreaterThan(-1);
    const writeAt = stripped.indexOf('setText(volume', renderAt);
    const returnAt = stripped.indexOf('if (!onResult) return', renderAt);
    expect(writeAt).toBeGreaterThan(-1);
    expect(returnAt).toBeGreaterThan(-1);
    expect(writeAt).toBeLessThan(returnAt);
  });

  it('is empty on the picker, where there is no disk to name', () => {
    // The same value the toolbar shows there, from the same function — an empty
    // string rather than a placeholder, because a placeholder in a hidden bar
    // says something wrong.
    expect(volumeName(new Store().get().crumbs)).toBe('');
  });
});

// --- Which line the status bar is saying ------------------------------------

describe('the status line', () => {
  it('says nothing on the picker', () => {
    const store = new Store();
    expect(statusLine(store.get())).toEqual({ kind: 'silent' });
  });

  it('says nothing on a result screen with no map yet', () => {
    expect(statusLine(onResult().get())).toEqual({ kind: 'silent' });
  });

  it('reports what is in view once a map has landed', () => {
    const store = onResult();
    store.setTreemap(treemap([cell({ sizeBytes: 1_000 })], 1_000));
    expect(statusLine(store.get())).toEqual({ kind: 'in-view', bytes: 1_000 });
  });

  it('reports a selection ahead of what is in view', () => {
    const store = onResult();
    store.setTreemap(
      treemap([
        cell({ nodeId: 0, sizeBytes: 1_000 }),
        cell({ nodeId: 7, parentCell: 0, depth: 1, sizeBytes: 400 }),
      ]),
    );
    store.setSelection([7]);
    expect(statusLine(store.get())).toEqual({ kind: 'selection', count: 1, bytes: 400 });
  });

  it('reports a running scan ahead of everything else', () => {
    // A rescan replaces the map that is on screen, so a description of what is
    // in view is about to stop being true. Decision 5 puts the counters here.
    const store = onResult();
    store.setTreemap(treemap([cell({ sizeBytes: 1_000 })]));
    store.watchScan('job-1', 'scan');
    store.applyProgress(progress());
    const line = statusLine(store.get());
    expect(line.kind).toBe('scanning');
  });

  it('drops back to what is in view when the scan ends', () => {
    const store = onResult();
    store.setTreemap(treemap([cell({ sizeBytes: 1_000 })], 1_000));
    store.watchScan('job-1', 'scan');
    store.applyProgress(progress());
    store.applyJob({
      jobId: 'job-1',
      kind: 'scan',
      state: 'done',
      startedAt: '2026-08-16T00:00:00.000Z',
    });
    expect(statusLine(store.get())).toEqual({ kind: 'in-view', bytes: 1_000 });
  });
});

// --- What a selection comes to ----------------------------------------------

/** Cells shaped for the arithmetic, without the wire's fifteen other fields. */
function facts(over: Partial<CellFacts> = {}): CellFacts {
  return { nodeId: 0, parentCell: -1, sizeBytes: 0, kind: 'node', ...over };
}

describe('the selection total', () => {
  const root = facts({ nodeId: 0, sizeBytes: 1_000 });
  const folder = facts({ nodeId: 1, parentCell: 0, sizeBytes: 600 });
  const inside = facts({ nodeId: 2, parentCell: 1, sizeBytes: 250 });
  const other = facts({ nodeId: 3, parentCell: 0, sizeBytes: 400 });
  const map = [root, folder, inside, other];

  it('adds up disjoint tiles', () => {
    expect(selectionTotal(map, [1, 3])).toEqual({ count: 2, bytes: 1_000 });
  });

  it('counts a selected child inside a selected parent exactly once', () => {
    // ⚠️ THE HONEST-ACCOUNTING RULE, IN A STATUS BAR. Summing both would report
    // more bytes than deleting everything ticked would free — the over-count
    // the research measured in the incumbent's own rows, on the one line
    // telling somebody what they are about to remove.
    expect(selectionTotal(map, [1, 2])).toEqual({ count: 2, bytes: 600 });
  });

  it('counts a grandchild once too, however deep the chain', () => {
    const deep = facts({ nodeId: 4, parentCell: 2, sizeBytes: 100 });
    expect(selectionTotal([...map, deep], [1, 4])).toEqual({ count: 2, bytes: 600 });
  });

  it('refuses to state bytes when a selected node is not in this map', () => {
    // The selection SURVIVES a re-root (ruling 3), so this is the ordinary
    // case rather than an error one: a sum over "the ones still visible" is a
    // smaller number printed in the same voice as a complete one.
    expect(selectionTotal(map, [1, 99])).toEqual({ count: 2, bytes: null });
  });

  it('refuses to state bytes when there is no map at all', () => {
    expect(selectionTotal(null, [1])).toEqual({ count: 1, bytes: null });
  });

  it('ignores the fold and the hidden-space tile', () => {
    // Both carry the PARENT's id in the engine and `-1` on the wire, so
    // counting them would either double-count a parent or add bytes nobody
    // selected.
    const fold = facts({ nodeId: 1, parentCell: 0, sizeBytes: 50, kind: 'smaller' });
    const hidden = facts({ nodeId: 1, parentCell: 0, sizeBytes: 70, kind: 'hidden' });
    expect(selectionTotal([root, folder, fold, hidden], [1])).toEqual({
      count: 1,
      bytes: 600,
    });
  });

  it('counts a repeated id once', () => {
    expect(selectionTotal(map, [1, 1])).toEqual({ count: 1, bytes: 600 });
  });

  it('is zero for an empty selection', () => {
    expect(selectionTotal(map, [])).toEqual({ count: 0, bytes: 0 });
  });

  it('terminates on a cyclic parent chain rather than hanging the renderer', () => {
    // A payload that reached here having passed main's validation is still a
    // payload this view did not build, and a cycle would spin a frame forever.
    // The cycle here is between two UNSELECTED ancestors, so the honest answer
    // is the selected tile's own size — the hop budget is what makes there be
    // an answer at all.
    const selected = facts({ nodeId: 10, parentCell: 1, sizeBytes: 10 });
    const loopA = facts({ nodeId: 11, parentCell: 2, sizeBytes: 20 });
    const loopB = facts({ nodeId: 12, parentCell: 1, sizeBytes: 30 });
    expect(selectionTotal([selected, loopA, loopB], [10])).toEqual({ count: 1, bytes: 10 });
  });

  it('treats a tile that is its own ancestor as one tile, not two', () => {
    // The degenerate cycle: a `parentCell` chain that leads back to the
    // selected cell. Skipping it is the same rule as the nested case — its
    // bytes are already inside the ancestor's, and the ancestor is itself.
    const selfParented = facts({ nodeId: 10, parentCell: 0, sizeBytes: 10 });
    expect(selectionTotal([selfParented], [10])).toEqual({ count: 1, bytes: 0 });
  });
});

// --- The line, in words -----------------------------------------------------

describe('the status line in words', () => {
  it('says nothing when there is nothing to say', () => {
    expect(statusText({ kind: 'silent' }, formatBytes)).toBe('');
  });

  it('reuses the picker"s scan sentence rather than writing a second one', () => {
    const counters = progress({ entries: 1_204_318, bytes: 84_200_000_000, denied: 12 });
    expect(statusText({ kind: 'scanning', counters }, formatBytes)).toBe(
      scanMetaLine(counters, formatBytes),
    );
  });

  it('states what is in view', () => {
    expect(statusText({ kind: 'in-view', bytes: 12_400_000_000 }, formatBytes)).toBe(
      '12.4 GB in view',
    );
  });

  it('states a selection with its bytes', () => {
    expect(
      statusText({ kind: 'selection', count: 3, bytes: 18_400_000_000 }, formatBytes),
    ).toBe('3 selected · 18.4 GB');
  });

  it('drops the byte clause rather than guessing at it', () => {
    expect(statusText({ kind: 'selection', count: 3, bytes: null }, formatBytes)).toBe(
      '3 selected',
    );
  });

  it('groups a large count the way every other number in the app is grouped', () => {
    expect(statusText({ kind: 'selection', count: 12_400, bytes: null }, formatBytes)).toBe(
      '12,400 selected',
    );
  });
});

// --- The docked Full Disk Access band ---------------------------------------

describe('the docked band, once it can be put down', () => {
  const source = stripComments(readFileSync(path.join(rendererDir, 'views', 'feedback.ts'), 'utf8'));

  it('shows only while the condition holds and the user has not dismissed it', () => {
    expect(showFdaBand(true, false)).toBe(true);
    expect(showFdaBand(true, true)).toBe(false);
    expect(showFdaBand(false, false)).toBe(false);
    expect(showFdaBand(false, true)).toBe(false);
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ TWO INPUTS, AND THE THIRD ONE'S ABSENCE IS NOW AN ASSERTION.         │
   * │                                                                          │
   * │  A third parameter shipped briefly on this branch: the band stood down    │
   * │  wherever the map's hidden-space tile could carry the notice. Reversed on │
   * │  accessibility grounds — the tile is `fillText` on a canvas that ruling 9 │
   * │  gives one `role="img"` sentence and no per-tile elements, so handing the │
   * │  disclosure to it replaced the only focusable, AT-perceivable carrier     │
   * │  with pixels.                                                            │
   * │                                                                          │
   * │  The reasoning is preserved as a comment in `views/feedback.ts` because   │
   * │  it is subtle and somebody will re-derive it. This is what stops them     │
   * │  re-BUILDING it without a second decision: the gate takes exactly two     │
   * │  arguments and the band's arity is pinned.                                │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ WHAT THE BAND PRINTS, AND THE REASON THIS IS A TEST AT ALL.          │
   * │                                                                          │
   * │  The band used to print `bodyFor('permission-denied')` — the REFUSAL      │
   * │  SHEET's 130-character paragraph — and in a chrome strip that sentence    │
   * │  WAS the height: two lines at the shipped window, three at the minimum.   │
   * │  Reverting to it would be a one-word edit that no other test notices and  │
   * │  that looks like a tidy-up towards a shared string.                       │
   * │                                                                          │
   * │  ⚠️ AND THE HUMAN PASS CANNOT CATCH IT EITHER, which is what makes this   │
   * │  worth pinning rather than leaving to M7. `docs/accessibility.md`'s       │
   * │  fourteen-step VoiceOver script reaches the band at step 5 and checks     │
   * │  only that its two buttons are named `Open System Settings` and           │
   * │  `Dismiss` — NO step in the script reads the band's sentence at all. So   │
   * │  between this assertion and a human tester there is nothing.              │
   * │                                                                          │
   * │  The two strings are not interchangeable and the difference is not        │
   * │  length: `fdaBandBody` leads with the SIZE, which the hidden-space tile   │
   * │  leaves to its area — and area is the one channel a screen-reader user    │
   * │  does not have.                                                          │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('prints the strip"s own sentence, not the sheet"s paragraph', () => {
    const renderAt = source.indexOf('function renderFdaBanner');
    expect(renderAt).toBeGreaterThan(-1);
    const band = source.slice(renderAt, source.indexOf('\n  }', renderAt));

    expect(band).toContain("setBanner('fda', fdaBandBody(");
    // ⚠️ THE NEGATIVE IS THE HALF THAT BITES. Without it, a band that printed
    // BOTH — or that fell back to the sheet's paragraph — would still pass.
    expect(band, 'the band is back to the refusal sheet"s paragraph').not.toContain('bodyFor(');
    // And it formats through the READ voice. `formatBytesSpoken` here would put
    // "seven hundred and forty point five gee bee" on a 37px strip.
    expect(band).toContain('readBytes(');
    expect(source).toContain('const readBytes = deps.formatBytes ?? formatBytes;');
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE CAUTION DOT IS THE DOCKED KEY'S ALONE, AND THE NEGATIVE HALF IS    │
   * │  WHAT THIS TEST IS FOR.                                                   │
   * │                                                                          │
   * │  `.status-banner > .banner` sets `border: 0`, which takes the 3px leading │
   * │  severity edge off the band — so after the card chrome came off, the one  │
   * │  strip in the window saying bytes are missing carried no severity mark at │
   * │  all. The dot gives that back. What must NOT happen is it leaking into    │
   * │  the three floating keys, which still have their edge: a dot AND a bar on │
   * │  one card is two marks for one condition.                                │
   * │                                                                          │
   * │  ⚠️ AND IT IS `aria-hidden` RATHER THAN LABELLED. A bare `<span>` computes │
   * │  to `role="generic"`, which is NAME-PROHIBITED — an `aria-label` on it     │
   * │  would be present, testable and IGNORED, which is Gotcha 15b exactly. The │
   * │  positive assertion here would pass on a labelled span, so the negative   │
   * │  is the one carrying the rule.                                           │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('marks the band as a caution without labelling the mark', () => {
    const dotAt = source.indexOf('function renderBannerDot');
    expect(dotAt, 'renderBannerDot is gone').toBeGreaterThan(-1);
    const dot = source.slice(dotAt, source.indexOf('\n  }', dotAt));

    // The docked key only — the floating three keep their 3px edge and get none.
    expect(dot, 'the dot is no longer gated on the docked key').toContain(
      'if (key !== DOCKED_KEY) return;',
    );
    expect(dot).toContain("dot.className = 'banner__dot'");
    // ⚠️ THE NEGATIVE HALF: name-prohibited role, so a label here is silent.
    expect(dot).toContain("dot.setAttribute('aria-hidden', 'true')");
    expect(dot, 'the dot took an aria-label, which its role cannot publish').not.toContain(
      'aria-label',
    );
    // Prepended, so the row is dot -> sentence -> buttons whether the text node
    // already existed or is about to be appended below it.
    expect(dot, 'the dot is appended, so it lands after the sentence').toContain('node.prepend(');

    // And it is actually wired into the render path rather than merely defined.
    expect(source).toContain('renderBannerDot(key, node);');
  });

  it('takes no input from the map, at any root', () => {
    expect(showFdaBand.length, 'showFdaBand grew an argument').toBe(2);
    expect(source).not.toContain('fdaTileSpeaks(');
    // The band's render path must not consult the layout at all. A re-root
    // changes the map and changes nothing about whether bytes are missing.
    const renderAt = source.indexOf('function renderFdaBanner');
    expect(renderAt).toBeGreaterThan(-1);
    const band = source.slice(renderAt, source.indexOf('\n  }', renderAt));
    expect(band, 'the band is gated on the map again').not.toContain('state.treemap');
  });

  it('gates the band and nothing else', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE DERIVATION IS UNTOUCHED, AND THAT IS THE HONESTY ARGUMENT.     │
    // │                                                                      │
    // │  `fdaShortfall` still asks the same three questions, so the shortfall │
    // │  goes on being TRUE after a dismissal — the announcement still        │
    // │  fires, the hatched hidden-space tile is still on the map, and the    │
    // │  Full Disk Access panel in Settings still explains the whole of it.   │
    // │  What the user put down is a standing notice in the chrome.           │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(source).toContain('state.fda !== null && !state.fda.granted');
    expect(source).toContain('scan.hiddenBytes > 0');
    expect(source).toContain('showFdaBand(fdaShortfall(state), fdaBandDismissed)');
    // The announcer never consults the flag: a dismissed band is a visual
    // decision, and a listener who never saw it is owed the same sentence.
    const announceAt = source.indexOf('function announceTransitions');
    expect(announceAt).toBeGreaterThan(-1);
    expect(source.slice(announceAt)).not.toContain('fdaBandDismissed');
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THE HIGHEST-RISK REGRESSION IN THIS AREA, AND TYPESCRIPT CANNOT SEE  │
   * │  IT. A "remove the FDA band code from feedback.ts" sweep takes             │
   * │  `fdaShortfall` and its announcer call site TOGETHER — the predicate and   │
   * │  its last consumer leave in one edit, so nothing is unused and nothing is  │
   * │  unreferenced and the build is clean. What goes with them is the ONLY      │
   * │  spoken disclosure of the shortfall.                                       │
   * │                                                                          │
   * │  It matters more now than it did. The visual notice has been handed to     │
   * │  the hidden-space tile wherever that tile exists — and the tile is         │
   * │  `fillText` on a canvas that `docs/accessibility.md` ruling 9 gives ONE    │
   * │  `role="img"` sentence and no per-tile accessibility elements. The tile    │
   * │  speaks to eyes only. Whatever the band does, this block is what a         │
   * │  VoiceOver user is told, so it takes neither of the band's two             │
   * │  suppressions.                                                            │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('speaks the shortfall from the same predicate, gated by neither of the band"s inputs', () => {
    const announceAt = source.indexOf('function announceTransitions');
    expect(announceAt).toBeGreaterThan(-1);
    const spoken = source.slice(announceAt);

    // 1. The predicate still exists and the announcer still asks it. A sweep
    //    that deletes `fdaShortfall` deletes this call with it.
    expect(source).toContain('function fdaShortfall');
    expect(spoken, 'the announcer no longer asks whether there is a shortfall').toContain(
      'fdaShortfall(state)',
    );

    // 2. And it still SAYS something — the same sentence the band carries, so
    //    the reader and the listener get one answer. A block that computed the
    //    shortfall and pushed nothing would satisfy 1 alone.
    expect(spoken, 'the shortfall is computed and never spoken').toContain(
      "said.push(bodyFor('permission-denied'))",
    );
    expect(spoken).toContain('spokenFdaShortfall');

    // 3. ⚠️ AND THE SHORTFALL BLOCK ITSELF IS GATED ON NOTHING BUT THE
    //    SHORTFALL. Scoped to that block rather than to the whole announcer,
    //    because `announceTransitions` reads `state.treemap` a few lines above
    //    for a legitimate reason — the re-root sentence — and an assertion over
    //    the whole function would be asserting that a different feature does
    //    not exist.
    //
    //    The band is unconditional again, so nothing here is gated today. The
    //    assertion outlives that decision: it is what stops the band's gating
    //    being reopened and quietly extended over the announcer, which is how a
    //    zoom would come to silence the disclosure for somebody who cannot see
    //    either surface.
    const fdaAt = spoken.indexOf('const shortfall = fdaShortfall(state);');
    expect(fdaAt, 'the shortfall block has moved or gone').toBeGreaterThan(-1);
    const fdaBlock = spoken.slice(fdaAt, spoken.indexOf('const collector', fdaAt));
    expect(fdaBlock, 'the spoken shortfall must not depend on the map').not.toContain('treemap');
    expect(fdaBlock, 'nor on where it is rooted').not.toContain('rootId');
    expect(fdaBlock, 'nor on the band being visible').not.toContain('Dismissed');

    // 4. The predicate is asked in exactly two places — once for the band, once
    //    here — so neither can be removed without this count moving.
    expect(source.match(/fdaShortfall\(state\)/g) ?? []).toHaveLength(2);
  });

  it('is dismissed once and for the session, with nothing that puts it back', () => {
    // ⚠️ THE REGRESSION TO FEAR IS A RESET, NOT A MISSING BUTTON. "Hide it,
    // then bring it back on the next scan" is the shape of a notice that was
    // never dismissed at all, and it would arrive as an innocent-looking line
    // in `applyScanReady`'s neighbourhood rather than as a change here.
    expect(source).toContain('let fdaBandDismissed = false;');
    expect(source.match(/fdaBandDismissed = true/g) ?? []).toHaveLength(1);
    expect(source.match(/fdaBandDismissed = false/g) ?? []).toHaveLength(1);
  });

  it('leaves the way to fix it exactly where it was, and demotes only its paint', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE COUNT IS STILL ONE, AND WHAT IT MEANS HAS CHANGED. It used to  │
    // │  mean "this file holds the app's only route to the Full Disk Access    │
    // │  pane"; there are now three, and the other two are deliberately not    │
    // │  here. `views/treemap.ts` dispatches the same action from a click      │
    // │  anywhere in a hidden tile carrying `Grant access`, and                │
    // │  `views/settings.ts` carries it behind the real focusable button that  │
    // │  ⌘, reaches. So ONE now means "the band offers the route exactly once  │
    // │  and did not grow a second copy of somebody else's" — a second match   │
    // │  in this file would be the band re-implementing the tile's route or    │
    // │  the sheet's, which is how two surfaces come to disagree about what    │
    // │  pressing them does.                                                   │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(source.match(/openFdaSettings\(\)/g) ?? []).toHaveLength(1);
    expect(source).toContain("action.token === 'open-fda-settings'");

    // ⚠️ AND THE BUTTON IS NO LONGER PRIMARY. `actionsFor('permission-denied')`
    // still marks its action `primary: true` — right on the refusal sheet,
    // where it IS the point of the screen — and the band declines it, because
    // an `--accent` fill made a standing notice the brightest object in a
    // window whose subject is a field of coloured rectangles. `docs/design.md`
    // caps primary at "at most one per view" and the rail already declines its
    // own on the argument that inspecting is not an action.
    expect(source, 'the band must not paint an accent fill').not.toContain('btn--primary');
    expect(source).toContain("button.className = 'banner__action btn'");
    // The quiet tier stays: it is the dismiss button, and it is not a fill.
    expect(source).toContain('btn--quiet');
  });

  it('names its dismiss button from the copy module, and spells the name twice', () => {
    // A sentence in a view is the bug `renderer-copy.test.ts` exists to catch,
    // so the label comes from `lib/`. The accessible name is separate because
    // "Dismiss, button" tells a screen-reader user nothing about WHAT goes.
    expect(source).toContain('FDA_BAND_DISMISS.label');
    expect(source).toContain('FDA_BAND_DISMISS.ariaLabel');
    // A real button in the quiet tier, not an unnamed corner glyph.
    expect(source).toContain("dismiss.type = 'button'");
    expect(source).toContain('btn--quiet');
  });
});

// --- Where the chrome's colour is decided ------------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE ACCENT IS DECIDED IN ONE FILE, AND NOTHING WAS HOLDING THAT.     │
 * │                                                                          │
 * │  `docs/design.md` licenses the accent for four jobs and the style-        │
 * │  reference pass (ruling 21) added the fourth — the crumb row's ↑ — which  │
 * │  is the first time a chrome control's INK became a documented decision    │
 * │  rather than a stylesheet detail. The whole of that ruling rests on the   │
 * │  colour being in `styles/` where the firewall sweep in                    │
 * │  `renderer-styles.test.ts` can see it: an accent written from a view is   │
 * │  an accent no colour test in this repo looks at.                          │
 * │                                                                          │
 * │  `views/toolbar.ts` states the rule at the mode buttons — "A CLASS,       │
 * │  NEVER AN INLINE STYLE … an inline style here would be a second place     │
 * │  the accent is decided" — and it was a comment. All four chrome views     │
 * │  already obey it; this is what keeps them obeying it, and it is the       │
 * │  cheap half of Gotcha 12 (a second source of truth that only fires where  │
 * │  no test can see it).                                                     │
 * │                                                                          │
 * │  ⚠️ IT SWEEPS ALL FOUR CHROME VIEWS AND EXEMPTS NONE OF THEM, WHICH IS    │
 * │  DELIBERATE AFTER GOTCHA 17's SIXTH SHAPE: the sweep that exempted        │
 * │  `main.ts` was the only test that would have caught the 8px hover         │
 * │  offset. The scope here is exactly `views/*` in this agent's pathspec;    │
 * │  `views/treemap.ts` and `views/inspector.ts` are NOT covered by this      │
 * │  clause and must not be read as covered — the map paints its own fills    │
 * │  from tokens it reads at runtime (that is its whole fallback              │
 * │  enumeration, `renderer-treemap.test.ts`), and the rail sets a per-row    │
 * │  custom property. Those two are covered by their own agents' sweeps.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the chrome decides no colour of its own', () => {
  const CHROME_VIEWS = ['toolbar.ts', 'breadcrumb.ts', 'status-bar.ts', 'feedback.ts'];

  /** Source with comments removed — a hex in a comment is a citation, not a paint. */
  const bodies = CHROME_VIEWS.map((file) => ({
    file,
    code: stripComments(readFileSync(path.join(rendererDir, 'views', file), 'utf8')),
  }));

  it('writes no inline style and reaches for no custom property', () => {
    // ⚠️ THE NEGATIVE HALF IS THE WHOLE TEST. There is nothing positive to
    // assert — the correct number of inline styles is zero — so what makes this
    // fire is that it names every MECHANISM rather than the obvious one. A
    // sweep for `.style.color` passes a view setting `cssText`, and a sweep for
    // both passes `Object.assign(el.style, { color })`, so the property access
    // itself is what is refused: `.style` reached for at all, in any shape.
    const offenders: string[] = [];
    for (const { file, code } of bodies) {
      for (const [what, pattern] of [
        ['the style object', /\.style\b/],
        ['setProperty', /\bsetProperty\s*\(/],
        ['a style attribute', /setAttribute\(\s*['"]style['"]/],
      ] as const) {
        if (pattern.test(code)) offenders.push(`${file}: ${what}`);
      }
    }
    expect(
      offenders,
      'a chrome view is painting from TypeScript — the colour tests cannot see it there',
    ).toEqual([]);
  });

  it('carries no colour literal, so no chrome colour can drift from tokens.css', () => {
    // Hex, rgb()/rgba(), hsl()/hsla() and any `var(--…)` string. The last one is
    // the interesting member: a view that merely NAMES a token in a string is a
    // view that has an opinion about which token a control takes, and ruling 21
    // put exactly that opinion in `docs/design.md` and `styles/` instead.
    const offenders: string[] = [];
    for (const { file, code } of bodies) {
      for (const [what, pattern] of [
        ['a hex colour', /#[0-9a-fA-F]{3,8}\b/],
        ['an rgb()/hsl() literal', /\b(?:rgba?|hsla?)\s*\(/],
        ['a var(--…) reference', /var\(\s*--/],
      ] as const) {
        if (pattern.test(code)) offenders.push(`${file}: ${what}`);
      }
    }
    expect(
      offenders,
      'the chrome names a colour in TypeScript — `styles/` is where that is decided',
    ).toEqual([]);
  });

  /**
   * ⚠️ THE ↑'s LIVE/DEAD DISTINCTION IS THE `disabled` PROPERTY AND MAY NOT
   * BECOME A CLASS.
   *
   * Ruling 21 makes this control's ink carry a FACT — the accent means "there
   * is somewhere to go" — and both halves of that are hung off `:disabled`:
   * `base.css`'s global dimming, and the `.crumb-row__up:disabled` ink that
   * keeps a dead arrow from reading as accent-coloured-but-inert. A view that
   * marked the dead state with a class instead would leave both selectors
   * matching nothing, and the arrow would sit there violet and unpressable —
   * which is the failure the ruling names, arrived at from the TypeScript side.
   *
   * The `disabled` property is also the only one of the two that reaches the
   * accessibility tree, so a class-based dead state is silent as well as wrong.
   */
  it('keeps the up control"s dead state on the property, not on a class', () => {
    const code = stripComments(readFileSync(path.join(rendererDir, 'views', 'breadcrumb.ts'), 'utf8'));
    expect(code).toContain('up.disabled = nowhere');
    // The negative half: no class, no data attribute, no aria-disabled — each of
    // which would look like a dead control and be a live one.
    expect(code, 'the dead state moved onto a class').not.toMatch(/\bup\.classList\b/);
    expect(code, 'the dead state moved onto a class').not.toMatch(/setClass\(\s*up\b/);
    expect(code, 'aria-disabled is a claim without a behaviour').not.toMatch(
      /up\.setAttribute\(\s*['"]aria-disabled['"]/,
    );
  });
});

// --- The voice --------------------------------------------------------------

describe('the copy the chrome composes', () => {
  // ⚠️ `MODE_LABELS`'s two words were the first rows of this sweep and they are
  // gone with the Kind colour mode (2026-08-23). The sweep is the same rule over
  // a shorter list.
  const strings = [
    ...depthValues().map(depthLabel),
    statusText({ kind: 'in-view', bytes: 1_000 }, formatBytes),
    statusText({ kind: 'selection', count: 2, bytes: 2_000 }, formatBytes),
    statusText({ kind: 'selection', count: 2, bytes: null }, formatBytes),
    // The crumb row's right end, in both shapes: with a share and without one.
    contextText({ bytes: 670, share: 67 }, 'Macintosh HD', formatBytes),
    contextText({ bytes: 670, share: null }, 'Macintosh HD', formatBytes),
  ];

  it('carries no emoji', () => {
    // The suite rule, absolute for anything user-facing. `docs/design.md` and
    // AGENTS.md both state it; `renderer-copy.test.ts` sweeps `lib/` and cannot
    // see these, because they are composed in the views.
    for (const text of strings) expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('shouts at nobody and jokes at nobody', () => {
    for (const text of strings) {
      expect(text).not.toMatch(/!/);
      expect(text.trim()).toBe(text);
      expect(text).not.toMatch(/ {2}/);
    }
  });
});


// --- The boot guard ----------------------------------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THIS IS THE TEST FOR THE DEFECT THAT COST SIX PASSES, AND THE DEFECT │
 * │  WAS NOT IN THE CODE.                                                     │
 * │                                                                          │
 * │  `~/Library/Application Support/Electron/prefs.json` held `"depth": 2`    │
 * │  while `DEFAULT_PREFS.depth` was 3, so every design review on this branch │
 * │  was screenshotted against a map one level shallower than the product     │
 * │  opens at — and nothing anywhere said so. A persisted preference produces │
 * │  a build that differs from everybody else's and looks exactly like it.    │
 * │                                                                          │
 * │  So the assertion is not "the default is 3" (that is pinned above); it is │
 * │  THAT A DIVERGENCE IS SAID OUT LOUD, with both values, once, at boot.     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('a non-default preference announces itself at boot', () => {
  let lines: string[];
  let spy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    lines = [];
    // `log.ts` puts every level on stderr, which is `console.error`.
    spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      lines.push(args.map((a) => String(a)).join(' '));
    });
  });
  afterEach(() => spy.mockRestore());

  /** A store over an in-memory file, exactly as `test/support/services.ts` does. */
  function bootWith(stored: unknown): void {
    let held: unknown = stored;
    new PrefsStore({
      read: () => held,
      write: (value) => {
        held = value;
      },
    });
  }

  it('says nothing when the file agrees with the defaults', () => {
    // ⚠️ THE NEGATIVE HALF, AND IT IS THE HALF THAT KEEPS THE LINE USEFUL. A
    // guard that fires on every boot is a line nobody reads, which is the same
    // outcome as no line at all.
    bootWith({ ...DEFAULT_PREFS });
    expect(lines.filter((l) => l.includes('[prefs]'))).toEqual([]);

    // A file with no keys at all normalises to the defaults, so it is silent too
    // — that is what a first run looks like and it is not a divergence.
    bootWith({});
    expect(lines.filter((l) => l.includes('[prefs]'))).toEqual([]);
  });

  it('names the field, the value it found and the value it expected', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THIS ROW USED TO PROBE WITH `depth: 2` AGAINST `default 3`, AND    │
    // │  THAT WAS NOT AN ARBITRARY CHOICE — 2 was the value gotcha 21 records  │
    // │  six design passes being reviewed at, so it was the exact divergence   │
    // │  this announcer was built to catch. 2 IS THE DEFAULT NOW               │
    // │  (user decision 2026-08-18), which made the probe a test of the        │
    // │  SILENT path dressed as a test of the loud one — it went red rather    │
    // │  than quiet only because the expected string was spelled out.          │
    // │                                                                      │
    // │  ⚠️ SO BOTH NUMBERS ARE DERIVED FROM `DEFAULT_PREFS` NOW, AND THE      │
    // │  PROBE IS "one step deeper than whatever the default is". A literal    │
    // │  here is a test that has to be edited every time the default moves,    │
    // │  and one that can silently become vacuous when it collides with it.    │
    // └───────────────────────────────────────────────────────────────────────┘
    const probe = DEFAULT_PREFS.depth + 1;
    bootWith({ ...DEFAULT_PREFS, depth: probe });
    const said = lines.filter((l) => l.includes('[prefs]'));
    expect(said).toHaveLength(1);
    // Both numbers, because half of this line is useless: "depth is 3" does not
    // tell a reader comparing a screenshot against a mock what was expected.
    expect(said[0]).toContain(`depth=${probe}`);
    expect(said[0]).toContain(`default ${DEFAULT_PREFS.depth}`);
    expect(probe).not.toBe(DEFAULT_PREFS.depth);
    // INFO, not WARN. A non-default preference is the feature working.
    expect(said[0]?.startsWith('INFO [prefs]')).toBe(true);
  });

  it('covers every field of DEFAULT_PREFS, not just the one that bit us', () => {
    // ⚠️ GOTCHA 17'S SIXTH SHAPE, PRE-EMPTED: a guard scoped to `depth` would be
    // a claim that the other fields are covered by something else, and nothing
    // covers them. (There were four; `colourMode` was the fourth and is removed
    // with the Kind mode on 2026-08-23.)
    bootWith({ expandSmaller: true, depth: 5, minTilePx: 6 });
    const said = lines.filter((l) => l.includes('[prefs]'));
    expect(said).toHaveLength(1);
    // ⚠️ THE DEPTH CLAUSE IS DERIVED AND THE OTHER THREE ARE NOT, deliberately:
    // depth is the field that has moved four times, and the row above records
    // what happened the one time this file spelled it out.
    for (const clause of [
      'expandSmaller=true (default false)',
      `depth=5 (default ${DEFAULT_PREFS.depth})`,
      'minTilePx=6 (default 3)',
    ]) {
      expect(said[0]).toContain(clause);
    }
  });

  it('prints preferences and nothing that could describe a disk', () => {
    // `AGENTS.md`: a log may carry a path only where a path explains a failure.
    // Every field here is a number or a boolean, so the guard cannot leak one —
    // but a field added later could, and this is where that would be caught.
    // (One was a mode NAME until 2026-08-23, which was already path-free.)
    bootWith({ depth: 6 });
    const said = lines.filter((l) => l.includes('[prefs]')).join('\n');
    expect(said).not.toMatch(/\//);
    expect(said).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

// --- The window the map is drawn in ------------------------------------------

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE WINDOW'S OPENING SIZE IS DERIVED FROM THE CHROME TOKENS, AND     │
 * │  THIS IS THE ASSERTION THAT KEEPS THE DERIVATION HONEST.                  │
 * │                                                                          │
 * │  The design mocks are drawn at a 1600 x 1000 DRAWABLE MAP BOX, so the     │
 * │  window that produces it is the map plus the chrome around it. Every term │
 * │  of that chrome is a token in `tokens.css` — and the moment one of them   │
 * │  moves, a hard-coded window size draws a map that is quietly the wrong    │
 * │  shape and looks right in every other test. Pin 1 moved one of them in    │
 * │  this very pass: `--titlebar-h` 44 -> 46, which took the height term from │
 * │  171 to 173 while the brief commissioning the work still said 1171.       │
 * │                                                                          │
 * │  ⚠️ THE TEST CANNOT IMPORT `main/index.ts` — it imports `electron` — so    │
 * │  the constants are read as TEXT, the same mechanism the depth default     │
 * │  above uses and for the same reason.                                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the window opens at the map the mocks are drawn at', () => {
  const mainSource = readFileSync(path.join(here, '..', 'src', 'main', 'index.ts'), 'utf8');
  const tokens = readFileSync(
    path.join(rendererDir, 'styles', 'tokens.css'),
    'utf8',
  );

  /**
   * A `--token: 34px;` declaration, in px, from tokens.css as text.
   *
   * ⚠️ IT INSISTS ON EXACTLY ONE MATCH. A second declaration — a
   * `prefers-contrast` override, or the same string quoted in a comment — would
   * make this read whichever came first, and the assertion would go on passing
   * while measuring the wrong one. That is Gotcha 17's first shape, and one
   * `match` costs nothing.
   */
  function tokenPx(name: string): number {
    const hits = [...tokens.matchAll(new RegExp(`${name}:\\s*(\\d+)px`, 'g'))];
    expect(hits.length, `${name} is not declared exactly once as a px literal`).toBe(1);
    return Number(hits[0]![1]);
  }

  function constant(name: string, key: string): number {
    const block = new RegExp(`const ${name} = \\{([^}]*)\\}`).exec(mainSource);
    expect(block, `main/index.ts no longer declares \`const ${name} = {…}\``).not.toBeNull();
    const found = new RegExp(`${key}:\\s*(\\d+)`).exec(block![1] as string);
    expect(found, `${name} has no ${key}`).not.toBeNull();
    return Number(found![1]);
  }

  it('states the map target the mocks are drawn at', () => {
    expect(constant('MAP_TARGET', 'width')).toBe(1600);
    expect(constant('MAP_TARGET', 'height')).toBe(1000);
  });

  it("adds up the chrome's width out of the tokens that draw it", () => {
    // The rail is border-box, so its `border-left` is INSIDE the 320 — 336, not
    // 337. The well's inset is on both sides.
    expect(constant('CHROME', 'width')).toBe(tokenPx('--inspector-w') + 2 * tokenPx('--tm-well-pad'));
  });

  it("adds up the chrome's height out of the tokens that draw it", () => {
    // ⚠️ TWO OF THE FIVE TERMS ARE NOT TOKENS AND ARE NAMED HERE RATHER THAN
    // HIDDEN IN THE SUM: the FDA band's 37px is content-driven (its height is
    // its 28px button plus the band's own `--space-1` padding, measured at
    // 37.00px), and the 16px is the crumb row's and the well's own vertical
    // insets. Both are measurements rather than declarations, which is exactly
    // why the three that ARE declared must be read from the sheet.
    const BAND = 37;
    const INSETS = 16;
    const fromTokens =
      tokenPx('--titlebar-h') + tokenPx('--crumb-row-h') + tokenPx('--status-bar-h') + BAND + INSETS;
    expect(constant('CHROME', 'height')).toBe(fromTokens);
  });

  it('floors at the size v0.1.0 already shipped, and never below it', () => {
    // The change may only make the window BIGGER than the shipped one. A floor
    // that drifted down would be a regression nobody would think to look for.
    expect(constant('OPEN_FLOOR', 'width')).toBe(1240);
    expect(constant('OPEN_FLOOR', 'height')).toBe(860);
  });

  it('measures a real display rather than assuming one', () => {
    const stripped = stripComments(mainSource);
    // ⚠️ THE PRIMARY DISPLAY'S WORK AREA, NOT ITS BOUNDS: `bounds` includes the
    // menu bar and the Dock, so sizing to it opens a window with its status bar
    // underneath the Dock. Measured on this machine `[verified: run 2026-08-18]`:
    // bounds 1512 x 982, workArea 1512 x 949 — a 33px difference that is exactly
    // the menu bar.
    expect(stripped).toContain('screen.getPrimaryDisplay().workArea');
    expect(stripped).not.toContain('getPrimaryDisplay().bounds');
    // And the clamp is `max(floor, min(work, target + chrome))` in both axes.
    expect(stripped).toMatch(/Math\.max\(OPEN_FLOOR\.width, Math\.min\(work\.width,/);
    expect(stripped).toMatch(/Math\.max\(OPEN_FLOOR\.height, Math\.min\(work\.height,/);
    // ⚠️ AND THE LITERALS ARE GONE FROM THE WINDOW OPTIONS. A `width: 1240` left
    // beside the spread would win or lose by source order, silently.
    expect(stripped).not.toMatch(/^\s*width: 1240,$/m);
    expect(stripped).not.toMatch(/^\s*height: 860,$/m);
  });

  it('moves the traffic lights with the bar they are centred in', () => {
    // ⚠️ A DELTA, NOT A RE-DERIVATION. Whatever the lights' true height L is,
    // centring is y = (H - L) / 2, so a 2px taller bar moves y by exactly +1 for
    // every L — which is what makes this safe without measuring L. The absolute
    // centring is still `[inferred]` and is still a standing QA item.
    const stripped = stripComments(mainSource);
    expect(stripped).toContain('trafficLightPosition: { x: 20, y: 15 }');
    // The bar this is centred in, read from the sheet rather than restated.
    expect(tokenPx('--titlebar-h')).toBe(46);
  });
});

// --- The status bar's two hooks ----------------------------------------------

describe('every class the status bar writes is a class something styles', () => {
  const source = readFileSync(path.join(rendererDir, 'views', 'status-bar.ts'), 'utf8');
  const stripped = stripComments(source);
  const css = readFileSync(path.join(rendererDir, 'styles', 'components.css'), 'utf8');

  it('dressed the volume hook rather than leaving it bare', () => {
    // It had no rule anywhere for the whole treemap branch. Pin 21 asks the
    // volume for `--text-primary`, which is a property it cannot inherit from
    // `.status-bar` — so the hook is dressed rather than deleted.
    expect(stripped).toContain("volume.className = 'status-bar__volume'");
    expect(css).toContain('.status-bar__volume {');
  });

  it('deleted the line hook rather than dressing it', () => {
    // ⚠️ THE OTHER HALF OF THE SAME RULE, AND THE OPPOSITE ANSWER. This element
    // is `#scan-summary`, which already carries an id rule for its size, leading
    // and ink; a class on it could only ever be a lower-specificity second
    // opinion about an element that already has one. `num` stays — it is a
    // shared FACE class with a real rule, used by the picker's meta line too.
    expect(stripped).not.toContain('status-bar__line');
    expect(css).not.toContain('status-bar__line');
    expect(stripped).toContain("line.classList.add('num')");
  });
});
