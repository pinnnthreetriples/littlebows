from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import BalanceOp
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter


async def test_users_list_shows_everyone_and_counts_buyers(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        for n in range(12):
            await uow.users.touch(5000 + n, None, f"Гость {n}", None)
        user = await uow.users.get(USER_ID)
        assert user is not None
        user.balance_cents = 200
        await uow.commit()
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 2")
    await client.press("🛒 Купить")
    await client.press("✅ Оплатить с баланса")
    await admin.say("/admin")
    assert "👥 Пользователей: 13, из них купили: 1" in admin.text()
    await admin.press("👥 Пользователи")
    assert admin.text().startswith("👥 Пользователи: 13") and "купили: 1" in admin.text()
    assert "1 / 2" in admin.buttons()
    await admin.press("▶️")
    assert "Тест · @tester · 🛒 1 · $0" in admin.buttons()
    await admin.press("Тест · @tester · 🛒 1 · $0")
    assert admin.text().startswith("Пользователь Тест") and "Покупок: 1" in admin.text()
    await admin.press("⬅️ К списку пользователей")
    assert admin.text().startswith("👥 Пользователи: 13")


async def _ops(maker: async_sessionmaker) -> list[tuple[int, int, str, int | None, str | None]]:
    async with maker() as session:
        rows = (await session.scalars(select(BalanceOp).order_by(BalanceOp.id))).all()
        return [(r.delta_cents, r.balance_after_cents, r.kind, r.admin_id, r.note) for r in rows]


async def test_admin_changes_client_balance(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("👥 Пользователи")
    await admin.press("🔎 Найти по ID или @тегу")
    await admin.say("@tester")
    await admin.press("💰 Изменить баланс")
    await admin.say("7.5")
    assert "причину" in admin.text() and "Без комментария" in admin.buttons()
    assert await _ops(sessionmaker) == []  # nothing moves before the reason is given
    await admin.say("компенсация")
    assert "Баланс: $7.50 (≈ 750 ₽)" in admin.text()
    assert await _ops(sessionmaker) == [(750, 750, "admin", ADMIN_ID, "компенсация")]
    await admin.press("💰 Изменить баланс")
    await admin.say("-2")
    await admin.press("Без комментария")
    assert "Баланс: $5.50 (≈ 550 ₽)" in admin.text()
    assert (await _ops(sessionmaker))[-1] == (-200, 550, "admin", ADMIN_ID, None)
    await admin.press("💰 Изменить баланс")
    await admin.say("-10")
    sent = [c.text or "" for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert any("Нельзя списать больше" in t for t in sent)
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.balance_cents == 550
    assert len(await _ops(sessionmaker)) == 2  # the refused debit left no trace
    assert any("Ваш баланс уменьшен на $2" in t for t in _sent_to(client, USER_ID))


def _sent_to(chatter: Chatter, chat_id: int) -> list[str]:
    return [
        c.text or ""
        for c in chatter.session.calls
        if type(c).__name__ == "SendMessage" and c.chat_id == chat_id
    ]
