"""«💎 Полный доступ» in the admin: the list, a tariff's card and every edit on it."""

from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.services import translate
from tests.handlers.harness import Chatter
from tests.handlers.harness_calls import as_plain
from tests.handlers.tariffs.helpers import LINK, buy, know_user, sell, tariff

EDIT_BUTTONS = [
    "✏️ Название",
    "✏️ Описание",
    "✏️ Ссылка",
    "✏️ Цена ⭐",
    "✏️ Цена $",
    "⬆️ Выше",
    "⬇️ Ниже",
]


async def _open(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("💎 Полный доступ")


async def _card(admin: Chatter, name: str = "Тариф 1") -> None:
    await _open(admin)
    await admin.press(name)


def _hints(admin: Chatter) -> list[str]:
    return [c.text or "" for c in admin.session.calls if type(c).__name__ == "SendMessage"]


async def test_the_list_shows_every_tariff_with_its_status_and_prices(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 2, price_stars=250, price_cents=999)
    await _open(admin)
    assert admin.buttons() == [
        "⛔ Тариф 1 · ⭐ — · $ —",
        "✅ Тариф 2 · ⭐ 250 · $9.99",
        "⛔ Тариф 3 · ⭐ — · $ —",
        "⛔ Тариф 4 · ⭐ — · $ —",
        "⛔ Тариф 5 · ⭐ — · $ —",
        "➕ Добавить тариф",
        "🏠 Админка",
    ]
    await admin.press("🏠 Админка")
    assert "💎 Полный доступ" in admin.buttons()


async def test_a_new_card_says_why_the_tariff_is_hidden_and_offers_every_edit(
    admin: Chatter,
) -> None:
    await _card(admin, "⛔ Тариф 1 · ⭐ — · $ —")
    assert "Состояние: ⛔ скрыт от покупателей: нет ссылки, нет цены в звёздах" in admin.text()
    assert "нет цены в долларах" in admin.text()
    assert "📊 Куплено: 0" in admin.text() and "🔢 Место в списке: 1 из 5" in admin.text()
    assert admin.buttons() == [
        *EDIT_BUTTONS,
        "⏸ Приостановить продажу",
        "📊 Покупки (0)",
        "🗑 Удалить",
        "⬅️ К тарифам",
        "🏠 Админка",
    ]


async def test_filling_in_the_card_puts_the_tariff_on_sale(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _card(admin, "⛔ Тариф 1 · ⭐ — · $ —")
    await admin.press("✏️ Название")
    await admin.say("Максимум")
    await admin.press("✏️ Описание")
    bold = MessageEntity(type="bold", offset=0, length=5)
    await admin.say("Всё включено, навсегда", entities=[bold])
    await admin.press("✏️ Ссылка")
    await admin.say("не ссылка")  # refused, the input stays open
    assert "Нужна ссылка вида https://" in _hints(admin)[-1]
    await admin.say(LINK)
    await admin.press("✏️ Цена ⭐")
    await admin.say("0")
    await admin.say("много")
    await admin.say("250")
    await admin.press("✏️ Цена $")
    await admin.say("0")
    await admin.say("9,99")
    assert "💎 Максимум" in admin.text() and "Состояние: ✅ в продаже" in admin.text()
    assert f"🔗 Ссылка: {LINK}" in admin.text() and "⭐ Цена: 250" in admin.text()
    assert "💲 Цена: $9.99" in admin.text()
    saved = await tariff(sessionmaker)
    assert (saved.name, saved.url, saved.price_stars, saved.price_cents) == (
        "Максимум",
        LINK,
        250,
        999,
    )
    assert saved.description == "Всё включено, навсегда"
    assert saved.entities == [{"type": "bold", "offset": 0, "length": 5}]
    await know_user(sessionmaker)  # the buyer sees it now, formatted description included
    await client.say("/start")
    await client.tap("💎 Полный доступ")
    assert client.buttons() == ["Максимум", "Назад"]
    assert client.markup().inline_keyboard[0][0].style == "primary"  # the tariff is blue
    await client.press("Максимум")
    assert "Всё включено, навсегда" in client.text()
    shown = [c for c in client.session.calls if type(c).__name__ == "EditMessageText"][-1]
    assert any(e.type == "bold" for e in as_plain(shown).entities)


async def test_the_link_is_removed_with_a_dash_and_the_tariff_hides(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1)
    await _card(admin, "✅ Тариф 1 · ⭐ 100 · $5")
    assert "Состояние: ✅ в продаже" in admin.text()
    await admin.press("✏️ Ссылка")
    await admin.say("-")
    assert "🔗 Ссылка: не задана" in admin.text() and "⛔ скрыт" in admin.text()
    assert (await tariff(sessionmaker)).url is None


async def test_pause_and_resume(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await sell(sessionmaker, 1)
    await _card(admin, "✅ Тариф 1 · ⭐ 100 · $5")
    await admin.press("⏸ Приостановить продажу")
    assert "⏸ на паузе" in admin.text() and "▶️ Включить продажу" in admin.buttons()
    assert not (await tariff(sessionmaker)).enabled
    await admin.press("▶️ Включить продажу")
    assert "✅ в продаже" in admin.text() and (await tariff(sessionmaker)).enabled


async def test_the_order_is_changed_with_the_arrows(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _card(admin, "⛔ Тариф 1 · ⭐ — · $ —")
    await admin.press("⬆️ Выше")  # already first: nothing moves
    assert "Место в списке: 1 из 5" in admin.text()
    await admin.press("⬇️ Ниже")
    await admin.press("⬇️ Ниже")
    assert "Место в списке: 3 из 5" in admin.text()
    await admin.press("⬅️ К тарифам")
    assert [b[2:9] for b in admin.buttons()[:5]] == [f"Тариф {n}" for n in (2, 3, 1, 4, 5)]
    await admin.press("⛔ Тариф 1 · ⭐ — · $ —")
    await admin.press("⬆️ Выше")
    assert "Место в списке: 2 из 5" in admin.text()


async def test_a_tariff_is_added_and_deleted_after_a_confirmation(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await admin.press("➕ Добавить тариф")
    await admin.say("x" * 65)  # too long: refused, the input stays open
    await admin.say("Подарочный")
    assert "💎 Подарочный" in admin.text() and "Место в списке: 6 из 6" in admin.text()
    await admin.press("🗑 Удалить")
    assert "Удалить тариф «Подарочный»?" in admin.text()
    await admin.press("Отмена")
    assert "💎 Подарочный" in admin.text()
    await admin.press("🗑 Удалить")
    await admin.press("🗑 Да, удалить")
    assert "Подарочный" not in "".join(admin.buttons()) and len(admin.buttons()) == 7


async def test_a_deleted_tariff_cannot_be_edited_by_an_old_button(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await admin.press_data("a:tariffs:name:99:1:")
    assert "Тариф не найден" in admin.alerts()[-1]


async def test_the_russian_name_and_description_are_translated_after_the_save(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _card(admin, "⛔ Тариф 1 · ⭐ — · $ —")
    await admin.press("✏️ Название")
    await admin.say("Максимум")
    await admin.press("✏️ Описание")
    await admin.say("Всё включено")
    await translate.drain()
    saved = await tariff(sessionmaker)
    assert saved.names["de"] == "de: Максимум" and len(saved.names) == 11
    assert saved.texts["de"]["text"] == "de: Всё включено"
    assert saved.texts["de"]["src"] and len(saved.texts) == 11


async def test_the_purchases_of_a_tariff_are_listed_with_who_and_how_much(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1)
    await know_user(sessionmaker)
    await buy(sessionmaker)
    await _card(admin, "✅ Тариф 1 · ⭐ 100 · $5")
    assert "📊 Куплено: 1" in admin.text()
    await admin.press("📊 Покупки (1)")
    assert "Покупки тарифа «Тариф 1»: всего 1" in admin.text()
    assert "@tester (id 1001) · ⭐ 100" in admin.text()
    await admin.press("⬅️ К тарифу")
    assert "💎 Тариф 1" in admin.text()
