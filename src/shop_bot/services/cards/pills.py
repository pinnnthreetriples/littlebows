"""Pills on glass, like `.note` of the Mini App: a change «▲ 12%» (mint up, red down, grey and
without a triangle when it rounds to nothing) and a word pill on a panel's title. The triangle
is drawn: the fonts have no ▲▼."""

from PIL import Image, ImageDraw

from shop_bot.services.cards import paint as p

PAD_X, GAP = 5, 3  # css px: inside the pill on each side, between the triangle and the text


def trend(change: float) -> int:
    """1 up, -1 down, 0 for a change that is shown as 0."""
    shown = round(abs(change))
    return 0 if shown == 0 else (1 if change > 0 else -1)


def change_text(change: float, unit: str) -> str:
    return f"{round(abs(change))}{unit}"


def _sizes(text: str, size: float, arrow: bool) -> tuple[p.Font, int, int, int]:
    """(font, triangle, gap after it, width) of a pill, in pixels."""
    face = p.font("manrope-extrabold", size)
    tri = p.px(size * 0.7) if arrow else 0
    gap = p.px(GAP) if arrow else 0
    return face, tri, gap, p.px(PAD_X) * 2 + tri + gap + int(face.getlength(text))


def width(text: str, size: float, arrow: bool = True) -> int:
    return _sizes(text, size, arrow)[3]


def change_width(change: float, unit: str, size: float) -> int:
    return width(change_text(change, unit), size, trend(change) != 0)


def pill(
    image: Image.Image, text: str, at: tuple[int, int], size: float, color: p.RGB, way: int = 0
) -> int:
    """A pill with `text`, its right edge and middle at `at`; `way` 1 or -1 adds a triangle up
    or down. Returns its left edge."""
    right, mid = at
    face, tri, gap, full = _sizes(text, size, way != 0)
    height = p.px(size + 8)
    left, top = right - full, mid - height // 2
    p.glass(image, (left, top, right, top + height), height // 2, (*color, 26), (*color, 71))
    draw = ImageDraw.Draw(image)
    tx, half = left + p.px(PAD_X), tri // 2
    if way:
        tip, base = (mid - half, mid + half) if way > 0 else (mid + half, mid - half)
        draw.polygon([(tx, base), (tx + tri, base), (tx + half, tip)], fill=color)
    draw.text((tx + tri + gap, mid), text, font=face, fill=color, anchor="lm")
    return left


def change_pill(
    image: Image.Image,
    change: float,
    unit: str,
    at: tuple[int, int],
    size: float,
    worse_up: bool = False,
) -> int:
    """«▲ 12%» or «▼ 3 п.п.»: mint for good news, red for bad; returns its left edge."""
    way = trend(change)
    good = -way if worse_up else way
    color = p.MINT if good > 0 else p.DANGER if good < 0 else p.T3
    return pill(image, change_text(change, unit), at, size, color, way)
