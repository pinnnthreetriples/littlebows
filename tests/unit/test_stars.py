import pytest
from aiogram import Bot
from aiogram.types import SuccessfulPayment
from sqlalchemy.exc import OperationalError

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp, User
from shop_bot.handlers.admin.settings import BY_KEY, parse_option
from shop_bot.repos.uow import Uow
from shop_bot.services import stars
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import stars_for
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


@pytest.mark.parametrize(("raw", "saved"), [("0.013", "0.013"), ("0,02", "0.02"), (" 1 ", "1")])
def test_star_price_setting_accepts_positive_numbers(raw: str, saved: str) -> None:
    assert parse_option(BY_KEY["star_price_usd"], raw) == saved


@pytest.mark.parametrize("raw", ["0", "-0.01", "abc", "", "nan", "inf"])
def test_star_price_setting_rejects_the_rest(raw: str) -> None:
    with pytest.raises(Notice):
        parse_option(BY_KEY["star_price_usd"], raw)


async def test_failed_stars_credit_still_alerts_admins(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    uow.add(User(id=77))
    await uow.flush()
    topup = await uow.topups.add(TopUp(user_id=77, method="stars", amount_cents=1000, stars=770))
    await uow.commit()

    async def locked(*_args: object, **_kwargs: object) -> None:
        raise OperationalError("UPDATE topups", {}, Exception("database is locked"))

    monkeypatch.setattr(stars, "credit", locked)
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    config = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}))
    reply = await stars.stars_paid(uow, bot, config, _payment(f"topup-{topup.id}", "charge-9"))
    assert "не удалось" in reply
    assert isinstance(bot.session, RecordingSession)
    alerts = [c.text for c in bot.session.calls if type(c).__name__ == "SendMessage"]
    assert any("charge-9" in (t or "") for t in alerts), alerts


def _payment(payload: str, charge_id: str) -> SuccessfulPayment:
    return SuccessfulPayment(
        currency="XTR",
        total_amount=770,
        invoice_payload=payload,
        telegram_payment_charge_id=charge_id,
        provider_payment_charge_id="",
    )
