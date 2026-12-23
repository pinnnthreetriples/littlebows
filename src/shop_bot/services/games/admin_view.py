"""What the Mini App's editor shows the owner: every game (also an off one), the one prize pool
all of them share in the order of the wheel, the price of a try and the reminder switch.

The body of `editor_state` (GET /api/admin/editor):

    games[]: id, kind, title, enabled,
             week_plays, week_videos (the game's free and won plays of the last 7 days and the
             videos they really gave, the hidden limits included)
    sectors_over (the same as pool.sectors_over)
    pool: min_sectors, sectors_max (pool.WHEEL_SECTORS), sectors_over (how many different prizes the pool has above the wheel's
             pool.WHEEL_SECTORS sectors: 0 is fine, more means the owner should trim; prizes that
             give the same share one sector), average (videos one play gives on average),
             tries_per_play (won tries one play gives on average),
             per_free_try (videos one free try gives with the won tries it chains into; null
             when the won tries never run out), endless (that chain never ends),
             (average, tries_per_play and per_free_try are by the weights, before the hidden
             limits of the free tries),
             paid_average (videos one play of a bought try gives on average, by paid weights),
             stock (videos in the archive),
             playable (false: nothing the archive can pay out is worth opening, so the players
             do not see the games),
             prizes[]: id, videos, tries (how many tries the prize adds, then videos is 0),
             discount (the percent off regular videos the prize gives; 0: none), coupon (the
             discount comes as the 24-hour coupon, not as the chests at once), weight,
             paid_weight (the weight for a bought try; 0: never with one),
             title (the owner's Russian name or null), name (as the player sees it),
             active (the archive can pay it out: false means the players' wheel hides it),
             chance (0..1: among the active prizes, as the players see it; 0 if not active),
             rarity (0..3)
    tries: price_stars, price_cents
    reminder_enabled, reminder_hour (0..23, Moscow time: the reminders go out from it),
    streak_enabled (the daily streak's bonus try, services/games/streak.py),
    sapper_enabled («Сапёр» is open to the players, services/games/sapper.py)
    limits: week_video_cap, day_bonus_cap, week_video_budget (the hidden limits of the free
            tries, services/games/policy.py; 0 is no limit)
    scenarios[]: the newbies' scenarios (scenario_rules.scenarios_json)"""

from datetime import UTC, datetime
from typing import Any

from shop_bot.db.models.games import Game, GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games import first_paid, payout, stoploss, tries
from shop_bot.services.games.economics import economics
from shop_bot.services.games.editor import REMINDER, STREAK, min_sectors, sapper_on
from shop_bot.services.games.limits import WEEK, caps
from shop_bot.services.games.pool import WHEEL_SECTORS, Pool, sector_key, sectors_over, within_stock
from shop_bot.services.games.prize import label_of
from shop_bot.services.games.reminder import reminder_hour
from shop_bot.services.games.roll import gems
from shop_bot.services.games.scenario_rules import scenarios_json
from shop_bot.services.video_starter import capacity


def _prize_json(prize: GamePrize, total: int, pool: Pool, active: bool) -> dict[str, Any]:
    return {
        "id": prize.id,
        "videos": prize.videos_count,
        "tries": prize.tries_count,
        "discount": prize.discount_pct,
        "coupon": bool(prize.discount_pct and prize.coupon),
        "weight": prize.weight,
        "paid_weight": prize.paid_weight,
        "title": prize.title,
        "name": label_of(prize),
        "active": active,
        "chance": max(prize.weight, 0) / total if active and total else 0.0,
        "rarity": gems(*pool.place(prize)),
    }


async def game_json(uow: Uow, game: Game, own: frozenset[int]) -> dict[str, Any]:
    """`own`: the admins, whose plays are not in the week's numbers."""
    week_ago = datetime.now(UTC).replace(tzinfo=None) - WEEK  # created_at is naive UTC
    plays, videos = await uow.game_limits.watched_plays(week_ago, game.id, own)
    return {
        "id": game.id,
        "kind": game.kind,
        "title": game.title,
        "enabled": game.enabled,
        "week_plays": plays,
        "week_videos": videos,
    }


async def pool_json(uow: Uow) -> dict[str, Any]:
    """The prizes every game draws from, with their chances and averages."""
    prizes = await uow.games.prizes((await uow.games.main_tier()).id)
    stock = await capacity(uow)
    pool = Pool(prizes, within_stock(prizes, stock))
    total = sum(max(p.weight, 0) for p in pool.drawable)
    averages = economics(prizes)
    live = {p.id for p in pool.drawable}
    return {
        "min_sectors": await min_sectors(uow),
        "sectors_max": WHEEL_SECTORS,
        "sectors_over": sectors_over([sector_key(p) for p in prizes]),
        "average": averages.videos_per_play,
        "tries_per_play": averages.tries_per_play,
        "per_free_try": averages.videos_per_free_try,
        "endless": averages.endless,
        "paid_average": economics(prizes, paid=True).videos_per_play,
        "payout": await payout.state(uow, prizes)
        | {"stoploss": await stoploss.state(uow), "first": await first_paid.state(uow)},
        "stock": stock,
        "playable": pool.worth_playing(),
        "prizes": [_prize_json(p, total, pool, p.id in live) for p in prizes],
    }


async def settings_json(uow: Uow) -> dict[str, Any]:
    cents, stars = await tries.price(uow)
    limits = await caps(uow)
    return {
        "tries": {"price_stars": stars, "price_cents": cents},
        "reminder_enabled": await uow.settings.get_bool(REMINDER),
        "reminder_hour": await reminder_hour(uow),
        "streak_enabled": await uow.settings.get_bool(STREAK),
        "sapper_enabled": await sapper_on(uow),
        "limits": {
            "week_video_cap": limits.week_videos,
            "day_bonus_cap": limits.day_tries,
            "week_video_budget": limits.week_budget,
        },
    }


async def editor_state(uow: Uow, own: frozenset[int]) -> dict[str, Any]:
    games = [await game_json(uow, g, own) for g in await uow.games.games()]
    pool = await pool_json(uow)
    return {
        "games": games,
        "sectors_over": pool["sectors_over"],
        "pool": pool,
        "scenarios": await scenarios_json(uow),
        **await settings_json(uow),
    }
