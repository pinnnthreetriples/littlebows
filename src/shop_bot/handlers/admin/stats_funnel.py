"""The text and buttons of «📈 Воронка» of the statistics: the new Telegram users of the period
(they pressed /start in it) and what they did from then until now, each step as people and a
share of those who came, with the change against the period before it (services/funnel.py counts
it). A button per step under the text opens the people behind it (stats_funnel_people.py); the
picture over it and the section are in stats_funnel_card.py."""

from dataclasses import dataclass
from datetime import date, datetime

from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.stats import PERIODS, period_rows
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.repos.span import Span
from shop_bot.services.funnel import Funnel, Step, delta, local_day
from shop_bot.services.render import BtnSpec, Rows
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
    "seen1": "👣 Хотя бы зашли на след. день",
    "week": "📅 Вернулись за неделю",
    "seen7": "👟 Хотя бы зашли за неделю",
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
    ("seen1", "seen7"),
)
# The steps grouped as the screen shows them; the payers' kinds follow «Оплатили».
ACTIONS = ("free", "bonus", "bought", "bill", "paid")
LATER = ("day1", "seen1", "week", "seen7", "block")
WHERE = ("videos", "games", "full_access", "nowhere")  # «Куда зашли»
KINDS = {
    "video": "🎬 видео",
    "full_access": "💎 доступ",
    "game_tries": "🍀 попытки",
    "premium": "💎 премиум",
    "game_stars": "🌟 звёзды",
}
NO_ARROW = ("block",)  # a state as of now, not a thing done: nothing to compare
COMPARED = {"today": "к вчера", "yday": "к позавчера", "d7": "к прошлым 7 дням"}
COMPARED["d30"] = "к прошлым 30 дням"
EMPTY = "—"
EARLY = "ещё рано"
HEAD_NOTE = "Пришли — нажали /start в этот период"
WHERE_HEAD = "Куда зашли"
BACK_NOTE = "🔁 📅 — играли или платили, 👣 👟 — хотя бы открыли бота, игру или сайт"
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


def legend(period: str, found: Funnel, before: Funnel | None) -> list[str]:
    """What the arrows compare with (none when nobody came in the period before, as then
    there are no arrows), what counts as a return, since when it is known who came, what 🚫 knows."""
    compared = COMPARED.get(period) if before is not None and before.came else None
    lines = [f"▲▼ в п.п. {compared}, свежие пришедшие ещё дозревают"] if compared else []
    lines.append(BACK_NOTE)
    if found.seen_from is not None:
        lines.append(f"👣 👟 считаются с {found.seen_from:%d.%m.%Y}, раньше данных нет")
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
        legend(period, found, before),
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


async def tracking_of(ctx: Ctx, span: Span, previous: Span | None) -> Tracking | None:
    """None while the setting is missing: then no note, and the arrows as for other steps."""
    raw = await ctx.uow.settings.get(VISITS_SINCE)
    if not raw:
        return None
    since = datetime.fromisoformat(raw)
    began = previous is not None and previous.since is not None and previous.since >= since
    return Tracking(
        local_day(since, ctx.config.tz), span.since is None or span.since < since, began
    )


def funnel_short(period: str, found: Funnel, before: Funnel | None) -> str:
    """The screen's text when it is too long to go under the picture: the head and what the
    arrows mean; the steps are on the picture and the buttons."""
    blocks = [
        [f"📈 Воронка Telegram 📅 {PERIODS[period]}", HEAD_NOTE],
        [f"👥 Пришли {found.came}"],
        legend(period, found, before),
    ]
    return "\n\n".join("\n".join(block) for block in blocks)


def funnel_rows(period: str, found: Funnel, look: BtnSpec) -> Rows:
    """The step buttons, the periods, «🔄 Обновить» with the picture switch, «⬅️ Назад»."""
    return [
        *step_rows(period, found),
        *period_rows(lambda key: adm(FUNNEL, value=key), period),
        [cb("🔄 Обновить", adm(FUNNEL, value=period)), look],
        [cb("⬅️ Назад", adm("stats", value=period))],
    ]
