from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.main import build_dispatcher
from tests.handlers.harness import ADMIN_ID, Chatter, RecordingSession


async def test_unfinished_step_survives_restart(
    admin: Chatter, bot: Bot, config: Settings, sessionmaker, tmp_path
) -> None:
    await admin.say("/start")
    await admin.press("✏️ Текст")  # the bot now waits for the new text of the screen
    # A new dispatcher over the same steps file is what the bot gets after a restart.
    storage = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    assert isinstance(bot.session, RecordingSession)
    restarted = Chatter(
        build_dispatcher(config, sessionmaker, storage=storage), bot, bot.session, ADMIN_ID
    )
    await restarted.say("Новый текст главного меню")
    await storage.close()
    assert "✅ Сохранить" in restarted.buttons()
    assert "Новый текст главного меню" in restarted.text()
