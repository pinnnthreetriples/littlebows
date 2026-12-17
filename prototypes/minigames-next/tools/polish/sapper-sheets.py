"""The drawn frames of «Сапёр»: the hat's somersault and the fire, cut out of the artist's sheets.

    python tools/polish/sapper-sheets.py <flip_sheet.webp> <flip_table.json> <fire_sheet.webp>

Every frame is cut to its own box and saved as art/sp_flipNN.webp and art/sp_fireNN.webp (the packer puts them on one page);
where each lies and how big it is drawn goes to src/design/parts/sapperSheets.ts, their names to src/design/art.ts between the
«sapper sheets» marks. New drawings of any number of frames: run this again, the code of the game stays.
The first and the last frame of the somersault are the layered hats themselves (sapperArt.ts), they are not cut.
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
# px of the hats' drawing in one px of the flip sheet (notes of the artist) and stage px in one px of the drawing (sapperArt.k)
DRAWING, K = 3.754, 0.0876
FIRE = {"cell": 362, "cols": 4, "rows": 3, "k": 0.63536}


def box(im: Image.Image) -> tuple[int, int, int, int]:
    """The drawn part of a cell with one clear px round it; what the eye cannot see does not count."""
    x0, y0, x1, y1 = im.getchannel("A").point(lambda a: 255 if a > 10 else 0).getbbox()
    return max(0, x0 - 1), max(0, y0 - 1), min(im.width, x1 + 1), min(im.height, y1 + 1)


def cut(sheet: Image.Image, cell: int, col: int, row: int, name: str) -> tuple[int, int, int, int]:
    one = sheet.crop((col * cell, row * cell, (col + 1) * cell, (row + 1) * cell))
    b = box(one)
    one.crop(b).save(ROOT / "art" / f"{name}.webp", quality=94, method=6)
    return b


def main(flip: str, table: str, fire: str) -> None:
    views, flames, names = [], [], []
    frames = json.loads(Path(table).read_text(encoding="utf-8"))
    sheet = Image.open(flip).convert("RGBA")
    for f in frames["frames"][1:-1]:
        name = f"sp_flip{f['i']:02}"
        x0, y0, x1, y1 = cut(sheet, frames["cell"], f["col"], f["row"], name)
        w, h = x1 - x0, y1 - y0
        size = f"[{w * DRAWING:.0f}, {h * DRAWING:.0f}]"
        mid = f"[{(f['cx'] - x0) / w:.4f}, {(f['cy'] - y0) / h:.4f}]"
        span = f["area"] ** 0.5 / (0.36 * 0.74)
        views.append(f'  {{ art: "{name}", size: {size}, mid: {mid}, span: {span:.1f} }},')
        names.append((name, max(w, h) * DRAWING * K))
    sheet = Image.open(fire).convert("RGBA")
    for i in range(FIRE["cols"] * FIRE["rows"]):
        name, cell = f"sp_fire{i + 1:02}", FIRE["cell"]
        x0, y0, x1, y1 = cut(sheet, cell, i % FIRE["cols"], i // FIRE["cols"], name)
        w, h = x1 - x0, y1 - y0
        size = f"[{w * FIRE['k']:.1f}, {h * FIRE['k']:.1f}]"
        mid = f"[{(cell / 2 - x0) / w:.4f}, {(cell / 2 - y0) / h:.4f}]"
        flames.append(f'  {{ art: "{name}", size: {size}, mid: {mid} }},')
        names.append((name, max(w, h) * FIRE["k"]))
    text = [
        "// Written by tools/polish/sapper-sheets.py from the artist's sheets: do not edit by hand.",
        "/** the drawn views of the hat in its somersault, in order: size in px of the hats' drawing, the hat's middle in shares of it, how",
        " *  big it is drawn (the root of its area) */",
        "export const flipSheet = [", *views, "] as const;",
        "/** the frames of the fire: size in stage px, the middle of the blast in shares of it */",
        "export const fireSheet = [", *flames, "] as const;", "",
    ]
    (ROOT / "src/design/parts/sapperSheets.ts").write_bytes("\r\n".join(text).encode())
    lines = [f'  {n}: a("{n}.webp", "sapper", {int(m) + 1}),' for n, m in names]
    rows = [" ".join(x.strip() for x in lines[i : i + 4]) for i in range(0, len(lines), 4)]
    art = ROOT / "src/design/art.ts"
    marks = r"(// sapper sheets: [^\r\n]*\r\n).*?(  // end of the sapper sheets)"
    body = "".join(f"  {r}\r\n" for r in rows)
    found, n = re.subn(marks, lambda m: m[1] + body + m[2], art.read_bytes().decode(), flags=re.S)
    if n != 1:
        raise SystemExit("no «sapper sheets» marks in art.ts")
    art.write_bytes(found.encode())


if __name__ == "__main__":
    main(*sys.argv[1:4])
