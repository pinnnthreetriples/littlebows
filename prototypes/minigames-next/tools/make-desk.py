# The console of the reels: python3 tools/make-desk.py [part ...]   (numpy, Pillow; the shapes and the light: relief.py, the stone: make-ruby.py)
# Violet enamel in engraved rails of aged gold, night-blue wells with a deep shade under their upper edge, a brass foot, a jewelled bezel, a clockwork ring, buttons cut like
# stones, bevelled digits. It writes art/home/. The leaves and scrolls are the painted ones of the first console (RED): what is gold in the home's console says where they are.
import io
import pathlib
import subprocess
import sys

import numpy as np
from PIL import ImageDraw, ImageFont

from relief import *

HERE = pathlib.Path(__file__).resolve().parent
ART, HOME, FONTS = HERE.parent / "art", HERE.parent / "art" / "home", HERE.parent / "src" / "assets" / "fonts"
RED, FIRST = "512d6ae33", "9ee5c7db"  # the console painted in gold; the home's console before this script
W, H, S = 2000, 797, 2  # the console, units; px a unit
CX, CY = 1000, 414  # the middle of the stone
STONE, BEZEL, ROOT, TEETH = 230, (226, 266), 281, 307
# aged gold, warm in its lights (relief.py's own is a shade greyer)
GOLD = [(0, "#1c0810"), (0.14, "#43200c"), (0.3, "#80460e"), (0.46, "#b57118"), (0.6, "#dc9c2c"), (0.74, "#f4c354"), (0.88, "#ffe3a0"), (1, "#fff9e2")]
ENAMEL = [(0, "#070322"), (0.18, "#160852"), (0.4, "#2f168e"), (0.6, "#4a28bd"), (0.78, "#7350e6"), (0.92, "#ab97ff"), (1, "#e9e3ff")]
NIGHT = [(0, "#01020f"), (0.3, "#060a30"), (0.6, "#0f1a5c"), (0.85, "#2a3fa0"), (1, "#6d86ea")]
SAPPHIRE = [(0, "#010a30"), (0.2, "#052a86"), (0.42, "#0b55d0"), (0.62, "#1e86f6"), (0.8, "#6cbcff"), (0.93, "#c8eaff"), (1, "#ffffff")]
EMERALD = [(0, "#001b0c"), (0.2, "#00542a"), (0.42, "#0a8e45"), (0.62, "#25c364"), (0.8, "#7eeea0"), (0.93, "#d6ffe0"), (1, "#ffffff")]
AMETHYST = [(0, "#0a0328"), (0.2, "#260d72"), (0.42, "#4a22b4"), (0.62, "#6f42e0"), (0.8, "#a585ff"), (0.93, "#dccfff"), (1, "#ffffff")]
INK = (8, 3, 30)
LAMPS = [(260, 216), (344, 210), (435, 199), (527, 180), (612, 152), (694, 108), (780, 68), (876, 47)]


def keep(im, name):
    """beside its twin of the honey look, or alone where there is none"""
    im.save((HOME if (ART / f"{name}.png").exists() and name not in NEW else ART) / f"{name}.png", optimize=True)


NEW = ("rl_rim_round", "rl_rim_fast", "rl_rim_auto", "rl_bezel", "rl_stop", "rl_stop_in", "rl_pip", "rl_lamp_off", "rl_wd_dim", "rl_i_play", "rl_i_spin")  # they have no twin


def was(name, at):
    raw = subprocess.run(["git", "show", f"{at}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(np.float32)


def up(a, k=S):
    im = Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    return np.asarray(im.resize((im.width * k, im.height * k), Image.LANCZOS)).astype(np.float32)


def grid(h, w, s=S):
    y, x = np.mgrid[0:h * s, 0:w * s].astype(np.float32)
    return (x + 0.5) / s, (y + 0.5) / s


def drawn(points, w, h, s, soft=1.0):
    im = Image.new("L", (w * s, h * s), 0)
    for p in points:
        ImageDraw.Draw(im).polygon([(x * s, y * s) for x, y in p], fill=255)
    return blur(np.asarray(im).astype(np.float32) / 255, soft * s)


# ---- a rail of metal along a line: `d` how far from its middle, units ----
def rail(sheet, d, wide, s=S, stops=GOLD, k=1.0, lift=1.0, dim=1.0, shade=0.7, drop=3.0):
    """a half round moulding with a thin dark line on both its sides, its shade under it"""
    half = wide / 2
    m = on((half - np.abs(d)) * s + 0.5)
    if shade:
        sheet.shade(blur(np.roll(on((half + 1 - np.abs(d)) * s), round(drop * s), 0), 2.6 * s) * shade, INK)
    sheet.shade(on((half + 1.3 - np.abs(d)) * s) * 0.85, (20, 6, 24))
    h = dome(half - np.abs(d), half) * s * lift
    sheet.lay(ramp(on(mirror(h) * k), stops) * dim, m)
    return m


def bead(sheet, x, y, cx, cy, r, s=S, stops=GOLD, shade=0.8):
    """a rivet"""
    q = np.hypot(x - cx, y - cy)
    if shade:
        sheet.shade(blur(on((r + 1.2 - np.hypot(x - cx, y - cy - r * 0.35)) * s), 1.2 * s) * shade, INK)
    h = np.sqrt(np.clip(r * r * 1.15 - q * q, 0, None)) * s * 0.9
    sheet.lay(ramp(on(mirror(h)), stops), on((r - q) * s + 0.5))


def lamp(sheet, x, y, cx, cy, lit, s=S, cup=16.5, glass=12.6):
    """a lamp in its gold cup"""
    q = np.hypot(x - cx, y - cy)
    ring = (cup + glass) / 2
    sheet.shade(blur(on((cup + 1.4 - np.hypot(x - cx, y - cy - 2)) * s), 1.2 * s) * 0.8, INK)
    sheet.lay(ramp(on(mirror(dome((cup - glass) / 2 - np.abs(q - ring), (cup - glass) / 2) * s)), GOLD), on((cup - q) * s + 0.5))
    u = np.clip(q / glass, 0, 1)
    if lit:
        c = ramp(1 - u, [(0, "#d9640c"), (0.12, "#ff9d22"), (0.34, "#ffd25c"), (0.6, "#fff0b8"), (0.8, "#ffffff"), (1, "#ffffff")])
    else:
        z = np.sqrt(np.clip(1 - u * u, 0, 1))
        c = ramp(on(0.12 + 0.2 * (1 - z) + 0.34 * smooth((y - cy) / glass, 0.1, 1) * u), AMETHYST)
        c = c + (np.exp(-(((x - cx + 4) / 3.6) ** 2 + ((y - cy + 5.4) / 2.4) ** 2)) * 210)[..., None] * np.array([0.92, 0.86, 1.0], np.float32)
    sheet.lay(c, on((glass - q) * s + 0.5))
    # the glass lies deep in its cup
    sheet.shade(on(1 - np.abs(q - glass) / 1.6) * 0.75, (30, 8, 10))


def seated():
    """the lamps in the very middle of their channel"""
    a = was("rl_base", RED)[..., 3]
    d = edt(np.pad(a > 128, ((2, 0), (0, 0))), 60)[2:]
    gy, gx = np.gradient(blur(d, 2))
    out = []
    for x, y in LAMPS:
        for _ in range(12):
            i, j = int(round(y)), int(round(x))
            e = 21.5 - d[i, j]
            n = np.hypot(gx[i, j], gy[i, j])
            x, y = x + e * gx[i, j] / n * 0.6, y + e * gy[i, j] / n * 0.6
        out.append((round(float(x), 1), round(float(y), 1)))
    return out


# ---- the leaves ----
LEAVES = [
    [(4, 196), (40, 178), (66, 150), (146, 150), (172, 166), (200, 176), (236, 196), (236, 236), (200, 243), (120, 246), (56, 240), (4, 240)],
    [(462, 233), (512, 214), (560, 196), (596, 184), (640, 148), (722, 126), (744, 128), (792, 146), (796, 166), (762, 182), (752, 246), (722, 300), (700, 318), (664, 302), (674, 262), (640, 262), (616, 250), (560, 250), (510, 254), (466, 258)],
    [(34, 256), (143, 256), (143, 283), (112, 290), (84, 296), (68, 306), (64, 328), (60, 346), (60, 366), (34, 366)],
    [(34, 394), (56, 394), (62, 430), (72, 458), (84, 464), (112, 476), (143, 480), (143, 504), (34, 504)],
    [(34, 507), (143, 507), (143, 534), (112, 542), (84, 548), (62, 560), (60, 600), (58, 618), (34, 618)],
    [(34, 648), (52, 648), (60, 690), (70, 716), (100, 722), (143, 736), (143, 758), (34, 758)],
    [(764, 96), (800, 92), (852, 74), (900, 60), (964, 60), (1001, 80), (1001, 140), (764, 160)],
]
# half a wheel here, a corner of a plate there: what looks out between the leaves and is no leaf
CRUMBS = [
    [(466, 246), (516, 250), (516, 268), (466, 268)], [(560, 247), (616, 252), (614, 268), (556, 268)], [(560, 205), (580, 202), (584, 226), (572, 240), (560, 232)], [(596, 186), (626, 186), (622, 204), (598, 208)],
    [(636, 258), (664, 262), (676, 296), (650, 296)], [(184, 214), (206, 214), (206, 236), (190, 238)], [(740, 126), (762, 126), (760, 138), (742, 136)], [(690, 190), (706, 190), (706, 208), (692, 208)],
    [(727, 128), (742, 128), (741, 137), (727, 137)], [(752, 133), (765, 133), (765, 147), (752, 147)], [(796, 95), (807, 95), (807, 106), (800, 107)], [(547, 204), (562, 204), (562, 216), (551, 216)], [(689, 183), (703, 183), (703, 193), (689, 193)], [(680, 206), (711, 206), (711, 224), (680, 226)],
]
CROWN = [(1000, 23), (981, 44), (963, 49), (963.5, 57), (973, 62), (976.5, 76), (989, 96), (993, 106), (1007, 106), (1011, 96), (1023.5, 76), (1027, 62), (1036.5, 57), (1037, 49), (1019, 44)]


def tendril():
    """The scroll between the lower well and the great ring: dots (x, y, r) of a round thread of gold. It grows out of three beads, runs along the ring, thicker and thicker, and curls in to its eye"""
    r, a0, a1, q0 = 336, 21, 57, 24
    out = [(CX - r * np.cos(np.radians(a)), CY + r * np.sin(np.radians(a)), k) for a, k in ((18.4, 3.6), (16.2, 2.8), (14.4, 2.1))]
    for u in np.linspace(0, 1, 420):
        a = np.radians(a0 + (a1 - a0) * u)
        out.append((CX - r * np.cos(a), CY + r * np.sin(a), 1.2 + 5.2 * u**1.3))
    # the volute begins where the thread runs the same way
    turn = np.radians(-57)
    x, y = CX - r * np.cos(np.radians(a1)) - q0 * np.cos(turn), CY + r * np.sin(np.radians(a1)) - q0 * np.sin(turn)
    for u in np.linspace(0, 1, 420):
        a, q = turn + u * 1.7 * 2 * np.pi, q0 * (1 - u) ** 0.85
        out.append((x + q * np.cos(a), y + q * np.sin(a), 6.4 - 3.8 * u))
    return [*out, (x, y, 5.6)]


def scrolls(sh, x, y):
    """the thread of `tendril`, its shade first"""
    ink, h = np.full(x.shape, -99.0, np.float32), np.zeros(x.shape, np.float32)
    here = (x > 660) & (x < 850) & (y > 480) & (y < 750)
    u, v = x[here], y[here]
    d, top = np.full(u.shape, -99.0, np.float32), np.zeros(u.shape, np.float32)
    for cx, cy, r in tendril():
        e = r - np.hypot(u - cx, v - cy)
        top = np.maximum(top, np.sqrt(np.clip(e * (2 * r - e), 0, None)))
        d = np.maximum(d, e)
    ink[here], h[here] = d, top
    m = on(ink * S + 0.5)
    sh.shade(blur(np.roll(on((ink + 1.5) * S), 4 * S, 0), 3 * S) * 0.75 * (sh.a > 0.5), INK)
    sh.shade(on((ink + 1.4) * S) * 0.85, (20, 6, 24))
    sh.lay(ramp(on(mirror(blur(h, 0.7) * S)), GOLD), m)


def pieces(m):
    """how big the piece is that each px of `m` belongs to, px"""
    h, w = m.shape
    runs, up, last = [], [], {}
    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i
    for y in range(h):
        row = np.flatnonzero(np.diff(np.concatenate([[0], m[y].astype(np.int8), [0]])))
        now = []
        for a, b in zip(row[::2], row[1::2]):
            i = len(runs)
            runs.append((y, a, b))
            up.append(i)
            for j in last if isinstance(last, list) else []:
                if runs[j][1] < b + 1 and runs[j][2] > a - 1:
                    up[root(j)] = root(i)
            now.append(i)
        last = now
    size = np.zeros(len(runs), int)
    for i, (_, a, b) in enumerate(runs):
        size[root(i)] += b - a
    out = np.zeros((h, w), np.float32)
    for i, (y, a, b) in enumerate(runs):
        out[y, a:b] = size[root(i)]
    return out


def leaves(x, y):
    """the leaves of the left half: their colour, where they are"""
    red, home = was("rl_base", RED), was("home/rl_base", FIRST)
    r, g, b = (home[..., i] for i in range(3))
    k = on((r - b * 0.95 - 6) / 40) * (home[..., 3] > 128)
    # where a leaf was so broad that its face had gone violet
    full = (edt(edt(k < 0.5, 4) <= 3, 4) > 3) * 1.0
    k = np.maximum(k, blur(full, 0.7))
    rr, rg, rb = (red[..., i] for i in range(3))
    gem = on((rr - rg * 1.9 - 18) / 40) * on((rb - rg * 0.6 + 4) / 16)
    gem = np.maximum(gem, on(38 - np.hypot(*np.meshgrid(np.arange(W) - 104, np.arange(H) - 203.5))) * 1.0)
    k = np.maximum(k, gem)
    k = k[:, :W // 2] * (drawn(LEAVES, W // 2, H, 1, 0.8) * (1 - drawn(CRUMBS, W // 2, H, 1, 0.5)))
    # what is left of the wheels behind the leaves
    big = pieces((k > 0.3) & (np.hypot(*np.meshgrid(np.arange(W // 2) - CX, np.arange(H) - CY)) > TEETH + 9))
    k = k * blur((big >= 420) * 1.0, 0.6)
    crown = drawn([CROWN], W, H, 1, 0.45)[:, :W // 2]
    k = np.maximum(k, crown)
    l = (0.35 * rr + 0.55 * rg + 0.1 * rb) / 255
    fine = l + 0.7 * (l - blur(l, 2.2))
    c = ramp(on((fine - 0.13) * 1.2), GOLD)
    c = c * (1 - gem[..., None]) + red[..., :3] * gem[..., None]
    a = up(np.dstack([c[:, :W // 2], np.clip(k, 0, 1) * 255]))
    return a[..., :3], a[..., 3] / 255


WELL_T = [(56, 272), (640, 272), (690, 378), (640, 484), (56, 484)]
WELL_B = [(56, 532), (642, 532), (752, 700), (736, 736), (56, 736)]


def wells(x, y):
    """how far inside the upper and the lower well: the upper one ends along the great ring"""
    top = np.maximum(box(x, y, 52, 270, 760, 486, 16), 356 - np.hypot(x - CX, y - CY - 0))
    low = round_poly(x, y, [(52, 530), (650, 530), (757, 704), (736, 740), (52, 740)], 12)
    return top, low


def base():
    half = W // 2
    x, y = grid(H, half)
    sh = Sheet(H * S, half * S)
    alpha = up(was("rl_base", RED)[:, :half, 3:].repeat(3, 2))[..., 0] / 255
    # the crown and the corner's leaves stand out over the edge
    colour, k = leaves(x, y)
    # its outline without the steps of the old cutting
    line = blur(np.pad(alpha, ((40, 0), (0, 0))), 3 * S)
    d = np.minimum(blur(edt(line > 0.5, 128), 1.2 * S)[40:] / S, 60)
    alpha = on((line[40:] - 0.5) * 14 + 0.5)
    # --- the body: violet enamel over an engraved sunburst round the stone
    q, turn = np.hypot(x - CX, y - CY), np.arctan2(y - CY, x - CX)
    ray = np.cos(turn * 180) * smooth(q, 300, 420)
    v = 0.4 - 0.1 * smooth(y, 300, 760) + 0.02 * ray + 0.05 * np.exp(-(((x - 8) / 9) ** 2)) - 0.12 * np.exp(-((q - 330) / 60) ** 2)
    sh.lay(ramp(v, ENAMEL), alpha)
    # --- the channel of the lamps along its upper edge
    channel = (x > 200) | (y < 180)
    c = on((40 - d) * S) * channel
    sh.lay(ramp(0.3 + 0.16 * smooth(d, 34, 10) - 0.18 * np.exp(-(((d - 10) / 4) ** 2)), ENAMEL), c * (alpha > 0.5))
    rail(sh, np.where(channel, d - 5.2, 99), 9.0, shade=0)
    rail(sh, np.where(channel, d - 38, 99), 8.0)
    # --- the frame round it all, its foot of brushed brass
    frame = box(x, y, 17, 214, W - 17, 752, 34)
    rail(sh, np.where(y > 226, frame, 99), 8.0)
    foot(sh, x, y)
    # --- the wells
    top, low = wells(x, y)
    for d1, y0, y1 in ((top, 270, 486), (low, 530, 740)):
        well(sh, d1, x, y, y0, y1)
    # rivets on the strip between the two and beside the leaves
    for bx, by, r in ((410, 250, 6.5), (438, 249, 6.5), (170, 508, 5), (330, 508, 5), (490, 508, 5), (626, 508, 6.5), (170, 250, 5)):
        bead(sh, x, y, bx, by, r)
    # --- the leaves, their shade first
    sh.shade(blur(np.roll(k, 5 * S, 0), 4 * S) * 0.8 * (sh.a > 0.5), INK)
    sh.shade(blur(k, 1.2 * S) * 0.9 * (sh.a > 0.5), (16, 5, 26))
    sh.lay(colour, k * on(np.hypot(x - CX, y - CY) - 300))
    # --- the bed of the great ring: a dark well, a gold lip round it
    bed(sh, x, y)
    scrolls(sh, x, y)
    for lx, ly in seated():
        lamp(sh, x, y, lx, ly, True)
        # its light on the enamel round it
        g = np.exp(-(((np.hypot(x - lx, y - ly) - 14) / 11) ** 2)) * (np.hypot(x - lx, y - ly) > 14) * (d < 33) * (d > 10)
        sh.light((120, 62, 20), g * 0.75)
    a = np.dstack([sh.rgb, sh.a[..., None] * 255])
    a = np.concatenate([a, a[:, ::-1]], 1)
    im = Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    keep(shrunk(im, W, H), "rl_base")


def well(sh, d, x, y, y0, y1):
    """`d`: under 0 inside. Night-blue enamel, deep under the upper edge, a soft gleam along the drum's middle; an engraved frame: a broad moulding, a dark groove, a thin line"""
    m = on(-d * S + 0.5)
    u = (y - y0) / (y1 - y0)
    v = 0.44 - 0.3 * np.abs(2 * u - 1.04) ** 2.4 + 0.1 * np.exp(-(((u - 0.36) / 0.16) ** 2))
    # rings of an engine turned over it, hardly seen
    v = v + 0.012 * np.cos(np.hypot(x - 270, (y - (y0 + y1) / 2) * 1.6) * 1.1)
    sh.lay(ramp(v, NIGHT), m)
    # The upper and the lower edge throw their shade on the drum along the whole well, as far as the thin gold line; the lower edge throws a little light back
    far = np.maximum(0, y - y0 - 18), np.maximum(0, y1 - 18 - y)
    for q, a, wide in ((far[0], 0.72, 46), (far[1], 0.6, 38)):
        sh.shade(on(1 - q / wide) ** 1.5 * a * m, (1, 1, 14))
    sh.shade(on(blur(1 - m, 5 * S) * 1.6) * m * 0.7, (1, 1, 12))
    sh.light((70, 84, 220), np.exp(-(((d + 15) / 3.2) ** 2)) * smooth(u, 0.6, 0.95) * 0.3 * m)
    rail(sh, d - 1.5, 11.0, drop=4)
    rail(sh, d + 10.5, 3.0, shade=0.5, drop=2, dim=0.86)


def foot(sh, x, y):
    """the underside: a round moulding of brushed brass, a milled edge over it, screws"""
    m = on((y - 756) * S)
    n = grain(H * S, W // 2 * S, 0, 90) * 0.045 + grain(H * S, W // 2 * S, 0, 12, 7) * 0.02
    t = np.clip((y - 763) / 34, 0, 1)
    v = np.interp(t, [0, 0.08, 0.2, 0.34, 0.5, 0.72, 0.9, 1], [0.3, 0.52, 0.8, 0.7, 0.5, 0.34, 0.24, 0.16]) + n
    v = v + 0.07 * np.exp(-(((x - 300) / 130) ** 2)) - 0.07 * np.exp(-(((x - 60) / 90) ** 2)) + 0.06 * np.exp(-(((x - 790) / 110) ** 2))
    sh.lay(ramp(on(v), [(0, "#1a0a14"), (0.2, "#472408"), (0.42, "#8c5a14"), (0.6, "#c08a2c"), (0.78, "#ecc468"), (0.92, "#fff0bc"), (1, "#ffffff")]), m)
    sh.shade(on((764.5 - y) * S) * m, (22, 7, 20))
    # the milled edge: a string of beads
    b = (np.floor(x / 9.4) + 0.5) * 9.4
    e = np.hypot(x - b, y - 760.4)
    sh.lay(ramp(on(mirror(np.sqrt(np.clip(4.6**2 - e * e, 0, None)) * S * 0.9)), GOLD), on((4.1 - e) * S + 0.5))
    sh.shade(smooth(y, 788, 797) * 0.5, (12, 4, 20))
    for bx in range(118, 820, 176):
        screw(sh, x, y, bx, 780, 7.2, bx * 0.7)


def screw(sh, x, y, cx, cy, r, turn):
    bead(sh, x, y, cx, cy, r, shade=0.9)
    u, q = (x - cx) * np.sin(turn) - (y - cy) * np.cos(turn), np.hypot(x - cx, y - cy)
    sh.shade(on((1.2 - np.abs(u)) * S) * on((r - 1 - q) * S) * 0.85, (26, 8, 14))
    sh.light((160, 110, 50), on((0.7 - np.abs(u - 1.8)) * S) * on((r - 1.6 - q) * S) * 0.6)


def bed(sh, x, y):
    q = np.hypot(x - CX, y - CY)
    sh.shade(blur(on((TEETH + 16 - np.hypot(x - CX, y - CY - 5)) * S), 5 * S) * 0.75 * (sh.a > 0.5), INK)
    sh.lay(ramp(0.12 + 0.12 * smooth(y, CY, CY + 320), ENAMEL), on((TEETH + 11 - q) * S + 0.5))
    rail(sh, q - TEETH - 7.5, 8.5, shade=0)
    # deep in it: the shade of its upper lip, small spokes of light from below
    m = on((TEETH + 3 - q) * S)
    sh.shade(on(blur(np.roll(1 - m, 10 * S, 0), 8 * S) * 1.4) * m * 0.9, (2, 1, 12))


def save(sheet, name, w, h):
    keep(sheet.image(w, h), name)


def cast(m, s, down=3.0, soft=2.5, k=0.6):
    """the shade a thing throws on what is under it: laid first"""
    return blur(np.roll(m, round(down * s), 0), soft * s) * k


# ---- round the stone ----
RING = 628


def ring():
    """the clockwork ring: thirty teeth. It turns, so its own light is the same from every side; the light of the room lies on it from the bezel's picture"""
    s = 3
    x, y = grid(RING, RING, s)
    x, y = x - RING / 2, y - RING / 2
    q, t = np.hypot(x, y), np.arctan2(y, x) * 30 / (2 * np.pi)
    side = np.abs(t - np.floor(t) - 0.5) * 2 * np.pi / 30 * q  # how far from the middle of the gap or the tooth, units
    tooth = np.minimum(TEETH - q, 17.5 - 0.2 * (q - ROOT) - side)
    gear = (np.maximum(ROOT - q, tooth) > 0) & (q > 240)
    d = np.minimum(blur(edt(gear, 60), 0.8) / s, 20)
    face = smooth(d, 0, 5.5)
    h = face * 5.5
    gy, gx = np.gradient(h * s)
    out, run = (gx * x + gy * y) / np.maximum(q, 1), np.abs(gy * x - gx * y) / np.maximum(q, 1)
    # its edges: bright to the outside, less at the flanks, dark towards the stone
    v = 0.5 - 0.36 * out - 0.24 * run + 0.05 * grain(RING * s, RING * s, 0, 0, 3) * 0.3
    # each tooth is a little round, brighter towards its tip
    v = v + 0.16 * smooth(q, ROOT - 2, TEETH) * (1 - (side / 13) ** 2 * 0.8) * (q > ROOT - 4) * face
    v = v + 0.05 * np.cos(q * 4.4) * face  # turned on a lathe
    v = v - 0.5 * np.exp(-(((q - 276.5) / 1.3) ** 2)) + 0.26 * np.exp(-(((q - 274) / 1.1) ** 2))
    sh = Sheet(RING * s, RING * s)
    m = on(blur(gear * 1.0, 0.7) * 1.5 - 0.25)
    sh.lay(INK, on(cast(m, s, 0, 2.4, 1.5)))
    sh.lay(ramp(on(v), GOLD) * np.array([1.0, 0.95, 0.88], np.float32), m)
    # a dot under every tooth
    a = (np.round(t - 0.5) + 0.5) * 2 * np.pi / 30
    dot = np.hypot(x - 288 * np.cos(a), y - 288 * np.sin(a))
    sh.shade(on((4.6 - dot) * s) * 0.85, (28, 9, 16))
    sh.light((190, 130, 60), np.exp(-(((dot - 5) / 0.9) ** 2)) * 0.5)
    save(sh, "rl_ring", RING, RING)


STONES, PRONGS = 20, 10
SET = 247.5  # where the small stones stand in the bezel


def bezel():
    """the setting: an engraved band with twenty small stones that count the spins of a row, a milled edge, the claws; its shade on the ruby and on the ring that turns under it"""
    s = 3
    x, y = grid(RING, RING, s)
    x, y = x - RING / 2, y - RING / 2
    q, t = np.hypot(x, y), np.arctan2(y, x)
    lo, hi = BEZEL
    sh = Sheet(RING * s, RING * s)
    up_left = -(0.35 * x + y) / np.maximum(q, 1)
    # the room's light on the turning ring: bright over it, dark under it
    gear = on((TEETH + 1 - q) * s) * on((q - hi) * s)
    sh.lay(INK, gear * smooth(-up_left, 0.0, 1.0) * 0.5)
    sh.lay((255, 226, 160), gear * smooth(up_left, 0.55, 1.05) * 0.2 * (1 - sh.a))
    sh.lay(INK, on((hi + 24 - q) * s) * on((q - hi) * s) * np.exp(-np.maximum(0, q - hi) / 7) * (0.62 - 0.2 * up_left))
    # its shade on the stone, deeper under the upper edge
    sh.lay((20, 0, 12), on((lo - q) * s + 0.5) * np.exp(-np.maximum(0, lo - q) / np.where(up_left > 0, 6 + 9 * up_left, 6)) * 0.85)
    band = on((hi - q) * s + 0.5) * on((q - lo) * s + 0.5)
    # the band: an inner lip that falls to the stone, a hollow, a broad round, the milled edge
    h = np.interp(q, [lo, lo + 3, lo + 7, lo + 10, lo + 13, 247, hi - 12, hi - 10, hi - 9, hi], [-6, 3, 6, 5, 6.5, 9, 6.5, 3, 2, 0]).astype(np.float32)
    # engraved: a wave of small strokes on both sides of the stones
    cut = np.cos(t * 160 + np.sign(q - 247) * 1.2 + (q - 247) * 0.42)
    h = h + 0.55 * cut * smooth(np.abs(q - 247), 1, 5) * on((q - lo - 12) / 2) * on((hi - 13 - q) / 2)
    n = 176
    b = np.floor(t * n / (2 * np.pi)) + 0.5
    e = np.hypot(x - (hi - 5) * np.cos(b * 2 * np.pi / n), y - (hi - 5) * np.sin(b * 2 * np.pi / n))
    h = np.maximum(h, 1.5 + np.sqrt(np.clip(4.7**2 - e * e, 0, None)) * 1.3 * (q > hi - 11))
    v = mirror(blur(h, 0.5 * s) * s * 0.75)
    sh.lay(ramp(on(v * 0.98 + 0.02), GOLD), band)
    for at in (lo + 11.5, hi - 11.5):
        sh.shade(np.exp(-(((q - at) / 1.2) ** 2)) * band * 0.75, (30, 9, 18))
    for i in range(STONES):
        a = i * 2 * np.pi / STONES - np.pi / 2
        small(sh, x, y, SET * np.cos(a), SET * np.sin(a), 10.2, AMETHYST, s, 0.2)
    for i in range(PRONGS):
        claw(sh, x, y, (i + 0.5) * 2 * np.pi / PRONGS - np.pi / 2, lo, s)
    save(sh, "rl_bezel", RING, RING)


def small(sh, x, y, cx, cy, r, stops, s, v0):
    """a small round stone in a collar"""
    q = np.hypot(x - cx, y - cy)
    sh.shade(on((r + 3.4 - q) * s) * 0.8, (26, 8, 18))
    sh.lay(ramp(on(mirror(dome(1.9 - np.abs(q - r - 0.6), 1.9) * s)), GOLD), on((r + 2.5 - q) * s + 0.5))
    u = np.clip(q / r, 0, 1)
    turn = np.arctan2(y - cy, x - cx)
    k = np.floor(turn * 8 / (2 * np.pi)) + 0.5
    face = np.cos(k * 2 * np.pi / 8 - np.arctan2(-0.9, -0.4))
    v = np.where(u < 0.5, v0 + 0.1 + 0.16 * smooth((y - cy) / r, -0.4, 0.5), v0 + 0.02 + 0.2 * np.maximum(0, face) + 0.12 * np.maximum(0, -face)) - 0.12 * smooth(u, 0.85, 1)
    sh.lay(ramp(on(v), stops), on((r - 0.8 - q) * s + 0.5))
    sh.light((235, 225, 255), np.exp(-(((x - cx + r * 0.32) / (r * 0.2)) ** 2 + ((y - cy + r * 0.42) / (r * 0.15)) ** 2)) * (0.55 + v0))


def claw(sh, x, y, a, lo, s):
    """a claw of the setting laid over the stone's edge"""
    u, v = x * np.cos(a) + y * np.sin(a), -x * np.sin(a) + y * np.cos(a)
    d = 7.2 - np.hypot(np.maximum(0, np.abs(u - lo - 1) - 8), v)
    sh.lay((14, 0, 10), cast(on(d * s), s, 3, 2, 0.75) * (np.hypot(x, y) < lo + 14))
    sh.shade(on((d + 1.1) * s) * 0.8, (26, 8, 18))
    sh.lay(ramp(on(mirror(dome(d, 7.2) * s * 0.95) + 0.03), GOLD), on(d * s + 0.5))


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


def even(m, s, most, soft=1.2):
    """a true distance inside a shape put together of several, its corners a little round"""
    k = blur((m > 0) * 1.0, soft * s) > 0.5
    return blur(edt(k, int(most * s) + 2) - blur(edt(~k, 24), 0), 0.5) / s


def arrow():
    s, w = 4, 290
    x, y = grid(w, w, s)
    d = even(spin_arrow(x - w / 2, y - w / 2, 90, 21, 56), s, 26, 1.8)
    sh = Sheet(w * s, w * s)
    polished(sh, d, s, edge=7.5, deep=7, down=9, soft=6)
    save(sh, "rl_arrow", w, w)
    # the same small, before the number of spins a press starts
    w = 92
    x, y = grid(w, w, 8)
    d = even(spin_arrow(x - w / 2, y - w / 2, 26, 7.2, 18.5), 8, 9, 0.6)
    sh = Sheet(w * 8, w * 8)
    polished(sh, d, 8, stops=GOLD_LIT, edge=3.4, ink=INK, rim=2.6, shade=INK, down=2.4, soft=2)
    save(sh, "rl_i_spin", w, w)


GOLD_LIT = [(0, "#4a200c"), (0.2, "#9a5a14"), (0.42, "#e0a02e"), (0.62, "#ffd566"), (0.82, "#fff0b8"), (1, "#ffffff")]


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


def pip():
    """a small stone of the bezel that burns; a lamp of the console that is out"""
    s, w = 8, 40
    x, y = grid(w, w, s)
    sh = Sheet(w * s, w * s)
    q = np.hypot(x - w / 2, y - w / 2)
    sh.lay((255, 150, 40), np.exp(-((q / 13) ** 2)) * 0.8)
    r = 10.2
    sh.lay(ramp(on(mirror(dome(1.9 - np.abs(q - r - 0.6), 1.9) * s) + 0.15), GOLD), on((r + 2.5 - q) * s + 0.5))
    sh.lay(ramp(1 - np.clip(q / r, 0, 1), [(0, "#ff7a1c"), (0.25, "#ffb63a"), (0.5, "#ffe48c"), (0.75, "#ffffff"), (1, "#ffffff")]), on((r - 0.6 - q) * s + 0.5))
    save(sh, "rl_pip", w, w)
    w = 40
    sh = Sheet(w * s, w * s)
    lamp(sh, x, y, w / 2, w / 2, False, s)
    # only the lamp itself: its cup is the console's
    sh.a = sh.a * on((17.4 - q) * s)
    save(sh, "rl_lamp_off", w, w)
    # the same on the dial of the winding, in the sheet of its works
    save(sh, "rl_wd_dim", w, w)


def plate():
    """the brass scroll under the stone, a ruby in it: it holds the two sides of the console together, the ring runs behind it"""
    s = 2
    w, h = 356, 124
    x, y = np.meshgrid(np.arange(W // 2), np.arange(H))
    colour, k = leaves(None, None)
    # the right half of the corner's leaves, twice
    x0, x1, y0, y1 = 104 * S, 236 * S, 160 * S, 246 * S
    part = np.dstack([colour[y0:y1, x0:x1], k[y0:y1, x0:x1] * 255])
    im = Image.fromarray(np.uint8(np.clip(part, 0, 255))).convert("RGBa").resize((round((x1 - x0) / S * 1.3 * s), round((y1 - y0) / S * 1.3 * s)), Image.LANCZOS).convert("RGBA")
    a = np.asarray(im).astype(np.float32)
    a = np.concatenate([a[:, ::-1], a], 1)
    sh = Sheet(h * s, w * s)
    top, left = 2 * s, (w * s - a.shape[1]) // 2
    m = np.zeros((h * s, w * s), np.float32)
    c = np.zeros((h * s, w * s, 3), np.float32)
    n = min(a.shape[0], h * s - top)
    m[top:top + n, left:left + a.shape[1]], c[top:top + n, left:left + a.shape[1]] = a[:n, :, 3] / 255, a[:n, :, :3]
    x, y = grid(h, w, s)
    q = np.hypot(x - w / 2, y - 57)
    m = m * (q > 44)
    body = np.maximum(m, on((48 - q) * s))
    sh.lay(INK, np.clip(cast(body, s, 5, 5, 1.1) + cast(body, s, 1, 1.4, 0.9), 0, 0.95))
    sh.lay(c, m)
    # the stone's own bezel, milled
    t = np.arctan2(y - 57, x - w / 2)
    sh.shade(on((48.5 - q) * s) * 0.9, (26, 8, 18))
    hh = np.interp(q, [31, 34, 38, 41, 47], [-3, 3, 5.5, 5, 0]).astype(np.float32) + 0.5 * np.cos(t * 44) * smooth(q, 38, 41)
    sh.lay(ramp(on(mirror(hh * s * 0.9)), GOLD), on((47 - q) * s + 0.5))
    gem = Image.open(HOME / "rl_gem.png").resize((round(68 * s), round(68 * s)), Image.LANCZOS)
    g = np.asarray(gem).astype(np.float32)
    px, py = round((w / 2 - 34) * s), round((57 - 34) * s)
    big, ka = np.zeros((h * s, w * s, 3), np.float32), np.zeros((h * s, w * s), np.float32)
    big[py:py + g.shape[0], px:px + g.shape[1]], ka[py:py + g.shape[0], px:px + g.shape[1]] = g[..., :3], g[..., 3] / 255
    sh.lay(np.clip(big * 1.12 + 6, 0, 255), ka)
    sh.shade(on((33.5 - q) * s) * np.exp(-np.maximum(0, 33.5 - q) / 4) * 0.7, (24, 0, 12))
    save(sh, "rl_plate", w, h)


# ---- the buttons ----
def socket(sh, d, s, rim):
    """the rim of a key and the dark well in it. `d`: units inside"""
    sh.lay(INK, cast(on((d + 2) * s), s, 4.5, 4, 0.9))
    sh.lay((20, 6, 24), on((d + 2.2) * s + 0.5))
    hole = on((d - rim + 1) * s + 0.5)
    sh.lay((7, 3, 30), hole)
    # the light catches the well's lower wall
    gy, _ = np.gradient(blur(d, 1.2))
    sh.light((70, 60, 190), hole * np.exp(-np.maximum(0, d - rim) / 3) * np.clip(-gy * s, 0, 1) * 0.6)
    h = np.where(d < rim / 2, dome(d, rim / 2), dome(rim - d, rim / 2)) * s
    sh.lay(ramp(on(mirror(h)), GOLD), on(d * s + 0.5) * (1 - hole))
    sh.shade(on(1 - np.abs(d - rim) * 1.1) * 0.75, (24, 8, 18))


def cut_stone(sh, d, nx, ny, s, stops, x, y, tall, step=15.0, bevel=3.0):
    """a key cut out of a stone: one broad facet all round, a clean table with a pool of light in it. `d`: units inside, `nx`, `ny`: which way its nearest side looks"""
    m = on(d * s + 0.5)
    u, w = y / tall + 0.5, x / tall
    side = -(0.35 * nx + 0.94 * ny)  # 1: it looks up into the light
    up_, down = np.maximum(0, side), np.maximum(0, -side)
    # the table: deep at its top, lit from below as a stone is, the light gathers in its middle
    table = 0.3 + 0.24 * smooth(u, 0.16, 0.98) + 0.13 * np.exp(-((w / 0.62) ** 2 + ((u - 0.66) / 0.34) ** 2))
    facet = 0.4 + 0.42 * up_ - 0.22 * down + 0.08 * np.abs(nx) * (nx < 0)
    v = facet + (table - facet) * on((d - step) * s + 0.5)
    # its outer edge turns away
    v = v - 0.3 * np.exp(-np.maximum(0, d) / 1.7)
    c = ramp(on(v), stops)
    glass = np.array([215, 228, 255], np.float32)
    # one hard bevel where the facet meets the table: a line of light over it, a dark one under it
    c = c + (np.exp(-(((d - step) / (bevel * 0.42)) ** 2)) * (0.16 + 0.5 * up_ + 0.3 * down))[..., None] * glass
    c = c * (1 - np.exp(-(((d - step - bevel) / (bevel * 0.7)) ** 2)) * (0.1 + 0.3 * up_))[..., None]
    # the room lies on its upper half: a soft light with a round lower edge
    sky = smooth(d, step + bevel, step + bevel + 5) * on((0.47 + 0.1 * w * w * (tall < 150) - u) * tall * 0.35 + 0.5) * smooth(u, 0.62, 0.06)
    c = c + (sky * 0.3)[..., None] * glass
    sh.lay(np.clip(c, 0, 255), m)


def sides(d):
    gy, gx = np.gradient(blur(d, 1.5))
    n = np.maximum(np.hypot(gx, gy), 1e-4)
    return -gx / n, -gy / n


# a button: its corners round its middle, as it stands in its well
FAST = [(-86, -80), (179, -80), (179, 80), (-184, 80)]
AUTO = [(-135, -80), (135, -80), (135, 80), (-135, 80)]


def round_rim(r=69.0, pad=9):
    s, w = 5, round(2 * (r + pad))
    x, y = grid(w, w, s)
    sh = Sheet(w * s, w * s)
    socket(sh, r - np.hypot(x - w / 2, y - w / 2 + 1), s, 11)
    save(sh, "rl_rim_round", w, w)


def side_rim(name, points, w, h):
    s = 4
    x, y = grid(h, w, s)
    sh = Sheet(h * s, w * s)
    socket(sh, -round_poly(x - w / 2, y - h / 2 + 2, points, 15), s, 12)
    save(sh, name, w, h)


def round_button(name, stops, r=56.0, pad=6):
    s, w = 5, round(2 * (r + pad))
    x, y = grid(w, w, s)
    x, y = x - w / 2, y - w / 2
    q, t = np.hypot(x, y), np.arctan2(y, x)
    sh = Sheet(w * s, w * s)
    # sixteen facets round the table
    n = 16
    a = (np.floor(t * n / (2 * np.pi)) + 0.5) * 2 * np.pi / n
    cut_stone(sh, r - q, np.cos(a), np.sin(a), s, stops, x, y, 2 * r, step=13, bevel=2.4)
    edge = np.abs(t * n / (2 * np.pi) - np.round(t * n / (2 * np.pi))) * 2 * np.pi / n * q
    sh.light((190, 200, 220), np.exp(-((edge / 0.8) ** 2)) * on((r - q - 1) * 2) * on((13 - r + q) * 2) * 0.3)
    save(sh, name, w, w)


def side_button(name, points, w, h):
    s = 4
    x, y = grid(h, w, s)
    x, y = x - w / 2, y - h / 2
    d = -round_poly(x, y, points, 15) - 13
    nx, ny = sides(d)
    sh = Sheet(h * s, w * s)
    cut_stone(sh, d, nx, ny, s, SAPPHIRE, x, y, 134, step=13)
    save(sh, name, w, h)


def pill_shape(x, y, x0, y0, x1, y1, r):
    return -box(x, y, x0, y0, x1, y1, r)


def signs():
    s, w = 8, 84
    x, y = grid(w, w, s)
    c = w / 2
    for name, m in (("rl_i_plus", np.maximum(pill_shape(x, y, c - 31, c - 10, c + 31, c + 10, 5), pill_shape(x, y, c - 10, c - 31, c + 10, c + 31, 5))), ("rl_i_minus", pill_shape(x, y, c - 31, c - 10, c + 31, c + 10, 5))):
        sh = Sheet(w * s, w * s)
        polished(sh, even(m, s, 11, 0.8), s, edge=5, ink=INK, rim=3, shade=INK, down=3.5, soft=2.5)
        save(sh, name, w, w)
    s, w, h = 6, 104, 136
    x, y = grid(h, w, s)
    x, y = x - w / 2, y - h / 2
    bolt = -round_poly(x, y, [(13, -56), (-37, 9), (-8, 9), (-18, 56), (37, -13), (6, -13), (22, -56)], 0.5)
    sh = Sheet(h * s, w * s)
    polished(sh, even(bolt, s, 16, 1.4), s, stops=GOLD_LIT, edge=8, ink=INK, rim=3.4, shade=INK, down=4, soft=3)
    save(sh, "rl_i_fast", w, h)
    w = 132
    x, y = grid(w, w, s)
    x, y = (x - w / 2) / 0.88, (y - w / 2) / 0.88  # clear of the rim and of the lamp in it
    q, t = np.hypot(x, y), np.degrees(np.arctan2(y, x))
    m = np.full(x.shape, -99.0, np.float32)
    for k in (0, 180):
        a = (t - k + 720) % 360  # clockwise from 188 to 312, a head at its end
        m = np.maximum(m, np.where((a > 186) & (a < 316), 7.5 - np.abs(q - 45), -99))
        u, v = np.radians(k + 306), np.radians(k + 350)
        m = np.maximum(m, -poly(x, y, [(63 * np.cos(u), 63 * np.sin(u)), (46 * np.cos(v), 46 * np.sin(v)), (27 * np.cos(u), 27 * np.sin(u))]))
    sh = Sheet(w * s, w * s)
    polished(sh, even(m, s, 12, 1.0), s, stops=GOLD_LIT, edge=5, ink=INK, rim=3.2, shade=INK, down=3.5, soft=2.5)
    save(sh, "rl_i_auto", w, w)
    w = 60
    x, y = grid(w, w, s)
    sh = Sheet(w * s, w * s)
    polished(sh, even(-poly(x, y, [(19, 13), (47, 30), (19, 47)]), s, 12, 2), s, stops=GOLD_LIT, edge=5, ink=INK, rim=3.2, shade=INK, down=3, soft=2.5)
    save(sh, "rl_i_play", w, w)


def buttons():
    round_rim()
    side_rim("rl_rim_fast", FAST, 382, 188)
    side_rim("rl_rim_auto", AUTO, 294, 188)
    round_button("rl_btn_plus", EMERALD)
    round_button("rl_btn_minus", AMETHYST)
    side_button("rl_btn_fast", FAST, 382, 160)
    side_button("rl_btn_auto", AUTO, 294, 160)
    signs()


# ---- the numbers ----
CELL, TALL, CAP, NARROW = 84, 130, 86, 0.72


def digits():
    """the console's digits and «×»: the game's own face, drawn narrower, cut like the edge of a coin: a dark line, a gold side, a light face"""
    s = 5
    font = ImageFont.truetype(str(FONTS / "unbounded-latin-wght-normal.woff2"), 400)
    font.set_variation_by_axes([780])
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
    d = even(m - 0.5, s, 14, 0.35)
    yy = (np.arange(TALL * s, dtype=np.float32)[:, None] / s - (TALL - CAP) / 2) / CAP
    sh.lay(INK, cast(on((d + 3.4) * s), s, 4, 3, 0.85))
    sh.lay((10, 3, 32), on((d + 3.6) * s + 0.5))
    # its side: deep gold, lit on its upper left
    h = np.clip(d + 1.0, 0, 5.2) / 5.2
    nx, ny, _ = normals(blur(h * 5 * s, 0.5 * s))
    v = 0.4 - 0.62 * ny - 0.26 * nx
    sh.lay(ramp(on(v), [(0, "#5a2408"), (0.25, "#9c5210"), (0.45, "#d8901e"), (0.65, "#ffc94e"), (0.85, "#fff0b4"), (1, "#ffffff")]), on((d + 1.0) * s + 0.5))
    # its face: light above, a clean dark step in its middle, warm below
    c = ramp(np.broadcast_to(yy, d.shape), [(0, "#fffbe0"), (0.2, "#ffeeb0"), (0.47, "#ffd766"), (0.53, "#f2ae2c"), (0.75, "#ffc23e"), (1, "#ffe48a")])
    sh.lay(c, on((d - 4.0) * s + 0.5))
    save(sh, "rl_dl", CELL * len(text), TALL)
    print("digits' widths:", wide)


def ticket():
    """the ticket of the main screen, clear all round"""
    a = Image.open(ART / "ic_ticket.png").convert("RGBA")
    a = a.crop(a.getchannel("A").point(lambda v: 255 * (v > 60)).getbbox())
    w, h = 132, 116
    k = min((w - 12) / a.width, (h - 12) / a.height)
    t = a.convert("RGBa").resize((round(a.width * k * 4), round(a.height * k * 4)), Image.LANCZOS).convert("RGBA")
    x, y = (w * 4 - t.width) // 2, (h * 4 - t.height) // 2 - 6
    m = np.zeros((h * 4, w * 4), np.float32)
    m[y:y + t.height, x:x + t.width] = np.asarray(t)[..., 3] / 255
    sh = Sheet(h * 4, w * 4)
    sh.lay(INK, cast(on(blur(m, 5) * 4), 4, 2.5, 2.5, 0.8))
    sh.lay((10, 3, 32), on(blur(m, 5) * 5 - 0.6))
    im = sh.image()
    im.alpha_composite(t, (x, y))
    keep(shrunk(im, w, h), "rl_ticket")


PARTS = {"base": base, "ring": ring, "bezel": bezel, "arrow": arrow, "stop": stop, "pip": pip, "plate": plate, "buttons": buttons, "digits": digits, "ticket": ticket}

if __name__ == "__main__":
    for name in sys.argv[1:] or PARTS:
        PARTS[name]()
        print(name, flush=True)
