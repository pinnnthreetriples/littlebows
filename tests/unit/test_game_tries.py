"""Bought game tries: the price, the packs, a promo code on them, and the delivery that adds them
exactly once."""

from datetime import datetime, timedelta

import pytest

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import open_free
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import deliver
from shop_bot.services.games.tries import KEY, PACKS, quote, terms, terms_for
from shop_bot.services.payables import own_price, price_of
from shop_bot.services.price_text import price_head
from shop_bot.services.purchases import KINDS
from tests.unit.promo_fakes import add_user, make_code

USER = 71


async def _invoice(uow: Uow, count: int, status: str = "paid") -> Invoice:
    await add_user(uow, USER)
    invoice = Invoice(
        user_id=USER,
        kind=KEY,
        item=count,
        method="stars",
        status=status,
        cents=count * 50,
        stars=count * 25,
        expires_at=datetime.now() + timedelta(hours=1),
    )
    await uow.invoices.add(invoice)
    await uow.commit()
    return invoice


async def _tries(uow: Uow) -> int:
    user = await uow.users.get(USER)
    assert user is not None
    await uow.refresh(user)
    return user.game_tries


def test_tries_are_a_payable_kind_with_the_promo_scope() -> None:
    assert KINDS[KEY].key == "game_tries" and KINDS[KEY].back == "tries"
    assert tuple(PACKS) == (1, 5, 10, 25, 50, 100)


def test_the_bigger_the_pack_the_cheaper_its_try() -> None:
    offs = list(PACKS.values())
    assert offs == sorted(set(offs)) and offs[0] == 0


async def test_a_pack_costs_the_try_price_times_the_count_less_its_percent(uow: Uow) -> None:
    stars = {1: 25, 5: 122, 10: 238, 25: 588, 50: 1150, 100: 2250}
    cents = {1: 50, 5: 243, 10: 475, 25: 1175, 50: 2300, 100: 4500}
    for count in PACKS:
        payable = await quote(uow, count)
        assert (payable.kind, payable.item) == ("game_tries", count)
        price = own_price(payable)
        assert (price.cents, price.stars) == (cents[count], stars[count])
    await uow.settings.set("game_try_price_cents", "30")
    await uow.settings.set("game_try_price_stars", "12")
    again = own_price(await quote(uow, 5))
    assert (again.cents, again.stars) == (146, 59)
    listed = await terms(uow)
    ten = {"count": 10, "cents": 285, "stars": 114, "was_stars": 120, "wallet_stars": 114}
    assert listed["packs"][2] == ten
    assert (listed["price_cents"], listed["price_stars"]) == (30, 12)


@pytest.mark.parametrize("count", [0, 2, 3, 11, -1])
async def test_only_the_packs_can_be_quoted(uow: Uow, count: int) -> None:
    with pytest.raises(Notice, match="Выбери пакет"):
        await quote(uow, count)


@pytest.mark.parametrize("count", PACKS)
async def test_a_paid_pack_adds_its_tries_exactly_once(uow: Uow, count: int) -> None:
    invoice = await _invoice(uow, count)
    first = await deliver(uow, invoice.id)
    again = await deliver(uow, invoice.id)  # the poller, the stars job, a double tap
    assert first is not None and again is None
    assert await _tries(uow) == count


async def test_the_packs_add_up(uow: Uow) -> None:
    for count in PACKS:
        await deliver(uow, (await _invoice(uow, count)).id)
    assert await _tries(uow) == sum(PACKS)


async def test_an_unpaid_invoice_adds_nothing(uow: Uow) -> None:
    invoice = await _invoice(uow, 5, status="pending")
    assert await deliver(uow, invoice.id) is None
    assert await _tries(uow) == 0


async def _with_code(uow: Uow, percent: int) -> str:
    await add_user(uow, USER)
    code = f"TRY{percent}"
    uow.add(make_code(code=code, percent=percent, scopes=["game_tries"]))
    user = await uow.users.get(USER)
    assert user is not None
    user.promo_code = code
    await uow.commit()
    return code


@pytest.mark.parametrize(
    ("percent", "count", "stars", "used"),
    [
        (7, 5, 117, True),  # of the full 125, not of the pack's 122
        (50, 1, 23, True),  # no code takes off more than the biggest pack does: 10 %
        (50, 5, 113, True),
        (50, 100, 2250, False),
        (99, 50, 1125, True),
        (
            9,
            100,
            2250,
            False,
        ),  # the pack's own 10 % is better: the code stays for another purchase
        (10, 100, 2250, False),
        (100, 10, 0, True),
        (100, 25, 588, False),  # a code for a small gift gives no chest of tries
    ],
)
async def test_a_code_and_the_packs_own_percent_do_not_add_up(
    uow: Uow, percent: int, count: int, stars: int, used: bool
) -> None:
    code = await _with_code(uow, percent)
    payable = await quote(uow, count)
    price = await price_of(uow, USER, payable)
    assert (price.stars, price.discount.code) == (stars, code if used else None)
    pack = next(p for p in (await terms_for(uow, USER, 50, 25))["packs"] if p["count"] == count)
    assert pack["stars"] == price.stars and pack["wallet_stars"] == own_price(payable).stars


async def test_the_payment_screen_names_the_percent_that_is_really_taken_off(uow: Uow) -> None:
    """A code of 50 % on ten tries: 10 % of 250 stars, and the screen says 10 %, not 50 %."""
    await _with_code(uow, 50)
    payable = await quote(uow, 10)
    text, _ = price_head(payable, await price_of(uow, USER, payable))
    assert "250 225" in text and "TRY50: −10%" in text


async def test_a_code_for_videos_only_does_not_touch_tries(uow: Uow) -> None:
    await add_user(uow, USER)
    uow.add(make_code(code="VID", percent=50, scopes=["video"]))
    user = await uow.users.get(USER)
    assert user is not None
    user.promo_code = "VID"
    await uow.commit()
    price = await price_of(uow, USER, await quote(uow, 5))
    assert (price.cents, price.stars, price.discount.code) == (243, 122, None)


async def test_a_free_code_gives_the_tries_without_a_payment(uow: Uow) -> None:
    await add_user(uow, USER)
    uow.add(make_code(code="FREE", percent=100, scopes=["game_tries"], max_uses=5))
    user = await uow.users.get(USER)
    assert user is not None
    user.promo_code = "FREE"
    await uow.commit()
    invoice = await open_free(uow, USER, KEY, 10)
    assert (invoice.status, invoice.cents, invoice.stars) == ("paid", 0, 0)
    assert await deliver(uow, invoice.id) is not None
    assert await deliver(uow, invoice.id) is None
    assert await _tries(uow) == 10
