# Brief: Phase 1-S — Electron shell: IPC contract, main process, boot renderer, configs

**Agent scope (exclusive):** `packages/app/**` EXCEPT `packages/app/src/renderer/styles/**` and `packages/app/src/renderer/assets/fonts/**` (a concurrent design agent owns those — you may import `./styles/index.css` from your entry and reference token variables, but never create or edit files in those two directories). Also yours: `packages/app/scripts/dev.mjs`.
**Dependencies are already installed by the orchestrator** (electron, vite, electron-builder as devDependencies of packages/app). **Do NOT run `npm install`** — if you believe you need another package, stop and report it instead. Other agents are in packages/scanner and packages/engine — do not touch their trees or shared root files.
**Commits:** `git commit -- packages/app`, conventional prefixes, gate first: `npx tsc -b && npm run typecheck -w packages/app && npx vitest run`.

## Read first (the institutional memory — port, don't reinvent)
1. `packages/app/src/shared/ipc.ts` in github.com/jayintheday/booksybear — REQ/EVT const tables + RequestMap + Result/CommandResult/Failure; nothing throws across IPC; the boundary-rule header comment style.
2. `packages/app/src/main/{ipc,handlers,jobs,log}.ts` in the same repo — injected capabilities, `removeHandler`-before-`handle` (the dock-reactivate fix), pure handler table + `command()` containment, the jobs registry (terminal-is-terminal), the 32-line logger.
3. `packages/app/{vite.config.ts,electron.main.config.ts,electron.preload.config.ts,scripts/dev.mjs}` there too — the 3-config Vite setup and the throw-don't-default `__APP_VERSION__` pattern.
4. `../castgorilla/packages/app/src/renderer/{store.ts,views/contracts.ts,views/dom.ts,main.ts}` — the Store/views/contracts/fatal-el architecture you are porting.
5. `packages/app/src/main/index.ts` there — window security flags, deny-all window-open, will-navigate same-URL carve-out.
6. `docs/scanner-contract.md`, `docs/accessibility.md`, `docs/design.md` — frozen decisions.

## Architecture you are building (settled — do not relitigate)
Vanilla TS renderer (no React). Store + views. Hover never crosses IPC: `tree:layout` returns a complete LayoutSnapshot per re-root; the renderer runs `@driveshark/engine`'s `hitTest` locally. Main holds the tree; the renderer holds one layout snapshot. Actions take `{scanId, nodeId}`, never a path (one allowlisted exception below).

## Deliverables

### 1. `src/shared/ipc.ts`
Port BooksyBear's shapes. Channels:
```
REQ  volumes:list        void -> Result<VolumeSummary[]>
     volumes:watch       {on:boolean} -> CommandResult
     scan:start          {volumeId} -> Result<JobHandle>
     scan:chooseFolder   void -> Result<JobHandle|null>       (null = dialog dismissed)
     scan:rescan         {scanId, nodeId?} -> Result<JobHandle>
     jobs:cancel         {jobId} -> CommandResult
     jobs:list           void -> Result<Job[]>
     tree:layout         {scanId, rootId, rings, minSweepDeg, expandSmaller} -> Result<LayoutSnapshotWire>
     tree:details        {scanId, nodeId} -> Result<NodeDetails>     (path as display string lives here)
     tree:ancestors      {scanId, nodeId} -> Result<Crumb[]>
     collector:list      void -> Result<CollectorState>
     collector:add       {scanId, nodeIds: number[]} -> Result<CollectorState>
     collector:addDropped {paths: string[]} -> Result<CollectorState>   // THE allowlisted exception
     collector:remove    {itemIds: string[]} -> Result<CollectorState>
     collector:clear     void -> Result<CollectorState>
     collector:delete    void -> Result<JobHandle>
     reveal:finder       {scanId, nodeId} -> CommandResult
     reveal:terminal     {scanId, nodeId} -> CommandResult
     fda:status          void -> Result<{granted:boolean, probedAt:string}>
     fda:openSettings    void -> CommandResult
     window:fit          {screen:'picker'|'result', contentHeight:number} -> CommandResult
     prefs:get / prefs:set
     app:about           void -> Result<AboutInfo>
EVT  jobs:changed  scan:progress  scan:ready  volumes:changed  collector:changed
```
`scan:progress` carries bytes/entries only — never a directory name (say why in the header). `scan:ready` carries `{jobId, scanId, rootId, volumeUsedBytes, attributedBytes, hiddenBytes, freeBytes, freePurgeableBytes, cloneMappingUnsupported, entriesTotal}`. Boundary header documents the paths rule: names cross; display-path strings cross only in tree:details and collector rows; the renderer never SENDS a path except collector:addDropped (via preload webUtils.getPathForFile, realpath'd main-side before guarding). `declare global { interface Window { driveshark: DriveSharkApi } }`.

### 2. `src/main/`
- `index.ts` — window (contextIsolation, sandbox true, nodeIntegration false, backgroundColor `#1a1714`, hiddenInset, min 980×720), deny-all setWindowOpenHandler → shell.openExternal for https only, will-navigate prevented with same-URL carve-out, `driveshark-icon` scheme registered privileged at module scope BEFORE app.whenReady, exit guards from pids port.
- `scanner-paths.ts` — import-time side effect setting `$DRIVESHARK_SCANNER` when packaged (Resources/scanner), set-if-unset, no existence check; imported FIRST.
- `ipc.ts` — thin adapter: `attachApp()` with removeHandler-before-handle, injects capabilities (dialog chooseFolder, webContents pushers) into the pure layer, `isCurrent()` guards on every send.
- `handlers.ts` — pure handler table typed `RequestMap`-complete; payload readers refuse rather than coerce; `command()` containment.
- `jobs.ts` — registry, kinds `scan|delete`, `HAS_HONEST_PROGRESS: Record<JobKind, boolean>`, terminal-is-terminal guard.
- `scan-service.ts` — orchestration over `@driveshark/engine`'s `startScan` + `SnapshotView`: holds open snapshots keyed by scanId, maps engine events → jobs/EVT pushes, `tree:layout` → engine `layoutSunburst` → wire form. **For Phase 1 it runs against the engine mock** (`DRIVESHARK_MOCK=1` or when no scanner binary is present in dev → mock with a visible reason string in VolumeSummary). Real scanner wiring completes in Phase 2 when `scan` lands — structure for it now.
- `volumes.ts` — mock-backed for now behind the same interface.
- `icon-protocol.ts` — `driveshark-icon://node/{scanId}/{nodeId}/{px}` per BooksyBear's cover-protocol recipe: minimal privileges, no bypassCSP/corsEnabled/supportFetchAPI, px allowlist {16,32,64,128}, resolver in a module-level slot; serves NSWorkspace file icons via nativeImage (injected capability).
- `log.ts` — port BooksyBear's.

### 3. `src/preload/index.ts`
contextBridge exposing exactly `DriveSharkApi`; `webUtils.getPathForFile` for drops (both failure modes dropped per-item); no channel strings duplicated (import from shared).

### 4. `src/renderer/` boot (provisional — these five become orchestrator-frozen after this phase: store.ts, main.ts, views/contracts.ts, views/dom.ts, element-ids.ts)
- `element-ids.ts` — `export const IDS = {...} as const` for every id you place in index.html.
- `views/dom.ts` — typed fatal `el()` accepting only IDS values; comment why fatal (a silently dead button is harder to diagnose than a boot failure).
- `views/contracts.ts` — `View { render(state); renderHover?(state, frame) }`, `AppActions`, `Feedback`; views never import shared/ipc; only main.ts touches `window.driveshark`.
- `store.ts` — AppState (screen: picker|result, volumes, jobs, scan summary, layout snapshot holder, hoverId, focusId, collector, prefs, refusal), named-verb mutations, injected `now`, subscribe/notify, `Readonly` get. Two-cursors rule in the header comment (hoverId pointer / focusId keyboard; chart highlights `hoverId ?? focusId`).
- `main.ts` — boot: subscribe→render loop + separate rAF hover loop skeleton, IPC wiring, minimal **provisional** picker rendering (a bare list of mock volumes with a Scan button that runs a mock scan as an in-row state change and lands on an empty result screen shell). Real views come in Phase 2 — keep the provisional rendering in `views/boot-placeholder.ts` so it's obviously disposable.
- `index.html` — landmarks + ids from element-ids + the CSP meta with contract comment: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: driveshark-icon:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`. Links `./styles/index.css` (the design agent's tree — do not create it; if absent at your dev-run time, note it and proceed).

### 5. Configs + dev
Vite 3-config set (main→CJS lib, preload→CJS, renderer SPA base './', target chrome1xx matching current Electron, port 5275), `__APP_VERSION__` throw-don't-default, `scripts/dev.mjs` (build main+preload, vite serve, spawn electron). `package.json`: electron, vite, electron-builder (config lands Phase 4 — deps now), scripts: dev, typecheck, dist, dist:dmg placeholders. tsconfig per BooksyBear's app pattern (outside root graph — root `tsc -b` must stay green without it; `npm run typecheck -w packages/app` is the second gate leg).

### 6. Tests (`packages/app/test/`)
- `app-ipc-contract.test.ts` — handler table ≡ REQ both directions; the paths grep: no `params` field in shared/ipc.ts matching `/\b(path|paths|dir|url|origin|port)\b/i` except `collector:addDropped` (allowlisted by name with comment); every action channel's params declare `scanId`; serialization sweep of representative results for origin/credential leak patterns.
- `app-jobs.test.ts` — registry semantics incl. terminal-is-terminal.
- `renderer-element-contract.test.ts` — index.html ids ≡ IDS both directions; no `getElementById(` string literals outside dom.ts.
- `app-scan-service.test.ts` — mock-driven: start → progress events → ready summary; cancel mid-scan → cancelled job state.

## Done means
Gate green (all three legs); `npm run dev` boots to the provisional picker over mock volumes, a mock scan runs as an in-row state change `[verified: launching]` — describe what you saw; committed pathspec-limited. Report ambiguities and anything you had to stub, explicitly.
