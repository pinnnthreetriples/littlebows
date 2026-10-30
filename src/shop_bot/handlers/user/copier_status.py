"""The copier's start screen: the running task's status, or recent tasks and a reminder."""

from __future__ import annotations

from typing import Any

from aiogram.utils.formatting import Bold, Text

from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.user.copier_live import UPDATER
from shop_bot.handlers.user.copier_screen import STATUS_LABELS, active_screen, clock_frame
from shop_bot.services.copier import POOL, QUEUE
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose


@view("channel_copier")
async def channel_copier_view(ctx: Ctx) -> Rendered:
    active_task = await ctx.uow.copier.active_for_user(ctx.user_id)
    if active_task is not None:
        ahead = await ctx.uow.copier.get_many(QUEUE.ahead(active_task.id))
        screen = await active_screen(
            ctx.uow, active_task, ahead, clock_frame(), admin=ctx.edit_mode
        )
        if ctx.maker is not None and not ctx.edit_mode:
            UPDATER.ensure(ctx.bot, ctx.user_id, ctx.maker)
        return screen
    recent = await ctx.uow.copier.recent_for_user(ctx.user_id, limit=3)
    account = POOL.known_account(ctx.config)
    who = f"@{account}" if account else "аккаунт-копировщик"
    parts: list[Any] = [
        f"👤 Для сохранения премиум-эмодзи добавьте в канал администратором и {who} "
        "(права на публикацию и удаление сообщений), помимо бота."
    ]
    if recent:
        parts += ["\n\n🕒 ", Bold("Последние задачи:")]
        parts += [
            f"\n• {t.source} ➔ {t.target}: {STATUS_LABELS.get(t.status, t.status)} (скопировано: {t.copied_count})"
            for t in recent
        ]
    tail, tail_entities = Text(*parts).render()
    return await compose(
        ctx.uow, "channel_copier", tail=tail, tail_entities=tail_entities, admin=ctx.edit_mode
    )
