from io import BytesIO

from aiogram.types import Chat
from pydantic import SecretStr

from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.channel_posts import ChannelVideo
from tests.handlers.test_video_sources import change_channel
from tests.unit.starter_fakes import STARTER, buy, setup


async def open_panel(admin):
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🌱 Новичкам")


async def test_owner_sets_channel_import_order_count_and_activation(
    admin, bot, monkeypatch, sessionmaker
):
    async def get_chat(reference):
        return Chat(id=-1005555555555, type="channel", title="Starter")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    await open_panel(admin)
    assert "⏸ выключено" in admin.text()
    await admin.press("▶️ Включить")
    assert "Сначала подключите канал новичков" in admin.alerts()[-1]
    await admin.press("📺 Каналы")
    await change_channel(admin, "starter")
    await admin.say("-1005555555555")
    assert "✅ Сохранено" in admin.text()
    await admin.press("⬅️ Видео")
    await admin.press("🌱 Новичкам")
    await admin.press("🎞 Видео канала")
    await admin.press("➕ Добавить видео")
    await admin.say("https://t.me/c/5555555555/ 1-6")
    assert "Добавлено: 6" in admin.text()
    await admin.press("✅ Готово")
    assert "🎬 Видео › Новичкам › Видео канала" in admin.text()
    await admin.press("⬅️ Новичкам")
    await admin.press("📋 Порядок")
    await admin.press("↕️ Ввести вручную")
    await admin.say("3, 1, 5, 2, 6, 4")
    assert "Порядок: 6 поз. · начало: №3, №1, №5, №2, №6" in admin.text()
    await admin.press("▶️ Включить")
    assert "Нужно получить сами видео" in admin.alerts()[-1]
    async with sessionmaker() as session:
        uow = Uow(session)
        for n in range(1, 7):
            await uow.videos.capture(
                ChannelVideo(-1005555555555, n, None, f"file{n}", f"unique{n}", "video")
            )
        await uow.commit()
    await admin.press("▶️ Включить")
    assert "· ✅ включено" in admin.text()
    await admin.press("🔢 Количество: 5")
    await admin.press("Все 6")
    assert "Выдаём: 6 первых видео" in admin.text()
    await admin.press("🔢 Количество: 6")
    await admin.press("2")
    assert "Выдаём: 2 первых видео" in admin.text()
    await admin.press("🔢 Количество: 2")
    await admin.press("✏️ Своё число")
    for invalid in ("0", "-1", "1001", "2.5", "много"):
        await admin.say(invalid)
        assert "Нужно целое число" in admin.text()
    await admin.say("5")
    assert "Выдаём: 5 первых видео" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 0
        assert await uow.settings.get_bool(ENABLED)
        assert await uow.settings.get_int(COUNT) == 5
        assert [v.url for v in await uow.video_starter.sequence()] == STARTER


async def test_bad_imports_and_duplicate_or_incomplete_order_are_refused(admin, sessionmaker):
    await setup(sessionmaker)
    await open_panel(admin)
    await admin.press("📋 Порядок")
    await admin.press("↕️ Ввести вручную")
    for invalid, reason in (
        ("3,3,5,2,6", "нельзя указать дважды"),
        ("999", "Сначала добавьте"),
        ("3,1", "не менее 5"),
        ("https://t.me/c/1111111111/3", "из канала новичков"),
    ):
        await admin.say(invalid)
        assert reason in admin.text()
    await open_panel(admin)
    await admin.press("🎞 Видео канала")
    await admin.press("➕ Добавить видео")
    await admin.say("https://mega.nz/file/bad#key")
    assert "из канала новичков" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert [v.url for v in await uow.video_starter.sequence()] == STARTER
        assert await uow.videos.count() == 8


async def test_inventory_builds_manual_order_and_rejects_insufficient_activation(
    admin, sessionmaker
):
    await setup(sessionmaker)
    await open_panel(admin)
    await admin.press("⏸ Выключить")
    await admin.press("📋 Порядок")
    await admin.press("🗑 Очистить порядок")
    await admin.press("📋 Выбрать по одному")
    await admin.press("➕ Пост №5")
    await admin.press("➕ Пост №1")
    await admin.press("✓ 1. Пост №5")
    await admin.press("⬅️ К порядку")
    await admin.press("⬅️ Назад")
    await admin.press("▶️ Включить")
    assert "не менее 5" in admin.alerts()[-1]
    await admin.press("🔢 Количество: 5")
    await admin.press("2")
    await admin.press("▶️ Включить")
    assert "· ✅ включено" in admin.text()
    async with sessionmaker() as session:
        sequence = await Uow(session).video_starter.sequence()
        assert [v.url for v in sequence] == [STARTER[2], STARTER[1]]


async def test_channel_change_preserves_started_plan_and_rejects_main_channel(
    admin, fixed_starter_draw, bot, monkeypatch, sessionmaker
):
    await setup(sessionmaker)
    await buy(sessionmaker)

    async def get_chat(reference):
        return Chat(id=int(reference), type="channel", title="Channel")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("video_channel_id", "-1001111111111")
        await uow.commit()
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("📺 Каналы")
    await change_channel(admin, "starter")
    await admin.say("-1001111111111")
    assert "отличный от основного" in admin.text()
    await admin.say("-1007777777777")
    assert "✅ Сохранено" in admin.text()
    await admin.press("⬅️ Видео")
    await admin.press("🌱 Новичкам")
    assert "⏸ выключено" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.settings.get(CHANNEL) == "-1007777777777"
        assert await uow.video_starter.sequence() == []
    assert await buy(sessionmaker) == STARTER[1:2]


async def test_buyer_payment_works_with_only_starter_stock_without_disclosing_settings(
    client, sessionmaker, config
):
    config.cryptobot_token = SecretStr("fake-token")
    config.cryptobot_api_base = "https://pay.example/api"
    await setup(sessionmaker, ordinary=0)
    await client.say("/start")
    await client.open_videos()
    await client.press("5 видео")
    assert "Видео: 5" in client.text(), client.alerts()
    assert all(
        word not in client.text().lower() for word in ("подборк", "канал", "нович", "первых")
    )


async def test_regular_user_cannot_open_the_editor(client):
    await client.say("/start")
    await client.press_data("a:video_starter:list:0:1:")
    assert "Второй канал" not in client.text()


async def test_sequence_can_be_loaded_from_utf8_text_file(admin, bot, monkeypatch, sessionmaker):
    await setup(sessionmaker)

    async def download(*args, **kwargs):
        return BytesIO("4, 6, 2, 5, 1, 3".encode("utf-8-sig"))

    monkeypatch.setattr(bot, "download", download)
    await open_panel(admin)
    await admin.press("📋 Порядок")
    await admin.press("↕️ Ввести вручную")
    await admin.send_document("sequence.txt")
    assert "начало: №4, №6, №2, №5, №1" in admin.text()
    async with sessionmaker() as session:
        sequence = await Uow(session).video_starter.sequence()
        assert [int(v.url.rsplit("/", 1)[1]) for v in sequence] == [4, 6, 2, 5, 1, 3]
