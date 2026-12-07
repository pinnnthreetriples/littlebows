"""The pictures over the lists of the statistics (revenue, videos, games, new and active people,
promo codes): their numbers are those of the lists under them, they follow the filters, and
their bars by day add up to the period."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.services.cards.model import Card
from tests.handlers.harness import Chatter
from tests.handlers.test_stats_games import open_games, seed_plays
from tests.handlers.test_stats_games import pick as pick_game
from tests.handlers.test_stats_money import open_money, seed_payments
from tests.handlers.test_stats_money import pick as pick_money
from tests.handlers.test_stats_people import open_list, seed_people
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
    tiles = _tiles(card)
    assert tiles["Выручка"] == "40 Stars" and card.ranks == ()
    assert tiles["Куплено попыток"] == "1" and "Возврат" not in tiles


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


async def test_the_new_people_card_splits_the_tags(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    await seed_people(sessionmaker)
    await open_list(admin, "👥 Новые", "7 дней")
    card = drawn[-1]
    assert card.badge == "НОВЫЕ"
    assert _tiles(card) == {"Новые": "2", "С меткой": "1", "Без метки": "1"}
    assert _rank(card) == {"vk": "1", "без метки": "1"}
    (chart,) = card.charts
    assert sum(chart.values) == 2


async def test_the_active_card_tells_who_played_paid_and_is_new(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    await seed_people(sessionmaker)
    await open_list(admin, "🔥 Активные")
    tiles = _tiles(drawn[-1])
    assert tiles == {"Активные": "3", "Играли": "2", "Платили": "2", "Новых": "1"}
    assert f"\n{tiles['Активные']} человека" in admin.text()


async def test_the_promo_card_ranks_the_codes(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    await seed_people(sessionmaker)
    await open_list(admin, "🏷 Промокоды", "Всего")
    card = drawn[-1]
    assert _tiles(card) == {"Использований": "3", "Людей": "3", "Кодов": "2"}
    assert _rank(card) == {"SALE": "2", "OTHER": "1"}
    assert sum(card.charts[0].values) == 2  # the use 50 days ago is before the last 30 days
