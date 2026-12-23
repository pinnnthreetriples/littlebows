"""What an admin changes in the Mini App's editor goes into the same journal as what is changed in
the bot (services/admin_journal.py); a refused request and a player leave nothing there."""

from pathlib import Path
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from tests.handlers.harness import TEST_TOKEN
from tests.journal_rows import journal
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.samples_helpers import add_sample

HELPER = 9002
API = "/api/admin"


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=(ADMIN, HELPER),
        samples_dir=tmp_path / "samples",
    )


async def _call(
    web: TestClient, method: str, path: str, body: Any = None, *, user: int = HELPER, status=200
) -> Any:
    resp = await web.request(method, f"{API}{path}", json=body, headers=auth(user))
    assert resp.status == status, await resp.text()
    return await resp.json()


async def test_settings_one_row_each_and_only_for_what_changed(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = {"reminder_hour": 9, "price_stars": 30}
    await _call(web, "PATCH", "/settings", body, status=400)  # the price is the main admin's
    assert await journal(sessionmaker) == []
    await _call(web, "PATCH", "/settings", body, user=ADMIN)
    rows = await journal(sessionmaker)
    assert len(rows) == 2 and {row[0] for row in rows} == {ADMIN}
    assert (ADMIN, "setting", "Цена попытки", "25 ⭐", "30 ⭐") in rows
    await _call(web, "PATCH", "/settings", body, user=ADMIN)  # the same again
    assert len(await journal(sessionmaker)) == 2


async def test_prizes(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker, prizes=((0, 60), (1, 5)))
    before = {p["id"] for p in (await _call(web, "GET", "/editor"))["pool"]["prizes"]}
    made = await _call(web, "POST", "/prizes", {"videos": 2, "weight": 4, "title": "Клад"})
    [prize] = {p["id"] for p in made["pool"]["prizes"]} - before
    await _call(web, "PATCH", f"/prizes/{prize}", {"weight": 6})
    await _call(web, "PATCH", f"/prizes/{prize}", {"weight": 6})
    await _call(web, "PATCH", f"/prizes/{prize}", {"weight": -1}, status=400)
    await _call(web, "DELETE", f"/prizes/{prize}")
    rows = await journal(sessionmaker)
    assert [row[:2] for row in rows] == [
        (HELPER, "prize_add"),
        (HELPER, "prize_edit"),
        (HELPER, "prize_delete"),
    ]
    assert "вес 4" in rows[1][3] and "вес 6" in rows[1][4]


async def test_the_paid_wheel_and_the_rooms(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, prizes=((0, 60), (1, 5)))
    async with sessionmaker() as session:
        uow = Uow(session)
        tier = await uow.games.main_tier()
        await uow.games.add_prize(tier.id, 0, 25, tries_count=1)
        await uow.games.add_prize(tier.id, 0, 10, discount_pct=25)
        for sector in await uow.wallet.sectors():
            sector.stars, sector.weight = 100, 1
        await uow.commit()
    await _call(web, "PUT", "/payout", {"rtp": 99, "hit": 45}, status=400)
    assert await journal(sessionmaker) == []
    await _call(web, "PUT", "/payout", {"rtp": 50, "hit": 45})
    [row] = await journal(sessionmaker)
    assert row[:3] == (HELPER, "wheel", "платное колесо")
    assert row[4] == "отдача 50%, выигрышных 45%" and "выигрышных 40%" in row[3]


async def test_the_sectors_of_the_room(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    now = await _call(web, "GET", "/room")
    sectors = [{"stars": s["stars"], "weight": s["weight"]} for s in now["sectors"]]
    await _call(web, "PUT", "/room", {"sectors": sectors, "packs": now["packs"]})
    assert await journal(sessionmaker) == []  # saved as it was
    smallest = min(sectors, key=lambda s: s["stars"])
    smallest["weight"] += 1
    await _call(web, "PUT", "/room", {"sectors": sectors, "packs": now["packs"]})
    [row] = await journal(sessionmaker)
    assert row[:2] == (HELPER, "wheel") and f"({smallest['weight']})" in row[4]


async def test_scenarios(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    body = {"title": "Г", "steps": ["try1", "video"]}
    made = (await _call(web, "POST", "/scenarios", body))["scenarios"][-1]["id"]
    await _call(web, "PATCH", f"/scenarios/{made}", {"steps": ["empty", "video"]}, status=400)
    await _call(web, "PATCH", f"/scenarios/{made}", {"enabled": True})
    await _call(web, "PATCH", f"/scenarios/{made}", {"enabled": True})
    await _call(web, "DELETE", f"/scenarios/{made}")
    assert [row[1:3] for row in await journal(sessionmaker)] == [
        ("scenario_add", "«Г»"),
        ("scenario_edit", "«Г»"),
        ("scenario_delete", "«Г»"),
    ]


async def test_samples(web: TestClient, sessionmaker: async_sessionmaker, config: Settings) -> None:
    sample = await add_sample(sessionmaker, config.samples_dir, "Один")
    for _ in range(2):
        await _call(web, "PATCH", f"/samples/{sample}", {"visible": False})
    await _call(web, "DELETE", f"/samples/{sample}")
    assert await journal(sessionmaker) == [
        (HELPER, "sample_edit", "«Один»", "виден", "скрыт"),
        (HELPER, "sample_delete", "«Один»", "", ""),
    ]


async def test_a_player_leaves_nothing(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker)
    resp = await web.patch(f"{API}/settings", json={"reminder_hour": 9}, headers=auth(PLAYER))
    assert resp.status == 403
    assert (await web.get("/api/state", headers=auth(PLAYER))).status == 200
    assert await journal(sessionmaker) == []
