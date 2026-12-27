"""Race-free deletion of a regular main-channel archive video from the preview editor.

Three-phase flow so no SQLite writer lock is held during the MTProto network call:
1. Reserve: under SQLite's writer lock, verify role, main-channel post(s), starter protection, and
   that no live chest/sale/deck/delivery references the video; set `VideoLink.active = False`.
2. Delete from Telegram via `ChannelDeleter` (MTProto). On ANY failure or cancellation, restore
   `VideoLink.active = True` in a fresh transaction so the video is never left stuck inactive.
3. Finalize: drop the `VideoPeek` row and schedule `.webp` / `peek_cache` file cleanup on commit,
   write `admin_journal`, and return updated preview counts.

`VideoLink` rows are never hard-deleted so past buyers' `video_issues` history stays intact.
"""

import asyncio
import json
import logging
import time
from collections import deque
from collections.abc import Coroutine
from typing import Any

from aiogram import Bot
from sqlalchemy import update
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_busy import (
    BusyReason,
    ChannelPost,
    busy_state,
    has_other_role_alias,
    main_channel_posts,
)
from shop_bot.repos.video_channel_sources import read_channels
from shop_bot.repos.video_removal import VideoRemovalBlocked, protect_starter_items
from shop_bot.repos.video_roles import REGULAR, role_of
from shop_bot.services import admin_journal, admins
from shop_bot.services.channel_deleter import BAD_SESSION, NOT_CONFIGURED, ChannelDeleter
from shop_bot.services.channel_deleter_types import ACCOUNT_KEY, load_account_dict
from shop_bot.services.errors import Notice
from shop_bot.services.games.peek import file_of
from shop_bot.services.peek_jobs import PeekJobs
from shop_bot.services.peek_studio import GONE

logger = logging.getLogger(__name__)
ACTION = "video_delete"
MASS_DELETE_LIMIT = 10
MASS_DELETE_WINDOW = 300.0
_delete_times: dict[int, deque[float]] = {}
_last_alert: dict[int, float] = {}
CUTTING = "Превью этого видео сейчас нарезается: подожди пару секунд и повтори."
NOT_REGULAR = "Удалять можно только видео из основного канала."
NO_MAIN_CHANNEL = "Основной канал видео не настроен."
NOT_MAIN_POST = "Это видео не относится к основному каналу."
SHARED_CHANNEL = "Копия этого видео есть в другом канале — удаление заблокировано."
IN_STARTER = "Это видео стоит в подборке новичков — сначала убери его оттуда."


def _busy_message(busy: BusyReason) -> str:
    if busy.open_chests:
        return "Видео сейчас лежит в открытых сундуках игрока. Попробуй позже."
    if busy.open_sales:
        return "Видео сейчас предлагается в сундуках со скидкой. Попробуй позже."
    if busy.open_decks:
        return "Видео сейчас ждёт выбора игрока в колоде. Попробуй позже."
    return "Видео сейчас в очереди доставки покупателю. Дождись отправки и попробуй снова."


async def _posts_for_main(uow: Uow, link: VideoLink) -> tuple[list[ChannelPost], str]:
    """Returns `(posts, error)` where empty `error` means the video can be deleted."""
    if not link.active:
        return [], GONE
    if role_of(link) != REGULAR:
        return [], NOT_REGULAR
    main_ch, starter_ch, premium_ch = await read_channels(uow.session)
    if not main_ch:
        return [], NO_MAIN_CHANNEL
    posts = await main_channel_posts(uow.session, link, main_ch)
    if not posts:
        return [], NOT_MAIN_POST
    if await has_other_role_alias(
        uow.session, link.id, starter_ch, premium_ch, link_url=link.url, main_channel=main_ch
    ):
        return [], SHARED_CHANNEL
    return posts, ""


async def can_delete(uow: Uow, link: VideoLink, *, configured: bool = True) -> bool:
    """True when `link` is an active regular video tied solely to the configured main channel."""
    if not configured:
        return False
    _, error = await _posts_for_main(uow, link)
    return not error


async def _run_shielded[T](coro: Coroutine[Any, Any, T]) -> T:
    """Runs `coro` to completion even if the caller's task is cancelled repeatedly."""
    task = asyncio.create_task(coro)
    cancelled: asyncio.CancelledError | None = None
    while not task.done():
        try:
            await asyncio.shield(task)
        except asyncio.CancelledError as err:
            cancelled = err
    result = task.result()
    if cancelled is not None:
        raise cancelled
    return result


async def _reserve(uow: Uow, jobs: PeekJobs, link_id: int) -> list[ChannelPost]:
    await uow.session.execute(update(User).where(User.id == 0).values(id=User.id))
    link = await uow.session.get(VideoLink, link_id, populate_existing=True)
    if link is None or not link.active:
        raise Notice(GONE)
    posts, error = await _posts_for_main(uow, link)
    if error:
        raise Notice(error)
    try:
        await protect_starter_items(uow.session, {link.id})
    except VideoRemovalBlocked as err:
        raise Notice(IN_STARTER) from err
    busy = await busy_state(uow.session, link.id)
    if busy.any:
        raise Notice(_busy_message(busy))
    if jobs.cutting(link.id):
        raise Notice(CUTTING)
    link.active = False
    await uow.commit()
    return posts


async def _restore(maker: async_sessionmaker, link_id: int) -> None:
    try:
        async with maker() as session:
            await session.execute(
                update(VideoLink).where(VideoLink.id == link_id).values(active=True)
            )
            await session.commit()
    except Exception:
        logger.exception(
            "Failed to restore VideoLink %s after unsuccessful channel delete", link_id
        )


async def _finalize(
    maker: async_sessionmaker,
    config: Settings,
    jobs: PeekJobs,
    admin_id: int,
    link_id: int,
) -> dict[str, int]:
    for attempt in range(3):
        try:
            async with maker() as session:
                uow = Uow(session)
                row = await uow.peeks.get(link_id)
                if row is not None:
                    old_token = row.token
                    await uow.peeks.drop(row)
                    if old_token:
                        uow.after_commit(
                            lambda tok=old_token: file_of(config.peeks_dir, tok).unlink(
                                missing_ok=True
                            )
                        )
                admin_journal.note(
                    uow, admin_id, ACTION, f"Видео №{link_id}", after="удалено из канала и архива"
                )
                await uow.commit()
                jobs.forget_cut(link_id)
                jobs.drop_cached(link_id)
                return await uow.peeks.editor_counts()
        except OperationalError:
            if attempt == 2:
                logger.exception(
                    "Failed to finalize deletion of VideoLink %s after channel delete", link_id
                )
                raise
            await asyncio.sleep(0.1)
    raise AssertionError("unreachable")  # pragma: no cover


async def _record_bad_session(maker: async_sessionmaker) -> None:
    """Persists `BAD_SESSION` error on the stored DB deleter account without breaking errors."""
    try:
        async with maker() as session:
            repo = SettingsRepo(session)
            stored = load_account_dict(await repo.get(ACCOUNT_KEY))
            if stored is None:
                return
            stored["last_error"] = BAD_SESSION
            stored["channel_status"] = {"ok": False, "code": "bad_session", "message": BAD_SESSION}
            await repo.set(ACCOUNT_KEY, json.dumps(stored, ensure_ascii=False))
            await session.commit()
    except Exception as err:
        logger.warning("Failed to persist deleter bad_session status: %s", type(err).__name__)


async def _maybe_alert_mass_delete(bot: Bot | None, config: Settings, admin_id: int) -> None:
    """Notifies the main admin if another admin deletes >10 videos in 5 minutes (5m cooldown)."""
    if admins.is_main(config, admin_id):
        return
    now = time.monotonic()
    history = _delete_times.setdefault(admin_id, deque())
    while history and now - history[0] >= MASS_DELETE_WINDOW:
        history.popleft()
    history.append(now)
    if len(history) <= MASS_DELETE_LIMIT:
        return
    if now - _last_alert.get(admin_id, -MASS_DELETE_WINDOW) < MASS_DELETE_WINDOW:
        return
    _last_alert[admin_id] = now
    if bot is None or config.main_admin_id is None:
        return
    try:
        await bot.send_message(
            config.main_admin_id,
            f"⚠️ Админ {admin_id} удалил {len(history)} видео из канала за 5 минут.",
        )
    except Exception as err:
        logger.warning("Failed to send mass-delete alert: %s", type(err).__name__)


async def delete_video(
    uow: Uow,
    maker: async_sessionmaker,
    config: Settings,
    jobs: PeekJobs,
    deleter: ChannelDeleter,
    admin_id: int,
    link_id: int,
    *,
    bot: Bot | None = None,
) -> dict[str, int]:
    """Deletes `link_id` from the main channel, deactivates it, cleans peeks, and returns counts."""
    if not deleter.configured:
        raise Notice(NOT_CONFIGURED)
    jobs.begin_delete(link_id)
    try:
        posts = await _reserve(uow, jobs, link_id)
        gen = deleter.generation
        try:
            await jobs.stop_prepare(link_id)
            await deleter.delete_posts(posts)
        except BaseException as err:
            await _run_shielded(_restore(maker, link_id))
            if (
                isinstance(err, Notice)
                and str(err) == BAD_SESSION
                and deleter.source == "db"
                and deleter.generation == gen
            ):
                await _run_shielded(_record_bad_session(maker))
            raise
        counts = await _run_shielded(_finalize(maker, config, jobs, admin_id, link_id))
        await _maybe_alert_mass_delete(bot, config, admin_id)
        return counts
    finally:
        jobs.end_delete(link_id)
