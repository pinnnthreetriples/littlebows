"""«🔗 Кнопки-ссылки» under a broadcast: a list of ready buttons to tap, in both kinds of broadcast."""

import asyncio
from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from aiogram.methods import CopyMessage, SendMessage, SendRichMessage
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.repeat import RepeatMessage
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import broadcast as pacing
from shop_bot.services.games.new_game import SWITCH
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.repeat import runner
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.harness_calls import as_plain
from tests.unit.repeat_helpers import CONFIG, calls, make, sent_ids, switch_on, tick, users

WEBAPP = f"{CONFIG.webapp_url}/next/"
READY = [
    "🎮 Играть",
    "🎬 Купить видео",
    "🍀 Зона удачи",
    "💎 Полный доступ",
    "💬 Поддержка",
    "🏠 В главное меню",
]


@pytest.fixture(autouse=True)
async def quiet(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[None]:
    monkeypatch.setattr(pacing, "SEND_DELAY", 0.0)
    runner.RUNNING.clear()
    yield
    await runner.drain()


@pytest.fixture(autouse=True)
async def game_open(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(SWITCH, "1")
        await uow.commit()


async def _draft(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("📨 Разовая рассылка")
    await admin.say("Скидка 20% до воскресенья")


def _styles(admin: Chatter) -> dict[str, str | None]:
    return {b.text: b.style for row in admin.markup().inline_keyboard for b in row}


async def _wait_for_report(admin: Chatter) -> None:
    for _ in range(40):
        await asyncio.sleep(0.05)
        if any("Рассылка завершена" in (getattr(c, "text", "") or "") for c in admin.session.calls):
            return


def _copies(admin: Chatter, chat_id: int) -> list[CopyMessage]:
    return [c for c in admin.session.calls if isinstance(c, CopyMessage) and c.chat_id == chat_id]


async def test_the_button_opens_a_list_to_pick_from_with_a_hint(admin: Chatter) -> None:
    await _draft(admin)
    await admin.press("🔗 Кнопки-ссылки")
    assert "Выберите кнопки, которые будут под сообщением. Нажмите ещё раз, чтобы убрать." in (
        admin.text()
    )
    assert "Кнопок под сообщением нет" in admin.text()
    assert admin.buttons()[:8] == [*READY, "✏️ Своя ссылка", "Готово"]
    styles = _styles(admin)
    assert all(styles[label] == "primary" for label in [*READY, "✏️ Своя ссылка"])
    assert styles["Готово"] == "success"


async def test_a_tap_chooses_a_button_and_a_second_tap_takes_it_away(admin: Chatter) -> None:
    await _draft(admin)
    await admin.press("🔗 Кнопки-ссылки")
    await admin.press("🎬 Купить видео")
    await admin.press("🎮 Играть")
    assert {"✅ 🎮 Играть", "✅ 🎬 Купить видео"} <= set(admin.buttons())
    assert "🔗 Кнопки: 🎬 Купить видео, 🎮 Играть" in admin.text()
    await admin.press("✅ 🎬 Купить видео")
    assert "✅ 🎬 Купить видео" not in admin.buttons() and "🎬 Купить видео" in admin.buttons()
    assert "🔗 Кнопки: 🎮 Играть" in admin.text()
    await admin.press("Готово")
    assert "🔗 Кнопки: 🎮 Играть" in admin.text() and "🚀 Отправить всем" in " ".join(
        admin.buttons()
    )


async def test_an_own_link_is_added_to_the_chosen_buttons_and_can_be_taken_away(
    admin: Chatter,
) -> None:
    await _draft(admin)
    await admin.press("🔗 Кнопки-ссылки")
    await admin.press("🎮 Играть")
    await admin.press("✏️ Своя ссылка")
    assert "Текст кнопки | https://ссылка" in admin.text()
    await admin.say("не ссылка")  # asked again, nothing is lost
    await admin.say("Подробнее | https://example.com")
    assert "✅ 🎮 Играть" in admin.buttons() and "✅ 🔗 Подробнее" in admin.buttons()
    assert "🔗 Кнопки: 🎮 Играть, Подробнее" in admin.text()
    await admin.press("✅ 🔗 Подробнее")
    assert "🔗 Кнопки: 🎮 Играть" in admin.text() and "Подробнее" not in admin.text()


async def test_cancelling_the_own_link_goes_back_to_the_list(admin: Chatter) -> None:
    await _draft(admin)
    await admin.press("🔗 Кнопки-ссылки")
    await admin.press("✏️ Своя ссылка")
    await admin.press("Отмена")
    assert "✏️ Своя ссылка" in admin.buttons() and "Готово" in admin.buttons()


async def test_each_client_gets_the_buttons_in_their_language(
    admin: Chatter, client: Chatter, dp, bot: Bot
) -> None:
    english = Chatter(dp, bot, admin.session, USER_ID + 1)
    english.auto_lang, english.language_code = "🇬🇧 English", "en"
    await client.say("/start")
    await english.say("/start")
    await _draft(admin)
    await admin.press("🔗 Кнопки-ссылки")
    for label in ("🎮 Играть", "🎬 Купить видео"):
        await admin.press(label)
    await admin.press("✏️ Своя ссылка")
    await admin.say("Подробнее | https://example.com")
    await admin.press("Готово")
    await admin.press("🚀 Отправить всем (2)")
    await admin.press("Да, отправить")
    await _wait_for_report(admin)
    (ru,), (en,) = _copies(admin, USER_ID), _copies(admin, USER_ID + 1)
    assert isinstance(ru.reply_markup, InlineKeyboardMarkup)
    assert isinstance(en.reply_markup, InlineKeyboardMarkup)
    ru_rows, en_rows = ru.reply_markup.inline_keyboard, en.reply_markup.inline_keyboard
    assert [r[0].text for r in ru_rows] == ["🎮 Играть", "🎬 Купить видео", "Подробнее"]
    assert [r[0].text for r in en_rows] == ["🎮 Play", "🎬 Buy videos", "Подробнее"]
    for rows in (ru_rows, en_rows):
        assert rows[0][0].web_app is not None and rows[0][0].web_app.url == WEBAPP
        assert rows[1][0].callback_data == SysCb(name="videos").pack()
        assert rows[2][0].url == "https://example.com"


async def test_a_press_under_the_broadcast_opens_the_screen_as_usual(
    admin: Chatter, client: Chatter
) -> None:
    await client.say("/start")
    await _draft(admin)
    await admin.press("🔗 Кнопки-ссылки")
    for label in ("🎬 Купить видео", "💬 Поддержка", "🏠 В главное меню"):
        await admin.press(label)
    await admin.press("Готово")
    await admin.press("🚀 Отправить всем (1)")
    await admin.press("Да, отправить")
    await _wait_for_report(admin)
    (copy,) = _copies(admin, USER_ID)
    assert isinstance(copy.reply_markup, InlineKeyboardMarkup)
    videos, support, menu = (r[0].callback_data for r in copy.reply_markup.inline_keyboard)
    assert videos and support and menu
    await client.press_data(videos)
    assert client.text() == "Какое видео хочешь?"
    await client.press_data(support)
    assert "Напиши нашему менеджеру" in client.text()
    assert "Назад" in client.buttons()
    await client.press_data(menu)
    assert "Выбери раздел" in client.text()


async def _message_card(admin: Chatter, sessionmaker: async_sessionmaker, **fields) -> None:
    await make(sessionmaker, "Акция", title="Акция выходного дня", **fields)
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("🔁 Повторяющиеся")
    await admin.press("⏸ Акция")
    await admin.press("💬 Сообщение")
    await admin.press("1. 📝 Акция")


async def _saved(sessionmaker: async_sessionmaker) -> list[dict]:
    async with sessionmaker() as session:
        message = await session.scalar(select(RepeatMessage))
        assert message is not None
        return message.buttons


async def test_a_repeating_message_has_the_same_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _message_card(admin, sessionmaker, interval_minutes=60)
    assert "🔗 Кнопок под сообщением нет" in admin.text()
    await admin.press("🔗 Кнопки-ссылки")
    assert "Нажмите ещё раз, чтобы убрать" in admin.text()
    assert admin.buttons()[:8] == [*READY, "✏️ Своя ссылка", "Готово"]
    assert all(_styles(admin)[label] == "primary" for label in READY)
    await admin.press("💬 Поддержка")
    assert await _saved(sessionmaker) == [{"preset": "support"}]
    await admin.press("✏️ Своя ссылка")
    await admin.say("Сайт | https://example.com")
    assert await _saved(sessionmaker) == [
        {"preset": "support"},
        {"text": "Сайт", "url": "https://example.com"},
    ]
    await admin.press("✅ 💬 Поддержка")
    assert await _saved(sessionmaker) == [{"text": "Сайт", "url": "https://example.com"}]
    await admin.press("Готово")
    assert "🔗 Кнопки: Сайт" in admin.text()
    await admin.press("🔗 Кнопки-ссылки")
    await admin.press("🎮 Играть")
    await admin.press("Готово")
    assert "🔗 Кнопки: Сайт, 🎮 Играть" in admin.text()


async def test_a_row_saved_before_the_list_existed_is_still_shown_and_removable(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    old = [{"text": "Сайт", "url": "https://example.com"}]
    await _message_card(admin, sessionmaker, interval_minutes=60)
    async with sessionmaker() as session:
        message = await session.scalar(select(RepeatMessage))
        assert message is not None
        message.buttons = old
        await session.commit()
    await admin.press("✏️ Заменить сообщение")
    await admin.say("Акция")
    assert "🔗 Кнопки: Сайт" in admin.text()
    await admin.press("🔗 Кнопки-ссылки")
    assert "✅ 🔗 Сайт" in admin.buttons()
    await admin.press("✅ 🔗 Сайт")
    assert await _saved(sessionmaker) == []


async def test_the_example_for_the_admin_does_not_take_them_out_of_the_screen(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _message_card(admin, sessionmaker, interval_minutes=60)
    await admin.press("🔗 Кнопки-ссылки")
    await admin.press("🎬 Купить видео")
    await admin.press("🎮 Играть")
    await admin.press("Готово")
    await admin.press("⬅️ К сообщениям")
    await admin.press("👁 Прислать себе пример")
    (sent,) = [
        c for c in calls(admin.bot, SendMessage | SendRichMessage) if as_plain(c).text == "Акция"
    ]
    assert isinstance(sent.reply_markup, InlineKeyboardMarkup)
    first, second = (row[0] for row in sent.reply_markup.inline_keyboard)
    assert first.callback_data.startswith("noop") and first.text == "🎬 Купить видео"
    assert second.web_app is not None


async def test_a_repeating_send_labels_each_person_in_their_language_and_keeps_the_message(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await users(sessionmaker, {USER_ID: "ru", USER_ID + 1: "en", USER_ID + 2: None})
    bid = await make(sessionmaker, "Акция", interval_minutes=180)
    async with sessionmaker() as session:
        message = await session.scalar(select(RepeatMessage))
        assert message is not None
        message.buttons = [
            {"preset": "videos"},
            {"preset": "play"},
            {"text": "Сайт", "url": "https://x.io"},
        ]
        await session.commit()
    await switch_on(sessionmaker, bid)
    await tick(sessionmaker, bot)
    labels = {}
    for user_id in (USER_ID, USER_ID + 1, USER_ID + 2):
        (call,) = [c for c in calls(bot, SendMessage | SendRichMessage) if c.chat_id == user_id]
        assert isinstance(call.reply_markup, InlineKeyboardMarkup)
        labels[user_id] = [r[0].text for r in call.reply_markup.inline_keyboard]
    assert labels[USER_ID] == ["🎬 Купить видео", "🎮 Играть", "Сайт"] == labels[USER_ID + 2]
    assert labels[USER_ID + 1] == ["🎬 Buy videos", "🎮 Play", "Сайт"]
    # A press under it opens a screen as a new message, so the message itself stays in the chat.
    (message_id,) = sent_ids(bot, USER_ID)
    assert await SLOTS.pinned(USER_ID, message_id)
