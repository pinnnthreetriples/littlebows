# The words of the reels: python3 tools/make-words.py [name ...]   (numpy, Pillow). Each is one picture, 1 px a unit of the stage.
# They are the letters of the whole app: lettering.py paints them by the rule of ui/pixi/sticker.ts, out of src/design, in the face's own proportions, on no plate. Two lines of one word are of
# one size; one that does not fit is smaller, never narrower. They stand over what runs, so they have the wide shadow the app gives such words («ТУРБО!» on the wheel).
# It writes art/rl_ww_*.png («Завод»), rl_vw_* (the video), rl_w_cool, the words that are thrown letter by letter (rl_ct_w*, rl_fw_w*) with the light in their shape (rl_ct_h*, rl_fw_h*), and the
# sheet of single letters (rl_abc). It prints the sizes: those of rl_ww_*, rl_fw_*, rl_vw_* go into design/parts/reelsDesk.ts `deskSize`, the others into reels.ts, the cuts into
# reelsGears.ts and reelsWind.ts, the letters' boxes into reelsAbc.ts.
import pathlib
import sys

import numpy as np
from PIL import Image

import lettering as L
from relief import blur, smooth

HERE = pathlib.Path(__file__).resolve().parent
ART = HERE.parent / "art"
S = 3  # px a unit while it is painted
LINE = 1.02  # from line to line, a share of the size: the side of the upper one ends over the lower one's outline
# the lines; how wide the widest may be and how high its capitals, units; a name instead of that: no bigger than that one
WORDS = {
    "hint": (("ТАПАЙ,", "ЗАВОДИ!"), 930, 116),
    "more": (("ЕЩЁ!",), 700, 138),
    "go": (("ДАВАЙ!",), 900, 138),
    "lasts": (("ЗАВОДА ХВАТИТ", "НА ВЕСЬ РЯД"), 880, 60),
    # the video is won; it is the player's own
    "rl_vw_0": (("ВИДЕО!",), 860, 138),
    "rl_vw_1": (("ТВОЁ ВИДЕО!",), 1040, 116),
    "rl_vw_2": (("ТВОЙ КЛЮЧ!",), 1000, 116),
    # a good win on the lines
    "rl_w_cool": (("КРУТО!",), 820, 138),
    # won tickets: 1, 2 to 4, 5 and more of them (i18n/reels/ru.ts `triesForm`)
    "rl_w_try0": (("ПОПЫТКА",), 900, 128), "rl_w_try1": (("ПОПЫТКИ",), 900, "rl_w_try0"), "rl_w_try2": (("ПОПЫТОК",), 900, "rl_w_try0"),
    # nobody caught any gear: two words that strike whole
    "rl_ct_w2": (("ШЕСТЕРЁНКИ",), 1040, 116),
    "rl_ct_w3": (("УБЕЖАЛИ",), 960, 128),
}
# Their letters are thrown one by one (gears/letters.ts), so none reaches over the line between two of them; it prints where the lines are (`cuts`): the text, how wide it all is at the most, units,
# how high its capitals; a name instead of that: as high as those of that one
THROWN = {
    "rl_ct_w0": ("ЛОВИ", 800, 168), "rl_ct_w1": ("ШЕСТЕРЁНКИ!", 1070, 104), "rl_ct_w4": ("ШАНС НА ПРИЗ", 1070, 106), "rl_ct_w5": ("ВСЕ 8 ПОЙМАНЫ!", 1070, 96),
    # nobody chose: it breaks between its letters (video/lost.ts; `bits` in reelsVideo.ts); it has no light of its shape
    "rl_vw_3": ("НЕ УСПЕЛ!", 980, 128),
    # the climax of «Тапай, заводи» (games/reels/windWords.ts; `cuts` in reelsWind.ts)
    "rl_fw_w0": ("ПОЛНЫЙ", 1070, 158), "rl_fw_w1": ("ЗАВОД!", 1070, "rl_fw_w0"),
}
FAR, SHAPE = 6.7, 36  # a light in a word's shape: units a px, how much wider and taller it is, px
ROOM = 26  # clear round the letters while they are painted, units


def fits(texts, wide, cap):
    """the size at which the widest of them stands in `wide`, its outline too, its capitals no higher than `cap`"""
    return min(cap / L.CAP, wide / (max(L.wide(t, 1) for t in texts) + 2 * L.outline(1)[0]))


def word(name):
    lines, wide, cap = WORDS[name]
    size = min(fits(lines, wide, 128), fits(WORDS[cap][0], wide, 128)) if isinstance(cap, str) else fits(lines, wide, cap)
    edge, deep = L.outline(size)
    across = max(L.wide(t, size) for t in lines) + 2 * (edge + ROOM)
    # (over the capitals stand the dots of Ё and the bow of Й)
    first = ROOM + edge + size
    tail = L.tail(lines[-1], size)
    row = [(at, first + i * LINE * size) for i, t in enumerate(lines) for at in [[(ch, (across - L.wide(t, size)) / 2 + x) for ch, x in L.places(t, size)[0]]]]
    a = None
    for at, base in reversed(row):
        # the upper line lies over the lower one
        b = L.paint(at, size, (across, first + (len(lines) - 1) * LINE * size + deep + edge + ROOM + tail), base, S, soft=True)
        a = b if a is None else np.asarray(Image.alpha_composite(L.image(a), L.image(b)), np.float32)
    save(a, picture(name), tail)


def spread(text, size):
    """the letters as the face sets them, moved apart where two outlines would touch: the middle of each and the lines between them"""
    edge = L.outline(size)[0] + 1.5
    at, x, ends = [], 0.0, []
    for ch, own in L.places(text, size)[0]:
        a, b = L.ink(ch, size)
        left = own - at[-1][2] if at else 0
        x = x + left if at else edge - a
        if ends:
            x = max(x, ends[-1] + 2 * edge - a)
        at.append((ch, x, own))
        ends.append(x + b)
    starts = [x + L.ink(ch, size)[0] for ch, x, _ in at]
    cuts = [(ends[i] + starts[i + 1]) / 2 for i in range(len(at) - 1)]
    # what lies between two words goes with the letter before it
    for i, c in enumerate(cuts):
        if starts[i + 1] - ends[i] > 4 * edge:
            cuts[i] = starts[i + 1] - edge
    return [(ch, x) for ch, x, _ in at], cuts, ends[-1] + edge


def thrown_size(name):
    text, wide, cap = THROWN[name]
    if isinstance(cap, str):
        return thrown_size(cap)
    size = cap / L.CAP
    while spread(text, size)[2] > wide:
        size -= 0.5
    return size


def thrown(name):
    size = thrown_size(name)
    row, cuts, wide = spread(THROWN[name][0], size)
    edge, deep = L.outline(size)
    base = ROOM + edge + size
    tail = L.tail(THROWN[name][0], size)
    tall = base + deep + edge + ROOM + tail
    a = np.zeros((round(tall * S), round(wide * S), 4), np.float32)
    ends = [0, *(round(c * S) for c in cuts), a.shape[1]]
    # each by itself: its shadow ends softly where it is cut
    for (ch, x), lo, hi in zip(row, ends, ends[1:]):
        b = L.paint([(ch, x - lo / S + ROOM)], size, ((hi - lo) / S + 2 * ROOM, tall), base, S, soft=True)[:, ROOM * S:]
        n = hi - lo
        clear = np.minimum(np.minimum(np.arange(n) + 0.5, n - np.arange(n) - 0.5) / (1.5 * S), 1)
        b = b[: a.shape[0], :n]
        b[..., 3] *= np.where(b[..., :3].sum(-1) < 60, clear, 1)
        a[:, lo:hi] = b
    print(f"  size {size:.0f}; cuts: {[round(e / a.shape[1], 4) for e in ends[1:-1]]}")
    im = L.image(a)
    box = im.getchannel("A").point(lambda v: 255 * (v > 3)).getbbox()
    top, low = L.level(im, box, tail * S)
    put(im.crop((0, top, im.width, low)), name)
    if "_w" in name:
        shape(name)


def shape(name):
    """the light in a word's shape: nothing of it is left where the screen ends"""
    im = Image.open(ART / f"{name}.png")
    w, h = im.size
    a = np.asarray(im.resize((round(w / FAR), round(h / FAR)), Image.LANCZOS)).astype(np.float32)[..., 3] / 255
    a = np.pad(a, SHAPE // 2)
    g = np.clip(blur(a, 3.2) * 1.5 + blur(a, 7) * 0.7, 0, 1)
    x = np.abs(np.arange(g.shape[1]) + 0.5 - g.shape[1] / 2) * FAR
    g = g * (1 - smooth(x, 470, 572))
    name = name.replace("_w", "_h")
    Image.fromarray(np.uint8(np.dstack([np.full((*g.shape, 3), 255), g * 255]))).save(ART / f"{name}.png", optimize=True)
    print(f"{name}: [{round((w / FAR + SHAPE) * FAR)}, {round((h / FAR + SHAPE) * FAR)}]", flush=True)


def picture(name):
    return name if name.startswith("rl_") else f"rl_ww_{name}"


def alphabet():
    """rl_abc: every letter and digit in a box of its own, two px a unit, the middle of the room it takes in a line in the middle of the box; it prints the boxes for design/parts/reelsAbc.ts"""
    text, across, top, tall, air = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ0123456789%!?:", 1340, 40, 176, 12  # the capital's top so far under the box's; clear round its ink
    size, s, x, y, rows = 90 / L.CAP, 4, 0, 0, []
    for ch in text:
        (a, b), room = L.ink(ch, size), L.wide(ch, size)
        box = 2 * int(np.ceil(max(room / 2 - a, b - room / 2) + air))
        if x + box > across:
            x, y = 0, y + tall
        im = L.image(L.paint([(ch, (box - room) / 2)], size, (box, tall), top + 90, s))
        edge = np.asarray(im)[..., 3]
        assert max(edge[0].max(), edge[-1].max(), edge[:, 0].max(), edge[:, -1].max()) < 12, ch
        rows.append((ch, x, y, box, round(room, 1), L.shrunk(im, box * 2, tall * 2)))
        x += box
    sheet = Image.new("RGBA", (across * 2, (y + tall) * 2))
    for _, x, y, *_, im in rows:
        sheet.paste(im, (x * 2, y * 2))
    sheet.save(ART / "rl_abc.png", optimize=True)
    print("\n".join(f'  "{ch}": [{x}, {y}, {box}, {room}],' for ch, x, y, box, room, _ in rows))
    print(f"rl_abc: [{sheet.width // 2}, {sheet.height // 2}]", flush=True)


def save(a, name, tail):
    im = L.image(a)
    box = im.getchannel("A").point(lambda v: 255 * (v > 3)).getbbox()
    # the middle of the letters stays the middle of the picture across
    side = min(box[0], im.width - box[2])
    top, low = L.level(im, box, tail * S)
    put(im.crop((side, top, im.width - side, low)), name)
    if name.startswith("rl_ct_"):
        shape(name)


def put(im, name):
    w, h = round(im.width / S), round(im.height / S)
    L.shrunk(im, w, h).save(ART / f"{name}.png", optimize=True)
    print(f"{name}: [{w}, {h}]", flush=True)


if __name__ == "__main__":
    for n in sys.argv[1:] or [*WORDS, *THROWN, "rl_abc"]:
        alphabet() if n == "rl_abc" else (thrown if n in THROWN else word)(n)
