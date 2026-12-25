"""The plays of a game that is gone (its row stays for them): the statistics count them and name the
game in the list, while no screen offers the game itself."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.game_ask import game_cb
from shop_bot.repos.uow import Uow
from tests.gone_game import TITLE, gone_game
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import add_play, add_user, ago, line_count
from tests.handlers.test_stats_games import open_games


async def _kept(maker: async_sessionmaker) -> int:
    async with maker() as s:
        game_id = await gone_game(Uow(s))
        add_user(s, 1, "p1")
        await add_play(s, 1, ago(minutes=2), game_id=game_id, videos=2)
        await add_play(s, 1, ago(minutes=1), free=False)
        await s.commit()
    return game_id


async def test_its_old_plays_stay_in_the_list_and_in_the_totals(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _kept(sessionmaker)
    await open_games(admin)
    assert "2 игры 👥 1 игрок" in admin.text() and line_count(admin) == 2
    assert f"🆓 {TITLE} 🎬 2 👤 @p1 🕐 " in admin.text()
    await admin.press("🎮 Игра")
    assert "Сапёр" in admin.buttons() and TITLE not in admin.buttons()


async def test_the_games_screen_does_not_offer_it(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    game_id = await _kept(sessionmaker)
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    assert "✅ Сапёр · 0 игр" in admin.buttons()
    assert not [label for label in admin.buttons() if TITLE in label]
    await admin.press_data(game_cb("toggle", game_id))  # a button of an old message
    async with sessionmaker() as s:
        game = await Uow(s).games.game(game_id)
        assert game is not None and game.enabled
