# The parts of the console that move, and what they stand on: python3 tools/make-console.py [part ...]   (numpy, Pillow; the metal and the light: relief.py, the rails, lamps and beads: make-desk.py)
# `base`: the navy velvet behind it all, sewn with stars; `arch`: the band of blue enamel between two rails with the seats of its lamps, and the foot; `petal`, `leaf`: the two petals round the ruby;
# `curl`, `tassel`, `rope`, `bead`. Where they stand and how they move: design/parts/reelsDeskRig.ts, reelsDeskMoves.ts. It writes art/home/.
import importlib.util
import pathlib
import sys

import numpy as np
from PIL import Image

from relief import *

HERE = pathlib.Path(__file__).resolve().parent
HOME = HERE.parent / "art" / "home"
spec = importlib.util.spec_from_file_location("desk", HERE / "make-desk.py")
desk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(desk)
W, H, S = 2000, 837, 2
TOP = 20  # the console's drawing begins so far down (`baseY`)
CX, CY = 1000, 454
# the middle of the arch, the left half, y of the console (reelsDeskRig.ts `arch`)
ARCH = [(-30, 292), (120, 293), (283, 285), (453, 268), (624, 220), (767, 148), (885, 106), (1000, 93), (1115, 106), (1233, 148)]
LAMPS = [160, 283, 405, 525, 640, 745, 842, 936]  # along it: x
BLUE = [(0, "#050a34"), (0.2, "#0a1a66"), (0.42, "#1230a0"), (0.62, "#1f4fd4"), (0.8, "#4a86f6"), (0.92, "#a6c8ff"), (1, "#eef6ff")]
VELVET = [(0, "#03061c"), (0.25, "#070e34"), (0.5, "#0d1a58"), (0.72, "#17297c"), (0.88, "#2a45ac"), (1, "#5c7ce0")]
RUBY = [(0, "#2a0010"), (0.2, "#6c0420"), (0.42, "#b40c36"), (0.62, "#e8244e"), (0.8, "#ff6a80"), (0.93, "#ffc4c8"), (1, "#ffffff")]


def keep(im, name):
    im.save(HOME / f"{name}.png", optimize=True)


def curve():
    """the arch as fine points"""
    p = np.array(ARCH, float)
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(0, i - 1)], p[i], p[i + 1], p[min(len(p) - 1, i + 2)]
        u = np.linspace(0, 1, 40, endpoint=False)[:, None]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u**2 + (3 * b - a - 3 * c + d) * u**3))
    return np.concatenate(out)


def along(x, y):
    """how far each px is over the arch's middle (below 0 under it), how far along it, units"""
    pts = curve()
    pts[:, 1] -= TOP
    seg = np.hypot(*np.diff(pts, axis=0).T)
    long = np.concatenate([[0], np.cumsum(seg)])
    best, at, side = np.full(x.shape, 1e9, np.float32), np.zeros(x.shape, np.float32), np.ones(x.shape, np.float32)
    for i in range(0, len(pts) - 1):
        (ax, ay), (bx, by) = pts[i], pts[i + 1]
        ex, ey = bx - ax, by - ay
        near = (x > ax - 130) & (x < bx + 130) & (y < 400)
        if not near.any():
            continue
        u, v = x[near] - ax, y[near] - ay
        t = np.clip((u * ex + v * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.hypot(u - ex * t, v - ey * t)
        b, a, s = best[near], at[near], side[near]
        less = d < b
        b[less], a[less], s[less] = d[less], (long[i] + t * seg[i])[less], np.where(ex * v - ey * u < 0, 1, -1)[less]
        best[near], at[near], side[near] = b, a, s
    # farther down there is only velvet
    return np.where(best > 1e8, -999, best * side), at


def star(x, y, cx, cy, r, points=4, waist=0.3, turn=0.0):
    """a star of so many points: under 0 inside"""
    ps = []
    for i in range(points * 2):
        a, q = turn + i * np.pi / points - np.pi / 2, r if i % 2 == 0 else r * waist
        ps.append((cx + q * np.cos(a), cy + q * np.sin(a)))
    return poly(x, y, ps)


def raised(sh, d, high, s, stops=GOLD, shade=0.7, drop=3.0, soft=1.0, rim=(20, 6, 24)):
    """a raised piece of metal: `d` over 0 inside, units; `high`: how far from its edge it goes on rising"""
    m = on(d * s + 0.5)
    if shade:
        sh.shade(blur(np.roll(on((d + 1) * s), round(drop * s), 0), 2.4 * s) * shade * (sh.a > 0.5), (4, 2, 18))
    sh.shade(on((d + 1.3) * s) * 0.85 * (sh.a > 0.02), rim)
    sh.lay(ramp(on(mirror(blur(dome(np.minimum(d, high), high), soft) * s)), stops), m)
    return m


def base():
    """velvet in deep folds, darker to its foot, stars and small moons sewn on it in gold thread"""
    s = 1
    y, x = np.mgrid[0:H * s, 0:W * s].astype(np.float32) / s
    fold = 0.5 + 0.5 * np.cos((x - CX) * 0.062 + 0.9 * np.sin((x - CX) * 0.011) + 0.25 * np.sin(y * 0.008))
    v = 0.16 + 0.34 * fold**2.2 * (1 - 0.35 * smooth(y, 540, 837)) + 0.1 * fold**9
    q = np.hypot(x - CX, y - CY)
    v = v * (0.72 + 0.4 * np.exp(-(((q - 380) / 170) ** 2)))
    d, _ = along(np.minimum(x, 2 * CX - x), y)
    sh = Sheet(H * s, W * s)
    sh.lay(ramp(on(v), VELVET), on(1 - d * s))
    rng = np.random.default_rng(12)
    spots = []
    while len(spots) < 46:
        px, py = rng.uniform(20, 985), rng.uniform(290, 785)
        if np.hypot(px - CX, py - CY) < 330 or any(np.hypot(px - a, py - b) < 74 for a, b in spots):
            continue
        spots.append((px, py))
    for i, (px, py) in enumerate(spots):
        for cx in (px, 2 * CX - px):
            here = (np.abs(x - cx) < 24) & (np.abs(y - py) < 24)
            u, w = x[here], y[here]
            r = 7 + 7 * ((i * 0.618) % 1)
            k = on(-(star(u, w, cx, py, r, 4 if i % 3 else 5, 0.3 if i % 3 else 0.42)) * s + 0.5) if i % 4 else on(np.minimum(r * 0.8 - np.hypot(u - cx, w - py), np.hypot(u - cx - r * 0.42, w - py + r * 0.2) - r * 0.62) * s + 0.5)
            lit = 0.5 + 0.4 * ((i * 0.37) % 1)
            sh.rgb[here] = sh.rgb[here] * (1 - k[:, None] * 0.8) + np.array([232, 168, 62]) * lit * k[:, None] * 0.8
    sh.shade(smooth(y, 680, 820) * 0.55, (2, 3, 16))
    # the band's shade falls on it
    sh.shade(on(1 + (d + 46) / 60) * on(-(d + 30) / 6) * 0.8, (1, 2, 14))
    keep(sh.image(W, H), "rl_base")


def arch():
    half = W // 2
    y, x = np.mgrid[0:H * S, 0:half * S].astype(np.float32)
    x, y = (x + 0.5) / S, (y + 0.5) / S
    d, at = along(x, y)
    sh = Sheet(H * S, half * S)
    # its shade, then the enamel
    sh.a = np.maximum(sh.a, 0)
    under = blur(on((44 - np.abs(np.roll(d, 7 * S, 0))) * S), 6 * S) * 0.75
    sh.lay((3, 3, 20), under * (d < 0))
    v = 0.34 + 0.2 * np.exp(-((d - 12) / 14) ** 2) - 0.12 * on(np.abs(d) / 30) ** 3 + 0.05 * np.cos(at * 0.21) * np.cos(d * 0.5)
    sh.lay(ramp(on(v), BLUE), on((33 - np.abs(d)) * S + 0.5))
    # engraved sun rays between the lamps, gold stars inlaid
    sh.shade(on(1 - np.abs(np.abs(d) - 33) / 9) * 0.6 * (np.abs(d) < 33), (2, 6, 40))
    pts = curve()
    pts[:, 1] -= TOP
    seats = [pts[np.argmin(np.abs(pts[:, 0] - lx))] for lx in LAMPS]
    # a double rail above and below
    for off, wide in ((34, 13), (-34, 13), (-24.5, 3.4), (24.5, 3.4)):
        desk.rail(sh, d - off, wide, shade=0.6 if wide > 4 else 0.35)
    for a, b in zip(seats, seats[1:]):
        cx, cy = pts[np.argmin(np.abs(pts[:, 0] - (a[0] + b[0]) / 2))]
        raised(sh, -star(x, y, cx, cy, 15, 5, 0.45), 5, S, drop=2)
        for t in (0.27, 0.73):
            px, py = pts[np.argmin(np.abs(pts[:, 0] - (a[0] + (b[0] - a[0]) * t)))]
            desk.bead(sh, x, y, px, py, 3.4, shade=0.5)
    for lx, ly in seats:
        r = np.hypot(x - lx, y - ly)
        sh.light((130, 80, 24), np.exp(-(((r - 26) / 11) ** 2)) * (r > 24) * (np.abs(d) < 30) * 0.6)
        # a stepped socket with claws
        desk.rail(sh, r - 26.5, 7, shade=0.8)
        for k in range(8):
            a = k * np.pi / 4 + np.pi / 8
            desk.bead(sh, x, y, lx + 26.5 * np.cos(a), ly + 26.5 * np.sin(a), 4.2, shade=0.4)
        desk.lamp(sh, x, y, lx, ly, True, cup=23.5, glass=19)
    # --- the foot: a moulding with small rubies, a milled edge
    desk.rail(sh, y - 819, 34, stops=GOLD, shade=0.9)
    desk.rail(sh, y - 797, 9, shade=0.6)
    for cx in range(40, 1000, 120):
        raised(sh, 15 - (np.abs(x - cx) * 0.62 + np.abs(y - 819)), 6, S, drop=1.5)
        z = 9.5 - (np.abs(x - cx) * 0.62 + np.abs(y - 819))
        c = ramp(on(0.42 + 0.3 * np.sign(cx - x) * np.sign(819 - y) * 0.6 + 0.02 * (819 - y)), RUBY)
        sh.lay(c, on(z * S + 0.5))
        for px in (cx + 40, cx + 60, cx + 80):
            desk.bead(sh, x, y, px, 819, 5, shade=0.6)
    a = np.dstack([sh.rgb, sh.a[..., None] * 255])
    a = np.concatenate([a, a[:, ::-1]], 1)
    print("bulbs", [[round(float(lx), 1), round(float(ly), 1)] for lx, ly in seats])
    print("stars", [[round(float(v), 1) for v in pts[np.argmin(np.abs(pts[:, 0] - (a[0] + b[0]) / 2))]] for a, b in zip(seats, seats[1:])])
    keep(shrunk(Image.fromarray(np.uint8(np.clip(a, 0, 255))), W, H), "rl_dk_arch")


def petal(name, w, h, pointed, stops, inlay=None, glaze=None):
    """a petal that stands on its root (the foot of the picture): two hollow faces and a rib"""
    s = 6
    y, x = np.mgrid[0:h * s, 0:w * s].astype(np.float32)
    x, y = (x + 0.5) / s - w / 2, (y + 0.5) / s
    u = on((h - 4 - y) / (h - 8))  # 0 at the root, 1 at the tip
    # its outline: a waist at the root, a belly, a drawn-out tip
    k = np.linspace(0, 1, 200)
    line = np.convolve(np.pad(np.interp(k, [0, 0.16, 0.38, 0.62, 0.84, 1], [0.5, 0.8, 1, 0.74, 0.27, 0]), 12, "edge"), np.ones(25) / 25, "valid")
    line = line * on((1 - k) / 0.06) ** 0.8
    half = np.where((y < 4) | (y > h - 4), 0, (w / 2 - 4) * np.interp(u, k, line) ** pointed)
    d = edt(np.abs(x) < half, 60) / s
    ridge = np.clip(1 - np.abs(x) / np.maximum(half, 1e-3), 0, 1)
    # a rim round it, two leaves of a roof that meet in a rib
    height = dome(np.minimum(d, 3.2), 3.2) + ridge * 13 * smooth(d, 1.5, 5) + 1.5 * np.exp(-(((np.abs(x) - 0.5 * half) / 1.5) ** 2)) * smooth(d, 4, 8) * smooth(u, 0.7, 0.2)
    m = on(d * s)
    sh = Sheet(h * s, w * s)
    sh.lay(ramp(on(mirror(blur(height, 2) * s * 0.55, turn=0.0)), stops), m)
    if glaze:
        # enamel between its rim and its rib, light where the two leaves of the roof turn to it
        g = on((d - 4.6) * s) * on((np.abs(x) - 1.5) * s)
        v = 0.42 + 0.2 * np.where(x < 0, 1, -0.7) + 0.14 * smooth(u, 0.35, 0.85) + 0.14 * np.exp(-(((np.abs(x) - 0.42 * half) / 2.4) ** 2)) * smooth(u, 0.2, 0.45) * smooth(u, 0.9, 0.6) * (x < 0)
        sh.lay(ramp(on(v), glaze), g)
        sh.shade(on(1 - (d - 4.6) / 2.2) * g * 0.45, (4, 6, 40))
    sh.shade(smooth(u, 0.3, 0.0) * 0.55, (50, 14, 6))
    if inlay:
        k = -star(x, y, 0, h * 0.62, w * 0.17, 4, 0.55)
        raised(sh, k + 2.4, 2.4, s, drop=0.8)
        sh.lay(ramp(on(0.5 + (-x - (y - h * 0.62)) * 0.03), inlay), on(k * s + 0.5))
    # a dark line round it
    sh.shade((1 - smooth(d, 0.2, 1.4)) * 0.75, (54, 16, 4))
    keep(sh.image(w * 2, h * 2), name)


def curl():
    """a scroll: a round thread of gold that winds in to its eye, a leaf on its back"""
    w, h, s = 200, 190, 5
    y, x = np.mgrid[0:h * s, 0:w * s].astype(np.float32)
    x, y = (x + 0.5) / s, (y + 0.5) / s
    ink, top = np.full(x.shape, -99.0, np.float32), np.zeros(x.shape, np.float32)
    dots = []
    cx, cy, q0 = 74, 104, 58
    for u in np.linspace(0, 1, 520):
        a, q = -np.pi / 2 - u * 1.8 * 2 * np.pi, q0 * (1 - u) ** 0.8 + 7
        dots.append((cx + q * np.cos(a), cy + q * np.sin(a), 13.5 - 7.5 * u))
    x0, y0, r0 = dots[0]
    for u in np.linspace(0, 1, 200):
        dots.append((x0 + 112 * u, y0 + 18 * np.sin(u * np.pi * 0.9) * u - 16 * u * u, r0 - 9 * u))
    for px, py, r in dots:
        e = r - np.hypot(x - px, y - py)
        top = np.maximum(top, np.sqrt(np.clip(e * (2 * r - e), 0, None)))
        ink = np.maximum(ink, e)
    e = 12 - np.hypot(x - cx, y - cy)
    top, ink = np.maximum(top, np.sqrt(np.clip(e * (24 - e), 0, None)) * 1.15), np.maximum(ink, e)
    sh = Sheet(h * s, w * s)
    sh.lay((14, 4, 18), blur(np.roll(on((ink + 1.2) * s), 3 * s, 0), 2 * s) * 0.6)
    sh.lay((40, 12, 8), on((ink + 1.5) * s))
    # a fine groove runs along it
    sh.lay(ramp(on(mirror(blur(top, 1.2) * s * 0.9)), GOLD), on(ink * s + 0.5))
    g = np.hypot(x - cx, y - cy)
    z = np.sqrt(np.clip(1 - (g / 8) ** 2, 0, 1))
    sh.lay(ramp(on(0.28 + 0.5 * z * (0.5 - (y - cy) / 16) + 0.4 * np.exp(-(((x - cx + 2.6) / 2.4) ** 2 + ((y - cy + 3) / 1.8) ** 2))), RUBY), on((8 - g) * s))
    keep(sh.image(w * 2, h * 2), "rl_dk_curl")


def tassel():
    """a cord, a turned gold head with a ruby band, a skirt of threads"""
    w, h, s = 96, 210, 5
    y, x = np.mgrid[0:h * s, 0:w * s].astype(np.float32)
    x, y = (x + 0.5) / s - w / 2, (y + 0.5) / s
    sh = Sheet(h * s, w * s)
    # the threads
    u = (y - 104) / 92
    wide = 17 + 17 * np.clip(u, 0, 1) ** 0.6
    n = 15
    t = x / np.maximum(wide, 1) * n / 2
    f = t - np.floor(t)
    end = 196 - 5 * np.cos(t * 2.1) - 6 * (x / 34) ** 2
    m = on((wide - np.abs(x)) * s) * on((y - 100) * s) * on((end - y) * s)
    v = 0.3 + 0.5 * np.sin(np.pi * f) ** 0.8 - 0.22 * (x / 36) ** 2 + 0.16 * np.exp(-((u - 0.3) / 0.18) ** 2) - 0.2 * smooth(u, 0.12, 0)
    sh.lay(ramp(on(v), GOLD), m)
    sh.shade(on(1 - np.abs(f - 0.0) * 9) * m * 0.6, (70, 20, 0))
    # the head
    prof = np.interp(y, [28, 34, 42, 50, 58, 66, 74, 84, 92, 100, 106], [5, 12, 9, 17, 25, 27, 24, 17, 22, 22, 19])
    inside = (y > 28) & (y < 106)
    q = np.clip(np.abs(x) / prof, 0, 1)
    hx = np.where(inside, np.sqrt(np.clip(1 - q * q, 0, 1)) * prof, 0)
    k = on((prof - np.abs(x)) * s) * on((y - 28) * s) * on((106 - y) * s)
    sh.lay((40, 12, 8), on((prof + 1.4 - np.abs(x)) * s) * on((y - 27) * s) * on((107 - y) * s))
    sh.lay(ramp(on(mirror(blur(hx, 1.4) * s * 0.9)), GOLD), k)
    band = on((y - 57) * s) * on((69 - y) * s) * k
    f = ((x / 27 + 1) * 4) % 1
    sh.lay(ramp(on(0.35 + 0.4 * np.sin(np.pi * f) * (1 - q**3) + 0.15 * (63 - y) / 6), RUBY), band * (np.sin(np.pi * f) > 0.25))
    # the cord and its ring
    c = on((4.6 - np.abs(x)) * s) * on((30 - y) * s)
    sh.lay(ramp(on(0.55 + 0.35 * np.sin((y * 1.1 + x * 0.8)) - 0.05 * x), GOLD), c)
    keep(sh.image(w * 2, h * 2), "rl_dk_tassel")


def rope():
    """one twist of the rope, out of the watch's painted rim: it goes on into itself"""
    a = np.asarray(Image.open(HOME / "rl_wa_rope.png").convert("RGBA")).astype(np.float32)
    top = a[4:108]
    # the twist whose two ends are most alike
    best = None
    for p in range(112, 150):
        for x in range(500, 1160 - p - 24):
            e = np.abs(top[:, x:x + 24, :3] - top[:, x + p:x + p + 24, :3]).mean()
            if best is None or e < best[0]:
                best = (e, x, p)
    e, x, p = best
    print("rope", best)
    out = top[:, x:x + p].copy()
    k = np.linspace(1, 0, 24)[None, :, None]
    out[:, :24] = top[:, x + p:x + p + 24] * k + out[:, :24] * (1 - k)
    # its round underside: the painted one goes over into the band there
    yy = np.arange(top.shape[0])[:, None]
    low = 94 + 4 * np.sin(np.linspace(0, 2 * np.pi, p, endpoint=False))[None]
    out[..., 3] = out[..., 3] * np.clip((low - yy) / 2, 0, 1)
    out[..., :3] *= (1 - 0.35 * smooth(yy, 70, 96))[..., None]
    keep(Image.fromarray(np.uint8(np.clip(out, 0, 255))), "rl_dk_rope")


def beads():
    """one bead and the thread to the next"""
    w, h, s = 26, 22, 8
    y, x = np.mgrid[0:h * s, 0:w * s].astype(np.float32)
    x, y = (x + 0.5) / s, (y + 0.5) / s
    sh = Sheet(h * s, w * s)
    sh.lay((60, 20, 4), on((3 - np.abs(y - 11)) * s))
    q = np.hypot(x - 13, y - 11)
    sh.lay((44, 14, 6), on((10.6 - q) * s))
    sh.lay(ramp(on(mirror(np.sqrt(np.clip(100 - q * q, 0, None)) * s * 0.8)), GOLD), on((9.6 - q) * s))
    keep(sh.image(w * 3, h * 3), "rl_dk_bead")


PARTS = {
    "base": base, "arch": arch, "petal": lambda: petal("rl_dk_petal", 70, 118, 1, GOLD, RUBY), "leaf": lambda: petal("rl_dk_leaf", 58, 104, 1, GOLD, glaze=BLUE), "curl": curl, "tassel": tassel, "rope": rope, "bead": beads,
}
if __name__ == "__main__":
    for p in sys.argv[1:] or PARTS:
        PARTS[p]()
        print(p)
