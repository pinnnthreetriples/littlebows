"""One play of a game: the server draws the prize, takes the stake and gives the product."""

import random
import secrets
from dataclasses import dataclass, field, replace
from datetime import datetime
from typing import Any

from shop_bot.db.models.catalog import Product
from shop_bot.db.models.games import Game, GamePlay, GamePrize, GameTier
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.repos.users import InsufficientFunds
from shop_bot.services.errors import Notice
from shop_bot.services.games.roll import animation, pick_prize, price_ranks
from shop_bot.services.i18n import t
from shop_bot.services.locks import buy_lock
from shop_bot.services.shop import _pay_referrer, claim_goods, in_stock

_RNG = secrets.SystemRandom()


class Shortfall(Exception):
    """The stake is more than the balance by `need_cents`; nothing was written."""

    def __init__(self, need_cents: int) -> None:
        super().__init__(need_cents)
        self.need_cents = need_cents


@dataclass(frozen=True)
class PlayResult:
    play_id: int
    order_id: int | None
    product_id: int | None
    product_name: str
    price_cents: int  # the shop price of the prize
    stake_cents: int
    free: bool
    params: dict[str, Any]
    balance_cents: int
    replayed: bool = field(
        default=False, compare=False
    )  # the request had been played already: nothing new happened


@dataclass(frozen=True)
class _Draw:
    """What one play gives and takes: the prize, the tier (None for the free attempt) and the stake."""

    game: Game
    tier: GameTier | None
    product: Product
    stake: int
    params: dict[str, Any]


def _unavailable() -> Notice:
    return Notice(t("Игра сейчас недоступна."))


def _sold_out() -> Notice:
    return Notice(t("Призы закончились. Загляните позже."))


async def result_of(uow: Uow, play: GamePlay) -> PlayResult:
    product = await uow.catalog.product(play.product_id) if play.product_id else None
    order = await uow.orders.get(play.order_id) if play.order_id else None
    user = await uow.users.get(play.user_id)
    # Positional: balance_cents here is read, never written (see test_balance_writes).
    return PlayResult(
        play.id,
        play.order_id,
        play.product_id,
        order.product_name if order else (product.name if product else ""),
        product.price_cents if product else 0,
        play.price_cents,
        play.free,
        dict(play.result),
        user.balance_cents if user else 0,
    )


async def _free_prize(uow: Uow, game: Game, user: User) -> Product:
    if game.free_product_id is None:
        raise _unavailable()
    if await uow.games.has_free_play(user.id, game.id):
        raise Notice(t("Бесплатная попытка уже использована."))
    product = await uow.catalog.product(game.free_product_id)
    if product is None or not product.active or not await in_stock(uow, product):
        raise _sold_out()
    return product


async def _tier(uow: Uow, game: Game, tier_id: int) -> GameTier:
    tier = await uow.games.tier(tier_id)
    if tier is None or not tier.enabled or tier.game_id != game.id:
        raise _unavailable()
    return tier


async def _paid_prize(
    uow: Uow, tier: GameTier, rng: random.Random
) -> tuple[Product, int, int, int]:
    """The drawn product with its place: (product, rank by price, n_ranks, wheel segment).
    The segment counts the drawable prizes only: those are the ones the Mini App shows."""
    prizes = await uow.games.prizes(tier.id)
    products: dict[int, Product] = {}
    for prize in prizes:
        product = await uow.catalog.product(prize.product_id)
        if product is not None:
            products[prize.id] = product
    drawable: list[GamePrize] = []
    for prize in prizes:
        product = products.get(prize.id)
        if product and product.active and await in_stock(uow, product):
            drawable.append(prize)
    if not any(p.weight > 0 for p in drawable):
        raise _sold_out()
    won = pick_prize(drawable, rng)
    ranks = price_ranks({pid: product.price_cents for pid, product in products.items()})
    return products[won.id], ranks[won.id], len(ranks), drawable.index(won)


async def _debit(uow: Uow, user: User, stake: int, order: Order) -> None:
    have = user.balance_cents
    try:
        await uow.users.add_balance(user.id, -stake, kind="game", order_id=order.id)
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
            product, rank, ranks, index = await _free_prize(uow, game, user), 0, 1, 0
        else:
            product, rank, ranks, index = await _paid_prize(uow, tier, rng)
        stake = tier.price_cents if tier else 0
        params = animation(game.kind, rank, ranks, rng, index)
        return await _settle(uow, user, _Draw(game, tier, product, stake, params), request_id)


async def _settle(uow: Uow, user: User, draw: _Draw, request_id: str) -> PlayResult:
    game, tier, product, stake = draw.game, draw.tier, draw.product, draw.stake
    item, goods = await claim_goods(uow, product)
    order = await uow.orders.add(
        Order(
            user_id=user.id,
            product_id=product.id,
            product_name=product.name,
            price_cents=stake,
            discount_cents=0,
            total_cents=stake,
            status="delivered" if goods else "pending",
            content=goods,
            stock_fields=list(product.stock_fields) if item else [],
            source="game",
        )
    )
    if stake > 0:
        await _debit(uow, user, stake, order)
    if item is not None:
        item.order_id = order.id
    if stake > 0:
        order.ref_bonus_cents = await _pay_referrer(uow, user, order)
    row = GamePlay(
        user_id=user.id,
        game_id=game.id,
        tier_id=tier.id if tier else None,
        product_id=product.id,
        order_id=order.id,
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
