"""The video peek queue on our own server: the too big videos are put back."""

from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.services import peek_queue
from tests.handlers.harness import TEST_TOKEN
from tests.unit.pings_fakes import bot as bot
from tests.unit.test_peek_queue import LIMIT, POST, LocalBot, add, peek_of

OWNER = 7


class Stop(Exception):
    pass


async def _stop(_seconds: float) -> None:
    raise Stop


async def test_the_queue_starting_on_our_server_puts_the_too_big_videos_back(
    sessionmaker: async_sessionmaker, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    link_id = await add(sessionmaker, POST.format(40))
    async with sessionmaker() as session:
        session.add(VideoPeek(link_id=link_id, state="big", attempts=3, error="", size=LIMIT + 1))
        await session.commit()
    monkeypatch.setattr(peek_queue, "asyncio", SimpleNamespace(sleep=_stop))
    config = Settings(bot_token=TEST_TOKEN, peeks_dir=tmp_path / "peeks")
    with pytest.raises(Stop):
        await peek_queue.run_peeks(LocalBot(None, 1, tmp_path / "disk"), sessionmaker, config)
    row = await peek_of(sessionmaker, link_id)
    assert row.state != "big" and row.attempts < 3  # tried again from the start
