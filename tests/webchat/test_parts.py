"""The web chat's small parts: tokens, codes, tries, files, the hub."""

import os
import time

import pytest
from aiogram import Bot
from aiogram.types import FSInputFile

from shop_bot.services import web_access as access
from shop_bot.webchat import files
from shop_bot.webchat.auth import OVERALL, PER_ADDRESS, WINDOW, Attempts, UsedLinks
from shop_bot.webchat.hub import Hub
from tests.handlers.harness import TEST_TOKEN, RecordingSession


def test_codes_read_back_however_they_are_typed() -> None:
    code = access._fresh_code()
    assert len(code) == 14 and code.count("-") == 2
    assert set(code.replace("-", "")) <= set(access.ALPHABET)
    assert access.code_hash(code.lower().replace("-", " ")) == access.code_hash(code)


@pytest.mark.parametrize(
    "token",
    [
        "",
        "ws.1.1.9999999999.n.bad",
        access.issue(TEST_TOKEN, access.LINK, 1, 1, 60),  # another kind
        access.issue(TEST_TOKEN, access.SESSION, 1, 1, -1),  # expired
        access.issue("2:other", access.SESSION, 1, 1, 60),  # another bot's
    ],
    ids=["empty", "forged", "other kind", "expired", "other bot"],
)
def test_bad_tokens_are_refused(token: str) -> None:
    with pytest.raises(access.BadToken):
        access.verify(TEST_TOKEN, access.SESSION, token)


def test_a_token_with_broken_claims_is_refused() -> None:
    body = "ws.x.1.9999999999.n"
    with pytest.raises(access.BadToken):
        access.verify(TEST_TOKEN, access.SESSION, f"{body}.{access.sign(TEST_TOKEN, body)}")


def test_tries_are_counted_per_address_and_in_all() -> None:
    tries = Attempts()
    assert all(tries.allow("a", now=0) for _ in range(PER_ADDRESS))
    assert not tries.allow("a", now=1)
    assert tries.allow("a", now=WINDOW + 1)
    crowd = Attempts()
    for n in range(OVERALL):
        assert crowd.allow(f"10.0.{n}", now=0)
    assert not crowd.allow("fresh", now=0)


def test_a_link_is_taken_once() -> None:
    used = UsedLinks()
    claims = access.Claims(1, 1, int(time.time()) + 60, "n")
    assert used.take(claims) and not used.take(claims)
    assert used.take(access.Claims(1, 1, int(time.time()) + 60, "other"))


def test_file_tokens_expire_and_cannot_be_forged() -> None:
    token = files.token_for(TEST_TOKEN, "file-id", "video", now=0)
    assert files.read_token(TEST_TOKEN, token, now=10) == ("file-id", "video")
    with pytest.raises(files.Missing):
        files.read_token(TEST_TOKEN, token, now=files.URL_SECONDS + 1)
    with pytest.raises(files.Missing):
        files.read_token("2:other", token, now=10)
    forged = f"{files._encode('x')}.{token.split('.')[1]}"
    with pytest.raises(files.Missing):
        files.read_token(TEST_TOKEN, forged, now=10)


async def test_telegram_files_are_fetched_once_and_the_cache_is_pruned(
    tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(files, "CACHE_KEEP", 1)
    telegram = RecordingSession()
    bot = Bot(TEST_TOKEN, session=telegram)
    first = await files.local_path(bot, "photo-1")
    assert first.read_bytes() == b"file"
    assert await files.local_path(bot, "photo-1") == first
    os.utime(first, (1, 1))  # long unused: the first to go
    await files.local_path(bot, "photo-2")
    assert not first.exists()
    assert [type(c).__name__ for c in telegram.calls] == ["GetFile", "GetFile"]
    with pytest.raises(files.Missing):
        await files.local_path(bot, "up:../secret")
    path = tmp_path / "pic.jpg"
    path.write_bytes(b"jpeg")
    ref = files.ref_of(FSInputFile(path))
    assert ref and (await files.local_path(bot, ref)).read_bytes() == b"jpeg"
    assert files.ref_of(None) is None


class _Socket:
    def __init__(self, broken: bool = False) -> None:
        self.sent: list[dict] = []
        self.broken = broken
        self.closed = False

    async def send_json(self, op: dict) -> None:
        if self.broken:
            raise ConnectionResetError
        self.sent.append(op)

    async def close(self, code: int = 1000) -> None:
        self.closed = True


async def test_the_hub_answers_the_request_then_the_sockets() -> None:
    hub, good, broken = Hub(), _Socket(), _Socket(broken=True)
    await hub.join(1, good, 1)  # ty: ignore[invalid-argument-type] - a stand-in for a websocket
    await hub.join(1, broken, 1)  # ty: ignore[invalid-argument-type] - a stand-in for a websocket
    with hub.collect(1) as ops:
        await hub.emit(1, {"op": "typing"})
        await hub.emit(2, {"op": "typing"})  # another user's: not this request's
    assert ops == [{"op": "typing"}] and good.sent == []
    await hub.emit(1, {"op": "del", "id": 3})
    assert good.sent == [{"op": "del", "id": 3}]
    await hub.emit(1, {"op": "del", "id": 4})
    assert len(good.sent) == 2
    await hub.close_all()
    assert good.closed and not hub._sockets
