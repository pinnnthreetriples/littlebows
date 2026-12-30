"""What the owner's page «БАРАБАНЫ» tells of the spins made (webapp/admin_reels.py): the last week,
the latest spins in pages, and how the prizes came against the plan."""

from datetime import timedelta
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.reel_stats import ReelStatsRepo
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import TEST_TOKEN
from tests.reels_setup import past
from tests.webapp.conftest import ADMIN, PLAYER
from tests.webapp.test_admin import _error, _send

PATH = "/api/admin/reels"
SPINS, REPORT = f"{PATH}/spins", f"{PATH}/report"
HELPER = 9002  # an admin who is not the main one


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN, webapp_url="https://games.test", admin_ids=(ADMIN, HELPER)
    )


async def _play(maker: async_sessionmaker, times: int = 1, **spun: Any) -> int:
    """`times` spins of the player an hour ago; the last one's play."""
    async with maker() as session:
        uow = Uow(session)
        user_id = spun.setdefault("user_id", PLAYER)
        if await uow.users.get(user_id) is None:
            uow.add(User(id=user_id, first_name="Анна\nСергеевна"))
            await uow.commit()
        made = [
            await past(uow, **({"at": utc_now() - timedelta(hours=1)} | spun)) for _ in range(times)
        ]
        return made[-1].play_id


async def test_the_week_and_the_fund_count_the_players_alone(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _play(sessionmaker, 2, kind="stars", amount=30, cost=25)
    await _play(sessionmaker, kind="videos", amount=1, source="free")
    await _play(sessionmaker, 2, source="bonus")
    await _play(sessionmaker, cost=1_000, user_id=ADMIN)
    await _play(sessionmaker, cost=70, at=utc_now() - timedelta(days=8))
    shown = await _send(web, "GET", PATH)
    assert shown["week"] == {"free": 3, "bought": 2, "income": 50, "given": 181}  # 60 + 120.9
    pct = int(DEFAULTS["reels_fund_pct"])
    assert shown["fund"] == 1_120 * pct // 100 - 60  # an admin later: old spins stay paid
    await _play(sessionmaker, kind="stars", amount=1_000)
    assert (await _send(web, "GET", PATH))["fund"] == 1_120 * pct // 100 - 1_060  # below 0 as it is


async def test_the_latest_spins_come_in_pages(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _play(sessionmaker, 20, source="free")
    offer = await _play(sessionmaker, offers=True)
    await _play(sessionmaker, kind="stars", amount=5, admin=True)
    await _play(sessionmaker, kind="stars", amount=5, user_id=HELPER)
    at = utc_now() - timedelta(hours=1)
    last = await _play(
        sessionmaker,
        kind="coupon",
        amount=20,
        cost=25,
        at=at,
        round_of=offer,
        gears=8,
        added=True,
    )
    first = await _send(web, "GET", SPINS)
    assert len(first["spins"]) == 20 and first["spins"][0] == {
        "id": last,
        "at": pytest.approx((at - at.replace(1970, 1, 1, 0, 0, 0, 0)).total_seconds(), abs=1),
        "player": "Анна Сергеевна",
        "ticket": "bought",
        "kind": "coupon",
        "amount": 20,
        "cost": 25,
        "gears": 8,
        "added": True,
    }
    assert first["spins"][1]["id"] == offer and first["spins"][1]["gears"] is None
    rest = await _send(web, "GET", f"{SPINS}?before={first['next']}")
    assert len(rest["spins"]) == 2 and rest["next"] is None
    ids = [spin["id"] for spin in first["spins"] + rest["spins"]]
    assert ids == sorted(set(ids), reverse=True) and len(ids) == 22


async def test_the_report_says_when_it_is_too_early_to_judge(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    nothing = await _send(web, "GET", REPORT)
    assert nothing == {
        "days": 7,
        "players": 0,
        "spins": 0,
        "bought": 0,
        "hits": None,
        "back": None,
        "prizes": [],
    }
    await _play(sessionmaker, 3, kind="stars", amount=5, cost=25)
    await _play(sessionmaker, 9, source="free")
    found = await _send(web, "GET", f"{REPORT}?days=30")
    assert (found["days"], found["players"], found["spins"], found["bought"]) == (30, 1, 12, 3)
    assert found["hits"] == {
        "fact": 0.25,
        "plan": pytest.approx(0.462 * 9 / 12 + 0.591 / 4),
        "early": True,
    }
    assert found["back"]["fact"] == pytest.approx(0.2) and found["back"]["early"] is True
    assert found["back"]["plan"] == pytest.approx(0.4309, abs=1e-4) and found["back"]["stray"] > 1
    named = {(row["kind"], row["amount"]): row for row in found["prizes"]}
    assert named["empty", 0]["came"] == 9 and named["empty", 0]["early"] is False
    assert named["stars", 5] == {
        "kind": "stars",
        "amount": 5,
        "came": 3,
        "plan": pytest.approx(0.13 * 12),
        "early": True,
    }
    assert [row["kind"] for row in found["prizes"]][:2] == ["stars", "stars"]
    assert found["prizes"][-1]["kind"] == "empty"
    # a rare prize is planned to come almost never, and the page is told so and not «never»
    assert 0 < named["videos", 10]["plan"] < 0.05


async def test_the_report_counts_nothing_the_page_does_not_show(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The bot's report tells more, and that takes most of its time (services/…/report.py)."""
    await _play(sessionmaker, 3, kind="stars", amount=5, cost=25)
    asked: list[str] = []

    def spy(name: str) -> Any:
        count = getattr(ReelStatsRepo, name)

        def counted(self: ReelStatsRepo, *args: Any) -> Any:
            asked.append(name)
            return count(self, *args)

        return counted

    for name in [name for name in vars(ReelStatsRepo) if not name.startswith("_")]:
        monkeypatch.setattr(ReelStatsRepo, name, spy(name))
    assert (await _send(web, "GET", REPORT))["spins"] == 3
    assert sorted(asked) == ["configs", "drawn", "groups", "players"]


async def test_free_spins_alone_say_nothing_of_a_bought_one(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _play(sessionmaker, source="free")
    found = await _send(web, "GET", f"{REPORT}?days=1")
    assert found["back"] is None and found["hits"]["fact"] == 0


@pytest.mark.parametrize(
    "query", ["spins?before=x", "spins?before=-1", f"spins?before={'9' * 20}", "report?days=2"]
)
async def test_a_wrong_address_is_refused(web: TestClient, query: str) -> None:
    assert "Некорректный" in await _error(web, "GET", f"{PATH}/{query}")
