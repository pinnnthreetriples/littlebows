"""«🎬 Купить видео»: choosing a count, paying from the balance or with stars, «Мои видео»."""

from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.main import build_dispatcher, build_stars_dispatcher
from shop_bot.repos.uow import Uow
from tests.handlers.harness import (
    ADMIN_ID,
    INVOICE_LINK,
    TEST_TOKEN,
    USER_ID,
    Chatter,
    RecordingSession,
)

STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token
LINKS = [f"https://mega.nz/file/v{n}#key" for n in range(1, 4)]


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        stars_bot_token=STARS_TOKEN,
    )


@pytest.fixture
async def stars_bot() -> AsyncIterator[Bot]:
    bot = Bot(STARS_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def dp(config: Settings, sessionmaker: async_sessionmaker, stars_bot: Bot):
    return build_dispatcher(config, sessionmaker, stars_bot)


@pytest.fixture
def payer(config: Settings, sessionmaker: async_sessionmaker, bot: Bot, stars_bot: Bot) -> Chatter:
    assert isinstance(stars_bot.session, RecordingSession)
    stars_dp = build_stars_dispatcher(config, sessionmaker, bot)
    return Chatter(stars_dp, stars_bot, stars_bot.session, USER_ID)


async def _archive(maker: async_sessionmaker, links: list[str], balance: int = 0) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.videos.add_links(links)
        await uow.users.touch(USER_ID, "tester", "Тест", None)
        if balance:
            await uow.users.add_balance(USER_ID, balance, kind="admin")
        await uow.commit()


async def _balance(maker: async_sessionmaker) -> int:
    async with maker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None
        return user.balance_cents


async def _open(client: Chatter) -> None:
    await client.say("/start")
    await client.press("🎬 Купить видео")


async def test_the_screen_offers_the_counts_and_a_custom_one(client: Chatter) -> None:
    await _open(client)
    assert client.text().startswith("🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.")
    assert client.buttons() == ["1 видео", "5 видео", "✍️ Своё количество", "Назад"]
    rows = client.markup().inline_keyboard
    assert [len(row) for row in rows[:2]] == [2, 1]
    assert rows[1][0].style == "success"


async def test_an_empty_archive_sells_nothing(client: Chatter) -> None:
    await _open(client)
    await client.press("1 видео")
    assert "Видео пока нет в наличии" in client.alerts()[-1]


async def test_buying_from_the_balance_gives_new_videos_first(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS, balance=1000)
    await _open(client)
    await client.press("1 видео")
    assert client.text().startswith("🎬 Видео: 1\n💰 Сумма: $1\n\nПосле оплаты выдача")
    assert client.buttons() == ["⭐ Оплатить звёздами", "💰 Оплатить с баланса", "Назад"]
    await client.press("💰 Оплатить с баланса")
    assert LINKS[0] in client.text() and "Ваши видео" in client.text()
    await _open(client)
    await client.press("✍️ Своё количество")
    assert "От 1 до 50." in client.text()
    await client.say("3")
    assert "🎬 Видео: 3" in client.text() and "$3" in client.text()
    await client.press("💰 Оплатить с баланса")
    # Two new videos first, then the one this buyer got longest ago.
    got = [line for line in client.text().splitlines() if line.startswith("https://")]
    assert got == [LINKS[1], LINKS[2], LINKS[0]]
    assert await _balance(sessionmaker) == 600


async def test_a_short_balance_offers_only_stars(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS, balance=50)
    await _open(client)
    await client.press("5 видео")
    assert client.buttons() == ["⭐ Оплатить звёздами", "Назад"]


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


def _replies(client: Chatter) -> list[str]:
    return [c.text or "" for c in client.session.calls if type(c).__name__ == "SendMessage"]


async def test_stars_payment_delivers_the_videos_by_itself(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS)
    await _open(client)
    await client.press("✍️ Своё количество")
    await client.say("2")
    await client.press("⭐ Оплатить звёздами")
    assert client.text().startswith("Счёт на $2 — 154 ⭐.")
    assert client.markup().inline_keyboard[0][0].url == INVOICE_LINK
    invoice = [c for c in payer.session.calls if type(c).__name__ == "CreateInvoiceLink"][-1]
    assert invoice.title == "Видео: 2" and invoice.payload == "topup-1"
    await payer.pre_checkout("topup-1", 154)
    await payer.pay_stars("topup-1", 154, "charge-1")
    await payer.pay_stars("topup-1", 154, "charge-1")  # Telegram re-sent the update
    delivered = [text for text in _replies(client) if "Ваши видео" in text]
    assert len(delivered) == 1 and LINKS[0] in delivered[0] and LINKS[1] in delivered[0]
    assert await _balance(sessionmaker) == 0
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("🎬 Мои видео")
    assert client.text().endswith(f"{LINKS[1]}\n{LINKS[0]}")


async def test_my_videos_is_empty_before_a_purchase(client: Chatter) -> None:
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("🎬 Мои видео")
    assert "Вы ещё не покупали видео." in client.text()


async def test_stars_paid_after_the_archive_emptied_stay_on_the_balance(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _archive(sessionmaker, LINKS[:1])
    await _open(client)
    await client.press("1 видео")
    await client.press("⭐ Оплатить звёздами")
    async with sessionmaker() as session:
        await Uow(session).videos.remove_links(LINKS)
        await session.commit()
    await payer.pay_stars("topup-1", 77, "charge-1")
    assert any("Не удалось выдать видео" in text for text in _replies(client))
    assert await _balance(sessionmaker) == 100
