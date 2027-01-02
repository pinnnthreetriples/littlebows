"""Every /api request: who is asking, a unit of work of its own, and the error answers."""

import ipaddress
import logging
import time

from aiohttp import web
from sqlalchemy.exc import IntegrityError

from shop_bot import sentry
from shop_bot.db.models.shop import User
from shop_bot.repos.day_visits import GAME
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal, admins, day_visits, suspicion
from shop_bot.services.errors import Notice
from shop_bot.services.games.antifraud import signal_hash
from shop_bot.services.i18n import BASE, guess, mark, t, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.staff.attribution import attribute_launch
from shop_bot.webapp.auth import BadSignature, InitDataError, WebUser, validate_init_data
from shop_bot.webapp.events import PATH as EVENTS_PATH
from shop_bot.webapp.keys import CONFIG, IS_ADMIN, MAKER, UOW, USER_ID

logger = logging.getLogger(__name__)

SCHEME = "tma "
ADMIN_PATH = "/api/admin/"
SIGNAL_PATHS = frozenset(
    {
        "/api/state",
        "/api/play",
        "/api/reels/spin",
        "/api/room/spin",
        "/api/withdraw",
    }
)
SIGNAL_TTL = 3600.0  # refresh one (user, ip, ua) signal in SQLite at most once an hour
SIGNAL_CACHE_MAX = 10_000
_SIGNAL_SEEN: dict[tuple[int, str, str], float] = {}
_LAUNCH_SEEN: set[tuple[int, str, int]] = set()
UNAUTHORIZED = mark("Открой игры из бота.")
FORBIDDEN = mark("Это доступно только администраторам.")
FAILED = mark("Что-то пошло не так, попробуй ещё раз")


def _notice(message: str, status: int = 400) -> web.Response:
    return web.json_response({"error": "notice", "message": message}, status=status)


def _web_user(request: web.Request, bot_token: str) -> WebUser:
    """Who is asking: Telegram Mini App `initData` (`tma `). Site sessions are refused."""
    header = request.headers.get("Authorization", "")
    init_data = header[len(SCHEME) :] if header.startswith(SCHEME) else ""
    return validate_init_data(init_data, bot_token)


def _count_forged(error: InitDataError) -> None:
    """An expired or a missing signature is an honest page's; a wrong one is told to the admins."""
    if isinstance(error, BadSignature):
        suspicion.record(suspicion.UNSIGNED)


def _refused(error: str, message: str, status: int) -> web.Response:
    with using(BASE):
        return web.json_response({"error": error, "message": t(message)}, status=status)


def _trusted_proxy(remote: str | None) -> bool:
    """Only trust proxy headers when the peer is loopback/private (local Cloudflare tunnel)."""
    if not remote:
        return False
    try:
        addr = ipaddress.ip_address(remote)
    except ValueError:
        return False
    return addr.is_loopback or addr.is_private


def _client_signal(request: web.Request, secret: str) -> tuple[str, str]:
    """HMAC-hashed (ip, device) signal for antifraud tracking; empty strings when absent."""
    remote = request.remote or ""
    if _trusted_proxy(remote):
        forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        ip = request.headers.get("CF-Connecting-IP", "").strip() or forwarded or remote
    else:
        ip = remote
    ua = f"{request.headers.get('User-Agent', '')}|{request.headers.get('Accept-Language', '')}"
    return signal_hash(ip, secret), signal_hash(ua, secret)


async def _record_signal(request: web.Request, uow: Uow, user_id: int, secret: str) -> None:
    """Best-effort, hourly-throttled signal write; never breaks the player's request."""
    if request.path not in SIGNAL_PATHS:
        return
    ip_hash, ua_hash = _client_signal(request, secret)
    if not (ip_hash or ua_hash):
        return
    key = (user_id, ip_hash, ua_hash)
    now_mono = time.monotonic()
    if now_mono - _SIGNAL_SEEN.get(key, -SIGNAL_TTL) < SIGNAL_TTL:
        return
    try:
        await uow.antifraud.record_signal(user_id, ip_hash, ua_hash, utc_now())
        await uow.commit()
    except Exception as error:
        await uow.rollback()
        logger.warning("Failed to record antifraud signal for %s: %s", user_id, error)
        return
    if len(_SIGNAL_SEEN) >= SIGNAL_CACHE_MAX:
        _SIGNAL_SEEN.clear()
    _SIGNAL_SEEN[key] = now_mono


def _launch_key(who: WebUser, param: str) -> tuple[int, str, int]:
    return (who.id, param.lower(), who.auth_date)


def _launch_dedup_key(who: WebUser, param: str) -> str:
    return f"tma:{who.id}:{param.lower()}:{who.auth_date}"


def _mark_launch_seen(who: WebUser, param: str) -> None:
    if len(_LAUNCH_SEEN) >= SIGNAL_CACHE_MAX:
        _LAUNCH_SEEN.clear()
    _LAUNCH_SEEN.add(_launch_key(who, param))


async def _newcomer(uow: Uow, who: WebUser) -> User:
    """The game's first requests come together: each finds no record, and only one can add it."""
    param = who.start_param
    need_attr = bool(param and _launch_key(who, param) not in _LAUNCH_SEEN)
    dedup = _launch_dedup_key(who, param) if param else None
    try:
        record, new = await uow.users.touch(who.id, who.username, who.first_name, "webapp")
        if param and need_attr and dedup:
            await attribute_launch(uow, who.id, param, is_new_user=new, dedup_key=dedup)
        await uow.commit()
    except IntegrityError:
        await uow.rollback()
        record = await uow.users.get(who.id)
        if record is None:
            raise
        if param and need_attr and dedup and await uow.staff.attribution(who.id) is None:
            await attribute_launch(uow, who.id, param, is_new_user=True, dedup_key=dedup)
            await uow.commit()
            _mark_launch_seen(who, param)
        return record
    if param and need_attr:
        _mark_launch_seen(who, param)
    return record


async def _returning_launch(uow: Uow, who: WebUser) -> None:
    param = who.start_param
    if not param or _launch_key(who, param) in _LAUNCH_SEEN:
        return
    await attribute_launch(
        uow, who.id, param, is_new_user=False, dedup_key=_launch_dedup_key(who, param)
    )
    await uow.commit()
    _mark_launch_seen(who, param)


@web.middleware
async def api_guard(request: web.Request, handler) -> web.StreamResponse:
    if not request.path.startswith("/api/"):
        return await handler(request)
    app = request.app
    token = app[CONFIG].bot_token.get_secret_value()
    try:
        web_user = _web_user(request, token)
    except InitDataError as error:
        _count_forged(error)
        return _refused("unauthorized", UNAUTHORIZED, 401)
    async with app[MAKER]() as session:
        uow = Uow(session)
        is_admin = await admins.is_admin(uow, app[CONFIG], web_user.id)
        if request.path.startswith(ADMIN_PATH) and not is_admin:
            return _refused("forbidden", FORBIDDEN, 403)
        sentry.set_user(app[CONFIG], web_user.id)
        record = await uow.users.get(web_user.id)
        if record is None:
            record = await _newcomer(uow, web_user)
        else:
            await _returning_launch(uow, web_user)
        with using(record.lang or guess(web_user.language_code)):
            if record.blocked or (record.banned and not is_admin):
                message = t(admins.BLOCKED)
                return web.json_response({"error": "blocked", "message": message}, status=403)
            request[UOW], request[USER_ID], request[IS_ADMIN] = uow, web_user.id, is_admin
            if request.path.startswith(ADMIN_PATH):
                admin_journal.watch(uow, web_user.id)
            response = await _answer(request, handler, uow, token)
    if request.path != EVENTS_PATH:  # the page sends those by itself, also as it is being closed
        day_visits.came(app[MAKER], app[CONFIG].tz, web_user.id, GAME)
    return response


async def _answer(request: web.Request, handler, uow: Uow, secret: str) -> web.StreamResponse:
    try:
        response = await handler(request)
        await uow.commit()
    except Notice as notice:
        return _notice(str(notice))
    except web.HTTPException:
        raise
    except Exception:
        logger.exception("Mini App request %s %s failed", request.method, request.path)
        return _notice(t(FAILED), 500)
    await _record_signal(request, uow, request[USER_ID], secret)
    return response
