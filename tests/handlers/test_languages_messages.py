from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, Chatter


async def _set_balance(maker: async_sessionmaker, user_id: int, cents: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        user = await uow.users.get(user_id)
        assert user is not None
        await uow.users.add_balance(user_id, cents - user.balance_cents, kind="other")
        await uow.commit()


async def _german(client: Chatter) -> None:
    client.auto_lang = "🇩🇪 Deutsch"
    await client.say("/start")


async def test_profile_captions_and_prices_follow_the_language(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _german(client)
    await _set_balance(sessionmaker, client.user_id, 1250)
    await client.press("👤 Profil")
    assert "Guthaben: $12.50" in client.text()
    assert "Name: Тест" in client.text()
    assert "₽" not in client.text()


async def test_a_purchase_without_money_is_explained_in_the_language(client: Chatter) -> None:
    await _german(client)
    await client.press("🛍 Katalog")
    await client.press("Товар 1")
    await client.press("🛒 Kaufen")
    assert "Es fehlen" in client.text() and "laden Sie Ihr Guthaben auf" in client.text()
    await client.press("✅ Mit Guthaben bezahlen")
    assert any("Nicht genug Guthaben" in alert for alert in client.alerts())


async def test_admin_actions_reach_the_buyer_in_the_buyer_language(
    client: Chatter, admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _german(client)
    await admin.say("/admin")
    await admin.press("👥 Пользователи")  # the admin panel itself stays Russian
    await admin.press("🔎 Найти по ID или @тегу")
    await admin.say("@tester")
    await admin.press("💰 Изменить баланс")
    await admin.say("5")
    await admin.press("Без комментария")
    to_buyer = [
        getattr(c, "text", "")
        for c in admin.session.calls
        if getattr(c, "chat_id", None) == client.user_id
    ]
    assert any("Ihr Guthaben wurde um $5 aufgeladen" in (text or "") for text in to_buyer)


async def test_admin_notices_stay_russian_whatever_the_buyer_speaks(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _german(client)
    await _set_balance(sessionmaker, client.user_id, 10_000)
    await client.press("🛍 Katalog")
    await client.press("Товар 1")
    await client.press("🛒 Kaufen")
    await client.press("✅ Mit Guthaben bezahlen")
    to_admin = [
        getattr(c, "text", "")
        for c in client.session.calls
        if getattr(c, "chat_id", None) == ADMIN_ID
    ]
    assert any("🛒 Новая покупка" in (text or "") for text in to_admin)
    await client.press("📜 Bestellverlauf")
    assert "Ihre Bestellungen" in client.text()


async def test_balance_history_speaks_the_language(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _german(client)
    await _set_balance(sessionmaker, client.user_id, 700)
    await client.press("👤 Profil")
    await client.press("🧾 Guthabenverlauf")
    assert "Sonstiges" in client.text()


async def test_a_caption_is_restyled_for_one_language_only(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    admin.auto_lang = "🇬🇧 English"
    await admin.say("/start")
    await admin.press("👤 Profile")
    await admin.press("🏷 «Баланс:»")
    await admin.say("Wallet:")
    assert "Wallet:" in admin.text()
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get("label_profile_balance") == "Баланс:"
        assert await settings.get("label_profile_balance@en") == "Wallet:"
