"""A Discord admin sends images only; what they send becomes a photo, whatever the screen held."""

import pytest

from shop_bot.discord_ui.admin import photo, runtime
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import OWNER, config, edit, person, press, text_of
from tests.unit.discord_ui.admin.test_photo import Image, screen_id, telegram


@pytest.fixture(autouse=True)
def forget_waits() -> None:
    photo._waiting.clear()  # noqa: SLF001


async def test_a_photo_replaces_a_gif_and_keeps_the_spoiler(uow: Uow) -> None:
    bot = telegram("NEWPIC")
    runtime.install(bot, None)
    owner, sid = await person(uow, OWNER), await screen_id(uow)
    screen = await uow.screens.by_id(sid)
    assert screen is not None
    screen.photo_file_id, screen.media_kind, screen.media_spoiler = "GIF", "animation", True
    await press(uow, owner, config(), edit("photo", sid))
    shown = await photo.take(uow, config(), bot, OWNER, [Image()], "ru")
    assert isinstance(shown, Rendered) and shown.photo == "NEWPIC"
    assert shown.media is not None and shown.media.kind == "photo" and shown.media.spoiler
    done = await press(uow, owner, config(), edit("save", sid))
    assert text_of(done).startswith("Сохранено")
    assert (screen.photo_file_id, screen.media_kind, screen.media_spoiler) == (
        "NEWPIC",
        "photo",
        True,
    )


async def test_the_hub_names_what_the_screen_holds(uow: Uow) -> None:
    owner, sid = await person(uow, OWNER), await screen_id(uow)
    screen = await uow.screens.by_id(sid)
    assert screen is not None
    screen.photo_file_id, screen.media_kind = "VID", "video"
    hub = await press(uow, owner, config(), edit("hub", sid))
    assert "Медиа: видео" in text_of(hub)
