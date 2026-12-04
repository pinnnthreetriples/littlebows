from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.buttons import card
from shop_bot.handlers.admin.common import finish_input, on_input
from shop_bot.handlers.admin.screen_pending import screen_or_fail
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.services.actions import normalize_url, valid_url
from shop_bot.services.entities import custom_emoji_of
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import set_button_label
from shop_bot.services.limits import button_problem
from shop_bot.services.render import BLANK


async def _target(ctx: Ctx, payload: dict[str, Any]):
    screen = await screen_or_fail(ctx, int(payload["screen_id"]))
    button = await ctx.uow.screens.button(int(payload["button_id"]))
    if button is None or button.screen_id != screen.id:
        raise Notice("Кнопка не найдена.")
    return screen, button


async def _done(message: Message, ctx: Ctx, screen, button) -> None:
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await card(ctx, screen, button), ctx.bot)


@on_input("button_text")
async def on_button_text(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    screen, button = await _target(ctx, payload)
    text = (message.text or "").strip()
    if text in {"-", "—"}:
        text = BLANK
    problem = button_problem(text)
    if problem:
        raise Notice(problem)
    set_button_label(button, text)
    ctx.translate("button", button.id)
    await _done(message, ctx, screen, button)


@on_input("button_icon")
async def on_button_icon(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    screen, button = await _target(ctx, payload)
    emoji_id = custom_emoji_of(message)
    if emoji_id is None:
        raise Notice("Это не премиум-эмодзи. Пришлите эмодзи из набора Telegram Premium.")
    button.icon_emoji_id = emoji_id
    await _done(message, ctx, screen, button)


@on_input("button_url")
async def on_button_url(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    screen, button = await _target(ctx, payload)
    url = normalize_url(message.text or "")
    if not valid_url(url):
        raise Notice("Пришлите ссылку https://…, t.me/… или @username бота/канала, без пробелов.")
    button.action = f"url:{url}"
    await _done(message, ctx, screen, button)
