"""Abuse by an ordinary buyer: invoice flooding, button hammering, promo guessing, referrals."""

import re
from datetime import datetime
from itertools import count

import httpx
import pytest
import respx
from aiogram import Bot
from sqlalchemy import func, select

from shop_bot.config import Settings
from shop_bot.db.models.shop import PromoCode, TopUp
from shop_bot.keyboards.callbacks import AdmCb, AmountCb, SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.jobs import tick
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter

API = "https://orb.test"
FRIEND_ID = 2002


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        orbchain_api_key="key",
        orbchain_api_base=API,
    )


def _mock_orbchain(status: str = "waiting") -> tuple[respx.Route, respx.Route]:
    ids = count(1)

    def created(_request: httpx.Request) -> httpx.Response:
        n = next(ids)
        return httpx.Response(200, json={"data": {"track_id": f"t{n}", "payment_url": "https://p"}})

    create = respx.post(f"{API}/v1/payment/invoice").mock(side_effect=created)
    poll = respx.get(url__regex=rf"{re.escape(API)}/v1/payment/t\d+")
    poll.respond(json={"data": {"status": status}})
    return create, poll


async def _open_count(maker) -> int:
    async with maker() as session:
        stmt = select(func.count()).where(TopUp.user_id == USER_ID, TopUp.status == "pending")
        return int(await session.scalar(stmt) or 0)


@respx.mock
async def test_buyer_cannot_open_unlimited_invoices(
    bot: Bot, client: Chatter, sessionmaker, config: Settings
) -> None:
    create, poll = _mock_orbchain()
    await client.say("/start")
    for cents in (500, 1000, 2000):
        await client.press_data(AmountCb(cents=cents, method="crypto").pack())
    for _ in range(30):  # the same sum again shows the open invoice, no new one
        await client.press_data(AmountCb(cents=500, method="crypto").pack())
        assert "Счёт на $5" in client.text()
    await client.press_data(AmountCb(cents=5000, method="crypto").pack())
    assert "У вас есть неоплаченные счета:" in client.text()
    assert "✖️ Отменить все и создать на $50" in client.buttons()
    await tick(bot, sessionmaker, config)
    assert (await _open_count(sessionmaker), create.call_count, poll.call_count) == (3, 3, 3)


@respx.mock
async def test_stale_invoices_do_not_count_against_the_limit(client: Chatter, sessionmaker) -> None:
    create, _ = _mock_orbchain()
    await client.say("/start")
    async with sessionmaker() as session:
        session.add_all(
            TopUp(
                user_id=USER_ID, method="crypto", amount_cents=500, created_at=datetime(2020, 1, 1)
            )
            for _ in range(3)
        )
        await session.commit()
    await client.press_data(AmountCb(cents=500, method="crypto").pack())
    assert create.call_count == 1 and "Счёт на $5" in client.text()


@respx.mock
async def test_invoice_and_check_buttons_have_a_cooldown(
    client: Chatter, monkeypatch: pytest.MonkeyPatch
) -> None:
    create, poll = _mock_orbchain()
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    await client.say("/start")
    await client.press_data(AmountCb(cents=500, method="crypto").pack())
    await client.press_data(AmountCb(cents=1000, method="crypto").pack())
    assert create.call_count == 1 and client.alerts()[-1] == throttle.TOO_OFTEN
    check = SysCb(name="check_topup", arg=1).pack()
    await client.press_data(check)
    await client.press_data(check)
    assert poll.call_count == 1 and client.alerts()[-1] == throttle.TOO_OFTEN


async def _new_promo(admin: Chatter, sessionmaker) -> PromoCode:
    await admin.say("/admin")
    await admin.press_data(AdmCb(section="crud", action="add", value="promo").pack())
    async with sessionmaker() as session:
        promo = await session.scalar(select(PromoCode))
    assert promo is not None
    return promo


async def test_new_promo_code_starts_off_and_is_not_guessable(admin: Chatter, sessionmaker) -> None:
    promo = await _new_promo(admin, sessionmaker)
    assert not promo.active
    assert re.fullmatch(r"NEW[0-9A-F]{8}", promo.code)
    assert "⏸ Выключен" in admin.text() and "✅ Включить" in admin.buttons()


async def test_wrong_promo_codes_lock_the_input(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    promo = await _new_promo(admin, sessionmaker)
    await admin.press("✅ Включить")
    await client.say("/start")
    for n in range(5):
        await client.press_data(SysCb(name="promo").pack())
        await client.say(f"WRONG{n}")
    await client.press_data(SysCb(name="promo").pack())
    await client.say(promo.code)
    sent = [c.text or "" for c in client.session.calls if type(c).__name__ == "SendMessage"]
    assert "Слишком много неверных попыток. Попробуйте через 10 мин." in sent[-1]
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.promo_code is None


def test_promo_lock_is_lifted_after_its_time() -> None:
    for _ in range(5):
        throttle.failed("promo", 9)
    assert throttle.locked_for("promo", 9, 5, 600) > 0
    assert throttle.locked_for("promo", 9, 6, 600) == 0  # fewer failures than the limit
    assert throttle.locked_for("promo", 9, 5, 0) == 0  # the lock time is over
    assert throttle.locked_for("promo", 9, 5, 600) == 0  # and the failures are forgotten


@respx.mock
async def test_alt_account_topup_does_not_mint_money(
    dp, bot: Bot, client: Chatter, sessionmaker, config: Settings
) -> None:
    _mock_orbchain(status="paid")
    alt = Chatter(dp, bot, client.session, FRIEND_ID)
    await client.say("/start")
    await alt.say(f"/start ref{USER_ID}")  # the buyer's own second account
    await alt.press_data(AmountCb(cents=10_000, method="crypto").pack())
    await tick(bot, sessionmaker, config)
    async with sessionmaker() as session:
        uow = Uow(session)
        main, second = await uow.users.get(USER_ID), await uow.users.get(FRIEND_ID)
        assert main is not None and second is not None
        assert main.balance_cents + second.balance_cents == 10_000
