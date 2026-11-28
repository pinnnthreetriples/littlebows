import asyncio
import logging
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from shop_bot.discord_ui import payload
from shop_bot.discord_ui.layout import DScreen
from shop_bot.discord_ui.photos import Photos


class FakeBot:
    def __init__(self, *, fail: bool = False, file_path: str | None = "photos/a.jpg") -> None:
        self.fail = fail
        self.get_file = AsyncMock(side_effect=self._get_file)
        self.download_file = AsyncMock(side_effect=self._download)
        self.file_path = file_path

    async def _get_file(self, file_id: str) -> SimpleNamespace:
        if self.fail:
            raise RuntimeError("telegram down")
        return SimpleNamespace(file_path=self.file_path)

    async def _download(self, file_path: str, destination: Path) -> None:
        await asyncio.sleep(0)
        destination.write_bytes(b"jpeg")


async def test_downloads_once_then_serves_from_cache(tmp_path: Path) -> None:
    bot = FakeBot()
    photos = Photos(bot, tmp_path / "cache")  # type: ignore[arg-type]
    first = await photos.photo_url("AgAC")
    assert first is not None and Path(first).read_bytes() == b"jpeg"
    assert Path(first).parent == tmp_path / "cache" and first.endswith(".jpg")
    assert await photos.photo_url("AgAC") == first
    assert bot.get_file.await_count == 1
    assert not list((tmp_path / "cache").glob("*.part"))


async def test_parallel_requests_download_once(tmp_path: Path) -> None:
    bot = FakeBot()
    photos = Photos(bot, tmp_path)  # type: ignore[arg-type]
    results = await asyncio.gather(*(photos.photo_url("AgAC") for _ in range(4)))
    assert len(set(results)) == 1 and results[0] is not None
    assert bot.get_file.await_count == 1


async def test_failure_is_logged_and_none(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    photos = Photos(FakeBot(fail=True), tmp_path)  # type: ignore[arg-type]
    with caplog.at_level(logging.WARNING):
        assert await photos.photo_url("AgAC") is None
    assert "could not be downloaded" in caplog.text
    assert await Photos(FakeBot(file_path=None), tmp_path).photo_url("x") is None  # type: ignore[arg-type]


class Source:
    def __init__(self, result: str | None = None, *, delay: float = 0, fail: bool = False) -> None:
        self.result, self.delay, self.fail = result, delay, fail

    async def photo_url(self, file_id: str) -> str | None:
        await asyncio.sleep(self.delay)
        if self.fail:
            raise RuntimeError("boom")
        return self.result


async def test_plain_screen_has_no_embed() -> None:
    built = await payload.build(DScreen("hi", []), None)
    assert (built.content, built.embed, built.file) == ("hi", None, None)
    assert built.send_kwargs().keys() == {"content", "view"}
    assert built.edit_kwargs()["attachments"] == [] and built.edit_kwargs()["embed"] is None


async def test_photo_screen_attaches_the_file_to_the_embed(tmp_path: Path) -> None:
    path = tmp_path / "pic.jpg"
    path.write_bytes(b"jpeg")
    screen = DScreen("", [], "text", "AgAC")
    built = await payload.build(screen, Source(str(path)))
    assert built.content is None and built.embed is not None and built.file is not None
    assert built.embed.description == "text"
    assert built.embed.image.url == "attachment://pic.jpg"
    assert built.send_kwargs()["file"] is built.file
    assert built.edit_kwargs()["attachments"] == [built.file]
    built.file.close()


@pytest.mark.parametrize(
    "source", [None, Source(None), Source("/no/such/file.jpg"), Source(fail=True)]
)
async def test_missing_photo_still_sends_the_embed(source: Source | None) -> None:
    built = await payload.build(DScreen("", [], "text", "AgAC"), source)
    assert built.embed is not None and built.file is None and built.embed.image.url is None
    assert "file" not in built.send_kwargs()


async def test_slow_photo_is_skipped_and_finishes_in_background(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(payload, "PHOTO_WAIT", 0.01)
    source = Source(str(tmp_path / "x.jpg"), delay=0.05)
    built = await payload.build(DScreen("", [], "text", "AgAC"), source)
    assert built.file is None
    await asyncio.sleep(0.1)  # the background download is left to finish
