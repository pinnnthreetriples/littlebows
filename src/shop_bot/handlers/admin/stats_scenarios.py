"""The text and buttons of «🎬 Сценарии» of the statistics: how the newbies of the period (their
run started in it) went through each scenario (services/games/scenarios.py), the owner's switch
of each one and its card (scenario_card.py). The picture over it and the section are in
stats_scenarios_card.py."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from shop_bot.db.models.scenarios import NewbieScenario
from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.stats import PERIODS, money, period_rows
from shop_bot.keyboards.builder import cb
from shop_bot.repos.chests import ChestTotals
from shop_bot.repos.scenarios import OfferRow, RunRow
from shop_bot.repos.stats import Money
from shop_bot.services.games.scenarios import LABELS
from shop_bot.services.render import BtnSpec, Rows

SCENARIOS = "st_scn"
IDLE = timedelta(hours=24)  # no play for this long: the newbie dropped the scenario
MARKS = ("🅰", "🅱")


@dataclass(frozen=True)
class Progress:
    started: int
    reached: list[int]  # runs that played step 2, 3, … (index 0 is step 2)
    finished: int
    playing: int
    dropped: int


def progress(runs: list[RunRow], steps: int, now: datetime) -> Progress:
    """`now` is naive UTC, like the runs' times."""
    going = [r for r in runs if not r.finished]
    playing = sum(1 for r in going if now - r.last_play_at < IDLE)
    return Progress(
        started=len(runs),
        reached=[sum(1 for r in runs if r.step >= n) for n in range(2, steps + 1)],
        finished=len(runs) - len(going),
        playing=playing,
        dropped=len(going) - playing,
    )


def share(count: int, started: int) -> str:
    return f"{count} ({round(100 * count / started)}%)"


def offer_lines(offers: list[OfferRow]) -> list[str]:
    """«🎁 Оффер показан 52», «💳 Купили 9 (17%) · ⭐ 4310 💵 $12», «🏷 Скидку использовали 6»."""
    lines = [f"🎁 Оффер показан {len(offers)}"]
    if not offers:
        return lines
    bought = [o for o in offers if o.bought]
    paid = sum((o.money for o in bought), Money())
    return [
        *lines,
        f"💳 Купили {share(len(bought), len(offers))} · {money(paid)}",
        f"🏷 Скидку использовали {sum(1 for o in offers if o.used)}",
    ]


def block(n: int, scenario: NewbieScenario, found: Progress) -> list[str]:
    mark = MARKS[n] if n < len(MARKS) else "🔹"
    state = "включён" if scenario.enabled else "выключен"
    lines = [
        f"{mark} {scenario.title} · {state}",
        " → ".join(LABELS.get(str(step), str(step)) for step in scenario.steps),
        f"Начали {found.started}",
    ]
    if not found.started:
        return lines
    spins = [f"Спин {n}: {share(count, found.started)}" for n, count in enumerate(found.reached, 2)]
    if spins:
        lines.append(" · ".join(spins))
    lines += [
        f"🎬 Получили видео {share(found.finished, found.started)}",
        f"⏳ В процессе {found.playing} · 💤 Бросили {found.dropped}",
    ]
    return lines


def chest_lines(found: ChestTotals) -> list[str]:
    """The chests of the period (services/games/chests.py): how they ended, and the
    stars (before the prices in tries) and the tries the other videos took."""
    if not found.given:
        return []
    n = found.outcomes
    paid = " · ".join(
        f"{sign} {sum_}" for sign, sum_ in (("⭐", found.stars), ("🎟", found.tries)) if sum_
    )
    return [
        f"🧰 Сундуки {found.given}",
        f"1️⃣ Выбрали один {n.get('one', 0)} · ⏳ Время вышло {n.get('late', 0)}",
        f"🎁 Открыли все {n.get('all', 0)} · {paid or 0}",
        f"🔑 Продали за ключ {n.get('sell', 0)} · ⌛ Ждут выбора {n.get(None, 0)}",
    ]


def switch_row(scenario: NewbieScenario, period: str) -> list[BtnSpec]:
    action = "off" if scenario.enabled else "on"
    label = f"{'⏸ Выключить' if scenario.enabled else '▶️ Включить'} {scenario.title}"
    return [
        cb(label, adm(SCENARIOS, action, scenario.id, value=period)),
        cb("⚙️", adm("scn", "card", scenario.id)),
    ]


def head(period: str) -> str:
    return f"🎬 Сценарии новичков 📅 {PERIODS[period]}"


def scenarios_text(
    period: str,
    scenarios: list[NewbieScenario],
    runs: list[RunRow],
    offers: list[OfferRow],
    now: datetime,
    chests: ChestTotals | None = None,
) -> str:
    """The screen's text: a block per scenario, then the chests; `now` is naive UTC, like the
    runs' times."""
    blocks = [[head(period)]]
    for n, scenario in enumerate(scenarios):
        mine = [r for r in runs if r.scenario_id == scenario.id]
        lines = block(n, scenario, progress(mine, len(scenario.steps), now))
        if mine:
            lines += offer_lines([o for o in offers if o.scenario_id == scenario.id])
        blocks.append(lines)
    if chests is not None and chests.given:
        blocks.append(chest_lines(chests))
    return "\n\n".join("\n".join(lines) for lines in blocks)


def scenarios_rows(period: str, scenarios: list[NewbieScenario], look: BtnSpec) -> Rows:
    """A switch per scenario, «➕ Новый сценарий», the periods, «🔄 Обновить» with the picture
    switch, «⬅️ Назад»."""
    rows: Rows = [switch_row(s, period) for s in scenarios]
    return [
        *rows,
        [cb("➕ Новый сценарий", adm("scn", "new"))],
        *period_rows(lambda key: adm(SCENARIOS, value=key), period),
        [cb("🔄 Обновить", adm(SCENARIOS, value=period)), look],
        [cb("⬅️ Назад", adm("stats", value=period))],
    ]
