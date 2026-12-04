from datetime import datetime

from aiogram.types import Chat, Message, MessageOriginChannel, Video

from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL
from tests.unit.premium_fakes import MAIN, PREMIUM, START, post, three_channels, url

OTHER = "-1007777777777"


def patch_chat(bot, monkeypatch) -> None:
    async def get_chat(reference):
        return Chat(id=int(reference), type="channel", title="Премиум")

    monkeypatch.setattr(bot, "get_chat", get_chat)


async def open_sources(admin) -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("📺 Каналы")


async def open_premium(admin) -> None:
    await open_sources(admin)
    await admin.press("💎 Премиум-канал")


async def test_channels_overview_has_a_third_block_and_the_premium_screen(
    admin, bot, monkeypatch, sessionmaker
):
    patch_chat(bot, monkeypatch)
    await three_channels(sessionmaker)
    await open_sources(admin)
    assert "3️⃣ Премиум · ограниченные выпуски" in admin.text()
    assert PREMIUM in admin.text()
    await admin.press("💎 Премиум-канал")
    text = admin.text()
    assert "🎬 Видео › Каналы › Премиум" in text and PREMIUM in text
    assert "🎞 Видео канала: 1 · готовы к выдаче: 1" in text
    assert "🔁 Сменить канал" in admin.buttons() and "⬅️ Каналы" in admin.buttons()
    await admin.press("⬅️ Каналы")
    assert "3️⃣ Премиум" in admin.text()


async def test_premium_channel_is_connected_changed_and_disconnected(
    admin, bot, monkeypatch, sessionmaker
):
    patch_chat(bot, monkeypatch)
    await open_premium(admin)
    assert "не подключён" in admin.text()
    await admin.press("➕ Подключить канал")
    assert "Выпуски и купленные видео не меняются" in admin.text()
    await admin.say(PREMIUM)
    assert "✅ Сохранено" in admin.text() and PREMIUM in admin.text()
    await admin.press("🔁 Сменить канал")
    await admin.say("0")
    assert "✅ Сохранено" in admin.text() and "не подключён" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(PREMIUM_CHANNEL) == ""


async def test_a_channel_equal_to_another_role_is_refused(admin, bot, monkeypatch, sessionmaker):
    patch_chat(bot, monkeypatch)
    await three_channels(sessionmaker)
    await open_premium(admin)
    await admin.press("🔁 Сменить канал")
    await admin.say(START)
    assert "отличный от основного" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(PREMIUM_CHANNEL) == PREMIUM


async def test_ordinary_videos_of_the_channel_need_a_confirmation(
    admin, bot, monkeypatch, sessionmaker
):
    patch_chat(bot, monkeypatch)
    async with sessionmaker() as session:
        uow = Uow(session)
        for number in (1, 2, 3):
            await uow.videos.capture(post(OTHER, number))
        await uow.commit()
    await open_premium(admin)
    await admin.press("➕ Подключить канал")
    await admin.say(OTHER)
    assert "Подключить премиум-канал" in admin.text()
    assert "3 видео этого канала" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(PREMIUM_CHANNEL) == ""
    await admin.press("Отмена")
    async with sessionmaker() as session:
        assert await Uow(session).videos.count() == 3
    await admin.press("➕ Подключить канал")
    await admin.say(OTHER)
    await admin.press("✅ Подтвердить")
    assert "✅ Сохранено" in admin.text() and "Видео канала: 3" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 0
        assert await uow.videos.premium_count() == 3


async def test_a_channel_holding_premium_videos_cannot_be_the_main_one(
    admin, bot, monkeypatch, sessionmaker
):
    patch_chat(bot, monkeypatch)
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.video_channels.configure("video_premium_channel", "")
        await uow.commit()
    await open_sources(admin)
    await admin.press("✏️ Основной")
    await admin.press("➕ Сменить, прежние оставить")
    await admin.say(PREMIUM)
    assert "премиум-видео" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL_KEY) == MAIN
        assert await Uow(session).settings.get(CHANNEL) == START


async def test_video_cards_count_premium_apart(admin, bot, monkeypatch, sessionmaker):
    patch_chat(bot, monkeypatch)
    await three_channels(sessionmaker)
    await admin.say("/admin")
    assert "💎 Премиум-видео: 1" in admin.text()
    await admin.press("🎬 Видео")
    assert "📦 Архив: 1" in admin.text()
    assert "премиум подключён" in admin.text() and "💎 Премиум-видео: 1" in admin.text()


async def test_premium_videos_cannot_be_deleted_from_the_ordinary_archive(
    admin, bot, monkeypatch, sessionmaker
):
    patch_chat(bot, monkeypatch)
    await three_channels(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("📦 Архив")
    await admin.press("➖ Удалить")
    await admin.say(f"{url(MAIN, 1)}\n{url(PREMIUM, 1)}")
    assert "премиум" in admin.text() and "раздел" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 1 and await uow.videos.premium_count() == 1


async def test_a_forwarded_premium_post_of_a_known_file_warns_about_the_promotion(
    admin, bot, monkeypatch, sessionmaker
):
    patch_chat(bot, monkeypatch)
    await three_channels(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("📦 Архив")
    await admin.press("➕ Добавить")
    video = Video(file_id="f", file_unique_id=f"unique-{MAIN}-1", width=1, height=1, duration=1)
    origin = MessageOriginChannel(
        date=datetime.now(),
        chat=Chat(id=int(PREMIUM), type="channel", title="Премиум"),
        message_id=33,
    )
    message = Message(
        message_id=1,
        date=datetime.now(),
        chat=Chat(id=admin.user_id, type="private"),
        from_user=admin._user(),
        video=video,
        forward_origin=origin,
    )
    await admin._feed(message=message)
    assert "стал премиум и ушёл из обычной продажи" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 0
        assert await uow.videos.premium_count() == 2


async def test_replacing_the_main_channel_checks_the_premium_channel_at_once(
    admin, bot, monkeypatch, sessionmaker
):
    patch_chat(bot, monkeypatch)
    await three_channels(sessionmaker)
    await open_sources(admin)
    await admin.press("✏️ Основной")
    await admin.press("🔁 Заменить канал")
    await admin.say(PREMIUM)
    assert "отличный от премиум-канала" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL_KEY) == MAIN
