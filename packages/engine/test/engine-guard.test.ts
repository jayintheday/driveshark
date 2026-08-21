/**
 * The deletion guard, as an exhaustive table of literal paths.
 *
 * Literal, not generated. This is the code that stands between a user and a
 * missing operating system, and a table built from the same constants the
 * implementation uses would agree with a bug in those constants.
 */

import { describe, expect, it } from 'vitest';

import { guardPath, refusalMessage, type GuardContext, type RefusalKind } from '../src/index.js';

const ctx: GuardContext = {
  volumeRoots: ['/', '/System/Volumes/Data', '/Volumes/Field Archive'],
  homeDir: '/Users/tester',
};

const table: ReadonlyArray<readonly [string, RefusalKind | null]> = [
  // --- volume roots ---------------------------------------------------------
  ['/', 'volume-root'],
  ['/System/Volumes/Data', 'volume-root'],
  ['/System/Volumes/Data/', 'volume-root'],
  ['/Volumes/Field Archive', 'volume-root'],
  ['/Volumes/Field Archive/Footage', null],
  ['/Volumes/Not Mounted', null],

  // --- the mount container --------------------------------------------------
  ['/Volumes', 'mount-point'],
  ['/Volumes/', 'mount-point'],

  // --- the operating system -------------------------------------------------
  ['/System', 'system-path'],
  ['/System/Library', 'system-path'],
  ['/System/Library/CoreServices/Finder.app', 'system-path'],
  ['/bin', 'system-path'],
  ['/bin/zsh', 'system-path'],
  ['/sbin/mount', 'system-path'],
  ['/usr', 'system-path'],
  ['/usr/bin', 'system-path'],
  ['/usr/lib/dyld', 'system-path'],
  // The carve-out: /usr/local is Homebrew and hand-built tools, not Apple's.
  ['/usr/local', null],
  ['/usr/local/Cellar', null],
  ['/usr/local/Cellar/ffmpeg/7.1/bin/ffmpeg', null],
  // A path that merely starts with the same letters is not inside it.
  ['/usr/locale', 'system-path'],
  ['/usrfoo', null],

  // --- structural directories: themselves refused, contents allowed ---------
  ['/Library', 'system-path'],
  ['/Library/Application Support', null],
  ['/Library/Caches/com.example.thing', null],
  ['/Applications', 'system-path'],
  ['/Applications/Some App.app', null],
  ['/Users', 'system-path'],
  ['/Users/someone-else', null],
  ['/private', 'system-path'],
  ['/private/var/folders/xx', null],

  // --- home -----------------------------------------------------------------
  ['/Users/tester', 'home-itself'],
  ['/Users/tester/', 'home-itself'],
  ['/Users/tester/Desktop', 'home-standard-folder'],
  ['/Users/tester/Documents', 'home-standard-folder'],
  ['/Users/tester/Downloads', 'home-standard-folder'],
  ['/Users/tester/Library', 'home-standard-folder'],
  ['/Users/tester/Movies', 'home-standard-folder'],
  ['/Users/tester/Music', 'home-standard-folder'],
  ['/Users/tester/Pictures', 'home-standard-folder'],
  // Contents of every one of those are exactly what this product is for.
  ['/Users/tester/Downloads/huge.dmg', null],
  ['/Users/tester/Library/Caches/Xcode/DerivedData', null],
  ['/Users/tester/Library/Containers/com.example.app', null],
  // Not standard, so not protected.
  ['/Users/tester/Projects', null],
  ['/Users/tester/Desktop Backup', null],
  ['/Users/tester/DesktopThings/file', null],

  // --- trash ----------------------------------------------------------------
  ['/Users/tester/.Trash', 'trash'],
  ['/Users/tester/.Trash/old.zip', 'trash'],
  ['/Volumes/Field Archive/.Trashes', 'trash'],
  ['/Volumes/Field Archive/.Trashes/501/thing', 'trash'],
  // A name that merely contains it is not a Trash component.
  ['/Users/tester/Projects/.Trashcan', null],
  ['/Users/tester/Projects/Trash', null],

  // --- ordinary things, which must stay deletable ---------------------------
  ['/Users/tester/Movies/Renders/take-01.mov', null],
  ['/Volumes/Field Archive/Footage/2026/clip.mov', null],
  ['/opt/homebrew/Cellar', null],
];

describe('guardPath', () => {
  for (const [path, expected] of table) {
    it(`${expected === null ? 'allows' : `refuses (${expected})`} ${path}`, () => {
      expect(guardPath(path, ctx)).toBe(expected);
    });
  }

  it('refuses on a case-insensitive volume, where /system and /System are one directory', () => {
    expect(guardPath('/system/library', ctx)).toBe('system-path');
    expect(guardPath('/USR/BIN', ctx)).toBe('system-path');
    expect(guardPath('/Users/tester/desktop', ctx)).toBe('home-standard-folder');
    expect(guardPath('/users/tester/.trash', ctx)).toBe('trash');
  });

  it('collapses repeated slashes and trailing slashes before deciding', () => {
    expect(guardPath('//System//Library//', ctx)).toBe('system-path');
    expect(guardPath('/Users/tester//Desktop/', ctx)).toBe('home-standard-folder');
  });

  it('refuses anything it cannot parse, rather than allowing it', () => {
    // A guard whose unknown case is "allow" is not a guard.
    for (const bad of ['', 'relative/path', './x', '../x', 'C:\\Users', '/Users/tester/\0evil']) {
      expect(guardPath(bad, ctx)).not.toBeNull();
    }
  });

  it('does not depend on a volume root being spelled with a trailing slash', () => {
    const withSlashes: GuardContext = { ...ctx, volumeRoots: ['/Volumes/Field Archive/'] };
    expect(guardPath('/Volumes/Field Archive', withSlashes)).toBe('volume-root');
  });

  it('leaves the whole tree deletable when the context knows of no volumes and no home', () => {
    const bare: GuardContext = { volumeRoots: [], homeDir: '' };
    expect(guardPath('/Volumes/Whatever/thing', bare)).toBeNull();
    // Still refuses the OS: those refusals are not context-dependent.
    expect(guardPath('/', bare)).toBe('volume-root');
    expect(guardPath('/System/Library', bare)).toBe('system-path');
  });
});

describe('refusalMessage', () => {
  const kinds: readonly RefusalKind[] = [
    'volume-root',
    'mount-point',
    'system-path',
    'home-itself',
    'home-standard-folder',
    'trash',
    'protected',
  ];

  it('has one sentence for every kind, including the two only the live half produces', () => {
    for (const kind of kinds) {
      const message = refusalMessage(kind);
      expect(message.length).toBeGreaterThan(10);
      expect(message.endsWith('.')).toBe(true);
    }
    expect(new Set(kinds.map(refusalMessage)).size).toBe(kinds.length);
  });

  it('never produces protected from a path alone, and produces mount-point only for /Volumes', () => {
    // ⚠️ THE NAME USED TO SAY "mount-point OR protected" AND ASSERT ONLY
    // `protected` — while `mount-point` IS produced, for `/Volumes`. A test
    // whose name overclaims is worse than one that claims less, because the
    // next reader trusts the name and stops looking.
    //
    // `protected` needs live flag data (SIP, SF_IMMUTABLE) and is decided
    // main-side immediately before deletion, so a path alone can never yield
    // it. `mount-point` is structural for `/Volumes` — the container every
    // volume mounts inside, which is not itself a mounted volume — and
    // live-state everywhere else.
    const produced = new Map<RefusalKind, string[]>();
    for (const [path] of table) {
      const kind = guardPath(path, ctx);
      if (kind === null) continue;
      produced.set(kind, [...(produced.get(kind) ?? []), path]);
    }
    expect(produced.has('protected')).toBe(false);
    expect(produced.get('mount-point')).toEqual(['/Volumes', '/Volumes/']);

    // And every other kind really is exercised by the table, so a rule that
    // quietly stopped firing would show up here as a gap.
    for (const kind of ['volume-root', 'system-path', 'home-itself', 'home-standard-folder', 'trash'] as const) {
      expect(produced.get(kind)?.length ?? 0, `nothing in the table produces ${kind}`).toBeGreaterThan(0);
    }
  });
});
