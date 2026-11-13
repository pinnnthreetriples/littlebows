from datetime import datetime

from aiogram.types import Chat, ChatMemberAdministrator, Message, MessageOriginChannel, User

from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.channel_posts import ChannelVideo
from tests.handlers.test_video_sources import change_channel
from tests.unit.starter_fakes import CHANNEL_ID, setup

CHAT = Chat(id=CHANNEL_ID, type="channel", title="Новички")


def patch_chat(bot, monkeypatch, *, admin: bool = True) -> None:
    async def get_chat(reference):
        return CHAT

    async def get_chat_member(chat_id, user_id):
        user = User(id=user_id, is_bot=True, first_name="Бот")
        return ChatMemberAdministrator.model_construct(status="administrator", user=user)

    monkeypatch.setattr(bot, "get_chat", get_chat)
    if admin:
        monkeypatch.setattr(bot, "get_chat_member", get_chat_member)


async def open_panel(admin):
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🌱 Новичкам")


async def test_overview_shows_channel_name_access_and_scan_numbers(
    admin, bot, monkeypatch, sessionmaker
):
    patch_chat(bot, monkeypatch)
    await setup(sessionmaker, count=5)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.add_links([f"https://t.me/c/5555555555/{n}" for n in (7, 9)])
        await uow.commit()
    await open_panel(admin)
    text = admin.text()
    assert "🎬 Видео › Новичкам" in text
    assert "Канал «Новички» · готово 6 из 8" in text
    assert "Бот не администратор" not in text and "📺 Каналы" not in admin.buttons()
    assert "Выдаём: 5 первых видео" in text
    await admin.press("🎞 Видео канала")
    text = admin.text()
    assert "🎬 Видео › Новичкам › Видео канала" in text
    assert "«Новички» · -1005555555555" in text
    assert "Найдено: 8 · готовы к выдаче: 6" in text
    assert "Без файла: №7, №9" in text
    await admin.press("🔄 Сканировать")
    assert "найдено видео — 8, готовы к выдаче — 6" in admin.text()
    assert "🎬 Видео › Новичкам › Видео канала" in admin.text()
    await admin.press("⬅️ Новичкам")
    assert "Выдаём: 5 первых видео" in admin.text()


async def test_overview_warns_when_bot_is_not_channel_admin(admin, bot, monkeypatch, sessionmaker):
    patch_chat(bot, monkeypatch, admin=False)
    await setup(sessionmaker)
    await open_panel(admin)
    assert "Бот не администратор канала" in admin.text()
    assert "📺 Каналы" in admin.buttons()


async def test_empty_overview_sends_the_admin_to_the_channels_screen(admin):
    await open_panel(admin)
    assert "Канал не подключён" in admin.text()
    assert "Сначала подключите канал новичков" in admin.text()
    assert "📺 Каналы" in admin.buttons()
    assert "✏️ Изменить канал" not in str(admin.buttons())
    await admin.press("📺 Каналы")
    assert "🎬 Видео › Каналы" in admin.text()


async def test_autofill_orders_every_ready_video_by_post_number_and_extends(
    admin, bot, monkeypatch, sessionmaker
):
    patch_chat(bot, monkeypatch)
    await setup(sessionmaker, count=5)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
    await open_panel(admin)
    await admin.press("📋 Порядок")
    await admin.press("🪄 Расставить по номерам постов")
    assert "Порядок по номерам постов: 6 поз." in admin.text()
    assert "1. Пост №1" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.capture(ChannelVideo(CHANNEL_ID, 7, None, "file7", "unique7", "video"))
        await uow.commit()
    await admin.press("⬅️ Назад")
    assert "Не в порядке: 1" in admin.text()
    await admin.press("📋 Порядок")
    await admin.press("➕ Добавить новые в конец")
    assert "всего 7 поз." in admin.text()
    assert "7. Пост №7 · запас" in admin.text()
    async with sessionmaker() as session:
        sequence = await Uow(session).video_starter.sequence()
        assert [int(v.url.rsplit("/", 1)[1]) for v in sequence] == [1, 2, 3, 4, 5, 6, 7]


async def test_clear_order_requires_switched_off_offer(admin, bot, monkeypatch, sessionmaker):
    patch_chat(bot, monkeypatch)
    await setup(sessionmaker)
    await open_panel(admin)
    await admin.press("📋 Порядок")
    await admin.press("🗑 Очистить порядок")
    assert "Сначала выключите подборку" in admin.alerts()[-1]
    await admin.press("⬅️ Назад")
    await admin.press("⏸ Выключить")
    await admin.press("📋 Порядок")
    await admin.press("🗑 Очистить порядок")
    assert "Порядок очищен" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).video_starter.sequence() == []


async def test_count_screen_offers_all_videos_of_the_channel(admin, bot, monkeypatch, sessionmaker):
    patch_chat(bot, monkeypatch)
    await setup(sessionmaker, count=5)
    await open_panel(admin)
    await admin.press("🔢 Количество: 5")
    assert "В канале готово к выдаче: 6" in admin.text()
    await admin.press("Все 6")
    assert "Выдаём: 6 первых видео" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get_int(COUNT) == 6


async def test_channel_is_connected_by_forwarding_a_post(admin, bot, monkeypatch, sessionmaker):
    patch_chat(bot, monkeypatch)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("📺 Каналы")
    await change_channel(admin, "starter")
    origin = MessageOriginChannel(
        date=datetime.now(), chat=CHAT, message_id=12, author_signature=None
    )
    message = Message(
        message_id=1,
        date=datetime.now(),
        chat=Chat(id=admin.user_id, type="private"),
        from_user=admin._user(),
        text="пост",
        forward_origin=origin,
    )
    await admin._feed(message=message)
    assert "✅ Сохранено" in admin.text()
    assert "«Новички» · -1005555555555" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL) == str(CHANNEL_ID)
