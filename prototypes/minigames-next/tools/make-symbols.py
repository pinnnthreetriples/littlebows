"""The eight symbols of «Барабаны», the set of an illusionist and clockmaker, out of the painted originals in tools/symbols/ (WebP; they stand on a square of 1254).
In tools/symbols/old/ lies what the cards, the heart, the watch and the jester were laid of before: nothing reads it, it is there to go back to.
    python3 tools/make-symbols.py            all of them (numpy, Pillow), then node tools/build-assets.mjs
    python3 tools/make-symbols.py hat orb    only these are painted again; bits: the hearts and the confetti; fan: the discount's cards
    python3 tools/make-symbols.py smears     only what a reel at speed shows of them, out of the finished pictures
    python3 tools/make-symbols.py sheet      a look at them on the cloth: /tmp/symbols.png
Every symbol is laid of its parts, and its whole picture is those same parts where they rest: a part that begins to move leaves nothing behind and nothing jumps. Into art/home/:
  rl_s_<id>      the symbol at rest
  rl_s_<id>_b    the same smeared, for a reel at speed
  rl_p_<id>_*    the parts that move (games/reels/rig.ts)
  rl_sh_<id>     what it throws on the cloth: a shadow in its colours; the best payers a faint light of their own round it
  rl_lit_<id>    its shape in white light, its rim brighter; the game tints it
  rl_cf_<name>   a card of the fan of a discount that opens and shuts (games/reels/saleProp.ts); rl_tag: the small one the winners turn into; rl_cd_*: the cards that fly from the ribbon
                 of a launch (magic.ts); art/rl_bw_k*: those the big shows throw (then tools/make-show.py near). All of them are of one pack: the symbol's, stood upright
  rl_w_love, rl_w_bit: what flies off a heart, off the box: a small heart, a white bit of paper
and design/parts/reelsParts.ts: how big each stands (units of the stage) and where its middle is from the middle of the symbol; the points of its outline for the star dust."""
import functools
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from relief import GOLD

HERE = pathlib.Path(__file__).resolve().parent
SRC, ART, LOOK = HERE / "symbols", HERE.parent / "art/home", HERE.parent / "src/design/parts/reelsParts.ts"
IDS = "hat seven cards orb horse watch heart jester".split()
ALL = [*IDS, "fan", "bits"]
SIDE = 1254  # the square the originals were painted on
FINE = 3  # px a unit while it is painted
OUT = 1.2  # px a unit in the pictures: sharp on a screen of three px to a CSS px when a winner stands a fifth nearer
FIELD = 440  # units a side of the table the parts are laid on
N = FIELD * FINE

INK = np.array([26, 9, 30.0])


# ---- what of scipy.ndimage is needed here, in numpy ----
def blur(a, sigma):
    """a soft (Gaussian) picture; `sigma`: px, or (down, across)"""
    out = np.asarray(a, float)
    for axis, s in enumerate(sigma if isinstance(sigma, tuple) else (sigma, sigma)):
        if s < 0.2:
            continue
        r = int(np.ceil(3.2 * s))
        out = np.moveaxis(out, axis, -1)
        n = out.shape[-1] + 2 * r
        k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
        full = np.fft.rfft(np.pad(out, ((0, 0), (r, r)), mode="edge"), n + 2 * r) * np.fft.rfft(k / k.sum(), n + 2 * r)
        out = np.moveaxis(np.fft.irfft(full, n + 2 * r)[:, 2 * r : 2 * r + out.shape[-1]], -1, axis)
    return out


def nearest(whole, far):
    """for every px the nearest one of `whole`, no farther than about `far` px, and how far it is (jump flooding)"""
    h, w = whole.shape
    gy, gx = np.mgrid[0:h, 0:w]
    iy, ix = np.where(whole, gy, -9999), np.where(whole, gx, -9999)
    best = np.where(whole, 0.0, np.inf)
    step = 2 ** int(np.ceil(np.log2(far)))
    while step >= 1:
        py, px = np.pad(iy, step, constant_values=-9999), np.pad(ix, step, constant_values=-9999)
        for dy in (-step, 0, step):
            for dx in (-step, 0, step):
                if not dy and not dx:
                    continue
                part = np.s_[step + dy : step + dy + h, step + dx : step + dx + w]
                qy, qx = py[part], px[part]
                d = np.where(qy >= 0, np.hypot(qy - gy, qx - gx), np.inf)
                k = d < best
                best, iy, ix = np.where(k, d, best), np.where(k, qy, iy), np.where(k, qx, ix)
        step //= 2
    return np.clip(iy, 0, h - 1), np.clip(ix, 0, w - 1), best


def read(a, y, x, empty=True):
    """the picture between its px; outside of it there is nothing, or its edge goes on"""
    h, w = a.shape[:2]
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    v, u = y - y0, x - x0
    out = 0
    for dy, dx, k in ((0, 0, (1 - v) * (1 - u)), (0, 1, (1 - v) * u), (1, 0, v * (1 - u)), (1, 1, v * u)):
        q, p = y0 + dy, x0 + dx
        if empty:
            k = k * ((q >= 0) & (q < h) & (p >= 0) & (p < w))
        out = out + a[np.clip(q, 0, h - 1), np.clip(p, 0, w - 1)] * k[..., None]
    return out


def moved(a, m, off, empty=True):
    """px (y, x) of the new picture is px m·(y, x) + off of the old one"""
    y, x = np.mgrid[0:N, 0:N].astype(float)
    return read(a, m[0][0] * y + m[0][1] * x + off[0], m[1][0] * y + m[1][1] * x + off[1], empty)


def wider(k, n):
    """a mask grown by `n` px, or drawn in by -n"""
    im = Image.fromarray(np.uint8(k) * 255).filter((ImageFilter.MaxFilter if n > 0 else ImageFilter.MinFilter)(2 * abs(n) + 1))
    return np.asarray(im) > 127


def flood(k, y, x):
    """what of the mask hangs together with this px"""
    im = Image.fromarray(np.uint8(k) * 100)
    ImageDraw.floodfill(im, (int(x), int(y)), 200)
    return np.asarray(im) == 200


Y, X = (np.mgrid[0:N, 0:N] + 0.5) / FINE - FIELD / 2


def on(v):
    return np.clip(v, 0, 1)


def smooth(v, lo, hi):
    u = on((v - lo) / (hi - lo))
    return u * u * (3 - 2 * u)


def ramp(v, stops):
    s = [(at, [int(c[i : i + 2], 16) for i in (1, 3, 5)]) for at, c in stops]
    return np.stack([np.interp(v, [q[0] for q in s], [q[1][i] for q in s]) for i in range(3)], -1)


def lum(a):
    return (a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114) / 255


def mix(a, k, colour):
    a[..., :3] = a[..., :3] * (1 - k[..., None]) + colour * k[..., None]


def light(a, k, colour):
    """added as light is: what is bright already takes less"""
    a[..., :3] += (255 - a[..., :3]) * k[..., None] * np.asarray(colour, float) / 255


# ---- the originals ----
def original(name, wide=SIDE):
    """RGBA; its clear edge takes the colour of the nearest whole px, so that no white is left on it"""
    a = np.asarray(Image.open(SRC / f"{name}.webp").convert("RGBA")).astype(float)
    whole = wider(a[..., 3] > 250, -1)
    iy, ix, _ = nearest(whole, 16)
    a[..., :3] = np.where(whole[..., None], a[..., :3], a[iy, ix, :3])
    # a hair of the edge goes: the outline is drawn anew
    a[..., 3] = np.clip((a[..., 3] - 110) / 120, 0, 1) * 255
    return a, a.shape[1] / wide


def lay(src, scale, mid, at=(0, 0), turn=0.0, tall=1.0):
    """an original on the table: its point `mid` (px of its square) stands at `at`, units; `scale`: units to a px; turned by `turn` rad"""
    a, k = src
    c, s = np.cos(turn), np.sin(turn)
    back = np.array([[c / tall, -s / tall], [s, c]]) * k / (scale * FINE)
    off = np.array([mid[1], mid[0]]) * k - back @ (np.array([at[1], at[0]]) * FINE + N / 2)
    q = a.copy()
    q[..., :3] *= q[..., 3:] / 255
    big = k / (scale * FINE)
    if big > 1.2:
        q = np.stack([blur(q[..., i], big * 0.36) for i in range(4)], -1)
    out = moved(q, back, off)
    out[..., :3] = np.where(out[..., 3:] > 0.5, out[..., :3] * 255 / np.maximum(out[..., 3:], 0.5), 0)
    return np.clip(out, 0, 255)


# ---- the finish: the same light over all of them ----
def gilt(a):
    """how much of each px is gold: by its hue and its depth, 0..1"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    span = np.maximum(r - b, 1)
    share = (g - b) / span  # 0: red, 1: yellow
    return smooth(share, 0.14, 0.3) * (1 - smooth(share, 1.02, 1.1)) * smooth((r - b) / np.maximum(r, 1), 0.2, 0.42) * smooth(r, 24, 70)


def as_gold(a, was, k, deep=1.05, white=0.14):
    """Gold takes light as metal does: it grows brighter in its own hue. Before, the violet from below made it rose and the white from above milk: 8 to 21 % of its depth was lost. So where it is gold (`k`)
    only the brightness of the light is taken, the hue and the depth are the painted ones (`deep`: a breath more, for the app's gold); `white`: so much of the light's own colour stays as its glint"""
    top = np.maximum(was.max(-1, keepdims=True), 1)
    own = was / top
    own = np.clip(1 - (1 - own) * deep, 0, 1)
    to = own * np.maximum(a[..., :3].max(-1, keepdims=True), top)
    w = (k * (1 - white))[..., None]
    a[..., :3] = a[..., :3] * (1 - w) + np.minimum(to, 255) * w


def curve(a, lift, k=None):
    """the middle tones up by `lift`, the deepest stay deep; `k`: where. Gold is bright enough as it was painted: half of it, and what is too bright does not turn white"""
    gold = gilt(a)
    v = np.maximum(lum(a), 1e-3)
    to = v + lift * (1 - 0.5 * gold) * 4 * v * (1 - v) * smooth(v, 0.02, 0.3)
    q = a[..., :3] * (to / v)[..., None]
    spill = np.maximum(q.max(-1, keepdims=True) - 255, 0) * (1 - gold[..., None])
    q = np.minimum(np.minimum(q, 255) + spill * 0.4, 255)
    w = 1.0 if k is None else k[..., None]
    a[..., :3] = a[..., :3] * (1 - w) + q * w


def vivid(a, k):
    v = lum(a)[..., None] * 255
    a[..., :3] = np.clip(v + (a[..., :3] - v) * k, 0, 255)


def lit(a, rim=0.75, bounce=0.5, soft=2.4, warm=(255, 236, 190), cool=(134, 92, 255)):
    """a light rim on the upper left, violet from below"""
    was, gold = a[..., :3].copy(), gilt(a)
    solid = a[..., 3] / 255
    gy, gx = np.gradient(blur(solid, soft * FINE))
    n = np.hypot(gx, gy) + 1e-6
    edge = solid * smooth(n * FINE * soft, 0.12, 0.4)
    light(a, rim * edge * on((gx * 0.62 + gy * 0.78) / n) ** 1.5, warm)
    hy, hx = np.gradient(blur(solid, 3 * soft * FINE))
    m = np.hypot(hx, hy) + 1e-6
    light(a, bounce * solid * smooth(m * FINE * 3 * soft, 0.1, 0.4) * on((-hx * 0.45 - hy * 0.9) / m) ** 1.5, cool)
    as_gold(a, was, gold)
    return a


def lined(a, line=4.0, ink=INK, free=0.0):
    """a thin dark line round it, units; `free`: where there is so much less of it: another part joins it there"""
    solid = a[..., 3] / 255
    full = np.maximum(on(line * FINE - nearest(solid > 0.5, 16)[2] + 0.5) * (1 - free), solid)
    o = a.copy()
    o[..., :3] = np.where(full[..., None] > 0, (a[..., :3] * solid[..., None] + ink * (full - solid)[..., None]) / np.maximum(full, 1e-3)[..., None], 0)
    o[..., 3] = full * 255
    return o


def over(*layers):
    low = layers[0]
    for top in layers[1:]:
        a, b = low[..., 3:] / 255, top[..., 3:] / 255
        full = b + a * (1 - b)
        rgb = np.where(full > 0, (top[..., :3] * b + low[..., :3] * a * (1 - b)) / np.maximum(full, 1e-4), 0)
        low = np.concatenate([rgb, full * 255], -1)
    return low


def shaded(low, top, dx=2, dy=4, soft=5, a=0.55):
    """what lies on it throws a shadow on it"""
    k = np.roll(blur(top[..., 3] / 255, soft * FINE), (dy * FINE, dx * FINE), (0, 1)) * a
    low = low.copy()
    mix(low, k, INK)
    return low


def only(a, k):
    a = a.copy()
    a[..., 3] = a[..., 3] * k
    return a


def inside(*corners, soft=0.5):
    """1 inside the polygon of these corners, units"""
    im = Image.new("L", (N, N))
    ImageDraw.Draw(im).polygon([((x + FIELD / 2) * FINE, (y + FIELD / 2) * FINE) for x, y in corners], fill=255)
    return blur(np.asarray(im) / 255.0, soft * FINE)


def disc(x, y, r, soft=0.7):
    return on((r - np.hypot(X - x, Y - y)) / soft + 0.5)


def spun(a, x, y, turn):
    """the same, turned about a point"""
    c, s = np.cos(turn), np.sin(turn)
    m = np.array([[c, -s], [s, c]])
    p = np.array([(y + FIELD / 2) * FINE, (x + FIELD / 2) * FINE])
    return moved(a, m, p - m @ p)


def healed(a, hole, soft=2.0):
    """the hole takes the colours round it"""
    iy, ix, _ = nearest(~hole, 256)
    q = a[iy, ix]
    q = np.stack([blur(q[..., c], soft * FINE) for c in range(4)], -1)
    k = blur(hole.astype(float), 0.8 * FINE)[..., None]
    return a * (1 - k) + q * k


# ---- the eight: each gives its parts from the back to the front, [name, picture]; a part whose name begins with «-» is not seen at rest ----
def seven():
    s, mid, tall = 0.228, (636, 626), 1.075  # drawn up: the best payer stands over all but the jester
    small = lay(original("s_seven"), s, mid)
    a = lay(original("s_seven"), s, mid, tall=tall)
    for q in (small, a):
        r, g, b = q[..., 0], q[..., 1], q[..., 2]
        gem = on((r - np.maximum(g, b) * 1.5 - 8) / 40)
        curve(q, 0.10)
        curve(q, 0.16, gem)
        mix(q, 0.18 * gem * smooth(lum(q), 0.05, 0.4), np.array([255, 52, 92.0]))
    x, y = 26, -32  # its small gear: round, however tall the figure is
    gear = np.roll(only(small, disc(x, y, 24)), round(y * (tall - 1) * FINE), 0)
    return [["body", lined(lit(over(a, gear)))], ["gear", gear]]  # the gear is painted on the body too: it turns over itself


def hat():
    s, mid, tall = 0.232, (648, 634), 1.08
    a = lay(original("s_hat"), s, mid, tall=tall)

    def at(*p):
        return [((x - mid[0]) * s, (y - mid[1]) * s * tall) for x, y in p]

    # the light falls from the left: down the left third of its crown a band of satin, the right side goes into the shade; the brim that curls up shows its rose lining
    side = (X - at((180, 0))[0][0]) / ((900 - 180) * s)
    satin = np.exp(-(((side - 0.27 - (Y / 900)) / 0.055) ** 2)) + 0.45 * np.exp(-(((side - 0.4 - (Y / 900)) / 0.03) ** 2))
    crown = inside(*at((150, 330), (420, 300), (760, 150), (860, 150), (830, 560), (560, 700), (240, 760)), soft=5)
    lining = inside(*at((935, 830), (1010, 760), (1080, 640), (1130, 520), (1250, 470), (1250, 700), (1120, 860), (990, 930)), soft=7)
    velvet(a, crown * satin, crown * smooth(side, 0.5, 1.05), lining)
    a = lined(lit(a, rim=0.7, bounce=0.6), 4.2)
    # upside down: its opening behind what comes out of it, its rim and its crown before
    s, at = 0.226, (0, 6)
    u = lay(original("p_hat_up"), s, (627, 618), at)
    band = np.exp(-(((X + 46 - Y * 0.06) / 7) ** 2)) * (Y > -50)
    deep = np.exp(-(((X - at[0]) / 96) ** 2 + ((Y - at[1] + 84) / 24) ** 2) ** 2)
    velvet(u, band, smooth(X, 10, 100) * (Y > -40), deep * 0.8)
    glow = np.exp(-(((X - at[0]) / 74) ** 2 + ((Y - at[1] + 72) / 22) ** 2))
    u = lined(lit(u, rim=0.6, bounce=0.6), 4.2)
    # the front rim: under the lower half of the opening's ellipse
    ex, ey, rx, ry = at[0], at[1] - 86, 111, 32
    near = np.where(Y > ey, on((np.hypot((X - ex) / rx, (Y - ey) / ry) - 1) * 40 + 0.5), 0) * smooth(Y, ey - 1, ey + 3)
    mouth = u.copy()
    light(mouth, glow * 0.75, (255, 110, 230))
    return [["body", a], ["-mouth", only(mouth, on((ey + ry + 26 - Y) / 2) * (1 - 0 * near))], ["-front", only(u, near)]]


def velvet(a, satin, shade, lining):
    """the violet cloth up out of the dark and nearer to rose than the field is, so that the hat stands clear of it; `satin`: where it shines, `shade`: where it turns from the light,
    `lining`: where the rose silk inside it is seen"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    k = blur(on((b - g * 1.25 - 6) / 24) * on((b - r * 0.95) / 16), 0.5)
    red = on((r - np.maximum(g, b) * 1.6 - 8) / 30)
    v = lum(a)
    # velvet is dark where it is looked at straight and shines only where a fold turns away: deep plum, and a steep way up to the light
    mix(a, 0.94 * k, ramp(v, [(0, "#220450"), (0.03, "#400c8c"), (0.08, "#661ac2"), (0.17, "#9038ea"), (0.3, "#bc74fb"), (0.5, "#e4c0ff"), (1, "#fff2ff")]))
    mix(a, 0.92 * k * lining, ramp(v, [(0, "#8c0a5c"), (0.03, "#bc1a80"), (0.1, "#ea40aa"), (0.3, "#ff8ccf"), (1, "#fff0fa")]))
    mix(a, 0.55 * k * shade * (1 - lining), np.array([44, 6, 100.0]))
    light(a, 0.34 * k * satin * (1 - lining), (214, 160, 255))
    curve(a, 0.16, red)
    curve(a, 0.08)


def orb():
    s, mid = 0.2545, (627, 540)
    stand = lay(original("p_orb_stand"), s, mid)
    cx, cy, r = 0.0, (345 - mid[1]) * s, 415 * s
    d = np.hypot(X - cx, Y - cy)
    curve(stand, 0.05)
    stand = lined(lit(stand, rim=0.6, bounce=0.55), 3.4)
    ball = lay(original("p_orb_ball"), r / 617, (627, 620), (cx, cy))
    ball[..., 3] *= disc(cx, cy, r)
    mist(ball)
    # the mist that turns over it: its painted glint would go round with it, there it takes the other side of the ball
    turned = spun(ball, cx, cy, np.pi)
    glint = blur((np.hypot((X - cx) * 0.8 + (Y - cy) * 0.6 + r * 0.72, ((Y - cy) * 0.8 - (X - cx) * 0.6) * 0.62) < r * 0.34).astype(float), 3 * FINE)[..., None]
    whirl = ball * (1 - glint) + turned * glint
    whirl[..., 3] = 255 * smooth(r * 0.86 - d, 0, r * 0.2)
    # the glass over it: a cold light along its edge, the glint of a window
    shell = smooth(d, r * 0.72, r) * disc(cx, cy, r)
    up = on((-(X - cx) * 0.6 - (Y - cy) * 0.8) / np.maximum(d, 1))
    spot = np.exp(-((((X - cx) * 0.8 - (Y - cy) * 0.6) / (r * 0.3)) ** 2 + (((X - cx) * 0.6 + (Y - cy) * 0.8 + r * 0.66) / (r * 0.13)) ** 2) ** 2)
    gloss = np.zeros((N, N, 4))
    gloss[..., :3] = 255 * (1 - shell[..., None] * 0.5) + np.array([110, 226, 255.0]) * shell[..., None] * 0.5
    gloss[..., 3] = 255 * on(0.8 * spot + shell**2 * (0.25 + 0.6 * up**2))
    ball = shaded(lined(ball, 3.4), stand, 0, 2, 4, 0.5)
    return [["ball", ball], ["whirl", whirl], ["gloss", gloss], ["stand", stand]]


def mist(a):
    """the heart of it brighter: the dark of its space is a deep teal, not black"""
    v = lum(a)
    mix(a, 0.5 * (1 - smooth(v, 0.05, 0.42)), np.array([8, 92, 150.0]))
    curve(a, 0.12)
    vivid(a, 1.08)


def horse():
    s = 0.227
    pole = lay(original("s_horse"), 0.226, (624, 620), (6, 0))
    # the pole alone: what of it is seen above and below the horse, the middle made of its own twist
    k = 0.226
    x0 = 6
    turn = 60 * k  # one twist of it, units
    a0, a1 = (190 - 620) * k, (330 - 620) * k
    src_y = np.where((Y > a1) & (Y < (900 - 620) * k), a0 + np.mod(Y - a0, turn * 2), Y)
    yy, xx = (src_y + FIELD / 2) * FINE - 0.5, (X + FIELD / 2) * FINE - 0.5
    column = read(pole, yy, xx)
    wide = np.where((Y < (100 - 620) * k) | (Y > (1085 - 620) * k), 24, 11.5)
    column[..., 3] *= on(wide - np.abs(X - x0) + 0.5)
    curve(column, 0.04)
    column = lined(lit(column, rim=0.4, bounce=0.5), 3.6)
    a = lay(original("p_horse_nopole"), s, (610, 600), (0, 2))
    curve(a, 0.03)
    a = lined(lit(a, rim=0.55, bounce=0.6), 3.8)
    return [["pole", shaded(column, a, 2, 3, 4, 0.6)], ["body", a]]


# the four of 24 Dec 2026: the jester's mask, the hand of cards, the heart with the keyhole, the watch of four hours; what they were before is in symbols/old/ and in git
def within(a, *corners, soft=0.8):
    """1 inside the polygon of these corners, px of an original"""
    im = Image.new("L", a.shape[1::-1])
    ImageDraw.Draw(im).polygon(corners, fill=255)
    return blur(np.asarray(im) / 255.0, soft)


def round_(a, x, y, r, soft=1.0):
    """1 inside a circle, px of an original"""
    gy, gx = np.mgrid[0 : a.shape[0], 0 : a.shape[1]]
    return on((r - np.hypot(gx - x, gy - y)) / soft + 0.5)


def drawn_in(a, hole, x, y, k=0.6):
    """what lies under a part that moves: along every ray from (x, y) the hole takes what is painted behind its edge, mirrored and drawn out (`k`): the pleats, the facets, the rays go on under it"""
    h, w = hole.shape
    gy, gx = np.mgrid[0:h, 0:w]
    dx, dy = gx - x, gy - y
    r, way = np.hypot(dx, dy), np.arctan2(dy, dx)
    steps, rays = np.arange(0, int(np.hypot(h, w))), np.linspace(-np.pi, np.pi, 1441)
    py, px = (np.round(y + np.sin(rays)[:, None] * steps)).astype(int), (np.round(x + np.cos(rays)[:, None] * steps)).astype(int)
    held = (py >= 0) & (py < h) & (px >= 0) & (px < w)
    into = held & hole[np.clip(py, 0, h - 1), np.clip(px, 0, w - 1)]
    edge = into.shape[1] - np.argmax(into[:, ::-1], 1) + 3.0  # the last px of the hole on each ray, and past its soft rim
    edge = blur(np.where(into.any(1), edge, 0)[None], (0, 3))[0]
    at = np.interp(way, rays, edge)
    to = at + (at - r) * k
    q = a.copy()
    q[..., :3] *= q[..., 3:] / 255
    q = read(q, y + np.sin(way) * to, x + np.cos(way) * to)
    q[..., :3] = np.where(q[..., 3:] > 0.5, q[..., :3] * 255 / np.maximum(q[..., 3:], 0.5), 0)
    m = blur(hole.astype(float), 1.2)[..., None]
    return a * (1 - m) + q * m, np.where(hole, at - r, 0)


def jester():
    """a porcelain mask in a cap of three horns; what moves: the horns (the net), the bells on them, its lids, the ruff under its chin"""
    src, s, mid = original("n_jester", 770)[0], 0.3467, (385, 452)
    # its irises were cut through with the ground: they are whole
    for x, y in ((303, 503), (476, 488)):
        eye = round_(src, x, y, 26) > 0.5
        rgb = src[..., :3]
        lost = eye & (src[..., 3] < 250)
        src[lost, :3] = np.array([14, 96, 40.0]) + 0.25 * rgb[lost]
        src[..., 3] = np.where(eye, 255, src[..., 3])
    jaw = [(183, 500), (203, 560), (219, 600), (242, 640), (262, 662), (281, 682), (303, 703), (330, 724), (358, 742), (388, 752), (424, 742), (447, 723), (470, 702), (492, 681), (508, 660), (521, 639), (533, 619), (543, 599), (560, 560), (587, 500)]
    head = within(src, *jaw, (620, 562), (800, 562), (800, -20), (-20, -20), (-20, 562), (150, 562))
    bells, hung = [], np.zeros(head.shape)
    for name, (x, y), r, (kx, ky) in (("left", (87, 609), 53, (86, 549)), ("right", (686, 609), 53, (686, 549)), ("top", (520, 181), 49, (526, 126))):
        k = np.maximum.reduce([round_(src, x, y, r), round_(src, kx, ky, 15), round_(src, kx - 14, ky + 3, 12), round_(src, kx + 15, ky + 4, 12)])
        hung = np.maximum(hung, k)
        a = lay((only(src, k), 1), s, mid)
        curve(a, 0.1)
        bells.append([f"bell_{name}", lined(lit(a, rim=0.5, bounce=0.4), 3)])
    ruff, deep = drawn_in(only(src, (1 - head) * (1 - hung) * within(src, (120, 590), (650, 590), (650, 905), (120, 905))), head > 0.5, 387, 648)
    ruff[..., 3] *= 1 - smooth(deep, 60, 84)
    mix(ruff, 0.72 * smooth(deep, -6, 26) + 0.28 * np.exp(-((np.maximum(0, nearest(head > 0.5, 32)[2]) / 12) ** 2)) * (deep <= 0), np.array([70, 26, 22.0]))
    a = lay((ruff, 1), s, mid)
    curve(a, 0.05)
    ruff = lined(lit(a, rim=0.4, bounce=0.45), 4)
    a = lay((only(src, head * (1 - hung)), 1), s, mid)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    curve(a, 0.14, on((r - np.maximum(g, b) * 1.9 - 14) / 40))  # the ruby silk up out of the dark; the black stays black
    under = smooth(Y, (600 - mid[1]) * s, (640 - mid[1]) * s)  # on the ruff a thinner line
    a = lined(lit(a, rim=0.7, bounce=0.55), 4, free=0.45 * under)
    # its lids: porcelain with a gold hem and black lashes, down over the whole eye
    lids = []
    for name, top, low, lash in (
        ("left", [(357, 525), (342, 500), (324, 479), (299, 465), (270, 463), (245, 466), (228, 473)], [(236, 489), (252, 507), (275, 519), (301, 523), (329, 523)], [(218, 470), (236, 490), (254, 507), (277, 517), (303, 521), (330, 521), (355, 525)]),
        ("right", [(424, 517), (436, 490), (452, 469), (474, 454), (500, 448), (524, 450), (543, 459)], [(533, 477), (515, 494), (497, 504), (470, 509), (446, 511)], [(552, 452), (533, 475), (515, 492), (496, 502), (470, 507), (447, 510), (426, 517)]),
    ):
        k = within(src, *top, *low, soft=1.2)
        gy = np.mgrid[0 : src.shape[0], 0 : src.shape[1]][0]
        v = on((gy - 452) / 66)
        lid = np.zeros(src.shape)
        lid[..., :3] = ramp(v, [(0, "#d9b48a"), (0.25, "#f6e4cc"), (0.6, "#fff6ea"), (1, "#e2bf98")])
        lid[..., 3] = 255 * k
        for wide, colour, up in ((15, "#e8a01c", 5), (9, "#ffe27a", 6), (13, "#1c0a08", 0)):
            im = Image.new("L", src.shape[1::-1])
            ImageDraw.Draw(im).line([(x, y - up) for x, y in lash], fill=255, width=wide, joint="curve")
            m = blur(np.asarray(im) / 255.0, 1.2)
            lid[..., :3] = lid[..., :3] * (1 - m[..., None]) + ramp(np.zeros((1, 1)), [(0, colour)])[0, 0] * m[..., None]
            lid[..., 3] = np.maximum(lid[..., 3], 255 * m * (up == 0))
        lids.append([f"-lid_{name}", lay((lid, 1), s, mid)])
    return [["ruff", ruff], ["head", a], *bells, *lids]


@functools.cache
def pack():
    """The one pack of the game, as its front card lies in the painting (leaning a little): its face with the ruby star, the face with no sign on it, its other side"""
    src = original("n_cards", 900)[0]
    front = within(src, (470, -6), (868, 91), (890, 107), (903, 135), (903, 170), (773, 836), (757, 870), (736, 888), (700, 891), (405, 838), (294, 813), (267, 797), (255, 768), (259, 735), (399, 62), (411, 30), (436, 5))
    page = within(src, (433, 20), (878, 122), (738, 853), (276, 765), soft=1)  # inside of the gold border
    r, g, b = src[..., 0], src[..., 1], src[..., 2]
    gem = within(src, (645, 101), (662, 200), (692, 290), (737, 380), (801, 467), (720, 503), (642, 583), (582, 673), (525, 788), (508, 700), (478, 612), (428, 512), (361, 420), (440, 367), (518, 288), (588, 200)) > 0.5
    corners = np.maximum.reduce([within(src, *c) for c in (((380, -10), (580, 20), (562, 60), (440, 152), (380, 152)), ((742, 60), (900, 90), (880, 250), (822, 242)), ((270, 636), (332, 643), (414, 780), (405, 830), (240, 800)), ((600, 880), (622, 790), (725, 706), (790, 706), (770, 880)))])
    leaf = np.maximum(on(((r - b) / np.maximum(r, 1) - 0.58) / 0.08) * smooth(r, 20, 60), on((0.3 - lum(src)) / 0.08)) * corners
    leaf = blur(wider(wider(leaf > 0.5, 3), -3).astype(float), 0.9)  # with the white glints on them
    leaf = np.maximum(leaf, on(9 - np.hypot(*(np.mgrid[0 : src.shape[0], 0 : src.shape[1]] - np.array([843, 734])[:, None, None]))))  # a hole between the last leaf and the border
    border = blur((page < 0.5).astype(float), 1)
    # the ivory whole again: its light from round the stone, a grain as it has
    clean = (blur(page, 12) > 0.97) & ~wider(gem, 26) & (blur(corners, 6) < 0.3)
    k = clean.astype(float)
    near = blur(k, 46)
    low = np.stack([(blur(src[..., i] * k, 46) + 0.02 * blur(src[..., i] * k, 130) / np.maximum(blur(k, 130), 1e-4)) / (near + 0.02) for i in range(3)], -1)  # in the middle of the stone's place none is near: there from farther off
    rnd = np.random.default_rng(7)
    grain = sum(w * n / n.std() for w, n in ((2.2, blur(rnd.normal(size=k.shape), 1.4)), (2.6, blur(rnd.normal(size=k.shape), 7)), (3.4, blur(rnd.normal(size=k.shape), 26))))
    ivory = np.clip(low + grain[..., None] * np.array([1, 1.05, 1.25]), 0, 255)
    fill = blur((wider(gem, 24)).astype(float), 6)[..., None]
    card = src.copy()
    card[..., :3] = card[..., :3] * (1 - fill) + ivory * fill
    blank = only(card, front)
    # the star of our own card, as big as the stone was, in the light the stone had
    star, kk = original("p_card_star", 1060)
    ink = within(star, *((x * kk, y * kk) for x, y in ((528, 436), (632, 616), (853, 642), (701, 783), (767, 1021), (528, 910), (294, 1018), (359, 780), (208, 640), (428, 615))), soft=0.7)
    q = star.copy()
    red = 1 - smooth(gilt(q), 0.2, 0.6)
    mix(q, 0.94 * red, ramp(lum(q), [(0, "#280006"), (0.13, "#6c0212"), (0.24, "#b80820"), (0.36, "#ee1a2c"), (0.55, "#ff4a44"), (0.74, "#ffa07c"), (0.9, "#ffeccc"), (1, "#ffffff")]))
    q[..., 3] *= ink
    grow, lean, (cx, cy) = 0.7, 0.2, (580, 448)
    c, sn = np.cos(lean) / grow, np.sin(lean) / grow
    gy, gx = np.mgrid[0 : src.shape[0], 0 : src.shape[1]].astype(float)
    q[..., :3] *= q[..., 3:] / 255
    big = kk / grow
    if big > 1.1:
        q = np.stack([blur(q[..., i], big * 0.34) for i in range(4)], -1)
    ux, uy = gx - cx, gy - cy
    top = read(q, (748 + uy * c - ux * sn) * kk, (530 + ux * c + uy * sn) * kk)
    cover = top[..., 3:] / 255
    for away, soft, much in (((14, 8), 11, 0.5), ((4, 2), 3, 0.5)):
        dark = np.roll(blur(cover[..., 0], soft), away, (0, 1)) * much
        mix(card, dark * page, np.array([92, 36, 14.0]))
    card[..., :3] = card[..., :3] * (1 - cover) + top[..., :3]
    # the fire in it: where the light goes in, and where it comes out
    for fx, fy, wide, a in ((512, 392, 46, 0.62), (652, 520, 34, 0.5), (580, 572, 24, 0.4)):
        light(card, a * cover[..., 0] * red_of(card) * np.exp(-(((gx - fx) ** 2 + (gy - fy) ** 2) / wide**2)), (255, 186, 70))
    card = only(card, front)
    # the other side of the pack: the same border and leaves, in it lozenges of ruby and black enamel
    lx, ly = ((gx - 580) * np.cos(0.2) + (gy - 444) * np.sin(0.2)), (-(gx - 580) * np.sin(0.2) + (gy - 444) * np.cos(0.2))
    u, v = lx / 88 + ly / 146, lx / 88 - ly / 146
    fu, fv = np.mod(u, 1) - 0.5, np.mod(v, 1) - 0.5
    odd = np.mod(np.floor(u) + np.floor(v), 2) < 1
    rim = 0.5 - np.maximum(np.abs(fu), np.abs(fv))  # 0 at a lozenge's edge
    fall = on(0.86 - (lx + 190) / 900 - (ly + 330) / 1500)
    one = on(0.34 + 0.75 * rim + 0.34 * (-(fu + fv) * 0.4 - (fu - fv) * 0.5)) * (0.62 + 0.5 * fall)
    ruby = ramp(on(one), [(0, "#30000a"), (0.3, "#7c0216"), (0.55, "#cc0a24"), (0.8, "#ff2c3e"), (1, "#ff8a78")])
    black = ramp(on(one * 0.8), [(0, "#050204"), (0.5, "#160a0e"), (1, "#4c2a30")])
    back = card.copy()
    face_ = np.where(odd[..., None], ruby, black)
    mix(face_, 0.7 * np.exp(-((rim / 0.022) ** 2)), np.array([255, 74, 70.0]) * 0.8)
    inner = blur(1 - border, 8)
    face_ *= (0.42 + 0.58 * smooth(inner, 0.45, 0.95))[..., None]
    put = (1 - border) * (1 - leaf)
    # what of the ivory still shines round the leaves goes into their shadow
    halo = leaf * (1 - blur(wider(leaf > 0.5, -5).astype(float), 1.5)) * smooth(lum(src), 0.4, 0.62) * (1 - smooth((r - b) / np.maximum(r, 1), 0.66, 0.86))
    dark = blur(leaf, 6) * 0.6 * put
    mix(face_, dark, np.array([8, 2, 6.0]))
    back[..., :3] = src[..., :3] * (1 - 0.8 * halo * page)[..., None] * (1 - put[..., None]) + face_ * put[..., None]
    return {"star": card, "blank": blank, "back": back}


def cards():
    """a hand of cards: the ivory one with the ruby star before those with their lozenges to the eye; both pictures lean as the front one does"""
    out = {}
    for name in ("back", "star"):
        a = lay((pack()[name], 1), 0.289, (450, 444))
        curve(a, 0.06)
        a = lined(lit(a, rim=0.55, bounce=0.35, soft=2), 3.4)
        # it lies on the one under it: a soft dark edge goes with it wherever it is
        full = np.maximum(a[..., 3] / 255, blur(a[..., 3] / 255, 3.2 * FINE) * 0.62)
        a[..., :3] = np.where(full[..., None] > 0, (a[..., :3] * a[..., 3:] / 255 + INK * (full[..., None] - a[..., 3:] / 255)) / np.maximum(full, 1e-3)[..., None], 0)
        a[..., 3] = full * 255
        out[name] = a
    return [["=", spun(out["back"], *HAND, FANNED[0])], ["=", spun(out["back"], *HAND, FANNED[1])], ["star", out["star"]], ["-back", out["back"]]]


def red_of(a):
    return on((a[..., 0] - np.maximum(a[..., 1], a[..., 2]) * 1.5 - 8) / 40)


def heart():
    """a crystal in gold and diamonds; what moves: the gear on it, round the plate with the keyhole, the key; out of the keyhole comes light"""
    src, s, mid = original("n_heart", 750)[0], 0.35, (350, 452)
    x, y = 355, 493
    d = np.hypot(*(q - c for q, c in zip(np.mgrid[0 : src.shape[0], 0 : src.shape[1]], (y, x))))
    metal = (np.maximum(gilt(src), (lum(src) > 0.75) * (src[..., 2] < src[..., 1])) > 0.4) & (d < 141) | (d < 98)
    gear = blur(wider(wider(metal, 4), -3).astype(float), 0.8) * (d < 143)
    plate = round_(src, 355, 491.5, 85)
    hole = (lum(src) < 0.13) & (np.abs(d) < 84)
    stone, _ = drawn_in(healed(src, (wider(gilt(src) > 0.2, 5) & (d > 138) | (round_(src, 354, 316, 42) > 0)) & (d < 260), 0.4), d < 146, x, y, 0.4)
    k = blur((wider(metal, 5) & (d < 143)).astype(float), 1.2)[..., None]
    body = src * (1 - k) + stone * k
    # the gear lies in the crystal: a dark edge round where it was
    mix(body, 0.5 * np.exp(-(((d - 112) / 34) ** 2)), np.array([92, 0, 52.0]))
    key = within(src, (528, 176), (534, 184), (548, 187), (566, 190), (583, 196), (594, 203), (604, 205), (640, 212), (780, 210), (780, -20), (440, -20), (440, 176))

    def at(px, py):
        return (px - mid[0]) * s, (py - mid[1]) * s

    a = lay((only(body, 1 - key), 1), s, mid)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    gem = on((r - g * 1.5 - 8) / 30) * on((b - g * 1.02) / 16)
    curve(a, 0.1, gem)
    curve(a, 0.04)
    seat = disc(*at(566, 186), 34 * s, 2)
    a = lined(lit(a, rim=0.65, bounce=0.4), 4, free=seat)
    parts = []
    for name, k in (("gear", gear), ("plate", plate)):
        q = lay((only(src, k), 1), s, mid)
        curve(q, 0.06)
        parts.append([name, lined(q, 1.6, np.array([74, 8, 34.0]))])
    turn = TURN["heart"]["key"]
    k = lay((only(src, key), 1), s, (567, 190), PIVOT["heart"], -turn)
    curve(k, 0.05)
    # the light in the keyhole and out of it: white at its heart, gold, rose, in rays
    q = np.zeros(src.shape)
    q[..., 3] = 255.0 * hole
    slot = lay((q, 1), s, mid)[..., 3] / 255
    hx, hy = at(355, 480)
    far, way = np.hypot(X - hx, Y - hy), np.arctan2(Y - hy, X - hx)
    ray = on(0.5 + 0.5 * np.cos(way * 9 + 0.6)) ** 5 * 0.8 + on(0.5 + 0.5 * np.cos(way * 14 - 1.1)) ** 9 * 0.6
    halo = np.exp(-((far / 26) ** 2)) * 0.9 + np.exp(-((far / 58) ** 2)) * (0.22 + 0.62 * ray)
    k_ = np.maximum(blur(slot, 0.8 * FINE), on(halo) * smooth(86 - far, 0, 30))
    flash = np.zeros((N, N, 4))
    flash[..., :3] = ramp(on(np.maximum(blur(slot, FINE), halo)), [(0, "#ff5aa8"), (0.3, "#ff9a5c"), (0.55, "#ffd45e"), (0.8, "#fff4c4"), (1, "#ffffff")])
    flash[..., 3] = 255 * k_
    return [["key", lined(lit(k, rim=0.4, bounce=0.4), 3.8), turn], ["body", a], *parts, ["-flash", flash]]


def watch():
    """a gold case, a dial of blue rays; what moves: its two hands, the chain (the net); as it strikes, a lid of light opens over it"""
    src, s, mid = original("n_watch", 704)[0], 0.35, (345, 452)
    cx, cy = 337, 514.5
    r, b = src[..., 0], src[..., 2]
    metal = on((r - b + 30) / 50)
    short = within(src, (178, 395), (206, 401), (251, 415), (259, 431), (324, 477), (300, 508), (243, 457), (217, 462), (209, 446)) * metal
    long = within(src, (532, 392), (500, 397), (457, 408), (447, 427), (353, 481), (379, 512), (448, 462), (462, 450), (485, 450), (513, 412)) * metal
    ruby = round_(src, cx, cy, 39)
    # the dial without them: the rays from both sides of a hand meet under it
    h, w = src.shape[:2]
    gy, gx = np.mgrid[0:h, 0:w]
    dx, dy = gx - cx, gy - cy
    d, way = np.hypot(dx, dy), np.arctan2(dy, dx)
    gone = wider((short + long + round_(src, cx, cy, 50)) > 0.3, 11)
    dial = src.copy()
    clean = np.zeros(dial.shape)
    weight = np.zeros(d.shape)
    for turn in np.concatenate([np.arange(0.1, 1.3, 0.04), -np.arange(0.1, 1.3, 0.04)]):
        far = np.maximum(d, 66)  # there is nothing but the ruby in the middle
        qx, qy = cx + far * np.cos(way + turn), cy + far * np.sin(way + turn)
        ok = read((~gone & (b > r * 1.25)).astype(float)[..., None], qy, qx)[..., 0]
        k = ok**4 * np.exp(-abs(turn) * 9)
        clean += read(src, qy, qx) * k[..., None]
        weight += k
    clean /= np.maximum(weight, 1e-6)[..., None]
    # what many rays make together is smooth: fine rays of its own over it
    rays = np.interp(way, np.linspace(-np.pi, np.pi, 721), blur(np.random.default_rng(3).normal(size=721)[None], (0, 0.9))[0])
    clean[..., :3] = np.clip(clean[..., :3] * (1 + 0.34 * rays * smooth(d, 20, 70))[..., None], 0, 255)
    m = blur(gone.astype(float), 2)[..., None] * (weight > 1e-5)[..., None]
    dial = dial * (1 - m) + clean * m
    # the marks of ten and two: those of eight and four, mirrored
    for corners in ([(133, 632), (150, 646), (206, 606), (192, 588)], [(541, 632), (524, 645), (468, 606), (480, 588)]):
        k = within(src, *((x, 2 * cy - y) for x, y in corners), soft=1.5)[..., None]
        dial = dial * (1 - k) + read(src, 2 * cy - gy, gx.astype(float)) * k
    dial[..., 3] = src[..., 3]
    a = lay((dial, 1), s, mid)
    curve(a, 0.06)
    case = lined(lit(a, rim=0.6, bounce=0.5), 4)
    at, spot = TURN["watch"], PIVOT["watch"]
    hands = {}
    for name, k in (("short", short), ("long", long)):
        q = lay((only(src, k), 1), s, (cx, cy), spot, -at[name])
        curve(q, 0.08)
        hands[name] = lined(q, 1.5, np.array([6, 8, 50.0]))
    hub = lay((only(src, ruby), 1), s, mid)
    curve(hub, 0.1)
    # the lid of light: a glass with the twelve hours in rays, brightest at its rim
    ux, uy = X - spot[0], Y - spot[1]
    far, way = np.hypot(ux, uy) / LID, np.arctan2(uy, ux)
    beam = on(0.5 + 0.5 * np.cos(way * 12)) ** 14
    lid = np.zeros((N, N, 4))
    k = on(0.46 + 0.4 * beam * np.exp(-(((far - 0.74) / 0.12) ** 2)) + 0.5 * np.exp(-(((far - 0.93) / 0.05) ** 2)) + 0.5 * np.exp(-((far / 0.34) ** 2)) + 0.2 * on(1 - np.hypot(ux + 30, uy + 34) / 60))
    lid[..., :3] = ramp(k, [(0, "#1a4cff"), (0.35, "#4c96ff"), (0.6, "#a8dcff"), (0.85, "#f4fbff"), (1, "#ffffff")])
    lid[..., 3] = 255 * k * on((1 - far) * LID * 0.8)
    return [["case", case], ["short", hands["short"], at["short"]], ["long", over(hands["long"], lined(hub, 1.4, np.array([6, 8, 50.0]))), at["long"]], ["-lid", lid]]


# ---- what goes out ----
def cut(a, whole=False):
    """what is painted of the table, and where its middle is; `whole`: the symbol, whose middle stays the middle"""
    ys, xs = np.nonzero(a[..., 3] > 6)
    x0, x1, y0, y1 = xs.min() / FINE - FIELD / 2, (xs.max() + 1) / FINE - FIELD / 2, ys.min() / FINE - FIELD / 2, (ys.max() + 1) / FINE - FIELD / 2
    if whole:
        x1, y1 = max(-x0, x1), max(-y0, y1)
        x0, y0 = -x1, -y1
    pad = 2
    w, h = (2 * int(np.ceil((hi - lo) / 2 + pad)) for lo, hi in ((x0, x1), (y0, y1)))
    cx, cy = round((x0 + x1) / 2), round((y0 + y1) / 2)
    left, top = round((cx - w / 2 + FIELD / 2) * FINE), round((cy - h / 2 + FIELD / 2) * FINE)
    im = Image.fromarray(np.uint8(np.clip(a, 0, 255))).crop((left, top, left + w * FINE, top + h * FINE))
    return im, (w, h, cx, cy)


def small(im, w, h, k=OUT):
    return im.convert("RGBa").resize((round(w * k), round(h * k)), Image.LANCZOS).convert("RGBA")


def save(im, name):
    im.save(ART / f"{name}.png", optimize=True)


AURA = {"seven": ("#ff2e4d", 0.5), "hat": ("#b45cff", 0.62), "horse": ("#ffc04a", 0.4)}
ROOM = 46  # units round the symbol for its shadow and its light


def thrown(a, sid, w, h):
    """its shadow on the cloth, dark and close where it stands and softer away from it; round the best payers a light of their own"""
    W, H = w + 2 * ROOM, h + 2 * ROOM
    f = 1
    alpha = Image.fromarray(np.uint8(a[..., 3])).resize((FIELD, FIELD), Image.BOX)
    big = Image.new("L", (W + 80, H + 80))
    big.paste(alpha, ((W + 80 - FIELD) // 2, (H + 80 - FIELD) // 2))
    m = np.asarray(big).astype(float) / 255
    near, far = np.roll(blur(m, 4 * f), 7, 0), np.roll(blur(m, 13 * f), 16, 0)
    dark = on(np.maximum(near * 0.8, far * 0.85))
    out = np.zeros((*m.shape, 4))
    out[..., :3] = np.array([3, 4, 24.0])
    out[..., 3] = dark
    if sid in AURA:
        colour, k = AURA[sid]
        glow = on(np.maximum(blur(m, 11), blur(m, 20) * 0.9)) * k
        c = ramp(np.zeros((1, 1)), [(0, colour)])[0, 0]
        full = glow + dark * (1 - glow)
        # the light lies round the shadow: over it where it is far, under it close to the foot
        g = glow * (1 - 0.45 * dark)
        out[..., :3] = (c * g[..., None] + out[..., :3] * (dark * (1 - g))[..., None]) / np.maximum(g + dark * (1 - g), 1e-4)[..., None]
        out[..., 3] = np.maximum(full, 0)
    y, x = np.mgrid[0 : m.shape[0], 0 : m.shape[1]]
    e = np.minimum(np.minimum(x - 40, W + 39 - x), np.minimum(y - 40, H + 39 - y))
    out[..., 3] *= 255 * on(e / 10)
    im = Image.fromarray(np.uint8(np.clip(out, 0, 255))).crop((40, 40, 40 + W, 40 + H))
    k = 100 / max(W, H)
    save(im.convert("RGBa").resize((round(W * k), round(H * k)), Image.LANCZOS).convert("RGBA"), f"rl_sh_{sid}")
    return W, H


SMEAR = 1000  # units: how long the stroke is that a reel at speed draws of a symbol: over two cells, so that three of them are woven at any height and none has an edge
# the silk a symbol is seen as at speed, from the shade to the shine; it is woven of its own colours only: [the ground of it, then the threads in it: whose, where, how wide, how many]
SILKS = {
    "ruby": [(0, "#46001e"), (0.3, "#9c0430"), (0.55, "#e4183e"), (0.8, "#ff5450"), (1, "#ffc890")],
    "violet": [(0, "#22086a"), (0.3, "#5212ba"), (0.55, "#8e2cee"), (0.8, "#c46cff"), (1, "#fbd8ff")],
    "magenta": [(0, "#48084a"), (0.3, "#8c1078"), (0.55, "#d0229a"), (0.8, "#ff5ec0"), (1, "#ffdcf2")],
    "teal": [(0, "#04246e"), (0.3, "#0660b4"), (0.55, "#0ca6dc"), (0.8, "#42e6f6"), (1, "#eafff6")],
    "gold": [(0, "#5c1c04"), (0.3, "#b04a04"), (0.55, "#f08e10"), (0.8, "#ffc436"), (1, "#fff2c0")],
    "royal": [(0, "#0a106a"), (0.3, "#1434b4"), (0.55, "#2a6cf6"), (0.8, "#64aaff"), (1, "#eef6ff")],
    "rose": [(0, "#50063a"), (0.3, "#a60e62"), (0.55, "#ee2886"), (0.8, "#ff70b4"), (1, "#ffe0f0")],
    "emerald": [(0, "#043028"), (0.3, "#06724a"), (0.55, "#0eb866"), (0.8, "#4eee94"), (1, "#e6ffe0")],
    "scarlet": [(0, "#42000c"), (0.3, "#a40a14"), (0.55, "#f02c1c"), (0.8, "#ff7c3e"), (1, "#ffe2a4")],
    "onyx": [(0, "#0c0618"), (0.3, "#1e1034"), (0.55, "#382250"), (0.8, "#74548e"), (1, "#ecdcff")],
    "ivory": [(0, "#7a2c50"), (0.3, "#d4688c"), (0.55, "#ffbc9c"), (0.8, "#ffe8c4"), (1, "#ffffff")],
}
WOVEN = {
    "seven": ["ruby", ("gold", -0.7, 0.16, 0.6), ("gold", 0.72, 0.14, 0.5), ("rose", 0.1, 0.5, 0.28)],
    "hat": ["violet", ("ruby", -0.08, 0.32, 0.36), ("magenta", 0.72, 0.25, 0.8), ("gold", -0.72, 0.1, 0.5)],
    "cards": ["ivory", ("ruby", 0.2, 0.24, 0.9), ("onyx", -0.78, 0.2, 1.0), ("ruby", -0.56, 0.16, 0.9), ("gold", -0.36, 0.08, 0.8), ("gold", 0.84, 0.1, 0.9)],
    "orb": ["teal", ("royal", -0.4, 0.4, 0.4), ("emerald", 0.36, 0.3, 0.3), ("gold", -0.8, 0.1, 0.6), ("gold", 0.8, 0.1, 0.6)],
    "horse": ["gold", ("ivory", 0.24, 0.3, 0.5), ("ruby", -0.24, 0.16, 0.6), ("royal", 0.0, 0.12, 0.6)],
    "watch": ["royal", ("teal", 0.0, 0.3, 0.4), ("ivory", -0.5, 0.05, 0.6), ("ivory", 0.46, 0.05, 0.6), ("gold", -0.8, 0.15, 1.0), ("gold", 0.78, 0.15, 1.0)],
    "heart": ["rose", ("magenta", 0.3, 0.4, 0.4), ("magenta", -0.4, 0.3, 0.3), ("gold", 0.0, 0.12, 0.7), ("gold", -0.86, 0.09, 0.8), ("gold", 0.86, 0.09, 0.8)],
    "jester": ["scarlet", ("onyx", -0.62, 0.2, 1.1), ("onyx", 0.6, 0.2, 1.1), ("ivory", 0.0, 0.16, 1.0), ("emerald", -0.22, 0.05, 0.9), ("emerald", 0.22, 0.05, 0.9), ("gold", 0.36, 0.07, 0.8), ("gold", -0.36, 0.07, 0.8)],
}
FINEST = (0.8, 0.24)  # px a unit across and down: its threads are thin, along them nothing is
HOT = 5  # white-hot threads in it


def smeared(im, sid, w, h):
    """What the eye sees of it on a reel at speed: a stroke of silk in its own colours. Run together px by px its drawing drips (a dial leaves a cup, gold goes khaki), so it is woven:
    threads of one colour each, as wide as the symbol is, the light on them as on the folds of a cloth. Every thread begins and ends where it likes, over the better part of a
    cell, so that it runs in between those of its neighbours: a stream of colours, not a row of tiles. A few of them are white-hot and longer than all the others"""
    solid = np.asarray(im.convert("RGBA").resize((w, h), Image.LANCZOS)).astype(float)[..., 3] / 255
    H = SMEAR
    rnd = np.random.default_rng(IDS.index(sid) + 5)
    x, y = np.arange(w), np.arange(H)[:, None] / H  # y 1: its front
    xs = np.flatnonzero(solid.sum(0) > h * 0.12)
    mid, half = (xs[0] + xs[-1]) / 2, (xs[-1] - xs[0]) / 2
    side = (x - mid) / half

    def noise(step, low=-1.0, high=1.0):
        knots = np.arange(0, w + step, step)
        return np.interp(x, knots, rnd.uniform(low, high, len(knots)))

    # the light on the folds: broad ones, narrow ones, single threads; the most of it in the front half
    fold = 0.49 + 0.13 * noise(34) + 0.13 * noise(10) + 0.17 * noise(3) + 0.1 * (1 - side**2)
    v = on(fold[None] + 0.15 * np.exp(-(((y - 0.62) / 0.2) ** 2)) - 0.1 * smooth(y, 0.45, 0.0))
    ground, *threads = WOVEN[sid]
    c = ramp(v, SILKS[ground])
    for name, at, wide, many in threads:
        k = blur(on((many * np.exp(-(((side - at) / wide) ** 2)) - noise(3.2, 0.04, 1)) * 5)[None], (0, 0.6))[0]
        mix(c, np.repeat(k[None], H, 0), ramp(v, SILKS[name]))
    # its sides turn away into its own deep colour: gold half seen through on the navy would be khaki
    rim = 1 - smooth(np.minimum(x - xs[0], xs[-1] - x), 2, 18)
    mix(c, 0.8 * np.repeat(rim[None], H, 0), ramp(np.full((1, 1), 0.3), SILKS[ground])[0, 0])
    # where every thread begins and ends: bundles of them, then each by itself
    tail = on(0.12 + 0.07 * noise(46) + 0.1 * noise(14) + 0.12 * noise(4.5))
    front = 1 - on(0.12 + 0.07 * noise(38) + 0.1 * noise(13) + 0.12 * noise(4.5))
    k = smooth(y - tail[None], 0, 0.14) * smooth(front[None] - y, 0, 0.09)
    # white-hot ones: thin, over the whole length, brightest at their front
    shine = ramp(np.full((1, 1), 1.0), SILKS[ground])[0, 0] * 0.4 + 255 * 0.6
    for n in range(HOT):
        at, wide, ends = mid + half * (-0.8 + 1.6 * (n + rnd.uniform(0.2, 0.8)) / HOT), rnd.uniform(1.2, 2.6), rnd.uniform(0.75, 0.96)
        long = rnd.uniform(0.45, 0.75)
        one = np.exp(-(((x - at) / wide) ** 2))[None] * smooth(y, ends - long, ends - 0.05) * (1 - smooth(y, ends - 0.03, ends + 0.02))
        halo = 0.4 * np.exp(-(((x - at) / (wide * 4)) ** 2))[None] * smooth(y, ends - long * 0.8, ends - 0.05) * (1 - smooth(y, ends - 0.03, ends + 0.02))
        mix(c, on(one + halo), shine)
        k = np.maximum(k, one)
    k = k * smooth(np.minimum(y, 1 - y), 0, 0.02) * smooth(np.minimum(x - xs[0], xs[-1] - x), -1, 12)[None]
    a = np.concatenate([np.clip(c, 0, 255), 255 * k[..., None]], -1)
    save(Image.fromarray(np.uint8(a)).convert("RGBa").resize((round(w * FINEST[0]), round(H * FINEST[1])), Image.LANCZOS).convert("RGBA"), f"rl_s_{sid}_b")
    return w, H


EDGE, DEEP, HALO = 72, 18, 24  # the dust's points on the outline and inside; units round the shape for its rim's light


def spread(p, n, seed):
    """n of the points, each the farthest from all before it: any first of them cover the whole"""
    out = [seed]
    d = np.hypot(*(p - p[seed]).T)
    while len(out) < n:
        i = int(d.argmax())
        out.append(i)
        d = np.minimum(d, np.hypot(*(p - p[i]).T))
    return p[out]


def traced(im, sid, w, h):
    a = im.getchannel("A").resize((w, h)).point(lambda v: 255 * (v > 128))
    a = np.pad(np.asarray(a.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))) > 0, 1)
    core = a[1:-1, 1:-1] & a[:-2, 1:-1] & a[2:, 1:-1] & a[1:-1, :-2] & a[1:-1, 2:]
    edge, deep = np.argwhere(a[1:-1, 1:-1] & ~core)[:, ::-1], np.argwhere(core)[::7, ::-1]
    e, i = spread(edge, EDGE, 0), spread(deep, DEEP + 8, len(deep) // 2)[:DEEP]
    p = []
    for n in range(EDGE):
        p.append(e[n])
        if n % 4 == 3 and n // 4 < DEEP:
            p.append(i[n // 4])
    shape = np.zeros((h + 2 * HALO, w + 2 * HALO))
    shape[HALO:-HALO, HALO:-HALO] = a[1:-1, 1:-1]
    rim = np.clip(wider(shape > 0, 2).astype(float) - wider(shape > 0, -3), 0, 1)
    k = np.maximum(np.maximum(blur(shape, 3) * 0.3, blur(rim, 1.6)), on(blur(rim, 9) * 2) * 0.6)
    out = np.full((*k.shape, 4), 255.0)
    out[..., 3] = 255 * k
    save(Image.fromarray(np.uint8(out)).resize((round((w + 2 * HALO) * 0.56), round((h + 2 * HALO) * 0.56)), Image.LANCZOS), f"rl_lit_{sid}")
    return (w + 2 * HALO, h + 2 * HALO), [int(v) for x, y in p for v in (x - w // 2, y - h // 2)]


def paint(sid):
    """its pictures; what the game must know of them"""
    parts = globals()[sid]()
    whole, size, place, turns = None, {}, {}, {}
    for name, a, *turn in parts:
        rest = spun(a, *PIVOT[sid], turn[0]) if turn else a
        hidden = name.startswith("-")
        if not hidden:
            whole = rest if whole is None else over(whole, rest)
    for name, a, *turn in parts:
        if len(parts) == 1 or (sid, name) in ALONE or name == "=":
            continue
        key = f"rl_p_{sid}_{name.lstrip('-')}"
        im, (w, h, cx, cy) = cut(a)
        save(small(im, w, h, COARSE.get(key, OUT)), key)
        size[key], place[key] = [w, h], [cx, cy]
        if turn:
            turns[key] = turn[0]
    im, (w, h, _, _) = cut(whole, True)
    save(small(im, w, h), f"rl_s_{sid}")
    size[f"rl_s_{sid}"] = [w, h]
    size[f"rl_s_{sid}_b"] = smeared(im, sid, w, h)
    size[f"rl_sh_{sid}"] = thrown(whole, sid, w, h)
    size[f"rl_lit_{sid}"], dust = traced(im, sid, w, h)
    return {"size": size, "place": place, "turns": turns, "dust": dust}


# what turns stands upright in its picture and is turned at rest: about here, units; and the parts that are the whole picture itself
PIVOT = {"watch": ((337 - 345) * 0.35, (514.5 - 452) * 0.35), "heart": ((567 - 350) * 0.35, (190 - 452) * 0.35)}
TURN = {"watch": {"short": -0.932, "long": 1.013}, "heart": {"key": 0.417}}
LID = 84  # units: the lid of light of the watch
HAND, FANNED = ((500 - 450) * 0.289, (834 - 444) * 0.289), (-0.5585, -0.3054)  # where the hand holds the cards; how far the two behind are turned from the front one
ALONE = {("hat", "body"), ("seven", "body")}
COARSE = {"rl_p_orb_gloss": 0.6, "rl_p_orb_whirl": 0.9, "rl_p_heart_flash": 0.6, "rl_p_watch_lid": 0.7}  # soft light needs fewer px
KEPT = HERE / "symbols" / "made.json"


def write(made):
    def table(key):
        return ",\n".join("  " + ", ".join(f"{n}: [{', '.join(map(str, v))}]" for n, v in made[s][key].items()) for s in ALL if made[s][key])

    dust = "\n".join(f"  {s}: [{', '.join(map(str, made[s]['dust']))}]," for s in IDS)
    rest = ", ".join(f"{n}: {v}" for s in ALL for n, v in made[s]["turns"].items())
    LOOK.write_text(
        "// Made by tools/make-symbols.py with the symbols' pictures. How big each stands, units; where the middle of a part is from the middle of its symbol, how it is\n"
        "// turned there; where the dust of a symbol that has gone hangs: x, y after x, y from its middle.\n"
        'import type { Sym } from "./reels";\n'
        f"export const symbolSize = {{\n{table('size')},\n}} as const satisfies Readonly<Record<string, readonly [number, number]>>;\n"
        f"export const partAt = {{\n{table('place')},\n}} as const satisfies Readonly<Record<string, readonly [number, number]>>;\n"
        f"export const partTurn: Readonly<Record<string, number>> = {{ {rest} }};\n"
        f"export const reelsDust: Readonly<Record<Sym, readonly number[]>> = {{\n{dust}\n}};\n",
        encoding="utf-8",
    )


# ---- the pack upright: the discount's fans, what flies from the launch, what the big shows throw ----
PAGE = ((433, 20), (878, 122), (738, 853), (276, 765))  # the corners of the face inside of its gold, as it lies in the painting
FACE, BORDER = (463, 752), (26, 24, 26, 46)  # that face stood upright, px; what of the card is round it: left, top, right, below (there its thickness is seen)
CARD = (FACE[0] + BORDER[0] + BORDER[2], FACE[1] + BORDER[1] + BORDER[3])
CARD_MID = (BORDER[0] + FACE[0] / 2, BORDER[1] + FACE[1] / 2)
AMETHYST = [(0, "#14002e"), (0.12, "#3a0684"), (0.28, "#6c1ad6"), (0.46, "#9a3cff"), (0.66, "#c98aff"), (0.86, "#f0dcff"), (1, "#ffffff")]
SAPPHIRE = [(0, "#000826"), (0.14, "#021a66"), (0.3, "#0636b4"), (0.46, "#0f5cf0"), (0.64, "#3f9aff"), (0.84, "#b4deff"), (1, "#ffffff")]


def upright(a):
    """what leans in the painting stands straight, square to the eye"""
    (w, h), (left, top, _, _) = FACE, BORDER
    m = []
    for (x, y), (u, v) in zip(PAGE, ((0, 0), (w, 0), (w, h), (0, h))):
        m += [[u, v, 1, 0, 0, 0, -u * x, -v * x], [0, 0, 0, u, v, 1, -u * y, -v * y]]
    k = np.linalg.solve(np.array(m, float), np.array(PAGE, float).ravel())
    v, u = np.mgrid[0 : CARD[1], 0 : CARD[0]].astype(float)
    u, v = u - left, v - top
    d = k[6] * u + k[7] * v + 1
    q = a.copy()
    q[..., :3] *= q[..., 3:] / 255
    out = read(q, (k[3] * u + k[4] * v + k[5]) / d, (k[0] * u + k[1] * v + k[2]) / d)
    out[..., :3] = np.where(out[..., 3:] > 0.5, out[..., :3] * 255 / np.maximum(out[..., 3:], 0.5), 0)
    return np.clip(out, 0, 255)


def rimmed(d, wide):
    """the gold rim of a stone out of the distance to the stone's outer edge: RGB and how much of it there is"""
    r = on(1 - ((d - wide / 2) / (wide / 2)) ** 2)
    h = np.sqrt(r) * wide / 2
    gy, gx = np.gradient(blur(h, 1.1))
    lit_ = 0.6 - 0.34 * gx - 0.46 * gy - 0.3 * np.exp(-((d / 1.6) ** 2)) - 0.34 * np.exp(-(((d - wide) / 2.2) ** 2))
    return ramp(on(lit_), GOLD), on(d + 0.5) * on(wide + 0.5 - d)


def moon_():
    """the amethyst moon of the old card, cut out along its gold"""
    a, k = original("n_moon", 1254)
    y, x = np.mgrid[0 : a.shape[0], 0 : a.shape[1]] / k
    cover = on((MOON[0][2] - np.hypot(x - MOON[0][0], y - MOON[0][1])) * k / 1.4 + 0.5) * on((np.hypot(x - MOON[1][0], y - MOON[1][1]) - MOON[1][2]) * k / 1.4 + 0.5)
    a[..., 3] *= cover
    stone = 1 - smooth(gilt(a), 0.2, 0.6)
    mix(a, 0.85 * stone, ramp(lum(a), AMETHYST))
    return a, k, MOON[2]


def gear_():
    """a sapphire cut as a gear: its facets are those of the great ruby, seen in blue; gold round it and round its hub"""
    n = 1000
    y, x = (np.mgrid[0:n, 0:n] + 0.5 - n / 2).astype(float)
    r, t = np.hypot(x, y), np.arctan2(y, x) + np.pi / 8
    # eight teeth, narrower at their tips; no corner is sharper than its rim can go round
    aside = np.abs(np.mod(t / (np.pi / 4), 1) - 0.5) * np.pi / 4 * r
    solid = blur(((r < 340) | ((r < 456) & (aside < 118 - (r - 340) * 0.26))).astype(float), 12) > 0.5
    d = np.minimum(nearest(~solid, 128)[2], 200) * solid
    d = np.where(solid, np.minimum(d, np.maximum(r - 112, 0)), 0)
    src = original("n_cards", 900)[0]
    k, wide = 0.31, 38
    a = np.zeros((n, n, 4))
    c, sn = np.cos(0.35) * k, np.sin(0.35) * k
    v = lum(read(src[..., :3], 432 + x * sn + y * c, 582 + x * c - y * sn, False))
    # a bevel inside of the gold: the side to the light is bright, the other deep
    cut_ = wide + 26
    gy, gx = np.gradient(blur(np.minimum(d, cut_), 1.5))
    v = on((v - 0.24) * 1.45 + 0.24 + (d < cut_) * (-0.1 * gx - 0.16 * gy) + 0.12 * np.exp(-(((d - cut_) / 3) ** 2)))
    a[..., :3] = ramp(v, SAPPHIRE) * (1 - 0.7 * np.exp(-np.maximum(d - wide, 0) / 8))[..., None]
    gold, cover = rimmed(d, wide)
    mix(a, cover, gold)
    a[..., 3] = 255 * on(d)
    return a, 1.0, (n / 2, n / 2)


MOON = ((659.5, 609, 276.5), (828, 568, 178), (668, 606))  # its outer circle, the one bitten out of it, its middle: px of the original


@functools.cache
def face(name):
    """a card of the pack upright, its picture CARD px: star, back; moon and gear are the same ivory with another stone"""
    if name in ("star", "back"):
        return upright(pack()[name])
    card = upright(pack()["blank"])
    sign, k, mid = moon_() if name == "moon" else gear_()
    grow, lean = {"moon": (0.68, -0.2), "gear": (0.42, 0.0)}[name]
    y, x = np.mgrid[0 : CARD[1], 0 : CARD[0]].astype(float)
    x, y = x - CARD_MID[0], y - CARD_MID[1]
    c, s = np.cos(lean) / grow, np.sin(lean) / grow
    q = sign.copy()
    q[..., :3] *= q[..., 3:] / 255
    q = np.stack([blur(q[..., i], k / grow * 0.4) for i in range(4)], -1)
    top = read(q, (mid[1] + y * c - x * s) * k, (mid[0] + x * c + y * s) * k)
    cover = top[..., 3:] / 255
    for away, soft, much in (((14, 8), 11, 0.5), ((4, 2), 3, 0.5)):
        mix(card, np.roll(blur(cover[..., 0], soft), away, (0, 1)) * much, np.array([92, 36, 14.0]))
    card[..., :3] = card[..., :3] * (1 - cover) + top[..., :3]
    return card


def dealt(name, high, at=(0, 0), turn=0.0, line=4.0, rim=0.55, lift=0.06):
    """a card on the table, `high` units, in the light the symbol has"""
    a = lay((face(name), 1), high / CARD[1], (CARD[0] / 2, CARD[1] / 2), at, turn)
    curve(a, lift)
    return lined(lit(a, rim=rim, bounce=0.35, soft=2), line)


def fan():
    """the cards of the great fan; the small fan with «%» that the winners of a discount turn into; the two that fly from the launch's magic; the three the big shows throw"""
    size = {}
    for name in ("star", "back", "moon", "gear"):
        a = dealt(name, 372)
        # it lies on the one under it: a soft dark edge
        full = np.maximum(a[..., 3] / 255, blur(a[..., 3] / 255, 4 * FINE) * 0.7)
        a[..., :3] = np.where(full[..., None] > 0, (a[..., :3] * a[..., 3:] / 255 + INK * (full[..., None] - a[..., 3:] / 255)) / np.maximum(full, 1e-3)[..., None], 0)
        a[..., 3] = full * 255
        im, (w, h, _, _) = cut(a, True)
        save(small(im, w, h, 1.3), f"rl_cf_{name}")
        size[f"rl_cf_{name}"] = [w, h]
    out = None
    for name, turn in (("moon", -0.92), ("gear", 0.92), ("back", -0.47), ("back", 0.47), ("star", 0.0)):
        a = dealt(name, 160, (np.sin(turn) * 96, 62 - np.cos(turn) * 96), turn, 3.2)
        out = a if out is None else over(shaded(out, a, 0, 2, 4, 0.5), a)
    pct = Image.open(ART.parent / "rl_tag_pct.png").convert("RGBA")
    w = 136 * FINE
    pct = pct.resize((w, round(pct.height * w / pct.width)), Image.LANCZOS)
    top = Image.new("RGBA", (N, N))
    top.paste(pct, (N // 2 - w // 2, N // 2 - pct.height // 2 + 26 * FINE))
    top = np.asarray(top).astype(float)
    im, (w, h, _, _) = cut(over(shaded(out, top, 0, 4, 7, 0.7), top), True)
    save(small(im, w, h, 1.4), "rl_tag")
    size["rl_tag"] = [w, h]
    # small and on the move: a stronger line, no shadow of their own
    for name, sign, wide, high, k in (("rl_cd_star", "star", 136, 214, 1.44), ("rl_cd_back", "back", 136, 214, 1.44), ("rl_bw_k0", "star", 186, 292, 1.0), ("rl_bw_k1", "moon", 186, 292, 1.0), ("rl_bw_k2", "back", 186, 292, 1.0)):
        im = centred(dealt(sign, high - 8, line=3.4 if k > 1 else 2.6, lift=0.09), wide, high)
        im = small(im, wide, high, k)
        save(im, name) if k > 1 else im.save(ART.parent / f"{name}.png", optimize=True)
    return {"size": size, "place": {}, "turns": {}, "dust": []}


def centred(a, w, h):
    """the middle of the table, w by h units"""
    x, y = (N - w * FINE) // 2, (N - h * FINE) // 2
    return Image.fromarray(np.uint8(np.clip(a, 0, 255))).crop((x, y, x + w * FINE, y + h * FINE))


def bits():
    """a small heart of the ruby glass, a bit of white paper: the game tints them"""
    size = {}
    for name, w, h in (("love", 44, 40), ("bit", 26, 34)):
        x, y = X / (w / 2 - 3), Y / (h / 2 - 3)
        if name == "love":
            q = 1 - (x**2 + (-y * 1.05 + 0.18 - 0.6 * np.sqrt(np.abs(x))) ** 2)
        else:
            q = np.minimum(1 - np.abs(x), 1 - np.abs(y)) * 3
        a = np.zeros((N, N, 4))
        v = on(0.62 - 0.3 * x - 0.36 * y)
        a[..., :3] = ramp(v, [(0, "#a8145c"), (0.45, "#ff4f9c"), (0.75, "#ffb0d6"), (1, "#ffffff")] if name == "love" else [(0, "#b8b8cc"), (0.5, "#f0f0f8"), (1, "#ffffff")])
        a[..., 3] = 255 * on(q * 14)
        a = lined(a, 1.6)
        im = Image.fromarray(np.uint8(np.clip(a, 0, 255))).crop((N // 2 - w * FINE // 2, N // 2 - h * FINE // 2, N // 2 + w * FINE // 2, N // 2 + h * FINE // 2))
        save(small(im, w, h, 1.4), f"rl_w_{name}")
        size[f"rl_w_{name}"] = [w, h]
    return {"size": size, "place": {}, "turns": {}, "dust": []}


def sheet():
    """all of them on the cloth of the drums, as big as on a phone of three px to a CSS px, and once more as small as a bad one shows them"""
    made = json.loads(KEPT.read_text())
    cell, high = 292, 470
    cloth = Image.open(ART / "rl_dr_i.png").convert("RGB").resize((cell, high))
    out = Image.new("RGB", (cell * 4, high * 2 + 170), (6, 8, 40))
    for i, s in enumerate(IDS):
        x, y = i % 4 * cell, i // 4 * high
        out.paste(cloth, (x, y))
        for name in (f"rl_sh_{s}", f"rl_s_{s}"):
            w, h = made[s]["size"][name]
            p = Image.open(ART / f"{name}.png").convert("RGBA").resize((w, h), Image.LANCZOS)
            out.paste(p, (x + cell // 2 - w // 2, y + high // 2 - h // 2), p)
        tiny = out.crop((x, y, x + cell, y + high)).resize((97, 156), Image.LANCZOS)
        out.paste(tiny, (i * 146 + 20, high * 2 + 8))
    out.save("/tmp/symbols.png")


if __name__ == "__main__":
    todo = sys.argv[1:] or ALL
    if todo != ["sheet"]:
        made = json.loads(KEPT.read_text()) if KEPT.exists() else {}
        if todo == ["smears"]:
            todo = []
            for sid in IDS:
                made[sid]["size"][f"rl_s_{sid}_b"] = smeared(Image.open(ART / f"rl_s_{sid}.png"), sid, *made[sid]["size"][f"rl_s_{sid}"])
        for sid in todo:
            made[sid] = paint(sid) if sid in IDS else globals()[sid]()
            print(sid, list(made[sid]["size"].items())[-1])
        KEPT.write_text(json.dumps(made))
        if all(s in made for s in ALL):
            write(made)
    if KEPT.exists() and all(s in json.loads(KEPT.read_text()) for s in IDS):
        sheet()
