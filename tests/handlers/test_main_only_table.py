"""Every section of the panel, every typed answer and every setting is either the main admin's
(services/main_only.py) or listed here as open to all admins. A new one is in neither list, so
this test fails until somebody decides whose it is. The sections that mix both have their actions
listed too."""

import pytest

from shop_bot.handlers.admin import (
    game_chests,
    game_limits,
    games,
    premium_offers,
    reels_edit,
    tariffs,
)
from shop_bot.handlers.admin.common import INPUTS, SECTIONS
from shop_bot.handlers.admin.settings import OPTIONS
from shop_bot.services import main_only

SECTIONS_FOR_ALL = {
    *("menu", "users", "order", "delivery_list", "notices", "scn"),
    *("broadcast", "repeat", "promo", "promow", "gprize"),
    *("screens", "editlang", "looks", "translate"),
    *("video_archive", "video_counts", "video_delivery", "video_sources", "video_starter"),
    *("videos_cloud", "vpeek", "vs_gift"),
    *(
        "stats",
        "st_act",
        "st_came",
        "st_cash",
        "st_fun",
        "st_fwho",
        "st_game",
        "st_new",
        "st_rep",
        "st_ask",
    ),
    *("st_promo", "st_scn", "st_site", "st_vid"),
}
INPUTS_FOR_ALL = {
    *("user_find", "user_videos", "user_tries", "promo_field", "notice_field", "scn_title"),
    *("broadcast_msg", "broadcast_variant", "broadcast_links"),
    *("repeat_title", "repeat_msg", "repeat_links", "repeat_interval", "repeat_time"),
    *("repeat_ltime", "repeat_until"),
    *("button_text", "button_icon", "button_url", "look_icon", "look_text"),
    *("screen_text", "screen_photo"),
    *("game_title", "game_cap", "reminder_hour"),
    *("prize_new_videos", "prize_new_weight", "prize_videos", "prize_weight"),
    *("prize_paid_weight", "prize_title"),
    *("tariff_new", "tariff_name", "tariff_text", "tariff_url"),
    *("video_add", "video_del", "video_cloud", "video_count", "video_premium"),
    *("video_source", "video_starter"),
}
SETTINGS_FOR_ALL = {"bot_description", "bot_short_description"}
# Of the sections with something of the main admin's: what is open to all in them.
ACTIONS_FOR_ALL = {
    "tariffs": {"toggle", "up", "down", "name", "url", "delask", "del", "buys"},
    "premium": {"buyers"},
    "games": {
        *("toggle", "title", "padd", "remind", "remind_hour", "streak", "new_game", "peek"),
        *("cap_videos", "cap_tries", "cap_budget"),
    },
    "reels": {"list", "item", "stats"},
}
QUESTIONS = {"price_stars", "price_usd", "remind_hour"}  # games._questions
ACTIONS = {
    "tariffs": set(tariffs.ACTIONS),
    "premium": {*premium_offers.ACTIONS, "handled"},
    "games": {
        *games.ACTIONS,
        *games.SWITCHES,
        *game_chests.ACTIONS,
        *game_limits.CAPS,
        *QUESTIONS,
    },
    "reels": {"list", *reels_edit.PRIZE_ACTIONS, *reels_edit.GAME_ACTIONS},
}


def test_every_section_is_in_one_list() -> None:
    assert set(SECTIONS) == SECTIONS_FOR_ALL | set(main_only.SECTIONS)
    assert not SECTIONS_FOR_ALL & set(main_only.SECTIONS)


def test_every_typed_answer_is_in_one_list() -> None:
    # «setting» is judged by its key: the test below
    assert set(INPUTS) == INPUTS_FOR_ALL | set(main_only.INPUTS) | {"setting"}
    assert not INPUTS_FOR_ALL & set(main_only.INPUTS)


def test_every_setting_of_the_panel_is_in_one_list() -> None:
    assert {o.key for o in OPTIONS} == SETTINGS_FOR_ALL | set(main_only.SETTINGS)
    assert not SETTINGS_FOR_ALL & set(main_only.SETTINGS)


@pytest.mark.parametrize("section", sorted(ACTIONS))
def test_every_action_of_a_mixed_section_is_in_one_list(section: str) -> None:
    rule = main_only.SECTIONS[section]
    assert isinstance(rule, dict)
    assert ACTIONS[section] == ACTIONS_FOR_ALL[section] | set(rule)
    assert not ACTIONS_FOR_ALL[section] & set(rule)
