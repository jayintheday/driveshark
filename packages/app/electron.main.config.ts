/**
 * electron.main.config.ts — builds the Electron MAIN process to CommonJS
 * (`dist/main/index.cjs`).
 *
 * Electron and the Node builtins are kept EXTERNAL. `@driveshark/engine` is
 * NOT, and that is a deliberate divergence from BooksyBear.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  WHY THE ENGINE IS BUNDLED WHERE BOOKSYBEAR'S BACKEND WAS EXTERNAL       │
 * │                                                                          │
 * │  BooksyBear keeps `@booksybear/backend` external because it ALSO ships   │
 * │  in node_modules inside the asar, so inlining it would put two copies in │
 * │  the bundle and grepping one to find out which engine the app runs would │
 * │  give a misleading answer.                                               │
 * │                                                                          │
 * │  `@driveshark/engine` has neither property. It is a private workspace    │
 * │  package with ZERO runtime dependencies, and it is not shipped           │
 * │  separately — so there is exactly one copy either way, and bundling      │
 * │  removes a real hazard rather than creating one: the engine is ESM       │
 * │  (`"type": "module"`) and this bundle is CommonJS. Left external, a      │
 * │  `require()` of an ESM package throws ERR_REQUIRE_ESM at runtime, and    │
 * │  the dynamic-import workaround is worse — Rollup rewrites a dynamic      │
 * │  import of an external into a `require()` in cjs output, so the          │
 * │  workaround compiles to the bug it was working around.                   │
 * │                                                                          │
 * │  ⚠️ THE CONSEQUENCE, WHICH IS WORTH KNOWING BEFORE IT BITES: the engine's│
 * │  `dist/` is an INPUT to this build, and `dist/` is gitignored. A fresh   │
 * │  clone must run the root `tsc -b` (which builds it) before               │
 * │  `npm run dev`, and a stale engine `dist/` silently bundles stale        │
 * │  engine code. `scripts/dev.mjs` says so where somebody will read it.     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { builtinModules } from 'node:module';
import { readAppVersion, ELECTRON_NODE_TARGET } from './build/app-version.js';

const root = import.meta.dirname;
const version = readAppVersion(resolve(root, 'package.json'));

const nodeExternals = [...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

export default defineConfig({
  define: {
    // ⚠️ MAIN NEEDS THE VERSION TOO — `app:about` reports it. Substituted from
    // the same file by the same reader as the renderer's, so About and the
    // window cannot disagree. See `build/app-version.ts`.
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    outDir: resolve(root, 'dist/main'),
    emptyOutDir: true,
    target: ELECTRON_NODE_TARGET,
    minify: false,
    sourcemap: true,
    lib: {
      entry: resolve(root, 'src/main/index.ts'),
      formats: ['cjs'],
      fileName: () => 'index.cjs',
    },
    rollupOptions: {
      external: ['electron', ...nodeExternals],
    },
  },
});
