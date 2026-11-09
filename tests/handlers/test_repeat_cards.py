"""«🔁 Повторяющиеся» in the admin bot: the card of a broadcast and every control on it."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.repeat import RepeatBroadcast, RepeatMessage
from shop_bot.services import broadcast as pacing
from shop_bot.services.repeat import runner
from tests.handlers.harness import USER_ID, Chatter
from tests.unit.repeat_helpers import make, slots, texts_to, users


@pytest.fixture(autouse=True)
async def quiet(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[None]:
    monkeypatch.setattr(pacing, "SEND_DELAY", 0.0)
    runner.RUNNING.clear()
    yield
    await runner.drain()


async def _card(admin: Chatter, sessionmaker: async_sessionmaker, **fields) -> int:
    bid = await make(sessionmaker, "Акция", title="Акция выходного дня", **fields)
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("🔁 Повторяющиеся")
    return bid


async def test_list_shows_status_and_schedule_and_the_card_has_every_control(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _card(admin, sessionmaker, interval_minutes=180)
    await make(sessionmaker, "Вечер", title="Вечерняя", mode="daily", at_time="12:00", enabled=True)
    await admin.press("⬅️ К рассылке")
    assert "🔁 Повторяющиеся (1 включено)" in admin.buttons()
    await admin.press("🔁 Повторяющиеся")
    assert "⏸ Акция выходного дня — каждые 3 ч" in admin.buttons()
    assert "▶️ Вечерняя — каждый день в 12:00" in admin.buttons()
    await admin.press("⏸ Акция выходного дня")
    assert "⏸ На паузе: ничего не отправляется" in admin.text()
    assert "Каждые 3 ч, всем пользователям" in admin.text()
    assert "Сейчас выключена. После включения: первое сообщение уйдёт сразу" in admin.text()
    assert admin.buttons()[:8] == [
        "▶️ Включить",
        "📨 Отправить сейчас",
        "💬 Сообщение",
        "⏱ Когда",
        "⚙️ Дополнительно",
        "📊 Статистика",
        "🗑 Удалить",
        "⬅️ Назад",
    ]


async def test_pause_and_resume_move_the_next_send(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    bid = await _card(admin, sessionmaker, interval_minutes=180)
    await users(sessionmaker, {USER_ID: "ru"})
    await admin.press("⏸ Акция")
    await admin.press("▶️ Включить")
    assert "▶️ Включена" in admin.text() and "⏭ Следующая отправка:" in admin.text()
    assert "Включена: первое сообщение уходит сейчас" in " ".join(admin.alerts())
    await runner.drain()
    assert texts_to(admin.bot, USER_ID) == ["Акция"]
    assert (await slots(sessionmaker, bid))[""].next_run_at is not None
    await admin.press("⏸ Пауза")
    assert "⏸ На паузе" in admin.text() and "▶️ Включить" in admin.buttons()
    assert (await slots(sessionmaker, bid))[""].next_run_at is None


async def test_daily_mode_weekdays_time_and_a_time_for_a_language(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    bid = await _card(admin, sessionmaker)
    await admin.press("⏸ Акция")
    await admin.press("⏱ Когда")
    await admin.press("📅 В заданное время")
    assert "Каждый день в 12:00 по времени магазина (Europe/Moscow)" in admin.text()
    assert "✅ пн" in " ".join(admin.buttons())
    await admin.press("✅ сб")  # not needed on weekends
    await admin.press("✅ вс")
    assert "По будням в 12:00" in admin.text()
    await admin.press("🕒 Время")
    await admin.say("25:00")
    await admin.say("9:30")
    assert "По будням в 09:30" in admin.text()
    await admin.press("🌍 Другое время для языков")
    await admin.press("🇩🇪 Deutsch")
    await admin.say("10:15")
    assert "🇩🇪 Deutsch — 10:15" in admin.buttons()
    await admin.press("⬅️ Назад")
    assert "🇩🇪 в 10:15" in admin.text()
    async with sessionmaker() as session:
        found = await session.get(RepeatBroadcast, bid)
        assert found is not None
        assert (found.mode, found.weekdays, found.at_time) == ("daily", [0, 1, 2, 3, 4], "09:30")
        assert found.lang_times == {"de": "10:15"}
    assert sorted(await slots(sessionmaker, bid)) == ["", "de"]


async def test_the_last_weekday_cannot_be_switched_off(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _card(admin, sessionmaker, mode="daily", weekdays=[2])
    await admin.press("⏸ Акция")
    await admin.press("⏱ Когда")
    await admin.press("✅ ср")
    assert "хотя бы один день" in " ".join(admin.alerts())
    assert "✅ ср" in admin.buttons()


async def test_send_now_asks_first_and_leaves_the_schedule_alone(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _card(admin, sessionmaker, interval_minutes=60, enabled=True)
    await users(sessionmaker, {USER_ID: "ru", USER_ID + 1: "en"})
    await admin.press("▶️ Акция")
    await admin.press("📨 Отправить сейчас")
    assert "всем (2)" in admin.text() and "Расписание не изменится" in admin.text()
    await admin.press("Нет")
    assert "▶️ Включена" in admin.text() and texts_to(admin.bot, USER_ID) == []
    await admin.press("📨 Отправить сейчас")
    await admin.press("Да, отправить")
    await runner.drain()
    assert texts_to(admin.bot, USER_ID) == ["Акция"] == texts_to(admin.bot, USER_ID + 1)
    assert "Отправка началась" in " ".join(admin.alerts())
    await admin.press("📊 Статистика")
    assert "Отправок: 1 · доставлено: 2" in admin.text()


async def test_messages_are_added_replaced_and_removed_with_a_question(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _card(admin, sessionmaker)
    await admin.press("⏸ Акция")
    await admin.press("💬 Сообщение")
    assert "Оно одно" in admin.text()
    await admin.press("➕ Добавить сообщение")
    await admin.say("Вторая")
    await admin.press("⬅️ К сообщениям")
    assert "Их 2: они уходят по очереди" in admin.text()
    await admin.press("2. 📝 Вторая")
    await admin.press("✏️ Заменить сообщение")
    await admin.say("Вторая, исправленная")
    assert "Вторая, исправленная" in admin.text()
    await admin.press("🌐 Текст на другом языке")
    await admin.press("🇫🇷 Français")
    await admin.say("Deuxième")
    assert "🇫🇷" in admin.text()
    await admin.press("🔗 Кнопки-ссылки")
    await admin.press("✏️ Своя ссылка")
    await admin.say("Сайт | https://example.com")
    await admin.press("Готово")
    assert "🔗 Кнопки: Сайт" in admin.text()
    await admin.press("🗑 Убрать это сообщение")
    assert "Убрать сообщение" in admin.text()
    await admin.press("Нет")
    await admin.press("🗑 Убрать это сообщение")
    await admin.press("Да, убрать")
    assert "Оно одно" in admin.text()
    assert "🗑 Убрать это сообщение" not in admin.buttons()
    async with sessionmaker() as session:
        (left,) = (await session.scalars(select(RepeatMessage))).all()
    assert left.text == "Акция"


async def test_extras_title_end_date_and_delete_with_confirmation(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    bid = await _card(admin, sessionmaker)
    await admin.press("⏸ Акция")
    await admin.press("⚙️ Дополнительно")
    await admin.press("✏️ Название")
    await admin.say("Новое имя")
    assert "✏️ Название: Новое имя" in admin.buttons()
    await admin.press("⬅️ Назад")
    assert "🔁 «Новое имя»" in admin.text()
    await admin.press("🗑 Удалить")
    assert "Удалить рассылку «Новое имя»?" in admin.text()
    await admin.press("Нет")
    await admin.press("🗑 Удалить")
    await admin.press("Да, удалить")
    assert "Рассылок: 0" in admin.text()
    async with sessionmaker() as session:
        assert await session.get(RepeatBroadcast, bid) is None
        assert await session.scalar(select(RepeatMessage)) is None
    assert await slots(sessionmaker, bid) == {}
