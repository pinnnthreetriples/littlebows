"""The newbie's timed messages: a message still made to wait, a tick with no room left, a reminder
about a discount that no longer applies."""

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramRetryAfter
from aiogram.methods import SendMessage

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import messenger, newbie_pings
from shop_bot.services.personal_discount import SCENARIO, grant
from tests.unit.pings_fakes import NEWBIE, Clock, newbie, play, sent, tick
from tests.unit.pings_fakes import bot as bot
from tests.unit.pings_fakes import clock as clock
from tests.unit.pings_fakes import config as config


async def _slow(*_args: object, **_kwargs: object) -> None:
    raise TelegramRetryAfter(method=SendMessage(chat_id=1, text="x"), message="", retry_after=3)


async def test_a_message_that_is_still_made_to_wait_holds_the_whole_tick(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    await newbie(uow)
    await newbie(uow, user_id=NEWBIE + 1)
    monkeypatch.setattr(messenger, "send", _slow)
    clock.at(10)
    await tick(uow, bot, config)
    clock.at(11)
    await tick(uow, bot, config)
    assert (await uow.newbie_pings.counts())["no_luck"] == {"retry": 1}  # the other waits unclaimed
    assert sent(bot) == []


async def test_a_tick_with_no_room_left_sends_nothing(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    await newbie(uow)
    monkeypatch.setattr(newbie_pings, "PER_TICK", 0)
    clock.at(10)
    await tick(uow, bot, config)
    assert sent(bot) == [] and await uow.newbie_pings.counts() == {}


async def test_a_discount_that_no_longer_applies_to_videos_is_not_reminded_about(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await play(uow, clock.now)
    assert await grant(uow, NEWBIE, clock.now, SCENARIO)
    found = await uow.discounts.with_promo(NEWBIE)
    assert found is not None
    found[1].scopes = []
    await uow.commit()
    clock.at(21 * 60)
    await tick(uow, bot, config)
    assert sent(bot) == [] and (await uow.newbie_pings.counts())["burns"] == {"skipped": 1}
