"""The queue that makes the videos' blurred pieces: one video a step, its source deleted."""

import shutil
from datetime import datetime
from pathlib import Path

from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import GetFile
from aiogram.types import Chat, Document, File, Message

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.peek_queue import LIMIT, LOCAL_LIMIT, limit, on_local, step
from tests.handlers.harness import TEST_TOKEN
from tests.unit.test_peek_cut import clip

OWNER = 7
POST = "https://t.me/c/3896212205/{}"
PIECE = "piece-name"  # noqa: S105 - a piece's file name, not a secret


class FakeBot:
    """Telegram for the queue: a forwarded post holds a document of `size` bytes (none: text)."""

    def __init__(self, video: Path | None, size: int = 1000) -> None:
        self.video, self.size = video, size
        self.forwards: list[tuple[int, int, int, bool | None]] = []
        self.deleted: list[int] = []
        self.downloads: list[Path] = []
        self.too_big = False

    async def forward_message(self, chat_id, from_chat_id, message_id, disable_notification=None):
        self.forwards.append((chat_id, from_chat_id, message_id, disable_notification))
        doc = (
            Document(file_id="doc", file_unique_id="u", file_size=self.size) if self.video else None
        )
        chat = Chat(id=chat_id, type="private")
        return Message(message_id=900, date=datetime.now(), chat=chat, document=doc, text="t")

    async def delete_message(self, chat_id, message_id) -> bool:
        self.deleted.append(message_id)
        return True

    async def get_file(self, file_id) -> File:
        return File(file_id=file_id, file_unique_id="u", file_size=self.size)

    async def download(self, file_id, destination: Path, timeout: int = 30) -> None:
        if self.too_big:
            raise TelegramBadRequest(GetFile(file_id=file_id), "Bad Request: file is too big")
        assert self.video is not None
        shutil.copy(self.video, destination)
        self.downloads.append(destination)


def config(tmp_path: Path) -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(OWNER,), peeks_dir=tmp_path / "peeks")


async def add(sessionmaker, url: str, file_id: str | None = None) -> int:
    async with sessionmaker() as session:
        link = VideoLink(url=url, active=True, file_id=file_id, media_kind="document")
        session.add(link)
        await session.commit()
        return link.id


async def peek_of(sessionmaker, link_id: int) -> VideoPeek:
    async with sessionmaker() as session:
        row = await session.get(VideoPeek, link_id)
        assert row is not None
        return row


async def test_a_channel_video_is_forwarded_silently_cut_and_its_copy_and_source_deleted(
    sessionmaker, tmp_path: Path
) -> None:
    link_id = await add(sessionmaker, POST.format(5))
    bot = FakeBot(clip(tmp_path / "v.mp4", 2))
    assert await step(bot, sessionmaker, config(tmp_path))
    assert bot.forwards == [(OWNER, -1003896212205, 5, True)] and bot.deleted == [900]
    row = await peek_of(sessionmaker, link_id)
    assert row.state == "ready" and row.file_id == "doc" and row.size == 1000
    assert (tmp_path / "peeks" / f"{row.token}.webp").stat().st_size > 0
    assert not bot.downloads[0].exists()  # the fetched video is gone with its folder
    assert not await step(bot, sessionmaker, config(tmp_path))


async def test_a_video_over_20_mb_gets_no_piece_and_is_not_downloaded(
    sessionmaker, tmp_path: Path
) -> None:
    link_id = await add(sessionmaker, POST.format(6))
    bot = FakeBot(tmp_path / "unused", size=LIMIT + 1)
    await step(bot, sessionmaker, config(tmp_path))
    row = await peek_of(sessionmaker, link_id)
    assert row.state == "big" and row.error == "" and bot.downloads == []


async def test_a_stored_file_is_used_without_a_forward(sessionmaker, tmp_path: Path) -> None:
    link_id = await add(sessionmaker, POST.format(7), file_id="stored")
    bot = FakeBot(clip(tmp_path / "v.mp4", 1))
    await step(bot, sessionmaker, config(tmp_path))
    assert bot.forwards == [] and (await peek_of(sessionmaker, link_id)).state == "ready"


async def test_telegram_saying_too_big_marks_it_big(sessionmaker, tmp_path: Path) -> None:
    link_id = await add(sessionmaker, POST.format(8), file_id="stored")
    bot = FakeBot(tmp_path / "unused", size=0)
    bot.too_big = True
    await step(bot, sessionmaker, config(tmp_path))
    assert (await peek_of(sessionmaker, link_id)).state == "big"


async def test_a_post_without_a_video_is_marked_none(sessionmaker, tmp_path: Path) -> None:
    link_id = await add(sessionmaker, POST.format(9))
    await step(FakeBot(None), sessionmaker, config(tmp_path))
    assert (await peek_of(sessionmaker, link_id)).state == "none"


async def test_a_failure_is_tried_again_later_from_the_kept_file(
    sessionmaker, tmp_path: Path
) -> None:
    link_id = await add(sessionmaker, POST.format(10))
    bot = FakeBot(tmp_path / "junk.mp4")
    (tmp_path / "junk.mp4").write_bytes(b"not a video")
    await step(bot, sessionmaker, config(tmp_path))
    row = await peek_of(sessionmaker, link_id)
    assert row.state == "failed" and row.attempts == 1 and row.file_id == "doc"
    assert not await step(bot, sessionmaker, config(tmp_path))
    bot.video = clip(tmp_path / "v.mp4", 1)
    async with sessionmaker() as session:  # an hour later
        (await session.get(VideoPeek, link_id)).next_at = datetime(2000, 1, 1)
        await session.commit()
    await step(bot, sessionmaker, config(tmp_path))
    row = await peek_of(sessionmaker, link_id)
    assert row.state == "ready" and row.attempts == 2
    assert len(bot.forwards) == 1  # the kept file: no second forward


async def test_a_piece_taken_away_while_it_was_cut_is_deleted_and_stays_off(
    sessionmaker, tmp_path: Path
) -> None:
    link_id = await add(sessionmaker, POST.format(9))
    bot = FakeBot(clip(tmp_path / "v.mp4", 2))
    fetch = bot.download

    async def owner_takes_it_away(file_id, destination: Path, timeout: int = 30) -> None:
        async with sessionmaker() as session:  # the owner presses «Убрать кусочек» meanwhile
            row = await session.get(VideoPeek, link_id)
            assert row is not None
            row.state = "off"
            await session.commit()
        await fetch(file_id, destination, timeout)

    bot.download = owner_takes_it_away
    config_ = config(tmp_path)
    assert await step(bot, sessionmaker, config_)
    row = await peek_of(sessionmaker, link_id)
    assert (row.state, row.token) == ("off", None)
    assert not list(config_.peeks_dir.glob("*.webp"))


class LocalBot(FakeBot):
    """The bot on our own Bot API server: getFile gives a path on the server's disk."""

    class session:  # noqa: N801 - the shape of aiogram's bot.session.api.is_local
        class api:  # noqa: N801
            is_local = True

    def __init__(self, video: Path, size: int, disk: Path) -> None:
        super().__init__(video, size)
        self.disk = disk

    async def get_file(self, file_id) -> File:
        shutil.copy(self.video, self.disk)  # the server fetched it from Telegram
        return File(
            file_id=file_id, file_unique_id="u", file_size=self.size, file_path=str(self.disk)
        )

    async def download_file(self, file_path, destination: Path, timeout: int = 30) -> None:
        shutil.copy(file_path, destination)
        self.downloads.append(destination)


def test_the_limit_is_20_mb_on_the_public_api_and_2_gb_on_our_server(tmp_path: Path) -> None:
    public, ours = FakeBot(None), LocalBot(tmp_path / "v", 1, tmp_path / "disk")
    assert (on_local(public), limit(public)) == (False, LIMIT)
    assert (on_local(ours), limit(ours)) == (True, LOCAL_LIMIT)


async def test_on_our_server_a_video_over_20_mb_gets_a_piece_and_the_servers_copy_is_removed(
    sessionmaker, tmp_path: Path
) -> None:
    link_id = await add(sessionmaker, POST.format(11), file_id="stored")
    disk = tmp_path / "server-copy.mp4"
    bot = LocalBot(clip(tmp_path / "v.mp4", 1), LIMIT + 1, disk)
    await step(bot, sessionmaker, config(tmp_path))
    row = await peek_of(sessionmaker, link_id)
    assert row.state == "ready" and not disk.exists()
    assert not bot.downloads[0].exists()


async def test_the_ones_too_big_go_back_into_the_queue_once_and_only_they(
    sessionmaker, tmp_path: Path
) -> None:
    big, ready = await add(sessionmaker, POST.format(12)), await add(sessionmaker, POST.format(13))
    async with sessionmaker() as session:
        session.add(VideoPeek(link_id=big, state="big", attempts=3, error="", size=LIMIT + 1))
        session.add(VideoPeek(link_id=ready, state="ready", attempts=1, error="", token=PIECE))
        await session.commit()
    now = datetime(2030, 1, 1)
    async with sessionmaker() as session:
        assert await Uow(session).peeks.retry_big(now) == 1
        await session.commit()
    row = await peek_of(sessionmaker, big)
    assert (row.state, row.attempts) == ("failed", 0)
    assert (await peek_of(sessionmaker, ready)).state == "ready"
    async with sessionmaker() as session:
        assert await Uow(session).peeks.retry_big(now) == 0


async def test_a_piece_cut_again_replaces_its_old_picture(sessionmaker, tmp_path: Path) -> None:
    link_id = await add(sessionmaker, POST.format(30), file_id="stored")
    bot = FakeBot(clip(tmp_path / "v.mp4", 1))
    await step(bot, sessionmaker, config(tmp_path))
    old = (await peek_of(sessionmaker, link_id)).token
    async with sessionmaker() as session:  # put back into the queue (alembic z8peekrecut)
        row = await session.get(VideoPeek, link_id)
        row.state, row.attempts, row.next_at = "failed", 0, datetime(2000, 1, 1)
        await session.commit()
    await step(bot, sessionmaker, config(tmp_path))
    row = await peek_of(sessionmaker, link_id)
    assert row.state == "ready" and row.token != old
    assert [p.name for p in (tmp_path / "peeks").iterdir()] == [f"{row.token}.webp"]
