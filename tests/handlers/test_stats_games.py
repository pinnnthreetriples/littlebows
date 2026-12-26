"""«📊 Статистика → 🎮 Игры»: free plays, plays on tries and all of them, by game."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import Game, GamePrize
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import (
    add_links,
    add_order,
    add_play,
    add_user,
    ago,
    assert_short,
    count_on,
    line_count,
    ticked,
)


async def game_ids(maker: async_sessionmaker) -> dict[str, int]:
    async with maker() as s:
        return {g.title: g.id for g in await s.scalars(select(Game))}


async def seed_plays(maker: async_sessionmaker) -> dict[str, int]:
    """Five plays today (two free, three on tries) and one free play three days ago."""
    games = await game_ids(maker)
    wheel, mines = games["Колесо удачи"], games["Сапёр"]
    async with maker() as s:
        add_user(s, 1, "p1")
        add_user(s, 2, None, "Игрок два")
        add_user(s, 3)
        prize = GamePrize(tier_id=1, videos_count=3, title="Джекпот")
        s.add(prize)
        await s.flush()
        won = await add_order(s, 2, "game", await add_links(s, 2), ago(minutes=4))
        await add_play(s, 1, ago(minutes=5), game_id=wheel)
        await add_play(s, 2, ago(minutes=4), game_id=mines, videos=2, order=won)
        await add_play(s, 1, ago(minutes=3), game_id=wheel, free=False, tries=1)
        await add_play(s, 3, ago(minutes=2), game_id=mines, free=False, videos=1, prize_id=999)
        await add_play(
            s,
            1,
            ago(minutes=1),
            game_id=wheel,
            free=False,
            videos=3,
            prize_id=prize.id,
            title="Джекпот",
        )
        await add_play(s, 2, ago(days=3), game_id=wheel)
        await s.commit()
    return games


async def open_games(admin: Chatter, period: str = "Сегодня") -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    if period != "Сегодня":
        await admin.press(period)
    await admin.press("🎮 Игры")


async def pick(admin: Chatter, button: str, option: str) -> None:
    """Opens the choice a filter button leads to and takes one option of it."""
    await admin.press(button)
    await admin.press(option)


async def test_the_kinds_carry_the_counts_and_the_lists_match_them(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    assert count_on(admin, "🎮 Игры") == 5
    await admin.press("🎮 Игры")
    assert "🎮 Игры 📅 Сегодня\n5 игр 👥 3 игрока" in admin.text() and line_count(admin) == 5
    assert "🎛 Тип: Все" in admin.buttons()
    for kind, expected in (("🆓 Бесплатные", 2), ("🎟 За попытки", 3), ("Все", 5)):
        await admin.press("🎛 Тип")
        assert count_on(admin, kind) == expected  # the choice carries the count
        await admin.press(kind)
        assert line_count(admin) == expected and f"🎛 Тип: {kind}" in admin.buttons()
    assert "платные" not in admin.text().lower()  # «за попытки» is not «за деньги»
    assert_short(admin)


async def test_a_line_is_the_kind_the_game_the_prize_the_name_and_the_time(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await open_games(admin)
    text = admin.text()
    assert "🆓 Колесо удачи ❌ 👤 @p1 🕐 " in text
    assert "🆓 Сапёр 🎬 2 👤 Игрок два 🕐 " in text
    assert "🎟 Колесо удачи 🍀 1 👤 @p1 🕐 " in text
    assert "🎟 Сапёр 🎬 1 👤 — 🕐 " in text  # the prize and the user's row are gone
    assert "🎟 Колесо удачи 🎬 3 👤 @p1 🕐 " in text
    assert "Джекпот" not in text and "приз" not in text  # no prize title, no word
    assert "🏆" not in text and " · " not in text and "(1)" not in text
    assert text.endswith(
        "🆓 бесплатная 🎟 за попытку 🎬 видео 🍀 попытка 🏷 скидка ⭐ звёзды ❌ пусто"
    )


async def test_the_filters_are_buttons_that_open_a_choice_with_the_current_one_ticked(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await open_games(admin)
    assert admin.buttons() == [
        "🎛 Тип: Все",
        "🎮 Игра: Все",
        "📅 Период: Сегодня",
        "📄 Текстом",
        *("📈 Колесо", "📈 Сапёр", "📈 Ключи", "🧾 Счета и игроки"),
        "⬅️ Назад",
        "🏠 Админка",
    ]
    await admin.press("🎮 Игра")
    assert "✅ Все" in admin.buttons() and "Колесо удачи" in admin.buttons()
    await admin.press("Колесо удачи")
    assert "🎮 Игра: Колесо удачи" in admin.buttons() and "🎛 Тип: Все" in admin.buttons()
    assert "3 игры 👥 1 игрок" in admin.text() and line_count(admin) == 3
    await pick(admin, "🎛 Тип", "🎟 За попытки")  # the game stays chosen
    assert "🎮 Игра: Колесо удачи" in admin.buttons() and line_count(admin) == 2
    await admin.press("🎛 Тип")
    assert count_on(admin, "🆓 Бесплатные") == 1 and count_on(admin, "🎟 За попытки") == 2
    assert ticked(admin, "🎟 За попытки")
    await admin.press("⬅️ Назад")  # out of the choice: the list as it was
    assert line_count(admin) == 2
    await pick(admin, "🎮 Игра", "Все")
    assert "🎮 Игра: Все" in admin.buttons() and line_count(admin) == 3  # still «За попытки»


async def test_the_period_choice_widens_the_list_and_the_filters_stay(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await open_games(admin, "7 дней")
    assert "📅 Период: 7 дней" in admin.buttons() and line_count(admin) == 6
    await pick(admin, "🎛 Тип", "🆓 Бесплатные")
    assert "📅 Период: 7 дней" in admin.buttons() and line_count(admin) == 3
    await pick(admin, "📅 Период", "Сегодня")
    assert "🎛 Тип: 🆓 Бесплатные" in admin.buttons() and line_count(admin) == 2
    await admin.press("📅 Период")
    assert ticked(admin, "Сегодня")
    await admin.press("⬅️ Назад")
    await admin.press("⬅️ Назад")  # to the statistics, the period of the list
    assert "✅ Сегодня" in admin.buttons() and "🎮 Игры 5" in admin.buttons()


async def test_plays_come_eight_to_a_page(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "p1")
        for n in range(9):
            await add_play(s, 1, ago(minutes=n + 1), free=False)
        await s.commit()
    await open_games(admin)
    assert line_count(admin) == 8 and "1 / 2" in admin.buttons()
    await admin.press("▶️")
    assert line_count(admin) == 1 and "9. " in admin.text()
    await pick(admin, "🎛 Тип", "✅ Все")  # a filter starts again from the first page
    assert line_count(admin) == 8
    assert_short(admin)


async def test_no_plays_is_one_phrase(admin: Chatter) -> None:
    await open_games(admin)
    assert "0 игр 👥 0 игроков" in admin.text() and "👤 Пока никого за этот период" in admin.text()
    assert "🆓 бесплатная" not in admin.text()  # no legend under nothing
    assert "🎛 Тип: Все" in admin.buttons() and "📅 Период: Сегодня" in admin.buttons()
