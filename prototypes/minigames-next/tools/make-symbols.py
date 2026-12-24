"""The eight symbols of «Барабаны», the set of an illusionist and clockmaker, out of the painted originals in tools/symbols/ (WebP; they stand on a square of 1254).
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
  rl_cf_<name>   a card of the great fan of a discount (games/reels/saleFan.ts); rl_tag: the small one the winners turn into
  rl_w_love, rl_w_bit: what flies off a heart, off the box: a small heart, a white bit of paper
and design/parts/reelsParts.ts: how big each stands (units of the stage) and where its middle is from the middle of the symbol; the points of its outline for the star dust."""
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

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
def gilded(a):
    """where it is gold: lifted, its deep amber turns pale, so the light goes past it"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    share = g / np.maximum(r, 1)
    return on((r - b - 50) / 50) * smooth(share, 0.36, 0.5) * (1 - smooth(share, 0.9, 1.0))


def curve(a, lift, k=None):
    """the middle tones up by `lift`, the deepest stay deep; `k`: where"""
    v = np.maximum(lum(a), 1e-3)
    lift = lift * (1 - 0.85 * gilded(a))
    to = v + lift * 4 * v * (1 - v) * smooth(v, 0.02, 0.3)
    q = a[..., :3] * (to / v)[..., None]
    spill = np.maximum(q.max(-1, keepdims=True) - 255, 0)
    q = np.minimum(np.minimum(q, 255) + spill * 0.4, 255)
    w = 1.0 if k is None else k[..., None]
    a[..., :3] = a[..., :3] * (1 - w) + q * w


def vivid(a, k):
    v = lum(a)[..., None] * 255
    a[..., :3] = np.clip(v + (a[..., :3] - v) * k, 0, 255)


def lit(a, rim=0.75, bounce=0.5, soft=2.4, warm=(255, 236, 190), below=(180, 82, 15)):
    """a light rim on the upper left, the amber of the stage from below: violet there turned the gold to rose"""
    solid = a[..., 3] / 255
    gy, gx = np.gradient(blur(solid, soft * FINE))
    n = np.hypot(gx, gy) + 1e-6
    edge = solid * smooth(n * FINE * soft, 0.12, 0.4)
    light(a, rim * edge * on((gx * 0.62 + gy * 0.78) / n) ** 1.5, warm)
    hy, hx = np.gradient(blur(solid, 3 * soft * FINE))
    m = np.hypot(hx, hy) + 1e-6
    light(a, bounce * solid * smooth(m * FINE * 3 * soft, 0.1, 0.4) * on((-hx * 0.45 - hy * 0.9) / m) ** 1.5, below)
    return a


def lined(a, line=4.0, ink=INK):
    """a thin dark line round it, units"""
    solid = a[..., 3] / 255
    full = np.maximum(on(line * FINE - nearest(solid > 0.5, 16)[2] + 0.5), solid)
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


GOLD = [(0, "#2e0f04"), (0.2, "#7a3a0a"), (0.42, "#cf8416"), (0.62, "#f8c23c"), (0.82, "#ffe68e"), (1, "#fffdf0")]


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
    a = lined(lit(a, rim=0.9, bounce=0.85), 4.2)
    # upside down: its opening behind what comes out of it, its rim and its crown before
    s, at = 0.226, (0, 6)
    u = lay(original("p_hat_up"), s, (627, 618), at)
    band = np.exp(-(((X + 46 - Y * 0.06) / 7) ** 2)) * (Y > -50)
    deep = np.exp(-(((X - at[0]) / 96) ** 2 + ((Y - at[1] + 84) / 24) ** 2) ** 2)
    velvet(u, band, smooth(X, 10, 100) * (Y > -40), deep * 0.8)
    glow = np.exp(-(((X - at[0]) / 74) ** 2 + ((Y - at[1] + 72) / 22) ** 2))
    u = lined(lit(u, rim=0.7, bounce=0.7), 4.2)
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
    mix(a, 0.94 * k, ramp(v, [(0, "#22053f"), (0.03, "#420c7c"), (0.08, "#6a1cb8"), (0.17, "#9438e6"), (0.34, "#c888ff"), (1, "#f4e2ff")]))
    mix(a, 0.92 * k * lining, ramp(v, [(0, "#5e0636"), (0.03, "#9a1060"), (0.1, "#d62c8e"), (0.3, "#ff74bc"), (1, "#ffe0f2")]))
    mix(a, 0.5 * k * shade * (1 - lining), np.array([72, 10, 140.0]))
    light(a, 0.32 * k * satin * (1 - lining), (214, 160, 255))
    curve(a, 0.16, red)
    curve(a, 0.08)


def face(name):
    """a card for the small fan, read at a glance: its painted gold border with the rubies, inside of it one clean enamel lit from the upper left and its sign alone, whole, nearer
    to the eye; on the two behind it stands in the corner that is seen. (The great fan of the discount takes the cards as they were painted: there they are big.)"""
    wide, x0, y0, x1, y1 = {"star": (1060, 90, 73, 969, 1386), "back": (1060, 65, 34, 994, 1401), "moon": (1254, 228, 0, 1025, 1216)}[name]
    a, k = original(f"p_card_{name}", wide)
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w] / k
    span = x1 - x0
    u, v, tall = (x - x0) / span, (y - y0) / span, (y1 - y0) / span  # shares of its width, both
    # the panel inside of the border and of its corner rubies
    edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, tall - v)) - 0.112
    corner = np.hypot(np.minimum(u, 1 - u) - 0.1, np.minimum(v, tall - v) - 0.1) - 0.128
    inner = np.minimum(edge, corner)
    panel = smooth(inner, 0, 0.012)[..., None]
    shine = np.exp(-(((u - 0.24) / 0.5) ** 2 + ((v - 0.26 * tall) / 0.52) ** 2))
    enamel = ramp(on(0.24 + 0.72 * shine - 0.16 * smooth(v, 0.7 * tall, tall)), {
        "star": [(0, "#eec898"), (0.3, "#fbe6c2"), (0.62, "#fff6e2"), (1, "#ffffff")],
        "moon": [(0, "#86085e"), (0.3, "#c21e8e"), (0.68, "#ea3cb0"), (1, "#ff8cdc")],
        "back": [(0, "#0648a4"), (0.3, "#0e7be0"), (0.68, "#2ea2ff"), (1, "#98dcff")],
    }[name])
    # the border's shadow falls into it, a thin gold line runs round it
    mix(enamel, 0.55 * (1 - smooth(inner, 0, 0.055)) * (0.5 if name == "star" else 1), np.array([74, 20, 40.0]) if name == "star" else INK)
    line = np.exp(-(((inner - 0.055) / 0.0075) ** 2))
    mix(enamel, line * 0.85, np.array([232, 164, 52.0]) if name == "star" else np.array([255, 214, 120.0]))
    out = a.copy()
    curve(out, 0.06)
    out[..., :3] = out[..., :3] * (1 - panel) + enamel * panel
    # the sign
    r, g, b, l = a[..., 0], a[..., 1], a[..., 2], lum(a)
    if name == "back":
        sign = on((262 - np.hypot(x - 530, y - 718)) * k * 0.5 + 0.5)
    else:
        pts = {"star": [(530, 432), (616, 618), (858, 652), (700, 796), (776, 1024), (530, 884), (286, 1024), (360, 796), (202, 652), (446, 618)],
               "moon": [(382, 620), (400, 500), (470, 400), (580, 340), (700, 326), (832, 350), (832, 388), (720, 420), (650, 490), (622, 570), (640, 660), (700, 720), (790, 750), (930, 716), (936, 750), (860, 820), (740, 880), (600, 890), (480, 830), (406, 740)]}[name]
        im = Image.new("L", (w, h))
        ImageDraw.Draw(im).polygon([(px * k, py * k) for px, py in pts], fill=255)
        sign = blur(np.asarray(im) / 255.0, 0.7)
    top = a.copy()
    if name == "moon":  # its facets in ivory
        gem = blur(on((b - g * 1.2 - 4) / 24), 0.6)[..., None]
        top[..., :3] = top[..., :3] * (1 - gem) + ramp(l, [(0, "#b48cc0"), (0.14, "#ecd6e6"), (0.3, "#fff4dc"), (0.6, "#ffffff"), (1, "#ffffff")]) * gem
    elif name == "back":  # what is seen between its teeth and its spokes is the night of its works
        metal = on((r - b * 1.25) / 40) * on((g - b) / 30)
        mix(top, 0.8 * metal, ramp(on(l * 1.25), [(0, "#4a1c06"), (0.25, "#a85a10"), (0.45, "#f0a428"), (0.7, "#ffd766"), (1, "#fffbe0")]))
        mix(top, smooth(0.26 - l, 0, 0.18) * 0.7, np.array([4, 20, 84.0]))
    else:
        red = on((r - np.maximum(g, b) * 1.5 - 8) / 40)
        mix(top, 0.8 * red, ramp(l, [(0, "#5a0016"), (0.14, "#a80a2c"), (0.3, "#ec1c40"), (0.46, "#ff3c58"), (0.75, "#ff9aa0"), (1, "#ffffff")]))
    top[..., 3] *= sign
    top[..., :3] *= top[..., 3:] / 255
    # how much bigger than painted, its middle there, how far aside and up it stands (shares of the card's width), how it leans
    grow, (mx, my), dx, dy, lean = {"star": (1.06, (530, 736), 0, 0, 0), "moon": (0.74, (640, 608), -0.17, -0.31, 0.24), "back": (0.9, (530, 718), 0.165, -0.31, 0)}[name]
    c, s = np.cos(lean) / grow, np.sin(lean) / grow
    qx, qy = x - (x0 + x1) / 2 - dx * span, y - (y0 + y1) / 2 - dy * span
    big = read(top, (my + qy * c - qx * s) * k, (mx + qx * c + qy * s) * k)
    cover = big[..., 3:] / 255
    dark = np.roll(blur(cover[..., 0], 0.024 * w), (round(0.022 * w), round(0.01 * w)), (0, 1))[..., None] * (0.5 if name == "star" else 0.8) * panel
    out[..., :3] = out[..., :3] * (1 - dark) + (np.array([96, 24, 40.0]) if name == "star" else INK) * dark
    out[..., :3] = out[..., :3] * (1 - cover) + big[..., :3]
    return out, k


def cards():
    # the ruby diamond, two harlequin backs under it; all three turn about one foot: [name, how it leans, how far its middle is from the foot]
    (fx, fy), s, out = PIVOT["cards"], 0.232, []
    lean = TURN["cards"]
    front, k = original("s_cards", 700)
    for name, src, turn, reach in (("moon", harlequin(front), 0.0, 141), ("back", harlequin(front), 0.0, 143), ("star", front, STAR, 141)):
        a = lay((src, k), s, (350, 490), (fx + np.sin(turn) * reach, fy - np.cos(turn) * reach), turn)
        curve(a, 0.05)
        out.append(lined(lit(a, rim=0.6, bounce=0.3, soft=2), 3.4))
    moon, back, star = out
    # what lies on a card darkens it where both of them rest
    fall = spun(star, fx, fy, -lean["back"])
    under = spun(spun(back, fx, fy, lean["back"]), fx, fy, -lean["moon"])
    return [["moon", shaded(moon, under, 0, 4, 6, 0.32), lean["moon"]], ["back", shaded(back, fall, 0, 4, 6, 0.32), lean["back"]], ["star", star]]


def harlequin(front):
    """the back of the same card: its frame and its corners, and silk diamonds, black and ruby, a gold thread between them, where the ivory was"""
    a = front.copy()
    y, x = np.mgrid[0 : a.shape[0], 0 : a.shape[1]].astype(float)
    r, b = a[..., 0], a[..., 2]
    room = np.minimum(np.minimum(x - 27, 664 - x), np.minimum(y - 31, 930 - y))
    rich = on(((r - b) / np.maximum(r, 1) - 0.5) / 0.08)  # the ivory is paler than the gold of its leaves
    # each corner keeps its leaves, on ruby behind a gold thread
    away = np.hypot(np.minimum(np.abs(x - 20), np.abs(671 - x)), np.minimum(np.abs(y - 24), np.abs(937 - y)))
    nook = on(206 - away)
    rich = smooth(blur(rich, 2.2), 0.34, 0.6)
    u, v = (x - 345.5) / 127.4, (y - 480.5) / 224.75  # five diamonds across, four down
    p, q = u + v, u - v
    dark = (np.floor(p) + np.floor(q)) % 2 == 0
    fold = on(1 - np.abs(p % 1 - 0.5) * 2) * on(1 - np.abs(q % 1 - 0.5) * 2)
    shine = on(0.2 + 0.55 * fold + 0.3 * (1 - (q % 1)) - 0.12 * (y / 980))
    cloth = np.where(dark[..., None], ramp(shine, [(0, "#0a040e"), (0.5, "#20122a"), (1, "#8a70a0")]), ramp(shine, [(0, "#8c0018"), (0.35, "#d80c28"), (0.7, "#ff3246"), (1, "#ffa79c")]))
    near = np.minimum(np.minimum(p % 1, 1 - p % 1), np.minimum(q % 1, 1 - q % 1)) * 111
    thread = on(4.4 - near)
    cloth = cloth * (1 - thread[..., None]) + ramp(on(0.5 + 0.4 * np.sin(x / 40 + y / 55)), GOLD) * thread[..., None]
    k = on(room / 2)
    mix(a, k * nook * (1 - rich), ramp(lum(a), [(0, "#1c0006"), (0.45, "#5c0412"), (0.8, "#a80c22"), (1, "#c8142c")]))
    mix(a, k * (1 - nook), cloth * (1 - 0.6 * np.exp(-np.maximum(room, 0) / 16))[..., None])
    mix(a, k * on(5 - np.abs(away - 206)), ramp(on(0.55 + 0.4 * np.sin(x / 40 + y / 55)), GOLD))
    return a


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


def watch():
    s, mid, wide = 0.268, (580, 659), 1145
    src, k = original("s_watch", wide)
    ox, oy = 558, 752
    h, w = src.shape[:2]
    y, x = np.mgrid[0:h, 0:w] / k
    # its painted hands go: the lower half of the dial has the same rays and the same strokes of the hours, turned over it takes their place
    near = np.zeros((h, w))
    for tx, ty in ((338, 586), (828, 580)):
        dx, dy = tx - ox, ty - oy
        u = on(((x - ox) * dx + (y - oy) * dy) / (dx * dx + dy * dy))
        near = np.maximum(near, smooth(56 - np.hypot(x - ox - u * dx, y - oy - u * dy), 0, 10))
    near = near * smooth(330 - np.hypot(x - ox, y - oy), 0, 8)
    clean = src.copy()
    mix(clean, near, read(src, (2 * oy - y) * k, x * k)[..., :3])
    a = lay((clean, k), s, mid)
    curve(a, 0.06)
    cx, cy = PIVOT["watch"]
    ruby = only(lay((src, k), s, mid), disc(cx, cy, 56 * s))
    curve(ruby, 0.06)
    # the left hand is whole: both are made of it
    left = np.arctan2(338 - ox, oy - 586)
    hands = []
    for much in (0.86, 1.1):
        q = lay((src, k), s * much, (ox, oy), (cx, cy), -left)
        f = s * much
        arrow = inside(*[(cx + px * f, cy - py * f) for px, py in ((-17, 0), (-17, 188), (-41, 194), (-41, 206), (-5, 284), (5, 284), (41, 206), (41, 194), (17, 188), (17, 0))])
        gold = on((q[..., 0] - q[..., 2] - 30) / 30)
        q = only(q, arrow * blur(gold, 0.4 * FINE))
        curve(q, 0.08)
        hands.append(lined(q, 2.2))
    at = TURN["watch"]
    # (no shadow of the hands is painted on the dial: they move, and it would stay)
    return [["case", lined(lit(a, rim=0.6, bounce=0.55), 3.8)], ["short", hands[0], at["short"]], ["long", over(hands[1], lined(ruby, 2)), at["long"]]]


def heart():
    s, mid, wide = 0.232, (580, 686), 1145
    src = original("s_heart", wide)
    a = lay(src, s, mid)

    def at(x, y):
        return (x - mid[0]) * s, (y - mid[1]) * s

    # the key that turns stands upright in its picture; its shank goes into the collar on the heart from behind
    px, py = PIVOT["heart"]
    lean = TURN["heart"]["key"]
    key = lay(src, s, (860, 303), (px, py), -lean)
    key = only(key, on((py - Y) * FINE + 0.5) * inside((px - 75, py + 4), (px + 75, py + 4), (px + 75, py - 100), (px - 75, py - 100)))
    out = ((X - px) * np.sin(lean) - (Y - py) * np.cos(lean)) * FINE
    body = only(a, 1 - on(out + 0.5) * (X > at(690, 0)[0]) * (Y < at(0, 345)[1]))
    gx, gy = at(550, 751)
    d = np.hypot(X - gx, Y - gy)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    teeth = blur(on((g - b - 2) / 14), 0.3 * FINE)
    gear = only(a, np.maximum(disc(gx, gy, 148 * s), teeth * disc(gx, gy, 199 * s)))
    # under the gear the stone goes on, in its shadow: between the teeth as they turn it is seen
    body = healed(body, d < 203 * s, 1.2)
    mix(body, 0.62 * smooth(d, 212 * s, 150 * s), np.array([70, 2, 44.0]))
    gem = on((body[..., 0] - body[..., 1] * 1.6 - 8) / 30) * on((body[..., 2] - body[..., 1] * 1.02) / 16)
    curve(body, 0.08, gem)
    curve(body, 0.03)
    for q in (key, gear):
        curve(q, 0.04)
    return [["key", lined(lit(key, rim=0.4), 3.6), lean], ["body", lined(lit(body, bounce=0.45), 4)], ["gear", lined(gear, 1.6)]]


JAW = [(296, 800), (300, 830), (318, 870), (338, 915), (364, 952), (390, 987), (410, 1010), (440, 1041), (470, 1066), (500, 1089), (530, 1108), (560, 1119), (580, 1121), (605, 1118), (635, 1103), (665, 1081), (700, 1045), (730, 1010), (755, 975), (775, 945), (797, 910), (812, 880), (828, 840), (834, 800)]


def jester():
    """the head in its cap stands on a spring in the neck of its collar; an eyelid for its wink"""
    s, mid, wide = 0.26, (572, 688), 1145
    src = original("s_jester", wide)
    a = lay(src, s, mid)

    def at(x, y):
        return (x - mid[0]) * s, (y - mid[1]) * s

    jaw = inside(*[at(*p) for p in JAW], soft=0.25)
    low = on((Y - at(0, 889)[1]) * FINE + 0.5) * ((X > at(214, 0)[0]) & (X < at(930, 0)[0]) | (Y > at(0, 985)[1]))
    head = only(a, 1 - low * (1 - jaw))
    ruff = only(a, low * (1 - jaw))
    # the collar goes on behind the head: its folds run in to a dark neck with a gold wire round it
    mx, my = at(574, 1000)
    dish = on((1 - np.hypot((X - mx) / (262 * s), (Y - my) / (112 * s))) * 60)
    seen = ruff[..., 3] / 255
    behind = healed(ruff, seen < 0.9, 0.9)
    behind[..., 3] = 255 * dish
    back = smooth(np.hypot((X - mx) / (262 * s), (Y - my) / (112 * s)), 0.9, 0.95) * (Y < my)
    mix(behind, back, ramp(on(0.7 - (X - mx) / 200), GOLD))
    ruff = over(behind, ruff)
    neck = np.hypot((X - mx) / (108 * s), (Y - my - 4) / (46 * s))
    mix(ruff, 0.5 * smooth(neck, 2.1, 1.0), INK)
    mix(ruff, on((1.14 - neck) * 12), ramp(on(0.62 - (X - mx) / 90 - (Y - my) / 60), GOLD))
    mix(ruff, on((1 - neck) * 12), INK)
    x, y = at(580, 1046)
    spring = lay(original("p_spring"), 0.1, (631, 640), (x, y), tall=0.9)
    spring = lined(lit(only(spring, on((y + 2 - Y) + 0.5)), rim=0.2, bounce=0.3), 2.2)
    for q in (head, ruff):
        curve(q, 0.05)
    # what is black on it would be lost on the navy: a cold breath along its edge
    head = lit(head, rim=0.8, bounce=0.5)
    return [["ruff", lined(lit(ruff, rim=0.5), 3.8)], ["-spring", spring], ["cap", lined(head, 3.8)], ["-lid", lid(at)]]


def lid(at):
    """the eye on the right, shut: the painted skin over it, the thick lash on its lower edge"""
    top = [(630, 777), (644, 748), (660, 727), (676, 710), (693, 698), (712, 690), (731, 686), (752, 686), (770, 690), (784, 700)]
    low = [(786, 722), (770, 742), (748, 756), (728, 763), (709, 767), (688, 770), (665, 773), (645, 777)]
    k = inside(*[at(*p) for p in top + low], soft=0.35)
    _, y0 = at(0, 686)
    _, y1 = at(0, 772)
    x0, x1 = at(630, 0)[0], at(790, 0)[0]
    v, u = (Y - y0) / (y1 - y0), (X - x0) / (x1 - x0)
    a = np.zeros((N, N, 4))
    a[..., :3] = ramp(on(0.18 + 0.95 * np.exp(-(((v - 0.42) / 0.34) ** 2) - ((u - 0.5) / 0.42) ** 2)), [(0, "#b98a62"), (0.35, "#e6c7a2"), (0.7, "#fbeedb"), (1, "#fffdf6")])
    a[..., 3] = 255 * k
    im = Image.new("L", (N, N))
    pen = ImageDraw.Draw(im)

    def big(p):
        x, y = at(*p)
        return (x + FIELD / 2) * FINE, (y + FIELD / 2) * FINE

    gold = im.copy()
    line = [(628, 779), *low[::-1], (800, 706), (818, 684)]
    ImageDraw.Draw(gold).line([big((x, y + 5)) for x, y in line], fill=255, width=round(3.6 * FINE), joint="curve")
    pen.line([big(p) for p in line], fill=255, width=round(3.4 * FINE), joint="curve")
    pen.polygon([big(p) for p in ((770, 736), (792, 706), (822, 676), (808, 716), (782, 748))], fill=255)
    for x, y in ((700, 768), (728, 764), (752, 756)):
        pen.line([big((x, y)), big((x + 9, y + 15))], fill=255, width=round(1.3 * FINE))
    for layer, colour in ((gold, (232, 164, 40)), (im, (30, 10, 14))):
        q = np.zeros((N, N, 4))
        q[..., :3] = colour
        q[..., 3] = blur(np.asarray(layer).astype(float), 0.25 * FINE)
        a = over(a, q)
    return a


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
    "night": [(0, "#0a0420"), (0.3, "#1e0c44"), (0.55, "#3c1c78"), (0.8, "#7a4cd0"), (1, "#e6d4ff")],
    "ivory": [(0, "#7a2c50"), (0.3, "#d4688c"), (0.55, "#ffbc9c"), (0.8, "#ffe8c4"), (1, "#ffffff")],
}
WOVEN = {
    "seven": ["ruby", ("gold", -0.7, 0.16, 0.6), ("gold", 0.72, 0.14, 0.5), ("rose", 0.1, 0.5, 0.28)],
    "hat": ["violet", ("ruby", -0.08, 0.32, 0.36), ("magenta", 0.72, 0.25, 0.8), ("gold", -0.72, 0.1, 0.5)],
    "cards": ["ivory", ("ruby", -0.62, 0.3, 1.2), ("ruby", 0.24, 0.24, 1.0), ("gold", -0.24, 0.07, 0.7), ("gold", 0.78, 0.1, 0.7)],
    "orb": ["teal", ("royal", -0.4, 0.4, 0.4), ("emerald", 0.36, 0.3, 0.3), ("gold", -0.8, 0.1, 0.6), ("gold", 0.8, 0.1, 0.6)],
    "horse": ["gold", ("ivory", 0.24, 0.3, 0.5), ("ruby", -0.24, 0.16, 0.6), ("royal", 0.0, 0.12, 0.6)],
    "watch": ["royal", ("teal", 0.0, 0.4, 0.4), ("ivory", -0.46, 0.06, 0.6), ("ivory", 0.46, 0.06, 0.6), ("gold", -0.78, 0.12, 0.7), ("gold", 0.76, 0.12, 0.7)],
    "heart": ["rose", ("magenta", 0.3, 0.4, 0.4), ("ruby", -0.36, 0.3, 0.34), ("gold", 0.0, 0.08, 0.5)],
    "jester": ["night", ("ruby", -0.44, 0.22, 1.2), ("ruby", 0.5, 0.2, 1.2), ("ivory", 0.0, 0.2, 0.9), ("gold", -0.78, 0.08, 0.6), ("gold", 0.8, 0.08, 0.6)],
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
        if len(parts) == 1 or (sid, name) in ALONE:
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
PIVOT = {"watch": ((558 - 580) * 0.268, (752 - 659) * 0.268), "heart": ((860 - 580) * 0.232, (303 - 686) * 0.232), "cards": (18, 130)}
TURN = {"watch": {"short": -0.92, "long": 0.92}, "heart": {"key": 0.46}, "cards": {"moon": -0.38, "back": -0.13}}
STAR = 0.17  # how the card on top leans
ALONE = {("hat", "body"), ("seven", "body")}
COARSE = {"rl_p_orb_gloss": 0.6, "rl_p_orb_whirl": 0.9}  # soft light needs fewer px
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


# the cards of the discount: enamel under tone-on-tone scrolls; gold is the border, the medallion, the rim of the stone
FAN_ENAMEL = {
    "star": ([(0, "#4a2a18"), (0.3, "#b08a62"), (0.6, "#e6cfa8"), (0.82, "#fff3da"), (1, "#fffdf4")], 0.78),
    "moon": ([(0, "#12033a"), (0.3, "#340e86"), (0.6, "#5c22bc"), (0.82, "#7c44e4"), (1, "#dcc4ff")], 0.95),
    "back": ([(0, "#030a3a"), (0.3, "#08247c"), (0.6, "#1248b8"), (0.82, "#2f70ea"), (1, "#c6e0ff")], 0.95),
}
# the moon's card in the magenta it has in the symbol: the small fan and the great one are the same pack, turned over
FAN_ENAMEL["rose"] = ([(0, "#2c0428"), (0.3, "#7a0e5e"), (0.6, "#c21e8e"), (0.82, "#ec4cb4"), (1, "#ffc8ec")], 0.95)
FAN_FACE = {"star": (1060, (530, 730), 440, 1.0), "back": (1060, (530, 718), 440 * 930 / 880, 880 / 930), "moon": (1254, (627, 608), 399, 880 / 798)}
fan_faces = {}


def fan_face(name, enamel=None):
    """a painted card with its ground in enamel (its own, or another one); once made it is kept"""
    key = (name, enamel or name)
    if key in fan_faces:
        return fan_faces[key]
    wide, (mx, my), half, _ = FAN_FACE[name]
    a, k = original(f"p_card_{name}", wide)
    y, x = np.mgrid[0 : a.shape[0], 0 : a.shape[1]] / k
    x, y = x - mx, y - my
    solid = a[..., 3] > 128
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    top, low = np.flatnonzero(solid.any(1))[[0, -1]] / k - my
    # how far inside of the border, 0..1 over a few px
    room = np.minimum(half - np.abs(x), np.minimum(y - top, low - y))
    within = smooth(room, half * 0.165, half * 0.2)
    v = lum(a)
    violet_ = on((b - g * 1.2 - 14) / 30) * on((b - r * 0.75) / 24)
    ruby = on((r - np.maximum(g, b) * 1.9 - 14) / 40)
    ivory = on((np.minimum(np.minimum(r, g), b) / np.maximum(np.maximum(np.maximum(r, g), b), 1) - 0.62) / 0.12) * on((v - 0.5) / 0.1)
    if name == "moon":
        stone = wider((blur(violet_, 2) > 0.45) & (np.hypot(x - 30, y) < 250), round(20 * k))
        keep = blur(stone.astype(float), 2)
    elif name == "star":
        keep = blur(wider((blur(ruby, 2) > 0.45) & (np.hypot(x, y) < 335), round(21 * k)).astype(float), 2)
    else:
        keep = 1 - smooth(np.hypot(x, y + 4), half * 0.56, half * 0.6)
    stops, much = FAN_ENAMEL[key[1]]
    ground = violet_ if name == "back" else ivory
    # the scrolls: the same relief, its light and its dark in the enamel's own colours, a breath of the gold left
    relief = ramp(on(v * 0.98 + 0.02), stops)
    flat = ramp(on(0.52 + (v - (0.16 if name == "back" else 0.88)) * (1.6 if name == "back" else 1.1)) if name != "star" else on(v), stops)
    jewels = blur(on(ruby + ivory * on((v - 0.9) / 0.05) * (name == "back")), 1)
    gilt = 1 - 0.55 * smooth(v, 0.6, 0.84) * (name != "star")
    mix(a, within * (1 - keep) * much * gilt * (1 - ground) * (1 - jewels), relief)
    mix(a, blur(ground, 0.7) * within * (1 - keep), flat)
    if name == "moon":
        mix(a, blur(violet_ * stone, 0.8), ramp(on(v * 1.5), [(0, "#6c4a86"), (0.2, "#b99ac4"), (0.42, "#f0dcc6"), (0.7, "#fff6e4"), (1, "#ffffff")]))
    fan_faces[key] = (a, k)
    return fan_faces[key]


def card(name, scale, at=(0, 0), turn=0.0, enamel=None):
    """one of the three cards, its middle at `at`"""
    _, mid, _, k = FAN_FACE[name]
    return lay(fan_face(name, enamel), scale * k, mid, at, turn)


def fan():
    """the cards of the great fan, and the small fan with «%» that the winners of a discount turn into"""
    size = {}
    for name in ("star", "back", "moon"):
        a = card(name, 0.258, enamel="rose" if name == "moon" else None)
        curve(a, 0.05)
        a = lined(lit(a, rim=0.6, bounce=0.35, soft=2), 4)
        # it lies on the one under it: a soft dark edge
        full = np.maximum(a[..., 3] / 255, blur(a[..., 3] / 255, 4 * FINE) * 0.7)
        a[..., :3] = np.where(full[..., None] > 0, (a[..., :3] * a[..., 3:] / 255 + INK * (full[..., None] - a[..., 3:] / 255)) / np.maximum(full, 1e-3)[..., None], 0)
        a[..., 3] = full * 255
        im, (w, h, _, _) = cut(a, True)
        save(small(im, w, h, 1.3), f"rl_cf_{name}")
        size[f"rl_cf_{name}"] = [w, h]
    out = None
    for name, turn in (("back", -0.95), ("back", 0.95), ("moon", -0.48), ("moon", 0.48), ("star", 0.0)):
        a = card(name, 0.113, (np.sin(turn) * 96, 62 - np.cos(turn) * 96), turn, "rose" if name == "moon" else None)
        curve(a, 0.05)
        a = lined(lit(a, rim=0.6, bounce=0.35, soft=2), 3.2)
        out = a if out is None else over(shaded(out, a, 0, 2, 4, 0.5), a)
    pct = Image.open(ART / "rl_tag_pct.png").convert("RGBA")
    w = 136 * FINE
    pct = pct.resize((w, round(pct.height * w / pct.width)), Image.LANCZOS)
    top = Image.new("RGBA", (N, N))
    top.paste(pct, (N // 2 - w // 2, N // 2 - pct.height // 2 + 26 * FINE))
    top = np.asarray(top).astype(float)
    im, (w, h, _, _) = cut(over(shaded(out, top, 0, 4, 7, 0.7), top), True)
    save(small(im, w, h, 1.4), "rl_tag")
    size["rl_tag"] = [w, h]
    return {"size": size, "place": {}, "turns": {}, "dust": []}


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
