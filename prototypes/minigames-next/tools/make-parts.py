# The clockwork of «Барабаны» in pieces: python3 tools/make-parts.py   (numpy, Pillow). It cuts rl_wd_gear, rl_ct_gear1, rl_ct_rim and rl_wd_dial, so that a gear and
# the dial can be put together and come apart. All in art/, each piece with its own middle in the middle of the picture unless it says otherwise:
#   rl_pt_rim, rl_pt_side: a quarter of the toothed rim (three teeth, up) and of its side; rl_pt_dial: a quarter of the dial. Turned by 90 degrees four times they close.
#   rl_pt_band: the upper half of the enamel ring; rl_pt_ring1: the crowned gear's ring with diamonds; rl_pt_hub: the honey stone in its collar; rl_pt_crown
#   rl_pt_screw: a gold screw; rl_pt_blade: a leaf of the shutter in the dial, its point down in the dial's middle
import pathlib

import numpy as np
from PIL import Image

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
GOLD = [(0, "#5a2a06"), (0.3, "#b06a14"), (0.55, "#f0a818"), (0.8, "#ffd25a"), (1, "#fff3c4")]
IVORY = [(0, "#c9a56a"), (0.3, "#ead6ac"), (0.7, "#f8edd2"), (1, "#fffdf6")]
# radii in the plain gear's picture, 560 px wide: the enamel's outer edge, the collar's; how much smaller the stone is made, so that there is more enamel
OUT, COLLAR, HUB = 160, 118, 0.84


def read(name):
    return np.asarray(Image.open(ART / f"{name}.png").convert("RGBA")).astype(float)


def polar(h, w, cx, cy):
    y, x = np.mgrid[0:h, 0:w] + 0.5
    return np.hypot(x - cx, y - cy), np.degrees(np.arctan2(x - cx, cy - y)), x, y


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


def save(name, a):
    """cut to what is seen; prints where its picture's middle was, a share of the new size"""
    seen = a[..., 3] > 4
    ys, xs = np.where(seen.any(1))[0], np.where(seen.any(0))[0]
    y0, y1, x0, x1 = max(0, ys[0] - 2), min(a.shape[0], ys[-1] + 3), max(0, xs[0] - 2), min(a.shape[1], xs[-1] + 3)
    im = Image.fromarray(np.uint8(np.clip(a[y0:y1, x0:x1], 0, 255)))
    im.save(ART / f"{name}.png", optimize=True)
    return (x0, y0, x1 - x0, y1 - y0)


def anchor(name, box, cx, cy):
    x, y, w, h = box
    print(f"{name}: {w}x{h}, anchor {(cx - x) / w:.4f} {(cy - y) / h:.4f}")


def quarter(name, src, inner):
    a = read(src)
    h, w = a.shape[:2]
    r, t, _, _ = polar(h, w, w / 2, h / 2)
    # an edge as soft as a pixel; two quarters overlap by one
    a[..., 3] *= np.clip((45 - np.abs(t)) * np.radians(1) * r + 1, 0, 1) * np.clip(r - inner + 0.5, 0, 1)
    anchor(name, save(name, a), w / 2, h / 2)


def look(a, x, y):
    """the picture between its pixels"""
    h, w = a.shape[:2]
    x, y = np.clip(x - 0.5, 0, w - 1.001), np.clip(y - 0.5, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = (x - i)[..., None], (y - j)[..., None]
    return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v


def ring(name, src, cx, cy, r0, r1, to0, to1, half):
    """the ring r0..r1 of a picture drawn as to0..to1, `half`: its upper half alone"""
    a, n = read(src), 2 * to1 + 8
    r, t, x, y = polar(n, n, n / 2, n / 2)
    q = (r0 + (np.clip(r, to0, to1) - to0) / (to1 - to0) * (r1 - r0)) / np.maximum(r, 1)
    o = look(a, cx + (x - n / 2) * q, cy + (y - n / 2) * q)
    o[..., 3] = 255 * np.clip(to1 - r + 0.5, 0, 1) * np.clip(r - to0 + 0.5, 0, 1)
    if half:
        o[..., 3] *= np.clip(n / 2 - y + 1, 0, 1)
    anchor(name, save(name, o), n / 2, n / 2)


def hub(name):
    a = read("rl_wd_gear")
    r, _, _, _ = polar(560, 560, 280, 280)
    a[..., 3] = 255 * np.clip(COLLAR - r + 0.5, 0, 1)
    c = COLLAR + 4
    im = Image.fromarray(np.uint8(a[280 - c:280 + c, 280 - c:280 + c]))
    im.save(ART / f"{name}.png", optimize=True)
    print(f"{name}: {2 * c}x{2 * c}, stands at {HUB} of it")


def crown(name):
    a = read("rl_ct_gear1")
    h, w = a.shape[:2]
    a[104:, :, 3] = 0
    a[:, np.abs(np.arange(w) - w / 2) > 90, 3] = 0
    anchor(name, save(name, a), w * 0.5007, h * 0.5586)


def screw(name, n=72, fine=4):
    r, _, x, y = polar(n * fine, n * fine, n * fine / 2, n * fine / 2)
    R = n * fine / 2 - fine
    u, dx, dy = r / R, (x - n * fine / 2) / R, (y - n * fine / 2) / R
    # a collar and a domed head, the lamp up on the left
    dome = 0.62 + 0.42 * (-dx * 0.6 - dy * 0.8) * u
    lip = 0.6 - 0.5 * (-dx * 0.6 - dy * 0.8)
    v = np.where(u > 0.8, 0.55 + 0.5 * (-dx * 0.6 - dy * 0.8), np.where(u > 0.72, lip * 0.35, dome))
    v += 0.5 * np.exp(-((dx + 0.28) ** 2 + (dy + 0.36) ** 2) / 0.02)
    s, c = np.sin(0.5), np.cos(0.5)
    across, along = dx * s + dy * c, dx * c - dy * s
    slot = (np.abs(across) < 0.13) & (np.abs(along) < 0.62)
    v = np.where(slot, 0.08 + 0.5 * (across > 0.07), v)
    a = np.dstack([ramp(np.clip(v, 0, 1), GOLD), 255 * np.clip((1 - u) * R / fine + 0.5, 0, 1)])
    Image.fromarray(np.uint8(np.clip(a, 0, 255))).resize((n, n), Image.LANCZOS).save(ART / f"{name}.png", optimize=True)


def blade(name, R=300, fine=3):
    """a sixth of a disc: gold along its edges, white enamel, a gold ray and a honey stone on it"""
    w, h = round(R * 1.02) * fine, R * fine
    y, x = np.mgrid[0:h, 0:w] + 0.5
    x, y = x / fine - w / fine / 2, R - y / fine
    r, t = np.hypot(x, y), np.degrees(np.arctan2(x, y))
    side = r * np.sin(np.radians(30 - np.abs(t)))  # how far from its nearer straight edge
    d = np.minimum(side, R - 4 - r)
    v = np.where(d < 11, 0.35 + 0.65 * np.sin(np.pi * np.clip(d / 11, 0, 1)), 0)
    img = ramp(np.clip(v, 0, 1), GOLD)
    enamel = ramp(np.clip(0.25 + r / R * 0.6 + np.clip((d - 11) / 26, 0, 0.3) - x / R * 0.3, 0, 1), IVORY)
    k = np.clip((d - 11) * 1.5, 0, 1)[..., None]
    img = img * (1 - k) + enamel * k
    img = img * (1 - 0.55 * np.exp(-((d - 12) / 2.2) ** 2)[..., None])
    # the ray: thin at the point, a drop at the end
    wide = np.clip((r - 70) / 26, 0, 5) * (r < 205)
    k = np.clip(wide - np.abs(x) + 0.5, 0, 1)[..., None]
    img = img * (1 - k) + ramp(np.clip(0.75 - x / 9, 0, 1), GOLD) * k
    out = np.dstack([img, 255 * np.clip(side + 1, 0, 1) * np.clip(R - 4 - r, 0, 1)])
    im = Image.fromarray(np.uint8(np.clip(out, 0, 255))).resize((w // fine, h // fine), Image.LANCZOS)
    stone = Image.open(ART / "rl_pt_hub.png").resize((64, 64), Image.LANCZOS)
    im.alpha_composite(stone, (im.width // 2 - 32, R - 222 - 32))
    im.save(ART / f"{name}.png", optimize=True)
    print(f"{name}: {im.size}, its point at the bottom")


quarter("rl_pt_rim", "rl_wd_gear", OUT - 3)
quarter("rl_pt_side", "rl_ct_rim", 96)
quarter("rl_pt_dial", "rl_wd_dial", 0)
ring("rl_pt_band", "rl_wd_gear", 280, 280, COLLAR + 2, OUT, round(COLLAR * HUB) - 6, OUT, True)
ring("rl_pt_ring1", "rl_ct_gear1", 551 * 0.5007, 635 * 0.5586, 108, 173, round(COLLAR * HUB) - 6, OUT, False)
hub("rl_pt_hub")
crown("rl_pt_crown")
screw("rl_pt_screw")
blade("rl_pt_blade")
