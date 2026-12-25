"""The rules of editing a newbies' scenario (services/games/scenario_rules.py): the steps, the
name, the scenarios somebody played, the copy, the prizes a scenario needs to be switched on, and
a newbie who plays a scenario after it was edited."""

from datetime import datetime

import pytest

from shop_bot.db.models.scenarios import NewbieRun
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor
from shop_bot.services.games import scenario_rules as rules
from tests.unit.test_scenarios_play import outcome, setup, spin

A = ["try1", "try3", "empty", "empty", "video"]


@pytest.mark.parametrize(
    ("steps", "found"),
    [
        (A, None),
        (["try1", "video"], None),
        (["try3", "empty", "empty", "video"], None),
        (["try1"] * 7 + ["video"], None),
        (["video"], "Шагов должно быть от 2 до 8."),
        (["try1"] * 8 + ["video"], "Шагов должно быть от 2 до 8."),
        ([], "Шагов должно быть от 2 до 8."),
        (["try1", "empty"], "Видео — ровно один шаг, последний."),
        (["video", "try1"], "Видео — ровно один шаг, последний."),
        (["try1", "video", "video"], "Видео — ровно один шаг, последний."),
        (["empty", "video"], "На шаге 2 у игрока не останется попыток."),
        (["try1", "empty", "empty", "video"], "На шаге 3 у игрока не останется попыток."),
        (["try1", "bonus", "video"], "Неизвестный шаг."),
        ("try1,video", "Неизвестный шаг."),
    ],
)
def test_the_steps_rules(steps: object, found: str | None) -> None:
    assert rules.problem(steps) == found


@pytest.mark.parametrize("title", ["", "   ", "x" * 65, None, 5])
async def test_a_name_is_1_to_64_characters(uow: Uow, title: object) -> None:
    with pytest.raises(Notice, match="от 1 до 64"):
        await rules.create(uow, title, A)


async def _played(uow: Uow, scenario_id: int) -> None:
    now = datetime(2026, 11, 6)
    uow.add(User(id=77, first_name="n"))
    uow.add(NewbieRun(user_id=77, scenario_id=scenario_id, started_at=now, last_play_at=now))
    await uow.flush()


async def test_a_played_scenario_is_only_copied_and_switched(uow: Uow) -> None:
    first = (await uow.scenarios.scenarios())[0]
    await _played(uow, first.id)
    with pytest.raises(Notice, match="только копировать"):
        await rules.update(uow, first.id, title="Другое")
    with pytest.raises(Notice, match="только копировать"):
        await rules.update(uow, first.id, steps=["try1", "video"])
    with pytest.raises(Notice, match="только копировать"):
        await rules.delete(uow, first.id)
    assert (first.title, first.steps) == ("Сценарий А", A)
    await rules.switch(uow, first.id, False)
    assert not first.enabled
    twin = await rules.copy(uow, first.id)
    assert (twin.title, twin.steps, twin.enabled) == ("Сценарий А (копия)", A, False)
    await rules.update(uow, twin.id, title="А2", steps=["try3", "video"])
    assert (twin.title, twin.steps) == ("А2", ["try3", "video"])
    await rules.delete(uow, twin.id)
    assert await uow.scenarios.scenario(twin.id) is None


async def test_a_copy_of_a_long_name_stays_within_64(uow: Uow) -> None:
    long = await rules.create(uow, "я" * 64, A)
    twin = await rules.copy(uow, long.id)
    assert len(twin.title) == 64 and twin.title.endswith(" (копия)")


async def test_a_new_scenario_is_off_and_checked(uow: Uow) -> None:
    made = await rules.create(uow, "  Новый  ", ["try1", "video"])
    assert (made.title, made.enabled) == ("Новый", False)
    with pytest.raises(Notice, match="На шаге 2"):
        await rules.create(uow, "Плохой", ["empty", "video"])


async def _drop_tries3(uow: Uow) -> None:
    """The prizes of every game lose their «+3» (the scenarios using it go off first, as the
    editor wants)."""
    for scenario in await uow.scenarios.scenarios():
        await rules.switch(uow, scenario.id, False)
    tier = await uow.games.main_tier()
    three = next(p for p in await uow.games.prizes(tier.id) if p.tries_count == 3)
    await editor.delete_prize(uow, three)


async def test_switching_on_needs_the_prizes_while_a_game_is_on(uow: Uow) -> None:
    await _drop_tries3(uow)
    for game in await uow.games.games():
        game.enabled = game.kind == "mines"  # any game draws from the same prizes
    a, b, c = await uow.scenarios.scenarios()
    with pytest.raises(Notice, match="в призах игр нет приза «🎟 Попытки ×3»"):
        await rules.switch(uow, a.id, True)
    assert not a.enabled
    await rules.switch(uow, c.id, True)  # +1 only: the prizes still have it
    assert c.enabled
    with pytest.raises(Notice, match="нет приза"):
        await rules.update(uow, c.id, steps=["try3", "video"])  # an enabled one stays playable
    assert c.steps == ["try1", "try1", "video"]
    await rules.update(uow, b.id, steps=["try1", "video"])  # an off one is the owner's draft
    for game in await uow.games.games():
        game.enabled = False
    await rules.switch(uow, a.id, True)  # no game is on: nothing to play it in yet
    assert a.enabled


async def test_a_newbie_plays_the_scenario_as_it_was_edited(uow: Uow) -> None:
    await setup(uow, only=("Сценарий В",))
    c = (await uow.scenarios.scenarios())[2]
    await rules.update(uow, c.id, steps=["try3", "empty", "try1", "video"])
    await uow.commit()
    got = [outcome(await spin(uow, "wheel", f"r{n}", seed=n)) for n in range(4)]
    assert got == ["try3", "empty", "try1", "video"]
