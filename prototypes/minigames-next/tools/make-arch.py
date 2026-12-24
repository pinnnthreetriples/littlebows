#!/usr/bin/env python3
"""The arch of «Барабаны» with «WIN», and the capsules under the clockwork's words, out of their painted parts:
python3 tools/make-arch.py <folder with arc_*.png, cap_*.png, layers.json> <folder with con2_*.png>   (numpy, Pillow, scipy)

The parts are big and not in the repository; `layers.json` says where each stands on the stage, 1170 units wide. What moves on its own is a picture of its own; the rope, the beads, the stars, the rosettes and the
burning bulbs are the console's (tools/make-console.py, rl_dk_*). It writes art/home/rl_ar_*, rl_cp_*, rl_dk_dark, art/rl_top_sh, lays the card of the home (make-home.py `tile`) and prints the places for
design/parts/reelsArch.ts. How they move: design/parts/reelsArchMoves.ts.
"""
import importlib.util
import json
import math
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as blur

TOOLS = pathlib.Path(__file__).resolve().parent
HOME = TOOLS.parent / "art" / "home"
ARC, CON = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
DATA = json.loads((ARC / "layers.json").read_text())
LAY = {l["name"]: l for l in DATA["layers"]}
W, MID, SHADE = 1170, 584.5, np.array([3, 5, 26.0])  # the dark it throws


def read(file):
    return Image.open((CON if file.startswith("con2_") else ARC) / file).convert("RGBa")


def keep(im, name, w, h):
    im = im.resize((round(w), round(h)), Image.LANCZOS)
    im.convert("RGBA").save(HOME / f"{name}.png", optimize=True)
    print(f"{name}: {im.size}, max {max(im.size) / 2:g}")


def over(out, p, x, y):
    """premultiplied over premultiplied, cut at the edges"""
    a = Image.new("RGBa", out.size)
    a.paste(p, (x, y))
    b, c = np.asarray(out).astype(np.float32), np.asarray(a).astype(np.float32)
    out.paste(Image.fromarray(np.uint8(np.clip(c + b * (1 - c[..., 3:] / 255), 0, 255)), "RGBa"))


def cut(name, out, k, box=None, im=None):
    """a layer that stands from the stage's corner or a part alone, `k` px a unit; `box`: what of it is kept, units of its own (without it all that is not clear)"""
    im = im or read(LAY[name]["file"])
    w, h = LAY[name]["size"]
    sx, sy = im.width / w, im.height / h
    if box is None:
        x0, y0, x1, y1 = im.getchannel("a").point(lambda v: 255 * (v > 2)).getbbox()
        box = (math.floor(x0 / sx), math.floor(y0 / sy), math.ceil(x1 / sx), math.ceil(y1 / sy))
    x0, y0, x1, y1 = box
    x1, y1 = min(x1, w), min(y1, h)
    im = im.transform((round((x1 - x0) * sx), round((y1 - y0) * sy)), Image.AFFINE, (1, 0, x0 * sx, 0, 1, y0 * sy), Image.BILINEAR)
    keep(im, out, (x1 - x0) * k, (y1 - y0) * k)
    p = LAY[name]["pivot"]
    print(f"   size [{x1 - x0:g}, {y1 - y0:g}], at {x0:g}, {y0:g}; pivot {(p[0] * w - x0) / (x1 - x0):.4f}, {(p[1] * h - y0) / (y1 - y0):.4f}")


def band():
    """the band with its bulbs out: the lit ones are laid over them"""
    im = read(LAY["band"]["file"])
    s = im.width / W
    b = LAY["bulb"]
    dark = read(b["file"]).resize((round(b["size"][0] * s),) * 2, Image.LANCZOS)
    for x, y in DATA["bulbs"]:
        over(im, dark, round(x * s - dark.width / 2), round(y * s - dark.height / 2))
    return im


def pictures():
    cut("band", "rl_ar_band", 1, im=band())
    cut("shade", "rl_ar_shade", 0.25)
    cut("cloth", "rl_ar_cloth", 0.5)
    for name, k in (("plate", 1), ("board", 1), ("swag", 1.2), ("wing", 1.2), ("palm", 1.4), ("side", 1.2), ("crown", 1.4), ("crest", 1.2), ("ruby", 1.4), ("shade_front", 0.5), ("win", 1.1)):
        cut(name, f"rl_ar_{name}", k)
    cut("win", "rl_ar_lit", 1.1, im=read(LAY["win"]["on"]))
    keep(read("con2_bulb_off.png"), "rl_dk_dark", 60, 60)


def capsules():
    """The middle of a capsule is the same all along: it is packed narrow and stretched between its two ends"""
    for name, end in (("one", 170), ("two", 206)):
        c = DATA["capsules"][name]
        im = read(c["file"])
        w, h = c["size"]
        s, k, mid = im.width / w, 0.95, 150
        box = lambda x0, x1, to: im.crop((round(x0 * s), 0, round(x1 * s), im.height)).resize((round(to * k), round(h * k)), Image.LANCZOS)
        out = Image.new("RGBa", (2 * round(end * k) + round(mid * k), round(h * k)))
        for p, x in ((box(0, end, end), 0), (box(end, w - end, mid), round(end * k)), (box(w - end, w, end), round(end * k) + round(mid * k))):
            out.paste(p, (x, 0))
        keep(out, f"rl_cp_{name}", *out.size)
        print("   size", [2 * end + mid, h], "end", end, "of", w)


def whole(k, without=("shade", "plate", "orn", "cloth", "swag")):
    """the arch without its counter, lit, `k` px a unit"""
    out = Image.new("RGBa", (round(W * k), round(352 * k)))
    for l in DATA["layers"]:
        if l["name"] in without:
            continue
        if "path" in l:
            strand(out, l, k)
            continue
        im = read(l["on"] if l["name"] == "bulb" else l["file"])
        im = im.resize((round(l["size"][0] * k), round(l["size"][1] * k)), Image.LANCZOS)
        px, py = l["pivot"]
        for at in l["at"]:
            p, x = (im.transpose(Image.FLIP_LEFT_RIGHT), 1 - px) if at["flip"] else (im, px)
            r = math.radians(at["rot"])
            dx, dy = (0.5 - x) * p.width, (0.5 - py) * p.height
            p = p.rotate(-at["rot"], Image.BICUBIC, True) if at["rot"] else p
            mx, my = at["x"] * k + dx * math.cos(r) - dy * math.sin(r), at["y"] * k + dx * math.sin(r) + dy * math.cos(r)
            over(out, p, round(mx - p.width / 2), round(my - p.height / 2))
    return out.convert("RGBA")


def strand(out, l, k):
    """the rope: its turns along the path"""
    w, h = l["size"]
    im = read(l["file"]).resize((round(w * k * 1.04), round(h * k)), Image.LANCZOS)
    pts = np.array(l["path"])
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
    for s in np.arange(w / 2, d[-1], w):
        x, y = np.interp(s, d, pts[:, 0]), np.interp(s, d, pts[:, 1])
        x1, y1 = np.interp(s + 2, d, pts[:, 0]), np.interp(s + 2, d, pts[:, 1])
        p = im.rotate(-math.degrees(math.atan2(y1 - y, x1 - x)), Image.BICUBIC, True)
        over(out, p, round(x * k - p.width / 2), round(y * k - p.height / 2))


def thrown():
    """what it throws on the drums and on the symbols under it (reelsField.ts): from 274 units on, 156 high"""
    a = np.zeros((560, W))
    a[26:378] = np.asarray(whole(1, ("shade", "win")))[..., 3] / 255
    s = np.maximum(0.86 * blur(a, 8), 0.6 * blur(np.roll(a, 12, 0), 20))[300:456] * 0.9
    u = np.clip((156 - np.arange(156)[:, None]) / 60, 0, 1)
    s = np.clip(s, 0, 1) * u * u * (3 - 2 * u)
    out = Image.fromarray(np.uint8(np.dstack([np.broadcast_to(SHADE, (*s.shape, 3)), s * 255]) + 0.5))
    out.resize((292, 39), Image.LANCZOS).save(HOME.parent / "rl_top_sh.png", optimize=True)


def places():
    left = lambda n: [[round(p["x"], 1), round(p["y"], 1), round(math.radians(p["rot"]), 3)] for p in sorted(LAY[n]["at"], key=lambda p: p["x"]) if p["x"] <= MID + 0.1]
    for n in ("swag", "star", "rosette", "scroll", "wing", "palm", "side", "orn"):
        print(n, left(n))
    print("rope", [[round(v, 1) for v in p] for p in LAY["rope"]["path"] if p[0] <= MID][::4])
    print("beads", [p[:2] for p in left("bead")][::5] + [[MID, 152.8]])


pictures()
capsules()
thrown()
places()
spec = importlib.util.spec_from_file_location("make_home", TOOLS / "make-home.py")
home = importlib.util.module_from_spec(spec)
spec.loader.exec_module(home)
home.tile(whole(1))
