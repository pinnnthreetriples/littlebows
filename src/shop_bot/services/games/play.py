"""One play of a game: the server draws the prize and gives the videos.

Only the free attempt can be played for now: paid tries come with the common payment flow."""

import random
import secrets
from dataclasses import dataclass, field, replace
from datetime import datetime
from typing import Any

from shop_bot.db.models.games import Game, GamePlay, GamePrize
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.prize import prize_value_cents
from shop_bot.services.games.roll import animation
from shop_bot.services.i18n import mark, t
from shop_bot.services.locks import buy_lock
from shop_bot.services.videos import order_name

_RNG = secrets.SystemRandom()
SOURCE = "game"


@dataclass(frozen=True)
class PlayResult:
    play_id: int
    order_id: int | None  # None: the prize was empty, no videos were sent
    videos: int
    price_cents: int  # the prize at the price of «🎬 Купить видео»
    stake_cents: int
    free: bool
    params: dict[str, Any]
    replayed: bool = field(
        default=False, compare=False
    )  # the request had been played already: nothing new happened


@dataclass(frozen=True)
class _Draw:
    """What one play gives: the videos and the animation parameters."""

    game: Game
    videos: int
    params: dict[str, Any]


PAID_SOON = mark("Платные попытки скоро появятся.")


def _unavailable() -> Notice:
    return Notice(t("Игра сейчас недоступна."))


def _sold_out() -> Notice:
    return Notice(t("Призы закончились. Загляните позже."))


async def result_of(uow: Uow, play: GamePlay) -> PlayResult:
    return PlayResult(
        play.id,
        play.order_id,
        play.videos_count,
        await prize_value_cents(uow, play.videos_count),
        play.price_cents,
        play.free,
        dict(play.result),
    )


async def _free_prize(uow: Uow, game: Game, user: User) -> int:
    if not game.free_videos:
        raise _unavailable()
    if await uow.games.has_free_play(user.id, game.id):
        raise Notice(t("Бесплатная попытка уже использована."))
    if game.free_videos > await uow.videos.count():
        raise _sold_out()
    return game.free_videos


async def drawable_prizes(uow: Uow, prizes: list[GamePrize]) -> list[GamePrize]:
    """The prizes the archive can pay out in full now; an empty prize is always one of them."""
    stock = await uow.videos.count()
    return [p for p in prizes if p.videos_count <= stock]


async def play(
    uow: Uow,
    user_id: int,
    game_id: int,
    tier_id: int | None,
    request_id: str,
    now: datetime,
    rng: random.Random | None = None,
) -> PlayResult:
    """Play the free attempt (`tier_id` must be None: paid tries do not exist yet). A repeated
    `request_id` returns the play it already made. The prize is given in one transaction."""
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
        if tier_id is not None:
            raise Notice(t(PAID_SOON))
        videos = await _free_prize(uow, game, user)
        params = animation(game.kind, 0, 1, rng, 0)
        return await _settle(uow, user, _Draw(game, videos, params), request_id)


async def _give_videos(uow: Uow, user: User, videos: int) -> Order | None:
    """The order with the videos the player gets, or None for an empty prize."""
    if videos <= 0:
        return None
    links = await uow.videos.pick(user.id, videos)
    if len(links) < videos:
        raise _sold_out()
    order = await uow.orders.add(
        Order(
            user_id=user.id,
            product_name=order_name(videos),
            price_cents=0,
            discount_cents=0,
            total_cents=0,
            status="delivered",
            content="\n".join(link.url for link in links),
            source=SOURCE,
        )
    )
    await uow.videos.issue(user.id, order.id, links)
    return order


async def _settle(uow: Uow, user: User, draw: _Draw, request_id: str) -> PlayResult:
    game = draw.game
    order = await _give_videos(uow, user, draw.videos)
    row = GamePlay(
        user_id=user.id,
        game_id=game.id,
        tier_id=None,
        videos_count=draw.videos,
        order_id=order.id if order else None,
        price_cents=0,
        free=True,
        request_id=request_id,
        result=draw.params,
    )
    uow.add(row)
    await uow.flush()
    await uow.commit()
    await uow.refresh(user)
    return await result_of(uow, row)
