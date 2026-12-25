# The white glove that snaps its fingers over the last reel («Барабаны», games/reels/tenseFx.ts), cut from its two big paintings: python3 tools/make-glove.py <folder with p_glove_a.png, p_glove_b.png>
# Both keep one frame, so that the hand does not jump as the pictures change places; the silk is lifted from grey rose to white, a dark line keeps it off the light behind it.
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt
from scipy.ndimage import gaussian_filter as blur

SRC, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parent.parent / "art" / "home"
BOX, H, PAD = (296, 20, 850, 1210), 480, 5
W = round(H * (BOX[2] - BOX[0]) / (BOX[3] - BOX[1]))
INK = np.array([26, 10, 66.0])

for name, out in (("p_glove_a", "rl_gv_a"), ("p_glove_b", "rl_gv_b")):
    a = np.asarray(Image.open(SRC / f"{name}.png").convert("RGBA").crop(BOX)).astype(np.float64)
    # under a half-clear edge stands the colour of the nearest whole place
    solid = a[..., 3] > 250
    at = edt(~blur(solid.astype(float), 1.2).__gt__(0.98), return_distances=False, return_indices=True)
    rgb = a[..., :3][at[0], at[1]]
    # the silk (hardly any colour): white where it is light, violet in its folds
    grey = 1 - ((rgb.max(-1) - rgb.min(-1) - 34) / 26).clip(0, 1)
    light = rgb.mean(-1) / 255
    t = ((light - 0.42) / 0.44).clip(0, 1)[..., None]
    silk = np.array([112, 88, 176]) * (1 - t) ** 1.3 + np.array([255, 252, 255]) * (1 - (1 - t) ** 1.3)
    k = (grey * (light > 0.3))[..., None] * 0.85
    rgb = rgb * (1 - k) + silk * k
    im = Image.fromarray(np.dstack([rgb, a[..., 3]]).clip(0, 255).astype(np.uint8), "RGBA").resize((W, H), Image.LANCZOS)
    c = np.zeros((H + 2 * PAD, W + 2 * PAD, 4))
    c[PAD:-PAD, PAD:-PAD] = np.asarray(im)
    al = c[..., 3:] / 255
    line = (blur(np.where(al[..., 0] > 0.5, 1.0, 0.0), 2.0) * 2.2).clip(0, 1)[..., None]
    whole = al + line * (1 - al)
    rgb = (c[..., :3] * al + INK * line * (1 - al)) / np.maximum(whole, 1e-6)
    Image.fromarray(np.dstack([rgb, whole[..., 0] * 255]).clip(0, 255).astype(np.uint8), "RGBA").save(OUT / f"{out}.png", optimize=True)
    print(out, W + 2 * PAD, H + 2 * PAD, (OUT / f"{out}.png").stat().st_size)
