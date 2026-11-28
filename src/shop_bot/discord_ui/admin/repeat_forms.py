"""The typed values of the repeating broadcasts in Discord, as modals: a message's text, its link
buttons, the interval, the time, the last day and the name (`handlers/admin/repeat_inputs.py`
with the text from the form instead of a message).

A message of a broadcast is text here; one that has a photo or a video (a Telegram file) keeps
it when its text is changed or translated."""

from typing import Any

from shop_bot.db.models.repeat import RepeatBroadcast, RepeatMessage
from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import FORMS, SPLIT, Form, form, long_form
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.link_picker import parse_own
from shop_bot.handlers.admin.repeat_common import broadcast_of
from shop_bot.handlers.admin.repeat_extras import extras_panel
from shop_bot.handlers.admin.repeat_links import links_screen
from shop_bot.handlers.admin.repeat_msgs import message_panel
from shop_bot.handlers.admin.repeat_when import langs_panel, replan, when_panel
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.services import link_buttons
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.i18n import BASE, LANGS
from shop_bot.services.notices.rules import parse_delay, show_delay
from shop_bot.services.repeat import content as texts
from shop_bot.services.repeat import manage, schedule

SPLIT.update({"repeat_msg": "mode", "repeat_ltime": "lang"})
FORMS.update(
    {
        "repeat_msg.new": long_form(
            "Новая рассылка",
            "Текст сообщения",
            "до 4096 знаков",
        ),
        "repeat_msg.add": long_form(
            "Ещё сообщение",
            "Текст",
            "встанет в очередь после остальных",
            arg_key="item_id",
        ),
        "repeat_msg.replace": long_form(
            "Заменить текст",
            "Новый текст",
            "",
            arg_key="message_id",
        ),
        **{
            f"repeat_msg.variant.{code}": long_form(
                f"Текст: {LANGS[code]}"[:45],
                "Текст для этого языка",
                "",
                arg_key="message_id",
            )
            for code in LANGS
            if code != BASE
        },
        "repeat_links": long_form(
            "Кнопки-ссылки",
            "Текст | ссылка, по одной в строке",
            "Скидка 20% | https://example.com/sale",
            arg_key="message_id",
        ),
        "repeat_interval": Form(
            "Как часто", "Интервал", "20м, 3ч, 1д или 1д 12ч", arg_key="item_id"
        ),
        "repeat_time": Form("Время", "Во сколько", "12:00 или 9:30", arg_key="item_id"),
        **{
            f"repeat_ltime.{code}": Form(
                "Время для языка", "Во сколько", "10:00; «-» — общее время", arg_key="item_id"
            )
            for code in LANGS
        },
        "repeat_until": Form(
            "Остановить после", "Последний день", "31.12.2026; «-» — без даты", arg_key="item_id"
        ),
        "repeat_title": Form("Название", "Название для вас", "до 64 символов", arg_key="item_id"),
    }
)


async def _owner(tg: TgCtx, message_id: int) -> tuple[RepeatBroadcast, RepeatMessage]:
    message = await tg.uow.repeat.message(message_id)
    if message is None:
        raise ServiceNotice("Сообщение не найдено.")
    return await broadcast_of(tg, message.broadcast_id), message


def _checked(content: texts.Content) -> texts.Content:
    limit = texts.MAX_TEXT if content["kind"] == "text" else texts.MAX_CAPTION
    if len(content["text"]) > limit:
        raise ServiceNotice(f"Слишком длинно: {len(content['text'])} знаков, а можно до {limit}.")
    return content


def _text(text: str) -> texts.Content:
    if not text:
        raise ServiceNotice("Напишите текст сообщения.")
    return _checked({"kind": "text", "file_id": None, "text": text, "entities": []})


async def prefill(tg: TgCtx, pending: dict[str, Any]) -> dict[str, Any]:
    """What the section asked for, with the value that is set now for the form to show."""
    kind = str(pending["kind"])
    if kind == "repeat_msg" and pending["mode"] == "variant":
        pending = {**pending, "mode": f"variant.{pending['lang']}"}  # a form for each language
    shown = ""
    if kind == "repeat_msg" and pending["mode"] != "new" and "message_id" in pending:
        _, message = await _owner(tg, int(pending["message_id"]))
        variant = message.variants.get(str(pending.get("lang", "")))
        shown = variant["text"] if variant else message.text if "lang" not in pending else ""
    elif kind != "repeat_links" and "item_id" in pending:
        shown = _value(await broadcast_of(tg, int(pending["item_id"])), kind, pending)
    return {**pending, "default": shown}


def _value(broadcast: RepeatBroadcast, kind: str, pending: dict[str, Any]) -> str:
    until = f"{broadcast.until_date:%d.%m.%Y}" if broadcast.until_date else "-"
    return {
        "repeat_interval": show_delay(broadcast.interval_minutes),
        "repeat_time": broadcast.at_time,
        "repeat_ltime": broadcast.lang_times.get(str(pending.get("lang")), ""),
        "repeat_until": until,
        "repeat_title": broadcast.title,
    }.get(kind, "")


@form("repeat_msg.new")
async def on_new(tg: TgCtx, _arg: int, text: str) -> Reply:
    broadcast = await manage.create(tg.uow, _text(text))
    saved = (await tg.uow.repeat.messages(broadcast.id))[0]
    return finalize(await message_panel(tg, broadcast, saved))


@form("repeat_msg.add")
async def on_add(tg: TgCtx, arg: int, text: str) -> Reply:
    broadcast = await broadcast_of(tg, arg)
    saved = await manage.add_message(tg.uow, broadcast, _text(text))
    return finalize(await message_panel(tg, broadcast, saved))


@form("repeat_msg.replace")
async def on_replace(tg: TgCtx, arg: int, text: str) -> Reply:
    broadcast, message = await _owner(tg, arg)
    entities = message.entities if text == message.text else []
    texts.apply(message, _checked({**texts.base_of(message), "text": text, "entities": entities}))
    return finalize(await message_panel(tg, broadcast, message))


def _variant_form(code: str) -> None:
    async def work(tg: TgCtx, arg: int, text: str) -> Reply:
        broadcast, message = await _owner(tg, arg)
        content = _checked({**texts.base_of(message), "text": text, "entities": []})
        message.variants = message.variants | {code: content}
        return finalize(await message_panel(tg, broadcast, message))

    form(f"repeat_msg.variant.{code}")(work)


@form("repeat_links")
async def on_links(tg: TgCtx, arg: int, text: str) -> Reply:
    broadcast, message = await _owner(tg, arg)
    message.buttons = link_buttons.with_links(message.buttons, parse_own(text))
    return finalize(links_screen(tg, broadcast, message))


@form("repeat_interval")
async def on_interval(tg: TgCtx, arg: int, text: str) -> Reply:
    broadcast = await broadcast_of(tg, arg)
    broadcast.interval_minutes = parse_delay(text)
    broadcast.mode = "interval"
    await replan(tg, broadcast)
    return finalize(await when_panel(tg, broadcast))


@form("repeat_time")
async def on_time(tg: TgCtx, arg: int, text: str) -> Reply:
    broadcast = await broadcast_of(tg, arg)
    broadcast.at_time = schedule.parse_time(text)
    await replan(tg, broadcast)
    return finalize(await when_panel(tg, broadcast))


def _lang_time_form(lang: str) -> None:
    async def work(tg: TgCtx, arg: int, text: str) -> Reply:
        broadcast = await broadcast_of(tg, arg)
        times = {code: at for code, at in broadcast.lang_times.items() if code != lang}
        if text not in {"-", "—"}:
            times[lang] = schedule.parse_time(text)
        broadcast.lang_times = times  # a new dict: a changed one would not be saved
        await replan(tg, broadcast)
        return finalize(await langs_panel(tg, broadcast))

    form(f"repeat_ltime.{lang}")(work)


@form("repeat_until")
async def on_until(tg: TgCtx, arg: int, text: str) -> Reply:
    broadcast = await broadcast_of(tg, arg)
    broadcast.until_date = schedule.parse_until(text, tg.now().date())
    return finalize(await extras_panel(tg, broadcast))


@form("repeat_title")
async def on_title(tg: TgCtx, arg: int, text: str) -> Reply:
    broadcast = await broadcast_of(tg, arg)
    broadcast.title = manage.validate_title(text)
    return finalize(await extras_panel(tg, broadcast))


for _code in LANGS:
    _lang_time_form(_code)
    if _code != BASE:
        _variant_form(_code)
