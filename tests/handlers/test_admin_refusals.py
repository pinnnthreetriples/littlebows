"""Admin presses and answers that cannot be done get a plain answer, not a Python error."""

from aiogram.methods import SendMessage

from shop_bot.keyboards.callbacks import EditCb
from tests.handlers.harness import Chatter


async def test_a_button_of_a_deleted_screen_says_it_is_gone(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press_data(EditCb(action="hub", screen_id=999_999).pack())
    assert admin.alerts()[-1] == "Экран не найден."


async def test_a_word_for_the_quantity_buttons_gets_a_plain_hint(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("💲 Цены")
    await admin.press("🔢 Кнопки")
    await admin.say("много")
    hints = [c.text or "" for c in admin.session.calls if isinstance(c, SendMessage)]
    assert hints[-1].startswith("Суммы должны быть положительными числами через запятую.")
    assert "invalid literal" not in hints[-1]
