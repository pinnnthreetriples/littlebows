# The two cards of the launch's magic («Барабаны», games/reels/magic.ts), cut from their big paintings: python3 tools/make-cards.py <folder with p_card_star.png, p_card_back.png>
# The empty edge goes, both get one shape (5:7) and one size, the fringe of the cut-out takes the gold beside it, a dark line round the card keeps it off the light it flies in.
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

SRC, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parent.parent / "art" / "home"
W, H, PAD = 214, 300, 4
INK = np.array([22, 8, 52.0])

for name, out in (("p_card_star", "rl_cd_star"), ("p_card_back", "rl_cd_back")):
    a = np.asarray(Image.open(SRC / f"{name}.png").convert("RGBA")).astype(np.float64)
    solid = a[..., 3] > 200
    ys, xs = np.where(solid.mean(1) > 0.2)[0], np.where(solid.mean(0) > 0.2)[0]
    a = a[ys[0] : ys[-1] + 1, xs[0] : xs[-1] + 1]
    # under a half-clear edge stands the colour of the nearest whole place
    solid = a[..., 3] > 250
    at = edt(~solid, return_distances=False, return_indices=True)
    rgb = a[..., :3][at[0], at[1]]
    im = Image.fromarray(np.dstack([rgb, a[..., 3]]).clip(0, 255).astype(np.uint8), "RGBA").resize((W, H), Image.LANCZOS)
    c = np.zeros((H + 2 * PAD, W + 2 * PAD, 4))
    c[PAD:-PAD, PAD:-PAD] = np.asarray(im)
    al = c[..., 3:] / 255
    # as small as it flies the carving is only noise: a little more light and dark in it, a little more colour
    rgb = c[..., :3]
    mean = rgb.mean(-1, keepdims=True)
    rgb = (mean + (rgb - mean) * 1.12 - 128) * 1.1 + 134
    line = (blur(np.where(al[..., 0] > 0.5, 1.0, 0.0), 1.6) * 2.2).clip(0, 1)[..., None]
    whole = al + line * (1 - al)
    rgb = (rgb.clip(0, 255) * al + INK * line * (1 - al)) / np.maximum(whole, 1e-6)
    Image.fromarray(np.dstack([rgb, whole[..., 0] * 255]).clip(0, 255).astype(np.uint8), "RGBA").save(OUT / f"{out}.png", optimize=True)
    print(out, (OUT / f"{out}.png").stat().st_size)
