from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest
from telethon import types
from telethon.errors import RPCError

from shop_bot.services.copier.engine import ChannelCopier
from tests.unit.copier_fakes import FakeClient, make, msg


def photo(mid: int, text: str = "cap", **kw: Any) -> SimpleNamespace:
    kw.setdefault("file", None)
    return msg(mid, text, media=types.MessageMediaPhoto(), document=None, **kw)


class FlakyClient(FakeClient):
    """Fails send_file with an RPC error while the file argument is a message media object."""

    async def send_file(self, entity: Any, file: Any, **kw: Any) -> Any:
        is_media = isinstance(file, types.MessageMediaPhoto) or (
            isinstance(file, list) and file and isinstance(file[0], types.MessageMediaPhoto)
        )
        if is_media:
            raise RPCError(request=None, message="MEDIA_EMPTY")
        return await super().send_file(entity, file, **kw)


def downloads(
    copier: ChannelCopier, tmp_path: Any, *, missing: set[int] = frozenset()
) -> list[int]:  # type: ignore[assignment]
    seen: list[int] = []

    async def fake_download(message: Any) -> str | None:
        seen.append(message.id)
        if message.id in missing:
            return None
        path = tmp_path / f"{message.id}.jpg"
        path.write_bytes(b"x")
        return str(path)

    copier._download = fake_download  # type: ignore[method-assign]
    return seen


@pytest.mark.asyncio
async def test_same_account_reuses_media_without_download(tmp_path: Any) -> None:
    client = FakeClient([photo(1)])
    copier = make(client, client)
    seen = downloads(copier, tmp_path)
    result = await copier.run()
    assert result["copied"] == 1 and seen == []
    assert isinstance(client.files[0]["file"], types.MessageMediaPhoto)
    assert client.files[0]["caption"] == "cap"


@pytest.mark.asyncio
async def test_reuse_ignores_size_limit_because_nothing_is_downloaded(tmp_path: Any) -> None:
    big = photo(1, file=SimpleNamespace(size=500 * 1024 * 1024))
    client = FakeClient([big])
    copier = make(client, client)
    downloads(copier, tmp_path)
    result = await copier.run()
    assert result["copied"] == 1 and result["skipped"] == 0


@pytest.mark.asyncio
async def test_bot_writer_still_downloads(tmp_path: Any) -> None:
    writer = FakeClient(bot=True)
    copier = make(FakeClient([photo(1)]), writer)
    seen = downloads(copier, tmp_path)
    await copier.run()
    assert seen == [1] and isinstance(writer.files[0]["file"], str)


@pytest.mark.asyncio
@pytest.mark.parametrize("protected", ["source", "message"])
async def test_protected_source_downloads(tmp_path: Any, protected: str) -> None:
    client = FakeClient([photo(1, noforwards=protected == "message")])
    copier = make(client, client)
    copier.source_entity = SimpleNamespace(noforwards=protected == "source")
    seen = downloads(copier, tmp_path)
    await copier.run()
    assert seen == [1] and isinstance(client.files[0]["file"], str)


@pytest.mark.asyncio
async def test_direct_send_error_falls_back_to_download(tmp_path: Any) -> None:
    client = FlakyClient([photo(1)])
    copier = make(client, client)
    seen = downloads(copier, tmp_path)
    result = await copier.run()
    assert result["copied"] == 1 and result["failed"] == 0
    assert seen == [1] and isinstance(client.files[0]["file"], str)


@pytest.mark.asyncio
async def test_album_is_reused_without_download(tmp_path: Any) -> None:
    client = FakeClient([photo(1, grouped_id=5), photo(2, "", grouped_id=5)])
    copier = make(client, client)
    seen = downloads(copier, tmp_path)
    result = await copier.run()
    assert result["copied"] == 2 and seen == []
    assert len(client.files) == 1 and len(client.files[0]["file"]) == 2
    assert client.files[0]["caption"] == ["cap", ""]


@pytest.mark.asyncio
async def test_album_direct_error_falls_back_to_download(tmp_path: Any) -> None:
    client = FlakyClient([photo(1, grouped_id=5), photo(2, grouped_id=5)])
    copier = make(client, client)
    seen = downloads(copier, tmp_path)
    result = await copier.run()
    assert result["copied"] == 2 and seen == [1, 2]
    assert len(client.files[0]["file"]) == 2 and isinstance(client.files[0]["file"][0], str)


@pytest.mark.asyncio
async def test_album_item_that_fails_to_download_is_counted(tmp_path: Any) -> None:
    writer = FakeClient(bot=True)
    copier = make(FakeClient([photo(i, grouped_id=5) for i in (1, 2, 3)]), writer)
    downloads(copier, tmp_path, missing={2})
    result = await copier.run()
    assert result["copied"] == 2 and result["failed"] == 1
    assert len(writer.files[0]["file"]) == 2


class AlbumFails(FakeClient):
    async def send_file(self, entity: Any, file: Any, **kw: Any) -> Any:
        if isinstance(file, list):
            raise RPCError(request=None, message="ALBUM_PHOTOS_TOO_MANY")
        return await super().send_file(entity, file, **kw)


@pytest.mark.asyncio
async def test_album_fallback_sends_kept_items_and_saves_progress(tmp_path: Any) -> None:
    big = photo(2, grouped_id=5, file=SimpleNamespace(size=500 * 1024 * 1024))
    reader = FakeClient([photo(1, grouped_id=5), big, photo(3, grouped_id=5)])
    writer = AlbumFails(bot=True)
    copier = make(reader, writer, max_file_mb=1)
    seen = downloads(copier, tmp_path)
    saved: list[int] = []

    async def progress(_c: int, _f: int, _s: int, last: int) -> None:
        saved.append(last)

    copier.progress_cb = progress
    result = await copier.run()
    # The oversized item is counted once, the others are posted one by one with progress per item.
    assert (result["copied"], result["skipped"], result["failed"]) == (2, 1, 0)
    assert 2 not in seen and saved[:2] == [1, 3]
    assert [f["file"] for f in writer.files] == [str(tmp_path / "1.jpg"), str(tmp_path / "3.jpg")]


@pytest.mark.asyncio
async def test_album_fallback_reuses_downloaded_files_and_removes_them(tmp_path: Any) -> None:
    writer = AlbumFails(bot=True)
    copier = make(FakeClient([photo(i, grouped_id=5) for i in (1, 2)]), writer)
    seen = downloads(copier, tmp_path)
    result = await copier.run()
    # Each file is downloaded once for the group send and reused for the item-by-item fallback.
    assert result["copied"] == 2 and seen == [1, 2]
    assert [f["file"] for f in writer.files] == [str(tmp_path / "1.jpg"), str(tmp_path / "2.jpg")]
    assert list(tmp_path.iterdir()) == []
