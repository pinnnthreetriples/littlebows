# python tools/make-key.py tools/key/key-whole.png art   (then node tools/build-assets.mjs)
# The key's layers, cut from ONE picture (tools/key/key-whole.png, drawn by ChatGPT Image from the old key), so that together they are that picture exactly:
#   head (the star bow and the collar, their two sockets dark and empty), stem (the shaft and the bit),
#   gem (the amethyst star), ruby. All on one canvas, the old key picture's shape (900x471) x2.
import sys, json
from PIL import Image, ImageFilter, ImageDraw
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
W, H, M = 1800, 942, 6
src = np.array(Image.open(SRC).convert('RGBA')).astype(np.float32)
al = src[..., 3] / 255.0
al = np.clip((al - 0.12) / 0.76, 0, 1)            # the faint halo round the picture goes
src[..., 3] = al * 255
ys, xs = np.where(al > 0.2); x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
k = (W - 2 * M) / (x1 - x0); hh = round((y1 - y0) * k)
im = Image.fromarray(src.astype(np.uint8), 'RGBA').crop((x0, y0, x1, y1)).resize((W - 2 * M, hh), Image.LANCZOS)
full = Image.new('RGBA', (W, H), (0, 0, 0, 0)); full.alpha_composite(im, (M, (H - hh) // 2))
a = np.array(full).astype(np.float32); r, g, b, A = [a[..., i] for i in range(4)]

def solid(mask, grow):
    """a colour mask → one solid shape: holes filled (the stone's white glints), grown a little, soft edge"""
    m = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))
    inv = m.point(lambda v: 0 if v > 127 else 255); ImageDraw.floodfill(inv, (0, 0), 128)
    hole = np.array(inv) == 255
    m = Image.fromarray(((np.array(m) > 127) | hole).astype(np.uint8) * 255)
    # the largest blob only: drop specks far from the middle
    arr = np.array(m) > 127; yy, xx = np.where(arr); cx, cy = np.median(xx), np.median(yy)
    return m, (cx, cy)
purple = (A > 128) & (b > 110) & (b > g * 1.5) & (r < b * 1.2) & (r > g * 0.9)
purple[:, int(W * 0.5):] = False
red = (A > 128) & (r > 165) & (g < 50) & (b < 90) & (r > g * 3.5)
red[:, :int(W * 0.49)] = False; red[:, int(W * 0.585):] = False; red[:int(H * 0.44)] = False; red[int(H * 0.66):] = False
def layer(mask, grow=5):
    m, _ = solid(mask, grow)
    big = m.filter(ImageFilter.MaxFilter(grow)).filter(ImageFilter.GaussianBlur(1.2))
    small = m.filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(2))
    return np.array(big) / 255.0, np.array(small) / 255.0, np.array(m) > 127
gemM, gemIn, gemHard = layer(purple)
# the ruby is an oval: drawn over the red's own box (its glints are white, the gold round it has red in it)
_ry, _rx = np.where(red); _cx, _cy = (np.percentile(_rx, 94) + np.percentile(_rx, 6)) / 2, (np.percentile(_ry, 94) + np.percentile(_ry, 6)) / 2; _hx = (np.percentile(_rx, 94) - np.percentile(_rx, 6)) / 2 * 1.16; _hy = (np.percentile(_ry, 94) - np.percentile(_ry, 6)) / 2 * 1.16
bx = [_cx - _hx, _cy - _hy, _cx + _hx, _cy + _hy]; print('ruby box', bx)
def oval(pad, blur):
    m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).ellipse([bx[0] - pad, bx[1] - pad, bx[2] + pad, bx[3] + pad], fill=255)
    return m.filter(ImageFilter.GaussianBlur(blur))
rubM, rubIn, rubHard = np.array(oval(3, 1.2)) / 255.0, np.array(oval(-5, 2)) / 255.0, np.array(oval(0, 0)) > 127
def cut(m):
    o = a.copy(); o[..., 3] = A * m; return Image.fromarray(o.astype(np.uint8), 'RGBA')
gem, ruby = cut(gemM), cut(rubM)
# the body with the sockets dark (inside the stones' own shapes only, so the stones cover them whole)
body = a.copy()
for inn, tint in ((gemIn, (0.20, 0.10, 0.34)), (rubIn, (0.30, 0.05, 0.08))):
    lum = (0.3 * r + 0.5 * g + 0.2 * b)
    for i in range(3):
        body[..., i] = body[..., i] * (1 - inn) + (lum * tint[i] * 0.9 + 12) * inn
# where the collar ends and the shaft begins: the first column, right of the ruby, as thin as the shaft
colh = (A > 128).sum(axis=0)
ry, rx = np.where(rubHard); gy, gx = np.where(gemHard)
thin = np.median(colh[int(W * 0.808):int(W * 0.832)])  # between the two teeth: the shaft alone
xc = next(x for x in range(rx.max() + 4, W) if colh[x] <= thin + 6)
rows = np.where(A[:, int(W * 0.82)] > 128)[0]; top = rows.min()
head = body.copy(); head[:, xc:, 3] = 0
stem = a.copy(); stem[:, :xc - 40, 3] = 0
band = np.zeros((H, W), bool); band[top:top + int(thin) + 1, :] = True
stem[:, xc - 40:xc, 3] *= band[:, xc - 40:xc]
Image.fromarray(head.astype(np.uint8), 'RGBA').save(OUT + '/key_head.png')
Image.fromarray(stem.astype(np.uint8), 'RGBA').save(OUT + '/key_stem.png')
gem.save(OUT + '/nt_key_gem_xl.png'); ruby.save(OUT + '/key_ruby.png'); full.save(OUT + '/nt_key_xl.png')
full.resize((600, 314), Image.LANCZOS).save(OUT + '/nt_key.png'); gem.resize((600, 314), Image.LANCZOS).save(OUT + '/nt_key_gem.png')
# the bow alone (what stands in the lock): a square round the stone's middle, the old picture's shape (473x468)
gcx, gcy = (gx.min() + gx.max()) / 2, (gy.min() + gy.max()) / 2
hx = np.where((A[:, :xc] > 128).any(axis=0))[0]
half = max(gcx - hx.min(), H / 2 - 2) + 4; bw, bh = round(half * 2), round(half * 2 * 468 / 473)

# the bow whole: its right tip (hidden behind the collar in the picture) is its left tip mirrored about the stone
cs = gx.max() + 4 + int(np.argmin(colh[gx.max() + 4:int(_rx.min())]))
ba = np.array(full).astype(np.float32); mir = ba[:, ::-1]; sh = int(round(2 * gcx - (W - 1)))
mirror = np.zeros_like(ba)
if sh >= 0: mirror[:, sh:] = mir[:, :W - sh]
else: mirror[:, :W + sh] = mir[:, -sh:]
t = np.clip((np.arange(W) - (cs - 90)) / 40.0, 0, 1)[None, :, None]
ba = ba * (1 - t) + mirror * t
ba[:, int(2 * gcx - hx.min()) + 2:, 3] = 0
c = Image.new('RGBA', (bw, bh), (0, 0, 0, 0)); c.alpha_composite(Image.fromarray(ba.astype(np.uint8), 'RGBA'), (round(bw / 2 - gcx), round(bh / 2 - gcy))); c.save(OUT + '/dr2_key_bow.png')
bowW = 2 * (gcx - hx.min())
meta = {'canvas': [W, H], 'gem': {'x': round(gcx / W, 4), 'y': round(gcy / H, 4), 'w': round((gx.max() - gx.min()) / W, 4)}, 'ruby': {'x': round((rx.min() + rx.max()) / 2 / W, 4), 'y': round((ry.min() + ry.max()) / 2 / H, 4), 'w': round((rx.max() - rx.min()) / W, 4)},
        'collarEnd': round(xc / W, 4), 'collarStart': round(cs / W, 4), 'bowShare': round(bowW / (W - 2 * M), 4), 'bowPic': [bw, bh], 'shaftY': round((top + thin / 2) / H, 4)}
json.dump(meta, open(OUT + '/meta.json', 'w')); print(json.dumps(meta))
# check: the layers together against the picture
re = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for n in ('key_stem', 'key_head', 'nt_key_gem_xl', 'key_ruby'): re.alpha_composite(Image.open(f'{OUT}/{n}.png'))
d = np.abs(np.array(re).astype(np.int16) - np.array(full).astype(np.int16)); print('max diff', d.max(), 'pixels off by >24:', int((d.max(axis=2) > 24).sum()))
sheet = Image.new('RGBA', (W, H * 2 + 20), (42, 36, 70, 255)); sheet.alpha_composite(re, (0, 0))
x = 10
for n, sc in (('key_head', 0.5), ('key_stem', 0.5), ('nt_key_gem_xl', 0.5), ('key_ruby', 0.9), ('dr2_key_bow', 0.45)):
    t = Image.open(f'{OUT}/{n}.png'); t = t.crop(t.getbbox()); t = t.resize((round(t.width * sc), round(t.height * sc)), Image.LANCZOS); sheet.alpha_composite(t, (x, H + 40)); x += t.width + 20
sheet.convert('RGB').resize((W // 2, (H * 2 + 20) // 2), Image.LANCZOS).save(OUT + '/sheet2.png')
