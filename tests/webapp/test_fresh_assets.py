"""After a deploy the page loads its new files at once: each is named by its content."""

from aiohttp.test_utils import TestClient

from shop_bot.webapp import next_game


async def test_a_missing_file_is_never_cached(web: TestClient) -> None:
    """Cloudflare keeps what is marked immutable: a 404 so marked would stay for a year, even
    after a deploy brings the file."""
    old = ("/next/v/000000000000/assets/x.js", "/w/v/000000000000/x.js")
    for path in (*old, f"{next_game.ASSETS}missing.js"):
        answer = await web.get(path)
        assert answer.status == 404, path
        assert answer.headers["Cache-Control"] == "no-store", path
    name = next((next_game.NEXT / "assets").glob("main-*.js")).name
    found = await web.get(next_game.ASSETS + name)
    again = await web.get(
        next_game.ASSETS + name, headers={"If-Modified-Since": found.headers["Last-Modified"]}
    )
    assert again.status == 304 and "immutable" in again.headers["Cache-Control"]


def test_every_picture_and_sheet_carries_its_contents_hash() -> None:
    """tools/build-assets.mjs: a picture keeps its address while it stays the same."""
    root = next_game.NEXT / "assets"
    files = [p for p in root.rglob("*") if p.suffix in (".webp", ".json")]
    assert files
    for path in files:
        stem = path.name.split("@")[0].split(".")[0]
        assert "-" in stem and len(stem.rsplit("-", 1)[1]) == 10, path.name
