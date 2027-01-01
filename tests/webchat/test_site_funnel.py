"""What the site records for «🌐 Сайт»: a browser opening the site counts once a day and leaves no
address anywhere, an account on the site counts as «now on the site», and a play made from the
site is marked as such (one made in Telegram is not)."""

import time
from datetime import date

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.base import Base
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.web_chat import SiteOpens
from shop_bot.repos import settings
from shop_bot.services import site_visits
from shop_bot.services.games.new_game import SWITCH
from shop_bot.services.site_visits import NOW_SECONDS, Online, Visitors
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webchat.conftest import SITE
from tests.webchat.test_routes import _signed_in

ADDRESS = "203.0.113.77"


@pytest.fixture(autouse=True)
def fresh(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(site_visits, "VISITORS", Visitors())
    monkeypatch.setattr(site_visits, "ONLINE", Online())


async def _hello(site: TestClient, agent: str) -> None:
    headers = {"CF-Connecting-IP": ADDRESS, "User-Agent": agent}
    assert (await site.get("/w/api/hello", headers=headers)).status == 200


async def _everything(maker: async_sessionmaker) -> str:
    """Every row of every table of the bot's database, as text."""
    async with maker() as session:
        found = [(await session.execute(select(t))).all() for t in Base.metadata.sorted_tables]
    return repr(found)


async def test_a_browser_counts_once_a_day_and_its_address_is_kept_nowhere(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _hello(site, "Firefox")
    await _hello(site, "Firefox")
    await _hello(site, "Chrome")  # another browser behind the same address
    async with sessionmaker() as session:
        rows = (await session.execute(select(SiteOpens.day, SiteOpens.visitors))).all()
    assert [visitors for _, visitors in rows] == [2]
    assert ADDRESS not in await _everything(sessionmaker)
    assert ADDRESS not in repr(vars(site_visits.VISITORS))


def test_a_new_day_forgets_the_browsers_of_the_last() -> None:
    visitors = Visitors()
    assert visitors.first_today(date(2026, 12, 1), ADDRESS, "Firefox")
    salt = vars(visitors)["_salt"]
    assert not visitors.first_today(date(2026, 12, 1), ADDRESS, "Firefox")
    assert visitors.first_today(date(2026, 12, 2), ADDRESS, "Firefox")
    assert vars(visitors)["_salt"] != salt and len(vars(visitors)["_seen"]) == 1


def test_a_flood_of_made_up_browsers_stops_being_counted(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(site_visits, "MAX_VISITORS", 3)
    visitors = Visitors()
    found = [visitors.first_today(date(2026, 12, 1), ADDRESS, f"bot {n}") for n in range(5)]
    assert found == [True, True, True, False, False]


def test_now_on_the_site_is_the_last_quarter_hour_and_the_open_pages() -> None:
    online, now = Online(), time.monotonic()
    online.seen(1, now - NOW_SECONDS - 1)
    online.seen(2, now - 60)
    online.opened(3)
    online.opened(3)  # two tabs
    online.closed(3)
    assert online.count(now) == 2  # 2 and 3; 1 is gone
    assert online.count(now + NOW_SECONDS + 1) == 1  # the other tab of 3 is still open
    online.closed(3)
    assert online.count() == 1  # 3 just left


async def test_signing_in_on_the_site_counts_as_now_on_it(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    headers = await _signed_in(site, sessionmaker)
    assert (await site.get("/w/api/me", headers=headers)).status == 200
    assert site_visits.ONLINE.count() == 1


async def test_a_play_from_the_site_is_refused_and_one_from_telegram_plays(
    site: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "1")
    game_id, _ = await open_game(sessionmaker)
    headers = await _signed_in(site, sessionmaker)
    refused = await site.post("/w/api/play", headers=headers, json={"url": f"{SITE}/"})
    assert refused.status == 403
    assert (await refused.json())["error"] == "telegram_only"
    body = {"game_id": game_id, "tier_id": None, "request_id": "site-play-1"}
    stale = {"Authorization": "dcs web.7001.9999999999.nonce.1.sig"}
    assert (await site.post("/api/play", headers=stale, json=body)).status == 401
    body = {**body, "request_id": "tg-play-1"}
    assert (await site.post("/api/play", headers=auth(PLAYER), json=body)).status == 200
    async with sessionmaker() as db:
        plays = dict((await db.execute(select(GamePlay.request_id, GamePlay.site))).all())
    assert plays == {"tg-play-1": False}
