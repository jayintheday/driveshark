/**
 * fda.ts — is Full Disk Access granted, and how do we know.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ DRIVESHARK NEVER ASKS FOR THIS PERMISSION, AND NOTHING HERE PROMPTS. │
 * │                                                                          │
 * │  `docs/tasks.md` P2.1: "the app does not demand the permission up front  │
 * │  — it scans, attributes the shortfall honestly, and offers a panel       │
 * │  explaining how to grant it. Permission prompts at first launch are how  │
 * │  utilities lose users." So this module answers "should that panel be     │
 * │  offered", and nothing more. Neither of its two sources can raise the    │
 * │  system consent dialog: a directory read without the grant returns EPERM │
 * │  silently, and the scanner's `hello` is a line of JSON.                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * TWO SOURCES, AND THEY ARE NOT EQUAL.
 *
 *   1. THE SCANNER'S OWN `hello`. Authoritative, because it is measured by the
 *      process that actually does the walking, on the volume being walked
 *      (`docs/scanner-contract.md`: `capabilities.fullDiskAccess` is
 *      `granted | denied | unknown`, and "unknown" is honest — the scanner can
 *      be certain it was refused, or certain it read a protected path, and in
 *      between it should not guess).
 *
 *   2. A TCC DIRECTORY PROBE, in this process. A fallback, used before any scan
 *      has run, because the panel has to be offerable on the picker screen.
 *
 * ⚠️ AN `unknown` FROM THE SCANNER DOES NOT OVERWRITE A KNOWN ANSWER. That is
 * the whole reason the three-state union exists rather than a boolean: a scan of
 * a folder the user owns tells you nothing about whether protected paths are
 * readable, and letting it clear a previously measured `denied` would make the
 * panel flicker away exactly when the shortfall it explains appeared.
 *
 * ⚠️ ELECTRON-FREE AND NODE-FREE. The probe is injected.
 */

import type { FdaStatus } from '../shared/ipc.js';
import { logInfo } from './log.js';

/** The scanner's word, from a `hello` line. */
export type FdaCapability = 'granted' | 'denied' | 'unknown';

export class FullDiskAccess {
  #status: FdaStatus | undefined;
  /** True once a SCANNER told us, which outranks the local probe forever after. */
  #fromScanner = false;

  /**
   * @param probe Reads something TCC protects and reports whether it worked.
   * @param now Injected so `probedAt` is assertable without a clock.
   */
  constructor(
    private readonly probe: () => Promise<boolean>,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  /**
   * Record what a scanner's `hello` said.
   *
   * Called on every spawn, including the ones that go on to fail — the `hello`
   * arrives before the scanner touches the filesystem, so even a scan that is
   * refused a moment later has already answered this question.
   */
  observe(capability: FdaCapability): void {
    if (capability === 'unknown') return; // See the header: never overwrites.
    const granted = capability === 'granted';
    if (this.#status?.granted !== granted) {
      logInfo('fda', `scanner reports ${capability}`);
    }
    this.#status = { granted, probedAt: this.now() };
    this.#fromScanner = true;
  }

  /**
   * The current answer, probing locally if a scanner has never spoken.
   *
   * ⚠️ CACHED, AND DELIBERATELY NOT RE-PROBED ON EVERY CALL. The grant can be
   * given in System Settings while the app is open, which is why `probedAt` is
   * on the wire — the UI presents this as an observation with an age rather
   * than as a live fact. Re-probing per call would be a filesystem round trip
   * on a channel the picker polls, to chase a change that the next scan's
   * `hello` reports authoritatively anyway.
   */
  async status(): Promise<FdaStatus> {
    if (this.#status !== undefined) return this.#status;
    const granted = await this.probe();
    this.#status = { granted, probedAt: this.now() };
    return this.#status;
  }

  /**
   * Discard the cached answer so the next `status()` measures again.
   *
   * The one caller is "the user just came back from System Settings", which is
   * the only moment the answer plausibly changed and nobody has scanned since.
   */
  invalidate(): void {
    if (this.#fromScanner) {
      // A scanner's measurement is not superseded by a local probe, which reads
      // one directory in this process rather than walking the volume.
      return;
    }
    this.#status = undefined;
  }
}
