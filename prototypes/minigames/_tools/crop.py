# python crop.py <in> <out> x0 y0 x1 y1 [scale]
import sys
from PIL import Image
a = sys.argv; im = Image.open(a[1]).crop(tuple(int(v) for v in a[3:7])); k = float(a[7]) if len(a) > 7 else 1
if k != 1: im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS)
im.save(a[2])
