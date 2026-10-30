"""Telegram's refunded_payment on the stars bot takes the credited dollars back, once."""

from datetime import datetime

from aiogram import Bot
from aiogram.types import Chat, Message, RefundedPayment, SuccessfulPayment, Update, User
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import BalanceOp
from shop_bot.main import build_stars_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services.stars_paid import stars_paid
from shop_bot.services.topup import new_topup
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, RecordingSession

STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token
CFG = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), stars_bot_token=STARS_TOKEN)


async def _paid_topup(maker: async_sessionmaker, shop: Bot, charge: str) -> tuple[str, int]:
    stars = Bot(STARS_TOKEN, session=RecordingSession())
    async with maker() as s:
        uow = Uow(s)
        await uow.users.touch(USER_ID, "u", "U", None)
        await uow.commit()
        topup = await new_topup(uow, CFG, USER_ID, 1_000, "stars", stars)
        payload, total = f"topup-{topup.id}", topup.stars or 0
        payment = SuccessfulPayment(
            currency="XTR",
            total_amount=total,
            invoice_payload=payload,
            telegram_payment_charge_id=charge,
            provider_payment_charge_id="",
        )
        await stars_paid(uow, shop, CFG, payment, USER_ID)
    return payload, total


async def _feed_refund(maker, shop: Bot, payload: str, total: int, charge: str) -> None:
    stars = Bot(STARS_TOKEN, session=RecordingSession())
    refund = RefundedPayment(
        currency="XTR",
        total_amount=total,
        invoice_payload=payload,
        telegram_payment_charge_id=charge,
    )
    message = Message(
        message_id=1,
        date=datetime.now(),
        chat=Chat(id=USER_ID, type="private"),
        from_user=User(id=USER_ID, is_bot=False, first_name="U"),
        refunded_payment=refund,
    )
    await build_stars_dispatcher(CFG, maker, shop).feed_update(
        stars, Update(update_id=1, message=message)
    )


async def _state(maker: async_sessionmaker) -> tuple[int, int, list[tuple[str, int]]]:
    async with maker() as s:
        user = await Uow(s).users.get(USER_ID)
        assert user is not None
        ops = (await s.scalars(select(BalanceOp).order_by(BalanceOp.id))).all()
        return user.balance_cents, user.debt_cents, [(o.kind, o.delta_cents) for o in ops]


def _alerts(shop: Bot) -> list[str]:
    assert isinstance(shop.session, RecordingSession)
    calls = shop.session.calls
    return [c.text for c in calls if type(c).__name__ == "SendMessage" and c.chat_id == ADMIN_ID]


async def test_covered_refund_is_taken_from_the_balance_once(filedb) -> None:
    shop = Bot(TEST_TOKEN, session=RecordingSession())
    payload, total = await _paid_topup(filedb, shop, "c1")
    await _feed_refund(filedb, shop, payload, total, "c1")
    await _feed_refund(filedb, shop, payload, total, "c1")  # redelivered
    assert await _state(filedb) == (0, 0, [("topup", 1_000), ("stars_refund", -1_000)])
    refunds = [t for t in _alerts(shop) if "вернул" in t]
    assert len(refunds) == 1 and "списано $10 из $10" in refunds[0]


async def test_spent_balance_leaves_a_debt_and_warns_admins(filedb) -> None:
    shop = Bot(TEST_TOKEN, session=RecordingSession())
    payload, total = await _paid_topup(filedb, shop, "c2")
    async with filedb() as s:
        await Uow(s).users.add_balance(USER_ID, -700, kind="other", note="spent")
        await s.commit()
    await _feed_refund(filedb, shop, payload, total, "c2")
    balance, debt, ops = await _state(filedb)
    assert (balance, debt, ops[-1]) == (0, 700, ("stars_refund", -300))
    assert any("⚠️" in t and "долг $7" in t for t in _alerts(shop))


async def test_unknown_charge_is_reported(filedb) -> None:
    shop = Bot(TEST_TOKEN, session=RecordingSession())
    await _feed_refund(filedb, shop, "topup-999", 77, "nope")
    assert any("нет в базе" in t for t in _alerts(shop))
