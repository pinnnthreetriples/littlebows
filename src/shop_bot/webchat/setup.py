"""Puts the web chat into the Mini App's web server, beside the games."""

import asyncio
from functools import partial

from aiogram import Bot, Dispatcher
from aiohttp import web

from shop_bot.config import Settings
from shop_bot.services import ping_legacy, web_guests
from shop_bot.webapp.keys import MAKER
from shop_bot.webchat import emoji_routes, page, routes, sockets, warm
from shop_bot.webchat.animated import Animated
from shop_bot.webchat.auth import (
    ACTIONS_PER_NETWORK,
    ACTIONS_PER_USER,
    EMOJI_OVERALL,
    EMOJI_PER_ADDRESS,
    GUESTS_OVERALL,
    GUESTS_PER_ADDRESS,
    GUESTS_PER_NETWORK,
    OVERALL,
    PER_ADDRESS,
    PER_NETWORK,
    Attempts,
    UsedLinks,
)
from shop_bot.webchat.bot import WebBot, WebSession
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.driver import Driver
from shop_bot.webchat.emoji import Emoji
from shop_bot.webchat.guests import Adoption, GuestRoute
from shop_bot.webchat.hub import Hub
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
from shop_bot.webchat.store import STORE_URL, ChatStore


def install(app: web.Application, config: Settings, dp: Dispatcher, bot: Bot) -> None:
    """`bot` is the shop bot: what the web chat does not keep goes to Telegram through it."""
    app.middlewares.append(page.friendly_404)
    token = config.bot_token.get_secret_value()
    store = ChatStore(STORE_URL)
    chat = WebChat(store, Hub(partial(sockets.version, app[MAKER])), token)
    session = WebSession(bot.session, chat, app[MAKER])
    web_bot = WebBot(token, session=session, default=bot.default)
    app[DRIVER], app[CHAT] = Driver(dp, web_bot, chat), chat
    app[ATTEMPTS], app[USED] = Attempts(PER_ADDRESS, OVERALL, PER_NETWORK), UsedLinks()
    app[GUESTS] = Attempts(GUESTS_PER_ADDRESS, GUESTS_OVERALL, GUESTS_PER_NETWORK)
    app[EMOJI], app[EMOJI_ASKS] = Emoji(bot), Attempts(EMOJI_PER_ADDRESS, EMOJI_OVERALL)
    app[ANIMATED] = Animated(app[EMOJI])
    app[ACTIONS] = Attempts(ACTIONS_PER_USER, overall=0, per_network=ACTIONS_PER_NETWORK)
    # What the bot sends a guest, from anywhere (a reminder, a broadcast), shows on the site.
    bot.session.middleware(GuestRoute(session))
    adoption = Adoption(chat)
    web_guests.set_web(adoption)
    ping_legacy.set_site(chat)  # the newbie's old messages on the site go from there
    routes.add_routes(app)
    emoji_routes.add_routes(app)
    sockets.add_routes(app)
    page.add_routes(app)
    ahead: list[asyncio.Task[None]] = []  # what runs behind the start

    async def start(_app: web.Application) -> None:
        ahead.append(asyncio.create_task(warm.warm(app[MAKER], app[ANIMATED], store)))
        ahead.append(asyncio.create_task(adoption.resume(bot, app[MAKER])))

    async def hang_up(_app: web.Application) -> None:
        """Before aiohttp waits for the open handlers: an open page would hold a deploy's stop."""
        await chat.hub.close_all()

    async def close(_app: web.Application) -> None:
        for task in ahead:
            task.cancel()
        await asyncio.gather(*ahead, return_exceptions=True)  # done with the store before it closes
        web_guests.set_web(None)
        ping_legacy.set_site(None)
        await store.close()

    app.on_startup.append(start)
    app.on_shutdown.append(hang_up)
    app.on_cleanup.append(close)
