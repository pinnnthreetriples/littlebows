"""The panel through the Discord client: the /admin command, a click, a modal submit."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import discord
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.discord_ui import handlers
from shop_bot.discord_ui.admin.command import handle_admin
from shop_bot.discord_ui.bot import build_client
from shop_bot.discord_ui.ctx import Env
from shop_bot.repos.uow import Uow
from tests.unit.discord_ui.admin.helpers import GUEST, OWNER, adm, config

HINT = "Пользуйтесь кнопками под сообщениями или нажмите /start."


def interaction(
    user_id: int,
    custom_id: str | None = None,
    *,
    guild: int | None = None,
    kind: discord.InteractionType = discord.InteractionType.component,
    components: list | None = None,
) -> SimpleNamespace:
    data: dict = {"custom_id": custom_id} if custom_id else {}
    if components is not None:
        data["components"] = components
    return SimpleNamespace(
        user=SimpleNamespace(id=user_id, name="ann", global_name="Ann"),
        locale="ru",
        guild_id=guild,
        type=kind,
        data=data,
        response=SimpleNamespace(
            send_message=AsyncMock(),
            edit_message=AsyncMock(),
            send_modal=AsyncMock(),
            is_done=MagicMock(return_value=False),
        ),
        followup=SimpleNamespace(send=AsyncMock()),
        message=(
            None if custom_id is None else SimpleNamespace(flags=SimpleNamespace(ephemeral=True))
        ),
    )


async def known(sessionmaker: async_sessionmaker, user_id: int) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        user, _ = await uow.discord_users.touch(user_id, "ann", "Ann", "ru")
        user.lang = "ru"
        await uow.commit()


def ids(view: discord.ui.View) -> list[str]:
    return [str(getattr(b, "custom_id", "")) for b in view.children]


def shown(kwargs: dict) -> str:
    return kwargs["content"] or kwargs["embed"].description


async def test_slash_admin_is_private_in_a_server_for_an_admin(sessionmaker) -> None:
    await known(sessionmaker, OWNER)
    i = interaction(OWNER, guild=9)
    await handle_admin(i, Env(sessionmaker, config()))
    kwargs = i.response.send_message.call_args.kwargs
    assert kwargs["ephemeral"] is True
    assert "Админка магазина" in shown(kwargs)
    assert adm("users") in ids(kwargs["view"])


async def test_slash_admin_in_a_direct_message_is_an_ordinary_message(sessionmaker) -> None:
    await known(sessionmaker, OWNER)
    i = interaction(OWNER)
    await handle_admin(i, Env(sessionmaker, config()))
    assert i.response.send_message.call_args.kwargs["ephemeral"] is False


async def test_slash_admin_refuses_a_stranger_even_before_he_chose_a_language(sessionmaker) -> None:
    i = interaction(GUEST, guild=9)
    await handle_admin(i, Env(sessionmaker, config()))
    sent = i.response.send_message
    assert sent.call_args.args == (HINT,)
    assert sent.call_args.kwargs["ephemeral"] is True


async def test_a_panel_click_edits_the_message_and_a_repeat_suffix_still_routes(
    sessionmaker,
) -> None:
    await known(sessionmaker, OWNER)
    env = Env(sessionmaker, config())
    i = interaction(OWNER, adm("users"))
    await handlers.handle_component(i, env)
    assert "Пользователи" in shown(i.response.edit_message.call_args.kwargs)
    j = interaction(OWNER, adm("stats", value="d7") + "#2")
    await handlers.handle_component(j, env)
    assert j.response.edit_message.called


async def test_a_forged_panel_click_gets_the_hint_only(sessionmaker) -> None:
    await known(sessionmaker, GUEST)
    i = interaction(GUEST, adm("users", "ban", OWNER))
    await handlers.handle_component(i, Env(sessionmaker, config()))
    assert not i.response.edit_message.called
    assert i.response.send_message.call_args.kwargs["ephemeral"] is True
    async with sessionmaker() as session:
        owner = await Uow(session).users.get(OWNER)
    assert owner is None or not owner.banned


async def test_find_opens_a_modal_and_its_submit_edits_the_card(sessionmaker) -> None:
    await known(sessionmaker, OWNER)
    env = Env(sessionmaker, config())
    i = interaction(OWNER, adm("users", "find"))
    await handlers.handle_component(i, env)
    modal = i.response.send_modal.call_args.args[0]
    assert modal.custom_id == "m:adm.user_find:0"
    submit = interaction(
        OWNER,
        modal.custom_id,
        kind=discord.InteractionType.modal_submit,
        components=[{"type": 1, "components": [{"custom_id": "value", "value": str(OWNER)}]}],
    )
    await handlers.handle_modal(submit, env)
    assert f"ID: {OWNER}" in shown(submit.response.edit_message.call_args.kwargs)


async def test_build_client_registers_the_admin_command(sessionmaker) -> None:
    client = build_client(config(), sessionmaker)
    assert "admin" in {command.name for command in client.tree.get_commands()}
