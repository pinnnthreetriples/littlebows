"""The web chat's copies of files: a name appears only when its file is whole, whatever breaks."""

import asyncio
import os
from pathlib import Path
from typing import Any

import pytest
from aiogram import Bot
from aiogram.types import BufferedInputFile
from aiohttp import ClientPayloadError

from shop_bot.webchat import files
from tests.handlers.harness import TEST_TOKEN, RecordingSession


class HalfTelegram(RecordingSession):
    """A file comes in two halves: the second once `go` is set, or `error` in its place."""

    def __init__(self, error: BaseException | None = None) -> None:
        super().__init__()
        self.error = error
        self.half, self.go = asyncio.Event(), asyncio.Event()

    async def stream_content(self, *args: Any, **kwargs: Any):
        yield b"first "
        self.half.set()
        if self.error is not None:
            raise self.error
        await self.go.wait()
        yield b"second"


async def _read(bot: Bot, ref: str) -> bytes:
    return (await files.local_path(bot, ref)).read_bytes()


async def test_a_second_request_during_the_download_gets_the_whole_file() -> None:
    telegram = HalfTelegram()
    bot = Bot(TEST_TOKEN, session=telegram)
    first = asyncio.create_task(_read(bot, "video-1"))
    await telegram.half.wait()
    second = asyncio.create_task(_read(bot, "video-1"))
    await asyncio.sleep(0.05)
    telegram.go.set()
    assert await asyncio.gather(first, second) == [b"first second"] * 2
    assert len(list(files.CACHE.iterdir())) == 1


@pytest.mark.parametrize(
    ("error", "raised"),
    [
        (ClientPayloadError("cut short"), files.Missing),
        (ConnectionResetError(), files.Missing),
        (asyncio.CancelledError(), asyncio.CancelledError),  # the bot is being stopped
    ],
    ids=["payload", "connection", "stopped"],
)
async def test_a_download_cut_short_leaves_nothing_and_is_fetched_again(
    error: BaseException, raised: type[BaseException]
) -> None:
    with pytest.raises(raised):
        await files.local_path(Bot(TEST_TOKEN, session=HalfTelegram(error)), "video-1")
    assert list(files.CACHE.iterdir()) == []
    assert await _read(Bot(TEST_TOKEN, session=RecordingSession()), "video-1") == b"file"


async def test_what_a_killed_download_left_is_cleaned(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(files, "CACHE_KEEP", 1)
    files.CACHE.mkdir(parents=True)
    forgotten, running = files.CACHE / "a.1.part", files.CACHE / "b.2.part"
    forgotten.write_bytes(b"half")
    running.write_bytes(b"half")
    os.utime(forgotten, (1, 1))
    path = await files.local_path(Bot(TEST_TOKEN, session=RecordingSession()), "photo-1")
    # a download under way is neither removed nor counted among the files kept
    assert sorted(files.CACHE.iterdir()) == sorted([path, running])


def test_an_upload_cut_short_is_written_again(monkeypatch: pytest.MonkeyPatch) -> None:
    write = Path.write_bytes

    def full_disk(path: Path, data: bytes) -> int:
        write(path, data[:2])
        raise OSError("no space left")

    picture = BufferedInputFile(b"picture", "p.jpg")
    monkeypatch.setattr(Path, "write_bytes", full_disk)
    with pytest.raises(OSError, match="no space"):
        files.ref_of(picture)
    assert list(files.UPLOADS.iterdir()) == []
    monkeypatch.setattr(Path, "write_bytes", write)
    ref = files.ref_of(picture)
    assert ref is not None
    assert (files.UPLOADS / ref.removeprefix(files.UPLOAD_PREFIX)).read_bytes() == b"picture"
