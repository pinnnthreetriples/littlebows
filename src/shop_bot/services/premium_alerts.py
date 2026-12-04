"""Telling the admins about premium copies (spec §7): every sale and a sell-out once, a copy that
was paid for but could not be given (no copy left, money to return by hand) once and then a
reminder every day until an admin marks it handled. The job runs in every tick; `alerted_at`
keeps it from repeating itself."""

import logging

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.invoices import CRYPTO_METHODS
from shop_bot.repos.premium_alerts import Alert, Striker
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import to_admins
from shop_bot.services.pricing import usd

logger = logging.getLogger(__name__)
METHOD_NAMES = {"stars": "Stars", "cryptobot": "CryptoBot", "heleket": "Heleket"}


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


async def _sold_out(uow: Uow, offer_ids: set[int]) -> list[str]:
    texts = []
    for offer_id in sorted(offer_ids):
        offer = await uow.premium.get(offer_id)
        if offer is None or not offer.stock_total:
            continue
        if await uow.premium.sold_count(offer_id) >= offer.stock_total:
            texts.append(
                f"🔥 Выпуск «{offer.name}» распродан: все {offer.stock_total} копий проданы."
            )
    return texts


def striker_text(found: Striker) -> str:
    name = f"@{found.username}" if found.username else " ".join((found.first_name or "").split())
    return (
        f"⚠️ {name or '—'}: {found.expired} неоплаченных резервов премиума за сутки. "
        "Новые резервы у этого покупателя приостановлены на сутки."
    )


async def announce(uow: Uow, bot: Bot, config: Settings) -> int:
    """Sends what is due and remembers it; the number of copies announced."""
    now = utc_now()
    sales = await uow.settings.get_bool("premium_notify_sales")
    alerts = await uow.premium.alerts_due(now)
    told, sold_offers = [], set()
    for alert in alerts:
        sale = alert.status == "sold"
        if sale and not sales:
            told.append(alert.purchase_id)  # switched off: remembered, so it is not announced later
            continue
        text = await _sale_text(uow, alert) if sale else await owed_text(uow, alert)
        if await to_admins(uow, bot, config, text):
            told.append(alert.purchase_id)
            if sale:
                sold_offers.add(alert.offer_id)
    for text in await _sold_out(uow, sold_offers):
        await to_admins(uow, bot, config, text)
    strikes = await uow.settings.get_int("premium_hold_strikes")
    for found in await uow.premium.strikers(now, strikes):
        if await to_admins(uow, bot, config, striker_text(found)):
            told += found.purchase_ids
    if told:
        await uow.premium.mark_alerted(told, now)
        await uow.commit()
        logger.info("Premium: %s copies announced to the admins", len(told))
    return len(told)


async def mark_handled(uow: Uow, purchase_id: int) -> bool:
    """The money of a copy that was owed back is returned: the reminders stop."""
    done = await uow.premium.mark_handled(purchase_id)
    await uow.commit()
    return done
