# Contact sheet of PNG pictures: python tools/contact.py out.jpg cols scale a.png b.png ... (label = file name)
import sys
from PIL import Image, ImageDraw
out, cols, k = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
ims = [(p.replace("\\", "/").split("/")[-1].rsplit(".", 1)[0], Image.open(p).convert("RGB")) for p in sys.argv[4:]]
w, h = int(390 * k), int(844 * k)
rows = (len(ims) + cols - 1) // cols
sheet = Image.new("RGB", (cols * (w + 8) + 8, rows * (h + 30) + 8), (24, 20, 40))
d = ImageDraw.Draw(sheet)
for i, (n, im) in enumerate(ims):
    x, y = 8 + (i % cols) * (w + 8), 8 + (i // cols) * (h + 30)
    sheet.paste(im.resize((w, int(im.height * w / im.width))).crop((0, 0, w, h)), (x, y + 22))
    d.text((x, y + 4), n, fill=(255, 230, 120))
sheet.save(out, quality=85)
