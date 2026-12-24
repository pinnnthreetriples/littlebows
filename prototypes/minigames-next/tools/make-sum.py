# The numbers of the reels: python3 tools/make-sum.py [part ...]   (numpy, Pillow). They are the numbers of the whole app (lettering.py: the rule of ui/pixi/sticker.ts, out of src/design).
#   win: rl_bw_d0..9, the number of a win (games/reels/numerals.ts); rl_bw_b0..9, the wide soft shadow the app gives letters that stand over what runs: it lies behind all of them; rl_bw_sm, a digit
#   that runs too fast to be read; rl_ct_plus, rl_ct_pct, the signs beside them in «Лови шестерёнки»
#   sale: rl_tag_d0..9, rl_tag_minus, rl_tag_pct, rl_sl_x: the sum of a discount and its prices
#   strips: rl_dw, the counter's and the video clock's (0..9 − % + ×), rl_dl, the console's (0..9 ×), side by side in one picture each
# A box of a win or of the sale is 207x260 units with the number's middle 13.5 over its own; a shadow's box is bigger by PAD. It prints how wide each digit is: reels.ts `digit.wide`, reelsDesk.ts `digit.wide`.
import pathlib
import sys

import numpy as np
from PIL import Image

import lettering as L

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
S, W, H, UP = 3, 207, 260, 13.5
SIZE = 202  # the widest of them stands in its box with its outline
PAD = (22, 12, 22, 46)
# how wide a picture is, css px (design/art.ts)
WIDE = {"d": 92, "b": 64, "tag": 104}
# the box, units, and the picture, css px
SIGNS = {"rl_ct_plus": ("+", 172, 76), "rl_ct_pct": ("%", 322, 92)}
TAGS = {"rl_tag_minus": ("−", 165, 66), "rl_tag_pct": ("%", 294, 126), "rl_sl_x": ("×", 207, 104)}


def across(ch, size=SIZE):
    a, b = L.ink(ch, size)
    return b - a


def one(ch, w=W, h=H, size=SIZE, up=UP, pad=(0, 0, 0, 0), paint=L.paint):
    """a digit in the middle of its box; a sign where it stands beside digits"""
    a, b = L.ink(ch, size)
    base = h / 2 - up + L.CAP * size / 2
    return paint([(ch, pad[0] + (w - a - b) / 2)], size, (w + pad[0] + pad[2], h + pad[1] + pad[3]), pad[1] + base, S)


def shadow(row, size, box, base, s):
    """the wide shadow alone, white: the game gives it its colour (`body` of the looks)"""
    a = L.shadow(row, size, box, base, s)
    return np.dstack([np.full((*a.shape, 3), 255, np.float32), a * 255])


def save(a, name, wide):
    im = L.image(a)
    # two dots a px of the biggest place, half as many again: it is drawn nearer now and then
    L.shrunk(im, wide * 3, wide * 3 * im.height / im.width).save(ART / f"{name}.png", optimize=True)
    print(name, flush=True)


def win():
    runs = np.zeros((H * S, W * S, 4), np.float32)
    for i in range(10):
        a = one(str(i))
        save(a, f"rl_bw_d{i}", WIDE["d"])
        save(one(str(i), pad=PAD, paint=shadow), f"rl_bw_b{i}", WIDE["b"])
        # each as wide as the widest, or the smear is thin at its sides
        im = L.image(a)
        x0, y0, x1, y1 = im.getbbox()
        ink = np.asarray(im.crop((x0, y0, x1, y1)).resize((188 * S, y1 - y0)), np.float32).copy()
        ink[..., :3] *= ink[..., 3:4] / 255
        left = (W * S - 188 * S) // 2
        runs[y0:y1, left:left + 188 * S] += ink / 10
    runs = np.dstack([blur_down(runs[..., k], 26 * S) for k in range(4)])
    runs[..., :3] /= np.maximum(runs[..., 3:4], 1) / 255
    runs[..., 3] = np.clip(runs[..., 3] * 1.7, 0, 255)
    # it melts away at its top and its foot: a hard edge there is seen as a plate behind the number
    n = runs.shape[0]
    ease = np.clip(np.minimum(np.arange(n) + 0.5, n - np.arange(n) - 0.5) / (n * 0.24), 0, 1)
    runs[..., 3] *= (ease * ease * (3 - 2 * ease))[:, None]
    save(runs, "rl_bw_sm", 40)
    for name, (ch, w, css) in SIGNS.items():
        save(one(ch, w), name, css)
    print("wide:", [round(across(str(i))) for i in range(10)], {n: round(across(c)) for n, (c, *_) in SIGNS.items()})


def blur_down(a, s):
    """drawn out up and down"""
    r = int(3 * s)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    size = 1 << int(np.ceil(np.log2(len(a) + 2 * r + 1)))
    f = np.fft.irfft(np.fft.rfft(a, size, 0) * np.fft.rfft(k / k.sum(), size)[:, None], size, 0)
    return f[r:r + len(a)].astype(np.float32)


def sale():
    for i in range(10):
        save(one(str(i)), f"rl_tag_d{i}", WIDE["tag"])
    for name, (ch, w, css) in TAGS.items():
        save(one(ch, w), name, css)


def strip(name, text, cell, tall, size, up, dots):
    """one digit's box after another; a sign wider than its box is smaller, not narrower"""
    row = []
    for ch in text:
        own = min(size, (cell - 2) / (across(ch, 1) + 2 * L.outline(1)[0]))
        row.append(one(ch, cell, tall, own, up))
    im = L.image(np.concatenate(row, 1))
    L.shrunk(im, cell * len(text) * dots, tall * dots).save(ART / f"{name}.png", optimize=True)
    print(name, "wide:", [round(across(c, size)) for c in text], flush=True)


def strips():
    strip("rl_dw", "0123456789−%+×", 100, 130, 100, 3.5, 2)
    strip("rl_dl", "0123456789×", 112, 130, 110, 4, 1)


PARTS = {"win": win, "sale": sale, "strips": strips}
if __name__ == "__main__":
    for part in sys.argv[1:] or PARTS:
        PARTS[part]()
