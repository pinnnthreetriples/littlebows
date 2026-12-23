"""Section visits: only the first visit of a user to a section is kept, and the start-up seed
notes when the tracking began."""

import logging
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.visits import SectionVisit
from shop_bot.repos.uow import Uow
from shop_bot.services.seed import seed
from shop_bot.services.seed_data import VISITS_SINCE


async def _rows(maker: async_sessionmaker) -> list[tuple[int, str]]:
    async with maker() as session:
        found = await session.execute(
            select(SectionVisit.user_id, SectionVisit.section).order_by(
                SectionVisit.user_id, SectionVisit.section
            )
        )
        return [(r[0], r[1]) for r in found]


async def test_repeated_visits_make_one_row_and_survive_new_sessions(
    sessionmaker: async_sessionmaker,
) -> None:
    for _ in range(2):
        async with sessionmaker() as session:
            uow = Uow(session)
            await uow.visits.mark(5, "videos")
            await uow.visits.mark(5, "videos")
            await uow.visits.mark(5, "games")
            await uow.visits.mark(6, "videos")
            await uow.commit()
    assert await _rows(sessionmaker) == [(5, "games"), (5, "videos"), (6, "videos")]
    async with sessionmaker() as session:
        first = await session.scalar(select(func.min(SectionVisit.first_at)))
    assert isinstance(first, datetime)


async def test_the_seed_notes_when_tracking_began_once(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        first = await Uow(session).settings.get(VISITS_SINCE)
        assert datetime.fromisoformat(first).tzinfo is None  # naive UTC, like the database
        await seed(session)  # every start-up: the first moment stays
        assert await Uow(session).settings.get(VISITS_SINCE, fresh=True) == first


async def test_a_failed_insert_is_logged_and_leaves_the_transaction_usable(
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.WARNING)
    async with sessionmaker() as session:
        uow = Uow(session)
        # a write of the caller, pending in the transaction
        await uow.settings.set("video_min", "7")
        real = session.execute

        async def locked(stmt: Any, *args: Any, **kwargs: Any) -> Any:
            if str(getattr(stmt, "table", "")) == SectionVisit.__tablename__:
                raise OperationalError("INSERT", {}, Exception("database is locked"))
            return await real(stmt, *args, **kwargs)

        monkeypatch.setattr(session, "execute", locked)
        await uow.visits.mark(5, "videos")  # does not raise
        monkeypatch.undo()
        await uow.commit()
    assert "Could not record the visit" in caplog.text
    async with sessionmaker() as session:
        assert await Uow(session).settings.get("video_min", fresh=True) == "7"
    assert await _rows(sessionmaker) == []


async def test_a_known_visit_writes_nothing(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.visits.mark(5, "games")
        await uow.commit()
        real = session.execute

        async def only_reads(stmt: Any, *args: Any, **kwargs: Any) -> Any:
            assert not hasattr(stmt, "table"), "an insert of a known visit"
            return await real(stmt, *args, **kwargs)

        monkeypatch.setattr(session, "execute", only_reads)
        await uow.visits.mark(5, "games")
