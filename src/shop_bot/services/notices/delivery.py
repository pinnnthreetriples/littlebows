"""The background part: sends the notifications that are due and keeps their timers running."""

import logging
import secrets
from datetime import datetime, timedelta

from aiogram import Bot
from aiogram.exceptions import (
    TelegramAPIError,
    TelegramForbiddenError,
    TelegramNetworkError,
    TelegramRetryAfter,
    TelegramServerError,
)

from shop_bot.config import Settings
from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.lifetime import utc_now
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.messages import edit_by_id, send
from shop_bot.services.messenger import MessengerError, Unreachable
from shop_bot.services.notices.view import render, state, ticking
from shop_bot.services.passing import is_passing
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
    # Ids, not rows: a rollback expires every loaded row.
    for notice_id in [notice.id for notice in await uow.notices.enabled()]:
        if budget <= 0:
            break
        try:
            notice = await uow.notices.get(notice_id)
            if notice is None:
                continue
            users = await uow.notices.due_users(notice, now, skip, budget)
            budget -= len(users)
            for user_id in users:
                await _deliver_due(uow, bot, config, notice_id, user_id)
        except TelegramRetryAfter as error:  # the rest are still due on a later tick
            logger.warning("Telegram asked to slow down notifications: %s", error)
            break
        except Exception:  # a broken rule stops neither the next ones nor the timers
            logger.exception("Notification %s failed", notice_id)
            await uow.rollback()
    await refresh_timers(uow, bot, utc_now())


async def _deliver_due(uow: Uow, bot: Bot, config: Settings, notice_id: int, user_id: int) -> None:
    """One user of a rule: a crash is logged and gives this user up, the others go on. Only
    Telegram's «wait» is raised: it is for everyone."""
    try:
        notice = await uow.notices.get(notice_id)  # read again only after a rollback
        if notice is not None:
            await deliver(uow, bot, config, notice, user_id)
    except TelegramRetryAfter:
        raise
    except Exception:
        logger.exception("Notification %s to %s failed", notice_id, user_id)
        await uow.rollback()
        await _give_up(uow, notice_id, user_id)


async def _give_up(uow: Uow, notice_id: int, user_id: int) -> None:
    """The message did not go out: its code is void, and the row stays (made now if the crash came
    before it), so the rule never tries this user again."""
    entry = await uow.notices.send_of(notice_id, user_id)
    if entry is None:
        entry = await uow.notices.add_send(notice_id, user_id)
    promo = await uow.notices.promo(entry.promo_id)
    entry.status = "failed"
    if promo is not None:
        promo.active = False
    await uow.commit()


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
    # answers. A message that does not arrive voids the code (`_failed`, `_give_up`).
    await uow.commit()
    try:
        message_id = (await send(bot, user_id, screen)).message_id
    except (TelegramAPIError, MessengerError) as error:
        if isinstance(error, TelegramRetryAfter) and not test:
            await _undo(uow, entry, promo)
            raise
        await _failed(uow, entry, promo, user_id, error)
        return False
    await _arrived(uow, entry, shown, message_id, test)
    return True


async def _arrived(uow: Uow, entry: NoticeSend, shown: str, message_id: int, test: bool) -> None:
    """Records a message that is out. Whatever breaks here, the user has the code: it keeps
    working, at worst its timer stands still."""
    notice_id, user_id = entry.notice_id, entry.user_id
    try:
        entry.message_id, entry.shown = message_id, shown
        entry.status = "done" if shown in FINAL or test else "live"
        entry.touched_at = entry.sent_at
        await uow.commit()
        if entry.status == "live":
            await SLOTS.pin(user_id, message_id)
    except Exception:
        logger.exception("Notification %s reached %s, not recorded", notice_id, user_id)
        await uow.rollback()


async def _undo(uow: Uow, entry: NoticeSend, promo: PromoCode | None) -> None:
    """Telegram asked to wait, so the message surely did not go out: nothing of it stays, and the
    rule finds the user again on a later tick."""
    await uow.delete(entry)
    if promo is not None:
        await uow.delete(promo)
    await uow.commit()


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
    rows = await uow.notices.live(LIVE_SCAN)  # held: `send` finds them loaded, asks nothing
    for send_id in [row.id for row in rows]:
        if edits >= EDITS_PER_TICK:
            break
        try:
            row = await uow.notices.send(send_id)
            if row is None or row.status != "live":
                continue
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
        except (TelegramNetworkError, TelegramServerError) as error:
            logger.info("Notification timers wait, Telegram cannot be reached: %s", error)
            await _to_the_back(uow, send_id, now)
            break  # the others would wait for it in vain too: the next tick
        except Exception:  # one broken timer never stops the others
            logger.exception("Notification timer %s failed", send_id)
            await uow.rollback()
            await _to_the_back(uow, send_id, now)
    await uow.commit()


async def _to_the_back(uow: Uow, send_id: int, now: datetime) -> None:
    """A timer that broke waits its turn behind the others: the oldest are looked at first."""
    row = await uow.notices.send(send_id)
    if row is not None:
        row.touched_at = now
        await uow.commit()


async def edit_notice(bot: Bot, row: NoticeSend, screen: Rendered) -> tuple[bool, float]:
    """(whether the message took the new text, seconds Telegram asked to wait before the next
    edit). A chat that refuses the edit (the user blocked the bot) counts as a gone message. A
    lost connection or a failure of Telegram's server is no refusal: it is raised."""
    try:
        return await edit_by_id(bot, row.user_id, row.message_id or 0, screen), 0.0
    except TelegramRetryAfter as error:
        return False, float(error.retry_after)
    except TelegramAPIError as error:
        if is_passing(error):
            raise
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
