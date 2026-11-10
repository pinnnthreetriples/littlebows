"""«🎮 Игры» of the statistics: every play of the period, one line each. «🎟 За попытки» are the
plays that spent a try that was not the day's free one; the data cannot tell whether that try was
bought, won or given by an admin, so the screen does not say «платные». Money is in «Выручка»."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    Nav,
    choice_row,
    name_of,
    numbered,
    parse,
    period_in,
    prize_text,
    slice_of,
    stamp,
    stats_list,
)
from shop_bot.handlers.admin.common import adm, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import PERIODS, since_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import PlayRow
from shop_bot.services.render import BtnSpec, Rendered

SECTION = "st_game"
KINDS = {"f": True, "t": False, "a": None}  # free plays, plays on tries, all


def value_of(period: str, kind: str, game_id: int) -> str:
    return f"{period}.{kind}.{game_id}"


def play_line(row: PlayRow, tz) -> str:
    mark = "🆓" if row.free else "🎟"
    game = f"{mark} {row.game or '—'}"
    prize = prize_text(row.videos, row.tries, row.prize)
    return " · ".join([name_of(row.who), stamp(row.at, tz), game, f"приз: {prize}"])


def _tabs(period: str, game_id: int, counts: tuple[int, int], kind: str) -> list[BtnSpec]:
    free, tries = counts
    labels = {
        "f": f"🆓 Бесплатные · {free}",
        "t": f"🎟 За попытки · {tries}",
        "a": f"Все · {free + tries}",
    }
    return choice_row(
        lambda k: adm(SECTION, "list", 0, 1, value_of(period, k, game_id)), labels, kind
    )


@section(SECTION)
async def games_section(ctx: Ctx, data: AdmCb) -> Rendered:
    code, kind, raw = parse(data.value, "today", "a", "0")
    period, kind = period_in(code), kind if kind in KINDS else "a"
    games = await ctx.uow.games.games()
    game_id = int(raw) if raw.isdigit() and int(raw) in {g.id for g in games} else 0
    since = since_of(period, datetime.now(UTC), ctx.config.tz)
    stats, lists = ctx.uow.stats, ctx.uow.stat_lists
    counts = await stats.plays(since, game_id or None)
    totals = await lists.plays_totals(since, KINDS[kind], game_id or None)
    where = slice_of(totals.rows, data.page)
    rows = await lists.plays(since, KINDS[kind], game_id or None, PER_PAGE, where.offset)
    word = plural(totals.rows, "игра", "игры", "игр")
    people = f"{totals.people} {plural(totals.people, 'игрок', 'игрока', 'игроков')}"
    head = f"🎮 Игры · {PERIODS[period]}\n{totals.rows} {word} · {people}"
    tools = [_tabs(period, game_id, counts, kind)]
    if len(games) > 1:
        options = {"0": "Все игры", **{str(g.id): g.title for g in games}}
        tools.append(
            choice_row(
                lambda k: adm(SECTION, "list", 0, 1, value_of(period, kind, int(k))),
                options,
                str(game_id),
            )
        )
    return stats_list(
        head,
        numbered([play_line(r, ctx.config.tz) for r in rows], where.offset),
        tools,
        Nav(
            where,
            period,
            lambda n: adm(SECTION, "list", 0, n, value_of(period, kind, game_id)),
            lambda p: adm(SECTION, "list", 0, 1, value_of(p, kind, game_id)),
        ),
    )
