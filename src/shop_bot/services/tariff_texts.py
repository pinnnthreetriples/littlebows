"""The words of a tariff (its name and description) in the buyer's language, and their automatic
translation.

The Russian text is the tariff's own; every other language is stored next to it: `names[lang]`
(like a button's label) and `texts[lang]` (like a screen's text). An automatic translation is
replaced freely; the owner's own one, typed while editing in another language, is kept while the
Russian text it was written for is unchanged (services/auto_translate.py registers the two kinds
"tariff_name" and "tariff_text" with the functions below)."""

from typing import Any

from shop_bot.db.models.tariffs import FullAccessTariff
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, chain, current, is_manual, source_hash

Source = tuple[str, list[dict]]
Result = dict[str, dict[str, Any]]


def name_of(tariff: FullAccessTariff, lang: str | None = None) -> str:
    names = tariff.names or {}
    for code in chain(lang or current()):
        if code in names:
            found = names[code]  # a plain string, or {"text", "manual", "src"}
            return found["text"] if isinstance(found, dict) else found
    return tariff.name


def description_of(tariff: FullAccessTariff, lang: str | None = None) -> Source:
    texts = tariff.texts or {}
    for code in chain(lang or current()):
        if code in texts:
            return texts[code]["text"], list(texts[code]["entities"])
    return tariff.description, list(tariff.entities)


def set_name(tariff: FullAccessTariff, text: str) -> None:
    """Saves the name in the language the admin edits: Russian is the tariff's own name, another
    language is the owner's own translation of it."""
    lang = current()
    if lang == BASE:
        tariff.name = text
        return
    entry = {"text": text, "manual": True, "src": source_hash(tariff.name)}
    tariff.names = {**(tariff.names or {}), lang: entry}


def set_description(tariff: FullAccessTariff, text: str, entities: list[dict]) -> None:
    lang = current()
    if lang == BASE:
        tariff.description, tariff.entities = text, entities
        return
    src = source_hash(tariff.description, tariff.entities)
    entry = {"text": text, "entities": entities, "manual": True, "src": src}
    tariff.texts = {**(tariff.texts or {}), lang: entry}


async def read_name(uow: Uow, ref: tuple) -> Source | None:
    tariff = await uow.tariffs.get(int(ref[0]))
    return (tariff.name, []) if tariff else None


async def write_name(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    tariff = await uow.tariffs.get(int(ref[0]))
    if tariff is None or source_hash(tariff.name) != src:
        return  # the Russian text changed meanwhile: its own job is on the way
    names = dict(tariff.names or {})
    for lang, entry in result.items():
        if not is_manual(names.get(lang), src):
            names[lang] = entry["text"]
    tariff.names = names


async def read_description(uow: Uow, ref: tuple) -> Source | None:
    tariff = await uow.tariffs.get(int(ref[0]))
    return (tariff.description, list(tariff.entities)) if tariff else None


async def write_description(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    tariff = await uow.tariffs.get(int(ref[0]))
    if tariff is None or source_hash(tariff.description, tariff.entities) != src:
        return
    texts = dict(tariff.texts or {})
    for lang, entry in result.items():
        if not is_manual(texts.get(lang), src):
            texts[lang] = {**entry, "src": src}
    tariff.texts = texts
