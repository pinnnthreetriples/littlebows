# Old | new pairs of docs/parity/{old,new}/<name>.png -> docs/parity/pairs/<name>.jpg, and contact sheets
# docs/parity/pairs-sheet-<n>.jpg (several pairs per sheet). Usage: python tools/pairs.py name1 name2 ...
import sys, os
from PIL import Image, ImageDraw
D = "docs/parity/"
os.makedirs(D + "pairs", exist_ok=True)
names = sys.argv[1:]
W, H = 390, 844
pairs = []
for n in names:
    im = Image.new("RGB", (W * 2 + 24, H + 40), (24, 20, 40))
    d = ImageDraw.Draw(im)
    for k, side in enumerate(("old", "new")):
        p = f"{D}{side}/{n}.png"
        x = 8 + k * (W + 8)
        if os.path.exists(p):
            im.paste(Image.open(p).convert("RGB").resize((W, H)), (x, 32))
        else:
            d.rectangle((x, 32, x + W, 32 + H), fill=(60, 20, 30))
            d.text((x + 150, 400), "MISSING", fill=(255, 120, 120))
        d.text((x, 10), f"{n} — {'OLD' if side == 'old' else 'NEW'}", fill=(255, 230, 120))
    im.save(f"{D}pairs/{n}.jpg", quality=82)
    pairs.append(im)
per = 4
for i in range(0, len(pairs), per):
    group = pairs[i:i + per]
    s = Image.new("RGB", (sum(p.width // 2 for p in group) + 8, group[0].height // 2 + 8), (24, 20, 40))
    x = 4
    for p in group:
        s.paste(p.resize((p.width // 2, p.height // 2)), (x, 4))
        x += p.width // 2
    s.save(f"{D}pairs-sheet-{i // per + 1}.jpg", quality=80)
print(len(pairs), "pairs")
