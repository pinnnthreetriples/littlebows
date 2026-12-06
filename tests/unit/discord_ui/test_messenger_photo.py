"""A shop message with a photo reaches the DMs as an embed with the picture attached."""

from pathlib import Path
from typing import Any

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.discord_ui import messenger as dm
from shop_bot.services.render import Media, Rendered
from tests.unit.discord_ui.test_messenger import DC, FakeClient


class Channel:
    id = 555

    def __init__(self) -> None:
        self.sent: list[dict[str, Any]] = []

    async def send(self, **kwargs: Any) -> None:
        self.sent.append(kwargs)


class Photos:
    def __init__(self, path: str | None) -> None:
        self.path = path

    async def photo_url(self, file_id: str) -> str | None:
        return self.path


async def _send(maker: async_sessionmaker, photos: Photos) -> dict[str, Any]:
    client = FakeClient()
    channel = Channel()
    client.channel = channel  # type: ignore[assignment]  # a recording channel
    sender = dm.DiscordMessenger(client, maker, photos)  # type: ignore[arg-type]
    await sender.send_screen(DC, Rendered(text="Скидка", photo="AgAC"))
    (kwargs,) = channel.sent
    return kwargs


async def test_the_photo_is_attached_to_an_embed(
    sessionmaker: async_sessionmaker, tmp_path: Path
) -> None:
    path = tmp_path / "p.jpg"
    path.write_bytes(b"jpg")
    kwargs = await _send(sessionmaker, Photos(str(path)))
    assert kwargs["embed"].description == "Скидка"
    assert kwargs["file"].filename == "p.jpg"


async def test_a_photo_that_cannot_be_had_is_sent_without_it(
    sessionmaker: async_sessionmaker,
) -> None:
    kwargs = await _send(sessionmaker, Photos(None))
    assert kwargs["embed"].description == "Скидка" and "file" not in kwargs


async def test_a_drawn_picture_is_attached_without_the_photo_cache(
    sessionmaker: async_sessionmaker,
) -> None:
    client = FakeClient()
    channel = Channel()
    client.channel = channel  # type: ignore[assignment]  # a recording channel
    sender = dm.DiscordMessenger(client, sessionmaker, Photos(None))  # type: ignore[arg-type]
    await sender.send_screen(DC, Rendered(text="Цифры", media=Media("card:1", upload=b"png")))
    (kwargs,) = channel.sent
    assert kwargs["file"].filename == "card.png"
    assert kwargs["embed"].image.url == "attachment://card.png"
