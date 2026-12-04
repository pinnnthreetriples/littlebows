"""A buyer whose holds keep ending unpaid is paused for a day and the admins are told once."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.premium_alerts import announce
from shop_bot.services.premium_hold import PAUSED, release_expired
from tests.handlers.harness import ADMIN_ID
from tests.unit.premium_shop import expire_holds, hold, invoice, offer, pay, purchases
from tests.unit.stars_fakes import CONFIG, recording_bot, sent

A, B = 961, 962


async def _lapse(maker: async_sessionmaker, offer_id: int, user_id: int) -> None:
    number = await invoice(maker, user_id, offer_id, method="cryptobot", minutes=15)
    assert await hold(maker, number) is None
    await expire_holds(maker)
    async with maker() as session:
        await release_expired(Uow(session))


async def test_three_unpaid_holds_in_a_day_pause_the_buyer_but_not_the_others(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=5)
    for _ in range(3):
        await _lapse(sessionmaker, offer_id, A)
    refused = await invoice(sessionmaker, A, offer_id)
    assert await hold(sessionmaker, refused) == PAUSED
    assert await hold(sessionmaker, await invoice(sessionmaker, B, offer_id)) is None
    assert [row for row in await purchases(sessionmaker, offer_id) if row[1] == "held"] == [
        (B, "held")
    ]


async def test_two_unpaid_holds_do_not_pause(sessionmaker: async_sessionmaker) -> None:
    offer_id = await offer(sessionmaker, stock=5)
    for _ in range(2):
        await _lapse(sessionmaker, offer_id, A)
    assert await hold(sessionmaker, await invoice(sessionmaker, A, offer_id)) is None


async def test_zero_strikes_switch_the_pause_off(sessionmaker: async_sessionmaker) -> None:
    offer_id = await offer(sessionmaker, stock=5)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("premium_hold_strikes", "0")
        await uow.commit()
    for _ in range(4):
        await _lapse(sessionmaker, offer_id, A)
    assert await hold(sessionmaker, await invoice(sessionmaker, A, offer_id)) is None


async def test_a_paid_copy_is_never_refused_because_of_earlier_lapses(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=5)
    late = await invoice(sessionmaker, A, offer_id, method="cryptobot", minutes=15)
    for _ in range(3):
        await _lapse(sessionmaker, offer_id, A)
    assert await pay(sessionmaker, late) is not None
    assert (A, "sold") in await purchases(sessionmaker, offer_id)


async def test_the_admins_are_told_once_about_the_repeated_lapses(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=5)
    for _ in range(3):
        await _lapse(sessionmaker, offer_id, A)
    bot = recording_bot()
    for _ in range(2):
        async with sessionmaker() as session:
            await announce(Uow(session), bot, CONFIG)
    (text,) = sent(bot, ADMIN_ID)
    assert "Buyer 961" in text and "3 неоплаченных" in text
