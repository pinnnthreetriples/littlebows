"""The background part: sends the notifications that are due and keeps their timers running."""

import logging
import secrets
from datetime import datetime, timedelta

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError

from shop_bot.config import Settings
from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.messages import edit_by_id, send
from shop_bot.services.notices.rules import local
from shop_bot.services.notices.view import render, state

logger = logging.getLogger(__name__)
SENDS_PER_TICK = 20  # new notifications per 30-second tick, all rules together
EDITS_PER_TICK = 20  # timer updates per tick; with more timers each one moves less often
LIVE_SCAN = 500  # running timers looked at per tick; most have nothing new to show
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O and 1/I to mix up
CODE_LENGTH = 6
FINAL = {"used", "expired", "plain"}


async def run_notices(uow: Uow, bot: Bot, config: Settings) -> None:
    now = utc_now()
    budget = SENDS_PER_TICK
    for notice in await uow.notices.enabled():
        if budget <= 0:
            break
        users = await uow.notices.due_users(notice, now, config.admin_ids, budget)
        for user_id in users:
            await deliver(uow, bot, config, notice, user_id)
        budget -= len(users)
    await refresh_timers(uow, bot, utc_now())


async def _new_code(uow: Uow, prefix: str) -> str:
    while True:
        tail = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
        code = f"{prefix.strip().upper()}{tail}"[:32]
        if await uow.promos.by_code(code) is None:
            return code


async def issue_promo(
    uow: Uow, config: Settings, notice: AutoNotice, user_id: int, ends: datetime
) -> PromoCode:
    """A one-time code only `user_id` can enter, valid until `ends` (UTC)."""
    promo = PromoCode(
        code=await _new_code(uow, notice.promo_prefix),
        kind=notice.promo_kind,
        value=notice.promo_value,
        expires_at=local(ends, config.tz),
        max_uses=1,
        active=True,
        owner_id=user_id,
    )
    uow.add(promo)
    await uow.flush()
    return promo


async def deliver(
    uow: Uow, bot: Bot, config: Settings, notice: AutoNotice, user_id: int, test: bool = False
) -> bool:
    """Sends `notice` to `user_id`. The row is committed before the message goes out, so a user
    never gets the same rule twice. A test send (to an admin) leaves no row and no timer."""
    row = None if test else await uow.notices.add_send(notice.id, user_id)
    await uow.commit()
    sent_at = utc_now()
    entry = row or NoticeSend(notice_id=notice.id, user_id=user_id)
    promo = None
    if notice.promo_value > 0:
        ends = entry.expires_at = sent_at + timedelta(hours=notice.promo_hours)
        promo = await issue_promo(uow, config, notice, user_id, ends)
        entry.promo_id = promo.id
    shown = state(notice, entry, promo, sent_at)
    try:
        message = await send(bot, user_id, await render(uow, notice, promo, shown))
    except TelegramAPIError as error:
        await _failed(uow, entry, promo, user_id, error)
        return False
    entry.message_id, entry.shown = message.message_id, shown
    entry.status = "done" if shown in FINAL or test else "live"
    entry.touched_at = sent_at
    await uow.commit()
    if entry.status == "live":
        await SLOTS.pin(user_id, message.message_id)
    return True


async def _failed(
    uow: Uow, entry: NoticeSend, promo: PromoCode | None, user_id: int, error: TelegramAPIError
) -> None:
    logger.info("Notification %s not delivered to %s: %s", entry.notice_id, user_id, error)
    entry.status = "failed"
    if promo is not None:
        promo.active = False
    if isinstance(error, TelegramForbiddenError):
        await uow.users.mark_blocked([user_id])
    await uow.commit()


async def refresh_timers(uow: Uow, bot: Bot, now: datetime) -> None:
    """Edits the messages whose timer value changed; a used or expired code is shown as such
    once and the message stops updating. At most EDITS_PER_TICK edits, the oldest first."""
    edits = 0
    for row in await uow.notices.live(LIVE_SCAN):
        if edits >= EDITS_PER_TICK:
            break
        notice = await uow.notices.get(row.notice_id)
        promo = await uow.notices.promo(row.promo_id)
        if notice is None or row.message_id is None:
            row.status = "done"
            continue
        shown = state(notice, row, promo, now)
        if shown == row.shown:
            continue
        edits += 1
        screen = await render(uow, notice, promo, shown)
        if not await edit_by_id(bot, row.user_id, row.message_id, screen):
            shown = "gone"  # deleted by the user, or a photo was added to the screen since
        row.shown, row.touched_at = shown, now
        if shown in FINAL or shown == "gone":
            row.status = "done"
            await SLOTS.pin(row.user_id, row.message_id, on=False)
        await uow.commit()
    await uow.commit()
