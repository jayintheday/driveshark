/**
 * `driveshark treemap`, tested where the risk is.
 *
 * The command's only interesting properties are the ones a person debugging the
 * app at 1am depends on, and none of them need a filesystem:
 *
 *   - the row shape is fixed, so a column can be `cut` out of it;
 *   - the same snapshot dumps identically twice, so two dumps `diff` clean and
 *     a layout change shows up as exactly the rows that moved;
 *   - `--json` carries the same numbers as the TSV, so neither is a second,
 *     quietly-diverging rendering of the layout;
 *   - a wrong flag or a wrong node id produces ONE sentence and a non-zero exit,
 *     never a stack trace over the terminal it was meant to be read in.
 *
 * The fs wrapper gets a smoke test through a real temp file — enough to prove
 * the descriptor path and the missing-file sentence, and no more, because
 * everything else is already covered against a view.
 *
 * The mock snapshot is deliberately small: this suite is testing a printer, and
 * the layout's own properties are asserted at 200k nodes in the engine's tests.
 */

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { type Cell, buildMockSnapshot, matchCells, openMockSnapshot } from '@driveshark/engine';

import {
  TREEMAP_DEFAULTS,
  TREEMAP_USAGE,
  type TreemapArgs,
  parseTreemapArgs,
  runTreemapCommand,
  treemapCommand,
} from '../src/treemap.js';

const MOCK = { seed: 7, targetNodes: 2_000, maxDepth: 6 } as const;
const view = openMockSnapshot(MOCK);

function argsFor(overrides: Partial<TreemapArgs> = {}): TreemapArgs {
  return {
    snapshot: 'unused.dsks',
    rootId: null,
    width: TREEMAP_DEFAULTS.width,
    height: TREEMAP_DEFAULTS.height,
    depth: TREEMAP_DEFAULTS.depth,
    minTilePx: TREEMAP_DEFAULTS.minTilePx,
    expandSmaller: false,
    json: false,
    ...overrides,
  };
}

function linesOf(args: TreemapArgs): readonly string[] {
  const result = runTreemapCommand(view, args);
  if (!result.ok) throw new Error(`the command refused a valid request: ${result.message}`);
  return result.lines;
}

describe('parseTreemapArgs', () => {
  it('takes a snapshot path and fills in the shipped defaults', () => {
    const parsed = parseTreemapArgs(['snap.dsks']);
    expect(parsed.kind).toBe('run');
    if (parsed.kind !== 'run') return;
    expect(parsed.args).toEqual({
      snapshot: 'snap.dsks',
      rootId: null,
      width: TREEMAP_DEFAULTS.width,
      height: TREEMAP_DEFAULTS.height,
      depth: TREEMAP_DEFAULTS.depth,
      minTilePx: TREEMAP_DEFAULTS.minTilePx,
      expandSmaller: false,
      json: false,
    });
  });

  it('reads every flag, in any order relative to the path', () => {
    const parsed = parseTreemapArgs([
      '--depth', '5',
      '--json',
      'snap.dsks',
      '--root', '12',
      '--width', '800',
      '--expand-smaller',
      '--height', '600',
      '--min-tile', '0',
    ]);
    expect(parsed.kind).toBe('run');
    if (parsed.kind !== 'run') return;
    expect(parsed.args).toEqual({
      snapshot: 'snap.dsks',
      rootId: 12,
      width: 800,
      height: 600,
      depth: 5,
      minTilePx: 0,
      expandSmaller: true,
      json: true,
    });
  });

  it('asks for help before it asks for a snapshot', () => {
    expect(parseTreemapArgs(['--help']).kind).toBe('help');
    expect(parseTreemapArgs(['snap.dsks', '-h']).kind).toBe('help');
  });

  it('refuses bad arguments with one sentence naming what was wrong', () => {
    const cases: ReadonlyArray<readonly [readonly string[], RegExp]> = [
      [[], /needs the path to a snapshot/],
      [['--wdith', '900', 'snap.dsks'], /unknown option "--wdith"/],
      [['snap.dsks', '--width'], /--width needs a number/],
      [['snap.dsks', '--width', 'wide'], /--width needs a number, not "wide"/],
      [['snap.dsks', '--width', '0'], /--width needs a positive number of pixels/],
      // A negative number is a bad VALUE, not a missing one. The parser blamed
      // the wrong thing here — "starts with a dash" is not "is another flag".
      [['snap.dsks', '--depth', '-1'], /--depth needs a whole number/],
      [['snap.dsks', '--depth', '2.5'], /--depth needs a whole number/],
      [['snap.dsks', '--root', '-3'], /--root needs a node index/],
      [['snap.dsks', '--min-tile', '-1'], /--min-tile needs a number of pixels/],
      [['one.dsks', 'two.dsks'], /takes one snapshot, and was given two/],
    ];
    for (const [argv, expected] of cases) {
      const parsed = parseTreemapArgs(argv);
      expect(parsed.kind, `${argv.join(' ')} should not have parsed`).toBe('error');
      if (parsed.kind !== 'error') continue;
      expect(parsed.message).toMatch(expected);
      // One sentence, and no usage block dumped over the one fact that matters.
      expect(parsed.message).not.toContain('\n');
    }
  });

  it("treats a flag's missing value as missing rather than eating the next flag", () => {
    // `--root --json` once parsed as root "--json" -> NaN, and the error blamed
    // the number instead of the absent one.
    const parsed = parseTreemapArgs(['snap.dsks', '--root', '--json']);
    expect(parsed.kind).toBe('error');
    if (parsed.kind !== 'error') return;
    expect(parsed.message).toBe('--root needs a number.');
  });
});

describe('the TSV dump', () => {
  const lines = linesOf(argsFor());

  it('leads with a commented column header, then one row per cell', () => {
    expect(lines[0]).toBe('# index\tdepth\tnodeId\tkind\tx\ty\tw\th\tsize\tbranch\tname');
    expect(lines.length).toBeGreaterThan(20);
    const rows = lines.slice(1);
    for (const row of rows) {
      expect(row.split('\t')).toHaveLength(11);
    }
  });

  it('numbers rows by their index in the layout, starting at the root cell', () => {
    const root = (lines[1] ?? '').split('\t');
    expect(root[0]).toBe('0');
    expect(root[1]).toBe('0');
    expect(root[3]).toBe('node');
    expect(root[4]).toBe('0.0');
    expect(root[5]).toBe('0.0');
    expect(root[6]).toBe(`${TREEMAP_DEFAULTS.width.toFixed(1)}`);
    expect(root[7]).toBe(`${TREEMAP_DEFAULTS.height.toFixed(1)}`);
    expect(root[9]).toBe('-1');
    // The scanned root has no name of its own; its path lives in the manifest.
    expect(root[10]).toBe(view.manifest.volume.root);
  });

  it('prints x, y, w and h to exactly one decimal', () => {
    for (const row of lines.slice(1)) {
      for (const field of row.split('\t').slice(4, 8)) {
        expect(field, `${field} is not a one-decimal number`).toMatch(/^-?\d+\.\d$/);
      }
    }
  });

  it('sizes the way the UI does: one decimal, a space, never raw bytes', () => {
    for (const row of lines.slice(1)) {
      expect(row.split('\t')[8]).toMatch(/^-?\d+(\.\d)? (bytes?|KB|MB|GB|TB|PB)$/);
    }
  });

  /** Every `'smaller'` tile's printed name in a dump, in row order. */
  function smallerNames(rows: readonly string[] = lines): string[] {
    const out: string[] = [];
    for (const row of rows.slice(1)) {
      const f = row.split('\t');
      if (f[3] === 'smaller') out.push(f[10] ?? '');
    }
    return out;
  }

  it('names the synthetic tiles after what they hold, not after their parent', () => {
    // A 'smaller' or 'hidden' cell carries its PARENT's node id. A printer that
    // read the name straight off it would label the fold with the directory it
    // sits in, and the dump would look like a layout bug.
    const names = new Map<string, string>();
    for (const row of lines.slice(1)) {
      const f = row.split('\t');
      names.set(`${f[3]}:${f[0]}`, f[10] ?? '');
    }
    const smaller = [...names].filter(([key]) => key.startsWith('smaller:')).map(([, name]) => name);
    const hidden = [...names].filter(([key]) => key.startsWith('hidden:')).map(([, name]) => name);
    expect(smaller.length).toBeGreaterThan(0);
    // ⚠️ `smaller items`, AND THE WORDS ARE THE APP'S. The design-review pass
    // gave the fold one vocabulary everywhere it is described: the tile, the
    // inspector, the spoken row and this dump. `renderer/lib/scan-copy.ts`'s
    // `foldTitle` owns the spelling and this file cannot import it — a
    // different package — so the words are pinned here instead, which is what
    // makes a drift in either one visible.
    //
    // The singular travels with them: `1 smaller items` is wrong wherever it
    // is printed. `unattributed remainder` is the older half of the same
    // vocabulary and went the other way, from this file into the app.
    for (const name of smaller) {
      expect(name).toMatch(/^(1 smaller item|\d+ smaller items|unattributed remainder)$/);
    }
    expect(hidden).toEqual(['hidden space']);
  });

  it('speaks of one folded child in the singular', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE VIEWPORT IS THE FIXTURE, AND IT MOVED RATHER THAN THE         │
    // │  ASSERTION BEING RELAXED.                                             │
    // │                                                                       │
    // │  The default dump used to contain exactly one fold that had swallowed │
    // │  exactly one child. The QA loop raised the meaning floor to 8100 px^2 │
    // │  — a tile too narrow to carry its name now folds instead of drawing   │
    // │  `Gro...ers` — and at 1600x1000 every parent that used to drop its    │
    // │  single smallest child is now folded whole: the smallest fold left is │
    // │  two [verified: run 2026-08-17].                                      │
    // │                                                                       │
    // │  A bigger viewport gives those parents room again, which is a real    │
    // │  invocation of a real flag rather than a contrivance — the dump is a  │
    // │  debugging tool and `--width/--height` is how somebody asks it what   │
    // │  the map looks like on a larger screen. Three such folds at           │
    // │  3840x2160 [verified: run 2026-08-17].                                │
    // │                                                                       │
    // │  ⚠️ AND IT IS ASSERTED AS A PRESENCE, NOT A COUNT. How many parents   │
    // │  drop exactly one child is a property of the fixture that every floor │
    // │  re-tune changes; that the singular is SPELLED correctly when it      │
    // │  happens is the vocabulary claim, and it is what the second assertion │
    // │  states — the fold that says `1 smaller items` is the bug.            │
    // └───────────────────────────────────────────────────────────────────────┘
    const wide = smallerNames(linesOf(argsFor({ width: 3840, height: 2160 })));
    expect(wide.filter((name) => name === '1 smaller item').length).toBeGreaterThan(0);
    expect(wide.filter((name) => name === '1 smaller items')).toEqual([]);
  });

  it('dumps identically on a second run, so two dumps diff clean', () => {
    expect(linesOf(argsFor())).toEqual(lines);
  });

  it('carries no timestamp, elapsed time or other varying field', () => {
    // The whole value of the dump is that it is a diff. Anything that changes
    // between two runs of one snapshot destroys that, silently.
    const text = lines.join('\n');
    expect(text).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
    expect(text).not.toMatch(/\b\d+ ?ms\b/);
  });

  it('answers the options: fewer levels, a bigger floor, a different viewport', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ `depth: 5` NO LONGER DRAWS MORE THAN `depth: 4`, AND THAT IS THE  │
    // │  RULING WORKING RATHER THAN THE FLAG FAILING.                         │
    // │                                                                       │
    // │  Ruling 5 (`docs/briefs/treemap-context.md`): depth is a CAP, not the │
    // │  drawn depth. A parent that cannot seat two meaningful children stops │
    // │  before the budget does, so the map stops SHORT of the cap and every  │
    // │  level past the point it stopped costs nothing at all. The previous   │
    // │  version of this comment predicted exactly this and said to restate   │
    // │  the assertion when it happened; the QA loop's 8100 meaning floor is  │
    // │  what closed the last two rows.                                       │
    // │                                                                       │
    // │  Measured on this fixture at the default 1600x1000                    │
    // │  [verified: run 2026-08-17]: depth 1 -> 11 rows, depth 2 -> 32,       │
    // │  depth 3 (the default) -> 58, depth 4 -> 68, depth 5 -> 68,           │
    // │  depth 6 -> 68.                                                       │
    // │                                                                       │
    // │  ⚠️ SO THE STRICT COMPARISON MOVES TO A PAIR THAT STILL HAS DEPTH TO  │
    // │  GIVE RATHER THAN BEING WIDENED AND FORGOTTEN. `>=` at 4-vs-5 alone   │
    // │  would pass on a `--depth` flag that was ignored entirely, which is   │
    // │  the one thing this test exists to catch; 1 -> 2 -> 3 is strictly     │
    // │  increasing here and pins that the flag reaches the layout. The `>=`  │
    // │  is kept beside it as the CAP's own statement: a deeper cap never     │
    // │  draws FEWER tiles.                                                   │
    // │                                                                       │
    // │  ⚠️⚠️ IT HAS NOW MOVED TWICE BECAUSE THE DEFAULT DID, AND THE SECOND   │
    // │  MOVE IS WHY THE PAIRS ARE DERIVED RATHER THAN WRITTEN OUT. First:    │
    // │  `middle` was depth 3 against a default of 4; the default became 3,   │
    // │  so the two dumps were the same dump and `<` compared 58 with itself. │
    // │  It was re-aimed at depth 2 — and the default is 2 now, so the        │
    // │  identical failure happened again, in the same row, for the same      │
    // │  reason. A hand-picked literal beside a number that moves is a test   │
    // │  with a half-life.                                                    │
    // │                                                                      │
    // │  ⚠️ AND THE STRICT PAIR HAD TO MOVE ABOVE THE DEFAULT RATHER THAN     │
    // │  BELOW IT. The default is `DEPTH_MIN` now, so there is no in-range    │
    // │  depth shallower than it to compare against — depth 1 is reachable    │
    // │  from the CLI, which the app's control does not offer, so it is used  │
    // │  for the floor comparison and the strict rung is the default against  │
    // │  one level DEEPER. The claim is unchanged: the flag reaches the       │
    // │  layout, and each extra level adds rows until the fixture runs out.   │
    // └───────────────────────────────────────────────────────────────────────┘
    const deeper = linesOf(argsFor({ depth: 5 }));
    const shallower = linesOf(argsFor({ depth: 1 }));
    const oneDeeper = linesOf(argsFor({ depth: TREEMAP_DEFAULTS.depth + 1 }));
    // A deeper cap never draws FEWER tiles — the cap's own statement.
    expect(deeper.length).toBeGreaterThanOrEqual(lines.length);
    // ⚠️ AND A STRICTLY INCREASING RUNG, which is what a `>=` alone cannot give:
    // `>=` would pass on a `--depth` flag that was ignored entirely, and that is
    // the one thing this row exists to catch.
    expect(shallower.length).toBeLessThan(lines.length);
    expect(lines.length).toBeLessThan(oneDeeper.length);
    expect(oneDeeper.length).toBeLessThanOrEqual(deeper.length);

    const coarse = linesOf(argsFor({ minTilePx: 40 }));
    expect(coarse.length).toBeLessThan(lines.length);

    const small = linesOf(argsFor({ width: 400, height: 300 }));
    expect((small[1] ?? '').split('\t').slice(6, 8)).toEqual(['400.0', '300.0']);
  });

  it('lays out a subtree when given --root, and refuses a node that is not there', () => {
    const child = view.children(view.rootIndex, 1)[0];
    expect(child).toBeDefined();
    if (child === undefined) return;
    const subtree = linesOf(argsFor({ rootId: child.index }));
    expect((subtree[1] ?? '').split('\t')[2]).toBe(String(child.index));
    // A re-rooted subtree is not a volume, so it reports no hidden space.
    expect(subtree.join('\n')).not.toContain('hidden space');

    const refused = runTreemapCommand(view, argsFor({ rootId: view.nodeCount + 5 }));
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.message).toContain(`it holds ${view.nodeCount} nodes`);
    expect(refused.message).not.toContain('\n');
  });

  it('drops the floor under --expand-smaller without losing the fold', () => {
    const expanded = linesOf(argsFor({ expandSmaller: true }));
    expect(expanded.length).toBeGreaterThan(lines.length);
    // ⚠️ NOT "no fold ever". No CHILD is folded away, but a parent's own
    // unattributed residual is still real and still gets a tile.
    expect(expanded.join('\n')).toContain('hidden space');
  });
});

describe('--json', () => {
  const tsv = linesOf(argsFor());
  const json = linesOf(argsFor({ json: true }));

  it('prints one object per cell and no header', () => {
    expect(json).toHaveLength(tsv.length - 1);
    for (const line of json) expect(() => JSON.parse(line)).not.toThrow();
  });

  it('carries exactly the TSV row, field for field', () => {
    for (let i = 0; i < json.length; i += 1) {
      const object = JSON.parse(json[i] ?? '{}') as Record<string, unknown>;
      const row = (tsv[i + 1] ?? '').split('\t');
      expect(String(object['index'])).toBe(row[0]);
      expect(String(object['depth'])).toBe(row[1]);
      expect(String(object['nodeId'])).toBe(row[2]);
      expect(object['kind']).toBe(row[3]);
      expect((object['x'] as number).toFixed(1)).toBe(row[4]);
      expect((object['y'] as number).toFixed(1)).toBe(row[5]);
      expect((object['w'] as number).toFixed(1)).toBe(row[6]);
      expect((object['h'] as number).toFixed(1)).toBe(row[7]);
      expect(object['size']).toBe(row[8]);
      expect(String(object['branch'])).toBe(row[9]);
      expect(object['name']).toBe(row[10]);
    }
  });

  it('carries the exact byte count as a string, so no size is rounded at 2^53', () => {
    const root = JSON.parse(json[0] ?? '{}') as Record<string, unknown>;
    expect(typeof root['bytes']).toBe('string');
    expect(String(root['bytes'])).toMatch(/^-?\d+$/);
    // The root cell covers the container: everything attributed, plus what the
    // walk could not attribute at all.
    expect(BigInt(String(root['bytes']))).toBe(
      view.node(view.rootIndex).size + BigInt(view.manifest.totals.hiddenBytes),
    );
  });
});

describe('parity with the app', () => {
  /**
   * ⚠️ READ AS TEXT, WHICH IS THE ONLY HONEST WAY TO ASK THIS QUESTION.
   *
   * `main/prefs.ts` is a MAIN-PROCESS module of a different package: importing
   * it here would either fail to resolve or drag Electron's neighbourhood into
   * the CLI's test process, and neither answers "do these two numbers agree".
   * `renderer-chrome.test.ts` made this call first for `DEPTH_MIN`/`DEPTH_MAX`
   * and the same reasoning applies from this side of the repo.
   */
  const prefsSource = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'src', 'main', 'prefs.ts'),
    'utf8',
  );

  /**
   * The DEFAULT_PREFS literal, not the whole file.
   *
   * ⚠️ SCOPED TO THE DECLARATION SO A COMMENT CANNOT SATISFY IT. The doc block
   * above `DEFAULT_PREFS` discusses `depth: 4` in prose; a `toContain` over the
   * raw file would pass on that sentence alone while the real value drifted to
   * something else. Narrowing to the object literal also makes a RENAME fail
   * loudly here rather than silently turning the pin into a no-op.
   */
  const literal = /export const DEFAULT_PREFS: NormalisedPrefs = \{([^}]*)\}/.exec(prefsSource);
  const defaults = literal?.[1];

  it('finds the app"s defaults where it expects them', () => {
    expect(
      defaults,
      'main/prefs.ts no longer declares `export const DEFAULT_PREFS: NormalisedPrefs = {…}` — ' +
        'this pin is reading nothing, which is the failure it exists to prevent',
    ).toBeDefined();
  });

  it('lays out at the depth the app ships, because that is what makes it a debugging tool', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE CLI EXISTS TO BE REACHED FOR FIRST (AGENTS.md: "works in the   │
    // │  CLI, fails in the app" narrows to the Electron layer immediately),   │
    // │  and that only narrows anything if both lay the same tree out the     │
    // │  same way. A CLI at depth 3 against an app at 4 would make EVERY      │
    // │  comparison a difference — the tool for telling real differences from │
    // │  noise, generating nothing but noise.                                 │
    // │                                                                      │
    // │  `main/prefs.ts` decides the number and carries the reasoning; this   │
    // │  is the drift alarm. It went unpinned through the 3-to-4 change and   │
    // │  the CLI had to be corrected by hand, which is exactly the kind of    │
    // │  follow-the-leader edit nobody remembers on the next one.             │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(defaults).toContain(`depth: ${TREEMAP_DEFAULTS.depth},`);
  });

  it('folds at the same honesty floor', () => {
    // `minTilePx` is design-owned and deliberately has no Settings control
    // (ruling 7: "the honesty floor, design-owned, one number"). One number
    // means one number in both places.
    expect(defaults).toContain(`minTilePx: ${TREEMAP_DEFAULTS.minTilePx},`);
  });
});

describe('the barrel', () => {
  it("hands the morph the layout's own cells, with no second Cell type in the way", () => {
    // ⚠️ THIS IS THE E1/E2 RECONCILIATION, ASSERTED RATHER THAN ASSUMED.
    // `rect-transition.ts` declares a structural subset of `Cell` for its own
    // signatures and the barrel does not export it. If the two shapes ever drift
    // apart, this line stops compiling — which is the point, since the app will
    // pass `layout.cells` straight into `matchCells` on every zoom.
    const cells: readonly Cell[] = [
      { nodeId: 3, parentCell: 0, depth: 1, x: 0, y: 0, w: 10, h: 10, size: 4n, kind: 'node', foldedCount: 0, foldedBytes: 0n, branch: 1 },
    ];
    const pairing = matchCells(cells, cells);
    expect(pairing.both).toHaveLength(1);
    expect(pairing.entering).toHaveLength(0);
    expect(pairing.exiting).toHaveLength(0);
  });
});

describe('treemapCommand', () => {
  // ⚠️ NOTHING CLEANS THIS UP, DELIBERATELY. `fs.rm` is banned from this
  // codebase (AGENTS.md), tests included: a utility that deletes files for a
  // living does not keep a recursive delete around for tidiness. A few KB in
  // the OS's own temp directory is the cheaper side of that trade.
  const dir = mkdtempSync(join(tmpdir(), 'driveshark-cli-'));
  const path = join(dir, 'fixture.dsks');
  writeFileSync(path, buildMockSnapshot(MOCK).bytes);

  function capture(argv: readonly string[]): { code: number; out: string; err: string } {
    let out = '';
    let err = '';
    const code = treemapCommand(argv, { out: (t) => (out += t), err: (t) => (err += t) });
    return { code, out, err };
  }

  it('dumps a real file exactly as the pure layer dumps the view', () => {
    const run = capture([path]);
    expect(run.code).toBe(0);
    expect(run.err).toBe('');
    expect(run.out).toBe(`${linesOf(argsFor()).join('\n')}\n`);
  });

  it('prints its own usage for --help and exits 0', () => {
    const run = capture(['--help']);
    expect(run.code).toBe(0);
    expect(run.out).toBe(TREEMAP_USAGE);
    expect(run.err).toBe('');
  });

  it('says what is wrong in one sentence, with no stack trace, and exits 1', () => {
    const missing = capture([join(dir, 'not-here.dsks')]);
    expect(missing.code).toBe(1);
    expect(missing.out).toBe('');
    expect(missing.err).toMatch(/^driveshark: cannot read .*not-here\.dsks: no such file\.\n$/);
    expect(missing.err).not.toContain('    at ');

    const directory = capture([dir]);
    expect(directory.code).toBe(1);
    expect(directory.err.split('\n')).toHaveLength(2);

    const badFlag = capture([path, '--deep', '4']);
    expect(badFlag.code).toBe(1);
    expect(badFlag.out).toBe('');
    expect(badFlag.err).toBe('driveshark: unknown option "--deep" for treemap.\n');
  });

  it('refuses a file that is not a snapshot, naming the file', () => {
    const notASnapshot = join(dir, 'garbage.dsks');
    writeFileSync(notASnapshot, Buffer.alloc(4096, 0x41));
    const run = capture([notASnapshot]);
    expect(run.code).toBe(1);
    expect(run.out).toBe('');
    expect(run.err).toContain(notASnapshot);
    expect(run.err.split('\n')).toHaveLength(2);
  });

  it('refuses a node id the snapshot does not have', () => {
    const run = capture([path, '--root', '9999999']);
    expect(run.code).toBe(1);
    expect(run.err).toMatch(/^driveshark: no node 9999999 in this snapshot: it holds \d+ nodes/);
  });
});
