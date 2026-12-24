# The words of the reels' «Завод»: python3 tools/make-words.py [name ...]   (numpy, Pillow; the light: relief.py). Each is one picture, 1 px a unit of the stage.
# The letters of the whole app (Unbounded 900, its lemon to orange, its amber edge, its navy side: ui/pixi/type-set.ts), cut like a title on a theatre's front: a broad face under
# a wide light, a bevel, an amber edge that is a round of its own, a deep side, in enamel with a thin gold lip. The lines of a word
# swell towards its middle like a lens, so it stands as one thing. It writes art/rl_ww_*.png, «ВИДЕО!» (rl_vw_*), the words of «Лови шестерёнки» with the light in their
# shape (rl_ct_w*, rl_ct_h*), and the sheet of single letters (rl_abc). The sizes it prints go into design/parts/reelsDesk.ts `deskSize`, those of rl_ct_* into reels.ts, their cuts into reelsGears.ts.
import pathlib
import re
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from relief import *

HERE = pathlib.Path(__file__).resolve().parent
ART, FONTS = HERE.parent / "art", HERE.parent / "src" / "assets" / "fonts"
S = 3  # px a unit while it is painted
WEIGHT = 900
# the face: the app's own fill; the bevel; the edge from its shade to its light, `EDGE_W` wide where the capitals are 116 units high; the side
FACE = [(0, "#fffde8"), (0.1, "#fff7bc"), (0.36, "#ffe04d"), (0.5, "#ffd032"), (0.56, "#ffb20f"), (0.8, "#ff9a12"), (0.93, "#ff9a20"), (1, "#ffbe4a")]
CUT = [(0, "#8a3a00"), (0.2, "#c05e00"), (0.42, "#ee8f0c"), (0.6, "#ffcb30"), (0.8, "#fff2a0"), (1, "#ffffff")]
EDGE = [(0, "#4e1c00"), (0.3, "#7c3600"), (0.55, "#a04d00"), (0.78, "#d47a0c"), (1, "#ffc858")]
SIDE = [(0, "#0b0a30"), (0.3, "#17164e"), (0.6, "#242474"), (0.85, "#4c48b8"), (1, "#8c88ee")]
EDGE_W = 4.6
SPACE, AIR = 0.45, 0.105  # between two words and two letters, shares of the capitals' height
INK = (6, 2, 26)
VIOLET = [(0, "#0c0436"), (0.3, "#251078"), (0.6, "#4826c0"), (0.85, "#8e6cff"), (1, "#e2d8ff")]
RUBY = [(0, "#2a0216"), (0.3, "#6d0a2c"), (0.6, "#c01640"), (0.85, "#ff6480"), (1, "#ffe0e4")]
# the lines, how wide the widest is and how high its capitals may be at most, the enamel
WORDS = {
    "hint": (("ТАПАЙ,", "ЗАВОДИ!"), 830, 116, VIOLET),
    "more": (("ЕЩЁ!",), 560, 138, VIOLET),
    "go": (("ДАВАЙ!",), 800, 138, VIOLET),
    "lasts": (("ЗАВОДА ХВАТИТ", "НА ВЕСЬ РЯД"), 760, 60, VIOLET),
    # the video is won; it is the player's own
    "rl_vw_0": (("ВИДЕО!",), 700, 138, VIOLET),
    "rl_vw_1": (("ТВОЁ ВИДЕО!",), 940, 116, VIOLET),
    "rl_vw_2": (("ТВОЙ КЛЮЧ!",), 860, 116, VIOLET),
    # nobody chose
    "rl_vw_3": (("НЕ УСПЕЛ!",), 840, 128, RUBY),
    # a good win on the lines
    "rl_w_cool": (("КРУТО!",), 700, 138, VIOLET),
}
# «Лови шестерёнки»: their letters are thrown one by one (gears/letters.ts), so each lies in an enamel of its own and none reaches over the line between two of them:
# the text, how wide it all is, how high its capitals are, units; the letters are drawn in till it fits. It prints where the lines are (`cuts` in reelsGears.ts)
THROWN = {
    "rl_ct_w0": ("ЛОВИ", 800, 168), "rl_ct_w1": ("ШЕСТЕРЁНКИ!", 1040, 104), "rl_ct_w4": ("ШАНС НА ПРИЗ", 1050, 106), "rl_ct_w5": ("ВСЕ 8 ПОЙМАНЫ!", 1056, 96),
    # the climax of «Тапай, заводи», in ruby (games/reels/windWords.ts; `cuts` in reelsWind.ts)
    "rl_fw_w0": ("ПОЛНЫЙ", 1060, 158, RUBY), "rl_fw_w1": ("ЗАВОД!", 1020, 158, RUBY),
}
# nobody caught any: two words that strike whole
WORDS |= {"rl_ct_w2": (("ШЕСТЕРЁНКИ",), 1000, 116, VIOLET), "rl_ct_w3": (("УБЕЖАЛИ",), 900, 128, VIOLET)}
FAR, SHAPE = 6.7, 36  # a light in a word's shape: units a px, how much wider and taller it is, px
LIFT = 0.055  # the dots of Ё and the bow of Й stand so much clearer of their letter, a share of the capitals' height


def face(size):
    f = ImageFont.truetype(str(FONTS / "unbounded-cyrillic-wght-normal.woff2"), size)
    f.set_variation_by_axes([WEIGHT])
    l = ImageFont.truetype(str(FONTS / "unbounded-latin-wght-normal.woff2"), size)
    l.set_variation_by_axes([WEIGHT])
    return f, l


def line(text, cap, lift=LIFT):
    """a line's coverage, `cap` px high its capitals, the same air between any two letters; how far its capitals' top is under its own"""
    f, l = face(400)
    box = f.getbbox("Н")
    k, x, row = cap / (box[3] - box[1]), 0.0, []
    for ch in text:
        if ch == " ":
            x += (SPACE - AIR) * cap
            continue
        g = Image.new("L", (900, 900), 0)
        ImageDraw.Draw(g).text((150, 250 - box[1]), ch, font=f if "\u0400" <= ch <= "\u04ff" else l, fill=255)
        if ch in "ЁЙ":
            # what stands over the capitals goes up as one
            by, over = round(lift * (box[3] - box[1])), g.crop((0, 0, 900, 249))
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
    pad, gap = 54 * S, (12 if most < 100 else 24) * S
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


def thrown(name):
    text, wide, cap, enamel = (*THROWN[name], VIOLET)[:4]
    k = cap / 116
    plate, lip = 5.4 * k, 3 * k
    # so much stands round a letter's ink, units
    side = plate + lip + EDGE_W * k + 1
    f, l = face(400)
    box = f.getbbox("Н")
    c = cap * S
    row, space = [], 0
    for ch in text:
        if ch == " ":
            space += 1
            row[-1][1] += 1
            continue
        m, top = line(ch, c)
        row.append([m, 0, top])
    air = 0.3 * cap
    free = wide - 2 * side * len(row) - air * space
    thin = free * S / sum(m.shape[1] for m, _, _ in row)
    up_, low, cells, cuts = round(0.46 * c + (side + 24) * S), round(0.42 * c + (side + 24) * S), [], []
    for m, gap, top in row:
        w = round(m.shape[1] * thin)
        im = Image.fromarray(np.uint8(np.clip(m, 0, 1) * 255)).resize((w, m.shape[0]), Image.LANCZOS)
        g = np.pad(np.asarray(im).astype(np.float32) / 255, ((c, c), (0, 0)))
        a = round(top) + c - up_
        g = g[a:a + up_ + c + low]
        pad = 40 * S
        sheet = np.pad(g, ((0, 0), (pad, pad)))
        share = np.broadcast_to(((np.arange(sheet.shape[0]) - up_) / c)[:, None], sheet.shape).astype(np.float32)
        sh = paint(sheet, share, enamel, k, plate, lip)
        cut, right = pad - round(side * S), pad + w + round(side * S)
        cells.append(np.dstack([sh.rgb, sh.a[..., None] * 255])[:, cut:right])
        if gap:
            cells.append(np.zeros((g.shape[0], round(air * S), 4), np.float32))
        # what lies between two words goes with the letter before it
        cuts.append(sum(q.shape[1] for q in cells))
    a = np.concatenate(cells, 1)
    print(f"  squeezed to {thin:.2f}; cuts: {[round(q / a.shape[1], 4) for q in cuts[:-1]]}")
    im = Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    box = im.getchannel("A").point(lambda v: 255 * (v > 3)).getbbox()
    put(im.crop((0, box[1], im.width, box[3])), name)
    shape(name)


def shape(name):
    """the light in a word's shape: nothing of it is left where the screen ends"""
    im = Image.open(ART / f"{name}.png")
    w, h = im.size
    a = np.asarray(im.resize((round(w / FAR), round(h / FAR)), Image.LANCZOS)).astype(np.float32)[..., 3] / 255
    a = np.pad(a, SHAPE // 2)
    g = np.clip(blur(a, 3.2) * 1.5 + blur(a, 7) * 0.7, 0, 1)
    x = np.abs(np.arange(g.shape[1]) + 0.5 - g.shape[1] / 2) * FAR
    g = g * (1 - smooth(x, 470, 572))
    name = name.replace("_w", "_h")
    Image.fromarray(np.uint8(np.dstack([np.full((*g.shape, 3), 255), g * 255]))).save(ART / f"{name}.png", optimize=True)
    print(f"{name}: [{round((w / FAR + SHAPE) * FAR)}, {round((h / FAR + SHAPE) * FAR)}]", flush=True)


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


def paint(m, share, enamel, k, plate=0, lip=0, bare=0):
    """`k`: how thick its edges are; `plate`, `lip`: how wide the enamel and the gold round it are, if not as ever; `bare`: no enamel, only a navy line so wide round every letter"""
    s, k = S, max(0.62, min(1.2, k))
    solid = m > 0.5
    out = edt(~solid, round(26 * k * s))  # how far outside
    d = np.where(solid, edt(solid, round(12 * k * s)), -out) / s + (m - 0.5) * np.where(np.abs(m - 0.5) < 0.49, 1, 0) / s
    sh = Sheet(*m.shape)
    deep = round((7.4 if bare else 9) * k * s)  # the letters stand so far out of the enamel
    # the amber edge round every letter; what stands under its lower rim
    wide = EDGE_W * k
    band = np.maximum(on((wide + d) * s + 0.5), m)
    side = np.zeros_like(m)
    for i in range(deep + 1):
        side = np.maximum(side, np.roll(band, i, 0))
    block = np.maximum(side, band)
    if bare:
        e = np.where(block > 0.5, 0, edt(block <= 0.5, round(26 * k * s))) / s
        sh.lay(INK, blur(np.roll(on((bare - e) * s), round(2 * k * s), 0), 1.5 * k * s) * 0.5)
        sh.lay(np.array([20, 18, 66.0]), on((bare - e) * s + 0.5))
        # a hair of light on its upper edge
        sh.lay(np.array([92, 84, 214.0]), on(1 - np.abs(e - bare + 0.9) * 1.1) * np.clip(np.gradient(blur(e, 1.2 * s), axis=0) * -s, 0, 1) * 0.7)
    else:
        plate, lip = plate or 8 * k, lip or 3.4 * k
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
        r = np.roll(band, i, 0)
        low = low * (1 - r) + r * (1 - i / deep)
    sh.lay(INK, on((1.5 - e) * s + 0.5))
    x = np.gradient(blur(band, 2 * s), axis=1)
    sh.lay(ramp(on(0.16 + 0.44 * low + 2.4 * x * s), SIDE), np.where(block > 0, block, 0))
    # the edge: half a round wire that leans on the letter
    h = dome(np.clip(wide + d, 0, 2 * wide), wide) * 0.9 * s
    nx, ny, _ = normals(blur(h, 0.7 * s))
    v = 0.5 - 0.5 * ny - 0.22 * nx
    sh.lay(ramp(on(v), EDGE), band)
    sh.shade(on(1 - np.abs(d + 0.5) / 1.1) * band * 0.45, (60, 20, 0))
    # the bevel: a broad cut that mirrors the light over it
    cut = 6.4 * k
    nx, ny, _ = normals(blur(np.clip(d, 0, cut) * s, 1.1 * s))
    v = 0.44 - 0.66 * ny - 0.3 * nx
    sh.lay(ramp(on(v), CUT), m)
    # the face: a wide light over it, the hard line of the horizon, a warm bounce from below; a soft swell under the light
    f = on((d - cut) * s + 0.5)
    swollen = blur(np.clip(d, 0, 12 * k), 2.2 * k * s)
    gx = np.gradient(swollen, axis=1) * s
    sh.lay(ramp(on(share), FACE) * (1 - 0.14 * np.clip(gx, -1, 1))[..., None], f)
    # a hair of light where the face meets the cut, on the side of the light
    sh.light((255, 236, 180), on(1 - np.abs(d - cut) * 1.3) * np.clip(-ny * 1.1 - nx * 0.5, 0, 1) * 0.5 * m)
    return sh


def alphabet():
    """rl_abc: every letter and digit in the box it has in design/parts/reelsAbc.ts, drawn in or out to the width it has there, two px a unit"""
    global S
    was, S, cap = S, 4, 90  # units: the height of a capital, its top 36 under the box's
    at = re.findall(r'"(.)": \[(\d+), (\d+), (\d+), ([\d.]+)\]', (HERE.parent / "src/design/parts/reelsAbc.ts").read_text())
    sheet = np.zeros((948 * 2, 1170 * 2, 4), np.uint8)
    thin = []
    for ch, gx, gy, box_w, wide in at:
        x, y, w = int(gx) * 2, int(gy) * 2, int(box_w)
        g, top = line(ch, cap * S, -0.06)
        n = round(float(wide) * S)
        thin.append(n / g.shape[1])
        g = np.asarray(Image.fromarray(np.uint8(np.clip(g, 0, 1) * 255)).resize((n, g.shape[0]), Image.LANCZOS)).astype(np.float32) / 255
        # painted with room over and under its box
        room = 24
        cell = np.zeros(((158 + 2 * room) * S, w * S), np.float32)
        left, up = (w * S - n) // 2, (36 + room) * S - round(top)
        part = g[max(0, -up):][: len(cell) - max(0, up)]
        cell[max(0, up):max(0, up) + part.shape[0], left:left + n] = part
        share = np.broadcast_to(((np.arange(len(cell)) - (36 + room) * S) / (cap * S))[:, None], cell.shape).astype(np.float32)
        im = np.asarray(shrunk(paint(cell, share, VIOLET, 0.74, bare=3.6).image(), w * 2, len(cell) * 2 // S))[room * 2:][:316]
        cut_ = max(im[0, :, 3].max(), im[-1, :, 3].max(), im[:, 0, 3].max(), im[:, -1, 3].max())
        if cut_ > 24:
            print(f"  «{ch}» does not go into its box: {cut_}")
        sheet[y:y + 316, x:x + w * 2] = im
    S = was
    sheet[sheet[..., 3] < 3] = 0
    Image.fromarray(sheet).save(ART / "home" / "rl_abc.png", optimize=True)
    print(f"rl_abc: {len(at)} letters, drawn in to {min(thin):.2f}..{max(thin):.2f}", flush=True)


def save(sh, name):
    box = Image.fromarray(np.uint8(np.clip(sh.a, 0, 1) * 255)).point(lambda v: 255 * (v > 3)).getbbox()
    # the middle of the letters stays the middle of the picture across
    side = min(box[0], sh.a.shape[1] - box[2])
    put(sh.image().crop((side, box[1], sh.a.shape[1] - side, box[3])), name)
    if name.startswith("rl_ct_"):
        shape(name)


def put(im, name):
    w, h = round(im.width / S), round(im.height / S)
    shrunk(im, w, h).save(ART / f"{name}.png", optimize=True)
    print(f"{name}: [{w}, {h}]", flush=True)


if __name__ == "__main__":
    for n in sys.argv[1:] or [*WORDS, *THROWN, "rl_abc"]:
        alphabet() if n == "rl_abc" else (thrown if n in THROWN else word)(n)
