# The discount's stage of «Барабаны» in white enamel, silk and pale old gold: python3 tools/make-sale.py [name ...]   (numpy, Pillow, scipy, opencv)
# It reads the violet and ruby pictures as they were at the commit WAS, so it can be run again. What it makes, all in art/:
#   rl_sc_box, rl_sc_lid, rl_sc_open, rl_sc_lock, rl_sc_card, rl_sc_podium, rl_sl_plaque, rl_sl_tube, rl_cut, rl_sc_arch: the same things, recoloured;
#   rl_sc_btn, rl_sc_btns (dark glass with embers under it), rl_sc_btnd (cognac glass); rl_velvet: the curtain, honey; rl_sc_video: the clapper of a purchase; rl_sl_cross; rl_sl_blade, rl_tag;
#   rl_sc_back, rl_sc_floor: the hall; rl_sl_drape: its white silk by itself, the great fan opens between the two.
import io
import pathlib
import subprocess
import sys
from importlib.machinery import SourceFileLoader

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_closing, binary_dilation, binary_fill_holes, binary_opening, label
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
WAS = "b8c1a6a9"
HONEY = [(0, "#4f3a22"), (0.3, "#9c7d4f"), (0.63, "#d6bd8c"), (0.98, "#f1e2bf"), (1.38, "#fffaf0")]
SILK = [(0, "#5b4a36"), (0.12, "#8d7a5f"), (0.28, "#c4b394"), (0.45, "#e2d6bd"), (0.65, "#f4ecdc"), (1, "#fffdf8")]
NIGHT = [(0, "#140d08"), (0.3, "#2c1f15"), (0.6, "#4a3625"), (1, "#7d6144")]
CLOTH = [(0, "#1e140c"), (0.25, "#54402b"), (0.5, "#93775a"), (0.75, "#c9b08a"), (1, "#ecdcbb")]
EMBER = [(0, "#160d07"), (0.25, "#33211a"), (0.5, "#5a3f2b"), (0.75, "#94714a"), (1, "#dcc191")]
GLASS = [(0, "#3a2818"), (0.25, "#6b4f33"), (0.5, "#97774f"), (0.72, "#bf9f72"), (0.9, "#e2cda4"), (1, "#faf2de")]
SATIN = [(0, "#564431"), (0.2, "#8a7355"), (0.42, "#bda683"), (0.62, "#dac8a7"), (0.82, "#ede2cb"), (1, "#faf5ea")]
WALL = [(0, "#2a2018"), (0.2, "#4d3e31"), (0.45, "#806d5a"), (0.7, "#b3a18a"), (1, "#e6dac6")]


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


# old gold, paler and quieter than the lettering: the eye goes to the words, the price and the button
CHAMPAGNE = [(0, "#23170d"), (0.22, "#5b4329"), (0.45, "#9a7a4c"), (0.65, "#c6a873"), (0.82, "#e3cda0"), (1, "#faf0da")]


def calm(a, much=0.74):
    """what is gold in the picture goes over to champagne, each spot as light as it was"""
    r, b = a[..., 0], a[..., 2]
    k = much * np.clip((r - b) / np.maximum(r, 1) * 1.7 - 0.25, 0, 1)
    put(a, k, ramp(np.clip((0.4 * r + 0.5 * a[..., 1] + 0.1 * b) / 255 * 1.02, 0, 1), CHAMPAGNE))
    return a


def was(name):
    raw = subprocess.run(["git", "show", f"{WAS}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)


def save(a, name):
    a = calm(np.clip(a, 0, 255))
    a[a[..., 3] < 1] = 0
    Image.fromarray(np.uint8(a)).save(ART / f"{name}.png", optimize=True)


def light(a):
    return (0.35 * a[..., 0] + 0.35 * a[..., 1] + 0.3 * a[..., 2]) / 255


def violet(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return np.clip((b - g - 6) / 14, 0, 1) * np.clip((b - r * 0.72) / (8 + b * 0.12), 0, 1)


def ruby(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    red = np.clip((r - g * 1.6 - 18) / 40, 0, 1) * np.clip((b - g * 0.5 + 2) / 16, 0, 1)
    return np.maximum(red, np.clip((b - g - 3) / 10, 0, 1) * np.clip((r - g - 8) / 14, 0, 1)) * (1 - violet(a))


def put(a, k, colour):
    a[..., :3] = a[..., :3] * (1 - k[..., None]) + colour * k[..., None]


def stones(a):
    """every ruby whole, with its pink lights and its darkest facets, in honey; its own light and dark stretched over all of it"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    k = binary_closing(np.pad(ruby(a) > 0.35, 9), iterations=5)[9:-9, 9:-9]
    k = binary_opening(binary_fill_holes(k), iterations=2)
    # the gold that the closing has caught is left alone
    k = k & ~((g > b * 1.9 + 26) & (r > 120) & (ruby(a) < 0.05))
    v = (r * 0.55 + g * 0.8 + b * 0.35) / 255
    parts, n = label(k)
    out = np.zeros_like(v)
    for i in range(1, n + 1):
        at = parts == i
        if at.sum() > 60:
            lo, hi = np.percentile(v[at], [3, 98])
            out[at] = np.clip((v[at] - lo) / max(hi - lo, 0.05), 0, 1.15) ** 0.62 * 1.2 + 0.1
        else:
            k[at] = False
    put(a, blur(k * 1.0, 0.7), ramp(out, HONEY))
    # what is still red in the shade round a stone is brown
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    put(a, np.clip((r - g * 2.3 - 16) / 24, 0, 1) * np.clip((b - g * 0.42) / 8, 0, 1), ramp(v * 0.9, HONEY))


def box(shape, x0, y0, x1, y1, r, soft=1.0):
    im = Image.new("L", (shape[1] * 2, shape[0] * 2), 0)
    ImageDraw.Draw(im).rounded_rectangle([x0 * 2, y0 * 2, x1 * 2, y1 * 2], r * 2, fill=255)
    return blur(np.asarray(im.resize((shape[1], shape[0]), Image.LANCZOS)) / 255, soft)


def smooth(v, lo, hi):
    u = np.clip((v - lo) / (hi - lo), 0, 1)
    return u * u * (3 - 2 * u)


def enamel(a, v, base=0.7, wide=16, deep=9.0):
    """white enamel for what `v` covers: its form out of the picture's own light, a soft shade where it meets the gold"""
    l, m = light(a), (v > 0.5) * 1.0
    near = blur(l * m, wide) / np.maximum(blur(m, wide), 0.03)
    lo, hi = np.percentile(near[m > 0], [5, 97])
    form = np.clip((near - lo) / max(hi - lo, 1e-3), 0, 1)
    rim = np.exp(-edt(m) / deep)
    return ramp(np.clip(base - 0.26 + 0.42 * form + (l - near) * 1.5 - 0.42 * rim, 0.1, 1), SILK)


def night(a, k=1.9, add=0.0):
    return ramp(np.clip(light(a) * k + add, 0, 1), NIGHT)


# ---- the chest ----
def chest():
    a = was("rl_sc_box")
    v = violet(a)
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    mouth = blur((y < 104) * 1.0, 1)  # its inside
    shield = blur(((np.abs(x - 330) < 82) & (y > 128) & (y < 300)) * 1.0, 1)
    white = enamel(a, v * (y >= 104) * 1.0)
    dark = ramp(np.clip(light(a) * 2.6 + 0.1, 0, 0.8), CLOTH)
    k = np.clip(mouth, 0, 1)[..., None]
    c = white * (1 - k) + dark * k
    k = shield[..., None]
    c = c * (1 - k) + night(a, 2.2) * k
    put(a, v, c)
    stones(a)
    save(a, "rl_sc_box")

    a = was("rl_sc_lid")
    v = violet(a)
    put(a, v, enamel(a, v, 0.74, 22, 12))
    stones(a)
    save(a, "rl_sc_lid")

    a = was("rl_sc_open")
    v, l = violet(a), light(a)
    m = v > 0.5
    lo, hi = np.percentile(l[m], [2, 98])
    put(a, v, ramp(np.clip(0.16 + 0.7 * np.clip((l - lo) / (hi - lo), 0, 1) ** 0.75 - 0.25 * np.exp(-edt(m) / 14), 0, 1), SILK))
    stones(a)
    save(a, "rl_sc_open")

    a = was("rl_sc_lock")
    put(a, violet(a), night(a, 2.4))
    stones(a)
    save(a, "rl_sc_lock")

    a = was("rl_sc_card")
    v = violet(a)
    put(a, v, enamel(a, v, 0.8, 8, 4))
    stones(a)
    save(a, "rl_sc_card")


# ---- the podium and its window ----
def podium():
    a = was("rl_sc_podium")
    v = violet(a)
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    put(a, v, enamel(a, v, 0.72, 26, 12))
    # honey light lies on its top
    top = v * np.exp(-(((x - 677) / 420) ** 2 + ((y - 92) / 46) ** 2)) * (y < 180)
    put(a, top * 0.35, np.array([245, 226, 190.0]))
    stones(a)
    save(a, "rl_sc_podium")

    a = was("rl_sl_plaque")
    v = violet(a)
    m = v > 0.5
    d = edt(m)
    h, w = v.shape
    y, x = np.mgrid[0:h, 0:w]
    glow = np.exp(-(((x - w / 2) / 420) ** 2 + ((y - h / 2) / 110) ** 2))
    put(a, v, ramp(0.1 + 0.36 * glow - 0.12 * np.exp(-d / 12) + 0.12 * np.exp(-(((y - 62) / 9) ** 2)) * np.clip(d / 30, 0, 1), NIGHT))
    stones(a)
    save(a, "rl_sl_plaque")

    a = was("rl_sl_tube")
    put(a, violet(a), night(a, 1.5))
    save(a, "rl_sl_tube")

    a = was("rl_cut")
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    red = np.clip((r - g * 1.6 - 10) / 40, 0, 1)
    lum = np.clip(r / 255, 0, 1)
    put(a, red, ramp(np.clip(lum * 1.1 - 0.05, 0, 1), [(0, "#7a2c04"), (0.5, "#d96a0c"), (0.85, "#ff9d2e"), (1, "#ffe2a0")]))
    save(a, "rl_cut")

    a = was("rl_sc_arch")
    v = violet(a)
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    middle = blur(((x > 215) & (x < 955)) * 1.0, 6)[..., None]
    silk = ramp(np.clip(blur(light(a), 0.6) * 2.6 - 0.02, 0, 1), SILK)
    put(a, v, silk * (1 - middle) + night(a, 1.6) * middle)
    # what is dark violet and nearly black is brown
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    put(a, np.clip((b - g - 4) / 8, 0, 1) * np.clip((b - r * 0.5) / 8, 0, 1), night(a, 1.6))
    stones(a)
    save(a, "rl_sc_arch")


# ---- buttons ----
def buttons():
    for name, glass in (("rl_sc_btn", True), ("rl_sc_btns", True), ("rl_sc_btnd", False)):
        a = was(name)
        m = binary_fill_holes(violet(a) > 0.5)
        v = np.maximum(violet(a), blur(m * 1.0, 0.6) * m)
        h, w = v.shape
        d = edt(m)
        ys = np.where(m.any(1))[0]
        u = (np.mgrid[0:h, 0:w][0] - ys[0]) / (ys[-1] - ys[0])
        shine = np.exp(-(((u - 0.19) / 0.08) ** 2)) * smooth(d, 14, 40)
        x = np.mgrid[0:h, 0:w][1]
        glow = np.exp(-(((x - w / 2) / (w * 0.32)) ** 2)) * smooth(u, 0.35, 1.05)
        if glass:
            # dark as the window of the price, with embers under it: the gold letters burn on it
            c = ramp(np.clip(0.3 - 0.2 * smooth(u, 0.1, 0.55) + 0.62 * glow + 0.7 * shine - 0.2 * np.exp(-d / 7), 0, 1), EMBER)
        else:
            c = ramp(np.clip(0.29 - 0.15 * smooth(u, 0.2, 0.55) + 0.2 * smooth(u, 0.6, 1) + 0.24 * shine - 0.3 * np.exp(-d / 6), 0, 1), GLASS)
        put(a, v, c)
        stones(a)
        save(a, name)
    a = was("cx_base")
    v = np.maximum(violet(a), ruby(a))
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    v = np.maximum(v, np.clip((b - g * 1.05 - 4) / 12, 0, 1))
    l = np.clip(light(a) * 1.0, 0, 1)
    m = v > 0.5
    lo, hi = np.percentile(l[m], [2, 99])
    put(a, v, ramp(np.clip(0.3 + 0.72 * (l - lo) / (hi - lo), 0, 1), GLASS))
    # the cross itself, cream in a brown edge
    x = Image.fromarray(np.uint8(was("cx_x"))).resize((round(a.shape[1] * 0.42),) * 2, Image.LANCZOS)
    k = np.asarray(x).astype(float)[..., 3] / 255
    p = (a.shape[0] - k.shape[0]) // 2
    k = np.pad(k, ((p, a.shape[0] - k.shape[0] - p), (p, a.shape[1] - k.shape[1] - p)))
    n = a.shape[0] / 180
    put(a, np.clip(blur(np.roll(k, round(4 * n), 0), 4 * n) * 0.9, 0, 1), np.array([70, 28, 4.0]))
    put(a, np.clip(blur(k, 2.2 * n) * 4, 0, 1), np.array([92, 40, 6.0]))
    yy = np.linspace(-1, 1, a.shape[0])[:, None] * np.ones((1, a.shape[1]))
    put(a, k, ramp(0.86 - 0.5 * yy, SILK))
    save(a, "rl_sl_cross")
    a = was("rl_fm_video")
    v = np.maximum(violet(a), ruby(a))
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    v = np.maximum(v, np.clip((b - g * 1.05 - 4) / 12, 0, 1))
    put(a, v, ramp(np.clip((r * 0.5 + g * 0.3 + b * 0.45) / 255, 0, 1.3), HONEY))
    save(a, "rl_sc_video")


# ---- cloth and the hall ----
def drape():
    """the right one of the hall's two: cut out along its light edge"""
    a = was("rl_sc_back")[:, 684:]
    h, w = a.shape[:2]
    line = [(0, -20), (684, -20), (690, 30), (712, 78), (745, 118), (800, 158), (850, 190), (868, 199), (885, 300), (905, 400), (930, 500), (965, 600), (1015, 700), (1060, 780), (1090, 824), (1085, 850), (1090, 880), (1100, 893), (1080, 925), (1078, 950), (1080, 975), (1088, 990), (1075, 1030), (1055, 1110), (1040, 1180), (1025, 1270), (1010, 1370), (990, 1500), (958, 1640), (944, 1660), (926, 1708), (970, 1738), (1030, 1768), (1098, 1780), (1083, 1802), (1098, 1830), (1300, 1830), (1300, -20)]
    at = [((x - 600) / 2.1176, y / 2.1176) for x, y in line[1:]]
    im = Image.new("L", (w * 4, h * 4), 0)
    ImageDraw.Draw(im).polygon([(x * 4, y * 4) for x, y in at], fill=255)
    near = np.asarray(im.resize((w, h), Image.LANCZOS)) > 127
    out, inn = edt(~near), edt(near)
    # what lies within a few px of the line is told by the picture itself
    seed = np.full((h, w), cv2.GC_PR_FGD, np.uint8)
    seed[~near] = cv2.GC_PR_BGD
    seed[inn > 7] = cv2.GC_FGD
    seed[out > 6] = cv2.GC_BGD
    rgb = np.uint8(np.clip(a[..., :3] * 1.5, 0, 255))
    cv2.grabCut(rgb[..., ::-1].copy(), seed, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    k = binary_fill_holes(np.isin(seed, (cv2.GC_FGD, cv2.GC_PR_FGD)))
    k = binary_opening(np.pad(k, 6, "edge"), iterations=2)[6:-6, 6:-6]
    return a, k


def hall():
    a, k = drape()
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    v, l = violet(a), light(a)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    gold = np.clip((g - b * 1.02 - 6) / 20, 0, 1) * np.clip((r - 60) / 40, 0, 1)
    m = k & (gold < 0.5)
    fold = np.clip((l - 0.03) / 0.5, 0, 1) ** 0.72
    # the shade under the swag's fringe and round the knot stays, but warm
    silk = ramp(np.clip(0.08 + 0.92 * fold, 0, 1), SILK)
    d = a.copy()
    gem = np.hypot((x - 252.5) / 23, (y - 446.5) / 28) < 1
    put(d, np.maximum(v, 1 - gold) * (m & ~gem), silk)
    s = a.copy()
    stones(s)
    d[gem] = s[gem]
    soft = np.clip(blur(k * 1.0, 0.9) * 1.7 - 0.62, 0, 1)
    d[..., 3] = 255 * soft
    save(d, "rl_sl_drape")

    # the wall: its right half, without the drape and the painted beam, and the same mirrored
    a = was("rl_sc_back")
    H, W = a.shape[:2]
    half = W // 2
    r = a[:, W - half:, :3].copy()
    hole = np.zeros((H, half), bool)
    hole[:, half - w:] = binary_dilation(k, iterations=9)
    seen = ~hole
    fill = np.zeros_like(r)
    for wide in (14, 45, 130):
        t = blur(seen * 1.0, wide)[..., None]
        f = np.stack([blur(r[..., i] * seen, wide) for i in range(3)], -1) / np.maximum(t, 1e-4)
        fill = np.where((fill == 0) & (t > 0.04), f, fill)
    near = blur(hole * 1.0, 3)[..., None]
    r = r * (1 - near) + fill * near
    wall = np.concatenate([r[:, ::-1], r], 1)
    y, x = np.mgrid[0:H, 0:wall.shape[1]]
    l = (0.35 * wall[..., 0] + 0.35 * wall[..., 1] + 0.3 * wall[..., 2]) / 255
    base = blur(l, 34)
    relief = np.clip((l - base) * 3.2, -0.3, 0.42)
    lit = np.exp(-(((x - half) / 360) ** 2 + ((y - 520) / 330) ** 2))
    v = 0.34 + 0.3 * lit + 0.8 * relief - 0.14 * np.exp(-y / 70)
    below = smooth(y, 742, 760)
    v = v * (1 - below) + below * (0.26 + 0.3 * np.exp(-((x - half) / 330) ** 2) + (l - base) * 2)
    out = np.dstack([ramp(np.clip(v, 0, 1), WALL), np.full(v.shape, 255.0)])
    # a damask in the cloth of the wall: lozenges with a small lily
    save(out, "rl_sc_back")

    a = was("rl_sc_floor")
    l = light(a)
    H, W = l.shape
    l = (l + l[:, ::-1]) / 2
    y, x = np.mgrid[0:H, 0:W]
    base = blur(l, 30)
    v = 0.2 + 0.45 * base + (l - base) * 1.4 + 0.1 * np.exp(-(((x - W / 2) / 300) ** 2)) * (1 - y / H)
    save(np.dstack([ramp(np.clip(v, 0, 1), WALL), np.full(v.shape, 255.0)]), "rl_sc_floor")


def velvet():
    a = was("rl_velvet")
    v, l = violet(a), light(a)
    m = v > 0.5
    lo, hi = np.percentile(l[m], [1, 99])
    l = np.clip((l - lo) / (hi - lo), 0, 1.2)
    # satin, not velvet: the thread's thin lights are drawn wide and soft, the damask stays in it
    soft = np.stack([blur(l, (6, s)) for s in (3, 8)]).mean(0)
    k = np.clip(0.2 + 0.85 * soft ** 0.8 + 0.28 * (l - blur(l, 3)), 0, 1)
    x = np.arange(a.shape[1])[None, :] * np.ones((a.shape[0], 1))
    # the cloth up to its braid; between the braid's leaves it is dark
    put(a, (x < 528) * 1.0, ramp((0.9 - 0.13 * np.sin(x / 528 * np.pi * 2 * 3 + 0.8 * np.sin(np.arange(a.shape[0])[:, None] / a.shape[0] * 2 * np.pi))) * k * (1 - 0.5 * np.exp(-(528 - x) / 9) * (x < 528)), SATIN))
    put(a, v * (x >= 528), ramp(0.15 + 0.3 * l, NIGHT))
    save(a, "rl_velvet")


# ---- the sign and the ribbon ----
FAN = SourceFileLoader("fan", str(ART.parent / "tools/make-fan.py")).load_module()
FINE = FAN.FINE


def pleats(X, Y, cx, cy, edge, step, seed):
    """white silk in pleats that run out from the point cx, cy; `edge`: how far it is to the hem, px. Its light, 0..1"""
    turn = np.arctan2(X - cx, Y - cy)
    u = turn / step
    in_pleat = u - np.floor(u)
    noise = np.random.default_rng(seed).normal(0, 1, 4000)
    fibre = np.interp((turn + 3) * 420, np.arange(4000), blur(noise, 1.4))
    lit = 0.7 + 0.24 * np.sin(in_pleat * np.pi * 0.92 + 0.15) - 0.3 * smooth(in_pleat, 0.72, 1) + 0.03 * fibre
    lit = lit + 0.1 * np.exp(-(((in_pleat - 0.3) / 0.12) ** 2))
    return lit - 0.12 * np.exp(-edge / 16)


def canopy():
    """the sign: the gold arch of lamps with its crown, and under it, where the violet glass was, a canopy of pleated silk with a lobed gold hem"""
    a = was("rl_sc_sign")
    h, w = a.shape[:2]
    more = 96
    a = np.pad(a, ((0, more), (0, 0), (0, 0)))
    h += more
    # the glass, its gold frame and the bar under it go
    gone = np.maximum.reduce([box((h, w), 200, 222, 1311, 468, 118, 0.5), box((h, w), 196, 460, 1315, h + 40, 2, 0.5), box((h, w), 197, 392, 1314, h + 40, 2, 0.5)])
    y, x = np.mgrid[0:h, 0:w]
    a[..., 3] *= 1 - np.clip(gone * 1.3, 0, 1)
    stones(a)
    Yp, X = np.mgrid[0:h * FINE, 0:w * FINE].astype(float) / FINE
    cx, cy, step = 755.5, -1500.0, 0.0405
    turn = np.arctan2(X - cx, Yp - cy)
    R = np.hypot(X - cx, Yp - cy)
    # the hem: a lobe to every pleat, hung on an arc
    lobe = np.abs((turn / step) - np.floor(turn / step) - 0.5) * 2
    hem = 1966 + 28 * np.sqrt(np.clip(1 - lobe**2, 0, 1))
    mine = (R < hem) & (Yp > 208 + smooth(np.abs(X - cx), 470, 590) * 40) & (np.abs(X - cx) < 572)
    d = edt(np.pad(mine, ((60, 1), (1, 1)), mode="constant", constant_values=((True, False), (False, False))))[60:-1, 1:-1] / FINE
    s = np.zeros((*X.shape, 4))
    on = lambda k: np.clip(k * FINE, 0, 1)
    lit = pleats(X, Yp, cx, cy, d, step, 5)
    # the shade under the arch of lamps
    lit -= 0.42 * (1 - smooth(Yp, 200, 268)) + 0.16 * (np.abs(X - cx) / 560) ** 4
    FAN.put(s, on(d), FAN.DARK)
    FAN.put(s, on(d - 1.5), FAN.ramp(np.clip(lit, 0, 1), SILK))
    warm = np.exp(-(((Yp - 206) / 40) ** 2)) * 0.35
    FAN.put(s, on(d - 1.5) * warm, np.array([205, 178, 138.0]))
    low = smooth(R, 1890, 1930)
    FAN.put(s, on(1.6 - np.abs(d - 23)) * low, FAN.relief(np.sqrt(np.clip(1 - ((d - 23) / 1.6) ** 2, 0, 1)) * 2.6, 0.3))
    rim = on(d - 1.5) * on(17 - d) * np.maximum(low, 0)
    height = np.maximum(FAN.tube(d, 1.5, 9), FAN.tube(d, 10, 17)) + 0.4
    FAN.put(s, rim, FAN.relief(height * 1.45, 0.5))
    s[..., 3] = 255 * on(d)
    for i in range(-7, 7):
        t = (i + 0.5) * step
        # a drop of champagne hangs in every lobe
        gx, gy = cx + np.sin(t) * 1977, cy + np.cos(t) * 1977
        FAN.gem(s, gx, -gy, 9.5, i + 20, (X, -Yp))
    small = np.asarray(Image.fromarray(np.uint8(np.clip(s, 0, 255))).convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")).astype(float)
    k = blur(a[..., 3], 7) * 0.75
    k = np.roll(k, 7, 0) * (small[..., 3] / 255)
    put(small, np.clip(k / 255, 0, 1), np.array([70, 32, 6.0]))
    out = over(small, a)
    # a tassel of the hall's drapes hangs at both ends, where the frame was
    t, _ = drape()
    t = t[478:620, 216:294].copy()
    # the second cord beside it goes
    t[:34, 51:] = 0
    t[34:66, 66:] = 0
    r, g, b = t[..., 0], t[..., 1], t[..., 2]
    t[..., 3] = 255 * np.clip(blur((binary_fill_holes(np.clip((g - b * 1.02 - 6) / 20, 0, 1) * np.clip((r - 60) / 40, 0, 1) > 0.5)) * 1.0, 0.7) * 1.6 - 0.4, 0, 1)
    im = Image.fromarray(np.uint8(np.clip(t, 0, 255))).convert("RGBa").resize((round(t.shape[1] * 1.3), round(t.shape[0] * 1.3)), Image.LANCZOS).convert("RGBA")
    full = Image.fromarray(np.uint8(np.clip(out, 0, 255)))
    for x0 in (204, 1307):
        full.alpha_composite(im, (x0 - 54, 392))
    save(np.asarray(full).astype(float), "rl_sc_sign")


def over(under, top):
    x, y = top[..., 3:] / 255, under[..., 3:] / 255
    full = x + y * (1 - x)
    return np.dstack([(top[..., :3] * x + under[..., :3] * y * (1 - x)) / np.maximum(full, 1e-4), full * 255])


def ribbon():
    """a band of white satin with gold edges, its ends folded back and cut like a swallow's tail"""
    w, h = 1064, 196
    Yp, X = np.mgrid[0:h * FINE, 0:w * FINE].astype(float) / FINE
    on = lambda k: np.clip(k * FINE, 0, 1)
    c = np.zeros((*X.shape, 4))
    side = np.abs(X - w / 2)

    def sheet(y, mid, half, mask, bright):
        d = edt(mask) / FINE
        v = (y - mid) / half
        fibre = np.interp(Yp, np.arange(h), blur(np.random.default_rng(9).normal(0, 1, h), 0.8))
        lit = bright + 0.16 * np.exp(-(((v + 0.42) / 0.26) ** 2)) - 0.2 * smooth(v, 0.1, 1) + 0.09 * np.exp(-(((v - 0.86) / 0.12) ** 2)) + 0.012 * fibre
        s = np.zeros((*X.shape, 4))
        FAN.put(s, on(d), FAN.DARK)
        FAN.put(s, on(d - 1.4), FAN.ramp(np.clip(lit, 0, 1), SILK))
        e = half - np.abs(y - mid)
        rail = on(d - 1.4) * on(11 - e)
        FAN.put(s, rail, FAN.relief((FAN.tube(e, 1.4, 11)) * 1.5, 0.5))
        FAN.put(s, on(d - 1.4) * on(1.5 - np.abs(e - 19)), FAN.relief(np.sqrt(np.clip(1 - ((e - 19) / 1.5) ** 2, 0, 1)) * 2.4, 0.3))
        s[..., 3] = 255 * on(d)
        return s

    # the tails: lower, darker, waved
    wave = 5 * np.sin((side - 410) / 26)
    mid, half = 112 + wave, 60
    out = 526 - 44 * (1 - np.clip(np.abs(Yp - mid) / half, 0, 1))
    tail = (side > 396) & (side < out) & (np.abs(Yp - mid) < half)
    t = sheet(Yp, mid, half, tail, 0.6)
    FAN.put(t, 0.62 * np.exp(-np.clip(side - 452, 0, 999) / 17) * (t[..., 3] > 0), FAN.DARK * 2)
    # the fold behind the band
    y0 = 78 + 66
    fold = (side > 396) & (side < 462) & (Yp > y0 - 12) & (Yp < y0 + (462 - side) * 0.42)
    f = np.zeros_like(c)
    fd = edt(fold) / FINE
    FAN.put(f, on(fd), FAN.DARK)
    FAN.put(f, on(fd - 1.2), np.array([122, 74, 26.0]))
    f[..., 3] = 255 * on(fd)
    band = (side < 462) & (np.abs(Yp - 78) < 66)
    b = sheet(Yp, 78.0, 66.0, band, 0.82)
    roll = np.exp(-((side - 462) / 16) ** 2)
    FAN.put(b, 0.4 * roll * (b[..., 3] > 0), FAN.DARK * 3)
    FAN.put(b, 0.5 * np.exp(-((side / 380) ** 4)) * (np.abs(Yp - 78) < 46) * np.exp(-(((Yp - 82) / 34) ** 4)) * (b[..., 3] > 0), np.array([233, 220, 192.0]))
    FAN.put(b, 0.3 * np.exp(-(((side - 428) / 9) ** 2)) * (b[..., 3] > 0), np.array([255, 255, 255.0]))
    c = over(over(t, f), b)
    im = np.asarray(Image.fromarray(np.uint8(np.clip(c, 0, 255))).convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")).astype(float)
    k = np.roll(blur(im[..., 3], 5) * 0.55, 6, 0)
    save(over(np.dstack([np.broadcast_to(FAN.DARK, (h, w, 3)), k]), im), "rl_sc_btn2")


def fans():
    """the fans of make-fan.py in the same quiet gold"""
    for name in ("rl_sl_blade", "rl_tag"):
        a = was(name)
        # the enamel loses its amber foot: only its lightness stays
        grey = a[..., :3] @ np.array([0.35, 0.5, 0.15])
        sat = (a[..., 0] - a[..., 2]) / np.maximum(a[..., 0], 1)
        put(a, 0.8 * smooth(grey, 120, 175) * smooth(sat, 0.05, 0.3), np.stack([grey * 1.03, grey * 0.985, grey * 0.9], -1).clip(0, 255))
        save(a, name)


JOBS = {"fans": fans, "canopy": canopy, "ribbon": ribbon, "chest": chest, "podium": podium, "buttons": buttons, "velvet": velvet, "hall": hall}
if __name__ == "__main__":
    for job in sys.argv[1:] or JOBS:
        JOBS[job]()
