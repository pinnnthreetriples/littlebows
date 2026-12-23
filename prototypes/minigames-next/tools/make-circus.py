# «Барабаны» as one more game of the home's circus: python3 tools/make-circus.py [part ...]   (after tools/make-home.py: it paints over what that has made)
# Thick smooth bright gold, big lamps, candy glass, few big scrolls; no lace, no old gold, no gears for ornament. Where the home has the very thing (a chest, a button's
# glass, a star) that picture is taken. Writes art/home/rl_*.png in the sizes and with the anchors that were there: the scenes do not know. PARTS below, in their order.
import importlib.util
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

spec = importlib.util.spec_from_file_location("home", pathlib.Path(__file__).resolve().with_name("make-home.py"))
home = importlib.util.module_from_spec(spec)
spec.loader.exec_module(home)
ART, HOME, ENAMEL, NIGHT, INK, GREEN, BLUE, RUBY = home.ART, home.HOME, home.ENAMEL, home.NIGHT, home.INK, home.GREEN, home.BLUE, home.RUBY
on, ramp, smooth, grid, was, save = home.on, home.ramp, home.smooth, home.grid, home.was, home.save

BRIGHT = [(0, "#6b2c02"), (0.22, "#c06a08"), (0.45, "#f09a12"), (0.65, "#ffc02a"), (0.84, "#ffe268"), (1, "#fffbd8")]  # the gold of the home's frames
DEEP = [(0, "#0a0430"), (0.25, "#1f0c6e"), (0.55, "#3d1cab"), (0.8, "#5b34d4"), (1, "#a88cff")]  # the violet of its panels
CHIP = [(0, "#070228"), (0.3, "#170857"), (0.55, "#2a1288"), (0.8, "#4a29bd"), (1, "#a58cff")]  # the glass a number stands on
VELVET = [(0, "#050524"), (0.25, "#0a0834"), (0.55, "#1c1460"), (0.8, "#2c1e86"), (1, "#5a48d0")]  # the drums, between its curtain and its panels
SKY = [(0, "#033a94"), (0.3, "#0a74d8"), (0.5, "#1ea0f4"), (0.75, "#52ccff"), (0.92, "#c0f2ff"), (1, "#ffffff")]  # the glass of its ticket
SKY_LIT = 129.5  # where the lit cloth begins in the painting (design/parts/reelsTop.ts)
F = 2  # everything is drawn so many times bigger, then brought down


class Sheet:
    """a picture being laid, `F` times as big; masks are made in the picture's own px"""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.y, self.x = (np.mgrid[0:h * F, 0:w * F].astype(float) + 0.5) / F
        self.c, self.a = np.zeros((h * F, w * F, 3)), np.zeros((h * F, w * F))

    def lay(self, k, colour):
        k = np.broadcast_to(on(k), self.a.shape)
        a = k + self.a * (1 - k)
        self.c = (colour * k[..., None] + self.c * (self.a * (1 - k))[..., None]) / np.maximum(a, 1e-4)[..., None]
        self.a = a

    def box(self, x0, y0, x1, y1, r):
        """how deep a point lies in a rounded box, px; negative outside"""
        qx, qy = np.abs(self.x - (x0 + x1) / 2) - (x1 - x0) / 2 + r, np.abs(self.y - (y0 + y1) / 2) - (y1 - y0) / 2 + r
        return r - np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) - np.minimum(np.maximum(qx, qy), 0)

    def rounded(self, d, r):
        """the same shape with its sharp corners made round"""
        out = r - edt(~(d > r)) / F
        return np.where(d > r, d, out)

    def disc(self, cx, cy, r):
        return r - np.hypot(self.x - cx, self.y - cy)

    def gold(self, d, w, stops=BRIGHT, shade=0.0, glare=0.16):
        """a thick smooth bar along the edge of a shape, `d` deep in it, `w` px wide: a light along its outer side, a low one along the inner, burnt lights here and there"""
        t = on(d / w)
        gy, gx = np.gradient(np.clip(d, -4, w + 4))
        n = np.maximum(np.hypot(gx, gy), 1e-3)
        up = gy / n  # 1: its outer side looks up
        v = 0.55 + 0.1 * up + 0.4 * np.exp(-(((t - 0.24) / 0.1) ** 2)) * (0.72 + 0.28 * up) + 0.2 * np.exp(-(((t - 0.84) / 0.07) ** 2)) * (0.8 - 0.2 * up)
        v = v - 0.2 * np.exp(-(((t - 0.62) / 0.16) ** 2)) - 0.5 * np.exp(-t / 0.05) - 0.45 * np.exp(-(1 - t) / 0.045)
        run = np.sin(self.x / self.w * 9.4 + self.y / max(self.h, 500) * 5.2 + 0.6) ** 8
        self.lay(np.minimum(d + 0.5, w - d + 1.5) * F * 0.7, INK * 0.5)
        self.lay(np.minimum(d - 0.6, w - d + 0.5) * F * 0.7, ramp(on(v + glare * run - shade), stops))

    def glass(self, d, stops=DEEP, k=1.0, deep=18.0, span=None):
        """candy glass in a frame: dark at its edge, lit from its foot, a thin light under its top edge"""
        m = d > 0
        ys = np.where(m.any(1))[0] / F
        y0, y1 = span or (ys[0], ys[-1])
        u = on((self.y - y0) / (y1 - y0))
        gy, _ = np.gradient(np.clip(d, -4, deep))
        v = 0.42 + 0.22 * u - 0.38 * np.exp(-np.maximum(d, 0) / (deep * 0.3)) + 0.34 * k * np.exp(-(((d - deep * 0.55) / (deep * 0.17)) ** 2)) * on(gy * F * 1.4 - 0.25)
        self.lay((d + 0.5) * F * 0.7, ramp(on(v), stops))

    def shadow(self, d, r, k, dy=0.0, colour=INK * 0.35):
        """soft and dark under a thing"""
        m = np.roll(on(d + 0.5), round(dy * F), 0)
        self.lay(blur(m, r * F) * k, colour)

    def lamp(self, cx, cy, r, stops=None):
        d = self.disc(cx, cy, r)
        # its light on the gold round it
        q = np.hypot(self.x - cx, self.y - cy)
        self.c = np.clip(self.c + (np.exp(-((q / (r * 1.75)) ** 2)) * (self.a > 0.02))[..., None] * np.array([70, 62, 26.0]), 0, 255)
        self.shadow(self.disc(cx, cy, r + 1.5), 2.5, 0.42, 1.5)
        self.gold(d, r * 0.26, shade=0.06, glare=0)
        q = np.hypot(self.x - cx, self.y - cy + r * 0.1) / (r * 0.78)
        self.lay((d - r * 0.22) * F * 0.7, ramp(on(1.06 - 0.8 * q ** 2.4), [(0, "#ff8a08"), (0.3, "#ffbe22"), (0.55, "#ffe35c"), (0.8, "#fff7bc"), (1, "#ffffff")]))

    def put(self, im, cx, cy, w=None, h=None, turn=0.0, shade=0.0):
        """a painted thing by its middle"""
        if isinstance(im, str):
            im = pick(im)
        k = w / im.width if w else h / im.height
        im = im.convert("RGBa").resize((round(im.width * k * F), round((h if h and w else im.height * k) * F)), Image.LANCZOS)
        if turn:
            im = im.rotate(turn, Image.BICUBIC, expand=True)
        page = Image.new("RGBa", (self.w * F, self.h * F))
        page.paste(im, (round(cx * F - im.width / 2), round(cy * F - im.height / 2)))
        p = np.asarray(page.convert("RGBA")).astype(float)
        if shade:
            self.lay(blur(np.roll(p[..., 3] / 255, 4 * F, 0), 5 * F) * shade, INK * 0.35)
        self.lay(p[..., 3] / 255, p[..., :3])

    def done(self, name=None):
        p = np.dstack([np.clip(self.c, 0, 255), self.a * 255])
        out = np.asarray(Image.fromarray(np.uint8(p)).convert("RGBa").resize((self.w, self.h), Image.LANCZOS).convert("RGBA")).astype(float)
        if name:
            save(out, name)
        return out


def pick(name, crop=None):
    p = HOME / f"{name}.png"
    im = Image.open(p if p.exists() else ART / f"{name}.png").convert("RGBA")
    return im.crop(crop) if crop else im


def ruby():
    """the round ruby in its gold seat, as on the home's chest"""
    im = Image.open(ART / "ch_lid.png").convert("RGBA").crop((49, 76, 99, 126))
    a = np.asarray(im.resize((200, 200), Image.LANCZOS)).astype(float)
    y, x = np.mgrid[0:200, 0:200]
    a[..., 3] = 255 * on(92 - np.hypot(x - 99.5, y - 99.5))
    return Image.fromarray(np.uint8(a))


def curve(points):
    from scipy.interpolate import PchipInterpolator
    x, y = zip(*points)
    return PchipInterpolator(x, y)


# ---- the console ----
def desk():
    s = Sheet(2000, 797)
    side = np.abs(s.x - 1000)
    top = curve([(0, 40), (124, 47), (220, 68), (306, 108), (388, 152), (473, 180), (565, 199), (656, 210), (740, 216), (1010, 219)])
    mid = top(np.minimum(side, 1009))
    slope = top.derivative()(np.minimum(side, 1009))
    off = (s.y - mid) / np.sqrt(1 + slope ** 2)  # from the lamps' line, px, down
    # the board: violet glass, lit from the top
    v = 0.6 - 0.3 * smooth(s.y, 180, 797) + 0.08 * np.cos(side / 1000 * np.pi) - 0.3 * np.exp(-np.maximum(off - 28, 0) / 14)
    s.lay((off + 28) * F, ramp(on(v), DEEP))
    # the sockets of the numbers
    for flip in (0, 1):
        for y0, y1, x0, x1 in ((262, 492, 30, 720), (522, 748, 30, 720)):
            if flip and y0 > 500:
                continue  # its two buttons have rims of their own
            d = s.box(x0, y0, x1, y1, 78)
            d = d if not flip else d[:, ::-1]
            d = s.rounded(np.minimum(d, -s.disc(1000, 406, 350)), 40)
            s.shadow(d, 9, 0.75, 7)
            s.gold(d, 19)
            s.glass(d - 19, CHIP, 1, 24, (y0, y1))
    # the rail: one thick bar of gold with the lamps in it
    s.shadow(28 - np.abs(off - 3), 9, 0.6, 9)
    s.gold(29 - np.abs(off), 58, glare=0.1)
    # the great ruby's seat: the sun of the home's wheel
    s.shadow(s.disc(1000, 406, 330), 14, 0.8, 8)
    s.lay(s.disc(1000, 406, 300) * F, np.array([8, 4, 40.0]))
    s.put("hb_sun", 1000, 406, w=704, shade=0.6)
    for lx, ly in home.LAMPS_DESK:
        for u in (lx, 2000 - lx):
            s.lamp(u, ly, 23)
    s.put("rb_star", 1000, 60, w=112, shade=0.7)
    for u in (104, 1896):
        s.put(ruby(), u, 214, w=88, shade=0.6)
    s.done("rl_base")


def ring():
    """round the great ruby: the rim of the home's wheel, lamps and rubies by turns; it turns, so it is lit from nowhere"""
    s = Sheet(580, 580)
    d = np.minimum(s.disc(290, 290, 289), np.hypot(s.x - 290, s.y - 290) - 233)
    s.gold(s.disc(290, 290, 289), 56, glare=0)
    s.a *= on((d + 0.5) * F)
    seat = ruby()
    for i in range(24):
        t = i * np.pi / 12
        cx, cy = 290 + 262 * np.sin(t), 290 - 262 * np.cos(t)
        if i % 2:
            s.put(seat, cx, cy, w=36)
        else:
            s.lamp(cx, cy, 17)
    s.done("rl_ring")


def keys():
    """the small buttons of the console: thick gold, bright candy glass"""
    for name, stops, rim in (("rl_btn_minus", DEEP, 19), ("rl_btn_fast", SKY, 19), ("rl_btn_auto", SKY, 19)):
        old = pick(name)
        s = Sheet(old.width, old.height)
        a = np.asarray(old.getchannel("A").resize((old.width * F, old.height * F), Image.LANCZOS)) / 255.0
        m = blur(a, 2) > 0.5
        d = np.where(m, edt(np.pad(m, 1))[1:-1, 1:-1], -edt(~m)) / F
        s.gold(d, rim, glare=0.08)
        q, u = d - rim, s.y / old.height
        v = 0.5 - 0.12 * np.exp(-(((u - 0.45) / 0.2) ** 2)) + 0.24 * smooth(u, 0.55, 0.9) - 0.34 * np.exp(-np.maximum(q, 0) / 4) + 0.34 * np.exp(-(((q - 10) / 4.0) ** 2)) * smooth(0.5 - u, 0.05, 0.25)
        s.lay((q + 0.5) * F, ramp(on(v), stops))
        s.done(name)


def fitted(name, src, w, h, high, dy=0, crop=None):
    s = Sheet(w, h)
    s.put(pick(src, crop), w / 2, h / 2 + dy, h=high, shade=0.35)
    s.done(name)


def jewels():
    """what the home has, taken as it is: its ruby, star, ticket and green button"""
    s = Sheet(450, 450)
    s.put("hb_ruby", 225, 225, w=446, h=446)
    s.done("rl_gem")
    fitted("rl_star", "rb_star", 232, 232, 206)
    im = pick("ic_ticket")
    a = np.asarray(im).astype(float)
    a[..., 3] = np.where(a[..., 3] > 200, a[..., 3], a[..., 3] * 0.0)
    im = Image.fromarray(np.uint8(a))
    im = im.crop(im.getbbox())
    s = Sheet(124, 112)
    s.put(im, 62, 55, w=121, shade=0.3)
    s.done("rl_ticket")
    s = Sheet(186, 186)
    s.put("rd_green", 93, 93, w=184, h=184)
    s.done("rl_btn_plus")
    # the place of a digit on the arch: a shade in the glass, no tile
    s = Sheet(96, 108)
    d = s.box(4, 4, 92, 104, 16)
    s.lay(on(d / 14) * 0.02, np.array([6, 0, 40.0]))
    s.done("rl_cell")


def sky():
    """over the arch the big top itself: its cream and navy cloth, gathered over the middle; the picture is the left half"""
    for name, lit in (("rl_sky", 0.0), ("rl_sky_lit", 1.0)):
        old = home_was(name)
        s = Sheet(old.width, old.height)
        y = s.y / 768 * 585 + (0 if not lit else SKY_LIT)
        x = s.x / 768 * 585
        t = np.degrees(np.arctan2(585 - x, y + 330)) / 9.0
        t = t + 0.02 * np.sin(y / 60)
        cell, p = np.floor(t), t % 1 - 0.5
        round_ = 0.5 + 0.5 * np.cos(p * 2 * np.pi)
        cream = ramp(on(0.24 + 0.62 * round_), [(0, "#7a4a1e"), (0.35, "#d6a05c"), (0.72, "#f8dba8"), (1, "#fff4d8")])
        navy = ramp(on(0.18 + 0.44 * round_ + 0.16 * round_ ** 9), [(0, "#02041a"), (0.4, "#0b1a50"), (0.75, "#1c3a92"), (1, "#5c86e8")])
        c = np.where((cell % 2 == 0)[..., None], cream, navy)
        # it goes up into the dark, and the light of the lamps lies on it low
        k = (0.92 if not lit else 1.0) * (0.6 + 0.4 * smooth(y, 60, 380))
        s.lay(np.ones(s.a.shape), c * k[..., None] + np.array([6, 4, 30.0]) * (1 - k)[..., None])
        out = s.done()
        out[..., 3] = np.asarray(old)[..., 3]
        save(out, name)


def plate():
    s = Sheet(302, 146)
    d = s.box(3, 2, 299, 142, 50)
    s.gold(d, 17)
    s.glass(d - 17, NIGHT, 0.4, 14)
    s.done("rl_plate")


# ---- the arch ----
def word(text, high, gap=0.05):
    """the home's gold letters: thick, a dark violet edge"""
    import io
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont
    f = instantiateVariableFont(TTFont(next((HERE / "src/assets/fonts").rglob("unbounded-latin-wght*.woff2"))), {"wght": 900})
    f.flavor = None
    b = io.BytesIO()
    f.save(b)
    font = ImageFont.truetype(io.BytesIO(b.getvalue()), 400)
    n = high * F * 2
    boxes = [font.getbbox(c) for c in text]
    k = n / (boxes[0][3] - boxes[0][1])
    wide = sum(q[2] - q[0] for q in boxes) + 400 * gap * (len(text) - 1)
    im = Image.new("L", (round(wide + 160), round(n / k + 160)))
    x = 80
    for c, q in zip(text, boxes):
        ImageDraw.Draw(im).text((x - q[0], 80 - q[1]), c, font=font, fill=255)
        x += q[2] - q[0] + 400 * gap
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    im = gloss(np.asarray(im) / 255.0, n * 0.058, n * 0.07, n * 0.055, n * 0.02, n * 0.004)
    return im.crop(im.getchannel("A").point(lambda q: 255 * (q > 6)).getbbox())


HERE = pathlib.Path(__file__).resolve().parent.parent


def band(s, part=1.0):
    """the arch: one thick bar of gold with its lamps, what was over it cut away"""
    side = np.abs(s.x - 585)
    line = curve([(-60, 88), (0, 88), (120, 92), (217, 112), (289.5, 131), (377, 153), (460, 177), (537, 209), (600, 246)])
    mid = line(np.minimum(side, 599)) + 19
    slope = line.derivative()(np.minimum(side, 599))
    off = (s.y - mid) / np.sqrt(1 + slope ** 2)
    s.a *= np.maximum(on((off + 30) * F), 1 - part)
    s.shadow(np.where(np.broadcast_to(part, off.shape) > 0.5, 32 - np.abs(off - 5), -9), 7, 0.6, 7)
    s.gold(np.where(np.broadcast_to(part, off.shape) > 0.5, 32 - np.abs(off), -9), 64, glare=0.1)
    for lx, ly in ((48.5, 227), (125, 193), (208, 170), (295.5, 151)):
        if not np.isscalar(part) and lx > 100:
            continue  # under the sign
        for u in (lx, 1170 - lx):
            s.lamp(u, ly, 22)


def swag(s):
    """on each side under the bar: a swag of violet cloth with a gold fringe"""
    x = np.minimum(s.x, 1170 - s.x)
    low = 272 - 30 * ((x - 118) / 125) ** 2  # the cloth's lower edge
    span = np.minimum(x + 20, 262 - x)
    t = low - s.y
    s.lay(np.minimum(t, span) * F, ramp(on(0.34 + 0.2 * np.cos(t / 5.2 + 0.5) * np.exp(-np.maximum(t, 0) / 70) - 0.22 * smooth(t, 34, 90)), DEEP))
    q = (x / 9.2) % 1 - 0.5
    end = 31 + 3.5 * np.sqrt(np.maximum(1 - (2 * q) ** 2, 0))
    s.shadow(np.minimum(np.minimum(-t + 1, end + t), span), 4, 0.6, 4)
    v = 0.3 + 0.52 * np.cos(q * np.pi) ** 1.5 - 0.22 * smooth(-t, 14, 34) - 0.35 * np.exp(-np.maximum(-t - 4, 0) / 4)
    s.lay(np.minimum(np.minimum(-t + 1, end + t), span) * F * 0.8, ramp(on(v), BRIGHT))
    s.gold(np.where(span > 0, 4 - np.abs(t), -9), 8, glare=0)


def arch():
    a = np.asarray(Image.open(HOME / "rl_top.png")).astype(float)
    s = Sheet(1170, 352)
    s.put(Image.fromarray(np.uint8(a)), 585, 176, w=1170)
    # under the bar and over the reels: the dark, then the swags
    side = np.abs(s.x - 585)
    s.a *= 0
    s.lay(smooth(s.y, 100 + 190 * smooth(side, 250, 640), 130 + 190 * smooth(side, 250, 640)) * smooth(s.y, 350, 318), np.array([12, 5, 50.0]))
    swag(s)
    band(s)
    # the counter
    d = s.box(204, 196, 966, 340, 72)
    s.shadow(d, 8, 0.7, 5)
    s.gold(d, 19)
    s.glass(d - 19, CHIP, 1, 22)
    # the board of the word
    d = s.box(366, 74, 804, 210, 44)
    s.shadow(d, 8, 0.75, 6)
    s.gold(d, 18)
    s.glass(d - 18, [(0, "#3c0014"), (0.3, "#8a0830"), (0.6, "#c8143f"), (0.85, "#ff4d78"), (1, "#ffc0d0")], 0.9, 18)
    s.put(word("WIN", 66), 585, 150, h=88)
    # the home's diamond with its two scrolls, off the lid of its chest
    s.put(diamond(), 585, 56, h=112, shade=0.6)
    s.done("rl_top")


def diamond():
    """the ruby diamond with a scroll on each side, cut out of the lid of the home's chest"""
    im = Image.open(ART / "ch_lid.png").convert("RGBA")
    a = np.asarray(im).astype(float)
    r, g, b = home.rgb(a)
    y, x = grid(a)
    gold = (g > b * 1.25) & (r > 90)
    stone = home.polygon(a.shape[:2], [(208, 56), (262, 113), (208, 178), (154, 113)], 0) > 0.5
    m = ((gold & (y > 88) & (y < 153) & (np.abs(x - 208) < 100)) | stone)
    parts, _ = home.label(home.binary_closing(m, iterations=1))
    m = parts == parts[113, 208]
    m |= home.binary_closing(np.pad(m, 8), iterations=5)[8:-8, 8:-8] & (r < g * 2.6 + 30) & (y < 153)
    # small dark places in a scroll are its own; the red between the scrolls is the lid's
    holes, n = home.label(home.binary_fill_holes(m) & ~m)
    for i in range(1, n + 1):
        if (holes == i).sum() < 260 and (r[holes == i] / np.maximum(g[holes == i], 1)).mean() < 3.2:
            m |= holes == i
    # no hairs and no corners on its outline; it is even on both sides, and the lid's red does not look out from under its edge
    from scipy.ndimage import binary_opening, distance_transform_edt
    m = binary_opening(m, structure=home.disc(5))
    m = m | np.roll(m[:, ::-1], 1, 1)
    core = (edt(m) > 2.5) & (gold | (edt(stone) > 9))
    near = distance_transform_edt(~core, return_distances=False, return_indices=True)
    rim = (edt(m) < 5) | ~m
    a[rim, :3] = a[near[0], near[1], :3][rim]
    n = 4
    big = np.asarray(Image.fromarray(np.uint8(np.clip(a[..., :3], 0, 255))).resize((im.width * n, im.height * n), Image.LANCZOS)).astype(float)
    edge = np.asarray(Image.fromarray(np.uint8(255 * blur(m * 1.0, 1.5))).resize((im.width * n, im.height * n), Image.BICUBIC)).astype(float) / 255
    out = np.dstack([big, 255 * on((blur(edge, 3) - 0.5) * 9 + 0.5)])
    return Image.fromarray(np.uint8(out)).crop((104 * n, 52 * n, 312 * n, 182 * n))


# ---- the drums ----
def drums():
    """a drum is one smooth band of night violet, a soft light in the middle of a cell; between two drums one round gold bar"""
    for name, k in (("rl_dr_i", 1.0), ("rl_dr_r", 1.18)):
        s = Sheet(584, 800)
        u = (s.x - 292) / 292
        # one smooth glossy band: dark to its sides, a soft light down its middle, a thin one on its left
        v = 0.3 + 0.5 * np.exp(-((u / 0.58) ** 2)) + 0.07 * np.exp(-(((u + 0.72) / 0.045) ** 2))
        v = v + 0.12 * np.exp(-((np.hypot(u, (s.y - 400) / 400) / 0.6) ** 2))
        if name == "rl_dr_r":
            v = v + 0.09 * np.clip(np.cos(np.arctan2(s.y - 400, (s.x - 292) * 1.35) * 18) * 4, -1, 1) * on(np.hypot(u, (s.y - 400) / 400) * 1.6)
        v = v * (1 - 0.55 * smooth(np.abs(u), 0.66, 0.97))
        s.lay(np.ones(s.a.shape), ramp(on(v * k), VELVET))
        t = np.minimum(s.x, 584 - s.x) / 21  # half a bar on each side
        c = ramp(on(0.26 + 0.5 * np.sqrt(on(1 - t * t)) + 0.3 * np.exp(-(((t - 0.3) / 0.16) ** 2)) * (s.x > 292) - 0.1 * (s.x < 292) * t), BRIGHT)
        s.lay(np.exp(-(np.maximum(t - 1, 0) * 21 / 10) ** 2) * 0.75, np.array([2, 2, 22.0]))
        s.lay((1 - t) * 21 * F, c)
        out = s.done(name)
        if name == "rl_dr_i":
            strip = np.repeat(out.mean(0, keepdims=True) * 0.95, 32, 0)
            strip[..., 3] = 255
            im = np.asarray(Image.fromarray(np.uint8(strip)).resize((292, 32), Image.LANCZOS)).astype(float)
            save(im, "rl_paper_i")


def bars():
    """a drum is one band from top to foot: no bar between two rows, no crest under a symbol. The pictures stay, with nothing in them but their corners"""
    for name in ("rl_row_i", "rl_crest"):
        a = np.zeros((*np.asarray(was(name)).shape[:2], 4))
        a[0, 0] = a[-1, -1] = (20, 10, 90, 3)
        save(a, name)


# ---- frames ----
def framed(name, w, h, box, bar, lamp, r):
    """the frame of the home's cards: thick smooth gold, a lamp in each corner, a violet line inside"""
    s = Sheet(w, h)
    x0, y0, x1, y1 = box
    d = s.box(x0, y0, x1, y1, r)
    s.shadow(np.where(d < bar + 6, d, -9), 7, 0.55, 5)
    s.lay(np.minimum(d - bar + 2, bar + 13 - d) * F, ramp(0.5 + 0.2 * (s.y - y0) / (y1 - y0), DEEP))
    s.gold(np.where(d < bar + 1, d, -9), bar)
    for cx in (x0 + bar * 0.62, x1 - bar * 0.62):
        for cy in (y0 + bar * 0.62, y1 - bar * 0.62):
            s.lamp(cx, cy, lamp)
    s.done(name)


def frames():
    framed("rl_w_frame", 818, 1049, (14, 40, 804, 1012), 78, 46, 96)
    framed("rl_sc_card", 760, 610, (8, 32, 751, 582), 60, 38, 76)
    # the frame of a wait: its head, its foot, a side
    for name, h, y0, y1, bar, end in (("rl_tn_top", 113, 14, 400, 54, 200), ("rl_tn_low", 129, -300, 118, 54, 0)):
        s = Sheet(508, h)
        d = s.box(9, y0, 499, y1, 58)
        s.gold(np.where(d < bar + 1, d, -9), bar, glare=0.08)
        cy = y0 + 32 if y0 > 0 else y1 - 32
        for u in (41, 467):
            s.lamp(u, cy, 23)
        s.put("rb_star", 254, cy + (-2 if y0 > 0 else 0), w=66, shade=0.6)
        s.done(name)
    s = Sheet(70, 521)
    # its light is the same all the way: pieces of it stand one on another
    d = np.minimum(s.x - 9, 63 - s.x)
    d = s.x - 9
    t = on(d / 54)
    v = 0.55 + 0.32 * np.exp(-(((t - 0.24) / 0.1) ** 2)) + 0.16 * np.exp(-(((t - 0.84) / 0.07) ** 2)) - 0.2 * np.exp(-(((t - 0.62) / 0.16) ** 2)) - 0.5 * np.exp(-t / 0.05) - 0.45 * np.exp(-(1 - t) / 0.045)
    s.lay(np.minimum(d, 54 - d) * F, ramp(on(v), BRIGHT))
    s.done("rl_tn_side")


# ---- the discount ----
def button(name, stops, w, h):
    """the home's button: thick gold with burnt lights, candy glass"""
    s = Sheet(w, h)
    d = s.box(3, 3, w - 3, h - 8, (h - 11) / 2)
    s.shadow(d, 3, 0.7, 4)
    s.gold(d, 32, glare=0.22)
    q = d - 32
    m = q > 0
    u = (s.y - 35) / (h - 78)
    x = (s.x - w / 2) / (w / 2 - 35)
    # the darkest behind the middle of the letters, bright at the foot and at the two ends
    v = 0.44 - 0.1 * np.exp(-(((u - 0.42) / 0.3) ** 2)) * np.exp(-((x / 0.8) ** 6)) + 0.26 * smooth(u, 0.62, 1) - 0.36 * np.exp(-np.maximum(q, 0) / 5)
    v = v + 0.3 * np.exp(-(((q - 15) / 5.5) ** 2)) * smooth(0.5 - u, 0, 0.3) * np.exp(-((x / 0.93) ** 14))
    ends = np.exp(-(((q - 20) / 8.0) ** 2))
    v = v + ends * (0.6 * np.exp(-(((x + 0.93) / 0.045) ** 2 + ((u - 0.27) / 0.16) ** 2)) + 0.4 * np.exp(-(((x - 0.93) / 0.04) ** 2 + ((u - 0.76) / 0.12) ** 2)))
    s.lay(np.where(m, (q + 0.5) * F, 0), ramp(on(v), stops))
    s.done(name)


def buttons():
    button("rl_sc_btn", GREEN, 1484, 302)
    button("rl_sc_btns", BLUE, 1060, 302)
    button("rl_sc_btnd", DEEP, 1060, 302)


def chest():
    """the home's own chest"""
    s = Sheet(695, 305)
    s.put("ch_lid", 347.5, 152, w=690, h=304)
    s.done("rl_sc_lid")
    s = Sheet(661, 369)
    s.put("ch_box", 330, 184.5, w=650, h=366)
    s.done("rl_sc_box")
    # the lock: a gold medal with the home's star
    s = Sheet(400, 395)
    d = s.disc(200, 197, 194)
    s.gold(d, 58, glare=0.05)
    s.glass(d - 58, [(0, "#3c0014"), (0.3, "#9a0830"), (0.6, "#e01d4c"), (0.85, "#ff6a8c"), (1, "#ffd0dc")], 1, 26)
    for i in range(8):
        t = i * np.pi / 4 + np.pi / 8
        s.lamp(200 + 165 * np.sin(t), 197 - 165 * np.cos(t), 18)
    s.put("rb_star", 200, 194, w=196, shade=0.7)
    s.done("rl_sc_lock")
    # the lid from inside: the satin as it was, a thick gold edge
    old = np.asarray(home_was("rl_sc_open")).astype(float)
    s = Sheet(664, 444)
    d = s.box(5, 34, 659, 420, 118)
    s.put(Image.fromarray(np.uint8(old)), 332, 222, w=664)
    s.a *= on((d - 20) * F)
    s.gold(d, 42)
    s.lay(np.exp(-np.maximum(d - 42, 0) / 9) * (d > 42) * 0.6, np.array([60, 0, 26.0]))
    s.done("rl_sc_open")


def home_was(name):
    """a picture as make-home.py made it, before this script came over it"""
    import io
    import subprocess
    return Image.open(io.BytesIO(subprocess.run(["git", "show", f"34a5e133:./{name}.png"], cwd=HOME, check=True, capture_output=True).stdout)).convert("RGBA")


def around(s, cx, cy, rx, ry):
    """how far a point lies out of an ellipse, px"""
    from scipy.spatial import cKDTree
    q = np.linspace(0, 2 * np.pi, 4000)
    d, _ = cKDTree(np.stack([cx + rx * np.cos(q), cy + ry * np.sin(q)], -1)).query(np.stack([s.x, s.y], -1).reshape(-1, 2), workers=2)
    return d.reshape(s.x.shape) * np.where(np.hypot((s.x - cx) / rx, (s.y - cy) / ry) > 1, 1, -1)


def podium():
    s = Sheet(1354, 547)
    dx = s.x - 677

    def arc(y0, ry, rx):
        return y0 + ry * np.sqrt(np.maximum(1 - (dx / rx) ** 2, 0))
    side = 612 - np.abs(dx)
    low, high = arc(418, 90, 640), arc(118, 78, 655)
    # its foot: a ring all the way round, the drum stands in it
    foot = 31 - np.abs(around(s, 677, 418, 640, 92))
    s.gold(foot, 62, glare=0.12)
    # the drum in hanging silk, darker to its sides
    pleat = 0.5 + 0.5 * np.cos(np.arcsin(np.clip(dx / 650, -1, 1)) * 34)
    v = (0.24 + 0.34 * pleat ** 1.4) * (1 - 0.45 * smooth(np.abs(dx), 380, 640)) - 0.22 * np.exp(-np.maximum(s.y - high - 26, 0) / 26)
    s.lay(np.minimum(side, np.minimum(s.y - high, low - 26 - s.y)) * F, ramp(on(v), DEEP))
    # the top: a bar of lamps round it, violet glass in a gold line
    e = 30 - np.abs(around(s, 677, 112, 640, 84))
    s.shadow(np.where(s.y > high, e, -9), 8, 0.7, 9)
    s.gold(e, 62, glare=0.12)
    q = np.hypot(dx / 648, (s.y - 88) / 84)
    k = (1 - q) * np.maximum(q, 0.2) / np.maximum(np.hypot(dx / 648 ** 2, (s.y - 88) / 84 ** 2), 1e-5)
    s.gold(k, 15, glare=0.1)
    k = k - 14
    v = 0.5 + 0.24 * smooth(s.y, 20, 170) * np.exp(-((dx / 420) ** 2)) - 0.3 * np.exp(-np.maximum(k, 0) / 7) + 0.3 * np.exp(-(((dx + 400) / 90) ** 2 + ((s.y - 48) / 7) ** 2))
    s.lay(k * F, ramp(on(v), DEEP))
    for lx, ly in ((25, 121), (54, 141), (120, 158), (207, 172), (305, 183), (420, 190), (934, 189), (1048, 181), (1147, 171), (1233, 157), (1300, 138), (1329, 120)):
        near = on(1 - (abs(lx - 677) / 690) ** 6)
        s.lamp(lx, ly + 2, 13 + 9 * near)
    s.done("rl_sc_podium")
    # the window on it
    s = Sheet(1229, 342)
    d = s.box(150, 8, 1079, 334, 130)
    s.shadow(d, 5, 0.6, 3)
    s.gold(d, 34)
    s.glass(d - 34, CHIP, 1, 28)
    s.done("rl_sl_plaque")


def sign():
    s = Sheet(1511, 580)
    side = np.abs(s.x - 755.5)
    line = curve([(0, 160), (100, 163), (196, 173), (290, 184), (400, 189), (486, 191), (557, 203), (626, 228), (697, 276), (735, 318), (760, 350)])
    mid, slope = line(np.minimum(side, 759)), line.derivative()(np.minimum(side, 759))
    off = (s.y - mid) / np.sqrt(1 + slope ** 2)
    # the valance, its hem in scallops with one round gold cord
    n = 11
    w = 1330 / n
    p = ((s.x - 90) / w) % 1 - 0.5
    hem = 452 - 96 * (side / 665) ** 2 + 26 * np.sqrt(np.maximum(1 - (p * 2) ** 2, 0))
    m = np.minimum(np.minimum(hem - s.y, off), 665 - side)
    pleat = 0.5 + 0.5 * np.cos(p * 2 * np.pi)
    v = 0.2 + 0.26 * pleat - 0.24 * np.exp(-np.maximum(off - 30, 0) / 24) + 0.08 * smooth(s.y, 260, 440)
    s.shadow(m, 8, 0.5, 6)
    s.lay(m * F, ramp(on(v), DEEP))
    s.gold(np.where(off > 10, np.where(m < 19, m, -9), -9), 18, glare=0.06)
    for x in (200, 1311):
        s.put(tassel(), x, 446, h=198, shade=0.4)
    ends = 738 - side
    bar = np.minimum(np.minimum(35 - np.abs(off), ends), 330 - s.y)
    s.shadow(bar, 9, 0.7, 8)
    s.gold(bar, 70, glare=0.1)
    for lx, ly in ((59, 276), (129, 226), (198, 201), (269, 189), (467, 186), (560, 172), (954, 173), (1046, 186), (1239, 189), (1313, 201), (1387, 229), (1453, 276)):
        s.lamp(lx, ly, 21)
    for u in (360, 1151):
        s.put(ruby(), u, 186, w=96, shade=0.6)
    for u in (36, 1475):
        s.put(ruby(), u, 332, w=74, shade=0.5)
    s.put(diamond(), 755, 122, h=230, shade=0.7)
    s.done("rl_sc_sign")


def tassel():
    """a gold tassel: a knob it hangs on, its head, a band and the threads"""
    s = Sheet(100, 190)
    q = (s.x - 50) / (24 + 12 * smooth(s.y, 88, 176))
    foot = 178 - 8 * q ** 2 + 2.5 * np.cos(q * np.pi * 5)
    d = np.minimum(np.minimum((1 - np.abs(q)) * 30, s.y - 84), foot - s.y)
    s.shadow(d, 4, 0.5, 3)
    v = 0.4 + 0.34 * np.cos(q * np.pi * 5) - 0.24 * q ** 2 - 0.4 * np.exp(-np.maximum(s.y - 90, 0) / 7) - 0.12 * smooth(s.y, 140, 178)
    s.lay(d * F, ramp(on(v), BRIGHT))
    head = np.minimum(26 - np.hypot(s.x - 50, (s.y - 66) * 0.95), 90 - s.y)
    s.shadow(head, 3, 0.4, 2)
    s.lay(head * F, ramp(on(0.42 + 0.55 * np.exp(-(((s.x - 42) / 9) ** 2 + ((s.y - 58) / 11) ** 2)) - 0.34 * np.exp(-np.maximum(head, 0) / 4)), BRIGHT))
    s.gold(s.box(24, 80, 76, 94, 7), 14, glare=0)
    s.gold(s.disc(50, 24, 18), 18, glare=0)
    return Image.fromarray(np.uint8(np.dstack([np.clip(s.c, 0, 255), s.a * 255])))


def side_arch():
    """the arch's shoulders beside the sign"""
    s = Sheet(1170, 352)
    swag(s)
    band(s, (np.abs(s.x - 585) > 345) * 1.0)
    s.a = np.where(np.abs(s.x - 585) < 345, 0, s.a)
    s.done("rl_sc_arch")


def blade():
    old = home_was("rl_sl_blade")
    a = np.asarray(old.getchannel("A").resize((264 * F, 840 * F), Image.LANCZOS)).astype(float) / 255
    s = Sheet(264, 840)
    m = blur(a * (s.y > 62), 1.5) > 0.5
    d = np.where(m, edt(m), -edt(~m)) / F
    leaf, stick = s.y < 456, s.y >= 456
    s.shadow(d, 4, 0.5, 2)
    s.lay(np.where(stick, d * F, 0), ramp(on(0.3 + 0.55 * np.exp(-((((s.x - 132) + 5) / 9) ** 2))), BRIGHT))
    q = np.where(leaf, np.minimum(d, 456 - s.y), -9)
    s.gold(q, 17, glare=0.08)
    k = q - 17
    v = 0.36 + 0.24 * np.exp(-(((s.x - 112) / 20) ** 2)) + 0.12 * smooth(s.y, 450, 120) - 0.26 * np.exp(-np.maximum(k, 0) / 7)
    s.lay(k * F, ramp(on(v), DEEP))
    s.put("rb_star", 132, 176, w=100, shade=0.6)
    s.put(ruby(), 132, 56, w=88, shade=0.5)
    s.done("rl_sl_blade")


def swift(name):
    """a picture of a reel that runs: smeared gold over violet came out brown, so its colours are lighter and cleaner"""
    a = np.asarray(pick(name)).astype(float)
    c = a[..., :3]
    grey = c.mean(-1, keepdims=True)
    a[..., :3] = 255 * np.clip((grey + (c - grey) * 1.22) / 255, 0, 1) ** 0.78
    a[..., 3] = 255 * on(a[..., 3] / 255) ** 0.85
    save(a, name)


def tag():
    """the discount among the prizes: a small fan of the same blades, a big % on it"""
    s = Sheet(490, 330)
    leaf = pick("rl_sl_blade").crop((0, 0, 264, 470))
    for i in (-4, 4, -3, 3, -2, 2, -1, 1, 0):
        q = np.radians(i * 18.5)
        s.put(leaf, 245 + 158 * np.sin(q), 238 - 158 * np.cos(q), w=90, turn=-i * 18.5, shade=0.5)
    s.put(word("%", 120), 245, 232, h=176, shade=0.7)
    s.done("rl_tag")


# ---- letters and numbers: smooth thick gold in one clean violet edge, as on the home's signs ----
FACE = [(0, "#fff3a0"), (0.2, "#ffe352"), (0.45, "#ffc81e"), (0.62, "#ffac12"), (0.82, "#ff9f10"), (1, "#ffbe34")]


def gloss(m, enamel, depth, bevel, rim, fat=0.0):
    """a letter's mask into a picture as big as make-letters.py's `gild` gives: `enamel` + `rim`: how far the violet goes round it, `depth`: how far down"""
    m = np.pad(np.asarray(m, float), int(enamel + rim + depth + 24))
    h, w = m.shape
    full = m > 0.5
    sd = blur(np.where(full, edt(full), -edt(~full)), 1.6)
    rows = np.where(full.any(1))[0]
    tall = rows[-1] - rows[0]
    fat = fat or 0.012 * min(tall, 330 * enamel / 9)
    sd = sd + fat
    y = on((np.arange(h)[:, None] - rows[0]) / max(tall, 1)) * np.ones((1, w))
    b = bevel * 0.8
    gy, gx = np.gradient(blur(np.sqrt(on(1 - (1 - np.clip(sd / b, 0, 1)) ** 2)) * b, b * 0.16))
    up = np.clip(gy * 0.95 + gx * 0.35, -1, 1)
    c = ramp(y, FACE)
    c = c + np.maximum(up, 0)[..., None] * (np.array([255, 253, 226.0]) - c) * 0.85
    c = c + np.maximum(-up, 0)[..., None] * (np.array([190, 82, 0.0]) - c) * 0.75
    share = 1 if rim else 0.8  # a word stands alone and is as big as it was, letters of a line leave air between them
    whole = sd + (enamel + rim) * share
    low = np.max([np.roll(whole, i, 0) for i in range(0, int(depth * share) + 1, max(1, int(depth / 12)))], 0)
    a = on(low / 2 + 0.5)
    edge = ramp(on(0.9 - 0.75 * y), [(0, "#12063e"), (1, "#3a1c96")]) * (0.62 + 0.38 * on(whole / 2 + 0.5))[..., None]
    k = on(sd / 2 + 0.5)[..., None]
    soft = blur(np.roll(a, int(depth * 0.35), 0), max(3, depth * 0.35)) * 0.45
    out = np.dstack([edge * (1 - k) + c * k, 255 * np.maximum(a, soft)])
    out[..., :3] = np.where((a > 0.02)[..., None], out[..., :3], np.array([10, 4, 40.0]))
    return Image.fromarray(np.uint8(np.clip(out, 0, 255)))


def digits():
    """the numbers that are pictures: each new one in the place and size of the old one's gold"""
    m = home.gilder()
    fine = 6

    def face_box(a):
        r, g, b = home.rgb(a)
        k = (r > 150) & (g > 90) & (r > b * 1.3) & (a[..., 3] > 200)
        ys, xs = np.where(k.any(1))[0], np.where(k.any(0))[0]
        return xs[0], ys[0], xs[-1] + 1, ys[-1] + 1

    def cell(old, ch, out, x_at=0):
        x0, y0, x1, y1 = face_box(old)
        h, w = old.shape[:2]
        g = m.letter(ch, 700)
        rows = np.where(g.max(1) > 0.5)[0]
        g = g[rows[0]:rows[-1] + 1]
        g = np.asarray(Image.fromarray(np.uint8(g * 255)).resize(((x1 - x0) * fine, (y1 - y0) * fine), Image.LANCZOS)) / 255.0
        k = tall / 300 * fine * 1.1
        im = gloss(g, 9 * k, 14 * k, 11 * k, 4 * k, 1.5 * k)
        pad = int(9 * k + 4 * k + 14 * k + 24)
        page = Image.new("RGBA", (w * fine, h * fine))
        page.paste(im, (x0 * fine - pad, y0 * fine - pad))
        out[:, x_at:x_at + w] = home.shrunk(page, w, h)

    signs = {"minus": "−", "pct": "%", "plus": "+"}
    names = {f"rl_{s}_d{i}": str(i) for s in ("tag", "bw") for i in range(10)} | {f"rl_tag_{s}": signs[s] for s in ("minus", "pct")} | {f"rl_ct_{s}": signs[s] for s in ("plus", "pct")} | {"rl_sl_x": "×"}
    for name, ch in names.items():
        old = np.asarray(home_was(name)).astype(float)
        out, tall = np.zeros_like(old), 215
        cell(old, ch, out)
        save(out, name)
    for name, row in (("rl_dw", "0123456789−%+×"), ("rl_dl", "0123456789")):
        old = np.asarray(home_was(name)).astype(float)
        out, step, tall = np.zeros_like(old), old.shape[1] // len(row), old.shape[0] * 0.8
        for i, ch in enumerate(row):
            cell(old[:, i * step:(i + 1) * step], ch, out, i * step)
        save(out, name)


def letters():
    """the alphabet and the words that are pictures"""
    base = home.gilder

    def mine():
        m = base()
        # in a line on a light ground copies of each letter lie under it (`edge` in design/parts/reelsAbc.ts): the violet is wide enough to hide their gold
        m.gild = lambda g, enamel, depth, bevel, rim: gloss(g, enamel * (1 if rim else 1.25), depth, bevel, rim)
        return m
    home.gilder = mine
    home.inked = lambda name, *_: save(np.asarray(home_was(name)).astype(float), name)
    home.halos = lambda: None
    home.alphabet()
    home.words()


# ---- the clockwork: it stays a clockwork, smooth ----
def gears():
    big = np.asarray(home_was("rl_wd_gear").resize((560 * F, 560 * F), Image.LANCZOS)).astype(float)
    gem = pick("rl_gem")

    def wheel(s, cx, cy, alpha, seats, jewel):
        m = blur(alpha, 1.2) > 0.5
        d = np.where(m, edt(m), -edt(~m)) / F
        s.gold(d, 22, glare=0.08)
        s.lay((d - 20) * F, ramp(on(0.6 - 0.12 * (s.y - cy) / 200 + 0.1 * np.cos(np.arctan2(s.y - cy, s.x - cx) * 2 + 0.8)), BRIGHT))
        s.shadow(s.disc(cx, cy, 186), 4, 0.35)
        s.gold(s.disc(cx, cy, 184), 25)
        s.glass(s.disc(cx, cy, 160), DEEP, 1, 24)
        for i in range(seats):
            t = 2 * np.pi * i / seats
            s.lamp(cx + 139 * np.sin(t), cy - 139 * np.cos(t), 13)
        s.gold(s.disc(cx, cy, 118), 26)
        s.lay(s.disc(cx, cy, 93) * F, np.array([40, 0, 18.0]))
        s.put(gem, cx, cy, w=jewel)

    s = Sheet(560, 560)
    wheel(s, 280, 280, big[..., 3] / 255, 0, 190)
    s.done("rl_wd_gear")
    old = home_was("rl_ct_gear1")
    s = Sheet(551, 635)
    a = np.asarray(old.resize((551 * F, 635 * F), Image.LANCZOS)).astype(float)[..., 3] / 255
    cx, cy = 551 * 0.5007, 635 * 0.5586
    wheel(s, cx, cy, a * (s.y > 100), 12, 178)
    s.put(old.crop((0, 0, 551, 108)), 275.5, 54, w=551)
    s.done("rl_ct_gear1")
    # the dial and its quarter: violet glass between two gold bars, a lamp for each hour, rubies at the four ends
    s = Sheet(760, 760)
    d = s.disc(380, 380, 376)
    inner = np.hypot(s.x - 380, s.y - 380)
    s.glass(d, DEEP, 1, 60)
    s.a *= on((inner - 270) * F)
    s.gold(d, 30)
    s.gold(np.where(inner < 310, inner - 268, -9), 26)
    x, y = s.x - 380, s.y - 380
    for i in range(24):
        t = i * np.pi / 12
        if i % 6:
            along, across = x * np.sin(t) - y * np.cos(t) - 322, x * np.cos(t) + y * np.sin(t)
            long, wide = (13, 5.5) if i % 2 else (17, 7.5)
            d = wide - np.hypot(np.maximum(np.abs(along) - long + wide, 0), across)
            s.shadow(d, 2, 0.5, 2)
            s.lay(d * F, ramp(on(0.5 + 0.3 * d / wide - 0.16 * across / wide), BRIGHT))
        else:
            s.put(ruby(), 380 + 322 * np.sin(t), 380 - 322 * np.cos(t), w=84, shade=0.5)
    dial = Image.fromarray(np.uint8(np.clip(s.done("rl_wd_dial"), 0, 255)))
    # a quarter of it, big, for «Тапай, заводи»
    q = Sheet(643, 238)
    k = 643 / (2 * 376 * np.sin(np.pi / 4)) * 0.996
    q.put(dial, 321.5, 5 + 376 * k, w=760 * k)
    x, y = q.x - 321.5, 5 + 376 * k - q.y
    q.a *= on((y - np.abs(x)) * F / 1.41) * (y > 0)
    cut = np.where(q.a > 0.02, (y - np.abs(x)) / 1.41, -9)
    q.gold(np.where(cut < 13, cut, -9), 12, glare=0)
    q.a *= on((376 * k - np.hypot(x, y)) * F) * on((np.hypot(x, y) - 268 * k) * F)
    q.done("rl_wd_quarter")
    # the great cog of the works, its dark middle as it was
    old = home_was("rl_wd_cog")
    a = np.asarray(old.resize((584 * F, 584 * F), Image.LANCZOS)).astype(float)
    s = Sheet(584, 584)
    m = blur(a[..., 3] / 255, 1.5) > 0.55
    d = np.where(m, edt(m), -edt(~m)) / F
    s.lay(d * F, ramp(on(0.6 - 0.1 * (s.y - 292) / 292 + 0.1 * np.cos(np.arctan2(s.y - 292, s.x - 292) * 2 + 0.8)), BRIGHT))
    gy, gx = np.gradient(blur(np.minimum(d, 11), 1.5 * F))
    up = np.clip((gy + gx * 0.3) * F, -1, 1)
    s.lay(d * F, ramp(on(0.6 + 0.4 * np.maximum(up, 0) - 0.34 * np.maximum(-up, 0) - 0.4 * np.exp(-np.maximum(d, 0) / 1.2)), BRIGHT))
    s.gold(s.disc(292, 292, 236), 30)
    s.glass(s.disc(292, 292, 207), DEEP, 1, 30)
    s.gold(s.disc(292, 292, 138), 24)
    s.lay(s.disc(292, 292, 115) * F, a[..., :3])
    s.done("rl_wd_cog")
    s = Sheet(255, 255)
    d = s.disc(127.5, 125, 122)
    s.gold(d, 30, glare=0)
    s.lay((d - 29) * F, np.array([40, 0, 18.0]))
    s.put(gem, 127.5, 125, w=184)
    s.done("rl_wd_stone")
    # the pieces a gear comes apart into are cut from these, as tools/make-home.py does
    m = home.script("make-parts.py", [("ramp(np.clip(0.25 + r / R * 0.6 + np.clip((d - 11) / 26, 0, 0.3) - x / R * 0.3, 0, 1), IVORY)", "ramp(np.clip(0.1 + r / R * 0.55 + np.clip((d - 11) / 26, 0, 0.3) - x / R * 0.3, 0, 1), IVORY)")],
                    IVORY=[(0, "#1c0b63"), (0.3, "#371a9e"), (0.7, "#4f2bc4"), (1, "#8f74f5")])
    m.quarter("rl_pt_rim", "rl_wd_gear", m.OUT - 3)
    m.quarter("rl_pt_side", "rl_ct_rim", 96)
    m.quarter("rl_pt_dial", "rl_wd_dial", 0)
    m.ring("rl_pt_band", "rl_wd_gear", 280, 280, m.COLLAR + 2, m.OUT, round(m.COLLAR * m.HUB) - 6, m.OUT, True)
    m.ring("rl_pt_ring1", "rl_ct_gear1", 551 * 0.5007, 635 * 0.5586, 108, 173, round(m.COLLAR * m.HUB) - 6, m.OUT, False)
    # its picture stands by its middle on top: the size it had
    was_ = home_was("rl_pt_dial").size
    im = pick("rl_pt_dial")
    page = Image.new("RGBA", was_)
    page.paste(im, (round((was_[0] - im.width) / 2), 0))
    save(np.asarray(page).astype(float), "rl_pt_dial")
    home.broken()
    m.hub("rl_pt_hub")
    m.crown("rl_pt_crown")
    m.blade("rl_pt_blade")


# ---- the big win, the video, the cloths ----
def unlit(s, cx, cy, r):
    """a lamp that does not burn"""
    d = s.disc(cx, cy, r)
    s.shadow(s.disc(cx, cy, r + 1.5), 2.5, 0.42, 1.5)
    s.gold(d, r * 0.26, shade=0.06, glare=0)
    q = np.hypot(s.x - cx, s.y - cy) / r
    u = (s.y - cy) / r
    s.lay((d - r * 0.22) * F * 0.7, ramp(on(0.3 + 0.35 * smooth(q * (u > 0), 0.2, 0.9) + 0.6 * np.exp(-(((s.x - cx + r * 0.25) / (r * 0.2)) ** 2 + ((u + 0.34) / 0.13) ** 2))), DEEP))


def big():
    s = Sheet(1017, 542)
    d = s.box(10, 87, 1007, 471, 62)
    s.shadow(d, 8, 0.6, 6)
    s.gold(np.where(d < 80, d, -9), 78)
    s.glass(d - 78, CHIP, 1, 30)
    for u in range(9):
        for v in (130, 428):
            unlit(s, 160 + 87 * u, v, 23)
    for u in (53, 965):
        for v in (237, 322):
            unlit(s, u, v, 23)
        for v in (130, 428):
            s.put(ruby(), u, v, w=74, shade=0.5)
    s.put(diamond(), 508, 57, h=108, shade=0.6)
    s.put("rb_star", 508, 496, w=86, shade=0.6)
    s.done("rl_bw_plate")
    s = Sheet(1566, 707)
    d = s.box(26, 292, 1540, 566, 92)
    s.shadow(d, 10, 0.6, 8)
    s.gold(np.where(d < 50, d, -9), 48)
    s.glass(d - 48, [(0, "#3c0014"), (0.3, "#7a0628"), (0.6, "#b81238"), (0.85, "#f0446e"), (1, "#ffc0d0")], 0.9, 26)
    for u in (300, 1266):
        s.put(ruby(), u, 312, w=104, shade=0.6)
    s.put("rb_star", 783, 566, w=128, shade=0.6)
    s.done("rl_bw_board")
    old = home_was("rl_bw_case")
    s = Sheet(1556, 1044)
    d = s.box(62, 214, 1494, 966, 120)
    s.shadow(d, 12, 0.6, 8)
    s.gold(np.where(d < 66, d, -9), 64)
    s.glass(d - 64, NIGHT, 0.7, 40)
    v = np.exp(-(((s.x - 778) / 520) ** 2 + ((s.y - 560) / 250) ** 2))
    s.lay(smooth(d, 66, 190) * v * 0.8, np.array([52, 34, 160.0]))
    for u in (204, 318, 546):
        for v in (-u, u):
            s.lamp(778 + v, 934, 24)
    cloth = np.asarray(old).astype(float)
    y, x = grid(cloth)
    k = 1556 / 1100
    m = home.polygon(cloth.shape[:2], [(u * k, v * k) for u, v in [(0, 90), (245, 90), (250, 127), (324, 130), (324, 160), (292, 186), (262, 206), (228, 223), (200, 225), (178, 240), (150, 300), (126, 345), (130, 400), (146, 470), (163, 512), (163, 546), (128, 560), (108, 590), (88, 630), (80, 660), (60, 676), (0, 676)]], 0.8)
    m = np.maximum(m, m[:, ::-1])
    cloth[..., 3] *= m
    s.put(Image.fromarray(np.uint8(cloth)), 778, 522, w=1556, shade=0.5)
    s.put(diamond(), 778, 905, h=196, shade=0.6)
    for u in (346, 1210):
        s.put(ruby(), u, 934, w=104, shade=0.6)
    for u in (456, 1100):
        s.put(ruby(), u, 236, w=124, shade=0.6)
    s.done("rl_bw_case")
    fitted("rl_bw_crown", "ch_crown", 492, 302, 298)


def video():
    """the home's clapper wherever one is seen"""
    for name in ("rl_fm_video", "rl_sc_video"):
        s = Sheet(640, 711)
        s.put("ic_video", 320, 356, w=630)
        s.done(name)
    Image.open(ART / "ic_video.png").convert("RGBA").save(HOME / "rl_video.png", optimize=True)
    a = np.asarray(home_was("rl_fm_clap_body")).astype(float)
    home.put(a, home.violet(a), ramp(on(home.lum(a) * 1.9 + 0.12), [(0, "#02123c"), (0.18, "#0a2a7a"), (0.4, "#0a6ce0"), (0.62, "#22a6ff"), (0.85, "#a8ecff"), (1, "#ffffff")]))
    save(a, "rl_fm_clap_body")
    s = Sheet(480, 480)
    d = s.disc(240, 240, 237)
    s.gold(d, 34)
    s.glass(d - 34, DEEP, 1, 40)
    s.put("ic_video", 240, 238, w=262, shade=0.6)
    s.done("rl_fm_keep")


def cloths():
    # the great wheel of light behind the last prize: the sun of the home's wheel, in one grey for its tint
    old = pick("rl_sc_wheel")
    s = Sheet(old.width, old.height)
    s.put("hb_sun", old.width / 2, old.height / 2, w=old.width - 6)
    a = s.done()
    a[..., :3] = ramp(on(home.lum(a) * 1.2 - 0.1), [(0, "#141030"), (0.5, "#8c88b8"), (1, "#ffffff")])
    save(a, "rl_sc_wheel")
    # their trim: one round gold cord
    for name, edge in (("rl_velvet", 528), ("rl_bw_cloth", 262)):
        a = np.asarray(home_was(name)).astype(float)
        y, x = grid(a)
        w = a.shape[1]
        solid = a[..., 3].mean(0) > 200
        end = np.flatnonzero(a[..., 3].max(0) > 60).max()
        t = (x - edge) / (end - edge)
        seen = (x >= edge) & (x <= end)
        c = ramp(on(0.3 + 0.5 * np.sqrt(on(1 - (2 * t - 1) ** 2)) + 0.3 * np.exp(-(((t - 0.32) / 0.12) ** 2)) + 0.08 * np.cos(y / a.shape[0] * 2 * np.pi * 3)), BRIGHT)
        home.put(a, seen * 1.0, c)
        a[..., 3] = np.where(seen, 255, a[..., 3])
        home.put(a, np.exp(-(((x - edge + 1) / 5) ** 2)) * (x < edge) * 0.6, INK * 0.5)
        save(a, name)
    # the hall behind the fan: hanging velvet, no wheels
    a = np.asarray(home_was("rl_sc_back")).astype(float)
    h, w = a.shape[:2]
    y, x = grid(a)
    u = (x - w / 2) / (w / 2)
    ph = x / w * 2 * np.pi * 13 + 0.9 * np.sin(x / w * 2 * np.pi * 3 + 1) + 0.25 * np.sin(y / 260 + x / 90)
    f = 0.5 + 0.5 * np.cos(ph)
    v = (0.1 + 0.3 * f ** 1.5 + 0.12 * f ** 9) * (0.55 + 0.75 * np.exp(-((u / 0.55) ** 2 + ((y - 430) / 420) ** 2))) * (1 - 0.55 * smooth(y, 190, 0))
    c = ramp(on(v), [(0, "#030620"), (0.3, "#0a1748"), (0.55, "#17317e"), (0.8, "#2c54b8"), (1, "#6f98f0")])
    home.put(a, smooth(y, 742, 715), c)
    save(a, "rl_sc_back")


def bright(name, k=1.0, read=None):
    """old gold goes into the home's: the same light and shade through a brighter, cleaner ramp"""
    a = np.asarray(read(name) if read else pick(name)).astype(float)
    r, g, b = home.rgb(a)
    gold = on((r - b * 1.35 - 8) / 26) * on((g - b * 1.02) / 14) * on((r * 0.98 - g) / 12) * on((g - r * 0.36) / (r * 0.12 + 1))
    l = home.lum(a)
    home.put(a, gold * k, ramp(on(0.05 + 0.93 * l), BRIGHT))
    save(a, name)


def polish():
    def before(name):
        try:
            return home_was(name)
        except Exception:
            return Image.open(ART / f"{name}.png").convert("RGBA")
    for name in ("rl_wd_key", "rl_wd_shank", "rl_wd_pawl", "rl_wd_plate", "rl_wd_spring", "rl_wd_wheel", "rl_wd_pinion", "rl_wd_screw", "rl_pt_screw", "rl_wd_chip"):
        bright(name, 1.0, before)
        # its violet is the panels', not a pale one
        a = np.asarray(pick(name)).astype(float)
        home.put(a, home.violet(a), ramp(on(home.lum(a) * 1.15 - 0.02), DEEP))
        save(a, name)
    # a symbol, its smear and its parts by one rule, so that they meet
    for name in [f"rl_s_{n}{e}" for n in ("bird", "seven", "fan", "gram", "horse", "key", "rose", "masks") for e in ("", "_b")] + ["rl_tail", "rl_leg_b", "rl_leg_f", "rl_wkey", "rl_body", "rl_gear_g", "rl_gear_c", "rl_wing", "rl_head", "rl_beak_l", "rl_beak_u", "rl_w_horse", "rl_w_pole", "rl_w_masks", "rl_w_merry"]:
        bright(name, 0.7, before)
        if name.startswith("rl_s_") and name.endswith("_b"):
            swift(name)
    seven()


def seven():
    """the seven's edge: smooth thick gold where it had a string of small stones; its smear takes the same colour"""
    old = pick("rl_s_seven")
    n = 3
    a = np.asarray(old.resize((old.width * n, old.height * n), Image.LANCZOS)).astype(float)
    r, g, b = home.rgb(a)
    m = blur(a[..., 3] / 255, 2) > 0.5
    red = blur(on((r - g * 1.75 - 20) / 30), 4) > 0.5
    red = home.binary_fill_holes(home.binary_closing(np.pad(red, 40), structure=home.disc(31))[40:-40, 40:-40])
    parts, _ = home.label(red)
    red = parts == np.bincount(parts.ravel())[1:].argmax() + 1
    red[int(0.889 * red.shape[0]):] = False  # its foot is straight, without the drips of the old stones
    red = blur(red * 1.0, 7) > 0.5
    out, inn = edt(np.pad(m, 1))[1:-1, 1:-1], edt(~red)
    t = out / np.maximum(out + inn, 1)
    gy, _ = np.gradient(blur(out, 2))
    v = 0.56 + 0.12 * np.clip(gy, -1, 1) + 0.4 * np.exp(-(((t - 0.27) / 0.12) ** 2)) * (0.75 + 0.25 * np.clip(gy, -1, 1)) + 0.18 * np.exp(-(((t - 0.8) / 0.08) ** 2)) - 0.16 * np.exp(-(((t - 0.58) / 0.14) ** 2)) - 0.45 * np.exp(-t / 0.06) - 0.4 * np.exp(-(1 - t) / 0.07)
    k = on(inn / 2) * m
    a[..., :3] = a[..., :3] * (1 - k[..., None]) + ramp(on(v), BRIGHT) * k[..., None]
    # crumbs of the old stones under the foot of the glass: they take the red beside them
    from scipy.ndimage import distance_transform_edt
    glass = red & (r > g * 1.9 + 12) & (r > b * 1.25)
    crumb = red & (blur(glass * 1.0, 1.5) < 0.8) & (edt(red) < 26)
    near = distance_transform_edt(~(glass & ~crumb), return_distances=False, return_indices=True)
    a[crumb, :3] = a[near[0], near[1], :3][crumb]
    dark = np.exp(-edt(red) / 9.0) * red * 0.55
    home.put(a, dark, np.array([70, 0, 26.0]))
    a[..., 3] = np.minimum(a[..., 3], 255 * on(blur(m * 1.0, 1.2) * 1.6 - 0.3))
    save(home.shrunk(Image.fromarray(np.uint8(np.clip(a, 0, 255))), old.width, old.height), "rl_s_seven")


PARTS = {"jewels": jewels, "desk": desk, "keys": keys, "sky": sky, "ring": ring, "plate": plate, "arch": arch, "drums": drums, "bars": bars, "frames": frames, "buttons": buttons, "chest": chest, "podium": podium, "sign": sign, "shoulders": side_arch, "blade": blade, "gears": gears, "big": big, "video": video, "cloths": cloths, "polish": polish, "digits": digits, "letters": letters, "tag": tag}
if __name__ == "__main__":
    for part in sys.argv[1:] or PARTS:
        PARTS[part]()
        print(part, flush=True)
