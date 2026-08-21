#!/usr/bin/env node
/**
 * driveshark CLI entry point.
 *
 * Thin loader: the command surface lives in the compiled TypeScript at
 * ../dist/index.js (built by `tsc -b`). The bin is a hand-written file rather
 * than a path into dist/ on purpose — npm links bins at install time, and a bin
 * pointing at a not-yet-built artefact fails the install itself.
 */
import { run } from '../dist/index.js';

run(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((error) => {
    process.stderr.write(`driveshark: ${error?.stack ?? error}\n`);
    process.exit(1);
  });
