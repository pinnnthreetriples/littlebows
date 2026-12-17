"""Fixes found in the review of the purchase flow: a copy already held is honoured whatever the
switch or the offer became, and a payment that gave no video says why (to the buyer and the admins)."""

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services.premium_alerts import announce
from shop_bot.services.premium_hold import GONE
from shop_bot.services.stars import checkout_verdict
from tests.handlers.harness import ADMIN_ID
from tests.unit.premium_shop import expire_holds, hold, invoice, offer, pay, purchases
from tests.unit.stars_fakes import CONFIG, orders, recording_bot, sent

A, B = 921, 922


async def _verdict(maker: async_sessionmaker, user_id: int, number: int) -> str | None:
    """What Telegram's pre-checkout of the invoice is answered."""
    async with maker() as session:
        return await checkout_verdict(Uow(session), user_id, f"inv-{number}", "XTR", 160)


async def _set(maker: async_sessionmaker, sales: str | None = None, status: str | None = None):
    async with maker() as session:
        if sales is not None:
            await Uow(session).settings.set("premium_sales", sales)
        if status is not None:
            await session.execute(update(PremiumOffer).values(status=status))
        await session.commit()


async def _screen(maker: async_sessionmaker, number: int) -> str:
    async with maker() as session:
        uow = Uow(session)
        found = await uow.invoices.get(number)
        assert found is not None
        return (await fulfil.KINDS[found.kind].screen(uow, recording_bot(), found, False)).text


async def test_a_hold_stands_when_sales_are_switched_off_and_its_payment_is_taken_and_given(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=2)
    number = await invoice(sessionmaker, A, offer_id)
    assert await _verdict(sessionmaker, A, number) is None  # the first pre-checkout holds it
    await _set(sessionmaker, sales="0")
    assert await _verdict(sessionmaker, A, number) is None  # the same invoice, the switch is off
    assert await pay(sessionmaker, number) is not None
    assert await purchases(sessionmaker, offer_id) == [(A, "sold")]
    assert len(await orders(sessionmaker, A)) == 1


async def test_a_hold_stands_when_the_offer_is_hidden_but_nobody_new_can_take_a_copy(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=3)
    mine, other = await invoice(sessionmaker, A, offer_id), await invoice(sessionmaker, B, offer_id)
    assert await _verdict(sessionmaker, A, mine) is None
    await _set(sessionmaker, status="hidden")
    assert await _verdict(sessionmaker, A, mine) is None
    assert await _verdict(sessionmaker, B, other) is not None  # a new hold is refused
    assert await purchases(sessionmaker, offer_id) == [(A, "held")]


async def test_with_sales_off_a_new_buyer_is_refused_and_nothing_is_held(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=3)
    number = await invoice(sessionmaker, A, offer_id)
    await _set(sessionmaker, sales="0")
    assert await hold(sessionmaker, number) == GONE
    assert await purchases(sessionmaker, offer_id) == []


async def _owed_by_missing_copy(maker: async_sessionmaker, offer_id: int) -> int:
    late = await invoice(maker, B, offer_id, method="cryptobot", minutes=15, cents=250)
    assert await hold(maker, late) is None
    await expire_holds(maker)
    winner = await invoice(maker, A, offer_id)
    assert await hold(maker, winner) is None
    assert await pay(maker, winner) is not None
    assert await pay(maker, late) is not None
    return late


async def test_a_payment_with_no_copy_left_says_the_copies_ran_out(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=1)
    late = await _owed_by_missing_copy(sessionmaker, offer_id)
    assert (await _screen(sessionmaker, late)).startswith("Копии закончились")
    bot = recording_bot()
    async with sessionmaker() as session:
        await announce(Uow(session), bot, CONFIG)
    (owed,) = [text for text in sent(bot, ADMIN_ID) if "Нужен возврат" in text]
    assert "к моменту оплаты копий не осталось" in owed


async def test_a_second_payment_of_a_buyer_who_has_the_copy_says_so_to_them_and_the_admins(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=3)
    first = await invoice(sessionmaker, A, offer_id)
    assert await hold(sessionmaker, first) is None
    assert await pay(sessionmaker, first) is not None
    again = await invoice(sessionmaker, A, offer_id, method="cryptobot", minutes=15)
    assert await pay(sessionmaker, again) is not None  # the invoice was paid at the provider
    assert (A, "refund_due") in await purchases(sessionmaker, offer_id)
    assert (await _screen(sessionmaker, again)).startswith("Это видео у тебя уже есть")
    bot = recording_bot()
    async with sessionmaker() as session:
        await announce(Uow(session), bot, CONFIG)
    owed = [text for text in sent(bot, ADMIN_ID) if "Нужен возврат" in text]
    assert len(owed) == 1 and "повторная оплата" in owed[0] and "не осталось" not in owed[0]


async def test_a_copy_that_could_not_be_queued_says_the_video_was_not_sent_not_that_copies_ran_out(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=1)
    async with sessionmaker() as session:
        link = await session.scalar(select(VideoLink))
        assert link is not None
        link.url, link.file_id = "https://example.com/not-a-post", None
        await session.commit()
    number = await invoice(sessionmaker, A, offer_id)
    assert await hold(sessionmaker, number) is None
    await pay(sessionmaker, number)
    assert await purchases(sessionmaker, offer_id) == [(A, "refund_due")]
    assert (await _screen(sessionmaker, number)).startswith("Оплата получена, но отправить видео")
    bot = recording_bot()
    async with sessionmaker() as session:
        await announce(Uow(session), bot, CONFIG)
    (owed,) = [text for text in sent(bot, ADMIN_ID) if "Нужен возврат" in text]
    assert "не удалось поставить в выдачу" in owed and "не осталось" not in owed
