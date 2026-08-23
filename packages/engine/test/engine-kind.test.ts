/**
 * The classifier's table, which is now a deletion-safety table and nothing else.
 *
 * ⚠️ THIS FILE LOST TWO THIRDS OF ITSELF WITH THE KIND COLOUR MODE (user
 * decision, 2026-08-23), AND WHAT WENT WAS THE PART THAT COULD ONLY BE WRONG ON
 * SCREEN. `computeKindIndex`'s explicit-stack DFS, its recursive oracle and its
 * share arithmetic were checked here against hand-written snapshots; all of it
 * left with the walk, and `8608c6d` (tag `kind-mode-final`) is where it still
 * lives if the mode ever comes back.
 *
 * What is left is the TABLE, and it is a design artefact rather than an
 * algorithm: rows are assertions about somebody's disk, and the rows that matter
 * most are the ones that are deliberately absent or deliberately not `cache`,
 * because `regenerates` — the confirm modal's amber "this will come back" — is
 * exactly the cache class. A wrong row there is a false safety claim about a
 * user's files, and with the colour gone it is no longer visible anywhere else.
 *
 * ⚠️ `classifyName` IS TESTED ALONGSIDE `regenerates` RATHER THAN INSTEAD OF IT.
 * `regenerates` is a boolean, so it can only distinguish cache from not-cache;
 * `.git` being `code` and `Trash` having no row at all are different claims that
 * a boolean flattens into the same answer. `packages/app/test/renderer-risk.test.ts`
 * drives the same two functions from the app's side of the boundary.
 *
 * Imported by relative path rather than through `src/index.ts`, because the
 * subject is this module: an assertion about the barrel belongs in
 * `engine-boundaries.test.ts`, which owns that claim.
 */

import { describe, expect, it } from 'vitest';

import { classifyName, regenerates, type KindClass } from '../src/layout/kind.js';

// --- the table -------------------------------------------------------------

describe('classifyName', () => {
  const rows: ReadonlyArray<readonly [string, boolean, KindClass | null]> = [
    // media
    ['holiday.MOV', false, 'media'],
    ['take-01.braw', false, 'media'],
    ['stems.aiff', false, 'media'],
    ['cover.HEIC', false, 'media'],
    ['sensor.dng', false, 'media'],
    ['poster.psd', false, 'media'],
    ['Family.photoslibrary', true, 'media'],
    // archive
    ['release.zip', false, 'archive'],
    ['backup.tar.gz', false, 'archive'],
    ['DriveShark-0.1.0-arm64.dmg', false, 'archive'],
    ['ubuntu.iso', false, 'archive'],
    ['Scratch.sparsebundle', true, 'archive'],
    // code
    ['view.swift', false, 'code'],
    ['store.ts', false, 'code'],
    ['package.json', false, 'code'],
    ['Info.plist', false, 'code'],
    ['DriveShark.app', true, 'code'],
    ['Sparkle.framework', true, 'code'],
    // cache
    ['build.log', false, 'cache'],
    ['parser.pyc', false, 'cache'],
    ['linker.o', false, 'cache'],
    ['DriveShark.dSYM', true, 'cache'],
    // document
    ['contract.pdf', false, 'document'],
    ['notes.md', false, 'document'],
    ['budget.xlsx', false, 'document'],
    ['deck.key', false, 'document'],
    // nothing
    ['payload.bin', false, null],
    ['dump.dat', false, null],
    ['LICENSE', false, null],
    ['Makefile', false, null],
    ['projects', true, null],
    // The dotfile rule: a leading dot is a name, not an extension.
    ['.gitignore', false, null],
    ['.zshrc', false, null],
    // A trailing dot leaves no extension behind.
    ['archive.', false, null],
    ['', false, null],
    ['', true, null],
  ];

  it.each(rows)('classifies %s (dir=%s) as %s', (name, isDir, expected) => {
    expect(classifyName(name, isDir)).toBe(expected);
  });

  it('produces every class the union names, and nothing outside it', () => {
    // ⚠️ THE UNION NARROWED FROM SIX TO FIVE WHEN THE WALK LEFT, and this is
    // what says so. `'other'` was `computeKindIndex`'s fallback for bytes nobody
    // could attribute — no row in either table has ever produced it — so keeping
    // it would have left a member of a return type that nothing can return.
    // Read off the table's own answers rather than off the type, which is erased
    // by the time this runs.
    const produced = new Set<KindClass>();
    for (const [name, isDir] of rows) {
      const cls = classifyName(name, isDir);
      if (cls !== null) produced.add(cls);
    }
    expect([...produced].sort()).toEqual(['archive', 'cache', 'code', 'document', 'media']);
  });

  it('folds case on extensions and not on special directory names', () => {
    expect(classifyName('CLIP.MoV', false)).toBe('media');
    expect(classifyName('clip.mov', false)).toBe('media');
    expect(classifyName('DerivedData', true)).toBe('cache');
    // Exact match, deliberately: a fuzzy rule here would claim things about
    // directories the user named themselves.
    expect(classifyName('derivedData', true)).toBeNull();
    expect(classifyName('DerivedDataStore', true)).toBeNull();
  });

  it('reads the LAST extension of a multi-part name', () => {
    expect(classifyName('reel.mov.zip', false)).toBe('archive');
    expect(classifyName('reel.zip.mov', false)).toBe('media');
  });

  it('does not apply special directory names to files', () => {
    // A file called `Caches` is a file called `Caches`.
    expect(classifyName('Caches', true)).toBe('cache');
    expect(classifyName('Caches', false)).toBeNull();
  });

  it('classifies the special directories that a subtree inherits from', () => {
    const cacheDirs = ['Caches', 'Cache', 'cache', '.cache', 'DerivedData', 'node_modules', '__pycache__', 'Code Cache', 'GPUCache', 'Logs', '.npm', '.gradle'];
    for (const name of cacheDirs) expect(classifyName(name, true), name).toBe('cache');
  });
});

describe('regenerates', () => {
  it('is exactly the cache class, for every row of the table', () => {
    const names: ReadonlyArray<readonly [string, boolean]> = [
      ['Caches', true], ['DerivedData', true], ['node_modules', true], ['GPUCache', true],
      ['.git', true], ['Documents', true], ['Family.photoslibrary', true], ['DriveShark.app', true],
      ['build.log', false], ['parser.pyc', false], ['holiday.mov', false], ['contract.pdf', false],
      ['release.zip', false], ['payload.bin', false], ['', false],
    ];
    for (const [name, isDir] of names) {
      expect(regenerates(name, isDir), `${name} (dir=${isDir})`).toBe(classifyName(name, isDir) === 'cache');
    }
  });

  it('never claims a repository or a Trash will come back', () => {
    // ⚠️ THE MOST DANGEROUS ROW IN THE TABLE IS THE ONE THAT IS NOT THERE.
    // `.git` and `Trash` both look like "special directories that classify
    // their subtree", and putting either in the cache class would make the
    // confirm modal annotate them amber `regenerates`. A `.git` is the whole
    // history of a project and a Trash is what the user has not finished
    // deleting; neither regenerates, and telling somebody otherwise is the
    // worst sentence this product could print.
    expect(regenerates('.git', true)).toBe(false);
    expect(classifyName('.git', true)).toBe('code');
    expect(regenerates('Trash', true)).toBe(false);
    expect(regenerates('.Trash', true)).toBe(false);
    // Absent from the table entirely, so a Trash full of video looks like
    // video rather than like an undifferentiated grey block.
    expect(classifyName('Trash', true)).toBeNull();
    expect(classifyName('.Trash', true)).toBeNull();
  });
});
