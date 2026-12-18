"""The newbie's timed messages under a clock the test moves (services/newbie_pings.py)."""

from collections.abc import AsyncIterator
from datetime import datetime, timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.methods import SendMessage, SendRichMessage
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import newbie_pings
from shop_bot.services.seed_data import NEWBIE_PINGS_SINCE
from tests.handlers.harness import TEST_TOKEN, RecordingSession

T0 = datetime(2026, 12, 1, 12, 0)  # the newbie's first /start, naive UTC
SINCE = T0 - timedelta(hours=1)  # the feature started an hour before
NEWBIE = 501


class Clock:
    def __init__(self) -> None:
        self.now = T0

    def at(self, minutes: float) -> datetime:
        self.now = T0 + timedelta(minutes=minutes)
        return self.now


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    found = Clock()
    monkeypatch.setattr(newbie_pings, "utc_now", lambda: found.now)
    return found


@pytest.fixture
async def bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, webapp_url="https://games.test")


async def newbie(uow: Uow, user_id: int = NEWBIE, created: datetime = T0, **fields: Any) -> None:
    await uow.settings.set(NEWBIE_PINGS_SINCE, SINCE.isoformat())
    await uow.settings.set("new_games_enabled", "1")  # the game is open to the players
    uow.add(User(id=user_id, first_name="Аня", lang="ru", created_at=created, **fields))
    await uow.commit()


async def play(uow: Uow, at: datetime, user_id: int = NEWBIE) -> None:
    game = await uow.games.game_by_kind("wheel")
    assert game is not None
    uow.add(
        GamePlay(
            user_id=user_id,
            game_id=game.id,
            free=True,
            day=f"{at:%Y-%m-%d}",
            request_id=f"r{user_id}-{at:%H%M%S}",
            created_at=at,
        )
    )
    await uow.commit()


def sent(bot: Bot) -> list[SendMessage]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, SendMessage)]


def shown(bot: Bot) -> list[SendMessage | SendRichMessage]:
    """Every message sent, the rich screens of the navigation included."""
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, SendMessage | SendRichMessage)]


def first_button(bot: Bot, n: int) -> InlineKeyboardButton:
    markup = sent(bot)[n].reply_markup
    assert isinstance(markup, InlineKeyboardMarkup)
    return markup.inline_keyboard[0][0]


def texts(bot: Bot) -> list[str]:
    return [m.text or "" for m in sent(bot)]


async def tick(uow: Uow, bot: Bot, config: Settings) -> None:
    await newbie_pings.run_pings(uow, bot, config)
