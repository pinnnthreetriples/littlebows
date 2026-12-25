"""Editing the newbies' scenarios: what the bot's «🎬 Сценарии» and the Mini App's editor both do.

The rules live here, so the two cannot disagree. A scenario is 2 to 8 steps of «+1», «+3»,
«пусто», ending with its one video; a newbie starts with 1 try, every step spends one and «+1» /
«+3» give 1 / 3, so before each step at least one is left. A scenario somebody has played (it has
runs) keeps its steps and its name for the statistics: it is only copied and switched. A scenario
is switched on, while a game is on, only when the prizes every game shares have a prize for each
of its steps of tries (services/games/scenarios.py forces that prize)."""

from shop_bot.db.models.scenarios import NewbieScenario
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.games.prize import prize_name
from shop_bot.services.games.scenarios import EMPTY, KINDS, LABELS, TRY1, TRY3, VIDEO, prize_for

MIN_STEPS, MAX_STEPS = 2, 8
TITLE_MAX = 64
COPY = " (копия)"
STEPS = (TRY1, TRY3, EMPTY, VIDEO)
LOCKED = "У сценария есть статистика: его можно только копировать."
NOT_FOUND = "Сценарий не найден."


def no_tries_at(steps: list[str]) -> int | None:
    """The step (from 1) before which the newbie has no try left; None when there is always one."""
    left = 1
    for n, step in enumerate(steps, start=1):
        if left < 1:
            return n
        left += KINDS.get(step, (0, 0))[1] - 1
    return None


def problem(steps: object) -> str | None:
    """What is wrong with the steps, in one short line; None when they are a scenario."""
    if not isinstance(steps, list) or any(s not in STEPS for s in steps):
        return "Неизвестный шаг."
    if not MIN_STEPS <= len(steps) <= MAX_STEPS:
        return f"Шагов должно быть от {MIN_STEPS} до {MAX_STEPS}."
    if steps.count(VIDEO) != 1 or steps[-1] != VIDEO:
        return "Видео — ровно один шаг, последний."
    at = no_tries_at(steps)
    return f"На шаге {at} у игрока не останется попыток." if at else None


def checked_steps(steps: object) -> list[str]:
    found = problem(steps)
    if found or not isinstance(steps, list):
        raise Notice(found or "Неизвестный шаг.")
    return [str(step) for step in steps]


def checked_title(title: object) -> str:
    text = title.strip() if isinstance(title, str) else ""
    if not text or len(text) > TITLE_MAX:
        raise Notice(f"Название — от 1 до {TITLE_MAX} символов.")
    return text


async def scenario_of(uow: Uow, scenario_id: int) -> NewbieScenario:
    scenario = await uow.scenarios.scenario(scenario_id)
    if scenario is None:
        raise Notice(NOT_FOUND)
    return scenario


async def editable(uow: Uow, scenario_id: int) -> NewbieScenario:
    """The scenario, when nobody has played it yet."""
    scenario = await scenario_of(uow, scenario_id)
    if await uow.scenarios.has_runs(scenario.id):
        raise Notice(LOCKED)
    return scenario


async def missing_prize(uow: Uow, steps: list[str]) -> str | None:
    """Why the steps cannot be played while a game is on: the prizes of every game have no prize
    of one of them."""
    if not await uow.games.games(only_enabled=True):
        return None
    prizes = [
        p
        for tier in await uow.games.tiers(only_enabled=True)
        for p in await uow.games.prizes(tier.id)
    ]
    for step in (TRY1, TRY3):
        if step in steps and prize_for(prizes, step) is None:
            return f"Нельзя включить: в призах игр нет приза «{prize_name(0, KINDS[step][1])}»."
    return None


def _steps_text(steps: list[str]) -> str:
    return " → ".join(LABELS.get(step, step) for step in steps)


async def _added(uow: Uow, title: str, steps: list[str]) -> NewbieScenario:
    scenario = await uow.scenarios.add_scenario(title, steps, False)
    admin_journal.note(uow, uow.actor, "scenario_add", f"«{title}»", after=_steps_text(steps))
    return scenario


async def create(uow: Uow, title: object, steps: object) -> NewbieScenario:
    """A new scenario, switched off."""
    return await _added(uow, checked_title(title), checked_steps(steps))


async def update(
    uow: Uow, scenario_id: int, title: object = None, steps: object = None
) -> NewbieScenario:
    """New name and/or steps of a scenario nobody has played; an enabled one keeps playable."""
    scenario = await editable(uow, scenario_id)
    new_title = checked_title(title) if title is not None else scenario.title
    new_steps = checked_steps(steps) if steps is not None else list(scenario.steps)
    if scenario.enabled and (missing := await missing_prize(uow, new_steps)):
        raise Notice(missing)
    before = f"«{scenario.title}»: {_steps_text(list(scenario.steps))}"
    after = f"«{new_title}»: {_steps_text(new_steps)}"
    admin_journal.changed(uow, uow.actor, "scenario_edit", f"«{scenario.title}»", before, after)
    scenario.title, scenario.steps = new_title, new_steps
    await uow.flush()
    return scenario


async def delete(uow: Uow, scenario_id: int) -> None:
    scenario = await editable(uow, scenario_id)
    title = scenario.title
    await uow.scenarios.delete_scenario(scenario.id)
    admin_journal.note(uow, uow.actor, "scenario_delete", f"«{title}»")


async def copy(uow: Uow, scenario_id: int) -> NewbieScenario:
    """A switched-off copy «… (копия)» that can be edited."""
    scenario = await scenario_of(uow, scenario_id)
    title = scenario.title[: TITLE_MAX - len(COPY)] + COPY
    return await _added(uow, title, list(scenario.steps))


async def switch(uow: Uow, scenario_id: int, enabled: bool) -> NewbieScenario:
    scenario = await scenario_of(uow, scenario_id)
    if enabled and (missing := await missing_prize(uow, list(scenario.steps))):
        raise Notice(missing)
    if scenario.enabled != enabled:
        states = ("выключен", "включён") if enabled else ("включён", "выключен")
        admin_journal.note(uow, uow.actor, "scenario_edit", f"«{scenario.title}»", *states)
    scenario.enabled = enabled
    await uow.flush()
    return scenario


async def scenarios_json(uow: Uow) -> list[dict[str, object]]:
    """The scenarios as the Mini App's editor shows them: id, title, steps, enabled, started and
    finished (runs of all time), locked (somebody played it: only copied and switched)."""
    totals = await uow.scenarios.totals()
    found: list[dict[str, object]] = []
    for scenario in await uow.scenarios.scenarios():
        started, finished = totals.get(scenario.id, (0, 0))
        found.append(
            {
                "id": scenario.id,
                "title": scenario.title,
                "steps": list(scenario.steps),
                "enabled": scenario.enabled,
                "started": started,
                "finished": finished,
                "locked": started > 0,
            }
        )
    return found
