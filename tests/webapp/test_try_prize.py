"""A game prize that is a try: the play answer, the balance, nothing sent to the chat, and the
owner's editor choosing between videos, a try and empty."""

import asyncio

from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.webapp import api
from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import RecordingSession
from tests.webapp.conftest import PLAYER, auth, make_room, open_game
from tests.webapp.test_admin import _error, _fill_archive, _pool, _send


async def _game_of_a_try(maker: async_sessionmaker) -> tuple[int, int]:
    """A wheel of 2 videos (weight 1) and a try (weight 1 000 000, so it wins)."""
    game_id, tier_id = await open_game(maker, prizes=((2, 1),))
    async with maker() as session:
        uow = Uow(session)
        await uow.games.add_prize(tier_id, 0, 1_000_000, tries_count=1)
        await uow.commit()
    return game_id, tier_id


async def test_a_won_try_is_in_the_answer_and_the_balance_and_sends_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, _ = await _game_of_a_try(sessionmaker)
    state = await (await web.get("/api/state", headers=auth())).json()
    prizes = next(g for g in state["games"] if g["kind"] == "wheel")["tiers"][0]["prizes"]
    assert [(p["videos"], p["tries"], p["name"], p["price_cents"]) for p in prizes] == [
        (2, 0, "2 видео", 200),
        (0, 1, "🎟 Попытка", 0),
    ]
    resp = await web.post(
        "/api/play",
        headers=auth(),
        json={"game_id": game_id, "tier_id": None, "request_id": "req-try-01"},
    )
    assert resp.status == 200
    body = await resp.json()
    assert (body["videos"], body["won_tries"], body["tries"]) == (0, 1, 1)
    assert (body["product_name"], body["order_id"], body["price_cents"]) == ("🎟 Попытка", None, 0)
    await asyncio.gather(*web.app[TASKS])
    assert not web.app[api.REVEALS]  # nothing waits for the page to show the prize
    assert isinstance(bot.session, RecordingSession)
    assert not [c for c in bot.session.calls if type(c).__name__ == "SendMessage"]
    async with sessionmaker() as session:
        assert await session.scalar(select(func.count()).select_from(Order)) == 0
        user = await session.get(User, PLAYER)
        assert user is not None and (user.bonus_tries, user.game_tries) == (1, 0)
    again = await web.post(
        "/api/play",
        headers=auth(),
        json={"game_id": game_id, "tier_id": None, "request_id": "req-try-01"},
    )
    assert await again.json() == body  # a replay shows the same win, the try is not added twice
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert (last["won_tries"], last["tries"], last["product_name"]) == (1, 1, "🎟 Попытка")
    plain = await web.get("/api/state", headers=auth())
    assert (await plain.json())["tries"]["balance"] == 1


async def test_the_owner_sets_a_try_prize_in_the_editor(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _fill_archive(sessionmaker)
    path = "/api/admin/prizes"
    added = (await _send(web, "POST", path, {"videos": 0, "tries": 1, "weight": 10}))["pool"]
    new = added["prizes"][-1]
    assert (new["videos"], new["tries"], new["name"]) == (0, 1, "🎟 Попытка")
    assert new["rarity"] >= 0 and round(new["chance"], 3) == round(10 / 112, 3)
    to_videos = (await _send(web, "PATCH", f"/api/admin/prizes/{new['id']}", {"videos": 3}))["pool"]
    assert (to_videos["prizes"][-1]["videos"], to_videos["prizes"][-1]["tries"]) == (3, 0)
    to_try = (
        await _send(web, "PATCH", f"/api/admin/prizes/{new['id']}", {"videos": 0, "tries": 1})
    )["pool"]
    assert (to_try["prizes"][-1]["videos"], to_try["prizes"][-1]["tries"]) == (0, 1)
    empty = (
        await _send(web, "PATCH", f"/api/admin/prizes/{new['id']}", {"videos": 0, "tries": 0})
    )["pool"]
    assert empty["prizes"][-1]["name"] == "Пусто"
    assert (await _pool(web))["prizes"] == empty["prizes"]


async def test_a_prize_never_gives_videos_and_a_try_at_once(web: TestClient) -> None:
    game = await _pool(web)
    both = {"videos": 2, "tries": 1, "weight": 5}
    msg = await _error(web, "POST", "/api/admin/prizes", both)
    assert "или видео, или попытку" in msg
    prize = game["prizes"][1]
    msg = await _error(web, "PATCH", f"/api/admin/prizes/{prize['id']}", {"videos": 2, "tries": 1})
    assert "или видео, или попытку" in msg
    assert "Попытка" in await _error(
        web, "PATCH", f"/api/admin/prizes/{prize['id']}", {"tries": 101}
    )
    assert (await _pool(web))["prizes"] == game["prizes"]  # nothing changed


async def test_the_owner_sets_how_many_tries_a_prize_gives(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await make_room(sessionmaker)  # 100 tries is a new kind of prize: it needs a sector
    path = "/api/admin/prizes"
    added = (await _send(web, "POST", path, {"videos": 0, "tries": 3, "weight": 10}))["pool"]
    three = added["prizes"][-1]
    assert (three["videos"], three["tries"], three["name"]) == (0, 3, "🎟 Попытки ×3")
    more = (await _send(web, "PATCH", f"/api/admin/prizes/{three['id']}", {"tries": 100}))["pool"]
    assert more["prizes"][-1]["tries"] == 100
    msg = await _error(web, "PATCH", f"/api/admin/prizes/{three['id']}", {"tries": 101})
    assert "от 0 до 100" in msg
