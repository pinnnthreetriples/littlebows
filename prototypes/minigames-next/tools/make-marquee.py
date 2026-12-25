#!/usr/bin/env python3
"""The violet capsule of a coupon (games/reels/couponCaps.ts): python3 tools/make-marquee.py <folder>   (numpy, Pillow, scipy)

<folder> holds the painted parts of the console (console2/con2_*.png): they are big and not in the repository. Nothing is painted here. Units are the stage's, 1170 wide;
a picture is `K` px a unit. It writes art/home/rl_sc_cap.png.
"""
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = pathlib.Path(__file__).resolve().parent.parent
HOME, SRC = ROOT / "art/home", pathlib.Path(sys.argv[1])
K, FINE = 1.5, 3.0  # px a unit in the file, while it is made


def load(name):
    a = np.asarray(Image.open(SRC / name).convert("RGBa")).astype(np.float32) / 255
    return a


def on(v):
    return np.clip(v, 0, 1)


def over(low, top):
    """premultiplied over premultiplied"""
    return top + low * (1 - top[..., 3:])


def fitted(im, w, h):
    """as big as it stands in the fine drawing"""
    return np.asarray(Image.fromarray(np.uint8(on(im) * 255), "RGBa").resize((max(1, round(w)), max(1, round(h))), Image.LANCZOS)).astype(np.float32) / 255


def stamp(out, im, x, y, w, h, shade=0.0):
    """`im` w by h with its middle at x, y (px of the drawing); `shade`: how dark a soft shadow it throws"""
    p = fitted(im, w, h)
    pad = 24
    p = np.pad(p, ((pad, pad), (pad, pad), (0, 0)))
    if shade:
        s = np.zeros_like(p)
        s[..., 3] = np.roll(gaussian_filter(p[..., 3], 5), 7, 0) * shade
        s[..., 2] = s[..., 3] * 0.06
        p = over(s, p)
    x0, y0 = round(x - p.shape[1] / 2), round(y - p.shape[0] / 2)
    a, b, c, d = max(0, y0), max(0, x0), min(out.shape[0], y0 + p.shape[0]), min(out.shape[1], x0 + p.shape[1])
    out[a:c, b:d] = over(out[a:c, b:d], p[a - y0 : c - y0, b - x0 : d - x0])


def save(a, name, w, h, k=K):
    im = Image.fromarray(np.uint8(on(a) * 255), "RGBa").resize((round(w * k), round(h * k)), Image.LANCZOS)
    im.convert("RGBA").save(HOME / f"{name}.png", optimize=True)
    print(name, "units", round(w, 1), round(h, 1), "px", im.size)


def shadow(a, dy, soft, much):
    s = np.zeros_like(a)
    s[..., 3] = gaussian_filter(np.pad(a[..., 3], ((dy, 0), (0, 0)))[: a.shape[0]], soft) * much
    s[..., 2] = s[..., 3] * 0.05
    return over(s, a)


# ---- the capsule ----
def longer(im, w, h, end):
    """a capsule `w` by `h` units: its ends (`end` px of it) stay as they are, what is between them is drawn out"""
    k = h / im.shape[0]
    mid = im[:, end:-end]
    wide = round(w / k) - 2 * end
    return np.concatenate([im[:, :end], fitted(mid, wide, im.shape[0]), im[:, -end:]], 1)


def cap():
    """the capsule of the home's screen in the console's golden seat, a palm at each end"""
    seat, body = load("console2/con2_seat_bet.png"), np.asarray(Image.open(ROOT / "art/rl_cap_b.png").convert("RGBa")).astype(np.float32) / 255
    w, h, f, box = 806, 150, FINE, (930, 176)
    a = np.zeros((round(box[1] * f), round(box[0] * f), 4), np.float32)
    palm = load("console2/con2_orn.png")
    cx, cy = box[0] / 2 * f, 78 * f
    for side in (-1, 1):
        stamp(a, palm if side < 0 else palm[:, ::-1], cx + side * (w / 2 + 14) * f, cy, 84 * f, 84 * f, 0.5)
    inner = h * 195 / 221
    stamp(a, longer(seat, w, h, 400), cx, cy, w * f, h * f, 0.6)
    stamp(a, longer(body, w - h + inner, inner, 215), cx, cy, (w - h + inner) * f, inner * f)
    save(shadow(a, round(10 * f), 6 * f, 0.5), "rl_sc_cap", *box)


if __name__ == "__main__":
    cap()
