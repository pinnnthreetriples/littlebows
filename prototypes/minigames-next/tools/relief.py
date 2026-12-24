# What the reels' console is painted with (make-desk.py, make-ruby.py): shapes as fields of distance, relief lit as metal and as enamel. numpy and Pillow only.
import functools

import numpy as np
from PIL import Image


def smooth(v, lo, hi):
    u = np.clip((v - lo) / (hi - lo), 0, 1)
    return u * u * (3 - 2 * u)


def on(v):
    return np.clip(v, 0, 1)


def ramp(v, stops):
    at = [s[0] for s in stops]
    v = np.asarray(v)
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1).astype(np.float32)


def blur(a, s):
    """a gaussian, its edges held"""
    if s <= 0:
        return a
    a = np.asarray(a, np.float32)
    r = int(np.ceil(3 * s))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    k = (k / k.sum()).astype(np.float32)
    for axis in (0, 1):
        pad = [(0, 0)] * a.ndim
        pad[axis] = (r, r)
        b = np.pad(a, pad, "edge")
        n = b.shape[axis]
        size = 1 << int(np.ceil(np.log2(n + 2 * r + 1)))
        shape = [1] * a.ndim
        shape[axis] = -1
        f = np.fft.irfft(np.fft.rfft(b, size, axis) * np.fft.rfft(k, size).reshape([-1 if i == axis else 1 for i in range(a.ndim)]), size, axis)
        cut = [slice(None)] * a.ndim
        cut[axis] = slice(2 * r, 2 * r + a.shape[axis])
        a = f[tuple(cut)].astype(np.float32)
    return a


def edt(m, most=64):
    """how far each px of `m` lies from what is not `m`, exact up to `most` px"""
    m = np.asarray(m, bool)
    h, w = m.shape
    far = np.float32(most + 1)
    g = np.where(m, far, 0).astype(np.float32)
    for y in range(1, h):
        g[y] = np.minimum(g[y], g[y - 1] + 1)
    for y in range(h - 2, -1, -1):
        g[y] = np.minimum(g[y], g[y + 1] + 1)
    g2 = g * g
    out = g2.copy()
    for s in range(1, most + 1):
        out[:, s:] = np.minimum(out[:, s:], g2[:, :-s] + s * s)
        out[:, :-s] = np.minimum(out[:, :-s], g2[:, s:] + s * s)
    return np.sqrt(out)


# ---- shapes: under 0 inside ----
def disc(x, y, cx, cy, r):
    return np.hypot(x - cx, y - cy) - r


def box(x, y, x0, y0, x1, y1, r=0.0):
    u, v = np.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r, np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r
    return np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - r


def poly(x, y, points):
    """a polygon of straight sides"""
    d, s = np.full(x.shape, np.inf, np.float32), np.ones(x.shape, np.float32)
    n = len(points)
    for i in range(n):
        (ax, ay), (bx, by) = points[i], points[i - 1]
        ex, ey, wx, wy = bx - ax, by - ay, x - ax, y - ay
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        a, b, c = y >= ay, y < by, ex * wy > ey * wx
        s = np.where((a & b & c) | (~a & ~b & ~c), -s, s)
    return s * np.sqrt(d)


def round_poly(x, y, points, r):
    """its corners round: the polygon drawn in by r and let out again"""
    c = np.mean(points, 0)
    # each side moved in by r, the new corners where they meet
    n = len(points)
    area = sum(points[i - 1][0] * points[i][1] - points[i][0] * points[i - 1][1] for i in range(n))
    lines = []
    for i in range(n):
        a, b = np.array(points[i - 1], float), np.array(points[i], float)
        e = (b - a) / np.hypot(*(b - a))
        nrm = np.array([-e[1], e[0]]) * (1 if area > 0 else -1)
        lines.append((a + nrm * r, e))
    inner = []
    for i in range(n):
        (p, u), (q, v) = lines[i], lines[(i + 1) % n]
        t = np.linalg.solve(np.array([u, -v]).T, q - p)
        inner.append(tuple(p + u * t[0]))
    del c
    return poly(x, y, inner) - r


# ---- metal ----
# aged gold: brown-violet in its hollows, never flat yellow
# the gold of the whole app (the lacquer of button2, bt_frame, cx_base): bright and warm, its shade is amber, not brown
GOLD = [(0, "#441500"), (0.14, "#893d00"), (0.3, "#c06600"), (0.46, "#e88a01"), (0.6, "#f8a802"), (0.74, "#fcc81a"), (0.88, "#fce95a"), (1, "#fdfbe3")]
BRASS = [(0, "#3a1200"), (0.18, "#7a3400"), (0.4, "#ae5501"), (0.6, "#d67101"), (0.78, "#f39702"), (0.92, "#fcc30a"), (1, "#fce345")]
# what is cut like a title: its deep side, its face under a wide light with the hard line of the horizon, the cut between them
SIDE = [(0, "#2c0c0a"), (0.3, "#6a2c0a"), (0.6, "#b06414"), (0.85, "#eab04a"), (1, "#ffe9a8")]
FACE = [(0, "#fffdf0"), (0.16, "#fff0bc"), (0.44, "#ffd97a"), (0.5, "#ffcf62"), (0.54, "#d98d22"), (0.7, "#efae3a"), (0.9, "#ffd878"), (1, "#fff0b8")]
CUT = [(0, "#5a2408"), (0.2, "#8c470e"), (0.42, "#d08a24"), (0.6, "#ffcb58"), (0.8, "#fff0b8"), (1, "#ffffff")]


def normals(h):
    gy, gx = np.gradient(h)
    nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
    return -gx * nz, -gy * nz, nz


def mirror(h, k=1.0, turn=0.0):
    """what polished metal of this relief shows, 0..1: a wide light over it on the left, the hard dark of the horizon, a warm bounce from below"""
    nx, ny, nz = normals(h * k)
    rx, ry = 2 * nz * nx, 2 * nz * ny
    if turn:
        c, s = np.cos(turn), np.sin(turn)
        rx, ry = rx * c - ry * s, rx * s + ry * c
    v = 0.47 - 0.36 * ry - 0.16 * rx
    v = v + 0.36 * np.exp(-(((ry + 0.6 + 0.3 * rx) / 0.17) ** 2)) - 0.26 * np.exp(-(((ry - 0.3) / 0.15) ** 2)) + 0.2 * np.exp(-(((ry - 0.74) / 0.16) ** 2))
    return v


def dome(d, r):
    """the height of a round bead or tube whose edge is where `d` (inside > 0) is 0, `r` its half width"""
    u = np.clip(d / r, 0, 1)
    return r * np.sqrt(np.clip(1 - (1 - u) ** 2, 0, 1))


@functools.lru_cache(8)
def grain(h, w, sy, sx, seed=5):
    """a noise stretched along x or y, -1..1"""
    a = np.random.default_rng(seed).normal(size=(h, w)).astype(np.float32)
    if sx:
        n = int(3 * sx)
        k = np.exp(-0.5 * (np.arange(-n, n + 1) / sx) ** 2)
        a = np.apply_along_axis(lambda v: np.convolve(v, k, "same"), 1, a) if w < 700 else blur_axis(a, sx, 1)
    if sy:
        a = blur_axis(a, sy, 0)
    return np.clip(a / (a.std() * 2.2), -1, 1)


def blur_axis(a, s, axis):
    r = int(np.ceil(3 * s))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    size = 1 << int(np.ceil(np.log2(a.shape[axis] + 2 * r + 1)))
    shape = [-1 if i == axis else 1 for i in range(a.ndim)]
    f = np.fft.irfft(np.fft.rfft(a, size, axis) * np.fft.rfft(k, size).reshape(shape), size, axis)
    cut = [slice(None)] * a.ndim
    cut[axis] = slice(r, r + a.shape[axis])
    return f[tuple(cut)].astype(np.float32)


# ---- laying one thing on another (rgb 0..255, alpha 0..1) ----
class Sheet:
    def __init__(self, h, w):
        self.rgb, self.a = np.zeros((h, w, 3), np.float32), np.zeros((h, w), np.float32)

    def lay(self, colour, k):
        k = np.asarray(k, np.float32)
        out = k + self.a * (1 - k)
        c = np.broadcast_to(np.asarray(colour, np.float32), self.rgb.shape)
        self.rgb = np.where(out[..., None] > 1e-4, (c * k[..., None] + self.rgb * (self.a * (1 - k))[..., None]) / np.maximum(out, 1e-4)[..., None], 0)
        self.a = out

    def light(self, colour, k):
        """added to what is there"""
        self.rgb = self.rgb + np.asarray(colour, np.float32) * np.asarray(k, np.float32)[..., None]

    def shade(self, k, colour=(6, 2, 22)):
        k = np.asarray(k, np.float32)[..., None]
        self.rgb = self.rgb * (1 - k) + np.asarray(colour, np.float32) * k

    def image(self, w=None, h=None):
        a = np.dstack([np.clip(self.rgb, 0, 255), np.clip(self.a, 0, 1) * 255]).astype(np.uint8)
        im = Image.fromarray(a)
        return shrunk(im, w, h) if w else im


def shrunk(im, w, h):
    return im.convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")
