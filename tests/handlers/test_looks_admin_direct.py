"""The looks of the bot's own buttons, called straight."""

import pytest
from aiogram import Bot
from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin import looks
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.looks import icon_key, text_key
from tests.handlers.direct_ctx import calls, direct, typed
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN

LOOK = "pager_prev"
ICON = "5368324170671202286"


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID,))


async def test_an_unknown_look_is_refused(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        with pytest.raises(Notice, match="Экраны и кнопки"):
            await looks.looks_section(ctx, AdmCb(section="looks", action="item", value="nope"))


async def test_the_panel_of_a_look_shows_the_sample_and_the_way_back(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        panel = await looks.looks_section(ctx, AdmCb(section="looks", action="item", value=LOOK))
    labels = [spec.text for row in panel.rows for spec in row]
    assert panel.text.startswith("Стрелка влево. Первая строка — образец.")
    assert labels[0] == "◀️" and "✏️ Текст кнопки" in labels and "⬅️ К кнопкам экрана" in labels
    assert "Убрать иконку" not in labels


async def test_a_look_with_an_icon_offers_to_remove_it(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        await ctx.uow.settings.set(icon_key(LOOK), ICON)
        panel = await looks.item_panel(ctx, LOOK, 0)
    assert "Убрать иконку" in [spec.text for row in panel.rows for spec in row]
    assert panel.rows[0][0].icon == ICON


async def test_a_premium_emoji_becomes_the_icon_and_a_plain_one_is_refused(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    payload = {"kind": "look_icon", "key": LOOK, "screen_id": 0}
    entity = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id=ICON)
    async with direct(sessionmaker, config, bot) as ctx:
        with pytest.raises(Notice, match="не премиум-эмодзи"):
            await looks.on_look_icon(typed(bot, "🙂"), ctx, payload)
        await looks.on_look_icon(typed(bot, "🙂", entities=[entity]), ctx, payload)
        assert await ctx.uow.settings.get(icon_key(LOOK)) == ICON
    assert "иконка: есть" in calls(bot, "SendMessage")[-1].text


async def test_the_text_of_a_look_is_changed_cleared_and_checked(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    payload = {"kind": "look_text", "key": LOOK, "screen_id": 0}
    async with direct(sessionmaker, config, bot) as ctx:
        await looks.on_look_text(typed(bot, " Назад "), ctx, payload)
        assert await ctx.uow.settings.get(text_key(LOOK)) == "Назад"
        await looks.on_look_text(typed(bot, "—"), ctx, payload)
        assert await ctx.uow.settings.get(text_key(LOOK)) == ""
        with pytest.raises(Notice):
            await looks.on_look_text(typed(bot, "я" * 200), ctx, payload)
