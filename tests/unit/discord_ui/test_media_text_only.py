"""A screen that holds a GIF or a video is a Telegram-only look: Discord shows its text alone and
never asks the photo cache for the file."""

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.discord_ui import messenger as dm
from shop_bot.discord_ui.layout import to_discord
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Media, Rendered
from shop_bot.services.screens import compose
from tests.unit.discord_ui.test_messenger import DC, FakeClient
from tests.unit.discord_ui.test_messenger_photo import Channel


class CountingPhotos:
    def __init__(self) -> None:
        self.asked: list[str] = []

    async def photo_url(self, file_id: str) -> str | None:
        self.asked.append(file_id)
        return None


@pytest.mark.parametrize("kind", ["animation", "video"])
def test_the_text_goes_out_alone(kind: str) -> None:
    screen = to_discord(Rendered(text="Привет", media=Media("FILE", kind, spoiler=True)))
    assert (screen.content, screen.description, screen.photo) == ("Привет", None, None)


def test_a_photo_with_a_spoiler_is_still_a_photo() -> None:
    screen = to_discord(Rendered(text="Привет", media=Media("FILE", "photo", spoiler=True)))
    assert (screen.content, screen.description, screen.photo) == ("", "Привет", "FILE")


@pytest.mark.parametrize("kind", ["animation", "video"])
async def test_a_composed_screen_with_a_gif_or_video_has_no_photo(uow: Uow, kind: str) -> None:
    screen = await uow.screens.get("main")
    assert screen is not None
    screen.photo_file_id, screen.media_kind = "FILE", kind
    rendered = await compose(uow, "main")
    assert rendered.media is not None and rendered.media.kind == kind
    assert rendered.photo is None
    assert to_discord(rendered).photo is None


@pytest.mark.parametrize("kind", ["animation", "video", "photo"])
async def test_the_photo_cache_is_asked_only_for_photos(
    sessionmaker: async_sessionmaker, kind: str
) -> None:
    client, channel, photos = FakeClient(), Channel(), CountingPhotos()
    client.channel = channel  # type: ignore[assignment]  # a recording channel
    sender = dm.DiscordMessenger(client, sessionmaker, photos)  # type: ignore[arg-type]
    await sender.send_screen(DC, Rendered(text="Скидка", media=Media("AgAC", kind)))
    (sent,) = channel.sent
    assert photos.asked == (["AgAC"] if kind == "photo" else [])
    if kind != "photo":
        assert sent["content"] == "Скидка" and "embed" not in sent and "file" not in sent
