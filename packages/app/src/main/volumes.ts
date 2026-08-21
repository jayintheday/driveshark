/**
 * volumes.ts — what is mounted, and the map from a `volumeId` to a place on the
 * disk that the renderer never sees.
 *
 * ⚠️ THE MAP IS THE SECURITY BOUNDARY, AND IT IS THE WHOLE REASON THIS IS A
 * SERVICE RATHER THAN A FUNCTION. `VolumeSummary` carries no mount point
 * (`shared/ipc.ts` says why), so `scan:start` receives a `volumeId` and NOTHING
 * ELSE — an id this process minted, resolved against a map this process holds.
 * An id the page invented resolves to nothing and the scan is refused. It is
 * BooksyBear's `Map<deviceId, Device>` rule, applied to disks, and it is what
 * makes it safe for an untrusted page to say "walk that one".
 *
 * ⚠️ ELECTRON-FREE AND NODE-FREE. Volume enumeration will need both when it is
 * real, and when it does it arrives as an INJECTED capability (`Enumerator`
 * below) rather than as an import — the `sampleCover` pattern from BooksyBear's
 * `ipc.ts`, so this file and its tests never need a BrowserWindow.
 *
 * PHASE 1 IS MOCK-BACKED, BEHIND THE INTERFACE IT WILL KEEP. Real enumeration
 * is `diskutil info -plist` for the container truth plus `statfs` as the
 * documented fallback (`docs/scanner-contract.md` §volume) — and the contract
 * is emphatic that the fallback is DANGEROUS, because `statfs` under-reports
 * `containerUsed` and that number flows straight into the hidden-space
 * arithmetic. So when the real enumerator lands it must record which of the two
 * answered, exactly as the scanner's `volume` message does.
 */

import { mockVolumes } from '@driveshark/engine';
import type { VolumeSummary } from '../shared/ipc.js';
import { logInfo } from './log.js';

/** Where a volume actually is. Main's eyes only. */
export interface VolumeTarget {
  /**
   * The path to hand the scanner.
   *
   * ⚠️ FOR THE STARTUP VOLUME THIS IS `/System/Volumes/Data`, NOT `/`.
   * `docs/scanner-contract.md` §semantics: `/` is a read-only sealed snapshot
   * and the user's bytes are on the Data volume. Deciding this here rather
   * than in the scanner means the decision is visible next to the volume list
   * it is a property of, instead of buried in a walk.
   */
  scanPath: string;
  name: string;
  /**
   * Container bytes in use, from the same source as `free`.
   *
   * ⚠️ THIS IS THE HONEST-PROGRESS DENOMINATOR, and it is on the TARGET rather
   * than on `VolumeSummary` because it is main's arithmetic input, not
   * something the picker renders — the picker gets `bytesExpected` on the job
   * and the tick (`shared/ipc.ts`). A volume scan is going to account for very
   * nearly this many bytes, which is what makes `bytes / containerUsed` a real
   * fraction from the first tick rather than one whose denominator is being
   * discovered as it fills. A FOLDER scan has no equivalent and gets no
   * fraction; `docs/tasks.md` P0.4's "motion and a rate" is the honest answer
   * there.
   */
  containerUsed: number;
}

/**
 * How the list is discovered. Injected, so the real implementation can spawn
 * `diskutil` without this module — or its tests — knowing that it does.
 */
export interface Enumerator {
  list(): Promise<{ summaries: VolumeSummary[]; targets: Map<string, VolumeTarget> }>;
  /**
   * Start or stop watching for mounts. Returns an unsubscribe.
   *
   * Real implementation is `NSWorkspace`'s mount/unmount notifications, which
   * is why it is a capability rather than a poll: `docs/tasks.md` P0.4 requires
   * the list to survive a disk being plugged in while the picker is open, and
   * a timer would either be slow enough to look broken or fast enough to spin
   * `diskutil` forever.
   */
  watch(onChange: () => void): () => void;
}

export class VolumeService {
  #targets = new Map<string, VolumeTarget>();
  #summaries: VolumeSummary[] = [];
  #unwatch: (() => void) | undefined;

  constructor(
    private readonly enumerator: Enumerator,
    /** Pushed on `EVT.volumes` whenever the set changes. */
    private readonly onChanged: (volumes: VolumeSummary[]) => void,
  ) {}

  /**
   * Re-read the list.
   *
   * ⚠️ THE TARGET MAP IS REPLACED WHOLESALE RATHER THAN MERGED. A volume that
   * has been unplugged must stop resolving — merging would leave its id alive
   * and pointed at a mount point that is no longer there, so a stale picker row
   * clicked a second later would hand the scanner a path into nothing.
   */
  async refresh(): Promise<VolumeSummary[]> {
    const { summaries, targets } = await this.enumerator.list();
    this.#summaries = summaries;
    this.#targets = targets;
    return summaries;
  }

  /** The last list read, without going back to the OS. */
  current(): VolumeSummary[] {
    return this.#summaries;
  }

  /**
   * Resolve an id the renderer sent.
   *
   * `undefined` for anything this process did not mint, which is the refusal
   * the whole boundary rests on.
   */
  resolve(volumeId: string): VolumeTarget | undefined {
    return this.#targets.get(volumeId);
  }

  /**
   * Turn mount/unmount pushes on or off.
   *
   * Idempotent in both directions: the picker calls `watch(true)` when it
   * appears, and a re-render or a second mount must not stack subscriptions.
   */
  watch(on: boolean): void {
    if (on) {
      if (this.#unwatch !== undefined) return;
      this.#unwatch = this.enumerator.watch(() => {
        void this.refresh().then((volumes) => this.onChanged(volumes));
      });
      logInfo('volumes', 'watching');
      return;
    }
    this.#unwatch?.();
    this.#unwatch = undefined;
  }

  /** Shutdown. */
  dispose(): void {
    this.watch(false);
  }
}

/**
 * Invented volumes, every row labelled as such.
 *
 * ⚠️ THE LIST IS THE ENGINE'S `mockVolumes()` SINCE PHASE 2, NOT A SECOND COPY.
 * Phase 1 kept its own in `main/mock-tree.ts`, which was the right call while
 * the engine's fixture was still being written and the wrong one to keep: two
 * mock volume lists is two things to notice when one of them stops matching the
 * mock snapshot's manifest. That file is deleted.
 *
 * ⚠️ EVERY ROW CARRIES `mockReason`, AND THAT IS NOT DECORATION. A disk tool
 * showing invented capacities that look exactly like measured ones is the worst
 * failure this product has — `AGENTS.md`: "a number is exactly the kind of
 * claim that looks equally true whether it was measured or assumed". The picker
 * renders the sentence on the row, next to the number it is about.
 *
 * ⚠️ THESE TARGETS NAME REAL-LOOKING MOUNT ROOTS (`/System/Volumes/Data`), WHICH
 * PHASE 1'S DID NOT, AND THE GUARD MOVED RATHER THAN WEAKENED. Phase 1 pointed
 * mock targets under `/dev/null/` so a stray spawn could not walk a real disk.
 * The engine's mock is more faithful — it is what the renderer agents develop
 * against — so the load-bearing guard is now structural instead: mock mode
 * never spawns anything (`scan-service.ts` opens `openMockSnapshot()` and has no
 * spawn on that branch), and every held mock scan is `isMock`, which refuses
 * reveal, terminal and delete before a path reaches the OS. The mock SNAPSHOT's
 * own root is still overridden to something that cannot exist, so a path shown
 * in the inspector or staged in the collector remains unmistakably fiction.
 */
export function mockEnumerator(reason: string): Enumerator {
  return {
    list: async () => {
      const summaries: VolumeSummary[] = [];
      const targets = new Map<string, VolumeTarget>();
      for (const volume of mockVolumes()) {
        summaries.push({
          volumeId: volume.id,
          name: volume.name,
          capacityBytes: volume.capacityBytes,
          freeBytes: volume.freeBytes,
          freePurgeableBytes: volume.freePurgeableBytes,
          kind: volume.isStartupVolume ? 'internal' : volume.removable ? 'external' : 'internal',
          isStartup: volume.isStartupVolume,
          mockReason: reason,
        });
        targets.set(volume.id, {
          scanPath: volume.mountRoot,
          name: volume.name,
          containerUsed: volume.usedBytes,
        });
      }
      return { summaries, targets };
    },
    // Nothing to watch: the fiction does not change. Returning a no-op
    // unsubscribe rather than throwing keeps `watch(true)` a safe call for the
    // picker in every build.
    watch: () => () => undefined,
  };
}
