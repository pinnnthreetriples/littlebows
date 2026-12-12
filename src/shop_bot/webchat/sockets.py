"""/w/ws: the open page's websocket, for what the bot sends on its own (hub.py).

A browser cannot put a header on a websocket, so the page's first message is its session:
`{"session": "..."}`. A socket that does not send a valid one in time is closed."""

import asyncio
import contextlib

from aiohttp import WSMsgType, web

from shop_bot.services import site_visits
from shop_bot.webapp.keys import CONFIG, MAKER
from shop_bot.webchat.auth import identify
from shop_bot.webchat.keys import CHAT

HELLO_SECONDS = 10
HEARTBEAT = 25  # seconds: Cloudflare closes a socket that is quiet for 100


async def _hello(request: web.Request, socket: web.WebSocketResponse) -> int | None:
    with contextlib.suppress(TimeoutError, ValueError, TypeError):
        first = await asyncio.wait_for(socket.receive_json(), HELLO_SECONDS)
        token = str(first.get("session") or "") if isinstance(first, dict) else ""
        bot_token = request.app[CONFIG].bot_token.get_secret_value()
        who = await identify(request.app[MAKER], bot_token, token)
        if not isinstance(who, web.Response):
            return who.id
    return None


async def socket(request: web.Request) -> web.WebSocketResponse:
    ws = web.WebSocketResponse(heartbeat=HEARTBEAT, max_msg_size=4096)
    await ws.prepare(request)
    user_id = await _hello(request, ws)
    if user_id is None:
        await ws.close(code=4401, message=b"session")
        return ws
    hub = request.app[CHAT].hub
    hub.join(user_id, ws)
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
