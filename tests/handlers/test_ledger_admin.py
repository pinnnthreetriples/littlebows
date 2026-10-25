from datetime import datetime

from shop_bot.keyboards.callbacks import AdmCb
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter
from tests.handlers.ledger_helpers import last_sent, many, op, open_client_card, seed_ops, stored

MOMENT = datetime(2026, 10, 25, 15, 52)  # UTC; the bot's timezone is Moscow, +3


async def _open_ledger(admin: Chatter) -> None:
    await open_client_card(admin)
    await admin.press("📜 Движения баланса")


async def test_ledger_lists_movements_newest_first_and_reconciles(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await admin.say("/start")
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
                note="компенсация",
            ),
        ],
    )
    await _open_ledger(admin)
    lines = admin.text().splitlines()
    assert lines[0] == "📜 Баланс @tester — $3"
    assert lines[2:5] == [
        "25.10 19:10  +$1  Админ @tester: «компенсация»  → $3",
        "25.10 19:03  −$3  Покупка · заказ №7  → $2",
        "25.10 18:52  +$5  Пополнение · CryptoBot №12  → $5",
    ]
    assert lines[-1] == "✅ Сверка: журнал сходится с балансом"
    assert admin.buttons() == ["⬅️ К пользователю"]  # one page: no pager


async def test_ledger_flags_a_mismatch(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await seed_ops(sessionmaker, [op(500, 500, "topup", MOMENT, topup_id=12)], balance=650)
    await _open_ledger(admin)
    assert admin.text().splitlines()[-1] == "⚠️ Расхождение +$1.50: баланс $6.50, журнал $5"


async def test_unknown_admin_is_shown_by_id(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await seed_ops(sessionmaker, [op(100, 100, "admin", MOMENT, admin_id=ADMIN_ID)])
    await _open_ledger(admin)
    assert f"Админ id {ADMIN_ID}  → $1" in admin.text()


async def test_empty_ledger_has_a_text(admin: Chatter, client: Chatter) -> None:
    await client.say("/start")
    await _open_ledger(admin)
    assert "Движений по балансу пока нет." in admin.text()
    assert "✅ Сверка" in admin.text()
    await admin.press("⬅️ К пользователю")
    assert "Пользователь Тест" in admin.text()


async def test_ledger_pages_wrap_around(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await seed_ops(sessionmaker, many(20))  # 8 per page: 3 pages
    await _open_ledger(admin)
    assert "1 / 3" in admin.buttons() and "n20" in admin.text() and "n12" not in admin.text()
    await admin.press("▶️")
    assert "2 / 3" in admin.buttons() and "n12" in admin.text() and "n4" not in admin.text()
    await admin.press("▶️")
    assert "3 / 3" in admin.buttons() and "n1" in admin.text() and "n20" not in admin.text()
    await admin.press("▶️")  # wraps to the first page
    assert "1 / 3" in admin.buttons()
    await admin.press("◀️")  # and back to the last
    assert "3 / 3" in admin.buttons()
    assert "✅ Сверка" in admin.text()


async def test_admin_change_with_a_comment(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await admin.say("/start")
    await open_client_card(admin)
    await admin.press("💰 Изменить баланс")
    await admin.say("7.5")
    assert "Укажите причину" in admin.text() and "Без комментария" in admin.buttons()
    await admin.say("компенсация")
    assert "Баланс: $7.50" in admin.text()
    ops = await stored(sessionmaker)
    assert [(o.kind, o.delta_cents, o.balance_after_cents, o.admin_id, o.note) for o in ops] == [
        ("admin", 750, 750, ADMIN_ID, "компенсация")
    ]
    sent = [c.text or "" for c in client.session.calls if type(c).__name__ == "SendMessage"]
    assert any("Ваш баланс пополнен на $7.50" in t for t in sent)
    await admin.press("📜 Движения баланса")
    assert "+$7.50  Админ @tester: «компенсация»  → $7.50" in admin.text()


async def test_admin_change_without_a_comment(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await open_client_card(admin)
    await admin.press("💰 Изменить баланс")
    await admin.say("10")
    await admin.press("Без комментария")
    assert "Баланс: $10" in admin.text()
    await admin.press("💰 Изменить баланс")
    await admin.say("-2.5")
    await admin.press("Без комментария")
    ops = await stored(sessionmaker)
    assert [(o.delta_cents, o.balance_after_cents, o.admin_id, o.note) for o in ops] == [
        (1000, 1000, ADMIN_ID, None),
        (-250, 750, ADMIN_ID, None),
    ]
    await admin.press("📜 Движения баланса")
    assert f"−$2.50  Админ id {ADMIN_ID}  → $7.50" in admin.text()


async def test_admin_change_can_be_cancelled_or_refused(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await open_client_card(admin)
    await admin.press("💰 Изменить баланс")
    await admin.say("0")
    assert "не может быть нулевой" in last_sent(admin)
    await admin.say("5")
    cancel = admin.callback_for("Отмена")  # the error reply has no buttons: keep the panel's
    await admin.say("х" * 201)  # too long: still waiting for a reason
    assert "от 1 до 200" in last_sent(admin)
    await admin.press_data(cancel)
    assert "Пользователь Тест" in admin.text()
    await admin.say("просто текст")  # the step is over: nothing is waiting for a reason
    assert await stored(sessionmaker) == []


async def test_stale_skip_button_cannot_overdraw(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await open_client_card(admin)
    await admin.press("💰 Изменить баланс")
    await admin.say("-5")
    assert "Нельзя списать больше" in last_sent(admin)
    stale = AdmCb(section="clients", action="nonote", item_id=USER_ID, value="-500").pack()
    await admin.press_data(stale)
    assert "Нельзя списать больше" in admin.alerts()[-1]
    assert await stored(sessionmaker) == []
