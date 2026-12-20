"""«⚙️ Настройки»: the panels, the switches and the typed values, called straight."""

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin import settings as screen
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from tests.handlers.direct_ctx import calls, direct, typed
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN

HELPER = 77


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


def _labels(rendered) -> list[str]:
    return [spec.text for row in rendered.rows for spec in row]


async def test_the_main_admin_sees_the_admins_and_the_cloud_and_a_helper_does_not(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        main = await screen.groups_panel(ctx)
    async with direct(sessionmaker, config, bot, HELPER) as ctx:
        helper = await screen.groups_panel(ctx)
    assert "👮 Админы" in _labels(main) and "☁️ Облако Mail.ru" in _labels(main)
    assert "👮 Админы" not in _labels(helper)
    assert "🔔 Напоминание об играх: " in " ".join(_labels(main))
    assert main.text.startswith("⚙️ Настройки.")


async def test_the_payment_group_shows_the_options_and_the_cryptobot_state(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        panel = await screen.group_panel(ctx, "pay", "Готово. ")
    assert panel.text.startswith("Готово. 💳 Оплата. Нажмите на строку")
    assert "Бот для оплаты звёздами: не подключён" in panel.text
    labels = _labels(panel)
    assert "Оплата через CryptoBot: вкл" in labels
    assert "🔑 Подключить бота для звёзд" in labels and "⬅️ К настройкам" in labels


async def test_a_switch_flips_and_a_text_option_asks_for_a_value(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        flipped = await screen.settings_section(
            ctx, AdmCb(section="settings", action="toggle", value="stars_enabled")
        )
        assert "Оплата звёздами (Telegram Stars): выкл" in _labels(flipped)
        assert not await ctx.uow.settings.get_bool("stars_enabled")
        ask = await screen.settings_section(
            ctx, AdmCb(section="settings", action="edit", value="bot_description")
        )
        assert "Сейчас: —" in ask.text and "Пришлите новое значение." in ask.text
        assert (await ctx.get("admin_input"))["key"] == "bot_description"
        assert "⬅️ Назад" in _labels(ask)
        other = await screen.settings_section(ctx, AdmCb(section="settings", value="nope"))
        assert other.text.startswith("⚙️ Настройки.")


async def test_only_the_main_admin_asks_for_the_stars_token(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot, HELPER) as ctx:
        with pytest.raises(Notice, match="только главный админ"):
            await screen.settings_section(ctx, AdmCb(section="settings", action="stars_bot"))
    async with direct(sessionmaker, config, bot) as ctx:
        ask = await screen.settings_section(ctx, AdmCb(section="settings", action="stars_bot"))
        assert "Бот для оплаты звёздами." in ask.text
        assert (await ctx.get("admin_input"))["kind"] == "stars_token"


@pytest.mark.parametrize("raw", ["0", "abc", "44641", "-5"])
def test_the_invoice_minutes_must_be_a_whole_number_in_range(raw: str) -> None:
    with pytest.raises(Notice, match="от 1 до 44640"):
        screen.parse_option(screen.BY_KEY["invoice_minutes"], raw)


def test_the_values_are_parsed_by_the_kind_of_the_option() -> None:
    assert screen.parse_option(screen.BY_KEY["invoice_minutes"], " 0030 ") == "30"
    assert screen.parse_option(screen.BY_KEY["bot_description"], "  Привет ") == "Привет"
    with pytest.raises(Notice, match="Слишком длинно: 121 символов, можно 120"):
        screen.parse_option(screen.BY_KEY["bot_short_description"], "я" * 121)
    url = screen.Option("link", "Ссылка", "url")
    assert screen.parse_option(url, "@shop") == "https://t.me/shop"
    assert screen.parse_option(url, "") == ""
    with pytest.raises(Notice, match="Пришлите ссылку"):
        screen.parse_option(url, "not a link")


async def test_a_typed_description_is_saved_and_sent_to_telegram(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        await ctx.put(admin_input={"kind": "setting", "key": "bot_description"})
        await screen.on_setting(
            typed(bot, "Лучший магазин"), ctx, {"kind": "setting", "key": "bot_description"}
        )
        assert await ctx.uow.settings.get("bot_description") == "Лучший магазин"
        assert await ctx.get("admin_input") is None
        await screen.on_setting(
            typed(bot, "Коротко"), ctx, {"kind": "setting", "key": "bot_short_description"}
        )
        assert await ctx.uow.settings.get("bot_short_description") == "Коротко"
        await screen.on_setting(typed(bot, "7"), ctx, {"kind": "setting", "key": "invoice_minutes"})
        assert await ctx.uow.settings.get("invoice_minutes") == "7"
    assert calls(bot, "SetMyDescription")[0].description == "Лучший магазин"
    assert calls(bot, "SetMyShortDescription")[0].short_description == "Коротко"
