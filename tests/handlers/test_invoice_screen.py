from tests.handlers.harness import Chatter


async def test_invoice_screen_is_editable_with_its_system_buttons(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Счёт на оплату")  # seeded, so a fresh install can edit it too
    assert admin.text().startswith("Экран «Счёт на оплату»")
    await admin.press("🔘 Кнопки экрана")
    assert "⚙️ Проверить оплату" in admin.buttons()
    await admin.press("⚙️ Проверить оплату")
    await admin.press("⬅️ К кнопкам экрана")
    assert admin.text().startswith("Кнопки экрана «Счёт на оплату»")
