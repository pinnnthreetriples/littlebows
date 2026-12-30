"""The withdrawal of game stars (GET /api/state `withdraw`, POST /api/withdraw).

The stars that can be taken out (`users.game_stars_out`: what was won or given; bought stars are only to
play with) can be withdrawn as soon as the player has at least `withdraw_min` stars and meets the
deposit and wagering gates (`antifraud.py`). If `game_stars_out` exceeds the wagering-eligible cap,
the eligible part is withdrawn (as long as it is at least `withdraw_min`), leaving the remainder on
`game_stars_out`. The stars are then sent by `pay_out` (pay_out.py).

The body `withdraw`: min, available (the stars that can be taken out now, else 0), need_deposit and
wager_left (what else is asked of the player: antifraud.py), pending (the stars asked for and not
sent yet). A refusal is a Notice: BelowMin («below_min»), DepositRequired («deposit_required») or
WagerRequired («wager_required»)."""

import logging
from datetime import datetime
from typing import Literal

from aiogram import Bot

from shop_bot import analytics
from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.settings import DEFAULTS, int_of
from shop_bot.repos.uow import Uow
from shop_bot.services import suspicion
from shop_bot.services.errors import Notice
from shop_bot.services.games.antifraud import WithdrawGate, withdraw_gate
from shop_bot.services.games.pay_out import pay_out
from shop_bot.services.games.shapes.room import ServerWithdraw, Withdrawn, WithdrawStatus
from shop_bot.services.i18n import mark, t
from shop_bot.services.throttle import TooOften, cooldown

logger = logging.getLogger(__name__)

MIN_KEY = "withdraw_min"
MIN_MAX = 100_000  # as the stars of one wheel sector
BELOW_MIN = mark("Для вывода нужно не меньше {count} звёзд.")
TAKEN = mark("Этот запрос уже использован.")
REJECTED = mark("Эта заявка уже отклонена.")
RequestStatus = Literal["none", "new", "sent", "rejected"]


class BelowMin(Notice):
    """The stars to take out are under the minimum (the page gets error "below_min")."""


class Rejected(Notice):
    """The replayed withdrawal request was already rejected (the page gets error "rejected")."""


async def min_withdraw(uow: Uow) -> int:
    """The withdrawal minimum the owner set; a value out of its bounds reads as the default."""
    least = int_of(MIN_KEY, await uow.settings.get(MIN_KEY))
    if not 1 <= least <= MIN_MAX:
        least = int(DEFAULTS[MIN_KEY])
    return least


async def withdraw_json(uow: Uow, user: User | None, now: datetime | None = None) -> ServerWithdraw:
    del now  # unused since the timed window was removed; kept for existing callers
    least = await min_withdraw(uow)
    gate = (
        WithdrawGate()
        if user is None
        else await withdraw_gate(uow, user.id, user.game_stars_out, least)
    )
    return {
        "min": least,
        "available": gate.available,
        "need_deposit": gate.need_deposit,
        "wager_left": gate.wager_left,
        "wager_tries": gate.wager_tries,
        "pending": 0 if user is None else await uow.payout_lists.pending(user.id),
    }


def _blocked(
    user_id: int,
    stars: int,
    need_deposit: bool | None = None,
    wager_left: int = 0,
    wager_tries: int = 0,
) -> None:
    """Below the minimum, the wager is not checked."""
    reason = "below_min"
    if need_deposit is not None:
        reason = "deposit_required" if need_deposit else "wager_required"
    analytics.capture(
        user_id,
        "withdraw_blocked",
        {
            "source": "server",
            "reason": reason,
            "stars_out": stars,
            "wager_left": wager_left,
            "wager_tries": wager_tries,
        },
    )


def opened(user_id: int, stars: int, state: ServerWithdraw) -> None:
    """Only the explicit opening read. A pending payout with no balance shows a waiting screen."""
    if state["available"] or (not stars and state["pending"]):
        return
    try:
        cooldown("withdraw_open", user_id)
    except TooOften:
        return
    if stars < state["min"]:
        _blocked(user_id, stars)
    else:
        _blocked(user_id, stars, state["need_deposit"], state["wager_left"], state["wager_tries"])


async def _requested(uow: Uow, user: User, gate: WithdrawGate) -> None:
    if not analytics.on():
        return
    deposited = gate.deposited
    if deposited is None:  # both checks off: read only for a new request
        try:
            deposited = (await uow.antifraud.activity(user.id)).deposited_stars
        except Exception:
            logger.exception("Analytics: could not read deposits for withdrawal")
            return
    remainder = user.game_stars_out  # wallet.change refreshed the locked row
    analytics.on_commit(
        uow,
        user.id,
        "withdraw_requested",
        {
            "source": "server",
            "amount": gate.available,
            "remainder": remainder,
            "partial": remainder > 0,
            "tries_left": user.game_tries,
            "deposited": deposited,
        },
    )


async def _locked(uow: Uow, user_id: int) -> User | None:
    """The player under the writer lock, read again: a parallel request may have changed it."""
    await uow.video_starter.lock(user_id)
    user = await uow.users.get(user_id)
    if user is not None:
        await uow.refresh(user)
    return user


def _status_of(raw: str) -> RequestStatus:
    if raw == "new":
        return "new"
    if raw == "sent":
        return "sent"
    if raw == "rejected":
        return "rejected"
    return "none"


async def _answer(uow: Uow, user_id: int, amount: int, now: datetime) -> Withdrawn:
    user = await uow.users.get(user_id)
    return {
        "amount": amount,
        "stars_balance": user.game_stars if user else 0,
        "stars_out": user.game_stars_out if user else 0,
        "withdraw": await withdraw_json(uow, user, now),
    }


async def status(uow: Uow, user_id: int, request_id: str, now: datetime) -> WithdrawStatus:
    """Status of one withdrawal request (`GET /api/withdraw?request_id=...`); unknown or another
    player's `request_id` answers «none» without leaking anything."""
    known = await uow.wallet.payout_by_request(request_id)
    mine = known if known is not None and known.user_id == user_id else None
    user = await uow.users.get(user_id)
    return {
        "status": _status_of(mine.status) if mine is not None else "none",
        "amount": mine.amount if mine is not None else 0,
        "stars_balance": user.game_stars if user else 0,
        "stars_out": user.game_stars_out if user else 0,
        "withdraw": await withdraw_json(uow, user, now),
    }


async def withdraw(
    uow: Uow, bot: Bot, config: Settings, user_id: int, request_id: str, now: datetime
) -> Withdrawn:
    """Takes the stars eligible for withdrawal (`min_withdraw..game_stars_out`); a repeated
    `request_id` returns what it did and takes nothing more, or refuses if already rejected.
    Commits."""
    try:
        user = await _locked(uow, user_id)
        known = await uow.wallet.payout_by_request(request_id)
        if known is not None:
            if known.user_id != user_id:
                suspicion.record(suspicion.FOREIGN, user_id)
                raise Notice(t(TAKEN))
            if known.status == "rejected":
                raise Rejected(t(REJECTED))
            return await _answer(uow, user_id, known.amount, now)
        least = await min_withdraw(uow)
        if user is None or user.game_stars_out < least:
            _blocked(user_id, user.game_stars_out if user else 0)
            raise BelowMin(t(BELOW_MIN, count=least))
        gate = await withdraw_gate(uow, user_id, user.game_stars_out, least)
        if not gate.available:
            _blocked(
                user_id, user.game_stars_out, gate.need_deposit, gate.wager_left, gate.wager_tries
            )
        amount = gate.check_take()
        if await uow.wallet.change(user_id, -amount, "withdraw") is None:
            _blocked(user_id, user.game_stars_out)
            raise BelowMin(t(BELOW_MIN, count=least))
        await _requested(uow, user, gate)
        await pay_out(uow, bot, config, user_id, amount, request_id)  # commits
        return await _answer(uow, user_id, amount, now)
    except BaseException:  # Includes validation and cancellation: never leave a writer lock open.
        await uow.rollback()
        raise
