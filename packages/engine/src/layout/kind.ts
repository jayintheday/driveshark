/**
 * layout/kind.ts — one rule table, and the deletion-safety claim it makes.
 *
 * ⚠️ THE KIND COLOUR MODE WAS REMOVED (user decision, 2026-08-23) AND THIS FILE
 * IS WHAT SURVIVED IT. `KindIndex`, `computeKindIndex` and `KIND_ORDER`'s public
 * role went with the mode; the table, `classifyName` and `regenerates` stayed,
 * because the mode was never the dangerous consumer. The last commit carrying
 * the whole feature — walk, index, wire fields, renderer — is `8608c6d`, tagged
 * `kind-mode-final`, and the removal is the single commit after it, so a
 * `git revert` of that one commit brings all of it back. The reasoning, and what
 * a revert does NOT restore, is in `docs/briefs/kind-removal-context.md`.
 *
 * ⚠️ ONE TABLE, ONE PRODUCTION CONSUMER, AND LOSING THE SECOND ONE MAKES EVERY
 * ROW MORE LOAD-BEARING RATHER THAN LESS. The confirm modal annotates each
 * staged item with its deletion risk, and `regenerates` — amber, "this will come
 * back" — is exactly the cache class's rows. While the colour mode existed a
 * wrong row was also a wrong colour, which is a thing somebody might notice on
 * screen; now the only thing a wrong row produces is a false safety claim about
 * a user's files, and nothing on screen looks any different.
 *
 * ⚠️ THAT CONSUMER CONSTRAINS THE TABLE, AND IT IS WHY `.git` IS `code` AND
 * `Trash` IS ABSENT. The obvious reading of "special directories that classify
 * their subtree" puts both in `cache` alongside `Caches` and `DerivedData`.
 * Both would then be labelled `regenerates` in the confirm modal, and neither
 * does: a `.git` directory is the entire history of a project and a Trash is
 * the user's own staging area for things they have not finished deleting.
 * Telling somebody their repository will come back is the worst sentence this
 * product could print. So the cache class means REGENERABLE and nothing else,
 * `.git` classifies as `code` (which is what it is part of), and `Trash` has no
 * row at all so its contents classify by their own extensions.
 *
 * ⚠️ `classifyName` IS KEPT AS THE TEST SEAM AND IS NOT DEAD CODE. Nothing in
 * the product asks a name for its class any more — `regenerates` is the only
 * production caller of the table — but `regenerates` answers a single boolean,
 * so a test driving the tables through it can only ever see "cache" and "not
 * cache". `classifyName` is how `packages/app/test/renderer-risk.test.ts` asserts
 * that `.git` is `code` rather than merely not-cache, which is the row that
 * matters most and the one a boolean cannot distinguish from an absent one.
 */

/** The five classes the table can name. `null` is how it says "nothing matches". */
export type KindClass = 'media' | 'archive' | 'code' | 'cache' | 'document';

/**
 * Index to class, for `classifyName` alone.
 *
 * ⚠️ NO LONGER EXPORTED, AND THE `'other'` MEMBER LEFT WITH THE WALK. It was a
 * wire contract while `computeKindIndex` stored these indices in a `Uint8Array`
 * and `main/scan-service.ts` read the strings back out; the removal took both
 * ends. `'other'` was that walk's fallback for bytes nobody could attribute —
 * the table itself has never had a row that produces it, so keeping it here
 * would be a member of a return type nothing can return.
 */
const KIND_ORDER: readonly KindClass[] = ['media', 'archive', 'code', 'cache', 'document'];

const MEDIA = 0;
const ARCHIVE = 1;
const CODE = 2;
const CACHE = 3;
const DOC = 4;

function table(rows: ReadonlyArray<readonly [number, readonly string[]]>): Map<string, number> {
  const map = new Map<string, number>();
  for (const [cls, names] of rows) {
    for (const name of names) map.set(name, cls);
  }
  return map;
}

/**
 * Extensions, lower-cased, without the dot. Applied to FILES and to
 * DIRECTORIES alike, because on macOS a great many directories are bundles
 * whose extension is the only thing that says what they hold — `.app`,
 * `.photoslibrary`, `.fcpbundle`, `.xcarchive`. A bundle is answered for by its
 * own extension rather than by what is inside it, which is both simpler and more
 * accurate than descending into an app to discover it is full of code.
 */
const EXTENSION_CLASS = table([
  [MEDIA, [
    // Moving pictures
    'mov', 'mp4', 'm4v', 'avi', 'mkv', 'mpg', 'mpeg', 'm2v', 'mts', 'm2ts', 'wmv', 'webm', 'ogv',
    'flv', '3gp', 'dv', 'mxf', 'r3d', 'braw', 'prproj', 'fcpbundle', 'imovielibrary', 'photoslibrary',
    // Sound
    'wav', 'aif', 'aiff', 'aifc', 'caf', 'mp3', 'm4a', 'm4b', 'aac', 'flac', 'alac', 'ogg', 'oga',
    'opus', 'wma', 'mid', 'midi', 'logicx', 'band', 'als', 'aup3',
    // Still images, including the layered formats that are pictures before they are documents
    'jpg', 'jpeg', 'jpe', 'png', 'gif', 'tif', 'tiff', 'bmp', 'heic', 'heif', 'webp', 'avif', 'svg',
    'ico', 'icns', 'psd', 'psb', 'ai', 'eps', 'sketch', 'xcf', 'exr', 'hdr',
    // Camera raw
    'raw', 'dng', 'cr2', 'cr3', 'nef', 'nrw', 'arw', 'srf', 'orf', 'rw2', 'raf', 'pef', 'rwl',
  ]],
  [ARCHIVE, [
    'zip', 'zipx', 'tar', 'gz', 'tgz', 'bz2', 'tbz', 'tbz2', 'xz', 'txz', 'zst', 'lz4', 'lzma',
    '7z', 'rar', 'sit', 'sitx', 'cpio', 'jar', 'war', 'ear', 'apk', 'aar',
    // Disk images and installers: one file standing for a whole filesystem
    'dmg', 'sparseimage', 'sparsebundle', 'iso', 'img', 'cdr', 'pkg', 'mpkg', 'xip', 'xcarchive',
    'vmdk', 'vdi', 'qcow2', 'ova',
  ]],
  [CODE, [
    // Source
    'c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'hh', 'hxx', 'm', 'mm', 'swift', 'java', 'kt', 'kts',
    'scala', 'rs', 'go', 'py', 'pyi', 'rb', 'php', 'pl', 'pm', 'lua', 'sh', 'bash', 'zsh', 'fish',
    'js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx', 'vue', 'svelte', 'dart', 'cs', 'fs',
    'vb', 'r', 'jl', 'hs', 'ml', 'ex', 'exs', 'erl', 'clj', 'cljs', 'lisp', 'scm', 'asm', 's',
    'ipynb', 'sql', 'proto', 'graphql', 'gql',
    // Markup, style and configuration that lives in a repository
    'html', 'htm', 'xhtml', 'css', 'scss', 'sass', 'less', 'json', 'jsonc', 'json5', 'yaml', 'yml',
    'toml', 'ini', 'plist', 'xml', 'xsd', 'gradle', 'cmake', 'tf', 'tfvars', 'patch', 'diff',
    // Built code that is still code: a bundle, a library, an executable image
    'app', 'framework', 'bundle', 'appex', 'dylib', 'so', 'a', 'lib', 'dll', 'exe', 'wasm',
    'xcodeproj', 'xcworkspace', 'playground',
  ]],
  [CACHE, [
    // ⚠️ EVERY ROW HERE IS A CLAIM THAT DELETING IT IS RECOVERABLE, because
    // `regenerates` is exactly this class. Nothing goes in unless the thing
    // that wrote it will write it again.
    'cache', 'tmp', 'temp', 'log', 'pyc', 'pyo', 'o', 'obj', 'class', 'dsym', 'pch', 'gch',
    'ncb', 'ilk', 'pdb', 'swp', 'swo', 'crashlog', 'partial', 'download', 'crdownload',
  ]],
  [DOC, [
    'pdf', 'doc', 'docx', 'dot', 'dotx', 'odt', 'rtf', 'rtfd', 'txt', 'text', 'md', 'markdown',
    'rst', 'tex', 'bib', 'epub', 'mobi', 'azw', 'azw3', 'djvu', 'chm',
    'xls', 'xlsx', 'xlsm', 'ods', 'csv', 'tsv',
    'ppt', 'pptx', 'odp', 'key', 'pages', 'numbers',
  ]],
]);

/**
 * Directory names the table answers for by name, matched EXACTLY — no case
 * folding, no prefix matching.
 *
 * Exact is the conservative choice and it is deliberate. Every row here is a
 * claim about somebody's disk that a user never made, and a fuzzy match on
 * `Cache` would swallow a folder called `Cached Interviews`.
 *
 * ⚠️ EACH ROW NOW ANSWERS FOR ONE DIRECTORY AND NOT FOR ITS SUBTREE. The walk
 * that pushed a class down through the children left with the colour mode, and
 * `regenerates` was always asked one name at a time — the confirm sheet stages
 * the directory itself, so `Caches` is what is annotated and what is trashed.
 * A file INSIDE a `Caches` therefore answers `null` rather than `cache`, which
 * is the safe direction: it is not staged on its own, and if it ever were, the
 * sheet would decline to promise it comes back rather than promising wrongly.
 */
const SPECIAL_DIR_CLASS = table([
  [CACHE, [
    // System and application caches
    'Caches', 'Cache', 'caches', 'cache', '.cache', 'CachedData', 'Cache_Data', 'CacheStorage',
    'Logs', 'logs', 'tmp', 'temp', 'Temp',
    // Browser and Electron caches, which are usually the largest of these
    'Code Cache', 'GPUCache', 'ShaderCache', 'GrShaderCache', 'DawnCache', 'DawnGraphiteCache',
    'Application Cache', 'Service Worker', 'blob_storage',
    // Developer tool caches, each of which a single command rebuilds
    'DerivedData', 'ModuleCache.noindex', 'node_modules', '__pycache__', '.venv',
    '.gradle', '.m2', '.npm', '.yarn', '.pnpm-store', '.parcel-cache', '.turbo', '.next', '.nuxt',
    '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', '.terraform',
    'iOS DeviceSupport', 'watchOS DeviceSupport', 'tvOS DeviceSupport',
  ]],
  [CODE, [
    // ⚠️ NOT `cache`. A repository's own metadata is the project's history and
    // nothing regenerates it. See the file header.
    '.git', '.svn', '.hg', '.github', '.vscode', '.idea',
  ]],
]);

/**
 * The class a single name implies, or `null` when nothing matches.
 *
 * `null` means "this name says nothing" rather than "this name is uninteresting"
 * — the distinction the removed walk used to let a file inherit its directory's
 * class before falling back, and the one a test needs to tell an absent row from
 * a wrong one. Extensions are matched case-insensitively; special directory
 * names exactly.
 *
 * A leading dot is not an extension — `.gitignore` is a name, not a `gitignore`
 * file — and neither is a trailing one.
 */
export function classifyName(name: string, isDir: boolean): KindClass | null {
  const index = classIndexOf(name, isDir);
  return index < 0 ? null : KIND_ORDER[index] ?? null;
}

/**
 * The confirm modal's amber annotation, and the cache class's rows exactly.
 *
 * ⚠️ THE ONLY PRODUCTION READER OF THIS TABLE, since the colour mode left. It is
 * asked in two places and they are the same claim about the same node: the
 * confirm sheet's chip and the inspector rail's badge, both handed this function
 * by `main.ts` rather than importing the engine themselves. A second rule for
 * either would be a UI that calls one thing recoverable and the other not.
 */
export function regenerates(name: string, isDir: boolean): boolean {
  return classIndexOf(name, isDir) === CACHE;
}

function classIndexOf(name: string, isDir: boolean): number {
  if (name.length === 0) return -1;
  if (isDir) {
    const special = SPECIAL_DIR_CLASS.get(name);
    if (special !== undefined) return special;
  }
  const dot = name.lastIndexOf('.');
  // `dot <= 0` covers both "no dot" and "the name IS a dotfile".
  if (dot <= 0 || dot === name.length - 1) return -1;
  const extension = name.slice(dot + 1).toLowerCase();
  return EXTENSION_CLASS.get(extension) ?? -1;
}
