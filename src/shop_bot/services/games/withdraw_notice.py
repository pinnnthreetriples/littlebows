"""«✅ Звёзды можно вывести»: the bot's message once, when a player's withdrawal window is over
(withdraw.py), with a button that opens the game at the withdrawal. The screen «withdraw_ready» is the
owner's (its text and button, «🎨 Тексты и кнопки»); the days passed go above it.

It is part of the background tick (services/jobs.py), at most NOTICES_PER_TICK people a tick, and only
while the game is open to the players (new_game.py), to the players who can take the stars out: they have
at least the minimum, a deposit and the wager (antifraud.py). One who gets the minimum later is told then;
one who has it and lacks the rest is looked at again every GATE_WAIT. A player is marked
(`users.withdraw_notified`) after the message goes or is refused, and a withdrawal clears the mark. When
Telegram could not answer (passing.py), the tick stops, for the others would wait in vain too, and the
player is tried again after WAITS, behind those not tried yet; after the last try he is marked all the
same. A restart between the send and its mark sends the message once more: better twice than never."""

import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timedelta

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.games import new_game
from shop_bot.services.games.antifraud import eligibility
from shop_bot.services.games.profile import days_word
from shop_bot.services.games.withdraw import limits
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import RetryLater, SendFailed, Unreachable, send_screen
from shop_bot.services.passing import may_pass
from shop_bot.services.render import Rendered
from shop_bot.services.retries import Retries
from shop_bot.services.screens import compose, rebind

logger = logging.getLogger(__name__)
WITHDRAW = "stars_withdraw"  # the button's action, sys:stars_withdraw
NOTICES_PER_TICK = 20
SEND_DELAY = 0.05
WAITS = (timedelta(minutes=5), timedelta(hours=1), timedelta(hours=6), timedelta(days=1))
GATE_WAIT = timedelta(hours=1)  # not allowed to take the stars out yet: asked again after it
PASSED = mark("⏳ Прошло {days} {word}.\n\n")
_retries = Retries(*WAITS)
_told: set[int] = set()  # got the message, but the mark was not saved


async def ready_screen(uow: Uow, url: str, days: int, admin: bool = False) -> Rendered:
    head = t(PASSED, days=days, word=days_word(days))
    screen = await compose(uow, "withdraw_ready", head=head, admin=admin, as_rich=True)
    pressed = SysCb(name=WITHDRAW).pack()
    screen.rows = rebind(screen.rows, pressed, callback=None, web_app=f"{url}?open=withdraw")
    return screen


@dataclass(frozen=True)
class _Tick:
    """What every message of one tick shares: the game's address, the window's days, and the
    moment before which the windows that are over began."""

    url: str
    days: int
    before: datetime


async def _send(uow: Uow, bot: Bot, tick: _Tick, user_id: int, lang: str | None) -> bool:
    """False when Telegram could not answer: worth another try."""
    with using(lang or BASE):
        screen = await ready_screen(uow, tick.url, tick.days)
    await uow.commit()  # no connection is held while Telegram answers
    try:
        await send_screen(bot, user_id, screen)
    except RetryLater as error:
        _retries.put_off(user_id, utc_now() + timedelta(seconds=error.retry_after))
        await asyncio.sleep(min(error.retry_after, 30))
        return False
    except Unreachable:
        await uow.users.mark_blocked([user_id])
    except (SendFailed, OSError) as error:
        logger.info("Withdrawal notice to %s not sent: %s", user_id, error)
        if may_pass(error):
            _retries.failed(user_id, utc_now())
            return False
    return True


async def _allowed(uow: Uow, user_id: int) -> bool:
    """The game would let the player take all the stars of `game_stars_out` out now (withdraw.py)."""
    user = await uow.users.get(user_id)
    if user is None:
        return False
    need_deposit, wager_left = await eligibility(uow, user_id, user.game_stars_out)
    return not need_deposit and wager_left == 0


async def _tell(uow: Uow, bot: Bot, tick: _Tick, user_id: int, lang: str | None) -> bool:
    """Tells one player and marks them. False: Telegram could not answer, stop for this tick."""
    if user_id not in _told and not _retries.spent(user_id):
        if not await _allowed(uow, user_id):
            _retries.put_off(user_id, utc_now() + GATE_WAIT)
            return True
        if not await _send(uow, bot, tick, user_id, lang):
            return False
        _told.add(user_id)
    await uow.payout_lists.mark_notified(user_id, tick.before)
    await uow.commit()
    _told.discard(user_id)
    _retries.done(user_id)
    return True


async def send_notices(uow: Uow, bot: Bot, config: Settings) -> int:
    """Sends the messages that are due now; returns how many players were handled."""
    url = await new_game.games_url(uow, config.webapp_url)
    if not url:  # closed to the players: there is nothing to withdraw in it yet
        return 0
    days, least = await limits(uow)
    now = utc_now()
    tick = _Tick(url, days, now - timedelta(days=days))
    limit = NOTICES_PER_TICK + _retries.waiting()  # who waits for another try takes nobody's place
    langs = dict(await uow.payout_lists.ready(tick.before, least, limit))
    due = _retries.ready(langs, now)[:NOTICES_PER_TICK]
    for user_id in due:
        try:
            if not await _tell(uow, bot, tick, user_id, langs[user_id]):
                return 0
        except Exception:  # one broken notice never stops the others
            logger.exception("Withdrawal notice to %s failed", user_id)
            await uow.rollback()
            _retries.failed(user_id, utc_now())
        await asyncio.sleep(SEND_DELAY)
    return len(due)
