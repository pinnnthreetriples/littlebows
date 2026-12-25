# The gold of the reels' frames in the lacquer of the whole app: python3 tools/make-lacquer.py [frames]   (numpy, Pillow, scipy; the metal: relief.py).
# These pictures have no painter of their own from the first line on (they were cut, carved and regraded over many rounds), so each is taken as it was in the commit WAS and
# only its metal is laid anew: the small scratches of the chasing are drawn together, the round of every scroll is read out of its light and shone upon, amber in its hollows instead
# of brown. The rubies, the enamel and the silk stay.
# It writes art/home/rl_w_frame, rl_tn_*, rl_crest, art/rl_gear_*.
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
    for k, v in marks.get(name, {}).items():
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




def frames():
    """the frame of a winning place, of the last reel; the ornament on the great columns of a wide screen; the gears of the counter"""
    for name in ("home/rl_w_frame", "home/rl_tn_top", "home/rl_tn_low", "home/rl_tn_side", "home/rl_crest", "rl_gear_g", "rl_gear_c"):
        a = was(name)
        k = metal(a) * smooth(a[..., 3] / 255, 0.02, 0.2)
        # the frame of a place is drawn at two and a half times its size on the screen: its scrolls are read that much coarser
        put(lacquer(a, k, 2.6, 0.15, 0.8, 18, 0.6, line=2.4, deep=0.36) if name.endswith("rl_w_frame") else lacquer(a, k), name)


if __name__ == "__main__":
    for part in sys.argv[1:] or ["frames"]:
        globals()[part]()
