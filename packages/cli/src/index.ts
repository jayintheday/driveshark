/**
 * @driveshark/cli — scan a volume and inspect a snapshot from a terminal.
 *
 * This is the debugging workhorse, and it is built before the UI on purpose.
 * Every failure the app can have — scanner binary missing from the bundle,
 * protocol version mismatch, a snapshot whose header does not reconcile, a
 * volume that refuses without Full Disk Access — is reproducible here in one
 * command, with the error printed in full, instead of by launching a window and
 * reading a log. It drives the same @driveshark/engine the Electron main
 * process does, so "works in the CLI, fails in the app" narrows to the Electron
 * layer immediately rather than being the first of ten hypotheses.
 *
 * Commands:
 *   driveshark treemap <snapshot>  lay the map out and dump every cell
 *
 * Still to land (docs/tasks.md):
 *   driveshark doctor              which scanner binary am I about to run
 *   driveshark scan <path>         write a snapshot, print the done payload
 *   driveshark inspect <snapshot>  header, counts, reconciliation arithmetic
 */

import { treemapCommand } from './treemap.js';

const USAGE = `driveshark — macOS disk-space visualizer, command line

  driveshark treemap <snapshot.dsks>   lay out a snapshot and print every cell
  driveshark --help                    this message

Run a command with --help for its own options.
`;

/**
 * Returns a process exit code rather than calling process.exit, so the command
 * surface stays callable from a test. Exit codes follow the scanner's own
 * table (docs/scanner-contract.md): 0 ok, 1 error, 2 refused, 3 reconciliation
 * drift, 130 cancelled.
 */
export async function run(argv: readonly string[]): Promise<number> {
  const command = argv[0];

  if (command === undefined || command === '--help' || command === '-h') {
    process.stdout.write(USAGE);
    return 0;
  }

  if (command === 'treemap') {
    return treemapCommand(argv.slice(1), {
      out: (text) => void process.stdout.write(text),
      err: (text) => void process.stderr.write(text),
    });
  }

  process.stderr.write(`driveshark: unknown command "${command}"\n`);
  return 1;
}

export {
  TREEMAP_DEFAULTS,
  TREEMAP_USAGE,
  parseTreemapArgs,
  runTreemapCommand,
  treemapCommand,
} from './treemap.js';
export type { CommandIo, ParsedTreemapArgs, TreemapArgs, TreemapOutcome } from './treemap.js';
