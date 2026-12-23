# The clockwork of «Тапай, заводи» in its parts: python3 tools/make-clockwork.py   (numpy, Pillow, scipy)
# Out of the first painted pictures of «Лови шестерёнки» (the dial, the gear; from the commit PAINTED) and of the big button (the honey stone): a quarter of the dial, the great gear with
# finer teeth, the stone in its collar. Drawn here as reliefs in the same gold: two pinions of the same module, the plate under it all, the spring, the pawl,
# the key, a screw. Each lies on a soft dark halo of its own, the shadow it throws on what is under it. SCALE px of a picture are a unit of the stage.
import importlib.util
import io
import pathlib
import subprocess

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

HERE = pathlib.Path(__file__).resolve().parent
ART = HERE.parent / "art"
spec = importlib.util.spec_from_file_location("champagne", HERE / "make-champagne.py")
champagne = importlib.util.module_from_spec(spec)
spec.loader.exec_module(champagne)
ramp = champagne.ramp
PAINTED = "8c2d8012"  # the last commit that has the painted dial and gear

SCALE, S = 560 / 470, 3  # px a unit; drawn so many times bigger
TEETH, PITCH, ADD, DED = 24, 215, 17, 17  # the great gear; how far a tooth stands over and under the pitch circle (units)
GOLD = ["#4a1c02", "#9a4c06", "#dc860c", "#ffb41e", "#ffd95a", "#fff4c0"]
PALE = ["#5a2604", "#a45c0a", "#e8a42c", "#ffd878", "#fff0bc", "#ffffff"]  # the key: lighter than all it lies on
IVORY = ["#8a5a1e", "#d8b878", "#f4e4c0", "#fffaf0", "#ffffff"]
GEM = Image.open(ART / "rl_gem.png").convert("RGBA")


class Pic:
    """a picture `w` x `h` units, its middle at 0, 0"""

    def __init__(self, w, h=None):
        h = h or w
        self.k = SCALE * S
        self.W, self.H = round(w * SCALE) * S, round(h * SCALE) * S
        y, x = np.mgrid[0 : self.H, 0 : self.W]
        self.x, self.y = (x + 0.5 - self.W / 2) / self.k, (y + 0.5 - self.H / 2) / self.k
        self.r, self.a = np.hypot(self.x, self.y), np.arctan2(self.y, self.x)
        self.rgb, self.alpha = np.zeros((self.H, self.W, 3)), np.zeros((self.H, self.W))

    def lay(self, rgb, k):
        k = np.clip(k, 0, 1)
        out = k + self.alpha * (1 - k)
        self.rgb = (rgb * k[..., None] + self.rgb * (self.alpha * (1 - k))[..., None]) / np.maximum(out, 1e-4)[..., None]
        self.alpha = out

    def soft(self, on):
        return blur(on.astype(float), 0.5 * S)

    def relief(self, on, bevel, high=1.0, colors=GOLD, line=1.6):
        """`on` as a piece of metal with rounded edges `bevel` units wide, a dark line round it"""
        d = edt(on) / self.k
        u = np.clip(d / bevel, 0, 1)
        h = blur(np.sqrt(1 - (1 - u) ** 2) * bevel * high, 0.7 * S)
        gy, gx = np.gradient(h, 1 / self.k)
        nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
        nx, ny = -gx * nz, -gy * nz
        lit = np.clip(nx * -0.42 + ny * -0.66 + nz * 0.62, 0, 1)
        spark = np.clip(nx * -0.33 + ny * -0.52 + nz * 0.79, 0, 1) ** 26
        back = np.clip(nx * 0.5 + ny * 0.75 - 0.45, 0, 1)
        v = 0.1 + 0.8 * lit + 0.34 * spark + 0.3 * back - 0.17 * (0.4 * self.x + self.y) / max(1, np.abs(self.y).max())
        c = ramp(np.clip(v, 0, 1), colors, [0, 0.2, 0.42, 0.66, 0.84, 1][: len(colors)])
        edge = np.clip(1 - d / line, 0, 1)[..., None] * 0.7
        self.lay(c * (1 - edge) + np.array([74, 30, 4]) * edge, self.soft(on))

    def shade(self, on, wide, a):
        """the dark that lies round and under a piece, on what is drawn so far"""
        k = blur(on.astype(float), wide * self.k) * a * (self.alpha > 0.5)
        self.rgb = self.rgb * (1 - k[..., None]) + np.array([52, 22, 4]) * k[..., None]

    def stone(self, R, x=0, y=0):
        n = round(2 * R * self.k)
        g = np.asarray(GEM.resize((n, n), Image.LANCZOS)).astype(float)
        full = np.zeros((self.H, self.W, 4))
        oy, ox = round(self.H / 2 + y * self.k - n / 2), round(self.W / 2 + x * self.k - n / 2)
        full[oy : oy + n, ox : ox + n] = g
        q = np.hypot(self.x - x, self.y - y) / R
        self.lay(np.clip(full[..., :3] * 1.12, 0, 255) * (1 - 0.45 * np.clip((q - 0.82) / 0.16, 0, 1) ** 2)[..., None], np.clip((0.985 - q) * R * 2, 0, 1) * full[..., 3] / 255)

    def picture(self, src, units):
        """a painted picture `units` wide, in the middle"""
        n = round(units * self.k)
        g = np.asarray(src.resize((n, n), Image.LANCZOS)).astype(float)
        full, oy, ox = np.zeros((self.H, self.W, 4)), (self.H - n) // 2, (self.W - n) // 2
        sy, sx = max(0, -oy), max(0, -ox)
        part = g[sy : sy + min(n, self.H), sx : sx + min(n, self.W)]
        full[max(0, oy) : max(0, oy) + part.shape[0], max(0, ox) : max(0, ox) + part.shape[1]] = part
        return full[..., :3], full[..., 3] / 255

    def save(self, name, halo=9.0, dark=0.75):
        a = self.alpha
        if halo:
            under = np.clip(blur(a, halo * 0.5 * self.k) * 1.25, 0, 1) * dark * (1 - a)
            full = a + under
            rgb = (self.rgb * a[..., None] + np.array([52, 22, 4]) * under[..., None]) / np.maximum(full, 1e-4)[..., None]
        else:
            full, rgb = a, self.rgb
        p = np.dstack([rgb * full[..., None], full * 255])
        w, h = self.W // S, self.H // S
        p = p.reshape(h, S, w, S, 4).mean((1, 3))
        rgb = p[..., :3] / np.maximum(p[..., 3:] / 255, 1e-3)
        Image.fromarray(np.uint8(np.clip(np.dstack([rgb, p[..., 3]]), 0, 255))).save(ART / name, optimize=True)
        print(name, w, h, "units", round(w / SCALE, 1), round(h / SCALE, 1))


def white(name):
    """a painted picture with its violet enamel in white"""
    raw = subprocess.run(["git", "show", f"{PAINTED}:./{name}"], cwd=ART, check=True, capture_output=True).stdout
    a = np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)
    r, g, b = a[..., 0].copy(), a[..., 1].copy(), a[..., 2].copy()
    lum = (0.35 * r + 0.25 * g + 0.4 * b) / 255
    enamel = np.clip((b - g - 14) / 26, 0, 1) * np.clip((b - r * 0.86) / 18, 0, 1)
    a[..., :3] = a[..., :3] * (1 - enamel[..., None]) + ramp(lum, IVORY, [0, 0.07, 0.16, 0.36, 0.7]) * enamel[..., None]
    # the enamel's violet edge along the gold: brown
    edge = np.clip((a[..., 2] - a[..., 1] * 0.75) / 12, 0, 1) * (a[..., :3].max(-1) < 150)
    a[..., :3] = a[..., :3] * (1 - edge[..., None]) + (np.array([112, 60, 14]) + (lum * 255)[..., None] * np.array([1, 0.7, 0.3])) * edge[..., None]
    return Image.fromarray(np.uint8(np.clip(a, 0, 255)))


def cog(p, n, pitch):
    """where a gear of `n` teeth is: a tooth stands at the angle 0"""
    ph = np.abs((p.a * n + np.pi) % (2 * np.pi) - np.pi) / np.pi
    root, tip = pitch - DED, pitch + ADD
    u = np.clip((p.r - root) / (tip - root), 0, 1)
    on = (p.r < root) | ((p.r < tip) & (ph < 0.66 - 0.34 * u))
    return blur(on.astype(float), 1.5 * p.k) > 0.5


def dial():
    src = white("rl_ct_ring.png")
    p = Pic(720)
    rgb, a = p.picture(src, 700)
    for x, y in ((-2, -317), (-2, 311), (-315, -5), (314, -5)):  # its four stones
        q = np.hypot(p.x - x, p.y - y)
        p.rgb, p.alpha = rgb, a
        p.stone(26, x, y)
        rgb, a = p.rgb, p.alpha * (q < 1e9)
    # the upper quarter, its cut sides capped in gold
    side = (np.abs(p.x) + p.y) / -np.sqrt(2)  # how deep inside the quarter
    on = (a > 0.5) & (side > 1.2)
    p.rgb, p.alpha = rgb, a * np.clip((side - 1.2) * p.k, 0, 1)
    cap = on & (side < 8.5)
    p.relief(cap, 3.6)
    top, w = round((720 / 2 - 358) * p.k), 540
    h = 200
    q = Pic(w, h)
    x0 = (p.W - q.W) // 2
    q.rgb, q.alpha = p.rgb[top : top + q.H, x0 : x0 + q.W], p.alpha[top : top + q.H, x0 : x0 + q.W]
    print("quarter: its top is", round((p.H / 2 - top) / p.k, 1), "units over the dial's middle")
    q.save("rl_wd_quarter.png")


def gear():
    p = Pic(490)
    on = cog(p, TEETH, PITCH)
    p.relief(on, 7)
    rim = (p.r < 201) & (p.r > 190)
    p.shade((p.r < 193), 4, 0.8)
    rgb, a = p.picture(white("rl_ct_gear0.png"), 470)
    p.lay(rgb, a * np.clip((191 - p.r) * p.k, 0, 1))
    p.relief(rim, 5)
    # under the stone: a dark seat with a little gold star of its own
    seat = p.r < 96
    v = np.clip(0.2 + 0.25 * (p.r / 96) + 0.12 * np.cos(p.a * 12), 0, 1)
    p.shade(seat, 3, 0.6)
    p.lay(ramp(v, ["#2c1002", "#7a3c08", "#c4801c"], [0, 0.45, 1]), p.soft(seat))
    # white again where the collar's own shadow was painted
    ring = (p.r > 94) & (p.r < 124)
    p.lay(ramp(0.5 + 0.2 * (p.r - 94) / 30, IVORY, [0, 0.12, 0.3, 0.6, 1]), p.soft(ring) * np.clip((126 - p.r) / 8, 0, 1))
    p.relief((p.r > 90) & (p.r < 97), 3)
    p.save("rl_wd_cog.png")


def stone():
    p = Pic(214)
    p.relief((p.r < 97) & (p.r > 74), 10)
    bead = np.abs((p.a * 28 + np.pi) % (2 * np.pi) - np.pi) / 28 * 85.5
    p.relief(np.hypot(bead, p.r - 85.5) < 4.6, 4.4)
    p.shade(p.r < 77, 3, 0.7)
    p.stone(77)
    p.save("rl_wd_stone.png", 9, 0.7)


def pinion(n, name, spokes):
    pitch = PITCH * n / TEETH
    p = Pic(2 * (pitch + ADD) + 22)
    hub, wide = 21, pitch - DED - 10
    ring = cog(p, n, pitch)
    if spokes:
        arm = np.abs((p.a * spokes + np.pi) % (2 * np.pi) - np.pi) / spokes * p.r < 5.5
        p.relief(ring & ((p.r > wide) | arm | (p.r < hub + 4)), 5)
    else:
        p.relief(ring, 6)
        en = p.r < wide
        p.shade(en, 3, 0.7)
        p.lay(ramp(0.62 - 0.2 * (p.y / wide) - 0.28 * np.clip((p.r / wide - 0.8) / 0.2, 0, 1), IVORY, [0, 0.12, 0.3, 0.6, 1]), p.soft(en))
        petal = np.abs((p.a * 6 + np.pi) % (2 * np.pi) - np.pi) / 6 * p.r < 4.2 * np.clip((wide - 4 - p.r) / 14, 0, 1)
        p.relief(petal & (p.r > hub), 3)
    p.shade(p.r < hub, 4, 0.7)
    p.relief(p.r < hub, 6)
    p.stone(14)
    p.save(name)


def plate():
    """what is under it all: dark honey, engraved, in a gold hoop"""
    p = Pic(690)
    R = 318
    lines = 0.05 * np.cos(p.r * 0.55) + 0.05 * np.cos(p.a * 48 + p.r * 0.09) * np.cos(p.a * 48 - p.r * 0.09)
    glow = 0.62 - 0.4 * (p.r / R) ** 2
    p.lay(ramp(np.clip(glow + lines, 0, 1), ["#3a1702", "#7a3e08", "#b8700f", "#e6a233"], [0, 0.35, 0.65, 1]), p.soft(p.r < R))
    p.relief((p.r < R + 12) & (p.r > R - 6), 8)
    # the seats of the quarters: four arms
    for i in range(4):
        a = np.pi / 4 + i * np.pi / 2
        u, v = p.x * np.cos(a) + p.y * np.sin(a), np.abs(-p.x * np.sin(a) + p.y * np.cos(a))
        arm = (u > 150) & (u < R - 2) & (v < 13 + 10 * np.clip((u - 270) / 40, 0, 1))
        p.shade(arm, 4, 0.7)
        p.relief(arm, 6)
        p.shade(np.hypot(u - 296, v) < 9, 1.5, 0.95)
    p.save("rl_wd_plate.png", 12, 0.55)


def spring():
    p = Pic(306)
    turns, r0, r1 = 3.25, 92, 146
    u = (p.r - r0) / (r1 - r0) * turns  # which coil is here
    t = (p.a / (2 * np.pi)) % 1
    n = np.round(u - t)
    at = r0 + (n + t) / turns * (r1 - r0)
    on = (np.abs(p.r - at) < 4.1) & (n + t >= 0) & (n + t <= turns)
    end = np.hypot(p.x - r1 * np.cos(2 * np.pi * (turns % 1)), p.y - r1 * np.sin(2 * np.pi * (turns % 1))) < 8
    p.relief(on | end, 4, 1.1, ["#3a1602", "#7e3a04", "#c07010", "#f0a428", "#ffd870", "#fff4c8"], 1.3)
    p.save("rl_wd_spring.png", 4, 0.55)


def pawl():
    """a lever: it turns about its left end, its beak looks down on the right"""
    p = Pic(196, 92)
    x, y = p.x, p.y
    u = np.clip((x + 66) / 128, 0, 1)
    arm = (np.abs(y + 8 * np.sin(u * np.pi)) < 17 - 7 * u) & (x > -66) & (x < 64)
    beak = (x > 36) & (x < 88 - 0.75 * np.clip(y + 9, 0, 99)) & (y > -9) & (y < 32 - 0.12 * (88 - x)) & (y < 34 - 1.5 * np.clip(58 - x, 0, 99))
    on = blur((arm | beak | (np.hypot(x + 66, y) < 25)).astype(float), 2 * p.k) > 0.5
    p.relief(on, 8)
    p.shade(np.hypot(x + 66, y) < 13, 3, 0.7)
    p.relief(np.hypot(x + 66, y) < 13, 6)
    p.stone(8.5, -66, 0)
    p.save("rl_wd_pawl.png")


def key():
    """the winding key of a clock, looked at from the front: two butterfly wings, a wide hub, the square of its shank in the middle"""
    p = Pic(384, 212)
    x, y = np.abs(p.x), np.abs(p.y)
    # a wing: two lobes with a shallow cleft between them, flowing into the hub
    c, z = np.cos(0.5), np.sin(0.5)
    u, v = (x - 116) * c + (y - 32) * z, -(x - 116) * z + (y - 32) * c
    lobe = (u / 64) ** 2 + (v / 48) ** 2 < 1
    neck = (x < 128) & (y < 30 + 0.0026 * np.clip(x - 20, 0, 99) ** 2)
    body = blur((lobe | neck).astype(float), 7 * p.k) > 0.5
    hole = np.hypot(x - 116, y) < 16
    on = body & ~hole
    p.relief(on, 11, 1.15, PALE, 3.6)
    # ivory enamel let into the wings, a dark line and a gold edge round it
    deep = edt(body) / p.k
    seat = (deep > 16.5) & (x > 66) & (np.hypot(x - 116, y) > 29)
    seat = blur(seat.astype(float), 1.6 * p.k) > 0.5
    ring = (np.hypot(x - 116, y) < 25) & ~hole
    p.relief(ring, 5, 1.0, GOLD, 1.4)
    p.shade(seat, 2.2, 1.1)
    p.lay(ramp(np.clip(0.8 - 0.34 * (p.y + 40) / 110 - 0.1 * (x - 110) / 60, 0, 1), IVORY, [0, 0.12, 0.3, 0.6, 1]), p.soft(seat))
    # a line engraved along the edge
    leaf = np.abs(deep - 24) < 1.1
    p.lay(np.full((*p.r.shape, 3), 1.0) * np.array([176, 104, 22]), p.soft(leaf & seat) * 0.8)
    # the hub: a collar, a dark well, the square shank in it, a gem on its end
    p.shade(p.r < 53, 6, 1.0)
    p.relief(p.r < 53, 9, 1.0, GOLD, 2.6)
    p.relief((p.r < 46) & (p.r > 38), 4, 1.0, PALE, 1.4)
    p.lay(np.full((*p.r.shape, 3), 1.0) * np.array([66, 28, 5]), p.soft(p.r < 38))
    square = np.maximum(x, y) < 25.5
    p.shade(square, 5, 1.0)
    p.relief(square, 6, 1.0, PALE, 1.8)
    p.stone(15)
    p.save("rl_wd_key.png", 15, 0.92)


def shank():
    """the key's square barrel, seen from the side while the key is out: its hollow end is up"""
    p = Pic(84, 168)
    y = p.y
    wide = np.where(y > 44, 31, np.where(y > 30, 25, 21))
    on = (np.abs(p.x) < wide) & (np.abs(y) < 74)
    on = blur(on.astype(float), 1.2 * p.k) > 0.5
    p.relief(on, 5, 1.0, PALE, 2.4)
    # two faces of the square: the right one in the shade
    side = on & (p.x > 4) & (y < 30)
    p.lay(np.full((*p.r.shape, 3), 1.0) * np.array([120, 58, 8]), p.soft(side) * 0.42)
    for at in (37, 52):
        p.relief(on & (np.abs(y - at) < 4.5), 4, 1.0, GOLD, 1.2)
    # the mouth that takes the square of the clock
    mouth = (np.abs(p.x) < 13) & (y < -60) & (y > -90)
    p.lay(np.full((*p.r.shape, 3), 1.0) * np.array([52, 20, 3]), p.soft(mouth & on))
    p.save("rl_wd_shank.png", 9, 0.85)


def screw():
    p = Pic(66)
    knurl = 24 + 1.1 * np.cos(p.a * 20)
    p.relief(p.r < knurl, 9)
    slot = (np.abs(p.y) < 3.9) & (np.abs(p.x) < 18)
    p.shade(slot, 0.6, 1.3)
    p.lay(np.full((*p.r.shape, 3), 1.0) * np.array([70, 28, 4]), p.soft(slot))
    p.lay(np.full((*p.r.shape, 3), 1.0) * np.array([255, 232, 150]), p.soft((np.abs(p.y - 4.4) < 0.8) & (np.abs(p.x) < 17)) * 0.8)
    p.save("rl_wd_screw.png", 7, 0.7)


def lamp():
    """a tick of the gauge: a drop of honey glass in a gold rim, painted lit"""
    p = Pic(40)
    p.relief(p.r < 15.5, 6, 1.0, GOLD, 1.8)
    glass = p.r < 10.5
    q = np.hypot(p.x + 2, p.y + 2.5) / 12
    p.shade(glass, 1.2, 0.8)
    p.lay(ramp(np.clip(1.08 - 0.62 * q, 0, 1), ["#e07a08", "#ffa81c", "#ffd45c", "#fff6d2"], [0, 0.35, 0.65, 1]), p.soft(glass))
    p.save("rl_wd_lamp.png", 4, 0.75)


def chip():
    """a chip of brass that flies off a seam"""
    p = Pic(34, 18)
    p.relief((np.abs(p.y - 0.012 * p.x * p.x + 1) < 4.6 - 0.016 * p.x * p.x) & (np.abs(p.x) < 14), 4)
    p.save("rl_wd_chip.png", 2, 0.5)


if __name__ == "__main__":
    dial()
    gear()
    stone()
    pinion(7, "rl_wd_pinion.png", 0)
    pinion(8, "rl_wd_wheel.png", 4)
    plate()
    spring()
    pawl()
    key()
    shank()
    screw()
    lamp()
    chip()
