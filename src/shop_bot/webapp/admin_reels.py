"""The owner's page «БАРАБАНЫ» of the Mini App's editor: /api/admin/reels.

Only admins get here: api_guard answers 403 to anyone else before a handler runs (every
/api/admin/* path), and only the main one may change anything (services/main_only.py). The rules are
services/games/reels/table.py, the bodies page.py beside it.

    GET  /api/admin/reels         -> page.table_json and main_admin (this admin may change it)
    PUT  /api/admin/reels         {prizes: [{id, free, bought}] — every prize but «Пусто», its
                                  chances in units; settings: {key: value} — only the changed ones;
                                  was: {prizes: [{id, kind, amount, free, bought}], settings: the
                                  old values of the same ones} — what the page was drawn from}
                                  -> the same as GET, as saved; a refusal is {"message"} with 400
                                     and writes nothing
    POST /api/admin/reels/check   {prizes, settings} -> page.verdict_json: what a save would give or
                                  why it would be refused; writes nothing
    To both, 409 "reels_changed": the table is another by now, the page reads it again.
    GET  /api/admin/reels/spins?before=<id>  -> page.spins_json
    GET  /api/admin/reels/report?days=1|7|30 -> page.report_json"""

from typing import Any

from aiohttp import web

from shop_bot.services import admins, main_only
from shop_bot.services.errors import Notice
from shop_bot.services.games.reels import page, table
from shop_bot.services.games.reels.report import DAYS
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp.api import BAD_REQUEST, body_of
from shop_bot.webapp.keys import CONFIG, UOW, USER_ID
from shop_bot.webapp.refusals import refusal

DEFAULT_DAYS = "7"
DIGITS = 15  # a number of the address; a longer one is no number of ours
CHANGED: dict[type[Notice], tuple[str, int]] = {table.TableChanged: ("reels_changed", 409)}


def _whole(value: object) -> int:
    if type(value) is not int:
        raise Notice(t(BAD_REQUEST))
    return value


def _wins(given: Any, *more: str) -> dict[int, tuple[int, int]]:
    """The chances of the prizes; `more`: what else each of them must have."""
    if not isinstance(given, list):
        raise Notice(t(BAD_REQUEST))
    wins: dict[int, tuple[int, int]] = {}
    for row in given:
        if not isinstance(row, dict) or set(row) != {"id", "free", "bought", *more}:
            raise Notice(t(BAD_REQUEST))
        key, free, bought = (_whole(row[name]) for name in ("id", "free", "bought"))
        if key in wins:
            raise Notice(t(BAD_REQUEST))
        wins[key] = free, bought
    return wins


def _settings(given: Any) -> dict[str, int]:
    if not isinstance(given, dict) or not set(given) <= set(table.KEYS):
        raise Notice(t(BAD_REQUEST))
    if any(type(value) is not (bool if k in table.SWITCHES else int) for k, value in given.items()):
        raise Notice(t(BAD_REQUEST))
    return {key: int(value) for key, value in given.items()}


def _seen(given: Any, changed: dict[str, int]) -> table.Seen:
    """What the page was drawn from, with the old value of every setting it changes."""
    if not isinstance(given, dict) or set(given) != {"prizes", "settings"}:
        raise Notice(t(BAD_REQUEST))
    wins, settings = _wins(given["prizes"], "kind", "amount"), _settings(given["settings"])
    if set(settings) != set(changed):
        raise Notice(t(BAD_REQUEST))
    if any(type(row["kind"]) is not str for row in given["prizes"]):
        raise Notice(t(BAD_REQUEST))
    gifts = {row["id"]: (row["kind"], _whole(row["amount"])) for row in given["prizes"]}
    return table.Seen(gifts, wins, settings)


async def _body(request: web.Request, *keys: str) -> dict[str, Any]:
    """The body of a save and of a check, from the main admin alone."""
    main_only.require(request.app[CONFIG], request[USER_ID], main_only.REELS)
    body = await body_of(request)
    if set(body) != set(keys):
        raise Notice(t(BAD_REQUEST))
    return body


async def get_reels(request: web.Request) -> web.Response:
    uow, config = request[UOW], request.app[CONFIG]
    body = await page.table_json(uow, utc_now(), await admins.own(uow, config))
    return web.json_response(body | {"main_admin": admins.is_main(config, request[USER_ID])})


async def put_reels(request: web.Request) -> web.Response:
    uow, body = request[UOW], await _body(request, "prizes", "settings", "was")
    wins, settings = _wins(body["prizes"]), _settings(body["settings"])
    seen = _seen(body["was"], settings)
    try:
        await table.save_table(uow, wins, settings, seen)
    except table.TableChanged as changed:
        return refusal(changed, CHANGED)
    except Notice as refused:
        raise Notice(page.as_page(str(refused))) from refused
    await uow.commit()  # the answer counts every spin ever made: no other writer waits for that
    return await get_reels(request)


async def check_reels(request: web.Request) -> web.Response:
    body = await _body(request, "prizes", "settings")
    try:
        verdict = await table.judge(
            request[UOW], _wins(body["prizes"]), _settings(body["settings"])
        )
    except table.TableChanged as changed:
        return refusal(changed, CHANGED)
    return web.json_response(page.verdict_json(verdict))


def _number(request: web.Request, name: str, default: str) -> int:
    raw = request.query.get(name, default)
    if not (raw.isascii() and raw.isdigit() and len(raw) <= DIGITS):
        raise Notice(t(BAD_REQUEST))
    return int(raw)


async def get_spins(request: web.Request) -> web.Response:
    uow = request[UOW]
    before = _number(request, "before", "0") or None
    own = await admins.own(uow, request.app[CONFIG])
    return web.json_response(await page.spins_json(uow, before, own))


async def get_report(request: web.Request) -> web.Response:
    uow, config = request[UOW], request.app[CONFIG]
    days = _number(request, "days", DEFAULT_DAYS)
    if days not in DAYS:
        raise Notice(t(BAD_REQUEST))
    own = await admins.own(uow, config)
    return web.json_response(await page.report_json(uow, days, utc_now(), own))


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/reels", get_reels)
    app.router.add_put("/api/admin/reels", put_reels)
    app.router.add_post("/api/admin/reels/check", check_reels)
    app.router.add_get("/api/admin/reels/spins", get_spins)
    app.router.add_get("/api/admin/reels/report", get_report)
