# The light drums of «Барабаны» and the champagne stones: python3 tools/make-champagne.py [cloth] [stones] [arrow] [clockwork]   (numpy, Pillow, scipy)
# cloth: the white-gold cloth of a cell, chased (the reels at rest) and with rays (in play), and its run-together strip, on make-drums.py's tools.
# stones: every red or green stone of the arch, the console, the bars and the crest in honey champagne. It reads the pictures as they were with
#         the ruby and the emerald, from the commit RED, so it can be run again.
# arrow: the button's arrow, one clean cut silhouette.
# clockwork: the dial and the gear of «Тапай, заводи» out of those of «Лови шестерёнки»: white enamel, the button's stone in the gear, honey on the dial.
import importlib.util
import inspect
import io
import pathlib
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

HERE = pathlib.Path(__file__).resolve().parent
ART = HERE.parent / "art"
RED = "512d6ae33"
HONEY = ["#5e2e06", "#b4701a", "#eab652", "#ffdf92", "#fff8dc"]
CREAM = [(0, "#6a4c26"), (0.2, "#a88450"), (0.38, "#d3b782"), (0.54, "#ecdab2"), (0.68, "#f8edd4"), (0.82, "#fefaee"), (1, "#ffffff")]


def ramp(v, colors, stops):
    return np.stack([np.interp(v, stops, [int(c[i:i + 2], 16) for c in colors]) for i in (1, 3, 5)], -1)


def save(a, name):
    Image.fromarray(np.uint8(np.clip(a, 0, 255))).save(ART / name, optimize=True)


def was(name, at=RED):
    raw = subprocess.run(["git", "show", f"{at}:./{name}"], cwd=ART, check=True, capture_output=True).stdout
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)


# ---- the cloth ----
def cloth():
    spec = importlib.util.spec_from_file_location("drums", HERE / "make-drums.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    W, H, HOOP, xx, yy = m.W, m.H, m.HOOP, m.xx, m.yy
    X, Y, half = xx - W / 2, yy - H / 2, W / 2 - HOOP
    # the hoop with white enamel between its beads, not ruby
    ns = dict(m.__dict__)
    exec(inspect.getsource(m.hoop).replace("#1c0210", "#8d7146").replace("#6a0826", "#e6d6b4").replace("#b01640", "#fffaf0"), ns)

    def silk():
        n = m.noise
        return 0.006 * np.sin(yy * np.pi / 2) + 0.004 * np.sin(xx * np.pi / 3) + 0.018 * n(90, 90) + 0.006 * n(16, 1.4) + 0.008 * n(0.9, 0.9)

    def relief(h, k, lo, hi):
        gy, gx = np.gradient(h)
        return np.clip(-(gx * 0.6 + gy * 0.9) * k, lo, hi)

    def chased():
        q = m.damask(np.zeros((H, W)))
        flowers = np.where(X < 0, np.roll(q, -10, 1), np.roll(q, 10, 1))
        h = m.blur(np.maximum(np.maximum(flowers, m.ogee(-8, 20)[0] * 0.9), m.ogee(26, 7)[0] * 0.6), 3)
        net = np.abs(np.sin(np.pi * (X / 62 + Y / 84))) * np.abs(np.sin(np.pi * (X / 62 - Y / 84)))
        b = m.inside(m.ogee(20, 1)[1]) > 0.5
        heart = m.blur(np.clip((edt(b) - edt(~b)) / 20, 0, 1), 6)
        glow = np.exp(-((np.hypot(X / half, Y / 600) / 0.62) ** 2))
        return 0.72 + 0.08 * glow + relief(h, 7, -0.34, 0.26) + relief(m.blur(net, 2), 1.6, -0.25, 0.2) * (1 - heart) * 0.6 + silk() * 0.6

    def rays():
        s, r = np.cos(np.arctan2(Y * 0.74, X) * 18), np.hypot(X, Y * 0.74) / half
        return 0.68 + 0.12 * np.exp(-((r / 0.6) ** 2)) + 0.11 * np.clip(s * 4, -1, 1) * np.clip(r * 1.6, 0, 1) + silk()

    for name, make, seed in (("rl_dr_i", chased, 171), ("rl_dr_r", rays, 191)):
        m.rng = np.random.default_rng(seed)
        t = m.lut(np.clip(make(), 0, 1), CREAM)
        side, seam = np.minimum(xx - HOOP, W - 1 - HOOP - xx), np.minimum(yy, H - 1 - yy)
        a = 1 - (1 - np.clip(1 - side / 44, 0, 1) ** 2 * 0.5) * (1 - np.clip(1 - seam / 80, 0, 1) ** 2 * 0.32)
        t = t * (1 - a[..., None]) + np.array([112, 80, 40.0]) * a[..., None]
        hoop = ns["hoop"]()
        t[:, :HOOP], t[:, W - HOOP:] = hoop, hoop[:, ::-1]
        t = np.clip(t, 0, 255)
        Image.fromarray(np.uint8(t)).resize((584, 800), Image.LANCZOS).save(ART / f"{name}.png", optimize=True)
        if name == "rl_dr_i":
            Image.fromarray(np.uint8(np.repeat(t.mean(0, keepdims=True) * 0.95, 32, 0))).resize((292, 32), Image.LANCZOS).save(ART / "rl_paper_i.png", optimize=True)


# ---- the stones ----
def small(name, cut, warm):
    """`cut`: how much redder than green a stone is; `warm`: the bars' own light rubies count too"""
    a = was(name)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    k = np.clip((r - g * cut - (18 if warm else 30)) / 40, 0, 1) * np.clip((b - g * (0.75 if warm else 0.8) + (12 if warm else 6)) / 20, 0, 1)
    k = (k * np.clip((r - b * 1.18) / 18, 0, 1))[..., None]  # not the violet drape
    v = np.clip((r * 0.8 + g * 0.5 + b * 0.3) / 255, 0, 1.6)
    a[..., :3] = a[..., :3] * (1 - k) + ramp(v, HONEY, [0, 0.3, 0.63, 0.98, 1.38]) * k
    save(a, name)


def big():
    """the button's stone: the facets of the emerald, more of their light and dark, a deeper heart under the arrow"""
    a = was("rl_gem.png")
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h, w = r.shape
    lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255
    pale = np.clip((np.minimum(r, b) / np.maximum(g, 1) - 0.35) / 0.45, 0, 1) * np.clip((lum - 0.25) / 0.3, 0, 1)
    on = a[..., 3] > 128
    y, x = np.mgrid[0:h, 0:w]
    q = np.hypot(x - w / 2 + 0.5, y - h / 2 + 0.5) / (w / 2)
    lo, hi = np.percentile(lum[on & (q < 0.95)], [2, 98])
    near = blur(lum * on, 26) / np.maximum(blur(on * 1.0, 26), 0.05)
    v = np.clip(0.5 * np.clip((lum - lo) / (hi - lo), 0, 1) + 0.5 * np.clip(0.5 + (lum - near) * 2.3, 0, 1), 0, 1)
    v = np.clip(0.5 + (v - 0.44) * 1.45, 0, 1)
    v = v + 0.2 * np.exp(-(((x / w - 0.5) / 0.34) ** 2 + ((y / h - 0.8) / 0.2) ** 2)) + 0.1 * np.exp(-(((x / w - 0.33) / 0.2) ** 2 + ((y / h - 0.3) / 0.16) ** 2))
    v = v * 0.86 - 0.05 - 0.17 * np.exp(-((q / 0.62) ** 4)) - 0.42 * np.clip((q - 0.93) / 0.07, 0, 1)
    k = (pale * 0.5)[..., None]
    a[..., :3] = ramp(np.clip(v, 0, 1.05), HONEY, [0, 0.22, 0.5, 0.76, 1]) * (1 - k) + np.array([255, 240, 194]) * (0.62 + 0.36 * np.clip(v, 0, 1))[..., None] * k
    save(a, "rl_gem.png")


def stones():
    small("rl_crest.png", 1.9, True)
    small("rl_row_i.png", 1.9, True)
    small("rl_top.png", 2.4, False)
    small("rl_base.png", 2.4, False)
    big()
    a = was("rl_ring.png")  # the emerald's green line on the gear ring's inner edge
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    k = np.clip((g - r * 0.98) / 10, 0, 1)[..., None]
    a[..., :3] = a[..., :3] * (1 - k) + (0.3 * r + 0.6 * g + 0.1 * b)[..., None] * np.array([1.25, 0.62, 0.2]) * k
    save(a, "rl_ring.png")


# ---- the arrow ----
def arrow():
    """a ring a little open, its head a plain triangle, all of it cut to one ridge like the stone it lies on"""
    S, W, H, CX, CY, R = 4, 240, 255, 118, 130, 80

    def at(deg, r):
        return CX + r * np.cos(np.radians(deg)), CY + r * np.sin(np.radians(deg))

    im = Image.new("L", (W * S, H * S), 0)
    d = ImageDraw.Draw(im)
    for deg in np.linspace(40, 300, 1200):
        x, y = at(deg, R)
        d.ellipse([(x - 11.5) * S, (y - 11.5) * S, (x + 11.5) * S, (y + 11.5) * S], fill=1)
    (x, y), t = at(299, R), np.radians(299)
    d.polygon([((x - np.sin(t) * a + np.cos(t) * b) * S, (y + np.cos(t) * a + np.sin(t) * b) * S) for a, b in ((0, 35), (58, 0), (0, -35))], fill=1)
    on = blur(np.asarray(im).astype(float), 1.2 * S) > 0.5
    h = blur(np.minimum(edt(on) / S, 30) * 0.8, S * 0.35)
    gy, gx = np.gradient(h, 1 / S)
    nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
    nx, ny = -gx * nz, -gy * nz
    lit, spark, back = nx * -0.45 + ny * -0.68 + nz * 0.58, np.clip(nx * -0.36 + ny * -0.55 + nz * 0.75, 0, 1) ** 22, np.clip(nx * 0.5 + ny * 0.75 - 0.35, 0, 1)
    v = np.clip(0.3 + 0.66 * np.clip(lit, 0, 1) ** 1.1 + 0.42 * spark + 0.34 * back, 0, 1)
    gold = ramp(v, ["#4e1c04", "#a4540a", "#ee9a14", "#ffc22c", "#ffe47c", "#fffbe0"], [0, 0.22, 0.46, 0.68, 0.86, 1])
    line = np.clip(3.5 - edt(~on) / S, 0, 1)
    c = np.dstack([np.where(on[..., None], gold, [58, 20, 6]) * line[..., None], line * 255])
    c = np.dstack([np.asarray(Image.fromarray(c[..., i].astype("f")).resize((W, H), Image.LANCZOS)) for i in range(4)])
    a = np.clip(c[..., 3] / 255, 0, 1)
    under = np.clip(np.roll(blur(a, 6), 3, 0) * 1.7, 0, 0.9) * (1 - a)
    full = a + under
    save(np.dstack([(c[..., :3] + np.array([50, 22, 8]) * under[..., None]) / np.maximum(full, 1e-3)[..., None], full * 255]), "rl_arrow.png")


# ---- the clockwork ----
def clockwork():
    ivory = ["#8a5a1e", "#d8b878", "#f4e4c0", "#fffaf0", "#ffffff"]
    gem = Image.fromarray(np.uint8(was("rl_gem.png", "b66e2cfa9")))  # before its heart was made deeper for the arrow
    # where its stones are: the middle of the box they are looked for in, half that box, how big a stone lies there
    dial, gear = [((380, 40), 30, 24), ((380, 717), 30, 24), ((40, 372), 30, 24), ((722, 372), 30, 24)], [((280, 280), 105, 97)]
    for old, new, places in (("rl_ct_ring.png", "rl_wd_dial.png", dial), ("rl_ct_gear0.png", "rl_wd_gear.png", gear)):
        a = was(old)
        r, g, b = a[..., 0].copy(), a[..., 1].copy(), a[..., 2].copy()
        lum = (0.35 * r + 0.25 * g + 0.4 * b) / 255
        enamel = np.clip((b - g - 14) / 26, 0, 1) * np.clip((b - r * 0.86) / 18, 0, 1)
        a[..., :3] = a[..., :3] * (1 - enamel[..., None]) + ramp(lum, ivory, [0, 0.07, 0.16, 0.36, 0.7]) * enamel[..., None]
        # the enamel's violet edge along the gold: brown
        edge = np.clip((a[..., 2] - a[..., 1] * 0.75) / 12, 0, 1) * (a.max(-1, where=[True, True, True, False], initial=0) < 150)
        a[..., :3] = a[..., :3] * (1 - edge[..., None]) + (np.array([112, 60, 14]) + (lum * 255)[..., None] * np.array([1, 0.7, 0.3])) * edge[..., None]
        h, w = r.shape
        y, x = np.mgrid[0:h, 0:w]
        for (mx, my), box, R in places:
            red = (r > 110) & (g < 70) & (b < 120) & (r > g * 2.6) & (b > g * 0.8) & (np.abs(x - mx) < box) & (np.abs(y - my) < box)
            cx, cy = (np.percentile(v[red], 1) / 2 + np.percentile(v[red], 99) / 2 for v in (x, y))
            full = Image.new("RGBA", (w, h))
            full.paste(gem.resize((R * 2, R * 2), Image.LANCZOS), (round(cx) - R, round(cy) - R))
            s, q = np.asarray(full).astype(float), np.hypot(x - cx, y - cy)
            k = (np.clip(R - 2 - q, 0, 1) * s[..., 3] / 255)[..., None]
            shade = (1 - 0.45 * np.clip((q / R - 0.82) / 0.16, 0, 1) ** 2)[..., None]  # it sits deep in its collar
            a[..., :3] = a[..., :3] * (1 - k) + np.clip(s[..., :3] * 1.08, 0, 255) * shade * k
        save(a, new)


if __name__ == "__main__":
    for job in sys.argv[1:] or ["cloth", "stones", "arrow", "clockwork"]:
        {"cloth": cloth, "stones": stones, "arrow": arrow, "clockwork": clockwork}[job]()
