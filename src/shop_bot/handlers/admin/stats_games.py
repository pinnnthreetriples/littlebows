"""«🎮 Игры» of the statistics: every play of the period, one line each:
«1. 🆓 Колесо удачи 🎬 2 👤 @ник 🕐 14.11 12:44». «🎟 за попытки» are the plays that spent a try
that was not the day's free one; the data cannot tell whether that try was bought, won or given
by an admin, so the screen does not say «платные». Money is in «Выручка». The filters are buttons
that open a choice (the kind of play, the game, the period). Under them «📈 …» open the reports
(game_report.py) and «🧾 …» the invoices (asked_report.py)."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from shop_bot.db.models.reels import KIND as REELS
from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    numbered,
    pager,
    pairs,
    parse,
    period_in,
    person,
    pick_screen,
    prize_icons,
    slice_of,
    when,
)
from shop_bot.handlers.admin.asked_report import entry_button
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.game_report import entry_row
from shop_bot.handlers.admin.stats import PERIODS, counted
from shop_bot.handlers.admin.stats_games_card import games_card
from shop_bot.handlers.admin.stats_picture import counted_frame, dress, look_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import PlayRow, Totals
from shop_bot.repos.span import Span
from shop_bot.services.cards.model import Card
from shop_bot.services.render import BtnSpec, Rendered, Rows

SECTION = "st_game"
KINDS = {"f": True, "t": False, "a": None}  # free plays, plays on tries, all
KIND_NAMES = {"f": "🆓 Бесплатные", "t": "🎟 За попытки", "a": "Все"}
LEGEND = "🆓 бесплатная 🎟 за попытку 🎬 видео 🍀 попытка 🏷 скидка ⭐ звёзды ❌ пусто"
ALL_GAMES = "Все"


def value_of(period: str, kind: str, game_id: int) -> str:
    return f"{period}.{kind}.{game_id}"


def play_line(row: PlayRow, tz: ZoneInfo) -> str:
    """«🆓 Колесо удачи 🎬 2 👤 @ник 🕐 14.11 12:44»."""
    mark = "🆓" if row.free else "🎟"
    prize = prize_icons(row.videos, row.tries, row.discount, row.stars)
    return f"{mark} {row.game or '—'} {prize} 👤 {person(row.who)} {when(row.at, tz)}"


def head_of(period: str, totals: Totals) -> str:
    word = plural(totals.rows, "игра", "игры", "игр")
    people = f"{totals.people} {plural(totals.people, 'игрок', 'игрока', 'игроков')}"
    return f"🎮 Игры 📅 {PERIODS[period]}\n{totals.rows} {word} 👥 {people}"


class Listing:
    """The filters of the list (a stale game is dropped) and the buttons that change them."""

    def __init__(self, ctx: Ctx, data: AdmCb, games: dict[int, str]) -> None:
        code, kind, raw = parse(data.value, "today", "a", "0")
        self.ctx, self.page, self.games = ctx, data.page, games
        self.period, self.kind = period_in(code), kind if kind in KINDS else "a"
        self.game_id = int(raw) if raw.isdigit() and int(raw) in games else 0

    def call(self, action: str, page: int | None = None) -> str:
        return adm(SECTION, action, 0, page or self.page, self.value())

    async def span(self) -> Span:
        return await counted(self.ctx, self.period, datetime.now(UTC))

    def value(self) -> str:
        return value_of(self.period, self.kind, self.game_id)

    def with_filter(
        self, period: str | None = None, kind: str | None = None, game: int | None = None
    ) -> str:
        """The list again from its first page, with one filter changed."""
        picked = value_of(
            period or self.period,
            kind or self.kind,
            self.game_id if game is None else game,
        )
        return adm(SECTION, "list", 0, 1, picked)


async def _list(found: Listing, look: BtnSpec) -> Rendered:
    ctx, game = found.ctx, found.game_id or None
    lists, span = ctx.uow.stat_lists, await found.span()
    totals = await lists.plays_totals(span, KINDS[found.kind], game)
    where = slice_of(totals.rows, found.page)
    rows = await lists.plays(span, KINDS[found.kind], game, PER_PAGE, where.offset)
    lines = [play_line(row, ctx.config.tz) for row in rows]
    body = numbered(lines, where.offset)
    text = "\n\n".join([head_of(found.period, totals), body, *([LEGEND] if lines else [])])
    filters = [cb(f"🎛 Тип: {KIND_NAMES[found.kind]}", found.call("kind"))]
    if len(found.games) > 1:
        shown = found.games.get(found.game_id, ALL_GAMES)
        filters.append(cb(f"🎮 Игра: {shown}", found.call("game")))
    filters.append(cb(f"📅 Период: {PERIODS[found.period]}", found.call("per")))
    filters.append(look)
    buttons: Rows = [
        *pager(lambda n: found.call("list", n), where),
        *pairs(filters),
        entry_row(found.period),
        [entry_button(found.period)],
        [cb("⬅️ Назад", adm("stats", value=found.period))],
    ]
    return panel(text, buttons)


async def _kind_choice(found: Listing) -> Rendered:
    free, tries = await found.ctx.uow.stats.plays(await found.span(), found.game_id or None)
    counts = {"f": free, "t": tries, "a": free + tries}
    options = {key: f"{KIND_NAMES[key]} {counts[key]}" for key in KINDS}
    return pick_screen(
        "🎛 Тип\nКакие игры показать.",
        options,
        found.kind,
        lambda key: found.with_filter(kind=key),
        found.call("list"),
    )


async def _game_choice(found: Listing) -> Rendered:
    options = {"0": ALL_GAMES, **{str(key): title for key, title in found.games.items()}}
    return pick_screen(
        "🎮 Игра\nЧьи игры показать.",
        options,
        str(found.game_id),
        lambda key: found.with_filter(game=int(key)),
        found.call("list"),
    )


async def _period_choice(found: Listing) -> Rendered:
    return pick_screen(
        "📅 Период\nЗа какое время показать игры.",
        PERIODS,
        found.period,
        lambda key: found.with_filter(period=key),
        found.call("list"),
    )


CHOICES = {"kind": _kind_choice, "game": _game_choice, "per": _period_choice}


async def _titles(ctx: Ctx) -> dict[int, str]:
    """The games the list can be narrowed to: the pool's, and «Барабаны» once it has plays (its
    plays are counted here as any other's)."""
    games = {game.id: game.title for game in await ctx.uow.games.games()}
    reels = await ctx.uow.games.game_by_kind(REELS)
    everyone = await counted(ctx, "all", datetime.now(UTC))
    if reels and (await ctx.uow.stat_lists.plays_totals(everyone, None, reels.id)).rows:
        games[reels.id] = reels.title
    return games


@section(SECTION)
async def games_section(ctx: Ctx, data: AdmCb) -> Rendered:
    """A choice of a filter, or the list with its picture (stats_games_card.py)."""
    games = await _titles(ctx)
    found = Listing(ctx, data, games)
    if data.action in CHOICES:
        return await CHOICES[data.action](found)
    look = await look_of(ctx, data)
    frame = await counted_frame(ctx, found.period, datetime.now(UTC))
    free, game = KINDS[found.kind], found.game_id or None

    async def card() -> Card:
        return await games_card(ctx, frame, free, game, games)

    return await dress(look, await _list(found, look.button), card)
