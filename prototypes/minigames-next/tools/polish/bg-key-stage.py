# The home's foyer (owner 2026-12-16: «7» on docs/review/look3/06-home-bg/sheet2.jpg) as two layers from the generated renders:
# python tools/polish/bg-key-stage.py <curtain.png> <portal.png>
# curtain → art/bg_curtain.jpg (the closed curtain, split in two halves by the game); portal (drawn on flat magenta #FF00FF) →
# art/bg_portal.png with the magenta keyed out and its fringe despilled. Both are cut under the stage's front band (the
# render's empty strip below it), the portal at the curtain's size.
import sys
import numpy as np
from PIL import Image, ImageFilter

CUT = 0.969  # the stage's lowest row as a share of the render's height
curtain, portal = sys.argv[1], sys.argv[2]
c = Image.open(curtain).convert("RGB")
c = c.crop((0, 0, c.width, round(c.height * CUT)))
c.save("art/bg_curtain.jpg", quality=90)
p = Image.open(portal).convert("RGB")
p = p.crop((0, 0, p.width, round(p.height * CUT)))
a = np.asarray(p).astype(float) / 255
r, g, b = a[..., 0], a[..., 1], a[..., 2]
key = np.clip(((np.minimum(r, b) - g) - 0.25) / 0.35, 0, 1)
spill = np.clip(np.minimum(r, b) - g, 0, None) * (key > 0)
a[..., 0] -= spill * key
a[..., 2] -= spill * key
im = Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8"))
im.putalpha(Image.fromarray(((1 - key) * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(0.6)))
im.resize(c.size).save("art/bg_portal.png")
