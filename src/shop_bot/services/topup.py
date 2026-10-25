import logging
from datetime import UTC, datetime, timedelta
from math import ceil

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp
from shop_bot.payments.credit import Credit, credit
from shop_bot.payments.cryptobot.client import CryptoBot
from shop_bot.payments.cryptobot.client import is_expired as cryptobot_expired
from shop_bot.payments.cryptobot.client import is_paid as cryptobot_paid
from shop_bot.payments.errors import PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import CENTS, stars_for, usd
from shop_bot.services.stars import open_stars_invoice

# An invoice stays open this long after its lifetime: a late payment is still credited.
CRYPTO_GRACE = timedelta(hours=3)
OPEN_INVOICES_MAX = 3
# An invoice with less lifetime left than this is not shown again: it may die before payment.
REUSE_MIN_LEFT = timedelta(minutes=10)
logger = logging.getLogger(__name__)
TOO_MANY_OPEN = "У вас уже есть неоплаченные счета — оплатите или дождитесь их отмены."


class TooManyOpen(Notice):
    """The open-invoice limit is reached: the handler shows the invoices instead of a dead end."""


# Top-up method -> the setting that switches it on and the message shown when it is off.
METHODS = {
    "cryptobot": ("cryptobot_enabled", "Пополнение через CryptoBot временно недоступно."),
    "stars": ("stars_enabled", "Пополнение звёздами временно недоступно."),
}


def cryptobot(config: Settings) -> CryptoBot | None:
    if config.cryptobot_token is None or not config.cryptobot_api_base:
        return None
    return CryptoBot(config.cryptobot_api_base, config.cryptobot_token.get_secret_value())


def provider(config: Settings, method: str) -> CryptoBot | None:
    """The provider to poll; stars have none, the stars bot reports their payments itself.

    A method nobody serves any more (the retired "crypto" of old rows) has none either."""
    return cryptobot(config) if method == "cryptobot" else None


async def ensure_available(
    uow: Uow, config: Settings, method: str, stars_bot: Bot | None = None
) -> CryptoBot | Bot:
    flag, message = METHODS[method]
    client = stars_bot if method == "stars" else provider(config, method)
    if client is None or not await uow.settings.get_bool(flag):
        raise Notice(message)
    return client


async def check_amount(uow: Uow, amount: int) -> None:
    minimum = await uow.settings.get_int("topup_min_usd") * CENTS
    if amount < minimum:
        raise Notice(f"Минимальная сумма пополнения — {usd(minimum)}.")
    if amount > 100_000 * CENTS:
        raise Notice("Слишком большая сумма. Напишите менеджеру.")


async def _open_invoice(client: CryptoBot | Bot, topup: TopUp, minutes: int) -> tuple[str, str]:
    """Returns the provider's invoice id (with a prefix) and the payment link."""
    if isinstance(client, Bot):
        return f"stars:{topup.id}", await open_stars_invoice(client, topup)
    amount, payload = topup.amount_cents / CENTS, f"topup-{topup.id}"
    description = f"Пополнение баланса на {usd(topup.amount_cents)}"
    data = await client.create_invoice(amount, payload, description, minutes)
    return f"cb:{data['invoice_id']}", data["bot_invoice_url"]


def utc_now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)  # created_at is stored in UTC


def time_left(topup: TopUp, minutes: int) -> timedelta:
    """Lifetime the invoice has left; stars invoices have no lifetime of ours."""
    if topup.method == "stars":
        return timedelta.max
    return topup.created_at + timedelta(minutes=minutes) - utc_now()


def minutes_left(topup: TopUp, minutes: int) -> int:
    """Whole minutes the invoice stays valid, never more than the configured lifetime."""
    return max(1, min(minutes, ceil(time_left(topup, minutes).total_seconds() / 60)))


async def open_topups(uow: Uow, user_id: int) -> list[TopUp]:
    """The user's unpaid invoices (pending or abandoned) that count against the limit."""
    minutes = await uow.settings.get_int("invoice_minutes")
    return await uow.topups.open_for(user_id, utc_now() - timedelta(minutes=minutes) - CRYPTO_GRACE)


async def _open_twin(uow: Uow, user_id: int, amount: int, method: str) -> TopUp | None:
    """At the open-invoice limit the same invoice is shown again, or the buyer is refused:
    otherwise one user could open invoices without end and flood the provider and the poller."""
    minutes = await uow.settings.get_int("invoice_minutes")
    open_invoices = await open_topups(uow, user_id)
    if len(open_invoices) < OPEN_INVOICES_MAX:
        return None
    twins = [
        t
        for t in open_invoices
        if t.status == "pending" and t.method == method and t.amount_cents == amount and t.pay_url
    ]
    for topup in twins:
        if time_left(topup, minutes) >= REUSE_MIN_LEFT:
            return topup
    if twins:
        return None  # every twin is about to die: a fresh invoice, not a dead link
    raise TooManyOpen(TOO_MANY_OPEN)


async def new_topup(
    uow: Uow, config: Settings, user_id: int, amount: int, method: str, stars_bot: Bot | None = None
) -> TopUp:
    client = await ensure_available(uow, config, method, stars_bot)
    await check_amount(uow, amount)
    twin = await _open_twin(uow, user_id, amount, method)
    if twin is not None:
        return twin
    topup = TopUp(user_id=user_id, method=method, amount_cents=amount)
    if method == "stars":
        topup.stars = stars_for(amount, await uow.settings.get("star_price_usd"))
    await uow.topups.add(topup)
    minutes = await uow.settings.get_int("invoice_minutes")
    # Commit before the provider call: an open write would hold SQLite's lock until it answers.
    await uow.commit()
    try:
        topup.external_id, topup.pay_url = await _open_invoice(client, topup, minutes)
    except PaymentError as error:
        topup.status = "failed"
        await uow.commit()
        raise Notice("Не удалось создать счёт. Попробуйте через минуту.") from error
    await uow.commit()
    return topup


async def poll_topup(uow: Uow, client: CryptoBot, topup: TopUp) -> Credit | None:
    """None while unpaid; raises PaymentError when the provider does not answer.

    Credit("expired") when the provider itself says the invoice is dead: it is authoritative,
    so the top-up expires at once instead of after the grace window."""
    external = topup.external_id or ""
    invoice = await client.get_invoice(external.removeprefix("cb:"))
    # The invoice is priced in USD, so CryptoBot only marks it paid for the full amount.
    if cryptobot_paid(invoice):
        return await credit(uow, topup)
    if not invoice:
        # A cancelled invoice was deleted at the provider: its silence is expected, not news.
        level = logging.DEBUG if topup.status in ("cancelled", "abandoned") else logging.WARNING
        logger.log(level, "CryptoBot does not know the invoice of top-up %s", topup.id)
    elif cryptobot_expired(invoice):
        await uow.topups.expire(topup.id)
        await uow.commit()
        return Credit("expired")
    return None
