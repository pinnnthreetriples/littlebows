"""A preview video reaches the shop through the bot while the Mini App waits for it."""

import time
from pathlib import Path

import pytest
from aiogram.types import PhotoSize, Video
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.samples import Sample
from shop_bot.repos.uow import Uow
from shop_bot.services import sample_intake
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter
from tests.webapp.samples_helpers import add_sample

URL = "https://games.test"
MB = 1024 * 1024


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        webapp_url=URL,
        samples_dir=tmp_path / "samples",
    )


async def _wait(maker: async_sessionmaker, user: int, kind: str, sample_id: int = 0, now=None):
    async with maker() as session:
        uow = Uow(session)
        await sample_intake.set_wait(uow, user, kind, sample_id, now or time.time())
        await uow.commit()


async def _samples(maker: async_sessionmaker) -> list[Sample]:
    async with maker() as session:
        return await Uow(session).samples.all()


async def _video(chat: Chatter, file_id: str, size: int = MB, caption: str | None = None) -> None:
    thumb = PhotoSize(file_id=f"t-{file_id}", file_unique_id="t", width=9, height=9, file_size=9)
    video = Video(
        file_id=file_id,
        file_unique_id=file_id,
        width=9,
        height=9,
        duration=5,
        file_size=size,
        mime_type="video/mp4",
        thumbnail=thumb,
    )
    await chat._incoming(video=video, caption=caption)


def _reply(chat: Chatter):
    return [c for c in chat.session.calls if type(c).__name__ == "SendMessage"][-1]


async def test_a_video_makes_a_hidden_draft_with_its_thumbnail(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _wait(sessionmaker, ADMIN_ID, "new")
    await _video(admin, "vid1", caption="Закат у моря")
    [sample] = await _samples(sessionmaker)
    assert (sample.title, sample.visible, sample.video_file_id) == ("Закат у моря", False, "vid1")
    assert sample.cover_file_id == "t-vid1"
    names = sorted(p.name for p in config.samples_dir.iterdir())
    assert names == sorted([sample.video_path, sample.cover_path])
    assert sample.video_path.endswith(".mp4") and sample.cover_path.endswith(".jpg")
    reply = _reply(admin)
    assert "Пробник добавлен как черновик" in reply.text
    button = reply.reply_markup.inline_keyboard[0][0]
    assert button.web_app.url == f"{URL}/next/?p=samples&edit={sample.id}"
    async with sessionmaker() as session:
        assert await sample_intake.get_wait(Uow(session), ADMIN_ID) is None


async def test_without_a_caption_the_draft_is_numbered(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await add_sample(sessionmaker, config.samples_dir, "old")
    await _wait(sessionmaker, ADMIN_ID, "new")
    await _video(admin, "vid2")
    assert [s.title for s in await _samples(sessionmaker)] == ["old", "Пробник 2"]


async def test_too_big_a_video_is_refused_and_nothing_is_made(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _wait(sessionmaker, ADMIN_ID, "new")
    await _video(admin, "big", size=21 * MB)
    assert _reply(admin).text == "Видео слишком большое (до 20 МБ). Пришлите ролик покороче."
    assert await _samples(sessionmaker) == []
    assert not config.samples_dir.exists() or not any(config.samples_dir.iterdir())


async def test_no_wait_or_an_expired_one_leaves_the_video_to_the_others(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _video(admin, "stray")
    await _wait(sessionmaker, ADMIN_ID, "new", now=time.time() - 16 * 60)
    await _video(admin, "late")
    assert await _samples(sessionmaker) == []
    assert "Не понял" in _reply(admin).text  # the bot's usual hint


async def test_a_players_video_is_never_taken(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _wait(sessionmaker, USER_ID, "new")  # even a wait left in the settings
    await client.say("/start")
    await _video(client, "player")
    assert await _samples(sessionmaker) == []


async def test_cancel_drops_the_wait(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await _wait(sessionmaker, ADMIN_ID, "new")
    await admin.press_data("a:samples:cancel:0:1:")
    assert admin.text().startswith(sample_intake.CANCELLED)
    await _video(admin, "after")
    assert await _samples(sessionmaker) == []


async def test_replacing_the_video_deletes_the_old_file_and_keeps_the_cover(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    sample_id = await add_sample(sessionmaker, config.samples_dir, "clip")
    await _wait(sessionmaker, ADMIN_ID, "video", sample_id)
    await _video(admin, "newvid")
    [sample] = await _samples(sessionmaker)
    assert sample.video_file_id == "newvid" and sample.cover_path == "c-clip.jpg"
    names = sorted(p.name for p in config.samples_dir.iterdir())
    assert names == sorted(["c-clip.jpg", sample.video_path])
    assert "Видео пробника заменено" in _reply(admin).text


async def test_the_cover_takes_a_picture_and_refuses_a_video(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    sample_id = await add_sample(sessionmaker, config.samples_dir, "clip")
    await _wait(sessionmaker, ADMIN_ID, "cover", sample_id)
    await _video(admin, "wrong")
    assert _reply(admin).text == sample_intake.NEED_PICTURE
    await admin.send_photo("pic")
    [sample] = await _samples(sessionmaker)
    assert sample.cover_file_id == "pic" and sample.cover_path != "c-clip.jpg"
    assert sorted(p.name for p in config.samples_dir.iterdir()) == sorted(
        ["v-clip.mp4", sample.cover_path]
    )


async def test_a_wait_for_a_deleted_sample_ends_politely(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _wait(sessionmaker, ADMIN_ID, "video", 999)
    await _video(admin, "orphan")
    assert _reply(admin).text == sample_intake.GONE
    assert await _samples(sessionmaker) == []


async def test_a_wrong_format_is_refused(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await _wait(sessionmaker, ADMIN_ID, "new")
    await admin.send_document("clip.avi", mime_type="video/x-msvideo", size=MB)
    assert _reply(admin).text == sample_intake.BAD_FORMAT
    await admin.send_photo("pic")
    assert _reply(admin).text == sample_intake.NEED_VIDEO
    assert await _samples(sessionmaker) == []
