from types import SimpleNamespace

from aiogram import Bot
from aiogram.types import Chat, Message, Video
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.channel import on_channel_post
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import CHANNEL_KEY
from tests.handlers.harness import RecordingSession
from tests.unit.stars_fakes import CONFIG, TEST_TOKEN
from tests.video_stock import ready


def _make_msg(
    chat_id: int, msg_id: int, is_video: bool = True, unique: str = "uniq_123"
) -> Message:
    chat = Chat(id=chat_id, type="channel", title="Тестовый канал")
    video = (
        Video(
            file_id="vid_123",
            file_unique_id=unique,
            width=1280,
            height=720,
            duration=60,
        )
        if is_video
        else None
    )
    msg = SimpleNamespace(
        chat=chat,
        message_id=msg_id,
        video=video,
        document=None,
    )
    return msg  # type: ignore[return-value]


async def test_channel_post_auto_captures_video(sessionmaker: async_sessionmaker) -> None:
    session = RecordingSession()
    bot = Bot(TEST_TOKEN, session=session)
    msg = _make_msg(-1001234567890, 42, is_video=True)

    async with sessionmaker() as db_session:
        uow = Uow(db_session)
        await uow.settings.set(CHANNEL_KEY, "1234567890")
        await uow.commit()
        await on_channel_post(msg, uow, bot, CONFIG)

    async with sessionmaker() as db_session:
        uow = Uow(db_session)
        assert await uow.videos.count() == 1
        await ready(uow)
        paths = await uow.videos.pick(999, 1)
        assert paths[0].url == "https://t.me/c/1234567890/42"
        assert await uow.settings.get(CHANNEL_KEY) == "1234567890"

    # Notification was sent to admin
    assert len(session.calls) > 0


async def test_channel_post_ignores_non_videos(sessionmaker: async_sessionmaker) -> None:
    session = RecordingSession()
    bot = Bot(TEST_TOKEN, session=session)
    msg = _make_msg(-1001234567890, 43, is_video=False)

    async with sessionmaker() as db_session:
        uow = Uow(db_session)
        await on_channel_post(msg, uow, bot, CONFIG)

    async with sessionmaker() as db_session:
        uow = Uow(db_session)
        assert await uow.videos.count() == 0


async def test_channel_post_ignores_different_channel(sessionmaker: async_sessionmaker) -> None:
    session = RecordingSession()
    bot = Bot(TEST_TOKEN, session=session)

    async with sessionmaker() as db_session:
        uow = Uow(db_session)
        await uow.settings.set(CHANNEL_KEY, "1234567890")
        await uow.commit()

    # Message from a different channel
    msg = _make_msg(-1009999999999, 10, is_video=True)
    async with sessionmaker() as db_session:
        uow = Uow(db_session)
        await on_channel_post(msg, uow, bot, CONFIG)

    async with sessionmaker() as db_session:
        uow = Uow(db_session)
        assert await uow.videos.count() == 0


async def test_a_new_archive_notice_deletes_the_previous_one(
    sessionmaker: async_sessionmaker,
) -> None:
    session = RecordingSession()
    bot = Bot(TEST_TOKEN, session=session)
    async with sessionmaker() as db_session:
        uow = Uow(db_session)
        await uow.settings.set(CHANNEL_KEY, "1234567890")
        await uow.commit()
        for post in (51, 52):
            await on_channel_post(
                _make_msg(-1001234567890, post, unique=f"u{post}"), uow, bot, CONFIG
            )
    sent = [id(c) for c in session.calls if type(c).__name__ == "SendMessage"]
    deleted = [c for c in session.calls if type(c).__name__ == "DeleteMessage"]
    assert len(sent) == 2
    assert [d.message_id for d in deleted] == [session.sent_ids[sent[0]]]
