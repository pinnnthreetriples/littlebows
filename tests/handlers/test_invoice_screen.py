"""The invoice has its own screen: text, buttons, colour and premium icon work like elsewhere."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
import respx
from aiogram.types import InlineKeyboardButton, MessageEntity
from alembic import command
from alembic.config import Config
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from shop_bot.keyboards.callbacks import AmountCb
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter
from tests.handlers.test_cryptobot_expiry import CB_API, CB_TOKEN, _mock_cryptobot, _set

EMOJI_ID = "5368324170671202286"
SHOWS = ("SendMessage", "EditMessageText")
PAY = AmountCb(cents=1250, method="cryptobot").pack()


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


def _button(chatter: Chatter, label: str) -> InlineKeyboardButton:
    for row in chatter.markup().inline_keyboard:
        for button in row:
            if label in button.text:
                return button
    raise AssertionError(f"{label} не найдена")


async def _color_and_icon(admin: Chatter, look: str, color: str) -> None:
    await admin.press(f"⚙️ {look}")
    await admin.press(color)
    await admin.press("😀 Иконка")
    emoji = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id=EMOJI_ID)
    await admin.say("🔥", entities=[emoji])
    await admin.press("⬅️ К кнопкам экрана")


async def _buttons_panel(admin: Chatter, title: str) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press(title)
    await admin.press("🔘 Кнопки экрана")


async def test_screen_listed_and_its_buttons_panel_has_the_four_looks(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    assert "Счёт на оплату" in admin.buttons()
    await _buttons_panel(admin, "Счёт на оплату")
    assert admin.text().startswith("Кнопки экрана «Счёт на оплату»")
    for label in ("Перейти к оплате", "Проверить оплату", "Другой способ пополнения"):
        assert f"⚙️ {label}" in admin.buttons()
    assert "⚙️ Создать новый счёт" in admin.buttons()
    await _buttons_panel(admin, "Сумма пополнения")
    assert "⚙️ Суммы пополнения" in admin.buttons()
    assert "⚙️ Проверить оплату" not in admin.buttons()


@respx.mock
async def test_color_and_icon_reach_the_invoice_buttons(admin: Chatter, client: Chatter) -> None:
    _mock_cryptobot()
    await _buttons_panel(admin, "Счёт на оплату")
    await _color_and_icon(admin, "Перейти к оплате", "красная")
    await _color_and_icon(admin, "Проверить оплату", "синяя")
    await client.say("/start")
    await client.press_data(PAY)
    pay, check = _button(client, "Перейти к оплате"), _button(client, "Проверить оплату")
    assert pay.url and (pay.style, pay.icon_custom_emoji_id) == ("danger", EMOJI_ID)
    assert (check.style, check.icon_custom_emoji_id) == ("primary", EMOJI_ID)
    assert _button(client, "Другой способ").style is None


@respx.mock
async def test_new_invoice_button_look_on_the_expired_screen(
    admin: Chatter, client: Chatter
) -> None:
    fake = _mock_cryptobot()
    await _buttons_panel(admin, "Счёт на оплату")
    await _color_and_icon(admin, "Создать новый счёт", "синяя")
    await client.say("/start")
    await client.press_data(PAY)
    fake.status = "expired"
    await client.press("🔄 Проверить оплату")
    again = _button(client, "Создать новый счёт")
    assert (again.style, again.icon_custom_emoji_id) == ("primary", EMOJI_ID)


@respx.mock
async def test_default_green_and_old_look_settings_still_apply(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    _mock_cryptobot()
    await client.say("/start")
    await client.press_data(PAY)
    assert _button(client, "Перейти к оплате").style == "success"
    await _set(sessionmaker, **{"look_style:pay_check": "danger"})
    await client.press_data(PAY)
    assert _button(client, "Проверить оплату").style == "danger"


@respx.mock
async def test_admin_text_of_the_invoice_screen_reaches_the_client(
    admin: Chatter, client: Chatter
) -> None:
    _mock_cryptobot()
    await _buttons_panel(admin, "Счёт на оплату")
    await admin.press("⬅️ К экрану")
    await admin.press("✏️ Текст")
    emoji = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id=EMOJI_ID)
    await admin.say("🔥 Платите быстро", entities=[emoji])
    await admin.press("✅ Сохранить")
    await client.say("/start")
    await client.press_data(PAY)
    text = client.text()
    assert text.startswith("Счёт на $12.50") and "Счёт действует 60 минут." in text
    assert text.endswith("🔥 Платите быстро")
    shown = [c for c in client.session.calls if type(c).__name__ in SHOWS]
    entities = getattr(shown[-1], "entities", None) or []
    shift = len(text.split("🔥")[0].encode("utf-16-le")) // 2
    assert [(e.offset, e.custom_emoji_id) for e in entities] == [(shift, EMOJI_ID)]


@respx.mock
async def test_admin_sees_the_edit_row_on_invoice_and_expired(admin: Chatter) -> None:
    fake = _mock_cryptobot()
    await admin.say("/start")
    await admin.press_data(PAY)
    assert {"✏️ Текст", "🖼 Фото", "🔘 Кнопки", "⚙️ Ещё"} <= set(admin.buttons())
    await admin.press("🔘 Кнопки")
    assert "⚙️ Перейти к оплате" in admin.buttons()
    await admin.press_data(PAY)
    fake.status = "expired"
    await admin.press("🔄 Проверить оплату")
    assert "Срок действия счёта истёк" in admin.text()
    assert {"✏️ Текст", "🔘 Кнопки"} <= set(admin.buttons())


def _keys(db: Path) -> list[str]:
    with closing(sqlite3.connect(db)) as conn:
        return [r[0] for r in conn.execute("SELECT key FROM screens")]


async def test_migration_adds_and_removes_the_screen(tmp_path: Path) -> None:
    db = tmp_path / "m.db"
    url = f"sqlite+aiosqlite:///{db}"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.upgrade, config, "c5d2f8a61b37")
    assert "topup_invoice" not in _keys(db)
    await upgrade(url)
    await upgrade(url)
    assert _keys(db).count("topup_invoice") == 1
    await asyncio.to_thread(command.downgrade, config, "c5d2f8a61b37")
    assert "topup_invoice" not in _keys(db)


async def test_invoice_screen_is_editable_with_its_system_buttons(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Счёт на оплату")  # seeded, so a fresh install can edit it too
    assert admin.text().startswith("Экран «Счёт на оплату»")
    await admin.press("🔘 Кнопки экрана")
    assert "⚙️ Проверить оплату" in admin.buttons()
    await admin.press("⚙️ Проверить оплату")
    await admin.press("⬅️ К кнопкам экрана")
    assert admin.text().startswith("Кнопки экрана «Счёт на оплату»")
