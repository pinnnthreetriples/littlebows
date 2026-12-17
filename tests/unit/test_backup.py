import json
import sqlite3
import zipfile
from contextlib import closing
from datetime import datetime
from io import BytesIO
from pathlib import Path

import pytest
from sqlalchemy.ext.asyncio import create_async_engine

from shop_bot.db.base import Base
from shop_bot.db.session import make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.restore import rewrite_ids
from shop_bot.services.backup import DB_NAME, MANIFEST, build_archive
from shop_bot.services.broadcast import parse_link_buttons
from shop_bot.services.seed import seed


class FakeBot:
    async def download(self, file_id: str) -> BytesIO:
        return BytesIO(f"image:{file_id}".encode())


async def test_archive_contains_database_and_images(tmp_path: Path) -> None:
    url = f"sqlite+aiosqlite:///{tmp_path / 'bot.db'}"
    engine = create_async_engine(url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with make_sessionmaker(engine)() as session:
        await seed(session)
        uow = Uow(session)
        screen = await uow.screens.get("main")
        assert screen is not None
        screen.photo_file_id = "AAA"
        draft = {"chat_id": 1, "message_id": 2}
        await uow.one_off.start(draft, datetime(2026, 12, 17))
        await uow.commit()
        data, saved, total = await build_archive(FakeBot(), uow, url)  # type: ignore[arg-type]
    await engine.dispose()
    archive = zipfile.ZipFile(BytesIO(data))
    manifest = json.loads(archive.read(MANIFEST))
    assert (saved, total) == (1, 1)
    assert archive.read(manifest["files"]["AAA"]) == b"image:AAA"
    restored = tmp_path / "restored.db"
    restored.write_bytes(archive.read(DB_NAME))
    rewrite_ids(restored, {"AAA": "BBB"})
    with closing(sqlite3.connect(restored)) as conn:
        row = conn.execute("SELECT photo_file_id FROM screens WHERE key='main'").fetchone()
        # A broadcast being sent then is not sent again by a restored bot.
        assert conn.execute("SELECT * FROM one_off_broadcasts").fetchall() == []
    assert row == ("BBB",)


def test_link_buttons_parse_and_validate() -> None:
    rows = parse_link_buttons("Сайт | https://example.com\nКанал | https://t.me/channel")
    assert [r[0].url for r in rows] == ["https://example.com", "https://t.me/channel"]
    with pytest.raises(ValueError):
        parse_link_buttons("Без ссылки")
