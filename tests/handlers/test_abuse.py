"""Abuse by an ordinary buyer: invoice flooding, button hammering, promo guessing."""

import re

import pytest
import respx
from aiogram import Bot
from sqlalchemy import func, select

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode
from shop_bot.keyboards.callbacks import AdmCb, SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.jobs import tick
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter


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
        await Uow(session).videos.add_links([f"https://mega.nz/file/{n}" for n in range(60)])
        await session.commit()


async def _pay_crypto(client: Chatter, count: str) -> None:
    await client.say("/start")
    await client.press("🎬 Купить видео")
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
    async with sessionmaker() as session:
        stmt = select(Invoice.status).order_by(Invoice.id)
        assert list((await session.scalars(stmt)).all()) == ["cancelled"] * 2 + ["pending"] * 3
    await tick(bot, sessionmaker, config)
    assert fake.poll.call_count == 5  # a closed invoice is still asked about: money is honoured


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


async def _new_promo(admin: Chatter, sessionmaker) -> PromoCode:
    await admin.say("/admin")
    await admin.press_data(AdmCb(section="crud", action="add", value="promo").pack())
    async with sessionmaker() as session:
        promo = await session.scalar(select(PromoCode))
    assert promo is not None
    return promo


async def test_new_promo_code_starts_off_and_is_not_guessable(admin: Chatter, sessionmaker) -> None:
    promo = await _new_promo(admin, sessionmaker)
    assert not promo.active
    assert re.fullmatch(r"NEW[0-9A-F]{8}", promo.code)
    assert "⏸ Выключен" in admin.text() and "✅ Включить" in admin.buttons()


async def test_wrong_promo_codes_lock_the_input(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    promo = await _new_promo(admin, sessionmaker)
    await admin.press("✅ Включить")
    await client.say("/start")
    for n in range(5):
        await client.press_data(SysCb(name="promo").pack())
        await client.say(f"WRONG{n}")
    await client.press_data(SysCb(name="promo").pack())
    await client.say(promo.code)
    sent = [c.text or "" for c in client.session.calls if type(c).__name__ == "SendMessage"]
    assert "Слишком много неверных попыток. Попробуйте через 10 мин." in sent[-1]
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.promo_code is None


def test_promo_lock_is_lifted_after_its_time() -> None:
    for _ in range(5):
        throttle.failed("promo", 9)
    assert throttle.locked_for("promo", 9, 5, 600) > 0
    assert throttle.locked_for("promo", 9, 6, 600) == 0  # fewer failures than the limit
    assert throttle.locked_for("promo", 9, 5, 0) == 0  # the lock time is over
    assert throttle.locked_for("promo", 9, 5, 600) == 0  # and the failures are forgotten
