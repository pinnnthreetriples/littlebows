"""The every-second part of notification timers.

Telegram has no countdown of its own: the bot edits the message. Every second for every timer
would run into Telegram's limits (about 30 requests a second for the whole bot) and slow the shop
down, so a timer ticks every second only for `fast_first` minutes after it arrives and
`fast_last` minutes before it burns; the once-a-minute job (delivery.refresh_timers) moves it in
between. With more ticking timers than PER_SECOND, each one skips some seconds."""

import asyncio
import logging
import time
from datetime import datetime, timedelta

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notices.delivery import edit_notice, settle
from shop_bot.services.notices.view import render, state, ticking
from shop_bot.services.render import Rendered

logger = logging.getLogger(__name__)
PER_SECOND = 15  # edits a second at most: half of what Telegram lets a bot send
MAX_FAST_MINUTES = 60
SCAN = 200
BROKEN_REST = timedelta(minutes=1)
_broken: dict[int, datetime] = {}  # timers the bot broke on, and when each is tried again
Due = tuple[NoticeSend, str, Rendered]


def _broke(send_id: int, now: datetime) -> None:
    """Inside an `except`: the timer rests, so it neither takes the others' turns nor fills the
    log. Only its first failure is logged, until it works again."""
    if send_id not in _broken:
        logger.exception("Notification timer %s failed", send_id)
    _broken[send_id] = now + BROKEN_REST


async def _due(uow: Uow, now: datetime) -> list[Due]:
    """Ticking timers whose text changed, with their new screens: the longest untouched first, at
    most PER_SECOND. Only reads, so one that breaks leaves nothing to roll back."""
    notices: dict[int, AutoNotice | None] = {}
    due: list[Due] = []
    reach = timedelta(minutes=MAX_FAST_MINUTES + 1)
    for row in await uow.notices.near_edges(now, reach, SCAN):
        if _broken.get(row.id, now) > now:
            continue
        try:
            if row.notice_id not in notices:
                notices[row.notice_id] = await uow.notices.get(row.notice_id)
            notice = notices[row.notice_id]
            if notice is None or row.message_id is None or not ticking(notice, row, now):
                continue
            promo = await uow.notices.promo(row.promo_id)
            shown = state(notice, row, promo, now)
            if shown != row.shown:
                due.append((row, shown, await render(uow, notice, promo, shown, row.user_id)))
        except Exception:  # one broken timer never stops the others
            _broke(row.id, now)
        if len(due) >= PER_SECOND:
            break
    return due


async def _edit(
    bot: Bot, row: NoticeSend, screen: Rendered, now: datetime
) -> tuple[bool, float] | None:
    """What `edit_notice` says; None when it broke."""
    try:
        return await edit_notice(bot, row, screen)
    except Exception:
        _broke(row.id, now)
        return None


async def tick_second(uow: Uow, bot: Bot, now: datetime) -> float:
    """One second's edits, sent together. Returns how long Telegram asked to wait, if it did."""
    due = await _due(uow, now)
    await uow.commit()  # no connection is held while Telegram answers
    results = await asyncio.gather(*(_edit(bot, row, screen, now) for row, _, screen in due))
    pause = 0.0
    for (row, shown, _), result in zip(due, results, strict=True):
        if result is None:
            continue
        edited, wait = result
        if wait:
            pause = max(pause, wait)  # not edited: tried again after the pause
            continue
        try:
            await settle(row, shown, edited, now)
            _broken.pop(row.id, None)
        except Exception:  # what it wrote in the row is still right: the edit is done
            _broke(row.id, now)
    await uow.commit()
    return pause


async def run_ticker(bot: Bot, maker: async_sessionmaker) -> None:
    while True:
        await asyncio.sleep(1 - time.time() % 1)  # on the turn of the second
        pause = 0.0
        try:
            async with maker() as session:
                pause = await tick_second(Uow(session), bot, utc_now())
        except Exception as error:
            logger.exception("Notification timers failed: %s", error)
        if pause:
            logger.warning("Telegram asked to slow down timers for %.0f s", pause)
            await asyncio.sleep(pause)
