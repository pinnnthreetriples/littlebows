"""Stars Telegram took back are not revenue, not a purchase and not activity, even when the
goods were already given (the invoice stays «delivered»; only its Stars payment says «refunded»)."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.span import ALL_TIME
from shop_bot.repos.stats import Money
from shop_bot.repos.uow import Uow
from shop_bot.services.stars_paid import stars_paid
from tests.unit.stars_fakes import CONFIG, OWNER, archive, invoice, payment, recording_bot, row
from tests.unit.test_stars_refund import _refunded


async def _paid_by(maker: async_sessionmaker, invoice_id: int, charge: str, payer: int) -> None:
    async with maker() as session:
        await stars_paid(
            Uow(session), recording_bot(), CONFIG, payment(f"inv-{invoice_id}", charge), payer
        )


async def test_a_refund_after_delivery_leaves_the_figures(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    kept = await invoice(sessionmaker, user_id=OWNER + 1)
    refunded = await invoice(sessionmaker)
    await _paid_by(sessionmaker, kept, "ch-kept", OWNER + 1)
    await _paid_by(sessionmaker, refunded, "ch-gone", OWNER)
    assert (await row(sessionmaker, refunded)).status == "delivered"
    async with sessionmaker() as session:
        stats = Uow(session).stats
        assert await stats.revenue(ALL_TIME) == {"video": Money(stars=320)}
        assert await stats.purchases_of(OWNER) == (1, Money(stars=160))

    await _refunded(sessionmaker, f"inv-{refunded}", "ch-gone")

    assert (await row(sessionmaker, refunded)).status == "delivered"  # given goods stay given
    async with sessionmaker() as session:
        stats = Uow(session).stats
        assert await stats.revenue(ALL_TIME) == {"video": Money(stars=160)}
        assert await stats.purchases_of(OWNER) == (0, Money())
        assert await stats.purchases_of(OWNER + 1) == (1, Money(stars=160))
        assert await stats.active_users(ALL_TIME) == 1  # the refunded buyer neither played nor paid
        assert await stats.refunded_stars(ALL_TIME) == 160
