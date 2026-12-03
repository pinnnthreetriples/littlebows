"""«📊 Статистика → Вчера»: the day before today in shop time, cut at midnight on both sides; its
counters agree with its lists, and the five period buttons take two rows."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import PromoCode, PromoUse
from shop_bot.handlers.admin.stats import span_of
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import (
    add_invoice,
    add_links,
    add_order,
    add_play,
    add_user,
    count_on,
    line_count,
)

# The section, the button that opens it and the words of its total.
LISTS = (
    ("🎬 Видео", "1 видео"),
    ("🎮 Игры", "1 игра"),
    ("👥 Новые", "1 человек"),
    ("🏷 Промокоды", "1 использование"),
)


async def seed_midnight(maker: async_sessionmaker, config: Settings) -> None:
    """@late did everything at 23:59:59 yesterday, @early at 00:00:00 today (shop time)."""
    midnight = span_of("today", datetime.now(UTC), config.tz).since
    assert midnight is not None
    async with maker() as s:
        promo = PromoCode(code="SALE", percent=10, scopes=["video"])
        s.add(promo)
        await s.flush()
        for uid, name, at, stars in (
            (1, "late", midnight - timedelta(seconds=1), 80),
            (2, "early", midnight, 40),
        ):
            add_user(s, uid, name, created_at=at)
            await add_invoice(s, uid, at, stars=stars)
            await add_play(s, uid, at)
            await add_order(s, uid, "video", await add_links(s, 1), at)
            s.add(PromoUse(promo_id=promo.id, user_id=uid, used_at=at))
        await s.commit()


async def open_stats(admin: Chatter, period: str) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    if period != "Сегодня":
        await admin.press(period)


def rows(admin: Chatter) -> list[list[str]]:
    return [[b.text for b in row] for row in admin.markup().inline_keyboard]


async def test_a_second_before_midnight_is_yesterday_and_midnight_is_today(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed_midnight(sessionmaker, config)
    await open_stats(admin, "Сегодня")
    assert "📅 Сегодня 🆕 1 ⭐ 40 💵 $0" in admin.text()
    assert "📅 Вчера 🆕 1 ⭐ 80 💵 $0" in admin.text()
    for period, who, other in (("Вчера", "@late", "@early"), ("Сегодня", "@early", "@late")):
        for button, total in LISTS:
            await open_stats(admin, period)
            shown = count_on(admin, button)
            await admin.press(button)
            text = admin.text()
            assert shown == line_count(admin) == 1, (period, button)
            assert total in text and who in text and other not in text, (period, button)
        await open_stats(admin, period)
        await admin.press("💰 Выручка")
        assert "1 оплата" in admin.text() and line_count(admin) == 1, period
        assert who in admin.text() and other not in admin.text(), period


async def test_yesterday_counts_on_the_buttons_and_the_lists(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed_midnight(sessionmaker, config)
    await open_stats(admin, "Вчера")
    assert "👇 Подробности 📅 Вчера" in admin.text()
    buttons = admin.buttons()
    assert "💰 Выручка ⭐ 80 💵 $0" in buttons and "🔥 Активные 1" in buttons
    await admin.press("🔥 Активные")
    assert "🔥 Активные 📅 Вчера\n1 человек" in admin.text() and line_count(admin) == 1
    assert "@late" in admin.text() and "@early" not in admin.text()


async def test_the_five_periods_take_two_rows_on_the_screen_and_in_a_list(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed_midnight(sessionmaker, config)
    await open_stats(admin, "Вчера")
    days, longer = ["Сегодня", "✅ Вчера"], ["7 дней", "30 дней", "Всего"]
    assert days in rows(admin) and longer in rows(admin)
    await admin.press("👥 Новые")
    assert rows(admin)[:2] == [days, longer]  # one page: no pager above them
    await admin.press("Всего")
    assert rows(admin)[:2] == [["Сегодня", "Вчера"], ["7 дней", "30 дней", "✅ Всего"]]
