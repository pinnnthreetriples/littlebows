"""Handler regression tests for stale payout confirm, ambiguous TG bind, pagination, and webchat."""

from datetime import datetime

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.staff_view import stf
from shop_bot.repos.uow import Uow
from shop_bot.services.identity import GUEST_MIN
from shop_bot.services.staff.accounting import USD_MICROS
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
