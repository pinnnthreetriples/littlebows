"""The view framework end to end: modals, the first-contact picker and photos, through the client
and the handlers with fake interactions."""

from collections.abc import Iterator
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import discord
import pytest

from shop_bot.discord_ui import handlers
from shop_bot.discord_ui.bot import ShopClient, build_client
from shop_bot.discord_ui.ctx import Ctx, Env
from shop_bot.discord_ui.photos import Photos
from shop_bot.discord_ui.reply import ModalInput, ModalSpec, Notice, Reply
from shop_bot.discord_ui.views import DMODALS, DVIEWS, dmodal, dview
from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.test_handlers import dm, fake, ids, posted


@pytest.fixture
def probe_views() -> Iterator[None]:
    saved = dict(DVIEWS), dict(DMODALS)

    @dview("ask")
    async def ask(ctx: Ctx) -> Reply:
        return ModalSpec("Ask", "answer", (ModalInput("q", "Q"),), arg=ctx.arg)

    @dmodal("answer")
    async def answer(ctx: Ctx, values: dict[str, str]) -> Reply:
        if values["q"] == "bye":
            return Notice("bye")
        if values["q"] == "again":
            return ModalSpec("Ask", "answer", (ModalInput("q", "Q"),))
        return Rendered(f"got {values['q']} {ctx.arg}")

    yield
    DVIEWS.clear()
    DVIEWS.update(saved[0])
    DMODALS.clear()
    DMODALS.update(saved[1])


async def known_user(sessionmaker, lang: str | None = "en", banned: bool = False) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        user, _ = await uow.discord_users.touch(42, "ann", "Ann", "en-US")
        user.lang = lang
        await uow.users.set_banned(42, banned)
        await uow.commit()


def submit(value: str, *, message: object = None, guild: int | None = None):
    i = fake("m:answer:7", guild=guild, message=message)
    i.type = discord.InteractionType.modal_submit
    i.data = {
        "custom_id": "m:answer:7",
        "components": [{"type": 1, "components": [{"type": 4, "custom_id": "q", "value": value}]}],
    }
    i.response.send_modal = AsyncMock()
    return i


async def test_button_opens_a_modal_and_submit_edits_the_screen(sessionmaker, probe_views) -> None:
    await known_user(sessionmaker)
    client = ShopClient(sessionmaker)
    click = fake(SysCb(name="ask", arg=7).pack())
    click.response.send_modal = AsyncMock()
    await client.on_interaction(click)
    assert click.response.send_modal.call_args.args[0].to_dict()["custom_id"] == "m:answer:7"
    click.response.edit_message.assert_not_called()
    sent = submit("hello", message=posted(ephemeral=True))
    await client.on_interaction(sent)
    assert sent.response.edit_message.call_args.kwargs["content"] == "got hello 7"
    await client.close()


async def test_modal_submit_notice_and_new_message_without_a_source(
    sessionmaker, probe_views
) -> None:
    await known_user(sessionmaker)
    env = Env(sessionmaker)
    bye = submit("bye", message=posted(ephemeral=True))
    await handlers.handle_modal(bye, env)
    assert bye.response.send_message.call_args.kwargs["ephemeral"] is True
    orphan = submit("x", guild=9)
    orphan.message = None
    await handlers.handle_modal(orphan, env)
    orphan.response.edit_message.assert_not_called()
    assert orphan.response.send_message.call_args.kwargs["ephemeral"] is True


async def test_a_modal_cannot_answer_a_modal_submit(sessionmaker, probe_views) -> None:
    await known_user(sessionmaker)
    i = submit("again", message=posted(ephemeral=True))
    with pytest.raises(TypeError):
        await handlers.handle_modal(i, Env(sessionmaker))
    await handlers.guarded(i, handlers.handle_modal(i, Env(sessionmaker)))
    assert i.response.send_message.call_args.args[0]


async def test_stale_and_banned_modal_submit(sessionmaker) -> None:
    await known_user(sessionmaker)
    i = submit("x")
    i.data["custom_id"] = "garbage"
    await handlers.handle_modal(i, Env(sessionmaker))
    assert i.response.send_message.call_args.kwargs["ephemeral"] is True
    await known_user(sessionmaker, banned=True)
    j = submit("x")
    await handlers.handle_modal(j, Env(sessionmaker))
    assert j.response.send_message.call_args.kwargs["ephemeral"] is True
    j.response.edit_message.assert_not_called()


async def test_first_click_on_the_panel_shows_the_picker_privately(sessionmaker) -> None:
    i = fake(NavCb(key="main").pack(), guild=9, message=posted(ephemeral=False))
    await handlers.handle_component(i, Env(sessionmaker))
    i.response.edit_message.assert_not_called()
    kwargs = i.response.send_message.call_args.kwargs
    assert kwargs["ephemeral"] is True
    assert "lp:en:nav:main:0" in ids(kwargs["view"])
    # the pick edits that private message and opens the screen he clicked
    pick = fake("lp:en:nav:main:0", guild=9, message=posted(ephemeral=True))
    await handlers.handle_component(pick, Env(sessionmaker))
    assert pick.response.edit_message.call_args.kwargs["view"].children
    async with sessionmaker() as session:
        user = await Uow(session).discord_users.get(42)
    assert user is not None and user.lang == "en"


class Photo:
    def __init__(self, path: str | None) -> None:
        self.path = path

    async def photo_url(self, file_id: str) -> str | None:
        return self.path


async def screen_with_photo(sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        screen = await uow.screens.get("language")
        assert screen is not None
        screen.photo_file_id = "AgAC"
        await uow.commit()


async def test_screen_with_a_photo_is_an_embed_with_the_file(sessionmaker, tmp_path: Path) -> None:
    await screen_with_photo(sessionmaker)
    path = tmp_path / "p.jpg"
    path.write_bytes(b"x")
    env = Env(sessionmaker, photos=Photo(str(path)))
    i = fake()
    await handlers.handle_start(i, env)
    kwargs = i.response.send_message.call_args.kwargs
    assert kwargs["content"] is None and kwargs["embed"].image.url == "attachment://p.jpg"
    assert kwargs["file"].filename == "p.jpg"
    await known_user(sessionmaker)
    click = fake(NavCb(key="language").pack())
    await handlers.handle_component(click, env)
    edit = click.response.edit_message.call_args.kwargs
    assert edit["attachments"][0].filename == "p.jpg" and edit["embed"] is not None
    plain = fake(NavCb(key="main").pack())
    await handlers.handle_component(plain, env)
    cleared = plain.response.edit_message.call_args.kwargs
    assert cleared["attachments"] == [] and cleared["embed"] is None


async def test_photo_failure_sends_the_embed_without_it(sessionmaker) -> None:
    await screen_with_photo(sessionmaker)
    message = dm()
    await handlers.handle_dm(message, Env(sessionmaker, photos=Photo(None)))
    kwargs = message.channel.send.call_args.kwargs
    assert kwargs["embed"] is not None and "file" not in kwargs


async def test_build_client_wires_the_telegram_bot_into_photos(sessionmaker) -> None:
    assert build_client(MagicMock(), sessionmaker).env.photos is None
    bot = MagicMock()
    client = build_client(MagicMock(), sessionmaker, bot)
    assert isinstance(client.env.photos, Photos) and client.env.photos.bot is bot
    await client.close()
