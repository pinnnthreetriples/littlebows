"""Sign-in limits of the site: whoever fails the robot check spends only their own address's tries,
neighbouring addresses share a limit of their own, and only the tunnel tells a visitor's address."""

from unittest.mock import Mock

import pytest
from aiohttp.test_utils import TestClient, make_mocked_request
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import web_access
from shop_bot.webchat import auth, human
from tests.webchat.conftest import BUYER

HOST = "games.test"  # the site's host (conftest.SITE)
SHOP = "shop.test"  # the shop's own domain: the same site answers there too


async def _code(maker: async_sessionmaker) -> str:
    async with maker() as session:
        uow = Uow(session)
        code = await web_access.new_code(uow, BUYER)
        await uow.commit()
    return code


@pytest.fixture
def checked(site_config: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    """Turnstile on: the token "good" is solved on the site's host, "shop" on the shop's domain,
    "elsewhere" on another site's."""
    monkeypatch.setattr(site_config, "turnstile_site_key", "site-key")
    monkeypatch.setattr(site_config, "turnstile_secret", SecretStr("secret"))
    solved_on = {"good": HOST, "shop": SHOP, "elsewhere": "evil.example"}

    async def ask(_secret: str, answer: str, _address: str) -> dict:
        return {"success": answer in solved_on, "hostname": solved_on.get(answer, HOST)}

    monkeypatch.setattr(human, "_ask", ask)


def _at(host: str, address: str) -> dict[str, str]:
    """A request to the page opened at `host`, from `address` (both as Cloudflare passes them)."""
    return {"Host": host, "CF-Connecting-IP": address}


def _from(address: str) -> dict[str, str]:
    return _at(HOST, address)


@pytest.mark.usefixtures("checked")
async def test_failed_checks_do_not_use_up_everyones_code_tries(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    for n in range(auth.OVERALL // auth.PER_ADDRESS):
        for _ in range(auth.PER_ADDRESS):
            tried = {"code": "x", "check": "bad"}
            assert (
                await site.post("/w/api/login", json=tried, headers=_from(f"10.{n}.0.1"))
            ).status == 403
    right = {"code": await _code(sessionmaker), "check": "good"}
    assert (await site.post("/w/api/login", json=right, headers=_from("10.99.0.1"))).status == 200


@pytest.mark.usefixtures("checked")
async def test_failed_checks_do_not_use_up_everyones_new_guests(site: TestClient) -> None:
    for n in range(auth.GUESTS_OVERALL // auth.GUESTS_PER_ADDRESS):
        for _ in range(auth.GUESTS_PER_ADDRESS):
            made = await site.post(
                "/w/api/guest", json={"check": "bad"}, headers=_from(f"10.{n}.0.1")
            )
            assert made.status == 403
    made = await site.post("/w/api/guest", json={"check": "good"}, headers=_from("10.99.0.1"))
    assert made.status == 200


@pytest.mark.usefixtures("checked")
async def test_a_token_counts_only_on_the_address_it_was_solved_at(site: TestClient) -> None:
    async def guest(check: str, headers: dict[str, str]) -> int:
        return (await site.post("/w/api/guest", json={"check": check}, headers=headers)).status

    assert await guest("elsewhere", _from("10.5.0.1")) == 403
    assert await guest("shop", _from("10.5.0.2")) == 403
    assert await guest("good", _at(SHOP, "10.5.0.3")) == 403
    assert await guest("shop", _at(SHOP, "10.5.0.4")) == 200
    assert await guest("good", _from("10.5.0.5")) == 200


async def test_neighbouring_addresses_share_a_limit_of_codes(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    for n in range(auth.PER_NETWORK // auth.PER_ADDRESS):
        for _ in range(auth.PER_ADDRESS):
            tried = await site.post(
                "/w/api/login", json={"code": "x"}, headers=_from(f"10.3.3.{n}")
            )
            assert tried.status == 401
    right = {"code": await _code(sessionmaker)}
    assert (await site.post("/w/api/login", json=right, headers=_from("10.3.3.200"))).status == 429
    assert (await site.post("/w/api/login", json=right, headers=_from("10.3.4.1"))).status == 200


def test_ipv6_neighbours_are_one_slash_64() -> None:
    attempts = auth.Attempts(per_address=1, overall=100, per_network=2)
    assert attempts.shared("2001:db8:0:1::1") and attempts.shared("2001:db8:0:1:ffff::2")
    assert not attempts.shared("2001:db8:0:1::3")
    assert attempts.shared("2001:db8:0:2::1")
    assert attempts.shared("10.0.0.1") and attempts.shared("10.0.0.2")
    assert not attempts.shared("10.0.0.3") and attempts.shared("10.0.1.3")


def _request(peer: str, header: str = "") -> object:
    transport = Mock()
    transport.get_extra_info.side_effect = lambda name, *_: (
        (peer, 1234) if name == "peername" else None
    )
    headers = {"CF-Connecting-IP": header} if header else {}
    return make_mocked_request("POST", "/w/api/login", headers=headers, transport=transport)


def test_only_the_tunnel_on_this_machine_tells_the_visitors_address() -> None:
    assert auth.address(_request("127.0.0.1", "203.0.113.7")) == "203.0.113.7"
    assert auth.address(_request("::1", "203.0.113.7")) == "203.0.113.7"
    assert auth.address(_request("198.51.100.2", "203.0.113.7")) == "198.51.100.2"
    assert auth.address(_request("198.51.100.2")) == "198.51.100.2"
    assert auth.address(_request("127.0.0.1")) == "127.0.0.1"
