"""A message to the admins that is said once in the life of an event (money came with no invoice, a
player asks for his stars) and must not be lost: it is saved before it is sent, and leaves the
table once at least one of them has it. What nobody has yet the job sends again (`send_left`).

Two halves, because the event and its message are saved together or not at all: `keep` adds the
message to the transaction that holds the event, `send` comes after that transaction's commit. An
event that is rolled back takes its message along. `tell` does both for one that left nothing to save.

The same message may come twice: the connection broke after it was delivered, or its sender was
at it for longer than SENDING."""

import logging
from contextlib import suppress
from dataclasses import asdict
from datetime import timedelta

from aiogram import Bot
from aiogram.exceptions import TelegramRetryAfter
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.db.models.admin_alerts import AdminAlert
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import attempt, to_admins
from shop_bot.services.passing import is_passing
from shop_bot.services.render import BtnSpec, Rows

logger = logging.getLogger(__name__)
SENDING = timedelta(minutes=3)  # whoever saved or took a message is still at it: hands off
SOON = timedelta(minutes=1)  # Telegram could not answer
REFUSED = timedelta(hours=1)  # every admin's chat said no: one of them may open the bot again
KEEP = timedelta(days=3)  # and then a refused message goes, with its text in the log
PER_TICK = 5


async def keep(
    uow: Uow, text: str, rows: Rows | None = None, *, others: str | None = None
) -> AdminAlert:
    """Saves the message in the caller's transaction; `send` it once that is committed."""
    now = utc_now()
    buttons = [[asdict(button) for button in row] for row in rows or []]
    return await uow.admin_alerts.add(
        AdminAlert(created_at=now, next_at=now + SENDING, text=text, buttons=buttons, others=others)
    )


async def send(uow: Uow, bot: Bot, config: Settings, alert: AdminAlert) -> bool:
    """Sends a saved message as `to_admins` does, and forgets it when somebody was told. False:
    Telegram cannot take messages now, so the next ones wait too."""
    alert_id, made, text = alert.id, alert.created_at, alert.text  # a rollback expires the row
    rows = [[BtnSpec(**button) for button in row] for row in alert.buttons]
    told, failures = await attempt(uow, bot, config, text, rows, alert.others)
    now = utc_now()
    waits = [error.retry_after for error in failures if isinstance(error, TelegramRetryAfter)]
    passing = any(is_passing(error) for error in failures)
    given_up = not told and not passing and now - made > KEEP
    try:
        if told or given_up:
            await uow.admin_alerts.remove(alert_id)
        else:
            await uow.admin_alerts.put_off(alert_id, now + (SOON if passing else REFUSED))
        if waits:  # it is asked for the same chats the others go to
            await uow.admin_alerts.put_off_all(now + timedelta(seconds=max(waits)))
        await uow.commit()
    except SQLAlchemyError as error:  # the job sends it again: twice is better than never
        logger.warning("Admin alert %s was sent, told %s, not saved: %s", alert_id, told, error)
        await _rollback(uow)
        return False
    if given_up:
        logger.error("Admin alert %s given up, every chat refused it: %s", alert_id, text)
    return not waits and (told or not passing)


async def _rollback(uow: Uow) -> None:
    with suppress(SQLAlchemyError):
        await uow.rollback()


async def tell(
    uow: Uow,
    bot: Bot,
    config: Settings,
    text: str,
    rows: Rows | None = None,
    *,
    others: str | None = None,
) -> None:
    """`to_admins` that saves the message first, for an event with nothing else to save. A database
    that refuses the message too does not hold it back."""
    try:
        alert = await keep(uow, text, rows, others=others)
        await uow.commit()
    except SQLAlchemyError as error:
        logger.warning("An admin alert goes out unsaved: %s", error)
        await _rollback(uow)
        await to_admins(uow, bot, config, text, rows, others=others)
        return
    await send(uow, bot, config, alert)


async def send_left(uow: Uow, bot: Bot, config: Settings) -> None:
    """The job's step: the messages nobody has yet, the oldest first, a few per tick."""
    now = utc_now()
    for alert_id in await uow.admin_alerts.due(now, PER_TICK):
        try:
            if not await uow.admin_alerts.claim(alert_id, now, now + SENDING):
                continue
            await uow.commit()
            alert = await uow.admin_alerts.get(alert_id)
            if alert is not None and not await send(uow, bot, config, alert):
                break
        except Exception:  # one broken message never stops the others
            logger.exception("Admin alert %s: the job failed on it", alert_id)
            await uow.rollback()
