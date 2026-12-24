# «Лови шестерёнки» in white enamel and honey: python3 tools/make-gears.py   (numpy, Pillow, scipy). What it makes, all in art/:
#   rl_ct_gear1: the crowned gear (the plain one is rl_wd_gear, make-champagne.py's); rl_ct_glove: the glove's cuff. They are read as they were at the commit WAS,
#   so it can be run again. The words that stand on the stage (rl_ct_w*, rl_ct_h*): make-words.py.
import io
import pathlib
import subprocess

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as blur

HERE = pathlib.Path(__file__).resolve().parent
ART = HERE.parent / "art"
WAS = "b66e2cfa9"
IVORY = [(0, "#8a5a1e"), (0.07, "#d8b878"), (0.16, "#f4e4c0"), (0.36, "#fffaf0"), (0.7, "#ffffff")]
HONEY = [(0, "#5e2e06"), (0.22, "#b4701a"), (0.45, "#eab652"), (0.7, "#ffdf92"), (1, "#fff8dc")]


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


def was(name):
    raw = subprocess.run(["git", "show", f"{WAS}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)


def put(a, k, colour):
    a[..., :3] = a[..., :3] * (1 - k[..., None]) + colour * k[..., None]


def enamel(name, over=(0, 1e9, 0), stone=None):
    """what lies over a line (x and y of a point of it, its slope; px); `stone`: the box its great stone is looked for in, how big the new one is"""
    a = was(name)
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    here = (y < over[1] + (x - over[0]) * over[2]) * 1.0
    r, g, b = (a[..., i].copy() for i in range(3))
    # red, or its pink lights: honey, its own light and dark stretched over all of it
    red = np.clip((r - g * 1.9 - 16) / 30, 0, 1) * np.clip((b - g * 0.5 + 4) / 16, 0, 1) * np.clip((r - b * 1.1) / 14, 0, 1)
    red = np.maximum(red, np.clip((b - g * 0.84) / 14, 0, 1) * np.clip((r - g * 1.1) / 14, 0, 1)) * here
    k = np.clip(blur(red, 0.8) * 1.5, 0, 1)
    v = (r * 0.62 + g * 0.75 + b * 0.35) / 255
    lo, hi = np.percentile(v[k > 0.5], [3, 97])
    put(a, k, ramp((v - lo) / (hi - lo), HONEY))
    lum = (0.35 * r + 0.25 * g + 0.4 * b) / 255
    violet = np.clip((b - g - 14) / 26, 0, 1) * np.clip((b - r * 0.86) / 18, 0, 1) * here
    put(a, violet, ramp(lum, IVORY))
    edge = np.clip((a[..., 2] - a[..., 1] * 0.75) / 12, 0, 1) * (a[..., :3].max(-1) < 150) * here
    put(a, edge, np.array([112, 60, 14]) + (lum * 255)[..., None] * np.array([1, 0.7, 0.3]))
    if stone:
        (mx, my), box, R = stone
        ruby = (r > 110) & (g < 70) & (r > g * 2.6) & (np.abs(x - mx) < box) & (np.abs(y - my) < box)
        cx, cy = (np.percentile(q[ruby], 1) / 2 + np.percentile(q[ruby], 99) / 2 for q in (x, y))
        full = Image.new("RGBA", (w, h))
        full.paste(Image.fromarray(np.uint8(was("rl_gem"))).resize((R * 2, R * 2), Image.LANCZOS), (round(cx) - R, round(cy) - R))
        s, q = np.asarray(full).astype(float), np.hypot(x - cx, y - cy)
        deep = (1 - 0.45 * np.clip((q / R - 0.82) / 0.16, 0, 1) ** 2)[..., None]  # it sits deep in its collar
        put(a, np.clip(R - 2 - q, 0, 1) * s[..., 3] / 255, np.clip(s[..., :3] * 1.08, 0, 255) * deep)
    Image.fromarray(np.uint8(np.clip(a, 0, 255))).save(ART / f"{name}.png", optimize=True)


enamel("rl_ct_gear1", stone=((276, 355), 105, 88))
enamel("rl_ct_glove", over=(232, 70, 0.574))
