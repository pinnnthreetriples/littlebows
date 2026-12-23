"""The owner's «ДЕНЬГИ» tab (/api/admin/economy): what the games took and gave in the last days,
counted from the ledger, the plays, the room's spins, the payouts and the won discounts."""

from datetime import datetime, timedelta

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.room import Payout, RoomSpin, StarMove
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.test_admin import _error, _send

OTHER = 7002
PATH = "/api/admin/economy"


def _play(game_id: int, n: int, at: datetime, user: int = PLAYER, **what: object) -> GamePlay:
    given = {"videos_count": 0, "tries_count": 0, "discount_pct": 0, "source": "bought"} | what
    return GamePlay(
        user_id=user, game_id=game_id, free=False, request_id=f"r{n}", created_at=at, **given
    )


async def _seed(maker: async_sessionmaker) -> None:
    """Two players. This week: 300 stars bought in two top-ups (one player's first, the other's
    third), 100 spent on five plays, 40 on the chests, 150 won with one key, 500 taken out.
    Ten days ago: one more top-up, one more play."""
    now = utc_now()
    week, old = now - timedelta(days=2), now - timedelta(days=10)
    async with maker() as session:
        uow = Uow(session)
        uow.add(User(id=PLAYER, first_name="Анна", game_stars=260, game_stars_out=150))
        uow.add(User(id=OTHER, first_name="Борис", game_stars=40))
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        moves = [
            (PLAYER, 200, "topup", week),
            (OTHER, 100, "topup", week),
            (OTHER, 50, "topup", old),
            (OTHER, 50, "topup", old),
            (PLAYER, -100, "spin", week),
            (OTHER, -20, "spin", old),
            (PLAYER, -40, "chests", week),
            (PLAYER, 150, "win", week),
            (PLAYER, -500, "withdraw", week),
        ]
        for user, amount, kind, at in moves:
            uow.add(StarMove(user_id=user, amount=amount, kind=kind, created_at=at))
        plays = [
            _play(game.id, 1, week, videos_count=1),
            _play(game.id, 2, week, tries_count=1),
            _play(game.id, 3, week, discount_pct=25),
            _play(game.id, 4, week),
            _play(game.id, 5, week),
            _play(game.id, 6, week, user=OTHER, source="free"),
            _play(game.id, 7, week, user=OTHER, source="bonus", videos_count=1),
            _play(game.id, 8, old, user=OTHER),
        ]
        for row in plays:
            uow.add(row)
        uow.add(RoomSpin(user_id=PLAYER, request_id="s1", prize_id=1, stars=150, created_at=week))
        uow.add(Payout(user_id=PLAYER, amount=500, request_id="p1", status="sent", sent_at=week))
        uow.add(Payout(user_id=OTHER, amount=700, request_id="p2", status="new"))
        used = PromoCode(code="USED", percent=25, uses=1, owner_id=PLAYER)
        kept = PromoCode(code="KEPT", percent=25, uses=0, owner_id=PLAYER)
        uow.add(used)
        uow.add(kept)
        await uow.flush()
        for promo in (used, kept):
            uow.add(
                WonDiscount(
                    user_id=PLAYER, promo_id=promo.id, game_id=game.id, percent=25, won_at=week
                )
            )
        await uow.commit()


async def test_the_week_is_counted_from_what_happened(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _seed(sessionmaker)
    body = await _send(web, "GET", PATH)
    assert body["days"] == 7
    assert body["money"] == {
        "bought": 300,
        "payers": 2,
        "new_payers": 1,
        "repeat_payers": 1,
        "spent": 100,
        "chests": 40,
        "won": 150,
        "paid": 0,
        "worth": 0,
        "return": None,  # these plays were made before their records
        "taken": 500,
        "cash_out": 500 / 300,
        "waiting": 700,
        "held": 300,
        "held_out": 150,
    }
    assert body["paid"] == {
        "plays": 5,
        "players": 1,
        "hit": 0.6,
        "video": 1,
        "tries": 1,
        "discount": 1,
        "empty": 2,
    }
    assert body["free"] == {
        "plays": 2,
        "players": 1,
        "hit": 0.5,
        "video": 1,
        "tries": 0,
        "discount": 0,
        "empty": 1,
    }
    assert body["room"] == {"spins": 1, "stars": 150, "average": 150.0}
    assert body["discounts"] == {"won": 2, "used": 1}


async def test_the_gifts_for_days_in_a_row_are_counted_apart(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _seed(sessionmaker)
    week, old = utc_now() - timedelta(days=2), utc_now() - timedelta(days=10)
    given = [("stars", 10, week), ("stars", 15, week), ("stars", 25, old)]
    given += [("try", 1, week), ("key", 1, week), ("coupon", 25, week)]
    async with sessionmaker() as session:
        uow = Uow(session)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        for n, (kind, amount, at) in enumerate(given, start=20):
            uow.add(_play(game.id, n, at, source="free", streak_gift=kind, streak_amount=amount))
        promo = PromoCode(code="GIFT", percent=25, uses=1, owner_id=PLAYER)
        uow.add(promo)
        await uow.flush()
        uow.add(WonDiscount(user_id=PLAYER, promo_id=promo.id, percent=25, won_at=week))
        await uow.commit()
    body = await _send(web, "GET", PATH)
    assert body["gifts"] == {"stars": 25, "tries": 1, "keys": 1, "coupons": 1, "used": 1}
    assert body["discounts"] == {"won": 2, "used": 1}  # the wheel's alone, as before


async def test_a_longer_period_takes_the_older_moves_in(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _seed(sessionmaker)
    month = (await _send(web, "GET", f"{PATH}?days=30"))["money"]
    assert (month["bought"], month["spent"], month["new_payers"]) == (400, 120, 2)
    day = await _send(web, "GET", f"{PATH}?days=1")
    assert day["money"]["bought"] == 0
    assert day["money"]["return"] is None  # nothing was spent: nothing to divide by
    assert day["paid"]["hit"] is None


async def test_only_the_three_periods_and_only_the_owner(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    for days in ("0", "2", "x", "-7"):
        assert await _error(web, "GET", f"{PATH}?days={days}")
    async with sessionmaker() as session:
        session.add(User(id=PLAYER, first_name="Анна"))
        await session.commit()
    resp = await web.get(PATH, headers=auth(PLAYER))
    assert resp.status == 403
