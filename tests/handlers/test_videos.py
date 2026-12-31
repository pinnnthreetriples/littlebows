"""«🎬 Купить видео»: choosing a count, the common payment screen, paying with stars or CryptoBot."""

from collections.abc import AsyncIterator

import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.main import build_dispatcher, build_stars_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import tick
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import (
    ADMIN_ID,
    INVOICE_LINK,
    TEST_TOKEN,
    USER_ID,
    Chatter,
    RecordingSession,
)
from tests.unit.stars_fakes import orders, row
from tests.video_stock import stock

STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token
LINKS = [f"https://mega.nz/file/v{n}#key" for n in range(1, 4)]
CRYPTO = "💲 Оплатить CryptoBot"
STARS = "⭐ Оплатить звёздами"
PROMO = "🏷 Ввести промокод"


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        stars_bot_token=STARS_TOKEN,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


@pytest.fixture
async def stars_bot() -> AsyncIterator[Bot]:
    bot = Bot(STARS_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def dp(config: Settings, sessionmaker: async_sessionmaker, stars_bot: Bot):
    return build_dispatcher(config, sessionmaker, StarsBot(bot=stars_bot))


@pytest.fixture
def payer(config: Settings, sessionmaker: async_sessionmaker, bot: Bot, stars_bot: Bot) -> Chatter:
    assert isinstance(stars_bot.session, RecordingSession)
    stars_dp = build_stars_dispatcher(config, sessionmaker, bot)
    return Chatter(stars_dp, stars_bot, stars_bot.session, USER_ID)


def _links_in(text: str) -> list[str]:
    """The archive links the text shows: the video picked for a buyer is random."""
    return [link for link in LINKS if link in text]


async def _archive(maker: async_sessionmaker, links: list[str]) -> None:
    async with maker() as session:
        uow = Uow(session)
        await stock(uow, links)
        await uow.users.touch(USER_ID, "tester", "Тест", None)
        await uow.commit()


async def _set(maker: async_sessionmaker, **values: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        for key, value in values.items():
            await uow.settings.set(key, value)
        await uow.commit()


async def _open(client: Chatter) -> None:
    await client.say("/start")
    await client.open_videos()


def _replies(client: Chatter) -> list[str]:
    return [c.text or "" for c in client.session.calls if type(c).__name__ == "SendMessage"]


async def test_the_screen_offers_the_counts_and_a_custom_one(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS)
    await _open(client)
    assert client.text().startswith("🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.")
    assert client.buttons() == ["1 видео", "5 видео", "✍️ Своё количество", "Назад"]
    rows = client.markup().inline_keyboard
    assert [len(row) for row in rows[:2]] == [2, 1]
    assert [b.style for b in rows[0]] == ["success", "success"]  # the counts are green
    assert rows[1][0].style == "primary"  # «Своё количество» is blue


async def test_an_empty_archive_shows_coming_soon(client: Chatter) -> None:
    await _open(client)
    assert "Скоро будет" in client.text()
    assert client.buttons() == ["Назад"]
    await client.press("Назад")
    assert client.buttons() == ["Обычное видео", "Премиум видео", "Назад"]


async def test_a_video_bought_by_a_stale_button_is_refused_when_the_archive_is_empty(
    client: Chatter,
) -> None:
    await client.say("/start")
    await client.press_data("s:video_confirm:1")
    assert "Видео пока нет в наличии" in client.alerts()[-1]


async def test_the_payment_screen_shows_both_prices_and_both_ways_to_pay(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS)
    await _open(client)
    await client.press("1 видео")
    assert client.text().startswith("Видео: 1\n⭐ 80 · 💲 $1\n\nВыбери способ оплаты.")
    assert client.buttons() == [STARS, CRYPTO, PROMO, "Назад"]
    styles = [button.style for rw in client.markup().inline_keyboard for button in rw]
    assert styles == ["success", "primary", None, "danger"]
    await client.press("Назад")
    assert client.text().startswith("🎬 Купить видео\n\nВ нашем архиве")
    await client.press("✍️ Своё количество")
    assert "От 1 до 50." in client.text()
    await client.say("3")
    assert client.text().startswith("Видео: 3\n⭐ 240 · 💲 $3")


async def test_a_way_to_pay_that_is_off_is_not_offered(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS)
    await _set(sessionmaker, stars_enabled="0")
    await _open(client)
    await client.press("1 видео")
    assert client.buttons() == [CRYPTO, PROMO, "Назад"]
    await _set(sessionmaker, cryptobot_enabled="0")
    await client.press("Назад")
    await client.press("1 видео")
    assert "Оплата сейчас недоступна" in client.alerts()[-1]


async def test_the_prices_follow_the_settings(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(
        sessionmaker, [*LINKS, "https://mega.nz/file/extra1", "https://mega.nz/file/extra2"]
    )
    await _set(sessionmaker, video_price_cents="250", video_price_stars="200")
    await _open(client)
    await client.press("5 видео")
    assert client.text().startswith("Видео: 5\n⭐ 1000 · 💲 $12.50")


async def test_a_custom_count_outside_the_limits_is_refused(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS)
    await _open(client)
    await client.press("✍️ Своё количество")
    await client.say("много")
    assert "числом" in _replies(client)[-1]
    await client.say("51")
    assert "от 1 до 50 видео" in _replies(client)[-1]
    await client.say("0")
    assert "от 1 до 50 видео" in _replies(client)[-1]
    await client.say("3")  # the input stays open after a refused number
    assert client.text().startswith("Видео: 3\n⭐ 240 · 💲 $3")


async def test_stars_payment_delivers_the_videos_by_itself(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS)
    await _open(client)
    await client.press("✍️ Своё количество")
    await client.say("2")
    await client.press(STARS)
    assert client.text().startswith("Счёт: ⭐ 160.")
    assert client.buttons() == ["💳 Перейти к оплате", "Другой способ"]
    assert client.markup().inline_keyboard[0][0].url == INVOICE_LINK
    invoice = [c for c in payer.session.calls if type(c).__name__ == "CreateInvoiceLink"][-1]
    assert invoice.title == "Видео: 2" and invoice.payload == "inv-1"
    assert invoice.currency == "XTR" and [p.amount for p in invoice.prices] == [160]
    await client.press("Другой способ")  # a second tap on the same way shows the same invoice
    await client.press(STARS)
    assert sum(type(c).__name__ == "CreateInvoiceLink" for c in payer.session.calls) == 1
    await payer.pre_checkout("inv-1", 160)
    await payer.pay_stars("inv-1", 160, "charge-1")
    await payer.pay_stars("inv-1", 160, "charge-1")  # Telegram re-sent the update
    delivered = [text for text in _replies(client) if "Твои видео" in text]
    assert len(delivered) == 1 and len(_links_in(delivered[0])) == 2
    assert len(await orders(sessionmaker, USER_ID)) == 1
    assert (await row(sessionmaker, 1)).status == "delivered"
    await client.say("/start")
    await client.tap("📂 Мой архив")
    archive = client.text().splitlines()[-2:]
    assert [line[:3] for line in archive] == ["2. ", "1. "]
    assert {line[3:] for line in archive} == set(_links_in(delivered[0]))


@respx.mock
async def test_cryptobot_payment_is_checked_and_delivers_once(
    client: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    fake = FakeCryptoBot()
    await _archive(sessionmaker, LINKS)
    await _open(client)
    await client.press("1 видео")
    await client.press(CRYPTO)
    assert client.text().startswith("Счёт: $1.")
    assert client.buttons() == ["💳 Перейти к оплате", "🔄 Проверить оплату", "Другой способ"]
    assert client.markup().inline_keyboard[0][0].url == "https://t.me/CryptoBot?start=IV1"
    await client.press("🔄 Проверить оплату")
    assert "ещё не поступила" in client.alerts()[-1] and await orders(sessionmaker, USER_ID) == []
    fake.statuses["1"] = "paid"
    check = client.callback_for("🔄 Проверить оплату")
    await client.press_data(check)
    got = _links_in(client.text())
    assert "Твои видео" in client.text() and len(got) == 1
    await client.press_data(check)  # an old button pressed again gives nothing twice
    await tick(bot, sessionmaker, config)
    assert len(await orders(sessionmaker, USER_ID)) == 1
    assert (await row(sessionmaker, 1)).status == "delivered"
    assert not [text for text in _replies(client) if got[0] in text]  # shown, never sent twice


@respx.mock
async def test_the_job_delivers_a_cryptobot_payment_nobody_checked(
    client: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    fake = FakeCryptoBot()
    await _archive(sessionmaker, LINKS)
    await _open(client)
    await client.press("1 видео")
    await client.press(CRYPTO)
    fake.statuses["1"] = "paid"
    await tick(bot, sessionmaker, config)
    await tick(bot, sessionmaker, config)
    delivered = [text for text in _replies(client) if _links_in(text)]
    assert len(delivered) == 1 and len(await orders(sessionmaker, USER_ID)) == 1


@respx.mock
async def test_a_closed_invoice_sends_the_buyer_back_to_the_payment_screen(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    FakeCryptoBot()
    await _archive(sessionmaker, LINKS)
    await _open(client)
    await client.press("1 видео")
    await client.press(CRYPTO)
    async with sessionmaker() as session:
        uow = Uow(session)
        found = await uow.invoices.get(1)
        assert found is not None
        found.status = "failed"
        await uow.commit()
    await client.press("🔄 Проверить оплату")
    assert client.text().startswith("Видео: 1\n⭐ 80 · 💲 $1")
    assert any("Срок счёта истёк" in text for text in client.alerts())


async def test_somebody_elses_invoice_cannot_be_checked(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS)
    await _open(client)
    await client.press_data("s:pay_check:999")
    assert "Счёт не найден" in client.alerts()[-1]
