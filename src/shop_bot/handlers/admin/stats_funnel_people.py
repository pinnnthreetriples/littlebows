"""The people behind a step of «📈 Воронка»: those of the period's cohort who did it, or did not,
newest joiners first, each with the signs of every step he did. The sets are the very ones the
funnel counts (services/funnel.py `step_people`), so a list is as long as its number."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    numbered,
    pager,
    parse,
    period_in,
    person,
    slice_of,
    when,
)
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import PERIODS, period_rows, span_of
from shop_bot.handlers.admin.stats_funnel import FUNNEL, PEOPLE, SIGNS, TITLES, people_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import Who
from shop_bot.services.funnel import DOING, STEPS, Doers, Joined, step_people
from shop_bot.services.render import BtnSpec, Rendered

Sets = dict[str, Doers]


def _did(sets: Sets, step: str) -> frozenset[int]:
    return sets[step].did


def _not(sets: Sets, step: str) -> frozenset[int]:
    return sets[step].base - sets[step].did


def _unpaid(sets: Sets, step: str) -> frozenset[int]:
    return sets[step].did - sets["paid"].did


@dataclass(frozen=True)
class Filter:
    """A filter of a list: its sign in the head, its words, who of the step's sets it keeps and
    the sign of its button when another filter is on (the current one is ticked)."""

    sign: str
    label: str
    pick: Callable[[Sets, str], frozenset[int]]
    mark: str


FILTERS = {
    "d": Filter("✅", "Сделали", _did, ""),
    "n": Filter("❌", "Не сделали", _not, "❌ "),
}
# A step's own extra filters, after the two every step has.
EXTRA = {"bill": {"u": Filter("💸", "Не оплатили", _unpaid, "💸 ")}}
NOUN = ("человек", "человека", "человек")


def filters_of(step: str) -> dict[str, Filter]:
    return {**FILTERS, **EXTRA.get(step, {})}


def chosen(sets: Sets, step: str, code: str) -> frozenset[int]:
    """The people the list shows: the filter `code` of the step."""
    return filters_of(step)[code].pick(sets, step)


def signs_of(user_id: int, sets: Sets) -> str:
    """«🎮 🎁 🧾»: the steps the person did, in the order of the screen (not the visits: a
    list of them is opened from its own row)."""
    return " ".join(SIGNS[key] for key in DOING if user_id in sets[key].did)


def people_line(who: Who, at: datetime, signs: str, tz: ZoneInfo) -> str:
    """«👤 @ник 🕐 03.12 14:02 🎮 🎁 🧾»."""
    line = f"👤 {person(who)} {when(at, tz)}"
    return f"{line} {signs}" if signs else line


def newest_first(people: tuple[Joined, ...], ids: frozenset[int]) -> list[Joined]:
    """The people of `ids` by the moment they came, the latest first; ties by id, larger first."""
    found = [joined for joined in people if joined.user_id in ids]
    return sorted(found, key=lambda joined: (joined.at, joined.user_id), reverse=True)


def filter_rows(
    make: Callable[[str], str], counts: dict[str, int], step: str, code: str
) -> list[list[BtnSpec]]:
    """«✅ Сделали 25 ❌ Не сделали 95», the step's own filters on a row under them (three long
    buttons do not fit one row on a phone); the current filter is ticked."""

    def button(key: str, found: Filter) -> BtnSpec:
        return cb(f"{'✅ ' if key == code else found.mark}{found.label} {counts[key]}", make(key))

    rows = [[button(key, found) for key, found in FILTERS.items()]]
    extra = [button(key, found) for key, found in EXTRA.get(step, {}).items()]
    return [*rows, extra] if extra else rows


@dataclass(frozen=True)
class Where:
    """What the list shows: the period, the step and the filter, held to known ones."""

    period: str
    step: str
    code: str


def where_of(value: str) -> Where:
    """A stale or broken value falls back to today, the first step and «Сделали»."""
    period, step, code = parse(value, "today", STEPS[0], "d")
    step = step if step in STEPS else STEPS[0]
    return Where(period_in(period), step, code if code in filters_of(step) else "d")


async def _page_lines(ctx: Ctx, page: list[Joined], sets: Sets) -> list[str]:
    names = await ctx.uow.funnel.names([joined.user_id for joined in page])
    return [
        people_line(
            names.get(joined.user_id, Who(joined.user_id)),
            joined.at,
            signs_of(joined.user_id, sets),
            ctx.config.tz,
        )
        for joined in page
    ]


@section(PEOPLE)
async def people_section(ctx: Ctx, data: AdmCb) -> Rendered:
    at = where_of(data.value)
    now = datetime.now(UTC)
    cohort = await ctx.uow.funnel.cohort(span_of(at.period, now, ctx.config.tz))
    sets = step_people(cohort, ctx.config.tz, now.astimezone(ctx.config.tz).date())
    counts = {key: len(chosen(sets, at.step, key)) for key in filters_of(at.step)}
    people = newest_first(cohort.people, chosen(sets, at.step, at.code))
    where = slice_of(len(people), data.page)
    lines = await _page_lines(ctx, people[where.offset : where.offset + PER_PAGE], sets)
    current = filters_of(at.step)[at.code]
    head = [
        f"{TITLES[at.step]} 📅 {PERIODS[at.period]}",
        f"{current.sign} {current.label} {len(people)} {plural(len(people), *NOUN)}",
    ]
    rows = [
        *filter_rows(lambda key: people_cb(at.period, at.step, key), counts, at.step, at.code),
        *pager(lambda n: people_cb(at.period, at.step, at.code, n), where),
        *period_rows(lambda key: people_cb(key, at.step, at.code), at.period),
        [cb("⬅️ Назад", adm(FUNNEL, value=at.period))],
    ]
    return panel("\n\n".join(("\n".join(head), numbered(lines, where.offset))), rows)
