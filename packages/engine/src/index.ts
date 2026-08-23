/**
 * @driveshark/engine — the shared core: snapshot reading, treemap layout,
 * the "smaller objects" fold, hit testing, and scanner process control.
 *
 * The CLI and the app import everything from here or from the one declared
 * sibling entry `@driveshark/engine/node` — nothing reaches into subpaths. The
 * package's `exports` map has exactly those two entries, so the rule is
 * structural rather than aspirational: a deep import does not resolve at all.
 * THIS entry is pure — no Node built-ins — and is the only one the renderer
 * may import; `node.ts`'s header records the boot failure that split them.
 *
 * ZERO ELECTRON, ZERO DOM. That is not incidental tidiness. It is what lets the
 * CLI drive exactly the same code the app does, so "the chart is wrong" can be
 * reproduced in a terminal against the same snapshot instead of by launching a
 * window. It is also what keeps layout and hit test unit-testable at 200k
 * nodes without a browser. `test/engine-boundaries.test.ts` greps for the three
 * boundaries: no Electron anywhere, `node:fs` only in `snapshot/file-source.ts`
 * and `scanner/`, `node:child_process` only in `scanner/`.
 *
 * Layout:
 *   wire/       the lockstep constants, asserted against the Swift half
 *   snapshot/   the .dsks reader: fd + page LRU, never the whole file
 *   layout/     tree to arcs, the fold, hit test, the re-root morph
 *   guard/      the pure half of "refuse and say why"
 *   format/     byte counts to words, on screen and aloud
 *   protocol/   one NDJSON line in, one typed event out
 *   scanner/    resolving and spawning driveshark-scan
 *   mock/       a whole snapshot from a seed, which is what unblocks the app
 *
 * Specs this package implements, and must not drift from:
 *   docs/snapshot-format.md   the on-disk format (frozen)
 *   docs/scanner-contract.md  the process and wire protocol (frozen)
 */

// --- Lockstep constants ----------------------------------------------------
//
// Exported wholesale rather than named one by one: this module IS the public
// surface of the format, its other half is a Swift file, and a barrel that
// re-listed forty offsets would be a third place for one of them to go stale.
export * from './wire/constants.js';

// --- Snapshot reader -------------------------------------------------------
export { SnapshotView, nodeFlags } from './snapshot/view.js';
export type { NodeRecord, SnapshotHeader, SnapshotManifest } from './snapshot/view.js';
export { MemoryByteSource } from './snapshot/memory-source.js';
export { SnapshotRangeError, toSafeNumber } from './snapshot/source.js';
export type {
  ByteSource,
  ClosableByteSource,
  SnapshotOpenResult,
  SnapshotRefusal,
  SnapshotRefusalKind,
} from './snapshot/source.js';
// The fd-backed file source lives in `@driveshark/engine/node` — see the
// header of `node.ts` for the boot failure that forced the split.

// --- Layout ----------------------------------------------------------------
//
// ⚠️ ONE LAYOUT, SINCE THE CUT. The sunburst's four modules — `sunburst.ts`,
// `hue.ts`, `hittest.ts` and `transition.ts` — were exported from here beside
// the treemap's for the whole additive phase, on purpose: a barrel that had
// exported only one of them would have made every intermediate commit a choice
// between a broken app and a broken CLI. They are deleted, and the modules went
// in the same commit as their exports so that `engine-boundaries`' "a module
// nothing exports is a module nothing can use" rule never went red.
//
// The geometry constants are exported alongside the functions because the
// renderer paints labels into the header strips this file reserves, and the
// styles layer emits `--tm-gap` / `--tm-pad-*` from them. A second spelling of
// "4px between siblings" is a second place for the design to drift.
//
// The calm-tuning block rides along for the same reason: they are the numbers a
// QA pass turns, and the toolbar's depth control and the inspector's "opened at"
// line both reason about them. `hoistChain` is exported because the read-through
// is a claim about the TREE — the scan service predicts where a map will open
// without laying one out, and a second spelling of the 90% rule is how the
// toolbar comes to name a folder the map did not open at.
export {
  AREA_FLOOR_ASPECT,
  BRANCH_COUNT,
  EXPLODE_SHARE_PCT,
  GAP_DEEP_FROM_DEPTH,
  HEADER_HEIGHT_NAME,
  HEADER_HEIGHT_NAME_SIZE,
  HEADER_HEIGHT_PREFIX,
  HOIST_MAX_LINKS,
  HOIST_SHARE_PCT,
  LABEL_MIN_HEIGHT_NAME,
  LABEL_MIN_HEIGHT_NAME_SIZE,
  LABEL_MIN_HEIGHT_PREFIX,
  LABEL_MIN_HEIGHT_ROT,
  LABEL_MIN_WIDTH,
  LABEL_MIN_WIDTH_NAME,
  LABEL_MIN_WIDTH_ROT,
  LABEL_NAME_PX_COMPACT,
  MAX_CELLS,
  MEANING_FLOOR,
  MEANING_FLOOR_D1,
  MIN_CHILD_SLOTS,
  SLIVER_MAX_PASSES,
  SLIVER_MIN_PX,
  TILE_GAP,
  TILE_GAP_DEEP,
  TILE_PAD_D1,
  TILE_PAD_D2,
  TILE_PAD_DEEP,
  areaFloorFor,
  gapForDepth,
  headerHeight,
  hoistChain,
  labelMode,
  layoutTreemap,
  meaningFloorFor,
  padForDepth,
} from './layout/treemap.js';
export type { Cell, LabelMode, TreemapLayout, TreemapOptions } from './layout/treemap.js';
export { cellsInRect, hitTestTreemap, nearestCell } from './layout/rect-hittest.js';
export type { NavDirection } from './layout/rect-hittest.js';
// ⚠️ `rect-transition.ts`'s `TransitionCell` is DELIBERATELY NOT EXPORTED. It is
// the structural subset of `Cell` that a morph actually reads — written that way
// so two concurrent agents did not share a dependency edge — and it exists for
// declaration emit, not for callers. A `Cell` satisfies it structurally, so
// `matchCells(layout.cells, next.cells)` type-checks with the canonical type and
// nothing here needs the twin. Exporting it would put a second name for a cell
// in the public surface, which is exactly how the two drift apart.
export { DEFAULT_ZOOM_MS, cubicBezier, interpolateCells, matchCells } from './layout/rect-transition.js';
export type { CellPairing, InterpolatedCell } from './layout/rect-transition.js';
export { MAX_PROVISIONAL_CELLS, MAX_PROVISIONAL_TOPS, layoutProvisional, orderTops, type ProvisionalTop } from './layout/provisional.js';
// ⚠️ WHAT IS LEFT OF `kind.ts` IS A DELETION-SAFETY RULE, NOT A LAYOUT ONE, and
// it stays in `layout/` only because moving a file is not a removal. The Kind
// colour mode's `KIND_ORDER`, `KindIndex` and `computeKindIndex` left this line
// with it (user decision, 2026-08-23); `kind-mode-final` is the tag that still
// has them. `regenerates` is what the confirm sheet and the inspector badge ask.
export { classifyName, regenerates } from './layout/kind.js';
export type { KindClass } from './layout/kind.js';

// --- Deletion guard --------------------------------------------------------
export { guardPath, refusalMessage } from './guard/guard-path.js';
export type { GuardContext, RefusalKind } from './guard/guard-path.js';

// --- Formatting ------------------------------------------------------------
export { formatBytes, formatBytesSpoken } from './format/bytes.js';

// --- Wire protocol ---------------------------------------------------------
export { LineSplitter, parseScannerLine } from './protocol/events.js';
export type {
  CancelledEvent,
  DoneEvent,
  ErrorEvent,
  HelloEvent,
  ParsedLine,
  ProgressEvent,
  ScannerEvent,
  TopEvent,
  ViolationEvent,
  VolumeEvent,
  WarnEvent,
} from './protocol/events.js';

// --- Scanner process control -----------------------------------------------
// Lives in `@driveshark/engine/node` — child processes are Node-only, and a
// renderer bundle that touches them dies at boot. See `node.ts`.

// --- Mock (what unblocks the app before the Swift scanner exists) ----------
export { buildMockSnapshot, mockVolumes, openMockSnapshot } from './mock/fixture-tree.js';
export type { MockSnapshot, MockSnapshotOptions, MockVolume } from './mock/fixture-tree.js';
