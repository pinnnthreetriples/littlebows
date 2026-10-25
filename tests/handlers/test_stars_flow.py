from collections.abc import AsyncIterator
from datetime import datetime, timedelta

import pytest
import respx
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp
from shop_bot.main import build_dispatcher, build_stars_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import tick
from tests.handlers.harness import (
    ADMIN_ID,
    INVOICE_LINK,
    TEST_TOKEN,
    USER_ID,
    Chatter,
    RecordingSession,
)

STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token
FRIEND_ID = 2002


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        stars_bot_token=STARS_TOKEN,
    )


@pytest.fixture
async def stars_bot() -> AsyncIterator[Bot]:
    bot = Bot(STARS_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def dp(config: Settings, sessionmaker: async_sessionmaker, stars_bot: Bot):
    return build_dispatcher(config, sessionmaker, stars_bot)


@pytest.fixture
def payer(config: Settings, sessionmaker: async_sessionmaker, bot: Bot, stars_bot: Bot) -> Chatter:
    """The buyer as the stars bot sees them; its dispatcher notifies through the shop bot."""
    assert isinstance(stars_bot.session, RecordingSession)
    stars_dp = build_stars_dispatcher(config, sessionmaker, bot)
    return Chatter(stars_dp, stars_bot, stars_bot.session, USER_ID)


async def _set(maker: async_sessionmaker, **values: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        for key, value in values.items():
            await uow.settings.set(key, value)
        await uow.commit()


async def _topup(maker: async_sessionmaker, topup_id: int) -> TopUp:
    async with maker() as session:
        topup = await Uow(session).topups.get(topup_id)
        assert topup is not None
        return topup


async def _balance(maker: async_sessionmaker, user_id: int) -> tuple[int, int]:
    async with maker() as session:
        user = await Uow(session).users.get(user_id)
        assert user is not None
        return user.balance_cents, user.ref_earned_cents


def _sent(chatter: Chatter, chat_id: int) -> list[str]:
    calls = chatter.session.calls
    return [
        c.text or "" for c in calls if type(c).__name__ == "SendMessage" and c.chat_id == chat_id
    ]


def _checkouts(payer: Chatter) -> list[tuple[bool, str | None]]:
    calls = payer.session.calls
    return [(c.ok, c.error_message) for c in calls if type(c).__name__ == "AnswerPreCheckoutQuery"]


async def _choose_stars(chatter: Chatter) -> None:
    await chatter.say("/start")
    await chatter.press("👤 Профиль")
    await chatter.press("💳 Пополнить баланс")
    await chatter.press("⭐ Звёзды")


async def _invoice(client: Chatter, amount: str = "$10 ") -> None:
    await _choose_stars(client)
    await client.press(amount)


async def test_invoice_link_is_issued_by_the_stars_bot(
    client: Chatter, payer: Chatter, sessionmaker
) -> None:
    await _set(sessionmaker, usd_rate_manual="100")
    await _invoice(client)
    assert "Счёт на $10 (≈ 1 000 ₽) — 770 ⭐" in client.text()
    links = [c for c in payer.session.calls if type(c).__name__ == "CreateInvoiceLink"]
    assert len(links) == 1 and links[0].currency == "XTR" and links[0].provider_token is None
    assert links[0].payload == "topup-1" and [p.amount for p in links[0].prices] == [770]
    assert not any(type(c).__name__ == "CreateInvoiceLink" for c in client.session.calls)
    pay = client.markup().inline_keyboard[0][0]
    assert pay.url == INVOICE_LINK
    topup = await _topup(sessionmaker, 1)
    assert (topup.method, topup.stars, topup.external_id) == ("stars", 770, "stars:1")
    await client.press("🔄 Проверить оплату")
    assert any("ещё не поступила" in a for a in client.alerts())


async def test_pre_checkout_accepts_only_the_exact_pending_invoice(
    client: Chatter, payer: Chatter
) -> None:
    await _invoice(client)
    await payer.pre_checkout("topup-1", 769)
    await payer.pre_checkout("topup-1", 770, currency="USD")
    await payer.pre_checkout("topup-999", 770)
    await payer.pre_checkout("hello", 770)
    await payer.pre_checkout("topup-1", 770)
    answers = _checkouts(payer)
    assert [ok for ok, _ in answers] == [False, False, False, False, True]
    assert all(error for _, error in answers[:4]) and answers[4][1] is None
    await payer.pay_stars("topup-1", 770, "charge-1")
    await payer.pre_checkout("topup-1", 770)
    ok, error = _checkouts(payer)[-1]
    assert not ok and error is not None and "уже оплачен" in error


async def test_payment_credits_once_and_notifies(
    dp, bot: Bot, client: Chatter, payer: Chatter, sessionmaker
) -> None:
    await _set(sessionmaker, usd_rate_manual="100")
    await client.say("/start")
    friend = Chatter(dp, bot, client.session, FRIEND_ID)
    await friend.say(f"/start ref{USER_ID}")
    await _invoice(friend)
    friend_payer = Chatter(payer.dp, payer.bot, payer.session, FRIEND_ID)
    await friend_payer.pay_stars("topup-1", 770, "charge-1")
    await friend_payer.pay_stars("topup-1", 770, "charge-1")  # Telegram re-sent the update
    assert await _balance(sessionmaker, FRIEND_ID) == (1000, 0)
    assert await _balance(sessionmaker, USER_ID) == (0, 0)  # referrers earn on purchases
    assert (await _topup(sessionmaker, 1)).stars_charge_id == "charge-1"
    assert _sent(friend, FRIEND_ID).count("✅ Баланс пополнен на $10 (≈ 1 000 ₽).") == 1
    assert sum("💰 Пополнение $10" in t for t in _sent(client, ADMIN_ID)) == 1
    assert not any("начислено" in t for t in _sent(client, USER_ID))
    assert _sent(payer, FRIEND_ID) == ["Оплата получена, баланс пополнен в магазине."] * 2
    await friend.press("🔄 Проверить оплату")
    assert any("уже оплачен" in a for a in friend.alerts())


async def test_second_payment_for_a_paid_invoice_is_credited_too(
    client: Chatter, payer: Chatter, sessionmaker
) -> None:
    await _invoice(client)
    await payer.pay_stars("topup-1", 770, "charge-1")
    await payer.pay_stars("topup-1", 770, "charge-2")
    assert (await _balance(sessionmaker, USER_ID))[0] == 2000
    admins = _sent(client, ADMIN_ID)
    assert any("закрытому счёту №1" in t and "charge-2" in t for t in admins)
    assert not any("Верните" in t or "свяжется" in t for t in admins + _sent(payer, USER_ID))
    assert _sent(payer, USER_ID)[-1] == "Оплата получена, баланс пополнен в магазине."


async def test_payment_that_does_not_match_the_invoice_is_credited_by_its_stars(
    client: Chatter, payer: Chatter, sessionmaker
) -> None:
    await _invoice(client)
    await payer.pay_stars("topup-1", 385, "charge-1")
    assert (await _balance(sessionmaker, USER_ID))[0] == 500  # half the stars, half the dollars
    assert (await _topup(sessionmaker, 1)).status == "pending"
    assert any("другой суммой" in t and "charge-1" in t for t in _sent(client, ADMIN_ID))
    assert _sent(payer, USER_ID)[-1] == "Оплата получена, баланс пополнен в магазине."


async def test_pre_checkout_refuses_foreign_and_cancelled_invoices(
    client: Chatter, payer: Chatter, sessionmaker
) -> None:
    await _invoice(client)
    stranger = Chatter(payer.dp, payer.bot, payer.session, FRIEND_ID)
    await stranger.pre_checkout("topup-1", 770)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.topups.release(1, "cancelled")
        await uow.commit()
    await payer.pre_checkout("topup-1", 770)
    answers = _checkouts(payer)
    assert [ok for ok, _ in answers] == [False, False]
    assert "не найден" in (answers[0][1] or "") and "закрыт" in (answers[1][1] or "")
    await payer.pay_stars("topup-1", 770, "charge-1")  # paid anyway, in a race with the cancel
    assert (await _balance(sessionmaker, USER_ID))[0] == 1000


async def test_stars_unavailable_without_token_or_when_disabled(
    config: Settings, bot: Bot, sessionmaker, client: Chatter
) -> None:
    assert isinstance(bot.session, RecordingSession)
    no_token = config.model_copy(update={"stars_bot_token": None})
    plain = Chatter(build_dispatcher(no_token, sessionmaker), bot, bot.session, USER_ID)
    await _choose_stars(plain)
    assert plain.alerts()[-1] == "Пополнение звёздами временно недоступно."
    await _set(sessionmaker, stars_enabled="0")
    await _choose_stars(client)
    assert client.alerts()[-1] == "Пополнение звёздами временно недоступно."


async def test_telegram_error_marks_the_topup_failed(
    client: Chatter, stars_bot: Bot, sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def refuse(_bot, method, timeout=None):
        raise TelegramBadRequest(method=method, message="Bad Request: STARS_INVOICE_INVALID")

    monkeypatch.setattr(stars_bot.session, "make_request", refuse)
    await _invoice(client)
    assert any("Не удалось создать счёт" in a for a in client.alerts())
    assert (await _topup(sessionmaker, 1)).status == "failed"


@respx.mock
async def test_poll_job_ignores_stars_topups(
    bot: Bot, client: Chatter, sessionmaker, config: Settings
) -> None:
    await _invoice(client)
    async with sessionmaker() as session:
        uow = Uow(session)
        topup = await uow.topups.get(1)
        assert topup is not None
        topup.created_at = datetime.now() - timedelta(days=2)
        await uow.commit()
    await tick(bot, sessionmaker, config)
    assert (await _topup(sessionmaker, 1)).status == "pending"


async def test_stars_bot_start_points_to_the_shop(payer: Chatter) -> None:
    await payer.say("/start")
    assert "@shop_test_bot" in _sent(payer, USER_ID)[-1]


async def test_admin_sets_star_price(admin: Chatter, sessionmaker) -> None:
    await admin.say("/admin")
    await admin.press("⚙️ Настройки")
    await admin.press("💳 Пополнение баланса")
    assert "Пополнение звёздами (Telegram Stars): вкл" in admin.buttons()
    await admin.press("Цена одной звезды")
    await admin.say("0")
    assert any("больше нуля" in t for t in _sent(admin, ADMIN_ID))
    await admin.say("0,015")
    assert "Цена одной звезды, $: 0.015" in admin.buttons()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get("star_price_usd") == "0.015"
