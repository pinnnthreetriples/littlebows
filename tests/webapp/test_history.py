"""The player's history: star moves and what the plays won, newest first, paged by an opaque
cursor (services/games/history.py)."""

from datetime import timedelta

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import choose, play

pytestmark = pytest.mark.usefixtures("new_game_on")
START = utc_now().replace(microsecond=0) - timedelta(days=1)


async def _page(web: TestClient, before: str | None = None, user_id: int = PLAYER) -> dict:
    query = "" if before is None else f"?before={before}"
    resp = await web.get(f"/api/wallet/history{query}", headers=auth(user_id))
    assert resp.status == 200
    return await resp.json()


async def _all(web: TestClient) -> list[dict]:
    items, page = [], await _page(web)
    while True:
        items += page["items"]
        if page["next"] is None:
            return items
        assert isinstance(page["next"], str)
        page = await _page(web, page["next"])


def _move(minute: int, user_id: int = PLAYER) -> StarMove:
    at = START + timedelta(minutes=minute)
    return StarMove(user_id=user_id, amount=minute, kind="win", ref=minute, created_at=at)


def _play(game_id: int, minute: int, **won: int) -> GamePlay:
    return GamePlay(
        user_id=PLAYER,
        game_id=game_id,
        free=False,
        request_id=f"hist-{minute:05d}",
        result={},
        created_at=START + timedelta(minutes=minute),
        **won,
    )


async def _add(maker: async_sessionmaker, rows: list) -> None:
    async with maker() as session:
        session.add_all(rows)
        await session.commit()


async def test_nothing_won_is_an_empty_page(web: TestClient, sessionmaker: async_sessionmaker):
    game_id, _ = await open_game(sessionmaker)
    await _add(sessionmaker, [_play(game_id, 1)])  # an empty prize is no win
    assert await _page(web) == {"items": [], "next": None}


async def test_wins_and_star_moves_come_merged_newest_first(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker)
    deck = _play(game_id, 4, videos_count=3, deck_sold=1, deck_kept=2)
    rows = [_move(1), _play(game_id, 2, videos_count=2), _play(game_id, 3, tries_count=3)]
    await _add(sessionmaker, [*rows, deck, _play(game_id, 5, discount_pct=25), _move(6)])
    page = await _page(web)
    assert [(i["kind"], i["amount"]) for i in page["items"]] == [
        ("win", 6),
        ("won_discount", 25),
        ("won_video", 2),  # the deck's kept videos; the sold card gave a key
        ("won_key", 1),
        ("won_tries", 3),
        ("won_video", 2),
        ("win", 1),
    ]
    assert page["next"] is None
    assert all(set(i) == {"id", "kind", "amount", "at"} for i in page["items"])
    assert len({i["id"] for i in page["items"]}) == 7 and page["items"][0]["at"].endswith("Z")


async def test_a_gift_of_the_streak_is_an_item_of_its_own(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker)
    sold = {"videos_count": 1, "deck_sold": 1, "deck_kept": 0}
    plays = [
        _play(game_id, 1, tries_count=3, streak_gift="try", streak_amount=1),
        _play(game_id, 2, streak_gift="stars", streak_amount=10),  # its stars are a move
        _play(game_id, 3, **sold, streak_gift="key", streak_amount=1),
        _play(game_id, 4, discount_pct=25, streak_gift="coupon", streak_amount=20),
    ]
    await _add(sessionmaker, plays)
    items = (await _page(web))["items"]
    assert [(i["kind"], i["amount"], i.get("gift", False)) for i in items] == [
        ("won_discount", 25, False),
        ("won_discount", 20, True),
        ("won_key", 1, False),
        ("won_key", 1, True),
        ("won_tries", 3, False),
        ("won_tries", 1, True),
    ]
    assert len({i["id"] for i in items}) == 6


async def test_pages_cover_both_lists_once_and_only_the_callers(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).users.touch(PLAYER + 1, None, "Борис", "webapp")
        await session.commit()
    moves = [_move(n) for n in range(0, 80, 2)] + [_move(n, PLAYER + 1) for n in range(3)]
    await _add(
        sessionmaker, [*moves, *(_play(game_id, n, videos_count=1) for n in range(1, 80, 2))]
    )
    first = await _page(web)
    assert len(first["items"]) == 30 and isinstance(first["next"], str)
    items = await _all(web)
    assert len(items) == 80 and len({i["id"] for i in items}) == 80
    assert [i["at"] for i in items] == sorted((i["at"] for i in items), reverse=True)


@pytest.mark.usefixtures("no_streak")
async def test_a_real_play_and_a_sold_deck_are_in_the_history(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),), tries=1)
    assert (await play(web, game_id, tier_id, "hist-req-0001")).status == 200
    deck = await (await play(web, game_id, tier_id, "hist-req-0002", deck=True)).json()
    assert (await choose(web, deck["play_id"], [c["id"] for c in deck["cards"]])).status == 200
    kinds = [(i["kind"], i["amount"]) for i in (await _page(web))["items"]]
    assert kinds == [("won_key", 2), ("won_video", 2)]


@pytest.mark.parametrize(
    "before", ["abc", "12", "1.2", "1.2.3.4", "", "..", "1" * 19 + ".1.1", "-1.2.3"]
)
async def test_a_bad_cursor_is_a_notice(
    web: TestClient, sessionmaker: async_sessionmaker, before: str
) -> None:
    await open_game(sessionmaker)
    resp = await web.get(f"/api/wallet/history?before={before}", headers=auth())
    assert resp.status == 400 and (await resp.json())["error"] == "notice"


def _bought(minute: int, status: str = "delivered", kind: str = "game_tries") -> Invoice:
    at = START + timedelta(minutes=minute)
    return Invoice(
        user_id=PLAYER,
        kind=kind,
        item=5,
        method="stars",
        status=status,
        cents=250,
        stars=125,
        created_at=at,
        expires_at=at + timedelta(hours=1),
    )


async def test_bought_tries_are_in_the_history_and_on_its_pages(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Only the tries that were paid and given; a bought pack of stars has its own star move."""
    await open_game(sessionmaker)
    await _page(web)  # the player exists
    moves = [_move(minute) for minute in range(1, 41)]
    unpaid = [_bought(3, "pending"), _bought(4, "refunded"), _bought(6, kind="video")]
    taken_back = _bought(5)  # given, then Telegram returned its stars: the tries were taken back
    taken_back.stars_charge_id = "back"
    payment = StarsPayment(
        charge_id="back",
        payer_id=PLAYER,
        payload="inv",
        total_amount=125,
        currency="XTR",
        status="refunded",
    )
    await _add(sessionmaker, [*moves, _bought(2), _bought(50), *unpaid, taken_back, payment])
    items = await _all(web)
    assert items[0]["kind"] == "bought_tries" and items[0]["amount"] == 5
    assert len(items) == len({item["id"] for item in items}) == 42
    assert [item["kind"] for item in items].count("bought_tries") == 2
