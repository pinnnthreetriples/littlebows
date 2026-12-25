"""The daily comparison of the shop's Stars payments with Telegram's own list."""

import asyncio
import json
import time
from datetime import timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from shop_bot.services import payments_check
from shop_bot.services.stars_bot import POOL, PREVIOUS, SETTING
from shop_bot.services.stars_pool import Spare, dump
from tests.unit.payments_check_fakes import DAY, HOUR, MORNING, STARS_TOKEN, Shop, deal
from tests.unit.stars_fakes import PAYER, saved

SPARE, OLD = "3:spare", "4:old"
MINUTE = timedelta(minutes=1)


@pytest.fixture
def shop(sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch) -> Shop:
    return Shop(sessionmaker, monkeypatch)


async def test_a_lost_payment_is_told_once(shop: Shop) -> None:
    shop.telegram.lists[STARS_TOKEN] = [deal("known"), deal("lost")]
    await shop.saved("known")
    await shop.check()
    [message] = shop.told
    assert "расхождений — 1." in message
    assert f"160 ⭐ 25.12.2026 10:00, счёт inv-7, покупатель id {PAYER}, платёж lost" in message
    assert "known" not in message and STARS_TOKEN not in message
    await shop.check(DAY)
    await shop.check(DAY)
    assert len(shop.told) == 1
    assert len([offset for _, offset in shop.telegram.asked if offset == 0]) == 3


async def test_nothing_wrong_is_not_told(shop: Shop) -> None:
    shop.telegram.lists[STARS_TOKEN] = [
        deal("known"),
        deal("just now", 9 * MINUTE),
        deal("older than the window", payments_check.WINDOW + MINUTE),
        deal("lost and returned"),
        deal("lost and returned", 30 * MINUTE, refund=True),
        deal("known return", refund=True),
        deal("a gift", refund=True, kind="gift_purchase"),
        deal("paid media", kind="paid_media_payment"),
    ]
    await shop.saved("known")
    await shop.saved("known return", "refunded")
    await shop.check()
    assert shop.told == []


async def test_a_payment_of_the_last_minutes_is_told_the_next_day(shop: Shop) -> None:
    shop.telegram.lists[STARS_TOKEN] = [deal("late", 9 * MINUTE)]
    await shop.check()
    assert shop.told == []
    await shop.check(DAY)
    assert "платёж late" in shop.told[0]


async def test_a_refund_the_shop_missed_is_applied_and_told_once(shop: Shop) -> None:
    shop.telegram.lists[STARS_TOKEN] = [deal("back", 3 * HOUR), deal("back", refund=True)]
    await shop.saved("back")
    await shop.check()
    await shop.check(DAY)
    [message] = shop.told
    assert "Telegram вернул покупателю 160 XTR" in message and "платёж back" in message
    payment = await saved(shop.maker, "back")
    assert payment is not None and payment.status == "refunded"


async def test_a_refund_of_the_last_minutes_is_left_to_its_own_update(shop: Shop) -> None:
    shop.telegram.lists[STARS_TOKEN] = [
        deal("back", 3 * HOUR),
        deal("back", 9 * MINUTE, refund=True),
    ]
    await shop.saved("back")
    await shop.check()
    payment = await saved(shop.maker, "back")
    assert payment is not None and payment.status == "credited"


async def test_a_missed_refund_the_database_refuses_is_still_told(
    shop: Shop, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def nothing(*_: object) -> None: ...

    monkeypatch.setattr(payments_check, "stars_refunded", nothing)
    shop.telegram.lists[STARS_TOKEN] = [deal("back", 3 * HOUR), deal("back", refund=True)]
    await shop.saved("back")
    await shop.check()
    [message] = shop.told
    assert "Возврат не отмечен в базе: 160 ⭐" in message and "Платежа нет" not in message


async def test_every_page_is_read(shop: Shop) -> None:
    known = [deal(f"old{n}", payments_check.WINDOW + DAY) for n in range(230)]
    shop.telegram.lists[STARS_TOKEN] = [*known, deal("the newest")]
    await shop.check()
    assert shop.telegram.asked == [(STARS_TOKEN, n) for n in (0, 100, 200, 231)]
    assert "платёж the newest" in shop.told[0]


async def test_ten_are_told_at_once_and_the_rest_the_next_day(shop: Shop) -> None:
    shop.telegram.lists[STARS_TOKEN] = [deal(f"lost{n:02}") for n in range(12)]
    await shop.check()
    assert shop.told[0].count("•") == 10
    assert "расхождений — 12." in shop.told[0] and "…и ещё 2" in shop.told[0]
    await shop.check(DAY)
    assert shop.told[1].count("•") == 2 and "lost10" in shop.told[1] and "lost11" in shop.told[1]


async def test_a_revoked_bot_of_the_pool_does_not_stop_the_others(shop: Shop) -> None:
    rested = Spare("5:rested", filled_at=MORNING - payments_check.WINDOW - DAY)
    pool = [Spare("6:revoked"), Spare("not a token"), Spare(SPARE, filled_at=MORNING - DAY), rested]
    until = (MORNING - DAY).isoformat()
    await shop.set(POOL, dump(pool))
    # The same bot under its earlier token is not asked twice.
    replaced = [{"token": OLD, "until": until}, {"token": "3:earlier", "until": until}]
    await shop.set(PREVIOUS, json.dumps(replaced))
    shop.telegram.revoked.add("6:revoked")
    shop.telegram.lists |= {SPARE: [deal("at the spare")], OLD: [deal("at the replaced")]}
    await shop.check()
    [message] = shop.told
    assert "at the spare" in message and "at the replaced" in message
    assert {token for token, _ in shop.telegram.asked} == {STARS_TOKEN, "6:revoked", SPARE, OLD}
    asked = len(shop.telegram.asked)
    await shop.check(2 * HOUR)  # a dead token is no reason to try again
    assert len(shop.telegram.asked) == asked


async def test_a_failure_is_tried_again_but_not_within_the_hour(
    shop: Shop, caplog: pytest.LogCaptureFixture
) -> None:
    await shop.set(POOL, dump([Spare(SPARE)]))
    shop.telegram.lists |= {STARS_TOKEN: [deal("lost")], SPARE: [deal("found later")]}
    shop.telegram.down.add(SPARE)
    await shop.check()
    assert len(shop.told) == 1 and "платёж lost" in shop.told[0]
    assert "did not give its list" in caplog.text and SPARE not in caplog.text
    asked = len(shop.telegram.asked)
    await shop.check(59 * MINUTE)
    assert len(shop.telegram.asked) == asked
    shop.telegram.down.clear()
    await shop.check(MINUTE)
    assert len(shop.told) == 2 and "found later" in shop.told[1]
    assert "платёж lost" not in shop.told[1]


async def test_what_was_told_is_not_forgotten_while_its_bot_is_silent(shop: Shop) -> None:
    shop.telegram.lists[STARS_TOKEN] = [deal("lost")]
    await shop.check()
    shop.telegram.down.add(STARS_TOKEN)
    await shop.check(DAY)
    shop.telegram.down.clear()
    await shop.check(HOUR)
    assert len(shop.told) == 1


async def test_a_bot_that_answers_too_slowly_is_tried_again(
    shop: Shop, monkeypatch: pytest.MonkeyPatch
) -> None:
    shop.telegram.lists[STARS_TOKEN] = [deal("lost")]
    shop.telegram.while_asked = lambda: asyncio.sleep(60)
    with monkeypatch.context() as patch:
        patch.setattr(payments_check, "BOT_SECONDS", 0.01)
        await shop.check()
    assert shop.told == []
    shop.telegram.while_asked = None
    await shop.check(HOUR)
    assert len(shop.told) == 1


async def test_a_message_that_did_not_go_is_sent_later(
    shop: Shop, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def nobody(*_: object) -> bool:
        return False

    shop.telegram.lists[STARS_TOKEN] = [deal("lost")]
    with monkeypatch.context() as patch:
        patch.setattr(payments_check, "to_admins", nobody)
        await shop.check()
    await shop.check(HOUR)
    assert len(shop.told) == 1


async def test_it_runs_once_a_day_from_its_hour(shop: Shop) -> None:
    shop.now = MORNING - 2 * HOUR  # 09:00 of the shop
    await shop.check()
    assert shop.telegram.asked == []
    await shop.check(HOUR)
    assert len(shop.telegram.asked) == 1
    for _ in range(9):  # every check has a session of its own, as after a restart
        await shop.check(2 * HOUR)
    assert len(shop.telegram.asked) == 1
    await shop.check(6 * HOUR)
    assert len(shop.telegram.asked) == 2


async def test_it_waits_for_the_updates_that_came_while_the_bot_was_down(
    shop: Shop, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(payments_check, "STARTED", time.monotonic() - 9 * 60)
    await shop.check()
    assert shop.telegram.asked == []
    monkeypatch.setattr(payments_check, "STARTED", time.monotonic() - 10 * 60)
    await shop.check()
    assert len(shop.telegram.asked) == 1


async def test_no_connection_is_held_while_telegram_answers(
    shop: Shop, engine: AsyncEngine
) -> None:
    held: list[str] = []

    async def look() -> None:
        held.append(engine.pool.status())
        async with engine.begin() as other:  # and nobody waits for a write lock
            await other.execute(text("UPDATE users SET blocked = blocked"))

    shop.telegram.while_asked = look
    shop.telegram.lists[STARS_TOKEN] = [deal("lost")]
    await shop.check()
    assert len(held) == 2 and all("Current Checked out connections: 0" in h for h in held)


async def test_a_shop_without_a_stars_bot_asks_nobody(shop: Shop) -> None:
    shop.config = shop.config.model_copy(update={"stars_bot_token": None})
    await shop.check()
    assert shop.telegram.asked == [] and shop.told == []


async def test_the_bot_chosen_in_the_admin_panel_is_asked(shop: Shop) -> None:
    await shop.set(SETTING, SPARE)
    shop.telegram.lists[SPARE] = [deal("lost")]
    await shop.check()
    assert {token for token, _ in shop.telegram.asked} == {SPARE} and len(shop.told) == 1
