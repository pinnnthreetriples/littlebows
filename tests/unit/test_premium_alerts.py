"""What the admins are told about premium copies: a sale and a sell-out once, an unpaid-for copy
(money taken, no copy left) once and then a reminder every day until it is marked handled."""

from datetime import timedelta

from aiogram import Bot
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumPurchase
from shop_bot.repos.uow import Uow
from shop_bot.services import jobs
from shop_bot.services.lifetime import utc_now
from shop_bot.services.premium_alerts import announce, mark_handled
from tests.handlers.harness import ADMIN_ID
from tests.unit.premium_shop import hold, invoice, offer, pay, purchases
from tests.unit.stars_fakes import CONFIG, recording_bot, sent

A, B = 941, 942


async def _announce(maker: async_sessionmaker, bot: Bot) -> int:
    async with maker() as session:
        return await announce(Uow(session), bot, CONFIG)


async def _buy(maker: async_sessionmaker, user_id: int, offer_id: int, **kw) -> int:
    number = await invoice(maker, user_id, offer_id, **kw)
    assert await hold(maker, number) is None
    assert await pay(maker, number) is not None
    return number


async def _owed(maker: async_sessionmaker, offer_id: int) -> int:
    """B pays an invoice whose hold ended while A took the last copy: B is owed his money."""
    late = await invoice(maker, B, offer_id, method="cryptobot", minutes=15, cents=250)
    assert await hold(maker, late) is None
    async with maker() as session:
        await session.execute(
            update(PremiumPurchase)
            .where(PremiumPurchase.user_id == B)
            .values(expires_at=utc_now() - timedelta(minutes=1))
        )
        await session.commit()
    await _buy(maker, A, offer_id)
    assert await pay(maker, late) is not None
    return late


async def _purchase_of(maker: async_sessionmaker, user_id: int) -> PremiumPurchase:
    async with maker() as session:
        stmt = select(PremiumPurchase).where(PremiumPurchase.user_id == user_id)
        return (await session.scalars(stmt.order_by(PremiumPurchase.id.desc()))).first()


async def test_a_sale_is_told_once_with_the_buyer_the_amount_and_the_method(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=3)
    await _buy(sessionmaker, A, offer_id)
    bot = recording_bot()
    assert await _announce(sessionmaker, bot) == 1
    (text,) = sent(bot, ADMIN_ID)
    assert "Эксклюзив 7" in text and "Buyer 941" in text and "⭐ 160 Stars" in text
    assert "Осталось копий: 2 из 3" in text
    assert await _announce(sessionmaker, bot) == 0
    assert len(sent(bot, ADMIN_ID)) == 1


async def test_the_last_copy_also_tells_that_the_edition_is_sold_out_once(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=1)
    await _buy(sessionmaker, A, offer_id)
    bot = recording_bot()
    await _announce(sessionmaker, bot)
    await _announce(sessionmaker, bot)
    texts = sent(bot, ADMIN_ID)
    assert len(texts) == 2 and "распродан" in texts[1] and "1 копий" in texts[1]


async def test_switched_off_sale_notices_are_not_sent_and_not_sent_later(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=3)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("premium_notify_sales", "0")
        await uow.commit()
    await _buy(sessionmaker, A, offer_id)
    bot = recording_bot()
    await _announce(sessionmaker, bot)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("premium_notify_sales", "1")
        await uow.commit()
    await _announce(sessionmaker, bot)
    assert sent(bot, ADMIN_ID) == []


async def test_an_owed_copy_is_told_at_once_reminded_daily_and_stops_when_handled(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=1)
    await _owed(sessionmaker, offer_id)
    bot = recording_bot()
    await _announce(sessionmaker, bot)
    owed = [text for text in sent(bot, ADMIN_ID) if "Нужен возврат" in text]
    assert len(owed) == 1 and "Buyer 942" in owed[0] and "$2.50 CryptoBot" in owed[0]
    assert "напоминание" not in owed[0]
    await _announce(sessionmaker, bot)  # the same day: nothing new
    assert len([t for t in sent(bot, ADMIN_ID) if "Нужен возврат" in t]) == 1
    row = await _purchase_of(sessionmaker, B)
    async with sessionmaker() as session:
        await session.execute(
            update(PremiumPurchase)
            .where(PremiumPurchase.id == row.id)
            .values(alerted_at=utc_now() - timedelta(hours=25))
        )
        await session.commit()
    await _announce(sessionmaker, bot)
    texts = [t for t in sent(bot, ADMIN_ID) if "Нужен возврат" in t]
    assert len(texts) == 2 and "(напоминание)" in texts[1]
    async with sessionmaker() as session:
        assert await mark_handled(Uow(session), row.id)
        assert not await mark_handled(Uow(session), row.id)  # the second time changes nothing
    assert sorted(await purchases(sessionmaker, offer_id)) == [(A, "sold"), (B, "refunded")]
    async with sessionmaker() as session:
        await session.execute(update(PremiumPurchase).values(alerted_at=None))
        await session.commit()
    await _announce(sessionmaker, bot)
    assert len([t for t in sent(bot, ADMIN_ID) if "Нужен возврат" in t]) == 2


async def test_the_tick_tells_the_admins_about_a_sale(sessionmaker: async_sessionmaker) -> None:
    offer_id = await offer(sessionmaker, stock=2)
    await _buy(sessionmaker, A, offer_id)
    bot = recording_bot()
    await jobs.tick(bot, sessionmaker, CONFIG)
    assert any("Продан выпуск" in text for text in sent(bot, ADMIN_ID))


async def test_a_second_payment_is_told_as_such_not_as_a_sold_out_edition(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=5)
    await _buy(sessionmaker, A, offer_id)
    twice = await invoice(sessionmaker, A, offer_id, method="cryptobot", minutes=15)
    assert await pay(sessionmaker, twice) is not None
    bot = recording_bot()
    await _announce(sessionmaker, bot)
    owed = [text for text in sent(bot, ADMIN_ID) if "Нужен возврат" in text]
    assert len(owed) == 1 and "повторная оплата" in owed[0] and "копий не осталось" not in owed[0]
