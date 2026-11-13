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
    wheel, dice, mines = games["Колесо фортуны"], games["Кости"], games["Сапёр"]
    async with maker() as s:
        add_user(s, 1, "p1")
        add_user(s, 2, None, "Игрок два")
        add_user(s, 3)
        prize = GamePrize(tier_id=1, videos_count=3, title="Джекпот")
        s.add(prize)
        await s.flush()
        won = await add_order(s, 2, "game", await add_links(s, 2), ago(minutes=4))
        await add_play(s, 1, ago(minutes=5), game_id=wheel)
        await add_play(s, 2, ago(minutes=4), game_id=dice, videos=2, order=won)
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


async def test_the_tabs_carry_the_counts_and_the_lists_match_them(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    assert count_on(admin, "🎮 Игры") == 5
    await admin.press("🎮 Игры")
    assert "5 игр · 3 игрока" in admin.text() and line_count(admin) == 5
    for tab, expected in (("🆓 Бесплатные", 2), ("🎟 За попытки", 3), ("Все", 5)):
        await admin.press(tab)
        assert count_on(admin, tab) == expected and line_count(admin) == expected
        assert ticked(admin, tab)
    assert "платн" not in admin.text().lower()  # «за попытки» is not «за деньги»
    assert_short(admin)


async def test_a_line_says_who_when_which_game_and_the_prize(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await open_games(admin)
    text = admin.text()
    assert "@p1 (1) · " in text and "🆓 Колесо фортуны · приз: пусто" in text
    assert "Игрок два (2) · " in text and "🆓 Кости · приз: 2 видео" in text
    assert "🎟 Колесо фортуны · приз: 🎟 попытка" in text
    assert "— (3) · " in text and "🎟 Сапёр · приз: 1 видео" in text  # the prize is gone
    assert "приз: 3 видео («Джекпот»)" in text  # its own title, as the play recorded it


async def test_the_game_filter_narrows_the_tabs_and_the_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await open_games(admin)
    await admin.press("Колесо фортуны")
    assert ticked(admin, "Колесо фортуны") and ticked(admin, "Все · 3")
    assert "🆓 Бесплатные · 1" in admin.buttons() and "🎟 За попытки · 2" in admin.buttons()
    assert "3 игры · 1 игрок" in admin.text() and line_count(admin) == 3
    await admin.press("🎟 За попытки")  # the game stays chosen
    assert ticked(admin, "Колесо фортуны") and line_count(admin) == 2
    await admin.press("Все игры")
    assert line_count(admin) == 3 and ticked(admin, "Все игры")


async def test_the_period_stays_while_tabs_change_and_widens_the_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_plays(sessionmaker)
    await open_games(admin, "7 дней")
    assert count_on(admin, "Все") == 6 and "✅ 7 дней" in admin.buttons()
    await admin.press("🆓 Бесплатные")
    assert "✅ 7 дней" in admin.buttons() and line_count(admin) == 3
    await admin.press("⬅️ Назад")
    assert "✅ 7 дней" in admin.buttons() and "🎮 Игры · 6" in admin.buttons()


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
    assert ticked(admin, "Все · 9")
    assert_short(admin)


async def test_no_plays_is_one_phrase(admin: Chatter) -> None:
    await open_games(admin)
    assert "0 игр · 0 игроков" in admin.text() and "Пока никого." in admin.text()
    assert ticked(admin, "Все · 0")
