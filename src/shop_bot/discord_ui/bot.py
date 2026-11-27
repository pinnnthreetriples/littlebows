"""The Discord client: the /start command and the routing of every button click."""

import logging

import discord
from discord import app_commands
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.discord_ui.handlers import (
    guarded,
    handle_component,
    handle_dm,
    handle_panel,
    handle_start,
)

log = logging.getLogger(__name__)


class ShopClient(discord.Client):
    def __init__(self, sessionmaker: async_sessionmaker) -> None:
        intents = discord.Intents.default()
        intents.message_content = True
        intents.members = True
        super().__init__(intents=intents)
        self.sessionmaker = sessionmaker
        self.tree = app_commands.CommandTree(self)

    async def setup_hook(self) -> None:
        await self.tree.sync()

    async def on_interaction(self, interaction: discord.Interaction) -> None:
        # Slash commands go to the tree; only button clicks are routed here. Sent views are
        # never stored by discord.py (view.py), so nothing else answers a click.
        if interaction.type is discord.InteractionType.component:
            await guarded(interaction, handle_component(interaction, self.sessionmaker))

    async def on_message(self, message: discord.Message) -> None:
        if message.guild is not None or message.author.bot:
            return
        try:
            await handle_dm(message, self.sessionmaker)
        except Exception as error:
            log.exception("discord: answering a direct message failed: %s", error)


def build_client(config: Settings, sessionmaker: async_sessionmaker) -> ShopClient:
    """`config` is kept for the next steps (payments); the prototype needs only the database."""
    client = ShopClient(sessionmaker)

    @client.tree.command(name="start", description="Открыть меню магазина")
    @app_commands.allowed_installs(guilds=True, users=True)
    @app_commands.allowed_contexts(guilds=True, dms=True, private_channels=True)
    async def start(interaction: discord.Interaction) -> None:
        await guarded(interaction, handle_start(interaction, sessionmaker))

    @client.tree.command(
        name="panel", description="Поставить меню магазина с кнопками в этот канал"
    )
    @app_commands.guild_only()
    @app_commands.default_permissions(administrator=True)
    async def panel(interaction: discord.Interaction) -> None:
        await guarded(interaction, handle_panel(interaction, sessionmaker))

    return client
