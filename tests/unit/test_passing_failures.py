"""What is given up for good after Telegram's «no» is not given up after a lost connection: a
message still to be deleted, an alert no admin has heard."""

from datetime import timedelta

import httpx
import pytest
import respx
from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError
from sqlalchemy import select

from shop_bot.db.models.newbie_pings import GONE, NewbiePing
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil, jobs, stars_paid, stars_pool
from shop_bot.services.lifetime import utc_now
from shop_bot.services.live_screen import SLOTS, take_over
from shop_bot.services.ping_cleanup import clear
from shop_bot.services.stars_bot import StarsBot
from tests.flaky_telegram import flaky, lost, server, wait
from tests.handlers.harness import ADMIN_ID
from tests.handlers.harness_calls import as_plain
from tests.unit.pings_fakes import NEWBIE, T0, newbie
from tests.unit.stars_fakes import CONFIG, OWNER, invoice, sent
from tests.unit.test_jobs import CONFIG as CRYPTO_CONFIG
from tests.unit.test_jobs import EMPTY, FakeCryptoBot, _crypto
from tests.unit.test_stars_pool import _setup

CHAT = 7_000_001  # nobody else's: the screens are kept for the whole run


@pytest.fixture(autouse=True)
def forget() -> None:
    for told in (fulfil._told, fulfil._alerted, jobs._unknown_alerted, stars_paid._alerted):
        told.clear()


def _refused(method) -> TelegramBadRequest:
    return TelegramBadRequest(method, "message can't be deleted")


def _alerts(bot, part: str) -> int:
    """How many messages with `part` the admin got."""
    calls = [c for c in bot.session.calls if getattr(c, "chat_id", None) == ADMIN_ID]
    return len([c for c in calls if part in as_plain(c).text])


@pytest.mark.parametrize("failure", [lost, server, wait])
async def test_a_newbies_message_is_deleted_the_next_time(uow: Uow, failure) -> None:
    await newbie(uow)
    uow.add(NewbiePing(user_id=NEWBIE, kind="no_luck", status="done", sent_at=T0, message_id=5))
    await uow.commit()
    bot, telegram = flaky()
    telegram.fail("Delete", failure, times=1)
    for left in (5, GONE):
        await clear(uow, bot, NEWBIE)
        await uow.commit()
        assert await uow.session.scalar(select(NewbiePing.message_id)) == left
    assert len(telegram.failed) == 1


@pytest.mark.parametrize("failure", [lost, server, wait])
async def test_an_old_screen_leaves_with_the_next_one(failure) -> None:
    bot, telegram = flaky()
    await SLOTS.keep(CHAT, [1])
    telegram.fail("Delete", failure, times=1)
    await take_over(bot, CHAT, 2)
    assert await SLOTS.ids(CHAT) == [2, 1]  # the screen first
    await take_over(bot, CHAT, 3)
    assert await SLOTS.ids(CHAT) == [3]
    assert [getattr(c, "message_id", None) for c in telegram.calls] == [2, 1]


async def test_an_old_screen_telegram_refuses_to_delete_is_forgotten() -> None:
    bot, telegram = flaky()
    await SLOTS.keep(CHAT, [1])
    telegram.fail("Delete", _refused)
    await take_over(bot, CHAT, 2)
    assert await SLOTS.ids(CHAT) == [2]


async def test_the_admins_hear_of_a_paid_invoice_not_given_once_telegram_is_back(
    sessionmaker,
) -> None:
    await invoice(sessionmaker, status="paid", count=99)  # more than there are
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    for failure in (lost, None, None):
        telegram.failure = failure
        async with sessionmaker() as session:
            await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert _alerts(bot, "не выдан") == 1


@pytest.mark.parametrize("failure", [lost, server, wait])
async def test_the_buyer_hears_of_a_paid_invoice_not_given_once_telegram_is_back(
    sessionmaker, failure
) -> None:
    await invoice(sessionmaker, status="paid", count=99)  # more than there are
    bot, telegram = flaky()
    telegram.fail("Send", failure)
    for now in (failure, failure, None, None):
        telegram.failure = now
        async with sessionmaker() as session:
            await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert telegram.failed.count(OWNER) == 2
    [text] = sent(bot, OWNER)
    assert text.startswith("Оплата получена, но выдать заказ сейчас не получилось")


async def test_a_buyer_who_blocked_the_bot_is_told_of_it_once(sessionmaker) -> None:
    await invoice(sessionmaker, status="paid", count=99)
    bot, telegram = flaky()
    telegram.fail("Send", lambda method: TelegramForbiddenError(method, "bot was blocked"))
    for _ in range(3):
        async with sessionmaker() as session:
            await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert telegram.failed.count(OWNER) == 1


async def test_a_message_to_the_buyer_that_breaks_does_not_keep_the_admins_waiting(
    sessionmaker, monkeypatch
) -> None:
    async def broken(*_args: object, **_values: object) -> bool:
        raise RuntimeError("a bug")

    await invoice(sessionmaker, status="paid", count=99)
    bot, _ = flaky()
    with monkeypatch.context() as patch:
        patch.setattr(fulfil, "to_client", broken)
        async with sessionmaker() as session:
            await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert _alerts(bot, "не выдан") == 1 and sent(bot, OWNER) == []
    async with sessionmaker() as session:  # the bug is fixed
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert _alerts(bot, "не выдан") == 1 and len(sent(bot, OWNER)) == 1


@respx.mock
async def test_the_admins_hear_of_an_unknown_invoice_once_telegram_is_back(sessionmaker) -> None:
    invoice_id = await _crypto(sessionmaker, hours_ago=5)
    FakeCryptoBot().broken[str(invoice_id)] = EMPTY
    assert isinstance(EMPTY, httpx.Response)
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    for failure in (lost, None, None):
        telegram.failure = failure
        async with sessionmaker() as session:
            await jobs.poll_crypto(Uow(session), bot, CRYPTO_CONFIG)
    assert _alerts(bot, "не знает счёт") == 1


async def test_the_admins_hear_of_a_stuck_payment_once_telegram_is_back(
    uow: Uow, monkeypatch
) -> None:
    async def stuck(*_args: object) -> bool:
        return False

    monkeypatch.setattr(stars_paid, "credit_saved", stuck)
    uow.add(
        StarsPayment(
            charge_id="c", payer_id=1, payload="p", currency="XTR",
            total_amount=1, status="new", received_at=utc_now() - timedelta(hours=1),
        )
    )  # fmt: skip
    await uow.commit()
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    for failure in (lost, None, None):
        telegram.failure = failure
        await stars_paid.settle_stars(uow, bot, CONFIG)
    assert _alerts(bot, "не обрабатывается") == 1


async def test_the_admins_hear_of_an_empty_pool_once_telegram_is_back(uow: Uow) -> None:
    await _setup(uow, 1000, [], paid=1000)
    shop, telegram = flaky()
    stars = StarsBot(bot=flaky()[0])
    telegram.fail("Send", lost)
    for failure in (lost, None, None):
        telegram.failure = failure
        await stars_pool.rotate(uow, stars, shop, CONFIG)
    assert _alerts(shop, "сменить его не на кого") == 1
