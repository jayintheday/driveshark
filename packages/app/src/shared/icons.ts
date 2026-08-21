/**
 * icons.ts — the `driveshark-icon://` URL grammar, and the ONLY place it is
 * written down.
 *
 * Both sides compose and read the same strings from here: the renderer builds
 * an `<img src>` with `iconSrc()`, and main takes the URL Chromium hands its
 * protocol handler and reads it back with `parseIconUrl()`. Neither side
 * hardcodes the scheme, so the two cannot drift. Ported from BooksyBear's
 * `shared/covers.ts`, whose recipe this follows exactly.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  WHY A PROTOCOL HANDLER RATHER THAN ICON BYTES OVER IPC                  │
 * │                                                                          │
 * │  The inspector and the collector want a file icon per row. Sent over IPC │
 * │  as data URIs that is base64 (+33% bytes), and every URI is a string     │
 * │  RETAINED in the renderer's heap for as long as its row exists — against │
 * │  a product whose P0.5 criterion is a FLAT HEAP across a ten-second       │
 * │  sweep. With a URL, a re-scroll costs nothing: Chromium answers it from  │
 * │  its own cache without ever reaching main.                               │
 * │                                                                          │
 * │  And it keeps the paths rule intact. `nativeImage` needs a real path to  │
 * │  produce a file icon; this grammar carries `{scanId, nodeId}` and main   │
 * │  resolves the path at the moment it draws. The bytes reach the page; the │
 * │  location does not.                                                      │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ THE PRIVILEGE SET IS DELIBERATELY MINIMAL — see `main/icon-protocol.ts`
 * for which flags are set and, more importantly, which are not and why.
 *
 * ⚠️ THE URL SHAPE IS CONSTRAINED BY THE SCHEME BEING `standard: true`.
 * Chromium then parses the first segment as the HOST rather than as path:
 * `driveshark-icon://node/s1/42/64` gives `host === 'node'` and
 * `pathname === '/s1/42/64'`. Hence the constant `node` host — it is a grammar
 * marker, not a directory.
 *
 * ⚠️ `node` IS A NOUN, AND THE GRAMMAR CONTAINS NO VERB. That is the whole
 * security argument, inherited intact: there is no spelling of a
 * `driveshark-icon://` URL that could reveal, move, or delete anything. It can
 * only ever produce a picture of an icon.
 *
 * This file is deliberately free of Electron and of Node builtins: the renderer
 * imports it too, and `app-ipc-contract.test.ts` exercises it in a plain vitest
 * process.
 */

/** The custom scheme. Registered as privileged in `main/icon-protocol.ts`. */
export const ICON_SCHEME = 'driveshark-icon';

/**
 * The host segment for a node of an open scan.
 *
 * Present because a `standard` scheme MUST have a host, and naming it `node`
 * rather than something structural leaves room for a second noun later without
 * a breaking change to what already exists — the room BooksyBear's `book` host
 * turned out to need for `candidate`.
 */
export const ICON_HOST = 'node';

/**
 * The sizes an icon may be requested at, in CSS pixels.
 *
 * ⚠️ AN ALLOWLIST, AND THAT IS THE POINT. The renderer composes these URLs, so
 * an unbounded size would let a bug — or an injected script — make main render
 * and cache thousands of distinct sizes of every icon. Four sizes is four cache
 * generations. They are the powers of two macOS itself vends icons at, so no
 * request needs a resample that `nativeImage` would have to invent.
 *
 * Add one deliberately or not at all.
 */
export const ICON_SIZES: readonly number[] = [16, 32, 64, 128];

/**
 * The shape of a scan id, asserted on both sides.
 *
 * ⚠️ THIS PROVES THE SHAPE, NOT THE VALIDITY. Whether a scan is real is
 * membership of main's map of open snapshots — the `deviceId` rule. The
 * pattern's job is to refuse a malformed segment before it is ever used as a
 * Map key, so an absurd string cannot become a lookup with a plausible miss.
 * Minted by `main/scan-service.ts`; kept to `[a-z]+-\d+` for the same reason
 * job ids are (`main/jobs.ts`): it has to be readable in a log line.
 */
export const SCAN_ID_PATTERN = /^[a-z]+-\d+$/;

/**
 * Upper bound on a node id, purely as a sanity gate on parsed input. A snapshot
 * indexes its nodes from 0; eight million is the ceiling the architecture is
 * designed around and this is an order of magnitude past it. Anything larger is
 * a malformed URL, not a node.
 */
const MAX_NODE_ID = 100_000_000;

/** What an icon URL means, once it has been parsed and validated. */
export interface IconRequest {
  scanId: string;
  nodeId: number;
  /** One of `ICON_SIZES`. */
  px: number;
}

/** Why a URL was refused. The handler turns this into a 400. */
export type IconUrlParse =
  | { ok: true; request: IconRequest }
  | { ok: false; reason: string };

/**
 * Compose the `src` for one node's icon at one size.
 *
 * The scan id travels IN THE URL, which is what makes the response safe to
 * cache: a new scan mints a new id, so every icon URL from the old scan is
 * dead and the renderer, Chromium's cache and main all invalidate together
 * without anyone having to signal anyone.
 */
export function iconSrc(scanId: string, nodeId: number, px: number): string {
  return (
    `${ICON_SCHEME}://${ICON_HOST}/${encodeURIComponent(scanId)}` +
    `/${encodeURIComponent(String(nodeId))}/${encodeURIComponent(String(px))}`
  );
}

/**
 * Read a `driveshark-icon://` URL back, rejecting anything that is not exactly
 * the grammar above.
 *
 * ⚠️ EVERY SEGMENT IS UNTRUSTED. The renderer composes these strings, so the
 * handler sees whatever the page produced — a negative id, a `..`, an absurd
 * size, a half-escaped `%`. Each is REJECTED rather than coerced: a coerced
 * value is a request main never meant to serve, answered as though it had.
 *
 * The strongest safety property is structural rather than defensive: NO SEGMENT
 * EVER BECOMES A FILESYSTEM PATH. The scan id is a Map key and the node id is an
 * array index, so even a segment that got through every check below could only
 * ever miss a lookup. `..` is refused anyway, because a reader should not have
 * to reconstruct that argument to be sure.
 */
export function parseIconUrl(raw: string): IconUrlParse {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: 'not a URL' };
  }

  if (url.protocol !== `${ICON_SCHEME}:`) {
    return { ok: false, reason: `scheme is not ${ICON_SCHEME}:` };
  }
  // Chromium lowercases the host of a standard scheme; Node's URL leaves an
  // opaque host as written. Compare case-insensitively so both agree.
  if (url.hostname.toLowerCase() !== ICON_HOST) {
    return { ok: false, reason: `host is not "${ICON_HOST}"` };
  }
  if (url.port !== '' || url.username !== '' || url.password !== '') {
    return { ok: false, reason: 'authority carries a port or credentials' };
  }
  if (url.search !== '' || url.hash !== '') {
    return { ok: false, reason: 'query strings and fragments are not part of the grammar' };
  }

  const segments = url.pathname.replace(/^\//, '').split('/');
  if (segments.length !== 3) {
    return {
      ok: false,
      reason: `expected 3 path segments after "${ICON_HOST}", got ${segments.length}`,
    };
  }

  const decoded: string[] = [];
  for (const segment of segments) {
    let value: string;
    try {
      value = decodeURIComponent(segment);
    } catch {
      return { ok: false, reason: 'segment is not valid percent-encoding' };
    }
    if (
      value === '' ||
      value === '.' ||
      value === '..' ||
      value.includes('/') ||
      value.includes('\\')
    ) {
      return { ok: false, reason: 'segment is empty or contains a path separator' };
    }
    decoded.push(value);
  }

  const [scanId, rawNodeId, rawPx] = decoded as [string, string, string];

  if (!SCAN_ID_PATTERN.test(scanId)) {
    return { ok: false, reason: 'scan id is not a scan id' };
  }

  // `/^(0|[1-9][0-9]*)$/` and not `Number()`: the latter happily accepts ' 42',
  // '4e1', '0x2a' and '+42', all of which are a malformed URL wearing a
  // plausible number. Zero IS a valid node id — it is the snapshot's root.
  if (!/^(0|[1-9][0-9]*)$/.test(rawNodeId)) {
    return { ok: false, reason: 'node id is not a non-negative integer' };
  }
  const nodeId = Number(rawNodeId);
  if (nodeId > MAX_NODE_ID) return { ok: false, reason: 'node id is out of range' };

  if (!/^[1-9][0-9]*$/.test(rawPx)) return { ok: false, reason: 'size is not a positive integer' };
  const px = Number(rawPx);
  if (!ICON_SIZES.includes(px)) {
    return { ok: false, reason: `size ${px} is not one of ${ICON_SIZES.join(', ')}` };
  }

  return { ok: true, request: { scanId, nodeId, px } };
}
