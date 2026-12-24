# What is pressed and what is read on the console of the reels: python3 tools/make-desk.py [part ...]   (numpy, Pillow; the shapes and the light: relief.py, the stone: make-ruby.py)
# All of it is the main app's own: its capsule (button2) cut to the plates, its round buttons (cx_base, rd_green), its cross, bolt, star and ticket, its digits; the signs in the stone
# in the gold of its letters. It writes art/home/. The console they stand on is painted and cut by make-console.py.
import pathlib
import sys

import numpy as np
from PIL import ImageDraw, ImageFont

from relief import *

HERE = pathlib.Path(__file__).resolve().parent
ART, HOME, FONTS = HERE.parent / "art", HERE.parent / "art" / "home", HERE.parent / "src" / "assets" / "fonts"
W, H, S = 2000, 797, 2  # the console, units; px a unit
# the plates, units: the stars' and the tickets' (from the left), the row of spins, «fast» and «auto»; how high each row is, its middle
PLATE, ROW, KEY = (44, 606), (44, 665), ((1334, 1624), (1666, 1956))
HIGH_T, HIGH_B, MID_T, MID_B = 195, 195, 404, 641
INK, UMBER = (8, 3, 30), (52, 10, 4)
# the signs on the ruby in the gold of the app's letters
SIDE = [(0, "#4a1600"), (0.3, "#8c3c00"), (0.6, "#cc7000"), (0.85, "#fbb21a"), (1, "#ffe98c")]
FACE = [(0, "#fffdf0"), (0.16, "#fff4b4"), (0.42, "#ffe04d"), (0.5, "#ffd033"), (0.54, "#f7980e"), (0.7, "#ffb81c"), (0.9, "#ffdc56"), (1, "#fff2ae")]
CUT = [(0, "#7a2c00"), (0.2, "#b05400"), (0.42, "#ee9608"), (0.6, "#ffcf3a"), (0.8, "#fff0a0"), (1, "#ffffff")]


def keep(im, name):
    """beside its twin of the honey look, or alone where there is none"""
    im.save((HOME if (ART / f"{name}.png").exists() and name not in NEW else ART) / f"{name}.png", optimize=True)


NEW = ("rl_stop", "rl_stop_in", "rl_wd_dim", "rl_i_play", "rl_cap_l", "rl_cap_b", "rl_cap_s", "rl_cap_on")  # they have no twin


def grid(h, w, s=S):
    y, x = np.mgrid[0:h * s, 0:w * s].astype(np.float32)
    return (x + 0.5) / s, (y + 0.5) / s


def save(sheet, name, w, h):
    keep(sheet.image(w, h), name)


def cast(m, s, down=3.0, soft=2.5, k=0.6):
    """the shade a thing throws on what is under it: laid first"""
    return blur(np.roll(m, round(down * s), 0), soft * s) * k


def polished(sh, d, s, stops=None, edge=5.0, ink=(48, 2, 18), rim=3.4, shade=(24, 0, 10), down=5.0, soft=4.0, k=0.8, deep=0.0):
    """a piece of light gold in a dark line, its shade under it: arrows and signs. A cut round it lit on its upper left, a face under a wide light with the line of the
    horizon in it; `stops`: a face like satin instead. `d`: units inside; `deep`: how far its side is seen under it"""
    m = on(d * s + 0.5)
    n = round(deep * s)
    low = np.zeros_like(m)
    for i in range(n, -1, -1):
        r = np.roll(m, i, 0)
        low = low * (1 - r) + r * (1 - i / (n + 1))
    block = np.maximum.reduce([np.roll(d, i, 0) for i in range(0, n + 1, 2)])
    sh.lay(shade, cast(on((block + rim) * s), s, down, soft, k))
    sh.lay(ink, on((block + rim) * s + 0.5))
    if n:
        sh.lay(ramp(on(0.12 + 0.5 * low + 1.6 * np.gradient(blur(m, 2 * s), axis=1) * s), SIDE), on(block * s + 0.5))
    nx, ny, _ = normals(blur(np.clip(d, 0, edge), 0.7 * s) * s * 1.1)
    side = -(0.42 * nx + 0.9 * ny)
    rows = np.flatnonzero(m.max(1) > 0.5)
    y = np.clip((np.arange(d.shape[0], dtype=np.float32)[:, None] - rows[0]) / (rows[-1] - rows[0]), 0, 1)
    v = np.where(side > 0, 0.62 + 0.42 * side, 0.56 + 0.62 * side)
    sh.lay(ramp(on(v), stops) if stops else ramp(on(0.46 + 0.6 * side), CUT), m)
    face = on((d - edge) * s * 0.6 + 0.5)
    sh.lay(ramp(on(0.98 - 0.36 * y + 0.1 * np.exp(-(((y - 0.3) / 0.09) ** 2)) - 0.08 * smooth(y, 0.46, 0.52)), stops) if stops else ramp(np.broadcast_to(y, d.shape), FACE), face)
    sh.light((255, 250, 235), np.exp(-(((d - edge) / 0.8) ** 2)) * np.maximum(0, side + 0.3) * 0.4 * m)


def spin_arrow(x, y, r, half, head):
    """a round arrow about 0,0: units inside it. `head`: how far its head goes out and in"""
    q, t = np.hypot(x, y), np.degrees(np.arctan2(y, x))  # clockwise, 0 to the right
    from_, to = 52.0, -52.0  # its foot at the lower right, round over the left to the upper right
    t = np.where(t < from_, t + 360, t)
    body = np.where(t <= 360 + to, half - np.abs(q - r), -99)
    a = np.radians(from_)
    body = np.maximum(body, half - np.hypot(x - r * np.cos(a), y - r * np.sin(a)))
    b, c = np.radians(to - 5), np.radians(to + 52)
    tip = poly(x, y, [((r + head) * np.cos(b), (r + head) * np.sin(b)), (r * 1.03 * np.cos(c), r * 1.03 * np.sin(c)), ((r - head) * np.cos(b), (r - head) * np.sin(b))])
    # joined and rounded
    m = np.maximum(body, -tip)
    return m


def even(m, s, most, soft=1.2, out=24):
    """a true distance inside a shape put together of several, its corners a little round"""
    k = blur((m > 0) * 1.0, soft * s) > 0.5
    return blur(edt(k, int(most * s) + 2) - blur(edt(~k, out), 0), 0.5) / s


def arrow():
    s, w = 4, 290
    x, y = grid(w, w, s)
    d = even(spin_arrow(x - w / 2, y - w / 2, 90, 21, 56), s, 26, 1.8)
    sh = Sheet(w * s, w * s)
    polished(sh, d, s, edge=7.5, deep=7, down=9, soft=6)
    save(sh, "rl_arrow", w, w)


def stop():
    """a press ends the row: a square frame, in it the number of spins or the full square"""
    s, w = 4, 250
    x, y = grid(w, w, s)
    c = w / 2
    d = 11 - np.abs(box(x, y, c - 83, c - 83, c + 83, c + 83, 38) + 0.0)
    sh = Sheet(w * s, w * s)
    # a dark pane in it: the number is read on it
    sh.lay((30, 0, 14), on(-box(x, y, c - 80, c - 80, c + 80, c + 80, 34) * s) * 0.62)
    polished(sh, d, s, edge=6, deep=5, down=8, soft=5)
    save(sh, "rl_stop", w, w)
    w = 130
    x, y = grid(w, w, s)
    c = w / 2
    sh = Sheet(w * s, w * s)
    polished(sh, -box(x, y, c - 43, c - 43, c + 43, c + 43, 14), s, edge=8, deep=6, down=7, soft=5)
    save(sh, "rl_stop_in", w, w)


# ---- what is the main app's own ----
def app(name):
    """a picture of the main app, its old violet moved to the brand as the build does it (src/design/brand.ts)"""
    a = np.asarray(Image.open(ART / f"{name}.png").convert("RGBA")).astype(np.float32)
    r, g, b = (a[..., i] / 255 for i in range(3))
    mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    d = mx - mn
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == r, (g - b) / dd, np.where(mx == g, 2 + (b - r) / dd, 4 + (r - g) / dd)) / 6 % 1
    s = d / np.maximum(mx, 1e-6)
    k = np.minimum(on((h - 0.64) / 0.04), 1 - on((h - 0.85) / 0.04)) * on((s - 0.15) / 0.1) * (d > 0)
    # from #8600e8 to #4f2bc4
    h, s, v = (h + (0.7059 - 0.7629) * k) % 1, np.minimum(1, s * (1 + (0.7806 - 1) * k)), np.minimum(1, mx * (1 + (196 / 232 - 1) * k))
    out = [v - v * s * np.maximum(0, np.minimum(np.minimum((n + h * 6) % 6, 4 - (n + h * 6) % 6), 1)) for n in (5, 3, 1)]
    return np.dstack([*(np.clip(c * 255, 0, 255) for c in out), a[..., 3]]), k


def picture(a):
    return Image.fromarray(np.uint8(np.clip(a, 0, 255)))


def capsule(a, w, h, cut=204):
    """the app's capsule (button2) as wide and high as asked, px: its round ends keep their shape, only its middle is stretched"""
    im = picture(a).convert("RGBa")
    k = h / im.height
    im = im.resize((round(im.width * k), h), Image.LANCZOS)
    c = round(cut * k)
    out = Image.new("RGBa", (w, h))
    out.paste(im.crop((0, 0, c, h)), (0, 0))
    out.paste(im.crop((c, 0, im.width - c, h)).resize((w - 2 * c, h), Image.LANCZOS), (c, 0))
    out.paste(im.crop((im.width - c, 0, im.width, h)), (w - c, 0))
    return out.convert("RGBA")


LIT = [(0, "#a83a00"), (0.16, "#e06c00"), (0.34, "#ff9c0c"), (0.55, "#ffc832"), (0.75, "#ffe978"), (0.9, "#fffbd0"), (1, "#ffffff")]


def caps():
    s = 2
    a, k = app("button2")
    for name, w, h in (("rl_cap_l", PLATE[1] - PLATE[0], HIGH_T), ("rl_cap_b", ROW[1] - ROW[0], HIGH_B), ("rl_cap_s", KEY[0][1] - KEY[0][0], HIGH_B)):
        keep(shrunk(capsule(a, w * s, h * s), w, h), name)
    # The same key burning: its glass is a lamp, white in its middle, amber at its rim; the gold round it is lighter
    w, h = KEY[0][1] - KEY[0][0], HIGH_B
    b = np.asarray(capsule(a, w * s, h * s)).astype(np.float32)
    glass = np.asarray(capsule(np.dstack([np.repeat((k > 0.5)[..., None] * 255.0, 3, 2), a[..., 3]]), w * s, h * s)).astype(np.float32)[..., 0] / 255
    x, y = grid(h, w, s)
    # how deep in the glass
    e = np.maximum(0, -box(x, y, 0, 0, w, h, h / 2) - h * 0.13)
    l = b[..., :3] @ np.array([0.35, 0.45, 0.2], np.float32) / 255
    v = 0.2 + 0.62 * smooth(e, 0, h * 0.36) + 0.1 * np.exp(-(((x - w / 2) / (w * 0.3)) ** 2 + ((y - h * 0.56) / (h * 0.24)) ** 2)) + 0.55 * on(l - 0.42)
    lit = ramp(on(v), LIT)
    gold = np.clip(b[..., :3] * 1.06 + 10, 0, 255)
    keep(shrunk(picture(np.dstack([gold * (1 - glass[..., None]) + lit * glass[..., None], b[..., 3]])), w, h), "rl_cap_on")


ROUND = 156


def rounds():
    """the round buttons with their gold rims, and the app's cross on them turned to a plus; the minus is the cross's one bar"""
    for name, of in (("rl_btn_minus", "cx_base"), ("rl_btn_plus", "rd_green")):
        im = picture(app(of)[0])
        im = im.crop(im.getchannel("A").point(lambda v: 255 * (v > 40)).getbbox())
        keep(shrunk(im, ROUND * 2, ROUND * 2), name)
    s, w = 8, 92
    im = Image.open(ART / "tk_cross.png").convert("RGBa").rotate(45, Image.BICUBIC, expand=True)
    im = im.crop(im.convert("RGBA").getchannel("A").point(lambda v: 255 * (v > 90)).getbbox()).resize((round(80 * s), round(80 * s)), Image.LANCZOS)
    n, m = im.width, (w * s - im.width) // 2
    # one bar: its two ends, its middle drawn between them
    end = round(n * 0.3)
    bar = Image.new("RGBa", (n, n))
    column = Image.new("RGBa", (2, n))
    column.paste(im.crop((end - 1, 0, end, n)), (0, 0))
    column.paste(im.crop((n - end, 0, n - end + 1, n)), (1, 0))
    column = column.resize((n - 2 * end, n), Image.BILINEAR, (0.5, 0, 1.5, n))
    for part, at in ((im.crop((0, 0, end, n)), 0), (column, end), (im.crop((n - end, 0, n, n)), n - end)):
        bar.paste(part, (at, 0))
    for name, pic in (("rl_i_plus", im), ("rl_i_minus", bar)):
        a = np.zeros((w * s, w * s, 4), np.float32)
        a[m:m + n, m:m + n] = np.asarray(pic.convert("RGBA")).astype(np.float32)
        sh = Sheet(w * s, w * s)
        k = a[..., 3] / 255
        sh.lay(INK, cast(k, s, 3.5, 2.5, 0.75))
        sh.lay((36, 14, 92), on(blur(k, 1.4 * s) * 4 - 0.4) * 0.8)
        sh.lay(a[..., :3], k)
        save(sh, name, w, w)


# the app's letters: their face, the amber line round it, its side
APP_FACE = [(0, "#fffbe0"), (0.34, "#ffe04d"), (0.68, "#ffb81c"), (1, "#ff8b13")]
APP_EDGE, APP_SIDE = (160, 77, 0), (36, 36, 116)


def lettered(sh, d, s, y, edge=6.0, side=8.0, bevel=3.2):
    """a sign or a digit as the app's letters are: its face over an amber line, a deep blue side under both, its shade. `d`: units inside, `y`: 0 at its head, 1 at its foot"""
    m = on(d * s + 0.5)
    fat = on((d + edge) * s + 0.5)
    block = np.maximum.reduce([np.roll(fat, i, 0) for i in range(0, round(side * s) + 1, 2)])
    sh.lay(INK, cast(np.roll(fat, round(side * s), 0), s, 2, 3, 0.6))
    sh.lay(APP_SIDE, block)
    # the line: lighter where it looks up
    nx, ny, _ = normals(blur(np.clip(d + edge, 0, edge), 0.6 * s) * s)
    up_ = -(0.3 * nx + 0.95 * ny)
    sh.lay(np.clip(np.asarray(APP_EDGE, np.float32) + (up_ * 0.5)[..., None] * np.array([120, 84, 20], np.float32), 0, 255), fat)
    # the face, a thin bevel round it
    nx, ny, _ = normals(blur(np.clip(d, 0, bevel), 0.5 * s) * s)
    up_ = -(0.35 * nx + 0.94 * ny)
    c = ramp(np.broadcast_to(np.clip(y, 0, 1), d.shape), APP_FACE)
    c = c + (np.maximum(0, up_) * 0.75)[..., None] * (255 - c) - (np.maximum(0, -up_) * 0.42)[..., None] * c * np.array([0.25, 0.55, 0.9], np.float32)
    sh.lay(np.clip(c, 0, 255), m)


def signs():
    # the wheel's own bolt of «Турбо»
    s, w, h = 6, 124, 164
    t = Image.open(ART / "tb_bolt.png").convert("RGBA")
    t = t.crop(t.getchannel("A").point(lambda v: 255 * (v > 90)).getbbox())
    k = min((w - 18) / t.width, (h - 20) / t.height) * s
    t = t.convert("RGBa").resize((round(t.width * k), round(t.height * k)), Image.LANCZOS).convert("RGBA")
    a = np.zeros((h * s, w * s, 4), np.float32)
    x0, y0 = (w * s - t.width) // 2, (h * s - t.height) // 2 - 2 * s
    a[y0:y0 + t.height, x0:x0 + t.width] = np.asarray(t).astype(np.float32)
    sh, k = Sheet(h * s, w * s), a[..., 3] / 255
    sh.lay(INK, cast(k, s, 6, 3.5, 0.8))
    sh.lay((52, 10, 60), on(blur(k, 1.6 * s) * 4 - 0.4) * 0.85)
    sh.lay(a[..., :3], k)
    save(sh, "rl_i_fast", w, h)
    w = 176
    x, y = grid(w, w, s)
    x, y = (x - w / 2) / 1.18, (y - w / 2) / 1.18
    q, t = np.hypot(x, y), np.degrees(np.arctan2(y, x))
    m = np.full(x.shape, -99.0, np.float32)
    for k in (0, 180):
        a = (t - k + 720) % 360  # clockwise from 188 to 312, a head at its end
        m = np.maximum(m, np.where((a > 189) & (a < 316), 9.5 - np.abs(q - 45), -99))
        u, v = np.radians(k + 304), np.radians(k + 352)
        m = np.maximum(m, -poly(x, y, [(67 * np.cos(u), 67 * np.sin(u)), (46 * np.cos(v), 46 * np.sin(v)), (23 * np.cos(u), 23 * np.sin(u))]))
    sh = Sheet(w * s, w * s)
    # it turns: its light is the same from every side
    lettered(sh, even(m, s, 14, 1.2, 60), s, 0.02 + 0.8 * np.abs(q - 45) / 18, edge=4.5, side=0, bevel=4.5)
    save(sh, "rl_i_auto", w, w)
    w = 72
    x, y = grid(w, w, s)
    sh = Sheet(w * s, w * s)
    lettered(sh, even(-poly(x, y, [(21, 13), (56, 35), (21, 57)]), s, 14, 2, 60), s, (y - 13) / 44, edge=4, side=3)
    save(sh, "rl_i_play", w, w)


def buttons():
    caps()
    rounds()
    signs()


# ---- the numbers ----
CELL, TALL, CAP, NARROW = 112, 130, 86, 0.86


def digits():
    """the console's digits and «×»: the app's own numbers, a little narrower"""
    s = 5
    font = ImageFont.truetype(str(FONTS / "unbounded-latin-wght-normal.woff2"), 400)
    font.set_variation_by_axes([900])
    top = font.getbbox("H")
    k = CAP * s / (top[3] - top[1])
    text, wide = "0123456789×", []
    sh = Sheet(TALL * s, CELL * len(text) * s)
    m = np.zeros((TALL * s, CELL * len(text) * s), np.float32)
    for i, ch in enumerate(text):
        x0, y0, x1, y1 = font.getbbox(ch)
        g = Image.new("L", (x1 - x0 + 20, 700), 0)
        ImageDraw.Draw(g).text((10 - x0, 100), ch, font=font, fill=255)
        w = round(g.width * k * NARROW)
        g = np.asarray(g.resize((w, round(700 * k)), Image.LANCZOS)).astype(np.float32) / 255
        ink = np.flatnonzero(g.max(0) > 0.5)
        g = g[:, ink[0]:ink[-1] + 1]
        wide.append(round(g.shape[1] / s))
        at = i * CELL * s + (CELL * s - g.shape[1]) // 2
        # the capitals' middle in the middle of the box
        y = round(TALL * s / 2 - CAP * s / 2 - (100 + top[1]) * k)
        a, b = max(0, y), min(TALL * s, y + g.shape[0])
        m[a:b, at:at + g.shape[1]] = np.maximum(m[a:b, at:at + g.shape[1]], g[a - y:b - y])
    # how far from its line on both sides
    d = blur(edt(m > 0.5, 16 * s) - edt(m <= 0.5, 16 * s), 0.35 * s) / s
    yy = (np.arange(TALL * s, dtype=np.float32)[:, None] / s - (TALL - CAP) / 2) / CAP
    lettered(sh, d, s, yy, edge=6, side=8)
    keep(sh.image(CELL * len(text), TALL), "rl_dl")
    print("digits' widths:", wide)


def app_icon(name, of, w, h):
    """the app's own picture in its box, a soft shade under it"""
    s = 4
    a = Image.open(ART / f"{of}.png").convert("RGBA")
    a = a.crop(a.getchannel("A").point(lambda v: 255 * (v > 60)).getbbox())
    k = min((w - 8) / a.width, (h - 10) / a.height)
    t = a.convert("RGBa").resize((round(a.width * k * s), round(a.height * k * s)), Image.LANCZOS).convert("RGBA")
    x, y = (w * s - t.width) // 2, (h * s - t.height) // 2 - s
    m = np.zeros((h * s, w * s), np.float32)
    m[y:y + t.height, x:x + t.width] = np.asarray(t)[..., 3] / 255
    sh = Sheet(h * s, w * s)
    sh.lay(INK, cast(m, s, 3, 2.5, 0.7))
    im = sh.image()
    im.alpha_composite(t, (x, y))
    keep(shrunk(im, w * 2, h * 2), name)


def icons():
    app_icon("rl_ticket", "ic_ticket", 172, 150)
    app_icon("rl_star", "sk_star", 116, 116)


PARTS = {"arrow": arrow, "stop": stop, "buttons": buttons, "digits": digits, "icons": icons}

if __name__ == "__main__":
    for name in sys.argv[1:] or PARTS:
        PARTS[name]()
        print(name, flush=True)
