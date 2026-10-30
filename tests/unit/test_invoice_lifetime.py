"""Each invoice keeps the lifetime and the price it was issued with; stars invoices expire too."""

import json
from datetime import timedelta

import respx
from aiogram import Bot
from aiogram.types import SuccessfulPayment
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import poll_crypto, tick
from shop_bot.services.lifetime import utc_now
from shop_bot.services.stars import DISABLED, EXPIRED, REPRICED, checkout_error
from shop_bot.services.stars_paid import stars_paid
from shop_bot.services.topup import new_topup
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, RecordingSession

STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token
STARS_CFG = Settings(
    bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), stars_bot_token=STARS_TOKEN
)
CB_CFG = Settings(
    bot_token=TEST_TOKEN,
    admin_ids=frozenset({ADMIN_ID}),
    cryptobot_token=CB_TOKEN,
    cryptobot_api_base=CB_API,
)


def _bot(token: str = TEST_TOKEN) -> Bot:
    return Bot(token, session=RecordingSession())


async def _prepare(maker: async_sessionmaker, **settings: str) -> None:
    async with maker() as s:
        uow = Uow(s)
        await uow.users.touch(USER_ID, "u", "U", None)
        for key, value in settings.items():
            await uow.settings.set(key, value)
        await uow.commit()


async def _stars_invoice(maker: async_sessionmaker, cents: int = 100_000) -> TopUp:
    async with maker() as s:
        return await new_topup(Uow(s), STARS_CFG, USER_ID, cents, "stars", _bot(STARS_TOKEN))


async def _age(maker: async_sessionmaker, **delta: float) -> None:
    """Moves every invoice into the past, its own lifetime with it."""
    async with maker() as s:
        shift = timedelta(**delta)
        for topup in (await s.scalars(select(TopUp))).all():
            topup.created_at -= shift
            topup.expires_at = topup.expires_at - shift if topup.expires_at else None
        await s.commit()


async def _status(maker: async_sessionmaker, topup_id: int) -> str:
    async with maker() as s:
        topup = await Uow(s).topups.get(topup_id)
        assert topup is not None
        return topup.status


async def _balance(maker: async_sessionmaker) -> int:
    async with maker() as s:
        user = await Uow(s).users.get(USER_ID)
        assert user is not None
        return user.balance_cents


async def _checkout(maker: async_sessionmaker, topup: TopUp) -> str | None:
    async with maker() as s:
        return await checkout_error(Uow(s), USER_ID, f"topup-{topup.id}", "XTR", topup.stars or 0)


async def test_stars_invoice_gets_its_own_lifetime_and_expires(filedb) -> None:
    await _prepare(filedb, star_price_usd="0.02", invoice_minutes="60")
    topup = await _stars_invoice(filedb)
    assert topup.expires_at is not None
    assert timedelta(minutes=59) < topup.expires_at - utc_now() <= timedelta(minutes=60)
    assert await _checkout(filedb, topup) is None
    await _age(filedb, minutes=61)
    assert await _checkout(filedb, topup) == EXPIRED  # refused even before the job runs
    await tick(_bot(), filedb, STARS_CFG)
    assert await _status(filedb, topup.id) == "expired"


async def test_old_stars_invoice_cannot_be_paid_at_its_old_price(filedb) -> None:
    """The original exploit: $1000 for 50 000 stars after the price fell to 0.013."""
    await _prepare(filedb, star_price_usd="0.02")
    topup = await _stars_invoice(filedb)
    await _age(filedb, days=30)
    await tick(_bot(), filedb, STARS_CFG)
    assert await _status(filedb, topup.id) == "expired"
    assert await _checkout(filedb, topup) is not None
    # Telegram takes no payment without our pre-checkout; one answered just before the expiry
    # still arrives afterwards and is credited as issued: money that arrived is never lost.
    async with filedb() as s:
        await _prepare(filedb, star_price_usd="0.013")
        payment = SuccessfulPayment(
            currency="XTR",
            total_amount=50_000,
            invoice_payload=f"topup-{topup.id}",
            telegram_payment_charge_id="late",
            provider_payment_charge_id="",
        )
        await stars_paid(Uow(s), _bot(), STARS_CFG, payment, USER_ID)
    assert await _balance(filedb) == 100_000


async def test_checkout_refuses_a_repriced_invoice_and_disabled_stars(filedb) -> None:
    await _prepare(filedb, star_price_usd="0.013")
    topup = await _stars_invoice(filedb)
    await _prepare(filedb, star_price_usd="0.02")  # set directly, as an old row would see it
    assert await _checkout(filedb, topup) is None  # more stars than needed now: fine
    await _prepare(filedb, star_price_usd="0.01")
    assert await _checkout(filedb, topup) == REPRICED
    await _prepare(filedb, star_price_usd="0.013", stars_enabled="0")
    assert await _checkout(filedb, topup) == DISABLED


async def test_limit_never_hands_out_an_old_price_twin(filedb) -> None:
    await _prepare(filedb, star_price_usd="0.02")
    first = [(await _stars_invoice(filedb)).id for _ in range(3)]
    assert (await _stars_invoice(filedb)).id in first  # same price: the twin is reused
    await _prepare(filedb, star_price_usd="0.013")
    fresh = await _stars_invoice(filedb)
    assert fresh.id not in first and fresh.stars == 76_924


async def test_stale_stars_rows_stop_counting_and_expire(filedb) -> None:
    await _prepare(filedb, star_price_usd="0.02")
    for _ in range(3):
        await _stars_invoice(filedb)
    await _age(filedb, hours=5)
    await tick(_bot(), filedb, STARS_CFG)
    async with filedb() as s:
        assert await Uow(s).topups.open_for(USER_ID) == []


@respx.mock
async def test_shorter_lifetime_setting_keeps_live_invoice_polled(filedb) -> None:
    fake = FakeCryptoBot("active")
    await _prepare(filedb, invoice_minutes="1440")
    async with filedb() as s:
        tid = (await new_topup(Uow(s), CB_CFG, USER_ID, 1_000, "cryptobot")).id
    assert json.loads(fake.create.calls.last.request.content)["expires_in"] == 86_400
    await _age(filedb, hours=5)
    await _prepare(filedb, invoice_minutes="60")
    async with filedb() as s:
        await poll_crypto(Uow(s), _bot(), CB_CFG)
    assert await _status(filedb, tid) == "pending"  # its own day is not over
    fake.status = "paid"
    async with filedb() as s:
        await poll_crypto(Uow(s), _bot(), CB_CFG)
    assert await _balance(filedb) == 1_000
