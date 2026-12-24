#!/usr/bin/env python3
"""The console of «Барабаны» out of its painted parts: python3 tools/make-console.py <folder with con2_*.png and layers.json>   (numpy, Pillow)

The parts are big and not in the repository; `layers.json` says where each stands on a drawing 2000 wide. What moves on its own becomes a picture of its own (every petal, scallop, star and lamp of a kind is one
picture that is laid many times), what only stands is laid together. It writes art/home/ and prints the places for design/parts/reelsDeskRig.ts and `console.bulbs` in reels.ts.
How they move: design/parts/reelsDeskMoves.ts.
"""
import json
import pathlib
import sys

import numpy as np
from PIL import Image

HOME = pathlib.Path(__file__).resolve().parent.parent / "art" / "home"
SRC = pathlib.Path(sys.argv[1])
LAY = {l["name"]: l for l in json.loads((SRC / "layers.json").read_text())["layers"]}
TOP = 60  # y in the game is so much larger
W, H = 2000, 797
CX, CY = 1000, 414


def read(name):
    return Image.open(SRC / f"con2_{name}.png").convert("RGBa")


def keep(im, name, w=None, h=None):
    if w:
        im = im.resize((round(w), round(h)), Image.LANCZOS)
    im.convert("RGBA").save(HOME / f"{name}.png", optimize=True)
    print(name, im.size)


def sized(name, layer, out, k=1.0):
    """a part as big as it stands, `k` px a unit"""
    w, h = LAY[layer]["size"]
    keep(read(name), out, w * k, h * k)


def laid(pairs, box, k=1.0):
    """parts that only stand, one over another, in `box` (x0, y0, x1, y1)"""
    x0, y0, x1, y1 = box
    out = Image.new("RGBa", (round((x1 - x0) * k), round((y1 - y0) * k)))
    for name, layer in pairs:
        l = LAY[layer]
        w, h = l["size"]
        im = read(name).resize((round(w * k), round(h * k)), Image.LANCZOS)
        for at in l["at"]:
            p = im.transpose(Image.FLIP_LEFT_RIGHT) if at["flip"] else im
            px, py = l["pivot"]
            if at["flip"]:
                px = 1 - px
            over(out, p, round((at["x"] - x0) * k - px * p.width), round((at["y"] - y0) * k - py * p.height))
    return out


def over(out, p, x, y):
    """premultiplied over premultiplied, cut at the edges"""
    a = Image.new("RGBa", out.size)
    a.paste(p, (x, y))
    b, c = np.asarray(out).astype(np.float32), np.asarray(a).astype(np.float32)
    out.paste(Image.fromarray(np.uint8(np.clip(c + b * (1 - c[..., 3:] / 255), 0, 255)), "RGBa"))


def petal(name, turn, out):
    """the petal at the top of a ring of sixteen, cut out: its hinge at the foot of the picture"""
    im = read(name)
    s = im.width / LAY[name]["size"][0]
    im = im.rotate(turn, Image.BICUBIC)
    a = np.asarray(im).astype(np.float32)
    y, x = np.mgrid[0:im.height, 0:im.width].astype(np.float32)
    x, y = (x + 0.5) / s - im.width / s / 2, im.height / s / 2 - (y + 0.5) / s
    # what is nearer to its neighbours' middles is theirs
    mine = np.clip((np.pi / 16 - np.abs(np.arctan2(x, y))) * np.hypot(x, y) * s + 0.5, 0, 1) * (y > 0)
    a = a * mine[..., None]
    rows, cols = np.nonzero(a[..., 3] > 6)
    foot, head = rows.max(), rows.min()
    half = max(im.width / 2 - cols.min(), cols.max() - im.width / 2) + 2
    box = (round(im.width / 2 - half), head - 2, round(im.width / 2 + half), foot + 2)
    cut = Image.fromarray(np.uint8(a), "RGBa").crop(box)
    print(out, "units", round(cut.width / s, 1), round(cut.height / s, 1), "its foot from the middle", round((im.height / 2 - foot - 2) / s, 1))
    keep(cut, out, cut.width / s * 1.5, cut.height / s * 1.5)


def soft(name, out, k):
    """a soft shade: small is enough; cut to what is in it"""
    im = read(name)
    s = im.width / W
    box = im.getchannel("a").point(lambda v: 255 * (v > 2)).getbbox()
    cut = im.crop(box)
    x0, y0, x1, y1 = (v / s for v in box)
    print(out, "stands", round(x0, 1), round(y0 + TOP, 1), round(x1 - x0, 1), round(y1 - y0, 1))
    keep(cut, out, (x1 - x0) * k, (y1 - y0) * k)


def pictures():
    keep(read("back"), "rl_base", W * 0.6, H * 0.6)
    sized("drape", "drape", "rl_dk_drape", 0.8)
    sized("numerals", "numerals", "rl_dk_num", 0.8)
    for n in "abc":
        sized(f"gear_{n}", f"gear_{n}", f"rl_dk_gear_{n}", 1.2)
    soft("shade_back", "rl_dk_shade", 0.25)
    soft("shade_front", "rl_dk_shade2", 0.4)
    # the arch with its lamps out; the lit ones are laid over them
    keep(laid([("arch", "arch"), ("bulb_off", "bulb_on")], (0, 0, W, 330)), "rl_dk_arch")
    r = LAY["ring"]["size"][0] / 2
    keep(laid([("ring", "ring"), ("bulb_off", "bulb_ring")], (CX - r, CY - r, CX + r, CY + r), 1.2), "rl_dk_ring")
    keep(laid([("plinth", "plinth")], (0, 753, W, 797)), "rl_dk_foot")
    for name, layer, k in (("scallop", "scallop", 1.5), ("tassel", "tassel", 2), ("seat_top", "seat_top", 1), ("seat_bet", "seat_bet", 1), ("seat_key", "seat_key", 1), ("orn", "orn_left", 2), ("rosette", "rosette", 2), ("star", "star", 2),
                           ("scroll", "scroll", 1.5), ("loz", "loz", 1.3), ("stone", "stone", 2), ("bulb_on", "bulb_on", 1.5), ("ruby", "orn_mid", 2), ("star_back", "star_back", 2)):
        sized(name, layer, f"rl_dk_{name.replace('bulb_on', 'bulb')}", k)
    keep(read("rope"), "rl_dk_rope", 18.6 * 3, 19.6 * 3)
    # one bead and the air to the next
    b, pitch = LAY["bead"]["size"][0], 13
    bead = Image.new("RGBa", (pitch * 4, pitch * 4))
    im = read("bead").resize((round(b * 4), round(b * 4)), Image.LANCZOS)
    bead.paste(im, ((bead.width - im.width) // 2, (bead.height - im.height) // 2))
    keep(bead, "rl_dk_bead")
    petal("petals_front", 0, "rl_dk_petal")
    petal("petals_back", 11.25, "rl_dk_leaf")


def places():
    left = lambda name: [[round(p["x"], 1), round(p["y"] + TOP, 1), round(float(np.radians(p["rot"])), 3)] for p in sorted(LAY[name]["at"], key=lambda p: p["x"]) if p["x"] <= CX]
    print("bulbs", [p[:2] for p in left("bulb_on")])
    print("tilt", [p[2] for p in left("bulb_on")])
    for n in ("star", "rosette", "scallop", "star_back", "tassel", "scroll", "loz", "gear_a", "gear_b", "gear_c"):
        print(n, left(n))
    path = [[round(x, 1), round(y + TOP, 1)] for x, y in LAY["rope"]["path"] if x <= CX + 1]
    print("rope", path[::4] + [path[-1]])
    print("beads", [p[:2] for p in left("bead")][::7] + [left("bead")[-1][:2]])


pictures()
places()
