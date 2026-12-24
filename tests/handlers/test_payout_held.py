"""A refund of the player's payment stops the withdrawals that wait: «Отправил» no longer works for
them, whichever way the refund came, twice or in the very second of the press."""

import asyncio

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import StarsPayment, User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.pay_out import ban_button, reject_button, sent_button
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import Chatter
from tests.unit.payments_check_fakes import HOUR, STARS_TOKEN, Shop, deal
from tests.unit.stars_fakes import OWNER, PAYER
from tests.unit.test_stars_refund_wallet import _make_invoice, _pay, _refund

STOPPED = "Telegram вернул деньги"
HANDLED = "Эта выплата уже обработана другим админом."


async def _payout(
    maker: async_sessionmaker, request_id: str, status: str = "new", user_id: int = OWNER
) -> int:
    async with maker() as session:
        if await session.get(User, user_id) is None:
            session.add(User(id=user_id, first_name="Анна"))
        payout = Payout(user_id=user_id, amount=600, status=status, request_id=request_id)
        session.add(payout)
        await session.commit()
        return payout.id


async def _status(maker: async_sessionmaker, payout_id: int) -> str:
    async with maker() as session:
        payout = await session.get(Payout, payout_id)
    assert payout is not None
    return payout.status


async def _paid(maker: async_sessionmaker, charge: str = "ch-1", kind: str = "game_stars") -> int:
    invoice_id = await _make_invoice(maker, OWNER, kind, 500, 500)
    await _pay(maker, invoice_id, charge, 500)
    return invoice_id


async def _claim(maker: async_sessionmaker, payout_id: int) -> bool:
    async with maker() as session:
        done = await Uow(session).wallet.claim_payout(payout_id, utc_now())
        await session.commit()
        return done


async def test_a_refund_stops_the_withdrawal_that_waits(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """Topped up, asked for the stars, took the money back: the old button sends nothing."""
    invoice_id = await _paid(sessionmaker)
    payout_id = await _payout(sessionmaker, "held-1")
    [report] = await _refund(sessionmaker, invoice_id, "ch-1", 500)
    assert "ждёт вывод ⭐ 600: не отправляйте" in report
    await admin.say("/admin")
    await admin.press_data(sent_button(payout_id))
    assert await _status(sessionmaker, payout_id) == "new"
    assert STOPPED in admin.alerts()[-1] and STOPPED in admin.text()
    assert admin.buttons()[:3] == ["↩️ Вернуть ⭐", "⛔ Отклонить и бан", "✅ Уже отправил"]


@pytest.mark.parametrize("kind", ["game_tries", "video"])
async def test_a_refund_of_any_purchase_stops_it(
    sessionmaker: async_sessionmaker, kind: str
) -> None:
    """Tries that were given; videos that were not (there are none in the shop)."""
    invoice_id = await _paid(sessionmaker, kind=kind)
    payout_id = await _payout(sessionmaker, "held-1")
    [report] = await _refund(sessionmaker, invoice_id, "ch-1", 500)
    assert "ждёт вывод ⭐ 600: не отправляйте" in report
    assert not await _claim(sessionmaker, payout_id)


async def test_a_refund_found_by_the_daily_check_stops_it(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    shop = Shop(sessionmaker, monkeypatch)
    shop.telegram.lists[STARS_TOKEN] = [deal("back", 3 * HOUR), deal("back", refund=True)]
    await shop.saved("back")
    payout_id = await _payout(sessionmaker, "held-1", user_id=PAYER)
    await shop.check()
    assert "ждёт вывод ⭐ 600: не отправляйте" in shop.told[0]
    assert not await _claim(sessionmaker, payout_id)


async def test_a_stopped_withdrawal_can_be_returned_or_rejected_with_a_ban(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    invoice_id = await _paid(sessionmaker)
    back, ban = [await _payout(sessionmaker, f"held-{n}") for n in range(2)]
    await _refund(sessionmaker, invoice_id, "ch-1", 500)
    await admin.say("/admin")
    await admin.press_data(reject_button(back))
    async with sessionmaker() as session:
        user = await session.get(User, OWNER)
    assert user is not None and user.game_stars_out == 600 and not user.banned
    await admin.press_data(ban_button(ban))
    assert STOPPED in admin.text() and "Точно отклонить и забанить?" in admin.text()
    await admin.press("Да, отклонить и забанить")
    async with sessionmaker() as session:
        user = await session.get(User, OWNER)
    assert user is not None and user.game_stars_out == 600 and user.banned
    assert [await _status(sessionmaker, n) for n in (back, ban)] == ["rejected", "rejected"]


async def test_stars_sent_by_hand_before_the_refund_can_be_marked(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """The owner had sent the stars, and the refund came before he pressed «Отправил»."""
    invoice_id = await _paid(sessionmaker)
    payout_id = await _payout(sessionmaker, "held-1")
    await _refund(sessionmaker, invoice_id, "ch-1", 500)
    await admin.say("/admin")
    await admin.press_data(sent_button(payout_id))
    already = admin.callback_for("✅ Уже отправил")
    await admin.press("✅ Уже отправил")
    assert admin.alerts()[-1] == "Отмечено: отправлено"
    async with sessionmaker() as session:
        payout, user = await session.get(Payout, payout_id), await session.get(User, OWNER)
    assert payout is not None and payout.status == "sent" and payout.sent_at is not None
    assert user is not None and user.game_stars_out == 0
    await admin.press_data(already)  # pressed again: nothing changes
    assert admin.alerts()[-1] == HANDLED


async def test_only_a_stopped_withdrawal_has_that_button(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    payout_id = await _payout(sessionmaker, "free-1")
    await admin.say("/admin")
    await admin.press_data(ban_button(payout_id))
    await admin.press("Нет")
    assert "✅ Отправил" in admin.buttons() and "✅ Уже отправил" not in admin.buttons()


async def test_the_list_shows_what_is_stopped_and_opens_it(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    invoice_id = await _paid(sessionmaker)
    await _payout(sessionmaker, "held-1")
    other = await _payout(sessionmaker, "free-1", user_id=PAYER)
    await _refund(sessionmaker, invoice_id, "ch-1", 500)
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press("💸 Выплаты звёзд: ждут 2")
    assert admin.text().count(STOPPED) == 1
    [send] = [label for label in admin.buttons() if label.startswith("✅ Отправил")]
    assert admin.callback_for(send) == sent_button(other)
    [stopped] = [label for label in admin.buttons() if label.startswith("⛔ Стоп")]
    await admin.press(stopped)
    assert "Сумма: ⭐ 600" in admin.text() and STOPPED in admin.text()
    assert admin.buttons()[:2] == ["↩️ Вернуть ⭐", "⛔ Отклонить и бан"]


async def test_a_refund_that_comes_twice_stops_only_what_waited_the_first_time(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await _paid(sessionmaker)
    await _payout(sessionmaker, "held-1")
    assert len(await _refund(sessionmaker, invoice_id, "ch-1", 500)) == 1
    later = await _payout(sessionmaker, "later-1")
    assert await _refund(sessionmaker, invoice_id, "ch-1", 500) == []
    assert await _claim(sessionmaker, later)


async def test_the_report_tells_what_was_sent_already(sessionmaker: async_sessionmaker) -> None:
    invoice_id = await _paid(sessionmaker)
    for request_id, status in (("a", "sent"), ("b", "sent"), ("c", "rejected")):
        await _payout(sessionmaker, request_id, status)
    await _payout(sessionmaker, "d", "sent", user_id=PAYER)
    [report] = await _refund(sessionmaker, invoice_id, "ch-1", 500)
    assert "Уже отправлено этому игроку: ⭐ 1200" in report and "ждёт вывод" not in report


async def test_nothing_is_said_of_a_player_without_withdrawals(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await _paid(sessionmaker)
    [report] = await _refund(sessionmaker, invoice_id, "ch-1", 500)
    assert "вывод" not in report and "отправлено" not in report


async def test_the_press_that_comes_during_the_refund_waits_and_is_refused(
    sessionmaker: async_sessionmaker,
) -> None:
    """The refund has written but not committed yet when «Отправил» is pressed."""
    await _paid(sessionmaker)
    payout_id = await _payout(sessionmaker, "race-1")
    async with sessionmaker() as session:
        uow = Uow(session)
        payment = await uow.stars_payments.by_charge("ch-1")
        assert payment is not None
        assert await uow.stars_payments.mark_refunded(payment.id, "credited")
        press = asyncio.create_task(_claim(sessionmaker, payout_id))
        await asyncio.sleep(0.2)
        assert not press.done()
        assert await uow.payout_lists.hold(OWNER, utc_now()) == 1
        await uow.commit()
    assert await press is False and await _status(sessionmaker, payout_id) == "new"


async def test_the_refund_that_comes_during_the_press_tells_it_was_sent(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await _paid(sessionmaker)
    payout_id = await _payout(sessionmaker, "race-2")
    async with sessionmaker() as session:
        assert await Uow(session).wallet.claim_payout(payout_id, utc_now())
        refund = asyncio.create_task(_refund(sessionmaker, invoice_id, "ch-1", 500))
        await asyncio.sleep(0.2)
        assert not refund.done()
        await session.commit()
    [report] = await refund
    assert "Уже отправлено этому игроку: ⭐ 600" in report and "ждёт вывод" not in report
    assert await _status(sessionmaker, payout_id) == "sent"


async def test_a_refund_and_a_press_at_once_never_end_in_a_quiet_payout(
    sessionmaker: async_sessionmaker,
) -> None:
    """Whoever is first, the report and the payout say the same."""
    for n in range(8):
        invoice_id = await _paid(sessionmaker, f"ch-{n}")
        payout_id = await _payout(sessionmaker, f"race-{n}")
        done, [report] = await asyncio.gather(
            _claim(sessionmaker, payout_id), _refund(sessionmaker, invoice_id, f"ch-{n}", 500)
        )
        assert await _status(sessionmaker, payout_id) == ("sent" if done else "new")
        assert ("Уже отправлено" in report) or not done
        assert ("ждёт вывод" in report) or done


async def test_a_handled_withdrawal_still_says_it_is_handled(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    invoice_id = await _paid(sessionmaker)
    payout_id = await _payout(sessionmaker, "held-1")
    await _refund(sessionmaker, invoice_id, "ch-1", 500)
    await admin.say("/admin")
    await admin.press_data(reject_button(payout_id))
    await admin.press_data(sent_button(payout_id))
    assert admin.alerts()[-1] == HANDLED and await _status(sessionmaker, payout_id) == "rejected"


async def test_a_payment_saved_as_refunded_already_stops_nothing(
    sessionmaker: async_sessionmaker,
) -> None:
    """A refund of a payment the shop never saw gave the player nothing: he may be paid."""
    payout_id = await _payout(sessionmaker, "free-1")
    [report] = await _refund(sessionmaker, 999, "ch-unknown", 500)
    assert "Такого платежа нет в базе" in report
    async with sessionmaker() as session:
        saved = await Uow(session).stars_payments.by_charge("ch-unknown")
    assert isinstance(saved, StarsPayment) and saved.status == "refunded"
    assert await _claim(sessionmaker, payout_id)
