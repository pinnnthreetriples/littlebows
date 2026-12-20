"""«🎬 Видео»: «Купили за месяц» (editable start + daily random growth) and «В наличии» (manual)
shown to buyers on the regular videos screen; an unset start or stock hides its line."""

from datetime import datetime

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.video_counts import DEFAULT_TZ, bought_for, shown
from tests.handlers.harness import Chatter
from tests.handlers.test_video_menu import _menu, _stock

DELIVERY = "Выдача: сразу после успешной оплаты"


async def _catalog(client: Chatter) -> str:
    await _menu(client)
    await client.press("Обычное видео")
    return client.text()


async def _setting(maker: async_sessionmaker, key: str) -> str:
    async with maker() as session:
        return await Uow(session).settings.get(key)


async def test_the_owner_configures_bought_counter_and_stock_and_buyers_see_them(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    text = await _catalog(client)
    assert "Купили за месяц" not in text and "В наличии" not in text and DELIVERY in text

    await admin.say("/admin")
    await admin.press("🎬 Видео")
    assert "🛒 Купили за месяц: не задано" in admin.buttons()
    assert "🗃 В наличии: не задано" in admin.buttons()

    await admin.press("🛒 Купили за месяц")
    assert "Сейчас на экране: скрыто" in admin.text()
    assert "🏁 Старт месяца: не задано" in admin.buttons()
    assert "📈 Рост в день: выключен" in admin.buttons()

    await admin.press("🏁 Старт месяца")
    await admin.say("много")  # refused, the input stays open
    await admin.say("20")
    assert "Сейчас на экране: 20" in admin.text()
    assert "🏁 Старт месяца: 20" in admin.buttons()
    assert "Купили за месяц: 20" in await _catalog(client)

    await admin.press("📈 Рост в день")
    await admin.say("10-6")  # reversed range refused, input stays open
    before = bought_for(20, (6, 10), datetime.now(DEFAULT_TZ))
    await admin.say("6-10")
    assert "📈 Рост в день: 6–10" in admin.buttons()
    panel_text = admin.text()

    await admin.press("⬅️ Назад")
    menu_buttons = admin.buttons()

    await admin.press("🗃 В наличии")
    await admin.say("380")
    assert "🗃 В наличии: 380" in admin.buttons()

    text = await _catalog(client)
    after = bought_for(20, (6, 10), datetime.now(DEFAULT_TZ))
    allowed = [shown(str(v)) for v in range(before, after + 1)]
    assert any(f"Сейчас на экране: {v}" in panel_text for v in allowed)
    assert any(f"🛒 Купили за месяц: {v}" in menu_buttons for v in allowed)
    assert any(f"Купили за месяц: {v}\nВ наличии: 380\n{DELIVERY}" in text for v in allowed)


async def test_daily_single_number_disable_and_hide_start(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🛒 Купили за месяц")
    await admin.press("🏁 Старт месяца")
    await admin.say("20")
    await admin.press("📈 Рост в день")
    await admin.say("8")
    assert "📈 Рост в день: 8" in admin.buttons()
    assert await _setting(sessionmaker, "video_bought_daily") == "8"

    await admin.press("📈 Рост в день")
    await admin.say("-")
    assert "📈 Рост в день: выключен" in admin.buttons()
    assert await _setting(sessionmaker, "video_bought_daily") == ""
    assert "Купили за месяц: 20" in await _catalog(client)

    await admin.press("🏁 Старт месяца")
    await admin.say("-")
    assert "🏁 Старт месяца: не задано" in admin.buttons()
    assert "Сейчас на экране: скрыто" in admin.text()
    assert await _setting(sessionmaker, "video_bought_month") == ""
    assert "Купили за месяц" not in await _catalog(client)


async def test_daily_without_start_keeps_line_hidden_and_hints_admin(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🛒 Купили за месяц")
    await admin.press("📈 Рост в день")
    await admin.say("6-10")
    assert "скрыто (задайте старт месяца)" in admin.text()
    assert "Купили за месяц" not in await _catalog(client)


async def test_a_dash_takes_stock_and_its_line_away(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🗃 В наличии")
    await admin.say("380")
    await admin.press("🗃 В наличии")
    await admin.say("-")
    assert "🗃 В наличии: не задано" in admin.buttons()
    assert await _setting(sessionmaker, "video_in_stock") == ""
    text = await _catalog(client)
    assert "В наличии" not in text and DELIVERY in text


async def test_cancel_leaves_bought_and_daily_as_they_were(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🛒 Купили за месяц")
    await admin.press("🏁 Старт месяца")
    await admin.press("Отмена")
    assert admin.text().startswith("🛒 Купили за месяц\n")
    assert await _setting(sessionmaker, "video_bought_month") == ""

    await admin.press("📈 Рост в день")
    await admin.press("Отмена")
    assert admin.text().startswith("🛒 Купили за месяц\n")
    assert await _setting(sessionmaker, "video_bought_daily") == ""
