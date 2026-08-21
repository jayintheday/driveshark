/**
 * volume-names.ts — what to call a mount point, in one place.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ IT IS ITS OWN MODULE BECAUSE TWO CALLERS NEEDED IT AND THEY CANNOT   │
 * │  IMPORT EACH OTHER.                                                      │
 * │                                                                          │
 * │  `scanner-volumes.ts` names the PICKER ROW; `scan-service.ts` names the  │
 * │  CENTRE OF THE CHART and the first breadcrumb, because the root node's   │
 * │  own name is empty by frozen decision. Both are naming the same mount    │
 * │  point, and a real run showed them disagreeing: the picker said          │
 * │  "Macintosh HD" and the chart said "Data" [verified: launching]. Same    │
 * │  disk, two names, one screen apart.                                      │
 * │                                                                          │
 * │  They could not simply share the picker's copy — `scanner-volumes.ts`    │
 * │  imports `node:child_process`, and `scan-service.ts` is deliberately     │
 * │  Node-free so it unit-tests without a process. So the rule moved to a    │
 * │  file with no imports at all, which is also what makes it testable.      │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

/** The startup volume's data root. `docs/scanner-contract.md` §semantics. */
export const STARTUP_DATA_ROOT = '/System/Volumes/Data';

/**
 * A display name for a mount point.
 *
 * ⚠️ INFERRED, BECAUSE THERE IS NOTHING TO READ. The `volumes` enumeration
 * carries `mountPoint`, `device` and `container` but no volume NAME
 * [verified: run], and a snapshot's root node name is empty by frozen ruling.
 * The last path component IS the volume's name for anything under `/Volumes`,
 * which is how macOS mounts them.
 *
 * ⚠️ THE STARTUP VOLUME IS SPECIAL-CASED, AND THAT IS THE WHOLE REASON THIS
 * FUNCTION EXISTS RATHER THAN AN INLINE `split('/').pop()`. Its mount point is
 * `/System/Volumes/Data`, whose last component is the word "Data" — meaningless
 * to a person, and actively misleading, since it is the volume holding
 * everything they own.
 */
export function volumeNameFor(mountPoint: string): string {
  if (mountPoint === STARTUP_DATA_ROOT || mountPoint === '/') return 'Macintosh HD';
  const last = mountPoint.split('/').filter(Boolean).pop();
  return last === undefined || last.length === 0 ? mountPoint : last;
}
