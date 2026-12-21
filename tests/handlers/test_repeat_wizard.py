"""«🔁 Повторяющиеся» in the admin bot: the four-step wizard, from the menu to a running broadcast."""

from datetime import date, datetime, timedelta

import pytest
from aiogram.methods import SendMessage, SendPhoto, SendRichMessage
from aiogram.types import Chat, Message, Video
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.repeat import RepeatBroadcast, RepeatMessage
from shop_bot.services import broadcast as pacing
from shop_bot.services.repeat import runner
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter
from tests.unit.repeat_helpers import calls, texts_to, users


@pytest.fixture(autouse=True)
def fast(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pacing, "SEND_DELAY", 0.0)
    runner.RUNNING.clear()


async def _open_list(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("🔁 Повторяющиеся")


async def _broadcast(sessionmaker: async_sessionmaker) -> RepeatBroadcast:
    async with sessionmaker() as session:
        found = await session.scalar(select(RepeatBroadcast))
        assert found is not None
        return found


async def test_the_menu_shows_how_many_are_running_and_explains_the_section(
    admin: Chatter,
) -> None:
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    assert "🔁 Повторяющиеся (0 включено)" in admin.buttons()
    assert "снова и снова" in admin.text()
    await admin.press("🔁 Повторяющиеся")
    assert "Рассылок: 0, включено: 0" in admin.text()
    assert admin.buttons()[:2] == ["➕ Новая рассылка", "⬅️ К рассылке"]
    await admin.press("⬅️ К рассылке")
    assert "📨 Разовая рассылка" in admin.buttons()


async def test_four_steps_from_the_message_to_a_running_broadcast(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await users(sessionmaker, {USER_ID: "ru"})
    await _open_list(admin)
    await admin.press("➕ Новая рассылка")
    assert "Шаг 1 из 4" in admin.text() and "Отмена" in admin.buttons()
    await admin.say("Акция выходного дня\nСкидка 20% на всё")
    assert "Шаг 1 из 4" in admin.text() and "Скидка 20% на всё" in admin.text()
    await admin.press("🔗 Кнопки-ссылки")
    await admin.press("✏️ Своя ссылка")
    await admin.say("не ссылка")  # a question with an example is repeated, not dropped
    await admin.say("Скидка | https://example.com/sale")
    await admin.press("Готово")
    assert "🔗 Кнопки: Скидка" in admin.text()
    await admin.press("🌐 Перевести автоматически")
    await admin.press("Дальше: когда слать")
    assert "Шаг 2 из 4" in admin.text() and "Каждые 3 ч" in admin.text()
    assert "первое сообщение уйдёт сразу" in admin.text()
    await admin.press("⏱ Интервал")
    await admin.say("пять минут")
    await admin.say("5м")
    assert "Каждые 5 мин" in admin.text() and "похоже на спам" in admin.text()
    await admin.press("Дальше: дополнительно")
    assert "Шаг 3 из 4" in admin.text() and "удаляется" in admin.text()
    await admin.press("🗑 Удалять прошлое")
    assert "остаётся в чате" in admin.text()
    await admin.press("📅 Остановить после даты")
    await admin.say("вчера")
    await admin.say((date.today() + timedelta(days=30)).strftime("%d.%m.%Y"))
    assert "Остановится сама после" in admin.text()
    await admin.press("Дальше: проверка")
    assert "Шаг 4 из 4" in admin.text() and "Каждые 5 мин, всем, первая — сразу." in admin.text()
    await admin.press("👁 Прислать себе пример")
    assert "Пример отправлен" in " ".join(admin.alerts())
    assert "Акция выходного дня\nСкидка 20% на всё" in texts_to(admin.bot, ADMIN_ID)
    await admin.press("▶️ Включить")
    assert "▶️ Включена" in admin.text() and "Каждые 5 мин" in admin.text()
    await runner.drain()  # the first message goes out at once, not at the next tick
    assert texts_to(admin.bot, USER_ID) == ["Акция выходного дня\nСкидка 20% на всё"]
    sent = [c for c in calls(admin.bot, SendMessage | SendRichMessage) if c.chat_id == USER_ID][0]
    assert sent.reply_markup is not None
    broadcast = await _broadcast(sessionmaker)
    assert (broadcast.enabled, broadcast.step, broadcast.interval_minutes) == (True, 0, 5)
    assert broadcast.delete_previous is False and broadcast.until_date is not None
    async with sessionmaker() as session:
        message = await session.scalar(select(RepeatMessage))
        assert message is not None
        assert message.buttons == [{"text": "Скидка", "url": "https://example.com/sale"}]
        assert message.variants["de"]["text"].startswith("de: Акция")


async def test_photo_and_video_messages_are_stored_with_their_file_ids(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_list(admin)
    await admin.press("➕ Новая рассылка")
    await admin.send_photo("PHOTO-ID")
    assert "Фото с подписью" in admin.text()
    await admin.press("➕ Добавить ещё сообщение")
    video = Message(
        message_id=1,
        date=datetime.now(),
        chat=Chat(id=ADMIN_ID, type="private"),
        from_user=admin._user(),
        video=Video(file_id="VIDEO-ID", file_unique_id="v", width=1, height=1, duration=1),
        caption="Ролик",
    )
    await admin._feed(message=video)
    assert "Видео с подписью" in admin.text()
    await admin.press("⬅️ К сообщениям")
    assert "Их 2: они уходят по очереди" in admin.text()
    async with sessionmaker() as session:
        found = (await session.scalars(select(RepeatMessage).order_by(RepeatMessage.pos))).all()
    assert [(m.kind, m.file_id, m.text) for m in found] == [
        ("photo", "PHOTO-ID", ""),
        ("video", "VIDEO-ID", "Ролик"),
    ]
    await admin.press("👁 Прислать себе пример")
    assert calls(admin.bot, SendPhoto)[0].photo == "PHOTO-ID"


async def test_cancel_throws_the_draft_away_and_an_unfinished_one_can_be_continued(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_list(admin)
    await admin.press("➕ Новая рассылка")
    await admin.say("Черновик")
    await admin.press("Дальше: когда слать")
    await admin.press("⬅️ Назад")
    assert "Шаг 1 из 4" in admin.text()
    await admin.press("Дальше: когда слать")
    await admin.press("Дальше: дополнительно")
    await _open_list(admin)
    assert "📝 Черновик — не закончена" in admin.buttons()
    await admin.press("📝 Черновик")
    assert "Шаг 3 из 4" in admin.text()  # right where it was left
    await admin.press("Отмена")
    assert "Рассылок: 0" in admin.text()
    async with sessionmaker() as session:
        assert await session.scalar(select(RepeatBroadcast)) is None
        assert await session.scalar(select(RepeatMessage)) is None


async def test_a_too_long_or_empty_message_is_refused_with_a_hint(admin: Chatter) -> None:
    await _open_list(admin)
    await admin.press("➕ Новая рассылка")
    await admin.say("я" * 4097)
    assert "Слишком длинно" in admin.text()
    await admin.say("/admin")  # leaving the question
    assert "Админка" in admin.text()
