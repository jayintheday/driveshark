/**
 * app-ipc-contract.test.ts — the IPC boundary, enforced mechanically.
 *
 * `docs/tasks.md` P0.2 makes three of these acceptance criteria rather than
 * hygiene, and each one guards a failure that a code review does not reliably
 * catch:
 *
 *   · the handler table equals the channel list IN BOTH DIRECTIONS — a channel
 *     declared but not handled hangs the renderer forever, waiting on a handler
 *     nobody registered;
 *   · payload readers REFUSE rather than coerce — and in this app the coerced
 *     value is node id 0, which is the ROOT of the snapshot, so a defaulted id
 *     addresses the entire volume;
 *   · NO ABSOLUTE PATH CROSSES to the renderer, except where it is allowlisted
 *     by name.
 *
 * The last one is the reason several tests below read the SOURCE TEXT of
 * `shared/ipc.ts` rather than its runtime shape. Types do not exist at runtime,
 * so there is nothing to reflect over — and the rule being defended is a rule
 * about what the TYPES permit, not about what one payload happened to contain.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EVT, REQ } from '../src/shared/ipc.js';
import type { RequestChannel } from '../src/shared/ipc.js';
import { ICON_SIZES, iconSrc, parseIconUrl } from '../src/shared/icons.js';
import { iconResponse } from '../src/main/icons.js';
import { createRequestHandlers } from '../src/main/handlers.js';
import { DEFAULT_PREFS } from '../src/main/prefs.js';
import { toWireBytes } from '../src/main/bytes.js';
import { createHarness } from './support/services.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(here, '..', 'src');
const read = (rel: string): string => readFileSync(path.join(srcDir, rel), 'utf8');

/** Strip block and line comments, so prose in a doc comment is never evidence. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

// ---------------------------------------------------------------------------
// The table and the channel list agree
// ---------------------------------------------------------------------------

describe('the handler table', () => {
  const handlers = createRequestHandlers(createHarness().services);

  it('covers every declared channel', () => {
    const declared = Object.values(REQ).sort();
    const handled = Object.keys(handlers).sort();
    expect(handled).toEqual(declared);
  });

  it('declares every handled channel', () => {
    // The same assertion from the other side, spelled out separately so a
    // failure names which direction broke. A channel handled but not declared
    // is dead code nobody will delete; a channel declared but not handled hangs
    // a renderer call forever.
    for (const channel of Object.keys(handlers)) {
      expect(Object.values(REQ)).toContain(channel);
    }
  });

  it('has no duplicate channel strings', () => {
    // Two keys pointing at one string would silently make the second handler
    // overwrite the first in the table, and the first channel would answer with
    // the wrong thing rather than not answering at all.
    const values = Object.values(REQ);
    expect(new Set(values).size).toBe(values.length);
  });

  it('keeps REQ and EVT namespaces apart', () => {
    // A name in both tables would be registered as an invoke handler AND
    // pushed to, and `ipcRenderer.on` would never see the push.
    for (const event of Object.values(EVT)) {
      expect(Object.values(REQ)).not.toContain(event as string);
    }
  });

  it('names every channel `area:verb`', () => {
    for (const channel of Object.values(REQ)) expect(channel).toMatch(/^[a-z]+:[a-zA-Z]+$/);
    for (const channel of Object.values(EVT)) expect(channel).toMatch(/^[a-z]+:[a-zA-Z]+$/);
  });
});

// ---------------------------------------------------------------------------
// The paths rule
// ---------------------------------------------------------------------------

/**
 * Parse `RequestMap` into `{ reqKey, channel, paramsType }`.
 *
 * Source text rather than runtime reflection, because the thing being checked
 * is what the TYPE permits — a payload that happens to contain no path today
 * proves nothing about the one a future caller composes.
 */
function requestMapEntries(): { reqKey: string; channel: string; params: string }[] {
  const source = stripComments(read('shared/ipc.ts'));
  const start = source.indexOf('export interface RequestMap {');
  expect(start, 'RequestMap moved or was renamed').toBeGreaterThan(-1);
  const block = source.slice(start, source.indexOf('\n}', start));

  const entries: { reqKey: string; channel: string; params: string }[] = [];
  const pattern = /\[REQ\.(\w+)\]:\s*\{\s*params:\s*([^;]+);/g;
  for (const match of block.matchAll(pattern)) {
    const reqKey = match[1] as string;
    const channel = (REQ as Record<string, string>)[reqKey];
    expect(channel, `RequestMap names REQ.${reqKey}, which REQ does not have`).toBeDefined();
    entries.push({ reqKey, channel: channel as string, params: (match[2] as string).trim() });
  }
  return entries;
}

/** The field names of one exported interface (or of what a type alias resolves to). */
function fieldsOf(typeName: string): string[] {
  const source = stripComments(read('shared/ipc.ts'));

  const iface = new RegExp(`export interface ${typeName}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(source);
  if (iface !== null) {
    return [...(iface[1] as string).matchAll(/^\s*(\w+)\??\s*:/gm)].map((m) => m[1] as string);
  }
  // `export type PrefsPatch = Partial<Prefs>` — follow it once.
  const alias = new RegExp(`export type ${typeName}\\s*=\\s*\\w+<(\\w+)>`).exec(source);
  if (alias !== null) return fieldsOf(alias[1] as string);

  throw new Error(`could not find a declaration for ${typeName}`);
}

/**
 * ⚠️ THE ALLOWLIST, AND IT HAS EXACTLY ONE ENTRY.
 *
 * A drop from Finder originates outside the app, so there is no node id to name
 * it by and the path is the only thing that exists. `shared/ipc.ts`'s
 * `CollectAddDroppedParams` carries the three properties that make it safe —
 * the page never holds the string, main `realpath`s it, main guards it — and
 * this list is what makes adding a SECOND such channel a conversation rather
 * than a diff.
 */
const PATH_BEARING_ALLOWLIST: readonly string[] = [REQ.addDroppedToCollector];

/** Words that name a place, a host or a network endpoint. */
const LOCATION_WORDS = /\b(path|paths|dir|url|origin|port)\b/i;

describe('the paths rule', () => {
  it('lets no request payload name a place on the disk, except the one allowlist entry', () => {
    for (const { channel, params } of requestMapEntries()) {
      if (params === 'void') continue;
      const fields = fieldsOf(params);
      const offending = fields.filter((field) => LOCATION_WORDS.test(field));

      if (PATH_BEARING_ALLOWLIST.includes(channel)) {
        // The allowlisted channel is asserted to STILL carry a path, so the
        // allowlist cannot quietly outlive the thing it excuses.
        expect(offending, `${channel} is allowlisted but no longer carries a path`).not.toHaveLength(0);
        continue;
      }
      expect(
        offending,
        `${channel} (params: ${params}) would let the renderer name a location — ` +
          `see the paths rule at the top of shared/ipc.ts`,
      ).toEqual([]);
    }
  });

  it('has exactly one allowlisted channel', () => {
    // The list is the point. If this number changes, somebody decided the
    // boundary should be wider, and that decision is worth being unable to
    // make accidentally.
    expect(PATH_BEARING_ALLOWLIST).toHaveLength(1);
    expect(PATH_BEARING_ALLOWLIST[0]).toBe('collector:addDropped');
  });

  it('names the allowlisted channel in the source, with the argument for it', () => {
    const source = read('shared/ipc.ts');
    expect(source).toContain('ALLOWLISTED PATH-BEARING PAYLOAD');
    expect(source).toContain('getPathForFile');
  });

  it('addresses every node-bearing payload by scanId as well', () => {
    // ⚠️ A NODE ID ALONE IS MEANINGLESS AND DANGEROUS: it is an index into a
    // snapshot, so the same number addresses a different file in every scan.
    // Anything naming a node must name which scan's node.
    for (const { channel, params } of requestMapEntries()) {
      if (params === 'void') continue;
      const fields = fieldsOf(params);
      if (!fields.some((f) => f === 'nodeId' || f === 'nodeIds' || f === 'rootId')) continue;
      expect(fields, `${channel} names a node without naming its scan`).toContain('scanId');
    }
  });

  it('keeps every action channel addressing by handle rather than by location', () => {
    // The action channels, listed by hand: these are the ones that DO something
    // to a node — reveal it, open it, stage it for deletion, re-walk it. Listed
    // rather than derived, because the property being asserted is about intent
    // and a derivation would only ever restate the rule above.
    const actionChannels: RequestChannel[] = [
      REQ.rescan,
      REQ.treemap,
      REQ.details,
      REQ.ancestors,
      REQ.addToCollector,
      REQ.revealInFinder,
      REQ.openInTerminal,
    ];
    const byChannel = new Map(requestMapEntries().map((e) => [e.channel, e.params]));
    for (const channel of actionChannels) {
      const params = byChannel.get(channel);
      expect(params, `${channel} is not in RequestMap`).toBeDefined();
      expect(fieldsOf(params as string), `${channel} must carry a scanId`).toContain('scanId');
    }
  });

  it('lets the preload send a path on the allowlisted channel and nowhere else', () => {
    // The preload is where a `File` becomes a string. If a path literal ever
    // appeared on a second `invoke` there, the boundary would have moved
    // without the contract changing.
    const preload = stripComments(read('preload/index.ts'));
    const invocations = [...preload.matchAll(/invoke\(REQ\.(\w+)/g)].map((m) => m[1] as string);
    expect(invocations.length).toBeGreaterThan(10);

    const pathCalls = [...preload.matchAll(/getPathForFile/g)];
    expect(pathCalls, 'getPathForFile is the one File→path translation').toHaveLength(1);
    // And it feeds the allowlisted channel.
    expect(preload).toMatch(/invoke\(REQ\.addDroppedToCollector,\s*\{\s*paths\s*\}\)/);
  });

  it('exposes every channel through the preload, so none is unreachable or extra', () => {
    const preload = stripComments(read('preload/index.ts'));
    const used = new Set(
      [
        ...preload.matchAll(/REQ\.(\w+)/g),
        ...preload.matchAll(/EVT\.(\w+)/g),
      ].map((m) => m[1] as string),
    );
    for (const key of Object.keys(REQ)) {
      expect(used, `REQ.${key} is declared and handled but the page cannot reach it`).toContain(key);
    }
    for (const key of Object.keys(EVT)) {
      expect(used, `EVT.${key} is pushed but nothing subscribes`).toContain(key);
    }
  });

  it('duplicates no channel STRING in the preload', () => {
    // Every name comes from REQ/EVT. A literal would be a typo waiting to
    // present as a call that hangs forever.
    const preload = stripComments(read('preload/index.ts'));
    for (const channel of [...Object.values(REQ), ...Object.values(EVT)]) {
      expect(preload, `${channel} is written as a literal in the preload`).not.toContain(
        `'${channel}'`,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// The serialization sweep
// ---------------------------------------------------------------------------

/**
 * Patterns that must never appear in anything crossing to the renderer.
 *
 * ⚠️ BORROWED FROM BOOKSYBEAR, WHERE THE THING BEING KEPT OUT WAS A SERVER
 * ORIGIN AND A CREDENTIAL. DriveShark has neither — it makes no network request
 * of any kind — which is exactly why this sweep is cheap to keep and worth
 * keeping: the day something in this app grows a URL or a token, this is the
 * test that notices, rather than a code review of the commit that added it.
 */
const LEAK_PATTERNS: [RegExp, string][] = [
  [/https?:\/\//i, 'an http(s) origin'],
  [/\bwss?:\/\//i, 'a websocket origin'],
  // ⚠️ A HOST POSITION, NOT A BARE DOTTED QUAD, AND THAT DISTINCTION COST A
  // FALSE POSITIVE WORTH RECORDING. The first version of this pattern was
  // `\b\d{1,3}(\.\d{1,3}){3}\b`, which flagged `app:about` — because a Chromium
  // version string ("150.0.7871.129") is four dotted integers too. A bare quad
  // is not an origin; a quad in a host position is.
  [/\/\/\d{1,3}(\.\d{1,3}){3}/, 'an IP address in a host position'],
  [/\b127\.0\.0\.1\b/, 'a loopback address'],
  [/\b0\.0\.0\.0\b/, 'a wildcard bind address'],
  [/localhost/i, 'a localhost reference'],
  [/\bbearer\b/i, 'a bearer credential'],
  [/\bauthorization\b/i, 'an authorization header'],
  [/\b(password|passwd|secret|api[-_]?key|access[-_]?token)\b/i, 'a credential'],
];

describe('the serialization sweep', () => {
  it('finds no origin or credential in a representative payload of every result shape', async () => {
    const h = createHarness();
    const handlers = createRequestHandlers(h.services);
    await h.services.volumes.refresh();

    // Land a real scan, so the tree shapes are the real ones rather than
    // hand-written stubs that could omit the very field that leaks.
    const started = await handlers[REQ.startScan]({
      volumeId: h.services.volumes.current()[0]?.volumeId,
    });
    expect(started).toMatchObject({ ok: true });
    h.clock.drain();
    const ready = h.recorded.ready[0];
    expect(ready).toBeDefined();
    const { scanId, rootId } = ready as { scanId: string; rootId: number };

    const payloads: [string, unknown][] = [
      [REQ.listVolumes, await handlers[REQ.listVolumes](undefined)],
      [REQ.listJobs, await handlers[REQ.listJobs](undefined)],
      [
        REQ.treemap,
        await handlers[REQ.treemap]({ scanId, rootId, width: 1600, height: 1000 }),
      ],
      [REQ.details, await handlers[REQ.details]({ scanId, nodeId: rootId })],
      [REQ.ancestors, await handlers[REQ.ancestors]({ scanId, nodeId: rootId })],
      [
        REQ.children,
        await handlers[REQ.children]({ scanId, nodeId: rootId, limit: 24 }),
      ],
      [REQ.listCollector, await handlers[REQ.listCollector](undefined)],
      [REQ.getPrefs, await handlers[REQ.getPrefs](undefined)],
      [REQ.fdaStatus, await handlers[REQ.fdaStatus](undefined)],
      [REQ.about, await handlers[REQ.about](undefined)],
      ['scan:ready', ready],
      ['scan:progress', h.recorded.progress[0]],
      ['jobs:changed', h.recorded.jobs[0]],
    ];

    for (const [label, payload] of payloads) {
      expect(payload, `${label} produced nothing to sweep`).toBeDefined();
      const json = JSON.stringify(payload);
      for (const [pattern, what] of LEAK_PATTERNS) {
        expect(pattern.test(json), `${label} carries ${what}`).toBe(false);
      }
    }
  });

  it('finds no home directory in anything but the two places a path is allowed', async () => {
    const h = createHarness();
    const handlers = createRequestHandlers(h.services);
    await h.services.volumes.refresh();
    await handlers[REQ.startScan]({ volumeId: h.services.volumes.current()[0]?.volumeId });
    h.clock.drain();
    const ready = h.recorded.ready[0] as { scanId: string; rootId: number };

    // The map is the payload that crosses most often and carries the most
    // rows, which makes it the one where a path would do the most damage. (The
    // sunburst's `tree:layout` was asserted here too, separately rather than
    // assumed to follow, because it was a second wire type with its own `name`
    // field and its own adapter. It is deleted; this is the one that replaced
    // it, and it was always asserted in its own right.)
    const map = JSON.stringify(await handlers[REQ.treemap]({
      scanId: ready.scanId,
      rootId: ready.rootId,
      width: 1600,
      height: 1000,
    }));
    expect(map).not.toContain('/Users/');
    // The mock snapshot's own volume root. A tile carries a NAME, never the
    // path it sits under — so this appearing would mean somebody had started
    // sending `view.path()` per tile, which is four thousand strings shipped on
    // the chance one of them gets hovered.
    expect(map).not.toContain('/Volumes/');

    // ⚠️ AND THE CHILD LIST IS SWEPT SEPARATELY RATHER THAN ASSUMED TO FOLLOW
    // THE MAP. It is the SECOND wire shape carrying a `name` per row, and it is
    // built by a different method from a different reader — `view.children`
    // hands back whole records, and `record.index` is one line away from
    // `view.path(record.index)`. The map's own assertion above proved nothing
    // about it.
    const children = JSON.stringify(await handlers[REQ.children]({
      scanId: ready.scanId,
      nodeId: ready.rootId,
      limit: 500,
    }));
    expect(children).not.toContain('/Users/');
    expect(children).not.toContain('/Volumes/');
    expect(children).not.toContain('displayPath');

    // Details is one of the two allowed places, and it is asserted to still
    // carry one — an inspector that stopped saying where a thing is would be a
    // silent regression in the opposite direction.
    const details = JSON.stringify(await handlers[REQ.details]({
      scanId: ready.scanId,
      nodeId: ready.rootId,
    }));
    expect(details).toContain('displayPath');
  });
});

// ---------------------------------------------------------------------------
// Payload readers refuse rather than coerce
// ---------------------------------------------------------------------------

describe('payload readers', () => {
  const handlers = createRequestHandlers(createHarness().services);

  it('refuses a malformed node id rather than defaulting it to the root', async () => {
    // ⚠️ THE CASE THIS WHOLE DISCIPLINE EXISTS FOR. Node id 0 is the ROOT of
    // the snapshot, so an `undefined` coerced to 0 does not address "no node",
    // it addresses THE ENTIRE VOLUME — and `collector:add` would stage it.
    for (const nodeId of [undefined, null, '0', -1, 1.5, Number.NaN, '12']) {
      const result = (await handlers[REQ.details]({ scanId: 's-1', nodeId })) as {
        ok: boolean;
      };
      expect(result.ok, `nodeId ${String(nodeId)} was not refused`).toBe(false);
    }
  });

  it('refuses a malformed scan id rather than reaching into a map with it', async () => {
    for (const scanId of [undefined, null, 42, '', '../../etc', 's_1', 'S-1']) {
      const result = (await handlers[REQ.details]({ scanId, nodeId: 0 })) as { ok: boolean };
      expect(result.ok, `scanId ${String(scanId)} was not refused`).toBe(false);
    }
  });

  it('refuses a non-boolean watch flag rather than reading it for truthiness', async () => {
    // `'false'`, `0` and `null` are all things a hand-built payload contains,
    // and every one of them is a truthiness bug waiting.
    for (const on of [undefined, null, 0, 1, 'true', 'false']) {
      const result = (await handlers[REQ.watchVolumes]({ on })) as { ok: boolean };
      expect(result.ok, `on: ${String(on)} was not refused`).toBe(false);
    }
    expect((await handlers[REQ.watchVolumes]({ on: true })) as { ok: boolean }).toMatchObject({
      ok: true,
    });
  });

  it('refuses an unknown preference key rather than silently saving nothing', async () => {
    const bad = (await handlers[REQ.setPrefs]({ dept: 5 })) as { ok: boolean };
    expect(bad.ok).toBe(false);
    const good = (await handlers[REQ.setPrefs]({ depth: 5 })) as {
      ok: boolean;
      data: { depth: number };
    };
    expect(good).toMatchObject({ ok: true, data: { depth: 5 } });

    // ⚠️ AND A KEY THAT USED TO BE REAL IS NOW AS UNKNOWN AS A TYPO. `rings`
    // was an editable preference for the whole sunburst era; the cut removed
    // the field, `main/prefs.ts`'s normaliser and the allowlist entry together.
    // Asserted because a name left behind in `EDITABLE_PREF_KEYS` would accept
    // a write that nothing then reads or stores — a setting that appears to
    // work and does nothing, which is the worst shape this table can take.
    const stale = (await handlers[REQ.setPrefs]({ rings: 9 })) as { ok: boolean };
    expect(stale.ok).toBe(false);
  });

  it('clamps a preference out of range rather than drawing nothing', async () => {
    // The one place coercing is right: these are refinements of a map that has
    // to render regardless, and `depth: 0` would draw nothing and read as a
    // broken app. `prefs.ts` argues the split and owns both bounds.
    const result = (await handlers[REQ.setPrefs]({ depth: 0, minTilePx: 0 })) as {
      ok: boolean;
      data: { depth: number; minTilePx: number };
    };
    expect(result.data.depth).toBeGreaterThanOrEqual(2);
    expect(result.data.minTilePx).toBeGreaterThanOrEqual(2);
  });

  it('accepts the treemap preference keys and refuses the retired one', async () => {
    const handler = createRequestHandlers(createHarness().services)[REQ.setPrefs];
    const set = (patch: unknown): Promise<unknown> => handler(patch);

    expect(await set({ depth: 5, minTilePx: 4 })).toMatchObject({
      ok: true,
      data: { depth: 5, minTilePx: 4 },
    });

    // Out of range is clamped, like every other preference.
    const clamped = (await set({ depth: 99, minTilePx: 0 })) as {
      data: { depth: number; minTilePx: number };
    };
    expect(clamped.data.depth).toBe(6);
    expect(clamped.data.minTilePx).toBe(2);

    // ⚠️ `colourMode` IS NOW A REFUSAL RATHER THAN A COERCION, AND THAT IS THE
    // ASSERTION THE REMOVAL LEAVES BEHIND. It was a real key with an allowlist
    // that turned an unrenderable value — `'age'` — back into `'size'`; the
    // Kind colour mode's removal (2026-08-23) took the field, the allowlist and
    // the mode together. A build that shipped the field back onto the wire and
    // nowhere else would pass every other test in this file: nothing would read
    // it, `normalise` would drop it on the next write, and the renderer would
    // report success for a change that did not happen — which is exactly the
    // shape `EDITABLE_PREF_KEYS` exists to refuse.
    expect(await set({ colourMode: 'kind' })).toMatchObject({ ok: false });
    expect(await set({ colourMode: 'size' })).toMatchObject({ ok: false });

    // And a misspelled KEY is still a refusal — the allowlist shrank, it did
    // not become a suggestion.
    expect(await set({ minTile: 4 })).toMatchObject({ ok: false });
  });

  it('refuses a nonsense window height rather than clamping the window to it', async () => {
    for (const contentHeight of [undefined, 0, -100, Number.NaN, '800']) {
      const result = (await handlers[REQ.fitWindow]({
        screen: 'picker',
        contentHeight,
      })) as { ok: boolean };
      expect(result.ok, `contentHeight ${String(contentHeight)} was not refused`).toBe(false);
    }
    expect(await handlers[REQ.fitWindow]({ screen: 'result', contentHeight: 900 })).toMatchObject({
      ok: true,
    });
    // And an unknown screen is refused, so main can clamp per screen rather
    // than trusting one number from the page.
    expect(await handlers[REQ.fitWindow]({ screen: 'chart', contentHeight: 900 })).toMatchObject({
      ok: false,
    });
  });

  it('refuses a dropped-path list that is empty, huge, or not strings', async () => {
    for (const paths of [undefined, [], 'x', [1, 2], [''], new Array(500).fill('/tmp/x')]) {
      const result = (await handlers[REQ.addDroppedToCollector]({ paths })) as { ok: boolean };
      expect(result.ok, `paths ${JSON.stringify(paths)?.slice(0, 40)} was not refused`).toBe(false);
    }
  });

  it('never throws across the boundary, whatever it is handed', async () => {
    // The `command()` / `request()` containment. A rejected promise escaping an
    // `ipcMain.handle` callback is reported by Electron as an uncaught
    // main-process error — which is a crash, for a malformed payload.
    // ⚠️ A NULL-PROTOTYPE OBJECT IS IN THE LIST ON PURPOSE. `{__proto__: null}`
    // is what a payload looks like after a structured clone strips its
    // prototype, and it is the value that broke the first version of THIS test:
    // `String(payload)` on one throws "Cannot convert object to primitive
    // value", because there is no inherited `toString`. Anything in main that
    // stringified a payload for a log line would fail exactly the same way, in
    // the error path, where it would be least welcome.
    const payloads: [string, unknown][] = [
      ['undefined', undefined],
      ['null', null],
      ['0', 0],
      ["'x'", 'x'],
      ['[]', []],
      ['a null-prototype object', Object.create(null) as object],
      ['{scanId: {}}', { scanId: {} }],
      ['{nodeId: []}', { nodeId: [] }],
    ];
    for (const channel of Object.values(REQ)) {
      for (const [label, payload] of payloads) {
        // `scan:chooseFolder` opens a dialog in the real app; the harness
        // answers null, so it is safe to call here.
        await expect(
          handlers[channel as RequestChannel](payload),
          `${channel} threw for ${label}`,
        ).resolves.toBeDefined();
      }
    }
  });
});

// ---------------------------------------------------------------------------
// The treemap channel: ids refused, knobs and viewport clamped
// ---------------------------------------------------------------------------

/** Land a mock scan and hand back the handler table plus the ids it produced. */
async function landedScan(): Promise<{
  handlers: ReturnType<typeof createRequestHandlers>;
  scanId: string;
  rootId: number;
}> {
  const h = createHarness();
  const handlers = createRequestHandlers(h.services);
  await h.services.volumes.refresh();
  await handlers[REQ.startScan]({ volumeId: h.services.volumes.current()[0]?.volumeId });
  h.clock.drain();
  const ready = h.recorded.ready[0] as { scanId: string; rootId: number };
  return { handlers, scanId: ready.scanId, rootId: ready.rootId };
}

describe('tree:treemap', () => {
  it('refuses a malformed scanId or rootId rather than defaulting either', async () => {
    // ⚠️ THE SAME CASE THE WHOLE DISCIPLINE EXISTS FOR, ON A NEW CHANNEL. A
    // `rootId` coerced to 0 does not mean "no root", it means THE ENTIRE
    // VOLUME — and the map it draws is the one the marquee then selects from.
    const { handlers, scanId, rootId } = await landedScan();

    for (const badRoot of [undefined, null, '0', -1, 1.5, Number.NaN, '12']) {
      const result = (await handlers[REQ.treemap]({
        scanId,
        rootId: badRoot,
        width: 800,
        height: 600,
      })) as { ok: boolean };
      expect(result.ok, `rootId ${String(badRoot)} was not refused`).toBe(false);
    }
    for (const badScan of [undefined, null, 42, '', '../../etc', 's_1', 'S-1']) {
      const result = (await handlers[REQ.treemap]({
        scanId: badScan,
        rootId,
        width: 800,
        height: 600,
      })) as { ok: boolean };
      expect(result.ok, `scanId ${String(badScan)} was not refused`).toBe(false);
    }
  });

  it('clamps the depth rather than refusing it, and echoes what it used', async () => {
    // ⚠️ CLAMPED WHERE THE IDS ARE REFUSED: an id is a capability, a knob is a
    // refinement of a map that has to render regardless. `prefs.ts` owns the
    // bounds — this asserts the handler actually goes through it rather than
    // restating them.
    const { handlers, scanId, rootId } = await landedScan();

    for (const [asked, used] of [
      [99, 6],
      [0, 2],
      [-3, 2],
      [4, 4],
    ] as const) {
      const result = (await handlers[REQ.treemap]({
        scanId,
        rootId,
        depth: asked,
        width: 800,
        height: 600,
      })) as { ok: boolean; data: { depth: number; depthOffsets: number[] } };
      expect(result.ok, `depth ${asked} was refused`).toBe(true);
      expect(result.data.depth, `depth ${asked} was not clamped to ${used}`).toBe(used);
      // The echo is not decoration: `depthOffsets` has `depth + 2` entries, so
      // a renderer indexing by the depth it ASKED for would run off the end.
      expect(result.data.depthOffsets).toHaveLength(used + 2);
    }

    // A depth of the wrong type falls back to the stored preference rather than
    // being refused — same rule as the sunburst's three knobs.
    //
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️⚠️ THE STRING MUST NOT SPELL THE DEFAULT, AND IT HAS NOW BITTEN     │
    // │  THIS ROW THREE TIMES. The history, because the shape repeats:         │
    // │  it asked for `'4'` against a default of 3, so answering 3 proved the  │
    // │  string had been REJECTED; the default then became 4, where `'4'`      │
    // │  would have passed whether the handler rejected the string or merely   │
    // │  coerced it. `'2'` was chosen to survive that and did, while the       │
    // │  default was 3 — and the default is 2 now, so `'2'` became the same    │
    // │  vacuous test for the third time.                                     │
    // │                                                                      │
    // │  ⚠️ SO IT IS DERIVED, WHICH THE OLD COMMENT ASKED FOR IN WORDS AND     │
    // │  DID NOT DO: "the rule to keep is the invariant, not the literal —     │
    // │  any in-range value that is not `DEFAULT_PREFS.depth` works here."     │
    // │  A literal cannot express that rule, and every time somebody has       │
    // │  re-picked one by hand it has gone stale within a pass.               │
    // └───────────────────────────────────────────────────────────────────────┘
    const notTheDefault = DEFAULT_PREFS.depth === 2 ? 3 : 2;
    // The probe is a real, in-range depth, so COERCION would answer it and only
    // a genuine fallback answers the default. Both halves asserted, because a
    // probe that drifted out of range would make this pass for the wrong reason.
    expect(notTheDefault).not.toBe(DEFAULT_PREFS.depth);
    const fallback = (await handlers[REQ.treemap]({
      scanId,
      rootId,
      depth: String(notTheDefault),
      width: 800,
      height: 600,
    })) as { ok: boolean; data: { depth: number } };
    expect(fallback).toMatchObject({ ok: true, data: { depth: DEFAULT_PREFS.depth } });
  });

  it('clamps the viewport to something a window could actually be', async () => {
    const { handlers, scanId, rootId } = await landedScan();

    for (const [asked, used] of [
      [1, 64],
      [-40, 64],
      [1_000_000, 16_384],
      [Number.NaN, 64],
      [900, 900],
    ] as const) {
      const result = (await handlers[REQ.treemap]({
        scanId,
        rootId,
        width: asked,
        height: asked,
      })) as { ok: boolean; data: { width: number; height: number; cells: { w: number }[] } };
      expect(result.ok, `viewport ${String(asked)} was refused`).toBe(true);
      expect(result.data.width).toBe(used);
      expect(result.data.height).toBe(used);
      // The root cell IS the viewport, so the echo and the geometry agree.
      expect(result.data.cells[0]?.w).toBe(used);
    }

    // Absent, rather than nonsense: still a map, at the floor.
    const bare = (await handlers[REQ.treemap]({ scanId, rootId })) as {
      ok: boolean;
      data: { width: number; height: number };
    };
    expect(bare).toMatchObject({ ok: true, data: { width: 64, height: 64 } });
  });

  it('clamps minTilePx to 2..8, inside which it is currently inert', async () => {
    // ⚠️ ASSERTED THROUGH THE PICTURE, BECAUSE THERE IS NOWHERE ELSE TO LOOK.
    // `minTilePx` is a layout input and not part of `TreemapWire`, so the only
    // evidence it was clamped is that the map it produced is the map the
    // clamped value produces. `0` would defeat the honesty floor entirely; the
    // assertion is that it does not, by matching the floor's own minimum.
    const { handlers, scanId, rootId } = await landedScan();
    const cellsAt = async (minTilePx: unknown): Promise<number> => {
      const result = (await handlers[REQ.treemap]({
        scanId,
        rootId,
        minTilePx,
        width: 1600,
        height: 1000,
      })) as { ok: boolean; data: { cells: unknown[] } };
      expect(result.ok).toBe(true);
      return result.data.cells.length;
    };

    expect(await cellsAt(0)).toBe(await cellsAt(2));
    expect(await cellsAt(-10)).toBe(await cellsAt(2));
    expect(await cellsAt(999)).toBe(await cellsAt(8));

    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ AND INSIDE THE CLAMP, `minTilePx` IS INERT. THIS ASSERTION PINS   │
    // │  THAT ON PURPOSE — IT IS NOT A WEAKER VERSION OF THE ONE IT           │
    // │  REPLACED.                                                            │
    // │                                                                       │
    // │  It used to read `cellsAt(2) > cellsAt(8)`: a finer floor draws more. │
    // │  The calm pass stacked a MEANING floor on top of the honesty floor,   │
    // │  and the QA loop raised it: `meaningFloorFor` is now                  │
    // │  `max(areaFloorFor, 8100 px^2)` at EVERY depth — 8100 rather than     │
    // │  2816 because a 40-to-87px-wide tile drew `Gro...ers` instead of a    │
    // │  name, and `MEANING_FLOOR_D1`'s halving retired with it.              │
    // │                                                                       │
    // │  `areaFloorFor(depth, px)` is `4 * max(2px, px + gap)^2` with the gap │
    // │  at 2 — so `4 * max(16, 10)^2 = 1024 px^2` at the clamp CEILING of 8, │
    // │  and `4 * max(6, 5)^2 = 144` at the shipped 3. Both are far under     │
    // │  8100, so the maximum returns the MEANING floor for every value the   │
    // │  wire will accept and every map from 2 to 8 is the same map. The      │
    // │  margin WIDENED with the re-tune: 1024 against 8100 rather than       │
    // │  against 2816, so this tripwire is further from firing than it was,   │
    // │  not closer. Both ends of the comparison are 31 cells                 │
    // │  [verified: run 2026-08-17] — 44 before the raised floor, 41 before   │
    // │  the explosion and the halved gaps. The number moves with every       │
    // │  layout tuning; the equality is what is being asserted.               │
    // │                                                                       │
    // │  ⚠️ AND THE SHORT-EDGE RULE DOES NOT WAKE IT EITHER, WHICH IS A       │
    // │  SECOND FLOOR IT NOW HAS TO SURVIVE. `SLIVER_MIN_PX` cuts on          │
    // │  `max(SLIVER_MIN_PX, minTilePx)` — 40 against every value from 2 to   │
    // │  8, so the threshold is CONSTANT across the whole clamp and the map   │
    // │  is the same map for the same reason as before. The `max` is what     │
    // │  keeps the CLI's `--min-tile 40+` meaningful while leaving the app     │
    // │  untouched. Both ends are still 31 cells after it                     │
    // │  [verified: run 2026-08-17].                                          │
    // │                                                                       │
    // │  ORCHESTRATOR RULING: that domination is deliberate and `minTilePx`   │
    // │  stays. It remains the honesty-floor CONCEPT — the CLI passes values  │
    // │  well past the clamp (`--min-tile-px 40` genuinely coarsens the dump) │
    // │  and `expandSmaller` zeroes every floor at once — so the knob is      │
    // │  inert inside the APP rather than gone from the product.              │
    // │                                                                       │
    // │  ⚠️ SO THIS IS A TRIPWIRE, AND ITS FAILURE IS GOOD NEWS. The day a    │
    // │  floor re-tune lets `areaFloorFor` clear the meaning floor somewhere  │
    // │  in 2..8, these equalities break — and at that moment `minTilePx` has │
    // │  woken up inside the app, the old monotonic assertion comes back in   │
    // │  place of this one, and the clamp bounds are worth arguing about      │
    // │  again. Deleting this line instead would retire the only evidence     │
    // │  that the app's copy of the honesty floor does anything at all.       │
    // └───────────────────────────────────────────────────────────────────────┘
    const across = await Promise.all([2, 3, 4, 5, 6, 7, 8].map((px) => cellsAt(px)));
    expect(new Set(across).size, `minTilePx is no longer inert: ${across.join(', ')}`).toBe(1);
    // Not vacuous: the map has cells to have been folded out of.
    expect(across[0]).toBeGreaterThan(1);
  });

  it('carries a name on every cell and a place on none', async () => {
    const { handlers, scanId, rootId } = await landedScan();
    const result = (await handlers[REQ.treemap]({
      scanId,
      rootId,
      depth: 4,
      width: 1600,
      height: 1000,
    })) as {
      ok: boolean;
      data: { cells: { name: string; nodeId: number; kind: string; isDir: boolean }[] };
    };
    expect(result.ok).toBe(true);

    for (const cell of result.data.cells) {
      expect(cell.name.length).toBeGreaterThan(0);
      // A name, never a path — the rule at the top of `shared/ipc.ts`, at the
      // field it is most often going to be tested by.
      expect(cell.name).not.toContain('/');
      // And the capability rule: only a real node carries an id — and only a
      // real node can be a folder.
      if (cell.kind !== 'node') {
        expect(cell.nodeId).toBe(-1);
        expect(cell.isDir).toBe(false);
      }
      expect(typeof cell.isDir).toBe('boolean');
    }
  });

  it('keeps the paths rule on every mark a tile cannot describe itself with', async () => {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │  ⚠️ FOUR MORE STRINGS CROSS THIS BOUNDARY SINCE THE DESIGN-REVIEW     │
    // │  PASS, AND EACH IS A NAME FOR SOMETHING THE READER CANNOT SEE — the   │
    // │  largest item swallowed by a fold, the folder a promoted level's      │
    // │  remainder belongs to, the folder the map exploded through, and the   │
    // │  chain it opened along. That is exactly the shape of field somebody   │
    // │  reaches for `view.path` to fill, because the name alone feels        │
    // │  unhelpful: the thing being named is somewhere else on the disk.      │
    // │                                                                       │
    // │  It is not unhelpful, and the answer to "where is it" is still        │
    // │  `tree:details`, still one deliberate request. The rule is asserted   │
    // │  HERE, at the boundary, rather than only in the service's own suite.  │
    // └───────────────────────────────────────────────────────────────────────┘
    const { handlers, scanId, rootId } = await landedScan();
    const result = (await handlers[REQ.treemap]({
      scanId,
      rootId,
      depth: 4,
      width: 1600,
      height: 1000,
    })) as {
      ok: boolean;
      data: {
        explodedName?: string;
        rootChainNames?: string[];
        cells: { name: string; foldLargestName?: string; contextName?: string }[];
      };
    };
    expect(result.ok).toBe(true);

    const strings: string[] = [];
    for (const cell of result.data.cells) {
      if (cell.foldLargestName !== undefined) strings.push(cell.foldLargestName);
      if (cell.contextName !== undefined) strings.push(cell.contextName);
    }
    if (result.data.explodedName !== undefined) strings.push(result.data.explodedName);
    strings.push(...(result.data.rootChainNames ?? []));

    // Not vacuous: this fixture explodes at its root and folds at every level,
    // so all four kinds of mark are on this map [verified: run 2026-08-17].
    expect(strings.length).toBeGreaterThan(3);
    expect(result.data.explodedName).toBeDefined();
    expect(result.data.cells.some((c) => c.contextName !== undefined)).toBe(true);
    expect(result.data.cells.some((c) => c.foldLargestName !== undefined)).toBe(true);
    for (const value of strings) {
      expect(value.length, 'a mark carried an empty name').toBeGreaterThan(0);
      expect(value, `${value} looks like a path`).not.toContain('/');
    }
  });
});

// ---------------------------------------------------------------------------
// The children channel: the id refused, the limit clamped
// ---------------------------------------------------------------------------

type ChildAnswer = {
  ok: boolean;
  data: { total: number; rows: { nodeId: number; name: string; sizeBytes: number }[] };
};

describe('tree:children', () => {
  it('refuses a malformed scanId or nodeId rather than defaulting either', async () => {
    // ⚠️ THE SAME CASE, ON A THIRD CHANNEL, AND IT IS NOT REDUNDANT: a `nodeId`
    // coerced to 0 lists THE VOLUME ROOT's children, and every row of that list
    // is a top-level directory the rail's ⌫ would stage for deletion.
    const { handlers, scanId, rootId } = await landedScan();

    for (const badNode of [undefined, null, '0', -1, 1.5, Number.NaN, '12']) {
      const result = (await handlers[REQ.children]({
        scanId,
        nodeId: badNode,
        limit: 24,
      })) as { ok: boolean };
      expect(result.ok, `nodeId ${String(badNode)} was not refused`).toBe(false);
    }
    for (const badScan of [undefined, null, 42, '', '../../etc', 's_1', 'S-1']) {
      const result = (await handlers[REQ.children]({
        scanId: badScan,
        nodeId: rootId,
        limit: 24,
      })) as { ok: boolean };
      expect(result.ok, `scanId ${String(badScan)} was not refused`).toBe(false);
    }
  });

  it('clamps the limit rather than refusing it, and never answers past it', async () => {
    // ⚠️ CLAMPED WHERE THE IDS ARE REFUSED — `readViewport`'s split rather than
    // `readNodeId`'s. A nonsense limit is an off-by-one in a panel that has to
    // render either way; a nonsense id is a capability.
    const { handlers, scanId, rootId } = await landedScan();
    const total = ((await handlers[REQ.children]({
      scanId,
      nodeId: rootId,
      limit: 500,
    })) as ChildAnswer).data.total;
    // Not vacuous: the root has more children than the smallest limit tested.
    expect(total).toBeGreaterThan(3);

    for (const asked of [undefined, null, 'lots', Number.NaN, -5, 0, 3, 500, 1e9]) {
      const result = (await handlers[REQ.children]({
        scanId,
        nodeId: rootId,
        limit: asked,
      })) as ChildAnswer;
      expect(result.ok, `limit ${String(asked)} was refused`).toBe(true);
      // ⚠️ THE COUNT IS ASSERTED AGAINST THE CLAMP, NOT AGAINST THE ASK. A
      // handler that passed `-5` straight through would still answer `ok` with
      // an empty list; what this pins is that a bad limit lands ON a bound.
      const expected =
        typeof asked === 'number' && Number.isFinite(asked)
          ? Math.min(total, Math.max(0, Math.min(asked, 500)))
          : 0;
      expect(result.data.rows.length, `limit ${String(asked)} answered wrong`).toBe(expected);
      // And `total` is a property of the directory rather than of the ask.
      expect(result.data.total).toBe(total);
    }
  });

  it('answers largest first, with a real node id and a name on every row', async () => {
    const { handlers, scanId, rootId } = await landedScan();
    const result = (await handlers[REQ.children]({
      scanId,
      nodeId: rootId,
      limit: 500,
    })) as ChildAnswer;
    expect(result.ok).toBe(true);
    expect(result.data.rows.length).toBeGreaterThan(1);

    let previous = Number.POSITIVE_INFINITY;
    for (const row of result.data.rows) {
      // ⚠️ THE ORDER IS THE FORMAT'S, NOT A SORT IN MAIN — `docs/snapshot-format.md`
      // invariant 3. Asserted here because the `limit` prefix is only "the
      // largest N" if it holds, and nothing else in this suite reads it.
      expect(row.sizeBytes).toBeLessThanOrEqual(previous);
      previous = row.sizeBytes;
      // ⚠️ NO `-1` IN THIS LIST, EVER. `CellWire.nodeId` carries one on a
      // synthetic tile precisely so a fold cannot be staged; there are no
      // synthetics here, so every row is addressable and the rule is satisfied
      // by construction. A `-1` appearing would mean it no longer is.
      expect(row.nodeId).toBeGreaterThanOrEqual(0);
      expect(row.name.length).toBeGreaterThan(0);
      expect(row.name, `${row.name} looks like a path`).not.toContain('/');
    }
  });
});

// ---------------------------------------------------------------------------
// Deletion cannot happen by accident
// ---------------------------------------------------------------------------

describe('the deletion path', () => {
  it('refuses to empty a collector with nothing deletable in it', async () => {
    const h = createHarness();
    const handlers = createRequestHandlers(h.services);
    const result = (await handlers[REQ.emptyCollector](undefined)) as { ok: boolean };
    expect(result.ok).toBe(false);
  });

  it('refuses to STAGE anything from a mock scan, and to empty afterwards', async () => {
    // ⚠️ THE FAIL-CLOSED PATH THAT MATTERS MOST, AND IT IS DETERMINISTIC. Mock
    // paths are fiction, so nothing staged from one may ever reach
    // `shell.trashItem`. The harness's `trash` throws, so a regression here
    // fails loudly rather than passing quietly.
    //
    // ⚠️ THE GATE MOVED EARLIER IN PHASE 3, AND THIS ASSERTION MOVED WITH IT
    // RATHER THAN BEING RELAXED. It used to let the row be staged and refuse at
    // the moment the collector was emptied, which left a tray full of rows that
    // looked exactly like real ones and failed as a batch at the last moment.
    // `collector.add` now refuses outright. The invariant being defended is
    // unchanged and strictly stronger: a mock scan cannot reach the OS, and now
    // it cannot even produce a row that suggests it might.
    const h = createHarness();
    const handlers = createRequestHandlers(h.services);
    await h.services.volumes.refresh();
    await handlers[REQ.startScan]({ volumeId: h.services.volumes.current()[0]?.volumeId });
    h.clock.drain();
    const ready = h.recorded.ready[0] as { scanId: string; rootId: number };

    const staged = (await handlers[REQ.addToCollector]({
      scanId: ready.scanId,
      nodeIds: [ready.rootId],
    })) as { ok: boolean };
    expect(staged.ok).toBe(false);

    // Nothing was staged, so the collector is empty and emptying it is refused
    // too — the second gate, still there, still closed.
    const listed = (await handlers[REQ.listCollector](undefined)) as {
      ok: boolean;
      data: { items: unknown[] };
    };
    expect(listed.data.items).toHaveLength(0);

    const emptied = (await handlers[REQ.emptyCollector](undefined)) as { ok: boolean };
    expect(emptied.ok).toBe(false);
  });

  it('never mentions fs.rm anywhere in the main process', () => {
    // AGENTS.md BANS it — not discourages, bans. There is no correct use of it
    // in this product, and its presence anywhere means a future refactor can
    // route a user's file into it. `shell.trashItem` is the only deletion
    // primitive, and it is recoverable.
    const mainDir = path.join(srcDir, 'main');
    for (const entry of readdirSync(mainDir)) {
      if (!entry.endsWith('.ts')) continue;
      const source = stripComments(readFileSync(path.join(mainDir, entry), 'utf8'));
      expect(source, `${entry} references fs.rm`).not.toMatch(/\bfs\.rm\b|\brmSync\b|\brmdir\b/);
      expect(source, `${entry} spawns a shell`).not.toMatch(/shell:\s*true/);
    }
  });

  it('refuses to reveal anything belonging to a mock scan', async () => {
    // Finder and Terminal are perfectly willing to be handed a path that does
    // not exist, and a "can't be found" alert is a confusing thing to show
    // somebody who clicked Reveal on a row that looked real.
    const h = createHarness();
    const handlers = createRequestHandlers(h.services);
    await h.services.volumes.refresh();
    await handlers[REQ.startScan]({ volumeId: h.services.volumes.current()[0]?.volumeId });
    h.clock.drain();
    const ready = h.recorded.ready[0] as { scanId: string; rootId: number };

    for (const channel of [REQ.revealInFinder, REQ.openInTerminal]) {
      const result = (await handlers[channel]({
        scanId: ready.scanId,
        nodeId: ready.rootId,
      })) as { ok: boolean };
      expect(result.ok).toBe(false);
    }
    expect(h.recorded.revealed).toHaveLength(0);
    expect(h.recorded.terminals).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// The icon protocol's grammar
// ---------------------------------------------------------------------------

describe('the driveshark-icon:// grammar', () => {
  it('round-trips a well-formed URL', () => {
    const parsed = parseIconUrl(iconSrc('s-1', 42, 64));
    expect(parsed).toEqual({ ok: true, request: { scanId: 's-1', nodeId: 42, px: 64 } });
  });

  it('accepts node id 0, which is the snapshot root', () => {
    const parsed = parseIconUrl(iconSrc('s-1', 0, 16));
    expect(parsed.ok).toBe(true);
  });

  it('carries no origin, no port and no credential', () => {
    const url = iconSrc('s-1', 42, 128);
    for (const [pattern, what] of LEAK_PATTERNS) {
      expect(pattern.test(url), `an icon URL carries ${what}`).toBe(false);
    }
  });

  it('contains no verb — the grammar can only ever produce a picture', () => {
    // The security argument for the whole scheme. `node` is a NOUN; there is no
    // spelling of one of these URLs that could reveal, move or delete anything.
    const source = stripComments(read('shared/icons.ts'));
    for (const verb of ['delete', 'remove', 'trash', 'reveal', 'open', 'write', 'set']) {
      expect(
        new RegExp(`ICON_HOST\\s*=\\s*'${verb}'`).test(source),
        `the icon host became a verb: ${verb}`,
      ).toBe(false);
    }
    expect(source).toContain("ICON_HOST = 'node'");
  });

  it('refuses a size outside the allowlist', () => {
    // An unbounded size would let a bug make main render and cache thousands of
    // distinct renderings of every icon.
    for (const px of [1, 17, 63, 256, 4096]) {
      expect(parseIconUrl(`driveshark-icon://node/s-1/42/${px}`).ok).toBe(false);
    }
    for (const px of ICON_SIZES) {
      expect(parseIconUrl(`driveshark-icon://node/s-1/42/${px}`).ok).toBe(true);
    }
  });

  it('refuses traversal, a bad scheme, a bad host, an authority, and a query', () => {
    const bad = [
      'driveshark-icon://node/s-1/../64',
      'driveshark-icon://node/s-1/42/64/extra',
      'driveshark-icon://node/s-1/42',
      'driveshark-icon://file/s-1/42/64',
      'https://node/s-1/42/64',
      'driveshark-icon://user:pw@node/s-1/42/64',
      'driveshark-icon://node/s-1/42/64?x=1',
      'driveshark-icon://node/s-1/42/64#x',
      'driveshark-icon://node/not-a-scan-id/42/64',
      'driveshark-icon://node/s-1/-1/64',
      'driveshark-icon://node/s-1/4e1/64',
      'driveshark-icon://node/s-1/0x2a/64',
      'not a url at all',
    ];
    for (const url of bad) {
      expect(parseIconUrl(url).ok, `${url} was accepted`).toBe(false);
    }
  });

  it('answers a malformed URL with a 400 and never throws', async () => {
    const response = await iconResponse('driveshark-icon://node/bad', async () => ({
      kind: 'missing',
      reason: 'unreachable',
    }));
    expect(response.status).toBe(400);
  });

  it('answers a resolver that throws with a 500 rather than taking the process down', async () => {
    // `protocol.handle` reports a rejected handler as an unhandled main-process
    // error, and an icon is the least important thing in the window.
    const response = await iconResponse(iconSrc('s-1', 1, 32), async () => {
      throw new Error('boom');
    });
    expect(response.status).toBe(500);
  });

  it('caches an image hard and a miss not at all', async () => {
    const image = await iconResponse(iconSrc('s-1', 1, 32), async () => ({
      kind: 'image',
      bytes: new Uint8Array([1, 2, 3]),
      mime: 'image/png',
    }));
    expect(image.status).toBe(200);
    expect(image.headers.get('cache-control')).toContain('immutable');

    // ⚠️ A CACHED 404 WOULD SURVIVE THE THING THAT CAUSED IT BEING FIXED — the
    // classic "I granted Full Disk Access and it still shows nothing".
    const missing = await iconResponse(iconSrc('s-1', 1, 32), async () => ({
      kind: 'missing',
      reason: 'no icon',
    }));
    expect(missing.status).toBe(404);
    expect(missing.headers.get('cache-control')).toBe('no-store');
  });
});

// ---------------------------------------------------------------------------
// Byte narrowing
// ---------------------------------------------------------------------------

describe('byte counts crossing the boundary', () => {
  it('narrows a bigint that fits', () => {
    expect(toWireBytes(994_662_584_320n, 'capacity')).toBe(994_662_584_320);
    expect(toWireBytes(0n, 'zero')).toBe(0);
  });

  it('throws rather than rounding a bigint that does not fit', () => {
    // `Number(someBigint)` is silent and lossy past 2^53, and the value it
    // produces is still a perfectly plausible number of bytes. A disk tool that
    // quietly rounds is the failure AGENTS.md names.
    expect(() => toWireBytes(BigInt(Number.MAX_SAFE_INTEGER) + 1n, 'huge')).toThrow(/MAX_SAFE/);
  });

  it('refuses a negative residual rather than clamping it to zero', () => {
    // docs/scanner-contract.md: a negative residual is a double-count bug and
    // is surfaced loudly. The incumbent clamps, shows `hidden space: 0`, and
    // over-counts its own rows by ~17 GB with nothing on screen to say so.
    expect(() => toWireBytes(-1n, 'hidden')).toThrow(/never negative/);
    expect(() => toWireBytes(-1, 'hidden')).toThrow(/never negative/);
  });

  it('refuses a non-finite or fractional count', () => {
    expect(() => toWireBytes(Number.NaN, 'x')).toThrow();
    expect(() => toWireBytes(Number.POSITIVE_INFINITY, 'x')).toThrow();
    expect(() => toWireBytes(1.5, 'x')).toThrow();
  });

  it('names the field in the message, so a failure is diagnosable', () => {
    expect(() => toWireBytes(-1n, 'attributedBytes')).toThrow(/attributedBytes/);
  });
});
