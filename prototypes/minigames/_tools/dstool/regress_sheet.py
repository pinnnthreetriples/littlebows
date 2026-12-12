import sys, os
from PIL import Image, ImageChops, ImageStat
O = sys.argv[1]
names = ["idle_s", "home_s", "almost_s", "fwheel_s", "v1_f99", "d50_f99", "em_f99", "t3_f99", "a_f05", "a_f99", "b_a3", "b_b02", "c_0win", "c_6sell", "d_2focus", "d_9fin"]
W, H = 195, 390; sh = Image.new("RGB", (len(names) * (W + 3), H * 2 + 6), (255, 0, 80)); miss = []
for i, n in enumerate(names):
    for r, d in enumerate(("base", O)):
        p = f"{d}/{n}.jpg"
        if not os.path.exists(p): miss.append(p); continue
        sh.paste(Image.open(p).convert("RGB").resize((W, H)), (i * (W + 3), r * (H + 6)))
sh.save(f"{O}/_cmp.jpg", quality=88)
# still screens can be compared by numbers: mean absolute difference per channel, 0..255
for n in ("idle_s", "home_s", "almost_s", "fwheel_s", "findex_s"):
    a, b = f"base/{n}.jpg", f"{O}/{n}.jpg"
    if os.path.exists(a) and os.path.exists(b):
        d = ImageStat.Stat(ImageChops.difference(Image.open(a).convert("RGB"), Image.open(b).convert("RGB"))).mean
        print(f"{n}: diff {sum(d) / 3:.2f}")
print("missing:", miss)
