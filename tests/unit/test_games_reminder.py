"""«🍀 Бесплатная попытка снова доступна»: who gets it, once a day, from the owner's hour, with the
balance of tries, and the switches."""

from collections.abc import AsyncIterator
from datetime import datetime
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError, TelegramRetryAfter
from aiogram.methods import SendMessage, SendRichMessage

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import messenger
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor, reminder
from shop_bot.services.games.reminder import send_reminders
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.handlers.harness_calls import as_plain
from tests.stored_setting import stored
from tests.video_stock import stock

DAY_ONE = datetime(2026, 11, 6, 11, 5)  # the default hour is 11:00 shop time
DAY_TWO = datetime(2026, 11, 7, 11, 5)
TEXT = "🍀 Бесплатная попытка снова доступна"


@pytest.fixture(autouse=True)
def no_pause(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(reminder, "SEND_DELAY", 0.0)


@pytest.fixture
async def bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, webapp_url="https://games.test")


def _at(monkeypatch: pytest.MonkeyPatch, moment: datetime) -> None:
    monkeypatch.setattr(reminder, "local_now", lambda _config: moment)


async def _player(
    uow: Uow, user_id: int, played_on: str | None = "2026-11-01", **fields: Any
) -> None:
    """A user who has played once, on `played_on` (None: never played)."""
    uow.add(User(id=user_id, first_name="t", lang="ru", **fields))
    await uow.flush()
    if played_on is not None:
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        uow.add(
            GamePlay(
                user_id=user_id,
                game_id=game.id,
                free=True,
                day=played_on,
                request_id=f"r{user_id}-{played_on}",
            )
        )
    await uow.commit()


async def _links(uow: Uow) -> None:
    """Something to win, and the game open to the players."""
    await stock(uow, ["https://mega.nz/1", "https://mega.nz/2"])
    await uow.settings.set("new_games_enabled", "1")
    await uow.commit()


def _sent_to(bot: Bot) -> list[SendMessage | SendRichMessage]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, SendMessage | SendRichMessage)]


async def test_a_player_gets_one_reminder_a_day(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    await _player(uow, 1)
    _at(monkeypatch, DAY_ONE)
    assert await send_reminders(uow, bot, config) == 1
    assert await send_reminders(uow, bot, config) == 0  # the same day: nothing more
    (message,) = _sent_to(bot)
    assert message.chat_id == 1 and as_plain(message).text == TEXT
    buttons = [b for row in message.reply_markup.inline_keyboard for b in row]
    assert [b.text for b in buttons] == ["🎮 Играть"]
    assert buttons[0].web_app.url == "https://games.test/next/"
    _at(monkeypatch, DAY_TWO)
    assert await send_reminders(uow, bot, config) == 1  # the next day: again
    assert len(_sent_to(bot)) == 2


async def test_only_players_who_want_it_and_can_be_reached_are_reminded(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    await _player(uow, 1)  # played before: reminded
    await _player(uow, 2, played_on=None)  # never played
    await _player(uow, 3, luck_reminder=False)  # switched it off
    await _player(uow, 4, blocked=True)  # blocked the bot
    await _player(uow, 5, played_on="2026-11-06")  # already used a free try today
    await _player(uow, 6, luck_reminded_on="2026-11-06")  # was reminded today already
    _at(monkeypatch, DAY_ONE)
    assert await send_reminders(uow, bot, config) == 1
    assert [m.chat_id for m in _sent_to(bot)] == [1]


async def test_the_owner_can_switch_the_whole_reminder_off(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    await _player(uow, 1)
    _at(monkeypatch, DAY_ONE)
    await uow.settings.set("luck_reminder_enabled", "0")
    assert await send_reminders(uow, bot, config) == 0
    await uow.settings.set("luck_reminder_enabled", "1")
    assert await send_reminders(uow, bot, config) == 1


async def test_no_games_or_no_address_means_no_reminder(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _player(uow, 1)  # the archive is empty: nothing to win
    _at(monkeypatch, DAY_ONE)
    assert await send_reminders(uow, bot, config) == 0
    await _links(uow)
    config.webapp_url = ""
    assert await send_reminders(uow, bot, config) == 0
    assert _sent_to(bot) == []


async def test_a_user_who_blocked_the_bot_is_marked_and_reminded_no_more(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    await _player(uow, 1)

    async def refuse(*_args: object, **_kwargs: object) -> None:
        raise TelegramForbiddenError(method=SendMessage(chat_id=1, text="x"), message="blocked")

    monkeypatch.setattr(messenger, "send", refuse)
    _at(monkeypatch, DAY_ONE)
    assert await send_reminders(uow, bot, config) == 1
    user = await uow.users.get(1)
    assert user is not None and user.blocked is True


async def test_a_telegram_slowdown_stops_the_tick_and_keeps_the_rest_for_later(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    for user_id in (1, 2):
        await _player(uow, user_id)
    calls: list[int] = []

    async def slow(_bot: Bot, chat_id: int, _screen: object) -> None:
        calls.append(chat_id)
        raise TelegramRetryAfter(method=SendMessage(chat_id=1, text="x"), message="", retry_after=0)

    monkeypatch.setattr(messenger, "send", slow)
    _at(monkeypatch, DAY_ONE)
    assert await send_reminders(uow, bot, config) == 0 and calls == [1]
    assert [u for u, _ in await uow.users.luck_reminder_due("2026-11-06", 10)] == [1, 2]


async def test_a_tick_sends_to_a_limited_number_of_people(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    for user_id in range(1, 6):
        await _player(uow, user_id)
    monkeypatch.setattr(reminder, "REMINDERS_PER_TICK", 2)
    _at(monkeypatch, DAY_ONE)
    assert [await send_reminders(uow, bot, config) for _ in range(4)] == [2, 2, 1, 0]
    assert sorted(m.chat_id for m in _sent_to(bot)) == [1, 2, 3, 4, 5]


async def test_the_reminder_speaks_the_users_language(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    await _player(uow, 1)
    user = await uow.users.get(1)
    assert user is not None
    user.lang = "de"
    await uow.commit()
    _at(monkeypatch, DAY_ONE)
    await send_reminders(uow, bot, config)
    (message,) = _sent_to(bot)
    assert as_plain(message).text == "🍀 Dein kostenloser Versuch ist wieder verfügbar"


async def test_nobody_is_due_before_the_hour_of_the_shop_day(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    await _player(uow, 1)
    _at(monkeypatch, datetime(2026, 11, 6, 0, 5))  # the shop day has started, 00:05
    assert await send_reminders(uow, bot, config) == 0
    _at(monkeypatch, datetime(2026, 11, 6, 10, 59))
    assert await send_reminders(uow, bot, config) == 0
    _at(monkeypatch, datetime(2026, 11, 6, 11, 0))
    assert await send_reminders(uow, bot, config) == 1
    _at(monkeypatch, datetime(2026, 11, 6, 23, 0))
    assert await send_reminders(uow, bot, config) == 0  # once a day still
    assert len(_sent_to(bot)) == 1


async def test_the_owner_chooses_the_hour(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    await _player(uow, 1)
    await editor.set_reminder_hour(uow, 0)
    _at(monkeypatch, datetime(2026, 11, 6, 0, 5))
    assert await send_reminders(uow, bot, config) == 1
    await editor.set_reminder_hour(uow, 18)
    _at(monkeypatch, datetime(2026, 11, 7, 17, 0))
    assert await send_reminders(uow, bot, config) == 0
    _at(monkeypatch, datetime(2026, 11, 7, 18, 0))
    assert await send_reminders(uow, bot, config) == 1


@pytest.mark.parametrize("hour", [-1, 24, 100])
async def test_the_hour_is_0_to_23(uow: Uow, hour: int) -> None:
    with pytest.raises(Notice):
        await editor.set_reminder_hour(uow, hour)
    assert await reminder.reminder_hour(uow) == 11


async def test_a_broken_stored_hour_reads_as_the_default(uow: Uow) -> None:
    await stored(uow, "luck_reminder_hour", "99")
    assert await reminder.reminder_hour(uow) == 11


async def test_the_reminder_shows_the_tries_on_the_balance(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    await _player(uow, 1, bonus_tries=2, game_tries=1)  # won and bought: one balance
    await _player(uow, 2)  # no tries: the text alone
    _at(monkeypatch, DAY_ONE)
    assert await send_reminders(uow, bot, config) == 2
    texts = {m.chat_id: as_plain(m).text for m in _sent_to(bot)}
    assert texts == {1: f"{TEXT}\n\nПопыток на счёте: 3", 2: TEXT}
