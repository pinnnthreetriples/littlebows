from datetime import UTC, datetime
from types import SimpleNamespace

from aiogram import Bot
from aiogram.types import Chat, Document, Message, MessageOriginChannel
from sqlalchemy import select

from shop_bot.db.models.videos import VideoLink
from shop_bot.handlers.admin.video_archive import _cache_forwarded, _links
from shop_bot.repos.uow import Uow
from tests.handlers.harness import TEST_TOKEN, RecordingSession


async def test_forwarded_video_document_is_cached_without_downloading_binary(
    sessionmaker, monkeypatch
):
    now = datetime.now(UTC)
    message = Message(
        message_id=1,
        date=now,
        chat=Chat(id=42, type="private"),
        forward_origin=MessageOriginChannel(
            date=now, message_id=123, chat=Chat(id=-1001234567890, type="channel")
        ),
        document=Document(
            file_id="cached-document",
            file_unique_id="unique-doc",
            file_name="movie.mp4",
            mime_type="video/mp4",
            file_size=30_000_000,
        ),
        caption="A caption with https://example.com/unrelated",
    )
    bot = Bot(TEST_TOKEN, session=RecordingSession())

    async def no_download(*args, **kwargs):
        raise AssertionError("A video document must not be downloaded as a text list")

    monkeypatch.setattr(bot, "download", no_download)
    assert await _links(message, SimpleNamespace(bot=bot)) == ["https://t.me/c/1234567890/123"]
    async with sessionmaker() as db:
        await _cache_forwarded(message, Uow(db))
        link = await db.scalar(select(VideoLink))
        assert link.file_id == "cached-document" and link.media_kind == "document"
        assert link.url == "https://t.me/c/1234567890/123"
