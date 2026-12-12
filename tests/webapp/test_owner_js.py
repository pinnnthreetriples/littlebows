"""The owner's editor code is not a public file: only an admin gets it, from a signed address."""

import time

import pytest
from aiohttp.test_utils import TestClient

from shop_bot.webapp import owner_js, static_files
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import ADMIN, PLAYER, auth

LIMIT_WORDS = ("week_video_cap", "day_bonus_cap", "week_video_budget", "paid_weight", "лимит")


async def _no_secret(answer) -> None:
    body = await answer.text()
    assert not any(word in body for word in LIMIT_WORDS), body[:200]


@pytest.mark.parametrize("name", ["editor.js", "sheet.js", "samples-edit.js", "mock.js"])
async def test_the_owner_files_are_not_public(web: TestClient, name: str) -> None:
    for url in (
        f"/js/{name}",
        f"/{static_files.LEGACY.versioned}js/{name}",
        f"/js/games/../{name}",
    ):
        answer = await web.get(url)
        assert answer.status == 404, url
        await _no_secret(answer)
    assert (await web.get("/js/app.js")).status == 200  # the public files still are


async def test_a_player_gets_no_editor_address(web: TestClient) -> None:
    answer = await web.get("/api/admin/module", headers=auth(PLAYER))
    assert answer.status == 403
    assert (await web.get("/api/admin/module")).status == 401


async def test_an_admin_imports_the_editor_from_a_signed_address(web: TestClient) -> None:
    answer = await web.get("/api/admin/module", headers=auth(ADMIN))
    url = (await answer.json())["url"]
    assert url.startswith("/owner/") and url.endswith("/editor.js")
    editor = await web.get(url)
    assert editor.status == 200 and "no-store" in editor.headers["Cache-Control"]
    code = await editor.text()
    assert "week_video_cap" in code and "export async function mount" in code
    assert f"from '/{static_files.LEGACY.versioned}js/api.js'" in code  # the page's own api client
    assert "from './sheet.js'" in code  # the owner's sheet, from the same signed address
    sheet = await web.get(url.replace("/editor.js", "/sheet.js"))
    assert sheet.status == 200 and "paid_weight" in await sheet.text()
    samples = await web.get(url.replace("/editor.js", "/samples-edit.js"))
    assert samples.status == 200 and "export function open" in await samples.text()
    assert (await web.get(url.replace("/editor.js", "/mock.js"))).status == 404


async def test_a_forged_expired_or_player_address_gets_nothing(web: TestClient) -> None:
    signed = owner_js.sign(TEST_TOKEN, ADMIN)
    forged = signed[:-1] + ("0" if signed[-1] != "0" else "1")
    expired = owner_js.sign(TEST_TOKEN, ADMIN, now=time.time() - 2 * owner_js.TTL)
    player = owner_js.sign(TEST_TOKEN, PLAYER)  # signed, but the user is not an admin
    for bad in (forged, expired, player, "x", f"{ADMIN}.1.2"):
        answer = await web.get(f"/owner/{bad}/editor.js")
        assert answer.status == 404, bad
        await _no_secret(answer)
