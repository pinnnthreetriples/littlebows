from __future__ import annotations

import asyncio
import contextlib
import logging
from dataclasses import dataclass
from typing import Any

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.services.copier.access import AccessError, Writer, preflight
from shop_bot.services.copier.clients import POOL, TelethonPool
from shop_bot.services.copier.config import CopierConfig
from shop_bot.services.copier.engine import ChannelCopier
from shop_bot.services.copier.filter import DeletionFilter
from shop_bot.services.copier.peer import parse_peer
from shop_bot.services.live_screen import notify

logger = logging.getLogger(__name__)


@dataclass
class JobParams:
    """Everything a job needs, read back from copier_tasks so a restart can pick it up."""

    task_id: int
    user_id: int
    source: str
    target: str
    limit: int | None
    media: str
    preset: str
    clear_mode: str
    filter_data: dict[str, Any] | None
    last_source_id: int | None
    delete_before_id: int | None
    copied: int
    failed: int
    skipped: int
    emoji_stripped: int

    @classmethod
    def from_row(cls, task: Any) -> JobParams:
        return cls(
            task_id=task.id,
            user_id=task.user_id,
            source=task.source,
            target=task.target,
            limit=task.limit_count,
            media=task.media_filter,
            preset=task.preset,
            clear_mode=task.clear_mode,
            filter_data=task.filter_data,
            last_source_id=task.last_source_id,
            delete_before_id=task.delete_before_id,
            copied=task.copied_count,
            failed=task.failed_count,
            skipped=task.skipped_count,
            emoji_stripped=task.emoji_stripped,
        )


async def finish_job(
    sessionmaker: Any,
    task_id: int,
    status: str,
    result: dict[str, Any] | None = None,
    error: str | None = None,
) -> None:
    from shop_bot.repos.copier import CopierRepo

    async with sessionmaker() as session:
        repo = CopierRepo(session)
        await repo.finish(
            task_id,
            status=status,
            copied_count=result.get("copied") if result else None,
            failed_count=result.get("failed") if result else None,
            skipped_count=result.get("skipped") if result else None,
            emoji_stripped=result.get("emoji_stripped") if result else None,
            error_message=error,
        )
        await session.commit()


async def send_job_report(
    bot: Bot,
    user_id: int,
    source: str,
    target: str,
    result: dict[str, Any],
    clear_mode: str = "none",
    deletion_filter: DeletionFilter | None = None,
    writer_label: str | None = None,
) -> None:
    cleared_line = ""
    cleared_cnt = result.get("cleared", 0)
    if cleared_cnt > 0 or clear_mode in ("all", "selective"):
        if clear_mode == "selective":
            cleared_line = f"• Очищено старых постов (выборочно): <b>{cleared_cnt}</b>\n"
        else:
            cleared_line = f"• Очищено старых постов: <b>{cleared_cnt}</b>\n"
    stripped = result.get("emoji_stripped", 0)
    stripped_line = f"\n• Постов без премиум-эмодзи: <b>{stripped}</b>" if stripped > 0 else ""
    writer_line = f"• Опубликовал: <b>{writer_label}</b>\n" if writer_label else ""
    msg_text = (
        "🎉 <b>Копирование канала завершено!</b>\n\n"
        f"• Источник: <code>{source}</code>\n"
        f"• Назначение: <code>{target}</code>\n"
        f"{writer_line}"
        f"{cleared_line}"
        f"• Скопировано постов: <b>{result['copied']}</b>\n"
        f"• Ошибок: <b>{result['failed']}</b>\n"
        f"• Пропущено (без медиа/шум): <b>{result['skipped']}</b>"
        f"{stripped_line}"
    )
    if clear_mode == "selective" and deletion_filter is not None:
        msg_text += f"\n\n{deletion_filter.format_summary()}"
    try:
        await notify(bot, user_id, msg_text, parse_mode="HTML")
    except Exception as exc:
        logger.error("Failed to notify user %d about completion: %s", user_id, exc)


async def _notify(bot: Bot, user_id: int, text: str) -> None:
    with contextlib.suppress(Exception):
        await notify(bot, user_id, text, parse_mode="HTML")


def _progress_updater(sessionmaker: Any, params: JobParams) -> Any:
    async def updater(copied: int, failed: int, skipped: int, last_source_id: int) -> None:
        from shop_bot.repos.copier import CopierRepo

        async with sessionmaker() as session:
            await CopierRepo(session).update_progress(
                params.task_id,
                params.copied + copied,
                params.failed + failed,
                params.skipped + skipped,
                last_source_id=last_source_id,
            )
            await session.commit()

    return updater


def _boundary_saver(sessionmaker: Any, task_id: int) -> Any:
    async def saver(delete_before_id: int) -> None:
        from shop_bot.repos.copier import CopierRepo

        async with sessionmaker() as session:
            await CopierRepo(session).set_boundary(task_id, delete_before_id)
            await session.commit()

    return saver


def _merge(params: JobParams, result: dict[str, Any]) -> dict[str, Any]:
    """The engine counts only this run; a resumed job adds what earlier runs already did."""
    merged = dict(result)
    merged["copied"] = params.copied + result.get("copied", 0)
    merged["failed"] = params.failed + result.get("failed", 0)
    merged["skipped"] = params.skipped + result.get("skipped", 0)
    merged["emoji_stripped"] = params.emoji_stripped + result.get("emoji_stripped", 0)
    merged.setdefault("cleared", 0)
    return merged


async def _copy(
    params: JobParams,
    writer: Writer,
    config: Settings,
    sessionmaker: Any,
    cancel_event: asyncio.Event,
    pool: TelethonPool,
) -> dict[str, Any]:
    """The engine run itself, continuing after the last copied post when there is one."""
    remaining = params.limit
    if params.limit is not None:
        remaining = params.limit - (params.copied + params.failed + params.skipped)
        if remaining <= 0:
            return {"copied": 0, "failed": 0, "skipped": 0, "cleared": 0}
    cfg = CopierConfig(
        source=parse_peer(params.source),
        target=writer.target,
        media=params.media,
        limit=remaining,
        preset=params.preset,
        clear_target=params.clear_mode in ("all", "selective"),
        clear_mode=params.clear_mode,
        deletion_filter=DeletionFilter.from_dict(params.filter_data)
        if params.filter_data
        else None,
        resume_after_id=params.last_source_id,
        delete_before_id=params.delete_before_id,
    )
    copier = ChannelCopier(
        reader_client=await pool.reader(config),
        writer_client=writer.client,
        cfg=cfg,
        cancel_event=cancel_event,
        progress_cb=_progress_updater(sessionmaker, params),
        boundary_cb=_boundary_saver(sessionmaker, params.task_id),
    )
    return await copier.run()


async def _load_params(sessionmaker: Any, task_id: int) -> JobParams | None:
    from shop_bot.repos.copier import CopierRepo

    async with sessionmaker() as session:
        task = await CopierRepo(session).get(task_id)
        if task is None or task.status not in ("pending", "running"):
            return None  # stopped while it waited in the queue
        return JobParams.from_row(task)


async def _start(
    params: JobParams, writer: Writer, sessionmaker: Any, bot: Bot, resumed: bool
) -> None:
    from shop_bot.repos.copier import CopierRepo

    async with sessionmaker() as session:
        await CopierRepo(session).mark_started(params.task_id, writer.kind)
        await session.commit()
    if resumed:
        where = f"с поста №{params.last_source_id}" if params.last_source_id else "с начала"
        await _notify(
            bot,
            params.user_id,
            f"▶️ Бот перезапускался. Копирование <code>{params.source}</code> ➔ "
            f"<code>{params.target}</code> возобновлено ({where}).",
        )


async def run_task(
    task_id: int,
    config: Settings,
    sessionmaker: Any,
    bot: Bot,
    cancel_event: asyncio.Event,
    pool: TelethonPool = POOL,
    resumed: bool = False,
) -> None:
    """Run one stored task from its saved parameters (and resume point) to the end."""
    params = await _load_params(sessionmaker, task_id)
    if params is None:
        return
    logger.info(
        "Starting copier job #%d (%s, mode=%s): %s -> %s",
        task_id,
        params.preset,
        params.clear_mode,
        params.source,
        params.target,
    )
    try:
        # The channel may have changed hands or lost rights since the task was queued.
        writer = await preflight(
            bot, config, params.user_id, params.target, params.clear_mode != "none", pool
        )
        await _start(params, writer, sessionmaker, bot, resumed)
        if cancel_event.is_set():
            raise asyncio.CancelledError
        result = _merge(
            params, await _copy(params, writer, config, sessionmaker, cancel_event, pool)
        )
        await finish_job(sessionmaker, task_id, "completed", result)
        await send_job_report(
            bot,
            params.user_id,
            params.source,
            params.target,
            result,
            clear_mode=params.clear_mode,
            deletion_filter=DeletionFilter.from_dict(params.filter_data)
            if params.filter_data
            else None,
            writer_label=writer.label,
        )
    except asyncio.CancelledError:
        if not cancel_event.is_set():
            raise  # shutting down: the task stays 'running' and resumes after the restart
        logger.info("Copier job #%d was cancelled", task_id)
        await finish_job(sessionmaker, task_id, "cancelled", error="Отменено пользователем")
        await _notify(
            bot,
            params.user_id,
            f"⏹ Копирование канала ({params.source} ➔ {params.target}) остановлено.",
        )
    except AccessError as exc:
        await finish_job(sessionmaker, task_id, "failed", error=str(exc))
        await _notify(bot, params.user_id, f"❌ <b>Копирование не запущено:</b>\n\n{exc}")
    except Exception as exc:
        logger.exception("Error in copier job #%d: %s", task_id, exc)
        await finish_job(sessionmaker, task_id, "failed", error=str(exc))
        await _notify(bot, params.user_id, f"❌ <b>Ошибка при копировании:</b>\n\n{exc}")
