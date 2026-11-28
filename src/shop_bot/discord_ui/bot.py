"""The Discord client: the /start command and the routing of every button click."""

import logging

import discord
from aiogram import Bot
from discord import app_commands
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.discord_ui.admin import runtime
from shop_bot.discord_ui.admin.command import handle_admin
from shop_bot.discord_ui.archive_ingest import ArchiveIngest, handle_archive_here
from shop_bot.discord_ui.ctx import Env, PhotoSource
from shop_bot.discord_ui.handlers import (
    guarded,
    handle_component,
    handle_dm,
    handle_modal,
    handle_panel,
    handle_start,
)
from shop_bot.discord_ui.photos import Photos

log = logging.getLogger(__name__)


class ShopClient(discord.Client):
    def __init__(
        self,
        sessionmaker: async_sessionmaker,
        config: Settings | None = None,
        photos: PhotoSource | None = None,
    ) -> None:
        intents = discord.Intents.default()
        intents.message_content = True
        intents.members = True
        super().__init__(intents=intents)
        self.sessionmaker = sessionmaker
        self.env = Env(sessionmaker, config, photos)
        self.tree = app_commands.CommandTree(self)
        self.archive = ArchiveIngest(sessionmaker)

    async def setup_hook(self) -> None:
        await self.tree.sync()

    async def on_interaction(self, interaction: discord.Interaction) -> None:
        # Slash commands go to the tree; button clicks and modal submits are routed here. Sent
        # views and modals are never stored by discord.py (view.py, modals.py), so nothing
        # else answers them.
        if interaction.type is discord.InteractionType.component:
            await guarded(interaction, handle_component(interaction, self.env))
        elif interaction.type is discord.InteractionType.modal_submit:
            await guarded(interaction, handle_modal(interaction, self.env))

    async def on_message(self, message: discord.Message) -> None:
        if message.guild is not None:
            await self.archive.on_message(message)  # the video archive channel
            return
        if message.author.bot:
            return
        try:
            await handle_dm(message, self.env)
        except Exception as error:
            log.exception("discord: answering a direct message failed: %s", error)

    async def on_raw_message_delete(self, payload: discord.RawMessageDeleteEvent) -> None:
        await self.archive.on_deleted(payload.channel_id, [payload.message_id])

    async def on_raw_bulk_message_delete(self, payload: discord.RawBulkMessageDeleteEvent) -> None:
        await self.archive.on_deleted(payload.channel_id, list(payload.message_ids))


def build_client(
    config: Settings, sessionmaker: async_sessionmaker, bot: Bot | None = None
) -> ShopClient:
    """`bot` is the Telegram bot: it downloads the photos of the screens (without it they are
    shown without pictures)."""
    client = ShopClient(sessionmaker, config, Photos(bot) if bot is not None else None)
    env = client.env
    runtime.install(bot, sessionmaker)

    @client.tree.command(name="start", description="Открыть меню магазина")
    @app_commands.allowed_installs(guilds=True, users=True)
    @app_commands.allowed_contexts(guilds=True, dms=True, private_channels=True)
    async def start(interaction: discord.Interaction) -> None:
        await guarded(interaction, handle_start(interaction, env))

    @client.tree.command(
        name="panel", description="Поставить меню магазина с кнопками в этот канал"
    )
    @app_commands.guild_only()
    @app_commands.default_permissions(administrator=True)
    async def panel(interaction: discord.Interaction) -> None:
        await guarded(interaction, handle_panel(interaction, env))

    @client.tree.command(
        name="archive_here", description="Сделать этот закрытый канал архивом видео для продажи"
    )
    @app_commands.guild_only()
    @app_commands.default_permissions(administrator=True)
    async def archive_here(interaction: discord.Interaction) -> None:
        await guarded(interaction, handle_archive_here(interaction, env, client.archive))

    @client.tree.command(name="admin", description="Админка магазина")
    @app_commands.allowed_installs(guilds=True, users=True)
    @app_commands.allowed_contexts(guilds=True, dms=True, private_channels=True)
    async def admin(interaction: discord.Interaction) -> None:
        await guarded(interaction, handle_admin(interaction, env))

    return client
