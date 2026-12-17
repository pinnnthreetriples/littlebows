"""The page a Discord «Играть» link opens: it trades the one-time link for a session of the game."""

from aiohttp import web

from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.webapp import discord_login as login
from shop_bot.webapp.auth import InitDataError
from shop_bot.webapp.keys import CONFIG, USED_LINKS

LINK_EXPIRED = mark("Ссылка устарела или уже использована. Открой игры в Discord заново.")


def _refusal() -> web.Response:
    with using(BASE):
        return web.Response(text=t(LINK_EXPIRED), status=403)


async def discord_login(request: web.Request) -> web.StreamResponse:
    app = request.app
    token = app[CONFIG].bot_token.get_secret_value()
    try:
        claims = login.verify(token, login.LINK, request.query.get(login.LINK_PARAM, ""))
    except InitDataError:
        return _refusal()
    if not app[USED_LINKS].take(claims):
        return _refusal()
    session = login.issue(token, login.SESSION, claims.user_id, login.SESSION_SECONDS)
    raise web.HTTPFound(f"/next/#{login.SESSION_FRAGMENT}={session}")


def add_routes(app: web.Application) -> None:
    app.router.add_get(login.LOGIN_PATH, discord_login)
