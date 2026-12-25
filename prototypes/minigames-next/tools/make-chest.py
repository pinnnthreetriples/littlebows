# The chest of the discount's stage («Барабаны») in the look of the home: python3 tools/make-chest.py   (numpy, Pillow)
# It is the main screen's own chest (art/ch_*.png): its smooth bright gold and red enamel stay as they are, over the enamel goes a dark harlequin, on
# the shield a gear with a star. Five pictures that are laid over each other (games/reels/chest.ts), so that what is in the chest stands IN it:
#   rl_sc_box    the back of the box and its inside          rl_sc_front  its front wall, over all that is in it
#   rl_sc_lid    the lid shut                                rl_sc_open   the lid open: the satin inside in the same gold
#   rl_sc_heap   the stars that lie in it                    rl_sc_lock   the gear with a star on the shield, it turns
# One pixel of ch_*.png is one pixel here: the chest is 420 px wide. The old pictures it takes something from are read from git, so it can be run again.
import io
import pathlib
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
HOME = ART / "home"
GOLD_LID, GEAR = "7c31ce2a8", "3241c0792"  # the open lid while its frame was still gold; the gear lock with a hole for a star
FRONT = 86  # the front wall begins so far down ch_box.png
RHOMB = (54, 62)  # a rhomb of the harlequin, px
DARK = np.array([0.20, 0.16, 0.42])  # what the dark rhombs leave of the enamel's colour
LOCK = (210, 142, 116)  # the gear on the shield: its middle, from the top of ch_front.png, how wide


def art(name):
    return Image.open(ART / f"{name}.png").convert("RGBA")


def was(name, at):
    raw = subprocess.run(["git", "show", f"{at}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    return Image.open(io.BytesIO(raw)).convert("RGBA")


def arr(im):
    return np.asarray(im).astype(float)


def pic(a):
    return Image.fromarray(np.clip(np.round(a), 0, 255).astype("uint8"))


def soft(m, r):
    """a 0..1 map blurred by `r` px"""
    return np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(r))) / 255


def step(v, lo, hi):
    u = np.clip((v - lo) / (hi - lo), 0, 1)
    return u * u * (3 - 2 * u)


def enamel(a, stones):
    """how much of a pixel is red enamel, 0..1; `stones`: (x, y, r) of the rubies, which stay whole"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    top, low = a[..., :3].max(-1), a[..., :3].min(-1)
    # gold has more green than blue in it, the enamel none: that tells them apart in the light and in the shade
    red = step(r - g, 26, 60) * (1 - step(g - b, -6, 16)) * step((top - low) / (top + 1), 0.3, 0.45)
    # the white glints on the enamel are enamel too, when they lie in it
    near = step(soft(red, 9), 0.42, 0.7)
    m = np.maximum(red, near * (1 - step(g - b, -6, 16)))
    y, x = np.mgrid[: a.shape[0], : a.shape[1]]
    for sx, sy, sr in stones:
        m *= step(np.hypot(x - sx, y - sy), sr - 2, sr + 2)
    return m * (a[..., 3] / 255)


def harlequin(im, stones, u, v):
    """dark rhombs over the enamel; `u`, `v`: how far along the cloth each pixel is, px"""
    a, (w, h) = arr(im), RHOMB
    d = np.abs((u / w) % 1 - 0.5) + np.abs((v / h) % 1 - 0.5) - 0.5
    # px to the nearest seam: the edge of a rhomb is one pixel soft wherever it lies
    gx, gy = np.gradient(d, axis=1), np.gradient(d, axis=0)
    slope = np.median(np.hypot(gx, gy))
    k = np.clip(0.5 - d / slope, 0, 1) * soft(enamel(a, stones), 0.6)
    rgb = a[..., :3]
    # the gloss lies over both colours
    shine = step(rgb @ np.array([0.2126, 0.7152, 0.0722]), 84, 176)[..., None]
    dyed = rgb * DARK * (1 - shine) + rgb * 0.74 * shine
    a[..., :3] = rgb * (1 - k[..., None]) + dyed * k[..., None]
    return pic(a)


def lid():
    im = art("ch_lid")
    w, h = im.size
    y, x = np.mgrid[:h, :w].astype(float)
    # a barrel: the rows close up towards its top, the columns lean with its sides
    t = np.clip((h - 28 - y) / (h - 28), 0, 0.999)
    return harlequin(im, [(210, 105, 38), (74, 99, 22), (345, 99, 22)], (x - w / 2) / (1 - 0.2 * t**1.6) + RHOMB[0] / 2, np.arcsin(t) * 92)


def shade(size, box, blur, a):
    """a soft dark ellipse"""
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).ellipse(box, fill=a)
    out = Image.new("RGBA", size, (34, 6, 0, 0))
    out.putalpha(m.filter(ImageFilter.GaussianBlur(blur)))
    return out


def front():
    im = art("ch_front")
    w, h = im.size
    y, x = np.mgrid[:h, :w].astype(float)
    im = harlequin(im, [(210, 140, 44)], (x - w / 2) / (1 - 0.12 * (y - FRONT) / 200) + RHOMB[0] / 2, y - 70)
    # the gear's shadow on the shield
    cx, cy, d = LOCK
    gold = im.copy()
    gold.alpha_composite(shade(im.size, (cx - d / 2 - 1, cy - d / 2 + 2, cx + d / 2 + 1, cy + d / 2 + 7), 4, 190))
    gold.putalpha(im.getchannel("A"))
    return gold.crop((0, FRONT, w, h))


def box():
    """the back rim and the inside; it goes a little way under the front wall, which covers it"""
    return art("ch_box").crop((0, 0, 420, FRONT + 30))


def opened():
    a = arr(was("home/rl_sc_open", GOLD_LID).resize((388, 259), Image.LANCZOS))
    # the satin a tone deeper and redder, as the enamel is
    m = soft(enamel(a, [(194, 21, 12)]), 0.6)[..., None]
    rgb = a[..., :3]
    a[..., :3] = rgb * (1 - m) + (255 * (rgb / 255) ** 1.18 * np.array([1.0, 0.72, 0.9])) * m
    return pic(a)


def lock():
    big = was("home/rl_sc_lock", GEAR)
    w, h = big.size
    cx, cy = 198, 192
    S = 4
    # the hole is covered by a small red shield in a gold rim, on it the star of the main screen's ribbon
    disc = Image.new("RGBA", (w * S, h * S))
    d = ImageDraw.Draw(disc)
    for r, c in ((87, "#5a2400"), (84, "#ffd75a"), (78, "#c97a12"), (74, "#3c0212")):
        d.ellipse([(cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S], fill=c)
    disc = disc.resize((w, h), Image.LANCZOS)
    y, x = np.mgrid[:h, :w].astype(float)
    a = arr(disc)
    r = np.hypot(x - cx, y - cy)
    glow = (np.clip(1 - np.hypot(x - cx, y - cy - 26) / 92, 0, 1) ** 0.8 * step(72 - r, 0, 2))[..., None]
    a[..., :3] = a[..., :3] * (1 - glow) + np.array([214, 16, 66]) * glow
    big.alpha_composite(pic(a))
    star = art("rb_star").resize((130, 122), Image.LANCZOS)
    dark = Image.new("RGBA", big.size, (40, 0, 10, 0))
    m = Image.new("L", big.size, 0)
    m.paste(star.getchannel("A"), (cx - 65, cy - 62))
    dark.putalpha(m.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2)))
    big.alpha_composite(dark, (0, 3))
    big.alpha_composite(star, (cx - 65, cy - 64))
    return big


def heap():
    """a heap of the ribbon's gold stars: the far ones dark, the near ones bright, no two turned alike"""
    W, H = 340, 150
    out = Image.new("RGBA", (W, H))
    star = art("rb_star")
    # x, y of the middle, how wide, the turn, how bright
    for x, y, w, turn, k in (
        (58, 88, 78, 24, 0.62), (282, 88, 80, -20, 0.62), (112, 62, 82, -14, 0.7), (228, 60, 84, 18, 0.7), (170, 46, 88, 4, 0.78),
        (34, 122, 84, -30, 0.8), (306, 122, 84, 34, 0.8), (88, 104, 92, 12, 0.92), (252, 104, 92, -12, 0.92), (142, 88, 92, -24, 1.0), (200, 90, 94, 26, 1.0), (170, 122, 104, 2, 1.0),
    ):
        s = star.resize((w, round(w * star.height / star.width)), Image.LANCZOS).rotate(turn, Image.BICUBIC, expand=True)
        a = arr(s)
        # what lies deeper is in the box's brown shade: its whites go to amber, not to grey
        d = (1 - k) / 0.4
        a[..., :3] = 255 * (a[..., :3] / 255) ** (1 + d * np.array([0.3, 0.8, 1.2])) * (1 - d * np.array([0.12, 0.36, 0.72]))
        s = pic(a)
        at = (round(x - s.width / 2), round(y - s.height / 2))
        dark = Image.new("RGBA", out.size, (70, 22, 0, 0))
        m = Image.new("L", out.size, 0)
        m.paste(s.getchannel("A"), at)
        dark.putalpha(m.filter(ImageFilter.GaussianBlur(4)).point(lambda v: round(v * 0.75)))
        out.alpha_composite(dark, (0, 0))
        layer = Image.new("RGBA", out.size)
        layer.paste(s, at)
        out.alpha_composite(layer)
    return out


def honey_front():
    """the same wall of the white and honey chest: its own box from the lower edge of the opening on"""
    im = art("rl_sc_box")
    return im.crop((0, 103, im.width, im.height))


if __name__ == "__main__":
    for name, make in (("box", box), ("front", front), ("lid", lid), ("open", opened), ("heap", heap), ("lock", lock)):
        im = make()
        im.save(HOME / f"rl_sc_{name}.png", optimize=True)
        print(name, im.size)
    honey_front().save(ART / "rl_sc_front.png", optimize=True)
