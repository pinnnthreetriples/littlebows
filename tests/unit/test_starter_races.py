import asyncio

import pytest
from sqlalchemy import func, select

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterPlan
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from shop_bot.services.fulfil import deliver
from tests.unit.starter_fakes import BUYER, STARTER, paid, setup
from tests.unit.starter_game_fakes import award, game, reset_locks

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")


@pytest.fixture(autouse=True)
def locks(monkeypatch):
    reset_locks(monkeypatch)


async def test_simultaneous_purchase_and_gift_cannot_deadlock_or_reserve_the_same_slot(filedb):
    await setup(filedb)
    game_id, _, _ = await game(filedb)
    invoice_id = await paid(filedb)

    async def purchase():
        async with filedb() as session:
            uow = Uow(session)
            result = await deliver(uow, invoice_id)
            return (await uow.orders.get(result.order_id)).content

    async def gift():
        return (await award(filedb, game_id, "gift"))[1][0]

    links = await asyncio.wait_for(asyncio.gather(purchase(), gift()), 10)
    assert set(links) == set(STARTER[:2])
    async with filedb() as session:
        assert (await session.get(VideoStarterPlan, BUYER)).next_position == 2
        rows = list(await session.scalars(select(VideoDelivery).order_by(VideoDelivery.id)))
        assert [row.url for row in rows] == STARTER[:2]
        assert await Uow(session).deliveries.ids(rows[-1].next_attempt_at) == [rows[0].id]


async def test_same_game_request_in_two_processes_is_a_replay_not_a_second_gift(
    filedb, monkeypatch
):
    from shop_bot.services.games import play as module

    class SeparateProcess:
        async def __aenter__(self):
            return None

        async def __aexit__(self, *args):
            return False

    monkeypatch.setattr(module, "buy_lock", SeparateProcess())
    await setup(filedb)
    game_id, _, _ = await game(filedb)
    outcomes = await asyncio.wait_for(
        asyncio.gather(
            award(filedb, game_id, "same"),
            award(filedb, game_id, "same"),
        ),
        10,
    )
    assert outcomes[0][0].play_id == outcomes[1][0].play_id
    assert sum(result.replayed for result, _ in outcomes) == 1
    assert all(links == STARTER[:1] for _, links in outcomes)
    async with filedb() as session:
        assert (await session.get(VideoStarterPlan, BUYER)).next_position == 1
        assert await session.scalar(select(func.count()).select_from(GamePlay)) == 1
        assert await session.scalar(select(func.count()).select_from(VideoIssue)) == 1


async def test_two_parallel_gifts_take_distinct_slots_and_only_one_free_try(filedb):
    await setup(filedb)
    game_id, _, _ = await game(filedb, tries=1)
    outcomes = await asyncio.wait_for(
        asyncio.gather(
            award(filedb, game_id, "first"),
            award(filedb, game_id, "second"),
        ),
        10,
    )
    assert {links[0] for _, links in outcomes} == set(STARTER[:2])
    assert sum(result.free for result, _ in outcomes) == 1
    async with filedb() as session:
        assert (await Uow(session).users.get(BUYER)).game_tries == 0
        assert (await session.get(VideoStarterPlan, BUYER)).next_position == 2
