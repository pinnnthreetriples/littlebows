"""«📊 Статистика → 🎮 Игры → 📈 …»: the report on the wheel, «Сапёр» or the secret room for a period
of the statistics: what a bought try (a key) gives back and what it should, each prize, the players,
the settings before and after an edit, the refusals. Every screen keeps the game and the period, so
any of them is at most three presses from «Статистика»."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin import game_report_text as play_words
from shop_bot.handlers.admin import room_report_text as room_words
from shop_bot.handlers.admin.admin_lists import parse
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.game_report_card import play_card, room_card
from shop_bot.handlers.admin.reels_common import reel_cb
from shop_bot.handlers.admin.stats import PERIODS
from shop_bot.handlers.admin.stats_picture import Frame, counted_frame, dress, look_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.span import Span
from shop_bot.services.cards.model import Card
from shop_bot.services.funnel import local_day
from shop_bot.services.games import edits, play_report, room_report
from shop_bot.services.games.play_report import ALL, SOURCES
from shop_bot.services.render import BtnSpec, Rendered, Rows

SECTION = "st_rep"
ROOM = "room"
# The buttons' short names: a game's own title may be long, three of them share a row.
GAMES = {"wheel": "Колесо", "mines": "Сапёр", ROOM: "Ключи"}
BADGES = {"wheel": "КОЛЕСО", "mines": "САПЁР", ROOM: "СЕКРЕТНОЕ КОЛЕСО"}
TITLES = {"wheel": "Колесо", "mines": "Сапёр", ROOM: "Секретное колесо"}
REPORT_PERIODS = ("today", "yday", "d7", "d30")
SCREENS = {"prizes": "🎁 Призы", "people": "👥 Игроки", "edits": "🔀 До и после", "no": "🚫 Отказы"}
ROOM_SCREENS = {**SCREENS, "prizes": "🎁 Секторы", "people": "🔑 Откуда ключи"}
KINDS = {ALL: "Все", "bought": "Купленные", "free": "Бесплатные", "bonus": "Выигранные"}


def report_cb(period: str, game: str, action: str = "list", page: int = 1, kind: str = "") -> str:
    return adm(SECTION, action, 0, page, f"{period}.{game}" + (f".{kind}" if kind else ""))


def known_period(period: str) -> str:
    """The report has no «Всего»: its last 30 days."""
    return period if period in REPORT_PERIODS else "d30"


def days_of(span: Span, now: datetime, tz: ZoneInfo) -> tuple[str, str]:
    """The first and the last shop day of the span, both in it. `now`: naive UTC."""
    last = span.until - timedelta(seconds=1) if span.until else now
    return local_day(span.since or now, tz).isoformat(), local_day(last, tz).isoformat()


def entry_row(period: str) -> list[BtnSpec]:
    """The buttons of «🎮 Игры» that open the report; «Всего» opens its last 30 days."""
    return [cb(f"📈 {name}", report_cb(known_period(period), game)) for game, name in GAMES.items()]


@dataclass(frozen=True)
class Asked:
    """What a button asks for, and what its screen counts by."""

    ctx: Ctx
    action: str
    period: str
    game: str
    kind: str
    page: int
    frame: Frame
    game_id: int  # 0: the secret room
    now: datetime  # naive UTC
    began: datetime | None  # when the record began

    def call(self, action: str, page: int = 1, kind: str = "") -> str:
        return report_cb(self.period, self.game, action, page, kind)

    @property
    def comparable(self) -> bool:
        """The period before was recorded whole."""
        before = self.frame.before
        return bool(before and before.since and self.began and self.began <= before.since)


async def _asked(ctx: Ctx, data: AdmCb) -> Asked:
    period, game, kind = parse(data.value, "d7", "wheel", ALL)
    period = period if period in REPORT_PERIODS else "d7"
    game = game if game in GAMES else "wheel"
    now = datetime.now(UTC)
    found = None if game == ROOM else await ctx.uow.games.game_by_kind(game)
    stats = ctx.uow.play_draws.room_stats if game == ROOM else ctx.uow.play_draws.stats
    return Asked(
        ctx,
        data.action,
        period,
        game,
        kind if kind in KINDS else ALL,
        max(data.page, 1),
        await counted_frame(ctx, period, now),
        found.id if found else 0,
        now.replace(tzinfo=None),
        await stats.first_at(),
    )


def _text(asked: Asked, title: str, blocks: list[str]) -> str:
    head = f"📈 {TITLES[asked.game]}{title} 📅 {PERIODS[asked.period]}"
    return "\n\n".join([head, *blocks, play_words.scope(asked.began, asked.ctx.config.tz)])


def _rows(asked: Asked, look: BtnSpec | None = None, more: Rows | None = None) -> Rows:
    """The other games and periods for the same screen, and the way back."""
    screens = ROOM_SCREENS if asked.game == ROOM else SCREENS
    action = asked.action if asked.action in screens else "list"

    def tick(on: bool, name: str, call: str) -> BtnSpec:
        return cb(f"✅ {name}" if on else name, call)

    games = [
        tick(game == asked.game, name, report_cb(asked.period, game, action))
        for game, name in GAMES.items()
    ]
    periods = [
        tick(key == asked.period, PERIODS[key], report_cb(key, asked.game, action))
        for key in REPORT_PERIODS
    ]
    rows: Rows = list(more or [])
    if action != "edits":  # it looks at the edits of the last 30 days
        rows += [periods[:2], periods[2:]]
    if action != "list":
        return [*rows, games, [cb("⬅️ К отчёту", asked.call("list"))]]
    names = [cb(name, asked.call(key)) for key, name in screens.items()]
    reels = cb("🎰 Барабаны", reel_cb("stats", value=str(_reel_days(asked.period))))
    bottom = [reels, *([look] if look else [])]
    back = cb("⬅️ Назад", adm("st_game", "list", 0, 1, asked.period))
    return [names[:2], names[2:], *rows, games, bottom, [back]]


def _reel_days(period: str) -> int:
    return {"d7": 7, "d30": 30}.get(period, 1)


async def _main(asked: Asked, data: AdmCb) -> Rendered:
    look = await look_of(asked.ctx, data)
    blocks, card = await (_room_main if asked.game == ROOM else _play_main)(asked)
    screen = panel(_text(asked, "", blocks), _rows(asked, look.button))
    return await dress(look, screen, card, _text(asked, "", blocks[:1]))


Shown = tuple[list[str], Callable[[], Awaitable[Card]]]


async def _play_main(asked: Asked) -> Shown:
    uow, frame = asked.ctx.uow, asked.frame
    found = await play_report.figures(uow, asked.game_id, frame.span)
    players = await uow.play_draws.stats.players(asked.game_id, frame.span)

    async def card() -> Card:
        before = None
        if frame.before and asked.comparable:
            before = await play_report.figures(uow, asked.game_id, frame.before)
        moments = (
            await uow.play_draws.stats.moments(asked.game_id, frame.span) if frame.days else []
        )
        names = play_words.named(found.prizes[ALL])
        return play_card(frame, BADGES[asked.game], found, before, names, moments)

    return play_words.main_text(found, players[ALL]), card


async def _room_main(asked: Asked) -> Shown:
    uow, frame = asked.ctx.uow, asked.frame
    found = await room_report.figures(uow, frame.span)
    players = await uow.play_draws.room_stats.players(frame.span)

    async def card() -> Card:
        before = None
        if frame.before and asked.comparable:
            before = await room_report.figures(uow, frame.before)
        moments = await uow.play_draws.room_stats.moments(frame.span) if frame.days else []
        names = room_words.named(found.sectors)
        return room_card(frame, BADGES[ROOM], found, before, names, moments)

    return room_words.main_text(found, players), card


async def _prizes(asked: Asked) -> Rendered:
    uow, span = asked.ctx.uow, asked.frame.span
    if asked.game == ROOM:
        blocks = room_words.sectors_text(await room_report.figures(uow, span))
        return panel(_text(asked, ", секторы", blocks), _rows(asked))
    found, stats = await play_report.figures(uow, asked.game_id, span), uow.play_draws.stats
    blocks = play_words.prizes_text(found, asked.kind)
    if asked.kind == ALL and found.plays:
        fate = play_words.fate_text(
            await stats.videos(asked.game_id, span),
            await stats.chests(asked.game_id, span),
            await stats.sales(asked.game_id, span),
            await stats.coupons(asked.game_id, span),
        )
        blocks.append(fate)
    kinds = [
        cb(
            f"✅ {KINDS[kind]}" if kind == asked.kind else KINDS[kind],
            asked.call("prizes", 1, kind),
        )
        for kind in (ALL, *SOURCES)
    ]
    return panel(_text(asked, ", призы", blocks), _rows(asked, more=[kinds[:2], kinds[2:]]))


async def _people(asked: Asked) -> Rendered:
    uow, span = asked.ctx.uow, asked.frame.span
    if asked.game == ROOM:
        blocks = room_words.keys_text(
            await room_report.key_origins(uow, span),
            await uow.play_draws.room_stats.players(span),
            await room_report.returned(uow, asked.now, span.without),
        )
        return panel(_text(asked, ", ключи", blocks), _rows(asked))
    blocks = play_words.people_text(await play_report.people(uow, asked.game_id, span, asked.now))
    if asked.game == "mines":
        blocks.append(play_words.hats_text(await uow.play_draws.stats.hats(asked.game_id, span)))
    return panel(_text(asked, ", игроки", blocks), _rows(asked))


async def _refused(asked: Asked) -> Rendered:
    uow, span = asked.ctx.uow, asked.frame.span
    days = days_of(span, asked.now, asked.ctx.config.tz)
    refusals = await uow.play_draws.stats.refusals(asked.game, *days)
    if asked.game == ROOM:
        lines = play_words.listed(refusals, play_words.REFUSALS) or ["• отказов не было"]
        blocks = ["\n".join(["Не дали прокрутить", *lines])]
    else:
        limits, scripted = await uow.play_draws.stats.capped(asked.game_id, span)
        unpaid = (await play_report.figures(uow, asked.game_id, span)).unpaid
        blocks = play_words.refused_text(refusals, limits, unpaid, scripted)
    return panel(_text(asked, ", отказы", blocks), _rows(asked))


async def _edits(asked: Asked) -> Rendered:
    """One edit of the last 30 days, the latest first; the pages are the edits."""
    uow, since = asked.ctx.uow, asked.now - edits.WINDOW
    stats = uow.play_draws.room_stats if asked.game == ROOM else uow.play_draws.stats
    found = edits.edits(await stats.switches(since), since, asked.now)
    head = f"📈 {TITLES[asked.game]}, до и после правки"
    if not found:
        none = "За 30 дней никто не играл после смены шансов или цен, сравнивать нечего."
        text = "\n\n".join([head, none, play_words.scope(asked.began, asked.ctx.config.tz)])
        return panel(text, _rows(asked))
    page = min(asked.page, len(found))
    edit = found[page - 1]
    data = await uow.play_draws.stats.configs({edit.before, edit.after})
    moved = edits.changes(data[edit.before], data[edit.after])
    tz = asked.ctx.config.tz
    blocks = [
        play_words.edit_head(edit, page, len(found), tz, moved),
        *await _halves(asked, edit),
        play_words.scope(asked.began, tz),
    ]
    turns = [("◀️ Новее", page - 1), ("Раньше ▶️", page + 1)]
    pager = [cb(name, asked.call("edits", n)) for name, n in turns if 1 <= n <= len(found)]
    return panel("\n\n".join([head, *blocks]), _rows(asked, more=[pager] if pager else []))


async def _halves(asked: Asked, edit: edits.Edit) -> list[str]:
    uow, own = asked.ctx.uow, asked.frame.span.without
    before, after = edits.spans(edit, own)
    if asked.game == ROOM:
        return room_words.compared(
            await room_report.figures(uow, before, edit.before),
            await room_report.figures(uow, after, edit.after),
        )
    return play_words.compared(
        await play_report.figures(uow, asked.game_id, before, edit.before),
        await play_report.figures(uow, asked.game_id, after, edit.after),
    )


SHOW = {"prizes": _prizes, "people": _people, "edits": _edits, "no": _refused}


@section(SECTION)
async def report_section(ctx: Ctx, data: AdmCb) -> Rendered:
    asked = await _asked(ctx, data)
    if data.action in SHOW:
        return await SHOW[data.action](asked)
    return await _main(asked, data)
