"""Posts in the premium channel: roles, repeats, edits, replaced media, albums and the admin text."""

from types import SimpleNamespace

from aiogram import Bot
from aiogram.methods import SendMessage
from aiogram.types import Chat, MessageEntity, Video

from shop_bot.handlers.channel import on_channel_post
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL, channel_video
from tests.handlers.harness import RecordingSession
from tests.unit.premium_fakes import MAIN, PREMIUM, START, post, roles, three_channels, url
from tests.unit.stars_fakes import CONFIG, TEST_TOKEN


def message(chat_id: str, number: int, unique: str, **extra) -> SimpleNamespace:
    video = Video(file_id=f"file-{unique}", file_unique_id=unique, width=1, height=1, duration=1)
    chat = Chat(id=int(chat_id), type="channel", title="Премиум")
    return SimpleNamespace(chat=chat, message_id=number, video=video, document=None, **extra)


async def deliver(maker, msg: SimpleNamespace) -> list[str]:
    """Runs the channel handler; returns the texts it sent to the admins."""
    session = RecordingSession()
    async with maker() as db:
        await on_channel_post(msg, Uow(db), Bot(TEST_TOKEN, session=session), CONFIG)
    return [call.text for call in session.calls if isinstance(call, SendMessage)]


async def connect(maker) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, MAIN)
        await uow.settings.set(PREMIUM_CHANNEL, PREMIUM)
        await uow.commit()


async def test_a_new_premium_post_is_premium_and_told_without_the_archive_counter(sessionmaker):
    await connect(sessionmaker)
    texts = await deliver(sessionmaker, message(PREMIUM, 7, "p7"))
    assert texts and all(
        text == "💎 Новое премиум-видео из «Премиум» (пост №7) добавлено, "
        "в обычную продажу оно не попадает. "
        "Черновик выпуска создан: задайте цену и тираж в «Видео › Премиум»."
        for text in texts
    )
    assert await roles(sessionmaker) == {url(PREMIUM, 7): ("premium", True)}
    async with sessionmaker() as session:
        assert await Uow(session).videos.count() == 0


async def test_a_repeat_or_an_edit_of_a_premium_post_changes_and_says_nothing(sessionmaker):
    await connect(sessionmaker)
    await deliver(sessionmaker, message(PREMIUM, 7, "p7"))
    assert await deliver(sessionmaker, message(PREMIUM, 7, "p7")) == []
    async with sessionmaker() as session:
        result = await Uow(session).videos.capture_post(post(PREMIUM, 7, "p7"))
    assert (result.created, result.role, result.skipped) == (False, "premium", False)
    assert len(await roles(sessionmaker)) == 1


async def test_replaced_media_in_a_premium_post_is_skipped(sessionmaker):
    await connect(sessionmaker)
    await deliver(sessionmaker, message(PREMIUM, 7, "p7"))
    async with sessionmaker() as session:
        uow = Uow(session)
        result = await uow.videos.capture_post(post(PREMIUM, 7, "other-file"))
        await uow.commit()
        assert result.skipped and result.role == "premium" and not result.created
        assert not await uow.videos.capture(post(PREMIUM, 7, "other-file"))
    assert list(await roles(sessionmaker)) == [url(PREMIUM, 7)]


async def test_an_album_makes_one_premium_video_per_item(sessionmaker):
    await connect(sessionmaker)
    for number in (10, 11, 12):
        await deliver(sessionmaker, message(PREMIUM, number, f"album-{number}", media_group_id="g"))
    assert {role for role, _ in (await roles(sessionmaker)).values()} == {"premium"}
    assert len(await roles(sessionmaker)) == 3


async def test_a_file_from_the_ordinary_archive_becomes_premium_with_a_warning(sessionmaker):
    await connect(sessionmaker)
    await deliver(sessionmaker, message(MAIN, 1, "shared"))
    async with sessionmaker() as session:
        assert await Uow(session).videos.count() == 1
    texts = await deliver(sessionmaker, message(PREMIUM, 5, "shared"))
    assert texts
    assert all("⚠️ Этот файл уже был в обычном архиве" in text for text in texts)
    assert all("(пост №5)" in text for text in texts)
    async with sessionmaker() as session:
        assert await Uow(session).videos.count() == 0
        assert await Uow(session).videos.premium_count() == 1


async def test_a_file_in_the_beginners_plan_is_not_promoted_and_the_admin_is_warned(sessionmaker):
    await three_channels(sessionmaker)
    texts = await deliver(sessionmaker, message(PREMIUM, 9, f"unique-{START}-1"))
    assert texts and all("стоит в подборке новичков" in text for text in texts)
    async with sessionmaker() as session:
        assert await Uow(session).videos.premium_count() == 1


async def test_a_main_channel_post_still_reports_the_archive(sessionmaker):
    await connect(sessionmaker)
    texts = await deliver(sessionmaker, message(MAIN, 3, "m3"))
    assert texts and all(
        "добавлено в архив" in text and "Обычный архив: 1" in text for text in texts
    )


async def test_posts_of_unknown_channels_are_ignored(sessionmaker):
    await connect(sessionmaker)
    assert await deliver(sessionmaker, message("-1002222222222", 1, "x")) == []
    assert await roles(sessionmaker) == {}


def test_the_caption_and_its_entities_travel_with_the_post():
    entity = MessageEntity(type="bold", offset=0, length=3)
    msg = message(PREMIUM, 7, "p7", caption="Три слова", caption_entities=[entity])
    video = channel_video(msg, int(PREMIUM), 7, None)
    assert video is not None
    assert video.caption == "Три слова"
    assert video.caption_entities == ({"type": "bold", "offset": 0, "length": 3},)
    bare = channel_video(message(PREMIUM, 8, "p8"), int(PREMIUM), 8, None)
    assert bare is not None and (bare.caption, bare.caption_entities) == ("", ())


async def test_a_main_channel_post_of_a_held_back_file_does_not_blame_the_premium_channel(
    sessionmaker,
):
    await three_channels(sessionmaker)
    await deliver(sessionmaker, message(PREMIUM, 9, f"unique-{START}-1"))
    assert await deliver(sessionmaker, message(MAIN, 9, f"unique-{START}-1")) == []


async def test_a_premium_channel_post_never_reaches_the_ordinary_archive_notice(sessionmaker):
    await three_channels(sessionmaker)
    texts = await deliver(sessionmaker, message(PREMIUM, 21, "unique-brand-new"))
    assert texts and all("Новое видео" not in text for text in texts)
    assert any("премиум" in text for text in texts)
