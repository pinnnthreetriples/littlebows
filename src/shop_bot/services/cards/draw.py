"""A `Card` drawn as a PNG in the Mini App's look (paint.py): the page's violet glow, the
«LittleBows» logo with a gold pill, the period as the big title, the first number on a lit game
card, the others on glass tiles, bars by day on glass panels.

Laid out in the Mini App's CSS pixels on a 400 px wide screen, drawn 1280 px wide (the most
Telegram keeps of a photo). Emoji are not drawn: Pillow cannot colour them."""

import io

from PIL import Image, ImageDraw

from shop_bot.services.cards import paint as p
from shop_bot.services.cards.model import Card, Series, Tile

WIDTH = p.px(400)
PAD = 16  # css px, as the Mini App's screen
HEAD = 116  # logo, title and subtitle
HERO_H, TILE_H, CHART_H, GAP = 112, 76, 136, 12
TILE_IN = 12  # css px inside a small tile, on both sides
PILL, PILL_GAP = 9.5, 6  # the change pill's type size and its distance from the label
BAR_MAX = 18  # css px: a bar of a short period is no wider
TONES = {"gold": (p.GOLD_HI, p.GOLD_LO), "mint": ((124, 245, 203), (18, 178, 126))}

Draw = ImageDraw.ImageDraw


def _height(card: Card) -> int:
    rest = len(card.tiles) > 1
    css = PAD + HEAD + HERO_H + (GAP + TILE_H if rest else 0)
    css += sum(GAP + CHART_H for _ in card.charts) + PAD
    return p.px(css)


def render(card: Card) -> bytes:
    """The card as PNG bytes."""
    image = p.page(WIDTH, _height(card))
    head(ImageDraw.Draw(image), card.badge, card.heading, card.subtitle)
    top = PAD + HEAD
    if card.tiles:
        _hero(image, card.tiles[0], top)
    top += HERO_H
    if len(card.tiles) > 1:
        _tiles(image, card.tiles[1:4], top + GAP)
        top += GAP + TILE_H
    for series in card.charts:
        _chart(image, series, top + GAP)
        top += GAP + CHART_H
    return encode(image)


def encode(image: Image.Image) -> bytes:
    """The picture as PNG bytes. Fast zlib: smooth gradients compress poorly, and the default
    level is 4x slower for a file Telegram recompresses anyway."""
    out = io.BytesIO()
    image.convert("RGB").save(out, "PNG", compress_level=1)
    return out.getvalue()


def head(draw: Draw, badge: str, heading: str, subtitle: str) -> None:
    """`.logo` with its gold `i` pill holding `badge`, then `.h1` and `.sub`: the top `HEAD` css
    px of every card."""
    x, y = p.px(PAD), p.px(PAD)
    logo = p.font("unbounded-bold", 15)
    draw.text((x, y), "LittleBows", font=logo, fill=p.T1)
    pill_x = x + int(logo.getlength("LittleBows")) + p.px(8)
    pill = p.font("manrope-extrabold", 11)
    width = int(pill.getlength(badge)) + p.px(16)
    draw.rounded_rectangle((pill_x, y, pill_x + width, y + p.px(20)), p.px(10), fill=p.GOLD)
    draw.text((pill_x + width // 2, y + p.px(10)), badge, font=pill, fill=p.GOLD_INK, anchor="mm")
    room = WIDTH - 2 * x
    big = p.fit(heading, "unbounded-bold", 26, room)
    draw.text((x, p.px(PAD + 40)), heading, font=big, fill=p.T1)
    small = p.fit(subtitle, "manrope-semibold", 14, room)
    draw.text((x, p.px(PAD + 80)), subtitle, font=small, fill=p.T3)


def _hero(image: Image.Image, tile: Tile, top: int) -> None:
    """The first number on a lit card, like the wheel's card in the lobby: its label and change
    on one line at the top, the number at the bottom."""
    x0, y0 = p.px(PAD), p.px(top)
    box = (x0, y0, WIDTH - x0, y0 + p.px(HERO_H))
    p.lit_card(image, box, p.px(24))
    edges, mid = (x0 + p.px(18), box[2] - p.px(18)), y0 + p.px(28)
    _label_line(image, tile, edges, mid, (p.font("manrope-semibold", 14), p.T2), 12)
    value = p.fit(tile.value, "unbounded-bold", 30, box[2] - box[0] - p.px(36))
    draw = ImageDraw.Draw(image)
    draw.text((x0 + p.px(18), box[3] - p.px(20)), tile.value, font=value, fill=p.GOLD, anchor="ls")


def _tiles(image: Image.Image, tiles: tuple[Tile, ...], top: int) -> None:
    """The other numbers on glass tiles in one row, like the tries bar: label left and change
    right on the top line, the number under them. The labels of the row share one size, the
    largest that fits next to every tile's pill: one row, one type size."""
    width = (400 - 2 * PAD - GAP * (len(tiles) - 1)) / len(tiles)
    inner = p.px(width) - 2 * p.px(TILE_IN)
    size = min(_label_size(tile, inner) for tile in tiles)
    label = (p.font("manrope-semibold", size), p.T3)
    for n, tile in enumerate(tiles):
        x0 = p.px(PAD + n * (width + GAP))
        x1, y0 = x0 + p.px(width), p.px(top)
        p.glass(image, (x0, y0, x1, y0 + p.px(TILE_H)), p.px(16))
        edges = (x0 + p.px(TILE_IN), x1 - p.px(TILE_IN))
        _label_line(image, tile, edges, y0 + p.px(22), label, PILL)
        value = p.fit(tile.value, "manrope-extrabold", 24, inner)
        draw, base = ImageDraw.Draw(image), (x0 + p.px(TILE_IN), y0 + p.px(TILE_H - 14))
        draw.text(base, tile.value, font=value, fill=p.T1, anchor="ls")


def _label_size(tile: Tile, inner: int) -> float:
    """The largest label size (css px, at most 12) that leaves room for the tile's pill."""
    pill = 0 if tile.change is None else _pill_width(tile.change, PILL) + p.px(PILL_GAP)
    return p.fitting(tile.label, "manrope-semibold", 12, inner - pill)


def _label_line(
    image: Image.Image,
    tile: Tile,
    edges: tuple[int, int],
    mid: int,
    label: tuple[p.Font, p.RGB],
    pill_size: float,
) -> None:
    """A tile's top line: the label from the left edge, the change pill against the right one,
    both centred on `mid`."""
    left, right = edges
    if tile.change is not None:
        _change(image, tile.change, right, mid, pill_size)
    font, color = label
    ImageDraw.Draw(image).text((left, mid), tile.label, font=font, fill=color, anchor="lm")


def _pill_parts(change: float, size: float) -> tuple[str, p.Font, int, int, int]:
    """(text, font, triangle, gap, side padding) of a change pill, in pixels."""
    return (
        f"{abs(change):.0f}%",
        p.font("manrope-extrabold", size),
        p.px(size * 0.7),
        p.px(3),
        p.px(5),
    )


def _pill_width(change: float, size: float) -> int:
    text, label, tri, gap, pad_x = _pill_parts(change, size)
    return pad_x * 2 + tri + gap + int(label.getlength(text))


def _change(image: Image.Image, change: float, right: int, mid: int, size: float) -> None:
    """A pill «▲ 12%» like `.note`, its right edge at `right`, centred on `mid`; mint for a
    rise, red for a fall. The triangle is drawn: the fonts have no ▲▼."""
    color = p.MINT if change >= 0 else p.DANGER
    text, label, tri, gap, pad_x = _pill_parts(change, size)
    width, height = _pill_width(change, size), p.px(size + 8)
    left, top = right - width, mid - height // 2
    p.glass(image, (left, top, right, top + height), height // 2, (*color, 26), (*color, 71))
    draw = ImageDraw.Draw(image)
    tx, half = left + pad_x, tri // 2
    tip, base = (mid - half, mid + half) if change >= 0 else (mid + half, mid - half)
    draw.polygon([(tx, base), (tx + tri, base), (tx + half, tip)], fill=color)
    draw.text((tx + tri + gap, mid), text, font=label, fill=color, anchor="lm")


def _chart(image: Image.Image, series: Series, top: int) -> None:
    x0, y0 = p.px(PAD), p.px(top)
    box = (x0, y0, WIDTH - x0, y0 + p.px(CHART_H))
    p.glass(image, box, p.px(16))
    draw = ImageDraw.Draw(image)
    left, right = x0 + p.px(14), box[2] - p.px(14)
    draw.text((left, y0 + p.px(12)), series.label, font=p.font("manrope-semibold", 13), fill=p.T2)
    if series.total:
        total = p.font("manrope-extrabold", 13)
        draw.text((right, y0 + p.px(12)), series.total, font=total, fill=p.GOLD, anchor="ra")
    _bars(image, series, (left, y0 + p.px(40), right, box[3] - p.px(30)))
    _day_labels(draw, series, left, right, box[3] - p.px(24))


def _bars(image: Image.Image, series: Series, area: p.Box) -> None:
    left, top, right, bottom = area
    values = series.values
    if not values:
        return
    peak, slot = max(max(values), 1), (right - left) / len(values)
    width = min(max(int(slot * 0.62), 2), p.px(BAR_MAX))
    hi, lo = TONES.get(series.tone, TONES["gold"])
    for n, value in enumerate(values):
        x = int(left + n * slot + (slot - width) / 2)
        if value <= 0:
            empty = (x, bottom - p.px(2), x + width, bottom)
            p.glass(image, empty, p.px(1), (255, 255, 255, 26), (0, 0, 0, 0))
            continue
        height = max(int((bottom - top) * value / peak), p.px(3))
        _bar(image, (x, bottom - height, x + width, bottom), hi, lo)


def _bar(image: Image.Image, box: p.Box, hi: p.RGB, lo: p.RGB) -> None:
    """A bar lit from the top like the gold button: light colour above, deep below."""
    x0, y0, x1, y1 = box
    shade = Image.linear_gradient("L").resize((x1 - x0, y1 - y0))
    bands = [
        shade.point([a + (b - a) * v // 255 for v in range(256)])
        for a, b in zip(hi, lo, strict=True)
    ]
    fill = Image.merge("RGB", bands)
    shape = Image.new("L", fill.size, 0)
    corner = min(p.px(4), fill.width // 2)
    ImageDraw.Draw(shape).rounded_rectangle(
        (0, 0, fill.width - 1, fill.height - 1), corner, fill=255
    )
    image.paste(fill, (x0, y0), shape)


def _day_labels(draw: Draw, series: Series, left: int, right: int, y: int) -> None:
    """The first, the middle and the last day under the bars, «06.12»."""
    days = series.days
    if not days:
        return
    label, slot = p.font("manrope-semibold", 10), (right - left) / len(days)
    for n in sorted({0, len(days) // 2, len(days) - 1}):
        text = days[n].strftime("%d.%m")
        width = label.getlength(text)
        x = min(max(left + n * slot + slot / 2 - width / 2, left), right - width)
        draw.text((x, y), text, font=label, fill=p.T3)
