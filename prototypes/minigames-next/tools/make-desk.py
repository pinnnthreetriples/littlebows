# The console of the reels: python3 tools/make-desk.py [part ...]   (numpy, Pillow; the shapes and the light: relief.py, the stone: make-ruby.py)
# Calm violet enamel in rails of the app's gold, seats for the plates, a brass foot, a jewelled bezel, a clockwork ring. What is pressed and what is read is the main app's own:
# its capsule (button2) cut to the plates, its round buttons (cx_base, rd_green), its cross, bolt, star and ticket, its digits. It writes art/home/. The leaves and scrolls are the painted ones of the first console (RED): what is gold in the home's console says where they are.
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
# the ground: calm, deep at its foot
GROUND = [(0, "#0b0430"), (0.22, "#170b50"), (0.42, "#201268"), (0.62, "#3a2296"), (0.8, "#5838c4"), (0.92, "#9a84f8"), (1, "#e6dfff")]
# the plates, units: the stars' and the tickets' (from the left), the row of spins, «fast» and «auto»; how high each row is, its middle
PLATE, ROW, KEY = (44, 606), (44, 665), ((1334, 1624), (1666, 1956))
HIGH_T, HIGH_B, MID_T, MID_B = 195, 195, 404, 641
DEEP, RAIL = 33, 61  # the middle of the lamps' channel under the console's edge, its lower rail
ENAMEL = [(0, "#070322"), (0.18, "#160852"), (0.4, "#2f168e"), (0.6, "#4a28bd"), (0.78, "#7350e6"), (0.92, "#ab97ff"), (1, "#e9e3ff")]
AMETHYST = [(0, "#0a0328"), (0.2, "#260d72"), (0.42, "#4a22b4"), (0.62, "#6f42e0"), (0.8, "#a585ff"), (0.93, "#dccfff"), (1, "#ffffff")]
INK, UMBER = (8, 3, 30), (52, 10, 4)
# the signs on the ruby in the gold of the app's letters
SIDE = [(0, "#4a1600"), (0.3, "#8c3c00"), (0.6, "#cc7000"), (0.85, "#fbb21a"), (1, "#ffe98c")]
FACE = [(0, "#fffdf0"), (0.16, "#fff4b4"), (0.42, "#ffe04d"), (0.5, "#ffd033"), (0.54, "#f7980e"), (0.7, "#ffb81c"), (0.9, "#ffdc56"), (1, "#fff2ae")]
CUT = [(0, "#7a2c00"), (0.2, "#b05400"), (0.42, "#ee9608"), (0.6, "#ffcf3a"), (0.8, "#fff0a0"), (1, "#ffffff")]
LAMPS = [(278, 226), (362, 218), (447, 206), (532, 189), (613, 160), (692, 117), (776, 76), (872, 54)]


def keep(im, name):
    """beside its twin of the honey look, or alone where there is none"""
    im.save((HOME if (ART / f"{name}.png").exists() and name not in NEW else ART) / f"{name}.png", optimize=True)


NEW = ("rl_bezel", "rl_stop", "rl_stop_in", "rl_pip", "rl_lamp_off", "rl_wd_dim", "rl_i_play", "rl_cap_l", "rl_cap_b", "rl_cap_s", "rl_cap_on")  # they have no twin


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


CUP, GLASS = 25.5, 20.5


def lamp(sheet, x, y, cx, cy, lit, s=S, cup=CUP, glass=GLASS):
    """a lamp in its gold cup"""
    q = np.hypot(x - cx, y - cy)
    ring = (cup + glass) / 2
    sheet.shade(blur(on((cup + 1.4 - np.hypot(x - cx, y - cy - 2)) * s), 1.2 * s) * 0.8, INK)
    sheet.lay(ramp(on(mirror(dome((cup - glass) / 2 - np.abs(q - ring), (cup - glass) / 2) * s)), GOLD), on((cup - q) * s + 0.5))
    u = np.clip(q / glass, 0, 1)
    if lit:
        c = ramp(1 - u, [(0, "#d85c04"), (0.1, "#ff9414"), (0.27, "#ffbe36"), (0.5, "#ffe27c"), (0.72, "#fff6d0"), (0.9, "#ffffff"), (1, "#ffffff")])
    else:
        z = np.sqrt(np.clip(1 - u * u, 0, 1))
        c = ramp(on(0.12 + 0.2 * (1 - z) + 0.34 * smooth((y - cy) / glass, 0.1, 1) * u), AMETHYST)
        c = c + (np.exp(-(((x - cx + glass * 0.32) / (glass * 0.29)) ** 2 + ((y - cy + glass * 0.43) / (glass * 0.19)) ** 2)) * 210)[..., None] * np.array([0.92, 0.86, 1.0], np.float32)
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
            e = DEEP - d[i, j]
            n = np.hypot(gx[i, j], gy[i, j])
            x, y = x + e * gx[i, j] / n * 0.6, y + e * gy[i, j] / n * 0.6
        out.append((round(float(x), 1), round(float(y), 1)))
    return out


# ---- the leaves ----
LEAVES = [
    [(4, 196), (40, 178), (66, 150), (146, 150), (172, 166), (200, 176), (236, 196), (236, 236), (200, 243), (120, 246), (56, 240), (4, 240)],
    [(462, 233), (512, 214), (560, 196), (596, 184), (640, 148), (722, 126), (744, 128), (792, 146), (796, 166), (762, 182), (752, 246), (722, 300), (700, 318), (664, 302), (674, 262), (640, 262), (616, 250), (560, 250), (510, 254), (466, 258)],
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
    r, a0, a1, q0 = 336, 46, 57, 24
    out = [(CX - r * np.cos(np.radians(a)), CY + r * np.sin(np.radians(a)), k) for a, k in ((44.2, 3.0), (42.6, 2.2))]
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
    here = (x > 700) & (x < 850) & (y > 600) & (y < 750)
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


def plates(right):
    """the plates of a half: x0, y0, x1, y1; those of the right one as in a mirror"""
    return [(a, MID_T - HIGH_T / 2, b, MID_T + HIGH_T / 2) for a, b in (PLATE,)] + [(a, MID_B - HIGH_B / 2, b, MID_B + HIGH_B / 2) for a, b in ([(W - q, W - p) for p, q in KEY] if right else (ROW,))]


def base():
    a = np.concatenate([half_base(False), half_base(True)[:, ::-1]], 1)
    im = Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    keep(shrunk(im, W, H), "rl_base")


def half_base(right):
    half = W // 2
    x, y = grid(H, half)
    sh = Sheet(H * S, half * S)
    alpha = up(was("rl_base", RED)[:, :half, 3:].repeat(3, 2))[..., 0] / 255
    # the crown and the corner's leaves stand out over the edge
    colour, k = leaves(x, y)
    # its outline without the steps of the old cutting
    line = blur(np.pad(alpha, ((40, 0), (0, 0))), 3 * S)
    d = np.minimum(blur(edt(line > 0.5, 160), 1.2 * S)[40:] / S, 78)
    alpha = on((line[40:] - 0.5) * 14 + 0.5)
    # --- the body: a calm violet enamel, light round the stone, deep in the corners and at the foot
    q, turn = np.hypot(x - CX, y - CY), np.arctan2(y - CY, x - CX)
    v = 0.62 - 0.23 * smooth(y, 240, 740) + 0.1 * np.exp(-(((q - 330) / 150) ** 2)) * smooth(y, 760, 420) - 0.12 * smooth(q, 620, 1040)
    # broad rays go out from the stone, hardly seen: an engraved ground under the glaze
    v = v + 0.022 * np.cos(turn * 72) * smooth(q, 330, 470) * smooth(q, 1000, 620)
    sh.lay(ramp(v, GROUND), alpha)
    # --- the channel of the lamps along its upper edge: a hollow, dark under its upper rail
    channel = (x > 200) | (y < 180)
    low = 36 + (RAIL - 36) * smooth(x, 204, 300)  # it comes out from under the corner's leaves
    c = on((low - d) * S) * channel
    sh.lay(ramp(0.36 + 0.26 * smooth(d, 14, low - 6) - 0.16 * np.exp(-(((d - 10) / 5) ** 2)), GROUND), c * (alpha > 0.5))
    rail(sh, np.where(channel, d - 6.6, 99), 11.0, shade=0)
    rail(sh, np.where(channel, (d - low) * np.minimum(1, 0.7 + smooth(x, 204, 320)), 99), 9.0)
    # --- the frame round it all, its foot of brushed brass
    frame = box(x, y, 17, 214, W - 17, 752, 34)
    rail(sh, np.where(y > 226, frame, 99), 9.0)
    foot(sh, x, y)
    # --- the seats of the plates: each stands in a hollow of its own shape, a lip of light under it
    for x0, y0, x1, y1 in plates(right):
        seat(sh, box(x, y, x0, y0, x1, y1, (y1 - y0) / 2), box(x, y, x0, y0 + 9, x1, y1 + 9, (y1 - y0) / 2))
    # --- the leaves, their shade first
    sh.shade(blur(np.roll(k, 5 * S, 0), 4 * S) * 0.8 * (sh.a > 0.5), INK)
    sh.shade(blur(k, 1.2 * S) * 0.9 * (sh.a > 0.5), (16, 5, 26))
    sh.lay(colour, k * on(np.hypot(x - CX, y - CY) - 300))
    # --- the bed of the great ring: a dark well, a gold lip round it
    bed(sh, x, y)
    scrolls(sh, x, y)
    # the lower rail of the channel ends in a ball under the corner's leaves
    bead(sh, x, y, 208, 231, 9.5)
    for lx, ly in seated():
        # its light on the enamel and the rails round it
        r = np.hypot(x - lx, y - ly)
        sh.light((150, 74, 14), np.exp(-(((r - CUP) / 10) ** 2)) * (r > CUP - 2) * (d < RAIL + 6) * 0.5 * sh.a)
        lamp(sh, x, y, lx, ly, True)
    return np.dstack([sh.rgb, sh.a[..., None] * 255])


def seat(sh, d, low):
    """the hollow a plate stands in. `d`: under 0 inside, `low`: the same a little lower: its shade falls there"""
    sh.shade(on(1 - np.maximum(0, low) / 26) ** 2 * 0.62 * (sh.a > 0.5), INK)
    sh.light((96, 70, 220), np.exp(-(((d - 7.5) / 1.6) ** 2)) * on(np.gradient(d, axis=0) * S * 1.2) * 0.8)
    sh.lay((9, 3, 34), on((5 - d) * S + 0.5))


def foot(sh, x, y):
    """the underside: a round moulding of brushed brass, a milled edge over it, screws"""
    m = on((y - 756) * S)
    n = grain(H * S, W // 2 * S, 0, 90) * 0.045 + grain(H * S, W // 2 * S, 0, 12, 7) * 0.02
    t = np.clip((y - 763) / 34, 0, 1)
    v = np.interp(t, [0, 0.08, 0.2, 0.34, 0.5, 0.72, 0.9, 1], [0.3, 0.52, 0.8, 0.7, 0.5, 0.34, 0.24, 0.16]) + n
    v = v + 0.07 * np.exp(-(((x - 300) / 130) ** 2)) - 0.07 * np.exp(-(((x - 60) / 90) ** 2)) + 0.06 * np.exp(-(((x - 790) / 110) ** 2))
    sh.lay(ramp(on(v), [(0, "#3a1200"), (0.2, "#7a3400"), (0.42, "#c46a00"), (0.6, "#f3990a"), (0.78, "#fcca22"), (0.92, "#fdf08e"), (1, "#ffffff")]), m)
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
    sh.lay(ramp(on(v * 0.94 + 0.06), GOLD), m)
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
    # (a warm shade: a blue one turns gold to olive)
    sh.lay(UMBER, gear * smooth(-up_left, 0.1, 1.0) * 0.4)
    sh.lay((255, 206, 60), gear * smooth(up_left, 0.5, 1.05) * 0.16 * (1 - sh.a))
    sh.lay(UMBER, on((hi + 24 - q) * s) * on((q - hi) * s) * np.exp(-np.maximum(0, q - hi) / 7) * (0.7 - 0.2 * up_left))
    # its shade on the stone, deeper under the upper edge
    sh.lay((20, 0, 12), on((lo - q) * s + 0.5) * np.exp(-np.maximum(0, lo - q) / np.where(up_left > 0, 6 + 9 * up_left, 6)) * 0.85)
    band = on((hi - q) * s + 0.5) * on((q - lo) * s + 0.5)
    # the band: an inner lip that falls to the stone, a broad smooth round in the app's lacquer, the milled edge
    h = np.interp(q, [lo, lo + 3, lo + 6, lo + 7.5], [-6, 2, 4, 0]).astype(np.float32) + dome(np.minimum(q - lo - 7.5, hi - 10 - q), 11.2) * 1.05
    h = np.maximum(h, np.where(q > hi - 11, 1.5, -9))
    n = 176
    b = np.floor(t * n / (2 * np.pi)) + 0.5
    e = np.hypot(x - (hi - 5) * np.cos(b * 2 * np.pi / n), y - (hi - 5) * np.sin(b * 2 * np.pi / n))
    h = np.maximum(h, 1.5 + np.sqrt(np.clip(4.7**2 - e * e, 0, None)) * 1.3 * (q > hi - 11))
    v = mirror(blur(h, 0.5 * s) * s * 0.75)
    # broad lights of the room on the lacquer, as on the rims of the plates
    room = sum(np.exp(-((np.angle(np.exp(1j * (t - a))) / w) ** 2)) for a, w in ((-2.25, 0.2), (-0.85, 0.16), (0.7, 0.2), (2.5, 0.16), (-1.57, 0.1)))
    sh.lay(ramp(on(v * 0.94 + 0.05 + 0.2 * room - 0.05), GOLD), band)
    for at in (lo + 7.5, hi - 10.5):
        sh.shade(np.exp(-(((q - at) / 1.2) ** 2)) * band * 0.75, (52, 12, 6))
    for i in range(STONES):
        a = i * 2 * np.pi / STONES - np.pi / 2
        small(sh, x, y, SET * np.cos(a), SET * np.sin(a), 10.2, AMETHYST, s, 0.2)
    for i in range(PRONGS):
        claw(sh, x, y, (i + 0.5) * 2 * np.pi / PRONGS - np.pi / 2, lo, s)
    save(sh, "rl_bezel", RING, RING)


def small(sh, x, y, cx, cy, r, stops, s, v0):
    """a small round stone in a collar"""
    q = np.hypot(x - cx, y - cy)
    sh.shade(on((r + 5.2 - q) * s) * 0.88, (44, 8, 8))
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


def pip():
    """a small stone of the bezel that burns; a lamp of the console that is out"""
    s, w = 8, 56
    x, y = grid(w, w, s)
    sh = Sheet(w * s, w * s)
    q = np.hypot(x - w / 2, y - w / 2)
    # a red heat round it: the bezel is gold itself
    sh.lay((255, 60, 16), np.exp(-((q / 17) ** 2)) * 0.95)
    r = 11.6
    sh.lay((96, 8, 4), on((r + 2.4 - q) * s + 0.5) * 0.9)
    sh.lay(ramp(1 - np.clip(q / r, 0, 1), [(0, "#ff5a10"), (0.2, "#ffa024"), (0.42, "#ffe07a"), (0.62, "#ffffff"), (1, "#ffffff")]), on((r - 0.6 - q) * s + 0.5))
    save(sh, "rl_pip", w, w)
    # the small one is the winding's, on its dial, in the sheet of its works
    for name, w, cup, glass in (("rl_lamp_off", 60, CUP, GLASS), ("rl_wd_dim", 40, 16.5, 12.6)):
        x, y = grid(w, w, s)
        sh = Sheet(w * s, w * s)
        lamp(sh, x, y, w / 2, w / 2, False, s, cup, glass)
        # only the lamp itself: its cup is the console's
        sh.a = sh.a * on((cup + 0.9 - np.hypot(x - w / 2, y - w / 2)) * s)
        save(sh, name, w, w)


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


PARTS = {"base": base, "ring": ring, "bezel": bezel, "arrow": arrow, "stop": stop, "pip": pip, "plate": plate, "buttons": buttons, "digits": digits, "icons": icons}

if __name__ == "__main__":
    for name in sys.argv[1:] or PARTS:
        PARTS[name]()
        print(name, flush=True)
