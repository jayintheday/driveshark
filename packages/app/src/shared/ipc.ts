/**
 * ipc.ts — the ONE shared IPC contract.
 *
 * Both the main process (handlers) and the renderer (via the preload bridge)
 * import channel names and payload types from here, so the two sides can never
 * drift. Ported from `booksybear/packages/app/src/shared/ipc.ts`, which took it
 * from Cast Gorilla: `REQ`/`EVT` tables, a `RequestMap` pairing each channel
 * with its params and result, and `CommandResult` instead of throwing across
 * IPC.
 *
 * Two kinds of channel:
 *  - REQUEST — renderer → main, request/response (`ipcRenderer.invoke` ↔
 *    `ipcMain.handle`). One payload object in, one typed result out.
 *  - EVENT   — main → renderer, fire-and-forget (`webContents.send` →
 *    `ipcRenderer.on`).
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  THE PATHS RULE — WHAT MAY AND MAY NOT CROSS THIS BOUNDARY                │
 * │                                                                          │
 * │  A DriveShark scan result is a map of somebody's life: every folder they  │
 * │  ever made, under their real name, in their home directory. The whole     │
 * │  tree lives in MAIN and the renderer is handed only what it must draw.    │
 * │                                                                          │
 * │  NAMES cross freely. A name is what the chart and the inspector are FOR;  │
 * │  withholding it would leave a picture of unlabelled wedges.               │
 * │                                                                          │
 * │  DISPLAY-PATH STRINGS cross in exactly two places, and both are places a  │
 * │  person is reading one deliberately:                                      │
 * │    · `tree:details`  — the inspector's "where is this" line.              │
 * │    · collector rows  — you may not ask somebody to confirm a deletion     │
 * │                        while hiding what is about to be deleted.          │
 * │  Nowhere else. Not in a job, not in a progress tick, not in a warning,    │
 * │  not in an error message, and never in an arc.                            │
 * │                                                                          │
 * │  THE RENDERER NEVER *SENDS* A PATH. Every action addresses a node by      │
 * │  `{scanId, nodeId}` — main holds the map from that pair to a real place   │
 * │  on the disk, exactly as BooksyBear's main holds the map from `deviceId`  │
 * │  to a mount point. A page cannot name a directory to read, to reveal or   │
 * │  to delete, because there is nowhere in this contract to put one.         │
 * │                                                                          │
 * │  ⚠️ THE ONE ALLOWLISTED EXCEPTION IS `collector:addDropped`, and it is an │
 * │  exception for a reason no other channel has: a drop from Finder          │
 * │  originates OUTSIDE the app, so there is no node id to name it by. The    │
 * │  path is produced by the PRELOAD (`webUtils.getPathForFile`), so it never │
 * │  exists in the page's JavaScript world, and main `realpath`s it and runs  │
 * │  it through the deletion guard before it is allowed to become a row. It   │
 * │  is named in `app-ipc-contract.test.ts`'s allowlist by hand, so a SECOND  │
 * │  path-bearing channel is a red gate rather than a code review someone     │
 * │  was having a busy week during.                                          │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ BYTE COUNTS CROSS AS `number`, NOT `bigint`, AND THAT IS A DECISION.
 * `@driveshark/engine` reasons in `bigint` where exactness matters — the fold's
 * conservation invariant is asserted in it. On the wire it is the wrong type:
 * the renderer divides these numbers (percentages, arc fractions, a rate), and
 * mixing a `bigint` into one of those expressions is a `TypeError` at runtime
 * rather than a rounding error — thrown from the hover path, sixty times a
 * second, on somebody's machine and not on ours. `Number.MAX_SAFE_INTEGER`
 * bytes is 9 PB, three orders of magnitude past any Mac this ships to, and main
 * narrows with an explicit guard rather than a silent cast (`main/bytes.ts`).
 */

// --- Failures, results, and the rule that nothing throws across IPC ---------

/**
 * A failure, split by AUDIENCE rather than by severity — ported from
 * BooksyBear, where one field serving two readers was found to be suiting
 * neither.
 *
 * `message` is DriveShark's own sentence and is always safe to render.
 * `detail` is the raw text from whatever actually failed: present only when the
 * two differ, and shown behind a disclosure rather than inline.
 *
 * ⚠️ NEITHER FIELD MAY CARRY A PATH. This is the field most likely to leak one
 * — a caught `ENOENT` stringifies with the path in it — so whatever composes a
 * `Failure` is responsible for saying what went wrong without saying where.
 */
export interface Failure {
  message: string;
  /** The unedited text, for a support conversation. Never the whole message. */
  detail?: string;
}

/**
 * The result of a command that can fail without it being exceptional.
 *
 * Ported wholesale, and the lesson behind it was learned the hard way in Cast
 * Gorilla: a rejected promise escaping an `ipcMain.handle` callback surfaces as
 * an uncaught main-process error. A scanner that is not there yet is a STATE,
 * not a crash, so handlers contain the rejection and resolve this instead.
 */
export interface CommandResult {
  ok: boolean;
  /** Present only when `ok` is false. */
  error?: Failure;
}

/**
 * `CommandResult` with a payload — the shape every channel that RETURNS
 * something uses.
 *
 * A discriminated union rather than `{ok, data?, error?}` because the renderer
 * has to render "could not load" as a state, and a union makes the compiler
 * insist that it does: you cannot reach `.data` without having handled
 * `ok === false`.
 */
export type Result<T> = { ok: true; data: T } | { ok: false; error: Failure };

// --- Volumes ----------------------------------------------------------------

/**
 * A volume, as the RENDERER is allowed to know it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THERE IS NO MOUNT POINT HERE, AND THAT IS THE WHOLE POINT.           │
 * │                                                                          │
 * │  Main knows `/Volumes/<whatever they named it>` — a string that contains  │
 * │  a person's own words often enough to matter. The picker needs a name, a  │
 * │  capacity and something to click; it does not need a place on the disk.   │
 * │  Main keeps the mount point and hands out `volumeId`, which is a digest.  │
 * │  It is BooksyBear's `DeviceSummary` rule, and it is the reason            │
 * │  `scan:start` can take a volume from an untrusted page at all.            │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface VolumeSummary {
  /** Opaque and stable within a run. The only handle the renderer holds. */
  volumeId: string;
  /** The volume's own name — "Macintosh HD", "Backup". Safe to show. */
  name: string;
  /**
   * Capacity, and what is free.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ `freePurgeableBytes` IS NEITHER A SUBSET OF NOR AN ADDITION TO    │
   * │  `freeBytes`. THIS COMMENT USED TO CLAIM "SUBSET" AND A REAL          │
   * │  MEASUREMENT DISPROVED IT.                                            │
   * │                                                                       │
   * │  On a real Mac: free 89,495,543,808 and purgeable 97,729,308,666      │
   * │  [verified: run] — purgeable is LARGER. It counts space currently     │
   * │  OCCUPIED by caches and local snapshots that macOS would reclaim under │
   * │  pressure, so it OVERLAPS free rather than nesting inside it.         │
   * │                                                                       │
   * │  Two consequences for anything rendering these. `free + purgeable` is │
   * │  meaningless and would claim more space than the disk has.            │
   * │  `free − purgeable` can be NEGATIVE. The only honest phrasing is the  │
   * │  two side by side — "N free, up to M reclaimable" — which is also the │
   * │  sentence that explains why Finder and DriveShark disagree.           │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  capacityBytes: number;
  freeBytes: number;
  freePurgeableBytes: number;
  /** So the picker can group, and so a network volume can carry a caveat. */
  kind: 'internal' | 'external' | 'network' | 'folder';
  /**
   * The volume this Mac booted from.
   *
   * ⚠️ IT IS NOT "THE FIRST ONE". `docs/scanner-contract.md` §semantics: the
   * startup volume is scanned by walking `/System/Volumes/Data`, because `/` is
   * a read-only sealed snapshot — so which row this flag is on decides which
   * path main hands the scanner, and getting it from list order would be a
   * coin flip on a Mac with an external disk mounted first.
   */
  isStartup: boolean;
  /**
   * Why this row is not backed by a real scan of a real disk, as a sentence.
   *
   * Absent in a normal build. Present through Phase 1, and whenever the scanner
   * binary has not been built, so that a plausible-looking chart over invented
   * numbers can never be mistaken for a measurement of somebody's disk — which
   * is the single worst failure this product has, because a fabricated number
   * looks exactly like a measured one.
   *
   * ⚠️ IT NAMES NO PATH, deliberately, even though the path it would name is a
   * repository path rather than user data. The rule at the top of this file
   * has no "unless it looks harmless" clause, and the exact path that was
   * checked goes to the log, where whoever is debugging the build is looking.
   */
  mockReason?: string;
}

/** Turn volume watching on or off. See `EVT.volumes`. */
export interface WatchVolumesParams {
  on: boolean;
}

// --- Jobs: work that is not request/response --------------------------------

/**
 * What a job is doing.
 *
 * Two kinds, and they are the two things in this app that take long enough to
 * need cancelling: walking a disk, and moving files to the Trash.
 */
export type JobKind = 'scan' | 'delete';

interface JobBase {
  jobId: string;
  kind: JobKind;
  /** ISO 8601, so a replayed list orders the same way it arrived. */
  startedAt: string;
}

/**
 * ⚠️ `progress` IS `number | null`, AND `null` MEANS INDETERMINATE.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  THE HONEST-PROGRESS SPLIT, AND WHY IT IS PER-SCAN RATHER THAN PER-KIND. │
 * │                                                                          │
 * │  Phase 1 said a scan can NEVER have an honest fraction, because the      │
 * │  denominator of a walk is the number of entries on the volume, which is  │
 * │  exactly what the walk is finding out. That was right about ENTRIES and  │
 * │  wrong about BYTES, and the difference is where the number comes from:   │
 * │                                                                          │
 * │    · A VOLUME scan knows its denominator BEFORE IT STARTS. The container │
 * │      already reports `containerUsed` (`docs/scanner-contract.md`'s        │
 * │      `volume` message), and the walk is going to account for very nearly │
 * │      that many bytes. So `bytesExpected` is present, `progress` is       │
 * │      `bytes / bytesExpected`, and it is a real fraction from the first   │
 * │      tick rather than one that climbs as the denominator is discovered.  │
 * │                                                                          │
 * │    · A FOLDER scan does not, and cannot. Nothing knows how big a folder  │
 * │      is until it has been walked — that IS the walk. `bytesExpected` is  │
 * │      ABSENT, `progress` is `null`, and the UI shows motion and a rate.   │
 * │                                                                          │
 * │  ⚠️ ABSENT RATHER THAN ZERO, AND THE UI KEYS OFF PRESENCE. A `0` would   │
 * │  be a denominator, and dividing by it gives `Infinity` — which renders   │
 * │  as a full bar on a scan that has done nothing.                          │
 * │                                                                          │
 * │  A DELETE is determinate for a third reason: items done over items       │
 * │  staged, both known before the first file moves.                         │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export type Job =
  | (JobBase & {
      state: 'running';
      progress: number | null;
      /**
       * The denominator, in bytes, when there is an honest one. Absent on a
       * folder scan and on a delete (whose fraction is counted in items).
       */
      bytesExpected?: number;
    })
  | (JobBase & { state: 'done' })
  /**
   * `message` is DriveShark's sentence about the job; `detail` is the raw text
   * from whatever failed. Same split, and same reason, as `Failure` above.
   */
  | (JobBase & { state: 'failed'; message: string; detail?: string })
  | (JobBase & { state: 'cancelled' });

/** What starting a job returns: it started, and this is its name. */
export interface JobHandle {
  jobId: string;
}

export interface JobIdParams {
  jobId: string;
}

// --- Scanning ---------------------------------------------------------------

/** Which volume to walk. A `volumeId`, never a place on the disk. */
export interface StartScanParams {
  volumeId: string;
}

/**
 * Walk a subtree of an existing scan again.
 *
 * `nodeId` absent means the whole scan — the ⌘R case from the result screen.
 * Present, it is the subtree the user is looking at, which is the cheap rescan
 * that makes "I just deleted that, why is it still here" answerable in a second
 * rather than a minute.
 */
export interface RescanParams {
  scanId: string;
  nodeId?: number;
}

/**
 * A scan's counters, as they tick.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ COUNTERS, AND ONE BOUNDED LIST OF TOP-LEVEL NAMES. NO WALK POSITION  │
 * │  EVER TRAVELS ON THIS CHANNEL, AND THERE ARE TWO INDEPENDENT REASONS,    │
 * │  EITHER OF WHICH WOULD BE ENOUGH.                                        │
 * │                                                                          │
 * │  The privacy one: a scan visits every directory on the volume, so a      │
 * │  "currently scanning …" line is a live feed of somebody's entire folder  │
 * │  structure into the page — tens of thousands of strings, at 10 Hz, for a │
 * │  label nobody reads twice. Every one of them would be user data crossing │
 * │  a boundary that exists to keep it out.                                  │
 * │                                                                          │
 * │  The protocol one: `docs/scanner-contract.md` freezes `progress` as      │
 * │  "{entries, dirs, bytes, denied, elapsedMs} — a counter, never a tree",  │
 * │  because a progress channel that carries structure becomes a second,     │
 * │  worse copy of the snapshot format. This type is that decision, one      │
 * │  boundary further out.                                                   │
 * │                                                                          │
 * │  ⚠️ THIS BOX USED TO SAY "NO DIRECTORY NAME EVER", AND `tops` NARROWED   │
 * │  THAT RATHER THAN BREAKING IT. The correction is recorded rather than    │
 * │  quietly applied, because the sentence it replaces is the one somebody   │
 * │  will quote at the next field that wants to ride this channel. What      │
 * │  changed is the scanner contract's own `top` message — per-top-level-dir │
 * │  subtotals, a FIXED set of a dozen or so names settled in the first      │
 * │  moments of the walk, re-sent unchanged on the existing cadence — and    │
 * │  the treemap's provisional scan map, which is drawn from exactly those   │
 * │  subtotals (`docs/briefs/treemap-context.md`, decision 5). Neither       │
 * │  reason above is weakened by it: the list does not grow with the walk,   │
 * │  it names nothing below the volume's first level, and those names were   │
 * │  going to be the first row of the finished chart regardless. The rule    │
 * │  that has not moved an inch is the one about POSITION — where the walk   │
 * │  is right now is still nowhere in this type, and there is still no       │
 * │  field to put it in.                                                     │
 * │                                                                          │
 * │  `denied` is first-class rather than a warning: without Full Disk Access │
 * │  it is the number that explains the entire result.                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface ScanProgress {
  jobId: string;
  entries: number;
  dirs: number;
  bytes: number;
  denied: number;
  elapsedMs: number;
  /**
   * The denominator for `bytes`, when this scan has an honest one. See `Job`.
   *
   * ⚠️ CARRIED ON THE TICK AS WELL AS ON THE JOB, AND THE DUPLICATION IS
   * DELIBERATE. It is constant for the life of a scan, so strictly the picker
   * could join to the job — but the tick is what arrives at 10 Hz and the join
   * would be a lookup on the hover-adjacent path, against a job list that is
   * also being replaced by pushes. One field, set from one place
   * (`scan-service.ts` computes it once per scan), removes the join and the
   * window in which the two could disagree.
   */
  bytesExpected?: number;
  /**
   * The volume's top-level entries and their running subtotals, when the
   * scanner has sent any. The provisional scan map is drawn from these.
   *
   * ⚠️ NAMES, NEVER PATHS — the same rule `CellWire.name` carries,
   * restated here because this is a NEW field on the channel that used to carry
   * no strings at all, and "it is only the top level" is exactly the sort of
   * reasoning that admits the second one. A name is what the map is FOR; a path
   * is a place on somebody's disk and has two allowed destinations, neither of
   * them a progress tick.
   *
   * ⚠️ OPTIONAL, AND ABSENT IS NOT EMPTY. Absent means the scanner has not sent
   * a `top` yet (or is a mock, which never does); empty would mean it did and
   * the volume has no top-level entries. A provisional map drawn from an
   * absent list should show the counters and nothing else, rather than a map
   * asserting the disk is empty.
   *
   * ⚠️ PIGGYBACKS ON THE EXISTING CADENCE RATHER THAN ARRIVING AS ITS OWN
   * EVENT. `docs/scanner-contract.md` throttles `progress` to at most 10 Hz and
   * the renderer is tuned against that rate; a second push per `top` would put
   * an untuned channel next to a tuned one, for data whose whole purpose is to
   * be drawn on the same tick.
   */
  tops?: ReadonlyArray<{ name: string; bytes: number }>;
}

/**
 * A scan finished and its snapshot is open. Everything the result screen needs
 * to state the accounting honestly, and nothing it can derive itself.
 *
 * ⚠️ THE NUMBERS ARE THE PRODUCT. `AGENTS.md` names honest accounting as one of
 * the two things DriveShark does that the incumbent does not, and this is the
 * message that carries it: `hiddenBytes` is the visible residual the incumbent
 * silently clamps to zero, and `cloneMappingUnsupported` is the disclosure that
 * APFS clones could not be told apart on this volume. Neither may be dropped
 * because a screen looked tidier without it.
 */
export interface ScanReady {
  jobId: string;
  /** Addresses the open snapshot for every later `tree:*` call. */
  scanId: string;
  /** The node the first layout is rooted at. */
  rootId: number;
  /**
   * Container-level bytes in use, from `diskutil` where it is available.
   * `docs/scanner-contract.md` §volume: NOT any single volume's used figure.
   */
  volumeUsedBytes: number;
  /** What the walk could attribute to a node. */
  attributedBytes: number;
  /**
   * `volumeUsedBytes − attributedBytes`, made visible rather than clamped.
   *
   * Denied subtrees, and whatever else did not add up. The incumbent shows 0
   * here while its own rows over-count by ~17 GB; showing the residual is the
   * decision that costs a tidy screen and buys a number somebody can trust.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THIS NUMBER MAY BE NEGATIVE, AND A NEGATIVE ONE MUST REACH THE    │
   * │  SCREEN. `docs/scanner-contract.md`: "a negative residual is a         │
   * │  double-count bug and is surfaced loudly in debug builds rather than   │
   * │  clamped to zero". It means the walk attributed MORE bytes than the    │
   * │  container says are in use — firmlink or hardlink double-counting,     │
   * │  the leading candidates the research leaves unconfirmed.               │
   * │                                                                       │
   * │  It is called out here because the obvious guard is the wrong one:     │
   * │  `main/bytes.ts`'s `toWireBytes` REFUSES a negative count, on the      │
   * │  correct reasoning that byte counts are never negative — and applying  │
   * │  it here would throw, turning the whole `scan:ready` into a refusal    │
   * │  and destroying the one diagnostic the contract asks for. This field   │
   * │  goes through `toWireResidual`, which permits the sign and logs it.    │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  hiddenBytes: number;
  freeBytes: number;
  freePurgeableBytes: number;
  /**
   * This volume cannot report `VOL_CAP_FMT_CLONE_MAPPING`, so two APFS clones
   * of one file are counted as two files. Disclosed, never corrected for — the
   * research measured it as `no` on both `/` and `/System/Volumes/Data`, which
   * is to say this is the normal case rather than an exotic one.
   */
  cloneMappingUnsupported: boolean;
  entriesTotal: number;
  /**
   * These numbers were true when the scan ran, and something has changed since.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ SET AFTER A DELETE JOB, AND IT IS THE HONEST HALF OF A RULING     │
   * │  THAT COULD EASILY HAVE GONE THE OTHER WAY.                           │
   * │                                                                       │
   * │  Files have just left the disk, so every figure on the result screen  │
   * │  — attributed, hidden, the size of every arc — is now describing a    │
   * │  tree that no longer exists. The tempting fix is to subtract what was │
   * │  trashed from the totals and redraw. That is arena surgery on an      │
   * │  IMMUTABLE snapshot file whose invariants are BFS order, contiguous   │
   * │  child ranges and size-descending siblings (`docs/snapshot-format.md` │
   * │  freezes all three), and the failure mode is a chart that draws       │
   * │  perfectly from a tree that is subtly wrong.                          │
   * │                                                                       │
   * │  So nothing is recomputed. Every number on screen stays exactly what  │
   * │  was measured, this flag says the measurement has aged, and the UI    │
   * │  offers a rescan. Honest staleness beats invented freshness — and a   │
   * │  number that is wrong by exactly the amount the user just deleted is  │
   * │  the worst kind, because it looks plausible.                          │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  stale: boolean;
}

// --- The tree, as a treemap -------------------------------------------------
//
// ⚠️ THIS SECTION LANDED BESIDE AN ARC SECTION THAT NO LONGER EXISTS, AND THE
// DUPLICATION WAS THE STRATEGY RATHER THAN AN OVERSIGHT.
// `docs/briefs/treemap-context.md`: the sunburst was replaced by a zoomable
// treemap, additively — new wire types and views landed beside the old ones,
// which kept running until the cut phase deleted them. Every commit in between
// kept the four-leg gate green, which was only possible with both contracts
// alive at once. `LayoutParams`, `ArcWire` and `LayoutSnapshotWire` have gone;
// this section stayed, exactly as planned.

/**
 * What to lay out, how deep, and into how big a viewport.
 *
 * ⚠️ ONE `tree:treemap` PER RE-ROOT, PER RESIZE, PER DEPTH CHANGE — AND HOVER
 * NEVER COMES BACK HERE. THE WHOLE ARCHITECTURE RESTS ON THIS: main answers
 * with a COMPLETE `TreemapWire`, the renderer keeps exactly one, and every
 * mouse-move is answered locally by the engine's `hitTestTreemap` against cells
 * already in the page. A hover that crossed IPC would put a process boundary
 * inside a 16 ms frame budget, and `docs/tasks.md` P0.5 requires 60 fps across
 * a ten-second continuous sweep.
 *
 * ⚠️ AND IT CARRIES A VIEWPORT, WHICH THE SUNBURST'S `LayoutParams` DID NOT. A
 * sunburst was laid out in a unit circle and scaled by the renderer; a treemap's
 * fold
 * threshold is an absolute number of PIXELS (`minTilePx` — the honesty floor),
 * so the layout cannot be computed without knowing how big the map will be
 * drawn. That is why a window resize is a re-request here and was not there.
 */
export interface TreemapParams {
  scanId: string;
  rootId: number;
  /** Levels drawn BELOW the root cell. `prefs.depth`, 2 to 6. */
  depth: number;
  /**
   * The short edge, in CSS px, a kept tile is guaranteed. Smaller tiles fold.
   *
   * ⚠️ PIXELS, AND THE ONE HONESTY FLOOR. It rides the wire for CLI parity and
   * gets no Settings control (`docs/briefs/treemap-context.md`, ruling 7): it
   * is design-owned, one number, and a user who tuned it to zero would get a
   * map full of tiles nobody can point at rather than a more honest one.
   */
  minTilePx: number;
  /** The well's measured interior, in CSS px. Clamped main-side; see `handlers.ts`. */
  width: number;
  height: number;
  /** Drop the threshold and lay out every child. Never the hover path. */
  expandSmaller: boolean;
}

/**
 * One tile, in the shape the engine produced it.
 *
 * ⚠️ DECLARED HERE RATHER THAN IMPORTED FROM `@driveshark/engine`, for the
 * reason the sunburst's `ArcWire` gave before it: this is the WIRE form, the
 * engine's `Cell` is an internal shape it is free to change, and its `size` is a
 * `bigint` where ours is a `number`. Tying the contract to the engine's type
 * would make an engine refactor a silent change to what crosses a security
 * boundary.
 */
/**
 * The six classes the Kind colour mode can paint, as the wire spells them.
 *
 * ⚠️ ONE SPELLING, BECAUSE THERE ARE NOW TWO WIRE SHAPES CARRYING IT. It was
 * written inline on `CellWire.kindClass` while a tile was the only thing that
 * had a class; `ChildRowWire` carries the same fact about a child the map never
 * drew, and a second literal union would be a second place for the engine's
 * `KIND_ORDER` to drift away from. Extracted rather than re-typed: the two
 * fields are the same claim about the same table.
 *
 * ⚠️ THE UNION IS THE ENGINE'S `KIND_ORDER`, MEMBER FOR MEMBER, AND THE TWO ARE
 * CHANGED TOGETHER OR NOT AT ALL. `main/scan-service.ts` indexes `KIND_ORDER`
 * with the engine's `Uint8` and assigns the result into this type, so a member
 * added there and not here is a type error at that assignment — which is the
 * intended failure. A member added HERE and not there is the one that would
 * compile: a string the renderer has a colour for and nothing ever produces.
 *
 * ⚠️ `'other'` IS A REAL ANSWER RATHER THAN A NULL. A thing nobody could
 * classify is uncoloured at a share of zero, which is the honest picture; a
 * missing field would invite a renderer to pick a colour for it.
 */
export type KindClassWire = 'media' | 'archive' | 'code' | 'cache' | 'document' | 'other';

export interface CellWire {
  /**
   * The node this tile is, or `-1` when the tile does not stand for one.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE REWRITE THE SUNBURST'S `ArcWire.nodeId` MADE, FOR THE SAME    │
   * │  REASON — IT WAS NEVER A COPY-PASTE, IT IS ONE HAZARD IN TWO SHAPES.  │
   * │                                                                       │
   * │  The engine sets a `'smaller'` or `'hidden'` cell's `nodeId` to the    │
   * │  PARENT's index, because both are synthetic and have no id of their    │
   * │  own, and its own doc warns to check `kind` first. That is a           │
   * │  reasonable rule inside a pure layout library and a dangerous one on   │
   * │  a wire, because on THIS side a nodeId is a CAPABILITY: `collector:add`│
   * │  takes one, and staging the fold under the cursor would stage THE      │
   * │  ENTIRE PARENT DIRECTORY for deletion.                                │
   * │                                                                       │
   * │  ⚠️ AND THE TREEMAP MAKES IT WORSE THAN THE SUNBURST DID, WHICH IS    │
   * │  WHY IT IS SPELLED OUT AGAIN RATHER THAN CROSS-REFERENCED. The map     │
   * │  gains marquee MULTI-select: one drag can commit a hundred cells at    │
   * │  once, so a forgotten `kind` check is not one mis-staged item, it is   │
   * │  every parent directory the rectangle happened to touch.               │
   * │                                                                       │
   * │  So only a `'node'` cell carries an id; everything else carries `-1`,  │
   * │  which every payload reader in `main/handlers.ts` refuses. The parent  │
   * │  is not lost — it is `parentCell`, one hop away — so a caller that     │
   * │  genuinely wants it still has it, and has to say so.                   │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  nodeId: number;
  /** Index into `cells` of the tile one level out, or `-1` for the root cell. */
  parentCell: number;
  /** `0` is the root cell, which covers the whole viewport and is never painted. */
  depth: number;
  /** CSS px, in the viewport named by `TreemapWire.width` / `height`. */
  x: number;
  y: number;
  w: number;
  h: number;
  sizeBytes: number;
  /**
   * What this tile stands for.
   *
   * ⚠️ PASSED THROUGH FROM THE ENGINE, NEVER FILTERED, AND A RENDERER MUST NOT
   * DROP A KIND IT DOES NOT RECOGNISE — the rule the sunburst's `ArcWire.kind`
   * carried, at the same stakes. `'hidden'` is the volume-level residual made
   * visible, which
   * is the product's central honesty claim; a `default:` branch that skipped
   * unknown kinds would silently delete the one number DriveShark exists to
   * show. Draw an unrecognised kind as a plain tile.
   */
  kind: 'node' | 'smaller' | 'hidden';
  /** How many children this fold swallowed. `0` on a `node` tile. */
  foldedCount: number;
  foldedBytes: number;
  /**
   * Palette index `0..4`, inherited from the depth-1 ancestor. `-1` for the
   * root cell and for every synthetic tile.
   *
   * Data identity, not UI state: which of the five branch hues this subtree
   * took, decided once by layout order so a re-render cannot recolour the map.
   */
  branch: number;
  /**
   * What this tile mostly IS, for the Kind colour mode. The union, why it is
   * one spelling, and why `'other'` is an answer rather than a null are at
   * `KindClassWire`.
   */
  kindClass: KindClassWire;
  /**
   * What fraction of this tile's bytes `kindClass` accounts for, 0 to 100.
   *
   * ⚠️ ROUNDED DOWN BY THE ENGINE, AND IT MUST STAY THAT WAY. A share the user
   * can check against the inspector should never be rounded UP to a hundred it
   * did not reach — 99.6% of a folder being video is not "all of it", and the
   * renderer draws the class's colour at exactly this opacity, so a directory
   * that is a genuine mixture reads as a wash rather than as a winner.
   *
   * `0` on every synthetic tile: a fold and hidden space are bytes nobody
   * classified, and claiming otherwise would paint the one part of the map
   * that stands for "we could not tell" in the colour of something we could.
   */
  kindShare: number;
  /**
   * Is this tile a directory?
   *
   * ⚠️ CARRIED RATHER THAN INFERRED FROM WHETHER THE TILE HAS CHILDREN DRAWN,
   * BECAUSE THE DEEPEST DRAWN LEVEL HAS NONE — every folder there would lose
   * its badge and the inspector would say "file" about a folder, most often at
   * exactly the depth somebody has zoomed in to inspect. `false` on a
   * `'smaller'` or `'hidden'` tile: neither is a node, so neither is a folder.
   */
  isDir: boolean;
  /**
   * The name to print. ⚠️ A NAME, NEVER A PATH.
   *
   * The paths rule at the top of this file, at the field most likely to test
   * it: a tile is the thing a person is pointing at when they want to know
   * where it is, and the answer to that question is `tree:details`, one
   * deliberate request later.
   */
  name: string;
  /**
   * The chain of folders BELOW this tile's own `name` whose contents are what
   * was actually drawn inside it — outermost first.
   *
   * A tile labelled `Users` whose interior is one person's home directory
   * carries `['alex']`, so a reader can be told "Users › alex" rather than
   * being shown a `Users` tile full of tiles that are not `Users`'s children.
   * Two links deep it is `['Library', 'Application Support']`, in that order.
   *
   * ⚠️ THE READ-THROUGH, WHICH IS A LAYOUT DECISION AND NOT A TREE FACT. Most
   * of a filesystem's depth is spent on directories with one dominant child,
   * so the engine follows that chain and lays the first level that actually
   * BRANCHES at the depth the reader is already looking at
   * (`docs/briefs/treemap-context.md`). The tile is still the parent's, its
   * `sizeBytes` is still the parent's whole size and its `nodeId` is still the
   * parent's — nothing else about the cell records that the chain happened.
   * This is the only field that does.
   *
   * ⚠️ ABSENT, NOT EMPTY, WHEN THE TILE'S INTERIOR IS ITS OWN CHILDREN — which
   * is the common case, is every `'smaller'` and `'hidden'` tile, and is every
   * tile under `expandSmaller` (which turns the read-through off entirely). A
   * map that reads through nothing therefore serialises exactly as it did
   * before this field existed, byte for byte, which is what makes the addition
   * free for every renderer that does not want it. `[]` would be a claim that
   * a chain was consulted and came back empty; the field's absence is the
   * claim that there was no chain.
   *
   * ⚠️ NAMES, NEVER PATHS — the rule `name` above carries, restated because
   * this field is a SEQUENCE of names and joining them with slashes is one
   * line of renderer code away from printing a path. It is not one: it starts
   * below this tile, not at the volume root, and the answer to "where is this"
   * is still `tree:details` and still a deliberate request.
   */
  hoistedNames?: string[];
  /**
   * The largest single thing this fold swallowed, by name and by size.
   * `'smaller'` tiles only.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ IT IS NOT THE FOLD'S FIRST CHILD, AND ON A REAL VOLUME THE TWO     │
   * │  DIFFER BY 37x.                                                       │
   * │                                                                       │
   * │  The obvious derivation — "the biggest child the parent did not draw" │
   * │  — is wrong because a fold absorbs more than the children below the   │
   * │  floor. The engine reads THROUGH dominant-child chains, and every     │
   * │  sibling it stepped past on the way down lands in the same fold. On   │
   * │  the measured startup volume the largest thing in one fold was a      │
   * │  skipped sibling of a chain link at 28.7 GB, against 0.78 GB for the  │
   * │  largest child of the chain's end `[verified: run 2026-08-17 —        │
   * │  Phase-0 spike, recorded on the engine's `Cell.foldLargestNodeId`]`.  │
   * │                                                                       │
   * │  A renderer cannot compute it from what is on this wire either: the   │
   * │  skipped siblings have no cells. So the engine measures it exactly    │
   * │  while it lays the fold, main names it here, and nothing downstream   │
   * │  is in a position to guess a different answer.                        │
   * └───────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ A NAME, NEVER A PATH — the rule `name` above carries. The named thing
   * is very often NOT a child of the tile the fold sits in, which makes the
   * temptation to place it stronger and the answer the same: `tree:details`.
   *
   * ⚠️ BOTH OR NEITHER, AND ABSENT ON A FOLD THAT NAMED NOTHING. A fold can be
   * pure residual — bytes a parent's children do not account for, from a denied
   * subtree or hardlink dedup — and there is then no single item to point at.
   * Absence is that claim; `0` would be a size and `''` would be a name.
   */
  foldLargestName?: string;
  foldLargestBytes?: number;
  /**
   * How many items are inside a tile whose interior the layout CLOSED, and how
   * big the largest of them is. `'node'` tiles only.
   *
   * ⚠️ A CLOSED TILE IS NOT A LEAF, AND WITHOUT THESE THE TWO ARE
   * INDISTINGUISHABLE. Five gates stop the descent — the depth cap, the area
   * gate, a rect with no room left after its header, the cell budget, and a
   * fold that would have been the whole interior — and each leaves a folder
   * drawn as a flat rectangle with nothing said about what is in it. The bytes
   * were never lost (the tile carries its own whole size); the FACT that
   * something was closed was. Feeds "{n} items, none over {size}".
   *
   * ⚠️ ABSENT ON A TILE THAT DREW ITS CHILDREN AND ON A REAL LEAF, which are
   * most tiles: nothing closed is nothing to say, and `0` would be a claim that
   * the tile was closed over an empty folder.
   *
   * ⚠️ AND `closedLargestBytes` CAN BE ABSENT WHILE `closedCount` IS PRESENT.
   * Everything inside a closed tile can be zero bytes, and "none over 0 bytes"
   * is a sentence about nothing. Read the count as "how many", and read the
   * absence of the size as "no size claim" — say "{n} items" and stop.
   */
  closedCount?: number;
  closedLargestBytes?: number;
  /**
   * The folder this fold is the remainder of, when that is NOT the tile the
   * fold sits in. On the exploded fold and nowhere else.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE EXPLOSION PUTS TWO PARENTS' CHILDREN IN ONE RECT, SO ONE OF    │
   * │  THE TWO FOLDS BELONGS TO A FOLDER THAT IS NOT DRAWN AT ALL.          │
   * │                                                                       │
   * │  When one directory holds 70% or more of the map's basis the engine    │
   * │  does not draw its frame: its children are promoted beside the root's  │
   * │  own children, and each source parent keeps its own tail. The root's   │
   * │  tail is the ordinary fold. The other one is the remainder of a folder │
   * │  with no tile on screen, so a reader has no way to tell the two apart  │
   * │  — two grey rectangles, both saying "N smaller items", standing for    │
   * │  different halves of the map. This field is what lets the second one   │
   * │  say "in Users".                                                      │
   * │                                                                       │
   * │  ⚠️ IT IS THE FOLDER THAT PROVABLY CONTAINS EVERY ITEM IN THE FOLD,    │
   * │  WHICH IS THE DOMINANT CHILD AND NOT THE END OF ITS CHAIN. The         │
   * │  dominant child may itself be read through before its children are     │
   * │  promoted, and the fold then also holds the siblings that read-through │
   * │  stepped past — items inside `Users` and NOT inside `Users › alex`.   │
   * │  Naming the chain's end would be the same class of error                │
   * │  `foldLargestName` above exists to prevent: a plausible name for a set │
   * │  that does not fit in it. The two coincide whenever the dominant child │
   * │  does not read through.                                               │
   * └───────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ A NAME, NEVER A PATH, and absent on every ordinary fold — a map that
   * does not explode serialises as it did before this field existed.
   */
  contextName?: string;
}

/**
 * A complete treemap: everything needed to draw the map and to hit-test it,
 * with nothing left to ask for.
 */
export interface TreemapWire {
  scanId: string;
  rootId: number;
  /**
   * What was actually laid out, echoed back.
   *
   * ⚠️ ECHOED RATHER THAN ASSUMED, BECAUSE MAIN CLAMPS. The renderer asks for a
   * depth and a viewport; `handlers.ts` runs both through bounds before the
   * engine sees them, so what came back may not be what was asked for. A
   * renderer that scaled its cells by the width it REQUESTED rather than the
   * one it was answered with would draw a map that does not line up with its
   * own hit test — a bug that looks like a hover-accuracy problem and is not.
   */
  depth: number;
  width: number;
  height: number;
  /**
   * Every cell, depth-major, with one parent's children contiguous.
   *
   * ⚠️ `cells[0]` IS THE ROOT CELL — the full viewport — AND IT IS NEVER
   * PAINTED. It is kept for the same reason `arcs[0]` is: `depthOffsets` and
   * every `parentCell` are indices INTO this array, and the engine's
   * `hitTestTreemap`, `cellsInRect` and `nearestCell` all return one. Dropping
   * it would shift every index by one and silently corrupt all four.
   */
  cells: CellWire[];
  /**
   * Where each depth's cells begin in `cells`, so a hit test can binary-search
   * one depth instead of scanning the map.
   *
   * `depth + 2` entries: one per level including the root's level 0, plus a
   * final entry equal to `cells.length`. Straight from the engine's
   * `Uint32Array`, as a plain array so it survives structured clone in every
   * Electron version.
   */
  depthOffsets: number[];
  /**
   * The root's name and size, denormalised from `cells[0]`.
   *
   * ⚠️ `rootName` IS NOT THE ROOT NODE'S STORED NAME, WHICH IS EMPTY BY FROZEN
   * DECISION (`docs/snapshot-format.md`). No single path component can
   * represent `/System/Volumes/Data`, so the scanned root's path lives in
   * `manifest.volume.root` and only there, and main substitutes it here.
   */
  rootName: string;
  /**
   * The chain of folders below `rootName` the WHOLE MAP was opened through,
   * outermost first.
   *
   * A data volume really is one folder deep before it branches, so the map of
   * `Macintosh HD` is very often a map of `Macintosh HD › Users › alex`, and
   * the toolbar has to be able to say so: a crumb trail reading "Macintosh HD"
   * over a picture of one person's home directory is not wrong so much as
   * unanswerable — there is no way for the reader to find out where they are.
   *
   * ⚠️ TWO LAYOUT RULES PRODUCE IT, AND THE FIELD'S JOB IS THE SAME UNDER
   * BOTH. Its job is "the folders the map's content was opened through"; what
   * widened at the design-review pass is which rule did the opening.
   *  - The READ-THROUGH (90% and up): the root's tile is not drawn from its own
   *    children at all, and the chain is `cells[0].hoistedNames`, copied
   *    verbatim so the toolbar and the tile cannot disagree.
   *  - The EXPLOSION (70% to 90%): the dominant child's frame is not drawn and
   *    its children are promoted beside the root's own, so the map is MOSTLY
   *    that folder's contents and partly the root's. The chain then runs from
   *    the root down to `explodedNodeId` — through the read-through's links
   *    first if there were any, because they are on the same path — and the
   *    trail says `Macintosh HD › Users › alex` over a picture that is largely
   *    `alex` with `System` and `Library` beside it.
   *
   * ⚠️ DENORMALISED FROM `cells[0]`, EXACTLY AS `rootName` AND `rootSizeBytes`
   * ARE, AND FROM THE SAME PLACE. Main reads the root cell's own record of what
   * the layout did — `hoistedNames`, or `explodedNodeId` and the parent links
   * between it and the root — rather than re-deciding which folders were
   * dominant. Restating the layout's thresholds here would be a second answer
   * to one question, and the wrong one on exactly the disks where the engine
   * refuses (see the hidden-space note below).
   *
   * ⚠️ ABSENT WHEN THE ROOT NEITHER READS THROUGH NOR EXPLODES, which is the
   * same rule and the same reason as `CellWire.hoistedNames`: a map that opens
   * on its own children serialises as it did before this field existed.
   *
   * ⚠️ AND HIDDEN SPACE BLOCKS IT, WHICH IS WHY THIS IS NOT MERELY "THE
   * BIGGEST CHILD". At the volume root the chain is measured against what the
   * CONTAINER says is used, so a folder holding 92% of what the walk
   * attributed but 80% of the real total does not hoist — the map would
   * otherwise open inside it and leave the unattributed fifth of the disk
   * nowhere to be drawn. The engine owns that rule; nothing here restates it.
   */
  rootChainNames?: string[];
  /**
   * The folder whose children the map promoted: when one directory holds 70%
   * or more of the basis its frame is not drawn, and what is laid beside the
   * root's other children is the contents of THIS node — that dominant child,
   * or the end of its own read-through chain where it has one. Absent on every
   * map that does not explode.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ DENORMALISED FROM `cells[0]`, EXACTLY AS `rootName` AND            │
   * │  `rootSizeBytes` ARE, AND FOR THE SAME REASON. The chrome needs to     │
   * │  name the folder most of the canvas belongs to, and the tile that      │
   * │  would have carried that name is precisely the one the explosion does  │
   * │  not draw. Two independent answers to "what exploded" is how a toolbar │
   * │  comes to label a picture of one folder with the name of another.      │
   * │                                                                       │
   * │  ⚠️ AND IT IS THE END OF THE DOMINANT CHILD'S OWN CHAIN, not the       │
   * │  dominant child, because the promoted tiles are that node's children.  │
   * │  `CellWire.contextName` names the OTHER end of the same chain, and the │
   * │  difference is deliberate: this field answers "whose children am I     │
   * │  looking at", that one answers "what is this fold the remainder of".   │
   * └───────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ A REAL NODE ID — the exploded folder is a directory in this snapshot, so
   * unlike a synthetic tile's `-1` this addresses something. It is the id a
   * "zoom into it" control would send back.
   *
   * ⚠️ AND IT IS NOT NECESSARILY 70% OF `rootSizeBytes` ITSELF. The 70% test is
   * applied to the DOMINANT CHILD; this is the end of that child's own
   * read-through chain, each link of which holds at least 90% of the last. A
   * chain three links long therefore lands at about two thirds of the root, and
   * a header that asserted "this folder is 70% of the map" from these two
   * numbers would be printing an arithmetic that does not hold. What holds is
   * that `explodedSizeBytes` is this node's own size, and it is the number the
   * promoted tiles' areas were drawn against.
   *
   * `explodedName` is a NAME, never a path.
   */
  explodedNodeId?: number;
  explodedName?: string;
  explodedSizeBytes?: number;
  /**
   * ⚠️ THE ROOT CELL'S SIZE, WHICH INCLUDES `hiddenBytes` — the number the
   * sunburst's `LayoutSnapshotWire.rootSizeBytes` carried too, and not the root
   * node's own size. It is the denominator every tile's area was computed
   * against, so a
   * renderer stating "this tile is N% of the map" must divide by THIS or its
   * percentages will not match its own picture. `rootSizeBytes − hiddenBytes`
   * is what the walk attributed, for anyone who wants that instead.
   */
  rootSizeBytes: number;
  /** Drawn as its own hatched tile when non-zero. Never folded away — P0.5. */
  hiddenBytes: number;
}

/** Addresses one node of one scan. The payload of most `tree:*` channels. */
export interface NodeParams {
  scanId: string;
  nodeId: number;
}

/**
 * One node's full record — the inspector's answer.
 *
 * ⚠️ THIS IS ONE OF THE TWO PLACES A DISPLAY PATH IS ALLOWED TO CROSS, and it
 * is a deliberate request rather than an ambient one: it is answered when
 * somebody has settled on a node and wants to know where it is, not on every
 * mouse-move. See the paths rule at the top of the file.
 */
export interface NodeDetails {
  nodeId: number;
  name: string;
  /**
   * Where it is, as a string for a person to READ.
   *
   * ⚠️ NOT A HANDLE, AND THE RENDERER MAY NEVER SEND IT BACK. Every action —
   * reveal, terminal, collect — addresses `{scanId, nodeId}`. If this string
   * ever appears in a request payload, the boundary has been inverted and the
   * page can name any place on the disk.
   *
   * Abbreviated main-side: `~` for the home directory, so the inspector does
   * not print somebody's short username into a screenshot they are about to
   * post in a bug report.
   */
  displayPath: string;
  /** Allocated bytes — `ATTR_FILE_ALLOCSIZE`. The number the chart is drawn from. */
  sizeBytes: number;
  /**
   * What the file claims to be, where that differs.
   *
   * `null` when it does not, so the inspector can stay silent rather than
   * printing two identical numbers. A sparse file, or one whose bytes are all
   * in an APFS clone, differs a lot — and `docs/scanner-contract.md` requires
   * apparent size to appear "only in per-file detail, clearly labelled", which
   * is this field and this field only.
   */
  apparentBytes: number | null;
  isDirectory: boolean;
  /** Direct children. `0` for a file. */
  childCount: number;
  /** Everything beneath it. What makes "this folder is the problem" answerable. */
  descendants: number;
  /** ISO 8601, or `null` when the volume did not say. */
  modifiedAt: string | null;
  /** The honest-accounting flags, straight from the snapshot's flag bits. */
  isSymlink: boolean;
  isDataless: boolean;
  isPackage: boolean;
  isMountPoint: boolean;
  accessDenied: boolean;
  hardlinkDeduped: boolean;
  /** Of its parent, and of the whole scan. Pre-computed so hover cannot divide. */
  percentOfParent: number;
  percentOfRoot: number;
}

/** One step of the breadcrumb. */
export interface Crumb {
  nodeId: number;
  name: string;
  sizeBytes: number;
  /**
   * The NEXT crumb in this trail is this crumb's dominant hoist child — so a
   * map opened at either of them opens on the same picture.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ IT IS A FACT ABOUT THE PAIR, NOT ABOUT THIS NODE, AND THAT IS WHAT │
   * │  MAKES IT USABLE. A run of crumbs each marked `hoisted` is exactly the │
   * │  run the treemap's read-through collapses into one tile, so the chrome │
   * │  can group them — "Macintosh HD › Users › alex" as one step — and     │
   * │  "up" can skip them. Zooming out to a link the map never drew          │
   * │  separately would redraw the identical picture and look like a dead    │
   * │  control.                                                              │
   * │                                                                       │
   * │  ⚠️ THE LAST CRUMB IS NEVER MARKED, because there is no next crumb for │
   * │  it to be a claim about — not because the node it names has no chain   │
   * │  of its own.                                                           │
   * └───────────────────────────────────────────────────────────────────────┘
   *
   * ⚠️ ABSENT RATHER THAN `false` when the pair is an ordinary parent-child
   * step, so a trail through no chain at all serialises as it did before this
   * field existed. Read it as `crumb.hoisted === true`.
   */
  hoisted?: boolean;
}

// --- The children the map did not draw --------------------------------------

/**
 * Ask for one node's direct children, largest first.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THIS CHANNEL EXISTS BECAUSE THE INSPECTOR'S LIST WAS DERIVED FROM THE │
 * │  PICTURE, AND THE PICTURE IS A SCALE DRAWING RATHER THAN A DIRECTORY.     │
 * │                                                                          │
 * │  `views/inspector.ts` builds its rows by scanning the cells the map DREW  │
 * │  — the children of cell `i` are the entries one depth in whose            │
 * │  `parentCell` is `i` — which is exact, allocation-free, and answers       │
 * │  nothing at all for a tile the layout closed. Measured against the real   │
 * │  `layoutTreemap` on the deterministic mock at depth 3: 15 of 20 pointable │
 * │  tiles show ZERO rows at 904x689, 23 of 34 at 1176x778, 41 of 56 at the   │
 * │  mock's own 1600x1000 — the MEDIAN rail is empty                          │
 * │  `[verified: run 2026-08-18]`. Raising Detail does not move it: past      │
 * │  depth 3 the adaptive area gate takes over from the depth cap and the     │
 * │  three settings are byte-identical.                                      │
 * │                                                                          │
 * │  ⚠️ AND IT IS A SETTLE, NOT A HOVER. `TreemapParams` fixes the rule that  │
 * │  no mouse-move crosses IPC; this rides the SAME 200 ms hover-settle that  │
 * │  already fetches `tree:details`, one request per tile the pointer rests   │
 * │  on. A rail that asked per frame would put a process boundary inside the  │
 * │  16 ms budget `docs/tasks.md` P0.5 is measured against.                   │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ IT ANSWERS FOR THE NODE ASKED FOR AND FOR NOTHING ELSE — in particular it
 * does NOT follow the layout's read-through. `CellWire.hoistedNames` records
 * that a tile's INTERIOR was laid from a chain of dominant children, and the
 * engine's `closedCount` counts that chain's end plus the siblings it stepped
 * past. Those are facts about the drawing. This is a fact about the tree, and a
 * channel that quietly answered about a different folder would be the same
 * error `CellWire.foldLargestName` and `contextName` exist to prevent: a
 * plausible list under the wrong name.
 */
export interface ChildrenParams {
  scanId: string;
  nodeId: number;
  /**
   * How many rows to answer with, largest first.
   *
   * ⚠️ A PREFIX, NOT A PAGE, AND IT IS EXACT BECAUSE OF THE FORMAT RATHER THAN
   * BECAUSE OF A SORT HERE. `docs/snapshot-format.md` invariant 3: children are
   * pre-sorted size-descending by the writer and the reader never sorts. So the
   * first `limit` records ARE the largest `limit` children, and a directory with
   * four hundred thousand entries costs `limit * 32` bytes rather than 12.8 MB.
   *
   * ⚠️ CLAMPED, NOT REFUSED — `handlers.ts`'s knob-versus-capability split. A
   * nonsense limit is an off-by-one in a panel that has to render anyway, not a
   * request to read something it may not.
   */
  limit: number;
}

/**
 * One child, in the shape a row needs and no larger.
 *
 * ⚠️ IT IS NOT A `CellWire` AND MUST NOT BECOME ONE. A cell carries geometry —
 * `x`, `y`, `w`, `h`, `depth`, `parentCell` — and this thing was never drawn, so
 * every one of those fields would be a number invented to fill a shape. The
 * fields here are exactly the ones a row prints, speaks or acts on.
 *
 * ⚠️ NO `branch`, AND THE ABSENCE IS DERIVABLE RATHER THAN MISSING.
 * `CellWire.branch` is inherited from the depth-1 ancestor, so every child of a
 * subject carries the SUBJECT's branch — the renderer already holds it on the
 * cell it is listing. Putting it on the wire would be a second source for one
 * fact, and the second source is the one that goes stale.
 */
export interface ChildRowWire {
  /**
   * A real node id, always. Unlike `CellWire.nodeId` there is no synthetic case
   * here: a fold and hidden space are tiles rather than children, so nothing in
   * this list is a rectangle standing in for a set.
   */
  nodeId: number;
  /** ⚠️ A NAME, NEVER A PATH — the rule `CellWire.name` carries, at a field with the same temptation. */
  name: string;
  /** Allocated bytes, through `toWireBytes`, exactly as every other size on this wire. */
  sizeBytes: number;
  /**
   * Read from the snapshot's flag bits, for the same reason `CellWire.isDir` is:
   * "it has children drawn under it" is a fact about the picture, and this row
   * has no picture at all.
   */
  isDir: boolean;
  /** For the Kind colour mode. See `KindClassWire`. */
  kindClass: KindClassWire;
  /** 0 to 100, rounded DOWN by the engine — `CellWire.kindShare` carries the rule. */
  kindShare: number;
}

/**
 * The answer: how many there are, and the largest `limit` of them.
 *
 * ⚠️ `total` IS THE NODE'S OWN `childCount` AND IS THE ONLY HONEST BASIS FOR
 * "and N more". It is what makes a truncated list say so rather than lying by
 * omission — the same claim `views/inspector.ts`'s overflow row exists to make,
 * which `docs/tasks.md` calls "not decoration" because a list silently cut at
 * twenty-four is a list that lies about what is in a directory.
 *
 * ⚠️ AND IT IS NOT `CellWire.closedCount`. That number counts what the LAYOUT
 * closed — the read-through chain's end plus the siblings it stepped past — so
 * the two disagree on any tile whose interior read through. Measured on the
 * mock at depth 3: 0 of 15 closed tiles at 904x689, 3 of 23 at 1176x778, 8 of
 * 41 at 1600x1000 `[verified: run 2026-08-18]`. Two true statements about two
 * different folders; a renderer printing both must say which is which.
 */
export interface ChildListWire {
  total: number;
  rows: ChildRowWire[];
}

// --- The collector: two-stage deletion --------------------------------------

/**
 * Why a path may not be deleted.
 *
 * ⚠️ A REFUSAL IS DATA, NOT AN ERROR, AND IT IS SHOWN ON THE ROW. `docs/tasks.md`
 * P1.2: "refused visibly — the row says why rather than silently doing nothing".
 * A staged item that quietly never deletes is how somebody concludes the app is
 * broken; a row that says "this is a volume root" is how they learn something.
 *
 * The first seven come from the engine's pure `guardPath`. `'immutable'` and
 * `'no-longer-there'` cannot: they are facts about live `stat` data at the
 * moment of deletion, so main adds them from the re-stat.
 */
export type RefusalKind =
  | 'volume-root'
  | 'mount-point'
  | 'system-path'
  | 'home-itself'
  | 'home-standard-folder'
  | 'trash'
  | 'protected'
  | 'immutable'
  | 'no-longer-there'
  /**
   * Already covered by a folder staged above it.
   *
   * ⚠️ A REFUSAL RATHER THAN A DEDUPLICATION, AND IT IS ABOUT ARITHMETIC. The
   * collector sums its rows to say what emptying would free, so a folder and a
   * file inside it count the same bytes twice and the tray promises back more
   * space than the disk holds. Removing the nested row silently would be the
   * other fix and is refused for the reason `collector.ts` has always given:
   * a row the user explicitly added must not disappear without explanation.
   * So it stays, visible, saying why it is not counted separately. The Trash
   * takes the parent and everything in it regardless.
   */
  | 'inside-another-item';

/**
 * How far one staged item got.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ A TERMINAL STATE NEVER DESCRIBES A WRITE THAT DID NOT HAPPEN. ⚠️⚠️  │
 * │                                                                          │
 * │  This union is the vocabulary the confirmation screen and the announcer  │
 * │  both read, which makes it the place a deletion gets misreported if any  │
 * │  two of these are allowed to blur together. They are deliberately five   │
 * │  outcomes rather than "worked" and "did not":                            │
 * │                                                                          │
 * │    `trashed`          the file IS in the Trash. Only `shell.trashItem`   │
 * │                       resolving sets this, and nothing else may.         │
 * │    `skipped-changed`  it is still there, and it is not the file that was │
 * │                       staged — the size or the (dev, ino) moved between  │
 * │                       the scan and now. DELIBERATELY NOT DELETED. This   │
 * │                       is the state AGENTS.md's "deleting from a stale    │
 * │                       map is how a utility destroys the wrong thing"     │
 * │                       exists to produce.                                 │
 * │    `gone`             it was already not there. Nothing was done and     │
 * │                       nothing needed to be — distinct from `trashed`,    │
 * │                       because "we removed it" and "it had already left"  │
 * │                       are different sentences to tell somebody.          │
 * │    `refused`          a rule said no: the guard, an immutable flag, SIP. │
 * │                       `refusal` carries which.                           │
 * │    `failed`           the Trash call itself rejected. The row STAYS, so  │
 * │                       the person can see which one did not go.           │
 * │                                                                          │
 * │  ⚠️ `gone` AND `failed` ARE NOT INTERCHANGEABLE WITH `trashed` EVEN      │
 * │  THOUGH ALL THREE END WITH THE FILE ABSENT OR UNCHANGED. The announcer   │
 * │  says "moved N items to the Trash", and N counting anything that did not │
 * │  reach the Trash is the app claiming a write it did not make.            │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export type CollectorItemState =
  /** Staged, nothing attempted. The state every row is in before a delete job. */
  | 'pending'
  /** This job is working on it right now. */
  | 'running'
  | 'trashed'
  | 'skipped-changed'
  | 'gone'
  | 'refused'
  | 'failed';

/**
 * One staged item.
 *
 * ⚠️ THE SECOND AND LAST PLACE A DISPLAY PATH CROSSES. It is not negotiable
 * here: this row is the confirmation step for moving something to the Trash,
 * and a confirmation that hides what is about to be deleted is not one. Two
 * files called `archive.zip` are distinguishable by exactly one thing.
 */
export interface CollectorItem {
  /** Main-minted, opaque, stable for as long as the item is staged. */
  itemId: string;
  /**
   * The node this row was staged from, or `-1` when that question has no answer.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ IT EXISTS SO ⌥⌫ CAN WORK FROM THE MAP. Every other route into     │
   * │  this list addresses a row by its `itemId`, and that is still the      │
   * │  handle for removing one. But the treemap addresses tiles by ARENA ID: │
   * │  "un-stage the thing under the cursor" starts with a nodeId and has    │
   * │  nothing to join it to. Without this field the keymap's uncollect arm  │
   * │  is a no-op that has to guess, and it currently is one.                │
   * │                                                                       │
   * │  ⚠️ SNAPSHOT-SCOPED, EXACTLY LIKE EVERY OTHER nodeId ON THIS WIRE. An  │
   * │  arena index is meaningless without the scan that numbered it — which  │
   * │  is why every request payload pairs the two, and why this one is not a │
   * │  capability: it is an ECHO of something main already staged, not a     │
   * │  handle the page may act with.                                        │
   * │                                                                       │
   * │  ⚠️⚠️ AND THE COLLECTOR OUTLIVES THE SCAN, WHICH IS THE WHOLE REASON   │
   * │  THIS FIELD CAN BE `-1` ON A ROW THAT PLAINLY CAME FROM A NODE.       │
   * │  Nothing clears the staged set on a rescan — deliberately, because a  │
   * │  list somebody assembled must not empty itself because they pressed   │
   * │  ⌘R — and `docs/snapshot-format.md`'s arena is renumbered by every     │
   * │  scan. So a surviving row's old index would name whatever now happens  │
   * │  to sit at it, which in this list is a candidate for DELETION. Main    │
   * │  therefore reports `-1` the moment the snapshot that numbered the row  │
   * │  stops being the one held: the row stays, the path stays, the deletion │
   * │  still works (it runs off the resolved path and a fresh re-stat, never │
   * │  off this), and only the join goes quiet. Stale-and-plausible is the   │
   * │  one thing that is not on offer.                                      │
   * │                                                                       │
   * │  `-1` also on a row that never had a node: a Finder drop originates    │
   * │  outside every scan, so there is nothing to echo.                     │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  nodeId: number;
  name: string;
  displayPath: string;
  sizeBytes: number;
  isDirectory: boolean;
  /** `null` when this item is deletable as far as the guard can tell. */
  refusal: RefusalKind | null;
  /** How far this row got. `'pending'` until a delete job touches it. */
  state: CollectorItemState;
  /**
   * WHICH Trash this row would go to, by volume NAME.
   *
   * ┌───────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ A NAME, NOT A MOUNT POINT, AND THE DISTINCTION IS THE PATHS RULE  │
   * │  RATHER THAN A PREFERENCE.                                            │
   * │                                                                       │
   * │  The confirmation has to answer "where does this GO" — macOS keeps a  │
   * │  per-volume `.Trashes`, so files from an external disk do not land in │
   * │  the home Trash and cannot be recovered from it. Somebody who is told │
   * │  "this can be put back" and then cannot find it has been misled by an │
   * │  omission.                                                            │
   * │                                                                       │
   * │  But the field that answers it must not be a mount point:             │
   * │  `/Volumes/<whatever they named it>` is a string containing a         │
   * │  person's own words, and this row already spends the one display-path │
   * │  allowance it gets. "Macintosh HD" is what the user recognises, it is │
   * │  what the picker already showed them, and it is not a place on the    │
   * │  disk. `main/volume-names.ts` is the one place the spelling is        │
   * │  decided, so the picker row and this row cannot disagree.             │
   * │                                                                       │
   * │  `null` when main could not tell — an unknown volume is stated as     │
   * │  unknown rather than guessed at as the startup disk.                  │
   * └───────────────────────────────────────────────────────────────────────┘
   */
  trashVolume: string | null;
}

/**
 * What one finished delete job actually did.
 *
 * ⚠️ COUNTED FROM THE PER-ITEM OUTCOMES, NEVER FROM THE INTENT. It is the data
 * behind the one ASSERTIVE announcement in this app (`docs/accessibility.md`
 * reserves interruption for exactly this event), which is why the numbers are
 * emitted rather than left for a view to derive: the trashed rows are gone from
 * `items` by the time the announcement is made, so a view counting the list
 * would count what SURVIVED and report it as what was removed — the arithmetic
 * inversion that turns "moved 3 to the Trash" into "moved 1".
 *
 * ⚠️ AND `bytesTrashed` SUMS ONLY `'trashed'` ROWS. A byte belonging to
 * something skipped, gone, refused or failed was not reclaimed, and claiming it
 * back is the same lie told in a different unit.
 */
export interface CollectorOutcome {
  /** The job these numbers describe, so a stale outcome cannot be re-announced. */
  jobId: string;
  /** Reached the Trash. The only count that may be described as removed. */
  trashed: number;
  /** Still there, and not the file that was staged. Deliberately not deleted. */
  skippedChanged: number;
  /** Already absent before anything was attempted. */
  gone: number;
  /** A rule said no — the guard, an immutable flag, SIP. */
  refused: number;
  /** The Trash call itself rejected. */
  failed: number;
  /** Bytes actually reclaimed: the sum over `'trashed'` rows and nothing else. */
  bytesTrashed: number;
}

export interface CollectorState {
  items: CollectorItem[];
  /**
   * What emptying the collector would actually free — refused items EXCLUDED.
   *
   * ⚠️ THE SUM IS OVER WHAT WILL BE DELETED, NOT OVER WHAT IS IN THE LIST.
   * Counting a refused row into the headline would promise back space that the
   * app has already decided it will not take, which is a lie told by
   * arithmetic and the hardest kind to notice.
   */
  totalBytes: number;
  /** How many rows are refused, so the tray can say so without a scan of items. */
  refusedCount: number;
  /**
   * The most recent finished delete job, or absent before there has been one.
   *
   * Kept on the state rather than pushed as its own event so that a renderer
   * which reloaded mid-deletion still learns what happened — `collector:list`
   * replays it, exactly as `jobs:list` replays a job.
   *
   * ⚠️ OPTIONAL RATHER THAN REQUIRED, AND THE REASON IS THE FROZEN-FILE RULE
   * RATHER THAN THE DOMAIN. `store.ts` is one of the five orchestrator-owned
   * files (AGENTS.md) and it builds an `EMPTY_COLLECTOR` literal; a REQUIRED
   * field here is a compile error in a file this agent may not edit, which
   * would mean landing a commit that cannot build until somebody else applies a
   * diff. Absent and `null` mean the same thing — no deletion has finished —
   * so nothing is lost by making the addition purely additive. The store's
   * literal may gain `lastOutcome: null` whenever the orchestrator likes; this
   * agent's report proposes it, and nothing breaks either way.
   */
  lastOutcome?: CollectorOutcome | null;
}

/** Stage nodes from the current scan. */
export interface CollectAddParams {
  scanId: string;
  nodeIds: number[];
}

/**
 * ⚠️⚠️ THE ONE ALLOWLISTED PATH-BEARING PAYLOAD IN THIS CONTRACT. ⚠️⚠️
 *
 * A file dragged in from Finder has no node id, because it was never in a scan
 * — so there is no handle to name it by and the path is the only thing that
 * exists. Three things make that safe enough to allow, and all three are
 * required rather than belt-and-braces:
 *
 *   1. THE PAGE NEVER HOLDS IT. `webUtils.getPathForFile` runs in the PRELOAD
 *      (`src/preload/index.ts`), so the renderer's JavaScript world holds an
 *      opaque `File` and main receives the string. The `DriveSharkApi` method
 *      correspondingly takes `File` objects, not strings — the one place in
 *      this contract where the API signature and the channel payload differ on
 *      purpose.
 *   2. MAIN `realpath`s IT. A symlink, a `..`, or `/tmp` on a Mac (which is a
 *      symlink to `/private/tmp`) all resolve before anything looks at them,
 *      so the guard cannot be walked around by spelling a path differently.
 *   3. MAIN GUARDS IT. `guardPath` runs on the resolved string and a refusal
 *      becomes a visible row rather than a silent drop.
 *
 * `app-ipc-contract.test.ts` allowlists this channel BY NAME. A second entry in
 * that allowlist should be a conversation, not a diff.
 */
export interface CollectAddDroppedParams {
  paths: string[];
}

export interface CollectRemoveParams {
  itemIds: string[];
}

// --- Getting out of the app -------------------------------------------------

/**
 * Full Disk Access, as measured rather than assumed.
 *
 * ⚠️ DRIVESHARK DOES NOT ASK FOR THIS AT LAUNCH — `docs/tasks.md` P2.1:
 * "permission prompts at first launch are how utilities lose users". It scans,
 * attributes the shortfall to `hiddenBytes` honestly, and offers the panel from
 * the place the user notices the shortfall. This channel exists to answer
 * "should that panel be offered", not to gate the scan.
 *
 * `probedAt` is here so the answer can be shown as an observation with an age
 * rather than as a live fact — the grant can be given in System Settings while
 * the app is open, and a cached `false` presented flatly would be wrong.
 */
export interface FdaStatus {
  granted: boolean;
  /** ISO 8601. */
  probedAt: string;
}

/**
 * Ask main to size the window to the content.
 *
 * ⚠️ A HEIGHT, AND ONLY A HEIGHT. The picker is a list whose natural height is
 * a function of how many volumes are mounted, and the result screen is a chart
 * that wants to be square-ish and large. Width is main's business — the window
 * has a documented minimum (980) that a page must not be able to argue with.
 * `screen` is a closed union rather than free text so main can clamp per screen
 * rather than trusting one number from the page.
 */
export interface FitWindowParams {
  screen: 'picker' | 'result';
  contentHeight: number;
}

// --- Preferences and About --------------------------------------------------

/**
 * What the user can change. Deliberately small — `docs/tasks.md` P2.3 asks that
 * settings "contain nothing that needs explaining".
 */
export interface Prefs {
  // ⚠️ THE SUNBURST'S `rings` AND `minSweepDeg` LEFT HERE AT THE END OF THE
  // CUT, AND NOTHING WAS WRITTEN TO MIGRATE THEM (ruling 7). A preferences file
  // saved by an older build still carries both keys; `main/prefs.ts` ignores
  // what it does not recognise and rewrites the file without them. That is the
  // whole migration, and it is why no version field exists to look for.
  /** Draw the fold's contents instead of the fold. */
  expandSmaller: boolean;

  // --- The treemap's knobs --------------------------------------------------
  //
  // ⚠️ REQUIRED AS OF THE CUT. They were optional while `renderer/store.ts`'s
  // literal had not gained them — a required field would have been a compile
  // error in a file the agent that added them could not edit — and the
  // orchestrator's step 2 landed all three. `main/prefs.ts`'s `normalise`
  // always produced them, so absent and defaulted always meant the same thing;
  // what changes here is that the type finally says so.
  /** Levels drawn below the treemap's current root. Default 3, range 2–6. */
  depth: number;
  /**
   * The treemap's honesty floor, in CSS px of short edge. Default 3, range 2–8.
   *
   * ⚠️ IT IS A PREFERENCE ONLY IN THE SENSE THAT IT IS PERSISTED. It gets no
   * Settings control (`docs/briefs/treemap-context.md`, ruling 7) — it is
   * design-owned, one number, and the reason it lives here rather than as a
   * constant is that the CLI and the app must lay a snapshot out identically.
   */
  minTilePx: number;
  /**
   * How the map is coloured: by branch, or by what the files ARE.
   *
   * ⚠️ `'age'` IS DELIBERATELY ABSENT FROM THIS UNION, AND ITS ABSENCE IS A
   * DECISION WITH A DATE ON IT. The design spec asks for a third mode keyed on
   * when a file was last touched, and the frozen 32-byte record
   * (`docs/snapshot-format.md`) carries no mtime and no last-used date — so the
   * mode cannot be computed from a snapshot at all, whatever the UI offers.
   * Adding it is a FORMAT-REVISION decision (eight more bytes on every one of
   * eight million nodes), not a string added to a union, and writing it here
   * first would produce a colour mode that persists, round-trips and paints
   * nothing. It is deferred with the inspector's "modified N days ago" line
   * (`docs/briefs/treemap-context.md`, decision 2).
   */
  colourMode: 'size' | 'kind';
}

/**
 * A change to preferences. Absent means "leave it alone" — the BooksyBear
 * `BookEditFields` rule, minus the `null`-means-clear half, because no
 * preference here has a cleared state.
 */
export type PrefsPatch = Partial<Prefs>;

/**
 * What About shows.
 *
 * ⚠️ `version` COMES FROM `__APP_VERSION__`, WHICH VITE SUBSTITUTES FROM
 * `packages/app/package.json` — the same field electron-builder stamps into
 * `CFBundleShortVersionString` and the DMG filename. Cast Gorilla shipped
 * markup saying "v1.4" over a bundle stamped 0.0.0 with a third value in
 * package.json, none of them agreeing; one source and no fallback is the fix.
 *
 * `scannerSource` names WHICH resolution step won, never the path it produced
 * — the paths rule has no "but it is only a build path" clause, and the path
 * itself goes to the log where whoever is debugging a packaging regression is
 * already looking.
 */
export interface AboutInfo {
  version: string;
  electronVersion: string;
  chromeVersion: string;
  /** `env` = `$DRIVESHARK_SCANNER`, `vendor` = the dev tree, `resources` = packaged. */
  scannerSource: 'env' | 'vendor' | 'resources' | 'absent';
  /** False while the engine's mock is standing in for a real walk. */
  scannerPresent: boolean;
}

// --- Request channel names --------------------------------------------------

export const REQ = {
  listVolumes: 'volumes:list',
  watchVolumes: 'volumes:watch',

  startScan: 'scan:start',
  chooseFolder: 'scan:chooseFolder',
  rescan: 'scan:rescan',

  cancelJob: 'jobs:cancel',
  listJobs: 'jobs:list',

  treemap: 'tree:treemap',
  details: 'tree:details',
  ancestors: 'tree:ancestors',
  children: 'tree:children',

  listCollector: 'collector:list',
  addToCollector: 'collector:add',
  // ⚠️ THE ALLOWLISTED EXCEPTION. See `CollectAddDroppedParams`.
  addDroppedToCollector: 'collector:addDropped',
  removeFromCollector: 'collector:remove',
  clearCollector: 'collector:clear',
  // ⚠️ THE ONLY CHANNEL IN THIS TABLE THAT DESTROYS ANYTHING, and it takes no
  // payload at all. What it deletes is what is staged, which main already
  // holds — so there is no string a page can send that names something to
  // remove. The second confirmation (P1.2) happens before this is called, in
  // the renderer, and the re-stat happens after it, in main.
  emptyCollector: 'collector:delete',

  revealInFinder: 'reveal:finder',
  openInTerminal: 'reveal:terminal',

  fdaStatus: 'fda:status',
  openFdaSettings: 'fda:openSettings',

  fitWindow: 'window:fit',

  getPrefs: 'prefs:get',
  setPrefs: 'prefs:set',

  about: 'app:about',
} as const;

export type RequestChannel = (typeof REQ)[keyof typeof REQ];

/**
 * The typed request table: for every REQUEST channel, the payload it accepts
 * and the result it resolves to. `void` payloads take no argument.
 *
 * `main/handlers.ts` builds a `Record<RequestChannel, RequestHandler>` from
 * this, and `app-ipc-contract.test.ts` asserts the two agree in BOTH
 * directions — a channel declared but not handled hangs forever at runtime,
 * and a channel handled but not declared is dead code nobody will delete.
 */
export interface RequestMap {
  [REQ.listVolumes]: { params: void; result: Result<VolumeSummary[]> };
  [REQ.watchVolumes]: { params: WatchVolumesParams; result: CommandResult };

  /** Answers "did it start". The outcome arrives on `scan:ready`. */
  [REQ.startScan]: { params: StartScanParams; result: Result<JobHandle> };
  /**
   * Scan a folder the user picked in a native dialog.
   *
   * ⚠️ NO PARAMS, AND SPECIFICALLY NO DIRECTORY. Main opens the picker, so the
   * only folder this can ever walk is one a person chose in a dialog main put
   * on screen. `null` means the dialog was dismissed — a choice, not a failure,
   * and it must not be rendered as an error.
   */
  [REQ.chooseFolder]: { params: void; result: Result<JobHandle | null> };
  [REQ.rescan]: { params: RescanParams; result: Result<JobHandle> };

  [REQ.cancelJob]: { params: JobIdParams; result: CommandResult };
  [REQ.listJobs]: { params: void; result: Result<Job[]> };

  [REQ.treemap]: { params: TreemapParams; result: Result<TreemapWire> };
  [REQ.details]: { params: NodeParams; result: Result<NodeDetails> };
  [REQ.ancestors]: { params: NodeParams; result: Result<Crumb[]> };
  [REQ.children]: { params: ChildrenParams; result: Result<ChildListWire> };

  [REQ.listCollector]: { params: void; result: Result<CollectorState> };
  [REQ.addToCollector]: { params: CollectAddParams; result: Result<CollectorState> };
  [REQ.addDroppedToCollector]: {
    params: CollectAddDroppedParams;
    result: Result<CollectorState>;
  };
  [REQ.removeFromCollector]: { params: CollectRemoveParams; result: Result<CollectorState> };
  [REQ.clearCollector]: { params: void; result: Result<CollectorState> };
  /** Answers "did it start". Outcomes arrive on `jobs:changed`. */
  [REQ.emptyCollector]: { params: void; result: Result<JobHandle> };

  [REQ.revealInFinder]: { params: NodeParams; result: CommandResult };
  [REQ.openInTerminal]: { params: NodeParams; result: CommandResult };

  [REQ.fdaStatus]: { params: void; result: Result<FdaStatus> };
  [REQ.openFdaSettings]: { params: void; result: CommandResult };

  [REQ.fitWindow]: { params: FitWindowParams; result: CommandResult };

  [REQ.getPrefs]: { params: void; result: Result<Prefs> };
  [REQ.setPrefs]: { params: PrefsPatch; result: Result<Prefs> };

  [REQ.about]: { params: void; result: Result<AboutInfo> };
}

// --- Event channel names ----------------------------------------------------

export const EVT = {
  /** Pushed whenever a job is created or changes state. */
  jobs: 'jobs:changed',
  /** Throttled counters while a scan walks. See `ScanProgress`. */
  scanProgress: 'scan:progress',
  /** A scan finished and its snapshot is open. See `ScanReady`. */
  scanReady: 'scan:ready',
  /**
   * A volume was mounted or unmounted.
   *
   * Pushed only while `volumes:watch` is on, which the picker turns on when it
   * appears and off when it leaves — `docs/tasks.md` P0.4 requires the list to
   * survive a disk being plugged in while the screen is open, and nothing else
   * in the app cares.
   */
  volumes: 'volumes:changed',
  /** The staged set changed, from any cause. */
  collector: 'collector:changed',
} as const;

export type EventChannel = (typeof EVT)[keyof typeof EVT];

/** The payload pushed on each EVENT channel. */
export interface EventMap {
  [EVT.jobs]: Job;
  [EVT.scanProgress]: ScanProgress;
  [EVT.scanReady]: ScanReady;
  [EVT.volumes]: VolumeSummary[];
  [EVT.collector]: CollectorState;
}

/**
 * The API surface the preload bridge exposes on `window.driveshark`. Command
 * methods wrap `ipcRenderer.invoke`; `on*` methods subscribe to EVENT channels
 * and return an unsubscribe function.
 */
export interface DriveSharkApi {
  /** Every volume this Mac can see right now. */
  listVolumes(): Promise<Result<VolumeSummary[]>>;
  /** Turn mount/unmount pushes on or off. The picker owns this. */
  watchVolumes(params: WatchVolumesParams): Promise<CommandResult>;
  onVolumes(cb: (volumes: VolumeSummary[]) => void): () => void;

  /** Walk a volume. Resolves as soon as the job has STARTED. */
  startScan(params: StartScanParams): Promise<Result<JobHandle>>;
  /**
   * Walk a folder the user picks.
   *
   * `data: null` means the dialog was dismissed, which is a choice rather than
   * a failure — the BooksyBear `chooseBooks` precedent.
   */
  chooseFolder(): Promise<Result<JobHandle | null>>;
  /** Walk a subtree — or the whole scan — again. */
  rescan(params: RescanParams): Promise<Result<JobHandle>>;
  onScanProgress(cb: (progress: ScanProgress) => void): () => void;
  onScanReady(cb: (ready: ScanReady) => void): () => void;

  cancelJob(params: JobIdParams): Promise<CommandResult>;
  /** Every job main still remembers, newest first. Replayed after a reload. */
  listJobs(): Promise<Result<Job[]>>;
  onJob(cb: (job: Job) => void): () => void;

  /**
   * The complete map for one root, at one viewport size.
   *
   * ⚠️ CALL THIS ON A RE-ROOT, A RESIZE OR A DEPTH CHANGE — NEVER ON A HOVER
   * AND NEVER ON A SELECTION. What comes back is everything needed to draw AND
   * to hit-test, so the sweep, the marquee and the filter all run entirely in
   * the page. The filter in particular never re-requests: it dims non-matches
   * and does not relayout (`docs/briefs/treemap-context.md`, ruling 4).
   */
  treemap(params: TreemapParams): Promise<Result<TreemapWire>>;
  /** One node's record, including the one display path the inspector shows. */
  details(params: NodeParams): Promise<Result<NodeDetails>>;
  ancestors(params: NodeParams): Promise<Result<Crumb[]>>;
  /**
   * One node's direct children, largest first.
   *
   * ⚠️ CALL THIS ON A SETTLE, NEVER ON A FRAME. It rides the same 200 ms rest
   * `details` does and for the same reason — see `ChildrenParams`.
   */
  children(params: ChildrenParams): Promise<Result<ChildListWire>>;

  listCollector(): Promise<Result<CollectorState>>;
  addToCollector(params: CollectAddParams): Promise<Result<CollectorState>>;
  /**
   * Stage files dropped from Finder.
   *
   * ⚠️ TAKES `File` OBJECTS, NOT PATHS, AND THAT IS THE SECURITY PROPERTY. The
   * translation happens in the PRELOAD via `webUtils.getPathForFile`, so a
   * filesystem path never exists in the renderer's world at all. This is the
   * one method whose signature deliberately differs from its channel payload.
   */
  addDroppedToCollector(files: readonly File[]): Promise<Result<CollectorState>>;
  removeFromCollector(params: CollectRemoveParams): Promise<Result<CollectorState>>;
  clearCollector(): Promise<Result<CollectorState>>;
  /**
   * Move everything staged to the Trash.
   *
   * ⚠️ TAKES NOTHING, AND EVERY PATH IS RE-STAT'D FIRST. A snapshot can be
   * minutes old (P1.2): a file may have moved, grown or gone, and deleting
   * from a stale map is how a utility destroys the wrong thing. Resolves as
   * soon as the job has STARTED; outcomes arrive on `onJob`.
   */
  emptyCollector(): Promise<Result<JobHandle>>;
  onCollector(cb: (state: CollectorState) => void): () => void;

  revealInFinder(params: NodeParams): Promise<CommandResult>;
  openInTerminal(params: NodeParams): Promise<CommandResult>;

  fdaStatus(): Promise<Result<FdaStatus>>;
  /** Open System Settings at the Full Disk Access pane. Never grants anything. */
  openFdaSettings(): Promise<CommandResult>;

  fitWindow(params: FitWindowParams): Promise<CommandResult>;

  getPrefs(): Promise<Result<Prefs>>;
  setPrefs(patch: PrefsPatch): Promise<Result<Prefs>>;

  about(): Promise<Result<AboutInfo>>;
}

declare global {
  interface Window {
    driveshark: DriveSharkApi;
  }
}
