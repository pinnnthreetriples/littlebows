"""Shared bits of the «💎 Полный доступ» admin screens: asking for a value and parsing it."""

import re

from shop_bot.db.models.tariffs import FullAccessTariff
from shop_bot.handlers.admin.common import adm, send_copy
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.context import Ctx
from shop_bot.services.entities import load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, LANGS, current
from shop_bot.services.render import Rendered
from shop_bot.services.tariff_texts import description_of

NAME_MAX = 64
DESCRIPTION_MAX = 3000  # the payment screen shows it with the prices: well under Telegram's limit
STARS_MAX = 100_000
URL_MAX = 512
URL = re.compile(r"https?://\S+")
CLEAR = {"-", "—"}


def tariff_cb(action: str, tariff_id: int = 0) -> str:
    return adm("tariffs", action, tariff_id)


def lang_note() -> list[str]:
    """A line for the card when the admin views the shop in another language than Russian: the
    name and the description are then that language's own translation."""
    if current() == BASE:
        return []
    return [f"🌐 Язык правки: {LANGS[current()]} — название и описание правятся на нём."]


def with_note(text: str) -> str:
    return "\n\n".join([text, *lang_note()])


def parse_name(raw: str) -> str:
    name = raw.strip()
    if not 1 <= len(name) <= NAME_MAX:
        raise Notice(f"Название — от 1 до {NAME_MAX} символов.")
    return name


def parse_url(raw: str) -> str | None:
    """The link, or None for «-»: a tariff without a link is hidden from buyers."""
    text = raw.strip()
    if text in CLEAR:
        return None
    if not URL.fullmatch(text) or len(text) > URL_MAX:
        raise Notice(f"Нужна ссылка вида https://… длиной до {URL_MAX} символов.")
    return text


def parse_stars(raw: str) -> int:
    text = raw.strip()
    if not text.isdigit() or not 1 <= int(text) <= STARS_MAX:
        raise Notice(f"Нужно целое число звёзд от 1 до {STARS_MAX}.")
    return int(text)


async def ask_description(ctx: Ctx, tariff: FullAccessTariff) -> Rendered:
    """The description is asked with its current text sent above, to copy and correct."""
    text, raw = description_of(tariff)
    prompt = with_note(
        "Описание тарифа: его увидит покупатель на экране оплаты. Пришлите новый текст одним "
        "сообщением, жирный, курсив, ссылки и премиум-эмодзи сохранятся.\n"
        f"До {DESCRIPTION_MAX} символов; «-» уберёт описание."
    )
    screen = await ask(
        ctx, "tariff_text", prompt, tariff_cb("item", tariff.id), tariff_id=tariff.id
    )
    await send_copy(ctx, screen, Rendered(text=text, entities=load_entities(raw)))
    return screen
