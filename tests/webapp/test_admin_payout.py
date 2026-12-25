"""PUT /api/admin/payout: the owner sets the paid wheel by its return and hit rate; the editor's
pool tells what the wheel gives now (services/games/payout.py)."""

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.webapp.conftest import open_game
from tests.webapp.test_admin import _error, _send

PAYOUT = "/api/admin/payout"


async def _wheel(maker: async_sessionmaker) -> None:
    """«Пусто», +1 попытка, скидка 25 % and 1 видео; a key is worth 100 stars, a play costs 25."""
    await open_game(maker, prizes=((0, 60), (1, 5)))
    async with maker() as session:
        uow = Uow(session)
        tier = await uow.games.main_tier()
        await uow.games.add_prize(tier.id, 0, 25, tries_count=1)
        await uow.games.add_prize(tier.id, 0, 10, discount_pct=25)
        for sector in await uow.wallet.sectors():
            sector.stars, sector.weight = 100, 1
        await uow.commit()


async def test_the_pool_tells_what_the_paid_wheel_gives(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _wheel(sessionmaker)
    payout = (await _send(web, "GET", "/api/admin/editor", None))["pool"]["payout"]
    # 5 of 100 plays give a video worth 4 plays, 25 give one more play: 0.05 × 4 / 0.75
    assert round(payout["rtp"], 4) == 0.2667 and payout["hit"] == 0.4
    assert payout["preset"] is None
    assert payout["presets"]["balance"] == [50, 45]


async def test_the_owner_sets_the_return_and_the_hit_rate(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _wheel(sessionmaker)
    pool = (await _send(web, "PUT", PAYOUT, {"rtp": 50, "hit": 45}))["pool"]
    assert sum(p["paid_weight"] for p in pool["prizes"]) == 1000
    assert pool["payout"]["hit"] == 0.45
    assert abs(pool["payout"]["rtp"] - 0.5) < 0.01 and pool["payout"]["preset"] == "balance"
    assert [p["weight"] for p in pool["prizes"]] == [60, 5, 25, 10]  # what the players see stays


async def test_the_highest_return_offered_is_one_the_biggest_pack_can_bear(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Its tries cost 28 % less, so 85 % of what they cost is 61 % of a single try's price."""
    await _wheel(sessionmaker)
    pool = (await _send(web, "GET", "/api/admin/editor", None))["pool"]
    assert pool["payout"]["ranges"]["rtp"] == [10, 61]
    assert "Отдача" in await _error(web, "PUT", PAYOUT, {"rtp": 62, "hit": 45})
    await _send(web, "PUT", PAYOUT, {"rtp": 61, "hit": 45})


async def test_a_wrong_or_unreachable_payout_changes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _wheel(sessionmaker)
    assert "Отдача" in await _error(web, "PUT", PAYOUT, {"rtp": 99, "hit": 45})
    assert "Выигрышных" in await _error(web, "PUT", PAYOUT, {"rtp": 50, "hit": 100})
    assert "эти призы дают отдачу от" in await _error(web, "PUT", PAYOUT, {"rtp": 60, "hit": 5})
    await _error(web, "PUT", PAYOUT, {"rtp": 50})  # both numbers, or nothing
    pool = (await _send(web, "GET", "/api/admin/editor", None))["pool"]
    assert [p["paid_weight"] for p in pool["prizes"]] == [60, 5, 25, 10]
