"""«📊 Статистика → 🎮 Игры → 📈 Отчёт по игре»: what a game really gave next to its plan
(services/games/report.py, room_report.py) in words, a game and a period at a time."""

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.stats_report_shop import shop_text
from shop_bot.handlers.admin.stats_report_text import DAY_NAMES, game_text, room_text
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins
from shop_bot.services.games import shop_report
from shop_bot.services.games.report import DAYS, report
from shop_bot.services.games.room_report import KIND, room_report
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import Rendered, Rows

SECTION = "st_rep"
ROOM_TITLE = "Секретное колесо"
SHOP_TITLE = "Покупки и игроки"
DRAWN = ("wheel", "mines")  # the games of the shared pool of prizes the players can open


@section(SECTION)
async def report_section(ctx: Ctx, data: AdmCb) -> Rendered:
    """`value`: «<days>.<the game's kind>»."""
    raw, _, asked = data.value.partition(".")
    days = int(raw) if raw.isdigit() and int(raw) in DAYS else 7
    games = {g.kind: g for g in await ctx.uow.games.games() if g.kind in DRAWN}
    titles = {kind: games[kind].title for kind in DRAWN if kind in games}
    titles |= {KIND: ROOM_TITLE, shop_report.KIND: SHOP_TITLE}
    kind = asked if asked in titles else next(iter(titles))
    if kind == KIND:
        text = room_text(await room_report(ctx.uow, days, utc_now()), titles[kind], days)
    elif kind == shop_report.KIND:
        own = await admins.all_ids(ctx.uow, ctx.config)
        bought = await shop_report.shop_report(ctx.uow, days, utc_now(), own)
        text = shop_text(bought, titles[kind], days, ctx.config.tz)
    else:
        found = await report(ctx.uow, games[kind].id, kind, days, utc_now())
        text = game_text(found, titles[kind], days, ctx.config.tz)

    def call(name: str, chosen: bool, new_days: int, new_kind: str):
        value = f"{new_days}.{new_kind}"
        return cb(f"✅ {name}" if chosen else name, adm(SECTION, "list", 0, 1, value))

    rows: Rows = [
        *([call(title, key == kind, days, key)] for key, title in titles.items()),
        [call(DAY_NAMES[one], one == days, one, kind) for one in DAYS],
        [cb("⬅️ Назад", adm("st_game"))],
    ]
    return panel(text, rows)
