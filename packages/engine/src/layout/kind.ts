/**
 * layout/kind.ts — what a thing IS, as opposed to how big it is.
 *
 * The Kind colour mode asks a different question from the Size mode: not "where
 * did the space go" but "what kind of space is it". A folder takes its dominant
 * class's colour at an opacity equal to that class's byte share, so a directory
 * that is 94% video reads as saturated media and one that is a genuine mixture
 * reads as a wash — the picture degrades honestly toward "no single answer"
 * rather than picking a winner and hiding the margin.
 *
 * The same table has a second consumer, and it is the dangerous one. The
 * confirm modal annotates each staged item with its deletion risk, and
 * `regenerates` — amber, "this will come back" — is exactly the cache class's
 * rows. ONE TABLE, TWO CONSUMERS, deliberately: a colour and a safety claim
 * that disagreed about what a cache is would be a UI that paints something
 * amber and then warns it is irreplaceable.
 *
 * ⚠️ THAT COUPLING CONSTRAINS THE TABLE, AND IT IS WHY `.git` IS `code` AND
 * `Trash` IS ABSENT. The obvious reading of "special directories that classify
 * their subtree" puts both in `cache` alongside `Caches` and `DerivedData`.
 * Both would then be labelled `regenerates` in the confirm modal, and neither
 * does: a `.git` directory is the entire history of a project and a Trash is
 * the user's own staging area for things they have not finished deleting.
 * Telling somebody their repository will come back is the worst sentence this
 * product could print. So the cache class means REGENERABLE and nothing else,
 * `.git` classifies as `code` (which is what it is part of), and `Trash` has no
 * row at all so its contents classify by their own extensions — which is also
 * the more informative picture: a Trash full of video should look like video.
 *
 * ⚠️ UNCLASSIFIED BYTES DILUTE THE SHARE RATHER THAN BEING GUESSED. Where the
 * scanner could not see — a denied subtree, an `aggregate` node standing for
 * files it no longer names, a `truncated` directory whose children are not all
 * present, or any residual between a directory's size and what its children
 * account for — those bytes go into an `unclassified` bucket that counts
 * toward the denominator of `sharePct` and toward no class's numerator. A
 * directory that is half unreadable therefore cannot read as 100% anything.
 * That is the same honesty rule as `hidden space` and the fold, applied to
 * colour.
 */

import { nodeFlags, type SnapshotView } from '../snapshot/view.js';

/** The five real classes plus the fallback. `other` is a real answer, not a null. */
export type KindClass = 'media' | 'archive' | 'code' | 'cache' | 'document' | 'other';

/**
 * The `Uint8` to class mapping, and the only one. `KindIndex.kindOf` stores
 * these indices; the wire and the renderer read the strings back through here.
 */
export const KIND_ORDER: readonly KindClass[] = ['media', 'archive', 'code', 'cache', 'document', 'other'];

const MEDIA = 0;
const ARCHIVE = 1;
const CODE = 2;
const CACHE = 3;
const DOC = 4;
const OTHER = 5;

/** One slot past the classes, for bytes nobody may attribute. Never a `KindClass`. */
const UNCLASSIFIED = KIND_ORDER.length;
/** Six class accumulators plus the unclassified bucket, per stack frame. */
const SLOTS = KIND_ORDER.length + 1;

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
 * `.photoslibrary`, `.fcpbundle`, `.xcarchive`. A bundle classifies its whole
 * subtree exactly as a special directory name does, which is both simpler and
 * more accurate than descending into an app to discover it is full of code.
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
 * Directory names that classify their entire subtree, matched EXACTLY — no
 * case folding, no prefix matching.
 *
 * Exact is the conservative choice and it is deliberate. Every row here is a
 * claim about somebody's disk that a user never made, and a fuzzy match on
 * `Cache` would swallow a folder called `Cached Interviews`. A deeper row
 * overrides a shallower one, which falls out of the walk: `.git` inside
 * `Caches` is `code` from there down.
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
 * `null` is not `'other'`: it means "this name says nothing", which is what
 * lets a file inherit its directory's class before falling back. Extensions are
 * matched case-insensitively; special directory names exactly.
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
 * Same table, same call: a rule that drifted from the colour would let the UI
 * paint a thing as a cache and then warn that it is irreplaceable, or worse,
 * the other way round.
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

/**
 * One entry per arena index.
 *
 * `kindOf[i]` indexes `KIND_ORDER`. `sharePct[i]` is 0 to 100, rounded DOWN —
 * a share the user can check against the inspector should never be rounded up
 * to a hundred it did not reach.
 */
export interface KindIndex {
  readonly kindOf: Uint8Array;
  readonly sharePct: Uint8Array;
}

/**
 * Classify every node in one pass.
 *
 * ⚠️ ONE EXPLICIT-STACK DFS, NEVER RECURSION. Depth is bounded by nothing the
 * format promises — a `.dsks` can describe a chain hundreds of levels deep, and
 * a recursive walk over one is a stack overflow rather than a slow answer.
 * Working memory is O(depth): a handful of parallel arrays indexed by stack
 * position, grown by doubling, and children are read one record at a time so a
 * 400,000-entry directory costs no more than a twelve-entry one.
 *
 * A DFS rather than the linear reverse pass the BFS ordering would allow,
 * because the two things being computed travel in opposite directions:
 * inheritance flows DOWN (a special directory paints its subtree) and dominance
 * rolls UP (a directory's colour is its subtree's largest class). One descent
 * carries both, and a reverse linear pass would need an accumulator per node —
 * seven numbers times eight million, which is the array this package exists not
 * to allocate.
 */
export function computeKindIndex(view: SnapshotView): KindIndex {
  const nodeCount = view.nodeCount;
  const kindOf = new Uint8Array(nodeCount);
  // ⚠️ Filled with `other`, not left at zero. Zero is `media` in `KIND_ORDER`,
  // so a node this walk never reaches — which a conforming snapshot has none
  // of, and a malformed one might — would otherwise arrive at the renderer
  // claiming to be video.
  kindOf.fill(OTHER);
  const sharePct = new Uint8Array(nodeCount);

  let capacity = 64;
  let frameNode = new Int32Array(capacity);
  /** Absolute arena index of the next child to visit. */
  let frameNext = new Int32Array(capacity);
  /** One past the last child, clamped to the arena. */
  let frameEnd = new Int32Array(capacity);
  /** Class inherited from the nearest enclosing special directory, or -1. */
  let frameInherit = new Int8Array(capacity);
  /** The directory's own rolled-up size, the denominator of its share. */
  let frameSize = new Float64Array(capacity);
  /** `SLOTS` accumulators per frame: bytes per class, then unclassified. */
  let accumulator = new Float64Array(capacity * SLOTS);

  const grow = (): void => {
    const next = capacity * 2;
    const nextNode = new Int32Array(next); nextNode.set(frameNode); frameNode = nextNode;
    const nextNext = new Int32Array(next); nextNext.set(frameNext); frameNext = nextNext;
    const nextEnd = new Int32Array(next); nextEnd.set(frameEnd); frameEnd = nextEnd;
    const nextInherit = new Int8Array(next); nextInherit.set(frameInherit); frameInherit = nextInherit;
    const nextSize = new Float64Array(next); nextSize.set(frameSize); frameSize = nextSize;
    const nextAcc = new Float64Array(next * SLOTS); nextAcc.set(accumulator); accumulator = nextAcc;
    capacity = next;
  };

  /** Push a directory frame. `index` is the arena index; `inherit` the class in force from above. */
  const push = (top: number, index: number, size: number, firstChild: number, childCount: number, inherit: number): void => {
    if (top >= capacity) grow();
    frameNode[top] = index;
    frameSize[top] = size;
    frameInherit[top] = inherit;
    // ⚠️ A node's children occupy one contiguous range and every child's index
    // is greater than its parent's (`docs/snapshot-format.md` §"Ordering").
    // Both are checked rather than assumed: a snapshot that violated either
    // would otherwise be an unbounded descent rather than a refusal.
    const usable = childCount > 0 && firstChild > index ? childCount : 0;
    frameNext[top] = firstChild;
    frameEnd[top] = usable === 0 ? firstChild : Math.min(firstChild + usable, nodeCount);
    const base = top * SLOTS;
    for (let slot = 0; slot < SLOTS; slot += 1) accumulator[base + slot] = 0;
  };

  const rootRecord = view.node(view.rootIndex);
  const rootIsDirectory = nodeFlags.isDirectory(rootRecord.flags);
  const rootOpaque = nodeFlags.isAggregate(rootRecord.flags) || nodeFlags.isAccessDenied(rootRecord.flags);
  if (!rootIsDirectory || rootOpaque) {
    // A single-node snapshot, or a root nobody could read. Nothing to descend.
    const own = rootOpaque ? -1 : classIndexOf(view.nameOf(rootRecord), rootIsDirectory);
    kindOf[view.rootIndex] = own < 0 ? OTHER : own;
    sharePct[view.rootIndex] = rootOpaque ? 0 : 100;
    return { kindOf, sharePct };
  }

  const rootClass = classIndexOf(view.nameOf(rootRecord), true);
  push(0, view.rootIndex, sizeOf(rootRecord.size), rootRecord.firstChild, rootRecord.childCount, rootClass);

  let top = 0;
  while (top >= 0) {
    const cursor = frameNext[top] ?? 0;
    if (cursor < (frameEnd[top] ?? 0)) {
      frameNext[top] = cursor + 1;
      const child = view.node(cursor);
      const bytes = sizeOf(child.size);
      const base = top * SLOTS;

      // ⚠️ AGGREGATE AND DENIED NODES ARE NEVER GUESSED AT. An `aggregate`
      // stands for files it no longer names and a denied subtree was never
      // read, so their bytes are real and unattributable. They take `other` at
      // a share of zero — which the renderer draws as an uncoloured tile — and
      // the bytes dilute every ancestor's share on the way up.
      if (nodeFlags.isAggregate(child.flags) || nodeFlags.isAccessDenied(child.flags)) {
        accumulator[base + UNCLASSIFIED] = (accumulator[base + UNCLASSIFIED] ?? 0) + bytes;
        kindOf[cursor] = OTHER;
        sharePct[cursor] = 0;
        continue;
      }

      if (nodeFlags.isDirectory(child.flags)) {
        const own = classIndexOf(view.nameOf(child), true);
        // A deeper special directory wins, which is what the stack gives for
        // free: the inherited value is replaced for this frame and everything
        // under it, and restored by the pop.
        const inherit = own >= 0 ? own : frameInherit[top] ?? -1;
        top += 1;
        push(top, cursor, bytes, child.firstChild, child.childCount, inherit);
        continue;
      }

      // A file: its own extension first, then the class it sits inside, then
      // `other`. A `.mov` in a Caches folder is media; an extensionless file in
      // one is cache.
      const own = classIndexOf(view.nameOf(child), false);
      const inherited = frameInherit[top] ?? -1;
      const cls = own >= 0 ? own : inherited >= 0 ? inherited : OTHER;
      accumulator[base + cls] = (accumulator[base + cls] ?? 0) + bytes;
      kindOf[cursor] = cls;
      sharePct[cursor] = 100;
      continue;
    }

    // Pop: every child has reported in, so this directory can be resolved.
    const base = top * SLOTS;
    const index = frameNode[top] ?? 0;
    const size = frameSize[top] ?? 0;

    let accounted = 0;
    for (let slot = 0; slot < SLOTS; slot += 1) accounted += accumulator[base + slot] ?? 0;
    // What the children do not account for. A `truncated` directory's missing
    // children land here, and so do a directory's own metadata and bytes lost
    // to hardlink dedup — the same residual the fold absorbs at every ring,
    // and it is unattributable for the same reason.
    const residual = size - accounted;
    if (residual > 0) accumulator[base + UNCLASSIFIED] = (accumulator[base + UNCLASSIFIED] ?? 0) + residual;

    let dominant = OTHER;
    let dominantBytes = 0;
    for (let cls = 0; cls < UNCLASSIFIED; cls += 1) {
      const bytes = accumulator[base + cls] ?? 0;
      // Strictly greater, so ties break toward the earlier class in
      // `KIND_ORDER` and the same snapshot always produces the same colour.
      if (bytes > dominantBytes) {
        dominantBytes = bytes;
        dominant = cls;
      }
    }
    kindOf[index] = dominant;
    // Zero-sized directories, and directories whose bytes are entirely
    // unclassified, get a share of zero — a colour at zero opacity, which is
    // the honest picture of "nothing here can be attributed".
    sharePct[index] = size > 0 ? Math.min(100, Math.floor((dominantBytes * 100) / size)) : 0;

    if (top > 0) {
      // Roll the whole breakdown up, unclassified included. The parent's
      // dominant class is its subtree's, not its immediate children's.
      const parentBase = (top - 1) * SLOTS;
      for (let slot = 0; slot < SLOTS; slot += 1) {
        accumulator[parentBase + slot] = (accumulator[parentBase + slot] ?? 0) + (accumulator[base + slot] ?? 0);
      }
    }
    top -= 1;
  }

  return { kindOf, sharePct };
}

/**
 * A node's size as a number of bytes, floored at zero.
 *
 * `size` is an i64 and a negative one is a double-count bug the format
 * deliberately keeps visible — but it is not a quantity of anything, so it
 * cannot be added to a class total. 2^53 bytes is nine petabytes, so the
 * conversion loses nothing a volume could contain.
 */
function sizeOf(size: bigint): number {
  return size > 0n ? Number(size) : 0;
}
