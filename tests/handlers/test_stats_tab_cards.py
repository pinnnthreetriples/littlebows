"""The pictures of «💰 Выручка», «🎬 Видео» and «🎮 Игры»: their numbers are those of the lists
under them, they follow the filters, and their bars by day add up to the period."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.services.cards.model import Card
from tests.handlers.harness import Chatter
from tests.handlers.test_stats_games import open_games, seed_plays
from tests.handlers.test_stats_games import pick as pick_game
from tests.handlers.test_stats_money import open_money, seed_payments
from tests.handlers.test_stats_money import pick as pick_money
from tests.handlers.test_stats_videos import open_videos, seed_orders


def _tiles(card: Card) -> dict[str, str]:
    return {tile.label: tile.value for tile in card.tiles}


def _rank(card: Card) -> dict[str, str]:
    (rank,) = card.ranks
    return {line.label: line.value for line in rank.lines}


async def test_the_revenue_card_is_the_list_s_numbers(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await open_money(admin)
    card = drawn[-1]
    tiles = _tiles(card)
    assert card.badge == "ВЫРУЧКА"
    assert tiles["Выручка"] == "120 Stars · $2.50"  # the refunded 160 is left out
    assert f"{tiles['Оплат']} оплат" in admin.text() and tiles["Возврат"] == "160 Stars"
    assert _rank(card) == {
        "Видео": "80 Stars",
        "Полный доступ": "$2.50",
        "Попытки": "40 Stars",
    }
    await pick_money(admin, "🎛 Тип", "🍀 Попытки")
    card = drawn[-1]
    assert _tiles(card)["Выручка"] == "40 Stars" and card.ranks == ()


async def test_the_revenue_bars_add_up_to_the_week(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await open_money(admin, "7 дней")
    (chart,) = drawn[-1].charts
    assert len(chart.days) == 7 and sum(chart.values) == 120


async def test_the_videos_card_is_the_list_s_numbers(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    await seed_orders(sessionmaker)
    await open_videos(admin)
    card = drawn[-1]
    tiles = _tiles(card)
    assert card.badge == "ВИДЕО"
    assert f"{tiles['Выдано видео']} видео" in admin.text()
    assert (tiles["Покупки"], tiles["Призы"]) == ("2", "1")
    assert _rank(card) == {"Покупки": "2", "Призы игр": "1", "Подарки": "3"}
    await admin.press("🎛 Источник: Все")
    await admin.press("🎁 Подарки")
    assert _tiles(drawn[-1])["Выдано видео"] == "3" and drawn[-1].ranks == ()


async def test_the_games_card_is_the_list_s_numbers(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await open_games(admin)
    card = drawn[-1]
    tiles = _tiles(card)
    assert card.badge == "ИГРЫ"
    assert (tiles["Игр"], tiles["Бесплатные"], tiles["За попытки"]) == ("5", "2", "3")
    assert _rank(card) == {"Колесо фортуны": "3", "Кости": "1", "Сапёр": "1"}
    await pick_game(admin, "🎮 Игра", "Колесо фортуны")
    assert _tiles(drawn[-1])["Игр"] == "3" and drawn[-1].ranks == ()


async def test_the_games_bars_split_free_plays_from_plays_on_tries(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await open_games(admin, "7 дней")
    free, tries = drawn[-1].charts
    assert (sum(free.values), sum(tries.values)) == (3, 3)
    assert (free.tone, tries.tone) == ("mint", "gold")
    await pick_game(admin, "🎛 Тип", "🎟 За попытки")
    (only,) = drawn[-1].charts
    assert only.label == "За попытки по дням" and sum(only.values) == 3
