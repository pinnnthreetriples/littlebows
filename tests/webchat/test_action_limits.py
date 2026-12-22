"""How often the site's users may act: a guest is held by its own limit and its network's, a
Telegram user only by its own, so guests in any number never lock a signed-in user out."""

import pytest
from aiogram.types import User
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import web_access
from shop_bot.webchat import auth, setup
from shop_bot.webchat.keys import DRIVER
from tests.webchat.conftest import BUYER

PER_USER, PER_NETWORK = 2, 4


@pytest.fixture
def small_limits(monkeypatch: pytest.MonkeyPatch) -> None:
    """Limits small enough to reach in a test; set before the site is built (`site`)."""
    monkeypatch.setattr(setup, "ACTIONS_PER_USER", PER_USER)
    monkeypatch.setattr(setup, "ACTIONS_PER_NETWORK", PER_NETWORK)


def _from(address: str, session: str = "") -> dict[str, str]:
    headers = {"CF-Connecting-IP": address}
    return headers | ({"Authorization": f"wcs {session}"} if session else {})


async def _guest(site: TestClient, address: str) -> str:
    made = await site.post("/w/api/guest", json={}, headers=_from(address))
    assert made.status == 200
    return (await made.json())["session"]


async def _say(site: TestClient, address: str, session: str) -> int:
    return (
        await site.post("/w/api/send", json={"text": "hi"}, headers=_from(address, session))
    ).status


async def _buyer(site: TestClient, maker: async_sessionmaker) -> str:
    async with maker() as session:
        uow = Uow(session)
        code = await web_access.new_code(uow, BUYER)
        await uow.commit()
    resp = await site.post("/w/api/login", json={"code": code})
    return (await resp.json())["session"]


async def test_guests_at_their_limits_do_not_lock_out_a_telegram_user(
    small_limits: None, site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    for n in range(3):
        address = f"10.{n}.0.1"
        guest = await _guest(site, address)
        assert [await _say(site, address, guest) for _ in range(PER_USER + 1)] == [
            200
        ] * PER_USER + [429]
    assert await _say(site, "10.50.0.1", await _buyer(site, sessionmaker)) == 200


async def test_guests_of_one_network_share_a_limit_a_telegram_user_does_not(
    small_limits: None, site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    for n in range(PER_NETWORK // PER_USER):
        guest = await _guest(site, f"10.7.7.{n}")
        for _ in range(PER_USER):
            assert await _say(site, f"10.7.7.{n}", guest) == 200
    late = await _guest(site, "10.7.7.100")
    assert await _say(site, "10.7.7.100", late) == 429
    assert await _say(site, "10.7.8.1", await _guest(site, "10.7.8.1")) == 200
    assert await _say(site, "10.7.7.101", await _buyer(site, sessionmaker)) == 200


async def test_one_network_makes_only_so_many_guests(site: TestClient) -> None:
    for n in range(auth.GUESTS_PER_NETWORK):
        await _guest(site, f"10.8.8.{n}")
    refused = await site.post("/w/api/guest", json={}, headers=_from("10.8.8.250"))
    assert refused.status == 429
    await _guest(site, "10.8.9.1")


async def test_a_press_on_a_message_number_too_big_is_refused(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    session = await _buyer(site, sessionmaker)
    for number in (2**63, 2**64, 0, -1, True):
        pressed = await site.post(
            "/w/api/press", json={"id": number, "data": "x"}, headers=_from("10.0.0.9", session)
        )
        assert pressed.status == 400, number


async def test_only_a_guests_network_goes_with_what_is_typed(
    site: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Wrong promo codes are counted by it (services/promo.py)."""
    guest, buyer = await _guest(site, "10.7.7.7"), await _buyer(site, sessionmaker)
    seen: list[str | None] = []

    async def say(_person: User, _text: str, network: str | None = None) -> list:
        seen.append(network)
        return []

    monkeypatch.setattr(site.app[DRIVER], "say", say)
    assert await _say(site, "10.7.7.7", guest) == await _say(site, "10.7.7.7", buyer) == 200
    assert seen == ["10.7.7.0/24", None]
