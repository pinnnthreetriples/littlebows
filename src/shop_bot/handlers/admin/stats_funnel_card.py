"""«📈 Воронка» with its picture: how many came (with the change against the same time of the
period before), then the steps in three panels as on the screen — «Куда зашли», «Что сделали»
and «Потом» — each a bar of its share with the change in percentage points. The numbers are the
very ones of the text and the buttons (services/funnel.py)."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.admin_lists import period_in
from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.admin.stats import counted, previous_span
from shop_bot.handlers.admin.stats_funnel import (
    ACTIONS,
    EARLY,
    EMPTY,
    FUNNEL,
    KINDS,
    LATER,
    NO_ARROW,
    TITLES,
    WHERE,
    Tracking,
    funnel_rows,
    funnel_short,
    funnel_text,
    tracking_of,
)
from shop_bot.handlers.admin.stats_picture import Frame, counted_frame, dress, look_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.span import Span
from shop_bot.services.cards.model import Card, Hero, Line, Rank, Tile, change
from shop_bot.services.funnel import Cohort, Funnel, Step, delta, funnel
from shop_bot.services.render import Rendered

BADGE = "ВОРОНКА"
RETURN_NOTE = "вернулись — играли или платили"
CAME = "Пришли — нажали /start"
NAMES = {key: title.split(" ", 1)[1] for key, title in TITLES.items()}  # the emoji is not drawn
ROSE = ("nowhere", "block")  # the steps nobody wants more of: a rise of them is bad news
POINTS = " п.п."


def line_value(step: Step, came: int) -> str:
    """«84 · 70%», «40 из 120 · 33%» (only part of the people can be counted yet), «ещё рано»."""
    if not came:
        return EMPTY
    if step.percent is None:
        return EARLY
    of = f" из {step.base}" if step.base < came else ""
    return f"{step.count}{of} · {step.percent}%"


def line_of(step: Step, came: int, before: Funnel | None, tone: str) -> Line:
    shift = None
    if before is not None and step.key not in NO_ARROW:
        shift = delta(step, before.steps.get(step.key))
    share = step.count / step.base if step.base else 0.0
    bad = step.key in ROSE
    tone = "rose" if bad else tone
    return Line(NAMES[step.key], line_value(step, came), share, shift, tone, worse_up=bad)


def rank_of(
    title: str,
    keys: tuple[str, ...],
    found: Funnel,
    before: Funnel | None,
    note: str = "",
    tone: str = "gold",
) -> Rank:
    """A panel of steps; the returns are mint, as the bars of people by day."""
    lines = tuple(line_of(found.steps[key], found.came, before, tone) for key in keys)
    return Rank(title, lines, note=note, unit=POINTS)


def kinds_note(found: Funnel) -> str:
    """«видео 3 · доступ 1»: the payers by what they paid for."""
    return " · ".join(f"{KINDS[kind].split()[1]} {n}" for kind, n in found.paid_kinds.items())


def funnel_card(
    frame: Frame,
    found: Funnel,
    before: Funnel | None,
    came_before: int | None,
    tracking: Tracking | None,
) -> Card:
    """`came_before` is how many came in the period before until the same time into it."""
    compare = before if tracking is None or tracking.arrows else None
    since = f"с {tracking.since:%d.%m}" if tracking is not None and tracking.note else ""
    return frame.card(
        BADGE,
        (
            Hero(Tile(CAME, str(found.came), change(found.came, came_before))),
            rank_of("Куда зашли", WHERE, found, compare, since),
            rank_of("Что сделали", ACTIONS, found, before, kinds_note(found)),
            rank_of("Потом", LATER, found, before, RETURN_NOTE, tone="mint"),
        ),
    )


def came_until(cohort: Cohort | None, span: Span | None) -> int | None:
    """How many of the cohort came before the end of `span`: the period before, counted until
    the same time into it as now into this one."""
    if cohort is None or span is None:
        return None
    return sum(1 for joined in cohort.people if span.until is None or joined.at < span.until)


@section(FUNNEL)
async def funnel_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period, now, tz = period_in(data.value), datetime.now(UTC), ctx.config.tz
    today = now.astimezone(tz).date()
    span = await counted(ctx, period, now)
    previous = previous_span(period, now, tz, span.without)
    found = funnel(await ctx.uow.funnel.cohort(span), tz, today)
    old = None if previous is None else await ctx.uow.funnel.cohort(previous)
    before = None if old is None else funnel(old, tz, today)
    tracking = await tracking_of(ctx, span, previous)
    look = await look_of(ctx, data)
    screen = panel(
        funnel_text(period, found, before, tracking), funnel_rows(period, found, look.button)
    )
    frame = await counted_frame(ctx, period, now)

    async def card() -> Card:
        return funnel_card(frame, found, before, came_until(old, frame.before), tracking)

    return await dress(look, screen, card, funnel_short(period, found, before))
