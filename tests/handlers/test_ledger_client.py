from datetime import datetime

from shop_bot.db.models.shop import BalanceOp
from tests.handlers.harness import ADMIN_ID, Chatter
from tests.handlers.ledger_helpers import many, op, seed_ops

MOMENT = datetime(2026, 10, 25, 15, 52)  # UTC; shown in Moscow time, +3


async def _open_history(client: Chatter) -> None:
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("🧾 История баланса")


async def test_profile_has_the_history_button_under_orders(client: Chatter) -> None:
    await client.say("/start")
    await client.press("👤 Профиль")
    buttons = client.buttons()
    assert buttons.index("🧾 История баланса") == buttons.index("📜 История заказов") + 1


async def test_client_history_hides_the_admin(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await seed_ops(
        sessionmaker,
        [
            op(500, 500, "topup", MOMENT, topup_id=12),
            op(-300, 200, "purchase", datetime(2026, 10, 25, 16, 3), order_id=7),
            op(
                100,
                300,
                "admin",
                datetime(2026, 10, 25, 16, 10),
                admin_id=ADMIN_ID,
                note="секретная причина",
            ),
        ],
    )
    await client.press("👤 Профиль")
    await client.press("🧾 История баланса")
    lines = client.text().splitlines()
    assert lines[-3:] == [
        "25.10 19:10  +$1  Корректировка  → $3",
        "25.10 19:03  −$3  Покупка · заказ №7  → $2",
        "25.10 18:52  +$5  Пополнение · CryptoBot №12  → $5",
    ]
    for hidden in ("секретная", "Админ", "@tester", str(ADMIN_ID)):
        assert hidden not in client.text()
    assert "Сверка" not in client.text()


async def test_client_history_is_empty_at_first(client: Chatter) -> None:
    await _open_history(client)
    assert "Движений по балансу пока нет." in client.text()
    await client.press("⬅️ Назад")
    assert "Баланс:" in client.text()


async def test_client_history_pages_wrap_around(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await seed_ops(sessionmaker, many(11))  # 8 per page: 2 pages
    await client.press("👤 Профиль")
    await client.press("🧾 История баланса")
    assert "1 / 2" in client.buttons() and "n11" in client.text() and "n3" not in client.text()
    await client.press("▶️")
    assert "2 / 2" in client.buttons() and "n3" in client.text() and "n11" not in client.text()
    await client.press("▶️")
    assert "1 / 2" in client.buttons()
    await client.press("◀️")
    assert "2 / 2" in client.buttons()


async def test_history_shows_only_own_movements(
    client: Chatter, admin: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await admin.say("/start")
    await seed_ops(sessionmaker, [op(100, 100, "other", MOMENT, note="моё")])
    async with sessionmaker() as session:
        session.add(
            BalanceOp(
                user_id=ADMIN_ID,
                delta_cents=900,
                balance_after_cents=900,
                kind="other",
                note="чужое",
            )
        )
        await session.commit()
    await client.press("👤 Профиль")
    await client.press("🧾 История баланса")
    assert "моё" in client.text() and "чужое" not in client.text()


async def test_history_button_is_editable_by_the_admin(admin: Chatter) -> None:
    await admin.say("/start")
    await admin.press("👤 Профиль")
    await admin.press("🧾 История баланса")
    assert "Ваши движения по балансу" in admin.text() and "✏️ Текст" in admin.buttons()
