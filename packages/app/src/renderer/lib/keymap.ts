/**
 * lib/keymap.ts — one keystroke, one intention. Pure.
 *
 * `docs/accessibility.md` fixes the map and calls it frozen; this file is that
 * table as code and nothing else. It takes the FIELDS of a keyboard event plus
 * the little state the map depends on, and answers with an intention. It does
 * not touch the DOM, does not call `preventDefault`, does not know what a store
 * is, and does not know which node anything applies to — the view that binds it
 * owns the subject, because the subject is different in the tree (the focused
 * row) from what it would be anywhere else.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  WHY THIS IS A PURE FUNCTION RATHER THAN A SWITCH INSIDE THE VIEW        │
 * │                                                                          │
 * │  The map is the accessibility contract: "everything reachable by mouse   │
 * │  is reachable from the keyboard". A `switch` buried in a keydown handler │
 * │  is testable only through a DOM, so in practice it is tested by pressing │
 * │  keys — and the case nobody presses is the one that is wrong. This form  │
 * │  makes the whole table, including the modifier rules and the ordered     │
 * │  Escape, a plain data assertion in `renderer-keymap.test.ts`.            │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ RETURNS `null` FOR ANYTHING UNMAPPED, AND THE CALLER MUST NOT SWALLOW IT.
 * A handler that calls `preventDefault()` unconditionally eats ⌘Q, ⌘W, ⌘C and
 * every key a future version of this map might want. `null` means "not ours" —
 * let it through.
 */

/**
 * What a keystroke means.
 *
 * A closed union rather than strings, so a typo is a compile error and adding a
 * key to `docs/accessibility.md` without handling it is one too.
 *
 *  - `focus-prev` / `focus-next` — move the KEYBOARD cursor between siblings.
 *  - `descend`                   — the focused row becomes the header. ⚠️ NOT a
 *                                  re-root: the chart does not move, the panel
 *                                  does. The distinction is the whole reason
 *                                  → and Return are different keys.
 *  - `ascend`                    — the header's parent becomes the header.
 *  - `nav-up` / `nav-down` /     — the SAME four arrow keys, resolved against
 *    `nav-left` / `nav-right`      the MAP instead of the list, when the tree
 *                                  does not have focus. Spatial moves of the
 *                                  keyboard cursor: `main.ts` resolves them
 *                                  through the engine's `nearestCell` against
 *                                  the current cells. ⚠️ A CURSOR MOVE, NEVER A
 *                                  ZOOM — the map does not re-root under an
 *                                  arrow key any more than the tree does.
 *  - `reroot`                    — Return. The chart re-centres, history
 *                                  records a visit, the breadcrumb grows.
 *  - `descend-largest`           — ⌘↓, the twin of ⌘↑: zoom INTO the largest
 *                                  child of the current root. A layout-level
 *                                  zoom rather than a cursor move, which is why
 *                                  it is a ⌘-chord and `nav-down` is not.
 *  - `preview`                   — Space. Phase 3 owns the panel.
 *  - `close-menu` /              — the eight meanings of Escape, in order. The
 *    `close-sheet` /               first three are the modal surfaces; the rest
 *    `close-settings` /            are the chart's own ladder, which the
 *    `close-preview` /             treemap's filter and selection extended by
 *    `clear-filter` /              two links.
 *    `clear-selection` / `up` /
 *    `to-picker`
 *  - `history-back` / `history-forward` — ⌘[ and ⌘].
 *  - `enclosing-folder`          — ⌘↑, Finder's spelling.
 *  - `collect` / `uncollect`     — ⌫ and ⌥⌫: add to the bin, remove from it.
 *                                  ⌘⌫ — the platform's "move to trash" chord —
 *                                  stays as an alias of `collect` for
 *                                  continuity with the tree's Phase 2
 *                                  behaviour. All three stage rather than
 *                                  delete, and all three refuse a synthetic
 *                                  subject at the CALLER, which is the only
 *                                  place that knows what the subject is.
 *  - `colour-size` / `colour-kind` — the bare digits 1 and 2. The toolbar's two
 *                                  buttons, reachable without pointing at them.
 *  - `focus-filter`              — ⌘F. Moves focus into the toolbar's filter
 *                                  field; the field owns every key after that,
 *                                  including its own Escape.
 *  - `context-menu`              — Shift+F10 and the Context Menu key. The
 *                                  keyboard's spelling of a right-click, and
 *                                  until Phase 4 the map had no action to bind
 *                                  it to — which is what made `Show in Finder`
 *                                  and `Open in Terminal` mouse-only, the one
 *                                  correction `docs/accessibility.md` had to
 *                                  make to "every navigation the chart offers
 *                                  is available there".
 *  - `rescan` / `scan-folder` / `settings` — ⌘R, ⌘O, ⌘,.
 *
 * ⚠️ ⌘R IS RESCAN AND STAYS RESCAN. The treemap design spec assigns ⌘R to
 * "reveal in Finder"; the house map has meant rescan since Phase 2, and reveal
 * lives on the context menu and the inspector's Reveal button — both reachable
 * from the keyboard. Recorded divergence (`docs/briefs/treemap4-keys.md`);
 * neither is to move.
 */
export type KeyAction =
  | 'focus-prev'
  | 'focus-next'
  | 'descend'
  | 'ascend'
  | 'nav-up'
  | 'nav-down'
  | 'nav-left'
  | 'nav-right'
  | 'reroot'
  | 'descend-largest'
  | 'preview'
  | 'close-menu'
  | 'close-sheet'
  | 'close-settings'
  | 'close-preview'
  | 'clear-filter'
  | 'clear-selection'
  | 'up'
  | 'to-picker'
  | 'history-back'
  | 'history-forward'
  | 'enclosing-folder'
  | 'collect'
  | 'uncollect'
  | 'colour-size'
  | 'colour-kind'
  | 'focus-filter'
  | 'context-menu'
  | 'rescan'
  | 'scan-folder'
  | 'settings';

/**
 * The fields of a `KeyboardEvent` this map reads.
 *
 * Modifiers are optional so a test can write `{key: 'Escape'}` and mean it,
 * while a real `KeyboardEvent` — which has all five as booleans — is assignable
 * without a cast or an adapter.
 */
export interface KeyChord {
  readonly key: string;
  readonly metaKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
}

/**
 * The state the map depends on. Every field is here because a key means
 * something different with and without it.
 *
 * Anything else the caller needs to know — which row is focused, whether that
 * row is a folder — is the CALLER's business, and putting it here would turn a
 * key map into a second copy of the view's state.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE THREE MODAL FLAGS ARE OPTIONAL, AND THE REASON IS THE FROZEN-FILE │
 * │  RULE RATHER THAN THE DOMAIN.                                            │
 * │                                                                          │
 * │  `views/inspector.ts` builds a `KeyContext` literal and is owned by       │
 * │  another agent's scope; a REQUIRED field here would be a compile error in │
 * │  a file this agent may not edit, which means landing a commit that cannot │
 * │  build until somebody else applies a diff. Absent and `false` mean the    │
 * │  same thing — that surface is not up — so the addition is purely          │
 * │  additive and the map answers exactly what it answered before until a     │
 * │  caller starts filling them in. It is the `CollectorState.lastOutcome`    │
 * │  precedent in `shared/ipc.ts`, for the same reason.                       │
 * │                                                                          │
 * │  ⚠️ AND THE MODAL SURFACES STILL SWALLOW THEIR OWN ESCAPE. That stays —   │
 * │  it is defence in depth, not redundancy. What changes here is that the    │
 * │  map is no longer IGNORANT of them, so the whole chain can be stated in   │
 * │  one table in `renderer-keymap.test.ts` instead of living half in this    │
 * │  file and half in three keydown handlers nobody reads together.           │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export interface KeyContext {
  /** Which screen is up. The picker has no tree, no history and no subject. */
  readonly screen: 'picker' | 'result';
  /** The context menu — `role="menu"`, portalled to the body root. */
  readonly menuOpen?: boolean;
  /** The confirm sheet — the last thing between somebody and the Trash. */
  readonly sheetOpen?: boolean;
  /**
   * The settings sheet.
   *
   * ⚠️ THE ONE MODAL REACHABLE FROM BOTH SCREENS, which is why `escapeMeans`
   * resolves all three modal branches BEFORE it checks the screen. ⌘, opens
   * settings from the picker, and a chain that returned `null` there would
   * leave a modal on screen that Escape could not dismiss.
   */
  readonly settingsOpen?: boolean;
  /** Is the preview panel open? The first of the chart's own three branches. */
  readonly previewOpen: boolean;
  /**
   * Is the chart already centred on the outermost thing it can show?
   *
   * True when there is no ancestor to go up to — the last branch of Escape,
   * where "up a level" would have nowhere to go and the honest answer is the
   * picker.
   */
  readonly atRoot: boolean;
  /**
   * Is ⌘F's filter holding anything? (`store.filter !== ''`.)
   *
   * The fifth link of Escape. Absent means no filter, which is what an
   * un-updated caller means by saying nothing.
   */
  readonly filterActive?: boolean;
  /** Is anything selected? (`store.selectedIds.length > 0`.) The sixth link. */
  readonly hasSelection?: boolean;
  /**
   * Does a form field have keyboard focus?
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE MAP GREW BARE KEYS IN PHASE 4, AND A BARE KEY IN A TEXT FIELD IS  │
   * │  A CHARACTER THE USER TYPED. This flag is what keeps the two apart, and   │
   * │  it is not a nicety: `1` and `2` are the colour modes, and ⌫ ADDS THE     │
   * │  CURRENT SUBJECT TO THE BIN. Without this, backspacing a typo out of the  │
   * │  ⌘F filter would stage a folder for deletion — a destructive action from  │
   * │  a key that was editing text, which is the worst shape a shortcut bug     │
   * │  comes in.                                                               │
   * │                                                                          │
   * │  ⚠️ AND IT SUPPRESSES SOME ⌘-CHORDS TOO, because macOS text views already │
   * │  own several of them: ⌘⌫ deletes to the start of the line, ⌥⌫ deletes the │
   * │  previous word, ⌘↑ jumps to the top of the document. Only the four chords │
   * │  that cannot be text editing survive a focused field — ⌘O, ⌘, ⌘R and ⌘F   │
   * │  — plus Escape, which is never a character and which every field that     │
   * │  wants it swallows for itself (`views/toolbar.ts`).                      │
   * │                                                                          │
   * │  `isFormField` below is the predicate; `main.ts` calls it with            │
   * │  `document.activeElement`. Absent means "no field", which is the honest   │
   * │  default for the tree — a `role="tree"` is not a form field, so the       │
   * │  inspector's caller answers correctly by saying nothing.                  │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  readonly inFormField?: boolean;
  /**
   * Does the inspector tree hold the keyboard cursor?
   *
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️ THE ONE FIELD IN THIS INTERFACE WHERE ABSENT DOES NOT MEAN `false`,   │
   * │  AND THE INVERSION IS DELIBERATE, LOAD-BEARING AND FAIL-SAFE.            │
   * │                                                                          │
   * │  The four arrows mean two different things (ruling 1): the LIST's moves   │
   * │  when the tree has focus, and spatial moves of the map's cursor when it   │
   * │  does not. Only `main.ts`'s document-level handler is in a position to    │
   * │  know which — and it always is, because the tree's own handler runs first │
   * │  and `preventDefault`s everything it claims, so an arrow REACHING the     │
   * │  document is an arrow the tree declined.                                 │
   * │                                                                          │
   * │  Had absent meant `false` here, `views/inspector.ts` — which builds a     │
   * │  `KeyContext` literal, does not set this field, and is outside this       │
   * │  phase's scope — would have started resolving ↑↓→← to `nav-*` the moment  │
   * │  this file landed. Its switch has no branch for those, so it would have   │
   * │  answered "not ours", skipped `preventDefault`, and SILENTLY KILLED ROW   │
   * │  NAVIGATION IN THE TREE. The tree is this product's accessibility         │
   * │  surface, and nothing in the type system would have said a word.         │
   * │                                                                          │
   * │  So the default is the answer this map has always given, and only an      │
   * │  explicit `false` — which only the document handler passes — switches the │
   * │  arrows to the map. A caller that forgets gets today's behaviour; a       │
   * │  caller that forgot under the other polarity got a broken tree.          │
   * │                                                                          │
   * │  When `views/inspector.ts` is next opened it should pass `true`           │
   * │  explicitly, at which point this can become an ordinary                   │
   * │  absent-means-false flag. Recorded in the Phase 4 keys report.           │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  readonly treeHasFocus?: boolean;
}

/**
 * The shape `isFormField` reads off a focused element.
 *
 * Structural rather than `Element`, so this file keeps its promise not to know
 * about the DOM — and a real `HTMLElement` (or `document.activeElement`, which
 * is `Element | null`) satisfies it with no cast and no adapter.
 */
export interface FocusTarget {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
}

/**
 * Is this the kind of element that owns the keys pressed inside it?
 *
 * ⚠️ EVERY `<input>`, NOT ONLY THE TEXT ONES. A focused checkbox or radio has
 * no text to type, but it has native Space and arrow behaviour, and a map that
 * claimed those would break a control the platform already got right. The
 * `<select>` is here for the same reason and it is not hypothetical — the
 * toolbar's depth control is one, and its arrow keys change the value.
 */
export function isFormField(target: FocusTarget | null | undefined): boolean {
  if (target === null || target === undefined) return false;
  if (target.isContentEditable === true) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * Is a surface that owns the keyboard currently up?
 *
 * ⚠️ ONLY ⌘F CONSULTS THIS, AND THE LINE IS "DOES THE CHORD MOVE FOCUS". ⌘R,
 * ⌘O and ⌘, all work with a sheet open and always have; they act on the app
 * without disturbing where the keyboard is. ⌘F is the first chord in this map
 * whose whole job is to RELOCATE focus, and firing it while a modal is trapping
 * Tab would tear the user out of a dialog that is still on screen — with the
 * dialog's own Escape then closing something they can no longer see.
 */
function surfaceOwnsFocus(context: KeyContext): boolean {
  return (
    context.menuOpen === true ||
    context.sheetOpen === true ||
    context.settingsOpen === true ||
    context.previewOpen
  );
}

/**
 * ⌥⌫, and only ⌥⌫.
 *
 * The ⌥ guard at the top of `mapKey` is narrowed the way the shift guard is
 * narrowed to F10 — one key, named — rather than dropped. ⌥⌘⌫ is NOT ours: it
 * is a text-editing chord on macOS and the map has never claimed it.
 */
function isOptionBackspace(chord: KeyChord): boolean {
  return chord.key === 'Backspace' && chord.metaKey !== true;
}

/**
 * What a bare keystroke still means inside a NATIVE CONTROL that owns its keys.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️⚠️ THIS EXISTS BECAUSE "LEFT TO THE FIELD" MEANS SOMETHING DIFFERENT   │
 * │  IN A `<select>` THAN IN A TEXT INPUT, AND THE DIFFERENCE COST SIX        │
 * │  DESIGN REVIEWS.                                                         │
 * │                                                                          │
 * │  `isFormField` answers true for SELECT, so `mapKey` returns `null` and    │
 * │  the key is left to the control. In a text input that is exactly right:   │
 * │  a bare key there is a character somebody typed. A `<select>` has no      │
 * │  character to type, so "left to the control" means Chromium's TYPE-AHEAD  │
 * │  — which matches an option by its LEADING CHARACTERS and fires a trusted  │
 * │  `change`. The toolbar's depth control is labelled `2 levels` …           │
 * │  `6 levels`, so a press of `2` — this map's own shortcut for the Kind     │
 * │  colour mode — silently set Detail to 2, persisted it to `prefs.json`     │
 * │  and relaid the whole map. Every design review since was done against     │
 * │  screenshots one level shallower than the product opens at.               │
 * │  `[verified: run 2026-08-18 — reproduced in Chromium over CDP with        │
 * │  trusted key events: bare `2` on a focused `<select>` fires `change`      │
 * │  and moves the value; `4`, `5` and `6` do the same]`                      │
 * │                                                                          │
 * │  ⚠️ THE ANSWER IS NOT TO DROP SELECT FROM `isFormField`. That control     │
 * │  must keep its arrows, Home/End, Return, Escape and its popup — and a     │
 * │  bare ⌫ inside it must NOT stage a folder for deletion, which is exactly  │
 * │  what narrowing that predicate would do. The map still stands down; the   │
 * │  CONTROL is handed the short list of keys it has to give back.            │
 * │                                                                          │
 * │  ⚠️ THE LIST IS THE TWO DIGITS, AND SPACE IS A DELIBERATE OMISSION RATHER │
 * │  THAN AN OVERSIGHT. This map claims exactly three bare printable keys     │
 * │  outside a form field — space, `1` and `2` — and                          │
 * │  `renderer-keymap.test.ts` ENUMERATES the whole printable range rather    │
 * │  than trusting that sentence. Space on a focused `<select>` opens the     │
 * │  popup: it is the platform's universal "activate the focused control",    │
 * │  and claiming it would break the native behaviour this toolbar is built   │
 * │  out of. It is also the one whose native outcome is VISIBLE — a menu      │
 * │  appears and one Escape puts it back — while the digits' native outcome   │
 * │  is a silent, persisted relayout. The line is drawn at "silent and        │
 * │  stateful", not at "printable".                                          │
 * │                                                                          │
 * │  ⚠️ NEVER CALL THIS FROM A CONTROL THAT CAN RECEIVE TEXT. In the ⌘F       │
 * │  filter `2` is the character `2`, which is the whole point of the         │
 * │  form-field rule, and this function would undo it.                        │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function mapKeyInNativeControl(chord: KeyChord): KeyAction | null {
  // ⚠️ ALL FOUR MODIFIERS REFUSED HERE TOO, RATHER THAN LEANING ON `mapKey`'S
  // GUARDS. This is called DIRECTLY from a control's keydown handler, so
  // nothing upstream has filtered anything: ⌘2 is a tab chord on the platform,
  // ⇧2 is `"` on a UK layout and `@` on a US one, ⌥2 is a character too, and
  // ⌃2 is a control code. A control that swallowed those would be stealing
  // keys this map has never claimed.
  if (chord.metaKey === true || chord.ctrlKey === true) return null;
  if (chord.altKey === true || chord.shiftKey === true) return null;
  switch (chord.key) {
    case '1':
      return 'colour-size';
    case '2':
      return 'colour-kind';
    default:
      return null;
  }
}

/**
 * Resolve a keystroke.
 *
 * ⚠️ AN UNEXPECTED MODIFIER IS `null`, NOT A MATCH. ⌃↑ is Mission Control and
 * ⌥↑ is a system text binding; matching them because the base key is in our
 * table would steal a chord the user's Mac already owns, and shift-modified
 * chords are left free on purpose so the map has somewhere to grow. This is
 * checked first, before anything else, so no branch below can forget it.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ SHIFT HAS EXACTLY ONE EXCEPTION AND ⌥ NOW HAS EXACTLY ONE TOO, AND    │
 * │  BOTH ARE NARROWED TO A NAMED KEY RATHER THAN OPENED IN GENERAL.         │
 * │                                                                          │
 * │  Shift+F10 is the platform-independent keyboard spelling of a right-      │
 * │  click, and it is the ONLY shifted chord this map claims. ⌥⌫ is the       │
 * │  Phase 4 addition — remove from the bin, the twin of ⌫ — and it is the    │
 * │  only ⌥ chord. Both guards are therefore written as "refused unless the   │
 * │  key is X" rather than by dropping the test and letting each branch       │
 * │  remember, which is how ⇧⌘R, ⇧↓ or ⌥↑ would quietly start meaning         │
 * │  something. The rows in `renderer-keymap.test.ts` that assert ⇧↓, ⇧⌘R,    │
 * │  ⇧⌘[, ⌥↑ and ⌥⌘⌫ stay free are unaffected, and that is the point of       │
 * │  narrowing.                                                              │
 * └───────────────────────────────────────────────────────────────────────────┘
 */
export function mapKey(chord: KeyChord, context: KeyContext): KeyAction | null {
  if (chord.ctrlKey === true) return null;
  if (chord.altKey === true && !isOptionBackspace(chord)) return null;
  if (chord.shiftKey === true && chord.key !== 'F10') return null;

  const key = chord.key;
  const onResult = context.screen === 'result';
  const inField = context.inFormField === true;

  if (chord.metaKey === true) {
    // ⚠️ THE FOUR CHORDS THAT SURVIVE A FOCUSED FORM FIELD, RESOLVED FIRST AND
    // SEPARATELY. None of them is a macOS text-editing binding, so a user
    // typing in the ⌘F filter can still rescan, open a folder, open settings,
    // or press ⌘F again to reselect what they typed. See `inFormField`.
    switch (key) {
      // ⌘O and ⌘, are the two that work from EITHER screen: opening a folder to
      // scan is how you get from the picker to a result, and settings are
      // settings.
      case 'o':
      case 'O':
        return 'scan-folder';
      case ',':
        return 'settings';
      case 'r':
      case 'R':
        return onResult ? 'rescan' : null;
      case 'f':
      case 'F':
        return onResult && !surfaceOwnsFocus(context) ? 'focus-filter' : null;
      default:
        break;
    }

    // Everything else a ⌘ can spell here is something a macOS text view already
    // owns while a field has focus: ⌘⌫ deletes to the start of the line, ⌘↑
    // jumps to the top of the document, ⌘[ and ⌘] are outdent and indent in
    // every editor the user has.
    if (inField) return null;

    switch (key) {
      // ⌘[ / ⌘] are back and forward everywhere on the platform. None of the
      // ⌘-chords in this map are DriveShark inventions and none may be
      // redefined for internal consistency (`docs/accessibility.md`).
      case '[':
        return onResult ? 'history-back' : null;
      case ']':
        return onResult ? 'history-forward' : null;
      // ⚠️ CHECKED BEFORE THE BARE ARROWS BELOW. ⌘↑ is Finder's enclosing
      // folder; bare ↑ is a sibling move. Testing the base key first would make
      // ⌘↑ move the cursor and never reach here.
      case 'ArrowUp':
        return onResult ? 'enclosing-folder' : null;
      // ⚠️ ⌘↓ IS THE TWIN OF ⌘↑ AND NOT THE TWIN OF ↓. Both ⌘-arrows are
      // LAYOUT-level zooms — they move the map's root — while the bare arrows
      // move a cursor. Reading ⌘↓ as "the down key, faster" is what would make
      // it descend into whatever is highlighted; it descends into the LARGEST
      // child, which is the one move a disk-space tool always wants.
      case 'ArrowDown':
        return onResult ? 'descend-largest' : null;
      case 'Backspace':
        return onResult ? 'collect' : null;
      default:
        return null;
    }
  }

  // ⚠️ ESCAPE IS RESOLVED BEFORE THE RESULT-SCREEN GUARD BELOW, AND IT MOVED UP
  // HERE FOR ONE REASON: ⌘, OPENS SETTINGS FROM THE PICKER. Leaving Escape in
  // the switch below made it unreachable on the picker screen, which was correct
  // while every escapable surface lived on the result screen and became a bug
  // the moment one of them did not — a settings sheet over the volume list that
  // Escape declined to close. `escapeMeans` owns the whole chain, including the
  // screen test, so there is exactly one place the order is written down.
  //
  // ⚠️ AND IT IS RESOLVED BEFORE THE FORM-FIELD GUARD TOO. Escape is never a
  // character, so there is nothing for a field to lose — and the field that
  // wants it takes it first anyway, in its own handler
  // (`views/toolbar.ts`'s `escapeInFilter`, which stops propagation before this
  // map is ever consulted). Suppressing it here would mean a field that forgot
  // to swallow left the user with an Escape that did nothing at all.
  if (key === 'Escape') return escapeMeans(context);

  // A bare key inside a form field is a character the user typed. This is the
  // guard that keeps ⌫ from staging a folder for deletion mid-word.
  if (inField) return null;

  // Everything below needs a tree to act on.
  if (!onResult) return null;

  switch (key) {
    // ⚠️ THE ARROWS ARE THE ONE PLACE THIS MAP ANSWERS TWO DIFFERENT THINGS FOR
    // ONE CHORD, AND `treeHasFocus` IS THE WHOLE OF THE DIFFERENCE. With the
    // tree focused they walk the LIST — `docs/tasks.md` P1.3: a VoiceOver user
    // navigates the hierarchy without touching the chart, and doing that
    // through re-roots would animate a 350 ms morph on every arrow press.
    // Reaching the document handler instead, they move the map's own cursor to
    // the nearest tile in that direction. Read the box on `treeHasFocus` before
    // touching the polarity of these four lines.
    case 'ArrowUp':
      return context.treeHasFocus === false ? 'nav-up' : 'focus-prev';
    case 'ArrowDown':
      return context.treeHasFocus === false ? 'nav-down' : 'focus-next';
    case 'ArrowRight':
      return context.treeHasFocus === false ? 'nav-right' : 'descend';
    case 'ArrowLeft':
      return context.treeHasFocus === false ? 'nav-left' : 'ascend';
    case 'Enter':
      return 'reroot';
    // `KeyboardEvent.key` for the space bar is a single space character.
    case ' ':
      return 'preview';
    // ⚠️ THE BARE ⌫ IS THE DESTRUCTIVE-LOOKING ONE AND IT IS STILL ONLY
    // STAGING. Nothing in this product deletes without the collector and its
    // second confirmation; ⌫ puts the subject in the bin and ⌥⌫ takes it out
    // again, which is the pair the map was missing — there was no keyboard way
    // to UNDO a ⌘⌫ before Phase 4.
    case 'Backspace':
      return chord.altKey === true ? 'uncollect' : 'collect';
    // The two colour modes, as the toolbar shows them left to right. Bare
    // digits, guarded by the form-field rule above: `1` typed into the ⌘F
    // filter is the character `1`.
    //
    // ⚠️ DELEGATED SO THE PAIR IS WRITTEN IN EXACTLY ONE PLACE.
    // `mapKeyInNativeControl` is what `views/toolbar.ts` asks on the depth
    // control's own keydown, and a second copy of these two lines living over
    // there is precisely how the two would drift — which is a longer way of
    // describing the bug that made the function necessary.
    case '1':
    case '2':
      return mapKeyInNativeControl(chord);
    // ⚠️ THE TWO KEYBOARD SPELLINGS OF A RIGHT-CLICK, AND BOTH ARE HERE BECAUSE
    // `docs/accessibility.md` NAMES BOTH: "nothing binds Shift+F10 or the
    // Context Menu key". Shift+F10 is the one every keyboard can produce;
    // `ContextMenu` is the dedicated key, which a full-size keyboard has and a
    // laptop does not. Binding only the second would close the finding on paper
    // and leave it open on the hardware most of this app's users have.
    case 'F10':
      // Bare F10 belongs to the system. Only the shifted chord is ours, and the
      // guard at the top of this function is what lets it get this far.
      return chord.shiftKey === true ? 'context-menu' : null;
    case 'ContextMenu':
      return 'context-menu';
    default:
      return null;
  }
}

/**
 * Escape, ordered — and the order is the whole design.
 *
 * `docs/accessibility.md`: "One key, six meanings, resolved by what is currently
 * open: the context menu, then the confirm sheet, then settings, then the
 * preview, then up a level, then back to the picker. The user never has to know
 * which will happen, because the answer is always 'undo the most recent thing
 * that put me here'. A separate key for each would be six keys to learn for one
 * intention."
 *
 * ⚠️ SIX MEANINGS BECAME EIGHT IN PHASE 4, AND THE TWO NEW ONES SIT WHERE THE
 * RULE PUTS THEM RATHER THAN AT THE END. The treemap added a filter and a
 * selection, and both are things the user PUT THERE — so by "undo the most
 * recent thing", both come before "go up a level", which undoes a navigation
 * that happened earlier. The filter goes before the selection because it is the
 * cheaper of the two to rebuild — retyping a few letters against re-clicking a
 * set of tiles — and one press of a key should never be able to destroy the
 * more expensive one while the less expensive one is still up. Two presses
 * clear both, in that order. The order itself is ruled
 * (`docs/briefs/treemap-context.md`, ruling 4) and is not the code's to choose.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  ⚠️ THE ORDER IS BY RECENCY OF ARRIVAL, NOT BY IMPORTANCE, AND THAT IS    │
 * │  WHAT MAKES IT PREDICTABLE WITHOUT BEING LEARNED.                        │
 * │                                                                          │
 * │  A modal can only have been put there after the thing underneath it, so  │
 * │  "the most recent thing" and "the topmost surface" are the same answer.  │
 * │  Reordering these on any other principle — closing the preview before a  │
 * │  menu that was opened over it, say — produces a key that dismisses       │
 * │  something the user is not looking at.                                   │
 * │                                                                          │
 * │  ⚠️ THE THREE MODAL BRANCHES COME BEFORE THE SCREEN TEST. Settings opens │
 * │  from either screen (⌘,), so a chain that tested `screen === 'result'`   │
 * │  first would answer `null` for an open sheet on the picker. The menu and │
 * │  the confirm sheet are result-screen surfaces today and are checked      │
 * │  unconditionally anyway: a flag that is only ever true on one screen     │
 * │  costs nothing to honour on both, and it means this function stays       │
 * │  correct if either of them ever becomes reachable from the picker.       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Split out and exported so the ordering is asserted directly rather than
 * through six `mapKey` calls that could each pass for the wrong reason.
 */
export function escapeMeans(context: KeyContext): KeyAction | null {
  if (context.menuOpen === true) return 'close-menu';
  if (context.sheetOpen === true) return 'close-sheet';
  if (context.settingsOpen === true) return 'close-settings';
  if (context.screen !== 'result') return null;
  if (context.previewOpen) return 'close-preview';
  // ⚠️ THE TWO LINKS THE TREEMAP ADDED, AND THEY ARE OPTIONAL FOR THE SAME
  // REASON THE MODAL FLAGS ARE: a caller that has not been updated says nothing
  // and gets exactly the chain it got before, so this extension cannot have
  // changed behaviour anywhere it has not been wired.
  if (context.filterActive === true) return 'clear-filter';
  if (context.hasSelection === true) return 'clear-selection';
  if (!context.atRoot) return 'up';
  return 'to-picker';
}
