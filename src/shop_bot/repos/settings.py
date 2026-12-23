from collections.abc import Callable, Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.content import Setting

DEFAULTS: dict[str, str] = {
    "cryptobot_enabled": "1",
    "stars_enabled": "1",
    "video_starter_count": "5",
    "video_starter_enabled": "0",
    "video_price_cents": "100",
    "video_price_stars": "80",
    "video_options": "1,5",
    "video_min": "1",
    "video_max": "50",
    "invoice_minutes": "60",
    # Premium videos (services/premium.py). 0 stops every new hold: clients see «раскуплено», the
    # copies already held or paid are still given. A CryptoBot invoice of a premium video lives
    # `premium_hold_minutes`; the defaults of a new draft offer are 0 until the owner sets them.
    # A buyer with `premium_hold_strikes` holds ended unpaid in a day waits (0: no pause); the sale
    # notices to the admins are `premium_notify_sales`.
    "premium_sales": "1",
    "premium_hold_minutes": "15",
    "premium_notify_sales": "1",
    "premium_hold_strikes": "3",
    "premium_default_price_stars": "0",
    "premium_default_price_cents": "0",
    "premium_default_stock": "0",
    "game_try_price_cents": "50",
    "game_try_price_stars": "25",  # also what a play costs in game stars (the room's spin_price)
    "game_star_packs": "50,100,250,500",  # the game stars a player can buy (games/wallet.py)
    # the weekly correction of the paid wheel (games/stoploss.py): off until the owner turns it on
    "stoploss_enabled": "0",
    "stoploss_factor": "1000",  # thousandths; the videos' paid weights are multiplied by it
    "stoploss_at": "",  # the last recount
    "stoploss_min_plays": "2500",  # fewer bought plays in a week are not judged
    # the room's big sectors (games/room.py): a player who paid fewer stars than this in all …
    "room_top_deposit": "200",  # 0: everyone may win any sector
    "room_free_cap": "200",  # … wins no sector above this many stars
    # a player's first bought plays draw «1 видео» and «+1 попытка» more often (games/first_paid.py)
    "first_paid_plays": "0",  # how many; 0: off until the owner turns it on
    "first_paid_boost_pct": "180",  # their weights × this / 100
    "new_games_enabled": "0",  # the games Mini App for the players (games/new_game.py)
    "sapper_enabled": "0",  # «Сапёр» for the players (games/sapper.py)
    "reels_enabled": "0",  # «Барабаны» for the players (games/reels/terms.py)
    # its own limits (games/reels/limits.py), apart from the wheel's; 0 is no limit
    "reels_week_stars_cap": "100",  # stars a player wins with free and won tries in 7 days
    "reels_week_video_cap": "3",  # videos, the same
    "reels_day_tries_cap": "3",  # tries, in a shop day
    # its big prizes (games/reels/fund.py)
    "reels_big_stars": "500",  # from this many stars a prize is big; 0: none is
    "reels_fund_pct": "50",  # the share of the game's paid income its stars may come from
    "newbie_chests_price": "120",  # «open all» of the chests, in game stars
    "withdraw_days": "21",  # the stars withdrawal's window, in days (services/games/withdraw.py)
    "withdraw_min": "500",  # the least balance that can be withdrawn, in game stars
    "withdraw_require_deposit": "1",  # require at least one deposit/try purchase before withdrawal
    "withdraw_wager_x": "2",  # wagering multiplier (0: off, N: wager >= N * withdrawal)
    "withdraw_wager_max": "0",  # the most stars that ever have to be played (0: no such bound)
    # the gifts for the stars spent in the games (services/games/gifts.py); a goal of 0: no such gift
    "gift_super_stars": "1000",
    "gift_super_videos": "50",
    "gift_full_stars": "3000",
    "gift_full_tariff": "0",  # the tariff of «Полный доступ» it gives; 0: the owner chose none
    "luck_reminder_enabled": "1",
    # The newbie's timed messages (services/newbie_pings.py), each switched on its own.
    "newbie_ping_no_luck": "1",
    "newbie_ping_free_try": "1",
    "newbie_ping_luck_discount": "1",
    "newbie_ping_left_try": "1",
    "newbie_ping_burns": "1",
    "luck_reminder_hour": "11",  # shop time: the reminder goes out from this hour of the day
    "game_streak_bonus_enabled": "1",  # services/games/streak.py
    # Hidden limits of the free game (services/games/policy.py); 0 is no limit.
    "game_week_video_cap": "3",
    "game_day_bonus_cap": "3",
    "game_week_video_budget": "0",
}


def int_of(key: str, value: str) -> int:
    """A setting's text as a whole number; a broken one reads as the key's default."""
    return int(value) if value.lstrip("-").isdigit() else int(DEFAULTS.get(key, "0") or 0)


class SettingsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        # Told of every value that changes: (key, before, after). Set for an admin's press only.
        self.on_change: Callable[[str, str, str], None] | None = None

    async def get(self, key: str, *, fresh: bool = False) -> str:
        row = await self.session.get(Setting, key, populate_existing=fresh)
        return row.value if row else DEFAULTS.get(key, "")

    async def get_int(self, key: str, *, fresh: bool = False) -> int:
        return int_of(key, await self.get(key, fresh=fresh))

    async def get_bool(self, key: str, *, fresh: bool = False) -> bool:
        return (await self.get(key, fresh=fresh)) == "1"

    async def set(self, key: str, value: str) -> None:
        row = await self.session.get(Setting, key)
        before = row.value if row else DEFAULTS.get(key, "")
        if self.on_change is not None and before != value:
            self.on_change(key, before, value)
        if row is None:
            self.session.add(Setting(key=key, value=value))
        else:
            row.value = value

    async def many(self, keys: Iterable[str]) -> dict[str, str]:
        """These settings in one query; a key with no row has its default."""
        wanted = set(keys)
        rows = (await self.session.scalars(select(Setting).where(Setting.key.in_(wanted)))).all()
        return {key: DEFAULTS.get(key, "") for key in wanted} | {r.key: r.value for r in rows}

    async def all(self) -> dict[str, str]:
        rows = (await self.session.scalars(select(Setting))).all()
        return DEFAULTS | {row.key: row.value for row in rows}
