import pytest

from shop_bot.services.actions import normalize_url, valid_url


@pytest.mark.parametrize(
    ("raw", "url"),
    [
        ("@tgrfmarket_bot", "https://t.me/tgrfmarket_bot"),
        (" t.me/channel ", "https://t.me/channel"),
        ("telegram.me/x", "https://telegram.me/x"),
        ("https://example.com", "https://example.com"),
        ("@", "@"),
    ],
)
def test_normalize_url(raw: str, url: str) -> None:
    assert normalize_url(raw) == url


def test_bare_at_sign_stays_invalid() -> None:
    assert not valid_url(normalize_url("@"))
