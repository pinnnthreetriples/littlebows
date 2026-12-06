# Card fonts

Static TTFs for the pictures `services/cards/draw.py` makes. They are cut from the Mini App's own
web fonts (`webapp/static/fonts/*.woff2`): the latin and cyrillic subsets merged, the variable
weight fixed.

| File | From | Weight |
|---|---|---|
| `manrope-semibold.ttf` | `manrope-{latin,cyrillic}.woff2` | 600 |
| `manrope-extrabold.ttf` | `manrope-{latin,cyrillic}.woff2` | 800 |
| `unbounded-bold.ttf` | `unbounded-{latin,cyrillic}.woff2` | 700 |

Manrope (Copyright The Manrope Project Authors) and Unbounded (Copyright The Unbounded Project
Authors) are under the SIL Open Font License 1.1, https://openfontlicense.org: they may be
bundled and modified; the fonts here keep their names and are not sold on their own.

## Rebuilding

```python
# uv run --no-project --with fonttools --with brotli python build.py
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SRC = "src/shop_bot/webapp/static/fonts"
OUT = "src/shop_bot/services/cards/fonts"
for family, weight, name in [
    ("manrope", 600, "manrope-semibold"),
    ("manrope", 800, "manrope-extrabold"),
    ("unbounded", 700, "unbounded-bold"),
]:
    parts = []
    for subset in ("latin", "cyrillic"):
        font = TTFont(f"{SRC}/{family}-{subset}.woff2")
        font.flavor = None
        font = instantiateVariableFont(font, {"wght": weight})
        path = f"{OUT}/{name}-{subset}.tmp.ttf"
        font.save(path)
        parts.append(path)
    Merger().merge(parts).save(f"{OUT}/{name}.ttf")  # then delete the *.tmp.ttf files
```
