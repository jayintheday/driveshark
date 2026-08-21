#!/usr/bin/env python3
"""make-icon.py — regenerates the PLACEHOLDER app icon (build/icon.icns).

    python3 build/make-icon.py         # writes build/icon.icns, all ten sizes
    python3 build/make-icon.py --png   # also keeps the 1024px master to look at

Run from packages/app. Takes about four seconds.

The 1024px master and the ten-file .iconset are INTERMEDIATES and are deleted
once `iconutil` has consumed them. `build/` is a tracked directory that is not
gitignored, and a build product left loose in one is a file the next agent has
to decide about; the only thing this script is meant to leave behind is the
.icns that `electron-builder.yml` names.

⚠️ THIS ICON IS A PLACEHOLDER AND IS MEANT TO LOOK LIKE ONE. No mascot art
exists yet; the shipping icon replaces this file wholesale (docs/DISTRIBUTION.md
records that as a release precondition). What it must NOT be is missing or
generic: `electron-builder.yml` names `build/icon.icns` explicitly so that an
absent file is a build error rather than a silently generic Electron icon on
somebody's Dock.

Why a script rather than a committed 1024px master: the .icns is the build
input, and a binary blob nobody can regenerate is a blob nobody can adjust. This
file is 200 lines of arithmetic and no dependency — neither numpy nor Pillow is
installed on the build machine, so the PNG encoder here is written out longhand
against `zlib` from the standard library.

The motif is the product: a sunburst. A charcoal rounded-square tile
(`--surface-chart` #16130f, the chart well) carrying two rings of wedges in
lagoon cyan (`--accent` #3da8c9) at three depths, drawn with the same gaps a
real chart has. It reads as concentric rings at 16px, which is the size that
decides whether an icon is legible at all.
"""

from __future__ import annotations

import math
import struct
import sys
import zlib
from pathlib import Path

SIZE = 1024  # the master; every other size is a sips downsample of it.
SS = 3  # supersampling factor per axis (9 samples per pixel) for the edges.

# The tile. macOS Big Sur+ artwork does not fill its canvas: the rounded square
# sits inside a margin, and matching that is most of what stops a placeholder
# looking wrong beside the system's own icons.
TILE = 824  # the squircle's box within the 1024 canvas
RADIUS = 185  # corner radius, ~0.225 * TILE, the platform proportion

BG = (0x16, 0x13, 0x0F)  # --surface-chart, docs/design.md: the chart well
ACCENT = (0x3D, 0xA8, 0xC9)  # --accent, lagoon cyan

# Three depths of the one accent rather than three hues. The chart's own
# positional ramp is a design-owned decision and this placeholder deliberately
# does not pre-empt it; tinting one accent cannot collide with a ruling that has
# not been made yet.
DEPTHS = (1.0, 0.74, 0.5)

CENTRE = SIZE / 2.0
DISC_R = 78.0
RING_A = (108.0, 232.0)
RING_B = (262.0, 404.0)

# (start, extent) in degrees, clockwise from twelve o'clock — the direction a
# sunburst is read in. Extents are uneven on purpose: equal wedges read as a
# pie chart of nothing, and this app's whole subject is unequal shares.
WEDGES_A = ((0.0, 168.0, 0), (180.0, 96.0, 1), (288.0, 60.0, 2))
WEDGES_B = (
    (0.0, 96.0, 1),
    (108.0, 72.0, 0),
    (192.0, 60.0, 2),
    (264.0, 48.0, 1),
    (324.0, 24.0, 2),
)

# 12 degrees, not the 2 a real chart uses. At 16px a 2-degree gap on the outer
# ring is a fifth of a pixel: it does not survive the downsample, and the rings
# fuse into two solid donuts.
GAP = 12.0


def tile_coverage(x: float, y: float) -> float:
    """1.0 inside the rounded square, 0.0 outside, fractional on the edge."""
    half = TILE / 2.0
    qx = abs(x - CENTRE) - (half - RADIUS)
    qy = abs(y - CENTRE) - (half - RADIUS)
    outside = math.hypot(max(qx, 0.0), max(qy, 0.0))
    inside = min(max(qx, qy), 0.0)
    return 1.0 if outside + inside - RADIUS < 0.0 else 0.0


def wedge_depth(x: float, y: float) -> int | None:
    """Which accent depth covers this point, if any. None means bare tile."""
    dx = x - CENTRE
    dy = y - CENTRE
    r = math.hypot(dx, dy)

    if r <= DISC_R:
        return 0
    if RING_A[0] <= r <= RING_A[1]:
        ring = WEDGES_A
    elif RING_B[0] <= r <= RING_B[1]:
        ring = WEDGES_B
    else:
        return None

    # atan2(dx, -dy): zero at twelve o'clock, increasing clockwise, because y
    # grows downwards in image space.
    angle = math.degrees(math.atan2(dx, -dy)) % 360.0
    for start, extent, depth in ring:
        span = (angle - start) % 360.0
        if span < extent - GAP:
            return depth
    return None


def blend(depth: int) -> tuple[int, int, int]:
    """The accent at one depth, composited over the tile once, here."""
    a = DEPTHS[depth]
    return tuple(round(ACCENT[i] * a + BG[i] * (1.0 - a)) for i in range(3))


def render() -> bytearray:
    """RGBA8 rows, top to bottom. Alpha is the tile: outside it, nothing."""
    palette = [blend(d) for d in range(len(DEPTHS))]
    step = 1.0 / SS
    offsets = [(i + 0.5) * step for i in range(SS)]
    samples = SS * SS
    rows = bytearray()

    for py in range(SIZE):
        row = bytearray()
        ys = [py + o for o in offsets]
        for px in range(SIZE):
            xs = [px + o for o in offsets]
            covered = 0
            r_acc = g_acc = b_acc = 0
            for sy in ys:
                for sx in xs:
                    if tile_coverage(sx, sy) == 0.0:
                        continue
                    covered += 1
                    depth = wedge_depth(sx, sy)
                    colour = BG if depth is None else palette[depth]
                    r_acc += colour[0]
                    g_acc += colour[1]
                    b_acc += colour[2]
            if covered == 0:
                row += b"\x00\x00\x00\x00"
                continue
            # Premultiplied-safe: colour is the mean of the COVERED samples, so
            # a half-covered edge pixel keeps its own colour and loses only
            # alpha. Averaging over all samples instead would darken every
            # corner towards black, which is the classic halo.
            alpha = round(255 * covered / samples)
            row += bytes(
                (
                    round(r_acc / covered),
                    round(g_acc / covered),
                    round(b_acc / covered),
                    alpha,
                )
            )
        rows += b"\x00" + row  # PNG filter type 0 (None) for this scanline
    return rows


def write_png(path: Path, raw: bytes, width: int, height: int) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)  # 8-bit RGBA
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


# The ten entries an .icns needs. Missing one does not fail any build; it makes
# Finder or the Dock upscale a smaller bitmap at exactly that size, which looks
# like a rendering bug and is a packaging one.
ICONSET = (
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
)


def main() -> int:
    import shutil
    import subprocess

    here = Path(__file__).resolve().parent
    master = here / "icon.png"
    iconset = here / "icon.iconset"
    icns = here / "icon.icns"

    write_png(master, render(), SIZE, SIZE)

    iconset.mkdir(exist_ok=True)
    for name, px in ICONSET:
        subprocess.run(
            ["sips", "-z", str(px), str(px), str(master), "--out", str(iconset / name)],
            check=True,
            capture_output=True,
        )
    subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(icns)], check=True)

    shutil.rmtree(iconset)
    if "--png" not in sys.argv:
        master.unlink()

    print(f"wrote {icns} ({icns.stat().st_size} bytes, {len(ICONSET)} entries)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
