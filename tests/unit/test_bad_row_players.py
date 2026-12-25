"""Messages to the players from the background job: one player whose message breaks is passed over,
the next one gets theirs in the same tick."""

from datetime import datetime, timedelta

import pytest
from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.newbie_pings import NewbiePing
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import newbie_pings
from shop_bot.services.games import reminder, withdraw_notice
from shop_bot.services.lifetime import utc_now
from tests.unit.pings_fakes import NEWBIE, T0, Clock, newbie, sent, tick
from tests.unit.pings_fakes import bot as bot
from tests.unit.pings_fakes import clock as clock
from tests.unit.pings_fakes import config as config
from tests.unit.test_games_reminder import DAY_ONE, DAY_TWO, _at, _links, _player

FIRST, SECOND = 1, 2


def _to(bot: Bot) -> list[int | str]:
    return [message.chat_id for message in sent(bot)]


async def test_a_broken_reminder_is_not_tried_again_that_day_and_the_next_player_is_reminded(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(reminder, "SEND_DELAY", 0.0)
    await _links(uow)
    for user_id in (FIRST, SECOND):
        await _player(uow, user_id)
    real, tried = reminder.capacity, []

    async def capacity(uow: Uow, user_id: int | None = None) -> int:
        if user_id == FIRST:
            tried.append(user_id)
            raise RuntimeError("a bug")
        return await real(uow, user_id)

    monkeypatch.setattr(reminder, "capacity", capacity)
    _at(monkeypatch, DAY_ONE)
    assert await reminder.send_reminders(uow, bot, config) == 2
    assert _to(bot) == [SECOND]
    assert await reminder.send_reminders(uow, bot, config) == 0
    assert tried == [FIRST]
    _at(monkeypatch, DAY_TWO)
    await reminder.send_reminders(uow, bot, config)
    assert tried == [FIRST, FIRST]  # the next day is a new try


def _break_due(monkeypatch: pytest.MonkeyPatch, uow: Uow) -> list[int]:
    """The check right before the message raises for NEWBIE; the tries that met it."""
    real, tried = uow.newbie_pings.due, []

    async def due(*args, user_id: int | None = None, **kwargs) -> list[int]:
        if user_id == NEWBIE:
            tried.append(user_id)
            raise RuntimeError("a bug")
        return await real(*args, user_id=user_id, **kwargs)

    monkeypatch.setattr(uow.newbie_pings, "due", due)
    return tried


async def test_a_newbie_whose_claim_breaks_is_given_up_and_the_next_gets_the_message(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    await newbie(uow)
    await newbie(uow, NEWBIE + 1, created=T0 + timedelta(seconds=1))
    tried = _break_due(monkeypatch, uow)
    clock.at(10)
    await tick(uow, bot, config)
    await tick(uow, bot, config)
    assert _to(bot) == [NEWBIE + 1] and tried == [NEWBIE]
    assert (await uow.newbie_pings.counts())["no_luck"] == {"done": 1, "failed": 1}


async def test_a_waiting_message_that_breaks_is_given_up_and_the_next_one_goes(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = clock.at(10)
    for user_id in (NEWBIE, NEWBIE + 1):
        await newbie(uow, user_id)
        assert await newbie_pings.grant(uow, user_id, now, "timer")
        uow.add(NewbiePing(user_id=user_id, kind="no_luck", status="retry", sent_at=now))
        await uow.commit()
    tried = _break_due(monkeypatch, uow)
    await tick(uow, bot, config)
    await tick(uow, bot, config)
    assert _to(bot) == [NEWBIE + 1] and tried == [NEWBIE]
    assert (await uow.newbie_pings.counts())["no_luck"] == {"done": 1, "failed": 1}


async def test_a_broken_withdrawal_notice_does_not_stop_the_next_player(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(withdraw_notice, "SEND_DELAY", 0.0)
    await uow.settings.set("new_games_enabled", "1")
    long_ago: datetime = utc_now() - timedelta(days=100)
    for user_id, lang in ((FIRST, "en"), (SECOND, "ru")):
        uow.add(
            User(
                id=user_id,
                first_name="t",
                lang=lang,
                withdraw_started_at=long_ago,
                game_stars=10_000,
                game_stars_out=10_000,
            )
        )
        # a top-up and the wager played: the message goes to those who may really take the stars out
        uow.add(StarMove(user_id=user_id, amount=50, kind="topup", ref=1))
        uow.add(StarMove(user_id=user_id, amount=-20_000, kind="spin", ref=1))
    await uow.commit()
    real, langs = withdraw_notice.using, []

    def using(lang: str):
        langs.append(lang)
        if lang == "en":
            raise RuntimeError("a bug")
        return real(lang)

    monkeypatch.setattr(withdraw_notice, "using", using)
    assert await withdraw_notice.send_notices(uow, bot, config) == 2
    assert await withdraw_notice.send_notices(uow, bot, config) == 0  # once per window
    assert _to(bot) == [SECOND] and langs == ["en", "ru"]
