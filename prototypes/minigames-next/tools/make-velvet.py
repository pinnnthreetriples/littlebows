# The one velvet of «Барабаны» (src/games/reels/curtain.ts): python3 tools/make-velvet.py   (numpy and Pillow alone). The royal blue of the home screen, hung in narrow pleats of
# many widths that lean and lie over one another; a nap that is bright where the cloth turns away from the eye; the braid of the app's gold on its
# leading edge. The picture repeats down without a seam: every wave in it has a whole number of rounds, the braid a whole number of leaves.
import importlib.util
import pathlib

import numpy as np
from PIL import Image

from relief import GOLD  # the gold of the whole app

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "art/home/rl_velvet.png"
_spec = importlib.util.spec_from_file_location("show", HERE / "make-show.py")
_show = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_show)
blur, ramp = _show.blur, _show.ramp
W, H, CLOTH = 600, 1200, 528  # the cloth's share: the braid begins there
BLUE = [(0, "#020617"), (0.16, "#050f33"), (0.36, "#0a1c5c"), (0.56, "#112f90"), (0.74, "#1c45b8"), (0.9, "#446fdc"), (1, "#a3bffc")]
TAU = 2 * np.pi


def cloth():
    rng = np.random.default_rng(11)
    y, x = np.mgrid[0:H, 0:CLOTH].astype(float)
    # the folds' edges: no two are alike wide
    wide = rng.uniform(0.6, 1.5, 14)
    edge = np.concatenate([[0], np.cumsum(wide)])
    edge *= CLOTH / edge[-1]
    v = y / H * TAU
    # the whole hangs in slow waves, each fold has a sway of its own
    sway = sum(a * np.sin(n * v + p) for n, a, p in ((1, 8, 0.4), (2, 3.5, 2.1)))
    lines = []
    for i, e in enumerate(edge):
        own = 0 if i in (0, len(edge) - 1) else sum(rng.uniform(1.5, 5) * np.sin(n * v[:, 0] + rng.uniform(0, TAU)) for n in (1, 2))
        ends = min(e, CLOTH - e) / CLOTH * 6
        lines.append(e + (sway[:, 0] + own) * min(1, ends))
    out = np.zeros((H, CLOTH))
    deep = rng.uniform(0.72, 1, len(wide))
    for i in range(len(wide)):
        a, b = lines[i][:, None], lines[i + 1][:, None]
        u = (x - a) / np.maximum(b - a, 4)
        on = (u >= 0) & (u < 1)
        u = np.clip(u, 0, 1)
        # a pleat: it climbs softly out of the last one's shade, turns over on its crest and falls away steeply
        crest = 0.6 + 0.1 * np.sin(v + i * 1.7)
        up = np.where(u < crest, u / crest, (1 - u) / (1 - crest))
        body = np.sin(np.clip(up, 0, 1) * np.pi / 2) ** 1.15
        sheen = np.exp(-(((u - crest) / 0.13) ** 2)) * (0.6 + 0.4 * np.sin(2 * v + i * 2.3))
        back = np.exp(-(((u - 0.96) / 0.05) ** 2)) * 0.1
        fold = deep[i] * (0.13 + 0.56 * body + 0.27 * sheen + back)
        out = np.where(on, fold, out)
    # what lies over all the folds: the cloth is gathered, a few of them stand nearer
    big = 0.9 + 0.13 * np.sin(x / CLOTH * TAU * 2.5 + 0.7 * np.sin(v)) + 0.05 * np.sin(2 * v + x / 90)
    out = blur(out * big, (3, 1.1))
    # the nap: fine threads down, a soft mottle
    nap = blur(rng.normal(0, 1, (H + 80, CLOTH)), (14, 0.5))[40:-40]
    mottle = blur(rng.normal(0, 1, (H + 80, CLOTH)), (6, 3))[40:-40]
    # the picture's foot goes over into its head
    fade = np.clip((y - (H - 60)) / 60, 0, 1)
    for n in (nap, mottle):
        n[:] = n / n.std()
        n[:] = n * (1 - fade) + n[::-1] * fade
    out = out * (1 + 0.04 * nap) + 0.012 * mottle
    # under the braid the cloth is in the shade
    out *= 1 - 0.55 * np.exp(-(CLOTH - x) / 11)
    c = ramp(np.clip(out, 0, 1), BLUE)
    # the crests turn a little to rose on one side, the shade to blue: the same violet everywhere would be flat
    warm = np.clip(out - 0.45, 0, 1)[..., None]
    c = c + warm * np.array([34, -4, 6.0])
    return c


def leaf(y, x, cy, k, turn, long, wide):
    """a pointed leaf from its foot at (0, cy): how high its middle rib is, 0 outside"""
    s, co = np.sin(turn), np.cos(turn)
    u, w = (x * s - (y - cy) * co) / long, (x * co + (y - cy) * s) / wide
    half = np.sin(np.clip(u, 0, 1) * np.pi) ** 0.8
    r = np.clip(1 - np.abs(w) / np.maximum(half, 1e-3), 0, 1) * (u > 0) * (u < 1)
    return r * k


def braid():
    n, wide = 18, W - CLOTH
    pitch = H / n
    y, x = np.mgrid[0:H * 2, 0:wide * 2].astype(float) / 2
    X = x - wide / 2 - 1
    Y = np.mod(y, pitch) - pitch * 0.5
    h = np.zeros(X.shape)
    # two cords down the sides, each twisted; a thin one beside each
    for side in (-1, 1):
        r = np.abs(X - side * 27.5) / 7.2
        cord = np.sqrt(np.clip(1 - r * r, 0, 1))
        twist = 0.73 + 0.27 * np.sin((y * 0.62 + side * (X - side * 27.5) * 0.55) * 1.0 * (TAU / (0.62 * pitch / 6)) * 0.62)
        h = np.maximum(h, cord * twist)
        r = np.abs(X - side * 17.6) / 1.7
        h = np.maximum(h, 0.62 * np.sqrt(np.clip(1 - r * r, 0, 1)))
    leaves = np.zeros(X.shape)
    for turn, long, w, k in ((0, 25, 7.2, 1), (0.72, 22, 5.6, 0.9), (-0.72, 22, 5.6, 0.9)):
        leaves = np.maximum(leaves, leaf(Y, X, 12, k, turn, long, w))
    ball = np.sqrt(np.clip(1 - ((Y - 17) ** 2 + X ** 2) / 4.6 ** 2, 0, 1))
    leaves = np.maximum(np.sqrt(leaves), ball)
    h = np.maximum(h, leaves)
    m = np.clip(h * 5, 0, 1)
    gy, gx = np.gradient(blur(h, 1.0))
    lit = 0.17 + 0.47 * h - 2.1 * gx - 1.7 * gy
    lit += 0.06 * np.sin(y / H * TAU * 3 + 1)
    # amber where it turns away, the hard bright line of lacquer where it faces the light
    gold = ramp(np.clip(lit, 0, 1), GOLD)
    shine = np.clip((lit - 0.8) / 0.2, 0, 1)[..., None] * 0.35
    gold = gold * (1 - shine) + np.array([255, 253, 230.0]) * shine
    ground = ramp(np.clip(0.1 + 0.16 * (1 - np.abs(X) / 18), 0, 1), BLUE)
    dark = 1 - 0.75 * np.clip(blur(m, 2.4), 0, 1)
    c = ground * dark[..., None] * (1 - m[..., None]) + gold * m[..., None]
    return c.reshape(H, 2, wide, 2, 3).mean((1, 3))


if __name__ == "__main__":
    a = np.concatenate([cloth(), braid()], 1)
    rgb = Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    rgb.convert("RGBA").save(OUT, optimize=True)
    print(OUT.name, rgb.size, OUT.stat().st_size // 1024, "KiB", a[:, :CLOTH].mean((0, 1)).round())
