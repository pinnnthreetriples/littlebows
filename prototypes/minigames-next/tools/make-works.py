# The clockwork behind the watch of «Тапай, заводи»: python3 tools/make-works.py <folder with disc1.png, rings.json, deb_*.png and wd2_cap.png>   (numpy, Pillow, scipy)
# `rl_wa_rings`: the painted disc of eight rings, unrolled into one strip. The angle runs along it (half a turn: the other half is the same; of the numerals the first six), the logarithm of the radius up it, so
# that nothing is ever drawn out and the strip goes on into itself on all sides: the shader cuts from it the rings behind the watch and an endless tunnel (src/design/parts/reelsWorks.ts, where the `edges` it prints go).
# `rl_wa_star|moon|cog|ruby|loz` and `shard|half|screw|coil`: its loose stones and what breaks off it, out of the painted cards, the crown and deb_*.png.
import json
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, binary_fill_holes, gaussian_filter, label, map_coordinates

ART = pathlib.Path(__file__).resolve().parent.parent / "art" / "home"
SRC = pathlib.Path(sys.argv[1])
W, H, TAU = 2048, 1024, 2 * np.pi
# drawn so many times larger, then drawn together
FINE = 2
# the inner rings are painted small: a whole turn of them goes along the strip, so that they stay as sharp as the rest
WHOLE = ("amethyst", "rubies", "inner")


def read(path):
    """premultiplied, 0..1"""
    a = np.asarray(Image.open(path).convert("RGBA"), np.float32) / 255
    a = a.copy()
    a[..., :3] *= a[..., 3:]
    return a


def save(name, a, size):
    rgb = np.clip(a[..., :3] / np.maximum(a[..., 3:], 1e-3), 0, 1)
    im = Image.fromarray((np.dstack([rgb, np.clip(a[..., 3], 0, 1)]) * 255 + 0.5).astype(np.uint8))
    im.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA").save(ART / f"{name}.png")


def unroll(a, mid, r0, r1, turn, height):
    """the ring r0..r1 of a picture, r1 on top: `turn` of its whole round along the strip"""
    t = (np.arange(W * FINE, dtype=np.float32) + 0.5) / (W * FINE) * turn * TAU
    r = r1 * (r0 / r1) ** ((np.arange(height, dtype=np.float32) + 0.5) / height)
    at = [mid[1] - np.cos(t)[None] * r[:, None] - 0.5, mid[0] + np.sin(t)[None] * r[:, None] - 0.5]
    return np.dstack([map_coordinates(a[..., i], at, order=1, mode="constant") for i in range(4)])


def under(b, deep=0.5, soft=13 * FINE):
    """the ring outside of it stands nearer to the eye: its shadow falls on this one"""
    y = np.arange(b.shape[0], dtype=np.float32) + 0.5
    b[..., :3] *= (1 - deep * np.exp(-y / soft))[:, None, None]
    return b


def strip():
    list_ = json.loads((SRC / "rings.json").read_text())["disc1"]
    a, rings = read(SRC / "disc1.png"), list_["rings"]
    turns = [1 if r["name"] in WHOLE else 0.5 for r in rings]
    highs = np.array([np.log(r["outer"] / r["inner"]) / t for r, t in zip(rings, turns)])
    at = np.round(np.concatenate([[0], np.cumsum(highs)]) / highs.sum() * H).astype(int)
    print("how much it is drawn together to go on into itself:", round(H / (highs.sum() * W / TAU), 3))
    print("edges, from the outside in:", ", ".join(f"{n / H:.4f}" for n in at[:-1]))
    parts = [unroll(a, list_["center"], r["inner"], r["outer"], t, (hi - lo) * FINE) for r, t, lo, hi in zip(rings, turns, at, at[1:])]
    save("rl_wa_rings", np.concatenate([p if i == 0 else under(p) for i, p in enumerate(parts)]), (W, H))


def biggest(k):
    many, _ = label(k)
    sizes = np.bincount(many.ravel())
    sizes[0] = 0
    return many == sizes.argmax()


def gem(name):
    """the stone inlaid in the middle of a card, without its paper"""
    a = read(ART / f"{name}.png")[130:388, 34:306]
    rgb = a[..., :3]
    k = biggest(~((rgb.min(2) > 0.42) & (rgb[..., 0] > rgb[..., 2] + 0.06) & (rgb[..., 1] > rgb[..., 2] + 0.02)))
    k = k if name == "rl_cf_gear" else binary_fill_holes(k)
    k = np.clip((gaussian_filter(binary_erosion(k, iterations=1).astype(np.float32), 2.2) - 0.5) * 3 + 0.5, 0, 1)
    k *= biggest(k > 0.02)
    y, x = np.nonzero(k > 0.1)
    return (a * k[..., None])[y.min() : y.max() + 1, x.min() : x.max() + 1]


def stones():
    cap = read(SRC / "wd2_cap.png")[13:347, 13:347]
    broken = [(name, read(SRC / f"deb_{file}.png")) for name, file in (("loz", "ruby"), ("shard", "enamel"), ("half", "gear"), ("screw", "screw"), ("coil", "spring"))]
    for name, s in (("star", gem("rl_cf_star")), ("moon", gem("rl_cf_moon")), ("cog", gem("rl_cf_gear")), ("ruby", cap), *broken):
        side = max(s.shape[:2])
        box = np.zeros((side, side, 4), np.float32)
        y, x = (side - s.shape[0]) // 2, (side - s.shape[1]) // 2
        box[y : y + s.shape[0], x : x + s.shape[1]] = s
        save(f"rl_wa_{name}", box, (200, 200))


strip()
stones()
