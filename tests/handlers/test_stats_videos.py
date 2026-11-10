"""«📊 Статистика → 🎬 Видео»: who got videos, why, and numbers that agree with the counter."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoLink
from shop_bot.handlers.admin.stats import since_of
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
    return "видео " + ", ".join(f"№{n}" for n in ids)


async def test_the_list_names_every_recipient_with_the_reason_and_the_videos(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    ids = await seed_orders(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    shown = count_on(admin, "🎬 Видео")
    await admin.press("🎬 Видео")
    text = admin.text()
    assert shown == 8 and "8 видео · 4 получателя" in text and line_count(admin) == 5
    assert "@buyer (1) · " in text and f"🛒 покупка · {nums(ids['buy'])}" in text
    assert "Игрок (2)" in text and f"🎮 Кости · {nums(ids['prize'])}" in text
    assert "@gifted (4)" in text and f"🎁 подарок · {nums(ids['gift'])}" in text
    assert "— (3)" in text and "ручной заказ" in text
    assert f"причина неизвестна · {nums(ids['gone'])}" in text  # the order is gone
    assert "Подарки админа отправляются сразу" in text  # why this differs from «Доставка»
    # Four lines have an order to open; the lone issue (its order is gone) has not.
    assert sum(c.startswith("a:order:card") for c in callbacks(admin)) == 4
    assert_short(admin)


async def test_the_filters_split_purchases_prizes_and_gifts(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_orders(sessionmaker)
    await open_videos(admin)
    expected = {"🛒 Покупки": (2, 1), "🎮 Призы": (1, 1), "🎁 Подарки": (3, 1)}
    for label, (videos, people) in expected.items():
        await admin.press(label)
        word = "получатель" if people == 1 else "получателя"
        assert (
            f"{videos} видео · {people} {word}" in admin.text() and f"✅ {label}" in admin.buttons()
        )
        assert line_count(admin) == 1
    await admin.press("Все")
    assert "8 видео" in admin.text()


async def test_the_period_decides_what_is_listed_and_the_counter_agrees(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    midnight = since_of("today", datetime.now(UTC), config.tz)  # 00:00 shop time, as UTC
    assert midnight is not None
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        for at in (midnight - timedelta(minutes=1), midnight + timedelta(minutes=1)):
            await add_order(s, 1, "video", await add_links(s, 1), at)
        await add_order(s, 1, "video", await add_links(s, 1), ago(days=3))
        await add_order(s, 1, "video", await add_links(s, 1), ago(days=40))
        await s.commit()
    # A minute before shop midnight is yesterday, a minute after is today.
    for period, expected in (("Сегодня", 1), ("7 дней", 3), ("30 дней", 3), ("Всего", 4)):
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
    assert line_count(admin) == 8 and "1 / 2" in admin.buttons() and "9." not in admin.text()
    await admin.press("▶️")
    assert line_count(admin) == 3 and "9. " in admin.text() and "2 / 2" in admin.buttons()
    assert_short(admin)
    await admin.press("◀️")
    assert line_count(admin) == 8


async def test_an_empty_period_says_so_and_has_no_pager(admin: Chatter) -> None:
    await open_videos(admin)
    assert "0 видео · 0 получателей" in admin.text() and "Пока никого." in admin.text()
    assert not any("/" in b and b[0].isdigit() for b in admin.buttons())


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
    assert "7 видео" in admin.text() and f"🎁 подарок · {nums(ids['gift'][1:])}" in admin.text()
