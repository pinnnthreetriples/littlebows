"""Telling the admins about premium copies (spec §7): every sale and a sell-out once, a copy that
was paid for but could not be given (no copy left, money to return by hand) once and then a
reminder every day until an admin marks it handled. The job runs in every tick; `alerted_at`
keeps it from repeating itself."""

import logging
from collections.abc import Awaitable, Callable
from datetime import datetime
from functools import partial

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.invoices import CRYPTO_METHODS
from shop_bot.repos.premium_alerts import Alert, Striker
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import to_admins
from shop_bot.services.pricing import usd
from shop_bot.services.staff.accounting import record_premium_refund

logger = logging.getLogger(__name__)
METHOD_NAMES = {"stars": "Stars", "cryptobot": "CryptoBot"}


def buyer(alert: Alert) -> str:
    name = f"@{alert.username}" if alert.username else " ".join((alert.first_name or "").split())
    return name or "—"


def paid(alert: Alert) -> str:
    """«⭐ 160 Stars», «$2.00 CryptoBot»."""
    amount = usd(alert.cents) if alert.method in CRYPTO_METHODS else f"⭐ {alert.stars}"
    return f"{amount} {METHOD_NAMES.get(alert.method, alert.method)}".strip()


async def _why(uow: Uow, alert: Alert) -> str:
    """Why the payment gave nothing: no way to queue the video, a second payment of a buyer who
    has the copy, or no copy left when the money came (the hold ended and the others took it)."""
    if alert.undelivered:
        return "видео не удалось поставить в выдачу"
    mine = await uow.premium.copy_of(alert.offer_id, alert.user_id)
    if mine is not None and mine.status == "sold":
        return "уже получил эту копию (повторная оплата)"
    return "к моменту оплаты копий не осталось (резерв истёк)"


async def owed_text(uow: Uow, alert: Alert) -> str:
    reminder = "" if alert.first else " (напоминание)"
    return (
        f"⚠️ Нужен возврат{reminder}: {buyer(alert)} оплатил выпуск «{alert.offer_name}» "
        f"({paid(alert)}), но {await _why(uow, alert)}. Верните деньги вручную и отметьте "
        "покупку обработанной в «Видео › Премиум»."
    )


async def _sale_text(uow: Uow, alert: Alert) -> str:
    text = f"💎 Продан выпуск «{alert.offer_name}»: {buyer(alert)}, {paid(alert)}."
    offer = await uow.premium.get(alert.offer_id)
    if offer is not None:
        text += (
            f" Осталось копий: {await uow.premium.left(offer, utc_now())} из {offer.stock_total}."
        )
    return text


async def _sold_out(uow: Uow, offer_id: int) -> str:
    """The text about the last copy of the offer sold; "" while some are left."""
    offer = await uow.premium.get(offer_id)
    if offer is None or not offer.stock_total:
        return ""
    if await uow.premium.sold_count(offer_id) < offer.stock_total:
        return ""
    return f"🔥 Выпуск «{offer.name}» распродан: все {offer.stock_total} копий проданы."


async def striker_text(found: Striker) -> str:
    name = f"@{found.username}" if found.username else " ".join((found.first_name or "").split())
    return (
        f"⚠️ {name or '—'}: {found.expired} неоплаченных резервов премиума за сутки. "
        "Новые резервы у этого покупателя приостановлены на сутки."
    )


async def _tell(
    uow: Uow,
    bot: Bot,
    config: Settings,
    about: str,
    text: Callable[[], Awaitable[str]],
    purchase_ids: list[int],
    now: datetime,
) -> int:
    """Sends one text and remembers its copies at once: one that breaks later never makes the
    admins hear this one again. How many copies were told; a broken text is logged and tells none."""
    try:
        body = await text()
        if not body or not await to_admins(uow, bot, config, body):
            return 0
        await uow.premium.mark_alerted(purchase_ids, now)
        await uow.commit()
        return len(purchase_ids)
    except Exception:
        logger.exception("Premium: the admins were not told about %s", about)
        await uow.rollback()
        return 0


async def announce(uow: Uow, bot: Bot, config: Settings) -> int:
    """Sends what is due and remembers it; the number of copies announced."""
    now = utc_now()
    tell = partial(_tell, uow, bot, config, now=now)
    sales = await uow.settings.get_bool("premium_notify_sales")
    alerts = await uow.premium.alerts_due(now)
    told, sold_offers = 0, set()
    for alert in alerts:
        sale = alert.status == "sold"
        if sale and not sales:  # switched off: remembered, so it is not announced later
            await uow.premium.mark_alerted([alert.purchase_id], now)
            await uow.commit()
            told += 1
            continue
        text = partial(_sale_text if sale else owed_text, uow, alert)
        if await tell(f"copy {alert.purchase_id}", text, [alert.purchase_id]):
            told += 1
            if sale:
                sold_offers.add(alert.offer_id)
    for offer_id in sorted(sold_offers):
        await tell(f"sold-out offer {offer_id}", partial(_sold_out, uow, offer_id), [])
    strikes = await uow.settings.get_int("premium_hold_strikes")
    for found in await uow.premium.strikers(now, strikes):
        ids = found.purchase_ids
        told += await tell(f"unpaid holds {ids}", partial(striker_text, found), ids)
    if told:
        logger.info("Premium: %s copies announced to the admins", told)
    return told


async def mark_handled(uow: Uow, purchase_id: int) -> bool:
    """The money of a copy that was owed back is returned: the reminders stop."""
    done = await uow.premium.mark_handled(purchase_id)
    if done:
        await record_premium_refund(uow, purchase_id)
        admin_journal.note(uow, uow.actor, "premium_refund", f"покупка №{purchase_id}")
    await uow.commit()
    return done
