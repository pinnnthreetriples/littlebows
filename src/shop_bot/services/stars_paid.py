"""A successful Telegram Stars payment: saved first, then it pays its invoice and the goods are
given, exactly once.

Telegram sends successful_payment once and never again, so the payment is written to
stars_payments in its own short transaction before anything else. Settling is retried inline a
few times; whatever stays "new" is retried by the background job every tick, also after a
restart. A payment that could not even be saved is kept in memory for the job and logged.
"""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import partial

from aiogram import Bot
from aiogram.types import SuccessfulPayment
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.db.models.shop import StarsPayment
from shop_bot.payments.stars_settle import Settled, settle, settleable
from shop_bot.repos.uow import Uow
from shop_bot.services.fulfil import complete
from shop_bot.services.notify import to_admins, who

logger = logging.getLogger(__name__)
PAID_REPLY = "paid"
SOON_REPLY = "saved, settles within a minute"
MANUAL_REPLY = "saved, needs the admins"
RETRY_DELAYS = (0.0, 0.3, 1.0, 2.0)  # seconds before each inline attempt
JOB_DELAYS = (0.0,)  # the job tries once per tick
STUCK_AFTER = timedelta(minutes=10)
_unsaved: dict[str, "Received"] = {}  # charge id -> payment the database refused to save
_alerted: set[int] = set()


@dataclass(frozen=True)
class Received:
    """What the stars bot's update says; the payer is its sender, never the payload."""

    charge_id: str
    payer_id: int | None
    payload: str
    currency: str
    total_amount: int

    @classmethod
    def of(cls, payment: SuccessfulPayment, payer_id: int | None) -> "Received":
        return cls(
            charge_id=payment.telegram_payment_charge_id,
            payer_id=payer_id,
            payload=payment.invoice_payload,
            currency=payment.currency,
            total_amount=payment.total_amount,
        )


async def _rollback(uow: Uow) -> None:
    with suppress(SQLAlchemyError):
        await uow.rollback()


async def _retrying[T](
    uow: Uow, step: Callable[[], Awaitable[T]], delays: tuple[float, ...]
) -> tuple[bool, T | None]:
    """(True, result) of the first attempt that did not hit a database error."""
    for delay in delays:
        await asyncio.sleep(delay)
        try:
            return True, await step()
        except SQLAlchemyError as error:
            logger.warning("Stars payment step hit a database error: %s", error, exc_info=True)
            await _rollback(uow)
    return False, None


async def save(uow: Uow, received: Received) -> tuple[StarsPayment, bool]:
    """The row of this charge id and whether it is new; committed before anything is credited."""
    await uow.rollback()
    found = await uow.stars_payments.by_charge(received.charge_id)
    if found is not None:
        return found, False
    row = StarsPayment(
        charge_id=received.charge_id,
        payer_id=received.payer_id,
        payload=received.payload,
        currency=received.currency,
        total_amount=received.total_amount,
    )
    row.status = "new" if settleable(row) else "manual"
    try:
        await uow.stars_payments.add(row)
        await uow.commit()
    except IntegrityError:  # a concurrent delivery of the same payment saved it first
        await uow.rollback()
        found = await uow.stars_payments.by_charge(received.charge_id)
        if found is None:
            raise
        return found, False
    return row, True


async def stars_paid(
    uow: Uow, bot: Bot, config: Settings, payment: SuccessfulPayment, payer_id: int | None
) -> str:
    """Saves and credits the payment; notifies through the shop bot. Returns the outcome."""
    received = Received.of(payment, payer_id)
    ok, saved = await _retrying(uow, partial(save, uow, received), RETRY_DELAYS)
    if not ok or saved is None:
        _unsaved[received.charge_id] = received
        logger.error("Stars payment not saved yet, the job keeps trying: %s", received)
        # Kept only in memory until the database answers: the admins get every detail now.
        await to_admins(
            uow,
            bot,
            config,
            f"⚠️ База не приняла платёж звёздами, бот повторяет попытки: {received.total_amount} "
            f"{received.currency}, платёж {received.charge_id}, счёт {received.payload}, "
            f"покупатель id {received.payer_id}. Если заказ не придёт покупателю — выдайте вручную.",
        )
        return SOON_REPLY
    row, created = saved
    if row.status == "manual":
        if created:
            await _manual_alert(uow, bot, config, row)
        return MANUAL_REPLY
    if not await credit_saved(uow, bot, config, row.id, RETRY_DELAYS):
        return SOON_REPLY
    latest = await uow.stars_payments.by_charge(received.charge_id)
    return MANUAL_REPLY if latest is not None and latest.status == "manual" else PAID_REPLY


async def credit_saved(
    uow: Uow, bot: Bot, config: Settings, payment_id: int, delays: tuple[float, ...]
) -> bool:
    """True once the payment has paid its invoice (or was refused for good), by this call or an
    earlier one; the goods are given and the buyer told right here."""
    try:
        ok, settled = await _retrying(uow, partial(settle, uow, payment_id), delays)
    except Exception:  # a bug must neither lose the reply nor block the other payments
        logger.exception("Stars payment #%s failed to settle", payment_id)
        await _rollback(uow)
        return False
    if ok and settled is not None:
        await _after(uow, bot, config, settled)
    return ok


async def _after(uow: Uow, bot: Bot, config: Settings, settled: Settled) -> None:
    if settled.invoice is None:
        await _manual_alert(uow, bot, config, settled.payment, settled.problem)
        return
    invoice_id = settled.invoice.id
    try:
        await complete(uow, bot, config, invoice_id)
    except SQLAlchemyError as error:  # paid and saved: the job gives the goods on its next tick
        logger.error("Invoice %s paid, not delivered yet: %s", invoice_id, error, exc_info=True)
        await _rollback(uow)


async def _manual_alert(
    uow: Uow, bot: Bot, config: Settings, row: StarsPayment, problem: str = ""
) -> None:
    payer = await who(uow, row.payer_id) if row.payer_id is not None else "неизвестен"
    why = f" ({problem})" if problem else ""
    await to_admins(
        uow,
        bot,
        config,
        f"⚠️ Платёж звёздами не сопоставлен со счётом{why}: {row.total_amount} {row.currency}, "
        f"платёж {row.charge_id}, покупатель {payer}. Товар не выдан: выдайте его вручную "
        "или верните звёзды.",
    )


async def settle_stars(uow: Uow, bot: Bot, config: Settings) -> None:
    """The background job: saves what the database refused, settles every "new" payment."""
    for received in list(_unsaved.values()):
        try:
            await _save_again(uow, bot, config, received)
        except Exception:  # one broken payment never stops the others
            logger.exception("Stars payment %s: the job failed on it", received.charge_id)
            await _rollback(uow)
    now = datetime.now(UTC).replace(tzinfo=None)
    for payment_id, received_at in await uow.stars_payments.unsettled():
        try:
            if await credit_saved(uow, bot, config, payment_id, JOB_DELAYS):
                continue
            if now - received_at > STUCK_AFTER and payment_id not in _alerted:
                _alerted.add(payment_id)
                if not await _stuck_alert(uow, bot, config, payment_id):
                    _alerted.discard(payment_id)  # told on a later tick
        except Exception:
            logger.exception("Stars payment #%s: the job failed on it", payment_id)
            await _rollback(uow)


async def _save_again(uow: Uow, bot: Bot, config: Settings, received: Received) -> None:
    ok, saved = await _retrying(uow, partial(save, uow, received), JOB_DELAYS)
    if ok and saved is not None:
        _unsaved.pop(received.charge_id, None)
        row, created = saved
        if row.status == "manual" and created:
            await _manual_alert(uow, bot, config, row)


async def _stuck_alert(uow: Uow, bot: Bot, config: Settings, payment_id: int) -> bool:
    return await to_admins(
        uow,
        bot,
        config,
        f"⚠️ Платёж звёздами №{payment_id} не обрабатывается уже больше "
        f"{STUCK_AFTER.seconds // 60} минут. Повторы продолжаются — проверьте журнал бота.",
    )
