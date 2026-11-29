"""Discord interactions to screens: the thin glue between discord.py and `screens.py`."""

import asyncio
import io
import logging
from collections.abc import Awaitable, Mapping
from typing import cast

import discord
from aiogram import Bot

from shop_bot.db.models.discord import DiscordUser
from shop_bot.discord_ui.admin.photo import take as take_photo
from shop_bot.discord_ui.admin.photo import waiting
from shop_bot.discord_ui.admin.runtime import NoBot, telegram_bot
from shop_bot.discord_ui.ctx import Env
from shop_bot.discord_ui.layout import DScreen, parse_custom_id, to_discord
from shop_bot.discord_ui.modals import parse_modal_id, submitted_values, to_modal
from shop_bot.discord_ui.payload import build
from shop_bot.discord_ui.reply import Spin
from shop_bot.discord_ui.screens import (
    MAIN,
    Download,
    ModalSpec,
    Notice,
    Reply,
    lang_of,
    modal_for,
    refusal,
    screen_for,
    start_screen,
)
from shop_bot.repos.uow import Uow
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.games.reveal import release
from shop_bot.services.i18n import mark, t, using
from shop_bot.services.render import Rendered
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


def _edits(interaction: discord.Interaction, reply: Reply) -> bool:
    """A screen replaces the message the click was on, except on the public panel."""
    return (
        isinstance(reply, Rendered)
        and interaction.message is not None
        and not _on_panel(interaction)
    )


async def _send_download(interaction: discord.Interaction, reply: Download) -> None:
    await interaction.response.defer(ephemeral=True)
    result = await reply.make()
    if isinstance(result, str):
        await interaction.followup.send(result, ephemeral=True)
        return
    file = discord.File(io.BytesIO(result.data), filename=result.name)
    await interaction.followup.send(result.caption, file=file, ephemeral=True)


async def _show_frame(interaction: discord.Interaction, text: str, first: bool) -> None:
    payload = await build(DScreen("", [], text), None)
    if not first:
        await interaction.edit_original_response(**payload.edit_kwargs())
    elif _edits(interaction, Rendered(text=text)):
        await interaction.response.edit_message(**payload.edit_kwargs())
    else:
        await interaction.response.send_message(
            **payload.send_kwargs(), ephemeral=interaction.guild_id is not None
        )


async def _hand_over(env: Env, spin: Spin) -> None:
    """The wheel has stopped: the videos it won go to the player's DMs, as the web app does."""
    if spin.order_id is None:
        return
    async with env.sessionmaker() as session:
        await release(Uow(session), spin.user_id, spin.order_id)
    await send_prize(telegram_bot() or cast("Bot", NoBot()), env.sessionmaker, spin.order_id)


async def _spin(interaction: discord.Interaction, spin: Spin, env: Env) -> None:
    """Edits the message frame by frame, then shows the result. A frame Discord refuses ends
    the show, not the play: the prize is already given and still goes out."""
    try:
        for number, text in enumerate(spin.frames):
            if number:
                await asyncio.sleep(spin.pause)
            await _show_frame(interaction, text, first=not number)
        await asyncio.sleep(spin.pause)
        payload = await build(to_discord(spin.final), env.photos)
        await interaction.edit_original_response(**payload.edit_kwargs())
    except discord.HTTPException as error:
        log.warning("discord: the wheel animation stopped: %s", error)
    finally:
        await _hand_over(env, spin)


async def _deliver(interaction: discord.Interaction, reply: Reply, env: Env) -> None:
    if isinstance(reply, Spin):
        await _spin(interaction, reply, env)
        return
    if isinstance(reply, Download):
        await _send_download(interaction, reply)
        return
    await _answer(interaction, reply, env)


async def _answer(
    interaction: discord.Interaction, reply: Rendered | Notice | ModalSpec, env: Env
) -> None:
    if isinstance(reply, Notice):
        await interaction.response.send_message(reply.text, ephemeral=True)
        return
    if isinstance(reply, ModalSpec):
        if interaction.type is discord.InteractionType.modal_submit:
            raise TypeError("Discord cannot answer a modal submit with another modal")
        await interaction.response.send_modal(to_modal(reply))
        return
    payload = await build(to_discord(reply), env.photos)
    if _edits(interaction, reply):
        await interaction.response.edit_message(**payload.edit_kwargs())
        return
    # In a server the menu is the user's own: nobody else sees or presses it.
    await interaction.response.send_message(
        **payload.send_kwargs(), ephemeral=interaction.guild_id is not None
    )


async def handle_start(interaction: discord.Interaction, env: Env) -> None:
    async with env.sessionmaker() as session:
        uow = Uow(session)
        user = await _identify(uow, interaction)
        reply: Reply = (
            Notice(refusal(user)) if user.banned else await start_screen(uow, user, env.config)
        )
        await uow.commit()
    await _deliver(interaction, reply, env)


async def handle_component(interaction: discord.Interaction, env: Env) -> None:
    data = cast("Mapping[str, object]", interaction.data or {})
    action = parse_custom_id(str(data.get("custom_id", "")))
    async with env.sessionmaker() as session:
        uow = Uow(session)
        user = await _identify(uow, interaction)
        if user.banned:
            reply: Reply = Notice(refusal(user))
        elif action is None:
            with using(lang_of(user)):
                reply = Notice(t(STALE))
        else:
            reply = await screen_for(uow, action, user, env.config)
        await uow.commit()
    await _deliver(interaction, reply, env)


async def handle_modal(interaction: discord.Interaction, env: Env) -> None:
    """A submitted modal: its handler answers by editing the message the button was on."""
    data = cast("Mapping[str, object]", interaction.data or {})
    target = parse_modal_id(str(data.get("custom_id", "")))
    async with env.sessionmaker() as session:
        uow = Uow(session)
        user = await _identify(uow, interaction)
        if user.banned:
            reply: Reply = Notice(refusal(user))
        elif target is None:
            with using(lang_of(user)):
                reply = Notice(t(STALE))
        else:
            name, arg = target
            reply = await modal_for(uow, user, name, arg, submitted_values(data), env.config)
        await uow.commit()
    await _deliver(interaction, reply, env)


async def handle_panel(interaction: discord.Interaction, env: Env) -> None:
    """/panel (server admins): the main menu as a public message with buttons, like the
    Telegram menu; each click on it opens a private copy for the user (`_on_panel`)."""
    async with env.sessionmaker() as session:
        uow = Uow(session)
        user = await _identify(uow, interaction)
        with using(lang_of(user)):
            screen = to_discord(await compose(uow, MAIN))
        await uow.commit()
    payload = await build(screen, env.photos)
    await interaction.response.send_message(**payload.send_kwargs())


async def handle_dm(message: discord.Message, env: Env) -> None:
    """Any text in a direct message opens the menu, as in Telegram: no command to type."""
    async with env.sessionmaker() as session:
        uow = Uow(session)
        known = await uow.discord_users.get(message.author.id)
        user = await _touch(uow, message.author, known.locale if known else None)
        reply: Reply | None = None
        if (
            not user.banned and waiting(user.id) is not None
        ):  # the picture of a screen (admin/photo.py)
            images = list(message.attachments)
            reply = await take_photo(
                uow, env.config, telegram_bot(), user.id, images, lang_of(user)
            )
        if reply is None:
            reply = (
                Notice(refusal(user)) if user.banned else await start_screen(uow, user, env.config)
            )
        await uow.commit()
    if isinstance(reply, Notice):
        await message.channel.send(reply.text)
        return
    if isinstance(reply, Rendered):
        payload = await build(to_discord(reply), env.photos)
        await message.channel.send(**payload.send_kwargs())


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
