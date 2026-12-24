# The numbers of a win of «Барабаны» (games/reels/numerals.ts): python3 tools/make-sum.py [out folder]   (numpy, Pillow, scipy, fontTools, brotli)
#   rl_bw_d0..9: polished gold in violet enamel with a thin gold lip: the lesser wins and the first two shows of the great one;
#   rl_bw_e0..9: white gold in ruby enamel: «СУПЕРПРИЗ!»;
#   rl_bw_sm: a gold digit that runs too fast to be read; rl_ct_plus, rl_ct_pct: the signs beside them in «Лови шестерёнки», in the same gold;
#   rl_bw_b0..9: the body behind either: how deep the number is, and what it throws on the scene. Grey: the game gives it the colour of the show.
# The letters' own gilder (make-letters.py) paints the faces; here are their colours, the violet or ruby light from below and the depth.
# A box is 207x260 units with the number's middle 13.5 over its own; a body's box is bigger by PAD.
import importlib.util
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

HERE = pathlib.Path(__file__).resolve().parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "art"
spec = importlib.util.spec_from_file_location("letters", HERE / "make-letters.py")
L = importlib.util.module_from_spec(spec)
spec.loader.exec_module(L)

S, W, H, CAP, UP = 3, 207, 260, 169, 13.5
ENAMEL, RIM, BEVEL, DEPTH = 6.5, 4.2, 8.5, 30
PAD = (22, 12, 22, 46)
GOLD = {
    "CHOCOLATE": [(0, "#6a25c4"), (0.4, "#34108a"), (1, "#16053e")],
    "FACE": [(0, "#fffbd0"), (0.12, "#ffee86"), (0.34, "#ffd338"), (0.5, "#ffb41a"), (0.53, "#e8800a"), (0.7, "#ff9e14"), (0.88, "#ffcb48"), (1, "#fff0a0")],
    "bounce": (190, 60, 255),
}
WHITE = {
    "CHOCOLATE": [(0, "#ff3a62"), (0.4, "#c00a34"), (1, "#560218")],
    "FACE": [(0, "#ffffff"), (0.14, "#fffdf4"), (0.36, "#fff0d0"), (0.5, "#ffdca0"), (0.53, "#e8a066"), (0.68, "#ffc98a"), (0.86, "#fff0cc"), (1, "#ffffff")],
    "bounce": (255, 40, 110),
}
SIZES = {"d": 92, "e": 88, "b": 64}
# the signs: the box, units, how wide and high the sign itself is, how far its middle is over the box's own, how wide its picture is, css px
SIGNS = {"rl_ct_plus": ("+", 172, 260, (108, 108), 4.3, 76), "rl_ct_pct": ("%", 294, 260, (232, CAP), UP, 84)}


def glyph(ch, W=W, H=H, UP=UP, size=None):
    """its coverage in the middle of a wide empty field, S px a unit"""
    g = L.letter(ch, CAP * S)
    rows = np.where(g.max(1) > 0.5)[0]
    g = g[rows[0] : rows[-1] + 1]
    if size:
        g = np.asarray(Image.fromarray(g).resize((size[0] * S, size[1] * S), Image.LANCZOS))
    m = np.zeros((H * S * 2, W * S * 2), np.float32)
    y, x = round(H * S - UP * S - g.shape[0] / 2), round(W * S - g.shape[1] / 2)
    m[y : y + g.shape[0], x : x + g.shape[1]] = g
    return m, g.shape[1] / S


def cut(im, pad=(0, 0, 0, 0), W=W, H=H):
    x, y = W * S - W * S // 2, H * S - H * S // 2
    return im.crop((x - pad[0] * S, y - pad[1] * S, x + (W + pad[2]) * S, y + (H + pad[3]) * S))


def far(m):
    return nd.gaussian_filter(np.where(m > 0.5, nd.distance_transform_edt(m > 0.5), -nd.distance_transform_edt(m <= 0.5)), 1.2)


def face(m, look):
    L.CHOCOLATE, L.FACE = look["CHOCOLATE"], look["FACE"]
    im = L.gild(m, ENAMEL * S, 0, BEVEL * S, RIM * S)
    p = (im.height - m.shape[0]) // 2
    a = np.asarray(im.crop((p, p, p + m.shape[1], p + m.shape[0]))).astype(np.float32)
    d = far(m)
    gy = np.gradient(nd.gaussian_filter(np.clip(d, 0, BEVEL * S), 1.5))[0]
    # the light of the show from below, on the bevels that look down
    low = (np.clip(-gy, 0, 1) * L.edge(d) * np.clip(1.15 - d / (BEVEL * S), 0, 1))[..., None]
    a[..., :3] += (np.array(look["bounce"], np.float32) - a[..., :3]) * 0.62 * low
    # an engraved line on the flat, a hair of light under it
    for at, col, k in ((BEVEL + 3.6, (120, 40, 0), 0.34), (BEVEL + 4.8, (255, 255, 235), 0.4)):
        q = np.exp(-(((d - at * S) / (0.55 * S)) ** 2))[..., None] * k
        a[..., :3] += (np.array(col, np.float32) - a[..., :3]) * q
    return Image.fromarray(np.uint8(np.clip(a, 0, 255)))


def body(m):
    lip = far(m) + (ENAMEL + RIM) * S
    h, w = m.shape
    n, solid, deep = DEPTH * S, np.zeros((h, w), np.float32), np.ones((h, w), np.float32)
    front = L.edge(lip)
    # it goes back a little smaller, as seen from in front and over it
    for k in range(n, 0, -1):
        s = np.roll(L.edge(lip - 3.4 * S * k / n), k, 0)
        deep = np.where(s > 0.5, k / n, deep)
        solid = np.maximum(solid, s)
    gx = np.gradient(nd.gaussian_filter(solid, 5 * S))[1]
    v = 0.86 - 0.62 * deep + 9.0 * S * np.clip(gx, -0.03, 0.05)
    v += 0.6 * np.exp(-(((deep - 0.07) / 0.05) ** 2)) + 0.34 * np.exp(-(((deep - 0.93) / 0.05) ** 2))
    v = np.where(front > 0.5, 0.3, v)
    shade = np.clip(nd.gaussian_filter(np.maximum(solid, np.roll(solid, 9 * S, 0)), 6.5 * S) * 1.25, 0, 1) * 0.8
    im = np.zeros((h, w, 4), np.float32)
    L.over(im, np.array([0, 0, 0]), shade)
    L.over(im, np.repeat(np.clip(v, 0.05, 1)[..., None] * 255, 3, -1), solid)
    im[..., 3] *= 255
    return Image.fromarray(np.uint8(np.clip(im, 0, 255)))


def save(im, name, wide):
    im = im.convert("RGBA")
    pre = np.asarray(im).astype(np.float32)
    pre[..., :3] *= pre[..., 3:4] / 255
    small = np.stack([np.asarray(Image.fromarray(pre[..., k]).resize((wide * 3, round(wide * 3 * im.height / im.width)), Image.LANCZOS)) for k in range(4)], -1)
    small[..., :3] /= np.maximum(small[..., 3:4], 1) / 255
    Image.fromarray(np.uint8(np.clip(small, 0, 255))).save((OUT / "home" if name[:-1] == "rl_bw_d" or name in SIGNS else OUT) / f"{name}.png", optimize=True)


(OUT / "home").mkdir(parents=True, exist_ok=True)
runs = np.zeros((H * S, W * S, 4), np.float32)
for i in range(10):
    m, wide = glyph(str(i))
    print(i, round(wide), end="  ", flush=True)
    gold = cut(face(m, GOLD))
    save(gold, f"rl_bw_d{i}", SIZES["d"])
    save(cut(face(m, WHITE)), f"rl_bw_e{i}", SIZES["e"])
    save(cut(body(m), PAD), f"rl_bw_b{i}", SIZES["b"])
    # each as wide as the widest, or the smear is thin at its sides
    ink = gold.crop(gold.getbbox()).resize((188 * S, gold.getbbox()[3] - gold.getbbox()[1]))
    one = np.zeros_like(runs)
    x, y = (W * S - ink.width) // 2, gold.getbbox()[1]
    one[y : y + ink.height, x : x + ink.width] = np.asarray(ink)
    one[..., :3] *= one[..., 3:4] / 255
    runs += one / 10
runs = nd.gaussian_filter(runs, (26 * S, 1.5 * S, 0))
runs[..., :3] /= np.maximum(runs[..., 3:4], 1) / 255
runs[..., 3] = np.clip(runs[..., 3] * 1.7, 0, 255)
# it melts away at its top and its foot: a hard edge there is seen as a plate behind the number
ease = np.clip(np.minimum(np.arange(runs.shape[0]) + 0.5, runs.shape[0] - np.arange(runs.shape[0]) - 0.5) / (runs.shape[0] * 0.24), 0, 1)
runs[..., 3] *= (ease * ease * (3 - 2 * ease))[:, None]
save(Image.fromarray(np.uint8(np.clip(runs, 0, 255))), "rl_bw_sm", 40)
for name, (ch, w, h, size, up, css) in SIGNS.items():
    m, _ = glyph(ch, w, h, up, size)
    save(cut(face(m, GOLD), W=w, H=h), name, css)
print()
