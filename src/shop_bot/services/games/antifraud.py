"""Anti-abuse checks for star withdrawals: HMAC-hashed client signals, deposit/wager gates, and
the admin risk dossier attached to payout alerts (services/games/pay_out.py)."""

import hashlib
import hmac
from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime

from shop_bot.repos.antifraud import PlayerActivity
from shop_bot.repos.settings import DEFAULTS, int_of
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.tries import price
from shop_bot.services.i18n import BASE, current, mark, t
from shop_bot.services.stars_pool import HOLD

DEPOSIT_KEY = "withdraw_require_deposit"
WAGER_KEY = "withdraw_wager_x"
WAGER_MAX = 20
HIGH_RATIO = 5  # flag a player whose payouts in all are over 5x their lifetime deposits
BIG_TOPUP = 500  # stars paid within HOLD in all: Telegram may still take them back, better to wait
DEPOSIT_REQUIRED = mark(
    "Для вывода нужно хотя бы раз купить попытки за Telegram Stars или криптовалюту. "
    "Купленные со счёта не считаются."
)
WAGER_REQUIRED = mark(
    "Для вывода нужно сыграть в играх ещё на {need} ⭐. Считаются только попытки, купленные за деньги."
)
# Instead of the two above, in Russian only (the owner, 2026-12-25): the other languages go on counting
# stars, so it has no translation and is not marked for one.
TRIES_LEFT = "Тебе осталось сыграть {count} {word}."


class DepositRequired(Notice):
    """Player has never bought tries (or, before, stars) with money: tries bought with the stars of his
    account are no payment (error "deposit_required")."""


class WagerRequired(Notice):
    """Player has not met the configured wagering multiplier (error "wager_required")."""


@dataclass(frozen=True)
class Dossier:
    deposited_stars: int
    wagered_stars: int
    paid_spins: int
    free_spins: int
    same_pair_users: int
    linked_payout_users: int
    reasons: tuple[str, ...]
    from_account: tuple[int, int] = (0, 0)  # (tries, stars) bought with won stars: no deposit

    @property
    def suspicious(self) -> bool:
        return bool(self.reasons)


def signal_hash(raw: str, secret: str) -> str:
    """Short HMAC-SHA256 hex digest keyed with the bot secret so IPv4 values cannot be reversed."""
    clean = raw.strip().lower()
    if not clean:
        return ""
    return hmac.new(secret.encode("utf-8"), clean.encode("utf-8"), hashlib.sha256).hexdigest()[:32]


async def gate_settings(uow: Uow) -> tuple[bool, int]:
    """(require_deposit, wager_multiplier) from settings, clamped to safe bounds."""
    require_deposit = await uow.settings.get_bool(DEPOSIT_KEY)
    wager_x = int_of(WAGER_KEY, await uow.settings.get(WAGER_KEY))
    if not 0 <= wager_x <= WAGER_MAX:
        wager_x = int(DEFAULTS[WAGER_KEY])
    return require_deposit, wager_x


async def tries_left(
    uow: Uow, need_deposit: bool, wager_left: int, activity: PlayerActivity | None = None
) -> int:
    """The same in tries, as the game's window counts it: walks remaining paid packs when
    `activity` is given so discounted packs show exact required tries, else rounds up by base
    try price; a missing deposit alone is one try."""
    _, stars = await price(uow)
    needed = (
        activity.tries_for(wager_left, stars)
        if activity is not None
        else -(-wager_left // max(stars, 1))
    )
    return max(int(need_deposit), needed)


def tries_word(n: int) -> str:
    """The Russian plural of «попытку, купленную за деньги»: those bought from the account do not count."""
    if n % 100 in range(11, 15) or n % 10 in (0, 5, 6, 7, 8, 9):
        return "попыток, купленных за деньги"
    return "попытку, купленную за деньги" if n % 10 == 1 else "попытки, купленные за деньги"


def still_asked(need_deposit: bool, wager_left: int, tries: int) -> tuple[str, dict[str, object]]:
    """The message about what is missing, in the current language, and its values."""
    if current() == BASE:
        return TRIES_LEFT, {"count": tries, "word": tries_word(tries)}
    return (DEPOSIT_REQUIRED, {}) if need_deposit else (WAGER_REQUIRED, {"need": wager_left})


@dataclass(frozen=True)
class WithdrawGate:
    available: int = 0
    need_deposit: bool = False
    wager_left: int = 0
    wager_tries: int = 0
    deposited: int | None = None  # not looked up when both checks are off

    def check_take(self) -> int:
        if self.available:
            return self.available
        template, values = still_asked(self.need_deposit, self.wager_left, self.wager_tries)
        raise (DepositRequired if self.need_deposit else WagerRequired)(t(template, **values))


async def withdraw_gate(uow: Uow, user_id: int, stars: int, least: int) -> WithdrawGate:
    """The withdrawal decision for a player with `stars` withdrawable stars.

    When `stars` exceeds the wagering-eligible cap, `available` is the eligible part if it is at
    least `least` (leaving the rest on `game_stars_out`); `wager_left` is 0 whenever `available`
    would meet `least` (even if a deposit is still missing), else the wagering needed to reach the
    minimum withdrawal; `wager_tries` is the exact count of bought tries still to play."""
    require_deposit, wager_x = await gate_settings(uow)
    if not require_deposit and wager_x <= 0:
        return WithdrawGate(stars if stars >= least else 0)
    act = await uow.antifraud.activity(user_id)
    deposited = act.deposited_stars
    need_deposit = require_deposit and deposited <= 0
    if wager_x <= 0:
        return WithdrawGate(
            stars if not need_deposit and stars >= least else 0,
            need_deposit,
            0,
            int(need_deposit),
            deposited,
        )
    cap = max(0, act.wagered_stars // wager_x - act.withdrawn_stars)
    take = min(stars, cap)
    wager_left = (
        0 if take >= least else max((act.withdrawn_stars + least) * wager_x - act.wagered_stars, 0)
    )
    available = take if not need_deposit and take >= least else 0
    wager_tries = (
        0 if available >= least else await tries_left(uow, need_deposit, wager_left, activity=act)
    )
    return WithdrawGate(available, need_deposit, wager_left, wager_tries, deposited)


async def available_to_withdraw(
    uow: Uow, user_id: int, stars: int, least: int
) -> tuple[int, bool, int]:
    """Returns (available, need_deposit, wager_left) for a player with `stars` withdrawable stars."""
    gate = await withdraw_gate(uow, user_id, stars, least)
    return gate.available, gate.need_deposit, gate.wager_left


async def wait_until(uow: Uow, user_ids: Collection[int], now: datetime) -> dict[int, datetime]:
    """The players who paid BIG_TOPUP stars or more in all within the last HOLD, and when what is left of
    that is less: the payment that makes up the sum, newest first, is then too old to be taken back."""
    if not user_ids:
        return {}
    paid: dict[int, int] = {}
    until: dict[int, datetime] = {}
    for user_id, stars, at in await uow.antifraud.topups_since(user_ids, now - HOLD):
        paid[user_id] = paid.get(user_id, 0) + stars
        if paid[user_id] >= BIG_TOPUP:
            until.setdefault(user_id, at + HOLD)
    return until


async def build_dossier(uow: Uow, user_id: int) -> Dossier:
    """Builds the risk summary shown to admins on a payout: the payouts and the deposits are all the
    player ever made, this one included, without the rejected and the refunded ones."""
    act = await uow.antifraud.activity(user_id)
    linked = await uow.antifraud.linked_signals(user_id)
    reasons: list[str] = []
    if act.deposited_stars <= 0:
        reasons.append("0 пополнений")
    elif act.withdrawn_stars > act.deposited_stars * HIGH_RATIO:
        reasons.append(f"все выводы ⭐ {act.withdrawn_stars} > пополнений ×{HIGH_RATIO}")
    if act.paid_spins == 0:
        reasons.append("0 платных спинов")
    if linked.same_pair_users > 0:
        reasons.append(f"совпадение IP+устр. ({linked.same_pair_users} акк.)")
    if linked.linked_payout_users > 0:
        reasons.append(f"связанные уже выводили ({linked.linked_payout_users} акк.)")
    return Dossier(
        deposited_stars=act.deposited_stars,
        wagered_stars=act.wagered_stars,
        paid_spins=act.paid_spins,
        free_spins=act.free_spins,
        same_pair_users=linked.same_pair_users,
        linked_payout_users=linked.linked_payout_users,
        reasons=tuple(reasons),
        from_account=await uow.antifraud.from_account(user_id),
    )


def _from_account(dossier: Dossier) -> list[str]:
    """Without it the paid spins would look paid with money."""
    tries, stars = dossier.from_account
    return [f"🎟 Со счёта куплено попыток: {tries} за ⭐ {stars}"] if tries else []


def format_dossier(dossier: Dossier) -> str:
    """Formats a compact Russian risk card for the admin payout message."""
    lines = [
        f"💳 Пополнил: ⭐ {dossier.deposited_stars} · Отыграл: ⭐ {dossier.wagered_stars}",
        f"🎰 Спинов: {dossier.paid_spins} платн. / {dossier.free_spins} беспл.",
        *_from_account(dossier),
        f"📱 Связи (IP+устр.): {dossier.same_pair_users} · из них выводили: {dossier.linked_payout_users}",
    ]
    if dossier.suspicious:
        lines.append(f"🔴 Риск: {', '.join(dossier.reasons)}")
    else:
        lines.append("🟢 Рисков не найдено")
    return "\n".join(lines)
