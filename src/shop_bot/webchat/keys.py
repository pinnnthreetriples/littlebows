"""Typed keys of the web chat's shared state in the web server."""

from aiohttp import web

from shop_bot.webchat.animated import Animated
from shop_bot.webchat.auth import Attempts, UsedLinks
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.driver import Driver
from shop_bot.webchat.emoji import Emoji

DRIVER = web.AppKey("web_driver", Driver)
CHAT = web.AppKey("web_chat", WebChat)
GUESTS = web.AppKey("web_chat_guests", Attempts)  # new guests: how often, from where
ATTEMPTS = web.AppKey("web_attempts", Attempts)
USED = web.AppKey("web_used_links", UsedLinks)
EMOJI = web.AppKey("web_emoji", Emoji)
ANIMATED = web.AppKey("web_animated_emoji", Animated)
EMOJI_ASKS = web.AppKey("web_emoji_asks", Attempts)  # emoji not yet kept: how often, from where
ACTIONS = web.AppKey("web_actions", Attempts)  # what a user sends and presses: how often
