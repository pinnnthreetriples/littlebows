"""/w/ws: the open page's websocket, for what the bot sends on its own (hub.py).

A browser cannot put a header on a websocket, so the page's first message is its session:
`{"session": "..."}`. A socket that does not send a valid one in time is closed. It lives as
long as that session (hub.py asks `version` before it pushes)."""

import asyncio
import contextlib

from aiohttp import WSMsgType, web
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import site_visits
from shop_bot.services.web_access import SESSION, BadToken, verify
from shop_bot.webapp.keys import CONFIG, MAKER
from shop_bot.webchat.auth import identify
from shop_bot.webchat.hub import BUSY, ENDED
from shop_bot.webchat.keys import CHAT

HELLO_SECONDS = 10
HEARTBEAT = 25  # seconds: Cloudflare closes a socket that is quiet for 100


async def version(maker: async_sessionmaker, user_id: int) -> int | None:
    """hub.Check: the version of the sessions the user's pages may have now. None when they may
    have none: the user is banned, or gone (a guest moved to Telegram)."""
    async with maker() as session:
        uow = Uow(session)
        record = await uow.users.get(user_id)
        access = await uow.web_chat.access(user_id)
    if record is None or record.banned or access is None:
        return None
    return access.version


async def _hello(request: web.Request, socket: web.WebSocketResponse) -> tuple[int, int] | None:
    """The user and the session's version, of a valid session."""
    with contextlib.suppress(TimeoutError, ValueError, TypeError, BadToken):
        first = await asyncio.wait_for(socket.receive_json(), HELLO_SECONDS)
        token = str(first.get("session") or "") if isinstance(first, dict) else ""
        bot_token = request.app[CONFIG].bot_token.get_secret_value()
        who = await identify(request.app[MAKER], bot_token, token)
        if not isinstance(who, web.Response):
            return who.id, verify(bot_token, SESSION, token).version
    return None


async def socket(request: web.Request) -> web.WebSocketResponse:
    ws = web.WebSocketResponse(heartbeat=HEARTBEAT, max_msg_size=4096)
    await ws.prepare(request)
    hello = await _hello(request, ws)
    if hello is None:
        await ws.close(code=ENDED, message=b"session")
        return ws
    user_id, its_version = hello
    hub = request.app[CHAT].hub
    if not await hub.join(user_id, ws, its_version):
        await ws.close(code=BUSY, message=b"busy")
        return ws
    site_visits.ONLINE.opened(user_id)
    await ws.send_json({"op": "ready"})
    try:
        async for message in ws:  # the page sends nothing else; reading keeps the socket alive
            if message.type == WSMsgType.ERROR:
                break
    finally:
        hub.leave(user_id, ws)
        site_visits.ONLINE.closed(user_id)
    return ws


def add_routes(app: web.Application) -> None:
    app.router.add_get("/w/ws", socket)
