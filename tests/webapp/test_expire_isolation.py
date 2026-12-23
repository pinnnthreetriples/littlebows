"""An offer the background job cannot end never keeps the next one open."""

import asyncio
from datetime import datetime, timedelta

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import Order, User
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games import chest_rest, peek, sale
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp.keys import TASKS
from tests.webapp.chest_helpers import chest_row, newbie, owned, pick
from tests.webapp.conftest import PLAYER, open_game
from tests.webapp.deck_helpers import play

pytestmark = pytest.mark.usefixtures("new_game_on")
OTHER = PLAYER + 1


async def _second_player(maker: async_sessionmaker) -> None:
    async with maker() as session:
        session.add(User(id=OTHER, first_name="Борис"))
        await session.commit()


async def test_one_broken_rest_offer_does_not_stop_the_next_from_ending(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, peek.SWITCH, "1")
    game_id, tier_id = await newbie(sessionmaker)
    await _second_player(sessionmaker)
    plays = []
    for user_id in (PLAYER, OTHER):
        for n in range(3):  # the newbie's scenario up to its video
            resp = await play(web, game_id, tier_id, f"{user_id}-req-{n}", user_id, deck=True)
            assert resp.status == 200, await resp.text()
        plays.append((await resp.json())["play_id"])
        await pick(web, plays[-1], "one", 0, user_id)
    first, second = plays
    await asyncio.gather(*web.app[TASKS])
    real = chest_rest._give_back

    async def give_back(uow: Uow, chest: NewbieChest) -> None:
        await real(uow, chest)
        if chest.play_id == first:
            raise RuntimeError("one broken offer")

    monkeypatch.setattr(chest_rest, "_give_back", give_back)
    later = utc_now() + chest_rest.REST_TIMEOUT + timedelta(seconds=1)
    async with sessionmaker() as session:
        await chest_rest.expire(Uow(session), later)
    broken = await chest_row(sessionmaker, first)
    assert broken.rest == "held" and broken.rest_order_id is not None  # rolled back whole
    assert (await owned(sessionmaker, broken.rest_order_id))[1] == "pending"
    assert (await chest_row(sessionmaker, second)).rest == "gone"


async def test_one_broken_sale_offer_does_not_stop_the_next_from_ending(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.games.add_prize(tier_id, 0, 1_000_000, discount_pct=25)  # it always wins
        await uow.settings.set("game_streak_bonus_enabled", "0")
        await uow.commit()
    await _second_player(sessionmaker)
    plays = []
    for user_id in (PLAYER, OTHER):
        resp = await play(web, game_id, tier_id, f"sale-req-{user_id}", user_id, deck=True)
        assert resp.status == 200, await resp.text()
        plays.append((await resp.json())["play_id"])
    first, second = plays
    real = sale._give_back

    async def give_back(uow: Uow, row: SaleChest, held: Order | None, now: datetime) -> None:
        await real(uow, row, held, now)
        if row.play_id == first:
            raise RuntimeError("one broken offer")

    monkeypatch.setattr(sale, "_give_back", give_back)
    async with sessionmaker() as session:
        await sale.expire(Uow(session), utc_now() + sale.SALE_TIMEOUT + timedelta(minutes=1))
    async with sessionmaker() as session:
        broken = await session.get(SaleChest, first)
        done = await session.get(SaleChest, second)
        assert broken is not None and done is not None
        assert broken.state == "held" and done.state == "done"  # the broken one: next tick
