import asyncio
import logging

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.payments.errors import BadReply, PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import CRYPTO_GRACE, close_at_provider, provider
from shop_bot.services.fulfil import check_crypto, complete, deliver_paid
from shop_bot.services.games.chest_rest import expire as expire_rests
from shop_bot.services.games.deck import settle_expired as settle_decks
from shop_bot.services.games.linked import announce as announce_linked
from shop_bot.services.games.reminder import send_reminders
from shop_bot.services.games.sale import expire as expire_sales
from shop_bot.services.games.withdraw_notice import send_notices as send_withdraw_notices
from shop_bot.services.lifetime import deadline, utc_now
from shop_bot.services.newbie_pings import run_pings
from shop_bot.services.notices import run_notices
from shop_bot.services.notify import to_admins, who
from shop_bot.services.premium_alerts import announce as announce_premium
from shop_bot.services.premium_draft import backfill as backfill_drafts
from shop_bot.services.premium_hold import release_expired
from shop_bot.services.repeat import start_due as start_repeats
from shop_bot.services.stars_paid import settle_stars
from shop_bot.services.suspicion import report as report_suspicious
from shop_bot.services.video_delivery import alert as alert_deliveries
from shop_bot.services.video_delivery import run as send_videos

logger = logging.getLogger(__name__)
TICK_SECONDS = 30
PROVIDER_NAMES = {
    "cryptobot": ("CryptoBot", "в @CryptoBot"),
}
_unknown_alerted: set[int] = set()  # invoices the admins were told the provider does not know


async def _unknown_at_last_chance(uow: Uow, bot: Bot, config: Settings, invoice: Invoice) -> None:
    """The provider has no such invoice, long after its lifetime. A cancelled one was deleted
    there (it is expected to be unknown): it expires quietly. Any other is not closed: an empty
    answer may hide a payment, so the admins are told once and the invoice is asked about again."""
    if invoice.status == "cancelled":
        await uow.invoices.expire(invoice.id)
        await uow.commit()
    elif invoice.id not in _unknown_alerted:
        _unknown_alerted.add(invoice.id)
        name, where = PROVIDER_NAMES.get(invoice.method, ("Провайдер", "у провайдера"))
        await to_admins(
            uow,
            bot,
            config,
            f"⚠️ {name} не знает счёт №{invoice.id} ({invoice.kind}, {invoice.item}) от "
            f"{await who(uow, invoice.user_id)}, хотя срок его жизни давно прошёл. Бот не закрывает "
            f"его и продолжает спрашивать: проверьте счёт {where} вручную.",
        )


async def poll_crypto(uow: Uow, bot: Bot, config: Settings) -> None:
    minutes = await uow.settings.get_int("invoice_minutes")
    now = utc_now()
    down: set[str] = set()
    # Ids first, rows read one by one: delivering an invoice rolls the session back, which
    # expires every row loaded before it.
    for pending_id in [i.id for i in await uow.invoices.pending_crypto()]:
        invoice = await uow.invoices.get(pending_id)
        if invoice is None:
            continue
        client = provider(config, invoice.method)
        if client is None or invoice.method in down:
            continue
        # Every write is committed right away: no SQLite write lock is held across HTTP calls.
        invoice_id, last_chance = invoice.id, now > deadline(invoice, minutes) + CRYPTO_GRACE
        cancelled = invoice.status == "cancelled"
        try:
            done = await check_crypto(uow, client, invoice)
        except BadReply as error:
            logger.warning(
                "%s answered oddly for invoice %s: %s", invoice.method, invoice_id, error
            )
            continue
        except PaymentError as error:
            logger.warning("%s poll failed: %s", invoice.method, error)
            down.add(invoice.method)
            continue
        if done == "paid":
            await complete(uow, bot, config, invoice_id)
        elif done is None and last_chance:
            # Asked one last time and still unpaid: only now the invoice expires. The lifetime
            # is the invoice's own: shortening the setting never drops a live invoice.
            await uow.invoices.expire(invoice_id)
            await uow.commit()
        elif done == "unknown" and last_chance:
            await _unknown_at_last_chance(uow, bot, config, invoice)
        elif done is None and cancelled and client.can_cancel:
            # Still unpaid and still open at the provider: its deletion failed when the buyer
            # left it, so it is tried again (it stays cancelled, and honoured, until it works).
            await close_at_provider(uow, client, invoice)


async def tick(bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
    async with maker() as session:
        uow = Uow(session)
        await settle_stars(uow, bot, config)  # money that already arrived goes first
        await uow.invoices.expire_stars(utc_now())
        await uow.commit()
        await poll_crypto(uow, bot, config)
        await deliver_paid(uow, bot, config)
        await release_expired(uow)  # after the paid ones: a payment in flight takes its hold first
        await backfill_drafts(uow, bot, config)
        await announce_premium(uow, bot, config)
        await send_videos(uow, bot)
        await alert_deliveries(uow, bot, config)
        await run_notices(uow, bot, config)
        await run_pings(uow, bot, config)
        await settle_decks(uow, bot, maker, config)
        await expire_rests(uow, utc_now())
        await expire_sales(uow, utc_now())
        await send_reminders(uow, bot, config)
        await send_withdraw_notices(uow, bot, config)
        await announce_linked(uow, bot, config)
        await report_suspicious(uow, bot, config)
        await start_repeats(uow, bot, maker, config)


async def run_forever(bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
    while True:
        try:
            await tick(bot, maker, config)
        except Exception as error:
            logger.exception("Background job failed: %s", error)
        await asyncio.sleep(TICK_SECONDS)
