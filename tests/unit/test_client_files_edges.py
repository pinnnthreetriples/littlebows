"""The video peek queue on our own server and the owner's sample files: a bad wait, a vanished
sample, a cover that cannot be taken."""

from pathlib import Path
from types import SimpleNamespace

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.repos.uow import Uow
from shop_bot.services import peek_queue, sample_files, sample_intake
from shop_bot.services.sample_intake import Incoming, Outcome, Sender, Wait
from tests.handlers.harness import TEST_TOKEN
from tests.stored_setting import stored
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


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(OWNER,), samples_dir=tmp_path / "samples")


async def test_a_wait_that_is_not_a_wait_is_none(uow: Uow) -> None:
    await stored(uow, "sample_wait:7", "not a wait at all")
    assert await sample_intake.get_wait(uow, OWNER) is None


async def test_a_file_for_a_sample_deleted_meanwhile_is_told_so_and_the_wait_ends(
    uow: Uow, bot: Bot, config: Settings
) -> None:
    await sample_intake.set_wait(uow, OWNER, "video", 999, 0)
    wait = Wait("video", 999, 10**12)
    by = Sender(OWNER, bot, config)
    answer = await sample_intake.receive(uow, by, wait, Incoming(True, "f", 100, "video/mp4"))
    assert answer == Outcome(sample_intake.GONE)
    assert await sample_intake.get_wait(uow, OWNER) is None


async def test_a_new_sample_without_a_cover_when_the_thumbnail_cannot_be_taken(
    uow: Uow, bot: Bot, config: Settings
) -> None:
    by = Sender(OWNER, bot, config)
    file = Incoming(
        True, "f", 100, "video/mp4", "Закат", thumb_id="t", thumb_size=sample_files.MAX_BYTES + 1
    )
    answer = await sample_intake.receive(uow, by, Wait("new", 0, 10**12), file)
    assert answer.text == sample_intake.ADDED and answer.sample_id is not None
    sample = await uow.samples.get(answer.sample_id)
    assert sample is not None and sample.cover_path is None and sample.title == "Закат"
