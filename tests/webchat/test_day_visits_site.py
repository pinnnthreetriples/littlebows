"""A person on the site is a visit of the day there; a forgotten tab that re-reads itself is not."""

from datetime import datetime
from pathlib import Path

from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.db.models.visits import DayVisit
from shop_bot.repos.uow import Uow
from shop_bot.services import day_visits, web_access, web_guests
from shop_bot.services.web_guests import Merged
from shop_bot.webchat import routes
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import auth
from tests.webchat.conftest import BUYER, SITE

STATIC = Path(routes.__file__).parent / "static"


async def visits(maker: async_sessionmaker) -> list[tuple[int, str]]:
    await day_visits.drain()
    async with maker() as session:
        found = await session.execute(
            select(DayVisit.user_id, DayVisit.place).order_by(DayVisit.user_id, DayVisit.place)
        )
        return [(user_id, place) for user_id, place in found]


async def session_of(maker: async_sessionmaker, user_id: int = BUYER) -> dict[str, str]:
    """A session kept in the browser from an earlier day."""
    async with maker() as session:
        uow = Uow(session)
        token = await web_access.session_for(uow, TEST_TOKEN, user_id)
        await uow.commit()
    return {"Authorization": f"wcs {token}"}


async def test_opening_the_page_with_a_kept_session_is_a_visit(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    headers = await session_of(sessionmaker)
    assert (await site.get("/w/")).status == 200  # the page alone tells nothing of the person
    assert (await site.get("/w/api/hello")).status == 200
    assert (await site.get("/w/api/me", headers=headers)).status == 200  # a tab in the background
    assert await visits(sessionmaker) == []
    for _ in range(2):
        assert (await site.get("/w/api/me?seen", headers=headers)).status == 200
    assert await visits(sessionmaker) == [(BUYER, "site")]
    assert (await site.get("/w/api/me?seen")).status == 401


def test_the_page_says_whether_it_is_being_looked_at() -> None:
    script = (STATIC / "chat.js").read_text(encoding="utf-8")
    assert f'call(document.hidden ? "me" : "me?{routes.SEEN}")' in script


async def test_a_new_guest_and_what_they_press_are_of_the_site_not_of_the_bot(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    answer = await (await site.post("/w/api/guest", json={})).json()
    headers = {"Authorization": f"wcs {answer['session']}"}
    assert (await site.post("/w/api/send", json={"text": "/start"}, headers=headers)).status == 200
    [(guest, place)] = await visits(sessionmaker)
    assert web_guests.is_web_guest(guest) and place == "site"


async def test_typing_on_a_page_left_open_is_a_visit(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    headers = await session_of(sessionmaker)
    assert (await site.post("/w/api/send", json={"text": "привет"}, headers=headers)).status == 200
    assert await visits(sessionmaker) == [(BUYER, "site")]


async def test_the_game_refuses_site_sessions_and_counts_telegram_visits(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    headers = await session_of(sessionmaker)
    assert (await site.post("/w/api/play", json={"url": SITE}, headers=headers)).status == 403
    stale = {"Authorization": "dcs web.7001.9999999999.nonce.1.sig"}
    assert (await site.get("/api/state", headers=stale)).status == 401
    assert await visits(sessionmaker) == []
    assert (await site.get("/api/state", headers=auth(BUYER))).status == 200
    assert await visits(sessionmaker) == [(BUYER, "game")]


async def test_a_guest_who_moves_to_telegram_brings_their_days(
    migrated: async_sessionmaker,
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        guest = await web_guests.new_guest(uow)
        uow.add(User(id=777, first_name="Таня"))
        await uow.flush()
        at = datetime(2026, 12, 23, 9)
        await uow.day_visits.add(guest, "2026-12-22", "site", at)
        await uow.day_visits.add(guest, "2026-12-23", "site", at)
        await uow.day_visits.add(777, "2026-12-23", "site", at)  # the same day: one row stays
        await uow.commit()
        assert await web_guests.merge(uow, guest, 777) is Merged.MOVED
        await uow.commit()
        found = await session.execute(select(DayVisit.user_id, DayVisit.day).order_by(DayVisit.day))
        assert [tuple(row) for row in found] == [(777, "2026-12-22"), (777, "2026-12-23")]
