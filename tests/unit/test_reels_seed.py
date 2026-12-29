"""The prizes «Барабаны» start with obey the rules of their own editor under production room terms."""

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import editor, terms
from shop_bot.services.games.reels.economics import FREE
from shop_bot.services.seed_reels import PRIZES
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


@pytest.fixture(autouse=True)
async def _prod_terms(uow: Uow) -> None:
    await uow.wallet.set_sectors(PROD_SECTORS)
    await uow.settings.set(terms.PRICE, str(PROD_PRICE))
    await uow.commit()


async def test_a_new_shop_has_them_and_the_game_is_closed(uow: Uow) -> None:
    prizes = await uow.reels.prizes.all()
    assert [tuple(getattr(p, f) for f in editor.FIELDS) for p in prizes] == list(PRIZES)
    assert (sum(p.weight for p in prizes), sum(p.paid_weight for p in prizes)) == (100_000,) * 2
    assert any(p.kind == "stars" and p.amount == 10 for p in prizes)
    assert not any(p.kind == "stars" and p.amount == 15 for p in prizes)
    assert await uow.settings.get("reels_enabled") == "0"
    await editor.set_switch(uow, True)  # nothing is missing for the owner to open it


async def test_the_editor_would_take_every_one(uow: Uow) -> None:
    """The coupon, worth nothing, goes in before the stars: until then the gears, which take a small
    prize for every empty spin, would have nothing but stars and tries to give."""
    await no_prizes(uow)
    order = sorted(PRIZES, key=lambda row: ("empty", "coupon", row[0]).index(row[0]))
    for kind, amount, symbol, length, rows, weight, paid_weight in order:
        await editor.add_prize(uow, kind, amount, symbol, length, rows, weight, paid_weight)


async def test_what_a_try_gives_back(uow: Uow) -> None:
    look = await editor.outlook(uow, await uow.reels.prizes.all())
    assert look.plain == pytest.approx({BOUGHT: 0.5760, FREE: 0.1505}, abs=1e-4)
    assert look.geared == pytest.approx({BOUGHT: 0.6887, FREE: 0.2225}, abs=1e-4)
    assert look.bought.stars == pytest.approx(9.20)
    assert look.bought.tries == pytest.approx(0.084)
    assert look.bought.videos == pytest.approx(0.030)
    assert 1 - look.free.hit == pytest.approx(0.550)
