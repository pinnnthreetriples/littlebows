import asyncio
import logging
from collections.abc import Awaitable, Callable

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.payments.errors import BadReply, PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services import heartbeat
from shop_bot.services.admin_alerts import send_left as send_admin_alerts
from shop_bot.services.admin_journal import trim_journal
from shop_bot.services.checkout import CRYPTO_GRACE, close_at_provider, provider
from shop_bot.services.fulfil import check_crypto, complete, deliver_paid
from shop_bot.services.games.chest_rest import expire as expire_rests
from shop_bot.services.games.deck import settle_expired as settle_decks
from shop_bot.services.games.deliver import send_left as send_prizes
from shop_bot.services.games.linked import announce as announce_linked
from shop_bot.services.games.pay_out import tell_payouts
from shop_bot.services.games.reminder import send_reminders
from shop_bot.services.games.sale import expire as expire_sales
from shop_bot.services.games.withdraw_notice import send_notices as send_withdraw_notices
from shop_bot.services.lifetime import deadline, utc_now
from shop_bot.services.menu_keys import restore as restore_menus
from shop_bot.services.newbie_pings import run_pings
from shop_bot.services.notices import run_notices
from shop_bot.services.notify import to_admins, who
from shop_bot.services.payments_check import check_payments
from shop_bot.services.premium_alerts import announce as announce_premium
from shop_bot.services.premium_draft import backfill as backfill_drafts
from shop_bot.services.premium_hold import release_expired
from shop_bot.services.repeat import start_due as start_repeats
from shop_bot.services.stars_paid import settle_stars
from shop_bot.services.suspicion import report as report_suspicious
from shop_bot.services.video_delivery import alert as alert_deliveries
from shop_bot.services.video_delivery import run as send_videos

logger = logging.getLogger(__name__)
Step = Callable[[Uow], Awaitable[object]]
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
        told = await to_admins(
            uow,
            bot,
            config,
            f"⚠️ {name} не знает счёт №{invoice.id} ({invoice.kind}, {invoice.item}) от "
            f"{await who(uow, invoice.user_id)}, хотя срок его жизни давно прошёл. Бот не закрывает "
            f"его и продолжает спрашивать: проверьте счёт {where} вручную.",
        )
        if not told:
            _unknown_alerted.discard(invoice.id)  # told on a later tick


async def _poll_one(
    uow: Uow,
    bot: Bot,
    config: Settings,
    invoice: Invoice,
    last_chance: bool,
    down: set[str],
) -> None:
    """Asks the provider about one unpaid invoice; `down` collects the providers that fail."""
    client = provider(config, invoice.method)
    if client is None or invoice.method in down:
        return
    # Every write is committed right away: no SQLite write lock is held across HTTP calls.
    invoice_id, cancelled = invoice.id, invoice.status == "cancelled"
    try:
        done = await check_crypto(uow, client, invoice)
    except BadReply as error:
        logger.warning("%s answered oddly for invoice %s: %s", invoice.method, invoice_id, error)
        return
    except PaymentError as error:
        logger.warning("%s poll failed: %s", invoice.method, error)
        down.add(invoice.method)
        return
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


async def poll_crypto(uow: Uow, bot: Bot, config: Settings) -> None:
    minutes = await uow.settings.get_int("invoice_minutes")
    now = utc_now()
    down: set[str] = set()
    # Ids first, rows read one by one: delivering an invoice rolls the session back, which
    # expires every row loaded before it.
    for pending_id in [i.id for i in await uow.invoices.pending_crypto()]:
        try:
            invoice = await uow.invoices.get(pending_id)
            if invoice is not None:
                last_chance = now > deadline(invoice, minutes) + CRYPTO_GRACE
                await _poll_one(uow, bot, config, invoice, last_chance, down)
        except Exception:  # one broken invoice never stops the others
            logger.exception("Invoice %s: the poll failed", pending_id)
            await uow.rollback()


def _steps(bot: Bot, maker: async_sessionmaker, config: Settings) -> list[tuple[str, Step]]:
    """The job's steps, in the order they run."""
    return [
        # money that already arrived goes first
        ("settle_stars", lambda uow: settle_stars(uow, bot, config)),
        ("expire_stars", lambda uow: uow.invoices.expire_stars(utc_now())),
        ("poll_crypto", lambda uow: poll_crypto(uow, bot, config)),
        ("deliver_paid", lambda uow: deliver_paid(uow, bot, config)),
        # after the paid ones: a payment in flight takes its hold first
        ("release_expired", release_expired),
        ("backfill_drafts", lambda uow: backfill_drafts(uow, bot, config)),
        ("announce_premium", lambda uow: announce_premium(uow, bot, config)),
        ("send_videos", lambda uow: send_videos(uow, bot)),
        ("alert_deliveries", lambda uow: alert_deliveries(uow, bot, config)),
        ("send_admin_alerts", lambda uow: send_admin_alerts(uow, bot, config)),
        ("tell_payouts", lambda uow: tell_payouts(uow, bot)),
        ("send_prizes", lambda uow: send_prizes(uow, bot, maker)),
        ("run_notices", lambda uow: run_notices(uow, bot, config)),
        ("run_pings", lambda uow: run_pings(uow, bot, config)),
        ("settle_decks", lambda uow: settle_decks(uow, bot, maker, config)),
        ("expire_rests", lambda uow: expire_rests(uow, utc_now())),
        ("expire_sales", lambda uow: expire_sales(uow, utc_now())),
        ("send_reminders", lambda uow: send_reminders(uow, bot, config)),
        ("send_withdraw_notices", lambda uow: send_withdraw_notices(uow, bot, config)),
        ("announce_linked", lambda uow: announce_linked(uow, bot, config)),
        ("report_suspicious", lambda uow: report_suspicious(uow, bot, config)),
        ("start_repeats", lambda uow: start_repeats(uow, bot, maker, config)),
        ("restore_menus", lambda uow: restore_menus(uow, bot, config)),
        ("check_payments", lambda uow: check_payments(uow, bot, config)),
        ("trim_journal", lambda uow: trim_journal(uow, utc_now())),
    ]


async def tick(bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
    """One run of the job. Every step has a session and a guard of its own: a step that fails is
    logged and the others still run. A cancellation is no Exception: it ends the run."""
    for name, step in _steps(bot, maker, config):
        try:
            async with maker() as session:
                uow = Uow(session)
                await step(uow)
                await uow.commit()  # a step's last write may have no commit of its own
        except Exception:
            logger.exception("Background job step %s failed", name)


async def run_forever(bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
    while True:
        heartbeat.JOBS.beat()
        try:
            await tick(bot, maker, config)
        except Exception as error:
            logger.exception("Background job failed: %s", error)
        await asyncio.sleep(TICK_SECONDS)
