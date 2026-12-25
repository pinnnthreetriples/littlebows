# The light «Барабаны» in one key, after make-champagne.py: python3 tools/make-honey.py [bars] [frames] [button] [desk]   (numpy, Pillow, scipy)
# bars: the stones of the crests, the bars and the console wholly honey. frames: the rubies of the win's and
# the fourth reel's frames; button: the cream arrow, the stone's deeper heart. desk: the violet signs, the lamps' slot. It reads the pictures as they were at the commit WAS, so it can be run again.
import io
import pathlib
import subprocess
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
WAS = "b66e2cfa9"
HONEY = ["#5e2e06", "#b4701a", "#eab652", "#ffdf92", "#fff8dc"]


def was(name):
    raw = subprocess.run(["git", "show", f"{WAS}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)


def save(a, name):
    Image.fromarray(np.uint8(np.clip(a, 0, 255))).save(ART / f"{name}.png", optimize=True)


def ramp(v, colors, stops):
    return np.stack([np.interp(v, stops, [int(c[i:i + 2], 16) for c in colors]) for i in (1, 3, 5)], -1)


def on(v):
    return np.clip(v, 0, 1)


def lay(a, new, k):
    k = k[..., None]
    a[..., :3] = a[..., :3] * (1 - k) + new * k


def rgb(a):
    return a[..., 0], a[..., 1], a[..., 2]


def honey(a, k):
    """what `k` covers in the stone's colours, its own light and dark stretched over all of them"""
    r, g, b = rgb(a)
    v = (r * 0.62 + g * 0.75 + b * 0.35) / 255
    lo, hi = np.percentile(v[k > 0.5], [4, 97])
    lay(a, ramp(np.clip((v - lo) / (hi - lo), 0, 1.05), HONEY, [0, 0.3, 0.58, 0.84, 1.02]), k)


def reddish(a, much=1.45):
    """red, or pink: more blue in it than gold has"""
    r, g, b = rgb(a)
    red = on((r - g * much - 14) / 30) * on((b - g * 0.62 + 8) / 16) * on((r - b * 1.12) / 16)
    return on(red + on((b - g * 0.86) / 14) * on((r - g * 1.08) / 14))


def bars():
    """the crests, the bars and the console: their stones wholly honey"""
    for name in ("rl_crest", "rl_row_i", "rl_base"):
        a = was(name)
        k = reddish(a)
        if name == "rl_base":
            k[int(len(k) * 0.32):] = 0  # the two stones at its corners
        r, g, b = rgb(a)
        lay(a, ramp((r * 0.8 + g * 0.5 + b * 0.3) / 255, HONEY, [0, 0.3, 0.63, 0.98, 1.38]), k)
        save(a, name)


def rubies(*names):
    for name in names:
        a = was(name)
        r, g, b = rgb(a)
        k = on((r - g * 2 - 14) / 30) * on((b - g * 0.62 + 8) / 16) * on((r - b * 1.12) / 16)
        honey(a, on(blur(k, 0.7) * 1.4))
        save(a, name)


def frames():
    rubies("rl_w_frame", "rl_tn_top", "rl_tn_low")


def button():
    a = was("rl_arrow")
    r, g, b = rgb(a)
    v = (0.3 * r + 0.59 * g + 0.11 * b) / 255
    lay(a, ramp(v, ["#3a1804", "#5e2e06", "#e8b95c", "#ffdf92", "#fff8dc", "#ffffff"], [0, 0.16, 0.36, 0.55, 0.78, 1]), on((a[..., 3] - 200) / 50))
    save(a, "rl_arrow")
    a = was("rl_gem")
    h, w = a.shape[:2]
    y, x = np.mgrid[:h, :w]
    lay(a, a[..., :3] * [0.62, 0.46, 0.28], np.exp(-((np.hypot(x - w / 2, y - h / 2) / (w / 2) / 0.6) ** 4)) * 0.62)
    save(a, "rl_gem")


def desk():
    a = was("rl_plate")
    y = np.mgrid[:a.shape[0], :a.shape[1]][0] / a.shape[0]
    lay(a, ramp(y, ["#3c1a05", "#5a2a08", "#7a3f10"], [0.1, 0.5, 0.95]), on((70 - a[..., :3].max(-1)) / 25))
    save(a, "rl_plate")
    for name in ("rl_i_plus", "rl_i_minus", "rl_i_fast", "rl_i_auto"):
        a = was(name)
        r, g, _ = rgb(a)
        lay(a, ramp(on((r - 40) / 150), ["#1c0c44", "#31156c", "#5a34a8"], [0, 0.6, 1]), on((r - g * 1.9 - 10) / 30))
        save(a, name)


if __name__ == "__main__":
    for job in sys.argv[1:] or ["bars", "frames", "button", "desk"]:
        {"bars": bars, "frames": frames, "button": button, "desk": desk}[job]()
