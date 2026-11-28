from datetime import timedelta
from itertools import count

from aiogram import Bot
from aiogram.methods import CopyMessage
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services import video_delivery
from shop_bot.services.channel_posts import expand_ranges, is_channel_post, parse_post
from shop_bot.services.goods import goods_screen
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import RecordingSession
from tests.unit.stars_fakes import TEST_TOKEN


def test_parse_post_recognizes_private_and_public_channels() -> None:
    assert parse_post("https://t.me/c/1234567890/42") == (-1001234567890, 42)
    assert parse_post("https://t.me/c/1234567890/42/") == (-1001234567890, 42)
    assert parse_post("http://t.me/c/999/1") == (-100999, 1)
    assert parse_post("https://t.me/my_channel/15") == ("@my_channel", 15)
    assert parse_post("https://mega.nz/file/abc") is None
    assert parse_post("https://cloud.mail.ru/public/abc/123") is None
    assert parse_post("https://t.me/c/notanumber/42") is None
    assert parse_post("https://t.me/share/url?url=test") is None
    assert is_channel_post("https://t.me/c/123/4") is True
    assert is_channel_post("https://mega.nz/file/abc") is False


def test_expand_ranges_expands_post_numbers() -> None:
    text = "Канал: https://t.me/c/1234567890/ 1-3 и ещё https://t.me/my_chan/ 10..12"
    expanded = expand_ranges(text)
    assert expanded == [
        "https://t.me/c/1234567890/1",
        "https://t.me/c/1234567890/2",
        "https://t.me/c/1234567890/3",
        "https://t.me/my_chan/10",
        "https://t.me/my_chan/11",
        "https://t.me/my_chan/12",
    ]
    assert expand_ranges("https://t.me/c/123/ 5-2") == []


async def test_goods_screen_copies_channel_posts_with_protection(
    sessionmaker: async_sessionmaker,
    monkeypatch,
) -> None:
    # The queued row is due at CURRENT_TIMESTAMP (whole seconds, taken after this line): start
    # ahead of it, or a second boundary crossed on a slow machine leaves the row not yet due.
    ticks, start = count(), utc_now() + timedelta(minutes=1)
    monkeypatch.setattr(
        video_delivery, "utc_now", lambda: start + timedelta(seconds=next(ticks) * 2)
    )
    session = RecordingSession()
    bot = Bot(TEST_TOKEN, session=session)
    order = Order(
        id=77,
        user_id=12345,
        product_name="🎬 Видео ×2",
        price_cents=100,
        total_cents=100,
        status="delivered",
        content="https://t.me/c/9876543210/10\nhttps://t.me/c/9876543210/11",
    )
    async with sessionmaker() as db_session:
        await Uow(db_session).users.touch(12345, None, "Buyer", None)
        db_session.add(order)
        await db_session.commit()
        rendered = await goods_screen(
            Uow(db_session), bot, order, "video_bought", "Заказ №77. Ваши видео:", admin=False
        )
    copies = [c for c in session.calls if isinstance(c, CopyMessage)]
    assert len(copies) == 2
    assert copies[0].chat_id == 12345
    assert copies[0].from_chat_id == -1009876543210
    assert copies[0].message_id == 10
    assert copies[0].protect_content is True
    assert "Видео уже в чате с ботом" in rendered.text

    # Second call does not duplicate copies
    session.calls.clear()
    async with sessionmaker() as db_session:
        await goods_screen(
            Uow(db_session), bot, order, "video_bought", "Заказ №77. Ваши видео:", admin=False
        )
    assert not any(isinstance(c, CopyMessage) for c in session.calls)


async def test_goods_screen_admin_preview_does_not_copy_posts(
    sessionmaker: async_sessionmaker,
) -> None:
    session = RecordingSession()
    bot = Bot(TEST_TOKEN, session=session)
    order = Order(
        id=88,
        user_id=12345,
        product_name="🎬 Видео ×1",
        price_cents=100,
        total_cents=100,
        status="delivered",
        content="https://t.me/c/9876543210/50",
    )
    async with sessionmaker() as db_session:
        await goods_screen(
            Uow(db_session), bot, order, "video_bought", "Заказ №88. Ваши видео:", admin=True
        )
    assert not any(isinstance(c, CopyMessage) for c in session.calls)
