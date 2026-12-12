"""The first Mini App is served at `/` as always and at `/legacy/` with the same rules."""

import pytest
from aiohttp.test_utils import TestClient

from shop_bot.webapp import static_files

LEGACY = static_files.LEGACY


async def test_the_page_is_the_same_at_both_addresses(web: TestClient) -> None:
    root, legacy = await web.get("/"), await web.get("/legacy/")
    assert legacy.status == 200 and await legacy.text() == await root.text()
    assert legacy.headers["Content-Security-Policy"] == root.headers["Content-Security-Policy"]
    assert legacy.headers["Cache-Control"] == "no-cache"
    again = await web.get("/legacy/index.html")
    assert again.status == 200 and await again.text() == await root.text()


async def test_legacy_without_a_slash_goes_to_the_page(web: TestClient) -> None:
    answer = await web.get("/legacy", allow_redirects=False)
    assert answer.status == 302 and answer.headers["Location"] == "/legacy/"


async def test_legacy_serves_its_assets(web: TestClient) -> None:
    plain = await web.get("/legacy/js/api.js")
    assert plain.status == 200 and plain.headers["Cache-Control"] == "no-cache"
    versioned = await web.get(f"/legacy/{LEGACY.versioned}js/api.js")
    assert versioned.status == 200 and "immutable" in versioned.headers["Cache-Control"]
    assert await versioned.read() == await plain.read()
    font = await web.get("/legacy/fonts/manrope-latin.woff2")
    assert font.status == 200 and font.headers["Content-Type"] == "font/woff2"


async def test_legacy_misses_are_not_cached(web: TestClient) -> None:
    for path in ("/legacy/v/000000000000/js/ui.js", f"/legacy/{LEGACY.versioned}js/none.js"):
        answer = await web.get(path)
        assert answer.status == 404 and answer.headers["Cache-Control"] == "no-store", path
    assert (await web.get("/legacy/nope.txt")).status == 404
    assert (await web.get(f"/legacy/{LEGACY.versioned}../index.html")).status in (403, 404)


@pytest.mark.parametrize(
    "name", ["editor.js", "sheet.js", "scenarios.js", "samples-edit.js", "mock.js"]
)
async def test_the_owner_files_are_not_public_at_legacy(web: TestClient, name: str) -> None:
    for url in (
        f"/legacy/js/{name}",
        f"/legacy/{LEGACY.versioned}js/{name}",
        f"/legacy/js/games/../{name}",
    ):
        assert (await web.get(url)).status == 404, url
    assert (await web.get("/legacy/js/app.js")).status == 200
