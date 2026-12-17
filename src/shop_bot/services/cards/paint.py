"""The cards' look in Pillow: the colours (those of the Mini App before the game) and the few
effects the cards are made of — the violet glow of the page, the still starfield, glass panels, lit
game-card backgrounds with their dot grid. Sizes are a phone's CSS pixels times `S`."""

from functools import cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONTS = Path(__file__).parent / "fonts"
S = 3.2  # a 400 px wide phone screen drawn 1280 px wide

RGB = tuple[int, int, int]
RGBA = tuple[int, int, int, int]
Box = tuple[int, int, int, int]
Font = ImageFont.FreeTypeFont

# tokens.css
BG0, BG1, BG2 = (8, 6, 26), (23, 11, 58), (53, 25, 127)
T1, T2, T3 = (255, 255, 255), (212, 203, 255), (179, 166, 232)
GOLD, GOLD_HI, GOLD_LO, GOLD_INK = (255, 201, 60), (255, 229, 138), (224, 138, 0), (42, 23, 0)
MINT, DANGER, VIO_HI = (32, 227, 162), (255, 107, 139), (111, 82, 251)
GLASS: RGBA = (255, 255, 255, 15)  # rgba(255,255,255,.06), the tries bar
LINE: RGBA = (255, 255, 255, 31)  # --line


def px(css: float) -> int:
    return round(css * S)


@cache
def font(name: str, css_size: float) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTS / f"{name}.ttf"), px(css_size))


def fitting(text: str, name: str, css_size: float, room: int) -> float:
    """`css_size`, smaller while `text` does not fit in `room` pixels."""
    while css_size > 9 and font(name, css_size).getlength(text) > room:
        css_size -= 0.5
    return css_size


def fit(text: str, name: str, css_size: float, room: int) -> ImageFont.FreeTypeFont:
    """The font at `css_size`, smaller while `text` does not fit in `room` pixels."""
    return font(name, fitting(text, name, css_size, room))


def clip(text: str, face: ImageFont.FreeTypeFont, room: int) -> str:
    """`text` cut with «…» where it does not fit in `room` pixels even at the smallest size:
    a long label never runs into what stands next to it."""
    if face.getlength(text) <= room:
        return text
    while text and face.getlength(text.rstrip() + "…") > room:
        text = text[:-1]
    return text.rstrip() + "…"


RADIAL_EDGE = 180  # Image.radial_gradient is 180 at its circle's edge, 255 only in the corners


def _radial(size: tuple[int, int]) -> Image.Image:
    """0 in the middle of `size`, 255 on the ellipse that touches its sides and beyond."""
    lut = [min(255, v * 255 // RADIAL_EDGE) for v in range(256)]
    return Image.radial_gradient("L").point(lut).resize(size)


def _ramp(stops: list[tuple[float, RGB]]) -> list[RGB]:
    """256 colours along the gradient stops (offset 0..1, colour)."""
    out: list[RGB] = []
    for n in range(256):
        t = n / 255
        (a, ca), (b, cb) = next(
            (pair for pair in zip(stops, stops[1:], strict=False) if t <= pair[1][0]),
            (stops[-2], stops[-1]),
        )
        k = 0.0 if b == a else min(max((t - a) / (b - a), 0.0), 1.0)
        r, g, b_ = (round(x + (y - x) * k) for x, y in zip(ca, cb, strict=True))
        out.append((r, g, b_))
    return out


def _colorize(mask: Image.Image, ramp: list[RGB]) -> Image.Image:
    bands = [mask.point([c[i] for c in ramp]) for i in range(3)]
    return Image.merge("RGB", bands)


def page(width: int, height: int) -> Image.Image:
    """`.app`: radial-gradient(130% 70% at 50% -10%, bg2, bg1 45%, bg0), and the starfield.
    The radii follow the phone screen (812 css px high), not the picture, so a short card and a
    tall one have the same glow. A smooth glow is worked out at a quarter size and scaled up."""
    q = 4
    w, h = width // q, height // q
    rx, ry = int(w * 1.3), px(812 * 0.7) // q
    full = Image.new("L", (w, h), 255)
    full.paste(_radial((rx * 2, ry * 2)), (w // 2 - rx, -px(81) // q - ry))
    glow = _colorize(full, _ramp([(0, BG2), (0.45, BG1), (1, BG0)]))
    image = glow.resize((width, height), Image.Resampling.BICUBIC).convert("RGBA")
    _stars(image)
    return image


def _stars(image: Image.Image) -> None:
    """js/fx.js: 60 still dots of 0.3–1.7 px. Spread by the golden-ratio sequence, not at
    random: evenly, and the same every time, so the same numbers give the same picture."""
    layer = Image.new("RGBA", image.size)
    draw = ImageDraw.Draw(layer)
    for n in range(1, 61):
        x, y = (n * 0.6180339) % 1 * image.width, (n * 0.7548776) % 1 * image.height
        size = (n * 0.5698403) % 1
        r, alpha = (size * 1.4 + 0.3) * S / 2, int(60 + (n * 0.4142135) % 1 * 110)
        draw.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, alpha))
    image.alpha_composite(layer)


def glass(image: Image.Image, box: Box, radius: int, fill: RGBA = GLASS, edge: RGBA = LINE) -> None:
    """A translucent panel with a hairline edge (`.tb`, `.note`), blended onto its own box."""
    x0, y0, x1, y1 = box
    layer = Image.new("RGBA", (x1 - x0 + 1, y1 - y0 + 1))
    shape = (0, 0, x1 - x0, y1 - y0)
    ImageDraw.Draw(layer).rounded_rectangle(shape, radius, fill=fill, outline=edge, width=2)
    image.alpha_composite(layer, (x0, y0))


def _light(
    size: tuple[int, int],
    at: tuple[float, float],
    radii: tuple[float, float],
    color: RGB,
    alpha: float,
) -> Image.Image:
    """One coloured light of a game card: radial-gradient(rx ry at x y, color, transparent 70%),
    the radii as parts of the card's width and height."""
    w, h = size
    rx, ry = max(int(w * radii[0]), 1), max(int(h * radii[1]), 1)
    fade = [int(alpha * 255 * max(0.0, 1 - v / 255 / 0.7)) for v in range(256)]
    glow = _radial((rx * 2, ry * 2)).point(fade)
    mask = Image.new("L", size, 0)
    mask.paste(glow, (int(w * at[0]) - rx, int(h * at[1]) - ry))
    light = Image.new("RGBA", size, (*color, 0))
    light.putalpha(mask)
    return light


def lit_card(image: Image.Image, box: Box, radius: int) -> None:
    """`.gc.k-wheel`: a deep violet base lit pink from the right and violet from the bottom
    left, a dot grid fading from the top right, an inner hairline and a top highlight."""
    x0, y0, x1, y1 = box
    size = (x1 - x0, y1 - y0)
    small = (size[0] // 4, size[1] // 4)  # smooth light: worked out small, scaled up
    card = _base(small).convert("RGBA")
    card.alpha_composite(_light(small, (0.9, 0.4), (0.7, 0.95), (255, 79, 163), 0.6))
    card.alpha_composite(_light(small, (0.0, 1.0), (0.65, 0.85), (105, 56, 255), 0.7))
    card = card.resize(size, Image.Resampling.BICUBIC)
    _dots(card)
    corners = (0, 0, size[0] - 1, size[1] - 1)
    _outline(card, radius, 26)
    _outline(card, radius, 77, top_only=True)
    shape = Image.new("L", size, 0)
    ImageDraw.Draw(shape).rounded_rectangle(corners, radius, fill=255)
    image.paste(card, (x0, y0), shape)


def _outline(card: Image.Image, radius: int, alpha: int, top_only: bool = False) -> None:
    """A white hairline round the card (`inset 0 0 0 1px`), or only along its top corners (the
    `inset 0 1px 0` highlight). Drawn on a layer of its own and blended: ImageDraw replaces the
    pixels of an RGBA image instead of blending them."""
    layer = Image.new("RGBA", card.size)
    corners = (0, 0, card.width - 1, card.height - 1)
    ImageDraw.Draw(layer).rounded_rectangle(
        corners, radius, outline=(255, 255, 255, alpha), width=2
    )
    if top_only:
        layer.paste((0, 0, 0, 0), (0, radius, card.width, card.height))
    card.alpha_composite(layer)


def _base(size: tuple[int, int]) -> Image.Image:
    """linear-gradient(155deg, #35146f, #160a3c): turned with room, then cut to the card."""
    side = int((size[0] ** 2 + size[1] ** 2) ** 0.5) + 2
    turned = Image.linear_gradient("L").resize((side, side)).rotate(25)
    left, top = (side - size[0]) // 2, (side - size[1]) // 2
    mask = turned.crop((left, top, left + size[0], top + size[1]))
    return _colorize(mask, _ramp([(0, (53, 20, 111)), (1, (22, 10, 60))]))


def _dots(card: Image.Image) -> None:
    """radial-gradient(rgba(255,255,255,.16) 1px …) 14px grid, masked 205deg to transparent 62%."""
    layer = Image.new("RGBA", card.size)
    draw = ImageDraw.Draw(layer)
    step, r = px(14), max(px(1) / 2, 1.5)
    w, h = card.size
    for y in range(step // 2, h, step):
        for x in range(step // 2, w, step):
            fade = 1 - min(((w - x) / w * 0.55 + y / h * 0.45) / 0.62, 1)
            if fade > 0:
                draw.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, int(41 * fade)))
    card.alpha_composite(layer)
