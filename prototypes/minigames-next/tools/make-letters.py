# A word of «Барабаны» in the gold of the slot's numbers: python3 tools/make-letters.py "ОТЛИЧНО!" out.png [--height 330] [--gap .23] [--rim 9.6] [--arch .26]
# (numpy, Pillow, scipy, fontTools, brotli). The game's own display face (Unbounded, weight 700) in its own width with air between the letters, gilded
# with a cushion of light, in a dark chocolate enamel; `--rim` 0 leaves out the thin gold lip round it, as the numbers are (rl_bw_d*, rl_tag_d*, rl_abc).
# --height: the capitals' height, px (draw at 1.5 to 2 times of what the screen shows); --gap: between two letters, a share of that height;
# --arch: how much taller the middle of the word is than its ends (0: a straight line).
import argparse
import functools
import io
import pathlib

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

FONTS = pathlib.Path(__file__).resolve().parent.parent / "src/assets/fonts"
WEIGHT, SPACE = 700, 0.55
CHOCOLATE = [(0, "#8a4c1c"), (0.4, "#4a2008"), (1, "#260c02")]
SIDE = [(0, "#8a4200"), (0.25, "#5e2a08"), (1, "#240c02")]
FACE = [
    (0, "#fff6b0"),
    (0.10, "#ffea70"),
    (0.32, "#ffd52e"),
    (0.50, "#ffb81c"),
    (0.535, "#f59a10"),
    (0.72, "#ffa81a"),
    (0.9, "#ffc640"),
    (1, "#ffe27a"),
]
GOLD = [
    (0, "#3d1200"),
    (0.16, "#7a2f00"),
    (0.32, "#c06a06"),
    (0.48, "#f0a417"),
    (0.62, "#ffc83c"),
    (0.78, "#ffe482"),
    (0.9, "#fff6cf"),
    (1, "#ffffff"),
]


@functools.cache
def font(script, size):
    raw = io.BytesIO()
    face = TTFont(FONTS / f"unbounded-{script}-wght-normal.woff2")
    face.flavor = None
    face.save(raw)
    raw.seek(0)
    out = ImageFont.truetype(raw, size)
    out.set_variation_by_axes([WEIGHT])
    return out


def letter(ch, height):
    """The coverage of one letter, cut to its ink across; its row 0 is .3 of the height over the capitals' top."""
    script = "cyrillic" if "\u0400" <= ch <= "\u04ff" else "latin"
    cap = font("cyrillic", 1000).getbbox("Н")
    f = font(script, round(2000 * height / (cap[3] - cap[1])))
    im = Image.new("L", (round(f.getlength(ch)) + 160, round(height * 3.4)))
    top = f.getbbox("Н" if script == "cyrillic" else "H")[1]
    ImageDraw.Draw(im).text((80, round(height * 0.6) - top), ch, font=f, fill=255)
    a = (
        np.asarray(
            im.resize((im.width // 2, round(height * 1.7)), Image.LANCZOS)
        ).astype(np.float32)
        / 255
    )
    ink = np.where(a.max(0) > 0.3)[0]
    return a[:, ink[0] : ink[-1] + 1]


def line(text, height, gap):
    x, row = 0, []
    for ch in text:
        if ch == " ":
            x += SPACE * height
            continue
        g = letter(ch, height)
        row.append((g, round(x)))
        x += g.shape[1] + gap * height
    m = np.zeros((row[0][0].shape[0], round(x - gap * height) + 2), np.float32)
    for g, at in row:
        m[:, at : at + g.shape[1]] = np.maximum(m[:, at : at + g.shape[1]], g)
    return m


def arch(m, k):
    h, w = m.shape
    bow = k * 0.27
    tall, u = int(h * (1 + k + bow)), (np.arange(w) - w / 2) / (w / 2)
    s, foot = 1 + k * (1 - u * u), tall - 1 - h * bow * (1 - u * u)
    src = (np.arange(tall)[:, None] - (foot - h * s)) / s
    return nd.map_coordinates(
        m, [src, np.broadcast_to(np.arange(w), (tall, w))], order=1, mode="constant"
    ).astype(np.float32)


def ramp(v, stops):
    xs = [s[0] for s in stops]
    return np.stack(
        [
            np.interp(
                np.clip(v, 0, 1),
                xs,
                [int(s[1][1 + 2 * k : 3 + 2 * k], 16) for s in stops],
            )
            for k in range(3)
        ],
        -1,
    )


def over(dst, rgb, a):
    a, under = a[..., None], dst[..., 3:4]
    out = a + under * (1 - a)
    dst[..., :3] = np.where(
        out > 1e-4,
        (rgb * a + dst[..., :3] * under * (1 - a)) / np.maximum(out, 1e-4),
        0,
    )
    dst[..., 3:4] = out


def edge(d):
    return np.clip(d + 0.5, 0, 1)


def light(h):
    gy, gx = np.gradient(h)
    nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
    return -gx * nz, -gy * nz, nz


def studio(nx, ny, nz):
    """What a gold thing mirrors: a wide light over it to the left, the hard line of the horizon, a warm bounce from below."""
    ry, rx = -2 * nz * ny, 2 * nz * nx
    v = (
        0.50
        + 0.42 * ry
        - 0.10 * rx
        + 0.30 * np.exp(-(((ry - 0.62 + 0.25 * rx) / 0.16) ** 2))
    )
    return (
        v
        - 0.30 * np.exp(-(((ry + 0.28) / 0.14) ** 2))
        + 0.20 * np.exp(-(((ry + 0.72) / 0.16) ** 2))
    )


def gild(m, enamel, depth, bevel, rim):
    """`enamel`: the chocolate round the letters, `depth`: their side, `bevel`: of the gold, `rim`: the gold lip round it all; px."""
    m = np.pad(m, int(enamel + rim + depth + 24))
    h, w = m.shape
    sd = nd.gaussian_filter(
        np.where(
            m > 0.5,
            nd.distance_transform_edt(m > 0.5),
            -nd.distance_transform_edt(m <= 0.5),
        ),
        1.3,
    )
    im, rows = np.zeros((h, w, 4), np.float32), np.where((m > 0.5).any(1))[0]
    ty = np.clip(
        (np.arange(h)[:, None] - rows[0]) / (rows[-1] - rows[0]), 0, 1
    ) * np.ones((1, w))
    whole = sd + enamel + rim
    lip, shade, k = edge(whole), np.zeros((h, w)), np.zeros((h, w))
    for i in range(int(depth), 0, -1):
        s = np.roll(lip, i, 0)
        k = np.where(s > 0.5, i / int(depth), k)
        shade = np.maximum(shade, s)
    over(
        im,
        np.array([26, 8, 2]),
        nd.gaussian_filter(np.roll(shade, int(depth * 0.5), 0), max(3, depth * 0.45))
        * 0.6,
    )
    over(
        im,
        np.clip(
            ramp(k, SIDE if rim else CHOCOLATE)
            + np.exp(-(((k - 0.08) / 0.07) ** 2))[..., None] * np.array([120, 60, 20]),
            0,
            255,
        ),
        shade,
    )
    if rim:
        d = (
            np.sqrt(np.clip(1 - (np.clip(whole / rim, 0, 2) - 1) ** 2, 0, 1))
            * rim
            * 0.62
        )
        over(im, ramp(studio(*light(nd.gaussian_filter(d, 1))), GOLD), lip)
    b = sd + enamel
    hollow = (
        -np.sin(np.pi * np.clip(b / enamel, 0, 1)) * enamel * 0.35
        if rim
        else np.sqrt(np.clip(1 - (1 - np.clip(b / (enamel * 0.6), 0, 1)) ** 2, 0, 1))
        * enamel
        * 0.5
    )
    ny = light(nd.gaussian_filter(hollow, 1))[1]
    col = ramp(0.25 + 0.6 * ty, CHOCOLATE) * (1 + 1.1 * np.clip(-ny, -0.5, 1))[
        ..., None
    ] + np.clip(-ny, 0, 1)[..., None] ** 2 * np.array([120, 80, 40])
    over(im, np.clip(col, 0, 255), edge(b))
    d = np.clip(sd, 0, None)
    v = studio(
        *light(
            nd.gaussian_filter(
                bevel * 0.72 * np.sqrt(1 - (1 - np.clip(d / bevel, 0, 1)) ** 2),
                max(1, bevel * 0.11),
            )
        )
    )
    flat = np.clip((d - bevel * 0.9) / (bevel * 0.3), 0, 1)[..., None]
    cy, cx = np.gradient(nd.gaussian_filter(np.clip(d - bevel, 0, None), bevel * 0.8))
    face = (
        ramp(ty + 0.10 * np.clip(-cy, -1, 1), FACE)
        * (1 + 0.10 * np.clip(-cy - 0.25 * cx, -1, 1))[..., None]
    )
    col = ramp(v, GOLD) * (1 - flat) + face * flat
    col *= (1 - 0.34 * np.exp(-(((d - bevel * 1.02) / (bevel * 0.14 + 0.6)) ** 2)))[
        ..., None
    ]
    col += (np.array([255, 252, 226]) - col) * (
        0.45 * (1 - ty) * np.exp(-(((d - bevel * 1.34) / (bevel * 0.12 + 0.6)) ** 2))
    )[..., None]
    over(im, np.clip(col, 0, 255), edge(sd))
    im[..., 3] *= 255
    return Image.fromarray(np.uint8(np.clip(im, 0, 255)))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("text")
    p.add_argument("out")
    p.add_argument("--height", type=int, default=330)
    p.add_argument("--gap", type=float, default=0.23)
    p.add_argument("--rim", type=float, default=9.6)
    p.add_argument("--arch", type=float, default=0)
    a = p.parse_args()
    m, k = line(a.text, a.height, a.gap), a.height / 330
    im = gild(arch(m, a.arch) if a.arch else m, 9 * k, 20 * k, 10 * k, a.rim * k)
    im.crop(im.getchannel("A").point(lambda v: 255 * (v > 6)).getbbox()).save(
        a.out, optimize=True
    )


if __name__ == "__main__":
    main()
