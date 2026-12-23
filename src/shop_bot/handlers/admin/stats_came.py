"""«👣 Заходили» of the statistics: everyone who came to the bot, the game or the site in the
period, also those who only looked around («🔥 Активные» are the ones who played or paid), and
how many of them had been there before (services/day_visits.py records and tells it). The days
before the recording began are not known: a period wholly before it has no number and no picture,
one that began before it says since when it counts, and nothing is compared with such a period."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    Nav,
    numbered,
    parse,
    period_in,
    person,
    slice_of,
    stats_list,
    when,
)
from shop_bot.handlers.admin.common import adm, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import CAME, PERIODS, came_note, counted
from shop_bot.handlers.admin.stats_picture import Frame, counted_frame, dress, look_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.day_visits import BOT, GAME, SITE
from shop_bot.repos.list_rows import CameRow
from shop_bot.services import day_visits
from shop_bot.services.cards.model import Card, Line, Rank, Series, Tile, change, share, stack
from shop_bot.services.day_visits import Came, came_back
from shop_bot.services.funnel import local_day
from shop_bot.services.render import Rendered
from shop_bot.services.stats_days import people_by_day

SECTION = "st_came"
SIGNS = {BOT: "🤖", GAME: "🎮", SITE: "🌐"}
NAMES = {BOT: "В боте", GAME: "В игре", SITE: "На сайте"}
LEGEND = "🤖 писал боту или нажимал кнопки 🎮 открыл игру 🌐 был на сайте\n🔁 вернулся: первый раз пришёл в другой день"
NO_DATA = "нет данных"


def came_line(row: CameRow, tz: ZoneInfo) -> str:
    """«🤖 🎮 👤 @ник 🕐 14.11 12:44 🔁»: where they were; 🔁 for who had been there before."""
    signs = " ".join(SIGNS[place] for place in row.places)
    line = f"{signs} 👤 {person(row.who)} {when(row.at, tz)}"
    return f"{line} 🔁" if came_back(row.at, row.joined, tz) else line


async def _chart(ctx: Ctx, frame: Frame, since: datetime | None) -> tuple[Series, ...]:
    """The bars by day, from the first day known: a day before it is not an empty one."""
    first = local_day(since, frame.tz) if since is not None else None
    days = tuple(day for day in frame.days if first is None or day >= first)
    if not days:
        return ()
    rows = await ctx.uow.day_visits.moments(frame.chart_span)
    people = len({user_id for user_id, _ in rows})
    values = people_by_day(rows, days, frame.tz)
    return (Series("Заходили по дням", days, values, f"{people} разных", "mint"),)


async def came_card(ctx: Ctx, frame: Frame, found: Came, since: datetime | None) -> Card:
    before = frame.before
    old = None
    if before is not None and not day_visits.partial(before, since):
        old = await day_visits.came_in(ctx.uow, before, frame.tz)
    new = found.first_day_only
    tiles = (
        Tile("Заходили", str(found.people), change(found.people, old.people if old else None)),
        Tile(
            "Вернулись", str(found.returned), change(found.returned, old.returned if old else None)
        ),
        Tile("Новички", str(new), change(new, old.first_day_only if old else None)),
    )
    places = await ctx.uow.day_visits.by_place(frame.span)
    lines = [Line(NAMES[place], str(n), share(n, found.people)) for place, n in places.items()]
    where = (Rank("Где были", tuple(lines)),) if found.people else ()
    return frame.card("ЗАХОДИЛИ", stack(tiles, *where, *await _chart(ctx, frame, since)))


@section(SECTION)
async def came_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period, tz = period_in(parse(data.value, "today")[0]), ctx.config.tz
    now = datetime.now(UTC)
    span, since = await counted(ctx, period, now), await day_visits.recorded_since(ctx.uow)
    known = not day_visits.unknown(span, since)
    found = await day_visits.came_in(ctx.uow, span, tz)
    where = slice_of(found.people, data.page)
    rows = await ctx.uow.day_visits.people(span, PER_PAGE, where.offset)
    nav = Nav(
        where,
        period,
        lambda n: adm(SECTION, "list", 0, n, period),
        lambda p: adm(SECTION, "list", 0, 1, p),
    )
    people = f"{found.people} {plural(found.people, 'человек', 'человека', 'человек')}"
    total = f"{people} 🔁 вернулись {found.returned}" if known else NO_DATA
    notes = [LEGEND] if rows else []
    if since is not None and day_visits.partial(span, since):
        notes.append(came_note(since, tz))
    look = await look_of(ctx, data)
    screen = stats_list(
        f"{CAME} 📅 {PERIODS[period]}\n{total}",
        numbered([came_line(row, tz) for row in rows], where.offset) if known else "",
        nav,
        "\n".join(notes),
        look.button,
    )
    if not known:
        return screen
    frame = await counted_frame(ctx, period, now)
    return await dress(look, screen, lambda: came_card(ctx, frame, found, since))
