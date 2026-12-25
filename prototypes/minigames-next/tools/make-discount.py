# The satin ribbon of a won video's buttons: python3 tools/make-discount.py   (numpy, Pillow)
# It reads the picture as it was at the commit WAS, so it can be run again, and writes art/home/rl_sc_btn2.png.
import io
import pathlib
import subprocess

import numpy as np
from PIL import Image, ImageFilter

ART = pathlib.Path(__file__).resolve().parent.parent / "art/home"
WAS = "e2b9268c"
SATIN = [(0, "#24020f"), (0.2, "#560722"), (0.45, "#960f36"), (0.68, "#cc2450"), (0.86, "#f0607e"), (1, "#ffd0d6")]


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i : i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


def on(v):
    return np.clip(v, 0, 1)


def blur(k, px):
    return np.asarray(Image.fromarray(np.uint8(on(k) * 255)).filter(ImageFilter.GaussianBlur(px))) / 255


def was(name):
    raw = subprocess.run(["git", "show", f"{WAS}:./{name}.png"], cwd=ART, check=True, capture_output=True).stdout
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)


def save(a, name):
    a = np.clip(a, 0, 255)
    a[a[..., 3] < 1] = 0
    im = Image.fromarray(np.uint8(a))
    if a[..., 3].min() == 255:
        im = im.convert("RGB")
    im.save(ART / f"{name}.png", optimize=True)


def dye(a, stops, gain, k=1.0):
    """what is blue takes the colours of `stops`, each spot as light as it was"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    blue = blur(on((b - r * 1.08 - 5) / 16), 0.6) * k
    v = (0.2 * r + 0.42 * g + 0.38 * b) / 255
    a[..., :3] = a[..., :3] * (1 - blue[..., None]) + ramp(on(v * gain), stops) * blue[..., None]
    return a


def ribbon():
    save(dye(was("rl_sc_btn2"), SATIN, 1.16), "rl_sc_btn2")


if __name__ == "__main__":
    ribbon()
