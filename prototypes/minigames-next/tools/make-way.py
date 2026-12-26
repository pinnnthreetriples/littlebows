# What the way from «Барабаны» to the red page is drawn with (src/games/reels/saleWay.ts): python3 tools/make-way.py [velvet.png]   (numpy and Pillow alone).
#   rl_wine       one half of the wine curtain, painted by ChatGPT (2026-12-26): straight folds, a gold rope down its right edge, a fringe at its foot. Given the raw picture
#                 as an argument it is cut and its red taken down to that of the page's own drapes (art/sale_drape.png)
#   rl_clap_low, rl_clap_bar   the violet clapper of a won video (art/home/rl_video.png) in two: the board with the hinge's plate, and the bar that claps
#   rl_clap_play  its gold triangle, which flies up into the page's sign
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw

ART = pathlib.Path(__file__).resolve().parent.parent / "art/home"
FINE = 4
HINGE = (115, 212)
PLAY = (216, 330, 376, 497)


def wine(raw):
    a = np.asarray(Image.open(raw).convert("RGBA")).astype(float)[:1518]
    rgb = a[..., :3]
    # the rope and the fringe are gold and stay so
    cloth = np.clip(1 - (rgb[..., 1] - 0.3 * rgb[..., 0]) / 12, 0, 1)[..., None]
    cloth[:1440, :990] = 1
    red = rgb * np.array([0.8, 0.8, 0.74]) + np.array([2.0, 2.0, 2.0])
    a[..., :3] = red * cloth + rgb * (1 - cloth)
    a[..., 3] = np.where(a[..., 3] > 240, 255, a[..., 3])
    Image.fromarray(a.clip(0, 255).round().astype(np.uint8)).save(ART / "rl_wine.png", optimize=True)


def mask(size, *shapes):
    m = Image.new("L", (size[0] * FINE, size[1] * FINE))
    d = ImageDraw.Draw(m)
    for s in shapes:
        d.polygon([(x * FINE, y * FINE) for x, y in s], fill=255)
    return np.asarray(m.resize(size, Image.LANCZOS)).astype(float)[..., None] / 255


def clapper():
    im = Image.open(ART / "rl_video.png").convert("RGBA")
    a = np.asarray(im).astype(float)
    w, h = im.size
    # along the plate's edge, then between the two bars
    bar = mask((w, h), [(60, 0), (w, 0), (w, 146), (540, 160), (360, 197), (262, 216), (202, 219), (190, 207), (146, 170), (131, 162), (112, 159), (96, 166), (80, 172)])
    # under the plate the bar goes on, round its hinge: nothing opens beside the plate as it turns
    r = 44
    end = mask((w, h), [(HINGE[0] + r * np.cos(t), HINGE[1] + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 60)])
    for name, k in (("rl_clap_low", 1 - bar), ("rl_clap_bar", np.maximum(bar, end))):
        out = a.copy()
        out[..., 3:] *= k
        out = Image.fromarray(out.clip(0, 255).round().astype(np.uint8))
        box = out.getchannel("A").point(lambda v: 255 * (v > 4)).getbbox()
        out.crop(box).save(ART / f"{name}.png", optimize=True)
        print(name, "size", [box[2] - box[0], box[3] - box[1]], "at", box[:2], "of", im.size, "hinge", (HINGE[0] - box[0], HINGE[1] - box[1]))
    # the triangle is the gold in the middle of the violet board
    x0, y0, x1, y1 = PLAY
    gold = a[y0:y1, x0:x1].copy()
    gold[..., 3] = np.clip((gold[..., 0] - 125) / 95, 0, 1) * 255
    # what was mixed with the violet at its very edge takes the edge's own orange
    edge = (1 - gold[..., 3:] / 255) * 0.9
    gold[..., :3] = gold[..., :3] * (1 - edge) + np.array([224, 120, 8]) * edge
    Image.fromarray(gold.clip(0, 255).round().astype(np.uint8)).save(ART / "rl_clap_play.png", optimize=True)
    print("rl_clap_play size", [x1 - x0, y1 - y0], "at", PLAY[:2])


if len(sys.argv) > 1:
    wine(sys.argv[1])
clapper()
