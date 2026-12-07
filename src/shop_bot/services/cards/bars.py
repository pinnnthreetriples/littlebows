"""The panels of bars: a `Series` as bars by day under its label and total, a `Rank` as a line
per part with its value, its change and a bar of its share across the panel."""

from PIL import Image, ImageDraw

from shop_bot.services.cards import paint as p
from shop_bot.services.cards import pills
from shop_bot.services.cards.model import Line, Rank, Series

CHART_H = 136
RANK_TOP, RANK_ROW, RANK_BOTTOM = 42, 38, 10  # css px: the title, a line, the space under them
INSIDE = 14  # css px from a panel's side to its content
BAR_MAX = 18  # css px: a bar of a short period is no wider
PILL = 9.5  # the change pill's type size
TONES = {
    "gold": (p.GOLD_HI, p.GOLD_LO),
    "mint": ((124, 245, 203), (18, 178, 126)),
    "rose": ((255, 168, 188), (214, 58, 98)),
}
TRACK = (255, 255, 255, 18)


def rank_height(rank: Rank) -> int:
    return RANK_TOP + RANK_ROW * len(rank.lines) + RANK_BOTTOM


def _panel(image: Image.Image, top: int, height: int) -> tuple[p.Box, int, int]:
    """A glass panel across the card: its box and the left and right edges of its content."""
    x0, y0 = p.px(16), p.px(top)
    box = (x0, y0, image.width - x0, y0 + p.px(height))
    p.glass(image, box, p.px(16))
    return box, x0 + p.px(INSIDE), box[2] - p.px(INSIDE)


def _title(draw: ImageDraw.ImageDraw, text: str, at: tuple[int, int], room: int) -> None:
    face = p.font("manrope-semibold", 13)
    draw.text(at, p.clip(text, face, room), font=face, fill=p.T2)


def chart(image: Image.Image, series: Series, top: int) -> None:
    box, left, right = _panel(image, top, CHART_H)
    draw, y0 = ImageDraw.Draw(image), box[1]
    total = p.font("manrope-extrabold", 13)
    room = right - left - int(total.getlength(series.total)) - p.px(10)
    _title(draw, series.label, (left, y0 + p.px(12)), room)
    if series.total:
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
        bar(image, (x, bottom - height, x + width, bottom), hi, lo)


def bar(image: Image.Image, box: p.Box, hi: p.RGB, lo: p.RGB) -> None:
    """A bar lit from the top like the gold button: light colour above, deep below."""
    x0, y0, x1, y1 = box
    shade = Image.linear_gradient("L").resize((x1 - x0, y1 - y0))
    bands = [
        shade.point([a + (b - a) * v // 255 for v in range(256)])
        for a, b in zip(hi, lo, strict=True)
    ]
    fill = Image.merge("RGB", bands)
    shape = Image.new("L", fill.size, 0)
    corner = min(p.px(4), fill.width // 2, fill.height // 2)
    ImageDraw.Draw(shape).rounded_rectangle(
        (0, 0, fill.width - 1, fill.height - 1), corner, fill=255
    )
    image.paste(fill, (x0, y0), shape)


def _day_labels(draw: ImageDraw.ImageDraw, series: Series, left: int, right: int, y: int) -> None:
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


def rank(image: Image.Image, block: Rank, top: int) -> None:
    box, left, right = _panel(image, top, rank_height(block))
    draw, y0 = ImageDraw.Draw(image), box[1]
    head = y0 + p.px(12)
    taken = 0
    if block.badge:
        color = p.MINT if block.badge_on else p.T3
        taken = right - pills.pill(image, block.badge, (right, head + p.px(7)), PILL, color)
    elif block.note:
        note = p.fit(block.note, "manrope-extrabold", 13, (right - left) // 2)
        draw.text((right, head), block.note, font=note, fill=p.GOLD, anchor="ra")
        taken = int(note.getlength(block.note))
    _title(draw, block.title, (left, head), right - left - taken - p.px(10))
    changes = [
        pills.change_width(line.change, block.unit, PILL)
        for line in block.lines
        if line.change is not None
    ]
    column = max(changes) + p.px(8) if changes else 0  # the values line up left of the pills
    for n, line in enumerate(block.lines):
        _line(image, line, block.unit, (left, right, column), y0 + p.px(RANK_TOP + n * RANK_ROW))


def _line(image: Image.Image, line: Line, unit: str, edges: tuple[int, int, int], y: int) -> None:
    """The label left, the value right of it before the pill column, the bar under both."""
    left, right, column = edges
    draw, mid = ImageDraw.Draw(image), y + p.px(8)
    if line.change is not None:
        pills.change_pill(image, line.change, unit, (right, mid), PILL, line.worse_up)
    value = p.font("manrope-extrabold", 13)
    draw.text((right - column, mid), line.value, font=value, fill=p.T1, anchor="rm")
    room = right - column - int(value.getlength(line.value)) - p.px(10) - left
    label = p.font("manrope-semibold", p.fitting(line.label, "manrope-semibold", 12, room))
    draw.text((left, mid), p.clip(line.label, label, room), font=label, fill=p.T2, anchor="lm")
    track = (left, y + p.px(20), right, y + p.px(26))
    p.glass(image, track, p.px(3), TRACK, (0, 0, 0, 0))
    part = min(max(line.share, 0.0), 1.0)
    if part > 0:
        end = left + max(int((right - left) * part), p.px(6))
        bar(image, (left, track[1], end, track[3]), *TONES.get(line.tone, TONES["gold"]))
