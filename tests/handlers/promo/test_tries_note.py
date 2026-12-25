"""What the admin is told of a promo code for tries bigger than the tries allow (services/games/tries.py)."""

from tests.handlers.harness import Chatter
from tests.handlers.promo.test_admin import _open


async def test_the_wizard_tells_what_a_big_code_gives_on_the_packs_of_tries(admin: Chatter) -> None:
    """Before «Создать» and on the card: no code sells a try for less than the biggest pack."""
    await _open(admin)
    await admin.press("➕ Создать")
    await admin.say("half")
    for answer in ("50%", "➡️ Дальше", "10", "1 раз", "Без срока"):
        await admin.press(answer)
    told = "Попытки в играх: скидка будет 28%, а не 50%"
    assert "Скидка: 50%" in admin.text() and told in admin.text()
    assert "больше 85% её цены. Пакет на 100 и так продаётся со скидкой 28%" in admin.text()
    await admin.press("✅ Создать")
    assert admin.text().startswith("🏷 Промокод HALF") and told in admin.text()
    await admin.press("✏️ Скидка")
    await admin.press("100%")
    assert "даром только пакеты до 10 попыток" in admin.text() and told not in admin.text()
    await admin.press("✏️ Скидка")
    await admin.press("25%")
    assert "Попытки в играх:" not in admin.text()
    await admin.press("✏️ Скидка")
    await admin.press("50%")
    await admin.press("✏️ На что")
    await admin.press("✅ 🍀 Попытки в играх")
    await admin.press("✅ Готово")
    assert "Скидка: 50%" in admin.text() and "Попытки в играх" not in admin.text()
