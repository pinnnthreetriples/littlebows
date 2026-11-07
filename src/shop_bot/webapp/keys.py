"""Typed keys of the Mini App server's shared state."""

import asyncio

from aiogram import Bot
from aiohttp import web
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow

CONFIG = web.AppKey("config", Settings)
MAKER = web.AppKey("sessionmaker", async_sessionmaker)
BOT = web.AppKey("bot", Bot)
STARS_BOT = web.AppKey("stars_bot", Bot)  # absent when Stars are not set up
TASKS = web.AppKey("tasks", set[asyncio.Task])
# A prize waits for its page to show it: (user, order) → set when the page says so.
REVEALS = web.AppKey("reveals", dict[tuple[int, int], asyncio.Event])
UOW = web.RequestKey("uow", Uow)
USER_ID = web.RequestKey("user_id", int)
IS_ADMIN = web.RequestKey("is_admin", bool)
