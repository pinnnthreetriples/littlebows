"""The luck reminder: nothing is sent while there is nothing to win, and to a player with nothing new in the archive."""

import pytest
from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games import reminder
from shop_bot.services.games.reminder import send_reminders
from tests.unit.test_games_reminder import (
    DAY_ONE,
    _links,
    _player,
    _sent_to,
    bot,
    config,
    no_pause,
)
from tests.unit.test_games_reminder import _at as at

__all__ = ["bot", "config", "no_pause"]  # the fixtures of the reminder's unit tests


async def test_an_open_game_with_an_empty_archive_reminds_nobody(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await uow.settings.set("new_games_enabled", "1")
    await _player(uow, 1)
    at(monkeypatch, DAY_ONE)
    assert await send_reminders(uow, bot, config) == 0
    assert _sent_to(bot) == []


async def test_a_player_who_nothing_new_video_is_not_reminded_but_is_not_asked_again(
    uow: Uow,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _links(uow)
    await _player(uow, 1)
    await _player(uow, 2)
    real = reminder.capacity

    async def nothing_new_for_one(uow: Uow, user_id: int | None = None) -> int:
        return 0 if user_id == 1 else await real(uow, user_id)

    monkeypatch.setattr(reminder, "capacity", nothing_new_for_one)
    at(monkeypatch, DAY_ONE)
    assert await send_reminders(uow, bot, config) == 2
    assert [m.chat_id for m in _sent_to(bot)] == [2]
