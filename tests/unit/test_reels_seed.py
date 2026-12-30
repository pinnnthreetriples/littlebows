"""The prizes «Барабаны» start with obey the rules of their own editor on a fresh database, and the
approved production «Средний» table obeys them under production room terms."""

import pytest

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import editor, terms
from shop_bot.services.games.reels.economics import FREE, average, returned
from shop_bot.services.seed_reels import FIELDS, PRIZES, PROD_PRIZES
from tests.reels_setup import no_prizes

# Production «Средний» room wheel (average 45.1 stars/key) and 20-star try price
PROD_SECTORS = [
    (30, 680),
    (40, 250),
    (75, 20),
    (100, 20),
    (200, 12),
    (300, 6),
    (500, 10),
    (1_000, 2),
]
PROD_PRICE = 20


async def test_a_new_shop_has_them_and_the_game_is_closed(uow: Uow) -> None:
    prizes = await uow.reels.prizes.all()
    assert [tuple(getattr(p, f) for f in editor.FIELDS) for p in prizes] == list(PRIZES)
    assert (sum(p.weight for p in prizes), sum(p.paid_weight for p in prizes)) == (100_000,) * 2
    assert await uow.settings.get("reels_enabled") == "0"
    await editor.set_switch(uow, True)  # fresh DB (price=25, key_stars=120.9) opens cleanly


async def test_the_editor_would_take_every_one(uow: Uow) -> None:
    """The coupon and discount, worth nothing, go in before the stars: until then the gears, which
    take a small prize for every empty spin, would have nothing but stars to give."""
    await no_prizes(uow)
    order = sorted(PRIZES, key=lambda row: ("empty", "coupon", "discount", row[0]).index(row[0]))
    for kind, amount, symbol, length, rows, weight, paid_weight in order:
        await editor.add_prize(uow, kind, amount, symbol, length, rows, weight, paid_weight)


async def test_what_a_try_gives_back(uow: Uow) -> None:
    look = await editor.outlook(uow, await uow.reels.prizes.all())
    assert look.plain == pytest.approx({BOUGHT: 0.4309, FREE: 0.1337}, abs=1e-4)
    assert look.geared == pytest.approx({BOUGHT: 0.4844, FREE: 0.1991}, abs=1e-4)
    assert look.bought.stars == pytest.approx(8.15)
    assert look.bought.tries == pytest.approx(0.12)
    assert look.bought.videos == pytest.approx(0.011)
    assert 1 - look.free.hit == pytest.approx(0.538)


async def test_production_medium_profile_obeys_all_limits(uow: Uow) -> None:
    """Approved Variant B production table at price=20, key_stars=45.1 stays under MAX_FREE (25%)
    and MAX_RTP (76.5%) with gears on, both with coupon open and with coupon closed."""
    await no_prizes(uow)
    prizes = [ReelPrize(**dict(zip(FIELDS, row, strict=True))) for row in PROD_PRIZES]
    uow.session.add_all(prizes)
    await uow.wallet.set_sectors(PROD_SECTORS)
    await uow.settings.set(terms.PRICE, str(PROD_PRICE))
    await uow.commit()

    assert (sum(p.weight for p in prizes), sum(p.paid_weight for p in prizes)) == (100_000,) * 2
    assert any(p.kind == "stars" and p.amount == 10 for p in prizes)
    assert not any(p.kind == "stars" and p.amount == 15 for p in prizes)
    await editor.set_switch(uow, True)

    key_stars = 45.1
    free_open = returned(average(prizes, FREE, gears=True), key_stars, PROD_PRICE)
    free_closed = returned(
        average(prizes, FREE, gears=True, coupon_closed=True), key_stars, PROD_PRICE
    )
    paid_open = returned(average(prizes, BOUGHT, gears=True), key_stars, PROD_PRICE)
    paid_closed = returned(
        average(prizes, BOUGHT, gears=True, coupon_closed=True), key_stars, PROD_PRICE
    )
    assert free_open == pytest.approx(0.2225, abs=1e-4) and free_open <= 0.25
    assert free_closed == pytest.approx(0.2356, abs=1e-4) and free_closed <= 0.25
    assert paid_open == pytest.approx(0.6887, abs=1e-4) and paid_open <= 0.765
    assert paid_closed == pytest.approx(0.7029, abs=1e-4) and paid_closed <= 0.765

    look = await editor.outlook(uow, await uow.reels.prizes.all())
    assert look.plain == pytest.approx({BOUGHT: 0.5760, FREE: 0.1505}, abs=1e-4)
    assert look.geared == pytest.approx({BOUGHT: 0.7029, FREE: 0.2356}, abs=1e-4)
