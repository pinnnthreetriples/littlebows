"""The withdrawal of game stars (GET /api/state `withdraw`, POST /api/room/enter, /api/withdraw,
/api/withdraw/seen).

A window starts at the player's first entry into the secret room with a key, or with the first star win
in «Барабаны», whose players may never have a key (`users.withdraw_started_at`), and runs `withdraw_days`
days; the server alone counts the time. States: «none» (no window: neither happened yet, or the stars
were already taken out), «run» (the days go by), «ready» (they are over).
The stars that can be taken out (`users.game_stars_out`: what was won or given; bought stars are only to
play with) are all taken out at once, if they are at least `withdraw_min`; that clears the window, and a new
one starts at the next entry with a key or star win in «Барабаны». The stars are then sent by `pay_out`
(pay_out.py).

The body `withdraw`: state, left (seconds until «ready», 0 unless «run»), days, min, available (the
stars to take out when «ready» and at least min, else 0), ask (ready, and the window of the last day was not
shown in the game yet), need_deposit and wager_left (what else is asked of the player, told from the window's
first day: antifraud.py), pending (the stars asked for and not sent yet). A refusal is a Notice: NotReady
(«not_ready») or BelowMin («below_min»)."""

from datetime import datetime, timedelta

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.settings import DEFAULTS, int_of
from shop_bot.repos.uow import Uow
from shop_bot.services import suspicion
from shop_bot.services.errors import Notice
from shop_bot.services.games.antifraud import check_eligible, eligibility
from shop_bot.services.games.pay_out import pay_out
from shop_bot.services.games.shapes.room import RoomEntered, ServerWithdraw, Withdrawn
from shop_bot.services.i18n import mark, t

DAYS_KEY, MIN_KEY = "withdraw_days", "withdraw_min"
DAYS_MAX = 365
MIN_MAX = 100_000  # as the stars of one wheel sector
NOT_READY = mark("Вывод ещё не открыт.")
BELOW_MIN = mark("Для вывода нужно не меньше {count} звёзд.")
TAKEN = mark("Этот запрос уже использован.")


class NotReady(Notice):
    """No window yet, or its days are not over (the page gets error "not_ready")."""


class BelowMin(Notice):
    """The stars to take out are under the minimum (the page gets error "below_min")."""


async def limits(uow: Uow) -> tuple[int, int]:
    """(days, min) the owner set; a value out of its bounds reads as the default."""
    days = int_of(DAYS_KEY, await uow.settings.get(DAYS_KEY))
    least = int_of(MIN_KEY, await uow.settings.get(MIN_KEY))
    if not 1 <= days <= DAYS_MAX:
        days = int(DEFAULTS[DAYS_KEY])
    if not 1 <= least <= MIN_MAX:
        least = int(DEFAULTS[MIN_KEY])
    return days, least


def _left(user: User, days: int, now: datetime) -> int | None:
    """Seconds until the window's end (0 once over); None while there is no window."""
    if user.withdraw_started_at is None:
        return None
    end = user.withdraw_started_at + timedelta(days=days)
    return max(0, -int(-(end - now).total_seconds() // 1))  # rounded up


async def withdraw_json(uow: Uow, user: User | None, now: datetime) -> ServerWithdraw:
    days, least = await limits(uow)
    left = None if user is None else _left(user, days, now)
    state = "none" if left is None else "run" if left > 0 else "ready"
    stars = user.game_stars_out if user else 0
    need_deposit, wager_left = (
        await eligibility(uow, user.id, max(stars, least))
        if user is not None and state != "none"
        else (False, 0)
    )
    can_take = state == "ready" and stars >= least and not need_deposit and wager_left == 0
    return {
        "state": state,
        "left": left or 0,
        "days": days,
        "min": least,
        "available": stars if can_take else 0,
        "ask": state == "ready" and user is not None and not user.withdraw_seen,
        "need_deposit": need_deposit,
        "wager_left": wager_left,
        "pending": 0 if user is None else await uow.payout_lists.pending(user.id),
    }


async def _locked(uow: Uow, user_id: int) -> User | None:
    """The player under the writer lock, read again: a parallel request may have changed it."""
    await uow.video_starter.lock(user_id)
    user = await uow.users.get(user_id)
    if user is not None:
        await uow.refresh(user)
    return user


def begin(user: User, now: datetime) -> bool:
    """A window starts for a player who has none; False while one goes on. The caller commits."""
    if user.withdraw_started_at is not None:
        return False
    user.withdraw_started_at, user.withdraw_seen, user.withdraw_notified = now, False, False
    return True


async def enter(uow: Uow, user_id: int, now: datetime) -> RoomEntered:
    """The player opened the secret room: with a key and no window, a window starts now.
    Commits; `opened_now` is true only then."""
    user = await _locked(uow, user_id)
    opened = user is not None and user.game_keys >= 1 and begin(user, now)
    if opened:
        await uow.commit()
    return {"withdraw": await withdraw_json(uow, user, now), "opened_now": opened}


async def seen(uow: Uow, user_id: int) -> None:
    """The window of the last day was shown in the game: it is not asked again in this window."""
    user = await uow.users.get(user_id)
    if user is not None and not user.withdraw_seen:
        user.withdraw_seen = True
        await uow.commit()


async def _answer(uow: Uow, user_id: int, amount: int, now: datetime) -> Withdrawn:
    user = await uow.users.get(user_id)
    return {
        "amount": amount,
        "stars_balance": user.game_stars if user else 0,
        "withdraw": await withdraw_json(uow, user, now),
    }


async def withdraw(
    uow: Uow, bot: Bot, config: Settings, user_id: int, request_id: str, now: datetime
) -> Withdrawn:
    """Takes all the stars that can be taken out; a repeated `request_id` returns what it did and takes nothing
    more. Commits."""
    try:
        user = await _locked(uow, user_id)
        known = await uow.wallet.payout_by_request(request_id)
        if known is not None:
            if known.user_id != user_id:
                suspicion.record(suspicion.FOREIGN, user_id)
                raise Notice(t(TAKEN))
            return await _answer(uow, user_id, known.amount, now)
        state = await withdraw_json(uow, user, now)
        if state["state"] != "ready" or user is None:
            raise NotReady(t(NOT_READY))
        stars = user.game_stars_out
        if stars < state["min"]:
            raise BelowMin(t(BELOW_MIN, count=state["min"]))
        await check_eligible(uow, user_id, stars)
        if await uow.wallet.change(user_id, -stars, "withdraw") is None:
            raise BelowMin(t(BELOW_MIN, count=state["min"]))
        user.withdraw_started_at, user.withdraw_seen, user.withdraw_notified = None, False, False
        await pay_out(uow, bot, config, user_id, stars, request_id)  # commits
        return await _answer(uow, user_id, stars, now)
    except BaseException:  # Includes validation and cancellation: never leave a writer lock open.
        await uow.rollback()
        raise
