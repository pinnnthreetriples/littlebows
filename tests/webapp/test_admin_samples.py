"""«🎞 Пробники» in the Mini App's editor: rights, checks, order, visibility, deletion, the wait."""

from pathlib import Path

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import sample_intake
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.webapp.conftest import ADMIN, PLAYER, auth
from tests.webapp.samples_helpers import add_sample

API = "/api/admin/samples"


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=frozenset({ADMIN}),
        samples_dir=tmp_path / "samples",
    )


async def _call(web: TestClient, method: str, path: str, body: dict | None = None, user=ADMIN):
    return await web.request(method, f"{API}{path}", json=body, headers=auth(user))


def _titles(body: dict) -> list[str]:
    return [s["title"] for s in body["samples"]]


async def test_a_player_may_change_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    sample_id = await add_sample(sessionmaker, config.samples_dir, "clip")
    for method, path, body in (
        ("PATCH", f"/{sample_id}", {"visible": False}),
        ("POST", f"/{sample_id}/move", {"direction": "up"}),
        ("DELETE", f"/{sample_id}", None),
        ("POST", "/wait", {"kind": "new"}),
    ):
        assert (await _call(web, method, path, body, user=PLAYER)).status == 403


async def test_the_texts_are_checked_and_saved(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    sample_id = await add_sample(sessionmaker, config.samples_dir, "clip", visible=False)
    for body, words in (
        ({"title": "x" * 65}, "не длиннее 64"),
        ({"title": "   "}, "не может быть пустым"),
        ({"description": "x" * 301}, "не длиннее 300"),
        ({"visible": "yes"}, "Некорректный"),
        ({"price": 1}, "Некорректный"),
    ):
        answer = await _call(web, "PATCH", f"/{sample_id}", body)
        assert answer.status == 400 and words in (await answer.json())["message"], body
    answer = await _call(
        web, "PATCH", f"/{sample_id}", {"title": " Закат ", "description": "x" * 300}
    )
    sample = (await answer.json())["samples"][0]
    assert sample["title"] == "Закат" and len(sample["description"]) == 300
    shown = await _call(web, "PATCH", f"/{sample_id}", {"visible": True})
    assert (await shown.json())["samples"][0]["visible"] is True
    assert (await _call(web, "PATCH", "/999", {"visible": True})).status == 400


async def test_the_order_moves_one_place_and_stops_at_the_ends(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    root = config.samples_dir
    a = await add_sample(sessionmaker, root, "a", position=1)
    await add_sample(sessionmaker, root, "b", position=2)
    c = await add_sample(sessionmaker, root, "c", position=3)
    answer = await _call(web, "POST", f"/{c}/move", {"direction": "up"})
    assert _titles(await answer.json()) == ["a", "c", "b"]
    answer = await _call(web, "POST", f"/{a}/move", {"direction": "up"})
    assert _titles(await answer.json()) == ["a", "c", "b"]
    answer = await _call(web, "POST", f"/{a}/move", {"direction": "down"})
    assert _titles(await answer.json()) == ["c", "a", "b"]
    assert (await _call(web, "POST", f"/{a}/move", {"direction": "left"})).status == 400


async def test_deleting_a_sample_deletes_its_files(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    root = config.samples_dir
    gone = await add_sample(sessionmaker, root, "gone")
    await add_sample(sessionmaker, root, "kept")
    answer = await _call(web, "DELETE", f"/{gone}")
    assert _titles(await answer.json()) == ["kept"]
    assert sorted(p.name for p in root.iterdir()) == ["c-kept.jpg", "v-kept.mp4"]


async def test_the_wait_is_set_and_the_bot_asks_for_the_file(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    sample_id = await add_sample(sessionmaker, config.samples_dir, "Закат")
    assert (await _call(web, "POST", "/wait", {"kind": "cover", "id": sample_id})).status == 200
    async with sessionmaker() as session:
        wait = await sample_intake.get_wait(Uow(session), ADMIN)
    assert wait is not None and (wait.kind, wait.sample_id) == ("cover", sample_id)
    assert isinstance(bot.session, RecordingSession)
    asked = [c for c in bot.session.calls if type(c).__name__ == "SendMessage"][-1]
    assert "обложкой пробника «Закат»" in asked.text and asked.chat_id == ADMIN
    assert asked.reply_markup.inline_keyboard[0][0].callback_data == "a:samples:cancel:0:1:"
    for body in (
        {"kind": "new", "id": 1},
        {"kind": "video"},
        {"kind": "zip"},
        {"kind": "cover", "id": True},
        {"kind": "video", "id": 10**30},  # too big for SQLite: no row of ours, not a 500
    ):
        assert (await _call(web, "POST", "/wait", body)).status == 400, body
    assert (await _call(web, "POST", "/wait", {"kind": "video", "id": 999})).status == 400
