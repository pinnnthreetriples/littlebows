# The discount's stage of «Барабаны»: python3 tools/make-discount.py [part ...]   (numpy, Pillow, opencv)
# It reads the pictures as they were at the commit WAS, so it can be run again. What it makes, all in art/home/ (its sign and podium: tools/make-marquee.py):
#   hall: the home screen's dark blue velvet: rl_sc_back out of its curtain (art/bg_curtain.jpg), lit from above; rl_sc_floor; rl_sl_drape, the side curtain, out of the chest's red one (art/sc_curtain.png)
#   ribbon: rl_sc_btn2: the band of the line of words, ruby satin like the chests; rl_sc_btns: the small bright button, green as the great one; rl_sc_box: the chest's lining
#   clapper: rl_sc_vbody, rl_sc_varm: the clapper of a purchase in two pieces, its arm turns on the upper rivet
# The cards of its fan are painted by tools/make-symbols.py fan.
import io
import pathlib
import subprocess
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ART = pathlib.Path(__file__).resolve().parent.parent / "art/home"
WAS = "e2b9268c"
VIOLET = [(0, "#050320"), (0.12, "#0d0740"), (0.3, "#22136a"), (0.5, "#3a2396"), (0.7, "#5e3ec6"), (0.88, "#9474ec"), (1, "#dccdff")]  # the velvet's (tools/make-velvet.py)
SATIN = [(0, "#24020f"), (0.2, "#560722"), (0.45, "#960f36"), (0.68, "#cc2450"), (0.86, "#f0607e"), (1, "#ffd0d6")]
# the home screen's curtain
NAVY = [(0, "#01030d"), (0.14, "#040b26"), (0.32, "#0a1b54"), (0.52, "#13328e"), (0.72, "#2150c4"), (0.88, "#5a86e8"), (1, "#c2d6ff")]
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
    # the cloth: the home's curtain without its hem, brighter where the light falls on it, dark at its foot
    im = Image.open(ART.parent / "bg_curtain.jpg").convert("RGB")
    im = im.crop((0, 0, im.width, 1566)).resize((820, 1500), Image.LANCZOS)
    a = np.asarray(im).astype(float)
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    v = (0.25 * a[..., 0] + 0.35 * a[..., 1] + 0.4 * a[..., 2]) / 255
    d = np.hypot((x - w / 2) / (w * 0.42), (y - h * 0.36) / (h * 0.34))
    lit = 0.62 + 0.75 * np.exp(-(d**2)) + 0.12 * np.exp(-(((y - h * 0.05) / (h * 0.12)) ** 2))
    foot = 1 - 0.8 * smooth(y, h * 0.7, h * 0.99)
    # the thread's warm lights stay, but quieter: the gold before it is brighter
    streak = on((a[..., 0] - a[..., 2] * 0.62 - 18) / 60)[..., None] * 0.45
    cool = ramp(on(v * 1.5), NAVY)
    a = (a * (1 - streak) + cool * streak) * (lit * foot)[..., None]
    a += np.array([2, 4, 13.0]) * (lit * foot)[..., None]
    save(np.dstack([a, np.full((h, w), 255.0)]), "rl_sc_back")
    # the floor: dark lacquered boards, the light of the stage lies on them
    a = dye(was("rl_sc_floor"), NAVY, 0.95)
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    k = 0.42 + 0.75 * np.exp(-(((x - w / 2) / (w * 0.42)) ** 2 + ((y - h * 0.25) / (h * 0.45)) ** 2))
    a[..., :3] = a[..., :3] * k[..., None] + np.array([3, 5, 17.0])
    a[..., 3] = 255
    # its far edge goes over into the dark foot of the cloth
    a[..., :3] *= (0.35 + 0.65 * smooth(y, 0, 40))[..., None]
    save(a, "rl_sc_floor")
    side()


def side():
    """the left side curtain: the chest's red one in the hall's blue, pressed together, without its cord (the ruby clasp lies there), with a fringe on its hem"""
    a = np.asarray(Image.open(ART.parent / "sc_curtain.png").convert("RGBA")).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    gold = on((g - b * 1.25 - r * 0.12 - 12) / 26) * (a[..., 3] > 40)
    gold[:830] = 0
    gold[1190:] = 0
    m = np.asarray(Image.fromarray(np.uint8(gold > 0.3) * 255).filter(ImageFilter.MaxFilter(13))) > 0
    # what hangs outside the cloth goes; its edge runs from the knot to the foot
    y, x = np.mgrid[0 : a.shape[0], 0 : a.shape[1]]
    edge = np.interp(y, [840, 880, 930, 1000, 1100, 1165, 1210], [112, 110, 104, 109, 127, 140, 152])
    mine = (y > 830) & (y < 1200)
    hole = (m | (mine & (a[..., 3] < 250))) & (x < 170)
    fill = cv2.inpaint(np.uint8(np.clip(a[..., :3], 0, 255)), np.uint8(hole) * 255, 9, cv2.INPAINT_TELEA).astype(float)
    a[hole, :3] = fill[hole]
    a[mine, 3] = 255 * on(edge - x + 0.5)[mine]
    v = (0.5 * a[..., 0] + 0.35 * a[..., 1] + 0.15 * a[..., 2]) / 255
    c = ramp(on((v - 0.02) * 1.62), NAVY)
    # the cloth is gathered under the clasp: it is dark there
    c *= (1 - 0.55 * np.exp(-(((y - 880) / 90) ** 2)))[..., None]
    # its own edge is dark, a thin light runs beside it
    cut = blur(a[..., 3] / 255, 9)
    c *= on(0.35 + 0.75 * cut)[..., None]
    a[..., :3] = c
    im = Image.fromarray(np.uint8(np.clip(a, 0, 255))).convert("RGBa").resize((290, 1240), Image.LANCZOS)
    # the knot comes lower, where the ruby is in the mock: over it the cloth is longer, under it shorter
    top, low = im.crop((0, 0, 290, 500)).resize((290, 650), Image.LANCZOS), im.crop((0, 500, 290, 1204)).resize((290, 556), Image.LANCZOS)
    out = Image.new("RGBa", (290, 1300))
    out.paste(top, (0, 0))
    out.paste(low, (0, 650))
    out = out.convert("RGBA")
    # the fringe: the middle of the golden one of the swag, twice, along the hem, a rope over it
    f = Image.open(ART / "rl_sc_swag.png")
    f = f.crop((round(f.width * 0.32), round(f.height * 0.8), round(f.width * 0.68), f.height))
    n = np.asarray(f).copy()
    warm = (n[..., 0].astype(int) > n[..., 2].astype(int) + 30) | (np.arange(n.shape[0])[:, None] > n.shape[0] * 0.45)
    n[..., 3] = n[..., 3] * warm
    f = Image.fromarray(n).resize((120, 50), Image.LANCZOS)
    foot = 1206
    out.alpha_composite(f.crop((10, 0, 120, 50)), (0, foot - 8))
    out.alpha_composite(f, (98, foot - 8))
    rope = Image.open(ART / "rl_dk_rope.png").convert("RGBA")
    rope = rope.resize((round(17 * rope.width / rope.height), 17), Image.LANCZOS)
    line = Image.new("RGBA", (290, 17))
    for x0 in range(0, 218, rope.width):
        line.alpha_composite(rope, (x0, 0))
    line = line.crop((0, 0, 218, 17))
    out.alpha_composite(line, (0, foot - 12))
    # nothing hangs out beside the fringe
    b = np.asarray(out).copy()
    b[foot - 8 :, 218:, 3] = 0
    Image.fromarray(b).save(ART / "rl_sl_drape.png", optimize=True)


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


PARTS = {"hall": hall, "ribbon": ribbon, "clapper": clapper}
if __name__ == "__main__":
    for part in sys.argv[1:] or PARTS:
        PARTS[part]()
        print(part)
