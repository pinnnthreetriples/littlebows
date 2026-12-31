"""Abuse by an ordinary buyer: invoice flooding, button hammering, promo guessing."""

import pytest
import respx
from aiogram import Bot
from sqlalchemy import func, select

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.jobs import tick
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter
from tests.video_stock import stock


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _open_count(maker) -> int:
    async with maker() as session:
        stmt = select(func.count()).where(Invoice.user_id == USER_ID, Invoice.status == "pending")
        return int(await session.scalar(stmt) or 0)


async def _archive(maker) -> None:
    async with maker() as session:
        await stock(Uow(session), [f"https://mega.nz/file/{n}" for n in range(60)])
        await session.commit()


async def _pay_crypto(client: Chatter, count: str) -> None:
    await client.say("/start")
    await client.open_videos()
    await client.press("✍️ Своё количество")
    await client.say(count)
    await client.press("💲 Оплатить CryptoBot")


@respx.mock
async def test_the_same_tap_again_shows_the_same_invoice(client: Chatter, sessionmaker) -> None:
    fake = FakeCryptoBot()
    await _archive(sessionmaker)
    await _pay_crypto(client, "2")
    for _ in range(30):
        await client.press("Другой способ")
        await client.press("💲 Оплатить CryptoBot")
        assert client.text().startswith("Счёт: $2.")
    assert (await _open_count(sessionmaker), fake.create.call_count) == (1, 1)


@respx.mock
async def test_buyer_cannot_keep_unlimited_open_invoices(
    bot: Bot, client: Chatter, sessionmaker, config: Settings
) -> None:
    fake = FakeCryptoBot()
    await _archive(sessionmaker)
    for count in ("2", "3", "4", "5", "6"):
        await _pay_crypto(client, count)
    assert fake.create.call_count == 5
    assert await _open_count(sessionmaker) == 3  # the oldest were closed, not left open
    assert fake.deleted == ["1", "2"]  # ... and deleted at the provider: they cannot be paid
    async with sessionmaker() as session:
        stmt = select(Invoice.status).order_by(Invoice.id)
        assert list((await session.scalars(stmt)).all()) == ["expired"] * 2 + ["pending"] * 3
    await tick(bot, sessionmaker, config)
    assert fake.poll.call_count == 3  # only the open ones are asked about


@respx.mock
async def test_a_closed_invoice_the_provider_would_not_delete_is_still_honoured(
    bot: Bot, client: Chatter, sessionmaker, config: Settings
) -> None:
    fake = FakeCryptoBot()
    fake.delete_fails = True
    await _archive(sessionmaker)
    for count in ("2", "3", "4", "5", "6"):
        await _pay_crypto(client, count)
    async with sessionmaker() as session:
        stmt = select(Invoice.status).order_by(Invoice.id)
        assert list((await session.scalars(stmt)).all()) == ["cancelled"] * 2 + ["pending"] * 3
    await tick(bot, sessionmaker, config)
    assert fake.poll.call_count == 5  # a closed invoice is still asked about: money is honoured
    assert fake.deleted == []
    fake.delete_fails = False  # the provider recovers: the next ticks close what is left open
    await tick(bot, sessionmaker, config)
    assert fake.deleted == ["1", "2"]
    async with sessionmaker() as session:
        stmt = select(Invoice.status).order_by(Invoice.id)
        assert list((await session.scalars(stmt)).all()) == ["expired"] * 2 + ["pending"] * 3


@respx.mock
async def test_stale_invoices_do_not_count_against_the_limit(client: Chatter, sessionmaker) -> None:
    fake = FakeCryptoBot()
    await _archive(sessionmaker)
    await client.say("/start")
    async with sessionmaker() as session:
        session.add_all(
            Invoice(
                user_id=USER_ID,
                kind="video",
                item=1,
                method="cryptobot",
                cents=100,
                stars=80,
                status="expired",
            )
            for _ in range(3)
        )
        await session.commit()
    await _pay_crypto(client, "2")
    assert fake.create.call_count == 1 and client.text().startswith("Счёт: $2.")


@respx.mock
async def test_invoice_and_check_buttons_have_a_cooldown(
    client: Chatter, sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeCryptoBot()
    await _archive(sessionmaker)
    await _pay_crypto(client, "2")
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    await client.press("Другой способ")
    await client.press("💲 Оплатить CryptoBot")
    assert client.alerts()[-1] == throttle.TOO_OFTEN and fake.create.call_count == 1
    check = SysCb(name="pay_check", arg=1).pack()
    await client.press_data(check)
    await client.press_data(check)
    assert fake.poll.call_count == 1 and client.alerts()[-1] == throttle.TOO_OFTEN


def test_promo_lock_is_lifted_after_its_time() -> None:
    for _ in range(5):
        throttle.failed("promo", 9)
    assert throttle.locked_for("promo", 9, 5, 600) > 0
    assert throttle.locked_for("promo", 9, 6, 600) == 0  # fewer failures than the limit
    assert throttle.locked_for("promo", 9, 5, 0) == 0  # the lock time is over
    assert throttle.locked_for("promo", 9, 5, 600) == 0  # and the failures are forgotten
