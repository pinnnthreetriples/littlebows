"""«📈 Воронка» of the statistics: the new Telegram users of the period (they pressed /start in
it) and what they did from then until now, each step as people and a share of those who came,
with the change against the period before it (services/funnel.py counts it). A button per
step under the text opens the people behind it (stats_funnel_people.py)."""

from dataclasses import dataclass
from datetime import UTC, date, datetime

from shop_bot.handlers.admin.admin_lists import period_in
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.stats import PERIODS, period_rows, previous_span, span_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.span import Span
from shop_bot.services.funnel import Funnel, Step, delta, funnel, local_day
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.seed_data import VISITS_SINCE

FUNNEL = "st_fun"
PEOPLE = "st_fwho"  # the list of the people behind a step
TITLES = {
    "free": "🎮 Бесплатная попытка",
    "bonus": "🎁 Играли бонусными",
    "bought": "🎟 Играли купленными",
    "bill": "🧾 Открыли счёт",
    "paid": "💵 Оплатили",
    "day1": "🔁 Вернулись на след. день",
    "week": "📅 Вернулись за неделю",
    "block": "🚫 Заблокировали бота",
    "videos": "🎬 Купить видео",
    "games": "🍀 Зона удачи",
    "full_access": "💎 Полный доступ",
    "nowhere": "💤 Никуда",
}
SIGNS = {key: title.split()[0] for key, title in TITLES.items()}
# The buttons of the steps, as the screen groups them.
STEP_ROWS = (
    ("videos", "games", "full_access", "nowhere"),
    ("free", "bonus", "bought"),
    ("bill", "paid"),
    ("day1", "week", "block"),
)
# The steps grouped as the screen shows them; the payers' kinds follow «Оплатили».
ACTIONS = ("free", "bonus", "bought", "bill", "paid")
LATER = ("day1", "week", "block")
WHERE = ("videos", "games", "full_access", "nowhere")  # «Куда зашли»
KINDS = {
    "video": "🎬 видео",
    "full_access": "💎 доступ",
    "game_tries": "🍀 попытки",
    "premium": "💎 премиум",
}
NO_ARROW = ("block",)  # a state as of now, not a thing done: nothing to compare
COMPARED = {"today": "к вчера", "yday": "к позавчера", "d7": "к прошлым 7 дням"}
COMPARED["d30"] = "к прошлым 30 дням"
EMPTY = "—"
EARLY = "ещё рано"
HEAD_NOTE = "Пришли — нажали /start в этот период"
WHERE_HEAD = "Куда зашли"
BLOCK_NOTE = "🚫 — бот не смог им написать в последний раз"


@dataclass(frozen=True)
class Tracking:
    """When the visits began to be recorded (a shop date): `note` — the period began before it,
    so its visits are partial; `arrows` — the period before it began after it, so the visit
    lines can be compared with it."""

    since: date
    note: bool
    arrows: bool


def arrow(change: int | None) -> str:
    """«▲5», «▼2», «=»; nothing when there is nothing to compare."""
    if change is None:
        return ""
    if change == 0:
        return " ="
    return f" {'▲' if change > 0 else '▼'}{abs(change)}"


def value(step: Step, came: int) -> str:
    """«84 (70%)», «40 из 120 (33%)» (only part of the people can be counted yet), «ещё рано»."""
    if not came:
        return EMPTY
    if not step.base:
        return EARLY
    of = f" из {step.base}" if step.base < came else ""
    return f"{step.count}{of} ({step.percent}%)"


def step_line(step: Step, came: int, before: Funnel | None) -> str:
    change = None
    if before is not None and step.key not in NO_ARROW:
        change = delta(step, before.steps.get(step.key))
    return f"{TITLES[step.key]} {value(step, came)}{arrow(change)}"


def kinds_line(found: Funnel) -> str:
    """«   🎬 видео 9 💎 доступ 4 🍀 попытки 3»: the payers by what they paid for."""
    parts = [f"{KINDS[kind]} {count}" for kind, count in found.paid_kinds.items()]
    return "   " + " ".join(parts)


def legend(period: str, before: Funnel | None) -> list[str]:
    """What the arrows compare with (none when nobody came in the period before, as then
    there are no arrows) and what 🚫 knows."""
    compared = COMPARED.get(period) if before is not None and before.came else None
    lines = [f"▲▼ в п.п. {compared}, свежие пришедшие ещё дозревают"] if compared else []
    return [*lines, BLOCK_NOTE]


def where_lines(found: Funnel, before: Funnel | None, tracking: Tracking | None) -> list[str]:
    """«Куда зашли» with the section lines, and when the visits are partial since when."""
    compare = before if tracking is None or tracking.arrows else None
    lines = [step_line(found.steps[key], found.came, compare) for key in WHERE]
    note = tracking is not None and tracking.note
    return [WHERE_HEAD, *lines, *([f"Заходы считаются с {tracking.since:%d.%m}"] if note else [])]


def funnel_text(
    period: str, found: Funnel, before: Funnel | None, tracking: Tracking | None = None
) -> str:
    """The screen's text; `before` is the period before it (None for «Всего»)."""
    actions = [step_line(found.steps[key], found.came, before) for key in ACTIONS]
    if found.paid_kinds:
        actions.append(kinds_line(found))
    blocks = [
        [f"📈 Воронка Telegram 📅 {PERIODS[period]}", HEAD_NOTE],
        [f"👥 Пришли {found.came}"],
        where_lines(found, before, tracking),
        actions,
        [step_line(found.steps[key], found.came, before) for key in LATER],
        legend(period, before),
    ]
    return "\n\n".join("\n".join(block) for block in blocks)


def people_cb(period: str, step: str, code: str = "d", page: int = 1) -> str:
    """The list of the people behind a step: «yday.bill.n» is period, step, filter."""
    return adm(PEOPLE, "list", 0, page, f"{period}.{step}.{code}")


def step_rows(period: str, found: Funnel) -> Rows:
    """«🎮 84 🎁 30 🎟 3» and so on: each opens the people who did the step."""
    return [
        [cb(f"{SIGNS[key]} {found.steps[key].count}", people_cb(period, key)) for key in row]
        for row in STEP_ROWS
    ]


async def _tracking(ctx: Ctx, span: Span, previous: Span | None) -> Tracking | None:
    """None while the setting is missing: then no note, and the arrows as for other steps."""
    raw = await ctx.uow.settings.get(VISITS_SINCE)
    if not raw:
        return None
    since = datetime.fromisoformat(raw)
    began = previous is not None and previous.since is not None and previous.since >= since
    return Tracking(
        local_day(since, ctx.config.tz), span.since is None or span.since < since, began
    )


async def _count(ctx: Ctx, span: Span, now: datetime) -> Funnel:
    today = now.astimezone(ctx.config.tz).date()
    return funnel(await ctx.uow.funnel.cohort(span), ctx.config.tz, today)


@section(FUNNEL)
async def funnel_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period = period_in(data.value)
    now = datetime.now(UTC)
    span = span_of(period, now, ctx.config.tz)
    found = await _count(ctx, span, now)
    previous = previous_span(period, now, ctx.config.tz)
    before = None if previous is None else await _count(ctx, previous, now)
    rows = [
        *step_rows(period, found),
        *period_rows(lambda key: adm(FUNNEL, value=key), period),
        [cb("🔄 Обновить", adm(FUNNEL, value=period))],
        [cb("⬅️ Назад", adm("stats", value=period))],
    ]
    return panel(funnel_text(period, found, before, await _tracking(ctx, span, previous)), rows)
