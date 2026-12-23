"""What no browser of ours sends: letters no token has are refused as any wrong token (not an
error of the server), a made-up scheme does not get into the page, one address does not count as
a crowd."""

from datetime import date

import pytest
from aiohttp.test_utils import TestClient

from shop_bot.services import site_visits, web_guests
from shop_bot.services.site_visits import Visitors
from shop_bot.webapp import signed
from tests.handlers.harness import TEST_TOKEN

ODD = "ж.ж.ж"


async def test_odd_letters_in_a_token_are_a_wrong_token(site: TestClient) -> None:
    for path, scheme in (("/w/api/me", "wcs"), ("/api/state", "dcs"), ("/api/state", "tma")):
        for token in (ODD, "hash=%D0%B6&auth_date=1", "ws.1.1.1.x.ж"):
            answer = await site.get(path, headers={"Authorization": f"{scheme} {token}"})
            assert answer.status == 401, (path, scheme, token)
    assert (await site.get(f"/w/file/{ODD}")).status == 404
    assert (await site.post("/w/api/link", json={"token": ODD})).status == 401


def test_odd_letters_in_an_address_or_a_start_link_are_refused() -> None:
    assert signed.verify(b"x", TEST_TOKEN, "1.99999999999.ж") is None
    assert signed.verify(b"x", TEST_TOKEN, "².99999999999.a") is None
    # Python converts no more than 4300 digits: a longer number is a wrong address, not an error
    for long in (f"{'9' * 4400}.99999999999.a", f"1.{'9' * 4400}.a"):
        assert signed.verify(b"x", TEST_TOKEN, long) is None
    link = web_guests.adopt_link("bot", TEST_TOKEN, web_guests.GUEST_MIN)
    start = link.split("?start=", 1)[1]
    assert web_guests.guest_of(TEST_TOKEN, start) == web_guests.GUEST_MIN
    assert web_guests.guest_of(TEST_TOKEN, start[:-1] + "ж") is None


async def test_the_page_takes_no_made_up_scheme(site: TestClient) -> None:
    html = await (await site.get("/w/", headers={"X-Forwarded-Proto": 'x"><i id="z">'})).text()
    assert 'id="z"' not in html and f'content="http://{site.host}:{site.port}/w/"' in html


def test_one_address_is_not_counted_as_a_crowd(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(site_visits, "MAX_PER_NETWORK", 2)
    visitors, day = Visitors(), date(2026, 12, 1)
    same = [visitors.first_today(day, f"2001:db8::{n}", f"bot {n}") for n in range(4)]
    assert same == [True, True, False, False]
    assert visitors.first_today(day, "10.0.0.1", "Firefox")
    assert visitors.first_today(date(2026, 12, 2), "2001:db8::1", "bot 1")
