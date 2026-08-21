import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // One level of `packages/*` only. Tests live in `packages/<name>/test/` and
    // are named `<area>-*.test.ts`; nothing under `src/` is collected, so a
    // fixture directory inside a package cannot be picked up as a suite.
    include: ['packages/*/test/**/*.test.ts'],
  },
});
