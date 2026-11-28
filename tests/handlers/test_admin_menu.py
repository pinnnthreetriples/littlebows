"""The admin panel: nine sections, each a sub-menu with a way back to its parent and «🏠 Админка»."""

import pytest
from aiogram.types import InlineKeyboardMarkup

from tests.handlers.harness import Chatter

SECTIONS = [
    "📊 Статистика",
    "🎬 Видео",
    "💎 Полный доступ",
    "🍀 Зона удачи",
    "🏷 Промокоды",
    "🎨 Тексты и кнопки",
    "📣 Рассылка",
    "👥 Пользователи",
    "⚙️ Настройки",
]
HOME = "🏠 Админка"
PANEL = "⚙️ Админка магазина"


def _rows(chatter: Chatter) -> list[list[str]]:
    markup = chatter.markup()
    assert isinstance(markup, InlineKeyboardMarkup)
    return [[b.text for b in row] for row in markup.inline_keyboard]


async def test_the_main_menu_lists_the_nine_sections_and_the_way_to_the_shop(
    admin: Chatter,
) -> None:
    await admin.say("/admin")
    assert admin.text().startswith(PANEL) and "вы — главный админ" in admin.text()
    assert _rows(admin) == [
        ["📊 Статистика", "🎬 Видео"],
        ["💎 Полный доступ", "🍀 Зона удачи"],
        ["🏷 Промокоды", "🎨 Тексты и кнопки"],
        ["📣 Рассылка", "👥 Пользователи"],
        ["⚙️ Настройки"],
        ["🏠 Открыть магазин"],
    ]


@pytest.mark.parametrize("label", SECTIONS)
async def test_every_section_opens_and_leads_back_to_the_panel(admin: Chatter, label: str) -> None:
    await admin.say("/admin")
    await admin.press(label)
    assert not admin.text().startswith(PANEL)
    assert HOME in admin.buttons()
    await admin.press(HOME)
    assert admin.text().startswith(PANEL)


@pytest.mark.parametrize(
    ("path", "back", "parent"),
    [
        (["⚙️ Настройки", "💳 Оплата"], "⬅️ К настройкам", "⚙️ Настройки."),
        (["⚙️ Настройки", "🤖 Описание бота"], "⬅️ К настройкам", "⚙️ Настройки."),
        (["⚙️ Настройки", "💾 Резервная копия"], "⬅️ К настройкам", "⚙️ Настройки."),
        (["📣 Рассылка", "🔔 Автоуведомления"], "⬅️ К рассылке", "📣 Рассылка."),
        (["🍀 Зона удачи", "✅ Колесо фортуны"], "⬅️ К зоне удачи", "🍀 Зона удачи."),
        (["👥 Пользователи", "🔎 Найти по ID или @тегу"], "Отмена", "👥 Пользователей"),
    ],
)
async def test_a_sub_screen_goes_back_to_its_parent(
    admin: Chatter, path: list[str], back: str, parent: str
) -> None:
    await admin.say("/admin")
    for label in path:
        await admin.press(label)
    assert back in admin.buttons()
    if back != "Отмена":  # a question has its cancel; every other screen also has the panel
        assert HOME in admin.buttons()
    await admin.press(back)
    assert admin.text().startswith(parent)


async def test_no_old_sections_are_left(admin: Chatter) -> None:
    await admin.say("/admin")
    old = {"🧾 Заказы", "🔔 Уведомления", "💾 Резервная копия", "🎮 Игры"}
    assert not old & set(admin.buttons())
    await admin.press("🎨 Тексты и кнопки")
    assert "✏️ Правка прямо на экранах: вкл" in admin.buttons()
    assert "🌐 Перевести всё заново" in admin.buttons()
    await admin.press("✏️ Правка прямо на экранах: вкл")
    assert "✏️ Правка прямо на экранах: выкл" in admin.buttons()


async def test_the_settings_gather_payment_time_zone_reminder_and_admins(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("⚙️ Настройки")
    text = admin.text()
    assert "Часовой пояс: Europe/Moscow" in text and "🍀 Зона удачи" in text
    assert {"💳 Оплата", "🤖 Описание бота", "💾 Резервная копия", "👮 Админы"} <= set(
        admin.buttons()
    )
    assert any(b.startswith("🔔 Напоминание об играх: вкл") for b in admin.buttons())
    await admin.press("🔔 Напоминание об играх")
    assert admin.text().startswith("🍀 Зона удачи")
    await admin.press(HOME)
    await admin.press("⚙️ Настройки")
    await admin.press("💳 Оплата")
    assert "Оплата через CryptoBot: вкл" in " ".join(admin.buttons())
    assert "токен не задан" in admin.text() and "сеть — основная" in admin.text()
    await admin.press("Оплата через CryptoBot")
    assert "Оплата через CryptoBot: выкл" in " ".join(admin.buttons())


async def test_heleket_is_switched_in_the_payment_settings(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("⚙️ Настройки")
    await admin.press("💳 Оплата")
    assert "Оплата криптой через Heleket: вкл" in " ".join(admin.buttons())
    assert "Heleket: ключи не заданы" in admin.text()
    await admin.press("Оплата криптой через Heleket")
    assert "Оплата криптой через Heleket: выкл" in " ".join(admin.buttons())
    await admin.press("Оплата криптой через Heleket")
    assert "Оплата криптой через Heleket: вкл" in " ".join(admin.buttons())
