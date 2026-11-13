"""The hidden limits of the free game in «🍀 Зона удачи»: the three caps and the last 7 days of
them (services/games/limits.py). The players never see these: their wheel and chances stay the
same."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.game_ask import ask, game_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.services.games.limits import Moment, Summary, caps, summary
from shop_bot.services.games.policy import Caps
from shop_bot.services.render import Rendered, Rows

# A cap's action -> (its Caps field, button label, what it means).
CAPS = {
    "cap_videos": (
        "week_videos",
        "🎬 Видео в неделю на игрока",
        "Сколько видео один игрок может выиграть за 7 дней бесплатными и выигранными попытками. "
        "Дальше призы с видео ему не выпадают.",
    ),
    "cap_tries": (
        "day_tries",
        "🎟 Выигранных попыток в день",
        "Сколько попыток один игрок может выиграть за день (с 00:00 по Москве) бесплатными и "
        "выигранными попытками. Дальше призы-попытки ему не выпадают.",
    ),
    "cap_budget": (
        "week_budget",
        "📦 Бюджет видео в неделю",
        "Сколько видео все игроки вместе могут выиграть бесплатными и выигранными попытками за "
        "неделю (с понедельника 00:00 по Москве). Бюджет открывается по дням: в "
        "понедельник — 1/7, во вторник — 2/7 … в воскресенье — весь (с округлением вверх); что "
        "не выиграли за день, переходит на следующие. Сверх доступного на сегодня призы с видео "
        "за такие попытки не выпадают никому.",
    ),
}
INTRO = (
    "🕶 Скрытые лимиты. Действуют на бесплатные и выигранные попытки; игроки их не видят — "
    "колесо, призы и шансы те же, просто приз, который вывел бы за лимит, не выпадает: его доля "
    "уходит призу «Пусто», шансы остальных призов не меняются. "
    "Купленные попытки — без лимитов, по «весу для купленных». 0 — без лимита."
)
SOURCES = (("free", "бесплатные"), ("bonus", "выигранные"), ("bought", "купленные"))


def _cap(value: int) -> str:
    return str(value) if value else "без лимита"


def _lines(s: Summary) -> list[str]:
    given = ", ".join(f"за {word}: {s.by_source.get(key, 0)}" for key, word in SOURCES)
    budget = (
        f"{s.budget_used} / {s.caps.week_budget}, доступно на сегодня: {s.budget_today}"
        if s.caps.week_budget
        else str(s.budget_used)
    )
    lines = [
        INTRO,
        f"За 7 дней выдано видео — {given}.",
        f"Игр, где сработал лимит: {s.capped_plays}.",
        f"Бюджет недели: {budget}.",
    ]
    if s.winners:
        lines.append("Больше всех выиграли за 7 дней (id — видео, из них бесплатно и выигранными):")
        lines += [
            f"{n}. {w.user_id} — {w.videos} ({w.watched})" for n, w in enumerate(s.winners, 1)
        ]
    return lines


def _rows(limits: Caps) -> Rows:
    return [
        [cb(f"{label}: {_cap(getattr(limits, field))}", game_cb(action))]
        for action, (field, label, _about) in CAPS.items()
    ]


async def limits_block(ctx: Ctx) -> tuple[list[str], Rows]:
    """The text and the buttons of the limits for the «🍀 Зона удачи» screen."""
    s = await summary(ctx.uow, Moment.at(datetime.now(UTC), ctx.config.tz))
    return _lines(s), _rows(s.caps)


async def ask_cap(ctx: Ctx, action: str) -> Rendered | None:
    """Asks for a new value of the cap behind `action`; None: not a cap's action."""
    if action not in CAPS:
        return None
    field, label, about = CAPS[action]
    now = getattr(await caps(ctx.uow), field)
    text = f"{label}. Сейчас: {_cap(now)}\n\n{about}\n\nПришлите целое число; 0 — без лимита."
    return await ask(ctx, "game_cap", text, game_cb("list"), field=field)
