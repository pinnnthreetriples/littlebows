"""A discount won in a game, in the chat: the Mini App's count buttons open the payment of that
count (/start videos_<count>), the chat's own count buttons do the same, and the owner makes such
a prize and sees it in the game's card and in the list of plays."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin import stats_games
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.list_rows import PlayRow, Who
from shop_bot.repos.uow import Uow
from shop_bot.services.game_discount import grant
from shop_bot.services.lifetime import utc_now
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter
from tests.webapp.conftest import make_room


@pytest.fixture
def config() -> Settings:
    """CryptoBot is on, so there is a way to pay and the payment screen opens."""
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


@pytest.fixture(autouse=True)
async def _archive(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        await Uow(session).videos.add_links([f"https://mega.nz/{n}" for n in range(10)])
        await session.commit()


async def _won(maker: async_sessionmaker, percent: int = 25) -> None:
    """The client has a discount he won in the wheel just now."""
    async with maker() as session:
        uow = Uow(session)
        if await uow.users.get(USER_ID) is None:
            uow.add(User(id=USER_ID, first_name="Тест", lang="ru"))
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        played = GamePlay(
            user_id=USER_ID, game_id=wheel.id, request_id="won-1", discount_pct=percent, free=False
        )
        uow.add(played)
        await uow.flush()
        await grant(uow, played, percent, utc_now())
        await uow.commit()


async def test_a_count_link_opens_the_payment_of_that_count_with_the_discount(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    await _won(sessionmaker)
    await client.say("/start videos_5")
    assert client.text().startswith("Видео: 5\n")
    assert "$3.75" in client.text() and "25%" in client.text()  # 5 × $1 less a quarter
    await client.say("/start videos")
    assert client.text().startswith("🎬 Купить видео")
    await client.say("/start videos_0")  # no count: the catalog
    assert client.text().startswith("🎬 Купить видео")


async def test_a_count_that_cannot_be_bought_and_a_broken_link_do_no_harm(
    client: Chatter,
) -> None:
    await client.say("/start")
    await client.say("/start videos_999")
    assert "от 1 до 50" in " ".join([client.text(), *client.alerts()])
    for broken in ("/start videos_", "/start videos_5x", "/start videos_1234567"):
        await client.say(broken)
        assert not client.text().startswith("Видео:")


async def test_a_new_person_picks_the_language_first(client: Chatter) -> None:
    client.auto_lang = None
    await client.say("/start videos_5")
    assert "🇷🇺 Русский" in client.buttons()


async def test_the_chat_screen_of_the_discount_buys_a_count_in_one_tap(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    await _won(sessionmaker)
    await client.press_data(SysCb(name="game_discount").pack())
    assert client.text().startswith("🎉 Тест, тебе выпала скидка 25%!")
    assert client.buttons()[0] == "🔥 5 видео — 300⭐ вместо 400⭐"
    assert client.buttons()[-1] == "✍️ Своё количество"
    await client.press("🔥 5 видео")
    assert client.text().startswith("Видео: 5\n") and "$3.75" in client.text()


async def test_the_owner_adds_a_discount_prize_and_reads_it(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await make_room(sessionmaker)  # a discount is a new kind of prize: it needs a sector
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press("✅ Колесо фортуны")
    await admin.press("➕ Приз")
    assert "«скидка 25»" in admin.text()
    await admin.say("скидка 95")
    assert "от 1 до 90" in admin.text()
    await admin.say("скидка 25")
    assert "Приз: скидка 25%. Какой у него вес?" in admin.text()
    await admin.say("8")
    line = next(b for b in admin.buttons() if b.startswith("Скидка 25% · вес 8"))
    await admin.press(line)
    assert admin.text().startswith("🎁 Скидка 25% · вес 8")
    await admin.press("✏️ Приз")
    assert "Сейчас: скидка 25%" in admin.text()
    await admin.say("50%")
    assert admin.text().startswith("🎁 Скидка 50% · вес 8")
    await admin.press("✏️ Приз")
    await admin.say("0")  # an empty prize again: the discount is gone
    async with sessionmaker() as session:
        games = Uow(session).games
        wheel = await games.game_by_kind("wheel")
        assert wheel is not None
        last = (await games.prizes((await games.main_tier()).id))[-1]
        assert (last.discount_pct, last.videos_count, last.weight) == (0, 0, 8)


async def test_the_games_card_counts_the_discounts_it_gave(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press("✅ Колесо фортуны")
    assert "Скидок выиграно" not in admin.text()  # nothing to say yet: no line
    await _won(sessionmaker)
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press("✅ Колесо фортуны")
    assert "Скидок выиграно: 1, использовано при покупке: 0." in admin.text()


def test_a_play_that_won_a_discount_is_not_listed_as_empty() -> None:
    at = datetime(2026, 11, 14, 9, 44, tzinfo=UTC).replace(tzinfo=None)
    row = PlayRow(Who(1, "nick", "Имя"), at, "Колесо фортуны", True, 0, 0, None, 25)
    line = stats_games.play_line(row, ZoneInfo("Europe/Moscow"))
    assert line == "🆓 Колесо фортуны 🏷 25% 👤 @nick 🕐 14.11 12:44"
    assert "🏷 скидка" in stats_games.LEGEND
