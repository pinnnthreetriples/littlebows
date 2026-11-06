"""What the games Mini App shows: the games with their prizes and chances, and a play's result."""

from dataclasses import dataclass
from fractions import Fraction
from typing import Any

from shop_bot.db.models.games import Game, GamePlay, GamePrize, GameTier
from shop_bot.payments.stars_credit import star_price
from shop_bot.repos.uow import Uow
from shop_bot.services.games.play import PlayResult, drawable_prizes, result_of
from shop_bot.services.games.prize import prize_name, prize_value_cents
from shop_bot.services.games.roll import gems, price_ranks

RECENT_WINS = 20
FREE_RARITY = gems(0, 1)  # the free prize stands alone, as play() ranks it
BALANCE = "wallet_cents"  # the API's JSON key for the player's balance (read-only, in cents)
FREE_SEGMENT = -1  # a free wheel prize is usually not on the wheel


@dataclass(frozen=True)
class _Pool:
    """A tier's prizes; the drawable ones are what play() draws from."""

    prizes: list[GamePrize]
    drawable: list[GamePrize]

    def worth_playing(self) -> bool:
        return any(p.weight > 0 and p.videos_count > 0 for p in self.drawable)


async def _pool(uow: Uow, tier_id: int) -> _Pool:
    prizes = await uow.games.prizes(tier_id)
    return _Pool(prizes, await drawable_prizes(uow, prizes))


def _ranks(pool: _Pool) -> dict[int, int]:
    return price_ranks({p.id: p.videos_count for p in pool.prizes})


async def _tier_json(uow: Uow, tier: GameTier, pool: _Pool) -> dict[str, Any]:
    ranks = _ranks(pool)
    total = sum(max(p.weight, 0) for p in pool.drawable)
    prizes = [
        {
            "videos": p.videos_count,
            "name": prize_name(p.videos_count),
            "price_cents": await prize_value_cents(uow, p.videos_count),
            "chance": max(p.weight, 0) / total if total else 0.0,
            "rarity": gems(ranks[p.id], len(ranks)),
        }
        for p in pool.drawable
    ]
    return {
        "id": tier.id,
        "level": tier.level,
        "title": tier.title,
        "price_cents": tier.price_cents,
        "prizes": prizes,
    }


async def _free(uow: Uow, game: Game, user_id: int) -> tuple[bool, dict[str, Any] | None]:
    videos = game.free_videos or 0
    if videos <= 0 or videos > await uow.videos.count():
        return False, None
    prize = {
        "videos": videos,
        "name": prize_name(videos),
        "price_cents": await prize_value_cents(uow, videos),
    }
    return not await uow.games.has_free_play(user_id, game.id), prize


async def _game_json(uow: Uow, game: Game, user_id: int) -> dict[str, Any]:
    available, free_prize = await _free(uow, game, user_id)
    tiers = []
    for tier in await uow.games.tiers(game.id, only_enabled=True):
        pool = await _pool(uow, tier.id)
        if pool.worth_playing():  # a tier with nothing to win is not offered
            tiers.append(await _tier_json(uow, tier, pool))
    return {
        "id": game.id,
        "kind": game.kind,
        "title": game.title,
        "free_available": available,
        "free_prize": free_prize,
        "tiers": tiers,
    }


def mask(first_name: str) -> str:
    return f"{first_name.strip()[:1] or 'И'}***"


async def state(uow: Uow, user_id: int) -> dict[str, Any]:
    user = await uow.users.get(user_id)
    star_cents = float(Fraction(await star_price(uow)) * 100)
    games = [await _game_json(uow, g, user_id) for g in await uow.games.games(only_enabled=True)]
    wins = await uow.games.recent_wins(RECENT_WINS)
    return {
        BALANCE: user.balance_cents if user else 0,
        "star_usd_cents": star_cents,
        "games": games,
        "recent_wins": [{"who": mask(who), "product_name": prize_name(n)} for who, n in wins],
    }


async def _rarity(uow: Uow, play: GamePlay) -> int:
    if play.free or play.tier_id is None:
        return FREE_RARITY
    pool = await _pool(uow, play.tier_id)
    ranks = _ranks(pool)
    for prize in pool.prizes:
        if prize.videos_count == play.videos_count:
            return gems(ranks[prize.id], len(ranks))
    return 0


async def play_json(uow: Uow, result: PlayResult) -> dict[str, Any]:
    """The API body of a play; the same for the play itself and for every replay of it."""
    play = await uow.games.play_by_id(result.play_id)
    if play is None:
        raise LookupError(f"play {result.play_id} is gone")
    game = await uow.games.game(play.game_id)
    params = dict(result.params)
    if play.free and game is not None and game.kind == "wheel":
        params["segment"] = FREE_SEGMENT
    return {
        "play_id": play.id,
        "order_id": result.order_id,
        "game_id": play.game_id,
        "tier_id": play.tier_id,
        "videos": result.videos,
        "product_name": prize_name(result.videos),
        "price_cents": result.price_cents,
        "stake_cents": result.stake_cents,
        "free": result.free,
        "rarity": await _rarity(uow, play),
        "params": params,
        BALANCE: result.balance_cents,
    }


async def last_play_json(uow: Uow, user_id: int) -> dict[str, Any] | None:
    play = await uow.games.last_play(user_id)
    return None if play is None else await play_json(uow, await result_of(uow, play))
