# The white and honey fan of the won discount of «Барабаны»: python3 tools/make-fan.py   (numpy, Pillow, scipy)
#   rl_sl_blade: one blade of the great fan (games/reels/saleReveal.ts opens it blade by blade), 1.5 px a unit of its size, its pivot at the foot;
#   rl_tag: the small open fan the winners turn into, put together from the same blade.
import pathlib

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_closing, binary_fill_holes
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
GOLD = [(0, "#3f1602"), (0.22, "#8a4306"), (0.45, "#d98712"), (0.64, "#fbbb2c"), (0.82, "#ffdf70"), (1, "#fffbe0")]
SILK = [(0, "#6b4a22"), (0.16, "#a67f48"), (0.34, "#d9bf8c"), (0.52, "#f3e4c0"), (0.72, "#fff7e4"), (1, "#ffffff")]
DARK = np.array([38, 14, 3.0])
# of the blade, units: from the pivot to the tip, the half of its angle, the lobe; the foot of its silk
LONG, HALF, LOBE, FOOT = 520, np.radians(8.1), 65, 236
W, H, PIVOT = 176, 560, 536  # the picture, units; how low the pivot is
FINE = 3  # px a unit while it is drawn


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


Y, X = np.mgrid[0:H * FINE, 0:W * FINE].astype(float) / FINE
X -= W / 2
Y = PIVOT - Y  # up from the pivot
R, A = np.hypot(X, Y), np.arctan2(X, Y)


def lobe(inset, side, foot):
    """a sector that ends in a round lobe, drawn in from its edges; its distance from the edge, units"""
    mid = LONG - LOBE
    sector = (np.abs(X) * np.cos(HALF) - Y * np.sin(HALF) < -side) & (Y > foot)
    tip = np.hypot(X, Y - mid) < LOBE - inset
    return edt(np.where(Y < mid, sector, tip & sector)) / FINE


def relief(h, soft=0.8, hard=1.0):
    """gold of the height `h`, units, lit from above on the left"""
    gy, gx = np.gradient(blur(h, soft * FINE) * FINE)
    n = np.sqrt(gx**2 + gy**2 + 1)
    lam = (-gx * -0.5 - gy * -0.72 + 0.62) / n
    spec = np.clip((-gx * -0.32 - gy * -0.5 + 0.86) / n, 0, 1) ** 26
    return ramp(np.clip(0.12 + 0.62 * lam * hard + 0.55 * spec, 0, 1), GOLD)


def tube(d, lo, hi):
    u = np.clip((d - lo) / (hi - lo), 0, 1)
    return np.sqrt(np.clip(1 - (2 * u - 1) ** 2, 0, 1)) * (hi - lo) / 2


def put(a, k, colour):
    a[..., :3] = a[..., :3] * (1 - k[..., None]) + colour * k[..., None]


def on(k):
    return np.clip(k * FINE, 0, 1)


def gem(a, x, y, r, seed, grid=(X, Y)):
    """a round brilliant in its own gold setting; `grid`: where each px of the picture is, units, y upwards"""
    X, Y = grid
    q, f = np.hypot(X - x, Y - y), np.arctan2(Y - y, X - x)
    rng = np.random.default_rng(seed)
    put(a, on(r + r * 0.34 - q), relief(tube(r * 1.34 - q, 0, r * 0.42) * 1.2, 0.4))
    n = 8
    cell = np.floor((f / (2 * np.pi) + 0.5) * n * 2).astype(int) % (n * 2)
    out, inn = rng.uniform(0.18, 0.95, n * 2), rng.uniform(0.45, 1, n * 2)
    v = np.where(q < r * 0.46, 0.84 + 0.16 * (Y - y) / r, np.where(q < r * 0.74, inn[cell], out[cell]))
    v = v * 0.75 + 0.25 * np.clip(0.6 + 0.6 * (Y - y - X + x) / r / 1.5, 0, 1)
    put(a, on(r - q), blur_rgb(ramp(v, STONE)) if r > 12 else ramp(v, WHITE))
    put(a, np.exp(-(((X - x + r * 0.34) / (r * 0.2)) ** 2 + ((Y - y - r * 0.38) / (r * 0.15)) ** 2)), np.array([255, 255, 255.0]))


STONE = [(0, "#6b3208"), (0.3, "#b8731c"), (0.6, "#efc064"), (0.85, "#ffe9b0"), (1, "#ffffff")]
WHITE = [(0, "#9a8a7a"), (0.3, "#d2c4b4"), (0.6, "#f4ece2"), (1, "#ffffff")]


def blur_rgb(c):
    return np.stack([blur(c[..., i], 0.25 * FINE) for i in range(3)], -1)


def cut(name, box, grow, hue, neck):
    """a gold ornament out of a painted picture: what is not `hue` in the box; over its `neck` (row, half its width) only its middle"""
    p = np.asarray(Image.open(ART / f"{name}.png").convert("RGBA").crop(box)).astype(float)
    r, g, b = p[..., 0], p[..., 1], p[..., 2]
    k = np.clip((r - g * hue + 6) / 30, 0, 1) * np.clip((r - 70) / 40, 0, 1) * p[..., 3] / 255
    v = np.clip(r / 255 * 0.55 + g / 255 * 0.5, 0, 1)
    y, x = np.mgrid[0 : k.shape[0], 0 : k.shape[1]]
    k = k * ((y > neck[0]) | (np.hypot((x - k.shape[1] / 2) / neck[1], (y - neck[0] + 4) / (neck[0] - 5)) < 1))
    k = np.maximum(k, binary_fill_holes(binary_closing(np.pad(k > 0.5, 4), iterations=3))[4:-4, 4:-4])
    p[..., :3] = ramp(np.maximum(v, 0.32) ** 1.1, GOLD)
    p[..., 3] = k * 255
    return Image.fromarray(np.uint8(p)).resize([round(s * grow) for s in (box[2] - box[0], box[3] - box[1])], Image.LANCZOS)


def blade():
    d = lobe(0, 0, 40)
    stick = np.clip(np.minimum(HALF * 0.62 * R - np.abs(A) * R, 1e9) + 3, -9, 99) * (Y > 0)  # the ribs' foot
    a = np.zeros((*X.shape, 4))
    # the foot: a carved gold stick with a slot and a scroll of light let into it
    sd = edt((np.abs(X) < 6 + Y * 0.062) & (Y > 4) & (Y < FOOT + 14)) / FINE
    slot = edt((np.abs(X) < Y * 0.062 - 3.4) & (Y > 118) & (Y < FOOT - 8)) / FINE
    foot = on(sd) > 0
    body = np.minimum(tube(sd, 0, 11), 4.6) - np.clip(slot, 0, 4) * 0.9
    put(a, on(sd), DARK)
    put(a, on(sd - 1.4), relief(body * 1.5, 0.6))
    put(a, on(slot - 1.2), DARK)
    leafy = np.abs(np.sin((Y - 118) / 17)) * 7 + 1.2
    put(a, on(slot - 1.6) * on(leafy - np.abs(X)), relief(np.clip(leafy - np.abs(X), 0, 4) * 1.4, 0.5))
    # the silk of its head
    head = lobe(0, 0, FOOT)
    silk = lobe(27, 7.5, FOOT + 9)
    put(a, on(head), DARK)
    fold = X / (np.tan(HALF) * np.maximum(Y, 1))
    fibre = blur(np.random.default_rng(3).normal(0, 1, (1, X.shape[1])), (0, 1.5 * FINE))
    fibre = np.interp(np.clip(fold, -1, 1), np.linspace(-1, 1, X.shape[1]), fibre[0] / np.abs(fibre).max())
    pleat = (fold * 2 + 2) % 1  # four pleats, each lit on its left and in the shade on its right
    lit = 0.62 + 0.2 * np.where(pleat < 0.5, 0.55 + pleat, 0.1 - (pleat - 0.5)) - 0.1 * fold + 0.05 * fibre
    lit += 0.2 * np.exp(-((fold + 0.42) / 0.2) ** 2) * smooth(Y, 260, 470) - 0.26 * (1 - smooth(Y, FOOT, FOOT + 120)) - 0.3 * np.exp(-silk / 7)
    put(a, on(silk), ramp(np.clip(lit, 0, 1), SILK))
    # honey runs into the silk from its foot
    put(a, on(silk) * 0.55 * (1 - smooth(Y, FOOT, FOOT + 150)), np.array([214, 132, 30.0]))
    # a gold thread let into the silk along its edge
    put(a, on(1.7 - np.abs(silk - 9)), relief(np.sqrt(np.clip(1 - ((silk - 9) / 1.7) ** 2, 0, 1)) * 2.6, 0.3))
    # the rim: a gold tube, a bed of brilliants along the lobe, a finer tube
    rim = on(head - 1.6) * (1 - on(silk + 0.0))
    inner = edt(silk <= 0) / FINE
    height = np.maximum(tube(head, 1.6, 9.5), tube(inner, 0, 7)) + 0.4
    put(a, rim, relief(height * 1.45, 0.5))
    mid = LONG - LOBE
    for i, t in enumerate(np.linspace(-1.42, 1.42, 13)):
        gem(a, np.sin(t) * (LOBE - 18), mid + np.cos(t) * (LOBE - 18), 5.6, i)
    # bars across the foot of the silk
    bar = (Y - FOOT + 6) / 12
    put(a, on(8 - np.abs(Y - FOOT - 2)) * on(np.abs(HALF * Y) - np.abs(X)), relief(np.sqrt(np.clip(1 - ((Y - FOOT - 2) / 8) ** 2, 0, 1)) * 9, 0.5))
    a[..., 3] = 255 * np.maximum(on(head), on(sd))
    im = Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    # the lily out of the fan's own picture, its stalk down the silk
    lily = cut("rl_s_fan", (170, 4, 248, 92), 0.9 * FINE, 0.95, (41, 22))
    im.alpha_composite(shade(lily), (round(W * FINE / 2 - lily.width / 2) - 12, round((PIVOT - 474) * FINE) - 12))
    a = np.asarray(im).astype(float)
    keep = a[..., 3].copy()
    gem(a, 0, LONG - 14, 17, 41)
    a[..., 3] = np.maximum(keep, 255 * on(23 - np.hypot(X, Y - LONG + 14)))
    # its stone is the painted one of the scroll
    st = Image.open(ART / "rl_bw_scroll.png").convert("RGBA").crop((57, 179, 123, 245)).resize((34 * FINE, 34 * FINE), Image.LANCZOS)
    # its one pink facet becomes honey as the rest
    rgb = np.asarray(st).astype(float)
    pink = np.clip((rgb[..., 2:3] - rgb[..., 1:2] + 12) / 14, 0, 1) * (rgb[..., :1] > 150)
    rgb[..., :3] = rgb[..., :3] * (1 - pink) + ramp(rgb[..., 1] / 255, STONE) * pink
    st = Image.fromarray(np.uint8(rgb))
    im = Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    ys, xs = np.mgrid[0 : st.height, 0 : st.width]
    disc = np.uint8(255 * np.clip(st.width / 2 - 1 - np.hypot(xs - st.width / 2 + 0.5, ys - st.height / 2 + 0.5), 0, 1))
    im.paste(st, (round(W * FINE / 2 - st.width / 2), round((PIVOT - LONG + 14) * FINE - st.height / 2)), Image.fromarray(disc))
    a = np.asarray(im).astype(float)
    out = shadow(a)
    im = Image.fromarray(np.uint8(np.clip(out, 0, 255))).resize((round(W * 1.5), round(H * 1.5)), Image.LANCZOS)
    im.save(ART / "rl_sl_blade.png", optimize=True)
    return im


def smooth(v, lo, hi):
    u = np.clip((v - lo) / (hi - lo), 0, 1)
    return u * u * (3 - 2 * u)


def shade(im, pad=12):
    """a small dark shadow under an ornament"""
    a = np.pad(np.asarray(im).astype(float), ((pad, pad), (pad, pad), (0, 0)))
    k = np.clip(blur(a[..., 3], 4), 0, 255) * 0.75
    k = np.roll(k, (4, 3), (0, 1))
    b = np.dstack([np.broadcast_to(DARK, (*k.shape, 3)), k])
    s = Image.fromarray(np.uint8(b))
    s.alpha_composite(Image.fromarray(np.uint8(a)))
    return s


def shadow(a):
    """it lies on the blade under it: a soft dark edge"""
    k = np.clip(blur(a[..., 3], 3.2 * FINE) * 0.9, 0, 255)
    o = a[..., 3:] / 255
    full = o + (k[..., None] / 255) * (1 - o)
    return np.dstack([(a[..., :3] * o + DARK * (k[..., None] / 255) * (1 - o)) / np.maximum(full, 1e-4), full * 255])


def fan(b, n=9, spread=140, size=(350, 236)):
    s = 3
    k = 0.31 * s / 1.5
    leaf = b.resize((round(b.width * k), round(b.height * k)), Image.LANCZOS)
    c = Image.new("RGBA", (size[0] * s, size[1] * s))
    px, py = size[0] * s / 2, 178 * s
    for i in range(n):
        t = Image.new("RGBA", c.size)
        t.alpha_composite(leaf, (round(px - leaf.width / 2), round(py - PIVOT * 0.31 * s)))
        c.alpha_composite(t.rotate(spread / 2 - spread * i / (n - 1), Image.BICUBIC, center=(px, py)))
    pct = Image.open(ART / "rl_tag_pct.png").convert("RGBA")
    w = 150 * s
    pct = pct.resize((w, round(pct.height * w / pct.width)), Image.LANCZOS)
    c.alpha_composite(pct, (round(px - w / 2), round(c.height - pct.height + 4 * s)))
    c.resize((490, 330), Image.LANCZOS).save(ART / "rl_tag.png", optimize=True)


if __name__ == "__main__":
    fan(blade())
