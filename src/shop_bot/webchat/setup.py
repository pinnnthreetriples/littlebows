"""Puts the web chat into the Mini App's web server, beside the games."""

from aiogram import Bot, Dispatcher
from aiohttp import web

from shop_bot.config import Settings
from shop_bot.webchat import page, routes, sockets
from shop_bot.webchat.auth import Attempts, UsedLinks
from shop_bot.webchat.bot import WebBot, WebSession
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.driver import Driver
from shop_bot.webchat.hub import Hub
from shop_bot.webchat.keys import ATTEMPTS, CHAT, DRIVER, USED
from shop_bot.webchat.store import STORE_URL, ChatStore


def install(app: web.Application, config: Settings, dp: Dispatcher, bot: Bot) -> None:
    """`bot` is the shop bot: what the web chat does not keep goes to Telegram through it."""
    token = config.bot_token.get_secret_value()
    store = ChatStore(STORE_URL)
    chat = WebChat(store, Hub(), token)
    web_bot = WebBot(token, session=WebSession(bot.session, chat), default=bot.default)
    app[DRIVER], app[CHAT] = Driver(dp, web_bot, chat), chat
    app[ATTEMPTS], app[USED] = Attempts(), UsedLinks()
    routes.add_routes(app)
    sockets.add_routes(app)
    page.add_routes(app)

    async def close(_app: web.Application) -> None:
        await chat.hub.close_all()
        await store.close()

    app.on_cleanup.append(close)
