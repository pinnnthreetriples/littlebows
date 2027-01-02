"""The web chat's API under /w/api/ and its file addresses under /w/file/.

Signing in: «Начать» (`/guest`, a guest's account without Telegram), a code (`/login`) or the
bot's one-time link (`/link`) gives a session. With it the
page reads its chat (`/me`), sends what the user typed (`/send`) or pressed (`/press`) and gets
the bot's answer in the reply; later messages come through the websocket (sockets.py)."""

from typing import Any

from aiogram.types import User
from aiohttp import web

from shop_bot.repos.day_visits import SITE
from shop_bot.repos.uow import Uow
from shop_bot.services import day_visits, site_visits, web_access, web_guests
from shop_bot.services.games.antifraud import signal_hash
from shop_bot.services.i18n import guess, mark, t, using
from shop_bot.services.identity import is_web_guest
from shop_bot.services.lifetime import utc_now
from shop_bot.services.staff.attribution import claim_web_visit, record_web_visit
from shop_bot.services.throttle import TOO_OFTEN
from shop_bot.services.web_access import LINK, BadToken
from shop_bot.webapp import site_gate
from shop_bot.webapp.keys import BOT, CONFIG, MAKER
from shop_bot.webchat import files, human, page
from shop_bot.webchat.auth import WHO, Attempts, address, identify, network, refusal, signed_in
from shop_bot.webchat.keys import ACTIONS, ATTEMPTS, CHAT, DRIVER, GUESTS, USED

STALE = mark("Эта кнопка устарела. Нажми /start.")
MAX_DATA = 64  # Telegram's limit for a button's data
MAX_ID = 2**63  # a message's number is a signed 64-bit integer in the store
SEEN = "seen"  # /me?seen: the page is in front of the person (chat.js), not a forgotten tab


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
    return await _welcome(request, token)


async def _welcome(request: web.Request, token: str, *, start: bool = False) -> web.Response:
    """A new session with its chat in the same answer: the page draws it without asking /me.
    `start`: the bot is started first (a new guest), so its greeting is in that chat too. A
    session that is refused (a banned account) goes alone: the page hears why from /me."""
    who = await identify(request.app[MAKER], _token(request), token)
    if isinstance(who, web.Response):
        return web.json_response({"session": token})
    _came(request, who)
    if start:
        await request.app[DRIVER].say(who, "/start")
    return web.json_response({"session": token, "me": await _page_of(request, who)})


async def _human(request: web.Request, body: dict[str, Any]) -> bool:
    token, why = str(body.get("check") or ""), str(body.get("why") or "")
    host = request.url.host or ""  # the address the page was opened at, as Cloudflare passes it
    return await human.passed(request.app[CONFIG], token, address(request), host, why)


async def _checked(
    request: web.Request, attempts: Attempts, body: dict[str, Any]
) -> web.Response | None:
    """The refusal of a sign-in too often or by a robot. The robot check comes before the limits
    of the network and of everyone: a try that fails it spends only its own address's tries."""
    if not attempts.mine(address(request)):
        return refusal(429, "slow")
    if not await _human(request, body):
        return refusal(403, "check")
    if not attempts.shared(address(request)):
        return refusal(429, "slow")
    return None


async def login(request: web.Request) -> web.Response:
    """A code typed on the page."""
    body = await _json(request)
    if refused := await _checked(request, request.app[ATTEMPTS], body):
        return refused
    code = str(body.get("code") or "")[:32]
    async with request.app[MAKER]() as session:
        user_id = await web_access.user_of_code(Uow(session), code)
    if user_id is None:
        return refusal(401, "code")
    return await _session_for(request, user_id)


async def guest(request: web.Request) -> web.Response:
    """«Начать»: a new guest, at home on the site until the bot is opened in Telegram."""
    body = await _json(request)
    if refused := await _checked(request, request.app[GUESTS], body):
        return refused
    ref = str(body.get("ref") or "")[:32]
    secret = _token(request)
    ip_hash = signal_hash(address(request), secret)
    ua = f"{request.headers.get('User-Agent', '')}|{request.headers.get('Accept-Language', '')}"
    ua_hash = signal_hash(ua, secret)
    async with request.app[MAKER]() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow, ref_code=ref)
        if ip_hash or ua_hash:
            await uow.antifraud.record_signal(guest_id, ip_hash, ua_hash, utc_now())
        token = await web_access.session_for(uow, secret, guest_id)
        await uow.commit()
    return await _welcome(request, token, start=True)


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
    """The sign-in page's greeting again: the page has it from its HTML (page.py), but asks
    whenever it loads, so this is where the site's openings are counted (site_visits.py)."""
    agent = request.headers.get("User-Agent", "")
    addr = address(request)
    await site_visits.opened(request.app[MAKER], addr, agent, request.app[CONFIG].tz)
    ref = request.query.get("ref", "").strip()[:32]
    if ref and (claimed := claim_web_visit(ref, addr, agent)) is not None:
        async with request.app[MAKER]() as session:
            uow = Uow(session)
            if await record_web_visit(uow, ref, addr, agent, claimed=claimed):
                await uow.commit()
    return web.json_response(await page.greeting(request.app))


async def _page_of(request: web.Request, who: User) -> dict[str, Any]:
    """The whole page of a user: who it is, the chat's messages and the bot's keyboard."""
    chat = request.app[CHAT]
    bot = await request.app[BOT].me()
    username = bot.username or ""
    guest = is_web_guest(who.id)
    telegram = (
        web_guests.adopt_link(username, _token(request), who.id)
        if guest
        else f"https://t.me/{username}"
    )
    return {
        "guest": guest,
        "telegram": telegram,
        "play_url": site_gate.play_url(username, _token(request), who.id),
        "name": "" if guest else who.first_name,
        "lang": who.language_code,
        "bot": username,
        "title": bot.first_name,
        "messages": await chat.history(who.id),
        "keyboard": await chat.store.keyboard(who.id),
    }


def _came(request: web.Request, who: User) -> None:
    """The person is on the site (what they type and press there middlewares/context.py counts)."""
    day_visits.came(request.app[MAKER], request.app[CONFIG].tz, who.id, SITE)


@signed_in
async def me(request: web.Request) -> web.Response:
    """The page as it opens, and again after each drop of its socket: every restart of the bot
    makes all the open tabs ask, so only a page that says it is being looked at is a visit."""
    if SEEN in request.query:
        _came(request, request[WHO])
    return web.json_response(await _page_of(request, request[WHO]))


async def _answered(request: web.Request, ops: list) -> web.Response:
    """The bot's answer, with the user's language: a language picked in the bot is the page's."""
    async with request.app[MAKER]() as session:
        record = await Uow(session).users.get(request[WHO].id)
    return web.json_response({"ops": ops, "lang": record.lang if record else None})


def _too_often(request: web.Request) -> web.Response | None:
    """The refusal for a user who sends or presses more than a person would."""
    who = request[WHO]
    if request.app[ACTIONS].act(who.id, address(request), guest=is_web_guest(who.id)):
        return None
    with using(request[WHO].language_code or guess(None)):
        return refusal(429, "slow", t(TOO_OFTEN))


@signed_in
async def send(request: web.Request) -> web.Response:
    if refused := _too_often(request):
        return refused
    who, text = request[WHO], str((await _json(request)).get("text") or "")
    typed_from = network(address(request)) if is_web_guest(who.id) else None
    return await _answered(request, await request.app[DRIVER].say(who, text, typed_from))


@signed_in
async def press(request: web.Request) -> web.Response:
    if refused := _too_often(request):
        return refused
    body = await _json(request)
    data = str(body.get("data") or "")[:MAX_DATA]
    message_id = body.get("id")
    if isinstance(message_id, bool) or not isinstance(message_id, int):
        return refusal(400, "bad")
    if not 0 < message_id < MAX_ID:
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
    await request.app[CHAT].hub.drop(request[WHO].id)  # the open pages end with their sessions
    return web.json_response({})


@signed_in
async def play(request: web.Request) -> web.Response:
    """Mini App play is Telegram-only; site sessions never receive a game token."""
    with using(request[WHO].language_code or guess(None)):
        return refusal(403, "telegram_only", t(site_gate.PLAY_IN_TELEGRAM))


async def file(request: web.Request) -> web.StreamResponse:
    try:
        ref, kind = files.read_token(_token(request), request.match_info["token"])
        path = await files.local_path(request.app[BOT], ref)
    except files.Missing as error:
        raise web.HTTPNotFound from error
    return web.FileResponse(path, headers={"Content-Type": files.TYPES.get(kind, "")})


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
    app.router.add_get("/w/file/{token}", file)
