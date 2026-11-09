"""What the admin types while setting up a repeating broadcast: a message, a time, a date…"""

from typing import Any

from aiogram.types import Message

from shop_bot.db.models.repeat import RepeatBroadcast, RepeatMessage
from shop_bot.handlers.admin.common import finish_input, on_input
from shop_bot.handlers.admin.repeat_common import broadcast_of, message_of
from shop_bot.handlers.admin.repeat_extras import extras_panel
from shop_bot.handlers.admin.repeat_msgs import message_panel
from shop_bot.handlers.admin.repeat_when import langs_panel, replan, when_panel
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.services.broadcast import parse_link_buttons
from shop_bot.services.errors import Notice
from shop_bot.services.notices.rules import parse_delay
from shop_bot.services.render import Rendered
from shop_bot.services.repeat import content as texts
from shop_bot.services.repeat import manage, schedule


async def _finish(message: Message, ctx: Ctx, screen: Rendered) -> None:
    await finish_input(ctx)
    await show(message, screen, ctx.bot)


async def _store(
    ctx: Ctx, broadcast: RepeatBroadcast, content: texts.Content, payload: dict[str, Any]
) -> RepeatMessage:
    """Puts the content where the question said: a new message, a replacement or a variant."""
    mode = payload["mode"]
    if mode == "add":
        return await manage.add_message(ctx.uow, broadcast, content)
    message = await message_of(ctx, broadcast, str(payload["message_id"]))
    if mode == "variant":
        message.variants = message.variants | {str(payload["lang"]): content}
    else:
        texts.apply(message, content)
    return message


@on_input("repeat_msg")
async def on_message(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    content = texts.from_message(message)
    if payload["mode"] == "new":
        broadcast = await manage.create(ctx.uow, content)
        saved = (await ctx.uow.repeat.messages(broadcast.id))[0]
    else:
        broadcast = await broadcast_of(ctx, int(payload["item_id"]))
        saved = await _store(ctx, broadcast, content, payload)
    await _finish(message, ctx, await message_panel(ctx, broadcast, saved))


@on_input("repeat_links")
async def on_links(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    broadcast = await broadcast_of(ctx, int(payload["item_id"]))
    saved = await message_of(ctx, broadcast, str(payload["message_id"]))
    raw = (message.text or "").strip()
    try:
        rows = [] if raw in {"-", "—"} else parse_link_buttons(raw)
    except ValueError as error:
        raise Notice(f"Не понял строку «{error}». Формат: Текст | https://ссылка") from error
    saved.buttons = [{"text": r[0].text, "url": r[0].url} for r in rows]
    await _finish(message, ctx, await message_panel(ctx, broadcast, saved))


@on_input("repeat_interval")
async def on_interval(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    broadcast = await broadcast_of(ctx, int(payload["item_id"]))
    broadcast.interval_minutes = parse_delay(message.text or "")
    broadcast.mode = "interval"
    await replan(ctx, broadcast)
    await _finish(message, ctx, await when_panel(ctx, broadcast))


@on_input("repeat_time")
async def on_time(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    broadcast = await broadcast_of(ctx, int(payload["item_id"]))
    broadcast.at_time = schedule.parse_time(message.text or "")
    await replan(ctx, broadcast)
    await _finish(message, ctx, await when_panel(ctx, broadcast))


@on_input("repeat_ltime")
async def on_lang_time(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    broadcast = await broadcast_of(ctx, int(payload["item_id"]))
    lang, raw = str(payload["lang"]), (message.text or "").strip()
    times = {code: at for code, at in broadcast.lang_times.items() if code != lang}
    if raw not in {"-", "—"}:
        times[lang] = schedule.parse_time(raw)
    broadcast.lang_times = times  # a new dict: a changed one would not be saved
    await replan(ctx, broadcast)
    await _finish(message, ctx, await langs_panel(ctx, broadcast))


@on_input("repeat_until")
async def on_until(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    broadcast = await broadcast_of(ctx, int(payload["item_id"]))
    broadcast.until_date = schedule.parse_until(message.text or "", ctx.now().date())
    await _finish(message, ctx, await extras_panel(ctx, broadcast))


@on_input("repeat_title")
async def on_title(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    broadcast = await broadcast_of(ctx, int(payload["item_id"]))
    broadcast.title = manage.validate_title(message.text or "")
    await _finish(message, ctx, await extras_panel(ctx, broadcast))
