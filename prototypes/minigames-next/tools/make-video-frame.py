# The little window of a won video in «Барабаны» (games/reels/video/): python3 tools/make-video-frame.py   (numpy, Pillow)
# rl_fm_frame (art/home/): the frame the videos have over the chests (rl_sc_card), put together anew round a square: its four rubies, its scrolls, its enamel, where the
# line of the time runs. rl_frag0..4 (art/home/): what the window shows until the server sends the video's own moments: moments of a theatre in blurred light.
# rl_fm_keep: the medal of «ЗАБРАТЬ», its enamel emerald, the clapper on it as it was (art/rl_fm_keep.png). rl_fm_timer: the round the number stands in. Its gold is the medals' own (rl_fm_keep): every point of a rim takes the colour the medal's ring has where it faces the
# same way. The sizes are design/parts/reelsVideo.ts `gate` and `clock`, one pixel a unit (the round two).
import pathlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
MEDAL = np.asarray(Image.open(ART / "rl_fm_keep.png").convert("RGBA"), float)[..., :3]
MID, OUT, RING = 239.5, 236.0, 31.0  # the medal: its middle, its ring's outer radius and width, px
SIDE, OPEN = (880, 960), 360  # the frame's picture; how far from its middle the opening goes
ROUND, ROUND_RIM = 472, 44


def gold(nx, ny, depth):
    """the medal's gold for a point whose rim faces (nx, ny), `depth` 0 (outer edge) .. 1 (inner)"""
    r = OUT - np.clip(depth, 0, 1) * RING
    x, y = MID + nx * r, MID + ny * r
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = (x - x0)[..., None], (y - y0)[..., None]
    a, b, c, d = MEDAL[y0, x0], MEDAL[y0, x0 + 1], MEDAL[y0 + 1, x0], MEDAL[y0 + 1, x0 + 1]
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v


def rounded(size, half, r):
    """how far a point is out of a rounded square, and which way its edge faces"""
    c = np.arange(size) + 0.5 - size / 2
    x, y = np.meshgrid(c, c)
    qx, qy = np.abs(x) - (half - r), np.abs(y) - (half - r)
    ox, oy = np.maximum(qx, 0), np.maximum(qy, 0)
    d = np.hypot(ox, oy) + np.minimum(np.maximum(qx, qy), 0) - r
    side = (ox == 0) & (oy == 0)
    ox, oy = np.where(side, qx > qy, ox), np.where(side, qx <= qy, oy)
    n = np.maximum(np.hypot(ox, oy), 1e-6)
    return d, ox / n * np.sign(x), oy / n * np.sign(y), x, y


def cover(d):
    return np.clip(0.5 - d, 0, 1)


def mix(a, b, k):
    return a * (1 - k[..., None]) + b * k[..., None]


def save(rgb, alpha, name):
    Image.fromarray(np.uint8(np.clip(np.dstack([rgb, alpha * 255]), 0, 255))).save(ART / name, optimize=True)


def frame():
    """nine pieces of the chests' frame: the corners and the scrolls as they are, what is between them drawn out"""
    card = Image.open(ART / "home/rl_sc_card.png").convert("RGBA")
    a = np.asarray(card)[..., 3]
    row, col = a[250] > 128, a[:, 150] > 128
    # where its bars end round the opening
    x0, x1 = np.flatnonzero(~row[20:])[0] + 20, len(row) - 20 - np.flatnonzero(~row[::-1][20:])[0]
    y0, y1 = np.flatnonzero(~col[60:])[0] + 60, len(col) - 60 - np.flatnonzero(~col[::-1][60:])[0]
    out, (cx, cy), n, m = Image.new("RGBA", SIDE), (SIDE[0] // 2, SIDE[1] // 2), 124, 124
    w, h = card.size
    left, top, right, low = cx - OPEN - x0, cy - OPEN - y0, cx + OPEN + (w - x1), cy + OPEN + (h - y1)

    def put(box, x, y, wide=None, high=None):
        p = card.crop(box)
        out.alpha_composite(p.resize((wide or p.width, high or p.height), Image.LANCZOS), (int(x), int(y)))

    # the bars, the corners over them, the scrolls
    put((108, 0, 172, y0), left + n - 20, top, right - left - 2 * n + 40)
    put((108, y1, 172, h), left + n - 20, cy + OPEN, right - left - 2 * n + 40)
    put((0, m, x0, h - m), left, top + m, None, low - top - 2 * m)
    put((x1, m, w, h - m), cx + OPEN, top + m, None, low - top - 2 * m)
    for x, ax in ((0, left), (w - n, right - n)):
        for y, ay in ((0, top), (h - m, low - m)):
            put((x, y, x + n, y + m), ax, ay)
    put((178, 0, w - 178, y0), cx - w / 2 + 178, top)
    put((178, y1, w - 178, h), cx - w / 2 + 178, cy + OPEN)
    out.save(ART / "home/rl_fm_frame.png", optimize=True)
    print("rl_fm_frame", out.size, "opening", x0, x1, y0, y1, "ruby", (left + 47 - cx, top + 73 - cy))


# a moment: its light (middle, edge), who stands in it (picture, height, x, y as shares), the colours of the lights out of focus
MOMENTS = [
    ((210, 96, 255), (30, 8, 96), [("rl_s_hat", 0.78, 0.5, 0.56)], [(255, 190, 90), (255, 90, 190)]),
    ((255, 92, 120), (64, 6, 60), [("rl_s_cards", 0.86, 0.52, 0.52)], [(255, 210, 120), (150, 110, 255)]),
    ((70, 190, 255), (18, 12, 110), [("rl_s_orb", 0.92, 0.5, 0.52)], [(120, 255, 230), (210, 130, 255)]),
    ((255, 176, 70), (96, 14, 70), [("rl_s_horse", 0.9, 0.48, 0.54)], [(255, 235, 170), (255, 80, 120)]),
    ((255, 90, 200), (44, 10, 120), [("rl_s_jester", 1.0, 0.5, 0.56)], [(110, 255, 180), (255, 200, 90)]),
]


def moment(i):
    w, h = 400, 250
    light, dark, who, spots = MOMENTS[i]
    rng = np.random.default_rng(i + 3)
    y, x = np.mgrid[0:h, 0:w].astype(float)
    r = np.hypot((x - w / 2) / (w * 0.5), (y - h * 0.5) / (h * 0.72))
    rays = 0.5 + 0.5 * np.sin(np.arctan2(y - h * 0.5, x - w / 2) * 12 + i)
    k = np.clip(1.05 - r, 0, 1) ** 1.3 * (0.8 + 0.3 * rays)
    c = mix(np.broadcast_to(np.array(dark, float), (h, w, 3)), np.broadcast_to(np.array(light, float), (h, w, 3)), np.clip(k, 0, 1))
    for _ in range(22):
        px, py, pr, col = rng.uniform(0, w), rng.uniform(0, h) ** 1.0, rng.uniform(9, 24), np.array(spots[rng.integers(2)], float)
        c += col * (0.42 * rng.uniform(0.4, 1) * np.clip((pr - np.hypot(x - px, y - py)) / 3, 0, 1))[..., None]
    im = Image.fromarray(np.uint8(np.clip(c, 0, 255))).convert("RGBA")
    for name, tall, ax, ay in who:
        src = ART / f"home/{name}.png"
        s = Image.open(src if src.exists() else ART / f"{name}.png").convert("RGBA")
        s = s.resize((round(s.width * tall * h / s.height), round(tall * h)), Image.LANCZOS)
        im.alpha_composite(s, (round(ax * w - s.width / 2), max(0, round(ay * h - s.height / 2))))
    # as the server blurs the real ones: what it is can be guessed, no more
    big = Image.new("RGB", (w + 80, h + 80))
    big.paste(im.convert("RGB").resize((w + 80, h + 80)), (0, 0))
    big.paste(im.convert("RGB"), (40, 40))
    big.filter(ImageFilter.GaussianBlur(9)).crop((40, 40, 40 + w, 40 + h)).save(ART / f"home/rl_frag{i}.png", optimize=True)


def timer():
    r = ROUND / 2 - 2
    d, nx, ny, _, y = rounded(ROUND, r, r)
    inner, v = d + ROUND_RIM, np.clip(y / r / 2 + 0.5, 0, 1)
    face = np.stack([np.interp(v, [0, 0.45, 1], c) for c in ([92, 50, 34], [20, 8, 5], [158, 98, 70])], -1)
    face *= (1 - 0.6 * np.exp(np.minimum(inner, 0) / 12))[..., None]  # the rim's shadow on it
    save(mix(face, gold(nx, ny, -d / ROUND_RIM), 1 - cover(inner)), cover(d), "rl_fm_timer.png")


# the medal's enamel from its shaded rim to its lit foot, the light that stands in it
EMERALD = ([0, 0.35, 0.75, 1], [(2, 40, 26), (6, 92, 56), (16, 164, 98), (74, 226, 146)])


def medal():
    """«ЗАБРАТЬ»: what the ring closes in round the clapper goes emerald, a well of light under a gloss"""
    a = np.asarray(Image.open(ART / "rl_fm_keep.png").convert("RGBA"), float)
    rgb, (h, w) = a[..., :3], a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    r = np.hypot(x - MID, y - MID)
    # the enamel is what is not gold and hangs together with the ring's inner edge
    free = Image.fromarray(np.uint8(((rgb[..., 0] - rgb[..., 2] < 24) & (r < OUT - RING + 3)) * 255)).copy()
    ImageDraw.floodfill(free, (int(MID), int(MID + 160)), 128)
    ground = np.asarray(free) == 128
    k = np.asarray(Image.fromarray(np.uint8(ground * 255)).filter(ImageFilter.GaussianBlur(0.9)), float) / 255
    # the clapper throws a shadow on it
    thing = Image.fromarray(np.uint8((~ground & (r < OUT - RING - 6)) * 255)).filter(ImageFilter.GaussianBlur(9))
    shadow = np.roll(np.asarray(thing, float) / 255, (12, 3), (0, 1))
    n = np.clip(r / (OUT - RING), 0, 1)
    # dark under the ring's upper edge, light where it falls on the well's foot
    v = 0.5 + 0.34 * (y - MID) / (OUT - RING) * n - 0.5 * np.clip((n - 0.8) / 0.2, 0, 1) ** 1.5 + 0.16 * np.exp(-(((x - MID) / 120) ** 2 + ((y - MID - 128) / 60) ** 2))
    v = np.clip(v - 0.42 * shadow, 0, 1)
    c = np.stack([np.interp(v, EMERALD[0], [e[i] for e in EMERALD[1]]) for i in range(3)], -1)
    # the gloss it had
    gloss = np.clip((rgb.mean(-1) - 92) / 150, 0, 1)
    c = mix(c, np.broadcast_to(np.array((226, 255, 238), float), c.shape), gloss * 0.8)
    save(mix(rgb, c, k), a[..., 3] / 255, "home/rl_fm_keep.png")


if __name__ == "__main__":
    frame()
    medal()
    timer()
    for i in range(len(MOMENTS)):
        moment(i)
