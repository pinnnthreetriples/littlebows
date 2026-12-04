"""«📈 Воронка» of the statistics: the new Telegram users of the period (they pressed /start in
it) and what they did from then until now, each step as people and a share of those who came,
with the change against the period before it (services/funnel.py counts it)."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.admin_lists import period_in
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.stats import PERIODS, period_rows, previous_span, span_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.span import Span
from shop_bot.services.funnel import Funnel, Step, delta, funnel
from shop_bot.services.render import Rendered

FUNNEL = "st_fun"
TITLES = {
    "free": "🎮 Бесплатная попытка",
    "bonus": "🎁 Играли бонусными",
    "bought": "🎟 Играли купленными",
    "bill": "🧾 Открыли счёт",
    "paid": "💵 Оплатили",
    "day1": "🔁 Вернулись на след. день",
    "week": "📅 Вернулись за неделю",
    "block": "🚫 Заблокировали бота",
}
# The steps grouped as the screen shows them; the payers' kinds follow «Оплатили».
ACTIONS = ("free", "bonus", "bought", "bill", "paid")
LATER = ("day1", "week", "block")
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
BLOCK_NOTE = "🚫 — бот не смог им написать в последний раз"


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


def funnel_text(period: str, found: Funnel, before: Funnel | None) -> str:
    """The screen's text; `before` is the period before it (None for «Всего»)."""
    actions = [step_line(found.steps[key], found.came, before) for key in ACTIONS]
    if found.paid_kinds:
        actions.append(kinds_line(found))
    blocks = [
        [f"📈 Воронка Telegram 📅 {PERIODS[period]}", HEAD_NOTE],
        [f"👥 Пришли {found.came}", *actions],
        [step_line(found.steps[key], found.came, before) for key in LATER],
        legend(period, before),
    ]
    return "\n\n".join("\n".join(block) for block in blocks)


async def _count(ctx: Ctx, span: Span, now: datetime) -> Funnel:
    today = now.astimezone(ctx.config.tz).date()
    return funnel(await ctx.uow.funnel.cohort(span), ctx.config.tz, today)


@section(FUNNEL)
async def funnel_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period = period_in(data.value)
    now = datetime.now(UTC)
    found = await _count(ctx, span_of(period, now, ctx.config.tz), now)
    previous = previous_span(period, now, ctx.config.tz)
    before = None if previous is None else await _count(ctx, previous, now)
    rows = [
        *period_rows(lambda key: adm(FUNNEL, value=key), period),
        [cb("🔄 Обновить", adm(FUNNEL, value=period))],
        [cb("⬅️ Назад", adm("stats", value=period))],
    ]
    return panel(funnel_text(period, found, before), rows)
