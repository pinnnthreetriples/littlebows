"""Every setting of the shop, one line each: its name, its kind, its default and, for a number, its
bounds.

A setting is a text under a name (repos/settings.py). A name that is not here would read as "",
which means «off» or 0, so SettingsRepo tells of it, and of a value that does not fit its line.
tests/architecture/test_settings_names.py holds the names the code uses, the backup and the
admins' journal to this list.

The bounds are the widest ones the setting's writers accept: the bot's panel, the Mini App's
editor, the jobs."""

import json
import re
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum


class Kind(StrEnum):
    SWITCH = "switch"  # "1" is on, "0" is off
    NUMBER = "whole number"
    NUMBERS = "list of whole numbers"  # "1,5": the bounds are of each one
    MOMENT = "moment"  # ISO, naive UTC
    JSON = "JSON"
    TEXT = "text"


SWITCH, NUMBER, NUMBERS, MOMENT, JSON, TEXT = Kind
WHOLE = re.compile(r"-?[0-9]+")


@dataclass(frozen=True)
class Known:
    name: str  # one that ends in ":" or "_" is the start of many names: an id comes after it
    kind: Kind
    default: str | None = None  # None: there is none, and while not set it reads as ""
    low: int = 0
    high: int = 0
    secret: bool = False  # a token or a password: a copy of the database goes without it

    def fits(self, value: str) -> bool:
        """Whether this may be stored; "" is «not set» for a setting that has no default."""
        if not value:
            return not self.default
        try:
            if self.kind is SWITCH:
                return value in ("0", "1")
            if self.kind in (NUMBER, NUMBERS):
                parts = value.split(",") if self.kind is NUMBERS else [value]
                return all(WHOLE.fullmatch(p) and self.low <= int(p) <= self.high for p in parts)
            if self.kind is MOMENT:
                datetime.fromisoformat(value)
            elif self.kind is JSON:
                json.loads(value)
        except ValueError:
            return False
        return True


KNOWN = (
    # The ways to pay, and the bot that takes the stars (services/stars_bot.py, stars_pool.py)
    Known("cryptobot_enabled", SWITCH, "1"),
    Known("stars_enabled", SWITCH, "1"),
    Known("invoice_minutes", NUMBER, "60", 1, 44_640),  # CryptoBot's limit: 31 days
    Known("stars_bot_token", TEXT, secret=True),
    Known("stars_bot_previous", JSON, secret=True),  # the replaced bots still listening
    Known("stars_bot_pool", JSON, secret=True),  # the spare bots that take over in turn
    Known("stars_bot_since", MOMENT),  # when the current bot began taking stars
    Known("stars_bot_limit", NUMBER, None, 0, 10_000_000),  # 0: no limit
    Known("stars_bot_pool_warned", MOMENT),  # the since of the bot the alert was sent for
    Known("payments_check", JSON),  # when it last worked, what the admins were told
    # The videos: the shop
    Known("video_price_cents", NUMBER, "100", 1, 10_000_000),
    Known("video_price_stars", NUMBER, "80", 1, 100_000),
    Known("video_options", NUMBERS, "1,5", 1, 10_000),
    Known("video_min", NUMBER, "1", 1, 10_000),
    Known("video_max", NUMBER, "50", 1, 10_000),
    Known("video_bought_month", NUMBER, None, 0, 999_999_999),  # services/video_counts.py
    Known("video_bought_daily", TEXT),  # "6-10" or "8"
    Known("video_in_stock", NUMBER, None, 0, 999_999_999),
    # The videos: where they come from. A channel is its id or @name.
    Known("video_channel_id", TEXT),
    Known("video_starter_channel", TEXT),
    Known("video_premium_channel", TEXT),
    Known("video_starter_count", NUMBER, "5", 1, 1000),
    Known("video_starter_enabled", SWITCH, "0"),
    Known("video_cloud_folder", TEXT),  # what «🔄 Обновить» reads again
    Known("deleter_session", TEXT, secret=True),  # encrypted MTProto session (secret_box.py)
    Known("deleter_account", JSON),  # public info & last rights check of the deleter account
    # Hidden in the admins' journal, but no secret: the backup keeps it, without the password.
    Known("mailru_login", TEXT),
    Known("mailru_app_password", TEXT, secret=True),
    # Premium videos (services/premium.py). 0 stops every new hold: clients see «раскуплено», the
    # copies already held or paid are still given. A CryptoBot invoice of a premium video lives
    # `premium_hold_minutes`; the defaults of a new draft offer are 0 until the owner sets them.
    # A buyer with `premium_hold_strikes` holds ended unpaid in a day waits (0: no pause); the sale
    # notices to the admins are `premium_notify_sales`. No screen writes the numbers: the bounds
    # are CryptoBot's for the minutes and those of an offer's card for the defaults.
    Known("premium_sales", SWITCH, "1"),
    Known("premium_hold_minutes", NUMBER, "15", 1, 44_640),
    Known("premium_notify_sales", SWITCH, "1"),
    Known("premium_hold_strikes", NUMBER, "3", 0, 100),
    Known("premium_default_price_stars", NUMBER, "0", 0, 100_000),
    Known("premium_default_price_cents", NUMBER, "0", 0, 10_000_000),
    Known("premium_default_stock", NUMBER, "0", 0, 10_000),
    Known("premium_conflict_", SWITCH),  # + a video's id: the admins heard its copy was not merged
    # The games
    Known("new_games_enabled", SWITCH, "0"),  # the games Mini App for the players (new_game.py)
    Known("sapper_enabled", SWITCH, "0"),  # «Сапёр» for the players (games/sapper.py)
    # «Барабаны» for the players (games/reels/terms.py) and its own limits (games/reels/limits.py),
    # apart from the wheel's; 0 is no limit
    Known("reels_enabled", SWITCH, "0"),
    Known("reels_week_stars_cap", NUMBER, "100", 0, 100_000),  # free and won tries, in 7 days
    Known("reels_week_video_cap", NUMBER, "3", 0, 10_000),  # the same
    Known("reels_day_tries_cap", NUMBER, "3", 0, 10_000),  # in a shop day
    # its big prizes (games/reels/fund.py): from this many stars a prize is big (0: none is) …
    Known("reels_big_stars", NUMBER, "500", 0, 100_000),
    Known("reels_fund_pct", NUMBER, "65", 0, 100),  # … and the share of the stars spent they get
    Known("reels_gears_enabled", SWITCH, "1"),  # «Лови шестерёнки» (games/reels/gears.py)
    Known("game_try_price_cents", NUMBER, "50", 1, 10_000_000),
    # also what a play costs in game stars (the room's spin_price)
    Known("game_try_price_stars", NUMBER, "25", 1, 100_000),
    # tries are bought from the account of won stars too (games/tries_for_stars.py)
    Known("tries_account_enabled", SWITCH, "1"),
    # the game stars a player can buy (games/wallet.py)
    Known("game_star_packs", NUMBERS, "50,100,250,500", 1, 10_000),
    Known("video_peek_enabled", SWITCH),  # services/games/peek.py
    Known("video_price_tries", NUMBER, "3", 2, 10),  # a video of the chests (games/video_price.py)
    # the game stars are sold (games/wallet.py); no screen writes it
    Known("game_topup_enabled", SWITCH, "0"),
    # the weekly correction of the paid wheel (games/stoploss.py): off until the owner turns it on
    Known("stoploss_enabled", SWITCH, "0"),
    # thousandths; the videos' paid weights are multiplied by it
    Known("stoploss_factor", NUMBER, "1000", 500, 1500),
    Known("stoploss_at", MOMENT, ""),  # the last recount
    # fewer bought plays in a week are not judged; no screen writes it
    Known("stoploss_min_plays", NUMBER, "2500", 0, 1_000_000),
    # the room's big sectors (games/room.py): a player who paid fewer stars than this in all …
    Known("room_top_deposit", NUMBER, "200", 0, 100_000),  # 0: everyone may win any sector
    Known("room_free_cap", NUMBER, "200", 0, 100_000),  # … wins no sector above this many stars
    # a player's first bought plays draw «1 видео» and «+1 попытка» more often (games/first_paid.py)
    Known("first_paid_plays", NUMBER, "0", 0, 10),  # how many; 0: off until the owner turns it on
    Known("first_paid_boost_pct", NUMBER, "180", 100, 300),  # their weights × this / 100
    Known("economy_set_before", JSON),  # the numbers the last whole set replaced (economy_set.py)
    # the stars withdrawal (services/games/withdraw.py): the least balance that can be withdrawn
    Known("withdraw_min", NUMBER, "500", 1, 100_000),  # in game stars
    # require at least one deposit/try purchase before withdrawal
    Known("withdraw_require_deposit", SWITCH, "1"),
    # wagering multiplier (0: off, N: wager >= N * withdrawal); no screen writes it
    Known("withdraw_wager_x", NUMBER, "2", 0, 20),
    # the gifts for the stars spent in the games (services/games/gifts.py); a goal of 0: no such gift
    Known("gift_super_stars", NUMBER, "1500", 0, 100_000),
    Known("gift_super_videos", NUMBER, "50", 1, 500),
    Known("gift_full_stars", NUMBER, "3000", 0, 100_000),
    # the tariff of «Полный доступ» it gives; 0: the owner chose none
    Known("gift_full_tariff", NUMBER, "0", 0, 100_000),
    Known("game_streak_bonus_enabled", SWITCH, "1"),  # services/games/streak.py
    # Hidden limits of the free game (services/games/policy.py); 0 is no limit.
    Known("game_week_video_cap", NUMBER, "3", 0, 10_000),
    Known("game_day_bonus_cap", NUMBER, "3", 0, 10_000),
    Known("game_week_video_budget", NUMBER, "0", 0, 10_000),
    # The messages the bot sends by itself
    Known("luck_reminder_enabled", SWITCH, "1"),
    # shop time: the reminder goes out from this hour of the day
    Known("luck_reminder_hour", NUMBER, "11", 0, 23),
    # The newbie's timed messages (services/newbie_pings.py), each switched on its own.
    Known("newbie_ping_no_luck", SWITCH, "1"),
    Known("newbie_ping_free_try", SWITCH, "1"),
    Known("newbie_ping_luck_discount", SWITCH, "1"),
    Known("newbie_ping_left_try", SWITCH, "1"),
    Known("newbie_ping_burns", SWITCH, "1"),
    Known("newbie_pings_since", MOMENT),  # when they began: older accounts get none
    # The bot and its panel. After a ":" comes an admin's id or a look (services/looks.py).
    Known("bot_description", TEXT),
    Known("bot_short_description", TEXT),
    Known("bot_api_mode", TEXT),  # "cloud" or the address of the shop's own Bot API server
    Known("bot_commands_digest", TEXT),  # of the menus sent last (services/commands.py)
    Known("edit_mode:", SWITCH),
    Known("edit_lang:", TEXT),
    Known("stats_text_only:", SWITCH),
    Known("look_style:", TEXT),
    Known("look_icon:", TEXT),
    Known("look_text:", TEXT),
    # What the seed did once
    Known("tariffs_seeded", SWITCH),
    Known("visits_since", MOMENT),
    Known("day_visits_since", MOMENT),
    # Staff links & payroll accounting (services/staff/accounting.py)
    Known("staff_stars_in_micros", NUMBER, "13000", 1_000, 100_000),
    Known("staff_stars_out_micros", NUMBER, "15000", 1_000, 100_000),
    Known("staff_crypto_fee_bps", NUMBER, "300", 0, 2_000),
)
ID_FOLLOWS = (":", "_")
NAMES = {line.name: line for line in KNOWN if not line.name.endswith(ID_FOLLOWS)}
STARTS = {line.name: line for line in KNOWN if line.name.endswith(ID_FOLLOWS)}
SECRETS = tuple(line.name for line in KNOWN if line.secret)


def known(name: str) -> Known | None:
    """The line of a name; a name with an id at its end has the line of its start."""
    if name in NAMES:
        return NAMES[name]
    start = name[: name.find(":") + 1] or name.rstrip("0123456789")
    return STARTS.get(start) if start != name else None
