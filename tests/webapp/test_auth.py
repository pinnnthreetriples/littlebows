import time

import pytest

from shop_bot.webapp.auth import InitDataError, validate_init_data
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import PLAYER, init_data


def test_valid_init_data_gives_the_user() -> None:
    user = validate_init_data(init_data(), TEST_TOKEN)
    assert (user.id, user.first_name, user.language_code) == (PLAYER, "Анна", "ru")


def test_tampered_init_data_is_rejected() -> None:
    forged = init_data(PLAYER).replace(f"%3A+{PLAYER}", "%3A+1")
    assert forged != init_data(PLAYER)
    with pytest.raises(InitDataError, match="signature"):
        validate_init_data(forged, TEST_TOKEN)


def test_data_signed_with_another_token_is_rejected() -> None:
    with pytest.raises(InitDataError):
        validate_init_data(init_data(token="2:other"), TEST_TOKEN)  # noqa: S106 - fake token


def test_expired_init_data_is_rejected() -> None:
    old = int(time.time()) - 24 * 3600 - 5
    with pytest.raises(InitDataError, match="expired"):
        validate_init_data(init_data(auth_date=old), TEST_TOKEN)
    recent = int(time.time()) - 3600
    assert validate_init_data(init_data(auth_date=recent), TEST_TOKEN).id == PLAYER


def test_init_data_from_the_future_is_rejected() -> None:
    with pytest.raises(InitDataError, match="expired"):
        validate_init_data(init_data(auth_date=int(time.time()) + 3600), TEST_TOKEN)


@pytest.mark.parametrize("raw", ["", "garbage", "auth_date=1&user=%7B%7D", "hash=abc"])
def test_missing_or_malformed_init_data_is_rejected(raw: str) -> None:
    with pytest.raises(InitDataError):
        validate_init_data(raw, TEST_TOKEN)


def test_a_repeated_field_is_rejected() -> None:
    with pytest.raises(InitDataError, match="repeated"):
        validate_init_data(init_data() + "&auth_date=1", TEST_TOKEN)
