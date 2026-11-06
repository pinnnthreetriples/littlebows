"""One play of a game: the server draws the prize, takes the stake and gives the videos."""

import random
import secrets
from dataclasses import dataclass, field, replace
from datetime import datetime
from typing import Any

from shop_bot.db.models.games import Game, GamePlay, GamePrize, GameTier
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.repos.users import InsufficientFunds
from shop_bot.services.errors import Notice
from shop_bot.services.games.prize import prize_value_cents
from shop_bot.services.games.roll import animation, pick_prize, price_ranks
from shop_bot.services.i18n import t
from shop_bot.services.locks import buy_lock
from shop_bot.services.videos import order_name

_RNG = secrets.SystemRandom()
SOURCE = "game"


class Shortfall(Exception):
    """The stake is more than the balance by `need_cents`; nothing was written."""

    def __init__(self, need_cents: int) -> None:
        super().__init__(need_cents)
        self.need_cents = need_cents


@dataclass(frozen=True)
class PlayResult:
    play_id: int
    order_id: int | None  # None: the prize was empty, no videos were sent
    videos: int
    price_cents: int  # the prize at the price of «🎬 Купить видео»
    stake_cents: int
    free: bool
    params: dict[str, Any]
    balance_cents: int
    replayed: bool = field(
        default=False, compare=False
    )  # the request had been played already: nothing new happened


@dataclass(frozen=True)
class _Draw:
    """What one play gives and takes: the videos, the tier (None for the free attempt) and the stake."""

    game: Game
    tier: GameTier | None
    videos: int
    stake: int
    params: dict[str, Any]


def _unavailable() -> Notice:
    return Notice(t("Игра сейчас недоступна."))


def _sold_out() -> Notice:
    return Notice(t("Призы закончились. Загляните позже."))


async def result_of(uow: Uow, play: GamePlay) -> PlayResult:
    user = await uow.users.get(play.user_id)
    # Positional: balance_cents here is read, never written (see test_balance_writes).
    return PlayResult(
        play.id,
        play.order_id,
        play.videos_count,
        await prize_value_cents(uow, play.videos_count),
        play.price_cents,
        play.free,
        dict(play.result),
        user.balance_cents if user else 0,
    )


async def _free_prize(uow: Uow, game: Game, user: User) -> int:
    if not game.free_videos:
        raise _unavailable()
    if await uow.games.has_free_play(user.id, game.id):
        raise Notice(t("Бесплатная попытка уже использована."))
    if game.free_videos > await uow.videos.count():
        raise _sold_out()
    return game.free_videos


async def _tier(uow: Uow, game: Game, tier_id: int) -> GameTier:
    tier = await uow.games.tier(tier_id)
    if tier is None or not tier.enabled or tier.game_id != game.id:
        raise _unavailable()
    return tier


async def drawable_prizes(uow: Uow, prizes: list[GamePrize]) -> list[GamePrize]:
    """The prizes the archive can pay out in full now; an empty prize is always one of them."""
    stock = await uow.videos.count()
    return [p for p in prizes if p.videos_count <= stock]


async def _paid_prize(
    uow: Uow, tier: GameTier, rng: random.Random
) -> tuple[GamePrize, int, int, int]:
    """The drawn prize with its place: (prize, rank by videos, n_ranks, wheel segment).
    The segment counts the drawable prizes only: those are the ones the Mini App shows."""
    prizes = await uow.games.prizes(tier.id)
    drawable = await drawable_prizes(uow, prizes)
    if not any(p.weight > 0 and p.videos_count > 0 for p in drawable):
        raise _sold_out()
    won = pick_prize(drawable, rng)
    ranks = price_ranks({p.id: p.videos_count for p in prizes})
    return won, ranks[won.id], len(ranks), drawable.index(won)


async def _debit(uow: Uow, user: User, stake: int, order: Order | None) -> None:
    have = user.balance_cents
    try:
        order_id = order.id if order else None
        await uow.users.add_balance(user.id, -stake, kind="game", order_id=order_id)
    except InsufficientFunds:
        await uow.rollback()
        raise Shortfall(stake - have) from None


async def play(
    uow: Uow,
    user_id: int,
    game_id: int,
    tier_id: int | None,
    request_id: str,
    now: datetime,
    rng: random.Random | None = None,
) -> PlayResult:
    """Play once; `tier_id` None is the free attempt. A repeated `request_id` returns the play
    it already made. The stake is taken and the prize given in one transaction, or neither."""
    rng = rng or _RNG
    async with buy_lock:
        known = await uow.games.play_by_request(request_id)
        if known is not None:
            if known.user_id != user_id:
                raise _unavailable()
            return replace(await result_of(uow, known), replayed=True)
        game = await uow.games.game(game_id)
        user = await uow.users.get(user_id)
        if game is None or not game.enabled or user is None:
            raise _unavailable()
        await uow.refresh(user)
        tier = None if tier_id is None else await _tier(uow, game, tier_id)
        if tier is None:
            videos, rank, ranks, index = await _free_prize(uow, game, user), 0, 1, 0
        else:
            prize, rank, ranks, index = await _paid_prize(uow, tier, rng)
            videos = prize.videos_count
        stake = tier.price_cents if tier else 0
        params = animation(game.kind, rank, ranks, rng, index)
        return await _settle(uow, user, _Draw(game, tier, videos, stake, params), request_id)


async def _give_videos(uow: Uow, user: User, videos: int, stake: int) -> Order | None:
    """The order with the videos the player gets, or None for an empty prize."""
    if videos <= 0:
        return None
    links = await uow.videos.pick(user.id, videos)
    if len(links) < videos:
        raise _sold_out()
    order = await uow.orders.add(
        Order(
            user_id=user.id,
            product_id=None,
            product_name=order_name(videos),
            price_cents=stake,
            discount_cents=0,
            total_cents=stake,
            status="delivered",
            content="\n".join(link.url for link in links),
            source=SOURCE,
        )
    )
    await uow.videos.issue(user.id, order.id, links)
    return order


async def _settle(uow: Uow, user: User, draw: _Draw, request_id: str) -> PlayResult:
    game, tier, stake = draw.game, draw.tier, draw.stake
    order = await _give_videos(uow, user, draw.videos, stake)
    if stake > 0:
        await _debit(uow, user, stake, order)
    row = GamePlay(
        user_id=user.id,
        game_id=game.id,
        tier_id=tier.id if tier else None,
        videos_count=draw.videos,
        order_id=order.id if order else None,
        price_cents=stake,
        free=tier is None,
        request_id=request_id,
        result=draw.params,
    )
    uow.add(row)
    await uow.flush()
    await uow.commit()
    await uow.refresh(user)
    return await result_of(uow, row)
