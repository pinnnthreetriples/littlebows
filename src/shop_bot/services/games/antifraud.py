"""Anti-abuse checks for star withdrawals: HMAC-hashed client signals, deposit/wager gates, and
the admin risk dossier attached to payout alerts (services/games/pay_out.py)."""

import hashlib
import hmac
from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime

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
BIG_TOPUP = 1000  # stars paid within HOLD in all: Telegram may still take them back, better to wait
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


async def eligibility(uow: Uow, user_id: int, amount: int) -> tuple[bool, int]:
    """Returns (need_deposit, wager_left) for a player planning to withdraw `amount` stars."""
    require_deposit, wager_x = await gate_settings(uow)
    if not require_deposit and wager_x <= 0:
        return False, 0
    act = await uow.antifraud.activity(user_id)
    need_deposit = require_deposit and act.deposited_stars <= 0
    wager_left = 0
    if wager_x > 0 and amount > 0:
        required = (act.withdrawn_stars + amount) * wager_x
        wager_left = max(required - act.wagered_stars, 0)
    return need_deposit, wager_left


async def tries_left(uow: Uow, need_deposit: bool, wager_left: int) -> int:
    """The same in tries, as the game's window counts it: a missing deposit alone is one try."""
    _, stars = await price(uow)
    return max(int(need_deposit), -(-wager_left // max(stars, 1)))  # rounded up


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


async def check_eligible(uow: Uow, user_id: int, amount: int) -> None:
    """Enforces deposit and wagering requirements before allowing a withdrawal."""
    need_deposit, wager_left = await eligibility(uow, user_id, amount)
    if not need_deposit and wager_left == 0:
        return
    tries = await tries_left(uow, need_deposit, wager_left)
    template, values = still_asked(need_deposit, wager_left, tries)
    raise (DepositRequired if need_deposit else WagerRequired)(t(template, **values))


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
