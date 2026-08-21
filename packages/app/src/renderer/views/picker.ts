/**
 * picker.ts — the first screen: which disk, and the scan that happens inside a row.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A SCAN IS A STATE CHANGE WITHIN THE ROW. NO MODAL, NO OVERLAY, NO     │
 * │  NEW SCREEN, AND THAT IS THE WHOLE INTERACTION.                           │
 * │                                                                          │
 * │  The volume list is the CONTEXT for what is happening; throwing it away   │
 * │  to show a spinner loses that. The row keeps its name, its capacity and   │
 * │  its place in the list, and gains a progress fill and a Cancel.           │
 * │  `docs/tasks.md` P0.4 requires that cancelling "returns to a usable       │
 * │  picker rather than a stuck one" — and a picker you never left is one you │
 * │  cannot get stuck in.                                                     │
 * │                                                                          │
 * │  One `data-state` attribute drives the fill, the disabling and the label  │
 * │  together, so they cannot disagree about whether a scan is running.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE PROGRESS HONESTY SPLIT, WHICH IS THE ONE THING ON THIS SCREEN  │
 * │  THAT MUST NOT BE "IMPROVED".                                             │
 * │                                                                          │
 * │  A VOLUME scan has a denominator before it starts, so its bar is a REAL   │
 * │  FRACTION: `data-state='scanning'`, `--progress` written each tick.       │
 * │  A FOLDER scan has none — how big a folder is IS the walk — so it gets    │
 * │  `data-state='enumerating'`, which has motion and NO FILL.                │
 * │                                                                          │
 * │  A bar at an invented percentage is the one thing this product must never │
 * │  draw (`docs/design.md`). It is the same rule as the visible `hidden      │
 * │  space` residual, one surface over, and the temptation is identical: the  │
 * │  invented version looks better and is a lie about a number.               │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import type { AppState } from '../store.js';
import type { AppActions, Feedback, View } from './contracts.js';
import { IDS } from '../element-ids.js';
import { el, setText } from './dom.js';
import {
  ANNOUNCE,
  ARIA_WRITE_INTERVAL_MS,
  META_WRITE_INTERVAL_MS,
  PICKER_LABELS,
  cancelButtonName,
  formatBytes as defaultFormatBytes,
  progressName,
  scanButtonName,
  scanFraction,
  scanMetaLine,
  shouldWrite,
  usedFraction,
  volumeFreeLabel,
  volumeMetaLine,
  volumeSpokenName,
  type BytesFormatter,
} from '../lib/scan-copy.js';
import { MOCK_CHIP } from '../lib/refusal-copy.js';
import { speakBytes } from '../lib/speech.js';

/** What a volume row is, once. Held so patching never re-queries the DOM. */
interface Row {
  item: HTMLLIElement;
  group: HTMLDivElement;
  name: HTMLSpanElement;
  /** The capacity line, which becomes the live counters while a scan runs. */
  capacity: HTMLSpanElement;
  mock: HTMLSpanElement;
  free: HTMLSpanElement;
  bar: HTMLDivElement;
  used: HTMLDivElement;
  action: HTMLButtonElement;
  /** The last counters written, throttled. `null` before the first write. */
  metaWrittenAt: number | null;
  ariaWrittenAt: number | null;
  state: 'idle' | 'scanning' | 'enumerating';
  /** The state and name the bar's ARIA was last written for. */
  barSemantics: string;
}

/**
 * Set an attribute only when it changed, and remove it for `null`.
 *
 * ⚠️ THE SAME REASONING AS `setText` IN `views/dom.ts`, WHICH IS WHY IT LOOKS
 * REDUNDANT AND IS NOT. `render` runs on every store notification — ten times a
 * second while a scan walks — and `setAttribute` with an identical value still
 * writes the attribute and can invalidate style. Across four rows and six ARIA
 * attributes that is 240 pointless writes a second, on the screen whose entire
 * job is to stay calm while something slow happens. It lives here rather than
 * in `dom.ts` because that file is orchestrator-owned; promoting it is a
 * proposal in the report.
 */
function setAttr(node: Element, name: string, value: string | null): void {
  if (value === null) {
    if (node.hasAttribute(name)) node.removeAttribute(name);
    return;
  }
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

export interface PickerDeps {
  actions: AppActions;
  /**
   * Where the picker speaks from. Optional so the view can be mounted without
   * one — a picker that throws because nothing is listening would be a worse
   * failure than a picker that is briefly silent.
   */
  feedback?: Pick<Feedback, 'announce'>;
  /** See `BytesFormatter` in `lib/scan-copy.ts`. */
  formatBytes?: BytesFormatter;
  /** Injected so the throttles are testable without sleeping. */
  now?: () => number;
}

export function createPickerView(deps: PickerDeps): View {
  const format = deps.formatBytes ?? defaultFormatBytes;
  const now = deps.now ?? (() => Date.now());

  const screen = el(IDS.screenPicker);
  const list = el<HTMLUListElement>(IDS.volumeList);
  const status = el(IDS.pickerStatus);
  const chooseFolder = el<HTMLButtonElement>(IDS.chooseFolder);

  // ⚠️ THE CLASS VOCABULARY IS APPLIED AT RUNTIME BECAUSE `index.html` IS
  // ORCHESTRATOR-OWNED. `components.css` §3 styles `.picker` and `.picker__list`
  // and the markup carries neither, so without this the picker renders unstyled
  // while every rule that would style it sits in the sheet looking correct. The
  // markup change is a proposal in the accompanying report; this is what makes
  // the screen right in the meantime, and it is idempotent.
  screen.classList.add('picker');
  list.classList.add('picker__list');
  chooseFolder.classList.add('btn');

  /**
   * The line under the list.
   *
   * ⚠️ IT IS `role="status"` IN THE MARKUP, WHICH MAKES IT A SECOND LIVE
   * REGION, AND THAT IS WHY NO SCAN COUNTER IS EVER WRITTEN INTO IT. Counters
   * arrive at 10 Hz; a live region fed from them produces continuous speech,
   * which is precisely the failure `docs/accessibility.md` says makes an app
   * unusable rather than accessible. This element gets three rare, stable
   * sentences and nothing else. The counters live on the row, inside a
   * `progressbar`, which is not a live region.
   */
  const setStatus = (text: string): void => setText(status, text);

  /** The foot line for a scan no row owns — a folder walk. */
  const footProgress = document.createElement('p');
  footProgress.className = 'picker__scan';
  footProgress.hidden = true;
  const footSpinner = document.createElement('span');
  footSpinner.className = 'spinner';
  const footMeta = document.createElement('span');
  footMeta.className = 'picker__scan-meta num';
  footProgress.append(footSpinner, footMeta);
  chooseFolder.insertAdjacentElement('afterend', footProgress);

  const rows = new Map<string, Row>();
  /** The volume ids currently rendered, in order. Rebuild only when this moves. */
  let renderedIds = '';

  /**
   * Which row started the scan that is running.
   *
   * ⚠️ IT EXISTS BECAUSE THE ALTERNATIVE PUT "Cancel" ON EVERY ROW. Deriving the
   * button from "is a scan running" is true for the whole screen, so an idle
   * disk's row offered to cancel a different disk's scan — and pressing it
   * would have worked, because the job id is the running one either way. The
   * shell found this on its first dev run and the fix is carried forward.
   *
   * View-local rather than a store field, which is a known limit: a scan that
   * this view did not start — one replayed by `jobs:list` after a reload — is
   * attributable to no row, and is cancelled from the foot control instead. The
   * store proposal that would fix it properly is in the report.
   */
  let scanningVolumeId: string | null = null;
  let announcedScanJobId: string | null = null;
  let footIsCancel = false;
  let footWrittenAt: number | null = null;
  let runningScanJobId: string | null = null;

  /**
   * The foot button's own label, read from the markup once.
   *
   * ⚠️ READ RATHER THAN RE-DECLARED. `index.html` places "Scan a folder…" and
   * this view may not edit that file, so hard-coding the string here would make
   * a copy edit in the markup silently ineffective — the first time the button
   * flipped back from Cancel it would restore a label nobody had written.
   */
  const chooseFolderLabel = chooseFolder.textContent ?? '';

  chooseFolder.addEventListener('click', () => {
    // The foot control is the Cancel for a scan no row owns. Same button,
    // because the control that started a walk is the one a user looks at to
    // stop it.
    if (footIsCancel) {
      const jobId = runningScanJobId;
      if (jobId !== null) deps.actions.cancelJob(jobId);
      return;
    }
    deps.actions.chooseFolder();
  });

  return {
    render(state: Readonly<AppState>): void {
      // ⚠️ ONLY THIS SCREEN'S VISIBILITY. `#screen-result` belongs to the chart
      // view; a picker that hid it would be two views disagreeing about which
      // screen is up, decided by mount order.
      screen.hidden = state.screen !== 'picker';

      const running = state.jobs.find((job) => job.kind === 'scan' && job.state === 'running');
      runningScanJobId = running?.jobId ?? null;
      if (running === undefined) scanningVolumeId = null;

      // ⚠️ A HIDDEN PICKER DOES NO DOM WORK, AND THE CASE THAT EARNS THIS IS ⌘R.
      // A rescan started from the result screen pushes counters at 10 Hz while
      // this screen is off, and without this the rows, the bar and six ARIA
      // attributes per row would be patched ten times a second for a list
      // nobody is looking at. The two lines above still run, because they are
      // what the click handlers read; everything below is derived from `state`,
      // so the notification that brings the picker back re-renders it whole.
      if (screen.hidden) return;

      syncRows(state);
      patchRows(state, running !== undefined);
      patchFoot(state, running !== undefined);
      patchStatus(state);
      announceStart(state);
    },
  };

  // --- Structure --------------------------------------------------------------

  /**
   * Rebuild the list only when the SET of volumes changes.
   *
   * ⚠️ A REBUILD MID-SCAN WOULD REPLACE THE BUTTON UNDER THE POINTER, ten times
   * a second, at the exact moment the user is reaching for Cancel. So the
   * structure is keyed on volume id and everything else is patched in place —
   * and even when the set does change, surviving rows are the SAME elements
   * moved rather than new ones, so the pointer keeps its target.
   */
  function syncRows(state: Readonly<AppState>): void {
    const ids = state.volumes.map((volume) => volume.volumeId).join('|');
    if (ids === renderedIds) return;
    renderedIds = ids;

    const seen = new Set<string>();
    const items = state.volumes.map((volume) => {
      seen.add(volume.volumeId);
      const existing = rows.get(volume.volumeId);
      if (existing !== undefined) return existing.item;
      const created = buildRow(volume.volumeId);
      rows.set(volume.volumeId, created);
      return created.item;
    });
    for (const [id, row] of rows) {
      if (seen.has(id)) continue;
      row.item.remove();
      rows.delete(id);
    }
    list.replaceChildren(...items);
  }

  function buildRow(volumeId: string): Row {
    // ⚠️ THE `<li>` STAYS A LIST ITEM AND THE GROUP GOES INSIDE IT. `index.html`
    // uses a real `<ul>` so VoiceOver announces "list, N items" before a user
    // steps through the disks; putting `role="group"` on the `<li>` itself
    // would take the `listitem` role away and cost exactly that. Two elements
    // buys both: the list keeps its count, and the row is a named group.
    const item = document.createElement('li');

    const group = document.createElement('div');
    group.className = 'volume-row';
    group.dataset['volumeId'] = volumeId;
    group.dataset['state'] = 'idle';
    group.setAttribute('role', 'group');

    const body = document.createElement('div');
    body.className = 'volume-row__body';

    const name = document.createElement('span');
    name.className = 'volume-row__name';

    const meta = document.createElement('span');
    meta.className = 'volume-row__meta';

    const capacity = document.createElement('span');
    capacity.className = 'volume-row__capacity num';

    const mock = document.createElement('span');
    mock.className = 'chip volume-row__mock';
    mock.textContent = MOCK_CHIP;
    mock.hidden = true;

    const free = document.createElement('span');
    free.className = 'volume-row__free num';

    meta.append(capacity, mock, free);

    const bar = document.createElement('div');
    bar.className = 'volume-row__bar';
    const used = document.createElement('div');
    used.className = 'volume-row__used';
    bar.append(used);

    body.append(name, meta, bar);

    const actionCell = document.createElement('div');
    actionCell.className = 'volume-row__action';
    const action = document.createElement('button');
    action.type = 'button';
    // ⚠️ EVERY ROW'S BUTTON IS PRIMARY, AND IT IS THE ONE DOCUMENTED EXCEPTION
    // TO "at most one accent fill per view" (`docs/design.md`). The volumes are
    // PEERS: quieting three to promote one would assert a recommendation the
    // app has no basis for, because it does not know which disk you meant.
    action.className = 'btn btn--primary';
    actionCell.append(action);

    group.append(body, actionCell);
    item.append(group);

    action.addEventListener('click', () => {
      if (runningScanJobId !== null) {
        // Only the row that started it can stop it. The other rows are disabled
        // while a scan runs, so this is belt and braces for a click landing
        // between a push and a re-render.
        if (scanningVolumeId === volumeId) deps.actions.cancelJob(runningScanJobId);
        return;
      }
      scanningVolumeId = volumeId;
      deps.actions.startScan(volumeId);
    });

    return {
      item,
      group,
      name,
      capacity,
      mock,
      free,
      bar,
      used,
      action,
      metaWrittenAt: null,
      ariaWrittenAt: null,
      state: 'idle',
      barSemantics: '',
    };
  }

  // --- State ------------------------------------------------------------------

  function patchRows(state: Readonly<AppState>, scanning: boolean): void {
    const mocked = state.volumes.some((volume) => volume.mockReason !== undefined);
    const at = now();

    for (const volume of state.volumes) {
      const row = rows.get(volume.volumeId);
      if (row === undefined) continue;

      setText(row.name, volume.name);
      // ⚠️ THE GROUP'S NAME CARRIES THE WHOLE ROW, IN THE SPOKEN VOICE. The
      // visible column keeps its three separate parts — the name large, the
      // capacity quiet, the free figure in accent ink — because an eye reads a
      // layout. An ear gets one string, so it has to be the whole answer:
      // `docs/accessibility.md`'s script asks for "the disk's name, its size and
      // what is free, as words rather than as 'gee bee'", and the name alone was
      // one of those three.
      setAttr(row.group, 'aria-label', volumeSpokenName(volume, speakBytes));
      // ⚠️ EVERY ROW WEARS THE NOTICE, NOT ONLY THE ROWS THAT CARRY A REASON.
      // The mock state is a property of the BUILD, not of one disk: a screen
      // where three rows are labelled invented and a fourth is not reads as
      // "that fourth one is real", which is the exact misreading the notice
      // exists to prevent.
      row.mock.hidden = !mocked;

      const isScanningRow = scanning && volume.volumeId === scanningVolumeId;
      const counters = isScanningRow ? state.progress : null;

      if (counters === null) {
        setRowState(row, 'idle');
        setText(row.capacity, volumeMetaLine(volume, format));
        setText(row.free, volumeFreeLabel(volume, format));
        row.used.style.width = `${(usedFraction(volume) * 100).toFixed(2)}%`;
        row.metaWrittenAt = null;
        row.ariaWrittenAt = null;
      } else {
        const fraction = scanFraction(counters);
        setRowState(row, fraction === null ? 'enumerating' : 'scanning');
        // The capacity and the free number are the volume's, and the question on
        // screen is now about the walk. The free number goes quiet rather than
        // sitting there looking live.
        setText(row.free, '');

        if (shouldWrite(row.metaWrittenAt, at, META_WRITE_INTERVAL_MS)) {
          row.metaWrittenAt = at;
          setText(row.capacity, scanMetaLine(counters, format));
          if (fraction !== null) {
            row.group.style.setProperty('--progress', fraction.toFixed(4));
          }
        }
        if (shouldWrite(row.ariaWrittenAt, at, ARIA_WRITE_INTERVAL_MS)) {
          row.ariaWrittenAt = at;
          if (fraction === null) {
            setAttr(row.bar, 'aria-valuenow', null);
          } else {
            setAttr(row.bar, 'aria-valuenow', Math.round(fraction * 100).toString());
          }
        }
      }

      // ⚠️ THE BAR'S SEMANTICS ARE REWRITTEN ONLY WHEN THE STATE OR THE NAME
      // CHANGES, never per tick. `aria-valuenow` moves on its own throttle
      // above; the ROLE does not move at all while a scan runs.
      updateBarSemantics(row, volume.name);

      // Every other row's button is DISABLED, not relabelled: the first shell
      // run showed "Cancel" on every row while one disk scanned, so an idle
      // disk offered to cancel a different disk's scan.
      row.action.disabled = scanning && !isScanningRow;
      setText(row.action, isScanningRow ? PICKER_LABELS.cancel : PICKER_LABELS.scan);
      setAttr(
        row.action,
        'aria-label',
        isScanningRow ? cancelButtonName(volume.name) : scanButtonName(volume.name),
      );
    }
  }

  function setRowState(row: Row, state: Row['state']): void {
    if (row.state === state) return;
    row.state = state;
    row.group.dataset['state'] = state;
    // ⚠️ THE CUSTOM PROPERTY IS REMOVED, NOT SET TO ZERO. `components.css` reads
    // `var(--progress, 0)`, so removing it restores the sheet's own default —
    // whereas a stale value left behind would paint the NEXT scan's bar at the
    // last one's percentage for one frame.
    if (state !== 'scanning') row.group.style.removeProperty('--progress');
  }

  /**
   * The bar is TWO DIFFERENT THINGS depending on the row's state, and the
   * accessibility tree has to say which.
   *
   * Idle it is a MEASURE — used against capacity, a settled fact already stated
   * in words on the meta line, so it is hidden rather than announced twice.
   * Scanning it is a PROGRESSBAR: a real `aria-valuenow` when there is an honest
   * fraction, and `aria-busy` with no value when there is not. A `progressbar`
   * with an invented `aria-valuenow` is the same lie as a painted fill, told to
   * the one user who cannot see that the bar is moving.
   */
  function updateBarSemantics(row: Row, volumeName: string): void {
    const wanted = `${row.state}:${volumeName}`;
    if (row.barSemantics === wanted) return;
    row.barSemantics = wanted;

    if (row.state === 'idle') {
      setAttr(row.bar, 'role', null);
      setAttr(row.bar, 'aria-label', null);
      setAttr(row.bar, 'aria-valuenow', null);
      setAttr(row.bar, 'aria-valuemin', null);
      setAttr(row.bar, 'aria-valuemax', null);
      setAttr(row.bar, 'aria-busy', null);
      setAttr(row.bar, 'aria-hidden', 'true');
      return;
    }
    setAttr(row.bar, 'aria-hidden', null);
    setAttr(row.bar, 'role', 'progressbar');
    setAttr(row.bar, 'aria-label', progressName(volumeName));
    if (row.state === 'enumerating') {
      setAttr(row.bar, 'aria-busy', 'true');
      setAttr(row.bar, 'aria-valuenow', null);
      setAttr(row.bar, 'aria-valuemin', null);
      setAttr(row.bar, 'aria-valuemax', null);
      return;
    }
    setAttr(row.bar, 'aria-busy', null);
    setAttr(row.bar, 'aria-valuemin', '0');
    setAttr(row.bar, 'aria-valuemax', '100');
  }

  // --- The foot ---------------------------------------------------------------

  /**
   * A scan no row owns — a folder walk, or one replayed after a reload.
   *
   * ⚠️ WITHOUT THIS THE PICKER IS THE STUCK ONE P0.4 FORBIDS. Every row's button
   * is disabled while a scan runs, so a folder scan — which has no row — would
   * leave the screen with no control that can stop it. The button that started
   * the walk becomes the one that stops it.
   */
  function patchFoot(state: Readonly<AppState>, scanning: boolean): void {
    const unowned = scanning && scanningVolumeId === null;
    footIsCancel = unowned;
    setText(chooseFolder, unowned ? PICKER_LABELS.cancelScan : chooseFolderLabel);

    const counters = unowned ? state.progress : null;
    footProgress.hidden = counters === null;
    if (counters === null) {
      footWrittenAt = null;
      return;
    }
    const at = now();
    if (!shouldWrite(footWrittenAt, at, META_WRITE_INTERVAL_MS)) return;
    footWrittenAt = at;
    setText(footMeta, scanMetaLine(counters, format));
  }

  function patchStatus(state: Readonly<AppState>): void {
    if (!state.volumesLoaded) {
      setStatus(PICKER_LABELS.looking);
      return;
    }
    // ⚠️ A REFUSAL DOES NOT GO HERE ANY MORE. The shell put it in this line;
    // `views/refusal.ts` now renders it in full — headline, meaning, what to do
    // and the raw text behind a disclosure — and a truncated copy of it here
    // would be the same condition stated twice, in two voices, one of which is
    // spoken by a live region.
    setStatus(state.volumes.length === 0 ? PICKER_LABELS.noDisks : '');
  }

  function announceStart(state: Readonly<AppState>): void {
    const jobId = state.activeScanJobId;
    if (jobId === null) {
      announcedScanJobId = null;
      return;
    }
    if (jobId === announcedScanJobId) return;
    announcedScanJobId = jobId;
    const volume =
      scanningVolumeId === null
        ? undefined
        : state.volumes.find((candidate) => candidate.volumeId === scanningVolumeId);
    deps.feedback?.announce(ANNOUNCE.scanStarted(volume?.name ?? null));
  }
}

