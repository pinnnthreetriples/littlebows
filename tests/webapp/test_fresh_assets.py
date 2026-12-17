"""After a deploy the page loads its new files at once: they live under a version named by them."""

from pathlib import Path

import pytest
from aiohttp.test_utils import TestClient

from shop_bot.webapp import next_game


def test_the_version_follows_the_files(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "main.js").write_text("a", encoding="utf-8")
    monkeypatch.setattr(next_game, "NEXT", tmp_path)
    first = next_game._version()
    assert next_game._version() == first
    (tmp_path / "assets" / "main.js").write_text("b", encoding="utf-8")
    assert next_game._version() != first


async def test_a_missing_versioned_file_is_never_cached(web: TestClient) -> None:
    """Cloudflare keeps what is marked immutable: a 404 so marked would stay for a year, even
    after a deploy brings the file."""
    home = f"/next/v/{next_game.VERSION}/assets/"
    old = ("/next/v/000000000000/assets/x.js", "/w/v/000000000000/x.js")
    for path in (*old, f"{home}missing.js"):
        answer = await web.get(path)
        assert answer.status == 404, path
        assert answer.headers["Cache-Control"] == "no-store", path
    name = next((next_game.NEXT / "assets").glob("main-*.js")).name
    found = await web.get(home + name)
    again = await web.get(
        home + name, headers={"If-Modified-Since": found.headers["Last-Modified"]}
    )
    assert again.status == 304 and "immutable" in again.headers["Cache-Control"]
