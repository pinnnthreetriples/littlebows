import logging
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import discord
import pytest

from shop_bot.discord_ui import handlers
from shop_bot.discord_ui.bot import ShopClient, build_client
from shop_bot.keyboards.callbacks import LangCb, NavCb, SysCb
from shop_bot.repos.uow import Uow


def fake(custom_id: str | None = None, *, guild: int | None = None, done: bool = False):
    response = SimpleNamespace(
        send_message=AsyncMock(),
        edit_message=AsyncMock(),
        is_done=MagicMock(return_value=done),
    )
    return SimpleNamespace(
        user=SimpleNamespace(id=42, name="ann", global_name="Ann"),
        locale="en-US",
        guild_id=guild,
        type=discord.InteractionType.component,
        data={"custom_id": custom_id} if custom_id is not None else None,
        response=response,
        followup=SimpleNamespace(send=AsyncMock()),
    )


def ids(view: discord.ui.View) -> list[str | None]:
    return [getattr(b, "custom_id", None) for b in view.children]


async def test_start_new_user_gets_language_picker(sessionmaker) -> None:
    i = fake()
    await handlers.handle_start(i, sessionmaker)
    kwargs = i.response.send_message.call_args.kwargs
    assert kwargs["ephemeral"] is False
    assert LangCb(code="en").pack() in ids(kwargs["view"])
    async with sessionmaker() as session:
        user = await Uow(session).discord_users.get(42)
    assert user is not None and user.display_name == "Ann" and user.locale == "en-US"


async def test_start_in_guild_is_ephemeral_and_shows_main_after_language(sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        user, _ = await uow.discord_users.touch(42, "ann", "Ann", "en-US")
        user.lang = "en"
        await uow.commit()
    i = fake(guild=9)
    await handlers.handle_start(i, sessionmaker)
    kwargs = i.response.send_message.call_args.kwargs
    assert kwargs["ephemeral"] is True
    assert LangCb(code="en").pack() not in ids(kwargs["view"])


async def test_banned_user_is_refused_on_start_and_click(sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        user, _ = await uow.discord_users.touch(42, "ann", "Ann", "en-US")
        user.banned = True
        await uow.commit()
    i = fake()
    await handlers.handle_start(i, sessionmaker)
    assert i.response.send_message.call_args.kwargs["ephemeral"] is True
    j = fake(NavCb(key="main").pack())
    await handlers.handle_component(j, sessionmaker)
    assert j.response.send_message.call_args.kwargs["ephemeral"] is True
    j.response.edit_message.assert_not_called()


async def test_click_nav_edits_the_message(sessionmaker) -> None:
    i = fake(NavCb(key="language").pack())
    await handlers.handle_component(i, sessionmaker)
    kwargs = i.response.edit_message.call_args.kwargs
    assert kwargs["content"] and kwargs["view"].children
    i.response.send_message.assert_not_called()


async def test_click_lang_persists(sessionmaker) -> None:
    i = fake(LangCb(code="de").pack())
    await handlers.handle_component(i, sessionmaker)
    i.response.edit_message.assert_awaited_once()
    async with sessionmaker() as session:
        user = await Uow(session).discord_users.get(42)
    assert user is not None and user.lang == "de"


@pytest.mark.parametrize("custom_id", ["garbage", None, ""])
async def test_unknown_button_is_stale(sessionmaker, custom_id) -> None:
    i = fake(custom_id)
    await handlers.handle_component(i, sessionmaker)
    args, kwargs = i.response.send_message.call_args
    assert kwargs["ephemeral"] is True and args[0]


async def test_sys_button_is_a_notice(sessionmaker) -> None:
    i = fake(SysCb(name="buy", arg=1).pack())
    await handlers.handle_component(i, sessionmaker)
    assert i.response.send_message.call_args.kwargs["ephemeral"] is True


async def test_guarded_logs_and_apologises(caplog: pytest.LogCaptureFixture) -> None:
    async def boom() -> None:
        raise RuntimeError("x")

    i = fake()
    with caplog.at_level(logging.ERROR):
        await handlers.guarded(i, boom())
    assert "interaction failed" in caplog.text
    assert i.response.send_message.call_args.kwargs["ephemeral"] is True


async def test_apologise_after_response_uses_followup() -> None:
    i = fake(done=True)
    await handlers.apologise(i)
    i.followup.send.assert_awaited_once()


async def test_apologise_never_raises(caplog: pytest.LogCaptureFixture) -> None:
    i = fake()
    i.response.send_message.side_effect = RuntimeError("down")
    with caplog.at_level(logging.ERROR):
        await handlers.apologise(i)
    assert "could not report" in caplog.text


async def test_client_routes_only_components(sessionmaker) -> None:
    client = ShopClient(sessionmaker)
    other = fake(NavCb(key="main").pack())
    other.type = discord.InteractionType.application_command
    await client.on_interaction(other)
    other.response.edit_message.assert_not_called()
    click = fake(NavCb(key="language").pack())
    await client.on_interaction(click)
    click.response.edit_message.assert_awaited_once()
    await client.close()


async def test_build_client_registers_start_everywhere(sessionmaker) -> None:
    client = build_client(MagicMock(), sessionmaker)
    command = client.tree.get_command("start")
    assert command is not None
    assert command.allowed_installs is not None
    assert command.allowed_installs.guild and command.allowed_installs.user
    contexts = command.allowed_contexts
    assert contexts is not None
    assert contexts.guild and contexts.dm_channel and contexts.private_channel
    i = fake()
    await command.callback(i)
    i.response.send_message.assert_awaited_once()
    client.tree.sync = AsyncMock()
    await client.setup_hook()
    client.tree.sync.assert_awaited_once()
    await client.close()
