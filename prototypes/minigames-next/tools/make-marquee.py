#!/usr/bin/env python3
"""The hanging sign and the low podium of the discount's stage: python3 tools/make-marquee.py <folder> [part ...]   (numpy, Pillow, scipy)

<folder> holds the painted parts of the console and of the arch (console2/con2_*.png, arch2/arc_*.png, arch2/cap_one.png): they are big and not in the repository. Nothing is painted here:
the enamel band with its rims is one column of the console's arch led along a line (round the sign, round the podium), its rope, beads, stars and lamps are the same pictures. Units are the stage's, 1170 wide;
a picture is `K` px a unit. It writes art/home/ and prints the places of the lamps for design/parts/reelsMarquee.ts.
    sign: rl_sc_sign (the frame with its dark glass, the lamps out), rl_sc_crest, rl_sc_gem (its ruby), rl_sc_tassel, rl_sc_star
    cap: rl_sc_cap (the violet capsule on the sign's lower edge)
    podium: rl_sc_podium
    drapes: rl_sc_swag, rl_sc_tie (the ruby clasp of a side curtain)
"""
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parent.parent
HOME, SRC = ROOT / "art/home", pathlib.Path(sys.argv[1])
K, FINE = 1.5, 3.0  # px a unit in the file, while it is made
BAND = 92.0  # how high the console's band is, its units
# from the band's outer edge, its units: the rope, the enamel's middle, the beads; how thick the rope, how far one bead is from the next
ROPE, MID, BEAD, THICK, PITCH = 20.5, 51.0, 81.5, (18.6, 19.6), 13.0


def load(name):
    a = np.asarray(Image.open(SRC / name).convert("RGBa")).astype(np.float32) / 255
    return a


def on(v):
    return np.clip(v, 0, 1)


def over(low, top):
    """premultiplied over premultiplied"""
    return top + low * (1 - top[..., 3:])


def pick(im, u, v, wrap=False):
    """the picture at u, v (shares of it)"""
    h, w = im.shape[:2]
    at = [v * h - 0.5, u * w - 0.5]
    # what is smaller here than in its file is softened first, or its edges are steps
    if wrap:
        im = np.concatenate([im[:, -8:], im, im[:, :8]], 1)
        at[1] = (u % 1) * w - 0.5 + 8
    return np.stack([map_coordinates(im[..., i], at, order=1, mode="constant") for i in range(4)], -1)


def fitted(im, w, h):
    """as big as it stands in the fine drawing"""
    return np.asarray(Image.fromarray(np.uint8(on(im) * 255), "RGBa").resize((max(1, round(w)), max(1, round(h))), Image.LANCZOS)).astype(np.float32) / 255


def stamp(out, im, x, y, w, h, shade=0.0):
    """`im` w by h with its middle at x, y (px of the drawing); `shade`: how dark a soft shadow it throws"""
    p = fitted(im, w, h)
    pad = 24
    p = np.pad(p, ((pad, pad), (pad, pad), (0, 0)))
    if shade:
        s = np.zeros_like(p)
        s[..., 3] = np.roll(gaussian_filter(p[..., 3], 5), 7, 0) * shade
        s[..., 2] = s[..., 3] * 0.06
        p = over(s, p)
    x0, y0 = round(x - p.shape[1] / 2), round(y - p.shape[0] / 2)
    a, b, c, d = max(0, y0), max(0, x0), min(out.shape[0], y0 + p.shape[0]), min(out.shape[1], x0 + p.shape[1])
    out[a:c, b:d] = over(out[a:c, b:d], p[a - y0 : c - y0, b - x0 : d - x0])


def save(a, name, w, h, k=K):
    im = Image.fromarray(np.uint8(on(a) * 255), "RGBa").resize((round(w * k), round(h * k)), Image.LANCZOS)
    im.convert("RGBA").save(HOME / f"{name}.png", optimize=True)
    print(name, "units", round(w, 1), round(h, 1), "px", im.size)


def shadow(a, dy, soft, much):
    s = np.zeros_like(a)
    s[..., 3] = gaussian_filter(np.pad(a[..., 3], ((dy, 0), (0, 0)))[: a.shape[0]], soft) * much
    s[..., 2] = s[..., 3] * 0.05
    return over(s, a)


ARCH = load("console2/con2_arch.png")
TILE, BALL, STAR = load("console2/con2_rope.png"), load("console2/con2_bead.png"), load("console2/con2_star.png")
OFF = load("console2/con2_bulb_off.png")
# one column of the band where no lamp sits in it
COLUMN = ARCH[:, 300:340].mean(1)
_rows = np.nonzero(COLUMN[:, 3] > 0.5)[0]
COLUMN = COLUMN[_rows[0] - 1 : _rows[-1] + 2]


def band(s, v, long, thick, spot):
    """the band's colour: `s` along it, `v` from its outer edge, units; `long`: all of it (the rope and the beads close); `spot(s)`: how a place of the drawing lies to the bead at `s`"""
    q = thick / BAND
    out = pick(COLUMN[:, None], np.full_like(s, 0.5), v / thick)
    out[(v < 0) | (v > thick)] = 0
    wide, high = THICK[0] * q, THICK[1] * q
    n = round(long / wide)
    r = pick(TILE, s / long * n, (v - ROPE * q) / high + 0.5, True)
    r[np.abs(v - ROPE * q) > high / 2] = 0
    out = over(out, r)
    n = round(long / (PITCH * q))
    at = np.round(s / long * n) / n * long
    x, y = spot(at)
    d = 12.6 * q
    b = pick(BALL, x / d + 0.5, y / d + 0.5)
    b[(np.abs(x) > d / 2) | (np.abs(y) > d / 2)] = 0
    return over(out, b)


# ---- the sign ----
SIGN = {"w": 1080, "h": 624, "top": 150, "thick": 78, "side": 471}


def outline():
    """the middle line of the frame's band, from the crest clockwise, x from the sign's middle"""
    def bend(p, n=200):
        t = np.linspace(0, 1, n)[:, None]
        a, b, c, d = (np.array(q, float) for q in p)
        return a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t**2 * (1 - t) + d * t**3

    X = SIGN["side"]
    x = np.linspace(0, 392, 400)
    half = np.concatenate([np.stack([x, 208 + 72 * (x / 392) ** 2], 1), bend([(392, 280), (440, 297.6), (X, 330), (X, 390)]), [[X, 580]], bend([(X, 580), (X, 648), (438, 690), (372, 690)]), [[0, 690]]])
    p = np.concatenate([half, half[::-1] * [-1, 1]])
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    s = np.linspace(0, d[-1], 9000, endpoint=False)
    p = np.stack([np.interp(s, d, p[:, i]) for i in (0, 1)], 1)
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    t = np.stack([gaussian_filter(t[:, i], 12, mode="wrap") for i in (0, 1)], 1)
    t /= np.hypot(*t.T)[:, None]
    return s, d[-1], p, np.stack([t[:, 1], -t[:, 0]], 1)


def places(s, p, long):
    """stars and lamps by turns along both sides, from the crest down to the capsule: units of the picture"""
    out = {"star": [], "bulb": []}
    for i in range(14):
        d = 100 + 48.6 * i
        for side in (d, long - d):
            j = np.searchsorted(s, side) % len(s)
            out["bulb" if i % 2 else "star"].append((p[j, 0], p[j, 1]))
    return out


def sign():
    S, f = SIGN, FINE
    w, h, th = S["w"], S["h"], S["thick"]
    s, long, p, n = outline()
    Y, X = np.mgrid[0 : round(h * f), 0 : round(w * f)].astype(np.float32)
    X, Y = (X + 0.5) / f - w / 2, (Y + 0.5) / f + S["top"]
    pts = np.stack([X.ravel(), Y.ravel()], 1)
    far, i = cKDTree(p).query(pts, workers=-1)
    out_ = ((pts - p[i]) * n[i]).sum(1).reshape(X.shape)
    i = i.reshape(X.shape)
    mids = p + n * (th / 2 - BEAD * th / BAND)

    def spot(at):
        j = np.searchsorted(s, at % long) % len(s)
        return X - mids[j, 0], Y - mids[j, 1]

    b = band(s[i], th / 2 - out_, long, th, spot)
    # light from above: what looks down is darker
    b[..., :3] *= (0.94 - 0.13 * n[i][..., 1])[..., None]
    # the glass: deep blue, lit from behind its middle, dark round the edge, a sheen across it
    deep = -out_ - th / 2 + 1.5
    glow = np.exp(-((X / 420) ** 2 + ((Y - 470) / 165) ** 2))
    rgb = np.stack([3 + 17 * glow, 7 + 38 * glow, 34 + 104 * glow], -1) / 255
    rgb *= (1 - 0.8 * np.exp(-np.maximum(deep, 0) / 17))[..., None]
    lean = (X + (Y - 300) * 0.55 + 300) / 60
    shine = (np.exp(-(lean**2)) + 0.55 * np.exp(-(((lean - 1.9) / 0.35) ** 2))) * on((560 - Y) / 260) * 0.09
    rgb += np.stack([shine * 0.62, shine * 0.78, shine], -1)
    k = on(deep * f)[..., None]
    a = over(np.concatenate([on(rgb) * k, k], -1), b)
    at = places(s, p, long)
    q = th / BAND
    for x, y in at["star"]:
        stamp(a, STAR, (x + w / 2) * f, (y - S["top"]) * f, 41 * q * f, 38.7 * q * f, 0.6)
    for x, y in at["bulb"]:
        stamp(a, OFF, (x + w / 2) * f, (y - S["top"]) * f, 62 * q * f, 62 * q * f, 0.6)
    save(shadow(a, round(12 * f), 9 * f, 0.62), "rl_sc_sign", w, h)
    print("sign lamps, from its middle:", [[round(float(x), 1), round(float(y), 1)] for x, y in at["bulb"]], "as big as", round(62 * q, 1))
    # what moves by itself
    save(shadow(np.pad(load("console2/con2_loz.png"), ((0, 24), (0, 0), (0, 0))), 14, 9, 0.5), "rl_sc_crest", 174, 205 * 482 / 458)
    for name, out, wide in (("console2/con2_stone.png", "rl_sc_gem", 73), ("console2/con2_tassel.png", "rl_sc_tassel", 92), ("console2/con2_star.png", "rl_sc_star", 66)):
        im = load(name)
        save(im, out, wide, wide * im.shape[0] / im.shape[1], 2)


# ---- the capsule ----
def longer(im, w, h, end):
    """a capsule `w` by `h` units: its ends (`end` px of it) stay as they are, what is between them is drawn out"""
    k = h / im.shape[0]
    mid = im[:, end:-end]
    wide = round(w / k) - 2 * end
    return np.concatenate([im[:, :end], fitted(mid, wide, im.shape[0]), im[:, -end:]], 1)


def cap():
    """the capsule of the home's screen in the console's golden seat, a palm at each end"""
    seat, body = load("console2/con2_seat_bet.png"), np.asarray(Image.open(ROOT / "art/rl_cap_b.png").convert("RGBa")).astype(np.float32) / 255
    w, h, f, box = 806, 150, FINE, (930, 176)
    a = np.zeros((round(box[1] * f), round(box[0] * f), 4), np.float32)
    palm = load("console2/con2_orn.png")
    cx, cy = box[0] / 2 * f, 78 * f
    for side in (-1, 1):
        stamp(a, palm if side < 0 else palm[:, ::-1], cx + side * (w / 2 + 14) * f, cy, 84 * f, 84 * f, 0.5)
    inner = h * 195 / 221
    stamp(a, longer(seat, w, h, 400), cx, cy, w * f, h * f, 0.6)
    stamp(a, longer(body, w - h + inner, inner, 215), cx, cy, (w - h + inner) * f, inner * f)
    save(shadow(a, round(10 * f), 6 * f, 0.5), "rl_sc_cap", *box)


# ---- the podium ----
PODIUM = {"r": 536, "flat": 56, "band": 72, "foot": 34, "more": 9, "w": 1140, "top": 8, "h": 268, "lamp": 76.0}


def podium():
    P, f = PODIUM, FINE
    w, h, r, flat = P["w"], P["h"], P["r"], P["flat"]
    Y, X = np.mgrid[0 : round(h * f), 0 : round(w * f)].astype(np.float32)
    X, Y = (X + 0.5) / f - w / 2, (Y + 0.5) / f
    cy = P["top"] + flat
    a = np.zeros((*X.shape, 4), np.float32)

    def wall(rad, y0, high, paint):
        """a strip round a drum of the radius `rad`: its upper edge `y0` under the top's middle line"""
        t = np.arcsin(np.clip(X / rad, -1, 1))
        v = Y - y0 - flat * (rad / r) * np.cos(t)
        b = paint(t * rad, v, t)
        b *= (on((rad - np.abs(X)) * f) * on(v * f + 0.5) * on((high - v) * f + 0.5))[..., None]
        # the sides turn away from the light
        b[..., :3] *= (0.42 + 0.58 * on(np.cos(t)) ** 0.55)[..., None]
        return b

    foot = load("console2/con2_plinth.png")
    r2 = r + P["more"]
    wide = 200 * P["foot"] / 44
    a = over(a, wall(r2, cy + P["band"] - 2, P["foot"], lambda s, v, t: pick(foot, s / wide, v / P["foot"], True)))
    long = round(2 * np.pi * r / P["lamp"]) * P["lamp"]
    q = P["band"] / BAND

    def ring(s, v, t):
        def spot(at):
            return s - at, v - BEAD * q

        return band(s, v, long, P["band"], spot)

    b = wall(r, cy, P["band"], ring)
    # it throws a shade on its foot
    s = np.zeros_like(a)
    s[..., 3] = on(gaussian_filter(np.pad(b[..., 3], ((round(9 * f), 0), (0, 0)))[: b.shape[0]], 3 * f)) * 0.6 * a[..., 3]
    a = over(over(a, s), b)
    # the top: the dark cloth of the hall, light on its middle, in a rim of gold
    e = np.hypot(X / r, (Y - cy) / flat)
    near = (1 - e) * flat * np.maximum(e, 0.05) / np.maximum(np.hypot(X / r * (flat / r), (Y - cy) / flat), 0.05 * np.maximum(e, 0.05))
    lit = np.exp(-((X / 330) ** 2 + ((Y - cy - 6) / 40) ** 2))
    rgb = np.stack([8 + 26 * lit, 19 + 52 * lit, 64 + 128 * lit], -1) / 255
    rgb *= (1 - 0.55 * np.exp(-np.maximum(near, 0) / 7))[..., None]
    k = on(near * f)[..., None]
    a = over(a, np.concatenate([rgb * k, k], -1))
    rim = COLUMN[: round(len(COLUMN) * 9 / BAND)]
    thin = 5.0 + 2.5 * on((Y - cy) / flat)
    g = pick(rim[:, None], np.full_like(X, 0.5), on(near / thin))
    g[(near < 0) | (near > thin)] = 0
    g *= (on(near * f) * on((thin - near) * f))[..., None]
    a = over(a, g)
    lamps = []
    n = int(1.36 * r / P["lamp"])
    for i in range(-n, n + 1):
        for art, s, size in ((OFF, i * P["lamp"], 62), (STAR, (i + 0.5) * P["lamp"], 41)):
            t = s / r
            if abs(t) > 1.4:
                continue
            x, y, c = r * np.sin(t), cy + flat * np.cos(t) + MID * q, np.cos(t)
            stamp(a, art * np.array([*[0.42 + 0.58 * c**0.55] * 3, 1], np.float32), (x + w / 2) * f, y * f, size * q * c * f, size * q * (1 if art is OFF else 0.944) * f, 0.55)
            if art is OFF:
                lamps.append([round(float(x), 1), round(float(y), 1), round(float(c), 3)])
    # what it throws on the floor
    s = np.zeros_like(a)
    d = np.hypot(X / (r2 + 6), (Y - cy - P["band"] - P["foot"] + 2) / (flat + 6))
    s[..., 3] = gaussian_filter(on((1.02 - d) * 12), 8 * f) * 0.85
    s[..., 2] = s[..., 3] * 0.04
    save(over(s, a), "rl_sc_podium", w, h)
    print("podium lamps, x from its middle, y from the picture's top, how narrow:", lamps, "as big as", round(62 * q, 1), "the cloth's middle", cy)


# ---- the drapes ----
def drapes():
    im = load("arch2/arc_swag.png")
    save(im, "rl_sc_swag", 460, 460 * im.shape[0] / im.shape[1], 1.4)
    f, (w, h) = FINE, (130, 146)
    a = np.zeros((round(h * f), round(w * f), 4), np.float32)
    cx, cy = 65, 68
    ring, stone = load("arch2/arc_crest.png"), load("arch2/arc_ruby.png")
    # the crest's oval without its feet
    yy, xx = np.mgrid[0 : ring.shape[0], 0 : ring.shape[1]]
    ox, oy, rx, ry = 249, 211, 192, 213
    k = on((1 - np.hypot((xx - ox) / rx, (yy - oy) / ry)) * 190)
    ring = (ring * k[..., None])[: oy + ry, ox - rx : ox + rx]
    high = 122
    wide = high * rx / ry
    stamp(a, ring, cx * f, cy * f, wide * f, high * f, 0.7)
    stamp(a, stone, cx * f, cy * f, wide * 0.66 * f, high * 0.72 * f, 0)
    save(a, "rl_sc_tie", w, h, 2)


def rope():
    """what the sign hangs on: one long picture of the twisted rope, no seam between its tiles; a soft dark at its sides"""
    f, (w, h), high = FINE, (44, 900), 31
    Y, X = np.mgrid[0 : round(h * f), 0 : round(w * f)].astype(np.float32) / f
    r = pick(TILE, Y / (high * 18.6 / 19.6), (X - w / 2) / high + 0.5, True)
    r[np.abs(X - w / 2) > high / 2] = 0
    save(shadow(r, round(3 * f), 4 * f, 0.6), "rl_sc_rope", w, h, 1.5)


PARTS = {"sign": sign, "cap": cap, "podium": podium, "drapes": drapes, "rope": rope}
if __name__ == "__main__":
    for part in sys.argv[2:] or PARTS:
        PARTS[part]()
