/**
 * renderer-element-contract.test.ts — the markup and the code agree about what
 * exists.
 *
 * Two rules, and the second is what makes the first enforceable:
 *
 *   1. `index.html`'s ids and `element-ids.ts`'s `IDS` match IN BOTH
 *      DIRECTIONS.
 *   2. `getElementById` appears in exactly one file — `views/dom.ts`.
 *
 * ┌───────────────────────────────────────────────────────────────────────────┐
 * │  WHY THE SECOND DIRECTION OF RULE 1 IS THE ONE WORTH A TEST              │
 * │                                                                          │
 * │  An id in IDS that the markup lacks throws at boot, loudly, naming the   │
 * │  id — `el()` is fatal on purpose and `views/dom.ts` argues why.          │
 * │                                                                          │
 * │  An id in the MARKUP that IDS lacks is silent forever. It is an element  │
 * │  nothing can look up: a design pass renames a hook, the JavaScript keeps │
 * │  reaching for the old one, and one part of the UI simply stops updating  │
 * │  with no error anywhere. That is the failure this file exists for, and   │
 * │  it is the failure a human reviewer is worst at catching, because both   │
 * │  halves look correct on their own.                                       │
 * └───────────────────────────────────────────────────────────────────────────┘
 *
 * Text-based rather than DOM-based: there is no jsdom in this suite and there
 * does not need to be. The question is what the FILES say, and a regex over the
 * markup answers it without a browser and without a second rendering engine's
 * opinion about what the markup means.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IDS } from '../src/renderer/element-ids.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rendererDir = path.join(here, '..', 'src', 'renderer');
const html = readFileSync(path.join(rendererDir, 'index.html'), 'utf8');

/** Strip HTML comments, so an id mentioned in prose is never evidence. */
const markup = html.replace(/<!--[\s\S]*?-->/g, '');

/** The same, for TypeScript. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Every `id="…"` the markup actually places. */
function markupIds(): string[] {
  return [...markup.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string);
}

/**
 * The markup of one `<div id="…">` and everything inside it.
 *
 * ⚠️ COUNTS `<div>`s RATHER THAN PARSING, which is the same bargain the top of
 * this file makes: the question is what the FILE says, and a regex answers it
 * without a second rendering engine's opinion. It is exact for the two chrome
 * bars because every wrapper inside them is a `<div>` — the elements that are
 * not (`<nav>`, `<p>`, `<footer>`, `<select>`, `<input>`) are leaves. A future
 * nested non-div CONTAINER would need this to grow; it would fail loudly rather
 * than quietly, because the block would end early and the id it was looking for
 * would be missing.
 */
function divBlock(id: string): string {
  const open = markup.indexOf(`<div id="${id}"`);
  expect(open, `index.html places no <div id="${id}">`).toBeGreaterThan(-1);
  let depth = 0;
  let at = open;
  while (at < markup.length) {
    const nextOpen = markup.indexOf('<div', at + 1);
    const nextClose = markup.indexOf('</div>', at + 1);
    if (nextClose === -1) break;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth += 1;
      at = nextOpen;
      continue;
    }
    if (depth === 0) return markup.slice(open, nextClose + '</div>'.length);
    depth -= 1;
    at = nextClose;
  }
  throw new Error(`<div id="${id}"> is never closed`);
}

/** Every `.ts` file under `src/renderer`, recursively. */
function rendererFiles(dir = rendererDir): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    // ⚠️ `styles/` AND `assets/` ARE ANOTHER AGENT'S TREE and contain no
    // TypeScript. Skipping them keeps this test from ever having an opinion
    // about files it does not own.
    if (entry === 'styles' || entry === 'assets') continue;
    if (statSync(full).isDirectory()) found.push(...rendererFiles(full));
    else if (entry.endsWith('.ts')) found.push(full);
  }
  return found;
}

describe('the element contract', () => {
  it('places every id that IDS declares', () => {
    const placed = new Set(markupIds());
    for (const [key, id] of Object.entries(IDS)) {
      expect(placed, `IDS.${key} ("${id}") is not in index.html — el() would throw at boot`).toContain(
        id,
      );
    }
  });

  it('declares every id the markup places', () => {
    const declared = new Set<string>(Object.values(IDS));
    for (const id of markupIds()) {
      expect(
        declared,
        `index.html places #${id}, which IDS does not declare — nothing can ever look it up`,
      ).toContain(id);
    }
  });

  it('places each id exactly once', () => {
    // A duplicate id makes `getElementById` return whichever came first, which
    // is a rendering that silently updates the wrong element.
    const ids = markupIds();
    expect(new Set(ids).size, `duplicate ids: ${ids.join(', ')}`).toBe(ids.length);
  });

  it('has no duplicate values in IDS itself', () => {
    const values = Object.values(IDS);
    expect(new Set(values).size).toBe(values.length);
  });
});

describe('getElementById', () => {
  it('appears in views/dom.ts and nowhere else', () => {
    // The rule that makes the element contract enforceable: `el()` is typed
    // over `ElementId`, so every lookup that goes through it is an id the
    // contract knows about — and one that does not is, by construction, one it
    // does not.
    const offenders = rendererFiles()
      .filter((file) => readFileSync(file, 'utf8').includes('getElementById('))
      .map((file) => path.relative(rendererDir, file));
    expect(offenders).toEqual([path.join('views', 'dom.ts')]);
  });

  it('is called with an ElementId rather than a string literal', () => {
    const dom = readFileSync(path.join(rendererDir, 'views', 'dom.ts'), 'utf8');
    expect(dom).toContain('getElementById(id)');
    expect(dom).not.toMatch(/getElementById\('/);
  });
});

describe('the renderer boundary', () => {
  it('lets no view import the IPC contract', () => {
    // ⚠️ `main.ts` IS THE ONLY FILE THAT TOUCHES THE BOUNDARY. A view that
    // imported `shared/ipc.ts` is a view that can be handed a channel name, and
    // then the boundary is wherever somebody last remembered it.
    // `views/contracts.ts` is the seam, and it imports only the store.
    for (const file of rendererFiles(path.join(rendererDir, 'views'))) {
      const source = stripComments(readFileSync(file, 'utf8'));
      expect(source, `${path.basename(file)} imports the IPC contract`).not.toMatch(
        /from '\.\.\/\.\.\/shared\/ipc\.js'/,
      );
    }
  });

  it('touches window.driveshark in exactly one file', () => {
    // ⚠️ COMMENTS ARE STRIPPED FIRST, AND THAT IS NOT A LOOPHOLE. Several of
    // these files EXPLAIN the boundary — `views/contracts.ts`'s header says
    // main.ts is the only file that touches `window.driveshark` — and a test
    // that counted prose would make documenting a rule a violation of it.
    const offenders = rendererFiles()
      .filter((file) => stripComments(readFileSync(file, 'utf8')).includes('window.driveshark'))
      .map((file) => path.relative(rendererDir, file));
    expect(offenders).toEqual(['main.ts']);
  });
});

describe('the markup', () => {
  it('carries the CSP, with every directive the contract fixes', () => {
    // The second line of defence behind the paths rule. `connect-src 'self'` is
    // the one that makes a leaked path unexploitable: even a script that
    // somehow ran in this page has nowhere to send what it found.
    const csp = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html);
    expect(csp, 'the CSP meta tag is missing').not.toBeNull();
    const policy = (csp?.[1] ?? '').replace(/\s+/g, ' ').trim();

    expect(policy).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: driveshark-icon:; connect-src 'self'; font-src 'self'; " +
        "object-src 'none'; base-uri 'none'; form-action 'none'",
    );
  });

  it('grants the icon scheme in img-src rather than letting it bypass the CSP', () => {
    // main/icon-protocol.ts sets `bypassCSP: false` emphatically, because a
    // scheme that punched through the policy would be a hole in the thing being
    // defended. The two halves of that decision are asserted together.
    expect(html).toContain('img-src');
    expect(html).toContain('driveshark-icon:');
    const protocolSource = readFileSync(
      path.join(here, '..', 'src', 'main', 'icon-protocol.ts'),
      'utf8',
    );
    expect(protocolSource).toContain('bypassCSP: false');
    expect(protocolSource).toContain('supportFetchAPI: false');
    expect(protocolSource).toContain('corsEnabled: false');
  });

  it('links the design agent"s stylesheet entry point, and only that', () => {
    const links = [...html.matchAll(/<link[^>]+href="([^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual(['./styles/index.css']);
  });

  it('loads no remote anything', () => {
    // docs/design.md: three faces, all self-hosted, "no webfont CDN, in a
    // product that has no network dependency at all". The CSP already forbids
    // it; this catches the markup that would have to be deleted to satisfy it.
    expect(markup).not.toMatch(/https?:\/\//);
    expect(markup).not.toMatch(/\/\/(?:fonts|cdn|unpkg|jsdelivr)\./);
  });

  it('has the landmarks a screen reader navigates by', () => {
    // docs/accessibility.md: the inspector TREE is the accessibility surface,
    // not the chart, so a user has to be able to jump to it directly.
    expect(markup).toMatch(/<main>/);
    expect(markup).toMatch(/<aside id="inspector"/);
    expect(markup).toMatch(/<nav id="breadcrumb"/);
    expect(markup).toMatch(/<footer id="collector-tray"/);
  });

  it('keeps the markup canvas-free, and the chart view owns role="img"', () => {
    // Phase 2 retired the static canvas: the chart view builds its two
    // canvases (base + hover overlay) at mount, because one markup canvas
    // cannot express the two-layer design. The accessibility contract moved
    // with it — a recorded divergence from the research, not an oversight:
    // there is no supported path to publishing thousands of positioned
    // accessibility elements over a canvas in Chromium, so the tiles publish
    // nothing and the inspector tree carries the whole burden. This test
    // pins both halves: no canvas may reappear in the markup, and the chart
    // source must still label exactly one image for the pair. The chart view
    // has been views/treemap.ts since the cut removed the sunburst.
    expect(/<canvas[^>]*>/.exec(markup)).toBeNull();
    const chartSource = readFileSync(
      path.join(rendererDir, 'views', 'treemap.ts'),
      'utf8',
    );
    expect(chartSource).toContain("'img'");
    expect(chartSource).toContain('aria-label');
    expect(chartSource).toContain('aria-hidden');
  });

  it('has exactly one live region, and it is polite by default', () => {
    // ONE announcer, polite and debounced. An announcer wired to the hover
    // model produces continuous speech that makes the app unusable rather than
    // accessible; assertive is reserved for the outcome of a deletion.
    const regions = [...markup.matchAll(/aria-live="(\w+)"/g)].map((m) => m[1]);
    expect(regions).toEqual(['polite']);
  });

  it('runs no inline script, which the CSP would refuse anyway', () => {
    expect(markup).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  });

  it('carries no emoji, the one suite rule with no exceptions', () => {
    // ⚠️ COMMENTS ARE ALREADY STRIPPED, WHICH IS WHAT MAKES THIS TESTABLE AT
    // ALL: AGENTS.md permits U+26A0 as a callout marker in comments and
    // forbids every emoji in anything user-facing, and this file's `markup` is
    // exactly the user-facing half. The ⌘ in the filter placeholder is U+2318,
    // a keyboard symbol rather than a pictograph, and passes this deliberately.
    expect(markup).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe('the treemap"s chrome', () => {
  const toolbar = divBlock('toolbar');
  const statusBar = divBlock('status-bar');
  const titlebar = divBlock('titlebar');

  it('merges the toolbar into the titlebar, so the window has ONE bar of chrome', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THIS ASSERTION IS THE OPPOSITE OF THE ONE IT REPLACED, AND THE    │
    // │  REASON IS WORTH READING RATHER THAN THE FACT.                        │
    // │                                                                      │
    // │  It used to say the toolbar had to be INSIDE `#screen-result`,        │
    // │  because "a bar outside it would still be on screen on the PICKER".   │
    // │  That was true of the markup and false of the app: `views/toolbar.ts` │
    // │  sets `hidden` from `state.screen` on every render, so what keeps the │
    // │  bar off the picker is the VIEW and never was the nesting. The old    │
    // │  test was asserting a mechanism that was not the mechanism — and the  │
    // │  price of it was two stacked 44px strips over a map whose whole       │
    // │  argument is that every pixel is a file.                              │
    // │                                                                      │
    // │  So the nesting flipped and the guarantee moved to where it always    │
    // │  lived. Both halves are pinned below.                                 │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(titlebar, 'the toolbar is not inside #titlebar').toMatch(/<div id="toolbar"/);

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ AND THE BAR NOW HOLDS THE TOOLBAR AND NOTHING ELSE. The retired  │
    // │  assertion is kept as prose because its RULE outlived its subject.    │
    // │                                                                      │
    // │  IT READ: "the version is LAST in the bar, in source and therefore    │
    // │  in reading order. index.html forbids a CSS `order` that would        │
    // │  disagree with it: a bar a screen-reader user hears in a different    │
    // │  sequence from the one on screen is two bars." The rule still binds   │
    // │  and index.html still states it; there is simply no second element    │
    // │  left to order against the first.                                     │
    // │                                                                      │
    // │  `<span id="app-version">` went because the design review found a     │
    // │  build number in the user's chrome on every screen — needed once, by  │
    // │  somebody reporting a problem, and never otherwise — and because it   │
    // │  was About's only trigger, which nobody could be expected to guess.   │
    // │  Neither job was dropped: the NUMBER is in `views/about.ts` and       │
    // │  `renderer-fda-copy.test.ts` pins that it is printed; the ROUTE is a  │
    // │  settings-sheet row, pinned in the same file. This clause is what     │
    // │  stops the chip coming back by habit.                                 │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(titlebar, 'the version chip is back in the titlebar').not.toMatch(/id="app-version"/);
    expect(markup, 'the version chip is back somewhere else').not.toMatch(/id="app-version"/);
  });

  it('keeps the toolbar off the picker by hiding it, which is where that rule lives', () => {
    // The other half of the flip above. A source test because the mechanism is
    // a control flow rather than a shape — the same bargain
    // `renderer-chrome.test.ts` makes for the depth control's sync.
    const source = readFileSync(path.join(rendererDir, 'views', 'toolbar.ts'), 'utf8');
    expect(source).toContain("bar.hidden = state.screen !== 'result'");
    // And the markup carries the boot state, for the one frame before the first
    // render — without it the app opens on the picker showing an empty control
    // strip inside a titlebar that is visible on every screen.
    expect(toolbar).toMatch(/\shidden\b/);
  });

  it('puts the trail above the map it describes, in a row of its own', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE TRAIL HAS MOVED TWICE AND THIS IS THE THIRD SHAPE, RECORDED   │
    // │  RATHER THAN RE-BASELINED.                                            │
    // │                                                                      │
    // │  It was free on the result screen, then a region of the 40px status   │
    // │  bar, and is now a 34px row above the map. The middle version's       │
    // │  argument held — a bar nested in a bar draws two hairlines — and was  │
    // │  not the whole sentence: it put a variable-width TRAIL and a          │
    // │  variable-width BIN in one line, and `--bin-chip-max` /               │
    // │  `--bin-reason-max` in styles/ are the receipt, two caps that exist   │
    // │  only because a staged file name could walk the breadcrumb out of the │
    // │  window.                                                              │
    // │                                                                      │
    // │  ABOVE the map rather than below it, because a path is read before    │
    // │  the thing it addresses — and because for this one region the tab     │
    // │  order and the picture then agree.                                    │
    // └───────────────────────────────────────────────────────────────────────┘
    const row = markup.indexOf('class="crumb-row"');
    expect(row, 'index.html places no .crumb-row').toBeGreaterThan(-1);
    expect(row).toBeGreaterThan(markup.indexOf('id="toolbar"'));
    expect(row).toBeLessThan(markup.indexOf('id="chart"'));

    // The <nav> is IN it, and is no longer in the status bar. Both halves,
    // because a trail that appeared in two places would pass either one alone.
    expect(markup.indexOf('id="breadcrumb"')).toBeGreaterThan(row);
    expect(markup.indexOf('id="breadcrumb"')).toBeLessThan(markup.indexOf('id="chart"'));
    expect(statusBar, 'the trail is still in the status bar').not.toMatch(/id="breadcrumb"/);

    // ⚠️ AN id AND A CLASS, AND NEITHER IS REDUNDANT — the `#status-banner`
    // rule one element down. The id is what puts the lookup inside the element
    // contract (`el()`, fatal on a rename), so a renamed row cannot leave the ↑
    // control and the context read-out silently unbuilt; the class is what
    // `styles/` targets, so the row is not styled through an id selector no
    // class rule can outrank.
    expect(markup).toMatch(/<div id="breadcrumb-row" class="crumb-row"/);
  });

  it('puts the map, the docked band and the status bar on the result screen, in that order', () => {
    // Still not a style point for these three: the band and the status bar
    // describe the map, and either one outside `#screen-result` would be on
    // screen on the PICKER — chrome about a map that is not there, in a strip
    // a screen-reader user can still land in.
    const order = ['screen-result', 'chart', 'status-bar'].map((id) =>
      markup.indexOf(`id="${id}"`),
    );
    for (const at of order) expect(at).toBeGreaterThan(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(markup.indexOf('id="status-bar"')).toBeLessThan(markup.indexOf('</main>'));

    // The band sits BETWEEN them, which is the whole of its layout contract:
    // full width, under the map, over the bar.
    const band = markup.indexOf('class="status-banner"');
    expect(band, 'index.html places no .status-banner').toBeGreaterThan(-1);
    expect(band).toBeGreaterThan(markup.indexOf('id="chart"'));
    expect(band).toBeLessThan(markup.indexOf('id="status-bar"'));
  });

  it('docks the Full Disk Access notice, and leaves the other banners floating', () => {
    // ⚠️ THE FLOATING STACK IS `position: fixed` OVER THE MAP, which is right
    // for a toast and was wrong for this one: the FDA notice is a condition
    // that holds for the whole session, so it sat permanently on top of the
    // tiles it exists to explain. The band is `hidden` when empty rather than
    // relying on a `:empty` rule, because it occupies a grid row.
    expect(markup).toMatch(/<div id="status-banner"[^>]*\shidden\b/);
    // ⚠️ BOTH HOOKS, AND THEY ARE NOT REDUNDANT. The id is what puts the lookup
    // inside the element contract (`el()`, fatal on a rename); the class is what
    // `styles/` targets, so the band is not styled through an id selector no
    // class rule can outrank.
    expect(markup).toMatch(/<div id="status-banner" class="status-banner"/);

    const feedback = readFileSync(path.join(rendererDir, 'views', 'feedback.ts'), 'utf8');
    expect(feedback).toContain('el(IDS.statusBanner)');
    // ⚠️ EXACTLY ONE KEY DOCKS, AND THAT IS THE ASSERTION. `mock` and `scan`
    // and the refusal are about an attempt that has finished; this one is about
    // the map that is on screen. A second key routed here without a second band
    // would stack two notices in a slot styled for one.
    const docked = [...stripComments(feedback).matchAll(/DOCKED_KEY\b[^=\n]*=\s*'([a-z]+)'/g)].map(
      (m) => m[1],
    );
    expect(docked).toEqual(['fda']);
    expect(feedback).toContain('key === DOCKED_KEY ? dock : banners');
  });

  it('names the toolbar, because "toolbar" alone says nothing', () => {
    expect(toolbar).toMatch(/role="toolbar"/);
    expect(toolbar).toMatch(/aria-label="Chart controls"/);
  });

  it('builds the Detail and filter controls out of native elements', () => {
    // ⚠️ THE ACCESSIBILITY DESIGN OF THE BAR, PINNED. A native text `<input>`
    // and native `<button>`s arrive with the activation behaviour, the focus
    // ring, the VoiceOver announcement and the Voice Control matching already
    // correct; the div-with-a-role versions re-implement all four and get some
    // of them wrong. `docs/accessibility.md` records the bar this product is
    // held to — the incumbent's main window exposes four accessibility elements
    // in total.
    //
    // ⚠️⚠️ THE DEPTH CONTROL WAS A `<select>` AND IS NOW TWO `<button>`s, and
    // the native-elements rule is what survived the change rather than what
    // caused it. What is GIVEN UP is real and is named so nobody re-derives it
    // as a bug: the popup, the type-ahead, and the arrow keys, all of which the
    // platform gave the select for free. The type-ahead is the one that had to
    // go — gotcha 22 — and the other two went with the control.
    expect(toolbar).toMatch(/<button[^>]*\sid="depth-less"/s);
    expect(toolbar).toMatch(/<button[^>]*\sid="depth-more"/s);
    expect(toolbar).not.toMatch(/<select/);
    expect(toolbar).toMatch(/<input\s[^>]*id="filter-field"/);
    expect(toolbar).toMatch(/type="text"/);
    expect(toolbar).toMatch(/aria-label="Filter by name"/);
  });

  it('names the Detail stepper on the GROUP, and each end by its verb', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ A RECORDED REVERSAL, AND THE ARGUMENT IT REVERSES WAS RIGHT.     │
    // │  THIS ROW USED TO ASSERT A VISIBLE `<label for="depth-control">`,      │
    // │  AND THAT ASSERTION'S OWN REASONING IS KEPT BECAUSE NOTHING REFUTED    │
    // │  IT — the control it was about simply stopped existing.                │
    // │                                                                      │
    // │  IT READ: "the design review found the depth control cryptic: a popup │
    // │  reading a bare number, named only in the accessibility tree, beside  │
    // │  a map with nothing else on the bar to say what the number was FOR.   │
    // │  A visible <label> that IS the accessible name fixes both at once —   │
    // │  it gives sighted users the word, gives Voice Control a target that   │
    // │  matches what is printed, and deletes the class of bug where the      │
    // │  invisible name and the visible control drift apart."                 │
    // │                                                                      │
    // │  WHY IT WAS REVERSED (user decision 2026-08-18, BooksyBear's zoom      │
    // │  ported): `-`/`+` is the idiom for a quantity and needs no legend, so  │
    // │  the word had nothing left to explain. ⚠️ THE COST IS THAT THE NAME    │
    // │  IS INVISIBLE AGAIN — it is `aria-label` on the group — AND THAT THE   │
    // │  VALUE IS NOT ON SCREEN AT ALL. Both were accepted with the           │
    // │  alternative on the table; `views/toolbar.ts` holds the full argument. │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(toolbar).toMatch(/<div id="depth-control"[^>]*role="group"/);
    expect(toolbar).toMatch(/<div id="depth-control"[^>]*aria-label="Detail"/);
    // ⚠️ AND NO `<label for>` MAY COME BACK ALONGSIDE IT. An element carrying
    // both a `<label>` and an `aria-label` takes the aria-label and IGNORES the
    // label — gotcha 15(a), the failure that looks exactly like success.
    expect(toolbar).not.toMatch(/<label[^>]*\sfor="depth-control"/);

    // Each end names its VERB, not its glyph. "Minus" would describe the
    // picture; the listener needs the outcome.
    expect(toolbar).toMatch(/id="depth-less"[\s\S]*?aria-label="Less detail"/);
    expect(toolbar).toMatch(/id="depth-more"[\s\S]*?aria-label="More detail"/);
    // A `title` as well, because these are the only controls on the bar with no
    // word in them at all — a pointer user has nothing else to ask.
    expect(toolbar).toMatch(/id="depth-less"[\s\S]*?title="Less detail"/);
    expect(toolbar).toMatch(/id="depth-more"[\s\S]*?title="More detail"/);
  });

  it('gives the read-out a role that MAY be named, and a label that says the stop', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ GOTCHA 15(b), AND THIS REPO HAS NOW HIT THAT FAMILY FOUR TIMES.  │
    // │  A bare `<span>` computes to `role="generic"`, which is                │
    // │  NAME-PROHIBITED: an `aria-label` on it is present, testable and       │
    // │  SILENTLY IGNORED. The same mistake once silenced two volume-space     │
    // │  rows for a whole phase.                                              │
    // │                                                                      │
    // │  ⚠️ AND IT MATTERS MORE HERE THAN ANYWHERE IT HAS BITTEN BEFORE: this  │
    // │  label is the ONLY statement of the current depth in the product. The  │
    // │  glyph is identical at all five stops and no number is rendered, so a  │
    // │  prohibited role here does not degrade the announcement — it deletes   │
    // │  the value outright, for everyone, with the control still looking      │
    // │  perfect on screen.                                                    │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(toolbar).toMatch(/<span id="depth-level"[^>]*role="img"/);
    expect(toolbar).toMatch(/<span id="depth-level"[^>]*aria-label="\d+ levels"/);

    // ⚠️ AND THE GLYPHS THEMSELVES SAY NOTHING. Three `<svg>`s inside three
    // named elements; any one of them reaching the accessibility tree would put
    // an unnamed graphic beside a named control.
    const svgs = toolbar.match(/<svg\b/g) ?? [];
    expect(svgs).toHaveLength(3);
    const hidden = toolbar.match(/aria-hidden="true"/g) ?? [];
    expect(hidden.length).toBeGreaterThanOrEqual(3);
    const unfocusable = toolbar.match(/focusable="false"/g) ?? [];
    expect(unfocusable).toHaveLength(3);
  });

  it('puts the bar"s controls in the order the mock reads them', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THIS IS WHAT MAKES THE DRAGGABLE GAP A ONE-LINE CSS CHANGE.        │
    // │                                                                      │
    // │  The bar reads volume / Detail: + depth / [drag surface] / filter —   │
    // │  it had a `modes` segment between the first two until 2026-08-23 —    │
    // │  filter, and EXACTLY ONE child may carry `margin-left: auto` — two    │
    // │  auto margins in a flex row split the free space rather than          │
    // │  stacking, so a second one does not "also push right", it strands     │
    // │  whatever carries it. Which child holds it is therefore the whole of  │
    // │  where the gap falls, and `styles/` can move it freely ONLY while     │
    // │  source order already matches the picture.                            │
    // │                                                                      │
    // │  index.html states the rule ("source order is reading order and is    │
    // │  also visual order") and forbids a CSS `order` that would disagree —  │
    // │  a bar a screen-reader user hears in a different sequence from the    │
    // │  one on screen is two bars. Nothing was pinning the order itself, so  │
    // │  the rule was a comment and the gap was a guess.                      │
    // │                                                                      │
    // │  The volume name is not here because `views/toolbar.ts` builds it and │
    // │  PREPENDS it — `renderer-chrome.test.ts` pins that half, and the two  │
    // │  together are the whole bar. ⚠️ It used to be inserted BEFORE THE     │
    // │  MODES, which put it first only because that control happened to lead │
    // │  the markup; the control is removed with the Kind colour mode         │
    // │  (2026-08-23) and the anchor went with it.                            │
    // └───────────────────────────────────────────────────────────────────────┘
    const order = ['toolbar__depth', 'toolbar__filter'].map((hook) => toolbar.indexOf(hook));
    for (const at of order) expect(at).toBeGreaterThan(-1);
    expect(order, 'the toolbar"s controls are out of order').toEqual(
      [...order].sort((a, b) => a - b),
    );

    // ⚠️ AND NO CSS `order` ANYWHERE IN THE SHEETS, which is the other half:
    // source order only IS visual order while nothing re-sequences it. A
    // `flex-direction: row-reverse` would do the same damage, so both are
    // refused. (`order` as a substring of a border property is why this looks
    // for the declaration rather than the word.)
    const styles = readFileSync(
      path.join(rendererDir, 'styles', 'components.css'),
      'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(styles, 'a CSS `order` re-sequences a bar the markup already ordered').not.toMatch(
      /(^|[;{\s])order\s*:/,
    );
    expect(styles).not.toMatch(/flex-direction\s*:\s*(row|column)-reverse/);
  });

  it('carries the class hooks the styles agent writes against', () => {
    // The chrome class contract in docs/briefs/treemap-context.md. A renamed
    // hook here is a rule in `styles/` that matches nothing, which is the
    // silent half of the same failure this file exists for.
    // ⚠️ `toolbar__modes` WAS THE FIRST OF THREE AND IS REMOVED WITH THE KIND
    // COLOUR MODE (2026-08-23). The hook going means the RULE must go with it —
    // a rule in `styles/` that matches nothing is exactly the silent failure
    // this row exists for, in the other direction — so its absence is asserted
    // on both sides.
    for (const hook of ['toolbar__depth', 'toolbar__filter']) {
      expect(toolbar, `the toolbar is missing .${hook}`).toContain(hook);
    }
    expect(toolbar, 'the removed mode control left a class hook behind').not.toContain(
      'toolbar__mode',
    );
    for (const hook of ['status-bar__crumbs', 'status-bar__summary', 'status-bar__bin']) {
      expect(statusBar, `the status bar is missing .${hook}`).toContain(hook);
    }
  });

  it('hosts "All disks", the line and the bin in the status bar', () => {
    // ⚠️ THE MOVE IS THE ASSERTION. The collector tray kept its id when it moved
    // into the bar, which is the whole reason `views/collector.ts` goes on
    // working without a change — `el()` finds an element by id and does not care
    // where it sits. If somebody re-homes it again, this says so. "All disks"
    // arrived by the same route: `main.ts` wires it by id
    // (`el(IDS.backToPicker)`), so giving up its own grid row under the map cost
    // the wiring nothing.
    expect(statusBar).toMatch(/<button id="back-to-picker"/);
    expect(statusBar).toMatch(/<p id="scan-summary"/);
    expect(statusBar).toMatch(/<footer id="collector-tray"/);

    // ⚠️ THE TRAIL IS NOT AMONG THEM ANY MORE, AND THE RETIRED CLAUSE IS WORTH
    // MORE THAN ITS ABSENCE. It read: "'All disks' comes before the trail, which
    // is what makes it a crumb rather than a second navigation control saying
    // the same thing beside one." That reading is what the crumb row's own move
    // gave up — a trail across the top of the map cannot carry a crumb that
    // leaves the volume entirely, which is a different KIND of destination from
    // every other step in it. The adjacency went; the styling (`.crumb` rather
    // than `.btn`) stayed, because "somewhere you can go back to" is still what
    // it says. The trail's new home is pinned in its own test above.

    // And it is still a <button>. It performs an action (`actions.toPicker()`),
    // and a link that is not a link is the accessibility mistake this product
    // is being built against.
    expect(statusBar).not.toMatch(/<a[\s>][^>]*back-to-picker/);
  });

  it('has no colour-mode control at all, in the markup or anywhere else', () => {
    // ⚠️ THIS ROW INVERTED ON 2026-08-23 AND THE INVERSION IS THE ASSERTION. It
    // read `#colour-mode` is a container: `views/toolbar.ts` builds the two
    // buttons so their labels and their `aria-pressed` come from one place, and
    // markup buttons would be a second place kept in step by hand. The Kind
    // colour mode is removed by user decision, so the element is gone — and the
    // `aria-pressed` clause is kept because it is now an absence with a SECOND
    // meaning: nothing on this bar is a toggle, so an `aria-pressed` appearing
    // here would be a control nobody has argued for.
    expect(toolbar).not.toMatch(/id="colour-mode"/);
    expect(toolbar).not.toMatch(/toolbar__modes/);
    expect(toolbar).not.toMatch(/aria-pressed/);
  });
});
