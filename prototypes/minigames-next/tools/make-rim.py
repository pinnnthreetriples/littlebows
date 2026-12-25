#!/usr/bin/env python3
"""The watch of «Тапай, заводи» answers a tap with every part of its case on its own, so the case is taken apart: its bow, its neck and its rim.

    python3 tools/make-rim.py <the whole case, as tools/cut-watch.py saves it: 1513 px wide> <folder for the pictures>

`rl_wa_rope`: a quarter of the rim with one ruby in its middle, unrolled into a strip that goes on into itself: four of them make a ring that may turn (games/reels/windRim.ts).
`rl_wa_neck`: the neck with its scrolls and the shadow it throws on the rim; `rl_wa_bow`: the bow. Needs numpy, Pillow and scipy.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

# px of the whole case: the middle of the dial, where the bow is hinged, how far the rim reaches
CX, CY, HINGE, R0, R1 = 756, 1228, 414, 517, 743
QUARTER, PAD = 1160, 3
# where in the strip its end meets its beginning: along the groove between two strands, (px under the farthest edge, share of the strip)
SEAM = ((0, 0.954), (17, 0.954), (33, 0.931), (50, 0.907), (75, 0.875), (100, 0.843))
# px under the farthest edge of what lies nearer to the middle at the strip's beginning than at its end: nothing, nothing, the dark
# line under the rope, the bright one of the band, its inner edge
END, BEGIN = (0, 20, 110, 180, 226), (0, 20, 103, 167.5, 226)


def unroll(im: np.ndarray, a: np.ndarray, r: np.ndarray) -> np.ndarray:
    """`im` at the angles `a` (from the top, clockwise) and the distances `r`, the farthest first"""
    x, y = CX + np.sin(a)[None] * r[:, None], CY - np.cos(a)[None] * r[:, None]
    return np.stack([map_coordinates(im[..., c], [y, x], order=1) for c in range(4)], -1)


def like(im: np.ndarray, a0: float, near: float) -> float:
    """the angle near `near` (degrees) where the rope lies as it does at `a0`"""
    r, w = np.arange(700.0, 740.0), np.arange(-8, 8, 0.1)

    def rope(at: float) -> np.ndarray:
        p = unroll(im, np.radians(at + w), r)[..., :3].mean(-1)
        p -= p.mean()
        return p / np.sqrt((p * p).sum())

    to, a = np.arange(near - 8, near + 8, 0.05), rope(a0)
    return float(to[np.argmax([(rope(t) * a).sum() for t in to])])


def save(name: str, im: np.ndarray) -> None:
    a = im[..., 3:]
    rgb = np.where(a > 0.5, im[..., :3] * 255 / np.maximum(a, 0.5), 0)
    Image.fromarray(np.clip(np.concatenate([rgb, a], -1) + 0.5, 0, 255).astype(np.uint8)).save(Path(sys.argv[2]) / f"{name}.png")
    print(name, im.shape[1], im.shape[0])


def rim(im: np.ndarray) -> None:
    # a whole number of the rope's strands is the quarter with the right ruby: nothing hides it there
    a0 = 59.0
    a1 = like(im, a0, a0 + 90)
    print("the quarter:", a0, a1, "its ruby at", (90 - a0) / (a1 - a0))
    u = (np.arange(-PAD, QUARTER + PAD) + 0.5) / QUARTER
    r = np.arange(R1, R0, -1.0) - 0.5
    strip = unroll(im, np.radians(a0 + (a1 - a0) * u), r)
    before = unroll(im, np.radians(a0 + (a1 - a0) * (u - 1)), r)
    k = np.clip((u - 0.84) / 0.15, 0, 1)
    k = k * k * (3 - 2 * k)
    # towards its end it becomes what lies before its beginning, and its lines are led over to where they go on
    rows, cols = np.mgrid[0 : len(r), 0 : len(u)].astype(np.float32)
    lines = np.array(END)[:, None] * (1 - k) + np.array(BEGIN)[:, None] * k
    for p, at in ((strip, END), (before, BEGIN)):
        way = np.stack([np.interp(rows[:, i], lines[:, i], at) for i in range(len(u))], 1)
        p[:] = np.stack([map_coordinates(p[..., c], [way, cols], order=1, mode="nearest") for c in range(4)], -1)
    # the flat band softly, the rope at once: two strands laid one over another are mist
    seam = np.interp(rows[:, :1] + 0.5, *zip(*SEAM))
    k = np.where(rows > lines[2], k, np.clip((u - seam) / 0.005 + 0.5, 0, 1))[..., None]
    strip = strip * (1 - k) + before * k
    strip[:, -PAD:] = strip[:, PAD : 2 * PAD]
    strip[:, :PAD] = strip[:, -2 * PAD : -PAD]
    save("rl_wa_rope", strip)


def neck(im: np.ndarray) -> None:
    top, low, left, right = HINGE - 14, HINGE + 176, CX - 290, CX + 290
    y, x = np.mgrid[top:low, left:right].astype(np.float32)
    dx = np.abs(x - CX)
    off = np.hypot(dx, y - CY) - 738
    scroll = 1 - np.hypot((dx - 206) / 58, (y - 482) / 66)
    foot = np.minimum(134 - dx, 535 - y)
    keep = np.clip(np.maximum(np.maximum(off, scroll * 60), foot) + 0.5, 0, 1)
    part = im[top:low, left:right].copy()
    # the tip of the upper ruby lies on its foot: it belongs to the rim
    a, b = CX - left - 15, CX - left + 15
    for row in range(522 - top, 538 - top):
        t = np.linspace(0, 1, b - a)[:, None]
        part[row, a:b] = part[row, a - 1] * (1 - t) + part[row, b] * t
    part *= keep[..., None]
    # the shadow on what turns under it
    dark = gaussian_filter(np.roll(part[..., 3], 10, 0), 7) * 0.6 * np.clip((y - 470) / 40, 0, 1)
    shade = np.stack([dark * 0.22, dark * 0.06, dark * 0.03, dark], -1)
    save("rl_wa_neck", part + shade * (1 - part[..., 3:] / 255))


def main() -> None:
    im = np.asarray(Image.open(sys.argv[1]).convert("RGBA")).astype(np.float32)
    im[..., :3] *= im[..., 3:] / 255
    rim(im)
    neck(im)
    save("rl_wa_bow", im[4 : HINGE + 14, CX - 340 : CX + 340])


main()
