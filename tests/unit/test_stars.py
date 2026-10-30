from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.types import SuccessfulPayment
from sqlalchemy import update
from sqlalchemy.exc import OperationalError

from shop_bot.config import Settings
from shop_bot.db.models.shop import StarsPayment, TopUp, User
from shop_bot.handlers.admin.settings import BY_KEY, parse_option
from shop_bot.repos.uow import Uow
from shop_bot.services import stars_paid
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import stars_for, stars_value
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession


@pytest.mark.parametrize(
    ("cents", "price", "stars"),
    [
        (1000, "0.013", 770),  # 769.23 rounds up
        (130, "0.013", 100),  # exact, no float drift to 101
        (1000, "0.1", 100),
        (1, "0.013", 1),
        (1, "5", 1),  # never less than one star
        (100_000, "0.0137", 72_993),
    ],
)
def test_stars_round_up_exactly(cents: int, price: str, stars: int) -> None:
    assert stars_for(cents, price) == stars


@pytest.mark.parametrize(
    ("stars", "price", "cents"),
    [
        (770, "0.013", 1001),  # 10.01 exactly
        (77, "0.013", 100),  # 100.1 rounds down
        (1, "0.013", 1),
        (1, "0.001", 0),  # never rounds up to a cent the stars did not bring
        (72_992, "0.0137", 99_999),  # 999.9904 dollars
    ],
)
def test_stars_value_rounds_down_exactly(stars: int, price: str, cents: int) -> None:
    assert stars_value(stars, price) == cents


@pytest.mark.parametrize(
    ("raw", "saved"),
    [("0.013", "0.013"), ("0,02", "0.02"), (" 0.05 ", "0.05"), ("0.005", "0.005")],
)
def test_star_price_setting_accepts_real_prices(raw: str, saved: str) -> None:
    assert parse_option(BY_KEY["star_price_usd"], raw) == saved


@pytest.mark.parametrize(
    "raw", ["0", "-0.01", "abc", "", "nan", "inf", "1", "13", "0.13", "0.0013", "0.051"]
)
def test_star_price_setting_rejects_the_rest(raw: str) -> None:
    with pytest.raises(Notice):
        parse_option(BY_KEY["star_price_usd"], raw)


def _locked() -> OperationalError:
    return OperationalError("UPDATE topups", {}, Exception("database is locked"))


def _alerts(bot: Bot) -> list[str]:
    assert isinstance(bot.session, RecordingSession)
    return [c.text or "" for c in bot.session.calls if type(c).__name__ == "SendMessage"]


async def _paid_topup(uow: Uow) -> TopUp:
    uow.add(User(id=77))
    await uow.flush()
    topup = await uow.topups.add(TopUp(user_id=77, method="stars", amount_cents=1000, stars=770))
    await uow.commit()
    return topup


async def _balance(uow: Uow) -> int:
    user = await uow.users.get(77)
    assert user is not None
    await uow.refresh(user)
    return user.balance_cents


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}))


@pytest.fixture(autouse=True)
def quick_retries(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(stars_paid, "RETRY_DELAYS", (0.0, 0.0))
    monkeypatch.setattr(stars_paid, "_unsaved", {})
    monkeypatch.setattr(stars_paid, "_alerted", set())


async def test_unsaved_stars_payment_alerts_admins_and_is_saved_by_the_job(
    uow: Uow, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    topup = await _paid_topup(uow)
    real_save, broken = stars_paid.save, {"on": True}

    async def flaky_save(*args: Any) -> Any:
        if broken["on"]:
            raise _locked()
        return await real_save(*args)

    monkeypatch.setattr(stars_paid, "save", flaky_save)
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    payment = _payment(f"topup-{topup.id}", "charge-9")
    reply = await stars_paid.stars_paid(uow, bot, config, payment, 77)
    assert reply == stars_paid.SOON_REPLY
    assert any("charge-9" in t and "77" in t for t in _alerts(bot)), _alerts(bot)
    assert await _balance(uow) == 0
    broken["on"] = False  # the database is back: the job saves the payment and credits it
    await stars_paid.settle_stars(uow, bot, config)
    assert await _balance(uow) == 1000
    assert (await uow.topups.get(topup.id)).stars_charge_id == "charge-9"  # type: ignore[union-attr]
    await stars_paid.settle_stars(uow, bot, config)  # and nothing is credited twice
    assert await _balance(uow) == 1000


async def test_failed_stars_credit_is_retried_and_a_stuck_one_alerts_admins(
    uow: Uow, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    topup = await _paid_topup(uow)
    real_settle = stars_paid.settle

    async def locked(*_args: object, **_kwargs: object) -> None:
        raise _locked()

    monkeypatch.setattr(stars_paid, "settle", locked)
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    payment = _payment(f"topup-{topup.id}", "charge-9")
    reply = await stars_paid.stars_paid(uow, bot, config, payment, 77)
    assert reply == stars_paid.SOON_REPLY and await _balance(uow) == 0
    saved = await uow.stars_payments.by_charge("charge-9")
    assert saved is not None and saved.status == "new"  # kept for the job, not lost
    payment_id = saved.id
    stale = datetime.now(UTC).replace(tzinfo=None) - stars_paid.STUCK_AFTER - timedelta(minutes=1)
    await uow.session.execute(update(StarsPayment).values(received_at=stale))
    await uow.commit()
    await stars_paid.settle_stars(uow, bot, config)
    await stars_paid.settle_stars(uow, bot, config)
    stuck = [t for t in _alerts(bot) if f"№{payment_id}" in t and "не зачисляется" in t]
    assert len(stuck) == 1  # told once, however many ticks it stays stuck
    monkeypatch.setattr(stars_paid, "settle", real_settle)
    await stars_paid.settle_stars(uow, bot, config)
    assert await _balance(uow) == 1000


def _payment(payload: str, charge_id: str) -> SuccessfulPayment:
    return SuccessfulPayment(
        currency="XTR",
        total_amount=770,
        invoice_payload=payload,
        telegram_payment_charge_id=charge_id,
        provider_payment_charge_id="",
    )
