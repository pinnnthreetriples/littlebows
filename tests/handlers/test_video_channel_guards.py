from aiogram.types import Chat

from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY
from tests.handlers.test_video_sources import change_channel, open_sources

ARCHIVE = "-1001234567890"
URLS = [f"https://t.me/c/1234567890/{n}" for n in range(1, 4)]


async def test_owner_is_told_to_configure_main_before_reclassifying_archive(
    admin, bot, monkeypatch, sessionmaker
):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.add_links(URLS)
        await uow.commit()

    async def get_chat(reference):
        return Chat(id=int(reference), type="channel", title="Archive")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    await open_sources(admin)
    await change_channel(admin, "starter")
    await admin.say(ARCHIVE)
    assert "Сначала сохраните основной канал" in admin.text()
    assert "Архив не изменён" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 3
        assert await uow.settings.get(CHANNEL) == ""


async def test_owner_cannot_select_numeric_main_hidden_behind_legacy_username(
    admin, bot, monkeypatch, sessionmaker
):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, "@archive")
        await uow.videos.add_links(URLS)
        await uow.commit()

    async def get_chat(reference):
        return Chat(id=int(ARCHIVE), type="channel", title="Archive", username="archive")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    await open_sources(admin)
    await change_channel(admin, "starter")
    await admin.say(ARCHIVE)
    assert "отличный от основного" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 3
        assert await uow.settings.get(CHANNEL) == ""
