from sqlalchemy import select

from shop_bot.db.models.catalog import Product
from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter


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


async def _set_price(sessionmaker, name: str, cents: int | None = None) -> int:
    async with sessionmaker() as session:
        product = await session.scalar(select(Product).where(Product.name == name))
        assert product is not None
        if cents is not None:
            product.price_cents = cents
        user = await Uow(session).users.get(USER_ID)
        if user is not None and cents is None:
            user.balance_cents = 10_000
        await session.commit()
        return product.price_cents


async def _balance(sessionmaker) -> int:
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None
        return user.balance_cents


async def test_changed_price_is_shown_before_charging(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    old = await _set_price(sessionmaker, "Товар 5")
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 5")
    await client.press("🛒 Купить")
    await _set_price(sessionmaker, "Товар 5", old + 300)
    await client.press("✅ Оплатить с баланса")
    assert await _balance(sessionmaker) == 10_000
    assert "Цена изменилась, проверьте сумму" in client.text()
    assert f"К оплате: ${(old + 300) // 100}" in client.text()
    await client.press("✅ Оплатить с баланса")
    assert await _balance(sessionmaker) == 10_000 - old - 300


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
