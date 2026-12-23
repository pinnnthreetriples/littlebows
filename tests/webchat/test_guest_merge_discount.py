"""The personal promo codes of a guest of the site moving into a Telegram account (they work for
their owner only): the newbie's discount comes to an account that could be given one itself and
never gives it a second, the codes won in games and sent by notices come along."""

from collections.abc import AsyncIterator
from datetime import datetime, timedelta

import pytest
from aiogram import Bot
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.discounts import PersonalDiscount
from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.repos.uow import Uow
from shop_bot.services import game_discount, personal_discount, web_guests
from shop_bot.services.checkout import open_invoice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notices import rules
from shop_bot.services.notices.delivery import issue_promo
from shop_bot.services.payables import price_of
from shop_bot.services.promo import NOT_FOUND, refusal
from shop_bot.services.purchases import quote_for
from shop_bot.services.stars import checkout_verdict
from shop_bot.services.stars_paid import PAID_REPLY, stars_paid
from shop_bot.services.web_guests import Merged
from tests.handlers.harness import RecordingSession
from tests.unit.stars_fakes import CONFIG, archive, payment, recording_bot, row

TG = 777
FULL, HALF = 160, 80  # two videos, in stars


@pytest.fixture
async def stars_bot() -> AsyncIterator[Bot]:
    bot = Bot(CONFIG.bot_token.get_secret_value(), session=RecordingSession())
    yield bot
    await bot.session.close()


async def _guest(uow: Uow, hours_ago: float | None = 0) -> int:
    """A guest, with the newbie's discount given `hours_ago` hours ago (None: without one)."""
    guest_id = await web_guests.new_guest(uow)
    if hours_ago is not None:
        given = utc_now() - timedelta(hours=hours_ago)
        assert await personal_discount.grant(uow, guest_id, given, personal_discount.SCENARIO)
    await uow.commit()
    return guest_id


async def _telegram(uow: Uow) -> None:
    uow.add(User(id=TG, first_name="Таня"))
    await uow.commit()


async def _merge(uow: Uow, guest_id: int) -> None:
    assert await web_guests.merge(uow, guest_id, TG) is Merged.MOVED
    await uow.commit()


async def _invoice(maker: async_sessionmaker, bot: Bot, user_id: int) -> int:
    async with maker() as session:
        found = await open_invoice(Uow(session), CONFIG, user_id, "video", 2, "stars", bot)
        return found.id


async def _pay(maker: async_sessionmaker, invoice_id: int) -> None:
    """Telegram's two steps for TG: the question before the money, then the payment."""
    payload, stars = f"inv-{invoice_id}", (await row(maker, invoice_id)).stars
    async with maker() as session:
        assert await checkout_verdict(Uow(session), TG, payload, "XTR", stars) is None
    async with maker() as session:
        paid = payment(payload, f"charge-{invoice_id}", stars)
        assert await stars_paid(Uow(session), recording_bot(), CONFIG, paid, TG) == PAID_REPLY


async def _stars(uow: Uow, user_id: int = TG) -> int:
    return (await price_of(uow, user_id, await quote_for(uow, user_id, "video", 2))).stars


async def _discounts(uow: Uow) -> list[int]:
    return list((await uow.session.scalars(select(PersonalDiscount.user_id))).all())


async def _why_not(uow: Uow, code: str) -> str | None:
    return await refusal(uow, await uow.promos.by_code(code), TG, "video", utc_now())


async def test_the_guests_discount_halves_one_purchase_in_telegram(
    migrated: async_sessionmaker, stars_bot: Bot
) -> None:
    await archive(migrated)
    async with migrated() as session:
        uow = Uow(session)
        await _telegram(uow)
        guest_id = await _guest(uow, hours_ago=1)
        before = await personal_discount.active(uow, guest_id, utc_now())
        assert before is not None
        await _merge(uow, guest_id)
        assert await personal_discount.active(uow, TG, utc_now()) == before  # same code and end

    invoice_id = await _invoice(migrated, stars_bot, TG)
    assert (await row(migrated, invoice_id)).stars == HALF
    await _pay(migrated, invoice_id)

    async with migrated() as session:
        uow = Uow(session)
        assert await personal_discount.active(uow, TG, utc_now()) is None
        assert await _stars(uow) == FULL
        assert await personal_discount.grant(uow, TG, utc_now(), "again") is None


async def test_the_invoice_the_guest_was_shown_is_paid_from_telegram(
    migrated: async_sessionmaker, stars_bot: Bot
) -> None:
    await archive(migrated)
    async with migrated() as session:
        uow = Uow(session)
        await _telegram(uow)
        guest_id = await _guest(uow)
    invoice_id = await _invoice(migrated, stars_bot, guest_id)
    assert (await row(migrated, invoice_id)).stars == HALF
    async with migrated() as session:
        await _merge(Uow(session), guest_id)

    await _pay(migrated, invoice_id)

    async with migrated() as session:
        assert await _stars(Uow(session)) == FULL


@pytest.mark.parametrize("used", [False, True])
async def test_an_account_with_its_own_discount_keeps_only_that_one(
    migrated: async_sessionmaker, stars_bot: Bot, used: bool
) -> None:
    await archive(migrated)
    async with migrated() as session:
        uow = Uow(session)
        await _telegram(uow)
        assert await personal_discount.grant(uow, TG, utc_now(), "scenario")
        await uow.commit()
        own = await personal_discount.active(uow, TG, utc_now())
        assert own is not None
    if used:
        await _pay(migrated, await _invoice(migrated, stars_bot, TG))
    async with migrated() as session:
        uow = Uow(session)
        guest_id = await _guest(uow)
        theirs = await personal_discount.active(uow, guest_id, utc_now())
        assert theirs is not None

        await _merge(uow, guest_id)

        mine = await personal_discount.active(uow, TG, utc_now())
        assert mine == (None if used else own)
        assert await _why_not(uow, theirs.code) == NOT_FOUND
        assert await _discounts(uow) == [TG]


async def test_an_account_with_a_notices_code_does_not_get_the_guests_discount(
    migrated: async_sessionmaker,
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        await _telegram(uow)
        notice = await rules.create(uow)
        ends = utc_now() + timedelta(hours=1)
        await issue_promo(uow, CONFIG, notice, TG, ends)
        await uow.commit()
        guest_id = await _guest(uow)
        theirs = await personal_discount.active(uow, guest_id, utc_now())
        assert theirs is not None

        await _merge(uow, guest_id)

        assert await _discounts(uow) == []  # no row left to speak of a discount nobody has
        assert await _why_not(uow, theirs.code) == NOT_FOUND


async def _play(uow: Uow, user_id: int, request_id: str) -> GamePlay:
    game_id = await uow.session.scalar(select(Game.id).limit(1))
    assert game_id is not None
    play = GamePlay(user_id=user_id, game_id=game_id, free=True, day="d1", request_id=request_id)
    uow.add(play)
    await uow.flush()
    return play


@pytest.mark.parametrize("had_one", [False, True])
async def test_won_discounts_and_notice_codes_come_along(
    migrated: async_sessionmaker, had_one: bool
) -> None:
    now = utc_now()
    async with migrated() as session:
        uow = Uow(session)
        await _telegram(uow)
        if had_one:
            assert await personal_discount.grant(uow, TG, now, "scenario")
        guest_id = await _guest(uow, hours_ago=None)
        # TG played the same game that day: the guest's play and its discount come all the same.
        await _play(uow, TG, "tg")
        won = await game_discount.grant(uow, await _play(uow, guest_id, "guest"), 30, now)
        notice = await rules.create(uow)
        sent = await issue_promo(uow, CONFIG, notice, guest_id, now + timedelta(hours=1))
        await uow.commit()
        won_code = await session.get(PromoCode, won.promo_id)
        assert won_code is not None
        codes = [won_code.code, sent.code]

        await _merge(uow, guest_id)

        assert [await _why_not(uow, code) for code in codes] == [None, None]
        assert [promo.code for promo in await uow.discounts.won_codes(TG, now)] == codes[:1]


async def test_a_discount_the_account_won_does_not_keep_the_guests_away(
    migrated: async_sessionmaker,
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        await _telegram(uow)
        await game_discount.grant(uow, await _play(uow, TG, "tg"), 30, utc_now())
        guest_id = await _guest(uow)

        await _merge(uow, guest_id)

        mine = await personal_discount.active(uow, TG, utc_now())
        assert mine is not None and mine.percent == personal_discount.PERCENT


async def test_an_expired_discount_stays_expired(migrated: async_sessionmaker) -> None:
    async with migrated() as session:
        uow = Uow(session)
        await _telegram(uow)
        guest_id = await _guest(uow, hours_ago=personal_discount.HOURS + 1)
        given = await uow.discounts.with_promo(guest_id)
        assert given is not None
        ends: datetime | None = given[1].expires_at

        await _merge(uow, guest_id)

        moved = await uow.discounts.with_promo(TG)
        assert moved is not None and moved[1].expires_at == ends
        assert moved[1].owner_id == TG
        assert await personal_discount.active(uow, TG, utc_now()) is None
        assert await personal_discount.grant(uow, TG, utc_now(), "again") is None


async def test_two_guests_give_one_account_one_discount(migrated: async_sessionmaker) -> None:
    async with migrated() as session:
        uow = Uow(session)
        await _telegram(uow)
        guests = [await _guest(uow), await _guest(uow)]

        for guest_id in guests:
            await _merge(uow, guest_id)

        assert await _discounts(uow) == [TG]
        mine = select(func.count()).select_from(PromoCode).where(PromoCode.owner_id == TG)
        assert await session.scalar(mine) == 1
