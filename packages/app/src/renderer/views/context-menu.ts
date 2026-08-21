/**
 * views/context-menu.ts — the right-click menu, on the chart and on the
 * inspector's rows.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ EXACTLY FIVE ITEMS, AND THE FIRST ONE IS DISABLED ON PURPOSE.        │
 * │                                                                          │
 * │  Expand smaller objects · Preview · Show in Finder · Open in Terminal ·  │
 * │  Move to Collector.                                                      │
 * │                                                                          │
 * │  `Expand smaller objects` re-roots INTO the fold, which is a design that │
 * │  has not been built. It ships disabled, with a visible reason, rather    │
 * │  than being left out — a menu that gains an item later is a menu whose   │
 * │  shape somebody has already learned, and rearranging it costs more than  │
 * │  showing one thing that is not ready. It is emphatically NOT faked: an   │
 * │  item that looked live and quietly did nothing is the dead control this  │
 * │  whole codebase keeps refusing to ship.                                  │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A DISABLED ITEM IS `aria-disabled`, NOT `disabled`, AND IT STAYS     │
 * │  FOCUSABLE.                                                              │
 * │                                                                          │
 * │  The `disabled` attribute takes a control out of the keyboard order      │
 * │  entirely, so a screen-reader user would never meet the item and would   │
 * │  never hear the reason it carries. `docs/design.md` is explicit that a   │
 * │  refusal must say why rather than being greyed out silently — and a      │
 * │  greyed item nobody can reach is the silent version. The inspector's     │
 * │  overflow row already uses exactly this shape: "Focusable, so a keyboard │
 * │  user meets it; disabled, so Return does nothing."                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ PORTALLED AND `position: fixed`, for the two reasons `views/confirm.ts`'s
 * header sets out: `body` is a CSS grid, so a naked append becomes a grid item
 * that moves the window; and `.chart-well` sets `isolation: isolate`, so an
 * element inside it cannot rise above a root-level layer however large its
 * z-index. `--z-menu` is the ladder's slot for "a menu at the pointer,
 * portalled to the root".
 *
 * ⚠️ AND THE GREYING IS ADVISORY. Whatever this menu decides about `Move to
 * Collector`, main re-checks authoritatively — `collector.add` refuses a mock
 * scan, `guardPath` refuses a protected path, and the re-stat refuses an
 * immutable one. A menu is a hint about what is likely to work; it is never the
 * thing that makes a deletion safe.
 */

import type { AppState } from '../store.js';
import type { AppActions, View } from './contracts.js';
import { MENU_EXPAND_NOTE, MENU_LABELS, MENU_NAME, MENU_SHORTCUTS } from '../lib/collector-copy.js';

/** One tile, in the shape the store hands it over. */
type Cell = NonNullable<AppState['treemap']>['cells'][number];

/**
 * The two fields `subjectForArc` decides from.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ A STRUCTURAL SLICE OF A CELL RATHER THAN THE WHOLE CELL, AND THE      │
 * │  NARROWNESS IS THE POINT RATHER THAN A CONVENIENCE.                      │
 * │                                                                          │
 * │  This function decides ONE thing — whether the subject stands for a node │
 * │  that can be acted on — and it decides it from `nodeId` and `kind` and   │
 * │  nothing else. Asking for a whole tile would let a caller believe the    │
 * │  geometry mattered, and it would tie the menu to the map's exact shape   │
 * │  for two numbers it can read from any of them.                          │
 * │                                                                          │
 * │  It is also what lets the sunburst's `main.ts` call sites keep compiling │
 * │  for the one commit between this file losing the arc type and `main.ts`  │
 * │  gaining `cellForNode` — an arc satisfies these two fields exactly as a  │
 * │  tile does, which is the whole reason the guard was written on the two   │
 * │  fields in the first place.                                             │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
type MenuTarget = Pick<Cell, 'nodeId' | 'kind'>;

/** What the menu can be asked to do. */
export type MenuAction = 'expand-smaller' | 'preview' | 'reveal' | 'terminal' | 'collect';

/** One row of the menu, as decided rather than as drawn. */
export interface MenuItem {
  readonly action: MenuAction;
  readonly label: string;
  readonly enabled: boolean;
  /** The keyboard chord, where the platform already has one. */
  readonly shortcut?: string;
  /** Why it cannot be chosen. Shown, never merely implied by the greying. */
  readonly note?: string;
}

/** What the menu was opened on. */
export interface MenuSubject {
  /** `-1` when the tile under the pointer stands for no node — a fold, or hidden space. */
  readonly nodeId: number;
  /** False for a mock scan, whose paths are fiction and may never reach the OS. */
  readonly isReal: boolean;
}

/**
 * The five items, decided for one subject.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ `nodeId === -1` DISABLES EVERYTHING THAT TOUCHES A FILE, AND THAT IS │
 * │  THE SAME GUARD `shared/ipc.ts` SPENDS A BOX ON.                         │
 * │                                                                          │
 * │  The engine gives a `smaller objects` fold the PARENT's node id, and the │
 * │  wire rewrites it to `-1` precisely so a forgotten `kind` check cannot   │
 * │  turn "the small files in here" into "this whole folder". A menu opened  │
 * │  on the fold with a live `Move to Collector` would stage the entire      │
 * │  parent directory for deletion. So the sentinel is checked here, once,   │
 * │  and every file-touching item is off when it is present.                 │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function menuItemsFor(subject: MenuSubject): MenuItem[] {
  // A real node of a real scan is the only thing any of these can act on.
  const actionable = subject.nodeId >= 0 && subject.isReal;
  return [
    {
      action: 'expand-smaller',
      label: MENU_LABELS.expandSmaller,
      enabled: false,
      note: MENU_EXPAND_NOTE,
    },
    {
      action: 'preview',
      label: MENU_LABELS.preview,
      enabled: actionable,
      shortcut: MENU_SHORTCUTS.preview,
    },
    { action: 'reveal', label: MENU_LABELS.reveal, enabled: actionable },
    { action: 'terminal', label: MENU_LABELS.terminal, enabled: actionable },
    {
      action: 'collect',
      label: MENU_LABELS.collect,
      enabled: actionable,
      shortcut: MENU_SHORTCUTS.collect,
    },
  ];
}

/**
 * Work out what a tile is, for the menu.
 *
 * Pure and exported so the fold rule above is asserted directly rather than
 * through a DOM the suite does not have. The NAME is the sunburst's and is kept
 * on purpose: it is imported by `main.ts`, which is orchestrator-owned.
 */
export function subjectForArc(target: MenuTarget | undefined, isReal: boolean): MenuSubject {
  if (target === undefined) return { nodeId: -1, isReal };
  // ⚠️ `kind` IS CHECKED AS WELL AS `nodeId`, BELT AND BRACES, because the two
  // encode the same fact and only one of them is enforced by main.
  if (target.kind !== 'node') return { nodeId: -1, isReal };
  return { nodeId: target.nodeId, isReal };
}

/** Keep the menu on screen when it is opened near an edge. */
export function clampToViewport(
  x: number,
  y: number,
  menu: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 8,
): { x: number; y: number } {
  // ⚠️ FLIPPED RATHER THAN SLID WHERE THERE IS ROOM. A menu opened near the
  // right edge and merely slid left would sit UNDER the pointer, so the first
  // thing the user sees is the menu covering the thing they right-clicked.
  const fitsRight = x + menu.width + margin <= viewport.width;
  const fitsBelow = y + menu.height + margin <= viewport.height;
  const left = fitsRight ? x : Math.max(margin, x - menu.width);
  const top = fitsBelow ? y : Math.max(margin, y - menu.height);
  return {
    x: Math.min(left, Math.max(margin, viewport.width - menu.width - margin)),
    y: Math.min(top, Math.max(margin, viewport.height - menu.height - margin)),
  };
}

/**
 * Where a KEYBOARD-opened menu goes.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ AT THE FOCUSED ROW, NOT AT THE POINTER, AND THE DIFFERENCE IS THE     │
 * │  WHOLE POINT OF THE KEYBOARD OPENER.                                     │
 * │                                                                          │
 * │  The two cursors regularly disagree (`docs/accessibility.md`): a          │
 * │  keyboard user's row is one thing and the mouse rests somewhere else      │
 * │  entirely. A Shift+F10 that opened at the last pointer position would put │
 * │  the menu over a tile the user is not on, describing a subject they did   │
 * │  not choose — and for a sighted keyboard user, somewhere off screen.      │
 * │                                                                          │
 * │  The bottom-left corner is the platform's spelling for a menu belonging   │
 * │  to a control: it hangs off the row rather than covering it. `openAt`     │
 * │  still clamps and flips, so a row near the bottom edge is handled by the  │
 * │  code that already handles a right-click near the bottom edge.            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Pure, and exported, so the rule is asserted without a layout engine.
 */
export function anchorPoint(rect: { left: number; bottom: number }): { x: number; y: number } {
  return { x: rect.left, y: rect.bottom };
}

export interface ContextMenuHandle extends View {
  /** Open at a point in viewport coordinates. The pointer route. */
  openAt(x: number, y: number, subject: MenuSubject): void;
  /**
   * Open against an element. The KEYBOARD route — Shift+F10 and the Context
   * Menu key, resolved by `lib/keymap.ts` to `context-menu`.
   */
  openForElement(anchor: Element, subject: MenuSubject): void;
  close(): void;
  isOpen(): boolean;
}

export interface ContextMenuDeps {
  actions: AppActions;
  /** Open the preview panel. `views/preview.ts` provides it. */
  onPreview: (nodeId: number) => void;
}

export function createContextMenu(deps: ContextMenuDeps): ContextMenuHandle {
  let open = false;
  let subject: MenuSubject = { nodeId: -1, isReal: false };
  let focused = 0;
  let restoreTo: HTMLElement | null = null;

  const root = document.createElement('div');
  root.className = 'menu';
  root.setAttribute('role', 'menu');
  // ⚠️ A NAME, BECAUSE `role="menu"` ALONE IS ANNOUNCED AS "menu". This was a
  // recorded open item in `docs/accessibility.md`: the menu is the surface a
  // user has just deliberately opened, and it was the one surface that could not
  // say what it was. The name is fixed rather than built from the subject — the
  // items already name the subject's actions, and a menu renamed per node would
  // make the same gesture announce differently every time.
  root.setAttribute('aria-label', MENU_NAME);
  root.style.position = 'fixed';
  root.style.zIndex = 'var(--z-menu, 40)';
  root.hidden = true;
  // Focus lives on the container and roves by `aria-activedescendant`, the same
  // model the inspector's tree uses — the alternative puts five tab stops in
  // the order for a menu that is only up for a moment.
  root.tabIndex = -1;

  const rows: HTMLElement[] = [];
  let items: MenuItem[] = [];

  for (let i = 0; i < 5; i += 1) {
    const row = document.createElement('div');
    row.className = 'menu__item';
    row.setAttribute('role', 'menuitem');
    // Generated ids, in the namespace convention `element-ids.ts` reserves for
    // runtime-created elements — the contract polices markup-placed ids, and
    // these are not among them.
    row.id = `menu-item-${i}`;

    const label = document.createElement('span');
    label.className = 'menu__label';
    const shortcut = document.createElement('span');
    shortcut.className = 'menu__shortcut';
    const note = document.createElement('span');
    note.className = 'menu__note';
    row.append(label, shortcut, note);

    row.addEventListener('click', () => activate(i));
    // ⚠️ `mousedown` IS SWALLOWED so the click that chooses an item does not
    // also reach the chart underneath and move the hover cursor mid-choice.
    row.addEventListener('mousedown', (event: MouseEvent) => event.preventDefault());
    row.addEventListener('mousemove', () => {
      focused = i;
      paintFocus();
    });

    rows.push(row);
    root.append(row);
  }

  root.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!open) return;
    switch (event.key) {
      case 'Escape':
        // ⚠️ THE MENU SWALLOWS ESCAPE BEFORE ANYTHING ELSE SEES IT.
        // `lib/keymap.ts` resolves Escape against `{screen, previewOpen,
        // atRoot}` and knows nothing about a menu, so without this the chart
        // would go up a level while a menu was open — which is not "undo the
        // most recent thing that put me here", the rule
        // `docs/accessibility.md` states. Extending the map's context is
        // proposed in this agent's report.
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      case 'ArrowDown':
        event.preventDefault();
        move(1);
        return;
      case 'ArrowUp':
        event.preventDefault();
        move(-1);
        return;
      case 'Home':
        event.preventDefault();
        focused = 0;
        paintFocus();
        return;
      case 'End':
        event.preventDefault();
        focused = rows.length - 1;
        paintFocus();
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        activate(focused);
        return;
      default:
        return;
    }
  });

  // Losing focus closes it. A menu left open behind a click elsewhere is a
  // menu the next keystroke goes to.
  root.addEventListener('focusout', (event: FocusEvent) => {
    if (!open) return;
    const next = event.relatedTarget;
    if (next instanceof Node && root.contains(next)) return;
    close();
  });

  document.body.append(root);

  function move(delta: number): void {
    // ⚠️ WRAPS, UNLIKE THE INSPECTOR'S TREE, and the difference is real rather
    // than an inconsistency: a menu is a short closed ring the user is choosing
    // from, and every platform menu wraps. A tree is a position in a structure,
    // where wrapping reads as a lost cursor.
    const count = rows.length;
    focused = ((focused + delta) % count + count) % count;
    paintFocus();
  }

  function paintFocus(): void {
    const row = rows[focused];
    if (row !== undefined) root.setAttribute('aria-activedescendant', row.id);
    for (let i = 0; i < rows.length; i += 1) {
      rows[i]?.classList.toggle('menu__item--focused', i === focused);
    }
  }

  function activate(index: number): void {
    const item = items[index];
    if (item === undefined) return;
    // ⚠️ A DISABLED ITEM IS REACHABLE AND INERT. It can be focused and read —
    // that is the whole reason it is `aria-disabled` rather than `disabled` —
    // and choosing it does nothing at all.
    if (!item.enabled) return;

    const nodeId = subject.nodeId;
    close();
    switch (item.action) {
      case 'expand-smaller':
        // Unreachable while `enabled` is false, and left as an explicit no-op
        // rather than omitted so that enabling the item is a one-line change
        // beside the decision that enables it.
        return;
      case 'preview':
        deps.onPreview(nodeId);
        return;
      case 'reveal':
        deps.actions.revealInFinder(nodeId);
        return;
      case 'terminal':
        deps.actions.openInTerminal(nodeId);
        return;
      case 'collect':
        deps.actions.collect([nodeId]);
        return;
    }
  }

  function close(): void {
    if (!open) return;
    open = false;
    root.hidden = true;
    restoreTo?.focus();
    restoreTo = null;
  }

  return {
    render(): void {
      // Nothing. Like the confirm sheet, the menu is driven by open/close: one
      // derived from the store would re-open itself on the next notification.
    },

    openAt,

    // The keyboard route. It measures the row and then goes through exactly the
    // same open path as a right-click — one placement, one clamp, one focus
    // rule, so the two routes cannot drift into behaving differently.
    openForElement(anchor: Element, next: MenuSubject): void {
      const at = anchorPoint(anchor.getBoundingClientRect());
      openAt(at.x, at.y, next);
    },

    close,
    isOpen: () => open,
  };

  function openAt(x: number, y: number, next: MenuSubject): void {
    subject = next;
    items = menuItemsFor(next);

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const item = items[i];
      if (row === undefined || item === undefined) continue;
      const [label, shortcut, note] = row.children;
      if (label !== undefined) label.textContent = item.label;
      if (shortcut !== undefined) shortcut.textContent = item.shortcut ?? '';
      if (note !== undefined) note.textContent = item.note ?? '';
      row.setAttribute('aria-disabled', item.enabled ? 'false' : 'true');
      // The reason travels in the accessible name, so it is heard rather than
      // only seen.
      row.setAttribute(
        'aria-label',
        item.note === undefined ? item.label : `${item.label}. ${item.note}`,
      );
    }

    restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    open = true;
    root.hidden = false;

    // Measured after it is visible: a hidden element has no box, so clamping
    // against a zero-sized menu would put every menu in the top-left corner.
    const box = root.getBoundingClientRect();
    const at = clampToViewport(
      x,
      y,
      { width: box.width, height: box.height },
      { width: window.innerWidth, height: window.innerHeight },
    );
    root.style.left = `${at.x}px`;
    root.style.top = `${at.y}px`;

    // ⚠️ THE FIRST ENABLED ITEM, NOT THE FIRST ITEM. The first is disabled,
    // and opening a menu with the cursor parked on something inert makes the
    // menu feel broken before the user has pressed anything.
    const firstEnabled = items.findIndex((item) => item.enabled);
    focused = firstEnabled === -1 ? 0 : firstEnabled;
    paintFocus();
    root.focus();
  }
}
