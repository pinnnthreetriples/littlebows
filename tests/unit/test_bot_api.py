"""Choosing the Bot API server: the public one by default, ours only by the owner's switch."""

from pathlib import Path

import pytest
from aiogram import Bot
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import bot_api

LOCAL = "http://127.0.0.1:8088"


def config(url: str = "") -> Settings:
    return Settings(bot_token="1:test", bot_api_url=url)  # noqa: S106


class Calls:
    def __init__(self, monkeypatch: pytest.MonkeyPatch, *, up: bool = True, out: bool = True):
        self.log_outs: list[bool] = []  # True: asked on a local session
        self.up, self.out = up, out
        monkeypatch.setattr(bot_api, "healthy", self.healthy)
        monkeypatch.setattr(bot_api, "_log_out", self.log_out)

    async def healthy(self, _url: str) -> bool:
        return self.up

    async def log_out(self, _token: str, session: object) -> bool:
        self.log_outs.append(session is not None)
        return self.out


async def recorded(sessionmaker: async_sessionmaker) -> str:
    async with sessionmaker() as session:
        return await Uow(session).settings.get(bot_api.MODE) or bot_api.CLOUD


def test_only_a_loopback_address_is_accepted() -> None:
    assert config(LOCAL + "/").bot_api_url == LOCAL
    assert config("http://localhost:8088").bot_api_url == "http://localhost:8088"
    for bad in ("https://api.telegram.org", "http://example.com:8088", "http://127.0.0.1"):
        with pytest.raises(ValidationError):
            config(bad)


async def test_without_the_switch_nothing_happens(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = Calls(monkeypatch)
    assert await bot_api.choose(config(), sessionmaker) is None
    assert calls.log_outs == [] and await recorded(sessionmaker) == "cloud"


async def test_the_switch_logs_out_of_the_public_api_once(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = Calls(monkeypatch)
    session = await bot_api.choose(config(LOCAL), sessionmaker)
    assert session is not None and session.api.is_local
    assert calls.log_outs == [False] and await recorded(sessionmaker) == LOCAL
    again = await bot_api.choose(config(LOCAL), sessionmaker)  # the next start: no second logOut
    assert again is not None and calls.log_outs == [False]


async def test_a_server_that_does_not_answer_keeps_the_bot_public(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = Calls(monkeypatch, up=False)
    assert await bot_api.choose(config(LOCAL), sessionmaker) is None
    assert calls.log_outs == [] and await recorded(sessionmaker) == "cloud"


async def test_a_failed_logout_keeps_the_bot_public(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    Calls(monkeypatch, out=False)
    assert await bot_api.choose(config(LOCAL), sessionmaker) is None
    assert await recorded(sessionmaker) == "cloud"


async def test_the_way_back_logs_out_of_the_local_server(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = Calls(monkeypatch)
    await bot_api.choose(config(LOCAL), sessionmaker)
    assert await bot_api.choose(config(), sessionmaker) is None
    assert calls.log_outs == [False, True] and await recorded(sessionmaker) == "cloud"


async def test_the_bot_stays_local_while_the_server_is_down(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = Calls(monkeypatch)
    await bot_api.choose(config(LOCAL), sessionmaker)
    calls.up = False  # the public server no longer has the token: use the local one anyway
    session = await bot_api.choose(config(LOCAL), sessionmaker)
    assert session is not None and session.api.is_local


async def test_a_local_download_removes_the_servers_copy(tmp_path: Path) -> None:
    source = tmp_path / "documents" / "file_1.mp4"
    source.parent.mkdir()
    source.write_bytes(b"video")

    class Local(Bot):
        async def get_file(self, file_id: str):  # noqa: ARG002
            class Info:
                file_path = str(source)

            return Info()

    bot = Local("1:test", session=bot_api.local_session(LOCAL))
    target = tmp_path / "out.mp4"
    await bot_api.download(bot, "x", target)
    assert target.read_bytes() == b"video" and not source.exists()
    await bot.session.close()
