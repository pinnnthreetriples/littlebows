"""«🎞 Пробники» on the screens of «🎬 Купить видео»: a player sees it once a sample is shown and
the Mini App is there; an admin always. While the game is closed to players, and for an admin, it
opens the samples' page; a player with the game open goes into the game, where «ВИДЕО БЕСПЛАТНО»
calls them to the wheel."""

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
PAGE = f"{URL}/next/?p=samples"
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


async def test_no_shown_sample_no_button_for_a_player(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await add_sample(sessionmaker, config.samples_dir, "draft", visible=False)
    await _catalog(client, sessionmaker)
    assert LABEL not in _labels(client)


async def test_a_shown_sample_brings_the_button_that_opens_the_page(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await add_sample(sessionmaker, config.samples_dir, "clip")
    await _catalog(client, sessionmaker)
    labels = _labels(client)
    assert labels.index(LABEL) == len(labels) - 2  # right above «Назад»
    assert _page(client) == PAGE


async def test_the_chooser_has_the_button_too(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await add_sample(sessionmaker, config.samples_dir, "clip")
    await _menu(client)  # premium sales are on: the chooser
    assert _labels(client)[2] == LABEL and _page(client) == PAGE


async def test_without_the_mini_app_a_player_sees_no_button(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    config.webapp_url = ""
    await add_sample(sessionmaker, config.samples_dir, "clip")
    await _catalog(client, sessionmaker)
    assert LABEL not in _labels(client)


async def test_an_admin_sees_the_button_without_samples(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await Uow(session).settings.set(f"edit_mode:{ADMIN_ID}", "0")
        await session.commit()
    await _catalog(admin, sessionmaker)
    assert LABEL in _labels(admin) and _page(admin) == PAGE


async def test_an_old_plain_button_lands_on_the_catalog(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _catalog(client, sessionmaker)
    await client.press_data("s:samples:0")
    assert "Выбери количество" in client.text()


async def test_with_the_game_open_a_player_goes_to_the_game_window(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _only_wheel(sessionmaker)
    await add_sample(sessionmaker, config.samples_dir, "clip")
    await _catalog(client, sessionmaker)
    assert _page(client) == GAME_WINDOW


async def test_with_the_game_open_an_admin_keeps_the_page(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set(f"edit_mode:{ADMIN_ID}", "0")
        await session.commit()
    await _catalog(admin, sessionmaker)
    assert _page(admin) == PAGE
