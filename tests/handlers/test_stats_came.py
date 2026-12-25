"""«📊 Статистика → 👣 Заходили»: everyone who came, also without playing or paying, and who of them
had been there before; what was before the recording began is «нет данных», never zero."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.stats import midnight
from shop_bot.services.cards.model import Card
from tests.handlers.harness import ADMIN_ID, Chatter
from tests.handlers.stats_data import (
    TZ,
    add_play,
    add_user,
    add_visit,
    ago,
    assert_short,
    line_count,
    visits_known_since,
)

LEGEND = "🤖 писал боту или нажимал кнопки 🎮 открыл игру 🌐 был на сайте"


def day(back: int, hour: int = 0) -> datetime:
    """`hour` o'clock of the shop day `back` days before today, naive UTC."""
    today = datetime.now(UTC).astimezone(TZ).date()
    return midnight(today - timedelta(days=back), TZ) + timedelta(hours=hour)


async def seed(maker: async_sessionmaker) -> None:
    """Today: @old looked around in the bot and the game, @new came for the first time, @player
    played. Yesterday: @old and @gone. The admin came too."""
    async with maker() as s:
        add_user(s, 1, "old", created_at=day(50))
        add_user(s, 2, "new", created_at=ago(minutes=9))
        add_user(s, 3, "player", created_at=day(50))
        add_user(s, 4, "gone", created_at=day(1, 1))
        add_user(s, ADMIN_ID, "boss", created_at=day(50))
        add_visit(s, 1, ago(minutes=5))
        add_visit(s, 1, ago(minutes=3), "game")
        add_visit(s, 2, ago(minutes=9), "site")
        add_visit(s, 3, ago(minutes=8), "game")
        await add_play(s, 3, ago(minutes=8))
        add_visit(s, 1, day(1, 23))
        add_visit(s, 4, day(1, 1))
        for back in (0, 1):
            add_visit(s, ADMIN_ID, day(back))
        await s.commit()


async def open_stats(admin: Chatter, period: str = "Сегодня") -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    if period != "Сегодня":
        await admin.press(period)


async def test_the_new_number_stands_under_the_old_one_which_means_what_it_meant(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed(sessionmaker)
    await visits_known_since(sessionmaker, day(10))
    await open_stats(admin)
    rows = [[b.text for b in row] for row in admin.markup().inline_keyboard]
    active = rows.index(["👥 Новые 1", "🔥 Активные 1"])  # only who played or paid
    assert rows[active + 1] == ["👣 Заходили 3 🔁 Вернулись 2"]
    assert "Заходы считаются" not in admin.text()
    await admin.press("Вчера")
    assert "👣 Заходили 2 🔁 Вернулись 1" in admin.buttons()
    await admin.press("7 дней")  # @gone never came back after the first day
    assert "👣 Заходили 4 🔁 Вернулись 2" in admin.buttons()
    assert_short(admin)


async def test_the_list_names_who_came_where_and_who_was_there_before(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed(sessionmaker)
    await visits_known_since(sessionmaker, day(10))
    await open_stats(admin)
    await admin.press("👣 Заходили")
    head, lines, notes = admin.text().split("\n\n")
    assert head == "👣 Заходили 📅 Сегодня\n3 человека 🔁 вернулись 2"
    first, second, third = lines.splitlines()
    assert first.startswith("1. 🤖 🎮 👤 @old 🕐 ") and first.endswith(" 🔁")
    assert second.startswith("2. 🎮 👤 @player 🕐 ") and second.endswith(" 🔁")
    assert third.startswith("3. 🌐 👤 @new 🕐 ") and "🔁" not in third
    assert notes == f"{LEGEND}\n🔁 вернулся: первый раз пришёл в другой день"
    assert "boss" not in admin.text()
    assert_short(admin)
    await admin.press("⬅️ Назад")
    assert "👇 Подробности 📅 Сегодня" in admin.text()


async def test_the_days_before_the_recording_are_unknown_and_not_empty(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "old", created_at=day(50))
        add_visit(s, 1, ago(minutes=5))
        await s.commit()
    since = await visits_known_since(sessionmaker, day(0))
    note = f"👣 Заходы считаются с {since}, раньше данных нет"
    await open_stats(admin, "Вчера")
    assert "👣 Заходили: нет данных" in admin.buttons() and note in admin.text()
    drawn.clear()
    await admin.press("👣 Заходили")
    assert admin.text() == f"👣 Заходили 📅 Вчера\nнет данных\n\n{note}" and not drawn
    await admin.press("30 дней")
    assert "1 человек 🔁 вернулись 1" in admin.text() and note in admin.text()
    await admin.press("Сегодня")
    assert "1 человек 🔁 вернулись 1" in admin.text() and note not in admin.text()


async def test_the_card_compares_and_draws_only_the_days_known(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    await seed(sessionmaker)
    await visits_known_since(sessionmaker, day(1, 1))  # yesterday is known from 01:00 only
    await open_stats(admin, "Вчера")
    await admin.press("👣 Заходили")
    assert [tile.change for tile in drawn[-1].tiles] == [None, None, None]
    await admin.press("Сегодня")
    card = drawn[-1]
    assert card.badge == "ЗАХОДИЛИ" and card.charts == ()
    assert [(t.label, t.value) for t in card.tiles] == [
        ("Заходили", "3"),
        ("Вернулись", "2"),
        ("Новички", "1"),
    ]
    assert all(tile.change is None for tile in card.tiles)  # yesterday is not known whole
    (rank,) = card.ranks
    assert [(li.label, li.value) for li in rank.lines] == [
        ("В боте", "1"),
        ("В игре", "2"),
        ("На сайте", "1"),
    ]
    await admin.press("7 дней")
    (chart,) = drawn[-1].charts
    assert chart.values == (2, 3) and chart.total == "4 разных"  # yesterday and today, no zeros
    await visits_known_since(sessionmaker, day(20))
    await admin.press("Вчера")
    await admin.press("7 дней")
    (chart,) = drawn[-1].charts
    assert chart.values == (0, 0, 0, 0, 0, 2, 3)  # known days with nobody are real zeros


async def test_nobody_came_is_a_zero_once_the_day_is_known(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await visits_known_since(sessionmaker, day(10))
    await open_stats(admin, "Вчера")
    assert "👣 Заходили 0 🔁 Вернулись 0" in admin.buttons()
    await admin.press("👣 Заходили")
    assert "0 человек 🔁 вернулись 0" in admin.text() and line_count(admin) == 0
    assert "👤 Пока никого за этот период" in admin.text() and LEGEND not in admin.text()


async def test_people_come_eight_to_a_page(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        for n in range(1, 11):
            add_user(s, n, f"u{n}", created_at=day(50))
            add_visit(s, n, ago(minutes=n))
            add_visit(s, n, ago(minutes=n), "game")
        await s.commit()
    await open_stats(admin)
    await admin.press("👣 Заходили")
    assert line_count(admin) == 8 and "1 / 2" in admin.buttons()
    await admin.press("▶️")
    assert line_count(admin) == 2 and "10. 🤖 🎮 👤 @u10 " in admin.text()
