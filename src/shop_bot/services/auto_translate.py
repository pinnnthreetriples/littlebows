"""Automatic translation of the owner's Russian texts, stored next to them.

A text the owner saves in Russian is queued here (`queue`); a few seconds later, after the
save is committed, the other languages appear without anyone waiting. Kinds of texts:

    "screen"  (screen_id,)         Screen.texts[lang] = {"text", "entities", "src"}
    "button"  (button_id,)         Button.texts[lang] = "label"
    "line"    (notice_id, name)    AutoNotice.line_texts[lang][name] = {"text", "entities", "src"}
    "prize"   (prize_id,)          GamePrize.titles[lang] = "name" (a wheel sector, a game prize)
    "tariff_name" / "tariff_text"  (tariff_id,)   see services/tariff_texts.py
    "premium_name" / "premium_text"  (offer_id,)  see services/premium_texts.py
    "sample_title" / "sample_text"  (sample_id,)  see services/sample_texts.py

The owner's own translation (a text saved while editing in another language) carries
{"manual": True, "src": hash of the Russian text it was written for}. It is kept while the Russian
text is the same and replaced once the Russian text changes. Entries made here have no
"manual" flag, so a later automatic run replaces them freely.

A new kind of text needs a `Kind` with its two functions; the
engine is `translate.translate_all`."""

import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.content import Button, Screen
from shop_bot.db.models.notices import AutoNotice
from shop_bot.repos.uow import Uow
from shop_bot.services import premium_texts, sample_texts
from shop_bot.services.i18n import is_manual, source_hash
from shop_bot.services.tariff_texts import (
    read_description,
    read_name,
    write_description,
    write_name,
)
from shop_bot.services.translate import QuotaError, TranslateError, spawn, translate_all

logger = logging.getLogger(__name__)
Source = tuple[str, list[dict]]
Result = dict[str, dict[str, Any]]
LINES = ("code_line", "timer_line", "expired_line", "used_line")


@dataclass(frozen=True)
class Kind:
    read: Callable[[Uow, tuple], Awaitable[Source | None]]
    write: Callable[[Uow, tuple, str, Result], Awaitable[None]]


async def _read_screen(uow: Uow, ref: tuple) -> Source | None:
    screen = await uow.screens.by_id(int(ref[0]))
    return (screen.text, list(screen.entities)) if screen else None


async def _write_screen(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    screen = await uow.screens.by_id(int(ref[0]))
    if screen is None or source_hash(screen.text, screen.entities) != src:
        return  # the Russian text changed meanwhile: its own job is on the way
    texts = dict(screen.texts or {})
    for lang, entry in result.items():
        if not is_manual(texts.get(lang), src):
            texts[lang] = {**entry, "src": src}
    screen.texts = texts


async def _read_button(uow: Uow, ref: tuple) -> Source | None:
    button = await uow.screens.button(int(ref[0]))
    return (button.text, []) if button else None


async def _write_button(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    button = await uow.screens.button(int(ref[0]))
    if button is None or source_hash(button.text) != src:
        return
    texts = dict(button.texts or {})
    for lang, entry in result.items():
        if not is_manual(texts.get(lang), src):
            texts[lang] = entry["text"]
    button.texts = texts


async def _read_line(uow: Uow, ref: tuple) -> Source | None:
    notice = await uow.notices.get(int(ref[0]))
    if notice is None:
        return None
    return getattr(notice, str(ref[1])), list((notice.line_entities or {}).get(str(ref[1]), []))


async def _write_line(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    notice, name, now = await uow.notices.get(int(ref[0])), str(ref[1]), await _read_line(uow, ref)
    if notice is None or now is None or source_hash(*now) != src:
        return
    own = dict(notice.line_texts or {})
    for lang, entry in result.items():
        lines = dict(own.get(lang, {}))
        if not is_manual(lines.get(name), src):
            lines[name] = {**entry, "src": src}
        own[lang] = lines
    notice.line_texts = own


async def _read_prize(uow: Uow, ref: tuple) -> Source | None:
    prize = await uow.games.prize(int(ref[0]))
    return (prize.title, []) if prize is not None and prize.title else None


async def _write_prize(uow: Uow, ref: tuple, src: str, result: Result) -> None:
    prize = await uow.games.prize(int(ref[0]))
    if prize is None or not prize.title or source_hash(prize.title) != src:
        return
    prize.titles = {**(prize.titles or {}), **{lang: e["text"] for lang, e in result.items()}}


KINDS = {
    "screen": Kind(_read_screen, _write_screen),
    "button": Kind(_read_button, _write_button),
    "line": Kind(_read_line, _write_line),
    "tariff_name": Kind(read_name, write_name),
    "tariff_text": Kind(read_description, write_description),
    "premium_name": Kind(premium_texts.read_name, premium_texts.write_name),
    "premium_text": Kind(premium_texts.read_description, premium_texts.write_description),
    "prize": Kind(_read_prize, _write_prize),
    "sample_title": Kind(sample_texts.read_title, sample_texts.write_title),
    "sample_text": Kind(sample_texts.read_text, sample_texts.write_text),
}


async def run_one(maker: async_sessionmaker, config: Settings, kind: str, ref: tuple) -> str:
    """Translates one text and stores the result: "ok", "failed" or "quota" (stop for today).
    The database is not held open while the engine works."""
    spec = KINDS[kind]
    async with maker() as session:
        source = await spec.read(Uow(session), ref)
    if source is None:
        return "ok"
    text, entities = source
    src = source_hash(text, entities)
    try:
        result = await translate_all(text, entities, config=config)
    except QuotaError:
        logger.warning("MyMemory limit is spent, %s %s is not translated", kind, ref)
        return "quota"
    except TranslateError as error:
        logger.warning("%s %s is not translated: %s", kind, ref, error)
        return "failed"
    async with maker() as session:
        uow = Uow(session)
        await spec.write(uow, ref, src, result)
        await uow.commit()
    return "ok"


def queue(
    uow: Uow, maker: async_sessionmaker | None, config: Settings, kind: str, *ref: Any
) -> bool:
    """Translates a saved Russian text in the background once the save is committed.
    False when automatic translation is off (nothing was queued)."""
    if maker is None or not config.auto_translate:
        return False
    uow.after_commit(lambda: spawn(run_one(maker, config, kind, ref)))
    return True


@dataclass
class Report:
    done: int = 0
    failed: int = 0
    stopped: bool = False

    def text(self) -> str:
        lines = [f"🌐 Переводы обновлены: {self.done}", f"Не удалось: {self.failed}"]
        if self.stopped:
            lines.append(
                "Дневной лимит MyMemory исчерпан, остальное не переведено. Нажмите «Перевести "
                "всё заново» завтра или задайте MYMEMORY_EMAIL: с почтой лимит в десять раз выше."
            )
        return "\n".join(lines)


async def every_text(maker: async_sessionmaker) -> list[tuple[str, tuple]]:
    """All Russian texts of the shop that have translations: screens, their buttons, the lines
    of notifications, the tariffs and the game prizes' names."""
    async with maker() as session:
        uow = Uow(session)
        screens: list[Screen] = await uow.screens.all()
        buttons: list[Button] = [b for s in screens for b in s.buttons]
        notices: list[AutoNotice] = await uow.notices.all()
        prizes = await uow.games.titled_prizes()
        tariffs = await uow.tariffs.all()
        offers = await uow.premium.all()
        samples = await uow.samples.all()
    found: list[tuple[str, tuple]] = [("screen", (s.id,)) for s in screens]
    found += [("button", (b.id,)) for b in buttons]
    found += [("line", (n.id, name)) for n in notices for name in LINES]
    found += [("prize", (p.id,)) for p in prizes]
    found += [(kind, (x.id,)) for x in tariffs for kind in ("tariff_name", "tariff_text")]
    found += [(kind, (x.id,)) for x in offers for kind in ("premium_name", "premium_text")]
    found += [(kind, (x.id,)) for x in samples for kind in ("sample_title", "sample_text")]
    return found


async def retranslate_all(maker: async_sessionmaker, config: Settings) -> Report:
    """Every text again; the owner's own up-to-date translations stay. Stops when the engine's
    daily limit is spent: the rest would only fail."""
    report = Report()
    for kind, ref in await every_text(maker):
        try:
            outcome = await run_one(maker, config, kind, ref)
        except Exception:  # one broken text never stops the others
            logger.exception("%s %s: the translation failed", kind, ref)
            outcome = "failed"
        if outcome == "quota":
            report.stopped = True
            break
        report.done += outcome == "ok"
        report.failed += outcome == "failed"
    return report
