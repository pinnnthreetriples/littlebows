"""Runs the Discord client next to the Telegram bot; its failures never stop the shop."""

import asyncio
import logging
from collections.abc import Callable

import discord
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.discord_ui.bot import build_client

log = logging.getLogger(__name__)


class DiscordHandle:
    def __init__(self, client: discord.Client, task: asyncio.Task[None]) -> None:
        self.client = client
        self.task = task

    async def stop(self) -> None:
        try:
            await self.client.close()
        except Exception as error:
            log.exception("discord: closing the client failed: %s", error)
        await asyncio.gather(self.task, return_exceptions=True)


async def _serve(client: discord.Client, token: str) -> None:
    try:
        await client.start(token)
    except Exception as error:
        # A bad token or a Discord outage must not reach the Telegram bot; the token itself
        # never shows in the log (redact.py masks it).
        log.exception("discord: the client stopped, the Telegram bot keeps working: %s", error)


def start_discord(
    config: Settings,
    sessionmaker: async_sessionmaker,
    bot: Bot | None = None,
    factory: Callable[[Settings, async_sessionmaker, Bot | None], discord.Client] = build_client,
) -> DiscordHandle | None:
    """None when DISCORD_BOT_TOKEN is not set."""
    if config.discord_bot_token is None:
        return None
    try:
        client = factory(config, sessionmaker, bot)
    except Exception as error:
        log.exception(
            "discord: could not build the client, the Telegram bot keeps working: %s", error
        )
        return None
    token = config.discord_bot_token.get_secret_value()
    return DiscordHandle(client, asyncio.create_task(_serve(client, token)))
