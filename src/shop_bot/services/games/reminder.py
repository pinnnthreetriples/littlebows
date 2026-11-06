"""«🍀 Бесплатная попытка снова доступна»: a message at the start of the shop day (00:00 Moscow
time) to the players who want it, with a button into the Mini App.

It is part of the background tick (services/jobs.py) and sends to at most REMINDERS_PER_TICK people
a tick, 20 a second, so Telegram's limits hold; the rest follow on the next ticks. Who is due:
users.luck_reminder_due (played at least once, wants it, has not blocked the bot, not reminded
today, has not played today). A user gets at most one a day (`luck_reminded_on`). Switches: the
user's own (a button under the message, a toggle in the Mini App) and the owner's
(`luck_reminder_enabled`, «🎮 Игры» in the admin)."""

import asyncio
import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError, TelegramRetryAfter

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games.buttons import play_slot
from shop_bot.services.games.daily import day_of, local_now
from shop_bot.services.games.pool import any_playable
from shop_bot.services.i18n import BASE, using
from shop_bot.services.messages import send
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

logger = logging.getLogger(__name__)
REMINDERS_PER_TICK = 120
SEND_DELAY = 0.05
OFF_BUTTON, ON_BUTTON = "sys:luck_remind_off", "sys:luck_remind_on"


async def reminder_screen(uow: Uow, url: str, wanted: bool, admin: bool = False) -> Rendered:
    """The reminder with the button that switches it: «не напоминать» while it is on, «напоминать»
    once it is off. `url` is the Mini App's address (empty: no «Играть» button)."""
    hide = frozenset({OFF_BUTTON if not wanted else ON_BUTTON})
    slots = {"play": play_slot(url)} if url else {}
    return await compose(uow, "luck_reminder", slots=slots, hide=hide, admin=admin)


async def _deliver(uow: Uow, bot: Bot, config: Settings, user_id: int, lang: str | None) -> bool:
    """Sends one reminder. False when Telegram asked to slow down: stop for this tick."""
    with using(lang or BASE):
        screen = await reminder_screen(uow, config.webapp_url, True)
    try:
        await send(bot, user_id, screen)
    except TelegramRetryAfter as error:
        await asyncio.sleep(min(error.retry_after, 30))
        return False
    except TelegramForbiddenError:
        await uow.users.mark_blocked([user_id])  # the user left: no more reminders
    except TelegramAPIError as error:
        logger.info("Luck reminder to %s not sent: %s", user_id, error)
    return True


async def send_reminders(uow: Uow, bot: Bot, config: Settings) -> int:
    """Sends the reminders that are due now; returns how many were handled (sent, or given up on for today)."""
    if not config.webapp_url or not await uow.settings.get_bool("luck_reminder_enabled"):
        return 0
    if not await any_playable(uow):
        return 0
    day = day_of(local_now(config))
    sent = 0
    for user_id, lang in await uow.users.luck_reminder_due(day, REMINDERS_PER_TICK):
        if not await _deliver(uow, bot, config, user_id, lang):
            break
        await uow.users.mark_reminded(user_id, day)  # at most once a day, whatever happened
        await uow.commit()
        sent += 1
        await asyncio.sleep(SEND_DELAY)
    return sent
