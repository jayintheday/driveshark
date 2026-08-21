/**
 * app-snapshot-file.test.ts — the REAL snapshot path, against a real file.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  WHY THIS EXISTS SEPARATELY FROM `app-scan-service.test.ts`.             │
 * │                                                                          │
 * │  That file injects a snapshot opener, which is what makes the LIFECYCLE  │
 * │  assertable — you cannot count descriptors you did not hand out. But an  │
 * │  injected opener also means nothing there ever opens a file, reads a     │
 * │  128-byte header off a descriptor, parses a manifest out of the tail, or │
 * │  pages a 32-byte record. Every one of those is a place a real `.dsks`    │
 * │  can differ from a mock held in memory.                                  │
 * │                                                                          │
 * │  `driveshark-scan scan` does not exist yet (the vendored binary is the   │
 * │  M0 harness and answers `notImplemented` [verified: run]), so there is   │
 * │  no way to obtain a snapshot the honest way. This is the brief's own     │
 * │  fallback: write one with the engine's `buildMockSnapshot`, put it on    │
 * │  disk, and drive the service's real opener at it. What that proves is    │
 * │  everything from `done.snapshot` onward — the open, the manifest, the    │
 * │  layout, the paths, the close. What it does NOT prove is the walk, and   │
 * │  that is stated rather than implied.                                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildMockSnapshot } from '@driveshark/engine';
import { openSnapshotFile } from '@driveshark/engine/node';
import { SnapshotStore, type SnapshotOpener } from '../src/main/snapshot-store.js';

const dir = mkdtempSync(path.join(tmpdir(), 'driveshark-snap-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Write a real `.dsks` and hand back its path. */
function writeSnapshot(name: string, targetNodes = 2_000): string {
  const built = buildMockSnapshot({ targetNodes, maxDepth: 5, volumeRoot: '/Volumes/Fixture' });
  const file = path.join(dir, name);
  writeFileSync(file, built.bytes);
  return file;
}

/**
 * The production opener, verbatim from `main/ipc.ts`.
 *
 * ⚠️ COPIED RATHER THAN IMPORTED, AND THAT IS A KNOWN COST. `ipc.ts` imports
 * `electron` at module scope, so it cannot be loaded in a plain vitest process
 * at all — the constraint `main/icons.ts` and every other split in this package
 * exists to work around. The duplication is small and it is asserted against
 * the same engine function, so a change to the engine's contract breaks both.
 * Reported: the tidy fix is to lift this into its own Electron-free module.
 */
const opener: SnapshotOpener = (snapshotPath) => {
  let result: ReturnType<typeof openSnapshotFile>;
  try {
    result = openSnapshotFile(snapshotPath);
  } catch {
    return { ok: false, message: 'That scan result could not be read.' };
  }
  if (!result.ok) return { ok: false, message: result.refusal.message };
  const source = result.source;
  return { ok: true, opened: { view: result.view, close: () => source?.close() } };
};

describe('opening a real .dsks off disk', () => {
  it('reads the manifest the scan wrote', () => {
    const store = new SnapshotStore(opener);
    const file = writeSnapshot('one.dsks');
    const held = store.hold('s-1', file, {
      rootPathFrom: (view) => view.manifest.volume.root,
      isMock: false,
      isVolumeScan: true,
    });
    expect(held.ok).toBe(true);
    if (!held.ok) return;

    const m = held.held.view.manifest;
    // The four frozen groups, key-for-key with the NDJSON messages they mirror.
    expect(m.volume.root).toBe('/Volumes/Fixture');
    expect(m.volume.source === 'diskutil' || m.volume.source === 'statfs').toBe(true);
    expect(m.totals.nodeCount).toBeGreaterThan(0);
    expect(typeof m.scanner.capabilities.cloneMapping).toBe('boolean');
    expect(held.held.rootPath).toBe('/Volumes/Fixture');

    store.closeAll();
    expect(store.balanced).toBe(true);
  });

  it('builds an absolute path by substituting the root, whose name is empty', () => {
    // ⚠️ THE FROZEN RULING, EXERCISED AGAINST A REAL FILE. The root node's name
    // is empty because no single path component can represent
    // `/System/Volumes/Data`; a reader that forgot the substitution would
    // produce paths one component short, silently, in everything shown to the
    // user and everything handed to the deletion guard.
    const store = new SnapshotStore(opener);
    const held = store.hold('s-1', writeSnapshot('two.dsks'), {
      rootPathFrom: (view) => view.manifest.volume.root,
      isMock: false,
      isVolumeScan: true,
    });
    expect(held.ok).toBe(true);
    if (!held.ok) return;

    const view = held.held.view;
    expect(view.name(view.rootIndex)).toBe('');
    expect(view.path(view.rootIndex, held.held.rootPath)).toBe('/Volumes/Fixture');

    // A child gets the root plus its own component, with exactly one slash.
    const child = view.children(view.rootIndex, 1)[0];
    expect(child).toBeDefined();
    if (child === undefined) return;
    const childPath = view.path(child.index, held.held.rootPath);
    expect(childPath.startsWith('/Volumes/Fixture/')).toBe(true);
    expect(childPath).not.toContain('//');

    store.closeAll();
  });

  it('refuses a file that is not a snapshot, and leaks nothing doing it', () => {
    const bad = path.join(dir, 'not-a-snapshot.dsks');
    writeFileSync(bad, 'this is not a DriveShark snapshot');
    const store = new SnapshotStore(opener);
    const held = store.hold('s-1', bad, {
      rootPathFrom: (view) => view.manifest.volume.root,
      isMock: false,
      isVolumeScan: true,
    });
    expect(held.ok).toBe(false);
    expect(store.balanced).toBe(true);
    expect(store.opened).toBe(0);
  });

  it('refuses a file that does not exist, without throwing', () => {
    // `openSnapshotFileSync` raises ENOENT; the adapter turns it into a
    // sentence, because an exception crossing the IPC boundary is reported by
    // Electron as an uncaught main-process error.
    const store = new SnapshotStore(opener);
    const held = store.hold('s-1', path.join(dir, 'nope.dsks'), {
      rootPathFrom: (view) => view.manifest.volume.root,
      isMock: false,
      isVolumeScan: true,
    });
    expect(held.ok).toBe(false);
    expect(store.balanced).toBe(true);
  });

  it('closes the first descriptor when a second snapshot replaces it', () => {
    // The same property `app-scan-service.test.ts` asserts with a counting
    // opener, here against real file descriptors — which is the case that
    // actually runs out of them.
    const store = new SnapshotStore(opener);
    const first = store.hold('s-1', writeSnapshot('a.dsks'), {
      rootPathFrom: (view) => view.manifest.volume.root,
      isMock: false,
      isVolumeScan: true,
    });
    expect(first.ok).toBe(true);
    const second = store.hold('s-2', writeSnapshot('b.dsks'), {
      rootPathFrom: (view) => view.manifest.volume.root,
      isMock: false,
      isVolumeScan: true,
    });
    expect(second.ok).toBe(true);
    expect(store.opened).toBe(2);
    expect(store.closed).toBe(1);
    expect(store.get('s-1')).toBeUndefined();
    expect(store.get('s-2')).toBeDefined();

    store.closeAll();
    expect(store.closed).toBe(2);
    expect(store.balanced).toBe(true);
  });

  it('survives opening and closing many snapshots in a row', () => {
    // ⚠️ THE SHAPE OF A DESCRIPTOR LEAK. One leak is invisible; the default
    // per-process limit on macOS is 256, so a leak shows up as the app
    // mysteriously failing after a few dozen rescans. Twenty is enough to catch
    // a per-hold leak and fast enough to keep in the suite.
    const store = new SnapshotStore(opener);
    const file = writeSnapshot('repeat.dsks');
    for (let i = 0; i < 20; i += 1) {
      const held = store.hold(`s-${i}`, file, {
        rootPathFrom: (view) => view.manifest.volume.root,
        isMock: false,
      isVolumeScan: true,
      });
      expect(held.ok).toBe(true);
    }
    store.closeAll();
    expect(store.opened).toBe(20);
    expect(store.closed).toBe(20);
    expect(store.balanced).toBe(true);
  });
});
