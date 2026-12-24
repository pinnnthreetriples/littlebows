# The antique pocket watch of «Тапай, заводи» in its parts: python3 tools/cut-watch.py <folder with the painted parts>   (numpy, Pillow, scipy)
# The painted parts (wd4_*.png the case and the dial, wd2_*.png the rest, their pivots beside them) are large and not in the repository. Here they are brought to one measure and made ready to run: the crown is cut off the case to be pushed,
# the numerals off the dial to burn one by one (those no tap has lit yet are dimmed), the balance is put together, every hand throws its shadow. The light of speed is drawn: fans, a brushed disc, a
# gleam on the rim. P px a unit of the scene; sizes in units: `reelsSprites` in src/design/parts/reels.ts, where the parts stand: src/design/parts/reelsWatch.ts.
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.ndimage import gaussian_filter as blur

ART = pathlib.Path(__file__).resolve().parent.parent / "art" / "home"
SRC = pathlib.Path(sys.argv[1])
P, TAU = 2, 2 * np.pi
K = 0.4654  # units in a pixel of the painted case
MID = (812.3, 1320.1)  # of the case: where the hands turn
DIAL, PLATE, HOUR, MINUTE, CAP, CHAIN = K * 0.7291, 0.365, 0.119, 0.163, 0.1022, 0.245
MODULE = 5.6  # of the train: a gear of n teeth has its pitch circle at n * MODULE / 2


def read(name):
    """premultiplied, 0..1"""
    a = np.asarray(Image.open(SRC / f"{name if name.startswith('wd4') else 'wd2_' + name}.png").convert("RGBA"), np.float32) / 255
    a = a.copy()
    a[..., :3] *= a[..., 3:]
    return a


def save(name, a, units):
    """`units` in a pixel of the picture"""
    h, w = a.shape[:2]
    size = [max(1, round(w * units * P)), max(1, round(h * units * P))]
    bands = [Image.fromarray(a[..., i]).resize(size, Image.LANCZOS) for i in range(4)]
    b = np.clip(np.dstack([np.asarray(x) for x in bands]), 0, 1)
    b[..., :3] = np.where(b[..., 3:] > 1 / 510, b[..., :3] / np.maximum(b[..., 3:], 1 / 510), 0)
    Image.fromarray(np.uint8(np.clip(b, 0, 1) * 255 + 0.5)).save(ART / f"{name}.png", optimize=True)
    print(f"{name}: [{round(w * units)}, {round(h * units)}]", size)


def grid(a, cx, cy):
    y, x = np.mgrid[0 : a.shape[0], 0 : a.shape[1]].astype(np.float32)
    return x + 0.5 - cx, y + 0.5 - cy


def smooth(v, lo, hi):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def over(top, low):
    return top + low * (1 - top[..., 3:])


def shadow(a, wide, dark, pad):
    """a soft shadow all round it, on a sheet `pad` px larger on every side"""
    a = np.pad(a, ((pad, pad), (pad, pad), (0, 0)))
    k = np.clip(blur(a[..., 3], wide) * 1.3, 0, 1) * dark
    return over(a, np.dstack([k * 0.05, k * 0.01, k * 0.04, k]))


def lay(sheet, part, cx, cy, k):
    """`part`, k times its size, its middle at cx, cy of the sheet"""
    h, w = part.shape[:2]
    size = (round(w * k), round(h * k))
    p = np.clip(np.dstack([np.asarray(Image.fromarray(part[..., i]).resize(size, Image.LANCZOS)) for i in range(4)]), 0, 1)
    x, y = round(cx - size[0] / 2), round(cy - size[1] / 2)
    sheet[y : y + size[1], x : x + size[0]] = over(p, sheet[y : y + size[1], x : x + size[0]])


# ---- the case and its crown ----
def case():
    a = read("wd4_case")
    x, y = grid(a, MID[0], 0)
    # the crown with its ruby and the collar under it: nothing touches them down to the 429th row, and there the bow goes behind the collar; the collar's lower edge is an arc
    foot = 442.5 - 7 * (x / 160) ** 2 - 8 * np.clip((np.abs(x) - 152) / 12, 0, 1) ** 2
    side = np.interp(y, (124, 140, 165, 200, 216, 300, 372, 420, 429), (55, 95, 128, 155, 212, 212, 176, 164, 162))
    inside = np.clip(side - np.abs(x) + 0.5, 0, 1) * (y > 126)
    knob = (inside * np.clip(foot - y + 0.5, 0, 1))[..., None]
    top, mid, low, wide = 124, 286, 448, 216
    left = round(MID[0]) - wide
    save("rl_wa_crown", (a * knob)[top:low, left : left + 2 * wide], K)
    print("   its middle", round((left + wide - MID[0]) * K, 1), round((mid - MID[1]) * K, 1))
    # a hair of the collar stays under its own edge: no seam is seen
    save("rl_wa_case", a * (1 - inside * np.clip(foot - 3 - y + 0.5, 0, 1))[..., None], K)


# ---- the dial and its numerals ----
def dial():
    a = read("wd4_dial_open")
    x, y = grid(a, 820, 820)
    r, t = np.hypot(x, y), np.arctan2(x, -y)
    gold = np.clip((a[..., 0] - a[..., 2]) * 7, 0, 1) * smooth(r, 464, 470) * smooth(r, 714, 708)
    for i in range(12):
        b = (i + 1) / 12 * TAU
        mine = gold * (np.abs((t - b + np.pi) % TAU - np.pi) < TAU / 24)
        cx, cy, w, h = round(820 + np.sin(b) * 594), round(820 - np.cos(b) * 594), 188, 142
        k = np.pad(mine, 200)[cy - h + 200 : cy + h + 200, cx - w + 200 : cx + w + 200]
        rgb = np.pad(a[..., :3], ((200, 200), (200, 200), (0, 0)))[cy - h + 200 : cy + h + 200, cx - w + 200 : cx + w + 200]
        # white gold with a warm halo of its own
        lit = np.dstack([1 - (1 - np.clip(rgb * 1.25, 0, 1)) * 0.55, k])
        lit[..., :3] *= k[..., None]
        near, far = np.clip(blur(k, 6) * 1.4, 0, 1) * 0.8, np.clip(blur(k, 19) * 1.15, 0, 1) * 0.78
        warm = over(np.dstack([near, near * 0.72, near * 0.24, near]), np.dstack([far, far * 0.5, far * 0.06, far]))
        save(f"rl_wa_n{i + 1}", over(lit, warm), DIAL)
    dim = gold[..., None]
    a[..., :3] = a[..., :3] * (1 - dim) + a[..., :3] * np.array([0.84, 0.74, 0.74]) * dim
    save("rl_wa_dial", a[8:-8, 8:-8], DIAL)
    # what is seen through its middle: deep under the train
    b = read("dial")
    b = b * smooth(r, 400, 392)[..., None]
    b[..., :3] = np.dstack([blur(b[..., i], 3) for i in range(3)]) * np.array([0.34, 0.3, 0.5])
    save("rl_wa_plate", b[412:-412, 412:-412], PLATE)


# ---- the movement ----
def train():
    for i, (name, teeth, out, gap) in enumerate((("gear_a", 28, 760, 673.7), ("gear_b", 18, 760, 653.8), ("gear_c", 12, 760, 619))):
        k = teeth * MODULE / (out + gap)
        a = read(name)
        if teeth == 18:  # painted with a gap on its right: the train is reckoned from a tooth there
            a = np.dstack([np.asarray(Image.fromarray(a[..., j]).rotate(180 / teeth, Image.BICUBIC)) for j in range(4)])
        save(f"rl_wa_gear{i}", shadow(a, 5 / k, 0.8, 40), k)


def spring():
    a = read("spring")[0:1502, 80:1582]
    # blued, as a watchmaker's is; its stone stays red
    x, y = grid(a, 751, 751)
    v = np.clip(a[..., :3].max(2) * 0.55 + a[..., 1] * 0.5, 0, 1)
    blue = np.dstack([np.clip(v * 1.7 - 1.2, 0, 1), np.clip(v * 1.5 - 0.72, 0, 1), np.clip(v * 1.2, 0, 1)]) * a[..., 3:]
    red = smooth(np.hypot(x, y), 118, 108)[..., None]
    a[..., :3] = a[..., :3] * red + np.minimum(blue, a[..., 3:]) * (1 - red)
    save("rl_wa_spring", shadow(a, 26, 0.7, 40), 0.0665)


def balance():
    # its rim: the round of the first case, the lower half and its mirror
    a = read("case")
    low = a[1316 : 1316 + 812, 797 - 812 + 15 : 797 + 812 - 15]
    ring = np.pad(np.concatenate([low[::-1], low]), ((0, 0), (15, 15), (0, 0)))
    sheet = np.zeros_like(ring)
    lay(sheet, read("spring")[0:1502, 80:1582], 812, 812, 0.7)
    lay(sheet, read("second")[330:1000], 812, 400, 0.9)
    lay(sheet, read("second")[330:1000][::-1], 812, 1224, 0.9)
    sheet = over(ring, sheet)
    lay(sheet, read("cap"), 812, 812, 0.9)
    save("rl_wa_balance", shadow(sheet, 90, 0.7, 40), 0.058)


# ---- the hands, the chain ----
def ruby(a):
    """the hand that leads: ruby enamel in a rim of its own gold, or it is lost over golden gears and numerals"""
    v = a[..., :3] @ np.array([0.45, 0.45, 0.1], np.float32) / np.maximum(a[..., 3], 1 / 255)
    stops, at = np.array([(44, 0, 14), (150, 4, 40), (236, 22, 62), (255, 92, 110), (255, 226, 226)], np.float32) / 255, (0.2, 0.55, 0.78, 0.93, 1)
    red = np.dstack([np.interp(v, at, stops[:, i]) for i in range(3)])
    deep = smooth(distance_transform_edt(a[..., 3] > 0.5), 9, 15)[..., None]
    a[..., :3] = a[..., :3] * (1 - deep) + red * a[..., 3:] * deep
    return a


def hands():
    for name, k in (("hour", HOUR), ("minute", MINUTE)):
        a, pad = read(name), round(8 / k)
        if name == "minute":
            # broader than it was painted: it is what the eye follows
            a = np.clip(np.dstack([np.asarray(Image.fromarray(a[..., i]).resize((round(a.shape[1] * 1.5), a.shape[0]), Image.LANCZOS)) for i in range(4)]), 0, 1)
            a = ruby(a)
        a = shadow(a, 5 / k, 0.95, pad)
        save(f"rl_wa_{name}", a, k)
        pivot = {"hour": 1419.2, "minute": 1526.6}[name]
        print("   its pivot", round((pivot + pad) * k, 1), "/", round(a.shape[0] * k))
    save("rl_wa_hub", shadow(read("cap"), 26, 0.7, 40), CAP)


def chain():
    a = read("chain")
    # two links of every kind longer than it was painted
    a = np.concatenate([a[: 2 * 277], a])
    save("rl_wa_chain", shadow(a, 14, 0.6, 16), CHAIN)


# ---- the light of speed: white, tinted where it is used, laid on ----
def light(name, half, k, size, colour=255):
    a = np.dstack([np.broadcast_to(np.float32(colour), (*k.shape, 3)), np.clip(k, 0, 1) * 255]).astype(np.uint8)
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
    # the trail behind the hand that leads: the game draws it together or out to any length
    # in its own colours: gold at the hand, then ruby, which over the sapphire dies away in violet. Thin gold over blue is mud: as long as it is gold it covers what is under it
    u = back / (335 / 360)
    at, fire = (0, 0.1, 0.28, 0.52, 0.78, 1), np.array([(255, 238, 160), (255, 182, 44), (255, 76, 40), (222, 16, 74), (140, 20, 150), (70, 40, 190)], np.float32)
    ramp = np.dstack([np.interp(u, at, fire[:, i]) for i in range(3)])
    thick = np.interp(u, at, (0.98, 0.96, 0.88, 0.72, 0.42, 0))
    light("rl_wa_sweep", 250, thick * edge * (0.34 + 0.66 * smooth(r, 0.54, 0.64)) * (1 - 0.06 * (1 + np.cos(r * 60))), 440, ramp)
    light("rl_wa_fan1", 250, np.clip(1 - back / (170 / 360), 0, 1) ** 1.5 * body * grain, 300)
    rng = np.random.default_rng(12)
    ray = np.zeros_like(a)
    for f in (3, 5, 7, 11, 17, 29, 43):
        ray += np.cos(a * f + rng.uniform(0, TAU)) / 7
    light("rl_wa_disc", 250, body * (0.26 + 0.74 * smooth(ray, -0.1, 0.55)) * grain, 300)
    # a gleam that runs round the polished rim
    t = np.abs((a + np.pi / 2 + np.pi) % TAU - np.pi)
    light("rl_wa_rim", 366, np.exp(-((t / 0.42) ** 2)) * np.exp(-(((r - 0.9) / 0.04) ** 2)) + 0.5 * np.exp(-((t / 0.2) ** 2)) * np.exp(-(((r - 0.9) / 0.055) ** 2)), 400)


if __name__ == "__main__":
    for make in (case, dial, train, spring, balance, hands, chain, lights):
        if len(sys.argv) < 3 or make.__name__ in sys.argv[2:]:
            make()
