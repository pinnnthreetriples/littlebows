"""Handler regression tests for stale payout confirm, ambiguous TG bind, pagination, and webchat."""

from datetime import datetime

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.staff_view import stf
from shop_bot.repos import staff_reports
from shop_bot.repos.uow import Uow
from shop_bot.services.identity import GUEST_MIN
from shop_bot.services.staff.accounting import USD_MICROS, record_sale
from shop_bot.services.staff.attribution import attribute_entry
from shop_bot.services.staff.payouts import manual_adjust
from shop_bot.services.web_scope import WEB_USER
from tests.handlers.harness import USER_ID, Chatter

T0 = datetime(2026, 12, 1, 12, 0, 0)


async def test_stale_payout_ambiguous_tg_links_pagination_and_webchat_block(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        staff = await uow.staff.create("Дима", rate_shop_bps=5000, telegram_id=USER_ID)
        for i in range(26):
            await uow.staff.create_link(staff.id, f"dima_{i:02d}", f"Cam {i}")
        await manual_adjust(uow, staff.id, 10 * USD_MICROS, "init", now=T0)
        uow.add(User(id=7005, username="dupname", first_name="One"))
        uow.add(User(id=7006, username="DUPNAME", first_name="Two"))
        await uow.commit()
        staff_id = staff.id
    # P1.4: Owner sees $10 confirm, +$5 arrives concurrently, stale button re-prompts $15.
    await admin.press_data(stf("payall", staff_id))
    stale_cb = admin.callback_for("✅ Зафиксировать $10.00")
    async with sessionmaker() as session:
        uow = Uow(session)
        await manual_adjust(uow, staff_id, 5 * USD_MICROS, "late", now=T0)
        await uow.commit()
    await admin.press_data(stale_cb)
    assert "Баланс изменился" in admin.text() and "$15.00" in admin.text()
    # P1.6: Ambiguous @username and guest ID are refused on TG binding.
    await admin.press_data(stf("tg", staff_id))
    await admin.say("@dupname")
    assert "несколько аккаунтов" in admin.text().lower()
    await admin.say(str(GUEST_MIN + 5))
    assert "диапазон" in admin.text().lower()
    # P2.6: 26 links in /staff paginate cleanly under Telegram's 4096-char limit.
    await client.say("/staff")
    await client.press("🔗 Мои ссылки")
    assert len(client.text()) < 4096 and "стр. 1/6" in client.text()
    # Webchat /staff refusal check.
    tok = WEB_USER.set(USER_ID)
    try:
        await client.say("/staff")
    finally:
        WEB_USER.reset(tok)
    assert "только в Telegram" in client.text()


async def test_normal_payout_button_deducts_and_subcent_confirm_matches_db(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker, monkeypatch
) -> None:
    """Critical #1 (normal «Отправил» button deducts), sub-cent confirm precision, CSV truncation."""
    async with sessionmaker() as session:
        uow = Uow(session)
        staff = await uow.staff.create("Гейм", rate_games_bps=5000, telegram_id=USER_ID)
        staff.stars_hold_days = 0
        await uow.staff.create_link(staff.id, "game_btn")
        uow.add(User(id=8801, first_name="Gamer"))
        await uow.flush()
        await attribute_entry(uow, 8801, "game_btn", is_new_user=True, channel="bot", now=T0)
        inv = Invoice(
            user_id=8801,
            kind="game_tries",
            item=1,
            method="stars",
            status="paid",
            stars=1000,
            cents=0,
            paid_at=T0,
        )
        uow.add(inv)
        await uow.flush()
        await record_sale(uow, inv, now=T0)
        payout = Payout(user_id=8801, amount=500, request_id="normal_btn", status="new")
        uow.add(payout)
        await uow.commit()
        staff_id, payout_id = staff.id, payout.id
    # Critical #1: pressing normal «✅ Отправил» deducts $3.75 from $6.50 -> $2.75!
    await admin.press_data(adm("payouts", "sent", payout_id))
    async with sessionmaker() as session:
        uow = Uow(session)
        bal = await uow.staff_ledger.balances(staff_id, datetime(2027, 1, 1))
        assert bal.available_micros == 2_750_000
        # Add sub-cent micros (+$0.006500 -> total $2.756500) to test exact confirmation display:
        await manual_adjust(uow, staff_id, 6_500, "subcent", now=T0)
        await uow.commit()
    await admin.press_data(stf("payall", staff_id))
    assert "$2.756500" in admin.text()
    await admin.press("✅ Зафиксировать $2.756500")
    assert "$2.756500" in admin.text()
    async with sessionmaker() as session:
        bal2 = await Uow(session).staff_ledger.balances(staff_id, datetime(2027, 1, 1))
        assert bal2.available_micros == 0 and bal2.paid_out_micros == 2_756_500
    # CSV truncation warning appears when entries exceed limit:
    monkeypatch.setattr(staff_reports, "CSV_LIMIT", 1)
    orig = staff_reports.StaffReportsRepo.entries_for_csv

    async def small_limit(self, sid: int, *, since=None, limit: int = 1):
        return await orig(self, sid, since=since, limit=min(limit, 1))

    monkeypatch.setattr(staff_reports.StaffReportsRepo, "entries_for_csv", small_limit)
    await admin.press_data(stf("csv", staff_id, value="all"))
    assert "Показаны последние 1" in admin.text()
    await client.say("/staff")
    await client.press("Всё время")
    await client.press("📄 Скачать CSV")
    assert "ограничена 1" in client.text()
