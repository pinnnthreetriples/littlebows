# The gold of a winning place's frame: python3 tools/make-win-frame.py   (numpy, Pillow; the light: relief.py). It was a flat orange, unlike all other gold of the machine.
# Its relief is read out of its own light, deepened, and gilded anew in the aged gold of the arch: a thin light on the edges that look up and to the left, a brown shade on
# those that look down and to the right, a dark core in its curls. The rubies and the enamel stay. It writes art/home/rl_w_frame.png out of the picture as it was before.
import io
import pathlib
import subprocess

import numpy as np
from PIL import Image

from relief import blur, on, ramp, smooth

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
WAS = "5edb1176"
GOLD = [(0, "#14050c"), (0.13, "#401a0a"), (0.28, "#86480f"), (0.44, "#bc7a20"), (0.6, "#dc9e38"), (0.76, "#f4c25a"), (0.9, "#ffe49a"), (1, "#fff6d8")]
EDGE = 4  # px of the picture: a hair on the screen
LIGHT, SHADE = np.array([255, 233, 176.0]), np.array([74, 36, 14.0])


def shifted(m, d):
    out = np.zeros_like(m)
    h, w = m.shape
    a, b = max(0, d), min(0, d)
    out[a:h + b, a:w + b] = m[max(0, -d):h - a, max(0, -d):w - a]
    return out


raw = subprocess.run(["git", "show", f"{WAS}:./home/rl_w_frame.png"], cwd=ART, check=True, capture_output=True).stdout
a = np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA")).astype(float)
r, g, b, alpha = (a[..., i] for i in range(4))
seen = alpha / 255
# gold is where green is well over blue: the rubies and the enamel have none; the dark lines between go with what they lie in
gold = blur(smooth((g - b) / (r + 1), 0.08, 0.3) * seen, 0.8)
l = (0.35 * r + 0.55 * g + 0.1 * b) / 255
# what is large is flattened, what is small is brought out: rolls, leaves, the hollow of each curl
rough = blur(l * gold, 14) / np.maximum(blur(gold, 14), 0.02)
fine = blur(l * gold, 4) / np.maximum(blur(gold, 4), 0.02)
v = 0.5 + 1.25 * (l - rough) + 0.9 * (l - fine) + 0.25 * (rough - 0.55)
lit, dark = on(gold - shifted(gold, EDGE)), on(gold - shifted(gold, -EDGE))
c = ramp(on(v), GOLD)
c = c * (1 - 0.8 * blur(dark, 0.8)[..., None]) + SHADE * 0.8 * blur(dark, 0.8)[..., None]
c = c * (1 - 0.75 * blur(lit, 0.7)[..., None]) + LIGHT * 0.75 * blur(lit, 0.7)[..., None]
a[..., :3] = a[..., :3] * (1 - gold[..., None]) + c * gold[..., None]
a = np.clip(a, 0, 255)
a[alpha < 1] = 0
Image.fromarray(np.uint8(a + 0.5)).save(ART / "home" / "rl_w_frame.png", optimize=True)
k = gold > 0.9
m = a[k][:, :3].mean(0)
print("rl_w_frame", a.shape, "mean gold", np.uint8(m), "sat %.2f" % (1 - m.min() / m.max()))
