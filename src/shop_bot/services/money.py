import math
from dataclasses import dataclass

from shop_bot.payments.rates import RATES
from shop_bot.repos.uow import Uow
from shop_bot.services.pricing import CENTS, rub, usd


@dataclass(frozen=True)
class Money:
    """Formats cents as «$12.50 (≈ 1 150 ₽)»; without a rouble rate only dollars are shown."""

    rate: float | None

    def __call__(self, cents: int) -> str:
        if not self.rate:
            return usd(cents)
        return f"{usd(cents)} (≈ {rub(cents / CENTS * self.rate)})"


async def ruble_rate(uow: Uow) -> float | None:
    manual = await uow.settings.get("usd_rate_manual")
    try:
        rate = float(manual)
    except ValueError:
        rate = 0.0
    # A bad stored value (nan, inf, zero, negative) falls back to the CBR rate, never breaks prices.
    if math.isfinite(rate) and rate > 0:
        return rate
    return await RATES.cbr_usd()


async def money(uow: Uow) -> Money:
    return Money(await ruble_rate(uow))
