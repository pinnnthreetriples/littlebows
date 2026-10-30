import asyncio
from contextlib import suppress
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import Message

from shop_bot.handlers.admin.common import (
    SECTIONS,
    AdminInput,
    adm,
    finish_input,
    home,
    on_input,
    panel,
    section,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import put_screen, show
from shop_bot.keyboards.builder import cb, to_markup
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services.broadcast import parse_link_buttons, send_all
from shop_bot.services.errors import Notice
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.render import BtnSpec, Rendered, Rows

_tasks: set[asyncio.Task] = set()
LINKS_HINT = "Пришлите кнопки-ссылки, по одной в строке:\nТекст кнопки | https://ссылка"


async def _draft(ctx: Ctx) -> dict[str, Any]:
    draft = await ctx.get("broadcast")
    if not draft:
        raise Notice("Сначала пришлите сообщение для рассылки.")
    return dict(draft)


def _markup(draft: dict[str, Any]):
    rows = [[BtnSpec(text=b["text"], url=b["url"])] for b in draft.get("buttons", [])]
    return to_markup(rows)


async def _ask(ctx: Ctx, kind: str, prompt: str) -> Rendered:
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": kind})
    cancel = adm("broadcast", "draft") if kind == "broadcast_links" else home()
    return panel(prompt, [[cb("Отмена", cancel)]])


async def draft_panel(ctx: Ctx, draft: dict[str, Any]) -> Rendered:
    audience = await ctx.uow.users.audience()
    rows: Rows = [
        [cb("🔗 Кнопки-ссылки", adm("broadcast", "links"))],
        [cb(f"🚀 Отправить всем ({len(audience)})", adm("broadcast", "confirm"), "success")],
        [cb("Отмена", adm("broadcast", "cancel"))],
    ]
    screen = panel("Сообщение выше — так его увидят клиенты. Настройте и отправьте.", rows)
    screen.fresh = True  # the panel goes below the draft, which is the admin's own message
    return screen


async def _confirm(_ctx: Ctx, draft: dict[str, Any], _data: AdmCb) -> Rendered:
    sure = [
        [cb("Да, отправить", adm("broadcast", "send"), "success")],
        [cb("Нет", adm("broadcast", "draft"))],
    ]
    return panel("Точно отправить рассылку? Отменить её после запуска нельзя.", sure)


async def _send(ctx: Ctx, draft: dict[str, Any], _data: AdmCb) -> Rendered:
    await _launch(ctx, draft)
    return panel("Рассылка запущена. Пришлю отчёт, когда закончу.", [[cb("⬅️ Назад", home())]])


async def _cancel(ctx: Ctx, draft: dict[str, Any], data: AdmCb) -> Rendered:
    await ctx.put(broadcast=None)
    await _forget(ctx.bot, draft)
    return await SECTIONS["menu"](ctx, AdmCb(section="menu"))


DRAFT_ACTIONS = {"confirm": _confirm, "send": _send, "cancel": _cancel}
PROMPT_ACTIONS = {
    "list": ("broadcast_msg", "Пришлите сообщение для рассылки: текст, фото или видео с подписью."),
    "links": ("broadcast_links", LINKS_HINT),
}


@section("broadcast")
async def broadcast_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in PROMPT_ACTIONS:
        return await _ask(ctx, *PROMPT_ACTIONS[data.action])
    draft = await _draft(ctx)
    handler = DRAFT_ACTIONS.get(data.action)
    return await handler(ctx, draft, data) if handler else await draft_panel(ctx, draft)


async def _forget(bot: Bot, draft: dict[str, Any]) -> None:
    """The draft is the admin's own message: it goes once the broadcast is sent or cancelled."""
    with suppress(TelegramAPIError):
        await bot.delete_message(draft["chat_id"], draft["message_id"])


async def _launch(ctx: Ctx, draft: dict[str, Any]) -> None:
    user_ids = await ctx.uow.users.audience()
    await ctx.put(broadcast=None)
    task = asyncio.create_task(_run(ctx, draft, user_ids))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def _run(ctx: Ctx, draft: dict[str, Any], user_ids: list[int]) -> None:
    report = await send_all(
        ctx.bot, user_ids, draft["chat_id"], draft["message_id"], _markup(draft)
    )
    if ctx.maker is not None:
        async with ctx.maker() as session:
            uow = Uow(session)
            await uow.users.mark_blocked(report.blocked)
            await uow.commit()
    await put_screen(ctx.bot, ctx.user_id, panel(report.text(), [[cb("⬅️ Назад", home())]]))
    await _forget(ctx.bot, draft)


@on_input("broadcast_msg")
async def on_message(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    draft = {
        "chat_id": message.chat.id,
        "message_id": message.message_id,
        "buttons": [],
    }
    await finish_input(ctx)
    await ctx.put(broadcast=draft)
    await show(message, await draft_panel(ctx, draft), ctx.bot, keep_input=True)


@on_input("broadcast_links")
async def on_links(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    draft = await _draft(ctx)
    try:
        rows = parse_link_buttons(message.text or "")
    except ValueError as error:
        raise Notice(f"Не понял строку «{error}». Формат: Текст | https://ссылка") from error
    draft["buttons"] = [{"text": r[0].text, "url": r[0].url} for r in rows]
    await finish_input(ctx)
    await ctx.put(broadcast=draft)
    preview = await ctx.bot.copy_message(
        ctx.user_id, draft["chat_id"], draft["message_id"], reply_markup=_markup(draft)
    )
    await show(message, await draft_panel(ctx, draft), ctx.bot)
    # A companion of the panel: the next screen, or the next preview, removes it.
    await SLOTS.add(ctx.user_id, preview.message_id)
