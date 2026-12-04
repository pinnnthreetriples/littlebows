"""«🎬 Видео › 💎 Премиум»: the list and the card of an offer, publishing, hiding, «Распродано»
by hand, and that only the main admin changes anything."""

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.premium_offer_card import premium_cb
from tests.handlers.harness import Chatter
from tests.handlers.premium.helpers import (
    EMPTY,
    edit_offer,
    offer_row,
    open_card,
    open_offers,
    open_premium,
)
from tests.unit.premium_shop import offer

ONLY_MAIN = "Выпуски меняет только главный админ."
CHANGES = ["publish", "hide", "soldout", "restore", "name", "text", "media", "stars", "cents"]


async def test_the_list_marks_every_state_and_the_card_says_what_publishing_does(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await offer(sessionmaker, number=1, status="draft", stars=0, cents=0, stock=0)
    await offer(sessionmaker, number=2, stock=5)
    await offer(sessionmaker, number=3, status="hidden")
    await offer(sessionmaker, number=4, status="sold_out_manual")
    await open_offers(admin)
    assert "🎬 Видео › 💎 Премиум" in admin.text()
    assert "Продажи премиума: включены" in admin.text()
    assert admin.buttons() == [
        "🔥 Эксклюзив 4 · 0/1",
        "🙈 Эксклюзив 3 · 0/1",
        "✅ Эксклюзив 2 · 0/5",
        "🕓 Эксклюзив 1 · 0/0",
        "⬅️ Видео",
        "🏠 Админка",
    ]
    await admin.press("🕓 Эксклюзив 1")
    text = admin.text()
    assert "🕓 черновик: покупатели его не видят" in text
    assert (
        "Чтобы опубликовать, нужно: нет цены в звёздах, нет цены в долларах, не задан тираж."
        in text
    )
    assert "🚀 Опубликовать" in admin.buttons()
    await admin.press("⬅️ К выпускам")
    await admin.press("✅ Эксклюзив 2")
    assert "✅ в продаже: покупатели могут его купить" in admin.text()
    assert "📦 Тираж: 5 · продано 0 · в резерве 0 · осталось 5" in admin.text()


async def test_publishing_asks_first_and_then_opens_the_purchase_to_buyers(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, status="draft", stock=3)
    await open_premium(client)
    assert client.text() == EMPTY  # a draft is not for sale
    await open_card(admin, "🕓 Эксклюзив 1")
    assert "Готов: «Опубликовать» сразу откроет покупку" in admin.text()
    await admin.press("🚀 Опубликовать")
    assert "Покупатели смогут купить выпуск сразу: ⭐ 160 или $2, тираж 3" in admin.text()
    assert "Ждущим уведомления сейчас не уходят" in admin.text()
    assert (await offer_row(sessionmaker, offer_id)).status == "draft"  # asking changes nothing
    await admin.press("✅ Да, опубликовать")
    assert "✅ в продаже" in admin.text() and "Выпуск в продаже" in admin.alerts()[-1]
    assert (await offer_row(sessionmaker, offer_id)).status == "on_sale"
    await open_premium(client)
    assert client.text().startswith("Эксклюзив 1\n⭐ 160") and "💎 Купить" in client.buttons()


async def test_an_offer_that_is_not_ready_cannot_be_published(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, status="draft", cents=0)
    await open_card(admin, "🕓 Эксклюзив 1")
    await admin.press_data(premium_cb("publish", offer_id))  # a stale or forged button
    assert "Нельзя опубликовать: нет цены в долларах." in admin.alerts()[-1]
    assert (await offer_row(sessionmaker, offer_id)).status == "draft"


async def test_the_owner_hides_shows_sold_out_and_puts_the_offer_back_on_sale(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await open_card(admin, "✅ Эксклюзив 1")
    await admin.press("🔥 Показать «Распродано»")
    assert (await offer_row(sessionmaker, offer_id)).status == "sold_out_manual"
    assert "🔥 показан как «Распродано»" in admin.text()
    await open_premium(client)
    assert client.text().startswith("Эксклюзив 1\n\n🔥 Распродано.")
    await admin.press("↩️ Вернуть в продажу")
    assert (await offer_row(sessionmaker, offer_id)).status == "on_sale"
    await admin.press("🙈 Скрыть")
    assert (await offer_row(sessionmaker, offer_id)).status == "hidden"
    assert "🙈 скрыт: покупатели его не видят, купить нельзя" in admin.text()
    await open_premium(client)
    assert client.text() == EMPTY
    await admin.press("🚀 Опубликовать")
    await admin.press("✅ Да, опубликовать")
    assert (await offer_row(sessionmaker, offer_id)).status == "on_sale"


async def test_a_double_tap_on_a_state_button_changes_nothing_twice(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await open_card(admin, "✅ Эксклюзив 1")
    await admin.press_data(premium_cb("publish", offer_id))
    assert "уже в продаже" in admin.alerts()[-1]
    await admin.press_data(premium_cb("restore", offer_id))
    assert "уже в продаже" in admin.alerts()[-1]
    await edit_offer(sessionmaker, offer_id, status="hidden")
    await admin.press_data(premium_cb("hide", offer_id))
    assert "не подходит" in admin.alerts()[-1]


async def test_another_admin_sees_the_offers_but_has_no_buttons_to_change_them(
    other_admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await offer(sessionmaker, number=1, stock=3, status="draft")
    await open_card(other_admin, "🕓 Эксклюзив 1")
    assert "Состояние: 🕓 черновик" in other_admin.text()
    assert other_admin.buttons() == ["🧾 Покупатели (0)", "⬅️ К выпускам", "🏠 Админка"]


@pytest.mark.parametrize("action", CHANGES)
async def test_a_forged_button_of_another_admin_changes_nothing(
    other_admin: Chatter, sessionmaker: async_sessionmaker, action: str
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3, status="draft")
    before = await offer_row(sessionmaker, offer_id)
    await open_card(other_admin, "🕓 Эксклюзив 1")
    await other_admin.press_data(premium_cb(action, offer_id))
    assert ONLY_MAIN in other_admin.alerts()[-1]
    after = await offer_row(sessionmaker, offer_id)
    assert (after.status, after.name, after.price_stars) == (
        before.status,
        before.name,
        before.price_stars,
    )
