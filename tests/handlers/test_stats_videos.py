"""«📊 Статистика → 🎬 Видео»: who got videos, why, and numbers that agree with the counter."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoLink
from shop_bot.handlers.admin.stats import span_of
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import (
    add_links,
    add_order,
    add_play,
    add_user,
    ago,
    assert_short,
    callbacks,
    count_on,
    enforce_foreign_keys,
    line_count,
)


async def seed_orders(maker: async_sessionmaker) -> dict[str, list[int]]:
    """A purchase, a game prize, an admin gift, a manual order and a purchase whose order is
    gone (the issue stays, its order_id is NULL); all today. Returns the link ids by name."""
    await enforce_foreign_keys(maker)
    async with maker() as s:
        add_user(s, 1, "buyer", "Покупатель")
        add_user(s, 2, None, "Игрок")
        add_user(s, 3)
        add_user(s, 4, "gifted")
        links = await add_links(s, 8)

        def ids(a: int, b: int) -> list[int]:
            return [link.id for link in links[a:b]]

        await add_order(s, 1, "video", links[0:2], ago(minutes=5), delivery="sent")
        prize = await add_order(s, 2, "game", links[2:3], ago(minutes=4), delivery="sent")
        await add_play(s, 2, ago(minutes=4), game_id=2, videos=1, order=prize, free=False)
        await add_order(s, 4, "gift", links[3:6], ago(minutes=3))
        await add_order(s, 3, "shop", links[6:7], ago(minutes=2))
        gone = await add_order(s, 1, "video", links[7:8], ago(minutes=1))
        await s.execute(delete(Order).where(Order.id == gone.id))
        await s.commit()
        return {"buy": ids(0, 2), "prize": ids(2, 3), "gift": ids(3, 6), "gone": ids(7, 8)}


async def open_videos(admin: Chatter, period: str = "Сегодня") -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    if period != "Сегодня":  # the screen opens on «Сегодня»
        await admin.press(period)
    await admin.press("🎬 Видео")


def nums(ids: list[int]) -> str:
    return "🎬 " + " ".join(f"№{n}" for n in ids)


async def test_a_line_is_the_sign_the_videos_the_name_and_the_time_with_no_dots_or_ids(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    ids = await seed_orders(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    shown = count_on(admin, "🎬 Видео")
    await admin.press("🎬 Видео")
    text = admin.text()
    assert shown == 8 and "🎬 Выдано видео 📅 Сегодня\n8 видео 👥 4 получателя" in text
    assert line_count(admin) == 5
    # The sign of the source, the videos, 👤 the name, 🕐 the time: spaces only.
    assert f"💵 {nums(ids['buy'])} 👤 @buyer 🕐 " in text
    assert f"🎮 {nums(ids['prize'])} 👤 Игрок 🕐 " in text and "Кости" not in text
    assert f"🎁 {nums(ids['gift'])} 👤 @gifted 🕐 " in text
    assert "🧾 " in text and " 👤 — 🕐 " in text  # a manual order; a user with no name
    assert f"❔ {nums(ids['gone'])} 👤 @buyer 🕐 " in text  # the order is gone: no reason known
    assert " · " not in text and "(1)" not in text and "(2)" not in text
    assert "покупка" not in text and "подарок" not in text
    assert "Подарки админа отправляются сразу" in text  # why this differs from «Доставка»
    assert_short(admin)


async def test_only_the_lines_with_an_order_can_be_opened(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_orders(sessionmaker)
    await open_videos(admin)
    assert "🔍 Подробно" in admin.buttons()
    await admin.press("🔍 Подробно")
    # Four lines have an order to open; the lone issue (its order is gone) has not.
    assert sum(c.startswith("a:order:card") for c in callbacks(admin)) == 4
    assert admin.buttons()[:4] == ["2", "3", "4", "5"] and "⬅️ К списку" in admin.buttons()
    assert "1" not in admin.buttons() and "Номер строки" in admin.text()


async def test_the_period_decides_what_is_listed_and_the_counter_agrees(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    midnight = span_of("today", datetime.now(UTC), config.tz).since  # 00:00 shop time, as UTC
    assert midnight is not None
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        for at in (midnight - timedelta(minutes=1), midnight + timedelta(minutes=1)):
            await add_order(s, 1, "video", await add_links(s, 1), at)
        await add_order(s, 1, "video", await add_links(s, 1), ago(days=3))
        await add_order(s, 1, "video", await add_links(s, 1), ago(days=40))
        await s.commit()
    # A minute before shop midnight is yesterday, a minute after is today.
    periods = (("Сегодня", 1), ("Вчера", 1), ("7 дней", 3), ("30 дней", 3), ("Всего", 4))
    for period, expected in periods:
        await admin.say("/admin")
        await admin.press("📊 Статистика")
        if period != "Сегодня":
            await admin.press(period)
        shown = count_on(admin, "🎬 Видео")
        await admin.press("🎬 Видео")
        assert shown == expected and f"{expected} видео" in admin.text(), period
        assert line_count(admin) == expected


async def test_pages_hold_eight_lines_and_the_pager_walks_them(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        for n in range(11):
            await add_order(s, 1, "video", await add_links(s, 1), ago(minutes=n + 1))
        await s.commit()
    await open_videos(admin)

    def numbers() -> list[str]:  # a line's own number, not a date such as «19.11»
        return [line.partition(". ")[0] for line in admin.text().splitlines()]

    assert line_count(admin) == 8 and "1 / 2" in admin.buttons() and "9" not in numbers()
    await admin.press("▶️")
    assert line_count(admin) == 3 and "9" in numbers() and "2 / 2" in admin.buttons()
    assert_short(admin)
    await admin.press("◀️")
    assert line_count(admin) == 8


async def test_an_empty_period_says_so_and_has_no_pager_or_details(admin: Chatter) -> None:
    await open_videos(admin)
    assert "0 видео 👥 0 получателей" in admin.text()
    assert "👤 Пока никого за этот период" in admin.text()
    assert not any("/" in b and b[0].isdigit() for b in admin.buttons())
    assert "🔍 Подробно" not in admin.buttons()
    assert "🎛 Источник: Все" in admin.buttons() and "📅 Период: Сегодня" in admin.buttons()


async def test_a_video_removed_from_the_archive_leaves_the_list_and_the_counter_together(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    ids = await seed_orders(sessionmaker)
    async with sessionmaker() as s:
        await s.execute(delete(VideoLink).where(VideoLink.id == ids["gift"][0]))
        await s.commit()
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    assert count_on(admin, "🎬 Видео") == 7
    await admin.press("🎬 Видео")
    assert "7 видео" in admin.text() and f"🎁 {nums(ids['gift'][1:])} 👤" in admin.text()
