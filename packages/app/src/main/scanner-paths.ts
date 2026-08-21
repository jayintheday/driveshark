/**
 * scanner-paths.ts — point the engine at the scanner binary we ship in the
 * bundle.
 *
 * Ported from BooksyBear's `calibre-paths.ts`, itself ported from Cast
 * Gorilla's `ffmpeg-paths.ts`. Every property of those files is kept, because
 * each one encodes a trap somebody already paid for.
 *
 * ┌─────────────────────────────────────────────────────────────────────────────┐
 * │  WHY THIS FILE EXISTS                                                       │
 * │                                                                             │
 * │  `docs/scanner-contract.md` freezes the resolution order:                   │
 * │      1. $DRIVESHARK_SCANNER, if set                                         │
 * │      2. vendor/scanner/arm64/driveshark-scan in development, or             │
 * │         Contents/Resources/scanner/driveshark-scan when packaged            │
 * │      3. hard error naming both places checked                               │
 * │                                                                             │
 * │  Step 2's development half is right for `npm run dev` and for the CLI in a  │
 * │  checkout. It is meaningless in a packaged app, which has no repository     │
 * │  around it. Step 1 is the hook, and this module is the only thing that      │
 * │  uses it. No engine change is needed or wanted.                             │
 * │                                                                             │
 * │  ⚠️ AND THERE IS NO PATH FALLBACK ANYWHERE IN THE ORDER. The contract       │
 * │  argues it at length and it is worth restating where somebody might add     │
 * │  one: a PATH hit is almost always a stale development build on the          │
 * │  developer's own machine, which means the one configuration guaranteed      │
 * │  never to reproduce the user's problem is also the one that silently keeps  │
 * │  working. An app that shipped without its scanner would find one on the     │
 * │  machine of everybody who could have caught it, and fail only for users.    │
 * └─────────────────────────────────────────────────────────────────────────────┘
 *
 * THREE PROPERTIES, ALL LOAD-BEARING, ALL FROM THE FROZEN CONTRACT:
 *
 * IMPORT-TIME. `index.ts` imports this module FIRST, for its side effect, ahead
 * of every other module body, so no code path can run before the resolution is
 * decided. Getting the order wrong is a SILENT failure: it falls through to a
 * developer-tree path and only breaks on a machine that has no repository.
 *
 * SET-IF-UNSET. `$DRIVESHARK_SCANNER` stays the override a developer or a test
 * can rely on — someone testing a freshly built scanner exports it before
 * launching and is still honoured.
 *
 * NO EXISTENCE CHECK. This is the counter-intuitive one, and the contract is
 * explicit: "the goal is to fail loud rather than fall through". If
 * `extraResources` ever stops copying the binary, the engine throws a spawn
 * error naming the exact path it expected. Silently declining to set the
 * variable would instead fall through to the vendor tree, and on a developer
 * machine that finds a perfectly good scanner and the packaging regression
 * ships undetected. Loud and specific beats quiet and wrong.
 */

import { app } from 'electron';
import path from 'node:path';
import { ScannerNotFoundError, resolveScannerBinary } from '@driveshark/engine/node';
import { logInfo } from './log.js';

/**
 * Subdirectory of `Contents/Resources` that `extraResources` copies into, and
 * the executable's name inside it. Both halves are frozen by
 * `docs/scanner-contract.md`; changing either is a spec decision, not a tidy-up.
 */
const BUNDLED_DIR = 'scanner';
const BINARY_NAME = 'driveshark-scan';

/** The env var the engine reads. Kept in sync with the engine's own resolver. */
const SCANNER_ENV = 'DRIVESHARK_SCANNER';

/** Which step of the resolution order won. Reported by `app:about`. */
export type ScannerSource = 'env' | 'vendor' | 'resources' | 'absent';

/**
 * Where this process believes the scanner is, as a fact about the RESOLUTION
 * rather than about the filesystem.
 *
 * ⚠️ `'absent'` MEANS "NOTHING SET IT", NOT "THE FILE IS NOT THERE" — nothing
 * here stats anything, on purpose (see the header). In a development checkout
 * the answer is `'vendor'` whether or not the binary has been built yet, and
 * finding out that it has not is the engine's job, at spawn time, with the path
 * in the message.
 */
let resolvedSource: ScannerSource = 'absent';

export function scannerSource(): ScannerSource {
  return resolvedSource;
}

/**
 * In a packaged app, point the engine at the bundled binary — unless someone
 * has already pointed it somewhere themselves.
 *
 * In development this sets nothing, so the engine keeps using
 * `vendor/scanner/arm64/driveshark-scan`, which is step 2's development half.
 */
export function configureBundledScanner(): void {
  const existing = process.env[SCANNER_ENV];
  if (existing !== undefined && existing.length > 0) {
    resolvedSource = 'env';
    return;
  }

  if (!app.isPackaged) {
    resolvedSource = 'vendor';
    return;
  }

  process.env[SCANNER_ENV] = path.join(process.resourcesPath, BUNDLED_DIR, BINARY_NAME);
  resolvedSource = 'resources';
}

/**
 * The repository root, in development.
 *
 * ⚠️ DERIVED FROM THE BUNDLE'S OWN LOCATION, NEVER FROM `process.cwd()`. An app
 * launched from Finder starts with `/` as its working directory — the same trap
 * the engine's resolver refuses a relative `$DRIVESHARK_SCANNER` for — so a cwd
 * relative answer would work under `npm run dev` and fail for every user. The
 * main bundle is at `packages/app/dist/main/index.cjs`, so the root is four
 * levels up, and this is only ever consulted when the app is NOT packaged.
 */
function developmentProjectRoot(dirname: string): string {
  return path.resolve(dirname, '..', '..', '..', '..');
}

/**
 * The absolute path of the scanner to spawn, or `null` when there is not one.
 *
 * ⚠️ THE ENGINE OWNS THE ORDER, AND THIS ONLY SUPPLIES THE TWO THINGS IT CANNOT
 * KNOW: where the repository is in development, and where `Contents/Resources`
 * is when packaged. Re-implementing the order here would put a second copy of a
 * frozen decision — including the no-$PATH-fallback rule, which is the one most
 * likely to be "helpfully" relaxed by whoever is debugging a missing binary.
 *
 * `null` rather than a throw: a missing scanner is an ORDINARY state for this
 * product right now (the Swift half is still landing), and the app's answer to
 * it is to run on the mock and say so on every row — not to fail to start. The
 * engine's `ScannerNotFoundError` message is preserved in the log, because it
 * names every path that was checked and that is the whole value of it.
 */
export function resolveScanner(dirname: string): string | null {
  try {
    return resolveScannerBinary({
      env: process.env,
      ...(app.isPackaged
        ? { resourcesPath: process.resourcesPath }
        : { projectRoot: developmentProjectRoot(dirname) }),
    });
  } catch (err) {
    if (err instanceof ScannerNotFoundError) {
      logInfo('scanner-path', err.message);
      return null;
    }
    throw err;
  }
}

// Run on import. `index.ts` imports this module for its side effect, first,
// before any other module body is evaluated.
configureBundledScanner();
