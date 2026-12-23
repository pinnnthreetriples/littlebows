# The ruby of the reels' console: python3 tools/make-ruby.py   (numpy, Pillow)
# A round brilliant is cut out of planes and looked into with real rays: refracted at the crown, thrown about by the pavilion, dyed by the way they went in the stone.
# So its facets are true at any size. It writes art/home/rl_gem.png (the stone in the studio's light), and into art/, for they have no twin there: rl_gem_hot (the fire in its heart, broken by the facets: added to it),
# rl_gem_a, _b, _c (what flashes when the light stands a third of a turn further each time: added too, one after another, the stone sparkles as if it turned).
import pathlib
import sys

import numpy as np
from PIL import Image
from relief import blur

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
N, OUT, INDEX = (580, 290, 1.77) if "quick" in sys.argv else (1160, 580, 1.77)
R = 1.0
TAU = 2 * np.pi


def planes():
    """outward normals and how far each plane lies from the middle"""
    ns, ds = [], []

    def cut(tilt, turn, at_r, at_z, side=1):
        t, f = np.radians(tilt), np.radians(turn)
        ns.append((np.sin(t) * np.cos(f), np.sin(t) * np.sin(f), side * np.cos(t)))
        ds.append(np.sin(t) * at_r + np.cos(t) * at_z)

    girdle, table, crown = 0.03, 0.6, 34.0
    top = girdle + (R - table) * np.tan(np.radians(crown))
    ns.append((0, 0, 1))
    ds.append(top)
    for k in range(8):
        cut(crown, 45 * k, R, girdle)
        cut(20.0, 45 * k + 22.5, table * np.cos(np.pi / 8), top)
        for s in (-1, 1):
            cut(42.5, 45 * k + 22.5 + s * 11.0, R * np.cos(np.radians(11.25)) * 1.012, girdle)
    # under it the stone is cut in four storeys, each turned against the one over it: its table is full of small fires, not one blank pane
    for n, tilt, at, off in ((8, 55.0, 1.0, 0.5), (8, 46.0, 0.83, 0.0), (8, 40.0, 0.62, 0.5), (8, 36.0, 0.36, 0.0)):
        deep = np.interp(at, [0.36, 0.62, 0.83, 1.0], [0.03 + 0.243 + 0.217 + 0.214, 0.03 + 0.243 + 0.217, 0.03 + 0.243, 0.03])
        for k in range(n):
            cut(tilt, 360 / n * (k + off), at, deep, -1)
    for k in range(48):
        cut(90, 7.5 * k, R, 0)
    return np.array(ns, np.float32), np.array(ds, np.float32)


P, D = planes()


def lobe(d, az, el, wide, sharp=4.0):
    """a lamp of the studio: soft, in one direction"""
    a, e = np.radians(az), np.radians(el)
    l = np.array([np.cos(e) * np.cos(a), np.cos(e) * np.sin(a), np.sin(e)], np.float32)
    return np.exp(-((np.maximum(0, 1 - d @ l) / wide) ** (sharp / 2)))


def studio(d):
    """what stands round the stone: a great light over it on the left, lamps in a ring with the dark between them, a warm floor, the dark where the eye is"""
    z, turn = d[..., 2], np.arctan2(d[..., 1], d[..., 0])
    ring = np.exp(-(((z - 0.6) / 0.22) ** 2))
    v = 0.05 + 0.75 * ring * np.clip(0.5 + 0.9 * np.cos(5 * turn + 0.7), 0, 1)
    v = v + 3.4 * lobe(d, 235, 45, 0.1) + 1.8 * lobe(d, 318, 34, 0.05) + 1.2 * lobe(d, 100, 28, 0.05) + 0.9 * lobe(d, 20, 58, 0.04)
    v = v * (1 - 0.85 * np.exp(-(((1 - z) / 0.06) ** 2)))
    return np.where(z > 0, v, 0.04 + 0.03 * z)


def flashes(turn):
    def light(d):
        v = 0
        for k, (el, w) in enumerate(((38, 0.018), (52, 0.012), (24, 0.014), (62, 0.01))):
            v = v + 3.2 * lobe(d, turn + 90 * k + 17 * k * k, el, w, 3)
        return np.where(d[..., 2] > 0, v, 0)

    return light


def trace(world, dye=(0.06, 1.9, 1.05), fire=0.0, mirror=1.0, bounces=9):
    """light to the eye for every px; `fire`: the stone's heart glows itself"""
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    x, y = (x - N / 2 + 0.5) / (N / 2) * 1.004, (y - N / 2 + 0.5) / (N / 2) * 1.004
    inside = np.hypot(x, y) < 0.9985
    p = np.stack([x[inside], y[inside]], -1)
    up = P[:, 2] > 0.01
    z = (D[up] - p @ P[up, :2].T) / P[up, 2]
    face = np.flatnonzero(up)[z.argmin(1)]
    q = np.concatenate([p, z.min(1, keepdims=True)], 1)
    n = P[face]
    look = np.array([0, 0, -1], np.float32)
    cos = n[:, 2]
    back = look + 2 * cos[:, None] * n
    f0 = ((INDEX - 1) / (INDEX + 1)) ** 2
    fresnel = f0 + (1 - f0) * (1 - cos) ** 5
    k = 1 / INDEX
    ray = k * look + (k * cos - np.sqrt(1 - k * k * (1 - cos * cos)))[:, None] * n
    c = np.zeros((len(q), 3), np.float32)
    dye = np.array(dye, np.float32)
    left, way = 1 - fresnel, np.zeros(len(q), np.float32)
    heart, hot = np.array([0, 0.02, -0.34], np.float32), np.array([1.0, 0.16, 0.2], np.float32)
    for _ in range(bounces):
        run = ray @ P.T
        with np.errstate(divide="ignore", invalid="ignore"):
            t = np.where(run > 1e-5, (D - q @ P.T) / run, np.inf)
        t = np.maximum(t, 0)
        hit = t.argmin(1)
        far = t[np.arange(len(q)), hit]
        if fire:
            for s in (0.17, 0.5, 0.83):
                at = q + ray * (far * s)[:, None]
                glow = np.exp(-(((at - heart) ** 2).sum(1)) / 0.05)
                c += (left * glow * far / 3 * fire)[:, None] * hot * np.exp(-dye * 0.35 * (way + far * s)[:, None])
        q = q + ray * far[:, None]
        way = way + far
        n = P[hit]
        cos = (ray * n).sum(1)
        sin2 = INDEX * INDEX * (1 - cos * cos)
        out = sin2 < 1
        co = np.sqrt(np.clip(1 - sin2, 0, 1))
        rs, rp = ((INDEX * cos - co) / (INDEX * cos + co)) ** 2, ((INDEX * co - cos) / (INDEX * co + cos)) ** 2
        r = np.where(out, (rs + rp) / 2, 1)
        if world:
            gone = INDEX * ray + (co - INDEX * cos)[:, None] * n
            c += np.where(out, left * (1 - r) * world(gone), 0)[:, None] * np.exp(-dye * way[:, None])
        left = left * r
        ray = ray - 2 * cos[:, None] * n
    if world and mirror:
        c += (fresnel * mirror * world(back))[:, None] * np.array([1, 0.5, 0.62], np.float32)
    a = np.zeros((N, N, 3), np.float32)
    a[inside] = c
    faces = np.full((N, N), -1)
    faces[inside] = face
    return a, faces, np.hypot(x, y)


def film(a, k):
    """as a film sees it: what is too bright goes to white softly"""
    a = a * k
    white = a.max(-1, keepdims=True)
    a = a + np.maximum(0, white - 0.9) * np.array([0.0, 0.34, 0.37])
    return 1 - np.exp(-a * 1.5)


def shrink(a):
    m = N // OUT
    return a.reshape(OUT, m, OUT, m, -1).mean((1, 3))


def save(a, name, alpha=None):
    a = np.clip(a, 0, 1)
    if alpha is None:
        alpha = a.max(-1)
        a = a / np.maximum(alpha, 1 / 255)[..., None]
    Image.fromarray(np.uint8(np.dstack([a, np.clip(alpha, 0, 1)]) * 255 + 0.5)).save((ART / "home" if name == "rl_gem" else ART) / f"{name}.png", optimize=True)


def main():
    a, faces, r = trace(studio)
    glow, _, _ = trace(None, fire=1.0)
    # the edges of the crown catch a line of light
    edge = np.zeros((N, N), np.float32)
    for s in (1, 2):
        for ax in (0, 1):
            edge = np.maximum(edge, (np.roll(faces, s, ax) != faces) * 1.0)
    edge = blur(edge, 1.0) * (r < 0.985)
    c = film(a * np.array([1, 0.62, 0.68]) + 0.75 * glow, 1.75)
    # no facet is black: the stone's own crimson stands in all of them, deeper to its edge; a wide soft light lies on its upper left, a glow comes up from its foot
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / (N / 2) - 1
    own = np.array([0.3, 0.004, 0.055]) * (1 - 0.45 * r * r)[..., None]
    c = 1 - (1 - np.clip(c, 0, 1)) * (1 - own)
    sheen = 0.2 * np.exp(-(((x + 0.34) / 0.5) ** 2 + ((y + 0.46) / 0.34) ** 2)) + 0.16 * np.exp(-(((x - 0.2) / 0.6) ** 2 + ((y - 0.72) / 0.2) ** 2))
    c = c + sheen[..., None] * np.array([1, 0.15, 0.24]) * (0.4 + 0.6 * c[..., :1])
    c = c + edge[..., None] * np.array([0.3, 0.13, 0.17]) * (0.35 + 0.65 * c[..., :1])
    # the bezel's shade on it
    shade = np.clip((r - 0.84) / 0.12, 0, 1) ** 2
    c = c * (1 - 0.8 * shade)[..., None] + (0.5 * shade * (1 - 0.6 * shade))[..., None] * np.array([0.26, 0.0, 0.05])
    solid = np.clip((0.9985 - r) * N / 2 / 1.5, 0, 1)
    save(shrink(c), "rl_gem", shrink(solid[..., None])[..., 0])
    hot = film(glow, 1.6) * (1 - np.clip((r - 0.6) / 0.4, 0, 1) ** 2)[..., None]
    save(shrink(hot), "rl_gem_hot")
    for i, name in enumerate("abc"):
        g, _, _ = trace(flashes(20 + 30 * i), dye=(0.1, 0.9, 0.7), mirror=3.0, bounces=7)
        # little of it in the middle: the signs stand there, and a flash over a digit tears it
        g = film(g, 1.2) * ((1 - np.clip((r - 0.86) / 0.13, 0, 1)) * (1 - 0.8 * np.clip((0.44 - r) / 0.12, 0, 1)))[..., None]
        save(shrink(g), f"rl_gem_{name}")


if __name__ == "__main__":
    main()
