"""The newbies' scenarios in the Mini App's editor: /api/admin/scenarios*.

Only admins get here (api_guard). Every change goes through services/games/scenario_rules.py,
the rules the bot's «🎬 Сценарии» uses, and answers with all the scenarios as they are now."""

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import scenario_rules as rules
from shop_bot.webapp.admin_api import BAD, _id, _known
from shop_bot.webapp.api import body_of
from shop_bot.webapp.keys import UOW


async def _answer(uow: Uow) -> web.Response:
    return web.json_response({"scenarios": await rules.scenarios_json(uow)})


async def add_scenario(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    _known(body, "title", "steps")
    await rules.create(uow, body.get("title"), body.get("steps"))
    return await _answer(uow)


async def patch_scenario(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    scenario_id = _id(request, "scenario_id")
    _known(body, "title", "steps", "enabled")
    if "enabled" in body:
        if not isinstance(body["enabled"], bool) or len(body) > 1:
            raise Notice(BAD)
        await rules.switch(uow, scenario_id, body["enabled"])
    else:
        await rules.update(uow, scenario_id, body.get("title"), body.get("steps"))
    return await _answer(uow)


async def copy_scenario(request: web.Request) -> web.Response:
    uow = request[UOW]
    await rules.copy(uow, _id(request, "scenario_id"))
    return await _answer(uow)


async def delete_scenario(request: web.Request) -> web.Response:
    uow = request[UOW]
    await rules.delete(uow, _id(request, "scenario_id"))
    return await _answer(uow)


def add_routes(app: web.Application) -> None:
    router = app.router
    router.add_post("/api/admin/scenarios", add_scenario)
    router.add_patch("/api/admin/scenarios/{scenario_id}", patch_scenario)
    router.add_post("/api/admin/scenarios/{scenario_id}/copy", copy_scenario)
    router.add_delete("/api/admin/scenarios/{scenario_id}", delete_scenario)
