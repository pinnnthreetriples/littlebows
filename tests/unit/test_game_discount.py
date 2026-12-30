"""A coupon won in a game: given by the play in its own transaction, once; 24 hours, one purchase
of regular videos of any count, never added to another discount; the newbie's own discount stays
what it was."""

import asyncio
from datetime import UTC, timedelta

import pytest
from aiogram import Bot
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services import personal_discount
from shop_bot.services.checkout import open_invoice
from shop_bot.services.game_discount import HOURS, own, won
from shop_bot.services.games import play as play_module
from shop_bot.services.games.play import play
from shop_bot.services.lifetime import utc_now
from shop_bot.services.payables import price_of
from shop_bot.services.personal_discount import SCENARIO
from shop_bot.services.stars_paid import PAID_REPLY, stars_paid
from shop_bot.services.videos import quote
from tests.handlers.harness import RecordingSession
from tests.unit.stars_fakes import CONFIG, orders, payment, recording_bot, row
from tests.unit.test_games_play import NOW, USER, _counts, _rng, _setup, _tries


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


@pytest.fixture
async def bot():
    bot = Bot(CONFIG.bot_token.get_secret_value(), session=RecordingSession())
    yield bot
    await bot.session.close()


async def _wheel(uow: Uow, percent: int = 25, tries: int = 0) -> tuple[int, int]:
    """A wheel of 2 videos that practically never win and a coupon that always does."""
    game_id, tier_id = await _setup(uow, prizes=((2, 1),), tries=tries)
    prize = await uow.games.add_prize(tier_id, 0, 1_000_000, discount_pct=percent)
    prize.coupon = True
    await uow.commit()
    return game_id, tier_id


async def _win(uow: Uow, game_id: int, request: str, now=None) -> None:
    res = await play(uow, USER, game_id, request, now or utc_now(), _rng(), tz=UTC)
    assert res.discount > 0


async def _rows(uow: Uow) -> int:
    return int(await uow.session.scalar(select(func.count()).select_from(WonDiscount)) or 0)


async def test_the_play_gives_the_discount_and_nothing_else(uow: Uow) -> None:
    game_id, _ = await _wheel(uow)
    res = await play(uow, USER, game_id, "d1", NOW, _rng(), tz=UTC)
    assert (res.discount, res.videos, res.tries, res.order_id, res.price_cents) == (
        25,
        0,
        0,
        None,
        0,
    )
    assert await _counts(uow) == (0, 1) and await _tries(uow) == 0
    played = await uow.games.play_by_id(res.play_id)
    assert played is not None and (played.discount_pct, played.videos_count) == (25, 0)
    found = await uow.discounts.won_of_play(res.play_id)
    assert found is not None
    mark, code = found
    assert (mark.user_id, mark.percent, mark.game_id, mark.won_at) == (USER, 25, game_id, NOW)
    assert (code.percent, code.scopes, code.max_uses, code.per_user) == (25, ["video"], 1, 1)
    assert (code.owner_id, code.active, code.uses) == (USER, True, 0)
    assert code.expires_at == NOW + timedelta(hours=HOURS) and HOURS == 24


async def test_a_replayed_request_gives_it_once(uow: Uow) -> None:
    game_id, _ = await _wheel(uow)
    first = await play(uow, USER, game_id, "same", NOW, _rng(), tz=UTC)
    again = await play(uow, USER, game_id, "same", NOW, _rng(), tz=UTC)
    assert again.replayed and (again.discount, again.play_id) == (25, first.play_id)
    assert await _rows(uow) == 1
    codes = await uow.session.scalar(select(func.count()).select_from(PromoCode))
    assert codes == 1


async def test_it_lasts_24_hours_and_is_for_regular_videos_only(uow: Uow) -> None:
    game_id, _ = await _wheel(uow)
    await _win(uow, game_id, "d1", NOW)
    mine = await own(uow, USER, NOW + timedelta(hours=23, minutes=59))
    assert mine is not None and (mine.percent, mine.won) == (25, True)
    assert mine.ends_at == NOW + timedelta(hours=24)
    assert await own(uow, USER, NOW + timedelta(hours=24)) is None
    for kind in ("game_tries", "full_access", "premium"):
        assert await own(uow, USER, NOW, kind) is None


async def test_stronger_win_upgrades_and_equal_win_does_not_duplicate(uow: Uow) -> None:
    game_id, tier_id = await _wheel(uow, tries=2)
    await _win(uow, game_id, "d1", NOW)
    for prize in await uow.games.prizes(tier_id):
        if prize.discount_pct:
            prize.discount_pct = 50
    await uow.commit()
    await _win(uow, game_id, "d2", NOW + timedelta(hours=1))
    await _win(uow, game_id, "d3", NOW + timedelta(hours=2))
    # d1 (25%) was superseded by d2 (50%); d3 (50%) saw the active 50% and did not duplicate
    assert await _rows(uow) == 2
    usable = await uow.discounts.won_codes(USER, NOW + timedelta(hours=3))
    assert [p.percent for p in usable] == [50]
    mine = await own(uow, USER, NOW + timedelta(hours=3))
    assert mine is not None and (mine.percent, mine.ends_at) == (50, NOW + timedelta(hours=25))
    assert await own(uow, USER, NOW + timedelta(hours=25, minutes=30)) is None


async def test_the_newbies_discount_is_still_given_and_the_bigger_one_applies(uow: Uow) -> None:
    game_id, _ = await _wheel(uow)
    now = utc_now()
    await _win(uow, game_id, "d1", now)
    assert not await uow.discounts.owns_a_code(USER)  # a won code is not «his code»
    assert await personal_discount.grant(uow, USER, now, SCENARIO) is not None
    await uow.commit()
    mine = await own(uow, USER, now)
    assert mine is not None and (mine.percent, mine.won) == (50, False)
    price = await price_of(uow, USER, await quote(uow, 5))
    assert (price.stars, price.discount.percent) == (200, 50)  # 5 × 80 ⭐, never 75% off
    lone = await won(uow, USER, now)
    assert lone is not None and lone.percent == 25  # still there once the 50% is spent


@pytest.mark.parametrize(
    ("count", "stars", "cents"), [(1, 60, 75), (5, 300, 375), (25, 1500, 1875)]
)
async def test_any_count_of_videos_costs_a_quarter_less(
    uow: Uow, count: int, stars: int, cents: int
) -> None:
    game_id, _ = await _wheel(uow)
    await _win(uow, game_id, "d1")
    price = await price_of(uow, USER, await quote(uow, count))
    assert (price.stars, price.cents, price.discount.percent) == (stars, cents, 25)
    assert price.discount.personal  # nobody types it


async def test_a_bigger_typed_code_wins_and_the_discount_stays(uow: Uow) -> None:
    game_id, _ = await _wheel(uow)
    await _win(uow, game_id, "d1")
    uow.add(PromoCode(code="SALE", percent=40, scopes=["video"], active=True, uses=0))
    user = await uow.users.get(USER)
    assert user is not None
    user.promo_code = "SALE"
    await uow.commit()
    price = await price_of(uow, USER, await quote(uow, 2))
    assert (price.discount.percent, price.discount.code, price.stars) == (40, "SALE", 96)


async def _pay(maker: async_sessionmaker, bot: Bot, count: int) -> int:
    async with maker() as session:
        invoice = await open_invoice(Uow(session), CONFIG, USER, "video", count, "stars", bot)
    paid = await row(maker, invoice.id)
    async with maker() as session:
        reply = await stars_paid(
            Uow(session), recording_bot(), CONFIG, payment(f"inv-{paid.id}", "c1", paid.stars), USER
        )
    assert reply == PAID_REPLY
    return paid.stars


async def test_one_paid_purchase_uses_it_up_and_an_unpaid_invoice_does_not(
    sessionmaker: async_sessionmaker, uow: Uow, bot: Bot
) -> None:
    game_id, _ = await _wheel(uow)
    await _win(uow, game_id, "d1")
    async with sessionmaker() as session:
        unpaid = await open_invoice(Uow(session), CONFIG, USER, "video", 2, "stars", bot)
    assert (await row(sessionmaker, unpaid.id)).stars == 120
    async with sessionmaker() as session:
        assert await own(Uow(session), USER, utc_now()) is not None
    assert await _pay(sessionmaker, bot, 5) == 300  # 5 × 80 ⭐ less a quarter
    [order] = await orders(sessionmaker, USER)
    assert len(order.content.splitlines()) == 5
    async with sessionmaker() as session:
        later = Uow(session)
        assert await own(later, USER, utc_now()) is None
        assert (await price_of(later, USER, await quote(later, 5))).stars == 400
        assert await later.discounts.won_totals() == {game_id: (1, 1)}


async def test_the_game_counts_what_it_gave_and_what_was_used(uow: Uow) -> None:
    game_id, _ = await _wheel(uow, tries=2)
    assert await uow.discounts.won_totals() == {}
    await _win(uow, game_id, "d1", NOW)
    await _win(uow, game_id, "d2", NOW + timedelta(hours=1))  # active 25%: deduped
    assert await uow.discounts.won_totals() == {game_id: (1, 0)}
    await _win(uow, game_id, "d3", NOW + timedelta(hours=HOURS + 1))  # after expiry: new one
    assert await uow.discounts.won_totals() == {game_id: (2, 0)}


async def test_refund_release_deduplicates_against_stronger_active_won_coupon(uow: Uow) -> None:
    """Refunding a purchase that used a 20% won coupon while a 25% won coupon is active keeps
    only the 25% coupon usable."""
    game_id, tier_id = await _wheel(uow, percent=20, tries=2)
    await _win(uow, game_id, "c20", NOW)
    [promo20] = await uow.discounts.won_codes(USER, NOW)
    assert await uow.promos.consume(promo20.id, USER, 701, NOW + timedelta(minutes=5))
    for prize in await uow.games.prizes(tier_id):
        if prize.discount_pct:
            prize.discount_pct = 25
    await uow.commit()
    await _win(uow, game_id, "c25", NOW + timedelta(minutes=10))
    await uow.promos.release(701, NOW + timedelta(minutes=15))
    await uow.commit()
    usable = await uow.discounts.won_codes(USER, NOW + timedelta(minutes=20))
    assert [p.percent for p in usable] == [25]


async def test_refund_release_upgrades_and_deactivates_weaker_active_won_coupon(uow: Uow) -> None:
    """Refunding a purchase that used a 25% won coupon while a 20% won coupon is active restores
    the 25% coupon and deactivates the weaker 20% one."""
    game_id, tier_id = await _wheel(uow, percent=25, tries=2)
    await _win(uow, game_id, "c25", NOW)
    [promo25] = await uow.discounts.won_codes(USER, NOW)
    assert await uow.promos.consume(promo25.id, USER, 702, NOW + timedelta(minutes=5))
    for prize in await uow.games.prizes(tier_id):
        if prize.discount_pct:
            prize.discount_pct = 20
    await uow.commit()
    await _win(uow, game_id, "c20", NOW + timedelta(minutes=10))
    await uow.promos.release(702, NOW + timedelta(minutes=15))
    await uow.commit()
    usable = await uow.discounts.won_codes(USER, NOW + timedelta(minutes=20))
    assert [p.percent for p in usable] == [25]
