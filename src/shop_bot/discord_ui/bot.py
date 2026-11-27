"""The Discord client: the /start command and the routing of every button click."""

import discord
from discord import app_commands
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.discord_ui.handlers import guarded, handle_component, handle_start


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


def build_client(config: Settings, sessionmaker: async_sessionmaker) -> ShopClient:
    """`config` is kept for the next steps (payments); the prototype needs only the database."""
    client = ShopClient(sessionmaker)

    @client.tree.command(name="start", description="Открыть меню магазина")
    @app_commands.allowed_installs(guilds=True, users=True)
    @app_commands.allowed_contexts(guilds=True, dms=True, private_channels=True)
    async def start(interaction: discord.Interaction) -> None:
        await guarded(interaction, handle_start(interaction, sessionmaker))

    return client
