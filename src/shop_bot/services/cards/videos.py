"""The picture of «🎬 Купить видео»: the shop's look (draw.py's head, a lit card, glass tiles)
with the videos bought today as its one big number, the stock and the month's buyers under it,
and how the videos are given. The texts come translated: the drawing knows no language."""

import hashlib
from dataclasses import dataclass

from PIL import Image, ImageDraw

from shop_bot.services.cards import paint as p
from shop_bot.services.cards.draw import GAP, HEAD, PAD, WIDTH, encode, head

HERO_H, TILE_H, NOTE_H = 136, 76, 44


@dataclass(frozen=True)
class VideoCard:
    """`today` is the big number («14»), `today_label` above it, `unit` after it («видео»); ""
    when the owner did not set it, and there is no lit card then. `tiles` are (label, value)
    pairs on glass under it."""

    badge: str
    heading: str
    subtitle: str
    today_label: str
    today: str
    unit: str
    tiles: tuple[tuple[str, str], ...]
    note: str

    def key(self, prefix: str) -> str:
        """The name the drawn picture is kept under: the same texts give the same key."""
        return f"{prefix}:{hashlib.sha256(repr(self).encode()).hexdigest()[:24]}"


def _height(card: VideoCard) -> int:
    css = PAD + HEAD + (HERO_H + GAP if card.today else 0) + (TILE_H + GAP if card.tiles else 0)
    css += NOTE_H + PAD
    return p.px(css)


def render(card: VideoCard) -> bytes:
    """The card as PNG bytes."""
    image = p.page(WIDTH, _height(card))
    head(ImageDraw.Draw(image), card.badge, card.heading, card.subtitle)
    top = PAD + HEAD
    if card.today:
        _hero(image, card, top)
        top += HERO_H + GAP
    if card.tiles:
        _tiles(image, card.tiles, top)
        top += TILE_H + GAP
    _note(image, card.note, top)
    return encode(image)


def _hero(image: Image.Image, card: VideoCard, top: int) -> None:
    """The videos bought today on a lit card: a mint dot and the label at the top, the number
    big and gold at the bottom with its unit after it."""
    x0, y0 = p.px(PAD), p.px(top)
    box = (x0, y0, WIDTH - x0, y0 + p.px(HERO_H))
    p.lit_card(image, box, p.px(24))
    left, right, mid = x0 + p.px(20), box[2] - p.px(20), y0 + p.px(30)
    draw = ImageDraw.Draw(image)
    _live_dot(image, left + p.px(5), mid)
    text_left = left + p.px(18)
    label = p.fit(card.today_label, "manrope-extrabold", 15, right - text_left)
    draw.text((text_left, mid), card.today_label, font=label, fill=p.T1, anchor="lm")
    base = box[3] - p.px(22)
    unit = p.font("manrope-extrabold", 18)
    unit_room = int(unit.getlength(card.unit)) + p.px(10)
    value = p.fit(card.today, "unbounded-bold", 52, right - left - unit_room)
    draw.text((left, base), card.today, font=value, fill=p.GOLD, anchor="ls")
    after = left + int(value.getlength(card.today)) + p.px(10)
    draw.text((after, base), card.unit, font=unit, fill=p.T2, anchor="ls")


def _live_dot(image: Image.Image, cx: int, cy: int) -> None:
    """A mint dot with a soft ring: the number is of today."""
    ring, dot = p.px(7), p.px(4)
    p.glass(image, (cx - ring, cy - ring, cx + ring, cy + ring), ring, (*p.MINT, 56), (0, 0, 0, 0))
    ImageDraw.Draw(image).ellipse((cx - dot, cy - dot, cx + dot, cy + dot), fill=p.MINT)


def _tiles(image: Image.Image, tiles: tuple[tuple[str, str], ...], top: int) -> None:
    """Glass tiles in one row, like the tries bar: the label above, the number under it."""
    width = (400 - 2 * PAD - GAP * (len(tiles) - 1)) / len(tiles)
    draw = ImageDraw.Draw(image)
    for n, (label, value) in enumerate(tiles):
        x0 = p.px(PAD + n * (width + GAP))
        x1, y0 = x0 + p.px(width), p.px(top)
        p.glass(image, (x0, y0, x1, y0 + p.px(TILE_H)), p.px(16))
        room = x1 - x0 - 2 * p.px(14)
        small = p.fit(label, "manrope-semibold", 12, room)
        draw.text((x0 + p.px(14), y0 + p.px(22)), label, font=small, fill=p.T3, anchor="lm")
        big = p.fit(value, "manrope-extrabold", 24, room)
        draw.text((x0 + p.px(14), y0 + p.px(TILE_H - 14)), value, font=big, fill=p.T1, anchor="ls")


def _note(image: Image.Image, text: str, top: int) -> None:
    """A glass line with a mint check: how the videos are given."""
    x0, y0 = p.px(PAD), p.px(top)
    box = (x0, y0, WIDTH - x0, y0 + p.px(NOTE_H))
    p.glass(image, box, p.px(16))
    mid, r = (box[1] + box[3]) // 2, p.px(10)
    cx = x0 + p.px(14) + r
    draw = ImageDraw.Draw(image)
    draw.ellipse((cx - r, mid - r, cx + r, mid + r), fill=p.MINT)
    tick = [
        (cx - p.px(4.5), mid),
        (cx - p.px(1.2), mid + p.px(3.5)),
        (cx + p.px(5), mid - p.px(3.5)),
    ]
    draw.line(tick, fill=p.BG1, width=p.px(2.2), joint="curve")
    left = cx + r + p.px(10)
    font = p.fit(text, "manrope-semibold", 13, box[2] - p.px(14) - left)
    draw.text((left, mid), text, font=font, fill=p.T2, anchor="lm")
