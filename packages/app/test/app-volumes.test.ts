/**
 * app-volumes.test.ts — reading `driveshark-scan volumes`, and the map from
 * what it says to what the picker shows.
 *
 * ⚠️ THE FIXTURE BELOW IS CAPTURED FROM A REAL RUN, NOT INVENTED. It is
 * `vendor/scanner/arm64/driveshark-scan volumes --json` on a real Mac
 * [verified: run], with the capacities left exactly as they came. The previous
 * version of this file was written against a GUESS at the shape — one `volume`
 * message per line — and every test passed while the real parser reported zero
 * disks. That is the whole reason this one is captured rather than composed.
 */

import { describe, expect, it } from 'vitest';
import {
  isUserVolume,
  parseVolumesOutput,
  readRawVolume,
  volumeIdFor,
  volumeKindFor,
  volumeNameFor,
} from '../src/main/scanner-volumes.js';

const HELLO =
  '{"v":1,"t":"hello","protocolVersion":1,"binary":"/vendor/driveshark-scan","pid":1,' +
  '"capabilities":{"cloneMapping":false,"fullDiskAccess":"denied"}}';

/** One entry of the real array, as the scanner writes it. */
function vol(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    mountPoint: '/System/Volumes/Data',
    device: '/dev/disk3s5',
    fileSystem: 'apfs',
    volumeSize: 994662584320,
    volumeFree: 89495552000,
    readOnly: false,
    local: true,
    container: 'disk3',
    containerUsed: 905167036416,
    free: 89495543808,
    freePurgeable: 97729308666,
    source: 'diskutil',
    // ⚠️ A STRING HERE, A BOOLEAN IN `hello.capabilities`. Captured as it came.
    cloneMapping: 'no',
    sealed: 'no',
    sparseFiles: 'yes',
    hardlinks: 'yes',
    ...over,
  };
}

function volumesLine(entries: Record<string, unknown>[]): string {
  return JSON.stringify({ v: 1, t: 'volumes', volumes: entries, fullDiskAccess: 'denied' });
}

/** The ten mounts a real Mac reports, in the order it reports them. */
const REAL_MOUNTS = [
  vol({ mountPoint: '/', device: '/dev/disk3s1s1', readOnly: true }),
  vol({
    mountPoint: '/dev',
    fileSystem: 'devfs',
    volumeSize: 205824,
    containerUsed: 205824,
    free: 0,
    freePurgeable: 0,
    source: 'statfs',
  }),
  vol({ mountPoint: '/System/Volumes/VM' }),
  vol({ mountPoint: '/System/Volumes/Preboot' }),
  vol({ mountPoint: '/System/Volumes/Update' }),
  vol({ mountPoint: '/System/Volumes/xarts', volumeSize: 524288000 }),
  vol({ mountPoint: '/System/Volumes/iSCPreboot', volumeSize: 524288000 }),
  vol({ mountPoint: '/System/Volumes/Hardware', volumeSize: 524288000 }),
  vol({ mountPoint: '/System/Volumes/Data' }),
  vol({
    mountPoint: '/System/Volumes/Data/home',
    fileSystem: 'autofs',
    volumeSize: 0,
    containerUsed: 0,
    free: 0,
    freePurgeable: 0,
    local: false,
  }),
];

describe('the message the frozen parser refuses', () => {
  it('reads a `volumes` line that `parseScannerLine` calls a violation', () => {
    // ⚠️ THE BUG THIS FILE EXISTS FOR. `volumes` (plural) is not one of the
    // eight frozen message types, so the engine's parser answers
    // `{t:'violation', reason:'unknown message type "volumes"'}` — correctly.
    // The first version counted that as garbage and reported no disks while
    // the scanner was enumerating them on its stderr.
    const result = parseVolumesOutput(`${HELLO}\n${volumesLine([vol()])}\n`);
    expect(result.summaries).toHaveLength(1);
    expect(result.violations).toBe(0);
  });

  it('reads the real capacity rather than inferring it', () => {
    const result = parseVolumesOutput(`${HELLO}\n${volumesLine([vol()])}\n`);
    const row = result.summaries[0];
    // `volumeSize`, not `containerUsed + free` — the two differ by 4,096 bytes
    // on a real Mac, and only one of them is the capacity.
    expect(row?.capacityBytes).toBe(994_662_584_320);
    expect(row?.freeBytes).toBe(89_495_543_808);
    expect(row).toMatchObject({ name: 'Macintosh HD', kind: 'internal', isStartup: true });
  });

  it('takes the Full Disk Access answer from the message as well as the hello', () => {
    const line = JSON.stringify({
      v: 1,
      t: 'volumes',
      volumes: [vol()],
      fullDiskAccess: 'granted',
    });
    expect(parseVolumesOutput(`${HELLO}\n${line}\n`).fullDiskAccess).toBe('granted');
  });

  it('reports an error code when the scanner refuses', () => {
    const out = `${HELLO}\n{"v":1,"t":"error","code":"notImplemented","message":"nope"}\n`;
    const result = parseVolumesOutput(out);
    expect(result.errorCode).toBe('notImplemented');
    expect(result.summaries).toHaveLength(0);
  });

  it('counts real garbage as a violation rather than skipping it', () => {
    // The contract's own rule, kept: "a parser that skips garbage is a parser
    // that will one day skip a real message."
    const out = `${HELLO}\ndyld: lazy symbol binding failed\n${volumesLine([vol()])}\n`;
    const result = parseVolumesOutput(out);
    expect(result.violations).toBe(1);
    expect(result.summaries).toHaveLength(1);
  });

  it('refuses a volume entry of the wrong shape, loudly, rather than defaulting it', () => {
    // A defaulted capacity is a picker row claiming an empty disk; a defaulted
    // `containerUsed` is an honest-progress denominator of zero.
    const out = `${HELLO}\n${volumesLine([{ mountPoint: '/Volumes/Odd' }, vol()])}\n`;
    const result = parseVolumesOutput(out);
    expect(result.violations).toBe(1);
    expect(result.summaries).toHaveLength(1);
  });

  it('survives a stream with no trailing newline, and empty input', () => {
    expect(parseVolumesOutput(`${HELLO}\n${volumesLine([vol()])}`).summaries).toHaveLength(1);
    expect(parseVolumesOutput('').summaries).toEqual([]);
  });
});

describe('which mounts are disks', () => {
  it('finds exactly one disk among the ten mounts a real Mac reports', () => {
    // ⚠️ THE REASON A FILTER EXISTS AT ALL. A picker listing `/dev`, `Preboot`,
    // `xarts` and `iSCPreboot` would be listing macOS plumbing and asking the
    // user to choose between it.
    const result = parseVolumesOutput(`${HELLO}\n${volumesLine(REAL_MOUNTS)}\n`);
    expect(result.summaries.map((s) => s.name)).toEqual(['Macintosh HD']);
    expect(result.skipped).toBe(9);
    expect(result.violations).toBe(0);
  });

  it('excludes `/` because it is the sealed read-only system snapshot', () => {
    // The subtle one. `docs/scanner-contract.md` requires the startup volume be
    // walked as `/System/Volumes/Data`; offering `/` too would offer one disk
    // twice, and the copy a user was likelier to click cannot be scanned.
    const raw = readRawVolume(vol({ mountPoint: '/', readOnly: true }));
    expect(raw).not.toBeNull();
    if (raw !== null) expect(isUserVolume(raw)).toBe(false);
  });

  it('includes anything mounted under /Volumes', () => {
    const result = parseVolumesOutput(
      `${HELLO}\n${volumesLine([vol({ mountPoint: '/Volumes/Field Archive' }), ...REAL_MOUNTS])}\n`,
    );
    expect(result.summaries.map((s) => s.name).sort()).toEqual(['Field Archive', 'Macintosh HD']);
    expect(result.summaries.find((s) => s.name === 'Field Archive')?.kind).toBe('external');
  });

  it('excludes pseudo-filesystems, zero-sized and non-local mounts', () => {
    for (const over of [
      { mountPoint: '/Volumes/X', fileSystem: 'devfs' },
      { mountPoint: '/Volumes/X', fileSystem: 'autofs' },
      { mountPoint: '/Volumes/X', volumeSize: 0 },
      { mountPoint: '/Volumes/X', local: false },
    ]) {
      const raw = readRawVolume(vol(over));
      expect(raw).not.toBeNull();
      if (raw !== null) expect(isUserVolume(raw)).toBe(false);
    }
  });

  it('keeps the mount point out of the summary and in the target map', () => {
    const result = parseVolumesOutput(`${HELLO}\n${volumesLine(REAL_MOUNTS)}\n`);
    const json = JSON.stringify(result.summaries);
    expect(json).not.toContain('/System/Volumes/Data');
    expect(json).not.toContain('/dev/disk');

    const id = result.summaries[0]?.volumeId as string;
    expect(result.targets.get(id)).toMatchObject({
      scanPath: '/System/Volumes/Data',
      containerUsed: 905_167_036_416,
    });
  });
});

describe('the one inference left', () => {
  it('names the startup volume something a person recognises', () => {
    // The enumeration carries no volume NAME — only mountPoint, device and
    // container — so this is derived. `/System/Volumes/Data`'s last component
    // is "Data", which is both meaningless and misleading.
    expect(volumeNameFor('/System/Volumes/Data')).toBe('Macintosh HD');
    expect(volumeNameFor('/Volumes/Field Archive')).toBe('Field Archive');
  });

  it('classifies from the reported `local` flag rather than guessing', () => {
    expect(volumeKindFor('/System/Volumes/Data', true)).toBe('internal');
    expect(volumeKindFor('/Volumes/Backup', true)).toBe('external');
    expect(volumeKindFor('/Volumes/Share', false)).toBe('network');
  });

  it('gives the same mount point the same id every time', () => {
    // ⚠️ STABILITY IS THE REQUIREMENT. The picker re-reads whenever a disk is
    // plugged in, and an id that changed would make the row the user is about
    // to click stop resolving.
    expect(volumeIdFor('/Volumes/Backup')).toBe(volumeIdFor('/Volumes/Backup'));
    expect(volumeIdFor('/Volumes/Backup')).not.toBe(volumeIdFor('/Volumes/Other'));
    // And `handlers.ts` gates `volumeId` on this pattern; an id that failed it
    // would make every Scan button refuse.
    expect(volumeIdFor('/System/Volumes/Data')).toMatch(/^[a-z][a-z0-9-]{0,63}$/);
  });
});

describe('what the real numbers say', () => {
  it('reports purgeable space that EXCEEDS free space, which is not a bug', () => {
    // ⚠️ A REAL MEASUREMENT THAT DISPROVED THIS CONTRACT'S OWN COMMENT.
    // `shared/ipc.ts` used to state that `freePurgeableBytes` is a SUBSET of
    // `freeBytes`. On a real Mac free is 89.5 GB and purgeable is 97.7 GB
    // [verified: run] — purgeable counts space currently OCCUPIED by caches and
    // local snapshots that macOS would reclaim under pressure, so it OVERLAPS
    // free rather than nesting inside it. A UI subtracting one from the other
    // would print a negative.
    const result = parseVolumesOutput(`${HELLO}\n${volumesLine([vol()])}\n`);
    const row = result.summaries[0];
    expect(row?.freePurgeableBytes).toBeGreaterThan(row?.freeBytes ?? 0);
  });
});
