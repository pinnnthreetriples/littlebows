# «Барабаны» in the look of the home screen: python3 tools/make-home.py [part ...]   (numpy, Pillow, scipy, opencv, fontTools, brotli)
# Navy ground, violet-indigo enamel in slim gold rims, rubies, a blue ticket and a green pill for calls to action. It writes art/home/rl_*.png and never
# touches art/rl_*.png, the white and honey look; which of the two is packed is said by src/design/reelsSkin.ts. A picture that has no twin in art/home/ is the
# same in both looks. Sizes and anchors are those of the honey ones.
# It reads the pictures as they were with the ruby and the emerald (RED) or with the honey (BASE), and paints through the honey's own scripts (as they were at
# BASE) with other ramps, so it can be run again, whole or by part, whatever happens to art/ and to those scripts later. The parts, in their order: PARTS below.
import io
import pathlib
import re
import subprocess
import sys
import types

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import binary_closing, binary_dilation, binary_fill_holes, find_objects, grey_opening, label, map_coordinates
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

HERE = pathlib.Path(__file__).resolve().parent
ART = HERE.parent / "art"
HOME = ART / "home"
RED, BASE = "512d6ae33", "ad448d21"
CLOCK = "9f163072"  # the clockwork of «Тапай, заводи» with its new key, small gears, lamps and chips

# ---- the home's materials, from their dark to their light ----
ENAMEL = [(0, "#0a0430"), (0.2, "#1c0b63"), (0.42, "#371a9e"), (0.6, "#4f2bc4"), (0.78, "#7452ea"), (0.92, "#b09cff"), (1, "#ece6ff")]
NIGHT = [(0, "#02031a"), (0.35, "#0a0d42"), (0.7, "#1b2478"), (1, "#4458c8")]
NAVY = [(0, "#01030f"), (0.25, "#071033"), (0.5, "#10205a"), (0.75, "#23408f"), (1, "#6f92e0")]
RUBY = [(0, "#3c0014"), (0.3, "#9a0830"), (0.63, "#e01d4c"), (0.98, "#ff7f9c"), (1.38, "#fff0f3")]
BLUE = [(0, "#021a5a"), (0.3, "#0546b4"), (0.55, "#0f86e6"), (0.78, "#35bdff"), (0.92, "#a5ecff"), (1, "#f4feff")]
GREEN = [(0, "#003c14"), (0.3, "#06752f"), (0.55, "#10ad45"), (0.78, "#3fe070"), (0.92, "#b2ffc4"), (1, "#f4fff6")]
GLASS_R = 0.862  # how far the glass of a medal goes to its gold rim, a share of its half
GOLD = [(0, "#4a1c04"), (0.3, "#b9650c"), (0.55, "#f3a81c"), (0.8, "#ffd451"), (1, "#fff4b8")]
INK = np.array([14, 5, 44.0])  # the dark round a letter and under a thing: indigo, where the honey has brown


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


def smooth(v, lo, hi):
    u = np.clip((v - lo) / (hi - lo), 0, 1)
    return u * u * (3 - 2 * u)


def on(v):
    return np.clip(v, 0, 1)


def was(name, at=BASE):
    raw = subprocess.run(["git", "show", f"{at}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)


def save(a, name):
    a = np.clip(a, 0, 255)
    a[a[..., 3] < 1] = 0
    HOME.mkdir(exist_ok=True)
    Image.fromarray(np.uint8(a)).save(HOME / f"{name}.png", optimize=True)


def rgb(a):
    return a[..., 0].copy(), a[..., 1].copy(), a[..., 2].copy()


def put(a, k, colour):
    k = np.broadcast_to(k, a.shape[:2])
    a[..., :3] = a[..., :3] * (1 - k[..., None]) + colour * k[..., None]


def lum(a):
    return (0.35 * a[..., 0] + 0.55 * a[..., 1] + 0.1 * a[..., 2]) / 255


def grid(a):
    return np.mgrid[0:a.shape[0], 0:a.shape[1]].astype(float)


def violet(a):
    r, g, b = rgb(a)
    return on((b - g - 6) / 14) * on((b - r * 0.72) / (8 + b * 0.12))


def brown(a):
    """dark and warm: the honey's shade where the home has indigo"""
    r, g, b = rgb(a)
    return on((r - b * 1.25 + 2) / 12) * on((r - g * 1.12) / 10)


def script(name, change=(), at=BASE, **ramps):
    """one of the honey's scripts as it was at BASE (or `at`), its pictures read there too, its colours changed, what it saves put into art/home/"""
    src = subprocess.run(["git", "show", f"{at}:./{name}"], cwd=HERE, check=True, capture_output=True, text=True).stdout
    src = src.split("\nif __name__ ==")[0].replace("\nfor make in (plate, case, crown, board, scroll, words, halos, cloth):\n    make()", "")
    src = src.split("\nquarter(\"rl_pt_rim\"")[0].split("\nenamel(\"rl_ct_gear1\"")[0]
    m = types.ModuleType(name.replace("-", "_").removesuffix(".py"))
    m.__file__ = str(HERE / name)
    m.HOME, m.READ = HOME, Read()
    # its own reading: a picture of this look when it is painted already, else the honey's at BASE
    for old, new in (("Image.open(ART / ", "Image.open(READ / "), (".save(ART / ", ".save(HOME / "), ("Image.open(A + ", "Image.open(READ / "), (".save(A + ", ".save(HOME / ")):
        src = src.replace(old, new)
    for old, new in change:
        assert old in src, (name, old)
        src = src.replace(old, new)
    exec(compile(src, name, "exec"), m.__dict__)
    for k, v in ramps.items():
        setattr(m, k, v)
    return m


class Read:
    def __truediv__(self, name):
        if (HOME / name).exists():
            return HOME / name
        return io.BytesIO(subprocess.run(["git", "show", f"{BASE}:./{name}"], cwd=ART, check=True, capture_output=True).stdout)


# ---- how a thing is turned over into the home's enamel ----
def disc(n):
    y, x = np.mgrid[-(n // 2):n // 2 + 1, -(n // 2):n // 2 + 1]
    return x * x + y * y <= (n / 2) ** 2


def gold_lines(a, wide, lo=0.07, hi=0.17, dark=0.38):
    """where the gold is a line, an edge or a scroll no wider than `wide` px; its broad faces are not"""
    l = lum(a)
    t = l - grey_opening(l, footprint=disc(wide))
    return smooth(t, lo, hi) * smooth(l, dark, dark + 0.12)


def red(a):
    r, g, b = rgb(a)
    return on((r - g * 1.9 - 18) / 40) * on((b - g * 0.6 + 4) / 16)


def enamelled(a, keep, near=20, base=0.1, form=0.62, stops=ENAMEL):
    """what is not kept goes into enamel; its form is the picture's own light"""
    l = lum(a)
    n = blur(l, near)
    k = np.maximum(keep, blur(keep, 0.6) * 0.9)
    put(a, 1 - k, ramp(on(base + form * n + (l - n)), stops))


def jelly(d, u, x, stops, deep=26.0):
    """a candy glass: a light along its top, a glow at its foot, a dark heart; `d`: how far from its edge, px, `u`: 0 at its top, 1 at its foot, `x`: -1..1 across"""
    v = 0.5 - 0.16 * smooth(d, 0, deep) * (1 - np.abs(u - 0.45)) + 0.2 * smooth(u, 0.55, 1) * np.exp(-((x / 0.9) ** 4))
    v = v + 0.36 * np.exp(-(((u - 0.17) / 0.075) ** 2)) * smooth(d, deep * 0.16, deep * 0.5) * np.exp(-((x / 0.72) ** 4)) - 0.3 * np.exp(-d / (deep * 0.12))
    # the two small burnt lights of the home's glass, up on the left and down on the right
    ring = np.exp(-(((d - deep * 0.42) / (deep * 0.13)) ** 2))
    v = v + ring * (0.75 * np.exp(-(((x + 0.72) / 0.2) ** 2 + ((u - 0.2) / 0.13) ** 2)) + 0.5 * np.exp(-(((x - 0.74) / 0.16) ** 2 + ((u - 0.84) / 0.09) ** 2)))
    return ramp(on(v), stops)


# ---- the drums ----
def field():
    d = script("make-drums.py")
    W, H, HOOP, xx, yy, noise = d.W, d.H, d.HOOP, d.xx, d.yy, d.noise
    X, Y, half = xx - W / 2, yy - H / 2, W / 2 - HOOP

    # the light of the honey's two cloths (make-champagne.py), before it is given a colour
    def silk():
        return 0.006 * np.sin(yy * np.pi / 2) + 0.004 * np.sin(xx * np.pi / 3) + 0.018 * noise(90, 90) + 0.006 * noise(16, 1.4) + 0.008 * noise(0.9, 0.9)

    def relief(h, k, lo, hi):
        gy, gx = np.gradient(h)
        return np.clip(-(gx * 0.6 + gy * 0.9) * k, lo, hi)

    def chased():
        q = d.damask(np.zeros((H, W)))
        flowers = np.where(X < 0, np.roll(q, -10, 1), np.roll(q, 10, 1))
        h = d.blur(np.maximum(np.maximum(flowers, d.ogee(-8, 20)[0] * 0.9), d.ogee(26, 7)[0] * 0.6), 3)
        net = np.abs(np.sin(np.pi * (X / 62 + Y / 84))) * np.abs(np.sin(np.pi * (X / 62 - Y / 84)))
        b = d.inside(d.ogee(20, 1)[1]) > 0.5
        heart = d.blur(np.clip((edt(b) - edt(~b)) / 20, 0, 1), 6)
        glow = np.exp(-((np.hypot(X / half, Y / 600) / 0.62) ** 2))
        return 0.72 + 0.08 * glow + relief(h, 7, -0.34, 0.26) + relief(d.blur(net, 2), 1.6, -0.25, 0.2) * (1 - heart) * 0.6 + silk() * 0.6

    def rays():
        s, r = np.cos(np.arctan2(Y * 0.74, X) * 18), np.hypot(X, Y * 0.74) / half
        return 0.68 + 0.12 * np.exp(-((r / 0.6) ** 2)) + 0.11 * np.clip(s * 4, -1, 1) * np.clip(r * 1.6, 0, 1) + silk()

    cell = [(0, "#02031a"), (0.4, "#050926"), (0.6, "#08103a"), (0.72, "#0e1a50"), (0.84, "#182a6c"), (1, "#4c68c0")]

    def hoop():
        """a slim gold line on each side of violet enamel, small gold beads in it"""
        n, w = 18, HOOP
        yh, xh = np.mgrid[0:H, 0:w].astype(float)
        per = H / n
        c = ramp(0.3 + 0.16 * np.cos((xh - w / 2) / 9), ENAMEL)
        for at, wide, bright in ((w - 9, 7.0, 1.0), (2, 5.0, 0.55)):
            t = (xh - at) / wide
            put(c, on((1 - np.abs(t)) * wide), ramp(on(0.72 - 0.32 * t - 0.3 * t * t), GOLD) * bright)
        y = (yh % per) - per / 2
        x = xh - (w - 1) / 2 + 2
        q = np.hypot(x / 7.5, y / 7.5)
        z = np.sqrt(np.clip(1 - q * q, 0, 1))
        put(c, on(1.6 - np.hypot(x / 7.5, (y - 3) / 7.5)) * 0.6, INK * 0.6)
        put(c, on((1 - q) * 7.5), ramp(on(0.24 + 0.5 * z - 0.25 * x / 7.5 - 0.3 * y / 7.5), GOLD))
        return c

    for name, make, seed in (("rl_dr_i", chased, 171), ("rl_dr_r", rays, 191)):
        d.rng = np.random.default_rng(seed)
        v = np.clip(make(), 0, 1)
        t = ramp(v, cell)
        # a soft light in the middle of a cell, so that a dark symbol stands clear of it
        pool = np.exp(-((np.hypot(X / half, Y / 520) / 0.74) ** 2))
        t = t + pool[..., None] * np.array([20, 30, 62.0])
        side, seam = np.minimum(xx - HOOP, W - 1 - HOOP - xx), np.minimum(yy, H - 1 - yy)
        a = 1 - (1 - np.clip(1 - side / 84, 0, 1) ** 2 * 0.74) * (1 - np.clip(1 - seam / 120, 0, 1) ** 2 * 0.62)
        t = t * (1 - a[..., None]) + np.array([3, 4, 24.0]) * a[..., None]
        h = hoop()
        t[:, :HOOP], t[:, W - HOOP:] = h, h[:, ::-1]
        t = np.clip(t, 0, 255)
        out = np.asarray(Image.fromarray(np.uint8(t)).resize((584, 800), Image.LANCZOS)).astype(float)
        save(np.dstack([out, np.full(out.shape[:2], 255.0)]), name)
        if name == "rl_dr_i":
            p = np.asarray(Image.fromarray(np.uint8(np.repeat(t.mean(0, keepdims=True) * 0.95, 32, 0))).resize((292, 32), Image.LANCZOS)).astype(float)
            save(np.dstack([p, np.full(p.shape[:2], 255.0)]), "rl_paper_i")
    # the bars and the crests with their rubies
    save(was("rl_crest", RED), "rl_crest")
    a = was("rl_row_i", RED)
    y, x = grid(a)
    put(a, on(5.5 - np.abs(y - 31)) * on((x - 56) / 3) * on((528 - x) / 3), ramp(0.5 - 0.03 * (y - 26), ENAMEL))
    save(a, "rl_row_i")


# ---- the arch over them and the theatre's top ----
def arch():
    a = was("rl_top", RED)
    h, w = a.shape[:2]
    y, x = grid(a)
    # the face of the lamps' band between its two gold edges, the lamps left in it
    left = [(-9, 247), (0, 240), (40, 208), (100, 176), (160, 154), (240, 132), (320, 116), (372, 108), (366, 120), (338, 131), (326, 142), (318, 160), (312, 164), (240, 176), (160, 192), (100, 214), (40, 244), (-9, 282)]
    face = polygon((h, w), left, 0.6)
    face = np.maximum(face, face[:, ::-1])
    lamp, warm = np.zeros((h, w)), np.zeros((h, w))
    for lx, ly in ((48.5, 225), (125, 191), (208, 167), (295.5, 148.5), (868, 148.5), (956.5, 168.5), (1043.5, 191.5), (1120.5, 225)):
        q = np.hypot(x - lx, y - ly)
        lamp, warm = np.maximum(lamp, on(15.5 - q)), np.maximum(warm, np.exp(-((q / 24) ** 2)))
    l = lum(a)
    c = ramp(on(0.34 + 0.5 * (blur(l, 3) - blur(l, 14)) + 0.16 * smooth(face * 1.0, 0, 1)), ENAMEL) + warm[..., None] * np.array([92, 34, -40.0])
    put(a, face * (1 - lamp), np.clip(c, 0, 255))
    # the counter's window
    window = box((h, w), 221, 213, 948, 325, 54, 0.7)
    r, g, b = rgb(a)
    window = window * (1 - on((r - 150) / 40))
    v = on(l * 2.1 + 0.02)
    put(a, window, ramp(v, NIGHT))
    # the drapes in the home's violet, the shade under them indigo
    put(a, violet(a) * (1 - face) * (1 - window) * (y > 150), ramp(on(l * 2.7), ENAMEL))
    k = brown(a) * smooth(a[..., 3], 250, 200) * (y > 250)
    put(a, k, INK)
    save(a, "rl_top")


def sky():
    """the big top's cloth over the arch: navy, its gold fringes as they were"""
    for name, k in (("rl_sky", 3.0), ("rl_sky_lit", 1.35)):
        a = was(name)
        r, g, b = rgb(a)
        gold = blur(on((r - b * 1.15 - 2) / 9) * on((g - b * 0.62 - 1) / 6), 0.8)
        l = blur(0.45 * r + 0.2 * g + 0.35 * b, 1.6) / 255
        put(a, 1 - gold, ramp(on(l * k), NAVY))
        save(a, name)


# ---- the console ----
LAMPS_DESK = [(260, 216), (344, 210), (435, 199), (527, 180), (612, 152), (694, 108), (780, 68), (876, 47)]


def polygon(shape, points, soft=0.7):
    im = Image.new("L", (shape[1] * 2, shape[0] * 2), 0)
    ImageDraw.Draw(im).polygon([(x * 2, y * 2) for x, y in points], fill=255)
    return blur(np.asarray(im.resize((shape[1], shape[0]), Image.LANCZOS)) / 255, soft)


def box(shape, x0, y0, x1, y1, r, soft=1.0):
    im = Image.new("L", (shape[1] * 2, shape[0] * 2), 0)
    ImageDraw.Draw(im).rounded_rectangle([x0 * 2, y0 * 2, x1 * 2, y1 * 2], r * 2, fill=255)
    return blur(np.asarray(im.resize((shape[1], shape[0]), Image.LANCZOS)) / 255, soft)


def desk():
    a = was("rl_base", RED)
    h, w = a.shape[:2]
    y, x = grid(a)
    d = edt(np.pad(a[..., 3] > 128, ((1, 0), (1, 1))))[1:, 1:-1]
    gold = gold_lines(a, 17)
    # broad faces between two gold lines where the light alone would leave crumbs of gold
    calm = np.zeros((h, w))
    for x0, y0, x1, y1 in ((150, 499, 622, 520), (225, 236, 398, 264), (396, 236, 466, 264), (0, 40, 13, h), (30, 770, 640, 776), (760, 755, 900, 776)):
        for u0, u1 in ((x0, x1), (w - x1, w - x0)):
            calm = np.maximum(calm, ((x >= u0) & (x <= u1) & (y >= y0) & (y <= y1)) * 1.0)
    gold *= 1 - blur(calm, 1.2)
    for bx, by in ((410, 249), (439, 248)):
        for u in (bx, w - bx):
            gold = np.maximum(gold, on(6.5 - np.hypot(x - u, y - by)))
    # the rail of lamps: a gold line on both its edges, enamel between them, the lamps in it
    rail = smooth(y, 262, 246) * ((x > 232) & (x < w - 232)) * (d < 41.5)
    rim = on(np.maximum(np.minimum(d - 1, 8.5 - d), np.minimum(d - 34, 41 - d)) + 0.5)
    lamp = np.zeros((h, w))
    for lx, ly in LAMPS_DESK:
        for u in (lx, w - lx):
            lamp = np.maximum(lamp, on(15.5 - np.hypot(x - u, y - ly)))
    line = np.maximum(rim, lamp)
    gold = gold * (1 - rail) + rail * line
    keep = on(gold + red(a))
    old = a.copy()
    enamelled(a, keep)
    put(a, rail * (1 - line), ramp(0.36 + 0.2 * smooth(d, 34, 9), ENAMEL))
    # the windows of the numbers: dark navy drums, a thin pale line between two
    left = np.maximum(polygon((h, w), [(66, 277), (622, 277), (650, 330), (650, 430), (620, 480), (66, 480)]), polygon((h, w), [(56, 532), (626, 532), (686, 625), (648, 734), (56, 734)]))
    windows = np.maximum(left, left[:, ::-1] * (y < 500))
    v = np.where(y < 500, (y - 376) / 106, (y - 634) / 106)
    keep = keep * np.maximum(1 - windows, np.maximum(smooth(x, 142, 138), smooth(x, w - 142, w - 138)) * on((old[..., 0] - old[..., 2] * 2.1) / 30))
    put(a, windows * (1 - keep), ramp(on(0.34 - 0.3 * np.abs(v) ** 2.2 + 0.12 * np.exp(-(((v + 0.45) / 0.22) ** 2))), NIGHT))
    cream = blur(((lum(old) > 0.45) & (old[..., 2] > old[..., 0] * 0.5)) * windows, 9)
    thin = on((blur(lum(old), 6) - lum(old) - 0.06) / 0.12) * smooth(cream, 0.5, 0.8) * windows * np.where(y < 500, ((x > 180) & (x < 360)) | ((x > 1500) & (x < 1700)), (x > 330) & (x < 390))
    put(a, thin * 0.4, np.array([120, 110, 220.0]))
    save(a, "rl_base")


def rounded(a, k=128):
    """how far a px lies from the edge of the thing it is in, and where in it: across -1..1, down 0..1"""
    m = a[..., 3] > k
    ys, xs = np.where(m.any(1))[0], np.where(m.any(0))[0]
    y, x = grid(a)
    return edt(np.pad(m, 1))[1:-1, 1:-1], 2 * (x - xs[0]) / (xs[-1] - xs[0]) - 1, (y - ys[0]) / (ys[-1] - ys[0])


def rimmed(name, stops, rim, deep):
    """a button in the shape of the old one: a slim round gold rim, candy glass in it"""
    a = was(name)
    d, x, u = rounded(a)
    c = jelly(np.clip(d - rim, 0, None), u, x, stops, deep)
    t = np.clip(d / rim, 0, 1)
    tube = 0.32 + 0.62 * np.sin(np.pi * t) * (0.72 + 0.28 * np.cos(4.4 * u + 1.2 * x)) - 0.26 * smooth(u, 0.35, 0.8) * np.sin(np.pi * t)
    dark = np.exp(-(((d - rim - 1) / 3.2) ** 2)) * 0.6
    c = c * (1 - dark[..., None]) + INK * dark[..., None]
    k = on(rim - d + 0.5)[..., None]
    a[..., :3] = c * (1 - k) + ramp(on(tube), GOLD) * k
    # nothing of the old edge is left
    a[..., 3] = 255 * on(blur((a[..., 3] > 128) * 1.0, 0.8) * 1.6 - 0.3)
    save(a, name)


def sign(name, stops, shape=None):
    """a sign in clean lines: drawn (`shape`: polygons, shares of its picture) or the old one with its rough edge smoothed; lit from above, an indigo edge"""
    a = was(name)
    h, w = a.shape[:2]
    if shape:
        im = Image.new("L", (w * 8, h * 8), 0)
        for points in shape:
            ImageDraw.Draw(im).polygon([(u * w * 8, v * h * 8) for u, v in points], fill=255)
        m = blur(np.asarray(im).astype(float) / 255, 12) > 0.5
    else:
        m = np.asarray(Image.fromarray(np.uint8(a[..., 3])).resize((w * 8, h * 8), Image.BICUBIC)).astype(float) / 255
        m = blur(m, 19) > 0.55
    d = edt(np.pad(m, 1))[1:-1, 1:-1] / 8
    u = np.mgrid[0:h * 8, 0:w * 8][0] / (h * 8)
    c = ramp(on(0.98 - 0.5 * u + 0.12 * np.exp(-(((d - 6.5) / 2.2) ** 2))), stops)
    k = on((d - 4) * 1.5)[..., None]
    p = np.dstack([INK * (1 - k) + c * k, 255 * on(d * 3)])
    p[..., :3] *= p[..., 3:] / 255
    p = p.reshape(h, 8, w, 8, 4).mean((1, 3))
    p[..., :3] /= np.maximum(p[..., 3:] / 255, 1e-3)
    save(p, name)


def bar(x0, y0, x1, y1, r, k=1.0):
    """a bar with round ends; `k`: how much wider than high the picture is"""
    t = np.linspace(0, 2 * np.pi, 80, endpoint=False)
    return [(np.clip(x0 + r + (x1 - x0 - 2 * r) * (np.cos(q) > 0) + r * np.cos(q), 0, 1), y0 + r * k + (y1 - y0 - 2 * r * k) * (np.sin(q) > 0) + r * k * np.sin(q)) for q in t]


PEARL = [(0, "#a48be6"), (0.4, "#d3c4ff"), (0.75, "#f6f2ff"), (1, "#ffffff")]
YELLOW = [(0, "#f08a0c"), (0.4, "#ffb91c"), (0.75, "#ffe14d"), (1, "#fffbe0")]


def buttons():
    rimmed("rl_btn_plus", GREEN, 13, 30)
    rimmed("rl_btn_minus", ENAMEL, 13, 30)
    rimmed("rl_btn_fast", BLUE, 13, 34)
    rimmed("rl_btn_auto", BLUE, 13, 34)
    sign("rl_i_plus", PEARL, [bar(0.02, 0.33, 0.98, 0.67, 0.15), bar(0.33, 0.02, 0.67, 0.98, 0.15)])
    sign("rl_i_minus", PEARL, [bar(0.03, 0.05, 0.97, 0.95, 0.14, 106 / 34)])
    sign("rl_i_fast", YELLOW, [[(0.64, 0.02), (0.03, 0.58), (0.44, 0.57), (0.31, 0.98), (0.97, 0.38), (0.55, 0.39)]])
    k = 149 / 147

    def arrow(turn):
        """half a round arrow about the middle, its head at its end"""
        t = np.radians(np.linspace(188, 318, 40) + turn)
        head = np.radians(np.array([312, 356, 312]) + turn)
        out, inn = 0.46, 0.32
        points = [(out * np.cos(q), out * np.sin(q)) for q in t] + [(r * np.cos(q), r * np.sin(q)) for r, q in zip((0.56, 0.42, 0.21), head)] + [(inn * np.cos(q), inn * np.sin(q)) for q in t[::-1]]
        return [(0.5 + u * 0.88, 0.5 + v * 0.88 * k) for u, v in points]

    sign("rl_i_auto", YELLOW, [arrow(0), arrow(180), [(0.41, 0.36), (0.66, 0.5), (0.41, 0.64)]])
    # the plate of the packs: a night window in its gold rim
    a = was("rl_plate")
    y, _ = grid(a)
    put(a, box(a.shape, 11, 11, a.shape[1] - 12, a.shape[0] - 13, 24, 0.7) if a.shape[1] < 400 else box(a.shape, 22, 22, a.shape[1] - 24, a.shape[0] - 26, 48, 1), ramp(0.1 + 0.4 * y / a.shape[0], NIGHT))
    save(a, "rl_plate")
    # a number's place on the arch: violet enamel, lit like the drum it is
    a = was("rl_cell")
    put(a, 1.0, ramp(on(lum(a) * 0.78 - 0.06), ENAMEL))
    save(a, "rl_cell")
    # the arrow keeps its cream; its edge is the stone's own dark
    inked("rl_arrow", np.array([58, 0, 22.0]))


def inked(name, ink=INK, dark=0.34):
    """what is dark and brown round the gold of a letter, a star or an ornament is indigo; the gold's own shade stays"""
    a = was(name)
    r, g, b = rgb(a)
    l = lum(a)
    m = a[..., 3] > 128
    # only what reaches the edge of the thing or its holes, or is as dark as nothing of the gold
    k = brown(a) * (1 - smooth(l, dark * 0.62, dark)) * np.where(m, 1, 1)
    c = ink + (np.array([112, 78, 235.0]) - ink) * on(l * 1.5)[..., None] ** 1.3
    put(a, np.maximum(k, (a[..., 3] < 250) * brown(a) * (1 - smooth(l, 0.4, 0.6))), c)
    save(a, name)


def lettering():
    for name in ("rl_dw", "rl_dl", "rl_star"):
        inked(name)
    # the tops of the thin digits: warm, where they went grey
    for name in ("rl_dw", "rl_dl"):
        a = np.asarray(Image.open(HOME / f"{name}.png")).astype(float)
        r, g, b = rgb(a)
        put(a, smooth(lum(a), 0.76, 0.9) * on((r - b * 1.02) / 40) * 0.85, np.array([255, 229, 138.0]))
        save(a, name)
    ticket()
    alphabet()


def ticket():
    """the home's ticket: bright cyan in a clean gold rim"""
    a = was("rl_ticket")
    r, g, b = rgb(a)
    n = 8
    up = lambda v, s: blur(np.asarray(Image.fromarray(np.float32(v)).resize((a.shape[1] * n, a.shape[0] * n), Image.BICUBIC)), s)
    m = up(a[..., 3] / 255, 7) > 0.5
    blue = binary_fill_holes(up(((b > r + 24) & (b > 120)) * 1.0, 5) > 0.5)
    diamond = (up(((r > b + 24) & (r > 120)) * 1.0, 5) > 0.5) & blue
    l, d = up(lum(a), 6), edt(np.pad(m, 1))[1:-1, 1:-1] / n
    y = np.mgrid[0:m.shape[0], 0:m.shape[1]][0] / m.shape[0]
    c = ramp(on(1.02 - 0.72 * y + 0.12 * np.exp(-(((d - 4) / 1.6) ** 2))), [(0, "#c9780e"), (0.35, "#f5a81e"), (0.62, "#ffc23a"), (1, "#ffe58a")])
    e = edt(blue) / n
    k = on(e * 2)[..., None]
    c = c * (1 - k) + (ramp(on(0.9 - 0.65 * y), [(0, "#0e86d8"), (0.55, "#22b4f0"), (1, "#7fe0ff")]) * (1 - 0.45 * np.exp(-((e / 2.2) ** 2)))[..., None]) * k
    e = edt(diamond) / n
    k = on(blur((edt(~diamond) / n < 1.6) * 1.0, 4))[..., None] * 0.55
    c = c * (1 - k) + np.array([4, 60, 130.0]) * k
    k = on(e * 2)[..., None]
    c = c * (1 - k) + ramp(on(l * 1.25), [(0, "#c9780e"), (0.5, "#ffb82c"), (1, "#fff0b0")]) * k
    p = np.dstack([c, 255 * on(d * 1.5)])
    save(shrunk(Image.fromarray(np.uint8(np.clip(p, 0, 255))), a.shape[1], a.shape[0]), "rl_ticket")


def gem():
    # the pale facets at its edge are pink-white, not cream
    m = script("make-champagne.py", [("[255, 240, 194]", "[255, 196, 212]")], HONEY=["#4a0014", "#b4002e", "#f01c48", "#ff6a86", "#fff0f3"], save=lambda a, n: save(a, n.removesuffix(".png")))
    m.was = lambda name, at=RED: was(name.removesuffix(".png"), RED)
    m.big()


# ---- «Тапай, заводи» and «Лови шестерёнки» ----
SHADE = [("[52, 22, 4]", "[8, 4, 34]"), ("[74, 30, 4]", "[34, 12, 40]")]
GLAZE = ["#1c0b63", "#3a1ca4", "#4f2bc4", "#7452ea", "#cfc2ff"]  # the enamel of a dial, from its dark


def clockwork():
    """through make-clockwork.py: violet enamel for the white, the ruby for the honey stone, a night plate under it all"""
    m = script("make-clockwork.py", [
        *SHADE,
        ("champagne = importlib.util.module_from_spec(spec)\nspec.loader.exec_module(champagne)\nramp = champagne.ramp", "ramp = None"),
        ("enamel[..., None]) + ramp(lum, IVORY, [0, 0.07, 0.16, 0.36, 0.7])", "enamel[..., None]) + ramp(lum, IVORY, [0, 0.05, 0.13, 0.3, 0.7])"),
        ("np.array([112, 60, 14]) + (lum * 255)[..., None] * np.array([1, 0.7, 0.3])", "np.array([22, 8, 70]) + (lum * 255)[..., None] * np.array([0.5, 0.3, 0.9])"),
        ('["#2c1002", "#7a3c08", "#c4801c"]', '["#04041e", "#1b2478", "#4458c8"]'),
        ('["#3a1702", "#7a3e08", "#b8700f", "#e6a233"]', '["#03051e", "#0c1348", "#1a2674", "#3c56b8"]'),
        ("np.array([66, 28, 5])", "np.array([12, 6, 52])"),
    ], at=CLOCK, IVORY=GLAZE)
    m.ramp = lambda v, colors, stops: ramp(v, list(zip(stops, colors)))
    for part in (m.dial, m.gear, m.stone, m.plate, m.spring, m.pawl, m.key, m.shank, m.screw, m.lamp, m.chip):
        part()
    m.pinion(7, "rl_wd_pinion.png", 0)
    m.pinion(8, "rl_wd_wheel.png", 4)


def gears():
    m = script("make-champagne.py", [
        ('["#8a5a1e", "#d8b878", "#f4e4c0", "#fffaf0", "#ffffff"]', repr(GLAZE)),
        ("np.array([112, 60, 14]) + (lum * 255)[..., None] * np.array([1, 0.7, 0.3])", "np.array([22, 8, 70]) + (lum * 255)[..., None] * np.array([0.5, 0.3, 0.9])"),
        ('gem = Image.fromarray(np.uint8(was("rl_gem.png", "b66e2cfa9")))', 'gem = Image.open(READ / "rl_gem.png").convert("RGBA")'),
    ], save=lambda a, n: save(a, n.removesuffix(".png")))
    m.was = lambda name, at=RED: was(name.removesuffix(".png"), "8c2d8012")
    m.clockwork()
    # the crowned one, the glove
    m = script("make-gears.py", [
        ("np.array([112, 60, 14]) + (lum * 255)[..., None] * np.array([1, 0.7, 0.3])", "np.array([22, 8, 70]) + (lum * 255)[..., None] * np.array([0.5, 0.3, 0.9])"),
        ('Image.fromarray(np.uint8(was("rl_gem")))', 'Image.open(READ / "rl_gem.png").convert("RGBA")'),
    ], IVORY=list(zip([0, 0.05, 0.13, 0.3, 0.7], GLAZE)), HONEY=[(0, "#4a0018"), (0.22, "#a80a34"), (0.45, "#ec2a58"), (0.7, "#ff8aa4"), (1, "#fff0f3")])
    m.enamel("rl_ct_gear1", stone=((276, 355), 105, 88))
    m.enamel("rl_ct_glove", over=(232, 70, 0.574))
    # the gears' side: bronze gone violet in the shade
    a = was("rl_ct_rim")
    l = lum(a)
    flat = on((0.5 - l) / 0.12)
    put(a, flat, ramp(on(l * 0.95), ENAMEL))
    save(a, "rl_ct_rim")
    m = script("make-parts.py", [("ramp(np.clip(0.25 + r / R * 0.6 + np.clip((d - 11) / 26, 0, 0.3) - x / R * 0.3, 0, 1), IVORY)", "ramp(np.clip(0.1 + r / R * 0.55 + np.clip((d - 11) / 26, 0, 0.3) - x / R * 0.3, 0, 1), IVORY)")],
               IVORY=[(0, "#1c0b63"), (0.3, "#371a9e"), (0.7, "#4f2bc4"), (1, "#8f74f5")])
    m.quarter("rl_pt_rim", "rl_wd_gear", m.OUT - 3)
    m.quarter("rl_pt_side", "rl_ct_rim", 96)
    m.quarter("rl_pt_dial", "rl_wd_dial", 0)
    m.ring("rl_pt_band", "rl_wd_gear", 280, 280, m.COLLAR + 2, m.OUT, round(m.COLLAR * m.HUB) - 6, m.OUT, True)
    m.ring("rl_pt_ring1", "rl_ct_gear1", 551 * 0.5007, 635 * 0.5586, 108, 173, round(m.COLLAR * m.HUB) - 6, m.OUT, False)
    broken()
    m.hub("rl_pt_hub")
    m.crown("rl_pt_crown")
    m.blade("rl_pt_blade")


def broken():
    """the pieces of a gear that has come apart: the side has the enamel's own depth, a thin light on top, and where a piece is broken off there is gold"""
    a = np.asarray(Image.open(HOME / "rl_pt_side.png")).astype(float)
    h, w = a.shape[:2]
    y, x = grid(a)
    # make-parts.py cuts it to what is seen: two px over the highest tooth; the wheel is 560 wide, its middle 280 under its top
    r, t = np.hypot(x - w / 2 + 0.5, y - 279), np.degrees(np.arctan2(x - w / 2 + 0.5, 279 - y))
    m = a[..., 3] > 128
    gold = on((a[..., 0] - a[..., 2] + 10) / 40)
    u = on((r - 100) / 74)
    c = ramp(on(u + 0.1 * np.cos(np.radians(t * 2.2 + 20)) - 0.05), [(0, "#2a1590"), (0.55, "#4a2cbe"), (1, "#6b4be0")])
    d = edt(np.pad(m, 1))[1:-1, 1:-1]
    c = c + (np.exp(-(((d - 4) / 2) ** 2)) * (r > 200) * (1 - gold))[..., None] * np.array([70, 62, 40.0])
    put(a, 1 - gold, c)
    cut = np.minimum((45 - np.abs(t)) * np.radians(1) * r, r - 96)  # px from the nearest broken edge
    put(a, on(12.5 - cut) * m, ramp(on(0.66 - 0.5 * np.abs(cut - 5) / 7), GOLD))
    put(a, np.exp(-(((cut - 14) / 3) ** 2)) * 0.55 * (cut > 12), INK)
    save(a, "rl_pt_side")
    # the half of the enamel ring: its two broken ends
    a = np.asarray(Image.open(HOME / "rl_pt_band.png")).astype(float)
    y, x = grid(a)
    ends = a.shape[0] - 3 - y
    put(a, np.exp(-(((ends - 9) / 2.6) ** 2)) * 0.5, INK)
    put(a, on(7.5 - ends), ramp(on(0.6 - 0.45 * np.abs(ends - 3) / 4.2), GOLD))
    save(a, "rl_pt_band")


# ---- the discount: the chests ruby, the stage violet, the hall navy ----
SILKY = [(0, "#0a0430"), (0.12, "#1c0b63"), (0.28, "#351a9a"), (0.45, "#4425b6"), (0.65, "#5636cc"), (0.85, "#7d5fee"), (1, "#d6caff")]  # violet enamel where the honey has white silk
CLARET = [(0, "#2c000e"), (0.12, "#5c0420"), (0.28, "#8a0828"), (0.45, "#ac0e34"), (0.65, "#cc1a42"), (0.85, "#e8385e"), (1, "#ff8ba4")]  # the home's chest
WALLS = [(0, "#02041a"), (0.2, "#081236"), (0.45, "#14255f"), (0.7, "#2c48a0"), (1, "#8aa6f4")]
DRAPE = [(0, "#02041c"), (0.12, "#070f38"), (0.28, "#0f1f5e"), (0.45, "#1a3286"), (0.65, "#2c4cb0"), (0.85, "#5478dc"), (1, "#a8c0ff")]  # the home's curtain


def sale():
    m = script("make-sale.py", [
        # the light on the podium's top, the shade round a cross
        ("np.array([255, 205, 110.0])", "np.array([150, 120, 255.0])"),
        ("np.array([70, 28, 4.0])", "np.array([10, 4, 40.0])"), ("np.array([92, 40, 6.0])", "np.array([24, 10, 84.0])"),
        ("np.array([70, 32, 6.0])", "np.array([8, 4, 36.0])"), ("np.array([224, 150, 50.0])", "np.array([140, 110, 255.0])"),
        ("np.array([122, 74, 26.0])", "np.array([6, 48, 120.0])"), ("np.array([240, 214, 158.0])", "np.array([20, 74, 160.0])"), ("np.array([255, 255, 255.0])", "np.array([72, 140, 226.0])"),
        # the hot heart under the dark glass goes: the buttons are candy (buttons_sale)
        ('FAN = SourceFileLoader("fan", str(ART.parent / "tools/make-fan.py")).load_module()', "FAN = None"),
        ("FINE = FAN.FINE", "FINE = 3"),
    ], HONEY=RUBY, SILK=SILKY, NIGHT=NIGHT, CLOTH=NAVY, WALL=WALLS, GLASS=ENAMEL)
    m.was = lambda name, at="b8c1a6a9": was(name, "b8c1a6a9")
    # its gold work is make-fan.py's
    m.FAN = script("make-fan.py", DARK=INK)
    m.SATIN = [(0, "#02041c"), (0.2, "#081240"), (0.42, "#14286c"), (0.62, "#23409c"), (0.82, "#4468cc"), (1, "#a4bcfa")]
    m.velvet()
    m.podium()
    m.canopy()
    m.SILK = CLARET
    m.chest()
    lining(m.was("rl_sc_open"))
    for name in ("rl_sc_box", "rl_sc_lid"):
        shadowed(name, m.was(name))
    # the little frame over a chest is the win's: violet; the lock's star, where the honey left crumbs of its stones, is night to its edge
    a = m.was("rl_sc_card")
    put(a, violet(a), ramp(on(lum(a) * 2.4 + 0.08), ENAMEL))
    save(a, "rl_sc_card")
    shoulders()
    a = m.was("rl_sc_lock")
    y, x = grid(a)
    r, g, b = rgb(a)
    star = (np.hypot(x - a.shape[1] / 2, y - a.shape[0] * 0.53) < a.shape[1] * 0.2) * on((b - g * 0.62) / 14)
    put(a, np.maximum(star, violet(a)), ramp(on(lum(a) * 1.7), NIGHT))
    save(a, "rl_sc_lock")
    m.SILK = DRAPE
    m.hall()
    hung()
    # the ribbon is the ticket's blue
    # so dark that the small gold letters stand on it, a light only along its rim
    m.SILK = [(0, "#041444"), (0.4, "#0d347e"), (0.62, "#1446a0"), (0.98, "#1f63c4"), (1, "#3a86e4")]
    m.ribbon()
    # the close button: the home's violet glass with its white cross
    m.GLASS, m.SILK = ENAMEL, [(0, "#a48be6"), (0.5, "#e4daff"), (1, "#ffffff")]
    glass(m)
    cooled("rl_sc_box", "rl_sc_lid", "rl_sc_open", "rl_sc_podium", "rl_sc_sign", "rl_sc_arch", "rl_sl_plaque", "rl_sc_btn", "rl_sc_btns", "rl_sc_btnd")
    thinned()


def lamps_of(a):
    """the lamps that burn in it: round, with a white heart"""
    parts, count = label(grey_opening((lum(a) > 0.84) * (a[..., 0] > a[..., 2] + 8) * 1.0, footprint=disc(9)) > 0.5)
    m = np.zeros(parts.shape, bool)
    for i, (sy, sx) in enumerate(find_objects(parts), 1):
        h, w = sy.stop - sy.start, sx.stop - sx.start
        if 13 <= min(h, w) and max(h, w) < 34 and max(h, w) < 1.5 * min(h, w):
            m[sy, sx] |= parts[sy, sx] == i
    return on(8.5 - edt(~m)) if m.any() else np.zeros(parts.shape)


def slim(name, wide, stops=ENAMEL, base=0.06, form=0.5, rims=lambda a, x, y: [], lamps=True):
    """a carved thing goes into enamel, of its gold only the lines are left: the edges and scrolls no wider than `wide` px, the lamps, the rims of the stones;
    `rims`: (what lies within, how many px round it stay gold)"""
    a = np.asarray(Image.open(HOME / f"{name}.png").convert("RGBA")).astype(float)
    r, g, b = rgb(a)
    y, x = grid(a)
    l = lum(a)
    warm = on((r - b * 1.25 - 2) / 10) * on((g * 0.95 - b + 3) / 8)
    keep = np.maximum(gold_lines(a, wide), lamps_of(a) if lamps else 0)
    stones = grey_opening((r > 90) * (b > g * 1.1) * (r > b * 1.2) * 1.0, footprint=disc(15)) > 0.5
    for m, px in [(stones, 7), *rims(a, x, y)]:
        if m.any():
            keep = np.maximum(keep, on(px - edt(~m)))
    k = warm * (1 - np.maximum(keep, blur(keep, 0.6) * 0.9))
    put(a, k, ramp(on(base + form * blur(l, 14) + (l - blur(l, 14))), stops))
    save(a, name)


def foot(a, px):
    """the lowest line of a thing, so many px high"""
    m = a[..., 3] > 128
    return m & (np.cumsum(m[::-1], 0)[::-1] <= px)


SHELL = [(0, "#2c000e"), (0.25, "#6a0422"), (0.5, "#a80e34"), (0.75, "#d8264e"), (0.92, "#ff7f9c"), (1, "#ffe0e8")]


def thinned():
    """the owner found the discount had too much gold: its podium, plate, arch and sign are violet enamel in thin gold lines, the chests ruby in theirs"""
    def drum(a, x, y):
        cool = grey_opening((a[..., 2] > a[..., 0] * 1.15) * 1.0, footprint=disc(25)) > 0.5
        return [(cool & (y < 160), 13), (cool & (y > 235) & (x > 330) & (x < 1020), 13), (foot(a, 13), 1)]

    # crumbs of pink beside the podium's drapes
    a = np.asarray(Image.open(HOME / "rl_sc_podium.png")).astype(float)
    r, g, b = rgb(a)
    y, x = grid(a)
    crumbs = ((r > b) & (b > g * 1.03) & (r > 70) & (y > 160) & (y < 222) & ((x < 240) | (x > 1110))) * 1.0
    put(a, on(blur(binary_dilation(crumbs > 0.5, iterations=2) * 1.0, 0.8) * 1.3), INK * 1.4)
    save(a, "rl_sc_podium")
    # the sign's silk is deep: the gold letters stand on it
    a = np.asarray(Image.open(HOME / "rl_sc_sign.png")).astype(float)
    put(a, violet(a), ramp(on(lum(a) * 1.05), [(0, "#0a0430"), (0.18, "#1c0b63"), (0.45, "#331a92"), (0.75, "#4a28b4"), (1, "#6240d0")]))
    save(a, "rl_sc_sign")
    slim("rl_sc_podium", 7, rims=drum)
    slim("rl_sl_plaque", 13, lamps=False, rims=lambda a, x, y: [(grey_opening((a[..., 2] > a[..., 0] * 1.2) * 1.0, footprint=disc(31)) > 0.5, 15)])
    slim("rl_sc_sign", 9, rims=lambda a, x, y: [((y > 396) & (np.abs(np.abs(x - 748) - 552) < 40), 1)])
    slim("rl_sc_arch", 7, rims=lambda a, x, y: [((y > 262) & (y > 302 - 0.9 * (584.5 - np.abs(x - 584.5))) & (np.abs(np.abs(x - 584.5) - 464) < 92), 1)])
    for name in ("rl_sc_box", "rl_sc_lid", "rl_sc_open"):
        slim(name, 9, stops=SHELL, base=0.05, lamps=name == "rl_sc_lid")


def lining(a):
    """the open lid's satin: from the light of the old one, drawn soft; its buttons and seams stay"""
    b = np.asarray(Image.open(HOME / "rl_sc_open.png")).astype(float)
    v, l = violet(a), 0.35 * a[..., 0] / 255 + 0.35 * a[..., 1] / 255 + 0.3 * a[..., 2] / 255
    k = binary_fill_holes(binary_closing(v > 0.5, iterations=2))
    w = np.maximum(blur(k * 1.0, 9), 0.05)
    near = blur(l * k, 9) / w
    lo, hi = np.percentile(near[k], [3, 97])
    form = on((near - lo) / (hi - lo))
    fine = blur(l, 1.3) - blur(l, 6)
    t = 0.24 + 0.5 * form + np.clip(fine * 2.2, -0.34, 0.2) - 0.3 * np.exp(-edt(k) / 9)
    put(b, blur(k * 1.0, 0.7) * np.maximum(v, blur(k * 1.0, 0.7) > 0.9), ramp(on(t), [(0, "#4a041a"), (0.16, "#6e0a2a"), (0.45, "#b3123c"), (0.72, "#cf2e58"), (1, "#e8557a")]))
    save(b, "rl_sc_open")


def shadowed(name, old):
    """the enamel between the scrolls lies in their shade: crimson dark; only the great faces carry a light"""
    a = np.asarray(Image.open(HOME / f"{name}.png")).astype(float)
    r, g, b = rgb(a)
    v = violet(old)
    wide = grey_opening(binary_closing(np.pad(blur(v, 0.8) > 0.5, 6), iterations=5)[6:-6, 6:-6] * 1.0, footprint=disc(31))
    k = v * (1 - on(blur(wide, 3) * 1.6)) * on((b - g * 0.62 + 6) / 14)
    if name == "rl_sc_box":
        k = k * (grid(a)[0] >= 104)
    put(a, k, ramp(on(lum(old) * 2.2), [(0, "#3c0014"), (0.5, "#7a0c2e"), (1, "#a01440")]))
    save(a, name)


def shoulders():
    """the scrolls on the arch's shoulders were cut off in the air where the sign begins: the arch goes on without them, both sides"""
    a = np.asarray(Image.open(HOME / "rl_sc_arch.png")).astype(float)
    h, w = a.shape[:2]
    y, x = grid(a)
    x = np.minimum(x, w - 1 - x)
    edge = np.interp(x, [0, 40, 70, 100, 127, 157, 187, 230], [214, 190, 172, 158, 151, 145, 138, 130])
    here = smooth(x, 88, 96) * (x < 260)
    over = edge - y
    put(a, here * on(3.5 - np.abs(over + 1.5)), ramp(on(0.55 + 0.16 * over), GOLD))
    a[..., 3] *= 1 - here * on(over + 0.5)
    # crumbs of the rubies that are under the sign
    r, g, b = rgb(a)
    put(a, np.minimum(1, blur(((r > 60) & (b > g * 0.8) & (y > 243)) * 1.0, 0.8) * 2.5), INK)
    save(a, "rl_sc_arch")


def hung():
    """the drape at the side: smooth silk, darker; the hem of its near fold ends in a fringe, not in the edge of the picture"""
    a = np.asarray(Image.open(HOME / "rl_sl_drape.png")).astype(float)
    h, w = a.shape[:2]
    y, x = grid(a)
    # the near fold is drawn up by 24 px over its last two hundred, the fringe goes on down
    fold = on(x - np.interp(y, [600, 855], [247, 229]) + 0.5)
    from_y = np.minimum(y + 24 * smooth(y, 640, 800), h - 3)
    b = np.stack([map_coordinates(a[..., i], [from_y, x], order=1) for i in range(4)], -1)
    # a thread's end is round, no two alike
    turn = (x + 0.18 * (y - 820)) / 8.4
    end = np.interp(x, [229, 279], [838, 850]) - 5 * (2 * (turn - np.floor(turn)) - 1) ** 2 - 2.2 * np.sin(np.floor(turn) * 2.4)
    b[..., 3] *= np.where(y > 800, on(end - y + 0.5), 1)
    b[..., :3] *= (1 - 0.4 * smooth(y, end - 12, end))[..., None]
    a = a * (1 - fold[..., None]) + b * fold[..., None]
    r, g, c = rgb(a)
    blue = on((c - r * 1.15 - 6) / 20) * (a[..., 3] > 60)
    t = np.maximum(blur(blue, 1.6), 0.02)
    l = blur((0.3 * r + 0.4 * g + 0.3 * c) / 255 * blue, 1.6) / t
    put(a, blue, ramp(on(0.04 + 0.62 * l ** 0.8), [(0, "#020518"), (0.14, "#0a1748"), (0.3, "#142a72"), (0.46, "#22419a"), (0.66, "#3c60c0")]))
    # along its outline the old gold beam behind it shone through; the fringes and the brooch are broad, they stay
    broad = binary_dilation(grey_opening((1 - blue) * (a[..., 3] > 60) * 1.0, footprint=disc(9)) > 0.5, iterations=3)
    rim = (edt(np.pad(a[..., 3] > 60, ((3, 3), (3, 3)), "edge"))[3:-3, 3:-3] < 6) & ~broad
    put(a, blur(rim * 1.0, 0.8) * (1 - blue), np.array([16, 34, 92.0]))
    # at the picture's edge the last fold goes into the shade
    a[..., :3] *= (1 - 0.6 * smooth(x, w - 26, w - 1))[..., None]
    # its outline had the steps of the cutting
    a[..., 3] = np.minimum(np.maximum(a[..., 3], 0), 255 * on(blur((np.pad(a[..., 3], ((3, 3), (3, 3)), "edge") > 128) * 1.0, 1.5)[3:-3, 3:-3] * 1.7 - 0.35))
    save(a, "rl_sl_drape")


def glass(m):
    """the buttons: green for what buys, blue for what goes on, violet for what goes back; and the close button"""
    for name, stops in (("rl_sc_btn", GREEN), ("rl_sc_btns", BLUE), ("rl_sc_btnd", ENAMEL)):
        a = m.was(name)
        k = binary_fill_holes(violet(a) > 0.5)
        v = np.maximum(violet(a), blur(k * 1.0, 0.6) * k)
        y, x = grid(a)
        ys, xs = np.where(k.any(1))[0], np.where(k.any(0))[0]
        d = edt(k)
        put(a, v, jelly(d, (y - ys[0]) / (ys[-1] - ys[0]), 2 * (x - xs[0]) / (xs[-1] - xs[0]) - 1, stops, 42))
        if stops is GREEN:
            # deep behind the gold letters, bright along its rim
            put(a, v * smooth(d, 10, 46) , ramp((y - ys[0]) / (ys[-1] - ys[0]), [(0, "#0b7a30"), (0.45, "#0a7f32"), (1, "#0f9a40")]))
        save(a, name)
    a = was("rl_sl_cross")
    y, x = grid(a)
    q = np.hypot(x - a.shape[1] / 2 + 0.5, y - a.shape[0] / 2 + 0.5) / (a.shape[1] / 2)
    base = np.asarray(Image.open(ART / "cx_base.png").convert("RGBA").resize((a.shape[1], a.shape[0]), Image.LANCZOS)).astype(float)
    l = lum(base)
    k = np.maximum(violet(base), on((0.775 - q) * 60))
    put(base, k, ramp(on(l * 1.3 + 0.16), ENAMEL))
    white = on((a[..., :3].min(-1) - 170) / 40) * (q < 0.6)
    white = binary_fill_holes(white > 0.5)
    white = blur(white * 1.0, 0.8)
    n = a.shape[0] / 180
    put(base, on(blur(np.roll(white, round(4 * n), 0), 4 * n) * 0.9), INK)
    put(base, on(blur(white, 2 * n) * 3), np.array([24, 10, 84.0]))
    put(base, white, ramp(1 - y / a.shape[0], PEARL))
    save(base, "rl_sl_cross")
    # the clapper of a purchase is the violet one it was made of
    a = was("rl_fm_video")
    put(a, violet(a), ramp(on(lum(a) * 1.35 + 0.05), ENAMEL))
    save(a, "rl_sc_video")
    save(a, "rl_fm_video")


def fan():
    """the great fan in the home's violet, its brilliants as they were, a ruby at the tip of a blade"""
    numbers()
    m = script("make-fan.py", [
        ("np.array([214, 132, 30.0])", "np.array([14, 12, 74.0])"),
        ('st = Image.open(READ / "rl_bw_scroll.png").convert("RGBA").crop((57, 179, 123, 245)).resize((34 * FINE, 34 * FINE), Image.LANCZOS)', 'st = Image.open(READ / "rl_gem.png").convert("RGBA").resize((34 * FINE, 34 * FINE), Image.LANCZOS)'),
        ("rgb[..., :3] = rgb[..., :3] * (1 - pink) + ramp(rgb[..., 1] / 255, STONE) * pink", "pass"),
    ], SILK=SILKY, DARK=INK, STONE=[(0, "#4a0014"), (0.3, "#b4002e"), (0.6, "#f01c48"), (0.85, "#ff6a86"), (1, "#ffffff")])
    m.fan(m.blade())
    # its palmette is the gold of the rims, not cream
    a = np.asarray(Image.open(HOME / "rl_sl_blade.png")).astype(float)
    r, g, b = rgb(a)
    y, x = grid(a)
    k = on((r - b * 1.05) / 24) * (y > 92) * (y < 215) * (np.abs(x - a.shape[1] / 2) < 56)
    put(a, k, ramp(on(lum(a) * 0.98 - 0.22), GOLD))
    save(a, "rl_sl_blade")


def numbers():
    for i in range(10):
        inked(f"rl_tag_d{i}")
        inked(f"rl_bw_d{i}")
    for name in ("rl_tag_minus", "rl_tag_pct", "rl_ct_plus", "rl_ct_pct", "rl_sl_x", "rl_sl_tube"):
        inked(name)


def cooled(*names):
    """the soft shade round a painted thing, brown or maroon in the older pictures, is indigo"""
    for name in names:
        a = np.asarray(Image.open(HOME / f"{name}.png").convert("RGBA")).astype(float)
        r, g, b = rgb(a)
        put(a, on((244 - a[..., 3]) / 30) * on((r - b * 0.6 - 2) / 10) * on((150 - r) / 50), INK)
        save(a, name)


# ---- the big win ----
def big():
    m = script("make-big.py", HONEY=RUBY, SILK=SILKY, NIGHT=NIGHT, CLOTH=NAVY)
    m.was = lambda name: was(name, "b66e2cfa9")
    m.plate()
    m.case()
    m.board()
    m.scroll()
    m.cloth()
    m.SILK = CLARET
    m.crown()
    dimmed()
    cooled("rl_bw_plate", "rl_bw_case", "rl_bw_board", "rl_bw_scroll", "rl_bw_crown")


def dimmed():
    """the lamps of the plate that do not burn: dark violet glass with a small light; the drapes of the grand frame: a soft light, no torn white"""
    a = np.asarray(Image.open(HOME / "rl_bw_plate.png")).astype(float)
    y, x = grid(a)
    for lx, ly in [(160 + 87 * i, v) for i in range(9) for v in (130, 428)] + [(u, v) for u in (53, 965) for v in (237, 322)]:
        near = (np.hypot(x - lx, y - ly) < 30) * brown(a) * on((0.42 - lum(a)) / 0.08)
        cx, cy = (np.sum(near * x) / near.sum(), np.sum(near * y) / near.sum()) if near.sum() > 60 else (lx, ly)
        q = np.hypot(x - cx, y - cy) / 17.5
        c = ramp(on(0.34 + 0.4 * smooth(q * (y - cy > 0), 0.3, 1) - 0.3 * smooth(q, 0.82, 1)), [(0, "#120638"), (0.34, "#2b1470"), (1, "#5a38c0")])
        c = c + np.exp(-(((x - cx + 5) / 4.2) ** 2 + ((y - cy + 6.5) / 2.8) ** 2))[..., None] * np.array([150, 140, 150.0])
        put(a, on((1 - q) * 17.5), np.clip(c, 0, 255))
    save(a, "rl_bw_plate")
    a, old = np.asarray(Image.open(HOME / "rl_bw_case.png")).astype(float), was("rl_bw_case", "b66e2cfa9")
    v, l = violet(old), (0.35 * old[..., 0] + 0.35 * old[..., 1] + 0.3 * old[..., 2]) / 255
    r, g, b = rgb(a)
    h, w = v.shape
    y, x = grid(a)
    side = np.interp(y, [280, 330, 400, 470, 560, 640, 720, 800, 900], [262, 250, 215, 165, 152, 172, 205, 235, 260])
    far = np.minimum(x, w - 1 - x)
    cloth = blur(((far < side + 16) | (y < 290)) * 1.0, 1) * np.maximum(v, blur(v, 1))
    n = np.maximum(blur(v, 2.2), 0.05)
    soft = blur(l * v, 2.2) / n
    c = ramp(on(soft * 2.1 - 0.02), [(0, "#0a0430"), (0.14, "#1c0b63"), (0.32, "#351a9a"), (0.52, "#4326b8"), (0.74, "#6644da"), (1, "#a58cff")])
    put(a, cloth * on((b - g * 1.05) / 12), c)
    save(a, "rl_bw_case")


FINER = 4  # the letters are gilded so many times bigger, then brought down: no steps along a slanting edge
# a word that is a picture: its text, the capitals' height, px, the air between its letters, how much it is arched
WORDS = {
    "rl_bw_t0": ("ОТЛИЧНО!", 153, 0.23, 0.26), "rl_bw_t1a": ("ВОТ", 202, 0.23, 0), "rl_bw_t1b": ("ЭТО", 196, 0.23, 0), "rl_bw_t1c": ("ДА!", 254, 0.23, 0), "rl_bw_t2": ("СУПЕРПРИЗ!", 148, 0.15, 0),
    "rl_ct_w0": ("ЛОВИ", 0, 0.23, 0), "rl_ct_w1": ("ШЕСТЕРЁНКИ!", 0, 0.17, 0), "rl_ct_w2": ("ШЕСТЕРЁНКИ", 0, 0.17, 0.26), "rl_ct_w3": ("УБЕЖАЛИ", 0, 0.19, 0), "rl_ct_w4": ("ШАНС НА ПРИЗ", 0, 0.17, 0), "rl_ct_w5": ("ВСЕ 8 ПОЙМАНЫ!", 0, 0.15, 0),
}
WIDE = {"rl_ct_w0": 700, "rl_ct_w1": 1080, "rl_ct_w2": 1070, "rl_ct_w3": 960, "rl_ct_w4": 1060, "rl_ct_w5": 1080}  # units, as in make-gears.py


def gilder():
    """make-letters.py `FINER` times as fine, in indigo enamel; its gold is warm to its top, where it went grey"""
    return script("make-letters.py", [
        ("        1.3,\n    )", f"        1.3 * {FINER},\n    )"), ("nd.gaussian_filter(d, 1)", f"nd.gaussian_filter(d, {FINER})"), ("nd.gaussian_filter(hollow, 1)", f"nd.gaussian_filter(hollow, {FINER})"),
        ("np.array([26, 8, 2])", "np.array([14, 5, 44])"), ("np.array([120, 60, 20])", "np.array([66, 44, 130])"), ("np.array([120, 80, 40])", "np.array([70, 56, 130])"),
        ('(0, "#fff6b0"),\n    (0.10, "#ffea70")', '(0, "#ffe58a"),\n    (0.10, "#ffe06a")'),
    ], CHOCOLATE=[(0, "#382290"), (0.4, "#1c1060"), (1, "#0e0638")], SIDE=[(0, "#4a30b0"), (0.25, "#26166e"), (1, "#0d0534")])


def words():
    """every word that is a picture, drawn anew in the size and place of the honey's"""
    m = gilder()
    for name, (text, tall, gap, bow) in WORDS.items():
        tall = tall or round(200 * WIDE[name] * 1.5 / m.line(text, 200, gap).shape[1])
        big = tall * FINER
        t, k = m.line(text, big, gap), big / 330
        im = m.gild(m.arch(t, bow) if bow else t, 9 * k, 20 * k, 10 * k, 9.6 * k)
        im = im.crop(im.getchannel("A").point(lambda v: 255 * (v > 6)).getbbox())
        w, h = Image.open(ART / f"{name}.png").size
        assert abs(im.width / FINER - w) < 8 and abs(im.height / FINER - h) < 8, (name, im.size, w, h)
        save(shrunk(im, w, h), name)
    halos()


def shrunk(im, w, h):
    return np.asarray(im.convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")).astype(float)


def alphabet():
    """rl_abc: each letter and digit in the box it has in design/parts/reelsAbc.ts; what has no letter there stays"""
    m, sheet = gilder(), was("rl_abc")
    at = re.findall(r'"(.)": \[(\d+), (\d+), (\d+), ([\d.]+)\]', (HERE.parent / "src/design/parts/reelsAbc.ts").read_text())
    assert len(at) == 46, len(at)
    inked("rl_abc")
    out = np.asarray(Image.open(HOME / "rl_abc.png")).astype(float)
    big = 180 * FINER
    k = big / 330
    for ch, gx, gy, box_w, _ in at:
        x, y, w = int(gx) * 2, int(gy) * 2, int(box_w) * 2
        g = m.letter(ch, big)
        pad = int(9 * k + 20 * k + 24)  # as gild adds round it
        im = m.gild(g, 9 * k, 20 * k, 10 * k, 0)
        cell = Image.new("RGBA", (w * FINER, 316 * FINER))
        # the capitals' top stands 72 px under the box's; in `g` it is .3 of the height down
        cell.paste(im, (round((w * FINER - g.shape[1]) / 2) - pad, round(72 * FINER - 0.3 * big) - pad))
        out[y:y + 316, x:x + w] = shrunk(cell, w, 316)
    save(out, "rl_abc")


def halos():
    """the light in a word's shape: nothing of it is left where the screen ends (a word of 1080 units has a light 1321 wide, the stage is 1170)"""
    for i, wide in enumerate((941, 1321, 1311, 1201, 1301, 1321)):
        a = was(f"rl_ct_h{i}")
        x = np.abs(np.arange(a.shape[1]) + 0.5 - a.shape[1] / 2) / a.shape[1] * wide
        a[..., 3] *= 1 - smooth(x, 470, 572)
        save(a, f"rl_ct_h{i}")


# ---- the frames of a win and of the fourth reel, the video ----
def frames():
    for name in ("rl_w_frame", "rl_tn_top", "rl_tn_low", "rl_tn_side"):
        a = was(name, RED)
        put(a, violet(a), ramp(on(lum(a) * 2.4 + 0.08), ENAMEL))
        save(a, name)


def film():
    for name in ("rl_video", "rl_fm_clap_body", "rl_fm_frame", "rl_fm_timer", "rl_fm_keep"):
        a = was(name)
        put(a, violet(a), ramp(on(lum(a) * 2.1 + 0.02), ENAMEL))
        save(a, name)
    # the medal of the sale: a clean crimson glass under the key, one soft light on it as on the blue one
    a = was("rl_fm_sell")
    y, x = grid(a)
    n = a.shape[0] / 2
    q = np.hypot(x - n + 0.5, y - n + 0.5) / n
    r, g, b = rgb(a)
    l = lum(a)
    gold = ((b < r * 0.42) & (l > 0.3)) | ((b > g * 1.5 + 30) & (b > 70))
    # the old smear of light lay along the upper left of the star
    smear = polygon(a.shape[:2], [(50, 240), (70, 234), (91, 120), (108, 103), (208, 77), (234, 77), (234, 36), (100, 36), (36, 120)], 0) > 0.5
    key = binary_fill_holes(binary_closing(gold & (q < 0.8) & ~smear, iterations=3)) & ~smear
    parts, count = label(key)
    size = np.bincount(parts.ravel())
    size[0] = 0
    key = parts == size.argmax() if count else key
    key = binary_dilation(key, iterations=1)
    glass_k = on((GLASS_R - q) * n) * (1 - blur(key * 1.0, 0.8))
    u = (y - n) / n
    v = 0.4 + 0.1 * u - 0.22 * smooth(q, 0.62, GLASS_R) + 0.16 * np.exp(-(((q - 0.7) / 0.1) ** 2)) * smooth(u, 0.1, 0.7)
    c = ramp(on(v), [(0, "#3c0014"), (0.25, "#7a0626"), (0.5, "#b00d38"), (0.8, "#e0305c"), (1, "#ff8ba4")])
    put(a, glass_k, c)
    # the key's shade
    put(a, glass_k * blur(np.roll(key, (7, 4), (0, 1)) * 1.0, 6) * 0.5, np.array([52, 0, 20.0]))
    turn = np.degrees(np.arctan2(x - n, n - y))
    moon = np.exp(-(((q - 0.775) / 0.034) ** 2)) * np.exp(-(((turn + 36) / 27) ** 4))
    put(a, glass_k * blur(moon, 1.5) * 0.85, np.array([255, 214, 226.0]))
    save(a, "rl_fm_sell")
    a = was("rl_vs_flare")
    put(a, violet(a), a[..., :3] * [0.58, 1.05, 1])
    save(a, "rl_vs_flare")


def rays():
    """the great rays: cream over navy goes khaki, so they are lilac"""
    a = was("rl_bw_rays")
    put(a, np.ones(a.shape[:2]), lum(a)[..., None] * np.array([190, 182, 255.0]))
    save(a, "rl_bw_rays")


def lights():
    """the star of light that every tint is laid on: a small warm heart, lilac rays; the great wheel behind the last title in one cool grey, for its tint"""
    a = was("rl_vd_burst")
    y, x = grid(a)
    q = np.hypot(x - a.shape[1] / 2, y - a.shape[0] / 2) / (a.shape[1] / 2)
    v, hot = smooth(q, 0.03, 0.42)[..., None], a[..., 2:3] / 255
    cool = np.array([224, 158, 116.0]) * (1 - v) + np.array([140, 118, 255.0]) * v
    a[..., :3] = cool * (1 - hot) + (np.array([255, 218, 146.0]) * (1 - v) + np.array([212, 202, 255.0]) * v) * hot
    save(a, "rl_vd_burst")
    a = was("rl_sc_wheel")
    a[..., :3] = ramp(on(lum(a) * 1.25), [(0, "#141030"), (0.5, "#8c88b8"), (1, "#ffffff")])
    save(a, "rl_sc_wheel")


def symbols():
    """what is teal, red, green or violet in a symbol a little lighter in its middle tones, so that it is clear of the cloth; the same px, the same colour, in the
    whole symbol, in its parts and in its smear. The horn goes from violet towards the home's magenta"""
    for name in ("rl_s_bird", "rl_s_bird_b", "rl_tail", "rl_body", "rl_wing", "rl_head", "rl_s_rose", "rl_s_rose_b"):
        a = was(name, RED)
        r, g, b = rgb(a)
        k = on((np.minimum(g, b) - r - 6) / 30) if "rose" not in name else on((r - np.maximum(g, b) * 1.55 - 6) / 30) * on((b - g * 0.8 + 6) / 14)
        top = np.maximum(np.maximum(r, g), b) / 255
        a[..., :3] *= (1 + 0.58 * k * np.clip(top * (1 - top), 0, 0.25))[..., None]
        save(a, name)
    for name, how in SYMBOLS.items():
        for twin in (name, name + "_b"):
            a = was(twin, RED)
            r, g, b = rgb(a)
            if how == "green":
                k, by, add = on((g - np.maximum(r, b) * 1.15 - 6) / 24), (1.0, 1.0, 1.0), (10, 34, 16)
            elif how == "red":
                k, by, add = on((r - np.maximum(g, b) * 1.55 - 6) / 30) * on((b - g * 0.8 + 6) / 14), (1.0, 1.0, 1.0), (34, 6, 16)
            else:
                k, by = on((b - g * 1.2 - 8) / 24) * on((b - r * 0.8) / 20), (1.2, 1.0, 0.98) if how == "magenta" else (1.08, 1.0, 1.0)
                add = (46, 22, 40)
            top = np.maximum(np.maximum(r, g), b) / 255
            mid = np.clip(4 * top * (1 - top), 0, 1)
            lit = a[..., :3] * (1 + 0.3 * mid[..., None] * np.array(by)) * np.array(by) + mid[..., None] * np.array(add)
            # in the smear the colours have run into the gold: there it is soft
            k = 0.62 * k if twin == name else 0.42 * blur(k, 7)
            a[..., :3] = a[..., :3] * (1 - k[..., None]) + np.clip(lit, 0, 255) * k[..., None]
            save(a, twin)


SYMBOLS = {"rl_s_gram": "magenta", "rl_s_key": "violet", "rl_s_seven": "red", "rl_s_fan": "green"}


def tile():
    """the card on the home, reels_sq: the frame, its lamps and its ground as they were; in it the drums as they are now. It is laid of their pictures, so it comes last"""
    n = 2  # drawn so many times bigger
    old = Image.open(ART / "reels_sq.jpg").convert("RGB")
    a = np.asarray(old.resize((640 * n, 640 * n), Image.LANCZOS)).astype(float)
    y, x = grid(a)
    y, x = (y + 0.5) / n, (x + 0.5) / n
    inner, window = box(a.shape[:2], 41 * n, 110 * n, 599 * n, 498 * n, 25 * n), box(a.shape[:2], 53 * n, 121 * n, 587 * n, 487 * n, 18 * n)
    put(a, inner, ramp(0.2 + 0.24 * on((498 - y) / 388), ENAMEL))
    cloth = np.zeros(a.shape)
    mids = (142, 320, 498)
    for m in mids:
        side = np.abs(x - m)
        light = np.exp(-((side / 78) ** 2) - ((y - 304) / 120) ** 2)
        part = ramp(on(0.3 + 0.62 * light), [(0, "#030624"), (0.35, "#0a1238"), (0.6, "#13225c"), (1, "#28409a")])
        cloth = np.where((side <= 89)[..., None], part, cloth)
    put(a, window, cloth)
    page = Image.fromarray(np.uint8(np.clip(a, 0, 255))).convert("RGBA")
    over = Image.new("RGBA", page.size)

    def lay(name, cx, cy, high, dim=1.0, shadow=0.55):
        im = Image.open(HOME / f"{name}.png" if (HOME / f"{name}.png").exists() else ART / f"{name}.png").convert("RGBA")
        w = round(im.width * high / im.height * n)
        im = im.convert("RGBa").resize((w, round(high * n)), Image.LANCZOS).convert("RGBA")
        at = (round(cx * n - im.width / 2), round(cy * n - im.height / 2))
        if shadow:
            dark = Image.new("RGBA", over.size)
            dark.paste(Image.new("RGBA", im.size, (4, 4, 34, 255)), (at[0], at[1] + 5 * n), im.getchannel("A").point(lambda v: int(v * shadow)))
            over.alpha_composite(dark.filter(ImageFilter.GaussianBlur(5 * n)))
        q = np.asarray(im).astype(float)
        q[..., :3] *= dim
        layer = Image.new("RGBA", over.size)
        layer.paste(Image.fromarray(np.uint8(q)), at)
        over.alpha_composite(layer)

    for m, up, down in zip(mids, ("rl_s_fan", "rl_s_horse", "rl_s_gram"), ("rl_s_rose", "rl_s_masks", "rl_s_fan")):
        lay(up, m, 112, 160, 0.72)
        lay(down, m, 494 if down != "rl_s_rose" else 502, 160, 0.72)
        lay("rl_s_seven", m, 304, 156)
    o = np.asarray(over).astype(float)
    o[..., 3] *= window
    page.alpha_composite(Image.fromarray(np.uint8(o)))
    a = np.asarray(page.convert("RGB")).astype(float)
    # the drums turn away at the top and at the foot
    put(a, window * 0.78 * np.maximum(smooth(y, 185, 121), smooth(y, 423, 487)), np.array([4, 5, 32.0]))
    # the bars of enamel in thin gold lines, the thin gold line round the window
    for m in (231, 409):
        t = np.abs(x - m)
        put(a, window * on((8 - t) * n), ramp(0.3 + 0.2 * np.cos(t / 5), ENAMEL))
        put(a, window * on((1.6 - np.abs(t - 7.4)) * n), ramp(on(0.62 + 0.14 * np.cos((y - 304) / 90)), GOLD))
    d = edt(window > 0.5) / n
    put(a, window * on((2.4 - d) * n), ramp(on(0.74 - 0.2 * (y - 121) / 366), GOLD))
    page, over = Image.fromarray(np.uint8(np.clip(a, 0, 255))).convert("RGBA"), Image.new("RGBA", page.size)
    lay("rl_gem", 320, 495, 150, shadow=0)
    lay("rl_ring", 320, 495, 188)
    lay("rl_arrow", 320, 495, 86, shadow=0)
    page.alpha_composite(over)
    page.convert("RGB").resize((640, 640), Image.LANCZOS).save(HOME / "reels_sq.jpg", quality=89)


PARTS = {"field": field, "arch": arch, "sky": sky, "desk": desk, "buttons": buttons, "lettering": lettering, "gem": gem, "clockwork": clockwork, "gears": gears, "sale": sale, "fan": fan, "big": big, "words": words, "frames": frames, "film": film, "lights": lights, "rays": rays, "symbols": symbols, "tile": tile}
if __name__ == "__main__":
    for part in sys.argv[1:] or PARTS:
        PARTS[part]()
        print(part)
