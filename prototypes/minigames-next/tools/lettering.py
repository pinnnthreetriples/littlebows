# The lettering of the whole app, painted by the app's own rule: what src/ui/pixi/sticker.ts draws on a canvas, for the words and numbers of the reels that are pictures
# (make-words.py, make-show.py, make-sum.py, make-lacquer.py, home_theatre.py). numpy and Pillow only. Not one look value is written here: the face, its weight, the colours, how wide the outline, how deep the
# side, how soft the shadow, how far apart two words are read out of src/design (type-set.ts, parts/ui.ts, tokens.ts), so a change of the app's letters is a change of these too: run the tools again.
#   A word of the size `size` is: the outline (half of `sw` is seen) and the letters in `under`, `depth` deep, on a tight shadow; the outline in `stroke`; the letters in their gradient.
import functools
import json
import pathlib
import re
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from relief import blur, ramp

SRC = pathlib.Path(__file__).resolve().parent.parent / "src"
UNIT = 3  # units of the stage a css px: it is 1170 wide on a phone of 390


# the look as the game has it: its own files are run, not read (Node takes the types off), so that a colour is what the app draws after design/brand.ts
_ASK = """
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, next) => next(/^\\.\\.?\\/[^.]*$/.test(s) ? s + ".ts" : s, c) });
const [{ typeSet }, { uiLook }, { palette }] = await Promise.all(["type-set", "parts/ui", "tokens"].map((f) => import(`file://${process.argv[1]}/${f}.ts`)));
console.log(JSON.stringify({ gold: typeSet.win, rule: uiLook.sticker, inks: palette }));
"""
_look = json.loads(subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", _ASK, str(SRC / "design")], check=True, capture_output=True, text=True).stdout)
# the set's gold letters: every word and number that is no title of a ribbon; the shares of a letter's size
GOLD, RULE, INKS = _look["gold"], _look["rule"], {k: f"#{v:06x}" for k, v in _look["inks"].items()}
SOFT, TIGHT = RULE["shadow"], RULE["dressed"]["shadow"]


def rgb(name):
    return np.array([int(INKS[name][i:i + 2], 16) for i in (1, 3, 5)], np.float32)


@functools.lru_cache(64)
def font(script, px):
    f = ImageFont.truetype(str(SRC / "assets" / "fonts" / f"unbounded-{script}-wght-normal.woff2"), px)
    f.set_variation_by_axes([GOLD["weight"]])
    return f


def _runs(word):
    """as a browser shapes it: a piece for each file of the face"""
    return [m[0] for m in re.finditer(r"[\u0400-\u04ff]+|[^\u0400-\u04ff]+", word)]


def _font(run, px):
    return font("cyrillic" if "\u0400" <= run[0] <= "\u04ff" else "latin", px)


CAP = (lambda b: (b[3] - b[1]) / 1000)(font("cyrillic", 1000).getbbox("Н"))  # how high a capital is, a share of the size


def places(text, size):
    """every letter and where its own origin stands, units; how wide it all is. The letters of a word as the face sets them, two words `wordGap` of the size apart at the least"""
    big, x, out = 1000, 0.0, []
    for part in re.split(r"( +)", text):
        if not part:
            continue
        if part[0] == " ":
            x += len(part) * max(font("latin", big).getlength(" ") / big, RULE["wordGap"]) * size
            continue
        for run in _runs(part):
            f = _font(run, big)
            out += [(ch, x + (f.getlength(run[:i + 1]) - f.getlength(ch)) / big * size) for i, ch in enumerate(run)]
            x += f.getlength(run) / big * size
    return out, x


def wide(text, size):
    return places(text, size)[1]


@functools.lru_cache(256)
def _box(ch):
    f = _font(ch, 1000)
    m = Image.new("L", (3000, 1600))
    ImageDraw.Draw(m).text((500, 1200), ch, font=f, fill=255, anchor="ls")
    x0, y0, x1, y1 = m.point(lambda v: 255 * (v > 127)).getbbox()
    return (x0 - 500) / 1000, (x1 - 500) / 1000, (y0 - 1200) / 1000, (y1 - 1200) / 1000


def ink(ch, size):
    """where a letter's ink begins and ends across, from its origin, units"""
    return _box(ch)[0] * size, _box(ch)[1] * size


def tail(text, size):
    """how far the lowest letter («Д», «Щ», a comma) hangs under the line, units: its side and shadow want so much more room there"""
    return max(0.0, *(_box(ch)[3] for ch in text if ch != " ")) * size


def level(im, box, add):
    """what of the painted `im` is kept, top and bottom: `add` px were given to the tails, and as many stay clear over the letters, so that these stand where they stood without them"""
    more = max(0, box[3] - (im.height - round(add)))
    return box[1] - more, box[3]


def outline(size):
    """how far the outline goes out of a letter, how deep its side is, units"""
    return RULE["dressed"]["sw"] * size / 2, RULE["dressed"]["depth"] * size


def _stroked(row, size, box, base, s, edge):
    """how much of each px the letters cover, let out by `edge` units with round corners"""
    m = np.zeros((round(box[1] * s), round(box[0] * s)), np.float32)
    for ch, x in row:
        im = Image.new("L", m.shape[::-1])
        ImageDraw.Draw(im).text((x * s, base * s), ch, font=_font(ch, size * s), fill=255, anchor="ls", stroke_width=edge * s)
        m = np.maximum(m, np.asarray(im, np.float32) / 255)
    return m


def bare(row, size, box, base, s=4):
    """how much of each px the letters alone cover, 0..1: what is stamped or carved in their shape"""
    return _stroked(row, size, box, base, s, 0)


def _shadow(line, deep, s, c):
    # (a canvas blurs by a gaussian of half the number it is told)
    return blur(_down(line, round((deep + c["dy"] * UNIT) * s)), c["blur"] * UNIT * s / 2) * c["alpha"]


def shadow(row, size, box, base, s=4):
    """the wide shadow alone, 0..1"""
    edge, deep = outline(size)
    return _shadow(_stroked(row, size, box, base, s, edge), deep, s, SOFT)


def paint(row, size, box, base, s=4, soft=False):
    """The letters `row` ([(letter, x)], units) on a sheet of `box` units (w, h), their line `base` units under its top, `s` px a unit: float rgba, 0..255.
    `soft`: the wide shadow of the app's letters that stand over what runs (its «ТУРБО!» on the wheel) under the tight one"""
    edge, deep = outline(size)
    fill = _stroked(row, size, box, base, s, 0)
    line = np.maximum(_stroked(row, size, box, base, s, edge), fill)
    side = line.copy()
    for i in range(1, round(deep * s) + 1):
        side[i:] = np.maximum(side[i:], line[:-i])
    out = np.zeros((*fill.shape, 4), np.float32)
    for c in (SOFT, TIGHT) if soft else (TIGHT,):
        _over(out, rgb("ink6"), _shadow(line, deep, s, c))
    _over(out, rgb(GOLD["under"]), side)
    _over(out, rgb(GOLD["stroke"]), line)
    stops = [(i / (len(GOLD["fill"]) - 1), INKS[c]) for i, c in enumerate(GOLD["fill"])]
    y = ((np.arange(len(fill)) + 0.5) / s - base) / size
    v = np.clip((y + RULE["fillTop"]) / (RULE["fillTop"] + RULE["fillBottom"]), 0, 1)
    _over(out, ramp(v, stops)[:, None], fill)
    out[..., 3] *= 255
    return out


def hot(row, size, box, base, s=4):
    """The same letters as the app lights them up (a sticker's `hot` twin, it lies over the calm ones): white, a thin gold line, a gold glow round them"""
    H = RULE["hot"]
    fill = _stroked(row, size, box, base, s, 0)
    line = np.maximum(_stroked(row, size, box, base, s, outline(size)[0] * H["stroke"]), fill)
    out = np.zeros((*fill.shape, 4), np.float32)
    _over(out, rgb("gold3"), blur(line, H["blur"] * UNIT * s / 2) * H["glowAlpha"])
    _over(out, rgb("gold3"), line)
    _over(out, rgb("white"), fill)
    out[..., 3] *= 255
    return out


def _down(m, n):
    """pushed `n` px down"""
    out = np.zeros_like(m)
    out[n:] = m[:len(m) - n]
    return out


def _over(dst, colour, a):
    a, under = a[..., None], dst[..., 3:4]
    out = a + under * (1 - a)
    dst[..., :3] = np.where(out > 1e-4, (colour * a + dst[..., :3] * under * (1 - a)) / np.maximum(out, 1e-4), 0)
    dst[..., 3:4] = out


def image(a):
    return Image.fromarray(np.uint8(np.clip(a + 0.5, 0, 255)))


def shrunk(im, w, h):
    return im.convert("RGBa").resize((round(w), round(h)), Image.LANCZOS).convert("RGBA")
