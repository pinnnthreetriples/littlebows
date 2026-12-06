"""The words of a preview video (its title and description) in the player's language, and their
automatic translation (services/auto_translate.py registers the kinds "sample_title" and
"sample_text"). The Russian text is the sample's own; `titles[lang]` and `texts[lang]` hold the
other languages as plain strings, and a missing one falls back like every text (i18n.chain)."""

from typing import Any

from shop_bot.db.models.samples import Sample
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import chain, current, source_hash

Source = tuple[str, list[dict]]
Result = dict[str, dict[str, Any]]


def _translated(own: str, found: dict, lang: str | None) -> str:
    for code in chain(lang or current()):
        if found.get(code):
            return found[code]
    return own


def title_of(sample: Sample, lang: str | None = None) -> str:
    return _translated(sample.title, sample.titles or {}, lang)


def text_of(sample: Sample, lang: str | None = None) -> str:
    return _translated(sample.description, sample.texts or {}, lang) if sample.description else ""


async def read_title(uow: Uow, ref: tuple) -> Source | None:
    sample = await uow.samples.get(int(ref[0]))
    return (sample.title, []) if sample and sample.title else None


async def write_title(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    sample = await uow.samples.get(int(ref[0]))
    if sample is None or source_hash(sample.title) != src:
        return  # the Russian text changed meanwhile: its own job is on the way
    sample.titles = {lang: entry["text"] for lang, entry in result.items()}


async def read_text(uow: Uow, ref: tuple) -> Source | None:
    sample = await uow.samples.get(int(ref[0]))
    return (sample.description, []) if sample and sample.description else None


async def write_text(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    sample = await uow.samples.get(int(ref[0]))
    if sample is None or source_hash(sample.description) != src:
        return
    sample.texts = {lang: entry["text"] for lang, entry in result.items()}
