"""The list of settings (repos/settings_list.py) and what SettingsRepo does with a mistake: the bot
logs it and goes on, a test fails (tests/conftest.py puts a function that raises in)."""

import logging

import pytest

from shop_bot.handlers.admin import game_ask, staff_inputs, stars_pool, video_prices, video_starter
from shop_bot.handlers.admin import settings as settings_panel
from shop_bot.repos import settings
from shop_bot.repos.settings import DEFAULTS, int_of
from shop_bot.repos.settings_list import KNOWN, NUMBER, NUMBERS, Known, known
from shop_bot.repos.uow import Uow
from shop_bot.services import video_counts
from shop_bot.services.games import (
    antifraud,
    editor,
    first_paid,
    room_editor,
    video_price,
    withdraw,
)
from shop_bot.services.games import limits as caps
from shop_bot.services.games import stoploss as week
from shop_bot.services.games.reels import editor as reels
from shop_bot.webapp import admin_api

LOGGED = settings.mistake  # what the bot runs with: the tests' own one raises
CENTS_MAX = game_ask.PRICE_MAX_DOLLARS * 100
STARS_OR_NONE = (0, room_editor.STARS_MAX)
COUNTED = (0, 10**video_counts.MAX_DIGITS - 1)
# The number -> the bounds of its writers, the widest of them when there are several.
WRITERS: dict[str, tuple[int, int]] = {
    "invoice_minutes": (1, settings_panel.INVOICE_MINUTES_MAX),
    "stars_bot_limit": (0, stars_pool.LIMIT_MAX),
    "video_price_cents": (1, CENTS_MAX),
    "video_price_stars": (1, video_prices.STARS_MAX),
    **dict.fromkeys(("video_options", "video_min", "video_max"), (1, video_prices.COUNT_MAX)),
    **dict.fromkeys(("video_bought_month", "video_in_stock"), COUNTED),
    "video_starter_count": (1, video_starter.COUNT_MAX),
    "game_try_price_cents": (1, max(CENTS_MAX, admin_api.CENTS[1])),
    "game_try_price_stars": (1, max(game_ask.STARS_MAX, admin_api.STARS[1], room_editor.PRICE_MAX)),
    "game_star_packs": (1, room_editor.PACK_MAX),
    "video_price_tries": (min(video_price.PRICES), max(video_price.PRICES)),
    "stoploss_factor": (round(week.LOW * 1000), round(week.HIGH * 1000)),
    **dict.fromkeys(("room_top_deposit", "room_free_cap"), STARS_OR_NONE),
    "first_paid_plays": (0, first_paid.PLAYS_MAX),
    "first_paid_boost_pct": first_paid.BOOST_RANGE,
    "withdraw_min": (1, withdraw.MIN_MAX),
    **dict.fromkeys(("gift_super_stars", "gift_full_stars", "gift_full_tariff"), STARS_OR_NONE),
    "gift_super_videos": (1, room_editor.GIFT_VIDEOS_MAX),
    **dict.fromkeys(caps.KEYS.values(), (0, editor.CAP_MAX)),
    **reels.SETTINGS,
    "luck_reminder_hour": (min(editor.HOURS), max(editor.HOURS)),
    "staff_stars_in_micros": staff_inputs.STARS_FX_BOUNDS,
    "staff_stars_out_micros": staff_inputs.STARS_FX_BOUNDS,
    "staff_crypto_fee_bps": staff_inputs.CRYPTO_FEE_BOUNDS,
}
# Numbers nothing in the bot writes: only their defaults, or a row put in by hand.
UNWRITTEN = {
    *("premium_hold_minutes", "premium_hold_strikes", "premium_default_price_stars"),
    *("premium_default_price_cents", "premium_default_stock", "stoploss_min_plays"),
    "withdraw_wager_x",
}


@pytest.fixture
def as_in_production(monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture) -> None:
    monkeypatch.setattr(settings, "mistake", LOGGED)
    monkeypatch.setattr(settings, "_told", set())
    caplog.set_level(logging.ERROR)


def test_no_name_is_listed_twice() -> None:
    names = [line.name for line in KNOWN]
    assert sorted(set(names)) == sorted(names)


@pytest.mark.parametrize("line", KNOWN, ids=lambda line: line.name)
def test_every_default_fits_its_own_line(line: Known) -> None:
    assert line.fits(line.default or "")
    assert (line.low < line.high) is (line.kind in (NUMBER, NUMBERS))  # only numbers have bounds


def test_the_bounds_are_what_the_writers_accept() -> None:
    numbers = {k.name: (k.low, k.high) for k in KNOWN if k.kind in (NUMBER, NUMBERS)}
    assert {name: numbers[name] for name in numbers if name not in UNWRITTEN} == WRITERS
    assert numbers["withdraw_wager_x"] == (0, antifraud.WAGER_MAX)  # what its reader takes


@pytest.mark.parametrize(
    ("name", "good", "bad"),
    [
        ("stars_enabled", ("0", "1"), ("", "on", "2")),
        ("invoice_minutes", ("1", "44640"), ("", "0", "44641", "-5", " 5", "5.0", "час", "²")),
        ("video_in_stock", ("", "0", "999999999"), ("-1", "1 240")),
        ("video_options", ("1", "1,5,10"), ("", "1,", "1, 5", "0,5", "1;5")),
        ("stars_bot_since", ("", "2026-12-23T10:00:00"), ("yesterday",)),
        ("payments_check", ("", '{"day": ""}'), ("{",)),
        ("bot_description", ("", "что угодно"), ()),
    ],
)
def test_what_fits_a_kind(name: str, good: tuple[str, ...], bad: tuple[str, ...]) -> None:
    line = known(name)
    assert line is not None
    assert [v for v in good if not line.fits(v)] == [] == [v for v in bad if line.fits(v)]


@pytest.mark.parametrize("name", ["edit_mode:42", "look_style:pager_prev", "premium_conflict_7"])
def test_a_name_with_an_id_is_known_by_its_start(name: str) -> None:
    line = known(name)
    assert line is not None and name.startswith(line.name)


@pytest.mark.parametrize("name", ["", "42", "edit_mode", "edit_mode:", "video_min5", "video_min:5"])
def test_what_only_looks_like_a_name_is_not_known(name: str) -> None:
    assert known(name) is None


async def test_a_mistake_fails_a_test(uow: Uow) -> None:
    with pytest.raises(AssertionError, match="video_prise_cents: there is no such name"):
        await uow.settings.get("video_prise_cents")
    with pytest.raises(AssertionError, match="no such name"):
        await uow.settings.many(["video_min", "video_mix"])
    with pytest.raises(AssertionError, match="no such name"):
        await uow.settings.set("video_mix", "1")
    with pytest.raises(AssertionError, match="read as a switch, but it is a whole number"):
        await uow.settings.get_bool("video_min")
    with pytest.raises(AssertionError, match="read as a whole number, but it is a switch"):
        await uow.settings.get_int("stars_enabled")
    with pytest.raises(AssertionError, match="read as a whole number, but it is a text"):
        int_of("bot_description", "5")
    with pytest.raises(AssertionError, match="does not fit"):
        await uow.settings.set("video_min", "0")


@pytest.mark.usefixtures("as_in_production")
async def test_the_bot_logs_a_mistake_once_and_works_as_before(
    uow: Uow, caplog: pytest.LogCaptureFixture
) -> None:
    repo = uow.settings
    for _ in range(3):
        assert await repo.get("video_prise_cents") == ""
        assert await repo.get_int("video_prise_cents") == 0
        assert await repo.get_bool("video_prise_cents") is False
        assert await repo.many(["video_prise_cents"]) == {"video_prise_cents": ""}
    assert await repo.get_int("stars_enabled") == 1  # the wrong kind: read as it always was
    assert await repo.get_bool("video_min") is True
    assert [record.levelname for record in caplog.records] == ["ERROR"] * 3
    assert [str(record.args[0]) for record in caplog.records if record.args] == [
        "video_prise_cents",
        "stars_enabled",
        "video_min",
    ]


@pytest.mark.usefixtures("as_in_production")
async def test_the_bot_saves_a_wrong_value_and_never_logs_it(
    uow: Uow, caplog: pytest.LogCaptureFixture
) -> None:
    for key in ("stars_bot_pool", "no_such_token", "video_min"):
        await uow.settings.set(key, "hidden-value")
        assert await uow.settings.get(key) == "hidden-value"
    assert await uow.settings.get_int("video_min") == int(DEFAULTS["video_min"])  # as int_of does
    assert len(caplog.records) == 3 and "hidden-value" not in caplog.text
