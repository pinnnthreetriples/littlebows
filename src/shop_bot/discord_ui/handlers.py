"""Discord interactions to screens: the thin glue between discord.py and `screens.py`."""

import logging
from collections.abc import Awaitable, Mapping
from typing import cast

import discord
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.discord import DiscordUser
from shop_bot.discord_ui.layout import parse_custom_id, to_discord
from shop_bot.discord_ui.screens import Notice, Reply, lang_of, refusal, screen_for, start_screen
from shop_bot.discord_ui.view import to_view
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import mark, t, using

log = logging.getLogger(__name__)

STALE = mark("Кнопка устарела, откройте меню заново: /start")
FAILED = mark("Что-то пошло не так, попробуйте ещё раз.")


async def _identify(uow: Uow, interaction: discord.Interaction) -> DiscordUser:
    who = interaction.user
    name = (who.global_name or who.name)[:128]
    user, _ = await uow.discord_users.touch(
        who.id, who.name[:64], name, str(interaction.locale)[:16]
    )
    return user


async def _deliver(interaction: discord.Interaction, reply: Reply, *, edit: bool) -> None:
    if isinstance(reply, Notice):
        await interaction.response.send_message(reply.text, ephemeral=True)
        return
    screen = to_discord(reply)
    view = to_view(screen)
    if edit:
        await interaction.response.edit_message(content=screen.content, view=view)
        return
    # In a server the menu is the user's own: nobody else sees or presses it.
    await interaction.response.send_message(
        screen.content, view=view, ephemeral=interaction.guild_id is not None
    )


async def handle_start(interaction: discord.Interaction, sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await _identify(uow, interaction)
        reply: Reply = Notice(refusal(user)) if user.banned else await start_screen(uow, user)
        await uow.commit()
    await _deliver(interaction, reply, edit=False)


async def handle_component(
    interaction: discord.Interaction, sessionmaker: async_sessionmaker
) -> None:
    data = cast("Mapping[str, object]", interaction.data or {})
    action = parse_custom_id(str(data.get("custom_id", "")))
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await _identify(uow, interaction)
        if user.banned:
            reply: Reply = Notice(refusal(user))
        elif action is None:
            with using(lang_of(user)):
                reply = Notice(t(STALE))
        else:
            reply = await screen_for(uow, action, user)
        await uow.commit()
    await _deliver(interaction, reply, edit=not isinstance(reply, Notice))


async def apologise(interaction: discord.Interaction) -> None:
    try:
        if interaction.response.is_done():
            await interaction.followup.send(t(FAILED), ephemeral=True)
        else:
            await interaction.response.send_message(t(FAILED), ephemeral=True)
    except Exception as error:
        log.exception("discord: could not report an error to the user: %s", error)


async def guarded(interaction: discord.Interaction, work: Awaitable[None]) -> None:
    """Runs one handler; whatever it raises is logged and answered, never rethrown."""
    try:
        await work
    except Exception as error:
        log.exception("discord: interaction failed: %s", error)
        await apologise(interaction)
