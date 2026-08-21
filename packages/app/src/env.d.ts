/**
 * env.d.ts — build-time constants, declared once for both processes.
 *
 * `__APP_VERSION__` is substituted by Vite (see `vite.config.ts` and
 * `electron.main.config.ts`) from `packages/app/package.json`'s `version` —
 * the same field electron-builder stamps into `CFBundleShortVersionString`,
 * `CFBundleVersion` and the DMG filename.
 *
 * ⚠️ ONE SOURCE, AND THE BUILD IS FATAL WITHOUT IT. Cast Gorilla shipped markup
 * saying "v1.4" over a bundle stamped 0.0.0, with a third value in
 * package.json, none of them agreeing — three copies of one fact is three
 * chances to be wrong. The reader in the Vite configs throws rather than
 * defaulting, because a plausible-looking wrong version shipped silently is the
 * exact failure this removes.
 *
 * Declared at `src/` root rather than under `renderer/` because MAIN needs it
 * too — `app:about` reports it, and About's version has to be the same string
 * the window shows.
 */

declare const __APP_VERSION__: string;
