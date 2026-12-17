"""The one address of every players' «Играть» (new_game.games_url) and the newbie's messages that
carry it."""

from datetime import timedelta

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.visits import SectionVisit
from shop_bot.repos.uow import Uow
from shop_bot.services.games import new_game
from tests.game_entries_state import NEW, STATES, URL, set_games
from tests.unit.pings_fakes import NEWBIE, T0, Clock, first_button, newbie, texts, tick
from tests.unit.pings_fakes import bot as bot
from tests.unit.pings_fakes import clock as clock


@STATES
async def test_games_url(uow: Uow, switch: bool, wheel: bool, expected: str) -> None:
    await set_games(uow, switch, wheel)
    assert await new_game.games_url(uow, URL) == expected
    assert await new_game.games_url(uow, URL, is_admin=True) == NEW  # an admin always enters
    assert await new_game.games_url(uow, "", is_admin=True) == ""  # no address: nothing to open


async def test_a_trailing_slash_of_the_address_is_not_doubled(uow: Uow) -> None:
    await set_games(uow, True, True)
    assert await new_game.games_url(uow, f"{URL}/") == f"{URL}/next/"


@STATES
async def test_the_newbie_free_try_message(
    uow: Uow, bot: Bot, clock: Clock, switch: bool, wheel: bool, expected: str
) -> None:
    await newbie(uow)
    await set_games(uow, switch, wheel)
    uow.add(SectionVisit(user_id=NEWBIE, section="games", first_at=T0 + timedelta(minutes=3)))
    await uow.commit()
    clock.at(8)
    await tick(uow, bot, Settings(bot_token=bot.token, webapp_url=URL))
    if not expected:  # closed: no message about a try that waits nowhere
        assert texts(bot) == []
        return
    assert texts(bot) == ["Аня, тебя ждёт бесплатная попытка 🎁"]
    button = first_button(bot, 0)
    assert button.web_app is not None and button.web_app.url == expected
