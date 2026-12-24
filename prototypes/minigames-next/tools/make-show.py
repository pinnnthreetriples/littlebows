# The three great shows of a big win of «Барабаны» (src/games/reels/big/): python3 tools/make-show.py [part ...]   (numpy and Pillow alone)
#   words: «ОТЛИЧНО!» in warm gold, «ВОТ», «ЭТО» in white gold, «ДА!» in magenta and orange, «СУПЕР» «ПРИЗ!» in ruby, the largest letters of the game; the night in their shape
#   fans: the light each show stands in, blades side by side from the middle (up) to the edge (down): gold for the hat, magenta and orange for the blast, the gold and ruby stripes of a tent
#   frame: the grand frame with a crest where its painted crown was
#   cut: the painted things (the hat, the cards, the horse, the glove), cut and brought to their size, from the folder PAINTED (the painter's pictures of 1254 px, not kept here)
#   star: the star after a number, in the numbers' own dark line
#   near: a coin and a card so near the eye that they are out of focus
# What has a twin in the honey look goes to art/home/, the rest to art/. It prints each picture's size in units for design/parts/reels.ts.
import functools
import os
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = pathlib.Path(__file__).resolve().parent
ART = HERE.parent / "art"
FONTS = HERE.parent / "src/assets/fonts"
PAINTED = pathlib.Path(os.environ.get("PAINTED", "/tmp/src"))
FINER = 3  # the letters are gilded so many times bigger, then brought down


# ---- what scipy would give ----
def blur(a, s):
    """gaussian, an axis at a time; `s`: one sigma or (down, across)"""
    out = np.asarray(a, np.float32)
    for axis, sig in enumerate(s if isinstance(s, tuple) else (s, s)):
        if sig < 0.05:
            continue
        r = int(3 * sig + 1)
        k = np.exp(-0.5 * (np.arange(-r, r + 1) / sig) ** 2)
        k = (k / k.sum()).astype(np.float32)
        p = np.pad(out, [(r, r) if i == axis else (0, 0) for i in range(out.ndim)], mode="edge")
        n, acc = out.shape[axis], 0
        for i, w in enumerate(k):
            acc = acc + w * (p[i:i + n] if axis == 0 else p[:, i:i + n])
        out = acc
    return out


def far(mask, most, edge=0.0):
    """how far each true point is from the nearest false one, px, at most `most`; `edge`: how much nearer the outline itself is at each false point (0 to -.5: a half covered one), so that a slanted side has no steps"""
    h, w = mask.shape
    edge = np.broadcast_to(np.asarray(edge, np.float32), mask.shape)
    d = np.full((h, w), float(most), np.float32)
    run = np.full(w, float(most), np.float32)
    for rows in (range(h), range(h - 1, -1, -1)):
        run[:] = most
        for y in rows:
            run = np.where(mask[y], np.minimum(run + 1, most), edge[y])
            d[y] = np.minimum(d[y], run)
    q = d * d
    out = np.where(mask, q, 0)
    for s in range(1, int(most) + 1):
        r = np.where(mask, q + s * s, (s + edge) ** 2)
        out[:, s:] = np.minimum(out[:, s:], r[:, :-s])
        out[:, :-s] = np.minimum(out[:, :-s], r[:, s:])
    return np.sqrt(np.where(mask, out, 0))


# ---- colours ----
def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


def on(v):
    return np.clip(v, 0, 1)


def smooth(v, lo, hi):
    u = on((v - lo) / (hi - lo))
    return u * u * (3 - 2 * u)


def lum(a):
    return (0.35 * a[..., 0] + 0.55 * a[..., 1] + 0.1 * a[..., 2]) / 255


def over(dst, rgb, a):
    a, under = a[..., None], dst[..., 3:4]
    out = a + under * (1 - a)
    dst[..., :3] = np.where(out > 1e-4, (rgb * a + dst[..., :3] * under * (1 - a)) / np.maximum(out, 1e-4), 0)
    dst[..., 3:4] = out


def save(a, name, own=False):
    """`own`: it differs from the honey's of the same name"""
    im = a if isinstance(a, Image.Image) else Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    im.save((ART / "home" if own else ART) / f"{name}.png", optimize=True)
    print(f"  {name}: [{im.width}, {im.height}],")
    return im


def small(im, w, h):
    return im.convert("RGBa").resize((round(w), round(h)), Image.LANCZOS).convert("RGBA")


# ---- the words ----
CORD = [(0, "#6a2c06"), (0.4, "#d98a1a"), (0.75, "#ffd45c"), (1, "#fff6cc")]
GOLD = [(0, "#3d1200"), (0.16, "#7a2f00"), (0.32, "#c06a06"), (0.48, "#f0a417"), (0.62, "#ffc83c"), (0.78, "#ffe482"), (0.9, "#fff6cf"), (1, "#ffffff")]
# the letters' own colours from their top to their foot, the gold round them, the enamel they lie in, their side
WARM = [(0, "#fff3b8"), (0.12, "#ffe27a"), (0.42, "#ffc531"), (0.52, "#ff9f14"), (0.56, "#f58a08"), (0.8, "#ffb329"), (1, "#ffe78c")]
SNOW = [(0, "#ffffff"), (0.3, "#fff6dc"), (0.5, "#ffe3a0"), (0.55, "#ffcf6a"), (0.8, "#ffe9b0"), (1, "#fffdf0")]
BLAZE = [(0, "#fff0a0"), (0.16, "#ffc93a"), (0.36, "#ff8a1e"), (0.53, "#ff4a3c"), (0.57, "#f4207a"), (0.8, "#ff2fa0"), (1, "#ff8ad0")]
HONEY = [(0, "#fffbe0"), (0.16, "#fff0b0"), (0.5, "#ffcf45"), (0.6, "#ffb728"), (0.84, "#f58214"), (1, "#ff9a2a")]
RUBY = [(0, "#ffb0a8"), (0.12, "#ff5a5c"), (0.34, "#f01838"), (0.52, "#d00428"), (0.56, "#a8001e"), (0.82, "#e21038"), (1, "#ff6a5a")]
VIOLET_IN = [(0, "#3a2296"), (0.4, "#1d1064"), (1, "#0e0638")]
WINE_IN = [(0, "#5a0a4a"), (0.4, "#34042e"), (1, "#1c0220")]
BRASS = [(0, "#d98a1c"), (0.2, "#9a5208"), (0.55, "#6a2f06"), (1, "#2a0e06")]
VIOLET_SIDE = [(0, "#5a3cc8"), (0.25, "#2c1a80"), (1, "#0d0534")]
GRAPE_SIDE = [(0, "#8a5cff"), (0.12, "#6a30e0"), (0.5, "#4418a8"), (1, "#22086a")]
GRAPE_LIP = [(0, "#1c0866"), (0.3, "#4a1cc4"), (0.6, "#7a48f4"), (0.85, "#b898ff"), (1, "#f2eaff")]
# name: text, the capitals' height (units), the air between letters, how much it is arched (below 0: its middle is lower), how narrow, bevel, rim, side, colours of the face, enamel, side; own kerning: letter's number: units
# (the enamel between the rim and the letter is TRENCH wide; the ruby letters are the reddest thing of the show: nearly none of it, a thinner bevel)
WORDS = {
    "rl_bw_t0": ("ОТЛИЧНО!", 164, 0.115, 0.3, 0.69, 9, 9, 34, HONEY, VIOLET_IN, GRAPE_SIDE, {1: -4, 2: -20, 7: -4}),
    "rl_bw_t1a": ("ВОТ", 150, 0.2, 0, 0.92, 10, 9, 24, SNOW, WINE_IN, BRASS, {2: -8}),
    "rl_bw_t1b": ("ЭТО", 150, 0.2, 0, 0.92, 10, 9, 24, SNOW, WINE_IN, BRASS, {1: -6, 2: -6}),
    "rl_bw_t1c": ("ДА!", 236, 0.17, 0, 1, 13, 11, 34, BLAZE, WINE_IN, BRASS, {1: -10}),
    "rl_bw_t2a": ("СУПЕР", 222, 0.13, 0.16, 0.86, 9, 12, 36, RUBY, VIOLET_IN, BRASS, {1: -8}),
    "rl_bw_t2b": ("ПРИЗ!", 222, 0.13, 0, 0.94, 9, 12, 36, RUBY, VIOLET_IN, BRASS, {}),
}


TRENCH = {"rl_bw_t0": 3, "rl_bw_t2a": 4, "rl_bw_t2b": 4}
# how bold a word is, where it is bolder than the rest; the lip round it, where that is not gold
BOLD = {"rl_bw_t0": 900}
LIP = {"rl_bw_t0": GRAPE_LIP}


@functools.cache
def font(script, size, bold=700):
    f = ImageFont.truetype(FONTS / f"unbounded-{script}-wght-normal.woff2", size)
    f.set_variation_by_axes([bold])
    return f


def letter(ch, tall, bold):
    """The coverage of one letter, cut to its ink across; row 0 lies .3 of the height over the capitals' top."""
    cap = font("cyrillic", 1000, bold).getbbox("Н")
    script = "latin" if ch == "!" else "cyrillic"
    f = font(script, round(1000 * tall / (cap[3] - cap[1])), bold)
    im = Image.new("L", (round(f.getlength(ch)) + 80, round(tall * 1.7)))
    top = f.getbbox("Н" if script == "cyrillic" else "H")[1]
    ImageDraw.Draw(im).text((40, round(tall * 0.3) - top), ch, font=f, fill=255)
    a = np.asarray(im, np.float32) / 255
    ink = np.where(a.max(0) > 0.3)[0]
    return a[:, ink[0]:ink[-1] + 1]


def line(text, tall, gap, kern, bold=700):
    x, row = 0.0, []
    for i, ch in enumerate(text):
        g = letter(ch, tall, bold)
        x += kern.get(i, 0) * FINER
        row.append((g, round(x)))
        x += g.shape[1] + gap * tall
    out = np.zeros((row[0][0].shape[0], round(x - gap * tall) + 2), np.float32)
    for g, at in row:
        out[:, at:at + g.shape[1]] = np.maximum(out[:, at:at + g.shape[1]], g)
    return out


def arched(m, k):
    """the middle of the word `k` taller than its ends, its foot a little bowed too"""
    h, w = m.shape
    bow = k * 0.27
    tall, u = int(h * (1 + k + bow)), (np.arange(w) - w / 2) / (w / 2)
    s, foot = 1 + k * (1 - u * u), tall - 1 - h * bow * (1 - u * u)
    src = (np.arange(tall)[:, None] - (foot - h * s)) / s
    lo = np.floor(src).astype(int)
    f = src - lo
    at = np.broadcast_to(np.arange(w), src.shape)
    p = np.pad(m, ((1, 2), (0, 0)))
    return ((1 - f) * p[np.clip(lo + 1, 0, h + 1), at] + f * p[np.clip(lo + 2, 0, h + 2), at]).astype(np.float32)


def facing(h):
    gy, gx = np.gradient(h)
    nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
    return -gx * nz, -gy * nz, nz


def studio(nx, ny, nz):
    """What a gold thing mirrors: a wide light over it to the left, the hard line of the horizon, a warm bounce from below."""
    ry, rx = -2 * nz * ny, 2 * nz * nx
    v = 0.50 + 0.42 * ry - 0.10 * rx + 0.30 * np.exp(-(((ry - 0.62 + 0.25 * rx) / 0.16) ** 2))
    return v - 0.30 * np.exp(-(((ry + 0.28) / 0.14) ** 2)) + 0.20 * np.exp(-(((ry + 0.72) / 0.16) ** 2))


def gild(m, trench, depth, bevel, rim, face, enamel, edge, round_it=GOLD):
    """Letters `m` in gold: a thick lip round them all, a trench of enamel, a gold bevel, a face of its own colour; they stand `depth` px out of the board."""
    m = np.pad(m, int(trench + rim + depth + 24))
    h, w = m.shape
    most = max(trench + rim + 8, bevel * 3)
    sd = blur(far(m > 0.5, most, m - 0.5) - far(m <= 0.5, most, 0.5 - m), 1.3)
    im, rows = np.zeros((h, w, 4), np.float32), np.where((m > 0.5).any(1))[0]
    ty = on((np.arange(h)[:, None] - rows[0]) / (rows[-1] - rows[0])) * np.ones((1, w))
    whole = sd + trench + rim
    lip, shade, k = on(whole + 0.5), np.zeros((h, w)), np.zeros((h, w))
    for i in range(int(depth), 0, -1):
        s = np.roll(lip, i, 0)
        k = np.where(s > 0.5, i / int(depth), k)
        shade = np.maximum(shade, s)
    # how deep a point lies is smoothed along the side: on an upright edge a row of teeth would stand otherwise
    k = blur(k * shade, (1, 2.2 * FINER)) / np.maximum(blur(shade, (1, 2.2 * FINER)), 1e-3)
    over(im, np.array([10, 3, 30]), blur(np.roll(shade, int(depth * 0.4), 0), max(3, depth * 0.4)) * 0.62)
    # the side: lit by what is before it, dark where it turns under
    across = 0.5 + 0.5 * np.sin(np.arange(w) / (46 * FINER / 3))
    over(im, np.clip(ramp(k, edge) * (0.86 + 0.22 * across[None, :, None]) + np.exp(-(((k - 0.08) / 0.07) ** 2))[..., None] * np.array([120, 80, 40]), 0, 255), shade)
    d = np.sqrt(on(1 - (np.clip(whole / rim, 0, 2) - 1) ** 2)) * rim * 0.62
    over(im, ramp(on(studio(*facing(blur(d, 1)))), round_it), lip)
    b = sd + trench
    ny = facing(blur(-np.sin(np.pi * on(b / trench)) * trench * 0.35, 1))[1]
    col = ramp(0.25 + 0.6 * ty, enamel) * (1 + 1.1 * np.clip(-ny, -0.5, 1))[..., None] + on(-ny)[..., None] ** 2 * np.array([90, 60, 130])
    over(im, np.clip(col, 0, 255), on(b + 0.5))
    d = np.clip(sd, 0, None)
    v = studio(*facing(blur(bevel * 0.72 * np.sqrt(on(1 - (1 - on(d / bevel)) ** 2)), max(1, bevel * 0.11))))
    flat = on((d - bevel * 0.9) / (bevel * 0.3))[..., None]
    cy, cx = np.gradient(blur(np.clip(d - bevel, 0, None), bevel * 0.8))
    own = ramp(on(ty + 0.10 * np.clip(-cy, -1, 1)), face) * (1 + 0.12 * np.clip(cy + 0.25 * cx, -1, 1))[..., None]
    col = ramp(on(v), GOLD) * (1 - flat) + own * flat
    # a dark line where the bevel ends, a bright one beside it in the upper half
    col *= (1 - 0.42 * np.exp(-(((d - bevel * 1.02) / (bevel * 0.14 + 0.6)) ** 2)))[..., None]
    col += (np.array([255, 252, 236]) - col) * (0.6 * (1 - ty) ** 1.5 * np.exp(-(((d - bevel * 1.36) / (bevel * 0.13 + 0.6)) ** 2)))[..., None]
    over(im, np.clip(col, 0, 255), on(sd + 0.5))
    im[..., 3] *= 255
    return Image.fromarray(np.uint8(np.clip(im, 0, 255)))


def words():
    k = FINER
    for name, (text, tall, gap, bow, narrow, bevel, rim, side, face, enamel, edge, kern) in WORDS.items():
        t = line(text, tall * k, gap, kern, BOLD.get(name, 700))
        if narrow != 1:
            t = np.asarray(Image.fromarray(t).resize((round(t.shape[1] * narrow), t.shape[0]), Image.LANCZOS))
        im = gild(arched(t, bow) if bow else t, TRENCH.get(name, 9) * k, side * k, bevel * k, rim * k, face, enamel, edge, LIP.get(name, GOLD))
        im = im.crop(im.getchannel("A").point(lambda v: 255 * (v > 6)).getbbox())
        night(save(small(im, im.width / k, im.height / k), name, own="t2" not in name), name.replace("_t", "_h"))


def night(im, name):
    """the light, or the night, behind a word: one closed shape, the letters grown by 40 units and the holes in and between them filled, soft at its edge; a small picture"""
    s, pad, wide, grown = 7.0, 18, 13, 40 / 7
    a = np.asarray(im.getchannel("A").resize((round(im.width / s), round(im.height / s)), Image.LANCZOS)) / 255
    a = np.pad(a, pad)
    shut = far(a < 0.5, wide + 4) <= wide
    g = blur((far(shut, wide + 4) > wide - grown) * 1.0, 4)
    g = on(g * 1.04 - 0.02)
    out = Image.fromarray(np.uint8(np.dstack([np.full((*g.shape, 3), 255), g * 255])))
    out.save((ART if "h2" in name else ART / "home") / f"{name}.png", optimize=True)
    print(f"  {name}: [{round(out.width * s)}, {round(out.height * s)}],")


# ---- the light the shows stand in ----
def blade(w, h, stops, seam, folds, seed, sheen=0.16, seam_w=0.035, dark=0.5):
    """a blade of the fan as it lies flat: across it a soft fold, a gold cord on its left edge; down it from the heart to the night"""
    y, x = np.mgrid[0:h, 0:w].astype(float)
    u, v = (x + 0.5) / w, y / (h - 1)
    rnd = np.random.default_rng(seed)
    c = ramp(v, stops)
    f = np.zeros_like(u)
    for n in range(1, folds + 1):
        f += np.sin(2 * np.pi * (n * u + rnd.random())) / n ** 0.8
    f = f / np.abs(f).max()
    round_ = np.sin(np.pi * u) ** 0.6
    k = 1 - dark * (1 - round_) + sheen * f * smooth(v, 0, 0.15)
    # a fold's shade is warmer than its light: yellow in the dark is orange, not olive
    c = c * np.stack([k ** 0.45, k ** 1.1, k], -1) + 255 * (0.10 * np.exp(-(((u - 0.32) / 0.1) ** 2)) * smooth(v, 0.02, 0.2) * (1 - 0.6 * v))[..., None]
    if seam:
        near = np.minimum(u, 1 - u) / seam_w
        g = np.clip(1.15 - near, 0, 1)
        light = np.where(u < 0.5, 0.45 + 0.5 * (1 - near), 0.3 + 0.2 * near)
        c = c * (1 - g[..., None]) + ramp(on(light), seam) * (1 - 0.62 * v)[..., None] * g[..., None]
    return np.dstack([np.clip(c, 0, 255), np.full((h, w), 255.0)])


FANS = {
    # the hat's: beams of gold in a violet night; the gold goes over ruby into the violet, never through brown
    "rl_bw_f0": [
        dict(stops=[(0, "#fff0b0"), (0.1, "#ffd25a"), (0.27, "#f7a021"), (0.42, "#f0702a"), (0.56, "#b8338a"), (0.72, "#5a1f9c"), (1, "#1c0b4a")], seam=None, folds=3, seed=2, sheen=0.12, dark=0.34),
        dict(stops=[(0, "#ffdc8a"), (0.07, "#e07ac0"), (0.18, "#7a2cc8"), (0.36, "#4a1a94"), (0.6, "#3a1668"), (0.8, "#260f58"), (1, "#160840")], seam=None, folds=4, seed=5, sheen=0.12, dark=0.34),
    ],
    # the blast's: magenta and orange
    "rl_bw_f1": [
        dict(stops=[(0, "#fffbe0"), (0.08, "#ffe06a"), (0.26, "#ff9a1e"), (0.52, "#ff5a28"), (0.8, "#c21c50"), (1, "#5a0a4a")], seam=None, folds=2, seed=3, sheen=0.1, dark=0.3),
        dict(stops=[(0, "#fff0d8"), (0.08, "#ff9ad0"), (0.26, "#ff2fa0"), (0.52, "#d0148a"), (0.8, "#7a0c78"), (1, "#36085a")], seam=None, folds=3, seed=8, sheen=0.1, dark=0.3),
    ],
    # the tent's: gold and ruby silk with gold cords, the brightest of the three
    "rl_bw_f2": [
        dict(stops=[(0, "#fffbe0"), (0.09, "#ffe9a0"), (0.26, "#ffc84c"), (0.48, "#f79a2a"), (0.72, "#d2541e"), (1, "#6e1420")], seam=CORD, folds=4, seed=4, dark=0.34),
        dict(stops=[(0, "#fff0d0"), (0.07, "#ff9a7a"), (0.2, "#f43a56"), (0.5, "#da1c44"), (0.78, "#980c40"), (1, "#480430")], seam=CORD, folds=4, seed=9, dark=0.4),
    ],
}


def fans():
    for name, blades in FANS.items():
        pair = [blade(130, 384, **b) for b in blades]
        # where two blades meet they are of one colour for a pixel or two: a hard seam would be a stair on the screen
        near = np.clip(1.15 - np.minimum(np.arange(130) + 0.5, 129.5 - np.arange(130)) / 3.2, 0, 1)[None, :, None]
        a, b = pair
        seam_a, seam_b = (b[:, -1:] + a[:, :1]) / 2, (a[:, -1:] + b[:, :1]) / 2
        first = np.arange(130)[None, :, None] < 65
        pair = [a * (1 - near) + np.where(first, seam_a, seam_b) * near, b * (1 - near) + np.where(first, seam_b, seam_a) * near]
        save(np.concatenate(pair, 1), name)


# ---- the grand frame ----
def frame():
    """a crest of its own foot stands where the painted crown was; its great stone is the arch's ruby"""
    a = Image.open(ART / "home" / "rl_bw_case.png").convert("RGBA")
    if a.height != 1044 or np.asarray(a)[250, 777, 3] < 200 or np.asarray(a)[150, 777, 3] > 200:
        return print("the frame has its crest already")
    foot = a.crop((112, 772, 1444, 1012))
    # of the foot only its gold and its stone: the dark of the opening and the drapes behind it stay there
    f = np.asarray(foot).astype(float)
    y, x = np.mgrid[0:foot.height, 0:foot.width]
    gold = on((f[..., 0] - f[..., 2] - 24) / 30) * on((f[..., 1] - f[..., 0] * 0.3 - 4) / 10)
    side = np.abs(x - 666)
    whole = (np.hypot(side / 74, (y - 122) / 88) < 1) | (y > np.interp(side, [80, 380, 500, 666], [190, 190, 150, 150]))
    f[..., 3] *= on(blur(np.where(whole, 1.0, gold), 1.1) * 1.5) * on(blur(((side < 544) | (y > 110)) * 1.0, 1.5))
    crest = small(Image.fromarray(np.uint8(f)), foot.width * 0.68, foot.height * 0.68)
    # the bar that stood there goes: behind the crest it is night
    n = np.asarray(a).astype(float)
    v, u = np.mgrid[0:a.height, 0:a.width]
    bar = on(blur(((np.abs(u - 777.5) < np.where(v > 244, 224, 322)) & (v > 214) & (v < 276)) * 1.0, 1))[..., None]
    n[..., :3] = n[..., :3] * (1 - bar) + np.array([7, 7, 44]) * bar
    n[..., 3] *= 1 - on(blur(((np.abs(u - 777.5) < 322) & (v < 238)) * 1.0, 1.5))
    out = Image.fromarray(np.uint8(np.clip(n, 0, 255)))
    # a leaf with a ruby where the crest meets the drapes
    leaf = Image.open(ART / "home" / "rl_bw_scroll.png").convert("RGBA")
    leaf = small(leaf, leaf.width * 0.64, leaf.height * 0.64)
    out.alpha_composite(crest, (round(778 - crest.width / 2), 118))
    out.alpha_composite(leaf, (322, 84))
    out.alpha_composite(leaf.transpose(Image.FLIP_LEFT_RIGHT), (a.width - 322 - leaf.width, 84))
    b = np.asarray(out).astype(float)
    r, g, bl = b[..., 0], b[..., 1], b[..., 2]
    k = (on((r - g * 1.6 - 18) / 40) * on((bl - g * 0.7) / 20) * on((r - bl * 1.15) / 20) * 0.6)[..., None]
    b[..., :3] = b[..., :3] * (1 - k) + k * ramp(on(lum(b) * 1.25), [(0, "#3c0010"), (0.35, "#a00c24"), (0.7, "#ff3a4c"), (1, "#ffd0d0")])
    save(b, "rl_bw_case", own=True)


# ---- the painted things ----
def crop(name, box=None):
    """to its own edges, or to `box` as it is"""
    im = Image.open(PAINTED / f"{name}.png").convert("RGBA")
    im = im.crop(box) if box else im
    a = np.asarray(im).copy()
    a[a[..., 3] < 10] = 0
    im = Image.fromarray(a)
    return im if box else im.crop(im.getbbox())


def cut():
    hat = crop("p_hat_up")
    save(small(hat, 640, 640 * hat.height / hat.width), "rl_bw_hat")
    for i, name in enumerate(("p_card_star", "p_card_moon", "p_card_back")):
        im = crop(name)
        save(small(im, 200, 290), f"rl_bw_k{i}")
    # a figure of the carousel with its pole
    horse = crop("s_horse")
    save(small(horse, 400, 400 * horse.height / horse.width), "rl_bw_horse")
    # the magician's hand before the snap and after it: both in one box, so that only the fingers move
    hands = [crop(n, (300, 24, 844, 1206)) for n in ("p_glove_a", "p_glove_b")]
    for i, im in enumerate(hands):
        save(small(im, 270, 270 * im.height / im.width), f"rl_bw_g{i}")
    drape()


def drape():
    """The tent's curtain in the upper left corner: cut along its gold hem, with its own shadow."""
    hem = [(324, -4), (313, 20), (300, 42), (283, 68), (262, 96), (240, 123), (221, 143), (201, 163), (180, 178), (160, 190), (152, 197), (150, 212), (145, 229), (137, 251), (129, 272), (121, 293), (112, 316), (100, 338), (87, 359), (72, 382), (56, 403), (40, 420), (22, 437), (-4, 458)]
    K, w, h, soft = 4, 344, 480, 9
    im = Image.open(PAINTED / "p_rays_stage.png").convert("RGB").crop((0, 0, w, h))
    m = Image.new("L", (w * K, h * K), 0)
    ImageDraw.Draw(m).polygon([(x * K, y * K) for x, y in [(-4, -4), *hem]], fill=255)
    m = np.asarray(m.resize((w, h), Image.LANCZOS), np.float32) / 255
    under = np.zeros_like(m)
    under[soft:, :] = m[:-soft, :]
    under = blur(under, soft) * 0.62
    a = m + under * (1 - m)
    rgb = np.asarray(im, np.float32) * (m / np.maximum(a, 1e-4))[..., None]
    out = np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255]).astype(np.uint8)
    save(small(Image.fromarray(out, "RGBA"), w, h), "rl_bw_drape")


def star():
    """the star after a number: the game's own, with the numbers' dark line round it; brought down once, softly, so that its edge is no saw"""
    im = Image.open(ART / "rb_star.png").convert("RGBa")
    w, k = 176, 3  # units; three pixels of the painting's own for one of them
    pad = 10 * k
    big = im.resize((w * k - 2 * pad, round((w * k - 2 * pad) * im.height / im.width)), Image.LANCZOS)
    a = np.pad(np.asarray(big).astype(float), ((pad, pad), (pad, pad), (0, 0)))
    line_ = on(blur(far(a[..., 3] <= 127, 24) * -1.0, 0.8) + 7 * k)[..., None]
    drop = np.roll(line_, 3 * k, 0)
    rgb = a[..., :3] + np.array([26, 12, 58]) * line_ * (1 - a[..., 3:4] / 255)
    whole = on(np.maximum(line_, drop) + a[..., 3:4] / 255)
    rgb += np.array([10, 4, 30]) * on(whole - np.maximum(line_, a[..., 3:4] / 255))
    out = Image.fromarray(np.uint8(np.clip(np.dstack([rgb, whole * 255]), 0, 255)), "RGBa").convert("RGBA")
    save(small(out, w, w * out.height / out.width), "rl_bw_star")


def near():
    """not so far out of focus that the star on the coin is lost: then it is a yellow stain"""
    coin = Image.open(ART / "rl_bw_c1.png").convert("RGBA")
    card = Image.open(ART / "rl_bw_k0.png").convert("RGBA")
    for i, (im, r) in enumerate(((coin, 5.5), (card, 5))):
        a = np.asarray(im.convert("RGBa")).astype(float)
        a = np.pad(a, ((36, 36), (36, 36), (0, 0)))
        a = np.dstack([blur(a[..., c], r) for c in range(4)])
        out = Image.fromarray(np.uint8(np.clip(a, 0, 255)), "RGBa").convert("RGBA")
        save(small(out, out.width * 0.4, out.height * 0.4), f"rl_bw_n{i}")


PARTS = {"star": star, "words": words, "fans": fans, "frame": frame, "cut": cut, "near": near}
if __name__ == "__main__":
    for part in sys.argv[1:] or PARTS:
        PARTS[part]()
