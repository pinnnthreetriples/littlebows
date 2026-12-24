# The last touch on two pictures of «Барабаны» that looked softer than what stands beside them (art/home): python3 tools/make-crisp.py
# The arch: a light sharpening of its gold, its lamps' rings and the word, not of the drapes under it. The glove that snaps its fingers: deeper violet folds in the silk, then the same.
# Each picture once: it carries the mark `crisp`; after make-home.py, home_theatre.py or make-glove.py have painted it anew run this again. numpy and Pillow only.
import pathlib

import numpy as np
from PIL import Image
from PIL.PngImagePlugin import PngInfo

HOME = pathlib.Path(__file__).resolve().parent.parent / "art" / "home"


def on(x):
    return np.clip(x, 0, 1)


def smooth(x, a, b):
    t = on((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def blurred(c, r):
    n = int(3 * r + 1)
    k = np.exp(-0.5 * (np.arange(-n, n + 1) / r) ** 2)
    for _ in range(2):
        c = np.pad(c, ((n, n), (0, 0)), "edge")
        c = sum(w * c[i : len(c) - 2 * n + i] for i, w in enumerate(k / k.sum())).T
    return c


def sharp(a, r, k, least, where=1.0):
    """more of what differs from its surroundings (weighed by what is there: no light rim round the picture's own edge), the light of it only: no colour fringes; `least`: grain is left alone"""
    al = a[..., 3] / 255
    lum = a[..., :3] @ [0.299, 0.587, 0.114]
    near = blurred(lum * al, r) / np.maximum(blurred(al, r), 1e-3)
    d = (lum - near) * (al > 0.02)
    d = np.sign(d) * np.maximum(np.abs(d) - least, 0)
    a[..., :3] = np.clip(a[..., :3] + (d * k * where)[..., None], 0, 255)


def silk(a):
    """the folds of the silk: a curve that lets its lights stand and draws its shades down into violet"""
    c = a[..., :3]
    lum = c @ [0.299, 0.587, 0.114]
    chroma = c.max(-1) - c.min(-1)
    white = (1 - smooth(chroma, 70, 104)) * smooth(lum, 70, 110) * (c[..., 2] >= c[..., 0] - 26)
    # the cuff begins at three quarters of the height
    white = white * (1 - smooth(np.mgrid[0:a.shape[0], 0:a.shape[1]][0] / a.shape[0], 0.735, 0.76))
    at = [70, 120, 165, 200, 226, 243, 255]
    to = np.array([[52, 34, 112], [92, 74, 160], [132, 114, 190], [172, 156, 220], [212, 200, 243], [243, 238, 253], [255, 253, 255]], float)
    dyed = np.stack([np.interp(lum, at, to[:, i]) for i in range(3)], -1)
    a[..., :3] = c + (dyed - c) * (white * 0.85)[..., None]


def crisp(name, paint):
    p = HOME / f"{name}.png"
    i = Image.open(p)
    if "crisp" in i.info:
        return
    a = np.asarray(i.convert("RGBA"), float).copy()
    paint(a)
    done = PngInfo()
    for k, v in i.info.items():
        if isinstance(v, str):
            done.add_text(k, v)
    done.add_text("crisp", "1")
    b = np.uint8(np.clip(a, 0, 255) + 0.5)
    b[b[..., 3] < 1] = 0
    Image.fromarray(b).save(p, optimize=True, pnginfo=done)
    print(name, i.size, p.stat().st_size)


def arch(a):
    c = a[..., :3]
    # the cloth of the drapes and the enamel are blue: what is gold, ruby or a lamp is not
    blue = smooth(c[..., 2] - c[..., 0], 10, 40)
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]].astype(float)
    # the drapes' fringe hangs under the band, outside the counter
    drape = smooth(y, 240, 262) * (np.minimum(x, a.shape[1] - 1 - x) < 214)
    sharp(a, 1.2, 1.0, 3, (1 - blue) * (1 - 0.8 * drape))


def glove(a):
    silk(a)
    # it is shown at two thirds of this size: one of its px there is one and a half here
    sharp(a, 1.5, 0.6, 1.5)


if __name__ == "__main__":
    for n in ("rl_top", "rl_sc_arch"):
        crisp(n, arch)
    for n in ("rl_gv_a", "rl_gv_b"):
        crisp(n, glove)
