"""«🎬 Сценарии» with its picture: how many newbies started a scenario (with the change against
the same time of the period before), then a panel per scenario — its spins as bars of those who
started, who got the video, the offer and who bought after it — and a row of who is still
playing, who dropped it and who used the discount. The numbers are those of the text."""

from datetime import UTC, datetime

from shop_bot.db.models.scenarios import NewbieScenario
from shop_bot.handlers.admin.admin_lists import period_in
from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.admin.stats_picture import Frame, counted_frame, dress, look_of, money_value
from shop_bot.handlers.admin.stats_scenarios import (
    SCENARIOS,
    Progress,
    head,
    progress,
    scenarios_rows,
    scenarios_text,
)
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.scenarios import OfferRow, RunRow
from shop_bot.repos.stats import Money
from shop_bot.services.cards.model import Block, Card, Hero, Line, Rank, Row, Tile, change, share
from shop_bot.services.games import scenario_rules
from shop_bot.services.games.scenarios import LABELS, VIDEO
from shop_bot.services.render import Rendered

BADGE = "СЦЕНАРИИ"
SHOWN = 4  # scenarios on the picture: a taller one would be too small to read in the chat
STARTED = "Начали сценарий"


def spin_label(n: int, step: str) -> str:
    """«Спин 2 · +3»: the spin and what it gives (the emoji is not drawn)."""
    prize = "видео" if step == VIDEO else LABELS.get(step, step)
    return f"Спин {n} · {prize}"


def part(count: int, whole: int) -> str:
    """«41 · 79%» of `whole`; the count alone when there is no whole."""
    if not whole:
        return str(count)
    return f"{count} · {round(100 * count / whole)}%"


def _offer_lines(offers: list[OfferRow], started: int) -> list[Line]:
    if not offers:
        return [Line("Оффер показан", "0", 0.0)]
    bought = [o for o in offers if o.bought]
    paid = sum((o.money for o in bought), Money())
    label = "Купили" if not bought else f"Купили · {money_value(paid)}"
    return [
        Line("Оффер показан", part(len(offers), started), share(len(offers), started)),
        Line(label, part(len(bought), len(offers)), share(len(bought), len(offers))),
    ]


def scenario_rank(scenario: NewbieScenario, found: Progress, offers: list[OfferRow]) -> Rank:
    """A scenario's panel: its spins (the last one is the video), the offer and who bought."""
    started, steps = found.started, [str(step) for step in scenario.steps]
    badge = ("ВКЛЮЧЁН", True) if scenario.enabled else ("ВЫКЛЮЧЕН", False)
    title = scenario.title
    if not started:
        lines = (Line("Начали", "0", 0.0),)
        return Rank(title, lines, badge=badge[0], badge_on=badge[1])
    spins = [Line(spin_label(1, steps[0]), str(started), 1.0)] if steps else []
    for n, count in enumerate(found.reached[: max(len(steps) - 2, 0)], 2):
        spins.append(Line(spin_label(n, steps[n - 1]), part(count, started), count / started))
    got = part(found.finished, started)
    video = Line("Получили видео", got, found.finished / started, tone="mint")
    lines = (*spins, video, *_offer_lines(offers, started))
    return Rank(title, lines, badge=badge[0], badge_on=badge[1])


def scenario_row(found: Progress, offers: list[OfferRow]) -> Row:
    used = sum(1 for offer in offers if offer.used)
    return Row(
        (
            Tile("В процессе", str(found.playing)),
            Tile("Бросили", str(found.dropped)),
            Tile("Скидку взяли", str(used)),
        )
    )


def shown(scenarios: list[NewbieScenario], runs: list[RunRow]) -> list[NewbieScenario]:
    """The scenarios on the picture: those someone started, then the switched-on ones."""
    started = {run.scenario_id for run in runs}
    ordered = [s for s in scenarios if s.id in started] + [
        s for s in scenarios if s.id not in started and s.enabled
    ]
    return ordered[:SHOWN]


def scenarios_card(
    frame: Frame,
    scenarios: list[NewbieScenario],
    found: tuple[list[RunRow], list[OfferRow], datetime],
    started_before: int | None,
) -> Card:
    """`found` is the runs and offers of the period and now (naive UTC)."""
    runs, offers, now = found
    blocks: list[Block] = [Hero(Tile(STARTED, str(len(runs)), change(len(runs), started_before)))]
    for scenario in shown(scenarios, runs):
        mine = [r for r in runs if r.scenario_id == scenario.id]
        its_offers = [o for o in offers if o.scenario_id == scenario.id]
        state = progress(mine, len(scenario.steps), now)
        blocks.append(scenario_rank(scenario, state, its_offers))
        if mine:
            blocks.append(scenario_row(state, its_offers))
    return frame.card(BADGE, tuple(blocks))


@section(SCENARIOS)
async def scenarios_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period = period_in(data.value)
    if data.action in ("on", "off"):
        await scenario_rules.switch(ctx.uow, data.item_id, data.action == "on")
        await ctx.uow.commit()
    now = datetime.now(UTC)
    frame = await counted_frame(ctx, period, now)
    repo, repo_chests = ctx.uow.scenarios, ctx.uow.chests
    runs, offers = await repo.runs(frame.span), await repo.offers(frame.span)
    scenarios = await repo.scenarios()
    naive = now.replace(tzinfo=None)
    look = await look_of(ctx, data)
    screen = panel(
        scenarios_text(
            period, scenarios, runs, offers, naive, await repo_chests.totals(frame.span)
        ),
        scenarios_rows(period, scenarios, look.button),
    )

    async def card() -> Card:
        before = None if frame.before is None else len(await repo.runs(frame.before))
        return scenarios_card(frame, scenarios, (runs, offers, naive), before)

    return await dress(look, screen, card, head(period))
