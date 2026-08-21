/**
 * preload/index.ts — the contextBridge.
 *
 * Runs in an isolated, sandboxed world and exposes exactly the typed
 * `DriveSharkApi` on `window.driveshark`. Built by Vite to CommonJS
 * (`dist/preload/index.cjs`).
 *
 * Command methods wrap `ipcRenderer.invoke`; `on*` methods subscribe to EVENT
 * channels and return an unsubscribe function. No Node, no engine internals,
 * and — most importantly — NO FILESYSTEM PATH ever reaches the page. See the
 * paths rule in `shared/ipc.ts`.
 *
 * ⚠️ NO CHANNEL STRING IS WRITTEN TWICE. Every name comes from `REQ` / `EVT`
 * in the shared contract, so a channel renamed in one place is renamed
 * everywhere — and a typo here would present as a call that hangs forever
 * waiting for a handler nobody registered, which is the least diagnosable
 * failure this boundary has.
 *
 * Note what is NOT here: icons. They do not cross IPC at all — the renderer
 * composes a `driveshark-icon://` URL with `shared/icons.ts` and main answers it
 * as bytes through a protocol handler, which keeps hundreds of images off this
 * channel and out of the renderer's heap as base64.
 */

import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { IpcRendererEvent } from 'electron';
import { EVT, REQ } from '../shared/ipc.js';
import type {
  ChildrenParams,
  CollectAddParams,
  CollectRemoveParams,
  CollectorState,
  DriveSharkApi,
  EventChannel,
  FitWindowParams,
  Job,
  JobIdParams,
  NodeParams,
  PrefsPatch,
  RescanParams,
  ScanProgress,
  ScanReady,
  StartScanParams,
  TreemapParams,
  VolumeSummary,
  WatchVolumesParams,
} from '../shared/ipc.js';

/** Subscribe to an EVENT channel; returns an unsubscribe fn. */
function subscribe<T>(channel: EventChannel, cb: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => cb(payload);
  ipcRenderer.on(channel, listener as (e: IpcRendererEvent, ...a: unknown[]) => void);
  return () =>
    ipcRenderer.removeListener(
      channel,
      listener as (e: IpcRendererEvent, ...a: unknown[]) => void,
    );
}

const api: DriveSharkApi = {
  listVolumes: () => ipcRenderer.invoke(REQ.listVolumes),
  watchVolumes: (params: WatchVolumesParams) => ipcRenderer.invoke(REQ.watchVolumes, params),
  onVolumes: (cb: (volumes: VolumeSummary[]) => void) => subscribe(EVT.volumes, cb),

  // Scanning. Note how little there is here: nothing needs translating, because
  // the renderer never holds a path in either direction — it sends a volumeId
  // and main resolves it to a mount point it has kept to itself.
  startScan: (params: StartScanParams) => ipcRenderer.invoke(REQ.startScan, params),
  chooseFolder: () => ipcRenderer.invoke(REQ.chooseFolder),
  rescan: (params: RescanParams) => ipcRenderer.invoke(REQ.rescan, params),
  onScanProgress: (cb: (progress: ScanProgress) => void) => subscribe(EVT.scanProgress, cb),
  onScanReady: (cb: (ready: ScanReady) => void) => subscribe(EVT.scanReady, cb),

  cancelJob: (params: JobIdParams) => ipcRenderer.invoke(REQ.cancelJob, params),
  listJobs: () => ipcRenderer.invoke(REQ.listJobs),
  onJob: (cb: (job: Job) => void) => subscribe(EVT.jobs, cb),

  treemap: (params: TreemapParams) => ipcRenderer.invoke(REQ.treemap, params),
  details: (params: NodeParams) => ipcRenderer.invoke(REQ.details, params),
  ancestors: (params: NodeParams) => ipcRenderer.invoke(REQ.ancestors, params),
  children: (params: ChildrenParams) => ipcRenderer.invoke(REQ.children, params),

  listCollector: () => ipcRenderer.invoke(REQ.listCollector),
  addToCollector: (params: CollectAddParams) => ipcRenderer.invoke(REQ.addToCollector, params),

  /**
   * ⚠️ THE ONE PLACE A `File` BECOMES A PATH, AND IT IS HERE ON PURPOSE.
   *
   * With `sandbox: true` a dropped `File` in the renderer has no `.path` at all.
   * `webUtils.getPathForFile` is the supported way to recover it, and calling it
   * HERE rather than in the page means the renderer's JavaScript world never
   * holds a filesystem path — it holds an opaque handle, and main gets the
   * path. It is the reason `collector:addDropped` can be allowlisted at all;
   * without this line it would be a channel through which the PAGE names a
   * place on the disk, which is the thing the whole contract refuses.
   *
   * Two failure modes, BOTH DROPPED PER-ITEM rather than failing the drop:
   *   · it THROWS for anything that is not a real `File`;
   *   · it returns `''` for a `File` the page constructed itself
   *     (`new File([], 'x.zip')`), which has no backing path.
   *
   * An empty path reaching main would be a request to stage nothing, answered
   * as though it were a file — and in this app the thing being staged is a
   * candidate for deletion, so a phantom row is worse than a missing one. One
   * bad item never fails the whole drop, because a drop of forty files with one
   * odd one in it is still thirty-nine things the person meant.
   */
  addDroppedToCollector: (files: readonly File[]) => {
    const paths: string[] = [];
    for (const file of files) {
      try {
        const filePath = webUtils.getPathForFile(file);
        if (filePath !== '') paths.push(filePath);
      } catch {
        /* not a File — skip this item, not the drop */
      }
    }
    return ipcRenderer.invoke(REQ.addDroppedToCollector, { paths });
  },

  removeFromCollector: (params: CollectRemoveParams) =>
    ipcRenderer.invoke(REQ.removeFromCollector, params),
  clearCollector: () => ipcRenderer.invoke(REQ.clearCollector),
  // ⚠️ NO ARGUMENT, all the way out to the window object. What gets deleted is
  // what main already holds, so there is nothing a page could pass that would
  // name something else to remove.
  emptyCollector: () => ipcRenderer.invoke(REQ.emptyCollector),
  onCollector: (cb: (state: CollectorState) => void) => subscribe(EVT.collector, cb),

  // ⚠️ TWO METHODS, NOT ONE WITH A FLAG. Both hand a path to the OS and they
  // hand it to different programs; keeping them apart here means a call site is
  // either one or the other and can never become the wrong one by an argument
  // being mis-set. The BooksyBear device rule, applied to the two ways out of
  // this app.
  revealInFinder: (params: NodeParams) => ipcRenderer.invoke(REQ.revealInFinder, params),
  openInTerminal: (params: NodeParams) => ipcRenderer.invoke(REQ.openInTerminal, params),

  fdaStatus: () => ipcRenderer.invoke(REQ.fdaStatus),
  openFdaSettings: () => ipcRenderer.invoke(REQ.openFdaSettings),

  fitWindow: (params: FitWindowParams) => ipcRenderer.invoke(REQ.fitWindow, params),

  getPrefs: () => ipcRenderer.invoke(REQ.getPrefs),
  setPrefs: (patch: PrefsPatch) => ipcRenderer.invoke(REQ.setPrefs, patch),

  about: () => ipcRenderer.invoke(REQ.about),
};

contextBridge.exposeInMainWorld('driveshark', api);
