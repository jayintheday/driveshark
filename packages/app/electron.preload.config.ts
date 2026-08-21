/**
 * electron.preload.config.ts — builds the sandboxed preload to CommonJS
 * (`dist/preload/index.cjs`).
 *
 * Only `electron` is external. The shared IPC contract is imported for its
 * `REQ` / `EVT` VALUE tables — which must be inlined, because a sandboxed
 * preload has no module resolution of its own — and for types, which are
 * erased.
 *
 * ⚠️ NO NODE BUILTINS ARE EXTERNAL HERE, UNLIKE THE MAIN CONFIG, AND THE
 * ASYMMETRY IS THE POINT. A sandboxed preload has no `require`, so an external
 * Node builtin would not be resolvable at runtime — it would be a build that
 * succeeds and a bridge that throws on load, leaving `window.driveshark`
 * undefined and the renderer failing on its first line with no clue why. The
 * preload imports no builtins, and this config is arranged so that adding one
 * fails at BUILD time instead.
 */

import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { ELECTRON_NODE_TARGET } from './build/app-version.js';

const root = import.meta.dirname;

export default defineConfig({
  build: {
    outDir: resolve(root, 'dist/preload'),
    emptyOutDir: true,
    target: ELECTRON_NODE_TARGET,
    minify: false,
    sourcemap: true,
    lib: {
      entry: resolve(root, 'src/preload/index.ts'),
      formats: ['cjs'],
      fileName: () => 'index.cjs',
    },
    rollupOptions: {
      external: ['electron'],
    },
  },
});
