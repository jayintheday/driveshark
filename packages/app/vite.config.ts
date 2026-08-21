/**
 * vite.config.ts — the RENDERER build (and dev server).
 *
 * `vite` / `vite build` operate on this. Root is `src/renderer`; output goes to
 * `dist/renderer`. `base: './'` makes the packaged `file://` load work with
 * relative asset URLs — without it the built `index.html` references
 * `/assets/…`, which resolves to the filesystem root under `file://` and
 * produces a blank window with no error.
 *
 * NOTE the two different roots: Vite's `root` is `src/renderer`, but THIS file
 * sits at the package root, so every path below is resolved against
 * `import.meta.dirname` rather than written relative to the Vite root.
 *
 * ⚠️ NO FRAMEWORK PLUGIN, AND THAT IS THE ARCHITECTURE RATHER THAN AN
 * OMISSION. The renderer is vanilla TypeScript — a store, plain views, and one
 * canvas. `docs/tasks.md` P0.5 requires 60 fps and a flat heap across a
 * ten-second continuous mouse sweep, and the thing being swept is a canvas that
 * a virtual DOM has no opinion about; what a framework would add is a
 * reconciliation pass between the mouse and the pixels.
 */

import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { readAppVersion, ELECTRON_CHROME_TARGET } from './build/app-version.js';

const root = import.meta.dirname;
const version = readAppVersion(resolve(root, 'package.json'));

export default defineConfig({
  root: resolve(root, 'src/renderer'),
  base: './',
  define: {
    // `JSON.stringify`, not bare interpolation: `define` performs a raw textual
    // substitution, so the replacement has to be a valid JS *expression* —
    // 0.1.0 alone is a syntax error where "0.1.0" is a string literal.
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    outDir: resolve(root, 'dist/renderer'),
    emptyOutDir: true,
    target: ELECTRON_CHROME_TARGET,
    sourcemap: true,
  },
  server: {
    port: 5275,
    // ⚠️ FAIL RATHER THAN PICK ANOTHER PORT. `scripts/dev.mjs` hands the
    // resolved URL to Electron, so a silently reassigned port would work — but
    // it would also mean a second `npm run dev` quietly starts a second app
    // against a second server, and the two windows are indistinguishable. The
    // conflict is the useful signal.
    strictPort: true,
  },
  clearScreen: false,
});
