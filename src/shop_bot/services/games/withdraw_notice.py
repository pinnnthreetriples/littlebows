"""«✅ Звёзды можно вывести»: the bot's message once, when a player's withdrawal window is over
(withdraw.py), with a button that opens the game at the withdrawal. The screen «withdraw_ready» is the
owner's (its text and button, «🎨 Тексты и кнопки»); the days passed go above it.

It is part of the background tick (services/jobs.py), at most NOTICES_PER_TICK people a tick, and only
while the game is open to the players (new_game.py), to the players who have at least the minimum (they
can take the stars out; one who gets there later in the window is told then). A player is marked
(`users.withdraw_notified`) before the message goes, so it is sent once per window; only Telegram's «wait»
takes the mark back (the next tick sends it). A withdrawal clears the mark."""

import asyncio
import logging
from datetime import timedelta

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.games import new_game
from shop_bot.services.games.profile import days_word
from shop_bot.services.games.withdraw import limits
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import MessengerError, RetryLater, Unreachable, send_screen
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose, rebind

logger = logging.getLogger(__name__)
WITHDRAW = "stars_withdraw"  # the button's action, sys:stars_withdraw
NOTICES_PER_TICK = 20
SEND_DELAY = 0.05
PASSED = mark("⏳ Прошло {days} {word}.\n\n")


async def ready_screen(uow: Uow, url: str, days: int, admin: bool = False) -> Rendered:
    head = t(PASSED, days=days, word=days_word(days))
    screen = await compose(uow, "withdraw_ready", head=head, admin=admin, as_rich=True)
    pressed = SysCb(name=WITHDRAW).pack()
    screen.rows = rebind(screen.rows, pressed, callback=None, web_app=f"{url}?open=withdraw")
    return screen


async def _send_one(
    uow: Uow, bot: Bot, url: str, days: int, user_id: int, lang: str | None
) -> bool:
    """Tells one player. False when Telegram asked to slow down: stop for this tick."""
    await uow.wallet.mark_withdraw_notified(user_id)  # once per window, whatever happens
    await uow.commit()
    with using(lang or BASE):
        screen = await ready_screen(uow, url, days)
    try:
        await send_screen(bot, user_id, screen)
    except RetryLater as error:
        await uow.wallet.mark_withdraw_notified(user_id, notified=False)  # the next tick
        await uow.commit()
        await asyncio.sleep(min(error.retry_after, 30))
        return False
    except Unreachable:
        await uow.users.mark_blocked([user_id])
    except MessengerError as error:
        logger.info("Withdrawal notice to %s not sent: %s", user_id, error)
    return True


async def send_notices(uow: Uow, bot: Bot, config: Settings) -> int:
    """Sends the messages that are due now; returns how many players were handled."""
    url = await new_game.games_url(uow, config.webapp_url)
    if not url:  # closed to the players: there is nothing to withdraw in it yet
        return 0
    days, least = await limits(uow)
    due = await uow.wallet.withdraw_ready(utc_now() - timedelta(days=days), least, NOTICES_PER_TICK)
    for user_id, lang in due:
        try:
            if not await _send_one(uow, bot, url, days, user_id, lang):
                return 0
        except Exception:  # one broken notice never stops the others
            logger.exception("Withdrawal notice to %s failed", user_id)
            await uow.rollback()
        await asyncio.sleep(SEND_DELAY)
    return len(due)
