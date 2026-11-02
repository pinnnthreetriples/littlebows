import asyncio
import logging

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.payments.errors import BadReply, PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import deadline, utc_now
from shop_bot.services.notices import run_notices
from shop_bot.services.notify import topup_credited, topup_underpaid
from shop_bot.services.stars_paid import settle_stars
from shop_bot.services.topup import CRYPTO_GRACE, poll_topup, provider

logger = logging.getLogger(__name__)
TICK_SECONDS = 30


async def poll_crypto(uow: Uow, bot: Bot, config: Settings) -> None:
    minutes = await uow.settings.get_int("invoice_minutes")
    now = utc_now()
    down: set[str] = set()
    for topup in await uow.topups.pending_crypto():
        client = provider(config, topup.method)
        if client is None or topup.method in down:
            continue
        # Every write is committed right away: no SQLite write lock is held across HTTP calls.
        try:
            done = await poll_topup(uow, client, topup)
        except BadReply as error:
            logger.warning("%s answered oddly for top-up %s: %s", topup.method, topup.id, error)
            continue
        except PaymentError as error:
            logger.warning("%s poll failed: %s", topup.method, error)
            down.add(topup.method)
            continue
        if done is None and now > deadline(topup, minutes) + CRYPTO_GRACE:
            # Asked one last time and still unpaid: only now the invoice expires. The lifetime
            # is the invoice's own: shortening the setting never drops a live invoice.
            await uow.topups.expire(topup.id)
            await uow.commit()
        elif done is not None and done.result == "paid":
            await topup_credited(bot, config, uow, topup)
        elif done is not None and done.result == "underpaid":
            await topup_underpaid(bot, config, uow, topup, done)


async def tick(bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
    async with maker() as session:
        uow = Uow(session)
        await settle_stars(uow, bot, config)  # money that already arrived goes first
        await uow.topups.expire_stars(utc_now())
        await uow.commit()
        await poll_crypto(uow, bot, config)
        await run_notices(uow, bot, config)


async def run_forever(bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
    while True:
        try:
            await tick(bot, maker, config)
        except Exception as error:
            logger.exception("Background job failed: %s", error)
        await asyncio.sleep(TICK_SECONDS)
