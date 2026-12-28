# The lettering of the whole app, painted by the app's own rule: what src/ui/pixi/sticker.ts draws on a canvas, for the words and numbers of the reels that are pictures
# (make-words.py, make-show.py, make-sum.py, make-lacquer.py, home_theatre.py). numpy and Pillow only. Not one look value is written here: the face, its weight, the colours, how wide the outline, how deep the
# side, how soft the shadow, how far apart two words are read out of src/design (type-set.ts, parts/ui.ts, tokens.ts), so a change of the app's letters is a change of these too: run the tools again.
#   A word of the size `size` is: the outline (half of `sw` is seen) and the letters in `under`, `depth` deep, on a tight shadow; the outline in `stroke`; the letters in their gradient.
import functools
import hashlib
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
const [{ typeSet }, { uiLook }, { palette }] = await Promise.all(["type-set", "parts/ui", "tokens"].map((f) => import(`${process.argv[1]}/${f}.ts`)));
console.log(JSON.stringify({ gold: typeSet.win, rule: uiLook.sticker, inks: palette }));
"""
_look = json.loads(subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", _ASK, (SRC / "design").as_uri()], check=True, capture_output=True, text=True, encoding="utf-8").stdout)
# the set's gold letters: every word and number that is no title of a ribbon; the shares of a letter's size
GOLD, RULE, INKS = _look["gold"], _look["rule"], {k: f"#{v:06x}" for k, v in _look["inks"].items()}
SOFT, TIGHT, GLYPH = RULE["shadow"], RULE["dressed"]["shadow"], RULE.get("glyph", {})


def _glyph(ch):
    """optical adjustments for a sign (design/parts/ui.ts `sticker.glyph`): (scale, lift, gapBeforeDigit, gapAfterDigit)"""
    return GLYPH.get(ch, (1.0, 0.0, 0.0, 0.0))


def recipe_hash():
    """first 12 hex chars of SHA-256 over the app's display lettering recipe"""
    color_names = sorted({*GOLD["fill"], GOLD["stroke"], GOLD["under"], "ink6", "gold3", "white"})
    payload = {
        "weight": GOLD["weight"],
        "track": GOLD["track"],
        "fill": GOLD["fill"],
        "stroke": GOLD["stroke"],
        "under": GOLD["under"],
        "colors": {name: INKS[name] for name in color_names},
        "dressed": RULE["dressed"],
        "glyph": GLYPH,
        "fillTop": RULE["fillTop"],
        "fillBottom": RULE["fillBottom"],
        "wordGap": RULE["wordGap"],
        "shadow": RULE["shadow"],
        "hot": RULE["hot"],
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:12]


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
    """every letter and where its own origin stands, units; how wide it all is. The letters of a word as the face sets them, two words `wordGap` of the size apart at the least.
    Unlike sticker.ts (`hasGlyph` checks `t.length > 1`), standalone `%`, `×`, `−`, `+`, `:` are intentionally scaled/lifted here too because baked single-glyph sheets
    (`rl_abc`, `rl_dw`, `rl_dl`, `rl_tag_*`, `rl_ct_*`) are composed next to digits at runtime."""
    big, x, out = 1000, 0.0, []
    track = GOLD["track"] * (size / GOLD["size"])
    if any(ch in GLYPH for ch in text):
        space_w = max(font("latin", big).getlength(" ") / big, RULE["wordGap"]) * size
        for i, ch in enumerate(text):
            if ch == " ":
                x += space_w + (track if i + 1 < len(text) else 0)
                continue
            sc, _, gb, ga = _glyph(ch)
            prev = text[i - 1] if i > 0 else ""
            nxt = text[i + 1] if i + 1 < len(text) else ""
            if len(text) > 1 and prev.isascii() and prev.isdigit():
                x += gb * size
            f = _font(ch, big)
            out.append((ch, x))
            x += f.getlength(ch) / big * size * sc
            if len(text) > 1 and nxt.isascii() and nxt.isdigit():
                x += ga * size
            if i + 1 < len(text):
                x += track
        return out, x
    pos = 0
    for part in re.split(r"( +)", text):
        if not part:
            continue
        if part[0] == " ":
            x += len(part) * (max(font("latin", big).getlength(" ") / big, RULE["wordGap"]) * size + track)
            pos += len(part)
            continue
        for run in _runs(part):
            f = _font(run, big)
            for i, ch in enumerate(run):
                out.append((ch, x + (f.getlength(run[:i + 1]) - f.getlength(ch)) / big * size + i * track))
            x += f.getlength(run) / big * size + len(run) * track
            pos += len(run)
    if pos:
        x -= track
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
    sc = _glyph(ch)[0]
    return _box(ch)[0] * size * sc, _box(ch)[1] * size * sc


def tail(text, size):
    """how far the lowest letter («Д», «Щ», a comma) hangs under the line, units: its side and shadow want so much more room there"""
    return max(0.0, *((_box(ch)[3] * _glyph(ch)[0] - _glyph(ch)[1]) for ch in text if ch != " ")) * size


def level(im, box, add):
    """what of the painted `im` is kept, top and bottom: `add` px were given to the tails, and as many stay clear over the letters, so that these stand where they stood without them"""
    more = max(0, box[3] - (im.height - round(add)))
    return box[1] - more, box[3]


def outline(size):
    """how far the outline goes out of a letter, how deep its side is, units"""
    return RULE["dressed"]["sw"] * size / 2, RULE["dressed"]["depth"] * size


def _stroked(row, size, box, base, s, edge):
    """how much of each px the letters cover, let out by `edge` units with round corners (applies optical glyph scale/lift to standalone signs too — see `places()`)"""
    m = np.zeros((round(box[1] * s), round(box[0] * s)), np.float32)
    for ch, x in row:
        sc, lift, _, _ = _glyph(ch)
        dy = -lift * size
        im = Image.new("L", m.shape[::-1])
        ImageDraw.Draw(im).text((x * s, (base + dy) * s), ch, font=_font(ch, size * sc * s), fill=255, anchor="ls", stroke_width=edge * sc * s)
        m = np.maximum(m, np.asarray(im, np.float32) / 255)
    return m


def bare(row, size, box, base, s=4):
    """how much of each px the letters alone cover, 0..1: what is stamped or carved in their shape"""
    return _stroked(row, size, box, base, s, 0)


def _shadow(line, deep, size, s, c, proportional=False):
    # (a canvas blurs by a gaussian of half the number it is told)
    scale = size if proportional else UNIT
    return blur(_down(line, round((deep + c["dy"] * scale) * s)), c["blur"] * scale * s / 2) * c["alpha"]


def shadow(row, size, box, base, s=4):
    """the wide shadow alone, 0..1"""
    edge, deep = outline(size)
    return _shadow(_stroked(row, size, box, base, s, edge), deep, size, s, SOFT, proportional=False)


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
    for c, prop in ((SOFT, False), (TIGHT, True)) if soft else ((TIGHT, True),):
        _over(out, rgb("ink6"), _shadow(line, deep, size, s, c, prop))
    _over(out, rgb(GOLD["under"]), side)
    _over(out, rgb(GOLD["stroke"]), line)
    stops = [(i / max(1, len(GOLD["fill"]) - 1), INKS[c]) for i, c in enumerate(GOLD["fill"])]
    y = ((np.arange(len(fill)) + 0.5) / s - base) / size
    v = np.clip((y + RULE["fillTop"]) / (RULE["fillTop"] + RULE["fillBottom"]), 0, 1)
    _over(out, ramp(v, stops)[:, None], fill)
    if len(GOLD["fill"]) > 1:
        gl = RULE["dressed"]["gloss"]
        gloss = np.clip((-gl["bottom"] - y) / (RULE["fillTop"] - gl["bottom"]), 0, 1) * gl["alpha"]
        _over(out, rgb("white"), gloss[:, None] * fill)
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
