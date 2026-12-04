"""GIFs and videos of screens go into a backup and come back as what they were."""

import json
import sqlite3
import zipfile
from contextlib import closing
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy.ext.asyncio import create_async_engine

from shop_bot.db.base import Base
from shop_bot.db.session import make_sessionmaker
from shop_bot.handlers.admin import backup as backup_panel
from shop_bot.repos.uow import Uow
from shop_bot.restore import reupload, rewrite_ids
from shop_bot.services.backup import DB_NAME, MANIFEST, build_archive
from shop_bot.services.errors import Notice
from shop_bot.services.seed import seed

MEDIA = [("AAA", "animation"), ("BBB", "video"), ("CCC", "photo")]


class FakeBot:
    async def download(self, file_id: str) -> BytesIO:
        return BytesIO(f"data:{file_id}".encode())


async def _archive(tmp_path: Path) -> zipfile.ZipFile:
    url = f"sqlite+aiosqlite:///{tmp_path / 'bot.db'}"
    engine = create_async_engine(url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with make_sessionmaker(engine)() as session:
        await seed(session)
        uow = Uow(session)
        for screen, (file_id, kind) in zip(await uow.screens.all(), MEDIA, strict=False):
            screen.photo_file_id, screen.media_kind = file_id, kind
        await uow.commit()
        data, saved, total = await build_archive(FakeBot(), uow, url)  # type: ignore[arg-type]
    await engine.dispose()
    assert (saved, total) == (3, 3)
    return zipfile.ZipFile(BytesIO(data))


async def test_the_manifest_has_the_kinds_and_the_files_their_extensions(tmp_path: Path) -> None:
    archive = await _archive(tmp_path)
    manifest = json.loads(archive.read(MANIFEST))
    assert manifest["kinds"] == {"AAA": "animation", "BBB": "video", "CCC": "photo"}
    names = manifest["files"]
    assert names["CCC"].endswith(".jpg")
    assert names["AAA"].endswith(".mp4") and names["BBB"].endswith(".mp4")
    assert archive.read(names["AAA"]) == b"data:AAA"


class Uploader:
    """A bot that gives every uploaded file a new id of the kind of the method used."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str]] = []
        self.deleted: list[int] = []

    def _sent(self, method: str, name: str) -> SimpleNamespace:
        self.calls.append((method, name))
        new = f"new-{name}"
        return SimpleNamespace(
            message_id=len(self.calls),
            photo=[SimpleNamespace(file_id=new + "-small"), SimpleNamespace(file_id=new)]
            if method == "photo"
            else None,
            animation=SimpleNamespace(file_id=new) if method == "animation" else None,
            video=SimpleNamespace(file_id=new) if method == "video" else None,
        )

    async def send_photo(self, chat: int, upload: Any, **kw: Any) -> SimpleNamespace:
        return self._sent("photo", upload.filename)

    async def send_animation(self, chat: int, upload: Any, **kw: Any) -> SimpleNamespace:
        return self._sent("animation", upload.filename)

    async def send_video(self, chat: int, upload: Any, **kw: Any) -> SimpleNamespace:
        return self._sent("video", upload.filename)

    async def delete_message(self, chat: int, message_id: int) -> None:
        self.deleted.append(message_id)


async def test_each_kind_is_uploaded_with_its_own_method(tmp_path: Path) -> None:
    archive = await _archive(tmp_path)
    bot = Uploader()
    mapping = await reupload(bot, 1, archive)  # type: ignore[arg-type]
    assert sorted(m for m, _ in bot.calls) == ["animation", "photo", "video"]
    assert mapping == {
        "AAA": "new-0000.mp4",
        "BBB": "new-0001.mp4",
        "CCC": "new-0002.jpg",
    }
    assert sorted(bot.deleted) == [1, 2, 3]
    restored = tmp_path / "restored.db"
    restored.write_bytes(archive.read(DB_NAME))
    rewrite_ids(restored, mapping)
    with closing(sqlite3.connect(restored)) as conn:
        rows = conn.execute(
            "SELECT photo_file_id, media_kind FROM screens WHERE photo_file_id IS NOT NULL"
        ).fetchall()
    assert sorted(rows) == [
        ("new-0000.mp4", "animation"),
        ("new-0001.mp4", "video"),
        ("new-0002.jpg", "photo"),
    ]


async def test_an_old_backup_without_kinds_restores_as_photos() -> None:
    out = BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr("media/0000.jpg", b"jpg")
        archive.writestr(
            MANIFEST,
            json.dumps({"created": "2026-01-01T00:00:00", "files": {"OLD": "media/0000.jpg"}}),
        )
    bot = Uploader()
    mapping = await reupload(bot, 1, zipfile.ZipFile(out))  # type: ignore[arg-type]
    assert bot.calls == [("photo", "0000.jpg")] and mapping == {"OLD": "new-0000.jpg"}


async def test_a_file_telegram_did_not_turn_into_the_kind_is_left_unmapped() -> None:
    out = BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr("media/0000.mp4", b"mp4")
        archive.writestr(
            MANIFEST, json.dumps({"files": {"X": "media/0000.mp4"}, "kinds": {"X": "video"}})
        )

    class Odd(Uploader):
        async def send_video(self, chat: int, upload: Any, **kw: Any) -> SimpleNamespace:
            return SimpleNamespace(message_id=1, photo=None, animation=None, video=None)

    assert await reupload(Odd(), 1, zipfile.ZipFile(out)) == {}  # type: ignore[arg-type]


async def test_a_backup_too_big_for_a_bot_is_refused_with_a_hint(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def huge(*args: Any) -> tuple[bytes, int, int]:
        return b"x" * (51 * 1024 * 1024), 1, 1

    monkeypatch.setattr(backup_panel, "build_archive", huge)
    ctx = SimpleNamespace(
        config=SimpleNamespace(database_url="sqlite+aiosqlite:///x.db"), bot=None, uow=None
    )
    with pytest.raises(Notice, match="Архив весит 51 МБ"):
        await backup_panel.send_backup(ctx, 1)  # type: ignore[arg-type]
