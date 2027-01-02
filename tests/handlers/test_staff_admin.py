"""Handler tests for main-admin «🤝 Сотрудники» panel and employee /staff self-view cabinet."""

from datetime import datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.staff_view import stf
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.staff.accounting import record_sale
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter

STAFF_TG = 888_001
BUYER_TG = 888_002


async def test_main_admin_full_staff_workflow_and_permissions(
    admin: Chatter, client: Chatter, config: Settings, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    assert "🤝 Сотрудники" in admin.buttons()
    await admin.press("🤝 Сотрудники")
    assert "Сотрудников пока нет" in admin.text()
    await admin.press("➕ Добавить сотрудника")
    await admin.say("Максим | 50 | 20")
    assert "Максим" in admin.text() and "магазин 50%" in admin.text() and "игры 20%" in admin.text()
    # Create link and inspect its URLs.
    await admin.press("🔗 Ссылки (0)")
    await admin.press("➕ Новая ссылка")
    await admin.say("max_tg | Канал TG")
    assert "max_tg" in admin.text()
    await admin.press("🟢 max_tg · Канал TG")
    assert "?start=max_tg" in admin.text() and "?startapp=max_tg" in admin.text()
    await admin.press("⏸ Выключить")
    assert "выключена" in admin.text()
    await admin.press("▶️ Включить")
    assert "активна" in admin.text()
    # Configure employee settings.
    await admin.press("⬅️ К ссылкам")
    await admin.press("⬅️ К сотруднику")
    await admin.press("⚙️ Настройки")
    await admin.press("⏳ Холд Stars")
    await admin.say("0")
    assert "Холд Stars: 0 дн." in admin.text()
    await admin.press("⏳ Холд Crypto")
    await admin.say("0")
    await admin.press("📅 Окно дней")
    await admin.say("30")
    assert "30 дн." in admin.text()
    await admin.press("% Магазин")
    await admin.say("60")
    await admin.press("% Игры")
    await admin.say("25")
    await admin.press("👤 Telegram ID")
    await admin.say(str(STAFF_TG))
    assert f"Telegram ID: {STAFF_TG}" in admin.text()
    await admin.press(f"✅ Привязать ID {STAFF_TG}")
    assert str(STAFF_TG) in admin.text()
    await admin.press("Вычет выводов игр: ВКЛ")
    assert "Вычет выводов игр: ВЫКЛ" in admin.buttons()
    # Global FX rates edit.
    await admin.press("⬅️ К карточке")
    await admin.press("⬅️ К списку")
    await admin.press("⚙️ Курсы и комиссии")
    await admin.press("✏️ Изменить курсы")
    await admin.say("14000 16000 250")
    assert "14000" in admin.text() and "2.50%" in admin.text()
    # Non-main junior admin does not see «🤝 Сотрудники» and is refused from staff section.
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        await admins.add(uow, config, ADMIN_ID, USER_ID)
        await uow.commit()
    await client.say("/admin")
    assert "🤝 Сотрудники" not in client.buttons()
    await client.press_data(stf("list"))
    assert any("только главный админ" in a for a in client.alerts())


async def test_attribution_payout_review_csv_and_staff_cabinet(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    # Create employee linked to USER_ID (so `client` acts as the employee for /staff!).
    async with sessionmaker() as session:
        uow = Uow(session)
        staff = await uow.staff.create(
            "Елена", rate_shop_bps=5000, rate_games_bps=2000, telegram_id=USER_ID
        )
        staff.stars_hold_days = 0
        await uow.staff.create_link(staff.id, "elena_go", "YouTube")
        uow.add(User(id=BUYER_TG, username="secret_buyer", first_name="Secret"))
        await uow.commit()
        staff_id = staff.id
    # Buyer enters via /start elena_go using a fresh Chatter-like DB call, then pays.
    now = datetime(2026, 12, 10, 12, 0, 0)
    async with sessionmaker() as session:
        uow = Uow(session)
        from shop_bot.services.staff.attribution import attribute_entry

        await attribute_entry(uow, BUYER_TG, "elena_go", is_new_user=True, channel="bot", now=now)
        inv = Invoice(
            user_id=BUYER_TG,
            kind="video",
            item=2,
            method="stars",
            status="paid",
            stars=200,
            cents=0,
            paid_at=now,
        )
        uow.add(inv)
        await uow.flush()
        await record_sale(uow, inv, now=now)
        # Also record a flagged self-referral entry for review queue test.
        uow.add(User(id=USER_ID, username="elena_self", first_name="Elena"))
        await uow.flush()
        await attribute_entry(uow, USER_ID, "elena_go", is_new_user=True, channel="bot", now=now)
        inv_self = Invoice(
            user_id=USER_ID,
            kind="video",
            item=1,
            method="stars",
            status="paid",
            stars=100,
            cents=0,
            paid_at=now + timedelta(minutes=1),
        )
        uow.add(inv_self)
        await uow.flush()
        await record_sale(uow, inv_self, now=now + timedelta(minutes=1))
        await uow.commit()
    # Employee opens /staff cabinet: sees stats & links, NEVER sees @secret_buyer or BUYER_TG!
    await client.say("/staff")
    assert "Кабинет сотрудника: Елена" in client.text() and "$1.30" in client.text()
    await client.press("🔗 Мои ссылки")
    assert "?start=elena_go" in client.text()
    await client.press("⬅️ Назад")
    await client.press("📋 Операции")
    assert "client_" in client.text()
    assert "secret_buyer" not in client.text() and str(BUYER_TG) not in client.text()
    await client.press("⬅️ Назад")
    await client.press("📄 Скачать CSV")
    assert any(type(c).__name__ == "SendDocument" for c in client.session.calls)
    # Main admin inspects buyers (WITH @secret_buyer), reviews flagged entry, adjusts & pays out!
    await admin.press_data(stf("card", staff_id, value="all"))
    await admin.press("👥 Клиенты")
    assert "@secret_buyer" in admin.text()
    await admin.press("⬅️ К карточке")
    await admin.press("⚠️ Проверка (1)")
    assert "самоприглашение" in admin.text()
    reject_btn = next(b for b in admin.buttons() if "Отклонить" in b)
    await admin.press(reject_btn)
    assert "Нет спорных начислений" in admin.text()
    await admin.press("⬅️ К карточке")
    await admin.press("➕ Корректировка")
    await admin.say("+1.00 | премия")
    assert "$2.30" in admin.text()
    await admin.press("💵 Зафиксировать всё")
    assert "Подтверждение записи внешней выплаты" in admin.text() and "$2.30" in admin.text()
    await admin.press("✅ Зафиксировать $2.30")
    assert "Выплата $2.30 зафиксирована" in admin.text()
    await admin.press("📄 Excel (CSV)")
    assert any(type(c).__name__ == "SendDocument" for c in admin.session.calls)
