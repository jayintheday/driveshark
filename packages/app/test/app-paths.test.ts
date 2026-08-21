/**
 * app-paths.test.ts — the packaging invariants.
 *
 * Everything here checks agreement between files that CANNOT check each other:
 * a YAML build config, an XML entitlements plist, a TypeScript constant, a
 * Swift-adjacent path in the engine, and a Markdown table in AGENTS.md. They
 * live in five languages, nothing imports anything, and every one of the
 * failures below is invisible until either a ~20-minute signed build dies or a
 * customer's first scan does.
 *
 * ⚠️ THIS IS THE CHEAP HALF OF PACKAGING VERIFICATION, AND IT IS NOT THE WHOLE
 * OF IT. A green run here proves the configuration is internally consistent. It
 * proves nothing about codesign, notarization or stapling, none of which have
 * been run for DriveShark yet — those are the orchestrator's, with the user's
 * keychain, and docs/DISTRIBUTION.md is the sequence.
 *
 * `scanner-paths.ts` is deliberately NOT imported: it sets DRIVESHARK_SCANNER as
 * an import-time side effect and reads `app.isPackaged`, and `electron` has no
 * meaningful export outside an Electron process. It is read as TEXT here, which
 * is the honest way to assert a constant that a runtime test cannot reach.
 */

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const at = (rel: string): string => path.join(HERE, rel);
const read = (rel: string): string => readFileSync(at(rel), 'utf8');

const BUILDER_YML = '../electron-builder.yml';
const ENTITLEMENTS = '../build/entitlements.mac.plist';
const ICNS = '../build/icon.icns';

/**
 * The region AMFI actually parses: everything up to the REAL `</plist>` tag.
 *
 * ⚠️ NOT `indexOf('</plist>')`, AND THIS BUG WAS LIVE IN THIS FILE FOR ONE
 * RUN. The entitlements header explains the trap, and to explain it, it names
 * the closing tag inside a comment. A plain `indexOf` therefore stopped at that
 * MENTION on line 23 — so the guard below was checking the first 23 lines and
 * silently skipping every per-key comment in the `<dict>`, which is exactly
 * where BooksyBear's real failure was (its line 62). The test passed, the
 * mutation that should have failed it did not, and the assertion was worthless
 * in precisely the region it exists to protect.
 *
 * ⚠️ THE SAME BUG IS PRESENT IN BOOKSYBEAR'S `test/app-paths.test.ts` TODAY.
 * Its plist header gained the phrase "below `</plist>`" in the same commit that
 * fixed the AMFI bug, after the test had been verified against the broken file
 * — so the verification that proved it catches line 62 predates the text that
 * stopped it doing so. Worth porting this fix back; flagged in the report.
 *
 * So: walk the document, skip comment bodies, and return the first `</plist>`
 * that is real markup rather than prose about markup.
 */
function amfiParsedRegion(xml: string): string {
  for (let i = 0; i < xml.length; ) {
    if (xml.startsWith('<!--', i)) {
      const end = xml.indexOf('-->', i + 4);
      i = end === -1 ? xml.length : end + 3;
      continue;
    }
    if (xml.startsWith('</plist>', i)) return xml.slice(0, i);
    i += 1;
  }
  throw new Error('entitlements.mac.plist has no </plist> outside a comment');
}

/**
 * Lines inside a comment body, in the given region, carrying a double hyphen.
 *
 * Checks comment BODIES rather than raw lines, because that is the actual XML
 * rule: `--` is forbidden inside comment content, and `<!--` / `-->` are the
 * delimiters, not content. A line-level regex has to special-case the
 * delimiters and gets multi-line comments subtly wrong.
 */
function doubleHyphenOffenders(region: string): string[] {
  const offenders: string[] = [];
  for (const match of region.matchAll(/<!--([\s\S]*?)-->/g)) {
    const body = match[1] ?? '';
    if (!body.includes('--')) continue;
    const firstLine = region.slice(0, match.index).split('\n').length;
    body.split('\n').forEach((line, k) => {
      if (line.includes('--')) offenders.push(`${firstLine + k}: ${line.trim()}`);
    });
  }
  return offenders;
}

describe('the packaging files exist at all', () => {
  // ⚠️ FIRST, AND LOUDLY. Every other assertion in this file reads one of
  // these, and a `readFileSync` ENOENT inside a describe block reports as a
  // collection error with a stack trace — technically a failure, but one that
  // reads like a broken test rather than a missing build input. Absent
  // packaging config does not fail `npm run dist`; it makes electron-builder
  // fall back to its own defaults, including a DEFAULTED appId. And
  // co.driveshark.app is the TCC identity: a bundle built under the wrong one
  // orphans the user's Full Disk Access grant onto an app that no longer
  // exists, which they can neither notice nor debug.
  it.each([
    ['electron-builder.yml', BUILDER_YML],
    ['build/entitlements.mac.plist', ENTITLEMENTS],
    ['build/icon.icns', ICNS],
  ])('%s is present', (name, rel) => {
    expect(existsSync(at(rel)), `packages/app/${name} is missing`).toBe(true);
  });
});

describe('packaging invariants', () => {
  const builderYml = read(BUILDER_YML);
  const entitlements = read(ENTITLEMENTS);
  const scannerPaths = read('../src/main/scanner-paths.ts');
  const engineBinary = read('../../engine/src/scanner/binary.ts');
  const agents = read('../../../AGENTS.md');

  /**
   * electron-builder.yml with its comment lines removed.
   *
   * The comments in that file explain the traps it defends against, so they
   * legitimately contain the very strings some assertions want to prove ABSENT
   * — "a universal or x64 artifact would ship a sidecar that cannot run" is
   * prose, not configuration, and so is the whole paragraph telling you never
   * to prefix the identity with "Developer ID Application:". Asserting against
   * the raw text would make this suite fail on its own documentation, which
   * teaches exactly the wrong lesson: delete the comment to make the test pass.
   */
  const config = builderYml
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');

  /** A value out of AGENTS.md's "identity constants, never to move" table. */
  const constant = (label: string): string => {
    const row = new RegExp(`^\\|\\s*${label}\\s*\\|\\s*(.+?)\\s*\\|`, 'm').exec(agents);
    if (!row?.[1]) throw new Error(`AGENTS.md has no identity-constants row for "${label}"`);
    return row[1].replace(/`/g, '').trim();
  };

  describe('the scanner lands where three other files expect it', () => {
    it('copies the binary to the Resources subdirectory the app resolves', () => {
      // `scanner-paths.ts` joins process.resourcesPath + BUNDLED_DIR +
      // BINARY_NAME; the engine hardcodes the same pair as
      // PACKAGED_RELATIVE_PATH; electron-builder copies to `to:`. All three
      // must say "scanner". docs/scanner-contract.md freezes the path.
      //
      // ⚠️ THERE IS NO PATH FALLBACK, deliberately — so a drift here is not a
      // degraded app, it is a hard spawn error on the customer's first scan,
      // and it cannot be reproduced on any machine that has a development
      // build lying around.
      expect(scannerPaths).toContain("const BUNDLED_DIR = 'scanner'");
      expect(scannerPaths).toContain("const BINARY_NAME = 'driveshark-scan'");
      expect(engineBinary).toContain("SCANNER_EXECUTABLE = 'driveshark-scan'");
      expect(engineBinary).toMatch(/PACKAGED_RELATIVE_PATH = join\('scanner', SCANNER_EXECUTABLE\)/);

      expect(config).toMatch(/^\s+to:\s*scanner\s*$/m);
      expect(config).toMatch(/from:\s*\.\.\/\.\.\/vendor\/scanner\/arm64\s*$/m);
    });

    it('signs the nested Mach-O, naming it from the bundle root', () => {
      // ⚠️ LOAD-BEARING, NOT BELT AND BRACES: an unsigned nested Mach-O fails
      // notarization outright. This is Cast Gorilla's case (a bare executable
      // dropped into Resources), not BooksyBear's — BooksyBear needs no
      // `binaries` list because its payload is an app BUNDLE, which
      // electron-builder walks and re-signs recursively on its own. A loose
      // binary from extraResources is not walked, and the build says nothing.
      expect(config).toMatch(/^\s+binaries:\s*$/m);
      expect(config).toMatch(/^\s+-\s*Contents\/Resources\/scanner\/driveshark-scan\s*$/m);

      // Relative paths here resolve against the .app root, so anything that
      // does not start with `Contents/` silently signs nothing
      // (app-builder-lib MacTargetHelper.buildSignOptions).
      const binaries = /binaries:\n((?:\s+-\s*.+\n)+)/.exec(config)?.[1] ?? '';
      for (const entry of binaries.split('\n').filter(Boolean)) {
        expect(entry.replace(/^\s*-\s*/, '')).toMatch(/^Contents\//);
      }
    });
  });

  describe('the identity constants match AGENTS.md, which owns them', () => {
    it('carries the appId that IS the TCC identity', () => {
      // Changing this orphans every user's Full Disk Access grant. AGENTS.md:
      // "It is not a string to tidy, prefix, namespace or align with anything."
      expect(constant('appId')).toBe('co.driveshark.app');
      expect(config).toMatch(/^appId:\s*co\.driveshark\.app\s*$/m);
    });

    it('carries the product name and the utilities category', () => {
      expect(config).toMatch(new RegExp(`^productName:\\s*${constant('productName')}\\s*$`, 'm'));
      expect(config).toMatch(/^\s+category:\s*public\.app-category\.utilities\s*$/m);
    });

    it('sets the minimum macOS version AGENTS.md fixes', () => {
      // AGENTS.md says 14; Info.plist wants 14.0.0. Compare the major, so the
      // two spellings cannot drift apart without this failing.
      const declared = /LSMinimumSystemVersion:\s*(\d+)\.\d+\.\d+/.exec(config)?.[1];
      expect(declared, 'electron-builder.yml has no LSMinimumSystemVersion').toBeDefined();
      expect(declared).toBe(constant('Minimum macOS'));
    });

    it('commits no signing identity — the builder supplies it', () => {
      // ⚠️ THE IDENTITY IS NOT A PROPERTY OF THIS SOURCE TREE, it is a property
      // of whoever is building. Official builds pass `CSC_NAME` in the
      // environment; a contributor either lets electron-builder auto-discover
      // their own Developer ID or sets CSC_IDENTITY_AUTO_DISCOVERY=false for an
      // unsigned local build. A committed `identity:` would make every
      // contributor's build reach for a certificate they do not have.
      expect(config).not.toMatch(/^\s*identity:/m);
      expect(constant('Signing identity')).toContain('CSC_NAME');

      // ⚠️ THE TWO TOOLS DISAGREE AND BOTH ARE RIGHT. `checkPrefix()` in
      // app-builder-lib throws InvalidConfigurationError if `CSC_NAME` starts
      // with a known certificate prefix; raw `codesign` requires that exact
      // prefix. Each fails unhelpfully on the other's form, and the DMG is
      // signed by hand with the prefixed spelling after the build.
      expect(config).not.toContain('Developer ID Application:');
    });

    it('pins arm64 only, matching a scanner that has one slice', () => {
      // `build-scanner.sh` gate (b) asserts exactly one arm64 slice, so a
      // universal or x64 artifact would ship a sidecar that cannot run.
      expect(config).toMatch(/arch:\s*\n\s*-\s*arm64/);
      expect(config).not.toContain('x64');
      expect(config).not.toContain('universal');
      expect(constant('Architecture')).toBe('arm64 only');
    });
  });

  describe('the settings that make a build shippable', () => {
    it('blocks accidental publishing of binaries', () => {
      // docs/DISTRIBUTION.md rule 1: DMGs go to Gumroad and nowhere else.
      // `null` blocks an --publish even with a GH_TOKEN in the environment.
      expect(config).toMatch(/^publish:\s*null\s*$/m);
    });

    it('turns on the hardened runtime, notarization, and both entitlement legs', () => {
      // ⚠️ `notarize: true` FAILS OPEN. With no credentials in the environment
      // electron-builder logs `skipped macOS notarization` at WARN and exits 0
      // with an un-notarized bundle that installs fine here and is refused by
      // Gatekeeper on a clean Mac. This asserts the setting is present; only
      // the log grep in docs/DISTRIBUTION.md can prove it ran.
      expect(config).toMatch(/^\s+hardenedRuntime:\s*true\s*$/m);
      expect(config).toMatch(/^\s+notarize:\s*true\s*$/m);
      expect(config).toMatch(/^\s+entitlements:\s*build\/entitlements\.mac\.plist\s*$/m);
      expect(config).toMatch(/^\s+entitlementsInherit:\s*build\/entitlements\.mac\.plist\s*$/m);
    });

    it('pins the exact Electron version in ONE place, package.json', () => {
      // The caret was dropped at the Phase 4 close, so package.json is the one
      // copy and electron-builder.yml carries no electronVersion key (its
      // predecessor test explains why the key ever existed: builder resolves
      // from <projectDir>/node_modules, which workspaces hoists away, and it
      // refuses a range). This asserts both halves of the new arrangement:
      // the declared version is exact, matches the installed one, and the yml
      // has not regrown a second copy.
      const pkg = JSON.parse(read('../package.json')) as {
        devDependencies: Record<string, string>;
      };
      const declared = pkg.devDependencies['electron'];
      expect(declared).toMatch(/^\d+\.\d+\.\d+$/);

      const installed = JSON.parse(read('../../../node_modules/electron/package.json')) as {
        version: string;
      };
      expect(declared).toBe(installed.version);
      expect(/^electronVersion:/m.test(config)).toBe(false);
    });

    it('claims no capability this app does not have', () => {
      // ⚠️ electron-builder's DEFAULT Info.plist ships boilerplate usage
      // strings for the camera, the microphone, Bluetooth and audio capture.
      // They land in the bundle unless `extendInfo` sets them to null, which is
      // how app-builder-lib spells "delete this key".
      //
      // DriveShark has no media code at all, and a permission dialog reading
      // "This app needs access to the camera" from a disk visualizer is the
      // product's own honesty argument failing one layer down — in front of the
      // user, at the exact moment they are deciding whether to trust it with
      // every file they own.
      //
      // So: every usage string in the config is either one of the four folder
      // sentences, or explicitly suppressed. A new one cannot appear silently.
      const FOLDER_STRINGS = [
        'NSDesktopFolderUsageDescription',
        'NSDocumentsFolderUsageDescription',
        'NSDownloadsFolderUsageDescription',
        'NSRemovableVolumesUsageDescription',
      ];
      const declared = [...config.matchAll(/^\s+(NS\w*UsageDescription):\s*(.+?)\s*$/gm)];
      expect(declared.length, 'no usage descriptions found at all').toBeGreaterThan(0);

      for (const [, key, value] of declared) {
        if (FOLDER_STRINGS.includes(key!)) {
          expect(value, `${key} should be a sentence`).toMatch(/^".+"$/);
        } else {
          expect(value, `${key} is neither a folder string nor suppressed`).toBe('null');
        }
      }

      // And the four we do want are all accounted for.
      expect(declared.map(([, key]) => key)).toEqual(expect.arrayContaining(FOLDER_STRINGS));
    });

    it('names the icon explicitly, so a missing one is a build error', () => {
      // Left to `buildResources` auto-discovery, a missing or misnamed icon is
      // a silently generic Electron icon on somebody's Dock rather than a
      // failure. Naming it makes electron-builder throw.
      expect(config).toMatch(/^\s+icon:\s*build\/icon\.icns\s*$/m);
    });

    it('ships an .icns carrying all ten sizes', () => {
      // A missing size is not a build failure: it makes Finder or the Dock
      // upscale a smaller bitmap at exactly that size, which looks like a
      // rendering bug and is a packaging one. Walk the chunk table rather than
      // trusting the file's existence.
      const icns = readFileSync(at(ICNS));
      expect(icns.subarray(0, 4).toString('latin1')).toBe('icns');
      expect(icns.readUInt32BE(4)).toBe(icns.length);

      const chunks: string[] = [];
      for (let off = 8; off < icns.length; ) {
        chunks.push(icns.subarray(off, off + 4).toString('latin1'));
        const size = icns.readUInt32BE(off + 4);
        expect(size, 'malformed .icns chunk length').toBeGreaterThan(7);
        off += size;
      }
      expect(chunks.filter((t) => t.startsWith('ic'))).toHaveLength(10);
    });
  });

  describe('the four folder-usage strings', () => {
    // ⚠️ TCC PROMPTS FOR THESE FOLDERS INDEPENDENTLY OF FULL DISK ACCESS, and a
    // missing string is not a missing prompt — it is a silent EPERM. In THIS
    // app that is worse than a crash: unreadable bytes become `hidden space`,
    // so an unreadable Documents folder renders as a large, plausible, entirely
    // wrong arc. A number that looks measured and was not.
    const REQUIRED = [
      'NSDesktopFolderUsageDescription',
      'NSDocumentsFolderUsageDescription',
      'NSDownloadsFolderUsageDescription',
      'NSRemovableVolumesUsageDescription',
    ];

    it.each(REQUIRED)('%s is present and says what DriveShark does', (key) => {
      const value = new RegExp(`^\\s+${key}:\\s*"(.+)"\\s*$`, 'm').exec(config)?.[1];
      expect(value, `${key} is missing from extendInfo`).toBeDefined();
      expect(value).toContain('DriveShark');
      expect(value?.trim().endsWith('.')).toBe(true);
    });

    it('keeps every one of them emoji-free', () => {
      // AGENTS.md rules zero emoji in anything user-facing, absolutely. These
      // four are as user-facing as a string gets: macOS renders them inside a
      // system permission dialog, at the exact moment the user is deciding
      // whether to trust this app with their disk. The warning sign that the
      // same rule permits in code comments is NOT permitted here, which is why
      // the range below deliberately covers it.
      const PICTOGRAPHIC =
        /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
      for (const key of REQUIRED) {
        const value = new RegExp(`^\\s+${key}:\\s*"(.+)"\\s*$`, 'm').exec(config)?.[1] ?? '';
        expect(PICTOGRAPHIC.test(value), `${key} contains a pictographic character`).toBe(false);
      }
    });
  });

  describe('entitlements: two keys, and four deliberate absences', () => {
    const keys = [...entitlements.matchAll(/<key>([^<]+)<\/key>/g)].map((m) => m[1]);

    // The two halves of the file, split at the real closing tag. Everything
    // above is what AMFI reads and what codesign embeds; everything below is
    // the evidence, which AMFI ignores and may therefore quote flags freely.
    const parsed = amfiParsedRegion(entitlements);
    const footer = entitlements.slice(parsed.length);

    it('grants exactly the two things Electron needs and nothing else', () => {
      // Every key is a security exception, so it must name a concrete thing in
      // THIS app. Both of these are Chromium's, not DriveShark's — a disk
      // visualizer needs no capability the OS does not already hand every
      // process.
      expect(keys).toEqual([
        'com.apple.security.cs.allow-jit',
        'com.apple.security.cs.allow-unsigned-executable-memory',
      ]);
    });

    it.each([
      // The one that differs from BooksyBear. Our sidecar is OUR signature
      // linking only system frameworks, and it is SPAWNED rather than loaded,
      // so library validation has nothing to object to. ⚠️ If it ever does,
      // the symptom is an instant SIGKILL with no log at all — establish what
      // was rejected before widening this, because with the key set ANY dylib
      // can load into a process that reads the user's entire disk.
      'com.apple.security.cs.disable-library-validation',
      // Never. The product reads arbitrary paths; a sandbox is a promise not
      // to. This forecloses the App Store, knowingly (the plist says why).
      'com.apple.security.app-sandbox',
      // Governs DYLD_* only. DRIVESHARK_SCANNER is an ordinary env var and
      // propagates to children untouched. `grep -rn "DYLD_"` finds nothing.
      'com.apple.security.cs.allow-dyld-environment-variables',
      // "Open in Terminal" is `open -a Terminal`, which sends no Apple event.
      'com.apple.security.automation.apple-events',
    ])('does not grant %s', (banned) => {
      expect(parsed).not.toContain(`<key>${banned}</key>`);
    });

    it('records the evidence for each absence below the plist', () => {
      // The absences are the argument, and an argument nobody can find gets
      // re-added from a template on the next agent's first day.
      expect(footer).toContain('DELIBERATELY ABSENT');
      for (const banned of [
        'disable-library-validation',
        'app-sandbox',
        'allow-dyld-environment-variables',
        'automation.apple-events',
      ]) {
        expect(footer).toContain(banned);
      }
    });

    it('has no double hyphen in any comment above </plist>', () => {
      // THE TRAP THIS EXISTS FOR: a double hyphen inside an XML comment is
      // forbidden by XML itself, and Apple's AMFI parser is the only tool in
      // the chain that enforces it. Quoting a command line flag in backticks is
      // enough to do it. The whole signed build then dies at codesign with
      // `AMFIUnserializeXML: syntax error near line N`, ~20 minutes in.
      //
      // ⚠️ `plutil -lint` PASSES the broken file — it discards comments before
      // validating — so nothing else in this repo can catch it. That is why a
      // string assertion is doing a parser's job here. Verified in BooksyBear
      // by five minimal probes: content after `</plist>` is the only region
      // AMFI ignores, and moving comments above `<plist>` does NOT help.
      expect(doubleHyphenOffenders(amfiParsedRegion(entitlements))).toEqual([]);
    });
  });
});
