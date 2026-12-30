"""What the main admin reads before he sends a withdrawal: the day to wait for after a large top-up,
and all the player's withdrawals against all the deposits."""

from datetime import datetime, timedelta

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import Payout, StarMove
from shop_bot.db.models.shop import StarsPayment, User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import pay_out as pay_out_mod
from shop_bot.services.games.antifraud import BIG_TOPUP, HIGH_RATIO, build_dossier, wait_until
from shop_bot.services.games.pay_out import (
    DOSSIER_UNAVAILABLE,
    pay_out,
    request,
    sent_button,
)
from shop_bot.services.lifetime import utc_now
from shop_bot.services.promo import localize
from shop_bot.services.stars_pool import HOLD
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter
from tests.unit.stars_fakes import recording_bot, sent

DAY = timedelta(days=1)
OTHER = USER_ID + 1
LARGE = "Крупное пополнение: лучше отправить после"
ALL_PAYOUTS = "все выводы"


async def _topup(
    maker: async_sessionmaker,
    stars: int,
    at: datetime,
    *,
    user_id: int = USER_ID,
    kind: str = "game_stars",
    method: str = "stars",
    status: str = "credited",
) -> None:
    async with maker() as session:
        if await session.get(User, user_id) is None:
            session.add(User(id=user_id, first_name="Анна"))
        invoice = Invoice(
            user_id=user_id, kind=kind, item=stars, method=method, cents=1, stars=stars
        )
        invoice.status, invoice.paid_at = "delivered", at
        session.add(invoice)
        await session.flush()
        if method == "stars":
            invoice.stars_charge_id = f"ch-{invoice.id}"
            payment = StarsPayment(charge_id=f"ch-{invoice.id}", payer_id=user_id, payload="")
            payment.currency, payment.total_amount, payment.status = "XTR", stars, status
            payment.invoice_id, payment.received_at = invoice.id, at
            session.add(payment)
        await session.commit()


async def _until(maker: async_sessionmaker, now: datetime) -> dict[int, datetime]:
    async with maker() as session:
        return await wait_until(Uow(session), {USER_ID, OTHER}, now)


async def _payouts(
    maker: async_sessionmaker, *rows: tuple[int, str], user_id: int = USER_ID
) -> int:
    async with maker() as session:
        if await session.get(User, user_id) is None:
            session.add(User(id=user_id, first_name="Анна"))
        made = [
            Payout(user_id=user_id, amount=amount, status=status, request_id=f"w-{user_id}-{n}")
            for n, (amount, status) in enumerate(rows)
        ]
        session.add_all(made)
        await session.commit()
        return made[-1].id


async def test_the_day_is_when_one_large_payment_is_too_old(
    sessionmaker: async_sessionmaker,
) -> None:
    assert BIG_TOPUP == 500
    now = datetime(2026, 12, 24, 12, 0)
    await _topup(sessionmaker, 499, now - DAY, user_id=OTHER)
    assert await _until(sessionmaker, now) == {}
    await _topup(sessionmaker, 500, now - DAY)
    assert await _until(sessionmaker, now) == {USER_ID: now - DAY + HOLD}
    assert await _until(sessionmaker, now - DAY + HOLD) == {}


async def test_payments_that_are_large_only_together_count(
    sessionmaker: async_sessionmaker,
) -> None:
    """The day is when what is left of them is no longer large, so the hint then goes by itself."""
    now, half = datetime(2026, 12, 24, 12, 0), BIG_TOPUP // 2
    await _topup(sessionmaker, half, now - 9 * DAY)
    assert await _until(sessionmaker, now) == {}
    await _topup(sessionmaker, half, now - 5 * DAY, kind="game_tries")
    until = now - 9 * DAY + HOLD
    assert await _until(sessionmaker, now) == {USER_ID: until}
    assert await _until(sessionmaker, until) == {}
    await _topup(sessionmaker, half, now - DAY)
    assert await _until(sessionmaker, now) == {USER_ID: now - 5 * DAY + HOLD}


async def test_what_telegram_cannot_take_back_does_not_count(
    sessionmaker: async_sessionmaker,
) -> None:
    now = datetime(2026, 12, 24, 12, 0)
    await _topup(sessionmaker, BIG_TOPUP - 1, now - DAY)
    await _topup(sessionmaker, BIG_TOPUP, now - DAY, method="cryptobot")
    await _topup(sessionmaker, BIG_TOPUP, now - DAY, status="refunded")
    await _topup(sessionmaker, BIG_TOPUP, now - HOLD)
    await _topup(sessionmaker, BIG_TOPUP, now - DAY, kind="video")  # not a top-up of the game
    await _topup(sessionmaker, BIG_TOPUP - 1, now - DAY, user_id=OTHER)
    assert await _until(sessionmaker, now) == {}


async def test_the_list_and_the_request_show_the_day_and_sending_asks_confirmation(
    admin: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    del bot
    at = utc_now() - 3 * DAY
    await _topup(sessionmaker, BIG_TOPUP, at)
    await _payouts(sessionmaker, (600, "new"), user_id=OTHER)
    shop = recording_bot()
    async with sessionmaker() as session:
        payout = await pay_out(Uow(session), shop, config, USER_ID, 600, "large-0001")
    line = f"{LARGE} {localize(at + HOLD, config.tz):%d.%m}."
    [alert_text] = sent(shop, ADMIN_ID)
    assert line in alert_text and "💳 Пополнил:" in alert_text
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press("💸 Выплаты звёзд: ждут 2")
    assert admin.text().count(LARGE) == 1 and line in admin.text()
    await admin.press_data(sent_button(payout.id))
    assert "Точно отметить как отправленное сейчас?" in admin.text() and line in admin.text()
    async with sessionmaker() as session:
        still_new = await session.get(Payout, payout.id)
    assert still_new is not None and still_new.status == "new"
    await admin.press("⬅️ Назад")
    assert "Точно отметить" not in admin.text() and line in admin.text()
    await admin.press("✅ Отправил")
    await admin.press("✅ Да, отправить сейчас")
    assert admin.alerts()[-1] == "Отмечено: отправлено" and LARGE not in admin.text()
    async with sessionmaker() as session:
        done = await session.get(Payout, payout.id)
    assert done is not None and done.status == "sent" and done.notified_at is not None
    await admin.press("✅ Отправлены")
    assert LARGE not in admin.text()


@pytest.mark.parametrize(("stars", "method"), [(BIG_TOPUP - 1, "stars"), (BIG_TOPUP, "cryptobot")])
async def test_small_or_cryptobot_topup_claims_immediately_without_confirmation(
    admin: Chatter, sessionmaker: async_sessionmaker, stars: int, method: str
) -> None:
    await _topup(sessionmaker, stars, utc_now() - DAY, method=method)
    payout_id = await _payouts(sessionmaker, (600, "new"))
    await admin.say("/admin")
    await admin.press_data(sent_button(payout_id))
    assert admin.alerts()[-1] == "Отмечено: отправлено"
    assert "Точно отметить" not in admin.text()
    async with sessionmaker() as session:
        done = await session.get(Payout, payout_id)
    assert done is not None and done.status == "sent"


async def test_dossier_failure_still_shows_big_topup_warning_and_manual_check(
    sessionmaker: async_sessionmaker, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def boom(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("dossier db hiccup")

    monkeypatch.setattr(pay_out_mod, "build_dossier", boom)
    at = utc_now() - 2 * DAY
    await _topup(sessionmaker, BIG_TOPUP, at)
    payout_id = await _payouts(sessionmaker, (600, "new"))
    async with sessionmaker() as session:
        uow = Uow(session)
        payout = await uow.wallet.payout(payout_id)
        assert payout is not None
        text, _ = await request(uow, payout, config.tz)
    assert f"{LARGE} {localize(at + HOLD, config.tz):%d.%m}." in text
    assert DOSSIER_UNAVAILABLE in text


async def _reasons(maker: async_sessionmaker) -> str:
    async with maker() as session:
        return ", ".join((await build_dossier(Uow(session), USER_ID)).reasons)


async def test_all_the_withdrawals_are_compared_with_all_the_deposits(
    sessionmaker: async_sessionmaker,
) -> None:
    """Each is within the bound, together they are not; a rejected one does not count."""
    async with sessionmaker() as session:
        session.add(User(id=USER_ID, first_name="Анна"))
        for ref in (1, 2):
            session.add(StarMove(user_id=USER_ID, amount=50, kind="topup", ref=ref))
        await session.commit()
    bound = 100 * HIGH_RATIO
    await _payouts(sessionmaker, (bound - 100, "sent"), (bound, "rejected"), (100, "new"))
    assert ALL_PAYOUTS not in await _reasons(sessionmaker)
    async with sessionmaker() as session:
        session.add(Payout(user_id=USER_ID, amount=100, request_id="one-more"))
        await session.commit()
    assert f"{ALL_PAYOUTS} ⭐ {bound + 100} > пополнений" in await _reasons(sessionmaker)
