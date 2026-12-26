# The velvet of the shows of «Барабаны» and the ribbon of a won video's buttons, in white silk and pale old gold: python3 tools/make-sale.py [name ...]   (numpy, Pillow, scipy)
# It reads the violet pictures as they were at the commit WAS, so it can be run again, and writes art/rl_velvet.png and art/rl_sc_btn2.png. The home's skin of them: tools/make-home.py.
import io
import pathlib
import subprocess
import sys
from importlib.machinery import SourceFileLoader

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_closing, binary_fill_holes, binary_opening, label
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


# ---- the cloth ----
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


# ---- the ribbon ----
FAN = SourceFileLoader("fan", str(ART.parent / "tools/make-fan.py")).load_module()
FINE = FAN.FINE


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


JOBS = {"ribbon": ribbon, "velvet": velvet}
if __name__ == "__main__":
    for job in sys.argv[1:] or JOBS:
        JOBS[job]()
