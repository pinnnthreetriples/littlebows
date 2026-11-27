"""Discord interactions to screens: the thin glue between discord.py and `screens.py`."""

import logging
from collections.abc import Awaitable, Mapping
from typing import cast

import discord
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.discord import DiscordUser
from shop_bot.discord_ui.layout import parse_custom_id, to_discord
from shop_bot.discord_ui.screens import (
    MAIN,
    Notice,
    Reply,
    lang_of,
    refusal,
    screen_for,
    start_screen,
)
from shop_bot.discord_ui.view import to_view
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import mark, t, using
from shop_bot.services.screens import compose

log = logging.getLogger(__name__)

STALE = mark("Кнопка устарела, откройте меню заново: /start")
FAILED = mark("Что-то пошло не так, попробуйте ещё раз.")


async def _touch(uow: Uow, who: discord.User | discord.Member, locale: str | None) -> DiscordUser:
    name = (who.global_name or who.name)[:128]
    user, _ = await uow.discord_users.touch(who.id, who.name[:64], name, locale)
    return user


async def _identify(uow: Uow, interaction: discord.Interaction) -> DiscordUser:
    return await _touch(uow, interaction.user, str(interaction.locale)[:16])


def _on_panel(interaction: discord.Interaction) -> bool:
    """A click on the public shop panel of a server: it opens a private menu for the one who
    clicked and never changes the panel that everybody sees."""
    message = interaction.message
    return interaction.guild_id is not None and message is not None and not message.flags.ephemeral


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
    edit = not isinstance(reply, Notice) and not _on_panel(interaction)
    await _deliver(interaction, reply, edit=edit)


async def handle_panel(interaction: discord.Interaction, sessionmaker: async_sessionmaker) -> None:
    """/panel (server admins): the main menu as a public message with buttons, like the
    Telegram menu; each click on it opens a private copy for the user (`_on_panel`)."""
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await _identify(uow, interaction)
        with using(lang_of(user)):
            screen = to_discord(await compose(uow, MAIN))
        await uow.commit()
    await interaction.response.send_message(screen.content, view=to_view(screen))


async def handle_dm(message: discord.Message, sessionmaker: async_sessionmaker) -> None:
    """Any text in a direct message opens the menu, as in Telegram: no command to type."""
    async with sessionmaker() as session:
        uow = Uow(session)
        known = await uow.discord_users.get(message.author.id)
        user = await _touch(uow, message.author, known.locale if known else None)
        reply: Reply = Notice(refusal(user)) if user.banned else await start_screen(uow, user)
        await uow.commit()
    if isinstance(reply, Notice):
        await message.channel.send(reply.text)
        return
    screen = to_discord(reply)
    await message.channel.send(screen.content, view=to_view(screen))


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
