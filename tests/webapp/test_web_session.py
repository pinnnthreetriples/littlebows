import hashlib
import hmac

import pytest
from aiohttp.test_utils import TestClient

from shop_bot.webapp import web_session
from shop_bot.webapp.auth import InitDataError
from tests.handlers.harness import TEST_TOKEN

USER = 5
NOW = 1_000_000.0


def test_a_session_names_its_user_and_version_and_expires() -> None:
    token = web_session.issue(TEST_TOKEN, USER, 300, 3, now=NOW)
    claims = web_session.verify(TEST_TOKEN, token, now=NOW + 299)
    assert (claims.user_id, claims.version) == (USER, 3)
    with pytest.raises(InitDataError, match="expired"):
        web_session.verify(TEST_TOKEN, token, now=NOW + 301)


def test_a_forged_or_foreign_session_is_rejected() -> None:
    token = web_session.issue(TEST_TOKEN, USER, 300, 1, now=NOW)
    forged = token.replace(f".{USER}.", ".1.", 1)
    for bad in (forged, "", "x.y", token + "0"):
        with pytest.raises(InitDataError):
            web_session.verify(TEST_TOKEN, bad, now=NOW)
    with pytest.raises(InitDataError, match="bad signature"):
        web_session.verify("2:other", token, now=NOW)


def test_a_token_of_another_shape_is_rejected() -> None:
    body = f"link.{USER}.{int(NOW) + 300}.nonce"
    token = f"{body}.{web_session._sign(TEST_TOKEN, body)}"
    with pytest.raises(InitDataError, match="wrong token"):
        web_session.verify(TEST_TOKEN, token, now=NOW)
    body = f"web.x.{int(NOW) + 300}.nonce.1"
    with pytest.raises(InitDataError, match="bad claims"):
        web_session.verify(TEST_TOKEN, f"{body}.{web_session._sign(TEST_TOKEN, body)}", now=NOW)


def test_a_session_given_before_the_move_still_opens() -> None:
    """The salt did not change with the module: sessions the open tabs keep stay valid."""
    body = f"web.{USER}.{int(NOW) + 300}.nonce.2"
    key = hashlib.sha256(b"discord-web-login:" + TEST_TOKEN.encode()).digest()
    token = f"{body}.{hmac.new(key, body.encode(), hashlib.sha256).hexdigest()}"
    assert web_session.verify(TEST_TOKEN, token, now=NOW).version == 2


async def test_an_expired_or_forged_session_is_refused_by_the_api(web: TestClient) -> None:
    old = web_session.issue(TEST_TOKEN, USER, -1, 1)
    other = web_session.issue("2:other", USER, 300, 1)
    for token in (old, other, "garbage"):
        headers = {"Authorization": f"{web_session.SCHEME}{token}"}
        assert (await web.get("/api/state", headers=headers)).status == 401
