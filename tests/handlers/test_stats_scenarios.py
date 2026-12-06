"""«📊 Статистика → 🎬 Сценарии»: each scenario's newbies step by step, the owner's switch, and the
🎁 marks of the beginners' order."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.scenarios import NewbieRun
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import assert_short, earlier_today
from tests.unit.starter_fakes import STARTER, setup

A_BLOCK = """🅰 Сценарий А · включён
+1 → +3 → пусто → пусто → 🎬
Начали 4
Спин 2: 3 (75%) · Спин 3: 2 (50%) · Спин 4: 1 (25%) · Спин 5: 1 (25%)
🎬 Получили видео 1 (25%)
⏳ В процессе 1 · 💤 Бросили 2"""


def rows(chat: Chatter) -> list[list[str]]:
    return [[b.text for b in row] for row in chat.markup().inline_keyboard]


async def seed_runs(maker: async_sessionmaker) -> None:
    """Scenario А: one finished, one playing now, two who stopped a day and more ago."""
    now = datetime.now(UTC).replace(tzinfo=None)
    async with maker() as session:
        uow = Uow(session)
        scenario = (await uow.scenarios.scenarios())[0]
        runs = ((5, now, now), (3, now, None), (2, now - timedelta(days=2), None))
        runs += ((1, now - timedelta(hours=25), None),)
        for uid, (step, last, done) in enumerate(runs, start=501):
            uow.add(User(id=uid, first_name="n"))
            uow.add(
                NewbieRun(
                    user_id=uid,
                    scenario_id=scenario.id,
                    step=step,
                    started_at=earlier_today(),
                    last_play_at=last,
                    finished_at=done,
                )
            )
        await uow.commit()


async def test_the_screen_shows_each_scenario_and_switches_it(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_runs(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("🎬 Сценарии")
    text = admin.text()
    assert text.startswith("🎬 Сценарии новичков 📅 Сегодня")
    assert A_BLOCK in text
    assert "🅱 Сценарий Б · включён\n+3 → пусто → пусто → 🎬\nНачали 0" in text
    assert "🔹 Сценарий В · выключен" in text
    assert rows(admin)[:4] == [
        ["⏸ Выключить Сценарий А", "⚙️"],
        ["⏸ Выключить Сценарий Б", "⚙️"],
        ["▶️ Включить Сценарий В", "⚙️"],
        ["➕ Новый сценарий"],
    ]
    assert_short(admin)
    await admin.press("▶️ Включить Сценарий В")
    assert "🔹 Сценарий В · включён" in admin.text()
    await admin.press("⏸ Выключить Сценарий А")
    assert "🅰 Сценарий А · выключен" in admin.text()
    async with sessionmaker() as session:
        enabled = [s.enabled for s in await Uow(session).scenarios.scenarios()]
    assert enabled == [False, True, True]
    await admin.press("Вчера")
    assert "📅 Вчера" in admin.text() and "Начали 0" in admin.text()
    await admin.press("⬅️ Назад")
    assert "👇 Подробности 📅 Вчера" in admin.text()


async def test_the_gift_marks_are_set_from_the_order(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🌱 Новичкам")
    await admin.press("📋 Порядок")
    await admin.press("🎁 Видео за сценарий новичка")
    assert "Отмечено: 0 из 6" in admin.text()
    first = rows(admin)[0][0]
    assert first.startswith("▫️ 1. Пост №3")
    await admin.press(first)
    assert "Отмечено: 1 из 6" in admin.text() and rows(admin)[0][0].startswith("🎁 1.")
    async with sessionmaker() as session:
        assert [v.url for v in await Uow(session).video_starter.gifts()] == STARTER[:1]
    await admin.press(rows(admin)[0][0])
    assert "Отмечено: 0 из 6" in admin.text()
    assert_short(admin)
    await admin.press("⬅️ К порядку")
    assert "📋 Порядок выдачи" in admin.text()
