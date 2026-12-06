"""A `Card` drawn as a PNG: a dark card with the title, tiles of numbers and bars by day.

1280 px wide, the most Telegram keeps of a photo. Text is Manrope and Unbounded, the fonts of
the Mini App, cut to static TTFs (fonts/). Emoji are not drawn: Pillow cannot colour them."""

import io
from functools import cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from shop_bot.services.cards.model import Card, Series, Tile

FONTS = Path(__file__).parent / "fonts"
WIDTH = 1280
PAD = 48  # around the card and inside it
GAP = 20  # between tiles
TILE_H = 150
CHART_H = 300
HEADER_H = 150
RADIUS = 32

BG = "#0B1117"
CARD = "#121B24"
EDGE = "#22303C"
TILE = "#1A2530"
TEXT = "#E9EFF4"
MUTED = "#8496A6"
ACCENT = "#3DDC97"
DOWN = "#FF6B6B"
BAR_MAX = 56  # a bar of a short period is no wider
BAR_EMPTY = "#26333F"
ICON_BG = "#1F4F3B"

Font = ImageFont.FreeTypeFont


@cache
def font(name: str, size: int) -> Font:
    return ImageFont.truetype(str(FONTS / f"{name}.ttf"), size)


def render(card: Card) -> bytes:
    """The card as PNG bytes."""
    rows = (len(card.tiles) + 1) // 2
    height = (
        PAD * 2 + HEADER_H + rows * TILE_H + max(rows - 1, 0) * GAP + len(card.charts) * CHART_H
    )
    height += PAD
    image = Image.new("RGB", (WIDTH, height), BG)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle(
        (PAD // 2, PAD // 2, WIDTH - PAD // 2, height - PAD // 2),
        RADIUS,
        fill=CARD,
        outline=EDGE,
        width=2,
    )
    _header(draw, card)
    top = PAD + HEADER_H
    for n, tile in enumerate(card.tiles):
        _tile(draw, tile, n, top)
    top += rows * TILE_H + max(rows - 1, 0) * GAP + PAD // 2
    for series in card.charts:
        _chart(draw, series, top)
        top += CHART_H
    out = io.BytesIO()
    image.save(out, "PNG")  # optimize=True is 3x slower for a few KB
    return out.getvalue()


def _header(draw: ImageDraw.ImageDraw, card: Card) -> None:
    left = PAD + 12
    icon = 96
    right = WIDTH - PAD - 12
    title = _fit(card.title, "unbounded-bold", 46, right - icon - left - 24)
    draw.text((left, PAD + 18), card.title, font=title, fill=TEXT)
    draw.text((left, PAD + 86), card.subtitle, font=font("manrope-semibold", 28), fill=MUTED)
    box = (right - icon, PAD + 12, right, PAD + 12 + icon)
    draw.rounded_rectangle(box, 24, fill=ICON_BG)
    _bars_icon(draw, box)


def _bars_icon(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int]) -> None:
    """Three rising bars, the sign of statistics."""
    x0, y0, x1, y1 = box
    width, base = 14, y1 - 22
    for n, rise in enumerate((22, 38, 54)):
        x = x0 + 22 + n * (width + 8)
        draw.rounded_rectangle((x, base - rise, x + width, base), 4, fill=ACCENT)


def _tile(draw: ImageDraw.ImageDraw, tile: Tile, n: int, top: int) -> None:
    width = (WIDTH - PAD * 2 - GAP) // 2
    x = PAD + (n % 2) * (width + GAP)
    y = top + (n // 2) * (TILE_H + GAP)
    draw.rounded_rectangle((x, y, x + width, y + TILE_H), 22, fill=TILE)
    draw.text((x + 28, y + 24), tile.label, font=font("manrope-semibold", 26), fill=MUTED)
    badge = _change_width(tile.change)
    value = _fit(tile.value, "manrope-extrabold", 56, width - 56 - badge)
    color = ACCENT if tile.accent else TEXT
    draw.text((x + 28, y + 64), tile.value, font=value, fill=color)
    if tile.change is not None:
        _change(draw, tile.change, x + width - 24, y + 26)


def _change_text(change: float) -> str:
    return f"{abs(change):.0f}%"


def _change_width(change: float | None) -> int:
    if change is None:
        return 0
    return int(font("manrope-extrabold", 26).getlength(_change_text(change))) + 40


def _change(draw: ImageDraw.ImageDraw, change: float, right: int, top: int) -> None:
    """«▲ 12%» in green or «▼ 4%» in red, its right edge at `right`. The triangle is drawn:
    the fonts have no ▲▼."""
    text = _change_text(change)
    label = font("manrope-extrabold", 26)
    color = ACCENT if change >= 0 else DOWN
    x = right - int(label.getlength(text))
    draw.text((x, top), text, font=label, fill=color)
    tx, mid = x - 26, top + 17
    if change >= 0:
        draw.polygon([(tx, mid + 8), (tx + 18, mid + 8), (tx + 9, mid - 8)], fill=color)
    else:
        draw.polygon([(tx, mid - 8), (tx + 18, mid - 8), (tx + 9, mid + 8)], fill=color)


def _chart(draw: ImageDraw.ImageDraw, series: Series, top: int) -> None:
    left, right = PAD + 12, WIDTH - PAD - 12
    draw.text((left, top), series.label, font=font("manrope-semibold", 26), fill=MUTED)
    if series.total:
        total = font("manrope-extrabold", 26)
        width = int(total.getlength(series.total))
        draw.text((right - width, top), series.total, font=total, fill=TEXT)
    area_top, area_bottom = top + 52, top + CHART_H - 64
    _bars(draw, series, (left, area_top, right, area_bottom))
    _day_labels(draw, series, left, right, area_bottom + 14)


def _bars(draw: ImageDraw.ImageDraw, series: Series, box: tuple[int, int, int, int]) -> None:
    left, top, right, bottom = box
    values = series.values
    if not values:
        return
    peak = max(max(values), 1)
    slot = (right - left) / len(values)
    width = min(max(int(slot * 0.62), 2), BAR_MAX)
    for n, value in enumerate(values):
        x = int(left + n * slot + (slot - width) / 2)
        if value <= 0:
            draw.rounded_rectangle((x, bottom - 6, x + width, bottom), 3, fill=BAR_EMPTY)
            continue
        height = max(int((bottom - top) * value / peak), 8)
        radius = min(8, width // 2)
        draw.rounded_rectangle((x, bottom - height, x + width, bottom), radius, fill=series.color)


def _day_labels(draw: ImageDraw.ImageDraw, series: Series, left: int, right: int, y: int) -> None:
    """The first, the middle and the last day under the bars, «06.12»."""
    days = series.days
    if not days:
        return
    label = font("manrope-semibold", 22)
    slot = (right - left) / len(days)
    picks = sorted({0, len(days) // 2, len(days) - 1})
    for n in picks:
        text = days[n].strftime("%d.%m")
        width = label.getlength(text)
        centre = left + n * slot + slot / 2
        x = min(max(centre - width / 2, left), right - width)
        draw.text((x, y), text, font=label, fill=MUTED)


def _fit(text: str, name: str, size: int, room: int) -> Font:
    """The font at `size`, smaller while `text` does not fit in `room` pixels."""
    while size > 18 and font(name, size).getlength(text) > room:
        size -= 2
    return font(name, size)
