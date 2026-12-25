"""The prizes «Барабаны» start with obey the rules of their own editor."""

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import editor
from shop_bot.services.games.reels.economics import FREE
from shop_bot.services.seed_reels import PRIZES
from tests.reels_setup import no_prizes


async def test_a_new_shop_has_them_and_the_game_is_closed(uow: Uow) -> None:
    prizes = await uow.reels.prizes.all()
    assert [tuple(getattr(p, f) for f in editor.FIELDS) for p in prizes] == list(PRIZES)
    assert (sum(p.weight for p in prizes), sum(p.paid_weight for p in prizes)) == (100_000,) * 2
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
    assert look.plain == pytest.approx({BOUGHT: 0.4309, FREE: 0.1337}, abs=1e-4)
    assert look.geared == pytest.approx({BOUGHT: 0.5475, FREE: 0.2248}, abs=1e-4)
    assert look.bought.stars == pytest.approx(8.15)
    assert look.bought.tries == pytest.approx(0.12)
    assert look.bought.videos == pytest.approx(0.011)
    assert 1 - look.free.hit == pytest.approx(0.538)
