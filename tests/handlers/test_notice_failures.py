"""One user, rule or timer that breaks never stops the other notifications, and a message that did
not go out leaves no working code."""

from datetime import timedelta

import pytest
from sqlalchemy import select, update

from shop_bot.db.models.notices import NoticeSend
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.notices import NoticeRepo
from shop_bot.services.lifetime import utc_now
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.notices import delivery
from tests.handlers.harness import USER_ID
from tests.handlers.test_notices import _edits, _joined, _rule, _sends, _tick

FIRST, SECOND = USER_ID, USER_ID + 1


def _break(monkeypatch: pytest.MonkeyPatch, name: str, bad: int, at: int) -> list[int]:
    """`delivery.<name>` raises when its argument number `at` is `bad`; whom it was called for."""
    real, seen = getattr(delivery, name), []

    async def broken(*args, **kwargs):
        seen.append(args[at])
        if args[at] == bad:
            raise RuntimeError("a bug")
        return await real(*args, **kwargs)

    monkeypatch.setattr(delivery, name, broken)
    return seen


async def _two_users(sessionmaker) -> None:
    await _joined(sessionmaker, 40, FIRST)  # joined first: goes first
    await _joined(sessionmaker, 35, SECOND)


async def _state(sessionmaker, user_id: int) -> tuple[str, list[bool]]:
    """The user's send row and whether each of their codes works."""
    async with sessionmaker() as session:
        row = await session.scalar(select(NoticeSend).where(NoticeSend.user_id == user_id))
        codes = await session.scalars(select(PromoCode).where(PromoCode.owner_id == user_id))
        return row.status, [code.active for code in codes]


@pytest.mark.parametrize(("name", "at"), [("render", 4), ("send", 1), ("issue_promo", 3)])
async def test_a_crash_for_one_user_voids_the_code_and_the_next_user_is_told(
    sessionmaker, bot, config, monkeypatch, name, at
) -> None:
    seen = _break(monkeypatch, name, FIRST, at)
    await _rule(sessionmaker)
    await _two_users(sessionmaker)
    await _tick(sessionmaker, bot, config)
    assert _sends(bot, FIRST) == [] and len(_sends(bot, SECOND)) == 1
    status, codes = await _state(sessionmaker, FIRST)
    assert status == "failed" and not any(codes)
    assert await _state(sessionmaker, SECOND) == ("live", [True])
    await _tick(sessionmaker, bot, config)
    assert seen.count(FIRST) == 1  # never a second attempt


async def test_a_crash_before_the_row_is_written_is_not_tried_for_ever(
    sessionmaker, bot, config, monkeypatch
) -> None:
    real, seen = NoticeRepo.add_send, []

    async def broken(self, notice_id, user_id):
        seen.append(user_id)
        if seen == [FIRST]:
            raise RuntimeError("a bug")
        return await real(self, notice_id, user_id)

    monkeypatch.setattr(NoticeRepo, "add_send", broken)
    await _rule(sessionmaker)
    await _two_users(sessionmaker)
    await _tick(sessionmaker, bot, config)
    await _tick(sessionmaker, bot, config)
    assert _sends(bot, FIRST) == [] and len(_sends(bot, SECOND)) == 1
    assert await _state(sessionmaker, FIRST) == ("failed", [])


async def test_a_code_that_arrived_keeps_working_when_its_row_is_not_saved(
    sessionmaker, bot, config, monkeypatch
) -> None:
    real, seen = SLOTS.pin, []

    async def broken(user_id, *args, **kwargs):
        seen.append(user_id)
        if user_id == FIRST:
            raise RuntimeError("a bug")
        return await real(user_id, *args, **kwargs)

    monkeypatch.setattr(SLOTS, "pin", broken)
    await _rule(sessionmaker)
    await _two_users(sessionmaker)
    await _tick(sessionmaker, bot, config)
    await _tick(sessionmaker, bot, config)
    assert len(_sends(bot, FIRST)) == len(_sends(bot, SECOND)) == 1
    assert await _state(sessionmaker, FIRST) == ("live", [True])


async def test_a_broken_rule_stops_neither_the_next_rule_nor_the_timers(
    sessionmaker, bot, config, monkeypatch
) -> None:
    broken_rule = await _rule(sessionmaker, promo_value=0)
    await _rule(sessionmaker, fast_first=0, fast_last=0)
    await _joined(sessionmaker, 40, FIRST)
    real = NoticeRepo.due_users

    async def due_users(self, notice, *args):
        if notice.id == broken_rule:
            raise RuntimeError("a bug")
        return await real(self, notice, *args)

    monkeypatch.setattr(NoticeRepo, "due_users", due_users)
    await _tick(sessionmaker, bot, config)
    assert len(_sends(bot, FIRST)) == 1  # the second rule's
    async with sessionmaker() as session:
        await session.execute(update(NoticeSend).values(expires_at=utc_now() + timedelta(hours=1)))
        await session.commit()
    await _tick(sessionmaker, bot, config)
    assert len(_edits(bot)) == 1


async def test_a_broken_timer_does_not_stop_the_others_nor_stay_the_oldest(
    sessionmaker, bot, config, monkeypatch
) -> None:
    await _rule(sessionmaker, fast_first=0, fast_last=0)
    await _two_users(sessionmaker)
    await _tick(sessionmaker, bot, config)
    async with sessionmaker() as session:
        long_ago = utc_now() - timedelta(hours=2)
        await session.execute(
            update(NoticeSend).values(
                expires_at=utc_now() + timedelta(hours=1), touched_at=long_ago
            )
        )
        await session.commit()
    monkeypatch.setattr(delivery, "EDITS_PER_TICK", 1)
    seen = _break(monkeypatch, "render", FIRST, 4)
    await _tick(sessionmaker, bot, config)
    await _tick(sessionmaker, bot, config)
    assert seen == [FIRST, SECOND]
    assert [e.chat_id for e in _edits(bot)] == [SECOND]
    monkeypatch.setattr(delivery, "EDITS_PER_TICK", 20)
    async with sessionmaker() as session:  # both have something new to show again
        await session.execute(update(NoticeSend).values(shown=""))
        await session.commit()
    await _tick(sessionmaker, bot, config)
    assert [e.chat_id for e in _edits(bot)] == [SECOND, SECOND]
