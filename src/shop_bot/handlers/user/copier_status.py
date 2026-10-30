"""The copier's start screen: the running task's status, or recent tasks and a reminder."""

from __future__ import annotations

from typing import Any

from aiogram.utils.formatting import Bold, Code, Text

from shop_bot.db.models.copier import CopierTask
from shop_bot.handlers.context import Ctx, view
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.services.copier import POOL, QUEUE
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose

STATUS_LABELS = {
    "pending": "⏳ В очереди",
    "running": "🚀 Выполняется",
    "completed": "✅ Завершено",
    "failed": "❌ Ошибка",
    "cancelled": "⏹ Остановлено",
}


@view("channel_copier")
async def channel_copier_view(ctx: Ctx) -> Rendered:
    active_task = await ctx.uow.copier.active_for_user(ctx.user_id)
    if active_task is not None:
        return _active_screen(active_task)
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


def _active_screen(active_task: CopierTask) -> Rendered:
    status = STATUS_LABELS.get(active_task.status, active_task.status)
    place = QUEUE.position(active_task.id)
    if active_task.status == "pending" and place:
        status = f"⏳ В очереди, позиция {place}"
    # Rendered carries entities, not parse_mode, so the markup is built as nodes rather than HTML.
    lines: list[Any] = [
        "📋 ",
        Bold("Копирование канала в процессе"),
        "\n\n",
        "• ",
        Bold("Канал-источник:"),
        " ",
        Code(active_task.source),
        "\n",
        "• ",
        Bold("Целевой канал:"),
        " ",
        Code(active_task.target),
        "\n",
        "• ",
        Bold("Статус:"),
        f" {status}\n",
        "• ",
        Bold("Скопировано постов:"),
        f" {active_task.copied_count}",
        *(
            ["\n• ", Bold("Лимит:"), f" {active_task.limit_count}"]
            if active_task.limit_count
            else []
        ),
        *(
            ["\n• ", Bold("Ошибок:"), f" {active_task.failed_count}"]
            if active_task.failed_count
            else []
        ),
    ]
    rows: Rows = [
        [
            cb("🔄 Обновить статус", SysCb(name="channel_copier").pack(), "primary"),
            cb("⏹ Остановить", SysCb(name="copier_stop", arg=active_task.id).pack(), "danger"),
        ],
        [cb("⬅️ Назад в Скрипты", NavCb(key="custom1").pack())],
    ]
    text, entities = Text(*lines).render()
    return Rendered(text=text, entities=entities, rows=rows)
