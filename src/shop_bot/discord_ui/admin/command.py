"""The /admin slash command: the panel's menu for an admin, in a server and in a direct message."""

import discord

from shop_bot.discord_ui.ctx import Env
from shop_bot.discord_ui.handlers import _deliver, _identify
from shop_bot.discord_ui.reply import Reply
from shop_bot.discord_ui.screens import ADMIN_KIND, screen_for
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow


async def handle_admin(interaction: discord.Interaction, env: Env) -> None:
    """The reply goes through the same door as a button (a non-admin gets its refusal); in a
    server it is private to the one who typed the command."""
    async with env.sessionmaker() as session:
        uow = Uow(session)
        user = await _identify(uow, interaction)
        action = (ADMIN_KIND, AdmCb(section="menu").pack(), 0)
        reply: Reply = await screen_for(uow, action, user, env.config)
        await uow.commit()
    await _deliver(interaction, reply, env)
