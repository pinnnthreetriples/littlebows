"""The promo lines in the customer's language: the admin's own translation first, then the
shipped one of a default line, then the Russian line as it is."""

from shop_bot.db.models.notices import AutoNotice
from shop_bot.services.i18n import BASE, chain, current, source_hash, t
from shop_bot.services.notices.rules import LINES


def line_text(notice: AutoNotice, name: str) -> tuple[str, list[dict]]:
    """Line `name` in the current language, with its raw entities."""
    own = notice.line_texts or {}
    for code in chain(current()):
        if name in own.get(code, {}):
            return own[code][name]["text"], list(own[code][name]["entities"])
    base = getattr(notice, name)
    if current() != BASE and base == LINES[name]:
        return t(base), []  # the default line the admin left as it is: the shipped translation
    return base, list((notice.line_entities or {}).get(name, []))


def set_line(notice: AutoNotice, name: str, text: str, entities: list[dict]) -> None:
    """Stores line `name` in the language the admin edits in."""
    lang = current()
    if lang == BASE:
        setattr(notice, name, text)
        notice.line_entities = {**(notice.line_entities or {}), name: entities}
        return
    own = notice.line_texts or {}
    src = source_hash(getattr(notice, name), (notice.line_entities or {}).get(name, []))
    entry = {"text": text, "entities": entities, "manual": True, "src": src}
    lines = {**own.get(lang, {}), name: entry}
    notice.line_texts = {**own, lang: lines}  # a new dict, so SQLAlchemy sees the JSON change
