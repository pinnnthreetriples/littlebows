# python sheet2.py <prefix> <out> <cols> [cellWidth] : contact sheet of <prefix>_<name>.jpg, sorted by name
import sys, glob, os
from PIL import Image, ImageDraw
pre, out, cols = sys.argv[1], sys.argv[2], int(sys.argv[3]); cw = int(sys.argv[4]) if len(sys.argv) > 4 else 390
fs = sorted(f for f in glob.glob(pre + "_*.jpg") if not f.endswith("_sheet.jpg"))
ims = [Image.open(f) for f in fs]; ims = [i.resize((cw, int(i.height * cw / i.width)), Image.LANCZOS) for i in ims]
ch = max(i.height for i in ims) + 22; rows = (len(ims) + cols - 1) // cols
sh = Image.new("RGB", (cols * (cw + 6), rows * ch), (20, 8, 40)); d = ImageDraw.Draw(sh)
for k, (f, i) in enumerate(zip(fs, ims)):
    x, y = (k % cols) * (cw + 6), (k // cols) * ch; d.text((x + 4, y + 4), os.path.basename(f)[len(os.path.basename(pre)) + 1:-4], fill=(255, 220, 120)); sh.paste(i, (x, y + 22))
sh.save(out, quality=88)
