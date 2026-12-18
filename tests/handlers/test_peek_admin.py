"""Part 5 of the video preview: the owner's switch «🎞 Предпоказ видео» in «🍀 Зона удачи», and
the button under a video the admin opens from the statistics that takes its piece away (it is
deleted and never made again) or gives it back (the queue makes it again)."""

from itertools import count
from pathlib import Path

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.games import peek
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter

POSTS = count(42)  # each video its own channel post


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        mymemory_api_base="https://mm.test/",
        peeks_dir=tmp_path / "peeks",
    )


async def add_video(maker: async_sessionmaker, state: str | None = None, token: str = "") -> int:
    async with maker() as s:
        link = VideoLink(url=f"https://t.me/c/123456/{next(POSTS)}")
        s.add(link)
        await s.flush()
        if state:
            s.add(VideoPeek(link_id=link.id, state=state, token=token or None))
        await s.commit()
        return link.id


async def row_of(maker: async_sessionmaker, link_id: int) -> VideoPeek | None:
    async with maker() as s:
        return await s.get(VideoPeek, link_id)


async def test_a_made_piece_is_taken_away_and_given_back(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    token = "a" * 22
    config.peeks_dir.mkdir()
    picture = peek.file_of(config.peeks_dir, token)
    picture.write_bytes(b"webp")
    link_id = await add_video(sessionmaker, "ready", token)
    await admin.say(f"/start vid_{link_id}")
    assert "кусочек для игры: готов" in admin.text()
    await admin.press("🚫 Убрать кусочек")
    row = await row_of(sessionmaker, link_id)
    assert row is not None and (row.state, row.token) == ("off", None)
    assert not picture.exists()
    assert "убран" in admin.text() and "↩️ Вернуть кусочек" in admin.buttons()
    await admin.press("↩️ Вернуть кусочек")
    assert await row_of(sessionmaker, link_id) is None  # the queue makes it again
    assert "ещё не сделан" in admin.text()


async def test_a_video_without_a_piece_yet_is_never_cut(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    link_id = await add_video(sessionmaker)
    await admin.say(f"/start vid_{link_id}")
    await admin.press("🚫 Убрать кусочек")
    row = await row_of(sessionmaker, link_id)
    assert row is not None and row.state == "off"
    async with sessionmaker() as s:
        assert await Uow(s).peeks.next_link(row.updated_at) is None


async def test_an_external_link_has_no_piece_to_take_away(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        link = VideoLink(url="https://mega.nz/file/abc#key")
        s.add(link)
        await s.commit()
    await admin.say(f"/start vid_{link.id}")
    assert "Убрать кусочек" not in " ".join(admin.buttons())


async def test_the_owner_turns_the_preview_on_and_sees_the_counts(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await add_video(sessionmaker, "ready", "b" * 22)
    await add_video(sessionmaker, "big")
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    assert "🎞 Кусочков готово: 1 · слишком большие: 1 · убрано: 0" in admin.text()
    assert len(admin.text()) < 4096  # still one Telegram message
    await admin.press("🎞 Предпоказ видео: выкл")
    async with sessionmaker() as s:
        assert await peek.on(Uow(s))
    assert "🎞 Предпоказ видео: вкл" in admin.buttons()
