/**
 * log.ts — the main process's three-line logger.
 *
 * Ported from BooksyBear unchanged, so app lines, engine lines and the Swift
 * scanner's own stderr all read as one greppable stream when a failure has to be
 * reconstructed from a captured log:
 *
 *     open --stdout /tmp/driveshark.log --stderr /tmp/driveshark.log -a DriveShark
 *
 * Everything goes to stderr for the same reason it does there — consistency, so
 * `LEVEL [area]` lines never arrive interleaved across two streams with no
 * ordering between them. It matters more here than it did in BooksyBear:
 * `docs/scanner-contract.md` makes the scanner's stdout STRICT NDJSON and its
 * stderr the human channel, so stderr is already where the other half of the
 * story is being written.
 *
 * ⚠️ NOTHING LOGGED HERE MAY CARRY USER DATA IT DOES NOT NEED TO. A log is the
 * one place a path is allowed to appear — it is how a packaging or permission
 * failure is diagnosed, and it never crosses to the renderer — but a log that
 * prints every directory it walks is a copy of somebody's disk in /tmp. Log the
 * paths that explain a failure, not the ones that describe a success.
 */

/** Info-level line, e.g. `INFO [scanner-path] {"source":"vendor"}`. */
export function logInfo(area: string, message: string): void {
  console.error(`INFO [${area}] ${message}`);
}

/** Warn-level line. */
export function logWarn(area: string, message: string): void {
  console.error(`WARN [${area}] ${message}`);
}

/**
 * Error-level line. The one level that must never be missing: a failure the
 * user only ever saw in the window is unreconstructable afterwards unless it is
 * also on this line.
 */
export function logError(area: string, message: string): void {
  console.error(`ERROR [${area}] ${message}`);
}
