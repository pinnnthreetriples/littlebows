from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.main import build_dispatcher
from tests.handlers.harness import ADMIN_ID, Chatter, RecordingSession


async def test_unfinished_step_survives_restart(
    admin: Chatter, bot: Bot, config: Settings, sessionmaker, tmp_path
) -> None:
    await admin.say("/start")
    await admin.press("🛍 Каталог товаров")
    await admin.press("➕ Добавить товар")
    await admin.say("Тест")
    await admin.say("9")
    await admin.press("Пропустить")
    await admin.press("Без фото")
    assert "шаг 5 из 5" in admin.text()
    # A new dispatcher over the same steps file is what the bot gets after a restart.
    storage = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    assert isinstance(bot.session, RecordingSession)
    restarted = Chatter(
        build_dispatcher(config, sessionmaker, storage=storage), bot, bot.session, ADMIN_ID
    )
    await restarted.say("AAAA-1111\nBBBB-2222")
    await storage.close()
    assert restarted.text().startswith("✅ Товар добавлен")
    assert "осталось 2 шт." in restarted.text()
