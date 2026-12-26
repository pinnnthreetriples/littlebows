"""«📊 Статистика → 🎮 Игры → 📈 …»: the owner's report on the wheel, «Сапёр» and the secret room."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import Game
from shop_bot.db.models.play_draws import GameRefusal
from shop_bot.handlers.admin import game_report_text as words
from shop_bot.handlers.admin import room_report_text as room_words
from shop_bot.handlers.admin.stats import midnight
from shop_bot.repos.play_stats import Videos
from shop_bot.repos.uow import Uow
from shop_bot.services.cards.model import Card
from shop_bot.services.games.plan import Due
from shop_bot.services.games.play_report import ALL, Back, Figures, Side
from shop_bot.services.games.room_report import RoomFigures
from tests.handlers.harness import ADMIN_ID, Chatter
from tests.handlers.stats_data import TZ, add_user, ago, assert_short
from tests.handlers.test_stats_games import open_games
from tests.play_history import config as add_config
from tests.play_history import keys, played, pool, prize, room, spun


async def _games(session: AsyncSession) -> tuple[Game, Game]:
    games = Uow(session).games
    wheel, mines = [await games.game_by_kind(kind) for kind in ("wheel", "mines")]
    assert wheel is not None and mines is not None
    return wheel, mines


@pytest.fixture
async def seeded(sessionmaker: async_sessionmaker) -> None:
    """Many bought plays of the wheel by two settings, one play of «Сапёр», spins of the room."""
    async with sessionmaker() as s:
        wheel, mines = await _games(s)
        add_user(s, 1, "p1")
        add_user(s, ADMIN_ID)
        old = await add_config(s, pool(prize(1, 1), prize(3)))
        new = await add_config(s, pool(prize(1, 1, paid=3), prize(3)))
        for n in range(80):
            await played(s, wheel, 1, ago(days=3), old, 1 if n % 2 else 3)
        for n in range(120):
            await played(s, wheel, 1, ago(hours=2), new, 1 if n % 4 else 3)
        await played(s, wheel, ADMIN_ID, ago(hours=1), new, 1)
        await played(s, mines, 1, ago(hours=1), new, 1, source="free", hats="48", capped="budget")
        s.add(keys(1, 30, "opening"))
        await s.flush()
        sectors = [
            await add_config(s, room((1, 10, 1), (2, stars, 1), cap=20)) for stars in (30, 50)
        ]
        for n in range(20):
            await spun(s, 1, ago(days=2), sectors[0], (10, 30)[n % 2])
        for n in range(20):
            await spun(s, 1, ago(hours=1), sectors[1], (10, 50)[n % 2], limited=n % 4 == 0)
        today = datetime.now(UTC).astimezone(TZ).date().isoformat()
        s.add(GameRefusal(day=today, game="mines", reason="no_tries", count=4))
        s.add(GameRefusal(day=today, game="room", reason="no_keys", count=2))
        await s.commit()


@pytest.mark.usefixtures("seeded")
async def test_the_wheel_says_the_conclusion_first(admin: Chatter, drawn: list[Card]) -> None:
    await open_games(admin, "7 дней")
    await admin.press("📈 Колесо")
    text = admin.text()
    assert text.startswith("📈 Колесо 📅 7 дней\n\nКупленная попытка возвращает 130% цены, должна")
    assert "Разница в пределах случайности." in text and "Призы выпадают так, как должны." in text
    assert "200 игр, 1 игрок\n• Купленные: 200, с выигрышем 65%" in text  # without the admin's
    card = drawn[-1]
    tiles = {tile.label: tile.value for tile in card.tiles}
    assert card.badge == "КОЛЕСО" and tiles["Купленная попытка возвращает"] == "130%"
    assert (tiles["Игр"], tiles["С призом"]) == ("200", "65%")
    (rank,) = card.ranks
    assert {line.label: line.value for line in rank.lines} == {
        **{"1 видео": "130 / 130", "пусто": "70 / 70"}
    }
    assert sum(card.charts[0].values) == 200
    assert_short(admin)
    await admin.press("📄 Текстом")
    assert "Купленная попытка" in admin.text() and "🖼 Картинкой" in admin.buttons()


@pytest.mark.usefixtures("seeded")
async def test_every_screen_is_three_presses_from_the_statistics(admin: Chatter) -> None:
    """«🎮 Игры», the game, the screen: each question has its answer there."""
    for game, screen, answer in (
        ("Колесо", "🎁 Призы", "• 1 видео: 130, ждали 130 ±"),
        ("Колесо", "👥 Игроки", "• Купленные: 1"),
        ("Колесо", "🔀 До и после", "• 1 видео, купленные: вес 1 (50%) → 3 (75%)"),
        ("Колесо", "🚫 Отказы", "• отказов не было"),
        ("Сапёр", "👥 Игроки", "Шляп открывают в среднем: 2. С какой начинают:\n0%"),
        ("Сапёр", "🚫 Отказы", "• нет попыток: 4"),
        ("Сапёр", "🚫 Отказы", "• недельный запас видео на всех: 1"),
        ("Ключи", "🎁 Секторы", "• 10 ⭐: 20, ждали 22 ±"),
        ("Ключи", "🔑 Откуда ключи", "• старые ключи, до начала учёта: 30\n• неизвестно: 10"),
        ("Ключи", "🔀 До и после", "• сектор 50 ⭐: вес нет → 1 (50%)"),
        ("Ключи", "🚫 Отказы", "• нет ключей: 2"),
    ):
        await open_games(admin, "7 дней")
        await admin.press(f"📈 {game}")
        await admin.press(screen)
        assert answer in admin.text(), (game, screen, admin.text())
        assert "без игр админов" in admin.text()
        assert_short(admin)


@pytest.mark.usefixtures("seeded")
async def test_before_and_after_an_edit(admin: Chatter) -> None:
    await open_games(admin, "7 дней")
    await admin.press("📈 Колесо")
    await admin.press("🔀 До и после")
    text = admin.text()
    assert "Правка 1 из 1" in text
    assert "До: 80 игр, с выигрышем 50%" in text and "После: 120 игр, с выигрышем 75%" in text
    assert text.count("попытка возвращает") == 2
    assert "Случай такую разницу не объясняет." in text
    await admin.press("Ключи")  # the same screen of the other game
    assert "Правка 1 из 1" in admin.text() and "ключ даёт: 20 ⭐" in admin.text()
    await admin.press("⬅️ К отчёту")
    assert "Ключ даёт" in admin.text()
    await admin.press("⬅️ Назад")
    assert admin.text().startswith("🎮 Игры 📅 7 дней")


@pytest.mark.usefixtures("seeded")
async def test_the_kinds_of_try_and_the_other_periods(admin: Chatter) -> None:
    await open_games(admin, "Всего")
    await admin.press("📈 Колесо")
    assert "📅 30 дней" in admin.text()
    await admin.press("🎁 Призы")
    assert "Что стало с выигрышами" in admin.text() and "✅ Все" in admin.buttons()
    await admin.press("Бесплатные")
    assert "Таких игр за этот период не было." in admin.text()
    await admin.press("Купленные")
    assert "1 видео: 130" in admin.text() and "Что стало" not in admin.text()
    await admin.press("Вчера")
    assert "📅 Вчера" in admin.text() and "Таких игр" in admin.text()
    await admin.press("⬅️ К отчёту")
    assert "Игр за этот период не было." in admin.text()


async def test_nothing_recorded_yet(admin: Chatter, drawn: list[Card]) -> None:
    await open_games(admin)
    for game in ("Колесо", "Сапёр", "Ключи"):
        await admin.press(f"📈 {game}")
        for screen in ("🎁", "👥" if game != "Ключи" else "🔑", "🔀", "🚫"):
            assert words.SOON in admin.text()
            await admin.press(screen)
            assert words.SOON in admin.text()
            await admin.press("⬅️ К отчёту")
        await admin.press("⬅️ Назад")
    assert drawn[-1].ranks == ()


async def test_a_day_is_the_shop_s_day_and_is_compared_with_the_one_before(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings, drawn: list[Card]
) -> None:
    """A second before the shop's midnight is yesterday; the change stands only when the record
    covers the whole period before."""
    start = midnight(datetime.now(UTC).astimezone(config.tz).date(), config.tz)
    second, day = timedelta(seconds=1), timedelta(days=1)
    async with sessionmaker() as s:
        wheel, _ = await _games(s)
        add_user(s, 1)
        by = await add_config(s, pool())
        for at in (start - 3 * day, start - day - second, start - second, start - second, start):
            await played(s, wheel, 1, at, by)
        await s.commit()
    await open_games(admin)
    await admin.press("📈 Колесо")
    assert "\n1 игра, 1 игрок" in admin.text()
    await admin.press("Вчера")
    assert "\n2 игры, 1 игрок" in admin.text()
    assert {tile.label: tile.change for tile in drawn[-1].tiles}["Игр"] == 100
    await admin.press("7 дней")
    assert {tile.label: tile.change for tile in drawn[-1].tiles}["Игр"] is None


def _figures(back: Back | None, **prizes: Due) -> Figures:
    side = Side(100, 40, 40, 0)
    return Figures({"bought": side}, back, {ALL: {}, **{k: {} for k in prizes}}, 0)


def test_the_words_of_a_return() -> None:
    assert words.back_lines(None) == ["Купленных игр не было, возврат считать не из чего."]
    assert words.back_lines(Back(0.2, 0.5, 0.5, 0.4)) == [
        "О возврате рано судить: случай пока сдвигает его на ±40%.",
        "По настройкам попытка возвращает 50%.",
    ]
    assert "без конца" in words.back_lines(Back(None, None, None, None))[1]
    more, why = words.back_lines(Back(0.7, 0.5, 0.45, 0.1))
    assert more.endswith("должна 45% ± 10%. Это больше, чем объясняет случайность.")
    assert why.startswith("По вашим шансам выходит 50%")
    assert "меньше" in words.back_lines(Back(0.3, 0.5, 0.5, 0.1))[0]


def test_the_words_of_the_prizes() -> None:
    odd = {"5 видео": Due(30, 10, 9), "пусто": Due(20, 60, 24), "1 видео": Due(1, 2, 2)}
    assert words.odd_ones(odd) == [
        "⚠️ Чаще, чем должны: 5 видео (30, ждали 10).",
        "⚠️ Реже, чем должны: пусто (20, ждали 60).",
    ]
    assert words.odd_ones({"пусто": Due(1, 2, 2)}) == ["Призы: рано судить."]
    assert words.odd_ones({}) == []
    assert words.due_lines(odd)[2] == "• 1 видео: 1, ждали 2, рано судить"
    fate = words.fate_text(Videos(1, 2, 3, 4), ({"all": 1}, 6), (2, 1, 5), (1, 0))
    assert "ещё выбирают: 4" in fate and "купили все 1. Отдали попыток: 6" in fate
    assert "Скидка с сундуками: 2" in fate and "Купоны: 1" in fate
    refused = words.refused_text({}, {}, 3, 2)
    assert "в архиве не хватало видео на приз: 3" in refused[1] and "2 игры" in refused[2]
    assert "ещё не прислала" in words.hats_text({})


def test_the_words_of_before_and_after() -> None:
    sure, vague = Back(0.5, 0.5, 0.5, 0.1), Back(0.5, 0.5, 0.5, 0.4)
    assert words.compared(_figures(sure), _figures(sure))[-1] == words.apart(0, 0, 1)
    assert words.compared(_figures(sure), _figures(vague))[-1].endswith("рано судить.")
    nothing = Figures({}, None, {ALL: {}}, 0)
    assert words.compared(nothing, _figures(None))[0] == "До: игр не было"
    key = RoomFigures(10, 0, 100, 10, 10, 1, {10: Due(10, 10, 0)})
    none = RoomFigures(0, 0, 0, 0, 0, 0, {})
    assert room_words.compared(none, key) == [
        *("До: прокруток не было", "После: 10 прокруток\n• ключ даёт: 10 ⭐, должен 10 ± 1 ⭐"),
        "Сравнивать рано судить.",
    ]
    early = RoomFigures(2, 1, 20, 12, 10, 9, {0: Due(1, 1, 1)})
    first = room_words.main_text(early, 1)[0]
    assert first.startswith("О ключе рано судить") and "По вашим секторам выходит 12 ⭐" in first
