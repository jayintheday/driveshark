/**
 * icons.ts — turning a `driveshark-icon://` URL into a response.
 *
 * The half of the icon pipeline with behaviour in it, kept free of Electron so
 * `app-ipc-contract.test.ts` can drive the whole grammar-to-response path in a
 * plain vitest process. BooksyBear's `app-paths.test.ts` records why that
 * matters: a module that touches `electron` at import time cannot be loaded
 * outside an Electron process at all, so every rule inside one becomes
 * untestable.
 *
 * The Electron half — declaring the scheme's privileges and registering the
 * handler — is `icon-protocol.ts`, and it is two functions long on purpose.
 */

import type { IconRequest } from '../shared/icons.js';
import { parseIconUrl } from '../shared/icons.js';
import { logWarn } from './log.js';

/**
 * What resolving an icon produced.
 *
 * `missing` and `error` are separated because they are answered differently and
 * mean different things: a node with no icon to draw is an ordinary state (404),
 * and a resolver that broke is not (500). Folding them together would make "this
 * scan has no real files" indistinguishable from "the icon pipeline is
 * misconfigured", which is exactly the pair somebody debugging a blank inspector
 * needs to tell apart.
 */
export type IconResolution =
  /**
   * ⚠️ `Uint8Array<ArrayBuffer>`, NOT A BARE `Uint8Array`. Since TypeScript 5.7
   * the typed arrays are generic over their backing buffer, and `BodyInit`
   * accepts only a view over a real `ArrayBuffer` — a `Uint8Array` built over
   * an `ArrayBufferLike` (which is what a Node `Buffer`'s `.buffer` is, because
   * it may be a `SharedArrayBuffer`) is rejected by `new Response(...)`. The
   * narrower type pushes the copy to the one producer that has to make it,
   * rather than leaving a cast at the consumer.
   */
  | { kind: 'image'; bytes: Uint8Array<ArrayBuffer>; mime: string }
  | { kind: 'missing'; reason: string }
  | { kind: 'error'; message: string };

export type IconResolver = (request: IconRequest) => Promise<IconResolution>;

/**
 * How long Chromium may cache an icon.
 *
 * ⚠️ SAFE TO CACHE HARD BECAUSE THE SCAN ID IS IN THE URL. A new scan mints a
 * new id (`scan-service.ts`), so every URL from the old one is dead and the
 * page, Chromium's cache and main all invalidate together without anyone having
 * to signal anyone. It is BooksyBear's immutable-cover-cache argument with the
 * scan id playing the part of `lastModified`.
 */
const CACHE_CONTROL = 'public, max-age=31536000, immutable';

/**
 * Answer one protocol request.
 *
 * ⚠️ NEVER THROWS. `protocol.handle` reports a rejected handler as an
 * unhandled main-process error, and an icon is the least important thing in the
 * window — losing one must not be able to take the process with it. Every route
 * out of here is a `Response`.
 */
export async function iconResponse(url: string, resolve: IconResolver): Promise<Response> {
  const parsed = parseIconUrl(url);
  if (!parsed.ok) {
    // ⚠️ THE REASON GOES IN THE BODY, AND THE URL DOES NOT GO IN THE LOG. A
    // malformed icon URL is composed by our own renderer, so its contents are
    // a scan id and a node number rather than user data — but making that
    // judgement per-field on every log line is how one eventually goes wrong.
    // The reason alone says what was refused.
    logWarn('icons', `refused a URL: ${parsed.reason}`);
    return new Response(parsed.reason, { status: 400 });
  }

  let resolution: IconResolution;
  try {
    resolution = await resolve(parsed.request);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logWarn('icons', `resolver threw: ${message}`);
    return new Response('icon resolver failed', { status: 500 });
  }

  switch (resolution.kind) {
    case 'image':
      return new Response(resolution.bytes, {
        status: 200,
        headers: { 'content-type': resolution.mime, 'cache-control': CACHE_CONTROL },
      });
    case 'missing':
      // ⚠️ NOT CACHED. A 404 that Chromium remembered would survive the thing
      // that caused it being fixed — the classic "I granted Full Disk Access
      // and it still shows nothing" report.
      return new Response(resolution.reason, {
        status: 404,
        headers: { 'cache-control': 'no-store' },
      });
    case 'error':
      return new Response(resolution.message, {
        status: 500,
        headers: { 'cache-control': 'no-store' },
      });
  }
}

/**
 * Render one node's file icon, given the two capabilities that need Electron
 * and the filesystem.
 *
 * ⚠️ THE PATH LOOKUP HAPPENS HERE, IN MAIN, AND THE PAGE NEVER SEES IT. That is
 * the whole reason the icon is a protocol rather than an `<img src="file://…">`:
 * the URL carries `{scanId, nodeId}` and the location stays on this side.
 *
 * ⚠️ A MOCK SCAN ANSWERS `missing`, NOT A PLACEHOLDER PICTURE. `mock-tree.ts`'s
 * paths are fiction, so there is no file to take an icon from — and inventing a
 * generic folder glyph would make a fabricated result look one notch more real
 * than it is, which is the failure this product can least afford. Phase 2 wires
 * the real `NSWorkspace` icons when there are real files to take them from.
 */
export function createIconResolver(deps: {
  /** `{scanId, nodeId}` → a real place on disk, or `undefined`. Main's eyes only. */
  realPath: (scanId: string, nodeId: number) => string | undefined;
  /** True when this scan's paths are fiction. */
  isMock: (scanId: string) => boolean | undefined;
  /** `app.getFileIcon` + `nativeImage.toPNG()`, injected. */
  renderIcon: (path: string, px: number) => Promise<Uint8Array<ArrayBuffer> | null>;
}): IconResolver {
  return async (request) => {
    const mock = deps.isMock(request.scanId);
    if (mock === undefined) return { kind: 'missing', reason: 'no such scan' };
    if (mock) return { kind: 'missing', reason: 'this scan has no real files' };

    const path = deps.realPath(request.scanId, request.nodeId);
    if (path === undefined) return { kind: 'missing', reason: 'no such node' };

    const bytes = await deps.renderIcon(path, request.px);
    if (bytes === null) return { kind: 'missing', reason: 'no icon for this file' };
    return { kind: 'image', bytes, mime: 'image/png' };
  };
}
