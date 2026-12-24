# The antique pocket watch of «Тапай, заводи» in its parts: python3 tools/make-watch.py [case dial …]   (numpy, Pillow, scipy)
# In the smooth gold of the app (relief.py), sapphire enamel and rubies: the case with its bow, the crown in three turns, the dial with an open middle, twelve burning numerals, the movement
# under it (plate, three meshed gears, balance, spring), three hands pointing up, the hub, the chain; and the light of speed: fans, a brushed disc, a gleam on the rim. P px of a sheet are a unit.
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw
from relief import GOLD, Sheet, dome, mirror, on, ramp, smooth
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

ART = pathlib.Path(__file__).resolve().parent.parent / "art" / "home"
P, TAU = 3, 2 * np.pi
PALE = [(0, "#6a2c04"), (0.2, "#b8690c"), (0.42, "#f0b03a"), (0.62, "#ffdc80"), (0.8, "#fff3c4"), (1, "#ffffff")]
OLD = [(0, "#2a0f04"), (0.25, "#6e3608"), (0.5, "#a8640f"), (0.75, "#d89a34"), (1, "#ffe09a")]  # numerals no tap has lit yet
STEEL = [(0, "#060a2c"), (0.35, "#122a78"), (0.6, "#2c5ad0"), (0.82, "#8cb4ff"), (1, "#f2f8ff")]
RUBY = [(0, "#2a0008"), (0.3, "#7a0418"), (0.58, "#d01034"), (0.8, "#ff5a6a"), (1, "#ffe2e0")]


class Pic:
    """a sheet from x0, y0 to x1, y1 units"""

    def __init__(self, x0, y0, x1, y1):
        self.w, self.h = x1 - x0, y1 - y0
        y, x = np.mgrid[0 : round(self.h * P), 0 : round(self.w * P)].astype(np.float32)
        self.x, self.y = (x + 0.5) / P + x0, (y + 0.5) / P + y0
        self.r, self.a = np.hypot(self.x, self.y), np.arctan2(self.y, self.x)
        self.s = Sheet(*self.x.shape)

    def metal(self, d, round_, colours=GOLD, k=1.0, line=1.2, high=1.0, turn=0.0):
        """`d`: how deep inside the piece (units, under 0 outside); its edges are round over `round_` units"""
        h = blur(dome(d * P, round_ * P) * high, 0.5 * P)
        c = ramp(on(mirror(h, 1, turn)), colours)
        edge = np.clip(1 - d / line, 0, 1)[..., None] * 0.62 if line else 0
        self.s.lay(c * (1 - edge) + np.array([58, 20, 4]) * edge, on(d * P + 0.5) * k)

    def stone(self, cx, cy, r, colours=RUBY, collar=3.5):
        q = np.hypot(self.x - cx, self.y - cy)
        self.metal(r + collar - q, collar)
        u, v = (self.x - cx) / r, (self.y - cy) / r
        lit = 0.42 - 0.3 * v - 0.12 * u + 0.35 * np.exp(-((u - 0.25) ** 2 + (v - 0.45) ** 2) / 0.12) + 0.75 * np.exp(-((u + 0.32) ** 2 + (v + 0.42) ** 2) / 0.035) - 0.5 * smooth(q / r, 0.72, 1)
        self.s.lay(ramp(on(lit), colours), on((r - q) * P + 0.5))

    def drop(self, wide, dark, dy=0.0):
        """the shadow it throws, soft, all round it"""
        a = self.s.a
        k = np.clip(blur(np.roll(a, round(dy * P), 0), wide * P) * 1.3, 0, 1) * dark * (1 - a)
        full = a + k
        self.s.rgb = np.where(full[..., None] > 1e-4, (self.s.rgb * a[..., None] + np.array([20, 6, 16]) * k[..., None]) / np.maximum(full, 1e-4)[..., None], 0)
        self.s.a = full

    def save(self, name, k=1.0):
        im = self.s.image(round(self.w * k), round(self.h * k))
        im.save(ART / f"{name}.png", optimize=True)
        print(f"{name}: [{self.w}, {self.h}]", im.size)


def seg(x, y, ax, ay, bx, by, ra, rb):
    """how deep inside a bar from a to b, `ra` wide at a, `rb` at b"""
    ex, ey = bx - ax, by - ay
    t = np.clip(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1)
    return ra + (rb - ra) * t - np.hypot(x - ax - ex * t, y - ay - ey * t)


# ---- the case ----
def case():
    p = Pic(-362, -536, 362, 362)
    x, y, r, a = p.x, p.y, p.r, p.a
    # the bow: a ring that thickens downwards, hung on the neck
    bow = 13 + 4 * smooth(y, -500, -380) - np.abs(np.hypot(x / 0.98, y + 432) - 80)
    p.metal(np.where(y < -366, bow, -9), 13)
    # the neck, in two steps
    p.metal(np.minimum(np.minimum(46 - np.abs(x), y + 384), -330 - y), 14)
    p.metal(np.minimum(np.minimum(62 - np.abs(x), y + 362), -330 - y), 10)
    for s in (-1, 1):
        p.stone(s * 79, -388, 7, collar=5)
    ring = lambda r0, r1: np.minimum(r - r0, r1 - r)  # noqa: E731 a band, deep inside it
    p.metal(ring(286, 350), 22, line=2)
    # a row of pearls of gold in a dark groove round it
    p.s.shade(on((9.5 - np.abs(r - 317.5)) / 2) * 0.86, (52, 14, 6))
    t = (a * 84 / TAU) % 1 - 0.5
    p.metal(np.where(np.abs(r - 317.5) < 9, 7.6 - np.hypot(t * TAU / 84 * 317.5 / 1.32, r - 317.5), -9), 7.6, PALE, line=0.8)
    # the step down to the dial, in its own shade
    p.metal(ring(286, 306), 5, turn=0.7)
    p.s.shade(smooth(r, 300, 288) * (r < 306) * (0.35 + 0.4 * smooth(-y - 0.4 * x, -200, 300)), (30, 8, 14))
    for i in range(12):
        t = i * TAU / 12
        big = i % 3 == 0
        p.stone(337.5 * np.cos(t), 337.5 * np.sin(t), 8.5 if big else 4.6, RUBY if big else STEEL, 3 if big else 2)
    p.s.a *= on((r - 287) * P)
    p.drop(4, 0.6)
    p.s.a *= on((r - 287) * P)
    p.save("rl_wa_case")


def crown():
    for i in range(3):
        p = Pic(-54, -34, 54, 34)
        w = 45 - 4 * (p.y / 26) ** 2
        d = np.minimum(w - np.abs(p.x), 26 - np.abs(p.y))
        p.metal(d, 12)
        # its flutes, closer to each other towards the sides: it is round
        t = np.arcsin(np.clip(p.x / w, -1, 1)) + (i / 3) * (np.pi / 9)
        cut = np.cos(t * 18)
        p.s.shade(on((d - 2) / 3) * smooth(cut, 0.1, 0.9) * 0.75, (84, 30, 2))
        p.s.light((255, 226, 150), on((d - 3) / 3) * smooth(-cut, 0.5, 1) * np.exp(-(((p.x + 14) / 26) ** 2)) * 0.6)
        p.s.shade(smooth(np.abs(p.x), 22, 46) * 0.5 * (d > 0), (60, 18, 4))
        p.drop(4, 0.6)
        p.save(f"rl_wa_crown{i}")


# ---- the dial ----
NAMES = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]
HIGH, FAT, THIN, SERIF, GAP = 70, 14, 5.5, 6, 7


def numeral(name):
    """a numeral drawn as a clockmaker's: thick and thin strokes with serifs; its mask, in units round its middle, on a sheet 132 x 100"""
    q = 4 * P
    wide = {"I": FAT + 8, "V": 48, "X": 50}
    all_ = sum(wide[c] for c in name) + GAP * (len(name) - 1) * 0.35
    squeeze = min(1, 100 / all_)
    im = Image.new("L", (132 * q, 100 * q))
    g = ImageDraw.Draw(im)
    pen = -all_ / 2
    top, foot = -HIGH / 2, HIGH / 2

    def quad(*pts):
        g.polygon([((66 + px * squeeze) * q, (50 + py) * q) for px, py in pts], fill=255)

    def serif(cx, y, half):
        s = 1 if y < 0 else -1
        quad((cx - half, y), (cx + half, y), (cx + half, y + s * 3.2), (cx + half * 0.55, y + s * SERIF), (cx - half * 0.55, y + s * SERIF), (cx - half, y + s * 3.2))

    for c in name:
        w = wide[c]
        m = pen + w / 2
        if c == "I":
            quad((m - FAT / 2, top), (m + FAT / 2, top), (m + FAT / 2, foot), (m - FAT / 2, foot))
            serif(m, top, w / 2)
            serif(m, foot, w / 2)
        else:
            l, r = m - w / 2 + 9, m + w / 2 - 7
            if c == "V":
                quad((l - FAT / 2, top), (l + FAT / 2, top), (m + 5, foot), (m - 3, foot))
                quad((r - THIN / 2, top), (r + THIN / 2, top), (m + 4, foot), (m - 1, foot))
            else:
                quad((l - FAT / 2, top), (l + FAT / 2, top), (r + FAT / 2, foot), (r - FAT / 2, foot))
                quad((r - THIN / 2, top), (r + THIN / 2, top), (l + THIN / 2, foot), (l - THIN / 2, foot))
                serif(l, foot, 10)
                serif(r, foot, 11)
            serif(l, top, 11)
            serif(r, top, 10)
        pen += w + GAP * 0.35
    return np.asarray(im.resize((132 * P, 100 * P), Image.LANCZOS), np.float32) / 255


AT = 232  # how far from the middle of the dial they stand


def dial():
    p = Pic(-300, -300, 300, 300)
    x, y, r, a = p.x, p.y, p.r, p.a
    # sapphire enamel over engine-turned silver: rays that wave, brighter where the light falls
    wave = np.cos(a * 60 + 1.5 * np.sin(r * 0.21)) * (0.72 + 0.28 * np.cos(r * 0.42))
    lit = 0.2 + 0.27 * smooth(-y - 0.55 * x, -260, 300) + 0.055 * wave * smooth(r, 160, 210) - 0.26 * smooth(r, 262, 300) - 0.2 * smooth(r, 196, 166)
    lit = lit + 0.12 * np.exp(-(((a + 2.2) / 0.32) ** 2)) + 0.07 * np.exp(-(((a - 0.95) / 0.3) ** 2))
    p.s.lay(ramp(on(lit), [(0, "#03051e"), (0.2, "#081046"), (0.4, "#102a92"), (0.6, "#2454d6"), (0.8, "#6ea0ff"), (1, "#e6f0ff")]), on((300 - r) * P) * on((r - 160) * P))
    ring = lambda c, w: w - np.abs(r - c)  # noqa: E731
    p.metal(ring(276, 1.6), 1.6, line=0)
    p.metal(ring(293, 2.2), 2.2, line=0)
    for i in range(60):
        t = i * TAU / 60
        c, s = np.cos(t), np.sin(t)
        if i % 5:
            p.metal(seg(x, y, 280 * c, 280 * s, 289 * c, 289 * s, 1.3, 1.3), 1.3, line=0)
        else:
            p.stone(284.5 * c, 284.5 * s, 3.4, RUBY, 1.8)
    # the open middle, its gold lip
    p.s.shade(on(1 - np.abs(r - 184) / 12) * (r > 174) * 0.5, (2, 2, 30))
    p.metal(ring(168, 9), 9, line=1.4)
    for i, name in enumerate(NAMES):
        t = (i + 1) * 30
        full = Image.new("L", (600 * P, 600 * P))
        m = Image.fromarray(np.uint8(numeral(name) * 255))
        full.paste(m, (300 * P - m.width // 2, (300 - AT) * P - m.height // 2))
        k = np.asarray(full.rotate(-t, Image.BICUBIC), np.float32) / 255
        p.s.shade(np.clip(blur(k, 3 * P) * 1.2, 0, 1) * 0.55 * (r > 178), (2, 2, 26))
        d = edt(k > 0.5) / P
        c = ramp(on(mirror(blur(dome(d * P, 5 * P), 0.6 * P))), OLD)
        p.s.lay(c, k)
    p.s.a *= on((r - 160) * P)
    p.save("rl_wa_dial")


def lit():
    """the same numerals burning: white gold, a warm halo of their own"""
    for i, name in enumerate(NAMES):
        p = Pic(-66, -50, 66, 50)
        k = numeral(name)
        halo = np.clip(blur(k, 6 * P) * 1.1, 0, 1)
        p.s.lay((255, 138, 20), halo * 0.75)
        p.s.lay((255, 190, 70), np.clip(blur(k, 2 * P) * 1.4, 0, 1) * 0.8)
        d = edt(k > 0.5) / P
        p.s.lay(ramp(on(0.34 + mirror(blur(dome(d * P, 5 * P), 0.6 * P)) * 0.72), PALE), k)
        p.save(f"rl_wa_n{i + 1}")


# ---- the movement ----
def plate():
    p = Pic(-176, -176, 176, 176)
    x, y, r = p.x, p.y, p.r
    # pearled: small rounds of brushed metal, one over the next
    v = np.zeros_like(x)
    step = 19
    for j in range(-10, 11):
        for i in range(-10, 11):
            cx, cy = i * step + (j % 2) * step / 2, j * step * 0.86
            q = np.hypot(x - cx, y - cy)
            t = np.arctan2(y - cy, x - cx)
            v = np.where(q < 12.5, 0.3 + 0.13 * np.cos(2 * t + 1.1) + 0.05 * np.cos(q * 2.2) - 0.16 * smooth(q, 10, 12.5), v)
    v = v * (1 - 0.45 * smooth(r, 90, 176)) + 0.06 * smooth(-y - x, -100, 200)
    p.s.lay(ramp(on(v), [(0, "#07041a"), (0.2, "#1c1236"), (0.4, "#4a2c3c"), (0.6, "#8a5a3c"), (1, "#f0c880")]), on((176 - r) * P))
    # a bridge down on the right, its blued screws and stones
    d = np.minimum(seg(x, y, 60, 128, 142, 30, 30, 24), 172 - r)
    p.s.shade(np.clip(blur((d > 0).astype(np.float32), 6 * P), 0, 1) * 0.6 * (r < 176))
    p.metal(d, 5, [(0, "#2a1004"), (0.3, "#7a4410"), (0.6, "#c88a2c"), (0.85, "#f4cc74"), (1, "#fff4d0")])
    for i in range(-9, 10):  # its stripes
        p.s.light((255, 214, 130), on((d - 4) / 2) * np.exp(-(((x * 0.7 + y * 0.72 - 110 - i * 9) / 2.4) ** 2)) * 0.22)
    p.stone(100, 84, 11)
    for cx, cy in ((62, 124), (138, 34)):
        q = np.hypot(x - cx, y - cy)
        p.metal(8 - q, 4, STEEL)
        p.s.shade(on(1.4 - np.abs((x - cx) * 0.5 + (y - cy) * 0.86)) * (q < 7) * 0.8, (4, 6, 30))
    p.save("rl_wa_plate")


M = 6.0  # the module of the train: a gear of n teeth has its pitch circle at n * M / 2


def gear(name, n, spokes, stone, colours):
    R = n * M / 2
    half = int(R + 14)
    p = Pic(-half, -half, half, half)
    r, a = p.r, p.a
    ph = np.abs((a * n + np.pi) % TAU - np.pi) / np.pi  # 0 on a tooth
    u = np.clip((r - (R - 5.5)) / 10.5, 0, 1)
    body = (r < R - 5.5) | ((r < R + 5) & (ph < 0.68 - 0.36 * u * u))
    rim, hub = R - 15, max(12, R * 0.24)
    if spokes:
        s = np.abs((a * spokes + np.pi) % TAU - np.pi) / spokes * r
        hole = (r < rim) & (r > hub) & (s > 5 + 0.05 * (r - hub))
        body &= ~(blur(hole.astype(np.float32), 1.6 * P) > 0.5)
    d = edt(blur(body.astype(np.float32), 0.8 * P) > 0.5) / P - 0.4
    p.metal(d, 4.5, colours, line=1.6)
    p.s.shade(on(1.6 - np.abs(r - (R - 10))) * 0.5 * (d > 0), (80, 30, 4))
    p.stone(0, 0, stone)
    p.drop(4, 0.75, 1.5)
    p.save(name)


def balance():
    p = Pic(-68, -68, 68, 68)
    x, y, r, a = p.x, p.y, p.r, p.a
    # its hairspring, blued
    t = (r - 9) / 24 * 5 * TAU
    coil = 1.15 - np.abs(((a - t + np.pi) % TAU) - np.pi) / TAU * (24 / 5)
    p.metal(np.where((r > 9) & (r < 33), coil, -9), 1.1, STEEL, line=0)
    for i in range(3):
        b = i * TAU / 3 - TAU / 4
        p.metal(seg(x, y, 0, 0, 52 * np.cos(b), 52 * np.sin(b), 5, 3.2), 3.5, PALE)
    for i in range(12):
        b = (i + 0.5) * TAU / 12
        p.metal(seg(x, y, 52 * np.cos(b), 52 * np.sin(b), 61 * np.cos(b), 61 * np.sin(b), 3.4, 3.4), 3, GOLD)
    p.metal(4.6 - np.abs(r - 51), 4.6, PALE)
    p.stone(0, 0, 7)
    p.drop(4, 0.7, 1.5)
    p.save("rl_wa_balance")


def spring():
    p = Pic(-62, -62, 62, 62)
    r, a = p.r, p.a
    turns, r0, r1 = 5, 13, 56
    step = (r1 - r0) / turns
    v = (r - r0) / step - a / TAU
    d = 2.7 - np.abs(v - np.round(v)) * step
    p.metal(np.where((r > r0 - 2) & (r < r1), d, -9), 2.6, STEEL, line=0.6)
    p.stone(0, 0, 9)
    p.drop(3, 0.6)
    p.save("rl_wa_spring")


# ---- the hands ----
def hands():
    # the minute hand: Breguet's, an open round near its end
    p = Pic(-34, -256, 34, 48)
    x, y = p.x, p.y
    q = np.hypot(x, y + 172)
    d = np.maximum(seg(x, y, 0, 30, 0, -150, 12, 8), seg(x, y, 0, -192, 0, -246, 10, 1.2))
    d = np.maximum(d, 8 - np.abs(q - 19))
    d = np.maximum(d, 13 - np.hypot(x, y - 29))
    d = np.maximum(d, 21 - np.hypot(x, y))
    p.metal(d, 8, PALE, line=1.8)
    p.drop(5, 0.95)
    p.save("rl_wa_minute")
    # the hour hand: shorter, a wide open spade
    p = Pic(-46, -190, 46, 40)
    x, y = p.x, p.y
    q = np.hypot(x, y + 108)
    d = np.maximum(seg(x, y, 0, 22, 0, -84, 15, 11), seg(x, y, 0, -136, 0, -180, 14, 1.5))
    d = np.maximum(d, 10 - np.abs(q - 26))
    d = np.maximum(d, np.maximum(seg(x, y, 0, -108, 0, -140, 6, 12), 23 - np.hypot(x, y)))
    p.metal(d, 9, PALE, line=1.8)
    p.drop(5, 0.95)
    p.save("rl_wa_hour")
    # the second hand: ruby lacquer, hair-thin, a ring for its weight
    p = Pic(-16, -276, 16, 78)
    x, y = p.x, p.y
    d = np.maximum(seg(x, y, 0, 46, 0, -268, 4.4, 1.8), 4.4 - np.abs(np.hypot(x, y - 58) - 9))
    p.metal(d, 3, [(0, "#5a0410"), (0.4, "#d8203c"), (0.7, "#ff6a5a"), (1, "#fff0d8")], line=0)
    p.drop(3, 0.65)
    p.save("rl_wa_second")
    p = Pic(-26, -26, 26, 26)
    p.metal(23 - p.r, 8, PALE)
    p.stone(0, 0, 12.5)
    p.drop(3, 0.6)
    p.save("rl_wa_hub")


def chain():
    p = Pic(-34, -456, 34, 12)
    x, y = p.x, p.y
    for back in (True, False):
        for i in range(-1, 9):
            cy = -i * 54 - 22
            if i % 2 == back:
                # a link seen from its side; and one seen flat
                p.metal(np.minimum(seg(x, y, 0, cy - 24, 0, cy + 24, 8, 8), y * 0 + 99), 7)
    for i in range(0, 9):
        cy = -i * 54 - 22
        if i % 2 == 0:
            v = np.maximum(np.abs(y - cy) - 15, 0)
            d = 6.5 - np.abs(np.hypot(x, v) - 17)
            # its near end lies over the next link, its far end under it
            d = np.where((np.abs(x) < 8.5) & (y < cy) & (i % 4 == 0), -9, d)
            p.metal(d, 6.5)
    p.drop(5, 0.6)
    p.save("rl_wa_chain")


# ---- the light of speed: white, tinted where it is used, laid on additively ----
def light(name, half, k, size):
    a = np.dstack([np.full((*k.shape, 3), 255, np.float32), on(k) * 255]).astype(np.uint8)
    Image.fromarray(a).convert("RGBa").resize((size, size), Image.LANCZOS).convert("RGBA").save(ART / f"{name}.png", optimize=True)
    print(f"{name}: [{2 * half}, {2 * half}]", size)


def lights():
    n = 720
    y, x = (np.mgrid[0:n, 0:n].astype(np.float32) + 0.5) / n * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    # how far behind the hand (it points up, turns clockwise): 0 at it, 1 a whole round back
    back = ((-np.pi / 2 - a) % TAU) / TAU
    edge = smooth(r, 1, 0.95) * smooth(r, 0.05, 0.2)
    body = edge * (0.24 + 0.76 * smooth(r, 0.4, 0.86))  # the movement in the middle is seen through it
    grain = 1 + 0.18 * np.cos(r * 90) * smooth(r, 0.3, 0.6) + 0.12 * np.cos(r * 151 + 1)
    for i, deg in enumerate((70, 170, 335)):
        u = back / (deg / 360)
        light(f"rl_wa_fan{i}", 250, np.clip(1 - u, 0, 1) ** 1.5 * body * grain, 360 if i == 0 else 300)
    rng = np.random.default_rng(12)
    ray = np.zeros_like(a)
    for f in (3, 5, 7, 11, 17, 29, 43):
        ray += np.cos(a * f + rng.uniform(0, TAU)) / 7
    light("rl_wa_disc", 250, body * (0.26 + 0.74 * smooth(ray, -0.1, 0.55)) * grain, 300)
    # a gleam that runs round the polished rim
    t = np.abs((a + np.pi / 2 + np.pi) % TAU - np.pi)
    light("rl_wa_rim", 350, np.exp(-((t / 0.42) ** 2)) * np.exp(-(((r - 0.957) / 0.026) ** 2)) + 0.5 * np.exp(-((t / 0.2) ** 2)) * np.exp(-(((r - 0.957) / 0.034) ** 2)), 400)


def train():
    gear("rl_wa_gear0", 28, 5, 9, GOLD)
    gear("rl_wa_gear1", 18, 4, 7, PALE)
    gear("rl_wa_gear2", 14, 3, 6, GOLD)


if __name__ == "__main__":
    for paint in (case, crown, dial, lit, plate, train, balance, spring, hands, chain, lights):
        if len(sys.argv) < 2 or paint.__name__ in sys.argv:
            paint()
