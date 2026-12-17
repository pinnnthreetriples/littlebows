"""The background part: sends the notifications that are due and keeps their timers running."""

import logging
import secrets
from datetime import datetime, timedelta

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError, TelegramRetryAfter

from shop_bot.config import Settings
from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.identity import is_discord
from shop_bot.services.lifetime import utc_now
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.messages import edit_by_id, send
from shop_bot.services.messenger import MessengerError, Unreachable, send_screen
from shop_bot.services.notices.view import render, state, ticking
from shop_bot.services.promo import SCOPES
from shop_bot.services.render import Rendered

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
    skip = await admins.all_ids(uow, config)  # admins are not the audience
    for notice in await uow.notices.enabled():
        if budget <= 0:
            break
        users = await uow.notices.due_users(notice, now, skip, budget)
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
        percent=notice.promo_value,
        scopes=list(SCOPES),
        expires_at=ends,
        max_uses=1,
        per_user=1,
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
    never gets the same rule twice. A test send (to an admin) leaves no row and no timer.
    A rule with a code skips a user who got their personal discount since `due_users` picked them
    (services/personal_discount.py): nobody has two."""
    if not test and (notice.promo_value or 0) > 0 and await uow.discounts.of(user_id) is not None:
        return False
    row = None if test else await uow.notices.add_send(notice.id, user_id)
    await uow.commit()
    sent_at = utc_now()
    entry = row or NoticeSend(notice_id=notice.id, user_id=user_id)
    entry.sent_at = sent_at  # the timer's fast stretch counts from here
    promo = None
    if notice.promo_value > 0:
        ends = entry.expires_at = sent_at + timedelta(hours=notice.promo_hours)
        promo = await issue_promo(uow, config, notice, user_id, ends)
        entry.promo_id = promo.id
        if not test and await uow.discounts.of(user_id) is not None:
            # Given while this row was committed: the code's write holds the base, so one of the
            # two writers saw the other (grant checks the codes the same way). The code is void.
            promo.active, entry.status = False, "failed"
            await uow.commit()
            return False
    shown = state(notice, entry, promo, sent_at)
    screen = await render(uow, notice, promo, shown, user_id)
    # The code works before its message is read, and no SQLite lock is held while Telegram
    # answers. A message that does not arrive voids the code (`_failed`).
    await uow.commit()
    message_id: int | None = None
    try:
        if is_discord(user_id):
            await send_screen(bot, user_id, screen)  # a Discord message is not edited later
        else:
            message_id = (await send(bot, user_id, screen)).message_id
    except (TelegramAPIError, MessengerError) as error:
        await _failed(uow, entry, promo, user_id, error)
        return False
    entry.message_id, entry.shown = message_id, shown
    entry.status = "done" if shown in FINAL or test or message_id is None else "live"
    entry.touched_at = sent_at
    await uow.commit()
    if entry.status == "live" and message_id is not None:
        await SLOTS.pin(user_id, message_id)
    return True


async def _failed(
    uow: Uow,
    entry: NoticeSend,
    promo: PromoCode | None,
    user_id: int,
    error: TelegramAPIError | MessengerError,
) -> None:
    logger.info("Notification %s not delivered to %s: %s", entry.notice_id, user_id, error)
    entry.status = "failed"
    if promo is not None:
        promo.active = False
    if isinstance(error, TelegramForbiddenError | Unreachable):
        await uow.users.mark_blocked([user_id])
    await uow.commit()


async def refresh_timers(uow: Uow, bot: Bot, now: datetime) -> None:
    """The once-a-minute part: timers outside their every-second stretch (that is the ticker's),
    a used or expired code shown once. At most EDITS_PER_TICK edits, the oldest first."""
    edits = 0
    for row in await uow.notices.live(LIVE_SCAN):
        if edits >= EDITS_PER_TICK:
            break
        notice = await uow.notices.get(row.notice_id)
        if notice is None or row.message_id is None:
            row.status = "done"
            await uow.commit()  # not held while Telegram answers about the next one
            continue
        if ticking(notice, row, now):
            continue
        promo = await uow.notices.promo(row.promo_id)
        shown = state(notice, row, promo, now)
        if shown == row.shown:
            continue
        edits += 1
        edited, wait = await edit_notice(
            bot, row, await render(uow, notice, promo, shown, row.user_id)
        )
        if wait:
            break  # Telegram asked to slow down: the rest wait for the next tick
        await settle(row, shown, edited, now)
        await uow.commit()
    await uow.commit()


async def edit_notice(bot: Bot, row: NoticeSend, screen: Rendered) -> tuple[bool, float]:
    """(whether the message took the new text, seconds Telegram asked to wait before the next
    edit). A chat that refuses the edit (the user blocked the bot) counts as a gone message."""
    try:
        return await edit_by_id(bot, row.user_id, row.message_id or 0, screen), 0.0
    except TelegramRetryAfter as error:
        return False, float(error.retry_after)
    except TelegramAPIError as error:
        logger.info("Notification timer %s stopped: %s", row.id, error)
        return False, 0.0


async def settle(row: NoticeSend, shown: str, edited: bool, now: datetime) -> None:
    """Records what the message shows after an edit; a final state stops its updates. A failed
    edit means the message is gone (deleted by the user) or no longer fits the screen."""
    row.shown, row.touched_at = (shown if edited else "gone"), now
    if row.shown in FINAL or row.shown == "gone":
        row.status = "done"
        if row.message_id is not None:
            await SLOTS.pin(row.user_id, row.message_id, on=False)
