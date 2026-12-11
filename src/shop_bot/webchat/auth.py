"""Who is asking the web chat's API, and how often a code may be tried."""

import time
from collections import deque
from collections.abc import Awaitable, Callable

from aiogram.types import User
from aiohttp import web
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.i18n import guess, t, using
from shop_bot.services.identity import is_web_guest
from shop_bot.services.web_access import SESSION, BadToken, Claims, current, session_for, verify
from shop_bot.webapp.keys import CONFIG, MAKER
from shop_bot.webchat.updates import person

SCHEME = "wcs "
WINDOW = 600  # seconds
PER_ADDRESS = 10  # tries of a code from one address per window
OVERALL = 300  # tries from everyone per window: a guesser with many addresses is slowed too
GUESTS_PER_ADDRESS = 20  # new guests from one address per window (a carrier's shared address)
GUESTS_OVERALL = 600  # new guests from everyone per window
EMOJI_PER_ADDRESS = 300  # emoji pictures not yet kept, asked from one address per window
EMOJI_OVERALL = 3000  # the same from everyone per window: each may be a call to Telegram
ACTIONS_PER_USER = 300  # messages and button presses of one user per window
ACTIONS_OVERALL = 30_000  # the same from everyone per window: each runs the bot's handlers
WHO = web.RequestKey("web_person", User)


class Attempts:
    """Tries of a code, per address and in all, over the last WINDOW seconds."""

    def __init__(self, per_address: int = PER_ADDRESS, overall: int = OVERALL) -> None:
        self._seen: dict[str, deque[float]] = {}
        self._all: deque[float] = deque()
        self._per_address, self._overall = per_address, overall

    def allow(self, address: str, now: float | None = None) -> bool:
        moment = time.monotonic() if now is None else now
        mine = self._seen.setdefault(address, deque())
        for found in (mine, self._all):
            while found and found[0] < moment - WINDOW:
                found.popleft()
        if len(mine) >= self._per_address or len(self._all) >= self._overall:
            return False
        mine.append(moment)
        self._all.append(moment)
        if len(self._seen) > 10_000:  # forget the quiet addresses
            self._seen = {k: v for k, v in self._seen.items() if v}
        return True


class UsedLinks:
    """The one-time links already opened, until they would have expired anyway."""

    def __init__(self) -> None:
        self._seen: dict[str, int] = {}

    def take(self, claims: Claims) -> bool:
        now = time.time()
        self._seen = {nonce: until for nonce, until in self._seen.items() if until >= now}
        if claims.nonce in self._seen:
            return False
        self._seen[claims.nonce] = claims.expires
        return True


def address(request: web.Request) -> str:
    """The visitor's address: Cloudflare's tunnel tells it, the socket is the tunnel's."""
    return request.headers.get("CF-Connecting-IP") or request.remote or "?"


def refusal(status: int, error: str, message: str = "", **extra: str) -> web.Response:
    return web.json_response({"error": error, "message": message, **extra}, status=status)


async def _moved(uow: Uow, bot_token: str, token: str) -> web.Response | None:
    """A guest's session after the guest went to Telegram: the answer carries the Telegram
    account's session, which the page takes instead (api.js)."""
    try:
        claims = verify(bot_token, SESSION, token)
    except BadToken:
        return None
    guest = await uow.web_chat.guest(claims.user_id) if is_web_guest(claims.user_id) else None
    if guest is None or guest.merged_into is None:
        return None
    session = await session_for(uow, bot_token, guest.merged_into)
    await uow.commit()
    return refusal(401, "moved", session=session)


async def identify(maker: async_sessionmaker, bot_token: str, token: str) -> User | web.Response:
    """The user of a session, or the answer that refuses it."""
    async with maker() as session:
        uow = Uow(session)
        try:
            claims = await current(uow, bot_token, SESSION, token)
        except BadToken:
            return await _moved(uow, bot_token, token) or refusal(401, "session")
        record = await uow.users.get(claims.user_id)
        if record is None:
            return refusal(401, "session")
        if record.banned:
            with using(record.lang or guess(None)):
                return refusal(403, "blocked", t(admins.BLOCKED))
        return person(record.id, record.first_name, record.username, record.lang)


Handler = Callable[[web.Request], Awaitable[web.StreamResponse]]


def signed_in(handler: Handler) -> Handler:
    """Lets the handler run only for a valid session; `request[WHO]` is its user."""

    async def guarded(request: web.Request) -> web.StreamResponse:
        header = request.headers.get("Authorization", "")
        token = header[len(SCHEME) :] if header.startswith(SCHEME) else ""
        bot_token = request.app[CONFIG].bot_token.get_secret_value()
        who = await identify(request.app[MAKER], bot_token, token)
        if isinstance(who, web.Response):
            return who
        request[WHO] = who
        return await handler(request)

    return guarded
