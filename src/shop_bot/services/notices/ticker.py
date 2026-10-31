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

logger = logging.getLogger(__name__)
PER_SECOND = 15  # edits a second at most: half of what Telegram lets a bot send
MAX_FAST_MINUTES = 60
SCAN = 200


async def _due(uow: Uow, now: datetime) -> list[tuple[NoticeSend, str, AutoNotice]]:
    """Ticking timers whose text changed, the longest untouched first, at most PER_SECOND."""
    notices: dict[int, AutoNotice | None] = {}
    due = []
    reach = timedelta(minutes=MAX_FAST_MINUTES + 1)
    for row in await uow.notices.near_edges(now, reach, SCAN):
        if row.notice_id not in notices:
            notices[row.notice_id] = await uow.notices.get(row.notice_id)
        notice = notices[row.notice_id]
        if notice is None or row.message_id is None or not ticking(notice, row, now):
            continue
        shown = state(notice, row, await uow.notices.promo(row.promo_id), now)
        if shown != row.shown:
            due.append((row, shown, notice))
        if len(due) >= PER_SECOND:
            break
    return due


async def tick_second(uow: Uow, bot: Bot, now: datetime) -> float:
    """One second's edits, sent together. Returns how long Telegram asked to wait, if it did."""
    due = await _due(uow, now)
    screens = [
        await render(uow, notice, await uow.notices.promo(row.promo_id), shown, row.user_id)
        for row, shown, notice in due
    ]
    results = await asyncio.gather(
        *(edit_notice(bot, row, s) for (row, _, _), s in zip(due, screens, strict=True))
    )
    pause = 0.0
    for (row, shown, _), (edited, wait) in zip(due, results, strict=True):
        if wait:
            pause = max(pause, wait)  # not edited: tried again after the pause
            continue
        await settle(row, shown, edited, now)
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
