# The words of the reels' «Завод»: python3 tools/make-words.py [name ...]   (numpy, Pillow; the light: relief.py). Each is one picture, 1 px a unit of the stage.
# Letters of gold cut like a title on a theatre's front: a broad face under a wide light, a bevel, a deep side, in enamel with a thin gold lip. The lines of a word
# swell towards its middle like a lens, so it stands as one thing. It writes art/rl_ww_*.png; the sizes it prints go into design/parts/reelsDesk.ts `deskSize`.
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from relief import *

HERE = pathlib.Path(__file__).resolve().parent
ART, FONTS = HERE.parent / "art", HERE.parent / "src" / "assets" / "fonts"
S = 3  # px a unit while it is painted
SPACE, AIR = 0.45, 0.085  # between two words and two letters, shares of the capitals' height
INK = (6, 2, 26)
VIOLET = [(0, "#0c0436"), (0.3, "#251078"), (0.6, "#4826c0"), (0.85, "#8e6cff"), (1, "#e2d8ff")]
RUBY = [(0, "#2a0216"), (0.3, "#6d0a2c"), (0.6, "#c01640"), (0.85, "#ff6480"), (1, "#ffe0e4")]
# the lines, how wide the widest is and how high its capitals may be at most, the enamel
WORDS = {
    "hint": (("ТАПАЙ,", "ЗАВОДИ!"), 830, 116, VIOLET),
    "more": (("ЕЩЁ!",), 560, 138, VIOLET),
    "go": (("ДАВАЙ!",), 800, 138, VIOLET),
    "peak": (("ПОЛНЫЙ", "ЗАВОД!"), 960, 164, RUBY),
    "lasts": (("ЗАВОДА ХВАТИТ", "НА ВЕСЬ РЯД"), 760, 60, VIOLET),
    # the video is won; it is the player's own
    "rl_vw_0": (("ВИДЕО!",), 700, 138, VIOLET),
    "rl_vw_1": (("ТВОЁ ВИДЕО!",), 940, 116, VIOLET),
    "rl_vw_2": (("ТВОЙ КЛЮЧ!",), 860, 116, VIOLET),
}
LIFT = 0.055  # the dots of Ё and the bow of Й stand so much clearer of their letter, a share of the capitals' height


def face(size):
    f = ImageFont.truetype(str(FONTS / "unbounded-cyrillic-wght-normal.woff2"), size)
    f.set_variation_by_axes([800])
    l = ImageFont.truetype(str(FONTS / "unbounded-latin-wght-normal.woff2"), size)
    l.set_variation_by_axes([800])
    return f, l


def line(text, cap):
    """a line's coverage, `cap` px high its capitals, the same air between any two letters; how far its capitals' top is under its own"""
    f, l = face(400)
    box = f.getbbox("Н")
    k, x, row = cap / (box[3] - box[1]), 0.0, []
    for ch in text:
        if ch == " ":
            x += (SPACE - AIR) * cap
            continue
        g = Image.new("L", (900, 900), 0)
        ImageDraw.Draw(g).text((150, 250 - box[1]), ch, font=l if ch in "!,8" else f, fill=255)
        if ch in "ЁЙ":
            # what stands over the capitals goes up as one
            by, over = round(LIFT * (box[3] - box[1])), g.crop((0, 0, 900, 249))
            g.paste(0, (0, 0, 900, 249))
            g.paste(over, (0, -by))
        if ch == ",":
            # a line stands close under it: smaller, a little higher
            foot = 250 + box[3] - box[1]
            small = g.resize((720, 720), Image.LANCZOS)
            g = Image.new("L", (900, 900), 0)
            g.paste(small, (0, round(foot * 0.2 - 0.06 * (box[3] - box[1]))))
        g = np.asarray(g.resize((round(900 * k), round(900 * k)), Image.LANCZOS)).astype(np.float32) / 255
        ink = np.flatnonzero(g.max(0) > 0.4)
        g = g[:, ink[0]:ink[-1] + 1]
        row.append((g, round(x)))
        x += g.shape[1] + AIR * cap
    m = np.zeros((row[0][0].shape[0], round(x - AIR * cap)), np.float32)
    for g, at in row:
        w = min(g.shape[1], m.shape[1] - at)
        m[:, at:at + w] = np.maximum(m[:, at:at + w], g[:, :w])
    return m, 250 * k


def swell(m, top, cap, up, down, pad):
    """taller towards its middle: by `up` of the capitals over it, by `down` under it; laid on a sheet with `pad` px round it. The capitals' share of each px, 0 at their top"""
    h, w = m.shape
    a, b = round(cap * (up + 0.42)) + pad, round(cap * (1.26 + down)) + pad
    u = (np.arange(w) - w / 2) / (w / 2)
    bow = 1 - u * u
    y = np.arange(-a, b, dtype=np.float32)[:, None]
    lo, hi = -cap * up * bow, cap * (1 + down * bow)
    share = (y - lo) / (hi - lo)
    src = np.clip(top + share * cap, 0, h - 1.001)
    i = src.astype(int)
    t = src - i
    cols = np.broadcast_to(np.arange(w), src.shape)
    out = m[i, cols] * (1 - t) + m[i + 1, cols] * t
    return np.pad(out, ((0, 0), (pad, pad))).astype(np.float32), np.pad(share, ((0, 0), (pad, pad)), "edge").astype(np.float32), a


def word(name):
    lines, wide, most, enamel = WORDS[name]
    raw = [line(t, 300) for t in lines]
    # every line as wide as the widest, but no higher than it may be
    caps = [min(most, wide * 300 / m.shape[1]) * S for m, _ in raw]
    pad, gap = 34 * S, (12 if most < 100 else 24) * S
    rows = []
    for i, (t, cap) in enumerate(zip(lines, caps)):
        m, top = line(t, round(cap))
        first, last = i == 0, i == len(lines) - 1
        alone = first and last
        rows.append((*swell(m, top, round(cap), 0.1 if alone else 0.2 if first else 0, 0.1 if alone else 0.16 if last and not first else 0, pad), round(cap)))
    width = max(r[0].shape[1] for r in rows)
    foot, at = 0, []
    for m, _, a, cap in rows:
        at.append(foot)
        foot += cap + gap
    y0 = rows[0][2]
    tall = max(y0 + at[i] - r[2] + r[0].shape[0] for i, r in enumerate(rows))
    cover, share = np.zeros((tall, width), np.float32), np.zeros((tall, width), np.float32)
    for i, (m, q, a, _) in enumerate(rows):
        x, y = (width - m.shape[1]) // 2, y0 + at[i] - a
        lo = max(0, -y)
        part = m[lo:]
        spot = (slice(y + lo, y + lo + part.shape[0]), slice(x, x + m.shape[1]))
        share[spot] = np.where(part > cover[spot], q[lo:], share[spot])
        cover[spot] = np.maximum(cover[spot], part)
    save(paint(cover, share, enamel, most / 116), picture(name))


def picture(name):
    return name if name.startswith("rl_") else f"rl_ww_{name}"


def holes(free, reach):
    """what is free but closed in on every side, let out by `reach` px"""
    h, w = free.shape
    im = Image.fromarray(np.uint8(free) * 255).resize((w // S, h // S), Image.NEAREST)
    im = im.crop((-1, -1, im.width + 1, im.height + 1))
    im.paste(255, (0, 0, im.width, 1))
    im.paste(255, (0, 0, 1, im.height))
    im.paste(255, (im.width - 1, 0, im.width, im.height))
    im.paste(255, (0, im.height - 1, im.width, im.height))
    ImageDraw.floodfill(im, (0, 0), 0)
    shut = np.asarray(im.crop((1, 1, im.width - 1, im.height - 1)).resize((w, h), Image.NEAREST)) > 128
    return edt(~shut, reach + 1) <= reach if shut.any() else shut


def paint(m, share, enamel, k):
    """`k`: how thick its edges are"""
    s, k = S, max(0.62, min(1.2, k))
    solid = m > 0.5
    out = edt(~solid, round(26 * k * s))  # how far outside
    d = np.where(solid, edt(solid, round(12 * k * s)), -out) / s + (m - 0.5) * np.where(np.abs(m - 0.5) < 0.49, 1, 0) / s
    sh = Sheet(*m.shape)
    deep = round(9 * k * s)  # the letters stand so far out of the enamel
    # what stands under every letter's lower edge
    side = np.zeros_like(m)
    for i in range(deep + 1):
        side = np.maximum(side, np.roll(m, i, 0))
    block = np.maximum(side, m)
    plate, lip = 10 * k, 3.4 * k
    # the enamel fills every small gap between the letters and in them: no scraps of what is behind
    fill = round(21 * k * s)
    near = edt(edt(block <= 0.5, fill + 1) <= fill, fill + 1) > fill
    near |= holes(edt(~near, round(26 * k * s)) / s > plate + lip, round((plate + lip + 1) * s))
    e = np.where(block > 0.5, 0, edt(block <= 0.5, round(26 * k * s))) / s
    rim = np.where(near, 0, edt(~near, round(26 * k * s))) / s
    # its shade on what is behind
    sh.lay(INK, blur(np.roll(on((plate + lip - rim) * s), round(7 * k * s), 0), 5 * k * s) * 0.85)
    sh.lay(INK, on((plate + lip + 1.6 - rim) * s + 0.5))
    # the lip, a thin round wire
    ring = plate + lip / 2
    h = dome(lip / 2 - np.abs(rim - ring), lip / 2) * s
    sh.lay(ramp(on(mirror(blur(h, 0.6 * s))), GOLD), on((plate + lip - rim) * s + 0.5))
    # the enamel: a trough, light at its lower rim, dark under the letters
    t = np.clip(e / plate, 0, 1)
    gy, _ = np.gradient(blur(e, 1.5 * s))
    v = 0.34 + 0.24 * t + 0.3 * np.clip(gy * s, -1, 1) * t
    sh.lay(ramp(on(v), enamel), on((plate - rim) * s + 0.5))
    sh.shade(on((plate - rim) * s) * blur(on((rim - plate + 2.2) * s), 0.7 * s) * 0.5, INK)
    sh.shade(blur(np.roll(block, round(4 * k * s), 0), 2.4 * k * s) * on((plate - rim) * s) * 0.6, INK)
    # the letters' side, darker the deeper
    low = np.zeros_like(m)
    for i in range(deep, -1, -1):
        r = np.roll(m, i, 0)
        low = low * (1 - r) + r * (1 - i / deep)
    sh.lay(INK, on((1.5 - e) * s + 0.5))
    x = np.gradient(blur(m, 2 * s), axis=1)
    sh.lay(ramp(on(0.18 + 0.42 * low + 2.2 * x * s), SIDE), np.where(block > 0, block, 0))
    # the bevel: a broad cut that mirrors the light over it
    cut = 6.4 * k
    nx, ny, _ = normals(blur(np.clip(d, 0, cut) * s, 1.1 * s))
    v = 0.44 - 0.66 * ny - 0.3 * nx
    sh.lay(ramp(on(v), CUT), m)
    # the face: a wide light over it, the hard line of the horizon, a warm bounce from below; a soft swell under the light
    f = on((d - cut) * s + 0.5)
    swollen = blur(np.clip(d, 0, 12 * k), 2.2 * k * s)
    gx = np.gradient(swollen, axis=1) * s
    sh.lay(ramp(on(share), FACE) * (1 - 0.16 * np.clip(gx, -1, 1))[..., None], f)
    # a hair of light where the face meets the cut, on the side of the light
    sh.light((255, 236, 180), on(1 - np.abs(d - cut) * 1.3) * np.clip(-ny * 1.1 - nx * 0.5, 0, 1) * 0.5 * m)
    return sh


def save(sh, name):
    box = Image.fromarray(np.uint8(np.clip(sh.a, 0, 1) * 255)).point(lambda v: 255 * (v > 3)).getbbox()
    # the middle of the letters stays the middle of the picture across
    side = min(box[0], sh.a.shape[1] - box[2])
    im = sh.image().crop((side, box[1], sh.a.shape[1] - side, box[3]))
    w, h = round(im.width / S), round(im.height / S)
    shrunk(im, w, h).save(ART / f"{name}.png", optimize=True)
    print(f"{name}: [{w}, {h}]", flush=True)


if __name__ == "__main__":
    for n in sys.argv[1:] or WORDS:
        word(n)
