"""«💸 Выплаты звёзд» in «🍀 Зона удачи»: who waits for the stars, who got them, and «Отправил»."""

import asyncio

import pytest
from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts
from shop_bot.services.games.pay_out import ban_button, pay_out, reject_button, sent_button
from shop_bot.services.games.withdraw import enter
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import USER_ID, Chatter


async def _payout(maker: async_sessionmaker, amount: int, status: str, request_id: str) -> int:
    async with maker() as session:
        if await session.get(User, USER_ID) is None:
            session.add(User(id=USER_ID, first_name="Анна", username="anna"))
        payout = Payout(user_id=USER_ID, amount=amount, status=status, request_id=request_id)
        session.add(payout)
        await session.commit()
        return payout.id


async def _open(admin: Chatter, waiting: int) -> None:
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press(f"💸 Выплаты звёзд: ждут {waiting}")


async def test_the_list_shows_who_waits_and_who_got_it(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _payout(sessionmaker, 120, "new", "pay-req-00001")
    await _payout(sessionmaker, 300, "sent", "pay-req-00002")
    await _open(admin, 1)
    assert "⏳ Ждут отправки" in admin.text() and "@anna · ⭐ 120" in admin.text()
    assert "⭐ 300" not in admin.text()
    await admin.press("✅ Отправлены")
    assert "@anna · ⭐ 300" in admin.text() and "⭐ 120" not in admin.text()
    assert not any(b.startswith("✅ Отправил:") for b in admin.buttons())


async def test_a_button_marks_the_payout_sent(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    payout_id = await _payout(sessionmaker, 120, "new", "pay-req-00001")
    await admin.say("/admin")
    await admin.press_data(sent_button(payout_id))  # the button of the owner's message
    assert "Пока никого." in admin.text()
    async with sessionmaker() as session:
        row = await session.scalar(select(Payout))
    assert row is not None and row.status == "sent" and row.sent_at is not None
    await admin.press_data(sent_button(payout_id))  # pressed again: nothing changes
    async with sessionmaker() as session:
        again = await session.scalar(select(Payout))
    assert again is not None and again.sent_at == row.sent_at


async def test_a_player_cannot_press_it(client: Chatter, sessionmaker: async_sessionmaker) -> None:
    payout_id = await _payout(sessionmaker, 120, "new", "pay-req-00001")
    await client.say("/start")
    await client.press_data(sent_button(payout_id))
    async with sessionmaker() as session:
        row = await session.scalar(select(Payout))
    assert row is not None and row.status == "new"


async def test_parallel_claim_succeeds_once_and_repeat_shows_toast(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    payout_id = await _payout(sessionmaker, 150, "new", "pay-req-claim")

    async def try_claim() -> bool:
        async with sessionmaker() as session:
            uow = Uow(session)
            ok = await uow.wallet.claim_payout(payout_id, utc_now())
            if ok:
                await uow.commit()
            return ok

    results = await asyncio.gather(try_claim(), try_claim())
    assert sorted(results) == [False, True]
    async with sessionmaker() as session:
        row = await session.scalar(select(Payout))
    assert row is not None and row.status == "sent" and row.sent_at is not None

    await admin.say("/admin")
    await admin.press_data(sent_button(payout_id))
    assert admin.alerts()[-1] == "Эта выплата уже обработана другим админом."
    async with sessionmaker() as session:
        again = await session.scalar(select(Payout))
    assert again is not None and again.sent_at == row.sent_at


async def test_payouts_list_paginates_over_twenty(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=USER_ID, first_name="Анна", username="anna"))
        for idx in range(1, 26):
            session.add(
                Payout(user_id=USER_ID, amount=idx, status="new", request_id=f"pay-page-{idx:03d}")
            )
        await session.commit()
    await _open(admin, 25)
    assert "стр. 1/2" in admin.text()
    assert len([b for b in admin.buttons() if b.startswith("✅ Отправил:")]) == 20
    assert "➡️" in admin.buttons()
    await admin.press("➡️")
    assert "стр. 2/2" in admin.text()
    assert len([b for b in admin.buttons() if b.startswith("✅ Отправил:")]) == 5
    assert "⬅️" in admin.buttons()


async def test_pay_out_survives_admin_notify_error(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def boom(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("telegram unavailable")

    monkeypatch.setattr(admin_alerts, "send", boom)
    async with sessionmaker() as session:
        session.add(User(id=USER_ID, first_name="Анна", username="anna"))
        await session.commit()
    async with sessionmaker() as session:
        payout = await pay_out(Uow(session), bot, config, USER_ID, 77, "pay-req-boom")
    assert payout.status == "new" and payout.amount == 77
    async with sessionmaker() as session:
        saved = await session.scalar(select(Payout).where(Payout.request_id == "pay-req-boom"))
    assert saved is not None and saved.id == payout.id


async def test_admin_can_reject_and_refund_payout_notifying_player(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    payout_id = await _payout(sessionmaker, 250, "new", "rej-req-0001")
    await admin.say("/admin")
    await admin.press_data(reject_button(payout_id))
    assert admin.alerts()[-1] == "Выплата отклонена, звёзды возвращены"
    async with sessionmaker() as session:
        row = await session.get(Payout, payout_id)
        user = await session.get(User, USER_ID)
    assert row is not None and row.status == "rejected" and row.sent_at is not None
    assert user is not None and (user.game_stars, user.game_stars_out) == (250, 250)
    await admin.press("🚫 Отклонены")
    assert "@anna · ⭐ 250" in admin.text()


async def test_returned_stars_wait_for_the_room_with_a_key(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """The owner's rule (2026-12-25): «Вернуть ⭐» starts no window, the next entry with a key does."""
    payout_id = await _payout(sessionmaker, 600, "new", "rej-req-0002")
    await admin.say("/admin")
    await admin.press_data(reject_button(payout_id))
    now = utc_now()
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await session.get(User, USER_ID)
        assert user is not None and user.withdraw_started_at is None
        no_key = await enter(uow, USER_ID, now)
        assert (no_key["opened_now"], no_key["withdraw"]["state"]) == (False, "none")
        user.game_keys = 1
        await session.commit()
        with_key = await enter(uow, USER_ID, now)
    assert (with_key["opened_now"], with_key["withdraw"]["state"]) == (True, "run")
    assert with_key["withdraw"]["left"] == with_key["withdraw"]["days"] * 86400


async def _outcome(maker: async_sessionmaker, payout_id: int) -> tuple[str, bool, int]:
    async with maker() as session:
        row = await session.get(Payout, payout_id)
        user = await session.get(User, USER_ID)
    assert row is not None and user is not None
    return row.status, user.banned, user.game_stars


async def test_admin_can_reject_and_ban_without_refund_once_asked_again(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    payout_id = await _payout(sessionmaker, 300, "new", "ban-req-0001")
    await admin.say("/admin")
    await admin.press_data(ban_button(payout_id))
    assert "Точно отклонить и забанить?" in admin.text()
    assert "@anna" in admin.text() and "Сумма: ⭐ 300" in admin.text()
    assert "💳 Пополнил:" in admin.text()  # the dossier stays before the eyes
    assert await _outcome(sessionmaker, payout_id) == ("new", False, 0)
    await admin.press("Да, отклонить и забанить")
    assert admin.alerts()[-1] == "Выплата отклонена, аккаунт заблокирован"
    assert await _outcome(sessionmaker, payout_id) == ("rejected", True, 0)


async def test_no_brings_the_withdrawal_back_with_all_its_buttons(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    payout_id = await _payout(sessionmaker, 300, "new", "ban-req-0002")
    await admin.say("/admin")
    await admin.press_data(ban_button(payout_id))
    await admin.press("Нет")
    assert "Точно" not in admin.text() and "Сумма: ⭐ 300" in admin.text()
    assert admin.buttons()[:3] == ["✅ Отправил", "↩️ Вернуть ⭐", "⛔ Отклонить и бан"]
    assert await _outcome(sessionmaker, payout_id) == ("new", False, 0)
    await admin.press("↩️ Вернуть ⭐")
    assert await _outcome(sessionmaker, payout_id) == ("rejected", False, 300)


async def test_a_handled_withdrawal_is_not_asked_about(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    payout_id = await _payout(sessionmaker, 300, "new", "ban-req-0003")
    await admin.say("/admin")
    await admin.press_data(ban_button(payout_id))
    async with sessionmaker() as session:
        assert await Uow(session).wallet.claim_payout(payout_id, utc_now())
        await session.commit()
    for press in ("Да, отклонить и забанить", None):  # the open question; the old message
        await (admin.press(press) if press else admin.press_data(ban_button(payout_id)))
        assert admin.alerts()[-1] == "Эта выплата уже обработана другим админом."
        assert "Точно" not in admin.text()
    assert await _outcome(sessionmaker, payout_id) == ("sent", False, 0)


async def test_a_banned_player_is_marked_in_the_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _payout(sessionmaker, 120, "new", "pay-req-00001")
    async with sessionmaker() as session:
        await Uow(session).users.set_banned(USER_ID, True)
        await session.commit()
    await _open(admin, 1)
    assert "⛔ бан · @anna · ⭐ 120" in admin.text()
