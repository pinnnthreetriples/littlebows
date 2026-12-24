# The discount's stage of «Барабаны» in the violet navy of the new theatre: python3 tools/make-discount.py [part ...]   (numpy, Pillow)
# It reads the pictures as they were at the commit WAS, so it can be run again. What it makes, all in art/home/:
#   hall: rl_sc_back, rl_sc_floor, rl_sl_drape: cobalt goes over to the violet navy of the velvet, gold and rubies stay
#   ribbon: rl_sc_btn2: the band of the line of words, ruby satin like the chests; rl_sc_btns: the small bright button, green as the great one; rl_sc_box: the chest's lining
#   clapper: rl_sc_vbody, rl_sc_varm: the clapper of a purchase in two pieces, its arm turns on the upper rivet
#   colon: «:» in the gold letters (rl_abc), out of the point of «!»
#   cross: rl_sl_cross: the way out with the face of the way back (rl_back): violet enamel in aged gold, a cream sign
# The cards of its fan are painted by tools/make-symbols.py fan.
import io
import pathlib
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ART = pathlib.Path(__file__).resolve().parent.parent / "art/home"
WAS = "e2b9268c"
VIOLET = [(0, "#050320"), (0.12, "#0d0740"), (0.3, "#22136a"), (0.5, "#3a2396"), (0.7, "#5e3ec6"), (0.88, "#9474ec"), (1, "#dccdff")]  # the velvet's (tools/make-velvet.py)
SATIN = [(0, "#24020f"), (0.2, "#560722"), (0.45, "#960f36"), (0.68, "#cc2450"), (0.86, "#f0607e"), (1, "#ffd0d6")]
GREEN = [(0, "#02200c"), (0.25, "#074a1e"), (0.5, "#0f7e36"), (0.72, "#1ea350"), (0.88, "#66d88c"), (1, "#d8ffe4")]


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i : i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


def on(v):
    return np.clip(v, 0, 1)


def smooth(v, lo, hi):
    u = on((v - lo) / (hi - lo))
    return u * u * (3 - 2 * u)


def blur(k, px):
    return np.asarray(Image.fromarray(np.uint8(on(k) * 255)).filter(ImageFilter.GaussianBlur(px))) / 255


def was(name):
    raw = subprocess.run(["git", "show", f"{WAS}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)


def save(a, name, size=None):
    a = np.clip(a, 0, 255)
    a[a[..., 3] < 1] = 0
    im = Image.fromarray(np.uint8(a))
    if size:
        im = im.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")
    if a[..., 3].min() == 255:
        im = im.convert("RGB")
    im.save(ART / f"{name}.png", optimize=True)


def dye(a, stops, gain, k=1.0):
    """what is blue takes the colours of `stops`, each spot as light as it was"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    blue = blur(on((b - r * 1.08 - 5) / 16), 0.6) * k
    v = (0.2 * r + 0.42 * g + 0.38 * b) / 255
    a[..., :3] = a[..., :3] * (1 - blue[..., None]) + ramp(on(v * gain), stops) * blue[..., None]
    return a


def hall():
    save(dye(was("rl_sc_back"), VIOLET, 1.7), "rl_sc_back")
    save(dye(was("rl_sc_floor"), VIOLET, 1.5), "rl_sc_floor")
    save(dye(was("rl_sl_drape"), VIOLET, 1.45), "rl_sl_drape")


def ribbon():
    save(dye(was("rl_sc_btn2"), SATIN, 1.16), "rl_sc_btn2")
    save(dye(was("rl_sc_btns"), GREEN, 1.0), "rl_sc_btns")
    save(dye(was("rl_sc_box"), VIOLET, 1.3), "rl_sc_box")


# in the picture's px (640 x 711): the upper rivet; the bead round the plate, then the top of the lower rail to the right: what is over this line is the arm
RIVET = (73, 215)
CUT = [(-9, 207), (6, 205), (19, 195), (24, 175), (37, 161), (57, 154), (78, 158), (93, 166), (160, 234), (171, 245), (250, 235), (300, 228), (640, 183)]


def clapper():
    a = was("rl_sc_video")
    h, w = a.shape[:2]
    m = Image.new("L", (w * 4, h * 4), 0)
    ImageDraw.Draw(m).polygon([(x * 4, y * 4) for x, y in [*CUT, (w + 9, h + 9), (-9, h + 9)]], fill=255)
    low = np.asarray(m.resize((w, h), Image.LANCZOS)) / 255
    y, x = np.mgrid[0:h, 0:w] + 0.5
    body, arm = a.copy(), a.copy()
    body[..., 3] *= low
    # under the plate the arm goes on to its rivet: it is not seen there, but no gap opens as it turns
    arm[..., 3] *= np.maximum(1 - low, on(56 - np.hypot(x - RIVET[0], y - RIVET[1])))
    # a dark line along the body's cut edge: it lies over the arm
    edge = on(1 - np.abs(blur(low, 2.2) - 0.62) * 2.6) * (y < 262) * (x < 182) * 0.75
    body[..., :3] = body[..., :3] * (1 - edge[..., None]) + np.array([46, 16, 10.0]) * edge[..., None]
    # what is empty is not packed: the look counts with these rows (design/parts/reelsPrize.ts `joy.clap`)
    save(body[150:], "rl_sc_vbody")
    save(arm[:275], "rl_sc_varm")


def colon():
    """its box is as wide as that of «!» and stands after «Ё» (design/parts/reelsAbc.ts); px, two to a unit"""
    a = was("rl_abc")
    x0, x1, to, top, y0, y1 = 304, 412, 844, 1580, 1781, 1870
    a[top:, to : to + x1 - x0] = 0
    dot = a[y0:y1, x0:x1].copy()
    for up in (98, 0):
        a[y0 - up : y1 - up, to : to + x1 - x0] = dot
    save(a, "rl_abc")


def cross():
    """the same button as rl_back (tools/home_theatre.py `back`), a cross on it instead of the arrow"""
    face = was_back()
    S, n = 8, 76 * 8
    big = np.asarray(Image.fromarray(np.uint8(face)).convert("RGBa").resize((n, n), Image.LANCZOS).convert("RGBA")).astype(float)
    y, x = (np.mgrid[0:n, 0:n] + 0.5) / S - 38
    q = np.hypot(x, y)
    # the arrow goes: the enamel is painted anew over its place
    z = np.sqrt(np.maximum(1 - (q / 26.6) ** 2, 0))
    v = 0.16 + 0.34 * z + 0.24 * on(-(y + x * 0.4) / 26) + 0.12 * on((y - 8) / 18) * z
    core = ramp(on(v), [(0, "#07021e"), (0.3, "#1c0d50"), (0.55, "#38209a"), (0.78, "#6a48e0"), (0.92, "#b7a0ff"), (1, "#f0eaff")])
    shine = on(1 - ((x / 19) ** 2 + ((y + 14.5) / 9.5) ** 2)) ** 0.7 * on((-y) / 16)
    core += (np.array([236, 228, 255.0]) - core) * (0.34 * shine)[..., None]
    k = on((26.2 - q) * 3)[..., None]
    big[..., :3] = big[..., :3] * (1 - k) + core * k

    def stroke(d, r):
        t = np.clip((x + d * y) / 2 / r, -1, 1) * r
        return np.hypot(x - t, y - d * t)

    d = 4.3 - np.minimum(stroke(1, 9.6), stroke(-1, 9.6))
    sign = np.sqrt(on(d / 4.3))
    shadow = blur(np.roll(on(d + 1), (int(1.6 * S), int(0.6 * S)), (0, 1)), 0.9 * S) * 0.8 * on(26.2 - q)
    big[..., :3] = big[..., :3] * (1 - shadow[..., None]) + np.array([10, 4, 40.0]) * shadow[..., None]
    m = on((d + 1.1) * 4)[..., None]
    big[..., :3] = big[..., :3] * (1 - m) + np.array([70, 34, 10.0]) * m
    gy, gx = np.gradient(blur(sign, S * 0.5))
    m = on(d * 4)[..., None]
    gold = ramp(on(0.74 + 3.4 * (gy * 0.8 + gx * 0.5) * S / 2 - 0.012 * y), [(0, "#c88a34"), (0.5, "#f4c866"), (0.8, "#ffe9b0"), (1, "#fffcf0")])
    big[..., :3] = big[..., :3] * (1 - m) + gold * m
    save(big, "rl_sl_cross", (152, 152))


def was_back():
    for at in (ART, ART.parent):
        if (at / "rl_back.png").exists():
            return np.asarray(Image.open(at / "rl_back.png").convert("RGBA")).astype(float)
    raise FileNotFoundError("rl_back.png")


PARTS = {"hall": hall, "ribbon": ribbon, "clapper": clapper, "colon": colon, "cross": cross}
if __name__ == "__main__":
    for part in sys.argv[1:] or PARTS:
        PARTS[part]()
        print(part)
