"""Editing the games: what the bot's «🎮 Игры» and the Mini App's editor both do.

The rules live here, so the two cannot disagree: a wheel keeps at least two sectors, an enabled
game keeps a prize with videos, the name of a prize is translated by itself once it is saved, a prize gives videos or a
try, never both.
Ranges of typed values belong to the screen that takes them."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import Game, GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate
from shop_bot.services.errors import Notice

MIN_SECTORS = {"wheel": 2}
REMINDER = "luck_reminder_enabled"
ONE_KIND = "Приз даёт или видео, или попытку — не оба сразу."
NEEDS_PRIZE = "Нельзя: в включённой игре должен остаться приз с видео."


def min_sectors(game: Game) -> int:
    return MIN_SECTORS.get(game.kind, 1)


async def game_of(uow: Uow, game_id: int) -> Game:
    game = await uow.games.game(game_id)
    if game is None:
        raise Notice("Игра не найдена.")
    return game


async def prize_of(uow: Uow, prize_id: int) -> tuple[Game, GamePrize]:
    prize = await uow.games.prize(prize_id)
    tier = await uow.games.tier(prize.tier_id) if prize else None
    if prize is None or tier is None:
        raise Notice("Приз не найден.")
    return await game_of(uow, tier.game_id), prize


async def _still_playable(uow: Uow, game: Game) -> None:
    """After a change: an enabled game still has something to win."""
    await uow.flush()
    if game.enabled and not await uow.games.has_prized_tier(game.id):
        raise Notice(NEEDS_PRIZE)


WEIGHT_MIN, WEIGHT_MAX = 1, 100  # a weight reads as a percent: all the weights are about 100


async def add_prize(
    uow: Uow, game: Game, videos: int, weight: int, title: str | None = None, tries: int = 0
) -> GamePrize:
    if videos > 0 and tries > 0:
        raise Notice(ONE_KIND)
    tier = await uow.games.main_tier(game.id)
    return await uow.games.add_prize(tier.id, videos, weight, title, tries)


async def set_title(
    uow: Uow,
    maker: async_sessionmaker | None,
    config: Settings,
    prize: GamePrize,
    title: str | None,
) -> None:
    """The prize's own Russian name (None: «Пусто» / «N видео» again). The old translations go
    with the old name and the new one is translated in the background after the commit."""
    prize.title, prize.titles = title, {}
    await uow.flush()
    if title:
        auto_translate.queue(uow, maker, config, "prize", prize.id)


async def edit_prize(
    uow: Uow,
    game: Game,
    prize: GamePrize,
    videos: int | None = None,
    weight: int | None = None,
    tries: int | None = None,
) -> None:
    """A prize gives videos or a try, never both. Asking for both is refused; setting one of them
    alone turns the prize into that kind (videos or a try), the other one goes to 0."""
    if videos and tries:
        raise Notice(ONE_KIND)
    if videos is not None:
        prize.videos_count = videos
        if videos > 0 and tries is None:
            prize.tries_count = 0
    if tries is not None:
        prize.tries_count = tries
        if tries > 0 and videos is None:
            prize.videos_count = 0
    if weight is not None:
        prize.weight = weight
    await _still_playable(uow, game)


async def delete_prize(uow: Uow, game: Game, prize: GamePrize) -> None:
    tier = await uow.games.main_tier(game.id)
    if len(await uow.games.prizes(tier.id)) <= min_sectors(game):
        raise Notice(f"Нельзя: в игре должно остаться не меньше {min_sectors(game)} призов.")
    await uow.games.delete_prize(prize.id)
    await _still_playable(uow, game)


async def move_prize(uow: Uow, prize: GamePrize, step: int) -> None:
    """Moves the sector one place up (-1) or down (+1) the list. A sector is the prize's place
    by id, so two neighbours swap what they hold; at the end of the list nothing moves."""
    prizes = await uow.games.prizes(prize.tier_id)
    at = next(i for i, p in enumerate(prizes) if p.id == prize.id)
    if not 0 <= at + step < len(prizes):
        return
    other = prizes[at + step]
    mine = (
        prize.videos_count,
        prize.tries_count,
        prize.weight,
        prize.title,
        dict(prize.titles or {}),
    )
    prize.videos_count, prize.tries_count = other.videos_count, other.tries_count
    prize.weight, prize.title, prize.titles = other.weight, other.title, dict(other.titles or {})
    other.videos_count, other.tries_count, other.weight, other.title, other.titles = mine
    await uow.flush()


async def set_enabled(uow: Uow, game: Game, enabled: bool) -> None:
    if enabled and not await uow.games.has_prized_tier(game.id):
        raise Notice("Нельзя включить: добавьте хотя бы один приз с видео.")
    game.enabled = enabled


async def set_try_price(uow: Uow, stars: int | None = None, cents: int | None = None) -> None:
    if stars is not None:
        await uow.settings.set("game_try_price_stars", str(stars))
    if cents is not None:
        await uow.settings.set("game_try_price_cents", str(cents))


async def set_reminder(uow: Uow, enabled: bool) -> None:
    await uow.settings.set(REMINDER, "1" if enabled else "0")
