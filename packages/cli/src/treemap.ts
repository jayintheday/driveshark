/**
 * `driveshark treemap` — lay a snapshot out and dump every cell.
 *
 * This is the debugging front door AGENTS.md promises. The command drives
 * `layoutTreemap` through the same pure entry the renderer imports, so "the map
 * is wrong" is reproducible in a terminal against the same `.dsks`, and
 * "works in the CLI, fails in the app" narrows to the Electron layer in one
 * command rather than after ten hypotheses.
 *
 * ⚠️ THE OUTPUT IS A DIFF, SO IT CONTAINS NOTHING THAT VARIES. No timestamp, no
 * elapsed milliseconds, no cell count that would shift a line number. The layout
 * is deterministic — same snapshot, same options, byte-identical cells — and
 * that property is only useful if the printer preserves it: two dumps of the
 * same snapshot taken a week apart must be `diff`-clean, and a dump before and
 * after a layout change must show exactly what moved.
 *
 * The command is split three ways so the interesting parts are testable without
 * a filesystem:
 *
 *   parseTreemapArgs   argv to options, or one sentence saying what was wrong
 *   runTreemapCommand  a view plus options to lines, or one sentence
 *   treemapCommand     the thin fs wrapper: open, run, print, close
 *
 * Only the last one touches a file, and it is the only one with nothing in it
 * worth asserting beyond "it opened the file and closed it again".
 */

import {
  type Cell,
  type SnapshotView,
  type TreemapLayout,
  formatBytes,
  layoutTreemap,
} from '@driveshark/engine';
import { openSnapshotFile } from '@driveshark/engine/node';

/** What the flags parsed to. */
export interface TreemapArgs {
  /** Path to the `.dsks`. */
  readonly snapshot: string;
  /** Arena index to lay out, or `null` for the snapshot's own root. */
  readonly rootId: number | null;
  readonly width: number;
  readonly height: number;
  /** Levels drawn below the root cell — `TreemapOptions.maxDepth`. */
  readonly depth: number;
  /** The honesty floor, in CSS px of short edge. */
  readonly minTilePx: number;
  readonly expandSmaller: boolean;
  readonly json: boolean;
}

/**
 * The defaults, exported because a test that hard-codes 1600 is a test that
 * still passes when the default changes underneath it.
 *
 * `depth: 2` and `minTilePx: 3` are the product's shipped values
 * (docs/briefs/treemap-context.md, rulings 5 and 7); the viewport is a
 * plausible window rather than a specified one.
 *
 * ⚠️ THE DEPTH IS 2 BECAUSE THE APP'S IS, AND THE PARITY IS THE POINT. The CLI
 * exists to be reached for first when something looks wrong in the app
 * (AGENTS.md: "works in the CLI, fails in the app" narrows to the Electron
 * layer immediately), and that only narrows anything if both are laying the
 * same tree out the same way. A CLI at 3 against an app at 2 would make every
 * comparison a difference. `main/prefs.ts`'s `DEFAULT_PREFS` is where the
 * number is decided and why — it has been 3, then 4, then 3, and is now 2 by
 * user decision; this follows it and never leads it.
 *
 * ⚠️ THIS FILE THEREFORE MOVES ON A PURELY VISUAL DECISION, which is worth
 * saying out loud because `packages/cli` was a SENTINEL leg on the two passes
 * before this one — asserted byte-identical to prove the work stayed in the
 * renderer. It is not one here, and the reason is `cli-treemap.test.ts`, which
 * reads `main/prefs.ts` as text and would go red if this number stayed behind.
 */
export const TREEMAP_DEFAULTS = {
  width: 1600,
  height: 1000,
  depth: 2,
  minTilePx: 3,
} as const;

export type ParsedTreemapArgs =
  | { readonly kind: 'run'; readonly args: TreemapArgs }
  | { readonly kind: 'help' }
  | { readonly kind: 'error'; readonly message: string };

export type TreemapOutcome =
  | { readonly ok: true; readonly lines: readonly string[] }
  | { readonly ok: false; readonly message: string };

export const TREEMAP_USAGE = `driveshark treemap — lay out a snapshot and print every cell

  driveshark treemap <snapshot.dsks> [options]

  --root <id>       arena index to lay out (default: the snapshot's root)
  --width <px>      viewport width  (default: ${TREEMAP_DEFAULTS.width})
  --height <px>     viewport height (default: ${TREEMAP_DEFAULTS.height})
  --depth <n>       levels drawn below the root (default: ${TREEMAP_DEFAULTS.depth})
  --min-tile <px>   short-edge floor below which a tile folds (default: ${TREEMAP_DEFAULTS.minTilePx})
  --expand-smaller  drop the floor and lay out every child
  --json            one JSON object per cell instead of the TSV
  --help            this message

One row per cell, in the layout's own order: depth-major, and the children of
one parent contiguous. Output is deterministic, so two dumps of one snapshot
diff clean.
`;

/** The TSV's columns, as a comment line. Comment-prefixed so `grep -v '^#'` leaves data. */
const TSV_HEADER = '# index\tdepth\tnodeId\tkind\tx\ty\tw\th\tsize\tbranch\tname';

/**
 * Parse `treemap`'s argv.
 *
 * Every failure produces one sentence naming the flag, because the alternative —
 * printing the usage block at somebody who mistyped `--wdith` — buries the one
 * fact they needed under thirty lines they had already read.
 */
export function parseTreemapArgs(argv: readonly string[]): ParsedTreemapArgs {
  let snapshot: string | null = null;
  let rootId: number | null = null;
  // Annotated, not inferred: `TREEMAP_DEFAULTS` is `as const`, so the inferred
  // type of each of these would be the literal 1600 rather than `number`.
  let width: number = TREEMAP_DEFAULTS.width;
  let height: number = TREEMAP_DEFAULTS.height;
  let depth: number = TREEMAP_DEFAULTS.depth;
  let minTilePx: number = TREEMAP_DEFAULTS.minTilePx;
  let expandSmaller = false;
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) break;

    if (arg === '--help' || arg === '-h') return { kind: 'help' };
    if (arg === '--expand-smaller') {
      expandSmaller = true;
      continue;
    }
    if (arg === '--json') {
      json = true;
      continue;
    }

    if (arg === '--root' || arg === '--width' || arg === '--height' || arg === '--depth' || arg === '--min-tile') {
      const raw = argv[i + 1];
      i += 1;
      // ⚠️ "STARTS WITH A DASH" IS NOT "IS ANOTHER FLAG", and treating it that
      // way blamed the wrong thing: `--depth -1` reported a MISSING value while
      // the value was right there and merely negative. So a token that parses as
      // a number is taken as the value however it starts, and the range checks
      // below say what is actually wrong with it.
      const value = raw === undefined ? Number.NaN : Number(raw);
      if (raw === undefined || (raw.startsWith('-') && !Number.isFinite(value))) {
        return { kind: 'error', message: `${arg} needs a number.` };
      }
      if (!Number.isFinite(value)) {
        return { kind: 'error', message: `${arg} needs a number, not "${raw}".` };
      }
      if (arg === '--root') {
        if (!Number.isInteger(value) || value < 0) {
          return { kind: 'error', message: `--root needs a node index, which is a whole number of at least 0, not "${raw}".` };
        }
        rootId = value;
      } else if (arg === '--width' || arg === '--height') {
        if (!(value > 0)) {
          return { kind: 'error', message: `${arg} needs a positive number of pixels, not "${raw}".` };
        }
        if (arg === '--width') width = value;
        else height = value;
      } else if (arg === '--depth') {
        if (!Number.isInteger(value) || value < 0) {
          return { kind: 'error', message: `--depth needs a whole number of levels of at least 0, not "${raw}".` };
        }
        depth = value;
      } else {
        if (!(value >= 0)) {
          return { kind: 'error', message: `--min-tile needs a number of pixels of at least 0, not "${raw}".` };
        }
        minTilePx = value;
      }
      continue;
    }

    if (arg.startsWith('-')) {
      return { kind: 'error', message: `unknown option "${arg}" for treemap.` };
    }
    if (snapshot !== null) {
      return { kind: 'error', message: `treemap takes one snapshot, and was given two ("${snapshot}" and "${arg}").` };
    }
    snapshot = arg;
  }

  if (snapshot === null) {
    return { kind: 'error', message: 'treemap needs the path to a snapshot. Try treemap --help.' };
  }

  return {
    kind: 'run',
    args: { snapshot, rootId, width, height, depth, minTilePx, expandSmaller, json },
  };
}

/**
 * Lay the snapshot out and format it. No filesystem, no process, no clock.
 *
 * The root id is validated HERE rather than at parse time because only a view
 * knows how many nodes there are — and "node 900000 is past the end of a
 * snapshot holding 12 nodes" is a far more useful sentence than "bad root".
 */
export function runTreemapCommand(view: SnapshotView, args: TreemapArgs): TreemapOutcome {
  const rootId = args.rootId ?? view.rootIndex;
  if (rootId >= view.nodeCount) {
    return {
      ok: false,
      message: `no node ${rootId} in this snapshot: it holds ${view.nodeCount} nodes, indexed 0 to ${view.nodeCount - 1}.`,
    };
  }

  const layout = layoutTreemap(view, rootId, {
    width: args.width,
    height: args.height,
    maxDepth: args.depth,
    minTilePx: args.minTilePx,
    expandSmaller: args.expandSmaller,
  });

  const lines: string[] = args.json ? [] : [TSV_HEADER];
  formatCells(view, layout, args.json, lines);
  return { ok: true, lines };
}

function formatCells(view: SnapshotView, layout: TreemapLayout, json: boolean, out: string[]): void {
  const { cells } = layout;
  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    if (cell === undefined) continue;
    const name = nameOf(view, cell);
    const x = round1(cell.x);
    const y = round1(cell.y);
    const w = round1(cell.w);
    const h = round1(cell.h);
    if (json) {
      // ⚠️ `bytes` IS A DECIMAL STRING, NOT A NUMBER. Sizes are `bigint` in the
      // layout precisely so conservation is exact, and routing them through a
      // JSON number would hand the one consumer that wants to check the
      // arithmetic a value already rounded at 2^53. The `size` field beside it
      // is the same quantity in the words the UI uses.
      out.push(
        JSON.stringify({
          index: i,
          depth: cell.depth,
          nodeId: cell.nodeId,
          kind: cell.kind,
          x,
          y,
          w,
          h,
          bytes: cell.size.toString(),
          size: formatBytes(cell.size),
          branch: cell.branch,
          name,
        }),
      );
    } else {
      out.push(
        `${i}\t${cell.depth}\t${cell.nodeId}\t${cell.kind}\t${x.toFixed(1)}\t${y.toFixed(1)}\t${w.toFixed(1)}\t${h.toFixed(1)}\t${formatBytes(cell.size)}\t${cell.branch}\t${escapeField(name)}`,
      );
    }
  }
}

/** One decimal place, and the SAME one in both formats, so `--json` and the TSV never disagree. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * What this tile is called.
 *
 * ⚠️ A SYNTHETIC TILE CARRIES ITS PARENT'S NODE ID, so reading a name straight
 * off `nodeId` would label the fold with the name of the directory it sits in —
 * the dump would then show two tiles of different sizes under one name and look
 * like a layout bug rather than a printing one. `kind` is checked first, always.
 */
function nameOf(view: SnapshotView, cell: Cell): string {
  if (cell.kind === 'hidden') return 'hidden space';
  if (cell.kind === 'smaller') {
    // A fold with nothing folded into it is pure residual: bytes the children do
    // not account for. Naming it "0 smaller items" would read as a bug.
    //
    // ⚠️ `smaller items`, AND THE WORDS ARE THE APP'S. The design-review pass
    // gave the fold one vocabulary across every surface it is described on;
    // `packages/app/src/renderer/lib/scan-copy.ts`'s `foldTitle` owns the
    // spelling, `main/scan-service.ts`'s `labelForKind` is the second copy, and
    // this is the third. It cannot import either — a different package, and the
    // CLI depends on the engine alone — so `cli-treemap.test.ts` pins the words
    // and this comment says where they came from. `unattributed remainder` is
    // the older half of the same vocabulary and travelled the other way: the
    // app took it from here.
    //
    // ⚠️ THE COUNT IS NOT GROUPED HERE AND IS IN THE APP. This is a dump whose
    // columns get parsed; a comma in a field a script is reading is a different
    // kind of wrong from an ungrouped number a person is reading. The SINGULAR
    // is not that kind of divergence and is carried: "1 smaller items" is
    // wrong wherever it is printed.
    if (cell.foldedCount <= 0) return 'unattributed remainder';
    return cell.foldedCount === 1 ? '1 smaller item' : `${cell.foldedCount} smaller items`;
  }
  const name = view.name(cell.nodeId);
  // ⚠️ THE SCANNED ROOT HAS NO NAME, BY THE FROZEN RULING: `nameLength == 0`,
  // and its absolute path lives in `manifest.volume.root` and only there. An
  // empty last column would make the root's row look truncated.
  return name === '' ? view.manifest.volume.root : name;
}

/**
 * Make a name safe for a tab-separated column.
 *
 * A file name may legally contain a tab or a newline — APFS forbids only `/` and
 * NUL — and one such name would shift every column after it for that row alone,
 * which is the sort of thing that gets read as a layout bug for an afternoon.
 * The backslash goes first so the escaping stays reversible. `--json` needs none
 * of this: `JSON.stringify` already escapes, and its consumer wants the real
 * bytes of the name rather than a rendering of them.
 */
function escapeField(value: string): string {
  if (!/[\\\t\n\r]/.test(value)) return value;
  return value.replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
}

/** Where the command's output goes. Injected so a test never writes to a real stream. */
export interface CommandIo {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

/**
 * The fs wrapper: open the snapshot, run the command, print, close.
 *
 * Exit codes are the scanner contract's, restricted to the two this command can
 * produce: 0, and 1 for everything that went wrong. A malformed snapshot is an
 * error rather than a refusal — the contract's 2 means "the scan was refused",
 * which is a thing that happens to a scan and not to a file that is already on
 * disk.
 */
export function treemapCommand(argv: readonly string[], io: CommandIo): number {
  const parsed = parseTreemapArgs(argv);
  if (parsed.kind === 'help') {
    io.out(TREEMAP_USAGE);
    return 0;
  }
  if (parsed.kind === 'error') {
    io.err(`driveshark: ${parsed.message}\n`);
    return 1;
  }
  const { args } = parsed;

  let opened: ReturnType<typeof openSnapshotFile>;
  try {
    opened = openSnapshotFile(args.snapshot);
  } catch (error) {
    // ⚠️ NO STACK TRACE. The reader throws on a file truncated under it and on
    // EIO, and both arrive here as something a person can act on only if it is
    // one sentence naming the path.
    io.err(`driveshark: cannot read ${args.snapshot}: ${describeOpenError(error)}\n`);
    return 1;
  }

  if (!opened.ok) {
    io.err(`driveshark: ${args.snapshot} is not a snapshot this build can read: ${opened.refusal.message}\n`);
    return 1;
  }

  try {
    const result = runTreemapCommand(opened.view, args);
    if (!result.ok) {
      io.err(`driveshark: ${result.message}\n`);
      return 1;
    }
    // One write rather than one per line: a dump of a large snapshot is tens of
    // thousands of rows, and a write syscall each is the slowest part of the
    // command by an order of magnitude.
    if (result.lines.length > 0) io.out(`${result.lines.join('\n')}\n`);
    return 0;
  } finally {
    // ⚠️ ALWAYS. `openSnapshotFile` hands back a live descriptor, and the layout
    // can throw — a `finally` is the only version of this that survives the day
    // somebody adds a throwing validation to the printer.
    opened.source?.close();
  }
}

/** An errno turned into a sentence. Falls back to the message, never to a stack. */
function describeOpenError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  if (code === 'ENOENT') return 'no such file.';
  if (code === 'EACCES' || code === 'EPERM') return 'permission denied.';
  if (code === 'EISDIR') return 'that is a directory, not a snapshot.';
  const message = error instanceof Error ? error.message : String(error);
  return message.endsWith('.') ? message : `${message}.`;
}
