"""Anti-abuse checks for star withdrawals: hashed client signals, deposit/wager gates, and the
admin risk dossier attached to payout alerts (services/games/pay_out.py)."""

import hashlib
from dataclasses import dataclass

from shop_bot.repos.settings import DEFAULTS, int_of
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t

DEPOSIT_KEY = "withdraw_require_deposit"
WAGER_KEY = "withdraw_wager_x"
WAGER_MAX = 20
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
    same_ip_users: int
    same_device_users: int
    reasons: tuple[str, ...]

    @property
    def suspicious(self) -> bool:
        return bool(self.reasons)


def signal_hash(raw: str) -> str:
    """Short deterministic SHA-256 hex digest of a normalized network/device string."""
    clean = raw.strip().lower()
    if not clean:
        return ""
    return hashlib.sha256(clean.encode("utf-8")).hexdigest()[:32]


async def gate_settings(uow: Uow) -> tuple[bool, int]:
    """(require_deposit, wager_multiplier) from settings, clamped to safe bounds."""
    require_deposit = await uow.settings.get_bool(DEPOSIT_KEY)
    wager_x = int_of(WAGER_KEY, await uow.settings.get(WAGER_KEY))
    if not 0 <= wager_x <= WAGER_MAX:
        wager_x = int(DEFAULTS[WAGER_KEY])
    return require_deposit, wager_x


async def check_eligible(uow: Uow, user_id: int, amount: int) -> None:
    """Enforces deposit and wagering requirements before allowing a withdrawal."""
    require_deposit, wager_x = await gate_settings(uow)
    if not require_deposit and wager_x <= 0:
        return
    act = await uow.antifraud.activity(user_id)
    if require_deposit and act.deposited_stars <= 0:
        raise DepositRequired(t(DEPOSIT_REQUIRED))
    if wager_x > 0:
        spin_price = await uow.settings.get_int("game_try_price_stars")
        required = amount * wager_x
        short = required - act.wagered_stars(spin_price)
        if short > 0:
            raise WagerRequired(t(WAGER_REQUIRED, need=short))


async def build_dossier(uow: Uow, user_id: int, amount: int) -> Dossier:
    """Builds the risk summary shown to admins on a new payout notification."""
    act = await uow.antifraud.activity(user_id)
    spin_price = await uow.settings.get_int("game_try_price_stars")
    wagered = act.wagered_stars(spin_price)
    same_ip, same_ua = await uow.antifraud.linked_counts(user_id)
    reasons: list[str] = []
    if act.deposited_stars <= 0:
        reasons.append("0 пополнений")
    elif amount > act.deposited_stars * HIGH_RATIO:
        reasons.append(f"вывод > депозита ×{HIGH_RATIO}")
    if act.paid_spins == 0:
        reasons.append("0 платных спинов")
    if same_ip > 0:
        reasons.append(f"общий IP ({same_ip} акк.)")
    if same_ua > 0:
        reasons.append(f"похожее устройство ({same_ua} акк.)")
    return Dossier(
        deposited_stars=act.deposited_stars,
        wagered_stars=wagered,
        paid_spins=act.paid_spins,
        free_spins=act.free_spins,
        same_ip_users=same_ip,
        same_device_users=same_ua,
        reasons=tuple(reasons),
    )


def format_dossier(dossier: Dossier) -> str:
    """Formats a compact Russian risk card for the admin payout message."""
    lines = [
        f"💳 Пополнил: ⭐ {dossier.deposited_stars} · Отыграл: ⭐ {dossier.wagered_stars}",
        f"🎰 Спинов: {dossier.paid_spins} платн. / {dossier.free_spins} беспл.",
        f"📱 Связи: IP {dossier.same_ip_users} · устр. {dossier.same_device_users}",
    ]
    if dossier.suspicious:
        lines.append(f"🔴 Риск: {', '.join(dossier.reasons)}")
    else:
        lines.append("🟢 Рисков не найдено")
    return "\n".join(lines)
