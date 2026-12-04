"""The words of a premium offer (its name and description) in the buyer's language, and their
automatic translation: the same layout as a tariff's (services/tariff_texts.py). The Russian text
is the offer's own; `names[lang]` and `texts[lang]` hold the other languages
(services/auto_translate.py registers the kinds "premium_name" and "premium_text")."""

from typing import Any

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, chain, current, is_manual, source_hash

Source = tuple[str, list[dict]]
Result = dict[str, dict[str, Any]]


def name_of(offer: PremiumOffer, lang: str | None = None) -> str:
    names = offer.names or {}
    for code in chain(lang or current()):
        if code in names:
            found = names[code]  # a plain string, or {"text", "manual", "src"}
            return found["text"] if isinstance(found, dict) else found
    return offer.name


def description_of(offer: PremiumOffer, lang: str | None = None) -> Source:
    texts = offer.texts or {}
    for code in chain(lang or current()):
        if code in texts:
            return texts[code]["text"], list(texts[code]["entities"])
    return offer.description, list(offer.entities)


def set_name(offer: PremiumOffer, text: str) -> None:
    """Saves the name in the language the admin edits: Russian is the offer's own name, another
    language is the owner's own translation of it."""
    lang = current()
    if lang == BASE:
        offer.name = text
        return
    entry = {"text": text, "manual": True, "src": source_hash(offer.name)}
    offer.names = {**(offer.names or {}), lang: entry}


def set_description(offer: PremiumOffer, text: str, entities: list[dict]) -> None:
    lang = current()
    if lang == BASE:
        offer.description, offer.entities = text, entities
        return
    src = source_hash(offer.description, offer.entities)
    entry = {"text": text, "entities": entities, "manual": True, "src": src}
    offer.texts = {**(offer.texts or {}), lang: entry}


async def read_name(uow: Uow, ref: tuple) -> Source | None:
    offer = await uow.premium.get(int(ref[0]))
    return (offer.name, []) if offer and offer.name else None


async def write_name(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    offer = await uow.premium.get(int(ref[0]))
    if offer is None or source_hash(offer.name) != src:
        return  # the Russian text changed meanwhile: its own job is on the way
    names = dict(offer.names or {})
    for lang, entry in result.items():
        if not is_manual(names.get(lang), src):
            names[lang] = entry["text"]
    offer.names = names


async def read_description(uow: Uow, ref: tuple) -> Source | None:
    offer = await uow.premium.get(int(ref[0]))
    return (offer.description, list(offer.entities)) if offer and offer.description else None


async def write_description(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    offer = await uow.premium.get(int(ref[0]))
    if offer is None or source_hash(offer.description, offer.entities) != src:
        return
    texts = dict(offer.texts or {})
    for lang, entry in result.items():
        if not is_manual(texts.get(lang), src):
            texts[lang] = {**entry, "src": src}
    offer.texts = texts
