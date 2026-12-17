"""Cuts the turbo button's master picture (docs/review/turbo/button-master.png, on a green key) into the layers the game
moves apart from each other: python tools/make-turbo.py (needs numpy and opencv; run by hand when the master changes).

tb_frame  the gold frame: holes for the glass and the reactor's disc, its 22 bulbs switched off
tb_glass  the long crimson glass, a little wider than its hole
tb_disc   the reactor's red lacquer disc (from medal-master.png, the master's one has the bolt painted on it)
tb_bulb   one lit bulb, tb_ruby one ruby of the ring, tb_gem the ruby of the star
tb_shine  the glass's white reflexes, laid over the charge
tb_arc1-3 electric arcs, tb_front the charge's front, tb_shard a piece of the glass for the burst: drawn here
It prints where every part stands (shares of the frame's box) for design/parts/turbo.ts."""
import os

import cv2
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ART = os.path.join(ROOT, "art")
BULBS = [(560.5, 292), (657.5, 292), (754, 292), (851, 292), (947, 292), (1043.5, 292), (1140, 292), (1236, 292), (1330.5, 292),
         (1418.5, 331), (1468.5, 406), (1465, 567), (1417.5, 630), (1330.5, 667), (1236, 667), (1140, 667), (1043.5, 667),
         (947, 667), (851, 667), (754, 667), (657.5, 667), (560, 667)]
RUBIES = [(261, 275.5), (388, 323.5), (454, 416.5), (454, 540.5), (388, 632.5), (261, 679.5), (133, 633), (68, 540.5), (69, 416.5), (133.5, 323.5)]
GEM = (1467.5, 491.5)
# the ruby inside the star's gold rim (measured on a 3× crop from 1240, 230)
STAR = [(683, 656), (709, 735), (811, 752), (736, 818), (762, 908), (683, 874), (607, 907), (631, 818), (556, 753), (658, 735)]
STAR_RIM = [(683, 604), (738, 711), (855, 747), (782, 823), (795, 955), (683, 905), (570, 955), (584, 823), (502, 742), (632, 703)]
DISC = (262.5, 475.5, 163)
RING = (261.5, 487, 244.5)
WINDOW = (380, 346, 1428, 616, 134)  # left (behind the ring), top, right, bottom, the radius of its ends
X0, Y0, X1, Y1 = 18, 239, 1526, 736  # the button's box


def save(name, rgb, alpha):
    out = np.dstack([np.clip(rgb, 0, 255), np.clip(alpha, 0, 1) * 255]).round().astype(np.uint8)
    cv2.imwrite(os.path.join(ART, name + ".png"), cv2.cvtColor(out, cv2.COLOR_RGBA2BGRA))
    print(name, out.shape[1], out.shape[0])


def soft(mask, blur=1.0):
    return cv2.GaussianBlur(mask.astype(np.float32), (0, 0), blur)


def disc(shape, x, y, r, edge=1.2):
    yy, xx = np.mgrid[: shape[0], : shape[1]]
    return np.clip((r - np.hypot(xx - x, yy - y)) / edge + 0.5, 0, 1)


src = cv2.cvtColor(cv2.imread(os.path.join(ROOT, "docs/review/turbo/button-master.png")), cv2.COLOR_BGR2RGB).astype(np.float32)
r, g, b = src[..., 0], src[..., 1], src[..., 2]
# the key: solid where there is no green cast; the half-green edge pixels take the colour of the gold next to them
cast = g - np.maximum(r, b)
solid = (cast < 8).astype(np.uint8)
solid = cv2.morphologyEx(solid, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(solid)
solid = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
fill = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
core = cv2.erode(fill, np.ones((5, 5), np.uint8))
clean = cv2.inpaint(src.round().astype(np.uint8), (1 - core) * cv2.dilate(fill, np.ones((9, 9), np.uint8)), 4, cv2.INPAINT_TELEA).astype(np.float32)
alpha = np.clip((soft(fill, 2.2) - 0.5) * 2.6 + 0.3, 0, 1)  # a smooth edge, a little inside the key's steps

# the glass: a capsule behind the ring, the two scrolls and the star (everything gold that overlaps it stays in the frame)
yy, xx = np.mgrid[: src.shape[0], : src.shape[1]]
wl, wt, wr, wb, rad = WINDOW
qx, qy = np.abs(xx - (wl + wr) / 2) - ((wr - wl) / 2 - rad), np.abs(yy - (wt + wb) / 2) - ((wb - wt) / 2 - rad)
sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - rad
capsule = np.clip(0.5 - sd, 0, 1)
gold = ((g > 0.3 * r) & (b < 0.45 * r) & (r > 95)).astype(np.uint8)
scroll = gold * (((xx < 562) & ((yy < 392) | (yy > 566))) | ((xx > 1404) & (np.abs(yy - 491) < 62)))
n, lab, st, _ = cv2.connectedComponentsWithStats(scroll.astype(np.uint8))
over = np.isin(lab, [k for k in range(1, n) if st[k, 4] > 900]).astype(np.uint8)
over = cv2.morphologyEx(over, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
cs, _ = cv2.findContours(over, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
cv2.drawContours(over, cs, -1, 1, -1)
cv2.fillPoly(over, [(np.array(STAR_RIM) / 3 + [1240, 230]).round().astype(np.int32).reshape(-1, 1, 2)], 1)
holeA = capsule * (1 - soft(over, 0.8)) * (1 - disc(src.shape, *RING))
hole = (holeA > 0.5).astype(np.uint8)
ys, xs = np.where(hole)
wx0, wx1, wy0, wy1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1

# the bulbs switched off: the same glass, amber and dark, its own small highlight
frame = clean.copy()
for x, y in BULBS:
    d = np.hypot(xx - x, yy - y)
    k = np.clip((19.5 - d) / 3, 0, 1)[..., None]
    u = np.clip(d / 18, 0, 1)[..., None]
    amber = np.array([222, 116, 12.0]) * (1 - u**1.6) + np.array([104, 36, 0.0]) * u**1.6
    amber += np.array([70, 50, 20.0]) * np.exp(-(((xx - x) ** 2 + (yy - y - 9) ** 2) / 60))[..., None]
    amber += np.array([255, 240, 200.0]) * 0.85 * np.exp(-((xx - x + 6) ** 2 / 14 + (yy - y + 7) ** 2 / 9))[..., None]
    frame = frame * (1 - k) + amber * k
ring = disc(src.shape, *DISC)
fa = alpha * (1 - holeA) * (1 - ring)
box = np.s_[Y0:Y1, X0:X1]
save("tb_frame", frame[box], fa[box])

# the glass, wider than its hole by what lies under the frame's edge
pad = 12
wide = cv2.dilate(hole, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * pad + 1, 2 * pad + 1)))
glass = cv2.inpaint(src.round().astype(np.uint8), wide - cv2.erode(hole, np.ones((7, 7), np.uint8)), 5, cv2.INPAINT_TELEA).astype(np.float32)
gb = np.s_[wy0 - pad : wy1 + pad, wx0 - pad : wx1 + pad]
save("tb_glass", glass[gb], soft(wide, 1.0)[gb])

# the glass's white reflexes alone: laid over the charge, so the charge stays inside the glass
lum = glass.min(axis=2)
shine = np.clip((lum - 70) / 130, 0, 1) * soft(wide, 1.0)
shine[478:] *= 0.6
save("tb_shine", np.full_like(glass, 255.0)[gb], soft(shine, 0.8)[gb])

# a shard of the glass for the burst: a crooked piece with bright broken edges
SH = (np.array([(0.08, 0.62), (0.3, 0.1), (0.62, 0.02), (0.95, 0.34), (0.7, 0.93), (0.36, 0.8)]) * 128 * 16).astype(np.int32).reshape(-1, 1, 2)
m = np.zeros((128, 128), np.float32)
cv2.fillPoly(m, [SH], 1.0, cv2.LINE_AA, 4)
sv, su = np.mgrid[:128, :128] / 127.0
body = np.array([255, 70, 110.0]) * (1 - sv[..., None]) + np.array([150, 0, 30.0]) * sv[..., None]
facet = np.zeros((128, 128), np.float32)
cv2.fillPoly(facet, [(np.array([(0.3, 0.1), (0.62, 0.02), (0.55, 0.5), (0.08, 0.62)]) * 128).astype(np.int32)], 1.0, cv2.LINE_AA)
body += facet[..., None] * np.array([70, 70, 80.0])
rim = np.zeros((128, 128), np.float32)
cv2.polylines(rim, [SH], True, 1.0, 5, cv2.LINE_AA, 4)
cv2.polylines(rim, [(np.array([(0.62, 0.02), (0.55, 0.5), (0.08, 0.62)]) * 128).astype(np.int32)], False, 0.7, 2, cv2.LINE_AA)
save("tb_shard", body * (1 - rim[..., None] * 0.8) + np.array([255, 215, 225.0]) * rim[..., None] * 0.8, m)

# one lit bulb, with the warm ring the light throws on its socket
x, y = int(BULBS[4][0]), int(BULBS[4][1])
R = 26
bb = np.s_[y - R : y + R + 1, x - R : x + R + 1]
save("tb_bulb", src[bb], np.clip((21.5 - np.hypot(xx - x, yy - y)) / 4, 0, 1)[bb])
x, y = int(RUBIES[0][0]), int(RUBIES[0][1])
R = 20
bb = np.s_[y - R : y + R + 1, x - R : x + R + 1]
save("tb_ruby", src[bb], disc(src.shape, *RUBIES[0], 18.5)[bb])
R = 46
x, y = int(GEM[0]), int(GEM[1])
bb = np.s_[y - R : y + R + 1, x - R : x + R + 1]
star = np.array(STAR, np.float32) / 3 + [1240, 230] - [x - R, y - R]
red = np.zeros((2 * R + 1, 2 * R + 1), np.float32)
cv2.fillPoly(red, [(star * 16).round().astype(np.int32).reshape(-1, 1, 2)], 1.0, cv2.LINE_AA, 4)
save("tb_gem", src[bb], red)

# the disc of the old medallion (its gold ring and rubies cut away)
old = os.path.join(ROOT, "docs/review/turbo/medal-master.png")
m = cv2.cvtColor(cv2.imread(old, cv2.IMREAD_UNCHANGED), cv2.COLOR_BGRA2RGBA).astype(np.float32)
mr, mg = m[..., 0], m[..., 1]
red = cv2.morphologyEx(((mg < 0.45 * mr) & (m[..., 3] > 200)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(red)
s = st[1 + np.argmax(st[1:, 4])]
cx, cy, rr = s[0] + s[2] / 2, s[1] + s[3] / 2, min(s[2], s[3]) / 2 * 0.94
q = int(rr) + 2
db = np.s_[int(cy) - q : int(cy) + q, int(cx) - q : int(cx) + q]
save("tb_disc", m[..., :3][db], disc(m.shape, cx, cy, rr, 2)[db])

# electric arcs: a jagged line halved again and again, a white core in a hot glow
rng = np.random.default_rng(7)
W, H = 720, 200


def bolt(p, q, amp, depth):
    if depth == 0:
        return [p, q]
    m = (np.array(p) + np.array(q)) / 2 + np.array([rng.normal() * amp * 0.25, rng.normal() * amp])
    return bolt(p, m, amp * 0.55, depth - 1)[:-1] + bolt(m, q, amp * 0.55, depth - 1)


for i in range(1, 4):
    core = np.zeros((H, W), np.float32)
    main = bolt((14, H / 2), (W - 14, H / 2), 34, 6)
    lines = [(main, 5)]
    for _ in range(4):
        s = main[rng.integers(8, len(main) - 12)]
        e = np.array(s) + np.array([rng.uniform(60, 130), rng.choice([-1, 1]) * rng.uniform(34, 70)])
        lines.append((bolt(s, e, 14, 4), 2))
    for pts, wd in lines:
        p = (np.clip(np.array(pts), [6, 14], [W - 6, H - 14]) * 16).round().astype(np.int32)
        cv2.polylines(core, [p.reshape(-1, 1, 2)], False, 1.0, wd, cv2.LINE_AA, 4)
    halo = cv2.GaussianBlur(core, (0, 0), 5) * 1.5 + cv2.GaussianBlur(core, (0, 0), 15) * 1.3
    a = np.clip(core + halo, 0, 1)
    fade = np.clip(np.minimum(np.arange(W), W - 1 - np.arange(W)) / 30, 0, 1)[None]
    edge = np.clip(np.minimum(np.arange(H), H - 1 - np.arange(H)) / 16, 0, 1)[:, None]
    k = np.clip(core + cv2.GaussianBlur(core, (0, 0), 2) * 0.8, 0, 1)[..., None]
    save(f"tb_arc{i}", np.array([255, 196, 92.0]) * (1 - k) + 255 * k, a * fade * edge)

# the charge's front: a wavering column of plasma, it hides where the charge is cut off
W, H = 150, 300
v = np.arange(H)[:, None]
mid = W * 0.5 + 7 * np.sin(v / 23.0) + 4 * np.sin(v / 9.0 + 1.3)
far = np.abs(np.arange(W)[None] - mid)
a = np.exp(-((far / 9) ** 2)) + 0.75 * np.exp(-((far / 24) ** 2)) + 0.3 * np.exp(-((far / 45) ** 2))
k = np.clip(np.exp(-((far / 12) ** 2)) * 1.3, 0, 1)[..., None]
side = np.clip(np.minimum(np.arange(W), W - 1 - np.arange(W)) / 20, 0, 1)[None]
save("tb_front", np.array([255, 190, 60.0]) * (1 - k) + np.array([255, 252, 226.0]) * k, np.clip(a, 0, 1) * side)

bw, bh = X1 - X0, Y1 - Y0
at = lambda p: f"[{(p[0] - X0) / bw - 0.5:.4f}, {(p[1] - Y0) / bh - 0.5:.4f}]"  # noqa: E731
print("ratio", bw, bh, "window", [round(v, 4) for v in ((wx0 - X0) / bw - 0.5, (wy0 - Y0) / bh - 0.5, (wx1 - wx0) / bw, (wy1 - wy0) / bh)], "pad", round(pad / bw, 4))
print("disc", at(DISC), "r", round(DISC[2] / bw, 4), "gem", at(GEM))
print("bulbs", ", ".join(at(p) for p in BULBS))
print("rubies", ", ".join(at(p) for p in RUBIES))
