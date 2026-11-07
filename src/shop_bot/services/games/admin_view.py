"""What the Mini App's editor shows the owner: every game (also an off one) with all the prizes of
its pool in the order of the wheel, the price of a try and the reminder switch.

The body of `editor_state` (GET /api/admin/editor):

    games[]: id, kind, title, enabled, min_sectors, average (videos a try gives on average),
             prizes[]: id, videos, tries (how many tries the prize adds, then videos is 0), weight,
             title (the owner's Russian name or null), name (as the player sees it),
             chance (0..1), rarity (0..3)
    tries: price_stars, price_cents
    reminder_enabled"""

from typing import Any

from shop_bot.db.models.games import Game, GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games import tries
from shop_bot.services.games.editor import REMINDER, min_sectors
from shop_bot.services.games.pool import Pool
from shop_bot.services.games.prize import label_of
from shop_bot.services.games.roll import gems


def _prize_json(prize: GamePrize, total: int, ranks: dict[int, int]) -> dict[str, Any]:
    return {
        "id": prize.id,
        "videos": prize.videos_count,
        "tries": prize.tries_count,
        "weight": prize.weight,
        "title": prize.title,
        "name": label_of(prize),
        "chance": max(prize.weight, 0) / total if total else 0.0,
        "rarity": gems(ranks[prize.id], len(ranks)),
    }


async def game_json(uow: Uow, game: Game) -> dict[str, Any]:
    tier = await uow.games.main_tier(game.id)
    prizes = await uow.games.prizes(tier.id)
    pool = Pool(prizes, prizes)
    total = sum(max(p.weight, 0) for p in prizes)
    videos = sum(max(p.weight, 0) * p.videos_count for p in prizes)
    ranks = pool.ranks()
    return {
        "id": game.id,
        "kind": game.kind,
        "title": game.title,
        "enabled": game.enabled,
        "min_sectors": min_sectors(game),
        "average": videos / total if total else 0.0,
        "prizes": [_prize_json(p, total, ranks) for p in prizes],
    }


async def settings_json(uow: Uow) -> dict[str, Any]:
    cents, stars = await tries.price(uow)
    return {
        "tries": {"price_stars": stars, "price_cents": cents},
        "reminder_enabled": await uow.settings.get_bool(REMINDER),
    }


async def editor_state(uow: Uow) -> dict[str, Any]:
    games = [await game_json(uow, g) for g in await uow.games.games()]
    return {"games": games, **await settings_json(uow)}
