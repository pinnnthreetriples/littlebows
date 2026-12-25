"""The owner's editor code is not a public file: only an admin gets it, with a signed key."""

import asyncio
import re
import time
from unittest.mock import AsyncMock

import pytest
from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient

from shop_bot.services import admins
from shop_bot.webapp import next_game, owner_js, samples_api, signed
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import ADMIN, PLAYER, auth

# what only the owner's code may name: the hidden limits, the weights of bought tries, the scenarios
SECRETS = ("week_video_cap", "day_bonus_cap", "week_video_budget", "paid_weight", "scenarios")
SECRETS += ("reels_fund_pct", "reels_big_stars")
HOME = next_game.PAGE
IMPORTS = re.compile(r"""\bfrom\s*["']([^"']+)["']""")


def _name() -> str:
    (path,) = owner_js.FILES.glob("*.js")  # one file: a second could not carry the key
    return path.name


async def _raw(web: TestClient, path: str, headers: dict[str, str] | None = None) -> str:
    """The head of the answer to `path` as it is spelled: a client would tidy the address up."""
    reader, writer = await asyncio.open_connection(web.host, web.port)
    lines = {"Host": "games.test", "Connection": "close"} | (headers or {})
    head = "".join(f"{name}: {value}\r\n" for name, value in lines.items())
    writer.write(f"GET {path} HTTP/1.1\r\n{head}\r\n".encode())
    answer = await reader.read()
    writer.close()
    return answer.split(b"\r\n\r\n")[0].decode()


async def _no_secret(answer: ClientResponse) -> None:
    body = await answer.text()
    assert not any(word in body for word in SECRETS), body[:200]


def test_no_public_file_of_the_game_names_the_owners_settings() -> None:
    for path in (next_game.NEXT / "assets").rglob("*"):
        if path.suffix in (".js", ".json", ".css"):
            text = path.read_text(encoding="utf-8")
            assert not [word for word in SECRETS if word in text], path.name


async def test_the_owners_file_is_not_public(web: TestClient) -> None:
    name = _name()
    for url in (f"{HOME}owner/{name}", f"{HOME}assets/..%2Fowner%2F{name}", f"{HOME}{name}"):
        answer = await web.get(url)
        assert answer.status == 404, url
        assert "immutable" not in answer.headers["Cache-Control"], url
        await _no_secret(answer)


async def test_a_player_gets_no_key(web: TestClient) -> None:
    answer = await web.get("/api/admin/module", headers=auth(PLAYER))
    assert answer.status == 403
    assert (await web.get("/api/admin/module")).status == 401


async def test_an_admin_imports_the_editor_with_the_signed_key(web: TestClient) -> None:
    key = (await (await web.get("/api/admin/module", headers=auth(ADMIN))).json())["key"]
    editor = await web.get(f"{HOME}owner/{_name()}", params={"k": key})
    assert editor.status == 200 and editor.headers["Cache-Control"] == "no-store"
    assert "javascript" in editor.headers["Content-Type"]
    code = await editor.text()
    assert all(word in code for word in SECRETS)
    # it runs inside the page: what it imports are the page's own public files
    shared = IMPORTS.findall(code)
    assert shared and all(name.startswith("../assets/") for name in shared), shared
    for name in shared:
        assert (await web.get(HOME + name.removeprefix("../"))).status == 200, name
    # a page of an earlier build asks under its own version; a file it does not have is a 404
    old = "/next/v/000000000000/owner/"
    assert (await web.get(old + _name(), params={"k": key})).status == 200
    for missing in (f"{old}owner-gone.js", f"{HOME}owner/..%2Findex.html"):
        answer = await web.get(missing, params={"k": key})
        assert answer.status == 404 and answer.headers["Cache-Control"] == "no-store", missing


async def test_a_forged_expired_or_player_key_gets_nothing(web: TestClient) -> None:
    good = owner_js.sign(TEST_TOKEN, ADMIN)
    forged = good[:-1] + ("0" if good[-1] != "0" else "1")
    expired = owner_js.sign(TEST_TOKEN, ADMIN, now=time.time() - 2 * owner_js.TTL)
    player = owner_js.sign(TEST_TOKEN, PLAYER)  # signed, but the user is not an admin
    long = "9" * 4400  # more digits than Python converts to a number
    for bad in (forged, expired, player, "x", f"{ADMIN}.1.2", "", f"{long}.1.2", f"1.{long}.2"):
        answer = await web.get(f"{HOME}owner/{_name()}", params={"k": bad})
        assert answer.status == 404, bad
        await _no_secret(answer)


async def test_a_key_changed_by_hand_or_of_an_admin_no_more_gets_nothing(
    web: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    good = owner_js.sign(TEST_TOKEN, ADMIN)
    _, until, seal = good.split(".")
    player = owner_js.sign(TEST_TOKEN, PLAYER).split(".")
    changed = (
        f"{PLAYER}.{until}.{seal}",
        f"{ADMIN}.{int(until) + 3600}.{seal}",  # a longer life
        f"{ADMIN}.{player[1]}.{player[2]}",  # the seal of a player's key
        signed.sign(samples_api.PURPOSE, TEST_TOKEN, ADMIN, 600),  # a preview's address
        owner_js.sign("2:other", ADMIN),
    )
    url = f"{HOME}owner/{_name()}"
    for bad in changed:
        answer = await web.get(url, params={"k": bad})
        assert answer.status == 404, bad
        await _no_secret(answer)
    assert (await web.get(url, params={"k": good})).status == 200
    monkeypatch.setattr(admins, "is_admin", AsyncMock(return_value=False))  # taken off the list
    assert (await web.get(url, params={"k": good})).status == 404


async def test_the_packed_copies_are_as_closed_as_the_file(web: TestClient) -> None:
    key, name = owner_js.sign(TEST_TOKEN, ADMIN), _name()
    for pack in (".br", ".gz"):  # by their own names: not even with the key
        assert (owner_js.FILES / (name + pack)).is_file()
        for place in ("owner/", "assets/..%2Fowner%2F", "assets/../owner/", "v/0/owner/"):
            for query in ("", f"?k={key}"):
                head = await _raw(web, f"{HOME}{place}{name}{pack}{query}")
                assert " 404 " in head.splitlines()[0], (place, pack, query)
    for coding in ("br", "gzip"):  # as a coding of the file: only with the key, and never kept
        ask = {"Accept-Encoding": coding}
        assert " 404 " in (await _raw(web, f"{HOME}owner/{name}", ask)).splitlines()[0]
        head = await _raw(web, f"{HOME}owner/{name}?k={key}", ask)
        assert " 200 " in head.splitlines()[0]
        assert f"Content-Encoding: {coding}" in head and "Cache-Control: no-store" in head


async def test_no_spelling_of_an_admin_address_passes_the_guard(web: TestClient) -> None:
    starts = ("/api/admin/", "//api/admin/", "/api//admin/", "/api/./admin/", "/%61pi/%61dmin/")
    starts += ("/api%2Fadmin%2F", "/API/admin/", "/next/../api/admin/", "/next/%2E%2E/api/admin/")
    for start in starts:
        for path in ("module", "practice", "editor"):
            for headers in ({}, auth(PLAYER)):
                status = (await _raw(web, start + path, headers)).split()[1]
                assert status in ("401", "403", "404"), (start + path, status)
