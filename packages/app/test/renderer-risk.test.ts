/**
 * renderer-risk.test.ts — the one claim the confirm sheet makes about somebody
 * else's files, held against the table that makes it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE ENGINE'S REAL RULE IS INJECTED, NOT A STUB OF IT.                 │
 * │                                                                          │
 * │  `lib/risk.ts` takes `regenerates` through `deps` so that the view layer  │
 * │  cannot acquire a second opinion — and the same seam is what lets this    │
 * │  file hand in the ACTUAL rule and assert the actual table. A test against │
 * │  a hand-written stub would pin this module's plumbing and say nothing at  │
 * │  all about what the sheet will print, which is the only thing anybody     │
 * │  cares about here: `regenerates` is the app telling a person that         │
 * │  deleting something is recoverable, and if that is wrong they lose work.  │
 * │                                                                          │
 * │  So the rows below are the rows E2's report documents, read back through  │
 * │  the seam the sheet actually uses. The day somebody moves `.git` into the │
 * │  cache class to tidy the table, THIS is what goes red — one file away     │
 * │  from the sentence it would have produced.                                │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import { describe, expect, it } from 'vitest';

import { classifyName, regenerates } from '@driveshark/engine';
import { riskFor, type Risk, type RiskDeps } from '../src/renderer/lib/risk.js';

/** The seam, wired the way `main.ts` is asked to wire it. */
const deps: RiskDeps = { regenerates };

const risk = (name: string, isDir: boolean): Risk | null => riskFor(name, isDir, deps);

// ---------------------------------------------------------------------------
// The rows that earn the annotation
// ---------------------------------------------------------------------------

describe('what regenerates', () => {
  /**
   * ⚠️ EVERY NAME HERE IS A PROMISE THAT DELETING IT COSTS NOTHING BUT TIME.
   * The engine's own words for its cache table: "Nothing goes in unless the
   * thing that wrote it will write it again."
   */
  const REGENERABLE_DIRS = [
    'Caches',
    'Cache',
    '.cache',
    'DerivedData',
    'node_modules',
    '__pycache__',
    '.next',
    '.gradle',
    'GPUCache',
    'Logs',
    'ModuleCache.noindex',
    'iOS DeviceSupport',
  ] as const;

  it('annotates the caches a single command rebuilds', () => {
    for (const name of REGENERABLE_DIRS) {
      expect(risk(name, true), name).toBe('regenerates');
    }
  });

  it('annotates a file by its extension too, not only a directory by its name', () => {
    // A build log and an object file are as regenerable as the folder they sit
    // in, and the confirm sheet stages files as readily as folders.
    for (const name of ['build.log', 'scratch.tmp', 'module.pyc', 'main.o', 'index.crdownload']) {
      expect(risk(name, false), name).toBe('regenerates');
    }
  });

  it('says one word or nothing, and never a second claim', () => {
    // ⚠️ THE RULING, PINNED AS A TYPE AND AS A VALUE. The spec's rose
    // `not recoverable elsewhere` needs a backup state, a clone state and a
    // cloud state, and this app has measured none of them. There is no data
    // source, so there is no annotation — see `lib/risk.ts`.
    const answers = new Set<Risk | null>();
    for (const name of ['Caches', '.git', 'holiday.jpg', 'passport.pdf', 'node_modules', '']) {
      answers.add(risk(name, true));
      answers.add(risk(name, false));
    }
    expect(answers.has('regenerates')).toBe(true);
    expect(answers.has(null)).toBe(true);
    // Exactly two answers exist. A third would be an annotation nobody decided
    // the wording, the colour or the data source for.
    expect(answers.size).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// The rows that must never earn it
// ---------------------------------------------------------------------------

describe('what does not', () => {
  /**
   * ⚠️ A REPOSITORY IS NOT A CACHE, AND THIS IS THE WHOLE REASON THE RULE IS
   * ONE TABLE RATHER THAN TWO. `.git` is the entire history of a project;
   * telling somebody it will come back is the worst sentence this product could
   * print. `layout/kind.ts` classifies it as `code` for exactly this test's
   * sake, and the colour and the claim come from the same call so they cannot
   * disagree.
   */
  const REPOSITORY_DIRS = ['.git', '.svn', '.hg', '.github', '.vscode', '.idea'] as const;

  it('never tells somebody their repository will come back', () => {
    for (const name of REPOSITORY_DIRS) {
      expect(risk(name, true), name).toBeNull();
      // And the reason, stated where it is decided: these are code, not cache.
      expect(classifyName(name, true), name).toBe('code');
    }
  });

  it('leaves the Trash alone, because it is the user"s own staging area', () => {
    // `Trash` has no row at all, so its CONTENTS classify by their own
    // extensions — which is both the safer answer and the more informative
    // picture. An annotation here would mean the app offering to empty
    // somebody's Trash on the grounds that it regenerates.
    expect(risk('Trash', true)).toBeNull();
    expect(risk('.Trash', true)).toBeNull();
  });

  it('says nothing about documents, pictures and archives', () => {
    for (const name of ['passport.pdf', 'holiday.jpg', 'thesis.docx', 'backup.zip', 'film.mov']) {
      expect(risk(name, false), name).toBeNull();
    }
  });

  it('says nothing about a name it does not recognise', () => {
    // ⚠️ `null` IS SILENCE, NOT "IRREPLACEABLE". Almost every name lands here,
    // and a consumer that inverted it would turn "we know nothing" into a
    // second claim about somebody's disk.
    for (const name of ['Projects', 'notes', 'a', '']) {
      expect(risk(name, true), name).toBeNull();
      expect(risk(name, false), name).toBeNull();
    }
  });
});

// ---------------------------------------------------------------------------
// A directory and a file are different questions
// ---------------------------------------------------------------------------

describe('the directory flag changes the answer', () => {
  it('matches a special directory name only when it IS a directory', () => {
    // ⚠️ THE FLAG IS NOT DECORATION. A FILE called `node_modules` is somebody's
    // file — no extension, no table row — and annotating it would be the app
    // reasoning about a name it has no rule for.
    expect(risk('node_modules', true)).toBe('regenerates');
    expect(risk('node_modules', false)).toBeNull();
    expect(risk('Caches', true)).toBe('regenerates');
    expect(risk('Caches', false)).toBeNull();
  });

  it('matches exactly, never by prefix or by case', () => {
    // The engine is deliberate about this: a fuzzy match on `Cache` would
    // swallow a folder called `Cached Interviews`, which is a claim about
    // somebody's disk that they never made.
    for (const name of ['Cached Interviews', 'Caches of 1972', 'CACHES', 'my-node_modules']) {
      expect(risk(name, true), name).toBeNull();
    }
  });

  it('reads an extension on a bundle directory, because a bundle is one object', () => {
    // `.app` and `.photoslibrary` are directories whose extension is the only
    // thing that says what they hold — and neither is a cache.
    expect(risk('Preview.app', true)).toBeNull();
    expect(risk('Photos.photoslibrary', true)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// The seam itself
// ---------------------------------------------------------------------------

describe('the injected rule', () => {
  it('is the only thing consulted, and both arguments reach it unchanged', () => {
    // ⚠️ A PASSTHROUGH, ASSERTED AS ONE. If this module ever grew a table of
    // its own, the engine's would stop being the single source and a colour
    // could disagree with a safety claim — the exact failure `layout/kind.ts`
    // spends its header preventing.
    const seen: { name: string; isDir: boolean }[] = [];
    const spy: RiskDeps = {
      regenerates: (name, isDir) => {
        seen.push({ name, isDir });
        return name === 'yes';
      },
    };
    expect(riskFor('yes', true, spy)).toBe('regenerates');
    expect(riskFor('no', false, spy)).toBeNull();
    expect(seen).toEqual([
      { name: 'yes', isDir: true },
      { name: 'no', isDir: false },
    ]);
  });

  it('asks once per call, so a list of forty items costs forty lookups', () => {
    let calls = 0;
    const counting: RiskDeps = {
      regenerates: () => {
        calls += 1;
        return false;
      },
    };
    riskFor('anything', false, counting);
    expect(calls).toBe(1);
  });
});
