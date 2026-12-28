# The three great shows of a big win of «Барабаны» (src/games/reels/big/): python3 tools/make-show.py [part ...]   (numpy and Pillow alone)
#   words: «ОТЛИЧНО!», «ВОТ» «ЭТО» «ДА!», «СУПЕР» «ПРИЗ!» in the letters of the whole app (lettering.py), the largest of the game; the night in their shape
#   fans: the light each show stands in, blades side by side from the middle (up) to the edge (down): gold for the hat, magenta and orange for the blast, the gold and ruby stripes of a tent
#   cut: the painted things (the hat, the horse, the glove; the cards rl_bw_k* are of the one pack, tools/make-symbols.py fan), cut and brought to their size, from the folder PAINTED (the painter's pictures of 1254 px, not kept here)
#   star: the star after a number, in the numbers' own dark line; ticket: the app's ticket in the same line, for won attempts (games/reels/win/tickets.ts)
#   near: a coin and a card so near the eye that they are out of focus
# It prints each picture's size in units for design/parts/reels.ts.
import os
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw

import lettering as L

HERE = pathlib.Path(__file__).resolve().parent
ART = HERE.parent / "art"
PAINTED = pathlib.Path(os.environ.get("PAINTED", "/tmp/src"))
FINER = 3  # the letters are painted so many times bigger, then brought down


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


def save(a, name):
    im = a if isinstance(a, Image.Image) else Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    im.save(ART / f"{name}.png", optimize=True)
    print(f"  {name}: [{im.width}, {im.height}],")
    return im


def small(im, w, h):
    return im.convert("RGBa").resize((round(w), round(h)), Image.LANCZOS).convert("RGBA")


CORD = [(0, "#6a2c06"), (0.4, "#d98a1a"), (0.75, "#ffd45c"), (1, "#fff6cc")]

# ---- the words ----
# text, how high its capitals are, units; the words of one line, and the two of the last title, are of one size
WORDS = {"rl_bw_t0": ("ОТЛИЧНО!", 116), "rl_bw_t1a": ("ВОТ", 150), "rl_bw_t1b": ("ЭТО", 150), "rl_bw_t1c": ("ДА!", 236), "rl_bw_t2a": ("СУПЕР", 186), "rl_bw_t2b": ("ПРИЗ!", 186)}


def words():
    for name, (text, cap) in WORDS.items():
        size = cap / L.CAP
        edge, deep = L.outline(size)
        room_x = edge + max(26, int(np.ceil(L.TIGHT["blur"] * 1.5 * size)))
        room_b = edge + max(26, int(np.ceil((L.TIGHT["dy"] + L.TIGHT["blur"] * 1.5) * size)))
        base, tail = edge + size, L.tail(text, size)
        im = L.image(L.paint([(ch, room_x + x) for ch, x in L.places(text, size)[0]], size, (L.wide(text, size) + 2 * room_x, base + deep + room_b + tail), base, FINER, soft=True))
        box = im.getchannel("A").point(lambda v: 255 * (v > 6)).getbbox()
        top, low = L.level(im, box, tail * FINER)
        top, low = max(0, top - 2 * FINER), min(im.height, low + 2 * FINER)
        im = im.crop((box[0], top, box[2], low))
        night(save(small(im, im.width / FINER, im.height / FINER), name), name.replace("_t", "_h"))


def night(im, name):
    """the light, or the night, behind a word: one closed shape, the letters grown by 40 units and the holes in and between them filled, soft at its edge; a small picture"""
    s, pad, wide, grown = 7.0, 18, 13, 40 / 7
    a = np.asarray(im.getchannel("A").resize((round(im.width / s), round(im.height / s)), Image.LANCZOS)) / 255
    a = np.pad(a, pad)
    shut = far(a < 0.5, wide + 4) <= wide
    g = blur((far(shut, wide + 4) > wide - grown) * 1.0, 4)
    g = on(g * 1.04 - 0.02)
    out = Image.fromarray(np.uint8(np.dstack([np.full((*g.shape, 3), 255), g * 255])))
    out.save(ART / f"{name}.png", optimize=True)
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
        dict(stops=[(0, "#fffbe0"), (0.09, "#ffe9a0"), (0.26, "#ffc84c"), (0.5, "#fba832"), (0.76, "#f07a28"), (1, "#a8301e")], seam=CORD, folds=4, seed=4, dark=0.26),
        dict(stops=[(0, "#fff0d0"), (0.07, "#ff9a7a"), (0.2, "#f43a56"), (0.5, "#e42048"), (0.78, "#b81044"), (1, "#700838")], seam=CORD, folds=4, seed=9, dark=0.32),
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
    """the star after a number: the game's own"""
    lined(Image.open(ART / "rb_star.png"), 176, "rl_bw_star")


def ticket():
    """a won attempt: the app's own ticket, no light round it"""
    im = Image.open(ART / "ic_ticket.png")
    lined(im.crop(im.getchannel("A").point(lambda v: 255 * (v > 127)).getbbox()), 280, "rl_bw_ticket")


def arch_win():
    """«WIN» on the arch and its burning twin: exact boxes and pin offsets from design/parts/reelsArch.ts"""
    text, size, top_pad = "WIN", 104, 1.5
    row, _ = L.places(text, size)
    a, b = L.ink("W", size)[0], row[-1][1] + L.ink("N", size)[1]
    cx = -(a + b) / 2
    edge, deep = L.outline(size)
    win_w, win_h, win_pin = 301, 100, (0.5168 * 301, 0.7617 * 100)
    lit_w, lit_h, lit_pin = 375, 165, (0.5 * 375, 0.7135 * 165)
    base_win = top_pad + edge + L.CAP * size
    base_lit = lit_pin[1] + (base_win - win_pin[1])

    # Paint on a padded buffer so edge-mode shadow blur never clamps; then taper only the shadow before the 301x100 frame edge.
    pe_w = 30
    w_buf = (win_w + 2 * pe_w, win_h + 2 * pe_w)
    w_row = [(ch, pe_w + win_pin[0] + cx + x) for ch, x in row]
    w_fill = L._stroked(w_row, size, w_buf, pe_w + base_win, FINER, 0)
    w_line = np.maximum(L._stroked(w_row, size, w_buf, pe_w + base_win, FINER, edge), w_fill)
    w_side = w_line.copy()
    for i in range(1, round(deep * FINER) + 1):
        w_side[i:] = np.maximum(w_side[i:], w_line[:-i])
    w_sh = L._shadow(w_line, deep, size, FINER, L.RULE["dressed"]["shadow"], proportional=True)
    yy = np.arange(w_sh.shape[0])[:, None] - pe_w * FINER
    xx = np.arange(w_sh.shape[1])[None, :] - pe_w * FINER
    w_sh *= np.clip((win_h * FINER - 1 - yy) / (7 * FINER), 0, 1) * np.clip((win_w * FINER - 1 - xx) / (6 * FINER), 0, 1)
    w_out = np.zeros((*w_fill.shape, 4), np.float32)
    L._over(w_out, L.rgb("ink6"), w_sh)
    L._over(w_out, L.rgb(L.GOLD["under"]), w_side)
    L._over(w_out, L.rgb(L.GOLD["stroke"]), w_line)
    w_stops = [(i / max(1, len(L.GOLD["fill"]) - 1), L.INKS[c]) for i, c in enumerate(L.GOLD["fill"])]
    wy = ((np.arange(len(w_fill)) + 0.5) / FINER - (pe_w + base_win)) / size
    wv = np.clip((wy + L.RULE["fillTop"]) / (L.RULE["fillTop"] + L.RULE["fillBottom"]), 0, 1)
    L._over(w_out, ramp(wv, w_stops)[:, None], w_fill)
    if len(L.GOLD["fill"]) > 1:
        gl = L.RULE["dressed"]["gloss"]
        gloss = np.clip((-gl["bottom"] - wy) / (L.RULE["fillTop"] - gl["bottom"]), 0, 1) * gl["alpha"]
        L._over(w_out, L.rgb("white"), gloss[:, None] * w_fill)
    w_out[..., 3] *= 255
    win_im = L.shrunk(L.image(w_out[pe_w * FINER:(pe_w + win_h) * FINER, pe_w * FINER:(pe_w + win_w) * FINER]), win_w, win_h)

    # Heated golden marquee glow covering the full 3D extrusion depth so no calm bronze rim peeks out underneath.
    pe_l = 24
    l_buf = (lit_w + 2 * pe_l, lit_h + 2 * pe_l)
    l_row = [(ch, pe_l + lit_pin[0] + cx + x) for ch, x in row]
    l_fill = L._stroked(l_row, size, l_buf, pe_l + base_lit, FINER, 0)
    l_line = np.maximum(L._stroked(l_row, size, l_buf, pe_l + base_lit, FINER, edge * 1.12), l_fill)
    l_side = l_line.copy()
    for i in range(1, round(deep * FINER) + 1):
        l_side[i:] = np.maximum(l_side[i:], l_line[:-i])
    l_out = np.zeros((*l_fill.shape, 4), np.float32)
    bloom = on(blur(l_side, 13.0 * FINER) * 0.85 + blur(l_side, 5.5 * FINER) * 0.72)
    L._over(l_out, np.array([255, 110, 10], np.float32), bloom)
    L._over(l_out, np.array([216, 74, 0], np.float32), l_side)
    L._over(l_out, np.array([255, 140, 0], np.float32), l_line)
    l_stops = [(0.0, "#fffce0"), (0.48, "#ffe26a"), (1.0, "#ff9e14")]
    ly = ((np.arange(len(l_fill)) + 0.5) / FINER - (pe_l + base_lit)) / size
    lv = np.clip((ly + L.RULE["fillTop"]) / (L.RULE["fillTop"] + L.RULE["fillBottom"]), 0, 1)
    L._over(l_out, ramp(lv, l_stops)[:, None], l_fill)
    l_gloss = np.clip((-0.42 - ly) / (L.RULE["fillTop"] - 0.42), 0, 1) * 0.32
    L._over(l_out, np.array([255, 255, 240], np.float32), l_gloss[:, None] * l_fill)
    l_out[..., 3] *= 255
    lit_im = L.shrunk(L.image(l_out[pe_l * FINER:(pe_l + lit_h) * FINER, pe_l * FINER:(pe_l + lit_w) * FINER]), lit_w, lit_h)

    home = ART / "home"
    home.mkdir(exist_ok=True)
    for im, name in ((win_im, "rl_ar_win"), (lit_im, "rl_ar_lit")):
        im.save(home / f"{name}.png", optimize=True)
        print(f"  {name}: [{im.width}, {im.height}],")


def lined(im, w, name):
    """an icon of the app `w` units wide with the numbers' dark line round it; brought down once, softly, so that its edge is no saw"""
    im = im.convert("RGBa")
    k = 3  # pixels of the painting's own for a unit
    pad = 10 * k
    big = im.resize((w * k - 2 * pad, round((w * k - 2 * pad) * im.height / im.width)), Image.LANCZOS)
    a = np.pad(np.asarray(big).astype(float), ((pad, pad), (pad, pad), (0, 0)))
    line_ = on(blur(far(a[..., 3] <= 127, 24) * -1.0, 0.8) + 7 * k)[..., None]
    drop = np.roll(line_, 3 * k, 0)
    bronze = L.rgb(L.GOLD["under"])
    rgb = a[..., :3] + bronze * line_ * (1 - a[..., 3:4] / 255)
    whole = on(np.maximum(line_, drop) + a[..., 3:4] / 255)
    rgb += (bronze * 0.45) * on(whole - np.maximum(line_, a[..., 3:4] / 255))
    out = Image.fromarray(np.uint8(np.clip(np.dstack([rgb, whole * 255]), 0, 255)), "RGBa").convert("RGBA")
    save(small(out, w, w * out.height / out.width), name)


def near():
    """not so far out of focus that the star on the coin is lost: then it is a yellow stain"""
    coin = Image.open(ART / "rl_bw_c1.png").convert("RGBA")
    card = Image.open(ART / "rl_bw_k0.png").convert("RGBA")
    for i, (im, r) in enumerate(((coin, 2.8), (card, 5))):
        a = np.asarray(im.convert("RGBa")).astype(float)
        a = np.pad(a, ((36, 36), (36, 36), (0, 0)))
        a = np.dstack([blur(a[..., c], r) for c in range(4)])
        out = Image.fromarray(np.uint8(np.clip(a, 0, 255)), "RGBa").convert("RGBA")
        save(small(out, out.width * 0.4, out.height * 0.4), f"rl_bw_n{i}")


PARTS = {"star": star, "ticket": ticket, "words": words, "arch_win": arch_win, "fans": fans, "cut": cut, "near": near}
if __name__ == "__main__":
    for part in sys.argv[1:] or PARTS:
        PARTS[part]()
