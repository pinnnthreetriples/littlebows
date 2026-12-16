# The emerald big top's two layers from the generated renders: python tools/polish/bg-key-tent.py <far.png> <frame.png>
# far → art/bg_far.jpg; frame (drawn on flat magenta #FF00FF) → art/bg_frame.png with the magenta keyed out and its fringe
# despilled, at the far picture's size.
import sys
import numpy as np
from PIL import Image, ImageFilter

far, frame = sys.argv[1], sys.argv[2]
f = Image.open(far).convert("RGB")
f.save("art/bg_far.jpg", quality=92)
a = np.asarray(Image.open(frame).convert("RGB")).astype(float) / 255
r, g, b = a[..., 0], a[..., 1], a[..., 2]
key = np.clip(((np.minimum(r, b) - g) - 0.25) / 0.35, 0, 1)
spill = np.clip(np.minimum(r, b) - g, 0, None) * (key > 0)
a[..., 0] -= spill * key
a[..., 2] -= spill * key
im = Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8"))
im.putalpha(Image.fromarray(((1 - key) * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(0.6)))
im.resize(f.size).save("art/bg_frame.png")
