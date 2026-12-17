"""The welcome a new user sees once, right after picking the language."""

import pytest
from aiogram.types import ReplyKeyboardMarkup
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.handlers.ui import MENU_NOTE
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import utf16_len
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter

URL = "https://games.test"
GREETING = "👋 Привет, Тест!"
BODY = "Здесь закрытый архив приватных видео. В Колесе удачи можно выиграть видео бесплатно"
MAIN = "Выбери раздел в меню внизу."
PLAY, TO_MENU = "🎁 Крутить бесплатно", "В меню"


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), webapp_url=URL)


async def _start(client: Chatter, language: str = "🇷🇺 Русский") -> None:
    """/start and the language pick by hand: the harness would also leave the welcome."""
    client.auto_lang = None
    await client.say("/start")
    await client.press(language)


async def _make_playable(maker: async_sessionmaker) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.videos.add_links([f"https://mega.nz/{n}" for n in range(3)])
        for game in await uow.games.games():
            game.enabled = game.kind == "wheel"
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        tier = await uow.games.main_tier()
        for old in await uow.games.prizes(tier.id):
            await uow.games.delete_prize(old.id)
        await uow.games.add_prize(tier.id, 1)
        await uow.settings.set("new_games_enabled", "1")
        await uow.commit()


def _web_apps(client: Chatter) -> list[tuple[str, str]]:
    return [
        (b.text, b.web_app.url)
        for row in client.markup().inline_keyboard
        for b in row
        if b.web_app is not None
    ]


def _welcomes(client: Chatter) -> int:
    return sum(
        1 for c in client.session.calls if (getattr(c, "text", None) or "").startswith(GREETING)
    )


async def test_a_new_user_sees_the_welcome_with_their_name_after_the_language(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _make_playable(sessionmaker)
    await _start(client)
    assert client.text().startswith(f"{GREETING}\n\n{BODY}")
    assert client.buttons() == [PLAY, TO_MENU]
    assert _web_apps(client) == [(PLAY, f"{URL}/next/")]
    assert _welcomes(client) == 1


async def test_the_name_in_the_greeting_is_bold_italic(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _make_playable(sessionmaker)
    await _start(client)
    welcome = next(
        c for c in client.session.calls if (getattr(c, "text", None) or "").startswith(GREETING)
    )
    marks = {(e.type, e.offset, e.length) for e in welcome.entities or []}
    at = utf16_len("👋 Привет, ")
    assert {("bold", at, 4), ("italic", at, 4)} <= marks  # «Тест»


async def test_the_menu_keyboard_follows_the_welcome_without_a_second_welcome(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _make_playable(sessionmaker)
    await _start(client)
    notes = [
        c
        for c in client.session.calls
        if getattr(c, "text", None) == MENU_NOTE and isinstance(c.reply_markup, ReplyKeyboardMarkup)
    ]
    assert len(notes) == 1
    assert client.menu()[0] == ["🎬 Купить видео", "🍀 Зона удачи"]
    assert _welcomes(client) == 1


async def test_the_menu_button_leads_to_the_main_screen(client: Chatter) -> None:
    await _start(client)
    await client.press(TO_MENU)
    assert client.text() == MAIN


async def test_without_a_playable_game_there_is_only_the_menu_button(client: Chatter) -> None:
    await _start(client)  # the archive is empty: nothing to win
    assert client.text().startswith(GREETING)
    assert client.buttons() == [TO_MENU]


@pytest.mark.parametrize("config", [Settings(bot_token=TEST_TOKEN, webapp_url="")])
async def test_without_the_address_even_a_playable_game_gives_no_play_button(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _make_playable(sessionmaker)
    await _start(client)
    assert client.buttons() == [TO_MENU]


async def test_it_is_shown_once_in_the_account_life(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _start(client)
    assert client.text().startswith(GREETING)
    await client.say("/start")  # picks the language again
    await client.press("🇷🇺 Русский")
    assert client.text() == MAIN
    await client.tap("🌐 Язык")
    await client.press("🇷🇺 Русский")
    assert client.text() == MAIN
    assert _welcomes(client) == 1
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.welcomed


async def test_a_user_who_was_already_welcomed_never_sees_it(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=USER_ID, first_name="Тест", lang="ru", welcomed=True))
        await session.commit()
    await _start(client)
    assert client.text() == MAIN
    assert _welcomes(client) == 0


async def test_an_admin_gets_it_like_everyone(admin: Chatter) -> None:
    await _start(admin)
    assert admin.text().startswith(GREETING)


async def test_a_user_without_a_name_is_greeted_without_it(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    client.auto_lang = None
    await client.say("/start")
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None
        user.first_name = ""
        await session.commit()
    await client.press("🇷🇺 Русский")
    assert client.text().startswith("👋 Привет!\n\n")


async def test_the_welcome_is_spoken_in_the_chosen_language(client: Chatter) -> None:
    await _start(client, "🇬🇧 English")
    assert client.text().startswith("👋 Hi, Тест!")
    assert client.buttons()[-1] == "Menu"
