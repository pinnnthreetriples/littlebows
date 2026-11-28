"""Sending the admin's one-off broadcast: the Discord people's copies are built from content (the
admin's chat message cannot be copied to Discord) and sent through the messenger."""

from collections.abc import Callable
from contextlib import suppress
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import InlineKeyboardMarkup, Message

from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import put_screen
from shop_bot.keyboards.builder import cb
from shop_bot.repos.uow import Uow
from shop_bot.services import link_buttons
from shop_bot.services.broadcast import Report, merge, message_for, send_all, send_screens
from shop_bot.services.entities import dump_entities
from shop_bot.services.identity import is_discord
from shop_bot.services.render import Rendered
from shop_bot.services.repeat.content import screen as discord_screen

Content = dict[str, Any]


def content_of(message: Message) -> Content:
    """What Discord people get of the admin's message: its text, or its photo with a caption."""
    photo = message.photo[-1].file_id if message.photo else None
    return {
        "kind": "photo" if photo else "text",
        "file_id": photo,
        "text": message.text or message.caption or "",
        "entities": dump_entities(message.entities or message.caption_entities),
    }


def base_content(draft: dict[str, Any]) -> Content:
    return draft.get("content") or {
        "kind": "text",
        "file_id": None,
        "text": draft.get("text", ""),
        "entities": draft.get("entities", []),
    }


def with_variant(draft: dict[str, Any], lang: str, content: Content) -> None:
    draft["variant_content"] = {**draft["variant_content"], lang: content}


def translated(draft: dict[str, Any], text: str, entities: list[dict]) -> Content:
    """The draft's own content with the translated text."""
    return base_content(draft) | {"text": text, "entities": entities}


def screens(
    draft: dict[str, Any], people: list[tuple[int, str | None]], webapp_url: str
) -> list[tuple[int, Rendered | None]]:
    """The message of each Discord person in their language (None: nothing Discord can show)."""
    base, contents = base_content(draft), draft["variant_content"]
    buttons = draft.get("buttons", [])
    return [
        (
            user_id,
            discord_screen(
                message_for(lang, base, contents), link_buttons.rows(buttons, webapp_url, lang)
            ),
        )
        for user_id, lang in people
        if is_discord(user_id)
    ]


async def deliver(bot: Bot, report: Report, found: list[tuple[int, Rendered | None]]) -> Report:
    """`report` plus the result of sending `found`; a message with nothing to show is a failure."""
    ready = [(user_id, screen) for user_id, screen in found if screen is not None]
    sent = await send_screens(bot, ready)
    return merge(merge(report, sent), Report(failed=len(found) - len(ready)))


async def forget(bot: Bot, draft: dict[str, Any]) -> None:
    """The draft is the admin's own messages: they go once the broadcast is sent or cancelled."""
    for message_id in [draft["message_id"], *draft["variants"].values()]:
        with suppress(TelegramAPIError):
            await bot.delete_message(draft["chat_id"], message_id)


async def run(
    ctx: Ctx,
    draft: dict[str, Any],
    targets: list[tuple[int, int]],
    markup: Callable[[int], InlineKeyboardMarkup | None],
    found: list[tuple[int, Rendered | None]],
) -> None:
    report = await send_all(ctx.bot, targets, draft["chat_id"], markup)
    report = await deliver(ctx.bot, report, found)
    if ctx.maker is not None:
        async with ctx.maker() as session:
            uow = Uow(session)
            await uow.users.mark_blocked(report.blocked)
            await uow.commit()
    await put_screen(
        ctx.bot, ctx.user_id, panel(report.text(), [[cb("⬅️ К рассылке", adm("broadcast"))]])
    )
    await forget(ctx.bot, draft)
