"""Regression tests for the Day-4 daily-streak coupon timer (`streak_gift.left` and `offer`)
across new coupons, deduped equal/stronger coupons, expiry, usage, deactivation, later coupons,
GET /api/plays/last, replayed POST /api/play request_id, and refund restoration."""

from datetime import UTC, datetime, timedelta

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services import game_discount
from shop_bot.services.game_discount_offer import offer_json
from shop_bot.services.games import streak
from shop_bot.services.games.play import play
from shop_bot.services.games.view import last_play_json, play_json
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth, open_game

pytestmark = pytest.mark.usefixtures("new_game_on")

BASE_NOW = datetime(2026, 12, 10, 12, 0, 0)


async def _setup_day4(
    maker: async_sessionmaker, *, at: datetime = BASE_NOW, game_id: int | None = None
) -> int:
    if game_id is None:
        game_id, _ = await open_game(maker, prizes=((0, 100), (1, 1)))
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(streak.ENABLED, "1")
        for n in (1, 2, 3):
            day = (at + timedelta(hours=3) - timedelta(days=n)).date().isoformat()
            uow.add(
                GamePlay(user_id=PLAYER, game_id=game_id, free=True, day=day, request_id=f"d-{n}")
            )
        await uow.commit()
    return game_id


async def _add_prior_coupon(
    maker: async_sessionmaker, game_id: int, percent: int, *, left: timedelta, at: datetime
) -> PromoCode:
    async with maker() as session:
        uow = Uow(session)
        prior = GamePlay(
            user_id=PLAYER, game_id=game_id, free=False, source="bonus", request_id=f"p-{percent}"
        )
        uow.add(prior)
        await uow.flush()
        won_at = at + left - timedelta(hours=game_discount.HOURS)
        entry = await game_discount.grant(uow, prior, percent, won_at, prize=False)
        assert entry.promo_id is not None
        promo = await uow.promos.get(entry.promo_id)
        assert promo is not None
        await uow.commit()
        return promo


async def test_new_day4_coupon_lasts_24h_and_drops_to_zero_on_expiry(
    sessionmaker: async_sessionmaker,
) -> None:
    game_id = await _setup_day4(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        res = await play(uow, PLAYER, game_id, "d4-new", BASE_NOW, tz=UTC)
        first = await play_json(uow, res, new_game=True, now=BASE_NOW)
        assert first["streak_gift"] == {"kind": "coupon", "amount": 25, "left": 86_400}
        later = await last_play_json(uow, PLAYER, BASE_NOW + timedelta(seconds=60), True)
        assert later is not None and later["streak_gift"]["left"] == 86_340
        expired = await play_json(uow, res, new_game=True, now=BASE_NOW + timedelta(hours=24))
        assert expired["streak_gift"]["left"] == 0


async def test_existing_equal_and_stronger_coupons_keep_real_remaining_time(
    sessionmaker: async_sessionmaker,
) -> None:
    game_id = await _setup_day4(sessionmaker)
    await _add_prior_coupon(sessionmaker, game_id, 50, left=timedelta(hours=2), at=BASE_NOW)
    async with sessionmaker() as session:
        uow = Uow(session)
        res = await play(uow, PLAYER, game_id, "d4-stronger", BASE_NOW, tz=UTC)
        first = await play_json(uow, res, new_game=True, now=BASE_NOW)
        assert first["streak_gift"] == {"kind": "coupon", "amount": 25, "left": 7_200}
        after = await play_json(uow, res, new_game=True, now=BASE_NOW + timedelta(hours=2))
        assert after["streak_gift"]["left"] == 0


async def test_5s_coupon_never_jumps_to_24h_after_expiry_or_when_later_coupon_arrives(
    sessionmaker: async_sessionmaker,
) -> None:
    game_id = await _setup_day4(sessionmaker)
    await _add_prior_coupon(sessionmaker, game_id, 25, left=timedelta(seconds=5), at=BASE_NOW)
    async with sessionmaker() as session:
        uow = Uow(session)
        res = await play(uow, PLAYER, game_id, "d4-5s", BASE_NOW, tz=UTC)
        first = await play_json(uow, res, new_game=True, now=BASE_NOW)
        assert first["streak_gift"] == {"kind": "coupon", "amount": 25, "left": 5}
        for sec, want in ((4, 1), (5, 0), (6, 0), (60, 0)):
            t = BASE_NOW + timedelta(seconds=sec)
            last = await last_play_json(uow, PLAYER, t, True)
            offer = await offer_json(uow, PLAYER, t, "")
            assert last is not None and last["streak_gift"]["left"] == want
            assert (offer["left"] if offer else 0) == want
        # A brand-new coupon won later (after BASE_NOW) must NEVER be attached to the old Day-4 play
        extra = GamePlay(
            user_id=PLAYER, game_id=game_id, free=False, source="bonus", request_id="later-c25"
        )
        uow.add(extra)
        await uow.flush()
        await game_discount.grant(uow, extra, 25, BASE_NOW + timedelta(seconds=10), prize=False)
        await uow.commit()
        check_t = BASE_NOW + timedelta(seconds=15)
        old_last = await play_json(uow, res, new_game=True, now=check_t)
        assert old_last["streak_gift"]["left"] == 0


async def test_used_deactivated_and_refund_restored_day4_coupon(
    sessionmaker: async_sessionmaker,
) -> None:
    game_id = await _setup_day4(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await play(uow, PLAYER, game_id, "d4-use", BASE_NOW, tz=UTC)
        [promo] = await uow.discounts.won_codes(PLAYER, BASE_NOW)
        assert await uow.promos.consume(promo.id, PLAYER, 801, BASE_NOW + timedelta(minutes=1))
        await uow.commit()
        used = await last_play_json(uow, PLAYER, BASE_NOW + timedelta(minutes=2), True)
        assert used is not None and used["streak_gift"]["left"] == 0
        # Refund releases the Day-4 coupon -> timer returns truthfully
        await uow.promos.release(801, BASE_NOW + timedelta(minutes=3))
        await uow.commit()
        restored = await last_play_json(uow, PLAYER, BASE_NOW + timedelta(minutes=3), True)
        assert restored is not None and restored["streak_gift"]["left"] == 86_400 - 180
        # Deactivating the coupon drops left back to 0 immediately
        await uow.promos.deactivate(promo, BASE_NOW + timedelta(minutes=4))
        await uow.commit()
        dead = await last_play_json(uow, PLAYER, BASE_NOW + timedelta(minutes=4), True)
        assert dead is not None and dead["streak_gift"]["left"] == 0


async def test_http_last_play_and_replayed_request_id_never_extend_or_leak_offer(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    now = utc_now()
    game_id = await _setup_day4(sessionmaker, at=now)
    await _add_prior_coupon(sessionmaker, game_id, 25, left=timedelta(seconds=3), at=now)
    body = {"game_id": game_id, "tier_id": None, "request_id": "d4-http-replay"}
    first = await (await web.post("/api/play", headers=auth(), json=body)).json()
    assert first["streak_gift"]["kind"] == "coupon" and 0 < first["streak_gift"]["left"] <= 3
    assert first["offer"] is not None and first["offer"]["left"] <= 3
    # Expire the original coupon and add an unrelated later coupon
    async with sessionmaker() as session:
        uow = Uow(session)
        for _entry, promo in await uow.discounts.won_with_codes(PLAYER, now - timedelta(hours=1)):
            await uow.promos.deactivate(promo, now)
        later = PromoCode(
            code="LATER25",
            percent=25,
            scopes=["video"],
            owner_id=PLAYER,
            max_uses=1,
            per_user=1,
            active=True,
            expires_at=now + timedelta(hours=24),
        )
        uow.add(later)
        await uow.flush()
        uow.add(
            WonDiscount(
                user_id=PLAYER,
                promo_id=later.id,
                percent=25,
                won_at=now + timedelta(seconds=10),
            )
        )
        await uow.commit()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    replay = await (await web.post("/api/play", headers=auth(), json=body)).json()
    for answer in (last, replay):
        assert answer["streak_gift"]["left"] == 0
        assert answer["offer"] is None
