"""The HTML of the card: one document for every state (templates/video_widget.html).

The template is kept readable; what is sent has its indentation removed. The words of the buyer's
language are put in at send time. A widget may weigh 30000 bytes, and only 4096 after zlib: the
tests check both for every language (`fits`)."""

import json
import zlib
from functools import cache
from pathlib import Path

from shop_bot.services.i18n import BASE, LANGS, using
from shop_bot.services.widgets.texts import texts

TEMPLATE = Path(__file__).with_name("templates") / "video_widget.html"
VERSION = 1  # grows when the template changes in a way an open card must not keep
HTML_MAX = 30000  # the platform's limit is 32768
PACKED_MAX = 3800  # ... and 4096 after zlib level 9
RTL = frozenset({"ar"})


@cache
def _source() -> str:
    lines = (line.strip() for line in TEMPLATE.read_text(encoding="utf-8").splitlines())
    return "\n".join(line for line in lines if line)


def page(lang: str = BASE) -> str:
    """The card's HTML with the words of `lang` (an unknown language is the base one)."""
    lang = lang if lang in LANGS else BASE
    with using(lang):
        words = texts()
    inline = json.dumps(words, ensure_ascii=False, separators=(",", ":")).replace("</", r"<\/")
    html = _source().replace("{{TEXTS}}", inline)
    return html.replace("{{LANG}}", lang).replace("{{DIR}}", "rtl" if lang in RTL else "ltr")


def sizes(html: str) -> tuple[int, int]:
    """The weight of the document: as it is and after zlib level 9, in bytes."""
    raw = html.encode()
    return len(raw), len(zlib.compress(raw, 9))


def fits(html: str) -> bool:
    plain, packed = sizes(html)
    return plain <= HTML_MAX and packed <= PACKED_MAX
