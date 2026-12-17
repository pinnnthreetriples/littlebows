# The home's tile of «Сапёр» (art/mines_sq.jpg): three hats «Шатёр» on velvet, a prize over the open one. Composed from the
# game's own layers (src/design/parts/sapperArt.ts), so the tile shows what the game shows. Run again when the hats are redrawn:
#   python tools/polish/sapper-tile.py
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "art"
TABLE = (ROOT / "src/design/parts/sapperArt.ts").read_text(encoding="utf-8")
SIZE = 640


def hat(name: str, width: int) -> Image.Image:
    block = TABLE[TABLE.index(f"\n  {name}: {{") :]
    block = block[: block.index("\n  },")]
    w, h = map(int, re.search(r"size: \[(\d+), (\d+)\]", block).groups())
    out = Image.new("RGBA", (w, h))
    for art, *box in re.findall(r'art: "(\w+)", at: \[(\d+), (\d+), (\d+), (\d+)\]', block):
        x, y, lw, lh = map(int, box)
        layer = Image.open(ART / f"{art}.png").convert("RGBA").resize((lw, lh), Image.LANCZOS)
        out.alpha_composite(layer.crop((0, 0, min(lw, w - x), min(lh, h - y))), (x, y))
    return out.resize((width, round(h * width / w)), Image.LANCZOS)


def glow(size: tuple[int, int], color: tuple[int, int, int], alpha: int) -> Image.Image:
    g = Image.new("L", size, 0)
    ImageDraw.Draw(g).ellipse((size[0] * 0.2, size[1] * 0.2, size[0] * 0.8, size[1] * 0.8), fill=alpha)
    g = g.filter(ImageFilter.GaussianBlur(min(size) * 0.12))
    out = Image.new("RGBA", size, (*color, 0))
    out.putalpha(g)
    return out


def main() -> None:
    pic = Image.new("RGBA", (SIZE, SIZE), (20, 18, 74, 255))
    pic.alpha_composite(glow((1100, 900), (70, 62, 190), 255), (-230, -190))
    podium = Image.open(ART / "sp_podium.png").convert("RGBA")

    def stand(kind: str, cx: int, foot: int, width: int, dim: float) -> None:
        h = hat(kind, width)
        p = podium.resize((round(width * 0.98), round(width * 0.98 * podium.height / podium.width)), Image.LANCZOS)
        both = Image.new("RGBA", (width, h.height + p.height), (0, 0, 0, 0))
        both.alpha_composite(p, ((width - p.width) // 2, both.height - p.height))
        both.alpha_composite(h, (0, both.height - p.height - h.height + round(width * 0.32)))
        rgb = ImageEnhance.Brightness(both.convert("RGB")).enhance(dim)
        rgb.putalpha(both.getchannel("A"))
        pic.paste(rgb, (cx - width // 2, foot - both.height), rgb)

    stand("up", 118, 470, 225, 0.74)
    stand("up", 522, 470, 225, 0.74)
    stand("down", 320, 520, 262, 1.0)
    pic.alpha_composite(glow((330, 300), (255, 205, 110), 190), (155, 40))
    prize = Image.open(ART / "ic_video.png").convert("RGBA")
    prize = prize.resize((138, round(138 * prize.height / prize.width)), Image.LANCZOS).rotate(-8, Image.BICUBIC, expand=True)
    pic.alpha_composite(prize, (320 - prize.width // 2, 178 - prize.height // 2))
    pic.convert("RGB").save(ART / "mines_sq.jpg", quality=92, subsampling=0)


if __name__ == "__main__":
    main()
