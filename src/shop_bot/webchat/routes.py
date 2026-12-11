"""The web chat's API under /w/api/ and its file addresses under /w/file/.

Signing in: «Начать» (`/guest`, a guest's account without Telegram), a code (`/login`) or the
bot's one-time link (`/link`) gives a session. With it the
page reads its chat (`/me`), sends what the user typed (`/send`) or pressed (`/press`) and gets
the bot's answer in the reply; later messages come through the websocket (sockets.py)."""

from typing import Any

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services import web_access, web_guests
from shop_bot.services.i18n import guess, mark, t, using
from shop_bot.services.identity import is_web_guest
from shop_bot.services.throttle import TOO_OFTEN
from shop_bot.services.web_access import LINK, BadToken
from shop_bot.webapp import discord_login
from shop_bot.webapp.keys import BOT, CONFIG, MAKER
from shop_bot.webchat import animated, files, human
from shop_bot.webchat import emoji as stickers
from shop_bot.webchat.auth import WHO, address, refusal, signed_in
from shop_bot.webchat.keys import (
    ACTIONS,
    ANIMATED,
    ATTEMPTS,
    CHAT,
    DRIVER,
    EMOJI,
    EMOJI_ASKS,
    GUESTS,
    USED,
)

STALE = mark("Эта кнопка устарела. Нажмите /start.")
MAX_DATA = 64  # Telegram's limit for a button's data


async def _json(request: web.Request) -> dict[str, Any]:
    try:
        found = await request.json()
    except ValueError:
        return {}
    return found if isinstance(found, dict) else {}


def _token(request: web.Request) -> str:
    return request.app[CONFIG].bot_token.get_secret_value()


async def _session_for(request: web.Request, user_id: int) -> web.Response:
    async with request.app[MAKER]() as session:
        uow = Uow(session)
        token = await web_access.session_for(uow, _token(request), user_id)
        await uow.commit()
    return web.json_response({"session": token})


async def _human(request: web.Request, body: dict[str, Any]) -> bool:
    token, why = str(body.get("check") or ""), str(body.get("why") or "")
    return await human.passed(request.app[CONFIG], token, address(request), why)


async def login(request: web.Request) -> web.Response:
    """A code typed on the page."""
    if not request.app[ATTEMPTS].allow(address(request)):
        return refusal(429, "slow")
    body = await _json(request)
    if not await _human(request, body):
        return refusal(403, "check")
    code = str(body.get("code") or "")[:32]
    async with request.app[MAKER]() as session:
        user_id = await web_access.user_of_code(Uow(session), code)
    if user_id is None:
        return refusal(401, "code")
    return await _session_for(request, user_id)


async def guest(request: web.Request) -> web.Response:
    """«Начать»: a new guest, at home on the site until the bot is opened in Telegram."""
    if not request.app[GUESTS].allow(address(request)):
        return refusal(429, "slow")
    if not await _human(request, await _json(request)):
        return refusal(403, "check")
    async with request.app[MAKER]() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        token = await web_access.session_for(uow, _token(request), guest_id)
        await uow.commit()
    return web.json_response({"session": token})


async def link(request: web.Request) -> web.Response:
    """The one-time link of the bot's «🌐 Открыть веб-версию»."""
    token = str((await _json(request)).get("token") or "")[:256]
    async with request.app[MAKER]() as session:
        try:
            claims = await web_access.current(Uow(session), _token(request), LINK, token)
        except BadToken:
            return refusal(401, "link")
    if not request.app[USED].take(claims):
        return refusal(401, "link")
    return await _session_for(request, claims.user_id)


async def hello(request: web.Request) -> web.Response:
    """The bot's name for the sign-in page: where to get a code."""
    bot = await request.app[BOT].me()
    check = human.site_key(request.app[CONFIG])
    return web.json_response({"bot": bot.username or "", "title": bot.first_name, "check": check})


@signed_in
async def me(request: web.Request) -> web.Response:
    who, chat = request[WHO], request.app[CHAT]
    bot = await request.app[BOT].me()
    guest = is_web_guest(who.id)
    telegram = (
        web_guests.adopt_link(bot.username or "", _token(request), who.id)
        if guest
        else f"https://t.me/{bot.username or ''}"
    )
    return web.json_response(
        {
            "guest": guest,
            "telegram": telegram,
            "name": "" if guest else who.first_name,
            "lang": who.language_code,
            "bot": bot.username or "",
            "title": bot.first_name,
            "messages": await chat.history(who.id),
            "keyboard": await chat.store.keyboard(who.id),
        }
    )


async def _answered(request: web.Request, ops: list) -> web.Response:
    """The bot's answer, with the user's language: a language picked in the bot is the page's."""
    async with request.app[MAKER]() as session:
        record = await Uow(session).users.get(request[WHO].id)
    return web.json_response({"ops": ops, "lang": record.lang if record else None})


def _too_often(request: web.Request) -> web.Response | None:
    """The refusal for a user who sends or presses more than a person would."""
    if request.app[ACTIONS].allow(str(request[WHO].id)):
        return None
    with using(request[WHO].language_code or guess(None)):
        return refusal(429, "slow", t(TOO_OFTEN))


@signed_in
async def send(request: web.Request) -> web.Response:
    if refused := _too_often(request):
        return refused
    text = str((await _json(request)).get("text") or "")
    return await _answered(request, await request.app[DRIVER].say(request[WHO], text))


@signed_in
async def press(request: web.Request) -> web.Response:
    if refused := _too_often(request):
        return refused
    body = await _json(request)
    data = str(body.get("data") or "")[:MAX_DATA]
    message_id = body.get("id")
    if not isinstance(message_id, int):
        return refusal(400, "bad")
    ops = await request.app[DRIVER].press(request[WHO], message_id, data)
    if ops is None:
        with using(request[WHO].language_code or guess(None)):
            return refusal(409, "stale", t(STALE))
    return await _answered(request, ops)


@signed_in
async def new_code(request: web.Request) -> web.Response:
    async with request.app[MAKER]() as session:
        uow = Uow(session)
        code = await web_access.new_code(uow, request[WHO].id)
        await uow.commit()
    return web.json_response({"code": code})


@signed_in
async def log_out_all(request: web.Request) -> web.Response:
    async with request.app[MAKER]() as session:
        uow = Uow(session)
        await web_access.log_out_all(uow, request[WHO].id)
        await uow.commit()
    return web.json_response({})


@signed_in
async def play(request: web.Request) -> web.Response:
    """A Mini App button: the games page, signed in as this user (as from Discord)."""
    url = str((await _json(request)).get("url") or "")
    base = request.app[CONFIG].webapp_url.rstrip("/")
    if not base or not (url == base or url.startswith((base + "/", base + "?", base + "#"))):
        return refusal(400, "bad")
    session = discord_login.issue(
        _token(request), discord_login.SESSION, request[WHO].id, discord_login.SESSION_SECONDS
    )
    page = url.split("#", 1)[0]
    return web.json_response({"url": f"{page}#{discord_login.SESSION_FRAGMENT}={session}"})


async def file(request: web.Request) -> web.StreamResponse:
    try:
        ref, kind = files.read_token(_token(request), request.match_info["token"])
        path = await files.local_path(request.app[BOT], ref)
    except files.Missing as error:
        raise web.HTTPNotFound from error
    return web.FileResponse(path, headers={"Content-Type": files.TYPES.get(kind, "")})


@signed_in
async def emoji(request: web.Request) -> web.StreamResponse:
    """A custom emoji's file, by its id; 404 when Telegram does not give it (the page keeps the
    plain emoji)."""
    emoji_id = request.match_info["id"]
    if not stickers.valid(emoji_id):
        raise web.HTTPNotFound
    path = stickers.cached(emoji_id)
    if path is None:
        if not request.app[EMOJI_ASKS].allow(str(request[WHO].id)):
            return refusal(429, "slow")
        try:
            path = await request.app[EMOJI].path(emoji_id)
        except files.Missing as error:
            raise web.HTTPNotFound from error
    return web.FileResponse(path, headers={"Content-Type": stickers.TYPES[path.suffix]})


@signed_in
async def animated_keys(request: web.Request) -> web.Response:
    """The emoji that have Telegram's animation (animated.py); the page draws only these. While
    Telegram gives none the answer is 503, which no browser keeps (static_files.py)."""
    keys = await request.app[ANIMATED].keys()
    return web.json_response({"keys": keys}, status=200 if keys else 503)


@signed_in
async def animated_emoji(request: web.Request) -> web.StreamResponse:
    """An ordinary emoji's animation, by its key; 404 when it has none (the plain emoji stays)."""
    key = request.match_info["key"]
    if not animated.valid(key):
        raise web.HTTPNotFound
    path = stickers.cached(animated.name_of(key))
    if path is None:
        if not request.app[EMOJI_ASKS].allow(str(request[WHO].id)):
            return refusal(429, "slow")
        try:
            path = await request.app[ANIMATED].path(key)
        except files.Missing as error:
            raise web.HTTPNotFound from error
    return web.FileResponse(path, headers={"Content-Type": stickers.TYPES[path.suffix]})


def add_routes(app: web.Application) -> None:
    app.router.add_get("/w/api/hello", hello)
    app.router.add_post("/w/api/guest", guest)
    app.router.add_post("/w/api/login", login)
    app.router.add_post("/w/api/link", link)
    app.router.add_get("/w/api/me", me)
    app.router.add_post("/w/api/send", send)
    app.router.add_post("/w/api/press", press)
    app.router.add_post("/w/api/code", new_code)
    app.router.add_post("/w/api/logout", log_out_all)
    app.router.add_post("/w/api/play", play)
    app.router.add_get("/w/api/emoji/{id}", emoji)
    app.router.add_get("/w/api/anim", animated_keys)
    app.router.add_get("/w/api/anim/{key}", animated_emoji)
    app.router.add_get("/w/file/{token}", file)
