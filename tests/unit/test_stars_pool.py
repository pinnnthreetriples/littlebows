"""The pool of Stars bots: a bot that reached the limit hands over to the next free one."""

from datetime import datetime, timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramUnauthorizedError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import StarsPayment
from shop_bot.main import build_stars_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services import stars_pool
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.stars_bot import POOL, SETTING, SINCE, StarsBot
from shop_bot.services.stars_pool import LIMIT, Spare, dump, load, rotate
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession

FIRST, SECOND, THIRD = "2:first", "3:second", "4:third"  # noqa: S105 - fake test tokens
REVOKED = "5:revoked"  # noqa: S105
HOUR = timedelta(hours=1)


class RevokedSession(RecordingSession):
    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if type(method).__name__ == "GetMe":
            raise TelegramUnauthorizedError(method=method, message="Unauthorized")
        return await super().make_request(bot, method, timeout)


def _bot(token: str) -> Bot:
    return Bot(token, session=RevokedSession() if token == REVOKED else RecordingSession())


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID,))


@pytest.fixture
def shop() -> Bot:
    return Bot(TEST_TOKEN, session=RecordingSession())


@pytest.fixture
def stars() -> StarsBot:
    return StarsBot(make=_bot, bot=_bot(FIRST))


async def _pay(uow: Uow, amount: int, status: str = "credited", ago: timedelta = HOUR / 2) -> None:
    await uow.stars_payments.add(
        StarsPayment(
            charge_id=f"c{amount}-{status}-{ago}", payer_id=1, payload="p", currency="XTR",
            total_amount=amount, status=status, received_at=utc_now() - ago,
        )
    )  # fmt: skip


async def _setup(uow: Uow, limit: int, pool: list[Spare], paid: int = 0) -> None:
    await uow.settings.set(LIMIT, str(limit))
    await uow.settings.set(POOL, dump(pool))
    await uow.settings.set(SINCE, (utc_now() - HOUR).isoformat())
    if paid:
        await _pay(uow, paid)
    await uow.commit()


def _told(shop: Bot) -> list[str]:
    session = shop.session
    assert isinstance(session, RecordingSession)
    return [c.text for c in session.calls if type(c).__name__ == "SendMessage"]


def _token(stars: StarsBot) -> str:
    assert stars.bot is not None
    return stars.bot.token


async def test_below_the_limit_the_bot_stays(
    uow: Uow, stars: StarsBot, shop: Bot, config: Settings
) -> None:
    await _setup(uow, 1000, [Spare(SECOND, "two")], paid=999)
    await rotate(uow, stars, shop, config)
    assert _token(stars) == FIRST
    assert not _told(shop)


async def test_a_full_bot_hands_over_to_the_next_one_and_waits_in_the_pool(
    uow: Uow, stars: StarsBot, shop: Bot, config: Settings
) -> None:
    await _setup(uow, 1000, [Spare(SECOND, "two"), Spare(THIRD, "three")], paid=1200)
    await rotate(uow, stars, shop, config)
    assert _token(stars) == SECOND
    assert await uow.settings.get(SETTING) == SECOND
    third, full = await stars_pool.spares(uow)
    assert third == Spare(THIRD, "three")
    assert (full.token, full.stars) == (FIRST, 1200)
    assert full.filled_at is not None and not full.ready(utc_now())
    assert full.ready(utc_now() + timedelta(days=21, minutes=1))
    assert await stars_pool.taken(uow) == 0  # the new bot starts from nothing
    [text] = _told(shop)
    assert "набрал 1200 ⭐ (лимит 1000)" in text and "Свободных ботов в обойме: 1" in text


async def test_what_was_paid_before_the_bot_started_or_taken_back_does_not_count(
    uow: Uow, stars: StarsBot, shop: Bot, config: Settings
) -> None:
    await _setup(uow, 1000, [Spare(SECOND)])
    await _pay(uow, 900, ago=2 * HOUR)  # the previous bot's
    await _pay(uow, 800, status="refunded")
    await _pay(uow, 300)
    assert await stars_pool.taken(uow) == 300
    await rotate(uow, stars, shop, config)
    assert _token(stars) == FIRST


async def test_with_no_limit_nothing_is_replaced(
    uow: Uow, stars: StarsBot, shop: Bot, config: Settings
) -> None:
    await _setup(uow, 0, [Spare(SECOND)], paid=50_000)
    await rotate(uow, stars, shop, config)
    assert _token(stars) == FIRST


async def test_a_bot_connected_before_the_pool_existed_counts_from_now(uow: Uow) -> None:
    await _pay(uow, 10_000)
    assert await stars_pool.taken(uow) == 0
    await _pay(uow, 70, ago=timedelta(seconds=-5))
    assert await stars_pool.taken(uow) == 70


async def test_an_empty_pool_keeps_the_bot_and_tells_the_admins_once(
    uow: Uow, stars: StarsBot, shop: Bot, config: Settings
) -> None:
    waiting = Spare(SECOND, "two", utc_now() - timedelta(days=20), 1000)
    await _setup(uow, 1000, [waiting], paid=1000)
    await rotate(uow, stars, shop, config)
    await rotate(uow, stars, shop, config)
    assert _token(stars) == FIRST
    [text] = _told(shop)
    assert "сменить его не на кого" in text


async def test_a_bot_that_waited_21_days_takes_payments_again_after_the_unused_ones(
    uow: Uow, stars: StarsBot, shop: Bot, config: Settings
) -> None:
    rested = Spare(SECOND, "two", utc_now() - timedelta(days=22), 1000)
    await _setup(uow, 1000, [rested, Spare(THIRD, "three")], paid=1000)
    await rotate(uow, stars, shop, config)
    assert _token(stars) == THIRD  # a bot never used goes first
    await _pay(uow, 1000, ago=timedelta(seconds=-5))
    await uow.commit()
    await rotate(uow, stars, shop, config)
    assert _token(stars) == SECOND


async def test_a_spare_bot_telegram_no_longer_accepts_is_skipped(
    uow: Uow, stars: StarsBot, shop: Bot, config: Settings
) -> None:
    await _setup(uow, 1000, [Spare(REVOKED), Spare(THIRD)], paid=1000)
    await rotate(uow, stars, shop, config)
    assert _token(stars) == THIRD


async def test_a_bot_is_added_once_and_a_reissued_token_keeps_its_place(
    uow: Uow, stars: StarsBot, shop: Bot
) -> None:
    await stars_pool.add(uow, stars, shop, SECOND)
    await stars_pool.add(uow, stars, shop, THIRD)
    await stars_pool.add(uow, stars, shop, "3:reissued")
    assert [s.token for s in await stars_pool.spares(uow)] == ["3:reissued", THIRD]
    assert (await stars_pool.spares(uow))[0].name == "shop_test_bot"
    await stars_pool.remove(uow, 4)
    assert [s.token for s in await stars_pool.spares(uow)] == ["3:reissued"]


@pytest.mark.parametrize("token", [FIRST, "2:reissued", TEST_TOKEN, REVOKED, "nonsense"])
async def test_a_bot_that_cannot_be_a_spare_is_refused(
    uow: Uow, stars: StarsBot, shop: Bot, token: str
) -> None:
    with pytest.raises(Notice):
        await stars_pool.add(uow, stars, shop, token)
    assert await stars_pool.spares(uow) == []


def test_a_damaged_pool_reads_as_empty() -> None:
    assert load("") == [] and load("{}") == [] and load('[{"name": "x"}]') == []
    spare = Spare(FIRST, "one", datetime(2026, 12, 1, 10, 0), 5)
    assert load(dump([spare])) == [spare]


async def test_the_payment_that_fills_the_bot_replaces_it(
    sessionmaker: async_sessionmaker, stars: StarsBot, shop: Bot, config: Settings
) -> None:
    async with sessionmaker() as session:
        await _setup(Uow(session), 500, [Spare(SECOND, "two")])
    assert isinstance(shop.session, RecordingSession)
    dp = build_stars_dispatcher(config, sessionmaker, shop, stars)
    payer = Chatter(dp, shop, shop.session, 7)
    await payer.pay_stars("unknown", 300, "ch1")
    assert _token(stars) == FIRST
    await payer.pay_stars("unknown", 300, "ch2")
    assert _token(stars) == SECOND
