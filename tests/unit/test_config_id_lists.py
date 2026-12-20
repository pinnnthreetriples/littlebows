import pytest
from pydantic import ValidationError

from shop_bot.config import Settings


def _ids(value: object) -> tuple[int, ...]:
    return Settings(bot_token="1:t", admin_ids=value).admin_ids  # type: ignore[arg-type]  # noqa: S106 - raw .env text on purpose; fake token


def test_json_list_of_admin_ids() -> None:
    assert _ids("[1,2]") == (1, 2)
    assert _ids(" [3, 3, 4] ") == (3, 4)


def test_comma_separated_admin_ids() -> None:
    assert _ids("5, 6,,7") == (5, 6, 7)


def test_a_set_of_admin_ids_is_sorted() -> None:
    assert _ids({9, 8}) == (8, 9)


def test_a_bare_number_is_not_an_id_list() -> None:
    with pytest.raises(ValidationError):
        _ids(5)
