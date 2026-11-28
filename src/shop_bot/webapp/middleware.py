"""Every /api request: who is asking, a unit of work of its own, and the error answers."""

import logging

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, guess, mark, t, using
from shop_bot.webapp import discord_login
from shop_bot.webapp.auth import InitDataError, WebUser, validate_init_data
from shop_bot.webapp.keys import CONFIG, IS_ADMIN, MAKER, UOW, USER_ID

logger = logging.getLogger(__name__)

SCHEME = "tma "
ADMIN_PATH = "/api/admin/"
UNAUTHORIZED = mark("Откройте игры из бота.")
FORBIDDEN = mark("Это доступно только администраторам.")
FAILED = mark("Что-то пошло не так, попробуйте ещё раз")


def _notice(message: str, status: int = 400) -> web.Response:
    return web.json_response({"error": "notice", "message": message}, status=status)


def _web_user(request: web.Request, bot_token: str) -> WebUser:
    """Who is asking: a Telegram initData (`tma `) or a session of the Discord login (`dcs `)."""
    header = request.headers.get("Authorization", "")
    if header.startswith(discord_login.SCHEME):
        session = header[len(discord_login.SCHEME) :]
        claims = discord_login.verify(bot_token, discord_login.SESSION, session)
        return WebUser(claims.user_id, "", None, None)
    init_data = header[len(SCHEME) :] if header.startswith(SCHEME) else ""
    return validate_init_data(init_data, bot_token)


@web.middleware
async def api_guard(request: web.Request, handler) -> web.StreamResponse:
    if not request.path.startswith("/api/"):
        return await handler(request)
    app = request.app
    token = app[CONFIG].bot_token.get_secret_value()
    try:
        web_user = _web_user(request, token)
    except InitDataError:
        with using(BASE):
            return web.json_response(
                {"error": "unauthorized", "message": t(UNAUTHORIZED)}, status=401
            )
    async with app[MAKER]() as session:
        uow = Uow(session)
        is_admin = await admins.is_admin(uow, app[CONFIG], web_user.id)
        if request.path.startswith(ADMIN_PATH) and not is_admin:
            with using(BASE):
                return web.json_response(
                    {"error": "forbidden", "message": t(FORBIDDEN)}, status=403
                )
        record = await uow.users.get(web_user.id)
        if record is None:
            record, _ = await uow.users.touch(
                web_user.id, web_user.username, web_user.first_name, "webapp"
            )
            await uow.commit()
        with using(record.lang or guess(web_user.language_code)):
            if record.blocked or (record.banned and not is_admin):
                message = t(admins.BLOCKED)
                return web.json_response({"error": "blocked", "message": message}, status=403)
            request[UOW], request[USER_ID], request[IS_ADMIN] = uow, web_user.id, is_admin
            return await _answer(request, handler, uow)


async def _answer(request: web.Request, handler, uow: Uow) -> web.StreamResponse:
    try:
        response = await handler(request)
        await uow.commit()
        return response
    except Notice as notice:
        return _notice(str(notice))
    except web.HTTPException:
        raise
    except Exception:
        logger.exception("Mini App request %s %s failed", request.method, request.path)
        return _notice(t(FAILED), 500)
