"""Current payout limits and cash are lifetime figures. Only behaviour uses the selected dates."""

from datetime import timedelta

import pytest
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine

from shop_bot.db.models.room import Payout, StarMove, TryKeyMove
from shop_bot.db.models.shop import StarsPayment, User
from shop_bot.repos.finance import Revenue
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games import tries, tries_for_stars, withdraw
from shop_bot.services.games.finance_summary import margins, summary
from shop_bot.services.games.reels import fund
from shop_bot.services.lifetime import utc_now
from tests.reels_setup import NOW, USER, pack, past
from tests.unit.stars_fakes import CONFIG, recording_bot

ADMIN = 991
SPAN = Span(without=frozenset({ADMIN}))


def test_only_game_cash_pays_out_and_zero_sales_have_no_margin() -> None:
    assert margins(Revenue(video_stars_in=100), 50, 0, 0).actual is None
    seen = margins(Revenue(stars_in=1000, recent_stars_21d=500), 100, 300, 50)
    assert seen.gross_usd == 13
    assert seen.risk_usd == pytest.approx(0.88)
    assert seen.actual == pytest.approx(1 - 1.5 / 13)
    assert seen.stress == pytest.approx(1 - 6.88 / 13)


async def test_empty_and_crypto_only(uow: Uow) -> None:
    empty = await summary(uow, SPAN, NOW)
    assert empty.pending == empty.l_now == empty.l_max == 0
    assert empty.margin.stress is empty.strategy.immediate is None
    uow.add(User(id=USER))
    uow.add(User(id=ADMIN))
    await uow.flush()
    crypto = pack(5, 121)
    crypto.method, crypto.cents = "cryptobot", 219
    video = pack(1, 80)
    video.kind = "premium"
    shop = pack(1, 250)
    shop.kind, shop.method, shop.cents = "video", "cryptobot", 321
    for invoice in (crypto, video, shop, pack(100, 2200, user_id=ADMIN)):
        uow.add(invoice)
    uow.add(Payout(user_id=ADMIN, amount=501, status="sent", request_id="admin"))
    uow.add(Payout(user_id=USER, amount=500, status="rejected", request_id="no"))
    await uow.commit()
    report = await summary(uow, SPAN, NOW + timedelta(days=1))
    assert report.revenue == Revenue(0, 121, 219, 80, 250, 321, 80)
    assert report.margin.gross_usd == 2.19
    assert (report.sent, report.l_now, report.l_max) == (0, 0, 60)
    assert report.strategy.requests == 0


async def test_real_partial_then_full_with_reinvestment(uow: Uow) -> None:
    uow.add(User(id=USER))
    invoice = pack(2, 2000)
    await uow.flush()
    await uow.invoices.add(invoice)
    await tries.deliver(uow, invoice)
    await uow.wallet.change(USER, 1000, "win")
    await uow.commit()
    await past(uow)
    await uow.users.take_try(USER, kind="play", ref=1)
    await uow.commit()
    bot = recording_bot()
    first = await withdraw.withdraw(uow, bot, CONFIG, USER, "one", utc_now())
    assert (first["amount"], first["stars_out"]) == (500, 500)
    report = await summary(uow, SPAN, utc_now())
    assert (report.pending, report.l_now, report.l_max) == (500, 500, 1000)
    assert report.strategy.immediate == report.strategy.partial == 1
    assert report.strategy.repeat == 0
    await past(uow)
    await uow.users.take_try(USER, kind="play", ref=2)
    await uow.commit()
    report = await summary(uow, SPAN, utc_now())
    assert (report.pending, report.l_now, report.l_max) == (500, 1000, 1000)
    await withdraw.withdraw(uow, bot, CONFIG, USER, "two", utc_now())
    await uow.wallet.claim_payout(1, utc_now())
    await uow.wallet.change(USER, 25, "win")
    await tries_for_stars.buy(uow, USER, 1, 25, "again", pause=False)
    report = await summary(uow, SPAN, utc_now())
    assert (report.sent, report.pending, report.l_now, report.l_max) == (500, 500, 500, 500)
    s = report.strategy
    assert s.immediate == s.end_of_pack == s.partial == s.full == 0.5
    assert s.mean_remainder == 500 and s.mean_fraction == 0.25 and s.repeat == 1
    assert report.revenue.stars_in == 2000
    assert (await summary(uow, Span(until=NOW), utc_now())).strategy.requests == 0


@pytest.mark.parametrize("before", [True, False])
async def test_chargeback_and_sent_payout(uow: Uow, before: bool) -> None:
    uow.add(User(id=USER))
    await uow.flush()
    inv = pack(100, 2250)
    inv.stars_charge_id = "back"
    uow.add(inv)
    uow.add(
        StarsPayment(
            charge_id="back",
            payload="x",
            currency="XTR",
            total_amount=2250,
            status="refunded",
            refunded_at=NOW + timedelta(hours=1 if before else 3),
        )
    )
    uow.add(
        Payout(
            user_id=USER,
            amount=500,
            status="sent",
            sent_at=NOW + timedelta(hours=2),
            request_id="sent",
        )
    )
    await uow.commit()
    report = await summary(uow, SPAN, NOW + timedelta(days=1))
    assert report.early_losses == (0 if before else 500)
    assert report.refunded_stars == 2250 and report.revenue == Revenue()
    assert report.l_max == report.l_now == 0 and report.sent == 500


async def test_no_multiplier_only_valid_deposits_and_topup_once(uow: Uow) -> None:
    await uow.settings.set("withdraw_wager_x", "0")
    for uid in (USER, 2, ADMIN):
        uow.add(User(id=uid, game_stars=700, game_stars_out=700))
    await uow.flush()
    top = pack(100, 100)
    top.kind = "game_stars"
    await uow.invoices.add(top)
    await uow.wallet.change(USER, 100, "topup", top.id)
    uow.add(Payout(user_id=USER, amount=500, status="new", request_id="wait"))
    await uow.commit()
    report = await summary(uow, SPAN, NOW + timedelta(days=22))
    assert report.revenue.stars_in == 100 and not report.revenue.recent_stars_21d
    assert (report.l_now, report.l_max) == (1200, 1900)
    await uow.settings.set("withdraw_require_deposit", "0")
    assert (await summary(uow, SPAN, NOW)).l_now == 1900
    await uow.settings.set("withdraw_wager_x", "2")
    assert (await summary(uow, SPAN, NOW)).l_max == 50


async def test_legacy_ledgers_ignore_later_spends(uow: Uow) -> None:
    uow.add(User(id=USER))
    await uow.flush()
    uow.add(pack(5, 1200))
    for kind, n in [("topup", 100), ("win", 800), ("tries", -200), ("withdraw", -500)]:
        uow.add(StarMove(user_id=USER, kind=kind, amount=n, created_at=NOW))
    uow.add(TryKeyMove(user_id=USER, kind="buy", what="bought", amount=5, created_at=NOW))
    uow.add(Payout(user_id=USER, amount=500, status="new", request_id="old", created_at=NOW))
    later = NOW + timedelta(hours=1)
    uow.add(TryKeyMove(user_id=USER, kind="play", what="bought", amount=-5, created_at=later))
    uow.add(TryKeyMove(user_id=USER, kind="stars", what="bought", amount=1, created_at=later))
    await uow.commit()
    s = (await summary(uow, SPAN, later)).strategy
    assert s.mean_fraction == 500 / 1300 and s.mean_remainder == 200
    assert s.immediate == s.repeat == 1


async def test_reporting_fund_tracks_refunds_and_excludes_admin_history(uow: Uow) -> None:
    uow.add(User(id=USER))
    uow.add(User(id=ADMIN))
    await uow.settings.set("reels_fund_pct", "50")
    await uow.commit()
    spin = await past(uow, "stars", 100, cost=120, returned=20)
    await past(uow, cost=200, user_id=ADMIN)
    await past(uow, cost=80, admin=True)
    await past(uow, "stars", 25, source="free")
    assert await fund.raw(uow) == await fund.raw(uow, frozenset()) == 70
    await uow.reels.spins.give_back(USER, 200)
    await uow.commit()
    reels = (await summary(uow, SPAN, NOW)).reels
    assert (reels.raw, reels.fund, reels.jackpot_open) == (-90, 0, False)
    assert reels.free_rtp <= 0.25 and reels.paid_rtp <= 0.85
    await uow.delete(spin)
    await uow.commit()
    assert await fund.raw(uow, SPAN.without) == 0


async def test_more_candidates_do_not_add_queries(uow: Uow, engine: AsyncEngine) -> None:
    queries = []

    def count(*args: object) -> None:
        queries.append(args[2])

    event.listen(engine.sync_engine, "before_cursor_execute", count)

    async def run(start: int, end: int) -> int:
        for uid in range(start, end):
            uow.add(User(id=uid, game_stars=500, game_stars_out=500))
            await uow.flush()
            uow.add(pack(1, 1001, user_id=uid))
            await past(uow, user_id=uid)
        queries.clear()
        report = await summary(uow, SPAN, NOW)
        assert report.l_now == report.l_max == (end - 1) * 500
        return len(queries)

    assert await run(1, 2) == await run(2, 15)
