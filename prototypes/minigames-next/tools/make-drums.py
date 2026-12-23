# Paints the drums of «Барабаны» (design/parts/reelsField.ts) into art/: python3 tools/make-drums.py. The cloth of a cell (velvet or silk,
# damask, the embroidered medallion, the hoops at its sides), the same run together for a drum at speed, the bar between two rows, the ruby
# crest, the shadows of the eight symbols, the star and the lamp's light. The crest and the damask are cut from the paintings of the discount's
# chest (rl_sc_lid) and of the video's first frame (rl_fm_frame as it was in the commit CARVED); needs numpy and Pillow.
import io
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

A = str(Path(__file__).resolve().parent.parent / "art") + "/"
CARVED = "512d6ae33"
rng = np.random.default_rng(7)
W, H = 876, 1200  # 3 px a unit: 292 x 400


def blur(a, s, wrap=False):
    # gaussian by fft (vertical wrap for seamless)
    if s <= 0:
        return a
    h, w = a.shape
    p = 0 if wrap else int(3 * s)
    b = np.pad(a, ((p, p), (int(3 * s), int(3 * s))), mode="edge")
    hh, ww = b.shape
    fy = np.fft.fftfreq(hh)[:, None]
    fx = np.fft.rfftfreq(ww)[None]
    g = np.exp(-2 * (np.pi * s) ** 2 * (fx * fx + fy * fy))
    r = np.fft.irfft2(np.fft.rfft2(b) * g, s=b.shape)
    q = int(3 * s)
    return r[p : hh - p if p else hh, q : ww - q]


def blur2(a, sx, sy):
    h, w = a.shape
    q = int(3 * sx) + 1
    b = np.pad(a, ((0, 0), (q, q)), mode="reflect")
    hh, ww = b.shape
    fy = np.fft.fftfreq(hh)[:, None]
    fx = np.fft.rfftfreq(ww)[None]
    g = np.exp(-2 * np.pi**2 * ((sx * fx) ** 2 + (sy * fy) ** 2))
    return np.fft.irfft2(np.fft.rfft2(b) * g, s=b.shape)[:, q : ww - q]


def noise(sx, sy):
    n = blur2(rng.standard_normal((H, W)), sx, sy)
    return n / n.std()


def lut(v, stops):
    v = np.clip(v, 0, 1)
    xs = [s[0] for s in stops]
    c = np.array([[int(s[1][i : i + 2], 16) for i in (1, 3, 5)] for s in stops], float)
    return np.stack([np.interp(v, xs, c[:, i]) for i in range(3)], -1)


GOLD = [(0, "#2a0c04"), (0.18, "#6b3206"), (0.36, "#b06a10"), (0.52, "#dd9a1e"), (0.68, "#f7c23c"), (0.84, "#ffe684"), (1, "#fffbe0")]
RICH = [(0, "#6e3004"), (0.28, "#b2620a"), (0.52, "#e89e18"), (0.76, "#ffc930"), (1, "#ffee9a")]


def relief(mask, soft, k, ang=(-0.55, -0.8)):
    """mask 0..1 -> gold colours by the slope of its rounded height"""
    hgt = blur(mask, soft) * 0.65 + blur(mask, soft * 0.45) * 0.35
    gy, gx = np.gradient(hgt)
    s = (gx * ang[0] * -1 + gy * ang[1] * -1) * k
    n = 1 / np.sqrt(1 + (gx * k) ** 2 + (gy * k) ** 2)
    return np.clip(0.5 + 0.42 * s * n + 0.12 * (hgt - 0.6), 0, 1)


yy, xx = np.mgrid[0:H, 0:W].astype(float)
SS = 3


def draw(fn):
    im = Image.new("L", (W * SS // 1, H * SS // 1), 0)
    fn(ImageDraw.Draw(im))
    return np.asarray(im.resize((W, H), Image.LANCZOS), float) / 255


HOOP = 54  # px: 18 units a side


def ogee(off, wid):
    t = np.linspace(-1, 1, 400)
    cx = W / 2
    hw = (W / 2 - HOOP - 34) - off
    hh = H / 2 - 86 - off * 1.5
    x = hw * (0.5 + 0.5 * np.cos(np.pi * t)) ** 0.72
    y = H / 2 + t * hh
    p = [(cx + a, b) for a, b in zip(x, y, strict=False)] + [(cx - a, b) for a, b in zip(x[::-1], y[::-1], strict=False)]

    def f(d):
        q = [(a * SS, b * SS) for a, b in p]
        d.line(q + [q[0], q[1]], fill=255, width=int(wid * SS), joint="curve")

    return draw(f), p


def inside(p):
    return draw(lambda d: d.polygon([(a * SS, b * SS) for a, b in p], fill=255))


def beads(p, step, r):
    q = np.array(p)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    n = int(d[-1] / step)
    u = np.linspace(0, d[-1], n, endpoint=False)
    X = np.interp(u, d, q[:, 0])
    Y = np.interp(u, d, q[:, 1])
    return draw(lambda c: [c.ellipse([(a - r) * SS, (b - r) * SS, (a + r) * SS, (b + r) * SS], fill=255) for a, b in zip(X, Y, strict=False)])


def keyed(name, box, commit=None):
    """a piece of gold with a ruby off its violet enamel"""
    src = io.BytesIO(subprocess.run(["git", "show", f"{commit}:./{name}"], cwd=A, check=True, capture_output=True).stdout) if commit else A + name
    im = np.asarray(Image.open(src).convert("RGBA").crop(box), float)
    r, g, b, a = [im[..., i] for i in range(4)]
    viol = np.clip((b - np.maximum(g * 1.25, r * 0.62)) / 46, 0, 1)  # enamel: blue over green and red
    ruby = np.clip((r - b * 1.12) / 40, 0, 1)
    al = np.clip(1 - viol, 0, 1)
    al = np.maximum(al * (np.clip((r - 38) / 40, 0, 1)), ruby)
    return im[..., :3], al * a / 255


def big(im, k):
    return im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)


def grey(a):
    return Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255))


def crest():
    """the diamond ruby with its scrolls, off the chest's lid"""
    x0, y0, x1, y1 = 194, 103, 504, 270
    rgb, al = keyed("rl_sc_lid.png", (x0, y0, x1, y1))
    al = al.copy()
    h, w = al.shape
    Y, X = np.mgrid[0:h, 0:w]
    cx = 348.5 - x0
    cy = 181 - y0
    # the scrolls' outline over the lid's cogs and ledge
    keep = np.clip((249 - y0) - Y, 0, 1)
    side = np.maximum(x0 + 5 - (X + x0), (X + x0) - (501))
    keep = keep * np.clip(-side, 0, 1)
    r = np.hypot(X - (238 - x0), (Y - (210 - y0)))
    r2 = np.hypot(X - (459 - x0), Y - (210 - y0))
    keep = np.where((X < 238 - x0) & (r > 42), keep * np.clip(43 - r, 0, 1), keep)
    keep = np.where((X > 459 - x0) & (r2 > 42), keep * np.clip(43 - r2, 0, 1), keep)
    al *= keep
    d = 1 - (abs(X - cx) / 67 + abs(Y - cy) / np.where(Y < cy, 74, 87))
    al = np.maximum(al, np.clip(d * 30, 0, 1) * (np.hypot(0, 0) == 0) * (rgb[..., 0] > 90))
    return Image.merge("RGBA", [*Image.fromarray(np.uint8(rgb)).split(), grey(al)])


def stud():
    """a round ruby in its ring, off the lid's strap"""
    c = Image.open(A + "rl_sc_lid.png").convert("RGBA").crop((90, 132, 160, 206))
    w, h = c.size
    m = Image.new("L", (w * 4, h * 4), 0)
    ImageDraw.Draw(m).ellipse([3 * 4, 3 * 4, (w - 2) * 4, (h - 3) * 4], fill=255)
    c.putalpha(m.resize((w, h), Image.LANCZOS))
    return c


def hoop():
    """a hoop, HOOP px wide, tiled downwards: two rims, between them gold drops in dark ruby enamel; -> rgb, for the left side"""
    w = HOOP
    n = 18
    per = H / n
    Y, X = np.mgrid[0:H, 0:w].astype(float)
    v = np.tile(np.interp(X[0], [0, 3, 7, 11, 15, w - 16, w - 12, w - 8, w - 4, w - 1], [0.22, 0.7, 1, 0.74, 0.34, 0.34, 0.74, 1, 0.7, 0.22]), (H, 1))
    c = lut(v, RICH)
    en = lut(0.5 + 0.25 * np.cos((X - w / 2) / 9), [(0, "#1c0210"), (0.5, "#6a0826"), (1, "#b01640")])
    band = ((X >= 15) & (X <= w - 16))[..., None]
    c = np.where(band, en, c)
    y = (Y % per) - per / 2
    x = X - (w - 1) / 2
    d = np.hypot(x / 11, y / (per * 0.40))
    a = np.clip((1 - d) * 7, 0, 1)
    z = np.sqrt(np.clip(1 - d * d, 0, 1))
    lit = np.clip(0.30 + 0.55 * z - 0.30 * (x / 11) - 0.34 * (y / (per * 0.4)), 0, 1)
    s = np.clip((1.22 - np.hypot(x / 11, (y - 3) / (per * 0.40))) * 4, 0, 1)[..., None]
    c = np.where(band, c * (1 - 0.55 * s), c)
    return c * (1 - a[..., None]) + lut(lit, RICH) * a[..., None]


def cloth(theme):
    if theme == "velvet":
        base = 0.385 + 0.045 * noise(90, 110) + 0.022 * noise(16, 34) + 0.02 * noise(1.1, 5) + 0.016 * noise(0.8, 0.8)
        stops = [(0, "#0e0322"), (0.25, "#210642"), (0.42, "#3a0a6a"), (0.60, "#6a18ac"), (0.78, "#a23ae0"), (1, "#d79aff")]
    else:
        # silk: fine crosswise weave and a slow shimmer
        weave = 0.5 * np.sin(yy * 2 * np.pi / 4) * 0.35 + 0.5 * np.sin(xx * 2 * np.pi / 6) * 0.2
        base = 0.60 + 0.03 * noise(90, 90) + 0.007 * noise(16, 1.4) + 0.012 * weave + 0.010 * noise(0.9, 0.9)
        stops = [(0, "#5a2a08"), (0.25, "#b0701e"), (0.45, "#e3b25a"), (0.60, "#f6d898"), (0.76, "#ffeec6"), (1, "#fffcf0")]
    return base, stops


def damask(soft):
    """the crown's scrolls of the video's frame, woven tone on tone in the four corners: each stands along a hoop, wide at the row's edge"""
    rgb, al = keyed("rl_fm_frame.png", (82, 62, 236, 172), CARVED)
    lum = np.clip((rgb[..., 0] * 0.55 + rgb[..., 1] * 0.45) / 255 * al, 0, 1)
    Y, X = np.mgrid[0 : lum.shape[0], 0 : lum.shape[1]]
    wing = Image.fromarray(np.uint8(lum * (np.hypot(X - 251, Y - 30) > 104) * 255))  # without the frame's round
    wing = wing.rotate(90, expand=True).transpose(0)
    wa = np.asarray(wing, float)
    hh, ww = wa.shape
    wing = big(Image.fromarray(np.uint8(wa * np.clip((ww - np.arange(ww)) / 14, 0, 1)[None] * np.clip(np.arange(hh) / 8, 0, 1)[:, None])), 1.75)
    dam = Image.new("L", (W, H), 0)
    x, y = HOOP + 10, 30
    for right in (False, True):
        for low in (False, True):
            q = wing.transpose(0) if right else wing
            q = q.transpose(1) if low else q
            dam.paste(q, (W - x - q.width if right else x, H - y - q.height if low else y))
    keep = 1 - blur(inside(ogee(-10, 1)[1]), 2) + soft * 0.55
    return np.asarray(dam, float) / 255 * keep


def embroider(col, vel, line, line2, bd):
    """the medallion's gold: the shadow it throws, then the thread, the thin one within it, the beads between them"""
    sh = blur(np.roll(np.maximum(line, line2), (6, 3), (0, 1)), 5)
    col *= 1 - (sh * (0.75 if vel else 0.45))[..., None]
    twist = 0.12 * np.sin((xx + yy) * 2 * np.pi / 7)  # the thread's twist
    v = relief(line, 3.6, 8) + 0.13 + twist * line
    c = lut(v, RICH)
    col = col * (1 - line[..., None]) + c * line[..., None]
    k = (line2 * 0.8)[..., None]
    col = col * (1 - k) + lut(relief(line2, 1.6, 5) + 0.14, RICH) * k
    sh = blur(np.roll(bd, (2, 1), (0, 1)), 1.6)
    col *= 1 - (sh * 0.5)[..., None]
    c = lut(np.clip(relief(bd, 2.2, 5) + 0.24, 0, 1), RICH)
    col = col * (1 - bd[..., None]) + c * bd[..., None]
    return col


def tile(theme):
    vel = theme == "velvet"
    base, stops = cloth(theme)
    line, p = ogee(0, 11)
    line2, p2 = ogee(27, 4.4)
    _, p3 = ogee(15, 1)
    bd = beads(p3, 19, 5)
    ins = inside(p2)
    soft = blur(ins, 16)
    # the light pool of the medallion: warm heart a little over the middle
    r = np.hypot((xx - W / 2) / (W * 0.40), (yy - H * 0.50) / (H * 0.36))
    pool = np.exp(-(r**2) * 1.5)
    base = base + soft * 0.05 + pool * (0.21 if vel else 0.12) * soft
    # fan of fine rays woven into the medallion's ground
    a = np.arctan2(yy - H * 0.5, xx - W / 2)
    ray = np.cos(a * 28) * 0.5 + 0.5
    base = base + soft * np.clip(r * 1.2, 0, 1) * (ray - 0.5) * (0.045 if vel else 0.035)
    # a net of small lozenges with a dot in each, woven into the medallion's ground
    u = (xx - W / 2) / 46
    v_ = (yy - H / 2) / 62
    p1 = np.abs(((u + v_) % 1) - 0.5)
    p2_ = np.abs(((u - v_) % 1) - 0.5)
    net = np.clip(1 - np.minimum(0.5 - p1, 0.5 - p2_) / 0.05, 0, 1)
    dot = np.clip(1 - np.hypot(0.5 - p1, 0.5 - p2_) / 0.17, 0, 1) ** 0.6
    base = base + soft * (net * (0.055 if vel else -0.06) + dot * (0.16 if vel else -0.16)) * (1 - 0.35 * pool)

    dm = damask(soft)
    gy, gx = np.gradient(blur(dm, 1.6))
    if vel:
        base = base - 0.07 * (1 - soft)  # darker outside the medallion
        base = base + dm * 0.17 + np.clip(-(gx * 0.5 + gy) * 1.3, -0.12, 0.2)
    else:
        base = base - 0.11 * (1 - soft) - dm * 0.10 + np.clip(-(gx * 0.5 + gy) * 1.4, -0.2, 0.2)
    base = np.clip(base, 0.03, 0.97)
    col = lut(base, stops)
    # a warm heart and gold thread glints in the damask
    if vel:
        col += (pool * soft)[..., None] * np.array([64, 14, 34])
        edge_ = np.clip(-(gx * 0.5 + gy) * 5, 0, 1)
        k_ = (dm * (0.44 + 0.5 * edge_))[..., None]
        col = (
            col * (1 - k_)
            + lut(0.34 + dm * 0.40 + edge_ * 0.25, [(0, "#2a0c52"), (0.4, "#6a36a8"), (0.62, "#b0762e"), (0.8, "#e8b850"), (1, "#fff0b8")]) * k_
        )
    else:
        col += (pool * soft)[..., None] * np.array([8, 6, 0])
        col = col * (1 - (dm * 0.42)[..., None]) + lut(0.38 + dm * 0.42 + np.clip(-(gx + gy) * 1.2, -0.2, 0.3), GOLD) * (dm * 0.42)[..., None]
    col = embroider(col, vel, line, line2, bd)
    # ---- at the hoops and between the rows it is darker: the cloth goes round under them
    e = np.minimum(xx - HOOP, W - 1 - HOOP - xx)
    edge = np.clip(1 - e / 46, 0, 1) ** 2
    col *= (1 - edge * (0.72 if vel else 0.5))[..., None]
    s = np.minimum(yy, H - 1 - yy)
    seam = np.clip(1 - s / 90, 0, 1) ** 2
    col *= (1 - seam * (0.45 if vel else 0.28))[..., None]
    if not vel:
        col += (edge * 0.5 + seam * 0.3)[..., None] * np.array([30, 6, 18])
    hp = hoop()
    col[:, :HOOP] = hp
    col[:, W - HOOP :] = hp[:, ::-1]
    return Image.fromarray(np.uint8(np.clip(col, 0, 255)))


def ledge(theme, crested=True):
    """what parts two rows: a moulded bar from hoop to hoop, the diamond ruby with its scrolls on it, rubies on the hoops"""
    w, h = W, 390
    by = 292
    bh = 34
    Image.new("RGBA", (w, h), (0, 0, 0, 0))
    Y, X = np.mgrid[0:h, 0:w].astype(float)
    t = (Y - by) / bh
    pf = np.interp(t[:, 0], [0, 0.1, 0.24, 0.36, 0.44, 0.62, 0.72, 0.86, 1], [0.25, 0.7, 0.98, 0.66, 0.22, 0.30, 0.62, 0.9, 0.18])
    v = np.tile(pf[:, None], (1, w))
    # beads in its groove
    bx = ((X - w / 2) % 15) - 7.5
    b = np.clip(1 - np.hypot(bx, (Y - by - bh * 0.52)) / 5.2, 0, 1)
    v = np.where(b > 0, 0.45 + 0.55 * b**0.6 - 0.18 * (bx + Y - by - bh * 0.52) / 6, v)
    glow = np.exp(-(((X - w * 0.5) / (w * 0.24)) ** 2)) * 0.10
    c = lut(np.clip(v + glow - 0.03, 0, 1), RICH)
    al = ((Y >= by) & (Y < by + bh) & (X > HOOP * 0.6) & (X < w - HOOP * 0.6)).astype(float)
    bar = Image.merge("RGBA", [*Image.fromarray(np.uint8(np.clip(c, 0, 255))).split(), grey(al)])
    cr = big(crest(), 1.92)
    st = big(stud(), 1.32)
    top = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    top.alpha_composite(bar)
    if crested:
        top.alpha_composite(cr, ((w - cr.width) // 2 + 3, by + bh - cr.height + 2))
    for x in (HOOP // 2, w - HOOP // 2):
        top.alpha_composite(st, (max(0, min(w - st.width, x - st.width // 2)), by + bh // 2 - st.height // 2))
    a = np.asarray(top.split()[3], float) / 255
    sh = np.clip(blur(np.roll(a, (16, 3), (0, 1)), 12) * 1.0 + blur(np.roll(a, (5, 1), (0, 1)), 4) * 0.5, 0, 0.82)
    dark = (6, 1, 18) if theme == "velvet" else (52, 16, 22)
    s = Image.merge("RGBA", [Image.new("L", (w, h), v) for v in dark] + [grey(sh * (1 if theme == "velvet" else 0.8))])
    s.alpha_composite(top)
    return s


def shadow(sym):
    """what a symbol throws on the drum: its own outline, soft"""
    a = Image.open(A + f"rl_s_{sym}.png").convert("RGBA").split()[3]
    k = 110 / max(a.size)
    a = a.resize((round(a.width * k), round(a.height * k)), Image.LANCZOS)
    p = 17
    m = Image.new("L", (a.width + 2 * p, a.height + 2 * p), 0)
    m.paste(a, (p, p))
    m = m.filter(ImageFilter.GaussianBlur(5.5))
    return Image.merge("RGBA", [Image.new("L", m.size, 0)] * 3 + [m])


def twinkle():
    n = 192
    Y, X = np.mgrid[0:n, 0:n] - (n - 1) / 2
    r = np.hypot(X, Y) / (n / 2)

    def ray(u, v, w, long):
        return np.clip(1 - abs(u) / (n / 2) / long, 0, 1) ** 2.2 * np.exp(-((v / (w * (1.05 - np.minimum(1, abs(u) / (n / 2) / long)) + 0.25)) ** 2))

    q = (X + Y) / 2**0.5
    z = (X - Y) / 2**0.5
    v = (
        ray(X, Y, 2.6, 1)
        + ray(Y, X, 2.6, 1)
        + 0.5 * ray(q, z, 1.6, 0.5)
        + 0.5 * ray(z, q, 1.6, 0.5)
        + np.exp(-((r / 0.085) ** 2))
        + 0.28 * np.exp(-((r / 0.26) ** 2))
    )
    v = np.clip(v, 0, 1) * np.clip((1 - r) * 12, 0, 1)
    w = np.clip(v * 1.6 - 0.55, 0, 1)[..., None]
    c = np.array([255, 206, 110]) * (1 - w) + np.array([255, 252, 238]) * w
    return Image.merge("RGBA", [*Image.fromarray(np.uint8(c)).split(), grey(v)])


def haze():
    """a light of the stage: soft at its sides and at its foot"""
    w, h = 192, 384
    Y, X = np.mgrid[0:h, 0:w].astype(float)
    t = Y / (h - 1)
    s = 0.10 + 0.27 * t
    v = np.exp(-(((X / (w - 1) - 0.5) / s) ** 2) * 1.6) * np.clip(t / 0.05, 0, 1) * (1 - t) ** 1.25 * (0.55 + 0.45 * (1 - t))
    e = np.minimum(X, w - 1 - X) / 14
    v *= np.clip(e, 0, 1)
    return Image.merge("RGBA", [Image.new("L", (w, h), x) for x in (255, 226, 160)] + [grey(v * 1.0)])


def bar(theme):
    full = ledge(theme, False).crop((0, 262, W, 390))
    return full


SYMS = ["bird", "seven", "fan", "gram", "horse", "key", "rose", "masks"]


def calm(t):
    # the gold on the violet cloth a quarter weaker, the heart of the medallion a deep warm plum: the symbols, the violet ones too, stand off it
    im = np.asarray(t.convert("RGBA")).astype(float) / 255
    rgb = im[..., :3].copy()
    h, w = rgb.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    x, y = 2 * x / w - 1, 2 * y / h - 1
    inn = np.clip((0.86 - np.abs(x)) / 0.03, 0, 1)[..., None]  # not the hoops
    ground = np.dstack([blur(rgb[..., i], 26) for i in range(3)])
    line = blur((rgb[..., 2] <= rgb[..., 0]).astype(float), 1)[..., None]
    rgb += (ground * [0.75, 0.75, 1] - rgb) * inn * line * 0.27
    heart = np.exp(-(x * x / 0.32 + y * y / 0.3))[..., None] * (1 - line) * inn
    plum = (rgb * [0.3, 0.59, 0.11]).sum(2, keepdims=True) * np.array([1.4, 0.336, 1.4])
    rgb += (plum - rgb) * heart * 0.75
    im[..., :3] = np.clip(rgb, 0, 1)
    return Image.fromarray(np.uint8(im * 255 + 0.5), "RGBA")


def save():
    # the light drums (c == "i") and the crest are painted over by make-champagne.py: run it after this one
    for th, c in (("velvet", "v"), ("ivory", "i")):
        t = tile(th)
        cell = t.resize((584, 800), Image.LANCZOS)
        (calm(cell) if c == "v" else cell).save(A + f"rl_dr_{c}.png", optimize=True)
        m = np.asarray(t, float).mean(0, keepdims=True) * (0.76 if c == "v" else 0.9)
        Image.fromarray(np.uint8(np.repeat(m, 32, 0))).resize((292, 32), Image.LANCZOS).save(A + f"rl_paper_{c}.png")
        b = bar(th)
        b.resize((584, round(b.height * 2 / 3)), Image.LANCZOS).save(A + f"rl_row_{c}.png", optimize=True)
    c = crown()
    c.save(A + "rl_crest.png", optimize=True)
    for k in SYMS:
        x = shadow(k)
        x.save(A + f"rl_sh_{k}.png", optimize=True)
    twinkle().save(A + "rl_twinkle.png", optimize=True)
    haze().save(A + "rl_haze.png", optimize=True)


def crown():
    cr = big(crest(), 1.5)
    w, h = cr.width + 60, cr.height + 60
    t = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    t.alpha_composite(cr, (30, 22))
    a = np.asarray(t.split()[3], float) / 255
    sh = np.clip(blur(np.roll(a, (12, 2), (0, 1)), 9) * 0.95 + blur(np.roll(a, (4, 1), (0, 1)), 3) * 0.4, 0, 0.78)
    s = Image.merge("RGBA", [Image.new("L", (w, h), v) for v in (12, 2, 20)] + [grey(sh)])
    s.alpha_composite(t)
    return s


if __name__ == "__main__":
    save()
