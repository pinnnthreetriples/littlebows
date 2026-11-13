from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import GetChat
from aiogram.types import Chat

from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL, ENABLED
from shop_bot.services.channel_posts import CHANNEL_KEY
from tests.unit.starter_channel_fakes import MAIN, START, channels


async def open_sources(admin):
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("📺 Каналы")


async def change_channel(admin, role):
    """Opens the main or beginners' channel screen and starts the plain «set this channel»."""
    await admin.press("✏️ Основной" if role == "main" else "✏️ Новичков")
    labels = ("➕ Сменить, прежние оставить", "➕ Подключить канал", "🔁 Сменить канал")
    await admin.press(next(label for label in labels if label in admin.buttons()))


async def test_settings_expose_both_replaceable_channels_and_explicit_role_swap(
    admin, bot, monkeypatch, sessionmaker
):
    await channels(sessionmaker)

    async def get_chat(reference):
        return Chat(id=int(reference), type="channel", title="Channel")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    await open_sources(admin)
    assert MAIN in admin.text() and START in admin.text()
    await admin.press("🔁 Поменять местами")
    assert "Основной станет: " + START in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL_KEY) == MAIN
    await admin.press("✅ Поменять местами")
    assert "✅ Каналы поменялись местами" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.settings.get(CHANNEL_KEY) == START
        assert await uow.settings.get(CHANNEL) == MAIN
        assert not await uow.settings.get_bool(ENABLED)
    await change_channel(admin, "main")
    await admin.say("-1007777777777")
    assert "«Channel» · -1007777777777" in admin.text()
    await change_channel(admin, "starter")
    await admin.say("-1008888888888")
    assert "«Channel» · -1008888888888" in admin.text()


async def test_missing_source_and_identical_channel_are_refused(admin, bot, monkeypatch):
    async def get_chat(reference):
        return Chat(id=int(reference), type="channel", title="Channel")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    await open_sources(admin)
    await admin.press("🔁 Поменять местами")
    assert "подключите оба канала" in admin.alerts()[-1]
    await change_channel(admin, "main")
    await admin.say(MAIN)
    await change_channel(admin, "starter")
    await admin.say(MAIN)
    assert "отличный от основного" in admin.text()


async def test_stale_swap_button_does_not_override_newer_settings(admin, sessionmaker):
    await channels(sessionmaker)
    await open_sources(admin)
    await admin.press("🔁 Поменять местами")
    callback = admin.callback_for("✅ Поменять местами")
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.video_channels.configure(CHANNEL_KEY, "-1009999999999")
        await uow.commit()
    await admin.press_data(callback)
    assert "Каналы изменились" in admin.alerts()[-1]
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL_KEY) == "-1009999999999"


async def test_failed_access_check_cannot_partially_swap_roles(
    admin, bot, monkeypatch, sessionmaker
):
    await channels(sessionmaker)

    async def get_chat(reference):
        if str(reference) == START:
            raise TelegramBadRequest(GetChat(chat_id=reference), "chat not found")
        return Chat(id=int(reference), type="channel", title="Channel")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    await open_sources(admin)
    await admin.press("🔁 Поменять местами")
    await admin.press("✅ Поменять местами")
    assert "Не удалось открыть канал" in admin.alerts()[-1]
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.settings.get(CHANNEL_KEY) == MAIN
        assert await uow.settings.get(CHANNEL) == START
        assert await uow.settings.get_bool(ENABLED)
