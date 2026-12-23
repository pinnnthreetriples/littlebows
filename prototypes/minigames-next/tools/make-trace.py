"""The dust a symbol of «Барабаны» leaves behind: points on its outline (and some inside), taken from art/rl_s_*.png, in units of the stage
from the symbol's middle. Ordered so that any first n of them cover the whole symbol evenly: a weak phone draws fewer.
    python3 tools/make-trace.py    writes src/design/parts/reelsDust.ts and
art/rl_lit_*.png: the symbol's shape in white light, its rim brighter; the game tints it"""
import re
import numpy as np
from PIL import Image, ImageChops, ImageFilter

SYMS, EDGE, INSIDE = "seven bird gram fan horse key rose masks".split(), 72, 18
PAD = 24  # units round the symbol for the rim's light
look = open("src/design/parts/reels.ts").read()


def spread(p, n, seed):
    """n of the points, each the farthest from all before it"""
    out = [seed]
    d = np.hypot(*(p - p[seed]).T)
    while len(out) < n:
        i = int(d.argmax())
        out.append(i)
        d = np.minimum(d, np.hypot(*(p - p[i]).T))
    return p[out]


rows, sizes = [], []
for k in SYMS:
    w, h = map(int, re.search(rf"rl_s_{k}: \[(\d+), (\d+)\]", look).groups())
    # its small holes are closed: the dust draws the shape, not its lace
    a = Image.open(f"art/rl_s_{k}.png").convert("RGBA").getchannel("A").resize((w, h)).point(lambda v: 255 * (v > 128))
    a = np.pad(np.asarray(a.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))) > 0, 1)
    core = a[1:-1, 1:-1] & a[:-2, 1:-1] & a[2:, 1:-1] & a[1:-1, :-2] & a[1:-1, 2:]
    edge = np.argwhere(a[1:-1, 1:-1] & ~core)[:, ::-1]
    deep = np.argwhere(core)[::7, ::-1]
    e, i = spread(edge, EDGE, 0), spread(deep, INSIDE + 8, len(deep) // 2)[:INSIDE]
    p = []
    for n in range(EDGE):
        p.append(e[n])
        if n % 4 == 3 and n // 4 < INSIDE:
            p.append(i[n // 4])
    p += list(i[EDGE // 4:])
    shape = Image.new("L", (w + 2 * PAD, h + 2 * PAD))
    shape.paste(Image.fromarray(np.uint8(a[1:-1, 1:-1]) * 255), (PAD, PAD))
    rim = ImageChops.subtract(shape.filter(ImageFilter.MaxFilter(5)), shape.filter(ImageFilter.MinFilter(7)))
    halo = rim.filter(ImageFilter.GaussianBlur(9)).point(lambda v: min(255, v * 2))
    lit = ImageChops.lighter(shape.filter(ImageFilter.GaussianBlur(3)).point(lambda v: v * 0.3), ImageChops.lighter(rim.filter(ImageFilter.GaussianBlur(1.6)), halo.point(lambda v: v * 0.6)))
    out = Image.new("RGBA", lit.size, (255, 255, 255, 0))
    out.putalpha(lit)
    out.save(f"art/rl_lit_{k}.png", optimize=True)
    sizes.append(f"rl_lit_{k}: [{lit.width}, {lit.height}]")
    rows.append(f"  {k}: [" + ", ".join(f"{x - w // 2}, {y - h // 2}" for x, y in p) + "],")
open("src/design/parts/reelsDust.ts", "w").write(
    "// Made by tools/make-trace.py from the symbols' pictures: where the dust of a symbol that has gone hangs, x, y after x, y, units from its middle.\n"
    'import type { Sym } from "./reels";\nexport const reelsDust: Readonly<Record<Sym, readonly number[]>> = {\n' + "\n".join(rows) + "\n};\n")
print(", ".join(sizes))
