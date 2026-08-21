/**
 * renderer-keymap.test.ts — the frozen keyboard map, asserted key by key.
 *
 * `docs/accessibility.md` settles the table and `docs/tasks.md` P1.3 makes it a
 * shipping criterion: "every action reachable by mouse is reachable by
 * keyboard, per the documented map". The map is data here precisely so that
 * criterion is checkable without a screen reader, a window, or a person
 * remembering to try ⌘⌫.
 *
 * Three things this file is really guarding:
 *
 *   1. The FULL table — every row of the document, including the ones nobody
 *      presses during development (⌘, and ⌘O).
 *   2. MODIFIERS — ⌘↑ must not fall through to the bare-↑ branch, and ⌃ / ⌥
 *      chords must be left alone rather than swallowed, except for the one
 *      shifted chord and the one ⌥ chord this map claims by name.
 *   3. THE ORDERED ESCAPE — one key, EIGHT meanings, resolved by state.
 *   4. THE TWO CONTEXTS — the same four arrows walk the LIST with the tree
 *      focused and move the MAP's cursor without it, and the bare keys the
 *      treemap added stand down inside a form field.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE ESCAPE CHAIN IS STATED HERE IN ONE TABLE, AND THAT IS WHAT THE    │
 * │  PHASE 4 KEYMAP CHANGE BOUGHT.                                           │
 * │                                                                          │
 * │  Until now the chain lived in two places at once: `mapKey` knew about the │
 * │  preview and the chart's ladder, and the context menu, the confirm sheet  │
 * │  and the settings sheet each swallowed their own Escape in their own      │
 * │  keydown handler. Both halves were correct and NEITHER could be reviewed  │
 * │  against `docs/accessibility.md`, because no file contained the order.    │
 * │  The modal surfaces still swallow — that is defence in depth and it stays │
 * │  — but the map is no longer ignorant of them, so the whole chain is one   │
 * │  data assertion below.                                                    │
 * └───────────────────────────────────────────────────────────────────────────┘
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  escapeMeans,
  isFormField,
  mapKey,
  mapKeyInNativeControl,
  type KeyAction,
  type KeyContext,
} from '../src/renderer/lib/keymap.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The ordinary case: the result screen, nothing open, somewhere below the root. */
const RESULT: KeyContext = { screen: 'result', previewOpen: false, atRoot: false };
const PICKER: KeyContext = { screen: 'picker', previewOpen: false, atRoot: false };
/**
 * The document handler's context: the same result screen, with the tree having
 * declined the key. Only `main.ts` ever says this, and only it can know it —
 * the tree's own handler runs first and `preventDefault`s what it claims.
 */
const CHART: KeyContext = { ...RESULT, treeHasFocus: false };
/** Typing in the ⌘F filter field. */
const TYPING: KeyContext = { ...RESULT, inFormField: true };

describe('the keyboard map — the documented table', () => {
  const table: ReadonlyArray<readonly [string, Parameters<typeof mapKey>[0], KeyAction]> = [
    ['up moves between siblings', { key: 'ArrowUp' }, 'focus-prev'],
    ['down moves between siblings', { key: 'ArrowDown' }, 'focus-next'],
    ['right descends into a child', { key: 'ArrowRight' }, 'descend'],
    ['left ascends to the parent', { key: 'ArrowLeft' }, 'ascend'],
    ['Return re-roots', { key: 'Enter' }, 'reroot'],
    ['Space previews', { key: ' ' }, 'preview'],
    ['⌘[ goes back', { key: '[', metaKey: true }, 'history-back'],
    ['⌘] goes forward', { key: ']', metaKey: true }, 'history-forward'],
    ['⌘↑ is the enclosing folder', { key: 'ArrowUp', metaKey: true }, 'enclosing-folder'],
    // ⚠️ THE TWIN OF ⌘↑ AND NOT OF ↓. Both ⌘-arrows move the map's ROOT; the
    // bare arrows move a cursor. "The largest child" rather than "the
    // highlighted one" is what makes it a disk-space gesture: it is the same
    // move as clicking the biggest tile, without having to find it.
    ['⌘↓ descends into the largest child', { key: 'ArrowDown', metaKey: true }, 'descend-largest'],
    ['⌫ stages into the collector', { key: 'Backspace' }, 'collect'],
    // ⌘⌫ is kept as an ALIAS rather than moved: it is the platform's "move to
    // trash" chord and the tree has answered to it since Phase 2.
    ['⌘⌫ stages too, the platform chord', { key: 'Backspace', metaKey: true }, 'collect'],
    ['⌥⌫ takes it back out of the bin', { key: 'Backspace', altKey: true }, 'uncollect'],
    ['1 colours by size', { key: '1' }, 'colour-size'],
    ['2 colours by kind', { key: '2' }, 'colour-kind'],
    ['⌘F goes to the filter field', { key: 'f', metaKey: true }, 'focus-filter'],
    ['⌘R rescans', { key: 'r', metaKey: true }, 'rescan'],
    ['⌘O scans a folder', { key: 'o', metaKey: true }, 'scan-folder'],
    ['⌘, opens settings', { key: ',', metaKey: true }, 'settings'],
    // ⚠️ THE TWO ROWS THAT CLOSE THE CORRECTED CLAIM IN
    // `docs/accessibility.md`. `Show in Finder` and `Open in Terminal` lived
    // only on the right-click menu, because nothing bound a key to opening it
    // — so "every navigation the chart offers is available there" was false for
    // two actions. Both spellings are bound, because the document names both and
    // a laptop keyboard has only the first.
    ['Shift+F10 opens the context menu', { key: 'F10', shiftKey: true }, 'context-menu'],
    ['the Context Menu key opens it too', { key: 'ContextMenu' }, 'context-menu'],
  ];

  for (const [what, chord, action] of table) {
    it(what, () => {
      expect(mapKey(chord, RESULT)).toBe(action);
    });
  }

  /** The four arrows again, with the tree standing down. Rows, like the rest. */
  const chartTable: ReadonlyArray<readonly [string, Parameters<typeof mapKey>[0], KeyAction]> = [
    ['↑ moves the map cursor up', { key: 'ArrowUp' }, 'nav-up'],
    ['↓ moves the map cursor down', { key: 'ArrowDown' }, 'nav-down'],
    ['← moves the map cursor left', { key: 'ArrowLeft' }, 'nav-left'],
    ['→ moves the map cursor right', { key: 'ArrowRight' }, 'nav-right'],
  ];

  for (const [what, chord, action] of chartTable) {
    it(what, () => {
      expect(mapKey(chord, CHART)).toBe(action);
    });
  }

  it('covers every action the union declares except the eight Escape resolves to', () => {
    // ⚠️ THE COVERAGE ASSERTION, AND IT IS THE POINT OF THE TABLE ABOVE. Adding
    // a key to `docs/accessibility.md` and the union without a row here is
    // exactly the kind of gap that ships: the code compiles, the app works for
    // everyone using a mouse, and one keystroke silently does nothing.
    const reached = new Set<KeyAction>([
      ...table.map(([, , action]) => action),
      ...chartTable.map(([, , action]) => action),
    ]);
    for (const action of [
      'close-menu',
      'close-sheet',
      'close-settings',
      'close-preview',
      'clear-filter',
      'clear-selection',
      'up',
      'to-picker',
    ] as const) {
      reached.add(action);
    }

    const declared: readonly KeyAction[] = [
      'focus-prev',
      'focus-next',
      'descend',
      'ascend',
      'nav-up',
      'nav-down',
      'nav-left',
      'nav-right',
      'reroot',
      'descend-largest',
      'preview',
      'close-menu',
      'close-sheet',
      'close-settings',
      'close-preview',
      'clear-filter',
      'clear-selection',
      'up',
      'to-picker',
      'history-back',
      'history-forward',
      'enclosing-folder',
      'collect',
      'uncollect',
      'colour-size',
      'colour-kind',
      'focus-filter',
      'context-menu',
      'rescan',
      'scan-folder',
      'settings',
    ];
    for (const action of declared) expect(reached).toContain(action);
  });

  it('answers null for a key that is not in the map', () => {
    // The caller keys `preventDefault` off this, so an unmapped key MUST be
    // distinguishable — a handler that swallowed everything would eat ⌘Q.
    expect(mapKey({ key: 'a' }, RESULT)).toBeNull();
    expect(mapKey({ key: 'Tab' }, RESULT)).toBeNull();
    expect(mapKey({ key: 'F5' }, RESULT)).toBeNull();
    expect(mapKey({ key: 'q', metaKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'w', metaKey: true }, RESULT)).toBeNull();
  });
});

describe('the keyboard map — modifiers', () => {
  it('does not let ⌘↑ fall through to the bare-arrow branch', () => {
    // The ordering trap: ⌘↑ is Finder's enclosing folder and bare ↑ is a
    // sibling move. Testing the base key first makes ⌘↑ move the cursor and
    // never reach the chord.
    expect(mapKey({ key: 'ArrowUp' }, RESULT)).toBe('focus-prev');
    expect(mapKey({ key: 'ArrowUp', metaKey: true }, RESULT)).toBe('enclosing-folder');
  });

  it('leaves ⌃ chords to the system', () => {
    // ⌃↑ is Mission Control. Matching it because ArrowUp is in our table would
    // steal a chord the user's Mac already owns.
    expect(mapKey({ key: 'ArrowUp', ctrlKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'r', metaKey: true, ctrlKey: true }, RESULT)).toBeNull();
  });

  it('leaves ⌥ chords to the system', () => {
    expect(mapKey({ key: 'ArrowUp', altKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'Backspace', metaKey: true, altKey: true }, RESULT)).toBeNull();
  });

  it('claims exactly one ⌥ chord, and ⌥⌫ is it', () => {
    // ⚠️ THE SAME NARROWING THE SHIFT GUARD GOT, FOR THE SAME REASON. ⌥ was a
    // blanket refusal until Phase 4 gave the bin a "take it back out" key; the
    // guard was narrowed to one named key rather than dropped, so ⌥↑ (a system
    // text binding) and ⌥⌘⌫ (delete to the start of the line) are still not
    // ours. The row names three keys so widening the guard to "⌥ is fine"
    // cannot pass it.
    expect(mapKey({ key: 'Backspace', altKey: true }, RESULT)).toBe('uncollect');
    expect(mapKey({ key: 'ArrowUp', altKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'ArrowDown', altKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: '1', altKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'Backspace', altKey: true, ctrlKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'Backspace', altKey: true, shiftKey: true }, RESULT)).toBeNull();
  });

  it('leaves ⌘1 and ⌘2 alone, so the digits are bare or nothing', () => {
    expect(mapKey({ key: '1', metaKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: '2', metaKey: true }, RESULT)).toBeNull();
  });

  it('leaves shifted chords free, so the map has somewhere to grow', () => {
    expect(mapKey({ key: 'ArrowDown', shiftKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'r', metaKey: true, shiftKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: '[', metaKey: true, shiftKey: true }, RESULT)).toBeNull();
  });

  it('claims exactly one shifted chord, and F10 is it', () => {
    // ⚠️ THE NARROWNESS IS THE ASSERTION. The shift guard was not dropped so
    // that each branch could decide for itself — it refuses shift for every key
    // except F10, which is why the three rows above still pass unchanged. A
    // future edit that widens the guard to "shift is fine" fails here only if
    // this row names a key the map does not want, so it names two.
    expect(mapKey({ key: 'F10', shiftKey: true }, RESULT)).toBe('context-menu');
    expect(mapKey({ key: 'F10' }, RESULT)).toBeNull();
    expect(mapKey({ key: 'F9', shiftKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'Enter', shiftKey: true }, RESULT)).toBeNull();
  });

  it('leaves the system"s own F10 chords alone', () => {
    // ⌃F10 and ⌥F10 are the system's; ⌘F10 is not ours either.
    expect(mapKey({ key: 'F10', shiftKey: true, ctrlKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'F10', shiftKey: true, altKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'F10', metaKey: true }, RESULT)).toBeNull();
  });

  it('accepts the shifted spelling of the ⌘ letter chords', () => {
    // Caps lock, or a keyboard layout that reports the upper case: the same
    // physical chord, and refusing it would be a bug nobody could reproduce.
    // (`shiftKey` itself is still not set — that is a different chord.)
    expect(mapKey({ key: 'R', metaKey: true }, RESULT)).toBe('rescan');
    expect(mapKey({ key: 'O', metaKey: true }, RESULT)).toBe('scan-folder');
  });

  it('treats absent modifier fields as false, so a plain chord object works', () => {
    expect(mapKey({ key: 'Enter' }, RESULT)).toBe('reroot');
    expect(mapKey({ key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }, RESULT)).toBe(
      'reroot',
    );
  });

  it('takes a real KeyboardEvent shape without an adapter', () => {
    // Not a DOM test: the point is that the FIELDS of a KeyboardEvent satisfy
    // `KeyChord`, so the view binds `mapKey(event, context)` directly and there
    // is no translation layer to get wrong.
    const event = { key: '[', metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, repeat: false };
    expect(mapKey(event, RESULT)).toBe('history-back');
  });
});

describe('the keyboard map — the arrows mean two things', () => {
  /**
   * ⚠️ THE POLARITY OF `treeHasFocus` IS THE ASSERTION, NOT THE TWO ANSWERS.
   *
   * `lib/keymap.ts` documents this as the one field where absent does not mean
   * `false`, and the reason is `views/inspector.ts`: it builds a `KeyContext`
   * literal, does not set this field, and is outside the phase that added it.
   * Under the other polarity the tree would have stopped navigating rows the
   * moment the map landed — silently, because its switch has no `nav-*` branch,
   * so it would have answered "not ours" and skipped `preventDefault`.
   */
  it('keeps the list moves when nobody has said where focus is', () => {
    expect(mapKey({ key: 'ArrowUp' }, RESULT)).toBe('focus-prev');
    expect(mapKey({ key: 'ArrowDown' }, RESULT)).toBe('focus-next');
    expect(mapKey({ key: 'ArrowRight' }, RESULT)).toBe('descend');
    expect(mapKey({ key: 'ArrowLeft' }, RESULT)).toBe('ascend');
  });

  it('keeps the list moves when the tree says it has focus', () => {
    const tree: KeyContext = { ...RESULT, treeHasFocus: true };
    expect(mapKey({ key: 'ArrowUp' }, tree)).toBe('focus-prev');
    expect(mapKey({ key: 'ArrowDown' }, tree)).toBe('focus-next');
    expect(mapKey({ key: 'ArrowRight' }, tree)).toBe('descend');
    expect(mapKey({ key: 'ArrowLeft' }, tree)).toBe('ascend');
  });

  it('becomes a spatial move only when the caller states the tree does not', () => {
    expect(mapKey({ key: 'ArrowUp' }, CHART)).toBe('nav-up');
    expect(mapKey({ key: 'ArrowDown' }, CHART)).toBe('nav-down');
    expect(mapKey({ key: 'ArrowRight' }, CHART)).toBe('nav-right');
    expect(mapKey({ key: 'ArrowLeft' }, CHART)).toBe('nav-left');
  });

  it('does not let ⌘↑ or ⌘↓ fall through to either arrow branch', () => {
    // The ordering trap, now with two ⌘-arrows in it. Both are LAYOUT zooms and
    // both must be resolved before the base key is looked at, in both contexts.
    expect(mapKey({ key: 'ArrowUp', metaKey: true }, CHART)).toBe('enclosing-folder');
    expect(mapKey({ key: 'ArrowDown', metaKey: true }, CHART)).toBe('descend-largest');
    expect(mapKey({ key: 'ArrowUp', metaKey: true }, RESULT)).toBe('enclosing-folder');
    expect(mapKey({ key: 'ArrowDown', metaKey: true }, RESULT)).toBe('descend-largest');
  });

  it('has no map to move a cursor around on the picker', () => {
    const chartOnPicker: KeyContext = { ...PICKER, treeHasFocus: false };
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      expect(mapKey({ key }, chartOnPicker), `${key} should be unmapped`).toBeNull();
    }
    expect(mapKey({ key: 'ArrowDown', metaKey: true }, PICKER)).toBeNull();
  });
});

describe('the keyboard map — the form-field rule', () => {
  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE ROW THAT MATTERS IS THE ⌫ ONE, AND IT IS A DATA-SAFETY ROW        │
   * │  RATHER THAN A POLISH ONE.                                               │
   * │                                                                          │
   * │  Phase 4 gave the bare ⌫ a meaning — add the current subject to the bin.  │
   * │  The ⌘F filter is a text field on the same screen. Without this rule,     │
   * │  backspacing a typo out of that field stages a folder for deletion, from  │
   * │  a keystroke that was editing text, with nothing on screen to connect the │
   * │  two. `AGENTS.md`'s Data safety section is about the write path; this is  │
   * │  the same concern one layer up, where the subject is chosen.             │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('leaves every bare key to the field', () => {
    for (const key of ['1', '2', ' ', 'Enter', 'Backspace', 'ArrowUp', 'ArrowDown', 'F10']) {
      expect(mapKey({ key }, TYPING), `${key} belongs to the field`).toBeNull();
    }
  });

  it('leaves the ⌫ chords to the field, including the ⌘ and ⌥ ones', () => {
    // macOS text views own all three: ⌫ deletes a character, ⌥⌫ the previous
    // word, ⌘⌫ back to the start of the line.
    expect(mapKey({ key: 'Backspace' }, TYPING)).toBeNull();
    expect(mapKey({ key: 'Backspace', altKey: true }, TYPING)).toBeNull();
    expect(mapKey({ key: 'Backspace', metaKey: true }, TYPING)).toBeNull();
  });

  it('leaves the caret chords to the field', () => {
    // ⌘↑ is "top of document" and ⌘[ / ⌘] are outdent and indent in every
    // editor the user has.
    expect(mapKey({ key: 'ArrowUp', metaKey: true }, TYPING)).toBeNull();
    expect(mapKey({ key: 'ArrowDown', metaKey: true }, TYPING)).toBeNull();
    expect(mapKey({ key: '[', metaKey: true }, TYPING)).toBeNull();
    expect(mapKey({ key: ']', metaKey: true }, TYPING)).toBeNull();
  });

  it('keeps the four application chords that cannot be text editing', () => {
    expect(mapKey({ key: 'o', metaKey: true }, TYPING)).toBe('scan-folder');
    expect(mapKey({ key: ',', metaKey: true }, TYPING)).toBe('settings');
    expect(mapKey({ key: 'r', metaKey: true }, TYPING)).toBe('rescan');
    // ⌘F in the field it already owns: the toolbar reselects what is there,
    // which is what every find bar on the platform does.
    expect(mapKey({ key: 'f', metaKey: true }, TYPING)).toBe('focus-filter');
  });

  it('still resolves Escape, because Escape is never a character', () => {
    // ⚠️ THE FIELD TAKES IT FIRST IN PRACTICE (`views/toolbar.ts` stops
    // propagation before the document handler runs), so this row is about what
    // happens when some OTHER field does not: an Escape that resolved to `null`
    // would be a key that did nothing at all rather than one that was handled.
    expect(mapKey({ key: 'Escape' }, TYPING)).toBe('up');
    expect(mapKey({ key: 'Escape' }, { ...TYPING, settingsOpen: true })).toBe('close-settings');
  });

  it('treats an absent flag as no field, so the tree resolves as it always did', () => {
    // The tree is a `role="tree"`, not a form field, so the inspector's caller
    // is correct by saying nothing — the same absent-means-false contract the
    // three modal flags landed under.
    expect(mapKey({ key: 'Backspace' }, RESULT)).toBe('collect');
    expect(mapKey({ key: '1' }, RESULT)).toBe('colour-size');
    expect(mapKey({ key: 'Backspace' }, { ...RESULT, inFormField: false })).toBe('collect');
  });

  it('knows a form field when it is handed one', () => {
    // The predicate `main.ts` calls with `document.activeElement`. Structural
    // rather than DOM-typed, which is what lets it be asserted here at all.
    expect(isFormField({ tagName: 'INPUT' })).toBe(true);
    expect(isFormField({ tagName: 'TEXTAREA' })).toBe(true);
    // The toolbar's depth control is one of these, and its arrows change the
    // value — a map that claimed them would break a native control.
    expect(isFormField({ tagName: 'SELECT' })).toBe(true);
    expect(isFormField({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isFormField({ tagName: 'DIV' })).toBe(false);
    expect(isFormField({ tagName: 'BUTTON' })).toBe(false);
    expect(isFormField({ tagName: 'UL' })).toBe(false);
    // `document.activeElement` is `Element | null`, and a document with nothing
    // focused is the ordinary case rather than a defensive one.
    expect(isFormField(null)).toBe(false);
    expect(isFormField(undefined)).toBe(false);
  });
});

describe('the keyboard map — ⌘F and the filter', () => {
  it('is a result-screen chord: the picker has nothing to filter', () => {
    expect(mapKey({ key: 'f', metaKey: true }, PICKER)).toBeNull();
  });

  it('accepts the shifted spelling, like the other ⌘ letters', () => {
    expect(mapKey({ key: 'F', metaKey: true }, RESULT)).toBe('focus-filter');
  });

  it('stands down while a surface owns the keyboard', () => {
    // ⚠️ THE ONE CHORD IN THIS MAP GATED ON THE MODAL FLAGS, AND THE LINE IS
    // "DOES IT MOVE FOCUS". ⌘R, ⌘O and ⌘, act on the app without disturbing
    // where the keyboard is and are not gated. ⌘F's entire job is to relocate
    // focus, and firing it would tear the user out of a dialog that is still on
    // screen and still trapping Tab.
    expect(mapKey({ key: 'f', metaKey: true }, { ...RESULT, menuOpen: true })).toBeNull();
    expect(mapKey({ key: 'f', metaKey: true }, { ...RESULT, sheetOpen: true })).toBeNull();
    expect(mapKey({ key: 'f', metaKey: true }, { ...RESULT, settingsOpen: true })).toBeNull();
    expect(mapKey({ key: 'f', metaKey: true }, { ...RESULT, previewOpen: true })).toBeNull();
    // The three that are deliberately NOT gated, asserted here so a future
    // tidy-up cannot quietly extend the gate to them.
    expect(mapKey({ key: 'r', metaKey: true }, { ...RESULT, sheetOpen: true })).toBe('rescan');
    expect(mapKey({ key: 'o', metaKey: true }, { ...RESULT, sheetOpen: true })).toBe('scan-folder');
    expect(mapKey({ key: ',', metaKey: true }, { ...RESULT, menuOpen: true })).toBe('settings');
  });
});

describe('the keyboard map — the bin keys', () => {
  it('adds with ⌫ and with ⌘⌫, and removes with ⌥⌫', () => {
    // Three chords, two meanings. ⌘⌫ is an alias rather than a third meaning:
    // it is the platform's move-to-trash chord and the tree has answered to it
    // since Phase 2, so dropping it would break a key somebody has learned.
    expect(mapKey({ key: 'Backspace' }, RESULT)).toBe('collect');
    expect(mapKey({ key: 'Backspace', metaKey: true }, RESULT)).toBe('collect');
    expect(mapKey({ key: 'Backspace', altKey: true }, RESULT)).toBe('uncollect');
  });

  it('works the same whether or not the tree has focus', () => {
    // The ruling is explicit that both contexts bin: the subject differs (the
    // focused row against the map's highlight) and the subject is the CALLER's
    // business, which is exactly why this map can answer the same thing twice.
    expect(mapKey({ key: 'Backspace' }, CHART)).toBe('collect');
    expect(mapKey({ key: 'Backspace', metaKey: true }, CHART)).toBe('collect');
    expect(mapKey({ key: 'Backspace', altKey: true }, CHART)).toBe('uncollect');
  });

  it('stages nothing from the picker', () => {
    expect(mapKey({ key: 'Backspace' }, PICKER)).toBeNull();
    expect(mapKey({ key: 'Backspace', altKey: true }, PICKER)).toBeNull();
    expect(mapKey({ key: 'Backspace', metaKey: true }, PICKER)).toBeNull();
  });

  it('cannot tell ⌫ from ⌘⌫ in ANY context this map has a field for', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THIS TEST EXISTS TO CLOSE A DOOR, NOT TO OPEN ONE.                │
    // │                                                                      │
    // │  A launch QA pass reported "bare ⌫ does not stage, ⌘⌫ does" with two │
    // │  tiles selected and no field focused, and this file was the first     │
    // │  place anybody would look. It is not here and it cannot be here: the  │
    // │  two chords are the same answer under every combination of the flags  │
    // │  this map reads, which is what the sweep below states.                │
    // │                                                                      │
    // │  What was actually happening: `collector:add` RE-STATS every staged   │
    // │  path in the main process before it answers (the data-safety rule —   │
    // │  "re-stat immediately before deleting" — arriving one step earlier),  │
    // │  and on a real volume that is seconds. The tray was being read        │
    // │  synchronously after the keypress, before the answer landed, and then │
    // │  read again after ⌘⌫ — by which time the FIRST, bare, add had         │
    // │  arrived. `[verified: launching 2026-08-17 — main-process log line    │
    // │  "[re-stat] re-stat'd 2 of 2 path(s)" arrives after the read; the     │
    // │  tray holds both items five seconds later with ⌘⌫ never pressed]`     │
    // │                                                                      │
    // │  So: an asynchronous outcome read synchronously. If the symptom comes │
    // │  back, this test passing is the evidence that the map is not it.      │
    // └───────────────────────────────────────────────────────────────────────┘
    const contexts: Array<readonly [string, KeyContext]> = [
      ['result, tree focused', RESULT],
      ['result, chart focused', CHART],
      ['picker', PICKER],
      ['a selection is up', { ...CHART, hasSelection: true }],
      ['no selection', { ...CHART, hasSelection: false }],
      ['a filter is up', { ...CHART, filterActive: true }],
      ['not at the root', { ...CHART, atRoot: false }],
      ['a field has focus', { ...CHART, inFormField: true }],
      ['the preview is open', { ...CHART, previewOpen: true }],
      ['the sheet is open', { ...CHART, sheetOpen: true }],
      ['the menu is open', { ...CHART, menuOpen: true }],
      ['settings are open', { ...CHART, settingsOpen: true }],
    ];
    for (const [what, context] of contexts) {
      expect(mapKey({ key: 'Backspace' }, context), what).toBe(
        mapKey({ key: 'Backspace', metaKey: true }, context),
      );
    }
  });
});

describe('the keyboard map — the colour modes', () => {
  it('takes the digits bare, in the order the toolbar shows them', () => {
    expect(mapKey({ key: '1' }, RESULT)).toBe('colour-size');
    expect(mapKey({ key: '2' }, RESULT)).toBe('colour-kind');
    expect(mapKey({ key: '1' }, CHART)).toBe('colour-size');
    expect(mapKey({ key: '2' }, CHART)).toBe('colour-kind');
  });

  it('claims no other digit, because there is no third mode', () => {
    // ⚠️ `3` IS LEFT FREE ON PURPOSE. The spec's Age mode is deferred — the
    // frozen `.dsks` record carries no mtime — and a key bound to a mode that
    // does not exist is how the mode gets re-added by whoever finds the key.
    for (const key of ['0', '3', '4', '5', '9']) {
      expect(mapKey({ key }, RESULT), `${key} should be unmapped`).toBeNull();
    }
  });

  it('has no map to colour on the picker', () => {
    expect(mapKey({ key: '1' }, PICKER)).toBeNull();
    expect(mapKey({ key: '2' }, PICKER)).toBeNull();
  });
});

/**
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THE KEYS A NATIVE CONTROL WOULD OTHERWISE EAT — AND THE REASON THIS │
 * │  BLOCK EXISTS IS THAT EVERY TEST ABOVE IT ASSERTS THE APP'S INTENTION AND │
 * │  NOTHING ANYWHERE ASSERTED WHAT THE PLATFORM THEN DID WITH THE KEY.       │
 * │                                                                          │
 * │  `leaves every bare key to the field` two hundred lines up is GREEN, has  │
 * │  always been green, and pins `mapKey({key: '2'}, TYPING) === null` —      │
 * │  "the app declines this key". True, and it is not the question. With the  │
 * │  depth `<select>` focused, declining the key hands it to Chromium's       │
 * │  type-ahead, which matched the option `2 levels` and set Detail to 2      │
 * │  behind a trusted `change` event. That is Gotcha 17's sixth shape         │
 * │  exactly: the instrument never looked where the defect was.               │
 * │                                                                          │
 * │  ⚠️ SO THE SWEEP BELOW IS AN ENUMERATION RATHER THAN A LIST OF SUSPECTS.  │
 * │  It walks every printable ASCII character and asks what the map claims,   │
 * │  because the thing that went wrong was a key nobody thought to type. An   │
 * │  exemption here would be a claim that the excluded region is covered by   │
 * │  something else, and nothing else covers it.                              │
 * │                                                                          │
 * │  ⚠️ WHAT THIS FILE STILL CANNOT ASSERT, NAMED RATHER THAN PAPERED OVER:   │
 * │  vitest runs in node with no DOM, so nothing here dispatches a key at a   │
 * │  real `<select>`. That the type-ahead matches on LEADING CHARACTERS, and  │
 * │  that `preventDefault()` on keydown suppresses it, are platform facts —   │
 * │  measured for this fix in Chromium over CDP with trusted key events       │
 * │  `[verified: run 2026-08-18]` and re-checkable only in a window. The      │
 * │  collision assertion in `renderer-chrome.test.ts` encodes the leading-    │
 * │  character rule; the suppression is a launch-QA step.                     │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
describe('the keyboard map — the keys a native control has to hand back', () => {
  /** Every printable ASCII character, space through tilde. */
  const PRINTABLE: readonly string[] = Array.from({ length: 0x7e - 0x20 + 1 }, (_, i) =>
    String.fromCharCode(0x20 + i),
  );

  it('claims exactly three bare printable keys, and the sweep is what says so', () => {
    // ⚠️ THE ENUMERATION IS THE POINT. A test that asked about `1`, `2` and
    // space would be a test that already knew the answer; this one would go
    // red the day a fourth bare printable key joined the map without anybody
    // asking what the toolbar's controls do with it.
    const claimed = PRINTABLE.filter((key) => mapKey({ key }, CHART) !== null);
    expect(claimed).toEqual([' ', '1', '2']);
  });

  it('hands back the two digits and deliberately not space', () => {
    expect(mapKeyInNativeControl({ key: '1' })).toBe('colour-size');
    expect(mapKeyInNativeControl({ key: '2' })).toBe('colour-kind');
    // ⚠️ THE NEGATIVE HALF, AND IT IS A DECISION RATHER THAN AN OMISSION.
    // Space on a focused `<select>` opens the popup — the platform's universal
    // "activate this control" — and its native outcome is VISIBLE and undone
    // by one Escape, where the digits' was a silent, persisted relayout.
    expect(mapKeyInNativeControl({ key: ' ' })).toBeNull();
  });

  it('never claims a key the map itself does not, and never a different meaning', () => {
    for (const key of PRINTABLE) {
      const inControl = mapKeyInNativeControl({ key });
      if (inControl === null) continue;
      // Same key, same meaning, everywhere in the app. A control that handed
      // back `2` as something other than Kind would be a second key map.
      expect(mapKey({ key }, CHART), `${key} in a native control`).toBe(inControl);
    }
  });

  it('refuses every modified digit, because nothing upstream filtered them', () => {
    // ⚠️ IT IS CALLED STRAIGHT FROM A KEYDOWN HANDLER, so `mapKey`'s own top-of-
    // function modifier guards have not run. ⌘2 is a platform tab chord, ⇧2 is
    // a character on every layout, ⌥2 likewise, ⌃2 is a control code.
    const modified: ReadonlyArray<readonly [string, Parameters<typeof mapKeyInNativeControl>[0]]> =
      [
        ['⌘1', { key: '1', metaKey: true }],
        ['⌘2', { key: '2', metaKey: true }],
        ['⌃1', { key: '1', ctrlKey: true }],
        ['⌃2', { key: '2', ctrlKey: true }],
        ['⌥1', { key: '1', altKey: true }],
        ['⌥2', { key: '2', altKey: true }],
        ['⇧1', { key: '1', shiftKey: true }],
        ['⇧2', { key: '2', shiftKey: true }],
      ];
    for (const [name, chord] of modified) {
      expect(mapKeyInNativeControl(chord), name).toBeNull();
    }
  });

  it('leaves every other printable key to the control, including the other digits', () => {
    // The depth control's own options are `2 levels` … `6 levels`, and `3`–`6`
    // keep their type-ahead. That asymmetry is the whole trade: the rule is
    // "the map's keys keep the map's meaning outside a TEXT field", not
    // "digits belong to the depth control" — and `3`–`6` are not the map's.
    for (const key of ['0', '3', '4', '5', '6', '7', '8', '9', 'a', 'z', '.']) {
      expect(mapKeyInNativeControl({ key }), `${key} belongs to the control`).toBeNull();
    }
  });

  it('is the one place the digits are written down', () => {
    // ⚠️ `mapKey` DELEGATES ITS `1`/`2` CASES HERE. Two copies of a two-entry
    // table is how the toolbar and the key map would come to disagree about
    // which digit means Kind — the failure this whole block is about, one
    // level up. If the delegation is ever unpicked, this row is the tripwire.
    const source = readFileSync(
      path.join(here, '..', 'src', 'renderer', 'lib', 'keymap.ts'),
      'utf8',
    );
    expect(source.match(/return 'colour-size';/g) ?? []).toHaveLength(1);
    expect(source.match(/return 'colour-kind';/g) ?? []).toHaveLength(1);
  });
});

describe('the keyboard map — Escape is ordered', () => {
  /**
   * The whole chain, as one table.
   *
   * ⚠️ EVERY ROW TURNS ON EXACTLY ONE MORE THING THAN THE ROW BELOW IT, which
   * is what makes this a test of the ORDER rather than six tests of six states.
   * A row asserts "with all of these open, THIS is the one that closes" — so
   * moving any link in `escapeMeans` fails the row above it as well as its own.
   */
  const chain: ReadonlyArray<readonly [string, KeyContext, KeyAction]> = [
    [
      'the context menu closes first, over everything',
      {
        screen: 'result',
        menuOpen: true,
        sheetOpen: true,
        settingsOpen: true,
        previewOpen: true,
        filterActive: true,
        hasSelection: true,
        atRoot: false,
      },
      'close-menu',
    ],
    [
      'then the confirm sheet',
      {
        screen: 'result',
        menuOpen: false,
        sheetOpen: true,
        settingsOpen: true,
        previewOpen: true,
        filterActive: true,
        hasSelection: true,
        atRoot: false,
      },
      'close-sheet',
    ],
    [
      'then settings',
      {
        screen: 'result',
        menuOpen: false,
        sheetOpen: false,
        settingsOpen: true,
        previewOpen: true,
        filterActive: true,
        hasSelection: true,
        atRoot: false,
      },
      'close-settings',
    ],
    [
      'then the preview',
      {
        screen: 'result',
        menuOpen: false,
        sheetOpen: false,
        settingsOpen: false,
        previewOpen: true,
        filterActive: true,
        hasSelection: true,
        atRoot: false,
      },
      'close-preview',
    ],
    [
      'then the filter',
      {
        screen: 'result',
        menuOpen: false,
        sheetOpen: false,
        settingsOpen: false,
        previewOpen: false,
        filterActive: true,
        hasSelection: true,
        atRoot: false,
      },
      'clear-filter',
    ],
    [
      'then the selection',
      {
        screen: 'result',
        menuOpen: false,
        sheetOpen: false,
        settingsOpen: false,
        previewOpen: false,
        filterActive: false,
        hasSelection: true,
        atRoot: false,
      },
      'clear-selection',
    ],
    [
      'then up a level',
      { screen: 'result', previewOpen: false, atRoot: false },
      'up',
    ],
    [
      'and at the top, back to the picker',
      { screen: 'result', previewOpen: false, atRoot: true },
      'to-picker',
    ],
  ];

  for (const [what, context, action] of chain) {
    it(what, () => {
      expect(escapeMeans(context)).toBe(action);
      // ⚠️ ASSERTED THROUGH `mapKey` TOO. `escapeMeans` being right is worth
      // nothing if the key never reaches it — which is exactly what happened
      // before Phase 4 on the picker screen, where Escape was resolved inside a
      // switch guarded by `screen === 'result'`.
      expect(mapKey({ key: 'Escape' }, context)).toBe(action);
    });
  }

  it('states the whole chain in one sequence', () => {
    // The design in one assertion: one key, EIGHT meanings since the treemap
    // added a filter and a selection, and the answer is always "undo the most
    // recent thing that put me here".
    expect(chain.map(([, context]) => mapKey({ key: 'Escape' }, context))).toEqual([
      'close-menu',
      'close-sheet',
      'close-settings',
      'close-preview',
      'clear-filter',
      'clear-selection',
      'up',
      'to-picker',
    ]);
  });

  it('clears the filter before the selection, and both before going up', () => {
    // ⚠️ THE RULED ORDER (`docs/briefs/treemap-context.md`, ruling 4), asserted
    // as an order rather than as two states. The filter is the cheaper of the
    // two to rebuild — retyping a few letters against re-clicking a set of
    // tiles — so one press of a key can never destroy the expensive one while
    // the cheap one is still up.
    const both: KeyContext = {
      screen: 'result',
      previewOpen: false,
      filterActive: true,
      hasSelection: true,
      atRoot: true,
    };
    expect(escapeMeans(both)).toBe('clear-filter');
    expect(escapeMeans({ ...both, filterActive: false })).toBe('clear-selection');
    // ⚠️ AND BOTH BEAT `up`, WHICH IS WHAT MAKES THEM LINKS RATHER THAN
    // SPECIAL CASES: they undo something the user put there, and going up a
    // level undoes a navigation that happened before it.
    expect(escapeMeans({ ...both, atRoot: false })).toBe('clear-filter');
    expect(escapeMeans({ ...both, filterActive: false, atRoot: false })).toBe('clear-selection');
    expect(escapeMeans({ ...both, filterActive: false, hasSelection: false, atRoot: false })).toBe(
      'up',
    );
  });

  it('leaves the two new links to the picker exactly as it leaves the rest', () => {
    // A filter and a selection cannot exist without a map, but the flags are
    // just booleans and a caller could set them anywhere. The screen test comes
    // first for the same reason it always did.
    expect(
      escapeMeans({ screen: 'picker', previewOpen: false, filterActive: true, atRoot: true }),
    ).toBeNull();
    expect(
      escapeMeans({ screen: 'picker', previewOpen: false, hasSelection: true, atRoot: true }),
    ).toBeNull();
  });

  it('closes what is open rather than acting on where the chart is centred', () => {
    // The ordering is by what is OPEN, not by where the chart sits. With both
    // true the preview still wins — otherwise Escape at the root would throw
    // the user back to the picker with a panel still up.
    expect(escapeMeans({ screen: 'result', previewOpen: true, atRoot: true })).toBe('close-preview');
    expect(escapeMeans({ screen: 'result', settingsOpen: true, previewOpen: false, atRoot: true })).toBe(
      'close-settings',
    );
  });

  it('closes settings from the PICKER, where there is nothing else to escape', () => {
    // ⚠️ THE ROW THAT JUSTIFIES RESOLVING THE MODAL BRANCHES BEFORE THE SCREEN
    // TEST. ⌘, works from either screen, so settings is the one modal that can
    // be up over the volume list — and the picker has no chart to go up a level
    // in. Before Phase 4 this answered `null`: a sheet Escape declined to close.
    const context: KeyContext = { screen: 'picker', settingsOpen: true, previewOpen: false, atRoot: true };
    expect(escapeMeans(context)).toBe('close-settings');
    expect(mapKey({ key: 'Escape' }, context)).toBe('close-settings');
  });

  it('treats an absent modal flag as closed, so an old caller still gets the old answer', () => {
    // ⚠️ THE BACKWARD-COMPATIBILITY ASSERTION, AND IT IS LOAD-BEARING RATHER
    // THAN POLITE. The three flags are optional because `views/inspector.ts`
    // builds a `KeyContext` literal and is outside this agent's scope; this row
    // pins that a context written before they existed resolves exactly as it
    // did, so the extension cannot have changed behaviour in the one file that
    // has not been updated yet.
    expect(escapeMeans({ screen: 'result', previewOpen: true, atRoot: false })).toBe('close-preview');
    expect(escapeMeans({ screen: 'result', previewOpen: false, atRoot: false })).toBe('up');
    expect(escapeMeans({ screen: 'result', previewOpen: false, atRoot: true })).toBe('to-picker');
    expect(escapeMeans({ screen: 'picker', previewOpen: false, atRoot: false })).toBeNull();
    // The same contract, extended to the two links the treemap added: a caller
    // that has never heard of a filter or a selection gets the chain it had.
    expect(
      escapeMeans({ screen: 'result', previewOpen: false, filterActive: false, atRoot: false }),
    ).toBe('up');
    expect(
      escapeMeans({ screen: 'result', previewOpen: false, hasSelection: false, atRoot: true }),
    ).toBe('to-picker');
  });

  it('is still not a chord — ⌘Escape and ⌥Escape are the system"s', () => {
    expect(mapKey({ key: 'Escape', altKey: true }, RESULT)).toBeNull();
    expect(mapKey({ key: 'Escape', ctrlKey: true }, RESULT)).toBeNull();
  });
});

describe('the keyboard map — the picker screen', () => {
  it('has no tree to navigate', () => {
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ']) {
      expect(mapKey({ key }, PICKER), `${key} should be unmapped on the picker`).toBeNull();
    }
  });

  it('has no row to open a context menu for', () => {
    // The menu's subject is the focused tree row, and the picker has no tree.
    // Both spellings resolve through the same result-screen guard as the arrows.
    expect(mapKey({ key: 'F10', shiftKey: true }, PICKER)).toBeNull();
    expect(mapKey({ key: 'ContextMenu' }, PICKER)).toBeNull();
  });

  it('has no history and nothing to rescan or stage', () => {
    expect(mapKey({ key: '[', metaKey: true }, PICKER)).toBeNull();
    expect(mapKey({ key: ']', metaKey: true }, PICKER)).toBeNull();
    expect(mapKey({ key: 'r', metaKey: true }, PICKER)).toBeNull();
    expect(mapKey({ key: 'Backspace', metaKey: true }, PICKER)).toBeNull();
    expect(mapKey({ key: 'ArrowUp', metaKey: true }, PICKER)).toBeNull();
  });

  it('has no map to zoom, colour, filter or bin from', () => {
    // Every key Phase 4 added, refused on the screen that has no map. The rows
    // exist because each of the four went through a DIFFERENT guard to get
    // here, and a screen test that covered three of them would look complete.
    expect(mapKey({ key: 'ArrowDown', metaKey: true }, PICKER)).toBeNull();
    expect(mapKey({ key: 'f', metaKey: true }, PICKER)).toBeNull();
    expect(mapKey({ key: '1' }, PICKER)).toBeNull();
    expect(mapKey({ key: '2' }, PICKER)).toBeNull();
    expect(mapKey({ key: 'Backspace' }, PICKER)).toBeNull();
    expect(mapKey({ key: 'Backspace', altKey: true }, PICKER)).toBeNull();
  });

  it('has nothing to escape from', () => {
    expect(mapKey({ key: 'Escape' }, PICKER)).toBeNull();
    expect(escapeMeans(PICKER)).toBeNull();
  });

  it('still opens a folder to scan, and still opens settings', () => {
    // The two chords that work from either screen: ⌘O is how you get from the
    // picker to a result at all, and settings are settings.
    expect(mapKey({ key: 'o', metaKey: true }, PICKER)).toBe('scan-folder');
    expect(mapKey({ key: ',', metaKey: true }, PICKER)).toBe('settings');
  });
});
