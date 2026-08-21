# DriveShark

A macOS disk-space visualizer. Pick a volume, scan it, and explore a zoomable
treemap with a hover-driven inspector — see what is eating the disk without
clicking through folders.

The scanner is original Swift, spawned per scan and gone when it finishes. There
is no cloud and nothing to phone home about. Source is public **so you can read
what walks your disk.**

A sibling app alongside Cast Gorilla. Pay once, no subscription. macOS 14 or
later, Apple silicon.

Two things it does that the paid incumbent does not:

- **Honest accounting.** Allocated sizes rather than apparent ones, a visible
  `hidden space` residual rather than a silent shortfall, and a disclosed
  imprecision where APFS clones cannot be told apart.
- **Real accessibility.** Full keyboard navigation and a VoiceOver-usable tree,
  not a chart that reads as four elements.

## Official builds

Source is **MIT** and free to clone, build, and modify.

The official macOS app — **DriveShark**, Developer ID signed, notarized, with
the bundled scanner — will be sold on **Gumroad only**. We do **not** publish
DMGs or other binaries on GitHub Releases.

- Source: <https://github.com/jayintheday/driveshark>
- Buy / download: `YOUR_GUMROAD_PRODUCT_URL` (product not created yet)
- Distribution rules: [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md)

Updates for customers are new Gumroad file versions (re-download from your
library). There is no in-app auto-updater yet.

## Requirements

- macOS 14+ on Apple Silicon. DriveShark does not run on Intel.
- Node 24+ and a Swift 6 toolchain to build from source.

## Quick start

```bash
git clone https://github.com/jayintheday/driveshark.git
cd driveshark
npm install
npx tsc -b
bash scripts/build-scanner.sh        # writes vendor/scanner/arm64/driveshark-scan (gitignored)
./vendor/scanner/arm64/driveshark-scan version
```

Scan a folder you do not mind inspecting. Snapshots are gitignored — never commit
them. The Node CLI does not yet wrap `scan`; the native binary does:

```bash
./vendor/scanner/arm64/driveshark-scan scan /tmp --out /tmp/example.dsks
```

The desktop app:

```bash
npm run dev -w packages/app
```

## The gate

```bash
npx tsc -b && npm run typecheck -w packages/app && npx vitest run && swift test --package-path packages/scanner
```

Root `tsc -b` does **not** cover `packages/app`.

## Layout

| Package | What it is |
|---|---|
| `packages/scanner` | Swift package producing `driveshark-scan`: one-shot CLI, no UI, no resident process. |
| `packages/engine` | Snapshot reader, treemap layout, hit test, scanner process control. Zero Electron, zero DOM. |
| `packages/cli` | `driveshark` — scan and inspect from a terminal. |
| `packages/app` | Electron shell. Carries the product version. |

## Documents

Start with [`AGENTS.md`](AGENTS.md) for contributors. [`docs/handoff.md`](docs/handoff.md)
is the shipped-state front door.

| | |
|---|---|
| [`docs/snapshot-format.md`](docs/snapshot-format.md) | The `.dsks` byte layout. Frozen. |
| [`docs/scanner-contract.md`](docs/scanner-contract.md) | Process model, NDJSON protocol, exit codes. Frozen. |
| [`docs/design.md`](docs/design.md) | Colour, type, motion. |
| [`docs/accessibility.md`](docs/accessibility.md) | Keyboard map, VoiceOver. |
| [`docs/DISTRIBUTION.md`](docs/DISTRIBUTION.md) | Source on GitHub; official DMGs on Gumroad only. |
| [`docs/EULA.md`](docs/EULA.md) | Terms of sale for the official build. The source stays MIT. |

## Licence

**MIT.** See [LICENSE](LICENSE) and [COPYRIGHT](COPYRIGHT).

The **DriveShark** name and icon identify the official product. MIT covers the
software; it does not grant trademark rights to ship a third-party build as
DriveShark.
