"""The newbie's timed messages at their edges: the base from before gets nothing, a check right
before sending, a restart while waiting, a blocked bot, the owner's switches, Discord."""

from datetime import timedelta

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError
from aiogram.methods import SendMessage
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import messenger, newbie_pings
from shop_bot.services.identity import DISCORD_MIN
from shop_bot.services.newbie_pings import KINDS, NOT, Tick, deliver, switch_key
from shop_bot.services.seed import seed
from shop_bot.services.seed_data import NEWBIE_PINGS_SINCE
from tests.unit.pings_fakes import NEWBIE, SINCE, T0, Clock, newbie, play, sent, texts, tick
from tests.unit.pings_fakes import bot as bot
from tests.unit.pings_fakes import clock as clock
from tests.unit.pings_fakes import config as config


async def test_the_accounts_from_before_get_nothing(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow, created=SINCE - timedelta(seconds=1))
    clock.at(24 * 60)
    await tick(uow, bot, config)
    assert sent(bot) == [] and await uow.discounts.of(NEWBIE) is None


async def test_nothing_before_the_feature_has_its_start(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await uow.settings.set(NEWBIE_PINGS_SINCE, "")
    await uow.commit()
    clock.at(60)
    await tick(uow, bot, config)
    assert sent(bot) == []


async def test_the_seed_sets_the_start_once(uow: Uow) -> None:
    first = await newbie_pings.since(uow)
    assert first is not None
    await seed(uow.session)  # the second start of the bot
    assert await newbie_pings.since(uow) == first


async def test_a_play_just_before_the_send_stops_it(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    """The person was due when the tick looked, and played before the message went."""
    await newbie(uow)
    now = clock.at(10)
    start = await newbie_pings.since(uow)
    assert start is not None
    assert await uow.newbie_pings.due("no_luck", now, start) == [NEWBIE]
    await play(uow, now)
    assert (
        await deliver(Tick(uow, bot, config, now, start, config.webapp_url), KINDS[0], NEWBIE)
        == NOT
    )
    assert sent(bot) == [] and await uow.discounts.of(NEWBIE) is None


async def test_a_restart_while_waiting_loses_nothing_and_repeats_nothing(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings, clock: Clock
) -> None:
    async with sessionmaker() as session:
        await newbie(Uow(session))
        clock.at(3)
        await tick(Uow(session), bot, config)
    assert sent(bot) == []
    for minutes in (5, 6):  # each tick in a new session, as after a restart
        clock.at(minutes)
        async with sessionmaker() as session:
            await tick(Uow(session), bot, config)
    assert len(sent(bot)) == 1


async def test_a_blocked_bot_marks_the_user_and_sends_nothing_more(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    await newbie(uow)

    async def refuse(*_args: object, **_kwargs: object) -> None:
        raise TelegramForbiddenError(method=SendMessage(chat_id=1, text="x"), message="blocked")

    monkeypatch.setattr(messenger, "send", refuse)
    clock.at(10)
    await tick(uow, bot, config)
    user = await uow.users.get(NEWBIE)
    assert user is not None and user.blocked
    assert (await uow.newbie_pings.counts())["no_luck"] == {"failed": 1}
    monkeypatch.undo()
    clock.at(21 * 60 + 1)  # the discount was given: its reminder would be due
    await tick(uow, bot, config)
    assert sent(bot) == []


async def test_a_message_switched_off_is_not_sent(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await uow.settings.set(switch_key("no_luck"), "0")
    await uow.commit()
    clock.at(60)
    await tick(uow, bot, config)
    assert sent(bot) == [] and await uow.discounts.of(NEWBIE) is None


async def test_no_mini_app_address_no_message_with_its_button(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await play(uow, T0 - timedelta(hours=1))  # an old play: only the try messages could come
    config.webapp_url = ""
    clock.at(60)
    await tick(uow, bot, config)
    assert sent(bot) == []


async def test_discord_accounts_and_admins_get_nothing(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow, user_id=DISCORD_MIN + 5, platform="dc")
    config.admin_ids = (NEWBIE,)
    await newbie(uow)
    clock.at(60)
    await tick(uow, bot, config)
    assert sent(bot) == [] and await uow.newbie_pings.counts() == {}


async def test_the_message_speaks_the_users_language(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow, user_id=NEWBIE)
    user = await uow.users.get(NEWBIE)
    assert user is not None
    user.lang, user.first_name = "en", "Ann"
    await uow.commit()
    clock.at(10)
    await tick(uow, bot, config)
    assert texts(bot) == [
        "Ann, here is your personal 50% off one purchase of regular videos. It lasts 24 hours."
    ]
