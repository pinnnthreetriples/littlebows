from tests.handlers.harness import Chatter


def _sent(chatter: Chatter) -> list[str]:
    return [c.text or "" for c in chatter.session.calls if type(c).__name__ == "SendMessage"]


async def test_promo_discount_must_be_positive(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎟 Промокоды")
    await admin.press("➕ Добавить")
    await admin.press("✏️ Размер скидки")
    await admin.say("-10")
    assert "больше нуля" in _sent(admin)[-1]
    await admin.say("0")
    assert "больше нуля" in _sent(admin)[-1]
    await admin.say("150")
    assert "не больше 100" in _sent(admin)[-1]
    await admin.say("30")
    assert "Размер скидки: 30" in admin.text()


async def test_promo_code_is_at_most_32_chars_and_works_at_full_length(
    admin: Chatter, client: Chatter
) -> None:
    await admin.say("/admin")
    await admin.press("🎟 Промокоды")
    await admin.press("➕ Добавить")
    await admin.press("✏️ Код")
    await admin.say("SUMMER-SALE-FOR-OUR-BEST-CUSTOMERS-2026")
    assert "не длиннее 32 символов" in _sent(admin)[-1]
    code = "SUMMER-SALE-FOR-OUR-BEST-CUSTOME"
    await admin.say(code)
    assert f"Код: {code}" in admin.text()
    await admin.press("✅ Включить")
    for typed, reply in ((code + "-2026"), "Такого промокода нет"), (code, "активирован"):
        await client.say("/start")
        await client.press("👤 Профиль")
        await client.press("🎟 Активация промокода")
        await client.say(typed)
        assert any(reply in t for t in _sent(client)[-2:]), _sent(client)[-2:]
