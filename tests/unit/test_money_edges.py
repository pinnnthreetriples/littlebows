from datetime import datetime

import pytest
import respx

from shop_bot.db.models.shop import PromoCode, TopUp, User
from shop_bot.handlers.admin.settings import BY_KEY, parse_option
from shop_bot.payments.credit import credit
from shop_bot.payments.cryptobot.client import CryptoBot
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.money import money
from shop_bot.services.pricing import Promo, discount_for, make_quote, parse_money
from shop_bot.services.promo import check_code
from shop_bot.services.shop import PriceChanged, buy
from shop_bot.services.topup import poll_topup
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot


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
        TopUp(user_id=77, method="cryptobot", external_id="cb:1", amount_cents=6000)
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
    ("status", "result", "balance"),
    [
        ("paid", "paid", 6000),  # the invoice is priced in USD: paid means paid in full
        ("expired", "expired", 0),
        ("active", None, 0),
    ],
)
@respx.mock
async def test_poll_credits_the_invoice_only_when_the_provider_says_paid(
    uow: Uow, status: str, result: str | None, balance: int
) -> None:
    topup = await _topup(uow)
    FakeCryptoBot().statuses["1"] = status
    done = await poll_topup(uow, CryptoBot(CB_API, CB_TOKEN), topup)
    assert (done.result if done else None) == result
    assert await _balance(uow, 77) == balance
    again = await poll_topup(uow, CryptoBot(CB_API, CB_TOKEN), topup)
    assert await _balance(uow, 77) == balance  # polling again never adds more
    assert (again.result if again else None) == {"paid": "duplicate"}.get(status, result)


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
