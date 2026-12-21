"""«🎞 Пробники» on the screens of «🎬 Купить видео»: it opens the game with «ВИДЕО БЕСПЛАТНО»
(`?open=video`), for an admin too; a player sees it only while the game is open to them (there is
no list of the previews for a player any more); an admin always."""

from pathlib import Path

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter
from tests.handlers.test_games_screen import _only_wheel
from tests.handlers.test_video_chooser_skip import _sales
from tests.handlers.test_video_menu import _menu, _stock
from tests.webapp.samples_helpers import add_sample

URL = "https://games.test"
GAME_WINDOW = f"{URL}/next/?open=video"
LABEL = "🎞 Пробники"


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        webapp_url=URL,
        samples_dir=tmp_path / "samples",
    )


def _labels(client: Chatter) -> list[str]:
    return [b.text for row in client.markup().inline_keyboard for b in row]


def _page(client: Chatter) -> str | None:
    found = [b for row in client.markup().inline_keyboard for b in row if b.text == LABEL]
    return found[0].web_app.url if found and found[0].web_app else None


async def _catalog(client: Chatter, maker: async_sessionmaker) -> None:
    await _stock(maker)
    await _sales(maker, on=False)
    await _menu(client)


async def test_with_the_game_closed_a_player_sees_no_button(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await add_sample(sessionmaker, config.samples_dir, "clip")
    await _catalog(client, sessionmaker)
    assert LABEL not in _labels(client)


async def test_with_the_game_open_the_button_opens_the_game_window(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)  # no sample is needed: the window is about the wheel
    await _catalog(client, sessionmaker)
    labels = _labels(client)
    assert labels.index(LABEL) == len(labels) - 2  # right above «Назад»
    assert _page(client) == GAME_WINDOW


async def test_the_chooser_has_the_button_too(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    await _menu(client)  # premium sales are on: the chooser
    assert _labels(client)[2] == LABEL and _page(client) == GAME_WINDOW


async def test_without_the_mini_app_a_player_sees_no_button(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    config.webapp_url = ""
    await _only_wheel(sessionmaker)
    await _catalog(client, sessionmaker)
    assert LABEL not in _labels(client)


async def test_an_admin_goes_to_the_game_window_even_with_the_game_closed(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await Uow(session).settings.set(f"edit_mode:{ADMIN_ID}", "0")
        await session.commit()
    await _catalog(admin, sessionmaker)
    assert LABEL in _labels(admin) and _page(admin) == GAME_WINDOW


async def test_an_old_plain_button_lands_on_the_catalog(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _catalog(client, sessionmaker)
    await client.press_data("s:samples:0")
    assert "Выбери количество" in client.text()
