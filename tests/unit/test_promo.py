"""Promo codes: the refusal reasons, the discount in Stars and dollars, and expiry in Moscow time."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.services import promo
from shop_bot.services.errors import Notice
from shop_bot.services.payables import Payable, price_of, take_off
from shop_bot.services.promo import SCOPES
from shop_bot.webchat.driver import scoped
from tests.unit.promo_fakes import NOW, add_user, make_code, paid_invoice

MSK = ZoneInfo("Europe/Moscow")


@pytest.mark.parametrize(
    ("changes", "user_id", "scope", "reason"),
    [
        ({}, 1, "video", None),
        ({"code": "OTHER"}, 1, "video", None),
        ({"active": False}, 1, "video", promo.OFF),
        ({"expires_at": NOW - timedelta(seconds=1)}, 1, "video", promo.EXPIRED),
        ({"expires_at": NOW}, 1, "video", promo.EXPIRED),
        ({"expires_at": NOW + timedelta(seconds=1)}, 1, "video", None),
        ({"max_uses": 2, "uses": 2}, 1, "video", promo.USED_UP),
        ({"max_uses": 2, "uses": 1}, 1, "video", None),
        ({}, 1, "full_access", promo.WRONG_SECTION),
        ({"scopes": list(SCOPES)}, 1, "game_tries", None),
        ({"owner_id": 2}, 1, "video", promo.NOT_FOUND),  # somebody else's personal code
        ({"owner_id": 1}, 1, "video", None),
        ({"active": False, "uses": 5, "max_uses": 5}, 1, "video", promo.OFF),
    ],
)
async def test_the_reason_a_code_is_refused(
    uow: Uow, changes: dict[str, object], user_id: int, scope: str, reason: str | None
) -> None:
    code = make_code(**changes)
    uow.add(code)
    await uow.flush()
    assert await promo.refusal(uow, code, user_id, scope, NOW) == reason


async def test_a_missing_code_is_not_found(uow: Uow) -> None:
    assert await promo.refusal(uow, None, 1, "video", NOW) == promo.NOT_FOUND


async def test_a_person_who_used_a_one_time_per_person_code_is_refused(uow: Uow) -> None:
    code = make_code(per_user=1)
    uow.add(code)
    invoice = await paid_invoice(uow, 1)
    await uow.flush()
    assert await promo.refusal(uow, code, 1, "video", NOW) is None
    assert await promo.consume(uow, invoice, NOW)
    assert await promo.refusal(uow, code, 1, "video", NOW) == promo.ALREADY_USED
    assert await promo.refusal(uow, code, 2, "video", NOW) is None


async def test_a_code_is_found_whatever_its_case(uow: Uow) -> None:
    uow.add(make_code(code="SPRING25"))
    await uow.flush()
    found = await uow.promos.by_code("  spring25 ")
    assert found is not None and found.code == "SPRING25"
    assert promo.normalize(" spring25 ") == "SPRING25"


@pytest.mark.parametrize(
    ("amount", "percent", "left"),
    [
        (80, 10, 72),
        (80, 25, 60),
        (80, 50, 40),
        (100, 100, 0),
        (1, 50, 1),  # at least one Star unless the code is 100%
        (1, 99, 1),
        (3, 50, 2),  # the discount is rounded down, so the price is never below the exact one
        (99, 10, 90),
    ],
)
def test_the_price_after_a_discount_is_a_whole_number(amount: int, percent: int, left: int) -> None:
    assert take_off(amount, percent) == left
    assert (left >= 1) == (percent < 100)


async def _apply_to(uow: Uow, user_id: int, **changes: object) -> None:
    uow.add(make_code(**changes))
    await add_user(uow, user_id)
    user = await uow.users.get(user_id)
    assert user is not None
    user.promo_code = "SALE"
    await uow.flush()


async def test_a_percent_is_taken_off_both_the_stars_and_the_dollar_price(uow: Uow) -> None:
    await _apply_to(uow, 7, percent=50)
    price = await price_of(uow, 7, Payable("video", 3, "t", "d", cents=300, stars=241))
    assert (price.cents, price.stars) == (150, 121)  # 241 - 120: Stars stay whole
    assert (price.discount.percent, price.discount.code, price.free) == (50, "SALE", False)
    other = await price_of(uow, 7, Payable("full_access", 1, "t", "d", cents=300, stars=241))
    assert (other.cents, other.stars, other.discount.code) == (300, 241, None)  # not this section


async def test_a_hundred_percent_code_makes_the_price_zero_and_free(uow: Uow) -> None:
    await _apply_to(uow, 7, percent=100)
    price = await price_of(uow, 7, Payable("video", 1, "t", "d", cents=100, stars=80))
    assert (price.cents, price.stars, price.free) == (0, 0, True)


def test_a_date_ends_at_the_end_of_that_day_in_moscow() -> None:
    ends = promo.parse_date("31.12.2026", MSK, NOW)
    assert ends == datetime(2026, 12, 31, 20, 59, 59)  # 23:59:59 MSK is UTC+3
    assert promo.localize(ends, MSK).strftime("%d.%m.%Y %H:%M") == "31.12.2026 23:59"
    inside = datetime(2026, 12, 31, 20, 0)  # 23:00 MSK on the last day
    after = datetime(2026, 12, 31, 21, 0, 1)  # 00:00:01 MSK the next day
    code = make_code(expires_at=ends)
    assert promo.status(code, inside) == "on"
    assert promo.status(code, after) == "expired"


def test_a_date_in_the_past_or_in_the_wrong_shape_is_refused() -> None:
    with pytest.raises(Notice, match="прошла"):
        promo.parse_date("01.01.2020", MSK, NOW)
    for raw in ("2026-12-31", "завтра", "31.13.2026", ""):
        with pytest.raises(Notice, match="дату"):
            promo.parse_date(raw, MSK, NOW)
    assert promo.parse_date("07.11.2026", MSK, NOW) > NOW  # today in Moscow still counts


def test_the_status_of_a_code() -> None:
    assert promo.status(make_code(), NOW) == "on"
    assert promo.status(make_code(active=False, max_uses=1, uses=1), NOW) == "off"
    assert promo.status(make_code(max_uses=1, uses=1), NOW) == "used_up"
    assert promo.status(make_code(expires_at=NOW - timedelta(days=1)), NOW) == "expired"


@pytest.mark.parametrize("raw", ["ab", "a" * 33, "два слова", "x!y", ""])
def test_a_code_must_be_three_to_thirty_two_letters_digits_dashes(raw: str) -> None:
    assert not promo.valid_code(promo.normalize(raw))


def test_a_code_may_be_typed_in_any_case_with_dashes() -> None:
    assert promo.valid_code(promo.normalize("Spring-25_Sale"))
    assert promo.valid_code(promo.normalize("скидка10"))


async def test_a_generated_code_is_valid_and_new(uow: Uow) -> None:
    generated = await promo.generate(uow)
    assert promo.valid_code(generated) and len(generated) == promo.GENERATED_LENGTH
    assert await uow.promos.by_code(generated) is None


async def test_a_known_code_buys_no_more_tries(uow: Uow) -> None:
    await add_user(uow, 5)
    uow.add(make_code())
    await uow.commit()
    for _ in range(promo.MAX_WRONG - 1):
        with pytest.raises(Notice, match="нет"):
            await promo.apply(uow, 5, "NOPE", "video", NOW)
    await promo.apply(uow, 5, "SALE", "video", NOW)
    with pytest.raises(Notice, match="нет"):
        await promo.apply(uow, 5, "NOPE", "video", NOW)
    with pytest.raises(Notice, match="Слишком много"):
        await promo.apply(uow, 5, "SALE", "video", NOW)


async def test_guests_of_one_network_share_their_tries(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(promo, "MAX_WRONG_NETWORK", 3)

    async def wrong(user_id: int, network: str | None, why: str) -> None:
        with scoped(user_id, network), pytest.raises(Notice, match=why):
            await promo.apply(uow, user_id, "NOPE", "video", NOW)

    for guest in range(3):  # a new guest for every try
        await wrong(100 + guest, "10.0.0.0/24", "нет")
    await wrong(200, "10.0.0.0/24", "Слишком много")
    await wrong(200, "10.0.1.0/24", "нет")  # another network
    await wrong(201, None, "нет")  # and who came from Telegram are not held back


async def test_wrong_codes_in_a_row_lock_the_input(uow: Uow) -> None:
    await add_user(uow, 5)
    for _ in range(promo.MAX_WRONG):
        with pytest.raises(Notice, match="нет"):
            await promo.apply(uow, 5, "NOPE", "video", NOW)
    with pytest.raises(Notice, match="Слишком много неверных попыток. Попробуй через 10 мин."):
        await promo.apply(uow, 5, "NOPE", "video", NOW)
