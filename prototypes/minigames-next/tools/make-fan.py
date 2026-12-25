# The gold work the pictures of a discount share (make-sale.py, make-home.py): tubes and reliefs of gold, brilliants in their settings. (numpy, scipy)
import numpy as np
from scipy.ndimage import gaussian_filter as blur

GOLD = [(0, "#3f1602"), (0.22, "#8a4306"), (0.45, "#d98712"), (0.64, "#fbbb2c"), (0.82, "#ffdf70"), (1, "#fffbe0")]
DARK = np.array([38, 14, 3.0])
FINE = 3  # px a unit while it is drawn


def ramp(v, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [int(s[1][i:i + 2], 16) for s in stops]) for i in (1, 3, 5)], -1)


def relief(h, soft=0.8, hard=1.0):
    """gold of the height `h`, units, lit from above on the left"""
    gy, gx = np.gradient(blur(h, soft * FINE) * FINE)
    n = np.sqrt(gx**2 + gy**2 + 1)
    lam = (-gx * -0.5 - gy * -0.72 + 0.62) / n
    spec = np.clip((-gx * -0.32 - gy * -0.5 + 0.86) / n, 0, 1) ** 26
    return ramp(np.clip(0.12 + 0.62 * lam * hard + 0.55 * spec, 0, 1), GOLD)


def tube(d, lo, hi):
    u = np.clip((d - lo) / (hi - lo), 0, 1)
    return np.sqrt(np.clip(1 - (2 * u - 1) ** 2, 0, 1)) * (hi - lo) / 2


def put(a, k, colour):
    a[..., :3] = a[..., :3] * (1 - k[..., None]) + colour * k[..., None]


def on(k):
    return np.clip(k * FINE, 0, 1)


def gem(a, x, y, r, seed, grid):
    """a round brilliant in its own gold setting; `grid`: where each px of the picture is, units, y upwards"""
    X, Y = grid
    q, f = np.hypot(X - x, Y - y), np.arctan2(Y - y, X - x)
    rng = np.random.default_rng(seed)
    put(a, on(r + r * 0.34 - q), relief(tube(r * 1.34 - q, 0, r * 0.42) * 1.2, 0.4))
    n = 8
    cell = np.floor((f / (2 * np.pi) + 0.5) * n * 2).astype(int) % (n * 2)
    out, inn = rng.uniform(0.18, 0.95, n * 2), rng.uniform(0.45, 1, n * 2)
    v = np.where(q < r * 0.46, 0.84 + 0.16 * (Y - y) / r, np.where(q < r * 0.74, inn[cell], out[cell]))
    v = v * 0.75 + 0.25 * np.clip(0.6 + 0.6 * (Y - y - X + x) / r / 1.5, 0, 1)
    put(a, on(r - q), blur_rgb(ramp(v, STONE)) if r > 12 else ramp(v, WHITE))
    put(a, np.exp(-(((X - x + r * 0.34) / (r * 0.2)) ** 2 + ((Y - y - r * 0.38) / (r * 0.15)) ** 2)), np.array([255, 255, 255.0]))


STONE = [(0, "#6b3208"), (0.3, "#b8731c"), (0.6, "#efc064"), (0.85, "#ffe9b0"), (1, "#ffffff")]
WHITE = [(0, "#9a8a7a"), (0.3, "#d2c4b4"), (0.6, "#f4ece2"), (1, "#ffffff")]


def blur_rgb(c):
    return np.stack([blur(c[..., i], 0.25 * FINE) for i in range(3)], -1)
