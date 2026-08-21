/**
 * icon-protocol.ts — the `driveshark-icon://` scheme, and nothing else.
 *
 * The Electron half of the icon pipeline, kept to two functions so that
 * everything with behaviour in it — the URL grammar (`shared/icons.ts`) and the
 * response shape (`icons.ts`) — stays importable by a plain vitest run. Ported
 * from BooksyBear's `cover-protocol.ts` recipe verbatim, including both of the
 * traps it records.
 *
 * ⚠️ THE PRIVILEGE SET IS DELIBERATELY MINIMAL, and each flag below is either
 * necessary or deliberately absent. This is the BooksyBear recipe, verified
 * there under the same `contextIsolation: true, sandbox: true` and the same
 * kind of CSP with only `img-src` widened:
 *
 *   standard: true    — required, or the URL has no host/path structure to
 *                       parse. It is also what makes the first segment a HOST,
 *                       which is why the grammar has a constant `node` host.
 *   secure: true      — treated as a trustworthy origin, so an `<img>` on a
 *                       secure page loads it without a mixed-content refusal.
 *   stream: true      — lets the handler answer with a streamed body.
 *   supportFetchAPI   — NOT set. `fetch('driveshark-icon://…')` from the page is
 *                       not a capability the inspector needs, and every
 *                       capability the page does not need is one that cannot be
 *                       misused.
 *   corsEnabled       — NOT set. Nothing cross-origin reads these.
 *   bypassCSP         — NOT set, emphatically. The page's CSP is the second
 *                       line of defence behind the whole paths rule; a scheme
 *                       that bypassed it would be a hole punched through the
 *                       thing being defended. `img-src driveshark-icon:` in
 *                       `index.html` grants exactly what is needed instead.
 */

import { protocol } from 'electron';
import { ICON_SCHEME } from '../shared/icons.js';
import { iconResponse, type IconResolver } from './icons.js';
import { logInfo } from './log.js';

/**
 * The live resolver, held in a module-level slot rather than captured in the
 * handler closure.
 *
 * `protocol.handle` may only be registered ONCE per scheme for the life of the
 * process, but the function that installs it runs again whenever a window is
 * re-created — on macOS, closing the last window and clicking the dock icon
 * does exactly that. Re-pointing this slot lets the second window's services
 * take over the same handler instead of throwing "already registered", which
 * Cast Gorilla hit with `ipcMain.handle` on precisely this path.
 */
let resolver: IconResolver | undefined;
let handled = false;

/**
 * Declare the scheme's privileges.
 *
 * ⚠️ MUST RUN BEFORE `app.whenReady()`, AND THE FAILURE IS SILENT. Chromium has
 * already built its scheme registry by the time the app is ready, so a late
 * call is INEFFECTIVE RATHER THAN AN ERROR — which presents as every icon
 * failing to load with nothing in any log to say why. `index.ts` calls this at
 * MODULE SCOPE for that reason, next to the other things that have to be true
 * before anything else runs.
 */
export function registerIconScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: ICON_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        stream: true,
        supportFetchAPI: false,
        corsEnabled: false,
        bypassCSP: false,
      },
    },
  ]);
}

/**
 * Serve the scheme from `resolve`. Safe to call again with a new resolver — see
 * the note on `resolver`. Must run AFTER `app.whenReady()`.
 */
export function installIconProtocol(resolve: IconResolver): void {
  resolver = resolve;
  if (handled) return;

  protocol.handle(ICON_SCHEME, (request) =>
    iconResponse(request.url, async (req) => {
      const current = resolver;
      if (current === undefined) {
        return { kind: 'error', message: 'no icon resolver is installed' };
      }
      return current(req);
    }),
  );
  handled = true;
  logInfo('icons', `serving ${ICON_SCHEME}://`);
}
