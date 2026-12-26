"""«🍀 Бесплатная попытка снова доступна»: a message once a day, from the owner's hour of the shop
day (`luck_reminder_hour`, 11:00 Moscow time by default), to the players who want it, with a
button into the Mini App. A player with tries on the balance sees how many under the text.

It is part of the background tick (services/jobs.py) and sends to at most REMINDERS_PER_TICK people
a tick, 20 a second, so Telegram's limits hold; the rest follow on the next ticks. Who is due:
users.luck_reminder_due (played at least once, wants it, has not blocked the bot, not reminded
today, has not played today); before the hour nobody is due. A user gets at most one a day (`luck_reminded_on`). Switches: the
user's own (a toggle in the Mini App) and the owner's
(`luck_reminder_enabled`, «🎮 Игры» in the admin)."""

import asyncio
import logging
from dataclasses import dataclass, replace

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePrize
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.services.games import new_game
from shop_bot.services.games.buttons import play_slot
from shop_bot.services.games.daily import day_of, local_now
from shop_bot.services.games.editor import HOURS, REMINDER_HOUR
from shop_bot.services.games.pool import any_worth_playing, enabled_prizes
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.messenger import MessengerError, RetryLater, Unreachable, send_screen
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.video_starter import capacity

logger = logging.getLogger(__name__)
REMINDERS_PER_TICK = 120
SEND_DELAY = 0.05
OFF_BUTTON, ON_BUTTON = "sys:luck_remind_off", "sys:luck_remind_on"
BALANCE = mark("Попыток на счёте: {count}")
REMINDER_ON = mark("Напоминания включены.")
REMINDER_OFF = mark("Напоминания выключены.")


async def reminder_hour(uow: Uow) -> int:
    """The hour of the shop day the reminders start; a broken value reads as the default."""
    hour = await uow.settings.get_int(REMINDER_HOUR)
    return hour if hour in HOURS else int(DEFAULTS[REMINDER_HOUR])


async def reminder_screen(uow: Uow, url: str, admin: bool = False, balance: int = 0) -> Rendered:
    """The reminder with «Играть» opening the Mini App; legacy reminder switches stay hidden.
    `balance`: the player's tries (won and bought), shown under the text when there are any."""
    hide = frozenset({OFF_BUTTON, ON_BUTTON})
    slots = {"play": play_slot(url)} if url else {}
    tail = t(BALANCE, count=balance) if balance > 0 else ""
    return await compose(
        uow, "luck_reminder", slots=slots, hide=hide, admin=admin, tail=tail, as_rich=True
    )


@dataclass(frozen=True)
class _Tick:
    """What every reminder of one tick shares: the prizes of the enabled games and the address
    «Играть» opens (new_game.games_url, read once a tick)."""

    tiers: list[list[GamePrize]]
    url: str


async def _deliver(uow: Uow, bot: Bot, tick: _Tick, user_id: int, lang: str | None) -> bool:
    """Sends one reminder. False when Telegram asked to slow down: stop for this tick."""
    if not any_worth_playing(tick.tiers, await capacity(uow, user_id)):
        return True
    user = await uow.users.get(user_id)
    balance = user.tries_balance if user else 0
    with using(lang or BASE):
        screen = await reminder_screen(uow, tick.url, balance=balance)
    try:
        await send_screen(bot, user_id, screen)
        await uow.users.contacts.reminded(user_id)
    except RetryLater as error:
        await asyncio.sleep(min(error.retry_after, 30))
        return False
    except Unreachable:
        await uow.users.mark_blocked([user_id])  # the user left: no more reminders
    except MessengerError as error:
        logger.info("Luck reminder to %s not sent: %s", user_id, error)
    return True


async def _stock(uow: Uow) -> int:
    """Videos on sale: enough for the reminder to be worth sending to someone."""
    return await capacity(uow)


async def send_reminders(uow: Uow, bot: Bot, config: Settings) -> int:
    """Sends the reminders that are due now; returns how many were handled (sent, or given up on for today)."""
    if not await uow.settings.get_bool("luck_reminder_enabled"):
        return 0
    now = local_now(config)
    if now.hour < await reminder_hour(uow):
        return 0
    url = await new_game.games_url(uow, config.webapp_url)
    if not url:  # closed to the players: there is no try to remind of
        return 0
    tiers = await enabled_prizes(uow)
    if not tiers or not any_worth_playing(tiers, await _stock(uow)):
        return 0
    tick = _Tick(tiers, url)
    day = day_of(now)
    sent = 0
    for user_id, lang in await uow.users.luck_reminder_due(day, REMINDERS_PER_TICK):
        broken = False
        try:
            if not await _deliver(uow, bot, tick, user_id, lang):
                break
        except Exception:  # one broken reminder never stops the others
            logger.exception("Luck reminder to %s failed", user_id)
            await uow.rollback()
            broken = True
        await uow.users.mark_reminded(user_id, day)  # at most once a day, whatever happened
        await uow.commit()
        if broken:  # the rollback expired the loaded prizes
            tick = replace(tick, tiers=await enabled_prizes(uow))
        sent += 1
        await asyncio.sleep(SEND_DELAY)
    return sent
