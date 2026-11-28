"""A Discord buyer's copy: the archive message is forwarded to their DMs."""

from types import SimpleNamespace
from typing import Any

import discord
import pytest

from shop_bot.discord_ui import video_sender
from shop_bot.discord_ui.video_sender import DiscordVideoSender
from shop_bot.services import discord_video
from shop_bot.services.messenger import RetryLater, SendFailed, Unreachable
from tests.unit.discord_ui.archive_fakes import (
    CHANNEL,
    DC,
)


def http_error(
    cls: type[discord.HTTPException], status: int, retry: str | None = None
) -> Exception:
    headers = {"Retry-After": retry} if retry else {}
    response: Any = SimpleNamespace(status=status, reason="x", headers=headers)
    return cls(response, {"code": 50007, "message": "x"})


class FakeArchived:
    def __init__(
        self,
        forward_errors: list[Exception] | None = None,
        files: tuple[tuple[str, int], ...] = (("a.mp4", 9),),
    ) -> None:
        self.id = 5
        self.forward_errors = forward_errors or []
        self.forwarded: list[Any] = []
        self.attachments = [
            SimpleNamespace(url=f"https://cdn/{name}", size=size, to_file=self._file(name))
            for name, size in files
        ]

    @staticmethod
    def _file(name: str) -> Any:
        async def to_file() -> str:
            return f"file:{name}"

        return to_file

    async def forward(self, dm: Any) -> Any:
        if self.forward_errors:
            raise self.forward_errors.pop(0)
        self.forwarded.append(dm)
        return SimpleNamespace(id=900)


class FakeDM:
    def __init__(self) -> None:
        self.sent: list[tuple[str | None, list[Any]]] = []

    async def send(self, content: str | None = None, files: list[Any] | None = None) -> Any:
        self.sent.append((content, files or []))
        return SimpleNamespace(id=901)


class FakeDirect:
    def __init__(self, dm_error: Exception | None = None) -> None:
        self.channel, self.dm_error, self.forgotten = FakeDM(), dm_error, []

    async def dm(self, user_id: int) -> FakeDM:
        if self.dm_error:
            raise self.dm_error
        return self.channel

    def forget(self, user_id: int) -> None:
        self.forgotten.append(user_id)


class FakeClient:
    def __init__(self, archived: FakeArchived | Exception) -> None:
        self.archived = archived

    def get_channel(self, channel_id: int) -> Any:
        archived = self.archived

        async def fetch_message(_mid: int) -> Any:
            if isinstance(archived, Exception):
                raise archived
            return archived

        return SimpleNamespace(fetch_message=fetch_message)


def sender(
    archived: FakeArchived | Exception, direct: FakeDirect | None = None
) -> tuple[DiscordVideoSender, FakeDirect]:
    direct = direct or FakeDirect()
    return DiscordVideoSender(FakeClient(archived), direct), direct  # type: ignore[arg-type]


async def test_the_archive_message_is_forwarded_to_the_dm() -> None:
    archived = FakeArchived()
    video, direct = sender(archived)
    assert await video.send_video(DC, CHANNEL, 5) == 900
    assert archived.forwarded == [direct.channel]


async def test_a_rate_limit_becomes_retry_later() -> None:
    video, _ = sender(FakeArchived([http_error(discord.HTTPException, 429, "4.5")]))
    with pytest.raises(RetryLater) as caught:
        await video.send_video(DC, CHANNEL, 5)
    assert caught.value.retry_after == 4.5


async def test_closed_dms_make_the_buyer_unreachable() -> None:
    video, direct = sender(FakeArchived([http_error(discord.Forbidden, 403)]))
    with pytest.raises(Unreachable):
        await video.send_video(DC, CHANNEL, 5)
    assert direct.forgotten == [DC]
    video, _ = sender(FakeArchived(), FakeDirect(http_error(discord.Forbidden, 403)))
    with pytest.raises(Unreachable):
        await video.send_video(DC, CHANNEL, 5)


async def test_a_server_fault_is_an_unknown_outcome() -> None:
    video, _ = sender(FakeArchived([http_error(discord.DiscordServerError, 503)]))
    with pytest.raises(discord_video.AmbiguousSend):
        await video.send_video(DC, CHANNEL, 5)


async def test_a_missing_archive_message_is_not_the_buyers_fault() -> None:
    video, _ = sender(http_error(discord.NotFound, 404))
    with pytest.raises(SendFailed) as caught:
        await video.send_video(DC, CHANNEL, 5)
    assert not isinstance(caught.value, Unreachable)


async def test_when_forwarding_is_refused_a_small_file_is_uploaded_again() -> None:
    archived = FakeArchived([http_error(discord.HTTPException, 400)])
    video, direct = sender(archived)
    assert await video.send_video(DC, CHANNEL, 5) == 901
    assert direct.channel.sent == [(None, ["file:a.mp4"])]


async def test_a_big_file_goes_as_a_fresh_link() -> None:
    big = video_sender.UPLOAD_LIMIT + 1
    video, direct = sender(
        FakeArchived([http_error(discord.HTTPException, 400)], (("big.mp4", big),))
    )
    await video.send_video(DC, CHANNEL, 5)
    assert direct.channel.sent == [("https://cdn/big.mp4", [])]
