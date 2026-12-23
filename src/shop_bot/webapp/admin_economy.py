"""The owner's «ДЕНЬГИ» tab: GET /api/admin/economy?days=1|7|30 -> economy_report.report_json.

Only admins get here: api_guard answers 403 to anyone else before a handler runs (every
/api/admin/* path). It only reads."""

from aiohttp import web

from shop_bot.services import admins
from shop_bot.services.errors import Notice
from shop_bot.services.games.economy_report import DAYS, report_json
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp.api import BAD_REQUEST
from shop_bot.webapp.keys import CONFIG, UOW

DEFAULT = "7"


async def get_economy(request: web.Request) -> web.Response:
    raw = request.query.get("days", DEFAULT)
    if not (raw.isascii() and raw.isdigit()) or int(raw) not in DAYS:
        raise Notice(t(BAD_REQUEST))
    own = await admins.own(request[UOW], request.app[CONFIG])
    return web.json_response(await report_json(request[UOW], int(raw), utc_now(), own))


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/economy", get_economy)
