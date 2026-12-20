import pytest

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
