# Build the palette from the colours that are really in the code: cluster near-identical ones, name by hue family.
import re, glob, collections, colorsys, json, sys
R = "proto-arc"
import sys
sys.path.insert(0, "dstool")
import lib
def files(): return lib.ls(lib.JS) + lib.ls(lib.CSS)
HEX = re.compile(r"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_])")
RGB = re.compile(r"rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([^()]*?(?:\([^()]*\))?[^()]*?))?\)")
def hx(h):
    if len(h) in (3, 4): h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)), (int(h[6:8], 16) / 255 if len(h) == 8 else None)
def dist(a, b):
    rm = (a[0] + b[0]) / 2; dr, dg, db = a[0] - b[0], a[1] - b[1], a[2] - b[2]
    return ((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db) ** .5
def collect():
    c = collections.Counter()
    for f in files():
        s = open(f, encoding="utf-8").read()
        for m in HEX.finditer(s):
            if s[max(0, m.start() - 1)] == "&": continue
            c[hx(m.group(1))[0]] += 1
        for m in RGB.finditer(s): c[tuple(int(x) for x in m.groups()[:3])] += 1
    return c
def family(c):
    h, l, s = colorsys.rgb_to_hls(*(x / 255 for x in c)); h *= 360
    if s < .14 or l > .985 or l < .02: return "white" if l > .8 else "black" if l < .12 else "grey"
    if l < .2 and (250 <= h or h < 20): return "ink"
    for lim, n in ((16, "red"), (36, "orange"), (56, "gold"), (72, "yellow"), (170, "green"), (200, "cyan"), (250, "blue"), (292, "violet"), (335, "pink"), (361, "red")):
        if h < lim: return n
def build(th=26.0):
    cnt = collect(); cl = []
    for c, n in sorted(cnt.items(), key=lambda x: (-x[1], x[0])):
        best = min(cl, key=lambda k: dist(c, k["c"]), default=None)
        if best and dist(c, best["c"]) < th and family(c) == family(best["c"]): best["n"] += n; best["m"].append(c)
        else: cl.append({"c": c, "n": n, "m": [c]})
    fam = collections.defaultdict(list)
    for k in cl: fam[family(k["c"])].append(k)
    pal = {}; mp = {}
    for f, ks in fam.items():
        ks.sort(key=lambda k: -(.299 * k["c"][0] + .587 * k["c"][1] + .114 * k["c"][2]))
        for i, k in enumerate(ks, 1):
            name = f if len(ks) == 1 else f"{f}-{i}"
            pal[name] = k["c"]
            for m in k["m"]: mp[m] = name
    return pal, mp, cnt
if __name__ == "__main__":
    pal, mp, cnt = build(float(sys.argv[1]) if len(sys.argv) > 1 else 26.0)
    print(len(cnt), "colours ->", len(pal), "tokens; worst snap", round(max(dist(c, pal[n]) for c, n in mp.items()), 1))
    json.dump({"pal": pal, "map": {"%d,%d,%d" % c: n for c, n in mp.items()}}, open("dstool/palette.json", "w"), indent=0)
    from PIL import Image, ImageDraw
    names = sorted(pal, key=lambda n: (n.split("-")[0], int(n.split("-")[1]) if "-" in n else 0)); W = 12
    im = Image.new("RGB", (W * 96, ((len(names) + W - 1) // W) * 62), (40, 40, 40)); d = ImageDraw.Draw(im)
    for i, n in enumerate(names):
        x, y = (i % W) * 96, (i // W) * 62; d.rectangle([x + 2, y + 2, x + 93, y + 44], fill=pal[n]); d.text((x + 4, y + 47), n, fill=(255, 255, 255))
    im.save("dstool/palette.png")
