from datetime import datetime

import pytest
import respx

from shop_bot.db.models.shop import PromoCode, TopUp, User
from shop_bot.handlers.admin.settings import BY_KEY, parse_option
from shop_bot.payments.credit import credit
from shop_bot.payments.orbchain.client import OrbChain
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.money import money
from shop_bot.services.pricing import Promo, discount_for, make_quote, parse_money
from shop_bot.services.promo import check_code
from shop_bot.services.shop import PriceChanged, buy
from shop_bot.services.topup import poll_topup

API = "https://orb.test"


def test_discount_is_never_negative() -> None:
    assert discount_for(1000, Promo("N", "percent", -10)) == 0
    assert discount_for(1000, Promo("F", "fixed", -5)) == 0
    assert make_quote(1000, Promo("F", "fixed", -5)).total == 1000


def test_comma_with_three_digits_is_ambiguous() -> None:
    assert parse_money("12,5") == 1250 and parse_money("12,50") == 1250
    for raw in ("1,000", "12,345", "$1,000"):
        with pytest.raises(ValueError):
            parse_money(raw)


async def test_promo_works_through_its_last_day(uow: Uow) -> None:
    uow.add(PromoCode(code="OCT", kind="percent", value=10, expires_at=datetime(2026, 10, 25)))
    await uow.flush()
    assert (await check_code(uow, "OCT", 77, datetime(2026, 10, 25, 23, 59))).code == "OCT"
    with pytest.raises(Notice, match="истёк"):
        await check_code(uow, "OCT", 77, datetime(2026, 10, 26, 0, 0))


async def _topup(uow: Uow) -> TopUp:
    uow.add(User(id=5))
    await uow.flush()
    uow.add(User(id=77, referrer_id=5))
    await uow.flush()
    return await uow.topups.add(
        TopUp(user_id=77, method="crypto", external_id="orb:t1", amount_cents=6000)
    )


async def _balance(uow: Uow, user_id: int) -> int:
    user = await uow.users.get(user_id)
    assert user is not None
    await uow.refresh(user)
    return user.balance_cents


async def test_partial_payment_credits_what_arrived(uow: Uow) -> None:
    topup = await _topup(uow)
    done = await credit(uow, topup, credited_usd=58.8)
    assert done.result == "paid"
    assert (await credit(uow, topup, credited_usd=58.8)).result == "duplicate"
    assert await _balance(uow, 77) == 5880
    assert await _balance(uow, 5) == 0  # the referrer earns on purchases only


async def test_overpayment_is_capped_at_the_invoice(uow: Uow) -> None:
    topup = await _topup(uow)
    assert (await credit(uow, topup, credited_usd=70.0)).result == "paid"
    assert await _balance(uow, 77) == 6000


@pytest.mark.parametrize(
    ("data", "result", "balance"),
    [
        ({"status": "paid", "amount_usd": "58.80"}, "paid", 5880),
        ({"status": "paid", "amount_usd": "30"}, "underpaid", 0),
        ({"status": "paid"}, "paid", 6000),
    ],
)
@respx.mock
async def test_poll_uses_flat_amount_without_transactions(
    uow: Uow, data: dict, result: str, balance: int
) -> None:
    topup = await _topup(uow)
    respx.get(f"{API}/v1/payment/t1").respond(json={"data": data})
    done = await poll_topup(uow, OrbChain(API, "key"), topup)
    assert done is not None and done.result == result
    assert await _balance(uow, 77) == balance


async def test_buy_refuses_a_total_the_buyer_did_not_see(uow: Uow) -> None:
    uow.add(User(id=77, balance_cents=5000))
    await uow.flush()
    product = await uow.catalog.product(2)
    assert product is not None
    with pytest.raises(PriceChanged):
        await buy(uow, 77, 2, datetime(2026, 10, 25), expected_total=product.price_cents - 1)
    assert await _balance(uow, 77) == 5000


@pytest.mark.parametrize("raw", ["nan", "inf", "-100", "0"])
def test_rouble_rate_setting_rejects_nonsense(raw: str) -> None:
    with pytest.raises(Notice):
        parse_option(BY_KEY["usd_rate_manual"], raw)


@pytest.mark.parametrize(("raw", "saved"), [("92,5", "92.5"), ("-", ""), ("", "")])
def test_rouble_rate_setting_accepts_a_rate_or_nothing(raw: str, saved: str) -> None:
    assert parse_option(BY_KEY["usd_rate_manual"], raw) == saved


@pytest.mark.parametrize("stored", ["nan", "inf", "-5", "0", "abc"])
async def test_bad_stored_rouble_rate_falls_back_to_cbr(uow: Uow, stored: str) -> None:
    await uow.settings.set("usd_rate_manual", stored)
    fmt = await money(uow)
    assert fmt(1250) == "$12.50 (≈ 1 250 ₽)"  # the CBR rate is 100 in tests
