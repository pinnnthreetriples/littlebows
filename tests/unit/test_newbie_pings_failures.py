"""The newbie's timed messages when things go wrong: Telegram asks to wait, an unexpected error,
a free game prize or a refund in the history (found by the independent check)."""

from datetime import timedelta

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramRetryAfter
from aiogram.methods import SendMessage

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.scenarios import NewbieRun
from shop_bot.db.models.shop import Order
from shop_bot.db.models.visits import SectionVisit
from shop_bot.repos.uow import Uow
from shop_bot.services import messenger, newbie_pings
from shop_bot.services.personal_discount import SCENARIO, grant
from tests.analytics_capture import Recorder
from tests.unit.pings_fakes import NEWBIE, T0, Clock, newbie, play, sent, texts, tick
from tests.unit.pings_fakes import bot as bot
from tests.unit.pings_fakes import clock as clock
from tests.unit.pings_fakes import config as config

DISCOUNT = "Аня, дарю тебе личную скидку 50% на одну покупку обычных видео. Она действует сутки."


async def _prize_order(uow: Uow) -> None:
    """The free order a video prize of a game makes."""
    uow.add(
        Order(user_id=NEWBIE, product_name="🎁", price_cents=0, total_cents=0,
              status="delivered", source="game")
    )  # fmt: skip
    await uow.commit()


async def _try_left(uow: Uow) -> None:
    """The newbie stopped in the middle of the scenario with a try."""
    scenario = (await uow.scenarios.scenarios())[0]
    user = await uow.users.get(NEWBIE)
    assert user is not None
    user.bonus_tries = 1
    uow.add(SectionVisit(user_id=NEWBIE, section="games", first_at=T0))
    uow.add(
        NewbieRun(user_id=NEWBIE, scenario_id=scenario.id, step=2, started_at=T0, last_play_at=T0)
    )


async def test_a_game_prize_is_no_purchase_the_discount_is_still_reminded(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await play(uow, T0)
    await _prize_order(uow)
    assert await grant(uow, NEWBIE, T0, SCENARIO)  # the scenario's offer after its video
    await uow.commit()
    clock.at(21 * 60)
    await tick(uow, bot, config)
    assert texts(bot) == ["Аня, скидка 50% сгорит через 3 часа ⏳"]


async def test_a_game_prize_is_no_purchase_a_try_left_is_reminded(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await _try_left(uow)
    await play(uow, T0)
    await _prize_order(uow)
    clock.at(10)
    await tick(uow, bot, config)
    assert texts(bot) == ["Аня, у тебя осталась попытка 🎯"]


async def test_a_refunded_purchase_still_counts(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    uow.add(
        Invoice(user_id=NEWBIE, kind="video", method="stars", status="refunded", stars=80,
                cents=100, created_at=T0, paid_at=T0)
    )  # fmt: skip
    await uow.commit()
    clock.at(60)
    await tick(uow, bot, config)
    assert sent(bot) == [] and await uow.discounts.of(NEWBIE) is None


async def test_when_telegram_asks_to_wait_the_message_goes_on_a_later_tick(
    uow: Uow,
    bot: Bot,
    config: Settings,
    clock: Clock,
    monkeypatch: pytest.MonkeyPatch,
    analytics_events: Recorder,
) -> None:
    await newbie(uow)
    await newbie(uow, user_id=NEWBIE + 1)
    real = messenger.send

    async def slow(*_args: object, **_kwargs: object) -> None:
        raise TelegramRetryAfter(method=SendMessage(chat_id=1, text="x"), message="", retry_after=3)

    monkeypatch.setattr(messenger, "send", slow)
    clock.at(10)
    await tick(uow, bot, config)
    assert not analytics_events.events
    assert (await uow.newbie_pings.counts())["no_luck"] == {"retry": 1}  # the tick stopped there
    monkeypatch.setattr(messenger, "send", real)
    clock.at(11)
    await tick(uow, bot, config)
    assert texts(bot) == [DISCOUNT, DISCOUNT]
    assert (await uow.newbie_pings.counts())["no_luck"] == {"done": 2}
    clock.at(30)
    await tick(uow, bot, config)
    assert len(sent(bot)) == 2
    assert analytics_events.names() == ["ping_sent", "ping_sent"]


async def test_a_message_made_to_wait_is_dropped_if_they_played_meanwhile(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    await newbie(uow)

    async def slow(*_args: object, **_kwargs: object) -> None:
        raise TelegramRetryAfter(method=SendMessage(chat_id=1, text="x"), message="", retry_after=3)

    real = messenger.send
    monkeypatch.setattr(messenger, "send", slow)
    clock.at(10)
    await tick(uow, bot, config)
    monkeypatch.setattr(messenger, "send", real)
    await play(uow, T0 + timedelta(minutes=10, seconds=30))
    clock.at(11)
    await tick(uow, bot, config)
    assert sent(bot) == [] and (await uow.newbie_pings.counts())["no_luck"] == {"skipped": 1}


async def test_a_try_message_made_to_wait_is_dropped_if_the_game_closed_meanwhile(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    await newbie(uow)
    await _try_left(uow)
    await play(uow, T0)

    async def slow(*_args: object, **_kwargs: object) -> None:
        raise TelegramRetryAfter(method=SendMessage(chat_id=1, text="x"), message="", retry_after=3)

    real = messenger.send
    monkeypatch.setattr(messenger, "send", slow)
    clock.at(10)
    await tick(uow, bot, config)
    (kind,) = [k for k, v in (await uow.newbie_pings.counts()).items() if v == {"retry": 1}]
    monkeypatch.setattr(messenger, "send", real)
    await uow.settings.set("new_games_enabled", "0")
    clock.at(11)
    await tick(uow, bot, config)
    assert sent(bot) == [] and (await uow.newbie_pings.counts())[kind] == {"skipped": 1}


async def test_an_unexpected_error_fails_one_message_and_the_tick_goes_on(
    uow: Uow,
    bot: Bot,
    config: Settings,
    clock: Clock,
    monkeypatch: pytest.MonkeyPatch,
    analytics_events: Recorder,
) -> None:
    await newbie(uow)
    await newbie(uow, user_id=NEWBIE + 1)
    real = newbie_pings.ping_screen

    async def broken(uow_: Uow, kind: newbie_pings.Kind, user_id: int, config_: Settings):
        if user_id == NEWBIE:
            raise RuntimeError("boom")
        return await real(uow_, kind, user_id, config_)

    monkeypatch.setattr(newbie_pings, "ping_screen", broken)
    clock.at(10)
    await tick(uow, bot, config)
    assert texts(bot) == [DISCOUNT]
    assert (await uow.newbie_pings.counts())["no_luck"] == {"failed": 1, "done": 1}
    [event] = analytics_events.events
    assert event["event"] == "ping_sent"
    assert event["properties"] == {"source": "server", "kind": "no_luck", "has_discount": True}
