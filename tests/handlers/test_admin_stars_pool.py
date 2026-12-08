"""«💳 Оплата» → «🔄 Обойма ботов для звёзд»: the owner sets the limit and fills the pool."""

from collections.abc import AsyncIterator
from datetime import timedelta

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin.common import adm
from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services import stars_pool
from shop_bot.services.lifetime import utc_now
from shop_bot.services.stars_bot import POOL, StarsBot
from shop_bot.services.stars_pool import LIMIT, Spare, dump
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession

SPARE = "3:spare"  # noqa: S105 - fake test tokens
CURRENT = "2:stars"  # noqa: S105
HELPER = 77
PATH = ["⚙️ Настройки", "💳 Оплата", "🔄 Обойма ботов для звёзд"]


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


@pytest.fixture
def made() -> list[Bot]:
    return []


@pytest.fixture
def stars(made: list[Bot]) -> StarsBot:
    def make(token: str) -> Bot:
        made.append(Bot(token, session=RecordingSession()))
        return made[-1]

    return StarsBot(make=make, bot=make(CURRENT))


@pytest.fixture
def dp(config: Settings, sessionmaker: async_sessionmaker, stars: StarsBot):
    return build_dispatcher(config, sessionmaker, stars)


@pytest.fixture(autouse=True)
async def _close_bots(made: list[Bot]) -> AsyncIterator[None]:
    yield
    for bot in made:
        await bot.session.close()


async def _open(admin: Chatter) -> None:
    await admin.say("/admin")
    for step in PATH:
        await admin.press(step)


async def _pool(sessionmaker: async_sessionmaker) -> list[Spare]:
    async with sessionmaker() as session:
        return await stars_pool.spares(Uow(session))


async def test_an_empty_pool_shows_the_current_bot_and_no_limit(admin: Chatter) -> None:
    await _open(admin)
    text = admin.text()
    assert "Лимит на одного бота: выключен" in text
    assert "Сейчас принимает: @shop_test_bot — 0 ⭐" in text
    assert "В обойме (0):\nпусто" in text


async def test_the_limit_is_set_by_a_number(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await admin.press("✏️ Лимит: выключен")
    await admin.say("10 000")
    assert "✅ Лимит сохранён" in admin.text()
    assert "Лимит на одного бота: 10 000 ⭐" in admin.text()
    assert "@shop_test_bot — 0 из 10 000 ⭐" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(LIMIT) == "10000"


async def test_a_limit_that_is_not_a_number_is_refused(admin: Chatter) -> None:
    await _open(admin)
    await admin.press("✏️ Лимит: выключен")
    await admin.say("много")
    assert "Нужно целое число звёзд" in admin.text()


async def test_a_token_adds_the_bot_and_never_stays_in_the_chat(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await admin.press("➕ Добавить бота")
    await admin.say(SPARE, message_id=77)
    assert "✅ @shop_test_bot добавлен в обойму" in admin.text()
    assert "1. @shop_test_bot — свободен, ещё не работал" in admin.text()
    assert SPARE not in admin.text()
    deleted = [c.message_id for c in admin.session.calls if type(c).__name__ == "DeleteMessage"]
    assert 77 in deleted
    assert [s.token for s in await _pool(sessionmaker)] == [SPARE]


async def test_the_bot_taking_payments_now_cannot_be_added_as_a_spare(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await admin.press("➕ Добавить бота")
    await admin.say(CURRENT)
    assert "уже подключён" in admin.text()
    assert await _pool(sessionmaker) == []


async def test_a_waiting_bot_shows_its_stars_and_is_removed_after_a_question(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        full = Spare(SPARE, "full_bot", utc_now() - timedelta(days=1), 10200)
        rested = Spare("4:rested", "rested_bot", utc_now() - timedelta(days=30), 9000)
        await uow.settings.set(POOL, dump([full, rested]))
        await uow.commit()
    await _open(admin)
    assert "1. @full_bot — ждёт, 10 200 ⭐, вывод с " in admin.text()
    assert "2. @rested_bot — свободен, 9 000 ⭐ можно вывести" in admin.text()
    await admin.press("🗑 Убрать 1. @full_bot")
    assert "Убрать бота из обоймы?" in admin.text()
    assert [s.name for s in await _pool(sessionmaker)] == ["full_bot", "rested_bot"]
    await admin.press("🗑 Да, убрать")
    assert "✅ Бот убран из обоймы" in admin.text()
    assert [s.name for s in await _pool(sessionmaker)] == ["rested_bot"]


async def test_a_spare_connected_by_hand_leaves_the_pool(
    admin: Chatter, sessionmaker: async_sessionmaker, stars: StarsBot
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(POOL, dump([Spare(SPARE, "spare_bot"), Spare("4:other", "other")]))
        await uow.commit()
    await admin.say("/admin")
    for step in PATH[:2]:
        await admin.press(step)
    await admin.press("🔑 Сменить бота для звёзд")
    await admin.say(SPARE)
    assert stars.bot is not None and stars.bot.token == SPARE
    assert [s.name for s in await _pool(sessionmaker)] == ["other"]


async def test_a_helper_admin_neither_sees_nor_opens_the_pool(dp, bot: Bot) -> None:
    assert isinstance(bot.session, RecordingSession)
    helper = Chatter(dp, bot, bot.session, HELPER)
    await helper.say("/admin")
    for step in PATH[:2]:
        await helper.press(step)
    assert PATH[2] not in helper.buttons()
    await helper.press_data(adm("starspool"))
    assert helper.alerts()[-1] == "Обойму ботов для звёзд меняет только главный админ."
