# The little window of a won video in «Барабаны» (games/reels/video/): python3 tools/make-video-frame.py   (numpy, Pillow)
# rl_fm_frame: a slim gold rim and, within it, a dark groove where the line of the time runs. rl_fm_timer: the round the number stands in.
# Their gold is the medals' own (rl_fm_keep): every point of a rim takes the colour the medal's ring has where it faces the same way.
# The sizes are design/parts/reelsVideo.ts `gate` and `clock`, one pixel a unit (the round two).
import pathlib

import numpy as np
from PIL import Image

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
MEDAL = np.asarray(Image.open(ART / "rl_fm_keep.png").convert("RGBA"), float)[..., :3]
MID, OUT, RING = 239.5, 236.0, 31.0  # the medal: its middle, its ring's outer radius and width, px
SIDE, OPEN, GROOVE, RIM, CORNER = 864, 366, 22, 38, 84
LAP = 5  # the groove lies this far over the picture's edge, so no seam shows
ROUND, ROUND_RIM = 472, 44


def gold(nx, ny, depth):
    """the medal's gold for a point whose rim faces (nx, ny), `depth` 0 (outer edge) .. 1 (inner)"""
    r = OUT - np.clip(depth, 0, 1) * RING
    x, y = MID + nx * r, MID + ny * r
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = (x - x0)[..., None], (y - y0)[..., None]
    a, b, c, d = MEDAL[y0, x0], MEDAL[y0, x0 + 1], MEDAL[y0 + 1, x0], MEDAL[y0 + 1, x0 + 1]
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v


def rounded(size, half, r):
    """how far a point is out of a rounded square, and which way its edge faces"""
    c = np.arange(size) + 0.5 - size / 2
    x, y = np.meshgrid(c, c)
    qx, qy = np.abs(x) - (half - r), np.abs(y) - (half - r)
    ox, oy = np.maximum(qx, 0), np.maximum(qy, 0)
    d = np.hypot(ox, oy) + np.minimum(np.maximum(qx, qy), 0) - r
    side = (ox == 0) & (oy == 0)
    ox, oy = np.where(side, qx > qy, ox), np.where(side, qx <= qy, oy)
    n = np.maximum(np.hypot(ox, oy), 1e-6)
    return d, ox / n * np.sign(x), oy / n * np.sign(y), x, y


def cover(d):
    return np.clip(0.5 - d, 0, 1)


def mix(a, b, k):
    return a * (1 - k[..., None]) + b * k[..., None]


def save(rgb, alpha, name):
    Image.fromarray(np.uint8(np.clip(np.dstack([rgb, alpha * 255]), 0, 255))).save(ART / name, optimize=True)


def frame():
    half = OPEN + GROOVE + RIM
    d, nx, ny, _, _ = rounded(SIDE, half, CORNER + GROOVE + RIM)
    inner = d + RIM  # 0 where the gold ends and the groove begins
    k = np.clip(inner / -GROOVE, 0, 1)
    # the groove: deepest under the gold
    groove = mix(np.full((SIDE, SIDE, 3), [16.0, 3, 38]), np.full((SIDE, SIDE, 3), [52.0, 14, 92]), k)
    rgb = mix(groove, gold(nx, ny, -d / RIM), 1 - cover(inner))
    save(rgb, cover(d) * np.clip((inner + GROOVE + LAP) / LAP, 0, 1), "rl_fm_frame.png")


def timer():
    r = ROUND / 2 - 2
    d, nx, ny, _, y = rounded(ROUND, r, r)
    inner, v = d + ROUND_RIM, np.clip(y / r / 2 + 0.5, 0, 1)
    face = np.stack([np.interp(v, [0, 0.45, 1], c) for c in ([92, 50, 34], [20, 8, 5], [158, 98, 70])], -1)
    face *= (1 - 0.6 * np.exp(np.minimum(inner, 0) / 12))[..., None]  # the rim's shadow on it
    save(mix(face, gold(nx, ny, -d / ROUND_RIM), 1 - cover(inner)), cover(d), "rl_fm_timer.png")


frame()
timer()
