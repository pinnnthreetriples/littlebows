"""The personal discount: given once for good, 50% off regular videos only, for 24 hours, applied
without a code, the bigger of it and a typed code, used up by a paid invoice only."""

from datetime import timedelta

import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services import personal_discount
from shop_bot.services.checkout import open_invoice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.payables import price_of
from shop_bot.services.personal_discount import SCENARIO, active, grant
from shop_bot.services.purchases import quote_for
from shop_bot.services.videos import quote
from tests.handlers.cryptobot_fake import FakeCryptoBot
from tests.handlers.harness import RecordingSession
from tests.unit.promo_fakes import make_code
from tests.unit.stars_fakes import CONFIG as STARS_CONFIG
from tests.unit.stars_fakes import archive, orders, payment, recording_bot, row
from tests.unit.test_premium_crypto import CONFIG

BUYER = 501


@pytest.fixture
async def bot():
    bot = Bot(STARS_CONFIG.bot_token.get_secret_value(), session=RecordingSession())
    yield bot
    await bot.session.close()


async def _user(uow: Uow, user_id: int = BUYER) -> None:
    uow.add(User(id=user_id, first_name="Аня"))
    await uow.commit()


async def _granted(uow: Uow, user_id: int = BUYER, hours_ago: float = 0) -> None:
    await _user(uow, user_id)
    assert await grant(uow, user_id, utc_now() - timedelta(hours=hours_ago), SCENARIO)
    await uow.commit()


async def _odd_prices(uow: Uow) -> None:
    """15 ⭐ and $0.33 a video: halves that do not come out even."""
    await uow.settings.set("video_price_stars", "15")
    await uow.settings.set("video_price_cents", "33")
    await uow.commit()


async def test_it_is_given_once_for_good_with_its_reason_and_24_hours(uow: Uow) -> None:
    await _user(uow)
    now = utc_now()
    given = await grant(uow, BUYER, now, SCENARIO)
    await uow.commit()
    assert given is not None and (given.reason, given.granted_at) == (SCENARIO, now)
    mine = await active(uow, BUYER, now)
    assert mine is not None and (mine.percent, mine.ends_at) == (50, now + timedelta(hours=24))
    assert await grant(uow, BUYER, now + timedelta(days=3), "notice") is None
    again = await uow.discounts.of(BUYER)
    assert again is not None and again.reason == SCENARIO and again.granted_at == now


async def test_whoever_got_a_notification_code_gets_no_second_discount(uow: Uow) -> None:
    await _user(uow)
    uow.add(make_code(code="NEW123", percent=50, owner_id=BUYER, max_uses=1, per_user=1))
    await uow.commit()
    assert await grant(uow, BUYER, utc_now(), SCENARIO) is None
    assert await uow.discounts.of(BUYER) is None


async def test_a_parallel_grant_that_lost_leaves_nothing_behind(uow: Uow) -> None:
    await _granted(uow)
    promos_before = await uow.discounts.owns_a_code(BUYER)
    assert await uow.discounts.add(BUYER, 1, SCENARIO, utc_now()) is None
    assert promos_before


@pytest.mark.parametrize("count", [1, 3, 7, 50])
async def test_half_price_for_any_count_of_regular_videos(
    sessionmaker: async_sessionmaker, uow: Uow, count: int
) -> None:
    await archive(sessionmaker)
    await _odd_prices(uow)
    await _granted(uow)
    price = await price_of(uow, BUYER, await quote_for(uow, BUYER, "video", 1))
    assert (price.stars, price.cents, price.discount.percent) == (8, 17, 50)  # 15-7, 33-16
    payable = await quote(uow, count)
    price = await price_of(uow, BUYER, payable)
    assert price.discount.personal
    assert price.stars == payable.stars - payable.stars * 50 // 100
    assert price.cents == payable.cents - payable.cents * 50 // 100


@pytest.mark.parametrize("kind", ["game_tries", "full_access", "premium"])
async def test_nothing_off_tries_full_access_or_premium(uow: Uow, kind: str) -> None:
    await _granted(uow)
    assert await active(uow, BUYER, utc_now(), kind) is None
    assert await active(uow, BUYER, utc_now()) is not None


async def test_after_24_hours_it_is_gone(sessionmaker: async_sessionmaker, uow: Uow) -> None:
    await archive(sessionmaker)
    await _granted(uow, hours_ago=24.01)
    assert await active(uow, BUYER, utc_now()) is None
    price = await price_of(uow, BUYER, await quote_for(uow, BUYER, "video", 2))
    assert (price.stars, price.discount.percent) == (160, 0)


@pytest.mark.parametrize(("typed", "wins"), [(30, "personal"), (50, "personal"), (70, "typed")])
async def test_a_typed_code_and_the_discount_do_not_add_up(
    sessionmaker: async_sessionmaker, uow: Uow, typed: int, wins: str
) -> None:
    await archive(sessionmaker)
    await _granted(uow)
    uow.add(make_code(code="SALE", percent=typed))
    user = await uow.users.get(BUYER)
    assert user is not None
    user.promo_code = "SALE"
    await uow.commit()
    price = await price_of(uow, BUYER, await quote_for(uow, BUYER, "video", 2))
    assert price.discount.percent == max(typed, 50)
    assert price.discount.personal == (wins == "personal")
    assert price.stars == 160 - 160 * max(typed, 50) // 100


async def _open(maker: async_sessionmaker, method: str, bot: Bot, count: int = 3) -> int:
    async with maker() as session:
        found = await open_invoice(Uow(session), CONFIG, BUYER, "video", count, method, bot)
        return found.id


async def _still_active(maker: async_sessionmaker) -> bool:
    async with maker() as session:
        return await active(Uow(session), BUYER, utc_now()) is not None


@respx.mock
@pytest.mark.parametrize("method", ["stars", "cryptobot"])
async def test_the_invoice_asks_half_and_an_unpaid_one_burns_nothing(
    sessionmaker: async_sessionmaker, uow: Uow, bot: Bot, method: str
) -> None:
    FakeCryptoBot()
    await archive(sessionmaker)
    await _odd_prices(uow)
    await _granted(uow)
    first = await row(sessionmaker, await _open(sessionmaker, method, bot))
    assert (first.stars, first.cents, first.discount_pct) == (23, 50, 50)  # 45 ⭐ / 99 ¢ halved
    assert first.promo_code is not None and first.item == 3
    assert await _still_active(sessionmaker)
    second = await row(sessionmaker, await _open(sessionmaker, method, bot, count=5))
    assert (second.stars, second.cents) == (38, 83)  # 75-37, 165-82
    assert (await row(sessionmaker, first.id)).status in ("cancelled", "expired")
    assert await _still_active(sessionmaker)


async def test_a_paid_stars_invoice_uses_it_up_and_gives_every_video(
    sessionmaker: async_sessionmaker, uow: Uow, bot: Bot
) -> None:
    from shop_bot.services.stars_paid import PAID_REPLY, stars_paid

    await archive(sessionmaker)
    await _granted(uow)
    invoice_id = await _open(sessionmaker, "stars", bot, count=4)
    paid = await row(sessionmaker, invoice_id)
    assert paid.stars == 160  # 4 × 80 ⭐ halved
    async with sessionmaker() as session:
        reply = await stars_paid(
            Uow(session),
            recording_bot(),
            STARS_CONFIG,
            payment(f"inv-{invoice_id}", "c1", 160),
            BUYER,
        )
    assert reply == PAID_REPLY
    [order] = await orders(sessionmaker, BUYER)
    assert len(order.content.splitlines()) == 4 and order.promo_code == paid.promo_code
    assert not await _still_active(sessionmaker)
    async with sessionmaker() as session:
        later = Uow(session)
        assert await grant(later, BUYER, utc_now(), "notice") is None
        price = await price_of(later, BUYER, await quote_for(later, BUYER, "video", 1))
        assert price.stars == 80


@respx.mock
async def test_a_paid_crypto_invoice_uses_it_up(
    sessionmaker: async_sessionmaker, uow: Uow, bot: Bot
) -> None:
    from shop_bot.services import jobs

    fake = FakeCryptoBot()
    await archive(sessionmaker)
    await _granted(uow)
    invoice_id = await _open(sessionmaker, "cryptobot", bot, count=2)
    assert (await row(sessionmaker, invoice_id)).cents == 100
    fake.statuses[str(invoice_id)] = "paid"
    async with sessionmaker() as session:
        await jobs.poll_crypto(Uow(session), bot, CONFIG)
    [order] = await orders(sessionmaker, BUYER)
    assert len(order.content.splitlines()) == 2
    assert not await _still_active(sessionmaker)


async def test_an_old_buyer_gets_it_on_the_next_purchase(
    sessionmaker: async_sessionmaker, uow: Uow
) -> None:
    await archive(sessionmaker)
    await _user(uow)
    uow.add(
        Order(
            user_id=BUYER,
            product_name="🎬 Видео ×2",
            price_cents=200,
            total_cents=200,
            status="delivered",
            source="video",
        )
    )
    await uow.commit()
    assert await grant(uow, BUYER, utc_now(), SCENARIO) is not None
    await uow.commit()
    price = await price_of(uow, BUYER, await quote_for(uow, BUYER, "video", 2))
    assert (price.stars, price.discount.personal) == (80, True)


def test_the_terms_are_the_agreed_ones() -> None:
    assert (personal_discount.PERCENT, personal_discount.HOURS) == (50, 24)
    assert personal_discount.SCOPE == "video"


async def test_the_payment_screen_shows_was_now_and_the_time_left(
    sessionmaker: async_sessionmaker, uow: Uow, bot: Bot
) -> None:
    from shop_bot.services.pay_screen import payment_screen

    await archive(sessionmaker)
    await _granted(uow, hours_ago=0.5)
    screen = await payment_screen(uow, CONFIG, bot, BUYER, "video", 2)
    assert "⭐ 160 80 · 💲 $2 $1" in screen.text
    assert "🏷 Личная скидка −50% · осталось 23:30" in screen.text
    struck = [e for e in screen.entities if e.type == "strikethrough"]
    assert len(struck) == 2
    actions = {button.callback or "" for row in screen.rows for button in row}
    assert any("promo_enter" in a for a in actions) and not any("promo_clear" in a for a in actions)
