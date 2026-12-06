"""«📊 Статистика → 🎬 Сценарии → ⚙️»: a scenario's card, its name and steps picked button by
button, the copy, the delete, a new scenario, and the lock of a played one."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import assert_short
from tests.handlers.test_stats_scenarios import rows, seed_runs


async def open_list(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("🎬 Сценарии")


async def open_card(admin: Chatter, row: int) -> None:
    await open_list(admin)
    await admin.press_data(admin.markup().inline_keyboard[row][1].callback_data or "")


async def scenarios(maker: async_sessionmaker) -> list[tuple[str, list[str], bool]]:
    async with maker() as session:
        return [(s.title, s.steps, s.enabled) for s in await Uow(session).scenarios.scenarios()]


async def test_a_scenario_is_renamed_and_its_steps_picked(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await open_card(admin, 2)
    assert admin.text().splitlines() == [
        "🎬 Сценарий В",
        "+1 → +1 → 🎬",
        "Статус: выключен · Начали 0 · Видео 0",
    ]
    assert rows(admin)[:2] == [["✏️ Название", "🧩 Шаги"], ["📄 Копировать", "🗑 Удалить"]]
    await admin.press("✏️ Название")
    await admin.say("x" * 65)
    assert "от 1 до 64" in admin.text()
    await admin.say("Короткий")
    assert admin.text().startswith("🎬 Короткий")
    await admin.press("🧩 Шаги")
    assert "🎟 Попыток у игрока: 1" in admin.text()
    await admin.press("пусто")
    await admin.press("пусто")  # the newbie has no try left for it
    assert "На шаге 2 у игрока не останется попыток." in admin.alerts()[-1]
    await admin.press("↩️ Убрать шаг")
    await admin.press("+3")
    await admin.press("пусто")
    assert "+3 → пусто" in admin.text() and "Попыток у игрока: 2" in admin.text()
    assert_short(admin)
    await admin.press("🎬 Готово")
    assert admin.text().splitlines()[1] == "+3 → пусто → 🎬"
    assert (await scenarios(sessionmaker))[2] == ("Короткий", ["try3", "empty", "video"], False)


async def test_too_few_steps_are_refused(admin: Chatter) -> None:
    await open_card(admin, 2)
    await admin.press("🧩 Шаги")
    await admin.press("🎬 Готово")
    assert "Шагов должно быть от 2 до 8." in admin.alerts()[-1]
    for _ in range(7):
        await admin.press("+1")
    await admin.press("+1")
    assert "от 2 до 8" in admin.alerts()[-1]
    assert admin.text().count("+1") == 7


async def test_a_played_scenario_is_locked_but_copied(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_runs(sessionmaker)
    await open_card(admin, 0)
    assert "🔒 Есть статистика — можно только копировать" in admin.text()
    assert "Начали 4 · Видео 1" in admin.text()
    assert rows(admin)[0] == ["📄 Копировать"]
    await admin.press("📄 Копировать")
    assert admin.text().startswith("🎬 Сценарий А (копия)")
    assert "Статус: выключен" in admin.text()
    await admin.press("🗑 Удалить")
    assert admin.text() == "🗑 Удалить сценарий «Сценарий А (копия)»?"
    await admin.press("🗑 Да, удалить")
    assert [t for t, _, _ in await scenarios(sessionmaker)] == [
        "Сценарий А",
        "Сценарий Б",
        "Сценарий В",
    ]


async def test_a_new_scenario_and_the_switch_with_no_prize(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await open_list(admin)
    await admin.press("➕ Новый сценарий")
    await admin.say("Г")
    await admin.press("+1")
    await admin.press("🎬 Готово")
    assert admin.text().startswith("🎬 Г\n+1 → 🎬\nСтатус: выключен")
    assert (await scenarios(sessionmaker))[3] == ("Г", ["try1", "video"], False)
    await admin.press("⬅️ Назад")
    async with sessionmaker() as session:
        uow = Uow(session)
        for game in await uow.games.games():
            if game.kind == "wheel":
                game.enabled = True
                for p in await uow.games.prizes((await uow.games.main_tier(game.id)).id):
                    if p.tries_count == 1:
                        p.weight = 0  # shown at 0%: never forced
        await uow.commit()
    await admin.press("▶️ Включить Г")
    assert "нет приза «🎟 Попытка»" in admin.alerts()[-1]
    assert (await scenarios(sessionmaker))[3][2] is False
