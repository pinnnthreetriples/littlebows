"""Handler regression tests for PR #702 audit #4: late review payout screen and mid-poll ban."""

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.admin_alerts import AdminAlert
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.staff_view import stf
from shop_bot.handlers.user import pay as pay_handler
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.fulfil import check_crypto
from shop_bot.services.lifetime import utc_now
from shop_bot.services.staff.accounting import record_sale
from shop_bot.services.staff.attribution import attribute_entry
from tests.handlers.harness import USER_ID, Chatter

T0 = datetime(2026, 12, 1, 12, 0, 0)


async def test_admin_screen_after_two_payouts_and_late_review(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """P1.1 handler flow: two payout buttons + late review approve => $0.35 (not $1.85) on screen."""
    async with sessionmaker() as s:
        uow = Uow(s)
        s_a = await uow.staff.create("СотрА", rate_games_bps=5000)
        s_b = await uow.staff.create("СотрБ", rate_games_bps=5000)
        s_a.crypto_hold_hours = s_b.crypto_hold_hours = 0
        await uow.staff.create_link(s_a.id, "adm_a")
        await uow.staff.create_link(s_b.id, "adm_b")
        uow.add(User(id=9401, first_name="TwoPayoutBuyer"))
        await uow.flush()
        await attribute_entry(uow, 9401, "adm_a", is_new_user=True, channel="bot", now=T0)
        inv_a = Invoice(
            user_id=9401,
            kind="game_tries",
            item=1,
            method="cryptobot",
            status="paid",
            stars=0,
            cents=1000,
            paid_at=T0,
        )
        uow.add(inv_a)
        await uow.flush()
        await record_sale(uow, inv_a, now=T0)
        g_b = await web_guests.new_guest(uow, ref_code="adm_b")
        inv_b = Invoice(
            user_id=g_b,
            kind="game_tries",
            item=1,
            method="cryptobot",
            status="paid",
            stars=0,
            cents=1000,
            paid_at=T0 + timedelta(minutes=1),
        )
        uow.add(inv_b)
        await uow.flush()
        sale_b = await record_sale(uow, inv_b, now=T0 + timedelta(minutes=1))
        assert sale_b is not None
        assert await web_guests.merge(uow, g_b, 9401, user_is_new=False) is web_guests.Merged.MOVED
        p1 = Payout(user_id=9401, amount=800, request_id="btn_p1", status="new")
        p2 = Payout(user_id=9401, amount=400, request_id="btn_p2", status="new")
        uow.add(p1)
        uow.add(p2)
        await uow.commit()
        sa_id, sb_id, sale_b_id, p1_id, p2_id = s_a.id, s_b.id, sale_b.id, p1.id, p2.id

    await admin.press_data(adm("payouts", "sent", p1_id))
    await admin.press_data(adm("payouts", "sent", p2_id))
    await admin.press_data(stf("revok", sb_id, 1, str(sale_b_id)))
    await admin.press_data(stf("payall", sa_id))
    assert "$0.35" in admin.text() and "$1.85" not in admin.text()
    await admin.press("✅ Зафиксировать $0.35")
    async with sessionmaker() as s_chk:
        u_chk = Uow(s_chk)
        ba = await u_chk.staff_ledger.balances(sa_id, datetime(2027, 1, 1))
        bb = await u_chk.staff_ledger.balances(sb_id, datetime(2027, 1, 1))
        assert ba.available_micros == 0 and ba.paid_out_micros == 350_000
        assert bb.available_micros == 350_000


async def test_crypto_button_with_admin_ban_and_unban_mid_poll(
    client: Chatter, sessionmaker: async_sessionmaker, monkeypatch
) -> None:
    """P1.2 handler flow: banning buyer during pay_check HTTP poll flags sale and alerts admins."""
    async with sessionmaker() as s:
        uow = Uow(s)
        staff = await uow.staff.create("BanCheck", rate_games_bps=5000)
        staff.crypto_hold_hours = 1
        await uow.staff.create_link(staff.id, "ban_link")
        uow.add(User(id=USER_ID, first_name="MidBan"))
        await uow.flush()
        await attribute_entry(uow, USER_ID, "ban_link", is_new_user=True, channel="bot", now=T0)
        inv1 = Invoice(
            user_id=USER_ID,
            kind="game_tries",
            item=1,
            method="cryptobot",
            status="pending",
            stars=0,
            cents=1000,
            external_id="cb_ban_1",
        )
        inv2 = Invoice(
            user_id=USER_ID,
            kind="game_tries",
            item=1,
            method="cryptobot",
            status="pending",
            stars=0,
            cents=1000,
            external_id="cb_unban_2",
        )
        uow.add(inv1)
        uow.add(inv2)
        await uow.commit()
        staff_id, inv1_id, inv2_id = staff.id, inv1.id, inv2.id

    class _FlipBanProvider:
        can_cancel = False

        def __init__(self, target_banned: bool) -> None:
            self.target_banned = target_banned

        async def get_status(self, _ext_id: str) -> str:
            async with sessionmaker() as s_adm:
                u_adm = Uow(s_adm)
                user = await u_adm.users.get(USER_ID)
                assert user is not None
                user.banned = self.target_banned
                await u_adm.commit()
            return "paid"

    # Case 1: buyer is NOT banned when tapping «Проверить оплату», admin bans mid-HTTP call.
    monkeypatch.setattr(pay_handler, "provider", lambda _c, _m: _FlipBanProvider(True))
    await client.press_data(SysCb(name="pay_check", arg=inv1_id).pack())
    async with sessionmaker() as s_chk:
        u_chk = Uow(s_chk)
        sale1 = await u_chk.staff_ledger.sale_for_invoice(inv1_id)
        assert sale1 is not None and sale1.review_flag == "banned"
        bal = await u_chk.staff_ledger.balances(staff_id, utc_now() + timedelta(days=5))
        assert (bal.available_micros, bal.flagged_micros) == (0, 4_850_000)
        alerts = list((await s_chk.scalars(select(AdminAlert))).all())
        assert any(f"№{inv1_id}" in a.text for a in alerts)

    # Case 2: buyer IS banned in session cache, admin unbans mid-HTTP call -> clean sale, no flag.
    async with sessionmaker() as s2:
        u2 = Uow(s2)
        cached = await u2.users.get(USER_ID)
        assert cached is not None and cached.banned is True
        loaded_inv = await u2.invoices.get(inv2_id)
        assert loaded_inv is not None
        assert await check_crypto(u2, _FlipBanProvider(False), loaded_inv) == "paid"  # type: ignore[arg-type]
        # Repeat provider answer is a no-op.
        assert await check_crypto(u2, _FlipBanProvider(False), loaded_inv) is None  # type: ignore[arg-type]
    async with sessionmaker() as s_chk2:
        u_chk2 = Uow(s_chk2)
        sale2 = await u_chk2.staff_ledger.sale_for_invoice(inv2_id)
        assert sale2 is not None and sale2.review_flag == ""
        bal2 = await u_chk2.staff_ledger.balances(staff_id, utc_now() + timedelta(days=5))
        assert (bal2.available_micros, bal2.flagged_micros) == (4_850_000, 4_850_000)
