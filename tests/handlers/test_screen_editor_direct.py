"""The screen editor's buttons and pending text, called straight."""

from datetime import datetime

import pytest
from aiogram import Bot
from aiogram.types import Chat, Message, MessageEntity, PhotoSize
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin import button_inputs, buttons, screen_edit, screen_media, translations
from shop_bot.handlers.admin import screen_pending as pending
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb, EditCb
from shop_bot.services.errors import Notice
from tests.handlers.direct_ctx import direct, typed
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID,), auto_translate=False)


def _labels(rendered) -> list[str]:
    return [spec.text for row in rendered.rows for spec in row]


async def _support(ctx: Ctx):
    screen = await ctx.uow.screens.get("main")
    assert screen is not None
    return screen, next(b for b in screen.buttons if b.text == "💬 Поддержка")


def _edit(action: str, screen, button, value: str = "") -> EditCb:
    return EditCb(action=action, screen_id=screen.id, button_id=button.id, value=value)


async def test_card_of_a_plain_button_has_a_sample_and_the_edit_rows(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen, button = await _support(ctx)
        card = await buttons.card(ctx, screen, button)
    assert card.text.startswith("Кнопка «💬 Поддержка»")
    assert "Ряд 3, место 2" in card.text
    assert _labels(card)[:3] == ["💬 Поддержка", "✏️ Текст", "😀 Иконка"]
    assert "🗑 Удалить" in _labels(card)


async def test_card_of_a_list_slot_has_only_the_move_rows(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen = await ctx.uow.screens.get("video_bought")
        assert screen is not None
        card = await buttons.card(ctx, screen, screen.buttons[0])
    assert "✏️ Текст" not in _labels(card) and "🗑 Удалить" not in _labels(card)
    assert "⬅️ К списку кнопок" in _labels(card)


async def test_every_move_changes_the_place_and_shows_the_card(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen, button = await _support(ctx)
        for action, place in [
            ("up", (1, 1)),
            ("down", (2, 1)),
            ("left", (2, 0)),
            ("right", (2, 1)),
            ("split", (3, 0)),
            ("join", (2, 1)),
        ]:
            card = await buttons._mutate(ctx, screen, _edit(action, screen, button))
            assert (button.row, button.pos) == place, action
            assert f"Ряд {place[0] + 1}, место {place[1] + 1}" in card.text


async def test_hide_icon_and_color_are_set_on_the_button(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen, button = await _support(ctx)
        button.icon_emoji_id = "5368324170671202286"
        card = await buttons._mutate(ctx, screen, _edit("hide", screen, button))
        assert button.visible is False and "👁 Показать" in _labels(card)
        card = await buttons._mutate(ctx, screen, _edit("noicon", screen, button))
        assert button.icon_emoji_id is None and "Иконка: нет" in card.text
        card = await buttons._mutate(ctx, screen, _edit("setcolor", screen, button, "danger"))
        assert button.style == "danger" and "Цвет: красная" in card.text
        await buttons._mutate(ctx, screen, _edit("setcolor", screen, button, ""))
        assert button.style is None


async def test_delete_goes_back_to_the_list_but_a_list_slot_stays(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen, button = await _support(ctx)
        shown = await buttons._mutate(ctx, screen, _edit("delok", screen, button))
        assert shown.text.startswith("Кнопки экрана")
        assert "💬 Поддержка" not in " ".join(_labels(shown))
        slots = await ctx.uow.screens.get("video_bought")
        assert slots is not None
        kept = await buttons._mutate(ctx, slots, _edit("delok", slots, slots.buttons[0]))
        assert kept.text.startswith("Кнопка «Ещё видео»")


async def test_add_creates_a_button_and_opens_its_card(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen, button = await _support(ctx)
        card = await buttons._add(ctx, screen, _edit("add", screen, button))
        assert card.text.startswith("Кнопка «Новая кнопка»")
        assert "Действие: " in card.text


async def test_typed_button_text_and_icon_are_saved_and_the_card_shown(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen, button = await _support(ctx)
        payload = {"screen_id": screen.id, "button_id": button.id}
        await button_inputs.on_button_text(typed(bot, "Помощь"), ctx, payload)
        assert button.text == "Помощь"
        with pytest.raises(Notice, match="премиум"):
            await button_inputs.on_button_icon(typed(bot, "🔥"), ctx, payload)
        emoji = MessageEntity(
            type="custom_emoji", offset=0, length=2, custom_emoji_id="5368324170671202286"
        )
        await button_inputs.on_button_icon(typed(bot, "🔥", entities=[emoji]), ctx, payload)
        assert button.icon_emoji_id == "5368324170671202286"
        with pytest.raises(Notice, match="Кнопка не найдена"):
            await button_inputs.on_button_icon(
                typed(bot, "🔥", entities=[emoji]), ctx, payload | {"button_id": 999_999}
            )


async def test_preview_apply_and_undo_of_a_pending_text(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen = await pending.screen_or_fail(ctx, (await _support(ctx))[0].id)
        original = screen.text
        change = pending.pending_from(screen) | {"text": "Новое", "entities": []}
        shown = await pending.preview(ctx, screen, change)
        assert shown.text.startswith(pending.PREVIEW_HEAD) and "✅ Сохранить" in _labels(shown)
        assert await pending.apply(ctx, screen, change) is False  # no translations queued
        assert screen.text == "Новое"
        assert "Вернул предыдущую версию" in await pending.undo(ctx, screen)
        assert screen.text == original
        assert await pending.undo(ctx, screen) == "Предыдущих версий нет."
        with pytest.raises(Notice, match="Экран не найден"):
            await pending.screen_or_fail(ctx, 999_999)


async def test_media_text_and_undo_actions_of_the_editor(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen = await ctx.uow.screens.get("main")
        assert screen is not None
        screen.photo_file_id = "photo-1"
        assert await screen_edit._apply_action(ctx, screen, "nophoto") == "Медиа убрано"
        assert not screen.photo_file_id
        assert (await screen_edit._apply_action(ctx, screen, "notext")).startswith("Текст убран")
        assert screen.text == ""
        assert await screen_edit._apply_action(ctx, screen, "undo")
        assert await screen_edit._apply_action(ctx, screen, "other") == ""


def _photo(bot: Bot) -> Message:
    sizes = [PhotoSize(file_id="photo-9", file_unique_id="u9", width=9, height=9)]
    return Message(
        message_id=6, date=datetime.now(), chat=Chat(id=ADMIN_ID, type="private"), photo=sizes
    ).as_(bot)


async def test_photo_too_big_for_the_text_is_refused_and_a_short_one_goes_to_preview(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen = await ctx.uow.screens.get("main")
        assert screen is not None
        payload = {"screen_id": screen.id}
        original, screen.text = screen.text, "а" * 1100
        with pytest.raises(Notice, match="С медиа текст экрана не поместится"):
            await screen_media.on_screen_media(_photo(bot), ctx, payload)
        screen.text = original
        await screen_media.on_screen_media(_photo(bot), ctx, payload)
        assert (await ctx.get("pending"))["photo"] == "photo-9"
        assert any("Предпросмотр" in str(c.model_dump()) for c in bot.session.calls)


@pytest.mark.parametrize("enabled", [False, True])
async def test_translate_section_refuses_when_off_and_asks_when_on(
    sessionmaker: async_sessionmaker, bot: Bot, enabled: bool
) -> None:
    config = Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID,), auto_translate=enabled)
    async with direct(sessionmaker, config, bot) as ctx:
        if not enabled:
            with pytest.raises(Notice, match="Автоперевод выключен"):
                await translations.translate_section(ctx, AdmCb(section="translate"))
        else:
            asked = await translations.translate_section(ctx, AdmCb(section="translate"))
            assert "✅ Перевести" in _labels(asked)


async def test_typed_screen_text_goes_to_preview_and_a_dash_clears_it(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen = await ctx.uow.screens.get("main")
        assert screen is not None
        payload = {"screen_id": screen.id}
        await screen_edit.on_screen_text(typed(bot, "Новый"), ctx, payload)
        assert (await ctx.get("pending"))["text"] == "Новый"
        await screen_edit.on_screen_text(typed(bot, "-"), ctx, payload)
        assert (await ctx.get("pending"))["text"] == ""
        assert screen.text != ""  # nothing is saved before «Сохранить»
        screen.photo_file_id = "photo-1"
        with pytest.raises(Notice):
            await screen_edit.on_screen_text(typed(bot, "а" * 1100), ctx, payload)
