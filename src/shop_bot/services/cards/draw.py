"""A `Card` drawn as a PNG in the Mini App's look (paint.py): the page's violet glow, the
«LittleBows» logo with a gold pill, the period as the big title, then the blocks top down — a
number on a lit game card, numbers on glass tiles, bars by day and bars of parts on glass panels
(bars.py).

Laid out in the Mini App's CSS pixels on a 400 px wide screen, drawn 1280 px wide (the most
Telegram keeps of a photo). Emoji are not drawn: Pillow cannot colour them."""

import io

from PIL import Image, ImageDraw

from shop_bot.services.cards import bars, pills
from shop_bot.services.cards import paint as p
from shop_bot.services.cards.model import Block, Card, Hero, Rank, Row, Series, Tile

WIDTH = p.px(400)
PAD = 16  # css px, as the Mini App's screen
HEAD = 116  # logo, title and subtitle
HERO_H, TILE_H, GAP = 112, 76, 12
TILE_IN = 12  # css px inside a small tile, on both sides
PILL, PILL_GAP = 9.5, 6  # the change pill's type size and its distance from the label
HEIGHTS: dict[type, int] = {Hero: HERO_H, Row: TILE_H, Series: bars.CHART_H}  # css px
# Telegram refuses a photo whose width and height add up to more than 10000.
MAX_HEIGHT = 10000 - WIDTH

Draw = ImageDraw.ImageDraw


def _block_height(block: Block) -> int:
    if isinstance(block, Rank):
        return bars.rank_height(block)
    return HEIGHTS[type(block)]


def height(card: Card) -> int:
    """The card's height in pixels: the head, then the blocks with a gap between them."""
    blocks = sum(_block_height(block) for block in card.blocks)
    gaps = GAP * max(len(card.blocks) - 1, 0)
    return p.px(PAD + HEAD + blocks + gaps + PAD)


def render(card: Card) -> bytes:
    """The card as PNG bytes; ValueError for a card too tall for Telegram."""
    tall = height(card)
    if tall > MAX_HEIGHT:
        raise ValueError(f"the card is {tall} px tall, Telegram takes {MAX_HEIGHT}")
    image = p.page(WIDTH, tall)
    head(ImageDraw.Draw(image), card.badge, card.heading, card.subtitle)
    top = PAD + HEAD
    for block in card.blocks:
        _block(image, block, top)
        top += _block_height(block) + GAP
    return encode(image)


def encode(image: Image.Image) -> bytes:
    """The picture as PNG bytes. Fast zlib: smooth gradients compress poorly, and the default
    level is 4x slower for a file Telegram recompresses anyway."""
    out = io.BytesIO()
    image.convert("RGB").save(out, "PNG", compress_level=1)
    return out.getvalue()


def _block(image: Image.Image, block: Block, top: int) -> None:
    match block:
        case Hero(tile=tile):
            _hero(image, tile, top)
        case Row(tiles=tiles):
            _tiles(image, tiles, top)
        case Series():
            bars.chart(image, block, top)
        case Rank():
            bars.rank(image, block, top)


def head(draw: Draw, badge: str, heading: str, subtitle: str) -> None:
    """`.logo` with its gold `i` pill holding `badge`, then `.h1` and `.sub`: the top `HEAD` css
    px of every card."""
    x, y = p.px(PAD), p.px(PAD)
    logo = p.font("unbounded-bold", 15)
    draw.text((x, y), "LittleBows", font=logo, fill=p.T1)
    pill_x = x + int(logo.getlength("LittleBows")) + p.px(8)
    small = p.font("manrope-extrabold", 11)
    width = int(small.getlength(badge)) + p.px(16)
    draw.rounded_rectangle((pill_x, y, pill_x + width, y + p.px(20)), p.px(10), fill=p.GOLD)
    draw.text((pill_x + width // 2, y + p.px(10)), badge, font=small, fill=p.GOLD_INK, anchor="mm")
    room = WIDTH - 2 * x
    big = p.fit(heading, "unbounded-bold", 26, room)
    draw.text((x, p.px(PAD + 40)), heading, font=big, fill=p.T1)
    sub = p.fit(subtitle, "manrope-semibold", 14, room)
    draw.text((x, p.px(PAD + 80)), subtitle, font=sub, fill=p.T3)


def _hero(image: Image.Image, tile: Tile, top: int) -> None:
    """The number on a lit card, like the wheel's card in the lobby: its label and change on
    one line at the top, the number at the bottom."""
    x0, y0 = p.px(PAD), p.px(top)
    box = (x0, y0, WIDTH - x0, y0 + p.px(HERO_H))
    p.lit_card(image, box, p.px(24))
    edges, mid = (x0 + p.px(18), box[2] - p.px(18)), y0 + p.px(28)
    _label_line(image, tile, edges, mid, (14, p.T2), 12)
    value = p.fit(tile.value, "unbounded-bold", 30, box[2] - box[0] - p.px(36))
    draw = ImageDraw.Draw(image)
    draw.text((x0 + p.px(18), box[3] - p.px(20)), tile.value, font=value, fill=p.GOLD, anchor="ls")


def _tiles(image: Image.Image, tiles: tuple[Tile, ...], top: int) -> None:
    """Numbers on glass tiles in one row, like the tries bar: label left and change right on
    the top line, the number under them. The labels of the row share one size, the largest that
    fits next to every tile's pill: one row, one type size."""
    width = (400 - 2 * PAD - GAP * (len(tiles) - 1)) / len(tiles)
    inner = p.px(width) - 2 * p.px(TILE_IN)
    size = min(_label_size(tile, inner) for tile in tiles)
    for n, tile in enumerate(tiles):
        x0 = p.px(PAD + n * (width + GAP))
        x1, y0 = x0 + p.px(width), p.px(top)
        p.glass(image, (x0, y0, x1, y0 + p.px(TILE_H)), p.px(16))
        edges = (x0 + p.px(TILE_IN), x1 - p.px(TILE_IN))
        _label_line(image, tile, edges, y0 + p.px(22), (size, p.T3), PILL)
        value = p.fit(tile.value, "manrope-extrabold", 24, inner)
        draw, base = ImageDraw.Draw(image), (x0 + p.px(TILE_IN), y0 + p.px(TILE_H - 14))
        draw.text(base, tile.value, font=value, fill=p.T1, anchor="ls")


def _pill_room(tile: Tile, size: float) -> int:
    if tile.change is None:
        return 0
    return pills.change_width(tile.change, "%", size) + p.px(PILL_GAP)


def _label_size(tile: Tile, inner: int) -> float:
    """The largest label size (css px, at most 12) that leaves room for the tile's pill."""
    return p.fitting(tile.label, "manrope-semibold", 12, inner - _pill_room(tile, PILL))


def _label_line(
    image: Image.Image,
    tile: Tile,
    edges: tuple[int, int],
    mid: int,
    label: tuple[float, p.RGB],
    pill_size: float,
) -> None:
    """A tile's top line: the label from the left edge, the change pill against the right one,
    both centred on `mid`; a label too long even at the smallest size is cut with «…»."""
    left, right = edges
    if tile.change is not None:
        pills.change_pill(image, tile.change, "%", (right, mid), pill_size)
    size, color = label
    face = p.font("manrope-semibold", size)
    text = p.clip(tile.label, face, right - left - _pill_room(tile, pill_size))
    ImageDraw.Draw(image).text((left, mid), text, font=face, fill=color, anchor="lm")
