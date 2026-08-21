/**
 * The structural boundaries, enforced by grep.
 *
 * Three rules, and each one is a property no code review reliably catches
 * because each violation looks locally reasonable:
 *
 *   1. NO ELECTRON, ANYWHERE. The moment the engine imports Electron, the CLI
 *      cannot drive the same code the app does — and "works in the CLI, fails
 *      in the app" stops narrowing to the Electron layer, which is the entire
 *      reason the CLI exists.
 *   2. `node:fs` ONLY in `snapshot/file-source.ts` and `scanner/`. Layout, hit
 *      test and the fold must stay testable at 200k nodes without a filesystem,
 *      and the injected `ByteSource` is what keeps them that way.
 *   3. `node:child_process` ONLY in `scanner/`. Spawning is one module's job.
 *
 * Plus the house rule from AGENTS.md: `fs.rm` is BANNED. Not discouraged —
 * banned. There is no correct use of it in this product, and its presence
 * anywhere means a future refactor can route a user's file into it.
 *
 * A grep is the right tool for all four. The property is "this string does not
 * appear here", which is exactly what a grep decides and what a type system
 * cannot.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { repoRoot } from './support/mock.js';

const SRC = join(repoRoot(), 'packages/engine/src');

function allSources(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) allSources(full, found);
    else if (entry.endsWith('.ts')) found.push(full);
  }
  return found;
}

const files = allSources(SRC).map((path) => ({
  path: relative(SRC, path),
  source: readFileSync(path, 'utf8'),
}));

/** Strip comments, so a rule explained in prose does not trip the rule. */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

describe('the engine source tree', () => {
  it('has files to check, so none of this passes vacuously', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('imports nothing from Electron', () => {
    const offenders = files.filter((f) => /from\s+['"]electron(\/|['"])/.test(code(f.source)) || /require\(\s*['"]electron/.test(code(f.source)));
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it('mentions no DOM global, so layout stays runnable without a browser', () => {
    const offenders = files.filter((f) => /\b(document|window|HTMLElement|CanvasRenderingContext2D)\s*\./.test(code(f.source)));
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it('confines node:fs to the snapshot file source and the scanner', () => {
    const allowed = new Set(['snapshot/file-source.ts']);
    const offenders = files.filter(
      (f) =>
        /from\s+['"]node:fs['"]/.test(code(f.source)) &&
        !allowed.has(f.path) &&
        !f.path.startsWith('scanner/'),
    );
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it('confines node:child_process to the scanner', () => {
    const offenders = files.filter((f) => /from\s+['"]node:child_process['"]/.test(code(f.source)) && !f.path.startsWith('scanner/'));
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it('uses no bare "fs" or "child_process" specifier, which would slip past the node: rules', () => {
    const offenders = files.filter((f) => /from\s+['"](fs|child_process|fs\/promises)['"]/.test(code(f.source)));
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it('contains no fs.rm anywhere', () => {
    const offenders = files.filter((f) => /\brm(Sync)?\s*\(/.test(code(f.source)) || /\brmdir(Sync)?\s*\(/.test(code(f.source)));
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it('names no real volume, absolute personal path, or Apple credential', () => {
    // A scan result is a map of somebody's life. Nothing derived from a real
    // disk belongs in the repository, fixtures included.
    for (const file of files) {
      expect(file.source, `${file.path} names a home directory`).not.toMatch(/\/Users\/(?!tester|x\b|someone-else)[a-z]/i);
      expect(file.source, `${file.path} carries an app-specific password`).not.toMatch(/\b[a-z]{4}-[a-z]{4}-[a-z]{4}-[a-z]{4}\b/);
    }
  });

  it('reaches the wire constants from one module each, so the lockstep has one TypeScript side', () => {
    // Every offset used anywhere comes from `wire/constants.ts`. A file that
    // spelled `32` inline would be a second, invisible half of the lockstep.
    const offenders = files.filter(
      (f) =>
        f.path !== 'wire/constants.ts' &&
        /(getUint32|getBigUint64|getBigInt64|setUint32|setBigUint64|setBigInt64)\(\s*\d+\s*,/.test(code(f.source)),
    );
    expect(offenders.map((f) => f.path)).toEqual([]);
  });
});

describe('the barrels', () => {
  // Two entry points since Phase 2 integration: `index.ts` (pure — the
  // renderer imports it) and `node.ts` (fds and child processes — main and
  // the CLI only). node.ts's header records the renderer boot failure that
  // forced the split. Together they are still the whole public surface.
  const barrel = readFileSync(join(SRC, 'index.ts'), 'utf8');
  const nodeBarrel = readFileSync(join(SRC, 'node.ts'), 'utf8');

  it('together reach every module, so nothing is unexported', () => {
    const modules = files
      .map((f) => f.path)
      .filter((p) => p !== 'index.ts' && p !== 'node.ts');
    const missing = modules.filter(
      (m) =>
        !barrel.includes(`./${m.replace(/\.ts$/, '.js')}`) &&
        !nodeBarrel.includes(`./${m.replace(/\.ts$/, '.js')}`),
    );
    expect(missing, 'a module nothing exports is a module nothing can use').toEqual([]);
  });

  it('keeps the pure barrel pure: no fd or process module is reachable from index.ts', () => {
    // The renderer imports index.ts for the local hit test. One re-export of
    // scanner/ or file-source here puts node:fs back in a browser bundle and
    // reintroduces the boot failure the split exists to prevent.
    expect(barrel).not.toContain('./snapshot/file-source.js');
    expect(barrel).not.toMatch(/from\s+'\.\/scanner\//);
  });

  it('exports no path into a subdirectory of another package', () => {
    expect(barrel).not.toMatch(/from\s+['"]\.\.\//);
    expect(nodeBarrel).not.toMatch(/from\s+['"]\.\.\//);
  });
});
