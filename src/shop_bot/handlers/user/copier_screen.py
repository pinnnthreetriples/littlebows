"""The running task's status screen: the bar, posts done, time left and the place in the queue."""

from __future__ import annotations

import time
from collections.abc import Sequence
from typing import Any

from aiogram.types import MessageEntity
from aiogram.utils.formatting import Bold, Code, Text

from shop_bot.db.models.copier import CopierTask
from shop_bot.repos.uow import Uow
from shop_bot.services.copier.progress import (
    format_duration,
    progress_bar,
    task_eta,
    wait_estimate,
)
from shop_bot.services.copier.queue import QUEUE
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

KEY = "copier_status"
LIVE_TAG = "copier_status"  # Rendered.live of this screen: the updater edits it while it is shown
STATUS_LABELS = {
    "pending": "⏳ В очереди",
    "running": "🚀 Выполняется",
    "completed": "✅ Завершено",
    "failed": "❌ Ошибка",
    "cancelled": "⏹ Остановлено",
}
FRAMES = "🕐🕑🕒🕓🕔🕕🕖🕗🕘🕙🕚🕛"  # a clock hand that moves with every edit
FRAME_SECONDS = 5


def clock_frame() -> int:
    """The frame for a screen drawn on a button press, in step with the updater's edits."""
    return int(time.time() // FRAME_SECONDS)


def _wait(task: CopierTask, ahead: Sequence[CopierTask]) -> list[Any]:
    if task.status != "pending" or not QUEUE.position(task.id):
        return []
    wait = wait_estimate(ahead)
    return [] if wait is None else [f"\n• Ожидание ≈ {format_duration(wait)}"]


def _progress(task: CopierTask) -> list[Any]:
    if task.status != "running":
        return []
    if task.total_count is None:  # not counted yet, or the channel did not answer
        return ["\n• ", Bold("Скопировано постов:"), f" {task.copied_count}"]
    total = max(task.total_count, task.done_posts)
    left = task_eta(task)
    lines: list[Any] = [
        f"\n\n{progress_bar(task.done_posts, total)}",
        f"\nСкопировано {task.done_posts} из {total}",
    ]
    if left is not None:
        lines.append(f"\nОсталось ≈ {format_duration(left)}" if left else "\nЗавершаем…")
    return lines


def status_tail(
    task: CopierTask, ahead: Sequence[CopierTask] = (), frame: int = 0
) -> tuple[str, list[MessageEntity]]:
    """What goes under the screen's editable heading: the channels, the status, the progress."""
    status = STATUS_LABELS.get(task.status, task.status)
    if task.status == "pending" and (place := QUEUE.position(task.id)):
        status = f"⏳ В очереди, позиция {place}"
    status = f"{status} {FRAMES[frame % len(FRAMES)]}"
    # Rendered carries entities, not parse_mode, so the markup is built as nodes rather than HTML.
    lines: list[Any] = [
        "• ",
        Bold("Канал-источник:"),
        " ",
        Code(task.source),
        "\n",
        "• ",
        Bold("Целевой канал:"),
        " ",
        Code(task.target),
        "\n",
        "• ",
        Bold("Статус:"),
        f" {status}",
        *_wait(task, ahead),
        *(["\n• ", Bold("Лимит:"), f" {task.limit_count}"] if task.limit_count else []),
        *(["\n• ", Bold("Ошибок:"), f" {task.failed_count}"] if task.failed_count else []),
        *_progress(task),
    ]
    return Text(*lines).render()


async def active_screen(
    uow: Uow,
    task: CopierTask,
    ahead: Sequence[CopierTask] = (),
    frame: int = 0,
    admin: bool = False,
) -> Rendered:
    """The editable `copier_status` screen for `task`; its buttons get the task id (⏹)."""
    tail, entities = status_tail(task, ahead, frame)
    screen = await compose(uow, KEY, arg=task.id, tail=tail, tail_entities=entities, admin=admin)
    screen.live = LIVE_TAG
    return screen
