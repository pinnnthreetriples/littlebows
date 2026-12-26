"""The owner's report on the invoices and the players (services/games/asked_report.py), against numbers
counted by hand; and that a reminder, a block and a return are written down when they happen."""

from datetime import datetime, timedelta

import pytest
from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.config import Settings
from shop_bot.db.models.contacts import BACK, LEFT, REMINDED, ContactMove
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.span import Span
from shop_bot.repos.stats import Money
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.games import reminder
from shop_bot.services.games.asked_report import Place, report
from shop_bot.services.games.reminder import send_reminders
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import Unreachable
from shop_bot.services.places import game_place
from tests.handlers.stats_data import add_invoice, add_play, add_user
from tests.unit.test_games_reminder import DAY_ONE, _at, _links, _player, bot, config, no_pause

__all__ = ["bot", "config", "no_pause"]  # the fixtures of the reminder's tests

ADMIN = 9
START = datetime(2026, 12, 20, 21)  # a midnight in Moscow
END = START + timedelta(days=1)
SPAN = Span(START, END, frozenset({ADMIN}))
DAYS = ("2026-12-21", "2026-12-21")
LATER = END + timedelta(days=5)


async def _moves(uow: Uow) -> list[tuple[int, str]]:
    rows = await uow.session.execute(
        select(ContactMove.user_id, ContactMove.kind).order_by(ContactMove.id)
    )
    return [(user_id, kind) for user_id, kind in rows]


def _people(session: AsyncSession) -> None:
    for uid in (1, 2, 3, ADMIN):
        add_user(session, uid)


async def test_an_empty_base_has_nothing_to_tell(uow: Uow) -> None:
    found = await report(uow, SPAN, DAYS, LATER)
    assert (found.places, found.refusals, found.asked, found.paid) == ([], {}, 0, 0)
    assert (found.reminded, found.played, found.blocked, found.back) == (0, 0, 0, 0)
    assert found.since is None


async def test_the_invoices_are_counted_by_the_screen_they_were_asked_from(uow: Uow) -> None:
    s, noon = uow.session, START + timedelta(hours=12)
    _people(s)
    await s.flush()
    tries = {"kind": "game_tries", "method": "stars", "stars": 100}
    await add_invoice(s, 1, START, place="wheel", **tries)  # the first moment of the day
    await add_invoice(s, 2, noon, place="wheel", status="pending", **tries)
    await add_invoice(s, 1, noon, place="wheel", stars_charge_id="gone", **tries)
    back = {"payload": "inv", "currency": "XTR", "total_amount": 100, "status": "refunded"}
    s.add(StarsPayment(charge_id="gone", **back))
    await add_invoice(s, 1, noon, place="wheel", kind="game_stars", method="cryptobot", cents=250)
    await add_invoice(s, 1, noon, place="bot", kind="video", stars=30)
    await add_invoice(s, 1, noon, place="bot", kind="premium", stars=70, status="expired")
    await add_invoice(s, 1, noon, **tries)  # an older one: its screen is not known
    # Not of the day, of an admin, given by a 100% code.
    await add_invoice(s, 1, START - timedelta(seconds=1), place="wheel", **tries)
    await add_invoice(s, 1, END, place="wheel", **tries)
    await add_invoice(s, ADMIN, noon, place="wheel", **tries)
    await add_invoice(s, 1, noon, place="wheel", kind="game_tries", method="promo")
    found = await report(uow, SPAN, DAYS, LATER)
    assert found.places[0] == Place("wheel", None, 4, 2, Money(100, 250))
    assert {(p.name, p.kind): (p.asked, p.paid, p.money) for p in found.places[1:]} == {
        ("bot", "video"): (1, 1, Money(30)),
        ("bot", "premium"): (1, 0, Money()),
        (None, None): (1, 1, Money(100)),
    }
    assert (found.asked, found.paid) == (7, 4)


async def test_a_play_counts_for_a_reminder_only_within_its_day(uow: Uow) -> None:
    s, sent = uow.session, START + timedelta(hours=16)
    _people(s)
    await s.flush()
    s.add_all(ContactMove(user_id=uid, kind=REMINDED, at=sent) for uid in (1, 2, 3, ADMIN))
    await add_play(s, 1, sent - timedelta(seconds=1))  # before it
    await add_play(s, 1, sent + timedelta(hours=23, minutes=59))
    await add_play(s, 1, sent + timedelta(hours=1), free=False)  # the second play adds nothing
    await add_play(s, 2, sent)  # at the very moment of it
    await add_play(s, 3, sent + timedelta(hours=24))  # too late
    await add_play(s, ADMIN, sent + timedelta(hours=1))
    found = await report(uow, SPAN, DAYS, sent + timedelta(days=1))
    assert (found.reminded, found.played, found.since) == (3, 2, sent)
    # Its day is not over yet: nothing is judged.
    early = await report(uow, SPAN, DAYS, sent + timedelta(hours=23))
    assert (early.reminded, early.played) == (0, 0)


async def test_the_blocks_and_the_returns_are_people_of_the_period(uow: Uow) -> None:
    _people(uow.session)
    await uow.flush()
    for uid, kind, hours in (
        *((1, LEFT, 1), (1, BACK, 2), (1, LEFT, 3)),  # one person, twice
        *((2, LEFT, -1), (2, BACK, 5)),  # left the day before
        *((3, LEFT, 24), (ADMIN, LEFT, 1)),
    ):
        uow.add(ContactMove(user_id=uid, kind=kind, at=START + timedelta(hours=hours)))
    await uow.flush()
    found = await report(uow, SPAN, DAYS, LATER)
    assert (found.blocked, found.back) == (1, 2)


async def test_only_a_change_is_written_down(uow: Uow) -> None:
    _people(uow.session)
    await uow.flush()
    await uow.users.unblock(1)  # was never away
    await uow.users.mark_blocked([1, 2])
    await uow.users.mark_blocked([1, 2])  # another message that did not reach them
    await uow.users.unblock(1)
    await uow.users.touch(2, "two", "Two", "start")  # writes to the bot again
    await uow.users.touch(2, "two", "Two", "start")
    await uow.commit()
    assert await _moves(uow) == [(1, LEFT), (2, LEFT), (1, BACK), (2, BACK)]
    user = await uow.users.get(2)
    assert user is not None and not user.blocked


async def test_a_reminder_is_written_down_only_when_it_went_out(
    uow: Uow, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _links(uow)
    await _player(uow, 1)
    await _player(uow, 2)
    real = reminder.send_screen

    async def left(bot: Bot, chat_id: int, *rest: object, **more: object) -> object:
        if chat_id == 2:
            raise Unreachable("blocked")
        return await real(bot, chat_id, *rest, **more)

    monkeypatch.setattr(reminder, "send_screen", left)
    _at(monkeypatch, DAY_ONE)
    assert await send_reminders(uow, bot, config) == 2
    assert sorted(await _moves(uow)) == [(1, REMINDED), (2, LEFT)]


async def test_old_rows_go_with_the_journal(uow: Uow, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(admin_journal, "_trimmed", None)
    _people(uow.session)
    await uow.flush()
    old = utc_now() - admin_journal.KEEP
    uow.add(ContactMove(user_id=1, kind=LEFT, at=old - timedelta(days=1)))
    uow.add(ContactMove(user_id=2, kind=LEFT, at=old + timedelta(days=1)))
    await uow.commit()
    await admin_journal.trim_journal(uow, utc_now())
    assert await _moves(uow) == [(2, LEFT)]


@pytest.mark.parametrize("word", ["wheel ", "Wheel", "bot", "", None, 5, ["wheel"], "x" * 100])
def test_a_word_out_of_the_list_is_left_out(word: object) -> None:
    assert game_place(word) is None
    assert game_place("wheel") == "wheel"
