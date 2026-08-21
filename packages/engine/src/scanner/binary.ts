/**
 * scanner/binary.ts — where `driveshark-scan` is, and the fallback we refuse to have.
 *
 * Resolution order, from `docs/scanner-contract.md`:
 *
 *   1. `$DRIVESHARK_SCANNER`, if set
 *   2. `vendor/scanner/arm64/driveshark-scan` in development, or
 *      `Contents/Resources/scanner/driveshark-scan` when packaged
 *   3. Hard error, naming both places that were checked.
 *
 * ⚠️ THERE IS NO PATH FALLBACK, AND THAT IS A DELIBERATE REFUSAL OF A
 * CONVENIENCE. A PATH hit is almost always a stale development build on the
 * developer's own machine — which means the one configuration guaranteed never
 * to reproduce the user's problem is also the one that silently keeps working.
 * Worse, it makes the packaging failure invisible: an app that shipped without
 * its scanner would find one on the machine of everybody who could have caught
 * it, and fail only for users.
 *
 * ⚠️ NO EXISTENCE CHECK ON `$DRIVESHARK_SCANNER`. If the override is set, it is
 * used, and a missing file surfaces as a spawn error naming the exact path that
 * was expected. Checking here would turn a loud failure into a resolution step
 * that quietly moves on to the next candidate — the exact behaviour the whole
 * rule exists to prevent.
 *
 * The env var itself is set by the app's `scanner-paths.ts` as an import-time
 * side effect, set-if-unset. That file is the shell agent's; this one only
 * reads what it finds.
 */

import { existsSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

export const SCANNER_ENV_VAR = 'DRIVESHARK_SCANNER';
export const SCANNER_EXECUTABLE = 'driveshark-scan';

/** The tracked directory a fresh clone has, whose contents are a build product. */
export const VENDOR_RELATIVE_PATH = join('vendor', 'scanner', 'arm64', SCANNER_EXECUTABLE);

/** Where `electron-builder` puts it inside the bundle. */
export const PACKAGED_RELATIVE_PATH = join('scanner', SCANNER_EXECUTABLE);

export interface ResolveScannerDeps {
  /** Usually `process.env`. Injected so a test never has to mutate the real one. */
  readonly env: Record<string, string | undefined>;
  /** The repository root in development. */
  readonly projectRoot?: string;
  /** `process.resourcesPath` when packaged. */
  readonly resourcesPath?: string;
  /** Injected so the "does it exist" question is testable without a filesystem. */
  readonly exists?: (path: string) => boolean;
}

export class ScannerNotFoundError extends Error {
  override readonly name = 'ScannerNotFoundError';
  /** Every place that was looked at, in order, so the message is actionable rather than merely true. */
  readonly checked: readonly string[];

  constructor(message: string, checked: readonly string[]) {
    super(message);
    this.checked = checked;
  }
}

/**
 * The absolute path of the scanner to spawn.
 *
 * Throws `ScannerNotFoundError` naming every candidate rather than returning
 * `null`: a caller that gets `null` writes its own message, and the message is
 * the entire value of this function.
 */
export function resolveScannerBinary(deps: ResolveScannerDeps): string {
  const exists = deps.exists ?? existsSync;
  const checked: string[] = [];

  const override = deps.env[SCANNER_ENV_VAR];
  if (override !== undefined && override.length > 0) {
    // No existence check — see the header. An absolute path is still required,
    // because a relative one would resolve against whatever the working
    // directory happened to be when the app was launched, and for a
    // double-clicked `.app` that is `/`.
    if (!isAbsolute(override)) {
      throw new ScannerNotFoundError(
        `$${SCANNER_ENV_VAR} is set to "${override}", which is not an absolute path. It must be absolute: an app launched from Finder starts with "/" as its working directory.`,
        [override],
      );
    }
    return override;
  }

  if (deps.resourcesPath !== undefined && deps.resourcesPath.length > 0) {
    const packaged = join(deps.resourcesPath, PACKAGED_RELATIVE_PATH);
    checked.push(packaged);
    if (exists(packaged)) return packaged;
  }

  if (deps.projectRoot !== undefined && deps.projectRoot.length > 0) {
    const vendored = resolve(deps.projectRoot, VENDOR_RELATIVE_PATH);
    checked.push(vendored);
    if (exists(vendored)) return vendored;
  }

  throw new ScannerNotFoundError(
    checked.length === 0
      ? `Cannot find ${SCANNER_EXECUTABLE}: neither a packaged resources path nor a project root was supplied, and $${SCANNER_ENV_VAR} is unset. Build it with scripts/build-scanner.sh, or set $${SCANNER_ENV_VAR} to an absolute path.`
      : `Cannot find ${SCANNER_EXECUTABLE}. Checked ${checked.join(' and ')}. There is no $PATH fallback on purpose — a $PATH hit is a stale development build that would hide this failure from everybody except users. Build it with scripts/build-scanner.sh, or set $${SCANNER_ENV_VAR} to an absolute path.`,
    checked,
  );
}
