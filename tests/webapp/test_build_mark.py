"""The answers of /api/ name the build of the game the server serves: a page opened before a deploy learns of the
new one from them and takes it by itself (prototypes/minigames-next/src/scenes/homeUpdate.ts)."""

from collections.abc import Iterator
from pathlib import Path

import pytest
from aiohttp.test_utils import TestClient

from shop_bot.webapp import next_game
from tests.webapp.conftest import auth

pytestmark = pytest.mark.usefixtures("new_game_on")

MARK = "X-Game-Build"


@pytest.fixture
def pages(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Path]:
    """A build of the test's own, read anew at each `deploy`."""
    monkeypatch.setattr(next_game, "NEXT", tmp_path)
    yield tmp_path
    next_game.page_files.cache_clear()


def deploy(root: Path, main: str, title: str = "") -> None:
    script = f'<script type="module" crossorigin src="./assets/{main}"></script>'
    (root / "index.html").write_text(f"<title>{title}</title>{script}", encoding="utf-8")
    next_game.page_files.cache_clear()  # the bot starts again


async def test_every_answer_names_the_script_of_the_committed_page(web: TestClient) -> None:
    main = next((next_game.NEXT / "assets").glob("main-*.js")).name
    for path, headers, status in (
        ("/api/state", auth(), 200),
        ("/api/plays/last", auth(), 200),
        ("/api/state", {}, 401),
    ):
        response = await web.get(path, headers=headers)
        assert (response.status, response.headers.get(MARK)) == (status, main), path
    page = await web.get(next_game.PAGE)
    assert f"./assets/{main}" in await page.text()
    assert MARK not in page.headers


async def test_a_deploy_changes_the_mark_only_with_the_games_script(
    web: TestClient, pages: Path
) -> None:
    async def mark() -> str | None:
        return (await web.get("/api/state", headers=auth())).headers.get(MARK)

    deploy(pages, "main-OLD.js")
    assert await mark() == "main-OLD.js"
    deploy(pages, "main-OLD.js")
    assert await mark() == "main-OLD.js"
    deploy(pages, "main-NEW.js")
    assert await mark() == "main-NEW.js"


async def test_a_page_without_its_script_gives_no_mark(web: TestClient, pages: Path) -> None:
    (pages / "index.html").write_text("<html></html>", encoding="utf-8")
    next_game.page_files.cache_clear()
    response = await web.get("/api/state", headers=auth())
    assert response.status == 200
    assert MARK not in response.headers
