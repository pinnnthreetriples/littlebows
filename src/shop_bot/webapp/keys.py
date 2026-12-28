"""Typed keys of the Mini App server's shared state."""

import asyncio
from collections import OrderedDict

from aiogram import Bot
from aiohttp import web
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.deleter_auth import DeleterAuth
from shop_bot.services.peek_jobs import PeekJobs
from shop_bot.services.stars_bot import StarsBot

CONFIG = web.AppKey("config", Settings)
MAKER = web.AppKey("sessionmaker", async_sessionmaker)
BOT = web.AppKey("bot", Bot)
STARS = web.AppKey("stars", StarsBot)
TASKS = web.AppKey("tasks", set[asyncio.Task])
# A prize waits for its page to show it: (user, order) → set when the page says so.
REVEALS = web.AppKey("reveals", dict[tuple[int, int], asyncio.Event])
PEEK_JOBS = web.AppKey("peek_jobs", PeekJobs)
CHANNEL_DELETER = web.AppKey("channel_deleter", ChannelDeleter)
DELETER_AUTH = web.AppKey("deleter_auth", DeleterAuth)
PHOTO_CACHE = web.AppKey("photo_cache", OrderedDict[int, tuple[float, bytes | None]])
UOW = web.RequestKey("uow", Uow)
USER_ID = web.RequestKey("user_id", int)
IS_ADMIN = web.RequestKey("is_admin", bool)
ON_SITE = web.RequestKey("on_site", bool)  # the web version's games session (webchat)
