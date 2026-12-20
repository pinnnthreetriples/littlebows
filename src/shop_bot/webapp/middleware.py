"""Every /api request: who is asking, a unit of work of its own, and the error answers."""

import logging

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, guess, mark, t, using
from shop_bot.webapp import discord_login
from shop_bot.webapp.auth import InitDataError, WebUser, validate_init_data
from shop_bot.webapp.keys import CONFIG, IS_ADMIN, MAKER, ON_SITE, UOW, USER_ID

logger = logging.getLogger(__name__)

SCHEME = "tma "
ADMIN_PATH = "/api/admin/"
UNAUTHORIZED = mark("Открой игры из бота.")
FORBIDDEN = mark("Это доступно только администраторам.")
PLAY_IN_TELEGRAM = mark("Играть можно только в Telegram.")
FAILED = mark("Что-то пошло не так, попробуй ещё раз")


def _notice(message: str, status: int = 400) -> web.Response:
    return web.json_response({"error": "notice", "message": message}, status=status)


def _web_user(request: web.Request, bot_token: str) -> tuple[WebUser, int | None]:
    """Who is asking: a Telegram initData (`tma `) or a session (`dcs `) of the Discord login or
    of the web chat. The second is the web chat session's version (None for the others)."""
    header = request.headers.get("Authorization", "")
    if header.startswith(discord_login.SCHEME):
        session = header[len(discord_login.SCHEME) :]
        web_chat = session.startswith(f"{discord_login.WEB}.")
        kind = discord_login.WEB if web_chat else discord_login.SESSION
        claims = discord_login.verify(bot_token, kind, session)
        return WebUser(claims.user_id, "", None, None), claims.version
    init_data = header[len(SCHEME) :] if header.startswith(SCHEME) else ""
    return validate_init_data(init_data, bot_token), None


def _refused(error: str, message: str, status: int) -> web.Response:
    with using(BASE):
        return web.json_response({"error": error, "message": t(message)}, status=status)


async def _signed_out(uow: Uow, user_id: int, version: int | None) -> bool:
    """A web chat's session after «Выйти на всех устройствах» (services/web_access.py)."""
    if version is None:
        return False
    access = await uow.web_chat.access(user_id)
    return access is None or access.version != version


@web.middleware
async def api_guard(request: web.Request, handler) -> web.StreamResponse:
    if not request.path.startswith("/api/"):
        return await handler(request)
    app = request.app
    token = app[CONFIG].bot_token.get_secret_value()
    try:
        web_user, version = _web_user(request, token)
    except InitDataError:
        return _refused("unauthorized", UNAUTHORIZED, 401)
    async with app[MAKER]() as session:
        uow = Uow(session)
        if await _signed_out(uow, web_user.id, version):
            return _refused("unauthorized", UNAUTHORIZED, 401)
        # Admin rights come only with Telegram's initData, never with a session the site gave.
        is_admin = version is None and await admins.is_admin(uow, app[CONFIG], web_user.id)
        if request.path.startswith(ADMIN_PATH) and not is_admin:
            return _refused("forbidden", FORBIDDEN, 403)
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
            request[ON_SITE] = version is not None
            if request[ON_SITE] and request.method != "GET":
                return web.json_response(
                    {"error": "telegram_only", "message": t(PLAY_IN_TELEGRAM)}, status=403
                )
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
