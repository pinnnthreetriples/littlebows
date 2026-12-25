# The won coupon of «Барабаны»: python3 tools/make-coupon.py   (numpy, Pillow). Everything is cut from the app's own voucher (art/sk_coupon.png, the gift of the days in a row), so it
# is the same paper wherever the player meets it. What it makes, in art/home/ (their places: src/design/parts/reelsCoupon.ts):
#   rl_cu_body: the voucher whole; rl_cu_a, _b, _c: the three pieces it was torn into, each in its own box (printed: where its middle stands in the whole); rl_cu_back: what is seen of
#   its upper half as that is folded down: the bare back with a star; rl_cu_seal: the seal: the clockwork's gear with a gold star, on two ribbons
import pathlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from relief import blur, on, smooth

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
WIDE = 1000  # units of the stage the voucher is wide
FINE = 1.36  # px of these pictures a unit: a third more than the finest screen shows of it


def pic(name):
    return Image.open(ART / f"{name}.png").convert("RGBA")


def to(im, w, h):
    return im.convert("RGBa").resize((round(w), round(h)), Image.LANCZOS).convert("RGBA")


def save(im, name):
    im.save(ART / "home" / f"{name}.png", optimize=True)
    print(name, im.size, [round(v / FINE, 1) for v in im.size])


def tear(h, seed, slant):
    """where the paper tore, px from its own middle line, a value a row: a slow wander, coarse teeth, fine ones"""
    r, y = np.random.default_rng(seed), np.arange(h)
    out = slant * (y / h - 0.5)
    for step, far in ((150, 26), (52, 15), (19, 7), (7, 3)):
        at = np.arange(-1, h // step + 3) * step
        out = out + np.interp(y, at, r.uniform(-far, far, len(at)))
    return out


def pieces(whole):
    """three pieces: along each tear one side keeps a hem of the paper's bare cream, the other a thin one"""
    a = np.asarray(whole).astype(np.float32)
    h, w = a.shape[:2]
    x = np.arange(w)[None]
    cuts = [(w * 0.365 + tear(h, 5, 46))[:, None], (w * 0.665 + tear(h, 11, -52))[:, None]]
    hems = [(tear(h, 23, 0) * 0.35 + 21)[:, None], (tear(h, 31, 0) * 0.35 + 19)[:, None]]
    grain = np.random.default_rng(3).normal(0, 1, (h, w)).astype(np.float32)
    paper = np.array([255, 238, 208], np.float32) * (0.93 + 0.05 * blur(grain, 1.2) * 3)[..., None]
    for name, left, right in (("rl_cu_a", None, 0), ("rl_cu_b", 0, 1), ("rl_cu_c", 1, None)):
        c, mask, bare = a.copy(), np.ones((h, w), np.float32), np.zeros((h, w), np.float32)
        if left is not None:
            d = x - cuts[left]
            mask *= on(d + 0.5)
            bare = np.maximum(bare, on((7 + hems[left] * 0.25 - d) / 1.5))
        if right is not None:
            d = cuts[right] - x
            mask *= on(d + 0.5)
            bare = np.maximum(bare, on((hems[right] - d) / 1.5))
        # the printed skin ends over the hem: a thin shade under its edge
        lip = blur(bare, 4) * (1 - bare)
        c[..., :3] *= (1 - 0.45 * lip)[..., None]
        under = blur(1 - bare, 5) * bare
        c[..., :3] = c[..., :3] * (1 - bare[..., None]) + paper * (1 - 0.34 * under)[..., None] * bare[..., None]
        c[..., 3] *= mask
        im = Image.fromarray(np.uint8(np.clip(c, 0, 255)))
        box = im.getbbox()
        box = (max(0, box[0] - 3), 0, min(w, box[2] + 3), h)
        save(im.crop(box), name)
        print("   its middle, units from the whole one's:", round(((box[0] + box[2]) / 2 - w / 2) / FINE, 1))


def back(whole):
    """the upper half from behind, as it lies when it is folded down: the same outline, the bare satin, a frame, a star on it"""
    w, h = whole.size
    a = np.asarray(whole.crop((0, 0, w, h // 2)).transpose(Image.FLIP_TOP_BOTTOM)).astype(np.float32)
    h = a.shape[0]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    # inside the gold rim the print goes: plain satin, lozenges woven into it, light along its middle; the row of holes is shut (it lies on the other half)
    holes = Image.fromarray(np.uint8(a[..., 3] > 200) * 255)
    for f in (ImageFilter.MaxFilter, ImageFilter.MinFilter):
        for _ in range(8):
            holes = holes.filter(f(3))
    row = slice(round(w * 0.2), round(w * 0.27))
    low = h - round(40 * FINE)  # the rim under them is whole
    a[:low, row, 3] = np.maximum(a[:low, row, 3], np.asarray(holes)[:low, row])
    solid = Image.fromarray(np.uint8(a[..., 3] > 200) * 255)
    inner = solid.filter(ImageFilter.MinFilter(3))
    for _ in range(round(27 * FINE)):
        inner = inner.filter(ImageFilter.MinFilter(3))
    m = np.asarray(inner).astype(np.float32) / 255
    # the fold itself has no rim: the satin runs to it
    m[: round(30 * FINE)] = np.maximum(m[: round(30 * FINE)], m[round(34 * FINE)][None])
    m = blur(m, 1.0)
    woven = np.abs(((x / FINE + y / FINE) % 44) - 22) < 1.7
    woven |= np.abs(((x / FINE - y / FINE) % 44) - 22) < 1.7
    v = 0.62 + 0.38 * np.exp(-(((y / h - 0.42) / 0.36) ** 2))
    satin = np.stack([172 * v + 26 * woven, 6 * v + 30 * woven, 40 * v + 26 * woven], -1)
    a[..., :3] = a[..., :3] * (1 - m[..., None]) + satin * m[..., None]
    # an inner shade under the rim
    a[..., :3] *= (1 - 0.4 * (blur(1 - m, 7) * m))[..., None]
    im = Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    star = pic("rl_star")
    k = 0.74 * h
    star = to(star, k, k)
    im.alpha_composite(star, ((w - star.width) // 2, round(h * 0.45 - star.height / 2)))
    save(im, "rl_cu_back")


def dyed(im):
    """the ribbon's violet in the app's own, bluer one"""
    a = np.asarray(im).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    k = smooth(b - r * 0.75 - g, 0, 40)[..., None]
    v = (0.3 * r + 0.7 * b)[..., None]
    a[..., :3] = a[..., :3] * (1 - k) + v * np.array([0.5, 0.3, 1.08]) * k
    return Image.fromarray(np.uint8(np.clip(a, 0, 255)))


def seal():
    s = round(340 * FINE)
    sheet = Image.new("RGBA", (s, round(s * 1.06)))
    # two ribbons, their tails down and aside
    for name, turn, x in (("rb_tail_l_epic", 58, 0.33), ("rb_tail_r_epic", -58, 0.67)):
        t = dyed(pic(name))
        t = to(t, 205 * FINE, 205 * FINE * t.height / t.width).rotate(turn, Image.BICUBIC, expand=True)
        sheet.alpha_composite(t, (round(s * x - t.width / 2), round(s * 0.7 - t.height / 2)))
    gear, star = to(Image.open(ART / "home/rl_wd_gear.png").convert("RGBA"), 244 * FINE, 244 * FINE), pic("rl_star")
    # in place of its ruby: a well of dark ruby, the star in it
    c = gear.width / 2
    y, x = np.mgrid[0 : gear.height, 0 : gear.width].astype(np.float32)
    d = np.hypot(x - c, y - c) / FINE
    a = np.asarray(gear).astype(np.float32)
    well = on((41 - d) / 1.4)[..., None]
    a[..., :3] = a[..., :3] * (1 - well) + np.stack([70 - d * 0.6, d * 0, 26 - d * 0.2], -1) * well
    gear = Image.fromarray(np.uint8(np.clip(a, 0, 255)))
    star = to(star, 112 * FINE, 112 * FINE)
    at = (round((s - gear.width) / 2), round(s * 0.40 - c))
    shade = Image.new("RGBA", sheet.size)
    shade.paste((8, 2, 34, 255), (at[0], at[1] + round(5 * FINE)), gear.getchannel("A").point(lambda v: v * 0.6))
    sheet.alpha_composite(shade.filter(ImageFilter.GaussianBlur(4 * FINE)))
    sheet.alpha_composite(gear, at)
    sheet.alpha_composite(star, (round((s - star.width) / 2), round(s * 0.40 - star.height * 0.51)))
    save(sheet, "rl_cu_seal")


if __name__ == "__main__":
    src = pic("sk_coupon")
    whole = to(src, WIDE * FINE, WIDE * FINE * src.height / src.width)
    whole = whole.crop((0, 0, whole.width, whole.height // 2 * 2))
    save(whole, "rl_cu_body")
    pieces(whole)
    back(whole)
    seal()
