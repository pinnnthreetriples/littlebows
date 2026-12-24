# The drums of «Барабаны» in the look of the home, the columns between them and the light on them: python3 tools/home_theatre.py [part ...]
# (numpy, Pillow, scipy). Everything here is carved: a height is drawn, a lamp over its left shoulder lights it, and what is caught takes the colour of
# its metal, cloth or stone. tools/make-home.py calls the same parts. What has a twin in the honey look goes to art/home/, the rest to art/; sizes are in units
# of the stage, `S` px a unit. Two parts more, only by their names: `arch` and `crest` give the pictures that lie in art/home/ in the old honey gold the metal of the others, once.
import pathlib
import sys

import numpy as np
from PIL import Image
from PIL.PngImagePlugin import PngInfo
from scipy.ndimage import gaussian_filter as blur

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
HOME = ART / "home"
TWINS = ("rl_dr_i", "rl_paper_i", "rl_row_i", "rl_cell")
TAU = 2 * np.pi

# ---- the materials, from their dark to their light ----
OLD = [(0, "#1a0905"), (0.16, "#4a240c"), (0.36, "#8a4f16"), (0.56, "#c8862a"), (0.74, "#ecb84e"), (0.88, "#ffe39a"), (1, "#fffbe6")]  # aged gold
BRASS = [(0, "#3a1200"), (0.12, "#7a3400"), (0.27, "#b85c00"), (0.43, "#e88a01"), (0.58, "#f8a802"), (0.72, "#fcc81a"), (0.87, "#fce95a"), (1, "#fdfbe3")]  # the columns and the bars: the lacquer of the whole app (relief.py `GOLD`)
ARCHED = [(0, "#170906"), (0.14, "#46220c"), (0.32, "#8c5418"), (0.5, "#c88a2a"), (0.68, "#e8b448"), (0.84, "#ffdc88"), (1, "#fff8e0")]  # the arch's scrolls, out of their honey
SILK = [(0, "#1a0905"), (0.22, "#5e2a0a"), (0.46, "#b46e1a"), (0.68, "#e8a834"), (0.86, "#ffd878"), (1, "#fff2c4")]  # the arch's fringe
THREAD = [(0, "#1b1030"), (0.25, "#54303a"), (0.5, "#a4702c"), (0.75, "#dcaa50"), (1, "#ffe6a4")]  # gold thread in the cloth
POOL = np.array([106, 76, 255.0])  # the light that lies on it behind a symbol
VELVET = [(0, "#03031c"), (0.16, "#080c36"), (0.34, "#111a5a"), (0.52, "#1e2b8c"), (0.7, "#3c46be"), (0.86, "#7f82ec"), (1, "#d2d0ff")]
SATIN = [(0, "#0c0a3c"), (0.3, "#251e7c"), (0.55, "#4a3fbc"), (0.78, "#8576ee"), (0.92, "#c6baff"), (1, "#f4f0ff")]  # what is embroidered on it, tone on tone
CORE = [(0, "#07021e"), (0.3, "#1c0d50"), (0.55, "#38209a"), (0.78, "#6a48e0"), (0.92, "#b7a0ff"), (1, "#f0eaff")]  # violet enamel
AMETHYST = [(0, "#0c0230"), (0.25, "#2a0f78"), (0.5, "#4a20b0"), (0.72, "#7a4ee0"), (0.88, "#bfa2ff"), (1, "#f6f0ff")]  # the stones of the crossings: red belongs to the prizes
RUBY = [(0, "#2c000c"), (0.25, "#740620"), (0.5, "#b80e30"), (0.72, "#e62c4c"), (0.88, "#ff8a9a"), (1, "#fff2f4")]
AMBER = [(0, "#1c0a04"), (0.3, "#50240c"), (0.5, "#8c4812"), (0.72, "#cc8024"), (0.9, "#ffcc6c"), (1, "#fff4d8")]  # a lamp that is out
SHADE = np.array([3, 5, 26.0])  # the dark a thing throws


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


def on(v):
    return np.clip(v, 0, 1)


def smooth(v, lo, hi):
    u = np.clip((v - lo) / (hi - lo), 0, 1)
    return u * u * (3 - 2 * u)


def put(a, k, colour):
    a[..., :3] = a[..., :3] * (1 - k[..., None]) + colour * k[..., None]


def lay(a, k, colour):
    """over what is there, transparent places too"""
    al = a[..., 3] / 255
    out = k + al * (1 - k)
    m = np.maximum(out, 1e-6)
    a[..., :3] = (colour * k[..., None] + a[..., :3] * (al * (1 - k))[..., None]) / m[..., None]
    a[..., 3] = out * 255


def save(a, name, size):
    """`size`: px of the picture; it is painted finer and brought down without a halo round its edges"""
    a = np.clip(a, 0, 255)
    if a.shape[2] == 3:
        a = np.dstack([a, np.full(a.shape[:2], 255.0)])
    k = a[..., 3:] / 255
    p = [Image.fromarray(np.float32(c)).resize(size, Image.LANCZOS) for c in np.moveaxis(np.dstack([a[..., :3] * k, a[..., 3:]]), 2, 0)]
    p = np.stack([np.asarray(c, float) for c in p], -1)
    al = np.clip(p[..., 3:], 0, 255)
    rgb = np.clip(p[..., :3] / np.maximum(al / 255, 1 / 255), 0, 255)
    out = np.dstack([rgb, al])
    out[out[..., 3] < 1] = 0
    HOME.mkdir(exist_ok=True)
    Image.fromarray(np.uint8(out + 0.5)).save((HOME if name in TWINS else ART) / f"{name}.png", optimize=True)


def lit(h, steep=1.0, spec=0.5, tight=18.0, sun=(-0.5, -0.66, 0.56)):
    """how much light a carved height (px) catches: 0..1; `spec`: how much it shines"""
    gy, gx = np.gradient(h)
    n = 1 / np.sqrt(1 + (gx * gx + gy * gy) * steep * steep)
    nx, ny = -gx * steep * n, -gy * steep * n
    s = np.array(sun) / np.linalg.norm(sun)
    d = nx * s[0] + ny * s[1] + n * s[2]
    # half way between the lamp and the eye
    e = np.array([s[0], s[1], s[2] + 1])
    e /= np.linalg.norm(e)
    return on(0.12 + 0.66 * np.maximum(d, 0) + spec * np.maximum(nx * e[0] + ny * e[1] + n * e[2], 0) ** tight)


def dome(d, r):
    """a round thing: its height so far from its middle"""
    return np.sqrt(np.maximum(r * r - d * d, 0))


def noise(rng, shape, sx, sy, wrap=True):
    n = blur(rng.standard_normal(shape), (sy, sx), mode="wrap" if wrap else "nearest")
    return n / n.std()


# ---- shapes: how far inside its edge a place lies, px (below 0: outside) ----
def gear(x, y, r, teeth, tooth=0.2, hole=0.0, spokes=0):
    q, a = np.hypot(x, y), np.arctan2(y, x)
    wave = on(np.cos(a * teeth) * 2.6 + 0.5)
    d = r * (1 - tooth) + r * tooth * wave - q
    if hole:
        ring = q - r * hole
        if spokes:
            bar = r * 0.09 - np.abs(np.sin(a * spokes / 2)) * q * 2 / spokes
            hub = r * 0.24 - q
            ring = np.maximum(ring, np.maximum(bar, hub))
        d = np.minimum(d, ring)
    return d


def star(x, y, r, points=5, deep=0.45, turn=-np.pi / 2):
    q, a = np.hypot(x, y), np.mod(np.arctan2(y, x) - turn + np.pi / points, TAU / points) - np.pi / points
    a = np.abs(a)
    # the edge from a tip to the next notch, as a straight line
    tx, ty, nx, ny = r, 0.0, r * deep * np.cos(np.pi / points), r * deep * np.sin(np.pi / points)
    px, py = q * np.cos(a), q * np.sin(a)
    ex, ey = nx - tx, ny - ty
    l = np.hypot(ex, ey)
    return ((py - ty) * ex - (px - tx) * ey) / l


def pip(x, y, w, h):
    """the diamond of a playing card: its sides are a little hollow"""
    u, v = np.abs(x) / w, np.abs(y) / h
    return (1 - (u**0.82 + v**0.82)) * w * 0.62


HIGH = (-0.3, -0.78, 0.55)  # for the cloth the lamp hangs nearly over it: both ways of its seams are seen

# ---- the drums ----
CELL_W, CELL_H = 292, 400


def cloth():
    """A cell of the drum: velvet between navy and violet, a pool of light in its middle where a symbol stands; the medallion is a cushion in a satin cord, round it small
    lozenges with gears, stars and the diamonds of the cards embroidered tone on tone; gold are only the heads of the pins and the hoops. The corners stay dark"""
    S = 4
    W, H = CELL_W * S, CELL_H * S
    rng = np.random.default_rng(23)
    y, x = np.mgrid[0:H, 0:W].astype(float) / S
    X, Y = x - CELL_W / 2, y - CELL_H / 2

    # the cord of the medallion: how far from it a place is, units; it runs from cell to cell
    half = 13 + 100 * (0.5 + 0.5 * np.cos(TAU * Y / CELL_H)) ** 0.8
    slope = np.gradient(half, axis=0) * S
    edge = (np.abs(X) - half) / np.sqrt(1 + slope * slope)
    inside = 1 - smooth(edge, -10, 4)

    # the net of small lozenges, a thing in each
    nx, ny = 48.6667, 66.6667
    u, v = X / nx, Y / ny
    a, b = u + v, u - v
    ia, ib = np.floor(a), np.floor(b)
    ca, cb = ia + 0.5, ib + 0.5
    mx, my = X - (ca + cb) / 2 * nx, Y - (ca - cb) / 2 * ny
    kind = np.mod(ia, 3)
    seam = np.minimum(np.minimum(a - ia, 1 - (a - ia)), np.minimum(b - ib, 1 - (b - ib))) * 39
    k = np.select([kind == 0, kind == 1], [gear(mx, my, 10.6, 9, 0.24, 0.44), star(mx, my, 11.5, 5, 0.46)], pip(mx, my, 8.6, 12.2))
    calm = 1 - inside
    pad = 4.4 * on(seam / 11) ** 0.6 * calm  # each lozenge is a small cushion
    h = pad + 1.5 * smooth(k, -1.1, 1.5) * calm

    # the medallion is one great cushion; tone on tone in it the great gear with a star, quiet behind a symbol
    h = h + 15 * (1 - np.exp(np.minimum(edge + 4, 0) / 17)) * inside
    q = np.hypot(X, Y)
    big = np.maximum(gear(X, Y, 86, 18, 0.13, 0.8), np.maximum(star(X, Y, 52, 4, 0.36), star(X, Y, 34, 4, 0.42, -np.pi / 4)))
    big = np.maximum(big, 1.6 - np.abs(q - 59))
    h = h + inside * 3.2 * smooth(big, -1.6, 2.2)

    # the nap of the velvet: it lies in soft waves and catches the light where the cloth turns away
    nap = 0.022 * noise(rng, (H, W), 60 * S, 34 * S) + 0.012 * noise(rng, (H, W), 9 * S, 3 * S) + 0.013 * noise(rng, (H, W), 0.55 * S, 1.1 * S)
    hh = blur(h * S, 0.6 * S)
    gy, gx = np.gradient(hh)
    rim = on(np.hypot(gx, gy) * 0.9) ** 1.4
    v = 0.34 + 0.34 * (lit(hh, 0.55, 0.12, 6, HIGH) - lit(np.zeros((2, 2)), 0.55, 0.12, 6, HIGH)[0, 0]) + 0.035 * rim + nap
    c = ramp(on(v), VELVET)

    # embroidered: violet silk round every small thing, a gold pin where the seams cross
    rake = on(0.5 + 1.5 * (lit(hh, 0.8, 0.5, 10) - 0.5))
    line = on(1.35 - np.abs(k - 0.2)) * calm
    fill = smooth(k, 0, 1.2) * calm
    put(c, on(fill * 0.12 + line * 0.16), ramp(on(0.3 + 0.45 * rake), SATIN))
    cross = np.hypot(np.minimum(a - ia, 1 - (a - ia)), np.minimum(b - ib, 1 - (b - ib))) * 39
    pin = dome(cross, 2.1)
    put(c, on(1.6 - np.abs(cross - 2.2)) * 0.3 * calm, SHADE)
    put(c, on(pin * 1.4) * calm * smooth(edge, 14, 20) * 0.45, ramp(on(lit(pin * S, 0.9, 0.5, 12) * 0.8), SATIN))

    # the light that lies in the cell: most of it a little over the middle, none in the corners
    r_ = np.sqrt((X / 158) ** 2 + ((Y + 8) / 208) ** 2)
    pool = 0.42 * (1 - smooth(r_, 0.25, 1.08)) + 0.12 * np.exp(-((r_ / 0.6) ** 2))
    c = 255 - (255 - c) * (255 - pool[..., None] * POOL) / 255
    dark = 0.62 * smooth(r_, 0.72, 1.22)
    put(c, dark, np.array([8, 10, 46.0]))

    # the cord: twisted satin, with its own shadow; a gold bead on it here and there
    cord = dome(edge - 3.0, 3.0)
    shadow = blur(on(np.roll(cord, (int(2.2 * S), int(1.4 * S)), (0, 1)) / 2), 1.3 * S) * 0.6
    put(c, on(shadow) * (cord <= 0), SHADE)
    ch = cord * S + 0.3 * S * np.sin((Y * 1.0 + edge * 1.3) * TAU / 7.0) * (cord > 0.4)
    put(c, on(cord * 1.4), ramp(on(lit(blur(ch, 0.3 * S), 1.0, 0.4, 10) * (0.46 + 0.4 * pool) + 0.02), SATIN))
    # a thin seam inside it, light on the side the lamp hangs on
    put(c, 0.12 * np.exp(-(((edge + 7.0) / 0.8) ** 2)), ramp(np.full_like(X, 0.86), SATIN))
    put(c, 0.24 * np.exp(-(((edge + 5.4) / 0.9) ** 2)), SHADE)

    # at its sides the drum's brass hoop a plain wire
    side = CELL_W / 2 - np.abs(X)
    hoop = dome(side - 22.6, 1.5)
    fall = np.where(side < 19, 1, smooth(40 - side, 0, 21)) * 0.6
    put(c, on(fall) * (hoop <= 0), SHADE)
    hs = hoop * S
    put(c, on((1.5 - np.abs(side - 22.6)) * 1.6), ramp(on(lit(hs, 0.9, 0.5, 14) * 0.66 - 0.02), BRASS))
    put(c, on((20.0 - side) * 1.0), SHADE)
    # the bar over it throws its shade on it; at its foot the edge catches the light
    put(c, 0.72 * on(1 - y / 46) ** 1.8, SHADE)
    s = CELL_H - y
    put(c, 0.5 * on(1 - s / 22) ** 2, SHADE)
    save(c, "rl_dr_i", (584, 800))
    # run together, for a drum at speed: the thread and the hoops draw lines
    run = c.mean(0, keepdims=True)
    run = run + 0.35 * (np.percentile(c, 90, 0, keepdims=True) - run)
    save(np.repeat(run * 1.12, 32 * S, 0), "rl_paper_i", (292, 32))


def leaf(x, y, l, w):
    """a pointed leaf from its foot at 0 up to `l`: its height; a vein down its middle"""
    u = on(-y / l)
    half = w * np.sin(np.pi * u**0.72) ** 0.9
    k = on((half - np.abs(x)) / np.maximum(half, 0.2))
    inside = (np.abs(x) < half) & (y < 0) & (-y < l)
    return np.where(inside, w * (0.35 + 0.75 * np.sqrt(k)) - 0.55 * np.exp(-((x / 0.35) ** 2)), 0)


# ---- the columns between the drums: they stand while the drums turn ----
COL_W, PERIOD = 40, 114


def round_light(x, half):
    """the light on something round that stands upright, from its left edge to its right one"""
    t = np.clip(x / half, -1, 1)
    return np.exp(-(((t + 0.42) / 0.34) ** 2)) * 0.62 + 0.46 * np.sqrt(1 - t * t) - 0.2 * smooth(t, 0.35, 1)


def shaft(h_units, S):
    """a column `h_units` tall: two gold rails, between them a round of violet enamel with a cut lozenge down its middle"""
    y, x = np.mgrid[0 : h_units * S, 0 : COL_W * S].astype(float)
    x, y = (x + 0.5) / S - COL_W / 2, (y + 0.5) / S
    half = 17.0
    rim = half - np.abs(x)
    round_ = round_light(x, half)
    a = np.zeros((*x.shape, 4))
    body = on(rim * S * 0.8)
    a[..., 3] = 255 * body
    # the core
    core = ramp(on(0.16 + 0.76 * round_light(x, 11.5)), CORE)
    a[..., :3] = core
    # on it one cut lozenge a link, long and slim, a bead over and under it (the bars have the same): much smooth enamel between two of them
    m = np.mod(y, PERIOD) - PERIOD / 2
    k_ = (1 - np.abs(x) / 5.6 - np.abs(m) / 15.0) * 5.25
    ch = np.maximum(np.minimum(np.maximum(k_, 0) * 1.5, 3.2 + 0.25 * np.maximum(k_, 0)), dome(np.hypot(x, np.abs(m) - 20.5), 2.5))
    hs = blur(ch * S, 0.22 * S)
    sh = on(blur(on(np.roll(ch, (int(0.9 * S), int(0.9 * S)), (0, 1)) / 2), 0.8 * S) * 1.1)
    put(a, sh * (np.abs(x) < 11.2), np.array([6, 2, 22.0]))
    k = on(ch * 1.6)
    put(a, k, ramp(on(lit(hs, 0.9, 0.55, 12) * (0.56 + 0.62 * round_) + 0.05), BRASS))
    # the rails: each a round rod with a groove in it
    for c, r in ((-13.6, 3.5), (13.6, 3.5)):
        d = dome(x - c, r)
        rod = lit(d * S, 0.8, 0.5, 14) * (0.42 + 0.7 * round_)
        rod = rod + (0.34 if c < 0 else 0.16) * np.exp(-(((x - c + 1.0) / 0.85) ** 2))
        put(a, on((r - np.abs(x - c)) * S * 0.7), ramp(on(rod * 1.12 + (0.07 if c < 0 else 0.15)), BRASS))
    put(a, 0.55 * np.exp(-(((np.abs(x) - 10.9) / 0.5) ** 2)) * body, np.array([6, 2, 22.0]))
    return a


def ruby(x, y, r, facets=8, stops=RUBY, warm=(70, 20, 34)):
    """a cut stone from over its left shoulder: its table, the facets round it, their edges, the spark"""
    q, t = np.hypot(x, y) / r, np.arctan2(y, x)
    per = TAU / facets
    n = np.floor(t / per + 0.5)
    mid = n * per
    d = q * np.cos(t - mid)
    table = smooth(0.54 - d, -0.02, 0.02)
    face = np.cos(mid + 2.35) * 0.5 + 0.5  # how far a facet is turned to the lamp
    v = 0.2 + 0.4 * face + 0.1 * np.sin(n * 2.4)
    v = v * (1 - table) + table * (0.34 + 0.34 * on(0.5 + (x + y) / r * 0.9))  # the light goes through and gathers low on the right
    edge = np.exp(-(((np.abs(t - mid) - per / 2) * q * r / 0.35) ** 2)) * (1 - table) + 0.8 * np.exp(-(((d - 0.54) * r / 0.35) ** 2))
    v = v + 0.2 * edge
    c = ramp(on(v * 1.12 + 0.02), stops)
    glint = np.exp(-(((x + 0.3 * r) / (0.16 * r)) ** 2 + ((y + 0.34 * r) / (0.11 * r)) ** 2))
    c = c + (255 - c) * on(glint * 1.3)[..., None]
    low = np.exp(-(((x - 0.32 * r) / (0.3 * r)) ** 2 + ((y - 0.42 * r) / (0.18 * r)) ** 2))
    return np.clip(c + low[..., None] * np.array(warm), 0, 255)


def ring(a, x, y, r, w, S, k=0.8, off=0.02):
    """a gold ring round (0, 0), its middle at `r`, `w` wide to each side"""
    q = np.hypot(x, y)
    h = dome(q - r, w)
    put_ = on((w - np.abs(q - r)) * S * 0.7)
    lay(a, put_, ramp(on(lit(h * S, 0.85, 0.55, 14) * k + off), BRASS))


def drop(a, h, S, dx=1.0, dy=2.0, soft=1.6, k=0.75):
    """the shadow of what stands so high, under it"""
    m = blur(on(np.roll(h, (int(dy * S), int(dx * S)), (0, 1))), soft * S)
    lay(a, on(m * k), SHADE)


def canvas(w, h, S):
    y, x = np.mgrid[0 : h * S, 0 : w * S].astype(float)
    return np.zeros((h * S, w * S, 4)), (x + 0.5) / S - w / 2, (y + 0.5) / S - h / 2


def column():
    """a link of the shaft, what holds the ruby at a row's joint, the capital under the arch, the base on the console"""
    S = 8
    save(shaft(PERIOD, S), "rl_col", (COL_W * 2, PERIOD * 2))

    # the joint: a gold collar round the shaft, a square of four petals on it, an amethyst in a round bezel
    a, x, y = canvas(60, 60, S)
    q, t = np.hypot(x, y), np.arctan2(y, x)
    petals = 19.5 + 4.6 * np.abs(np.cos(2 * t)) ** 1.6 - q  # to the left, up, right and down
    drop(a, on(petals * S), S, 1.2, 3, 2.0, 0.85)
    collar = np.minimum(17.5 - np.abs(x), 8.5 - np.abs(y))
    h = dome(y, 9) * on(collar * 2)
    lay(a, on(collar * S * 0.7), ramp(on(lit(blur(h * S, S * 0.3), 0.7, 0.4, 12) * (0.4 + 0.6 * round_light(x, 17.5))), BRASS))
    form = 4.2 * smooth(petals, 0, 6) + 1.2 * np.cos(4 * t) * smooth(q, 13, 22) - 1.4 * np.exp(-(((q - 15.4) / 0.8) ** 2))
    lay(a, on(petals * S * 0.6), ramp(on(lit(blur(form * S, S * 0.35), 0.9, 0.55, 12) * 1.04), BRASS))
    ring(a, x, y, 13.2, 2.4, S, 0.92)
    lay(a, on((11.4 - q) * S * 0.7), np.array([14, 2, 40.0]))
    lay(a, on((10.6 - q) * S * 0.6), ruby(x, y, 10.6, stops=AMETHYST, warm=(30, 14, 70)))
    save(a, "rl_col_joint", (120, 120))

    # the capital: leaves that open outwards under a slab, a ring of beads below; it stands under the arch, its foot on the shaft
    a, x, y = canvas(76, 64, S)
    t = on((y + 24) / 44)  # 0 under the slab, 1 at the shaft
    half = 17.5 + 15.5 * (1 - t) ** 1.9
    bell_ = half - np.abs(x)
    inside = np.minimum(np.minimum(bell_, y + 24), 21 - y)
    drop(a, on(np.maximum(inside, np.minimum(34 - np.abs(x), 5 - np.abs(y + 27))) * S), S, 1.2, 3, 2.2, 0.8)
    turn = np.arcsin(np.clip(x / half, -1, 1))
    h = dome(x / half * 17, 17) * 0.4 + 2.6 * (1 - t) ** 2
    dark = np.zeros_like(x)
    # its leaves: the far ones first, the middle one over them, each bends out under the slab
    for foot, tilt, l, w_ in ((-13.5, -0.5, 42, 7.5), (13.5, 0.5, 42, 7.5), (-6.5, -0.2, 43, 7.5), (6.5, 0.2, 43, 7.5), (0, 0, 36, 8.5)):
        px, py = x - foot, y - 20
        lf = leaf(px * np.cos(tilt) + py * np.sin(tilt), -px * np.sin(tilt) + py * np.cos(tilt), l, w_)
        under = blur(on(lf), 1.3 * S) * (lf <= 0)
        dark = np.where(lf > 0, 0, np.maximum(dark, under))
        h = np.where(lf > 0, 3 + lf * (0.75 + 0.5 * (1 - t)), h)
    v = lit(blur(h * S, S * 0.3), 0.8, 0.5, 12) * (0.66 + 0.7 * round_light(x, half)) - 0.34 * on(dark * 1.4)
    lay(a, on(inside * S * 0.7), ramp(on(v), BRASS))
    slab = np.minimum(35 - np.abs(x), 5.2 - np.abs(y + 26.5))
    h = dome(y + 26.5, 5.4) + 1.6 * np.exp(-(((y + 26.5) / 0.9) ** 2))
    lay(a, on(slab * S * 0.7), ramp(on(lit(h * S, 0.7, 0.45, 12) * (0.5 + 0.5 * round_light(x, 35))), BRASS))
    beads = np.mod(x + 60, 5.2) - 2.6
    lay(a, on((18.5 - np.abs(x)) * S) * on((3.6 - np.abs(y - 21)) * S * 0.6), np.array([24, 10, 8.0]))
    r_ = np.hypot(beads, y - 21)
    lay(a, on((18.6 - np.abs(x)) * S) * on((2.5 - r_) * S * 0.6), ramp(on(lit(dome(r_, 2.5) * S, 0.9, 0.6, 12) * (0.5 + 0.6 * round_light(x, 18.5))), BRASS))
    for c, hh in ((25.6, 1.7), (16.6, 1.2)):
        lay(a, on((18.8 - np.abs(x)) * S) * on((hh - np.abs(y - c)) * S * 0.7), ramp(on(lit(dome(y - c, hh) * S, 0.8, 0.5, 12) * (0.45 + 0.62 * round_light(x, 18.8))), BRASS))
    save(a, "rl_col_cap", (152, 128))

    # the base: two mouldings and a plinth of violet enamel in gold
    a, x, y = canvas(68, 56, S)
    blocks = ((-20.5, 3.0, 19.5), (-13.5, 4.6, 23.0), (-6.5, 2.4, 20.5), (-1.0, 3.6, 25.5))
    whole = np.maximum.reduce([np.minimum(hw - np.abs(x), hh - np.abs(y - c)) for c, hh, hw in blocks] + [np.minimum(29 - np.abs(x), 13 - np.abs(y - 15))])
    drop(a, on(whole * S), S, 1.2, 2, 2.2, 0.8)
    pl = np.minimum(29 - np.abs(x), 13 - np.abs(y - 15))
    lay(a, on(pl * S * 0.7), ramp(on(0.06 + 0.55 * round_light(x, 29) + 0.12 * on(-(y - 15) / 13)), CORE))
    frame = np.exp(-(((pl - 2.6) / 1.5) ** 2))
    lay(a, on(frame * 1.5 - 0.2) * on(pl * S), ramp(on(lit(1.8 * S * np.exp(-(((pl - 2.6) / 1.5) ** 2)), 0.9, 0.5, 12) * (0.42 + 0.62 * round_light(x, 29))), BRASS))
    k = pip(x, y - 15, 9, 7)
    lay(a, on((k + 1.4) * S * 0.6), ramp(on(lit(blur(smooth(k, -1.4, 1.2) * 2.4 * S, S * 0.3), 0.9, 0.5, 12) * 0.8), BRASS))
    for c, hh, hw in blocks:
        lay(a, on((hw - np.abs(x)) * S * 0.7) * on((hh - np.abs(y - c)) * S * 0.7), ramp(on(lit(dome(y - c, hh) * S, 0.75, 0.5, 12) * (0.42 + 0.64 * round_light(x, hw))), BRASS))
    save(a, "rl_col_base", (136, 112))


def bar():
    """between two rows: two thin gold rods with a bead of violet enamel between them, a cut lozenge in its middle"""
    S = 6
    a, x, y = canvas(CELL_W, 43, S)
    y = y + 5.6  # its middle stands at 0.37 of the picture (design: fieldLook.row.mid)
    ends = smooth(CELL_W / 2 - np.abs(x), 12, 20)
    body = 5.0 - np.abs(y)
    drop(a, on(body * S) * ends, S, 0, 3.6, 2.0, 0.85)
    lay(a, on(body * S * 0.7) * ends, ramp(on(0.2 + 0.5 * np.exp(-(((y + 1.2) / 1.6) ** 2))), CORE))
    for c in (-3.9, 3.9):
        d = dome(y - c, 1.6)
        lay(a, on((1.6 - np.abs(y - c)) * S * 0.7) * ends, ramp(on(lit(d * S, 0.8, 0.5, 12) * 0.84 + 0.06), BRASS))
    # in its middle a cut lozenge of gold, a small one on each side: all there is on it
    for m, w_, h_ in ((0, 17, 9.6), (-25, 5.2, 4.4), (25, 5.2, 4.4)):
        u, v_ = np.abs(x - m) / w_, np.abs(y) / h_
        k = (1 - u - v_) * w_ * h_ / np.hypot(w_, h_)
        drop(a, on(k * S), S, 0.4, 2.4, 1.6, 0.8)
        # four facets round a small table
        up_ = np.where(y < 0, 0.2, -0.16) + np.where(x < m, 0.08, -0.08)
        table = smooth(k, h_ * 0.42, h_ * 0.5)
        lay(a, on((k + 0.3) * S * 0.6), ramp(on(0.52 + up_ * (1 - table) + 0.2 * table + 0.22 * np.exp(-(((k - h_ * 0.46) / 0.6) ** 2)) - 0.26 * np.exp(-((k / 0.8) ** 2))), BRASS))
    save(a, "rl_row_i", (584, 86))


# ---- the light on the drums ----
def light():
    """What lies over a drum's cloth, under the symbols: a drum is round, deep at its top and its foot, lit at the height of the eye; a pool falls on it from
    the lamps of the arch; the columns on both sides throw their shade on it, the left one the wider. One picture for a drum, drawn out over it"""
    W, H = 96, 384
    y, x = np.mgrid[0:H, 0:W].astype(float)
    x, w = ((x + 0.5) / W - 0.5) * CELL_W, (y + 0.5) / H
    left, right = x + CELL_W / 2 - 17, CELL_W / 2 - 17 - x
    top = np.interp(w, [0, 0.03, 0.1, 0.2, 0.3, 0.38], [0.8, 0.64, 0.4, 0.16, 0.04, 0])
    foot = np.interp(w, [0.55, 0.66, 0.76, 0.86, 0.95, 1], [0, 0.06, 0.2, 0.4, 0.6, 0.72])
    pool = np.exp(-(((x + 4) / (62 + 70 * w / 0.2)) ** 2)) * np.exp(-((np.maximum(w - 0.045, 0) / 0.105) ** 1.35)) * smooth(w - 0.022 * (x / 110) ** 2, 0.004, 0.07)  # it begins round and soft: a straight edge under the arch is a line
    dark = 1 - (1 - top * (1 - 0.97 * pool)) * (1 - foot)
    side = 0.72 * np.exp(-((np.maximum(left, 0) / 21) ** 1.3)) + 0.62 * np.exp(-((np.maximum(right, 0) / 11) ** 1.3)) + 0.2 * (np.abs(x) / 146) ** 3
    dark = 1 - (1 - dark) * (1 - on(side))
    # the light: cold from the hall, warm right under the lamps; where the drum turns to the eye its cloth shines like satin
    turn = 1 - 0.55 * (np.abs(x) / 146) ** 2
    band = np.exp(-(((w - 0.44) / 0.17) ** 2)) * turn
    crown = np.exp(-(((w - 0.395) / 0.045) ** 2)) * turn
    hoop = np.exp(-(((np.abs(x) - 123.4) / 2.6) ** 2))
    glow = [(0.26 * pool, (112, 80, 255)), (0.19 * pool * np.exp(-w / 0.06), (255, 176, 96)), (0.13 * band, (116, 92, 255)), (0.11 * crown, (190, 176, 255)),
            (0.42 * hoop * np.exp(-(((w - 0.41) / 0.13) ** 2)), (255, 214, 130)), (0.26 * hoop * np.exp(-(((w - 0.07) / 0.04) ** 2)), (255, 214, 130))]
    a = np.zeros((H, W, 4))
    lay(a, on(dark), np.array([7, 7, 40.0]))
    for k, c in glow:
        lay(a, on(k), np.array(c, float))
    save(a, "rl_dr_light", (W, H))


# ---- the arch ----
LAMPS = [(48.5, 225), (125, 191), (208, 167), (295.5, 148.5), (868, 148.5), (956.5, 168.5), (1043.5, 191.5), (1120.5, 225)]
CUP, GLASS = 17.2, 11.6


def lamp_out(a, x, y, S):
    """a lamp that is out, its middle at 0: a brass cup with a beaded rim on the enamel, amber glass with the light of the hall in it"""
    q = np.hypot(x, y)
    drop(a, on((CUP - q) * S), S, 0.8, 2.2, 1.6, 0.8)
    h = 3.4 * smooth(CUP - q, 0, 2.4) - 5.5 * smooth(CUP - 3.4 - q, 0, 3.4)
    v = lit(h * S, 0.75, 0.6, 14)
    lay(a, on((CUP - q) * S * 0.7), ramp(on(v * 0.92 + 0.02), OLD))
    t = np.mod(np.arctan2(y, x), TAU / 18) - TAU / 36
    r_ = np.hypot(q - (CUP - 1.9), t * CUP)
    lay(a, on((1.35 - r_) * S * 0.6), ramp(on(lit(dome(r_, 1.35) * S, 0.9, 0.6, 12)), OLD))
    lay(a, on((GLASS + 1.2 - q) * S * 0.6), np.array([30, 10, 6.0]))
    z = np.sqrt(np.maximum(1 - (q / GLASS) ** 2, 0))
    v = 0.3 + 0.3 * z + 0.26 * on((x + y) / GLASS * 0.8) * (q / GLASS) ** 2
    c = ramp(on(v), AMBER)
    c = c + (np.array([255, 246, 222]) - c) * on(np.exp(-(((x + 3.9) / 2.9) ** 2 + ((y + 4.8) / 1.9) ** 2)) * 0.85)[..., None]
    lay(a, on((GLASS - q) * S * 0.7), c)


def lamp_lit():
    """what its light adds: the white heart, the warm glass, the halo round the cup"""
    S, n = 6, 144
    a, x, y = canvas(n, n, S)
    q = np.hypot(x, y)
    glass = smooth(GLASS + 1.0 - q, 0, 2.2)
    c = glass[..., None] * ramp(on(1 - q / GLASS), [(0, "#e07818"), (0.25, "#ffb648"), (0.55, "#ffe49a"), (1, "#fffdf2")])
    halo = 0.62 * np.exp(-((q / 21) ** 2)) + 0.3 * np.exp(-((q / 40) ** 2)) + 0.05 * np.exp(-((q / 58) ** 2))
    halo = halo * smooth(n / 2 - q, 0, 14)
    c = np.maximum(c, halo[..., None] * np.array([255, 150, 58.0]) * 0.9)
    k = c.max(-1) / 255
    a[..., 3] = on(k) * 255
    a[..., :3] = c / np.maximum(k, 1e-4)[..., None]
    save(a, "rl_lamp", (120, 120))


def band_edges(x):
    x = np.minimum(x, 1169 - x)
    return (np.interp(x, [-9, 0, 40, 100, 160, 240, 320, 372], [247, 240, 208, 176, 154, 132, 116, 108]),
            np.interp(x, [-9, 40, 100, 160, 240, 312, 372], [282, 244, 214, 192, 176, 164, 152]))


def arch(a, face, window, drape):
    """`a`: the arch, a px a unit; `face`: the band of its lamps, `window`: the counter's, `drape`: the cloth under the band. -> the same with its lamps out"""
    S = 4
    h, w = a.shape[:2]
    up = lambda m, k=1: np.asarray(Image.fromarray(np.float32(m)).resize((w * S, h * S), Image.BICUBIC), float)
    b = np.stack([up(a[..., i]) for i in range(4)], -1)
    face, window, drape = on(up(face)), on(up(window)), on(up(drape))
    y, x = np.mgrid[0 : h * S, 0 : w * S].astype(float)
    x, y = (x + 0.5) / S - 0.5, (y + 0.5) / S - 0.5
    # the band: enamel that goes round, a gold wire along each of its edges, small stars between the lamps
    top, low = band_edges(x)
    u = (y - top) / (low - top)
    deep = np.minimum(u, 1 - u) * (low - top) * 0.88
    v = 0.12 + 0.52 * np.exp(-(((u - 0.3) / 0.24) ** 2)) + 0.12 * np.exp(-(((u - 0.86) / 0.1) ** 2))
    c = ramp(on(v), CORE)
    c = c * (0.45 + 0.55 * smooth(deep, 0, 5))[..., None]
    c = c + (255 - c) * (0.3 * np.exp(-(((u - 0.2) / 0.045) ** 2)))[..., None]
    wire = dome(deep - 5.6, 1.0)
    put(c, on(1.6 - np.abs(deep - 5.9)) * 0.6, SHADE)
    put(c, on((1.0 - np.abs(deep - 5.6)) * S * 0.6), ramp(on(0.42 + 0.3 * (u < 0.5)) + 0 * wire, OLD))
    mids = [((LAMPS[i][0] + LAMPS[i + 1][0]) / 2) for i in (0, 1, 2)] + [12]
    for m in mids + [1169 - m for m in mids]:
        t, l = band_edges(np.array(m))
        k = star(x - m, y - (t + l) / 2, 7.4, 4, 0.34)
        put(c, on(blur(on((k + 0.6) * 2), 1.0 * S) * 0.8), SHADE)
        put(c, on((k + 0.2) * S * 0.6), ramp(on(lit(blur(np.maximum(k, 0) * 1.4 * S, 0.3 * S), 0.9, 0.6, 12) * 0.95), OLD))
    put(b, face, c)
    # the drape: soft velvet folds instead of lines of light, deep where the band hangs over it
    l = (0.35 * b[..., 0] + 0.55 * b[..., 1] + 0.1 * b[..., 2]) / 255
    m = np.maximum(blur(drape, 4.2 * S), 0.02)
    form = blur(l * drape, 4.2 * S) / m
    wide = blur(l * drape, 15 * S) / np.maximum(blur(drape, 15 * S), 0.02)
    fold = np.tanh((form - wide) * 7.5)
    pile = noise(np.random.default_rng(5), l.shape, 0.5 * S, 0.9 * S, False) * 0.012
    over = 1 - smooth(y - low, 2, 34)
    v = 0.36 + 0.22 * fold - 0.26 * over + pile
    c = ramp(on(v), [(0, "#05021c"), (0.2, "#150a48"), (0.4, "#2e1a86"), (0.58, "#5236c4"), (0.76, "#8468ee"), (1, "#d0c0ff")])
    put(b, drape, c)
    # the fringe: lit from the lamps over its middle, brown at its ends
    r, g, bl = b[..., 0], b[..., 1], b[..., 2]
    e = np.minimum(x, 1169 - x)
    fringe = smooth(y, 246, 252) * smooth(e, 22, 30) * (1 - smooth(e, 206, 212)) * on((r - bl * 1.3) / 40) * (y > low + 6) * (1 - window)
    lm = on((0.4 * r + 0.6 * g) / 255)
    glow = 0.62 + 0.5 * np.exp(-(((e - 128) / 52) ** 2)) - 0.34 * smooth(y, 284, 318)
    put(b, on(fringe), ramp(on((lm**1.25) * glow * 0.98 + 0.02), SILK))
    # the counter's window: deeper, the light of the frame on its lower edge
    q = blur(window, 5 * S)
    b[..., :3] *= (1 - window * (0.5 * smooth(1 - q, 0.05, 0.5) + 0.35 * on(1 - (y - 213) / 26)))[..., None]
    for lx, ly in LAMPS:
        i0, i1, j0, j1 = int((ly - 26) * S), int((ly + 28) * S), max(0, int((lx - 26) * S)), min(w * S, int((lx + 28) * S))
        p = b[i0:i1, j0:j1]
        yy, xx = np.mgrid[i0:i1, j0:j1].astype(float)
        lamp_out(p, (xx + 0.5) / S - 0.5 - lx, (yy + 0.5) / S - 0.5 - ly, S)
    b = np.clip(b, 0, 255)
    k = b[..., 3:] / 255
    p = np.stack([np.asarray(Image.fromarray(np.float32(c)).resize((w, h), Image.LANCZOS), float) for c in np.moveaxis(np.dstack([b[..., :3] * k, b[..., 3:]]), 2, 0)], -1)
    p[..., :3] = p[..., :3] / np.maximum(p[..., 3:] / 255, 1 / 255)
    p = np.clip(p, 0, 255)
    p[a[..., 3] < 1] = 0
    p = metal(p)
    # what it throws on the drums and on the symbols under it
    s = np.zeros((352 + 160, w))
    s[26 : 26 + h] = p[..., 3] / 255
    s = np.maximum(0.86 * blur(s, 8), 0.6 * blur(np.roll(s, 12, 0), 20))[300 : 300 + 156]
    s = s * smooth(156 - np.arange(156)[:, None], 0, 60)
    sh = np.dstack([np.broadcast_to(SHADE, (*s.shape, 3)), on(s * 0.9) * 255])
    save(sh, "rl_top_sh", (292, 39))
    return p


def metal(a):
    """the gold of the arch in the metal of the console and the columns: less orange, brown in its depths, cream on its edges, its chasing crisper. The word, the lamps
    and the silk stay as they are"""
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(float)
    red, g, b = a[..., 0], a[..., 1], a[..., 2]
    gold = on((red - b * 1.18 - 8) / 34) * on((g - red * 0.36) / (red * 0.12 + 4))
    # not the letters with their outline; not the fringe under the drape; not the lamps and the rubies
    word = smooth(x, 418, 432) * smooth(752 - x, 0, 14) * smooth(y, 94, 102) * smooth(199 - y, 0, 8)
    word = word * np.maximum(smooth(x + (y - 110) * -0.32, 422, 432) * smooth(1169 - x + (y - 110) * -0.32, 422, 432), 0)
    e = np.minimum(x, w - 1 - x)
    top, low = band_edges(x)
    silk = smooth(y, 244, 252) * smooth(e, 20, 30) * (1 - smooth(e, 203, 209)) * (y > low + 6)
    lamps = np.zeros((h, w))
    for lx, ly, rx, ry in [(*m, CUP + 2, CUP + 2) for m in LAMPS] + [(581.5, 67, 35, 38), (235, 105.5, 18, 18), (934, 105.5, 18, 18)]:
        lamps = np.maximum(lamps, smooth((1 - np.hypot((x - lx) / rx, (y - ly) / ry)) * rx, 0, 2))
    k = gold * (1 - word) * (1 - silk) * (1 - lamps)
    l = (0.35 * red + 0.55 * g + 0.1 * b) / 255
    al = a[..., 3] / 255
    # against the clear air round it nothing is sharpened: no light rim
    fine = lambda s: l - blur(l * al, s) / np.maximum(blur(al, s), 0.05)
    solid = smooth(blur(al, 1.6), 0.86, 1)
    v = l + solid * (0.75 * fine(0.9) + 0.55 * fine(3.2))
    c = ramp(on((v - 0.15) * 1.18), ARCHED)
    o = a.copy()
    put(o, 0.86 * k, c)
    return np.clip(o, 0, 255)


def crest():
    """(once, on the one make-home.py cuts off the discount's chest) the ornament on the bars between the rows, in the same metal"""
    p = HOME / "rl_crest.png"
    i = Image.open(p)
    if "metal" in i.info:
        return
    a = np.asarray(i.convert("RGBA"), float)
    k = on((a[..., 0] - a[..., 2] * 1.18 - 8) / 34) * on((a[..., 1] - a[..., 0] * 0.36) / (a[..., 0] * 0.12 + 4))
    l = (0.35 * a[..., 0] + 0.55 * a[..., 1] + 0.1 * a[..., 2]) / 255
    put(a, 0.86 * k, ramp(on((l - 0.15) * 1.18), ARCHED))
    done = PngInfo()
    done.add_text("metal", "1")
    Image.fromarray(np.uint8(np.clip(a, 0, 255) + 0.5)).save(p, optimize=True, pnginfo=done)


def chased():
    """(on the arch as make-home.py left it before it knew `metal`, once: from tools/make-home.py on `arch` does it) the arch and its two shoulders"""
    p = HOME / "rl_top.png"
    i = Image.open(p).convert("RGBA")
    if "metal" in Image.open(p).info:
        return
    a = metal(np.asarray(i, float))
    done = PngInfo()
    done.add_text("metal", "1")
    for n, b in ((p, a), (HOME / "rl_sc_arch.png", bare(a))):
        b = np.uint8(np.clip(b, 0, 255) + 0.5)
        b[b[..., 3] < 1] = 0
        Image.fromarray(b).save(n, optimize=True, pnginfo=done)


def bare(a):
    """the arch behind the discount's sign: its two shoulders, without the word and the counter"""
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(float)
    e = np.minimum(x, w - 1 - x)
    top, low = band_edges(x)
    b = a.copy()
    # the scrolls on the band's upper edge begin where the sign is: only the rail stays
    over = top - 11.5 - y
    b[..., 3] *= 1 - smooth(e, 84, 92) * on(over + 0.5)
    b[..., 3] *= 1 - smooth(e, 196, 226) * (y < 330)
    b[..., 3] *= 1 - smooth(e, 206, 214) * (y > low)
    return b


def cell():
    """a drum of the counter: violet enamel that goes round, a thin gold edge on each side; over its digit: the shade of the round and the glass"""
    S, W, H = 8, 103, 112
    a, x, y = canvas(W, H, S)
    t = y / (H / 2)
    side = W / 2 - np.abs(x)
    v = 0.1 + 0.5 * np.sqrt(np.maximum(1 - (t * 0.98) ** 2, 0)) ** 1.5 + 0.16 * np.exp(-(((t + 0.34) / 0.2) ** 2))
    a[..., :3] = ramp(on(v * (0.82 + 0.18 * smooth(side, 3, 16))), CORE)
    a[..., 3] = 255
    # fine ribs of the drum beside its edges
    rib = np.mod(y * (1 + 0.35 * t * t), 7.0) - 3.5
    put(a, on(1.1 - np.abs(rib)) * smooth(9.5 - np.abs(side - 6.5) * 3, 0, 4) * 0.5, SHADE)
    save(a, "rl_cell", (206, 224))
    a, x, y = canvas(W, H, S)
    t = np.abs(y) / (H / 2)
    lay(a, on(0.92 * smooth(t, 0.5, 1.02) ** 1.3), SHADE)
    for c, r in ((W / 2 - 1.6, 1.6),):
        d = np.abs(np.abs(x) - c)
        lay(a, on((3.4 - np.abs(np.abs(x) - c + 0.4)) * 0.6) * 0.55, SHADE)
        lay(a, on((r - d) * S * 0.6), ramp(on(0.2 + 0.62 * np.sqrt(np.maximum(1 - (y / (H / 2)) ** 2, 0)) * (0.8 + 0.5 * np.exp(-(((y + 16) / 16) ** 2)))), BRASS))
    sheen = np.exp(-(((y + 25 - x * 0.05) / 9) ** 2)) * smooth(side, 2, 8)
    lay(a, on(0.17 * sheen), np.array([226, 220, 255.0]))
    lay(a, on(0.1 * np.exp(-(((y - 44) / 3.4) ** 2)) * smooth(side, 2, 8)), np.array([190, 170, 255.0]))
    save(a, "rl_cell_glass", (206, 224))


def nought():
    """a place of the counter with nothing in it: the nought is stamped into the enamel, dark where the stamp goes down under the lamp, lilac light on the edge across from it; it lies
    in its box as the nought of the digits' strip (rl_dw) does"""
    S = 8
    a, x, y = canvas(100, 130, S)
    y = y + 3.5
    oval = lambda rx, ry: (1 - ((np.abs(x) / rx) ** 2.3 + (np.abs(y) / ry) ** 2.3) ** (1 / 2.3)) * np.minimum(rx, ry)
    d = np.minimum(oval(39.0, 40.0), -oval(21.5, 25.5))
    inside = on(d * S * 0.6)
    deep = blur(3.4 * smooth(d, -0.6, 3.4) * S, 0.5 * S)
    gy, gx = np.gradient(deep)
    side = (gx * 0.6 + gy * 0.8) / 1.3  # over 0: the wall under the lamp, in the shade; under 0: the one that looks at it
    lay(a, inside * 0.72, np.array([20, 11, 84.0]))
    lay(a, inside * 0.3 * on((y + 40) / 80), np.array([120, 98, 240.0]))
    lay(a, on(side * 1.5) * on(d + 1.4) * 0.85, np.array([10, 4, 50.0]))
    lay(a, on(-side * 1.5) * on(d + 1.4) * 0.9, np.array([176, 160, 255.0]))
    line = np.exp(-(((d + 0.3) / 0.7) ** 2))
    lay(a, line * (0.3 + 0.35 * on((y + x * 0.4) / 40)), np.array([190, 176, 255.0]))
    save(a, "rl_nought", (200, 260))


def back():
    """the way back: violet enamel in a gold rim, a cream arrow on it"""
    S = 8
    a, x, y = canvas(76, 76, S)
    q = np.hypot(x, y)
    drop(a, on((33 - q) * S), S, 0.8, 2.4, 2.2, 0.8)
    h = 4.4 * smooth(34 - q, 0, 3) - 6.5 * smooth(28.6 - q, 0, 4)
    lay(a, on((34 - q) * S * 0.7), ramp(on(lit(h * S, 0.75, 0.6, 14) * 0.95 + 0.02), OLD))
    lay(a, on((27.6 - q) * S * 0.7), np.array([10, 4, 40.0]))
    z = np.sqrt(np.maximum(1 - (q / 26.6) ** 2, 0))
    v = 0.16 + 0.34 * z + 0.24 * on(-(y + x * 0.4) / 26) + 0.12 * on((y - 8) / 18) * z
    c = ramp(on(v), CORE)
    shine = on(1 - ((x / 19) ** 2 + ((y + 14.5) / 9.5) ** 2)) ** 0.7 * on((-y) / 16)
    lay(a, on((26.6 - q) * S * 0.7), c + (np.array([236, 228, 255.0]) - c) * (0.34 * shine)[..., None])

    def stroke(px, py, qx, qy):
        t = np.clip(((x - px) * (qx - px) + (y - py) * (qy - py)) / ((qx - px) ** 2 + (qy - py) ** 2), 0, 1)
        return np.hypot(x - px - t * (qx - px), y - py - t * (qy - py))

    d = 4.3 - np.minimum(stroke(-8, 0, 4.5, -12), stroke(-8, 0, 4.5, 12))
    lay(a, blur(on(np.roll(d, (int(1.6 * S), int(0.6 * S)), (0, 1)) * 2), 0.9 * S) * 0.85 * on((26.6 - q) * S), np.array([10, 4, 40.0]))
    lay(a, on((d + 1.1) * S * 0.6), np.array([70, 34, 10.0]))
    lay(a, on(d * S * 0.6), ramp(on(0.6 + 0.4 * lit(dome(4.3 - d, 4.3) * S, 0.8, 0.5, 12) - 0.012 * (y + 12)), [(0, "#c88a34"), (0.5, "#f4c866"), (0.8, "#fff0c8"), (1, "#fffcf0")]))
    save(a, "rl_back", (152, 152))


def axle():
    """the counter's shaft on the left of its drums, with the bearing it lies in; a gear stands on it"""
    S = 8
    a, x, y = canvas(120, 40, S)
    d = 5.0 - np.abs(y)
    drop(a, on(d * S), S, 0, 3, 1.6, 0.8)
    lay(a, on(d * S * 0.7), ramp(on(lit(dome(y, 5.0) * S, 0.7, 0.5, 12) * 0.86), BRASS))
    for c, hh, hw in ((-46, 15, 6), (-36, 10.5, 4), (44, 8.5, 6), (52, 11.5, 3)):
        k = np.minimum(hh - np.abs(y), hw - np.abs(x - c))
        drop(a, on(k * S), S, 1, 2, 1.4, 0.7)
        lay(a, on(k * S * 0.7), ramp(on(lit((dome(y / hh * 10, 10) + 1.4 * smooth(k, 0, 2)) * S, 0.6, 0.5, 12) * 0.92), BRASS))
    save(a, "rl_axle", (240, 80))


PARTS = {"cloth": cloth, "column": column, "bar": bar, "light": light, "lamp": lamp_lit, "cell": cell, "nought": nought, "axle": axle, "back": back}
if __name__ == "__main__":
    for part in sys.argv[1:] or PARTS:
        {"arch": chased, "crest": crest}.get(part, PARTS.get(part))()
        print(part)
