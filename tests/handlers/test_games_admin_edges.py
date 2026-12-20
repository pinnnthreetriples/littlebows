"""«🍀 Зона удачи»: a wrong price is refused, a deleted prize's old button says so."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.game_ask import prize_cb
from tests.handlers.harness import Chatter
from tests.handlers.test_games_admin import _archive, _open_games

__all__ = ["_archive"]  # the archive fixture of the games' admin tests, used here too


async def test_a_price_in_dollars_that_is_not_a_sum_is_refused(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_games(admin)
    await admin.press("💲 Цена попытки")
    await admin.say("три доллара")
    assert "Нужна сумма в долларах" in admin.text()
    await admin.say("1000000")
    assert "Нужна сумма в долларах" in admin.text()
    await admin.say("$2")
    assert "💲 Цена попытки: $2" in admin.buttons()


async def test_the_button_of_a_deleted_prize_says_it_is_gone(admin: Chatter) -> None:
    await _open_games(admin)
    await admin.press_data(prize_cb("item", 999_999))
    assert "Приз не найден." in admin.alerts()[-1]
