# The ornaments of the big win of «Барабаны» in white enamel, honey and champagne stones: python3 tools/make-big.py   (numpy, Pillow, scipy)
# It reads the violet and ruby pictures as they were, from the commit WAS, so it can be run again. What it makes, all in art/:
#   rl_bw_plate, rl_bw_case (the grand frame: silk drapes, no painted crown: the real one falls), rl_bw_crown: white and honey, the numbers' field dark;
#   rl_bw_board (the panel of «СУПЕРПРИЗ!») and rl_bw_scroll (beside «ДА!»): apart from the letters, they move by themselves;
#   rl_bw_t*, rl_bw_d*: the letters alone, their enamel chocolate; rl_bw_h*: the light in each word's shape; rl_bw_cloth: the honey cloth behind it all.
import io
import pathlib
import subprocess

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_fill_holes, label
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
WAS = "b66e2cfa9"
HONEY = [(0, "#5e2e06"), (0.3, "#b4701a"), (0.63, "#eab652"), (0.98, "#ffdf92"), (1.38, "#fff8dc")]
SILK = [(0, "#5f4322"), (0.12, "#93703f"), (0.28, "#cfb37e"), (0.45, "#eddcb6"), (0.65, "#faf1dc"), (1, "#ffffff")]
CHOCO = [(0, "#140701"), (0.3, "#3a1a07"), (0.6, "#6d3a12"), (1, "#b87a34")]
NIGHT = [(0, "#120601"), (0.3, "#2f1605"), (0.6, "#52290b"), (1, "#8a4d18")]
CLOTH = [(0, "#1d0b01"), (0.25, "#5e300a"), (0.5, "#a4621c"), (0.75, "#dc9f45"), (1, "#f8d58c")]
GOLD = [(0, "#5a2404"), (0.3, "#b9650c"), (0.55, "#f3a81c"), (0.8, "#ffd451"), (1, "#fff4b8")]


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


def was(name):
    raw = subprocess.run(["git", "show", f"{WAS}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)


def save(a, name):
    a = np.clip(a, 0, 255)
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
    put(a, ruby(a), ramp(np.clip((a[..., 0] * 0.8 + a[..., 1] * 0.5 + a[..., 2] * 0.3) / 255, 0, 1.6), HONEY))


def box(shape, x0, y0, x1, y1, r, soft=1.0):
    im = Image.new("L", (shape[1] * 2, shape[0] * 2), 0)
    ImageDraw.Draw(im).rounded_rectangle([x0 * 2, y0 * 2, x1 * 2, y1 * 2], r * 2, fill=255)
    return blur(np.asarray(im.resize((shape[1], shape[0]), Image.LANCZOS)) / 255, soft)


def lay(under, over):
    """one picture over another, both with their own clearness"""
    a, b = over[..., 3:] / 255, under[..., 3:] / 255
    full = a + b * (1 - a)
    return np.dstack([(over[..., :3] * a + under[..., :3] * b * (1 - a)) / np.maximum(full, 1e-4), full * 255])


def chocolate(a):
    put(a, violet(a), ramp(np.clip(light(a) * 1.5, 0, 1), CHOCO))


def plate():
    a = was("rl_bw_plate")
    v, l = violet(a), light(a)
    inner = box(v.shape, 84, 160, 942, 402, 34, 0.6)
    field = ramp(np.clip(l * 1.9, 0, 1), NIGHT)
    y = np.mgrid[0:v.shape[0], 0:v.shape[1]][0]
    near = blur(l * (v > 0.5), 9) / np.maximum(blur((v > 0.5) * 1.0, 9), 0.05)
    rim = ramp(np.clip(0.62 + (l - near) * 2.2 - (y - 280) / 2600 + np.clip(l - 0.16, 0, 1), 0, 1), SILK)
    put(a, v, field * inner[..., None] + rim * (1 - inner[..., None]))
    stones(a)
    save(a, "rl_bw_plate")


def case():
    a = was("rl_bw_case")
    v, l = violet(a), light(a)
    h, w = v.shape
    y, x = np.mgrid[0:h, 0:w]
    # the opening: what is violet and lies between the two drapes, under the swags
    side = np.interp(y, [280, 330, 400, 470, 560, 640, 720, 800, 900], [262, 250, 215, 165, 152, 172, 205, 235, 260])
    top = np.interp(np.abs(x - w / 2), [0, 420, 470, 520, 560, 800], [290, 330, 322, 305, 300, 300])
    inner = blur(((x > side) & (x < w - side) & (y > top - 24)) * 1.0, 1.2)
    drape = np.clip(blur(l, 0.6) * 2.5 - 0.02, 0, 1)
    put(a, v, ramp(np.clip(l * 1.9, 0, 1), NIGHT) * inner[..., None] + ramp(drape, SILK) * (1 - inner[..., None]))
    stones(a)
    # the great stone of the foot is nearly all shadow: it is cut anew from its own light
    k = blur((np.hypot((x - 777) / 52, (y - 896) / 60) < 1) * 1.0, 1)
    put(a, k, ramp(np.clip(l * 1.7 + 0.1, 0, 1.2), HONEY))
    # the painted crown goes (the board of the title stands there): a gold bar goes on where it stood
    far = np.abs(x - w / 2)
    a[..., 3] *= 1 - blur(((far < 322) & (y < 258)) * 1.0, 1)
    # what is left of the crown's foot under the bar becomes the field
    foot = blur(((far < 226) & (y > 250) & (y < 345)) * 1.0, 3) * (y > 240)
    put(a, foot, ramp(np.full(v.shape, 0.24), NIGHT))
    a[..., 3] = np.maximum(a[..., 3], foot * 255)
    u = (y - 246) / 21
    bar = np.zeros((h, w, 4))
    bar[..., :3] = ramp(np.clip(0.62 - 0.5 * u - 0.35 * np.exp(-(((u - 0.1) / 0.16) ** 2)) + 0.35 * np.exp(-(((u + 0.55) / 0.2) ** 2)), 0, 1), GOLD)
    bar[..., 3] = np.clip((1 - np.abs(u)) * 21, 0, 1) * np.clip((330 - far) / 3, 0, 1) * 255
    save(lay(a, bar), "rl_bw_case")


def crown():
    a = was("rl_bw_crown")
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    red = np.clip((r - g * 2.1 - 14) / 24, 0, 1) * np.clip((r - b * 1.2) / 12, 0, 1)
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    # the velvet of the cap is one large red piece; the stones are small and stand on the gold
    cap = red * ((y > 85) & (y < 215) & (np.hypot((x - 247) / 56, (y - 150) / 66) > 1))
    silk = ramp(np.clip(r / 255 * 0.95, 0, 1), SILK)
    put(a, blur(cap, 0.5), silk)
    stones(a)
    save(a, "rl_bw_crown")


def board():
    """the ornament with a panel of its own let into it, over where the letters were"""
    a = was("rl_bw_t2")
    shape = a.shape[:2]
    x0, y0, x1, y1, r = 112, 300, 1454, 556, 66
    put(a, violet(a), ramp(np.clip(light(a) * 1.9, 0, 1), NIGHT))
    stones(a)
    d = edt(box(shape, x0, y0, x1, y1, r, 0.1) > 0.5)
    p = np.zeros((*shape, 4))
    y, x = np.mgrid[0:shape[0], 0:shape[1]]
    slope = (y - (y0 + y1) / 2) / (y1 - y0)
    glow = np.exp(-(((x - (x0 + x1) / 2) / 560) ** 2 + ((y - y0 - 70) / 130) ** 2))
    p[..., :3] = ramp(0.16 + 0.34 * glow - 0.1 * np.exp(-((d - 40) / 12) ** 2), NIGHT)
    rail = lambda lo, hi: np.clip(d - lo, 0, 1) * np.clip(hi - d, 0, 1)
    ridge = lambda lo, hi: np.sin(np.clip((d - lo) / (hi - lo), 0, 1) * np.pi)
    put(p, rail(0, 12), ramp(0.25 + 0.6 * ridge(0, 12) - 0.25 * slope, GOLD))
    put(p, rail(11, 31), ramp(0.78 - 0.16 * slope - 0.4 * np.exp(-((d - 11) / 4) ** 2), SILK))
    put(p, rail(30, 39), ramp(0.25 + 0.6 * ridge(30, 39) + 0.25 * slope, GOLD))
    p[..., 3] = np.clip(d, 0, 1) * 255
    save(lay(a, p), "rl_bw_board")


def scroll():
    """the left one of the two beside «ДА!»; the right one is the same picture turned over"""
    a = was("rl_bw_t1c")[:, :330]
    stones(a)
    parts, _ = label(a[..., 3] > 40)
    on = parts == parts[150, 200]
    # the letter's foot touches it: it is cut off along the leaf's edge
    x = np.mgrid[0:a.shape[0], 0:a.shape[1]][1]
    y = np.mgrid[0:a.shape[0], 0:a.shape[1]][0]
    letter = x > np.interp(y, [0, 185, 205, 240, 260, 300, 449], [330, 330, 306, 300, 298, 292, 292])
    a[..., 3] *= blur((on & ~letter) * 1.0, 0.7)
    save(a[36:412, 10:330], "rl_bw_scroll")


def words():
    for n in ("t0", "t1a", "t1b"):
        a = was(f"rl_bw_{n}")
        chocolate(a)
        stones(a)
        save(a, f"rl_bw_{n}")
    for i in range(10):
        a = was(f"rl_bw_d{i}")
        chocolate(a)
        save(a, f"rl_bw_d{i}")
    # «ДА!»: the word between its two scrolls
    a = was("rl_bw_t1c")
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    chocolate(a)
    stones(a)
    left = np.interp(y, [0, 204, 212, 449], [340, 340, 303, 303])
    ring = 1147 + np.sqrt(np.clip(81.0**2 - (y - 263.0) ** 2, 0, None))
    a[..., 3] *= (x >= left) & (x <= np.where(y < 212, np.where(y > 160, 1208, 1216), np.where(y < 325, ring, 1240)))
    save(a[:, 290:1240], "rl_bw_t1c")
    # «СУПЕРПРИЗ!»: its letters with their beads, off the board
    a = was("rl_bw_t2")
    v = violet(a)
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    room = (x > 128) & (x < 1438) & (y > 318) & (y < 528) & (x + y > 498) & (x - y < 1062)
    core = (v < 0.4) & (light(a) > 0.2) & room
    parts, n = label(core)
    big = np.isin(parts, [i for i in range(1, n + 1) if (parts == i).sum() > 900])
    solid = binary_fill_holes(big)
    far = edt(~solid)
    chocolate(a)
    stones(a)
    a[..., 3] = 255 * np.clip(7 - far, 0, 1)
    put(a, np.clip(far - 0.5, 0, 1), ramp(np.full(v.shape, 0.3), CHOCO))
    a = a[300:548, 110:1456]
    under = np.zeros_like(a)
    under[..., :3] = (30, 12, 3)
    under[..., 3] = np.roll(blur(a[..., 3], 5), 8, 0) * 0.8
    save(lay(under, a), "rl_bw_t2")


def halos():
    # as wide as the word and 122 units more, 243 more in height (its size in design/parts/reels.ts)
    for t, h, size, unit in (("t1c", "h1c", (607, 287), 6.7), ("t2", "h2", (971, 179), 7.8)):
        w = np.asarray(Image.open(ART / f"rl_bw_{t}.png").convert("RGBA").resize(tuple(round(s / unit) for s in size), Image.LANCZOS))[..., 3] / 255
        px, py = 18, 18
        p = np.pad(w, ((py, py), (px, px)))
        g = np.clip(blur(p, 3.2) * 1.5 + blur(p, 7) * 0.7, 0, 1)
        Image.fromarray(np.uint8(np.dstack([np.full((*g.shape, 3), 255), g * 255]))).save(ART / f"rl_bw_{h}.png", optimize=True)
        print(f"rl_bw_{h}: {[round((s / unit + 36) * unit) for s in size]} units")


def cloth():
    """half as fine as the violet one it stands for: it lies in the dark behind the light"""
    a = was("rl_velvet")
    v = violet(a)
    l = light(a)
    put(a, v, ramp(np.clip(l * 1.75 + 0.03, 0, 1), CLOTH))
    # past the phone's width it melts into the hall
    a[..., 3] *= np.interp(np.arange(a.shape[1]), [528, 592], [1, 0])[None, :]
    save(np.asarray(Image.fromarray(np.uint8(np.clip(a, 0, 255))).resize((300, 600), Image.LANCZOS)).astype(float), "rl_bw_cloth")


for make in (plate, case, crown, board, scroll, words, halos, cloth):
    make()
