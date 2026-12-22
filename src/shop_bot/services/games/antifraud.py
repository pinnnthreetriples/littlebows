"""Anti-abuse checks for star withdrawals: HMAC-hashed client signals, deposit/wager gates, and
the admin risk dossier attached to payout alerts (services/games/pay_out.py)."""

import hashlib
import hmac
from dataclasses import dataclass

from shop_bot.repos.settings import DEFAULTS, int_of
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t

DEPOSIT_KEY = "withdraw_require_deposit"
WAGER_KEY = "withdraw_wager_x"
WAGER_MAX = 20
CAP_KEY = "withdraw_wager_max"  # not WAGER_MAX, which bounds the multiplier
CAP_LIMIT = 10_000_000
HIGH_RATIO = 5  # flag payouts larger than 5x lifetime deposits for manual review
DEPOSIT_REQUIRED = mark("Для вывода нужно хотя бы одно пополнение или покупка попыток.")
WAGER_REQUIRED = mark("Для вывода нужно сыграть в играх ещё на {need} ⭐.")


class DepositRequired(Notice):
    """Player has never topped up stars or bought tries (error "deposit_required")."""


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


async def wager_cap(uow: Uow) -> int:
    """The most stars one payout ever asks to play (0: no bound); a broken value reads as the default."""
    cap = int_of(CAP_KEY, await uow.settings.get(CAP_KEY))
    return cap if 0 <= cap <= CAP_LIMIT else int(DEFAULTS[CAP_KEY])


def required_wager(payouts: tuple[int, ...], amount: int, wager_x: int, cap: int) -> int:
    """The stars a player must have played in all to take out `amount` after the `payouts` made.
    Each payout asks `wager_x` times itself, at most `cap`, the earlier ones too: bounding only this
    one would ask for a big payout in full at the next one, after it was let go for less. Splitting
    a sum never asks for less, so the bound gives nothing to gain by it. The `cap` set now counts
    for the earlier payouts too. Without a bound: (all taken out + amount) * wager_x."""
    needs = (stars * wager_x for stars in (*payouts, amount))
    return sum(min(need, cap) if cap else need for need in needs)


async def eligibility(uow: Uow, user_id: int, amount: int) -> tuple[bool, int]:
    """Returns (need_deposit, wager_left) for a player planning to withdraw `amount` stars."""
    require_deposit, wager_x = await gate_settings(uow)
    if not require_deposit and wager_x <= 0:
        return False, 0
    act = await uow.antifraud.activity(user_id)
    need_deposit = require_deposit and act.deposited_stars <= 0
    wager_left = 0
    if wager_x > 0 and amount > 0:
        spin_price = await uow.settings.get_int("game_try_price_stars")
        required = required_wager(act.payouts, amount, wager_x, await wager_cap(uow))
        wager_left = max(required - act.wagered_stars(spin_price), 0)
    return need_deposit, wager_left


async def check_eligible(uow: Uow, user_id: int, amount: int) -> None:
    """Enforces deposit and wagering requirements before allowing a withdrawal."""
    need_deposit, wager_left = await eligibility(uow, user_id, amount)
    if need_deposit:
        raise DepositRequired(t(DEPOSIT_REQUIRED))
    if wager_left > 0:
        raise WagerRequired(t(WAGER_REQUIRED, need=wager_left))


async def build_dossier(uow: Uow, user_id: int, amount: int) -> Dossier:
    """Builds the risk summary shown to admins on a new payout notification."""
    act = await uow.antifraud.activity(user_id)
    spin_price = await uow.settings.get_int("game_try_price_stars")
    wagered = act.wagered_stars(spin_price)
    linked = await uow.antifraud.linked_signals(user_id)
    reasons: list[str] = []
    if act.deposited_stars <= 0:
        reasons.append("0 пополнений")
    elif amount > act.deposited_stars * HIGH_RATIO:
        reasons.append(f"вывод > депозита ×{HIGH_RATIO}")
    if act.paid_spins == 0:
        reasons.append("0 платных спинов")
    if linked.same_pair_users > 0:
        reasons.append(f"совпадение IP+устр. ({linked.same_pair_users} акк.)")
    if linked.linked_payout_users > 0:
        reasons.append(f"связанные уже выводили ({linked.linked_payout_users} акк.)")
    return Dossier(
        deposited_stars=act.deposited_stars,
        wagered_stars=wagered,
        paid_spins=act.paid_spins,
        free_spins=act.free_spins,
        same_pair_users=linked.same_pair_users,
        linked_payout_users=linked.linked_payout_users,
        reasons=tuple(reasons),
    )


def format_dossier(dossier: Dossier) -> str:
    """Formats a compact Russian risk card for the admin payout message."""
    lines = [
        f"💳 Пополнил: ⭐ {dossier.deposited_stars} · Отыграл: ⭐ {dossier.wagered_stars}",
        f"🎰 Спинов: {dossier.paid_spins} платн. / {dossier.free_spins} беспл.",
        f"📱 Связи (IP+устр.): {dossier.same_pair_users} · из них выводили: {dossier.linked_payout_users}",
    ]
    if dossier.suspicious:
        lines.append(f"🔴 Риск: {', '.join(dossier.reasons)}")
    else:
        lines.append("🟢 Рисков не найдено")
    return "\n".join(lines)
