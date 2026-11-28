"""«💎 Полный доступ» in Discord: the tariffs the owner sells.

The card of a tariff, its prices, order, pause, purchases and removal are the Telegram section
itself (`handlers/admin/tariffs.py`). What differs is the list (a numbered text and number
buttons) and the typed values: a modal that shows what is set now. A tariff is on sale only with
a link and both prices, the price in Stars included (Telegram's Stars are not paid in Discord,
but the one tariff list serves both shops)."""

from collections.abc import Callable

from shop_bot.db.models.tariffs import FullAccessTariff
from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import FORMS, Form, form
from shop_bot.discord_ui.admin.lists import numbers
from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.common import SECTIONS, panel
from shop_bot.handlers.admin.game_ask import ask, parse_price
from shop_bot.handlers.admin.tariff_ask import (
    CLEAR,
    DESCRIPTION_MAX,
    NAME_MAX,
    parse_name,
    parse_stars,
    parse_url,
    tariff_cb,
)
from shop_bot.handlers.admin.tariffs import _mark, card_panel, get_tariff
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.tariff_texts import description_of, name_of, set_description, set_name

FORMS.update(
    {
        "tariff_new": Form("Новый тариф", "Название", f"до {NAME_MAX} знаков", length=NAME_MAX),
        "tariff_name": Form(
            "Название тарифа",
            "Название",
            f"до {NAME_MAX} знаков",
            length=NAME_MAX,
            arg_key="tariff_id",
        ),
        "tariff_text": Form(
            "Описание тарифа",
            "Описание для экрана оплаты",
            "«-» уберёт описание",
            paragraph=True,
            length=DESCRIPTION_MAX,
            required=False,
            arg_key="tariff_id",
        ),
        "tariff_url": Form(
            "Ссылка тарифа",
            "Ссылка на архив",
            "https://…; «-» скроет тариф",
            length=512,
            arg_key="tariff_id",
        ),
        "tariff_stars": Form(
            "Цена в звёздах", "Звёзд Telegram", "целое число, например 500", arg_key="tariff_id"
        ),
        "tariff_cents": Form(
            "Цена в долларах", "Доллары", "например 5, 12.5 или 9,99", arg_key="tariff_id"
        ),
    }
)


def _dollars(tariff: FullAccessTariff) -> str:
    cents = tariff.price_cents
    return f"{cents // 100}.{cents % 100:02d}" if cents else ""


# What each modal shows as its value: the tariff as it is now.
CURRENT: dict[str, Callable[[FullAccessTariff], str]] = {
    "tariff_name": name_of,
    "tariff_text": lambda tariff: description_of(tariff)[0],
    "tariff_url": lambda tariff: tariff.url or "",
    "tariff_stars": lambda tariff: str(tariff.price_stars or ""),
    "tariff_cents": _dollars,
}


async def tariffs_list(tg: TgCtx) -> Rendered:
    tariffs = await tg.uow.tariffs.all()
    lines = []
    for n, tariff in enumerate(tariffs, start=1):
        stars = f"⭐ {tariff.price_stars}" if tariff.price_stars else "⭐ —"
        price = usd(tariff.price_cents) if tariff.price_cents else "$ —"
        lines.append(f"{n}. {_mark(tariff)} {name_of(tariff)} · {stars} · {price}")
    head = (
        "💎 Полный доступ — тарифы: за каждый покупатель получает свою ссылку на архив "
        "(например, на папку в Mega) и находит её потом в архиве.\n\n"
        "✅ — тариф в продаже. ⛔ — покупатели его не видят: нужны ссылка и обе цены "
        "(в звёздах и в долларах). Нажмите номер, чтобы открыть тариф."
    )
    rows: Rows = numbers(1, [tariff_cb("item", t.id) for t in tariffs])
    rows.append([cb("➕ Добавить тариф", tariff_cb("add"), "success")])
    return panel("\n\n".join([head, *lines]) if lines else head, rows)


async def _ask_text(tg: TgCtx, tariff: FullAccessTariff) -> Rendered:
    """The Telegram section sends the old text as a message to copy; a modal shows it itself."""
    return await ask(tg, "tariff_text", "", tariff_cb("item", tariff.id), tariff_id=tariff.id)


async def _shown(tg: TgCtx) -> None:
    """The modal that was asked for shows the value that is set now."""
    pending = await tg.get("admin_input")
    if pending and pending.get("kind") in CURRENT:
        tariff = await get_tariff(tg, int(pending["tariff_id"]))
        shown = {"default": CURRENT[str(pending["kind"])](tariff), "title": name_of(tariff)[:45]}
        await tg.put(admin_input={**pending, **shown})


@asection("tariffs")
async def tariffs(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "list":
        return await tariffs_list(tg)
    if data.action == "text":
        reply = await _ask_text(tg, await get_tariff(tg, data.item_id))
    else:
        reply = await SECTIONS["tariffs"](tg, data)
    await _shown(tg)
    return reply


async def _card(tg: TgCtx, tariff_id: int) -> Reply:
    await tg.uow.flush()
    return finalize(await card_panel(tg, await get_tariff(tg, tariff_id)))


@form("tariff_new")
async def on_new(tg: TgCtx, _arg: int, text: str) -> Reply:
    tariff = await tg.uow.tariffs.add(parse_name(text))
    tg.translate("tariff_name", tariff.id)
    return await _card(tg, tariff.id)


@form("tariff_name")
async def on_name(tg: TgCtx, arg: int, text: str) -> Reply:
    tariff = await get_tariff(tg, arg)
    set_name(tariff, parse_name(text))
    tg.translate("tariff_name", tariff.id)
    return await _card(tg, arg)


@form("tariff_text")
async def on_text(tg: TgCtx, arg: int, text: str) -> Reply:
    """The formatting of the old description stays only while its text is not touched."""
    tariff = await get_tariff(tg, arg)
    old, _ = description_of(tariff)
    if text != old.strip():
        text = "" if text in CLEAR else text
        if len(text) > DESCRIPTION_MAX:
            raise ServiceNotice(
                f"Описание длиннее {DESCRIPTION_MAX} символов: сократите на "
                f"{len(text) - DESCRIPTION_MAX}."
            )
        set_description(tariff, text, [])
        tg.translate("tariff_text", tariff.id)
    return await _card(tg, arg)


@form("tariff_url")
async def on_url(tg: TgCtx, arg: int, text: str) -> Reply:
    (await get_tariff(tg, arg)).url = parse_url(text)
    return await _card(tg, arg)


@form("tariff_stars")
async def on_stars(tg: TgCtx, arg: int, text: str) -> Reply:
    (await get_tariff(tg, arg)).price_stars = parse_stars(text)
    return await _card(tg, arg)


@form("tariff_cents")
async def on_cents(tg: TgCtx, arg: int, text: str) -> Reply:
    (await get_tariff(tg, arg)).price_cents = parse_price(text)
    return await _card(tg, arg)
