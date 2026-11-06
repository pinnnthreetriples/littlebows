import asyncio

from shop_bot.db.models.shop import Order, User
from tests.handlers.harness import USER_ID, Chatter


async def test_broadcast_reaches_audience(admin: Chatter, client: Chatter) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.say("Скидка 20% до воскресенья")
    await admin.press("🔗 Кнопки-ссылки")
    await admin.say("Подробнее | https://example.com")
    await admin.press("🚀 Отправить всем (1)")
    await admin.press("Да, отправить")
    reports: list[str] = []
    for _ in range(20):
        await asyncio.sleep(0.05)
        reports = [
            c.text or ""
            for c in admin.session.calls
            if type(c).__name__ in {"SendMessage", "EditMessageText"}
        ]
        if any("Рассылка завершена" in t for t in reports):
            break
    copies = [
        c
        for c in admin.session.calls
        if type(c).__name__ == "CopyMessage" and c.chat_id == client.user_id
    ]
    assert len(copies) == 1
    assert copies[0].reply_markup is not None
    assert any("Доставлено: 1" in t for t in reports)


async def test_stats_show_sources(admin: Chatter, client: Chatter) -> None:
    await client.say("/start vk_october")
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    text = admin.text()
    assert "Всего покупателей: 1" in text
    assert "vk_october — 1" in text
    assert "?start=" in text


async def test_the_orders_list_shows_the_real_count_newest_first(
    admin: Chatter, sessionmaker
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=USER_ID, first_name="Тест"))
        session.add_all(
            Order(
                user_id=USER_ID,
                product_name=f"Item {n}",
                price_cents=100,
                total_cents=100,
                status="delivered",
            )
            for n in range(1, 32)
        )
        await session.commit()
    await admin.say("/admin")
    await admin.press("🧾 Заказы")
    assert "Последние заказы: 31" in admin.text()
    orders = [b for b in admin.buttons() if "Item" in b]
    assert orders[0].startswith("✅ №31 ·") and len(orders) == 10
    assert "1 / 4" in admin.buttons()
    for _ in range(3):
        await admin.press("▶️")
    assert [b for b in admin.buttons() if "Item" in b] == ["✅ №1 · Item 1 · $1"]
    await admin.press("✅ №1")
    assert "Оплачено: $1" in admin.text() and "💬 Написать покупателю" in admin.buttons()
    assert not {"✅ Выполнен", "↩️ Отменить и вернуть деньги"} & set(admin.buttons())


def _typed_deletes(admin: Chatter) -> int:
    return sum(
        type(c).__name__ == "DeleteMessage" and c.message_id == 1 for c in admin.session.calls
    )


async def test_broadcast_draft_is_kept_until_sent(admin: Chatter, client: Chatter) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    before = _typed_deletes(admin)
    await admin.say("Скидка 20% до воскресенья")
    assert _typed_deletes(admin) == before
    assert not [c for c in admin.session.calls if type(c).__name__ == "CopyMessage"]
    await admin.press("🚀 Отправить всем (1)")
    await admin.press("Да, отправить")
    for _ in range(20):
        await asyncio.sleep(0.05)
        if _typed_deletes(admin) > before:
            break
    assert _typed_deletes(admin) == before + 1
    assert "Доставлено: 1" in admin.text() or "Рассылка" in admin.text()


async def test_broadcast_draft_is_removed_on_cancel(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.say("Черновик")
    before = _typed_deletes(admin)
    await admin.press("Отмена")
    assert _typed_deletes(admin) == before + 1
    assert "🎮 Игры" in admin.buttons()
