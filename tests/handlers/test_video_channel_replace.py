from aiogram.types import Chat
from sqlalchemy import select

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import CHANNEL_KEY, ChannelVideo
from tests.handlers.test_video_sources import open_sources
from tests.unit.starter_channel_fakes import MAIN, MAIN_URLS, START, channels

NEW = "-1007777777777"


async def connect(admin, bot, monkeypatch, sessionmaker):
    await channels(sessionmaker)

    async def get_chat(reference):
        return Chat(id=int(reference), type="channel", title=f"Канал {reference}")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    await open_sources(admin)


async def active_urls(sessionmaker):
    async with sessionmaker() as session:
        rows = await session.scalars(select(VideoLink).where(VideoLink.active.is_(True)))
        return {row.url for row in rows}


async def test_main_screen_shows_the_connected_channel_and_the_choices(
    admin, bot, monkeypatch, sessionmaker
):
    await connect(admin, bot, monkeypatch, sessionmaker)
    await admin.press("✏️ Основной")
    text = admin.text()
    assert MAIN in text and "В архиве из этого канала: 8 видео" in text
    assert "Из других каналов" not in text
    assert admin.buttons()[:2] == ["🔁 Заменить канал", "➕ Сменить, прежние оставить"]
    assert not any("Убрать видео" in label for label in admin.buttons())


async def test_replace_asks_first_and_removes_the_old_videos_only_after_confirmation(
    admin, bot, monkeypatch, sessionmaker
):
    await connect(admin, bot, monkeypatch, sessionmaker)
    await admin.press("✏️ Основной")
    await admin.press("🔁 Заменить канал")
    await admin.say(NEW)
    text = admin.text()
    assert "Заменить основной канал?" in text and MAIN in text and NEW in text
    assert "Из выдачи уберутся: 8 видео" in text and "бот пока не знает ни одного" in text
    assert await active_urls(sessionmaker) >= set(MAIN_URLS)  # nothing is changed yet
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL_KEY) == MAIN
    await admin.press("⚠️ Всё равно заменить")
    assert "✅ Канал заменён. Из выдачи убрано: 8 видео." in admin.text()
    assert NEW in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL_KEY) == NEW
    assert not await active_urls(sessionmaker) & set(MAIN_URLS)


async def test_keeping_the_old_videos_changes_only_the_channel(
    admin, bot, monkeypatch, sessionmaker
):
    await connect(admin, bot, monkeypatch, sessionmaker)
    await admin.press("✏️ Основной")
    await admin.press("➕ Сменить, прежние оставить")
    await admin.say(NEW)
    assert "✅ Сохранено." in admin.text()
    await admin.press("✏️ Основной")
    assert "Из других каналов: 8 видео" in admin.text()
    assert await active_urls(sessionmaker) >= set(MAIN_URLS)


async def test_old_videos_are_cleaned_only_when_the_new_channel_has_its_own(
    admin, bot, monkeypatch, sessionmaker
):
    await connect(admin, bot, monkeypatch, sessionmaker)
    await admin.press("✏️ Основной")
    await admin.press("➕ Сменить, прежние оставить")
    await admin.say(NEW)
    await admin.press("✏️ Основной")
    await admin.press("🧹 Убрать видео других каналов (8)")
    assert "ни одного видео" in admin.alerts()[-1]
    assert await active_urls(sessionmaker) >= set(MAIN_URLS)
    async with sessionmaker() as session:
        session.add(VideoLink(url="https://t.me/c/7777777777/1", active=True))
        await session.commit()
    await admin.press("🧹 Убрать видео других каналов (8)")
    assert "Останется: 1 видео этого канала" in admin.text()
    await admin.press("✅ Убрать 8")
    assert "✅ Из выдачи убрано: 8 видео." in admin.text()
    urls = await active_urls(sessionmaker)
    assert "https://t.me/c/7777777777/1" in urls and not urls & set(MAIN_URLS)


async def test_replace_refuses_the_current_and_the_beginners_channel(
    admin, bot, monkeypatch, sessionmaker
):
    await connect(admin, bot, monkeypatch, sessionmaker)
    await admin.press("✏️ Основной")
    await admin.press("🔁 Заменить канал")
    await admin.say(MAIN)
    assert "уже основной" in admin.text()
    await admin.say(START)
    assert "отличный от канала новичков" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL_KEY) == MAIN


async def test_beginners_screen_shows_the_connected_channel_before_any_change(
    admin, bot, monkeypatch, sessionmaker
):
    await connect(admin, bot, monkeypatch, sessionmaker)
    await admin.press("✏️ Новичков")
    assert START in admin.text() and "🔁 Сменить канал" in admin.buttons()


async def test_admin_menu_counts_the_beginners_videos_apart_from_the_archive(admin, sessionmaker):
    await channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        before = len([v for v in await uow.video_starter.inventory() if v.active])
        await uow.videos.capture(ChannelVideo(int(START), 99, None, "s99", "s-unique99", "video"))
        await uow.commit()
    await admin.say("/admin")
    assert "🎬 Видео в архиве: 8" in admin.text()
    assert f"🎞 Видео для новичков: {before + 1}" in admin.text()
