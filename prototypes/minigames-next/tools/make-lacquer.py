# The gold of the reels' arch and frames in the lacquer of the whole app: python3 tools/make-lacquer.py [arch frames ...]   (numpy, Pillow, scipy; the metal: relief.py).
# These pictures have no painter of their own from the first line on (they were cut, carved and regraded over many rounds), so each is taken as it was in the commit WAS and
# only its metal is laid anew: the small scratches of the chasing are drawn together, the round of every scroll is read out of its light and shone upon, amber in its hollows instead
# of brown. The rubies, the enamel and the silk stay. `arch` also puts the lamps in bigger cups (reels.ts `arch.bulbs`: their middles), draws what their light adds (rl_lamp) and
# takes the word off its light: calm in rl_top, burning in rl_win, which lies over it when something is won. It writes art/home/rl_top, rl_sc_arch, rl_w_frame, rl_tn_*, rl_crest, art/rl_lamp, rl_win, rl_gear_*.
import importlib.util
import io
import pathlib
import subprocess
import sys

import numpy as np
from PIL import Image
from PIL.PngImagePlugin import PngInfo
from scipy import ndimage as nd

from relief import GOLD, on, ramp, smooth

HERE = pathlib.Path(__file__).resolve().parent
ART = HERE.parent / "art"
HOME = ART / "home"
WAS = "0fcb13fa0"
spec = importlib.util.spec_from_file_location("theatre", HERE / "home_theatre.py")
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
blur = nd.gaussian_filter
HOT = np.array([255, 253, 230.0])


marks = {}


def was(name):
    raw = subprocess.run(["git", "show", f"{WAS}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    im = Image.open(io.BytesIO(raw))
    # what says that home_theatre.py and make-crisp.py have been over it: they do it once
    marks[name] = {k: v for k, v in im.info.items() if isinstance(v, str)}
    return np.asarray(im.convert("RGBA")).astype(float)


def put(a, name):
    b = np.uint8(np.clip(a, 0, 255) + 0.5)
    b[b[..., 3] < 1] = 0
    info = PngInfo()
    for k, v in marks.get(name.replace("rl_sc_arch", "rl_top"), {}).items():
        info.add_text(k, v)
    Image.fromarray(b).save(ART / f"{name}.png", optimize=True, pnginfo=info)
    print(name, b.shape[1::-1], (ART / f"{name}.png").stat().st_size // 1024, "KiB")


def light(a):
    return (0.35 * a[..., 0] + 0.55 * a[..., 1] + 0.1 * a[..., 2]) / 255


def metal(a):
    """how much of a px is gold: red well over blue, green not far under red"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return on((r - b * 1.18 - 8) / 34) * on((g - r * 0.36) / (r * 0.12 + 4))


def calm(l, k, wide, step):
    """the light of the metal without its scratches: what differs little from its neighbours goes to their middle, every edge stands (a bilateral, `wide` px, `step`: what is an edge)"""
    n = int(np.ceil(2 * wide))
    out, sum_ = np.zeros_like(l), np.zeros_like(l)
    for dy in range(-n, n + 1):
        for dx in range(-n, n + 1):
            q = np.roll(l, (dy, dx), (0, 1))
            w = np.roll(k, (dy, dx), (0, 1)) * np.exp(-(dx * dx + dy * dy) / (2 * wide * wide) - ((q - l) / step) ** 2 / 2)
            out += q * w
            sum_ += w
    return np.where(sum_ > 1e-3, out / np.maximum(sum_, 1e-3), l)


def lacquer(a, k, wide=1.6, step=0.13, lift=0.86, near=7.0, shine=0.34, stops=GOLD, line=1.0, deep=0.2):
    """`k`: how much of each px is metal. Its light is levelled over `near` px (no scroll is dark as a whole), stretched, and given the hard bright line lacquer has"""
    l = calm(light(a), k, wide, step)
    m = np.maximum(blur(k, near), 0.03)
    mid = blur(l * k, near) / m
    dev = np.sqrt(np.maximum(blur((l - mid) ** 2 * k, near * 1.4) / np.maximum(blur(k, near * 1.4), 0.03), 0.0025))
    v = 0.6 - deep / 5 + deep * np.tanh((l - mid) / dev * 0.72) + 0.42 * (l - 0.5)
    v = on(v) ** lift
    c = ramp(v, stops)
    # the line of light on what is roundest
    fine = blur(v, 0.7 * line) - blur(v, 2.6 * line)
    c = c + (HOT - c) * (shine * smooth(fine, 0.03, 0.12) * smooth(v, 0.6, 0.86))[..., None]
    o = a.copy()
    o[..., :3] = a[..., :3] * (1 - k[..., None]) + c * k[..., None]
    return o


# ---- the arch ----
CUP, GLASS = 24.0, 18.6  # units: a glass of 12.4 px on a screen 390 wide
WORD = (404, 88, 764, 206)  # where the letters and their red glass lie (reels.ts `arch.sign`: its middle)


def regions(a):
    """the word with its red glass, the silk of the drapes, the three rubies"""
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(float)
    word = smooth(x, 418, 432) * smooth(752 - x, 0, 14) * smooth(y, 94, 102) * smooth(199 - y, 0, 8)
    word = word * np.maximum(smooth(x + (y - 110) * -0.32, 422, 432) * smooth(1169 - x + (y - 110) * -0.32, 422, 432), 0)
    e = np.minimum(x, w - 1 - x)
    _, low = T.band_edges(x)
    silk = smooth(y, 244, 252) * smooth(e, 20, 30) * (1 - smooth(e, 203, 209)) * (y > low + 6)
    gems = np.zeros((h, w))
    for lx, ly, rx, ry in [(581.5, 67, 35, 38), (235, 105.5, 18, 18), (934, 105.5, 18, 18)]:
        gems = np.maximum(gems, smooth((1 - np.hypot((x - lx) / rx, (y - ly) / ry)) * rx, 0, 2))
    return word, silk, gems


def lamp(a, x, y, S):
    """a big lamp that is out, its middle at 0: a lacquered cup, in it a round of frosted amber glass that keeps the light of the hall"""
    q = np.hypot(x, y)
    T.drop(a, on((CUP - q) * S), S, 0.8, 2.6, 2.2, 0.75)
    h = T.dome(q - (CUP - 2.9), 2.9) * 1.5
    v = T.lit(h * S, 0.8, 0.75, 14)
    T.lay(a, on((CUP - q) * S * 0.7), ramp(on(v * 0.86 + 0.16), GOLD))
    T.lay(a, on((GLASS + 1.0 - q) * S * 0.6), np.array([92, 34, 0.0]))
    z = np.sqrt(np.maximum(1 - (q / GLASS) ** 2, 0))
    v = 0.16 + 0.5 * z**1.6 + 0.34 * on((0.5 * x + y) / GLASS) * (q / GLASS) ** 3
    c = ramp(on(v), [(0, "#4a1a00"), (0.3, "#9a4704"), (0.52, "#d27a12"), (0.74, "#f2a838"), (0.9, "#ffd27c"), (1, "#fff0c4")])
    c = c + (np.array([255, 250, 232]) - c) * on(np.exp(-(((x + 6.0) / 4.6) ** 2 + ((y + 7.6) / 3.0) ** 2)) * 0.9)[..., None]
    T.lay(a, on((GLASS - q) * S * 0.7), c)


def lit_lamp():
    """what its light adds: the white heart, the warm glass, a halo of the app's amber (#ffaa28) about 3.4 lamps wide"""
    S, n = 4, 144
    a, x, y = T.canvas(n, n, S)
    q = np.hypot(x, y)
    glass = smooth(GLASS + 0.9 - q, 0, 2.0)
    c = glass[..., None] * ramp(on(1 - q / GLASS), [(0, "#a84800"), (0.14, "#ee8c10"), (0.34, "#ffbe3a"), (0.58, "#ffe690"), (0.8, "#fffadc"), (1, "#fffef4")])
    R = GLASS * 3.4
    halo = 0.6 * np.exp(-((q / (GLASS * 1.5)) ** 2)) + 0.34 * np.exp(-((q / (GLASS * 2.3)) ** 2))
    halo = halo * smooth(R + 6 - q, 0, 30)
    c = np.maximum(c, halo[..., None] * np.array([255, 158, 34.0]))
    k = c.max(-1) / 255
    a[..., 3] = on(k) * 255
    a[..., :3] = c / np.maximum(k, 1e-4)[..., None]
    T.save(a, "rl_lamp", (144, 144))


def arch():
    a = was("home/rl_top")
    h, w = a.shape[:2]
    word, silk, gems = regions(a)
    al = a[..., 3] / 255
    lamps = np.zeros((h, w))
    y, x = np.mgrid[0:h, 0:w].astype(float)
    for lx, ly in T.LAMPS:
        lamps = np.maximum(lamps, smooth(T.CUP + 2 - np.hypot(x - lx, y - ly), 0, 2))
    k = metal(a) * (1 - word) * (1 - silk) * (1 - lamps) * (1 - gems)
    b = lacquer(a, k)
    # the fringe and the gold hem of the drapes: silk, not metal
    s = metal(a) * silk * (1 - word)
    l = light(a)
    c = ramp(on((l - 0.06) * 1.22), [(0, "#4a1a02"), (0.2, "#8c4404"), (0.42, "#d07c08"), (0.62, "#f7ab14"), (0.82, "#ffd84e"), (1, "#fff3b0")])
    b[..., :3] = b[..., :3] * (1 - s[..., None]) + c * s[..., None]
    # the lamps
    S = 4
    for lx, ly in T.LAMPS:
        x0, y0, n = int(lx) - 32, int(ly) - 32, 66
        box = [slice(max(0, y0), y0 + n), slice(max(0, x0), min(w, x0 + n))]
        p = b[box[0], box[1]]
        big = np.repeat(np.repeat(p, S, 0), S, 1)
        yy, xx = np.mgrid[0 : big.shape[0], 0 : big.shape[1]].astype(float)
        lamp(big, (xx + 0.5) / S - 0.5 + box[1].start - lx, (yy + 0.5) / S - 0.5 + box[0].start - ly, S)
        big[..., :3] *= big[..., 3:] / 255
        q = big.reshape(p.shape[0], S, p.shape[1], S, 4).mean((1, 3))
        q[..., :3] /= np.maximum(q[..., 3:] / 255, 1 / 255)
        b[box[0], box[1]] = q
    b[al < 1 / 255] = 0
    b = np.clip(b, 0, 255)
    sign(b, word)
    put(T.bare(b), "home/rl_sc_arch")
    lit_lamp()


def sign(b, word):
    """the word: calm in the arch (its light is low, the red glass behind it deep), and a picture of the same place as it burns: hot letters, live ruby, a halo that spills over its frame"""
    x0, y0, x1, y1 = WORD
    box = (slice(y0, y1), slice(x0, x1))
    a, k = b[box].copy(), word[box]
    letters = metal(a) * k
    red = on((a[..., 0] - 1.9 * a[..., 1]) / 40) * k * (1 - letters)
    l = light(a)
    v = calm(l, letters, 1.3, 0.16)
    low = a.copy()
    # at rest: gold in the evening light, a cool sheen over its upper edge
    c = ramp(on(v * 1.02 - 0.03), GOLD)
    low[..., :3] = low[..., :3] * (1 - letters[..., None]) + c * np.array([0.98, 0.94, 0.98]) * letters[..., None]
    low[..., :3] *= (1 - 0.3 * red)[..., None]
    b[box] = low
    # with a win: white-hot in the middle of every stroke
    core = blur(letters, 2.2) ** 2
    c = ramp(on(0.2 + 0.8 * v + 0.06 * core), GOLD)
    c = c + (np.array([255, 253, 222]) - c) * (0.72 * smooth(core, 0.62, 1.0) * smooth(v, 0.3, 0.8))[..., None]
    halo = on(1.25 * blur(letters, 5) + 0.9 * blur(letters, 13))
    under = a[..., :3] * (1 + 0.8 * red[..., None]) + np.array([190, 46, 10]) * (halo * red)[..., None]
    under = under + (np.array([255, 140, 30]) - under) * (0.55 * on(blur(letters, 2.6) * 1.2) * k)[..., None]
    rgb = under * (1 - letters[..., None]) + c * letters[..., None]
    # round the red glass only the glow is left: over the scrolls and the crown's foot
    glow = np.array([255, 158, 44.0])
    seen = np.maximum(k, 0)
    out = seen + 0.66 * halo * (1 - seen)
    rgb = np.where(out[..., None] > 1e-3, (rgb * seen[..., None] + glow * (0.66 * halo * (1 - seen))[..., None]) / np.maximum(out, 1e-3)[..., None], 0)
    e = np.minimum(np.minimum(np.arange(x1 - x0)[None, :], (x1 - x0 - 1 - np.arange(x1 - x0))[None, :]), np.minimum(np.arange(y1 - y0), y1 - y0 - 1 - np.arange(y1 - y0))[:, None])
    put(b, "home/rl_top")
    put(np.dstack([rgb, on(out * smooth(e, 0, 12)) * (b[box][..., 3] / 255) * 255]), "rl_win")


def frames():
    """the frame of a winning place, of the last reel; the ornament on the great columns of a wide screen; the gears of the counter"""
    for name in ("home/rl_w_frame", "home/rl_tn_top", "home/rl_tn_low", "home/rl_tn_side", "home/rl_crest", "rl_gear_g", "rl_gear_c"):
        a = was(name)
        k = metal(a) * smooth(a[..., 3] / 255, 0.02, 0.2)
        # the frame of a place is drawn at two and a half times its size on the screen: its scrolls are read that much coarser
        put(lacquer(a, k, 2.6, 0.15, 0.8, 18, 0.6, line=2.4, deep=0.36) if name.endswith("rl_w_frame") else lacquer(a, k), name)


if __name__ == "__main__":
    for part in sys.argv[1:] or ["arch", "frames"]:
        globals()[part]()
