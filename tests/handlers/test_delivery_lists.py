"""«🎬 Видео → 🚚 Доставка»: each counter opens the people in that state."""

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.handlers.admin.common import adm
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import (
    add_invoice,
    add_links,
    add_order,
    add_play,
    add_user,
    ago,
    assert_short,
    callbacks,
    enforce_foreign_keys,
    line_count,
)


async def seed_queue(maker: async_sessionmaker) -> dict[str, list[int]]:
    """A purchase of three videos (two sent, one pending), a game prize sent, a purchase waiting
    for a check, one being sent now and an admin gift (it has no delivery at all)."""
    async with maker() as s:
        add_user(s, 1, "buyer")
        add_user(s, 2, None, "Игрок")
        add_user(s, 3)
        links = await add_links(s, 8)
        mixed = ["sent", "sent", "pending"]
        a = await add_order(s, 1, "video", links[0:3], ago(minutes=9), delivery=mixed)
        await add_invoice(s, 1, ago(minutes=9), stars=240, order=a)
        b = await add_order(s, 2, "game", links[3:4], ago(minutes=8), delivery="sent")
        await add_play(s, 2, ago(minutes=8), game_id=2, videos=1, order=b)
        await add_order(s, 3, "video", links[4:6], ago(minutes=7), delivery="uncertain")
        await add_order(s, 1, "video", links[6:7], ago(minutes=6), delivery="sending")
        await add_order(s, 2, "gift", links[7:8], ago(minutes=5))
        await s.execute(
            update(VideoDelivery)
            .where(VideoDelivery.status == "uncertain")
            .values(last_error="response lost")
        )
        await s.commit()
        return {
            "a": [link.id for link in links[0:3]],
            "b": [links[3].id],
            "c": [link.id for link in links[4:6]],
        }


async def open_delivery(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🚚 Доставка")


async def test_the_counters_are_buttons_and_the_old_line_stays(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_queue(sessionmaker)
    await open_delivery(admin)
    for label in ("Отправлены · 3", "Ожидают · 1", "Отправляются · 1", "Требуют проверки · 2"):
        assert label in admin.buttons()
    assert "требуют проверки: 2" in admin.text() and "отправлены: 3" in admin.text()


async def test_the_sent_list_names_people_with_the_reason_and_the_videos(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    ids = await seed_queue(sessionmaker)
    await open_delivery(admin)
    await admin.press("Отправлены")
    text = admin.text()
    assert "3 видео 👥 2 получателя" in text and line_count(admin) == 2
    assert f"💵 🎬 №{ids['a'][0]} №{ids['a'][1]} 👤 @buyer 🕐 " in text
    assert f"🎮 🎬 №{ids['b'][0]} 👤 Игрок 🕐 " in text
    buyer = next(line for line in text.splitlines() if "@buyer" in line)
    assert f"№{ids['a'][2]}" not in buyer and "Подарки админа" in text  # pending is not "sent"
    assert "начало отправки" in text  # «sent» has no time of its own
    assert "·" not in text and "(1)" not in text and "(2)" not in text  # no dots, no ids
    assert_short(admin)


async def test_a_mixed_order_is_in_every_list_with_the_videos_of_that_state(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    ids = await seed_queue(sessionmaker)
    await open_delivery(admin)
    await admin.press("Ожидают")
    assert "1 видео 👥 1 получатель" in admin.text() and f"🎬 №{ids['a'][2]} 👤" in admin.text()
    await admin.press("⬅️ Назад")
    await admin.press("Отправляются")
    assert "1 видео 👥 1 получатель" in admin.text() and "👤 @buyer" in admin.text()
    await admin.press("⬅️ Назад")
    await admin.press("Требуют проверки")
    assert "2 видео 👥 1 получатель" in admin.text() and "👤 — 🕐 " in admin.text()
    assert admin.buttons()[0] == "1"  # the line opens its order


async def test_back_from_an_order_returns_to_the_same_list_and_page(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        for n in range(9):
            await add_order(
                s, 1, "video", await add_links(s, 1), ago(minutes=n + 1), delivery="sent"
            )
        await s.commit()
    await open_delivery(admin)
    await admin.press("Отправлены")
    assert line_count(admin) == 8 and "1 / 2" in admin.buttons()
    await admin.press("▶️")
    assert line_count(admin) == 1 and "2 / 2" in admin.buttons()
    await admin.press("9")  # the ninth line opens its order
    assert "📦 Заказ №" in admin.text()
    await admin.press("⬅️ Назад")
    assert "2 / 2" in admin.buttons() and "9. " in admin.text() and "Отправлены" in admin.text()
    await admin.press("⬅️ Назад")
    assert "🎬 Видео › Доставка" in admin.text() and "Отправлены · 9" in admin.buttons()


async def test_a_removed_video_shows_as_deleted_in_the_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await enforce_foreign_keys(sessionmaker)
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        links = await add_links(s, 2)
        await add_order(s, 1, "video", links, ago(minutes=1), delivery="sent")
        await s.execute(
            update(VideoDelivery).where(VideoDelivery.link_id == links[0].id).values(link_id=None)
        )
        await s.commit()
    await open_delivery(admin)
    await admin.press("Отправлены")
    assert f"🎬 №{links[1].id} 🗑 удалено 👤 @buyer" in admin.text()


async def test_an_empty_state_says_so(admin: Chatter) -> None:
    await open_delivery(admin)
    await admin.press("Ожидают")
    assert "0 видео 👥 0 получателей" in admin.text() and "👤 Пока никого" in admin.text()
    assert "за этот период" not in admin.text()  # the queue has no period
    assert not any("/" in b and b[0].isdigit() for b in admin.buttons())
    assert adm("video_delivery") in callbacks(admin)  # «Назад» goes to the delivery screen


async def test_the_resolve_actions_still_work_after_looking_at_the_lists(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_queue(sessionmaker)
    await open_delivery(admin)
    await admin.press("Требуют проверки")
    await admin.press("⬅️ Назад")
    problem = next(b for b in admin.buttons() if b.endswith(": отправлено"))
    await admin.press(problem)
    await admin.press("Подтвердить")
    async with sessionmaker() as s:
        left = await s.scalars(
            select(VideoDelivery.status).where(VideoDelivery.status == "uncertain")
        )
        assert len(left.all()) == 1  # one of the two was marked sent; the other waits
    await admin.press("Требуют проверки")
    assert "1 видео" in admin.text()
