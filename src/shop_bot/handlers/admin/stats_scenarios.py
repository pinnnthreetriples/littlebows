"""«🎬 Сценарии» of the statistics: how the newbies of the period (their run started in it) went
through each scenario (services/games/scenarios.py), the owner's switch of each one and its card
(scenario_card.py)."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from shop_bot.db.models.scenarios import NewbieScenario
from shop_bot.handlers.admin.admin_lists import period_in
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.stats import PERIODS, money, period_rows, span_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.scenarios import OfferRow, RunRow
from shop_bot.repos.stats import Money
from shop_bot.services.games import scenario_rules
from shop_bot.services.games.scenarios import LABELS
from shop_bot.services.render import BtnSpec, Rendered, Rows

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


def switch_row(scenario: NewbieScenario, period: str) -> list[BtnSpec]:
    action = "off" if scenario.enabled else "on"
    label = f"{'⏸ Выключить' if scenario.enabled else '▶️ Включить'} {scenario.title}"
    return [
        cb(label, adm(SCENARIOS, action, scenario.id, value=period)),
        cb("⚙️", adm("scn", "card", scenario.id)),
    ]


@section(SCENARIOS)
async def scenarios_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period = period_in(data.value)
    if data.action in ("on", "off"):
        await scenario_rules.switch(ctx.uow, data.item_id, data.action == "on")
        await ctx.uow.commit()
    now = datetime.now(UTC)
    span = span_of(period, now, ctx.config.tz)
    runs, offers = await ctx.uow.scenarios.runs(span), await ctx.uow.scenarios.offers(span)
    scenarios = await ctx.uow.scenarios.scenarios()
    naive = now.replace(tzinfo=None)
    blocks = [[f"🎬 Сценарии новичков 📅 {PERIODS[period]}"]]
    for n, scenario in enumerate(scenarios):
        mine = [r for r in runs if r.scenario_id == scenario.id]
        lines = block(n, scenario, progress(mine, len(scenario.steps), naive))
        if mine:
            lines += offer_lines([o for o in offers if o.scenario_id == scenario.id])
        blocks.append(lines)
    rows: Rows = [switch_row(s, period) for s in scenarios]
    rows += [
        [cb("➕ Новый сценарий", adm("scn", "new"))],
        *period_rows(lambda key: adm(SCENARIOS, value=key), period),
        [cb("🔄 Обновить", adm(SCENARIOS, value=period))],
        [cb("⬅️ Назад", adm("stats", value=period))],
    ]
    return panel("\n\n".join("\n".join(lines) for lines in blocks), rows)
