/**
 * guard/guard-path.ts — the pure half of "refuse and say why".
 *
 * DriveShark's whole purpose is to point at large things and offer to remove
 * them, so its write path is its most dangerous surface and the one a green
 * test suite is least able to vouch for. This file is the part of that surface
 * that can be decided from a string and a little context, which means it can be
 * tested exhaustively against literal paths — and it is, in
 * `test/engine-guard.test.ts`.
 *
 * ⚠️ THIS IS NOT THE WHOLE GUARD, AND MUST NOT BE MISTAKEN FOR IT. Refusals
 * that depend on LIVE STATE — `SF_IMMUTABLE`, `UF_IMMUTABLE`, SIP protection,
 * a path that is a mount point right now, a path that changed under us since
 * the scan — are decided main-side against fresh `stat` data immediately before
 * deletion, because a snapshot can be minutes old and a file may have moved,
 * grown or gone. `'mount-point'` and `'protected'` are in the union below so
 * that both halves speak one vocabulary; only the live half produces them.
 *
 * ⚠️ IT REFUSES WHAT IT CANNOT PARSE. A guard whose unknown case is "allow" is
 * not a guard. Anything that is not an absolute, non-empty path is refused.
 *
 * ⚠️ MATCHING IS CASE-INSENSITIVE, DELIBERATELY. The default macOS volume is
 * case-INsensitive, so `/system` and `/System` are the same directory there and
 * a case-sensitive table would be bypassable by typing. On a case-sensitive
 * volume this refuses a little more than it strictly must, and refusing too
 * much is the correct direction to be wrong in when the alternative is deleting
 * an operating system.
 */

/** Why a path may not be deleted. */
export type RefusalKind =
  /** The root of a mounted volume. Deleting one is not a file operation. */
  | 'volume-root'
  /** A directory another volume is mounted at. Live-state; see the header. */
  | 'mount-point'
  /** Inside the operating system: `/System`, `/bin`, `/sbin`, `/usr` (bar `/usr/local`), `/Library` itself. */
  | 'system-path'
  /** The user's home directory itself. Its contents are fair game; it is not. */
  | 'home-itself'
  /** One of the standard home folders itself — Desktop, Documents, and the rest. Contents allowed. */
  | 'home-standard-folder'
  /** A Trash directory, or anything inside one. Already deleted; moving it again is meaningless. */
  | 'trash'
  /** SIP or an immutable flag says no. Live-state; see the header. */
  | 'protected';

export interface GuardContext {
  /** Mount roots currently known — `/`, `/System/Volumes/Data`, `/Volumes/Backup`, and so on. */
  readonly volumeRoots: readonly string[];
  /** The user's home directory, absolute. */
  readonly homeDir: string;
}

/**
 * Subtrees that are the operating system.
 *
 * `/usr` is here and `/usr/local` is carved out of it: `/usr/local` is where
 * Homebrew and hand-built tools live, it is not shipped by Apple, and a user
 * reclaiming 40 GB of it is a legitimate thing to want.
 */
const SYSTEM_SUBTREES = ['/system', '/bin', '/sbin', '/usr'] as const;
const SYSTEM_SUBTREE_EXCEPTIONS = ['/usr/local'] as const;

/**
 * Directories that are structural rather than owned: refused as THEMSELVES,
 * with their contents allowed.
 *
 * `/Library` is the one the brief names. The rest are an ADDITION, marked as
 * such so that trimming them is a one-line change if the orchestrator would
 * rather the table said only what was specified. Each is a directory whose
 * removal breaks the machine while its contents are ordinary things a user may
 * legitimately want gone — `/Applications` holds apps, `/Users` holds every
 * account, `/private` holds `/private/var`.
 */
const SYSTEM_SELF_ONLY_SPEC = ['/library'] as const;
const SYSTEM_SELF_ONLY_ADDED = ['/applications', '/users', '/private', '/opt', '/cores'] as const;
const SYSTEM_SELF_ONLY: readonly string[] = [...SYSTEM_SELF_ONLY_SPEC, ...SYSTEM_SELF_ONLY_ADDED];

/** The container every external volume mounts inside. Not a volume root itself. */
const VOLUMES_CONTAINER = '/volumes';

/**
 * The standard home folders. Refused as themselves; contents allowed.
 *
 * `Library` is on this list as well as being special-cased under `/`: `~/Library`
 * is where a user's application data lives, deleting the folder itself takes
 * every app's state with it, and deleting things INSIDE it is exactly what a
 * disk visualizer is for.
 */
const HOME_STANDARD_FOLDERS: readonly string[] = ['desktop', 'documents', 'downloads', 'library', 'movies', 'music', 'pictures'];

/** Path components that make a path a Trash path, wherever they appear. */
const TRASH_COMPONENTS = new Set(['.trash', '.trashes']);

/**
 * Normalise for comparison: collapse repeated slashes, drop a trailing slash,
 * lowercase.
 *
 * Returns `null` for anything that is not an absolute path, which the caller
 * turns into a refusal. No symlink resolution and no `..` collapsing happens
 * here — the caller is required to hand over a realpath'd path, because
 * resolving `..` textually against a path containing a symlink produces a
 * different directory than the kernel would, and a guard that disagrees with
 * the kernel about which directory it is looking at is worse than no guard.
 */
function normalise(path: string): string | null {
  if (typeof path !== 'string' || path.length === 0) return null;
  if (!path.startsWith('/')) return null;
  if (path.includes('\0')) return null;
  const collapsed = path.replace(/\/{2,}/g, '/');
  const trimmed = collapsed.length > 1 ? collapsed.replace(/\/+$/, '') : collapsed;
  return trimmed.toLowerCase();
}

/** Is `path` `prefix` itself, or inside it? Both already normalised. */
function isWithin(path: string, prefix: string): boolean {
  if (prefix === '/') return true;
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * May this path be deleted?
 *
 * `null` means nothing in the table objects — NOT that deletion is safe. The
 * live-state checks still have to run, and `shell.trashItem` is still the only
 * way anything is removed.
 */
export function guardPath(path: string, ctx: GuardContext): RefusalKind | null {
  const target = normalise(path);
  if (target === null) {
    // Refused, not thrown: the caller is a deletion path and an exception there
    // is a crash where a refusal was the honest answer. `'system-path'` is the
    // closest kind the frozen vocabulary offers — an `'unparseable'` kind would
    // be a spec change and is reported rather than invented.
    return 'system-path';
  }

  // Order follows the declaration order of `RefusalKind`, so the table reads in
  // the order it is written. Several refusals can be true at once — a Trash
  // inside a system directory — and the first is the one reported.

  if (target === '/') return 'volume-root';
  for (const root of ctx.volumeRoots) {
    const normalisedRoot = normalise(root);
    if (normalisedRoot !== null && target === normalisedRoot) return 'volume-root';
  }

  // `/Volumes` itself is where volumes mount, not a volume. Removing it removes
  // every mount point on the machine.
  if (target === VOLUMES_CONTAINER) return 'mount-point';

  for (const subtree of SYSTEM_SUBTREES) {
    if (!isWithin(target, subtree)) continue;
    if (SYSTEM_SUBTREE_EXCEPTIONS.some((allowed) => isWithin(target, allowed))) break;
    return 'system-path';
  }
  if (SYSTEM_SELF_ONLY.includes(target)) return 'system-path';

  const home = normalise(ctx.homeDir);
  if (home !== null && home !== '/') {
    if (target === home) return 'home-itself';
    if (target.startsWith(`${home}/`)) {
      const rest = target.slice(home.length + 1);
      // The folder ITSELF, not anything below it: no further separator.
      if (!rest.includes('/') && HOME_STANDARD_FOLDERS.includes(rest)) {
        return 'home-standard-folder';
      }
    }
  }

  for (const component of target.split('/')) {
    if (TRASH_COMPONENTS.has(component)) return 'trash';
  }

  return null;
}

/** One sentence per refusal, for the UI. A refusal the user can see beats one that silently does nothing. */
export function refusalMessage(kind: RefusalKind): string {
  switch (kind) {
    case 'volume-root':
      return 'That is the root of a volume, and DriveShark will not delete a whole volume.';
    case 'mount-point':
      return 'Another volume is mounted there, so removing it would unmount rather than free anything.';
    case 'system-path':
      return 'That belongs to macOS, and removing it would damage the system.';
    case 'home-itself':
      return 'That is your home folder itself; DriveShark can remove things inside it, but not the folder.';
    case 'home-standard-folder':
      return 'That is one of your standard folders; DriveShark can remove things inside it, but not the folder.';
    case 'trash':
      return 'That is already in the Trash, so there is nothing left to move.';
    case 'protected':
      return 'macOS marks that as protected, so it cannot be moved to the Trash.';
  }
}
