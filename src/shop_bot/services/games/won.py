"""What a play won, as the games' page shows it: its name, its rarity and its wheel sector."""

from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from shop_bot.services.games import sapper
from shop_bot.services.games.pool import Pool, kind_of, sector_groups, sector_key, sector_of
from shop_bot.services.games.prize import prize_label
from shop_bot.services.games.roll import gems

SECTOR_GAMES = ("wheel", sapper.KIND)  # they show a prize by its sector


async def prize_of(uow: Uow, play: GamePlay) -> tuple[str, int]:
    """(name, rarity) of what the play won. The name is the one recorded with the play, never
    the prize's name now (the owner may have edited it since); the rarity is the prize's place
    among the pool while it still gives the same, else 0."""
    won = (play.videos_count, play.tries_count, play.discount_pct)
    name = prize_label(won[0], play.prize_title, play.prize_titles, won[1], won[2], play.coupon)
    if play.tier_id is not None:
        prizes = await uow.games.prizes(play.tier_id)
        pool = Pool(prizes, [])  # by value among all the prizes: no stock needed
        for prize in prizes:
            if prize.id == play.prize_id and kind_of(prize) == won:
                return name, gems(*pool.place(prize))
    return name, 0


async def sector_index(uow: Uow, play: GamePlay) -> int | None:
    """The sector (state's sectors[].index) of what a play of the wheel or of «Сапёр» won: the
    drawn prize's while it still gives the same (a discount whose chests could not be made gave
    its coupon, yet the wheel stopped on its sector), else the one that gives what the play did.
    None for «Барабаны», and when the owner has since edited that prize away."""
    game = await uow.games.game(play.game_id)
    if game is None or game.kind not in SECTOR_GAMES or play.tier_id is None:
        return None
    won = (play.videos_count, play.tries_count, play.discount_pct or 0)
    groups = sector_groups(await uow.games.prizes(play.tier_id))
    for i, group in enumerate(groups):
        if any(p.id == play.prize_id and kind_of(p) == won for p in group):
            return i
    key = sector_of(won, play.coupon)
    return next((i for i, group in enumerate(groups) if sector_key(group[0]) == key), None)
