/**
 * renderer-styles.test.ts — the stylesheet's structural invariants, read out of
 * the CSS as text.
 *
 * ⚠️ WHAT THIS CAN AND CANNOT PROVE, FIRST, SO NOBODY IS MISLED.
 *
 * THERE IS NO DOM IN THIS SUITE. `vitest.config.ts` sets no environment, so it
 * is node; there is no happy-dom, no jsdom and no test renderer in
 * `node_modules`; and `include` collects only `.test.ts` files under a package's
 * own `test/` directory. THERE IS NO LAYOUT ENGINE HERE: nothing below computes
 * a rectangle, resolves a cascade, or performs a hit test.
 *
 * So THIS FILE CANNOT PROVE THAT A CLICK LANDS, that an arc is the colour it
 * should be, or that the chart is legible. What it proves is narrower and still
 * worth having: that no positioned element was left to paint in tree order by
 * accident, that stacking is decided in one file rather than eighteen, that no
 * colour or shadow literal has been written somewhere nobody will think to look
 * again, and that THE ACCENT AND THE DATA-VIZ RAMP CANNOT REACH EACH OTHER —
 * which is the one invariant in this design that a reader cannot check by
 * looking at the screen, because the failure looks fine until the day somebody
 * retunes a button.
 *
 * The rest is verified by launching, which is the honest category for it, and
 * `AGENTS.md` names it as one of the three. Nothing here has been launched:
 * `packages/app` has no renderer yet. THIS SUITE IS THE ONLY EVIDENCE THESE
 * SHEETS HAVE, and it is deliberately evidence about their STRUCTURE rather than
 * about their appearance.
 *
 * ⚠️ EVERY ASSERTION RUNS AGAINST THE CSS WITH COMMENTS STRIPPED. These sheets
 * explain the traps they defend against, so the explanations necessarily quote
 * the literals the rules forbid — base.css names the chevron's hex in prose, and
 * tokens.css quotes measured `rgb(...)` values in its contrast notes. Asserting
 * over the raw text would fail the suite on its own documentation, which teaches
 * exactly the wrong lesson: delete the comment to make the test pass.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STYLES = path.join(HERE, '../src/renderer/styles');
const read = (file: string): string => readFileSync(path.join(STYLES, file), 'utf8');

/* -------------------------------------------------------------------------
   A small, deliberately defensive CSS parser.

   It exists because the alternative — a regex per assertion — cannot tell which
   rule a declaration belongs to, and a regex that silently stops matching is a
   green suite that has stopped asking the question. So the parse is structural,
   and the non-vacuity block at the bottom asserts it found a plausible number of
   rules and declarations. A parser that returns nothing must FAIL, loudly.
   ---------------------------------------------------------------------- */

interface Declaration {
  prop: string;
  value: string;
}

interface Rule {
  /** The selector exactly as written, e.g. `.chart-well__hub`. */
  selector: string;
  /** At-rules it is nested inside, outermost first (`@media (max-width: 1180px)`). */
  within: readonly string[];
  declarations: readonly Declaration[];
}

/** Comments out. See the ⚠️ in this file's header for why this is load-bearing. */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, ' ');
}

/**
 * Split on a separator that is at paren depth 0 and outside quotes.
 *
 * Both matter in this tree: `transition` and `linear-gradient` values run over
 * several lines and contain commas, parens and nested `calc()`, and the
 * `<select>` chevron is a quoted data URI. A naive `split(';')` gets the second
 * one wrong the day somebody writes a data URI with a `;base64` in it.
 */
function splitTopLevel(input: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote !== null) {
      if (ch === quote && input[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (ch === separator && depth === 0) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

function parseDeclarations(body: string): Declaration[] {
  const out: Declaration[] = [];
  for (const chunk of splitTopLevel(body, ';')) {
    const text = chunk.trim();
    if (text === '') continue;
    const [head, ...rest] = splitTopLevel(text, ':');
    if (head === undefined || rest.length === 0) continue;
    out.push({ prop: head.trim(), value: rest.join(':').trim() });
  }
  return out;
}

/**
 * Every rule in a sheet, including rules nested inside `@media`.
 *
 * `@keyframes` children (`from`, `to`) are dropped: they are not selectors and
 * nothing here has a question to ask of them.
 */
function parseRules(css: string): Rule[] {
  const src = stripComments(css);
  const rules: Rule[] = [];
  const open: string[] = [];
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quote !== null) {
      if (ch === quote && src[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '{') {
      open.push(src.slice(start, i).trim());
      start = i + 1;
    } else if (ch === '}') {
      const prelude = open.pop() ?? '';
      const body = src.slice(start, i);
      start = i + 1;
      // An at-rule wrapper (`@media`, `@supports`, `@keyframes`) holds rules,
      // not declarations; its children were already collected.
      if (prelude.startsWith('@')) continue;
      if (open.some((parent) => parent.startsWith('@keyframes'))) continue;
      // A selector list is written over several lines when it is long, and those
      // newlines are formatting rather than meaning. Collapsing them is what lets
      // the tables below key on `.sr-only, #announcer` rather than on a string
      // that changes shape the next time the formatter runs.
      const selector = prelude.replace(/\s+/g, ' ').trim();
      rules.push({ selector, within: [...open], declarations: parseDeclarations(body) });
    }
  }
  return rules;
}

const SHEETS = ['components.css', 'base.css'] as const;
type SheetName = (typeof SHEETS)[number];

const rulesBySheet = new Map<SheetName, Rule[]>(
  SHEETS.map((sheet) => [sheet, parseRules(read(sheet))]),
);

/** Every rule in both consuming sheets, tagged with the file it came from. */
const allRules: { sheet: SheetName; rule: Rule }[] = SHEETS.flatMap((sheet) =>
  (rulesBySheet.get(sheet) ?? []).map((rule) => ({ sheet, rule })),
);

const tokenRules = parseRules(read('tokens.css'));

/**
 * ⚠️ **THE MISSING `?.` ON `rule` IS LOAD-BEARING AND MUST NOT BE "TIDIED".**
 * Callers reach this as `declaration(ruleFor('.x')!, 'y')`, so a selector that
 * has stopped matching anything makes this **throw** — which is loud, and is the
 * only reason a comparison between two rules stops being silently vacuous when
 * one of them is deleted. It happened during the style-reference pass: the bin
 * dot's box was asserted against the rail dot's, ruling 20 deleted the rail dot,
 * and the clause threw. Written `rule?.declarations`, **both sides of the
 * `toBe` would have been `undefined` and it would have gone on passing while
 * comparing nothing** — Gotcha 17's second shape, bought for one character.
 * A comparison between two rules is an assertion only for as long as both rules
 * exist, and this signature is what enforces that.
 */
function declaration(rule: Rule, prop: string): string | undefined {
  // Last one wins, as the cascade does within a block.
  return rule.declarations.filter((d) => d.prop === prop).at(-1)?.value;
}

/** The custom properties a `var()` value names. */
function varRefs(value: string): string[] {
  return [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] as string);
}

/* ========================================================================
   1 · THE POSITIONED-ELEMENT AUDIT
   ===================================================================== */

/**
 * Positioned elements that legitimately declare NO stacking intent.
 *
 * ⚠️ THIS TABLE IS HAND-MAINTAINED AND EVERY ROW CARRIES ITS REASON. An entry
 * without one is an entry nobody can review. The bar is not "it looks fine
 * today" — it is "this element cannot end up over something that takes clicks",
 * which is what the two escape hatches (a `z-index`, or `pointer-events: none`)
 * assert for everything else.
 */
const NO_STACKING_INTENT_NEEDED: Readonly<Record<string, string>> = {
  '.sr-only, #announcer':
    'clipped to a 1x1 rect with clip-path, so it covers nothing and takes nothing. #announcer shares the recipe because it is the app\'s one live region and index.html gives it no class',
};

const positioned = allRules.filter(({ rule }) => {
  const value = declaration(rule, 'position');
  return value === 'absolute' || value === 'fixed';
});

describe('the positioned-element audit', () => {
  it('every positioned element declares a stacking intent, or is allowlisted with a reason', () => {
    // The failure this prevents: two positioned elements at `z-index: auto`
    // paint in TREE ORDER, so the later one wins whatever it looks like on
    // screen — and hit-testing runs in reverse paint order, so it takes the
    // clicks too. The control still paints, underneath a transparent box, which
    // is why it presents as "the button does nothing" rather than as anything
    // visible. In this app the shape to fear is a chart overlay: the well is
    // full of absolutely-positioned layers over a surface driven entirely by
    // pointer position.
    const offenders = positioned
      .filter(({ rule }) => declaration(rule, 'z-index') === undefined)
      .filter(({ rule }) => declaration(rule, 'pointer-events') !== 'none')
      .filter(({ rule }) => !(rule.selector in NO_STACKING_INTENT_NEEDED))
      .map(({ sheet, rule }) => `${sheet} ${rule.selector}`);

    expect(offenders).toEqual([]);
  });

  it('has no dead allowlist entry', () => {
    // The half that keeps the table honest. Without this, a selector that was
    // renamed, deleted, or has since grown a `z-index` leaves a row behind that
    // reads as a considered exemption and exempts nothing — and the next reader
    // trusts it.
    const exempted = new Set(
      positioned
        .filter(({ rule }) => declaration(rule, 'z-index') === undefined)
        .filter(({ rule }) => declaration(rule, 'pointer-events') !== 'none')
        .map(({ rule }) => rule.selector),
    );
    const dead = Object.keys(NO_STACKING_INTENT_NEEDED).filter((key) => !exempted.has(key));
    expect(dead).toEqual([]);
  });

  it('every allowlist entry states a reason', () => {
    for (const [selector, reason] of Object.entries(NO_STACKING_INTENT_NEEDED)) {
      expect(reason.length, `${selector} has no reason`).toBeGreaterThan(20);
    }
  });

  it('the chart well isolates, so its overlays cannot escape the pane', () => {
    // Stated as its own assertion because it is load-bearing in both directions
    // and is exactly the kind of declaration somebody deletes to "fix" a
    // stacking problem. Without it, a lifted arc can paint over the breadcrumb
    // above it; with it, nothing inside the well can rise above a root-level
    // layer however large its number — which is why the collector is at the root
    // rather than nested. The trap is written up in the stacking group.
    const well = (rulesBySheet.get('components.css') ?? []).find(
      (rule) => rule.selector === '.chart-well',
    );
    expect(well, '.chart-well lost its rule').toBeDefined();
    expect(declaration(well!, 'isolation')).toBe('isolate');
    // And the other half, which the view depends on just as hard:
    // `views/treemap.ts` builds `.tm-well` in here and appends two canvases at
    // `position: absolute; left: 0; top: 0` with no width. Without a positioned
    // ancestor they anchor to the VIEWPORT, and the map paints over the whole
    // window.
    expect(declaration(well!, 'position')).toBe('relative');
  });
});

/* ========================================================================
   1b · `hidden` MUST WIN
   ===================================================================== */

/**
 * ⚠️ THIS IS A REGRESSION TEST FOR A BUG THIS SHEET ACTUALLY SHIPPED, and it is
 * the most valuable assertion in the file for that reason.
 *
 * Every view in the renderer hides itself by setting the `hidden` PROPERTY: both
 * screens, the inspector rail, the refusal root, the picker's foot progress
 * line, the mock chip, the inspector's summary block, the disclosure, and all 27
 * pooled inspector rows. The UA implements that as `[hidden] { display: none }`
 * — and an AUTHOR rule beats a UA rule at any specificity, so the moment this
 * sheet said `.picker { display: flex }` the picker could no longer be hidden.
 *
 * The symptom is not subtle and it is also not obviously a CSS bug: both screens
 * paint at once, stacked, and the app looks like it has no stylesheet. It went
 * unnoticed because every rule involved is individually correct.
 *
 * `!important` is the only spelling that works, because `#inspector` is an id
 * selector and outranks any attribute selector on its own.
 */
describe('the `hidden` attribute beats the display values this sheet sets', () => {
  const baseRules = rulesBySheet.get('base.css') ?? [];

  it('base.css declares [hidden] { display: none !important }', () => {
    const rule = baseRules.find((r) => r.selector === '[hidden]');
    expect(rule, 'base.css lost its [hidden] rule — every view that hides itself is now broken').toBeDefined();
    const value = declaration(rule!, 'display');
    expect(value).toContain('none');
    expect(value, '[hidden] must be !important — an id selector outranks it otherwise').toContain(
      '!important',
    );
  });

  it('the rule comes before the component display values it has to beat', () => {
    // Not strictly required — `!important` wins from anywhere — but a reader who
    // meets `.picker { display: flex }` first and the escape hatch four hundred
    // lines later in another file has to go looking. Cheap to assert, and it
    // keeps the two next to each other in the reading order.
    const index = baseRules.findIndex((r) => r.selector === '[hidden]');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(10);
  });

  it('nothing hides an element with `display: none` on a class', () => {
    // The corollary, and the reason it matters is accessibility rather than
    // tidiness: a class that sets `display: none` hides an element from the
    // screen while the VIEW still thinks it is showing it — and more to the
    // point, a screen reader does not care what `display` says if the element is
    // still in the tree with content. The app's one visibility mechanism is the
    // `hidden` property, which removes it from both at once.
    //
    // Id selectors are exempt and there are exactly two, both for controls that
    // are not wired yet, both commented at length in components.css §4 and §8.
    const offenders = allRules
      .filter(({ rule }) => rule.selector.startsWith('.'))
      .filter(({ rule }) => (declaration(rule, 'display') ?? '').includes('none'))
      .map(({ sheet, rule }) => `${sheet} ${rule.selector}`);
    expect(offenders).toEqual([]);
  });
});

/* ========================================================================
   2 · STACKING IS DECIDED IN ONE FILE
   ===================================================================== */

/**
 * The `--z-*` group, in declaration order.
 *
 * Read off the BARE `:root` only. The light block restates colour decisions and
 * nothing else, and a stacking order is not a colour decision — so a `--z-*`
 * appearing there would itself be the mistake.
 */
const zTokens: { name: string; value: number }[] = tokenRules
  .filter((rule) => rule.selector === ':root' && rule.within.length === 0)
  .flatMap((rule) => rule.declarations)
  .filter((d) => d.prop.startsWith('--z-'))
  .map((d) => ({ name: d.prop, value: Number(d.value) }));

const zIndexDeclarations = (rulesBySheet.get('components.css') ?? []).flatMap((rule) =>
  rule.declarations.filter((d) => d.prop === 'z-index').map((d) => ({ rule, value: d.value })),
);

describe('stacking is decided in tokens.css', () => {
  it('every z-index in components.css is a --z-* token', () => {
    // Not a style preference. Raw numbers go incoherent within a phase, and the
    // incoherence is invisible because no two of them are ever read side by
    // side. Cast Gorilla shipped five z-indexes, four of them literals, with the
    // ordering recorded only in a trailing comment — which is the state this
    // rule exists to stay out of.
    const raw = zIndexDeclarations
      .filter(({ value }) => !/^var\(--z-[a-z-]+\)$/.test(value))
      .map(({ rule, value }) => `${rule.selector} { z-index: ${value} }`);
    expect(raw).toEqual([]);
  });

  it('every --z-* token a rule names actually exists', () => {
    // A typo resolves to an invalid value, the declaration is dropped, and the
    // element silently falls back to `z-index: auto` — the exact bug the group
    // exists to prevent, reintroduced with no error anywhere.
    const declared = new Set(zTokens.map((t) => t.name));
    const unknown = zIndexDeclarations
      .map(({ rule, value }) => ({ rule, name: /^var\((--z-[a-z-]+)\)$/.exec(value)?.[1] }))
      .filter(({ name }) => name !== undefined && !declared.has(name))
      .map(({ rule, name }) => `${rule.selector} names ${name}`);
    expect(unknown).toEqual([]);
  });

  it('the --z-* values are unique and strictly ascending in declaration order', () => {
    // The group is a LADDER, so reading it top to bottom has to be reading it
    // bottom layer to top layer. A duplicate or an out-of-order value makes the
    // file lie about the thing it exists to state.
    const values = zTokens.map((t) => t.value);
    expect(values.every(Number.isInteger)).toBe(true);
    expect(new Set(values).size).toBe(values.length);
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });

  it('orders the floating layers the way the stacking group argues they must be', () => {
    // Pinned so the ordering cannot silently invert. The drop overlay is
    // `pointer-events: none`, so a menu underneath it would be a live control
    // with a veil painted over it; and a modal owns the window while it is open,
    // so it sits above even the overlay. Recorded here so the next reader does
    // not mistake this assertion for the proof: what proves a menu is on top is
    // a hit test in a running window, not a number ordering.
    const value = (name: string): number => {
      const found = zTokens.find((t) => t.name === name);
      expect(found, `${name} is missing from the ladder`).toBeDefined();
      return found!.value;
    };
    expect(value('--z-collector')).toBeLessThan(value('--z-popover'));
    expect(value('--z-popover')).toBeLessThan(value('--z-drag'));
    expect(value('--z-drag')).toBeLessThan(value('--z-menu'));
    expect(value('--z-menu')).toBeLessThan(value('--z-sheet'));
  });
});

/* ========================================================================
   3 · NO RAW COLOUR OR SHADOW LITERAL
   ===================================================================== */

/**
 * The governing rule, quoted from tokens.css and `docs/design.md`:
 *
 *   *A raw colour, length, duration or shadow literal in base.css or
 *   components.css **is a bug** — it means a decision was made somewhere nobody
 *   will think to look again.*
 *
 * ⚠️ SCOPED TO COLOUR AND SHADOW, DELIBERATELY. The length half of that rule has
 * an acknowledged and open-ended exception — hairline-scale geometry (1px
 * borders, the 2px focus outline and its offset, the scrollbar thumb's 3px
 * inset) is a structural constant rather than a design decision — so a length
 * scan would be mostly false positives and would need an allowlist longer than
 * the rule. That is why the hairline exception has no row in the table below:
 * this scan never looks at a length, so it never has to be excused for one.
 * Durations are all tokens today and are not scanned either. Colour and shadow
 * are the two halves that ARE absolute, and they are the two this asserts.
 *
 * ⚠️ IT SCANS `:root` BLOCKS IN base.css TOO, WHICH IS NOT INCIDENTAL. The
 * `prefers-contrast: more` block is a set of colour decisions, and the obvious
 * way to write it is eleven raw `rgb()` values in base.css. This assertion is
 * what pushed them into tokens.css as the `--*-contrast` group where they can be
 * measured and can carry a light pair. It caught exactly that, in this file's
 * first draft.
 */
const COLOUR_LITERAL_EXCEPTIONS: readonly {
  sheet: SheetName;
  selector: string;
  prop: string;
  reason: string;
}[] = [
  {
    sheet: 'base.css',
    selector: 'select',
    prop: 'background-image',
    reason:
      "the <select> chevron is an inline SVG data URI and a data URI cannot read a custom property, so its stroke is hardcoded. Documented at its own rule as base.css's first acknowledged boundary, and kept in step with --text-faint BY HAND — which has already failed once: the treemap revision moved that token from warm cream to near-neutral and left a brown chevron behind. The clause below pins the two together so the next revaluation cannot.",
  },
  // ⚠️ A SECOND ROW LIVED HERE AND IS DELETED WITH THE DECLARATION IT EXCUSED,
  // WHICH IS THE PROTOCOL THE "no dead exception" CLAUSE BELOW ENFORCES. It
  // excused `.toolbar__mode--active { box-shadow: inset 0 -2px 0 var(--accent) }`
  // — the live colour mode's 2px accent underline — on the grounds that it was
  // the HAIRLINE-SCALE GEOMETRY exemption tokens.css's header enumerates, i.e.
  // literally a border, written as an inset shadow because a real
  // `border-bottom` would have made the active tab 2px shorter than the inactive
  // one and moved both labels on every mode switch. The reasoning was sound and
  // the control it applied to is gone: the mode switch is a filled segmented
  // control again by user decision on the design review, so there is no shadow
  // left to excuse. The structural half of the argument survives at the rule —
  // `--active` still changes nothing that occupies space.
];

/**
 * Colour literals in a declaration value.
 *
 * ⚠️ `%23` IS DECODED FIRST. A percent-encoded hex is still a hardcoded colour,
 * and the single exception in this tree is written exactly that way — so a scan
 * that did not decode would pass it silently and the allowlist row above would
 * be theatre rather than an exemption.
 *
 * A `var()` is removed before matching, so `hsl(var(--h) var(--s) var(--l))` is
 * correctly NOT a literal: every part of it is a decision made in tokens.css.
 * That matters more here than in the sibling apps, because the whole data-viz
 * ramp is built that way and would otherwise trip on every arc.
 */
function colourLiterals(value: string): string[] {
  const bare = value.replace(/%23/g, '#').replace(/var\(\s*--[\w-]+\s*\)/g, '');
  const hits = [...bare.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0]);
  for (const m of bare.matchAll(/\b(?:rgba?|hsla?)\([^)]*\)/g)) {
    if (/\d/.test(m[0])) hits.push(m[0]);
  }
  return hits;
}

/** A `box-shadow` with any geometry of its own left after the tokens are removed. */
function isShadowLiteral(decl: Declaration): boolean {
  if (decl.prop !== 'box-shadow') return false;
  return /\d/.test(decl.value.replace(/var\(\s*--[\w-]+\s*\)/g, ''));
}

describe('no raw colour or shadow literal outside tokens.css', () => {
  const excused = (sheet: SheetName, selector: string, prop: string): boolean =>
    COLOUR_LITERAL_EXCEPTIONS.some(
      (e) => e.sheet === sheet && e.selector === selector && e.prop === prop,
    );

  it('declares no colour literal', () => {
    const offenders: string[] = [];
    for (const { sheet, rule } of allRules) {
      for (const decl of rule.declarations) {
        if (excused(sheet, rule.selector, decl.prop)) continue;
        for (const hit of colourLiterals(decl.value)) {
          offenders.push(`${sheet} ${rule.selector} { ${decl.prop}: … ${hit} … }`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('declares no box-shadow literal', () => {
    // The one this catches in the sibling apps: a menu carrying
    // `0 12px 32px rgb(0 0 0 / 0.42)` inline, so the app had an elevation step
    // the elevation group did not know existed and light mode could never have
    // paired.
    const offenders = allRules
      .flatMap(({ sheet, rule }) =>
        rule.declarations
          .filter(isShadowLiteral)
          .filter((decl) => !excused(sheet, rule.selector, decl.prop))
          .map((decl) => `${sheet} ${rule.selector} { box-shadow: ${decl.value} }`),
      )
      .sort();
    expect(offenders).toEqual([]);
  });

  it('has no dead exception, and every exception states a reason', () => {
    // The same discipline as the stacking allowlist. An exemption that exempts
    // nothing still reads as a considered decision, and the next person to meet
    // a real literal will find a precedent for adding one.
    for (const { sheet, selector, prop, reason } of COLOUR_LITERAL_EXCEPTIONS) {
      const rule = (rulesBySheet.get(sheet) ?? []).find((r) => r.selector === selector);
      const value = rule === undefined ? undefined : declaration(rule, prop);
      expect(value, `${sheet} ${selector} no longer declares ${prop}`).toBeDefined();

      const literals = colourLiterals(value ?? '');
      const shadow = isShadowLiteral({ prop, value: value ?? '' });
      expect(
        literals.length > 0 || shadow,
        `${selector} { ${prop} } carries no literal any more — delete the exception`,
      ).toBe(true);
      expect(reason.length, `${selector} { ${prop} } has no reason`).toBeGreaterThan(40);
    }
  });

  it('every custom property a rule names is actually declared in tokens.css', () => {
    // The failure mode this catches is the quietest one in CSS: `var(--acent)`
    // resolves to nothing, the declaration is DROPPED ENTIRELY, and the element
    // renders with no background — no error, no warning, nothing in the console.
    // It is the same class of bug as a typo'd `--z-*`, one scan wider.
    const declared = new Set(
      tokenRules.flatMap((rule) => rule.declarations.map((d) => d.prop)).filter((p) => p.startsWith('--')),
    );
    const unknown = allRules
      .flatMap(({ sheet, rule }) =>
        rule.declarations.flatMap((d) =>
          varRefs(d.value)
            .filter((name) => !declared.has(name))
            .map((name) => `${sheet} ${rule.selector} { ${d.prop} } names ${name}`),
        ),
      )
      .sort();
    expect(unknown).toEqual([]);
  });
});

/* ========================================================================
   4 · THE ACCENT AND THE DATA PALETTE CANNOT REACH EACH OTHER
   ===================================================================== */

/**
 * THE INVARIANT THIS WHOLE DESIGN RESTS ON, AND THE ONE A HUMAN CANNOT CHECK BY
 * LOOKING.
 *
 * `docs/design.md`: the accent is UI STATE, the data palette is DATA IDENTITY.
 * They are different kinds of colour with different jobs, and sharing a token
 * between them means a palette change made to calm a button down silently
 * restyles the map — or worse, that a tile ends up painted the same colour the
 * app uses to mean "this is the one you are pointing at".
 *
 * ⚠️ AND IT IS NOT HYPOTHETICAL, WHICH IS WHY IT IS A TEST RATHER THAN A
 * COMMENT. It was not hypothetical in the sunburst era either — the accent's hue
 * fell 12.8% into the ramp's sweep, 1.4:1 from an inner arc, and the era
 * survived that only because no arc ever took the accent as a FILL. The treemap
 * inherited the rule and made the collision exact rather than approximate: two
 * of the twenty branch fills spec'd out AS `--accent` and `--selection`, which
 * is what ruling 8's two nudges exist to hold apart.
 *
 * The block below is the machine-checkable form of "no tile fill is ever the
 * accent or the selection". It cannot see a canvas draw call — the tiles are
 * painted by code, not by these sheets — so what it pins is the token graph and
 * the twenty literals behind it.
 */
const ACCENT_FAMILY: readonly string[] = [
  '--accent',
  '--accent-hover',
  '--accent-active',
  '--accent-soft',
  '--accent-line',
  '--accent-text',
  '--accent-badge',
  '--text-on-accent',
];

const tokenDeclarations = tokenRules.flatMap((rule) =>
  rule.declarations.filter((d) => d.prop.startsWith('--')).map((d) => ({ rule, decl: d })),
);

/**
 * ⚠️ THERE WERE TWO ERAS AND TWO `describe` BLOCKS HERE, SPLIT SO THE CUT PHASE
 * COULD DELETE ONE WITHOUT READING THE OTHER. It did, and this is what the split
 * bought: the sunburst's firewall came out whole, and nothing below was picked
 * apart line by line to get it out. The shared helpers (`ACCENT_FAMILY`,
 * `tokenDeclarations`) stayed because the surviving block was written to extend
 * them rather than to replace them.
 *
 * Worth keeping in mind if a third data palette is ever added beside this one:
 * the two blocks tested the same rule by different mechanisms, because the
 * sunburst's ramp was GENERATED from `--dv-hue-*` at paint time and had no
 * literal to compare, while the treemap's is twenty literals in this file. File
 * by era, not by kind, and the deletion stays cheap.
 */
/* ========================================================================
   4a · THE TREEMAP'S FIREWALL — RULING 8
   ===================================================================== */

/**
 * THE ONE-SENTENCE FORM, from `docs/briefs/treemap-context.md` ruling 8:
 *
 *   **No tile fill is ever the accent or the selection colour; hover and
 *   selection land on tiles as EDGES, never fills.**
 *
 * ⚠️ AND IT IS NOT HYPOTHETICAL — THE SPEC SHIPPED THE COLLISION. The design
 * spec's violet depth-4 fill is `#8B6FF0`, which is its accent EXACTLY, and its
 * teal depth-4 is `#4FD1C5`, which is its selection EXACTLY. Not near: the same
 * value. A selected teal tile would have carried a selection edge in its own
 * fill colour — an invisible selection on a tile the user had just clicked — and
 * a violet tile would have been painted the app's word for "this is the thing
 * you are pointing at". Both were nudged by the styles pass; the ΔE is recorded
 * at each token and the clauses below are what stop them coming back.
 *
 * ⚠️ THE STRONGER CLAUSE IS THE LITERAL ONE, AND IT ONLY EXISTS BECAUSE THE
 * PALETTE STOPPED BEING POSITIONAL. The sunburst's block above can only pin the
 * token graph: its arcs are generated from `--dv-hue-start` at paint time, so
 * there is no fill VALUE in the stylesheet to compare against anything. The
 * treemap's twenty fills are twenty literals in tokens.css, so "no tile fill is
 * the accent" is checkable as arithmetic rather than as a naming convention.
 *
 * ⚠️ EVERY CLAUSE READS BOTH THEME BLOCKS. A light block that quietly restored
 * the spec's values would reintroduce the collision in a theme nothing sets,
 * where nobody would ever look at it — and a firewall that only guards the
 * palette people can see is not a firewall.
 */

/** The role colours a tile fill may never be. Named, so a third role has to be added deliberately. */
const ROLE_COLOURS: readonly string[] = ['--accent', '--selection'];

/** The role family, for the crossing scan: the accent's steps plus selection's inks. */
const ROLE_FAMILY: readonly string[] = [...ACCENT_FAMILY, '--selection', '--text-on-selection'];

/**
 * The two sanctioned crossings, and what each must resolve.
 *
 * ⚠️ THE `-edge` SUFFIX IS ASSERTED SEPARATELY AND IT IS THE CLAUSE THAT MATTERS.
 * A `--tm-select-fill: var(--selection)` would satisfy every other assertion in
 * this block and would be the exact bug ruling 8 exists to prevent — the name is
 * the part that survives a refactor, and it is the part a reviewer reads.
 */
const TM_BRIDGES: Readonly<Record<string, string>> = {
  '--tm-hover-edge': '--text',
  '--tm-select-edge': '--selection',
};

/**
 * What the spec had before the two ruled nudges. Neither value may come back.
 *
 * ⚠️ THE TOKENS THESE ARE PINNED ON MOVED, AND THE PIN MOVED WITH THEM RATHER
 * THAN BEING DROPPED. The nudges were minted on `--tm-branch-0-d4` and
 * `--tm-branch-1-d4`; the design-review pass cut the branch family from five hues
 * x four depth steps to five x two, deleting both of those steps. THE NUDGED
 * VALUES DID NOT LEAVE THE FILE: `#977FEA` and `#79CDC4` are `--tm-kind-archive`
 * and `--tm-kind-media`, they are still FILLS on the same canvas, and
 * `--accent`/`--selection` are still the roles they were nudged off. So the
 * clause is the same clause, aimed at where the values live now.
 *
 * Had this map simply been deleted with the tokens, the suite would have gone
 * green while the exact collision ruling 8 exists to prevent became reachable
 * again through the other colour mode.
 */
const SPEC_COLLISIONS: Readonly<Record<string, string>> = {
  // ⚠️⚠️ THE KEYS FOLLOW THE VALUES, NOT THE CLASS NAMES, AND LEAVING THEM ON THE
  // OLD NAMES MADE THIS A PIN THAT COULD NOT FIRE. The style-reference pass's
  // ruling 14 permuted the hue-to-class mapping without moving a single literal:
  // the two ΔE-nudged values changed owners, so the token that would revert to
  // `--accent` is now MEDIA (violet, `#977fea`) and the one that would revert to
  // `--selection` is CODE (teal, `#79cdc4`). Spelt as archive/media this table
  // went on PASSING while guarding two tokens that can no longer hold either
  // forbidden literal — Gotcha 17's second shape, an assertion that can never
  // fire, arriving through a rename rather than through a selector.
  '--tm-kind-media': '#8b6ff0',
  '--tm-kind-code': '#4fd1c5',
};

/**
 * The composite fills the map paints that are NOT literals in tokens.css, as the
 * arithmetic the renderer does.
 *
 * ⚠️ THIS IS THE CLAUSE THE FIREWALL GREW BECAUSE THE FILLS STOPPED BEING
 * LITERALS. Ruling 8 is checkable as twenty (now ten) hex comparisons only for as
 * long as every tile fill IS one of them. The design review made two of the map's
 * treatments COMPOSITES — a nesting stroke at white 12% over the fill, and a fold
 * tint of the PARENT'S OWN FILL at 55% over the canvas — and a composite is
 * arithmetic that a literal comparison cannot see. Gotcha 12 is the same lesson
 * from the other side: a value the tests cannot reach is a value that drifts.
 *
 * ⚠️⚠️ THE FOLD TINT'S DIRECTION IS THE PART THAT MOVED, AND A SWEEP POINTED THE
 * OLD WAY PASSES WHILE CHECKING NOTHING THE MAP PAINTS. It used to composite
 * `--tm-smaller` over the parent fill; the review turned it round to the parent
 * fill over `--tm-canvas`, which is what makes a fold RECEDE inside its parent
 * instead of advancing out of it. Both directions are one line of arithmetic here
 * and only one of them is a claim about the product — the wrong one goes green,
 * because a grey-over-violet is not a role colour either.
 *
 * So the sweep composites them here and asserts the result is not a role colour.
 * A white at 12% is obviously not the accent — and the sweep must SAY so rather
 * than leave it implied, because "obviously" is what the pre-nudge fallback ramp
 * had going for it too.
 */
function compositeOver(fg: string, alpha: number, bg: string): string {
  const parse = (hex: string): [number, number, number] => {
    const h = hex.replace('#', '');
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  };
  const [r1, g1, b1] = parse(fg);
  const [r2, g2, b2] = parse(bg);
  const mix = (x: number, y: number): string =>
    Math.round(x * alpha + y * (1 - alpha))
      .toString(16)
      .padStart(2, '0');
  return `#${mix(r1, r2)}${mix(g1, g2)}${mix(b1, b2)}`;
}

/** The alpha out of an `rgb(r g b / a)` or `rgba(r,g,b,a)` value. */
function alphaOf(value: string): number {
  const m = /\/\s*([\d.]+)\s*\)|,\s*([\d.]+)\s*\)/.exec(value);
  return Number(m?.[1] ?? m?.[2] ?? NaN);
}

/** Every `:root`-ish block in tokens.css, keyed by selector, as prop -> value. */
function tokenBlocks(): { selector: string; values: Map<string, string> }[] {
  const bySelector = new Map<string, Map<string, string>>();
  for (const rule of tokenRules) {
    if (rule.within.length > 0) continue;
    const values = bySelector.get(rule.selector) ?? new Map<string, string>();
    for (const d of rule.declarations) if (d.prop.startsWith('--')) values.set(d.prop, d.value.trim().toLowerCase());
    bySelector.set(rule.selector, values);
  }
  return [...bySelector].map(([selector, values]) => ({ selector, values }));
}

/**
 * One custom property's COLOUR, from a given block, following a single `var()`
 * hop the way the cascade does.
 *
 * ⚠️ THE FALLBACK TO `:root` IS THE WHOLE REASON THIS EXISTS RATHER THAN A
 * `values.get`. A token declared once in `:root` and pointed at a token that IS
 * re-declared per theme — which is exactly `--tm-canvas` -> `--surface-chart` —
 * resolves to a different colour in each theme without appearing in either
 * theme's block. Reading the declaration where it is written and the hop where
 * it is used is what the browser does, and anything less finds it missing in the
 * block that needed it most.
 */
function resolveColour(selector: string, prop: string): string | undefined {
  const blocks = tokenBlocks();
  const here = blocks.find((b) => b.selector === selector)?.values;
  const root = blocks.find((b) => b.selector === ':root')?.values;
  const raw = here?.get(prop) ?? root?.get(prop);
  if (raw === undefined) return undefined;
  const hop = /^var\(\s*(--[\w-]+)\s*\)$/.exec(raw);
  if (hop === null) return raw;
  const target = hop[1]!;
  return here?.get(target) ?? root?.get(target);
}

const TM_BLOCKS = tokenBlocks().filter(({ values }) =>
  [...values.keys()].some((prop) => prop.startsWith('--tm-branch-')),
);

describe('era: the treemap — no tile fill is the accent or the selection', () => {
  it('reads both theme blocks, and both carry a full branch palette', () => {
    // The non-vacuity half FIRST, because every clause below is "this list is
    // empty" and an empty list is what a scan over nothing returns.
    //
    // ⚠️ FIVE HUES x TWO STEPS, NOT FIVE x FOUR. The design-review pass cut the
    // depth ramp: nesting is drawn as an inset stroke (`--tm-tile-edge`) rather
    // than as lightness, so a branch needs a CONTAINER fill and a LEAF fill and
    // nothing in between. The count is asserted rather than the shape alone
    // because a half-finished cut — five bare names and one stray `-d3` — is a
    // palette that still resolves and no longer means anything.
    expect(TM_BLOCKS.length).toBe(2);
    for (const { selector, values } of TM_BLOCKS) {
      const branch = [...values.keys()].filter((p) => /^--tm-branch-\d+(-leaf)?$/.test(p));
      expect(branch.length, `${selector} does not carry 5 x {base, leaf}`).toBe(10);
      for (let b = 0; b < 5; b += 1) {
        expect(values.get(`--tm-branch-${b}`), `${selector} has no --tm-branch-${b}`).toMatch(
          /^#[0-9a-f]{6}$/,
        );
        expect(
          values.get(`--tm-branch-${b}-leaf`),
          `${selector} has no --tm-branch-${b}-leaf`,
        ).toMatch(/^#[0-9a-f]{6}$/);
      }
      // ⚠️ AND NO DEPTH STEP MAY COME BACK, IN EITHER THEME. A dead `-d3` left
      // declared is Gotcha 12's shape exactly: a second source of truth for a
      // fill, in the one file where nothing consumes it, so no test and no
      // screenshot can see it drift.
      const depthSteps = [...values.keys()].filter((p) => /^--tm-branch-\d+-d\d+$/.test(p));
      expect(depthSteps, `${selector} still declares four-step ramp members`).toEqual([]);
      for (const role of ROLE_COLOURS) {
        expect(values.get(role), `${selector} has no ${role}`).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it('no --tm-branch-* literal equals the accent or the selection literal', () => {
    const offenders: string[] = [];
    for (const { selector, values } of TM_BLOCKS) {
      const roles = ROLE_COLOURS.map((role) => [role, values.get(role)] as const);
      for (const [prop, value] of values) {
        if (!prop.startsWith('--tm-branch-')) continue;
        for (const [role, roleValue] of roles) {
          if (roleValue !== undefined && value === roleValue) {
            offenders.push(`${selector} ${prop}: ${value} IS ${role}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('sweeps the COMPOSITES too — the stroke and the fold tint are fills the palette cannot see', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ A LITERAL COMPARISON CANNOT SEE ARITHMETIC, AND TWO OF THE MAP'S  │
    // │  TREATMENTS ARE ARITHMETIC NOW.                                       │
    // │                                                                      │
    // │  `views/treemap.ts` paints an inset `--tm-tile-edge` stroke on every  │
    // │  nested tile, and tints a fold by compositing THE PARENT'S OWN FILL   │
    // │  at `--tm-fold-alpha` over `--tm-canvas`. Neither result is a literal │
    // │  in tokens.css, so the ten-hex sweep above is blind to both — which   │
    // │  is the same shape as Gotcha 12's fallback ramp, one layer further    │
    // │  out.                                                                 │
    // └───────────────────────────────────────────────────────────────────────┘
    for (const { selector, values } of TM_BLOCKS) {
      const fills = [...values]
        .filter(([prop]) => /^--tm-branch-\d+(-leaf)?$/.test(prop))
        .map(([, value]) => value);
      expect(fills.length, `${selector} has no fills to composite`).toBe(10);

      const edge = values.get('--tm-tile-edge');
      const dot = values.get('--tm-fold-dot');
      const smaller = values.get('--tm-smaller');
      const canvas = resolveColour(selector, '--tm-canvas');
      expect(edge, `${selector} has no --tm-tile-edge`).toBeDefined();
      expect(dot, `${selector} has no --tm-fold-dot`).toBeDefined();
      expect(smaller, `${selector} has no --tm-smaller`).toMatch(/^#[0-9a-f]{6}$/);
      // ⚠️ THE GROUND IS NOW AN INPUT TO THE ARITHMETIC, so it has to be read
      // rather than assumed. `--tm-canvas` is declared once, in `:root`, as
      // `var(--surface-chart)` — and `--surface-chart` IS re-declared per theme,
      // so the tint's ground follows the theme through the indirection. A test
      // that hard-coded the dark hex would go on passing after a light-theme
      // re-point, checking the wrong ground in the block that needed it.
      expect(canvas, `${selector} has no resolvable --tm-canvas`).toMatch(/^#[0-9a-f]{6}$/);

      // ⚠️ THE STROKE AND THE DOT GRID ARE WHITES AT AN ALPHA, AND THE SWEEP
      // MUST SAY SO RATHER THAN LEAVE IT IMPLIED. An edge that is a HUE can
      // collide with a fill; an edge derived from whatever is under it cannot,
      // which is the whole reason the nesting cue is an alpha. "Obviously not
      // the accent" is exactly what the pre-nudge fallback ramp had going for
      // it, and it was `--accent` exactly for a whole branch.
      for (const [name, value] of [
        ['--tm-tile-edge', edge!],
        ['--tm-fold-dot', dot!],
      ] as const) {
        expect(value, `${selector} ${name} must be a white at an alpha`).toMatch(
          /^rgb\(\s*255\s+255\s+255\s*\/\s*[\d.]+\s*\)$/,
        );
        const alpha = alphaOf(value);
        expect(Number.isFinite(alpha), `${selector} ${name} has no readable alpha`).toBe(true);
        expect(alpha, `${selector} ${name} must be subtle`).toBeGreaterThan(0);
        expect(alpha, `${selector} ${name} must be subtle`).toBeLessThan(0.5);
      }

      // ⚠️ READ FROM THE DARK BLOCK FOR BOTH THEMES, DELIBERATELY. The tint's
      // STRENGTH is an alpha, so §5's denylist keeps it out of the light block —
      // an alpha says how far a colour is suppressed, not what colour anything
      // is, and one number with two values is one number nobody can check.
      // Looking it up per block would therefore find it missing in the light
      // theme and skip the sweep exactly where the sweep exists to look.
      const foldAlpha = Number(
        TM_BLOCKS.find((b) => b.selector === ':root')?.values.get('--tm-fold-alpha'),
      );
      expect(Number.isFinite(foldAlpha), '--tm-fold-alpha is not a number').toBe(true);

      const offenders: string[] = [];
      // ⚠️ `--tm-smaller` IS NO LONGER AN INPUT TO ANY COMPOSITE, AND IT IS
      // STILL A FILL THE MAP PAINTS. Since the tint was turned round, the one
      // fold that reaches this token is the branchless one — the root's own
      // tail, which has no parent fill to take and is drawn flat in it. Dropping
      // the token from the composites without adding it here would have removed
      // it from the firewall entirely, which is how a sweep quietly narrows.
      for (const role of ROLE_COLOURS) {
        if (values.get(role) === smaller) {
          offenders.push(`${selector} the branchless fold fill ${smaller!} IS ${role}`);
        }
      }
      for (const fill of fills) {
        const tint = compositeOver(fill, foldAlpha, canvas!);
        const composites: [string, string][] = [
          ['stroke', compositeOver('#ffffff', alphaOf(edge!), fill)],
          ['fold tint', tint],
        ];
        // The dot grid sits on the fold tint, so it is a composite of a
        // composite — the deepest the map stacks, and the one nobody would
        // think to check by hand.
        composites.push(['fold dot', compositeOver('#ffffff', alphaOf(dot!), tint)]);
        for (const [what, result] of composites) {
          for (const role of ROLE_COLOURS) {
            if (values.get(role) === result) {
              offenders.push(`${selector} ${what} over ${fill} composites to ${role}`);
            }
          }
        }
      }
      expect(offenders).toEqual([]);
    }
  });

  it('the Kind mode fills obey the same rule — they are fills too', () => {
    // Kind mode paints the same tiles from a different table, so a collision
    // here is the identical bug arriving through the other colour mode. It is a
    // separate clause rather than a widened one because the family is separate:
    // somebody adding a seventh Kind class must trip an assertion that names
    // Kind, not one that happens to catch it.
    const offenders: string[] = [];
    for (const { selector, values } of TM_BLOCKS) {
      for (const [prop, value] of values) {
        if (!prop.startsWith('--tm-kind-')) continue;
        for (const role of ROLE_COLOURS) {
          if (values.get(role) === value) offenders.push(`${selector} ${prop}: ${value} IS ${role}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('the two ruled nudges have not been reverted to the spec values', () => {
    // The clause above would already catch a revert WHILE the roles hold those
    // values. This one holds when they do not: revalue `--accent` to something
    // else, drop `#8B6FF0` back into the ramp, and the arithmetic clause goes
    // quiet while the palette has silently un-fixed itself. Pinning the two
    // literals the spec shipped is what closes that.
    const offenders: string[] = [];
    for (const { selector, values } of TM_BLOCKS) {
      for (const [prop, forbidden] of Object.entries(SPEC_COLLISIONS)) {
        const value = values.get(prop);
        expect(value, `${selector} has no ${prop}`).toBeDefined();
        if (value === forbidden) offenders.push(`${selector} ${prop} is back to ${forbidden}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no --tm-* token reaches a role colour through var(), except the two bridges', () => {
    const crossings = tokenDeclarations
      .filter(({ decl }) => decl.prop.startsWith('--tm-'))
      .filter(({ decl }) => !(decl.prop in TM_BRIDGES))
      .filter(({ decl }) => varRefs(decl.value).some((r) => ROLE_FAMILY.includes(r)))
      .map(({ decl }) => `${decl.prop}: ${decl.value}`)
      .sort();
    expect(crossings).toEqual([]);
  });

  it('no role token reaches a --tm-* token', () => {
    // The other direction, and it is the one that would be caught late: the map
    // is looked at constantly and a wrong tile gets noticed, but a button
    // quietly inheriting a branch colour looks like a design choice.
    const crossings = tokenDeclarations
      .filter(({ decl }) => ROLE_FAMILY.includes(decl.prop))
      .filter(({ decl }) => varRefs(decl.value).some((r) => r.startsWith('--tm-')))
      .map(({ decl }) => `${decl.prop}: ${decl.value}`)
      .sort();
    expect(crossings).toEqual([]);
  });

  it('the bridges exist, are edge-named, and resolve what they are supposed to', () => {
    for (const [token, target] of Object.entries(TM_BRIDGES)) {
      const bridge = tokenDeclarations.find(({ decl }) => decl.prop === token);
      expect(bridge, `${token} is gone — delete the bridge or restore it`).toBeDefined();
      expect(varRefs(bridge!.decl.value), `${token} must resolve ${target}`).toContain(target);
      // ⚠️ THE CLAUSE THAT ACTUALLY HOLDS RULING 8. Hover and selection land on
      // tiles as EDGES. A `--tm-select-fill` naming the same token would pass
      // every assertion above it.
      expect(token, `${token} must be an edge`).toMatch(/-edge$/);
    }
  });

  it('no rule paints a treemap surface with a role colour', () => {
    // The sheets' half. The tiles are drawn by code, but the well, the toolbar
    // and the status bar are drawn here, and a `background: var(--accent)` on
    // `.tm-well` would put the selection colour under every tile in the app.
    const offenders = allRules
      .filter(({ rule }) => /\btm-|treemap/.test(rule.selector))
      .flatMap(({ sheet, rule }) =>
        rule.declarations
          .filter((d) => /^(background|background-color|fill)$/.test(d.prop))
          .filter((d) => varRefs(d.value).some((r) => ROLE_COLOURS.includes(r)))
          .map((d) => `${sheet} ${rule.selector} { ${d.prop}: ${d.value} }`),
      )
      .sort();
    expect(offenders).toEqual([]);
  });

  it('NOTHING on the canvas is the destructive colour any more', () => {
    // ⚠️ THIS CLAUSE USED TO ALLOW EXACTLY ONE MATCH AND NOW ALLOWS NONE, AND THE
    // RETIRED VERSION IS KEPT BECAUSE IT IS THE ARGUMENT SOMEBODY WILL REACH FOR
    // THE NEXT TIME A ROSE IS CONVENIENT.
    //
    // It read: `--destructive` and `--tm-branch-3-d4` are the same literal —
    // ΔE 0.00 — because the spec put its rose depth-4 fill and its destructive
    // role on one value. Ruling 8 names two nudges and this was not one of them,
    // because `--destructive` is a LABEL colour on a control and never lands on
    // the canvas, so the two surfaces never meet. That argument held for exactly
    // one token, and this clause was the fence around it.
    //
    // ⚠️ THE FENCE IS NOT NEEDED BECAUSE THE TOKEN IS GONE. The design-review
    // pass cut the branch family to a container fill and a leaf fill, and
    // `#E0708F` was the deleted fourth step. So the assertion tightens rather
    // than relaxing: no `--tm-*` value may be `--destructive` at all. That is a
    // strictly stronger claim than the one it replaces, and it is the claim the
    // old comment said it wished it could make.
    //
    // (`--tm-kind-document` is the rose Kind class and is deliberately one step
    // in, ΔE 9.04 away — a Kind fill IS the canvas, so it could never have taken
    // the exemption in the first place.)
    for (const { selector, values } of TM_BLOCKS) {
      const destructive = values.get('--destructive');
      expect(destructive, `${selector} has no --destructive`).toBeDefined();
      const matches = [...values]
        .filter(([prop, value]) => prop.startsWith('--tm-') && value === destructive)
        .map(([prop]) => prop);
      expect(
        matches,
        `${selector}: a tile fill is wearing the app's word for "this will be destroyed"`,
      ).toEqual([]);
    }
  });
});

/* ========================================================================
   4b · THE INSPECTOR NEVER ANIMATES
   ===================================================================== */

/**
 * `docs/design.md`, stated as a rule rather than a preference:
 *
 *   *The inspector panel's text is never animated. It must track the cursor
 *   instantly. A crossfade on the inspector makes the entire sweep feel laggy,
 *   and the sweep is the product. No duration token may ever be applied to it.*
 *
 * ⚠️ IT IS A TEST BECAUSE THE MISTAKE IS ATTRACTIVE. Every other panel in this
 * sheet transitions its hover, and the inspector's rows look exactly like the
 * things that do — so "make the row highlight fade in like the others" is a
 * consistency improvement that would silently cost the product its primary
 * interaction. `views/inspector.ts` goes to considerable lengths on the same
 * requirement (a fixed row pool, a per-frame early-out, no DOM created on the
 * hover path); a `transition` added here would undo all of it from a file nobody
 * would think to look in while profiling the renderer.
 *
 * The scan is by SELECTOR, which is the honest limit: it cannot see a transition
 * inherited from a shorthand on an ancestor, and it does not try to.
 */
describe('nothing in the inspector rail animates', () => {
  const inspectorRules = allRules.filter(({ rule }) => /(^|[\s,>])[.#]inspector/.test(rule.selector));

  it('declares no transition or animation on any inspector rule', () => {
    const offenders = inspectorRules
      .flatMap(({ sheet, rule }) =>
        rule.declarations
          .filter((d) => /^(transition|animation)(-|$)/.test(d.prop))
          .map((d) => `${sheet} ${rule.selector} { ${d.prop}: ${d.value} }`),
      )
      .sort();
    expect(offenders).toEqual([]);
  });

  it('is looking at the rules it claims to be looking at', () => {
    // The non-vacuity half: a selector-matching typo would make the scan above
    // pass by inspecting nothing at all.
    const selectors = inspectorRules.map(({ rule }) => rule.selector);
    expect(selectors).toContain('.inspector');
    expect(selectors).toContain('.inspector__row');
    expect(selectors).toContain('.inspector__tree');
    expect(selectors).toContain('#inspector-name');
    expect(inspectorRules.length).toBeGreaterThan(8);
  });

  it('covers the proportional bar, which is the most animatable thing in the rail', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ NAMED SEPARATELY BECAUSE THE PROHIBITION IS HARDEST TO BELIEVE    │
    // │  HERE. `.inspector__bar` is a bar whose WIDTH changes, which is the   │
    // │  canonical thing to put a transition on — and its width changes on    │
    // │  every mouse-move, so an eased width would be a curve on the exact    │
    // │  per-frame path the rule exists to protect. It would also look good   │
    // │  while doing it, which is why "the scan already covers `.inspector`"  │
    // │  is not enough: the next reader has to meet the refusal by name.      │
    // └───────────────────────────────────────────────────────────────────────┘
    const bar = (rulesBySheet.get('components.css') ?? []).find(
      (r) => r.selector === '.inspector__bar',
    );
    expect(bar, '.inspector__bar is missing — delete this clause or restore the rule').toBeDefined();
    for (const prop of ['transition', 'transition-property', 'animation', 'animation-name']) {
      expect(declaration(bar!, prop), `.inspector__bar { ${prop} }`).toBeUndefined();
    }
    // And the two declarations the bar cannot work without, asserted here
    // because they are a PAIR: the negative index needs a stacking context on
    // the row, or it escapes and paints behind the rail's opaque ground.
    expect(declaration(bar!, 'z-index')).toBe('var(--z-behind)');
    const row = (rulesBySheet.get('components.css') ?? []).find(
      (r) => r.selector === '.inspector__row',
    );
    expect(declaration(row!, 'position'), '.inspector__bar has nothing to anchor to').toBe(
      'relative',
    );
    expect(
      declaration(row!, 'isolation'),
      'without this the bar\'s -1 escapes the row and paints behind the rail',
    ).toBe('isolate');
  });

  it('orders __name after __value, and __size after __key', () => {
    // ⚠️ A CASCADE-ORDER DEPENDENCY, ASSERTED BECAUSE IT IS INVISIBLE.
    // `views/inspector.ts` puts TWO classes on each cell —
    // `.inspector__value .inspector__name` and `.inspector__key .inspector__size`
    // — so each pair has EQUAL specificity and the later rule in the file wins.
    // `.inspector__value` sets `text-align: right`, which is correct for a byte
    // count and wrong for a file name; `.inspector__name` overrides it. Move that
    // rule up and every name in the rail silently right-aligns, with no error and
    // nothing in either file looking wrong.
    const components = rulesBySheet.get('components.css') ?? [];
    const at = (selector: string): number => components.findIndex((r) => r.selector === selector);
    for (const [base, override] of [
      ['.inspector__value', '.inspector__name'],
      ['.inspector__key', '.inspector__size'],
    ] as const) {
      expect(at(base), `${base} is missing`).toBeGreaterThanOrEqual(0);
      expect(at(override), `${override} is missing`).toBeGreaterThanOrEqual(0);
      expect(at(override), `${override} must come after ${base}`).toBeGreaterThan(at(base));
    }
  });
});

/* ========================================================================
   5 · THE LIGHT BLOCK RESTATES COLOUR DECISIONS AND NOTHING ELSE
   ===================================================================== */

/**
 * tokens.css states the rule and this holds it to it:
 *
 *   *Only tokens whose value is a COLOUR decision are restated in the light
 *   block. Lengths, durations, radii and font stacks are theme-independent and
 *   are defined once.*
 *
 * The failure it prevents is a slow one. A length that gets restated in the
 * light block is a length with two values, only one of which anybody ever sees —
 * so it drifts, and the day light mode is switched on the layout moves for
 * reasons nobody can trace to a decision. It is also how a stacking order or a
 * duration ends up theme-dependent, which is nonsense that reads as thoroughness.
 */
const NON_COLOUR_PREFIXES = [
  '--z-',
  '--dur-',
  '--ease',
  '--fs-',
  '--lh-',
  '--fw-',
  '--space-',
  '--radius-',
  '--tracking-',
  '--font-',
  '--control-',
  '--gap-',
  '--window-',
  '--row-',
  '--bar-',
  '--inspector-',
  '--collector-',
  '--crumbs-',
  '--titlebar-',
  '--traffic-',
  '--progress',
  // The treemap's lengths and counts. ⚠️ THE `--tm-*` FAMILY CANNOT BE EXCLUDED
  // BY PREFIX, because most of it IS colour — so each non-colour member is named
  // individually, and a new one has to be added here deliberately. In
  // particular `--tm-label-size`/`--tm-label-weight` are listed and
  // `--tm-label-dark` is NOT: the first two are type, the third is ink.
  '--tm-gap',
  '--tm-pad-',
  '--tm-radius-',
  '--tm-depth',
  '--tm-label-size',
  '--tm-label-weight',
  '--tm-hover-edge-w',
  '--tm-select-edge-w',
  '--tm-marquee-edge-w',
  '--tm-hatch-w',
  '--tm-hatch-gap',
  '--tm-select-chip',
  // The design review's additions, each filed by the same test the family
  // already applies: is this a COLOUR decision, or a length/count/alpha?
  // ⚠️ THE `--tm-tile-edge` PAIR SPLITS ACROSS THE LINE AND THAT IS THE POINT OF
  // NAMING MEMBERS INDIVIDUALLY. `--tm-tile-edge` is a colour and IS paired;
  // `--tm-tile-edge-w` is a stroke width and is not. Same for the fold: the tint
  // strength and the lattice pitch are numbers, the dot is ink.
  '--tm-tile-edge-w',
  '--tm-fold-alpha',
  '--tm-fold-dot-gap',
  // The rail bar's strength. An alpha, for the reason `--tm-dim-*` are alphas:
  // it says HOW FAR a wash is suppressed, not what colour anything is — the
  // colour is the branch fill the view writes, and that one does have a pair.
  '--tm-bar-alpha',
  // The canvas edge inset. A length, and the one member of the geometry family
  // that is CSS's rather than the engine's.
  '--tm-well-pad',
  '--crumb-row-h',
  // ⚠️ THE DIM LEVELS ARE ALPHAS AND AN ALPHA IS NOT A COLOUR DECISION, which is
  // a call worth stating rather than leaving to look obvious. They say HOW FAR a
  // fill is suppressed, not what colour anything is — the fill they multiply is
  // the branch ramp, which does have a light pair. Where they DO vary is
  // `prefers-contrast: more`, and that is a different axis with its own block at
  // the foot of tokens.css. A `--tm-dim-*` appearing in the light block would be
  // one number with two values, only one of which anybody can ever see.
  '--tm-dim-',
  '--toolbar-',
  '--status-bar-',
  '--filter-',
  // The style-reference pass's additions. ⚠️ `--leading-*` is a SEPARATE FAMILY
  // from `--lh-*` on purpose: the three multipliers survive for prose off the
  // ramp, and every ramp STEP now carries an absolute leading, because the
  // reference's leadings are absolute and no multiplier set can express them —
  // the two 11px steps want 15 and 14, which is impossible in principle for a
  // factor. A `--leading-*` in the light block would be a length wearing a
  // colour's mechanism.
  '--leading-',
  // Glyph and control boxes. They exist because several rules were sizing a BOX
  // out of the SPACING scale, so remapping `--space-5` 20 → 22 would have
  // resized every icon and checkbox in the app as a side effect of a gap
  // decision. A diameter is not a gap — and it is not a colour either.
  // ⚠️ `--chip-h` is named EXACTLY rather than by a `--chip-` prefix, because
  // `--chip-bg` and `--chip-bg-hover` ARE colours and ARE paired across the two
  // theme blocks. A prefix here would silently exempt them.
  '--icon-',
  '--checkbox-',
  '--chip-h',
  // The standing-state mark's box. ⚠️ IT WAS `--tm-dot` AND IT LEFT THE TREEMAP
  // FAMILY at the visual-target pass: the bin's key became the same 7px square
  // the FDA band's caution mark wears, which makes its geometry a chrome
  // decision about a glyph box rather than a claim about the canvas. Only the
  // COLOUR stayed behind — `.collector__dot` still resolves `--tm-select-edge`.
  // A diameter is not a gap, and neither is a corner: the paired
  // `--radius-marker` is already covered by `--radius-`.
  '--marker-',
];

describe('the light block is a colour block', () => {
  const lightProps = tokenRules
    .filter((rule) => rule.selector.includes("data-theme='light'"))
    .flatMap((rule) => rule.declarations)
    .map((d) => d.prop);

  it('restates no length, duration, stacking order or font stack', () => {
    const offenders = lightProps
      .filter((prop) => NON_COLOUR_PREFIXES.some((pre) => prop.startsWith(pre)))
      .sort();
    expect(offenders).toEqual([]);
  });

  it('restates nothing the dark block did not define first', () => {
    // A light-only token is a value that can never be read, because nothing sets
    // the attribute — so it is dead code that looks like a decision. It is also
    // how a token ends up defined in one theme and undefined in the other, which
    // resolves to nothing and drops the declaration silently.
    const dark = new Set(
      tokenRules
        .filter((rule) => rule.selector === ':root' && rule.within.length === 0)
        .flatMap((rule) => rule.declarations)
        .map((d) => d.prop),
    );
    const orphans = [...new Set(lightProps)].filter((prop) => !dark.has(prop)).sort();
    expect(orphans).toEqual([]);
  });

  it('every restated value is byte-equal to its dark twin, because the block CLAIMS to be a mirror', () => {
    // ⚠️ THIS HOLE SHIPPED THREE DIVERGENCES BEFORE ANYTHING ASSERTED IT. The
    // block's own header says it restates the dark values unchanged, and until
    // the suite-style pass (2026-08-23) the suite checked the prop NAMES only —
    // so `--line-faint-contrast`/`--line-contrast`/`--line-strong-contrast`
    // sat in the light block with a different colour AND different alphas for
    // three passes, green the whole time (found by the suite-style spike;
    // ruling P8 in `docs/briefs/suite-style-context.md`). A mirror nothing
    // compares is gotcha 12 wearing a theme attribute.
    //
    // ⚠️ WHEN A REAL LIGHT THEME SHIPS, THIS TEST IS THE FIRST THING THAT GOES
    // RED, AND THAT IS THE DESIGN: deleting it is the deliberate act that says
    // "the block stopped being a mirror on purpose". BooksyBear's
    // `:root[data-theme='light']` block is the recorded template for that day.
    const darkValues = new Map(
      tokenRules
        .filter((rule) => rule.selector === ':root' && rule.within.length === 0)
        .flatMap((rule) => rule.declarations)
        .map((d) => [d.prop, d.value.trim()] as const),
    );
    const light = tokenRules
      .filter((rule) => rule.selector.includes("data-theme='light'"))
      .flatMap((rule) => rule.declarations);
    const divergent = light
      .filter((d) => darkValues.has(d.prop) && darkValues.get(d.prop) !== d.value.trim())
      .map((d) => `${d.prop}: light has ${d.value.trim()}, dark has ${darkValues.get(d.prop)}`)
      .sort();
    expect(divergent).toEqual([]);
  });
});

/* ========================================================================
   5b · THE SPEC'S VALUES ACTUALLY LANDED
   ===================================================================== */

/**
 * ⚠️ A DELIBERATELY DIFFERENT KIND OF ASSERTION FROM EVERYTHING ELSE IN THIS
 * FILE, AND THE DIFFERENCE IS WORTH STATING BEFORE THE VALUES.
 *
 * Every other clause here pins a STRUCTURE — no literal outside tokens.css, no
 * positioned element without stacking intent, no crossing between two
 * namespaces. Those survive any revaluation, which is what makes them worth
 * having. This block pins VALUES, which is normally the brittle kind of test
 * nobody thanks you for.
 *
 * It earns its place for one reason: THESE PARTICULAR NUMBERS ARE A CONTRACT
 * WITH A DOCUMENT, not a design decision this repo made. `docs/briefs/
 * treemap-context.md` §Tokens is normative and was written outside this
 * codebase; the surfaces and the text ramp are quoted from it. A drift here is
 * not "somebody retuned a grey", it is "the stylesheet and the spec have
 * silently stopped agreeing", and the only place that would ever be noticed is
 * a design review nobody has scheduled.
 *
 * So: if a value below is changed ON PURPOSE, the spec changed too, and this
 * list changes in the same commit. That is the whole protocol, and it is the
 * same one `docs/scanner-contract.md` gets.
 *
 * ⚠️ THE PROTOCOL FIRED, ONCE: the suite-style pass (2026-08-23,
 * `docs/briefs/suite-style-context.md`) revalued every cool neutral warm —
 * surfaces, lines, text, hatch — and amended `docs/briefs/treemap-context.md`
 * §Tokens in the same commit as this table. The roles, the inks on them and
 * `--tm-label-dark` did not move; the derivation for every value that did is
 * in the suite-style brief's §Derivations.
 */
const SPEC_SURFACES: Readonly<Record<string, string>> = {
  '--surface-0': '#1a1714', // app bg
  '--surface-chart': '#1d1a16', // canvas
  '--surface-1': '#201d18', // raised
  '--surface-2': '#262219', // row hover
  '--line': '#353128', // hairline
  '--line-faint': '#322e25', // internal
  '--text': '#f3efe7',
  '--text-2': '#e8e2d6',
  '--text-dim': '#c9c2b4',
  '--text-muted': '#9c958a',
  '--accent': '#8b6ff0',
  '--selection': '#4fd1c5',
  '--destructive': '#e0708f',
  '--text-on-accent': '#0b0a14',
  '--text-on-selection': '#04241f',
  '--tm-label-dark': '#1b1330',
  // ⚠️ `--tm-smaller` IS NOT IN THIS TABLE ANY MORE, AND ITS ABSENCE IS THE
  // PROTOCOL RATHER THAN A GAP. Every other entry here is a value quoted from
  // `docs/briefs/treemap-context.md` §Tokens, which is normative and was written
  // outside this codebase — so a drift means the stylesheet and the spec have
  // stopped agreeing. The fold grey stopped being one of those the moment the
  // design review overruled it: the spec's `#2A2C33` was DARKER THAN THE CANVAS,
  // which drew the map's one "there is more here" object as a hole. That is a
  // decision this repo made against the document, so it is pinned in §6e where
  // the two-greys arithmetic that chose it lives, not here where the entries mean
  // "the spec said so".
  '--tm-hatch-a': '#262219',
  '--tm-hatch-b': '#201d18',
  '--tm-hatch-edge': '#5a534a',
};

describe("the spec's surfaces, ramp and roles are the values that landed", () => {
  const dark = new Map(
    tokenRules
      .filter((rule) => rule.selector === ':root' && rule.within.length === 0)
      .flatMap((rule) => rule.declarations)
      .map((d) => [d.prop, d.value.trim().toLowerCase()] as const),
  );

  it('declares every spec value in the dark block', () => {
    const wrong = Object.entries(SPEC_SURFACES)
      .filter(([prop, value]) => dark.get(prop) !== value)
      .map(([prop, value]) => `${prop} is ${dark.get(prop) ?? '(missing)'}, spec says ${value}`);
    expect(wrong).toEqual([]);
  });

  it('the canvas colour is still an alias of the well, not a second literal', () => {
    // Two names holding one colour is fine exactly when one is DEFINED as the
    // other. The map's paint routine reads `--tm-canvas` and never has to know
    // which shell surface it landed on; a literal here would be a seam waiting
    // to appear the next time one of them is retuned. (The sunburst's
    // `--dv-backdrop` was the same alias of the same surface, and went with it.)
    expect(dark.get('--tm-canvas')).toBe('var(--surface-chart)');
  });

  it('the chrome surfaces are aliases of the window body', () => {
    // The treemap inverted the ramp: the canvas is ABOVE the chrome now, so the
    // rails and strips no longer sit a step over the body — they ARE the body,
    // separated by hairlines. Written as aliases so they cannot drift apart, and
    // asserted because a later "let me just give the toolbar its own grey" is
    // exactly how a three-way seam appears.
    for (const prop of ['--surface-chrome', '--surface-inspector', '--surface-collector']) {
      expect(dark.get(prop), prop).toBe('var(--surface-0)');
    }
  });

  it('the <select> chevron data URI carries the current --text-faint', () => {
    // ⚠️ THE ONE COLOUR IN THE APP NO CASCADE CAN KEEP IN STEP, so the test does
    // it instead. A data URI cannot read a custom property; base.css hardcodes
    // the stroke and its comment says "keep in step by hand", and by hand it
    // already drifted once — the treemap revision moved `--text-faint` from a
    // warm cream to a near-neutral grey and left a brown chevron on every
    // `<select>` in the window. Nothing in the build could see it: not the
    // literal scan (it is an allowlisted exception), not typecheck, not a human
    // reading either file alone.
    const faint = dark.get('--text-faint');
    expect(faint, '--text-faint is missing').toMatch(/^#[0-9a-f]{6}$/);
    const select = (rulesBySheet.get('base.css') ?? []).find((r) => r.selector === 'select');
    const image = declaration(select!, 'background-image') ?? '';
    const stroke = /stroke='%23([0-9a-fA-F]{6})'/.exec(image)?.[1];
    expect(stroke, 'the chevron URI no longer carries a stroke colour').toBeDefined();
    expect(`#${(stroke ?? '').toLowerCase()}`).toBe(faint);
  });
});

/* ========================================================================
   5c · DURATIONS ARE MILLISECONDS, AND TYPE HAS TWO VOICES
   ===================================================================== */

/**
 * ⚠️ THE SECONDS TRAP IS REAL AND IT IS SILENT, WHICH IS WHY IT IS A TEST.
 * `renderer-chart.test.ts` already refuses seconds where a token is READ BY
 * JAVASCRIPT — `parseFloat('0.35s')` is 0.35, so a 350ms morph becomes a third
 * of a millisecond and the animation is simply gone, with no error anywhere.
 * This is the same guard one layer up, at the declarations: any `--dur-*` that
 * ever ships as `0.32s` is correct CSS, wrong the moment anything reads it, and
 * indistinguishable from correct in review.
 */
describe('every duration token is written in milliseconds', () => {
  const durations = tokenRules
    .flatMap((rule) => rule.declarations)
    .filter((d) => d.prop.startsWith('--dur-'));

  it('found the durations it audits', () => {
    expect(durations.length).toBeGreaterThan(6);
    const names = durations.map((d) => d.prop);
    // The treemap's three. The sunburst's `--dur-reroot` sat beside them for
    // the additive phase and was deleted with the chart that read it.
    for (const name of ['--dur-zoom', '--dur-hover', '--dur-scan-tick']) {
      expect(names, `${name} is missing`).toContain(name);
    }
  });

  it('refuses seconds', () => {
    const offenders = durations
      .filter((d) => !/^\d+ms$/.test(d.value.trim()))
      .map((d) => `${d.prop}: ${d.value}`);
    expect(offenders).toEqual([]);
  });
});

/**
 * THE TYPE SYSTEM HAS TWO VOICES AND EVERY NUMBER IS IN THE SECOND ONE.
 *
 * ⚠️ `tabular-nums` IS A CORRECTNESS REQUIREMENT, NOT A REFINEMENT, and that is
 * why the pairing is asserted rather than trusted. The inspector re-renders on
 * every mouse-move: with proportional digits a value going from 1.1 GB to 9.8 GB
 * changes width, so a number that is only changing its MEANING also changes its
 * POSITION, and a column of them never lines up. Any rule that reaches for the
 * numeric face has taken on that requirement whether or not it remembered to.
 */
/**
 * ⚠️ THE FACE HAS TWO JOBS AND ONLY ONE OF THEM NEEDS TABULAR FIGURES, WHICH IS
 * WHY THERE IS A TABLE HERE RATHER THAN A BLANKET RULE.
 *
 *   · AS A NUMBER — a byte count, a percentage, an item count, a version. These
 *     re-render under a moving cursor and MUST be tabular, or a value that is
 *     only changing its meaning also changes its width.
 *   · AS A REGISTER — a path, and the raw text of something that failed. These
 *     are monospace because they are machine output that a person will select
 *     and paste, not because they are digits. `tabular-nums` on them is inert:
 *     it would neither help nor hurt, and asserting it would teach the next
 *     person that the property is decoration.
 *
 * Every row carries its reason, and the dead-entry clause below keeps the table
 * honest — the same discipline the stacking and literal allowlists get.
 */
const NUMERIC_FACE_NOT_A_NUMBER: Readonly<Record<string, string>> = {
  '.inspector__path':
    'a filesystem path, not a number. It is monospace because it is machine output somebody is about to select and paste into a terminal, and it WRAPS where every number in this app truncates — a truncated path is not useful to paste, so column alignment is not what this rule is for.',
  '.tech__body':
    'the raw text of whatever failed, quoted verbatim behind the refusal’s disclosure. It is monospace so it reads as an artefact the app did not write; it has no columns and no digits to line up.',
  '.sheet__item-path':
    'the display path on a confirm-sheet row — the same kind of string as .inspector__path and exempt for the same reason. It is monospace because it is machine output somebody is about to read character by character to check it is the right thing, not because it is a column of figures. Unlike the rail’s path it ellipses rather than wrapping, because this card has a height it must not exceed and forty rows that could each take three lines.',
};

describe('the numeric voice is monospace and tabular, everywhere it is used', () => {
  const numericRules = allRules.filter(({ rule }) =>
    rule.declarations.some((d) => d.prop === 'font-family' && d.value.includes('--font-num')),
  );

  it('is looking at the rules it claims to be looking at', () => {
    expect(numericRules.length).toBeGreaterThan(3);
  });

  it('every rule that takes the numeric face for a NUMBER sets tabular figures', () => {
    const offenders = numericRules
      .filter(({ rule }) => declaration(rule, 'font-variant-numeric') === undefined)
      .filter(({ rule }) => !(rule.selector in NUMERIC_FACE_NOT_A_NUMBER))
      .map(({ sheet, rule }) => `${sheet} ${rule.selector}`)
      .sort();
    expect(offenders).toEqual([]);
  });

  it('has no dead exemption, and every exemption states a reason', () => {
    // Without this, a rule that was renamed, deleted, or has since grown
    // `font-variant-numeric` leaves a row behind that reads as a considered
    // exemption and exempts nothing — and the next person to meet a real
    // offender finds a precedent for adding one.
    const live = new Set(
      numericRules
        .filter(({ rule }) => declaration(rule, 'font-variant-numeric') === undefined)
        .map(({ rule }) => rule.selector),
    );
    const dead = Object.keys(NUMERIC_FACE_NOT_A_NUMBER).filter((sel) => !live.has(sel));
    expect(dead).toEqual([]);
    for (const [selector, reason] of Object.entries(NUMERIC_FACE_NOT_A_NUMBER)) {
      expect(reason.length, `${selector} has no reason`).toBeGreaterThan(60);
    }
  });

  it('the three suite voices are declared, each with its system tail intact', () => {
    // ⚠️ INVERTED BY THE SUITE-STYLE PASS (2026-08-23, decision D1), AND THE
    // DEFENCE DID NOT CHANGE HANDS. The treemap revision retired the three
    // self-hosted families because a font must never be the one thing in the
    // product that can fail; the suite restyle brings them back with that
    // argument intact — every stack keeps its full system tail one comma away,
    // and `font-display: swap` in fonts.css means every failure mode degrades
    // to exactly the two system faces the tombstone shipped. What this clause
    // now pins is that the tails are REALLY there: a tidy-up that trims
    // "redundant" fallbacks from a stack is the edit that turns a missing
    // woff2 from invisible into a Times New Roman window.
    const dark = new Map(
      tokenRules
        .filter((rule) => rule.selector === ':root' && rule.within.length === 0)
        .flatMap((rule) => rule.declarations)
        .map((d) => [d.prop, d.value.trim()] as const),
    );
    expect(dark.get('--font-ui')).toMatch(/^'Geist',/);
    expect(dark.get('--font-ui')).toContain('-apple-system');
    expect(dark.get('--font-num')).toMatch(/^'Space Mono',/);
    expect(dark.get('--font-num')).toContain('ui-monospace');
    expect(dark.get('--font-num')).toContain('monospace');
    // The display FACE is back and is no longer an alias: Fredoka, the
    // suite-majority display voice (Cast Gorilla and StreamMagpie both carry
    // it), chosen over a DriveShark-specific face by user decision.
    expect(dark.get('--font-display')).toMatch(/^'Fredoka',/);
    expect(dark.get('--font-display')).toContain('sans-serif');
    // And a family is named ONLY where families belong — the stacks in
    // tokens.css and the @font-face rules in fonts.css. A family name in
    // base.css or components.css would be a raw font literal: the same bug as
    // a raw colour, in the one namespace the literal ban's regex cannot see.
    for (const sheet of ['base.css', 'components.css', 'index.css']) {
      const text = stripComments(read(sheet));
      for (const family of ['Fredoka', 'Geist', 'Space Mono']) {
        expect(text, `${sheet} names ${family} outside the token and fonts files`).not.toContain(
          family,
        );
      }
    }
    for (const family of ['Fredoka', 'Geist', 'Space Mono']) {
      expect(
        stripComments(read('fonts.css')),
        `fonts.css does not declare ${family}`,
      ).toContain(family);
    }
  });
});

/* ========================================================================
   5d · ONE CLAIM, ONE COLOUR — AND ONE SENTENCE THAT MUST NOT PUSH ANOTHER
   ===================================================================== */

/**
 * ⚠️ THE SAME FACT ON TWO SURFACES MUST WEAR THE SAME COLOUR, AND NOTHING BUT A
 * TEST CAN HOLD THAT.
 *
 * `regenerates` is one claim from one rule table in the engine, and the user
 * meets it twice: as a badge in the inspector when the cursor is on a tile, and
 * as a chip on the confirm sheet when that tile is about to be deleted. The two
 * are written in different sections of components.css by different passes, they
 * are never on screen together, and a reviewer reading either one alone has no
 * way to notice the other has drifted. That is the exact shape of failure a
 * structural test is for — the surfaces are separated in space, in the file and
 * in time.
 *
 * The cost of drift is not cosmetic. A user learns "amber means it will come
 * back" in the rail, and then meets a differently-coloured chip on the surface
 * where they are authorising a deletion. The one moment the vocabulary has to
 * hold is the one where somebody is deciding whether to destroy something.
 */
describe('one claim wears one colour across every surface it appears on', () => {
  const ruleFor = (selector: string) =>
    (rulesBySheet.get('components.css') ?? []).find((r) => r.selector === selector);

  it('the regenerates badge and the regenerates chip take the same pair', () => {
    const badge = ruleFor('.inspector__badge--regenerates');
    const chip = ruleFor('.sheet__risk--regenerates');
    expect(badge, '.inspector__badge--regenerates is missing').toBeDefined();
    expect(chip, '.sheet__risk--regenerates is missing').toBeDefined();

    // Asserted as the TOKEN NAMES rather than as resolved values, deliberately:
    // the point is that the two rules make one decision, so they have to name
    // one token. Two rules that happened to resolve the same hex through two
    // different tokens would satisfy a value comparison and would drift the
    // first time either token moved.
    for (const [name, rule] of [
      ['badge', badge!],
      ['chip', chip!],
    ] as const) {
      expect(declaration(rule, 'background'), `${name} background`).toBe('var(--warn-soft)');
      expect(declaration(rule, 'color'), `${name} ink`).toBe('var(--warn)');
    }
  });

  it('neither of them, nor anything else on the sheet, takes the destructive rose', () => {
    // ⚠️ `--destructive` IS THE BUTTON AND NOTHING ELSE ON THAT CARD. "This will
    // come back on its own" is reassurance, not danger: colouring it with the
    // destructive hue would tell somebody the safest row in the list was the
    // riskiest one. The scan covers the whole sheet and the whole bin, because
    // the tempting place to reach for the rose is a refused row — and a refusal
    // is not a failure and not a danger either. It is the app saying no before
    // anything has happened.
    const offenders = allRules
      .filter(({ rule }) => /\bsheet__|collector__/.test(rule.selector))
      .filter(({ rule }) => !/--accept|--delete|\bsheet__accept\b|\bcollector__delete\b/.test(rule.selector))
      .flatMap(({ sheet, rule }) =>
        rule.declarations
          .filter((d) => varRefs(d.value).includes('--destructive'))
          .map((d) => `${sheet} ${rule.selector} { ${d.prop} }`),
      )
      .sort();
    expect(offenders).toEqual([]);
  });
});

/* ========================================================================
   5e · THE RAIL'S GEOMETRY, WHERE IT IS A USABILITY CLAIM RATHER THAN A LOOK
   ===================================================================== */

/**
 * ⚠️ THE INSPECTOR RE-RENDERS ON EVERY MOUSE-MOVE, SO ANY BLOCK ABOVE THE LIST
 * THAT CHANGES HEIGHT MOVES EVERY ROW UNDER THE CURSOR WHILE THE USER IS AIMING
 * AT ONE — and the rail's two buttons stage things for deletion. That is the
 * argument these three assertions carry; none of them is about how the panel
 * looks.
 */
describe('the rail does not move under a pointer that is aiming at it', () => {
  const ruleFor = (selector: string) =>
    (rulesBySheet.get('components.css') ?? []).find((r) => r.selector === selector);
  const components = read('components.css');

  it('reserves two lines for the stats block, because the stats line wraps', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ MEASURED, NOT ASSUMED, AND THE MEASUREMENT IS WHY THE FLOOR IS    │
    // │  TWO LINES RATHER THAN A GUESS.                                       │
    // │                                                                      │
    // │  In a hidden Electron window against this stylesheet at the shipped   │
    // │  rail `[verified: run 2026-08-17]`: `--inspector-w` is 320px, and     │
    // │  `--space-4` padding either side plus the 1px border leave the line   │
    // │  exactly 287px. `views/inspector.ts` gives the line `.num`, so it is  │
    // │  set in `--font-num` — MONOSPACE — at `--fs-xs`, which makes 287px a  │
    // │  hard budget of about 43 characters:                                  │
    // │                                                                      │
    // │    `113 items · 41% of Macintosh HD · folder`        40 ch  1 line    │
    // │    `99 items · 81% of Macintosh HD · home folder`    44 ch  2 lines   │
    // │    the four-clause line with a short parent          56 ch  2 lines   │
    // │                                                                      │
    // │  The middle row is the DESIGN MOCK'S OWN LINE, which settles whether  │
    // │  this is a corner case: the sample the panel was drawn from wraps.    │
    // └───────────────────────────────────────────────────────────────────────┘
    const percents = ruleFor('.inspector__percents');
    const percent = ruleFor('.inspector__percent');
    expect(percents, '.inspector__percents is missing').toBeDefined();
    expect(percent, '.inspector__percent is missing').toBeDefined();

    // ⚠️⚠️ THE FLOOR IS DERIVED THE WAY THE CASCADE DERIVES IT, WHICH IS THE
    // FIRST OF GOTCHA 17'S FIVE SHAPES. The retired clause asserted `--fs-xs`
    // and `--lh-base` — a size times a MULTIPLIER — and that was one line of
    // this block for exactly as long as a child's line box was computed that
    // way. The style-reference pass made the ramp's leadings ABSOLUTE, so the
    // quantity to reserve two of is the leading the line is actually SET in,
    // and this test reads that leading off the element rather than restating
    // it. A test that names `--leading-xs` itself would pass on a percent line
    // that had been repointed to some other step.
    const leading = declaration(percent!, 'line-height');
    expect(leading, "the stats line must state its step leading, or it inherits body's 21px").toBe(
      'var(--leading-xs)',
    );
    const floor = declaration(percents!, 'min-height');
    expect(
      floor,
      'without a floor the stats block is one line on a three-clause subject and two on a ' +
        'four-clause one, so every row below it moves by more than a full --inspector-row-h',
    ).toBe(`calc(${leading} * 2)`);

    // ⚠️ AND THE NEGATIVE HALF. A multiplier here is not a style preference: it
    // is the pre-pass arithmetic, and it is wrong in BOTH directions. Against a
    // PAIRED line it over-reserves (35.19 for 30 real pixels); against an
    // UNPAIRED one it under-reserves (35.19 for 42), which puts the jump back.
    expect(floor, 'the floor may not be written in a multiplier').not.toMatch(
      /--lh-(base|snug|tight)/,
    );

    // ⚠️ A FLOOR, NEVER A FIXED HEIGHT. A long parent name genuinely takes three
    // lines; `height` would clip the last clause rather than let it wrap, and
    // the last clause is the `folder` word the badge was deleted in favour of.
    expect(declaration(percents!, 'height'), 'a fixed height clips a clause').toBeUndefined();
    expect(declaration(percents!, 'max-height')).toBeUndefined();

    // ⚠️ THE BADGE STRIP'S FLOOR HAD NO TEST AT ALL AND IS THE SAME MECHANISM
    // ONE ELEMENT UP (Gotcha 18). Same derivation: ONE of the strip's own lines.
    const badges = ruleFor('.inspector__badges');
    const badge = ruleFor('.inspector__badge');
    expect(badges, '.inspector__badges is missing').toBeDefined();
    const badgeLeading = declaration(badge!, 'line-height');
    expect(badgeLeading, 'the badge must state its step leading').toBe('var(--leading-xs)');
    expect(
      declaration(badges!, 'min-height'),
      'acquiring a badge shifts every row under a moving pointer, above buttons that stage deletions',
    ).toBe(badgeLeading);
  });

  it('sets the methodology footnote apart, rather than leaving it a fourth paragraph', () => {
    // ⚠️ IT HAD NO RULE AT ALL AND RODE ON `.inspector__percent`, which gave it
    // ink and no position. At every subject but the volume root
    // `.inspector__summary` is hidden, so the sentence landed directly under the
    // action buttons — two lines of small dim text in the position help text for
    // a button goes, describing something that is not the buttons.
    const footnote = ruleFor('.inspector__footnote');
    expect(
      footnote,
      '.inspector__footnote has no rule, so the honest-accounting sentence sits hard under ' +
        '`Add to bin` and reads as help text for it',
    ).toBeDefined();
    expect(declaration(footnote!, 'margin-top')).toBeDefined();
    expect(
      declaration(footnote!, 'border-top'),
      'a margin alone separates it and still reads as a fourth paragraph; the hairline is what ' +
        'says apparatus rather than content',
    ).toBe('1px solid var(--line-faint)');

    // ⚠️ THE SAME HAIRLINE THE PANEL ALREADY DRAWS, so the root does not show
    // two ideas about how to divide a column. Pinned against `.inspector__rule`
    // rather than against a literal, because the assertion is that they agree.
    const rule = ruleFor('.inspector__rule');
    expect(rule, '.inspector__rule is missing').toBeDefined();
    expect(declaration(footnote!, 'border-top')).toBe(declaration(rule!, 'border-top'));

    // ⚠️ NO INK OF ITS OWN. `.inspector__percent` already sets `--text-dim`, and
    // tokens.css calls `--text-muted` "hints and counts, NOT A BODY STEP" at
    // 4.15:1 — under AA. Quieting a footnote is the tempting edit and this is
    // a sentence a user reads.
    expect(declaration(footnote!, 'color'), 'the ink has one source').toBeUndefined();

    // ⚠️ IT MUST COME AFTER `.inspector__percent`: the element wears both
    // classes, equal specificity, later wins. The same cascade-order dependency
    // `.inspector__note` and `__name`/`__size` carry.
    expect(components.indexOf('.inspector__footnote {')).toBeGreaterThan(
      components.indexOf('.inspector__percent {'),
    );

    // And it is not the second shrinkable item in the flex column: the tree is
    // deliberately the one that gives way.
    expect(declaration(footnote!, 'flex')).toBe('0 0 auto');
  });

  it('has no rule left for the badge that stopped being a badge', () => {
    // `BADGE_KINDS` is `['regenerates', 'unreadable']` — the `folder` chip became
    // the last clause of the stats line (finding 8: one fact, two mechanisms).
    // A rule matching no element is not inert the way a missing one is: it reads
    // as a live decision, which is `.inspector__largest`'s recorded argument.
    expect(ruleFor('.inspector__badge--folder')).toBeUndefined();
    // The two that survive are RISK claims and both still dress something.
    expect(ruleFor('.inspector__badge--regenerates')).toBeDefined();
    expect(ruleFor('.inspector__badge--unreadable')).toBeDefined();
  });
});

/**
 * ⚠️ THE BIN'S TWO CAPS ARE A LAYOUT RULE WITH A PRODUCT CONSEQUENCE, WHICH IS
 * WHY THEY ARE PINNED RATHER THAN LEFT TO REVIEW.
 *
 * ⚠️⚠️ THE CLAIM THIS BLOCK WAS NAMED FOR HAS RETIRED, AND IT IS RESTATED HERE
 * RATHER THAN DELETED BECAUSE IT IS WHY THE CAPS EXIST AT ALL. It read: *the
 * status bar is 40px and holds three regions on one line — the trail, the
 * accounting sentence, and the bin. A staged chip carries a FILE NAME and a
 * refused one also carries a REFUSAL SENTENCE. Either, uncapped, walks the
 * breadcrumb out of the window — and the breadcrumb is how a user knows where
 * they are in their own disk.*
 *
 * The design review moved `nav#breadcrumb` OUT of the status bar into
 * `.crumb-row`, its own strip above the map, so the bin can no longer push it
 * anywhere: the two are not in the same flex row. The old claim is not weakened,
 * it is UNTESTABLE — there is nothing left for it to be about.
 *
 * ⚠️ THE CAPS ARE NOT DELETED WITH IT, AND THE REASON IS THE HALF OF THE
 * SENTENCE THAT DID NOT MOVE. `#scan-summary` — "12.4 GB is unaccounted for" —
 * is still in that row, still `flex: 0 0 auto`, and it is the line the product's
 * entire differentiating claim rests on. An uncapped chip now walks THE
 * ACCOUNTING SENTENCE out of the window instead, which is a worse outcome than
 * the one the caps were written for: a trail that has scrolled off is a
 * navigation nuisance, and a reconciliation that has scrolled off is the honest
 * number silently going missing. So the claim is re-aimed rather than retired
 * with the element.
 *
 * The equivalent claim about the new row is asserted at the foot of this block:
 * `.crumb-row` is a strip of its own with nothing variable-width in it that can
 * push the trail, which is what makes the re-aiming safe.
 *
 * ⚠️ AND `max-width` ALONE DOES NOTHING WITHOUT `min-width: 0`. A flex item's
 * default minimum is its content size, so a chip in a flex row refuses to shrink
 * below its text no matter what cap is set on it — the rule looks right, the bar
 * still overflows, and the cause is a property nobody wrote. Both halves are
 * asserted because only having one is the failure that looks like a fix.
 */
describe('nothing in the bin can push the accounting sentence out of the status bar', () => {
  const ruleFor = (selector: string) =>
    (rulesBySheet.get('components.css') ?? []).find((r) => r.selector === selector);

  it('the trail is out of the bin\'s row entirely, in a strip that cannot be crowded', () => {
    // The replacement for the retired claim, and it is a STRUCTURAL assertion
    // where the old one was a set of caps: the trail is safe now because nothing
    // shares its line, not because everything sharing its line is bounded.
    const row = ruleFor('.crumb-row');
    expect(row, '.crumb-row is missing — the trail has nowhere to live').toBeDefined();
    expect(declaration(row!, 'grid-area')).toBe('crumbrow');
    expect(declaration(row!, 'height')).toBe('var(--crumb-row-h)');

    // ⚠️ THE ONE THING IN THE NEW ROW THAT COULD GROW IS THE CONTEXT READ-OUT,
    // and it is pinned `0 0 auto` with `nowrap` for the same reason the byte
    // totals in the bin are: it is a number, a number that truncates is a number
    // that lies, and it must not take space from the path either. The trail is
    // the one region here allowed to give way, which is what `.crumbs`' own
    // middle-elision is for.
    const context = ruleFor('.crumb-row__context');
    expect(context, '.crumb-row__context is missing').toBeDefined();
    expect(declaration(context!, 'flex')).toContain('0 0 auto');
    expect(declaration(context!, 'white-space')).toBe('nowrap');

    // And the up control at the head cannot be squeezed out either — a path
    // whose "go up" affordance has been pushed off the row is a dead end.
    const up = ruleFor('.crumb-row__up');
    expect(up, '.crumb-row__up is missing').toBeDefined();
    expect(declaration(up!, 'flex')).toContain('0 0 auto');

    // The status bar keeps the head of the trail ("All disks") and loses the
    // nav. Asserted as the region still being a shrinkable, clipping box: it is
    // now the LEAST consequential string on that strip, so it is the correct
    // thing to give way first.
    const crumbs = ruleFor('.status-bar__crumbs');
    expect(crumbs, '.status-bar__crumbs is missing').toBeDefined();
    expect(declaration(crumbs!, 'min-width')).toBe('0');
    expect(declaration(crumbs!, 'overflow')).toBe('hidden');
  });

  it('the refusal sentence is capped, ellipsed and shrinkable', () => {
    const reason = ruleFor('.collector__chip-reason');
    expect(reason, '.collector__chip-reason is missing').toBeDefined();
    expect(declaration(reason!, 'max-width')).toBe('var(--bin-reason-max)');
    expect(declaration(reason!, 'min-width'), 'a cap without min-width: 0 does nothing').toBe('0');
    expect(declaration(reason!, 'text-overflow')).toBe('ellipsis');
    expect(declaration(reason!, 'overflow')).toBe('hidden');
    // ⚠️ NOT HIDDEN, EVER. `docs/tasks.md` P1.2 makes "refusals say why" an
    // acceptance criterion, and the bin is the only surface a user whose whole
    // bin is refused can reach — the confirm sheet does not open when nothing
    // can move. A clipped sentence still starts the answer; a hidden one is a
    // refusal the user cannot see.
    expect(declaration(reason!, 'display') ?? '').not.toContain('none');
  });

  it('the file name is capped and shrinkable too', () => {
    const chip = ruleFor('.collector__chip');
    const name = ruleFor('.collector__chip-name');
    expect(chip, '.collector__chip is missing').toBeDefined();
    expect(name, '.collector__chip-name is missing').toBeDefined();
    expect(declaration(chip!, 'max-width')).toBe('var(--bin-chip-max)');
    expect(declaration(chip!, 'min-width')).toBe('0');
    expect(declaration(name!, 'min-width')).toBe('0');
    expect(declaration(name!, 'text-overflow')).toBe('ellipsis');
  });

  it("the bin's colour key is painted by the SHEET, because its colour is not data", () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE FAILURE THIS CATCHES IS INVISIBILITY, NOT UGLINESS.           │
    // │                                                                      │
    // │  `views/collector.ts` sets NO inline colour on `.collector__dot` —    │
    // │  deliberately, because this disc stands for the SELECTION and the     │
    // │  selection is one colour whatever is in the bin. So until this rule   │
    // │  exists the dot is painted nothing and is simply not there: no error, │
    // │  no warning, and a strip that looks like it was designed without it.  │
    // │  That is the exact inverse of `.inspector__dot`, whose fill IS data   │
    // │  (the row's branch or class) and therefore must come from the view.   │
    // └───────────────────────────────────────────────────────────────────────┘
    const dot = ruleFor('.collector__dot');
    expect(dot, '.collector__dot is missing — the bin has an invisible dot').toBeDefined();
    // ⚠️ THROUGH THE BRIDGE, NOT THROUGH `--selection` DIRECTLY. `--tm-select-edge`
    // is the sanctioned crossing (ruling 8) and the same token the selected
    // tile's edge resolves, so the chip in the bin and the mark on the map
    // cannot drift the day the selection colour moves.
    expect(declaration(dot!, 'background')).toBe('var(--tm-select-edge)');
    // ⚠️ THE COMPARISON USED TO BE AGAINST `.inspector__dot` AND THAT RULE IS
    // GONE. Ruling 20 deleted the rail's coloured bullet ("no coloured bullet
    // dots — the bar is the visual") and `views/inspector.ts` moved the class
    // word into the row's spoken sentence in the same commit, so the disc this
    // one was measured against no longer exists. The lookup returned `undefined`
    // and the clause THREW rather than failed — which is the loudest way an
    // assertion stops being able to fire, and the only reason this was not a
    // fifth green-while-checking-nothing.
    //
    // The claim survives and gets a better subject: the bin's key is sized from
    // a TOKEN rather than from a literal or from another component's rule.
    //
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ AND THE TOKEN CHANGED WITH THE SHAPE. It was `--tm-dot` (8px, a  │
    // │  disc); `Visual target.dc.html` pin 21 makes the bin's key the SAME    │
    // │  7px 2px-radius square pin 20 gave the FDA band's caution mark, so the │
    // │  square becomes the app's glyph for A STANDING STATE and the two are   │
    // │  told apart by COLOUR rather than by shape.                            │
    // │                                                                       │
    // │  ⚠️ WHICH IS WHY THE ASSERTION IS THAT BOTH RULES READ ONE TOKEN, AND  │
    // │  NOT THAT EITHER READS 7px. Two rules holding one glyph as four        │
    // │  literals is Gotcha 12's second source of truth: nothing goes red the  │
    // │  day one of them is retuned. `--tm-dot` is deleted rather than         │
    // │  repointed — the marker's geometry is not a treemap decision, and the  │
    // │  colour, which IS one, stayed on `--tm-select-edge` above.             │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(declaration(dot!, 'width')).toBe('var(--marker-square)');
    expect(declaration(dot!, 'height')).toBe('var(--marker-square)');
    expect(declaration(dot!, 'border-radius')).toBe('var(--radius-marker)');
    // The band's mark, the same two tokens. If these ever diverge the app has
    // two glyphs for one idea and nothing else would have said so.
    const bandDot = ruleFor('.status-banner .banner__dot');
    expect(bandDot, 'the band"s caution mark is gone').toBeDefined();
    expect(declaration(bandDot!, 'width')).toBe('var(--marker-square)');
    expect(declaration(bandDot!, 'height')).toBe('var(--marker-square)');
    expect(declaration(bandDot!, 'border-radius')).toBe('var(--radius-marker)');
    // ⚠️ AND THE VALUES ARE PINNED ONCE, WHERE THEY LIVE. The pair is the
    // reference's, and a token nothing states is a token that resolves to
    // nothing and drops both declarations silently — `rootPx` throws on a
    // missing or non-px value, which is the stronger form of that check.
    expect(rootPx('--marker-square')).toBe(7);
    expect(rootPx('--radius-marker')).toBe(2);
    // The retired token may not come back beside its heir.
    expect(() => rootPx('--tm-dot'), 'two tokens for one box').toThrow();
    // The negative half: the rail's dot is really gone, so nothing re-adds it.
    expect(ruleFor('.inspector__dot'), 'ruling 20 deleted the rail dot').toBeUndefined();

    // The tray's name beside it. `.section-label` carries the caps and the size;
    // both halves here are refusals — it must not grow (the chips are what the
    // space is for) and it must not wrap (a two-line word in a 40px bar breaks
    // the row's alignment for every other region).
    const title = ruleFor('.collector__title');
    expect(title, '.collector__title is missing').toBeDefined();
    expect(declaration(title!, 'flex')).toContain('0 0 auto');
    expect(declaration(title!, 'white-space')).toBe('nowrap');
  });

  it('every button in the 40px bar is the compact tier, Review included', () => {
    // ⚠️ THE CLAIM IS ABOUT THE STRIP, NOT ABOUT ANY ONE BUTTON. `docs/design.md`
    // allows exactly two control heights and a 40px bar forces the compact one;
    // a third number invented to fit is what this refuses. `.collector__review`
    // also wears `.collector__delete`, so it would inherit the height either way
    // — which is precisely why it is named: the day Delete gets a treatment
    // Review must not have, the classes split and the height leaves with them.
    const components = rulesBySheet.get('components.css') ?? [];
    const tier = components.find(
      (r) => r.selector.includes('.collector__clear') && r.selector.includes('.collector__delete'),
    );
    expect(tier, 'the bin\'s compact-tier rule is missing').toBeDefined();
    for (const cls of ['.collector__clear', '.collector__delete', '.collector__review']) {
      expect(tier!.selector, `${cls} is not in the compact tier`).toContain(cls);
    }
    expect(declaration(tier!, 'height')).toBe('var(--control-h-sm)');
  });

  it('the byte totals are the things that never give way', () => {
    // The other half of the same decision, and it is the half that says WHICH
    // string is allowed to be clipped. A number that truncates is a number that
    // lies: "4.2 GB" clipped to "4.2 G" is a different unit and clipped to "4.2"
    // is no unit at all — on a strip whose whole subject is how much space this
    // is going to free, and one control away from a deletion.
    for (const selector of [
      '.collector__chip-size',
      '.collector__total',
      '.sheet__item-size',
    ]) {
      const rule = ruleFor(selector);
      expect(rule, `${selector} is missing`).toBeDefined();
      const grow = declaration(rule!, 'flex') ?? '';
      const shrinkable = declaration(rule!, 'text-overflow') !== undefined;
      expect(grow, `${selector} must not shrink`).toContain('0 0 auto');
      expect(shrinkable, `${selector} must not ellipse`).toBe(false);
    }
  });

  it('the confirm sheet keeps its buttons reachable structurally, not by a magic number', () => {
    // ⚠️ THE PROPERTY, NOT THE VALUE. `views/confirm.ts` used to cap the item
    // list at a `40vh` it called "reasonable-not-measured", which stopped forty
    // staged items pushing the buttons off the window and was bounded by nothing
    // once the headline, two sentences, a note, a refused line and a volume list
    // were added to it. That inline cap is gone; the bounded spelling asserted
    // here is the only one left — a capped CARD that is a flex column,
    // with the list as the only child allowed to grow — so the list gives way at
    // any item count on any window and the actions row cannot leave the screen.
    //
    // `min-height: 0` is the load-bearing half again: without it the list
    // refuses to shrink below its content and the cap achieves nothing.
    const card = ruleFor('.sheet__card');
    const items = ruleFor('.sheet__items');
    const actions = ruleFor('.sheet__actions');
    expect(card, '.sheet__card is missing').toBeDefined();
    expect(items, '.sheet__items is missing').toBeDefined();
    expect(actions, '.sheet__actions is missing').toBeDefined();
    expect(declaration(card!, 'display')).toBe('flex');
    expect(declaration(card!, 'flex-direction')).toBe('column');
    expect(declaration(card!, 'max-height'), 'the card must be bounded by the window').toBeDefined();
    expect(declaration(items!, 'flex')).toBe('1 1 auto');
    expect(declaration(items!, 'min-height'), 'a scroller without min-height: 0 does not scroll').toBe('0');
    expect(declaration(items!, 'overflow-y')).toBe('auto');
    expect(declaration(actions!, 'flex'), 'the actions row must never be the thing that gives way').toContain('0 0 auto');
  });
});

/* ========================================================================
   6 · NO COLOUR TOKEN IS NAMED AFTER A DATA VALUE
   ===================================================================== */

/**
 * The rule, inherited from the BooksyBear Design Pass and restated for this app
 * in `docs/design.md`:
 *
 *   *Colour never encodes a category. A user cannot learn "green means APFS", so
 *   a token named after a data value is decoration wearing a semantic's clothes.*
 *
 * ⚠️ THIS APP IS THE ONE WHERE THE TEMPTATION IS STRONGEST, WHICH IS WHY THE
 * CHECK IS HERE RATHER THAN INHERITED AS A COMMENT. BooksyBear deleted a six-hue
 * `--fmt-*` family that had been argued for sincerely. DriveShark has a chart
 * that is already a rainbow and a scanner that reports a filesystem, a volume
 * kind and a node type for everything it finds — three separate columns, each
 * one an invitation to mint a hue per value. The ramp's answer is that colour
 * means POSITION and nothing else, and the moment a token is named `--dv-apfs`
 * that has stopped being true.
 *
 * ⚠️ WHAT IT CAN AND CANNOT PROVE. It reads NAMES, not values — it cannot tell
 * that `--warn` is being used to mean "this is a network volume", and nothing in
 * a node test could. What it catches is the MECHANISM the mistake uses: minting
 * a token per value of a field. That is where such a scheme starts, because
 * there is no other convenient place to put six hues.
 *
 * The denylist is DATA VALUES, not English words. `--text` is not on it;
 * `--apfs` would be. Each entry is a value some field of a snapshot can hold.
 */
const DATA_VALUE_NAMES: readonly string[] = [
  // Filesystems — what `statfs` reports, and the closest analogue to the format
  // family BooksyBear had to delete.
  'apfs',
  'hfs',
  'exfat',
  'fat32',
  'ntfs',
  'smb',
  'nfs',
  'msdos',
  'ufs',
  'webdav',
  // Volume kind — a small closed set of values, which is the same trap one
  // column over: a hue per volume type is the same mistake as a hue per format.
  'removable',
  'ejectable',
  // Node kind. A hue per file type is the "file-type breakdown" feature
  // AGENTS.md says v1 is not building, arriving through the palette instead.
  'symlink',
  'directory',
  'bundle',
  'sparse',
  'clone',
];

/** Every custom property declared anywhere in tokens.css, both themes. */
const tokenNames: string[] = tokenRules
  .flatMap((rule) => rule.declarations)
  .map((d) => d.prop)
  .filter((prop) => prop.startsWith('--'));

/**
 * A token whose name is BUILT FROM a data value — `--dv-apfs`, `--badge-ntfs`,
 * `--apfs-tint`. The value has to appear as a whole hyphen-separated segment, so
 * a future `--nfs-panel-w` would be caught (correctly: nothing about a panel's
 * width needs the filesystem in its name) while ordinary words are left alone.
 */
function dataValueSegments(token: string): string[] {
  const segments = token.replace(/^--/, '').split('-');
  return DATA_VALUE_NAMES.filter((value) => segments.includes(value));
}

describe('no colour token is named after a data value', () => {
  it('declares no token named for a filesystem, volume kind or node kind', () => {
    const offenders = tokenNames
      .map((token) => ({ token, hits: dataValueSegments(token) }))
      .filter(({ hits }) => hits.length > 0)
      .map(({ token, hits }) => `${token} (names ${hits.join(', ')})`);
    expect(offenders).toEqual([]);
  });

  it('the Kind palette is the ONE reasoned exception, and it is fenced', () => {
    // ⚠️ `--tm-kind-media` AND ITS FIVE SIBLINGS ARE A HUE PER VALUE OF A FIELD,
    // WHICH IS THE EXACT SHAPE THIS SECTION EXISTS TO REFUSE. They are allowed,
    // and the difference is not a technicality:
    //
    //   · A `--fmt-apfs` family colours by filesystem ALWAYS, with nothing on
    //     screen saying so. The user is asked to learn a legend nobody showed
    //     them, and the colour IS the statement.
    //   · Kind is a MODE. It is off by default, the user turns it on by name
    //     from the toolbar, the toolbar shows which mode is live, and the
    //     inspector names the class in words on every tile. The colour is a
    //     second channel on a label that already reads.
    //
    // So the exception is fenced rather than waived: exactly these six names,
    // and a seventh has to be added here deliberately, by somebody who has read
    // the paragraph above and can say why their family is a mode too.
    //
    // ⚠️ TWO OF THE EIGHT NAMES UNDER THE PREFIX ARE NOT CLASSES, AND THE
    // DISTINCTION IS THE WHOLE OF WHAT THIS CLAUSE GUARDS. The thing it refuses
    // is a hue PER VALUE OF A FIELD — six names because a snapshot's class
    // column has six values, so a seventh class is a seventh colour and the
    // legend grows without anybody deciding to grow it. `--tm-kind-base` names
    // no value of anything: it is the neutral GROUND the six composite over,
    // added by the calm pass when the ground stopped being `--tm-canvas`.
    // `--tm-kind-other-contrast` is the `prefers-contrast: more` pair of a class
    // that already exists, filed under its own name for the reason the whole
    // `--*-contrast` group is (an accessibility palette is a second set of
    // colour decisions and lives in one file). Both were added deliberately,
    // which is the protocol this clause asks for.
    //
    // The CLASS list is asserted separately below, so growing the family by a
    // non-class token cannot smuggle a seventh class in beside it.
    const kind = tokenNames.filter((token) => token.startsWith('--tm-kind-')).sort();
    expect([...new Set(kind)]).toEqual([
      '--tm-kind-archive',
      '--tm-kind-base',
      '--tm-kind-cache',
      '--tm-kind-code',
      '--tm-kind-document',
      '--tm-kind-media',
      '--tm-kind-other',
      '--tm-kind-other-contrast',
    ]);
    // The six classes, as the classes rather than as the family. `KIND_CLASSES`
    // in `views/treemap.ts` is the same list and the mode iterates it; a name
    // here with no entry there paints nothing, and a class there with no name
    // here falls back to a literal in a view.
    const classes = [...new Set(kind)].filter(
      (token) => !['--tm-kind-base', '--tm-kind-other-contrast'].includes(token),
    );
    expect(classes.length, 'the Kind palette has grown or shrunk a class').toBe(6);
    // And no OTHER family may take the shape. Any prefix with four or more
    // colour tokens under it that is not one of the three known families is a
    // hue-per-value scheme arriving under a new name.
    //
    // ⚠️ `tm-select` JOINED THE KNOWN LIST DELIBERATELY, WHICH IS THE PROTOCOL
    // THIS CLAUSE ASKS FOR RATHER THAN A HOLE IN IT. The family is
    // `--tm-select-edge`, `--tm-select-edge-w`, `--tm-select-chip`,
    // `--tm-select-chip-r` and `--tm-select-chip-inset` — ONE bridge onto the
    // selection role and four lengths describing where the selection mark is
    // drawn. It crossed the threshold of four when the chip's geometry was
    // minted, and it is the opposite shape from the thing this refuses: a
    // hue-per-value family is N COLOURS enumerating the values of a field, and
    // this is one colour and four measurements of one state. The chip has no
    // ink token here at all, by rule — its ink is `--text-on-selection`, read
    // from the role family, and a `--tm-select-chip-ink` bridging to it would
    // be a firewall crossing, which the clause in §4a catches separately.
    const families = new Map<string, number>();
    for (const token of new Set(tokenNames)) {
      const prefix = token.split('-').slice(0, 4).join('-');
      families.set(prefix, (families.get(prefix) ?? 0) + 1);
    }
    const known = /^--(tm-kind|tm-branch|tm-hatch|tm-select|accent|text|line|surface|shadow|space|radius|fs|lh|fw|z|dur|wash|chip|font|control|window|inspector|row|bar|tracking|ease|focus|toolbar|status|filter|traffic|titlebar|collector|crumbs|picker|feedback|progress|selection|ok|warn|error|destructive|ring|gap)/;
    const suspicious = [...families]
      .filter(([prefix, count]) => count >= 4 && !known.test(prefix))
      .map(([prefix, count]) => `${prefix}* has ${count} tokens`);
    expect(suspicious).toEqual([]);
  });

  it('keeps the `--fmt-*` hue family dead, in both themes', () => {
    // Inherited from BooksyBear, kept pointed at the same shape rather than the
    // same names: a family of hues under one prefix, minted per value of a
    // field. It also catches a name that dodged the denylist — `--fmt-disk-image`,
    // say — which the scan above would not see.
    const revived = tokenNames.filter((token) => token.startsWith('--fmt-'));
    expect(revived).toEqual([]);
    // And nothing may reference one either: a `var(--fmt-apfs)` left in a rule
    // resolves to an invalid value and the declaration is silently dropped.
    const referenced = allRules
      .flatMap(({ sheet, rule }) =>
        rule.declarations
          .filter((d) => /var\(\s*--fmt-/.test(d.value))
          .map((d) => `${sheet} ${rule.selector} { ${d.prop} }`),
      )
      .sort();
    expect(referenced).toEqual([]);
  });

  it('is reading the tokens it claims to read', () => {
    // The non-vacuity half, in place rather than at the foot of the file: an
    // empty offender list is also what a parser that found no tokens returns.
    expect(tokenNames.length).toBeGreaterThan(100);
    expect(tokenNames).toContain('--accent');
    expect(tokenNames).toContain('--destructive');
    expect(tokenNames).toContain('--tm-canvas');
    // And the denylist is load-bearing rather than decorative: prove the check
    // fires on the exact names it exists to refuse. ⚠️ THESE TWO ARE INVENTED
    // NAMES AND ALWAYS WERE — they are fed to the classifier directly rather
    // than looked up, so they do not need to exist and must not be "corrected"
    // to tokens that do.
    expect(dataValueSegments('--dv-apfs')).toEqual(['apfs']);
    expect(dataValueSegments('--ntfs-badge')).toEqual(['ntfs']);
    // …while leaving the tokens that merely look similar alone.
    for (const safe of ['--text', '--text-faint', '--font-num', '--accent-badge', '--tm-smaller']) {
      expect(dataValueSegments(safe), safe).toEqual([]);
    }
  });
});

/* ========================================================================
   6b · A CONTROL GIVEN A HEIGHT MUST BE GIVEN A PADDING TO MATCH
   ===================================================================== */

/**
 * The `:root` value of a `<length>` token, in px.
 *
 * The light block redefines colours only, so the first `:root` match is the one
 * every surface uses. A token that is not a plain px value throws rather than
 * being guessed at — the arithmetic below is only worth having if the numbers
 * in it are the real ones.
 */
function rootPx(name: string): number {
  for (const rule of tokenRules) {
    if (rule.selector !== ':root') continue;
    const value = declaration(rule, name);
    if (value === undefined) continue;
    const match = /^(\d+(?:\.\d+)?)px$/.exec(value);
    if (match === null) throw new Error(`${name} is "${value}", not a px length`);
    return Number.parseFloat(match[1] as string);
  }
  throw new Error(`tokens.css declares no ${name} on :root`);
}

describe('the compact control tier fits the text it is given', () => {
  const toolbarControls = (rulesBySheet.get('components.css') ?? []).find(
    (rule) => rule.selector === '.toolbar__select, .toolbar__input',
  );
  const baseSelect = (rulesBySheet.get('base.css') ?? []).find((r) => r.selector === 'select');
  const baseInput = (rulesBySheet.get('base.css') ?? []).find(
    (r) => r.selector === "input[type='search'], input[type='text']",
  );

  it('still inherits a default-tier block padding, which is the trap', () => {
    // ⚠️ ASSERTED SO THE TEST BELOW CANNOT GO VACUOUS. If base.css ever stops
    // padding these in the block direction, the neutraliser in components.css
    // becomes dead weight — and a test that keeps passing after the thing it
    // guards has gone is worse than no test, because it reads as coverage.
    expect(baseSelect, 'base.css lost its select rule').toBeDefined();
    expect(baseInput, 'base.css lost its text-input rule').toBeDefined();
    expect(declaration(baseSelect!, 'padding')).toContain('var(--space-2)');
    expect(declaration(baseInput!, 'padding')).toContain('var(--space-2)');
  });

  it('leaves the compact tier too little room for its own font size', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE ARITHMETIC THAT MAKES THIS A BUG RATHER THAN A PREFERENCE.    │
    // │                                                                      │
    // │  `--space-2` top and bottom, plus 1px of border on each edge, inside  │
    // │  a `--control-h-sm` box under `box-sizing: border-box`, leaves a      │
    // │  content band. If that band is under `--fs-sm` the glyphs cannot fit, │
    // │  and the overflow lands at the BOTTOM because the top padding has     │
    // │  already pushed them down — so "depth 3" loses its descenders.        │
    // │  That is what shipped, on the one control that is on screen for the   │
    // │  whole session. `[verified: launching 2026-08-16 — the crop is        │
    // │  visible in the first QA pass's shots 03 through 09]`                 │
    // └───────────────────────────────────────────────────────────────────────┘
    const band = rootPx('--control-h-sm') - 2 * rootPx('--space-2') - 2;
    expect(band).toBeLessThan(rootPx('--fs-sm'));
  });

  it('so the toolbar takes the block padding back, and says the height it took it for', () => {
    // ⚠️ `padding-block: 0` RATHER THAN A SMALLER NUMBER. A fixed-height
    // flex-centred control does not need block padding at all, and a smaller
    // value would be a second number to keep in step with `--control-h-sm`. The
    // INLINE padding is untouched — it is what keeps the chevron off the text.
    expect(toolbarControls, 'components.css lost the toolbar control rule').toBeDefined();
    expect(declaration(toolbarControls!, 'height')).toBe('var(--control-h-sm)');
    expect(declaration(toolbarControls!, 'padding-block')).toBe('0');
    expect(declaration(toolbarControls!, 'padding')).toBeUndefined();
  });
});

/* ========================================================================
   6c · THE TWO STRIPS AT THE TOP OF THE WINDOW ARE ONE STRIP
   ===================================================================== */

/**
 * ⚠️ THE MERGE IS A STRUCTURAL CHANGE WHOSE FAILURE MODE IS INVISIBLE, WHICH IS
 * WHY IT IS PINNED RATHER THAN LEFT TO A SCREENSHOT.
 *
 * `#toolbar` was the first row of the result grid, a second 44px strip under
 * `#titlebar`; it is now a CHILD of the titlebar. Four things had to move in
 * step, and three of them fail silently if they do not:
 *
 *   · The `toolbar` and `back` grid areas had to go. An area naming nothing is
 *     not an error — it is an empty track that reserves a band of window and
 *     waits for the next unplaced item to auto-place into it. §4 of
 *     components.css has been through that exact failure twice.
 *   · `.toolbar` had to shed its ground and its hairline. Two elements painting
 *     the same chrome grey with a line between them is what the merge removed,
 *     and a strip's border redrawn by its own contents puts the line back
 *     INSIDE the bar, where it reads as a mistake nobody can locate.
 *   · The auto margin had to end up on exactly ONE child. Two auto margins in a
 *     flex row split the free space rather than stacking, so a second one does
 *     not "also push right" — it strands whatever carries it.
 *
 * None of the three produces an error, a warning or a red test on its own. Two
 * of them produce a layout that looks deliberate.
 */
/** Every `border*` property a rule declares. Shared by 6c and 6d. */
function borderPropsOf(rule: Rule): string[] {
  return rule.declarations.map((d) => d.prop).filter((p) => p.startsWith('border'));
}

describe('the titlebar and the toolbar are one bar', () => {
  const components = rulesBySheet.get('components.css') ?? [];
  const ruleFor = (selector: string): Rule | undefined =>
    components.find((r) => r.selector === selector);

  it('the result grid reserves a track for nothing that has left it', () => {
    const result = ruleFor('.result');
    expect(result, '.result is missing').toBeDefined();
    const areas = declaration(result!, 'grid-template-areas') ?? '';
    const named = [...areas.matchAll(/'([^']*)'/g)].map((m) => m[1]);
    // ⚠️ `crumbrow` ARRIVED IN THE DESIGN REVIEW AND IT IS THE FOURTH ROUND OF
    // THIS. The trail had a row, lost it to `.status-bar__crumbs`, and has one
    // again — for a different reason each time, all recorded at `.result` in
    // components.css §4. What this clause checks is unchanged and is the only
    // thing that has ever gone wrong here: the areas and the tracks must agree
    // in COUNT, because a track with no area is a band of window waiting for the
    // next unplaced item.
    expect(named).toEqual(['crumbrow', 'well', 'banner', 'statusbar']);

    // ⚠️ THE COUNTS MUST AGREE, AND THIS IS THE CLAUSE THAT CATCHES THE EMPTY
    // TRACK. `grid-template-rows` with more entries than `grid-template-areas`
    // has rows is not invalid CSS: it is a track the grid will happily hand to
    // the next auto-placed item, which is how `#status-bar` once landed in the
    // hole left by the breadcrumb.
    const rows = splitTopLevel(declaration(result!, 'grid-template-rows') ?? '', ' ')
      .map((s) => s.trim())
      .filter((s) => s !== '');
    expect(rows.length, 'a track with no area is an empty band waiting for an item').toBe(
      named.length,
    );
    // The map's row is the one that gives way, and `minmax(0, …)` is the
    // load-bearing half — a bare `1fr` still refuses to shrink below its
    // content, and the canvas is sized from the well's MEASURED box. Found by
    // NAME rather than by index, because the row it sits in moved when the trail
    // took the top track and an index would have quietly started asserting this
    // about a different band.
    expect(rows[named.indexOf('well')]).toMatch(/^minmax\(\s*0\s*,/);
    // Every other track is `auto`, so each strip takes the height its own rule
    // sets and collapses to zero while its element is `hidden`.
    for (const [i, area] of named.entries()) {
      if (area === 'well') continue;
      expect(rows[i], `the ${String(area)} track must be auto so it can collapse`).toBe('auto');
    }
  });

  it('the merged bar states its own height and clears the traffic lights', () => {
    const titlebar = ruleFor('#titlebar');
    expect(titlebar, '#titlebar is missing').toBeDefined();
    expect(declaration(titlebar!, 'display')).toBe('flex');
    expect(declaration(titlebar!, 'height')).toBe('var(--titlebar-h)');
    // Dictated by macOS, not by us: with `titleBarStyle: 'hiddenInset'` the
    // traffic lights are painted over this strip, so a bar that does not clear
    // the inset renders its first control underneath the close button.
    expect(declaration(titlebar!, 'padding')).toContain('var(--traffic-light-inset)');
    // And `body`'s grid row must agree with it, since both size the same strip.
    const body = ruleFor('body');
    expect(declaration(body!, 'grid-template-rows')).toContain('var(--titlebar-h)');
  });

  it('draws ONE hairline, and it is the bar that draws it', () => {
    // The whole visual argument for the merge in one assertion. Before it there
    // were two: the titlebar's bottom edge and the toolbar's.
    expect(borderPropsOf(ruleFor('#titlebar')!)).toEqual(['border-bottom']);
    expect(
      borderPropsOf(ruleFor('.toolbar')!),
      '.toolbar is inside the bar now — its border would be a line drawn through the middle of one strip',
    ).toEqual([]);
  });

  it('the toolbar is contents, not a strip', () => {
    const toolbar = ruleFor('.toolbar');
    expect(toolbar, '.toolbar is missing').toBeDefined();
    for (const prop of ['grid-area', 'height', 'background', 'background-color', 'padding']) {
      expect(
        declaration(toolbar!, prop),
        `.toolbar { ${prop} } belongs to the strip it was folded into`,
      ).toBeUndefined();
    }
    // It has to GROW, or the auto margin inside it has no free space to push
    // against and the controls sit next to the volume name at the left.
    expect(declaration(toolbar!, 'flex')).toContain('1 1 auto');
    // A flex item's default minimum is its content: without this the filter
    // field refuses to shrink and walks the controls out of the window.
    expect(declaration(toolbar!, 'min-width')).toBe('0');
  });

  it('exactly one child of the toolbar pushes right, and it is the filter', () => {
    // ⚠️ TWO AUTO MARGINS SPLIT THE FREE SPACE, THEY DO NOT BOTH PUSH. This is
    // the regression that would look like a design choice: one control alone at
    // the right end with a gulf between it and its neighbour. That half has
    // never changed, through three different owners.
    //
    // ⚠️⚠️ WHICH CHILD HOLDS IT HAS NOW CHANGED TWICE, AND THE SECOND MOVE IS
    // THE CORRECTION OF THE FIRST. It was `.toolbar__modes`, on the argument
    // that the three controls are one group — "everything that changes how the
    // map is drawn at the right end". True of two quiet text tabs; false of a
    // filled segmented control, so the review's finding 10 moved it to
    // `.toolbar__depth`. That overshot: it put the gap between the mode switch
    // and the depth cap, splitting one sentence about how the map is drawn
    // ("Size, up to 3 levels") across a window's width of empty titlebar.
    //
    // The line the mock draws is configuration vs QUERY. The volume, the mode
    // switch and the depth cap are all standing state — persisted, true of the
    // picture whether or not anybody is looking. The filter is a question
    // somebody is asking right now and is empty the rest of the time. So it is
    // the filter that is pushed away, and the gap between is also the window's
    // drag surface.
    //
    // Asserted as the WHOLE LIST rather than as one declaration, because the
    // failure mode is additive: adding a second auto margin breaks the bar
    // without removing anything, so a single-token check would stay green. That
    // is why this moved rather than relaxed — the list is still exhaustive and
    // still length-one.
    const pushers = ['.toolbar__volume', '.toolbar__modes', '.toolbar__depth', '.toolbar__filter']
      .filter((selector) => declaration(ruleFor(selector)!, 'margin-left') === 'auto');
    expect(pushers).toEqual(['.toolbar__filter']);
  });

  it('the bar has no version chip left to hold a right edge', () => {
    // ⚠️ THIS CLAUSE ASSERTED THE OPPOSITE AND THE ELEMENT IS GONE (design
    // review — the chip left the markup and the id table). A test that kept
    // pinning `#app-version` would be asserting a rule that matches nothing,
    // which is the same defect the stacking and literal allowlists have their
    // own "no dead entry" clauses for.
    //
    // TWO THINGS ARE KEPT, because both outlive the element.
    expect(ruleFor('#app-version'), 'the version chip rule is dead — delete it').toBeUndefined();
    // (1) THE CONCLUSION SURVIVES ITS PREMISE. `justify-content` must still not
    // come back: `.toolbar` is `flex: 1 1 auto` and lays out its own contents,
    // so a `flex-end` here would fight it — and `#toolbar` is still `hidden` on
    // the picker screen, where the volume name has to hold the left edge.
    expect(
      declaration(ruleFor('#titlebar')!, 'justify-content'),
      'pushing every child right is wrong on a bar that has a left end',
    ).toBeUndefined();
    // (2) THE INK RULE THE CHIP WAS THE TEST CASE FOR. `--text-faint` is what a
    // reader guesses for the most recessive string in the window and it measures
    // 3.17:1 on this strip — under AA. The chip's rule refused it twice, once
    // against a brief that asked for it by name. So the claim is re-aimed at the
    // strip: NOTHING in the titlebar may take the faint step, which is the rule
    // the chip was one instance of.
    const titlebarInk = allRules
      .filter(({ rule }) => /^#titlebar|^\.toolbar/.test(rule.selector))
      .filter(({ rule }) => (declaration(rule, 'color') ?? '') === 'var(--text-faint)')
      .map(({ rule }) => rule.selector);
    expect(titlebarInk, 'the faint step is 3.17:1 on the chrome — under AA').toEqual([]);
  });

  it('the Detail control has no visible name left to keep in step', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ A RECORDED REVERSAL. THIS ROW USED TO ASSERT `.toolbar__label`   │
    // │  EXISTED, AND ITS ARGUMENT IS KEPT BECAUSE THE ARGUMENT WAS SOUND —   │
    // │  the element it was about is what stopped existing.                    │
    // │                                                                      │
    // │  IT READ: "the review's finding: `up to 4` in a bare select is the    │
    // │  depth control speaking in code. The visible `<label for>` is what    │
    // │  makes the number a sentence — and it is a real label, so it is a     │
    // │  click target for the select as well as its accessible name. It must  │
    // │  not grow and must not wrap: 'Detail:' broken over two lines in a     │
    // │  44px bar is worse than no label at all. `--text-muted` is correct    │
    // │  here and would be wrong on the VALUE — the muted step is 4.15:1,     │
    // │  under AA, and tokens.css reserves it for 'hints and counts', a LABEL │
    // │  BESIDE A VALUE. The thing a reader actually reads is the select's    │
    // │  own text, which is the control tier's ink."                          │
    // │                                                                      │
    // │  WHY IT WAS REVERSED (user decision 2026-08-18): the control is a     │
    // │  `-`/`+` stepper, which is the idiom for a quantity and needs no      │
    // │  legend, so the word had nothing left to explain. THE COST IS NAMED   │
    // │  AT THE CONTROL AND NOT HIDDEN HERE: the name is invisible again, and │
    // │  the VALUE is not on screen anywhere at all.                          │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(
      ruleFor('.toolbar__label'),
      'the label rule is dead — it matches nothing in index.html',
    ).toBeUndefined();

    // ⚠️ AND THE RULE THE LABEL WAS ONE INSTANCE OF SURVIVES IT, which is the
    // half worth keeping: `--text-muted` is 4.15:1 on this strip and is only
    // ever acceptable on furniture beside a value. There is no such furniture on
    // this bar now, so nothing in the stepper may reach for it.
    const mutedInStepper = allRules
      .filter(({ rule }) => /^\.toolbar__depth/.test(rule.selector))
      .filter(({ rule }) => (declaration(rule, 'color') ?? '') === 'var(--text-muted)')
      .map(({ rule }) => rule.selector);
    expect(
      mutedInStepper,
      'the muted step is for a label beside a value, and there is no label',
    ).toEqual([]);
  });

  it('the volume name truncates and stays draggable', () => {
    const volume = ruleFor('.toolbar__volume');
    expect(volume, '.toolbar__volume is missing').toBeDefined();
    expect(declaration(volume!, 'min-width')).toBe('0');
    expect(declaration(volume!, 'overflow')).toBe('hidden');
    expect(declaration(volume!, 'text-overflow')).toBe('ellipsis');
    expect(declaration(volume!, 'white-space')).toBe('nowrap');
    expect(declaration(volume!, 'font-family')).toBe('var(--font-ui)');
    // ⚠️ NOT `no-drag`, AND THE ABSENCE IS THE DECISION. base.css no-drags every
    // control in the window; this is a <span>, there is nothing to click, and it
    // sits on the largest uninterrupted stretch of titlebar there is — the place
    // a user is most likely to grab the window by.
    expect(declaration(volume!, '-webkit-app-region')).toBeUndefined();
  });

  it('"All disks" is the head of the trail, not a button under the map', () => {
    const back = ruleFor('#back-to-picker');
    expect(back, '#back-to-picker is missing').toBeDefined();
    expect(
      declaration(back!, 'grid-area'),
      'it is inside .status-bar__crumbs now — an area naming it would reserve an empty band',
    ).toBeUndefined();
    // The crumb look, restated rather than shared: it is styled by id because
    // the markup is not this sheet's to class, and an id outranks .crumb anyway.
    const crumb = ruleFor('.crumb');
    expect(declaration(back!, 'border-radius')).toBe(declaration(crumb!, 'border-radius'));
    expect(declaration(back!, 'padding')).toBe(declaration(crumb!, 'padding'));
    expect(declaration(back!, 'color')).toBe(declaration(crumb!, 'color'));
    expect(declaration(back!, 'font-size')).toBe(declaration(crumb!, 'font-size'));
    expect(declaration(back!, 'background')).toBe('transparent');
    // The head of a path is the one part that must never be what gives way.
    expect(declaration(back!, 'flex')).toContain('0 0 auto');
    const hover = ruleFor('#back-to-picker:hover:not(:disabled)');
    expect(hover, 'the quiet tier IS its hover wash — without it there is no affordance').toBeDefined();
    expect(declaration(hover!, 'background')).toBe('var(--wash-hover)');

    // And the slot it moved into has to separate it from the first crumb: the
    // trail's own separators are `::before` chevrons BETWEEN crumbs, so there is
    // nothing at all between the head and the trail without this.
    expect(declaration(ruleFor('.status-bar__crumbs')!, 'gap')).toBe('var(--space-1)');
  });

  it('the Full Disk Access band is a band, not a tray', () => {
    const band = ruleFor('.status-banner');
    expect(band, '.status-banner is missing').toBeDefined();
    expect(declaration(band!, 'grid-area')).toBe('banner');
    expect(declaration(band!, 'position'), 'a docked band is not an overlay').toBeUndefined();
    expect(declaration(band!, 'border-radius')).toBe('0');
    expect(declaration(band!, 'box-shadow')).toBe('none');

    // ⚠️ IT TAKES THE CHROME SURFACE, NOT THE RAISED ONE. `--surface-1` is the
    // card token ("raised cards, volume rows" in tokens.css), and while the band
    // wore it the strip was a slab lifted off the window sitting directly on top
    // of a status bar painted `--surface-chrome` — two tones stacked at the foot
    // of the window, which is a tray with a card in it however square its
    // corners are. Pinned against the status bar rather than against a literal,
    // because the assertion is that the two strips agree.
    const bar = ruleFor('.status-bar');
    expect(bar, '.status-bar is missing').toBeDefined();
    expect(declaration(band!, 'background')).toBe(declaration(bar!, 'background'));
    expect(declaration(band!, 'border-top')).toBe(declaration(bar!, 'border-top'));
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ A REPLACED ASSERTION, AND THE RETIRED ONE IS QUOTED BECAUSE IT       │
   * │  PASSED FOR THE WHOLE BRANCH WHILE TESTING NOTHING.                       │
   * │                                                                          │
   * │  IT READ: *the order is the assertion. `views/feedback.ts` writes         │
   * │  `className` wholesale, so the docked notice keeps `.banner`'s classes;   │
   * │  the two are both one class, so they have EQUAL specificity and the later │
   * │  rule wins. Move this block above `.banner` and the band is a rounded,    │
   * │  shadowed card stretched across the window.* It then asserted             │
   * │  `indexOf('.status-banner') > indexOf('.banner')`.                        │
   * │                                                                          │
   * │  THE TWO SELECTORS NEVER MATCH THE SAME ELEMENT, so no cascade contest is │
   * │  held and the ordering could not have mattered either way. `index.html`   │
   * │  places `#status-banner` as an empty CONTAINER and `setBanner` appends a  │
   * │  SEPARATE child div carrying `banner banner--<severity>` — the wrapper is │
   * │  the band, the child is the card `[verified: source]`. The old test would │
   * │  have gone on passing with the resets deleted outright, and it went on    │
   * │  passing while a rounded, shadowed, severity-barred card rendered inside  │
   * │  a band whose own rules said `border-radius: 0`.                          │
   * │                                                                          │
   * │  What replaces it asserts the mechanism that does the work: a             │
   * │  `.status-banner > .banner` rule, and every declaration in it named       │
   * │  against the `.banner` declaration it exists to undo. That cannot pass    │
   * │  vacuously — delete the rule and it fails on the first line.              │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('undresses the card INSIDE the band, which is where the card actually is', () => {
    const docked = ruleFor('.status-banner > .banner');
    expect(
      docked,
      '.status-banner > .banner is missing — the band styles the wrapper only, so without ' +
        'this rule the FDA notice renders as a floating card inside a docked strip',
    ).toBeDefined();

    // Each pair is [property, what `.banner` says, why it is wrong on a strip].
    const card = ruleFor('.banner');
    expect(card, '.banner is missing').toBeDefined();
    for (const prop of ['padding', 'border', 'border-radius', 'background', 'box-shadow']) {
      expect(
        declaration(docked!, prop),
        `.status-banner > .banner must reset ${prop}`,
      ).toBeDefined();
    }
    expect(declaration(docked!, 'padding')).toBe('0');
    expect(declaration(docked!, 'border-radius')).toBe('0');
    expect(declaration(docked!, 'box-shadow')).toBe('none');

    // ⚠️ `border: 0` RATHER THAN `border-width: 0`, BECAUSE THE 3px SEVERITY BAR
    // IS A SEPARATE DECLARATION ON `.banner` (`border-inline-start-width`) AND A
    // SHORTHAND IS WHAT RESETS BOTH. A longhand reset would leave the warn
    // colour's 3px edge on the strip, which is the one visual the band gave up
    // deliberately: a leading colour bar tells cards apart in a stack, and a
    // full-width band that appears one at a time has no stack.
    expect(declaration(docked!, 'border')).toBe('0');
    expect(
      declaration(card!, 'border-inline-start-width'),
      'if .banner stops drawing a severity bar this reset is stale, not merely redundant',
    ).toBe('3px');

    // The flex bits are what the band KEEPS from `.banner`, and the reset must
    // not take them: they are what puts the sentence and its two controls on one
    // line rather than stacking them.
    expect(declaration(docked!, 'display'), '.banner"s flex row survives').toBeUndefined();
    expect(declaration(docked!, 'min-width'), 'or a long sentence widens the window').toBe('0');
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THE STRIP'S HEIGHT WAS THE BUTTON, NOT THE CARD, AND THAT ONLY       │
   * │  BECAME VISIBLE ONCE THE CARD CAME OFF.                                   │
   * │                                                                          │
   * │  `.btn` is `--control-h` (34px) — the PAGE's tier, sized for a sheet where │
   * │  a button is what you came for. In a chrome strip it is the tallest thing │
   * │  in the row, so it set the band's height around a 19px line of text. The  │
   * │  compact tier is what the chrome already uses (`.toolbar__select` and     │
   * │  `.toolbar__input` a few hundred lines up), and the font size matters as  │
   * │  much as the height: `.btn` is sized by its label, so `--fs-md` on "Open  │
   * │  System Settings" costs the sentence about 30px of the one line it has to │
   * │  fit on.                                                                 │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('sizes the band"s controls at the chrome tier, not the page tier', () => {
    const control = ruleFor('.status-banner > .banner .btn');
    expect(control, '.status-banner > .banner .btn is missing').toBeDefined();
    expect(declaration(control!, 'height')).toBe('var(--control-h-sm)');
    expect(declaration(control!, 'font-size')).toBe('var(--fs-sm)');

    // Pinned against the neighbours it is meant to match rather than a literal.
    const chrome = ruleFor('.toolbar__select,\n.toolbar__input') ?? ruleFor('.toolbar__select, .toolbar__input');
    expect(chrome, 'the chrome control tier has moved and this is now guessing').toBeDefined();
    expect(declaration(control!, 'height')).toBe(declaration(chrome!, 'height'));
    expect(declaration(control!, 'font-size')).toBe(declaration(chrome!, 'font-size'));

    // And the page tier is untouched for everything that is not in the band.
    expect(declaration(ruleFor('.btn')!, 'height')).toBe('var(--control-h)');
  });

  it('leaves the floating stack"s card exactly as it was', () => {
    // ⚠️ THE CHILD COMBINATOR IS THE ASSERTION HERE. Three keys (`scan`, `mock`,
    // `collector`) still render `.banner` in `#feedback`, where a card is the
    // right object. A reset written as a bare `.banner` override — or as
    // `.banner { ... }` edited in place — would flatten those three too, and
    // nothing else in this suite would notice.
    const card = ruleFor('.banner');
    expect(declaration(card!, 'border-radius')).toBe('var(--radius-md)');
    expect(declaration(card!, 'box-shadow')).toBe('var(--shadow-2), var(--ring-inset)');
    expect(declaration(card!, 'background')).toBe('var(--surface-2)');
    expect(declaration(card!, 'padding')).toBe('var(--space-3)');
  });
});

/* ========================================================================
   6d · THE COLOUR-MODE TABS
   ===================================================================== */

/**
 * ⚠️⚠️ A RECORDED REVERSAL, AND THE ASSERTION IS NOW THE NEGATION OF WHAT IT WAS.
 * THE RETIRED CLAIM IS KEPT IN FULL, BECAUSE IT SHIPPED AND IT IS WHAT THE NEXT
 * READER WILL RE-DERIVE.
 *
 * IT READ: *the accent did not lose job 1 — it moved from the fill to a 2px
 * rule. `docs/design.md` gives the accent three jobs and "this is what the next
 * keystroke acts on" is the first of them, so the live colour mode is entitled
 * to it. What it is not entitled to is a filled violet pill in the chrome five
 * pixels from a map made of coloured rectangles — the loudest object in the
 * window, over a control the user sets once a session. The regression to fear is
 * therefore not "the accent came back", it is "the accent came back AS A FILL".*
 *
 * REVERSED BY USER DECISION ON THE DESIGN REVIEW, 2026-08-17. The finding was
 * that the shipped chrome was under-stated rather than over-stated: two 12px
 * words with a rule under one of them do not read as a CONTROL, so the one thing
 * on the bar that changes what the map MEANS looked like a caption. And the
 * "loudest object in the window" half was answered by the same pass from the
 * other end — the map got quieter (nesting moved onto a hairline, the branch
 * family halved), so a small raised control beside it is no longer competing
 * with a wall of saturated rectangles.
 *
 * ⚠️ THE FILL DOES NOT BREACH RULING 8, AND THAT IS ASSERTED BELOW RATHER THAN
 * ARGUED IN A COMMENT ALONE. The firewall's sentence binds TILE fills — "no TILE
 * fill is ever the accent or the selection colour; hover and selection land ON
 * TILES as edges, never fills". A segment in the chrome is not a tile: it is not
 * on the canvas, it is not painted from `--tm-*`, and nothing `views/treemap.ts`
 * reads can reach it. §4a's clauses are untouched and still bind.
 */
describe('the live colour mode is a FILLED segment', () => {
  const components = rulesBySheet.get('components.css') ?? [];
  const ruleFor = (selector: string): Rule | undefined =>
    components.find((r) => r.selector === selector);

  it('the mode row is a segmented control: a well, a seam and a control radius', () => {
    const modes = ruleFor('.toolbar__modes');
    expect(modes, '.toolbar__modes is missing').toBeDefined();
    // The three properties the retired version asserted the ABSENCE of. They
    // are the furniture that makes two buttons read as one machined object,
    // which is the whole argument for a segmented control over two tabs.
    expect(declaration(modes!, 'background')).toBe('var(--surface-2)');
    expect(declaration(modes!, 'border-radius')).toBe('var(--radius-control)');
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE WELL RING IS A BORDER NOW, NOT A 1px PAD, AND THE CLAUSE     │
    // │  THIS REPLACES ASSERTED THE PAD. Recorded rather than swapped in       │
    // │  quietly, because the pad was here on a real argument.                │
    // │                                                                      │
    // │  IT READ `padding: 1px` — "the hairline-scale geometry that makes two │
    // │  segments read as one machined object". Launch QA measured what that  │
    // │  bought: the ring was `--surface-2` against a `--surface-chrome`      │
    // │  titlebar, i.e. 1.157:1 — LOWER than `--line` itself — so the well    │
    // │  was furniture nobody could see, and the inactive segment read as     │
    // │  bare toolbar text. `[verified: launching 2026-08-18]`                │
    // │                                                                      │
    // │  The pad PAYS for the border: `box-sizing: border-box` keeps the box  │
    // │  at 1 + 26 + 1 = 28px = `--control-h-sm` either way, so the control   │
    // │  still lines up with the select and the filter. Restore the pad       │
    // │  without dropping the border and it becomes 30px.                     │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(declaration(modes!, 'padding')).toBe('0');
    expect(declaration(modes!, 'border'), 'the well ring is invisible again').toBe(
      '1px solid var(--line)',
    );
    // The seam. `--space-2` was the tabs' gap — two words a hairline apart are
    // one word, and two SEGMENTS a hairline apart are one control.
    expect(declaration(modes!, 'gap')).toBe('1px');
    // ⚠️⚠️ AND THE AUTO MARGIN IS NOT HERE ANY MORE, WHICH IS THE OTHER HALF OF
    // THE REVERSAL AND THE HALF THAT DECIDES WHERE THE BAR BREAKS. A filled
    // segmented control that says what the map MEANS belongs beside the volume
    // name it describes, not pushed across a window's width of empty titlebar
    // away from it. The margin went to `.toolbar__depth` and is now on
    // `.toolbar__filter` — the depth cap turned out to be standing state like
    // the modes, not a query like ⌘F. The "exactly one child" clause above is
    // what holds the invariant, and this is the half that says not-this-one.
    expect(
      declaration(modes!, 'margin-left'),
      'the modes sit left after the volume name — the depth group is the pusher',
    ).toBeUndefined();
  });

  it('the active segment is filled with the accent and inked with --text-on-accent', () => {
    const active = ruleFor('.toolbar__mode--active');
    expect(active, '.toolbar__mode--active is missing').toBeDefined();
    expect(declaration(active!, 'background')).toBe('var(--accent)');
    // ⚠️ NOT `--text`. The ink on an accent fill is its own token for a measured
    // reason recorded at it — 5.27:1, and a neutral near-black reads faintly
    // green on violet at small sizes. `--text` on `--accent` is 3.0:1, which
    // would make the live mode the least legible label on the bar.
    expect(declaration(active!, 'color')).toBe('var(--text-on-accent)');
    // The second, independent channel, so the live mode is not identified by
    // colour alone. It survived both restyles and it is an accessibility
    // requirement rather than a stylistic one.
    expect(declaration(active!, 'font-weight')).toBe('var(--fw-semibold)');
  });

  it('changes nothing that occupies space between its two states', () => {
    // ⚠️ THE ONE STRUCTURAL POINT THAT SURVIVED THE UNDERLINE'S ARGUMENT. The
    // inset shadow existed because a `border-bottom` would have made the
    // inactive tab 2px shorter than the active one, so switching modes moved
    // both labels — the thing §1's button tiers forbid ("nothing here may ever
    // change `border-width`"). A fill has the same obligation, and the way it
    // meets it is by declaring no geometry in the modifier at all.
    const base = ruleFor('.toolbar__mode');
    const active = ruleFor('.toolbar__mode--active');
    expect(base, '.toolbar__mode is missing').toBeDefined();
    expect(borderPropsOf(active!), 'a border here would resize the segment').toEqual([]);
    for (const prop of ['height', 'padding', 'padding-inline', 'margin', 'font-size']) {
      expect(
        declaration(active!, prop),
        `.toolbar__mode--active { ${prop} } moves the labels on a mode switch`,
      ).toBeUndefined();
    }
    // The inactive segment is transparent rather than merely un-filled, so the
    // well behind the pair is what shows through it.
    expect(declaration(base!, 'background')).toBe('transparent');
  });

  it('the fill is CHROME, and the firewall it does not breach is still enforced', () => {
    // ⚠️ THE CLAUSE THIS BLOCK REPLACED ASSERTED THAT NOTHING IN THE FAMILY IS
    // FILLED WITH A ROLE COLOUR, AND IT IS NOW FALSE ON PURPOSE. What has to
    // stay true is the sentence ruling 8 actually makes, which is about TILES.
    // So this asserts the boundary rather than the blanket: no rule in the
    // colour-mode family may paint anything the map draws, and no `--tm-*` token
    // may be reachable from one.
    const family = allRules.filter(({ rule }) => rule.selector.includes('toolbar__mode'));
    // The non-vacuity half: prove the scan is looking at the family at all.
    const seen = family.map(({ rule }) => rule.selector);
    expect(seen).toContain('.toolbar__mode');
    expect(seen).toContain('.toolbar__mode--active');

    const crossings = family
      .flatMap(({ sheet, rule }) =>
        rule.declarations
          .filter((d) => varRefs(d.value).some((r) => r.startsWith('--tm-')))
          .map((d) => `${sheet} ${rule.selector} { ${d.prop}: ${d.value} }`),
      )
      .sort();
    expect(
      crossings,
      'a chrome control reaching into the data palette is the firewall in the other direction',
    ).toEqual([]);

    // And the tile-side clause is untouched: §4a still refuses a role colour on
    // any rule whose selector names the map. Restated here because THIS is the
    // block a reader lands in after seeing `background: var(--accent)` and
    // wondering whether the rule died.
    const tiles = allRules
      .filter(({ rule }) => /\btm-|treemap/.test(rule.selector))
      .flatMap(({ sheet, rule }) =>
        rule.declarations
          .filter((d) => /^(background|background-color|fill)$/.test(d.prop))
          .filter((d) => varRefs(d.value).some((r) => ROLE_COLOURS.includes(r)))
          .map((d) => `${sheet} ${rule.selector} { ${d.prop}: ${d.value} }`),
      )
      .sort();
    expect(tiles).toEqual([]);
  });
});

/* ========================================================================
   6e · VALUES THE VIEWS AND THE RAIL READ
   ===================================================================== */

/**
 * Three groups of tokens that all exist for the same reason: A NUMBER THAT
 * DECIDES WHAT THE PRODUCT LOOKS LIKE MUST NOT LIVE ONLY INSIDE A DRAWING
 * ROUTINE OR ONLY INSIDE ONE RULE.
 *
 *   · THE INSPECTOR'S TYPE — 17px name, 30px size, −0.02em tracking. They are
 *     deliberately off the `--fs-*` ramp, which is a thing worth asserting
 *     BECAUSE it looks like a mistake: the obvious tidy-up is to round them to
 *     the nearest step, and the 30px byte count is the answer to the question
 *     the whole product is asked.
 *   · THE MAP'S TWO DIM LEVELS — the alpha a non-matching or unselected tile is
 *     painted at. They were `FILTER_DIM_ALPHA` and `SELECTION_DIM_ALPHA` inside
 *     `views/treemap.ts`, i.e. a design decision in a canvas routine, and
 *     `docs/tasks.md` carried that as an open item.
 *   · THE SELECTION CHIP'S GEOMETRY — three lengths, and NO ink. The chip's ink
 *     is `--text-on-selection`, read from the role family; a `--tm-*` token
 *     bridging to it would be a firewall crossing wearing a geometry name.
 */
describe('the rail, the dim levels and the chip are stated in tokens', () => {
  const components = rulesBySheet.get('components.css') ?? [];
  const ruleFor = (selector: string): Rule | undefined =>
    components.find((r) => r.selector === selector);
  const dark = new Map(
    tokenRules
      .filter((rule) => rule.selector === ':root' && rule.within.length === 0)
      .flatMap((rule) => rule.declarations)
      .map((d) => [d.prop, d.value.trim().toLowerCase()] as const),
  );

  it("the rail's headline and name are RAMP STEPS now, and the off-ramp is closed", () => {
    // ⚠️⚠️ THIS CLAUSE INVERTS, AND THE RETIRED VERSION IS WORTH READING FIRST.
    // It asserted that `--inspector-name-fs` (17px) and `--inspector-size-fs`
    // (30px) EXIST and that the shared ramp contains neither value — a fence
    // around a named exception, so that adding 17 or 30 to the ramp would turn
    // two off-ramp tokens into second names for steps that had come to exist.
    //
    // The style-reference pass rebuilt the ramp (user decision 3): `--fs-lg` is
    // 18 and `--fs-3xl` is 34, so the rail's name lands ON a step and its byte
    // count lands ON the top step — which was referenced ZERO times before this
    // pass, so the change woke a dead token rather than adding one. There is
    // nothing left to round to and nothing left to insert, so the exception is
    // deleted and the fence becomes a claim that it is GONE.
    expect(dark.get('--inspector-name-fs'), 'the off-ramp is closed').toBeUndefined();
    expect(dark.get('--inspector-size-fs'), 'the off-ramp is closed').toBeUndefined();
    // What survives is not a size: a tracking value, and nothing else.
    expect(dark.get('--inspector-size-tracking')).toBe('-0.02em');
    // ⚠️⚠️ `--inspector-unit-fs` IS GONE TOO, AND IT WAS THE LAST ONE. It was a
    // RATIO (`0.6em`) rather than a step, which is why it survived the
    // style-reference pass's closure of the other two — but it was picked
    // against a 30px headline, and when the headline moved to 34 it delivered
    // 20.4px: not a step, and not a size anybody chose. `Visual
    // target.dc.html` pin 17 draws the unit at 18, which is `--fs-lg` exactly.
    expect(dark.get('--inspector-unit-fs'), 'the off-ramp is closed').toBeUndefined();

    // ⚠️ AND THE NEGATIVE HALF, which is what stops this passing on a file that
    // has simply lost its type ramp: the ramp is NINE steps and it CARRIES the
    // two values the rail now spends. A tokens.css with no `--fs-3xl` satisfies
    // both `toBeUndefined`s above and leaves the rail nowhere to land.
    const ramp = [...dark].filter(([prop]) => /^--fs-/.test(prop)).map(([, value]) => value);
    expect(ramp.length, 'the type ramp is nine steps').toBe(9);
    expect(ramp).toContain('34px');
    expect(ramp).toContain('18px');
    // The two retired exceptions may not come back as ramp entries either.
    expect(ramp).not.toContain('17px');
    expect(ramp).not.toContain('30px');

    // ⚠️ AND EVERY STEP HAS ITS LEADING. Ruling 29: the reference's leadings are
    // ABSOLUTE and no multiplier set can express them — the two 11px steps want
    // 15 and 14, which is impossible in principle for a factor applied to one
    // size. An `--fs-X` without a `--leading-X` is a step whose consumers
    // inherit somebody else's line, which is exactly the drift the pairing rule
    // exists to stop.
    for (const [prop] of [...dark].filter(([p]) => /^--fs-/.test(p))) {
      expect(dark.has(prop.replace('--fs-', '--leading-')), `${prop} has no leading`).toBe(true);
    }
  });

  it('the tile label restates the ramp rather than deciding a second time', () => {
    // ⚠️ `--tm-label-size` IS A RESTATEMENT AND THE RAMP IS THE OWNER. It is
    // spelt as a literal because `views/treemap.ts` READS it on the paint path
    // and keeps `LABEL_NAME_PX = 15` as its no-stylesheet fallback — the same
    // relationship the geometry mirror has with the engine's constants, and the
    // reason this repo's rule is that a number the renderer reads is an
    // interface. A drift here is invisible from both ends: the canvas would draw
    // one size and the cascade another, and NO rule in these sheets consumes the
    // token, so nothing else in this file would notice.
    expect(dark.get('--tm-label-size')).toBe(dark.get('--fs-body-lg'));
    expect(dark.get('--tm-label-weight')).toBe(dark.get('--fw-semibold'));
  });

  it('the rail spends them where it said it would, and nowhere else', () => {
    const name = ruleFor('#inspector-name');
    const size = ruleFor('#inspector-size');
    expect(declaration(name!, 'font-size')).toBe('var(--fs-lg)');
    expect(declaration(size!, 'font-size')).toBe('var(--fs-3xl)');
    expect(declaration(size!, 'letter-spacing')).toBe('var(--inspector-size-tracking)');
    // It is the headline of the panel now, so it takes the primary ink — it
    // shipped at `--text-muted`, under the name it sits below.
    expect(declaration(size!, 'color')).toBe('var(--text)');

    // ⚠️⚠️ THE FACE IS THE UI FACE AND IT USED TO BE THE NUMERIC ONE. The retired
    // claim, kept because it is right everywhere else in the app: *the face and
    // tabular figures matter MORE at 30px, not less — this value re-renders on
    // every mouse-move, and a proportional "9.8 GB" is a visibly different width
    // from "1.1 GB".* Half of that was about the FACE and half about the
    // FIGURES, and only the second half was doing the work. `--font-num` means
    // "one voice for one kind of fact, so a number is recognisable as a number
    // before it is read" — a claim about a number sitting IN something. This one
    // is alone on its line, is the largest object in the window that is not the
    // map, and at 30px a monospace face reads as machine output rather than as a
    // headline. The view drops `.num`; this rule states the face so no class can
    // put the mono back.
    expect(declaration(size!, 'font-family')).toBe('var(--font-ui)');
    // ⚠️ AND `tabular-nums` STAYS, WHICH IS THE HALF THAT HELD THE DIGITS STILL.
    // The twitch this element is protected from is a WIDTH change under a moving
    // pointer, and tabular figures fix that in the system face exactly as in the
    // mono one. Dropping it with the face would have been the real regression.
    expect(declaration(size!, 'font-variant-numeric')).toBe('tabular-nums');

    // One consumer. ⚠️ THE SWEEP NARROWS WITH THE TOKENS: two of the three
    // off-ramp values are gone (the rail spends ramp steps now), so the only
    // name left to look for is the tracking, and its one consumer is still the
    // headline. A second is the signal that the value wanted to be a ramp step
    // after all. ⚠️ `--inspector-unit-fs` is EXCLUDED from this scan by
    // construction: it is a RATIO (`0.6em`) rather than a step, so it says
    // "smaller than whatever the headline is" and cannot become a ramp entry.
    // Nothing else is excluded — and the exclusion is named here rather than
    // left implicit, because an unexplained filter in a sweep is a claim that
    // the excluded region is covered somewhere else.
    const consumers = allRules.flatMap(({ sheet, rule }) =>
      rule.declarations
        .filter((d) => varRefs(d.value).some((r) => r.startsWith('--inspector-size-tracking')))
        .map(() => `${sheet} ${rule.selector}`),
    );
    expect([...new Set(consumers)].sort()).toEqual(['components.css #inspector-size']);
  });

  it('the unit is ranked below the figure, and does not inherit its tracking', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE REVIEW'S FINDING WAS THAT SIZES SHOUT AS LOUDLY AS NAMES, and   │
    // │  two letters at the headline's size are a third of its ink spent on a  │
    // │  token every reader already knows.                                     │
    // │                                                                       │
    // │  ⚠️⚠️ THE RETIRED ASSERTION READ `expect(dark.get('--inspector-unit-fs'))│
    // │  .toMatch(/em$/)`, WITH THE REASON *"A RATIO rather than a length, so   │
    // │  the ranking holds if `--inspector-size-fs` ever moves — the decision   │
    // │  is 'smaller than the figure', not '18px'."* The mechanism worked and   │
    // │  its ANSWER was an accident: `0.6em` was chosen against a 30px headline │
    // │  and gave exactly 18px, then the headline moved to 34 and it gave       │
    // │  20.4px — off the ramp, and off `Visual target.dc.html` pin 17's own    │
    // │  number, which is still 18.                                            │
    // │                                                                       │
    // │  ⚠️ SO THE GUARANTEE IS RELOCATED RATHER THAN DROPPED, and this is      │
    // │  where it lives now: the two STEPS are compared by name, so a ramp      │
    // │  that ever reordered them goes red here instead of the rail silently    │
    // │  drawing a unit as loud as its figure. That is the ratio's whole claim, │
    // │  enforced instead of assumed — and it costs the nine-step sweep its     │
    // │  last exemption, which is the trade.                                    │
    // └───────────────────────────────────────────────────────────────────────┘
    const unit = ruleFor('.inspector__unit');
    expect(unit, '.inspector__unit is missing').toBeDefined();
    expect(declaration(unit!, 'font-size')).toBe('var(--fs-lg)');
    const size = ruleFor('#inspector-size');
    expect(size, '#inspector-size is missing').toBeDefined();
    expect(declaration(size!, 'font-size')).toBe('var(--fs-3xl)');
    // The ranking, as an assertion rather than as a multiply.
    expect(rootPx('--fs-lg')).toBeLessThan(rootPx('--fs-3xl'));
    // And the number pin 17 asks for, pinned where it is decided.
    expect(rootPx('--fs-lg')).toBe(18);
    // The headline sets −0.02em so 34px of figures does not read as a table;
    // inherited by a two-letter word at 18px it closes "GB" into one glyph-pair.
    // The number and its unit want different tracking for the same reason they
    // want different sizes.
    expect(declaration(unit!, 'letter-spacing')).toBe('normal');

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ AND THE WEIGHT RANKING JOINS THE SIZE ONE HERE, WHICH RETIRES A   │
    // │  STOPGAP. `renderer-inspector.test.ts` carries a describe block named   │
    // │  "the rail's stylesheet decisions, pinned where the frozen file cannot" │
    // │  — three source-text matches written by an agent that could not edit    │
    // │  this file, with its own note saying "when they land there, this block  │
    // │  goes". Two of the three are about this pair and the third is the       │
    // │  actions' divider, below; all three are asserted here now, through the  │
    // │  parser this file already has.                                          │
    // │                                                                       │
    // │  ⚠️ THE WEIGHT ONLY BECAME NECESSARY WITH THE SIZE. `#inspector-size`   │
    // │  is a `<p>` and declared no weight at all, so both elements rendered at │
    // │  400 and the ranking was carried by size and ink alone. The moment the  │
    // │  figure states 600 this span INHERITS it — and now that the two share   │
    // │  a ramp STEP, weight and ink are the whole of what ranks them.          │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(declaration(size!, 'font-weight')).toBe('var(--fw-semibold)');
    expect(declaration(unit!, 'font-weight')).toBe('var(--fw-medium)');
    // The ranking is the claim, not the two token names: equal weights would
    // satisfy both assertions above only by being the same string.
    expect(declaration(unit!, 'font-weight')).not.toBe(declaration(size!, 'font-weight'));
    // ⚠️ AND THE DIRECTION, NOT ONLY THE DIFFERENCE — a swap would satisfy the
    // clause above. `rootPx` refuses a unitless value, so the two are read from
    // the token block directly.
    expect(Number(dark.get('--fw-medium'))).toBeLessThan(Number(dark.get('--fw-semibold')));
  });

  it('the two display-tier lines refuse to be shrunk, so the heading cannot be clipped', () => {
    // ⚠️⚠️ `#inspector-name` SHIPPED WITH `overflow: hidden` AND NO SHRINK FLOOR,
    // AND THAT PAIR IS THE BUG. `.inspector` is a flex column, and a flex item's
    // AUTOMATIC minimum main size collapses to zero whenever the item's own
    // `overflow` is not `visible` — so the heading was the one fixed-content
    // child of this column with nothing stopping `flex-shrink` from taking it
    // below its own line box. The line inside still lays out at full leading and
    // `overflow: hidden` clips it, from the top, leaving the part nearest the
    // baseline: "Applications" rendered as "Annlications". Intermittent, because
    // it needs the column to overrun the panel first.
    //
    // ⚠️ THE ASSERTION IS THE SHRINK FACTOR AND NOT THE `overflow`, deliberately.
    // Truncating with an ellipsis is what the heading is FOR (its rule says so),
    // so pinning `overflow: hidden` here would pin the wrong half — the half
    // that is allowed to stay. The floor is the half that must not go missing.
    const name = ruleFor('#inspector-name');
    expect(name, '#inspector-name is missing').toBeDefined();
    const nameShrink = declaration(name!, 'flex-shrink') ?? declaration(name!, 'flex');
    const nameWhy = '#inspector-name clips the tops of its own glyphs without a shrink floor';
    expect(nameShrink, nameWhy).toBeDefined();
    expect(nameShrink!, nameWhy).toMatch(/(^|\s)0($|\s)/);

    // ⚠️ AND THE SIZE LINE IS PINNED ON DIFFERENT GROUNDS, WHICH IS WORTH SAYING
    // rather than letting the pair read as one finding. It declares no
    // `overflow`, so it keeps its automatic minimum size and was never clipping;
    // this pins the panel's invariant — every fixed-content child of the column
    // states its shrink stance — so that adding `overflow` here later cannot
    // silently reopen the defect above. It is a no-op today, on purpose.
    const size = ruleFor('#inspector-size');
    expect(size, '#inspector-size is missing').toBeDefined();
    const sizeShrink = declaration(size!, 'flex-shrink') ?? declaration(size!, 'flex');
    const sizeWhy = '#inspector-size must state a shrink stance like every sibling';
    expect(sizeShrink, sizeWhy).toBeDefined();
    expect(sizeShrink!, sizeWhy).toMatch(/(^|\s)0($|\s)/);
  });

  it('draws the actions" divider as the panel"s existing hairline, spaced once', () => {
    // ⚠️ THE THIRD OF THE THREE THE STOPGAP HELD. A MODIFIER ON
    // `.inspector__rule`, not a second recipe for one line: the base rule
    // already draws this hairline over the volume's free-space pair, in
    // `--line-faint`, in this panel; only the spacing differs, because
    // `.inspector__actions` owns the room BELOW the line (`padding-top`) and
    // this rule owns the room above it. Neither number is restated across the
    // pair, so they cannot drift.
    const divider = ruleFor('.inspector__rule--actions');
    expect(divider, '.inspector__rule--actions is missing').toBeDefined();
    expect(declaration(divider!, 'margin')).toBe('var(--space-3) 0 0');
    expect(declaration(divider!, 'border-block-start')).toBeUndefined();
    expect(declaration(divider!, 'border')).toBeUndefined();
    expect(declaration(divider!, 'padding')).toBeUndefined();
  });

  it('the header cannot jump when a subject has no path', () => {
    // The fold tile and the hidden-space tile are not files and have no path,
    // and the path element is part of the HEADER now — so an unreserved height
    // moves every row under a pointer that is mid-sweep. Written against the
    // element's own leading rather than as a bare em value, so "two lines"
    // cannot drift from the `line-height` it is two lines OF.
    const path = ruleFor('.inspector__path');
    expect(path, '.inspector__path is missing').toBeDefined();
    expect(declaration(path!, 'min-height')).toBe('calc(2em * var(--lh-snug))');
    expect(declaration(path!, 'line-height')).toBe('var(--lh-snug)');
    // Still capped, still scrolls: a deep path must not push the tree off.
    expect(declaration(path!, 'max-height')).toBe('calc(var(--inspector-row-h) * 3)');
  });

  it('the rail\'s actions sit under the LIST, not at the foot of the panel', () => {
    const actions = ruleFor('.inspector__actions');
    expect(actions, '.inspector__actions is missing').toBeDefined();
    // ⚠️⚠️ `margin-top: auto` IS GONE AND THE RETIRED ARGUMENT IS KEPT, because
    // it is right about the problem and was wrong about the fix. It read: *a
    // file has no children, so the tree above is empty and the row would ride up
    // under the badges without this. A control that lands in a different place
    // depending on what the cursor was on is a control that gets mis-clicked —
    // and this one stages things for deletion.*
    //
    // What the auto margin actually bought was the empty case at the cost of the
    // common one: on a folder with three children it parked the buttons at the
    // bottom of a 700px rail, half a screen below the list they act on. The
    // review's finding was the same thing from outside — the rail read as a form
    // with a footer rather than as a description of a thing. The drift it was
    // defending against is bounded by the rail's own fixed geometry
    // (`--inspector-row-h` is exact, the path reserves two lines, the badges and
    // percents are fixed-height blocks); what varies is the CHILD COUNT, which
    // is what the reader is looking at when it changes.
    expect(
      declaration(actions!, 'margin-top'),
      'the actions pin under the list now, not the panel foot',
    ).toBeUndefined();
    expect(declaration(actions!, 'flex')).toContain('0 0 auto');
    expect(declaration(actions!, 'gap')).toBe('var(--space-2)');
    expect(declaration(actions!, 'padding-top')).toBe('var(--space-3)');
    // It hosts `.btn` / `.btn--primary`, so it must not mint a third geometry.
    for (const prop of ['height', 'border', 'border-radius', 'background']) {
      expect(declaration(actions!, prop), `.inspector__actions { ${prop} }`).toBeUndefined();
    }
  });

  it('the rail’s two buttons are the 28px control step, and ONLY the rail’s', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE SCOPE IS THE ASSERTION. `.btn` is 34px (`--control-h`) and   │
    // │  it is worn by the collector's `Clear` and `Delete`, the status band's │
    // │  button and the sheets' — none of which asked to move. Putting         │
    // │  `--control-h-sm` on the base class is the same visible change in the  │
    // │  rail plus three silent ones in files this pass did not open.          │
    // └───────────────────────────────────────────────────────────────────────┘
    const scoped = ruleFor('.inspector__actions .btn');
    expect(scoped, '.inspector__actions .btn is missing').toBeDefined();
    expect(declaration(scoped!, 'height')).toBe('var(--control-h-sm)');

    // ⚠️ THE OTHER HALF, AND WITHOUT IT THIS TEST PASSES ON THE EDIT IT EXISTS
    // TO FORBID: a base class moved to 28px satisfies the assertion above by
    // inheritance and takes every other button in the app with it.
    const base = ruleFor('.btn');
    expect(base, '.btn is missing').toBeDefined();
    expect(declaration(base!, 'height')).toBe('var(--control-h)');
  });

  it('the scoped rule states a height and nothing else', () => {
    // ⚠️ THE DESIGN REVIEW'S CLAIM THAT THESE BUTTONS "STRETCH TO FILL PANEL
    // WIDTH" WAS CHECKED AND FOUND FALSE — they already hug their words, because
    // `.inspector__actions` is a flex row and neither child grows. A `flex` or a
    // `width` added here would CREATE the defect the review reported.
    // Gotcha 17 applies to a design document as much as to a test.
    const scoped = ruleFor('.inspector__actions .btn');
    for (const prop of ['flex', 'flex-grow', 'width', 'border-radius', 'padding', 'font-size']) {
      expect(
        declaration(scoped!, prop),
        `.inspector__actions .btn { ${prop} } — the radius and the padding are .btn's`,
      ).toBeUndefined();
    }
  });

  it('the eyebrow takes the top margin the list gave up, so it hugs what it names', () => {
    // ⚠️ A PAIR, AND EITHER ONE ALONE IS WRONG. With both margins the label
    // floats halfway between the percents block and the list and reads as a
    // heading for the rail's whole bottom half; with neither, it sits `--space-1`
    // under the block above and reads as part of it.
    const eyebrow = ruleFor('.inspector__eyebrow');
    const tree = ruleFor('.inspector__tree');
    expect(eyebrow, '.inspector__eyebrow is missing').toBeDefined();
    expect(tree, '.inspector__tree is missing').toBeDefined();
    expect(declaration(eyebrow!, 'margin')).toBe('var(--space-2) 0 0');
    expect(declaration(tree!, 'margin')).toBe('0');

    // ⚠️ THE DECLINED CHANGE, PINNED SO IT STAYS DECLINED. The list is
    // content-sized and the actions sit directly under it; `flex: 0 1 auto` is
    // the grow factor that makes that true, and the eyebrow's margin edit must
    // not have carried it along. See the rule's own two paragraphs.
    expect(declaration(tree!, 'flex')).toBe('0 1 auto');
  });

  it('the eyebrow mints no micro-label recipe of its own', () => {
    // It wears `.section-label` in the markup, which is where the 11px, the
    // tracking and the uppercase live — shared with `.inspector__key`, the
    // collector's title and the preview's terms. A size or a transform here
    // would be a fourth opinion about one 11px capital.
    const eyebrow = ruleFor('.inspector__eyebrow');
    for (const prop of ['font-size', 'text-transform', 'letter-spacing', 'font-weight', 'color']) {
      expect(
        declaration(eyebrow!, prop),
        `.inspector__eyebrow { ${prop} } — that belongs to .section-label`,
      ).toBeUndefined();
    }
  });

  it('the map has two dim levels and they are in the file, not in the view', () => {
    expect(dark.get('--tm-dim-filter')).toBe('0.2');
    expect(dark.get('--tm-dim-select')).toBe('0.45');
    // The ORDER is the meaning: a tile that fails the filter is quieter than one
    // that is merely unselected, which is quieter than one that is neither.
    // `dimAlphaFor` takes the minimum, so a tile that is both takes the
    // filter's level — and that only reads correctly while this holds.
    const filter = Number(dark.get('--tm-dim-filter'));
    const select = Number(dark.get('--tm-dim-select'));
    expect(filter).toBeGreaterThan(0);
    expect(filter).toBeLessThan(select);
    expect(select).toBeLessThan(1);
  });

  it('increased contrast pushes the dimmed tiles DOWN, not up', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE DIRECTION IS COUNTER-INTUITIVE AND IS THE WHOLE ASSERTION.    │
    // │                                                                      │
    // │  The alpha belongs to the DIMMED tile, not the kept one. What a       │
    // │  reader needs is the gap between "this matched" and "this did not",   │
    // │  and that gap is 1.00 minus this number — so RAISING the alpha makes  │
    // │  the mode whose entire job is telling things apart tell them apart    │
    // │  LESS. Somebody tidying an accessibility block by moving every value  │
    // │  "up" would silently invert it, and nothing else would notice.        │
    // └───────────────────────────────────────────────────────────────────────┘
    const contrast = tokenRules.filter(
      (rule) =>
        rule.selector === ':root' &&
        rule.within.some((w) => w.includes('prefers-contrast')),
    );
    expect(contrast.length, 'tokens.css declares no prefers-contrast block').toBe(1);
    const raised = new Map(contrast[0]!.declarations.map((d) => [d.prop, d.value.trim()] as const));
    expect([...raised.keys()].sort()).toEqual(['--tm-dim-filter', '--tm-dim-select']);
    for (const name of ['--tm-dim-filter', '--tm-dim-select'] as const) {
      const base = Number(dark.get(name));
      const more = Number(raised.get(name));
      expect(Number.isFinite(base) && Number.isFinite(more), `${name} is not a number`).toBe(true);
      expect(more, `${name} must go DOWN under prefers-contrast: more`).toBeLessThan(base);
      expect(more, `${name} must not dim a real file out of existence`).toBeGreaterThan(0);
    }
    // The relative order has to survive the raise, or the two states swap
    // meaning in the one mode that most needs them not to.
    expect(Number(raised.get('--tm-dim-filter'))).toBeLessThan(
      Number(raised.get('--tm-dim-select')),
    );
  });

  it('both dim levels are audited as non-colour, so the light block cannot claim them', () => {
    // An alpha is not a colour decision — it says how far a fill is suppressed,
    // not what colour anything is. Restated in the light block it would be one
    // number with two values, only one of which anybody can ever see. This is
    // the clause that keeps §5's denylist pointed at them.
    for (const name of ['--tm-dim-filter', '--tm-dim-select']) {
      expect(
        NON_COLOUR_PREFIXES.some((prefix) => name.startsWith(prefix)),
        `${name} is not covered by the light block's denylist`,
      ).toBe(true);
    }
  });

  it('the selection chip is three lengths and no ink', () => {
    expect(dark.get('--tm-select-chip')).toBe('16px');
    // ⚠️ 3px SINCE THE DESIGN REVIEW, AND IT FOLLOWED `--tm-radius-deep` RATHER
    // THAN BEING RE-PICKED. The tile radii tightened by a pixel each when the
    // gutter halved — a 5px corner across a 2px seam rounds two neighbours into
    // each other — and the chip's corner IS the deep tile's corner, which is the
    // clause asserted two lines down.
    expect(dark.get('--tm-select-chip-r')).toBe('3px');
    expect(dark.get('--tm-select-chip-inset')).toBe('6px');
    // The chip's corner is the deep tile's corner, so the mark reads as part of
    // the rectangle it sits in rather than as a sticker on it.
    expect(dark.get('--tm-select-chip-r')).toBe(dark.get('--tm-radius-deep'));
    // ⚠️ AND THE FIREWALL CLAUSE, STATED HERE AS WELL AS IN §4a BECAUSE THIS IS
    // WHERE SOMEBODY WOULD ADD IT. The chip's ink is `--text-on-selection`, read
    // from the ROLE family by `views/treemap.ts`. A `--tm-select-chip-ink`
    // bridging to it would be a second crossing under a geometry group's name,
    // and it would let the chip's ink drift off the seat it has to be legible
    // on. Every member of this family is a plain length.
    const chip = [...dark].filter(([prop]) => prop.startsWith('--tm-select-chip'));
    expect(chip.length).toBe(3);
    for (const [prop, value] of chip) {
      expect(value, `${prop} must be a length, not a colour or a bridge`).toMatch(/^\d+px$/);
    }
  });

  it('the Kind mode composites over its own ground, not over the canvas', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ THE VALUE THIS PINS IS A CONTRACT WITH A VIEW, NOT WITH THE SPEC. │
    // │                                                                      │
    // │  `views/treemap.ts` carries `FALLBACK_KIND_BASE` so a stylesheet that │
    // │  failed to load paints a wrong ground rather than no map, and the     │
    // │  two must be the same colour. That is the same shape as the depth     │
    // │  fallback and the dim alphas: a number stated twice, once as a token  │
    // │  and once as the value read when the token is missing. Nothing in     │
    // │  the build compares them — a drift shows up only on the one run       │
    // │  where the stylesheet did not arrive, which is the run nobody is      │
    // │  watching.                                                           │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(dark.get('--tm-kind-base')).toBe('#2e2820');

    // ⚠️ AND IT IS NOT AN ALIAS OF `--tm-canvas`, WHICH IS WHAT IT REPLACED.
    // Kind fills composited over the canvas until the calm pass, and the tidy-up
    // that would undo the whole change is "these are both the ground, make one
    // `var()` the other". They are two grounds: the canvas is what shows through
    // the gaps BETWEEN tiles, this is what shows through a tile's own alpha.
    expect(dark.get('--tm-kind-base')).not.toContain('var(');
    expect(dark.get('--tm-kind-base')).not.toBe(dark.get('--surface-chart'));

    // The two greys, pinned as literals because the arithmetic that chose them
    // is prose in tokens.css and nothing in this suite computes a ΔE. Recorded
    // there, all CIE76 [verified: run 2026-08-23, suite-style pass — the warm
    // mirror holds L* and a* and negates b*, which preserves intra-family
    // distances up to hex quantisation]: the pair is ΔE 19.80 apart at full
    // share (was 19.90 cool) and 24.13 at the partial alpha (was 24.19), and
    // the unclassified grey is ΔE 12.23 from the ground it composites over, so
    // an all-unclassified region does not vanish into its own base.
    //
    // ⚠️ THE PAIR WALKED OUT (10.59 -> 19.90) AND A DIFFERENT PAIR WALKED IN.
    // See the hatch-edge note below, which is the one that got tighter.
    //
    // ⚠️⚠️ THE PAIR WALKED IN, 15.50 -> 10.59, AND THAT IS RECORDED RATHER THAN
    // ROUNDED OFF. The style-reference pass's ruling 15 lifted this grey because
    // at the old value and the old 0.25 alpha floor an unclassified tile
    // composited to `#2F323C` — THE DARKEST FILL ON THE MAP, darker than every
    // fold: the class that means "I could not tell" drawn as a hole. What makes
    // 10.59 survivable is structural rather than chromatic: since the fold's
    // composite was turned round, a fold that HAS a branch is tinted from its
    // parent and never touches `--tm-smaller`, so the two greys can only meet on
    // the SCAN root's own tail and on the rail's fold dot — which sits on a
    // panel, not on the canvas.
    //
    // ⚠️ A second near-collision closed here that nobody was aiming at: the old
    // `#4A4E59` was ΔE 0.81 from `--tm-hatch-edge` `#4A4D57` — two independent
    // decisions one part in a hundred apart, in two families that meet on the
    // same canvas. That pass moved it to 5.59 away.
    //
    // ⚠️⚠️ AND THE 2026-08-18 RULING WALKED IT BACK IN, 5.59 -> 4.17, WHICH WAS
    // THE TIGHTEST PAIR THIS TOKEN EVER HAD AND IS RECORDED RATHER THAN
    // ROUNDED OFF. `--tm-kind-other` darkened with the rest of the Kind palette
    // and `--tm-hatch-edge` `#4A4D57` did not move — the hatch is blocked space
    // and deliberately outside the fill family. What kept 4.17 survivable is
    // that the two are never the same KIND of object: the hatch edge is a 1px
    // DASHED RIM around the one tile that means "not surveyed", drawn in both
    // modes, while `--tm-kind-other` is a solid fill that exists only in Kind
    // mode. A rim and a field at one ΔE 4 apart is a different question from two
    // fields.
    //
    // ⚠️ THE SUITE-STYLE PASS WIDENED IT BACK OUT, 4.17 -> 7.05, AND NOT BY
    // ACCIDENT [verified: run 2026-08-23]. The warm mirror alone would have
    // held the gap at ~4.1; `--tm-hatch-edge` took a deliberate +3 L* on top of
    // its mirror because the warm canvas rose and the edge's 2.27:1
    // findability floor could not be met at the pure mirror — and the smallest
    // lift that restores the floor is also what discharges the standing "no
    // margin left" warning above. The re-measure-if-restyled instruction
    // stands; the margin is just no longer zero.
    expect(dark.get('--tm-kind-other')).toBe('#494339');
    // ⚠️⚠️ THE FOLD GREY MOVED, `#2A2C33` -> `#71737B`, AND THIS IS THE ONLY
    // PLACE IT IS PINNED NOW. It used to be in §5b's spec table as well; it was
    // taken out of that table because it is no longer the spec's value. The
    // design review's rule is NO TILE FILL MAY BE DARKER THAN THE CANVAS EXCEPT
    // BLOCKED SPACE, and `#2A2C33` was 1.37:1 against `--tm-canvas` — so the one
    // object on the map that means "there is more here, ask me" was drawn as a
    // HOLE. The suite-style pass mirrored it warm, `#71737B` -> `#78726B` (L*
    // held at 48.4), and the warm canvas rose beneath it: 4.05:1 became 3.65:1
    // [verified: run 2026-08-23]. Still comfortably a fill, not a hole — and
    // its Y 0.17089 sits 0.0025 under the 0.1734 worst-fill-luminance pin set
    // by the rose leaf, which is why it cannot be lifted further (the chain is
    // recorded at the token).
    //
    // ⚠️ AND THE PAIR SWAPPED ENDS, WHICH IS THE PART THAT LOOKS LIKE A BUG. The
    // fold grey is now the LIGHTER of the two greys; it was the darker for the
    // whole of the branch's history. The gap is what the two-greys rule protects
    // and the gap is carried (15.28 -> 15.50); which one is on top is not part of
    // the claim, and the calm pass's own finding — that the fold is the
    // prominent object and "other" is an absence — argues for this order.
    expect(dark.get('--tm-smaller')).toBe('#78726b');
  });

  it('the unclassified grey has a contrast pair, and base.css is what spends it', () => {
    // ⚠️ THE CLAUSE EXISTS BECAUSE THE TOKEN LOOKS REDUNDANT. Kind's class hues
    // are deliberately NOT raised under `prefers-contrast: more` — a fill's
    // colour is its class and its alpha is the byte share, and both are data —
    // so a third `--tm-*-contrast` token reads at a glance like the exact
    // retuning the group refuses. It is not: "other" is the ABSENCE of a class,
    // its colour carries nothing, and without the raise the mode's two greys
    // land ΔE 3.12 apart in the one mode whose entire job is telling things
    // apart. Deleting it re-opens that, and only with the preference on, where
    // no test and no QA pass has ever looked.
    // ⚠️ The lift is re-derived, not carried over: `#494339 -> #756e63` is
    // +18.05 L* with a* and b* held, and the raised pair tracks the resting
    // pair again — 19.68 raised against 19.80 at rest, within 0.12
    // [verified: run 2026-08-23, suite-style pass].
    //
    // ⚠️⚠️ AND THE RE-DERIVATION CORRECTED A STALE TOKEN THE SUITE HAD BEEN
    // GREEN ON. The previous raised value `#838794` was +18.09 L* from
    // `#565A66` — a resting value the 2026-08-18 ruling RETIRED when it
    // darkened `--tm-kind-other` to `#3F444F`. The raised half never moved
    // with it, leaving the shipped lift at +27.59 L* against a stated recipe
    // of +18.0, and this test narrated the retired derivation and stayed
    // green (gotcha 17: the assertion pinned the hex, not the recipe). Found
    // by the suite-style spike re-measuring the recipe against the shipped
    // pair. Cost of the correction, stated: the raised grey falls 5.34 ->
    // 3.44:1 on the canvas — still nearly double its resting value's 1.77,
    // which is the job.
    expect(dark.get('--tm-kind-other-contrast')).toBe('#756e63');

    // The re-point lives in base.css, per the rule that block states in capitals
    // — "not one value in this block is written here". A raise declared in
    // tokens.css and never spent is a value that looks decided and does nothing.
    const contrastRoots = (rulesBySheet.get('base.css') ?? []).filter(
      (rule) => rule.selector === ':root' && rule.within.some((w) => w.includes('prefers-contrast')),
    );
    expect(contrastRoots.length, 'base.css declares no prefers-contrast :root').toBe(1);
    expect(declaration(contrastRoots[0]!, '--tm-kind-other')).toBe('var(--tm-kind-other-contrast)');
    // Its two neighbours, so a rewrite of that block cannot drop one of the
    // three and leave a suite that still passes.
    expect(declaration(contrastRoots[0]!, '--tm-smaller')).toBe('var(--tm-smaller-contrast)');
    expect(declaration(contrastRoots[0]!, '--tm-hatch-edge')).toBe('var(--tm-hatch-edge-contrast)');

    // ⚠️ AND THE OTHER TWO RAISED VALUES ARE PINNED TOO, BECAUSE ONE OF THE
    // THREE WENT STALE WHILE ONLY IT WAS PINNED. `#838794` sat at +27.59 L*
    // against a stated recipe of +18.0 for a whole ruling cycle — its resting
    // half moved and the raised half didn't — and the suite was green because
    // only the kind-other member had a value pin. All three are +18.0 L* from
    // their resting values now (a* and b* held), and all three are pinned, so
    // the next resting-value move turns ALL the raised halves red at once
    // instead of the one somebody remembered [verified: run 2026-08-23,
    // suite-style pass].
    expect(dark.get('--tm-smaller-contrast')).toBe('#a7a099');
    expect(dark.get('--tm-hatch-edge-contrast')).toBe('#877f76');

    // ⚠️ AND THE GROUND IS DELIBERATELY ABSENT FROM IT. Raising `--tm-kind-base`
    // would move every class at once for a remedy exactly one of them needs, and
    // it would change what a 0%-share tile means. If it ever is raised, that is a
    // decision with an argument, not a line added to a list.
    expect(declaration(contrastRoots[0]!, '--tm-kind-base')).toBeUndefined();
  });

  it('a hoisted run is a spacing claim and nothing else', () => {
    // ⚠️ THIS RULE LANDED AHEAD OF ITS MARKUP, which is the pattern components.css's
    // header describes for its two `display: none` rules. It is inert until
    // `views/breadcrumb.ts` writes the class — an adjacent-sibling selector whose
    // left side matches nothing selects nothing — so the assertion is about what
    // it will do when the markup arrives.
    const run = ruleFor('.crumbs__item--hoisted + .crumbs__item');
    expect(run, 'the hoisted-run rule is gone — delete this clause or restore it').toBeDefined();

    // A run says "these two names are ONE step of the map". Two crumbs are
    // separated by TWO `--space-1` gaps — the list's, between the items, and the
    // item's own, between its `::before` chevron and its crumb — so the
    // tightening is "one gap, not two": zero the item's, claw back the list's.
    expect(declaration(run!, 'gap')).toBe('0');
    expect(declaration(run!, 'margin-inline-start')).toBe('calc(-1 * var(--space-1))');
    // ⚠️ THE LOGICAL PROPERTY, NOT `margin-left`. The trail is a reading order —
    // it runs from the volume down to where you are — so the gap it cancels is
    // the one at the START of the line, not the one on the left of the screen.
    // The sheet already makes this distinction at `.volume-row__meta`.
    expect(declaration(run!, 'margin-left'), 'use the logical property').toBeUndefined();

    // ⚠️ THE CLAUSE THAT MATTERS, AND IT IS THE ONE ABOUT WHAT THE RULE MUST NOT
    // DO. Every crumb in a run is still a place the user can click to, so a run
    // must not be dimmed, lightened or re-lettered — that would say these names
    // matter less, and the whole point is that they are a path the map walked on
    // the user's behalf, not a path the user should stop being able to walk.
    for (const prop of ['color', 'opacity', 'font-size', 'font-weight', 'display']) {
      expect(declaration(run!, prop), `a run must not restate ${prop}`).toBeUndefined();
    }
    // The negative margin is derived from the token it cancels rather than being
    // a second number, so the two cannot drift and the tightening stays exact.
    expect(declaration(run!, 'margin-inline-start')).toContain('var(--space-1)');
  });
});

/* ========================================================================
   7 · NON-VACUITY — the parser must fail loudly, not quietly
   ===================================================================== */

describe('the parser found what it was pointed at', () => {
  // Every assertion above is of the form "this list of offenders is empty", and
  // an empty list is exactly what a parser returns when it has stopped matching.
  // These floors are deliberately well under the real counts: they are a smoke
  // alarm for a parse that collapsed, not a running inventory that has to be
  // edited every time a rule is added.

  it('parsed a plausible number of rules out of each sheet', () => {
    expect((rulesBySheet.get('components.css') ?? []).length).toBeGreaterThan(70);
    expect((rulesBySheet.get('base.css') ?? []).length).toBeGreaterThan(30);
  });

  it('parsed declarations, not just braces', () => {
    const declarations = allRules.reduce((n, { rule }) => n + rule.declarations.length, 0);
    expect(declarations).toBeGreaterThan(400);
    // A value that ran over several lines with nested parens, and a value
    // carrying a quoted URI — if either had been split on the wrong separator
    // these would be malformed. The gradient is the more interesting of the two:
    // it contains commas, a `calc()` and two stops at the same expression.
    const scanning = (rulesBySheet.get('components.css') ?? []).find(
      (r) => r.selector === ".volume-row[data-state='scanning'] .volume-row__bar",
    );
    expect(scanning, 'the scanning row lost its rule').toBeDefined();
    expect(declaration(scanning!, 'background')).toMatch(/^linear-gradient\([\s\S]*\)$/);
    expect(declaration(scanning!, 'background')).toContain('calc(var(--progress, 0) * 100%)');
    const select = (rulesBySheet.get('base.css') ?? []).find((r) => r.selector === 'select');
    expect(declaration(select!, 'background-image')).toMatch(/^url\("data:image\/svg\+xml,.*"\)$/);
  });

  it('found the positioned elements, the z-indexes and the tokens it audits', () => {
    // ⚠️ THE z-index FLOOR WENT 4 → 3 AT THE CUT, AND IT IS A COUNT OF WHAT THE
    // SHEET HAS RATHER THAN A TARGET. The sunburst's `.chart-well__backdrop`
    // (`--z-behind`) and `.chart-well__hub` (`--z-chart-mark`) were two of the
    // five; both rules went with the view that appended their elements. Lower it
    // again if a rule legitimately goes; never raise it to make a red go away.
    expect(positioned.length).toBeGreaterThanOrEqual(4);
    expect(zIndexDeclarations.length).toBeGreaterThanOrEqual(3);
    expect(zTokens.length).toBeGreaterThan(6);
    expect(tokenDeclarations.length).toBeGreaterThan(100);
  });

  it('reads rules nested inside @media', () => {
    // Both sheets hold real rules inside at-rules — the responsive block and the
    // two preference queries — and a parser that treated `@media` as one opaque
    // block would silently stop auditing them. That would matter: the
    // `prefers-contrast` block is where a colour literal is most tempting.
    const nested = allRules.filter(({ rule }) => rule.within.length > 0);
    expect(nested.length).toBeGreaterThan(3);
    expect(nested.every(({ rule }) => rule.within[0]?.startsWith('@media'))).toBe(true);
    // And specifically that the contrast block was reached, since assertion 3
    // leans on it.
    const contrast = nested.filter(({ rule }) =>
      rule.within.some((w) => w.includes('prefers-contrast')),
    );
    expect(contrast.length).toBeGreaterThan(0);
  });

  it('the fonts sheet declares exactly the four vendored faces, and the whole cascade loads nothing over a wire', () => {
    // ⚠️ THIS CLAUSE HAS NOW BEEN INVERTED TWICE, AND IT IS STILL THE SAME
    // TEST. It began by asserting three families and four same-origin woff2
    // sources; the treemap revision emptied it (two system faces, nothing
    // declared); the suite-style pass (2026-08-23, decision D1 in
    // `docs/briefs/suite-style-context.md`) brought the faces back and this
    // clause returned to its original shape. The thing being defended never
    // changed through either inversion: this app has no network dependency of
    // any kind, and a font must not become the first one. fonts.css's header
    // carries the recorded answer to the tombstone it replaced.
    const fonts = stripComments(read('fonts.css'));
    const faces = fonts.match(/@font-face/g) ?? [];
    expect(faces.length, 'fonts.css declares the four faces (Fredoka, Geist, Space Mono 400/700)').toBe(4);
    const srcs = [...fonts.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]);
    expect(srcs.length, 'every @font-face carries exactly one src url').toBe(4);
    for (const src of srcs) {
      expect(src, `${src} is not a relative same-origin woff2`).toMatch(
        /^\.\.\/assets\/fonts\/[\w-]+\.woff2$/,
      );
    }

    // The stronger half, unchanged by both inversions: no sheet may reach off
    // the machine for anything, and a font FILE may be referenced only by the
    // file named after fonts — a `@font-face` or a woff2 path in any other
    // sheet would be the same failure by a different route, arriving in
    // whichever file somebody happened to be editing.
    for (const sheet of ['fonts.css', 'tokens.css', 'base.css', 'components.css', 'index.css']) {
      const text = stripComments(read(sheet));
      expect(text, `${sheet} fetches something remote`).not.toMatch(/url\(\s*['"]?(https?:)?\/\//);
    }
    for (const sheet of ['tokens.css', 'base.css', 'components.css', 'index.css']) {
      const text = stripComments(read(sheet));
      expect(text, `${sheet} declares an @font-face`).not.toContain('@font-face');
      expect(text, `${sheet} references a font file`).not.toMatch(/\.(woff2?|ttf|otf|eot)\b/);
    }
  });

  it('the cascade entry imports the four layers in the order it argues for', () => {
    // The order is a cascade decision, not a filing decision: fonts must be
    // registered before tokens names the families, and components must come
    // last so a component's hover beats an element default. A reordering here
    // changes the rendering, so it is pinned.
    const entry = stripComments(read('index.css'));
    const imports = [...entry.matchAll(/@import\s+'\.\/([\w.]+)'/g)].map((m) => m[1]);
    expect(imports).toEqual(['fonts.css', 'tokens.css', 'base.css', 'components.css']);
  });
});

/* ========================================================================
   5f · EVERY HEADING THE APP RENDERS HAS A RULE THAT SIZES IT
   ===================================================================== */

/**
 * ⚠️⚠️ base.css RESETS HEADING `margin` AND NOT `font-size`, SO A HEADING WITH NO
 * RULE MATCHING IT IS SIZED BY CHROMIUM — `<h2>` at `1.5em`, `<h3>` at `1.17em`,
 * `<h5>` at `0.83em`. Five elements shipped that way. Decision 3 of the
 * style-reference pass is "all nine steps, everywhere" and its rule is *if a size
 * is not in this table it does not exist in the app*, so none of 20.25 / 15.795 /
 * 11.205px was ever allowed to exist.
 *
 * ⚠️ AND THE REASON THIS IS A SWEEP RATHER THAN FIVE ASSERTIONS: `em` on a UA
 * default is a MULTIPLIER of the inherited size, so all five MOVED when the pass
 * took the document default 13 -> 13.5, with nothing in any diff — because there
 * was no rule to appear in one. This repo has twice recorded "a value changed
 * under a rule that did not change"; this is the version with **no rule at all**,
 * and only a sweep can see it.
 */
describe('every heading the app renders is sized by a rule, not by the user agent', () => {
  /** Every `.class` / `#id` in the cascade that appears in a rule declaring a font-size. */
  const sized = ((): Set<string> => {
    const out = new Set<string>();
    for (const sheet of SHEETS) {
      for (const rule of rulesBySheet.get(sheet) ?? []) {
        if (declaration(rule, 'font-size') === undefined) continue;
        for (const simple of rule.selector.split(/,|\s+|>|\+|~/)) {
          for (const token of simple.match(/[.#][A-Za-z0-9_-]+/g) ?? []) out.add(token);
        }
      }
    }
    return out;
  })();

  /**
   * Every heading element the app builds, with the classes and id it is given.
   *
   * ⚠️ RESOLVED BY VARIABLE NAME AND NOT BY PROXIMITY TO THE `createElement`
   * CALL. A window of N characters after the call reports a NEIGHBOUR's class
   * whenever the call site carries a long comment — which is how the first draft
   * of this sweep reported an `<h2>` in `views/preview.ts` that does not exist.
   * **An instrument that invents a row is the same defect as one that misses a
   * row, and it fails in the reassuring direction.**
   */
  const headings = ((): { where: string; classes: string[]; id: string }[] => {
    const found: { where: string; classes: string[]; id: string }[] = [];
    const viewDir = path.join(HERE, '..', 'src', 'renderer', 'views');
    for (const file of readdirSync(viewDir).filter((f) => f.endsWith('.ts'))) {
      const text = readFileSync(path.join(viewDir, file), 'utf8');
      const re = /(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*document\.createElement\('(h[1-6])'\)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        const esc = m[1]!.replace(/\$/g, '\\$');
        const cls = new RegExp(`\\b${esc}\\.className\\s*=\\s*'([^']*)'`).exec(text)?.[1] ?? '';
        const added = [...text.matchAll(new RegExp(`\\b${esc}\\.classList\\.add\\(([^)]*)\\)`, 'g'))]
          .flatMap((a) => [...a[1]!.matchAll(/'([^']+)'/g)].map((c) => c[1] as string));
        found.push({
          where: `${file} <${m[2]}>`,
          classes: [...cls.split(/\s+/).filter(Boolean), ...added],
          id: new RegExp(`\\b${esc}\\.id\\s*=\\s*'([^']*)'`).exec(text)?.[1] ?? '',
        });
      }
    }
    const html = readFileSync(path.join(HERE, '..', 'src', 'renderer', 'index.html'), 'utf8');
    for (const m of html.matchAll(/<(h[1-6])\b([^>]*)>/g)) {
      found.push({
        where: `index.html <${m[1]}>`,
        classes: (/class="([^"]*)"/.exec(m[2] as string)?.[1] ?? '').split(/\s+/).filter(Boolean),
        id: /id="([^"]*)"/.exec(m[2] as string)?.[1] ?? '',
      });
    }
    return found;
  })();

  it('is looking at the headings it claims to be looking at', () => {
    // A sweep that found nothing would pass silently, which is the failure this
    // whole family of tests exists to refuse.
    expect(
      headings.length,
      'the heading scan found nothing — the parser has drifted',
    ).toBeGreaterThanOrEqual(10);
  });

  it('leaves no heading to the user agent', () => {
    // ⚠️ ONE EXCLUSION, AND WHAT COVERS IT IS NAMED. `#result-heading` wears
    // `.sr-only`, which base.css clips to a 1px box with `clip-path: inset(50%)`.
    // It is out of the visual layer entirely, so a font-size on it decides
    // nothing a user can see — that rule is the cover, and if it ever stops
    // clipping, this exclusion stops being one.
    const unsized = headings
      .filter((h) => !h.classes.includes('sr-only'))
      .filter(
        (h) =>
          ![...h.classes.map((c) => `.${c}`), ...(h.id ? [`#${h.id}`] : [])].some((selector) =>
            sized.has(selector),
          ),
      )
      .map((h) => `${h.where} ${h.classes.map((c) => `.${c}`).join('') || '(no class)'}`)
      .sort();
    expect(unsized).toEqual([]);
  });
});

/* ========================================================================
   EVERY FONT-SIZE IN THE CASCADE IS A STEP ON THE NINE-STEP RAMP

   The second of the `Build fixes.dc.html` review's two closing gate assertions.
   The CANVAS half of the same rule lives in `renderer-treemap.test.ts` ('every
   type size the canvas draws is a step on the ramp'), which sweeps the
   `LABEL_*_PX` constants the tile labels are drawn at — AND THE SPLIT IS NAMED
   IN BOTH PLACES ON PURPOSE. Gotcha 17: an exemption or a filter in a test is a
   claim that the excluded region is covered by something else, so each half says
   which file covers the other. Neither is the rule alone — the map's labels are
   painted into a canvas and never touch the cascade, so a `LABEL_*_PX` off the
   ramp is invisible to every assertion in THIS file.

   The heading sweep directly above answers "is this element sized by a rule at
   all"; this answers "is the size it was given one of the nine". An element can
   pass that one and fail this one, and the reverse.
   ===================================================================== */

describe('every font-size in the cascade is a step on the nine-step ramp', () => {
  /** The nine steps, by name, in ramp order. The names are the contract. */
  const TYPE_SCALE = [
    '--fs-caps',
    '--fs-xs',
    '--fs-sm',
    '--fs-base',
    '--fs-body',
    '--fs-body-lg',
    '--fs-lg',
    '--fs-xl',
    '--fs-3xl',
  ] as const;

  /**
   * The two values a `font-size` may take that are not a ramp step, each with
   * the reason it is not one.
   *
   * ⚠️ A TABLE RATHER THAN A REGEX HOLE, because an unexplained exclusion in a
   * sweep is a claim that the excluded region is covered somewhere else and the
   * claim has to be readable. Two rows, and they are different KINDS of thing:
   * one defers the decision, the other is a ratio ON a decision.
   */
  const NOT_A_STEP: Readonly<Record<string, string>> = {
    // Not a size at all — it hands the decision back to the element's parent,
    // which took a step. `.btn` resetting the user agent's button font is this.
    inherit: 'defers to the cascade; the ancestor that decides took a step',
  };
  // ┌─────────────────────────────────────────────────────────────────────────┐
  // │  ⚠️⚠️ THERE WAS A SECOND ROW AND THE VISUAL-TARGET PASS CLOSED IT, WHICH │
  // │  IS THE ONLY REASON THIS TABLE IS WORTH A COMMENT NOW. It read:          │
  // │                                                                        │
  // │    *"A RATIO, AND THE STYLE-REFERENCE PASS IS ITS RECEIPT. The 'GB' in   │
  // │    '738.7 GB' has to be smaller than the FIGURE, not smaller than 34px,  │
  // │    so the value is a fraction of its parent (`0.6em`). … the headline    │
  // │    HAS since moved, 30 -> 34, taking the unit 18 -> 20.4 with it and     │
  // │    needing no edit."*                                                    │
  // │                                                                        │
  // │  20.4px is what "needing no edit" actually delivered, and it is not a    │
  // │  step. `.inspector__unit` takes `--fs-lg` (18px) now — pin 17's own      │
  // │  number, and the same step the rail's NAME takes, ranked apart by weight │
  // │  and ink. The ratio's guarantee moved to an assertion comparing the two  │
  // │  steps by name; see "the unit is ranked below the figure" above.         │
  // │                                                                        │
  // │  ⚠️ ONE ROW LEFT, AND `inherit` IS NOT AN EXEMPTION IN THE SAME SENSE —  │
  // │  it is not a size at all. The sweep is now a closed rule.                │
  // └─────────────────────────────────────────────────────────────────────────┘

  /** The ramp as `tokens.css` declares it, name -> px. `rootPx` throws on a non-px. */
  const ramp = new Map(TYPE_SCALE.map((name) => [name, rootPx(name)] as const));

  /** Every `font-size` declared anywhere in the cascade, with where it was found. */
  const sizings = allRules.flatMap(({ sheet, rule }) =>
    rule.declarations
      .filter((d) => d.prop === 'font-size')
      .map((d) => ({ where: `${sheet} ${rule.selector}`, value: d.value })),
  );

  it('found the ramp and the declarations it claims to be checking', () => {
    // Nine steps, all present, all plain px — `rootPx` has already refused
    // anything else. The values are asserted so that a ramp silently retuned
    // into a `clamp()` or a `calc()` cannot make the membership test vacuous.
    expect([...ramp.values()]).toEqual([11, 11, 12, 13, 13.5, 15, 18, 19, 34]);

    // ⚠️ AND NO TENTH STEP HAS APPEARED WITHOUT JOINING THE LIST. Without this
    // the rule quietly weakens itself: re-adding `--fs-md: 14` to `tokens.css`
    // would make a 14px rule legal without anybody deciding that it should be.
    // The two retired 11px steps are why the list is by NAME and not by value —
    // `--fs-caps` and `--fs-xs` are two steps that happen to share a number.
    const declared = tokenRules
      .filter((rule) => rule.selector === ':root')
      .flatMap((rule) => rule.declarations.map((d) => d.prop))
      .filter((prop) => prop.startsWith('--fs-'));
    expect([...new Set(declared)].sort()).toEqual([...TYPE_SCALE].sort());

    // A sweep that found nothing passes silently, which is the failure this
    // whole family of tests exists to refuse.
    expect(sizings.length, 'the font-size scan found nothing').toBeGreaterThanOrEqual(40);
  });

  it('sets no size the ramp does not name', () => {
    const allowed = new Set<string>([
      ...TYPE_SCALE.map((name) => `var(${name})`),
      ...Object.keys(NOT_A_STEP),
    ]);
    const offenders = sizings
      .filter(({ value }) => !allowed.has(value))
      .map(({ where, value }) => `${where} sets font-size: ${value}`)
      .sort();
    expect(offenders).toEqual([]);
  });

  it('spends both 11px steps, so the ramp is not carrying a dead name', () => {
    // ⚠️ THE ONE THING THE SWEEP ABOVE CANNOT SAY. `--fs-caps` and `--fs-xs` are
    // the same NUMBER and different ROLES (an uppercase micro-label that pairs
    // with `--tracking-caps`, against mixed-case meta), so a rule reaching for
    // the wrong one is legal, invisible, and exactly how two steps collapse back
    // into one. `tokens.css` says so at the ramp: the pairing is mechanical.
    // A dead step is Gotcha 12's shape — and the top of this ramp WAS dead
    // before the style-reference pass, at zero references.
    const used = new Set(sizings.map(({ value }) => value));
    for (const name of TYPE_SCALE) {
      expect(used, `${name} is declared and never spent`).toContain(`var(${name})`);
    }
  });
});

/* ========================================================================
   THE CHROME'S CONTROL CONTAINERS, AND THE MAP'S LEFT EDGE

   Four rules from one launch pass (2026-08-18). Three of them are about a
   boundary a reader could not see, and the fourth is about two edges that were
   8px apart; all four were found by measuring the running app rather than by
   reading the sheet, which is why each assertion below pins the MECHANISM the
   measurement identified rather than the pixel it reported.
   ===================================================================== */

describe('the toolbar"s control containers', () => {
  const ruleFor = (selector: string): Rule | undefined =>
    (rulesBySheet.get('components.css') ?? []).find((r) => r.selector === selector);

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THE BAR HAS THREE CONTROL CONTAINERS AND ONE OF THEM DREW NO EDGE.   │
   * │                                                                          │
   * │  Measured in the running app: `.toolbar__modes` was `--surface-2` with    │
   * │  `border-width: 0px` on a `--surface-chrome` titlebar — 1.157:1, LOWER    │
   * │  than `--line` itself (1.302:1), the most recessive border token there    │
   * │  is. The inactive segment is `background: transparent`, so "Kind" read as │
   * │  bare toolbar text with no container round it.                           │
   * │                                                                          │
   * │  ⚠️⚠️ THE EDGE IS WHAT FIXED IT, AND THE VISUAL-TARGET PASS SPENT THE FILL │
   * │  ONCE THAT WAS MEASURED. Pins 3 and 4 take the resting fill off the depth │
   * │  control and the filter, and the number above is why that is safe: a      │
   * │  plate at 1.157:1 is quieter than `--line`, so it was never the thing     │
   * │  drawing the container. What the two passes agree on — and what this      │
   * │  assertion now pins — is THE HAIRLINE AND THE RADIUS ON ALL THREE.        │
   * │                                                                          │
   * │  ⚠️ `.toolbar__modes` KEEPS ITS FILL AND THAT IS NOT AN INCONSISTENCY. It │
   * │  is a TRACK: it holds a flush `--accent` segment that has to be flush     │
   * │  AGAINST something, and a ground is what makes the active chip read as    │
   * │  sunk into a track rather than as a coloured word on chrome. The depth    │
   * │  pill and the filter hold no chip. So the fill is asserted PER CONTAINER  │
   * │  rather than swept, and the two answers are written down with the reason. │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('gives every grouping container the hairline and the shape', () => {
    for (const selector of ['.toolbar__modes', '.toolbar__depth']) {
      const rule = ruleFor(selector);
      expect(rule, `${selector} is missing`).toBeDefined();

      // ⚠️ THE HAIRLINE IS THE HALF THAT WAS MISSING, and it is asserted as the
      // TOKEN rather than as a width: a 1px border in some other colour would
      // satisfy a width check and would be a second source of truth for an edge
      // the two native controls already resolve through `--line`.
      expect(declaration(rule!, 'border'), `${selector} draws no edge`).toBe(
        '1px solid var(--line)',
      );
      expect(declaration(rule!, 'border-radius'), `${selector} lost its shape`).toBe(
        'var(--radius-control)',
      );
    }
  });

  it('fills the track and nothing else, so the accent chip has a ground', () => {
    expect(declaration(ruleFor('.toolbar__modes')!, 'background'), 'the track lost its ground').toBe(
      'var(--surface-2)',
    );
    // Visual-target pins 3 and 4. `transparent` rather than a deleted
    // declaration in both cases, so the hover transition still has a `from`.
    expect(declaration(ruleFor('.toolbar__depth')!, 'background'), 'the depth pill is filled').toBe(
      'transparent',
    );
    expect(
      declaration(ruleFor('.toolbar__input')!, 'background-color'),
      'the filter is filled',
    ).toBe('transparent');
    // ⚠️ AND THE FILTER STATES NO BORDER OF ITS OWN. base.css already gives
    // every `input[type='text']` `1px solid var(--line)`; restating it here
    // would be the second source of truth Gotcha 12 records, on the one edge
    // this rule now depends on.
    expect(declaration(ruleFor('.toolbar__input')!, 'border')).toBeUndefined();
  });

  /**
   * ⚠️ THE BORDER IS PAID FOR OUT OF THE PADDING, AND THIS IS THE ARITHMETIC.
   * `box-sizing: border-box` (base.css) makes `.toolbar__modes` 1 + 26 + 1 =
   * 28px = `--control-h-sm`, which is exactly what it was as 1 + 26 + 1 with a
   * 1px pad and no border. Restore the pad WITHOUT dropping the border and the
   * control becomes 30px — 2px taller than the select and the filter beside it,
   * which is the kind of misalignment that reads as a font problem.
   * `[verified: launching 2026-08-18 — all three measured h=28 at y=7.5]`
   */
  it('keeps the segmented control exactly one control-height tall', () => {
    const modes = ruleFor('.toolbar__modes');
    expect(modes, '.toolbar__modes is missing').toBeDefined();
    expect(declaration(modes!, 'padding'), 'the pad is back and the group is now 30px').toBe('0');

    // The seam between the two segments is the term that survives, and it is
    // what makes two buttons read as one object.
    expect(declaration(modes!, 'gap')).toBe('1px');

    const segment = ruleFor('.toolbar__mode');
    expect(segment, '.toolbar__mode is missing').toBeDefined();
    expect(
      declaration(segment!, 'height'),
      'the segment height moved, so the 28px arithmetic no longer holds',
    ).toBe('calc(var(--control-h-sm) - 2px)');
  });

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ THIS TEST REPLACES ONE CALLED "undresses the depth select without    │
   * │  taking its chevron", AND ITS LESSON IS KEPT BECAUSE IT IS ABOUT CSS       │
   * │  RATHER THAN ABOUT THE CONTROL THAT IS GONE.                              │
   * │                                                                          │
   * │  IT READ: "base.css paints this same element's chevron as a               │
   * │  `background-image` data URI. The `background` SHORTHAND would reset that │
   * │  image to `none`, and the control would lose its arrow while every colour │
   * │  assertion in this file went on passing — the chevron is not a colour, so │
   * │  nothing here would have noticed." There is no select and no chevron now, │
   * │  so the trap has nothing to spring on; the general form — a shorthand     │
   * │  silently resetting a longhand nothing in this file measures — is worth   │
   * │  more than the instance and is recorded here rather than deleted.         │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('draws the Detail stepper as a trough, at the same height as its neighbours', () => {
    const trough = ruleFor('.toolbar__depth');
    expect(trough, '.toolbar__depth is missing').toBeDefined();

    // The same 28px tier as the segmented control and the filter beside it. A
    // control 2px off its neighbours reads as a font problem, not as a spacing
    // one, which is why it is asserted as the token rather than as a number.
    expect(declaration(trough!, 'height')).toBe('var(--control-h-sm)');
    // The seam and the wall: 1px between the cells, 2px around them. Together
    // these are what make three elements read as one object rather than as two
    // buttons with a box drawn round them.
    expect(declaration(trough!, 'gap')).toBe('1px');
    expect(declaration(trough!, 'padding')).toBe('2px');
    expect(declaration(trough!, 'border')).toBe('1px solid var(--line)');
    expect(declaration(trough!, 'border-radius')).toBe('var(--radius-control)');

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ TRANSPARENT, AND THIS IS A NEGATIVE THAT PROTECTS A MEASUREMENT. │
    // │  BooksyBear's `.zoom` — the control this was ported from — fills its   │
    // │  trough with `--surface-2`, and taking that fill with the rest of the  │
    // │  recipe would REOPEN VISUAL-TARGET PIN 3, which removed exactly this   │
    // │  fill from exactly this element because `--surface-2` on               │
    // │  `--surface-chrome` measures 1.157:1 — BELOW `--line` at 1.302:1, the  │
    // │  app's most recessive border token. The port is the geometry; the fill │
    // │  is the local answer and it wins.                                      │
    // └───────────────────────────────────────────────────────────────────────┘
    expect(declaration(trough!, 'background')).toBe('transparent');
    expect(declaration(trough!, 'background-color')).toBeUndefined();

    // ⚠️ AND NO CONTAINER `:hover`. The pill lit up whole when it WAS one hit
    // target — a select with a label glued to it. It is now two buttons around a
    // dead glyph, so a container hover would promise the middle third does
    // something. The ends carry `.icon-btn`'s own hover.
    expect(
      ruleFor('.toolbar__depth:hover'),
      'the whole trough lights up, promising the read-out is pressable',
    ).toBeUndefined();
  });

  it('sizes the stepper"s cells from the trough rather than from a literal', () => {
    // ⚠️ THE SPECIFICITY IS DOING REAL WORK AND THE SELECTOR IS THE ASSERTION.
    // `.icon-btn` is `--control-h` (34px) — taller than this 28px trough, so it
    // would burst its own border. Two classes beat one, so a bare
    // `.toolbar__depth-btn` would LOSE to `.icon-btn` no matter what it said.
    const btn = ruleFor('.toolbar__depth .toolbar__depth-btn');
    expect(btn, 'the stepper"s buttons are not overriding .icon-btn"s 34px box').toBeDefined();
    expect(declaration(btn!, 'height')).toBe('100%');
    // Derived from the trough's own height and wall, so the three numbers cannot
    // drift apart.
    expect(declaration(btn!, 'width')).toBe('calc(var(--control-h-sm) - 4px)');
    // A cell inside a well, not a control standing on the bar.
    expect(declaration(btn!, 'border-radius')).toBe('var(--radius-sm)');

    const level = ruleFor('.toolbar__depth-level');
    expect(level, '.toolbar__depth-level is missing').toBeDefined();
    expect(declaration(level!, 'width')).toBe('calc(var(--control-h-sm) - 4px)');
  });

  it('never tints anything inside the stepper, which is its whole differentiation', () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ AN ACCENT CELL MEANS "THIS ONE OF N IS CHOSEN" EVERYWHERE ELSE   │
    // │  IN THIS WINDOW, AND `.toolbar__modes` — WHICH DOES MEAN THAT — SITS   │
    // │  ONE ELEMENT AWAY WEARING IT. The stepper has no chosen cell to mark,  │
    // │  so lighting one would say the one thing this control does not mean,   │
    // │  one gap from a control that does. BooksyBear's `.zoom` carries the    │
    // │  identical argument against the identical neighbour, and this is the   │
    // │  half of the port that is easiest to lose to a later "make it match"   │
    // │  change.                                                              │
    // │                                                                      │
    // │  ⚠️ IT IS ALSO THE ACCENT'S FORBIDDEN FOURTH JOB (`docs/design.md`):   │
    // │  the glyph is identical at all five stops, so it marks NOTHING, and    │
    // │  brass on a mark that means nothing is decoration.                     │
    // └───────────────────────────────────────────────────────────────────────┘
    const stepperRules = allRules
      .filter(({ rule }) => /^\.toolbar__depth/.test(rule.selector))
      .filter(({ rule }) =>
        ['color', 'background', 'background-color', 'border-color', 'fill', 'stroke'].some((prop) =>
          /--accent|--selection/.test(declaration(rule, prop) ?? ''),
        ),
      )
      .map(({ rule }) => rule.selector);
    expect(stepperRules, 'the stepper is tinted — it marks a choice it does not have').toEqual([]);

    // The read-out's own ink, stated positively so the rule above cannot pass by
    // the element having no colour at all.
    const level = ruleFor('.toolbar__depth-level');
    // ⚠️ `--text-dim`, NOT the `--text-muted` the deleted `.toolbar__label` wore.
    // That token is reserved for "a label beside a value" and measures 4.15:1,
    // under AA — acceptable on furniture next to the thing you actually read.
    // There is no value beside this glyph; it is the only mark the control has.
    expect(declaration(level!, 'color')).toBe('var(--text-dim)');
  });
});

describe('the trail and the map share a left edge', () => {
  const ruleFor = (selector: string): Rule | undefined =>
    (rulesBySheet.get('components.css') ?? []).find((r) => r.selector === selector);

  /**
   * ┌───────────────────────────────────────────────────────────────────────────┐
   * │  ⚠️⚠️ ASSERTED AS THE TOKEN, NOT AS 8px, AND THAT IS THE ENTIRE ASSERTION. │
   * │                                                                          │
   * │  `.crumb-row` and `.chart-well` are the `crumbrow` and `well` areas of a  │
   * │  SINGLE-COLUMN grid, so they share a left edge exactly; the map's own     │
   * │  inset is `.tm-well`'s `margin: var(--tm-well-pad)`. The row was at       │
   * │  `--space-4`, so the trail sat 8px right of the tiles it names.          │
   * │                                                                          │
   * │  `--space-2` resolves to the same 8px TODAY. A rule spelled that way is a │
   * │  second source of truth that goes out of alignment silently the day the   │
   * │  well's inset moves — Gotcha 12's shape exactly, and no test that         │
   * │  compared computed pixels would catch it, because both would still be 8.  │
   * │  So the assertion is on the REFERENCE.                                    │
   * └───────────────────────────────────────────────────────────────────────────┘
   */
  it('insets the crumb row by the map"s own token rather than by a matching number', () => {
    const row = ruleFor('.crumb-row');
    expect(row, '.crumb-row is missing').toBeDefined();

    const padding = declaration(row!, 'padding');
    expect(padding, '.crumb-row lost its padding').toBeDefined();
    expect(
      varRefs(padding!),
      'the crumb row no longer reads --tm-well-pad, so the two edges can drift',
    ).toContain('--tm-well-pad');

    // ⚠️ THE NEGATIVE: the value it used to hold, and the one a spacing sweep
    // would most plausibly put back.
    expect(padding, 'the crumb row is back on the spacing scale').not.toContain('--space-4');

    // And the thing it is aligning TO has not moved. `--tm-well-pad` is
    // load-bearing for the hit test (it is the space the 8px hover offset was
    // resolved in); this rule only reads it.
    const well = ruleFor('.tm-well');
    expect(well, '.tm-well is missing').toBeDefined();
    expect(
      declaration(well!, 'margin'),
      'the map"s inset changed shape — re-check what the crumb row is aligning to',
    ).toBe('var(--tm-well-pad)');
  });
});

describe('the docked band"s severity', () => {
  const ruleFor = (selector: string): Rule | undefined =>
    (rulesBySheet.get('components.css') ?? []).find((r) => r.selector === selector);

  /**
   * ⚠️ SCOPED TO `.status-banner`, AND THE SCOPE IS THE ASSERTION. The three
   * floating keys keep `.banner`'s 3px leading edge; the band lost its when
   * `.status-banner > .banner` reset `border`. An unscoped `.banner__dot` would
   * put a dot AND a bar on every floating card — two marks for one condition.
   *
   * ⚠️ AND IT IS `--warn` RATHER THAN A NEW HUE. `--caution #E0B355` was DECLINED
   * (styleref ruling 26) at ΔE 6.98 from this token, so re-introducing it here
   * under another name is the second-source-of-truth that decline exists to stop.
   */
  it('marks the band with the same token its floating twin already uses', () => {
    const dot = ruleFor('.status-banner .banner__dot');
    expect(dot, 'the band"s caution dot is gone').toBeDefined();
    expect(declaration(dot!, 'background')).toBe('var(--warn)');

    // The same condition resolves the same token on the floating surface.
    const warn = ruleFor('.banner--warn');
    expect(warn, '.banner--warn is missing').toBeDefined();
    expect(
      varRefs(declaration(warn!, 'border-inline-start-color') ?? ''),
      'the two surfaces no longer name one token for one condition',
    ).toContain('--warn');

    // ⚠️ THE NEGATIVE: an UNSCOPED rule would reach the floating cards too.
    expect(
      ruleFor('.banner__dot'),
      'the dot escaped its scope and now lands on the floating cards as well',
    ).toBeUndefined();
  });
});
